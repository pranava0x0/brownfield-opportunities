<!-- Generated from CLAUDE.md; edit CLAUDE.md and regenerate this mirror. -->

# AGENTS.md

How to work in this repository. `README.md` says what the project is; `backlog.md` is the plan; `issues.md` is the bug log.

## One project folder

Use the canonical checkout for all work, including scheduled research. Never create another clone, worktree or project folder unless the user explicitly requests one. Preserve concurrent work: scheduled research skips a dirty checkout, detached HEAD or another task's branch, and returns to main only after its work is saved.

## Workflow

1. **Explore.** Find the relevant files and existing patterns before changing anything. Read a file before editing it.
2. **Plan.** Work out how many files are touched. For a significant change, present 2 or 3 approaches with pros and cons and get approval before writing code.
3. **Code.** Follow the rules below.
4. **Verify.** Run `bash scripts/check.sh` and fix every failure before calling the task done.

## Communication and writing

- Be concise. No filler, apologies or moralizing.
- Site copy, docs, commits and pull requests use plain words and short sentences. No eyebrow labels, marketing tone, praise of our own work, or "not X but Y" constructions.
- `python3 scripts/check_writing.py` checks README and site copy, `--stdin` a draft, `--commits RANGE` commit messages. FAIL rules block; WARN rules need a judgment. Every `ALLOW_PHRASES` entry needs a reason.
- Name the specific constraint. "The Energy Department uses this land for storage" and "a monument proclamation bars development" are different claims.

## Architecture principles

- Make only the changes asked for or clearly needed. Keep solutions simple.
- One source of truth for constants, thresholds and types.
- Keep fetching, processing, storage and presentation apart.
- Re-running any operation is safe and gives the same result.
- Prefer static files over a runtime backend. Stay on free tiers.
- Build a command-line entry point first, so an agent can check its own output.
- Keep payloads and request counts small. Load code and data when a view needs them.
- Document non-obvious subsystems here or in the header of the file.

## Errors

- One bad record never stops a pipeline: catch it, log it, continue. Never swallow an error silently.
- Validate responses from outside services. Log and skip an invalid one.
- Cache every fetch on disk so re-runs are fast.
- Failures must be visible in the log, the exit code or `issues.md`.

## Security and privacy

- Never commit secrets. Read credentials from environment variables, stop with a clear message when one is missing, and never log a value.
- The repository is public. Keep home-directory paths, personal mailboxes, session links and personal notes out of files, commits and pull requests. Write paths relative to the repository root. `tests/test_no_personal_details.py` checks tracked files.
- Before committing: `git diff --cached | grep -iE "apikey|password|token|secret"`.
- Before suggesting `npm install` or `pip install`, read https://pranava0x0.github.io/vibe-coding-security/llms-ctx.txt and report any matching advisory first.
- An owner name is published only for an organization or a government. `connectors/owner_privacy.py` holds the rule, it fails safe, and the `owner-names` validator check enforces it.
- Respect Do Not Track and Global Privacy Control. The analytics snippet in `docs/index.html` skips both, skips localhost and anonymizes the address. Never proxy a tracker through our own domain.

## Testing

- Every module and bug fix comes with tests. Every bug fix gets a regression test.
- Cover empty input, nulls in every optional field, boundary values and combined states.
- Validate output against its schema before writing it.
- Never ship test files or debug output under `docs/`. `tests/test_published_tree.py` guards the published tree.

## Git

- Before starting: `git fetch origin --prune`, then look at `git log --oneline -5 origin/main`, open pull requests and recent branches. Base work on the newest of these.
- `origin/main` was force-rewritten on 2026-07-09 and again on 2026-12-28, when every branch was rewritten to remove personal details. If local `main` has diverged, confirm `git diff --stat main origin/main` is empty before resetting to it.
- Commit small, focused changes at natural checkpoints. Say what changed and why.
- Never commit large binaries, downloaded data or keys.

## Data handling

- Every record names its source: URL, dataset and date. A user must be able to trace any number.
- Append and deduplicate by key.
- Null-check every optional field. The page prints "not on record" for a missing value.
- Curated rows carry `source_url` and `verified_at`. A row can be out of date the day it is written, so verify it against a primary source before the first ship.

## `issues.md` and `backlog.md`

- `issues.md`: date, area, description, root cause (code or test bug), status with the fix.
- `backlog.md`: ideas and planned work with a priority. Add them when they come up. Keep the numbered section headings: `scripts/research_queue.py` edits the queue table under `## 6.`.

