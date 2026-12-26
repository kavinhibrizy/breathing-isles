import {
  VALUE_COLUMNS,
  decodeColumnValues,
  type AreasMeta,
  type DecodedAreas,
  type ValueColumnKey,
} from './areasCodec';
import {
  ENGLAND_AREA_COUNT,
  describeConditionThird,
  getConditionValueAt,
  type ConditionColumnKey,
  type ConditionsMeta,
  type DecodedConditions,
} from './conditionsCodec';

export type WorkspaceTab = 'explore' | 'combine' | 'priority' | 'compare';
export type CobensUnitMode = 'per_person' | 'per_area';

export type ExploreConditionKey = Exclude<ConditionColumnKey, 'income_score'>;
export type PriorityIssueId = 'air_pm25' | 'air_no2' | 'noise' | 'cold_homes';
export type PriorityGroupId = 'act_first' | 'needs_other' | 'opportunity' | 'monitor';
export type CombineMode = 'total' | 'bivariate';

export type LayerRef =
  | { kind: 'cobens'; key: ValueColumnKey }
  | { kind: 'condition'; key: ExploreConditionKey };

export const ADDABLE_MONEY_KEYS: ValueColumnKey[] = [
  'physical_activity',
  'diet_change',
  'excess_cold',
  'dampness',
  'air_quality',
  'noise',
  'hassle_costs',
  'congestion',
  'road_safety',
  'road_repairs',
];

export const BIVARIATE_MONEY_KEYS: ValueColumnKey[] = ['sum', ...ADDABLE_MONEY_KEYS];

export interface QuantileSpec {
  mode: 'gains' | 'costs' | 'near_zero';
  breaks: [number, number, number, number, number, number];
  activeCount: number;
  oppositeCount: number;
  zeroCount: number;
  medianValue: number;
  ukTotalMillions: number;
}

export interface CombinePresetSpec {
  id: 'polluted_noisy' | 'cold_gains' | 'dirty_air_gains';
  label: string;
  description: string;
  layerA: LayerRef;
  layerB: LayerRef;
}

export const COMBINE_PRESETS: CombinePresetSpec[] = [
  {
    id: 'polluted_noisy',
    label: 'Polluted and noisy',
    description:
      'Two current conditions in England: fine-particle pollution (PM2.5) and transport noise (55 dB+).',
    layerA: { kind: 'condition', key: 'pm25' },
    layerB: { kind: 'condition', key: 'noise_55db' },
  },
  {
    id: 'cold_gains',
    label: 'Fuel poverty & excess cold benefit',
    description:
      'Current fuel poverty paired with 2025–2050 Excess cold benefit alone. Priority "Cold homes" adds Dampness too.',
    layerA: { kind: 'condition', key: 'fuel_poverty' },
    layerB: { kind: 'cobens', key: 'excess_cold' },
  },
  {
    id: 'dirty_air_gains',
    label: 'Dirty air (PM2.5) & air benefit',
    description:
      'Current Fine particles (PM2.5) paired with 2025–2050 Air quality benefit — matches Priority Air (PM2.5).',
    layerA: { kind: 'condition', key: 'pm25' },
    layerB: { kind: 'cobens', key: 'air_quality' },
  },
];

// Row = Layer B third (0=Low, 1=Mid, 2=High), Col = Layer A third (0=Low, 1=Mid, 2=High)
export const BIVARIATE_COLORS: readonly string[] = [
  '#F2F4EF', // (0,0) Low A, Low B
  '#E7B98A', // (1,0) Mid A, Low B
  '#B5491C', // (2,0) High A only -> terracotta
  '#A6D4CE', // (0,1) Low A, Mid B
  '#9AA8A5', // (1,1) Mid A, Mid B
  '#876A58', // (2,1) High A, Mid B
  '#0B6E69', // (0,2) High B only -> deep teal
  '#245B6E', // (1,2) Mid A, High B
  '#162938', // (2,2) Both high -> maritime ink
];

import {
  countryNameForCode,
  formatCheckedIsoDate,
  formatCobensValue,
  formatConditionThreshold,
  formatConditionValue,
  formatGbpPerPerson,
  formatLayerRefInfo,
  formatResidentsCount,
  formatTotalBillionsOrMillions,
  incomeDecilePlainLabel,
} from './formatters';

export const PRIORITY_GROUP_DEFS: Array<{
  id: PriorityGroupId;
  code: number;
  label: string;
  color: string;
  description: string;
}> = [
  {
    id: 'act_first',
    code: 0,
    label: 'Act first',
    color: '#0B6E69',
    description:
      'High current problem and high modelled climate benefit — strong candidate for early local action.',
  },
  {
    id: 'needs_other',
    code: 1,
    label: 'Needs other measures',
    color: '#C25A28',
    description:
      'High current problem but smaller modelled climate benefit — likely needs direct support or other policies too.',
  },
  {
    id: 'opportunity',
    code: 2,
    label: 'Opportunity',
    color: '#72B8B2',
    description:
      'Lower current pressure today but large modelled climate benefit available through 2050.',
  },
  {
    id: 'monitor',
    code: 3,
    label: 'Monitor',
    color: '#DCE2DC',
    description:
      'Lower current pressure and smaller modelled benefit — keep under routine observation.',
  },
];

export interface ActionRule {
  id: string;
  issue: string;
  status: string;
  lastChecked: string;
  trigger: {
    scope: string;
    summary: string;
  };
  whoCanAct: string;
  action: string;
  tradeOff: string;
  sourceTitle: string;
  sourceUrl: string;
  supportingQuote: string;
}

export interface ActionsDataset {
  version: number;
  lastChecked: string;
  notes: string;
  rules: ActionRule[];
}

export interface CombineTotalResult {
  mode: 'total';
  unit: CobensUnitMode;
  layerA: LayerRef;
  layerB: LayerRef;
  values: Float64Array; // active unit value per area (NaN where N20 no-data)
  spec: QuantileSpec;
}

export interface CombineBivariateResult {
  mode: 'bivariate';
  scope: 'england' | 'uk';
  unit: CobensUnitMode;
  layerA: LayerRef;
  layerB: LayerRef;
  breaksA: [number, number, number, number]; // [min, p33, p67, max]
  breaksB: [number, number, number, number];
  cellAreas: number[]; // length 9: index = thirdB * 3 + thirdA
  cellResidents: number[]; // length 9
  totalAreasInScope: number;
  totalResidentsInScope: number;
  areaCells: Uint8Array; // 0..8, or 255 for out of scope / no data
  valuesA: Float64Array;
  valuesB: Float64Array;
}

export type CombineResult = CombineTotalResult | CombineBivariateResult;

export interface PriorityGroupStats {
  id: PriorityGroupId;
  code: number;
  label: string;
  color: string;
  description: string;
  areas: number;
  residents: number;
}

export interface PriorityEvaluationResult {
  issueId: PriorityIssueId;
  pressureCutoff: number;
  gainCutoffGbp: number;
  areaGroups: Uint8Array; // 0..3 or 255 outside England / no-data
  pressureValues: Float64Array; // length ENGLAND_AREA_COUNT
  gainValuesGbp: Float64Array; // length ENGLAND_AREA_COUNT
  groups: PriorityGroupStats[];
  totalEnglandAreas: number;
  totalEnglandResidents: number;
}

export function sortedQuantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

export function computeThirdBreaks(
  values: Float64Array,
  hasData?: Uint8Array,
  limit = values.length
): [number, number, number, number] {
  const sorted: number[] = [];
  for (let i = 0; i < limit; i++) {
    if (hasData && hasData[i] !== 1) continue;
    const v = values[i];
    if (Number.isFinite(v)) sorted.push(v);
  }
  sorted.sort((a, b) => a - b);
  return [
    sorted[0] ?? 0,
    sortedQuantile(sorted, 1 / 3),
    sortedQuantile(sorted, 2 / 3),
    sorted[sorted.length - 1] ?? 0,
  ];
}

export function computeConditionStats(values: Float64Array): {
  min: number;
  p33: number;
  median: number;
  topThirdCutoff: number;
  p90: number;
  p98: number;
  max: number;
} {
  const sorted = Array.from(values)
    .filter((v) => Number.isFinite(v))
    .sort((a, b) => a - b);
  return {
    min: sorted[0] ?? 0,
    p33: sortedQuantile(sorted, 1 / 3),
    median: sortedQuantile(sorted, 0.5),
    topThirdCutoff: sortedQuantile(sorted, 2 / 3),
    p90: sortedQuantile(sorted, 0.9),
    p98: sortedQuantile(sorted, 0.98),
    max: sorted[sorted.length - 1] ?? 0,
  };
}

