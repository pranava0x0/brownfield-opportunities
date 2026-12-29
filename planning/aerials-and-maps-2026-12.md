# More aerials, map layers and maps on the reference pages

Started 2026-12-29. The owner asked for more aerials, GIS and maps.

## Approaches weighed

**Aerial photographs**

1. Store a photograph for every site. About 25 KB each, so 47,767 sites come to 1.2 GB. Too large for the repository and for GitHub Pages.
2. Load every photograph live. Costs nothing to store, but the USDA service takes 1 to 5 seconds a frame and cannot show an earlier year.
3. Store the sites people open first, and load the rest live. **Chosen.** Stored so far: the first rows of each use, the military installations and part of the coal plants. The wide frame is always live, so it exists for every site and adds no bytes.

**Map layers**

1. Build a national tile set for each layer and store it. Fast to draw, but hundreds of megabytes, a new build tool, and stale the day after a refresh.
2. Draw the agencies' own picture tiles. Simple, but the colors are theirs, nothing can be clicked, and FEMA's tiles are blank until street level.
3. Ask the agencies' feature services for the shapes in view, one map cell at a time. **Chosen.** Our colors in light and dark, a name on click, small answers (20 to 400 KB a cell), no build step. Substations have no public service that can be used this way, so they are left out for now.

**Maps on the reference pages**

1. A second MapLibre map. Heavy for a page that is a table.
2. A drawing (SVG) made from the state outlines already in `docs/data/`. **Chosen.** No tiles, no outside request, and it can be tested.

## Where things are

| Part | File |
|---|---|
| Which sites need a photograph | `build/photo_sites.mjs` |
| Photographs | `scripts/build_site_imagery.py` |
| Map layers and their panel | `docs/app/layers.mjs` |
| Points of the curated tables | `build/map_points.mjs`, `docs/a/points.json` |
| Drawn maps | `docs/app/usmap.mjs`, `docs/app/projection.mjs` |

## Status

The owner narrowed this run on 2026-12-29 to leading sites, bases and a few cheap layers.

- Done: photographs for the first 30 sites of every use and for 10 of the 14 bases (three have a wrong point on record, and NAIP does not cover Fort Wainwright), eight map layers, the wide frame, the state locator, the maps on the reference pages.
- Open, in `backlog.md`: photographs for the remaining coal plants, nuclear plant sites, Energy Department land and state leaders; a substation layer.
