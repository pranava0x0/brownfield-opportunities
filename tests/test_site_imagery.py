"""Request pacing and the 3-band retry of scripts/build_site_imagery.py. No network."""
import threading
from types import SimpleNamespace

import pytest

pytest.importorskip("numpy")
pytest.importorskip("PIL")

from scripts import build_site_imagery as si  # noqa: E402


def test_requests_start_at_least_1_5_s_apart_across_workers(monkeypatch):
    now, starts = [1000.0], []
    clock = SimpleNamespace(monotonic=lambda: now[0], sleep=lambda s: now.__setitem__(0, now[0] + s))

    def request(*args, **kwargs):
        starts.append(now[0])
        return SimpleNamespace(status_code=200)

    monkeypatch.setattr(si, "time", clock)
    monkeypatch.setattr(si, "_last_request", [0.0])
    monkeypatch.setattr(si._session, "request", request)
    threads = [threading.Thread(target=si._throttled, args=("GET", "https://example.org")) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert len(starts) == 4
    assert all(b - a >= 1.5 for a, b in zip(sorted(starts), sorted(starts)[1:]))


def _responses(monkeypatch, tmp_path, *codes):
    queue = [SimpleNamespace(status_code=c) for c in codes]
    monkeypatch.setattr(si, "CACHE", tmp_path)
    monkeypatch.setattr(si, "_throttled", lambda *a, **k: queue.pop(0))


@pytest.mark.parametrize("code", [400, 404, 422])
def test_no_data_on_the_retry_is_none(monkeypatch, tmp_path, code):
    _responses(monkeypatch, tmp_path, 400, code)
    assert si.crop_item("item", (0, 0, 1, 1)) is None


@pytest.mark.parametrize("code", [204, 401, 403, 501])
def test_any_other_status_on_the_retry_raises_and_logs(monkeypatch, tmp_path, caplog, code):
    _responses(monkeypatch, tmp_path, 404, code)
    with pytest.raises(RuntimeError):
        si.crop_item("item", (0, 0, 1, 1))
    assert f"HTTP {code}" in caplog.text


def test_a_listed_site_carries_its_own_area_and_point():
    got = si.read_ids("A\t12.5\t40.1\t-80.2\nB\t\t41\t-81\n\nC\nD\t7\n")
    assert got == {"A": {"acres": 12.5, "lat": 40.1, "lon": -80.2}, "B": {"lat": 41.0, "lon": -81.0}, "C": {}, "D": {"acres": 7.0}}


@pytest.mark.parametrize("broken, want", [({"2011"}, {"d0": "2013-06-01"}), ({"2011", "2013"}, {}), (set(), {"d0": "2011-06-01"})])
def test_a_broken_old_capture_does_not_cost_the_site_its_photograph(monkeypatch, tmp_path, broken, want):
    import numpy as np
    monkeypatch.setattr(si, "OUT_DIR", tmp_path)
    monkeypatch.setattr(si, "search_items", lambda bbox: [{"id": y, "date": f"{y}-06-01", "gsd": 1.0} for y in ("2011", "2013", "2024")])

    def crop(item, bbox):
        if item in broken:
            raise si.requests.HTTPError("424 Client Error")
        return np.full((5, si.CHIP_H, si.CHIP_W), 90, dtype=np.uint8)

    monkeypatch.setattr(si, "crop_item", crop)
    entry = si.build_one({"id": "X", "lat": 40.0, "lon": -80.0, "acres": None}, early=True, force=False)
    assert entry["d"] == "2024-06-01" and (tmp_path / "X.avif").exists()
    assert {k: entry[k] for k in ("d0", "e") if k in entry} == want       # no "e": the next run asks again


def test_a_black_capture_does_not_fill_the_frame():
    np = pytest.importorskip("numpy")
    arr = np.full((5, 10, 20), 90, dtype="uint8")
    assert si.fills_frame(arr)
    assert not si.fills_frame(None)
    black = arr.copy()
    for level in (0, 1):                         # marked as covered, holds nothing
        black[:3] = level
        assert not si.fills_frame(black)
    part = arr.copy()
    part[4, :, :4] = 0
    assert not si.fills_frame(part)


def test_an_empty_file_is_not_a_stored_photograph(tmp_path):
    path = tmp_path / "a.avif"
    assert not si.stored(path)
    path.touch()
    assert not si.stored(path)
    path.write_bytes(b"x")
    assert si.stored(path)