## Python

- Type hints on all functions, `pathlib.Path` for paths, `logging` for runtime output, Pydantic for validation, pinned versions in `requirements.txt`. Must run on Python 3.9.
- `python3 -m pytest tests --ignore=tests/e2e` runs the unit tests.

## Frontend

- Plain ES modules under `docs/app/` and `docs/engine/`. No framework, no bundler, no npm dependencies. MapLibre and the two fonts are vendored in `docs/vendor/` and `docs/fonts/`.
- All DOM goes through `h()` in `docs/app/ui.mjs`, which inserts text as text. Never build markup from strings or put data in a handler string.
- Colors are CSS variables in `docs/app.css`, set for light on `:root` and for dark on `[data-theme="dark"]`. The map reads the same variables.
- Routes are hash routes, parsed in one place (`parseRoute` in `docs/app/main.mjs`).
- Every view has loading, error and empty states. Interactive elements are real buttons and links with a visible focus ring.
- Nothing may be wider than a phone screen; a browser test checks it.

## Network ethics

- At least 1.5 s between requests to one host. Send a User-Agent that names the project. On 429 back off exponentially from 10 s.
- Never send a browser User-Agent or work around a 403. Record the source as blocked in `backlog.md` section 5 and move on, or ask for a manual download.
- Test a new source on a handful of records before a full run.
- Read `data-source-research.md` and `research/data-sources-2026-12.md` before probing an endpoint, and log new probes there.

## AI cost

- Use the cheapest model that meets the need. Filter by keyword and trim text before a paid call. Cache responses by content hash.
- `--dry-run` and `--fetch-only` must work without an API key.

## Working with agents

- Use direct searches first. Start a research agent only for work that needs many outside sources, and ask it for specific facts.
- Review generated code for needless abstraction, extra try/except and duplication.
- After research by one model, have a different model check it. Each catches errors the other makes.
- Write large plans to `planning/` and keep a status section there.
- When something unexpected happens, add one or two lines here. Do not add session narratives.

# The project

## Corpus

47,767 records from nine kinds of source, joined in `build/corpus.mjs`. Records with no usable coordinates (two points outside the United States) stay out of the atlas.

| Program | File in `docs/data/` | Id |
|---|---|---|
| Superfund | `sites.json` (same content as `superfund-npl.json`) | EPA id |
| Brownfield grant properties | `epa-acres.json` | `ACRES-<property id>` |
| Former defense sites | `dod-fuds.json` | `FUDS-<property id>` |
| Closed bases | `dod-brac.json` | `BRAC-<object id>` |
| Coal plants, closed or closing | `coal-plants.json` | `EIA-<plant id>` |
| Closed industrial plants | `retired-industrial.json` | `GHGRP-<facility id>` |
| Military installations offering land | `ap1000-sites.json` | `MIL-<id>` |
| Nuclear plant sites | `nuclear-civilian-sites.json` | `NPP-<id>` |
| Energy Department land units | `hanford-e2e.json`, `srs-e2e.json`, `portsmouth-e2e.json`, `paducah-e2e.json`, `wipp-e2e.json` | `DOE-<id>` |

- `loadRaw()` fills only empty fields from the enrichment files, so a program's own value always wins. Any tool that builds a merged view must do the same.
- `docs/data/evidence-invalidations.json` withdraws geographic facts for sites whose point moved after a join ran. Withdrawn means unknown. Rebuild it with `scripts/build_evidence_invalidations.py`.
- `far()` separates "searched, nothing in range" (`FAR` = 9999) from "not on record" (null). It needs to know that a join covered the site, so a join must write a row for every site it checked.
- The last five kinds are built in `overlaySites()` and have no SiteRecord program. A join that measures them writes their rows under `overlay_sites` (see `county-workforce.json`, `water-bodies.json`); `loadCorpus()` reads that key from every enrichment file. The curated three carry `notes` to the site page.
- A coal or nuclear plant counts its own switchyard as its substation (`substation_basis`). Other overlay sites need `scripts/build_overlay_substations.py`.
- `landOf()` picks the area: program record, then EPA RE-Powering. A tax parcel at the site's point never sets a size, whatever the program: it is a candidate (`acres_parcel`), shown on the site page and tested by no use, until a grant, assessment or property record ties the site to it. A matching address is not enough. `documented-size.json` holds those records: hand-checked rows, each with the document's own words. It fills a missing or doubted size and never replaces a program's. A state inventory row counts only when the site's name and address both match and no other site uses that address or parcel; Connecticut's list gives several sites the parcel of a city hall. Parcel numbers belong to one assessor, so never group records by them alone. It sets a size aside when a brownfield record exceeds 640 acres and no parcel agrees within a factor of two (grantees type these in; one dry cleaner reads 13,000 acres), and when an agency boundary takes in 300 or more homes (`land-cover.json`). Land cover calls pavement developed, so under 5% roof cover only water and wetland come off the size (`ROOFS_FEW`). Former defense sites are left out of that rule: their pavement is usually a road or runway in use.
- `land-cover.json` (`scripts/build_land_cover.py`) takes its site list from the corpus and the corpus reads it back. A boundary set aside for its homes must stay in the file (`measurable()`), or the next build restores the size and the two flip.
- A boundary named for a plume, waterway or study area is not a parcel, and no source's acreage for it may be used. `scripts/check_acreage_artifacts.py --write` flags these; rerun it after any inventory refresh.
- `bandOf()` puts cleanup status on one 0 to 6 scale. An EPA "N" for ready means nobody has reported the property ready.

