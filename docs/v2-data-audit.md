# Breathing Isles v2 — Condition & Boundary Data Audit (Step 1)

*Branch:* `v2-decision-atlas`
*Audit scope:* England-first current-condition datasets (`33,755` `E01` 2021 LSOAs across `296` English lower-tier local authorities), UK `PMTiles` vector boundary strategy (`46,428` areas), and integration rules with the kept official CO-BENS pipeline (`CB7_Model_Run_07_25.csv`).

---

## 1. Core Honesty Boundary (Kept CO-BENS vs Current Conditions)

| Layer Group | Source & Period | What it represents | What it MUST NOT be called |
| :--- | :--- | :--- | :--- |
| **Climate action impacts** *(kept v1 core)* | `CB7_Model_Run_07_25.csv` (Sudmant & Higgins-Lavery, 2025, `doi:10.7488/ds/7978`, CC BY 4.0) | **Modelled discounted gains or costs (`2025–2050`, base year `2025`)** across 11 categories + `Total` (`£ million` per area / `£` per 2021 resident), for all UK (`46,426` modelled + `2` Northern Ireland `No data` zones: `N20001080`, `N20001366`). | **Not** current pollution levels, present-day winter bills, existing ill-health, or proof of local causation. |
| **Current conditions** *(new in v2, England first)* | Separate official UK government releases (`2021–2025` baselines) | **Present-day environmental exposure, fuel poverty prevalence, housing quality, or relative deprivation**, each in its native unit (`µg/m³`, `%`, proportion, decile/score). | **Not** direct forecasts of 2025–2050 savings; cannot be numerically added to `£/person` values. |

All comparisons in v2 remain **per person** unless explicitly toggled or labelled otherwise (exception: area-share proportions such as DESNZ fuel-poor `% of households` and IoD25 `% of residents exposed >= 55 dB Lden`, which already have a native area denominator).

---

## 2. Executive Summary of Audited Condition Datasets (England First)

Every source URL, file header, coordinate system, licence string, and LSOA count below was inspected live on `2026-12-25` (with empirical test joins run against our `33,755` England `E01` codes from `public/data/meta.json` and `data-raw/sources/ew_lsoa21_centroids.json`).

| Condition Theme | Audited Candidate | Official Vintage | Licence | Geography & Join Method | Empirical E01 Join Rate | Verdict |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Air quality** | Defra UK-AIR PCM `1 km` grids (`PM2.5` & `NO2`) | **`2024`** annual mean (`ug m-3`) | **OGL v3.0** | `1 km × 1 km` BNG grid (`254,904` PM2.5 / `254,905` NO2 cells) -> LSOA21 centroid BNG lookup | **`33,755 / 33,755` (`100.00%`)** | **USEABLE (with strong `1 km` resolution caveat)** |
| **Noise (raw)** | Defra Strategic Noise Mapping **Round 4** (`environment.data.gov.uk` WCS / GeoTIFF) | **`2022` cycle** (`2021` baseline) | Ambiguous in CKAN (`isopen: false`, `license_id: null`, `"All rights reserved"` note vs DSP portal footer OGL) | `10 m` England raster at `4 m` height (`Lden >= 40 dB`, `Lnight >= 35 dB`); no LSOA table; `HTTP 429` on anonymous WCS; JS shell on `?download=true` | N/A without restricted AddressBase residential weighting | **NOT USABLE DIRECTLY** — replace with `IoD25 File 8` Defra Noise indicator |
| **Noise (proposed alternative)** | **MHCLG `IoD25 File 8` (`IoD25 Living Env Domain`: `Noise pollution`)**, derived from Defra's Noise Modelling System | **`2021`** combined road/rail/air (`published Oct/Nov 2025`) | **OGL v3.0** | Exact `LSOA code (2021)` tabular lookup (`33,755` England LSOAs) | **`33,755 / 33,755` (`100.00%`)** | **USEABLE (recommended replacement)** |
| **Cold homes** | DESNZ **Sub-regional fuel poverty 2026 (`2024` data)** Table 4 (`LILEE`) + optional IoD25 `Housing EPC` | **`2024`** (`published 14 May 2026`) | **OGL v3.0** | Exact **`LSOA 2021`** code lookup (`1,945` post-2021 split codes > `E01033768` already present) | **`33,755 / 33,755` (`100.00%`)** | **USEABLE (area-trend only per DESNZ Note 6)** |
| **Deprivation** | **English Indices of Deprivation 2025 (`IoD25`)** `File 7` CSV (`+ File 8` Underlying Indicators) | **Published `30 Oct 2025`**, updated `17 Nov 2025` (`2021–2024` inputs) | **OGL v3.0** | Exact `LSOA code (2021)` CSV key match | **`33,755 / 33,755` (`100.00%`)** | **USEABLE (watch Living Env double-counting)** |
| **Heat** | `HadUK-Grid 1 km` (CEDA), `Met Office Climate Data Portal 12 km` (1991–2020), `GLA UHI`, `ONS regional mortality`, NGO composites | Various (`1991–2020` / `2024` behind login / London-only / regional) | CEDA requires login; GLA London-only; ONS regional; Met Office portal is `1991–2020` | Either auth-blocked (`HTTP 302 -> /login/`), historical 30-yr baseline, London-only, or region-level | Cannot provide sound open current small-area heat across England | **NOT USABLE — OMIT Heat** *(with optional built-form cooling proxy note)* |

