"""Pydantic schema for the dashboard's output JSON.

Single source of truth for the shape of `docs/data/sites.json`. Importable
from `refresh.py` (validation before write) and from tests.
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

ProgramLiteral = Literal["superfund", "brownfield", "fuds", "brac"]


class SiteRecord(BaseModel):
    """One Superfund or ACRES (brownfield) site record.

    Optional fields default to None and are dropped from the serialized JSON
    via `model_dump(exclude_none=True)` to keep the payload compact —
    important now that ACRES adds ~36k records to the combined output.
    """

    model_config = ConfigDict(extra="forbid")

    # Stable cross-source ID. Superfund uses raw EPA_ID; ACRES uses
    # `ACRES-<PROPERTY_ID>` to avoid namespace collision.
    id: str
    program: ProgramLiteral = Field(
        description="Which inventory the record belongs to."
    )

    # Legacy aliases — kept on Superfund records so existing diff.py and
    # tests keep working. Optional on ACRES.
    epa_id: Optional[str] = None

    name: Optional[str] = None
    acreage: Optional[float] = Field(
        default=None,
        description="Acres. None means area unknown / non-areal feature (always None for ACRES).",
    )
    npl_status_code: Optional[str] = None
    npl_status: Optional[str] = None
    federal_facility: Optional[str] = Field(
        default=None, description="Decoded federal-facility label or raw code."
    )
    federal_facility_code: Optional[str] = Field(
        default=None, description="Raw single-letter federal-facility code."
    )
    region: Optional[int] = None
    address: Optional[str] = None
    city: Optional[str] = None
    county: Optional[str] = None
    state: Optional[str] = None
    zip: Optional[str] = None
    lat: Optional[float] = None
    lon: Optional[float] = None
    profile_url: Optional[str] = None
    last_updated: Optional[int] = Field(
        default=None, description="Epoch ms from source layer; None if missing."
    )
    parent_epa_id: Optional[str] = Field(
        default=None,
        description="If this site is a sub-site (NPL status 'A'), the parent's EPA_ID.",
    )
    children: Optional[list[dict[str, Optional[str]]]] = Field(
        default=None,
        description="Compact `{id, name}` records for status-'A' sub-sites rolled up under this parent.",
    )

    # FUDS-specific fields
    eligibility: Optional[str] = Field(
        default=None, description="FUDS eligibility: Eligible, Ineligible, Categorical Exclusion."
    )
    fuds_status: Optional[str] = Field(
        default=None, description="FUDS property status (e.g. 'Properties with projects')."
    )
    has_projects: Optional[str] = Field(
        default=None, description="Whether the FUDS property has projects: yes/no/tbd."
    )
    congressional_district: Optional[str] = None

    # BRAC-specific fields
    component: Optional[str] = Field(
        default=None, description="Military component (e.g. 'Army Active', 'Navy Active')."
    )

    # EPA Superfund Redevelopment infrastructure-proximity fields
    near_electric_transmission: Optional[str] = Field(
        default=None, description="Proximity to electrical transmission line."
    )
    near_highway: Optional[str] = None
    near_railroad: Optional[str] = None
    near_water_supply: Optional[str] = Field(
        default=None, description="Within municipal water service area."
    )
    near_wastewater: Optional[str] = None
    near_water_body: Optional[str] = None
    pop_density: Optional[str] = Field(
        default=None, description="Urban/rural classification."
    )
    in_opp_zone: Optional[str] = Field(
        default=None, description="Within a Federal Opportunity Zone."
    )
    in_reuse: Optional[str] = Field(
        default=None, description="Whether site is already in reuse."
    )
    data_center_reuse_candidate: Optional[bool] = Field(
        default=None,
        description="Computed: meets EPA data-center siting criteria (power, water, acreage).",
    )
    rau_status: Optional[str] = Field(
        default=None,
        description="EPA Sitewide Ready for Anticipated Use (SWRAU) status — "
                    "whether all of the site's land is ready for its anticipated "
                    "use. One of 'Meets the Measure', 'Does Not Meet the Measure', "
                    "'Does Not Meet the Measure (Retracted)', "
                    "'Meets the Measure (Formerly Retracted)', or null.",
    )

    # Universal infrastructure-proximity distances in miles, computed from
    # HIFLD + Census TIGER at refresh time by the `infra-proximity`
    # enrichment connector. Available across all programs (Superfund,
    # ACRES, FUDS, BRAC). Distances >100 mi are dropped (out-of-CONUS).
    infra_evidence: Optional[dict[str, dict]] = Field(default=None, description="Per-layer observation state and matched-asset provenance; absence never proves absent infrastructure.")
    infra_assessed_lat: Optional[float] = None
    infra_assessed_lon: Optional[float] = None
    substation_role: Optional[str] = None
    transmission_asset_id: Optional[str] = None
    substation_asset_id: Optional[str] = None
    power_plant_asset_id: Optional[str] = None
    power_plant_name: Optional[str] = None
    flood_assessed_lat: Optional[float] = None
    flood_assessed_lon: Optional[float] = None
    flood_source_observed_at: Optional[str] = None
    water_gage_record_years: Optional[int] = None
    water_gage_record_start_year: Optional[int] = None
    water_gage_record_end_year: Optional[int] = None
    water_gage_source_retrieved_at: Optional[str] = None
    water_gage_source_url: Optional[str] = None
    water_evidence_status: Optional[str] = None
    water_statistic: Optional[str] = None
    transmission_mi: Optional[float] = Field(
        default=None,
        description="Miles to nearest HIFLD electric power transmission line.",
    )
    transmission_kv: Optional[float] = Field(
        default=None,
        description="Nominal kV of the nearest HIFLD transmission line "
                    "(reported VOLTAGE field only). Source classes are retained separately in asset provenance; voltage does not establish available capacity.",
    )
    transmission_69kv_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest HIFLD line with reported voltage ≥69 kV.")
    transmission_115kv_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest HIFLD line with reported voltage ≥115 kV.")
    transmission_230kv_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest HIFLD line with reported voltage ≥230 kV.")
    transmission_unknown_kv_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest HIFLD line with no reported voltage "
                                  "(it could meet a voltage threshold).")
    rail_mi: Optional[float] = Field(
        default=None,
        description="Miles to nearest Census TIGER rail line.",
    )
    highway_mi: Optional[float] = Field(
        default=None,
        description="Miles to nearest Census TIGER primary road (Interstate / major US/state).",
    )
    gas_pipeline_mi: Optional[float] = Field(
        default=None,
        description="Miles to nearest HIFLD natural-gas pipeline (interstate + "
                    "intrastate + gathering, EIA-sourced). Proximity does not establish pipeline capacity or delivery rights.",
    )
    substation_mi: Optional[float] = Field(
        default=None,
        description="Miles to nearest mapped OSM power=substation node or bounding-box center; role and service availability require verification.",
    )
    substation_kv: Optional[float] = Field(
        default=None,
        description="Highest nominal kV reported on the nearest OSM substation "
                    "(voltage tag, max across `;`-separated values, converted "
                    "from volts). None when the tag is missing or unparseable.",
    )
    power_plant_mi: Optional[float] = Field(
        default=None,
        description="Miles to nearest HIFLD power plant (EIA-860 sourced). Nearby generation does not establish spare grid capacity or a supply agreement.",
    )
    power_plant_mw: Optional[float] = Field(
        default=None,
        description="Maximum summer capacity MW of the nearest power plant (HIFLD Total_MW); not spare capacity.",
    )
    power_plant_fuel: Optional[str] = Field(
        default=None,
        description="Primary fuel of the nearest power plant (HIFLD `PrimSource` "
                    "field — e.g. 'natural gas', 'nuclear', 'coal', 'wind', 'solar').",
    )
    power_plant_retired: Optional[bool] = Field(
        default=None,
        description="True when the nearest plant's HIFLD Status is RE/OA/OS (retired "
                    "/ out of service). False when operating/standby. None when the "
                    "Status field wasn't available (older cache). A retired plant "
                    "within 1 mi is the Conesville / Widows Creek pattern: inherited "
                    "transmission connection without competing for active capacity.",
    )

    # EIA-860M retired-plant proximity (eia-retired-plants enrichment connector).
    # Source: EIA Preliminary Monthly Electric Generator Inventory "Retired" sheet.
    # Only populated when a large (≥100 MW) dispatchable retired plant exists
    # within MAX_DISTANCE_MI (5 mi).  Scoring fires at ≤1 mi.
    retired_plant_mi: Optional[float] = Field(
        default=None,
        description="Miles to the nearest large (≥100 MW) RETIRED dispatchable "
                    "power plant from EIA-860M.  Within 1 mi = Conesville / Widows "
                    "Creek pattern: inherited transmission + stranded interconnect "
                    "agreement, no competing active load.",
    )
    retired_plant_mw: Optional[float] = Field(
        default=None,
        description="Total nameplate MW of the nearest large retired plant.",
    )
    retired_plant_fuel: Optional[str] = Field(
        default=None,
        description="EIA energy-source code of the nearest retired plant "
                    "(e.g. 'BIT' = bituminous coal, 'NG' = natural gas, "
                    "'NUC' = nuclear). Non-dispatchable (SUN/WND) plants "
                    "are excluded from the index.",
    )
    retired_plant_year: Optional[int] = Field(
        default=None,
        description="Retirement year of the nearest plant (latest year "
                    "across generating units at the plant).",
    )
    retired_plant_name: Optional[str] = Field(
        default=None,
        description="Name of the nearest retired power plant.",
    )

    # EIA-860M PLANNED-retirement proximity (planned-retirements enrichment
    # connector). Source: EIA Preliminary Monthly Electric Generator Inventory
    # "Operating" sheet, `Planned Retirement Year` column — plants ≥100 MW
    # dispatchable with an ANNOUNCED shutdown date. The forward-looking
    # counterpart to retired_plant_*: the interconnect frees on a KNOWN date,
    # and repowering / co-location deals are struck BEFORE shutdown (the
    # Homer City pattern). Populated when such a plant exists within 5 mi.
    planned_retirement_mi: Optional[float] = Field(
        default=None,
        description="Miles to the nearest large (≥100 MW) dispatchable OPERATING "
                    "plant with an announced retirement year (EIA-860M). Within "
                    "1 mi = the plant property itself frees up on a known date.",
    )
    planned_retirement_mw: Optional[float] = Field(
        default=None,
        description="Total MW retiring at the nearest planned-retirement plant.",
    )
    planned_retirement_fuel: Optional[str] = Field(
        default=None,
        description="Fuel of the nearest planned-retirement plant (e.g. 'coal', "
                    "'natural gas'). Non-dispatchable plants are excluded.",
    )
    planned_retirement_year: Optional[int] = Field(
        default=None,
        description="Announced retirement year of the nearest planned-retirement "
                    "plant (the LAST retiring unit's year at multi-unit plants).",
    )
    planned_retirement_name: Optional[str] = Field(
        default=None,
        description="Name of the nearest planned-retirement power plant.",
    )

    # Coal-to-Clean (Nuclear & Data Center) Conversion fields (Spec 04)
    coal_conversion_plant_name: Optional[str] = Field(
        default=None,
        description="Name of the nearest coal plant conversion asset (active or retired ≥100 MW).",
    )
    coal_conversion_plant_mi: Optional[float] = Field(
        default=None,
        description="Miles to the nearest coal plant conversion asset.",
    )
    coal_conversion_mw: Optional[float] = Field(
        default=None,
        description="Nameplate coal capacity in MW of the nearest coal conversion asset.",
    )
    coal_conversion_switchyard_kv: Optional[float] = Field(
        default=None,
        description="Interconnect switchyard voltage (kV) of the nearest coal conversion asset.",
    )
    coal_conversion_rail: Optional[bool] = Field(
        default=None,
        description="Whether the coal conversion asset has active rail loop/siding.",
    )
    coal_conversion_water: Optional[bool] = Field(
        default=None,
        description="Whether the coal conversion asset has dedicated water intake / NPDES discharge.",
    )
    coal_conversion_stranded_val_usd: Optional[float] = Field(
        default=None,
        description="Estimated stranded infrastructure replacement value (USD) derived from grid/water/rail assets.",
    )
    coal_conversion_queue_fasttrack: Optional[bool] = Field(
        default=None,
        description="Whether site is eligible for ISO/RTO generator replacement fast-track queue transfer (within 1.5 mi).",
    )

    # Port / shipyard proximity (port-proximity enrichment connector).
    # port_* comes from BTS/USACE NTAD Principal Ports (the top 150
    # US ports by tonnage; Coastal + Great Lakes types only — internal
    # river ports are excluded, see docs/data/ports.json).  shipyard_*
    # comes from a curated overlay of major US heavy-shipbuilding /
    # fabrication yards (docs/data/shipyards.json). Tombstone convention
    # (infra-proximity, v1.11.5): every site gets a record from the
    # connector; these fields populate only within the connector's search
    # radius, so null means "genuinely nothing that close", not "not yet
    # checked" — the frontend gates on a `_portChecked` stamp set by
    # ensurePortProximityLoaded(), mirroring `_infraChecked`.
    port_mi: Optional[float] = Field(
        default=None,
        description="Miles to the nearest BTS/USACE Principal Port (Coastal "
                    "or Great Lakes type).",
    )
    port_name: Optional[str] = Field(
        default=None, description="Name of the nearest principal port."
    )
    port_type: Optional[str] = Field(
        default=None,
        description="'Coastal' or 'Great Lakes' — the nearest port's NTAD TYPE.",
    )
    port_hurricane_freq: Optional[float] = Field(
        default=None,
        description="Annual hurricane-strike frequency at the nearest port "
                    "(FEMA NRI, via the NTAD hazard-exposure port layer) — "
                    "a coastal-risk proxy for offshore/floating siting.",
    )
    shipyard_mi: Optional[float] = Field(
        default=None,
        description="Miles to the nearest curated major US heavy-shipbuilding "
                    "/ fabrication yard.",
    )
    shipyard_name: Optional[str] = Field(
        default=None, description="Name of the nearest shipyard."
    )
    shipyard_capability: Optional[str] = Field(
        default=None,
        description="'heavy_module' (offshore module/topsides fabrication — "
                    "the capability most relevant to floating/offshore reactor "
                    "assembly), 'large_hull' (large-vessel new construction), "
                    "or 'naval_repair'.",
    )

    flood_zone: Optional[str] = Field(
        default=None,
        description="FEMA NFHL flood-zone code at the site (`A`, `AE`, `V`, `VE`, "
                    "`X`, `D`, etc.). None when the site lies outside any mapped "
                    "FEMA flood study area. Different from `in_sfha` which is "
                    "the boolean rollup.",
    )
    in_sfha: Optional[bool] = Field(
        default=None,
        description="True if the site sits inside a Special Flood Hazard Area "
                    "(1% annual chance / 100-yr floodplain — FEMA `SFHA_TF=T`). "
                    "A site in an SFHA effectively can't be permitted as "
                    "critical infrastructure without expensive elevation / "
                    "flood-proofing work.",
    )
    in_opportunity_zone: Optional[bool] = Field(
        default=None,
        description="True if the site sits inside a Treasury-designated "
                    "Qualified Opportunity Zone (QOZ). Universal nationwide "
                    "coverage from HUD's Opportunity_Zones FeatureServer "
                    "(8,765 census tracts). Distinct from the legacy "
                    "`in_opp_zone` field which is populated from EPA "
                    "RE-Powering qualitative data for Superfund sites only.",
    )
    oz_tract_geoid: Optional[str] = Field(
        default=None,
        description="GEOID10 of the Qualified Opportunity Zone census tract "
                    "containing this site (11-digit state+county+tract). "
                    "Used for hyperlinking to canonical Treasury / HUD "
                    "tract-level resources.",
    )
    oz_rural: Optional[bool] = Field(
        default=None,
        description="True if the OZ tract is designated as Rural (per the "
                    "HUD Rural flag on the Opportunity_Zones layer). Rural "
                    "OZs are a small subset (~700 tracts) but matter for "
                    "USDA-aligned investment programs.",
    )
    in_aiannha_area: Optional[bool] = Field(
        default=None,
        description="True when the site point falls in a Census TIGERweb "
                    "American Indian, Alaska Native, or Native Hawaiian Area. "
                    "Screening context only; not land title or a consultation conclusion.",
    )
    aiannha_area_count: Optional[int] = Field(
        default=None,
        description="Number of overlapping TIGERweb AIANNHA mapped geographies.",
    )
    aiannha_areas: Optional[list[dict[str, Optional[str]]]] = Field(
        default=None,
        description="Compact name, GEOID, and category records for containing AIANNHA areas.",
    )
    county_fips: Optional[str] = Field(default=None, description="5-digit FIPS of the county containing the site point.")
    county_mfg_jobs: Optional[int] = Field(default=None, description="QCEW private manufacturing jobs in the county.")
    county_mfg_wage: Optional[int] = Field(default=None, description="QCEW average annual pay, private manufacturing, USD.")
    county_mfg_share: Optional[float] = Field(default=None, description="Manufacturing share of private jobs, 0-1.")
    county_construction_jobs: Optional[int] = Field(default=None, description="QCEW private construction jobs in the county.")
    county_utilities_jobs: Optional[int] = Field(default=None, description="QCEW private utilities jobs in the county.")
    county_jobs_total: Optional[int] = Field(default=None, description="QCEW private jobs, all industries.")
    county_chem_jobs: Optional[int] = Field(default=None, description="QCEW private jobs in the county, NAICS 325 (chemicals). Absent when BLS suppresses the cell.")
    county_metal_jobs: Optional[int] = Field(default=None, description="QCEW private jobs in the county, NAICS 331 (primary metals). Absent when BLS suppresses the cell.")
    county_fabmetal_jobs: Optional[int] = Field(default=None, description="QCEW private jobs in the county, NAICS 332 (fabricated metal products). Absent when BLS suppresses the cell.")
    county_machinery_jobs: Optional[int] = Field(default=None, description="QCEW private jobs in the county, NAICS 333 (machinery). Absent when BLS suppresses the cell.")
    county_electronics_jobs: Optional[int] = Field(default=None, description="QCEW private jobs in the county, NAICS 334 (computers and electronics). Absent when BLS suppresses the cell.")
    county_electrical_jobs: Optional[int] = Field(default=None, description="QCEW private jobs in the county, NAICS 335 (electrical equipment). Absent when BLS suppresses the cell.")
    county_transport_equip_jobs: Optional[int] = Field(default=None, description="QCEW private jobs in the county, NAICS 336 (transportation equipment). Absent when BLS suppresses the cell.")
    county_warehouse_jobs: Optional[int] = Field(default=None, description="QCEW private jobs in the county, NAICS 493 (warehousing and storage). Absent when BLS suppresses the cell.")
    county_truck_jobs: Optional[int] = Field(default=None, description="QCEW private jobs in the county, NAICS 484 (truck transportation). Absent when BLS suppresses the cell.")
    county_datacenter_jobs: Optional[int] = Field(default=None, description="QCEW private jobs in the county, NAICS 518 (data processing and hosting). Absent when BLS suppresses the cell.")
    county_unemployment_rate: Optional[float] = Field(default=None, description="LAUS annual average unemployment rate, percent.")
    homes_half_mi: Optional[int] = Field(default=None, ge=0, description="2020 Census housing units in blocks centered within half a mile of the site point.")
    homes_1mi: Optional[int] = Field(default=None, ge=0, description="2020 Census housing units in blocks centered within a mile of the site point.")
    county_rent_burden: Optional[float] = Field(default=None, ge=0, le=1, description="ACS five-year share of renter households paying 30% or more of income in rent.")
    county_median_income: Optional[int] = Field(default=None, ge=0, description="ACS five-year median household income, USD.")
    industrial_cents_kwh: Optional[float] = Field(default=None, description="EIA state average industrial retail price, cents/kWh.")
    commercial_cents_kwh: Optional[float] = Field(default=None, description="EIA state average commercial retail price, cents/kWh.")
    power_price_year: Optional[int] = Field(default=None, description="Data year of the EIA state price.")
    county_labor_force: Optional[int] = Field(
        default=None, description="County civilian labor force (ACS 5-Year or LAUS annual average)."
    )
    county_construction_employment: Optional[int] = Field(
        default=None, description="ACS 5-Year county construction-industry employment estimate."
    )
    county_median_household_income: Optional[int] = Field(
        default=None, description="ACS 5-Year county median household income estimate."
    )
    workforce_county: Optional[str] = Field(
        default=None, description="County name used for the ACS workforce join."
    )
    workforce_data_year: Optional[int] = Field(
        default=None, description="ACS vintage used for county workforce estimates."
    )
    in_energy_community: Optional[bool] = Field(
        default=None,
        description="True if the site sits inside an IRA (Inflation Reduction "
                    "Act) 'energy community' — a coal-closure census tract "
                    "(coal mine closed after 1999 or coal generator retired "
                    "after 2009, plus adjacent tracts) OR a fossil-fuel-"
                    "employment statistical area (MSA/non-MSA with >=0.17% "
                    "direct fossil-fuel employment and unemployment >= the "
                    "national average). Clean-energy projects built on an "
                    "energy community earn a +10 percentage-point ITC/PTC "
                    "bonus under IRA sec. 45/48 — a material IRR lever for "
                    "behind-the-meter generation paired with a data center. "
                    "Source: DOE NETL energy-community layers (2024 edition).",
    )
    energy_community_type: Optional[str] = Field(
        default=None,
        description="Which IRA energy-community category the site qualifies "
                    "under: 'coal_closure' (census-tract level; the more "
                    "localized, higher-confidence signal — takes precedence) "
                    "or 'fossil_fuel_employment' (county / statistical-area "
                    "level). The brownfield category (CERCLA sec. 101(39)) is "
                    "deliberately NOT auto-asserted here: it excludes NPL "
                    "sites and carries BFPP nuances our program flag can't "
                    "cleanly resolve, so we only assert the two unambiguous "
                    "geographic categories.",
    )
    energy_community_detail: Optional[str] = Field(
        default=None,
        description="For coal_closure communities, why the tract qualifies: "
                    "'Mine closure', 'Generator closure', or 'Adjacent to "
                    "closure'. For fossil_fuel_employment, the MSA / non-MSA "
                    "area name. Human-readable provenance for the detail panel.",
    )
    iso_rto: Optional[str] = Field(
        default=None,
        description="Regional transmission organization / independent system "
                    "operator containing this site, e.g. PJM, MISO, ERCOT, "
                    "CAISO, SPP, NYISO, ISO-NE, or non-RTO when the site is "
                    "in the lower-48 but outside an EIA/HIFLD RTO polygon.",
    )
    climate_zone: Optional[str] = Field(
        default=None,
        description="IECC / ASHRAE climate zone by county, e.g. 5B or 3A. "
                    "Derived from DOE Building America / PNNL county climate "
                    "zone boundaries.",
    )

    # FEMA National Risk Index (county-level, fema-nri enrichment connector).
    # Composite + per-hazard natural-hazard risk. For DC siting the marquee
    # operational hazards are wildfire (direct threat / insurability),
    # drought (cooling-water availability), and heat wave (cooling load).
    nri_risk_score: Optional[float] = Field(
        default=None,
        description="FEMA National Risk Index composite score (0-100 national "
                    "percentile) for the county containing the site. Higher = "
                    "more natural-hazard risk.",
    )
    nri_risk_rating: Optional[str] = Field(
        default=None,
        description="FEMA NRI composite rating bucket: 'Very Low', "
                    "'Relatively Low', 'Relatively Moderate', 'Relatively "
                    "High', 'Very High', or 'Insufficient Data'.",
    )
    nri_wildfire_rating: Optional[str] = Field(
        default=None,
        description="FEMA NRI wildfire risk rating (same bucket scale). The "
                    "marquee climate hazard for data-center siting — drives "
                    "insurability and the climate penalty in dc-score.js.",
    )
    nri_drought_rating: Optional[str] = Field(
        default=None,
        description="FEMA NRI drought risk rating (same bucket scale). Proxy "
                    "for cooling-water availability stress.",
    )
    nri_heatwave_rating: Optional[str] = Field(
        default=None,
        description="FEMA NRI heat-wave risk rating (same bucket scale). "
                    "Higher heat-wave risk raises cooling load / lowers "
                    "free-cooling hours. Displayed for context; not penalized.",
    )

    # Ownership / transfer / history. Most are still None for most programs;
    # FUDS populates `current_owner` directly from the source.
    # Coordinate-quality flags from the `coord-quality` connector. Absent
    # means no known problem — the field only appears on records where the
    # location is demonstrably less trustworthy than the marker implies.
    coord_flags: Optional[list[str]] = Field(
        default=None,
        description="Any of: state_mismatch (point outside its own state's "
                    "polygon), outside_us, placeholder (whole/half degree), "
                    "shared_point (>=3 records on one coordinate — geocoder "
                    "centroid), low_precision (<=2 decimal places).",
    )
    coord_actual_state: Optional[str] = Field(
        default=None,
        description="For state_mismatch: the state the coordinate actually "
                    "falls in, per the us-states.json polygons.",
    )
    coord_state_gap_mi: Optional[float] = Field(
        default=None,
        description="For state_mismatch: miles from the point to the nearest "
                    "boundary of the state the record claims.",
    )
    coord_shared_count: Optional[int] = Field(
        default=None,
        description="For shared_point: how many records sit on this exact "
                    "coordinate.",
    )

    # --- Water proximity (connectors/water_proximity.py) --------------------
    # The project's first quantitative water signal. Everything before this
    # was electrons, freight or fuel; process water is the binding constraint
    # for every metallurgical facility type the siting tabs screen for.
    water_gage_mi: Optional[float] = Field(
        default=None, ge=0,
        description="Miles to the nearest active USGS streamflow gage with a "
                    "published mean annual discharge.",
    )
    water_flow_cfs: Optional[float] = Field(
        default=None, gt=0,
        description="That gage's mean annual discharge in cubic feet per "
                    "second, averaged over its period of record. A LONG-RUN "
                    "AVERAGE, not a permittable low-flow (7Q10) statistic — it "
                    "screens a candidate and never clears one.",
    )
    water_100cfs_gage_mi: Optional[float] = Field(
        default=None, ge=0,
        description="Miles to the nearest gage whose mean annual discharge is at least "
                    "100 cfs (the nickel screen's threshold). Often not the nearest gage.",
    )
    water_100cfs_flow_cfs: Optional[float] = Field(default=None, gt=0)
    water_gage_name: Optional[str] = Field(default=None)
    water_gage_id: Optional[str] = Field(
        default=None, description="USGS site number, for the NWIS deep link."
    )

    # --- Nickel supply-chain proximity (connectors/nickel_anchor_proximity.py)
    nickel_anchor_mi: Optional[float] = Field(
        default=None, ge=0, description="Miles to the nearest nickel-anchor of any kind."
    )
    nickel_anchor_name: Optional[str] = Field(default=None)
    nickel_anchor_kind: Optional[str] = Field(default=None)
    nickel_feedstock_id: Optional[str] = Field(default=None)
    nickel_demand_id: Optional[str] = Field(default=None)
    nickel_acid_id: Optional[str] = Field(default=None)
    nickel_feedstock_mi: Optional[float] = Field(
        default=None, ge=0,
        description="Miles to the nearest nickel feedstock source — a mine, "
                    "mill, or tailings/black-mass reprocessing project.",
    )
    nickel_demand_mi: Optional[float] = Field(
        default=None, ge=0,
        description="Miles to the nearest nickel offtake — a battery cell/CAM "
                    "plant or a stainless mill.",
    )
    nickel_acid_mi: Optional[float] = Field(
        default=None, ge=0,
        description="Miles to the nearest bulk sulfuric-acid source. A "
                    "hydromet refinery either rails acid in or burns sulfur "
                    "on site, so this is a cost signal, not a gate.",
    )

    current_owner: Optional[str] = None
    current_owner_source: Optional[str] = Field(
        default=None,
        description="Provenance label for current_owner (e.g. 'USACE FUDS', "
                    "'EPA ACRES PPF') so the UI can cite without ambiguity.",
    )
    parcel_acreage: Optional[float] = Field(
        default=None,
        description="GIS acreage of the cadastral parcel the site falls on, "
                    "from the matched statewide parcel layer (parcel-owner "
                    "connector). Answers 'how many acres are actually available "
                    "for development' at the parcel level — and is the ONLY "
                    "land-size signal for ACRES brownfields, whose source has no "
                    "acreage column at all (see CLAUDE.md gap #1). Distinct from "
                    "`acreage` (the program's own reported site boundary area).",
    )
    parcel_id: Optional[str] = Field(
        default=None,
        description="Parcel identifier (APN / PIN) from the matched statewide "
                    "parcel layer, for provenance / cross-reference to the "
                    "county assessor record.",
    )
    historical_owners: Optional[list[str]] = None
    encumbrances: Optional[list[str]] = None
    remediation_detail: Optional[dict] = None

    # Related federal documents per site (RODs, ESDs, Five Year Reviews,
    # fact sheets, technical reports). Populated by enrichment connectors
    # such as `epa-superfund-docs`. Each entry is a small dict — the
    # frontend renders title + date + link in the detail panel.
    documents: Optional[list[dict]] = Field(
        default=None,
        description="Related federal documents (title, url, date, category, "
                    "doc_id, ou_id, size, pages).",
    )

    # EPA ECHO (Enforcement & Compliance History Online) summary.
    # Populated by the `epa-echo` enrichment connector. Open enforcement,
    # recent violations, or unpaid penalties make a site materially
    # untransactable — high-signal field for due diligence.
    enforcement: Optional[dict] = Field(
        default=None,
        description="ECHO enforcement summary: registry_id, dfr_url, "
                    "inspections_5yr, formal_actions_5yr, informal_actions_5yr, "
                    "penalties_5yr_usd, current_compliance, last_violation_date, "
                    "last_inspection_date, has_npdes_permit (bool — CWA/NPDES "
                    "permit holder, proxy for legacy industrial water access), "
                    "programs (list).",
    )

    # EPA ACRES cleanup status + grant history (acres-cleanup enrichment).
    # Only populated for brownfield (ACRES) records; null for other programs.
    cleanup_status: Optional[str] = Field(
        default=None,
        description="Legacy field for ACRES cooperative-agreement CA_Status (Open or Closed); "
                    "not a measure of cleanup progress or readiness for reuse.",
    )
    cleanup_complete_date: Optional[str] = Field(
        default=None,
        description="ISO date (YYYY-MM-DD) reported for completion of physical cleanup activities; "
                    "separate from cooperative-agreement status and readiness for reuse.",
    )
    grant_total_usd: Optional[int] = Field(
        default=None,
        description="Sum of all EPA brownfield grant awards for this property (USD).",
    )
    grant_count: Optional[int] = Field(
        default=None,
        description="Number of individual EPA brownfield grant awards.",
    )
    grant_types: Optional[list[str]] = Field(
        default=None,
        description="Unique grant types awarded: Assessment, Cleanup, RLF, etc.",
    )

    # Written by build/join.mjs. Distances are absent beyond each layer's search
    # radius (100 mi for lines, 300 mi for hubs).
    rail_net_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest US rail line in use, any owner (FRA rail network)."
    )
    rail_owner: Optional[str] = Field(
        default=None, description="Reporting mark of that line's first-listed owner."
    )
    class1_rail_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest line a Class I railroad owns or has trackage rights on."
    )
    class1_rail_owner: Optional[str] = Field(
        default=None, description="BNSF, UP, CSXT, NS, CN or CPKC: the Class I railroad on that line."
    )
    intermodal_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest rail-truck intermodal terminal (BTS)."
    )
    intermodal_name: Optional[str] = Field(
        default=None, description="That terminal's name, city and state."
    )
    interstate_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest Interstate roadway (FHWA National Highway System); not to an interchange."
    )
    cargo_airport_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest FAA cargo service airport (over 100 million lb all-cargo landed weight)."
    )
    cargo_airport_name: Optional[str] = Field(
        default=None, description="That airport's name and FAA identifier."
    )
    ix_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest internet exchange. Source points are metro-level, so good to about 10 miles."
    )
    ix_name: Optional[str] = Field(
        default=None, description="That exchange's name."
    )
    ix_net_count: Optional[int] = Field(
        default=None, description="Networks participating at that exchange."
    )
    in_protected_area: Optional[bool] = Field(
        default=None, description="Site point is inside a PAD-US unit with GAP status 1 or 2. Absent when not checked."
    )
    protected_area_name: Optional[str] = Field(
        default=None, description="Name of that unit."
    )
    protected_area_manager: Optional[str] = Field(
        default=None, description="Agency or body managing that unit."
    )
    dock_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest dock that moves freight (USACE dock records). Most are barge docks."
    )
    dock_name: Optional[str] = Field(
        default=None, description="That dock's name."
    )
    dock_port: Optional[str] = Field(
        default=None, description="Port the dock record names, when it names one."
    )
    dock_depth_ft: Optional[float] = Field(
        default=None, description="Deepest berth recorded at that dock, feet; absent when not surveyed."
    )
    water_body_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest lake of 10 sq km or more, mapped wide river or tidal water; absent beyond 50 miles."
    )
    water_body_name: Optional[str] = Field(default=None, description="Its name, where the source gives one.")
    water_body_kind: Optional[str] = Field(default=None, description="lake, reservoir, river, canal or coast.")
    water_body_sqkm: Optional[float] = Field(default=None, description="Area of the matched polygon, sq km.")
    fresh_water_mi: Optional[float] = Field(
        default=None, description="The same distance with tidal water left out."
    )
    fresh_water_name: Optional[str] = Field(default=None, description="Its name, where the source gives one.")
    fresh_water_kind: Optional[str] = Field(default=None, description="lake, reservoir, river or canal.")
    # Land cover and buildings inside the site's footprint (scripts/build_land_cover.py).
    frame: Optional[str] = Field(default=None, description="What was measured: 'boundary' (the agency's polygon) or 'circle' (an equal-area circle around the point).")
    frame_acres: Optional[float] = Field(default=None, ge=0, description="Area of that footprint, acres.")
    developed_share: Optional[float] = Field(default=None, ge=0, le=1, description="Share of 30 m pixels classed low, medium or high intensity developed.")
    developed_open_space_share: Optional[float] = Field(default=None, ge=0, le=1, description="Share classed developed open space (lawns, parks, road margins).")
    water_wetland_share: Optional[float] = Field(default=None, ge=0, le=1, description="Share classed open water, ice or wetland.")
    forest_share: Optional[float] = Field(default=None, ge=0, le=1, description="Share classed forest.")
    open_share: Optional[float] = Field(default=None, ge=0, le=1, description="Share not built, water or wetland.")
    open_acres: Optional[float] = Field(default=None, ge=0, description="frame_acres times open_share.")
    land_cover_year: Optional[int] = Field(default=None, description="Year of the land-cover layer.")
    structures: Optional[int] = Field(default=None, ge=0, description="Buildings that touch the footprint (USA Structures).")
    residential_structures: Optional[int] = Field(default=None, ge=0, description="Of those, buildings classed residential.")
    built_footprint_share: Optional[float] = Field(default=None, ge=0, le=1, description="Roof area over footprint area.")
    low_flow_gage_id: Optional[str] = Field(default=None, description="USGS id of the site's nearest streamgage.")
    low_flow_cfs: Optional[float] = Field(
        default=None, description="Published 7Q10 low flow at that gage, cfs. Absent means unpublished, never zero."
    )
    low_flow_stat: Optional[str] = Field(default=None, description="The statistic, normally 7Q10.")
    water_100cfs_gage_id: Optional[str] = Field(default=None, description="USGS id of the nearest gage with mean flow of 100 cfs or more.")
    water_100cfs_low_flow_cfs: Optional[float] = Field(default=None, description="Published 7Q10 low flow at that gage, cfs.")
    deep_dock_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest freight dock recorded at 30 ft deep or more."
    )
    deep_dock_name: Optional[str] = Field(default=None, description="That dock's name.")
    deep_dock_depth_ft: Optional[float] = Field(
        default=None, description="Deepest berth recorded at that dock, feet."
    )
    dock_count_5mi: Optional[int] = Field(
        default=None, description="Freight docks within 5 miles. Absent when none is within 100 miles."
    )
    pop_center_mi: Optional[float] = Field(
        default=None, description="Miles to the nearest incorporated place of 25,000 or more residents."
    )
    pop_center_name: Optional[str] = Field(
        default=None, description="That place's name and state."
    )
    pop_center_pop: Optional[int] = Field(
        default=None, description="That place's 2024 population estimate."
    )
    pop_10mi: Optional[int] = Field(
        default=None, description="2020 residents of block groups whose population center is within 10 miles."
    )
    pop_density_sqmi: Optional[float] = Field(
        default=None, description="pop_10mi divided by the area of the 10-mile circle."
    )

    # AI-generated plain-English site summary (Claude Haiku). Populated by
    # the `ai-summary` enrichment connector. Cached by content-hash of the
    # source fields so re-runs only re-bill when the underlying data
    # actually changes. Synthesizes name, status, acreage, documents, infra,
    # and enforcement into a 3-paragraph buyer-oriented narrative.
    summary: Optional[str] = Field(
        default=None,
        description="3-paragraph plain-English narrative generated by Claude Haiku.",
    )
    summary_meta: Optional[dict] = Field(
        default=None,
        description="Provenance for `summary`: model, hash, generated_at (ISO8601).",
    )


class Payload(BaseModel):
    """Top-level shape of sites.json (single-source) or sites.json (combined)."""

    model_config = ConfigDict(extra="forbid")

    generated_at: str
    source_metadata: Optional[dict] = None
    source: str
    source_url: str
    limit: Optional[int] = Field(
        default=None,
        description="None = unlimited (all features). Int = top-N truncation.",
    )
    count: int
    sites: list[SiteRecord]
    # Set on the combined sites.json: lists per-program counts so the frontend
    # can render a source filter without scanning the full record list.
    programs: Optional[dict[str, int]] = None


class OverlayFacts(SiteRecord):
    """One site outside the brownfield inventory in docs/data/overlay-facts.json:
    a coal plant, closed industrial plant, military base, nuclear site or DOE land unit.
    Same field names as the site inventory, so one loader reads both."""

    program: Literal["coal", "industry", "military", "nuclear", "doe"]


class CoalConversionAsset(BaseModel):
    """One coal plant facility evaluated for nuclear or data center conversion (Spec 04).

    Provenance contract: every row carries `source_url` (verified resolving) +
    `verified_at` (YYYY-MM-DD audit stamp, STATE_DC_INCENTIVES discipline).
    Fields no public document supports (intake GPM, NPDES IDs) stay None —
    absent means unverified. `queue_transfer_eligible` is DERIVED from status
    (true only for retired / planned_retirement: an operating plant's
    interconnection is not transferable, and a gas-converted plant's POI is
    occupied by its successor units), never hand-set.
    """

    model_config = ConfigDict(extra="forbid")

    eia_plant_id: Optional[int] = Field(
        default=None,
        description="EIA Plant Code — set only when verified against EIA-860M, never hand-typed.",
    )
    plant_name: str
    utility_operator: str
    state: str = Field(min_length=2, max_length=2)
    county: str
    latitude: float
    longitude: float
    status: Literal["operating", "retired", "planned_retirement", "converted_gas"]
    retired_year: Optional[int] = None
    planned_retirement_year: Optional[int] = None
    nameplate_coal_mw: float = Field(ge=0.0)
    switchyard_kv: float = Field(ge=0.0)
    has_rail: bool
    has_water_intake: bool
    intake_flow_gpm: Optional[float] = None
    npdes_permit_id: Optional[str] = None
    site_acreage: Optional[float] = None
    iso_rto: str
    poi_occupied: bool = Field(
        default=False,
        description="True when a successor plant on-site already uses the interconnection "
        "(e.g. a coal-to-gas CC) — the coal units may be retired but the POI is NOT free; "
        "at best there is Order-845 surplus headroom.",
    )
    queue_transfer_eligible: bool
    est_stranded_asset_value_usd: float = Field(
        description="MODELED estimate (spec 04 §4.1 formula) — label as such in every UI surface."
    )
    conversion_suitability: Literal["nuclear_preferred", "datacenter_preferred", "dual_feasible"]
    note: Optional[str] = Field(
        default=None, description="Deal context (life extension, conversion project, consent decree)."
    )
    source_url: str = Field(description="Per-row citation; must resolve.")
    verified_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class CoalConversionProximityRecord(BaseModel):
    """Proximity link from a tracked brownfield to an adjacent coal conversion asset."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(description="Tracked brownfield site ID")
    coal_conversion_plant_name: str
    coal_conversion_plant_mi: float = Field(ge=0.0)
    coal_conversion_mw: float = Field(ge=0.0)
    coal_conversion_switchyard_kv: float = Field(ge=0.0)
    coal_conversion_rail: bool
    coal_conversion_water: bool
    coal_conversion_stranded_val_usd: float = Field(ge=0.0)
    coal_conversion_queue_fasttrack: bool


