import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import geojsonvt from 'geojson-vt';
import vtPbf from 'vt-pbf';
import { PMTiles, type Source } from 'pmtiles';
import type * as GeoJSON from 'geojson';
import type { AreasMeta } from '../src/lib/areasCodec';
import { writePMTilesV3, type InputTile } from './pmtilesWriter';

const SOURCES_DIR = path.resolve('data-raw', 'sources');
const OUT_DIR = path.resolve('public', 'data');
const PMTILES_PATH = path.join(OUT_DIR, 'areas.pmtiles');
const REFRESH = process.argv.includes('--refresh');

async function fetchWithRetry(url: string, init?: RequestInit, attempts = 4): Promise<Response> {
  let lastErr: unknown;
  for (let a = 1; a <= attempts; a++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(90_000) });
      if (res.ok) return res;
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, a * 1200));
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function fetchArcGISGeoJsonCached(
  filename: string,
  layerUrl: string,
  outFields: string,
  batchSize = 500,
  maxAllowableOffset?: number
): Promise<GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon | null, Record<string, string>>> {
  fs.mkdirSync(SOURCES_DIR, { recursive: true });
  const target = path.join(SOURCES_DIR, filename);
  if (!REFRESH && fs.existsSync(target)) {
    return JSON.parse(fs.readFileSync(target, 'utf8'));
  }
  const chunkDir = path.join(SOURCES_DIR, `${path.basename(filename, '.geojson')}_oid_chunks`);
  fs.mkdirSync(chunkDir, { recursive: true });
  console.log(`Downloading ${filename} from ${layerUrl} via indexed objectIds...`);
  const idsRes = await fetchWithRetry(`${layerUrl}/query?where=1%3D1&returnIdsOnly=true&f=json`);
  const idsJson = (await idsRes.json()) as { objectIds?: number[] };
  const allIds = [...(idsJson.objectIds ?? [])].sort((a, b) => a - b);
  const total = allIds.length;
  const idSlices: Array<{ idx: number; ids: number[] }> = [];
  for (let i = 0; i < total; i += batchSize) {
    idSlices.push({ idx: Math.floor(i / batchSize), ids: allIds.slice(i, i + batchSize) });
  }

  const features: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon | null, Record<string, string>>[] = [];
  const concurrency = 3;
  for (let i = 0; i < idSlices.length; i += concurrency) {
    const wave = idSlices.slice(i, i + concurrency);
    const results = await Promise.all(
      wave.map(async (slice) => {
        const chunkFile = path.join(chunkDir, `oid_${slice.idx}.json`);
        if (!REFRESH && fs.existsSync(chunkFile)) {
          return JSON.parse(fs.readFileSync(chunkFile, 'utf8')) as GeoJSON.FeatureCollection<
            GeoJSON.Polygon | GeoJSON.MultiPolygon | null,
            Record<string, string>
          >;
        }
        const params = new URLSearchParams({
          objectIds: slice.ids.join(','),
          outFields,
          returnGeometry: 'true',
          geometryPrecision: '5',
          f: 'geojson',
        });
        if (maxAllowableOffset !== undefined) {
          params.set('maxAllowableOffset', String(maxAllowableOffset));
        }
        const res = await fetchWithRetry(`${layerUrl}/query`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: params.toString(),
        });
        const json = (await res.json()) as GeoJSON.FeatureCollection<
          GeoJSON.Polygon | GeoJSON.MultiPolygon | null,
          Record<string, string>
        >;
        if (!json.features || json.features.length === 0) {
          throw new Error(`Empty ArcGIS page at oid batch ${slice.idx}`);
        }
        fs.writeFileSync(chunkFile, JSON.stringify(json));
        return json;
      })
    );
    for (const fc of results) {
      features.push(...(fc.features ?? []));
    }
    console.log(`  ${filename}: fetched ${features.length}/${total}...`);
  }
  const combined: GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon | null, Record<string, string>> = {
    type: 'FeatureCollection',
    features,
  };
  fs.writeFileSync(target, JSON.stringify(combined));
  return combined;
}

async function fetchNisraGeoJsonCached(): Promise<
  GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon | null, Record<string, string>>
> {
  fs.mkdirSync(SOURCES_DIR, { recursive: true });
  const zipPath = path.join(SOURCES_DIR, 'ni_dz2021_geojson.zip');
  const unzipDir = path.join(SOURCES_DIR, 'ni_dz2021_geojson');
  if (REFRESH || !fs.existsSync(zipPath)) {
    console.log('Downloading NISRA DZ 2021 GeoJSON archive...');
    const res = await fetch('https://www.nisra.gov.uk/files/nisra/publications/geography-dz2021-geojson.zip', {
      redirect: 'follow',
    });
    if (!res.ok) throw new Error(`NISRA HTTP ${res.status}`);
    fs.writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
  }
  const hasJson =
    fs.existsSync(unzipDir) && fs.readdirSync(unzipDir).some((f) => /\.(geo)?json$/i.test(f));
  if (REFRESH || !hasJson) {
    fs.mkdirSync(unzipDir, { recursive: true });
    execSync(
      `powershell -NoProfile -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${unzipDir}' -Force"`
    );
  }
  const file = fs.readdirSync(unzipDir).find((f) => /\.(geo)?json$/i.test(f));
  if (!file) throw new Error(`No GeoJSON found in ${unzipDir}`);
  return JSON.parse(fs.readFileSync(path.join(unzipDir, file), 'utf8'));
}