---

## 3. Detailed Dataset Audits

### 3.1 Air: Defra Modelled Background `PM2.5` & `NO2` (PCM)

- **Canonical Source URLs:**
  - Landing page: `https://uk-air.defra.gov.uk/data/pcm-data`
  - Direct CSV (`PM2.5`, `7,857,123` bytes): `https://uk-air.defra.gov.uk/datastore/pcm/mappm252024g.csv` (`header rows 1–5`: `pm2.5`, `2024`, `annual mean`, `ug m-3`; columns: `gridcode,x,y,pm252024g`)
  - Direct CSV (`NO2`, `7,900,343` bytes): `https://uk-air.defra.gov.uk/datastore/pcm/mapno22024.csv` (`header rows 1–5`: `no2`, `2024`, `annual mean`, `ug m-3`; columns: `gridcode,x,y,no22024`)
  - *(Checked `2025` candidate CSV URLs `mappm252025g.csv` / `mapno22025.csv` -> `HTTP 404`; **`2024`** is confirmed latest.)*
- **Licence:** **Open Government Licence v3.0 (`OGL v3.0`)** *(Crown copyright Defra, `uk-air.defra.gov.uk` statement).*
- **Year:** **`2024`** annual mean (`µg m⁻³`).
- **Geography & Coverage:** Regular `1 km × 1 km` British National Grid (`EPSG:27700`) cell centres (`400500`, `1219500`, etc.). Covers **`254,904` valid `PM2.5` cells** (`1` `'MISSING'` row) and **`254,905` valid `NO2` cells** (`0` missing) across all 4 UK nations (`minE 0..maxE 655 km`, `minN 5..maxN 1219 km`).
- **Empirical England Ranges (`2024`):**
  - `PM2.5`: min **`3.86`**, median **`6.97`**, p75 `7.60`, p90 **`8.59`**, max **`11.27 µg/m³`**. (`32,747 / 33,755` English LSOAs exceed the WHO 2021 guideline of `5 µg/m³`.)
  - `NO2`: min **`1.30`**, median **`9.23`**, p75 `12.59`, p90 **`16.60`**, max **`34.65 µg/m³`**. (`14,544 / 33,755` English LSOAs exceed the WHO 2021 guideline of `10 µg/m³`.)