class FederalCleanEnergySite(BaseModel):
    """One flagship DOE 'Cleanup to Clean Energy' / AI-data-center / Mine Lands
    federal clean-energy site (Spec 08). Same provenance contract as
    CoalConversionAsset: `solicitation_url` must be a real resolving URL
    (never a guessed slug) and every row carries a `verified_at` audit stamp.
    Re-audit quarterly — these programs move on political timelines."""

    model_config = ConfigDict(extra="forbid")

    site_id: str = Field(description="Unique identifier e.g. 'doe-em-srs'")
    site_name: str
    managing_office: Literal["DOE-EM", "DOE-NNSA", "DOE-OCED", "BLM", "OSMRE", "DOD-AFCEC", "DOD-ANPI"]
    state: str = Field(min_length=2, max_length=2)
    county: str
    latitude: float
    longitude: float
    available_acreage: float = Field(
        ge=0.0,
        description="Full reservation/withdrawal acreage (reference scale of the federal site).",
    )
    offered_acreage: Optional[float] = Field(
        default=None,
        ge=0.0,
        description="Acreage actually identified/offered for development when the program "
        "has named one (e.g. INL's ~44k ac for AI infrastructure of the 570k-ac site) — "
        "the actionable figure; render it alongside, never conflate with available_acreage.",
    )
    target_technologies: list[str]
    program_stage: Literal["RFI_Issued", "RFQ_Awarded", "Lease_Executed", "Pre_Application", "Construction"]
    commercial_partner: Optional[str] = None
    solicitation_url: str
    nepa_review_document_url: Optional[str] = None
    key_advantages: list[str]
    verified_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")



