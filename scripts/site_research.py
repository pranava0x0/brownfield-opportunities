#!/usr/bin/env python3
"""Validate and merge per-site research dossiers into docs/data/site-research.json.

The daily research routine writes one JSON file per researched site (a
`schema.SiteResearch` object) and merges it with this script. It is the only
writer of the data file, so every entry passes the same checks:

  * the entry validates against `schema.SiteResearch` (extra fields rejected,
    every development and the summary carry at least one https citation);
  * the id exists in a shipped program inventory (Superfund, ACRES, FUDS, BRAC);
  * no date is in the future, and `next_review` falls after `researched_at`;
  * every development falls inside the search window (an entry with an older
    item is rejected; merging keeps the earlier of the two windows);
  * `next_review` follows the cadence rule (+30 days when a development is
    dated within the 90 days before `researched_at`, otherwise +90). `add`
    sets it, so a researcher cannot get it wrong; `validate` enforces it.

Merging is append-only: a replaced summary moves into `history`, and
developments are unioned (deduplicated by kind, date and source URL).

Usage:
  python3 scripts/site_research.py context <SITE_ID>     # shipped fields to verify
  python3 scripts/site_research.py add entry.json [...]   # validate + merge
  python3 scripts/site_research.py validate               # check the whole file
  python3 scripts/site_research.py due [--limit N]        # entries past next_review
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import logging
import sys
from pathlib import Path
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from schema import SiteResearch, SiteResearchPayload  # noqa: E402

log = logging.getLogger("site_research")

DATA_DIR = ROOT / "docs" / "data"
OUTPUT = DATA_DIR / "site-research.json"
PROGRAM_FILES = ("superfund-npl.json", "epa-acres.json", "dod-fuds.json", "dod-brac.json")
# Enrichment files whose fields help a researcher check what the site shows.
CONTEXT_FILES = ("infra-proximity.json", "parcel-owner.json", "epa-echo.json",
                 "epa-superfund-docs.json", "ai-summary.json", "coord-quality.json")
SOURCE_LABEL = "Per-site research: cited news, permits, filings and field checks"


class ResearchError(ValueError):
    """An entry that must not be merged."""


def _today() -> dt.date:
    return dt.date.today()


def _parse_day(value: str) -> dt.date:
    """Accept YYYY-MM or YYYY-MM-DD; a month resolves to its first day."""
    return dt.date.fromisoformat(value if len(value) == 10 else value + "-01")


REVIEW_SOON_DAYS = 30
REVIEW_LATER_DAYS = 90
RECENT_WINDOW_DAYS = 90
NEXT_REVIEW_PLACEHOLDER = "9999-12-31"  # replaced by normalize_entry before anything is written


def _month_end(value: str) -> dt.date:
    """A YYYY-MM date read as the month's last day; a full date unchanged."""
    if len(value) == 10:
        return dt.date.fromisoformat(value)
    first = dt.date.fromisoformat(value + "-01")
    return (first.replace(day=28) + dt.timedelta(days=4)).replace(day=1) - dt.timedelta(days=1)


def _window_day(value: str) -> str:
    """A YYYY-MM date read as the month's first day, for window comparisons."""
    return value if len(value) == 10 else value + "-01"


def expected_next_review(researched_at: str, item_dates: Iterable[str]) -> str:
    """The cadence rule. A month-only date counts as the month's last day, so a
    development that may fall inside the 90 days is treated as recent and the
    site is reviewed sooner rather than later."""
    researched = _parse_day(researched_at)
    recent = any(0 <= (researched - min(_month_end(d), researched)).days <= RECENT_WINDOW_DAYS
                 for d in item_dates)
    days = REVIEW_SOON_DAYS if recent else REVIEW_LATER_DAYS
    return (researched + dt.timedelta(days=days)).isoformat()


def normalize_entry(entry: dict[str, Any]) -> dict[str, Any]:
    """Set next_review from the entry's own items by the cadence rule, logging a change.

    Only call on an entry that already passed the schema (dates well formed)."""
    out = dict(entry)
    nxt = expected_next_review(out["researched_at"], [i["date"] for i in out.get("items") or []])
    if nxt != out.get("next_review"):
        log.info("%s: next_review %s -> %s (cadence rule)", out.get("id"), out.get("next_review"), nxt)
        out["next_review"] = nxt
    return out


def _schema_check(entry: dict[str, Any]) -> SiteResearch:
    try:
        return SiteResearch.model_validate(entry)
    except Exception as exc:
        raise ResearchError(f"{entry.get('id', '?') if isinstance(entry, dict) else '?'}: schema: {exc}") from exc


def load_corpus(data_dir: Path = DATA_DIR) -> dict[str, dict[str, Any]]:
    corpus: dict[str, dict[str, Any]] = {}
    for name in PROGRAM_FILES:
        path = data_dir / name
        if not path.exists():
            raise FileNotFoundError(f"program inventory missing: {path}")
        for rec in json.loads(path.read_text()).get("sites", []):
            corpus[rec["id"]] = rec
    return corpus


