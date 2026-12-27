"""Shared setup: import path, no network, no reads of the shipped data as "prior output"."""
import socket
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

LOCAL = ("127.", "::1", "localhost")
PROXY_VARS = ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy")


@pytest.fixture(scope="session", autouse=True)
def no_network():
    """A test that forgets to stub a request fails here instead of calling EPA."""
    with pytest.MonkeyPatch.context() as mp:
        real = socket.socket.connect

        def connect(self, address):
            host = address[0] if isinstance(address, tuple) else "localhost"  # unix sockets are local
            if not str(host).startswith(LOCAL):
                raise RuntimeError(f"tests must not use the network (tried {address})")
            return real(self, address)

        mp.setattr(socket.socket, "connect", connect)
        for name in PROXY_VARS:  # a local proxy would let a request out
            mp.delenv(name, raising=False)
        yield


@pytest.fixture(autouse=True)
def no_shipped_prior_output(monkeypatch, tmp_path_factory):
    """Connectors seed from their previous output. Unit tests start with none,
    so they neither depend on docs/data nor can overwrite it."""
    from connectors.base import Connector
    monkeypatch.setattr(Connector, "OUTPUT_DIR", tmp_path_factory.getbasetemp() / "no-prior-output")