export function buildQuantileSpecFromValues(
  values: Float64Array,
  decodedAreas: DecodedAreas,
  ukTotalMillions = 0,
  limitCount = decodedAreas.count
): QuantileSpec {
  const pos: number[] = [];
  const negAbs: number[] = [];
  const allFinite: number[] = [];
  let zeroCount = 0;

  for (let i = 0; i < limitCount; i++) {
    if (decodedAreas.hasData[i] !== 1) continue;
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    allFinite.push(v);
    if (v > 1e-6) pos.push(v);
    else if (v < -1e-6) negAbs.push(Math.abs(v));
    else zeroCount++;
  }

  if (pos.length === 0 && negAbs.length === 0) {
    return {
      mode: 'near_zero',
      breaks: [0, 0, 0, 0, 0, 0],
      activeCount: 0,
      oppositeCount: 0,
      zeroCount,
      medianValue: 0,
      ukTotalMillions,
    };
  }

  allFinite.sort((a, b) => a - b);
  const medianValue = sortedQuantile(allFinite, 0.5);

  const isGains = pos.length >= negAbs.length;
  const active = (isGains ? pos : negAbs).sort((a, b) => a - b);

  return {
    mode: isGains ? 'gains' : 'costs',
    breaks: [
      sortedQuantile(active, 0),
      sortedQuantile(active, 0.2),
      sortedQuantile(active, 0.4),
      sortedQuantile(active, 0.6),
      sortedQuantile(active, 0.8),
      sortedQuantile(active, 1),
    ],
    activeCount: active.length,
    oppositeCount: isGains ? negAbs.length : pos.length,
    zeroCount,
    medianValue,
    ukTotalMillions,
  };
}

export function getOrDecodeCobensRaw(
  key: ValueColumnKey,
  decodedAreas: DecodedAreas,
  meta: AreasMeta,
  cache: Partial<Record<ValueColumnKey, Float64Array>>
): Float64Array {
  const hit = cache[key];
  if (hit) return hit;
  const arr = decodeColumnValues(decodedAreas, meta, VALUE_COLUMNS.indexOf(key));
  cache[key] = arr;
  return arr;
}

export function readLayerValues(
  ref: LayerRef,
  unit: CobensUnitMode,
  decodedAreas: DecodedAreas,
  meta: AreasMeta,
  decodedCond: DecodedConditions | null,
  cache: Partial<Record<ValueColumnKey, Float64Array>>
): Float64Array {
  const out = new Float64Array(decodedAreas.count);
  out.fill(Number.NaN);

  if (ref.kind === 'condition') {
    if (!decodedCond) return out;
    for (let i = 0; i < decodedCond.englandCount; i++) {
      out[i] = getConditionValueAt(decodedCond, i, ref.key);
    }
    return out;
  }

  const rawM = getOrDecodeCobensRaw(ref.key, decodedAreas, meta, cache);
  for (let i = 0; i < decodedAreas.count; i++) {
    if (decodedAreas.hasData[i] !== 1) continue;
    const millions = rawM[i];
    if (unit === 'per_area') {
      out[i] = millions;
    } else {
      const pop = decodedAreas.population[i];
      out[i] = pop > 0 ? (millions * 1_000_000) / pop : 0;
    }
  }
  return out;
}

export function evaluateCombineLayers(
  layerA: LayerRef,
  layerB: LayerRef,
  mode: CombineMode,
  unit: CobensUnitMode,
  decodedAreas: DecodedAreas,
  meta: AreasMeta,
  decodedCond: DecodedConditions | null,
  condMeta: ConditionsMeta | null,
  cache: Partial<Record<ValueColumnKey, Float64Array>>
): CombineResult {
  if (mode === 'total' && layerA.kind === 'cobens' && layerB.kind === 'cobens') {
    const rawA = getOrDecodeCobensRaw(layerA.key, decodedAreas, meta, cache);
    const rawB = getOrDecodeCobensRaw(layerB.key, decodedAreas, meta, cache);
    const values = new Float64Array(decodedAreas.count);
    let ukTotalMillions = 0;

    for (let i = 0; i < decodedAreas.count; i++) {
      if (decodedAreas.hasData[i] !== 1) {
        values[i] = Number.NaN;
        continue;
      }
      const sumM = rawA[i] + rawB[i];
      ukTotalMillions += sumM;
      if (unit === 'per_area') {
        values[i] = sumM;
      } else {
        const pop = decodedAreas.population[i];
        values[i] = pop > 0 ? (sumM * 1_000_000) / pop : 0;
      }
    }

    const spec = buildQuantileSpecFromValues(values, decodedAreas, ukTotalMillions);
    return {
      mode: 'total',
      unit,
      layerA,
      layerB,
      values,
      spec,
    };
  }

  // Bivariate 3x3 using thirds
  const isEnglandOnly = layerA.kind === 'condition' || layerB.kind === 'condition';
  const scope: 'england' | 'uk' = isEnglandOnly ? 'england' : 'uk';
  const limit = isEnglandOnly ? ENGLAND_AREA_COUNT : decodedAreas.count;

  const valuesA = readLayerValues(layerA, unit, decodedAreas, meta, decodedCond, cache);
  const valuesB = readLayerValues(layerB, unit, decodedAreas, meta, decodedCond, cache);

  const getThirdBreaks = (
    ref: LayerRef,
    vals: Float64Array
  ): [number, number, number, number] => {
    if (ref.kind === 'condition' && condMeta) {
      const col = condMeta.columns.find((c) => c.key === ref.key);
      if (col) return [col.min, col.p33, col.topThirdCutoff, col.max];
    }
    return computeThirdBreaks(vals, decodedAreas.hasData, limit);
  };

  const breaksA = getThirdBreaks(layerA, valuesA);
  const breaksB = getThirdBreaks(layerB, valuesB);

  const areaCells = new Uint8Array(decodedAreas.count);
  areaCells.fill(255);
  const cellAreas = new Array<number>(9).fill(0);
  const cellResidents = new Array<number>(9).fill(0);
  let totalAreasInScope = 0;
  let totalResidentsInScope = 0;

  const classifyThird = (val: number, breaks: [number, number, number, number]): number => {
    if (val >= breaks[2]) return 2;
    if (val >= breaks[1]) return 1;
    return 0;
  };

  for (let i = 0; i < limit; i++) {
    if (decodedAreas.hasData[i] !== 1) continue;
    const va = valuesA[i];
    const vb = valuesB[i];
    if (!Number.isFinite(va) || !Number.isFinite(vb)) continue;

    const colA = classifyThird(va, breaksA);
    const rowB = classifyThird(vb, breaksB);
    const cellIdx = rowB * 3 + colA;
    areaCells[i] = cellIdx;
    cellAreas[cellIdx]++;
    const pop = decodedAreas.population[i];
    cellResidents[cellIdx] += pop;
    totalAreasInScope++;
    totalResidentsInScope += pop;
  }

  return {
    mode: 'bivariate',
    scope,
    unit,
    layerA,
    layerB,
    breaksA,
    breaksB,
    cellAreas,
    cellResidents,
    totalAreasInScope,
    totalResidentsInScope,
    areaCells,
    valuesA,
    valuesB,
  };
}

export function evaluatePriorityFinder(
  issueId: PriorityIssueId,
  pressureCutoff: number,
  gainCutoffGbp: number,
  decodedAreas: DecodedAreas,
  meta: AreasMeta,
  decodedCond: DecodedConditions,
  cache: Partial<Record<ValueColumnKey, Float64Array>>
): PriorityEvaluationResult {
  const pressureValues = new Float64Array(ENGLAND_AREA_COUNT);
  const gainValuesGbp = new Float64Array(ENGLAND_AREA_COUNT);
  const areaGroups = new Uint8Array(decodedAreas.count);
  areaGroups.fill(255);

  const aqRaw = issueId === 'air_pm25' || issueId === 'air_no2'
    ? getOrDecodeCobensRaw('air_quality', decodedAreas, meta, cache)
    : null;
  const nzRaw = issueId === 'noise'
    ? getOrDecodeCobensRaw('noise', decodedAreas, meta, cache)
    : null;
  const coldRaw = issueId === 'cold_homes'
    ? getOrDecodeCobensRaw('excess_cold', decodedAreas, meta, cache)
    : null;
  const dampRaw = issueId === 'cold_homes'
    ? getOrDecodeCobensRaw('dampness', decodedAreas, meta, cache)
    : null;

  const counts = [0, 0, 0, 0];
  const pops = [0, 0, 0, 0];
  let totalEnglandAreas = 0;
  let totalEnglandResidents = 0;

  for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
    const pop = decodedAreas.population[i];
    const pVal =
      issueId === 'air_pm25'
        ? decodedCond.pm25[i]
        : issueId === 'air_no2'
          ? decodedCond.no2[i]
          : issueId === 'noise'
            ? decodedCond.noise55Pct[i]
            : decodedCond.fuelPoverty[i];

    let gVal = 0;
    if (decodedAreas.hasData[i] === 1 && pop > 0) {
      if (aqRaw) gVal = (aqRaw[i] * 1_000_000) / pop;
      else if (nzRaw) gVal = (nzRaw[i] * 1_000_000) / pop;
      else if (coldRaw && dampRaw) gVal = ((coldRaw[i] + dampRaw[i]) * 1_000_000) / pop;
    }

    pressureValues[i] = pVal;
    gainValuesGbp[i] = gVal;

    const hiP = pVal >= pressureCutoff;
    const hiG = gVal >= gainCutoffGbp;
    const code = hiP && hiG ? 0 : hiP ? 1 : hiG ? 2 : 3;

    areaGroups[i] = code;
    counts[code]++;
    pops[code] += pop;
    totalEnglandAreas++;
    totalEnglandResidents += pop;
  }

  return {
    issueId,
    pressureCutoff,
    gainCutoffGbp,
    areaGroups,
    pressureValues,
    gainValuesGbp,
    groups: PRIORITY_GROUP_DEFS.map((g, idx) => ({
      ...g,
      areas: counts[idx],
      residents: pops[idx],
    })),
    totalEnglandAreas,
    totalEnglandResidents,
  };
}

