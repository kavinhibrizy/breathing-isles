import { align4 } from './areasCodec';

export const CONDITIONS_MAGIC = 0x43495242; // "BRIC" little-endian
export const CONDITIONS_VERSION = 1;
export const ENGLAND_AREA_COUNT = 33755;

export const CONDITION_COLUMNS = [
  'pm25',
  'no2',
  'noise_55db',
  'fuel_poverty',
  'income_score',
] as const;

export type ConditionColumnKey = (typeof CONDITION_COLUMNS)[number];

export interface ConditionColumnMeta {
  key: ConditionColumnKey;
  label: string;
  shortLabel: string;
  unit: string;
  scale: number;
  min: number;
  p33: number;
  median: number;
  topThirdCutoff: number; // 66.67th percentile across 33,755 English LSOAs
  p90: number;
  p98: number;
  max: number;
  sourceName: string;
  sourceYear: string;
  sourceUrl: string;
  licence: string;
  plainDefinition: string;
  caveat: string;
}

export interface PriorityIssueSpec {
  id: 'air_pm25' | 'air_no2' | 'noise' | 'cold_homes';
  label: string;
  pressureKey: ConditionColumnKey;
  pressureLabel: string;
  pressureUnit: string;
  pressureTopThird: number;
  gainLabel: string;
  gainKeys: Array<'air_quality' | 'noise' | 'excess_cold' | 'dampness'>;
  gainTopThirdGbp: number;
  counts: {
    actFirst: number;
    needsOtherMeasures: number;
    opportunity: number;
    monitor: number;
  };
}

export interface EnglandLAConditionSummary {
  code: string;
  name: string;
  areaCount: number;
  pm25Mean: number;
  no2Mean: number;
  noise55PctMean: number;
  fuelPovertyPct: number;
  incomeScoreMean: number;
  mostDeprivedIncomeDecileAreas: number;
}

export interface ComputedStorySummary {
  englandCount: number;
  englandPopulation: number;
  englandNetMedianGbp: number;
  englandNetTotalBillions: number;
  ukNetTotalBillions: number;
  englandTravelCostMedianGbp: number;
  englandPositiveNetSharePct: number;
  englandNegativeNetCount: number;
  englandTravelCostCount: number;
  worstNetCostArea: { code: string; name: string; la: string; perPersonGbp: number };
  topBenefitArea: { code: string; name: string; la: string; perPersonGbp: number };
  airPm25TopThird: number;
  airNo2TopThird: number;
  noiseTopThirdPct: number;
  fuelPovertyTopThirdPct: number;
  airGainTopThirdGbp: number;
  noiseGainTopThirdGbp: number;
  coldPlusDampGainTopThirdGbp: number;
  overlapAnyTwoTopThirdCount: number;
  overlapAllThreeCount: number;
  actFirstAirPm25Count: number;
  actFirstNoiseCount: number;
  actFirstColdCount: number;
}

export interface ConditionsLayout {
  headerBytes: number;
  pm25Offset: number;
  no2Offset: number;
  noise55Offset: number;
  fuelPovertyOffset: number;
  incomeScoreOffset: number;
  incomeRankOffset: number;
  incomeDecileOffset: number;
  totalBytes: number;
}

export interface ConditionsMeta {
  version: number;
  generatedAt: string;
  scope: 'England';
  englandCount: number;
  nonEnglandMessage: string;
  layout: ConditionsLayout;
  columns: ConditionColumnMeta[];
  priorityIssues: PriorityIssueSpec[];
  englandLAConditions: EnglandLAConditionSummary[];
  storySummary: ComputedStorySummary;
}

export interface DecodedConditions {
  englandCount: number;
  pm25: Float64Array;
  no2: Float64Array;
  noise55Pct: Float64Array;
  fuelPoverty: Float64Array;
  incomeScore: Float64Array;
  incomeRank: Uint16Array;
  incomeDecile: Uint8Array;
}

export function computeConditionsLayout(englandCount = ENGLAND_AREA_COUNT): ConditionsLayout {
  let offset = 16;
  const u16Bytes = align4(englandCount * 2);
  const u8Bytes = align4(englandCount);

  const pm25Offset = offset;
  offset += u16Bytes;
  const no2Offset = offset;
  offset += u16Bytes;
  const noise55Offset = offset;
  offset += u16Bytes;
  const fuelPovertyOffset = offset;
  offset += u16Bytes;
  const incomeScoreOffset = offset;
  offset += u16Bytes;
  const incomeRankOffset = offset;
  offset += u16Bytes;
  const incomeDecileOffset = offset;
  offset += u8Bytes;

  return {
    headerBytes: 16,
    pm25Offset,
    no2Offset,
    noise55Offset,
    fuelPovertyOffset,
    incomeScoreOffset,
    incomeRankOffset,
    incomeDecileOffset,
    totalBytes: offset,
  };
}

export function quantiseUint16(value: number, scale: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const q = Math.round(value / scale);
  return q > 65535 ? 65535 : q;
}

