import {
  VALUE_COLUMNS,
  decodeColumnValues,
  type AreasMeta,
  type DecodedAreas,
  type ValueColumnKey,
} from './areasCodec';
import {
  ENGLAND_AREA_COUNT,
  getConditionValueAt,
  type ConditionColumnKey,
  type ConditionsMeta,
  type DecodedConditions,
} from './conditionsCodec';

export type WorkspaceTab = 'explore' | 'combine' | 'priority';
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
    description: 'Two current conditions in England: Fine particles (PM2.5) and Transport noise (55 dB+).',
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
    description: 'High current problem and high modelled climate gain — strong candidate for early local action.',
  },
  {
    id: 'needs_other',
    code: 1,
    label: 'Needs other measures',
    color: '#C25A28',
    description: 'High current problem but smaller modelled climate gain — likely needs direct support or other policies too.',
  },
  {
    id: 'opportunity',
    code: 2,
    label: 'Opportunity',
    color: '#72B8B2',
    description: 'Lower current pressure today but large modelled climate gain available through 2050.',
  },
  {
    id: 'monitor',
    code: 3,
    label: 'Monitor',
    color: '#DCE2DC',
    description: 'Lower current pressure and smaller modelled gain — keep under routine observation.',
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