class HanfordSourceLink(BaseModel):
    """One labeled citation link on a DOE-site dossier row (Hanford-named for
    identifier continuity; validates every DOE site dossier)."""

    model_config = ConfigDict(extra="forbid")

    label: str
    url: str = Field(pattern=r"^https://")


class DoeInfrastructureRow(BaseModel):
    """One cited site-level infrastructure fact on a DOE-site dossier.

    The seven categories are the dossier's infrastructure vocabulary —
    `power_td` (transmission & distribution / interconnection) and
    `natural_gas` were added 2026-08-24 by user direction alongside the
    classic water/rail/road/fiber/workforce set. Every row is a curated
    claim with its own citation; a category with no verifiable public
    source is omitted, never invented.
    """

    model_config = ConfigDict(extra="forbid")

    category: Literal[
        "power_td", "natural_gas", "water", "rail", "road", "fiber", "workforce",
    ]
    summary: str
    source_label: str
    source_url: str = Field(pattern=r"^https://")
    extra_sources: Optional[list[HanfordSourceLink]] = None
    evidence_scope: Optional[Literal["asset", "facility", "corridor", "regional"]] = None
    asset_ids: Optional[list[str]] = None
    unresolved: Optional[str] = None
    verified_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class HanfordOpportunity(BaseModel):
    """One curated opportunity assessment on a Hanford parcel.

    `fit` is an editorial judgement with a cited rationale — screening
    evidence informs it, it is never computed from a score. The four values:
    anchored (already committed/operating), strong (pursue now), conditional
    (a named gate must clear), precluded (designation/mission forecloses it —
    saying so out loud is the point).
    """

    model_config = ConfigDict(extra="forbid")

    kind: Literal[
        "solar_storage", "advanced_nuclear", "ai_datacenter",
        "advanced_manufacturing", "battery_storage", "research_campus",
        "conservation", "heritage_tourism",
        # Added 2026-08-24 for the SRS/Portsmouth/Paducah/WIPP dossiers:
        "gas_generation", "hydrogen_ammonia", "nuclear_fuel_cycle",
        "waste_disposal",
    ]
    fit: Literal["anchored", "strong", "conditional", "precluded"]
    rationale: str


