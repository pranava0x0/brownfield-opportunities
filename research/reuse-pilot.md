# Which Illinois coal sites added solar?

Six awards, two projects in service by December 31, 2025, one later opening and three terminated contracts. The strongest reason to revisit the atlas is a mismatch between a screening point and the land a project can actually use.

## What the screen missed

Today's utility solar screen rules out both on-time hosts. It measures 23.1 miles from Baldwin and 12.1 from Coffeen to a Census primary road. The atlas uses 10 miles as a proxy for access to a graded road. Those are different road classes. Illinois also allowed a solar project on adjacent land. A coal plant point can be far from a primary highway even when the solar parcel has truck access.

**Next check** — obtain the permitted footprint, entrance and local road classification. Record access as unresolved until a site plan or transport review answers it. Keep existing national thresholds in place until a separate cohort tests this change. A contaminated area, tax parcel and buildable footprint can all differ. Neither a line on the map nor the host's former output establishes available grid capacity.

## Cohort and decision

Use the entire [April 29, 2022 Illinois award notice](https://ipa.illinois.gov/content/dam/soi/en/web/ipa/documents/public-notice-of-spring-2022-c2s-procurement-results-2022-4-29.pdf), pages 3–4, joined by facility reference. The [October 26 notice](https://nera-content-media.s3.us-east-1.amazonaws.com/ipa/Public_Notice_of_Fall_2022_Coal_to_Solar_and_Energy_Storage_Procurement_Results_2022_10_26_97e8463dd4.pdf) reported no second-round proposals. The [procurement rules](https://www.ipa-energyrfp.com/2022-coal-to-solar-procurements-aic-and-comed/) allowed adjacent land. These are six specific awards in six counties with one developer. They do not represent all Illinois properties or even all former coal plants.

Set the decision date to December 31, 2022. By late 2023 the developer had already disclosed three withdrawals. A 2023 cutoff would change the population at risk. Ask whether the awarded solar generator entered service by the end of 2025. Announcement, start, storage installation and operation are separate events. Count a terminated award as a miss only for that award. Treat stalled, unmatched and undated cases as unresolved. A later first operating date establishes a missed deadline.

The rule selects the three largest coal hosts by MW in the 2022 notice. A larger existing operation might support more infrastructure reuse. The active-host baseline selects the three hosts operating at award. Proximity to a host ties every project under the program definition, so the comparison averages over random tie breaks. Neither rule uses present-day facts, imagery, free text, names, an external model or later records. Atlas IDs and county codes only connect the evidence. No parameters were fitted. We chose the rule retrospectively with some later evidence already visible. This exercise cannot measure blind forecast performance.

| Award | Host MW | Solar MW AC proposed | Selected | Later evidence | Current host screen |
|---|---:|---:|---|---|---|
| Baldwin | 1,156 | 68.4 | Yes | Operating Dec 2024 | Primary road 23.1 mi |
| Kincaid | 1,112 | 20 | Yes | Terminated | Area unknown |
| Coffeen | 888 | 44.2 | Yes | Operating Dec 2024 | Primary road 12.1 mi |
| Newton | 618 | 51.8 | No | Started 2025, operating Mar 2026 | Primary road 16.9 mi |
| Duck Creek | 412 | 20 | No | Terminated | Primary road 21.8 mi |
| Hennepin | 282 | 24.2 | No | Terminated | Area unknown |

## How much can six projects tell us?

All six deadlines could be adjudicated. Two of six met the target. Precision at three was 2/3 for host size and 1/3 for active hosts. Recall was 2/2 and 1/2 respectively. Randomly selecting three yields one timely project on average. Four of the 20 possible triples include both timely projects. That 20% chance alone warrants caution. Extending the horizon through March 2026 brings Newton into the positives and both rules then find two of three.

The three southernmost hosts by mapped latitude account for both timely openings and the late one. The three northernmost lost their contracts. This is a post hoc geographic check. No separate state, developer or later procurement here supports held-out validation or calibration. To test generalization, lock the rule before opening a new state and later award year, group by host and developer, and preserve separate permit, commencement, operation and withdrawal dates. Compare within the same program and horizon. Do not assign a target probability or change the national ranking from these six records.

## Record checks

The [award records](../docs/data/reuse-awards.json) are stored separately from [outcomes](../docs/data/reuse-outcomes.json). The source keys below appear in those files. Dates preserve the precision of the records. The award announcement field dates the public award notice. Solar generator IDs differ from host IDs. MW is nameplate power, without any claim about delivered output, storage energy or connection rights. Site acreage available to the project is unknown throughout.

- **icc2022** — the published award and host tables provide status and MW. The later policy study gives a different figure for Duck Creek. Keep the award figure.
- **ipa** — [Illinois Power Agency, March 1, 2024](https://ipa.illinois.gov/content/dam/soi/en/web/ipa/documents/ipa-policy-study-1-march-2024.pdf#page=112), PDF pages 112–113, names three withdrawals and lists their contracts as terminated. The table's storage ratings are distinct from solar MW.
- **early** and **latest** — EIA Electric Power Monthly, table 6.3, [February 2025](https://www.eia.gov/electricity/monthly/current_month/february2025.pdf#page=161) and [December 2026](https://www.eia.gov/electricity/monthly/epm_table_grapher.php?t=epmt_6_03). The latter URL rolls forward. Look up generator plant IDs 68148, 68147 and 65401 in the indicated editions.
- **vistra** and **sec** — the [operator's report](https://vistracorp.com/documents/sustainability/reporting-year/2024/VST-sustainability-report-2024.pdf#page=12), page 12, confirms Baldwin and Coffeen in 2024 and construction at Newton in 2025. The [first-quarter 2026 filing](https://www.sec.gov/Archives/edgar/data/1692819/000169281926000014/vistra-20260331.htm) corroborates Newton. The EIA and SEC records were read through indexed copies. Direct requests returned 403, so there is no local original for those tables or the filing.
- **Evidence grades** — A denotes named primary records for operation or termination, B a supporting record with a qualification and U unresolved. An operator filing and its own annual report share an origin. An EIA record can also rely on generator reporting.
- **Display only** — existing county topology and EIA host points supply the Illinois map. [USDA NAIP via Planetary Computer](https://planetarycomputer.microsoft.com/dataset/naip) supplies public-domain aerial photographs from 2011 and 2025. Each 900 m frame is centered on the host. Images cannot prove that a particular parcel was developed or that a generator operated.

## National coverage on December 30, 2026

The atlas has 47,767 mapped sites. The September infrastructure file has 46,759 rows and 46,757 IDs in the atlas, leaving 1,010 atlas sites without a matching row. A matching row can still lack individual measurements.

Of 36,003 ACRES properties, 36,001 appear on the map. The separate cleanup extract supplies 105 dated completions. None of these counts measures openings. [EPA grant reporting](https://www.epa.gov/brownfields/grant-recipient-reporting-acres) and [public cleanup records](https://www.epa.gov/cleanups/cleanups-my-community-about-data) have reporting windows that can end before redevelopment. The [renewable project matrix](https://www.epa.gov/re-powering/re-powering-tracking-matrix) lists known completions without a full set of unsuccessful attempts.

The [EPA redevelopment snapshot](https://www.epa.gov/superfund-redevelopment/superfund-redevelopment-mapper) has 1,904 rows. Among 1,885 matching atlas IDs, 27 lack a joint readiness and reuse classification. Of the remainder, 583 report reuse while failing the readiness measure and another 61 report reuse with readiness retracted. Conversely, 342 meet the measure and show no reuse flag set to Yes. Partial or continued use can coexist with cleanup. Keep readiness separate from observed use and never infer a new opening date from a snapshot.

A promising second cohort is the [2009 cleanup award roster](https://archive.epa.gov/brownfields/eparecovery/web/pdf/recovact5509.pdf) and [EPA inspector general follow-up](https://www.epa.gov/system/files/documents/2026-05/_epaoig_20260512-26-e-0030_cert.pdf). Reconcile multiple properties serving one project and exclude existing uses before scoring. Measure funding commitments and site control in addition to cleanup milestones.

## Reproduction

Run from the repository root with the published data. The first command reads only the frozen manifests. The coverage command reads the current atlas and will change with a refresh.

```sh
node scripts/replay.mjs
node build/atlas.mjs
node scripts/reuse_coverage.mjs
python3 scripts/reuse_map.py
bash scripts/check.sh --browser
```

SHA-256 digests of the frozen inputs and original PDFs checked on December 30, 2026 follow. Times are UTC.

| Record | Capture | SHA-256 |
|---|---|---|
| Awards | 2026-12-30 | `1032ef9187f1db00ef7e03e21263af553092384c7d6f4d2c4d0ca77f0eda6082` |
| Outcomes | 2026-12-30 | `9c95df19f15610e1e1820cc6e0af455d6c87878b7ad7e2d706e7e8b2d08cbc93` |
| icc2022 | 17:11:35 | `baf615f91a95a3b0e691506a0ebc4e05f3bade0e1f3efa8a11f9dde505a6d7c4` |
| ipa | 17:11:38 | `057d4b20369db1645c6bf875ec2700675ea8d86027df3ae06f1477af87432e12` |
| vistra | 17:11:45 | `480439cf0dfe31001f42593cf62c3ba33f9b50b859902c079eaf19e88a45a88d` |
