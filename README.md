# The Breathing Isles

An interactive decision atlas combining current local conditions in England with modelled UK climate-action benefits and costs for 2025–2050. Built as a static Next.js export with MapLibre GL, PMTiles vector boundaries, and zero API keys or runtime backend.

## What it includes

- **Start screen & 3D diorama**: Entry questions (**Where is it both noisy and polluted?**, **Where should cold homes be fixed first?**, **What can be done where I live?**), **Take the 2-minute tour**, and **Explore the map**, paired with a lazy-loaded Three.js terrain and ocean preview.
- **Explore**: Switch between UK-wide 2025–2050 modelled benefits/costs (five equal fifths, per person or per area) and England current condition baselines (lowest, middle, and highest thirds), with an IoD25 income context filter.
- **Combine**: Cross any two layers in **Where both are high** (interactive 3×3 bivariate grid with axis labels, hover previews, and Top 10 list) or add two 2025–2050 money layers in **Total value**.
- **Priority**: England-only **Act first / Needs other measures / Opportunity / Monitor** finder for PM2.5, NO2, transport noise (55 dB+), and cold homes (fuel poverty against excess cold + dampness combined), with adjustable **what counts as high** thresholds and resident counts.
- **Guided 2-minute tour**: Five data-driven chapters with persistent **Back**, **Skip**, and **Next** controls, an overlapping-pressures map, and a tilted 3D `fill-extrusion` view on **Where to act first**.
- **Compare**: Side-by-side comparison of any two neighbourhoods or local authorities per person, flagging differences too small to matter.
- **Area Card & A4 Printable Brief**: Two-line summary lead, condition comparisons, 11-row 2025–2050 breakdown, verified GOV.UK / Defra / Active Travel England options with last-checked dates, and a single-page A4 print layout (`Print A4 brief`).

## Data & honesty notes

- **Modelled 2025–2050 impacts (all UK):** Sudmant & Higgins-Lavery (2025), *The Co-Benefits of Reaching Net-Zero*, CC BY 4.0, [doi:10.7488/ds/7978](https://doi.org/10.7488/ds/7978), linked to ONS, NRS, and NISRA 2021 population data. Values are discounted present values in 2025 money; `£ million` is inferred from the UK net total matching the published £160bn figure. Two Northern Ireland zones (`N20001080`, `N20001366`) have no modelled row and display **No data**.
- **Current conditions (England only):** Defra PCM background PM2.5 and NO2 (2024, 1 km grid), MHCLG IoD25 File 8 transport noise (2021, 55 dB+ transport noise only), DESNZ sub-regional fuel poverty (2024), and MHCLG IoD25 File 7 income context (2025). Wales, Scotland, and Northern Ireland retain all 2025–2050 values and display **Condition data not yet added**. Heat hazard is omitted (no open England-wide small-area dataset; modelled excess heat benefit is under £0.01 per person).
- **Boundaries:** Official ONS Dec 2021 LSOA (`BFE_V10_RUC`), Scottish Government 2011 Data Zone, and NISRA Census 2021 Data Zone polygons compiled to `public/data/areas.pmtiles` (`46,428` polygons, `0` null geometries).
- **Policy options:** `public/data/actions.json` holds rules verified directly against official pages (`Warm Homes: Local Grant`, `Help with your energy bills`, `Air quality strategy`, `Noise action plans`, `Active Travel England`, and `Bus Service Improvement Plans`).

## Local development

Requires Node.js 20+. No environment variables or API keys are needed.

```bash
npm install
npm run dev
```

## Verification & static build

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

`npm run build` exports the static site to `out/`. Local-only raw source reconciliation (`npm run test:raw`) and data rebuild scripts (`npm run build:data`, `npm run build:conditions`, `npm run build:pmtiles`) use files in gitignored `data-raw/` and are not required for deployment.
