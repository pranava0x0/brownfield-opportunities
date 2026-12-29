# More aerials, map layers and maps on the reference pages

Started 2026-12-29. The owner asked for more aerials, GIS and maps.

## Approaches weighed

**Aerial photographs**

1. Store a photograph for every site. About 25 KB each, so 47,767 sites come to 1.2 GB. Too large for the repository and for GitHub Pages.
2. Load every photograph live. Costs nothing to store, but the USDA service takes 1 to 5 seconds a frame and cannot show an earlier year.
3. Store the sites people open first, and load the rest live. **Chosen.** Stored: the first rows of each use, all coal plants, nuclear plant sites, military installations and Energy Department land units, and the first sites of each state for data centers, manufacturing and solar. The wide frame is always live, so it exists for every site and adds no bytes.

**Map layers**

1. Build a national tile set for each layer and store it. Fast to draw, but hundreds of megabytes, a new build tool, and stale the day after a refresh.
2. Draw the agencies' own picture tiles. Simple, but the colors are theirs, nothing can be clicked, and FEMA's tiles are blank until street level.
3. Ask the agencies' feature services for the shapes in view, one map cell at a time. **Chosen.** Our colors in light and dark, a name on click, small answers (20 to 400 KB a cell), no build step. Substations have no public service that can be used this way, so they are one small file from OpenStreetMap.

**Maps on the reference pages**

1. A second MapLibre map. Heavy for a page that is a table.
2. A drawing (SVG) made from the state outlines already in `docs/data/`. **Chosen.** No tiles, no outside request, and it can be tested.

## Where things are

| Part | File |
|---|---|
| Which sites need a photograph | `build/photo_sites.mjs` |
| Photographs | `scripts/build_site_imagery.py` |
| Map layers and their panel | `docs/app/layers.mjs` |
| Substation points | `scripts/build_map_substations.py`, `docs/data/map-substations.json` |
| Points of the curated tables | `build/places.mjs`, `docs/a/places.json` |
| Drawn maps | `docs/app/usmap.mjs`, `docs/app/projection.mjs` |

## Status

In progress.
