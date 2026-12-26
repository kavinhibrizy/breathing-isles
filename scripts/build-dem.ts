import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fromUrl } from 'geotiff';
import { feature } from 'topojson-client';
import type * as TopoJSON from 'topojson-specification';
import type * as GeoJSON from 'geojson';
import { createUKTransverseMercator } from '../src/lib/areasCodec';

const OUT_DIR = path.resolve('public', 'data');
const BASE_URL = 'https://copernicus-dem-30m.s3.amazonaws.com';

const GRID_W = 320;
const GRID_H = 416;

// Geographic bounds covering GB, NI, Ireland, Orkney, Shetland + sea margin
const LON_MIN = -11.0;
const LON_MAX = 2.4;
const LAT_MIN = 49.4;
const LAT_MAX = 61.2;

const VERTICAL_EXAGGERATION = 12; // stated plainly in UI note

interface TileRaster {
  lon0: number;
  lat0: number;
  width: number;
  height: number;
  data: Float32Array;
}

function parseTileKey(name: string): { lon0: number; lat0: number } | null {
  const m = /^Copernicus_DSM_COG_10_([NS])(\d{2})_00_([EW])(\d{3})_00_DEM$/.exec(name);
  if (!m) return null;
  const lat = (m[1] === 'N' ? 1 : -1) * Number(m[2]);
  const lon = (m[3] === 'E' ? 1 : -1) * Number(m[4]);
  return { lon0: lon, lat0: lat };
}

function ringContains(ring: number[][], lon: number, lat: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

interface PolyBox {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  outer: number[][];
  holes: number[][][];
}

function extractUKPolygons(topoPath: string): PolyBox[] {
  const topo = JSON.parse(fs.readFileSync(topoPath, 'utf8')) as TopoJSON.Topology;
  const fc = feature(topo, topo.objects.countries) as unknown as GeoJSON.FeatureCollection;
  const boxes: PolyBox[] = [];

  const pushPoly = (coords: number[][][]) => {
    const outer = coords[0];
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const [lon, lat] of outer) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    boxes.push({ minLon, maxLon, minLat, maxLat, outer, holes: coords.slice(1) });
  };

  for (const f of fc.features) {
    const g = f.geometry;
    if (g.type === 'Polygon') pushPoly(g.coordinates);
    else if (g.type === 'MultiPolygon') {
      for (const poly of g.coordinates) pushPoly(poly);
    }
  }
  return boxes;
}