- **Join Method to Our Areas & Achievable Join Rate:**
  - Project each LSOA 2021 official centroid (`data-raw/sources/ew_lsoa21_centroids.json`, WGS84) into British National Grid (`EPSG:27700`) via `proj4` and index into `Math.floor(E / 1000) + '_' + Math.floor(N / 1000)`.
  - **Empirical Join Rate:** **`33,755 / 33,755` (`100.00%`)** direct 1 km hit for both `PM2.5` and `NO2` (`0` nulls; across UK nations PCM also matched `1,917/1,917` Wales, `6,976/6,976` Scotland, and `3,780/3,780` Northern Ireland).
- **What It CANNOT Tell Us:**
  1. **Severe urban smoothing across neighbouring LSOAs:** Because PCM is a `1 km × 1 km` grid while urban LSOAs are often `0.05–0.3 km²`, our spatial check proved that **`20,837` of `33,755` English LSOAs (`61.7%`) share their exact `1 km` cell value with at least one adjacent LSOA**, `670` grid cells contain `5+` LSOAs, and a single grid cell holds **up to `13` distinct LSOAs** with identical values.
  2. **Omits roadside street canyons and hotspots:** Represents *background* concentration over a 1 km square; homes or schools beside busy A-roads/motorways experience far higher kerbside `NO2` than the 1 km background average.
  3. **Omits indoor exposure and emissions attribution:** Does not capture indoor gas cooking, damp/mould particulates, wood-stove spikes, or which local source (`transport`, `domestic`, `regional drift`) caused the reading.
  4. **Cannot isolate year-to-year policy effects:** Single-year meteorology shifts background means independently of local traffic changes.

*(Note: `IoD25 File 8` also provides a composite dimensionless `Air quality indicator` using Defra `2023` modelling of NO2, benzene, SO2, and particulates. We keep Defra PCM `2024` as our primary Air condition layer because it is one year fresher (`2024`) and carries physical `µg/m³` units comparable to WHO/UK thresholds.)*

---

### 3.2 Noise: Defra Strategic Noise Mapping Round 4 *(Raw Raster NOT Usable Directly -> Proposed Replacement)*

- **Canonical Raw Sources Inspected:**
  - Road: `https://data.gov.uk/api/3/action/package_show?id=road-noise-all-metrics-england-round-4` / `https://environment.data.gov.uk/explore/562c9d56-7c2d-4d42-83bb-578d6e97a517?download=true`
  - Rail: `https://data.gov.uk/dataset/rail-noise-all-metrics-england-round-4`
  - Airport & Combined Transport: `combined-transport-noise-all-metrics-england-round-4`, `airport-noise-all-metrics-england-round-4`
- **Inspected Metadata (`Round 4`):**
  - Modelled on a **`10 m` grid at `4 m` height** (`EPSG:27700`, CNOSSOS-EU framework, `2022` mapping cycle / `2021` traffic baseline) across metrics `Lden`, `LAeq,16h`, `Lday`, `Leve`, `Lnight`.
  - Lower raster cutoffs: **`35 dB` for `Lnight`**, **`40 dB` for all other metrics**.
- **Why Raw Strategic Noise Mapping Round 4 Is NOT Suitable for v2:**
  1. **Unresolved CKAN licensing flag:** `data.gov.uk` CKAN API records for Road, Rail, Airport, and Combined Transport Round 4 ALL return **`"isopen": false`**, **`"license_id": null`**, and state *"© Department for Environment, Food & Rural Affairs copyright and/or database right 2023. All rights reserved."* (Only the generic Defra DSP web-app footer states OGL v3.0 *"except where otherwise stated"*, leaving underlying Ordnance Survey/PSGA building-height derived restrictions ambiguous.)
  2. **No LSOA table & anti-bot / portal delivery friction:** No official LSOA/postcode summary is distributed; `?download=true` renders an interactive React page requiring browser interaction, and WCS `GetCoverage` returned **`HTTP 429`** during automated testing.
  3. **Invalid naive zonal aggregation:** Averaging raw `10 m` decibel grids across unpopulated countryside, motorways, and industrial parks inside an LSOA polygon without residential dwelling points (`AddressBase`, which is proprietary/PSGA-restricted) distorts resident exposure badly.

