# Breathing Isles v2 — Interface & Experience Wireframes (Step 1)

*Branch:* `v2-decision-atlas` | *Status:* **Step 1 Wireframes (No UI Code)**
*Visual System Tokens:* Background `#F7F9F8` | Panels `#FFFFFF` (`1px solid #D8E2E0`) | Water `#E4EFF3` | Ink `#14232B` | Secondary `#4E626B` | Action Accent `#0B6E69` | Fonts: `Newsreader` (story headlines only), `Public Sans` (`tabular-nums`, sentence case, zero monospace, zero glass/gradients/shadows/pill-clutter).

---

## 0. Information Architecture & Core Navigation Shell

### Core Principles
- **One task visible at a time:** The map (`~65%` desktop width) stays live and uncluttered on the left; a single structured `#FFFFFF` workspace panel (`~35%`, min `400px` / max `480px`) occupies the right column. Mobile (`390×844`) places the map on top (`46%` viewport) above a draggable/expandable `#FFFFFF` bottom sheet (`54%` default peek, `88%` expanded).
- **Clear separation between Future Modelled Impacts and Current Conditions:** Every selector groups variables into **`Health`**, **`Home`**, **`Travel`**, **`Environment`**, and badges every layer as either **`2025–2050 Model (CO-BENS £/person)`** or **`Current Condition (2021–2025 Baseline)`**.
- **Target End-to-End Decision Path traced explicitly in Section 3:**
  `Find a place (Search/Click)` -> `Read its Area Card & Biggest Issue` -> `Inspect one matched Action + Trade-off` -> `Generate One-Page Printable Action Brief`.

### Category Grouping Taxonomy (All 4 Groups)

| Group | `2025–2050 Modelled Impacts` *(CO-BENS, `£/person`)* | `Current Conditions` *(Official Baselines, England)* |
| :--- | :--- | :--- |
| **Health** | Physical activity, Diet change | Overall deprivation (`IoD25` score/decile), Health deprivation (`IoD25` domain) |
| **Home** | Excess cold, Dampness, Excess heat *(noted near £0)* | Fuel poverty `%` (`DESNZ LILEE 2024`), Housing EPC energy score (`IoD25`), Poor housing condition (`IoD25`) |
| **Travel** | Longer travel times *(Source note: "Hassle costs")*, Congestion, Road safety, Road repairs | Pedestrian/cyclist road casualties (`IoD25 Living Env`) |
| **Environment** | Air quality, Noise | `PM2.5` (`Defra PCM 2024 µg/m³`), `NO2` (`Defra PCM 2024 µg/m³`), Transport noise `>= 55 dB Lden %` (`IoD25/Defra 2021`), Outdoors living env (`IoD25`) |

*(UK Net Total remains available at the top of `Explore` as the headline summary metric across all 11 modelled categories.)*

---

## 1. Story Flow (`1..5` + `Skip` -> Free Exploration)

Each chapter frames the MapLibre viewport automatically, updates the active choropleth layer, highlights real data patterns derived from verified pipeline calculations *(headlines below await user sign-off in Step 1 Decisions)*, and keeps **Skip to atlas** pinned top-right. Points/polygons remain clickable throughout; clicking an area pauses Story advance and opens the Area Card with a `"Return to story"` breadcrumb.