## Engine

`docs/engine/engine.mjs` runs unchanged in Node and the browser. `docs/engine/uses.mjs` holds 23 uses. The reasoning is in `research/reuse-engine-spec-2026-12.md`.

- A **gate** returns true, false or null. One false rules the site out and records the reason. A null with no false puts it on the "one fact short" list. Null never passes.
- A **factor** has one or more **parts**, each mapped to 0..1 between `zero` and `full`. `combine: "min"` is for parts that need each other (a line and a substation); `"max"` is for parts that substitute.
- There are no fixed weights. Fitting sites are ranked under 1,000 seeded weightings; the result is the share of weightings in which a site lands in the top 25, 50 and 100.
- A missing part gives a low bound (counted as 0 while other sites get their best) and a high bound (the reverse). Sites equal on both bounds and the score share a rank.
- A use may have a `scope` (`coal` is asked of coal plants only). Out-of-scope sites have verdict 0 and are in no count.
- `nuclear` is the key of the small modular reactor use, because it is in published links. `micro` and `large` are the other sizes. Army selections and NRC status are shown and never read by a use.
- The ground motion gate acts on a recorded value only. It is on record for 14 bases, so a null passes and `unassessed` says so. Do not copy this pattern for a fact most sites could have.
- Uses are listed by fitting sites, or by estimated `mw` in a group with `order: "mw"`; `listLast` puts a use after the rest. The owner chose this order. `mw` ranks nothing.
- Every threshold has `kind`: `rule` for a criterion applied as published, `ours` for a threshold chosen or adapted by the atlas with a note, and a `source` from `docs/engine/sources.mjs`.
- A use never reads cleanup status or incentives. They appear beside the result. Cleanup status only orders sites inside a tie.
- Test the nearest asset that meets the threshold. The nearest line of any voltage may be 69 kV while a 230 kV line sits a mile further on, so use `line115_mi`, `line230_mi` and `river_mi` (nearest gage at 100 cfs or more).
- Facts with no value anywhere are dropped by `activeUses()` through `needs` and listed as unassessed.
- Rankings must be computed on the same rounded column values the browser decodes, or build and browser disagree. `build/atlas.mjs` encodes, decodes, then ranks.
- Development uses exclude documented DOE conservation designations; park and habitat screening remains available. The `plan` gate applies only to the matching assessed facility type. Four precluded facility types do not establish a prohibition on every other use.
- ACRES `cleanup_status` is the legacy key for cooperative-agreement status. It does not establish remediation progress. Use the distinct valid cleanup completion date for completed physical cleanup; keep readiness for reuse separate.
- The finder's filters (`narrow()` in `docs/engine/subsets.mjs`) keep a site only on a record: a site with no acreage fails any size filter. No report is not "available".
- Rounding can flip a requirement. A distance tested against a limit needs a column fine enough for it (`d100` for plant distances), and a ceiling test rounds up.
- A fact is "searched" only for sites the join covered. Sites built in `overlaySites()` miss every connector that ran on the inventories, so `plants_checked` is null for them.
- A site's low bound is compared with the other sites' high bounds, never its own.

## Best reuse in a state

