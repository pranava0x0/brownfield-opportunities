#!/usr/bin/env python3
"""Older and in-between pictures of a site, so its page can step through time.

Two series, both keyed by the sites that already have a photograph in
docs/img/index.json (scripts/build_site_imagery.py):

  near  The same frame as the site's photograph. State archives reach back to
        the 1930s where one is public (ARCHIVES below); USDA NAIP fills the
        years between the site's first and latest photograph.
        docs/img/h/<id>.<year>.avif
  sat   A wider frame, 5 miles or more, from Landsat (since 1984) and one
        recent Sentinel-2 scene. A Landsat pixel is 30 m, so it shows ponds,
        mines, cleared land and new solar fields, and no single building.
        docs/img/t/<id>.<year>.avif

docs/img/history.json lists them. An archive that has nothing at a point, or
less than 90% of the frame, is skipped and the reason is counted. A failed
request leaves the site open for the next run.

    python3 scripts/build_photo_history.py --ids-file ids.txt --archives
    python3 scripts/build_photo_history.py --id EIA-889 --naip --sat

Each host gets one request at a time, 1.5 s apart. Answers are cached under
data/cache/history/.
"""
from __future__ import annotations

import argparse
import collections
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
from tempfile import NamedTemporaryFile
from typing import Any, Callable, Iterable, Optional
from urllib.parse import urlsplit

import numpy as np
import requests
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from scripts.build_site_imagery import (  # noqa: E402
    CHIP_H, CHIP_W, MIN_COVERAGE, USER_AGENT, _throttled, composite, fills_frame, frame_bbox, load_sites, read_ids, render, safe_id, search_items)
from scripts.build_site_imagery import CACHE as NAIP_CACHE  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
IMG = ROOT / "docs" / "img"
MANIFEST = IMG / "history.json"
CACHE = ROOT / "data" / "cache" / "history"
ASKED = CACHE / "asked.json"        # {site: [series already asked for]}, so a second run skips a blank answer too
GAP_S = 1.5
SAT_SIDE_M = 8000.0
SAT_W, SAT_H = 448, 280
QUALITY = {"near": 42, "sat": 38}
SAT_YEARS = (1985, 1992, 1999, 2006, 2013, 2020)
SAT_SLACK = 3                      # a scene may be this many years from its target
MAX_CLOUD = 5
CLEAR = 0.008                      # share of white pixels in a frame above which another scene is tried
SCENE_TRIES = 6                    # scenes that fill the frame, looked at before the clearest is taken
SCENE_REQUESTS = 12                # with those that do not fill it: a site at the edge of a pass gets many
# Seen by eye: cloud hides most of these frames and no clearer scene is within reach of the year.
CLOUDED = {("DOE-hanford-300-area", 1999), ("DOE-hanford-energy-northwest", 1999), ("EIA-10071", 1993), ("EIA-3775", 1995),
           ("EIA-3942", 2009), ("EIA-50976", 2018), ("FL5170022474", 2025), ("FUDS-A04MS0115", 1986), ("FUDS-D01ME0046", 1985), ("FUDS-I04FL0030", 2020),
           ("FUDS-I04FL0098", 2016), ("FUDS-I04FL0852", 1993), ("MED980524078", 1992), ("NPP-columbia-wa", 1999)}
MIDDLE_YEARS = 3                   # NAIP years to add between the first and the latest photograph
LARGE_KINDS = ("EIA-", "NPP-", "DOE-", "MIL-", "BRAC-")   # plants and bases: large, though many have no acreage on record
MIN_SPREAD = 9.0                   # standard deviation of a real photograph's grays
PC_HOST = "planetarycomputer.microsoft.com"
STAC = "https://planetarycomputer.microsoft.com/api/stac/v1/search"
PC_CROP = "https://planetarycomputer.microsoft.com/api/data/v1/item/bbox/{bbox}/{w}x{h}.png"

PROJECT = "https://utility.arcgisonline.com/arcgis/rest/services/Geometry/GeometryServer/project"
ISGS = "https://data.isgs.illinois.edu/arcgis/rest/services/Imagery"
CTECO = "https://cteco.uconn.edu/ctraster/rest/services/images"
PASDA = "https://imagery.pasda.psu.edu/arcgis/rest/services/pasda"
RIDEM = "https://maps.edc.uri.edu/arcgis/rest/services/Atlas_imageryBaseMapsEarthCover"
MDI = "https://mdgeodata.md.gov/imagery/rest/services"
OREGON = "https://imagery.oregonexplorer.info/arcgis/rest/services"