export function matchActionsForArea(
  areaIdx: number,
  actionsData: ActionsDataset | null,
  decodedAreas: DecodedAreas,
  meta: AreasMeta,
  decodedCond: DecodedConditions | null,
  condMeta: ConditionsMeta | null,
  cache: Partial<Record<ValueColumnKey, Float64Array>>
): ActionRule[] {
  if (
    !actionsData ||
    !decodedCond ||
    !condMeta ||
    areaIdx < 0 ||
    areaIdx >= ENGLAND_AREA_COUNT ||
    decodedAreas.hasData[areaIdx] !== 1
  ) {
    return [];
  }

  const pop = decodedAreas.population[areaIdx];
  const toPp = (key: ValueColumnKey): number => {
    if (pop <= 0) return 0;
    const raw = getOrDecodeCobensRaw(key, decodedAreas, meta, cache);
    return (raw[areaIdx] * 1_000_000) / pop;
  };

  const pAirPm = condMeta.priorityIssues.find((p) => p.id === 'air_pm25')!;
  const pAirNo2 = condMeta.priorityIssues.find((p) => p.id === 'air_no2')!;
  const pNoise = condMeta.priorityIssues.find((p) => p.id === 'noise')!;
  const pCold = condMeta.priorityIssues.find((p) => p.id === 'cold_homes')!;

  const physTypPp = Math.round(
    (meta.columns.find((c) => c.key === 'physical_activity')?.perPersonMedian ?? 0) * 1_000_000
  );

  const fpHigh = decodedCond.fuelPoverty[areaIdx] >= pCold.pressureTopThird;
  const coldDampGainHigh = toPp('excess_cold') + toPp('dampness') >= pCold.gainTopThirdGbp;
  const airHigh =
    decodedCond.pm25[areaIdx] >= pAirPm.pressureTopThird ||
    decodedCond.no2[areaIdx] >= pAirNo2.pressureTopThird;
  const airGainHigh = toPp('air_quality') >= pAirPm.gainTopThirdGbp;
  const noiseHigh = decodedCond.noise55Pct[areaIdx] >= pNoise.pressureTopThird;
  const noiseGainHigh = toPp('noise') >= pNoise.gainTopThirdGbp;
  const physGainHigh = toPp('physical_activity') > physTypPp;
  const travelCostSteep = toPp('hassle_costs') <= -1000;

  return actionsData.rules.filter((rule) => {
    switch (rule.id) {
      case 'cold_homes_act_first':
        return fpHigh && coldDampGainHigh;
      case 'cold_homes_needs_other':
        return fpHigh && !coldDampGainHigh;
      case 'air_clean_air_act_first':
        return airHigh && airGainHigh;
      case 'noise_transport_mitigation':
        return noiseHigh && noiseGainHigh;
      case 'active_travel_gain_focus':
        return physGainHigh;
      case 'travel_friction_transit_safeguard':
        return travelCostSteep;
      default:
        return false;
    }
  });
}

export interface BivariateCellSummary {
  title: string;
  sentence: string;
}

function thirdPhrase(thirdIdx: number): string {
  if (thirdIdx === 2) return 'highest third';
  if (thirdIdx === 1) return 'middle third';
  return 'lowest third';
}

export function describeBivariateCell(
  cellIdx: number,
  biv: CombineBivariateResult,
  meta: AreasMeta | null,
  condMeta: ConditionsMeta | null
): BivariateCellSummary {
  const infoA = formatLayerRefInfo(biv.layerA, meta, condMeta);
  const infoB = formatLayerRefInfo(biv.layerB, meta, condMeta);
  const colA = cellIdx % 3;
  const rowB = Math.floor(cellIdx / 3);
  const countStr = biv.cellAreas[cellIdx].toLocaleString('en-GB');
  const scopePlace = biv.scope === 'england' ? 'in England' : 'across the UK';

  const isPollutedNoisy =
    (biv.layerA.kind === 'condition' &&
      biv.layerA.key === 'pm25' &&
      biv.layerB.kind === 'condition' &&
      biv.layerB.key === 'noise_55db') ||
    (biv.layerA.kind === 'condition' &&
      biv.layerA.key === 'noise_55db' &&
      biv.layerB.kind === 'condition' &&
      biv.layerB.key === 'pm25');

  if (cellIdx === 8) {
    return {
      title: 'Both high',
      sentence: isPollutedNoisy
        ? `${countStr} neighbourhoods in England are both noisy and have fine-particle pollution (PM2.5).`
        : `${countStr} neighbourhoods ${scopePlace} sit in the highest third for both ${infoA.shortLabel} and ${infoB.shortLabel}.`,
    };
  }
  if (cellIdx === 2) {
    return {
      title: `Only ${infoA.shortLabel} high`,
      sentence: `${countStr} neighbourhoods ${scopePlace} sit in the highest third for ${infoA.shortLabel} and lowest third for ${infoB.shortLabel}.`,
    };
  }
  if (cellIdx === 6) {
    return {
      title: `Only ${infoB.shortLabel} high`,
      sentence: `${countStr} neighbourhoods ${scopePlace} sit in the highest third for ${infoB.shortLabel} and lowest third for ${infoA.shortLabel}.`,
    };
  }
  if (cellIdx === 0) {
    return {
      title: 'Both lowest',
      sentence: `${countStr} neighbourhoods ${scopePlace} sit in the lowest third for both ${infoA.shortLabel} and ${infoB.shortLabel}.`,
    };
  }
  return {
    title: `${infoA.shortLabel} (${thirdPhrase(colA)}) · ${infoB.shortLabel} (${thirdPhrase(rowB)})`,
    sentence: `${countStr} neighbourhoods ${scopePlace} have ${thirdPhrase(colA)} ${infoA.shortLabel} and ${thirdPhrase(rowB)} ${infoB.shortLabel}.`,
  };
}

export interface TopAreaEntry {
  idx: number;
  code: string;
  name: string;
  laName: string;
  primaryText: string;
  secondaryText: string;
}

function formatLayerPointValue(
  ref: LayerRef,
  val: number,
  unit: CobensUnitMode
): string {
  if (ref.kind === 'condition') {
    return formatConditionValue(val, ref.key);
  }
  return unit === 'per_person'
    ? `${formatGbpPerPerson(val)}/person`
    : formatTotalBillionsOrMillions(val);
}

export function getTop10CombineCellAreas(
  biv: CombineBivariateResult,
  decodedAreas: DecodedAreas,
  meta: AreasMeta,
  condMeta: ConditionsMeta | null,
  names: string[],
  targetCell = 8,
  limit = 10
): { sortedByText: string; entries: TopAreaEntry[] } {
  const infoA = formatLayerRefInfo(biv.layerA, meta, condMeta);
  const infoB = formatLayerRefInfo(biv.layerB, meta, condMeta);

  const colA = targetCell % 3;
  const rowB = Math.floor(targetCell / 3);
  const loA = colA === 0 ? biv.breaksA[0] : colA === 1 ? biv.breaksA[1] : biv.breaksA[2];
  const hiA = colA === 0 ? biv.breaksA[1] : colA === 1 ? biv.breaksA[2] : biv.breaksA[3];
  const loB = rowB === 0 ? biv.breaksB[0] : rowB === 1 ? biv.breaksB[1] : biv.breaksB[2];
  const hiB = rowB === 0 ? biv.breaksB[1] : rowB === 1 ? biv.breaksB[2] : biv.breaksB[3];
  const spanA = Math.max(1e-6, hiA - loA);
  const spanB = Math.max(1e-6, hiB - loB);

  const scored: Array<{ idx: number; score: number }> = [];
  const maxIdx = biv.scope === 'england' ? ENGLAND_AREA_COUNT : decodedAreas.count;
  for (let i = 0; i < maxIdx; i++) {
    if (biv.areaCells[i] !== targetCell) continue;
    const va = biv.valuesA[i];
    const vb = biv.valuesB[i];
    const scoreA = colA === 0 ? 1 - (va - loA) / spanA : (va - loA) / spanA;
    const scoreB = rowB === 0 ? 1 - (vb - loB) / spanB : (vb - loB) / spanB;
    scored.push({ idx: i, score: scoreA + scoreB });
  }
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

  const sortedByText =
    targetCell === 8
      ? `Sorted by highest combined ${infoA.shortLabel} and ${infoB.shortLabel}.`
      : `Sorted by fit within ${infoA.shortLabel} and ${infoB.shortLabel}.`;

  const entries: TopAreaEntry[] = scored.slice(0, limit).map(({ idx }) => ({
    idx,
    code: meta.codes[idx],
    name: names[idx] ?? meta.codes[idx],
    laName: meta.localAuthorities[decodedAreas.laIdx[idx]]?.name ?? '',
    primaryText: `${infoA.shortLabel}: ${formatLayerPointValue(biv.layerA, biv.valuesA[idx], biv.unit)}`,
    secondaryText: `${infoB.shortLabel}: ${formatLayerPointValue(biv.layerB, biv.valuesB[idx], biv.unit)}`,
  }));

  return { sortedByText, entries };
}