- `docs/engine/reuse.mjs` holds the rules and `planning/virginia-best-reuse-2026-12.md` the reasons. The land's view reads the published ranks. The community's view compares the fitting uses at one site on five shared measures under the engine's weightings. They change no national ranking.
- A new use needs a row in `PROFILES`; a test fails without it.
- A finding with effect `bars` takes a use out of the community view in the places it names, until its `until` date. `limits` and `supports` are only shown.
- To add a state: `scripts/build_community_context.py --state XX --with <neighbors>`, a row in `STATE_LAYERS` (`scripts/build_state_program_sites.py`), then findings through `scripts/siting_findings.py`. The page appears once the state has findings.

## Adding things

**A use.** Add a `define({...})` block in `uses.mjs`: `key`, `label`, `group`, `blurb`, `fullAcres`, `gates`, 2 to 5 `factors`, `unassessed`. Give every gate and part a source. Set `needs` on anything that reads an optional file. Update the use list in `docs/llms.txt` and the counts in `README.md` and `docs/index.html`.

**A fact.** Add the file to `ENRICHMENT` in `build/corpus.mjs`, map the field in `toFacts()` (distances through `far()`), add the source to `sources.mjs` and a row to `docs/engine/facts.mjs`. The column type follows the name (`_mi`, `_kv`, `_jobs`, `_year`, ...); see `kindOf()` in `columns.mjs`. Check how many sites carry the fact before a use depends on it: a universally empty fact adds nothing.

**A connector.** One file in `connectors/` that inherits `Connector`, registered in `connectors/__init__.py`, with its fields in `schema.py` (`extra="forbid"`) and tests. Enrichment connectors need `run_order` above 100 so they run after the inventories. `refresh.py` stays thin and holds no fetch logic.

**A join layer.** Declare it in `LAYERS` in `build/layers.mjs` (kind `line`, `point` or `polygon`, the query, `facts`) and list it in `CORPUS_LAYERS`. Try it with `node build/join.mjs <output> --limit 500`, which never overwrites `docs/data`; `--verify 40` rechecks by brute force. An output with a failed layer is not written.

**A data file.** Also add it to the rosters in `scripts/validate_data.py` (`ENRICHMENT_FILES` or `OVERLAY_FILES`, plus `OVERLAY_SCHEMA_FILES` and `CURATED_PROVENANCE_FILES` for curated rows). A file in the check lists but missing from the loader list fails as "missing file". Describe it in `docs/llms.txt`.

## Build outputs

`node build/atlas.mjs` writes `docs/a/` in about 25 s; `--check` reports whether it is current. The folder is generated, ignored by git, and built in CI and at deploy.

- A build script tests `isMain(import.meta.url)` before it runs. Comparing a URL with a path fails in a folder whose name has a space.
- `manifest.json`: uses with thresholds, column layout, coverage, source dates.
- `geo.bin`, `facts.bin`: one typed column per fact, gzipped.
- `rank/<use>.json`: counts, funnel, first 100 fits, first 40 open. `rank/<use>.bin`: one verdict byte per site.
- `topic/<group>.json`: reference tables for a group that has `topic` text in `GROUPS`, built by `build/topics.mjs`. Curated rows that do not describe one site go here. A page for several groups goes in `PAGES` there (`doe`).
- `years.json`: sites with three or more dated pictures, states taking turns. Built by `build/photo_years.mjs`.
- `audit.json`: the outcome audit, from `build/outcome_audit.mjs` and `new-generators.json`. It compares today's verdicts with past plants, so call it an audit and never a prediction. The test of prediction is `docs/data/screening-snapshot.json`, frozen by `build/screening_snapshot.mjs` before its outcome window opens in January 2027. Never edit or rebuild that file; a node test checks its digest. Sites cluster and share plants, so the page gives counts and distinct plants with no range or significance claim; a later range must resample whole counties.
- `place/<ST>.json`: best reuse of every site in a state, and `<ST>-tracked.json`, sites on state and EPA lists that the atlas lacks. Built by `build/places.mjs`, which is also the command line: `node build/places.mjs VA`.
- `index.json`: id, name and town for search. `detail/<xxx>.json`: 1,024 groups of full site records, keyed by `shardOf(id)`.

## Frontend modules

