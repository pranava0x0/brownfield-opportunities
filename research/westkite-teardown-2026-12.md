# West Kite and the "oil-screen" demo: teardown (researched 2026-12-27)

Marks: [docs] = stated by West Kite; [video] = read off the post's video frames; [tested] = my own request; [inferred] = my reading.

## 1. Is the code public?

No oil-screen code found.
- GitHub org https://github.com/west-kite-org has 3 public repos: `west-kite-mcp` (connection metadata for the hosted MCP at https://app.westkite.com/mcp, 12 tools), `cursor-plugin` (one SKILL.md), `.github`. None has screening code. GitHub repo search for `"oil-screen" west kite`: 0 results.
- npm `westkite` 0.2.1 (created 2026-11-08; maintainer dhruvsyam): 4 files (package.json, README, bin/wk.mjs, dist/cli.mjs). A generic CLI; no oil or screen script.
- West Kite's docs, llms.txt and blog index list no cookbook or example repo for it. The closest is https://westkite.com/blog/ai-site-screening.md (prompts, not code).
- Third-party users of the API exist (github.com/PersiaF04/witness, a hackathon PR in TamiOkubote/FDE-Algosoup...), unrelated to oil screening. Web search also showed a sibling demo (rare-earth sites) via https://agihunt.info/en/p/1a2b2cfba4db7de39dae8e4626c (page itself returned 403; only the search summary).
- X replies/quotes: not retrievable (fxtwitter returns only the post). So I cannot rule out a gist linked in a reply.

Likely [inferred]: Opus wrote a throwaway script plus renderer in the session; the video is its replay.

### Reconstructed approach
Stage 1, "where is the oil" [video]
- Layer `oil_gas_production_density` (USGS two-mile squares; fields oil_barrels_all_years, gas_mcf_all_years, water_*, *_2020, first_year, last_year) [tested catalog]. Underlying: https://www.sciencebase.gov/catalog/item/632b67a5d34e900e86c509ce, output through 2022-09-01.
- 88,205 squares painted as a US heat map; 70 "fields" chosen (one county + lon,lat each), marked as white dots while 4 workers call `GET /v1/find/oil_gas_production_density near=lon,lat` and print oil bbl, gas mcf, year range.
- How the 70 were picked is not shown [inferred: top clusters of squares].

Stage 2, "what is open" [video]
- Per field: `GET /v1/find/federal_oil_gas_leases geometry=true` and `GET /v1/lookup types=surface_management,protected_land`. (`geometry=true` does not appear in the public docs I searched.)
- Unit: PLSS section ("22 T31S R23E", acres). 358 squares, about 5 per field. The section polygons presumably come from `survey_sections_west` (BLM CadNSDI) [inferred; that call is not on screen].
- Per section: leased % = share of the section covered by lease polygons [inferred from the values 0, 25, 29, 50, 64, 69, 100]; surface manager(s) as codes (BLM, USFS, PVT, ST, UND, mixed like BLM/PVT).
- Verdicts, inferred rule order that fits every visible row:
  1. leased share of about 25% or more -> `leased` (red), whatever the manager
  2. else protected -> `protected` (blue)
  3. else surface is only BLM or only USFS -> `open` (green)
  4. else (PVT, UND, mixed) -> `skip` (dark)
  Behaviour for 1-24% leased is never shown.
- Final counters: 358 squares, 130 leased, 53 open.

Stage 3 [video]: four picks, one per state (Kern CA 33 T32S R23E 349 ac; Natrona WY 6 T40N R78W 465 ac; McKenzie ND 3 T147N R101W 308 ac USFS; Rio Blanco CO 21 T2N R103W 640 ac), all 0% leased, each with "oil next to it N bbl" (the apparent ranking key).

Rendering [video + inferred]: four viewports of tilted 3D terrain with aerial imagery, section polygons filled by verdict, the unit being evaluated outlined in the worker's colour, winners outlined thick white. Credit "imagery usda, usgs" [inferred: NAIP draped on USGS 3DEP elevation]. This is custom rendering; West Kite's image endpoint returns flat per-property JPEGs.

