"""Serves docs/ on a free port and opens pages with outside hosts blocked.

`base_url` is one server for the run. `open_page(path)` returns a page once the
app has drawn a heading, and the test fails if the page threw or a local file
was missing. Outside requests (map tiles, aerial photos) are refused, so a run
never depends on another host.
"""
from __future__ import annotations

import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="session")
def base_url():
    port = _free_port()
    proc = subprocess.Popen([sys.executable, str(ROOT / "scripts" / "serve.py"), str(port)],
                            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    url = f"http://127.0.0.1:{port}"
    try:
        deadline = time.monotonic() + 10
        while True:
            try:
                urllib.request.urlopen(url + "/index.html", timeout=1).read()
                break
            except OSError as err:
                if proc.poll() is not None:
                    raise RuntimeError(f"scripts/serve.py exited: {proc.stderr.read().decode()}") from err
                if time.monotonic() > deadline:
                    raise RuntimeError(f"scripts/serve.py never answered: {err}") from err
                time.sleep(0.05)
        yield url
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


@pytest.fixture
def open_page(page, base_url):
    problems: list[str] = []
    page.on("pageerror", lambda e: problems.append(f"page error: {e}"))
    page.on("response", lambda r: problems.append(f"{r.status} {r.url}")
            if r.url.startswith(base_url) and r.status >= 400 else None)
    page.route(lambda url: not url.startswith(base_url), lambda route: route.abort())

    def go(path: str = "/"):
        page.goto(base_url + path)
        page.locator("#main h1").wait_for()
        return page

    yield go
    assert not problems, problems
