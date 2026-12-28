# Reuse engine: siting logic for the rebuilt atlas

2026-12-27. Counts come from the shipped `docs/data/` files (46,759 sites) and from live queries run in December 2026.

**Tags.** [R] a primary source was opened and states the figure. [S] a secondary source or search extract; confirm before shipping. [J] our judgment; the interface must label it "our threshold". Data tags: **have** (field exists), **new** (public dataset named), **unknown** (no public national source; disclose). Source codes such as S1 resolve in the last section.

## Where the critique holds, and where it needs adjusting

| Claim | Finding |
|---|---|
| Screens ignore that the land is brownfield | True. No screen reads cleanup status, remedy, contaminant or past use. Keep readiness beside fit, though, not inside it: a buyer can wait for a cleanup but cannot move a rail line. |
| Pass/fail checks produce ties | True. The solar screen has 1,771 sites at 4 of 4 and 29,713 at 3 of 4; the data center screen has 1,194 and 29,018. Graded values reduce this but do not remove it: with real ceilings, 82 sites clear every ceiling for utility solar and 1,226 for community solar. Report that as a joint first place. |
| Thresholds need headroom | Right in principle, impossible nationally. No public layer gives available capacity at a substation or gas main. Disclose it and link the utility's hosting map where one exists. |
| 5-mile line checks are too loose | True. The 90th-percentile distance to a line of at least 115 kV is 5.2 miles, so the check passes about 90% of sites. |
| Most ACRES sites are small urban parcels | True where measurable. The median known ACRES parcel is 1.0 acre and 5.5% reach 35 acres. Area is unknown for 31,183 of 36,003 (87%), and the known ones come from about 11 states (Florida is 26%), so treat this as indicative. |

One problem the critique misses is larger than any of these. **A site boundary often traces the extent of contamination rather than a parcel for sale.** A prototype data center ranking put the Anniston PCB site (8,887 acres), Kerr-McGee *Residential Areas* and Roosevelt Field in its top six. No weighting fixes that. The engine needs an estimate of open, unbuilt land before any large-site ranking is published.

## A. Reuse taxonomy

Seventeen uses in four size classes. "Zero" is the value that earns nothing; "full" is the level beyond which more is no better. Values between them are interpolated, on a log scale for acres.

### A1. Small and community uses

| Use and user | Hard gates | Graded criteria: zero → full | Data |
|---|---|---|---|
| **1. Infill housing and mixed use** (housing authority, CDC, infill developer) | No recorded control against residential use; land ≥0.25 ac [J] | Walkability index low → above average [J]; distance to primary road 0 → 1,000 ft and rail 0 → 3,000 ft, **farther is better**, because HUD requires a noise review inside those distances [S1, state guide to the HUD rule]; land 0.25 → 3 ac [J] | Road and rail have; walkability and noise new; school and market demand unknown |
| **2. Park, habitat, stormwater** (city, land trust) | None on size | People within a 10-minute walk, low → high [J]; no existing park within that walk; land 0.25 → 10 ac [J]. Being in a flood zone does not count against it | Flood have; population and parks new |
| **3. Urban agriculture** (community group) | Soil lead ≤400 ppm for in-ground growing; above that, only at least 16 in of clean soil [R S2] | Land 0.1 → 2 ac [J]; low-income, low-access tract | Lead by sample unknown; contaminant list new |
| **4. Civic facility** (school district, county, clinic) | As housing; for schools, children's exposure review | Land 1 → 10 ac [J]; population served | Population new |
| **5. Neighborhood commercial** (small developer) | Land ≥0.25 ac [J] | Primary road 2 → 0.1 mi [J]; land 0.25 → 5 ac [J]; jobs and households nearby | Road have; market new |

HUD-assisted housing must be free of contamination that affects occupants, and projects of five or more units must review previous uses [R S3]. Day-night noise of 65 dB or less is acceptable, 65 to 75 dB normally is not, and above 75 dB is unacceptable [R S4]. The current screens treat road and rail as good for every use; for housing they are the reverse.

### A2. Mid-size uses

