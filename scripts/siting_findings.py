#!/usr/bin/env python3
"""Sourced findings on what shapes siting in one state: laws, zoning, projects, needs.

The only writer of docs/data/siting-findings.json. The Best reuse view reads that file
(build/places.mjs), and a state gets a view by having rows here.

Steps:
  1. A researcher reads pages with `page` and writes raw findings as JSON.
  2. `quotes FILE` re-reads every source by code and says whether the quote is on the page.
  3. A different model re-opens the sources and writes verdicts: [{"id", "verdict", "note"}].
  4. `add FILE --verdicts FILE` merges the rows that both checks accept. The rule is
     local_records.decide(): a quote found by code and supported by the second model.

Usage:
  python3 scripts/siting_findings.py page URL [--find WORD]   # text of one page or PDF, cached
  python3 scripts/siting_findings.py quotes raw.json
  python3 scripts/siting_findings.py add raw.json --verdicts verdicts.json
  python3 scripts/siting_findings.py validate

Network rules: 1.5 s between requests to one host, across processes; a User-Agent that names
the project; a 401 or 403 is reported as blocked and never worked around.
"""
from __future__ import annotations

import argparse
import datetime as dt
import fcntl
import hashlib
import io
import json
import logging
import re
import sys
import time
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from local_records import decide, html_to_text, quote_in_text  # noqa: E402

OUTPUT = ROOT / "docs" / "data" / "siting-findings.json"
PAGE_CACHE = ROOT / ".cache" / "siting-findings"
USER_AGENT = "BrownfieldOpportunities/0.2 (siting research; public data)"
REQUEST_DELAY_S = 1.5
SOURCE_LABEL = "Researched laws, zoning, projects and needs that shape siting (quote checked by code, re-read by a second model)"
# A shortlink or a second rendering of a page. Cite the address the page gives as canonical.
SHORTLINK = re.compile(r"[?&](p=\d+|outputType=)|/node/\d+$")
log = logging.getLogger("siting_findings")


def _wait_turn(host: str) -> None:
    """Hold requests to one host 1.5 s apart, even when several processes ask at once."""
    PAGE_CACHE.mkdir(parents=True, exist_ok=True)
    with open(PAGE_CACHE / (re.sub(r"[^a-z0-9.-]", "_", host.lower()) + ".lock"), "a+") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        f.seek(0)
        last = float(f.read().strip() or 0)
        wait = REQUEST_DELAY_S - (time.time() - last)
        if wait > 0:
            time.sleep(wait)
        f.seek(0)
        f.truncate()
        f.write(str(time.time()))


def _pdf_text(content: bytes) -> str:
    from pypdf import PdfReader
    return "\n".join(p.extract_text() or "" for p in PdfReader(io.BytesIO(content)).pages)


def fetch(url: str) -> dict[str, Any]:
    """{"status": ok | blocked | dead | unfetchable, "text"}. Cached by URL; a temporary failure is not cached."""
    import requests
    if not url.startswith("https://"):
        raise ValueError(f"not an https address: {url}")
    PAGE_CACHE.mkdir(parents=True, exist_ok=True)
    path = PAGE_CACHE / (hashlib.sha256(url.encode()).hexdigest()[:16] + ".json")
    if path.exists():
        return json.loads(path.read_text())
    _wait_turn(urlparse(url).netloc)
    try:
        resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=60)
    except requests.RequestException as err:
        return {"url": url, "status": "unfetchable", "text": None, "why": type(err).__name__}
    if resp.status_code == 429 or resp.status_code >= 500:
        return {"url": url, "status": "unfetchable", "text": None, "why": f"HTTP {resp.status_code}"}
    out: dict[str, Any] = {"url": url, "http": resp.status_code, "text": None}
    if resp.status_code in (401, 403):
        out["status"] = "blocked"
    elif resp.status_code >= 400:
        out["status"] = "dead"
    else:
        kind = resp.headers.get("content-type", "").lower()
        try:
            out["text"] = (_pdf_text(resp.content) if "pdf" in kind or resp.content[:5] == b"%PDF-"
                           else re.sub(r"[ \t\r\f\v]+", " ", re.sub(r"\s*\n\s*", "\n", html_to_text(resp.content.decode("utf-8", errors="replace")))))
            out["status"] = "ok"
        except Exception as err:  # a damaged PDF is one unreadable source
            log.warning("%s: could not read: %s", url, err)
            out["status"] = "unfetchable"
    path.write_text(json.dumps(out, ensure_ascii=False))
    return out