# year: where the picture sits in the sequence. label: the date as the archive gives it.
# box: west, south, east, north of the area flown. kind: how the service is asked.
ARCHIVES: list[dict[str, Any]] = [
    {"key": "nj1930", "year": 1930, "label": "about 1930", "kind": "wms", "layer": "BlackWhite1930", "box": (-75.6, 38.9, -73.9, 41.4),
     "url": "https://img.nj.gov/imagerywms/BlackWhite1930", "credit": "State of New Jersey"},
    {"key": "ct1934", "year": 1934, "label": "1934", "kind": "image", "box": (-73.75, 40.95, -71.78, 42.06),
     "url": f"{CTECO}/Mosaic_1934_MAGIC/ImageServer", "credit": "Connecticut State Library and UConn MAGIC"},
    {"key": "ct1990", "year": 1990, "label": "1990", "kind": "image", "box": (-73.75, 40.95, -71.78, 42.06),
     "url": f"{CTECO}/Ortho_1990/ImageServer", "credit": "USGS through CT ECO"},
    *[{"key": f"ri{y}", "year": y, "label": label, "kind": "any", "box": (-71.92, 41.13, -71.1, 42.03),
       "url": f"{RIDEM}/{name}", "credit": "Rhode Island Statewide Planning Program and RIGIS"}
      for y, label, name in ((1939, "1939", "1939_RISPP"), (1951, "1951-52", "1951_52_RISPP"), (1962, "1962", "1962_RISPP"),
                             (1972, "1972", "1972_RISPP"), (1981, "1981", "1981_RISPP"), (1988, "1988", "1988_RISPP"), (1997, "1997", "1997_RIDOT"))],
    {"key": "md1957", "year": 1957, "label": "1957", "kind": "any", "box": (-79.5, 37.85, -75.0, 39.75),
     "url": f"{MDI}/Historical/MD_USDA_57", "credit": "USDA through Maryland iMAP"},
    {"key": "pa1985", "year": 1985, "label": "1980s", "kind": "map", "box": (-80.55, 39.7, -74.68, 42.3),
     "url": f"{PASDA}/PA_NHAP80s/MapServer", "infrared": True, "credit": "USGS high-altitude photographs through PASDA"},
    {"key": "pa1999", "year": 1999, "label": "1990s", "kind": "map", "box": (-80.55, 39.7, -74.68, 42.3),
     "url": f"{PASDA}/DOQ99/MapServer", "credit": "USGS through PASDA"},
    {"key": "ny1996", "year": 1996, "label": "1994-98", "kind": "map", "box": (-79.8, 40.48, -71.8, 45.05),
     "url": "https://orthos.its.ny.gov/arcgis/rest/services/wms/napp/MapServer", "infrared": True, "credit": "USGS through New York State"},
    {"key": "nc1993", "year": 1993, "label": "1993-95", "kind": "image", "box": (-84.35, 33.8, -75.4, 36.6),
     "url": "https://services.nconemap.gov/secure/rest/services/Imagery/DOQQ_NC_1993/ImageServer", "credit": "USGS through NC OneMap"},
    {"key": "ky1995", "year": 1995, "label": "1990s", "kind": "image", "box": (-89.6, 36.45, -81.9, 39.2),
     "url": "https://kyraster.ky.gov/arcgis/rest/services/ImageServices/Ky_DOQ_BW_PHASE1_1M/ImageServer", "credit": "USGS through Kentucky"},
    {"key": "mn1991", "year": 1991, "label": "1991", "kind": "wms", "layer": "doq", "box": (-97.3, 43.45, -89.45, 49.4),
     "url": "https://imageserver.gisdata.mn.gov/cgi-bin/wms", "format": "image/jpeg", "credit": "USGS through MnGeo"},
    {"key": "or1995", "year": 1995, "label": "1990s", "kind": "any", "box": (-124.6, 41.95, -116.4, 46.3),
     "url": f"{OREGON}/NAIP_1995/NAIP_1995_WM", "credit": "USGS through Oregon Explorer"},
    {"key": "vt1983", "year": 1983, "label": "1974-92", "kind": "any", "box": (-73.45, 42.7, -71.45, 45.05),
     "url": "https://maps.vcgi.vermont.gov/arcgis/rest/services/EGC_services/IMG_VCGI_BW1974_1992_SP_NOCACHE", "credit": "Vermont Center for Geographic Information"},
    {"key": "va2002", "year": 2002, "label": "2002", "kind": "any", "box": (-83.7, 36.5, -75.2, 39.5),
     "url": "https://vginmaps.vdem.virginia.gov/arcgis/rest/services/VBMP_Imagery/VBMP2002_WGS", "credit": "Virginia Geographic Information Network"},
    {"key": "wv2003", "year": 2003, "label": "2003", "kind": "map", "box": (-82.7, 37.15, -77.7, 40.65),
     "url": "https://services.wvgis.wvu.edu/arcgis/rest/services/Imagery_BaseMaps_EarthCover/wv_imagery_SAMB_2003_2ft/MapServer", "credit": "West Virginia SAMB"},
    {"key": "ilnapp1998", "year": 1998, "label": "1998", "kind": "image", "box": (-91.6, 36.95, -87.0, 42.55),
     "url": f"{ISGS}/IL_NAPP_1998/ImageServer", "credit": "USGS through the Illinois State Geological Survey"},
]
APPROX_POINT = {"shared_point", "low_precision", "placeholder", "outside_us", "state_mismatch"}   # the same set as build/corpus.mjs
IL_BOX = (-91.6, 36.95, -87.0, 42.55)
IL_COUNTY = re.compile(r"IL_([A-Za-z]+)_(19\d\d)(?:_(\d\d))?$")
IL_SKIP = {"CUA", "NAPP"}