| Use and user | Hard gates | Graded criteria: zero → full | Data |
|---|---|---|---|
| **6. Community solar** (subscriber-solar developer) | Land ≥5 ac [J]; state program open | Land 5 → 21 ac, since 5 MWdc at 2.8 to 4.2 ac/MWdc needs 14 to 21 ac [R S5] and New Jersey caps projects at 5 MWdc [R S6]; substation 5 → 1 mi [J] | Have, except program status (new, state table) and hosting capacity (unknown nationally) |
| **7. Battery storage** (storage developer) | Outside flood zone; ≥330 ft to occupied buildings [J, from S7] | Land 1 → 10 ac [J]; substation 3 → 0.25 mi [J]; line ≥69 kV 3 → 0.5 mi [J] | Buildings new; local moratoria unknown |
| **8. Truck parking and fleet charging** (state DOT, carrier) | Land ≥5 ac; interchange ≤1 mi [R S8] | Land 5 → 10 ac (about 200 spaces) [R S8]; interchange 1 → 0.25 mi [R S8]; substation 5 → 1 mi for charging [J] | Highway distance have, but it is to the road and not the ramp; interchange points new |
| **9. Light industrial, small-bay** (local industrial developer) | Land ≥2 ac [J] | Land 2 → 20 ac [J]; primary road 10 → 1 mi [J]; public water service yes/no | Water service new; zoning unknown nationally |

EPA advises an isolation zone of at least 330 ft around a large battery incident [R S7]. That is emergency guidance and not a siting setback, which is why the gate is tagged [J]. A 330-ft circle covers 7.9 acres. Published land figures range from 0.03 to 0.1 ac/MW [R S9] to 0.5 to 1.5 ac/MW [R S10], so do not infer megawatts from acres. EPA places no transmission or road limit on solar below 5 MW [R S11]; reusing the utility-scale test for small sites is an error.

### A3. Large industrial uses

| Use and user | Hard gates | Graded criteria: zero → full | Data |
|---|---|---|---|
| **10. Logistics** (industrial REIT, port authority) | Land ≥20 ac [J] | Land 20 → 150 ac [J]; primary road 5 → 0.5 mi [J]; rail 5 → 0.25 mi [J]; intermodal terminal 50 → 10 mi [J] | Terminal points new |
| **11. Advanced and heavy manufacturing** (state recruiter, manufacturer) | Profile floor: robotics 20 ac, transformers 40, turbines 50 [J, from built plants S12] | Land floor → 4× floor; line ≥115 kV 5 → 0.5 mi; rail 5 → 0.25 mi; road 10 → 1 mi; related plant 150 → 25 mi [J] | Have; workforce new (Census key needed) |
| **12. Minerals and chemical processing** (refiner, battery recycler) | Land ≥100 ac (nickel 300) [J, S12]; outside flood zone | Gaged river ≥100 cfs 10 → 1 mi; rail 5 → 0.25 mi; line ≥115 kV 5 → 0.5 mi; port or feedstock as now [J] | Have, but distance is to a gage and flow is a mean; low flow new |
| **13. Port and marine industry** (port authority, fabricator) | Port ≤10 mi [J] and frontage on navigable water | Port 10 → 1 mi; land 20 → 200 ac; line ≥115 kV 5 → 0.5 mi [J] | Frontage new (USACE waterway network); channel depth unknown |
| **14. Data center** (hyperscaler, colocation) | Land ≥50 ac [J]; outside flood zone | Land 50 → 500 ac, informed by Air Force lease parcels of 73 to 560 ac [R S13]; grid group at ≥230 kV 5 → 0.5 mi; gas pipeline 10 → 1 mi, only for on-site generation [J] | Have; fiber routes, available megawatts and local moratoria unknown |

### A4. Energy at scale

