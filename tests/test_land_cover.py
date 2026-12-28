"""Pure logic of scripts/build_land_cover.py; no network."""
from __future__ import annotations

import json
import math
import sys
from collections import Counter
from pathlib import Path

import pytest
import requests

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))

import build_land_cover as lc  # noqa: E402

SQUARE = [[[-90.0, 40.0], [-90.0, 40.1], [-89.9, 40.1], [-89.9, 40.0], [-90.0, 40.0]]]
HOLE = [[-89.98, 40.02], [-89.92, 40.02], [-89.92, 40.08], [-89.98, 40.08], [-89.98, 40.02]]


def _haversine_m(a: list[float], b: list[float]) -> float:
    lon1, lat1, lon2, lat2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371008.8 * math.asin(math.sqrt(h))


# --- footprint geometry ---


@pytest.mark.parametrize("lat", [25, 40, 48, 64])
@pytest.mark.parametrize("acres", [5, 500, 50_000])
def test_circle_area_is_within_one_percent(lat: float, acres: float) -> None:
    ring = lc.circle_rings(lat, -100.0, acres)[0]
    assert ring[0] == ring[-1]
    assert lc.polygon_acres([ring]) == pytest.approx(acres, rel=0.01)
    # Independent check on a sphere: every vertex sits one equal-area radius out.
    radius = math.sqrt(acres * lc.SQ_M_PER_ACRE / math.pi)
    for vertex in ring[::8]:
        assert _haversine_m([-100.0, lat], vertex) == pytest.approx(radius, rel=0.01)


def test_circle_is_clockwise_so_the_service_reads_it_as_exterior() -> None:
    assert lc.ring_signed_acres(lc.circle_rings(40, -90, 100)[0]) > 0


def test_holes_are_subtracted() -> None:
    assert lc.polygon_acres(SQUARE + [HOLE]) == pytest.approx(lc.polygon_acres(SQUARE) * 0.64, rel=0.001)


def test_degenerate_ring_has_no_area() -> None:
    assert lc.polygon_acres([]) == 0
    assert lc.polygon_acres([[[-90, 40], [-90, 41]]]) == 0


def test_simplify_caps_vertices_and_keeps_area() -> None:
    n = 9000
    ring = [[-90 + 0.1 * math.sin(2 * math.pi * i / n), 40 + 0.1 * math.cos(2 * math.pi * i / n)] for i in range(n + 1)]
    out = lc.simplify_rings([ring], 1500)
    assert sum(len(r) for r in out) <= 1500
    assert lc.polygon_acres(out) == pytest.approx(lc.polygon_acres([ring]), rel=0.01)


def test_simplify_leaves_small_polygons_alone() -> None:
    assert lc.simplify_rings(SQUARE, 1500) == SQUARE


# --- land cover ---


def test_class_groups_are_disjoint() -> None:
    groups = [lc.DEVELOPED_OPEN, lc.DEVELOPED, lc.WATER_WETLAND, lc.FOREST]
    assert sum(len(g) for g in groups) == len(set().union(*groups))


def test_histogram_index_maps_to_class_value() -> None:
    counts = [0] * 25
    counts[21], counts[24] = 64, 2329
    assert lc.parse_histogram({"histograms": [{"min": -0.5, "max": 24.5, "counts": counts}]}) == {21: 64, 24: 2329}


def test_histogram_that_does_not_start_at_zero() -> None:
    assert lc.parse_histogram({"histograms": [{"min": 10.5, "counts": [7, 0, 3]}]}) == {11: 7, 13: 3}


def test_shares() -> None:
    classes = {11: 10, 21: 20, 22: 5, 23: 5, 24: 10, 41: 15, 81: 25, 90: 5, 95: 5}
    acres = 100 * lc.PIXEL_ACRES
    out = lc.cover_shares(classes, acres)
    assert out["developed_share"] == 0.2
    assert out["developed_open_space_share"] == 0.2
    assert out["water_wetland_share"] == 0.2
    assert out["forest_share"] == 0.15
    assert out["open_share"] == 0.6
    assert out["open_acres"] == round(acres * 0.6)


def test_fully_built_frame_has_zero_open_acres() -> None:
    out = lc.cover_shares({24: 100}, 22.0)
    assert (out["open_share"], out["open_acres"]) == (0, 0)


@pytest.mark.parametrize("payload", [{}, {"histograms": []}, {"histograms": [{"min": -0.5, "counts": []}]}])
def test_empty_histogram_yields_no_fields(payload: dict) -> None:
    assert lc.cover_shares(lc.parse_histogram(payload), 100.0) == {}


def test_background_pixels_and_partial_coverage_are_not_read_as_open() -> None:
    assert lc.cover_shares({0: 1000}, 222.0) == {}
    assert lc.cover_shares({81: 100}, 1000.0) == {}  # 22 of 1,000 acres seen


# --- which sites are measured ---