#### Proposed Sound Alternative for Noise: **MHCLG `IoD25 File 8` (`Noise pollution` — Defra Noise Modelling System)**

- **Canonical Source URL:** `https://www.gov.uk/government/statistics/english-indices-of-deprivation-2025` -> `File_8_IoD2025_Underlying_Indicators.xlsx` (`14,500,506` bytes, updated `2025-11-17`), sheet **`IoD25 Living Env Domain`**, column **`Noise pollution`**.
- **Licence:** **Open Government Licence v3.0 (`OGL v3.0`)**.
- **Year & Methodology:** **`2021`** modelled baseline from **Defra's Noise Modelling System** (combined road, rail, and air transport noise, processed at building/resident level into each LSOA by MHCLG / Noise Consultants Ltd using 2021 population denominators, with small-area shrinkage applied).
- **Geography & Coverage:** **England only**, **`LSOA 2021`** (`33,755 E01`).
- **Join Method & Achievable Join Rate:** Exact 1:1 string match on `LSOA code (2021)` -> **`33,755 / 33,755` (`100.00%`)**, `0` missing, `0` zeros.
- **Empirical England Distribution (`2021` baseline):** Proportion of residents exposed **`>= 55 dB Lden`**: min **`0.001`** (`0.1%`), p25 **`0.228`** (`22.8%`), median **`0.332`** (`33.2%`), p75 **`0.459`** (`45.9%`), p90 **`0.616`** (`61.6%`), max **`1.000`** (`100.0%`).
- **What It CANNOT Tell Us:**
  1. **Threshold-only (`>= 55 dB Lden`):** Cannot distinguish a street barely over `55 dB` from an arterial motorway frontage at `75+ dB`, and does **not** report separate **`Lnight`** sleep-disturbance exposure.
  2. **Transport sources only:** Excludes neighbour noise, construction, venues/nightlife, sirens, and industrial plant noise.
  3. **Shrinkage & vintage lag:** Reflects **`2021`** modelled traffic/rail/flight patterns (partially pandemic-affected aviation/commuting year) smoothed with shrinkage towards local priors, for **England only**.

---

### 3.3 Cold Homes: DESNZ Sub-Regional Fuel Poverty (`2026` Release / `2024` Data)

- **Canonical Source URLs:**
  - Collection: `https://www.gov.uk/government/collections/fuel-poverty-sub-regional-statistics`
  - Latest release (`2026 report / 2024 data`, published `2026-05-14`): `https://www.gov.uk/government/statistics/sub-regional-fuel-poverty-data-2026-2024-data`
  - Direct Excel (`2,270,478` bytes): `https://assets.publishing.service.gov.uk/media/6a02febf81a251700a20b42a/fuel-poverty-sub-regional-2026-2024-data-tables.xlsx` (`Table 4`)
