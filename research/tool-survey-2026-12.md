# Site-selection, land-reuse and map-viz survey for the brownfield atlas (2026-12-27)

Evidence tags: **[F]** fetched the page or called the endpoint today; **[S]** search-result text only; **[M]** measured here; **[J]** my judgment; **[?]** not verified.
Where a tool's "unknowns / imagery / export" behaviour is not listed, I did not verify it.

## 0. What to copy, in order

1. **Verdict plus per-check evidence, with "what moved" on preset change** (Mordor DCI).
2. **Typed unknowns** (`not_covered / not_published / not_found / temporarily_unavailable`) and two dates per fact, read vs. effective (West Kite).
3. **Rank range under unknowns** (best and worst rank if every unknown passes or fails). I found no tool doing this; it is the clearest novelty on offer. [J]
4. **Exclusion tiers as a switch** (NLR reV: open / reference / limited).
5. **Bake aerial chips at build time** from NAIP; never depend on live export at view time.
6. **Keep the stack small**: MapLibre + OpenFreeMap + typed arrays. No DuckDB-wasm, no deck.gl at 47k points.

## 1. Tools

### Public

**EPA RE-Powering Mapper** [F] https://www.epa.gov/re-powering/4-using-mapper-functions , https://www.epa.gov/re-powering/5-data-documentation-mapping-and-screening-criteria-renewable-energy-generation
- First screen: national map with a toolbar; welcome/About panel.
- Requirements: toggleable attribute filters, predefined queries, name/place search, live filtered count.
- Why: screening criteria (resource, acreage, distances) documented on a separate page.
- Imagery: basemap switcher includes aerial. Export: attribute table, 5,000-record cap.
- Unknowns: states it ignores cleanup status, so sites "may or may not have been assessed and/or remediated".
- Bad: screening dates from **August 2021**.
- Copy: named preset queries; the count that updates as filters change.

**EPA Cleanups in My Community** [F] https://www.epa.gov/cleanups/cleanups-my-community
- First screen: choose a state, the nation, or a place; or list by ZIP/city.
- Map views per cleanup program; optional site boundaries, flood, sea-level layers; brownfields detail downloads to spreadsheet.
- Bad [J]: an inventory viewer with no ranking or reuse question.
- Copy: links to its site boundaries.

**EPA Superfund Redevelopment** [F] https://www.epa.gov/superfund-redevelopment
- Reuse economics (2025: 739 non-federal sites in reuse, 10,810 businesses, 233,901 employees), case pages, reports.
- Bad [J]: success stories, not a screen. The "mapper" specifically was not verified.
- Copy: "what already got built on sites like this" next to each reuse type.

**NLR (formerly NREL) reV / Siting Lab** [F/S] https://www.nlr.gov/gis/rev , https://www.nlr.gov/gis/solar-supply-curves
- NREL now publishes as NLR. Siting Lab is the access point for supply curves, exclusion rasters and local ordinance data. [F]
- Supply curves come in three exclusion tiers: Open (physical and protected land only), Reference (default), Limited (most restrictive). [S]
- Sorts developable sites by LCOE and transmission access. [S]
- Bad [J]: built for modellers; gridded outputs, not named sites. SLOPE and the Siting data viewer: [?] (sitinglab.nrel.gov unreachable from here).
- Copy: the three-tier exclusion switch.

**DOE/Argonne Geospatial Energy Mapper** [S] https://gem.anl.gov/tool , https://www.anl.gov/esia/geospatial-energy-mapper
- About 100 criteria; preset models for 40+ infrastructure types; output is a suitability heat map.
- "Analyze an area or corridor" report; static image export.
- Weighting UI, no-data handling: [?] (site returned a bot challenge).
- Bad [J]: heat maps answer "where in general", not "which site and why".
- Copy: one preset per technology, editable.