log = logging.getLogger("history")
_gates: dict[str, threading.Lock] = collections.defaultdict(threading.Lock)
_last: dict[str, float] = {}
_session = requests.Session()
_session.headers["User-Agent"] = USER_AGENT


def check_picture(raw: bytes) -> None:
    """Raise when an answer is no image. ArcGIS sends its errors with HTTP 200."""
    try:
        Image.open(io.BytesIO(raw)).load()
    except (OSError, ValueError):
        raise RuntimeError(f"not a picture: {raw[:80]!r}")


def check_json(raw: bytes) -> None:
    """Raise on an answer that may differ next time. "Not found" and "not supported" are kept."""
    try:
        error = json.loads(raw).get("error")
    except (ValueError, AttributeError):
        raise RuntimeError(f"not a JSON object: {raw[:80]!r}")
    if error and not (isinstance(error, dict) and error.get("code") in (400, 404)):
        raise RuntimeError(str(error)[:160])


def fetch(url: str, params: Optional[dict[str, Any]] = None, body: Optional[dict[str, Any]] = None, tries: int = 3,
          check: Callable[[bytes], None] = check_picture) -> bytes:
    """One answer, from disk when it was asked before. Raises RuntimeError when the host does not give one.
    `check` raises on a bad answer, which is then not stored, so the next run asks again."""
    key = hashlib.sha1(json.dumps([url, params, body], sort_keys=True).encode()).hexdigest()[:20]
    cached = CACHE / key
    if cached.exists():
        return cached.read_bytes()
    host = urlsplit(url).netloc
    if host == PC_HOST:                          # the crops of the aerial script go through the same gate
        r = _throttled("POST" if body else "GET", url, params=params, json=body)
        if r.status_code != 200:
            raise RuntimeError(f"{host}: HTTP {r.status_code}")
        check(r.content)
        cached.write_bytes(r.content)
        return r.content
    why = ""
    for attempt in range(tries):
        with _gates[host]:                       # held through the answer: one request at a time to a host
            wait = GAP_S - (time.monotonic() - _last.get(host, -9.0))
            if wait > 0:
                time.sleep(wait)
            try:
                r = _session.request("POST" if body else "GET", url, params=params, json=body, timeout=60)
            except (requests.ConnectionError, requests.Timeout) as exc:
                why = type(exc).__name__
                continue
            finally:
                _last[host] = time.monotonic()
        if r.status_code == 200:
            check(r.content)
            cached.write_bytes(r.content)
            return r.content
        why = f"HTTP {r.status_code}"
        if r.status_code not in (429, 500, 502, 503, 504):
            break
        time.sleep(10 * 2 ** attempt)
    raise RuntimeError(f"{host}: {why}")


def fetch_json(url: str, params: Optional[dict[str, Any]] = None, body: Optional[dict[str, Any]] = None,
               check: Callable[[bytes], None] = check_json) -> dict[str, Any]:
    data = json.loads(fetch(url, params, body, check=check))
    if "error" in data:
        raise RuntimeError(f"{urlsplit(url).netloc}: {str(data['error'])[:160]}")
    return data


