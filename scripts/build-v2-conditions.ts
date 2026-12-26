import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import Papa from 'papaparse';
import ExcelJS from 'exceljs';
import proj4 from 'proj4';
import {
  VALUE_COLUMNS,
  decodeAreasBinary,
  decodeColumnValues,
  type AreasMeta,
  type ValueColumnKey,
} from '../src/lib/areasCodec';
import {
  ENGLAND_AREA_COUNT,
  computeConditionsLayout,
  decodeConditionsBinary,
  encodeConditionsBinary,
  quantiseUint16,
  type ConditionColumnMeta,
  type ConditionsMeta,
  type EnglandLAConditionSummary,
  type PriorityIssueSpec,
} from '../src/lib/conditionsCodec';
import {
  computeConditionStats,
  computeThirdBreaks,
  evaluatePriorityFinder,
  sortedQuantile,
} from '../src/lib/v2Analysis';

const RAW_DIR = path.resolve('data-raw');
const SOURCES_DIR = path.join(RAW_DIR, 'sources');
const OUT_DIR = path.resolve('public', 'data');
const REFRESH = process.argv.includes('--refresh');

const BNG_PROJ =
  '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs';

async function fetchCachedFile(filename: string, url: string): Promise<string> {
  fs.mkdirSync(SOURCES_DIR, { recursive: true });
  const target = path.join(SOURCES_DIR, filename);
  if (!REFRESH && fs.existsSync(target)) {
    return target;
  }
  console.log(`Downloading ${filename} from ${url}...`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status} downloading ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(target, buf);
  return target;
}

function parsePcmGrid(csvPath: string): Map<string, number> {
  const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/);
  const map = new Map<string, number>();
  for (let i = 6; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const parts = line.split(',');
    const x = Number(parts[1]);
    const y = Number(parts[2]);
    const val = Number(parts[3]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(val)) continue;
    map.set(`${Math.floor(x / 1000)}_${Math.floor(y / 1000)}`, val);
  }
  return map;
}

