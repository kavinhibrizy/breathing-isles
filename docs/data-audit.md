# Data Audit — `/data-raw`

**Audit date:** 2026-12-25  
**Scope:** All raw files moved from `public/data/` to `data-raw/` prior to pipeline or application code. No units, field meanings, or totals are assumed beyond what is directly observed in the files.

---

## 1. Raw File Inventory (`data-raw/`)

| File | Size (bytes) | Top-level structure | Status for app |
|---|---:|---|---|
| `level1.json` | 17,751,722 | JSON array of 46,426 area objects | Primary small-area values (never ship raw to browser) |
| `uk_areas_simple.geojson` | 24,829,730 | GeoJSON `FeatureCollection` of 46,428 features | Simplified boundaries (never ship raw to browser; has 480 `null` geometries) |
| `level2_temporal.json` | 14,002 | JSON object keyed by 11 categories + `sum` (2025–2050) | National series only (has anomalies vs `level1.json`; see §5) |
| `level3_damage.json` | 2,368 | JSON object with `by_damage_type` and `by_pathway` (5-year steps) | National series only (see §6) |
| `local_authorities.json` | 1,342 | JSON array of 10 rounded city objects | **SAMPLE DATA — excluded** |
| `summary_stats.json` | 86 | JSON object (`total_areas: 46426`, `total_benefits: 5234000000`, `avg_benefit_per_area: 112680`) | **Disconnected summary — excluded** (does not match `level1.json`) |

---

## 2. `level1.json` Audit

- **Record count:** `46,426` (`46,426` unique `small_area` codes, `0` duplicates, `0` nulls/NaNs across all 13 numeric columns).
- **Exact fields:** `small_area`, `sum`, `mental_health`, `congestion`, `road_safety`, `hassle_costs`, `road_repairs`, `diet_change`, `physical_activity`, `excess_heat`, `air_quality`, `noise`, `excess_cold`, `dampness`.
- **No unit field is present in `level1.json`.** See §7 (Units & Open Questions).

### 2.1 Code Prefix Counts (`level1.json` vs `uk_areas_simple.geojson`)

| Prefix | Implied geography | `level1.json` count | GeoJSON feature count | Expected polygon count | Delta (`level1 - geo`) |
|---|---|---:|---:|---:|---:|
| `E01` | England LSOA (2021) | 33,755 | 33,755 | 33,755 | 0 |
| `W01` | Wales LSOA (2021) | 1,917 | 1,917 | 1,917 | 0 |
| `S01` | Scotland Data Zone (2011) | 6,976 | 6,976 | 6,976 | 0 |
| `N20` | Northern Ireland Data Zone (2021) | 3,778 | 3,780 | 3,780 | -2 |
| **Total** | | **46,426** | **46,428** | **46,428** | **-2** |

- **Unmatched codes:**
  - Present in `uk_areas_simple.geojson` but **missing from `level1.json`**: **`N20001080`**, **`N20001366`** (2 Northern Ireland Data Zones).
  - Present in `level1.json` but **missing from `uk_areas_simple.geojson`**: none (`0`).

### 2.2 `sum` Reconciliation Check

- Checked `row.sum` against the arithmetic sum of all 12 category columns across all `46,426` records.
- **Result:** Exact match within IEEE-754 floating-point precision (`max |sum - calc| = 1.1369e-13`; `0` records differ by `> 1e-6`).
- `"sum"` equals the sum of all 12 categories (including `mental_health`).

### 2.3 Per-Category Distribution & Outliers (`level1.json`, n = 46,426)