| Use and user | Hard gates | Graded criteria: zero → full | Data |
|---|---|---|---|
| **15. Utility solar** (independent power producer) | Land ≥35 ac; line ≥69 kV ≤10 mi; road ≤10 mi [R S11] | Land 35 → 420 ac (100 MWdc tracking at 4.2 ac/MWdc) [R S5]; line 10 → 1 mi, 1 mi being the landfill rule of thumb [R S14]; slope 10% → 5% [R S14, for landfill caps] | Have; slope new |
| **16. Firm power at retired plants** (utility, developer) | Retired or retiring plant ≥100 MW within 1 mi [J] | Plant MW 100 → 1,000; years since retirement 20 → 5; gas pipeline 10 → 1 mi [J] | Have; whether the interconnection right survives: unknown |
| **17. Advanced nuclear** (utility, defense, reactor vendor) | Curated sites only; outside 100-year floodplain; peak ground acceleration ≤0.5 g [R S15] | Density ≤500 people/sq mi to 20 mi [R S16]; for large light-water units, a cooling source of about 301 cfs within 20 mi [R S15]; land by reactor class | Density new (Census blocks); licensing unknown |

Drop from the 47,000-site ranking: large light-water reactors (keep the curated list) and wind, for which EPA's floor is 1,200 acres and 5.5 m/s at 80 m [R S11] and few corpus sites qualify.

### A5. How contamination and remedy change the fit

This matrix changes the text and the readiness band. It becomes a hard gate only where a recorded control prohibits the use.

| Condition | Helps or tolerates | Blocks or adds cost | Data |
|---|---|---|---|
| Capped landfill | 6, 15 (ballasted racks avoid piercing the cap [R S14]); 2 | 1, 4, 10, 11, 14: settlement and loads. Recently closed landfills settle more [R S14] | Name has "landfill" (392 ACRES, 297 Superfund); LMOP and remedy data new |
| Solvents (TCE, PCE, vinyl chloride) | 6, 15, 7, 8, open yards | Occupied buildings need a vapor study; screening distance 100 ft from a plume [S] | Contaminant table new; TCE appears in 2,344 decision-document rows |
| Petroleum | 5, 8, 9, 6 | Buildings within 30 ft of residual fuel need review [S] | UST Finder new |
| Lead, arsenic, other metals | 6, 9, 10, 15 with cover | 3, 1, 4 unless soil is replaced or covered | Contaminant table new |
| PCBs, dioxin, radionuclides | 6, 15, 2 with access limits | 1, 3, 4; excavation for 11 and 14 | Contaminant table new |
| Munitions (FUDS) | 2 with limits; 15 after clearance | Any excavation before clearance | USACE munitions response polygons new |
| Pump-and-treat still running | Most surface uses, if wells stay accessible | 12 or 14 drawing groundwater | Remedy component report new |

## B. Ranking

### B1. Methods considered

| Method | Strength | Why not alone |
|---|---|---|
| Checks met (current) | Easy to audit | Large ties; 4.9 miles equals 0.1 |
| Fixed weights | One number | The weights are an opinion presented as a result |
| Pareto layers | No weights; a layer-1 site is beaten by none on everything | Layers widen with each criterion; ordering inside a layer is arbitrary; with real ceilings the front collapses to one tie group (81 identical sites among 2,540 in our solar test) |
| Lexicographic with tolerance bands | Easy to state | The first criterion decides nearly everything, and tolerance makes order intransitive unless bands are fixed |
| Borda or Copeland | Uses order only | Ranks move when unrelated sites enter or leave |
| SMAA: many weightings, count how often a site finishes near the top [S17] | Replaces "our weights" with "how much do weights matter" | Uniform sampling is itself a choice; the result depends on N; ties at the ceiling need a rule |
| Best and worst case for unknowns | Shows exactly what missing data could change | Bounds are wide when a gate is unknown |

### B2. Recommendation: gates, graded groups, weight sweep, two bounds

For each use *u*:

1. **Gates.** Evaluate each as pass, fail or unknown. Any fail removes the site and records the reason. All pass: main list. Any unknown and no fail: **open list**, shown beside the main list with its count and the missing fact.
2. **Values.** Convert each criterion to 0..1 with the zero and full levels in section A.
3. **Groups.** Combine correlated criteria into one group before weighting. Grid = min(value of line distance, value of substation distance), because an interconnection needs both. Line and substation therefore count once. Where the substation is closer than the nearest mapped line by more than 2 miles, the line layer has a gap; use the substation alone and mark the value "line not mapped". Use at most five groups per use.
4. **Weight sweep.** Draw W = 1,000 vectors uniformly from the simplex once, with a fixed seed, and commit them as `weights-k3.json`, `-k4`, `-k5`. Uniform is the default. A user may state an order ("land matters most"); sort each vector to match. Never ship an unlabeled order constraint.
5. **Two bounds.** For site *i*, set its own unknowns to 0 (low) or 1 (high) and everyone else's to the opposite. For weighting *w*, let T_hi(w) be the N-th best score when all unknowns are 1 and T_lo(w) the N-th best when all are 0.
   - `worst_i` = share of weightings with low score_i ≥ T_hi(w)
   - `best_i` = share of weightings with high score_i ≥ T_lo(w)