| File in `docs/app/` | Job |
|---|---|
| `main.mjs` | Routes, top bar, search, theme, list and map switch on narrow screens |
| `find.mjs` | `#/find/<use>?state=OH&first=land&only=ready&acres=100&kind=superfund&tab=open`: use picker, funnel, ranked cards |
| `csv.mjs` | The whole list on screen as a CSV file, ranked by the worker |
| `site.mjs` | `#/site/<id>?for=<use>`: pictures (the dated runs lead where a site has them), cleanup status, what fits and why, facts with sources |
| `topic.mjs` | `#/topic/<group>`: reference tables for Nuclear, Data, Industry and Critical materials |
| `place.mjs` | `#/place/<ST>`: best reuse in a state. `place-pick.mjs` holds order and filters, `place-csv.mjs` the download |
| `method.mjs` | `#/method`: every rule, read from the manifest, and what each one removes |
| `audit.mjs` | `#/audit`: today's screens beside solar and battery plants opened since 2022 |
| `timeline.mjs` | One site through its dated pictures: slider, Play, aerial or satellite. Used by the site page and `years.mjs` |
| `years.mjs` | `#/years?state=NJ&kind=coal&era=1945`: every site with a run of pictures. `years-pick.mjs` holds the filters |
| `map.mjs` | MapLibre map with OpenFreeMap streets, state outlines as fallback, NAIP aerial tiles (USGS in Alaska, Guam and the Northern Marianas) |
| `layers.mjs` | The Layers panel: power lines, rail, flood zones, protected land, recorded boundaries, plants, nickel, projects |
| `usmap.mjs`, `projection.mjs` | Maps drawn as SVG: one per reference table, and the state locator on a site page |
| `worker.mjs` | Re-ranks one state, a filter or a changed first factor off the main thread |
| `data.mjs`, `ui.mjs` | Cached fetches and image URLs; `h()`, icons and text helpers |

- Old `?site=<id>` links redirect to the site route.
- `map.mjs` loads only when the map will be seen. A second caller arriving while it loads must await the same `starting` promise.
- Views check `ctx.stale()` after an await so a slow view never paints over a newer one.
- A map layer is one entry in `LAYERS` (`layers.mjs`). Agency layers are read live from the public feature service, one map cell at a time, when their switch is on. `where(z)` must keep a dense cell under 2,000 shapes, the service limit; count one with `returnCountOnly` first. FEMA drops an answer now and then, so a failed cell is asked for once more. FEMA's picture tiles are blank until street level; the feature query is not.
- `docs/a/points.json` (`build/map_points.mjs`) holds the points of the reference tables. `t` must equal the first cell of the table row; a node test checks it.
- `[hidden]` has a global `display: none !important` rule because any `display` on the element would otherwise override the attribute.

**Photo history.** `scripts/build_photo_history.py` adds dated pictures to sites that already have a photograph: `docs/img/h/` holds state archives (from 1930) and the NAIP years between, in the frame of the site's own photograph; `docs/img/t/` holds Landsat and Sentinel-2 in a frame of 5 miles or more. `docs/img/history.json` lists them and `build/photo_years.mjs` joins them for `docs/a/years.json` and the site files. Sites with an approximate point are left out, because the frame would show other land. An archive that is blank at a point is remembered in `data/cache/history/`, a failed request is asked again. Two runs at once overwrite each other's list. Run after `build_site_imagery.py`, never beside it: both use the same host. Put a new archive in `ARCHIVES`, mark false color with `infrared`, and look at a contact sheet. Pictures can be marked as covered and hold only black, and Sentinel-2 paints ground outside its pass black: `fills_frame()` and `zero_is_empty` reject both. Name a frame that cloud hides in `CLOUDED`.

**Imagery.** `docs/img/s/<id>.avif` holds aerial photographs for the top sites of each use, listed in `docs/img/index.json`. Other sites, and the wide frame of every site, are requested live from the USDA NAIP image service. NAIP has no Alaska or Pacific territories; the USGS basemap covers Alaska, Guam and the Northern Marianas (`aerialSource()`). `node build/photo_sites.mjs --output FILE --lead 30` lists the sites that need a photograph; build them with `python3 scripts/build_site_imagery.py --ids-file FILE [--early]`. Look at a contact sheet before committing: a wrong point gives a photograph of water. A headless browser in the sandbox gets 403 from the NAIP service while real browsers do not, so image loading cannot be verified there.

## Local gate and CI