def mercator_box(lat: float, lon: float, side_m: float, w: int, h: int) -> tuple[float, float, float, float]:
    """The frame in Web Mercator meters, the same ground as frame_bbox()."""
    west, south, east, north = frame_bbox(lat, lon, side_m)
    to_x = lambda v: math.radians(v) * 6378137.0
    x0, x1 = to_x(west), to_x(east)
    y = math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * 6378137.0
    half = (x1 - x0) * h / w / 2
    return x0, y - half, x1, y + half


def picture(raw: bytes, satellite: bool = False, zero_is_empty: bool = False) -> Optional[Image.Image]:
    """The photograph in an answer, or None when it is blank or covers under 90% of the frame."""
    check_picture(raw)
    img = Image.open(io.BytesIO(raw))
    rgba = np.asarray(img.convert("RGBA"))
    rgb = rgba[..., :3].astype(np.int16)
    empty = rgba[..., 3] == 0
    if not satellite:                            # an archive paints the ground it did not fly black or white
        empty |= (rgb.max(axis=2) <= 2) | (rgb.min(axis=2) >= 253)
    elif zero_is_empty:
        empty |= rgb.max(axis=2) == 0
    if 1 - empty.mean() < MIN_COVERAGE or rgb[~empty].mean(axis=1).std() < MIN_SPREAD:
        return None
    if satellite:
        return balance(rgba[..., :3], ~empty)
    gray = np.abs(rgb - rgb.mean(axis=2, keepdims=True)).mean() < 1.5
    return stretch(rgba[..., :3], ~empty, gray)


def stretch(rgb: np.ndarray, valid: np.ndarray, gray: bool) -> Image.Image:
    a = rgb.astype(np.float32)
    lo, hi = np.percentile(a[valid], [1.0, 99.5])
    a = (np.clip((a - lo) / max(1.0, hi - lo), 0, 1) * 255).astype(np.uint8)
    img = Image.fromarray(a)
    return img.convert("L") if gray else img


def service_kind(arc: dict[str, Any]) -> tuple[str, str]:
    """An ArcGIS folder can offer one name as an image or as a map service. Ask once."""
    if arc["kind"] != "any":
        return arc["kind"], arc["url"]
    for kind, tail in (("image", "ImageServer"), ("map", "MapServer")):
        try:
            fetch_json(f"{arc['url']}/{tail}", {"f": "json"})
            return kind, f"{arc['url']}/{tail}"
        except RuntimeError:
            continue
    raise RuntimeError(f"no service at {arc['url']}")


def archive_request(kind: str, url: str, arc: dict[str, Any], box: tuple[float, float, float, float]) -> tuple[str, dict[str, Any]]:
    bbox = ",".join(f"{v:.1f}" for v in box)
    if kind == "wms":
        return url, {"service": "WMS", "version": "1.1.1", "request": "GetMap", "layers": arc["layer"], "styles": "", "srs": "EPSG:3857",
                     "bbox": bbox, "width": CHIP_W, "height": CHIP_H, "format": arc.get("format", "image/png"), "transparent": "true"}
    common = {"bbox": bbox, "bboxSR": 3857, "imageSR": 3857, "size": f"{CHIP_W},{CHIP_H}", "f": "image"}
    if kind == "image":
        return f"{url}/exportImage", {**common, "format": "png32"}
    return f"{url}/export", {**common, "format": "png32", "transparent": "true"}


def lonlat_box(extent: dict[str, Any]) -> tuple[float, float, float, float]:
    """West, south, east, north of a service's extent, which can be in any coordinate system."""
    data = fetch_json(PROJECT, {"f": "json", "inSR": json.dumps(extent["spatialReference"]), "outSR": 4326, "geometries": json.dumps(
        {"geometryType": "esriGeometryEnvelope", "geometries": [{k: extent[k] for k in ("xmin", "ymin", "xmax", "ymax")}]})})
    e = data["geometries"][0]
    return e["xmin"], e["ymin"], e["xmax"], e["ymax"]


