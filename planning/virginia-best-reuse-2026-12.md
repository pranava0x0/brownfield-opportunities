# Best reuse for every Virginia site

Started 2026-12-29. The owner asked for a view of all Virginia brownfields, ranked by their best redevelopment, from the site's side and the community's side, with research on what should shape siting there. They later asked which sites Virginia tracks that the atlas missed.

## Approaches weighed

1. **One blended score per site and use.** Add community facts to each use's factors. Simple to read. It hides why a site lands where it does, changes all national rankings, and needs weights between unlike things.
2. **Two views over the same fitting uses (chosen).** The land's side reads the published rankings. The community's side compares the uses that fit at one site on five shared measures, under the engine's 1,000 weightings. No national ranking changes. The two answers stay apart, and the order uses the weaker of the two ranks.
3. **Researchers judge each site.** Rich for a few sites, impossible to repeat for 668, and hard to check. Used only as notes beside the result.

## How best reuse is decided

| Case | What the page says |
|---|---|
| Several uses fit | Land: the use for which the site stands highest among all sites in the country that fit it. Uses within five points are named as close. Community: the use that comes first in the most weightings, with its share and the next three. |
| One use fits | That use, stated as the only one. |
| None fit, a fact is missing | "Needs evidence", with the one fact that would settle the most uses. No best use is named. |
| None fit, nothing missing | "Nothing fits", with the three commonest reasons. |
| A community fact is missing | The share is a range, from the worst case to the best case. |

The five community measures are in `FACTORS` in `docs/engine/reuse.mjs`: work, homes, local tax base, ease on the neighbors, and green space. Every threshold is `ours` with a source. What each use brings (`PROFILES`) is a three-step estimate by the atlas.

**New facts:** homes within half a mile and a mile (2020 Census blocks), rent burden and median income by county (American Community Survey 2020-2024), from `scripts/build_community_context.py`.

**Facts the atlas already had and now uses here:** unemployment, flood zone. **Shown beside the result and never counted:** Opportunity Zones, energy communities, cleanup status, use controls. **Left out of the community view:** FEMA county risk, because it is the same for every use at a site. The land rankings already read it.

**Still lacking:** zoning maps, school and clinic need, parks within a walk, traffic, water and sewer capacity, measured local opinion, and what each use brings per acre from a published source. EIA's commercial building survey, which gives floor space per worker, returned 403 to a script.

## What the research changed

Rows are in `docs/data/siting-findings.json`. One model researched them, code matched each quote to its page, and a second model re-read all of them.

- **Added: homes nearby as a measure.** Virginia now requires a sound assessment covering homes and schools within 500 feet before a large data center is rezoned (Va. Code 15.2-2209.5), and the legislature's audit commission found data centers largely incompatible with homes next door. The community view counts homes within half a mile against noisy uses. The half mile is the atlas's own distance, because Census blocks are too coarse for 500 feet.
- **Set: jobs from a data center at "some", not "a lot".** The same study gives about 50 workers for a 250,000 square foot building.
- **Added: a rule that removes a use where a locality bars it.** Nothing found bars a use today. Chesterfield, Henrico, Culpeper and Henry ask for a permit or a rezoning, and Loudoun has paused votes until its new standards are adopted. Those are shown as limits at the site.
- **Added: use controls shown as a warning.** Virginia's cleanup program can certify a site for restricted use, which excludes homes.
- **Not changed: any national threshold.** No finding supports a different acreage, voltage or distance for the 23 uses.

## What Virginia tracks that the atlas lacks

`scripts/build_state_program_sites.py --state VA` compares two current lists with the atlas and writes `docs/data/state-program-sites.json`.

- Virginia Voluntary Remediation Program, open data updated daily: 918 sites. 26 match an atlas site and 15 match a missing EPA property, which leaves 877.
- EPA's current brownfield list: 711 Virginia properties. 411 are in the atlas and 300 are not, because the atlas uses EPA's August 2021 copy.
- Together 1,177 sites are missing. They are listed on the page and not ranked, because no distances or land facts exist for them. Many hold a finished certificate and are in full use, such as shopping centers.
- Not a site list: the state brownfield fund names towns and projects in press releases only. DEQ's main website returns 403 to a script. Its petroleum release and solid waste layers are open, and were left out: a leaking tank is not a redevelopment site.

## Status

- [x] Community facts, engine module, command line, tests
- [x] Findings researched, checked and written
- [x] Virginia page, CSV, needs-evidence and nothing-fits lists, missing-site list
- [x] Site notes for seven of the leading sites
- [ ] Add the 300 EPA properties and the state program to the inventories, with the distance joins. This changes every national count, so it needs its own pull request. See `backlog.md`.
- [ ] A second state: run the two builders for it, add findings, and the page appears.