class HanfordFacilityFit(BaseModel):
    """One row of the data-center-vs-reactor-class comparison on a DOE-site
    parcel — distinct from HanfordOpportunity's single combined
    "advanced_nuclear" kind because each reactor tier has a different
    licensing pathway, water draw, and footprint. Same fit vocabulary and
    editorial-judgement contract as HanfordOpportunity.

    2026-08-24 rework: every cell now names its binding `constraint` (the
    one factor that decides the fit — "mission", "water", "licensing",
    "land", "power", "gas", "workforce", "security") and may carry its own
    `sources` when the rationale asserts a fact beyond the parcel's own
    row-level citation. The rationale must be visible in the UI, never
    tooltip-only.
    """

    model_config = ConfigDict(extra="forbid")

    type: Literal["data_center", "lwr_pwr", "smr", "microreactor"]
    fit: Literal["anchored", "strong", "conditional", "precluded"]
    rationale: str
    constraint: Literal[
        "mission", "water", "licensing", "land", "power", "gas", "workforce", "security"
    ] = Field(
        description="Short label of the binding factor deciding this fit "
        "(mission/water/licensing/land/power/gas/workforce/security).",
    )
    sources: Optional[list[HanfordSourceLink]] = None


class HanfordParcel(BaseModel):
    """One named land unit of a DOE site in an E2E NEPA dossier.

    Hanford-named for identifier continuity, but since 2026-08-24 this class
    validates every DOE-site dossier file (hanford/srs/portsmouth/paducah/
    wipp-e2e.json). 'Parcel' means a named land unit of a federal site —
    never a cadastral parcel; coordinates are representative points, not
    boundaries. Same provenance contract as CoalConversionAsset: every row
    carries `source_url` (verified resolving) + `verified_at` (YYYY-MM-DD
    audit stamp). The screening/geojson/corpus fields are generated by the
    dossier builders, not curated; they are typed loosely here because
    their shape belongs to nepa-mcp and to the corpus join, while
    extra="forbid" still catches curated-field typos.
    """

    model_config = ConfigDict(extra="forbid")

    id: str
    name: str
    kind: Literal[
        "cleanup_area", "cleanup_core", "transferred", "leased_energy",
        "conservation", "cultural", "context_campus", "operating_mission",
        "leased_industrial",
    ]
    lat: float
    lon: float
    coord_note: str
    approx_acres: Optional[float] = Field(
        default=None, ge=0.0,
        description="None = no published figure exists (rendered as 'size "
        "not published', never invented — e.g. the Centrus ACP footprint).",
    )
    corpus_site_id: Optional[str] = Field(
        default=None,
        description="Join key into the dashboard corpus (the four Hanford NPL EPA IDs).",
    )
    clup_designation: Optional[str] = Field(
        default=None,
        description="DOE/EIS-0222-F land-use designation when unambiguous; None = confirm on the CLUP map.",
    )
    clup_note: str
    status: str
    availability: str
    source_url: str = Field(pattern=r"^https://")
    extra_sources: Optional[list[HanfordSourceLink]] = None
    verified_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    opportunities: list[HanfordOpportunity]
    facility_fit: list[HanfordFacilityFit]
    # Generated (never curated) fields, present in the emitted JSON:
    screening: Optional[dict] = None
    geojson_url: Optional[str] = None
    map_summary: Optional[dict] = None
    corpus_record: Optional[dict] = None
    nearby_tracked: Optional[list[dict]] = None


