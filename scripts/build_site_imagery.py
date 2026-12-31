#!/usr/bin/env python3
"""Aerial chips for sites, from USDA NAIP.

For each requested site this writes ``docs/img/s/<id>.avif`` (the latest NAIP
capture, framed to the site's size) and, with ``--early``, ``<id>.0.avif``
(the earliest capture at 1 m or better), then records capture dates, frame
size, mean colour and the vegetated share of the frame in
``docs/img/index.json``.

Source: NAIP cloud-optimized GeoTIFFs through Microsoft Planetary Computer
(STAC search + per-item crop). NAIP is USDA imagery in the public domain; no
key is needed. The frame is a rectangle around the site's point, not the
site boundary, so the vegetated share describes the frame.

    python3 scripts/build_site_imagery.py --ids-file ids.txt --early
    python3 scripts/build_site_imagery.py --id ILD980397079 --force

Re-runs skip sites whose chip already exists. Raw crops are cached under
data/cache/imagery/.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import logging
import math
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import numpy as np
import requests
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "docs" / "data"
OUT_DIR = ROOT / "docs" / "img" / "s"
MANIFEST = ROOT / "docs" / "img" / "index.json"
CACHE = ROOT / "data" / "cache" / "imagery"

STAC_SEARCH = "https://planetarycomputer.microsoft.com/api/stac/v1/search"
CROP = "https://planetarycomputer.microsoft.com/api/data/v1/item/bbox/{bbox}/{w}x{h}.npy"
USER_AGENT = "brownfield-opportunities-imagery/1.0 (public atlas; github.com/pranava0x0/brownfield-opportunities)"

CHIP_W, CHIP_H = 560, 350          # 16:10; a list card on a 2x phone screen
MIN_SIDE_M, MAX_SIDE_M = 700.0, 8000.0
MIN_COVERAGE = 0.9                 # share of the frame the capture must cover
NDVI_VEGETATED = 0.2               # NAIP digital numbers, not reflectance
EARLY_MAX_GSD = 1.0
REQUEST_GAP_S = 1.5                # between request starts to the one host, all workers
ACRE_M2 = 4046.8564224

log = logging.getLogger("imagery")
_gate = threading.Lock()
_last_request = [0.0]
_session = requests.Session()
_session.headers["User-Agent"] = USER_AGENT


def safe_id(site_id: str) -> str:
    return re.sub(r"[^A-Za-z0-9_-]", "_", site_id)


def frame_side_m(acres: Optional[float]) -> float:
    """Width of the frame in metres: 2.6x the side of a square of the site's
    area, so the site fills roughly a third of the picture."""
    if acres is None or not math.isfinite(acres) or acres <= 0:
        return 900.0
    return max(MIN_SIDE_M, min(MAX_SIDE_M, 2.6 * math.sqrt(acres * ACRE_M2)))


def frame_bbox(lat: float, lon: float, side_m: float) -> tuple[float, float, float, float]:
    half_w = side_m / 2.0
    half_h = half_w * CHIP_H / CHIP_W
    dlat = half_h / 110_540.0
    dlon = half_w / (111_320.0 * math.cos(math.radians(lat)))
    return (lon - dlon, lat - dlat, lon + dlon, lat + dlat)


def _throttled(method: str, url: str, **kw: Any) -> requests.Response:
    for attempt in range(4):
        with _gate:
            wait = REQUEST_GAP_S - (time.monotonic() - _last_request[0])
            if wait > 0:
                time.sleep(wait)
            _last_request[0] = time.monotonic()
        try:
            r = _session.request(method, url, timeout=60, **kw)
        except (requests.ConnectionError, requests.Timeout) as exc:
            log.warning("network error %s (attempt %d)", exc, attempt + 1)
            time.sleep(5 * (attempt + 1))
            continue
        if r.status_code in (429, 500, 502, 503, 504):
            log.warning("HTTP %s from %s (attempt %d)", r.status_code, url.split("?")[0], attempt + 1)
            time.sleep(10 * (2 ** attempt))
            continue
        return r
    raise RuntimeError(f"gave up on {url.split('?')[0]}")


def search_items(bbox: tuple[float, float, float, float]) -> list[dict[str, Any]]:
    key = hashlib.sha1(("stac:" + ",".join(f"{v:.5f}" for v in bbox)).encode()).hexdigest()[:16]
    cached = CACHE / f"{key}.json"
    if cached.exists():
        return json.loads(cached.read_text())
    body = {"collections": ["naip"], "bbox": list(bbox), "limit": 200}
    r = _throttled("POST", STAC_SEARCH, json=body)
    r.raise_for_status()
    items = [{"id": f["id"], "date": f["properties"]["datetime"][:10], "gsd": f["properties"].get("gsd")}
             for f in r.json().get("features", [])]
    cached.write_text(json.dumps(items))
    return items


def crop_item(item_id: str, bbox: tuple[float, float, float, float]) -> Optional[np.ndarray]:
    """(5, H, W) uint8: R, G, B, NIR, mask. None when the item has no data there."""
    bbox_s = ",".join(f"{v:.6f}" for v in bbox)
    key = hashlib.sha1(f"crop:{item_id}:{bbox_s}:{CHIP_W}x{CHIP_H}".encode()).hexdigest()[:16]
    cached = CACHE / f"{key}.npy"
    if cached.exists():
        return np.load(cached)
    url = CROP.format(bbox=bbox_s, w=CHIP_W, h=CHIP_H)
    r = _throttled("GET", url, params={"collection": "naip", "item": item_id, "assets": "image",
                                       "asset_bidx": "image|1,2,3,4"})
    if r.status_code in (400, 404, 422):       # 3-band item or bbox outside the item
        r = _throttled("GET", url, params={"collection": "naip", "item": item_id, "assets": "image",
                                           "asset_bidx": "image|1,2,3"})
        if r.status_code in (400, 404, 422):
            return None
        if r.status_code != 200:               # a failure, not "no imagery": the site is retried next run
            log.error("HTTP %s on the 3-band retry for %s", r.status_code, item_id)
            raise RuntimeError(f"HTTP {r.status_code} cropping {item_id}")
    r.raise_for_status()
    arr = np.load(io.BytesIO(r.content))
    if arr.shape[0] == 4:                       # RGB + mask: add an empty NIR band
        arr = np.concatenate([arr[:3], np.zeros_like(arr[:1]), arr[3:]], axis=0)
    np.save(cached, arr)
    return arr


def composite(items: list[dict[str, Any]], bbox: tuple[float, float, float, float]) -> Optional[np.ndarray]:
    """Fill the frame from every item of one capture year."""
    out: Optional[np.ndarray] = None
    for it in items:
        arr = crop_item(it["id"], bbox)
        if arr is None:
            continue
        if out is None:
            out = arr.copy()
        else:
            fill = (out[4] == 0) & (arr[4] > 0)
            out[:, fill] = arr[:, fill]
        if (out[4] > 0).mean() > 0.995:
            break
    return out


def fills_frame(arr: Optional[np.ndarray]) -> bool:
    """A capture that covers the frame. Some are marked as covered and hold only black."""
    return arr is not None and (arr[4] > 0).mean() >= MIN_COVERAGE and (arr[:3].max(axis=0) > 10).mean() >= 0.5


def stored(path: Path) -> bool:
    """A run stopped in the middle of a save leaves an empty file."""
    return path.exists() and path.stat().st_size > 0


def render(arr: np.ndarray) -> Image.Image:
    """RGB chip with a mild per-image stretch; NAIP mosaics are low-contrast."""
    rgb = arr[:3].astype(np.float32)
    valid = arr[4] > 0
    lo, hi = np.percentile(rgb[:, valid], [1.0, 99.5]) if valid.any() else (0.0, 255.0)
    rgb = np.clip((rgb - lo) / max(1.0, hi - lo), 0.0, 1.0) ** 0.92
    img = Image.fromarray((rgb.transpose(1, 2, 0) * 255).astype(np.uint8), "RGB")
    return img


def vegetated_share(arr: np.ndarray) -> Optional[float]:
    nir, red, valid = arr[3].astype(np.float32), arr[0].astype(np.float32), arr[4] > 0
    if not valid.any() or nir[valid].max() == 0:
        return None
    ndvi = (nir - red) / np.maximum(nir + red, 1.0)
    return round(float((ndvi[valid] > NDVI_VEGETATED).mean()), 3)


def mean_colour(img: Image.Image) -> str:
    r, g, b = img.resize((1, 1), Image.BOX).getpixel((0, 0))
    return f"#{r:02x}{g:02x}{b:02x}"


def build_one(site: dict[str, Any], early: bool, force: bool) -> Optional[dict[str, Any]]:
    sid = site["id"]
    out = OUT_DIR / f"{safe_id(sid)}.avif"
    out0 = OUT_DIR / f"{safe_id(sid)}.0.avif"
    side = frame_side_m(site.get("acres"))
    bbox = frame_bbox(site["lat"], site["lon"], side)
    items = search_items(bbox)
    if not items:
        log.info("%s: no NAIP coverage", sid)
        return {"none": True}
    by_year: dict[str, list[dict[str, Any]]] = {}
    for it in items:
        by_year.setdefault(it["date"][:4], []).append(it)
    entry: dict[str, Any] = {"m": round(side)}

    for year in sorted(by_year, reverse=True):
        arr = composite(by_year[year], bbox)
        if not fills_frame(arr):
            continue
        img = render(arr)
        if force or not stored(out):
            img.save(out, "AVIF", quality=46, speed=3)
        entry["d"] = max(it["date"] for it in by_year[year])
        entry["c"] = mean_colour(img)
        veg = vegetated_share(arr)
        if veg is not None:
            entry["v"] = veg
        break
    if "d" not in entry:
        log.info("%s: no capture covers the frame", sid)
        return {"none": True}

    if early:
        early_failed = False
        for year in sorted(by_year):
            if year >= entry["d"][:4]:
                break
            usable = [it for it in by_year[year] if (it.get("gsd") or 9) <= EARLY_MAX_GSD]
            if not usable:
                continue
            try:
                arr = composite(usable, bbox)
            except (requests.RequestException, RuntimeError) as exc:
                # One broken old capture must not cost the site its photographs.
                log.warning("%s: early capture of %s skipped: %s", sid, year, str(exc).split(" for url")[0])
                early_failed = True
                continue
            if not fills_frame(arr):
                continue
            if force or not stored(out0):
                render(arr).save(out0, "AVIF", quality=44, speed=3)
            entry["d0"] = min(it["date"] for it in usable)
            break
        if "d0" not in entry and not early_failed:
            entry["e"] = 1                # looked for, none usable; a failed fetch is tried again next run
    return entry


def load_sites() -> dict[str, dict[str, Any]]:
    """Every place with a point: cleanup sites plus the overlay catalogs."""
    sites: dict[str, dict[str, Any]] = {}

    def add(rec: dict[str, Any], acres_keys: tuple[str, ...] = ("acreage",)) -> None:
        lat = rec.get("lat_real", rec.get("lat"))
        lon = rec.get("lon_real", rec.get("lon"))
        if rec.get("id") is None or lat is None or lon is None:
            return
        acres = next((rec[k] for k in acres_keys if isinstance(rec.get(k), (int, float))), None)
        sites.setdefault(str(rec["id"]), {"id": str(rec["id"]), "lat": float(lat), "lon": float(lon), "acres": acres})

    for name in ("sites.json", "epa-acres.json", "dod-fuds.json", "dod-brac.json"):
        for rec in json.loads((DATA / name).read_text())["sites"]:
            add(rec)
    flags = {r["id"] for r in json.loads((DATA / "acreage-flags.json").read_text()).get("sites", [])}
    for sid in flags:                      # a county-outline "acreage" would frame a county
        if sid in sites:
            sites[sid]["acres"] = None
    parcel = DATA / "parcel-owner.json"
    if parcel.exists():
        for rec in json.loads(parcel.read_text())["sites"]:
            s = sites.get(rec["id"])
            if s and s["acres"] is None and isinstance(rec.get("parcel_acreage"), (int, float)):
                s["acres"] = rec["parcel_acreage"]
    for name, key in (("coal-plants.json", "plants"), ("retired-industrial.json", "sites"),
                      ("ap1000-sites.json", "sites"), ("nuclear-civilian-sites.json", "sites")):
        path = DATA / name
        if path.exists():
            for rec in json.loads(path.read_text()).get(key, []):
                add(rec, ("af_rflp_acres", "acreage"))
    return sites


def read_ids(text: str) -> dict[str, dict[str, Any]]:
    """One site per line: id, then optionally acres, latitude and longitude,
    separated by tabs. build/photo_sites.mjs writes these. A site with a point
    does not need to be in the files load_sites() reads."""
    out: dict[str, dict[str, Any]] = {}
    for ln in text.splitlines():
        cells = [c.strip() for c in ln.split("\t")]
        if not cells[0]:
            continue
        given: dict[str, Any] = {}
        if len(cells) > 1 and cells[1]:
            given["acres"] = float(cells[1])
        if len(cells) > 3 and cells[2] and cells[3]:
            given["lat"], given["lon"] = float(cells[2]), float(cells[3])
        out[cells[0]] = given
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--ids-file", type=Path, help="one site id per line")
    ap.add_argument("--id", action="append", default=[], help="a site id (repeatable)")
    ap.add_argument("--early", action="store_true", help="also write the earliest 1 m capture")
    ap.add_argument("--force", action="store_true", help="rewrite chips that already exist")
    ap.add_argument("--workers", type=int, default=3)
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")

    ids = list(args.id)
    listed: dict[str, dict[str, Any]] = {}
    if args.ids_file:
        listed = read_ids(args.ids_file.read_text())
        ids.extend(listed)
    if not ids:
        ap.error("give --id or --ids-file")
    sites = load_sites()
    for site_id, given in listed.items():
        if "lat" in given:                 # the atlas build's own point and area
            sites[site_id] = {"id": site_id, "acres": None, **given}
        elif site_id in sites:
            sites[site_id].update(given)
    unknown = [i for i in ids if i not in sites]
    if unknown:
        log.error("unknown or unlocated ids: %s", ", ".join(unknown[:10]))
    todo = [sites[i] for i in dict.fromkeys(ids) if i in sites]

    for d in (OUT_DIR, MANIFEST.parent, CACHE):
        d.mkdir(parents=True, exist_ok=True)
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {"sites": {}}
    done = manifest["sites"]
    if not args.force:
        todo = [s for s in todo if s["id"] not in done or (args.early and "d0" not in done[s["id"]]
                                                           and not done[s["id"]].get("none")
                                                           and not done[s["id"]].get("e"))]
    log.info("%d site(s) to fetch", len(todo))
    failed = 0
    lock = threading.Lock()

    def work(site: dict[str, Any]) -> None:
        nonlocal failed
        try:
            entry = build_one(site, args.early, args.force)
        except Exception as exc:  # one site must not stop the batch; counted and reported below
            log.error("%s failed: %s", site["id"], exc)
            with lock:
                failed += 1
            return
        with lock:
            if entry is not None:
                done[site["id"]] = entry
            if len(done) % 25 == 0:
                _write(manifest)

    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        list(pool.map(work, todo))
    _write(manifest)
    with_chip = sum(1 for e in done.values() if not e.get("none"))
    log.info("manifest: %d sites, %d with a chip, %d failed this run", len(done), with_chip, failed)
    return 1 if failed else 0


def _write(manifest: dict[str, Any]) -> None:
    manifest["generated_at"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    manifest["source"] = "USDA NAIP via Microsoft Planetary Computer (public domain)"
    manifest["source_url"] = "https://planetarycomputer.microsoft.com/dataset/naip"
    manifest["chip"] = {"w": CHIP_W, "h": CHIP_H, "format": "avif"}
    manifest["fields"] = {"d": "latest capture date", "d0": "early capture date", "m": "frame width in metres",
                          "v": "vegetated share of the frame (NDVI > 0.2)", "c": "mean colour",
                          "none": "no NAIP coverage", "e": "no usable early capture"}
    tmp = MANIFEST.with_suffix(".tmp")
    tmp.write_text(json.dumps(manifest, separators=(",", ":"), sort_keys=True))
    tmp.replace(MANIFEST)


if __name__ == "__main__":
    sys.exit(main())
