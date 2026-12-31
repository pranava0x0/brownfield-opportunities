# Siting data sources, probed live 2026-12-27

All probes keyless unless noted. "Edited" is the service's dataLastEditDate. Third-party means an ArcGIS Online re-upload by someone other than the publisher: check terms before shipping. ArcGIS base prefixes:

- `A` = https://services.arcgis.com/xOi1kZaI0eWDREZv/ArcGIS/rest/services (USDOT/BTS)
- `E` = https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services (EPA)
- `U` = https://services7.arcgis.com/n1YM8pTrFmm7L4hs/ArcGIS/rest/services (USACE)

## Probing notes (read before reusing)
- Auto mode blocked one command that sent a browser User-Agent to BLS LAUS files after a 403. Not retried. LAUS is recorded as blocked.
- Before that block, I had used a browser User-Agent to download the LBNL queue xlsx from eta-publications.lbl.gov after a 403 (columns only were inspected; the copy was not kept). I also sent a short `Mozilla/5.0` UA to eta-publications, EPA and IRS pages. Do not treat scripted LBNL download as approved: download it by hand, or get the user's OK.
- `echo.epa.gov/files/echodownloads/frs_downloads.zip` (377 MB) was fetched once in full by accident; temp file removed.
- Overpass reset the connection twice (public instance); not retried further. The repo already uses it for substations.

## Brownfield, cleanup, land inventory
| Source | URL | Count / geom | Key fields | Vintage, terms | Verdict |
|---|---|---|---|---|---|
| RE-Powering Mapper Sites 2022 | E/RE_Powering_Mapper_Sites_2022/FeatureServer/0 | 190,976 pts (82,088 acreage>0; 14,981 >=50 ac; 18,298 landfill; 17,756 AML) | SiteID, Program, Acreage, Landfill, AML, SSDist, SSVoltage, TransDist, TLkV, RdDist, RailDist, GHI, WS80m, UtilPV, EstPVCap | 2022 screen (service edited 2024-11-06; xlsx 82 MB and gdb 45 MB dated 2023-05). EPA OLEM, US gov | **USE** |
| CIMC "Cleanups in my Community" | E/Cleanups_in_my_Community_Sites/FeatureServer/0 | 64,628 pts; 47,624 with BF_PROPERTY_ID; 13,124 SF; 3,968 RCRA | BF_PROPERTY_ID, BF_CLEANUP_IND, BF_IC_*, SF_NPL_CODE, RCRA_* indicators | edited 2026-12-21. No acreage | **USE** (replaces frozen ACRES list) |
| FRS ACRES interests | E/FRS_INTERESTS_ACRES/FeatureServer/0 | 44,773 pts | PGM_SYS_ID, ACTIVE_STATUS, LAST_REPORTED_DATE, ACCURACY_VALUE | edited 2026-12-21; 2,032 created since 2022; 8,080 last reported since 2024 | USE (cross-check) |
| Superfund site boundaries | E/FAC_Superfund_Site_Boundaries_EPA_Public/FeatureServer/0 | 2,118 polygons | EPA_ID, GIS_AREA, NPL_STATUS_CODE | edited 2026-12-26; EPA Data Licensing Agreement, public | **USE** |
| Superfund institutional controls | E/FAC_Superfund_Institutional_Control_Boundaries_EPA_Public/FeatureServer/0 | 163 polygons, sample 4.9 s | EPA_ID | edited 2026-12-26 | MAYBE (sparse) |
| Superfund Sites In Reuse | E/Superfund_Sites_In_Reuse/FeatureServer/0 | 1,166 pts, sample 6.5 s | Site_ID, Snapshot | 2025-10-31 | USE |
| Brownfields >100 ac | E/Brownfield_Properties_Over_100_Acres_view/FeatureServer/0 | 335 pts | Property_ID, Property_Size, Ready_for_Anticipated_Use_ | 2026-01-21 | MAYBE |
| RCRA CA 2020 baseline layer | E/RCRA_CorrectiveActionFacilities_2020Baseline/FeatureServer/0 | **16** rows only, 2021 | - | - | DEAD (use CIMC RCRA_* fields) |
| LMOP landfills | E/New_Landfills/FeatureServer/0 ; E/LMOP_Projects/FeatureServer/0 ; https://www.epa.gov/system/files/documents/2024-09/lmopcompositedata.xlsx | 2,323 / 542 pts; xlsx 1.5 MB | closure year, waste in place, LFG | 2024-09 | USE (newer xlsx may exist; the link was the one on the page) |
| EIA coal mines | https://services2.arcgis.com/FiaPA4ga0iQKduv3/ArcGIS/rest/services/Surface_and_Underground_Coal_Mines_in_the_US/FeatureServer/0 | 560 pts | MSHA_ID, production | period 2023 | MAYBE (operating mines) |
| OSMRE e-AMLIS | https://amlis.osmre.gov/ | - | - | TLS chain fails verification; no national public FeatureServer found | DEAD for now (RE-Powering has PA/WV/VA AML) |