class Port(BaseModel):
    """One BTS/USACE NTAD Principal Port — a map-overlay catalog row.

    Live-fetched (not curated) by scripts/build_ports_overlay.py from the
    public NTAD_Hazard_Exposure_Principal_Ports FeatureServer (150 top-
    tonnage US ports; TYPE in {Coastal, Great Lakes} kept, Internal river
    ports dropped). `lat`/`lon` are the polygon's bounding-box center
    (envelope_center — same convention BRAC uses for polygon geometry),
    not a true centroid. This is an OVERLAY like reference-campuses.json,
    NOT a SiteRecord set, so it stays out of refresh.py's Payload pipeline.
    """

    model_config = ConfigDict(extra="forbid")

    name: str
    port_type: Literal["Coastal", "Great Lakes"]
    state: Optional[str] = Field(
        default=None, pattern=r"^[A-Z]{2}$",
        description="2-letter state/territory code parsed from the port name "
                    "(e.g. 'Honolulu, O'ahu, HI' -> 'HI'). Used only to remap "
                    "AK/HI/PR/VI ports into the map's cartographic insets — "
                    "the old map moved Alaska and Hawaii into insets.",
    )
    lat: float
    lon: float
    hurricane_freq: Optional[float] = Field(
        default=None,
        description="Annual hurricane-strike frequency (FEMA NRI, from the "
                    "same hazard-exposure layer).",
    )
    source_url: str = Field(pattern=r"^https://")
    verified_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class Shipyard(BaseModel):
    """One curated major US heavy-shipbuilding / fabrication yard.

    Curated by scripts/build_shipyards.py — no public GIS layer of US
    shipyards exists (MARAD publishes PDF surveys, not a geodata service),
    so this follows the reference-campuses.json / coal-conversions.json
    curated-provenance contract: every row carries `source_url` (verified
    resolving) + `verified_at` (YYYY-MM-DD). Coordinates are facility- or
    city-approximate, not surveyed — `coord_note` says which.
    """

    model_config = ConfigDict(extra="forbid")

    id: str
    name: str
    operator: str
    city: str
    state: str = Field(min_length=2, max_length=2)
    lat: float
    lon: float
    coord_note: str
    capability: Literal["heavy_module", "large_hull", "naval_repair"] = Field(
        description="'heavy_module' = offshore module/topsides fabrication "
                    "(graving dock or heavy-lift crane rated for reactor-scale "
                    "modules) — the capability most relevant to floating/"
                    "offshore nuclear assembly. 'large_hull' = large-vessel new "
                    "construction (naval or commercial). 'naval_repair' = "
                    "drydock/repair capacity without new-construction fabrication."
    )
    note: Optional[str] = Field(default=None, description="Capability detail / notable programs.")
    source_url: str = Field(pattern=r"^https://")
    verified_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class Streamgage(BaseModel):
    """One active USGS streamflow gage with a long-term mean annual discharge.

    Live-fetched (not curated) by scripts/build_streamgages_overlay.py from
    the public USGS NWIS RDB web services — see data-source-research.md §16
    (the JS-rendered monitoring-location pages are useless to a scraper; the
    RDB endpoints are the scriptable contract) and §34 for this pass.

    This is the project's FIRST quantitative water signal. Every other infra
    layer (transmission, substation, rail, highway, gas, ports) was already
    collected; process water was not, and it is the binding constraint for
    every metallurgical facility type this dashboard screens for. The
    qualitative `near_water_supply` / `near_water_body` fields on SiteRecord
    are EPA RE-Powering strings covering ~1,905 Superfund sites only.

    `mean_flow_cfs` is the mean of the gage's ANNUAL mean discharges across
    its full published period of record (USGS statTypeCd=mean,
    statReportType=annual, parameterCd=00060). It is a long-run average, NOT
    a low-flow (7Q10) statistic — a withdrawal permit is written against low
    flow, so this field screens candidates and never clears one. Callers
    must not present it as available water.

    An OVERLAY like ports.json, NOT a SiteRecord set, so it stays out of
    refresh.py's Payload pipeline.
    """

    model_config = ConfigDict(extra="forbid")

    source_inventory_retrieved_at: Optional[str] = None
    requested_region: Optional[str] = None
    record_start_year: Optional[int] = None
    record_end_year: Optional[int] = None
    source_retrieved_at: Optional[str] = None
    state_identity_note: Optional[str] = None

    gage_id: str = Field(pattern=r"^\d{8,15}$", description="USGS site number.")
    name: str
    state: Optional[str] = Field(default=None, pattern=r"^[A-Z]{2}$")
    lat: float
    lon: float
    mean_flow_cfs: float = Field(
        gt=0,
        description="Mean of annual mean discharges over the period of "
                    "record, cubic feet per second. Long-run average, not a "
                    "permittable low flow.",
    )
    record_years: int = Field(
        gt=0, description="Count of years of annual means behind mean_flow_cfs."
    )
    drainage_sqmi: Optional[float] = Field(
        default=None, gt=0,
        description="Contributing drainage area (NWIS drain_area_va).",
    )
    source_url: str = Field(pattern=r"^https://")
    verified_at: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