def load_payload(path: Path = OUTPUT) -> dict[str, Any]:
    if not path.exists():
        return {"schema_version": 1, "generated_at": "", "source": SOURCE_LABEL, "count": 0, "sites": []}
    return json.loads(path.read_text())


def check_entry(entry: dict[str, Any], corpus_ids: Iterable[str], today: dt.date) -> SiteResearch:
    """Schema-validate one entry and apply the checks the schema cannot express."""
    model = _schema_check(entry)
    if model.id not in set(corpus_ids):
        raise ResearchError(f"{model.id}: not a shipped site id (Superfund/ACRES/FUDS/BRAC)")
    researched = _parse_day(model.researched_at)
    dates: list[tuple[str, str]] = [("researched_at", model.researched_at),
                                    ("search_window_start", model.search_window_start)]
    for i, src in enumerate(model.summary_sources):
        dates.append((f"summary_sources[{i}].accessed", src.accessed))
        if src.published:
            dates.append((f"summary_sources[{i}].published", src.published))
    for i, item in enumerate(model.items):
        dates.append((f"items[{i}].date", item.date))
        for j, src in enumerate(item.sources):
            dates.append((f"items[{i}].sources[{j}].accessed", src.accessed))
            if src.published:
                dates.append((f"items[{i}].sources[{j}].published", src.published))
    for i, h in enumerate(model.history):
        dates.append((f"history[{i}].researched_at", h.researched_at))
    for label, value in dates:
        if _parse_day(value) > today:
            raise ResearchError(f"{model.id}: {label}={value} is in the future")
    if _parse_day(model.search_window_start) > researched:
        raise ResearchError(f"{model.id}: search_window_start is after researched_at")
    if _parse_day(model.next_review) <= researched:
        raise ResearchError(f"{model.id}: next_review must fall after researched_at")
    item_dates = [i.date for i in model.items]
    late = [d for d in item_dates if _window_day(d) > model.researched_at]
    if late:
        raise ResearchError(f"{model.id}: development dated {late[0]} is after researched_at={model.researched_at}")
    early = [d for d in item_dates if _window_day(d) < model.search_window_start]
    if early:
        raise ResearchError(f"{model.id}: development dated {early[0]} predates "
                            f"search_window_start={model.search_window_start}")
    expected = expected_next_review(model.researched_at, item_dates)
    if model.next_review != expected:
        raise ResearchError(f"{model.id}: next_review={model.next_review} breaks the cadence rule "
                            f"(expected {expected})")
    for note in model.validation:
        # EPA's flag says a federal agency is responsible for the site. It names no owner.
        if "owner" in note.field and (note.shipped_value or "").strip().lower() == "federal facility":
            raise ResearchError(f"{model.id}: \"Federal Facility\" is a classification; "
                                "check it under the field federal_facility, not owner")
    if not model.items and not model.no_new_developments:
        raise ResearchError(f"{model.id}: no developments listed; set no_new_developments=true "
                            "when the search window was searched and nothing was found")
    return model


def _item_key(item: dict[str, Any]) -> tuple[str, str, str]:
    first_url = item["sources"][0]["url"] if item.get("sources") else ""
    return (item["kind"], item["date"], first_url.rstrip("/"))


def _history_entry(dossier: dict[str, Any]) -> dict[str, Any]:
    entry = {"researched_at": dossier["researched_at"], "summary": dossier["summary"]}
    if dossier.get("summary_sources"):
        entry["summary_sources"] = dossier["summary_sources"]
    return entry


