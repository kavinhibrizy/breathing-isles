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

// High-resolution heightmap & normal/hillshade textures (total raw size kept < 2 MB)
const GRID_W = 1024;
const GRID_H = 1330;
const COAST_W = 512;
const COAST_H = 665;

// Geographic bounds covering GB (Cornwall & Kent to Shetland), NI, Ireland + sea margin
const LON_MIN = -11.0;
const LON_MAX = 2.4;
const LAT_MIN = 49.4;
const LAT_MAX = 61.2;

const VERTICAL_EXAGGERATION = 7; // stated plainly in UI note

interface TileRaster {
  lon0: number;
  lat0: number;
  width: number;
  height: number;
  data: Float32Array;
}

// Pure-Node PNG encoder (zero extra dependencies)
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width: number, height: number, colorType: 0 | 2 | 6, pixels: Uint8Array): Buffer {
  const bpp = colorType === 0 ? 1 : colorType === 2 ? 3 : 4;
  const rowBytes = width * bpp;
  const raw = Buffer.alloc((rowBytes + 1) * height);

  // Use Sub filter (type 1) for much better compression on smooth elevation & normal maps
  for (let y = 0; y < height; y++) {
    const outRow = y * (rowBytes + 1);
    raw[outRow] = 1;
    const inRow = y * rowBytes;
    for (let x = 0; x < rowBytes; x++) {
      const cur = pixels[inRow + x];
      const left = x >= bpp ? pixels[inRow + x - bpp] : 0;
      raw[outRow + 1 + x] = (cur - left) & 0xff;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = colorType; // 0=gray, 2=RGB, 6=RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', compressed), pngChunk('IEND', Buffer.alloc(0))]);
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
    // Use overview level 2 (600x900, ~185m/px) for crisp ridges & valleys
    const level = Math.max(0, n - 2);
    const img = await tiff.getImage(level);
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
    if (parsed.lon0 >= LON_MIN - 1 && parsed.lon0 <= LON_MAX && parsed.lat0 >= LAT_MIN - 1 && parsed.lat0 <= LAT_MAX) {
      if (parsed.lat0 === 49 && parsed.lon0 >= -2) continue; // France south of Channel
      if (parsed.lon0 >= 2 && parsed.lat0 >= 54) continue; // North Sea / Norway
      targets.push({ name, ...parsed });
    }
  }
  console.log(`Downloading crisp overview (level n-2, ~600x900) for ${targets.length} GLO-30 tiles...`);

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
  const cellSizeKm = 1090 / GRID_W; // ~1.06 km per pixel in projected space
  const worldCellX = worldWidth / (GRID_W - 1);
  const worldCellZ = worldDepth / (GRID_H - 1);

  const heightMeters = new Float32Array(GRID_W * GRID_H);
  const region = new Uint8Array(GRID_W * GRID_H);
  let maxElevationM = 0;
  let ukPixels = 0;
  let irelandPixels = 0;
  let missingUkTiles = 0;

  let ukMinX = Infinity;
  let ukMaxX = -Infinity;
  let ukMinZ = Infinity;
  let ukMaxZ = -Infinity;

  for (let gz = 0; gz < GRID_H; gz++) {
    const v = gz / (GRID_H - 1);
    const py = centerY - halfH + v * (halfH * 2);
    const wz = (v - 0.5) * worldDepth;
    for (let gx = 0; gx < GRID_W; gx++) {
      const u = gx / (GRID_W - 1);
      const px = centerX - halfW + u * (halfW * 2);
      const wx = (u - 0.5) * worldWidth;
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
        if (wx < ukMinX) ukMinX = wx;
        if (wx > ukMaxX) ukMaxX = wx;
        if (wz < ukMinZ) ukMinZ = wz;
        if (wz > ukMaxZ) ukMaxZ = wz;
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

  const maxElevCeil = Math.ceil(maxElevationM / 10) * 10;

  // 1) Height + region PNG (1024x1330 RGBA: R=hHi, G=hLo, B=region, A=255)
  const heightRgba = new Uint8Array(GRID_W * GRID_H * 4);
  for (let i = 0; i < GRID_W * GRID_H; i++) {
    const q = Math.min(65535, Math.round((heightMeters[i] / maxElevCeil) * 65535));
    const o = i * 4;
    heightRgba[o] = (q >> 8) & 0xff;
    heightRgba[o + 1] = q & 0xff;
    heightRgba[o + 2] = region[i] === 1 ? 255 : region[i] === 2 ? 128 : 0;
    heightRgba[o + 3] = 255;
  }

  // 2) Normal map + baked multi-azimuth hillshade PNG (1024x1330 RGB)
  // Using real metric slopes exaggerated moderately so ridges & valleys pop clearly even at 7x
  const normalScale = (VERTICAL_EXAGGERATION * 1.45) / (cellSizeKm * 1000);
  const sunA = [-0.62, 0.42, 0.66]; // primary low SW-W sun
  const sunALen = Math.hypot(sunA[0], sunA[1], sunA[2]);
  const sAx = sunA[0] / sunALen;
  const sAy = sunA[1] / sunALen;
  const sAz = sunA[2] / sunALen;
  const sunB = [-0.78, 0.50, -0.36]; // secondary NW oblique fill for E-W valley contrast
  const sunBLen = Math.hypot(sunB[0], sunB[1], sunB[2]);
  const sBx = sunB[0] / sunBLen;
  const sBy = sunB[1] / sunBLen;
  const sBz = sunB[2] / sunBLen;

  const reliefRgb = new Uint8Array(GRID_W * GRID_H * 3);
  for (let y = 0; y < GRID_H; y++) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(GRID_H - 1, y + 1);
    for (let x = 0; x < GRID_W; x++) {
      const idx = y * GRID_W + x;
      const o = idx * 3;
      if (region[idx] === 0) {
        reliefRgb[o] = 128;
        reliefRgb[o + 1] = 128;
        reliefRgb[o + 2] = 128;
        continue;
      }
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(GRID_W - 1, x + 1);

      const hL = heightMeters[y * GRID_W + x0];
      const hR = heightMeters[y * GRID_W + x1];
      const hU = heightMeters[y0 * GRID_W + x];
      const hD = heightMeters[y1 * GRID_W + x];

      // World-space unit normal (Y up)
      let nx = -(hR - hL) * 0.5 * normalScale;
      let nz = -(hD - hU) * 0.5 * normalScale;
      let ny = 1.0;
      const nLen = Math.hypot(nx, ny, nz);
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;

      // Subtle valley concavity AO term from Laplacian
      const hC = heightMeters[idx];
      const avgNeighbor = (hL + hR + hU + hD) * 0.25;
      const concavity = Math.max(-1, Math.min(1, (hC - avgNeighbor) / 18));

      // Multi-azimuth hillshade (0..1)
      const lambertA = Math.max(0, nx * sAx + ny * sAy + nz * sAz);
      const lambertB = Math.max(0, nx * sBx + ny * sBy + nz * sBz);
      const hs = Math.max(0, Math.min(1, 0.26 + lambertA * 0.58 + lambertB * 0.22 + concavity * 0.08));

      reliefRgb[o] = Math.round((nx * 0.5 + 0.5) * 255);
      reliefRgb[o + 1] = Math.round((nz * 0.5 + 0.5) * 255);
      reliefRgb[o + 2] = Math.round(hs * 255);
    }
  }

  // 3) Smooth coastline distance field at 512x665 (grayscale PNG)
  const MAX_DIST_CELLS = 28;
  const smallLand = new Uint8Array(COAST_W * COAST_H);
  for (let sy = 0; sy < COAST_H; sy++) {
    const gy = Math.min(GRID_H - 1, sy * 2);
    for (let sx = 0; sx < COAST_W; sx++) {
      const gx = Math.min(GRID_W - 1, sx * 2);
      const anyLand =
        region[gy * GRID_W + gx] > 0 ||
        region[gy * GRID_W + Math.min(GRID_W - 1, gx + 1)] > 0 ||
        region[Math.min(GRID_H - 1, gy + 1) * GRID_W + gx] > 0 ||
        region[Math.min(GRID_H - 1, gy + 1) * GRID_W + Math.min(GRID_W - 1, gx + 1)] > 0;
      smallLand[sy * COAST_W + sx] = anyLand ? 1 : 0;
    }
  }

  const distGrid = new Uint16Array(COAST_W * COAST_H);
  distGrid.fill(65535);
  const queue = new Int32Array(COAST_W * COAST_H);
  let qHead = 0;
  let qTail = 0;
  for (let i = 0; i < COAST_W * COAST_H; i++) {
    if (smallLand[i] > 0) {
      distGrid[i] = 0;
      queue[qTail++] = i;
    }
  }
  const dirs = [-1, 1, -COAST_W, COAST_W];
  while (qHead < qTail) {
    const cur = queue[qHead++];
    const curD = distGrid[cur];
    if (curD >= MAX_DIST_CELLS) continue;
    const cx = cur % COAST_W;
    const cy = (cur - cx) / COAST_W;
    for (let d = 0; d < 4; d++) {
      const nIdx = cur + dirs[d];
      if (d === 0 && cx === 0) continue;
      if (d === 1 && cx === COAST_W - 1) continue;
      if (d === 2 && cy === 0) continue;
      if (d === 3 && cy === COAST_H - 1) continue;
      if (distGrid[nIdx] > curD + 1) {
        distGrid[nIdx] = curD + 1;
        queue[qTail++] = nIdx;
      }
    }
  }
  const coastGray = new Uint8Array(COAST_W * COAST_H);
  for (let i = 0; i < COAST_W * COAST_H; i++) {
    coastGray[i] = Math.min(255, Math.round((Math.min(MAX_DIST_CELLS, distGrid[i]) / MAX_DIST_CELLS) * 255));
  }

  // Write PNG files
  const heightPng = encodePng(GRID_W, GRID_H, 6, heightRgba);
  const reliefPng = encodePng(GRID_W, GRID_H, 2, reliefRgb);
  const coastPng = encodePng(COAST_W, COAST_H, 0, coastGray);

  fs.writeFileSync(path.join(OUT_DIR, 'dem-uk-height.png'), heightPng);
  fs.writeFileSync(path.join(OUT_DIR, 'dem-uk-relief.png'), reliefPng);
  fs.writeFileSync(path.join(OUT_DIR, 'dem-uk-coast.png'), coastPng);

  // Remove obsolete v1 binary if present
  const oldBin = path.join(OUT_DIR, 'dem-uk.bin');
  if (fs.existsSync(oldBin)) fs.unlinkSync(oldBin);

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
    version: 2,
    generatedAt: new Date().toISOString(),
    width: GRID_W,
    height: GRID_H,
    coastWidth: COAST_W,
    coastHeight: COAST_H,
    maxElevationM: maxElevCeil,
    observedMaxM: Number(maxElevationM.toFixed(1)),
    worldWidth,
    worldDepth,
    worldCellX: Number(worldCellX.toFixed(5)),
    worldCellZ: Number(worldCellZ.toFixed(5)),
    ukBounds: {
      minX: Number(ukMinX.toFixed(4)),
      maxX: Number(ukMaxX.toFixed(4)),
      minZ: Number(ukMinZ.toFixed(4)),
      maxZ: Number(ukMaxZ.toFixed(4)),
    },
    verticalExaggeration: VERTICAL_EXAGGERATION,
    earthWidthKm: 1090,
    files: {
      height: '/data/dem-uk-height.png',
      relief: '/data/dem-uk-relief.png',
      coast: '/data/dem-uk-coast.png',
    },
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

  fs.writeFileSync(path.join(OUT_DIR, 'dem-uk.json'), JSON.stringify(demMeta, null, 2));

  const totalRaw = heightPng.length + reliefPng.length + coastPng.length;
  console.log('Generated 1024-wide DEM assets:', {
    heightPngBytes: heightPng.length,
    reliefPngBytes: reliefPng.length,
    coastPngBytes: coastPng.length,
    totalRawBytes: totalRaw,
    totalRawMB: (totalRaw / (1024 * 1024)).toFixed(2),
    maxElevM: maxElevationM.toFixed(1),
    ukPixels,
    irelandPixels,
    missingUkTiles,
    tilesUsed: tileMap.size,
    ukBounds: demMeta.ukBounds,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});