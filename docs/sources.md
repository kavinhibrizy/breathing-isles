# Official Data Sources

All geographic names, Local Authority lookups, population counts, recovery centroids for simplified `null` polygons, and UK country coastlines are drawn from official UK statistical agencies. Accessed and cached during Phase 1 on **2026-12-25**.

---

## 1. England & Wales (`E01`, `W01` — LSOA 2021)

- **LSOA (2021) to Local Authority District (2023) Lookup (`LSOA21_LAD23_EW_LU`)**
  - **Publisher:** Office for National Statistics (ONS) Open Geography Portal
  - **URL:** `https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/LSOA21_LAD23_EW_LU/FeatureServer/0`
  - **Licence:** Open Government Licence v3.0 (OGL v3.0)
  - **Fields used:** `LSOA21CD`, `LSOA21NM`, `LAD23CD`, `LAD23NM`

- **LSOA (2021) Boundaries / Interior Centroids (`LSOA_2021_EW_BSC_V4_RUC`)**
  - **Publisher:** Office for National Statistics (ONS) Open Geography Portal
  - **URL:** `https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/LSOA_2021_EW_BSC_V4_RUC/FeatureServer/0`
  - **Licence:** Open Government Licence v3.0 (OGL v3.0)
  - **Fields used:** `LSOA21CD`, `LAT`, `LONG` (used strictly for the `189` `E01` and `10` `W01` areas whose polygons collapsed to `null` during prior 2% mapshaper simplification)

- **Census 2021 Usual Resident Population (`TS001` / `NM_2021_1`)**
  - **Publisher:** Office for National Statistics (ONS) via Nomis
  - **URL:** `https://www.nomisweb.co.uk/api/v01/dataset/NM_2021_1.data.csv?geography=TYPE151&c2021_restype_3=0&measures=20100&select=geography_code,obs_value`
  - **Licence:** Open Government Licence v3.0 (OGL v3.0)
  - **Fields used:** `GEOGRAPHY_CODE`, `OBS_VALUE` (Census 2021 total usual residents)

---

## 2. Scotland (`S01` — Data Zone 2011)

- **2011 Data Zone Lookup (`DataZone2011lookup_2024-12-16.csv`)**
  - **Publisher:** Scottish Government (`data.gov.scot`)
  - **Package metadata:** `https://api.data.gov.scot/api/3/action/package_show?id=2011_data_zone_lookup`
  - **CSV URL:** `https://api.data.gov.scot/resource/20ad5f65-c5c2-407e-8355-7c25bf579e87/download`
  - **Licence:** Open Government Licence v3.0 (OGL v3.0)
  - **Fields used:** `DZ2011_Code`, `DZ2011_Name`, `LA_Code`, `LA_Name`

- **Small Area Population Estimates (`population-estimates-2011-datazone-linked-dataset.csv`)**
  - **Publisher:** National Records of Scotland (NRS) via Scottish Government (`data.gov.scot`)
  - **Package metadata:** `https://api.data.gov.scot/api/3/action/package_show?id=population_estimates_summary__current_geographic_boundaries_`
  - **CSV URL:** `https://api.data.gov.scot/resource/121e4088-dee0-471e-af5e-111540ed558d/download`
  - **Licence:** Open Government Licence v3.0 (OGL v3.0)
  - **Fields used:** `GeographyCode`, `Value` filtered to `GeographyType = "2011 Data Zones"`, `DateCode = "2021"`, `Age = "All"`, `Sex = "All"` (2021 aligned with Census 2021 in England, Wales, and Northern Ireland)

- **2011 Data Zone Centroids (`DataZoneCent2011`)**
  - **Publisher:** Scottish Government Spatial Data (`maps.gov.scot`)
  - **URL:** `https://maps.gov.scot/server/rest/services/ScotGov/StatisticalUnits/MapServer/4`
  - **Licence:** Open Government Licence v3.0 (OGL v3.0)
  - **Fields used:** `datazone`, `easting`, `northing` (British National Grid `EPSG:27700` projected to WGS84 for the `226` `S01` areas with `null` geometry)

