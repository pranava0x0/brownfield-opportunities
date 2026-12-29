# What the rebuild kept and dropped, December 2026

Compares the old site at `bdbd405` with the rebuild at `4ed415c`, and says what this change restores.

## Answer

The rebuild deleted one data file, `infra-proximity-core.json`, a derived copy of `infra-proximity.json`. It also lost two curated tables that lived in the old page's code: tax programs for data centers in 51 places and siting limits in 3 states. Both are recovered in `docs/data/state-datacenter-policy.json`.

What went missing was display and screening. The rebuild folded three reactor screens into one, left coal plants unrankable, and stopped showing several curated files. This change restores most of that. The last section lists what is still off the site and why.

## Approaches weighed

1. **Restore the old tabs beside the finder.** Closest to the old site. It brings back separate mechanics per tab, which the rebuild removed on purpose, and two places to keep each threshold.
2. **Put everything into the ranking as uses.** One mechanism. It fails for facts that are not about a site: a reactor design, a commitment, a refinery elsewhere. An Army selection as a requirement would rule out 47,762 sites and rank five.
3. **Chosen: uses for what can be measured, a reference page per group for the rest.** Nuclear and critical materials are groups with ranked uses. Each links to a page of tables built from the curated files, and so do Data and Industry. Facts about one place also go on its site page.

## Old screens

| Old screen | In the rebuild | Now |
|---|---|---|
| Data center | `dc`. Land floor 50 acres (was 100), adds conservation land, drops the road check | Unchanged |
| Solar farm | `solar`. Same land, line and road limits. Conservation land replaces the flood check | Unchanged |
| Port industry | `port`. Distance to a cargo dock replaces distance to a port center. Land floor 20 acres (was 100). Line is a factor, flood is not checked | Unchanged |
| Nickel refinery | `nickel`. Same land and line limits. Rail, water and feed are ranked factors | Moved to Critical materials |
| Critical mineral processing | `minerals`. Same land, line and flood limits. Rail and water are ranked factors | Moved to Critical materials |
| Robot assembly | `robotics`. Same 20 acres. Adds a 115 kV line. Road, flood and the 100-mile plant check are no longer requirements | Flood check restored: 431 fits were inside a flood zone. The nearest plant is named again |
| Gas turbine plant | `turbine`. Same 50 acres and line. Rail is a factor, flood is not checked | Flood check restored (273 fits were in a flood zone). Rail within 1 mile stays a factor |
| Power transformer plant | `transformer`. Same 40 acres. The line is 115 kV (was 230 kV). Rail is a factor, flood is not checked | 230 kV and flood checks restored. Fits fall from 2,786 to 1,393 |
| Large reactor (AP1000) | Dropped | Restored as `large` |
| Small modular reactor | `nuclear`, with no line, city or earthquake limit | Kept as `nuclear`, limits restored |
| Microreactor (Army Janus) | Dropped | Restored as `micro`; the Army's choices are on the Nuclear page and the base's page |
| Civilian nuclear sites | Dropped as an ordered list. The 68 sites were in the atlas, with status in a note | Restored as a table by licensing stage |
| Coal plant reuse | **Not covered.** `firm` needs an acreage and EIA publishes none, so all 244 coal plants could reach only its needs-evidence list | Restored as `coal`. 115 of 244 fit the old checks. A later check for another plant running on the same ground leaves 105 |
| Retired heavy industry | Dropped as a list. The 658 plants are in every use | Plant facts restored on the site page. The three checks were about the record, not a use |

The robot, turbine and transformer screens survived the rebuild with fewer checks. The panel under each one did not: 43 plants, 34 statements of what plants needed, federal awards and reused buildings. Those are on the Industry and Critical materials pages. `mfg`, which the rebuild added, takes the same flood check.

## How the reactor limits changed

