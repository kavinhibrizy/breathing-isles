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
  type ConditionColumnKey,
  type ConditionsMeta,
  type DecodedConditions,
} from './conditionsCodec';

export type LayerDomain = 'cobens' | 'condition';
export type CobensUnit = 'per_person' | 'per_area';
export type ExploreConditionKey = Exclude<ConditionColumnKey, 'income_score'>;
export type IncomeFilter = 'all' | 'lowest_20' | 'lowest_40' | 'other_60';

export const COBENS_GROUPS: Array<{
  group: 'Summary' | 'Health' | 'Home' | 'Travel' | 'Environment';
  keys: ValueColumnKey[];
  noConditionNote?: string;
}> = [
  { group: 'Summary', keys: ['sum'] },
  {
    group: 'Health',
    keys: ['physical_activity', 'diet_change'],
    noConditionNote: 'Gains only — no baseline condition data',
  },
  { group: 'Home', keys: ['excess_cold', 'dampness', 'excess_heat'] },
  {
    group: 'Travel',
    keys: ['hassle_costs', 'congestion', 'road_safety', 'road_repairs'],
    noConditionNote: 'Gains or costs only — no baseline condition data',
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

const BENEFIT_LOW = [230, 242, 241] as const; // #E6F2F1
const BENEFIT_MID = [104, 180, 174] as const; // #68B4AE
const BENEFIT_HIGH = [11, 110, 105] as const; // #0B6E69

const COST_LOW = [250, 240, 230] as const; // #FAF0E6
const COST_MID = [222, 143, 78] as const; // #DE8F4E
const COST_HIGH = [166, 75, 23] as const; // #A64B17

const COND_LOW = [242, 244, 238] as const; // #F2F4EE
const COND_MID = [223, 186, 116] as const; // #DFBA74
const COND_HIGH = [194, 90, 40] as const; // #C25A28
const COND_TOP = [139, 47, 22] as const; // #8B2F16

function toHex(rgb: readonly [number, number, number]): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(rgb[0])}${h(rgb[1])}${h(rgb[2])}`;
}

function lerp3(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number
): string {
  const c = Math.max(0, Math.min(1, t));
  return toHex([
    a[0] + (b[0] - a[0]) * c,
    a[1] + (b[1] - a[1]) * c,
    a[2] + (b[2] - a[2]) * c,
  ]);
}

function rampTwoStop(
  c0: readonly [number, number, number],
  c1: readonly [number, number, number],
  c2: readonly [number, number, number],
  t: number
): string {
  const u = Math.max(0, Math.min(1, t));
  if (u <= 0.5) return lerp3(c0, c1, u * 2);
  return lerp3(c1, c2, (u - 0.5) * 2);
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
  bounds?: [number, number, number, number]; // [minLon, minLat, maxLon, maxLat]
}

interface AtlasV2State {
  ready: boolean;
  loading: boolean;
  error: string | null;
  meta: AreasMeta | null;
  condMeta: ConditionsMeta | null;
  names: string[] | null;
  decodedAreas: DecodedAreas | null;
  decodedCond: DecodedConditions | null;
  coastlineTopo: unknown;
  areaLonLat: Float32Array | null;
  columnCache: Partial<Record<ValueColumnKey, Float64Array>>;
  codeToIndex: Map<string, number>;

  layerDomain: LayerDomain;
  activeCobensKey: ValueColumnKey;
  cobensUnit: CobensUnit;
  activeConditionKey: ExploreConditionKey;
  incomeFilter: IncomeFilter;

  selectedAreaIdx: number | null;
  focusedLaIdx: number | null;
  hoveredAreaIdx: number | null;
  mobileSheetExpanded: boolean;
  aboutOpen: boolean;
  flyRequest: FlyRequest | null;

  loadData: () => Promise<void>;
  setLayerDomain: (domain: LayerDomain) => void;
  setActiveCobensKey: (key: ValueColumnKey) => void;
  setCobensUnit: (unit: CobensUnit) => void;
  setActiveConditionKey: (key: ExploreConditionKey) => void;
  setIncomeFilter: (filter: IncomeFilter) => void;
  selectArea: (idx: number | null, fly?: boolean) => void;
  selectLocalAuthority: (laIdx: number) => void;
  setHoveredArea: (idx: number | null) => void;
  setMobileSheetExpanded: (expanded: boolean) => void;
  setAboutOpen: (open: boolean) => void;
  flyTo: (req: Omit<FlyRequest, 'id'>) => void;
  resetView: () => void;

  getCobensValues: (key: ValueColumnKey) => Float64Array | null;
  getAreaCobensDisplayValue: (areaIdx: number, key: ValueColumnKey) => number;
  getActiveAreaColorAndOpacity: (areaIdx: number) => { color: string; opacity: number };
  passesIncomeFilter: (areaIdx: number) => boolean;
  searchPlaces: (query: string, limit?: number) => SearchHit[];
}

let flySeq = 1;

export const UK_DEFAULT_BOUNDS: [number, number, number, number] = [-8.65, 49.86, 1.77, 60.86];
export const ENGLAND_DEFAULT_BOUNDS: [number, number, number, number] = [-6.45, 49.88, 1.77, 55.82];

export const useAtlasV2Store = create<AtlasV2State>((set, get) => ({
  ready: false,
  loading: false,
  error: null,
  meta: null,
  condMeta: null,
  names: null,
  decodedAreas: null,
  decodedCond: null,
  coastlineTopo: null,
  areaLonLat: null,
  columnCache: {},
  codeToIndex: new Map(),

  layerDomain: 'cobens',
  activeCobensKey: 'sum',
  cobensUnit: 'per_person',
  activeConditionKey: 'pm25',
  incomeFilter: 'all',

  selectedAreaIdx: null,
  focusedLaIdx: null,
  hoveredAreaIdx: null,
  mobileSheetExpanded: false,
  aboutOpen: false,
  flyRequest: null,

  loadData: async () => {
    const state = get();
    if (state.ready || state.loading) return;
    set({ loading: true, error: null });
    try {
      const [metaRes, binRes, condMetaRes, condBinRes, coastRes, namesRes] = await Promise.all([
        fetch('/data/meta.json'),
        fetch('/data/areas.bin'),
        fetch('/data/conditions-en.json'),
        fetch('/data/conditions-en.bin'),
        fetch('/data/coastline.topojson'),
        fetch('/data/names.json'),
      ]);
      if (
        !metaRes.ok ||
        !binRes.ok ||
        !condMetaRes.ok ||
        !condBinRes.ok ||
        !coastRes.ok ||
        !namesRes.ok
      ) {
        throw new Error('Failed to load one or more atlas data files.');
      }

      const [meta, binAb, condMeta, condAb, coastlineTopo, names] = (await Promise.all([
        metaRes.json(),
        binRes.arrayBuffer(),
        condMetaRes.json(),
        condBinRes.arrayBuffer(),
        coastRes.json(),
        namesRes.json(),
      ])) as [AreasMeta, ArrayBuffer, ConditionsMeta, ArrayBuffer, unknown, string[]];

      const decodedAreas = decodeAreasBinary(binAb, meta);
      const decodedCond = decodeConditionsBinary(condAb, condMeta);

      // Invert normalized UK transverse Mercator centroids -> WGS84 lon/lat once (< 15 ms)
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

      const sumCol = decodeColumnValues(decodedAreas, meta, VALUE_COLUMNS.indexOf('sum'));

      set({
        ready: true,
        loading: false,
        meta,
        condMeta,
        names,
        decodedAreas,
        decodedCond,
        coastlineTopo,
        areaLonLat,
        codeToIndex,
        columnCache: { sum: sumCol },
      });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Unable to load atlas data',
      });
    }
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
    get().getCobensValues(activeCobensKey);
    set({ layerDomain: 'cobens', activeCobensKey });
  },

  setCobensUnit: (cobensUnit) => set({ cobensUnit }),

  setActiveConditionKey: (activeConditionKey) =>
    set((state) => ({
      layerDomain: 'condition',
      activeConditionKey,
      flyRequest:
        state.selectedAreaIdx === null && state.focusedLaIdx === null && state.layerDomain !== 'condition'
          ? { id: flySeq++, bounds: ENGLAND_DEFAULT_BOUNDS }
          : state.flyRequest,
    })),

  setIncomeFilter: (incomeFilter) => set({ incomeFilter }),

  selectArea: (idx, fly = false) => {
    const state = get();
    if (idx === null || !state.areaLonLat || !state.meta) {
      set({ selectedAreaIdx: null, focusedLaIdx: null });
      return;
    }
    const lon = state.areaLonLat[idx * 2];
    const lat = state.areaLonLat[idx * 2 + 1];
    set({
      selectedAreaIdx: idx,
      focusedLaIdx: state.decodedAreas?.laIdx[idx] ?? null,
      flyRequest: fly
        ? { id: flySeq++, center: [lon, lat], zoom: 11.4 }
        : state.flyRequest,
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
      flyRequest: {
        id: flySeq++,
        bounds: [minLon - pad, minLat - pad, maxLon + pad, maxLat + pad],
      },
    });
  },

  setHoveredArea: (hoveredAreaIdx) => set({ hoveredAreaIdx }),
  setMobileSheetExpanded: (mobileSheetExpanded) => set({ mobileSheetExpanded }),
  setAboutOpen: (aboutOpen) => set({ aboutOpen }),
  flyTo: (req) => set({ focusedLaIdx: null, flyRequest: { id: flySeq++, ...req } }),
  resetView: () =>
    set((state) => ({
      selectedAreaIdx: null,
      focusedLaIdx: null,
      incomeFilter: 'all',
      flyRequest: {
        id: flySeq++,
        bounds: state.layerDomain === 'condition' ? ENGLAND_DEFAULT_BOUNDS : UK_DEFAULT_BOUNDS,
      },
    })),

  getCobensValues: (key) => {
    const { decodedAreas, meta, columnCache } = get();
    if (!decodedAreas || !meta) return null;
    if (columnCache[key]) return columnCache[key]!;
    const idx = VALUE_COLUMNS.indexOf(key);
    const decoded = decodeColumnValues(decodedAreas, meta, idx);
    set((s) => ({ columnCache: { ...s.columnCache, [key]: decoded } }));
    return decoded;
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
    const { meta, condMeta, decodedAreas, decodedCond, layerDomain, activeCobensKey, cobensUnit, activeConditionKey } =
      state;
    if (!meta || !decodedAreas) return { color: '#E2E8E7', opacity: 0.9 };

    const passes = state.passesIncomeFilter(areaIdx);
    const activeOpacity = passes ? 0.92 : 0.16;

    if (layerDomain === 'condition') {
      if (!condMeta || !decodedCond || areaIdx >= ENGLAND_AREA_COUNT) {
        // Non-England areas keep calm grey; condition data not yet added
        return { color: '#E2E8E7', opacity: state.incomeFilter === 'all' ? 0.85 : 0.25 };
      }
      const val = getConditionValueAt(decodedCond, areaIdx, activeConditionKey);
      const col = condMeta.columns.find((c) => c.key === activeConditionKey);
      if (!col || !Number.isFinite(val)) return { color: '#E2E8E7', opacity: activeOpacity };

      if (val >= col.topThirdCutoff) {
        const span = Math.max(col.p98 - col.topThirdCutoff, 1e-6);
        const u = Math.min(1, (val - col.topThirdCutoff) / span);
        return { color: lerp3(COND_HIGH, COND_TOP, u), opacity: activeOpacity };
      }
      if (val >= col.median) {
        const span = Math.max(col.topThirdCutoff - col.median, 1e-6);
        const u = (val - col.median) / span;
        return { color: lerp3(COND_MID, COND_HIGH, u * 0.85), opacity: activeOpacity };
      }
      const span = Math.max(col.median - col.min, 1e-6);
      const u = (val - col.min) / span;
      return { color: lerp3(COND_LOW, COND_MID, u * 0.7), opacity: activeOpacity };
    }

    // CO-BENS layer
    if (decodedAreas.hasData[areaIdx] !== 1) {
      return { color: '#D5DCDB', opacity: activeOpacity };
    }
    const val = state.getAreaCobensDisplayValue(areaIdx, activeCobensKey);
    const colMeta = meta.columns.find((c) => c.key === activeCobensKey);
    if (!colMeta || !Number.isFinite(val)) {
      return { color: '#D5DCDB', opacity: activeOpacity };
    }
    if (Math.abs(val) < 1e-7) {
      return { color: '#ECEFEE', opacity: activeOpacity };
    }
    const clip = cobensUnit === 'per_person' ? colMeta.displayClipPerPersonGbp : colMeta.displayClipPerArea;
    const norm = Math.sqrt(Math.min(1, Math.abs(val) / Math.max(clip, 1e-6)));
    if (val > 0) {
      return { color: rampTwoStop(BENEFIT_LOW, BENEFIT_MID, BENEFIT_HIGH, norm), opacity: activeOpacity };
    }
    return { color: rampTwoStop(COST_LOW, COST_MID, COST_HIGH, norm), opacity: activeOpacity };
  },

  searchPlaces: (rawQuery, limit = 10) => {
    const q = rawQuery.trim().toLowerCase();
    const { meta, names, decodedAreas } = get();
    if (!q || !meta || !names || !decodedAreas) return [];

    const out: SearchHit[] = [];
    // 1. Matching local authorities first (for council queries)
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

    // 2. Exact code or prefix / area name matches across all 46,428 areas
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
      } else if (
        code.toLowerCase().startsWith(q) ||
        name.toLowerCase().includes(q)
      ) {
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
