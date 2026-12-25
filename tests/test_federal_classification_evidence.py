"""EPA classification evidence must not be reinterpreted as ownership."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EVIDENCE = ROOT / 'notes/federal-classification-review'


def test_source_bytes_match_manifest():
    for source in json.loads((EVIDENCE / 'sources.json').read_text()):
        assert hashlib.sha256((EVIDENCE / source['file']).read_bytes()).hexdigest() == source['sha256']


def test_research_classification_agrees_with_epa_and_shipped_fields():
    features = json.loads((EVIDENCE / 'epa-classifications.json').read_text())['features']
    inventory = {s['id']: s for s in json.loads((ROOT / 'docs/data/sites.json').read_text())['sites']}
    research = {s['id']: s for s in json.loads((ROOT / 'docs/data/site-research.json').read_text())['sites']}
    for feature in features:
        attrs = feature['attributes']
        site_id = attrs['EPA_ID']
        assert attrs['FEDERAL_FACILITY_DETER_CODE'] == inventory[site_id]['federal_facility_code'] == 'Y'
        assert attrs['NPL_STATUS_CODE'] == inventory[site_id]['npl_status_code']
        notes = [v for v in research[site_id]['validation'] if v['field'].startswith('federal_facility')]
        assert len(notes) == 1
        assert notes[0]['finding'] == 'confirmed', site_id
        assert notes[0]['field'] == 'federal_facility', site_id
        assert notes[0]['shipped_value'] == inventory[site_id]['federal_facility'], site_id
    pease = inventory['NH7570024847']
    assert pease['name'] == 'PEASE AIR FORCE BASE'
    assert pease['npl_status_code'] == 'F'


def test_epa_domain_and_retention_audit():
    metadata = json.loads((EVIDENCE / 'epa-layer.json').read_text())
    field = next(f for f in metadata['fields'] if f['name'] == 'FEDERAL_FACILITY_DETER_CODE')
    assert next(v['name'].strip() for v in field['domain']['codedValues'] if v['code'] == 'Y') == 'Federal Facility'
    audits = json.loads((EVIDENCE / 'inventory-audit.json').read_text())
    for audit in audits[:-1]:
        assert audit['removed_ids'] == []
        assert audit['removed_or_changed_items'] == []
    current = json.loads((ROOT / 'docs/data/site-research.json').read_text())['sites']
    assert len(current) >= audits[-1]['dossiers']
