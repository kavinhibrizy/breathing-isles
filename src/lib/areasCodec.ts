import { geoTransverseMercator, type GeoProjection } from 'd3-geo';

export const BINARY_MAGIC = 0x53495242; // "BRIS" little-endian
export const BINARY_VERSION = 2;
export const MISSING_LA_INDEX = 0xffff;

export const VALUE_COLUMNS = [
  'sum',
  'physical_activity',
  'air_quality',
  'noise',
  'excess_cold',
  'diet_change',
  'dampness',
  'excess_heat',
  'road_repairs',
  'road_safety',
  'congestion',
  'hassle_costs',
] as const;

export type ValueColumnKey = (typeof VALUE_COLUMNS)[number];

export const CSV_TO_COLUMN_KEY: Record<string, ValueColumnKey> = {
  Total: 'sum',
  'Physical activity': 'physical_activity',
  'Air quality': 'air_quality',
  Noise: 'noise',
  'Excess cold': 'excess_cold',
  'Diet change': 'diet_change',
  Dampness: 'dampness',
  'Excess heat': 'excess_heat',
  'Road repairs': 'road_repairs',
  'Road safety': 'road_safety',
  Congestion: 'congestion',
  'Hassle costs': 'hassle_costs',
};

export const COLUMN_LABELS: Record<ValueColumnKey, string> = {
  sum: 'Net total',
  physical_activity: 'Physical activity',
  air_quality: 'Air quality',
  noise: 'Noise',
  excess_cold: 'Excess cold',
  diet_change: 'Diet change',
  dampness: 'Dampness',
  excess_heat: 'Excess heat',
  road_repairs: 'Road repairs',
  road_safety: 'Road safety',
  congestion: 'Congestion',
  hassle_costs: 'Longer travel times',
};

export const COLUMN_SOURCE_NOTES: Partial<Record<ValueColumnKey, string>> = {
  hassle_costs: 'Modelled as "Hassle costs" in the CB7 source dataset',
  excess_heat:
    'Near zero across the UK (98th percentile under £10 per area / £0.01 per person); scale held rather than stretched',
};

export interface ColumnMeta {
  key: ValueColumnKey;
  label: string;
  sourceNote: string | null;
  scale: number;
  min: number;
  max: number;
  median: number;
  mean: number;
  p02: number;
  p98: number;
  p98Abs: number;
  displayClipPerArea: number;
  perPersonMean: number;
  perPersonMedian: number;
  perPersonP02: number;
  perPersonP98: number;
  perPersonP98Abs: number;
  displayClipPerPersonGbp: number;
  isNearZero: boolean;
  total: number;
  negatives: number;
  zeros: number;
}

export interface ProjectionParams {
  type: 'transverseMercator';
  rotate: [number, number, number];
  centerX: number;
  centerZ: number;
  halfSpan: number;
  coordScale: number;
}

export interface BinaryLayout {
  headerBytes: number;
  xOffset: number;
  zOffset: number;
  valueOffsets: number[];
  populationOffset: number;
  laIdxOffset: number;
  countryOffset: number;
  hasDataOffset: number;
  totalBytes: number;
}

export interface CountrySummary {
  index: number;
  prefix: 'E01' | 'W01' | 'S01' | 'N20';
  name: string;
  totalAreas: number;
  modelledAreas: number;
  noDataAreas: number;
  totalSum: number;
  population: number;
  perPersonWeightedMean: number;
  perPersonAreaMedian: number;
  perPersonAreaQ1: number;
  perPersonAreaQ3: number;
  negativeNetCount: number;
}

export interface LocalAuthoritySummary {
  code: string;
  name: string;
  countryIdx: number;
  totalAreas: number;
  modelledAreas: number;
  noDataAreas: number;
  totalSum: number;
  population: number;
  perPersonWeightedMean: number;
}

export interface CityAnchor {
  name: string;
  xNorm: number;
  zNorm: number;
  zoomDistance: number;
}