def illinois_counties() -> list[dict[str, Any]]:
    """The Illinois Historical Aerial Photographs, one service a county, each with its own extent."""
    out = []
    for s in fetch_json(ISGS, {"f": "json"})["services"]:
        name = s["name"].split("/")[-1]
        m = IL_COUNTY.match(name)
        if not m or s["type"] != "ImageServer" or m[1] in IL_SKIP:
            continue
        url = f"{ISGS}/{name}/ImageServer"
        try:
            box = lonlat_box(fetch_json(url, {"f": "json"})["fullExtent"])
        except (RuntimeError, KeyError, IndexError) as exc:
            log.warning("%s left out: %s", name, exc)
            continue
        if not inside(IL_BOX, (box[1] + box[3]) / 2, (box[0] + box[2]) / 2):
            log.warning("%s left out: its extent %s is outside Illinois", name, box)
            continue
        out.append({"key": name.lower(), "year": int(m[2]), "label": m[2] + (f"-{m[3]}" if m[3] else ""), "kind": "image", "url": url,
                    "box": box, "credit": "Illinois State Geological Survey"})
    return out


def inside(box: tuple[float, float, float, float], lat: float, lon: float) -> bool:
    return box[0] <= lon <= box[2] and box[1] <= lat <= box[3]


def spread_years(years: Iterable[int], first: int, last: int, n: int) -> list[int]:
    """Up to n of the years strictly between first and last, spaced as evenly as they allow."""
    pool = sorted({y for y in years if first < y < last})
    if len(pool) <= n:
        return pool
    want = [first + (last - first) * (k + 1) / (n + 1) for k in range(n)]
    picked: list[int] = []
    for w in want:
        left = [y for y in pool if y not in picked]
        picked.append(min(left, key=lambda y: (abs(y - w), y)))
    return sorted(picked)


def pick_scenes(items: list[dict[str, Any]], targets: Iterable[int], slack: int) -> dict[int, list[dict[str, Any]]]:
    """For each target year the scenes near it, clearest first; the closer year wins a tie.
    A year belongs to the nearest target only, so two targets never show the same scene."""
    out: dict[int, list[dict[str, Any]]] = {}
    goals = sorted(targets)
    for i in items:
        y = int(i["date"][:4])
        t = min(goals, key=lambda g: (abs(g - y), g))
        if abs(t - y) <= slack:
            out.setdefault(t, []).append(i)
    for t, near in out.items():
        near.sort(key=lambda i: (round(i["cloud"]), abs(int(i["date"][:4]) - t), i["cloud"], i["id"]))
    return out


def white_share(raw: bytes) -> float:
    """Share of the frame at full white: cloud, mostly. The scene's own cloud figure covers 100 miles."""
    a = np.asarray(Image.open(io.BytesIO(raw)).convert("RGB"))
    return float((a.min(axis=2) >= 240).mean())


def balance(rgb: np.ndarray, valid: np.ndarray) -> Image.Image:
    """Haze lifts one color of a satellite scene more than the others, so each is stretched by itself."""
    a = rgb.astype(np.float32)
    lo = np.percentile(a[valid], 0.5, axis=0)
    hi = np.maximum(np.percentile(a[valid], 99.0, axis=0), lo + 40)
    a = np.clip((a - lo) / (hi - lo), 0, 1) ** 0.72
    return Image.fromarray((a * 255).astype(np.uint8))


def check_scenes(raw: bytes) -> None:
    """Raise on a search that found nothing, so it is not stored and is asked again. Every site has scenes."""
    check_json(raw)
    if not json.loads(raw).get("features"):
        raise RuntimeError("the scene search came back empty")


def usable_landsat(item_id: str, date: str) -> bool:
    """Landsat 7 has striped gaps after its scan line corrector failed on 2003-05-31."""
    return not (item_id.startswith("LE07") and date >= "2003-05-31")


def scenes(collection: str, lat: float, lon: float, since: str, until: str) -> list[dict[str, Any]]:
    side = 0.02                                 # the scene has to cover the site; the frame is checked on the picture
    body = {"collections": [collection], "bbox": [lon - side, lat - side, lon + side, lat + side], "limit": 500,
            "datetime": f"{since}/{until}", "query": {"eo:cloud_cover": {"lt": MAX_CLOUD}},
            "fields": {"include": ["id", "properties.datetime", "properties.eo:cloud_cover"], "exclude": ["assets", "links", "geometry"]}}
    out = []
    seen = set()
    while True:                                  # newest first, 500 to an answer: the oldest years are on the last one
        page_key = json.dumps(body, sort_keys=True)
        if page_key in seen:
            raise RuntimeError("scene search repeated a page")
        seen.add(page_key)
        # Only the first answer has to hold scenes: the last of many can be empty.
        page = fetch_json(STAC, body=body, check=check_json if len(seen) > 1 else check_scenes)
        for f in page.get("features", []):
            date = f["properties"]["datetime"][:10]
            if 5 <= int(date[5:7]) <= 9 and usable_landsat(f["id"], date):      # leaves on, no snow
                out.append({"id": f["id"], "date": date, "cloud": float(f["properties"].get("eo:cloud_cover") or 0)})
        following = next((link for link in page.get("links", []) if link.get("rel") == "next"), None)
        if following is None:
            return out
        body = following.get("body")
        if not isinstance(body, dict) or not body:
            raise RuntimeError("scene search returned a next page without a request body")