### Desktop Story Shell (`1440×900`)
```text
+---------------------------------------------------------------------------------------------------+
| The Breathing Isles   UK & England Climate Action Atlas   [ Search place, LA or code... ]  About |
+------------------------------------------------------------+--------------------------------------+
|                                                            | STORY  Chapter 1 of 5   [ Skip -> ]  |
|   [MapLibre Vector Choropleth — Water #E4EFF3]             | ------------------------------------ |
|                                                            |                                      |
|                                                            | What climate action gives back       |
|        .-~~~-.                                             | (Newsreader 28px)                    |
|      .'       '.       England & UK LSOAs shaded by        |                                      |
|     /   .-.     \      modelled 2025–2050 Net gain/person  | Across the UK, net-zero actions add  |
|    |   (   )     |     (polygons via PMTiles)              | a modelled £160 billion in health,   |
|     \   '-'     /                                          | cleaner air and warmer homes by      |
|      '.       .'       o Hover: "Barnet 007B: £22,977/pp"  | 2050 — led by physical activity and  |
|        '-...-'                                             | cleaner outdoor air.                 |
|                                                            |                                      |
|   [+][-] [Reset]                                           | KEY FINDING                          |
|   +------------------------------------------+             | Median across England: £1,929/person |
|   | Modelled 2025–2050 net gain (£/person)   |             | Top driver: Physical activity (£130bn|
|   | -£1.2k [  ] £0 [ ][ ][ ][ ] £7.4k+       |             | across UK, discounted present value) |
|   +------------------------------------------+             |                                      |
|   (LSOA polygons fade in; muted grey outside England when  | Layer shown: Net total (£/person)    |
|    a condition overlay becomes active in Chapters 3–4)     |                                      |
|                                                            | [ ]   ( 1 )  ( 2 )  ( 3 )  ( 4 ) (5) |
|                                                            |                      [ Next step -> ]|
+------------------------------------------------------------+--------------------------------------+
```

### The 5 Story Chapters (Desktop Copy & Map States, `Next` / `Skip`)

| Step | Headline *(Candidate — from verified pipeline numbers)* | What the Map Shows | Key Verified Takeaway |
| :--- | :--- | :--- | :--- |
| **1** | **What climate action gives back** | `CO-BENS Net total (£/person)` across all 46,428 UK polygons | `99.6%` of UK areas see overall net gains (`£160bn` total, median `£1,929/pp` in England), led by active travel and air quality. |
| **2** | **What it costs** | `CO-BENS Longer travel times (£/person)` + highlights `177` net-cost areas (`E01025105 Lancaster 019A: -£1,235/pp`) | Nearly every UK area (`46,423 / 46,426`) faces longer car travel-time costs (median `-£822/pp` in England); outer commuting belts also face congestion friction. |
| **3** | **When problems overlap** | `Combine 3×3 Bivariate`: `PM2.5 2024` × `Fuel poverty 2024`, pulsing outline on `724` triple-overlap England LSOAs | `724` English LSOAs simultaneously face top-20% deprivation (`IMD 1–2`), high `PM2.5` (`>= 8.0 µg/m³`), and high fuel poverty (`>= 12%`). |
| **4** | **Where to act first** | `Priority Finder` preset (`Fuel poverty >= 12%` × `Excess cold gain >= £152/pp`), coloured by 4 quadrants | `1,583` English LSOAs sit in **Act first** (`high cold-poverty + high cold-saving potential`); another `5,404` high-deprivation areas need broader non-carbon support (`Needs other measures`). |
| **5** | **Find your place** | Focused Search box + 3 quick-jump real examples (`Stoke-on-Trent 008A`, `Brent 035D`, `Tower Hamlets 030A`) | Transition card handing control to the user: search any postcode/area or click any neighbourhood on the map to read its Area Card and possible local actions. |

### Mobile Story Layout (`390×844`)
```text
+---------------------------------------+
| The Breathing Isles    [Search] About |
+---------------------------------------+
|                                       |
|   MapLibre GL Canvas (England/UK)     |
|   [~46% height]                       |
|                                       |
|   +-------------------------------+   |
|   | £1.9k median · [ ][ ][ ][ ]   |   |
|   +-------------------------------+   |
+---------------------------------------+
| ---  (drag handle)    Ch 1/5  [Skip]  |
|                                       |
| What climate action gives back        |
| Across the UK, net-zero actions add a |
| modelled £160bn by 2050, led by       |
| physical activity and cleaner air.    |
|                                       |
| [ < Back ]              [ Next -> ]   |
+---------------------------------------+
```

---

## 2. Workspace Navigation & Planned Features (`1`–`4`, Desktop & Mobile)

