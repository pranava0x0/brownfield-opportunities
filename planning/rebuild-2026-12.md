# Rebuild plan, December 2026

Working plan for the ground-up rebuild. Updated at each checkpoint so a new session can resume from here. Status lines are at the bottom.

## What the project is for

Help someone find contaminated or retired industrial land that can be put back to work, and say plainly what each site is good for and what stands in the way.

Two questions drive everything:

1. Where should this use go? (a developer, utility or agency with a use in mind)
2. What should this site become? (a city, landowner or community group with a site in mind)

The current site answers the first for a handful of energy megaprojects and does not answer the second.

## What was wrong

- Screens treat a brownfield as a greenfield parcel. Cleanup stage, remedy and land-use restrictions, ownership and brownfield-only incentives do not affect any ranking.
- Three or four pass/fail checks leave thousands of sites tied, ordered by one field.
- 77% of the corpus (36,003 ACRES brownfields) has no acreage, so every land check reads "unknown" for most sites.
- The use list is weighted to large energy projects. Most sites are small urban parcels.
- Nine separate tabs with different mechanics (screens, coal, retired industry, nuclear, DOE dossiers).
- A phone downloads 4 MB gzipped (39 MB decoded) before the first ranking appears: 26 s to ready under throttling.
- No picture of the site. A reader cannot tell a capped landfill from a rail yard without leaving the page.

## Borrowed from the West Kite oil-screen demo

Source: https://x.com/zxckjp/status/2136913070803030167 (West Kite, a property-data API; the demo is an agent script against that API).

- A funnel with counts at each stage: national field, candidate areas, parcel verdicts, shortlist.
- A verdict with a reason on every unit screened (leased, skip, open). Nothing disappears silently.
- Aerial imagery of each candidate, with the verdict drawn on it.
- An API surface an agent can drive: small static endpoints, markdown mirrors, a source on every fact.

## Design

One corpus, one engine, three views.

- **Corpus**: every place is a site with a kind (cleanup site, retired coal plant, retired heavy industry, military installation, DOE land unit, civilian nuclear site). Same fact columns where they apply.
- **Engine** (`docs/engine/`, runs in node and the browser):
  - Gates rule a site out and say why. Unknown never passes a gate; it leaves the site in with the gap named.
  - Graded criteria map a measured value to 0–1 between a "good enough" level and a "no better beyond" level, each with a source.
  - Rank is not one weight vector. The build samples many weightings and reports how often a site lands near the top (rank stability), plus the range when missing values are filled in. A site that only ranks well under one weighting says so.
  - Reverse lookup: for one site, every use in order, with the factor that blocks each use that fails.
  - Readiness (cleanup, restrictions, owner) and money (incentives in force) are separate from physical fit.
- **Views**: Find sites for a use; a site page; the map. Method and data is one page.

## Data delivery

- `docs/a/core.bin` + manifest: quantized typed-array columns for all sites.
- `docs/a/rank/<use>.json`: precomputed shortlist, funnel counts, stability.
- `docs/a/detail/<shard>.json`: text-heavy per-site records, loaded with the site page.
- `docs/img/s/<id>.avif`: aerial chips for top-ranked sites (USDA NAIP, public domain). Every other site gets a live aerial map.
- Existing `docs/data/*.json` connector outputs stay as the source layer and public download.

Target: first ranked list on a throttled phone in under 3 s; under 300 KB before the first list.

## Imagery

- USDA NAIP through Microsoft Planetary Computer (STAC search plus crop endpoint; no key; captures from 2010 to 2025). USGS's own NAIP image service times out too often to build against.
- Chip per site: latest capture, sized to the site's area; an early capture for before/after on top sites.
- Vegetation share from the near-infrared band as a site-condition fact.

## Stages and checkpoints

1. Research (four agents): West Kite teardown, engine spec, data sources, tool and visual survey.
2. Imagery pipeline and first chips.
3. Engine and tests.
4. Data build and validators.
5. New datasets.
6. Frontend.
7. QA on phone and desktop, e2e tests, docs, PR.

Commit and push at the end of each stage.

## Status

As of 2026-12-27.

Done:

- Engine: 20 uses in four groups, with a source on every threshold. Sites are ranked under 1,000 weightings with low and high bounds.
- Data build: 47,659 mapped sites from six programs, including closed coal and industrial plants, written to `docs/a/`.
- Views: the finder, the site page, the map and the method page, in light and dark. State and priority re-ranking runs in the browser.
- New joins: site size, solar resource and cleanup status from EPA; rail owner, Interstates, rail-truck terminals and cargo airports; internet exchanges; conservation land; population; county jobs and pay; the 2027 Opportunity Zones.
- Imagery: aerial photographs for 554 sites. Other sites load a live NAIP frame where NAIP has coverage.
- The old frontend is removed. `scripts/check.sh` is the local gate and CI runs the same steps.

Done on 2026-12-28:

- Water bodies (lakes of 10 sq km or more, wide rivers, tidal water) and published 7Q10 low flow.
- Distance to cargo docks, and to docks with 30 ft of water, in place of port centers.
- 14 military installations, 68 nuclear plant sites and 26 Energy Department land units in the corpus, with their notes on the site page.
- Site detail split into 1,024 groups; a site page transfers about 130 KB.
- Checks on recorded size: brownfield sizes over one square mile need a parcel that agrees, and a boundary that takes in 300 or more homes is treated as a neighborhood.

Remaining:

- Open-land estimate: 8,464 of 11,580 eligible sites are in `land-cover.json`. `python3 scripts/build_land_cover.py` fetches the rest; every response is cached.
- Substation distance for closed industrial plants and Energy Department land units. `scripts/build_overlay_substations.py` fetches it in tiles; the public Overpass services were returning 429 and 504 on 2026-12-28.
- State power prices: EIA refuses scripted downloads.
