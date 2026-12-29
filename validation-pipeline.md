# Validation pipeline

How the atlas is checked, and how to rerun each part. Code does everything it can. Models do only what code cannot: find pages and judge whether a page supports a claim.

## Roles

| Step | Who | What |
| --- | --- | --- |
| Shipped data against its own rules | `scripts/validate_data.py` | Offline. Schemas, envelopes, id uniqueness, the distance consistency check, curated provenance. Runs in `scripts/check.sh` and CI. |
| A sample against the live sources | `scripts/validate_against_sources.py --only attrs infra` | Re-queries program attributes and nearest-feature distances for a sample of sites. Network. |
| Joins against brute force | `node build/join.mjs <output> --limit 500 --verify 40` | Recomputes 40 sites without the spatial index and compares. |
| Build against browser | `tests/node/atlas.test.mjs` | Ranks the downloaded columns the way the browser does and compares with the published lists. |
| Citations | `scripts/check_citations.py`, `scripts/check_links_browser.py` | Opens every cited link. The second loads in Chromium the links a plain client cannot judge. |
| Which sites get researched | `node build/top_sites.mjs --per-use 5` | The first rows of every use, written to `data/validation/tab-sites.json`. |
| Parcel layer re-query | `scripts/local_records.py parcels` | Point-in-polygon on the state parcel layer: does it still return the owner and parcel id the atlas shows? |
| Local-record research | Haiku agents | One agent per `batches/batch-NN.json`. Prompt: `scripts/local_records_prompts/researcher.md`. Finds county, city and state portals and dated records, each with a verbatim quote. |
| Independent verification | Sonnet agents | One agent per research file. Prompt: `verifier.md`. Opens every cited page and judges each claim from scratch. |
| Quote check and decision | `scripts/local_records.py adjudicate` | Re-fetches each cited page, looks for the quote, applies the rule table in `decide()`. Nothing ships without a second model's read. |
| Disputes | Opus agent | Only where code and the Sonnet verifier disagree. Prompt: `adjudicator.md`. |
| Layout and page weight | `tests/e2e/` | Chromium at phone and desktop widths: nothing wider than the screen, every route renders, state and filter round-trip in the URL. |

## Run it

```bash
bash scripts/check.sh --browser                    # build, node and Python tests, data validation, writing, browser tests
node build/top_sites.mjs --per-use 5               # refresh the list of leading sites
python3 scripts/local_records.py queue             # batches for sites not yet researched
# agents: Haiku per batch file, then Sonnet per research file
python3 scripts/local_records.py stamp             # after each verifier run
python3 scripts/local_records.py adjudicate        # quote-check, decide, list disputes
python3 scripts/local_records.py publish           # accepted facts -> docs/data/local-records.json
```

## Local news, developers and community benefits

Same pipeline, second work directory: every `local_records.py` command takes `--work news`
(`data/validation/local-news/`, published to `docs/data/local-news.json`). Researcher prompt:
`researcher-news.md` (fact kinds `development_project`, `developer`, `community_benefit`, `incentive`, `news`).
The verifier prompt is the same with the research and verdict paths changed. Queue the leading sites: `local_records.py --work news queue --per-screen 3`. The site page shows the
shipped facts under "What is known about this site".

## Manufacturing catalog (robots, gas turbines, transformers, critical minerals)

Third work directory, own script: `data/validation/manufacturing/` and `scripts/manufacturing_catalog.py`.
Haiku researchers write `research/<topic>.json` from `RESEARCH_BRIEF.md` (topics `robotics`, `turbine`,
`transformer`, `minerals`, `doe_minerals`; the last two both land in sector `minerals`). Sonnet verifiers write
`verdicts/<topic>.json` from `VERIFIER_BRIEF.md`; a verdict binds to its row by index AND `source_url`. Then:

```bash
python3 scripts/manufacturing_catalog.py adjudicate   # code quote check + the table below; disputes.json
python3 scripts/manufacturing_catalog.py build        # accepted rows -> docs/data/manufacturing-facilities.json
python3 scripts/manufacturing_catalog.py memo         # research/manufacturing-siting-2026-11.md, generated part
```

Opus decisions on disputes go in `opus.json` keyed `<topic>:<kind>:<index>` with a reason. A plant with no
city on its page is held back: it cannot be mapped. Plants sit at their town's Census place point. The build measures each site's distance to the nearest plant
of a sector (`plant` layer in `build/layers.mjs`), so there is no join file to go stale.

## Adjudication table

| Code finds the quote | Sonnet says | Result |
| --- | --- | --- |
| found | supported | accepted |
| found | unverifiable | `accepted_code_only` (the words are on the page; no model judged the summary against them) |
| found | unsupported / contradicted | disputed (Opus) |
| missing | supported | disputed (Opus) |
| missing | unsupported / contradicted | rejected |
| page unreadable by code | supported | accepted, flagged `accepted_model_only` |
| page is gone (404/410) | anything | rejected |
| anything | not verified by a second model | rejected |

## What the checks have found

- **Grid and corridor distances hold.** In the October 2026 audit, 949 of 950 line, rail, road and gas re-measurements matched the source layers within 0.35 mi.
- **Port distance did not.** It was measured to the center of a port polygon and was up to ten miles off. It is now measured to cargo docks (`port-access.json`).
- **Recorded size needs checking.** Grantee-entered brownfield sizes include a dry cleaner at 13,000 acres, and some agency boundaries cover whole neighborhoods. `landOf()` in `build/corpus.mjs` sets both aside.
- **Citations decay.** 18 nuclear source links were dead in one quarter; 7 of them answered 403 to a script and "Page not found" to a person.
- **Local records are thin.** County recorder and assessor systems mostly cannot be read by script. A missing transfer record means "not found on the open web".
- **Page weight.** The old page pulled 3.9 MB gzipped before it could rank. The finder now transfers about 300 KB on a phone, 200 KB of it photographs.