def scene_raw(collection: str, item: str, lat: float, lon: float, side_m: float) -> bytes:
    bbox = ",".join(f"{v:.6f}" for v in frame_bbox(lat, lon, side_m))
    params: dict[str, Any] = {"collection": collection, "item": item}
    if collection == "sentinel-2-l2a":
        params["assets"] = "visual"
    else:
        params.update({"assets": ["red", "green", "blue"], "rescale": "7000,18000"})
    return fetch(PC_CROP.format(bbox=bbox, w=SAT_W, h=SAT_H), params)


def clearest(candidates: list[dict[str, Any]], raw_of: Callable[[dict[str, Any]], bytes], zero_is_empty: bool = False) -> Optional[tuple[dict[str, Any], Image.Image]]:
    """The first of a few scenes that fills the frame and shows no cloud, else the one with the least.
    Sentinel-2 paints ground outside its pass pure black (`zero_is_empty`). In Landsat that is dark water."""
    tried = 0
    best: Optional[tuple[float, dict[str, Any], Image.Image]] = None
    for item in candidates[:SCENE_REQUESTS]:
        raw = raw_of(item)
        img = picture(raw, satellite=True, zero_is_empty=zero_is_empty)
        if img is None:
            continue
        tried += 1
        white = white_share(raw)
        if best is None or white < best[0]:
            best = (white, item, img)
        if white <= CLEAR or tried >= SCENE_TRIES:
            break
    return (best[1], best[2]) if best else None


def rough_points() -> set[str]:
    """Sites whose point is a town center or is shared. Their frame shows some other land."""
    path = ROOT / "docs" / "data" / "coord-quality.json"
    return {r["id"] for r in json.loads(path.read_text())["sites"] if APPROX_POINT & set(r.get("coord_flags") or [])}


# Requests that may be waiting for an answer at one time. The gate they share still
# starts them REQUEST_GAP_S apart; this host takes several seconds to answer one.
OPEN_AT_ONCE = {PC_HOST: 3}