export function getTop10PriorityAreas(
  priorityResult: PriorityEvaluationResult,
  condMeta: ConditionsMeta,
  decodedAreas: DecodedAreas,
  meta: AreasMeta,
  names: string[],
  groupId: PriorityGroupId = 'act_first',
  limit = 10
): { sortedByText: string; entries: TopAreaEntry[] } {
  const issueSpec = condMeta.priorityIssues.find((p) => p.id === priorityResult.issueId)!;
  const grpDef = PRIORITY_GROUP_DEFS.find((g) => g.id === groupId)!;
  const byPressureFirst = groupId === 'act_first' || groupId === 'needs_other';

  const matches: number[] = [];
  for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
    if (priorityResult.areaGroups[i] === grpDef.code) {
      matches.push(i);
    }
  }

  matches.sort((a, b) => {
    const pDiff = priorityResult.pressureValues[b] - priorityResult.pressureValues[a];
    const gDiff = priorityResult.gainValuesGbp[b] - priorityResult.gainValuesGbp[a];
    if (byPressureFirst) {
      if (Math.abs(pDiff) > 1e-9) return pDiff;
      if (Math.abs(gDiff) > 1e-9) return gDiff;
    } else {
      if (Math.abs(gDiff) > 1e-9) return gDiff;
      if (Math.abs(pDiff) > 1e-9) return pDiff;
    }
    return a - b;
  });

  const sortedByText = byPressureFirst
    ? `Sorted by highest ${issueSpec.pressureLabel.toLowerCase()}, then highest modelled benefit per person.`
    : `Sorted by highest modelled benefit per person, then ${issueSpec.pressureLabel.toLowerCase()}.`;

  const entries: TopAreaEntry[] = matches.slice(0, limit).map((idx) => ({
    idx,
    code: meta.codes[idx],
    name: names[idx] ?? meta.codes[idx],
    laName: meta.localAuthorities[decodedAreas.laIdx[idx]]?.name ?? '',
    primaryText: formatConditionValue(priorityResult.pressureValues[idx], issueSpec.pressureKey),
    secondaryText: `${formatGbpPerPerson(priorityResult.gainValuesGbp[idx])} benefit/person`,
  }));

  return { sortedByText, entries };
}

export function computeAreaQuickSummary(params: {
  isEngland: boolean;
  hasCobensData: boolean;
  netPerPersonTrue: number;
  condRows: Array<{
    key: ExploreConditionKey;
    label: string;
    value: number;
    median: number;
    verdict: string;
  }>;
  actFirstIssues: string[];
  matchedActions: ActionRule[];
}): { issueLine: string; optionLine: string } {
  const { isEngland, hasCobensData, netPerPersonTrue, condRows, actFirstIssues, matchedActions } =
    params;

  let issueLine: string;
  if (!isEngland) {
    if (!hasCobensData) {
      issueLine =
        'No current condition or climate benefit figures are published for this Data Zone yet.';
    } else {
      issueLine = `Current pressure data is not yet added outside England; modelled 2025–2050 net benefit is ${formatGbpPerPerson(netPerPersonTrue)} per person.`;
    }
  } else {
    const highest = condRows
      .filter((r) => r.verdict === 'Highest third')
      .sort((a, b) => b.value / Math.max(1e-6, b.median) - a.value / Math.max(1e-6, a.median));
    if (highest.length > 0) {
      const top = highest[0];
      const actTag = actFirstIssues.length > 0 ? ` — Act first on ${actFirstIssues.join(' and ')}` : '';
      issueLine = `${top.label} is highest relative to England (${formatConditionValue(top.value, top.key)} vs ${formatConditionThreshold(top.median, top.key)} typical)${actTag}.`;
    } else {
      issueLine =
        'No major current issue stands out here: air pollution, transport noise, and cold homes all sit outside England’s highest third.';
    }
  }

  let optionLine: string;
  if (!isEngland) {
    optionLine = 'Verified policy options in this atlas currently cover England only.';
  } else if (matchedActions.length > 0) {
    const first = matchedActions[0];
    optionLine = `${first.issue}: ${first.action}`;
  } else {
    optionLine =
      'No verified action rule applies here under current thresholds (explore the figures below).';
  }

  return { issueLine, optionLine };
}