- **Licence:** **Open Government Licence v3.0 (`OGL v3.0`)**.
- **Year:** **`2024`** modelled data (metric: **LILEE** — *Low Income Low Energy Efficiency*, defined as EPC rating band D–G **and** residual income after housing + modelled fuel costs below 60% median).
- **Geography & Coverage:** **England only**. Crucially, empirical code verification confirmed DESNZ **has already updated `Table 4` to `LSOA 2021` codes** (`33,755` `E01` rows including `1,945` post-2021 split LSOAs `> E01033768`; **no `2011 -> 2021` crosswalk required**).
- **Join Method & Achievable Join Rate:** Exact string join on `LSOA Code` (`Table 4`, row 4+) -> **`33,755 / 33,755` (`100.00%`)**, `0` unmatched, `0` suppressed/non-finite rows.
- **Empirical England Ranges (`2024`):** Proportion of households in fuel poverty: min **`1.96%`**, p25 **`7.25%`**, median **`9.37%`**, p75 **`12.11%`**, p90 **`15.04%`**, max **`32.89%`**.
- **Optional Fabric Companion (`IoD25 File 8`):** **`Housing energy performance score`** (`MHCLG`, EPC Jan 2012–Dec 2024, `100 - mean EPC`, higher = worse efficiency; `33,755 / 33,755`) and **`Housing in poor condition indicator`** (`EHS + Experian 2023`, fail Decent Homes estimate; `33,755 / 33,755`) can be shown inside the Area Card to distinguish *poor building fabric* from *low income*.
- **What It CANNOT Tell Us:**
  1. **Not valid for fine LSOA-to-LSOA ranking or year-on-year local tracking:** Published as *Official Statistics in Development*; **DESNZ `Notes` (Note 6)** explicitly warns LSOA figures have small sample sizes and instability, and must ONLY be used to spot broad spatial pockets (`high` vs `low`), never to compare similar LSOAs or track local changes over time.
  2. **Income-coupled (`LILEE`):** A freezing, draughty EPC F home occupied by a middle-income household is **not** counted as fuel poor under `LILEE`; conversely an EPC C home suffering acute energy debt or prepayment self-disconnection may be missed.
  3. **Modelled EPC & energy use:** Assumes standardised heating regimes (`21 °C` living area / `18 °C` other rooms), not actual household rationing ("self-disconnection"), condensation/mould, or regional fuel tariff spikes.
  4. **England only:** Scotland, Wales, and Northern Ireland use devolved definitions that are not directly comparable.

---

### 3.4 Deprivation: English Indices of Deprivation 2025 (`IoD25`)

- **Canonical Source URLs:**
  - Landing page: `https://www.gov.uk/government/statistics/english-indices-of-deprivation-2025`
  - Direct CSV (`9,897,666` bytes, updated `2025-11-17`): `https://assets.publishing.service.gov.uk/media/691ded56d140bbbaa59a2a7d/File_7_IoD2025_All_Ranks_Scores_Deciles_Population_Denominators.csv`
  - Underlying indicators workbook (`14,500,506` bytes): `https://assets.publishing.service.gov.uk/media/691dec012c6b98ecdbc500d4/File_8_IoD2025_Underlying_Indicators.xlsx`
  - Technical Report: `https://www.gov.uk/government/publications/english-indices-of-deprivation-2025-technical-report`
- **Licence:** **Open Government Licence v3.0 (`OGL v3.0`)**.
- **Year:** Published **`30 October 2025`** (revision **`17 November 2025`**); administrative/census components cover `2018–2024` with `mid-2022` population denominators (`File 7` also includes population 0–15, 60+, working-age 18–66).
- **Geography & Coverage:** **England only**, **`LSOA 2021`** (`33,755` rows).
- **Join Method & Achievable Join Rate:** Exact match on `LSOA code (2021)` -> **`33,755 / 33,755` (`100.00%`)**, `0` missing, `0` extra rows.
- **Empirical England Ranges (`File 7`):** `IMD Score`: min `0.165`, median **`17.450`**, p75 `29.670`, max `94.223`; Ranks `1..33,755` (`1` = most deprived); Deciles `1..10` (`1` = most deprived 10%); plus 7 Domains and 6 Sub-domains (`Indoors` & `Outdoors` Living Environment directly relevant to housing & outdoor air/noise).
- **What It CANNOT Tell Us:**
  1. **Strictly relative within England:** Decile `1` measures relative rank inside England in 2025 — it cannot measure whether absolute poverty grew or shrank over time, and **cannot be cross-compared numerically** with Wales (`WIMD`), Scotland (`SIMD`), or Northern Ireland (`NIMDM`).
  2. **Masks within-LSOA diversity:** An affluent street and an estate sharing an LSOA blend into a middle rank (`Ecological Fallacy`).
  3. **Domain overlap risk (`CRITICAL FOR V2 PRIORITY FINDER`):** `Overall IMD` already gives **`9.3%` weight to the Living Environment Domain** (which contains `Housing EPC`, `Housing poor condition`, `Air quality`, and `Defra Noise`). When combining deprivation with **Air**, **Noise**, or **Fuel poverty** in `Priority Finder` / `Compare`, we should either pair **Income / Health Deprivation** or disclose the shared environmental component explicitly.