| Limit | Old | Now | Why |
|---|---|---|---|
| Microreactor land | None for the nine bases | 5 acres | Idaho National Laboratory: "only a few acres" |
| Microreactor line | Any line within 5 mi | Same | Mapped lines start at 69 kV |
| Microreactor scope | Nine Army candidates | Every site | Selection is the Army's decision about a base and says nothing about other land |
| Small reactor land | 100 acres, an estimate | 50 acres | The laboratory's figure for advanced reactors |
| Small reactor ground motion | 0.30 g | 0.50 g | The laboratory screens advanced reactors at 0.5 g |
| Small reactor city distance | None within 10 mi | Ranked factor, full at 10 mi, with a 500 people per square mile limit | NRC staff expect smaller distances for small units |
| Small reactor river | 1,230 cfs | Full value at 1,230 cfs | A lake or the sea can also cool a unit |
| Large reactor land | 500 acres | Same | |
| Large reactor line | 230 kV within 5 mi | Same | |
| Large reactor city | None of 25,000 within 10 mi | Same, plus the density limit | |
| Large reactor river | 4,150 cfs | Same flow within 20 mi, or tidal water. A lake with no measured flow is left open | The search now looks for the nearest river of that size |
| Large reactor ground motion | 0.30 g | Same | |

- Ground motion is on record for the 14 bases only. It rules a base out above the limit. Every other site says it is unchecked.
- The old land test used the parcel the Air Force offered for lease where there was one. The rebuild used the whole buildable estimate (Arnold: 25,000 acres instead of 274). The offered parcel is back, for every use.
- No base passes the large reactor screen. None met all five checks on the old site either.

## Old views

| Old view | In the rebuild | Now |
|---|---|---|
| Screens | Finder | Unchanged |
| Map | Map of one use, or all sites | Overlay layers for ports, shipyards, plants, deals and commitments are still gone |
| Table | Gone | Still gone |
| Retired industry | Sites in the atlas, no plant facts | Sector, last report, parent company and nearby cleanup record on the site page. The charts by sector and state are still gone |
| Coal plants | Sites in the atlas, no plant facts | Ranked use, capacity, operator, other running units, plans on record. The 18 conversion projects are still off the site |
| Nuclear | One use | A group with three uses and a page |
| DOE Sites | 26 land units with status, land-use plan and four readings each | Unchanged. See the last section |
| Data & methods | Method page | Adds the order uses are listed in |
| Site panel | Site page | See below |

### Site panel

- **Same or better on the site page:** area, owner, address search, cleanup status, documents, enforcement counts and penalties, grid, retired and retiring plants, rail, highway, gas, dock, streamgage, flood, hazard, zone and energy-community status, nearby sites, recent research.
- **Restored here:** county, city and state records and local news (142 facts). They were written into every site file and never drawn. Nearest nickel customer and acid plant. Name of the nearest plant of each kind.
- **Still dropped:** listed below.

## Curated files

| File | Now shown |
|---|---|
| `ap1000-sites.json` | Army status, ground motion, water supply, lease offer and its result, environmental records. Unused: fiber, analyst flags for flood and earthquakes, water rights class, workforce rating, `nuclear_notes` |
| `nuclear-civilian-sites.json` | Stage, license, reactor, units, land and state policy limits, water source, area for the two sites that have one. Unused: `inl_category` (an October audit found it misleading), `market`, `developer`, percent built, target dates; most are also in the notes |
| `microreactor-fleet.json` | All 12 designs, 32 commitments and 8 sectors, on the Nuclear page |
| `janus-nepa.json` | Counts for the nine bases. Unused: species lists and map layers |
| `nickel-anchors.json` | All 17, on the Critical materials page; names on site pages |
| `nickel-anchor-proximity.json` | Feed distance ranks; customer and acid distance on site pages |
| `manufacturing-facilities.json` | All 62 plants and 47 statements, with federal awards and reused sites; nearest plant of each kind on site pages |
| `shipyards.json` | All 16, on the Industry page |
| `reference-campuses.json`, `federal-clean-energy.json` | All 10 rows each, on the Data page |
| `state-datacenter-policy.json` | New file, on the Data page with the date each row was checked. Most rows date from May 2026 and are due for a check. The old 1 to 3 rating of states is left out |
| `coal-plants.json` | All fields except `balancing_authority` |
| `streamgages.json` | Read by the build again, for large rivers |
| `retired-industrial.json` | All fields except `naics` and `category` |

