#!/usr/bin/env python3
"""Build the Illinois replay map from the atlas's county, plant and imagery data."""
from __future__ import annotations

import json
import logging
import math
import sys
from datetime import date
from pathlib import Path
from typing import Callable

from pydantic import BaseModel, Field, ValidationError

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from connectors.county_lookup import _accumulate_arc, _polygons_for_geometry

WIDTH, HEIGHT, MARGIN = 320, 500, 12
SOURCE_URL = "https://planetarycomputer.microsoft.com/dataset/naip"

Point = tuple[float, float]


class County(BaseModel):
    fips: str = Field(pattern=r"^17[0-9]{3}$")
    d: str = Field(min_length=1)


class Image(BaseModel):
    date: date
    src: str = Field(pattern=r"^img/s/EIA-[0-9]+(?:\.0)?\.avif$")


class Site(BaseModel):
    x: float = Field(ge=0, le=WIDTH)
    y: float = Field(ge=0, le=HEIGHT)
    images: list[Image]


class ReplayMap(BaseModel):
    counties: list[County] = Field(min_length=1)
    sites: dict[str, Site] = Field(min_length=1)
    source_url: str


def fit_projection(points: list[Point]) -> Callable[[float, float], Point]:
    west, east = min(x for x, _ in points), max(x for x, _ in points)
    south, north = min(y for _, y in points), max(y for _, y in points)
    lon_scale = math.cos(math.radians((north + south) / 2))
    scale = min((WIDTH - 2 * MARGIN) / ((east - west) * lon_scale),
                (HEIGHT - 2 * MARGIN) / (north - south))

    def project(lon: float, lat: float) -> Point:
        x = WIDTH / 2 + (lon - (west + east) / 2) * lon_scale * scale
        y = HEIGHT / 2 - (lat - (south + north) / 2) * scale
        return round(x, 1), round(y, 1)

    return project


def svg_ring(ring: list[Point], project: Callable[[float, float], Point]) -> str:
    vertices = [f"{x:g},{y:g}" for x, y in (project(*point) for point in ring)]
    if vertices[0] == vertices[-1]:
        vertices.pop()
    return "M" + " ".join(vertices) + "Z"


def build_map(root: Path = ROOT) -> ReplayMap:
    data = root / "docs/data"
    topo = json.loads((data / "us-counties-topo.json").read_text())
    arcs = [_accumulate_arc(arc, topo["transform"]) for arc in topo["arcs"]]
    rings = {
        str(geom["id"]): [ring for polygon in _polygons_for_geometry(geom, arcs) for ring in polygon]
        for geom in topo["objects"]["counties"]["geometries"]
        if str(geom["id"]).startswith("17")
    }
    project = fit_projection([point for county in rings.values() for ring in county for point in ring])
    counties = [County(fips=fips, d="".join(svg_ring(ring, project) for ring in rings[fips]))
                for fips in sorted(rings)]

    awards = data / "reuse-awards.json"
    site_ids = [row["id"] for row in json.loads(awards.read_text())["rows"]]
    plants = {row["id"]: row for row in json.loads((data / "coal-plants.json").read_text())["plants"]}
    index = root / "docs/img/index.json"
    imagery = (json.loads(index.read_text()).get("sites") or {}) if index.exists() else {}
    sites = {}
    for site_id in dict.fromkeys(site_ids):
        plant = plants.get(site_id)
        if not plant or plant.get("state") != "IL" or plant.get("lon") is None or plant.get("lat") is None:
            logging.warning("Missing Illinois host coordinates for %s", site_id)
            continue
        x, y = project(plant["lon"], plant["lat"])
        images = []
        captures = imagery.get(site_id) or {}
        for key, suffix in (("d0", ".0"), ("d", "")):
            src = f"img/s/{site_id}{suffix}.avif"
            path = root / "docs" / src
            if captures.get(key) and path.is_file() and path.stat().st_size > 0:
                try:
                    images.append(Image(date=captures[key], src=src))
                except ValidationError:
                    logging.warning("Invalid imagery entry for %s (%s)", site_id, key)
        sites[site_id] = Site(x=x, y=y, images=sorted(images, key=lambda image: image.date))
    return ReplayMap(counties=counties, sites=sites, source_url=SOURCE_URL)


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    replay = build_map()
    output = ROOT / "docs/data/reuse-map.json"
    output.write_text(replay.model_dump_json() + "\n", encoding="utf-8")
    logging.info("Wrote %d counties and %d hosts", len(replay.counties), len(replay.sites))


if __name__ == "__main__":
    main()