class Build:
    def __init__(self, manifest: dict[str, Any], asked: dict[str, list[str]]) -> None:
        self.manifest = manifest
        self.asked = asked
        self.lock = threading.Lock()
        self.count: collections.Counter[str] = collections.Counter()
        self.rebuilt_satellites: set[str] = set()

    def add(self, sid: str, series: str, shot: dict[str, Any], img: Image.Image) -> None:
        folder = {"near": "h", "sat": "t"}[series]
        path = IMG / folder / f"{safe_id(sid)}.{shot['y']}.avif"
        path.parent.mkdir(parents=True, exist_ok=True)
        with NamedTemporaryFile(dir=path.parent, prefix=".photo-", suffix=".tmp", delete=False) as file:
            tmp = Path(file.name)
        try:
            img.save(tmp, "AVIF", quality=QUALITY[series], speed=4)
            with self.lock:
                tmp.replace(path)
                entry = self.manifest["sites"].setdefault(sid, {})
                entry[series] = sorted([s for s in entry.get(series, []) if s["y"] != shot["y"]] + [shot], key=lambda s: s["y"])
                self.count[series] += 1
        finally:
            tmp.unlink(missing_ok=True)

    def guard(self, sid: str, what: str, work: Callable[[], None]) -> bool:
        """One bad answer must not stop the run. It is counted, and the site is asked again next time."""
        try:
            work()
            return True
        except (RuntimeError, requests.RequestException, KeyError, ValueError) as exc:
            log.warning("%s %s failed: %s", sid, what, str(exc)[:200])
            with self.lock:
                self.count["failed"] += 1
            return False

    def checked(self, sid: str, mark: str) -> bool:
        return mark in self.asked.get(sid, [])

    def mark(self, sid: str, mark: str) -> None:
        with self.lock:
            self.asked[sid] = sorted({*self.asked.get(sid, []), mark})

    def archive(self, arc: dict[str, Any], site: dict[str, Any], side: float) -> None:
        def work() -> None:
            kind, url = service_kind(arc)
            box = mercator_box(site["lat"], site["lon"], side, CHIP_W, CHIP_H)
            img = picture(fetch(*archive_request(kind, url, arc, box)))
            if img is None:
                self.count["blank"] += 1
            else:
                self.add(site["id"], "near", {"y": arc["year"], "l": arc["label"], "s": arc["key"]}, img)
        if not self.checked(site["id"], arc["key"]) and self.guard(site["id"], arc["key"], work):
            self.mark(site["id"], arc["key"])

    def naip(self, site: dict[str, Any], side: float, first: Optional[str], last: str) -> None:
        def work() -> None:
            bbox = frame_bbox(site["lat"], site["lon"], side)
            by_year: dict[int, list[dict[str, Any]]] = {}
            for it in search_items(bbox):
                if (it.get("gsd") or 9) <= 1.0:
                    by_year.setdefault(int(it["date"][:4]), []).append(it)
            start = int(first[:4]) if first else min(by_year, default=0) - 1
            for year in spread_years(by_year, start, int(last[:4]), MIDDLE_YEARS):
                arr = composite(by_year[year], bbox)
                if not fills_frame(arr):
                    self.count["blank"] += 1
                    continue
                self.add(site["id"], "near", {"y": year, "l": max(i["date"] for i in by_year[year])[:4], "s": "naip"}, render(arr))
        if not self.checked(site["id"], "naip") and self.guard(site["id"], "naip", work):
            self.mark(site["id"], "naip")

    def keep_satellite_years(self, sid: str, years: set[int]) -> None:
        """Keep the selected years in the next index. Delete retired files after saving it."""
        with self.lock:
            entry = self.manifest["sites"].get(sid)
            if entry is not None and "sat" in entry:
                entry["sat"] = [shot for shot in entry["sat"] if shot["y"] in years]
            self.rebuilt_satellites.add(sid)

    def save(self, archives: list[dict[str, Any]]) -> None:
        with self.lock:
            write_manifest(self.manifest, archives)
            for sid in self.rebuilt_satellites:
                prefix = safe_id(sid)
                shots = self.manifest["sites"].get(sid, {}).get("sat", [])
                kept = {f"{prefix}.{shot['y']}.avif" for shot in shots}
                for path in (IMG / "t").glob(f"{prefix}.*.avif"):
                    if path.name not in kept:
                        path.unlink(missing_ok=True)
            # A rerun can finish pruning if a save stopped between the index and this receipt.
            write_json(ASKED, self.asked)
            self.rebuilt_satellites.clear()

    def satellite(self, site: dict[str, Any], side: float) -> None:
        wide = max(SAT_SIDE_M, 1.6 * side)
        kept: set[int] = set()

        def series(collection: str, key: str, since: str, until: str, targets: Iterable[int], slack: int) -> None:
            found, before = scenes(collection, site["lat"], site["lon"], since, until), len(kept)
            for near in pick_scenes(found, targets, slack).values():
                got = clearest(near, lambda i: scene_raw(collection, i["id"], site["lat"], site["lon"], wide), zero_is_empty=key == "sentinel")
                if got is None or (site["id"], int(got[0]["date"][:4])) in CLOUDED:
                    self.count["blank"] += 1
                else:
                    kept.add(int(got[0]["date"][:4]))
                    self.add(site["id"], "sat", {"y": int(got[0]["date"][:4]), "d": got[0]["date"], "s": key}, got[1])
            stored = self.manifest["sites"].get(site["id"], {}).get("sat", [])
            if len(kept) == before and any(s["s"] == key for s in stored):
                raise RuntimeError(f"no {key} picture this time; the stored ones stay")

        def work() -> None:
            year = datetime.now(timezone.utc).year
            series("landsat-c2-l2", "landsat", "1984-01-01", "2022-12-31", SAT_YEARS, SAT_SLACK)
            series("sentinel-2-l2a", "sentinel", f"{year - 1}-05-01", f"{year}-12-31", (year,), 1)
            self.keep_satellite_years(site["id"], kept)
            with self.lock:
                if site["id"] in self.manifest["sites"]:
                    self.manifest["sites"][site["id"]]["w"] = round(wide)
        if not self.checked(site["id"], "sat") and self.guard(site["id"], "satellite", work):
            self.mark(site["id"], "sat")


def write_json(path: Path, data: dict[str, Any]) -> None:
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, separators=(",", ":"), sort_keys=True))
    tmp.replace(path)