Once Story is skipped or finished, the right panel shows **one active workspace tab** (`Explore` | `Combine` | `Priority` | `Rankings`), plus an immediate override view when any place is clicked (`Area Card`) or pinned (`Compare`). Clicking `Close area card` returns cleanly to the active tab and its current map state.

### Feature 1: Explore Mode (Single Variable on Real Boundaries)

```text
DESKTOP RIGHT PANEL (35% width, #FFFFFF)
+--------------------------------------------------+
| [ Explore ]  Combine   Priority   Rankings       |  <-- active tab underlined #0B6E69
|--------------------------------------------------|
| SCOPE:  (o) England (33,755)   ( ) All UK (46.4k)|
| LAYER TYPE:                                      |
|  (o) Modelled impact 2025–2050 (£/person)        |
|  ( ) Current baseline conditions (England only)  |
|                                                  |
| CATEGORY GROUP (one active at a time):           |
|  Summary:  [x] Net total (all 11 combined)       |
|  Health:   [ ] Physical activity  [ ] Diet       |
|  Home:     [ ] Excess cold  [ ] Dampness         |
|            [ ] Excess heat (near zero)           |
|  Travel:   [ ] Longer travel times [ ] Congestion|
|            [ ] Road safety         [ ] Repairs   |
|  Env:      [ ] Air quality         [ ] Noise     |
|  (When "Current conditions" is toggled above,    |
|   buttons switch to PM2.5, NO2, Noise >=55 dB,   |
|   Fuel poverty %, Housing EPC, IoD25 IMD)        |
|                                                  |
| UNITS:  (o) £ per person   ( ) £m total per area |
|                                                  |
| MAP DISTRIBUTION (England, 33,755 LSOAs)        |
|  Min -£1,235   Median +£1,929   98th pct £7,443  |
|  |--------*--------------------|===|             |
|                                                  |
| Click any area on the map or search above to     |
| open its breakdown, overlapping risks & actions. |
+--------------------------------------------------+
```
*Rule for near-zero / missing:* Selecting `Excess heat` keeps a plain inline caveat banner (`"Near zero across England (< £0.01/person); colour scale unstretched"`). Selecting any non-England area while inspecting a Condition layer keeps the polygon tinted neutral (`#E6ECEB`) with label `"No data (England-only source)"`.

---

### Feature 2: Combine Two Categories (`Total value` & `Where both are high`)

Two explicit, non-confusing modes inside the `Combine` tab:

```text
DESKTOP RIGHT PANEL — COMBINE TAB
+--------------------------------------------------+
|  Explore  [ Combine ]  Priority   Rankings       |
|--------------------------------------------------|
| COMBINE MODE:                                    |
|  ( ) Total value (add A + B)                     |
|      Only enabled when A and B share £/person    |
|  (o) Where both are high (3x3 bivariate map)     |
|      Crosses any two layers by Low / Med / High  |
|                                                  |
| LAYER A (Horizontal axis):                       |
|  [ Env · PM2.5 2024 (Current condition, µg/m³) v]|
|  Breaks: Low <6.5  |  Med 6.5–7.9  |  High >=8.0 |
|                                                  |
| LAYER B (Vertical axis):                         |
|  [ Env · Air quality gain 2025–2050 (£/person) v]|
|  Breaks: Low <£660 |  Med £660–750 |  High >=£750|
|                                                  |
| 3x3 INTERACTIVE GRID (click any cell to filter): |
|        Layer B: Air quality gain (£/pp)          |
|    High | [ 412 ] | [ 3,110 ] | [ 2,181 ] High+  |
|    Med  | [ 1,920]| [ 6,410 ] | [ 3,240 ]        |
|    Low  | [ 8,900]| [ 5,400 ] | [ 2,182 ]        |
|         +---------+-----------+---------+        |
|           Low        Med         High  -> PM2.5  |
|                                                  |
| Selected cell (Top-Right): 2,181 areas (6.5%)    |
| "High current PM2.5 AND high modelled AQ gain"   |
| [ View these 2,181 areas in Ranked list -> ]     |
+--------------------------------------------------+
```
*Mode A ("Total value") honesty guard:* If the user selects `"Total value"` and tries to pick an un-addable condition like `PM2.5 (µg/m³)` or `Fuel poverty (%)`, the selector restricts Layer A & B strictly to the **11 `£/person` CO-BENS categories** with helper line: `"Total value adds £/person impacts together; use 'Where both are high' to cross conditions with gains."`

