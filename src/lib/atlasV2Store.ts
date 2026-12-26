import { create } from 'zustand';
import {
  VALUE_COLUMNS,
  createUKTransverseMercator,
  decodeAreasBinary,
  decodeColumnValues,
  type AreasMeta,
  type DecodedAreas,
  type ValueColumnKey,
} from './areasCodec';
import {
  ENGLAND_AREA_COUNT,
  decodeConditionsBinary,
  getConditionValueAt,
  type ConditionsMeta,
  type DecodedConditions,
} from './conditionsCodec';
import {
  BIVARIATE_COLORS,
  COMBINE_PRESETS,
  buildQuantileSpecFromValues,
  computeEnglandOverlapCounts,
  evaluateCombineLayers,
  evaluatePriorityFinder,
  type ActionsDataset,
  type CobensUnitMode,
  type CombineMode,
  type CombinePresetSpec,
  type CombineResult,
  type CompareTarget,
  type ExploreConditionKey,
  type LayerRef,
  type PriorityEvaluationResult,
  type PriorityGroupId,
  type PriorityIssueId,
  type QuantileSpec,
  type WorkspaceTab,
} from './v2Analysis';

export type LayerDomain = 'cobens' | 'condition';
export type CobensUnit = CobensUnitMode;
export type IncomeFilter = 'all' | 'lowest_20' | 'lowest_40' | 'other_60';

export type { ExploreConditionKey, QuantileSpec, WorkspaceTab };

export const COBENS_GROUPS: Array<{
  group: 'Summary' | 'Health' | 'Home' | 'Travel' | 'Environment';
  keys: ValueColumnKey[];
  noConditionNote?: string;
}> = [
  { group: 'Summary', keys: ['sum'] },
  {
    group: 'Health',
    keys: ['physical_activity', 'diet_change'],
    noConditionNote: 'Benefits only — no baseline condition data',
  },
  { group: 'Home', keys: ['excess_cold', 'dampness'] },
  {
    group: 'Travel',
    keys: ['hassle_costs', 'congestion', 'road_safety', 'road_repairs'],
    noConditionNote: 'Benefits or costs only — no baseline condition data',
  },
  { group: 'Environment', keys: ['air_quality', 'noise'] },
];

export const CONDITION_GROUPS: Array<{
  group: 'Environment' | 'Home';
  keys: ExploreConditionKey[];
}> = [
  { group: 'Environment', keys: ['pm25', 'no2', 'noise_55db'] },
  { group: 'Home', keys: ['fuel_poverty'] },
];

export const GAIN_CLASS_COLORS = ['#E4F1EF', '#B2DAD6', '#6CB5AE', '#2E8D86', '#0B6E69'] as const;
export const COST_CLASS_COLORS = ['#FAF0E6', '#F0CEAE', '#E19E67', '#C66E33', '#A64B17'] as const;
export const CONDITION_THIRD_COLORS = {
  lowest: '#F6E9C8',
  middle: '#DF8E44',
  highest: '#9E3314',
  noData: '#D5DFDF',
} as const;

export const FOCUS_CITIES: Array<{
  name: string;
  lon: number;
  lat: number;
  zoom: number;
}> = [
  { name: 'London', lon: -0.1276, lat: 51.5072, zoom: 10.1 },
  { name: 'Manchester', lon: -2.2426, lat: 53.4808, zoom: 10.4 },
  { name: 'Birmingham', lon: -1.8904, lat: 52.4862, zoom: 10.4 },
  { name: 'Glasgow', lon: -4.2518, lat: 55.8642, zoom: 10.4 },
  { name: 'Cardiff', lon: -3.1791, lat: 51.4816, zoom: 10.8 },
  { name: 'Belfast', lon: -5.9301, lat: 54.5973, zoom: 10.9 },
];

function classifyQuantileColor(val: number, spec: QuantileSpec | null): string {
  if (!spec || !Number.isFinite(val) || spec.mode === 'near_zero') return '#ECEFEE';
  if (Math.abs(val) <= 1e-6) return '#ECEFEE';

  const palette = spec.mode === 'gains' ? GAIN_CLASS_COLORS : COST_CLASS_COLORS;
  const sameSign = spec.mode === 'gains' ? val > 0 : val < 0;
  if (!sameSign) {
    return spec.mode === 'gains' ? COST_CLASS_COLORS[4] : GAIN_CLASS_COLORS[4];
  }
  const mag = Math.abs(val);
  const [, b1, b2, b3, b4] = spec.breaks;
  const clsIdx = mag < b1 ? 0 : mag < b2 ? 1 : mag < b3 ? 2 : mag < b4 ? 3 : 4;
  return palette[clsIdx];
}

function defaultCombineResult(
  decodedAreas: DecodedAreas,
  meta: AreasMeta,
  decodedCond: DecodedConditions,
  condMeta: ConditionsMeta,
  cache: Partial<Record<ValueColumnKey, Float64Array>>,
  layerA: LayerRef,
  layerB: LayerRef,
  mode: CombineMode,
  unit: CobensUnit
): CombineResult {
  return evaluateCombineLayers(layerA, layerB, mode, unit, decodedAreas, meta, decodedCond, condMeta, cache);
}

export interface SearchHit {
  kind: 'area' | 'la';
  idx: number;
  label: string;
  sublabel: string;
  code: string;
}

export interface FlyRequest {
  id: number;
  center?: [number, number];
  zoom?: number;
  bounds?: [number, number, number, number];
  pitch?: number;
  bearing?: number;
}

interface AtlasV2State {
  ready: boolean;
  loading: boolean;
  error: string | null;
  meta: AreasMeta | null;
  condMeta: ConditionsMeta | null;
  actionsData: ActionsDataset | null;
  names: string[] | null;
  decodedAreas: DecodedAreas | null;
  decodedCond: DecodedConditions | null;
  overlapCounts: Uint8Array | null;
  coastlineTopo: unknown;
  areaLonLat: Float32Array | null;
  columnCache: Partial<Record<ValueColumnKey, Float64Array>>;
  quantileCache: Record<string, QuantileSpec>;
  codeToIndex: Map<string, number>;

