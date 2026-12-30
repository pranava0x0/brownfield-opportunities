#!/usr/bin/env python3
"""Build docs/data/nuclear-civilian-sites.json — civilian nuclear site overlay.

Curated from:
  - INL/MIS-24-80216 Rev 0 (Aug 2024): "Opportunities for AP1000 Deployment at
    Existing and Planned Nuclear Sites" — all 65 sites from Table 1, saved as
    docs/data/references/INL-AP1000-Opportunities-Sort128167.pdf
  - Idaho Advanced Nuclear Strategic Framework (Sep 2025), saved as
    docs/data/references/Idaho-Advanced-Nuclear-Strategic-Framework.pdf
  - Post-study additions: Project Matador (Fermi America COLA Jun 2025),
    Kewaunee (WEC/EnergySolutions NOI Jan 2026)
  - NRC COL database and utility IRP filings

INL Table 1 categories:
  blue        — Restart or non-AP1000 deployment already underway (8 sites)
  dark_green  — AP1000 COL issued or can be reinstated (4 sites = "most promising")
  light_green — Could host AP1000 with additional NRC licensing work (14 sites)
  yellow      — Potential but longer timeline / siting concerns (29 sites)
  red         — Not currently suitable (10 sites, all state-policy)

The 18 "promising for near-term AP1000 deployment" = dark_green (4) + light_green (14).

Run:  python3 scripts/build_nuclear_civilian_sites.py
"""
import json
import math
import argparse
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

DATA = Path(__file__).resolve().parent.parent / "docs" / "data"
OUT_PATH = DATA / "nuclear-civilian-sites.json"

INL_REPORT_URL = "https://inldigitallibrary.inl.gov/content/uploads/50/2026/04/Sort_128167.pdf"
NRC_COL_BASE = "https://www.nrc.gov/reactors/new-reactors/large-lwr/col"

# ---------------------------------------------------------------------------
# Curated site list — all 65 INL Table 1 sites + 2 post-study additions
# Fields: id, name, state, county, city, lat, lon, status, inl_category,
#         reactor_type, units_planned, mwe_per_unit, col_status,
#         owner_operator, market, iso_rto, water_concern, land_concern,
#         state_policy, notes, nrc_url
# lat/lon for the 26 blue+dark_green+light_green sites (the actionable ones).
# yellow/red sites have null lat/lon — they need no proximity analysis.
# ---------------------------------------------------------------------------