| Column | Zeros | Negatives | Total | Mean | Min (Code) | Median (p50) | p98 | Max (Code) | IQR Outliers (Low / High) |
|---|---:|---:|---:|---:|---|---|---:|---|---:|
| `sum` | 3 | 17 | 1,734,381.11 | 37.3580 | -20.8744 (`E01025105`) | 28.7172 | 137.6038 | 672.3937 (`W01002002`) | 0 / 3,028 |
| `mental_health` | 3 | 32 | 356,270.44 | 7.6739 | -5.6223 (`E01025105`) | 5.6985 | 29.4324 | 134.0406 (`W01002002`) | 0 / 3,014 |
| `congestion` | 3 | 32 | 295,915.20 | 6.3739 | -5.9910 (`E01025105`) | 4.6976 | 24.7375 | 122.7310 (`W01002002`) | 1 / 2,988 |
| `road_safety` | 3 | 32 | 267,438.61 | 5.7605 | -5.5145 (`E01025105`) | 4.2858 | 22.0424 | 128.7737 (`W01002002`) | 1 / 2,970 |
| `hassle_costs` | 3 | 32 | 207,315.87 | 4.4655 | -4.8875 (`E01025105`) | 3.2603 | 17.5889 | 75.0728 (`E01017751`) | 1 / 2,964 |
| `road_repairs` | 3 | 32 | 163,476.60 | 3.5212 | -3.8869 (`E01025105`) | 2.5680 | 13.9175 | 64.1279 (`E01000253`) | 1 / 3,015 |
| `diet_change` | 3 | 32 | 148,047.82 | 3.1889 | -2.5884 (`E01025105`) | 2.2606 | 12.9134 | 72.0515 (`W01002002`) | 0 / 2,918 |
| `physical_activity` | 673 | 0 | 129,879.19 | 2.7976 | 0.0000 (`E01000603`) | 1.7590 | 12.7627 | 69.6000 (`W01002002`) | 0 / 3,820 |
| `excess_heat` | 3 | 32 | 74,126.82 | 1.5967 | -1.0709 (`E01025105`) | 1.1273 | 6.5459 | 39.8737 (`W01002002`) | 0 / 2,964 |
| `air_quality` | 3 | 0 | 48,259.41 | 1.0395 | 0.0000 (`S01010206`) | 1.0778 | 1.8710 | 6.7400 (`E01028521`) | 269 / 854 |
| `noise` | 13,005 | 0 | 34,207.75 | 0.7368 | 0.0000 (`E01000654`) | 0.5583 | 2.5408 | 7.6136 (`E01033617`) | 0 / 418 |
| `excess_cold` | 712 | 0 | 8,801.60 | 0.1896 | 0.0000 (`E01000603`) | 0.2014 | 0.4356 | 0.8071 (`S01012030`) | 0 / 48 |
| `dampness` | 793 | 0 | 641.80 | 0.0138 | 0.0000 (`E01000603`) | 0.0117 | 0.0530 | 0.1400 (`W01002002`) | 0 / 2,470 |

- **Notable observations:**
  - `17` areas have negative net `sum` (`16` in England `E01...`, `1` in Northern Ireland `N20001633`; minimum is `E01025105` at `-20.8744`).
  - `32` areas have negative values across the 7 transport/diet/heat/mental-health categories (`mental_health`, `congestion`, `road_safety`, `hassle_costs`, `road_repairs`, `diet_change`, `excess_heat`), while `air_quality`, `physical_activity`, `noise`, `excess_cold`, and `dampness` are strictly `>= 0`.
  - `3` Scottish Data Zones (`S01010206`, `S01010226`, `S01010227`) have `0` across every single column.
  - All distributions are strongly right-skewed (`p98` is typically ~3–5× the median, and `max` is up to ~23× the median).

---

## 3. `uk_areas_simple.geojson` Audit

- **Feature count:** `46,428` (`0` duplicate `small_area` codes).
- **Properties:** `["small_area"]` only (no area name, no Local Authority, no population).
- **CRS & Bounding Box:** No `crs` header (WGS84 lon/lat coordinates): longitude `[-8.6392, 1.7620]`, latitude `[49.8857, 60.8457]`.
- **Geometry types:**
  - `Polygon`: `45,566`
  - `MultiPolygon`: `382`
  - **`NULL` / empty geometry:** **`480`** (`E01: 189`, `S01: 226`, `W01: 10`, `N20: 55`).
  - Total coordinate vertices across non-null geometries: `507,322`.
