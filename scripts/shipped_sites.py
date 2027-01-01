"""Every site the atlas ships, by the id the atlas gives it.

The program inventories come first. The plants, bases and Energy Department units are built
in overlaySites() in build/corpus.mjs, which adds the same prefixes. Standard library only.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

PROGRAM_FILES = ("superfund-npl.json", "epa-acres.json", "dod-fuds.json", "dod-brac.json")
# File, key of its list, and the prefix the atlas puts before the id in the file.
OVERLAY_FILES = (
    ("coal-plants.json", "plants", ""), ("retired-industrial.json", "sites", ""),
    ("ap1000-sites.json", "sites", "MIL-"), ("nuclear-civilian-sites.json", "sites", "NPP-"),
    ("hanford-e2e.json", "parcels", "DOE-"), ("srs-e2e.json", "parcels", "DOE-"), ("portsmouth-e2e.json", "parcels", "DOE-"),
    ("paducah-e2e.json", "parcels", "DOE-"), ("wipp-e2e.json", "parcels", "DOE-"),
)
DOE_STATE = {"hanford-e2e.json": "WA", "srs-e2e.json": "SC", "portsmouth-e2e.json": "OH", "paducah-e2e.json": "KY", "wipp-e2e.json": "NM"}


def overlay_sites(data_dir: Path) -> dict[str, dict[str, Any]]:
    """Plants, bases and Energy Department units. A file that is absent adds none."""
    out: dict[str, dict[str, Any]] = {}
    for name, key, prefix in OVERLAY_FILES:
        path = data_dir / name
        if not path.exists():
            continue
        for rec in json.loads(path.read_text()).get(key, []):
            sid = prefix + rec["id"]
            out[sid] = {**rec, "id": sid, **({"state": DOE_STATE[name]} if name in DOE_STATE else {})}
    return out


def shipped_sites(data_dir: Path) -> dict[str, dict[str, Any]]:
    """{id: record} for every shipped site. A missing program inventory is an error."""
    out: dict[str, dict[str, Any]] = {}
    for name in PROGRAM_FILES:
        path = data_dir / name
        if not path.exists():
            raise FileNotFoundError(f"program inventory missing: {path}")
        for rec in json.loads(path.read_text()).get("sites", []):
            out[rec["id"]] = rec
    return {**overlay_sites(data_dir), **out}
