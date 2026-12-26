export const DEM_MAGIC = 0x554d4544; // "DEMU" little-endian
export const DEM_VERSION = 1;

export interface DemCityAnchor {
  name: string;
  lon: number;
  lat: number;
  x: number;
  z: number;
  elevM: number;
}

export interface DemMeta {
  version: number;
  generatedAt: string;
  width: number;
  height: number;
  maxElevationM: number;
  observedMaxM: number;
  worldWidth: number;
  worldDepth: number;
  verticalExaggeration: number;
  earthWidthKm: number;
  source: string;
  sourceUrl: string;
  licence: string;
  credit: string;
  tilesUsed: number;
  ukLandPixels: number;
  irelandLandPixels: number;
  cities: DemCityAnchor[];
}

export interface DecodedDem {
  width: number;
  height: number;
  maxElevationM: number;
  heightsM: Float32Array;
  region: Uint8Array; // 0 = ocean, 1 = UK (GB + NI), 2 = Ireland / Isle of Man
  coastDist: Uint8Array; // 0 = land/shore, 1..255 = distance out to sea
}

export function decodeDemBinary(buffer: ArrayBuffer): DecodedDem {
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  if (magic !== DEM_MAGIC) {
    throw new Error(`Invalid dem-uk.bin magic: 0x${magic.toString(16)}`);
  }
  const version = view.getUint16(4, true);
  if (version !== DEM_VERSION) {
    throw new Error(`Unsupported dem-uk.bin version: ${version}`);
  }
  const width = view.getUint16(6, true);
  const height = view.getUint16(8, true);
  const maxElevationM = view.getUint16(10, true);
  const count = width * height;

  const headerBytes = 16;
  const heightBytes = count * 2;
  const regionOffset = headerBytes + heightBytes;
  const distOffset = regionOffset + count;

  if (buffer.byteLength !== distOffset + count) {
    throw new Error(`DEM byte size mismatch: got ${buffer.byteLength}, expected ${distOffset + count}`);
  }

  const rawH = new Uint16Array(buffer, headerBytes, count);
  const heightsM = new Float32Array(count);
  const scale = maxElevationM / 65535;
  for (let i = 0; i < count; i++) {
    heightsM[i] = rawH[i] * scale;
  }

  const region = new Uint8Array(buffer, regionOffset, count);
  const coastDist = new Uint8Array(buffer, distOffset, count);

  return {
    width,
    height,
    maxElevationM,
    heightsM,
    region,
    coastDist,
  };
}