def _site(sid: str, **over: object) -> dict:
    return {"id": sid, "program": "brownfield", "lat": 40.0, "lon": -90.0, "acres": 50.0,
            "doubt": None, "flag": None, "approx": False, **over}


def test_frames_keep_trusted_areas_and_say_why_others_are_left_out() -> None:
    corpus = [
        _site("small", acres=6), _site("big", acres=600), _site("tiny", acres=2),
        _site("doubt", acres=None, doubt=13000), _site("plume", acres=None, flag="water_or_plume"),
        _site("none", acres=None), _site("shared", approx=True), _site("nopoint", lat=None),
        _site("SF", program="superfund", approx=True, acres=100),
    ]
    frames, excluded = lc.build_frames(corpus, 5, {"SF": SQUARE}, {"small"})
    assert [(f["id"], f["frame"]) for f in frames] == [("small", "circle"), ("big", "circle"), ("SF", "boundary")]
    assert dict(excluded) == {
        "brownfield: below minimum": 1, "brownfield: area in doubt": 1, "brownfield: area flagged": 1,
        "brownfield: no area": 1, "brownfield: point only approximate": 1, "brownfield: no usable coordinates": 1}


def test_site_ruled_out_by_our_own_home_count_keeps_its_row() -> None:
    site = _site("RSR", program="superfund", acres=None, doubt=8794.8, homes=9189)
    frames, _ = lc.build_frames([site], 5, {"RSR": SQUARE}, set())
    assert [f["id"] for f in frames] == ["RSR"]


# --- structures ---


def test_structure_stats() -> None:
    payload = {"features": [
        {"attributes": {"OCC_CLS": "Residential", "n": 30, "area_m2": lc.SQ_M_PER_ACRE}},
        {"attributes": {"OCC_CLS": "Industrial", "n": 2, "area_m2": lc.SQ_M_PER_ACRE}},
        {"attributes": {"OCC_CLS": None, "n": 1, "area_m2": None}},
    ]}
    assert lc.structure_stats(payload, 10.0) == {
        "structures": 33, "residential_structures": 30, "built_footprint_share": 0.2}


def test_no_buildings_is_a_measured_zero_but_a_missing_result_is_not() -> None:
    assert lc.structure_stats({"features": []}, 10.0)["structures"] == 0
    assert lc.structure_stats({}, 10.0) == {}


def test_built_share_never_exceeds_one() -> None:
    payload = {"features": [{"attributes": {"OCC_CLS": "Industrial", "n": 1, "area_m2": 1e9}}]}
    assert lc.structure_stats(payload, 5.0)["built_footprint_share"] == 1


# --- cache ---


def test_cache_key_is_stable_and_sensitive() -> None:
    query = {"b": 1, "a": 2}
    key = lc.cache_key("ACRES-1", "nlcd", SQUARE, query)
    assert key == lc.cache_key("ACRES-1", "nlcd", [[p[:] for p in SQUARE[0]]], {"a": 2, "b": 1})
    assert key == "ACRES-1-nlcd-" + key.rsplit("-", 1)[1]
    assert key != lc.cache_key("ACRES-1", "structures", SQUARE, query)
    assert key != lc.cache_key("ACRES-1", "nlcd", SQUARE, {"a": 3, "b": 1})
    assert key != lc.cache_key("ACRES-1", "nlcd", lc.circle_rings(40, -90, 5), query)


