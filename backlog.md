# Plan & Backlog

This is the single planning doc for the project. `issues.md` stays the bug log (defects only — file new bugs there, not here). Full history through 2026-09-25 is archived verbatim at `planning/archive/backlog-2026-04-to-2026-09-25.md`; four superseded plan docs (JTBD UX, mobile UX, the 2026-07-26 siting review, the unified-rankings/PWR-siting plan) moved to `planning/archive/` alongside it — their still-open ideas are folded into this file.

Priorities: **high** = next, **med** = soon, **low** = nice-to-have. Last updated 2027-01-01.

## 1. Where things stand (2026-12-27)

The site was rebuilt in December 2026. The plan and its status are in `planning/rebuild-2026-12.md`; how the repository works now is in `CLAUDE.md`. Items written before the rebuild may name tabs, files or scripts that no longer exist. Check the code before starting one.

**Site:** three views (find sites for a use, a site page, method) over 47,659 mapped sites and 20 uses, ranked by `docs/engine/`.

**Data dates** (from each file's `generated_at`; run `scripts/check_upstream_freshness.py` for the upstream side):

| Dataset | Our date | Cadence | Status |
|---|---|---|---|
| superfund-npl / sites.json | 2026-09-25 | weekly (cron failing) | Stale: EPA edited its layer 2026-10-03. A pull must pass the null-out guard, see issues.md 2026-10-19 |
| dod-fuds | 2026-09-12 | weekly (cron failing) | Stale: USACE edited its layer 2026-10-07 |
| epa-acres | 2026-05-12 | frozen upstream | Source is an August 2021 snapshot, see Now #4 |
| dod-brac | 2026-05-12 | frozen upstream | Current |
| epa-redev, infra-proximity | 2026-09-12 | ad hoc | Per-layer dates missing for three HIFLD layers, see Now #9 |
| land-size, cleanup-status, opportunity-zone-2 | 2026-12-27 | with EPA RE-Powering releases | Current |
| rail-network, freight-access, internet-exchange, population, protected-land, county-workforce, overlay-facts | 2026-12-27 | ad hoc | Current |
| opportunity-zone, ira-energy-community, fema-nri, tribal-areas, coord-quality | 2026-10-18 | annual or slower | Current |
| eia-retired-plants, planned-retirements, coal-plants | 2026-09-25 to 2026-10-19 | monthly source | August 2026 workbook |
| parcel-owner | 2026-12-30 | ad hoc | 27 states |
| water-proximity | 2026-10-19 | ad hoc | Source service retires Q1 2027, see Next #6 |
| port-proximity | 2026-08-28 | ad hoc | Being replaced by distance to docks, see Now #23 |
| epa-echo | 2026-06-19 | resumable | Stale, and matches need work, see Now #17 |
| epa-superfund-docs | 2026-09-25 | resumable | Current |
| iso-rto | 2026-06-05 | blocked | Source needs a token, see Now #5 |
| retired-industrial | 2026-07-02 | annual (October) | Due |
| nickel-anchors | 2026-12-27 | quarterly | Current |
| manufacturing-facilities | 2026-11-03 | quarterly | Due about 2027-02 |
| DOE dossiers, microreactor-fleet, nuclear-civilian-sites, coal-conversions | 2026-07 to 2026-10 | quarterly | Due for a re-check. The Nuclear page shows the fleet and civilian sites |

**Pipeline:** the weekly refresh workflow still commits nothing when any requested source fails. See Now #3.

## 2. Now (next two weeks)

- **[high] Power prices are blocked for scripts.** EIA returns 403 to scripted downloads, so the power-price fact is empty and the uses list it as unassessed. Download https://www.eia.gov/electricity/data/state/avgprice_annual.xlsx in a browser, then run `python3 scripts/build_county_context.py --only power --eia-file PATH`.
- **[high] Check a distance on the map.** The old `verify.html` drew the lines and substations behind each distance and is gone. Add a layer to the new map that draws the nearest lines and substations for a site from the live sources and shows the stored distance beside them.
- **[medium] Shrink the site detail files.** They totalled 17.9 MB gzipped when last measured. They are now split into 1,024 files, so one site page loads about 22 KB, but the total still counts against the deploy. Drop fields the site page does not show.
- **[medium] Re-run aerial chips when rankings change.** After a ranking change, run `node build/photo_sites.mjs --output FILE --lead 50`, then `python3 scripts/build_site_imagery.py --ids-file FILE --early`, then `python3 scripts/build_photo_history.py --ids-file FILE --archives --naip --sat`.
- **[medium] Two builders have weak tests:** `scripts/build_ap1000_sites.py` and `scripts/build_shipyards.py`.
- **[medium] Manufacturing catalog depth (2026-11-02).** First pass shipped few robotics plants (several announcements give no city: Figure BotQ, Anduril Arsenal-1, Hyundai's US robot plant) and no Siemens Energy Charlotte row (its announcement page would not open). Re-run the robotics and transformer researchers with named targets, and re-check status quarterly: several DOE battery-materials awards were renegotiated or cancelled in 2025.
- **[medium] Show the parcel-layer owner next to the USACE ownership category for FUDS.** 8 of 14 FUDS sites in states with a statewide layer show a category ("Private — ...") while the layer names an owner; the join is fill-if-empty so it never reaches the record. `ParcelCheck.status = atlas_is_category` marks them.
- **[medium] Re-run the verifier on the 125 existing fact verdicts with `source_url` echoed**, so verdict binding stops depending on fact count (`_bind_verdicts`); facts that share a URL still cannot be told apart by URL alone, so also echo the first 40 characters of `quote`.
- **[medium] Local records: a path into county systems that need a browser session.** The Haiku and Sonnet agents could read EPA, news and some county pages, but recorder and assessor search pages are JavaScript or login shells. A Playwright-driven fetch for the 12 most common county portal vendors would turn "portal listed" into "record read".
- **[low] Fiber.** No public source publishes backbone routes as geometry, so fiber stays unassessed. A per-site "providers serving the nearest address" lookup against the FCC BDC API would be the closest honest signal (address-level, not route-level).
- **[low] Rail:** Celanese Shelby (NCD003446721) stored 0.1 mi, Census TIGER shows none within 1 mi now. Re-pull the rail layer and compare the other 74 sampled sites.
- **[low] Four citations remain bot-blocked and unjudged:** edwards.af.mil, arnold.af.mil, bts.gov/ntad, tva.com request-for-transmission-service. Check by hand.

1. ~~Done 2026-10-18, then replaced by the December rebuild.~~

2. ~~Done. The rule now also covers plumes, waterways and study areas (`scripts/check_acreage_artifacts.py`).~~

3. **[high]** Restructure `.github/workflows/refresh.yml` with `continue-on-error` so a partial connector run still commits what it refreshed. The blocking guard (empty-write protection, `853e58c`) is now in place — this is the pipeline fix with the biggest payoff for the least work, and it's been the top carried item since 2026-08-11 (issues.md same date). Add `id` + `continue-on-error: true` to the refresh step, commit step, then a trailing step that fails the job if refresh failed. Still supervised — watch the first restructured run. Size: S.

4. **[high]** Find a current EPA ACRES source. Confirmed today: the "All ACRES Properties 8_30_2021" FeatureServer we pull is a frozen Aug-2021 snapshot and hasn't moved upstream since. 36,003 brownfield records (the largest single program) are five years stale. Search EPA's ArcGIS hub for a newer `All_ACRES_Properties_*` service, or email `helpdesk@acrebs.epa.gov`. Size: S–M. **2026-12-27:** EPA's "Cleanups in my Community" layer is current and holds 12,069 property ids we lack; see `research/data-sources-2026-12.md`.

5. **[high]** Replace the token-walled `iso-rto` source. `RTO_Regions` on `services3.arcgis.com` now returns 499 at both the query and service root; `docs/data/iso-rto.json` is frozen at 2026-06-05 (still serves fine, only refresh is blocked). One partial candidate probed (`RTO_Regions_and_Hubs_WFL1` — public, but 20 per-RTO layers and no NYISO/ISO-NE) needs more source discovery before it's a drop-in. Size: M. issues.md 2026-08-25.

6. **[high]** Register `CENSUS_API_KEY` and `EPA_AQS_API_KEY` (both free). Unblocks the already-built `census-workforce` connector (Spec 02, code+tests done) and Spec 12's air-quality/NAAQS gate, and removes one of the three remaining structural CI cron failures. Ten-minute signup; see the decision in §7 on whether to keep or drop these connectors if the keys aren't registered. Size: S.

7. **[med]** Chunk + back off the Overpass substation queries in `infra_proximity.py`. Hitting 429/504 under load; `FLOOD_TRANSIENT_HTTP_CODES` already exists in the same file but isn't applied to this layer. Open since 2026-08-11. Size: S.

8. ~~Moot: the page it was in was removed in the rebuild.~~

9. **[med]** Stamp `source_snapshot_at` in `infra-proximity.json`'s `source_metadata` for the three HIFLD layers (transmission, gas pipelines, power plants). Confirmed today via a live run of `scripts/check_upstream_freshness.py`: all three show no per-layer snapshot date, so the freshness checker can't tell current from stale and defaults to STALE. Likely a metadata gap, not a real data gap — worth confirming either way. Size: S.

10. **[med]** Add a sanity clamp to `epa_redev.py` acreage before the RAU/acreage join becomes unconditional. `MNN000509136` ships 11,014,908 acres (8,114× the NPL value); currently harmless only because `ensureRedevLoaded()` is fill-if-null and Superfund acreage is never null — luck, not design. Size: S. issues.md 2026-08-09. (2026-12-27: the atlas build is also fill-if-empty, so the value stays out.)

11. ~~Done 2026-10-19: Maine and Ohio give area without an owner.~~

12. **[med]** Wire `scripts/check_upstream_freshness.py` into CI ahead of the real refresh, so a cron run skips or flags stale-source connectors instead of pulling on a blind timer. The script exists and runs clean standalone (verified today, 10 current / 3 stale-flagged / 4 unknown-by-design). Ties directly into item 1. Size: S. Spec 13d.

13. **[low]** Fix the ~38 static summaries that omit acreage for sub-1-acre sites. Formatter bug in `build_static_summary()` (treats 0.1–0.9 ac as falsy), reproduces byte-for-byte on regen. Open since 2026-08-11. Size: S.

14. **[med]** Re-check `state-datacenter-policy.json`: 49 of 51 tax rows date from May 2026. The tables were lost in the rebuild and recovered from history.

15. ~~Done 2026-10-19: the daily task reads its prompt from origin/main.~~
16. **[high]** Rebuild `evidence-invalidations.json` after the 2026-10-18 polygon-join rebuilds (FEMA NRI, OZ, IRA, tribal, coord-quality were recomputed at current coordinates, but the manifest still withholds them for the 25 moved sites). Needs the pre-refresh snapshots (`--before-dir`).
17. **[high]** EPA ECHO joins are not site-level: 22 registry ids are shared by 2+ sites and 399 bound facilities have a different name (e.g. Reynolds Metals bound to a FedEx Ground facility with a penalty). Accept only name+ZIP-consistent matches and show the matched facility name (2026-10-18 audit, A-programs).
18. **[med]** Curated rows the audit could not settle in this pass: SRS AI-lease tract/acre and coalition claims and Paducah's award citation (cited pages are the 2025 solicitation, not the 2026 award); WIPP "as of Aug 2026" unsupported; Palisades NRC fuel-amendment approval (Oct 2026); Craig DOE 202(c) order end date; Deployable Unity criticality month; reference-campuses Conesville MW (2,005 vs 2,174.8) and Widows Creek citation; shipyards list (three are public Navy yards; Bollinger yards missing).
19. **[med]** ACRES is a frozen Aug-2021 snapshot; find a live source (Now #4). **2026-12-28:** the atlas now separates cooperative-agreement status from the cleanup completion date. The legacy `cleanup_status` input key is retained for compatibility and its schema description is corrected. A future input-key migration must preserve old payload support.
20. **[med]** FUDS drops 1,301 live properties with null coordinates (118 Eligible); keep them as location-unknown rows. `climate-zone.json` comes from a third-party ArcGIS org, not PNNL: re-source or drop. Montana parcel endpoint returns HTML: disable. `census-workforce` should fail loudly without its key.
21. **[med]** `scripts/check_citations.py` (deterministic pre-pass before the routine's Sonnet checker: unopened URLs, dead links, numbers missing from the page) and a `site_research.py lint` subcommand (summary asserting a field its own note marks unverifiable; open questions already answered in `epa-superfund-docs.json`). Proposals in the 2026-10-18 history mining. **2026-12-27:** `scripts/check_citations.py` exists; the `lint` subcommand does not.
22. **[med]** Wire `check_upstream_freshness.py --markdown` into CI. (The local gate already runs in CI.)
23. **[done 2026-12-28]** Substation distance for the late-joining sites: all 1,010 have a row in `overlay-substations.json`. It took nine passes because the public query service refused tiles with 429 and 504; fetched tiles are cached, so a rerun only asks for what is missing.
- **Local news for the rest of the tab sites (data, medium).** 15 ranked sites were researched (17 facts shipped). The other ~45 queued sites and the overlay rows (coal plants, retired industry) have none yet. Run `local_records.py --work news queue --per-screen 10`, then Haiku researchers and Sonnet verifiers, two at a time.

### Recurring data work

The kinds of data work done between December 18 and 31, 2026, with what starts each one again. The daily routine finds leads for the first five. A session does the builds.

| Work | Done so far | How to run it | Next |
|---|---|---|---|
| Site size from a public document | 39 sites in `documented-size.json` | `node scripts/acreage_queue.mjs --state XX`, then a hand-checked row with the document's words | The 236 Virginia sites in `planning/virginia-acreage-burndown.md` |
| Exact location | 3 bases and 4 nuclear plants moved | Fix the point, then remeasure every file in the "Moving a point" note in `CLAUDE.md` | High-ranked sites with an approximate point, and the 26 Energy Department units without pictures |
| What runs on a closed site now | 10 coal plants ruled out for a running plant | Nearest running plant from the HIFLD layer, and EIA-860M | Monthly, when the pinned EIA workbook moves |
| Deal and lease status | Paducah and Cereza corrected to unsigned | Web search for a signed lease, per unit in `*-e2e.json` and `manufacturing-facilities.json` | Quarterly |
| State siting findings | Virginia, 60 findings | `scripts/build_community_context.py`, `scripts/build_state_program_sites.py`, `scripts/siting_findings.py` | A second state. Recheck Virginia rows by their `until` date |
| State tax and limit rules for data centers | `state-datacenter-policy.json`, most rows checked May 2026 | Hand check against the statute or agency page | Three dead links: Louisiana, Pennsylvania, Washington |
| Tax parcels | 27 states | One row in `STATE_PARCEL_SOURCES`, tried on six sites, then `refresh.py --source parcel-owner --parcel-state XX` | States with no layer are listed in `data-source-research.md` |
| Recent aerials | Leading sites of each use, plants and bases | `build/photo_sites.mjs`, then `scripts/build_site_imagery.py` | After each ranking change |
| Old aerials and satellite pictures | Archives in 14 states, satellite since 1984 | `scripts/build_photo_history.py --archives --naip --sat` | More state archives: see Next |
| Map layers read live | Lines, rail, flood, protected land, boundaries | One entry in `LAYERS` in `docs/app/layers.mjs` | Substations |
| Land cover, homes and buildings | 11,577 sites | `scripts/build_land_cover.py --ids` | Sites that gain a size or move |
| Checks of the screens against real plants | Solar and battery plants since 2022, six Illinois awards | `scripts/build_new_generators.py`, `build/outcome_audit.mjs` | Score the frozen screens as 2027 plants open |

### Leads from daily research

Facts the routine found that belong in another data file. Remove a row once the file has it.

| Found | Site id | Fact | Source |
|---|---|---|---|

## 3. Next (this quarter)

- **[high]** Test the solar road rule. In `#/audit`, "Primary road within 10 mi" is one of the rules that excluded sites beside new solar plants, and it excludes the Baldwin and Newton coal plants, where solar opened. EPA's criterion is a graded road, and the atlas uses Census primary roads as a proxy. Test a local-road measure before changing it.
- **[high]** Score `docs/data/screening-snapshot.json` against EIA-860M once plants start opening in January 2027. Report different plants and resample whole counties for any range.
- **[high]** Turn candidate parcels into recorded sizes. About 2,650 sites without a size show the tax parcel at their point. Start where the house number and street match the grant, then confirm the footprint in the grant or assessment record. A matching address alone does not settle it: 900 East Broad Street in Richmond is City Hall, the address of the grantee.
- **[med]** Re-check the Energy Department land units (`*-e2e.json`), last checked 2026-08-24 except Paducah's campus (2026-12-29). Watch: the Savannah River and Paducah leases, and the Ohio Power Siting Board decision on the Portsmouth gas plant.
- **[med]** Give the 1,010 late-joining sites (coal, industrial, bases, nuclear, DOE) a distance to the nearest river gage of 100 cfs or more. `nearBigRiver()` already searches gages for them at 4,150 cfs.
- **[med]** Ground motion for every site from the USGS design-maps service, so the reactor uses can test it everywhere.
- **[med]** Satellite pictures for sites without stored ones: ask Planetary Computer for a clear Landsat and Sentinel-2 day when a reader opens the site, and draw the crop live. Every site with an exact point could then show 1985 to now at no storage cost. Test speed and limits first.
- **[med]** More photo archives: Florida 1940s, Iowa, Indiana and Ohio did not answer on 2026-12-30. Vermont's older mosaic was blank at three points. Each is one row in `ARCHIVES` in `scripts/build_photo_history.py`.
- **[low]** Rank the page of sites through the years by how much the ground changed, once a measure holds up between film, infrared and satellite.
- **[low]** A substation layer on the map. OpenStreetMap substations of 100 kV and up through Overpass, in tiles of 5 degrees with each one cached; expect an hour or more. Draw it with one entry in `LAYERS`.
- Routine source access: Navy BRAC PMO pages (bracpmo.navy.mil) and media.defense.gov PDFs return 403 to WebFetch and curl, but bracpmo pages open in the in-app browser pane (verified 2026-11-22; PDFs still download-only). Give the routine a sanctioned PDF-text path (e.g. pypdf in the venv) so Navy RAB slides and fact sheets can be read for BRAC sites. Priority: medium.
0. **[high]** Review the Virginia page. `#/place/VA` gives every Virginia site its best reuse for the land and for the community, with checked findings. Method and status: `planning/virginia-best-reuse-2026-12.md`.
0. **[high]** Refresh the national brownfield list from EPA's current layer. The atlas uses the August 2021 ACRES copy, and about 12,000 properties are missing nationwide, 300 of them in Virginia (`research/data-sources-2026-12.md`; the Virginia ones are in `docs/data/state-program-sites.json`). New sites need every distance join before they can be ranked. This is national work and item 4 below is the same source.
0. **[med]** Show homes nearby, rent burden and median income on the site page. They are in the site record and have no row in `docs/engine/facts.mjs`.

0. **[med]** Replace three dead source links in `docs/data/state-datacenter-policy.json`. A run of `scripts/check_citations.py` on 2026-12-29 reported them and stopped at its seven-minute limit before it finished, so run it to the end first.
0. **[med]** Add state cleanup programs as a kind of site. Virginia's has 877 sites the atlas lacks, many finished and in full use, so it needs a rule for what counts as open land. `STATE_LAYERS` in `scripts/build_state_program_sites.py` takes one row per state.
0. **[med]** Find published figures for jobs and tax value per acre by use. The community view uses three-step estimates (`PROFILES` in `docs/engine/reuse.mjs`). EIA's commercial building survey returned 403 to a script; download table B1 by hand from https://www.eia.gov/consumption/commercial/data/2018/.
0. **[med]** Recheck the Virginia findings that were still moving: the Botetourt hearing of December 28, 2026, Loudoun's data center standards (summer 2027), Richmond's zoning rewrite, and the state data center tax exemption.

0. **[high]** More aerials, map layers and maps. Stored photographs for the leading sites of the uses added on 2026-12-29 (`micro`, `large`, `coal`, and the changed `nuclear`, `robotics`, `turbine`, `transformer`), then all coal plants, nuclear plant sites, bases and Energy Department units. Map layers a reader can switch on: transmission lines by voltage, substations, rail, flood zones, protected land, site boundaries, plants and nickel anchors. A map on each reference page for the rows with coordinates. Built on 2026-12-29 in pull request 72; status and open items are in `planning/aerials-and-maps-2026-12.md`.

0. **[med]** Store gated distances to 0.01 mile. The joins (`build/join.mjs` `round1`, `connectors/infra_proximity.py`) round to 0.1 mile before a limit tests the value, so a site 1.04 miles from a highway passes "within 1 mile". Rerun the joins at 0.01 mile and give those columns `d100` in `kindOf()`. Changing the column type alone does nothing: the shipped JSON is already rounded.

0. **[med]** Add a nearest-substation-at-voltage fact (`sub115_mi`, `sub230_mi`) so the grid factor scores a substation that meets the use's voltage. The substation part (`P.sub` in `docs/engine/uses.mjs`) scores the nearest substation of any voltage, even when the use asks for 115 or 230 kV. For 39 of 42 large-reactor fits the nearest substation is under 230 kV or of unknown voltage, and 34 of them take credit for it.

0. **[med]** Coal plant reuse now rules out a plant with another running plant of 50 MW or more within 0.1 mile, read from the HIFLD plant layer (12 fail, fits fall from 115 to 105). Two things are unchecked: the date of that layer, and a nearby entry listed as coal, which passes because it may be the closed plant itself (ACE Cogeneration, 57 MW). Confirm both against EIA-860M by plant position.

0. **[high]** A former defense site with no polygon is measured as a circle around its point, and the 300-homes rule applies only to a boundary. Camp Davis (4,922 homes, 13,867 acres), Baywood Park (3,251) and New York Ordnance Works (2,324) are in the large reactor's first ten. Sites with 300 or more homes in a first 25: large 9, turbine 6, robotics 3, transformer 3, nuclear 2, micro 1. Decide whether a circle with that many homes keeps its recorded size.

0. **[med]** The Savannah River Site Superfund record (SC1890008989) is one fit for a large reactor at 167,744 acres, the whole reservation, and carries none of the Energy Department unit assessments. Decide whether a Superfund record that covers a DOE reservation defers to the DOE land units.

0. **[med]** One place can fill several slots of a first 25. Beech Bottom takes four for a small reactor (ACRES-219586, -175600, -26703, -26722) and Osawatomie Northland four for a microreactor. Avtex Fibers appears as a Superfund site and a former defense site 0.11 mile apart, West Virginia Ordnance Works likewise. Group records that share a point or a name in the listing.

0. **[med]** A landfill has no requirement in the factory and reactor uses. Westlake Landfill is sixth for a transformer plant, Butterworth #2 and Joliet are in the turbine first ten, and five are in the microreactor first 25. `landfill: true` is on record.

0. **[med]** No fact says a military base is active. Bangor Naval Submarine Base is fourth for a large reactor; Dahlgren and Whiting Field also rank. Find a source for installation status before adding a requirement.

0. **[low]** Coal plant reuse lists "whether a new project has already claimed it" as unchecked, and `deal_note` says so for Conesville (data center campus announced) and Homer City (gas campus). Show the note on the card.

0. **[low]** Three sizes to check by hand: Fort Bragg counts 23,475 acres under the few-roofs rule with about 6,600 homes in its circle; Umatilla Army Depot uses 33,130 acres where EPA says 19,728 and the polygon measures 16,084; Havenwoods (FUDS-E05WI1065) is a state nature preserve outside PAD-US GAP 1 and 2 and is first for robot assembly.

0. **[low]** The large reactor's tidal-water part is now unknown when a lake or river is nearer than 20 miles, so 30 of 42 fits show a range. The high bound assumes tidal water at the site. A nearest-tidal-water distance for every site would remove the range; `water-bodies.json` holds it only without the lake and river cases split out.

0. **[low]** Backfill `nrc_url` for the 47 civilian nuclear rows that state a licensing stage with no link, starting with rows that claim a pending filing. Re-check the 8 reused-land campus rows dated 2026-06-08. Make the validator fail when a roster's list key is missing from a file, instead of reading it as empty.

0. **[low]** Find why `eia-retired-plants.json` has no row for Harbor Beach (EIA-1731, 121 MW, retired 2013), which `coal-plants.json` lists. ACRES-241760 is 0.75 mi away and reads "none within 3 mi". Either fix the connector or run the `nearCoal()` fill on program sites too, without setting `_late`.

0. **[low]** A boundary set aside for its homes drops every other size on record. 43 of the 112 such sites have an EPA figure under half the boundary (Washington County Landfill: 1,632 acres set aside, 35 acres from EPA, a 44-acre parcel). A fallback is safe only where the EPA and parcel figures agree within a factor of two; some EPA figures are district-sized.

0. **[med]** `routine_ctl.resolve_merge_conflict` replay cannot delete items: when the branch removes a wrong development from a dossier and main edits a different site, the `site_research.merge()` union restores it (PR #44 review 2026-10-28). Needs an explicit removal path.

1. **[med]** Research routine phase 2: dossiers for curated entities (coal plants, DOE parcels, civilian nuclear sites, microreactor commitments), not only corpus sites, so a tab row can show its latest cited developments. Today those rows are corrected by hand through their builder scripts (the 2026-09-25 fact-check changed eight of them).

2. **[med]** Retire or rewrite the static template summaries (`ai-summary`, 1,908 Superfund sites). They restate raw fields ("transmission lines 1.4 miles away"), repeat boundary-artifact acreages, and still say "Flagged as a data-center reuse candidate", which the 2026-09-12 evidence contract dropped everywhere else. A cited dossier already hides the template for its site; the rest need either evidence-contract wording or removal.

3. **[high]** Basin-connected water pilot (Approach C, 2026-09-12): waterbody/flowline/catchment identity, source-matched low-flow statistic, record period, explicit intake/allocation unknowns. Extends the existing water-flow work rather than duplicating it.

4. **[high]** Regional enterprise fiber pilot: published coverage, route lifecycle, and parcel-level service evidence — kept distinct from FCC availability data and proposed-grant routes, which are weaker signals.

5. **[high]** Recompute the geographic joins `docs/data/evidence-invalidations.json` flags for the 25 producer points that moved materially. The manifest is authoritative until each dependency is rebuilt and verified.

6. **[high]** Migrate off the legacy USGS Water Services connector ahead of its announced Q1 2027 retirement, preserving the statistic/period contracts and cache replay.

7. **[high]** Single-site reuse dossier (Spec 01, Ready, no code started) — one view synthesizing land/control, infrastructure, environmental baseline, prior studies/permits, workforce/community, and delivery path per site.

8. ~~Done: `docs/data/coal-plants.json` holds the 244 coal plants with 100 MW or more retired or retiring in EIA-860M.~~

9. **[high]** DOE Sites: replace representative points with real parcel polygons where public (Spec 11, H1) — monument boundary, MAPR park unit, NPL operable-unit polygons, EA-1915 conveyance parcels.

10. **[high]** Quarterly re-audit of the four newest DOE Sites dossiers (SRS/Portsmouth/Paducah/WIPP) — the fastest-moving curated rows in the repo (negotiation-stage leases, pending state approvals, unsigned agreements).

11. **[med]** Finish wiring `census-workforce` once `CENSUS_API_KEY` exists (Spec 02) — connector and tests are already built, only the secret is missing.

12. **[med]** Partly done 2026-12-27: EPA RE-Powering data now fills site size, solar resource and landfill flags for sites we hold (`scripts/build_epa_land_status.py`). Still open: the sites in it that we do not hold, and checking `substation_mi` against its substation distance (Spec 06).

13. **[med]** ISO interconnection-queue dynamics + automated eCFR regulatory-change tracker (Spec 09, Ready, no code started).

14. **[med]** cumulis schedule-page scrape for Superfund milestones (Construction Complete / SWRAU / Five-Year Review dates) — Tier 2 of the "development readiness" signal taxonomy, still unbuilt.

15. ~~Done: `docs/data/cleanup-status.json` feeds the cleanup scale for brownfield properties.~~

16. **[med]** Air-quality/NAAQS nonattainment gate once `EPA_AQS_API_KEY` exists (Spec 12).

17. **[med]** Generic `build_nepa_screens.py --catalog` CLI, then screen the remaining curated overlays (nuclear-civilian-sites, federal-clean-energy, reference-campuses) with coal/Hanford-style permitting chips (Spec 10, R1/R2).

18. **[med]** Utility-specific capacity/connection evidence keyed to the actual asset and proposed parcel — don't reuse retired-plant MW as a proxy for capacity rights (Approach C).

19. **[med]** Fix `port_proximity.py`'s shipyard search radius — the default ring-search caps effective reach below the connector's own advertised 150 mi, so roughly 600 sites get no `shipyard_mi` at all and some get a farther yard than the true nearest.

20. **[med]** Federal Register API connector for NPL-deletion and BRAC-conveyance signals — an earlier, stronger readiness signal than polling `npl_status_code`.

21. ~~Moot: the rebuilt site loads compact files.~~

22. **[low]** File the `nepa-mcp` upstream proposals from Spec 13c: the `load_server_module` re-front PR (our `purge_server_src_namespace` is the shim + test case), the coverage-metadata issue, and the NEPATEC-document-server discussion.

23. **[med]** DOE federal-facility NPL acreages run above DOE's own figures. Daily research found INL ships 1,082,653 ac vs EPA's 890 sq mi (~570,000 ac), Savannah River 234,032 vs ~198,000, Oak Ridge 37,430 vs ~35,000. Likely one cause: the EPA boundary polygons include buffers or overlapping operable units. Compare every federal-facility NPL acreage with the agency-stated figure and add a detail-panel note where the gap exceeds ~15%. Size: S. Dossiers in `site-research.json`.
24. **[med]** Hanford NPL acreages look like square miles stored as acres. EPA's profiles give the 100-Area as 154 sq mi (shipped 154.3 ac) and the 200-Area as 79 sq mi (shipped 79.8 ac); the 300-Area (53.6 ac) and 1100-Area (0.1 ac) likely share the cause. Check the EPA source field units for these four sites, then convert or flag them in `check_acreage_artifacts.py`. Size: S. Dossiers in `site-research.json`.
25. **[med]** Superfund polygon-fallback acreage can sit far below EPA's stated site size. Alameda NAS ships 840 ac and Travis AFB 5,212.8 ac, while EPA's boundary layer, which reports `GIS_AREA_UNITS="Miles"` for both, states 2,806 ac and 6,368 ac in its own `SITE_FEATURE_DESCRIPTION`. Survey every `Miles`-unit record and compare the polygon area with any acreage in the description, then decide whether to flag or prefer the stated figure in `check_acreage_artifacts.py`. Size: S. Dossiers in `site-research.json` (2026-11-23).
26. **[high]** Ownership and for-sale status beyond the 13 parcel states. Owner is known only where a state publishes it, and nothing says whether a site is for sale.
27. **[med]** Grid capacity proxy: interconnection queue by county or substation. A nearby line says nothing about spare capacity.
28. **[med]** County parcel layers for California, Michigan, Texas, Illinois and Pennsylvania, the states with the most sites of unknown size that have no usable statewide layer.

## 4. Later and ideas

Grouped by theme. Every still-open idea carried forward from the pre-2026-09-25 backlog and the four archived plan docs lives somewhere below, in Appendix A, or in §5.

### Data sources
- **[med]** Superfund document selection keeps the 8 newest documents per site, so recent newsletters and fact sheets now push out older decision documents (the 2026-09-25 refresh moved ~1,900 slots from "Key Documents" to general collections). Always keep the latest ROD/ESD and five-year review, then fill the rest newest-first.

- **[med]** State voluntary-cleanup-program (VCP) connectors. Each state runs its own brownfield/VCP universe outside federal data — often *closer* to shovel-ready than NPL sites because voluntary cleanups are developer-initiated. NY BCP's Socrata dataset (`data.ny.gov/resource/ir93-7qzi.json`) is a proven, no-auth path; add CA DTSC EnviroStor, TX TCEQ VCP, and NJ HDSRF when they publish similarly machine-readable endpoints.

- **[med]** RCRA Corrective Action sites. A large contaminated-industrial universe (tens of thousands of facilities) outside both NPL and ACRES; EPA ECHO and EnviroAtlas both expose it.

- **[med]** UST/LUST underground-storage-tank database. The single largest brownfield category by count — mostly former gas stations with moderate, sub-$1M cleanup costs and attractive urban-infill locations. Start with EPA OUST's LUST Trust Fund tracking data.

- **[med]** ACRES grant history (`BF_GRANT_AWARD`/`BF_GRANT_RECIPIENT`). A site that received federal cleanup funding recently is closer to ready than one without; show as a "federal funding" section in the detail panel.

- **[med]** Superfund Institutional Controls (ICTS) — deed restrictions and environmental easements per site. This is the single most important encumbrance a buyer needs to know about and we don't surface it anywhere yet.

- **[med]** Five-Year Review (5YR) status per NPL site. A failing 5YR is a materially different acquisition risk than a passing one; the data lives in the same SEMS surface as the existing document connector.

- **[med]** EJSCREEN community-demographics layer — census-block-level demographic and pollution-burden scores, useful both for grant-prioritization context and as a detail-panel "community context" section.

- **[low]** TRI (Toxic Release Inventory) and RMP (Risk Management Plan) proximity rings as risk-precursor context around a selected site — not new markers, just a ring on the detail map.

- **[low]** BLM Abandoned Mine Lands and DOI orphan oil & gas wells — large-count, low-per-site-value federal-land universes (Pennsylvania alone has ~27k documented orphan wells); worth clustering visually rather than adding per-site markers if ever built.

- **[med]** BRAC parcel-level transfer/deed status via a per-Service PDF scrape (Navy `bracpmo.navy.mil`, Army AEC, Air Force AFCEC) — the only public path to the actual ~500-1,000 parcel records behind the 27 BRAC installation dots; multi-week effort, small closed universe.

- **[med]** GSA FRPP + SAM.gov/disposal.gsa.gov listings as a first-class "actually offered" federal-parcel overlay, instead of the per-row deep-links that exist today.

- **[med]** More `STATE_PARCEL_SOURCES` registry rows. 27 states registered today; Texas's host migrated behind a token wall since the last probe and needs re-checking, and any state GIS portal with a parcels FeatureServer exposing an owner field is a one-row addition.

- **[low]** Nickel tab: distance to an actual water body, not just to a gage — `water_gage_mi` locates the flow figure, not the shoreline, so a Great Lakes site with no gage nearby reads as nothing in range. NHD small-scale waterbodies (~20k polygons) would fix this cheaply.

- **[low]** Curated comparable-transactions feed — recent brownfield-to-DC/reactor conversions, manually maintained, the same pattern as `reference-campuses.json`.

### Siting / evidence surfaces
- **[med]** Development-readiness tiers as a first-class filter. `readiness_tier` (cleanup-complete / construction-complete / LIFOC / assessment-complete) is drafted in the schema notes from the 2026-05-04 research pass; the cumulis-scrape and ACRES-cleanups joins in §3 #14-15 are the data prerequisite, and a `READINESS_LEGEND`-style filter section is the UI half.

- **[med]** EPA site-profile Redevelopment-tab scrape for RAU (Ready for Anticipated Use) dates and reuse-accomplishment narrative — the richest single public source for Superfund readiness data, HTML-only, same rate-limited scrape pattern as the existing document connector.

- **[med]** Remediation-timeline visualization in the detail panel (SI → RI/FS → ROD → RD/RA → Construction Complete → Deleted), once the milestone dates above are on disk.

- **[med]** Radius/"near me" address search — geocode via Nominatim (no key) and filter the corpus by Haversine distance, with the radius drawn on the map.

- **[med]** Second federal-site dossier beyond DOE Sites — INL or Oak Ridge/ETTP, both already curated in `federal-clean-energy.json` as flagship sites (Spec 11, H3).

- **[med]** DOE NEPA-action tracker per Hanford parcel — poll the DOE NEPA reading room for new CX/EA/EIS actions and stamp `nepa_review_document_url` per parcel so `availability` stays evidence-backed between manual audits (Spec 11, H2).

- **[med]** OR-SAGE hazard/exclusion layers recast as evidence-category flags. The ten ORNL OR-SAGE parameters (seismic PGA, slope, wetlands, protected lands, population density, and others) are still a sound, GIS-computable data-fetch idea — only the now-superseded Spec 03's scoring-penalty integration is dead. Re-target the join at `evidence-categories.js` instead of the retired score files.

- **[low]** Narrow microreactor vendor-to-site matching to the one defensible criterion available today — the published no-grid-required claim (Antares R1, BWXT Pele) against `microreactorIsOffGrid()` — rather than the general fit-score idea in the now-superseded Spec 07, since every other spec that would drive a real match is unpublished for 11 of 12 vendors.

- **[low]** BRAC Local Redevelopment Authority (LRA) reuse-plan manual curation — 27 sites, a closed list, worth a one-time hand-curation pass rather than a scraper.

- **[low]** Unverified-figure re-checks on the DOE Sites dossiers: Portsmouth's diverging campus job figures (10k/2k DOE vs. 35k/2.5k FAST-41 scope, presented unreconciled), Paducah's 2031-vs-2032 completion date, and WIPP's fill percentage (42%, dated Apr-2023) and workforce count (~1,100, dated Jun-2017).

- **[low]** Bathymetry/channel-depth layer for the Maritime tab's offshore-nuclear screen — no public source identified yet despite the 1970s Offshore Power Systems precedent citing a 70 ft deep-water threshold.

- **[low]** Expand the curated shipyard list past 16 via MARAD's PDF annual survey (~154 active private yards, most too small to be relevant, but a systematic pass could surface a few more heavy-fabrication yards).

- **[low]** Named 2026 floating-nuclear pilots (Bluecore Energy at Port of Long Beach, Core Power + Port of Corpus Christi) as map context, once there's enough of a track record to justify a dedicated curated overlay.

- **[low]** Add `port-proximity.json` to `validate_against_sources.py`'s evidence-roster so the link checker actually exercises `port_mi`/`shipyard_mi`.

- **[low]** Watchlist/portfolio (localStorage site-starring, no backend) for BD workflows tracking a candidate shortlist.

- **[low]** Side-by-side comparison view for 2-3 sites — no competing public tracker has this.

- **[low]** Public read API / embed widget over `docs/data/*.json` for external developers and news/brokerage embeds.

- **[low]** Saved search + email alert on new matching sites — needs a thin backend (Cloudflare Worker + a free email-sending tier).

- **[low]** Print/PDF site card for pitch decks.

### UX / performance

- **[low]** Render actual site-boundary polygons on zoom-in instead of flattened centroid markers — would need the per-fragment geometry kept on disk (currently dropped after the multi-polygon merge).

- **[low]** Host the base map tiles ourselves (Protomaps) if traffic outgrows the public OpenFreeMap service.

- **[low]** PWA/offline cache via a service worker for repeat visits.

### Engineering hygiene

- **[low]** Assert `OVERLAY_SCHEMA_FILES.keys() ⊆ OVERLAY_FILES` (and the same for `CURATED_PROVENANCE_FILES`) in `validate_data.py` — a one-line guard that makes the 2026-08-24 half-registration trap structurally impossible instead of just documented.

- **[low]** Triage the remaining `citation-meta` WARNs in user-visible copy (`python3 scripts/check_writing.py --only citation-meta`) — each is a judgment call between adding a link and adding the phrase to the allowlist.

- **[low]** Two AI-slop shapes `check_writing.py` still can't catch: bland unpatterned prose, and one-off awkward jargon. Neither is regex-detectable; if this keeps recurring, the fix is a review checklist or an LLM pass, not more regexes.

## 5. Blocked, dead ends, and decided-against

- **Illinois solar follow-up, 2026-12-30.** EIA Electric Power Monthly tables and the SEC filing returned HTTP 403 to direct requests. See the [source audit](research/reuse-pilot.md) for the editions read and independent evidence. Preserve a dated EIA table when the archive permits direct access.

- **EPA ACRES acreage from ACRES itself.** The layer has no acreage and the property pages need a login. Solved another way on 2026-12-27: EPA RE-Powering Mapper data gives sizes for 32,251 of the 36,003 properties (`docs/data/land-size.json`).

- **EIA state power prices by script.** 403 to scripted requests. Needs the manual download in section 2.

- **DOD FUDS acreage — 66% missing.** Layers 3/7 have polygons but cover cleanup-zone subsets, not the full property; joining them would systematically understate acreage.

- **Nationwide parcel owner/acreage data.** No public nationwide parcel dataset exists; commercial-only (Regrid/Landgrid, ~$30k+/yr). Per-state cadastral registration (27 states today) is the only viable free path.

- **Electric utility service-territory polygons.** HIFLD's layer went private 2025-08-26; the NASA NCCS mirror 503s, the ArcGIS sharing-API item is inaccessible, and PUDL's GeoParquet alternative needs `pyarrow` (breaks the pure-Python spatial architecture) and is a county-level reconstruction, not true service-area polygons.

- **Nationwide fiber-backbone routes.** No public dataset ships fiber as polylines; FCC's National Broadband Map is address-level binary at ~80 GB bulk, and OSM `cable=fiber` covers under 10% of the US backbone. This is why the fiber item in §3 is scoped as a small regional pilot, not a national layer.

- **SEMS REST API / AFL (Anticipated Future Land Use) codes.** Confirmed dead ends — SEMS-internal fields, FOIA-only, not exposed on any public page or FeatureServer.

- **`iso-rto`'s 1,709 AK/HI/PR/territory records.** Structurally outside any organized electricity market — not a backfill candidate.

- **DERA/DERP and USACE FOST deed records.** PDF-only, no central index, scattered across 38+ USACE districts.

- **A single composite 0–100 suitability score.** Decided against and removed 2026-09-12 (PR #36) — replaced by sourced evidence categories. See Appendix A specs 03/05/07 and `docs/specs/spec-infrastructure-scoring-audit-2026-09-12.md`. The rebuilt engine reports how often a site ranks near the top across 1,000 weightings.

- **Per-site ESA/wetlands/NRHP/air-quality screens over the full corpus.** ~19 hours per layer — the same shape as the flood-backfill trap; refused in `nepa-mcp-integration-spec.md`.

- **Adding `nepa-mcp` to `requirements.txt`.** Needs Python 3.12; this project floors at 3.9. Kept as an isolated `uv`-pinned agent-time tool instead.

- ~~**PAD-US national protected-areas connector.**~~ Done 2026-12-27 as a join layer: `docs/data/protected-land.json`.

## 6. Daily site-refresh queue

The daily 8 am research routine (`brownfield-daily-site-research`: at most 25 minutes, one research subagent and one citation-check subagent per run) works down this list. Each run takes 2 sites and covers each one fully: news, local permits, authorizations, filings and documents for the site area, and checks of the fields the site shows against sources. Results are merged into `docs/data/site-research.json` by `scripts/site_research.py` (schema-checked; every development cited) and appear in the site's detail panel: a "Researched …" line on Overview and the dossier on the Summary tab, which replaces the template summary for that site. Coverage is narrow on purpose: each site the routine touches gets a full pass, and most of the 46,759 sites will not have a dossier for a long time.

Rules the routine follows:
- Order: dossiers past `next_review` (`scripts/site_research.py due`) first, then `queued` and `retry` rows top-down.
- Next review: +30 days when a development dated in the 90 days before the research date was found, otherwise +90 days. `scripts/site_research.py add` sets this; it rejects a development dated before the entry's `search_window_start`, and `validate` enforces both rules.
- Keep at least 10 `queued` rows. Refill pools, in order: (1) tracked sites named in a permit or article found during research; (2) corpus sites within 1 mile of a curated asset (coal plants, plants retiring by 2028, confirmed data-center deals, DOE sites); (3) DOE and DoD federal-facility NPL sites; (4) Superfund sites whose shipped acreage looks like a boundary artifact; (5) sites that wait only on acreage (`node scripts/acreage_queue.mjs --state XX --limit 20`), for the states with a Best reuse page first; (6) high-ranked sites with an approximate point; (7) closed plants and bases where something new may be running on the same ground; (8) a random sample by state.
- Field differences go in the dossier. A difference with one cause across many sites also gets an item in section 3.
- The routine works in its own worktree (`.claude/worktrees/routine-site-research`, branch `routine/site-research`) and keeps one rolling PR open. Each run first fixes any new review comments on that PR. When the PR has been open 3 days or more, the run closes it out: every review comment fixed or answered, local checks and CI green, then a merge commit to main, and the next run starts the branch fresh from `origin/main`. Accuracy over coverage: a dossier with an unverified claim is corrected or set back to `retry`, never merged as is.

| # | Status | Site id | Name | St | Why queued | Last researched | Next due |
|---|---|---|---|---|---|---|---|
| 126 | queued | FUDS-E05MI0025 | Kincheloe Air Force Base | MI | Former Kincheloe AFB (Chippewa County, MI), another closed Michigan air base; check 7,757 acres and airport or industrial reuse | — | — |
| 127 | queued | FUDS-E05MI0113 | Camp Grayling Natl Guard | MI | Camp Grayling (MI), named with Wurtsmith in the senators' 2026 PFAS delay release; check cleanup timeline and land use | — | — |
| 128 | queued | WA5170090059 | Naval Air Station, Whidbey Island (Ault Field) | WA | NAS Whidbey Island Ault Field (WA): check cleanup status, PFAS work and shipped acreage against EPA's profile | — | — |
| 129 | queued | MO3213890012 | Lake City Army Ammunition Plant (Northwest Lagoon) | MO | Lake City AAP (MO): active Army ammunition plant on the Final NPL; check cleanup status, expansion or energy projects and 3,867 shipped acres (named for one lagoon) | — | — |
| 130 | queued | MD7170024536 | Patuxent River Naval Air Station | MD | Patuxent River NAS (MD): large active Navy NPL site; check cleanup status, PFAS work, land or energy projects and 6,243 shipped acres | — | — |
| 131 | queued | NY4571924774 | Plattsburgh Air Force Base | NY | Closed Air Force base Superfund site; check reuse, cleanup milestones and transfer status | — | — |
| 132 | queued | CA4570024345 | Norton Air Force Base (Lndfll #2) | CA | Closed Air Force base Superfund site; check reuse, cleanup milestones and transfer status | — | — |
| 133 | queued | MD9570024803 | Brandywine Drmo | MD | Brandywine DRMO: Andrews-managed NPL site in the same PFAS remedial investigation; check milestones and shown acreage | — | — |
| 134 | queued | SC6170022762 | Parris Island Marine Corps Recruit Depot | SC | Parris Island MCRD: active Marine depot on Final NPL; check 7,757 acres shown and cleanup milestones | — | — |
| 135 | queued | FL9170024567 | Pensacola Naval Air Station | FL | Pensacola NAS: active base on Final NPL; check 5,103 acres shown, five-year review and hurricane-related cleanup changes | — | — |
| 136 | queued | VA7170024684 | Naval Surface Warfare Center - Dahlgren | VA | NSWC Dahlgren: active Navy base on Final NPL; check 4,304 acres shown and land-use or energy projects | — | — |
| 125 | done 2026-12-27 | WA7170027265 | Bangor Ordnance Disposal (USNAVY) | WA | Bangor Ordnance Disposal (OU 1, Site A), NPL-listed separately from the submarine base; check 15.5 acres and groundwater treatment status | 2026-12-27 | 2027-03-27 |
| 124 | done 2026-12-27 | OK1571724391 | Tinker Air Force Base (Soldier Creek/Building 3001) | OK | Tinker Air Force Base: active base on Final NPL near Oklahoma City; check cleanup milestones, land use changes and the 3,902 acres shown | 2026-12-27 | 2027-03-27 |
| 123 | done 2026-12-26 | MD0570024000 | Andrews Air Force Base | MD | Andrews Air Force Base: active Joint Base on Final NPL; check cleanup milestones, PFAS and the 4,390 acres shown | 2026-12-26 | 2027-03-26 |
| 122 | done 2026-12-26 | UTD980667208 | Monticello Radioactively Contaminated Properties | UT | Monticello Radioactively Contaminated Properties: vicinity-property companion to the DOE mill site; check deletion status, reuse and shown acreage | 2026-12-26 | 2027-03-26 |
| 121 | done 2026-12-25 | AZ7570028582 | Williams Air Force Base | AZ | Williams AFB: closed base, now Phoenix-Mesa Gateway Airport; check reuse and cleanup status, shipped 4,025 acres | 2026-12-25 | 2027-03-25 |
| 120 | done 2026-12-25 | NH7570024847 | Pease Air Force Base | NH | Pease AFB: closed base, now Pease International Tradeport; check reuse, PFAS cleanup and transfer status, shipped 4,199 acres | 2026-12-25 | 2027-01-24 |
| 119 | done 2026-12-24 | VA2800005033 | Langley Air Force Base/Nasa Langley Research Center | VA | Langley AFB/NASA Langley (VA): large active federal NPL site near Yorktown; check cleanup status, land or energy projects and 3,945 shipped acres | 2026-12-24 | 2027-03-24 |
| 18 | done 2026-12-24 | OKD980629844 | Tar Creek (Ottawa County) | OK | Pilot. Shipped acreage (310,173 ac) is county-sized; DEQ says 25,600 ac | 2026-12-24 | 2027-01-23 |
| 118 | done 2026-12-23 | VA3170024605 | Nws Yorktown - Cheatham Annex | VA | Cheatham Annex (VA): Navy proposed plan for AOC 6 out for comment Jul-Aug 2026; check whether a ROD followed | 2026-12-23 | 2027-03-23 |
| 117 | done 2026-12-23 | WA4170090001 | Port Hadlock Detachment (USNAVY) | WA | Port Hadlock Detachment, Indian Island (Jefferson County, WA); check shipped 6,195 acres against the NPL unit and cleanup status | 2026-12-23 | 2027-03-23 |
| 116 | done 2026-12-22 | VA8800010763 | Nasa Wallops Flight Facility | VA | NASA Wallops Flight Facility (Accomack County, VA); check shipped 6,581 acres, cleanup status and spaceport or energy projects | 2026-12-22 | 2027-01-21 |
| 77 | done 2026-12-22 | CA1170090087 | Hunters Point Naval Shipyard | CA | Hunters Point Naval Shipyard: Parcel transfers and retesting controversy; check acreage, transfer status, developer plans | 2026-12-22 | 2027-01-21 |
| 115 | done 2026-12-21 | MI5570024278 | Wurtsmith Air Force Base | MI | Wurtsmith AFB (Oscoda, MI); closed 1993 base, check shipped 4,762 acres, PFAS cleanup milestones and airport-area reuse | 2026-12-21 | 2027-03-21 |
| 114 | done 2026-12-21 | WA5170027291 | Bangor Naval Submarine Base | WA | Bangor Naval Submarine Base: active Navy base on Final NPL; check cleanup milestones and the 7,294 acres shown; 2026-12-20: Navy NAVFAC pages (sixth five-year review, PFAS) return HTTP 403 to automated fetches; no development verifiable | 2026-12-21 | 2027-03-21 |
| 113 | done 2026-12-20 | MD0120508940 | Beltsville Agricultural Research Center (USDA) | MD | Beltsville Agricultural Research Center: large USDA federal facility on Final NPL; check cleanup status, land transfers and the 6,448 acres shown | 2026-12-20 | 2027-01-19 |
| 112 | done 2026-12-19 | NJ2210020275 | Fort Dix (Landfill Site) | NJ | Fort Dix (Landfill Site): third part of Joint Base McGuire-Dix-Lakehurst, an AF AI data-center lease base; check lease status and 822.9 acres shown | 2026-12-19 | 2027-03-19 |
| 111 | done 2026-12-19 | UT3890090035 | Monticello Mill Tailings (USDOE) | UT | Monticello Mill Tailings (DOE): uranium mill site; check DOE LM status, reuse and shipped 1,653 acres | 2026-12-19 | 2027-03-19 |
| 110 | done 2026-12-18 | UT9210020922 | Ogden Defense Depot (DLA) | UT | Ogden Defense Depot: former DLA depot, now Business Depot Ogden; check reuse, transfer and cleanup status, shipped 1,106 acres | 2026-12-18 | 2027-03-18 |
| 41 | done 2026-12-18 | AK1570028646 | Eielson Air Force Base | AK | DoD federal-facility NPL site; shipped 24,760 acres; Eielson microreactor commitment; 2026-10-19: 2026-10-19 pass: EPA Cumulis gives 19,780 ac (shipped 24,760.4); 2026 Air Force microreactor fact sheet, PFAS open house and Alaska DEC pages returned 403; the Oklo notice of intent (reported 2025-06) predates the window | 2026-12-18 | 2027-01-17 |
| 109 | done 2026-12-17 | SD2571924644 | Ellsworth Air Force Base | SD | Ellsworth AFB (SD): B-21 basing expansion; check cleanup status, energy or land-use projects and 5,247 shipped acres | 2026-12-17 | 2027-03-17 |
| 108 | done 2026-12-17 | VA8170024170 | Naval Weapons Station - Yorktown | VA | Naval Weapons Station Yorktown (VA): largest unresearched active federal NPL site; check cleanup status, any land release and 10,333 shipped acres | 2026-12-17 | 2027-01-16 |
| 107 | done 2026-12-16 | NJ0170022172 | Naval Weapons Station Earle (Site A) | NJ | Naval Weapons Station Earle Site A (Monmouth County, NJ); check shipped 11,178 acres against the NPL unit and cleanup status | 2026-12-16 | 2027-03-16 |
| 67 | done 2026-12-16 | KSD980741862 | Cherokee County | KS | Cherokee County KS (Tar Creek-area mining): shipped 99,524 ac; check boundary vs EPA/KDHE and redevelopment | 2026-12-16 | 2027-01-15 |
| 106 | done 2026-12-15 | NJ9690510020 | Federal Aviation Administration Technical Center (USDOT) | NJ | FAA Technical Center (Atlantic County, NJ); check shipped 5,396 acres, cleanup status and any energy or research-park projects | 2026-12-15 | 2027-01-14 |
| 105 | done 2026-12-15 | CA8570024143 | Mather Air Force Base (Ac&W Disposal Site) | CA | Mather AFB AC&W Disposal Site (Sacramento County, CA); closed 1993 base, check shipped 5,694 acres against the NPL unit and current reuse of the former base | 2026-12-15 | 2027-03-15 |
| 104 | done 2026-12-14 | NY4571924451 | Griffiss Air Force Base (11 Areas) | NY | Griffiss AFB: closed base now Griffiss Business and Technology Park; check recent tenants, cleanup status and 3,587 acres shown | 2026-12-14 | 2027-03-14 |
| 64 | done 2026-12-14 | PRN000204694 | Atlantic Fleet Weapons Training Area | PR | Atlantic Fleet Weapons Training Area (PR): shipped 25,864 acres to check; Vieques reuse or cleanup milestones; 2026-11-11: navfac.navy.mil Vieques pages return 403 to fetches; no readable in-window source. Try semspub EPA Region 2 docs for the UXO 6/11 proposed plan (Jun 2026); 2026-11-12: 2026-11-12: navfac 403 and SMP FY2027 PDF unreadable; no verified 2026 development (UXO 6/11 proposed plan Jun 2026 unconfirmed). EPA calls it a 23,000-acre facility (installation, not NPL boundary); 2026-11-13: 2026-11-13: NPL listing Feb 11 2005 confirmed (NAVFAC 2019 PRAP, N69321_004031.pdf, readable via curl -k); UXO 6/11 proposed plan (Jun 2026) still unconfirmed since navfac.navy.mil returns 403; not merged because the search question stayed open | 2026-12-14 | 2027-01-13 |
| 103 | done 2026-12-13 | CA2570024453 | George Air Force Base | CA | George AFB: closed base redeveloped as Southern California Logistics Airport; check reuse projects and 5,269 acres shown | 2026-12-13 | 2027-03-13 |
| 25 | done 2026-12-13 | CA7210020676 | Fort Ord | CA | 2026-10-11 pass: EPA cumulis record gives 27,827 ac (shipped 27,744.5) and a Nov 2020 proposal to delete 11,934 ac; no dated development could be opened (FOST amendment and sixth five-year review pages 404 or unreadable PDF), so not merged; need accessible FOST/five-year-review copies. Earlier: closed Army post; 2026 FOST 11 amendment (Parker Flats parcels L2.3/L2.4.1 to Seaside) unconfirmed: fortordcleanup.com notices ?p=8908 and ?p=7875 return 404; OTH-254C not yet opened. 2026-10-10 draft (not merged) found two controlled-detonation notices and EPA CERCLIS acreage 27,827 vs shipped 27,744.5 | 2026-12-13 | 2027-01-12 |
| 102 | done 2026-12-12 | NJ0570024018 | Mcguire Air Force Base #1 | NJ | McGuire AFB #1: other half of JBMDL, an AF AI data-center lease base; check lease status and 3,423 acres shown | 2026-12-12 | 2027-03-12 |
| 27 | done 2026-12-12 | MOD981507585 | Newton County Mine Tailings | MO | Shipped 402,089 acres looks like a boundary artifact | 2026-12-12 | 2027-01-11 |
| 101 | done 2026-12-11 | WY5571924179 | F.E. Warren Air Force Base | WY | F.E. Warren AFB: Sentinel ICBM construction and cleanup status; shipped 5,873 acres to check | 2026-12-11 | 2027-03-11 |
| 62 | done 2026-12-11 | MOD980686281 | Oronogo-Duenweg Mining Belt | MO | Oronogo-Duenweg Mining Belt: shipped 154,081 acres looks like a mining-belt outline, not a site boundary; check against EPA | 2026-12-11 | 2027-01-10 |
| 100 | done 2026-12-10 | UT0571724350 | Hill Air Force Base | UT | Hill AFB: active base on Final NPL; check cleanup milestones, Falcon Hill enhanced-use lease development, shipped 6,450 acres | 2026-12-10 | 2027-03-10 |
| 61 | done 2026-12-10 | NC1170027261 | Cherry Point Marine Corps Air Station | NC | Cherry Point MCAS: federal-facility NPL site; shipped 12,141 acres to check | 2026-12-10 | 2027-01-09 |
| 99 | done 2026-12-09 | VA6210020321 | Fort Eustis (Us Army) | VA | Fort Eustis (VA): check cleanup milestones, any energy or lease projects and 7,940 shipped acres | 2026-12-09 | 2027-03-09 |
| 13 | done 2026-12-09 | TX4890110527 | Pantex Plant (USDOE) | TX | DOE/NNSA site; energy and land-use activity nearby | 2026-12-09 | 2027-01-08 |
| 24 | done 2026-12-08 | AL7210020742 | USArmy/NASA Redstone Arsenal | AL | DoD/NASA federal-facility NPL site; Huntsville energy and data-center activity | 2026-12-08 | 2027-01-07 |
| 22 | done 2026-12-08 | OH6890008976 | Feed Materials Production Center (USDOE) | OH | DOE federal-facility NPL site (Fernald); reuse activity | 2026-12-08 | 2027-01-07 |
| 98 | done 2026-12-07 | NJ3210020704 | Picatinny Arsenal (USARMY) | NJ | Picatinny Arsenal (NJ): active Army installation; check cleanup status, any land release and 6,638 shipped acres | 2026-12-07 | 2027-03-07 |
| 97 | done 2026-12-07 | GA1570024330 | Robins Air Force Base (Landfill #4/Sludge Lagoon) | GA | Robins AFB (GA): AF data-center lease (RFLP) and nuclear-siting candidate; check lease status and 6,621 shipped acres | 2026-12-07 | 2027-03-07 |
| 96 | done 2026-12-06 | MO5210021288 | Weldon Spring Former Army Ordnance Works | MO | Weldon Spring Former Army Ordnance Works (St. Charles County, MO); check shipped 3,839 acres and cleanup or reuse status | 2026-12-06 | 2027-03-06 |
| 95 | done 2026-12-06 | TX7213821831 | Lone Star Army Ammunition Plant | TX | Lone Star Army Ammunition Plant (Texarkana, TX); check shipped 17 acres against the ~15,500-acre installation and current redevelopment of the land | 2026-12-06 | 2027-03-06 |
| 94 | done 2026-12-05 | CA7210020759 | Riverbank Army Ammunition Plant | CA | Riverbank Army Ammunition Plant (Riverbank, CA); check shipped 163 acres against the plant footprint and the industrial reuse of the transferred land | 2026-12-05 | 2027-03-05 |
| 93 | done 2026-12-05 | MOD981126899 | Big River Mine Tailings/St. Joe Minerals Corp. | MO | Big River Mine Tailings (MO): shipped 281,697 acres is 86% of Ste. Genevieve County; EPA extent and current OU status | 2026-12-05 | 2027-03-05 |
| 92 | done 2026-12-04 | NJ7170023744 | Naval Air Engineering Center | NJ | Naval Air Engineering Center (Lakehurst): part of Joint Base McGuire-Dix-Lakehurst, an AF AI data-center lease site; shipped 7,385 acres to check | 2026-12-04 | 2027-03-04 |
| 91 | done 2026-12-04 | WA9571924647 | Fairchild Air Force Base (4 Waste Areas) | WA | Fairchild Air Force Base: active base, PFAS groundwater action; shipped 9,336 acres to check | 2026-12-04 | 2027-03-04 |
| 90 | done 2026-12-03 | CA4570024527 | March Air Force Base | CA | March Air Force Base: former base with March JPA reuse and warehouse development; shipped 8,180 acres to check | 2026-12-03 | 2027-03-03 |
| 89 | done 2026-12-03 | CA6170023208 | El Toro Marine Corps Air Station | CA | El Toro MCAS: Great Park reuse; check remaining Navy parcels, transfers, Five-Year Review | 2026-12-03 | 2027-03-03 |
| 88 | done 2026-12-02 | RI6170022036 | Davisville Naval Construction Battalion Center | RI | Davisville NCBC (RI): closed Seabee base at Quonset Business Park; check reuse, offshore-wind port activity and 1,346 shipped acres | 2026-12-02 | 2027-03-02 |
| 10 | done 2026-12-02 | AK6210022426 | Fort Wainwright | AK | Army Janus microreactor finalist (no vendor yet); shipped 919,896 acres | 2026-12-02 | 2027-03-02 |
| 87 | done 2026-12-01 | MA2170022022 | South Weymouth Naval Air Station | MA | South Weymouth NAS (MA): closed BRAC base redeveloped as Union Point; check transfer status, developer plans and 1,444 shipped acres | 2026-12-01 | 2027-03-01 |
| 86 | done 2026-12-01 | NE2213820234 | Cornhusker Army Ammunition Plant | NE | Cornhusker Army Ammunition Plant (Grand Island, NE); check shipped 7,318 acres, groundwater cleanup and land reuse | 2026-12-01 | 2027-03-01 |
| 17 | done 2026-11-30 | ACRES-240696 | Bessemer Campus Expansion Site | AL | 1.2 mi from Project Marvel (QTS confirmed Jul 2026); rezonings and utility filings likely | 2026-11-30 | 2026-12-30 |
| 16 | done 2026-11-30 | SC1890008989 | Savannah River Site (USDOE) | SC | AI/energy lease selection (Amentum, Jul 2026); no lease signed yet | 2026-11-30 | 2027-02-28 |
| 85 | done 2026-11-26 | AL6210020008 | Alabama Army Ammunition Plant | AL | Alabama Army Ammunition Plant (Childersburg, AL); check shipped 8,912 acres, NPL status and industrial reuse of the transferred land | 2026-11-26 | 2027-02-24 |
| 84 | done 2026-11-26 | MN7213820908 | New Brighton/Arden Hills/Tcaap (USARMY) | MN | Former Twin Cities Army Ammunition Plant (Arden Hills, MN); check shipped 6,915 acres and Rice Creek Commons redevelopment status | 2026-11-26 | 2027-02-24 |
| 83 | done 2026-11-25 | NYD980763841 | Hudson River Pcbs | NY | Hudson River PCBs (NY): 88,234 acres is a river corridor; EPA extent, 2026 five-year review and upper-river dredging decisions | 2026-11-25 | 2027-02-23 |
| 82 | done 2026-11-25 | MOD098633415 | Madison County Mines | MO | Madison County Mines (MO): shipped 327,043 acres exceeds Madison County; EPA extent and current OU status | 2026-11-25 | 2027-02-23 |
| 81 | done 2026-11-24 | TX6213820529 | Longhorn Army Ammunition Plant | TX | Longhorn Army Ammunition Plant: closed plant transferred to Caddo Lake NWR; shipped 8,344 acres to check | 2026-11-24 | 2027-02-22 |
| 80 | done 2026-11-24 | ME9570024522 | Loring Air Force Base | ME | Loring Air Force Base: closed base with Loring Development Authority reuse; shipped 8,596 acres to check | 2026-11-24 | 2027-02-22 |
| 79 | done 2026-11-23 | CA5570024575 | Travis Air Force Base | CA | Travis AFB: active base on NPL; check cleanup milestones, PFAS actions, any energy/land lease | 2026-11-23 | 2027-02-21 |
| 78 | done 2026-11-23 | CA2170023236 | Alameda Naval Air Station | CA | Alameda NAS: Alameda Point reuse; check transferred parcels, development phases, NPL status | 2026-11-23 | 2027-02-21 |
| 76 | done 2026-11-22 | ME8170022018 | Brunswick Naval Air Station | ME | Brunswick Naval Air Station (ME): closed BRAC base under redevelopment (Brunswick Landing); shipped 3,134 acres to check; reuse and PFAS milestones | 2026-11-22 | 2027-02-20 |
| 75 | done 2026-11-21 | HI4170090076 | Pearl Harbor Naval Complex | HI | Pearl Harbor Naval Complex (HI): Oahu Navy NPL site near Schofield; shipped 8,541 acres to check; Red Hill fuel and cleanup milestones | 2026-11-21 | 2027-02-19 |
| 74 | done 2026-11-21 | SCD003354412 | Sangamo Weston, Inc./Twelve-Mile Creek/Lake Hartwell Pcb Contamination | SC | Shipped acreage flagged as a boundary artifact; check EPA-stated extent and 2026 cleanup or reuse milestones | 2026-11-21 | 2027-02-19 |
| 73 | done 2026-11-20 | MON000705842 | Washington County Lead District - Furnace Creek | MO | Washington County Lead District - Furnace Creek (MO): shipped 341,887 acres is a district outline; EPA extent and 2026 yard-cleanup milestones | 2026-11-20 | 2027-02-18 |
| 72 | done 2026-11-20 | MA7210025154 | Fort Devens | MA | Fort Devens: federal NPL under MassDevelopment reuse; shipped 9,264 acres and current projects to check | 2026-11-20 | 2027-02-18 |
| 71 | done 2026-11-19 | IL7213820460 | Joliet Army Ammunition Plant (Manufacturing Area) | IL | Joliet AAP manufacturing area: federal NPL with industrial reuse; shipped 8,945 acres and redevelopment status to check | 2026-11-19 | 2027-02-17 |
| 70 | done 2026-11-19 | ID3572124557 | Mountain Home Air Force Base | ID | Mountain Home Air Force Base: federal-facility NPL site; shipped 10,834 acres to check; 2026-11-17: EPA profile, base press releases and AF PFAS snapshot unreadable (403/scans); window not fully searched | 2026-11-19 | 2027-02-17 |
| 32 | done 2026-11-18 | CA2890090002 | Lawrence Livermore Natl Lab (Site 300) (USDOE) | CA | DOE federal-facility NPL site; 6,810 acres to check against DOE. EPA says 11 sq mi (about 7,040 ac) vs shipped 6,809.7 | 2026-11-18 | 2027-02-16 |
| 69 | done 2026-11-17 | NY0213820830 | Seneca Army Depot | NY | Seneca Army Depot: closed depot with county IDA reuse; shipped 9,783 acres to check | 2026-11-17 | 2027-02-15 |
| 68 | done 2026-11-16 | CA7170024528 | Concord Naval Weapons Station | CA | Concord Naval Weapons Station: closed base with City of Concord reuse plan; shipped 10,932 acres to check (EPA/city sources, not Navy) | 2026-11-16 | 2027-02-14 |
| 66 | done 2026-11-15 | MD2210020036 | Aberdeen Proving Ground (Edgewood Area) | MD | Aberdeen Proving Ground (Edgewood Area): shipped 11,247 acres to check; any 2026 cleanup or reuse milestone | 2026-11-15 | 2027-02-13 |
| 30 | done 2026-11-15 | NY7890008975 | Brookhaven National Laboratory (USDOE) | NY | DOE federal-facility NPL site; Long Island energy and land-use activity | 2026-11-15 | 2027-02-13 |
| 65 | done 2026-11-14 | HI7210090026 | Schofield Barracks (USARMY) | HI | Schofield Barracks (HI): federal-facility NPL site; shipped 11,814 acres to check | 2026-11-14 | 2027-02-12 |
| 59 | done 2026-11-10 | WA4890090075 | Hanford 1100-Area (USDOE) | WA | Hanford 1100-Area (DOE): shipped 0.1 acres looks like a point artifact; Hanford tab dossier unit | 2026-11-10 | 2027-02-08 |
| 58 | done 2026-11-09 | WA2890090077 | Hanford 300-Area (USDOE) | WA | Hanford 300-Area (DOE): shipped 53.6 acres to check; Hanford tab dossier unit | 2026-11-09 | 2027-02-07 |
| 35 | done 2026-11-07 | NC6170022580 | Camp Lejeune Military Res. (USNAVY) | NC | DoD federal-facility NPL site; 2026-10-18 attempt: EPA profile says 156,000-ac base (unverifiable vs shipped); April 2026 RAB minutes, FY2026 SMP and UXO-28 ROD (2026-09-09) were 403/timeout, so no development could be cited. Retry with a browser/other fetch path; Camp Lejeune Justice Act litigation; 2026-11-01: 2026-11-01: not attempted, Navy sources still 403 on 3 attempts; try a different fetch path or skip; 2026-11-03: 2026-11-03: not attempted (Navy 403 x3); skipped for Andersen; 2026-11-04: 2026-11-04: Navy 403 x4 over four runs; skipped again. Try non-Navy sources (EPA, ATSDR, local news) or deprioritize; 2026-11-05: 2026-11-05: Navy 403 x4 over five runs; skipped for Joliet/Elmendorf. Try non-Navy sources (EPA, ATSDR, local news) or deprioritize; 2026-11-06: 2026-11-06: Navy 403 x4 over six runs; skipped for Hanford 200/Fort Meade. Try non-Navy sources or deprioritize; 2026-11-06: 2026-11-06: Navy 403 x4 over six runs; skipped for Hanford 200/Fort Meade. Try non-Navy sources or deprioritize | 2026-11-07 | 2027-02-05 |
| 34 | done 2026-11-07 | CA2170023533 | Camp Pendleton Marine Corps Base | CA | DoD federal-facility NPL site; 2026-10-18 attempt: EPA profile says 125,000 ac (unverifiable vs shipped); Navy 5th five-year review notice (2025-10-28) PDF and Navy pages returned 403, so no development could be cited. Retry with a browser/other fetch path; 2026-10-30: 2026-10-30: Navy/base pages 403, FYR PDFs too large to read; EPA Cumulis says 125,000 ac vs shipped 121,626 (boundary unstated); no development citable; 2026-11-01: 2026-11-01: not attempted, Navy sources still 403 on 3 attempts; try a different fetch path or skip; 2026-11-03: 2026-11-03: not attempted (Navy 403 x3); skipped for Andersen; 2026-11-04: 2026-11-04: Navy 403 x4 over four runs; skipped again. Try non-Navy sources (EPA, local news) or deprioritize; 2026-11-05: 2026-11-05: Navy 403 x4 over five runs; skipped for Joliet/Elmendorf. Try non-Navy sources (EPA, local news) or deprioritize; 2026-11-06: 2026-11-06: Navy 403 x4 over six runs; skipped for Hanford 200/Fort Meade. Try non-Navy sources or deprioritize; 2026-11-06: 2026-11-06: Navy 403 x4 over six runs; skipped for Hanford 200/Fort Meade. Try non-Navy sources or deprioritize | 2026-11-07 | 2027-02-05 |
| 60 | done 2026-11-06 | MD9210020567 | Fort George G. Meade | MD | Fort George G. Meade: federal-facility NPL site; shipped 13,569 acres to check | 2026-11-06 | 2027-02-04 |
| 57 | done 2026-11-06 | WA1890090078 | Hanford 200-Area (USDOE) | WA | Hanford 200-Area (DOE): shipped 79.8 acres looks far too small for the Central Plateau; Hanford tab covers it | 2026-11-06 | 2027-02-04 |
| 56 | done 2026-11-05 | AK8570028649 | Elmendorf Air Force Base | AK | Elmendorf Air Force Base: shipped 13,318 acres; JBER Air Force lease offer | 2026-11-05 | 2027-02-03 |
| 55 | done 2026-11-05 | IL0210090049 | Joliet Army Ammunition Plant (Load-Assembly-Packing Area) | IL | Joliet Army Ammunition Plant (LAP Area): Midway reuse area; shipped 14,452 acres to check | 2026-11-05 | 2027-02-03 |
| 63 | done 2026-11-04 | GUD980637649 | Ordot Landfill | GU | Ordot Landfill (GU): the other Guam NPL site; any 2026 closure, consent-decree or reuse milestone; check shipped acreage | 2026-11-04 | 2027-02-02 |
| 54 | done 2026-11-04 | AL3210020027 | Anniston Army Depot (Southeast Industrial Area) | AL | Anniston Army Depot (Southeast Industrial Area): shipped 14,718 acres to check | 2026-11-04 | 2027-02-02 |
| 51 | done 2026-11-03 | GU6571999519 | Andersen Air Force Base | GU | Andersen Air Force Base (GU): federal-facility NPL site; shipped 17,610 acres to check | 2026-11-03 | 2027-02-01 |
| 9 | done 2026-11-02 | MID980994354 | Tittabawassee River, Saginaw River & Bay | MI | Shipped 726,763 acres looks like a boundary artifact | 2026-11-02 | 2027-01-31 |
| 53 | done 2026-11-01 | IL3210020803 | Savanna Army Depot Activity | IL | Savanna Army Depot Activity: closed depot with reuse; shipped 14,843 acres to check | 2026-11-01 | 2027-01-30 |
| 52 | done 2026-11-01 | LA0213820533 | Louisiana Army Ammunition Plant | LA | Louisiana Army Ammunition Plant: federal-facility NPL site; shipped 14,967 acres to check | 2026-11-01 | 2027-01-30 |
| 50 | done 2026-10-31 | CO5210020769 | Rocky Mountain Arsenal (USARMY) | CO | Rocky Mountain Arsenal: NPL deletions and wildlife refuge; shipped 16,910 acres | 2026-10-31 | 2027-01-29 |
| 48 | done 2026-10-31 | IA7213820445 | Iowa Army Ammunition Plant | IA | Army ammunition plant on the NPL; shipped 19,690 acres to check | 2026-10-31 | 2027-01-29 |
| 4 | done 2026-10-30 | ACRES-157082 | Colstrip City Shop | MT | 0.7 mi from Colstrip; NorthWestern data-center agreements (Sabey/Atlas deals are Butte-area, not Colstrip) | 2026-10-30 | 2027-01-28 |
| 46 | done 2026-10-29 | CA8170024261 | Barstow Marine Corps Logistics Base | CA | DoD federal-facility NPL site (Barstow MCLB); shipped 25,106 acres to check | 2026-10-29 | 2027-01-27 |
| 15 | done 2026-10-28 | KY8890008982 | Paducah Gaseous Diffusion Plant (USDOE) | KY | DOE picked it for an AI computing campus (Jul 2026); Kentucky PSC approval pending | 2026-10-28 | 2027-01-26 |
| 44 | done 2026-10-21 | TN0210020582 | Milan Army Ammunition Plant | TN | DoD federal-facility NPL site; shipped 24,823 acres to check | 2026-10-21 | 2027-01-19 |
| 47 | done 2026-10-20 | IL8143609487 | Sangamo Electric Dump/Crab Orchard National Wildlife Refuge (USDOI) | IL | Federal-facility NPL site on a national wildlife refuge; shipped 23,154 acres to check | 2026-10-20 | 2027-01-18 |
| 49 | done 2026-10-20 | FL5170022474 | Usn Air Station Cecil Field | FL | Former Navy air station (BRAC) now Cecil Commerce Center; redevelopment activity | 2026-10-20 | 2027-01-18 |
| 36 | done 2026-10-20 | KS6214020756 | Fort Riley | KS | DoD federal-facility NPL site; shipped 98,564 acres to check | 2026-10-19 | 2027-01-17 |
| 37 | done 2026-10-20 | AK4170024323 | Adak Naval Air Station | AK | DoD federal-facility NPL site; shipped 81,250 acres to check | 2026-10-19 | 2027-01-17 |
| 45 | done 2026-10-19 | MA2570024487 | Otis Air National Guard Base/Camp Edwards | MA | DoD federal-facility NPL site; shipped 20,553 acres to check | 2026-10-19 | 2027-01-17 |
| 42 | done 2026-10-19 | UT3213820894 | Tooele Army Depot (North Area) | UT | DoD federal-facility NPL site; shipped 23,334 acres to check; 2026-10-19: 2026-10-19 pass: EPA Cumulis gives 23,732 ac (shipped 23,333.6); June 2026 Army enhanced-use-lease awards (boron, rare earths) and the Dec 2025 MIDA project area were only on unreadable pages (army.mil DNS error, paywalls), so no development could be cited | 2026-10-19 | 2027-01-17 |
| 39 | done 2026-10-19 | VA1170024722 | Marine Corps Combat Development Command | VA | DoD federal-facility NPL site (Quantico); shipped 58,880 acres to check | 2026-10-19 | 2027-01-17 |
| 38 | done 2026-10-19 | AK6214522157 | Fort Richardson (USARMY) | AK | DoD federal-facility NPL site; shipped 59,737 acres to check | 2026-10-19 | 2027-01-17 |
| 43 | done 2026-10-19 | MD3210021355 | Aberdeen Proving Ground (Michaelsville Landfill) | MD | DoD federal-facility NPL site; shipped 27,511 acres to check | 2026-10-19 | 2027-01-17 |
| 40 | done 2026-10-19 | FL1570024124 | Tyndall Air Force Base | FL | DoD federal-facility NPL site; shipped 27,841 acres to check; post-hurricane rebuild activity | 2026-10-19 | 2027-01-17 |
| 33 | done 2026-10-19 | MTD093291656 | Anaconda Co. Smelter | MT | Shipped 133,931 acres matches EPA 'more than 200 square miles'; EPA reuse page says contamination covers 300+ sq mi, so the NPL boundary question stays open | 2026-10-19 | 2027-01-17 |
| 31 | done 2026-10-18 | OH6890008984 | Mound Plant (USDOE) | OH | DOE site transferred to Miamisburg reuse; industrial park activity | 2026-10-18 | 2027-01-16 |
| 28 | done 2026-10-15 | COD980717557 | Central City, Clear Creek | CO | Shipped 252,409 acres looks like a boundary artifact. 2026-10-13 pass: acreage matches EPA 400 sq mi watershed; EPA profile notes an Oct 2025 updated lead directive (day not given, so it predates the 2025-10-13 window start and the add was rejected); CDPHE and Gilpin pages returned 403. Retry with window start 2025-10-01 or a dated source | 2026-10-15 | 2027-01-13 |
| 29 | done 2026-10-15 | ORD071803985 | Harbor Oil Inc. | OR | Deleted NPL oil recycler in Portland shipping 156,219 acres looks like a boundary artifact | 2026-10-16 | 2027-01-14 |
| 26 | done 2026-10-12 | OR6213820917 | Umatilla Army Depot (Lagoons) | OR | 2026-10-11 pass: EPA cumulis record says ~20,000 ac (shipped 33,130.2) and sixth five-year review still being finalized; CTUIR Aug 2026 recap (CDA ~4,019-ac sale) was an unreadable PDF; no dated development opened, not merged. Earlier: closed depot near the Umatilla/Hermiston data-center cluster. 2026-10-10 draft (not merged, no citation check): CERCLIS says ~20,000 ac vs shipped 33,130.2; Sabey Umatilla groundbreaking 2026-07-20 not tied to depot land | 2026-10-14 | 2027-01-12 |
| 20 | done 2026-10-09 | MON000705443 | Southwest Jefferson County Mining | MO | Shipped 423,155 acres looks like a boundary artifact | 2026-10-09 | 2027-01-07 |
| 21 | done 2026-10-09 | CO7890010526 | Rocky Flats Plant (USDOE) | CO | DOE federal-facility NPL site; wildlife refuge and nearby land-use activity | 2026-10-09 | 2027-01-07 |
| 23 | done 2026-10-09 | CA1570024504 | Edwards Air Force Base | CA | Air Force AI data-center lease base (AFCEC-26-R-0002); Nuclear Siting tab row; shipped 305,104 acres | 2026-10-09 | 2027-01-07 |
| 14 | done 2026-10-09 | NVD980813646 | Carson River Mercury Site | NV | Shipped 411,014 acres looks like a boundary artifact | 2026-10-09 | 2027-01-07 |
| 12 | done 2026-10-09 | FUDS-C03VA1071 | Ordnance General Supply | VA | 1.4 mi from the QTS Richmond campus | 2026-10-09 | 2027-01-07 |
| 8 | done 2026-10-09 | ACRES-111146 | G & R Auto Sales | NC | 0.2 mi from Meta's Forest City campus | 2026-10-09 | 2027-01-07 |
| 19 | done 2026-10-08 | NDD980716963 | Arsenic Trioxide Site | ND | Shipped 597,025 acres looks like a boundary artifact | 2026-10-08 | 2027-01-06 |
| 11 | done 2026-10-04 | ACRES-137763 | Universal Transmission | PA | 1.4 mi from NorthPoint Keystone Trade Center campus | 2026-10-04 | 2027-01-02 |
| 7 | done 2026-10-02 | ACRES-118982 | Watercrest/Cheswick Business Park | PA | 0.7 mi from Cheswick Generating Station | 2026-10-02 | 2026-12-31 |
| 5 | done 2026-10-01 | WI0001954841 | Fox River NRDA/PCB Releases | WI | Shipped 1,129,744 acres looks like a boundary artifact | 2026-10-01 | 2026-12-30 |
| 6 | done 2026-10-01 | WA3890090076 | Hanford 100-Area (USDOE) | WA | Hanford reuse projects (Cereza solar sale, Cascade Xe-100) | 2026-10-01 | 2026-12-30 |
| 3 | done 2026-09-30 | ACRES-140164 | Springdale Boat Ramp and Parking Lot | PA | 0.2 mi from the Cheswick data-center site | 2026-09-30 | 2026-12-29 |
| 1 | done 2026-09-29 | ID4890008952 | Idaho National Engineering Laboratory (USDOE) | ID | AI-infrastructure land offer and DOME reactor tests; shipped 1.08M acres needs a check | 2026-09-29 | 2026-12-28 |
| 2 | done 2026-09-29 | TN1890090003 | Oak Ridge Reservation (USDOE) | TN | Reindustrialization and AI/nuclear projects nearby (Clinch River permit pending) | 2026-09-29 | 2026-12-28 |

### Run log
- 2026-09-25 · pilot run in session · Tar Creek (OKD980629844) · 3 developments · 2 field differences (acreage, coordinates) · not pushed: no GitHub credentials on this machine
- 2026-09-25 · daily routine · Paducah (KY8890008982), Savannah River (SC1890008989), Bessemer Campus Expansion (ACRES-240696) · 6 developments · 1 field difference (SRS acreage 234,032 shipped vs DOE ~198,000) · pushed after auth was fixed; PR #37
- 2026-09-29 · daily routine · INL (ID4890008952), Oak Ridge Reservation (TN1890090003) · 4 developments (INL and Oak Ridge AI data-center lease solicitations, INL fifth five-year review letter, NRC staff recommendation for the Clinch River permit; permit issuance not confirmed in a primary source) · 2 field differences (INL acreage 1.08M vs ~570,000; Oak Ridge 37,430 vs ~35,000) · pushed; PR #39
- 2026-09-30 · daily routine · Springdale Boat Ramp (ACRES-140164), Colstrip City Shop (ACRES-157082) · 4 developments (Cheswick parcel sale 2025-11-19 and Springdale conditional-use approval 2025-12-16; NorthWestern took 592 MW more of Colstrip 2026-01-01 and reported ~150 MW→1,500 MW data-center agreements 2026-07-29) · 0 field differences; ACRES profiles now redirect to EPA sign-in, so cleanup status, acreage and owner are unverifiable for ACRES sites; nearby-plant MW figures unconfirmed · pushed; PR #39
- 2026-10-01 · daily routine · Fox River (WI0001954841), Hanford 100-Area (WA3890090076) · 1 development (Cereza solar transfer Hecate→Savion, 2026-02) · 1 field difference (Hanford 100-Area 154.3 ac shipped vs EPA 154 sq mi, likely units); Fox River acreage unverifiable (EPA/DNR give 39 river miles + Green Bay, no acreage) and NPL status unconfirmed; Cascade Xe-100 NRC status unconfirmed (nrc.gov 403) · subagent ran ~22 min, over the 20-minute cap
- 2026-10-02 · daily routine · Watercrest/Cheswick Business Park (ACRES-118982), G & R Auto Sales (ACRES-111146) · 2 developments (both about the nearby Cheswick Generating Station site: sale 2025-11-19, Springdale approval 2025-12-16; distance to the Blockdale St parcel not established) · 0 field differences; location, status and owner unverifiable (ACRES sign-in wall); Forest City Meta link not searched; some citations from search results only (DCD 403, WESA unopened) · pushed: see report
- 2026-10-03 · daily routine · Tittabawassee (MID980994354), Fort Wainwright (AK6210022426) · 5 developments (3 EPA Tittabawassee community documents; Army Janus: Wainwright named candidate 2025-11, five vendors assigned to other bases 2026-08) · 1 field difference (Wainwright acreage 919,896 shipped vs ~900,000 EPA); Tittabawassee acreage and NPL status unverifiable, 2 EPA PDFs unreadable · push status in report
- 2026-10-04 · daily routine · Universal Transmission (ACRES-137763), Ordnance General Supply (FUDS-C03VA1071) · 0 developments · 0 field differences; ACRES profile behind EPA sign-in and USACE FUDS portal did not resolve, so location/status/owner unverifiable; no link found between the FUDS site and the QTS Richmond campus; Army Corps/FERC/state permit searches shallow · push status in report
- 2026-10-08 · daily routine · Pantex (TX4890110527), Carson River Mercury (NVD980813646), Arsenic Trioxide (NDD980716963) · 1 development (DOE Office of Enforcement notice to the Pantex operator, 2026-07-29; security, not cleanup) · 2 field differences (Pantex 9,031 ac shipped vs EPA ~16,000 incl. leased buffer; Carson River 411,014 ac shipped vs EPA ~330 sq mi ≈ 211,000) · Arsenic Trioxide 597,025 ac CONFIRMED (EPA: ~940 sq mi, 26 townships), so not every county-sized figure is an artifact; Pantex NPL listing date and the two corridor-site locations unverifiable · push status in report
- 2026-10-09 · closeout session (Haiku vs Sonnet trial) · corrected 4 dossiers after a two-model citation check: Ordnance General Supply (USACE record gives 1,740 acres and eligibility; the "portal did not resolve" note was wrong), G & R Auto Sales (Meta-campus link searched, none found; owner left unverified), Pantex (summary rebuilt from opened pages; NPL listing 1994 confirmed via OSTI; operator PanTeXas Deterrence), Carson River (dropped a stale 2025 snapshot citation and an NDEP-oversight claim that referred to another site). New: Fernald (OH6890008976), Edwards AFB (CA1570024504), Redstone Arsenal (AL7210020742); each checked by the other model before merge. Fort Ord back to retry. Cadence and window dates now set by `site_research.py`, which fixed 5 dossiers.
- 2026-10-10 · daily routine · Fort Ord (CA7210020676), Umatilla (OR6213820917) · researcher ran ~20 min, leaving no time for the independent citation check, so neither dossier was merged; both rows set to retry with the draft findings noted · no PR was open; branch brought to main · pushed
- 2026-10-11 · daily routine · Fort Ord, Umatilla · researched, citation-checked (3 corrections: removed unsupported "NPL"/"federal" wording and an unverifiable factsheet claim) · 0 dated developments could be opened, so add rejected both and neither was merged; both stay retry with findings noted · PR #41 open, 1 day old, CI green, no review comments
- 2026-10-13 · daily routine · Newton County Mine Tailings (MOD981507585), Central City/Clear Creek (COD980717557) · 1 development merged (Newton: EPA Region 7 comment period on a historic-resources agreement with Missouri SHPO, 2026-09-22 to 10-22) · 1 field note (Newton 402,089 ac matches EPA ">600 sq mi"; Central City 252,409 ac matches "400 sq mi watershed", so neither is an artifact) · citation check: 1 unsupported claim removed ("excavated"), 2 missed developments found on already-cited EPA pages and verified by me · Central City not merged (month-only date predates window) · PR #41 open, 3 days old, no review comments
- 2026-10-14 · daily routine · review fixes only (no new sites; CI wait fills the budget) · Fort Ord: recorded EPA's 2021-05-14 partial deletion (11,934 ac), NPL status now 'differs'; Umatilla: survey dated to fieldwork week of 2025-11-17 · 2 PR #41 review comments fixed

- 2026-10-15 · daily routine · Central City/Clear Creek (COD980717557), Harbor Oil (ORD071803985) · 1 development (EPA updated lead directive, 2025-10, month-only; window start set to 2025-10-01 as the row allowed, the search itself was not date-limited) · 2 field differences (Harbor Oil 156,218.8 ac shipped vs EPA 4.2 ac; Central City county list Gilpin+Clear Creek vs Clear Creek only) · citation check: all claims supported, 0 corrections · Harbor Oil: no developments, no_new_developments · no PR was open (#41 merged); branch brought to main
- 2026-10-16 · daily routine · Brookhaven (NY7890008975), Mound Plant (OH6890008984) · 2 developments (EPA protectiveness letter on BNL's fifth five-year review, 2026-08-07, body unreadable; EPA Region 5 sixth-review announcement naming Mound, 2026-03) · 2 field differences (BNL 5,266.3 ac shipped vs EPA 5,265; Mound 294.9 shipped vs WVXU 306-acre business park) · citation check: 0 contradicted, 1 acreage note corrected · review fix: removed Harbor Oil's 2026 no-cleanup lead (article was 2012) · PR #42 open, 1 day old
- 2026-10-18 · daily routine · Camp Pendleton (CA2170023533), Camp Lejeune (NC6170022580) · 0 dossiers merged: both returned `retry` (primary Navy/USMC documents blocked, so no development could be cited and no_new_developments could not honestly be set) · 0 field differences (both acreage checks unverifiable: EPA gives 125,000 / 156,000-ac base figures) · citation check: no errors, one wording softened ('is a Superfund site' dropped) · 2 PR #42 review comments fixed (Site 300 acreage now confirmed at whole-square-mile rounding; Mound acreage now unverifiable, not like-for-like) · PR #42 close-out due
- 2026-10-19 · in session 2026-10-19 · Tyndall AFB (FL1570024124), Aberdeen PG Michaelsville (MD3210021355) merged; Tooele (UT3213820894), Eielson (AK1570028646) to retry · 2 developments (Tyndall rebuild report 2026-06-02; Army power-generation EUL solicitation incl. APG 2026-07-15) · 4 acreage differences (Tyndall 29,000 vs 27,841; APG 17,000 vs 27,511; Tooele 23,732 vs 23,334; Eielson 19,780 vs 24,760) · Sonnet citation check: 3 corrections (Tyndall NPL status unverifiable, DVIDS dated as posting; APG lease wording) · merged with the clarity-and-methods-pass PR
- 2026-10-19 · Fort Richardson, Quantico, Eielson, Tooele North Area, Milan AAP, Otis/Camp Edwards (parallel batch) · 8 developments (Eielson microreactor site comment, MIDA Tooele designation, Milan 292-acre transfer, 4 Otis groundwater certificates) · 6 acreage/county differences · 17 checker corrections (two items removed as not tied to the NPL site) · PR #44 conflict with main resolved by dossier union
- 2026-10-20 · FL5170022474 Cecil Field, IL8143609487 Sangamo/Crab Orchard · 1 development (EPA 2026 five-year review notice, Sangamo) · 1 acreage difference (Sangamo 2.5-ac site vs shipped 23,154) · 1 checker correction (invalid 1987 listing claim) · 2 review comments fixed (Adak funding item and Fort Riley item removed) plus 2 prose fixes · PR #44 open
- 2026-10-21 · no new sites (both queue heads CA2170023533, NC6170022580 are retry rows blocked by 403s on Navy sources; not re-attempted) · 0 developments · 0 field differences · 1 correction (Milan acreage now unverifiable) · 2 PR #44 comments fixed (Milan finding; routine doc restored to main's two-subagent topology) · PR #44 open
- 2026-10-28 · Bessemer Campus Expansion (ACRES-240696), Paducah (KY8890008982) · 1 development (Project Marvel permits 2026-10-22) · 1 field difference (Bessemer suit dismissed with prejudice 2026-06-22, no Aug 7 hearing) · 5 citation corrections · 1 comment fixed (merge overlap guard) · PR #44
- 2026-10-29 · SC1890008989, CA8170024261 · 0 developments (SRS lease still unsigned per NNSA; Barstow none found) · 2 field differences (SRS 198,046 vs 234,032 ac; Barstow EPA 5,687 vs 25,106 ac) · 7 checker corrections applied · 0 comments · PR #44 open
- 2026-10-30 · Colstrip City Shop, Camp Pendleton (retry) · 0 developments in window · 0 field differences (Pendleton 125,000 vs 121,626 ac unlike boundary, unverifiable) · 0 corrections · 0 comments · PR #44 open
- 2026-10-31 · Iowa AAP, Rocky Mountain Arsenal · 5 developments (IA), 0 (CO) · 2 field differences (IA location vs DNR, CO acreage vs Army 16,111.63) · 5 citation corrections · 0 comments · PR #44 open; Pendleton/Lejeune skipped (403 retries)
- 2026-11-01 · Louisiana AAP, Savanna Army Depot · 1 development (EPA 7th FYR independent finding 2026-07-15) · 3 field differences (both acreages, Savanna county) · 1 wording softened · 0 comments · PR #44 open
- 2026-11-01 · Louisiana AAP, Savanna Army Depot · 1 development (EPA 7th FYR independent finding 2026-07-15) · 3 field differences (both acreages, Savanna county) · 1 wording softened · 0 comments · PR #44 open
- 2026-11-02 · AK6210022426, MID980994354 · 0 developments (both no_new_developments) · 2 field differences (Wainwright acreage ~900,000 vs 919,896; Tittabawassee NPL status unverifiable) · 1 correction (NPL finding differs to unverifiable) · 0 comments · no PR yet
- 2026-11-03 · Andersen AFB (GU6571999519) · 3 developments (dieldrin investigation letter, Feb 22 plan deadline, Y-15 advisory lift) · 1 acreage difference (EPA 20,000 vs shipped 17,609.5, boundary unstated) · 3 wording corrections from checker · 0 comments · PR #48 open
- 2026-11-04 · AL3210020027 Anniston, GUD980637649 Ordot · 1 development (Ordot mediation ended without settlement, 2026-03) · 2 field differences (Anniston 14,718 ac vs depot 15,319; Ordot 48.1 vs EPA 23 ac) · 3 wording corrections · 0 review comments · PR #48 open
- 2026-11-05 · 2026-11-05 · Joliet AAP LAP, Elmendorf AFB · 2 developments (AFCEC-26-R-0006 JBER lease request; ADN power report) · 0 field differences, acreage/NPL unverifiable · 4 corrections (Joliet 1993 claim removed, AK federal-facility softened, AK item date to 2026-04) · 0 comments · PR #48 open
- 2026-11-06 · Hanford 200-Area (WA1890090078), Fort Meade (MD9210020567) · 1 development (DOE 200 West tank-farm infrastructure, 2026-04-28) · 1 field difference (Hanford 200 79.8 ac shipped vs EPA 79 sq mi, likely units; backlog item 24) · Fort Meade acreage unverifiable (EPA gives installation acreage, not NPL boundary) · corrections: site-wide FY2026 budget item dropped, Meade acreage differs→unverifiable, unverified CERCLA clause trimmed · 0 comments · no open PR
- 2026-11-07 · Camp Pendleton (CA2170023533), Camp Lejeune (NC6170022580), after seven retry runs, using EPA Cumulis and local news instead of blocked Navy pages · 2 developments (Lejeune: DOJ $175M CLJA settlements 2026-03; UXO-28/29 public meeting 2026-01) · 0 field differences · 3 citation-check corrections (Pendleton federal_facility now unverifiable; Lejeune settlement wording; meeting attribution) · 0 comments · PR #52 open, 1 day
- 2026-11-08 · Redstone Arsenal (AL7210020742), Fernald (OH6890008976) re-review · 1 development (AFCEC advance notice, ~$4B Space Command facility, 2026-10-13) · 0 field differences · 0 citation corrections · 0 comments · PR #52 open 2 days
- 2026-11-09 · Pantex (TX4890110527), Hanford 300-Area (WA2890090077) · 2 developments (Pantex Analytical Gas Laboratory halfway, 2026-11; 300-FF-2 ROD amendment finalized 2026-06-17) · 2 field differences (Pantex 9,031 ac vs EPA ~16,000; Hanford 300 53.6 ac vs EPA '53-square-mile' profile wording) · 4 citation-check corrections (300-Area no_new_developments reversed; acreage note de-speculated; Pantex NPL current status → unverifiable; item date → month) · 0 comments · PR #52
- 2026-11-10 · Hanford 1100-Area, Cherry Point MCAS · 1 development (PRE PFAS report 2026-09) · 2 acreage differences (Hanford 0.1 ac vs 768 ac sale report/EPA 120 sq mi; Cherry Point 12,141 vs EPA 13,164 ac) · 3 checker corrections · 0 comments · PR #52 (4 days)
- 2026-11-11 · Oronogo-Duenweg (MO) done, Vieques AFWTA retry · 2 developments (Sixth FYR announced 2026-10-05; residential yard removal from 2026-07-27) · 0 field differences (Newton Co. part noted; acreage unstated by EPA) · 3 checker fixes (FYR wording, unreadable PDF item removed, unsourced open question removed) · 0 comments · new PR
- 2026-11-12 · Newton County Mine Tailings (MOD981507585) re-review, Atlantic Fleet Weapons Training Area (PRN000204694) retry · 0 developments (Newton: none since 2026-10-13; Section 106 MOA outcome open) · field notes: Newton county omits Lawrence County; Vieques EPA 23,000-acre installation figure not comparable to boundary · citation check: Vieques acreage 'differs' downgraded, Vieques not merged (no readable 2026 source), MOA notice URL added · 0 comments · PR #53 open, 1 day
- 2026-11-13 · 2026-11-13 · Fort Ord (CA7210020676) re-review, Atlantic Fleet Weapons Training Area (PRN000204694) retry · 1 development (Fort Ord: Oct 2026 Barloy Canyon Road work access for Unit 17 munitions cleanup) · field notes: Fort Ord acreage 27,744.5 vs EPA 27,827; Cumulis still shows the 2021 partial deletion as proposed · citation check: 4 corrections (detonation-log claim removed, status 'in progress'→'announced', Fort Ord NPL differs→confirmed, Vieques NPL unverifiable→confirmed 2005) · Vieques not merged (open question) · 0 comments · PR #53 open, 2 days
- 2026-11-14 · Atlantic Fleet Weapons Training Area (PRN000204694) retry, Schofield Barracks (HI7210090026) · 6 developments (Vieques: Jun 2026 UXO 6/11 proposed plan, Jul/Aug 2026 UXO 2/4/7/8 feasibility studies, Oct 2026 SIA after-action report; Schofield: May 2026 deep-wells EA/FONSI, Jul 2026 water-plant failures) · field notes: Schofield acreage 11,814 vs EPA 17,725 · citation check: Vieques NPL unverifiable→confirmed 2005, Schofield water-outage overstatement corrected, HNN date fixed, EA source relabeled · navfac.navy.mil read via the browser pane (403 to fetch) · 0 comments · PR #53 open, 3 days
- 2026-11-15 · Brookhaven (NY7890008975), Aberdeen Edgewood (MD2210020036) · 0 developments · 2 field differences (BNL 5,266.3 ac shipped vs EPA 5,265; Edgewood 11,246.5 shipped vs EPA 13,000 incl. Gunpowder Neck, Pooles/Carroll Islands, Graces Quarters) · citation check: 2 contradicted claims corrected (Edgewood acreage note and open question) · 0 review comments · PR #53 open, 4 days old
- 2026-11-16 · Cherokee County KS, Concord NWS CA · 3 developments (EPA Willow Creek post-ROD change Oct 2026; Galena landfill class action Jun 2026; Concord Navy term sheet May 2026) · 2 acreage differences (EPA 115 sq mi vs 99,524 ac; EPA 12,800 ac vs 10,932 ac) · 4 checker corrections · 0 comments · PR new
- 2026-11-17 · Seneca Army Depot (done), Mountain Home AFB (retry) · 2 developments (ROD 2026-07-08, notice 2026-08-12) · 1 field difference (EPA 10,587 ac vs 9,783.2 shipped) · 0 corrections · 0 comments · PR #54 open 1 day
- 2026-11-18 · Eielson AFB (AK1570028646), LLNL Site 300 (CA2890090002) re-reviews · 0 developments in window · 1 field difference carried (Eielson 19,780 vs 24,760 ac) · citation check: 1 correction (Eielson federal-facility note downgraded to unverifiable) · review comments: none · PR #54 open, 2 days old
- 2026-11-19 · Mountain Home AFB, Joliet AAP (MA) · 0 developments · 0 field differences after boundary-layer check (both shown acreages match EPA's mapped boundary; text sizes smaller, open questions logged) · 3 checker-driven edits (dropped Army 'published' date, added boundary-layer + Region 5 notes, NPL listing year) · 0 comments · PR #54 3 days
- 2026-11-20 · Fort Devens, Furnace Creek · 2 developments (Devens housing sales/loan) · 0 field differences (boundary-layer acreage confirmed for both; Devens location reclassified confirmed) · 3 citation corrections (announcement dates labelled, unsupported 'differs' fixed, excavation claim confirmed on profile) · 0 comments · no open PR
- 2026-11-21 · Sangamo Weston/Lake Hartwell, Pearl Harbor Naval Complex · 0 developments · 2 acreage differences (Sangamo boundary artifact 99,147 ac; Pearl Harbor 8,541 vs EPA 12,600 ac) · 0 citation-check corrections (Sangamo partial deletions added) · 0 comments · PR #55 open 1 day
- 2026-11-22 · Brunswick NAS, Hunters Point · 9 developments · 1 acreage difference (Hunters Point boundary layer has no area) · 2 citation corrections · 0 comments · PR #55 2 days old
- 2026-11-23 · Alameda NAS, Travis AFB · 3 developments · acreage differs on both (EPA 2,806/6,368 ac), Travis city · checker: 1 unsupported title fixed, county/NPL upgraded from proposed plan · 0 comments · PR #55 open 3 days
- 2026-11-24 · Loring AFB, Longhorn AAP · 2 developments (Loring data center, LD 307 veto) · acreage: Longhorn EPA page 8,416 vs boundary layer 8,343.7; Loring confirmed (~9,000) · 3 citation corrections · 0 comments · PR new
- 2026-11-25 · Madison County Mines, Hudson River PCBs · 1 development (NY DOH fish advice, Apr 2026) · acreage explained by EPA boundary layer for both · 4 checker corrections (Hudson settlement party, sampling, date, PCBs) · Longhorn comment not changed (DENIX shows dossier figures) · PR #56 open 1 day
- 2026-11-26 · TCAAP (MN), Alabama AAP (AL) · 3 developments (Childersburg data-center zoning Ordinance #1156, 486-acre land agreement in principle, resident remarks) · AL acreage: EPA profile 5,170 ac vs boundary layer 8,912 ac; MN boundary 6,915 ac includes off-site areas vs 427-ac redevelopment · 5 citation corrections · 0 comments · PR #56 open 2 days
- 2026-11-30 · ACRES-240696, SC1890008989 · 1 development (QTS Bessemer land clearing 2026-11-18) · 1 field difference (SRS DOE 198,046 vs EPA boundary 234,032 ac) · 3 checker corrections · 1 comment fixed (Hudson striped bass advice limits) · PR #56
- 2026-12-01 · Cornhusker AAP, South Weymouth NAS · 2 developments (2026-05-18 groundwater ROD amendment 2; 2026-06 Brookfield/NED JV land purchase) · 1 field difference (Cornhusker EPA 12,042 ac vs 7,318.9 ac boundary polygon) · checker: 4 corrections (land-use wording, 1,300-of-1,400 ac control, closing-date non-conflict, MA acreage now cited to EPA boundary layer) · 0 comments · new PR
- 2026-12-02 · AK6210022426, RI6170022036 · 1 development (Davisville RAB meeting 2026-06-24); Wainwright no_new_developments · 2 field differences (Davisville acreage 1,346.3 boundary layer vs 1,290 EPA reuse page vs ~900 adaptation profile; Wainwright acreage known boundary artifact) · 1 correction (Davisville federal-facility note re-sourced to EPA reuse page) · 0 comments · PR #57 open 1 day
- 2026-12-03 · El Toro MCAS, March AFB · 0 developments · 2 acreage differences (EPA 4,712/4,700 vs 4,277.5; EPA 7,123 vs 8,180) · 1 correction (unsupported 'different boundaries' cause removed) · 0 comments · PR #57
- 2026-12-04 · Fairchild AFB, NAEC Lakehurst · 2 developments (Fairchild PFAS RI event Apr 2026; Lakehurst 6th FYR protectiveness letter Aug 2026) · acreage differs at both (Fairchild polygon 9,336 vs EPA 4,300 ac; Lakehurst 7,385 vs 7,382) · 6 citation-check corrections (airport-well bulletin and Feb 10 notice dropped as not Fairchild; letter conclusion added; solicitation number/timing removed; NJ NPL confirmed) · 0 comments · PR #57 3 days old
- 2026-12-05 · Big River Mine Tailings MO, Riverbank AAP CA · 1 development (Riverbank 40-yr lease 2026-03) · 2 acreage differences (Big River EPA 110 sq mi vs 440 sq mi boundary layer; Riverbank 173/175 ac vs 163 ac polygon) · 7 checker corrections · 0 comments · no PR open
- 2026-12-06 · Lone Star AAP, Weldon Spring Ordnance Works · 3 developments (EnergyX lithium demo commissioned 2026-03-26; EnergyX/Wildcat 330-ac proposal 2026-06-23; Weldon Spring 5th FYR 2026-04-07) · 0 field differences in shipped values (Lone Star NPL deletion claim unconfirmed, queued as open question) · 6 citation-check corrections · 0 comments · PR #58 open
- 2026-12-07 · Robins AFB, Picatinny Arsenal · 3 EPA documents (Robins FYR determination letter 2026-06; Picatinny Site 53 ROD approval 2026-03, 7th FYR deferral 2026-08) · acreage differs for both (installation 8,800 / 6,500 ac; Picatinny EPA page 5,900 ac vs boundary layer) · 1 correction (dropped unsupported 'sixth' FYR ordinal) · 0 comments · PR #58 open 2 days
- 2026-12-08 · Redstone Arsenal (AL7210020742), Fernald (OH6890008976) re-review · 0 developments · 1 field difference (Redstone acreage: shipped 38,491 = EPA boundary layer 60.14 sq mi; profile says 38,300) · 1 citation correction (dropped unsourced Colorado-suit date) · 0 comments · PR #58 open 3 days
- 2026-12-09 · Pantex (TX4890110527), Fort Eustis (VA6210020321) · 2 developments (Eustis 5th Five-Year Review started 2026-03-16; munitions remedial investigation on the base golf course reported 2026-08-28; Pantex none since 2026-11-09) · 2 field differences (Pantex 9,031 ac boundary layer vs EPA ~16,000; Eustis 7,940 ac boundary layer vs EPA profile 8,200 / layer description ~8,300) · 0 citation-check corrections (JBLE pages 403 to fetch, read in browser) · 0 comments · PR #58
- 2026-12-10 · Cherry Point MCAS (re-review), Hill AFB · 0 developments in window · 2 acreage notes (narrative vs boundary layer: 13,164 vs 12,141; ~6,700 vs 6,450) · 0 citation corrections (Hill summary trimmed of a meta sentence) · 0 comments · no open PR
- 2026-12-11 · Oronogo-Duenweg Mining Belt, F.E. Warren AFB · 2 developments (Warren: Sentinel Det 10 facility, Sentinel utility-corridor groundbreaking) · Oronogo shipped acreage traced to EPA boundary polygon (240.75 sq mi); county lists Jasper only, EPA says all of Jasper plus part of Newton · 4 citation corrections · 0 comments · PR #60 open 1 day
- 2026-12-12 · Newton County Mine Tailings (MOD981507585) re-review, McGuire AFB #1 (NJ0570024018) · 0 developments (no JBMDL AI data-center lessee selection found; AF said selections the following January) · field notes: McGuire 3,423 ac matches EPA boundary layer, EPA page says active base >3,500 ac; Newton county omits Lawrence · citation check: McGuire 'January 2026' reworded (article gives no year), lat/lon note corrected (page lists an address) · 0 comments · PR #60 open, 2 days
- 2026-12-13 · Fort Ord (CA7210020676) re-review, George AFB (CA2570024453) · 1 development (Fort Ord: Dec 2026 annual cleanup report notice); George AFB none in window · field notes: Fort Ord 27,744.5 shown vs EPA profile 27,827 and boundary layer ~27,882; George AFB 5,268.6 shown vs boundary layer ~5,292 and EPA 5,347-acre base; George NPL status unverifiable (EPA page HTTP 500) · citation check: 2 corrections (Fort Ord deletion note reworded: Cumulis shows only the 2020 proposal; George location shipped_value narrowed, county not stated) · 0 comments · PR #60 open 3 days
- 2026-12-14 · Griffiss AFB (NY4571924451), Atlantic Fleet Weapons Training Area (PRN000204694) re-review · 2 developments (Griffiss: Jan 2026 Oneida County Building 101 expressions of interest; Vieques: 2026-11-18 RAB and community site visit) · field notes: Griffiss acreage 3,586.5 (EPA boundary GIS_AREA) vs 3,552 stated by EPA · citation check: 2 corrections (unsupported 'NPL boundary for 11 areas' clause replaced with boundary-layer note; 'site update' dropped); Vieques summary rebuilt from NAVFAC page read via browser pane · 0 comments · no PR open
- 2026-12-15 · Mather AFB, FAA Technical Center · 2 developments (Mather tradeport proposal, FAA JLL facilities contract) · 1 field difference (FAA city field holds county name) · 3 citation-check corrections · 0 comments · PR #61 open 1 day
- 2026-12-16 · Cherokee County KS, NWS Earle NJ · 0 developments · acreage differs on both (EPA fact sheet/profile vs boundary polygon) · checker: Earle acreage note amended with boundary-layer figures · 0 comments · PR #61 open 2 days
- 2026-12-17 · Naval Weapons Station Yorktown, Ellsworth AFB · 3 developments (Yorktown SMR/data-center plan, magazine modernization; Ellsworth PFAS town hall) · 2 field differences (Yorktown county, Ellsworth acreage) · 1 correction (owner note removed) · 0 comments · PR #61 open 3 days
- 2026-12-18 · Ogden Defense Depot (UT9210020922), Eielson AFB (AK1570028646) · 1 development (Business Depot Ogden 98% occupancy report 2026-03) · Eielson acreage gap explained: shipped 24,760 = EPA boundary features 19,922 + 4,786 (off-base PFAS plume) + 52 · citation check: 3 corrections (Ogden lease counterparty and 1997 deeding unsupported) · review comments: none · PR #61 open, 4 days old
- 2026-12-19 · Monticello Mill Tailings, Fort Dix Landfill · 1 development (DOE 2027 five-year review notice) · 1 field difference (Fort Dix 822.9 ac boundary vs ~126 ac landfill in 2012 deletion notice) · 2 citation-check corrections (JBMDL link, NPL deletion confirmed) · 0 comments · new PR
- 2026-12-20 · Beltsville (done), Bangor (retry: Navy pages 403) · 4 developments (closure litigation) · 1 acreage difference (EPA profile 6,500 vs boundary 6,448.4) · 3 checker corrections · 0 comments · PR #62 open 1 day
- 2026-12-21 · Bangor Naval Submarine Base (retry resolved), Wurtsmith AFB · 3 developments (Navy draft EA for Columbia-class homeporting; Senate letter on PFAS delays; airport taxiway use) · Bangor 7,293.7 vs 7,000 acres, Wurtsmith 4,761.9 vs 5,221-5,223 acres, Wurtsmith zip 54961 vs 48750 · 8 corrections from the citation check · 0 comments · PR #62 open 2 days
- 2026-12-22 · Hunters Point Naval Shipyard, NASA Wallops Flight Facility · 4 developments (Wallops shoreline EA/FONSI, CIP update, VSA funding); none new at Hunters Point · 1 field difference (HP acreage 867.8 vs 866) · 3 checker corrections (HP NPL note, launch item removed, dates) · 0 comments · PR #62 day 3
- 2026-12-23 · Port Hadlock Detachment, Cheatham Annex · 1 development (AOC 6 soil proposed plan) · 2 acreage differences (Port Hadlock boundary 6,195 vs 2,700 ac; Cheatham boundary 2,335 vs 2,634 ac) · 6 citation-check corrections · 0 comments · no open PR
- 2026-12-24 · Tar Creek (OKD980629844), Langley AFB/NASA Langley (VA2800005033) · 2 developments (Oct 2026 Tar Creek conference; May 2026 NASA PFAS site inspection) · 2 field differences (Tar Creek acreage, coordinates; carried forward) · 5 citation-check corrections (Langley acreage now confirmed 3,152+787 ac; open-house wording; DEQ boundary note; unsourced claims removed) · 0 comments · PR #63 open 1 day
- 2026-12-25 · Pease AFB, Williams AFB · 1 development (Pease: NH delegation presses Air Force on Portsmouth well PFAS treatment, 2026-09) · 3 field differences (Pease EPA description 4,365 vs boundary 4,199 ac; Williams ADEQ 4,043 vs 4,024.5 ac; Williams city Mesa per EPA profile/ADEQ vs shipped Chandler) · 3 citation-check corrections (Williams FYR planned not completed; Mesa/Chandler reconciled by EPA profile; Pease county confirmed via ATSDR) · 0 comments · PR #63 open 2.0 days
- 2026-12-26 · Monticello Radioactively Contaminated Properties, Andrews AFB · 2 developments · 2 acreage figure differences documented · 4 citation-check corrections · 0 comments · PR opened today
- 2026-12-27 · Tinker AFB, Bangor Ordnance Disposal · 0 developments · acreage differs at both (EPA boundary 3,902/15.5 ac vs EPA page ~5,000 base / 12 ac); five-year review dates updated (2022, 2025) · 6 checker corrections (FYR dates, lead agency, NPL date, county, removed unsourced solicitation question) · 0 comments · PR #65 open 1 day

## 7. Decisions needed from the owner

- ~~**Landing page (options presented 2026-09-25).**~~ Decided 2026-10-18 in favor of a ranked Screens tab (option C, with the method card on top). Original note: A: a light "Start" page (search, what-are-you-siting entry points, the investigations as cards, a dated "what changed" feed from the research routine), with Explore/Map/Table grouped as the Atlas. B: map-first, but a state-level choropleth that drills into per-state lists instead of 46,759 points. C: keep Explore and fix its first screen (no alphabetical default, compact cards). D: search-first. Recommendation: A now, B's state drill-down later.

- ~~**How research routine commits reach the site.**~~ Decided 2026-10-09: one rolling PR, closed out by the routine after it has been open 3 days (review comments fixed, CI green, merge commit). PR #39 sat open for 10 days with 8 unaddressed review findings, so nothing reached the site.

- ~~**Fewer tabs?**~~ Settled by the rebuild: three views, no tabs.

- ~~**Table vs. Explore overlap.**~~ Settled by the rebuild: one ranked list.

- **Auto-commit policy for `refresh.yml`.** Once `continue-on-error` lands (Now #3), should a partially-successful run auto-commit what it refreshed, or should the commit step still require zero connector failures? Who reviews a partial-success commit before it ships?

- **`CENSUS_API_KEY` / `EPA_AQS_API_KEY`.** Register both (unblocks `census-workforce` and the NAAQS gate), or formally drop those connectors from `--all` and stop the CI noise? Same question for `ANTHROPIC_API_KEY` in CI — keep `ai-summary` static/keyless in the cron, or add the secret so narrative regens happen automatically too?

- **`iso-rto` replacement.** Accept the partial candidate source now (missing NYISO/ISO-NE coverage) and ship a known gap, or hold out for a full replacement and leave the connector unable to refresh in the meantime?

- **Git history rewrite status.** A 2026-08-09 checkpoint recorded a staged-but-unpublished rewrite stripping `Co-Authored-By` trailers from 203 commits (`backup-pre-coauthor-strip` tag still exists). Confirm whether that was ever published, was abandoned, or is now moot — this machine currently has no GitHub credentials either way, so nothing can be pushed until auth is fixed.

- ~~**JTBD quick-start strip.**~~ Removed 2026-10-18 (the screen picker on the default tab replaces it). Was: Keep it, demote it to a first-visit-only prompt, or fold it into the IA rethink above — its three routes now duplicate paths reachable from Explore/Rankings lens buttons and the Nuclear Siting tab directly.

- ~~**Coal universe.**~~ Settled: `coal-plants.json` is in the atlas as a program; the 18 curated projects stay as public data.

## 8. Recently done (since 2026-08-20)

- **2026-12-27** — Site rebuilt from scratch: one engine for 20 uses, a finder, a site page, a new map, a method page, coal and closed industrial plants in the same corpus, new joins (rail, freight, docks, internet exchanges, conservation land, population, county jobs), aerial photographs for 373 sites, one local gate and CI. The old tabs, DOM budget, load-time work and screens ended with it. See `planning/rebuild-2026-12.md`.

- **2026-10-19** — Daily research task switched to the repo prompt `scripts/routine/daily-site-research.md` (read from origin/main each run). PR #43 merged: cited pass/fail screens, per-voltage line and qualifying-gage distances, Ohio/Maine parcel area, required-input load states. `82814d9`.

- **2026-08-21** — NEPA MCP Tier A installed (isolated `nepa-mcp==0.1.1` via `uv`); Janus screening (6 source screens, 12 map layers, 9 installations); tribal-area containment (TIGERweb AIANNHA, 2,122 sparse-positive hits). `fc4bd2b`, `6b6634c`, `c835907`, `1b6437e`, `d1f2e94`, `e1e7fb3`.

- **2026-08-21** — `refresh.py` empty-inventory guard for the four producer connectors. `6b6634c`.

- **2026-08-21** — Microreactors tab + inverted-grid-isolation siting screen (12-vendor fleet, 32 commitments). `fc4bd2b`. Tab and data are live; the scoring lens was superseded 2026-09-12.

- **2026-08-23** — Coal Reinvestment engine shipped, then fixed same day after 3 red CI guards + several functional bugs found in review; federal clean-energy overlay; curated-row citation corrections after a 24-check primary-source review. `9df4ee8`, `faeae8a`, `bdcddbb`; `scripts/pr_gate.sh` created.

- **2026-08-23** — Executive ranked roadmap + 9 detailed specs written, re-grounded against the Aug-2026 industry sweep. `225c238`.

- **2026-08-24** — Shared NEPA screening engine (`nepa_screening.py`) extracted, 3 production consumers (Janus, Hanford, coal); Hanford E2E dossier tab; coal-tab permitting screens. `06a0c0f`.

- **2026-08-24** — Header/filters redesign + enrichment-loader race fixes + Hanford sourcing pass; DOE Sites v2 restructure (five-site dossier explorer). `a00e382`, `85857b9`.

- **2026-08-25** — `eia-retired-plants` connector fixed (dead `/xls/` download path → `/archive/xls/`, had been broken since ~June). `f5a50f7`. DOM-budget determinism fix, writing linter, plain-English DOE Sites copy rewrite. `1c6825f`.

- **2026-08-27** — Maritime Siting tab: port/shipyard proximity, floating-nuclear and coastal-generation lenses. `986e031`. Tab and data live; lenses superseded 2026-09-12.

- **2026-09-08** — Empty-write guard extended to all 17 enrichment files (357,911 records protected against a blanking write). `853e58c`.

- **2026-09-08** — Nickel Refining tab + the corpus's first water-flow layer (USGS streamgages, two siting lenses). `6f7dbfa` (PR #27).

- **2026-09-12** — Suitability scores replaced by sourced evidence categories (`docs/evidence-categories.js`); legacy `*-score.js` files no longer loaded; Explore (list-first, category findings) became the default landing view. `c56eea2` (PR #36) — the major architecture change this quarter.

- **2026-09-15** — `infra-proximity` MapServer object-ID fix; resolved the cron's recurring TIGERweb highway-layer crash. `e07bed5`.

- **2026-09-25** — Data: `superfund-npl` re-pulled (record-identical, timestamp promoted); EIA-860M moved to the August 2026 workbook and its products rebuilt; full ECHO and Superfund document-list refreshes run.

- **2026-09-25** — Planning: this file became the single plan; old backlog and four superseded plan docs archived to `planning/archive/`.

- **2026-09-25** — Per-site research: `docs/data/site-research.json` contract (schema + `scripts/site_research.py` + validator checks + detail-panel rendering), a Tar Creek pilot dossier, and the daily 2 pm research routine working down §6.

- **2026-09-25** — Fixes: `check_upstream_freshness.py` no longer crashes on infra's bookkeeping metadata; `refresh.py --output` no longer overwrites `data/changes.md`. `refresh.py` now refuses truncated writes (under 90% of the prior file) unless `--allow-shrink`; ECHO backs off on HTTP 429/503 after a throttled refresh wrote 557 of 1,906 sites (caught before commit). Curated-tab fact-check: Janus vendor awards, Palisades restart pause, QTS at Bessemer, Fairless Works construction, Bull Run fusion license, Kemmerer contractor change and NRC hearing dates applied; Vermont dropped from the regulation table.

## Appendix A — Specs index

18 spec files in `planning/archive/specs/`.

| Spec file | Purpose | Status | Notes |
|---|---|---|---|
| spec-cleanup-to-clean-energy-and-mine-lands.md | DOE Cleanup-to-Clean-Energy / CEML federal-land overlay | Done | v1 shipped 2026-08-23, live on the map and DOE-adjacent tabs. |
| spec-coal-reindustrialization-engine.md | Coal-to-nuclear / coal-to-DC conversion catalog + proximity join | Partly done | v1 (Coal Reinvestment tab) shipped 2026-08-23. Open non-score follow-ups in §3 #8 and §4; the score-integration follow-up in the spec's own §7 is superseded. |
| spec-coal-tab-nepa-walkthrough.md | Coal tab NEPA walkthrough + citations upgrade | Ready | Not yet built; supersedes the old "Coal permitting screen needs more detail" item. |
| spec-hanford-doe-parcel-explorer.md | Multi-site federal-land dossier explorer | Done | v2 (DOE Sites: Hanford+SRS+Portsmouth+Paducah+WIPP) shipped 2026-08-24. Follow-ups in §3 #9-10 and §4. |
| spec-infra-data-freshness-and-efficient-refresh.md | Upstream-freshness audit + efficient refresh gating | Partly done | `scripts/check_upstream_freshness.py` shipped and verified working today (§1). CI gating still open — §2 #12. |
| spec-infrastructure-scoring-audit-2026-09-12.md | Assessment behind the evidence-categories migration | Partly done | Approach B (evidence categories) implemented and verified. Approach C (water/fiber pilots, invalidated-join recompute) partly done — §3 #3-6. |
| spec-microreactor-demand-matching.md | Demand-ladder → vendor-compatibility spatial join | Superseded | Core mechanism is `microreactor-score.js`'s scoring, retired 2026-09-12. Narrow off-grid-claim filter salvageable — §4. |
| spec-microreactor-tab-nepa-walkthrough.md | Microreactors tab NEPA-source walkthrough + citations | Ready | Not yet built; unaffected by the scoring change if its "ranked-site preview" reads off evidence categories rather than the retired score. |
| spec-nepa-mcp-gap-analysis.md | What nepa-mcp is missing; upstream proposals | Done (analysis) | Analysis complete 2026-08-24. Filing the actual upstream PRs is still open — §3 #22. |
| spec-nepa-screening-engine.md | Shared reusable NEPA screening engine | Done | v1 shipped 2026-08-24, 3 production consumers. Follow-ups (generic CLI, screen remaining overlays) — §3 #17. |
| spec-nepa-surfaces-expansion-plan.md | Master sequencing doc for specs 13a-13d | Partly done | Sub-specs shipped or ready per their own rows; still the valid sequencing reference, not superseded. |
| spec-orsage-siting-criteria.md | ORNL OR-SAGE 10-parameter siting-criteria layer | Superseded | Core deliverable is a score-penalty function against the retired score files. Data-layer idea (hazard/exclusion flags) recast as an evidence-category candidate — §4. |
| spec-permitting-context-layers.md | Permitting-context layers: coal screens, air-quality gate, precedent surface | Partly done | Coal screens shipped 2026-08-24; air-quality gate blocked on `EPA_AQS_API_KEY` (§2 #6); precedent surface still proposed. |
| spec-queue-dynamics-and-regulatory-reaudit.md | LBNL interconnection-queue data + automated eCFR regulatory tracker | Ready | No code started; no scoring dependency. §3 #13. |
| spec-repowering-universe-and-substation-validation.md | EPA RE-Powering 190k-site universe + substation cross-validation | Partly done | Site size, solar and landfill joined 2026-12-27. §3 #12. |
| spec-reuse-dossier-and-nepa-precedent.md | Single-site reuse dossier + industrial-precedent engine | Ready | No code started (`connectors/nepa_precedent.py`, `docs/dossier.js` don't exist). Ranked #1 in the Aug-2026 roadmap. §3 #7. |
| spec-water-stress-and-cooling-intake.md | WRI Aqueduct + USGS 7Q10 water-stress/cooling-intake layer | Superseded | Scoring mechanism targets the retired score files. Data prerequisites absorbed into the Approach C water pilot — §3 #3. |
| spec-workforce-socioeconomic-intelligence.md | Census ACS/LEHD workforce + socioeconomic layer | Partly done | `connectors/census_workforce.py` built, registered, and tested; blocked on `CENSUS_API_KEY`. `lehd_commute.py` half not started. §3 #11. |

## Appendix B — Reference docs

- **planning/rebuild-2026-12.md** — the December 2026 rebuild plan and status.

- **research/reuse-engine-spec-2026-12.md** — thresholds and method behind `docs/engine/`.

- **research/data-sources-2026-12.md** — data sources probed for the rebuild.

- **design.md** — visual rules for the rebuilt site.

- **data-source-research.md** — verified API-probe log; read before probing a new federal GIS endpoint or spawning a discovery fan-out.

- **manufacturing-reuse-opportunities.md** — 7-sector manufacturing-reuse analysis from 2026-07, before the manufacturing uses.

- **nepa-mcp-integration-spec.md** — nepa-mcp 0.1.1 integration scope, approved safe boundaries, six use-case scenarios.

- **ap1000-water-validation.md** — citation-grade water-availability validation for the 14 Nuclear Siting installations.

- **uat.md** — UAT log for the site before the December rebuild.

- **docs/infrastructure-data-guide.md** — what the evidence layers can and cannot establish (grid, fiber, water, land, logistics); no composite score, sites are alphabetical.

- **issues.md** — the bug log; not part of this planning consolidation.

- **research/doe-lab-brownfield-reuse.md** — DOE national-lab literature on brownfield reuse and large-load siting criteria.

- **research/doe-sites-curation-2026-08.md** — provenance log for the SRS/Portsmouth/Paducah/WIPP dossier curation.

- **research/grid-rebuild-validation-2026-09-12.md** — infrastructure recompute and validation against refreshed core coordinates.

- **research/industry-topical-2026-08.md** — August 2026 industry-sweep notes (posts on X, trade press and primary sources) behind the Aug-2026 spec revisions.

- **research/infra-accuracy-review-2026-09.md** — infrastructure-accuracy review prompted by the nickel-candidate sites, corpus-wide in scope.

- **research/infra-grid-fiber-water-audit-2026-09-12.md** — pre-implementation source assessment for grid/fiber/water, companion to the scoring-audit spec.

- **research/nepa-mcp-capability-census-2026-08.md** — live capability census of nepa-mcp 0.1.1 (19 servers, 46 tools, 32 GIS layers).

- **research/nepatec-reindustrialization.md** — NEPATEC patterns for brownfield reindustrialization; motivates the reuse-dossier spec.

- **research/nickel-candidate-sites-2026-09.md** — candidate US nickel-refinery/smelter sites generated from the nickel lenses.

- **research/nickel-catalog-source-audit-2026-09-12.md** — bounded citation audit of the nickel catalog's claims.

- **research/nickel-refining-siting-2026-09.md** — nickel refining/smelting siting requirements research.

- **research/nickel-supply-chain-geography-2026-09.md** — US nickel supply-chain geography, companion to the siting research.

- **research/ux-uat-2026-09-12.md** — infrastructure-assessment UX and performance audit behind the Explore-as-default change.
- 2026-10-09 · daily routine · Southwest Jefferson County Mining (MON000705443), Rocky Flats (CO7890010526) · 3 developments (all Rocky Flats, DOE Legacy Management: 2026-01 stewardship milestone, 2026-04 website, 2026-06 community meetings); none for Southwest Jefferson · 1 field difference (Rocky Flats 6,538 ac shipped matches neither DOE refuge >4,500 nor production area ~1,300); Southwest Jefferson acreage, NPL status and second five-year review findings unverifiable · push status in report
- 2026-10-12 · daily routine · Fort Ord (CA7210020676), Umatilla Army Depot Lagoons (OR6213820917) · 5 developments (Fort Ord: Sep 2026 detonation notice, 2026 detonation log, sixth five-year review begun, Nov 2025 notice; Umatilla: Jan 2026 USACE 416-acre munitions survey) · 2 field differences (Fort Ord 27,744.5 shipped vs EPA 27,827; Umatilla 33,130.2 vs EPA ~20,000) · citation check: 1 correction (Umatilla land-navigation wording) · 0 review comments (PR #41, open 2 days) · Parker Flats FOST deed status and Umatilla 2026 data-center link still unconfirmed
- 2026-10-17 · daily routine · Lawrence Livermore Site 300 (CA2890090002), Anaconda Smelter (MTD093291656) · 3 developments (Tri-Valley CAREs Jul 2026 briefing on offline Building 830 treatment; LLNL statement on second five-year review; EPA Dec 2025 reuse data) · 2 field differences/open (Site 300 acreage 6,809.7 vs EPA 11 sq mi; Anaconda extent 200 vs 300+ sq mi) · citation check: 2 NPL-status notes downgraded to unverifiable, 1 item retitled · review comments: none new (PR #42 all answered) · PR #42 open, 2 days old
- 2026-10-19 · daily routine · Fort Riley (KS6214020756), Adak NAS (AK4170024323) + corrections to Site 300 and Anaconda · 2 developments (EPA Region 7 five-year review begun at Fort Riley, 2026-10-01; $115M federal award for Adak reopening, month-only date) · 2 field differences (Fort Riley 98,564 shipped vs EPA 101,733; Adak 81,250 shipped vs EPA 76,000 / City ~79,200) · 2 checker corrections (Fort Riley review start date hedged; Adak transfer question reworded) · Fort Riley OU2 deletion and Adak sixth five-year review not citable (EPA/Navy pages 403/404) · no open PR, new one opened