export interface JoinStats {
  totalAreasInBinary: number;
  modelledAreasCount: number;
  noDataAreaCodes: string[];
  totalGeoFeatures: number;
  polylabelCoords: number;
  officialCentroidFallbackCoords: number;
  pipFallbackCoords: number;
  namesMatched: number;
  laMatched: number;
  populationMatched: number;
  populationZeroCount: number;
  populationYearByNation: Record<string, string>;
}

export interface AreasMeta {
  version: number;
  generatedAt: string;
  count: number;
  modelledCount: number;
  modelledPopulation: number;
  unit: string;
  unitPerPerson: string;
  unitConfirmed: boolean;
  unitNote: string;
  credit: string;
  namesFile: string;
  projection: ProjectionParams;
  layout: BinaryLayout;
  columns: ColumnMeta[];
  countries: CountrySummary[];
  localAuthorities: LocalAuthoritySummary[];
  cityAnchors: CityAnchor[];
  codes: string[];
  joins: JoinStats;
  nationalTemporal: {
    scope: 'national';
    years: number[];
    seriesTotalMillions: Record<ValueColumnKey, number[]>;
    seriesPerPersonGbp: Record<ValueColumnKey, number[]>;
  };
  subQuantumExact?: Partial<Record<ValueColumnKey, Array<[number, number]>>>;
  candidateFindings: Record<string, unknown>;
}

export interface EncodeInput {
  count: number;
  qx: Int16Array;
  qz: Int16Array;
  qValues: Int16Array[];
  population: Uint16Array;
  laIdx: Uint16Array;
  country: Uint8Array;
  hasData: Uint8Array;
}

export interface DecodedAreas {
  count: number;
  qx: Int16Array;
  qz: Int16Array;
  xNorm: Float32Array;
  zNorm: Float32Array;
  qValues: Int16Array[];
  population: Uint16Array;
  laIdx: Uint16Array;
  country: Uint8Array;
  hasData: Uint8Array;
}

export function align4(bytes: number): number {
  return (bytes + 3) & ~3;
}

export function computeBinaryLayout(count: number, numValueCols = VALUE_COLUMNS.length): BinaryLayout {
  let offset = 16;
  const xOffset = offset;
  offset += align4(count * 2);

  const zOffset = offset;
  offset += align4(count * 2);

  const valueOffsets: number[] = [];
  for (let i = 0; i < numValueCols; i++) {
    valueOffsets.push(offset);
    offset += align4(count * 2);
  }

  const populationOffset = offset;
  offset += align4(count * 2);

  const laIdxOffset = offset;
  offset += align4(count * 2);

  const countryOffset = offset;
  offset += align4(count * 1);

  const hasDataOffset = offset;
  offset += align4(count * 1);

  return {
    headerBytes: 16,
    xOffset,
    zOffset,
    valueOffsets,
    populationOffset,
    laIdxOffset,
    countryOffset,
    hasDataOffset,
    totalBytes: offset,
  };
}

export function createUKTransverseMercator(): GeoProjection {
  return geoTransverseMercator().rotate([2, 0, 0]).scale(1).translate([0, 0]);
}

export function projectLonLatToNormalized(
  lon: number,
  lat: number,
  projection: GeoProjection,
  params: ProjectionParams
): [number, number] {
  const projected = projection([lon, lat]);
  if (!projected || !Number.isFinite(projected[0]) || !Number.isFinite(projected[1])) {
    throw new Error(`Failed to project coordinate [${lon}, ${lat}]`);
  }
  const xNorm = (projected[0] - params.centerX) / params.halfSpan;
  const zNorm = (projected[1] - params.centerZ) / params.halfSpan;
  return [xNorm, zNorm];
}

export function quantiseInt16(value: number, scale: number): number {
  if (scale === 0 || value === 0) return 0;
  const q = Math.round(value / scale);
  if (q > 32767) return 32767;
  if (q < -32767) return -32767;
  return q;
}