- `bash scripts/check.sh`: atlas build, node tests, Python tests, data validation, writing check. `--browser` adds the Chromium tests in `tests/e2e`. Before a pull request also run `python3 scripts/check_citations.py` (network).
- `python3 scripts/serve.py 8765` serves `docs/`. Python's stock `http.server` resets connections under parallel page loads.
- `.github/workflows/test.yml` runs the same steps on pull requests and `main`. `deploy.yml` publishes after Tests passes on `main`. `refresh.yml` pulls the inventories weekly and commits only when every requested source succeeds.
- `python3 scripts/project_status.py` prints branch, pull request, freshness and validation state. It and `scripts/env.sh` use paths from the owner's Mac.

## Refresh guards

- `refresh.py` refuses to write when a program inventory is empty, records fall below 90% of the prior file (`--allow-shrink`), or a listed field goes blank on more than 1% of records that had it (`--allow-nullouts`). Use the overrides only after checking the source by hand.
- `assert_unique_ids()` runs before every write. Dedupe in the connector; do not weaken the check.
- `--missing-only` tops up enrichment files and merges with what is on disk. Inventories ignore it.
- `--output` never touches `data/changes.md`. `--report` writes per-source status with `--all`.
- Serialize with `exclude_none=True`; null fields add about 30% to the files.
- `prefer_ipv4()` pins IPv4 because several federal hosts black-hole IPv6 (`--allow-ipv6` to opt out).
- `scripts/repair_known_data_defects.py` applies connector fixes to shipped JSON between refreshes. It removes only values that are provably wrong.

## Validators

- `python3 scripts/validate_data.py`: offline. `--only`, `--list`, `--json FILE`. Rules this project owns are FAIL; upstream quality problems are WARN (`UPSTREAM_QUALITY_CHECKS`).
- `infra-lipschitz` is the most useful check: for two sites, the difference between their distances to the nearest feature cannot exceed the distance between them.
- `python3 scripts/validate_against_sources.py --only attrs infra` re-queries a sample from the live services.
- Compare acreage with the land area of the site's state. A fixed ceiling fails because some wartime maneuver areas covered millions of acres.
- `scripts/check_links_browser.py` opens links a plain client cannot judge. It runs sandboxed with its own User-Agent.

## Source notes

**General**
- ArcGIS reports query errors with HTTP 200 and an `error` object. Check for the key.
- `connectors/text.py:collapse_sentinel()` turns "NO CITY", "-- Not Defined --" and similar into null at the connector. "0" is a real value.
- `connectors/spatial.py` and `build/geo.mjs` hold the pure-code spatial indexes. The Python one is accurate for ranges under about 100 miles; brute-force haversine for a few points at long range. `PolygonIndex` uses the even-odd rule over all rings.
- `connectors/geom.py` computes acreage from polygons. ArcGIS `Shape__Area` can be in square degrees or Web Mercator units.
- `connectors/county_lookup.py` finds a point's county offline from the shipped county map.
- `coord-quality.json` labels rough or misplaced points. It never edits a coordinate.

**EPA**
- Superfund: one site can arrive as many polygons; `_merge_by_epa_id()` joins them. "Miles" in `GIS_AREA_UNITS` marks a linear feature, so acreage comes from the polygon. NPL status "A" rows fold into their parent. EPA has republished with blank fields and scheme-less profile URLs.
- ACRES: the layer is a frozen August 2021 snapshot with no acreage. EPA RE-Powering Mapper data gives site sizes for about 32,000 of the properties (`docs/data/land-size.json`, from `scripts/build_epa_land_status.py`). Property pages now sit behind a login.
- Documents: EPA id and `SF_SITE_ID` are unrelated; the profile page links the two. Filter collections by type `SC`, since labels vary by region. `--docs-limit` defaults to 100; pass 0 for all.
- ECHO takes two calls: `get_facilities` with `p_pid` (`p_si` is ignored), then `get_qid`. The query id changes each time, so cache by EPA id. It throttles with 429. A count of 0 is a real value.
- `epa-redev` is enrichment only. One of its records claims 11 million acres; fill-if-empty keeps it out.
- GHGRP: `retired-industrial.json` comes from `reporting_status`. "Stopped reporting" does not prove a plant closed. Oil and gas wells are excluded.

**Defense**
- FUDS: layer 1 has points, layer 4 has polygons for about a third of properties. Layers 3 and 7 cover only cleanup zones and must not fill acreage. `current_owner` is an ownership category.
- BRAC: 27 installations, acreage computed from polygons.