**DOE/Treasury energy communities** [S] https://home.treasury.gov/policy-issues/tax-policy/data-transparency/energy-communities , https://www.irs.gov/pub/irs-drop/n-26-39.pdf
- Notice 2026-39 (June 2026) is the latest tract/county list; Treasury methodology V3 is dated 2026-06-12.
- energycommunities.gov was unreachable and its FAQ text appears older. Join the notice appendices, and print the list vintage on every flag.

**INL STAND** (advanced nuclear) [S] https://nric.inl.gov/stand-tool/
- Three factor groups: socioeconomics, proximity, safety; multi-objective comparison driven by user priorities.
- Access by request, up to 48 hours. Weight UI: [?].
- Bad: gated.

**ORNL OR-SAGE** [S] https://www.ornl.gov/news/ornl-tool-puts-spotlight-nations-electricity-generation-capacity/
- 100 m cells over CONUS, about 22 exclusion layers, contiguity requirement (one baseline: about 13% of land).
- ORNL's own framing: "This is a screening tool; it does not tell you, go put something here."
- Bad [J]: no public self-serve viewer found.
- Copy: exclusion-then-contiguity logic and that caveat.

**LBNL Queued Up / interconnection maps** [S] https://emp.lbl.gov/queues
- 2026 edition (June 2026, data through 2025); interactive maps, duration and outcome views; data file CC BY 4.0, credit LBNL and GridTracker.
- Bad [J]: queue context is regional or county level; it is not site capacity.

**EIA Energy Atlas** https://atlas.eia.gov/ : page is JS-only; behaviour [?].

**Princeton Net-Zero America / REPEAT** [S] https://netzeroamerica.princeton.edu/ , https://maps.princeton.edu/catalog/princeton-xs55mn54h
- Downloadable candidate-area and exclusion layers with base vs. constrained land-use cases. No interactive REPEAT site map found.

**TNC Clean Energy Compass** (was Site Renewables Right) [F] https://www.nature.org/SiteRenewablesRight
- National map with 100+ datasets on climate, conservation and communities.
- Flags where factors "may warrant additional consideration"; renamed partly because it is not a siting tool [S].
- Copy: "consideration" flags as a class separate from pass/fail.

**RMI landfill solar ("brightfields")** [F] https://rmi.org/insight/the-future-of-landfills-is-bright/
- Report: more than 10,000 closed/inactive landfills. A report, not a tool. WRI brightfields work: [?].

**Center for Community Progress** https://communityprogress.org/ : policy and vacancy resources; no site tool found on the home page.

**States**
- Michigan EGLE: RIDE Mapper of Part 201/213/211 sites plus Inventory of Facilities [F] https://www.michigan.gov/egle/about/organization/remediation-and-redevelopment/brownfields
- NY Build-Ready [S] https://www.nyserda.ny.gov/build-ready : prioritises brownfields, landfills, dormant plants, parking lots; excludes active farmland and sites with private developer interest; public nominations; 17,000+ locations screened (2024 announcement).
- Massachusetts [S] https://www.mass.gov/service-details/find-brownfields-sites : Excel plus GIS map, stated as not comprehensive.
- California CalEnviroScreen [S] https://oehha.ca.gov/calenviroscreen/maps-data : data dictionary documents zeros vs. missing; some tracts get no overall score. EnviroStor: [?] (bot challenge).

**National Zoning Atlas** [F] https://www.zoningatlas.org/how
- 11,000+ jurisdictions published, 200+ regulatory characteristics per district, documented method, "unmapped district" is a logged state.
- Bad [J]: coverage is partial.
- Copy: publish a coverage map for every layer.

### Commercial (public pages only)

**Mordor DCI** [F] https://www.mordorintelligence.com/data-center-intelligence-database/data-center-site-selection (closest model)
- Flow: pin or city with a radius up to 25 km, capacity band and workload preset, up to ten ranked candidates, evidence, download.
- Verdicts: **Go / Conditional / No-go**; 38 layers in five dimensions; presets plus Manual; "Change the preset and the ranking updates. Open any site to see what moved."
- States the limit: proximity "is a screening signal, not proof of capacity".
- Bad: demo/trial gated.