  workspaceTab: WorkspaceTab;
  showStartScreen: boolean;
  dioramaFlightActive: boolean;
  storyActive: boolean;
  storyStep: number;
  searchPromptMode: boolean;
  searchFocusNonce: number;

  // Explore tab
  layerDomain: LayerDomain;
  activeCobensKey: ValueColumnKey;
  cobensUnit: CobensUnit;
  activeConditionKey: ExploreConditionKey;
  incomeFilter: IncomeFilter;

  // Combine tab
  combineMode: CombineMode;
  combineLayerA: LayerRef;
  combineLayerB: LayerRef;
  bivariateCellFilter: number | null;
  bivariateCellHover: number | null;
  combineResult: CombineResult | null;

  // Priority finder tab (England only)
  priorityIssue: PriorityIssueId;
  priorityPressureCutoff: number;
  priorityGainCutoffGbp: number;
  priorityGroupFilter: 'all' | PriorityGroupId;
  priorityResult: PriorityEvaluationResult | null;

  // Compare tab
  compareTargetA: CompareTarget | null;
  compareTargetB: CompareTarget | null;
  compareNextSlot: 'A' | 'B';

  selectedAreaIdx: number | null;
  focusedLaIdx: number | null;
  hoveredAreaIdx: number | null;
  searchResetNonce: number;
  mobileSheetExpanded: boolean;
  aboutOpen: boolean;
  flyRequest: FlyRequest | null;

  loadData: () => Promise<void>;
  setWorkspaceTab: (tab: WorkspaceTab) => void;
  openStartScreen: () => void;
  dismissStartToExplore: () => void;
  startStoryTour: () => void;
  completeDioramaFlight: () => void;
  setStoryStep: (step: number) => void;
  nextStoryStep: () => void;
  prevStoryStep: () => void;
  skipStoryTour: () => void;
  startQuestionPollutedNoisy: () => void;
  startQuestionColdHomes: () => void;
  startQuestionMyPlace: () => void;

  // Explore actions
  setLayerDomain: (domain: LayerDomain) => void;
  setActiveCobensKey: (key: ValueColumnKey) => void;
  setCobensUnit: (unit: CobensUnit) => void;
  setActiveConditionKey: (key: ExploreConditionKey) => void;
  setIncomeFilter: (filter: IncomeFilter) => void;

  // Combine actions
  setCombineMode: (mode: CombineMode) => void;
  setCombineLayerA: (ref: LayerRef) => void;
  setCombineLayerB: (ref: LayerRef) => void;
  applyCombinePreset: (presetId: CombinePresetSpec['id']) => void;
  setBivariateCellFilter: (cell: number | null) => void;
  setBivariateCellHover: (cell: number | null) => void;

  // Priority Finder actions
  setPriorityIssue: (issueId: PriorityIssueId) => void;
  setPriorityCutoffs: (pressureCutoff: number, gainCutoffGbp: number) => void;
  resetPriorityCutoffs: () => void;
  setPriorityGroupFilter: (filter: 'all' | PriorityGroupId) => void;

  // Compare actions
  setCompareTarget: (slot: 'A' | 'B', target: CompareTarget | null) => void;
  swapCompareTargets: () => void;
  startCompareFromArea: (areaIdx: number) => void;
  pickAreaForCompare: (areaIdx: number) => void;
  focusCompareTarget: (target: CompareTarget) => void;

  // Navigation & map actions
  selectArea: (idx: number | null, fly?: boolean) => void;
  selectLocalAuthority: (laIdx: number) => void;
  setHoveredArea: (idx: number | null) => void;
  setMobileSheetExpanded: (expanded: boolean) => void;
  setAboutOpen: (open: boolean) => void;
  flyTo: (req: Omit<FlyRequest, 'id'>) => void;
  resetView: () => void;

  getCobensValues: (key: ValueColumnKey) => Float64Array | null;
  getAreaCobensDisplayValue: (areaIdx: number, key: ValueColumnKey) => number;
  getActiveAreaColorAndOpacity: (areaIdx: number) => {
    color: string;
    opacity: number;
    extrudeHeight: number;
  };
  passesIncomeFilter: (areaIdx: number) => boolean;
  searchPlaces: (query: string, limit?: number) => SearchHit[];
}

let flySeq = 1;

export const UK_DEFAULT_BOUNDS: [number, number, number, number] = [-8.65, 49.86, 1.77, 60.86];
export const ENGLAND_DEFAULT_BOUNDS: [number, number, number, number] = [-6.45, 49.88, 1.77, 55.82];

const INITIAL_LAYER_A: LayerRef = { kind: 'condition', key: 'pm25' };
const INITIAL_LAYER_B: LayerRef = { kind: 'condition', key: 'noise_55db' };

function makeCobensSpecForKey(
  decodedAreas: DecodedAreas,
  meta: AreasMeta,
  rawArr: Float64Array,
  key: ValueColumnKey,
  unit: CobensUnit
): QuantileSpec {
  const colMeta = meta.columns.find((c) => c.key === key);
  if (colMeta?.isNearZero) {
    return {
      mode: 'near_zero',
      breaks: [0, 0, 0, 0, 0, 0],
      activeCount: 0,
      oppositeCount: 0,
      zeroCount: decodedAreas.count,
      medianValue: 0,
      ukTotalMillions: colMeta.total,
    };
  }
  const scaled = new Float64Array(decodedAreas.count);
  for (let i = 0; i < decodedAreas.count; i++) {
    if (decodedAreas.hasData[i] !== 1) {
      scaled[i] = Number.NaN;
      continue;
    }
    if (unit === 'per_area') {
      scaled[i] = rawArr[i];
    } else {
      const pop = decodedAreas.population[i];
      scaled[i] = pop > 0 ? (rawArr[i] * 1_000_000) / pop : 0;
    }
  }
  return buildQuantileSpecFromValues(scaled, decodedAreas, colMeta?.total ?? 0);
}