class DocumentedSize(BaseModel):
    """The size of one property as a public document states it.

    Hand-checked rows for docs/data/documented-size.json. `quote` is the
    document's own wording for the number, and `scope` says what land it covers.
    A tax parcel at the site's point is not a document about the site.
    """

    model_config = ConfigDict(extra="forbid")

    id: str
    acres: float = Field(gt=0, lt=100_000)
    scope: str = Field(min_length=10, max_length=300)
    quote: str = Field(min_length=5, max_length=300)
    publisher: str
    source_url: str = Field(pattern=r"^https://")
    source_date: Optional[str] = None
    verified_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class NickelAnchor(BaseModel):
    """One node in the US nickel supply chain — a map-overlay catalog row.

    Curated by scripts/build_nickel_anchors.py against the two research memos
    in research/ (nickel-refining-siting-2026-09.md and
    nickel-supply-chain-geography-2026-09.md). Follows the same
    curated-provenance contract as coal-conversions.json: every row carries a
    resolving `source_url` and a `verified_at`, checked by
    scripts/validate_data.py.

    An OVERLAY, not a SiteRecord set — it stays out of refresh.py's Payload
    pipeline. The `nickel-anchor-proximity` connector distance-joins it onto
    the corpus.

    `coord_precision` is load-bearing and must not be quietly upgraded. A
    `site` row's lat/lon comes from a cited source that located that specific
    facility. A `locality` row's lat/lon is the Census Gazetteer internal
    point for the named place — good to a few miles, which is fine for a
    join measured in tens of miles and dishonest for anything tighter. No
    surface may render a `locality` row as a facility coordinate.
    """

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^NIA-[a-z0-9-]+$")
    name: str
    kind: Literal[
        "feedstock_mine",       # ore or concentrate at the mine/mill
        "feedstock_recycled",   # black mass / tailings reprocessing
        "refinery_planned",     # announced or under construction
        "refinery_historic",    # operated and closed — a reuse precedent
        "demand_battery",       # cell or CAM plant that buys nickel sulfate
        "demand_stainless",     # stainless mill that buys Class 1 nickel
        "reagent_acid",         # bulk sulfuric acid supply
    ]
    state: str = Field(pattern=r"^[A-Z]{2}$")
    lat: float
    lon: float
    coord_precision: Literal["site", "locality"]
    locality: Optional[str] = Field(
        default=None,
        description="Census Gazetteer place used for a `locality` coordinate, "
                    "e.g. 'Lawton city'. Absent on `site` rows.",
    )
    proximity_eligible: Optional[bool] = Field(default=None, description="False retains catalog history but excludes the anchor from all proximity matches.")
    nickel_demand_eligible: Optional[bool] = Field(default=None, description="False excludes a retained non-nickel chemistry location from demand matching.")
    status: Optional[str] = None
    note: str = Field(description="Why this row matters to a refinery siting.")
    source_url: str = Field(pattern=r"^https://")
    verified_at: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