function isInsideUK(lon: number, lat: number, boxes: PolyBox[]): boolean {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (lon < b.minLon || lon > b.maxLon || lat < b.minLat || lat > b.maxLat) continue;
    if (!ringContains(b.outer, lon, lat)) continue;
    let inHole = false;
    for (let h = 0; h < b.holes.length; h++) {
      if (ringContains(b.holes[h], lon, lat)) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

function sampleTile(tile: TileRaster, lon: number, lat: number): number {
  const fx = (lon - tile.lon0) * (tile.width - 1);
  const fy = (tile.lat0 + 1 - lat) * (tile.height - 1);
  const x0 = Math.max(0, Math.min(tile.width - 1, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(tile.height - 1, Math.floor(fy)));
  const x1 = Math.min(tile.width - 1, x0 + 1);
  const y1 = Math.min(tile.height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const v00 = tile.data[y0 * tile.width + x0];
  const v10 = tile.data[y0 * tile.width + x1];
  const v01 = tile.data[y1 * tile.width + x0];
  const v11 = tile.data[y1 * tile.width + x1];

  const top = v00 + (v10 - v00) * tx;
  const bot = v01 + (v11 - v01) * tx;
  return top + (bot - top) * ty;
}

async function fetchOverviewTile(tileName: string, lon0: number, lat0: number): Promise<TileRaster | null> {
  const url = `${BASE_URL}/${tileName}/${tileName}.tif`;
  try {
    const tiff = await fromUrl(url);
    const n = await tiff.getImageCount();
    const img = await tiff.getImage(n - 1); // lowest overview ~300x450 or ~150x450
    const width = img.getWidth();
    const height = img.getHeight();
    const rasters = await img.readRasters();
    const raw = rasters[0] as ArrayLike<number>;
    const data = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      const v = raw[i];
      data[i] = Number.isFinite(v) && v > -50 ? v : 0;
    }
    return { lon0, lat0, width, height, data };
  } catch (err) {
    console.warn(`Skipping ${tileName}:`, err instanceof Error ? err.message : err);
    return null;
  }
}

async function main() {
  console.log('Fetching Copernicus DEM GLO-30 tile list...');
  const listRes = await fetch(`${BASE_URL}/tileList.txt`);
  if (!listRes.ok) throw new Error(`HTTP ${listRes.status} fetching tileList.txt`);
  const listText = await listRes.text();

  const targets: Array<{ name: string; lon0: number; lat0: number }> = [];
  for (const line of listText.split(/\r?\n/)) {
    const name = line.trim();
    const parsed = parseTileKey(name);
    if (!parsed) continue;
    // Only skip pure deep-Atlantic / far-Norway ocean tiles outside UK & Ireland
    if (parsed.lon0 >= LON_MIN - 1 && parsed.lon0 <= LON_MAX && parsed.lat0 >= LAT_MIN - 1 && parsed.lat0 <= LAT_MAX) {
      if (parsed.lat0 === 49 && parsed.lon0 >= -2) continue; // France coast south of Channel
      if (parsed.lon0 >= 2 && parsed.lat0 >= 54) continue; // North Sea / Norway
      targets.push({ name, ...parsed });
    }
  }
  console.log(`Downloading low-res COG overviews for ${targets.length} GLO-30 tiles...`);

  const tileMap = new Map<string, TileRaster>();
  const CONCURRENCY = 8;
  for (let i = 0; i < targets.length; i += CONCURRENCY) {
    const batch = targets.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map((t) => fetchOverviewTile(t.name, t.lon0, t.lat0))
    );
    for (let j = 0; j < batch.length; j++) {
      const res = results[j];
      if (res) tileMap.set(`${batch[j].lon0}_${batch[j].lat0}`, res);
    }
    if ((i + CONCURRENCY) % 24 === 0 || i + CONCURRENCY >= targets.length) {
      console.log(`  fetched ${Math.min(i + CONCURRENCY, targets.length)} / ${targets.length}`);
    }
  }

  console.log('Extracting UK nation polygons from public/data/coastline.topojson...');
  const ukBoxes = extractUKPolygons(path.join(OUT_DIR, 'coastline.topojson'));

  const proj = createUKTransverseMercator();
  const sampleCorners = [
    proj([LON_MIN, LAT_MIN])!,
    proj([LON_MAX, LAT_MIN])!,
    proj([LON_MIN, LAT_MAX])!,
    proj([LON_MAX, LAT_MAX])!,
  ];
  const minX = Math.min(...sampleCorners.map((c) => c[0]));
  const maxX = Math.max(...sampleCorners.map((c) => c[0]));
  const minY = Math.min(...sampleCorners.map((c) => c[1]));
  const maxY = Math.max(...sampleCorners.map((c) => c[1]));

  // Keep square pixels in projected space
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const centerX = (minX + maxX) * 0.5;
  const centerY = (minY + maxY) * 0.5;
  const targetAspect = GRID_W / GRID_H;
  let halfW = spanX * 0.5;
  let halfH = spanY * 0.5;
  if (spanX / spanY > targetAspect) {
    halfH = halfW / targetAspect;
  } else {
    halfW = halfH * targetAspect;
  }

  const worldWidth = 14.0;
  const worldDepth = worldWidth / targetAspect;

  const heightMeters = new Float32Array(GRID_W * GRID_H);
  const region = new Uint8Array(GRID_W * GRID_H);
  let maxElevationM = 0;
  let ukPixels = 0;
  let irelandPixels = 0;
  let missingUkTiles = 0;

  for (let gz = 0; gz < GRID_H; gz++) {
    const v = gz / (GRID_H - 1);
    const py = centerY - halfH + v * (halfH * 2); // North = low gz (negative z in 3D when mapped cleanly)
    for (let gx = 0; gx < GRID_W; gx++) {
      const u = gx / (GRID_W - 1);
      const px = centerX - halfW + u * (halfW * 2);
      const inv = proj.invert?.([px, py]);
      if (!inv) continue;
      const [lon, lat] = inv;

      const idx = gz * GRID_W + gx;
      const tileLon = Math.floor(lon);
      const tileLat = Math.floor(lat);
      const tile = tileMap.get(`${tileLon}_${tileLat}`);
      const elev = tile ? sampleTile(tile, lon, lat) : 0;

      const inUK = isInsideUK(lon, lat, ukBoxes);
      const inIrelandBox = lon >= -10.8 && lon <= -5.35 && lat >= 51.3 && lat <= 55.48;
      const inIsleOfManBox = lon >= -4.85 && lon <= -4.25 && lat >= 54.02 && lat <= 54.45;

      if (inUK) {
        if (!tile) missingUkTiles++;
        region[idx] = 1;
        const h = Math.max(0.5, elev);
        heightMeters[idx] = h;
        if (h > maxElevationM) maxElevationM = h;
        ukPixels++;
      } else if ((inIrelandBox || inIsleOfManBox) && elev > 0.6) {
        region[idx] = 2;
        const h = Math.max(0.5, elev);
        heightMeters[idx] = h;
        if (h > maxElevationM) maxElevationM = h;
        irelandPixels++;
      } else {
        region[idx] = 0;
        heightMeters[idx] = 0;
      }
    }
  }
  if (missingUkTiles > 0) {
    console.warn(`WARNING: ${missingUkTiles} UK land pixels had no DEM tile!`);
  }

  // Smooth coastline distance field using multi-source BFS (max 28 cells out to sea)
  const MAX_DIST_CELLS = 28;
  const distGrid = new Uint16Array(GRID_W * GRID_H);
  distGrid.fill(65535);
  const queue = new Int32Array(GRID_W * GRID_H);
  let qHead = 0;
  let qTail = 0;

  for (let i = 0; i < GRID_W * GRID_H; i++) {
    if (region[i] > 0) {
      distGrid[i] = 0;
      queue[qTail++] = i;
    }
  }

  const dirs = [-1, 1, -GRID_W, GRID_W];
  while (qHead < qTail) {
    const cur = queue[qHead++];
    const curD = distGrid[cur];
    if (curD >= MAX_DIST_CELLS) continue;
    const cx = cur % GRID_W;
    const cy = (cur - cx) / GRID_W;
    for (let d = 0; d < 4; d++) {
      const nIdx = cur + dirs[d];
      if (d === 0 && cx === 0) continue;
      if (d === 1 && cx === GRID_W - 1) continue;
      if (d === 2 && cy === 0) continue;
      if (d === 3 && cy === GRID_H - 1) continue;
      if (distGrid[nIdx] > curD + 1) {
        distGrid[nIdx] = curD + 1;
        queue[qTail++] = nIdx;
      }
    }
  }

  const coastDist = new Uint8Array(GRID_W * GRID_H);
  for (let i = 0; i < GRID_W * GRID_H; i++) {
    coastDist[i] = Math.min(255, Math.round((Math.min(MAX_DIST_CELLS, distGrid[i]) / MAX_DIST_CELLS) * 255));
  }

  // Quantise elevation to Uint16
  const maxElevCeil = Math.ceil(maxElevationM / 10) * 10;
  const heightQ = new Uint16Array(GRID_W * GRID_H);
  for (let i = 0; i < GRID_W * GRID_H; i++) {
    heightQ[i] = Math.min(65535, Math.round((heightMeters[i] / maxElevCeil) * 65535));
  }

  // Pack binary: 16-byte header + Uint16 height + Uint8 region + Uint8 coastDist
  const headerBytes = 16;
  const heightBytes = GRID_W * GRID_H * 2;
  const regionBytes = GRID_W * GRID_H;
  const distBytes = GRID_W * GRID_H;
  const outBuf = Buffer.alloc(headerBytes + heightBytes + regionBytes + distBytes);
  outBuf.write('DEMU', 0, 'ascii');
  outBuf.writeUInt16LE(1, 4); // version
  outBuf.writeUInt16LE(GRID_W, 6);
  outBuf.writeUInt16LE(GRID_H, 8);
  outBuf.writeUInt16LE(maxElevCeil, 10);
  outBuf.writeUInt32LE(0, 12);

  new Uint16Array(outBuf.buffer, outBuf.byteOffset + headerBytes, GRID_W * GRID_H).set(heightQ);
  new Uint8Array(outBuf.buffer, outBuf.byteOffset + headerBytes + heightBytes, GRID_W * GRID_H).set(region);
  new Uint8Array(
    outBuf.buffer,
    outBuf.byteOffset + headerBytes + heightBytes + regionBytes,
    GRID_W * GRID_H
  ).set(coastDist);

  // Project city anchor coordinates into diorama world space (x, z) + ground height y
  const CITIES = [
    { name: 'London', lon: -0.1276, lat: 51.5072 },
    { name: 'Manchester', lon: -2.2426, lat: 53.4808 },
    { name: 'Birmingham', lon: -1.8904, lat: 52.4862 },
    { name: 'Edinburgh', lon: -3.1883, lat: 55.9533 },
    { name: 'Glasgow', lon: -4.2518, lat: 55.8642 },
    { name: 'Cardiff', lon: -3.1791, lat: 51.4816 },
    { name: 'Belfast', lon: -5.9301, lat: 54.5973 },
  ];

  const cities = CITIES.map((city) => {
    const p = proj([city.lon, city.lat])!;
    const u = (p[0] - (centerX - halfW)) / (halfW * 2);
    const v = (p[1] - (centerY - halfH)) / (halfH * 2);
    const gx = Math.max(0, Math.min(GRID_W - 1, Math.round(u * (GRID_W - 1))));
    const gz = Math.max(0, Math.min(GRID_H - 1, Math.round(v * (GRID_H - 1))));
    const elevM = heightMeters[gz * GRID_W + gx];
    return {
      name: city.name,
      lon: city.lon,
      lat: city.lat,
      x: Number(((u - 0.5) * worldWidth).toFixed(4)),
      z: Number(((v - 0.5) * worldDepth).toFixed(4)),
      elevM: Number(elevM.toFixed(1)),
    };
  });

  const demMeta = {
    version: 1,
    generatedAt: new Date().toISOString(),
    width: GRID_W,
    height: GRID_H,
    maxElevationM: maxElevCeil,
    observedMaxM: Number(maxElevationM.toFixed(1)),
    worldWidth,
    worldDepth,
    verticalExaggeration: VERTICAL_EXAGGERATION,
    earthWidthKm: 1090, // approx east-west span for scale sanity
    source: 'Copernicus DEM GLO-30 (ESA / Airbus)',
    sourceUrl: 'https://registry.opendata.aws/copernicus-dem/',
    licence: 'Copernicus DEM Licence (free, open, attribution required)',
    credit:
      'Elevation data: © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018 provided under COPERNICUS by the European Union and ESA; accessed via AWS Open Data.',
    tilesUsed: tileMap.size,
    ukLandPixels: ukPixels,
    irelandLandPixels: irelandPixels,
    cities,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'dem-uk.bin'), outBuf);
  fs.writeFileSync(path.join(OUT_DIR, 'dem-uk.json'), JSON.stringify(demMeta, null, 2));

  const gzSize = zlib.gzipSync(outBuf).length;
  console.log('Generated dem-uk.bin + dem-uk.json:', {
    rawBytes: outBuf.length,
    gzBytes: gzSize,
    maxElevM: maxElevationM.toFixed(1),
    ukPixels,
    irelandPixels,
    missingUkTiles,
    tilesUsed: tileMap.size,
    cities,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
