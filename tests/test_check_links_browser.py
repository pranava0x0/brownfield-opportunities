"""The link checker opens pages this project does not control (issue #51)."""
from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import pytest

pytest.importorskip("playwright")
SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "check_links_browser.py"
spec = importlib.util.spec_from_file_location("check_links_browser", SCRIPT)
mod = importlib.util.module_from_spec(spec)
sys.modules["check_links_browser"] = mod
spec.loader.exec_module(mod)


class FakeChromium:
    def __init__(self, sandbox_works: bool):
        self.sandbox_works = sandbox_works
        self.calls: list[dict] = []

    def launch(self, **kw):
        self.calls.append(kw)
        if kw.get("chromium_sandbox") and not self.sandbox_works:
            raise RuntimeError("sandbox failed")
        return object()


class FakePlaywright:
    def __init__(self, sandbox_works: bool):
        self.chromium = FakeChromium(sandbox_works)


def test_sandbox_is_requested_first():
    pw = FakePlaywright(sandbox_works=True)
    _, sandboxed = mod.launch(pw, allow_no_sandbox=False)
    assert sandboxed is True
    assert pw.chromium.calls == [{"chromium_sandbox": True}]


def test_no_sandbox_stops_the_run_unless_allowed():
    with pytest.raises(SystemExit):
        mod.launch(FakePlaywright(sandbox_works=False), allow_no_sandbox=False)


def test_no_sandbox_is_explicit_and_reported():
    pw = FakePlaywright(sandbox_works=False)
    _, sandboxed = mod.launch(pw, allow_no_sandbox=True)
    assert sandboxed is False
    assert pw.chromium.calls[-1] == {"chromium_sandbox": False}


def test_no_user_agent_is_set():
    assert "user_agent" not in SCRIPT.read_text()


@pytest.mark.parametrize("url,ok", [
    ("https://www.epa.gov/superfund", True),
    ("http://example.org/a", True),
    ("file:///etc/passwd", False),
    ("javascript:alert(1)", False),
    ("chrome://version", False),
    ("data:text/html,x", False),
    ("https://", False),
])
def test_only_web_links_are_opened(url, ok):
    assert mod.openable(url) is ok
    if not ok:
        assert mod.judge(None, url)["verdict"] == "ERROR"