export function computeLiveResultSentence(params: {
  showStartScreen: boolean;
  storyActive?: boolean;
  storyStep?: number;
  searchPromptMode: boolean;
  selectedAreaIdx: number | null;
  workspaceTab: WorkspaceTab;
  layerDomain: 'cobens' | 'condition';
  activeCobensKey: ValueColumnKey;
  cobensUnit: CobensUnitMode;
  activeConditionKey: ExploreConditionKey;
  incomeFilter: 'all' | 'lowest_20' | 'lowest_40' | 'other_60';
  combineResult: CombineResult | null;
  bivariateCellHover: number | null;
  bivariateCellFilter: number | null;
  priorityResult: PriorityEvaluationResult | null;
  priorityGroupFilter: 'all' | PriorityGroupId;
  meta: AreasMeta | null;
  condMeta: ConditionsMeta | null;
  names: string[] | null;
  decodedAreas: DecodedAreas | null;
  decodedCond: DecodedConditions | null;
  quantileSpec: QuantileSpec | null;
}): string {
  const {
    showStartScreen,
    storyActive = false,
    storyStep = 0,
    searchPromptMode,
    selectedAreaIdx,
    workspaceTab,
    layerDomain,
    activeCobensKey,
    cobensUnit,
    activeConditionKey,
    incomeFilter,
    combineResult,
    bivariateCellHover,
    bivariateCellFilter,
    priorityResult,
    priorityGroupFilter,
    meta,
    condMeta,
    names,
    decodedAreas,
    decodedCond,
    quantileSpec,
  } = params;

  if (!meta || !condMeta || !decodedAreas) {
    return 'Loading official UK and England data layers…';
  }

  if (selectedAreaIdx !== null && names) {
    const areaName = names[selectedAreaIdx] ?? meta.codes[selectedAreaIdx];
    const laName = meta.localAuthorities[decodedAreas.laIdx[selectedAreaIdx]]?.name ?? '';
    const isEngland = selectedAreaIdx < ENGLAND_AREA_COUNT && Boolean(decodedCond);
    if (decodedAreas.hasData[selectedAreaIdx] !== 1) {
      return `${areaName} (${laName}): No modelled or condition data is published for this Data Zone.`;
    }
    const sumCol = meta.columns[0];
    const pop = decodedAreas.population[selectedAreaIdx];
    const millions = decodedAreas.qValues[0][selectedAreaIdx] * sumCol.scale;
    const pp = pop > 0 ? (millions * 1_000_000) / pop : 0;

    if (!isEngland || !decodedCond) {
      return `${areaName} (${laName}): ${formatGbpPerPerson(pp)} net modelled benefit per person (2025–2050); condition data not yet added outside England.`;
    }
    const highList: string[] = [];
    if (decodedCond.fuelPoverty[selectedAreaIdx] >= condMeta.columns.find((c) => c.key === 'fuel_poverty')!.topThirdCutoff) {
      highList.push('cold homes');
    }
    if (decodedCond.noise55Pct[selectedAreaIdx] >= condMeta.columns.find((c) => c.key === 'noise_55db')!.topThirdCutoff) {
      highList.push('transport noise');
    }
    if (decodedCond.pm25[selectedAreaIdx] >= condMeta.columns.find((c) => c.key === 'pm25')!.topThirdCutoff) {
      highList.push('PM2.5 air pollution');
    }
    if (highList.length > 0) {
      return `${areaName} (${laName}) sits in England's highest third for ${highList.join(' and ')} (net climate benefit ${formatGbpPerPerson(pp)} per person).`;
    }
    return `${areaName} (${laName}) sits outside England's highest third on air, noise and cold homes (net climate benefit ${formatGbpPerPerson(pp)} per person).`;
  }

  if (storyActive) {
    const chapters = buildStoryChapters(meta, condMeta);
    const ch = chapters[Math.max(0, Math.min(chapters.length - 1, storyStep))];
    return `${ch.stepLabel}: ${ch.headline}`;
  }

  if (workspaceTab === 'compare') {
    return 'Compare any two UK neighbourhoods or two councils side by side — per person figures, with small differences flagged.';
  }

  if (searchPromptMode && !showStartScreen && workspaceTab === 'explore') {
    return 'Search for a street name, town, council or code above, or click any place on the map.';
  }

  if (showStartScreen) {
    return `${meta.count.toLocaleString('en-GB')} neighbourhoods across Britain · choose a question to see the data.`;
  }

  if (workspaceTab === 'combine' && combineResult) {
    if (combineResult.mode === 'bivariate') {
      const targetCell = bivariateCellHover ?? bivariateCellFilter ?? 8;
      return describeBivariateCell(targetCell, combineResult, meta, condMeta).sentence;
    }
    const infoA = formatLayerRefInfo(combineResult.layerA, meta, condMeta);
    const infoB = formatLayerRefInfo(combineResult.layerB, meta, condMeta);
    const ukTotal = formatTotalBillionsOrMillions(combineResult.spec.ukTotalMillions, false);
    const typVal = formatCobensValue(combineResult.spec.medianValue, cobensUnit, false);
    return `${infoA.shortLabel} plus ${infoB.shortLabel} adds up to ${ukTotal} across the UK (${typVal} in a typical neighbourhood, 2025–2050).`;
  }

  if (workspaceTab === 'priority' && priorityResult) {
    const activeGroup = priorityGroupFilter === 'all' ? 'act_first' : priorityGroupFilter;
    const grp = priorityResult.groups.find((g) => g.id === activeGroup)!;
    const issueLabel =
      priorityResult.issueId === 'cold_homes'
        ? 'cold homes'
        : priorityResult.issueId === 'noise'
          ? 'transport noise'
          : priorityResult.issueId === 'air_pm25'
            ? 'PM2.5 air pollution'
            : 'NO2 air pollution';
    if (grp.id === 'act_first') {
      if (priorityResult.issueId === 'cold_homes') {
        return `${grp.areas.toLocaleString('en-GB')} neighbourhoods in England should fix cold homes first (${formatResidentsCount(grp.residents)} residents).`;
      }
      return `${grp.areas.toLocaleString('en-GB')} neighbourhoods in England rank in Act first for ${issueLabel} (${formatResidentsCount(grp.residents)} residents).`;
    }
    return `${grp.areas.toLocaleString('en-GB')} neighbourhoods in England sit in "${grp.label}" for ${issueLabel} (${formatResidentsCount(grp.residents)} residents).`;
  }

  if (layerDomain === 'condition' && decodedCond) {
    const col = condMeta.columns.find((c) => c.key === activeConditionKey)!;
    let highCount = 0;
    for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
      const v = getConditionValueAt(decodedCond, i, activeConditionKey);
      if (v >= col.topThirdCutoff) highCount++;
    }
    return `${highCount.toLocaleString('en-GB')} neighbourhoods in England sit in the highest third for ${col.label.toLowerCase()} (${formatConditionValue(col.topThirdCutoff, activeConditionKey)}+).`;
  }

  const cobCol = meta.columns.find((c) => c.key === activeCobensKey)!;
  if (incomeFilter !== 'all' && decodedCond) {
    let count = 0;
    for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
      const d = decodedCond.incomeDecile[i];
      if (
        (incomeFilter === 'lowest_20' && d <= 2) ||
        (incomeFilter === 'lowest_40' && d <= 4) ||
        (incomeFilter === 'other_60' && d >= 5)
      ) {
        count++;
      }
    }
    const label =
      incomeFilter === 'lowest_20'
        ? 'the 20% lowest-income neighbourhoods'
        : incomeFilter === 'lowest_40'
          ? 'the 40% lowest-income neighbourhoods'
          : 'the higher-income 60% of neighbourhoods';
    return `Showing ${count.toLocaleString('en-GB')} English neighbourhoods in ${label} for ${cobCol.label.toLowerCase()}.`;
  }

  if (cobCol.key === 'excess_heat') {
    return 'Modelled 2025–2050 excess heat benefit stays near £0 everywhere across the UK.';
  }
  if (cobCol.key === 'hassle_costs') {
    const negCount = quantileSpec?.activeCount ?? cobCol.negatives;
    const typ = formatGbpPerPerson(cobCol.perPersonMedian * 1_000_000);
    return `${negCount.toLocaleString('en-GB')} UK neighbourhoods show longer travel-time costs in 2025–2050 (${typ} per person in a typical area).`;
  }
  const typ = formatCobensValue(
    cobensUnit === 'per_person' ? cobCol.perPersonMedian * 1_000_000 : cobCol.median,
    cobensUnit,
    false
  );
  return `Modelled ${cobCol.label.toLowerCase()} brings ${formatTotalBillionsOrMillions(cobCol.total, false)} across the UK, 2025–2050 (${typ} in a typical neighbourhood).`;
}

export interface StoryChapterSpec {
  id: 'gives_back' | 'what_it_costs' | 'overlap' | 'act_first' | 'find_place';
  stepLabel: string;
  headline: string;
  sentences: [string, string];
  scopeNote: string;
}

export function buildStoryChapters(
  meta: AreasMeta,
  condMeta: ConditionsMeta
): StoryChapterSpec[] {
  const sumCol = meta.columns.find((c) => c.key === 'sum')!;
  const physCol = meta.columns.find((c) => c.key === 'physical_activity')!;
  const aqCol = meta.columns.find((c) => c.key === 'air_quality')!;
  const hassleCol = meta.columns.find((c) => c.key === 'hassle_costs')!;

  const airPm25Issue = condMeta.priorityIssues.find((p) => p.id === 'air_pm25')!;
  const noiseIssue = condMeta.priorityIssues.find((p) => p.id === 'noise')!;
  const coldIssue = condMeta.priorityIssues.find((p) => p.id === 'cold_homes')!;

  const fpCol = condMeta.columns.find((c) => c.key === 'fuel_poverty')!;
  const pmCol = condMeta.columns.find((c) => c.key === 'pm25')!;

  const summary = condMeta.storySummary;

  return [
    {
      id: 'gives_back',
      stepLabel: 'Chapter 1 of 5',
      headline: `Across the UK, climate action brings ${formatTotalBillionsOrMillions(sumCol.total, false)} in net benefit, 2025–2050`,
      sentences: [
        `${meta.modelledCount.toLocaleString('en-GB')} of ${meta.count.toLocaleString('en-GB')} neighbourhoods have a 2025–2050 net-benefit estimate, led by physical activity (${formatTotalBillionsOrMillions(physCol.total, false)}) and air quality (${formatTotalBillionsOrMillions(aqCol.total, false)}).`,
        `A typical UK neighbourhood sees ${formatGbpPerPerson(sumCol.perPersonMedian * 1_000_000, false)} per person over the period.`,
      ],
      scopeNote: 'All UK small areas · 2025–2050 modelled present values',
    },
    {
      id: 'what_it_costs',
      stepLabel: 'Chapter 2 of 5',
      headline: 'Almost everywhere pays in longer travel times',
      sentences: [
        `${hassleCol.negatives.toLocaleString('en-GB')} of ${meta.modelledCount.toLocaleString('en-GB')} modelled UK areas show a travel-time cost, with a typical impact of ${formatGbpPerPerson(hassleCol.perPersonMedian * 1_000_000)} per person.`,
        `Only ${sumCol.negatives.toLocaleString('en-GB')} areas end with an overall net cost once health, warmth and cleaner air benefits are counted.`,
      ],
      scopeNote: 'All UK small areas · longer travel times (Hassle costs)',
    },
    {
      id: 'overlap',
      stepLabel: 'Chapter 3 of 5',
      headline: `${summary.overlapAnyTwoTopThirdCount.toLocaleString('en-GB')} English neighbourhoods rank high on two or more pressures`,
      sentences: [
        `Here, "high" means England's top third on fine-particle pollution (PM2.5) or NO2, transport noise (55 dB+), or cold homes, and ${summary.overlapAllThreeCount.toLocaleString('en-GB')} areas rank high on all three.`,
        `Wales, Scotland and Northern Ireland retain their 2025–2050 climate estimates and show ${condMeta.nonEnglandMessage.toLowerCase()}.`,
      ],
      scopeNote: `England (${summary.englandCount.toLocaleString('en-GB')} areas) · current pressures paired`,
    },
    {
      id: 'act_first',
      stepLabel: 'Chapter 4 of 5',
      headline: 'Where to act first',
      sentences: [
        `Under England's top-third threshold, ${coldIssue.counts.actFirst.toLocaleString('en-GB')} neighbourhoods sit in Act first for cold homes, ${airPm25Issue.counts.actFirst.toLocaleString('en-GB')} for fine-particle pollution (PM2.5), and ${noiseIssue.counts.actFirst.toLocaleString('en-GB')} for transport noise.`,
        'Areas raised above the map sit in Act first for cold homes, though Act first counts across issues overlap and must not be added up.',
      ],
      scopeNote: 'England · Cold homes Act first areas raised',
    },
    {
      id: 'find_place',
      stepLabel: 'Chapter 5 of 5',
      headline: 'Find your place',
      sentences: [
        `Search any of ${meta.count.toLocaleString('en-GB')} UK areas to see how it compares against typical England levels (${formatConditionThreshold(fpCol.median, 'fuel_poverty')} fuel poverty, ${formatConditionThreshold(pmCol.median, 'pm25')} PM2.5).`,
        'Check its biggest current issue, 2025–2050 modelled benefits and costs, and official options to consider.',
      ],
      scopeNote: 'Search or click any neighbourhood on the map',
    },
  ];
}

