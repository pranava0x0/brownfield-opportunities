"""Pure logic of scripts/build_overlay_flood.py. No network."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts import build_overlay_flood as bf  # noqa: E402


def test_a_mapped_point_keeps_zone_and_flag():
    assert bf.row_for("EIA-1", "AE", True) == {"id": "EIA-1", "flood_zone": "AE", "in_sfha": True}
    assert bf.row_for("EIA-1", "X", False) == {"id": "EIA-1", "flood_zone": "X", "in_sfha": False}


def test_an_unmapped_point_is_unknown_not_outside():
    assert bf.row_for("EIA-1", None, None) == {"id": "EIA-1"}


def test_a_zone_without_a_flag_keeps_the_flag_unknown():
    assert bf.row_for("EIA-1", "D", None) == {"id": "EIA-1", "flood_zone": "D"}
