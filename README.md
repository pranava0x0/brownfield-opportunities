# Brownfield Opportunities

What could each piece of contaminated or closed industrial land in the United States become?

**Live:** https://pranava0x0.github.io/brownfield-opportunities/

The atlas holds 47,767 sites: EPA Superfund sites, EPA brownfield grant properties, former defense sites, closed military bases, coal plants that have closed or will, industrial plants that stopped reporting to EPA, nuclear plant sites, Energy Department land units and military installations offering land. It checks each one against what 23 kinds of project need, from reactors and data centers to housing and parks, and shows the result with the reason and the source.

## How it answers

Each use has a short list of requirements (enough land, outside the flood zone, a transmission line within reach) and two to five factors that sites are compared on.

- A site that fails a requirement is **ruled out**, and the page says which one.
- A site with no failed requirement and gaps in the required data is listed under **needs evidence**, with the missing facts named.
- A site that meets every screening requirement **fits** and is ranked.

There are no fixed weights. The atlas ranks the fitting sites 1,000 times under different weightings of the factors and reports how often each site lands in the top 50. A site at 95% is strong however the factors are weighed. When a fact behind a factor is missing, the page shows a low and a high figure.

Every threshold has a source. The method page distinguishes the published criteria used as written from thresholds chosen or adapted by the atlas. Cleanup status can order sites within a tie. Cleanup status and tax incentives do not affect scores.

## Reuse evidence

Use **Compare national top four** under a project type to see the same four sites across dated aerials, land, cleanup, environmental constraints and power. The [national comparison](https://pranava0x0.github.io/brownfield-opportunities/#/compare/solar) uses the current ranking.

[Replay six Illinois solar awards](https://pranava0x0.github.io/brownfield-opportunities/#/replay) to see which projects entered service by the end of 2025. Both timely projects sit at or near coal hosts that fail today's primary-road check. Check access to the development parcel before ruling out an adjacent project. See the [study and source audit](research/reuse-pilot.md).

[Sites through the years](https://pranava0x0.github.io/brownfield-opportunities/#/years) steps through dated pictures of a site from above, back to the 1930s where a state archive is public.

[Where new solar and batteries went](https://pranava0x0.github.io/brownfield-opportunities/#/audit) sets the solar and battery screens beside plants opened since 2022. It describes the past. The same screens are frozen in `docs/data/screening-snapshot.json` for a later test.

## Run it

```bash
node build/atlas.mjs          # writes docs/a from docs/data, about 25 seconds
node scripts/replay.mjs       # score the frozen awards against later records
node scripts/reuse_coverage.mjs  # compare inventory coverage and current host verdicts
python3 scripts/serve.py      # http://127.0.0.1:8765
```

Node 22 and Python 3.9 or later. The build has no npm dependencies. `docs/a/` is generated and not in git; the deploy workflow builds it.

```bash
bash scripts/check.sh             # build, node and python tests, data validation, writing check
bash scripts/check.sh --browser   # also opens the site in Chromium
```

## Layout

| Path | What it holds |
|---|---|
| `docs/engine/` | The uses, their thresholds and sources (`uses.mjs`, `sources.mjs`), the ranking (`engine.mjs`), the site-page fact rows (`facts.mjs`), the column format (`columns.mjs`). Runs in Node and in the browser. |
| `build/` | `corpus.mjs` joins the data files into one record per site. `atlas.mjs` ranks every use and writes `docs/a`. `topics.mjs` builds the reference pages of four groups and `map_points.mjs` the points on their maps. `places.mjs` works out the best reuse of every site in a state (Virginia so far). `join.mjs` and `layers.mjs` compute distance and containment facts from public map layers. |
| `docs/app/` | The site: finder, site page, reference pages, map, method page, and a worker that re-ranks for one state or a changed weighting. Plain ES modules, no bundler. |
| `docs/data/` | Source data as JSON, one file per program or join. Inputs to the build and open to anyone. |
| `docs/img/h/`, `docs/img/t/` | Older aerials from state archives, the years between, and satellite pictures since 1984. Sources are listed in `docs/img/history.json`. |
| `docs/img/s/` | Aerial photographs (USDA NAIP) for the top sites of each use, most of the bases and part of the coal plants. Other sites load theirs live. |
| `connectors/`, `refresh.py` | Fetch and normalize the program inventories and the older joins. `schema.py` is the record contract. |
| `scripts/` | Builders for the newer data files, validators, the imagery builder, the research routine. |
| `tests/` | `tests/node` for the engine and build, `tests/*.py` for connectors and data, `tests/e2e` for the site in a browser. |
| `research/`, `planning/` | Source research and plans. `backlog.md` is the working plan; `issues.md` is the bug log. |

## Data

`docs/a/manifest.json` describes everything the site loads: the uses with their thresholds, the column layout of the binary files, coverage per fact, and the date each source file was compiled. See `docs/llms.txt` for a file-by-file guide.

Refreshing a source:

```bash
python3 refresh.py --source superfund-npl      # a program inventory or an older join
node build/join.mjs rail-network               # a distance or containment join
python3 scripts/build_site_imagery.py --ids-file ids.txt   # aerial photographs
python3 scripts/build_photo_history.py --ids-file ids.txt --archives --naip --sat   # the same sites through the years
node build/atlas.mjs
```

`refresh.py` refuses a write that is empty, loses more than 10% of records, or blanks a field on more than 1% of them.

## Limits

The atlas is a first screen from public records. It does not know whether the grid has spare capacity, who owns most sites, whether land is for sale, what contamination remains or who is liable. Distances are straight lines from a recorded point, and about one site in twelve has a point known to be rough. The method page lists the rest.

## Sources

Data comes from EPA, the Army Corps of Engineers, EIA, FEMA, USGS, Census, BLS, FHWA, FRA, HIFLD, OpenStreetMap contributors and Packet Clearing House (CC BY-NC-SA 4.0). Aerial photographs: USDA NAIP, and USGS in Alaska, Guam and the Northern Marianas. Map layers: HIFLD, FRA, FEMA, USGS PAD-US, EPA, the Army Corps and the Defense Department. Base map: OpenFreeMap and OpenStreetMap.