export function computeEnglandOverlapCounts(
  decodedCond: DecodedConditions,
  condMeta: ConditionsMeta
): Uint8Array {
  const pmCut = condMeta.columns.find((c) => c.key === 'pm25')!.topThirdCutoff;
  const no2Cut = condMeta.columns.find((c) => c.key === 'no2')!.topThirdCutoff;
  const noiseCut = condMeta.columns.find((c) => c.key === 'noise_55db')!.topThirdCutoff;
  const fpCut = condMeta.columns.find((c) => c.key === 'fuel_poverty')!.topThirdCutoff;

  const out = new Uint8Array(ENGLAND_AREA_COUNT);
  for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
    const highAir = decodedCond.pm25[i] >= pmCut || decodedCond.no2[i] >= no2Cut;
    const highNoise = decodedCond.noise55Pct[i] >= noiseCut;
    const highCold = decodedCond.fuelPoverty[i] >= fpCut;
    out[i] = (highAir ? 1 : 0) + (highNoise ? 1 : 0) + (highCold ? 1 : 0);
  }
  return out;
}

export type CompareTarget =
  | { kind: 'area'; idx: number }
  | { kind: 'la'; laIdx: number };

export interface ComparePlaceHeader {
  target: CompareTarget;
  title: string;
  subtitle: string;
  code: string;
  countryName: string;
  population: number;
  areaCount: number;
  isEngland: boolean;
  hasCobensData: boolean;
}

export interface ConditionCompareRow {
  key: ConditionColumnKey;
  label: string;
  valA: number;
  valB: number;
  formattedA: string;
  formattedB: string;
  diffFormatted: string;
  tooSmallToMatter: boolean;
  noteText: string;
}

export interface CobensCompareRow {
  key: ValueColumnKey;
  label: string;
  kind: 'total' | 'benefit' | 'cost' | 'near_zero';
  valA: number;
  valB: number;
  formattedA: string;
  formattedB: string;
  diffFormatted: string;
  tooSmallToMatter: boolean;
  noteText: string;
}

export interface CompareActionSummary {
  rule: ActionRule;
  aMatchedAreas: number;
  aTotalAreas: number;
  bMatchedAreas: number;
  bTotalAreas: number;
}

export interface ComparisonReport {
  placeA: ComparePlaceHeader;
  placeB: ComparePlaceHeader;
  mixedGranularity: boolean;
  conditionRows: ConditionCompareRow[];
  cobensRows: CobensCompareRow[];
  actionSummaries: CompareActionSummary[];
  tooSmallConditionCount: number;
  tooSmallCobensCount: number;
}

interface InternalCompareProfile {
  header: ComparePlaceHeader;
  areaIndices: number[];
  conditions: Record<ConditionColumnKey, number>;
  cobensPp: Record<ValueColumnKey, number>;
  actionCounts: Map<string, number>;
}

function buildInternalCompareProfile(
  target: CompareTarget,
  decodedAreas: DecodedAreas,
  meta: AreasMeta,
  decodedCond: DecodedConditions | null,
  condMeta: ConditionsMeta | null,
  actionsData: ActionsDataset | null,
  names: string[] | null,
  cache: Partial<Record<ValueColumnKey, Float64Array>>
): InternalCompareProfile {
  const emptyConditions: Record<ConditionColumnKey, number> = {
    pm25: Number.NaN,
    no2: Number.NaN,
    noise_55db: Number.NaN,
    fuel_poverty: Number.NaN,
    income_score: Number.NaN,
  };
  const cobensPp = {} as Record<ValueColumnKey, number>;
  const actionCounts = new Map<string, number>();

  if (target.kind === 'area') {
    const idx = target.idx;
    const code = meta.codes[idx];
    const name = names?.[idx] ?? code;
    const la = meta.localAuthorities[decodedAreas.laIdx[idx]];
    const pop = decodedAreas.population[idx];
    const hasData = decodedAreas.hasData[idx] === 1;
    const isEngland = idx < ENGLAND_AREA_COUNT && Boolean(decodedCond);

    if (isEngland && decodedCond) {
      emptyConditions.pm25 = decodedCond.pm25[idx];
      emptyConditions.no2 = decodedCond.no2[idx];
      emptyConditions.noise_55db = decodedCond.noise55Pct[idx];
      emptyConditions.fuel_poverty = decodedCond.fuelPoverty[idx];
      emptyConditions.income_score = decodedCond.incomeScore[idx];

      const matched = matchActionsForArea(
        idx,
        actionsData,
        decodedAreas,
        meta,
        decodedCond,
        condMeta,
        cache
      );
      for (const r of matched) {
        actionCounts.set(r.id, 1);
      }
    }

    for (const key of VALUE_COLUMNS) {
      if (!hasData || pop <= 0) {
        cobensPp[key] = Number.NaN;
      } else {
        const arr = getOrDecodeCobensRaw(key, decodedAreas, meta, cache);
        cobensPp[key] = (arr[idx] * 1_000_000) / pop;
      }
    }

    return {
      header: {
        target,
        title: name,
        subtitle: `${la?.name ?? 'Unknown council'} · Neighbourhood`,
        code,
        countryName: countryNameForCode(code),
        population: pop,
        areaCount: 1,
        isEngland,
        hasCobensData: hasData,
      },
      areaIndices: [idx],
      conditions: emptyConditions,
      cobensPp,
      actionCounts,
    };
  }

  // Local authority profile
  const laIdx = target.laIdx;
  const laMeta = meta.localAuthorities[laIdx];
  const areaIndices: number[] = [];
  let sumPopModelled = 0;

  for (let i = 0; i < meta.count; i++) {
    if (decodedAreas.laIdx[i] !== laIdx) continue;
    areaIndices.push(i);
    if (decodedAreas.hasData[i] === 1) {
      sumPopModelled += decodedAreas.population[i];
    }
  }

  const isEngland = laMeta.code.startsWith('E');
  if (isEngland && condMeta) {
    const laCond = condMeta.englandLAConditions.find((c) => c.code === laMeta.code);
    if (laCond) {
      emptyConditions.pm25 = laCond.pm25Mean;
      emptyConditions.no2 = laCond.no2Mean;
      emptyConditions.noise_55db = laCond.noise55PctMean;
      emptyConditions.fuel_poverty = laCond.fuelPovertyPct;
      emptyConditions.income_score = laCond.incomeScoreMean;
    }
    if (decodedCond && actionsData) {
      for (const idx of areaIndices) {
        const matched = matchActionsForArea(
          idx,
          actionsData,
          decodedAreas,
          meta,
          decodedCond,
          condMeta,
          cache
        );
        for (const r of matched) {
          actionCounts.set(r.id, (actionCounts.get(r.id) ?? 0) + 1);
        }
      }
    }
  }

  for (const key of VALUE_COLUMNS) {
    if (sumPopModelled <= 0) {
      cobensPp[key] = Number.NaN;
      continue;
    }
    const arr = getOrDecodeCobensRaw(key, decodedAreas, meta, cache);
    let sumM = 0;
    for (const idx of areaIndices) {
      if (decodedAreas.hasData[idx] === 1) {
        sumM += arr[idx];
      }
    }
    cobensPp[key] = (sumM * 1_000_000) / sumPopModelled;
  }

  return {
    header: {
      target,
      title: laMeta.name,
      subtitle: `Local authority · ${laMeta.totalAreas.toLocaleString('en-GB')} areas`,
      code: laMeta.code,
      countryName:
        laMeta.code.startsWith('E')
          ? 'England'
          : laMeta.code.startsWith('W')
            ? 'Wales'
            : laMeta.code.startsWith('S')
              ? 'Scotland'
              : 'Northern Ireland',
      population: laMeta.population,
      areaCount: laMeta.totalAreas,
      isEngland,
      hasCobensData: sumPopModelled > 0,
    },
    areaIndices,
    conditions: emptyConditions,
    cobensPp,
    actionCounts,
  };
}

