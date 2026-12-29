"""scripts/validate_data.py checks every curated list in a file, including the
`rules` rows of state-datacenter-policy.json and the reference campuses."""
from __future__ import annotations

import copy
import json
from types import SimpleNamespace
from typing import Any, Callable, Dict

import pytest

from scripts import validate_data as vd

POLICY = "state-datacenter-policy.json"
CAMPUSES = "reference-campuses.json"


def _payload(fname: str) -> Dict[str, Any]:
    return json.loads((vd.DATA / fname).read_text(encoding="utf-8"))


def _finding(monkeypatch: pytest.MonkeyPatch, check: Callable, roster: str, fname: str,
             payload: Dict[str, Any]) -> vd.Finding:
    """Run one check on one in-memory file, using that file's real roster entry."""
    monkeypatch.setattr(vd, roster, {fname: getattr(vd, roster)[fname]})
    return next(iter(check(SimpleNamespace(raw={fname: payload}))))


def _schema(monkeypatch: pytest.MonkeyPatch, payload: Dict[str, Any]) -> vd.Finding:
    return _finding(monkeypatch, vd.c_overlay_schema, "OVERLAY_SCHEMA_FILES", POLICY, payload)


def _provenance(monkeypatch: pytest.MonkeyPatch, fname: str, payload: Dict[str, Any]) -> vd.Finding:
    return _finding(monkeypatch, vd.c_curated_provenance, "CURATED_PROVENANCE_FILES", fname, payload)


def test_shipped_policy_file_passes_with_both_lists_counted(monkeypatch: pytest.MonkeyPatch) -> None:
    payload = _payload(POLICY)
    rows = len(payload["incentives"]) + len(payload["rules"])
    assert payload["rules"]
    schema = _schema(monkeypatch, payload)
    assert (schema.level, schema.checked) == ("PASS", rows)
    monkeypatch.undo()
    provenance = _provenance(monkeypatch, POLICY, payload)
    assert (provenance.level, provenance.checked) == ("PASS", rows)


def test_rule_with_empty_source_url_fails_both_checks(monkeypatch: pytest.MonkeyPatch) -> None:
    payload = _payload(POLICY)
    payload["rules"][0]["source_url"] = ""
    schema = _schema(monkeypatch, copy.deepcopy(payload))
    monkeypatch.undo()
    provenance = _provenance(monkeypatch, POLICY, payload)
    assert [(f.level, f.bad) for f in (schema, provenance)] == [("FAIL", 1)] * 2
    assert provenance.examples == [f"{POLICY}:{payload['rules'][0]['state']}:missing source_url"]


def test_rule_without_verified_at_fails_both_checks(monkeypatch: pytest.MonkeyPatch) -> None:
    payload = _payload(POLICY)
    del payload["rules"][0]["verified_at"]
    schema = _schema(monkeypatch, copy.deepcopy(payload))
    monkeypatch.undo()
    provenance = _provenance(monkeypatch, POLICY, payload)
    assert [(f.level, f.bad) for f in (schema, provenance)] == [("FAIL", 1)] * 2


def test_rule_with_unknown_field_fails_schema(monkeypatch: pytest.MonkeyPatch) -> None:
    payload = _payload(POLICY)
    payload["rules"][0]["junk"] = 1
    finding = _schema(monkeypatch, payload)
    assert (finding.level, finding.bad) == ("FAIL", 1)


def test_incentive_rows_are_still_checked(monkeypatch: pytest.MonkeyPatch) -> None:
    payload = _payload(POLICY)
    payload["incentives"][0]["junk"] = 1
    finding = _schema(monkeypatch, payload)
    assert (finding.level, finding.bad) == ("FAIL", 1)


def test_shipped_reference_campuses_carry_provenance(monkeypatch: pytest.MonkeyPatch) -> None:
    payload = _payload(CAMPUSES)
    finding = _provenance(monkeypatch, CAMPUSES, payload)
    assert (finding.level, finding.checked) == ("PASS", len(payload["campuses"]))


def test_reference_campus_without_verified_at_fails(monkeypatch: pytest.MonkeyPatch) -> None:
    payload = _payload(CAMPUSES)
    payload["campuses"][0].pop("verified_at", None)
    finding = _provenance(monkeypatch, CAMPUSES, payload)
    assert (finding.level, finding.bad) == ("FAIL", 1)