6. **Order.** Sort by `worst`, then `best`, then mean low score. Scores that match on all three share a rank ("joint 1st of 82"). Inside a tie, group by readiness band (section C), then sort by site ID, and say so on the page.
7. **N.** Use 50 nationally. When the user filters to a state, recompute on the filtered set with N = max(10, 5% of candidates).

```
for use in USES:
  main, open, failed = gate(sites, use)
  L, H = groups(main, unknown=0), groups(main, unknown=1)      # n × k
  for w in WEIGHTS[k]:
     sL, sH = L·w, H·w
     tL, tH = nth_largest(sL, N), nth_largest(sH, N)           # quickselect
     worst += (sL >= tH - 1e-12);  best += (sH >= tL - 1e-12)
  sort by (-worst, -best, -mean(sL))
```

**Cost.** O(W·n·k) time plus O(n log n) sorting; O(n·k) memory. Measured with NumPy on 4 cores, five uses with 2,890 to 5,796 candidates took 0.05 to 0.21 s each for the sweep at W = 1,000. Seventeen uses should finish in seconds; that total is extrapolated, not run. Two seeds changed a share by at most 0.03, so print shares to the nearest 5%. The browser recomputes a state subset from the same module and weight files.

**Why it holds up.** If A is at least as good as B in every group, in both bounds, then A's shares are at least B's under every weighting. This is a testable invariant: a sampled check across the five prototype uses found no violations. It gives the Pareto guarantee without Pareto layers.

### B3. Worked example

Five candidates, three groups, N = 2, 100,000 weightings:

| Site | Land | Grid | Road | Equal-weight score | Worst | Best |
|---|---|---|---|---|---|---|
| A | 1.0 | 0.2 | 0.6 | 0.60 | 49% | 53% |
| C | 0.3 | 1.0 | 0.5 | 0.60 | 45% | 48% |
| B | 0.6 | 0.6 | 0.6 | 0.60 | 12% | 74% |
| D | 0.9 | 0.5 | ? | 0.47 to 0.80 | 25% | 95% |
| E | 0.5 | 0.5 | 0.5 | 0.50 | 0% | 0% |

(D's worst case was first published as 4%. That figure counted D's own best case among its rivals; against the other four sites alone it is 25%, confirmed by brute force on 2026-12-28.)

Equal weights cannot separate A, B and C. The sweep shows that A wins when land matters and C when grid matters. B depends on D: if D's road access is poor, B is the dependable compromise. D is one fact away from the top, which makes it the best target for research. E is worse than B on everything and can never pass it.

### B4. Missing data

- **Unknown gate.** The site goes to the open list, never to the main list or the failures. In the prototype, utility solar has 3,147 main-list sites, and 33,217 more have no usable area. (The prototype applied only the land and flood gates and let unmapped flood status through; the real engine must send those to the open list, so counts will fall.)
- **Unknown criterion.** Handled by the two bounds.
- **Filling unknowns from the inventory.** Drawing a missing area from other sites in the same program gives a fair average for the program, but the same expectation for every site in it, so it cannot order them. The known areas also come from a non-random set of states. Use it for one sentence on the open list: "5.5% of ACRES sites with a known area reach 35 acres."
- **Research value.** `best − worst` ranks which site to investigate next. Feed it to the daily research queue.

### B5. One-line result

- "Top 50 under 90% of weightings."
- "Top 50 under 5% to 95% of weightings. Unknown: road access."
- "Joint 1st: one of 82 sites that reach the full level on every measured factor."
- "Cannot be ranked: land area unknown."