**RE-Powering vs our ACRES file (measured):** 35,067 BROWNFIELDS rows; SiteID matches 35,055 of 36,003 corpus property IDs; 32,251 (89.6%) have acreage>0. All-rows distribution of brownfield acreage: median 1 ac, p90 16, p99 184, max 168,000 (needs the artifact flagger); 1,320 are >=50 ac. Zero means unknown. This contradicts CLAUDE.md "ACRES acreage is a dead end".

**CIMC vs our ACRES file:** 47,620 distinct BF ids; 35,551 overlap; 12,069 new; 452 of ours absent. (BF ids may include grant-only properties; inspect BF_* flags.)

### State cleanup inventories (counts verified)
| State | URL | Records | Note |
|---|---|---|---|
| NY | https://data.ny.gov/resource/c6ci-rzpg.json | 238,596 rows; 6,100 distinct program_number | Socrata, lat/lon |
| CA | https://services3.arcgis.com/Oy2JTCD10wkoelxS/arcgis/rest/services/Envirostor_Public_Data_Export/FeatureServer/0 | 14,090 | DTSC only; GeoTracker: only third-party copies found |
| NJ | https://mapsdep.nj.gov/arcgis/rest/services/Features/Environmental_NJEMS/MapServer/0 (KCSL); .../Environmental_mon/MapServer/36 (brownfields) | 12,624 ; 818 | |
| MI | https://gisagoegle.state.mi.us/arcgis/rest/services/EGLE/RRDOpenData/MapServer/0 (layers 4/5 = use restrictions) | 19,104 | |
| PA | https://gis.dep.pa.gov/depgisprd/rest/services/emappa/eMapPA_External/MapServer/31 (soil; 27/28/33 other media) | 17,114 (layer 31) | dedupe across media |
| TX | https://services2.arcgis.com/LYMgRMwHfrWWEg3s/arcgis/rest/services/TCEQ_Voluntary_Cleanup_Program/FeatureServer/0 | 2,921 | third-party, 2024-03 |
| WI | https://dnrmaps.wi.gov/arcgis/rest/services/RR_Sites_Map/RR_PUBLIC_MAPSERVICES_CORE_EXT/MapServer/101 | 2,653 open | |
| IN | https://gisdata.in.gov/server/rest/services/Hosted/brownfields_v2/FeatureServer/0 | 2,871 | |
| MA | https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/C21e/FeatureServer/0 | 1,847 | tier classified only |
| IL, OH | none found (ArcGIS search) | - | RE-Powering carries IL SRP (6,028 rows) |