**West Kite** [F] https://westkite.com/
- Sold as a data API with an app; natural language through MCP in ChatGPT/Claude; layer toggles, map, filter, export.
- Each fact can carry publisher, source URL, `observed_at` and `effective_at`.
- Missing is never zero: null plus a reason (`not_covered`, `not_published`, `not_found`, `temporarily_unavailable`).
- Aerial images free; site report $0.02.
- Bad [J]: first screen sells the data index, not an answer.

**Paces** [F/S] https://www.paces.com/ : developer criteria screening; AI agent; MCP connector for Claude/ChatGPT; expert reports "most delivered in five business days". No published ranking method (bad).

**LandGate** [S] https://www.landgate.com/energy-markets/data-centers : 0-100 data center index in free property reports, moratorium layer, natural-language data agent (Feb 2026). Bad: index weighting not published.

**Transect** [S/F] https://www.transect.com/ : upload candidate sites, get environmental/permitting constraints with regulatory explanation and timelines; community sentiment. Bad: price on request. Copy: each constraint says which permit it triggers.

**Pivvot** [F] https://pivvot.com/siting/ : criteria by acreage, infrastructure proximity, ownership; usable acreage after constraints; side-by-side compare and rank; export constraints. Bad: demo-gated.

**PVcase Prospect** [F] https://pvcase.com/prospect : parcel search, buildable area, constraint maps, flood risk, ownership and zoning. Bad [J]: solar-design upsell funnel.

**AOProspect** [S] https://andersonopt-update.netlify.com/blog/siting-capability/ : parcel siting with sub-69 kV line/substation maps. Own site unreachable [?].

**Orennia** [F] https://www.orennia.com/ : buildable areas, injection/withdrawal capacity, queue data, data center siting. UI [?].

**Acres** [F] https://www.acres.com/ : natural-language criteria to matching parcels; one panel per parcel; shareable maps; comps.

**Regrid** [F] https://regrid.com/ : parcels by bulk, feature service, API/tiles, MCP server; paid product, so link out only.

**CoStar LandVision**: access denied [?].

**datacenterHawk** [F] https://www.datacenterhawk.com/ : market analytics, gated. **Baxtel** [F] https://baxtel.com/map : filters by stage, MW and inventory ranges; export menu.

**Cleanview** [F, rendered at 375 px] https://cleanview.co/data-centers
- First screen: headline count, status legend with numbers, state picker, map preview with "Open interactive map".
- Each campus starts from a public filing; sources saved; construction checked against dated satellite images.
- Bad: full per-project data is paid.
- Copy: this first screen almost verbatim.

**Interconnection.fyi** [F, rendered] https://www.interconnection.fyi/
- Count, "data last updated" stamp, chip filters, county map; free table; developer names locked.
- Bad [M]: scrolls sideways at 375 px (document 441 px wide).

**Felt** [F] https://felt.com/ : ask in plain language, get a map. Commercial GIS, not a ranker.

**Overture Explorer** [F, rendered] https://explore.overturemaps.org/ : draggable swipe comparison that works on a phone.

**Google Earth Engine apps** [F] https://developers.google.com/earth-engine/guides/access : needs a registered Cloud project. Not suitable as a public dependency. Environmental Insights and Aurora site tools: not examined.

Camoin and other consultancy "site selection platforms": not examined.

## 2. Patterns

**(a) Funnel / attrition.** I found no verified interactive example. Closest: California Energy Commission screens report area remaining after base exclusions, then land-use screens [S] https://efiling.energy.ca.gov/GetDocument.aspx?tn=246401 ; RE-Powering shows a live filtered count.
Build [J]: horizontal bars, one per check, "46,759 → 12,400 → ...". Split each drop into *failed* (solid) and *unknown* (hatched). Tap a bar to toggle that check or list what it removed.