# ── Per-site research dossiers (daily research routine, 2026-09-25) ─────────
#
# `docs/data/site-research.json` holds dated, cited research about individual
# corpus sites: a plain-English summary, recent developments (news, permits,
# filings, documents), and checks of shipped fields against sources. It is
# keyed by SiteRecord `id` and joined in the browser by id only, so it never
# attaches new fields to SiteRecord. `scripts/site_research.py` is the only
# writer; it validates against these classes before merging.

ISO_DAY = r"^\d{4}-\d{2}-\d{2}$"
ISO_DAY_OR_MONTH = r"^\d{4}-\d{2}(-\d{2})?$"


class ResearchSource(BaseModel):
    """One citation actually opened during research. Never a guessed URL."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=3, max_length=240)
    url: str = Field(pattern=r"^https://")
    publisher: str = Field(min_length=2, max_length=120)
    published: Optional[str] = Field(default=None, pattern=ISO_DAY_OR_MONTH,
                                     description="Date the source itself carries, when it has one.")
    accessed: str = Field(pattern=ISO_DAY)


class ResearchItem(BaseModel):
    """One dated development about a site or its immediate area."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal["news", "permit", "authorization", "filing", "document",
                  "hearing", "funding", "transaction", "litigation", "enforcement"]
    date: str = Field(pattern=ISO_DAY_OR_MONTH, description="When the event happened, not when we found it.")
    title: str = Field(min_length=5, max_length=160, description="Our own headline, not the source's.")
    summary: str = Field(min_length=10, max_length=500, description="One or two sentences in our words.")
    authority: Optional[str] = Field(default=None, max_length=120,
                                     description="Issuing agency, court, utility or county body.")
    reference: Optional[str] = Field(default=None, max_length=80, description="Permit number, docket or case id.")
    status: Optional[str] = Field(default=None, max_length=60, description="e.g. issued, pending, draft for comment.")
    sources: list[ResearchSource] = Field(min_length=1)


class ValidationNote(BaseModel):
    """One shipped field checked against a source during research."""

    model_config = ConfigDict(extra="forbid")

    field: str = Field(min_length=2, max_length=60)
    shipped_value: Optional[str] = Field(default=None, max_length=120)
    finding: Literal["confirmed", "differs", "unverifiable"]
    note: str = Field(min_length=5, max_length=400)
    source_url: Optional[str] = Field(default=None, pattern=r"^https://")


class ResearchHistoryEntry(BaseModel):
    """A superseded summary, kept so research is append-only."""

    model_config = ConfigDict(extra="forbid")

    researched_at: str = Field(pattern=ISO_DAY)
    summary: str
    # Citations that supported this summary, so archived text stays traceable.
    # Optional only because entries archived before 2026-09-25 lacked them.
    summary_sources: list[ResearchSource] = Field(default_factory=list)


class SiteResearch(BaseModel):
    """The current research dossier for one corpus site."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=3, description="Id of any shipped site: scripts/shipped_sites.py lists the kinds.")
    name: str = Field(min_length=2, description="Site name as shipped, for human review of the file.")
    researched_at: str = Field(pattern=ISO_DAY)
    search_window_start: str = Field(pattern=ISO_DAY, description="Earliest date covered by the news/permit search.")
    researcher: str = Field(default="scheduled research routine", max_length=80)
    summary: str = Field(min_length=40, max_length=1200,
                         description="Two to four plain sentences built only from cited facts.")
    summary_sources: list[ResearchSource] = Field(min_length=1)
    items: list[ResearchItem] = Field(default_factory=list, description="Newest first.")
    no_new_developments: bool = Field(default=False,
                                      description="True when the search window was searched and nothing new was found.")
    validation: list[ValidationNote] = Field(default_factory=list)
    open_questions: list[str] = Field(default_factory=list)
    next_review: str = Field(pattern=ISO_DAY)
    history: list[ResearchHistoryEntry] = Field(default_factory=list)


class SiteResearchPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal[1] = 1
    generated_at: str
    source: str
    count: int = Field(ge=0)
    sites: list[SiteResearch]


# ---------------------------------------------------------------------------
# Local records: county, city and state land records for tab sites
# ---------------------------------------------------------------------------

LOCAL_FACT_KINDS = ("transfer", "deed", "lien", "tax_delinquency", "foreclosure", "permit", "code_enforcement",
                    "zoning", "brownfield_grant", "redevelopment_plan", "litigation", "other",
                    # Local news and public statements (data/validation/local-news, same checks as the land records).
                    "news", "development_project", "community_benefit", "developer", "incentive")
LOCAL_PORTAL_KINDS = ("assessor", "gis", "recorder", "treasurer", "permits", "code", "zoning", "planning", "state_sales")
LOCAL_ACCESS = ("free_search", "free_map", "paid", "in_person", "unknown")


class LocalPortal(BaseModel):
    """A county, city or state office whose records bear on the site, and how to reach them."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal[LOCAL_PORTAL_KINDS]
    name: str = Field(min_length=3, max_length=160)
    url: str = Field(pattern=r"^https://")
    access: Literal[LOCAL_ACCESS]
    note: Optional[str] = Field(default=None, max_length=240)


class LocalFact(BaseModel):
    """One dated statement from a local record. The quote is what the page says, word for word."""

    model_config = ConfigDict(extra="forbid")

    kind: Literal[LOCAL_FACT_KINDS]
    date: Optional[str] = Field(default=None, pattern=ISO_DAY_OR_MONTH)
    summary: str = Field(min_length=10, max_length=600, description="One to three sentences in our words.")
    authority: Optional[str] = Field(default=None, max_length=120)
    reference: Optional[str] = Field(default=None, max_length=200, description="Deed book/page, permit or case number, or an article title.")
    source_url: str = Field(pattern=r"^https://")
    quote: str = Field(min_length=8, max_length=500, description="Verbatim text from the source that states the fact.")
    # Set by scripts/local_records.py adjudicate, never by a researcher.
    status: Optional[Literal["accepted", "accepted_code_only", "accepted_model_only", "rejected", "disputed"]] = None
    code_check: Optional[Literal["quote_found", "quote_missing", "unfetchable", "non_text", "dead"]] = None
    verifier: Optional[Literal["supported", "unsupported", "contradicted", "unverifiable"]] = None
    adjudicated_by: Optional[Literal["code", "opus"]] = None