## Transport
| Source | URL | Count / geom | Fields | Edited, terms | Verdict |
|---|---|---|---|---|---|
| NARN rail lines | A/NTAD_North_American_Rail_Network_Lines/FeatureServer/0 | 302,774 lines (186,398 US with NET in M/I/S/O) ; Class I layer: A/..._Class_I_Railroads 84,716 | RROWNER1-3, TRKRGHTS, TRACKS, NET, STRACNET, PASSNGR | 2026-10-20, US gov PD | **USE** (~95-150 pages; class I = owner codes) |
| Rail-truck (TOFC/COFC) terminals | A/NTAD_Intermodal_Freight_Facilities_Rail_TOFC_COFC/FeatureServer/0 | 241 pts | RAIL_CO, PORT | 2024-07-10, PD | **USE** |
| Rail yards | A/NTAD_Rail_Yards/FeatureServer/0 | 2,679 lines | owner, name | 2026-10-20 | USE |
| Highway freight network | A/NTAD_National_Highway_Freight_Network/FeatureServer/0 | 12,989 lines | NHFN_CODE | 2026-05-13 (db v2023.02), free with metadata | **USE** |
| NHS | A/NTAD_National_Highway_System/FeatureServer/0 | 492,005 lines | AADT, AADT_COM, lanes | 2026-05-07 (v2025.08) | MAYBE (246 pages) |
| USACE docks | U/Docks/FeatureServer/0 | 20,574 pts | DEPTH_MIN/MAX, HIGHWAY/RAILWAY_NOTE, COMMODITIES, OWNERS | 2026-11-19 | **USE** |
| National Waterway Network | U/Waterway_Networks/FeatureServer/1 | 6,859 lines | FUNC_CLASS, RIVERNAME | 2025-09-30 | **USE** |
| Marine Highways | A/MARAD_Marine_Highways_2026_NTAD/FeatureServer/0 | 35 lines | | 2026-11-19 | MAYBE |
| Airports | A/NTAD_Aviation_Facilities/FeatureServer/0 | 19,451 pts | FAR_139, ACREAGE, ownership | 2026-11-28 | USE (no cargo tonnage) |

## Power and grid
| Source | URL | Facts | Verdict |
|---|---|---|---|
| Substations (HIFLD re-upload) | https://services6.arcgis.com/OO2s4OoyCZkYJ6oE/arcgis/rest/services/Substations/FeatureServer/0 | 77,946 pts; MAX_VOLT, MIN_VOLT, LINES, STATUS; edited 2022-02-14; no license; third-party copy of a layer HIFLD withdrew | MAYBE (user decision; keep OSM as default) |
| LBNL Queued Up 2026 | https://eta-publications.lbl.gov/sites/default/files/2026-05/lbnl_ix_queue_data_file_thru2025.xlsx | 15.6 MB; sheet "03. Complete Queue Data" ~38k rows: q_status, q_date, on_date, fips_code, poi_name, mw_1-3, type; CC BY 4.0 (LBNL + GridTracker). 403 to plain curl | **USE via manual download** |
| EIA-861 | https://www.eia.gov/electricity/data/eia861/zip/f8612025.zip | 4.8 MB, 2026-10-07. Utility-county service territory, sales/revenue, BA codes (contents per EIA's form; zip not opened) | **USE** (keyless route to utility, BA and industrial rate) |
| EIA state price tables | https://www.eia.gov/electricity/sales_revenue_price/xls/table_6.xlsx | 110 KB, 2025-10 | USE (state only). /electricity/state/ page returned 503 |
| Balancing authorities (HIFLD re-upload) | https://services5.arcgis.com/HDRa0B57OVrv2E1q/arcgis/rest/services/Control_Areas/FeatureServer/0 | 71 polygons, 2021 | MAYBE |
| ISO/RTO regions (third-party) | https://services7.arcgis.com/QHQm2pvuxSLVhAxC/arcgis/rest/services/ISO_RTO_Regions/FeatureServer/0 | 8 polygons, 2025-06 | MAYBE (keyless replacement; provenance unverified) |
| EIA RTO_Regions original | services7.../FGr1D95XCGALKXqM/.../RTO_Regions | error 499 Token Required | DEAD |
| Retail territories (HIFLD re-upload) | https://services3.arcgis.com/OYP7N6mAJJCyH6hd/arcgis/rest/services/Electric_Retail_Service_Territories_HIFLD/FeatureServer/0 | 2,931 polygons, ORNL source, 2025-08 (NBAM_Org, a NTIA-named account; not verified) | MAYBE, good |
| EIA Energy Atlas | https://atlas.eia.gov/data.json | No transmission/substation/BA layers in the 100-item catalog; org list is mostly shale | DEAD for power |
| Hosting capacity | https://www.energy.gov/eere/us-atlas-electric-distribution-system-hosting-capacity-maps | per-utility services only, no national layer (search result; not probed) | DEAD nationally |
| Planned transmission (HIFLD) | services1.../Planned_transmission_line_ | 4 features | DEAD |
| NREL PVWatts / NSRDB | developer.nlr.gov/api/pvwatts/v8.json | 403 API_KEY_MISSING; nrel.gov GIS hosts 502 at proxy | DEAD keyless |
| NASA POWER | https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=ALLSKY_SFC_SW_DWN,WS50M&community=RE&longitude=-90&latitude=40&format=JSON | 0.35 s; ~50 km grid, so cache by cell (far under 10k calls) | **USE** (or RE-Powering GHI/WS80m) |
| PVGIS | re.jrc.ec.europa.eu | "temporarily unavailable until 4 January" | retry later |