- **Cause & Impact of `NULL` geometries:** The raw GeoJSON in the repo was previously simplified with `mapshaper` (`2%` retention, per legacy project notes), which collapsed 480 small dense urban polygons into `geometry: null`. Because `areas.bin` needs a valid interior coordinate for every area, those 480 areas **must** receive official centroids from ONS/NRS/NISRA population-weighted centroids or boundary datasets rather than being dropped or placed at `(0, 0)`.

---

## 4. `level2_temporal.json` Audit

- **Structure:** National-level only (no `small_area` dimension). Keys: 11 categories (`air_quality`, `congestion`, `dampness`, `diet_change`, `excess_cold`, `excess_heat`, `hassle_costs`, `noise`, `physical_activity`, `road_repairs`, `road_safety`) + `sum`, each with 26 annual values for `2025..2050`.
- **`mental_health` is missing** from `level2_temporal.json`.
- **Reconciliation against `level1.json`:**
  - For **5 categories** (`air_quality`, `dampness`, `excess_cold`, `noise`, `physical_activity`), the sum across `2025..2050` in `level2_temporal.json` equals `mean(level1[category])` to **12 decimal places** (`ratio = 1.000000000000`). That indicates `level2_temporal.json` holds **national mean annual values per small area** for those 5 categories.
  - For the other **6 categories** (`congestion`, `diet_change`, `excess_heat`, `hassle_costs`, `road_repairs`, `road_safety`) and `sum`, `level2_temporal.json` does **not** reconcile with `level1.json`:
    - `congestion` (`sum = -0.1642` in `level2` vs `l1Mean = +6.3739`; turns negative from `2037` onward).
    - `hassle_costs` (all 26 years negative in `level2`, `sum = -1.5260`, vs `l1Mean = +4.4655`).
    - `road_safety` (`sum = -0.0523` in `level2`, turns negative from `2037`, vs `l1Mean = +5.7605`).
    - `road_repairs` (`sum = -0.0070` in `level2`, turns negative from `2028`, vs `l1Mean = +3.5212`).
    - `diet_change` (`sum = 0.1089` in `level2` vs `l1Mean = +3.1889`).
    - `excess_heat` (`sum = 0.0000024` in `level2` vs `l1Mean = +1.5967`).
    - `sum` (`v2025 = 0.01887`, `v2050 = 0.13913`, `sum = 3.1368` in `level2` vs `l1Mean = 37.3580`).
  - `level2.sum` equals the sum of the 11 present keys in `level2` up to ~`1.3e-5`.
- **Pipeline constraint:** `level2_temporal.json` is strictly national. Time controls in later phases must change **national** figures only and never fake per-area annual changes.

---

## 5. `level3_damage.json` Audit

- **Structure:** National-level only, sampled at 6 five-year steps: `[2025, 2030, 2035, 2040, 2045, 2050]`.
- `by_damage_type`:
  - `health`: `1.2361` (2025) → `9.7493` (2050)
  - `non_health`: `-2.0684` (2025) → `-5.0268` (2050)
- `by_pathway`:
  - `reduced_mortality`: `1.2361` → `8.2420`
  - `society`: `0.0136` → `0.2320`
  - `time_saved`: `-2.0819` → `-7.1849`
  - `nhs`: `4.32e-7` → `0.0352`
  - `qaly`: `3.87e-6` → `0.1748`
- **Reconciliation note:** `health + non_health` (`4.7225` in 2050) does not equal the sum of the 5 `by_pathway` series (`1.4992` in 2050), and the overall scale (`~1–10`) does not match `level1` totals (`1,734,381.11`) or `level2` (`0.139` in 2050).

---

## 6. Excluded Files

- `local_authorities.json`: 10 hardcoded round-number cities (`Birmingham: 125000000`, `Manchester: 112000000`, etc.) — confirmed sample data, do not use.
- `summary_stats.json`: `{"total_areas": 46426, "total_benefits": 5234000000, "avg_benefit_per_area": 112680}` — inconsistent with `level1.json` (`1,734,381.11` / `37.36`), do not use.

