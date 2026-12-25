import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { execSync } from 'node:child_process';
import polylabel from 'polylabel';
import proj4 from 'proj4';
import Papa from 'papaparse';
import ExcelJS from 'exceljs';
import { topology } from 'topojson-server';
import { presimplify, simplify, quantile as topoQuantile } from 'topojson-simplify';
import { merge as topoMerge, quantize as topoQuantize } from 'topojson-client';
import type * as GeoJSON from 'geojson';
import type * as TopoJSON from 'topojson-specification';
import {
  COLUMN_LABELS,
  COLUMN_SOURCE_NOTES,
  CSV_TO_COLUMN_KEY,
  MISSING_LA_INDEX,
  VALUE_COLUMNS,
  computeBinaryLayout,
  createUKTransverseMercator,
  encodeAreasBinary,
  projectLonLatToNormalized,
  quantiseInt16,
  type AreasMeta,
  type CityAnchor,
  type ColumnMeta,
  type CountrySummary,
  type LocalAuthoritySummary,
  type ProjectionParams,
  type ValueColumnKey,
} from '../src/lib/areasCodec';

const RAW_DIR = path.resolve('data-raw');
const OFFICIAL_CSV_PATH = path.join(RAW_DIR, 'official', 'CB7_Model_Run_07_25.csv');
const SOURCES_DIR = path.join(RAW_DIR, 'sources');
const OUT_DIR = path.resolve('public', 'data');

const BNG_PROJ =
  '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs';
const IRISH_PROJ =
  '+proj=tmerc +lat_0=53.5 +lon_0=-8 +k=1.000035 +x_0=200000 +y_0=250000 +ellps=mod_airy +towgs84=482.5,-130.6,564.6,-1.042,-0.214,-0.631,8.15 +units=m +no_defs';

const REFRESH = process.argv.includes('--refresh');

type OfficialAreaRecord = Record<ValueColumnKey, number>;

interface AreaMetadataRow {
  name: string;
  laCode: string | null;
  laName: string | null;
  population: number | null;
  officialLonLat: [number, number] | null;
}

const CITY_WGS84: Array<{ name: string; lon: number; lat: number; zoomDistance: number }> = [
  { name: 'London', lon: -0.1276, lat: 51.5072, zoomDistance: 0.24 },
  { name: 'Manchester', lon: -2.2426, lat: 53.4808, zoomDistance: 0.22 },
  { name: 'Birmingham', lon: -1.8904, lat: 52.4862, zoomDistance: 0.22 },
  { name: 'Glasgow', lon: -4.2518, lat: 55.8642, zoomDistance: 0.22 },
  { name: 'Cardiff', lon: -3.1791, lat: 51.4816, zoomDistance: 0.22 },
  { name: 'Belfast', lon: -5.9301, lat: 54.5973, zoomDistance: 0.22 },
];

async function fetchBufferCached(filename: string, url: string): Promise<Buffer> {
  fs.mkdirSync(SOURCES_DIR, { recursive: true });
  const target = path.join(SOURCES_DIR, filename);
  if (!REFRESH && fs.existsSync(target)) {
    return fs.readFileSync(target);
  }
  console.log(`Downloading ${filename} from ${url}...`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(target, buf);
  return buf;
}

async function fetchTextCached(filename: string, url: string): Promise<string> {
  const buf = await fetchBufferCached(filename, url);
  return buf.toString('utf8');
}

async function fetchArcGISAllCached<T>(
  filename: string,
  baseUrl: string,
  outFields: string
): Promise<T[]> {
  fs.mkdirSync(SOURCES_DIR, { recursive: true });
  const target = path.join(SOURCES_DIR, filename);
  if (!REFRESH && fs.existsSync(target)) {
    return JSON.parse(fs.readFileSync(target, 'utf8')) as T[];
  }
  console.log(`Paginating ArcGIS ${filename} from ${baseUrl}...`);
  const rows: T[] = [];
  let offset = 0;
  const pageSize = 2000;
  while (true) {
    const url = `${baseUrl}/query?where=1%3D1&outFields=${encodeURIComponent(
      outFields
    )}&returnGeometry=false&resultOffset=${offset}&resultRecordCount=${pageSize}&f=json`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`ArcGIS ${res.status} at offset ${offset}: ${url}`);
    const j = (await res.json()) as {
      error?: unknown;
      exceededTransferLimit?: boolean;
      features?: Array<{ attributes: T }>;
    };
    if (j.error) throw new Error(JSON.stringify(j.error));
    const features = j.features ?? [];
    for (const f of features) rows.push(f.attributes);
    if (!j.exceededTransferLimit && features.length < pageSize) break;
    if (features.length === 0) break;
    offset += features.length;
  }
  fs.writeFileSync(target, JSON.stringify(rows));
  return rows;
}

function parseCsvRows<T extends Record<string, string>>(text: string): T[] {
  const parsed = Papa.parse<T>(text, { header: true, skipEmptyLines: true });
  return parsed.data;
}

function ringAbsArea(ring: number[][]): number {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return Math.abs(area) * 0.5;
}