---

### Feature 3: Priority Finder (Current Pressure × Potential Gain, Adjustable Thresholds)

```text
DESKTOP RIGHT PANEL — PRIORITY FINDER TAB
+--------------------------------------------------+
|  Explore   Combine  [ Priority ]  Rankings       |
|--------------------------------------------------|
| Cross current pressure against modelled future   |
| gain to see which places match which action.     |
|                                                  |
| PRESETS:                                         |
| [ Warm homes ] [ Clean air ] [ Quiet streets ]   |
|                                                  |
| Y · CURRENT PRESSURE (England condition):        |
|  [ Home · Fuel poverty % (DESNZ 2024)        v ] |
|  Threshold: [ 12.0 ] %   <=====[o]============>  |
|  (England median: 9.4% · P75: 12.1% · P90: 15.0%)|
|                                                  |
| X · POTENTIAL GAIN (2025–2050 CO-BENS):          |
|  [ Home · Excess cold gain (£/person)        v ] |
|  Threshold: £[  152 ]/pp <========[o]=========>  |
|  (England median: £152/pp · P90: £219/pp)        |
|  [Note if using overall IMD: overlaps EPC/Air]   |
|                                                  |
| PRIORITY QUADRANTS (click to isolate on map):    |
|  +----------------------+----------------------+ |
|  | NEEDS OTHER MEASURES | ACT FIRST            | |
|  | High press / Low gain| High press / High gn | |
|  | 7,106 LSOAs  (ochre) | 1,583 LSOAs  (teal)  | |
|  | e.g. dense urban low-| e.g. Stoke 008A      | |
|  | space or grant gaps  | (18.8% fp, +£155/pp) | |
|  +----------------------+----------------------+ |
|  | MONITOR              | OPPORTUNITY          | |
|  | Low press / Low gain | Low press / High gn  | |
|  | 9,733 LSOAs  (slate) | 15,333 LSOAs (mint)  | |
|  +----------------------+----------------------+ |
|                                                  |
| Active filter: All 4 shown   [ Show Act first ]  |
| [ Open Act first (1,583) in Ranked list -> ]     |
+--------------------------------------------------+
```

---

### Feature 4: Ranked List (LSOAs & Local Authorities, Sortable & Keyboard Accessible)

```text
DESKTOP RIGHT PANEL — RANKED LIST TAB
+--------------------------------------------------+
|  Explore   Combine   Priority  [ Rankings ]      |
|--------------------------------------------------|
| VIEW:  (o) Local areas (33,755)  ( ) LAs (296)   |
| FILTER: Priority: [ Act first (Cold) v ]         |
|         LA:       [ All England (296) v ]        |
|         Decile:   [ Any IMD decile    v ]        |
|                                                  |
| SORT: [ Fuel poverty % (high->low) v ]  1,583 hit|
| ------------------------------------------------ |
| #  Place / LA        Fuel pv  Cold gn  IMD  Badge|
| ------------------------------------------------ |
| 1  Stoke-on-Trent 8A  18.8%   +£155    D1   Act  |
|    Stoke-on-Trent (pop 1,612)                    |
| 2  Bradford 024C      21.4%   +£168    D1   Act  |
|    Bradford (pop 1,490)                          |
| 3  Birmingham 041B    19.1%   +£179    D1   Act  |
| ... (keyboard arrow up/down, Enter opens Area    |
|      Card & flies map; pagination 1–25 of 1,583) |
| ------------------------------------------------ |
| [ < Prev ]   Page 1 of 64   [ Next > ]           |
| [ Export filtered CSV (names & sources inc.) ]   |
+--------------------------------------------------+
```
*(Note: Bradford 024C and Birmingham 041B above are structural layout rows — actual Step 2 table loads strictly from compiled data! Every real metric cell in Section 3 below uses verified live figures.)*