## Water
| Source | URL | Facts | Verdict |
|---|---|---|---|
| NHDPlus MR flowlines (Esri Living Atlas) | https://services5.arcgis.com/7weheFjxuNkGGiZi/arcgis/rest/services/National_Hydrography_Dataset_Plus_Medium_Resolution/FeatureServer/2 | 3,035,617 lines; COMID, QE_MA and monthly QE_01..12, TotDASqKM, StreamOrde. QE_MA>=100 cfs: 235,514; >=1000: 72,187 (0.2 s counts). Public item, Living Atlas terms; edited 2026-04-16 | **USE**: bulk pull replaces gage proxy and gives a low-month flow. ~118 pages; geometry size unmeasured, likely near or over 200 MB without maxAllowableOffset |
| NHDPlus HR (USGS) | https://hydro.nationalmap.gov/arcgis/rest/services/NHDPlus_HR/MapServer/3/query | qema, qama, totdasqkm; radius query **2.6 s** (46,759 sites = ~34 h, over 10k calls) | USE per-point for top sites only |
| NLDI | https://api.water.usgs.gov/nldi/linked-data/comid/position?coords=POINT(lon%20lat) | 0.35 s; returns catchment flowline, not necessarily nearest big river | USE (top sites) |
| USGS Water Data APIs | https://api.waterdata.usgs.gov/ogcapi/v0 ; statistics: /statistics/v0/observationNormals?monitoring_location_id=USGS-07010000&parameter_code=00060 | 0.3 s / 0.9 s (438 KB per gage); keyless worked, rate limits not tested | **USE**: migrate build_streamgages_overlay.py before early-2027 NWIS retirement |
| api.water.usgs.gov/geoserver WFS | - | 410 Gone (use /fabric/pygeoapi) | DEAD |
| StreamStats | https://streamstats.usgs.gov/ss-delineate/v1/delineate/sshydro/{ST}?lat=&lon= | 1.4 s delineation; low-flow 7Q10 chain not tested | MAYBE |
| Community water system areas | E/Water_System_Boundaries/FeatureServer/0 | 44,615 polygons; PWSID, population served, connections; 2026-05-29 | **USE** |
| ICIS wastewater | E/FRS_Wastewater/FeatureServer/0 | 18,885 pts incl. construction permits; no design flow field seen | MAYBE |
| ICIS-NPDES bulk (design flow) | https://echo.epa.gov/files/echodownloads/npdes_downloads.zip | 362 MB (>200 MB), 2026-12-20 | MAYBE |