**(b) Aerial-chip small multiples.** No verified canonical example. Cleanview shows dated imagery per large campus [F]; GEM tracker pages lead with a plant photo [F].
Build [J]: 2-column grid at 375 px, 4:3 chips, identical ground scale on every chip (say 1 km wide) with a scale bar and capture year, boundary or point drawn as SVG over the image.

**(c) Multi-criteria comparison.** LineUp: stacked bars per criterion with adjustable weights and slope graphs between two rankings [F/S] https://lineup.js.org/ , paper https://sci.utah.edu/~vdl/papers/2013_infovis_lineup.pdf . Datawrapper range plots: https://www.datawrapper.de/docs/how-to-create-a-range-plot
On phones [J]: skip parallel coordinates. One strip per criterion: all matching sites as ticks, 2-3 selected sites as labelled dots, threshold line, separate "unknown" bin at the end. LineUp's library is desktop-first [J]; copy the encoding, not the code.

**(d) Before/after.** Esri Wayback [F, rendered]: dated version list on a mini timeline with "Only versions with local changes" https://livingatlas.arcgis.com/wayback/ . Google Timelapse https://earthengine.google.com/timelapse/ . Overture's swipe handle. NAIP on Planetary Computer has multiple years per site (2022 and 2024 confirmed for one Kentucky point) [M], so two baked chips and a swipe cost about 2x one chip. Link out to Wayback; do not embed it (section 3).

**(e) 3D terrain in MapLibre.** Official example https://maplibre.org/maplibre-gl-js/docs/examples/3d-terrain/ uses `raster-dem` from `https://tiles.mapterhorn.com/tilejson.json` (terrarium, 512 px webp, no key, attribution "© Mapterhorn") [F].
- AWS `elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`: CORS `*`, Range OK, z15 exists, a sample z12 tile 105 KB [M]. Attribution list: https://github.com/tilezen/joerd/blob/master/docs/attribution.md
- One Mapterhorn z10 tile: 143 KB [M].
- USGS 3DEP is public domain ("free of charge and without use restrictions") https://www.usgs.gov/3d-elevation-program
- Self-hosting is not viable on Pages: CONUS Mapterhorn extract is **1.6 GB at z10, 18 GB at z12** [M].
- Phone rules [J, test on device]: 3D only on the single-site view and behind a tap; DEM `maxzoom` 13; pitch at most 60; exaggeration 1-1.5; cap `pixelRatio` at 2; `map.remove()` on close. Most industrial sites are flat, so 3D is a minor feature here.

**(f) Basemaps without a tile server.**
- **GitHub Pages honours Range** [M]: `206`, `Accept-Ranges: bytes`, CORS `*`. With `Accept-Encoding: gzip` it returns ranges over the *gzipped* bytes; the Fetch standard makes browsers send `identity` on Range requests, but test with curl accordingly.
- Pages also gzips `application/octet-stream` (no brotli seen) and sends `cache-control: max-age=600` [M].
- Limits [F]: published site at most 1 GB, 100 GB/month soft bandwidth, 10-minute deploy, 10 builds/hour soft. https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits . Git's 100 MiB per-file limit also applies [?, not re-checked].
- **Protomaps CONUS extract sizes** [M, `pmtiles extract --dry-run`, build 20261226, bbox -125,24.4,-66.9,49.4]:

| max zoom | 6 | 8 | 10 | 11 | 12 | 14 | 15 |
|---|---|---|---|---|---|---|---|
| size | 4.7 MB | 54 MB | 388 MB | 842 MB | 1.9 GB | 8.9 GB | 19 GB |

 Planet is about 140 GB; hotlinking is discouraged; ODbL produced work, credit OpenStreetMap. https://docs.protomaps.com/basemaps/downloads