---

### 3.5 Heat: Audit Verdict -> **OMIT (No Sound Open England-Wide Small-Area Heat Dataset Verified)**

Four potential official/public Heat datasets were checked live against the requirement *"Heat: only if a sound small-area source exists"*:

| Candidate Checked | Source URL / Endoint | Findings from Live Verification | Usability Verdict |
| :--- | :--- | :--- | :--- |
| **Met Office `HadUK-Grid v1.3.1` (`1 km`, `tasmax` / `tasmin` / `summerdays`)** | `https://catalogue.ceda.ac.uk/uuid/bbca3267dc7d4219af484979d34c3803` -> `https://dap.ceda.ac.uk/badc/ukmo-hadobs/data/insitu/MOHC/HadOBS/HadUK-Grid/v1.3.1.ceda/1km/` | OGL licensed up to `2024`, **but anonymous access to `.nc` files fails (`HTTP 302 -> /login/` requiring a registered CEDA account)**. Even if downloaded manually, `1 km` weather-station interpolation measures ambient air temperature only and misses fine intra-urban canyon/roof heat islands and building overheating. | **Unusable for open automated build; weak urban proxy** |
| **Met Office Climate Data Portal (`Annual Count of Summer Days 1991–2020`)** | `https://services.arcgis.com/Lq3V5RFuTBC9I7kv/arcgis/rest/services/Annual_Count_of_Summer_Days_1991_2020/FeatureServer/0` | Open polygon grid (`~0.00051 deg²` cells, `OGL`), **but represents a `1991–2020` 30-year baseline climatology**, NOT current `2023–2025` heatwave hazard or residential overheating. | **Unusable as current condition** |
| **GLA Urban Heat Island & Heat Risk (`data.gov.uk`)** | `https://data.gov.uk/dataset/02798f0b-0320-4099-977c-7bc41ff7eff9/londons-urban-heat-island-during-a-warm-summer1` | Covers **Greater London only** (`~4,994` LSOAs), missing ~85% of England. | **Unusable for England-wide atlas** |
| **ONS `Climate-related mortality` (`1988–2025`)** | `https://www.ons.gov.uk/releases/climaterelatedmortalityenglandandwales1988to2025` | Published at **regional (`ITL1`) level only**, not LSOA. | **Unusable at small-area scale** |
| **NGO / Academic Heat Indices (`Friends of the Earth` / `Climate Just`)** | `https://friendsoftheearth.uk` / University of Manchester | Composite indices mixing social vulnerability with coarse satellite land-surface temps; not a primary official government dataset, carries third-party attribution/derived terms, and often dates to 2011 LSOAs or bespoke LST snapshots. | **Not recommended for primary baseline** |

- **Critical CO-BENS Cross-Check:** In our verified CO-BENS CSV (`CB7_Model_Run_07_25.csv`), the **`Excess heat`** benefit category sums to **`£0.11 million`** UK-wide (**`< £0.01/person`**; median **`£0.00/person`**). Even with a perfect heat hazard map, crossing **Heat Pressure × Excess Heat Gain** produces essentially zero meaningful signal (`Action` co-benefits in CO-BENS do not substantially model urban cooling).
- **Clear Recommendation:** **Omit Heat** as a baseline condition layer cleanly *(honouring *"Heat: only if a sound small-area source exists"* and preserving integrity rather than stretching a weak 1991–2020/London-only/auth-gated proxy)*.
  - **Optional fallback if a cooling-related contextual indicator is still wanted later:** `IoD25 File 8` includes **`Housing lacking private outdoor space`** (`Ordnance Survey + ONS 2023`, OGL v3.0, **`33,755 / 33,755`** LSOAs) — an exact measure of homes/flats without garden cooling access (`< 120 m²` threshold), which **must** be labelled explicitly as *Lack of private outdoor space (IoD25)* rather than temperature/heat.

---

## 4. Choropleth Boundaries & `PMTiles` Architecture Note

