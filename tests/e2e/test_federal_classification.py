"""The actual Pease drawer distinguishes EPA classification from ownership."""

def test_pease_classification_and_research_note(page, base_url):
    page.goto(f'{base_url}/index.html?site=NH7570024847')
    page.wait_for_selector('#detail:not([hidden])')
    assert page.locator('#d-fed').text_content() == 'Federal Facility'
    note = page.locator('.research-checks li').filter(has_text='federal_facility')
    note.wait_for(state='attached')
    assert note.count() == 1
    assert 'rc-confirmed' in note.get_attribute('class')
    assert 'not a claim about current ownership' in note.text_content()
    assert 'FEDERAL_FACILITY_DETER_CODE' in note.locator('a').get_attribute('href')