export function encodeAreasBinary(input: EncodeInput, layout: BinaryLayout): Uint8Array {
  const buf = new ArrayBuffer(layout.totalBytes);
  const view = new DataView(buf);

  view.setUint32(0, BINARY_MAGIC, true);
  view.setUint16(4, BINARY_VERSION, true);
  view.setUint16(6, input.qValues.length, true);
  view.setUint32(8, input.count, true);
  view.setUint32(12, 0, true);

  new Int16Array(buf, layout.xOffset, input.count).set(input.qx);
  new Int16Array(buf, layout.zOffset, input.count).set(input.qz);

  for (let i = 0; i < input.qValues.length; i++) {
    new Int16Array(buf, layout.valueOffsets[i], input.count).set(input.qValues[i]);
  }

  new Uint16Array(buf, layout.populationOffset, input.count).set(input.population);
  new Uint16Array(buf, layout.laIdxOffset, input.count).set(input.laIdx);
  new Uint8Array(buf, layout.countryOffset, input.count).set(input.country);
  new Uint8Array(buf, layout.hasDataOffset, input.count).set(input.hasData);

  return new Uint8Array(buf);
}

export function decodeAreasBinary(buffer: ArrayBuffer, meta: AreasMeta): DecodedAreas {
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  if (magic !== BINARY_MAGIC) {
    throw new Error(`Invalid areas.bin magic: 0x${magic.toString(16)}`);
  }
  const version = view.getUint16(4, true);
  if (version !== BINARY_VERSION) {
    throw new Error(`Unsupported areas.bin version: ${version}`);
  }
  const numCols = view.getUint16(6, true);
  const count = view.getUint32(8, true);
  if (count !== meta.count || numCols !== meta.columns.length) {
    throw new Error(`Metadata mismatch: binary (${count}, ${numCols}) vs meta (${meta.count}, ${meta.columns.length})`);
  }
  if (buffer.byteLength !== meta.layout.totalBytes) {
    throw new Error(`Byte length mismatch: ${buffer.byteLength} !== ${meta.layout.totalBytes}`);
  }

  const qx = new Int16Array(buffer, meta.layout.xOffset, count);
  const qz = new Int16Array(buffer, meta.layout.zOffset, count);
  const xNorm = new Float32Array(count);
  const zNorm = new Float32Array(count);
  const invCoordScale = 1 / meta.projection.coordScale;
  for (let i = 0; i < count; i++) {
    xNorm[i] = qx[i] * invCoordScale;
    zNorm[i] = qz[i] * invCoordScale;
  }

  const qValues = meta.layout.valueOffsets.map(
    (offset) => new Int16Array(buffer, offset, count)
  );
  const population = new Uint16Array(buffer, meta.layout.populationOffset, count);
  const laIdx = new Uint16Array(buffer, meta.layout.laIdxOffset, count);
  const country = new Uint8Array(buffer, meta.layout.countryOffset, count);
  const hasData = new Uint8Array(buffer, meta.layout.hasDataOffset, count);

  return {
    count,
    qx,
    qz,
    xNorm,
    zNorm,
    qValues,
    population,
    laIdx,
    country,
    hasData,
  };
}

export function decodeColumnValues(decoded: DecodedAreas, meta: AreasMeta, colIdx: number): Float64Array {
  const colMeta = meta.columns[colIdx];
  const scale = colMeta.scale;
  const q = decoded.qValues[colIdx];
  const out = new Float64Array(decoded.count);
  for (let i = 0; i < decoded.count; i++) {
    out[i] = decoded.hasData[i] === 1 ? q[i] * scale : Number.NaN;
  }
  const overrides = meta.subQuantumExact?.[colMeta.key];
  if (overrides) {
    for (const [idx, exactVal] of overrides) {
      if (decoded.hasData[idx] === 1) {
        out[idx] = exactVal;
      }
    }
  }
  return out;
}