**Power and infrastructure**
- HIFLD moved in August 2025. Transmission lines are on `services1.arcgis.com/Hp6G80Pky0om7QvQ`; gas pipelines and power plants on `services2.arcgis.com/FiaPA4ga0iQKduv3`. Its substation, fiber and utility-territory layers are gone from public view. Its voltage null is `-999999`, and its plant layer has no status field and lists only active plants.
- Public transmission data misses many lines below 115 kV: a substation closer than any line shows a gap. The layer holds 52,244 lines, every one with a reported voltage of 69 kV or more, so `transmission_unknown_kv_mi` is never set; the rule that reads it stays for a refresh that brings unrated lines. `lineAt()` lets the substation stand in when it is more than 2 miles closer.
- Substations come from OpenStreetMap through Overpass, with voltage in volts. Overpass often answers 429 or 504, and a continent-sized query times out; fetch in tiles and cache each one. `OVERPASS_URL` in the environment names another public instance.
- TIGERweb with geometry fails above 1,000 records a page, whatever `maxRecordCount` says.
- Run `infra-proximity` with no `--infra-skip-*` flag for a real write; a skipped layer loses its fields. Sites with nothing in range still get a row. If a use needs a new voltage, add it to `LINE_KV_THRESHOLDS`; `scripts/add_line_thresholds.py` fills it without a full run.
- Flood zones are one FEMA query per site, about 20 hours in total. `--infra-flood-budget N` caps new queries, prior answers are carried forward, and the cache survives a stopped run.
- EIA gives a new plant built on an old coal property its own plant id, so `other_operating_mw` misses it (Chalk Point: 0 MW on record, 1,614 MW of gas on site). The `coal` use also reads the nearest running plant from the HIFLD layer.
- EIA-860M: the pinned workbook is in `connectors/eia860m_source.py`, under `/xls/`. Recent months return 503 under `/archive/xls/`, and the index page lists months that do not exist yet. Confirm the download is an XLSX, move the pin, then rebuild both retired-plant products and the coal plants.
- EIA refuses scripted downloads of state power prices with a 403. Save `avgprice_annual.xlsx` by hand and run `python3 scripts/build_county_context.py --only power --eia-file PATH`.
- ISO/RTO regions now need a token. `iso-rto.json` is frozen at its last good pull.

**Land, water, hazards**
- Parcels: one verified row per state in `STATE_PARCEL_SOURCES` (`connectors/parcel_owner.py`), 27 states. Check the fields with a live point query first. Convert areas with `acreage_multiplier`, or a units map where units vary by record. Eleven states give area without an owner. `area_from_geometry` measures the polygon where a layer has no area field. `NON_PARCEL_ID` and a state's own `not_parcel_id` reject roads, water and placeholder polygons.
- No free nationwide parcel, fiber-route or utility-territory layer exists. Do not re-probe without new evidence.
- FEMA's risk ratings are kept in FEMA's own words. Opportunity Zone flags arrive in several encodings; null differs from "no".
- Energy communities use the coal-closure and fossil-employment layers. The brownfield category is left out because its legal definition excludes Superfund sites.
- `water_flow_cfs` is a long-run mean. Permits are written against low flow, which can be ten times smaller. The distance is to a gage; the shoreline may be nearer. The USGS statistics service takes ten sites a call.
- `water-bodies.json` gives distance to lakes of 10 sq km or more, rivers wide enough to be mapped as areas, and tidal water (`scripts/build_water_bodies.py`), plus the same distance without tidal water for uses that need fresh water. `low-flow.json` holds published 7Q10 for about a third of gages; a missing value is unpublished, never zero.

**Transport, people, plants**
- Port distance measured to a polygon's center was off by about 10 miles. `port-access.json` measures to cargo docks and to docks recorded at 30 ft or more (`cargo-dock` in `build/layers.mjs`). Most docks are barge docks, and many records date from the 1990s.
- `population.json` takes cities from Census place estimates, which hold no place in Puerto Rico or the island territories. `town_mi` is null there (`NO_CENSUS_PLACES`), never "none in range". Check a source's coverage before a missing row reads as a searched miss.
- BLS suppresses small county industry counts. A missing count is unknown and never zero. `county_mfg_wage` is annual pay.
- `census-workforce` needs `CENSUS_API_KEY`. Without it the connector must fail; it must never write zeros.
- Port Nickel, Louisiana: the first nickel refinery closed in 1959. AMAX refined nickel and cobalt there from 1974 to 1985, and the plant then processed spent catalysts until 2000 (`research/nickel-anchors-audit-2026-12.md`).
- Moving a point means measuring it again: `overlay-facts`, `overlay-flood.json`, `overlay-substations.json`, `water-bodies.json`, `land-cover.json` and, for the Army's reactor bases, `janus-nepa.json` all read it.
- Curated coordinates come from a source that locates the facility or from the Census Gazetteer, and say which in `coord_precision`.
- Announced plants change status faster than location. Recheck `manufacturing-facilities.json` for cancellations each quarter.