---

## 3. Northern Ireland (`N20` — Data Zone 2021)

- **Data Zone and Super Data Zone Lookups v3 (`geography-data-zone-and-super-data-zone-lookups-v3.xlsx`)**
  - **Publisher:** Northern Ireland Statistics and Research Agency (NISRA)
  - **URL:** `https://www.nisra.gov.uk/files/nisra/documents/2025-04/geography-data-zone-and-super-data-zone-lookups-v3.xlsx`
  - **Published:** April 2025
  - **Licence:** Open Government Licence v3.0 (OGL v3.0)
  - **Fields used:** `DZ2021_lookup` sheet (`DZ2021_code`, `DZ2021_name`, `LGD2014_code`, `LGD2014_name`)

- **Census 2021 Usual Resident Population by Data Zone (`DZ21`)**
  - **Publisher:** Northern Ireland Statistics and Research Agency (NISRA) Flexible Table Builder
  - **URL:** `https://build.nisra.gov.uk/en/custom/table.csv?d=PEOPLE&v=DZ21`
  - **Licence:** Open Government Licence v3.0 (OGL v3.0)
  - **Fields used:** `Census 2021 Data Zone Code`, `Count`

- **Census 2021 Population-Weighted Centroids for Data Zones (`census-2021-population-weighted-centroids-data-zone.csv`)**
  - **Publisher:** Northern Ireland Statistics and Research Agency (NISRA)
  - **URL:** `https://www.nisra.gov.uk/system/files/statistics/geography-census-2021-population-weighted-centroids-csv.zip`
  - **Licence:** Open Government Licence v3.0 (OGL v3.0)
  - **Fields used:** `DZ2021_code`, `X`, `Y` (Irish Grid `EPSG:29902` projected to WGS84 for the `55` `N20` areas with `null` geometry)

---

## 4. Reference Coastline (TopoJSON)

- **Countries (December 2022) Boundaries UK BUC (`Countries_December_2022_UK_BUC`)**
  - **Publisher:** Office for National Statistics (ONS) Open Geography Portal
  - **URL:** `https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/Countries_December_2022_UK_BUC/FeatureServer/0`
  - **Licence:** Open Government Licence v3.0 (OGL v3.0)
  - **Attribution required by OGL v3.0:** Contains National Statistics data © Crown copyright and database right 2022–2026; NISRA Census 2021 data © Crown copyright; NRS small area data © Crown copyright.

---

## 5. Primary Climate Co-Benefits Model Data

- **Dataset:** *The Co-Benefits of Reaching Net-Zero in the UK* (`CB7_Model_Run_07_25.csv`, `readme.txt`)
  - **Authors:** Andrew Sudmant and Ruaidhri Higgins-Lavery (Edinburgh Climate Change Institute, University of Edinburgh)
  - **Published:** 2025-07-22 (`doi:10.7488/ds/7978`)
  - **URL:** `https://doi.org/10.7488/ds/7978` (`https://hdl.handle.net/10283/9049`)
  - **Licence:** Creative Commons Attribution 4.0 International (CC BY 4.0 — `https://creativecommons.org/licenses/by/4.0/`)
  - **Citation:** Sudmant, Andrew; Higgins-Lavery, Ruaidhri. (2025). *The Co-Benefits of Reaching Net-Zero in the UK, 2024-2025* [dataset]. University of Edinburgh. Edinburgh Climate Change Institute. `https://doi.org/10.7488/ds/7978`.
  - **Note on units:** `readme.txt` and `CB7_Model_Run_07_25.csv` do not print a unit string; the UK net total (`159,789.88`) corresponds numerically to ECCI's published `£160 billion` headline when raw figures are interpreted in `£ million`. Unit printing remains withheld until explicitly confirmed by the user.