function evaluateConditionDifference(
  key: ConditionColumnKey,
  valA: number,
  valB: number
): { diffFormatted: string; tooSmallToMatter: boolean; noteText: string } {
  if (!Number.isFinite(valA) || !Number.isFinite(valB)) {
    return {
      diffFormatted: '—',
      tooSmallToMatter: false,
      noteText: 'Condition data not yet added outside England.',
    };
  }
  const absDiff = Math.abs(valA - valB);
  const higher = valA > valB ? 'A' : valB > valA ? 'B' : 'Same';

  if (key === 'pm25') {
    const tooSmall = absDiff < 0.5;
    return {
      diffFormatted:
        tooSmall || higher === 'Same'
          ? 'Similar'
          : `${higher} +${absDiff.toFixed(1)} µg/m³`,
      tooSmallToMatter: tooSmall,
      noteText: tooSmall
        ? 'Difference under 0.5 µg/m³ — too small to matter on a 1 km grid model.'
        : `${higher} is higher on background PM2.5.`,
    };
  }
  if (key === 'no2') {
    const tooSmall = absDiff < 1.0;
    return {
      diffFormatted:
        tooSmall || higher === 'Same'
          ? 'Similar'
          : `${higher} +${absDiff.toFixed(1)} µg/m³`,
      tooSmallToMatter: tooSmall,
      noteText: tooSmall
        ? 'Difference under 1.0 µg/m³ — too small to matter on a 1 km grid model.'
        : `${higher} is higher on background NO2.`,
    };
  }
  if (key === 'noise_55db') {
    const tooSmall = absDiff < 3.0;
    return {
      diffFormatted:
        tooSmall || higher === 'Same' ? 'Similar' : `${higher} +${Math.round(absDiff)} pp`,
      tooSmallToMatter: tooSmall,
      noteText: tooSmall
        ? 'Within 3 percentage points — difference too small to matter for modelled transport noise.'
        : `${higher} has a noticeably larger share above 55 dB.`,
    };
  }
  if (key === 'fuel_poverty') {
    const tooSmall = absDiff < 1.5;
    return {
      diffFormatted:
        tooSmall || higher === 'Same' ? 'Similar' : `${higher} +${absDiff.toFixed(1)} pp`,
      tooSmallToMatter: tooSmall,
      noteText: tooSmall
        ? 'Within 1.5 percentage points — too small to matter for DESNZ small-area fuel poverty.'
        : `${higher} has a materially higher share in fuel poverty.`,
    };
  }
  // income_score
  const tooSmall = absDiff < 2.0;
  return {
    diffFormatted:
      tooSmall || higher === 'Same' ? 'Similar' : `${higher} +${absDiff.toFixed(1)} pp`,
    tooSmallToMatter: tooSmall,
    noteText: tooSmall
      ? 'Within 2 percentage points — income context is broadly similar.'
      : `${higher} has a higher share of low-income households.`,
  };
}

function evaluateCobensDifference(
  key: ValueColumnKey,
  valA: number,
  valB: number
): { diffFormatted: string; tooSmallToMatter: boolean; noteText: string } {
  if (!Number.isFinite(valA) || !Number.isFinite(valB)) {
    return {
      diffFormatted: '—',
      tooSmallToMatter: false,
      noteText: 'One place lacks CO-BENS modelled data.',
    };
  }
  if (key === 'excess_heat') {
    return {
      diffFormatted: 'Near £0',
      tooSmallToMatter: true,
      noteText: 'Modelled excess heat is under £0.01 per person everywhere — too small to matter.',
    };
  }
  const absDiff = Math.abs(valA - valB);
  const scaleRef = Math.max(Math.abs(valA), Math.abs(valB));
  const threshold = Math.max(25, scaleRef * 0.05);
  const tooSmall = absDiff < threshold;
  const higher = valA > valB ? 'A' : valB > valA ? 'B' : 'Same';

  if (tooSmall || higher === 'Same') {
    return {
      diffFormatted: 'Similar',
      tooSmallToMatter: true,
      noteText: `Within ${formatGbpPerPerson(threshold, false)} (under 5%) on a 25-year modelled estimate — difference too small to matter.`,
    };
  }
  const diffGbp = Math.round(absDiff).toLocaleString('en-GB');
  const labelDir =
    valA < 0 && valB < 0
      ? valA < valB
        ? 'A steeper cost'
        : 'B steeper cost'
      : `${higher} +£${diffGbp}`;
  return {
    diffFormatted: `${labelDir}/person`,
    tooSmallToMatter: false,
    noteText:
      valA < 0 && valB < 0
        ? `Differs by £${diffGbp} per person in modelled cost.`
        : `${higher} sits £${diffGbp} per person higher in 2025–2050 benefit.`,
  };
}

export function buildComparisonReport(
  targetA: CompareTarget,
  targetB: CompareTarget,
  decodedAreas: DecodedAreas,
  meta: AreasMeta,
  decodedCond: DecodedConditions | null,
  condMeta: ConditionsMeta | null,
  actionsData: ActionsDataset | null,
  names: string[] | null,
  cache: Partial<Record<ValueColumnKey, Float64Array>>
): ComparisonReport {
  const profA = buildInternalCompareProfile(
    targetA,
    decodedAreas,
    meta,
    decodedCond,
    condMeta,
    actionsData,
    names,
    cache
  );
  const profB = buildInternalCompareProfile(
    targetB,
    decodedAreas,
    meta,
    decodedCond,
    condMeta,
    actionsData,
    names,
    cache
  );

  const condOrder: Array<{ key: ConditionColumnKey; label: string }> = [
    { key: 'fuel_poverty', label: 'Cold homes (fuel poverty)' },
    { key: 'noise_55db', label: 'Transport noise (55 dB+)' },
    { key: 'pm25', label: 'Fine particles (PM2.5)' },
    { key: 'no2', label: 'Nitrogen dioxide (NO2)' },
    { key: 'income_score', label: 'Low-income households' },
  ];

  const conditionRows: ConditionCompareRow[] = condOrder.map(({ key, label }) => {
    const valA = profA.conditions[key];
    const valB = profB.conditions[key];
    const evalDiff = evaluateConditionDifference(key, valA, valB);
    return {
      key,
      label,
      valA,
      valB,
      formattedA: Number.isFinite(valA)
        ? formatConditionValue(valA, key)
        : 'Condition data not yet added',
      formattedB: Number.isFinite(valB)
        ? formatConditionValue(valB, key)
        : 'Condition data not yet added',
      diffFormatted: evalDiff.diffFormatted,
      tooSmallToMatter: evalDiff.tooSmallToMatter,
      noteText: evalDiff.noteText,
    };
  });

  const cobensRows: CobensCompareRow[] = VALUE_COLUMNS.map((key) => {
    const colMeta = meta.columns.find((c) => c.key === key)!;
    const valA = profA.cobensPp[key];
    const valB = profB.cobensPp[key];
    const evalDiff = evaluateCobensDifference(key, valA, valB);
    const kind: CobensCompareRow['kind'] =
      key === 'sum'
        ? 'total'
        : colMeta.isNearZero
          ? 'near_zero'
          : colMeta.total < 0
            ? 'cost'
            : 'benefit';
    return {
      key,
      label: colMeta.label,
      kind,
      valA,
      valB,
      formattedA: Number.isFinite(valA) ? `${formatGbpPerPerson(valA)}` : 'No data',
      formattedB: Number.isFinite(valB) ? `${formatGbpPerPerson(valB)}` : 'No data',
      diffFormatted: evalDiff.diffFormatted,
      tooSmallToMatter: evalDiff.tooSmallToMatter,
      noteText: evalDiff.noteText,
    };
  });

  const actionSummaries: CompareActionSummary[] = (actionsData?.rules ?? [])
    .map((rule) => ({
      rule,
      aMatchedAreas: profA.actionCounts.get(rule.id) ?? 0,
      aTotalAreas: profA.header.areaCount,
      bMatchedAreas: profB.actionCounts.get(rule.id) ?? 0,
      bTotalAreas: profB.header.areaCount,
    }))
    .filter((entry) => entry.aMatchedAreas > 0 || entry.bMatchedAreas > 0);

  return {
    placeA: profA.header,
    placeB: profB.header,
    mixedGranularity: targetA.kind !== targetB.kind,
    conditionRows,
    cobensRows,
    actionSummaries,
    tooSmallConditionCount: conditionRows.filter((r) => r.tooSmallToMatter).length,
    tooSmallCobensCount: cobensRows.filter((r) => r.tooSmallToMatter).length,
  };
}

