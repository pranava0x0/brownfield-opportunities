"""Partial refreshes report the sources retained from the baseline."""
import hashlib
import json

import pytest
import refresh
from tests.test_refresh_fault_isolation import _FakeConnector


def test_report_records_failed_and_excluded_sources_without_losing_baseline(tmp_path, monkeypatch):
    monkeypatch.setattr(refresh.connectors, 'names', lambda: ['alpha', 'bravo', 'charlie'])
    monkeypatch.setattr(refresh.connectors, 'get', lambda _: _FakeConnector)
    monkeypatch.setattr(refresh, 'OUTPUT_DIR', tmp_path)
    monkeypatch.setattr(refresh, 'DEFAULT_OUTPUT', tmp_path / 'sites.json')
    prior = b'{"sites":[{"id":"baseline"}]}'
    (tmp_path / 'bravo.json').write_bytes(prior)
    (tmp_path / 'charlie.json').write_bytes(prior)
    calls = []
    def run_one(slug, *args, **kwargs):
        calls.append(slug)
        if slug == 'bravo':
            raise ConnectionError('synthetic outage')
        return 0, [{'id': slug}], 'fake'
    monkeypatch.setattr(refresh, '_run_one', run_one)
    report = tmp_path / 'report.json'
    monkeypatch.setattr('sys.argv', ['refresh.py', '--all', '--exclude-source', 'charlie', '--report', str(report)])
    assert refresh.main() == 1
    rows = {r['source']: r for r in json.loads(report.read_text())['sources']}
    assert calls == ['alpha', 'bravo']
    assert rows['alpha']['status'] == 'success'
    assert rows['bravo']['status'] == 'failed'
    assert rows['charlie']['status'] == 'excluded'
    digest = hashlib.sha256(prior).hexdigest()
    for slug in ('bravo', 'charlie'):
        assert rows[slug]['before_sha256'] == rows[slug]['after_sha256'] == digest
        assert (tmp_path / f'{slug}.json').read_bytes() == prior


def test_combined_cannot_exclude_sources(monkeypatch):
    monkeypatch.setattr('sys.argv', ['refresh.py', '--all', '--combined', '--exclude-source', 'ai-summary'])
    with pytest.raises(SystemExit):
        refresh.main()