Do not print the mean score. Show group values as bars labeled with the measured quantity ("0.4 mi to a 115 kV line"), never the bare 0..1 value.

### B6. The reverse question: what fits this site?

1. Evaluate all 17 uses. Split into **fits**, **open** (one or more facts missing) and **blocked**.
2. Order the fits by their **weakest group value**, then by mean value. Levels are anchored to "full for this use", so the weakest factor compares across uses better than national rank, which depends on how many sites compete. Two uses within 0.05 count as equal.
3. For each fit, print the weakest factor. For each blocked use, print one gate: the first failure in the fixed order recorded use restriction, flood zone, land, port or plant presence, grid, road. Give the measured value, the requirement and the gap.
4. Show land-class matches first. A 500-acre arsenal passes the parking gate, but truck parking belongs under "also fits part of the site".

Example, former Alcoa Vancouver smelter, WA (`WAD009045279`, 481 acres):

| Use | Result | Limiting factor |
|---|---|---|
| Data center | Fits | Land, 0.98 (481 of 500 acres) |
| Utility solar | Fits | Road, 0.73 (3.4 mi) |
| Logistics | Fits weakly | Road, 0.36 (3.4 mi; full at 0.5) |
| Port industry | Blocked | Port center 11.0 mi; needs 10, short by 1.0 |

EPA records this site as already in reuse, so the page must lead with that. The port result also shows how a point in the middle of a port area can misjudge a riverfront site; frontage should replace it.

## C. Readiness and money

Neither enters the fit ranking. Readiness orders ties and filters lists. Money is a dated checklist.

### C1. Readiness bands

| Band | Rule | Count today |
|---|---|---|
| **Ready, no controls recorded** | ACRES ready flag Y and control code N | 8,342 |
| **Ready, with use controls** | ACRES ready Y and control code Y; Superfund "Meets the Measure" | 1,360 ACRES; 947 Superfund |
| **Ready, controls not reported** | ACRES ready Y, control code U | 450 |
| **Cleanup built, reuse not cleared** | NPL construction complete or deleted, without the reuse measure; FUDS with all projects at closeout | FUDS 1,849; NPL after join |
| **Cleanup open** | Other final NPL; FUDS with projects; ACRES cleanup grant without ready flag | FUDS 1,025; ACRES 561 |
| **Not reported** | Everything else, including FUDS without projects | Majority of ACRES |

The ACRES flags are new to this project. EPA's *Cleanups in My Community* layer [R S18] was edited 2026-12-21 and matches 35,551 of our 36,003 ACRES sites. It adds the ready flag, four kinds of institutional control, and cleanup and assessment flags. EPA defines a ready property as one assessed and found not to need cleanup, or cleaned up with required controls in place, as reported by grantees [R S19]. EPA also notes that grantees sometimes do not report. **N therefore means "not reported ready", never "not ready".**

Superfund's equivalent requires that cleanup goals for current and reasonably anticipated uses are met and all required controls are in place [R S20]. "Anticipated" matters: a site cleared for industry is not cleared for housing.

Public sources that sharpen the bands:

| Source | Adds | Caveat |
|---|---|---|
| NPL sites with status, EPA ArcGIS [R S21] | Construction completion (1,251 dates), deletion and partial deletion | Site-wide; parts can differ |
| Envirofacts `sems.envirofacts_contaminants` [R S22] | 72,569 contaminant rows by medium; matches 1,651 of 1,908 Superfund sites | From decision documents, not current concentrations |
| Superfund remedy-component and IC/EC reports, FY1981–2024 [R S23] | Caps, pump-and-treat, planned controls | A decision to require a control, not proof it is in place |
| FRS ACRES interests [R S24] | Current inventory: 44,773 sites, 9,060 we lack and 290 we hold that are gone; the EPA registry ID for joins to RCRA and tanks | No acreage |
| UST Finder [R S25] | 531,310 tank releases with status and no-further-action letters | Dated 2024-12 |
| State control registries: MN, CO, UT, CA, TX, MD, FL | Recorded covenants and voluntary-cleanup status | State by state; most states absent |

