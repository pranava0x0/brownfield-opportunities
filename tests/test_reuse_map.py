"""Check replay map geometry and its join to published imagery."""
import json
import re
from pathlib import Path

import pytest

from scripts.reuse_map import ROOT, build_map, fit_projection, svg_ring


def test_projection_keeps_north_up_and_closes_rings() -> None:
    points = [(-90.0, 37.0), (-88.0, 37.0), (-88.0, 42.0), (-90.0, 37.0)]
    project = fit_projection(points)
    west, south = project(-90, 37)
    east, north = project(-88, 42)
    assert 0 < west < east < 320
    assert 0 < north < south < 500
    assert svg_ring(points, project) == f"M{west:g},{south:g} {east:g},{south:g} {east:g},{north:g}Z"


def test_real_county_geometry_and_cohort_locations() -> None:
    replay = build_map()
    assert len(replay.counties) == len({county.fips for county in replay.counties}) == 102
    assert all(re.fullmatch(r"(?:M[0-9., ]+Z)+", county.d) for county in replay.counties)
    rows = json.loads((ROOT / "docs/data/reuse-awards.json").read_text())["rows"]
    assert set(replay.sites) == {row["id"] for row in rows}
    assert replay.sites["EIA-892"].y < replay.sites["EIA-889"].y
    assert replay.sites["EIA-6017"].x > replay.sites["EIA-6016"].x


def test_imagery_requires_capture_date_and_published_file(tmp_path: Path) -> None:
    data = tmp_path / "docs/data"
    chips = tmp_path / "docs/img/s"
    data.mkdir(parents=True)
    chips.mkdir(parents=True)
    for name in ("us-counties-topo.json", "coal-plants.json", "reuse-awards.json"):
        (data / name).symlink_to(ROOT / "docs/data" / name)
    index = {"sites": {"EIA-889": {"d0": "2009-07-18", "d": "2023-06-19"},
                       "EIA-892": {"d": None}, "EIA-861": None}}
    (chips.parent / "index.json").write_text(json.dumps(index))
    (chips / "EIA-889.avif").write_bytes(b"published image")
    (chips / "EIA-889.0.avif").touch()

    replay = build_map(tmp_path)
    assert [image.src for image in replay.sites["EIA-889"].images] == ["img/s/EIA-889.avif"]
    assert str(replay.sites["EIA-889"].images[0].date) == "2023-06-19"
    assert not replay.sites["EIA-892"].images
    assert not replay.sites["EIA-861"].images

    (chips / "EIA-889.0.avif").write_bytes(b"published image")
    images = build_map(tmp_path).sites["EIA-889"].images
    assert [image.src for image in images] == ["img/s/EIA-889.0.avif", "img/s/EIA-889.avif"]


def test_published_map_matches_frozen_inputs() -> None:
    published = ROOT / "docs/data/reuse-map.json"
    assert published.read_text() == build_map().model_dump_json() + "\n"


def test_awards_manifest_is_required(tmp_path: Path) -> None:
    data = tmp_path / "docs/data"
    data.mkdir(parents=True)
    (data / "us-counties-topo.json").symlink_to(ROOT / "docs/data/us-counties-topo.json")
    with pytest.raises(FileNotFoundError, match="reuse-awards.json"):
        build_map(tmp_path)