export interface PrintBriefConditionItem {
  key: ExploreConditionKey;
  label: string;
  formattedValue: string;
  verdict: string;
  typicalText: string;
  noteTag?: string;
}

export interface PrintBriefCobensItem {
  key: ValueColumnKey;
  label: string;
  formattedPerPerson: string;
  valPerPerson: number;
  isNearZero: boolean;
}

export interface PrintBriefOptionItem {
  id: string;
  issue: string;
  whoCanAct: string;
  action: string;
  tradeOff: string;
  sourceTitle: string;
  sourceUrl: string;
  lastCheckedFormatted: string;
}

export interface AreaPrintBriefData {
  code: string;
  areaName: string;
  laName: string;
  countryName: string;
  population: number;
  isEngland: boolean;
  hasCobensData: boolean;
  incomeLine: string;
  issueLine: string;
  optionLine: string;
  actFirstIssues: string[];
  netPerPersonFormatted: string;
  areaTotalFormatted: string;
  englandMedianNetFormatted: string;
  conditions: PrintBriefConditionItem[];
  cobensRows: PrintBriefCobensItem[];
  options: PrintBriefOptionItem[];
  limitations: string[];
  creditLine: string;
  actionsLastCheckedFormatted: string;
}

export function buildAreaPrintBriefData(
  areaIdx: number,
  decodedAreas: DecodedAreas,
  meta: AreasMeta,
  decodedCond: DecodedConditions | null,
  condMeta: ConditionsMeta | null,
  actionsData: ActionsDataset | null,
  names: string[] | null,
  cache: Partial<Record<ValueColumnKey, Float64Array>>
): AreaPrintBriefData {
  const code = meta.codes[areaIdx];
  const areaName = names?.[areaIdx] ?? code;
  const laName = meta.localAuthorities[decodedAreas.laIdx[areaIdx]]?.name ?? 'Unknown council';
  const countryName = countryNameForCode(code);
  const population = decodedAreas.population[areaIdx];
  const hasCobensData = decodedAreas.hasData[areaIdx] === 1;
  const isEngland = areaIdx < ENGLAND_AREA_COUNT && Boolean(decodedCond && condMeta);

  const toPerPerson = (key: ValueColumnKey): number => {
    if (!hasCobensData || population <= 0) return Number.NaN;
    const arr = getOrDecodeCobensRaw(key, decodedAreas, meta, cache);
    return (arr[areaIdx] * 1_000_000) / population;
  };
  const netPp = toPerPerson('sum');
  const netMillions = hasCobensData
    ? getOrDecodeCobensRaw('sum', decodedAreas, meta, cache)[areaIdx]
    : Number.NaN;

  const condSpecs: Array<{
    key: ExploreConditionKey;
    noteTag?: string;
  }> = [
    { key: 'fuel_poverty' },
    { key: 'noise_55db', noteTag: '55 dB level · transport noise only' },
    { key: 'pm25' },
    { key: 'no2' },
  ];

  const conditions: PrintBriefConditionItem[] = [];
  const summaryCondRows: Array<{
    key: ExploreConditionKey;
    label: string;
    value: number;
    median: number;
    verdict: string;
  }> = [];
  const actFirstIssues: string[] = [];
  let incomeLine = 'Condition data not yet added outside England.';

  if (isEngland && decodedCond && condMeta) {
    const decile = decodedCond.incomeDecile[areaIdx];
    const scorePct = decodedCond.incomeScore[areaIdx];
    incomeLine = `${incomeDecilePlainLabel(decile)} (estimated ${scorePct.toFixed(1)}% low-income households, Band ${decile} of 10).`;

    for (const spec of condSpecs) {
      const col = condMeta.columns.find((c) => c.key === spec.key)!;
      const val = getConditionValueAt(decodedCond, areaIdx, spec.key);
      const verdict = describeConditionThird(val, col.p33, col.topThirdCutoff);
      conditions.push({
        key: spec.key,
        label: col.label,
        formattedValue: formatConditionValue(val, spec.key),
        verdict,
        typicalText: `Most places ~${formatConditionThreshold(col.median, spec.key)}`,
        noteTag: spec.noteTag,
      });
      summaryCondRows.push({
        key: spec.key,
        label: col.label,
        value: val,
        median: col.median,
        verdict,
      });
    }

    if (hasCobensData) {
      const pAirPm = condMeta.priorityIssues.find((p) => p.id === 'air_pm25')!;
      const pAirNo2 = condMeta.priorityIssues.find((p) => p.id === 'air_no2')!;
      const pNoise = condMeta.priorityIssues.find((p) => p.id === 'noise')!;
      const pCold = condMeta.priorityIssues.find((p) => p.id === 'cold_homes')!;

      if (
        (decodedCond.pm25[areaIdx] >= pAirPm.pressureTopThird ||
          decodedCond.no2[areaIdx] >= pAirNo2.pressureTopThird) &&
        toPerPerson('air_quality') >= pAirPm.gainTopThirdGbp
      ) {
        actFirstIssues.push('Air quality');
      }
      if (
        decodedCond.noise55Pct[areaIdx] >= pNoise.pressureTopThird &&
        toPerPerson('noise') >= pNoise.gainTopThirdGbp
      ) {
        actFirstIssues.push('Transport noise');
      }
      if (
        decodedCond.fuelPoverty[areaIdx] >= pCold.pressureTopThird &&
        toPerPerson('excess_cold') + toPerPerson('dampness') >= pCold.gainTopThirdGbp
      ) {
        actFirstIssues.push('Cold homes');
      }
    }
  }

  const matchedActions = matchActionsForArea(
    areaIdx,
    actionsData,
    decodedAreas,
    meta,
    decodedCond,
    condMeta,
    cache
  );

  const quickSummary = computeAreaQuickSummary({
    isEngland,
    hasCobensData,
    netPerPersonTrue: netPp,
    condRows: summaryCondRows,
    actFirstIssues,
    matchedActions,
  });

  const cobensRows: PrintBriefCobensItem[] = VALUE_COLUMNS.filter((k) => k !== 'sum').map((key) => {
    const colMeta = meta.columns.find((c) => c.key === key)!;
    const val = toPerPerson(key);
    return {
      key,
      label: colMeta.label,
      formattedPerPerson: !hasCobensData
        ? 'No data'
        : colMeta.isNearZero
          ? 'Under £0.01'
          : formatGbpPerPerson(val),
      valPerPerson: val,
      isNearZero: colMeta.isNearZero,
    };
  });

  const options: PrintBriefOptionItem[] = matchedActions.map((r) => ({
    id: r.id,
    issue: r.issue,
    whoCanAct: r.whoCanAct,
    action: r.action,
    tradeOff: r.tradeOff,
    sourceTitle: r.sourceTitle,
    sourceUrl: r.sourceUrl,
    lastCheckedFormatted: formatCheckedIsoDate(r.lastChecked),
  }));

  const limitations: string[] = [
    '2025–2050 benefit and cost figures are modelled present values (2025 base), not measured outcomes; unit (£m) is inferred from the UK total matching £160bn.',
    'Fine-particle pollution (PM2.5) and NO2 are modelled on 1 km grid squares and do not capture busy street kerbsides; transport noise covers combined road, rail and air above 55 dB only.',
    'Fuel poverty uses DESNZ Official Statistics in Development (reliable for broad patterns, not comparing small differences between neighbouring areas); heat hazard is omitted (no England-wide open dataset, under £0.01/person modelled benefit).',
  ];
  if (!isEngland) {
    limitations.push(
      'Wales, Scotland and Northern Ireland: current condition baselines and action rules are not yet added.'
    );
  }
  if (!hasCobensData) {
    limitations.push(
      'This small area has no published CO-BENS modelled row (reported as No data, never zero).'
    );
  }

  return {
    code,
    areaName,
    laName,
    countryName,
    population,
    isEngland,
    hasCobensData,
    incomeLine,
    issueLine: quickSummary.issueLine,
    optionLine: quickSummary.optionLine,
    actFirstIssues,
    netPerPersonFormatted: hasCobensData ? `${formatGbpPerPerson(netPp)} per person` : 'No data',
    areaTotalFormatted: hasCobensData ? formatTotalBillionsOrMillions(netMillions) : 'No data',
    englandMedianNetFormatted: `~${formatGbpPerPerson(meta.columns[0].perPersonMedian * 1_000_000, false)} per person`,
    conditions,
    cobensRows,
    options,
    limitations,
    creditLine: meta.credit,
    actionsLastCheckedFormatted: actionsData
      ? formatCheckedIsoDate(actionsData.lastChecked)
      : 'Not verified',
  };
}