SITES = [
    # -----------------------------------------------------------------------
    # BLUE — Restart or non-AP1000 deployment already underway (8 sites)
    # -----------------------------------------------------------------------
    {
        "id": "palisades-mi",
        "name": "Palisades",
        "state": "MI", "county": "Van Buren", "city": "Covert",
        "lat": 42.3230, "lon": -86.3146,  # EIA-860M, August 2026, read 2026-12-30
        "status": "restarting",
        "inl_category": "blue",
        "reactor_type": "PWR",  # original design, restart of existing
        "units_planned": 1,
        "mwe_per_unit": 811,
        "col_status": "not_applicable",
        "owner_operator": "Holtec International",
        "market": "Regulated / PJM",
        "iso_rto": "MISO",
        "notes": "Restart of existing reactor (~800 MW), not an AP1000 deployment. Fuel loading into the 204-assembly core began 2026-08-30; one fuel assembly tilted after being set down and the grapple released, pausing fuel loading. NRC says the incident did not trigger safety-reporting requirements, with no radiological release and no injuries. Holtec plans to submit a license amendment for the retrieval process; no firm restart date as of 2026-09-25 (previously 'this year or early 2027').",
        "nrc_url": "https://www.thenationalnews.com/future/technology/2026/09/21/palisades-nuclear-incident-restart-nrc/",
    },
    {
        "id": "three-mile-island-pa",
        "name": "Three Mile Island Unit 1",
        "state": "PA", "county": "Dauphin", "city": "Middletown",
        "lat": 40.1532, "lon": -76.7272,
        "status": "restarting",
        "inl_category": "blue",
        "reactor_type": "PWR",
        "units_planned": 1,
        "mwe_per_unit": 837,
        "col_status": "not_applicable",
        "owner_operator": "Constellation Energy",
        "market": "PJM",
        "iso_rto": "PJM",
        "notes": "Crane Clean Energy Center restart, Microsoft PPA. NRC draft EA/FONSI Jun 8 2026; NRC and DOE issued the final EA and Finding of No Significant Impact 2026-09-22, on schedule; 760 MW of Eddystone capacity-interconnection rights transferred Jun 2026. Operating-license decision still estimated around May 2027, with power potentially later that year.",
        "nrc_url": "https://www.federalregister.gov/documents/2026/09/25/2026-19603/constellation-energy-generation-llc-christopher-m-crane-clean-energy-center-environmental-assessment",
    },
    {
        "id": "duane-arnold-ia",
        "name": "Duane Arnold",
        "state": "IA", "county": "Linn", "city": "Palo",
        "lat": 42.1136, "lon": -91.7812,
        "status": "possible_restart",
        "inl_category": "blue",
        "reactor_type": "BWR",
        "units_planned": 1,
        "mwe_per_unit": 601,
        "col_status": "not_applicable",
        "owner_operator": "NextEra Energy",
        "market": "Regulated / PJM",
        "iso_rto": "MISO",
        "notes": "Feasibility study for possible restart underway. Cooling tower repairs needed.",
        "nrc_url": None,
    },
    {
        "id": "kemmerer-wy",
        "name": "Kemmerer (Natrium)",
        "state": "WY", "county": "Lincoln", "city": "Kemmerer",
        "lat": 41.8006, "lon": -110.5379,
        "status": "under_construction",
        "inl_category": "blue",
        "reactor_type": "Natrium (sodium fast)",
        "units_planned": 1,
        "mwe_per_unit": 345,
        "col_status": "construction_permit_issued",
        "owner_operator": "PacifiCorp / TerraPower",
        "market": "Regulated",
        "iso_rto": "non-RTO/WECC",
        "notes": "TerraPower's Natrium advanced reactor. NRC approved the Kemmerer Unit 1 construction permit (reported 2026-03-05).",
        "reference_url": "https://world-nuclear-news.org/articles/nrc-issues-construction-permit-for-first-natrium-plant",
        "nrc_url": "https://www.nrc.gov/facilities-safety/new-reactors/advanced-reactors/who-were-working-with/past-licensing-activities/kemmerer-power-station-unit-1",
    },
    {
        "id": "seadrift-tx",
        "name": "Seadrift (X-energy)",
        "state": "TX", "county": "Calhoun", "city": "Seadrift",
        "lat": 28.4369, "lon": -96.7292,
        "status": "pre_application",
        "inl_category": "blue",
        "reactor_type": "Xe-100 (HTGR SMR)",
        "units_planned": 4,
        "mwe_per_unit": 80,
        "col_status": "nrc_pre_application",
        "owner_operator": "Dow Chemical / X-energy",
        "market": "ERCOT",
        "iso_rto": "ERCOT",
        "notes": "DOE ARDP project. Behind-the-meter for Dow chemical manufacturing. NRC pre-application activities.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/advanced/who-were-working-with/applicant-projects/long-mott",
    },
    {
        "id": "clinch-river-tn",
        "name": "Clinch River",
        "state": "TN", "county": "Roane", "city": "Oak Ridge",
        "lat": 35.9206, "lon": -84.4986,
        "status": "construction_permit_issued",
        "inl_category": "blue",
        "reactor_type": "SMR (BWRX-300 / TVA)",
        "units_planned": 2,
        "mwe_per_unit": 300,
        "col_status": "construction_permit_issued",
        "owner_operator": "TVA / GE-Hitachi",
        "market": "Regulated",
        "iso_rto": "non-RTO/TVA",
        "notes": "NRC early site permit, then a construction permit for TVA's BWRX-300 (reported 2026-09-30), the first US construction permit for this SMR design.",
        "nrc_url": "https://www.nrc.gov/public-involve/public-meetings/pmns/20260617",
        "reference_url": "https://world-nuclear-news.org/articles/first-construction-permit-issued-for-bwrx300-smr-in-us",
    },
    {
        # Added 2026-07-26 (post-study): Duke's first new nuclear siting move
        # since Lee — a technology-neutral ESP at the Belews Creek coal plant.
        "id": "belews-creek-nc",
        "name": "Belews Creek (Duke ESP)",
        "state": "NC", "county": "Stokes", "city": "Belews Creek",
        "lat": 36.2810, "lon": -80.0592,
        "status": "esp_under_review",
        "inl_category": "post_study",
        "reactor_type": "SMR (technology-neutral ESP)",
        "units_planned": 1,
        "mwe_per_unit": 600,
        "col_status": "esp_under_review",
        "owner_operator": "Duke Energy Carolinas",
        "market": "Regulated",
        "iso_rto": "non-RTO/SERC",
        "notes": "ESP filed Dec 30 2025 at the Belews Creek coal-plant site (accepted by NRC Feb 8 2026); NRC held its mandatory hearing 2026-09-17 in Danbury, NC; final SER + EIS still targeted May 2027. If confirmed best-value: first SMR online 2036, 600 MW plant by 2037. Coal-to-nuclear pattern on an operating coal site.",
        "nrc_url": "https://www.nrc.gov/about-nrc/news-releases/2026/nrc-advisory-nrc-hold-mandatory-hearing-belews-creek-early-site-permit",
    },
    {
        "id": "inl-cfpp-id",
        "name": "INL / Former CFPP Site",
        "state": "ID", "county": "Butte", "city": "Arco",
        "lat": 43.5220, "lon": -112.9560,
        "status": "site_characterization",
        "inl_category": "blue",
        "reactor_type": "NuScale SMR (VOYGR)",
        "units_planned": 6,
        "mwe_per_unit": 77,
        "col_status": "nrc_design_certified",
        "owner_operator": "Idaho Power Company / NuScale",
        "market": "Regulated",
        "iso_rto": "non-RTO/WECC",
        "notes": "Carbon Free Power Project (CFPP) — Idaho Power withdrew in 2023; site characterization work done. NuScale design certified. Idaho Advanced Nuclear Task Force (EO 2025-06) supports new deployment.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/smr/nuscale.html",
    },
    {
        "id": "columbia-wa",
        "name": "Columbia Generating Station",
        "state": "WA", "county": "Benton", "city": "Richland",
        "lat": 46.4716, "lon": -119.3238,
        "status": "operating_expansion",
        "inl_category": "blue",
        "reactor_type": "Xe-100 (2nd project, in addition to existing BWR)",
        "units_planned": 4,
        "mwe_per_unit": 80,
        "col_status": "not_started",
        "owner_operator": "Energy Northwest / X-energy",
        "market": "Regulated",
        "iso_rto": "non-RTO/WECC",
        "notes": "Existing BWR operating. X-energy 2nd project co-located. AP1000 is also feasible.",
        "nrc_url": None,
    },

    # -----------------------------------------------------------------------
    # DARK GREEN — AP1000 COL issued or can be reinstated (4 sites)
    # These are the 4 "most promising for near-term AP1000 deployment"
    # -----------------------------------------------------------------------
    {
        "id": "vc-summer-sc",
        "name": "V.C. Summer Units 2 & 3",
        "state": "SC", "county": "Fairfield", "city": "Jenkinsville",
        "lat": 34.2983, "lon": -81.3153,  # HIFLD Power Plants in the US, read 2026-12-27
        "status": "partial_construction",
        "inl_category": "dark_green",
        "reactor_type": "AP1000",
        "units_planned": 2,
        "mwe_per_unit": 1117,
        "col_status": "issued_then_terminated",
        "owner_operator": "Dominion Energy / Santee Cooper",
        "developer": "Brookfield Asset Management / The Nuclear Company",
        "market": "Regulated",
        "iso_rto": "non-RTO/SERC",
        "water_source": "Broad River",
        "construction_pct_complete": 40,
        "fid_expected": "2028 (disclosed by 2028-03-31)",
        "notes": "Fastest AP1000 deployment path given prior licensing and ~40% construction. COL issued then terminated. Brookfield MOU Dec 2025 ($2.7B); The Nuclear Company joined the JV May 2026. Milestones: DOE loan application by end-2026, operator selection by Feb 2027, FID disclosed by 2028-03-31 (SC Daily Gazette, Jul 2026).",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/large-lwr/col/summer.html",
        "reference_url": "https://www.world-nuclear-news.org/articles/brookfield-and-the-nuclear-company-target-vcsummer",
    },
    {
        "id": "turkey-point-fl",
        "name": "Turkey Point Units 6 & 7",
        "state": "FL", "county": "Miami-Dade", "city": "Homestead",
        "lat": 25.4336, "lon": -80.3327,
        "status": "col_issued",
        "inl_category": "dark_green",
        "reactor_type": "AP1000",
        "units_planned": 2,
        "mwe_per_unit": 1117,
        "col_status": "issued",
        "owner_operator": "Florida Power and Light (NextEra Energy)",
        "market": "Regulated",
        "iso_rto": "non-RTO/SERC",
        "water_source": "Biscayne Bay / cooling canals",
        "land_concern": "may_be_limited",
        "notes": "Two-unit AP1000 COL issued 2019. Land and water availability may require analysis given South Florida setting.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/large-lwr/col/turkey-point.html",
    },
    {
        "id": "william-states-lee-sc",
        "name": "William States Lee III",
        "state": "SC", "county": "Cherokee", "city": "Blacksburg",
        "lat": 35.1686, "lon": -81.4145,
        "status": "col_issued",
        "inl_category": "dark_green",
        "reactor_type": "AP1000",
        "units_planned": 2,
        "mwe_per_unit": 1117,
        "col_status": "issued",
        "owner_operator": "Duke Energy",
        "market": "Regulated",
        "iso_rto": "non-RTO/SERC",
        "water_source": "Broad River",
        "target_inservice_year": 2037,
        "notes": "New greenfield site. COL issued 2016. Duke's 2025 resource plan identifies this as best suited for new large LWR, targeting 2037 in-service.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/large-lwr/col/lee",
    },
    {
        "id": "levy-fl",
        "name": "Levy (Crystal River)",
        "state": "FL", "county": "Levy", "city": "Inglis",
        "lat": 29.0397, "lon": -82.6928,
        "status": "col_terminated",
        "inl_category": "dark_green",
        "reactor_type": "AP1000",
        "units_planned": 2,
        "mwe_per_unit": 1117,
        "col_status": "issued_then_terminated",
        "owner_operator": "Duke Energy",
        "market": "Regulated",
        "iso_rto": "non-RTO/SERC",
        "water_source": "Gulf of Mexico / Crystal River",
        "notes": "New greenfield site. COL issued then terminated. COL reinstatement feasible.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/large-lwr/col/levy.html",
    },

    # -----------------------------------------------------------------------
    # LIGHT GREEN — AP1000 feasible with additional NRC work (14 sites)
    # These plus the dark_green sites = the 18 "promising for near-term" AP1000
    # -----------------------------------------------------------------------
    {
        "id": "bellefonte-al",
        "name": "Bellefonte",
        "state": "AL", "county": "Jackson", "city": "Hollywood",
        "lat": 34.7077, "lon": -85.9385,
        "status": "partial_construction",
        "inl_category": "light_green",
        "reactor_type": "AP1000 (original: B&W PWR)",
        "units_planned": 2,
        "mwe_per_unit": 1260,
        "col_status": "withdrawn",
        "owner_operator": "Tennessee Valley Authority (TVA)",
        "market": "Regulated",
        "iso_rto": "non-RTO/TVA",
        "water_source": "Guntersville Lake (Tennessee River)",
        "site_acreage": 1600,
        "construction_pct_complete": 88,  # Unit 1 nearly complete
        "notes": "TVA abandoned AP1000 plan (2021). Units 1&2 are partially-built B&W PWRs (Unit 1 ~88% complete). 1,600-acre site on Tennessee River. COL application withdrawn. AP1000 COL reinstatement or new application feasible.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/large-lwr/col/bellefonte.html",
    },
    {
        "id": "fermi-mi",
        "name": "Fermi Energy Center",
        "state": "MI", "county": "Monroe", "city": "Newport",
        "lat": 41.9617, "lon": -83.2614,
        "status": "col_issued",
        "inl_category": "light_green",
        "reactor_type": "AP1000 (original COL: ESBWR)",
        "units_planned": 1,
        "mwe_per_unit": 1117,
        "col_status": "issued",  # for ESBWR, but AP1000 change feasible
        "owner_operator": "DTE Electric",
        "market": "Regulated / MISO",
        "iso_rto": "MISO",
        "water_source": "Lake Erie",
        "notes": "Existing BWR operating at site. Single-unit ESBWR COL issued. Changing to AP1000 would require COL amendment. DTE exploring options.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/large-lwr/col/fermi.html",
    },
    {
        "id": "harris-nc",
        "name": "Shearon Harris",
        "state": "NC", "county": "Wake", "city": "New Hill",
        "lat": 35.6334, "lon": -78.9556,  # HIFLD Power Plants in the US, read 2026-12-27
        "status": "col_suspended",
        "inl_category": "light_green",
        "reactor_type": "AP1000",
        "units_planned": 2,
        "mwe_per_unit": 1117,
        "col_status": "suspended",
        "owner_operator": "Duke Energy",
        "market": "Regulated",
        "iso_rto": "non-RTO/SERC",
        "water_source": "Harris Lake",
        "notes": "Existing PWR operating. Two-unit AP1000 COL application suspended. Duke's 2025 plan includes this site for potential large LWR. COL revision needed.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/large-lwr/col/harris.html",
    },
    {
        "id": "south-texas-tx",
        "name": "South Texas Project",
        "state": "TX", "county": "Matagorda", "city": "Bay City",
        "lat": 28.7969, "lon": -96.0447,
        "status": "col_issued",
        "inl_category": "light_green",
        "reactor_type": "AP1000 (original COL: ABWR)",
        "units_planned": 2,
        "mwe_per_unit": 1117,
        "col_status": "issued",  # for ABWR
        "owner_operator": "STP Nuclear Operating Co. / Constellation",
        "market": "ERCOT",
        "iso_rto": "ERCOT",
        "water_source": "Colorado River (reservoir)",
        "notes": "Two existing PWRs operating. Two-unit ABWR COL issued. Changing to AP1000 feasible. ERCOT market.",
        "nrc_url": "https://www.nrc.gov/facilities-safety/new-reactors/large-light-water-reactors/combined-license-applications-for-new-reactors/south-texas-project-units-3-4",
    },
    {
        "id": "north-anna-va",
        "name": "North Anna",
        "state": "VA", "county": "Louisa", "city": "Mineral",
        "lat": 38.0600, "lon": -77.7897,  # HIFLD Power Plants in the US, read 2026-12-27
        "status": "col_issued",
        "inl_category": "light_green",
        "reactor_type": "AP1000 (original COL: ESBWR)",
        "units_planned": 1,
        "mwe_per_unit": 1117,
        "col_status": "issued",  # for ESBWR
        "owner_operator": "Dominion Energy",
        "market": "Regulated / PJM",
        "iso_rto": "PJM",
        "water_source": "Lake Anna",
        "notes": "Two existing PWRs operating. Single-unit ESBWR COL issued. Dominion exploring advanced nuclear (Amazon SMR partnership 2024). AP1000 change feasible.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/large-lwr/col/north-anna.html",
    },
    {
        "id": "comanche-peak-tx",
        "name": "Comanche Peak",
        "state": "TX", "county": "Somervell", "city": "Glen Rose",
        "lat": 32.2978, "lon": -97.7834,
        "status": "col_suspended",
        "inl_category": "light_green",
        "reactor_type": "AP1000 (original COL: APWR)",
        "units_planned": 2,
        "mwe_per_unit": 1117,
        "col_status": "suspended",
        "owner_operator": "Luminant (Vistra Energy)",
        "market": "ERCOT",
        "iso_rto": "ERCOT",
        "water_source": "Squaw Creek Reservoir / Paluxy River",
        "notes": "Two existing PWRs operating. Two-unit APWR COL application suspended. ERCOT market, high demand growth. AP1000 change feasible.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/large-lwr/col/comanche-peak.html",
    },
    {
        "id": "river-bend-la",
        "name": "River Bend",
        "state": "LA", "county": "West Feliciana", "city": "St. Francisville",
        "lat": 30.7542, "lon": -91.3310,
        "status": "col_withdrawn",
        "inl_category": "light_green",
        "reactor_type": "AP1000 (original: ESBWR)",
        "units_planned": 1,
        "mwe_per_unit": 1117,
        "col_status": "withdrawn",
        "owner_operator": "Entergy",
        "market": "Regulated / MISO",
        "iso_rto": "MISO",
        "water_source": "Mississippi River",
        "notes": "Existing BWR operating. Single-unit ESBWR COL application withdrawn. Resubmission as AP1000 feasible.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/large-lwr/col/river-bend.html",
    },
    {
        "id": "calvert-cliffs-md",
        "name": "Calvert Cliffs",
        "state": "MD", "county": "Calvert", "city": "Lusby",
        "lat": 38.4328, "lon": -76.4432,
        "status": "col_withdrawn",
        "inl_category": "light_green",
        "reactor_type": "AP1000 (original: EPR)",
        "units_planned": 1,
        "mwe_per_unit": 1117,
        "col_status": "withdrawn",
        "owner_operator": "Constellation Energy",
        "market": "PJM",
        "iso_rto": "PJM",
        "water_source": "Chesapeake Bay",
        "notes": "Two existing PWRs operating. Single-unit EPR COL application withdrawn. AP1000 substitution feasible.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/large-lwr/col/calvert-cliffs.html",
    },
    {
        "id": "callaway-mo",
        "name": "Callaway",
        "state": "MO", "county": "Callaway", "city": "Fulton",
        "lat": 38.7669, "lon": -91.7739,
        "status": "col_withdrawn",
        "inl_category": "light_green",
        "reactor_type": "AP1000 (original: EPR)",
        "units_planned": 1,
        "mwe_per_unit": 1117,
        "col_status": "withdrawn",
        "owner_operator": "Ameren Missouri",
        "market": "Regulated / MISO",
        "iso_rto": "MISO",
        "water_source": "Missouri River",
        "notes": "Existing PWR operating. Single-unit EPR COL application withdrawn. AP1000 substitution feasible.",
        "nrc_url": None,
    },
    {
        "id": "grand-gulf-ms",
        "name": "Grand Gulf",
        "state": "MS", "county": "Claiborne", "city": "Port Gibson",
        "lat": 32.0081, "lon": -91.0478,  # EIA-860M, August 2026, read 2026-12-30
        "status": "col_withdrawn",
        "inl_category": "light_green",
        "reactor_type": "AP1000 (original: ESBWR)",
        "units_planned": 1,
        "mwe_per_unit": 1117,
        "col_status": "withdrawn",
        "owner_operator": "Entergy",
        "market": "Regulated / MISO",
        "iso_rto": "MISO",
        "water_source": "Mississippi River",
        "notes": "Existing BWR operating. Single-unit ESBWR COL application withdrawn. Large site on Mississippi River.",
        "nrc_url": None,
    },
    {
        "id": "bell-bend-pa",
        "name": "Bell Bend",
        "state": "PA", "county": "Luzerne", "city": "Berwick",
        "lat": 41.2047, "lon": -76.2289,
        "status": "col_withdrawn",
        "inl_category": "light_green",
        "reactor_type": "AP1000 (original: EPR)",
        "units_planned": 1,
        "mwe_per_unit": 1117,
        "col_status": "withdrawn",
        "owner_operator": "PPL Bell Bend LLC",
        "market": "PJM",
        "iso_rto": "PJM",
        "water_source": "Susquehanna River",
        "notes": "New greenfield site adjacent to Susquehanna nuclear station. Single-unit EPR COL application withdrawn. AP1000 substitution feasible.",
        "nrc_url": "https://www.nrc.gov/reactors/new-reactors/large-lwr/col/bell-bend.html",
    },
    {
        "id": "nine-mile-point-ny",
        "name": "Nine Mile Point",
        "state": "NY", "county": "Oswego", "city": "Scriba",
        "lat": 43.5212, "lon": -76.4099,
        "status": "col_withdrawn",
        "inl_category": "light_green",
        "reactor_type": "AP1000 (original: EPR)",
        "units_planned": 1,
        "mwe_per_unit": 1117,
        "col_status": "withdrawn",
        "owner_operator": "Constellation Energy",
        "market": "NYISO",
        "iso_rto": "NYISO",
        "water_source": "Lake Ontario",
        "notes": "Two existing BWRs operating. Single-unit EPR COL application withdrawn. Previous retirement risk. AP1000 substitution feasible.",
        "nrc_url": None,
    },
    {
        "id": "victoria-county-tx",
        "name": "Victoria County Station",
        "state": "TX", "county": "Victoria", "city": "Victoria",
        "lat": 28.7022, "lon": -97.0083,
        "status": "col_withdrawn",
        "inl_category": "light_green",
        "reactor_type": "AP1000 (original: ESBWR)",
        "units_planned": 2,
        "mwe_per_unit": 1117,
        "col_status": "withdrawn",
        "owner_operator": "Exelon / Constellation",
        "market": "ERCOT",
        "iso_rto": "ERCOT",
        "water_source": "Guadalupe River",
        "notes": "New greenfield site. Two-unit ESBWR COL/ESP application withdrawn. Site viability still possible. ERCOT market, high demand.",
        "nrc_url": None,
    },
    {
        "id": "salem-hope-creek-nj",
        "name": "Salem / Hope Creek",
        "state": "NJ", "county": "Salem", "city": "Salem",
        "lat": 39.4622, "lon": -75.5369,
        "status": "esp_approved",
        "inl_category": "light_green",
        "reactor_type": "AP1000",
        "units_planned": 1,
        "mwe_per_unit": 1117,
        "col_status": "esp_approved",
        "owner_operator": "PSEG / Constellation",
        "market": "PJM",
        "iso_rto": "PJM",
        "water_source": "Delaware River",
        "notes": "Three existing reactors (Salem 1&2 PWR + Hope Creek BWR). ESP approved. New state approval of waste plan required before new reactor build. Previous retirement risk (mitigated).",
        "nrc_url": "https://www.nrc.gov/docs/ML1608/ML16089A299.pdf",
    },

    # -----------------------------------------------------------------------
    # YELLOW — Potential but longer timeline (29 sites, no lat/lon needed)
    # -----------------------------------------------------------------------
    {
        "id": "brunswick-nc", "name": "Brunswick",
        "state": "NC", "county": "Brunswick", "city": "Southport",
        "lat": 33.9565, "lon": -78.0172,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Duke Energy",
        "market": "Regulated", "iso_rto": "non-RTO/SERC",
        "notes": "No identified AP1000 issues but no previous licensing work.",
    },
    {
        "id": "browns-ferry-al", "name": "Browns Ferry",
        "state": "AL", "county": "Limestone", "city": "Athens",
        "lat": 34.7038, "lon": -87.1186,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "TVA",
        "market": "Regulated", "iso_rto": "non-RTO/TVA",
        "water_source": "Wheeler Reservoir (Tennessee River)",
        "notes": "Three BWRs operating. No previous new-build licensing work.",
    },
    {
        "id": "watts-bar-tn", "name": "Watts Bar",
        "state": "TN", "county": "Rhea", "city": "Spring City",
        "lat": 35.6040, "lon": -84.7831,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "TVA",
        "market": "Regulated", "iso_rto": "non-RTO/TVA",
        "water_source": "Watts Bar Reservoir (Tennessee River)",
        "notes": "Two PWRs operating. No previous new-build licensing work.",
    },
    {
        "id": "wolf-creek-ks", "name": "Wolf Creek",
        "state": "KS", "county": "Coffey", "city": "Burlington",
        "lat": 38.2347, "lon": -95.6897,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Wolf Creek Nuclear Operating",
        "market": "Regulated / SPP", "iso_rto": "SPP",
        "notes": "Single PWR operating. No previous new-build licensing work.",
    },
    {
        "id": "waterford-la", "name": "Waterford",
        "state": "LA", "county": "St. Charles", "city": "Taft",
        "lat": 29.9928, "lon": -90.4742,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Entergy",
        "market": "Regulated / MISO", "iso_rto": "MISO",
        "water_source": "Mississippi River",
        "notes": "Single PWR operating. No previous new-build licensing work.",
    },
    {
        "id": "cooper-ne", "name": "Cooper",
        "state": "NE", "county": "Nemaha", "city": "Brownville",
        "lat": 40.3618, "lon": -95.6416,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Nebraska Public Power District",
        "market": "Regulated / SPP", "iso_rto": "SPP",
        "water_source": "Missouri River",
        "notes": "Single BWR operating. No previous new-build licensing work.",
    },
    {
        "id": "surry-va", "name": "Surry",
        "state": "VA", "county": "Surry", "city": "Surry",
        "lat": 37.1656, "lon": -76.6983,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Dominion Energy",
        "market": "Regulated / PJM", "iso_rto": "PJM",
        "water_source": "James River",
        "notes": "Two PWRs operating. No previous new-build licensing work. Dominion exploring small-scale SMR.",
    },
    {
        "id": "point-beach-wi", "name": "Point Beach",
        "state": "WI", "county": "Manitowoc", "city": "Two Rivers",
        "lat": 44.2804, "lon": -87.5373,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "NextEra Energy",
        "market": "MISO", "iso_rto": "MISO",
        "water_source": "Lake Michigan",
        "notes": "Two PWRs operating. No previous new-build licensing work.",
    },
    {
        "id": "susquehanna-pa", "name": "Susquehanna",
        "state": "PA", "county": "Luzerne", "city": "Berwick",
        "lat": 41.0967, "lon": -76.1441,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Talen Energy",
        "market": "PJM", "iso_rto": "PJM",
        "water_source": "Susquehanna River",
        "notes": "Two BWRs operating. No previous new-build licensing work. AWS Direct Air Capture co-location announced 2024.",
    },
    {
        "id": "vogtle-ga", "name": "Vogtle",
        "state": "GA", "county": "Burke", "city": "Waynesboro",
        "lat": 33.1407, "lon": -81.7606,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Southern Company / Georgia Power",
        "market": "Regulated", "iso_rto": "non-RTO/SERC",
        "water_source": "Savannah River",
        "notes": "Four AP1000s operating (Units 1-4). Additional units possible. Georgia PSC concerns about cost overrun protection.",
    },
    {
        "id": "hatch-ga", "name": "Hatch",
        "state": "GA", "county": "Appling", "city": "Baxley",
        "lat": 31.9314, "lon": -82.3410,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Southern Company",
        "market": "Regulated", "iso_rto": "non-RTO/SERC",
        "water_source": "Altamaha River",
        "notes": "Two BWRs operating. No previous new-build licensing work. Same Georgia PSC cost-protection concern as Vogtle.",
    },
    {
        "id": "palo-verde-az", "name": "Palo Verde",
        "state": "AZ", "county": "Maricopa", "city": "Tonopah",
        "lat": 33.3883, "lon": -112.8605,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "APS (Pinnacle West)",
        "market": "Regulated", "iso_rto": "non-RTO/WECC",
        "water_concern": "may_be_limited",
        "notes": "Three PWRs operating. Largest nuclear plant in US. May be water limited (uses treated municipal wastewater — already fully committed). APS exploring SLR.",
    },
    {
        "id": "farley-al", "name": "Farley",
        "state": "AL", "county": "Houston", "city": "Dothan",
        "lat": 31.2289, "lon": -85.1133,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Southern Company",
        "market": "Regulated", "iso_rto": "non-RTO/SERC",
        "water_concern": "may_be_limited",
        "water_source": "Chattahoochee River",
        "notes": "Two PWRs operating. May be water limited.",
    },
    {
        "id": "catawba-sc", "name": "Catawba",
        "state": "SC", "county": "York", "city": "Clover",
        "lat": 35.0518, "lon": -81.0714,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Duke Energy",
        "market": "Regulated", "iso_rto": "non-RTO/SERC",
        "land_concern": "may_be_limited",
        "water_source": "Lake Wylie (Catawba River)",
        "notes": "Two PWRs operating. May be land limited.",
    },
    {
        "id": "oconee-sc", "name": "Oconee",
        "state": "SC", "county": "Oconee", "city": "Seneca",
        "lat": 34.7899, "lon": -82.8972,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Duke Energy",
        "market": "Regulated", "iso_rto": "non-RTO/SERC",
        "land_concern": "may_be_limited",
        "water_source": "Lake Keowee",
        "notes": "Three PWRs operating. May be land limited.",
    },
    {
        "id": "peach-bottom-pa", "name": "Peach Bottom",
        "state": "PA", "county": "York", "city": "Delta",
        "lat": 39.7536, "lon": -76.2683,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Constellation Energy",
        "market": "PJM", "iso_rto": "PJM",
        "land_concern": "may_be_limited",
        "water_source": "Susquehanna River",
        "notes": "Two BWRs operating. May be land limited.",
    },
    {
        "id": "st-lucie-fl", "name": "St. Lucie",
        "state": "FL", "county": "St. Lucie", "city": "Jensen Beach",
        "lat": 27.3481, "lon": -80.2475,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "FPL / NextEra",
        "market": "Regulated", "iso_rto": "non-RTO/SERC",
        "land_concern": "may_be_limited",
        "water_source": "Atlantic Ocean",
        "notes": "Two PWRs operating. May be land limited. NRC recently approved 80-year operation.",
    },
    {
        "id": "cook-mi", "name": "Donald C. Cook",
        "state": "MI", "county": "Berrien", "city": "Bridgman",
        "lat": 41.9758, "lon": -86.5614,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Indiana Michigan Power (AEP)",
        "market": "Regulated / PJM", "iso_rto": "PJM",
        "land_concern": "may_be_limited",
        "water_source": "Lake Michigan",
        "notes": "Two PWRs operating. May be land limited.",
    },
    {
        "id": "ano-ar", "name": "Arkansas Nuclear One (ANO)",
        "state": "AR", "county": "Pope", "city": "Russellville",
        "lat": 35.3110, "lon": -93.2351,  # HIFLD Power Plants in the US, read 2026-12-27
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Entergy",
        "market": "Regulated / MISO", "iso_rto": "MISO",
        "land_concern": "may_be_limited",
        "water_source": "Lake Dardanelle (Arkansas River)",
        "notes": "Two PWRs operating. May be land limited.",
    },
    {
        "id": "sequoyah-tn", "name": "Sequoyah",
        "state": "TN", "county": "Hamilton", "city": "Soddy-Daisy",
        "lat": 35.2242, "lon": -85.0906,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "TVA",
        "market": "Regulated", "iso_rto": "non-RTO/TVA",
        "land_concern": "may_be_limited",
        "water_source": "Chickamauga Lake (Tennessee River)",
        "notes": "Two PWRs operating. May be land limited.",
    },
    {
        "id": "robinson-sc", "name": "Robinson",
        "state": "SC", "county": "Darlington", "city": "Hartsville",
        "lat": 34.4017, "lon": -80.1569,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Duke Energy",
        "market": "Regulated", "iso_rto": "non-RTO/SERC",
        "land_concern": "may_be_limited",
        "water_source": "Lake Robinson",
        "notes": "Single PWR operating. May be land limited.",
    },
    {
        "id": "seabrook-nh", "name": "Seabrook",
        "state": "NH", "county": "Rockingham", "city": "Seabrook",
        "lat": 42.8994, "lon": -70.8523,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "NextEra Energy",
        "market": "ISO-NE", "iso_rto": "ISO-NE",
        "land_concern": "may_be_limited",
        "water_source": "Atlantic Ocean",
        "notes": "Single PWR operating. May be land limited.",
    },
    {
        "id": "mcguire-nc", "name": "McGuire",
        "state": "NC", "county": "Mecklenburg", "city": "Huntersville",
        "lat": 35.4324, "lon": -80.9524,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Duke Energy",
        "market": "Regulated", "iso_rto": "non-RTO/SERC",
        "land_concern": "may_be_limited",
        "water_source": "Lake Norman (Catawba River)",
        "notes": "Two PWRs operating. May be land limited.",
    },
    {
        "id": "fitzpatrick-ny", "name": "FitzPatrick",
        "state": "NY", "county": "Oswego", "city": "Scriba",
        "lat": 43.5193, "lon": -76.4053,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Constellation Energy",
        "market": "NYISO", "iso_rto": "NYISO",
        "water_source": "Lake Ontario",
        "notes": "Single BWR operating. Previous retirement risk (addressed).",
    },
    {
        "id": "perry-oh", "name": "Perry",
        "state": "OH", "county": "Lake", "city": "Perry",
        "lat": 41.8022, "lon": -81.1490,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "FirstEnergy",
        "market": "PJM", "iso_rto": "PJM",
        "water_source": "Lake Erie",
        "notes": "Single BWR operating. Previous retirement risk.",
    },
    {
        "id": "ginna-ny", "name": "R.E. Ginna",
        "state": "NY", "county": "Wayne", "city": "Ontario",
        "lat": 43.2783, "lon": -77.3066,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Constellation Energy",
        "market": "NYISO", "iso_rto": "NYISO",
        "land_concern": "may_be_limited",
        "water_source": "Lake Ontario",
        "notes": "Single PWR operating. May be land limited. Previous retirement risk.",
    },
    {
        "id": "beaver-valley-pa", "name": "Beaver Valley",
        "state": "PA", "county": "Beaver", "city": "Shippingport",
        "lat": 40.6224, "lon": -80.4316,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Energy Harbor (FirstEnergy Solutions)",
        "market": "PJM", "iso_rto": "PJM",
        "land_concern": "may_be_limited",
        "water_source": "Ohio River",
        "notes": "Two PWRs operating. May be land limited. Previous retirement risk.",
    },
    {
        "id": "davis-besse-oh", "name": "Davis-Besse",
        "state": "OH", "county": "Ottawa", "city": "Oak Harbor",
        "lat": 41.5971, "lon": -83.0893,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Energy Harbor (FirstEnergy Solutions)",
        "market": "PJM", "iso_rto": "PJM",
        "land_concern": "may_be_limited",
        "water_source": "Lake Erie",
        "notes": "Single PWR operating. May be land limited. Previous retirement risk.",
    },
    {
        "id": "millstone-ct", "name": "Millstone",
        "state": "CT", "county": "New London", "city": "Waterford",
        "lat": 41.3078, "lon": -72.1668,
        "status": "operating_expansion", "inl_category": "yellow",
        "reactor_type": "AP1000", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started", "owner_operator": "Dominion Energy",
        "market": "ISO-NE", "iso_rto": "ISO-NE",
        "land_concern": "may_be_limited",
        "state_policy": "location_restricted",
        "notes": "Two PWRs operating. CT law limits new build to only the Millstone location. May be land limited. Previous retirement risk (Dominion sold back to CT state).",
    },

    # -----------------------------------------------------------------------
    # RED — Not currently suitable (10 sites, state policy or site limits)
    # -----------------------------------------------------------------------
    {
        "id": "clinton-il", "name": "Clinton",
        "state": "IL", "county": "DeWitt", "city": "Clinton",
        "lat": 40.1719, "lon": -88.8339,  # EIA-860M, August 2026, read 2026-12-30
        "status": "operating_expansion", "inl_category": "red",
        "reactor_type": "SMR only (IL policy)", "units_planned": None, "mwe_per_unit": None,
        "col_status": "esp_approved",
        "owner_operator": "Constellation Energy",
        "market": "PJM", "iso_rto": "PJM",
        "state_policy": "smr_only",
        "notes": "ESP approved. Illinois policy limits new large reactor builds to SMR-only. Could host AP1000 with policy change.",
    },
    {
        "id": "lasalle-il", "name": "LaSalle",
        "state": "IL", "county": "LaSalle", "city": "Seneca",
        "lat": 41.2455, "lon": -88.6691,  # HIFLD Power Plants in the US, read 2026-12-27
        "status": "operating_expansion", "inl_category": "red",
        "reactor_type": "SMR only (IL policy)", "units_planned": None, "mwe_per_unit": None,
        "col_status": "not_started",
        "owner_operator": "Constellation Energy",
        "market": "PJM", "iso_rto": "PJM",
        "state_policy": "smr_only",
        "notes": "Illinois SMR-only policy.",
    },
    {
        "id": "braidwood-il", "name": "Braidwood",
        "state": "IL", "county": "Will", "city": "Braidwood",
        "lat": 41.2386, "lon": -88.2264,
        "status": "operating_expansion", "inl_category": "red",
        "reactor_type": "SMR only (IL policy)", "units_planned": None, "mwe_per_unit": None,
        "col_status": "not_started",
        "owner_operator": "Constellation Energy",
        "market": "PJM", "iso_rto": "PJM",
        "state_policy": "smr_only",
        "notes": "Illinois SMR-only policy. Announced uprates to existing units.",
    },
    {
        "id": "dresden-il", "name": "Dresden",
        "state": "IL", "county": "Grundy", "city": "Morris",
        "lat": 41.3900, "lon": -88.2700,  # HIFLD Power Plants in the US, read 2026-12-27
        "status": "operating_expansion", "inl_category": "red",
        "reactor_type": "SMR only (IL policy)", "units_planned": None, "mwe_per_unit": None,
        "col_status": "not_started",
        "owner_operator": "Constellation Energy",
        "market": "PJM", "iso_rto": "PJM",
        "state_policy": "smr_only",
        "notes": "Illinois SMR-only policy. Previous retirement risk.",
    },
    {
        "id": "byron-il", "name": "Byron",
        "state": "IL", "county": "Ogle", "city": "Byron",
        "lat": 42.0722, "lon": -89.2781,
        "status": "operating_expansion", "inl_category": "red",
        "reactor_type": "SMR only (IL policy)", "units_planned": None, "mwe_per_unit": None,
        "col_status": "not_started",
        "owner_operator": "Constellation Energy",
        "market": "PJM", "iso_rto": "PJM",
        "state_policy": "smr_only",
        "notes": "Illinois SMR-only policy. Announced uprates.",
    },
    {
        "id": "quad-cities-il", "name": "Quad Cities",
        "state": "IL", "county": "Rock Island", "city": "Cordova",
        "lat": 41.7261, "lon": -90.3103,  # EIA-860M, August 2026, read 2026-12-30
        "status": "operating_expansion", "inl_category": "red",
        "reactor_type": "SMR only (IL policy)", "units_planned": None, "mwe_per_unit": None,
        "col_status": "not_started",
        "owner_operator": "Constellation Energy",
        "market": "PJM", "iso_rto": "PJM",
        "state_policy": "smr_only",
        "land_concern": "may_be_limited",
        "notes": "Illinois SMR-only policy. May also be land limited. Previous retirement risk.",
    },
    {
        "id": "monticello-mn", "name": "Monticello",
        "state": "MN", "county": "Wright", "city": "Monticello",
        "lat": 45.3283, "lon": -93.8469,
        "status": "operating_expansion", "inl_category": "red",
        "reactor_type": "AP1000 (blocked by moratorium)", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started",
        "owner_operator": "Northern States Power (Xcel Energy)",
        "market": "Regulated / MISO", "iso_rto": "MISO",
        "state_policy": "moratorium",
        "notes": "Minnesota moratorium on new nuclear power plants. Could become viable with policy change.",
    },
    {
        "id": "prairie-island-mn", "name": "Prairie Island",
        "state": "MN", "county": "Goodhue", "city": "Red Wing",
        "lat": 44.6181, "lon": -92.6286,
        "status": "operating_expansion", "inl_category": "red",
        "reactor_type": "AP1000 (blocked by moratorium)", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started",
        "owner_operator": "Northern States Power (Xcel Energy)",
        "market": "Regulated / MISO", "iso_rto": "MISO",
        "state_policy": "moratorium",
        "notes": "Minnesota moratorium. Could become viable with policy change.",
    },
    {
        "id": "diablo-canyon-ca", "name": "Diablo Canyon",
        "state": "CA", "county": "San Luis Obispo", "city": "Avila Beach",
        "lat": 35.2106, "lon": -120.8545,
        "status": "operating_expansion", "inl_category": "red",
        "reactor_type": "AP1000 (blocked by moratorium)", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started",
        "owner_operator": "PG&E",
        "market": "Regulated / CAISO", "iso_rto": "CAISO",
        "state_policy": "moratorium",
        "notes": "California moratorium. Existing units extended 2022. New build prohibited under current state law.",
    },
    {
        "id": "limerick-pa", "name": "Limerick",
        "state": "PA", "county": "Montgomery", "city": "Pottstown",
        "lat": 40.2281, "lon": -75.5853,
        "status": "operating_expansion", "inl_category": "red",
        "reactor_type": "AP1000 (land limited)", "units_planned": None, "mwe_per_unit": 1117,
        "col_status": "not_started",
        "owner_operator": "Constellation Energy",
        "market": "PJM", "iso_rto": "PJM",
        "land_concern": "limited",
        "notes": "Two BWRs operating. Site is land limited; population near plant has grown significantly. Not suitable for large new build.",
    },

    # -----------------------------------------------------------------------
    # POST-STUDY ADDITIONS (announced after Aug 2024 INL report)
    # -----------------------------------------------------------------------
    {
        "id": "project-matador-tx",
        "name": "Project Matador (Fermi America)",
        "state": "TX", "county": "Carson", "city": "Pantex area",
        "lat": 35.3067, "lon": -101.9017,
        "status": "col_application_filed",
        "inl_category": "post_study",
        "reactor_type": "AP1000",
        "units_planned": 4,
        "mwe_per_unit": 1117,
        "col_status": "cola_filed_june_2025",
        "owner_operator": "Fermi America",
        "market": "ERCOT",
        "iso_rto": "ERCOT",
        "site_acreage": 5769,
        "water_concern": None,
        "cooling": "air_cooled",
        "notes": "Four-unit AP1000, air-cooled (<50 ac-ft/yr water). Behind-the-meter model for data centers. COLA filed June 17, 2025; NRC-accepted. Preliminary site work began 2025; per Fermi's own 2026-08-10 release, vertical construction is underway, ~$1.5B invested to date, ~6 GW of the planned 17 GW campus permitted. First tenant lease signed 2026-08-10 (TensorWave, $6.5B/222 MW). Agreement with Doosan Enerbility. Greenfield site, Carson County TX. Not in INL 2024 study.",
        "reference_url": "https://investor.fermiamerica.com/fermi-announces-binding-lease-agreement-with-tensorwave",
    },
    {
        "id": "kewaunee-wi",
        "name": "Kewaunee",
        "state": "WI", "county": "Kewaunee", "city": "Carlton",
        "lat": 44.3434, "lon": -87.5397,
        "status": "pre_application",  # new build at the retired plant site (NOI Jan 2026), not a restart
        "inl_category": "post_study",
        "reactor_type": "AP1000 (former 556 MWe PWR site)",
        "units_planned": 1,
        "mwe_per_unit": 1117,
        "col_status": "notice_of_intent_filed_jan_2026",
        "owner_operator": "WEC Energy / EnergySolutions",
        "market": "MISO",
        "iso_rto": "MISO",
        "water_source": "Lake Michigan",
        "original_mwe": 556,
        "shutdown_year": 2013,
        "notes": "Former 556 MWe PWR (retired 2013). EnergySolutions submitted its NOI to the NRC 2026-01-15 confirming plans to pursue NEW nuclear generation at the site — not a restart of the retired unit. Evaluating ESP, construction permit, or COL; per EnergySolutions, application targeted by June 2028, construction in the early 2030s, in service by 2038. Decommissioning ongoing; site infrastructure partially intact. Not in INL 2024 study.",
        "reference_url": "https://www.energysolutions.com/energysolutions-submits-notices-of-intent-to-nrc-kewaunee-power-station-new-nuclear-initiative/",
    },
]