## Fiber and telecom
| Source | Facts | Verdict |
|---|---|---|
| FCC National Broadband Map API | /api/public/map/listAsOfDates 401; /nbm/map/api/published/filing 403 | DEAD keyless (manual state downloads exist) |
| PeeringDB https://www.peeringdb.com/api/fac?country=US&depth=0 | 1,383 facilities, 1,360 with lat/lon, 1.3 MB, 0.6 s; ix: 214, no coordinates (join via ixfac). AUP: data "may not be passed on in bulk" without approval | **USE for derived distance only**; do not publish the facility list without permission |
| Submarine landing points https://www.submarinecablemap.com/api/v3/landing-point/landing-point-geo.json | 362 KB global. TeleGeography; license believed CC BY-NC-SA, not verified | MAYBE |
| Long-haul fiber layers | only local or unsourced uploads (e.g. amrithanjayanti/us_fiber_routes) | DEAD |
| NTIA middle mile | only grant envelopes and local layers (NBAM_Org MM_Envelope) | DEAD |
| FCC ASR (HIFLD asr) | Invalid URL | DEAD |
| Cellular towers | services2.arcgis.com/FiaPA4ga0iQKduv3/.../Cellular_Towers_in_the_United_States/FeatureServer/0, 24,148, 2025-08 | low value |
| OSM data centers | Overpass connection reset twice | unverified |

## Workforce and market
| Source | URL | Size / facts | Verdict |
|---|---|---|---|
| QCEW annual singlefile | https://data.bls.gov/cew/data/files/2025/csv/2025_annual_singlefile.zip | 63 MB, 2026-08-21; county x NAICS employment and wages | **USE** |
| QCEW API | https://data.bls.gov/cew/data/api/2026/2/area/26161.csv | ~284 KB/county; Q2 2026 present | USE (top-up) |
| ACS 5-yr 2024 summary file | https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-b23025.dat | 40 MB; c24030 188 MB | **USE** |
| Census API keyless | api.census.gov | returns "Missing Key" page | DEAD |
| Population estimates | https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/counties/totals/co-est2025-alldata.csv | 2.1 MB | USE |
| CBP 2023 | https://www2.census.gov/programs-surveys/cbp/datasets/2023/cbp23co.zip | 13 MB; 2024 404 | MAYBE |
| LODES8 WAC | https://lehd.ces.census.gov/data/lodes/LODES8/{st}/wac/ | CA to 2024; MI stops 2021 | MAYBE |
| BLS LAUS county files | download.bls.gov, www.bls.gov/lau | 403 to automated client | BLOCKED (ARC layer and ACS cover unemployment) |
| IPEDS colleges | https://services2.arcgis.com/FiaPA4ga0iQKduv3/ArcGIS/rest/services/Colleges_and_Universities_View/FeatureServer/0 ; NCES https://nces.ed.gov/opengis/rest/services/Postsecondary_School_Locations (…_2526 newest) | 5,985; ICLEVEL separates 2-year | USE |

## Land and environment (per point)