export function encodeConditionsBinary(
  input: {
    englandCount: number;
    pm25Q: Uint16Array;
    no2Q: Uint16Array;
    noise55Q: Uint16Array;
    fuelPovertyQ: Uint16Array;
    incomeScoreQ: Uint16Array;
    incomeRank: Uint16Array;
    incomeDecile: Uint8Array;
  },
  layout: ConditionsLayout
): Uint8Array {
  const buf = new ArrayBuffer(layout.totalBytes);
  const view = new DataView(buf);
  view.setUint32(0, CONDITIONS_MAGIC, true);
  view.setUint16(4, CONDITIONS_VERSION, true);
  view.setUint16(6, CONDITION_COLUMNS.length, true);
  view.setUint32(8, input.englandCount, true);
  view.setUint32(12, 0, true);

  new Uint16Array(buf, layout.pm25Offset, input.englandCount).set(input.pm25Q);
  new Uint16Array(buf, layout.no2Offset, input.englandCount).set(input.no2Q);
  new Uint16Array(buf, layout.noise55Offset, input.englandCount).set(input.noise55Q);
  new Uint16Array(buf, layout.fuelPovertyOffset, input.englandCount).set(input.fuelPovertyQ);
  new Uint16Array(buf, layout.incomeScoreOffset, input.englandCount).set(input.incomeScoreQ);
  new Uint16Array(buf, layout.incomeRankOffset, input.englandCount).set(input.incomeRank);
  new Uint8Array(buf, layout.incomeDecileOffset, input.englandCount).set(input.incomeDecile);

  return new Uint8Array(buf);
}

export function decodeConditionsBinary(
  buffer: ArrayBuffer,
  meta: Pick<ConditionsMeta, 'englandCount' | 'layout' | 'columns'>
): DecodedConditions {
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  if (magic !== CONDITIONS_MAGIC) {
    throw new Error(`Invalid conditions-en.bin magic: 0x${magic.toString(16)}`);
  }
  const version = view.getUint16(4, true);
  if (version !== CONDITIONS_VERSION) {
    throw new Error(`Unsupported conditions-en.bin version: ${version}`);
  }
  const count = view.getUint32(8, true);
  if (count !== meta.englandCount || buffer.byteLength !== meta.layout.totalBytes) {
    throw new Error(`Conditions metadata/byte mismatch: ${count} vs ${meta.englandCount}`);
  }

  const colMap = new Map(meta.columns.map((c) => [c.key, c]));
  const decodeU16 = (offset: number, scale: number): Float64Array => {
    const raw = new Uint16Array(buffer, offset, count);
    const out = new Float64Array(count);
    for (let i = 0; i < count; i++) out[i] = raw[i] * scale;
    return out;
  };

  return {
    englandCount: count,
    pm25: decodeU16(meta.layout.pm25Offset, colMap.get('pm25')!.scale),
    no2: decodeU16(meta.layout.no2Offset, colMap.get('no2')!.scale),
    noise55Pct: decodeU16(meta.layout.noise55Offset, colMap.get('noise_55db')!.scale),
    fuelPoverty: decodeU16(meta.layout.fuelPovertyOffset, colMap.get('fuel_poverty')!.scale),
    incomeScore: decodeU16(meta.layout.incomeScoreOffset, colMap.get('income_score')!.scale),
    incomeRank: new Uint16Array(buffer, meta.layout.incomeRankOffset, count),
    incomeDecile: new Uint8Array(buffer, meta.layout.incomeDecileOffset, count),
  };
}

export function getConditionValueAt(
  decoded: DecodedConditions | null,
  areaIdx: number,
  key: ConditionColumnKey
): number {
  if (!decoded || areaIdx < 0 || areaIdx >= decoded.englandCount) return Number.NaN;
  switch (key) {
    case 'pm25':
      return decoded.pm25[areaIdx];
    case 'no2':
      return decoded.no2[areaIdx];
    case 'noise_55db':
      return decoded.noise55Pct[areaIdx];
    case 'fuel_poverty':
      return decoded.fuelPoverty[areaIdx];
    case 'income_score':
      return decoded.incomeScore[areaIdx];
  }
}

export type ConditionThirdLabel = 'Lowest third' | 'Middle third' | 'Highest third';

export function describeConditionThird(
  value: number,
  p33: number,
  topThirdCutoff: number
): ConditionThirdLabel {
  if (!Number.isFinite(value) || value < p33) return 'Lowest third';
  if (value >= topThirdCutoff) return 'Highest third';
  return 'Middle third';
}

export function describeVsMedianPlain(
  value: number,
  median: number,
  topThirdCutoff: number
): 'About the same as most places' | 'In the highest third' | 'Higher than most places' | 'Lower than most places' {
  if (!Number.isFinite(value) || !Number.isFinite(median)) return 'About the same as most places';
  if (value >= topThirdCutoff) return 'In the highest third';
  if (Math.abs(value - median) <= Math.max(0.08 * Math.abs(median), 0.35)) {
    return 'About the same as most places';
  }
  return value > median ? 'Higher than most places' : 'Lower than most places';
}
