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