---

## 7. Missing / Unconfirmed Items to Ask the User

1. **Exact monetary units of `level1.json`, `level2_temporal.json`, and `level3_damage.json`:**
   - None of the files in `/data-raw` include a unit field.
   - External UK Co-Benefits Atlas documentation typically reports figures in **£ million (`£m`)**, yet summing `level1.json` (`1,734,381.11`) would yield **£1.734 trillion** if interpreted as `£m` (or **£1.734 billion** if in `£ thousands`), whereas `W01002002` has `sum = 672.39`.
   - Meanwhile, in `level2_temporal.json`, 5 categories match `level1` per-area means (`~0.01–2.80`), whereas `level3_damage.json` sits in `~-7.18 to +9.75` (possibly `£ billion` or a subset of interventions).
   - **Temporary policy:** Phase 1 records `unit: "unconfirmed (raw model units)"` in `meta.json` and requests confirmation from the user (e.g. from the source `Level_1.xlsx`, `Level_2.xlsx`, `Level_3.xlsx` headers) before displaying currency labels in Phase 2.
2. **Reason `level2_temporal.json` omits `mental_health` and diverges on 6 categories** (e.g. `hassle_costs` positive in `level1.json` vs all-negative in `level2_temporal.json`): likely reflects how the legacy `extract_data.py` sliced `Level_2.xlsx` / `Level_3.xlsx`.
3. **Original unsimplified shapefile (`small_areas_british_grid.shp`) & attribution credit:** Confirmation of whether the original unsimplified shapefile is available locally and the exact attribution text for the methodology page.

---

## 8. Official Join & Geometry Recovery Summary (Post-Pipeline Verification)

- **Representative interior points (`46,426` areas):**
  - `45,946` computed directly via `polylabel` on `uk_areas_simple.geojson` (`100%` passed winding-independent point-in-polygon verification; `0` PIP fallbacks).
  - `480` areas with `geometry: null` in `uk_areas_simple.geojson` (`E01: 189`, `S01: 226`, `W01: 10`, `N20: 55`) recovered from official ONS, Scottish Government (`DataZoneCent2011`), and NISRA Census 2021 centroids (`0` areas dropped or guessed).
- **Official metadata joins (`46,426` areas):**
  - Names matched: **`46,426 / 46,426` (100%)**
  - Local Authorities matched: **`46,426 / 46,426` (100%)**, spanning **`361`** UK Local Authorities.
  - Population matched (2021 baseline): **`46,426 / 46,426` (100%)**, of which `46,423` have `population > 0` (`max = 9,899` in `E01028521`) and `3` (`S01010206` *Petershill - 04*, `S01010226` *Sighthill - 02*, `S01010227` *Sighthill - 03*) have verified `0` population in NRS Mid-2021 SAPE — matching their exact `0` modelled values across all 13 columns in `level1.json`.
  - Unmatched GeoJSON codes (`N20001080`, `N20001366`) account for `1,884` NI residents excluded from the `46,426` `level1.json` dataset (`1,901,291` matched vs `1,903,175` total NI Census 2021 population).
- **Compressed initial payload (`public/data/`):**
  - `areas.bin`: `1,586.8 KB` raw (`1,232.5 KB` gzip)
  - `meta.json`: `1,500.9 KB` raw (`262.8 KB` gzip)
  - `coastline.topojson`: `47.7 KB` raw (`15.4 KB` gzip)
  - **Total compressed (gzip):** **`1,510.8 KB` (`1.475 MB`)** — under the `< 1.5 MB` target.

---

## 9. Official CO-BENS Verification & Reconciliation (`doi:10.7488/ds/7978`)

Downloaded official `CB7_Model_Run_07_25.csv` (`167.70 MB`, `557,112` data rows = `46,426` areas × `12` rows), `readme.txt`, and `CC BY 4.0` licence from Edinburgh DataShare (`Sudmant & Higgins-Lavery, 2025`).

### 9.1 Official Dataset vs `data-raw/` Findings