EPA's public Superfund control-boundary layer holds only 163 polygons. Absence from it says nothing.

**Liability line for every site page.** A buyer who wants bona fide prospective purchaser protection must complete all appropriate inquiries before closing; key parts expire after 180 days [S26]. This needs no per-site data and tells users what to do next.

### C2. Incentives, as of 2026-12-27

| Program | Current law | Site test | Uses |
|---|---|---|---|
| 45Y / 48E, wind and solar | Ends for projects in service after 2027-12-31, unless construction began by 2026-07-04 [R S27]. A project starting now must be in service by the end of 2027 | Not site-specific | 6, 15 |
| 45Y / 48E, storage, nuclear, other | Full credit for construction starting through 2033; foreign-entity material limits apply to starts after 2025 [R S27] | Not site-specific | 7, 16, 17 |
| Energy-community bonus | In force, but only on top of a live credit. 2026 coal-closure and statistical-area lists took effect 2026-06-10 [R S28] | Tract or county, plus a separate **brownfield category** | 7, 16, 17; 6 and 15 only while their credit lasts |
| Nuclear energy-community category | Applies to 45Y advanced nuclear, not 48E [R S27] | Metro nuclear employment ≥0.17% | 17 |
| 48C manufacturing credit | No further allocations; Congress barred increases [R S27]. **Remove as an available incentive** | None | None |
| Opportunity Zones, first round | 2018 map; replaced for new designations on 2027-01-01 | Existing field `in_opportunity_zone` | Any qualifying business |
| Opportunity Zones, second round | 6,576 tracts, 2,594 rural, from 2027-01-01 [R S29]. Investments after 2026: five-year deferral, 10% basis step-up (30% in rural funds), gain exclusion after 10 years; rural improvement test 50% [R S27] | 2020 tract point-in-polygon; HUD layer matches both counts [R S30] | Any qualifying business |
| New Markets Tax Credit | Permanent [R S27] | Low-income tract; HUD tract layer [R S31] | 4, 5, 9, 11 |
| EPA cleanup grant | Up to $650,000 in FY27 [R S32]. The December 2026 act raised the statutory ceiling to $1,000,000 per site [R S33] | Owned by an eligible public or nonprofit entity | 1 to 5, 9 |
| EPA assessment grant | Up to $500,000 community-wide and $500,000 per site [R S32] | Eligible applicant | Any |
| EPA revolving loan fund | Up to $1,000,000 for new funds in FY27; subgrants up to $500,000 per site [R S32] | Existing local fund: EPA grant-jurisdiction layer | Any |
| EPA multipurpose grant | Not offered in FY27 [R S34] | None | None |
| State cleanup programs and credits | Vary by state and enrollment; New York, New Jersey and Massachusetts have credits, Iowa revised its rules in April 2026 [S35] | State table with statute link and check date | Varies |

Notes that change what the page may say:

- FY27 applications close 2027-01-28. Cleanup and loan-fund grants carry a 20% match, waived for small or disadvantaged communities and U.S. territories [R S32].
- **Brownfield category.** Our `in_energy_community` field covers coal and employment areas only. IRS guidance also accepts a site already assessed through federal, state or tribal brownfield resources as meeting the statutory definition, points to EPA's list, and lets projects up to 5 MWac rely on a Phase I report [R S36]. Property excluded by the statute, including NPL sites, does not qualify. Show ACRES sites as "may qualify as a brownfield; confirm with counsel".
- Never sum dollar values. Programs overlap, some are competitive, and eligibility belongs to the applicant as often as to the site.
- Each incentive row carries `effective_from`, `expires`, `checked_at` and a source. The page hides expired rows by date, and CI fails when a row passes its recheck date.

## D. How this could mislead, and the guards