def write_manifest(manifest: dict[str, Any], archives: list[dict[str, Any]]) -> None:
    used = {s["s"] for e in manifest["sites"].values() for series in ("near", "sat") for s in e.get(series, [])}
    sources = {a["key"]: {"credit": a["credit"], "url": a["url"], **({"infrared": True} if a.get("infrared") else {})} for a in archives if a["key"] in used}
    sources.update({k: v for k, v in manifest.get("sources", {}).items() if k in used and k not in sources})
    pc = "https://planetarycomputer.microsoft.com/dataset/"
    for key, credit, page in (("naip", "USDA aerial", "naip"), ("landsat", "USGS and NASA Landsat", "landsat-c2-l2"),
                              ("sentinel", "Contains modified Copernicus Sentinel data", "sentinel-2-l2a")):
        if key in used:
            sources[key] = {"credit": credit, "url": pc + page}
    manifest.update({
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "State aerial archives, USDA NAIP, Landsat and Sentinel-2", "sources": sources,
        "fields": {"near": "same frame as the site's photograph", "sat": "satellite frame `w` meters wide", "y": "year in the file name",
                   "l": "date as the archive gives it", "d": "date of the scene", "s": "key in `sources`", "infrared": "false color: growing plants are red"}})
    write_json(MANIFEST, manifest)


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=(__doc__ or "").split("\n")[0])
    ap.add_argument("--ids-file", type=Path, help="one site id a line, as build/photo_sites.mjs writes them")
    ap.add_argument("--id", action="append", default=[])
    ap.add_argument("--archives", action="store_true", help="state archives")
    ap.add_argument("--naip", action="store_true", help="USDA years between the first and the latest photograph")
    ap.add_argument("--sat", action="store_true", help="Landsat and Sentinel-2")
    ap.add_argument("--min-side", type=int, default=4000, metavar="M",
                    help="--naip and --sat take plants, bases and sites whose own frame is at least this wide. "
                         "At 30 m a pixel a small site is a few dots")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    if not (args.archives or args.naip or args.sat):
        ap.error("give --archives, --naip or --sat")
    CACHE.mkdir(parents=True, exist_ok=True)
    NAIP_CACHE.mkdir(parents=True, exist_ok=True)

    index = json.loads((IMG / "index.json").read_text())["sites"]
    places = load_sites()
    ids = list(args.id)
    if args.ids_file:
        listed = read_ids(args.ids_file.read_text())
        for sid, given in listed.items():
            if "lat" in given:
                places[sid] = {"id": sid, "acres": None, **given}
        ids += listed
    rough = rough_points()
    todo = [places[i] for i in dict.fromkeys(ids) if i in places and i not in rough and index.get(i, {}).get("m")]
    log.info("%d of %d sites have a photograph to match and a point of their own", len(todo), len(set(ids)))

    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else {"sites": {}}
    asked = json.loads(ASKED.read_text()) if ASKED.exists() else {}
    build = Build(manifest, asked)
    archives = list(ARCHIVES)
    if args.archives and any(inside(IL_BOX, s["lat"], s["lon"]) for s in todo):
        archives += illinois_counties()

    jobs: dict[str, list[Callable[[], None]]] = collections.defaultdict(list)
    for s in todo:
        chip = index[s["id"]]
        large = chip["m"] >= args.min_side or s["id"].startswith(LARGE_KINDS)
        if args.archives:
            for a in archives:
                if inside(a["box"], s["lat"], s["lon"]):
                    jobs[urlsplit(a["url"]).netloc].append(lambda a=a, s=s, m=chip["m"]: build.archive(a, s, m))
        if args.naip and large:
            jobs[PC_HOST].append(lambda s=s, c=chip: build.naip(s, c["m"], c.get("d0"), c["d"]))
        if args.sat and large:
            jobs[PC_HOST].append(lambda s=s, m=chip["m"]: build.satellite(s, m))
    log.info("jobs: %s", {k: len(v) for k, v in jobs.items()})

    def run(host: str) -> None:
        with ThreadPoolExecutor(max_workers=OPEN_AT_ONCE.get(host, 1)) as host_pool:
            for n, _ in enumerate(host_pool.map(lambda job: job(), jobs[host]), 1):
                if n % 20 == 0:
                    log.info("%s %d/%d %s", host, n, len(jobs[host]), dict(build.count))
                    build.save(archives)

    with ThreadPoolExecutor(max_workers=max(1, len(jobs))) as pool:
        list(pool.map(run, list(jobs)))
    build.save(archives)
    log.info("done: %s", dict(build.count))
    return 1 if build.count["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
