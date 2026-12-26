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

async function fetchArcGISGeoJsonCached(
  filename: string,
  layerUrl: string,
  outFields: string,
  maxRecordCount = 2000
): Promise<GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon | null, Record<string, string>>> {
  fs.mkdirSync(SOURCES_DIR, { recursive: true });
  const target = path.join(SOURCES_DIR, filename);
  if (!REFRESH && fs.existsSync(target)) {
    return JSON.parse(fs.readFileSync(target, 'utf8'));
  }
  console.log(`Downloading ${filename} from ${layerUrl}...`);
  const countRes = await fetch(`${layerUrl}/query?where=1%3D1&returnCountOnly=true&f=json`);
  const countJson = (await countRes.json()) as { count: number };
  const total = countJson.count;
  const offsets: number[] = [];
  for (let o = 0; o < total; o += maxRecordCount) offsets.push(o);

  const features: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon | null, Record<string, string>>[] = [];
  const concurrency = 4;
  for (let i = 0; i < offsets.length; i += concurrency) {
    const batch = offsets.slice(i, i + concurrency);
    const results = await Promise.all(
      batch.map(async (offset) => {
        const url = `${layerUrl}/query?where=1%3D1&outFields=${encodeURIComponent(
          outFields
        )}&returnGeometry=true&geometryPrecision=5&resultOffset=${offset}&resultRecordCount=${maxRecordCount}&f=geojson`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status} at offset ${offset}`);
        return (await res.json()) as GeoJSON.FeatureCollection<
          GeoJSON.Polygon | GeoJSON.MultiPolygon | null,
          Record<string, string>
        >;
      })
    );
    for (const fc of results) {
      features.push(...(fc.features ?? []));
    }
    if ((i / concurrency) % 3 === 0) {
      console.log(`  ${filename}: fetched ${features.length}/${total}...`);
    }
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

  // 1. Fetch official un-dropped boundaries across UK
  const ewBsc = await fetchArcGISGeoJsonCached(
    'ew_lsoa21_bsc_boundaries.geojson',
    'https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/LSOA_2021_EW_BSC_V4_RUC/FeatureServer/0',
    'LSOA21CD',
    2000
  );

  // Check if any E&W code has missing or null geometry; backfill from full-extent BFE V10 if needed
  const geomByCode = new Map<string, GeoJSON.Polygon | GeoJSON.MultiPolygon>();
  for (const f of ewBsc.features) {
    const code = f.properties?.LSOA21CD?.trim();
    if (code && f.geometry) geomByCode.set(code, f.geometry);
  }
  const missingEw = meta.codes.filter(
    (c) => (c.startsWith('E01') || c.startsWith('W01')) && !geomByCode.has(c)
  );
  if (missingEw.length > 0) {
    console.log(`Found ${missingEw.length} missing/null E&W geometries in BSC_V4; fetching from BFE_V10...`);
    for (let i = 0; i < missingEw.length; i += 50) {
      const slice = missingEw.slice(i, i + 50).map((c) => `'${c}'`).join(',');
      const url = `https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/LSOA_2021_EW_BFE_V10_RUC/FeatureServer/3/query?where=${encodeURIComponent(
        `LSOA21CD IN (${slice})`
      )}&outFields=LSOA21CD&returnGeometry=true&geometryPrecision=5&f=geojson`;
      const fc = (await (await fetch(url)).json()) as GeoJSON.FeatureCollection<
        GeoJSON.Polygon | GeoJSON.MultiPolygon | null,
        { LSOA21CD: string }
      >;
      for (const f of fc.features ?? []) {
        if (f.properties?.LSOA21CD && f.geometry) {
          geomByCode.set(f.properties.LSOA21CD.trim(), f.geometry);
        }
      }
    }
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

  console.log('Indexing detailed tiles (z7..z10)...');
  const detailVt = new GeojsonVtCtor(fc, {
    maxZoom: 10,
    indexMaxZoom: 6,
    indexMaxPoints: 100_000,
    tolerance: 1.8,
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