# ---------------------------------------------------------------------------
# Brownfield proximity — find brownfield sites within PROXIMITY_RADIUS_MI
# of each nuclear site that has lat/lon
# ---------------------------------------------------------------------------

PROXIMITY_RADIUS_MI = 50  # search radius in miles


def _haversine_mi(lat1, lon1, lat2, lon2):
    """Great-circle distance in miles."""
    R = 3958.8
    φ1, φ2 = math.radians(lat1), math.radians(lat2)
    dφ = math.radians(lat2 - lat1)
    dλ = math.radians(lon2 - lon1)
    a = math.sin(dφ / 2) ** 2 + math.cos(φ1) * math.cos(φ2) * math.sin(dλ / 2) ** 2
    return R * 2 * math.asin(math.sqrt(a))


def _find_nearby_brownfields(nuclear_lat, nuclear_lon, brownfields, max_results=10):
    """Return nearest brownfields within PROXIMITY_RADIUS_MI, sorted by distance."""
    lat_delta = PROXIMITY_RADIUS_MI / 69.0  # ~1° lat = 69 mi
    nearby = []
    for bf in brownfields:
        bflat, bflon = bf["lat"], bf["lon"]
        if abs(bflat - nuclear_lat) > lat_delta:
            continue
        d = _haversine_mi(nuclear_lat, nuclear_lon, bflat, bflon)
        if d <= PROXIMITY_RADIUS_MI:
            nearby.append({**bf, "distance_mi": round(d, 1)})
    nearby.sort(key=lambda x: x["distance_mi"])
    return nearby[:max_results]