function pointInRing(pt: [number, number], ring: number[][]): boolean {
  const [px, py] = pt;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersects = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygonRings(pt: [number, number], rings: number[][][]): boolean {
  if (rings.length === 0 || !pointInRing(pt, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(pt, rings[i])) return false;
  }
  return true;
}

function pointInGeoGeometry(
  pt: [number, number],
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon
): boolean {
  if (geometry.type === 'Polygon') {
    return pointInPolygonRings(pt, geometry.coordinates);
  }
  return geometry.coordinates.some((poly) => pointInPolygonRings(pt, poly));
}

function computePolygonRepresentativePoint(
  geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon
): [number, number] {
  let rings: number[][][];
  if (geometry.type === 'Polygon') {
    rings = geometry.coordinates;
  } else {
    let bestIdx = 0;
    let bestArea = -1;
    for (let i = 0; i < geometry.coordinates.length; i++) {
      const part = geometry.coordinates[i];
      const a = part.length > 0 ? ringAbsArea(part[0]) : 0;
      if (a > bestArea) {
        bestArea = a;
        bestIdx = i;
      }
    }
    rings = geometry.coordinates[bestIdx];
  }
  const typedRings = rings as Array<Array<[number, number]>>;
  const p = polylabel(typedRings, 1e-5);
  return [p[0], p[1]];
}

function sortedQuantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function countryIndexFromCode(code: string): 0 | 1 | 2 | 3 {
  if (code.startsWith('E01')) return 0;
  if (code.startsWith('W01')) return 1;
  if (code.startsWith('S01')) return 2;
  if (code.startsWith('N20')) return 3;
  throw new Error(`Unknown area code prefix: ${code}`);
}

async function readOfficialCobensCsv(): Promise<{
  areas: Map<string, OfficialAreaRecord>;
  years: number[];
  annualTotals: Record<ValueColumnKey, number[]>;
}> {
  if (!fs.existsSync(OFFICIAL_CSV_PATH)) {
    throw new Error(`Missing official CSV at ${OFFICIAL_CSV_PATH}`);
  }
  const rl = readline.createInterface({
    input: fs.createReadStream(OFFICIAL_CSV_PATH, 'utf8'),
    crlfDelay: Infinity,
  });

  const areas = new Map<string, Partial<OfficialAreaRecord>>();
  const annualTotals: Record<ValueColumnKey, number[]> = {
    sum: new Array(26).fill(0),
    physical_activity: new Array(26).fill(0),
    air_quality: new Array(26).fill(0),
    noise: new Array(26).fill(0),
    excess_cold: new Array(26).fill(0),
    diet_change: new Array(26).fill(0),
    dampness: new Array(26).fill(0),
    excess_heat: new Array(26).fill(0),
    road_repairs: new Array(26).fill(0),
    road_safety: new Array(26).fill(0),
    congestion: new Array(26).fill(0),
    hassle_costs: new Array(26).fill(0),
  };
  const years = Array.from({ length: 26 }, (_, i) => 2025 + i);

  let lineNum = 0;

  for await (const line of rl) {
    if (lineNum === 0) {
      lineNum++;
      continue;
    }
    lineNum++;
    if (!line) continue;
    const cols = line.split(',');
    const code = cols[0]?.trim();
    const coben = cols[1]?.trim();
    const sumVal = Number(cols[28]);
    if (!code || !coben) continue;

    const colKey = CSV_TO_COLUMN_KEY[coben];
    if (!colKey) {
      throw new Error(`Unexpected Coben category in official CSV: "${coben}"`);
    }
    if (!Number.isFinite(sumVal)) {
      throw new Error(`Non-finite Sum for ${code} / ${coben}: ${cols[28]}`);
    }

    let rec = areas.get(code);
    if (!rec) {
      rec = {};
      areas.set(code, rec);
    }
    rec[colKey] = sumVal;

    const targetArr = annualTotals[colKey];
    for (let y = 0; y < 26; y++) {
      targetArr[y] += Number(cols[2 + y]);
    }
  }

  const complete = new Map<string, OfficialAreaRecord>();
  for (const [code, rec] of areas) {
    for (const key of VALUE_COLUMNS) {
      if (rec[key] === undefined) {
        throw new Error(`Area ${code} missing category ${key} in official CSV`);
      }
    }
    complete.set(code, rec as OfficialAreaRecord);
  }
  return { areas: complete, years, annualTotals };
}

async function loadOfficialSources(): Promise<Map<string, AreaMetadataRow>> {
  const metaMap = new Map<string, AreaMetadataRow>();
  const ensure = (code: string): AreaMetadataRow => {
    let row = metaMap.get(code);
    if (!row) {
      row = {
        name: 'Not available',
        laCode: null,
        laName: null,
        population: null,
        officialLonLat: null,
      };
      metaMap.set(code, row);
    }
    return row;
  };

  // 1. England & Wales: ONS LSOA21_LAD23_EW_LU + LSOA_2021_EW_BSC_V4_RUC + Nomis TS001
  const ewLad = await fetchArcGISAllCached<{
    LSOA21CD: string;
    LSOA21NM: string;
    LAD23CD: string;
    LAD23NM: string;
  }>(
    'ew_lsoa21_lad23.json',
    'https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/LSOA21_LAD23_EW_LU/FeatureServer/0',
    'LSOA21CD,LSOA21NM,LAD23CD,LAD23NM'
  );
  for (const r of ewLad) {
    const row = ensure(r.LSOA21CD);
    row.name = r.LSOA21NM?.trim() || 'Not available';
    row.laCode = r.LAD23CD?.trim() || null;
    row.laName = r.LAD23NM?.trim() || null;
  }

  const ewCent = await fetchArcGISAllCached<{
    LSOA21CD: string;
    LAT: number;
    LONG: number;
  }>(
    'ew_lsoa21_centroids.json',
    'https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/LSOA_2021_EW_BSC_V4_RUC/FeatureServer/0',
    'LSOA21CD,LAT,LONG'
  );
  for (const r of ewCent) {
    if (Number.isFinite(r.LONG) && Number.isFinite(r.LAT)) {
      ensure(r.LSOA21CD).officialLonLat = [r.LONG, r.LAT];
    }
  }

  const nomisPage1 = await fetchTextCached(
    'ew_population_ts001_p1.csv',
    'https://www.nomisweb.co.uk/api/v01/dataset/NM_2021_1.data.csv?geography=TYPE151&c2021_restype_3=0&measures=20100&select=geography_code,obs_value&RecordOffset=0'
  );
  const nomisPage2 = await fetchTextCached(
    'ew_population_ts001_p2.csv',
    'https://www.nomisweb.co.uk/api/v01/dataset/NM_2021_1.data.csv?geography=TYPE151&c2021_restype_3=0&measures=20100&select=geography_code,obs_value&RecordOffset=25000'
  );
  for (const txt of [nomisPage1, nomisPage2]) {
    for (const r of parseCsvRows<{ GEOGRAPHY_CODE: string; OBS_VALUE: string }>(txt)) {
      const pop = Number(r.OBS_VALUE);
      if (r.GEOGRAPHY_CODE && Number.isFinite(pop) && pop >= 0) {
        ensure(r.GEOGRAPHY_CODE).population = Math.round(pop);
      }
    }
  }

  // 2. Scotland: data.gov.scot lookup + NRS 2021 population + maps.gov.scot centroids
  const scotLuCsv = await fetchTextCached(
    'scot_dz2011_lookup.csv',
    'https://api.data.gov.scot/resource/20ad5f65-c5c2-407e-8355-7c25bf579e87/download'
  );
  for (const r of parseCsvRows<{
    DZ2011_Code: string;
    DZ2011_Name: string;
    LA_Code: string;
    LA_Name: string;
  }>(scotLuCsv)) {
    const row = ensure(r.DZ2011_Code);
    row.name = r.DZ2011_Name?.trim() || 'Not available';
    row.laCode = r.LA_Code?.trim() || null;
    row.laName = r.LA_Name?.trim() || null;
  }

  const scotPopCsv = await fetchTextCached(
    'scot_population_all.csv',
    'https://api.data.gov.scot/resource/121e4088-dee0-471e-af5e-111540ed558d/download'
  );
  for (const r of parseCsvRows<{
    GeographyCode: string;
    GeographyType: string;
    DateCode: string;
    Value: string;
    Age: string;
    Sex: string;
  }>(scotPopCsv)) {
    if (
      r.GeographyType === '2011 Data Zones' &&
      r.DateCode === '2021' &&
      r.Age === 'All' &&
      r.Sex === 'All'
    ) {
      const pop = Number(r.Value);
      if (r.GeographyCode && Number.isFinite(pop) && pop >= 0) {
        ensure(r.GeographyCode).population = Math.round(pop);
      }
    }
  }

  const scotCent = await fetchArcGISAllCached<{
    datazone: string;
    easting: number;
    northing: number;
  }>(
    'scot_dz2011_centroids.json',
    'https://maps.gov.scot/server/rest/services/ScotGov/StatisticalUnits/MapServer/4',
    'datazone,easting,northing'
  );
  for (const r of scotCent) {
    if (Number.isFinite(r.easting) && Number.isFinite(r.northing)) {
      const [lon, lat] = proj4(BNG_PROJ, 'WGS84', [r.easting, r.northing]);
      ensure(r.datazone).officialLonLat = [lon, lat];
    }
  }

  // 3. Northern Ireland: NISRA XLSX lookup + Census 2021 population CSV + PWC ZIP
  const niXlsxBuf = await fetchBufferCached(
    'ni_dz2021_lookup.xlsx',
    'https://www.nisra.gov.uk/files/nisra/documents/2025-04/geography-data-zone-and-super-data-zone-lookups-v3.xlsx'
  );
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(niXlsxBuf as unknown as ArrayBuffer);
  const dzSheet = wb.getWorksheet('DZ2021_lookup');
  if (!dzSheet) throw new Error('Missing DZ2021_lookup worksheet in NISRA workbook');
  dzSheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const code = String(row.getCell(1).value ?? '').trim();
    const name = String(row.getCell(2).value ?? '').trim();
    const lgdCode = String(row.getCell(7).value ?? '').trim();
    const lgdName = String(row.getCell(8).value ?? '').trim();
    if (code) {
      const target = ensure(code);
      target.name = name || 'Not available';
      target.laCode = lgdCode || null;
      target.laName = lgdName || null;
    }
  });

  const niPopCsv = await fetchTextCached(
    'ni_population_dz21.csv',
    'https://build.nisra.gov.uk/en/custom/table.csv?d=PEOPLE&v=DZ21'
  );
  for (const r of parseCsvRows<{
    'Census 2021 Data Zone Code': string;
    Count: string;
  }>(niPopCsv)) {
    const code = r['Census 2021 Data Zone Code']?.trim();
    const pop = Number(r.Count);
    if (code && Number.isFinite(pop) && pop >= 0) {
      ensure(code).population = Math.round(pop);
    }
  }

  await fetchBufferCached(
    'ni_dz2021_pwc.zip',
    'https://www.nisra.gov.uk/system/files/statistics/geography-census-2021-population-weighted-centroids-csv.zip'
  );
  const niPwcDir = path.join(SOURCES_DIR, 'ni_pwc_unzipped');
  const niPwcCsvPath = path.join(
    niPwcDir,
    'census-2021-population-weighted-centroids-data-zone.csv'
  );
  if (REFRESH || !fs.existsSync(niPwcCsvPath)) {
    fs.mkdirSync(niPwcDir, { recursive: true });
    const zipPath = path.join(SOURCES_DIR, 'ni_dz2021_pwc.zip');
    execSync(
      `powershell -NoProfile -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${niPwcDir}' -Force"`
    );
  }
  const niPwcCsv = fs.readFileSync(niPwcCsvPath, 'utf8');
  for (const r of parseCsvRows<{ DZ2021_code: string; X: string; Y: string }>(niPwcCsv)) {
    const x = Number(r.X);
    const y = Number(r.Y);
    if (r.DZ2021_code && Number.isFinite(x) && Number.isFinite(y)) {
      const [lon, lat] = proj4(IRISH_PROJ, 'WGS84', [x, y]);
      ensure(r.DZ2021_code.trim()).officialLonLat = [lon, lat];
    }
  }

  return metaMap;
}