- **OpenFreeMap** [F] https://openfreemap.org/ : "no limits on the number of map views or requests", no key or cookies, commercial use allowed, attribution "OpenFreeMap © OpenMapTiles Data from OpenStreetMap" required, AS-IS and may stop (https://openfreemap.org/tos/).
- Stadia and MapTiler need keys [?, not re-checked].
- Recommendation [J]: OpenFreeMap (restyled Positron/dark) for detail; a z0-6 PMTiles (4.7 MB) or the existing state polygons as offline fallback.

**(g) ~47k points on phones.**
- deck.gl: ScatterplotLayer 60 FPS to about 1M points on a 2015 MacBook Pro; mobile loads much slower https://deck.gl/docs/developer-guide/performance
- MapLibre guide: cluster, `maxzoom` about 12 on GeoJSON sources, allow overlap, simple styles https://maplibre.org/maplibre-gl-js/docs/guides/large-data/
- Gzipped, minified, measured: MapLibre 6.23.1 main 263 KB + worker 147 KB; deck.gl (core, layers, mapbox overlay) 564 KB; h3-js 63 KB; supercluster 4 KB; pmtiles 7 KB; Leaflet 42 KB.
- Plan [J]: MapLibre `circle` layer only. Low zoom: counts per H3 cell (or county) precomputed at build time; points from about z6-7. No deck.gl. Frame rates for MapLibre with 47k points are [?]; test on a mid-range Android.