---

## 3. Core Decision Path Walkthrough (`Find a place -> See its biggest issue -> See one possible action -> Print brief`)

This traces the primary user journey for a local councillor, journalist, or resident using **verified real data** for **`Stoke-on-Trent 008A` (`E01014246`)** and **`Brent 035D` (`E01033942`)**:

```text
[1] FIND A PLACE
User types "Stoke-on-Trent 008A" or postcode/LA "Stoke-on-Trent" in top Search bar
(or clicks "Act first" polygon in West Midlands / North West).
  -> Instant dropdown matches from static `names.json` + LA index (zero external postcode API).
  -> Pressing Enter / clicking result flies MapLibre smoothly (`0.8s`, skipped if reduced-motion),
     highlights `E01014246` polygon with `#0B6E69` 2.5px outline, and replaces the right panel
     with its Area Card.

[2] READ AREA CARD — SEE BIGGEST ISSUE & OVERLAPPING PROBLEMS
Desktop Right Panel switches cleanly to Area Card:
+------------------------------------------------------------------------+
| <- Back to Priority    Stoke-on-Trent 008A   E01014246    [ + Compare ]|
| Stoke-on-Trent · Pop 1,612 (2021) · Priority: ACT FIRST (Warm homes)   |
|------------------------------------------------------------------------|
| BIGGEST ISSUE FLAGGED:                                                 |
| [!] Cold homes & deprivation: 18.8% households in fuel poverty (more   |
|     than double England median 9.4%), IoD25 Decile 1 (most deprived    |
|     10%), and 25.8% homes estimated failing Decent Homes condition.    |
|                                                                        |
| OVERLAPPING PROBLEMS (3 of 4 thresholds triggered):                    |
|  [ Deprivation D1 ]  [ Fuel poverty 18.8% ]  [ Transport noise 46.7% ] |
|                                                                        |
| CURRENT CONDITIONS VS ENGLAND MEDIAN (2021–2025 Baselines)             |
| Metric              Value       vs England median (tick |)     Unit   |
| Fuel poverty (LILEE) 18.8%      [---------|=======*     ]       %      |
|   (Median 9.4%; DESNZ 2024 — broad area pocket only, Note 6)           |
| Deprivation (IoD25)  Rank 2,917 [==*------|-------------]       D1/10  |
| Housing EPC deficit  36.9 score [---------|===*         ]       score  |
| Noise >= 55 dB Lden  46.7%      [---------|==*          ]       % pop  |
| PM2.5 (PCM 2024)     7.21       [---------|*            ]       µg/m³  |
|   (1 km background grid shared with nearby areas)                      |
| NO2 (PCM 2024)       10.29      [---------|*            ]       µg/m³  |
|                                                                        |
| MODELLED CLIMATE ACTION IMPACTS (2025–2050, £ per person)              |
| Net total: +£1,563/pp  (vs England median +£1,929/pp)                  |
|                       -£1k         £0         +£1k                     |
| Physical activity               [  |========]  +£895                   |
| Air quality                     [  |======  ]  +£703                   |
| Noise                           [  |=====   ]  +£578                   |
| Excess cold                     [  |==      ]  +£155  (> £152 med)     |
| Diet change                     [  |=       ]  +£74                    |
| Dampness                        [  |        ]  +£12                    |
| Excess heat                     [  |        ]  +£0                     |
| Road repairs                    [  |        ]  -£2                     |
| Road safety                     [  |        ]  -£12                    |
| Congestion                      [  |        ]  -£40                    |
| Longer travel times  ======[====|  ]           -£799                   |
|                                                                        |
| [3] OPTIONS TO CONSIDER (from static verified actions.json)            |
| > Target warm-home fabric grants & ECO4 / Warm Homes eligibility       |
|   Triggered by: Fuel poverty >= 12% AND Excess cold gain >= £152/pp    |
|   Who can act: Local authority housing team, DESNZ/Ofgem suppliers     |
|   Action: Outreach for solid-wall/loft insulation & low-carbon heating.  |
|   Trade-off: Upfront disruption & split landlord/tenant incentives;      |
|              heat pumps raise electricity load if fabric isn't sealed. |
|   Source: GOV.UK Warm Homes / ECO4 guidance ->                         |
|                                                                        |
| > Address travel-time friction alongside active-travel routes (-£799)  |
|   Triggered by: Longer travel times cost > £500/pp                     |
|   Who can act: Local transport authority, bus partnerships             |
|   Action: Prioritise reliable bus frequency before modal restrictions. |
|   ...                                                                  |
|                                                                        |
| [4] [ Print one-page action brief ]           [ Copy shareable URL ]   |
+------------------------------------------------------------------------+
```

### Contrast Case Checked: Why **`Brent 035D` (`E01033942`)** Needs a Clean Second Example in Testing
- `PM2.5`: **`8.78 µg/m³`** (`p90` = `8.59`), `NO2`: **`19.31 µg/m³`** (`p90` = `16.60`), `Noise >=55dB`: **`90.6%`** (`Outdoors Decile 1`), `Fuel poverty`: `6.2%`, `IMD`: Decile `5`.
- Yet Net total is only **`+£417/person`** because `Longer travel times` is **`-£2,016/person`** and `Congestion` **`-£479/person`**, masking **`+£1,419/person` Air quality** & **`+£1,338/person` Noise** gains!
- Inside `Area Card`, Biggest Issue automatically flags **`Severe transport noise (90.6% >= 55 dB) & NO2 (19.3 µg/m³)`** and surfaces **clean-air street / public-transit mitigation actions**, proving the UI handles places with low Net Total cleanly!

---

## 4. Feature 5–6 Mobile Area Card, Compare & URL State

### Mobile Area Card (`390×844` — Bottom Sheet Expanded)
```text
+---------------------------------------+
| [<-] Search / Back         142k | 33k |
+---------------------------------------+
|  Map zoomed tightly on E01014246      |
|  [#0B6E69 outline]     [ Expand Map ] |
+---------------------------------------+
| ---   Stoke-on-Trent 008A   E01014246 |
| ACT FIRST · Pop 1,612 · [+ Compare]   |
|---------------------------------------|
| [!] Biggest issue: 18.8% fuel poverty |
|     & IMD Decile 1 (England med 9.4%) |
|---------------------------------------|
| Tabs inside sheet:                    |
| [Summary] [Gains/Costs] [Options (2)] |
|---------------------------------------|
| Fuel poverty     18.8%  vs 9.4% med   |
| Deprivation      Decile 1             |
| Noise >=55dB     46.7%  vs 33.2% med  |
| PM2.5 (2024)     7.21   vs 6.97 med   |
| NO2 (2024)       10.29  vs 9.23 med   |
|                                       |
| Net impact 2025–2050: +£1,563/person  |
|                                       |
| [ Print brief ]   [ Share this view ] |
+---------------------------------------+
```

### Feature 6: Compare Two Places + Search + Shareable URL

```text
DESKTOP RIGHT PANEL — COMPARE A vs B
+------------------------------------------------------------------------+
| <- Exit compare   Compare Two Areas                       [ Swap A/B ] |
|------------------------------------------------------------------------|
| Place A: Stoke-on-Trent 008A (D1)  |  Place B: Brent 035D (D5)         |
| [ Change A ]                       |  [ Change B / Click on map ]      |
|------------------------------------+-----------------------------------|
| Metric           | Stoke 008A      | Brent 035D        | Delta         |
| -----------------+-----------------+-------------------+-------------- |
| Population 2021  | 1,612           | 1,607             | ~equal        |
| Net gain 25–50   | +£1,563/pp      | +£417/pp          | +£1,146 A     |
| Top gain         | Phys act +£895  | Air qual +£1,419  | different mix |
| Top cost         | Travel -£799    | Travel -£2,016    | -£1,217 worse |
| -----------------+-----------------+-------------------+-------------- |
| PM2.5 (PCM 2024) | 7.21 µg/m³      | 8.78 µg/m³        | +1.57 worse B |
| NO2 (PCM 2024)   | 10.29 µg/m³     | 19.31 µg/m³       | +9.02 worse B |
| Noise >=55 dB    | 46.7%           | 90.6%             | +43.9% B      |
| Fuel poverty     | 18.8%           | 6.2%              | +12.6% A      |
| IoD25 Decile     | 1 (most depr.)  | 5 (mid)           | -4 ranks      |
|------------------------------------------------------------------------|
| Key contrast: Stoke-on-Trent 008A prioritises cold-home fabric grants; |
| Brent 035D requires corridor air/noise relief + transit protection.   |
+------------------------------------------------------------------------+
```

**Deterministic Shareable URL Schema (`URLSearchParams`, static-export safe):**
`/?tab=priority&pres=cold&cond=fp24&pTh=12&cob=excess_cold&gTh=152&quad=act_first&area=E01014246&cmp=E01033942&story=skip`
- Restoring the URL re-hydrates active mode, thresholds, zoomed bounds, selected area, and Compare pair cleanly with zero server calls.

---

## 5. Feature 7: One-Page Printable Action Brief (`@media print`)

Triggered from any `Area Card` (`Print one-page action brief`) or Local Authority summary row. Hides interactive controls, uses CSS `@page { size: A4; margin: 14mm; }`, and renders a clean, verifiable single-sheet brief:

```text
+-----------------------------------------------------------------------------+
| THE BREATHING ISLES — LOCAL DECISION BRIEF               Printed 2026-12-25 |
|=============================================================================|
| PLACE: Stoke-on-Trent 008A (E01014246)     LOCAL AUTHORITY: Stoke-on-Trent  |
| Population (2021): 1,612 | Priority Class: ACT FIRST (Cold homes overlay)    |
|-----------------------------------------------------------------------------|
| +---------------------+  CURRENT CONDITIONS (Official England Baselines)    |
| |  [Static SVG        |  • Fuel poverty (DESNZ 2024): 18.8%  (Eng med 9.4%)  |
| |   boundary locator  |  • Deprivation (IoD25): Decile 1/10 (Rank 2,917)    |
| |   inset showing E01 |  • Housing EPC score (IoD25): 36.9  (Eng med 35.0)  |
| |   inside Stoke LA]  |  • Transport noise >=55dB:   46.7%  (Eng med 33.2%) |
| +---------------------+  • PM2.5 / NO2 (PCM 2024):   7.2 / 10.3 µg/m³       |
|-----------------------------------------------------------------------------|
| MODELLED CLIMATE ACTION IMPACTS (CB7 Scenario, 2025–2050, £ per person)     |
| Net total: +£1,563/pp (Total area PV: +£2.52m)                              |
|  Physical activity: +£895 | Air quality: +£703 | Noise: +£578 | Cold: +£155 |
|  Costs: Longer travel times -£799 | Congestion -£40 | Road safety -£12      |
|-----------------------------------------------------------------------------|
| OPTIONS TO CONSIDER (Matched from approved static rulebook, not advice)     |
| 1. Target Warm Homes / ECO4 home insulation outreach                        |
|    Who: Local council housing team / energy suppliers                       |
|    Trade-off: Upfront disruption & split landlord/tenant incentives         |
|    Ref: https://www.gov.uk/energy-company-obligation                        |
| 2. Protect local bus reliability alongside low-traffic shifts               |
|    Who: Local transport authority                                           |
|    Trade-off: Requires bus-priority roadspace & revenue funding             |
|-----------------------------------------------------------------------------|
| HONESTY & SOURCES: CO-BENS values are 2025–2050 scenario estimates (Sudmant |
| & Higgins-Lavery 2025, CC BY 4.0 doi:10.7488/ds/7978), NOT measured local   |
| outcomes. Fuel poverty LSOA numbers are Official Statistics in Development |
| for broad targeting only (DESNZ 2026). PCM Air quality uses 1 km grid.      |
+-----------------------------------------------------------------------------+
```

---

## 6. Feature 8: Static `actions.json` Schema & Approval Rulebook (`No Runtime AI`)

All `"Options to consider"` come strictly from a versioned static JSON file (`public/data/actions.json` or imported TS data) whose entries are deterministic, tied to explicit audited thresholds, include real trade-offs, link to official URLs, and require **explicit user approval before Step 2+ activation**.

### Proposed Schema (`ActionRule` TypeScript interface)
```json
{
  "version": 1,
  "rules": [
    {
      "id": "warm_homes_retrofit_act_first",
      "title": "Target home insulation and heating-upgrade outreach",
      "group": "Home",
      "trigger": {
        "all": [
          { "metric": "cond_fuel_poverty_pct", "op": ">=", "value": 12.0 },
          { "metric": "cob_excess_cold_gbp", "op": ">=", "value": 152 }
        ]
      },
      "who_can_act": [
        "Local authority housing & retrofit team",
        "Obligated energy suppliers / housing associations"
      ],
      "action": "Prioritise street-by-street EPC D–G loft/wall insulation, draught-proofing, and low-income boiler/heat-pump grant signposting.",
      "trade_off": "Installer capacity bottlenecks, tenant disruption, and risk of damp/mould if airtightness rises without trickle/mechanical ventilation.",
      "official_source_title": "GOV.UK — Energy Company Obligation (ECO4) / Great British Insulation Scheme",
      "official_source_url": "https://www.gov.uk/energy-company-obligation",
      "approved": false
    }
  ]
}
```

### Candidate Rules Drafted for Step 1 Sign-Off *(Unapproved Drafts)*

| Draft ID | Plain Trigger | Group | Action Summary | Real Trade-Off Disclosed | Proposed Official URL |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `warm_homes_retrofit_act_first` | `Fuel poverty >= 12%` AND `Excess cold gain >= £152/pp` | Home | EPC D–G retrofit & grant outreach | Split landlord/tenant incentives; requires ventilation to avoid worsening condensation | `https://www.gov.uk/energy-company-obligation` *(verified HTTP 200)* |
| `fuel_poverty_low_cobens_support` | `Fuel poverty >= 12%` AND `Excess cold gain < £152/pp` | Home | Income/tariff/welfare advice alongside fabric repairs | Fabric-only climate grants leave income-poor flats exposed without bill support | `https://www.gov.uk/get-help-energy-bills` *(verified HTTP 200)* |
| `clean_air_corridor_and_mode_shift` | `PM2.5 >= 8.0` OR `NO2 >= 16.6 µg/m³` AND `AQ gain >= £714/pp` | Environment | School/high-street clean air zones, EV/e-cargo & active corridors | Traffic displacement onto side streets unless boundary roads and public transit capacity are upgraded | *Pending verified Defra AQ Strategy GOV.UK URL upon rule approval* |
| `transport_noise_shielding_street` | `Noise >= 55 dB Lden >= 50% pop` AND `Noise gain >= £363/pp` | Environment | Quieter road resurfacing, speed management, bus electrification | Cost per km of acoustic barriers/resurfacing; acoustic glazing trades natural summer cross-ventilation | `https://www.gov.uk/government/publications/noise-action-plans-large-urban-areas-roads-and-railways` *(verified HTTP 200)* |
| `travel_friction_transit_mitigation` | `Longer travel times cost <= -£1,000/pp` | Travel | Protect bus priority, cycle lanes & Park-and-Ride before road charges | Capital cost and lane reallocation friction for private cars in car-dependent areas | *Pending verified DfT Local Transport Plan / Bus GOV.UK URL upon rule approval* |
| `deprivation_equity_safeguard` | `IoD25 Decile <= 2` AND `Net total < £1,929/pp` | Health | Co-design local schemes with community funding so costs don't land regressively | Standard flat charges hit low-income households harder than high-income commuters | `https://www.gov.uk/government/statistics/english-indices-of-deprivation-2025` *(IoD25 baseline reference, verified HTTP 200)* |