def _union_history(*lists: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """All history entries, newest first, deduplicated by (date, summary). Never truncated."""
    out: dict[tuple[str, str], dict[str, Any]] = {}
    for lst in lists:
        for h in lst:
            key = (h["researched_at"], h["summary"])
            if key not in out or (h.get("summary_sources") and not out[key].get("summary_sources")):
                out[key] = h
    return sorted(out.values(), key=lambda h: h["researched_at"], reverse=True)


def merge(existing: dict[str, Any] | None, new: SiteResearch) -> dict[str, Any]:
    """Return the merged dossier; never drops a prior summary, citation or development.

    The dossier with the later researched_at stays current, whatever order the
    files arrive in; the other one's summary moves into history. Ties go to the
    new entry, so re-running the same day updates the dossier.
    """
    incoming = new.model_dump(exclude_none=True)
    if not existing:
        return incoming
    if incoming["researched_at"] >= existing["researched_at"]:
        current, older = incoming, existing
    else:
        current, older = dict(existing), incoming
    merged = dict(current)
    archived = []
    if older.get("summary") and older["summary"] != current["summary"]:
        archived.append(_history_entry(older))
    merged["history"] = _union_history(current.get("history") or [], older.get("history") or [], archived)
    if not merged["history"]:
        merged.pop("history")
    seen = {_item_key(i) for i in merged.get("items", [])}
    for old in older.get("items") or []:
        if _item_key(old) not in seen:
            merged.setdefault("items", []).append(old)
            seen.add(_item_key(old))
    merged["items"] = sorted(merged.get("items", []), key=lambda i: i["date"], reverse=True)
    # Older developments came from an earlier search whose window covered them,
    # so the merged dossier's coverage starts at the earlier of the two windows.
    merged["search_window_start"] = min(current["search_window_start"], older["search_window_start"])
    return normalize_entry(merged)


def write_payload(sites: list[dict[str, Any]], path: Path = OUTPUT) -> dict[str, Any]:
    payload = {
        "schema_version": 1,
        "generated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": SOURCE_LABEL,
        "count": len(sites),
        "sites": sorted(sites, key=lambda s: s["id"]),
    }
    SiteResearchPayload.model_validate(payload)
    path.write_text(json.dumps(payload, separators=(",", ":"), ensure_ascii=False))
    return payload


def add_entries(entries: list[dict[str, Any]], *, path: Path = OUTPUT, data_dir: Path = DATA_DIR,
                today: dt.date | None = None) -> dict[str, Any]:
    today = today or _today()
    corpus_ids = load_corpus(data_dir).keys()
    # all-or-nothing: schema first, so normalize_entry only sees well-formed dates.
    # next_review is derived, so an entry may omit it; a placeholder satisfies
    # the schema and normalize_entry replaces it.
    entries = [{**e, "next_review": NEXT_REVIEW_PLACEHOLDER} if isinstance(e, dict) and "next_review" not in e
               else e for e in entries]
    models = [check_entry(normalize_entry(_schema_check(e).model_dump(exclude_none=True)), corpus_ids, today)
              for e in entries]
    by_id = {s["id"]: s for s in load_payload(path).get("sites", [])}
    for model in models:
        by_id[model.id] = merge(by_id.get(model.id), model)
    return write_payload(list(by_id.values()), path)


def validate_file(path: Path = OUTPUT, data_dir: Path = DATA_DIR, today: dt.date | None = None) -> int:
    today = today or _today()
    payload = load_payload(path)
    SiteResearchPayload.model_validate(payload)
    corpus_ids = load_corpus(data_dir).keys()
    for entry in payload["sites"]:
        check_entry(entry, corpus_ids, today)
    if payload["count"] != len(payload["sites"]):
        raise ResearchError("count does not match the number of sites")
    ids = [s["id"] for s in payload["sites"]]
    if len(ids) != len(set(ids)):
        raise ResearchError("duplicate site ids")
    return len(ids)


def site_context(site_id: str, data_dir: Path = DATA_DIR) -> dict[str, Any]:
    """The shipped record plus the enrichment fields a visitor sees for it."""
    corpus = load_corpus(data_dir)
    if site_id not in corpus:
        raise ResearchError(f"{site_id}: not a shipped site id")
    context = {"record": corpus[site_id], "enrichment": {}}
    for name in CONTEXT_FILES:
        path = data_dir / name
        if not path.exists():
            continue
        for rec in json.loads(path.read_text()).get("sites", []):
            if rec.get("id") == site_id or rec.get("epa_id") == site_id:
                context["enrichment"][name] = rec
                break
    existing = {s["id"]: s for s in load_payload(data_dir / OUTPUT.name).get("sites", [])}
    if site_id in existing:
        context["prior_research"] = existing[site_id]
    return context


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_ctx = sub.add_parser("context", help="print shipped fields for one site")
    p_ctx.add_argument("site_id")
    p_add = sub.add_parser("add", help="validate and merge entry files")
    p_add.add_argument("files", nargs="+", type=Path)
    sub.add_parser("validate", help="validate the whole data file")
    p_due = sub.add_parser("due", help="list dossiers past their next_review date")
    p_due.add_argument("--limit", type=int, default=20)
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")

    try:
        if args.cmd == "context":
            print(json.dumps(site_context(args.site_id), indent=1, ensure_ascii=False))
        elif args.cmd == "add":
            entries: list[dict[str, Any]] = []
            for f in args.files:
                loaded = json.loads(f.read_text())
                entries.extend(loaded if isinstance(loaded, list) else [loaded])
            payload = add_entries(entries)
            log.info("merged %d entr%s; site-research.json now holds %d site%s",
                     len(entries), "y" if len(entries) == 1 else "ies", payload["count"],
                     "" if payload["count"] == 1 else "s")
        elif args.cmd == "validate":
            log.info("site-research.json OK: %d sites", validate_file())
        elif args.cmd == "due":
            today = _today().isoformat()
            due = [s for s in load_payload().get("sites", []) if s["next_review"] <= today]
            for s in sorted(due, key=lambda s: s["next_review"])[: args.limit]:
                print(f"{s['next_review']}  {s['id']}  {s['name']}")
    except (ResearchError, FileNotFoundError) as exc:
        log.error("%s", exc)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