## Not restored

| What | Why |
|---|---|
| DOE environmental screens and infrastructure tables (`*-e2e.json`) | Mostly counts for 26 land units. The page links the files. The 28 permitting paths and 42 reuse options are on the Energy Department page |
| `coal-conversions.json`, its proximity file, `coal-nepa.json` | Ten of the 18 projects carry their note on the plant's page. The rest are running plants outside the 244. The dollar values were modeled |
| `ports.json` | Feeds the port join. Docks replaced ports |
| `planned-retirements.json` | Read through its proximity file |
| `nuclear-brownfield-proximity.json` | Site pages already list nearby sites |
| `iso-rto.json` | The join is wrong: it marks most Ohio sites as outside any grid operator. It needs a new source |
| `climate-zone.json` | No use reads it, and its source needs replacing |
| `ai-summary.json` | Repeats fields already on the page |
| `site-evidence-pilots.json` | One site |
| Map markers for plants, nickel sites, commitments and deals | Restored on 2026-12-29 as map layers, and as a map above each reference table (`planning/aerials-and-maps-2026-12.md`) |
| Sortable table, filters for NPL status, grid operator and Opportunity Zone | A CSV of the whole list, a site type filter and a smallest size filter are back. A spreadsheet sorts better than a page. NPL status covers 1,908 sites, zone status is on each site page, and the grid operator data is wrong |
| Site panel details: EPA region, NPL sub-sites, congressional district, informal actions and last inspection dates, record portals, notes on what was not found, open research questions | Low use. All remain in the data files |

## Every earlier version

A second pass read the full history of `main` from April 2026: each file in `docs/data/` at up to 14 versions before the rebuild, comparing ids and how many rows carry each field with today.

| Difference | Reason |
|---|---|
| `tribal-areas.json` 46,759 rows to 2,283 | Only "yes" rows are kept |
| `acreage-flags.json` 30 ids gone, `planned-retirements*.json` 3 plants and 8 sites | Recomputed from newer data |
| `epa-redev.json` and `epa-superfund-docs.json`, 1 row each | A site id not in the inventory, and a site whose EPA index page is malformed |
| City on 645 former defense sites | "No city" text turned into blank |
| Low flow at Robins, one planned coal retirement, one plant award link | Corrected on purpose: a yearly mean, a changed plan, an award that belongs to another plant |

No other file lost a row or a field.

| Earlier view | Where it went |
|---|---|
| Generation and manufacturing lenses (June to September) | Firm power, storage and solar uses; `mfg` and the plant uses |
| Microreactors, Coal Reinvestment, Nickel Refining and Maritime tabs (August to September) | Merged into other tabs in October. The nuclear, coal and nickel parts are above; `port` covers maritime |
| Floating reactors, coastal power, isolation score for microreactors, stranded-asset dollars | Dropped in October after a review found the inputs too weak (`research/2026-10-18-audit/S-synthesis.md`). Not restored |

## Listing order

Uses are listed by how many sites fit. Energy uses are listed by estimated gigawatts at the sites that fit, with the solar uses after the others, at the owner's request. The estimates are rough and affect no ranking.

## Status

- Done: audit, nuclear group, critical materials group, coal plant reuse, four reference pages, a second pass over all earlier versions, restored site facts and records, tests.
- Done later: CSV download, size and site type filters, the Energy Department page.
- Open: the rows under "Not restored". `backlog.md` carries the ones worth doing.