| # | Failure | Guard |
|---|---|---|
| 1 | **Footprint read as available land.** Plume, county and residential boundaries win large-site rankings | Subtract buildings (USA Structures [R S37]), developed cover, water and wetlands. Test: the three sites named at the top must not appear on the data center main list. Until built, label acres "record area, not developable area" |
| 2 | **Occupied or committed sites rank as opportunities.** The corpus includes active bases, national labs and 1,256 Superfund sites in reuse | Status line ahead of fit; default filter "not known to be in use"; never write "available" without a listing source |
| 3 | **Data-rich states win.** Known ACRES areas come from about 11 states | Print the known-area share for each state on every ranked list; keep open counts beside the main list |
| 4 | **"90% of weightings" read as a 90% chance of success** | Fixed tooltip: "how often this site stays in the top 50 when we change which factors matter most"; ban "probability" and "likelihood" in copy tests |
| 5 | **Shares depend on N and on our levels** | Publish shares at N = 25, 50 and 100, and a run with every [J] level moved ±25%; flag sites that leave the top 50 |
| 6 | **"Ready" read as clean for any use** | Always print the anticipated use and controls beside the band; a residential fit on a site with controls shows "check restriction" and never "ready" |
| 7 | **N or blank read as contaminated or as clean** | Three-state type in the schema; a test fails if N renders as "not ready" |
| 8 | **Near a line read as power available.** Of capacity requested in 2000 to 2020, 13% was built; median request to operation was 61 months for 2025 projects [R S38] | Fixed line on uses 6, 7, 11, 12, 14 to 17: "distance is measured; capacity is not" |
| 9 | **Expired money shown as current.** The 2018 zone map is superseded in days | Dated rows and CI expiry test; switch to the 2020-tract map before 2027-01-01 |
| 10 | **Wrong upstream joins.** `iso_rto` marks 1,254 Ohio sites "non-RTO" against 281 in PJM, and 2,916 in California against 534 in CAISO | Do not use the field until regenerated. Test: a state's majority value must match a small reference table. The likely cause is the polygon defect fixed on 2026-10-18; not confirmed |
| 11 | **Steering heavy industry to burdened neighborhoods** | For uses 10 to 16, show residents within 1 mile and nearby non-industrial fits beside the industrial result; do not score it silently |
| 12 | **A polished method over thin data** | Validate against outcomes: the corpus sites EPA records in reuse, 52 mapped EPA success stories, and named plants on former industrial land. Report the hit rate even if poor |

**Tests that must exist before launch:** dominance invariant; `worst ≤ best` for every site; shell and browser agree; reordering the input changes nothing; an added, dominated site cannot raise another site's share; every level has a source or a [J] label; every gate has at least one passing and one failing corpus site.

**Build order.** (1) CIMC and FRS refresh, zone and `iso_rto` corrections. (2) Buildable-land estimate. (3) Uses 6, 9, 10, 11, 14, 15 and 16, which run on fields we have. (4) Contaminant and remedy joins. (5) Uses 1 to 5, 7 and 8, after population, walkability and building layers arrive.

## Sources