**Curated files**
- The DOE dossiers, `ap1000-sites.json` and `nuclear-civilian-sites.json` supply sites and notes to the atlas. The reactor fleet, Janus screen and nickel anchors feed the reference pages. `coal-conversions.json`, `coal-nepa.json` and the DOE environmental screens are not shown; they remain as public data and are still validated. `planning/old-site-parity-2026-12.md` lists every file and why.
- In the DOE files, `anchored` needs a signed lease, an award or a use in operation. A company selected to negotiate is `strong`.
- A base with an Air Force lease offer uses the offered parcel as its land, never the whole installation.
- A partial Hanford or DOE rebuild needs `--parcel <id>` for every parcel touched. `--skip-screening` alone wipes the stored screening.
- Since late 2026 the wildlife service behind the NEPA screens lists single wetlands, cut off at 500, where it used to list types, so a new screen has no wetland type count. It also fails now and then: delete the cached failure and ask again.
- NEPA screens run through `scripts/nepa_screening.py` with `nepa-mcp` pinned at 0.1.1 in a separate Python 3.12 environment. Run one builder at a time. Each server ships its own `src` package, so `purge_server_src_namespace()` must run between loads. Failed screens are cached; delete them before a retry.

## Site research

- `docs/data/site-research.json` holds dated, sourced notes per site. `scripts/site_research.py` is the only writer: `context`, `add`, `validate`, `due`. It rejects unknown ids, future dates, http links, developments dated before the search window, an empty list without `no_new_developments`, and "Federal Facility" checked as an owner (it is a classification: use the field `federal_facility`).
- `add` sets `next_review`: 30 days when a development falls within 90 days of the research date, otherwise 90. Derive such fields in code; models got this one wrong in 4 of 9 runs.
- The daily routine reads `scripts/routine/daily-site-research.md` from `origin/main`. Change it through a pull request. It works in the project folder: `routine_ctl.py sync` switches a clean folder on main to `routine/site-research` and stops on unfinished work, another task's branch or an interrupted Git operation, and `finish` switches back to main. It takes 2 sites a run from the queue in `backlog.md` section 6, with one Haiku researcher and one Sonnet checker, and keeps one rolling pull request that merges after 3 days with CI green.
- `scripts/local_records.py` and `scripts/manufacturing_catalog.py` run a research, verify, quote-check and adjudicate sequence (`validation-pipeline.md`). Run `stamp` after each verifier run, or every new fact is rejected.
- County recorder and assessor systems mostly cannot be read by script. A missing transfer record means "not found on the open web".

## Lessons that still apply

- After a rebuild, compare what each data file feeds before and after. Records and local news were written into every site file and drawn nowhere.
- Curated rows belong in `docs/data/`, never in page code. Two state tables in the old `app.js` were deleted with it.
- A checker must model the real object. One validator overwrote fields the site only fills when empty and reported 2,146 errors that did not exist.
- Prove a guard fails before trusting it. Break the thing it protects, on the path the real command walks, and watch it go red.
- A diagnosis filed in `backlog.md` or `issues.md` is a hypothesis. Read the code before building the fix it describes; two filed plans were already done.
- A test that passes alone can still be right when it fails in parallel. Run the same command on a clean tree to compare.
- `rc=$?` after a pipe reads the last command. Capture the code on the next line without a pipe, or use `PIPESTATUS`.
- Stray servers hold ports and serve the wrong files. End a session with `pgrep -fl "http.server|serve.py"`, and check `lsof -nP -iTCP:8765 -sTCP:LISTEN` when a page 404s.
- A loop on `pgrep -f "<pattern>"` matches its own shell and never ends. Wait on a process id with `kill -0`.
- Measure the CPU profile before touching the network. The old ranking ran ten times during one page load and cost more than the downloads.
- A hidden browser pane reports a zero-size viewport. Check layout and maps in a headless browser with a real one.
- After changing or removing a feature, search every file for its old name, documents included.

## Mirrors

`AGENTS.md` is a copy of this file for tools that read that name, and `.agents/skills/` copies `.claude/skills/`. Regenerate them after any edit here; never edit them directly.