def build_proximity_records(nuclear_sites: list, brownfields: list) -> list:
    records = []
    for site in nuclear_sites:
        lat, lon = site.get("lat"), site.get("lon")
        if lat is None or lon is None:
            continue
        nearby = _find_nearby_brownfields(lat, lon, brownfields)
        records.append({
            "nuclear_site_id": site["id"], "nuclear_site_name": site["name"],
            "state": site["state"], "lat": lat, "lon": lon,
            "inl_category": site["inl_category"],
            "nearby_brownfields": nearby, "nearby_count": len(nearby),
        })
    return records


def rebuild_proximity_only(data: Optional[Path] = None) -> dict:
    """Recompute geography without restamping the curated source catalog."""
    data = data or DATA
    catalog = json.loads((data / "nuclear-civilian-sites.json").read_text())
    core = json.loads((data / "sites.json").read_text())
    brownfields = [s for s in core["sites"] if s.get("lat") is not None and s.get("lon") is not None]
    path = data / "nuclear-brownfield-proximity.json"
    payload = json.loads(path.read_text()) if path.exists() else {}
    payload.setdefault("radius_mi", PROXIMITY_RADIUS_MI)
    payload.setdefault("brownfield_dataset", "docs/data/sites.json (EPA Superfund NPL sites)")
    # Keep the join compact; do not copy every enriched core field.
    fields = ("id", "name", "city", "state", "lat", "lon", "program", "npl_status", "acreage")
    payload["records"] = build_proximity_records(catalog["sites"], [{k: s.get(k) for k in fields} for s in brownfields])
    payload["generated_at"] = datetime.now(timezone.utc).isoformat()
    payload["source_metadata"] = {
        "nuclear_catalog_generated_at": catalog.get("generated_at"),
        "brownfield_generated_at": core.get("generated_at"),
        "method": "Straight-line great-circle distance to current Superfund reference coordinates; no facility or parcel identity implied.",
    }
    path.write_text(json.dumps(payload, indent=2))
    return payload


