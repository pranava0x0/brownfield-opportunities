#!/usr/bin/env python3
"""Request every citation URL the site ships and report the dead ones. Uses the network.

    python3 scripts/check_citations.py          # all, about 1.5 s per URL on a shared host
    python3 scripts/check_citations.py --list   # print the URLs, no requests

Exit 1 when a server says a page is gone. A refusal (403, 429), a server error
or no answer proves nothing about the page, so those are listed for a person to
open and do not fail the run.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "docs" / "data"
DELAY_S = 1.5
INCONCLUSIVE = {403, 429, 502, 503, 504}
OVERLAYS = [("coal-conversions.json", "assets", "source_url"), ("federal-clean-energy.json", "sites", "solicitation_url"),
            ("ports.json", "sites", "source_url"), ("shipyards.json", "sites", "source_url"), ("nickel-anchors.json", "sites", "source_url"),
            ("manufacturing-facilities.json", "sites", "source_url"), ("manufacturing-facilities.json", "requirements", "source_url"),
            ("manufacturing-facilities.json", "sites", "award_source_url"),
            ("state-datacenter-policy.json", "incentives", "source_url"), ("state-datacenter-policy.json", "rules", "source_url")]


REPO_PREFIX_END = "/blob/main/"


def missing_repo_files() -> list[str]:
    """Paths the sources link to in this repository (`GH + "path"`) that are not in the tree."""
    text = (ROOT / "docs/engine/sources.mjs").read_text()
    return [p for p in re.findall(r'GH \+ "([^"]+)"', text) if not (ROOT / p).is_file()]


def citations() -> dict[str, str]:
    """url -> where it is cited (first place found)."""
    found: dict[str, str] = {}
    for url in re.findall(r'https://[^\s"\'`<>]+', (ROOT / "docs/engine/sources.mjs").read_text()):
        if not url.endswith(REPO_PREFIX_END):             # the prefix of links to our own files, checked on disk
            found.setdefault(url, "docs/engine/sources.mjs")
    for name, key, field in OVERLAYS:
        for rec in json.loads((DATA / name).read_text())[key]:
            found.setdefault(rec.get(field) or "", name)
    for path in sorted(DATA.glob("*-e2e.json")):          # the DOE site dossiers
        d = json.loads(path.read_text())
        rows = d["parcels"] + list(d.get("facility_types", {}).values()) + d.get("infrastructure", [])
        for rec in rows:
            found.setdefault(rec.get("source_url") or "", path.name)
        for parcel in d["parcels"]:
            for cell in parcel.get("facility_fit", []):
                for src in cell.get("sources") or []:
                    found.setdefault(src.get("url") or "", f"{path.name} {parcel['id']}/{cell['type']}")
    found.pop("", None)
    return found


def status(url: str, method: str) -> int | None:
    req = urllib.request.Request(url, method=method, headers={"User-Agent": "brownfield-citation-check"})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status
    except urllib.error.HTTPError as err:
        return err.code
    except OSError:
        return None


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--list", action="store_true")
    args = ap.parse_args()
    urls = citations()
    if args.list:
        print("\n".join(urls))
        return 0
    last: dict[str, float] = {}
    dead = unclear = 0
    for path in missing_repo_files():
        dead += 1
        print(f"DEAD docs/engine/sources.mjs: {path} (no such file in the repository)")
    for url, where in urls.items():
        host = urlsplit(url).netloc
        for method in ("HEAD", "GET"):                    # some hosts refuse HEAD; a GET settles it
            time.sleep(max(0.0, last.get(host, 0) + DELAY_S - time.monotonic()))
            code = status(url, method)
            last[host] = time.monotonic()
            if code is not None and (code < 400 or code in (403, 429)):
                break
        if code is None or code in INCONCLUSIVE:
            unclear += 1
            print(f"OPEN BY HAND {where}: {url} ({code or 'no answer'})")
        elif code >= 400:
            dead += 1
            print(f"DEAD {where}: {url} ({code})")
    print(f"{len(urls)} citation URLs: {dead} dead, {unclear} to open by hand")
    return 1 if dead else 0


if __name__ == "__main__":
    sys.exit(main())
