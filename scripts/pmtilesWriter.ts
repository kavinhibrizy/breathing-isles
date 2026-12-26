import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { Compression, TileType, zxyToTileId, type Entry } from 'pmtiles';

export interface InputTile {
  z: number;
  x: number;
  y: number;
  pbf: Uint8Array;
}

function writeVarint(buf: number[], value: number): void {
  let v = value;
  while (v >= 0x80) {
    buf.push((v % 0x80) | 0x80);
    v = Math.floor(v / 128);
  }
  buf.push(v);
}

function serializeDirectory(entries: Entry[]): Buffer {
  const bytes: number[] = [];
  writeVarint(bytes, entries.length);

  let lastId = 0;
  for (const e of entries) {
    writeVarint(bytes, e.tileId - lastId);
    lastId = e.tileId;
  }
  for (const e of entries) writeVarint(bytes, e.runLength);
  for (const e of entries) writeVarint(bytes, e.length);
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (i > 0 && e.offset === entries[i - 1].offset + entries[i - 1].length) {
      writeVarint(bytes, 0);
    } else {
      writeVarint(bytes, e.offset + 1);
    }
  }
  return Buffer.from(bytes);
}

function setUint64(view: DataView, offset: number, val: number): void {
  const low = val >>> 0;
  const high = Math.floor(val / 0x100000000) >>> 0;
  view.setUint32(offset, low, true);
  view.setUint32(offset + 4, high, true);
}

export function writePMTilesV3(
  outPath: string,
  tiles: InputTile[],
  bounds: {
    minZoom: number;
    maxZoom: number;
    minLon: number;
    minLat: number;
    maxLon: number;
    maxLat: number;
    centerZoom: number;
    centerLon: number;
    centerLat: number;
  },
  metadataObj: Record<string, unknown>
): {
  fileBytes: number;
  addressedTiles: number;
  uniqueContents: number;
  rootDirBytes: number;
  leafDirsBytes: number;
} {
  // 1. Sort tiles by Hilbert TileId
  const sorted = tiles
    .map((t) => ({ tileId: zxyToTileId(t.z, t.x, t.y), pbf: t.pbf }))
    .sort((a, b) => a.tileId - b.tileId);

  // 2. Deduplicate identical compressed tile blobs and cluster offsets sequentially
  const blobOffsetByHash = new Map<string, { offset: number; length: number }>();
  const tileBlobs: Buffer[] = [];
  let dataCursor = 0;
  const rawEntries: Entry[] = [];

  for (const item of sorted) {
    const gz = zlib.gzipSync(item.pbf, { level: 9 });
    const hash = crypto.createHash('sha1').update(gz).digest('hex');
    const existing = blobOffsetByHash.get(hash);
    let offset: number;
    let length: number;
    if (existing) {
      offset = existing.offset;
      length = existing.length;
    } else {
      offset = dataCursor;
      length = gz.length;
      dataCursor += length;
      blobOffsetByHash.set(hash, { offset, length });
      tileBlobs.push(gz);
    }

    const prev = rawEntries[rawEntries.length - 1];
    if (prev && prev.offset === offset && prev.length === length && prev.tileId + prev.runLength === item.tileId) {
      prev.runLength++;
    } else {
      rawEntries.push({ tileId: item.tileId, offset, length, runLength: 1 });
    }
  }

  const metadataGz = zlib.gzipSync(Buffer.from(JSON.stringify(metadataObj), 'utf8'), { level: 9 });
  const maxInitialRoot = 16384 - 127 - metadataGz.length;

  // 3. Build root directory (+ leaf directories only if gzipped root exceeds 16KB budget)
  let rootDirGz = zlib.gzipSync(serializeDirectory(rawEntries), { level: 9 });
  const leafDirBlobs: Buffer[] = [];
  let leafDirLenTotal = 0;

  if (rootDirGz.length > maxInitialRoot) {
    // Split cleanly into chunks targeting <= 4096 entries per leaf so root stays well under 16 KB
    let chunkSize = Math.max(512, Math.ceil(rawEntries.length / 24));
    while (true) {
      leafDirBlobs.length = 0;
      let leafCursor = 0;
      const rootEntries: Entry[] = [];
      for (let start = 0; start < rawEntries.length; start += chunkSize) {
        const slice = rawEntries.slice(start, start + chunkSize);
        const leafGz = zlib.gzipSync(serializeDirectory(slice), { level: 9 });
        rootEntries.push({
          tileId: slice[0].tileId,
          offset: leafCursor,
          length: leafGz.length,
          runLength: 0,
        });
        leafCursor += leafGz.length;
        leafDirBlobs.push(leafGz);
      }
      const candRootGz = zlib.gzipSync(serializeDirectory(rootEntries), { level: 9 });
      if (candRootGz.length <= maxInitialRoot || chunkSize >= rawEntries.length) {
        rootDirGz = candRootGz;
        leafDirLenTotal = leafCursor;
        break;
      }
      chunkSize *= 2;
    }
  }

  // 4. Compute exact file section byte offsets:
  // Header (127) | RootDir | Metadata | LeafDirs | TileData
  const rootDirOffset = 127;
  const jsonMetadataOffset = rootDirOffset + rootDirGz.length;
  const leafDirOffset = jsonMetadataOffset + metadataGz.length;
  const tileDataOffset = leafDirOffset + leafDirLenTotal;

  const header = Buffer.alloc(127);
  header.write('PMTiles', 0, 'ascii');
  header.writeUInt8(3, 7);
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  setUint64(view, 8, rootDirOffset);
  setUint64(view, 16, rootDirGz.length);
  setUint64(view, 24, jsonMetadataOffset);
  setUint64(view, 32, metadataGz.length);
  setUint64(view, 40, leafDirOffset);
  setUint64(view, 48, leafDirLenTotal);
  setUint64(view, 56, tileDataOffset);
  setUint64(view, 64, dataCursor);
  setUint64(view, 72, sorted.length);
  setUint64(view, 80, rawEntries.length);
  setUint64(view, 88, tileBlobs.length);
  header.writeUInt8(1, 96); // clustered = true
  header.writeUInt8(Compression.Gzip, 97);
  header.writeUInt8(Compression.Gzip, 98);
  header.writeUInt8(TileType.Mvt, 99);
  header.writeUInt8(bounds.minZoom, 100);
  header.writeUInt8(bounds.maxZoom, 101);
  view.setInt32(102, Math.round(bounds.minLon * 1e7), true);
  view.setInt32(106, Math.round(bounds.minLat * 1e7), true);
  view.setInt32(110, Math.round(bounds.maxLon * 1e7), true);
  view.setInt32(114, Math.round(bounds.maxLat * 1e7), true);
  header.writeUInt8(bounds.centerZoom, 118);
  view.setInt32(119, Math.round(bounds.centerLon * 1e7), true);
  view.setInt32(123, Math.round(bounds.centerLat * 1e7), true);

  const fd = fs.openSync(outPath, 'w');
  try {
    fs.writeSync(fd, header);
    fs.writeSync(fd, rootDirGz);
    fs.writeSync(fd, metadataGz);
    for (const lb of leafDirBlobs) fs.writeSync(fd, lb);
    for (const tb of tileBlobs) fs.writeSync(fd, tb);
  } finally {
    fs.closeSync(fd);
  }

  return {
    fileBytes: tileDataOffset + dataCursor,
    addressedTiles: sorted.length,
    uniqueContents: tileBlobs.length,
    rootDirBytes: rootDirGz.length,
    leafDirsBytes: leafDirLenTotal,
  };
}