Because v2 replaces the Three.js point cloud with **MapLibre GL + vector `PMTiles`** on real area polygons, we checked our existing `data-raw/uk_areas_simple.geojson`:
- **Critical defect in `data-raw/uk_areas_simple.geojson`:** Prior `2%` simplification collapsed **`480` tiny dense urban polygons to `geometry: null`** (`E01: 189`, `W01: 10`, `S01: 226`, `N20: 55` — concentrated inside Inner London, Manchester, Birmingham, Edinburgh, and Belfast). Using that file in `PMTiles` would leave missing white holes across the densest neighbourhoods in Britain!
- **Required Official Boundary Inputs for Step 2 `PMTiles` build (`tippecanoe` / `pmtiles`):**
  - **England & Wales (`33,755 E01` + `1,917 W01`):** ONS Open Geography Portal `Lower layer Super Output Areas (December 2021) Boundaries EW BFE (V10)` (`https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/LSOA_2021_EW_BFE_V10_RUC/FeatureServer`, OGL v3.0), clipped to Mean High Water using ONS `Countries_December_2022_UK_BUC` (or `EW BGC/BSC` from Geoportal with `--keep-shapes` so 0 polygons collapse).
  - **Scotland (`6,976 S01`):** Scottish Government `2011 Data Zone Boundaries` (`https://maps.data.gov.scot/downloads/sg_datazone_2011_v2020-10-16_gpkg.zip`).
  - **Northern Ireland (`3,780 N20`):** NISRA `Census 2021 Data Zone Boundaries` (`https://www.nisra.gov.uk/files/nisra/publications/geography-dz2021-geojson.zip`, OGL v3.0).
- **Rendering Architecture (Static Host Friendly):**
  - Geometry-only `PMTiles` store feature `id` (integer index `0..46,427`) + `code` (`LSOA21CD`/`DZ`), hosted statically on Vercel (`< 25 MB` multi-zoom vector archive using `Range` HTTP requests, or split overview dissolved LA polygons at zooms `<= 8` + LSOA polygons at zooms `>= 8.5`).
  - Attribute values (**all 11 CO-BENS columns + Total + verified England conditions**) load **once** from compressed `areas.bin` / `conditions-en.bin` and bind dynamically via **`map.setFeatureState(...)`** or a MapLibre **Data-Driven `match` / `feature-state` paint expression** — avoiding duplicating attributes inside tiles and making instant client-side toggling across `Explore`, `Combine (3×3)`, `Priority Finder` thresholds, and `Ranked list` smooth at 60 fps.

---

## 5. Devolved Nations & Cross-Dataset Integration Rules

1. **Wales, Scotland, Northern Ireland (`12,673` areas):** Retain full UK **CO-BENS (`2025–2050`)** coverage in `Explore`, `Combine` (CO-BENS pairs), and `Ranked list (All UK)`. Whenever an **England-only condition** (`DESNZ Fuel Poverty`, `IoD25`, `IoD25 Noise`) or **England Priority Finder** is active, non-England polygons render in a quiet neutral hatch/tint (`#E6ECEB`) with explicit Area Card copy: *"Current condition dataset covers England only; 2025–2050 modelled climate impacts shown below."* *(Defra PCM `PM2.5`/`NO2` happens to extend across GB+NI cleanly, so we ask in Open Decisions whether to expose PCM across UK or keep Conditions uniformly England-first in v2.)*
2. **Preventing Double-Counting in `Priority Finder`:** Because `IoD25 Overall IMD` embeds `Living Environment` (`Noise`, `Air`, `EPC`), combining `Overall IMD` with `Fuel poverty` or `PM2.5` should show a brief inline note (`"Includes housing & air domain"`), or offer `IoD25 Income Deprivation` / `Indoors Sub-domain` cleanly in the selector.
3. **Zero Silent Failures:** Missing data (`N20001080`, `N20001366` in CO-BENS; non-England areas in England condition layers; omitted `Heat`) must always print **`No data`** explicitly rather than `0`.