def main():
    # Nearest Census place of 25,000+ (10 CFR 100.3 population-center proxy).
    import sys
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from build_population_centers import nearest_center
    places = json.loads((Path(__file__).resolve().parent.parent / "docs" / "data" / "population-centers.json").read_text())["places"]
    for s in SITES:
        c = nearest_center(s["lat"], s["lon"], places)
        s["pop_center_mi"], s["pop_center_name"], s["pop_center_pop"] = c["mi"], f"{c['name']}, {c['state']}", c["pop_2024"]
    # Write nuclear-civilian-sites.json
    payload = {
        "generated_at": "2026-12-27",
        "sources": [
            "INL/MIS-24-80216 Rev 0 (Aug 2024): Opportunities for AP1000 Deployment at Existing and Planned Nuclear Sites — docs/data/references/INL-AP1000-Opportunities-Sort128167.pdf",
            "Idaho Advanced Nuclear Strategic Framework (Sep 2025) — docs/data/references/Idaho-Advanced-Nuclear-Strategic-Framework.pdf",
            "NRC Combined Operating License database",
            "Utility 2025 Integrated Resource Plans and press releases",
            "Jul-2026 status refresh: V.C. Summer FID timeline (SC Daily Gazette 2026-07-07), Palisades/Crane restart milestones, TVA Clinch River CP recommendation (ANS Jun 2026), Duke Belews Creek ESP (Federal Register 2026-02-11)",
            "Sep-2026 status refresh: Palisades fuel-loading incident (The National, 2026-09-21), Crane final EA/FONSI (Federal Register, 2026-09-22), Clinch River mandatory hearing held (NRC PMNS 20260617), Belews Creek mandatory hearing held (NRC, 2026-09-17), Project Matador TensorWave lease + construction update (Fermi America IR, 2026-08-10), Kewaunee NOI clarified as new-build not restart (EnergySolutions, 2026-01-15)",
            "Oct-2026 refresh: Kemmerer construction permit (World Nuclear News, 2026-03-05), Clinch River construction permit (World Nuclear News, 2026-09-30); population-center distances from Census Vintage 2024 place estimates",
            "Dec-2026 correction: coordinates of Arkansas Nuclear One, Dresden, Shearon Harris, North Anna, V.C. Summer and LaSalle set to their HIFLD Power Plants in the US positions (read 2026-12-27)",
        ],
        "sites": SITES,
        "site_count": len(SITES),
        "stats": {
            "blue": sum(1 for s in SITES if s["inl_category"] == "blue"),
            "dark_green": sum(1 for s in SITES if s["inl_category"] == "dark_green"),
            "light_green": sum(1 for s in SITES if s["inl_category"] == "light_green"),
            "yellow": sum(1 for s in SITES if s["inl_category"] == "yellow"),
            "red": sum(1 for s in SITES if s["inl_category"] == "red"),
            "post_study": sum(1 for s in SITES if s["inl_category"] == "post_study"),
        },
    }
    OUT_PATH.write_text(json.dumps(payload, indent=2))
    print(f"Wrote {OUT_PATH} ({len(SITES)} sites)", flush=True)

    # Write nuclear-brownfield-proximity.json through the same path as
    # --proximity-only, so a full build stamps the real build time and keeps
    # the source-snapshot metadata instead of a hardcoded date.
    proximity_payload = rebuild_proximity_only()
    proximity_records = proximity_payload["records"]
    total_matches = sum(r["nearby_count"] for r in proximity_records)
    print(f"Wrote nuclear-brownfield-proximity.json ({total_matches} total brownfield matches)", flush=True)

    # Print summary
    print("\n--- Summary ---")
    print(f"Total sites: {len(SITES)}")
    for cat, label in [
        ("blue", "Blue (restart/ongoing)"),
        ("dark_green", "Dark green (AP1000 COL ready)"),
        ("light_green", "Light green (AP1000 feasible)"),
        ("yellow", "Yellow (potential, longer timeline)"),
        ("red", "Red (not suitable — state policy)"),
        ("post_study", "Post-study additions"),
    ]:
        count = sum(1 for s in SITES if s["inl_category"] == cat)
        print(f"  {label}: {count}")

    print("\nTop AP1000 sites by proximity to Superfund brownfields:")
    top = sorted(proximity_records, key=lambda x: -x["nearby_count"])[:5]
    for r in top:
        print(f"  {r['nuclear_site_name']} ({r['state']}): {r['nearby_count']} brownfields within {PROXIMITY_RADIUS_MI} mi")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--proximity-only", action="store_true", help="Recompute join using existing catalog and current core; preserve catalog source date")
    if parser.parse_args().proximity_only:
        rebuild_proximity_only()
    else:
        main()