1. **Units:** Neither `readme.txt` nor `CB7_Model_Run_07_25.csv` contains a unit label. The official UK net `Total` across all `46,426` areas is `159,789.88` (which aligns with ECCI's published `£160 billion` figure if raw values are `£ million`), whereas `data-raw/level1.json` summed to `1,734,381.11`. Units remain unprinted in public outputs until explicitly confirmed.
2. **Category list & signs (`mental_health` and `hassle_costs`):**
   - Official `CB7_Model_Run_07_25.csv` contains **11 co-benefit/co-cost categories + `Total`** (`Air quality`, `Congestion`, `Dampness`, `Diet change`, `Excess cold`, `Excess heat`, `Hassle costs`, `Noise`, `Physical activity`, `Road repairs`, `Road safety`, `Total`). **`mental_health` does not exist** in the official dataset (`readme.txt` / atlas methods note mental health is excluded from quantitative modelling).
   - **5 categories in `data-raw/level1.json` match the official CSV exactly** across all `46,426` areas (`air_quality`, `physical_activity`, `noise`, `excess_cold`, `dampness`, max diff `<= 1.85e-7`).
   - **The remaining 6 categories + `mental_health` + `sum` in `data-raw/level1.json` disagree sharply:** in `CB7_Model_Run_07_25.csv`, `Hassle costs` is **negative in `46,423` of `46,426` areas** (total `-56,674.01`, `0` positive), `Congestion` is negative in `33,363` areas (`-7,623.78`), `Road safety` is negative in `32,912` areas (`-2,429.88`), and `Road repairs` is negative in `32,697` areas (`-327.17`). In `data-raw/level1.json`, those columns were replaced/perturbed with positive synthetic numbers plus a fabricated `mental_health` column (`+356,270.44`), inflating `sum` ~10.8× (`1,734,381.11` vs `159,789.88`).
3. **`level2_temporal.json` and `level3_damage.json`:**
   - For **10 of 11 categories**, `data-raw/level2_temporal.json` matches the **national per-area annual mean** of `CB7_Model_Run_07_25.csv` (`2025–2050`) to `<= 1.97e-15`. However, `hassle_costs` (and consequently `sum`) diverges (`l2_2025 = -0.03130` vs official mean `-0.02504`; `maxDiff = 0.0127`), so `level2_temporal.json` fails full reconciliation.
   - `level3_damage.json` has no matching columns in `CB7_Model_Run_07_25.csv`, and its `health + non_health` (`+4.72` in 2050) reconciles neither with `CB7` national totals (`7,026.04`) / per-area mean (`0.1513`) nor with its own 5 `by_pathway` sums (`+1.50` in 2050). Both `level2` and `level3` are excluded from `public/data/` outputs.

### 9.2 Official Rebuilt Output Summary (`public/data/`)

- **Total areas in binary:** **`46,428`** (`46,426` with `hasData = 1`; `N20001080` *Botanic_A2* and `N20001366` *Black_Mountain_R4* included with `hasData = 0` → shown as `"No data"`, never `0`).
- **Geometries:** `45,948` `polylabel` points (all passed PIP) + `480` official centroid fallbacks for `null` geometries that were already present in `data-raw/uk_areas_simple.geojson`.
- **Deferred names:** `names` moved to `public/data/names.json` (`131.7 KB` gzip) loaded after initial render; initial payload (`areas.bin` `1,076.5 KB` + `meta.json` `128.0 KB` + `coastline.topojson` `15.4 KB`) is **`1,219.9 KB` (`1.191 MB` gzip)**.
- **Chapter D (Recomputed Per Person, 2021 population baseline):**
  - Scotland: `0.002522` weighted mean (`0.002230` area median; `5,479,900` pop)
  - England: `0.002394` weighted mean (`0.001929` area median; `56,490,056` pop)
  - Wales: `0.002312` weighted mean (`0.001467` area median; `3,107,545` pop)
  - Northern Ireland: `0.001871` weighted mean (`0.001421` area median; `1,901,291` pop over `3,778` modelled areas)