Caveats on the demo itself [inferred]: "open" means only "no in-force federal lease in this layer". It does not check mineral estate ownership (surface manager is not mineral owner; BLM's layer says it is not a title record), BLM land-use-plan closures or stipulations, or nomination eligibility. Lease shapes come from legal descriptions and can cover whole quarter sections [docs catalog].

## 2. API design

Base https://api.westkite.com/v1. Docs: https://westkite.com/docs/llms.txt, OpenAPI https://api.westkite.com/v1/openapi.json.

- `find/{type}`: list records or features, with repeatable `where=field op value` (incl. `is known` / `is unknown`), `in`, `near`+`radius_mi` (0.05-31), `within` bbox or GeoJSON polygon, `sort`, `cursor`, `count=true` (free), `group_by`, `stats`. $1 per 1,000 rows. https://westkite.com/docs/api/find.md
- `lookup?types=a,b,c`: what is true at one point/property. Infrastructure types give nearest feature + distance_m + direction; map types give covering features; screening types give findings with tone good/neutral/bad. $0.001 per type that found something. https://westkite.com/docs/api/lookup.md
- `reports/site`: environmental, hazards, incentives, buildability, location; each with a one-line answer, tone good/neutral/watch/bad, findings with sourceId. "A screen, not a Phase I". https://westkite.com/docs/api/reports.md
- `catalog`, `catalog/{type}`, `coverage`, `sources`, `sources/{id}`: free.

Full catalog [tested]: 647 types = 570 map, 28 screening, 27 infrastructure, 22 records; 625 answer lookup, 569 answer find. Local copy: scratchpad/wk/types.txt. Infrastructure types: substations, transmission_lines, power_plants, electric_utilities, power_capacity, interconnection_queues, gas_pipelines, gas_utilities, water_systems, sewer_service, wastewater_plants, local_roads, highways, interstates, highway_ramps, truck_routes, rail_lines, rail_sidings, rail_crossings, intermodal_terminals, airports, ports, obstructions, elevation, places. Screening: flood_zones, opportunity_zones, nmtc_tracts, lihtc_tracts, hubzones, enterprise_zones, wetlands, protected_land, soils, slope, wildfire, natural_hazard_risk, sea_level_rise, contaminated_sites, parcel_slope. Records include properties, sales, permits, loans, establishments, data_center_sites, data_centers, data_center_moratoriums.

Source catalog [tested, `sources?format=csv`, 4.7 MB]: 6,860 sources; 4,772 Served, 1,483 Registered not loaded, 580 Not covered, 25 Held. Columns: id,status,reason,name,publisher,url,provides,datasets,coverage,states,counties,method,delivery,cadence,licence_status,licence,terms,redistribution,attribution,rights_record,last_loaded_at,last_release,records,last_checked_at,last_run_verdict,last_success_at. Local copy: scratchpad/wk/sources.csv. It is effectively a free directory of public ArcGIS/Socrata endpoints. Check West Kite's site terms before bulk reuse of the directory itself; the underlying endpoints are the publishers'.

Envelope [docs]: `{data, missing:[{field,reason,note}], billing, request_id}`. Missing reasons: not_covered, not_published, not_on_record, not_found, temporarily_unavailable. "West Kite never fills a gap with a guess or a zero." Sources ride in `data.sources[]` with the list of `fields` each one supplied, or per-result `source {id, publisher, vintage}`.

Gap disclosure examples [docs]: coverage gives `field_share` per county and `field_gaps` with reason and check date; layers not served because of terms are listed; "Not available, never none"; researched lists say "No action listed means none recorded as of checked_on, not none."

Aerial photos [docs https://westkite.com/docs/api/images.md]: free JPEG of a parcel with outline, 256-1024 px, `year=` for past years, headers X-Imagery-Source/Year/Credit/License; USDA NAIP back to 2004 (via https://imagery.geoplatform.gov/iipp/rest/services/NAIP/...), plus state/county orthos, NYC to 1924. Street photos from Mapillary/Panoramax (CC BY-SA).

Land change [docs https://westkite.com/docs/api/properties.md#land]: per parcel per year 2017-2025, shares of built/bare/trees/grass_shrub/crops/water, from Google DeepMind AlphaEarth Satellite Embedding (10 m) with a model trained on ESA WorldCover, parcel shrunk 5 m inward; change.type cleared/built/demolished/redeveloped/revegetated/other, year, acres, confidence high/medium, `unavailable` under about 0.5 ac. A change must persist beyond one year and stand out from similar nearby land.

## 3. Public sources to pull directly (from their source catalog / docs)

| Topic | Source | URL |
|---|---|---|
| Transmission lines | HIFLD, archived in Esri Living Atlas | https://www.arcgis.com/home/item.html?id=d4090758322c4d32a4cd002ffaa0aa12 |
| Electric service territories | HIFLD / EIA-861 | https://www.arcgis.com/home/item.html?id=1e032cf90de6469ca1499bf50c60d744 |
| Substations, transformers | OpenStreetMap via Overture | https://docs.overturemaps.org/guides/base/ |
| Plants operating/planned/retiring | EIA-860M (also PUDL) | https://www.eia.gov/electricity/data/eia860m/ |
| Plant output | EIA-923 | https://www.eia.gov/electricity/data/eia923/ |
| Hourly grid demand | EIA-930 | https://www.eia.gov/electricity/gridmonitor/about |
| Queues by county | LBNL Queued Up | https://emp.lbl.gov/queues |
| Gas pipelines | EIA | https://www.arcgis.com/home/item.html?id=9833ca6c8103490b8ad145a30f0522ee |
| Gas compressors | HIFLD | https://services5.arcgis.com/HDRa0B57OVrv2E1q/arcgis/rest/services/Natural_Gas_Compressor_Stations/FeatureServer/0 |
| ISO/RTO regions | HIFLD via PNNL | https://services8.arcgis.com/Rl9BjEMrBgxxeBfh/arcgis/rest/services/Independent_System_Operator/FeatureServer/0 |
| Large-load tariffs | state utility commissions (their compilation; per-row links) | catalog type large_load_tariffs |
| Data centers (buildings) | OpenStreetMap/Overpass (ODbL) | https://overpass-api.de/api/interpreter |
| AI campuses | Epoch AI | https://epoch.ai/data/ai-data-centers |
| Projected DC sites | PNNL IM3 v1.1 | https://doi.org/10.57931/3020186 |
| DC moratoriums | West Kite's own research (no public upstream named; per-action links). Public alternatives are my suggestion, not theirs | catalog type data_center_moratoriums |
| Local solar / wind ordinances | INFRA-COMPASS (NLR) | https://data.openei.org/submissions/8602 and /8519 |
| Zoning | 578 per-city/county layers, plus state atlases (WA Zoning Atlas, MAPC, etc.) | rows with datasets=zoning-districts in sources.csv |
| Parcels | 1,659 county/state layers | rows with datasets=parcel-map |
| Flood | FEMA NFHL | https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28 |
| Wetlands | USFWS NWI | https://www.fws.gov/program/national-wetlands-inventory |
| Wildfire | USFS Wildfire Hazard Potential | https://research.fs.usda.gov/firelab/products/dataandtools/wildfire-hazard-potential |
| Seismic | USGS ASCE 7-22 design web service | https://www.usgs.gov/programs/earthquake-hazards/seismic-design-web-services |
| Ground subsidence | NASA OPERA DISP-S1 | https://doi.org/10.5067/SNWG/OPL3DISPS1-V1 |
| Water stress / use | WRI Aqueduct 4.0; USGS NWAA HUC12 | https://www.wri.org/data/aqueduct-global-maps-40-data ; https://water.usgs.gov/nwaa-data/ |
| Protected land | USGS PAD-US | https://www.usgs.gov/programs/gap-analysis-project/science/pad-us-data-overview |
| Surface management | BLM SMA | https://gbp-blm-egis.hub.arcgis.com/datasets/blm-national-surface-management-agency-area-polygons-national-geospatial-data-asset-ngda |
| PLSS sections | BLM CadNSDI | https://gis.blm.gov/arcgis/rest/services/Cadastral/BLM_Natl_PLSS_CadNSDI/MapServer |
| Oil/gas leases | BLM MLRS | https://www.arcgis.com/home/item.html?id=ce26353f9cf74439b3619b5b410505e2 |
| Superfund boundaries | EPA NPL | https://www.arcgis.com/home/item.html?id=d6e1591d9a424f1fa6d95a02095a06d7 |
| Superfund institutional controls | EPA | https://www.arcgis.com/home/item.html?id=27cd1f0c43904460b27e9ab21449519b |
| Brownfields grant areas | EPA | https://www.arcgis.com/home/item.html?id=721205994714418da71ef3cfd01ab02e |
| Solar screening of contaminated sites | EPA RE-Powering | https://www.epa.gov/re-powering |
| Landfills | EPA LMOP | https://www.arcgis.com/home/item.html?id=ea5b52b8ac864cbabc57143b7a1f012e |
| Rail | FRA North American Rail Network (NTAD) | https://www.bts.gov/ntad |
| Land cover | USFS LCMS; USGS Annual NLCD impervious | https://data.fs.usda.gov/geodata/rastergateway/LCMS/ ; https://www.mrlc.gov/data/project/annual-nlcd |
| Aerial imagery | USDA NAIP ImageServer (public domain) | https://imagery.geoplatform.gov/iipp/rest/services/NAIP/NAIP_plus/ImageServer |

[tested] NAIP `exportImage` for bbox -94.86,36.945,-94.84,36.955 (Tar Creek OK) returned a 768x480 JPEG, no key, CORS allowed, `cache-control: max-age=43200`; mine-waste areas clearly visible. Terrain tiles https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png return `Access-Control-Allow-Origin: *` (my suggestion, not named by West Kite).

## 4. Keyless API, as tested (9 calls to api.westkite.com, no sign-up, nothing personal sent)

Keyless works for search, properties (basic), find counts, coverage, catalog, sources. 20/min, 100/day. `lookup` and `reports` need a key.

`GET /v1/properties?lat=36.95&lng=-94.85` (Tar Creek) -> 404
```json
{"error":{"code":"not_found","message":"No property is on record at this point.","retryable":false,"docs_url":"https://westkite.com/docs/api/errors#not_found"},"request_id":"req_ebfd00135a694cbfa30b17a4ff3d0bc0"}
```
`GET /v1/lookup?lat=36.95&lng=-94.85&types=flood_zones,protected_land` -> 401 `invalid_key`, with a `keyless` block listing the calls that work without a key.

`GET /v1/coverage?county=40115` (Ottawa Co OK) -> `{"data":{"summary":{"counties":0,"properties":0},"counties":[],"note":"A county not listed is not covered yet. ..."}}`. So West Kite has no parcel records for Tar Creek's county.

`GET /v1/properties?address=550 Madison Ave, New York NY` -> 200 (trimmed)
```json
{"resolved":{"property_id":"property:08cdd01c-64d6-8ed2-b7b8-8158ccadf8a0","address":"550 MADISON AVENUE","point":{"lat":40.761467,"lng":-73.97351},"exact":true},
 "property":{"property_type":"Office","building_sqft":685125,"lot_sqft":39371,"year_built":1984,"zoning_code":"C5-3","flood_zone":"X (minimal)","last_sale_date":"2016-05-26","last_sale_price":1400000000},
 "sources":[{"id":"ny-canonical-parcels-v1","name":"New York City property records (MapPLUTO, Department of Finance rolls and sales, ACRIS deeds)","publisher":"City of New York, NYC Open Data","url":"https://opendata.cityofnewyork.us/","licence":"Open, with attribution","credit":"...","fields":["address","city","apn","property_type","subtype","building_sqft","lot_sqft","year_built","stories","units","zoning_code"]}]}
```

## 5. Ten ideas for the atlas, ranked

1. Verdict imagery per site: NAIP draped on terrain (MapLibre raster + raster-dem), site boundary and nearby parcels filled by verdict. Start with the top N per screen; pre-render a small WebP thumbnail per top site, lazy-load live view on demand. Show flight year and credit on every image.
2. Visible funnel per screen: "46,759 -> has boundary/acreage -> passes land -> passes power -> passes water -> N", each stage clickable, with separate counts for fail vs unknown. Their counters ("358 squares, 130 leased, 53 open") are what make the result believable.
3. One verdict word per unit with a fixed colour and a stated first-failing reason (pass / fails: no 230 kV in 5 mi / unknown: no acreage / excluded: protected). Same colour in map fill, list row and card.
4. A "top 4, different states" answer block at the head of each screen, each with three facts and the tie-breaker value spelled out, the way the demo ends.
5. Typed gaps: replace bare nulls with not_covered / not_published / not_on_record / temporarily_unavailable, emitted in the data and shown in the UI. Fits the existing "null is never a pass" rule and adds the why.
6. Public source catalog file (data/sources.json) with publisher, URL, licence, cadence, last_loaded, record count and status including "not covered" and "held", rendered as a page. Each fact references a source id and the list of fields it supplied.
7. Static "API": /api/site/<id>.json (facts + source ids + verdicts per use + missing[]), /api/screens/<use>.json, /api/catalog.json, per-state shards; plus llms.txt linking .md mirrors of methods and site pages. No server needed on GitHub Pages; also cuts first-load payload.
8. Land change since 2017 per site (cleared/built/demolished/redeveloped) as a "still vacant?" check, with a strip of yearly imagery. Public route: NAIP vintages or Annual NLCD first; AlphaEarth embeddings needs an offline Earth Engine-style pipeline and its own licence review.
9. New screen inputs their catalog points to with public upstreams: data-center moratoriums, local solar/wind ordinances (INFRA-COMPASS), large-load tariffs, LBNL county queue, Superfund institutional controls, OPERA subsidence, PAD-US.
10. "Why not" replay and shareable screen recipe: a small text rule set (the screen as `where` clauses) in the URL, with a CLI (the repo already has scripts/screen.js) that reproduces the same funnel, so an agent can run "screen these, list unknown as unknown, never clear".

Do not copy: a green verdict built from one layer's absence (their "open" lacks mineral title and plan closures). Label an atlas pass as "passes the checks run", and list checks not run.