def quote_check(row: dict[str, Any]) -> str:
    """quote_found | quote_missing | unfetchable | dead, in the words local_records.decide() reads."""
    page = fetch(row["source_url"])
    if page["status"] == "ok":
        return "quote_found" if quote_in_text(row["quote"], page["text"] or "") else "quote_missing"
    return "dead" if page["status"] == "dead" else "unfetchable"


def load(path: Path = OUTPUT) -> dict[str, Any]:
    if not path.exists():
        return {"schema_version": 1, "generated_at": "", "source": SOURCE_LABEL, "count": 0, "findings": []}
    return json.loads(path.read_text())


def check_payload(payload: dict[str, Any], today: Optional[dt.date] = None) -> int:
    """Schema, plus what a schema cannot say: unique ids and no date in the future."""
    from schema import SitingFindingsPayload
    model = SitingFindingsPayload.model_validate(payload)
    today_s = (today or dt.date.today()).isoformat()
    ids = [f.id for f in model.findings]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate finding ids")
    if model.count != len(ids):
        raise ValueError("count does not match the number of findings")
    for f in model.findings:
        if f.verified_at > today_s or (f.published and f.published > today_s):
            raise ValueError(f"{f.id}: date in the future")
        if SHORTLINK.search(f.source_url):
            raise ValueError(f"{f.id}: cite the page's canonical address, not {f.source_url}")
        if not f.id.startswith(f.state + "-"):
            raise ValueError(f"{f.id}: id must start with its state")
    return len(ids)


def merge(rows: list[dict[str, Any]], verdicts: dict[str, dict[str, Any]], *, path: Path = OUTPUT,
          checker=quote_check, today: Optional[dt.date] = None) -> tuple[list[str], list[tuple[str, str]]]:
    """Add the rows both checks accept. Returns (accepted ids, [(rejected id, reason)])."""
    payload = load(path)
    by_id = {f["id"]: f for f in payload["findings"]}
    accepted, rejected = [], []
    for row in rows:
        verdict = (verdicts.get(row["id"]) or {}).get("verdict")
        code = checker(row)
        status, _ = decide(code, verdict)
        if status not in ("accepted", "accepted_model_only"):
            rejected.append((row["id"], f"{code}, second model: {verdict or 'not read'}"))
            continue
        by_id[row["id"]] = {**row, "check": status}
        accepted.append(row["id"])
    out = {**payload, "generated_at": (today or dt.date.today()).isoformat(), "count": len(by_id),
           "findings": sorted(by_id.values(), key=lambda f: f["id"])}
    check_payload(out, today)
    path.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    return accepted, rejected


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("page", help="print the text of one page")
    p.add_argument("url")
    p.add_argument("--find", help="print only the lines around a word")
    p.add_argument("--limit", type=int, default=12000, help="characters to print")
    q = sub.add_parser("quotes", help="check every quote by code")
    q.add_argument("file", type=Path)
    a = sub.add_parser("add", help="merge accepted rows")
    a.add_argument("file", type=Path)
    a.add_argument("--verdicts", type=Path, required=True)
    sub.add_parser("validate", help="check the shipped file")
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    if args.cmd == "page":
        page = fetch(args.url)
        if page["status"] != "ok":
            print(f"{page['status']}: {page.get('why') or page.get('http')}")
            return 1
        text = page["text"] or ""
        if args.find:
            hits = [m.start() for m in re.finditer(re.escape(args.find), text, re.I)]
            text = "\n...\n".join(text[max(0, i - 300): i + 500] for i in hits[:8]) or f"'{args.find}' is not on the page"
        print(text[: args.limit])
        return 0
    if args.cmd == "quotes":
        bad = 0
        for row in json.loads(args.file.read_text()):
            result = quote_check(row)
            bad += result != "quote_found"
            print(f"{result:14} {row['id']}")
        return 1 if bad else 0
    if args.cmd == "add":
        verdicts = {v["id"]: v for v in json.loads(args.verdicts.read_text())}
        accepted, rejected = merge(json.loads(args.file.read_text()), verdicts)
        log.info("%d accepted, %d rejected", len(accepted), len(rejected))
        for rid, why in rejected:
            log.warning("rejected %s: %s", rid, why)
        return 0
    log.info("siting-findings.json OK: %d findings", check_payload(load()))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