export const useAtlasV2Store = create<AtlasV2State>((set, get) => ({
  ready: false,
  loading: false,
  error: null,
  meta: null,
  condMeta: null,
  actionsData: null,
  names: null,
  decodedAreas: null,
  decodedCond: null,
  overlapCounts: null,
  coastlineTopo: null,
  areaLonLat: null,
  columnCache: {},
  quantileCache: {},
  codeToIndex: new Map(),

  workspaceTab: 'explore',
  showStartScreen: true,
  dioramaFlightActive: false,
  storyActive: false,
  storyStep: 0,
  searchPromptMode: false,
  searchFocusNonce: 0,

  layerDomain: 'cobens',
  activeCobensKey: 'sum',
  cobensUnit: 'per_person',
  activeConditionKey: 'pm25',
  incomeFilter: 'all',

  combineMode: 'bivariate',
  combineLayerA: INITIAL_LAYER_A,
  combineLayerB: INITIAL_LAYER_B,
  bivariateCellFilter: null,
  bivariateCellHover: null,
  combineResult: null,

  priorityIssue: 'cold_homes',
  priorityPressureCutoff: 11.027,
  priorityGainCutoffGbp: 183.48,
  priorityGroupFilter: 'all',
  priorityResult: null,

  compareTargetA: null,
  compareTargetB: null,
  compareNextSlot: 'A',

  selectedAreaIdx: null,
  focusedLaIdx: null,
  hoveredAreaIdx: null,
  searchResetNonce: 0,
  mobileSheetExpanded: false,
  aboutOpen: false,
  flyRequest: null,

  loadData: async () => {
    const state = get();
    if (state.ready || state.loading) return;
    set({ loading: true, error: null });
    try {
      const [metaRes, binRes, condMetaRes, condBinRes, coastRes, namesRes, actionsRes] =
        await Promise.all([
          fetch('/data/meta.json'),
          fetch('/data/areas.bin'),
          fetch('/data/conditions-en.json'),
          fetch('/data/conditions-en.bin'),
          fetch('/data/coastline.topojson'),
          fetch('/data/names.json'),
          fetch('/data/actions.json'),
        ]);
      if (
        !metaRes.ok ||
        !binRes.ok ||
        !condMetaRes.ok ||
        !condBinRes.ok ||
        !coastRes.ok ||
        !namesRes.ok ||
        !actionsRes.ok
      ) {
        throw new Error('Failed to load one or more atlas data files.');
      }

      const [meta, binAb, condMeta, condAb, coastlineTopo, names, actionsData] =
        (await Promise.all([
          metaRes.json(),
          binRes.arrayBuffer(),
          condMetaRes.json(),
          condBinRes.arrayBuffer(),
          coastRes.json(),
          namesRes.json(),
          actionsRes.json(),
        ])) as [
          AreasMeta,
          ArrayBuffer,
          ConditionsMeta,
          ArrayBuffer,
          unknown,
          string[],
          ActionsDataset,
        ];

      const decodedAreas = decodeAreasBinary(binAb, meta);
      const decodedCond = decodeConditionsBinary(condAb, condMeta);

      const proj = createUKTransverseMercator();
      const areaLonLat = new Float32Array(meta.count * 2);
      const codeToIndex = new Map<string, number>();
      const { centerX, centerZ, halfSpan } = meta.projection;

      for (let i = 0; i < meta.count; i++) {
        codeToIndex.set(meta.codes[i], i);
        const px = centerX + decodedAreas.xNorm[i] * halfSpan;
        const py = centerZ + decodedAreas.zNorm[i] * halfSpan;
        const inv = proj.invert?.([px, py]);
        if (inv) {
          areaLonLat[i * 2] = inv[0];
          areaLonLat[i * 2 + 1] = inv[1];
        }
      }

      const colCache: Partial<Record<ValueColumnKey, Float64Array>> = {};
      for (const key of VALUE_COLUMNS) {
        colCache[key] = decodeColumnValues(decodedAreas, meta, VALUE_COLUMNS.indexOf(key));
      }

      const sumCol = colCache.sum!;
      const sumSpecPp = makeCobensSpecForKey(decodedAreas, meta, sumCol, 'sum', 'per_person');
      const sumSpecArea = makeCobensSpecForKey(decodedAreas, meta, sumCol, 'sum', 'per_area');
      const hassleCol = colCache.hassle_costs!;
      const hassleSpecPp = makeCobensSpecForKey(
        decodedAreas,
        meta,
        hassleCol,
        'hassle_costs',
        'per_person'
      );
      const overlapCounts = computeEnglandOverlapCounts(decodedCond, condMeta);

      const coldSpec = condMeta.priorityIssues.find((p) => p.id === 'cold_homes')!;
      const priorityResult = evaluatePriorityFinder(
        'cold_homes',
        coldSpec.pressureTopThird,
        coldSpec.gainTopThirdGbp,
        decodedAreas,
        meta,
        decodedCond,
        colCache
      );
      const combineResult = defaultCombineResult(
        decodedAreas,
        meta,
        decodedCond,
        condMeta,
        colCache,
        INITIAL_LAYER_A,
        INITIAL_LAYER_B,
        'bivariate',
        'per_person'
      );

      set({
        ready: true,
        loading: false,
        meta,
        condMeta,
        actionsData,
        names,
        decodedAreas,
        decodedCond,
        overlapCounts,
        coastlineTopo,
        areaLonLat,
        codeToIndex,
        columnCache: colCache,
        quantileCache: {
          'sum:per_person': sumSpecPp,
          'sum:per_area': sumSpecArea,
          'hassle_costs:per_person': hassleSpecPp,
        },
        priorityIssue: 'cold_homes',
        priorityPressureCutoff: coldSpec.pressureTopThird,
        priorityGainCutoffGbp: coldSpec.gainTopThirdGbp,
        priorityResult,
        combineResult,
      });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Unable to load atlas data',
      });
    }
  },

  setWorkspaceTab: (tab) =>
    set((state) => {
      const wantsEnglandBounds =
        state.selectedAreaIdx === null &&
        state.focusedLaIdx === null &&
        (tab === 'priority' ||
          (tab === 'combine' &&
            state.combineMode === 'bivariate' &&
            (state.combineLayerA.kind === 'condition' || state.combineLayerB.kind === 'condition')) ||
          (tab === 'explore' && state.layerDomain === 'condition'));

      const wantsUkBounds =
        state.selectedAreaIdx === null &&
        state.focusedLaIdx === null &&
        tab === 'explore' &&
        state.layerDomain === 'cobens' &&
        state.workspaceTab !== 'explore';

      return {
        workspaceTab: tab,
        showStartScreen: false,
        storyActive: false,
        searchPromptMode: false,
        bivariateCellHover: null,
        selectedAreaIdx: null,
        searchResetNonce: state.selectedAreaIdx !== null ? state.searchResetNonce + 1 : state.searchResetNonce,
        flyRequest: wantsEnglandBounds
          ? { id: flySeq++, bounds: ENGLAND_DEFAULT_BOUNDS, pitch: 0, bearing: 0 }
          : wantsUkBounds
            ? { id: flySeq++, bounds: UK_DEFAULT_BOUNDS, pitch: 0, bearing: 0 }
            : state.flyRequest,
      };
    }),

  openStartScreen: () =>
    set({
      showStartScreen: true,
      dioramaFlightActive: false,
      storyActive: false,
      searchPromptMode: false,
      bivariateCellHover: null,
      selectedAreaIdx: null,
      focusedLaIdx: null,
      flyRequest: { id: flySeq++, bounds: UK_DEFAULT_BOUNDS, pitch: 0, bearing: 0 },
    }),

  dismissStartToExplore: () => {
    set({
      showStartScreen: false,
      dioramaFlightActive: false,
      storyActive: false,
      searchPromptMode: false,
      workspaceTab: 'explore',
      layerDomain: 'cobens',
      flyRequest: { id: flySeq++, bounds: UK_DEFAULT_BOUNDS, pitch: 0, bearing: 0 },
    });
    if (!get().ready) void get().loadData();
  },

  startStoryTour: () => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!get().ready) void get().loadData();
    if (reducedMotion) {
      get().setStoryStep(0);
      return;
    }
    set({
      showStartScreen: true,
      dioramaFlightActive: true,
      storyActive: false,
      selectedAreaIdx: null,
      focusedLaIdx: null,
    });
  },

  completeDioramaFlight: () => {
    set({ dioramaFlightActive: false });
    get().setStoryStep(0);
    if (!get().ready) {
      void get().loadData().then(() => {
        if (get().storyActive) get().setStoryStep(get().storyStep);
      });
    }
  },

  setStoryStep: (rawStep) => {
    const step = Math.max(0, Math.min(4, rawStep));
    const state = get();
    const { decodedAreas, meta, decodedCond, condMeta, columnCache, quantileCache } = state;

    if (step === 0 || step === 4) {
      set({
        showStartScreen: false,
        storyActive: true,
        storyStep: step,
        searchPromptMode: false,
        selectedAreaIdx: null,
        focusedLaIdx: null,
        bivariateCellHover: null,
        workspaceTab: 'explore',
        layerDomain: 'cobens',
        activeCobensKey: 'sum',
        cobensUnit: 'per_person',
        incomeFilter: 'all',
        flyRequest: { id: flySeq++, bounds: UK_DEFAULT_BOUNDS, pitch: 0, bearing: 0 },
      });
      return;
    }

    if (step === 1) {
      let nextQCache = quantileCache;
      if (decodedAreas && meta && !quantileCache['hassle_costs:per_person']) {
        const arr = columnCache.hassle_costs ?? decodeColumnValues(decodedAreas, meta, VALUE_COLUMNS.indexOf('hassle_costs'));
        nextQCache = {
          ...quantileCache,
          'hassle_costs:per_person': makeCobensSpecForKey(decodedAreas, meta, arr, 'hassle_costs', 'per_person'),
        };
      }
      set({
        showStartScreen: false,
        storyActive: true,
        storyStep: 1,
        searchPromptMode: false,
        selectedAreaIdx: null,
        focusedLaIdx: null,
        bivariateCellHover: null,
        workspaceTab: 'explore',
        layerDomain: 'cobens',
        activeCobensKey: 'hassle_costs',
        cobensUnit: 'per_person',
        incomeFilter: 'all',
        quantileCache: nextQCache,
        flyRequest: { id: flySeq++, bounds: UK_DEFAULT_BOUNDS, pitch: 0, bearing: 0 },
      });
      return;
    }

    if (step === 2) {
      set({
        showStartScreen: false,
        storyActive: true,
        storyStep: 2,
        searchPromptMode: false,
        selectedAreaIdx: null,
        focusedLaIdx: null,
        bivariateCellHover: null,
        flyRequest: { id: flySeq++, bounds: ENGLAND_DEFAULT_BOUNDS, pitch: 0, bearing: 0 },
      });
      return;
    }

    // step === 3: Where to act first (Cold homes tilted 3D fill-extrusion)
    let nextPriority = state.priorityResult;
    let nextP = state.priorityPressureCutoff;
    let nextG = state.priorityGainCutoffGbp;
    if (decodedAreas && meta && decodedCond && condMeta) {
      const coldSpec = condMeta.priorityIssues.find((p) => p.id === 'cold_homes')!;
      nextP = coldSpec.pressureTopThird;
      nextG = coldSpec.gainTopThirdGbp;
      nextPriority = evaluatePriorityFinder(
        'cold_homes',
        coldSpec.pressureTopThird,
        coldSpec.gainTopThirdGbp,
        decodedAreas,
        meta,
        decodedCond,
        columnCache
      );
    }
    set({
      showStartScreen: false,
      storyActive: true,
      storyStep: 3,
      searchPromptMode: false,
      selectedAreaIdx: null,
      focusedLaIdx: null,
      bivariateCellHover: null,
      workspaceTab: 'priority',
      priorityIssue: 'cold_homes',
      priorityPressureCutoff: nextP,
      priorityGainCutoffGbp: nextG,
      priorityGroupFilter: 'all',
      priorityResult: nextPriority,
      flyRequest: { id: flySeq++, bounds: ENGLAND_DEFAULT_BOUNDS, pitch: 44, bearing: -12 },
    });
  },

  nextStoryStep: () => {
    const { storyStep } = get();
    if (storyStep >= 4) {
      set({ storyActive: false });
      get().startQuestionMyPlace();
      return;
    }
    get().setStoryStep(storyStep + 1);
  },

  prevStoryStep: () => {
    const { storyStep } = get();
    if (storyStep > 0) {
      get().setStoryStep(storyStep - 1);
    }
  },

  skipStoryTour: () => {
    set({
      dioramaFlightActive: false,
      storyActive: false,
      showStartScreen: false,
      searchPromptMode: false,
      workspaceTab: 'explore',
      layerDomain: 'cobens',
      activeCobensKey: 'sum',
      cobensUnit: 'per_person',
      incomeFilter: 'all',
      flyRequest: { id: flySeq++, bounds: UK_DEFAULT_BOUNDS, pitch: 0, bearing: 0 },
    });
  },

  startQuestionPollutedNoisy: () => {
    const state = get();
    set({
      showStartScreen: false,
      dioramaFlightActive: false,
      storyActive: false,
      searchPromptMode: false,
      workspaceTab: 'combine',
      selectedAreaIdx: null,
      focusedLaIdx: null,
      bivariateCellHover: null,
      flyRequest: { id: flySeq++, bounds: ENGLAND_DEFAULT_BOUNDS, pitch: 0, bearing: 0 },
    });
    if (state.ready) {
      state.applyCombinePreset('polluted_noisy');
    } else {
      void state.loadData().then(() => {
        get().applyCombinePreset('polluted_noisy');
      });
    }
  },

  startQuestionColdHomes: () => {
    const state = get();
    set({
      showStartScreen: false,
      dioramaFlightActive: false,
      storyActive: false,
      searchPromptMode: false,
      workspaceTab: 'priority',
      selectedAreaIdx: null,
      focusedLaIdx: null,
      bivariateCellHover: null,
      flyRequest: { id: flySeq++, bounds: ENGLAND_DEFAULT_BOUNDS, pitch: 0, bearing: 0 },
    });
    if (state.ready) {
      state.setPriorityIssue('cold_homes');
    } else {
      void state.loadData().then(() => {
        get().setPriorityIssue('cold_homes');
      });
    }
  },

  startQuestionMyPlace: () => {
    set((state) => ({
      showStartScreen: false,
      dioramaFlightActive: false,
      storyActive: false,
      searchPromptMode: true,
      searchFocusNonce: state.searchFocusNonce + 1,
      workspaceTab: 'explore',
      selectedAreaIdx: null,
      focusedLaIdx: null,
      bivariateCellHover: null,
      flyRequest: { id: flySeq++, bounds: UK_DEFAULT_BOUNDS, pitch: 0, bearing: 0 },
    }));
    if (!get().ready) void get().loadData();
  },

  setLayerDomain: (layerDomain) =>
    set((state) => ({
      layerDomain,
      flyRequest:
        layerDomain === 'condition' && state.selectedAreaIdx === null && state.focusedLaIdx === null
          ? { id: flySeq++, bounds: ENGLAND_DEFAULT_BOUNDS }
          : state.flyRequest,
    })),

  setActiveCobensKey: (activeCobensKey) => {
    const { decodedAreas, meta, columnCache, quantileCache } = get();
    if (decodedAreas && meta) {
      const colArr =
        columnCache[activeCobensKey] ??
        decodeColumnValues(decodedAreas, meta, VALUE_COLUMNS.indexOf(activeCobensKey));
      const specPp =
        quantileCache[`${activeCobensKey}:per_person`] ??
        makeCobensSpecForKey(decodedAreas, meta, colArr, activeCobensKey, 'per_person');
      const specArea =
        quantileCache[`${activeCobensKey}:per_area`] ??
        makeCobensSpecForKey(decodedAreas, meta, colArr, activeCobensKey, 'per_area');
      set({
        workspaceTab: 'explore',
        layerDomain: 'cobens',
        activeCobensKey,
        columnCache: { ...columnCache, [activeCobensKey]: colArr },
        quantileCache: {
          ...quantileCache,
          [`${activeCobensKey}:per_person`]: specPp,
          [`${activeCobensKey}:per_area`]: specArea,
        },
      });
      return;
    }
    set({ workspaceTab: 'explore', layerDomain: 'cobens', activeCobensKey });
  },

  setCobensUnit: (cobensUnit) =>
    set((state) => {
      if (!state.decodedAreas || !state.meta) return { cobensUnit };
      const nextCombine = defaultCombineResult(
        state.decodedAreas,
        state.meta,
        state.decodedCond!,
        state.condMeta!,
        state.columnCache,
        state.combineLayerA,
        state.combineLayerB,
        state.combineMode,
        cobensUnit
      );
      return { cobensUnit, combineResult: nextCombine };
    }),

  setActiveConditionKey: (activeConditionKey) =>
    set((state) => ({
      workspaceTab: 'explore',
      layerDomain: 'condition',
      activeConditionKey,
      flyRequest:
        state.selectedAreaIdx === null && state.focusedLaIdx === null && state.layerDomain !== 'condition'
          ? { id: flySeq++, bounds: ENGLAND_DEFAULT_BOUNDS }
          : state.flyRequest,
    })),

  setIncomeFilter: (incomeFilter) => set({ incomeFilter }),

  setCombineMode: (combineMode) =>
    set((state) => {
      if (!state.decodedAreas || !state.meta || !state.decodedCond || !state.condMeta) {
        return { combineMode };
      }
      let nextA = state.combineLayerA;
      let nextB = state.combineLayerB;
      if (combineMode === 'total') {
        if (nextA.kind !== 'cobens' || nextA.key === 'sum' || nextA.key === 'excess_heat') {
          nextA = { kind: 'cobens', key: 'excess_cold' };
        }
        if (nextB.kind !== 'cobens' || nextB.key === 'sum' || nextB.key === 'excess_heat' || nextB.key === nextA.key) {
          nextB = { kind: 'cobens', key: nextA.key === 'dampness' ? 'air_quality' : 'dampness' };
        }
      }
      const nextRes = defaultCombineResult(
        state.decodedAreas,
        state.meta,
        state.decodedCond,
        state.condMeta,
        state.columnCache,
        nextA,
        nextB,
        combineMode,
        state.cobensUnit
      );
      const needsEngland =
        combineMode === 'bivariate' && (nextA.kind === 'condition' || nextB.kind === 'condition');
      return {
        combineMode,
        combineLayerA: nextA,
        combineLayerB: nextB,
        bivariateCellFilter: null,
        combineResult: nextRes,
        flyRequest:
          state.selectedAreaIdx === null && state.focusedLaIdx === null
            ? { id: flySeq++, bounds: needsEngland ? ENGLAND_DEFAULT_BOUNDS : UK_DEFAULT_BOUNDS }
            : state.flyRequest,
      };
    }),

  setCombineLayerA: (ref) =>
    set((state) => {
      if (!state.decodedAreas || !state.meta || !state.decodedCond || !state.condMeta) {
        return { combineLayerA: ref };
      }
      const nextRes = defaultCombineResult(
        state.decodedAreas,
        state.meta,
        state.decodedCond,
        state.condMeta,
        state.columnCache,
        ref,
        state.combineLayerB,
        state.combineMode,
        state.cobensUnit
      );
      return { combineLayerA: ref, bivariateCellFilter: null, combineResult: nextRes };
    }),

  setCombineLayerB: (ref) =>
    set((state) => {
      if (!state.decodedAreas || !state.meta || !state.decodedCond || !state.condMeta) {
        return { combineLayerB: ref };
      }
      const nextRes = defaultCombineResult(
        state.decodedAreas,
        state.meta,
        state.decodedCond,
        state.condMeta,
        state.columnCache,
        state.combineLayerA,
        ref,
        state.combineMode,
        state.cobensUnit
      );
      return { combineLayerB: ref, bivariateCellFilter: null, combineResult: nextRes };
    }),

  applyCombinePreset: (presetId) =>
    set((state) => {
      const preset = COMBINE_PRESETS.find((p) => p.id === presetId);
      if (!preset || !state.decodedAreas || !state.meta || !state.decodedCond || !state.condMeta) {
        return {};
      }
      const nextRes = defaultCombineResult(
        state.decodedAreas,
        state.meta,
        state.decodedCond,
        state.condMeta,
        state.columnCache,
        preset.layerA,
        preset.layerB,
        'bivariate',
        state.cobensUnit
      );
      return {
        combineMode: 'bivariate',
        combineLayerA: preset.layerA,
        combineLayerB: preset.layerB,
        bivariateCellFilter: null,
        combineResult: nextRes,
        flyRequest:
          state.selectedAreaIdx === null && state.focusedLaIdx === null
            ? { id: flySeq++, bounds: ENGLAND_DEFAULT_BOUNDS }
            : state.flyRequest,
      };
    }),

  setBivariateCellFilter: (bivariateCellFilter) => set({ bivariateCellFilter }),
  setBivariateCellHover: (bivariateCellHover) => set({ bivariateCellHover }),

  setPriorityIssue: (issueId) =>
    set((state) => {
      if (!state.decodedAreas || !state.meta || !state.decodedCond || !state.condMeta) {
        return { priorityIssue: issueId };
      }
      const spec = state.condMeta.priorityIssues.find((p) => p.id === issueId)!;
      const priorityResult = evaluatePriorityFinder(
        issueId,
        spec.pressureTopThird,
        spec.gainTopThirdGbp,
        state.decodedAreas,
        state.meta,
        state.decodedCond,
        state.columnCache
      );
      return {
        priorityIssue: issueId,
        priorityPressureCutoff: spec.pressureTopThird,
        priorityGainCutoffGbp: spec.gainTopThirdGbp,
        priorityGroupFilter: 'all',
        priorityResult,
      };
    }),

  setPriorityCutoffs: (pressureCutoff, gainCutoffGbp) =>
    set((state) => {
      if (!state.decodedAreas || !state.meta || !state.decodedCond) {
        return { priorityPressureCutoff: pressureCutoff, priorityGainCutoffGbp: gainCutoffGbp };
      }
      const priorityResult = evaluatePriorityFinder(
        state.priorityIssue,
        pressureCutoff,
        gainCutoffGbp,
        state.decodedAreas,
        state.meta,
        state.decodedCond,
        state.columnCache
      );
      return {
        priorityPressureCutoff: pressureCutoff,
        priorityGainCutoffGbp: gainCutoffGbp,
        priorityResult,
      };
    }),

  resetPriorityCutoffs: () =>
    set((state) => {
      if (!state.decodedAreas || !state.meta || !state.decodedCond || !state.condMeta) {
        return {};
      }
      const spec = state.condMeta.priorityIssues.find((p) => p.id === state.priorityIssue)!;
      const priorityResult = evaluatePriorityFinder(
        state.priorityIssue,
        spec.pressureTopThird,
        spec.gainTopThirdGbp,
        state.decodedAreas,
        state.meta,
        state.decodedCond,
        state.columnCache
      );
      return {
        priorityPressureCutoff: spec.pressureTopThird,
        priorityGainCutoffGbp: spec.gainTopThirdGbp,
        priorityGroupFilter: 'all',
        priorityResult,
      };
    }),

  setPriorityGroupFilter: (priorityGroupFilter) => set({ priorityGroupFilter }),

  setCompareTarget: (slot, target) =>
    set((state) => ({
      compareTargetA: slot === 'A' ? target : state.compareTargetA,
      compareTargetB: slot === 'B' ? target : state.compareTargetB,
      compareNextSlot:
        slot === 'A'
          ? state.compareTargetB === null
            ? 'B'
            : 'A'
          : state.compareTargetA === null
            ? 'A'
            : 'B',
    })),

  swapCompareTargets: () =>
    set((state) => ({
      compareTargetA: state.compareTargetB,
      compareTargetB: state.compareTargetA,
    })),

  startCompareFromArea: (areaIdx) =>
    set((state) => {
      const target: CompareTarget = { kind: 'area', idx: areaIdx };
      const existingB =
        state.compareTargetB &&
        !(state.compareTargetB.kind === 'area' && state.compareTargetB.idx === areaIdx)
          ? state.compareTargetB
          : null;
      return {
        workspaceTab: 'compare',
        showStartScreen: false,
        storyActive: false,
        searchPromptMode: false,
        selectedAreaIdx: null,
        compareTargetA: target,
        compareTargetB: existingB,
        compareNextSlot: existingB ? 'A' : 'B',
      };
    }),

  pickAreaForCompare: (areaIdx) =>
    set((state) => {
      const target: CompareTarget = { kind: 'area', idx: areaIdx };
      const slot = state.compareTargetA === null ? 'A' : state.compareTargetB === null ? 'B' : state.compareNextSlot;
      return {
        compareTargetA: slot === 'A' ? target : state.compareTargetA,
        compareTargetB: slot === 'B' ? target : state.compareTargetB,
        compareNextSlot: slot === 'A' ? 'B' : 'A',
      };
    }),

  focusCompareTarget: (target) => {
    const state = get();
    if (target.kind === 'area') {
      if (!state.areaLonLat) return;
      const lon = state.areaLonLat[target.idx * 2];
      const lat = state.areaLonLat[target.idx * 2 + 1];
      set({
        focusedLaIdx: state.decodedAreas?.laIdx[target.idx] ?? null,
        flyRequest: { id: flySeq++, center: [lon, lat], zoom: 11.4, pitch: 0, bearing: 0 },
      });
      return;
    }
    const { decodedAreas, areaLonLat, meta } = state;
    if (!decodedAreas || !areaLonLat || !meta) return;
    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;
    let hits = 0;
    for (let i = 0; i < meta.count; i++) {
      if (decodedAreas.laIdx[i] !== target.laIdx) continue;
      const lon = areaLonLat[i * 2];
      const lat = areaLonLat[i * 2 + 1];
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      hits++;
    }
    if (hits === 0) return;
    const pad = Math.max(0.015, Math.min(0.08, (maxLon - minLon) * 0.15));
    set({
      focusedLaIdx: target.laIdx,
      flyRequest: {
        id: flySeq++,
        bounds: [minLon - pad, minLat - pad, maxLon + pad, maxLat + pad],
        pitch: 0,
        bearing: 0,
      },
    });
  },

  selectArea: (idx, fly = false) => {
    const state = get();
    if (idx === null || !state.areaLonLat || !state.meta) {
      set({
        selectedAreaIdx: null,
        focusedLaIdx: null,
        searchResetNonce: state.searchResetNonce + 1,
      });
      return;
    }
    const lon = state.areaLonLat[idx * 2];
    const lat = state.areaLonLat[idx * 2 + 1];
    set({
      selectedAreaIdx: idx,
      showStartScreen: false,
      storyActive: false,
      searchPromptMode: false,
      bivariateCellHover: null,
      focusedLaIdx: state.decodedAreas?.laIdx[idx] ?? null,
      flyRequest: fly ? { id: flySeq++, center: [lon, lat], zoom: 11.4, pitch: 0, bearing: 0 } : state.flyRequest,
    });
  },

  selectLocalAuthority: (laIdx) => {
    const { decodedAreas, areaLonLat, meta } = get();
    if (!decodedAreas || !areaLonLat || !meta) return;
    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;
    let hits = 0;
    for (let i = 0; i < meta.count; i++) {
      if (decodedAreas.laIdx[i] !== laIdx) continue;
      const lon = areaLonLat[i * 2];
      const lat = areaLonLat[i * 2 + 1];
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      hits++;
    }
    if (hits === 0) return;
    const pad = Math.max(0.015, Math.min(0.08, (maxLon - minLon) * 0.15));
    set({
      focusedLaIdx: laIdx,
      selectedAreaIdx: null,
      showStartScreen: false,
      storyActive: false,
      searchPromptMode: false,
      flyRequest: {
        id: flySeq++,
        bounds: [minLon - pad, minLat - pad, maxLon + pad, maxLat + pad],
        pitch: 0,
        bearing: 0,
      },
    });
  },

  setHoveredArea: (hoveredAreaIdx) => set({ hoveredAreaIdx }),
  setMobileSheetExpanded: (mobileSheetExpanded) => set({ mobileSheetExpanded }),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
  flyTo: (req) => set({ focusedLaIdx: null, flyRequest: { id: flySeq++, ...req } }),
  resetView: () =>
    set((state) => {
      const englandFramed =
        state.workspaceTab === 'priority' ||
        (state.workspaceTab === 'explore' && state.layerDomain === 'condition') ||
        (state.workspaceTab === 'combine' &&
          state.combineMode === 'bivariate' &&
          (state.combineLayerA.kind === 'condition' || state.combineLayerB.kind === 'condition'));
      return {
        selectedAreaIdx: null,
        focusedLaIdx: null,
        storyActive: false,
        searchPromptMode: false,
        searchResetNonce: state.searchResetNonce + 1,
        incomeFilter: 'all',
        bivariateCellFilter: null,
        bivariateCellHover: null,
        priorityGroupFilter: 'all',
        flyRequest: {
          id: flySeq++,
          bounds: englandFramed ? ENGLAND_DEFAULT_BOUNDS : UK_DEFAULT_BOUNDS,
          pitch: 0,
          bearing: 0,
        },
      };
    }),

  getCobensValues: (key) => {
    const { decodedAreas, meta, columnCache } = get();
    if (!decodedAreas || !meta) return null;
    return columnCache[key] ?? decodeColumnValues(decodedAreas, meta, VALUE_COLUMNS.indexOf(key));
  },

  getAreaCobensDisplayValue: (areaIdx, key) => {
    const { decodedAreas, cobensUnit } = get();
    const rawArr = get().getCobensValues(key);
    if (!rawArr || !decodedAreas || areaIdx < 0 || areaIdx >= decodedAreas.count) {
      return Number.NaN;
    }
    if (decodedAreas.hasData[areaIdx] !== 1) return Number.NaN;
    const millions = rawArr[areaIdx];
    if (cobensUnit === 'per_area') return millions;
    const pop = decodedAreas.population[areaIdx];
    if (pop === 0) return 0;
    return (millions * 1_000_000) / pop;
  },

  passesIncomeFilter: (areaIdx) => {
    const { incomeFilter, decodedCond } = get();
    if (incomeFilter === 'all') return true;
    if (!decodedCond || areaIdx < 0 || areaIdx >= decodedCond.englandCount) {
      return false;
    }
    const decile = decodedCond.incomeDecile[areaIdx];
    if (incomeFilter === 'lowest_20') return decile <= 2;
    if (incomeFilter === 'lowest_40') return decile <= 4;
    return decile >= 5;
  },

  getActiveAreaColorAndOpacity: (areaIdx) => {
    const state = get();
    const {
      workspaceTab,
      storyActive,
      storyStep,
      overlapCounts,
      meta,
      condMeta,
      decodedAreas,
      decodedCond,
      layerDomain,
      activeCobensKey,
      cobensUnit,
      activeConditionKey,
    } = state;
    if (!meta || !decodedAreas) return { color: '#E2E8E7', opacity: 0.9, extrudeHeight: 0 };

    // STORY CHAPTER 3: Overlap pressures (0/1, 2, 3 high)
    if (storyActive && storyStep === 2) {
      if (!overlapCounts || areaIdx >= ENGLAND_AREA_COUNT) {
        return { color: CONDITION_THIRD_COLORS.noData, opacity: 0.85, extrudeHeight: 0 };
      }
      const hits = overlapCounts[areaIdx];
      if (hits === 3) return { color: '#8F2D14', opacity: 0.94, extrudeHeight: 0 };
      if (hits === 2) return { color: '#DF8E44', opacity: 0.92, extrudeHeight: 0 };
      return { color: '#E3E9E6', opacity: 0.65, extrudeHeight: 0 };
    }

    // TAB 2: COMBINE
    if (workspaceTab === 'combine' && state.combineResult) {
      if (state.combineResult.mode === 'total') {
        if (decodedAreas.hasData[areaIdx] !== 1) {
          return { color: CONDITION_THIRD_COLORS.noData, opacity: 0.85, extrudeHeight: 0 };
        }
        const val = state.combineResult.values[areaIdx];
        return {
          color: classifyQuantileColor(val, state.combineResult.spec),
          opacity: 0.92,
          extrudeHeight: 0,
        };
      }
      const cell = state.combineResult.areaCells[areaIdx];
      if (cell === 255) {
        return { color: CONDITION_THIRD_COLORS.noData, opacity: 0.85, extrudeHeight: 0 };
      }
      const focusCell = state.bivariateCellHover ?? state.bivariateCellFilter;
      const dimmed = focusCell !== null && focusCell !== cell;
      return {
        color: BIVARIATE_COLORS[cell],
        opacity: dimmed ? 0.14 : 0.92,
        extrudeHeight: 0,
      };
    }

    // TAB 3: PRIORITY FINDER (England only) & STORY CHAPTER 4 Extrusion
    if (workspaceTab === 'priority' && state.priorityResult) {
      const code = state.priorityResult.areaGroups[areaIdx];
      if (code === 255) {
        return { color: CONDITION_THIRD_COLORS.noData, opacity: 0.85, extrudeHeight: 0 };
      }
      const grp = state.priorityResult.groups[code];
      const dimmed =
        state.priorityGroupFilter !== 'all' && state.priorityGroupFilter !== grp.id;
      const raiseActFirst =
        storyActive && storyStep === 3 && state.selectedAreaIdx === null && code === 0;
      return {
        color: grp.color,
        opacity: dimmed ? 0.14 : 0.92,
        extrudeHeight: raiseActFirst ? 9000 : 0,
      };
    }

    // TAB 1: EXPLORE
    const passes = state.passesIncomeFilter(areaIdx);
    const activeOpacity = passes ? 0.92 : 0.16;

    if (layerDomain === 'condition') {
      if (!condMeta || !decodedCond || areaIdx >= ENGLAND_AREA_COUNT) {
        return {
          color: CONDITION_THIRD_COLORS.noData,
          opacity: state.incomeFilter === 'all' ? 0.85 : 0.25,
          extrudeHeight: 0,
        };
      }
      const val = getConditionValueAt(decodedCond, areaIdx, activeConditionKey);
      const col = condMeta.columns.find((c) => c.key === activeConditionKey);
      if (!col || !Number.isFinite(val)) {
        return { color: CONDITION_THIRD_COLORS.noData, opacity: activeOpacity, extrudeHeight: 0 };
      }
      if (val >= col.topThirdCutoff)
        return { color: CONDITION_THIRD_COLORS.highest, opacity: activeOpacity, extrudeHeight: 0 };
      if (val >= col.p33)
        return { color: CONDITION_THIRD_COLORS.middle, opacity: activeOpacity, extrudeHeight: 0 };
      return { color: CONDITION_THIRD_COLORS.lowest, opacity: activeOpacity, extrudeHeight: 0 };
    }

    if (decodedAreas.hasData[areaIdx] !== 1) {
      return { color: CONDITION_THIRD_COLORS.noData, opacity: activeOpacity, extrudeHeight: 0 };
    }
    const spec = state.quantileCache[`${activeCobensKey}:${cobensUnit}`] ?? null;
    const val = state.getAreaCobensDisplayValue(areaIdx, activeCobensKey);
    return {
      color: classifyQuantileColor(val, spec),
      opacity: activeOpacity,
      extrudeHeight: 0,
    };
  },

  searchPlaces: (rawQuery, limit = 10) => {
    const q = rawQuery.trim().toLowerCase();
    const { meta, names, decodedAreas } = get();
    if (!q || !meta || !names || !decodedAreas) return [];

    const out: SearchHit[] = [];
    for (let i = 0; i < meta.localAuthorities.length; i++) {
      const la = meta.localAuthorities[i];
      if (la.name.toLowerCase().includes(q) || la.code.toLowerCase().includes(q)) {
        out.push({
          kind: 'la',
          idx: i,
          label: la.name,
          sublabel: `Council area · ${la.totalAreas.toLocaleString()} small areas`,
          code: la.code,
        });
        if (out.length >= 4) break;
      }
    }

    const exactCodeHits: SearchHit[] = [];
    const nameHits: SearchHit[] = [];
    for (let i = 0; i < meta.count; i++) {
      const code = meta.codes[i];
      const name = names[i] ?? '';
      const laName = meta.localAuthorities[decodedAreas.laIdx[i]]?.name ?? '';
      if (code.toLowerCase() === q) {
        exactCodeHits.push({
          kind: 'area',
          idx: i,
          label: name,
          sublabel: `${laName} · ${code}`,
          code,
        });
      } else if (code.toLowerCase().startsWith(q) || name.toLowerCase().includes(q)) {
        nameHits.push({
          kind: 'area',
          idx: i,
          label: name,
          sublabel: `${laName} · ${code}`,
          code,
        });
        if (exactCodeHits.length + nameHits.length >= limit * 2) break;
      }
    }

    return [...exactCodeHits, ...out, ...nameHits].slice(0, limit);
  },
}));