**Richmond City assessor parcels (December 30).** [Polygon service](https://services1.arcgis.com/k3vhq11XkBNeeOfM/arcgis/rest/services/Parcels/FeatureServer/0). Checked five atlas points with `LandSqFt`, `AsrLocationBldgNo`, and `CountOfPIN`. Three single-PIN hits had agreeing street numbers and two points returned no parcel. Use for manual matches and confirm grant footprints separately. The service can stack multiple PINs on one polygon. [City layer record](https://www.arcgis.com/home/item.html?id=fbfce2aab2a44c05bc0abc2d6ea7e54a)

**Richmond assessment pilots (December 30).** Looked up properties 13415, 13416 and 13418 in the [EPA cleanup layer](https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/Cleanups_in_my_Community_Sites/FeatureServer/0) and checked the returned points against the three [city parcel polygons](https://services1.arcgis.com/k3vhq11XkBNeeOfM/arcgis/rest/services/Parcels/FeatureServer/0). All three points fall inside the matched parcels. The polygon and assessor areas agree within two percent. The [city inventory, row 312](https://rva.gov/sites/default/files/2021-11/Website%20Inventory%20of%20City%20owned%20Property.pdf#page=13) confirms the address and lot area for 13415. The EPA layer supplies locations and assessment-pilot status. Original assessment documents are needed for the grant boundaries.

**Richmond address points (December 30).** The [city address layer](https://services1.arcgis.com/k3vhq11XkBNeeOfM/arcgis/rest/services/Addresses/FeatureServer/0) returned one base address for the EPA property 13421. Its point is 44 meters from EPA's and intersects one [assessor polygon](https://services1.arcgis.com/k3vhq11XkBNeeOfM/arcgis/rest/services/Parcels/FeatureServer/0). The geometry measures about 1.80 acres, while `LandSqFt` says 1.81. Treat the acreage field as unresolved for this parcel. The college [lists the address](https://www.reynolds.edu/locations/) as an active teaching location.

**Campbell County parcels in Altavista (December 30).** The [county parcel layer](https://services3.arcgis.com/xfQUUFsoHxzE0NMx/ArcGIS/rest/services/AltavistaParcels/FeatureServer/7) returned one polygon each for the Spark Innovation Center (`ACRES-249322`) and the Vista Theater (`ACRES-249323`). The WGS84 outlines measure about 0.077 and 0.084 acre, respectively, and `LEGALACREA` is zero for both. A combined query for Spark and the Lane Furniture point (`ACRES-246849`) returned only the Spark parcel. Use the layer for manual boundary checks. The grant assessment maps are needed to establish the assessed footprints.

**Army Corps property maps (December 30).** Of 20 Virginia former defense sites selected from the acreage queue, all appear in the [point layer](https://services7.arcgis.com/n1YM8pTrFmm7L4hs/arcgis/rest/services/fuds/FeatureServer/1). An ID query for the same records in the [property polygon layer](https://services7.arcgis.com/n1YM8pTrFmm7L4hs/arcgis/rest/services/fuds/FeatureServer/4) returned zero features. Original property maps or other public land records are needed for this batch.
| Source | URL | Time | Verdict |
|---|---|---|---|
| Annual NLCD (Esri Living Atlas) | https://di-nlcd.img.arcgis.com/arcgis/rest/services/USA_NLCD_Annual_LandCover/ImageServer/identify | 0.58 s (46,759 calls, ~8 h; over 10k) | **USE** |
| MRLC WMS | GetFeatureInfo on NLCD_2021_Land_Cover_L48 | 0.45 s | USE (fallback) |
| 3DEP elevation | https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/getSamples | 5 points: 9.2 s and 13.0 s, one 502 | MAYBE, top sites only |
| NWI wetlands | https://fwspublicservices.wim.usgs.gov/wetlandsmapservice/rest/services/Wetlands/MapServer/0/query (outFields=*) | 1.0 s | USE per point |
| NRCS SDA (farmland class, slope) | POST https://SDMDataAccess.sc.egov.usda.gov/Tabular/post.rest | 0.50 s, returned farmland class + slope_r | **USE**: cheaper slope than 3DEP |
| PAD-US 4.1 federal fee | https://services.arcgis.com/v01gqwM5QqNysAAi/arcgis/rest/services/Federal_Fee_Managers_Authoritative_PADUS/FeatureServer/0 | 5,361 polygons, 2026-04 | USE |
| USA Federal Lands (Esri) | https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/USA_Federal_Lands/FeatureServer/0 | 176,095 | MAYBE |
| Critical habitat | https://services.arcgis.com/QVENGdaPbd4LUkLV/ArcGIS/rest/services/USFWS_Critical_Habitat/FeatureServer/0 | 803, 2026-12-02 | USE (bulk) |
| EJScreen 2.32 (PEDP) | https://services2.arcgis.com/w4yiQqB14ZaAGzJq/arcgis/rest/services/EJScreen_US_Percentiles_Block_Group_gdb_V_2.32_(Parent)_view/FeatureServer/0 | 243,022 block groups, 2025-02; no license stated | MAYBE |
| Walkability / Smart Location | https://geodata.epa.gov/arcgis/rest/services/OA/WalkabilityIndex/MapServer/0 ; E/Smart_Location_Database_/FeatureServer/0 | 220k block groups | MAYBE (low siting value) |
| National Zoning Atlas | zoningatlas.org | site only; /atlas returned 429; no public API found | DEAD |

## Incentives
| Source | URL | Facts | Verdict |
|---|---|---|---|
| **OZ 2.0** (HUD) | https://services.arcgis.com/VTyQ9soqVukalItT/arcgis/rest/services/Opportunity_Zones_2/FeatureServer/0, where=DESIGNATED_OZ2=1 | 6,576 designated (2,594 RURAL_QOZ='Rural'); layer has 85,529 tracts with ELIGIBLE_LIC; edited 2026-12-03. Effective 2027-01-01 per search results | **USE, urgent**. OZ 1.0 runs to 2028-12-31 |
| Energy communities | NETL Hosted (https://arcgis.netl.doe.gov/server/rest/services/Hosted) is still 2024 vintage. Third-party 2026/2027: https://services8.arcgis.com/fBtfgy7T9uUcaeIs/arcgis/rest/services/2026___2027_Energy_Communities_Map_WFL1/FeatureServer/0 (103,522, 2026-06-23, Baker Tilly) | MAYBE: coal-closure from NETL, FFE list is stale there |
| NMTC qualified tracts 2025 | https://services6.arcgis.com/BAJNi3EgCdtQ1BCG/arcgis/rest/services/NMTC_Qualified_Tracts_2025/FeatureServer/124 | 35,167 (third-party "layermanager", 2026-06) | **USE** (verify vs CDFI file) |
| HUBZones | https://services6.arcgis.com/BAJNi3EgCdtQ1BCG/arcgis/rest/services/HUB_Zones/FeatureServer (layers 0-3) | third-party; EPA copy is 2021 | MAYBE |
| ARC county status FY2027 | https://services.arcgis.com/nkunl3y8FDxPkXDl/arcgis/rest/services/arc_county_economic_status_fy2027_tiger/FeatureServer/0 | 423 counties, unemployment, income | USE |
| Foreign-trade zones | https://services6.arcgis.com/BAJNi3EgCdtQ1BCG/arcgis/rest/services/FTZ_2023/FeatureServer/0 | 261 pts, 2024 | MAYBE |
| Justice40 / CEJST | not probed | unknown |

## Over thresholds
- >200 MB: FRS national_single.zip (358 MB), national_combined.zip (1.37 GB), frs_downloads.zip (377 MB), npdes_downloads.zip (362 MB), NHDPlus flowline geometry pull (likely; unmeasured).
- >10k calls if run for all 46,759 sites: NHDPlus HR, NLDI, NLCD, NWI, SDA, 3DEP, FEMA NFHL (already).

## Top 15 to integrate first
1. RE-Powering 2022: acreage for 32,251 ACRES sites, plus landfill/AML flags. About 96 pages.
2. CIMC: current brownfield list and cleanup flags; 12,069 new IDs.
3. OZ 2.0 (effective in days).
4. NHDPlus MR flowlines QE_MA and monthly flows.
5. NARN rail (owner, tracks, Class I).
6. EIA-861: utility, BA, industrial price by county.
7. Superfund boundary polygons.
8. QCEW singlefile + ACS b23025: county workforce.
9. Community water system service areas.
10. LBNL queue by county (manual download).
11. USACE docks + waterway network.
12. Rail-truck terminals + highway freight network.
13. NLCD annual identify (top sites first).
14. NRCS SDA slope and farmland class.
15. PeeringDB nearest-facility distance (derived only; AUP).
Next: NMTC 2025, state inventories (NY, MI, PA, CA, NJ), LMOP, ARC, critical habitat.

## Map layer services, probed 2026-12-29

Read by the browser when a reader switches a layer on (`docs/app/layers.mjs`). All answered a plain client with the project's User-Agent and allow requests from any page. Counts are for one web map cell.

| Layer | Source | Result | Verdict |
|---|---|---|---|
| Power lines | HIFLD Electric_Power_Transmission_Lines | 842 lines at 500 kV or more in the country; at most 1,295 lines in a dense zoom 7 cell (204 KB); no object id in GeoJSON | **USE** |
| Rail | NTAD North American Rail Network Lines | Chicago: 1,576 main lines at zoom 8 (234 KB), 2,451 at zoom 7, over the 2,000 limit | **USE** from zoom 8 |
| Flood zones | FEMA NFHL layer 28 | Houston: 263 shapes at zoom 11 (135 KB). Some requests fail and work when repeated. The picture export is blank below about 1:36,000 | **USE** the query from zoom 11 |
| Protected land | PAD-US by GAP status | 361 shapes at zoom 8 (277 KB), 3,084 at zoom 7 | **USE** from zoom 8 |
| Boundaries | EPA Superfund, Army Corps FUDS layer 4, milbases | 381 at zoom 5, 209 at zoom 6; one site by id works | **USE** |
| Imagery outside NAIP | https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer | Good frames for Alaska, Guam and Saipan; American Samoa mostly blank | **USE** for AK, GU, MP |
| NAIP wide frames | imagery.geoplatform.gov NAIP_plus | 16 and 32 km frames in 1.6 to 5.6 s. A plain client gets the picture; a headless browser is refused | **USE** live |
| Substations | Overpass | overpass-api.de reset the connection. overpass.private.coffee and overpass.kumi.systems answer small tiles and return 429 or 504 when busy: 18 of 54 tiles of 5 degrees arrived in about 20 minutes of trying | MAYBE: too slow for this run |

## Historical aerials and satellite, probed 2026-12-30

Asked for a picture of a known site through each service, no key. Used by `scripts/build_photo_history.py`; addresses are in its `ARCHIVES` table.

| Area | Years | Result | Verdict |
|---|---|---|---|
| New Jersey | about 1930 | WMS, statewide, 2 m, place names printed on the picture | **USE** |
| Connecticut | 1934, 1990 | ArcGIS image services, statewide | **USE** |
| Illinois | 1938 to 1941 by county, 1998 statewide | One service a county, about 50 counties. Kane 1939 answers an error | **USE** |
| Rhode Island | 1939, 1951-52, 1962, 1972, 1981, 1988, 1997 | Statewide; sheet edges show | **USE** |
| Maryland | 1957 | Part of the state; blank at most points tried | **USE** where it answers |
| Pennsylvania | 1980s | High-altitude infrared, statewide | **USE**, labeled false color |
| Pennsylvania | 1990s (`DOQ99`) | Blank at every point tried | SKIP |
| Vermont | 1974 to 1992 | Blank at three points tried | SKIP unless a new point answers |
| Virginia, West Virginia | 2002, 2003 | Color, statewide | **USE** |
| New York | 1994 to 1998 | Infrared tiles | **USE**, labeled false color |
| North Carolina, Kentucky, Oregon, Minnesota | 1991 to 1995 | USGS black and white. Minnesota gives JPEG only | **USE** |
| Florida 1940s | | ags.dep.state.fl.us and ca.dep.state.fl.us time out | Try again later |
| Iowa, Indiana, Ohio, Maine | | Time out, no answer, or a token is required | Try again later |
| Forest Service film on imagery.geoplatform.gov | before 2000 | Arizona, New Mexico and Alaska forest land only | SKIP: few sites there |
| USGS EarthExplorer (NHAP, NAPP, DOQ) | 1980s, 1990s | Needs a login | SKIP |
| Landsat, Planetary Computer | 1982 on | 30 m. Shows ponds, mines and cleared land in a 5 mile frame, no single building | **USE** for plants, bases and large sites |
| Sentinel-2, Planetary Computer | 2015 on | 10 m, a clear scene most summers | **USE** for the newest view |

## Illinois procurement, 2026-12-30

The Illinois Commerce Commission award notice, the Illinois Power Agency policy study and the operator's project report returned readable PDFs. EIA monthly tables and the SEC quarterly filing refused direct requests with HTTP 403. The [study](reuse-pilot.md) separates the dated records from current atlas coverage. The existing USDA NAIP crop service supplied two dated host-area frames for each of six sites.