async function main() {
  const meta = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'meta.json'), 'utf8')) as AreasMeta;
  const names = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'names.json'), 'utf8')) as string[];
  const binBuf = fs.readFileSync(path.join(OUT_DIR, 'areas.bin'));
  const ab = binBuf.buffer.slice(binBuf.byteOffset, binBuf.byteOffset + binBuf.byteLength);
  const decoded = decodeAreasBinary(ab, meta);

  const englandCodes = meta.codes.slice(0, ENGLAND_AREA_COUNT);
  for (let i = 0; i < englandCodes.length; i++) {
    if (!englandCodes[i].startsWith('E01')) {
      throw new Error(`Expected E01 at index ${i}, got ${englandCodes[i]}`);
    }
  }
  for (let i = ENGLAND_AREA_COUNT; i < meta.codes.length; i++) {
    if (meta.codes[i].startsWith('E01')) {
      throw new Error(`Unexpected non-contiguous E01 at index ${i}: ${meta.codes[i]}`);
    }
  }

  // 1. Download / read cached official condition datasets
  const pm25CsvPath = await fetchCachedFile(
    'pcm_pm25_2024.csv',
    'https://uk-air.defra.gov.uk/datastore/pcm/mappm252024g.csv'
  );
  const no2CsvPath = await fetchCachedFile(
    'pcm_no2_2024.csv',
    'https://uk-air.defra.gov.uk/datastore/pcm/mapno22024.csv'
  );
  const iodFile7Path = await fetchCachedFile(
    'iod2025_file7.csv',
    'https://assets.publishing.service.gov.uk/media/691ded56d140bbbaa59a2a7d/File_7_IoD2025_All_Ranks_Scores_Deciles_Population_Denominators.csv'
  );
  const iodFile8Path = await fetchCachedFile(
    'iod2025_file8.xlsx',
    'https://assets.publishing.service.gov.uk/media/691dec012c6b98ecdbc500d4/File_8_IoD2025_Underlying_Indicators.xlsx'
  );
  const fpXlsxPath = await fetchCachedFile(
    'desnz_fuel_poverty_2026_2024_data.xlsx',
    'https://assets.publishing.service.gov.uk/media/6a02febf81a251700a20b42a/fuel-poverty-sub-regional-2026-2024-data-tables.xlsx'
  );

  // 2. Load England centroids (WGS84 -> BNG 1km cell lookup for PCM 2024)
  const centroidRows = JSON.parse(
    fs.readFileSync(path.join(SOURCES_DIR, 'ew_lsoa21_centroids.json'), 'utf8')
  ) as Array<{ LSOA21CD: string; LAT: number; LONG: number }>;
  const centroidMap = new Map(centroidRows.map((c) => [c.LSOA21CD.trim(), c]));

  const pm25Grid = parsePcmGrid(pm25CsvPath);
  const no2Grid = parsePcmGrid(no2CsvPath);

  // 3. Parse IoD25 File 7 (Income score, rank, decile)
  const iod7Text = fs.readFileSync(iodFile7Path, 'utf8');
  const iod7Rows = Papa.parse<Record<string, string>>(iod7Text, {
    header: true,
    skipEmptyLines: true,
  }).data;
  const incomeMap = new Map<string, { scorePct: number; rank: number; decile: number }>();
  for (const r of iod7Rows) {
    const code = r['LSOA code (2021)']?.trim();
    if (!code) continue;
    const score = Number(r['Income Score (rate)']);
    const rank = Number(r['Income Rank (where 1 is most deprived)']);
    const decile = Number(r['Income Decile (where 1 is most deprived 10% of LSOAs)']);
    if (!Number.isFinite(score) || !Number.isFinite(rank) || !Number.isFinite(decile)) {
      throw new Error(`Invalid IoD25 Income fields at ${code}`);
    }
    incomeMap.set(code, { scorePct: score * 100, rank, decile });
  }

  // 4. Parse IoD25 File 8 (Noise pollution: Defra Noise Modelling System >= 55 dB transport only)
  const iod8Wb = new ExcelJS.Workbook();
  await iod8Wb.xlsx.readFile(iodFile8Path);
  const leWs = iod8Wb.getWorksheet('IoD25 Living Env Domain');
  if (!leWs) throw new Error('Missing "IoD25 Living Env Domain" in IoD25 File 8');
  const noiseMap = new Map<string, number>();
  for (let r = 2; r <= leWs.rowCount; r++) {
    const vals = leWs.getRow(r).values;
    if (!Array.isArray(vals)) continue;
    const code = String(vals[1] ?? '').trim();
    if (!code.startsWith('E01')) continue;
    const prop = Number(vals[8]);
    if (!Number.isFinite(prop)) {
      throw new Error(`Invalid Noise pollution value at ${code}`);
    }
    noiseMap.set(code, prop * 100);
  }

  // 5. Parse DESNZ Fuel Poverty Table 4 (2024 data)
  const fpWb = new ExcelJS.Workbook();
  await fpWb.xlsx.readFile(fpXlsxPath);
  const t4 = fpWb.getWorksheet('Table 4');
  if (!t4) throw new Error('Missing "Table 4" in DESNZ Fuel Poverty workbook');
  const fpMap = new Map<string, { hh: number; fpHh: number; pct: number }>();
  for (let r = 4; r <= t4.rowCount; r++) {
    const vals = t4.getRow(r).values;
    if (!Array.isArray(vals)) continue;
    const code = String(vals[1] ?? '').trim();
    if (!code.startsWith('E01')) continue;
    const hh = Number(vals[6]);
    const fpHh = Number(vals[7]);
    const pct = Number(vals[8]);
    if (!Number.isFinite(hh) || !Number.isFinite(fpHh) || !Number.isFinite(pct)) {
      throw new Error(`Invalid DESNZ fuel poverty row at ${code}`);
    }
    fpMap.set(code, { hh, fpHh, pct });
  }

  // 6. Populate aligned arrays for 0..33,754
  const scales = {
    pm25: 0.001,
    no2: 0.001,
    noise_55db: 0.01,
    fuel_poverty: 0.001,
    income_score: 0.002,
  };

  const pm25Raw = new Float64Array(ENGLAND_AREA_COUNT);
  const no2Raw = new Float64Array(ENGLAND_AREA_COUNT);
  const noiseRaw = new Float64Array(ENGLAND_AREA_COUNT);
  const fpRaw = new Float64Array(ENGLAND_AREA_COUNT);
  const fpHouseholds = new Float64Array(ENGLAND_AREA_COUNT);
  const fpFuelPoorHh = new Float64Array(ENGLAND_AREA_COUNT);
  const incRaw = new Float64Array(ENGLAND_AREA_COUNT);

  const pm25Q = new Uint16Array(ENGLAND_AREA_COUNT);
  const no2Q = new Uint16Array(ENGLAND_AREA_COUNT);
  const noise55Q = new Uint16Array(ENGLAND_AREA_COUNT);
  const fuelPovertyQ = new Uint16Array(ENGLAND_AREA_COUNT);
  const incomeScoreQ = new Uint16Array(ENGLAND_AREA_COUNT);
  const incomeRank = new Uint16Array(ENGLAND_AREA_COUNT);
  const incomeDecile = new Uint8Array(ENGLAND_AREA_COUNT);

  for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
    const code = englandCodes[i];
    const cent = centroidMap.get(code);
    if (!cent) throw new Error(`Missing centroid for ${code}`);
    const [e, n] = proj4('EPSG:4326', BNG_PROJ, [cent.LONG, cent.LAT]);
    const cellKey = `${Math.floor(e / 1000)}_${Math.floor(n / 1000)}`;
    const pm = pm25Grid.get(cellKey);
    const no2 = no2Grid.get(cellKey);
    if (pm === undefined || no2 === undefined) {
      throw new Error(`Missing PCM cell ${cellKey} for ${code}`);
    }
    const nz = noiseMap.get(code);
    if (nz === undefined) throw new Error(`Missing IoD25 File 8 noise for ${code}`);
    const fp = fpMap.get(code);
    if (!fp) throw new Error(`Missing DESNZ fuel poverty for ${code}`);
    const inc = incomeMap.get(code);
    if (!inc) throw new Error(`Missing IoD25 File 7 income for ${code}`);

    pm25Raw[i] = pm;
    no2Raw[i] = no2;
    noiseRaw[i] = nz;
    fpRaw[i] = fp.pct;
    fpHouseholds[i] = fp.hh;
    fpFuelPoorHh[i] = fp.fpHh;
    incRaw[i] = inc.scorePct;

    pm25Q[i] = quantiseUint16(pm, scales.pm25);
    no2Q[i] = quantiseUint16(no2, scales.no2);
    noise55Q[i] = quantiseUint16(nz, scales.noise_55db);
    fuelPovertyQ[i] = quantiseUint16(fp.pct, scales.fuel_poverty);
    incomeScoreQ[i] = quantiseUint16(inc.scorePct, scales.income_score);
    incomeRank[i] = inc.rank;
    incomeDecile[i] = inc.decile;

    // Self-check quantisation errors
    if (Math.abs(pm25Q[i] * scales.pm25 - pm) > scales.pm25 * 0.5 + 1e-9) {
      throw new Error(`Quantisation exceeded for PM2.5 at ${code}`);
    }
    if (Math.abs(no2Q[i] * scales.no2 - no2) > scales.no2 * 0.5 + 1e-9) {
      throw new Error(`Quantisation exceeded for NO2 at ${code}`);
    }
    if (Math.abs(noise55Q[i] * scales.noise_55db - nz) > scales.noise_55db * 0.5 + 1e-9) {
      throw new Error(`Quantisation exceeded for noise at ${code}`);
    }
    if (Math.abs(fuelPovertyQ[i] * scales.fuel_poverty - fp.pct) > scales.fuel_poverty * 0.5 + 1e-9) {
      throw new Error(`Quantisation exceeded for fuel_poverty at ${code}`);
    }
    if (Math.abs(incomeScoreQ[i] * scales.income_score - inc.scorePct) > scales.income_score * 0.5 + 1e-9) {
      throw new Error(`Quantisation exceeded for income_score at ${code}`);
    }
  }

  // Encode binary FIRST so every quantile, threshold, count and Combine/Priority comparison
  // runs on the exact decoded Uint16 values shipped to the browser.
  const layout = computeConditionsLayout(ENGLAND_AREA_COUNT);
  const binOut = encodeConditionsBinary(
    {
      englandCount: ENGLAND_AREA_COUNT,
      pm25Q,
      no2Q,
      noise55Q,
      fuelPovertyQ,
      incomeScoreQ,
      incomeRank,
      incomeDecile,
    },
    layout
  );

  const scaffoldCols: ConditionColumnMeta[] = (
    [
      ['pm25', scales.pm25],
      ['no2', scales.no2],
      ['noise_55db', scales.noise_55db],
      ['fuel_poverty', scales.fuel_poverty],
      ['income_score', scales.income_score],
    ] as const
  ).map(([key, scale]) => ({
    key,
    label: '',
    shortLabel: '',
    unit: '',
    scale,
    min: 0,
    p33: 0,
    median: 0,
    topThirdCutoff: 0,
    p90: 0,
    p98: 0,
    max: 0,
    sourceName: '',
    sourceYear: '',
    sourceUrl: '',
    licence: '',
    plainDefinition: '',
    caveat: '',
  }));

  const decodedCond = decodeConditionsBinary(new Uint8Array(binOut).buffer, {
    englandCount: ENGLAND_AREA_COUNT,
    layout,
    columns: scaffoldCols,
  });

  const pmStats = computeConditionStats(decodedCond.pm25);
  const no2Stats = computeConditionStats(decodedCond.no2);
  const noiseStats = computeConditionStats(decodedCond.noise55Pct);
  const fpStats = computeConditionStats(decodedCond.fuelPoverty);
  const incStats = computeConditionStats(decodedCond.incomeScore);

  const columns: ConditionColumnMeta[] = [
    {
      key: 'pm25',
      label: 'Fine particles (PM2.5)',
      shortLabel: 'PM2.5',
      unit: 'µg/m³',
      scale: scales.pm25,
      ...pmStats,
      sourceName: 'Defra Modelled Background Pollution Data (PCM)',
      sourceYear: '2024',
      sourceUrl: 'https://uk-air.defra.gov.uk/data/pcm-data',
      licence: 'OGL v3.0',
      plainDefinition:
        'Tiny airborne particles under 2.5 micrometres across a 1 km square. Shows typical background air, not individual busy kerbsides.',
      caveat:
        'Modelled on 1 km grid squares: 61.7% of English areas share their cell value with a neighbouring area.',
    },
    {
      key: 'no2',
      label: 'Nitrogen dioxide (NO2)',
      shortLabel: 'NO2',
      unit: 'µg/m³',
      scale: scales.no2,
      ...no2Stats,
      sourceName: 'Defra Modelled Background Pollution Data (PCM)',
      sourceYear: '2024',
      sourceUrl: 'https://uk-air.defra.gov.uk/data/pcm-data',
      licence: 'OGL v3.0',
      plainDefinition:
        'Background gas pollution mainly from road traffic and heating across a 1 km square. Roadside spots can sit higher.',
      caveat:
        'Modelled on 1 km grid squares; does not capture street-canyon traffic peaks next to main roads.',
    },
    {
      key: 'noise_55db',
      label: 'Transport noise (55 dB+)',
      shortLabel: 'Noise 55 dB+',
      unit: '% exposed',
      scale: scales.noise_55db,
      ...noiseStats,
      sourceName: 'MHCLG IoD25 File 8 (Defra Noise Modelling System)',
      sourceYear: '2021',
      sourceUrl: 'https://www.gov.uk/government/statistics/english-indices-of-deprivation-2025',
      licence: 'OGL v3.0',
      plainDefinition:
        'Share of residents estimated to live where combined day, evening and night transport sound reaches 55 dB or more. Covers road, rail and aircraft transport noise only.',
      caveat:
        '55 dB cut-off only; covers transport noise only and omits neighbours, nightlife and construction noise.',
    },
    {
      key: 'fuel_poverty',
      label: 'Cold homes (fuel poverty)',
      shortLabel: 'Fuel poverty',
      unit: '% of households',
      scale: scales.fuel_poverty,
      ...fpStats,
      sourceName: 'DESNZ Sub-regional fuel poverty statistics (2026 release)',
      sourceYear: '2024',
      sourceUrl: 'https://www.gov.uk/government/statistics/sub-regional-fuel-poverty-data-2026-2024-data',
      licence: 'OGL v3.0',
      plainDefinition:
        'Estimated share of households living in low-energy-efficiency homes whose remaining income after fuel costs sits below the poverty line.',
      caveat:
        'Official Statistics in Development: reliable for broad area patterns, not comparing small differences between neighbouring areas.',
    },
    {
      key: 'income_score',
      label: 'Low-income households',
      shortLabel: 'Income deprivation',
      unit: '% of residents',
      scale: scales.income_score,
      ...incStats,
      sourceName: 'MHCLG English Indices of Deprivation 2025 (File 7)',
      sourceYear: '2025 (2024 inputs)',
      sourceUrl: 'https://www.gov.uk/government/statistics/english-indices-of-deprivation-2025',
      licence: 'OGL v3.0',
      plainDefinition:
        'Estimated share of people in the neighbourhood receiving low-income or out-of-work support. Used for local context and filtering.',
      caveat:
        'Relative rank within England only; neighbourhood averages can hide wide differences between nearby streets.',
    },
  ];

  // 7. Decode CO-BENS values per person across England (0..33,754) and run shared v2Analysis calculations
  const cobensCache: Partial<Record<ValueColumnKey, Float64Array>> = {};
  const getCobPerPerson = (key: ValueColumnKey): Float64Array => {
    const colIdx = VALUE_COLUMNS.indexOf(key);
    const millions = decodeColumnValues(decoded, meta, colIdx);
    cobensCache[key] = millions;
    const out = new Float64Array(ENGLAND_AREA_COUNT);
    for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
      out[i] =
        decoded.hasData[i] === 1 && decoded.population[i] > 0
          ? (millions[i] * 1_000_000) / decoded.population[i]
          : Number.NaN;
    }
    return out;
  };

  const sumGbp = getCobPerPerson('sum');
  const aqGbp = getCobPerPerson('air_quality');
  const nzGbp = getCobPerPerson('noise');
  const ecGbp = getCobPerPerson('excess_cold');
  const dampGbp = getCobPerPerson('dampness');
  const hassleGbp = getCobPerPerson('hassle_costs');
  const coldDampGbp = new Float64Array(ENGLAND_AREA_COUNT);
  for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
    coldDampGbp[i] = ecGbp[i] + dampGbp[i];
  }

  const aqGainTopThird = computeThirdBreaks(aqGbp, decoded.hasData, ENGLAND_AREA_COUNT)[2];
  const nzGainTopThird = computeThirdBreaks(nzGbp, decoded.hasData, ENGLAND_AREA_COUNT)[2];
  const coldDampTopThird = computeThirdBreaks(coldDampGbp, decoded.hasData, ENGLAND_AREA_COUNT)[2];

  const toPriorityCounts = (res: ReturnType<typeof evaluatePriorityFinder>) => ({
    actFirst: res.groups[0].areas,
    needsOtherMeasures: res.groups[1].areas,
    opportunity: res.groups[2].areas,
    monitor: res.groups[3].areas,
  });

  const airPm25Counts = toPriorityCounts(
    evaluatePriorityFinder(
      'air_pm25',
      pmStats.topThirdCutoff,
      aqGainTopThird,
      decoded,
      meta,
      decodedCond,
      cobensCache
    )
  );
  const airNo2Counts = toPriorityCounts(
    evaluatePriorityFinder(
      'air_no2',
      no2Stats.topThirdCutoff,
      aqGainTopThird,
      decoded,
      meta,
      decodedCond,
      cobensCache
    )
  );
  const noiseCounts = toPriorityCounts(
    evaluatePriorityFinder(
      'noise',
      noiseStats.topThirdCutoff,
      nzGainTopThird,
      decoded,
      meta,
      decodedCond,
      cobensCache
    )
  );
  const coldCounts = toPriorityCounts(
    evaluatePriorityFinder(
      'cold_homes',
      fpStats.topThirdCutoff,
      coldDampTopThird,
      decoded,
      meta,
      decodedCond,
      cobensCache
    )
  );

  const priorityIssues: PriorityIssueSpec[] = [
    {
      id: 'air_pm25',
      label: 'Air (PM2.5)',
      pressureKey: 'pm25',
      pressureLabel: 'Current PM2.5 particles',
      pressureUnit: 'µg/m³',
      pressureTopThird: pmStats.topThirdCutoff,
      gainLabel: 'Air quality gain (2025–2050)',
      gainKeys: ['air_quality'],
      gainTopThirdGbp: aqGainTopThird,
      counts: airPm25Counts,
    },
    {
      id: 'air_no2',
      label: 'Air (NO2)',
      pressureKey: 'no2',
      pressureLabel: 'Current NO2 pollution',
      pressureUnit: 'µg/m³',
      pressureTopThird: no2Stats.topThirdCutoff,
      gainLabel: 'Air quality gain (2025–2050)',
      gainKeys: ['air_quality'],
      gainTopThirdGbp: aqGainTopThird,
      counts: airNo2Counts,
    },
    {
      id: 'noise',
      label: 'Noise',
      pressureKey: 'noise_55db',
      pressureLabel: 'Transport noise (55 dB+)',
      pressureUnit: '% exposed',
      pressureTopThird: noiseStats.topThirdCutoff,
      gainLabel: 'Noise reduction gain (2025–2050)',
      gainKeys: ['noise'],
      gainTopThirdGbp: nzGainTopThird,
      counts: noiseCounts,
    },
    {
      id: 'cold_homes',
      label: 'Cold homes',
      pressureKey: 'fuel_poverty',
      pressureLabel: 'Households in fuel poverty',
      pressureUnit: '% of households',
      pressureTopThird: fpStats.topThirdCutoff,
      gainLabel: 'Excess cold + dampness gain (2025–2050)',
      gainKeys: ['excess_cold', 'dampness'],
      gainTopThirdGbp: coldDampTopThird,
      counts: coldCounts,
    },
  ];

  // 8. Compute England LA rollups & Story numbers
  const laAccum = new Map<
    number,
    {
      count: number;
      popSum: number;
      pmWeighted: number;
      no2Weighted: number;
      noiseWeighted: number;
      incWeighted: number;
      hhSum: number;
      fpHhSum: number;
      deprivedIncomeDecileAreas: number;
    }
  >();

  let engPosNet = 0;
  let engNegNet = 0;
  let engTravelCostCount = 0;
  let worstIdx = 0;
  let bestIdx = 0;
  let overlapAnyTwoTopThird = 0;
  let overlapAllThree = 0;

  for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
    const p = decoded.population[i];
    if (sumGbp[i] > 0) engPosNet++;
    else if (sumGbp[i] < 0) engNegNet++;
    if (hassleGbp[i] < 0) engTravelCostCount++;
    if (sumGbp[i] < sumGbp[worstIdx]) worstIdx = i;
    if (sumGbp[i] > sumGbp[bestIdx]) bestIdx = i;

    const highAir =
      decodedCond.pm25[i] >= pmStats.topThirdCutoff ||
      decodedCond.no2[i] >= no2Stats.topThirdCutoff;
    const highNoise = decodedCond.noise55Pct[i] >= noiseStats.topThirdCutoff;
    const highCold = decodedCond.fuelPoverty[i] >= fpStats.topThirdCutoff;
    const hits = (highAir ? 1 : 0) + (highNoise ? 1 : 0) + (highCold ? 1 : 0);
    if (hits >= 2) overlapAnyTwoTopThird++;
    if (hits === 3) overlapAllThree++;

    const li = decoded.laIdx[i];
    let acc = laAccum.get(li);
    if (!acc) {
      acc = {
        count: 0,
        popSum: 0,
        pmWeighted: 0,
        no2Weighted: 0,
        noiseWeighted: 0,
        incWeighted: 0,
        hhSum: 0,
        fpHhSum: 0,
        deprivedIncomeDecileAreas: 0,
      };
      laAccum.set(li, acc);
    }
    acc.count++;
    acc.popSum += p;
    acc.pmWeighted += pm25Raw[i] * p;
    acc.no2Weighted += no2Raw[i] * p;
    acc.noiseWeighted += noiseRaw[i] * p;
    acc.incWeighted += incRaw[i] * p;
    acc.hhSum += fpHouseholds[i];
    acc.fpHhSum += fpFuelPoorHh[i];
    if (incomeDecile[i] <= 2) acc.deprivedIncomeDecileAreas++;
  }

  const englandLAConditions: EnglandLAConditionSummary[] = [];
  for (const [li, acc] of laAccum) {
    const laMeta = meta.localAuthorities[li];
    englandLAConditions.push({
      code: laMeta.code,
      name: laMeta.name,
      areaCount: acc.count,
      pm25Mean: Number((acc.pmWeighted / acc.popSum).toFixed(2)),
      no2Mean: Number((acc.no2Weighted / acc.popSum).toFixed(2)),
      noise55PctMean: Number((acc.noiseWeighted / acc.popSum).toFixed(1)),
      fuelPovertyPct: Number(((acc.fpHhSum / acc.hhSum) * 100).toFixed(1)),
      incomeScoreMean: Number((acc.incWeighted / acc.popSum).toFixed(1)),
      mostDeprivedIncomeDecileAreas: acc.deprivedIncomeDecileAreas,
    });
  }
  englandLAConditions.sort((a, b) => a.code.localeCompare(b.code));

  const sortedSumEng = Array.from(sumGbp).sort((a, b) => a - b);
  const sortedHassleEng = Array.from(hassleGbp).sort((a, b) => a - b);
  const engCountry = meta.countries[0];

  const storySummary = {
    englandCount: ENGLAND_AREA_COUNT,
    englandPopulation: engCountry.population,
    englandNetMedianGbp: Number(sortedQuantile(sortedSumEng, 0.5).toFixed(0)),
    englandNetTotalBillions: Number((engCountry.totalSum / 1000).toFixed(1)),
    ukNetTotalBillions: Number((meta.columns[0].total / 1000).toFixed(1)),
    englandTravelCostMedianGbp: Number(sortedQuantile(sortedHassleEng, 0.5).toFixed(0)),
    englandPositiveNetSharePct: Number(((engPosNet / ENGLAND_AREA_COUNT) * 100).toFixed(1)),
    englandNegativeNetCount: engNegNet,
    englandTravelCostCount: engTravelCostCount,
    worstNetCostArea: {
      code: englandCodes[worstIdx],
      name: names[worstIdx],
      la: meta.localAuthorities[decoded.laIdx[worstIdx]].name,
      perPersonGbp: Number(sumGbp[worstIdx].toFixed(0)),
    },
    topBenefitArea: {
      code: englandCodes[bestIdx],
      name: names[bestIdx],
      la: meta.localAuthorities[decoded.laIdx[bestIdx]].name,
      perPersonGbp: Number(sumGbp[bestIdx].toFixed(0)),
    },
    airPm25TopThird: pmStats.topThirdCutoff,
    airNo2TopThird: no2Stats.topThirdCutoff,
    noiseTopThirdPct: noiseStats.topThirdCutoff,
    fuelPovertyTopThirdPct: fpStats.topThirdCutoff,
    airGainTopThirdGbp: aqGainTopThird,
    noiseGainTopThirdGbp: nzGainTopThird,
    coldPlusDampGainTopThirdGbp: coldDampTopThird,
    overlapAnyTwoTopThirdCount: overlapAnyTwoTopThird,
    overlapAllThreeCount: overlapAllThree,
    actFirstAirPm25Count: airPm25Counts.actFirst,
    actFirstNoiseCount: noiseCounts.actFirst,
    actFirstColdCount: coldCounts.actFirst,
  };

  const metaOut: ConditionsMeta = {
    version: 1,
    generatedAt: new Date().toISOString(),
    scope: 'England',
    englandCount: ENGLAND_AREA_COUNT,
    nonEnglandMessage: 'Condition data not yet added',
    layout,
    columns,
    priorityIssues,
    englandLAConditions,
    storySummary,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'conditions-en.bin'), binOut);
  fs.writeFileSync(path.join(OUT_DIR, 'conditions-en.json'), JSON.stringify(metaOut));

  const gzBin = zlib.gzipSync(binOut).length;
  const gzJson = zlib.gzipSync(JSON.stringify(metaOut)).length;
  console.log('Generated conditions-en.bin + conditions-en.json:', {
    rawBinBytes: binOut.length,
    gzBinBytes: gzBin,
    gzJsonBytes: gzJson,
    topThirds: priorityIssues.map((p) => ({
      id: p.id,
      pressureTopThird: p.pressureTopThird,
      gainTopThirdGbp: p.gainTopThirdGbp,
      actFirst: p.counts.actFirst,
    })),
    storySummary,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