class ParcelCheck(BaseModel):
    """Live re-query of the state parcel layer, set by script (no model involved)."""

    model_config = ConfigDict(extra="forbid")

    status: Literal["confirmed", "differs", "atlas_is_category", "owner_not_comparable", "no_layer", "no_match", "error"]
    atlas_owner: Optional[str] = None
    atlas_parcel_id: Optional[str] = None
    live_owner: Optional[str] = None
    live_parcel_id: Optional[str] = None
    source: Optional[str] = Field(default=None, max_length=200)
    checked_at: str = Field(pattern=ISO_DAY)


class LocalRecordSet(BaseModel):
    """Everything found in local and state land records for one corpus site."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=3)
    name: str = Field(min_length=2)
    county: Optional[str] = None
    state: Optional[str] = None
    researched_at: str = Field(pattern=ISO_DAY)
    researchers: list[str] = Field(min_length=1, description="Every model that produced or checked part of this entry.")
    parcel: Optional[ParcelCheck] = None
    portals: list[LocalPortal] = Field(default_factory=list)
    facts: list[LocalFact] = Field(default_factory=list)
    gaps: list[str] = Field(default_factory=list, description="What was searched for and not found, or is not online.")


class LocalRecordsPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal[1] = 1
    generated_at: str
    source: str
    count: int = Field(ge=0)
    sites: list[LocalRecordSet]


# ── Manufacturing catalog (scripts/build_manufacturing_catalog.py, 2026-11-02) ─
#
# Named US plants and cited site requirements for four manufacturing uses:
# robot / physical-AI assembly, gas turbines, power transformers and critical
# mineral processing. Researched by Haiku agents, re-read by Sonnet agents,
# quote re-fetched by code. An overlay, not a SiteRecord set: the browser and
# scripts/screen.js compute each site's distance to the nearest plant of a
# sector from current coordinates (`cargo`, `plant` layers in build/layers.mjs), so no
# per-site join file exists to go stale.

MFG_SECTORS = ("robotics", "turbine", "transformer", "minerals")
MfgSector = Literal["robotics", "turbine", "transformer", "minerals"]


class FederalAward(BaseModel):
    model_config = ConfigDict(extra="forbid")

    program: str = Field(min_length=3, max_length=200)
    agency: str = Field(min_length=2, max_length=40)
    amount_usd: Optional[float] = Field(default=None, ge=0)


class SitingPlace(BaseModel):
    """A county or independent city a finding applies to."""
    model_config = ConfigDict(extra="forbid")

    fips: str = Field(pattern=r"^\d{5}$")
    name: str = Field(min_length=3, max_length=80)


class SitingFinding(BaseModel):
    """One sourced fact that bears on what can or should be built in a place (docs/data/siting-findings.json)."""
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^[A-Z]{2}-[a-z0-9-]+$")
    state: str = Field(pattern=r"^[A-Z]{2}$")
    theme: Literal["data-centers", "grid", "zoning", "housing", "shipbuilding", "offshore-wind", "nuclear", "coalfield",
                   "manufacturing", "solar-storage", "port-logistics", "flood-parks", "funding"]
    title: str = Field(min_length=5, max_length=160)
    finding: str = Field(min_length=20, max_length=700, description="Our words, only what the source says.")
    places: list[SitingPlace] = Field(default_factory=list, description="Empty means the whole state.")
    uses: list[str] = Field(default_factory=list, description="Use keys from docs/engine/uses.mjs.")
    effect: Literal["bars", "limits", "supports", "context"]
    criterion: Optional[str] = Field(default=None, max_length=400, description="What it says about siting.")
    until: Optional[str] = Field(default=None, pattern=ISO_DAY, description="A temporary rule stops acting after this day.")
    source_url: str = Field(pattern=r"^https://")
    source_title: str = Field(min_length=3, max_length=240)
    publisher: str = Field(min_length=2, max_length=120)
    published: Optional[str] = Field(default=None, pattern=ISO_DAY_OR_MONTH)
    quote: str = Field(min_length=20, max_length=500, description="Verbatim from the source.")
    verified_at: str = Field(pattern=ISO_DAY)
    check: Literal["accepted", "accepted_model_only"]


class StateProgramSite(BaseModel):
    """A cleanup site on a state program's list or EPA's current brownfield list (docs/data/state-program-sites.json)."""
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=4)
    state: str = Field(pattern=r"^[A-Z]{2}$")
    list: Literal["state", "epa"]
    program: str
    name: str = Field(min_length=1)
    status: Optional[str] = None
    detail: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    zip: Optional[str] = None
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lon: Optional[float] = Field(default=None, ge=-180, le=180)
    atlas_id: Optional[str] = Field(default=None, description="The atlas site this is, when the atlas holds it.")
    same_as: Optional[str] = Field(default=None, description="The missing EPA row this state row repeats.")
    source_url: str = Field(pattern=r"^https://")
    verified_at: str = Field(pattern=ISO_DAY)


class SitingFindingsPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal[1] = 1
    generated_at: str
    source: str
    count: int = Field(ge=0)
    findings: list[SitingFinding]


class StateDatacenterIncentive(BaseModel):
    """One state's tax program for data centers (docs/data/state-datacenter-policy.json)."""
    model_config = ConfigDict(extra="forbid")

    state: str
    program: Optional[str] = None
    min_investment_usd: Optional[int] = None
    min_jobs: Optional[int] = None
    sunset: Optional[int] = None
    status: Literal["active", "expanded", "under_reform", "paused", "restrictive", "partially_repealed", "pending_legislation", "none", "no_state_sales_tax"]
    verified_at: str
    source_url: str


class StateDatacenterRule(BaseModel):
    """One state's limit on data centers (`rules` in docs/data/state-datacenter-policy.json)."""
    model_config = ConfigDict(extra="forbid")

    state: str = Field(pattern=r"^[A-Z]{2}$")
    climate: Literal["cautionary", "restrictive"]
    note: str = Field(min_length=1)
    verified_at: str = Field(pattern=ISO_DAY)
    source_url: str = Field(pattern=r"^https://")


class ManufacturingFacility(BaseModel):
    """One named US plant. Coordinates are a Census place point, never a facility point."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^MFG-[a-z0-9-]+$")
    sector: MfgSector
    name: str = Field(min_length=3, max_length=160)
    company: Optional[str] = Field(default=None, max_length=120)
    product: Optional[str] = Field(default=None, max_length=200)
    status: Literal["operating", "under_construction", "announced", "expansion", "cancelled", "paused"]
    city: str
    state: str = Field(pattern=r"^[A-Z]{2}$")
    lat: float
    lon: float
    coord_precision: Literal["locality"] = "locality"
    locality: str = Field(description="Census Gazetteer place whose internal point is used.")
    investment_usd: Optional[float] = Field(default=None, ge=0)
    jobs: Optional[int] = Field(default=None, ge=0)
    acres: Optional[float] = Field(default=None, gt=0)
    announced: Optional[str] = Field(default=None, pattern=ISO_DAY_OR_MONTH)
    federal_award: Optional[FederalAward] = None
    award_source_url: Optional[str] = Field(default=None, pattern=r"^https://",
                                            description="Page for the award when it differs from source_url (merged rows).")
    award_quote: Optional[str] = Field(default=None, max_length=400)
    brownfield: Optional[bool] = None
    former_use: Optional[str] = Field(default=None, max_length=200)
    source_url: str = Field(pattern=r"^https://")
    source_title: Optional[str] = Field(default=None, max_length=240)
    published: Optional[str] = Field(default=None, pattern=ISO_DAY_OR_MONTH)
    quote: str = Field(min_length=12, max_length=400)
    check: Literal["accepted", "accepted_code_only", "accepted_model_only"]
    verified_at: str = Field(pattern=ISO_DAY)


class ManufacturingRequirement(BaseModel):
    """A cited statement of what a plant of this sector needs from a site."""

    model_config = ConfigDict(extra="forbid")

    sector: MfgSector
    factor: Literal["land", "building", "power", "rail", "road", "port", "water", "gas",
                    "workforce", "flood", "heavy_haul", "reagents", "permitting", "community", "reuse", "other"]
    claim: str = Field(min_length=8, max_length=300)
    value: Optional[str] = Field(default=None, max_length=120)
    source_url: str = Field(pattern=r"^https://")
    source_title: Optional[str] = Field(default=None, max_length=240)
    published: Optional[str] = Field(default=None, pattern=ISO_DAY_OR_MONTH)
    quote: str = Field(min_length=12, max_length=400)
    check: Literal["accepted", "accepted_code_only", "accepted_model_only"]
    verified_at: str = Field(pattern=ISO_DAY)


class ManufacturingCatalog(BaseModel):
    model_config = ConfigDict(extra="forbid")

    generated_at: str
    source: str
    count: int = Field(ge=0)
    sites: list[ManufacturingFacility]
    requirements: list[ManufacturingRequirement]
    held_back: int = Field(ge=0, description="Rows the second reader or the quote check did not accept.")