---

## v2 Current Conditions (England First) & Boundary Geometry Sources (`2026-12-26`)

| Dataset | Purpose | Publisher & Vintage | Official URL | Licence | Joined Count |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Defra Modelled Background `PM2.5` (`mappm252024g.csv`)** | Annual mean `PM2.5` (`µg/m³`, `1 km` BNG grid) | Defra / UK-AIR (`2024`) | `https://uk-air.defra.gov.uk/datastore/pcm/mappm252024g.csv` | OGL v3.0 | `33,755 / 33,755` England E01 |
| **Defra Modelled Background `NO2` (`mapno22024.csv`)** | Annual mean `NO2` (`µg/m³`, `1 km` BNG grid) | Defra / UK-AIR (`2024`) | `https://uk-air.defra.gov.uk/datastore/pcm/mapno22024.csv` | OGL v3.0 | `33,755 / 33,755` England E01 |
| **IoD25 File 8 — `Noise pollution` (`IoD25 Living Env Domain`)** | Confirmed in File 8 `Notes` (Row 46): *"The percentage of the population of each LSOA exposed to noise pollution greater than or equal to 55dB Lden... The numerator is the number of residents in each LSOA exposed to combined transport noise above 55 dB Lden. The denominator is the total population of the LSOA in 2021. Shrinkage was applied to this indicator."* | MHCLG & Defra Noise Modelling System (`2021` baseline, pub. `2025-11-17`) | `https://assets.publishing.service.gov.uk/media/691dec012c6b98ecdbc500d4/File_8_IoD2025_Underlying_Indicators.xlsx` | OGL v3.0 | `33,755 / 33,755` England E01 |
| **DESNZ Sub-Regional Fuel Poverty (`2026` release, `Table 4`)** | Cold homes (`%` fuel-poor households on `LSOA 2021`, LILEE) | DESNZ (`2024` modelled data, pub. `2026-05-14`) | `https://assets.publishing.service.gov.uk/media/6a02febf81a251700a20b42a/fuel-poverty-sub-regional-2026-2024-data-tables.xlsx` | OGL v3.0 | `33,755 / 33,755` England E01 |
| **IoD25 File 7 — `Income Domain`** | Low-income context & filter (`Income Score`, `Rank`, `Decile`) | MHCLG (`2025-11-17`) | `https://assets.publishing.service.gov.uk/media/691ded56d140bbbaa59a2a7d/File_7_IoD2025_All_Ranks_Scores_Deciles_Population_Denominators.csv` | OGL v3.0 | `33,755 / 33,755` England E01 |
| **ONS `LSOA_2021_EW_BFE_V10_RUC` (`Layer 3`)** | Full-extent E&W LSOA 2021 vector polygons (`geometryPrecision=5`, `maxAllowableOffset=0.00004` ~4 m) for `areas.pmtiles` (`0` nulls; replaces collapsed `BSC`) | ONS Open Geography Portal | `https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/LSOA_2021_EW_BFE_V10_RUC/FeatureServer/3` | OGL v3.0 | `35,672 / 35,672` (`E01 + W01`) |
| **Scottish Government `SNS_Data_Zone_2011`** | Scotland Data Zone vector polygons for `areas.pmtiles` (`0` nulls) | Scottish Government SpatialData | `https://services1.arcgis.com/etUJqgud3DEym3ls/arcgis/rest/services/SNS_Data_Zone_2011/FeatureServer/0` | OGL v3.0 | `6,976 / 6,976` (`S01`) |
| **NISRA Census 2021 Data Zone GeoJSON** | NI Data Zone vector polygons for `areas.pmtiles` (`0` nulls) | NISRA | `https://www.nisra.gov.uk/files/nisra/publications/geography-dz2021-geojson.zip` | OGL v3.0 | `3,780 / 3,780` (`N20`) |