| Code | Source |
|---|---|
| S1 | Vermont's guide to the HUD noise review: https://outside.vermont.gov/agency/ACCD/ACCD_Web_Docs/CD/VCDP/ER/CD-VCDP-How-to-Calculate-Noise-Levels.pdf (HUD's own worksheet now returns 404) |
| S2 | https://www.epa.gov/lead/healthy-gardening-practices-reduce-exposure-lead-contaminated-soil |
| S3, S4 | https://www.law.cornell.edu/cfr/text/24/58.5 ; https://www.law.cornell.edu/cfr/text/24/51.103 |
| S5 | https://emp.lbl.gov/sites/default/files/emp-files/land_requirements_for_utility-scale_pv.pdf (acres per MWdc; the acre totals are our arithmetic) |
| S6 | https://cleanenergy.nj.gov/support/solar/csep-faqs-for-project-developers |
| S7 | https://www.epa.gov/electronics-batteries-management/battery-energy-storage-systems-main-considerations-safe |
| S8 | FHWA Truck Parking Development Handbook, 2022: https://www.tdot.tn.gov/PublicDocuments/%5CConstruction%5CDesign_Build%5CDB2502%5CGeneral%5CFHWA_Truck_Parking_Development_Handbook.pdf (state case-study criteria; no federal rule sets them) |
| S9, S10 | https://www.in.gov/oed/files/BESS-Handout-Siting-website.pdf ; https://www.naco.org/resource/energy-technologies-and-siting-considerations-battery-energy-storage-system-bess |
| S11 | https://www.epa.gov/re-powering/5-data-documentation-mapping-and-screening-criteria-renewable-energy-generation |
| S12 | `docs/data/manufacturing-facilities.json`, `research/manufacturing-siting-2026-11.md`, `docs/screens.js` |
| S13 | Edwards AFB article 4354128 (link in `docs/screens.js`) |
| S14 | https://www.epa.gov/system/files/documents/2022-05/best-practices-siting-solar-photovoltaics-municipal-solid-waste-landfills_051722-pub.pdf |
| S15 | https://gain.inl.gov/content/uploads/4/2024/11/INL-RPT-22-67964-Investigating-Benefits-and-Challenges-C2N.pdf |
| S16 | https://www.nrc.gov/docs/ML1218/ML12188A053.pdf (Regulatory Guide 4.7) |
| S17 | Tervonen and Figueira, 2008, Journal of Multi-Criteria Decision Analysis; https://cran.nics.utk.edu/cran/web/packages/smaa/refman/smaa.html |
| S18 | https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/Cleanups_in_my_Community_Sites/FeatureServer/0 |
| S19 | https://www.epa.gov/sites/production/files/2020-06/documents/dqr-1-3-brownfields-rau.pdf (we assume the layer's ready flag follows this definition) |
| S20 | https://www.epa.gov/superfund/superfund-remedial-performance-measures |
| S21 | Same host as S18, `Superfund_National_Priorities_List_(NPL)_Sites_with_Status_Information` |
| S22 | https://data.epa.gov/efservice/sems.envirofacts_contaminants/1:2/JSON , joined through `sems.envirofacts_site` |
| S23 | https://www.epa.gov/superfund/superfund-data-and-reports (listing read; files not downloaded) |
| S24, S25 | Same host as S18, `FRS_INTERESTS_ACRES` ; `UST_Finder_Feature_Layer_2` |
| S26 | https://www.epa.gov/brownfields/brownfields-all-appropriate-inquiries |
| S27 | Public Law 119-21: https://www.congress.gov/119/plaws/publ21/PLAW-119publ21.htm , sections 70421, 70423, 70512, 70513, 70515 |
| S28 | https://www.irs.gov/pub/irs-drop/n-26-39.pdf |
| S29 | https://www.irs.gov/newsroom/treasury-irs-announce-opportunity-zones-designations-for-over-6500-communities-across-america |
| S30, S31 | https://services.arcgis.com/VTyQ9soqVukalItT/arcgis/rest/services/Opportunity_Zones_2/FeatureServer/0 (`DESIGNATED_OZ2 = 1`) ; same host, `NMTC20`. Avoid the similarly named `OpportunityZones2`, which has 6,264 rows |
| S32 | FY27 amended guidelines. Assessment: https://apply07.grants.gov/grantsws/rest/opportunity/att/download/355515 ; loan fund: `/355518` ; cleanup: `/355519` |
| S33 | H.R. 2347 enrolled, section 1602 (Public Law 119-155): https://www.govinfo.gov/content/pkg/BILLS-119hr2347enr/html/BILLS-119hr2347enr.htm |
| S34 | https://www.epa.gov/system/files/documents/2026-11/summary-of-fy27-bf-arc-grant-guideline-changes.pdf |
| S35 | https://www.mass.gov/info-details/massachusetts-brownfields-tax-credit-btc ; https://www.njeda.gov/brownfield-redevelopment-incentive/ ; https://www.legis.iowa.gov/docs/aco/arc/0132D.pdf ; rates not checked |
| S36 | https://www.irs.gov/pub/irs-drop/n-23-29.pdf |
| S37 | https://services2.arcgis.com/FiaPA4ga0iQKduv3/arcgis/rest/services/USA_Structures_View/FeatureServer/0 |
| S38 | https://emp.lbl.gov/queues |

Other datasets named above, reachable but not joined: EPA walkability (https://www.epa.gov/smartgrowth/smart-location-mapping), land cover (https://www.mrlc.gov/data), wetlands (https://www.fws.gov/program/national-wetlands-inventory). Census blocks, USGS elevation, USACE waterways and intermodal terminals were not tested.