function tileBboxIntersectsUK(z: number, x: number, y: number): boolean {
  const n = 2 ** z;
  const lonMin = (x / n) * 360 - 180;
  const lonMax = ((x + 1) / n) * 360 - 180;
  const latMax = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  const latMin = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 1)) / n))) * 180) / Math.PI;
  return !(lonMax < -9.0 || lonMin > 2.2 || latMax < 49.7 || latMin > 61.1);
}

async function main() {
  const meta = JSON.parse(fs.readFileSync(path.join(OUT_DIR, 'meta.json'), 'utf8')) as AreasMeta;

  // 1. Fetch official detailed boundaries across UK (ONS Full Extent V10 for England & Wales)
  const ewBfe = await fetchArcGISGeoJsonCached(
    'ew_lsoa21_bfe_v10_boundaries.geojson',
    'https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/LSOA_2021_EW_BFE_V10_RUC/FeatureServer/3',
    'LSOA21CD',
    500,
    0.00004
  );

  // Build map and assert non-null geometry across England & Wales
  const geomByCode = new Map<string, GeoJSON.Polygon | GeoJSON.MultiPolygon>();
  for (const f of ewBfe.features) {
    const code = f.properties?.LSOA21CD?.trim();
    if (code && f.geometry) geomByCode.set(code, f.geometry);
  }
  const missingEw = meta.codes.filter(
    (c) => (c.startsWith('E01') || c.startsWith('W01')) && !geomByCode.has(c)
  );
  if (missingEw.length > 0) {
    throw new Error(`Missing ${missingEw.length} E&W geometries from LSOA_2021_EW_BFE_V10_RUC: ${missingEw.slice(0, 5).join(', ')}`);
  }

  // Detect Scotland field name cleanly
  const scotMeta = (await (
    await fetch(
      'https://services1.arcgis.com/etUJqgud3DEym3ls/arcgis/rest/services/SNS_Data_Zone_2011/FeatureServer/0?f=json'
    )
  ).json()) as { maxRecordCount?: number; fields?: Array<{ name: string }> };
  const scotCodeField =
    scotMeta.fields?.find((f) => /^(DataZone|DZ_CODE|DZ2011|DZCode|Code)$/i.test(f.name))?.name ??
    'DataZone';
  console.log('Scotland code field detected:', scotCodeField, 'maxRecordCount:', scotMeta.maxRecordCount);
  const scotFc = await fetchArcGISGeoJsonCached(
    'scot_dz11_boundaries.geojson',
    'https://services1.arcgis.com/etUJqgud3DEym3ls/arcgis/rest/services/SNS_Data_Zone_2011/FeatureServer/0',
    scotCodeField,
    Math.min(scotMeta.maxRecordCount ?? 1000, 1000)
  );
  for (const f of scotFc.features) {
    const code = f.properties?.[scotCodeField]?.trim();
    if (code && f.geometry) geomByCode.set(code, f.geometry);
  }

  // NI official GeoJSON
  const niFc = await fetchNisraGeoJsonCached();
  const sampleProps = niFc.features[0]?.properties ?? {};
  const niCodeField =
    Object.keys(sampleProps).find((k) => /DZ2021.*(cd|code)|DataZone/i.test(k)) ?? 'DZ2021_cd';
  console.log('NI code field detected:', niCodeField, 'features:', niFc.features.length);
  for (const f of niFc.features) {
    const code = String(f.properties?.[niCodeField] ?? '').trim();
    if (code && f.geometry) geomByCode.set(code, f.geometry);
  }

  // Assert zero nulls across all 46,428 areas
  const stillMissing = meta.codes.filter((c) => !geomByCode.has(c));
  console.log(`Boundary join completeness: ${meta.codes.length - stillMissing.length}/${meta.codes.length} (missing: ${stillMissing.length})`);
  if (stillMissing.length > 0) {
    throw new Error(`Zero-null invariant violated; missing codes: ${stillMissing.slice(0, 10).join(', ')}`);
  }

  // 2. Build clean minimal GeoJSON FeatureCollection ordered by areaIdx
  const features: Array<GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, { i: number; c: number }>> = [];
  for (let idx = 0; idx < meta.codes.length; idx++) {
    const code = meta.codes[idx];
    const c = code.startsWith('E01') ? 0 : code.startsWith('W01') ? 1 : code.startsWith('S01') ? 2 : 3;
    features.push({
      type: 'Feature',
      id: idx,
      properties: { i: idx, c },
      geometry: geomByCode.get(code)!,
    });
  }
  const fc: GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon, { i: number; c: number }> = {
    type: 'FeatureCollection',
    features,
  };

  // 3. Build vector tile pyramid:
  // Overview z4..z6 uses tiny tolerance (0.35) so compact urban LSOAs do not vanish;
  // Detailed z7..z10 uses tolerance 1.8 (approx 5.7m per tile px at z10 extent 4096) for sleek loading & sharp MapLibre overzooming.
  console.log('Indexing overview tiles (z4..z6)...');
  type VtLayerInput = Parameters<typeof vtPbf.fromGeojsonVt>[0][string];
  interface VtTile extends VtLayerInput {
    features: VtLayerInput['features'];
  }
  interface GeoVtInstance {
    getTile(z: number, x: number, y: number): VtTile | null;
  }
  const GeojsonVtCtor = geojsonvt as unknown as new (
    data: GeoJSON.GeoJSON,
    options?: {
      maxZoom?: number;
      indexMaxZoom?: number;
      indexMaxPoints?: number;
      tolerance?: number;
      extent?: number;
      buffer?: number;
    }
  ) => GeoVtInstance;

  const overviewVt = new GeojsonVtCtor(fc, {
    maxZoom: 6,
    indexMaxZoom: 6,
    indexMaxPoints: 0,
    tolerance: 0.35,
    extent: 4096,
    buffer: 32,
  });

  // Detailed z7..z10 uses tolerance 0.85 (~4.5m at z10 extent 4096) for crisp urban block & river fidelity.
  console.log('Indexing detailed tiles (z7..z10)...');
  const detailVt = new GeojsonVtCtor(fc, {
    maxZoom: 10,
    indexMaxZoom: 6,
    indexMaxPoints: 100_000,
    tolerance: 0.85,
    extent: 4096,
    buffer: 32,
  });

  const inputTiles: InputTile[] = [];
  const encodeTile = (z: number, x: number, y: number, vt: GeoVtInstance): boolean => {
    if (!tileBboxIntersectsUK(z, x, y)) return false;
    const t = vt.getTile(z, x, y);
    if (!t || !t.features || t.features.length === 0) return false;
    const pbf = vtPbf.fromGeojsonVt({ areas: t }, { version: 2, extent: 4096 });
    inputTiles.push({ z, x, y, pbf });
    return true;
  };

  // z3..z6 from overviewVt (z3 covers mobile full-UK overview without dropping tiles)
  for (let z = 3; z <= 6; z++) {
    const n = 2 ** z;
    for (let x = 0; x < n; x++) {
      for (let y = 0; y < n; y++) {
        encodeTile(z, x, y, overviewVt);
      }
    }
  }

  // Recursive quadtree subdivision z7..z10 seeded from non-empty z6 tiles
  const queue: Array<[number, number, number]> = [];
  for (let x = 0; x < 64; x++) {
    for (let y = 0; y < 64; y++) {
      if (tileBboxIntersectsUK(6, x, y) && detailVt.getTile(6, x, y)?.features.length) {
        queue.push([6, x, y]);
      }
    }
  }
  while (queue.length > 0) {
    const [z, x, y] = queue.pop()!;
    if (z >= 10) continue;
    const nz = z + 1;
    for (const dx of [0, 1]) {
      for (const dy of [0, 1]) {
        const cx = x * 2 + dx;
        const cy = y * 2 + dy;
        if (encodeTile(nz, cx, cy, detailVt) && nz < 10) {
          queue.push([nz, cx, cy]);
        }
      }
    }
  }

  console.log(`Serializing ${inputTiles.length} vector tiles into ${PMTILES_PATH}...`);
  const summary = writePMTilesV3(
    PMTILES_PATH,
    inputTiles,
    {
      minZoom: 3,
      maxZoom: 10,
      minLon: -8.65,
      minLat: 49.86,
      maxLon: 1.77,
      maxLat: 60.86,
      centerZoom: 5.5,
      centerLon: -2.0,
      centerLat: 54.4,
    },
    {
      name: 'Breathing Isles UK Small Areas',
      format: 'pbf',
      vector_layers: [
        {
          id: 'areas',
          description: 'UK LSOA 2021 & Data Zones (zero null geometries)',
          minzoom: 3,
          maxzoom: 10,
          fields: { i: 'Number', c: 'Number' },
        },
      ],
    }
  );
  console.log('PMTiles summary:', { ...summary, sizeMB: (summary.fileBytes / (1024 * 1024)).toFixed(2) });

  // 4. Verify immediately with pmtiles@4.5.0 decoder
  const fileBuf = fs.readFileSync(PMTILES_PATH);
  const localSource: Source = {
    getKey: () => PMTILES_PATH,
    getBytes: async (offset, length) => {
      const slice = fileBuf.subarray(offset, offset + length);
      return {
        data: slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength),
      };
    },
  };
  const archive = new PMTiles(localSource);
  const header = await archive.getHeader();
  const londonTile = await archive.getZxy(10, 511, 340);
  if (!londonTile || londonTile.data.byteLength === 0) {
    throw new Error('London z10 verification tile missing from PMTiles!');
  }
  console.log('PMTiles verified OK:', {
    specVersion: header.specVersion,
    numAddressedTiles: header.numAddressedTiles,
    londonZ10Bytes: londonTile.data.byteLength,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