**(h) Data delivery** [M on this repo's 46,759 sites, 15 numeric columns: lat, lon, acreage, distances, kV, MW]:

| encoding | raw | compressed |
|---|---|---|
| JSON array of objects | 14.8 MB | 1.27 MB gz |
| JSON columnar | 3.69 MB | 899 KB gz |
| Arrow IPC float32 | 2.88 MB | 749 KB gz |
| Parquet float32 (zstd / gzip) | n/a | 959 / 863 KB |
| int32/uint16 typed arrays | 1.59 MB | 756 KB gz |
| **typed arrays, spatially sorted, byte-shuffled** | 1.59 MB | **529 KB gz** |
| names + city + state (JSON) | 2.10 MB | 538 KB gz |

- Current `infra-proximity-core.json` is 17.4 MB raw.
- Reader costs gzipped [M]: hyparquet 19 KB, FlatGeobuf 31 KB, apache-arrow 50 KB, parquet-wasm 1.67 MB (wasm), **DuckDB-wasm 8.1 MB** (eh build, before JS or extensions). Published DuckDB-wasm mobile cold-start timings: none found.
- Do [J]: one `.bin` plus a small JSON header (column, type, scale, null sentinel). Sentinel 65535 = unknown, with a parallel reason byte. Load names lazily or by state shard.

**(i) "Why this result".**
- DCI verdict, supporting and weakening factors, "what moved".
- LineUp contribution bars.
- CWTS Leiden Ranking: bootstrap 95% **stability intervals** beside each value, with a warning not to read them as significance tests [S] https://www.leidenranking.com/information/indicators
- FiveThirtyEight's forecast pages now redirect to ABC News [M]; do not cite them as a live example.
- Build [J]: per site, a row of check pills (pass, fail, unknown), each opening value, threshold, source, date. Show "Rank 14 (could be 6-210 once unknowns are resolved)". Add "what would change the verdict" (nearest threshold miss) and "how many weight/threshold variants keep it in the top 50".

**(j) Missing data.**
- West Kite's reason codes.
- National Zoning Atlas logs unmapped districts.
- Datawrapper pattern fills for incomplete regions https://www.datawrapper.de/docs/pattern-overlay-in-choropleth-maps
- Rules [J]: unknown is hatched or hollow, never zero or bottom of a colour ramp; distinguish "not collected", "source doesn't publish", "outside coverage", "not applicable"; every filter shows "+N unknown" with an include toggle.

## 3. Imagery licensing

**USDA NAIP / USGS National Map** [F] https://www.usgs.gov/faqs/what-are-terms-uselicensing-map-services-and-data-national-map
> "Map services and data downloaded from The National Map are free and in the public domain. There are no restrictions; however, we request that the following acknowledgment statement ... 'Map services and data available from U.S. Geological Survey, National Geospatial Program.'"
- `basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}`: CORS `*`, one-day cache, visible to 1:9,028 (about z16) [M].
- `imagery.nationalmap.gov/.../USGSNAIPPlus/ImageServer/exportImage`: works without a key but was **slow and unreliable today: 10-28 s, one 504 of three, service JSON also 504** [M]. Use for builds with retries, not at view time.
- NAIP Plus fills gaps with partner high-resolution orthoimagery [S]; check terms for non-NAIP areas (notably AK, HI).

**USGS 3DEP** [F]: "All 3DEP products are available free of charge and without use restrictions." https://www.usgs.gov/3d-elevation-program

**Esri World Imagery / Wayback: do not build on it.**
- Esri's ArcGIS Online FAQ (updated 2025-04-21) [F] https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf : use is "Use with Esri software and comply with its terms of use. If you do not have Esri software, you must purchase an ArcGIS Online subscription." And "YOU MAY NOT Systematically harvest basemap tiles ... Redistribute basemap tiles / Download, redistribute or self-host any content hosted by Esri."
- Item licence [F]: "licensed under the Esri Master License Agreement ... This layer is not intended to be used to export tiles for offline."
- Tiles still answer anonymously today (World_Imagery and Wayback) [M]; that is not permission. So: no baked chips, no keyless embed; a "View history in Wayback" link is fine. A keyed ArcGIS Location Platform account is the licensed route (terms [?]).

**Sentinel-2** [F] https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice
> "users shall have a free, full and open access to Copernicus Sentinel Data" for "reproduction; distribution; communication to the public; adaptation..."
Credit "Copernicus Sentinel data [Year]" (modified data needs the "modified" notice). 10 m pixels: too coarse for site chips [J].

**EOX s2cloudless** [F] https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml
- CC BY 4.0: **2016** (`s2cloudless_3857`) and **2017**.
- CC BY-NC-SA 4.0: **2018 through 2025**.

**Microsoft Planetary Computer NAIP**
- Anonymous SAS token from `/api/sas/v1/token/naip` [M]; STAC search and `/api/data/v1/item/bbox/...` crops work with no key: a 480x384 JPEG was 52 KB in 0.9 s [M].
- Collection metadata says `license: "proprietary"` [M], despite NAIP being USDA imagery. The terms page is JS-only [?]. No published SLA or rate limit found. Use it at build time, credit USDA NAIP, and do not hotlink in production [J].

**Keys required:** Google Maps Static ("you need an API key" and billing) [F] https://developers.google.com/maps/documentation/maps-static/start ; Mapbox Static Images (`access_token` required, logo and attribution) [F] https://docs.mapbox.com/api/maps/static-images/ ; Earth Engine (registered Cloud project) [F].

**Mapterhorn Imagery** also exists (PMTiles/XYZ, keyless) [F] https://mapterhorn.com/data-access/ ; its US sources and licences were not verified [?].

### Recommended stack
1. Chips: NAIP, fetched at build time (Planetary Computer, USGS export as fallback), encoded AVIF.
2. Pan/zoom aerial: USGSImageryOnly tiles.
3. Terrain: Mapterhorn or AWS terrarium.
4. History: two NAIP years for top sites; outbound Wayback link.
- Credit line: "Aerial imagery: USDA NAIP ({year}). Map services and data available from U.S. Geological Survey, National Geospatial Program." Add "© OpenMapTiles, data © OpenStreetMap contributors, OpenFreeMap" and the terrain credit.

### Chip storage budget [M, 10 random Superfund sites, about 1 km wide]

| chip | WebP q60 | AVIF q45 | x46,759 (AVIF) |
|---|---|---|---|
| 640x480 | 55 KB | 28 KB | 1.32 GB |
| 400x300 | 23 KB | 12 KB | 0.56 GB |
| 240x180 | 9 KB | 5 KB | 0.22 GB |

Pages caps the site at 1 GB. Options [J]: 400x300 for the top 5,000 per union of screens (about 60 MB) plus 240x180 for the rest (about 0.2 GB); or a separate Pages repo / object store for chips. Keep binaries out of the main git history. Fetching 46,759 chips from a free service needs rate limiting and caching.

## 4. Visual language

### Reference sites (rendered at 375x740 today unless noted)
1. **Cleanview** https://cleanview.co/data-centers : Metric, 19 px body, 32 px bold H1, white. Numbers are bold inside sentences; status dots double as legend and table; one column.
2. **Climate TRACE** https://climatetrace.org/explore : APK Protocol; map as background, one search box, "Try searching" chips, two large entry cards. Weakness: cookie sheet covers the lower third.
3. **Carbon Mapper** https://data.carbonmapper.org/ : Graphik; header carries two live totals (plumes, sources); bottom tab bar (Map, Filters, Search) puts controls in thumb reach. Weakness: terms modal before first use.
4. **Felt** https://felt.com/ : GT Alpina serif headlines on warm off-white (rgb 244,242,234), mono coordinate/scale strip on top, single accent. Marketing page, not the app.
5. **Esri Wayback** https://livingatlas.arcgis.com/wayback/ : year timeline above a date list; dark panel makes imagery read. Weakness: the panel covers most of the phone map.

Also worth a look: **Protomaps** https://protomaps.com (Figtree, 48 px centred headline, one button), **Overture Explorer** (TikTok Sans, swipe compare), **Mapterhorn** (Source Serif 4 body), **The Pudding** (Gooper serif, issue numbers and dates as typographic furniture). Reuters and FT Graphics blocked the headless browser, so their layouts are [?].

### Typefaces (all OFL-1.1; Latin-subset woff2 sizes [M] from Fontsource packages)

| face | static 400 / 600 / 700 | variable (wght) | role |
|---|---|---|---|
| **Overpass** + Overpass Mono | 17.0 / 17.6 / 17.6 KB; mono 13 KB | 39.9 KB; mono 22.4 KB | highway-sign lineage; UI and figures |
| **National Park** | 15.3 / 15.9 / 16.1 KB | 39.6 KB | display headings, trail-sign character |
| **Atkinson Hyperlegible Next** + Mono | 11.5 / 12.1 / 12.1 KB; mono 9.4 KB | 33.3 KB; mono 17.1 KB | most legible small text; smallest |
| **Archivo** | 15.5 / 14.3 / 15.4 KB | 38.6 KB (wdth axis file 103 KB) | condensed table headers via width |
| **B612** + B612 Mono | 400: 20.8 KB, 700: 12.9 KB; mono 18.8 KB (no 600) | none | cockpit-display design, instrument feel |
| **Martian Mono** | 9.5 / 9.9 / 9.8 KB | 22.4 KB (wdth 37.8 KB) | data labels, coordinates |

Download: `npm i @fontsource/<name>` or `@fontsource-variable/<name>` (https://fontsource.org), or https://fonts.google.com . Self-host; no runtime Google Fonts request.
Suggestion [J]: Atkinson Hyperlegible Next for text, its Mono for numbers, National Park for headings: 400+700 text, 400 mono and one heading weight is about 50 KB. Check tabular figures in each face before committing [?].

## 5. A first screen that follows from this [J]
- One question ("What do you want to build?") with reuse-type chips.
- A live funnel showing pass, fail and unknown.
- A 2-column grid of aerial chips with verdict and check pills.
- Map as a second tab with a bottom bar.
- Site page: chip or swipe, checks with sources and dates, rank range, "what would change this".
- Natural language: a static site has no model. Publish clean JSON and `llms.txt` (and optionally URL-encoded queries) so users' own assistants can query it; a deterministic phrase parser ("solar over 50 acres in Ohio") covers the common cases.