def test_unreadable_cache_file_is_ignored(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(lc, "CACHE_DIR", tmp_path)
    (tmp_path / "x.json").write_text("{trunc")
    assert lc.read_cache("x") is None
    assert lc.read_cache("absent") is None


# --- failures ---


class FakeResponse:
    def __init__(self, body: object, status: int = 200) -> None:
        self.body, self.status_code = body, status

    def json(self) -> object:
        if isinstance(self.body, Exception):
            raise self.body
        return self.body


class FakeSession:
    def __init__(self, replies: list) -> None:
        self.headers: dict[str, str] = {}
        self.replies, self.calls = replies, 0

    def post(self, *_: object, **__: object) -> FakeResponse:
        reply = self.replies[min(self.calls, len(self.replies) - 1)]
        self.calls += 1
        if isinstance(reply, Exception):
            raise reply
        return reply


def _host(replies: list) -> tuple[lc.Host, FakeSession, list[float]]:
    session, sleeps = FakeSession(replies), []
    return lc.Host("test", math.inf, session=session, sleep=sleeps.append), session, sleeps


def test_error_object_with_http_200_is_an_error() -> None:
    with pytest.raises(lc.ServiceError):
        lc.check_payload({"error": {"code": 400, "message": "bad"}})
    with pytest.raises(lc.TransientError):
        lc.check_payload({"error": {"code": 503, "message": "busy"}})
    with pytest.raises(lc.BlockedError):
        lc.check_payload({"error": {"code": 499, "message": "Token Required"}})
    with pytest.raises(lc.TransientError):
        lc.check_payload([])


def test_transient_failures_back_off_from_ten_seconds_then_succeed() -> None:
    host, session, sleeps = _host([FakeResponse({}, 503), requests.Timeout("slow"),
                                   FakeResponse(ValueError("html")), FakeResponse({"ok": 1})])
    assert host.post("u", {}) == {"ok": 1}
    assert session.calls == 4
    assert [s for s in sleeps if s >= 10] == [10, 20, 40]


def test_blocked_is_not_retried() -> None:
    host, session, _ = _host([FakeResponse({}, 403)])
    with pytest.raises(lc.BlockedError):
        host.post("u", {})
    assert session.calls == 1


def _frames(n: int) -> list[dict]:
    return [{"id": f"S{i}", "program": "fuds", "frame": "circle", "frame_acres": 50.0,
             "rings": lc.circle_rings(40, -90 + i, 50)} for i in range(n)]


def test_failed_site_is_listed_and_the_run_continues(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(lc, "CACHE_DIR", tmp_path)
    good = FakeResponse({"histograms": [{"min": 80.5, "counts": [225]}]})
    host, session, _ = _host([FakeResponse({"error": {"code": 400, "message": "bad"}}), good])
    failed: dict[str, str] = {}
    frames = _frames(3)
    lc.run_service("nlcd", frames, host, failed)
    assert list(failed) == ["S0"]
    assert lc.build_record(frames[0]) is None
    row = lc.build_record(frames[1])
    assert row["open_share"] == 1 and "structures" not in row
    lc.run_service("nlcd", frames[1:], host, failed)  # resume: both served from cache
    assert session.calls == 3


def test_blocked_host_stops_after_one_site(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(lc, "CACHE_DIR", tmp_path)
    host, session, _ = _host([FakeResponse({}, 401)])
    failed: dict[str, str] = {}
    lc.run_service("structures", _frames(5), host, failed)
    assert session.calls == 1 and list(failed) == ["S0"]


def test_expired_budget_fetches_nothing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(lc, "CACHE_DIR", tmp_path)
    host, session, _ = _host([FakeResponse({})])
    host.deadline = 0.0
    lc.run_service("nlcd", _frames(2), host, {})
    assert session.calls == 0


def test_a_boundary_set_aside_for_its_homes_is_still_measured():
    """Regression: dropping it from the file would erase the home count that set it aside."""
    row = {"id": "SF", "program": "superfund", "acres": None, "doubt": 8795.0, "homes": 9189}
    assert lc.measurable(row)["acres"] == 8795.0
    assert lc.measurable(row)["doubt"] is None


def test_a_size_in_doubt_for_any_other_reason_stays_out():
    typo = {"id": "ACRES-9", "program": "brownfield", "acres": None, "doubt": 13000.0, "homes": None}
    assert lc.measurable(typo) is typo
    plain = {"id": "SF1", "program": "superfund", "acres": 120.0, "doubt": None, "homes": None}
    assert lc.measurable(plain) is plain


# --- shrink guard ---


def _rows(n: int, cover: int, structures: int) -> list[dict]:
    return [{"id": str(i), **({"open_share": 0.5} if i < cover else {}),
             **({"structures": 0} if i < structures else {})} for i in range(n)]


def test_shrunk_counts_rows_and_each_measurement() -> None:
    prior = _rows(100, 100, 100)
    assert lc.shrunk(prior, _rows(90, 90, 90)) == []
    assert lc.shrunk(prior, _rows(89, 89, 89))[0] == "rows 100 -> 89"
    assert lc.shrunk(prior, _rows(100, 5, 100)) == ["rows with land cover 100 -> 5"]  # one dead thread
    assert lc.shrunk([], []) == []


@pytest.mark.parametrize("allow", [False, True])
def test_main_refuses_to_shrink_the_existing_file(tmp_path, monkeypatch, allow: bool) -> None:
    out = tmp_path / "land-cover.json"
    before = json.dumps({"sites": _rows(8, 8, 8), "overlay_sites": _rows(2, 2, 2)})
    out.write_text(before)
    frame = {"id": "A", "program": "fuds"}
    monkeypatch.setattr(lc, "prefer_ipv4", lambda: None)
    monkeypatch.setattr(lc, "load_corpus", lambda: [])
    monkeypatch.setattr(lc, "load_boundaries", lambda refresh: {})
    monkeypatch.setattr(lc, "ranked_ids", lambda: set())
    monkeypatch.setattr(lc, "build_frames", lambda *a: ([frame], Counter()))
    monkeypatch.setattr(lc, "run_service", lambda *a: None)
    monkeypatch.setattr(lc, "build_record", lambda f: {**f, "structures": 0})
    args = ["--max-minutes", "0", "--output", str(out)] + (["--allow-shrink"] if allow else [])
    assert lc.main(args) == (0 if allow else 1)
    assert (out.read_text() == before) is not allow
