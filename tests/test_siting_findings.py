"""The findings file: only rows that pass both checks get in, and a blocked page is never retried another way."""
from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import siting_findings as sf  # noqa: E402

TODAY = dt.date(2026, 12, 29)


def row(**over):
    base = {"id": "VA-test", "state": "VA", "theme": "zoning", "title": "A test rule", "finding": "The county asks for a permit first.",
            "places": [{"fips": "51155", "name": "Pulaski County"}], "uses": ["dc"], "effect": "limits", "criterion": None,
            "source_url": "https://example.org/a", "source_title": "Minutes", "publisher": "County", "published": "2026-05",
            "quote": "a permit is required before any work", "verified_at": "2026-12-29"}
    return {k: v for k, v in {**base, **over}.items() if v is not None}


def add(tmp_path, rows, verdicts, code="quote_found"):
    out = tmp_path / "f.json"
    result = sf.merge(rows, {k: {"verdict": v} for k, v in verdicts.items()}, path=out, checker=lambda r: code, today=TODAY)
    return result, json.loads(out.read_text())


def test_a_row_needs_the_quote_and_the_second_model(tmp_path):
    (ok, bad), data = add(tmp_path, [row(), row(id="VA-unread"), row(id="VA-wrong")], {"VA-test": "supported", "VA-wrong": "contradicted"})
    assert ok == ["VA-test"]
    assert {b[0] for b in bad} == {"VA-unread", "VA-wrong"}
    assert [f["id"] for f in data["findings"]] == ["VA-test"] and data["findings"][0]["check"] == "accepted"


def test_a_quote_that_is_not_on_the_page_is_refused(tmp_path):
    (ok, bad), data = add(tmp_path, [row()], {"VA-test": "supported"}, code="quote_missing")
    assert ok == [] and data["count"] == 0 and "quote_missing" in bad[0][1]


def test_adding_twice_replaces_and_keeps_other_rows(tmp_path):
    add(tmp_path, [row(), row(id="VA-other")], {"VA-test": "supported", "VA-other": "supported"})
    _, data = add(tmp_path, [row(title="A newer rule")], {"VA-test": "supported"})
    assert data["count"] == 2 and {f["id"]: f["title"] for f in data["findings"]}["VA-test"] == "A newer rule"


@pytest.mark.parametrize("over", [{"verified_at": "2027-01-02"}, {"published": "2027-01"}, {"state": "NC"}, {"source_url": "http://example.org"},
                                  {"source_url": "https://example.org/?p=574205"}, {"source_url": "https://example.org/node/300476"}, {"source_url": "https://example.org/a/?outputType=amp"},
                                  {"effect": "forbids"}, {"places": [{"fips": "155", "name": "Pulaski"}]}, {"extra": 1}])
def test_a_bad_row_stops_the_write(tmp_path, over):
    with pytest.raises(ValueError):
        add(tmp_path, [row(**over)], {"VA-test": "supported"})
    assert not (tmp_path / "f.json").exists()


class Reply:
    def __init__(self, status, body=b"", kind="text/html"):
        self.status_code, self.content, self.headers = status, body, {"content-type": kind}


@pytest.fixture
def web(tmp_path, monkeypatch):
    import requests
    calls = []
    monkeypatch.setattr(sf, "PAGE_CACHE", tmp_path / "cache")
    monkeypatch.setattr(sf, "_wait_turn", lambda host: None)

    def serve(reply):
        monkeypatch.setattr(requests, "get", lambda url, **kw: (calls.append(kw["headers"]["User-Agent"]), reply)[1])
        return calls
    return serve


def test_a_blocked_page_is_reported_once_and_not_retried(web):
    calls = web(Reply(403))
    assert sf.fetch("https://example.org/a")["status"] == "blocked"
    assert sf.fetch("https://example.org/a")["status"] == "blocked"
    assert len(calls) == 1 and "BrownfieldOpportunities" in calls[0] and "Mozilla" not in calls[0]


def test_a_temporary_failure_is_asked_again(web):
    calls = web(Reply(503))
    assert sf.fetch("https://example.org/a")["status"] == "unfetchable"
    web(Reply(200, "<p>a permit is <b>required</b> before any work</p>".encode()))
    assert sf.quote_check(row()) == "quote_found"
    assert len(calls) == 2


def test_the_shipped_file_is_valid():
    assert sf.check_payload(sf.load()) >= 20