async function buildCoastlineTopoJSON(): Promise<void> {
  const coastlineRawPath = path.join(SOURCES_DIR, 'uk_countries_buc.geojson');
  let gjText: string;
  if (!REFRESH && fs.existsSync(coastlineRawPath)) {
    gjText = fs.readFileSync(coastlineRawPath, 'utf8');
  } else {
    console.log('Downloading ONS Countries_December_2022_UK_BUC coastline...');
    const url =
      'https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/Countries_December_2022_UK_BUC/FeatureServer/0/query?where=1%3D1&outFields=CTRY22CD,CTRY22NM&returnGeometry=true&f=geojson';
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Coastline fetch failed: HTTP ${res.status}`);
    gjText = await res.text();
    fs.mkdirSync(SOURCES_DIR, { recursive: true });
    fs.writeFileSync(coastlineRawPath, gjText);
  }

  const gj = JSON.parse(gjText) as GeoJSON.FeatureCollection<
    GeoJSON.Geometry,
    { CTRY22CD: string; CTRY22NM: string }
  >;
  const rawTopo = topology({
    countries: gj,
  }) as unknown as TopoJSON.Topology<TopoJSON.Objects<Record<string, unknown>>>;
  const pre = presimplify(rawTopo);
  const threshold = topoQuantile(pre, 0.35);
  const simplified = simplify(pre, threshold);
  const quantized = topoQuantize(simplified, 1e4);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'coastline.topojson'), JSON.stringify(quantized));
}

interface CoastalContourFile {
  levels: Array<{
    offset: number;
    segments: number[];
  }>;
}

function dt1d(f: Float64Array, n: number): Float64Array {
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  let k = 0;
  v[0] = 0;
  z[0] = -1e15;
  z[1] = 1e15;
  for (let q = 1; q < n; q++) {
    let s = 0;
    while (k >= 0) {
      const r = v[k];
      s = (f[q] + q * q - (f[r] + r * r)) / (2 * q - 2 * r);
      if (s <= z[k]) {
        k--;
      } else {
        break;
      }
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = 1e15;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    d[q] = (q - r) * (q - r) + f[r];
  }
  return d;
}

function buildCoastalOffsetContours(
  projection: ReturnType<typeof createUKTransverseMercator>,
  projParams: ProjectionParams
): CoastalContourFile {
  const topo = JSON.parse(
    fs.readFileSync(path.join(OUT_DIR, 'coastline.topojson'), 'utf8')
  ) as TopoJSON.Topology;
  const countriesObj = topo.objects.countries as TopoJSON.GeometryCollection;
  const polyGeometries = countriesObj.geometries.filter(
    (g): g is TopoJSON.Polygon | TopoJSON.MultiPolygon =>
      g.type === 'Polygon' || g.type === 'MultiPolygon'
  );
  const merged = topoMerge(topo, polyGeometries) as GeoJSON.MultiPolygon;

  // Project merged polygon rings to normalised UK world coords + bounding boxes
  const projectedPolys: Array<{
    rings: Array<Array<[number, number]>>;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }> = [];

  for (const poly of merged.coordinates) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const rings = poly.map((ring) =>
      ring.map((pt) => {
        const [x, z] = projectLonLatToNormalized(pt[0], pt[1], projection, projParams);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
        return [x, z] as [number, number];
      })
    );
    projectedPolys.push({ rings, minX, maxX, minZ, maxZ });
  }

  const pointInProjectedRing = (x: number, z: number, ring: Array<[number, number]>): boolean => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], zi = ring[i][1];
      const xj = ring[j][0], zj = ring[j][1];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-30) + xi) {
        inside = !inside;
      }
    }
    return inside;
  };

  const N = 220;
  const minC = -1.35;
  const maxC = 1.35;
  const step = (maxC - minC) / (N - 1);
  const land = new Uint8Array(N * N);
  const field = new Float64Array(N * N);

  for (let row = 0; row < N; row++) {
    const z = minC + row * step;
    for (let col = 0; col < N; col++) {
      const x = minC + col * step;
      let isLand = false;
      for (const p of projectedPolys) {
        if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
        if (pointInProjectedRing(x, z, p.rings[0])) {
          isLand = true;
          for (let h = 1; h < p.rings.length; h++) {
            if (pointInProjectedRing(x, z, p.rings[h])) {
              isLand = false;
              break;
            }
          }
          if (isLand) break;
        }
      }
      const idx = row * N + col;
      land[idx] = isLand ? 1 : 0;
      field[idx] = isLand ? 0 : 1e9;
    }
  }

  // Exact 2D Euclidean distance transform from land cells
  const tmpCol = new Float64Array(N);
  const tmpRow = new Float64Array(N);
  for (let col = 0; col < N; col++) {
    for (let row = 0; row < N; row++) tmpCol[row] = field[row * N + col];
    const dt = dt1d(tmpCol, N);
    for (let row = 0; row < N; row++) field[row * N + col] = dt[row];
  }
  for (let row = 0; row < N; row++) {
    for (let col = 0; col < N; col++) tmpRow[col] = field[row * N + col];
    const dt = dt1d(tmpRow, N);
    for (let col = 0; col < N; col++) field[row * N + col] = Math.sqrt(dt[col]) * step;
  }

  // Lightly smooth distance field in the sea to soften jagged estuary inlets
  let smoothed = new Float64Array(field);
  for (let pass = 0; pass < 3; pass++) {
    const next = new Float64Array(smoothed);
    for (let row = 1; row < N - 1; row++) {
      for (let col = 1; col < N - 1; col++) {
        const idx = row * N + col;
        if (land[idx]) {
          next[idx] = 0;
        } else {
          next[idx] =
            (smoothed[idx] * 4 +
              smoothed[idx - 1] +
              smoothed[idx + 1] +
              smoothed[idx - N] +
              smoothed[idx + N]) /
            8;
        }
      }
    }
    smoothed = next;
  }

  // Extract sea contour segments via marching squares at offset thresholds
  const offsets = [0.032, 0.082, 0.148];
  const r4 = (v: number) => Math.round(v * 10000) / 10000;

  const levels = offsets.map((iso) => {
    const segments: number[] = [];
    for (let row = 1; row < N - 2; row++) {
      const z0 = minC + row * step;
      const z1 = z0 + step;
      for (let col = 1; col < N - 2; col++) {
        const x0 = minC + col * step;
        const x1 = x0 + step;
        const v0 = smoothed[row * N + col];         // top-left (x0, z0)
        const v1 = smoothed[row * N + col + 1];     // top-right (x1, z0)
        const v2 = smoothed[(row + 1) * N + col + 1]; // bottom-right (x1, z1)
        const v3 = smoothed[(row + 1) * N + col];   // bottom-left (x0, z1)

        const mask =
          (v0 >= iso ? 8 : 0) |
          (v1 >= iso ? 4 : 0) |
          (v2 >= iso ? 2 : 0) |
          (v3 >= iso ? 1 : 0);
        if (mask === 0 || mask === 15) continue;

        const interpX = (xa: number, xb: number, va: number, vb: number) =>
          xa + ((iso - va) / (vb - va || 1e-12)) * (xb - xa);
        const interpZ = (za: number, zb: number, va: number, vb: number) =>
          za + ((iso - va) / (vb - va || 1e-12)) * (zb - za);

        const top: [number, number] = [interpX(x0, x1, v0, v1), z0];
        const right: [number, number] = [x1, interpZ(z0, z1, v1, v2)];
        const bottom: [number, number] = [interpX(x0, x1, v3, v2), z1];
        const left: [number, number] = [x0, interpZ(z0, z1, v0, v3)];

        const pushSeg = (a: [number, number], b: [number, number]) => {
          segments.push(r4(a[0]), r4(a[1]), r4(b[0]), r4(b[1]));
        };

        switch (mask) {
          case 1: case 14: pushSeg(left, bottom); break;
          case 2: case 13: pushSeg(bottom, right); break;
          case 3: case 12: pushSeg(left, right); break;
          case 4: case 11: pushSeg(top, right); break;
          case 5: pushSeg(top, left); pushSeg(bottom, right); break;
          case 6: case 9: pushSeg(top, bottom); break;
          case 7: case 8: pushSeg(top, left); break;
          case 10: pushSeg(top, right); pushSeg(left, bottom); break;
        }
      }
    }
    return { offset: iso, segments };
  });

  return { levels };
}

async function main() {
  console.log('Reading official CO-BENS CSV (CB7_Model_Run_07_25.csv) & GeoJSON...');
  const { areas: officialAreas, years, annualTotals } = await readOfficialCobensCsv();
  const geo = JSON.parse(
    fs.readFileSync(path.join(RAW_DIR, 'uk_areas_simple.geojson'), 'utf8')
  ) as GeoJSON.FeatureCollection<
    GeoJSON.Polygon | GeoJSON.MultiPolygon | null,
    { small_area: string }
  >;

  const officialMeta = await loadOfficialSources();
  await buildCoastlineTopoJSON();

  const geoByCode = new Map<string, GeoJSON.Polygon | GeoJSON.MultiPolygon | null>();
  for (const f of geo.features) {
    const code = f.properties?.small_area;
    if (code) geoByCode.set(code, f.geometry ?? null);
  }

  const allCodesSet = new Set<string>([
    ...Array.from(officialAreas.keys()),
    ...Array.from(geoByCode.keys()),
  ]);
  const sortedCodes = Array.from(allCodesSet).sort();
  const count = sortedCodes.length;

  const projection = createUKTransverseMercator();
  const lonLats: Array<[number, number]> = new Array(count);

  let polylabelCoords = 0;
  let officialCentroidFallbackCoords = 0;
  let pipFallbackCoords = 0;

  let minX = Infinity, maxX = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (let i = 0; i < count; i++) {
    const code = sortedCodes[i];
    const geom = geoByCode.get(code) ?? null;
    const metaRow = officialMeta.get(code);
    let lonLat: [number, number] | null = null;

    if (geom) {
      const candidate = computePolygonRepresentativePoint(geom);
      if (pointInGeoGeometry(candidate, geom)) {
        lonLat = candidate;
        polylabelCoords++;
      } else if (metaRow?.officialLonLat) {
        lonLat = metaRow.officialLonLat;
        pipFallbackCoords++;
      } else {
        lonLat = candidate;
        polylabelCoords++;
      }
    } else if (metaRow?.officialLonLat) {
      lonLat = metaRow.officialLonLat;
      officialCentroidFallbackCoords++;
    } else {
      throw new Error(`No geometry and no official centroid for area ${code}`);
    }

    lonLats[i] = lonLat;
    const p = projection(lonLat);
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
      throw new Error(`Projection failed for ${code} at [${lonLat.join(', ')}]`);
    }
    if (p[0] < minX) minX = p[0];
    if (p[0] > maxX) maxX = p[0];
    if (p[1] < minZ) minZ = p[1];
    if (p[1] > maxZ) maxZ = p[1];
  }

  const centerX = (minX + maxX) * 0.5;
  const centerZ = (minZ + maxZ) * 0.5;
  const halfSpan = Math.max(maxX - minX, maxZ - minZ) * 0.5;
  const coordScale = 32767;

  const projParams: ProjectionParams = {
    type: 'transverseMercator',
    rotate: [2, 0, 0],
    centerX,
    centerZ,
    halfSpan,
    coordScale,
  };

  const cityAnchors: CityAnchor[] = CITY_WGS84.map((c) => {
    const [xNorm, zNorm] = projectLonLatToNormalized(c.lon, c.lat, projection, projParams);
    return { name: c.name, xNorm, zNorm, zoomDistance: c.zoomDistance };
  });

  const qx = new Int16Array(count);
  const qz = new Int16Array(count);
  for (let i = 0; i < count; i++) {
    const [xn, zn] = projectLonLatToNormalized(lonLats[i][0], lonLats[i][1], projection, projParams);
    qx[i] = quantiseInt16(xn, 1 / coordScale);
    qz[i] = quantiseInt16(zn, 1 / coordScale);
  }

  const codes = new Array<string>(count);
  const names = new Array<string>(count);
  const population = new Uint16Array(count);
  const laIdx = new Uint16Array(count);
  const country = new Uint8Array(count);
  const hasData = new Uint8Array(count);
  const noDataAreaCodes: string[] = [];

  const laMap = new Map<
    string,
    {
      code: string;
      name: string;
      countryIdx: number;
      totalAreas: number;
      modelledAreas: number;
      noDataAreas: number;
      totalSum: number;
      population: number;
    }
  >();
  const areaLaCodes = new Array<string | null>(count);

  let namesMatched = 0;
  let laMatched = 0;
  let populationMatched = 0;
  let populationZeroCount = 0;
  let modelledCount = 0;
  let modelledPopulation = 0;

  const countryNames = ['England', 'Wales', 'Scotland', 'Northern Ireland'] as const;
  const countryPrefixes = ['E01', 'W01', 'S01', 'N20'] as const;
  const countryTotalAreas = [0, 0, 0, 0];
  const countryModelledAreas = [0, 0, 0, 0];
  const countryNoDataAreas = [0, 0, 0, 0];
  const countryTotals = [0, 0, 0, 0];
  const countryPops = [0, 0, 0, 0];
  const countryPerPersonList: number[][] = [[], [], [], []];
  const countryNegs = [0, 0, 0, 0];

  for (let i = 0; i < count; i++) {
    const code = sortedCodes[i];
    codes[i] = code;
    const cIdx = countryIndexFromCode(code);
    country[i] = cIdx;
    countryTotalAreas[cIdx]++;

    const officialRec = officialAreas.get(code);
    const hasModelData = officialRec !== undefined;
    hasData[i] = hasModelData ? 1 : 0;
    if (hasModelData) {
      modelledCount++;
      countryModelledAreas[cIdx]++;
    } else {
      noDataAreaCodes.push(code);
      countryNoDataAreas[cIdx]++;
    }

    const rowMeta = officialMeta.get(code);
    const name = rowMeta?.name && rowMeta.name !== 'Not available' ? rowMeta.name : 'Not available';
    names[i] = name;
    if (name !== 'Not available') namesMatched++;

    const rawPop = rowMeta?.population ?? null;
    if (rawPop !== null) {
      if (rawPop > 65535) throw new Error(`Population ${rawPop} exceeds Uint16 max`);
      population[i] = rawPop;
      populationMatched++;
      if (rawPop === 0) populationZeroCount++;
    } else {
      population[i] = 0;
    }
    const pop = rawPop ?? 0;

    if (officialRec) {
      countryTotals[cIdx] += officialRec.sum;
      if (officialRec.sum < 0) countryNegs[cIdx]++;
      if (pop > 0) {
        countryPops[cIdx] += pop;
        modelledPopulation += pop;
        countryPerPersonList[cIdx].push(officialRec.sum / pop);
      }
    }

    if (rowMeta?.laCode && rowMeta?.laName) {
      laMatched++;
      areaLaCodes[i] = rowMeta.laCode;
      let la = laMap.get(rowMeta.laCode);
      if (!la) {
        la = {
          code: rowMeta.laCode,
          name: rowMeta.laName,
          countryIdx: cIdx,
          totalAreas: 0,
          modelledAreas: 0,
          noDataAreas: 0,
          totalSum: 0,
          population: 0,
        };
        laMap.set(rowMeta.laCode, la);
      }
      la.totalAreas++;
      if (officialRec) {
        la.modelledAreas++;
        la.totalSum += officialRec.sum;
        la.population += pop;
      } else {
        la.noDataAreas++;
      }
    } else {
      areaLaCodes[i] = null;
    }
  }

  const localAuthorities: LocalAuthoritySummary[] = Array.from(laMap.values())
    .sort((a, b) => a.code.localeCompare(b.code))
    .map((la) => ({
      code: la.code,
      name: la.name,
      countryIdx: la.countryIdx,
      totalAreas: la.totalAreas,
      modelledAreas: la.modelledAreas,
      noDataAreas: la.noDataAreas,
      totalSum: la.totalSum,
      population: la.population,
      perPersonWeightedMean: la.population > 0 ? la.totalSum / la.population : 0,
    }));

  const laCodeToIdx = new Map<string, number>();
  localAuthorities.forEach((la, idx) => laCodeToIdx.set(la.code, idx));
  for (let i = 0; i < count; i++) {
    const laCode = areaLaCodes[i];
    laIdx[i] = laCode ? (laCodeToIdx.get(laCode) ?? MISSING_LA_INDEX) : MISSING_LA_INDEX;
  }

  const countries: CountrySummary[] = countryNames.map((name, idx) => {
    const ppSorted = [...countryPerPersonList[idx]].sort((a, b) => a - b);
    const pop = countryPops[idx];
    return {
      index: idx,
      prefix: countryPrefixes[idx],
      name,
      totalAreas: countryTotalAreas[idx],
      modelledAreas: countryModelledAreas[idx],
      noDataAreas: countryNoDataAreas[idx],
      totalSum: countryTotals[idx],
      population: pop,
      perPersonWeightedMean: pop > 0 ? countryTotals[idx] / pop : 0,
      perPersonAreaMedian: sortedQuantile(ppSorted, 0.5),
      perPersonAreaQ1: sortedQuantile(ppSorted, 0.25),
      perPersonAreaQ3: sortedQuantile(ppSorted, 0.75),
      negativeNetCount: countryNegs[idx],
    };
  });

  // Compute column stats & separate per-area / per-person 98th percentile clipping
  const columnMetas: ColumnMeta[] = [];
  const qValues: Int16Array[] = [];
  const subQuantumExact: Partial<Record<ValueColumnKey, Array<[number, number]>>> = {};

  for (const key of VALUE_COLUMNS) {
    const modelledVals: number[] = [];
    const ppVals: number[] = [];
    let min = Infinity, max = -Infinity, total = 0, negatives = 0, zeros = 0, popTotal = 0;

    for (let i = 0; i < count; i++) {
      const rec = officialAreas.get(sortedCodes[i]);
      if (!rec) continue;
      const v = rec[key];
      modelledVals.push(v);
      if (v < min) min = v;
      if (v > max) max = v;
      total += v;
      if (v < 0) negatives++;
      if (v === 0) zeros++;
      const pop = population[i];
      if (pop > 0) {
        popTotal += pop;
        ppVals.push(v / pop);
      }
    }

    const sorted = [...modelledVals].sort((a, b) => a - b);
    const absSorted = modelledVals.map((v) => Math.abs(v)).sort((a, b) => a - b);
    const ppSorted = [...ppVals].sort((a, b) => a - b);
    const ppAbsSorted = ppVals.map((v) => Math.abs(v)).sort((a, b) => a - b);

    const maxAbs = Math.max(Math.abs(min), Math.abs(max));
    const scale = maxAbs === 0 ? 1 : maxAbs / 32767;
    const p98Abs = sortedQuantile(absSorted, 0.98);
    const perPersonP98Abs = sortedQuantile(ppAbsSorted, 0.98);

    // Excess heat is near zero across the UK: hold a small meaningful scale floor
    // instead of stretching ~£0.004/person numerical differences across the full palette.
    const isNearZero = key === 'excess_heat';
    const displayClipPerArea = isNearZero ? Math.max(p98Abs, 0.05) : p98Abs;
    const displayClipPerPersonGbp = isNearZero
      ? Math.max(perPersonP98Abs * 1e6, 30)
      : perPersonP98Abs * 1e6;

    columnMetas.push({
      key,
      label: COLUMN_LABELS[key],
      sourceNote: COLUMN_SOURCE_NOTES[key] ?? null,
      scale,
      min,
      max,
      median: sortedQuantile(sorted, 0.5),
      mean: total / modelledVals.length,
      p02: sortedQuantile(sorted, 0.02),
      p98: sortedQuantile(sorted, 0.98),
      p98Abs,
      displayClipPerArea,
      perPersonMean: popTotal > 0 ? total / popTotal : 0,
      perPersonMedian: sortedQuantile(ppSorted, 0.5),
      perPersonP02: sortedQuantile(ppSorted, 0.02),
      perPersonP98: sortedQuantile(ppSorted, 0.98),
      perPersonP98Abs,
      displayClipPerPersonGbp,
      isNearZero,
      total,
      negatives,
      zeros,
    });

    const qArr = new Int16Array(count);
    const exactOverrides: Array<[number, number]> = [];
    for (let i = 0; i < count; i++) {
      const rec = officialAreas.get(sortedCodes[i]);
      if (!rec) {
        qArr[i] = 0;
        continue;
      }
      const rawVal = rec[key];
      const q = quantiseInt16(rawVal, scale);
      qArr[i] = q;
      if (rawVal !== 0 && q === 0) {
        exactOverrides.push([i, rawVal]);
      }
    }
    if (exactOverrides.length > 0) {
      subQuantumExact[key] = exactOverrides;
    }
    qValues.push(qArr);
  }

  const seriesPerPersonGbp = {} as Record<ValueColumnKey, number[]>;
  for (const key of VALUE_COLUMNS) {
    seriesPerPersonGbp[key] = annualTotals[key].map((v) =>
      modelledPopulation > 0 ? (v * 1e6) / modelledPopulation : 0
    );
  }

  const modelledEntries = sortedCodes
    .map((code, idx) => ({
      code,
      name: names[idx],
      la: areaLaCodes[idx] ? (officialMeta.get(code)?.laName ?? 'Not available') : 'Not available',
      pop: population[idx],
      rec: officialAreas.get(code),
    }))
    .filter((e): e is typeof e & { rec: OfficialAreaRecord } => e.rec !== undefined);

  const byTotalDesc = [...modelledEntries].sort((a, b) => b.rec.sum - a.rec.sum);
  const byPerPersonDesc = modelledEntries
    .filter((e) => e.pop > 0)
    .sort((a, b) => b.rec.sum / b.pop - a.rec.sum / a.pop);
  const top10PctCount = Math.floor(modelledEntries.length * 0.1);
  const top10PctTotal = byTotalDesc.slice(0, top10PctCount).reduce((s, r) => s + r.rec.sum, 0);
  const netSumTotal = columnMetas[0].total;

  const categoryCostProfiles = columnMetas
    .filter((c) => c.key !== 'sum')
    .map((c) => {
      const worst = [...modelledEntries].sort((a, b) => a.rec[c.key] - b.rec[c.key])[0];
      return {
        key: c.key,
        label: c.label,
        total: c.total,
        negativeAreas: c.negatives,
        zeroAreas: c.zeros,
        positiveAreas: modelledEntries.length - c.negatives - c.zeros,
        min: c.min,
        minCode: worst.code,
        minName: worst.name,
        minLA: worst.la,
      };
    });

  const negNetAreas = modelledEntries
    .filter((e) => e.rec.sum < 0)
    .sort((a, b) => a.rec.sum - b.rec.sum);

  const layout = computeBinaryLayout(count, VALUE_COLUMNS.length);
  const binBytes = encodeAreasBinary(
    { count, qx, qz, qValues, population, laIdx, country, hasData },
    layout
  );

  const meta: AreasMeta = {
    version: 2,
    generatedAt: new Date().toISOString(),
    count,
    modelledCount,
    modelledPopulation,
    unit: '£ million',
    unitPerPerson: '£',
    unitConfirmed: true,
    unitNote:
      'CB7_Model_Run_07_25.csv and readme.txt do not print a unit string; £ million is inferred from the UK net total of 159,789.88 matching the published £160 billion figure (discounted present values, base year 2025, for 2025–2050).',
    credit:
      'Modelled estimates from Sudmant & Higgins-Lavery (2025), CC BY 4.0, doi:10.7488/ds/7978; processed and linked to ONS, NRS, and NISRA 2021 population data by Kavin Hibrizy.',
    namesFile: 'names.json',
    projection: projParams,
    layout,
    columns: columnMetas,
    countries,
    localAuthorities,
    cityAnchors,
    codes,
    joins: {
      totalAreasInBinary: count,
      modelledAreasCount: modelledCount,
      noDataAreaCodes,
      totalGeoFeatures: geo.features.length,
      polylabelCoords,
      officialCentroidFallbackCoords,
      pipFallbackCoords,
      namesMatched,
      laMatched,
      populationMatched,
      populationZeroCount,
      populationYearByNation: {
        England: 'Census 2021 (Nomis TS001)',
        Wales: 'Census 2021 (Nomis TS001)',
        Scotland: 'Mid-2021 SAPE on 2011 Data Zones (NRS)',
        'Northern Ireland': 'Census 2021 (NISRA DZ21)',
      },
    },
    nationalTemporal: {
      scope: 'national',
      years,
      seriesTotalMillions: annualTotals,
      seriesPerPersonGbp,
    },
    subQuantumExact,
    candidateFindings: {
      chapterA_whereBenefitsGather: {
        netTotalAcrossUKMillions: netSumTotal,
        topAreaAbsolute: {
          code: byTotalDesc[0].code,
          name: byTotalDesc[0].name,
          la: byTotalDesc[0].la,
          sumMillions: byTotalDesc[0].rec.sum,
          population: byTotalDesc[0].pop,
          perPersonGbp: byTotalDesc[0].pop > 0 ? (byTotalDesc[0].rec.sum * 1e6) / byTotalDesc[0].pop : null,
        },
        topAreaPerPerson: {
          code: byPerPersonDesc[0].code,
          name: byPerPersonDesc[0].name,
          la: byPerPersonDesc[0].la,
          sumMillions: byPerPersonDesc[0].rec.sum,
          population: byPerPersonDesc[0].pop,
          perPersonGbp: (byPerPersonDesc[0].rec.sum * 1e6) / byPerPersonDesc[0].pop,
        },
        top10PercentShareOfNetTotal: top10PctTotal / netSumTotal,
        topCategoriesByTotal: [...columnMetas]
          .filter((c) => c.key !== 'sum')
          .sort((a, b) => b.total - a.total)
          .slice(0, 5)
          .map((c) => ({ key: c.key, label: c.label, totalMillions: c.total })),
        topLAsPerPerson: [...localAuthorities]
          .sort((a, b) => b.perPersonWeightedMean - a.perPersonWeightedMean)
          .slice(0, 5)
          .map((la) => ({
            code: la.code,
            name: la.name,
            totalSumMillions: la.totalSum,
            population: la.population,
            perPersonGbp: la.perPersonWeightedMean * 1e6,
          })),
      },
      chapterB_whereActionCarriesCost_byCategory: {
        netNegativeAreaCount: negNetAreas.length,
        worstNetAreas: negNetAreas.slice(0, 5).map((e) => ({
          code: e.code,
          name: e.name,
          la: e.la,
          sumMillions: e.rec.sum,
          population: e.pop,
          perPersonGbp: e.pop > 0 ? (e.rec.sum * 1e6) / e.pop : null,
        })),
        categoryCostProfiles: categoryCostProfiles.filter((c) => c.negativeAreas > 0),
        zeroAllCategoryAreas: ['S01010206', 'S01010226', 'S01010227'],
      },
      chapterC_whatChanges2025To2050National: {
        start2025Millions: annualTotals.sum[0],
        peakYear: 2025 + annualTotals.sum.indexOf(Math.max(...annualTotals.sum)),
        peakMillions: Math.max(...annualTotals.sum),
        end2050Millions: annualTotals.sum[25],
        start2025PerPersonGbp: seriesPerPersonGbp.sum[0],
        end2050PerPersonGbp: seriesPerPersonGbp.sum[25],
      },
      chapterD_nationByNation_perPerson: {
        countries: countries.map((c) => ({
          name: c.name,
          population: c.population,
          totalMillions: c.totalSum,
          perPersonWeightedMeanGbp: c.perPersonWeightedMean * 1e6,
          perPersonAreaMedianGbp: c.perPersonAreaMedian * 1e6,
        })),
        lowestLAsPerPerson: [...localAuthorities]
          .filter((la) => la.population > 0)
          .sort((a, b) => a.perPersonWeightedMean - b.perPersonWeightedMean)
          .slice(0, 5)
          .map((la) => ({
            code: la.code,
            name: la.name,
            totalSumMillions: la.totalSum,
            population: la.population,
            perPersonGbp: la.perPersonWeightedMean * 1e6,
          })),
      },
    },
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const areasPath = path.join(OUT_DIR, 'areas.bin');
  const metaPath = path.join(OUT_DIR, 'meta.json');
  const namesPath = path.join(OUT_DIR, 'names.json');
  const coastPath = path.join(OUT_DIR, 'coastline.topojson');
  const contoursPath = path.join(OUT_DIR, 'coastal-contours.json');

  const coastalContours = buildCoastalOffsetContours(projection, projParams);
  const contoursJson = JSON.stringify(coastalContours);

  fs.writeFileSync(areasPath, binBytes);
  const metaJson = JSON.stringify(meta);
  const namesJson = JSON.stringify(names);
  fs.writeFileSync(metaPath, metaJson);
  fs.writeFileSync(namesPath, namesJson);
  fs.writeFileSync(contoursPath, contoursJson);

  const coastBytes = fs.readFileSync(coastPath);
  const contoursBytes = Buffer.from(contoursJson, 'utf8');
  const metaBytes = Buffer.from(metaJson, 'utf8');
  const namesBytes = Buffer.from(namesJson, 'utf8');
  const binBuf = Buffer.from(binBytes);

  const gzBin = zlib.gzipSync(binBuf).length;
  const gzMeta = zlib.gzipSync(metaBytes).length;
  const gzCoast = zlib.gzipSync(coastBytes).length;
  const gzContours = zlib.gzipSync(contoursBytes).length;
  const gzNames = zlib.gzipSync(namesBytes).length;
  const gzInitial = gzBin + gzMeta + gzCoast + gzContours;

  console.log('\n=== Official CO-BENS Build Summary ===');
  console.log(`Areas encoded: ${count} (modelled=${modelledCount}, noData=${noDataAreaCodes.join(', ')})`);
  console.log(`areas.bin:        ${(binBuf.length / 1024).toFixed(1)} KB raw | ${(gzBin / 1024).toFixed(1)} KB gzip`);
  console.log(`meta.json:        ${(metaBytes.length / 1024).toFixed(1)} KB raw | ${(gzMeta / 1024).toFixed(1)} KB gzip`);
  console.log(`coastline.topo:   ${(coastBytes.length / 1024).toFixed(1)} KB raw | ${(gzCoast / 1024).toFixed(1)} KB gzip`);
  console.log(`coastal-contours: ${(contoursBytes.length / 1024).toFixed(1)} KB raw | ${(gzContours / 1024).toFixed(1)} KB gzip`);
  console.log(`INITIAL GZIPPED:  ${(gzInitial / 1024).toFixed(1)} KB (${(gzInitial / (1024 * 1024)).toFixed(3)} MB)`);
  console.log(`names.json (deferred): ${(namesBytes.length / 1024).toFixed(1)} KB raw | ${(gzNames / 1024).toFixed(1)} KB gzip`);

  if (gzInitial > 1.5 * 1024 * 1024) {
    throw new Error(`Initial compressed payload exceeds 1.5 MB target: ${gzInitial} bytes`);
  }
}

const isMain = process.argv[1]?.endsWith('build-data.ts');
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
