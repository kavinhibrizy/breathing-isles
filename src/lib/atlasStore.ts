import { create } from 'zustand';
import KDBush from 'kdbush';
import { feature } from 'topojson-client';
import type * as TopoJSON from 'topojson-specification';
import type * as GeoJSON from 'geojson';
import {
  VALUE_COLUMNS,
  createUKTransverseMercator,
  decodeAreasBinary,
  decodeColumnValues,
  projectLonLatToNormalized,
  type AreasMeta,
  type DecodedAreas,
  type ValueColumnKey,
} from './areasCodec';

export type ViewMode = 'perPerson' | 'perArea';

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface CoastalContourLevel {
  offset: number;
  positions: Float32Array;
}

export interface CoastalContoursData {
  levels: CoastalContourLevel[];
}

export type RampMode = 'sqrt' | 'linear';

export interface CityCallouts {
  cityName: string;
  bestIdx: number;
  worstIdx: number;
}

export interface CityCalloutScreens {
  best: ScreenPoint | null;
  worst: ScreenPoint | null;
}

export interface RegionCircle {
  xNorm: number;
  zNorm: number;
  radiusNorm: number;
}

export interface RegionSummary {
  circle: RegionCircle;
  areaCount: number;
  modelledCount: number;
  population: number;
  activeTotal: number;
  activeMedian: number;
  topCategories: Array<{ key: ValueColumnKey; label: string; meanVal: number }>;
}

export interface CoastlineSegmentData {
  positions: Float32Array;
}

export const DESKTOP_DEFAULT_CAMERA: CameraPose = {
  position: [-0.04, 2.74, 1.48],
  target: [-0.04, 0, 0.08],
};

export const MOBILE_DEFAULT_CAMERA: CameraPose = {
  position: [-0.04, 3.24, 1.64],
  target: [-0.04, 0, 0.08],
};

const COUNTRY_CAMERA_POSES: Record<number, CameraPose> = {
  0: { position: [0.06, 1.48, 0.92], target: [0.06, 0, 0.28] }, // England
  1: { position: [-0.24, 0.88, 0.56], target: [-0.24, 0, 0.22] }, // Wales
  2: { position: [-0.12, 1.25, -0.05], target: [-0.12, 0, -0.52] }, // Scotland
  3: { position: [-0.46, 0.72, 0.16], target: [-0.46, 0, -0.14] }, // Northern Ireland
};

export function countCostAreas(
  values: Float64Array | null,
  decoded: DecodedAreas | null,
  activeCountry: number | null
): number {
  if (!values || !decoded) return 0;
  let count = 0;
  for (let i = 0; i < decoded.count; i++) {
    if (decoded.hasData[i] !== 1) continue;
    if (activeCountry !== null && decoded.country[i] !== activeCountry) continue;
    if (values[i] < 0) count++;
  }
  return count;
}

export function countModelledAreasInView(
  decoded: DecodedAreas | null,
  activeCountry: number | null
): number {
  if (!decoded) return 0;
  let count = 0;
  for (let i = 0; i < decoded.count; i++) {
    if (decoded.hasData[i] !== 1) continue;
    if (activeCountry !== null && decoded.country[i] !== activeCountry) continue;
    count++;
  }
  return count;
}

export function isCostToggleEligible(
  values: Float64Array | null,
  decoded: DecodedAreas | null,
  activeCountry: number | null
): boolean {
  const costCount = countCostAreas(values, decoded, activeCountry);
  const modelled = countModelledAreasInView(decoded, activeCountry);
  return costCount > 0 && costCount <= modelled * 0.5;
}

interface AtlasState {
  ready: boolean;
  error: string | null;
  meta: AreasMeta | null;
  decoded: DecodedAreas | null;
  names: string[] | null;
  namesLoaded: boolean;
  spatialIndex: KDBush | null;
  coastline: CoastlineSegmentData | null;
  coastalContours: CoastalContoursData | null;

  selectedCategory: ValueColumnKey;
  viewMode: ViewMode;
  activeCountry: number | null;
  costOnly: boolean;
  rampMode: RampMode;

  reducedMotion: boolean;
  introDone: boolean;
  rippleId: number;
  rippleOrigin: [number, number];

  activeCity: string | null;
  cityCallouts: CityCallouts | null;
  cityCalloutScreens: CityCalloutScreens;

  hoveredIndex: number | null;
  selectedIndex: number | null;
  compareArmed: boolean;
  compareIndex: number | null;
  hasInteracted: boolean;
  aboutOpen: boolean;
  tableOpen: boolean;

  rangeNorm: [number, number] | null; // normalised value range in [-1, 1] brushed on legend
  regionSelectMode: boolean;
  regionSummary: RegionSummary | null;

  pointerScreen: ScreenPoint | null;
  hoveredScreen: ScreenPoint | null;
  selectedScreen: ScreenPoint | null;
  compareScreen: ScreenPoint | null;

  activeColumnValues: Float64Array | null;
  nationRanks: Int32Array | null;

  cameraFlight: {
    id: number;
    position: [number, number, number];
    target: [number, number, number];
    instant?: boolean;
  } | null;

  loadData: () => Promise<void>;
  setReducedMotion: (reduced: boolean) => void;
  skipIntro: () => void;
  setCategory: (key: ValueColumnKey) => void;
  setViewMode: (mode: ViewMode) => void;
  setActiveCountry: (countryIdx: number | null, isMobile?: boolean) => void;
  toggleCostOnly: () => void;
  setRangeNorm: (range: [number, number] | null) => void;
  setRegionSelectMode: (enabled: boolean) => void;
  selectRegionCircle: (circle: RegionCircle) => void;
  clearRegionSummary: () => void;
  setHoveredIndex: (
    idx: number | null,
    pointerScreen: ScreenPoint | null,
    hoveredScreen?: ScreenPoint | null
  ) => void;
  selectArea: (idx: number | null) => void;
  armCompare: () => void;
  clearCompare: () => void;
  swapCompare: () => void;
  setSelectedScreen: (screen: ScreenPoint | null) => void;
  setCompareScreen: (screen: ScreenPoint | null) => void;
  setCityCalloutScreens: (screens: CityCalloutScreens) => void;
  flyTo: (position: [number, number, number], target: [number, number, number], instant?: boolean) => void;
  flyToArea: (idx: number) => void;
  flyToLocalAuthority: (laIdx: number) => void;
  flyToCity: (cityName: string) => void;
  resetView: (isMobile?: boolean) => void;
  setAboutOpen: (open: boolean) => void;
  setTableOpen: (open: boolean) => void;
}

let loadStarted = false;
let flightCounter = 1;
let rippleCounter = 0;

// Cached per-nation area index lists built once on load to accelerate category switching
let nationIndexCache: Int32Array[] | null = null;

function buildCoastlineSegments(
  topo: TopoJSON.Topology,
  meta: AreasMeta
): CoastlineSegmentData {
  const geo = feature(topo, topo.objects.countries) as GeoJSON.FeatureCollection<
    GeoJSON.Polygon | GeoJSON.MultiPolygon
  >;
  const projection = createUKTransverseMercator();
  const segments: number[] = [];

  const pushRing = (ring: number[][]) => {
    for (let i = 0; i < ring.length - 1; i++) {
      const [x1, z1] = projectLonLatToNormalized(ring[i][0], ring[i][1], projection, meta.projection);
      const [x2, z2] = projectLonLatToNormalized(
        ring[i + 1][0],
        ring[i + 1][1],
        projection,
        meta.projection
      );
      segments.push(x1, -0.0015, z1, x2, -0.0015, z2);
    }
  };

  for (const f of geo.features) {
    if (!f.geometry) continue;
    if (f.geometry.type === 'Polygon') {
      for (const ring of f.geometry.coordinates) pushRing(ring);
    } else {
      for (const poly of f.geometry.coordinates) {
        for (const ring of poly) pushRing(ring);
      }
    }
  }

  return { positions: new Float32Array(segments) };
}

function ensureNationCache(decoded: DecodedAreas): Int32Array[] {
  if (nationIndexCache) return nationIndexCache;
  const buckets: number[][] = [[], [], [], []];
  for (let i = 0; i < decoded.count; i++) {
    if (decoded.hasData[i] === 1) {
      buckets[decoded.country[i]].push(i);
    }
  }
  nationIndexCache = buckets.map((b) => Int32Array.from(b));
  return nationIndexCache;
}

function computeValuesAndRanks(
  decoded: DecodedAreas,
  meta: AreasMeta,
  category: ValueColumnKey,
  viewMode: ViewMode
): { values: Float64Array; ranks: Int32Array } {
  const colIdx = VALUE_COLUMNS.indexOf(category);
  const rawValues = decodeColumnValues(decoded, meta, colIdx);
  const n = decoded.count;
  const displayValues = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    if (decoded.hasData[i] === 0) {
      displayValues[i] = Number.NaN;
      continue;
    }
    const raw = rawValues[i];
    if (viewMode === 'perPerson') {
      const pop = decoded.population[i];
      displayValues[i] = pop > 0 ? (raw * 1_000_000) / pop : 0;
    } else {
      displayValues[i] = raw;
    }
  }

  const ranks = new Int32Array(n);
  ranks.fill(-1);
  const buckets = ensureNationCache(decoded);

  for (let c = 0; c < 4; c++) {
    const indices = Int32Array.from(buckets[c]);
    indices.sort((a, b) => displayValues[b] - displayValues[a]);
    for (let r = 0; r < indices.length; r++) {
      ranks[indices[r]] = r + 1;
    }
  }

  return { values: displayValues, ranks };
}

function matchesCityLocalAuthority(
  cityName: string,
  laCode: string,
  laName: string
): boolean {
  if (cityName === 'London') return laCode.startsWith('E09');
  if (cityName === 'Glasgow') return laName === 'Glasgow City';
  return laName === cityName;
}

function computeCityCallouts(
  cityName: string | null,
  meta: AreasMeta | null,
  decoded: DecodedAreas | null,
  values: Float64Array | null,
  viewMode: ViewMode
): CityCallouts | null {
  if (!cityName || !meta || !decoded || !values) return null;

  let bestIdx = -1;
  let bestVal = -Infinity;
  let worstIdx = -1;
  let worstVal = Infinity;

  for (let idx = 0; idx < decoded.count; idx++) {
    if (decoded.hasData[idx] !== 1) continue;
    if (viewMode === 'perPerson' && decoded.population[idx] === 0) continue;
    const li = decoded.laIdx[idx];
    if (li >= meta.localAuthorities.length) continue;
    const la = meta.localAuthorities[li];
    if (!matchesCityLocalAuthority(cityName, la.code, la.name)) continue;

    const v = values[idx];
    if (v > bestVal) {
      bestVal = v;
      bestIdx = idx;
    }
    if (v < worstVal) {
      worstVal = v;
      worstIdx = idx;
    }
  }

  if (bestIdx === -1 || worstIdx === -1) return null;
  return { cityName, bestIdx, worstIdx };
}

function syncUrlFromState(state: AtlasState) {
  if (!state.ready || !state.meta || typeof window === 'undefined') return;
  const currentParams = new URLSearchParams(window.location.search);
  const nextParams = new URLSearchParams();

  // Preserve inspection flags if set
  const rampParam = currentParams.get('ramp');
  const greyParam = currentParams.get('greyscale');
  if (rampParam === 'linear') nextParams.set('ramp', 'linear');
  if (greyParam === '1') nextParams.set('greyscale', '1');

  if (state.selectedCategory !== 'sum') nextParams.set('cat', state.selectedCategory);
  if (state.viewMode !== 'perPerson') nextParams.set('mode', state.viewMode);
  if (state.activeCountry !== null) {
    nextParams.set('country', state.meta.countries[state.activeCountry].prefix);
  }
  if (state.costOnly) nextParams.set('costOnly', '1');
  if (state.selectedIndex !== null) {
    nextParams.set('area', state.meta.codes[state.selectedIndex]);
  }
  if (state.compareIndex !== null) {
    nextParams.set('compare', state.meta.codes[state.compareIndex]);
  }
  if (state.activeCity) nextParams.set('city', state.activeCity);

  const qs = nextParams.toString();
  const targetUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  if (`${window.location.pathname}${window.location.search}` !== targetUrl) {
    window.history.replaceState(null, '', targetUrl);
  }
}

export function getActiveClip(meta: AreasMeta, category: ValueColumnKey, viewMode: ViewMode): number {
  const col = meta.columns[VALUE_COLUMNS.indexOf(category)];
  return viewMode === 'perPerson' ? col.displayClipPerPersonGbp : col.displayClipPerArea;
}

export function formatAreaValue(
  value: number | null | undefined,
  viewMode: ViewMode,
  hasData = true
): string {
  if (!hasData || value === null || value === undefined || Number.isNaN(value)) {
    return 'No data';
  }
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (viewMode === 'perPerson') {
    const decimals = abs > 0 && abs < 10 ? 2 : 0;
    const formatted = abs.toLocaleString('en-GB', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    return `${sign}£${formatted}`;
  }
  const decimals = abs === 0 ? 2 : abs < 0.01 ? 4 : abs < 1 ? 3 : 2;
  const formatted = abs.toLocaleString('en-GB', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${sign}£${formatted}m`;
}

export function formatClipTick(value: number, viewMode: ViewMode): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : value > 0 ? '+' : '';
  if (viewMode === 'perPerson') {
    const decimals = abs > 0 && abs < 10 ? 2 : 0;
    return `${sign}£${abs.toLocaleString('en-GB', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  }
  const decimals = abs < 0.1 ? 2 : 1;
  return `${sign}£${abs.toLocaleString('en-GB', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}m`;
}

export const useAtlasStore = create<AtlasState>((set, get) => ({
  ready: false,
  error: null,
  meta: null,
  decoded: null,
  names: null,
  namesLoaded: false,
  spatialIndex: null,
  coastline: null,
  coastalContours: null,

  selectedCategory: 'sum',
  viewMode: 'perPerson',
  activeCountry: null,
  costOnly: false,
  rampMode: 'sqrt',

  reducedMotion: false,
  introDone: false,
  rippleId: 0,
  rippleOrigin: [-0.04, 0.08],

  activeCity: null,
  cityCallouts: null,
  cityCalloutScreens: { best: null, worst: null },

  hoveredIndex: null,
  selectedIndex: null,
  compareArmed: false,
  compareIndex: null,
  hasInteracted: false,
  aboutOpen: false,
  tableOpen: false,

  rangeNorm: null,
  regionSelectMode: false,
  regionSummary: null,

  pointerScreen: null,
  hoveredScreen: null,
  selectedScreen: null,
  compareScreen: null,

  activeColumnValues: null,
  nationRanks: null,

  cameraFlight: null,

  loadData: async () => {
    if (loadStarted) return;
    loadStarted = true;
    try {
      const search = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const rampMode: RampMode = search?.get('ramp') === 'linear' ? 'linear' : 'sqrt';
      const urlCat = search?.get('cat') as ValueColumnKey | null;
      const initialCategory: ValueColumnKey =
        urlCat && (VALUE_COLUMNS as readonly string[]).includes(urlCat) ? urlCat : 'sum';
      const initialMode: ViewMode = search?.get('mode') === 'perArea' ? 'perArea' : 'perPerson';
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const skipIntroUrl = search?.get('intro') === '0' || prefersReduced;

      const [metaRes, binRes, coastRes, contoursRes] = await Promise.all([
        fetch('/data/meta.json'),
        fetch('/data/areas.bin'),
        fetch('/data/coastline.topojson'),
        fetch('/data/coastal-contours.json'),
      ]);
      if (!metaRes.ok || !binRes.ok || !coastRes.ok || !contoursRes.ok) {
        throw new Error('Failed to load spatial dataset files.');
      }

      const [meta, binBuf, topo, rawContours] = await Promise.all([
        metaRes.json() as Promise<AreasMeta>,
        binRes.arrayBuffer(),
        coastRes.json() as Promise<TopoJSON.Topology>,
        contoursRes.json() as Promise<{ levels: Array<{ offset: number; segments: number[] }> }>,
      ]);

      const decoded = decodeAreasBinary(binBuf, meta);
      const spatialIndex = new KDBush(decoded.count);
      for (let i = 0; i < decoded.count; i++) {
        spatialIndex.add(decoded.xNorm[i], decoded.zNorm[i]);
      }
      spatialIndex.finish();
      ensureNationCache(decoded);

      const coastline = buildCoastlineSegments(topo, meta);
      const coastalContours: CoastalContoursData = {
        levels: rawContours.levels.map((lv) => {
          const segCount = lv.segments.length / 4;
          const positions = new Float32Array(segCount * 6);
          for (let s = 0; s < segCount; s++) {
            positions[s * 6] = lv.segments[s * 4];
            positions[s * 6 + 1] = -0.0025;
            positions[s * 6 + 2] = lv.segments[s * 4 + 1];
            positions[s * 6 + 3] = lv.segments[s * 4 + 2];
            positions[s * 6 + 4] = -0.0025;
            positions[s * 6 + 5] = lv.segments[s * 4 + 3];
          }
          return { offset: lv.offset, positions };
        }),
      };

      const { values, ranks } = computeValuesAndRanks(decoded, meta, initialCategory, initialMode);

      // Hydrate optional nation, area, compare, city, and costOnly URL parameters
      let initialCountry: number | null = null;
      const urlCountry = search?.get('country');
      if (urlCountry) {
        const matchedCountry = meta.countries.find((c) => c.prefix === urlCountry);
        if (matchedCountry) initialCountry = matchedCountry.index;
      }

      const codeMap = new Map(meta.codes.map((c, idx) => [c, idx]));
      const urlArea = search?.get('area');
      const initialSelected = urlArea && codeMap.has(urlArea) ? (codeMap.get(urlArea) ?? null) : null;
      const urlCompare = search?.get('compare');
      const initialCompare =
        urlCompare && codeMap.has(urlCompare) ? (codeMap.get(urlCompare) ?? null) : null;

      const urlCity = search?.get('city');
      const validCity = urlCity && meta.cityAnchors.some((c) => c.name === urlCity) ? urlCity : null;

      const initialCostOnly =
        search?.get('costOnly') === '1' && isCostToggleEligible(values, decoded, initialCountry);

      const cityCallouts = computeCityCallouts(validCity, meta, decoded, values, initialMode);

      let initialFlight: AtlasState['cameraFlight'] = null;
      if (validCity) {
        const city = meta.cityAnchors.find((c) => c.name === validCity)!;
        const d = city.zoomDistance;
        initialFlight = {
          id: ++flightCounter,
          position: [city.xNorm, d * 1.15, city.zNorm + d * 0.55],
          target: [city.xNorm, 0, city.zNorm],
          instant: true,
        };
      } else if (initialCountry !== null) {
        const pose = COUNTRY_CAMERA_POSES[initialCountry];
        if (pose) {
          initialFlight = {
            id: ++flightCounter,
            position: pose.position,
            target: pose.target,
            instant: true,
          };
        }
      } else if (initialSelected !== null) {
        const x = decoded.xNorm[initialSelected];
        const z = decoded.zNorm[initialSelected];
        initialFlight = {
          id: ++flightCounter,
          position: [x, 0.34, z + 0.16],
          target: [x, 0, z],
          instant: true,
        };
      }

      set({
        ready: true,
        meta,
        decoded,
        spatialIndex,
        coastline,
        coastalContours,
        selectedCategory: initialCategory,
        viewMode: initialMode,
        activeCountry: initialCountry,
        costOnly: initialCostOnly,
        rampMode,
        reducedMotion: prefersReduced,
        introDone:
          skipIntroUrl ||
          initialSelected !== null ||
          validCity !== null ||
          initialCountry !== null,
        activeCity: validCity,
        cityCallouts,
        selectedIndex: initialSelected,
        compareIndex: initialCompare,
        hasInteracted: initialSelected !== null,
        activeColumnValues: values,
        nationRanks: ranks,
        cameraFlight: initialFlight,
      });

      // Defer loading names.json until after initial scene render
      const fetchNames = async () => {
        try {
          const namesRes = await fetch(`/data/${meta.namesFile}`);
          if (!namesRes.ok) return;
          const names = (await namesRes.json()) as string[];
          set({ names, namesLoaded: true });
        } catch {
          // Keep area codes visible if deferred names fetch fails
        }
      };

      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        window.requestIdleCallback(() => {
          void fetchNames();
        });
      } else {
        setTimeout(() => {
          void fetchNames();
        }, 100);
      }
    } catch (err) {
      loadStarted = false;
      set({ error: err instanceof Error ? err.message : 'Unable to load atlas data.' });
    }
  },

  setReducedMotion: (reduced) =>
    set((state) => ({
      reducedMotion: reduced,
      introDone: reduced ? true : state.introDone,
    })),

  skipIntro: () => set({ introDone: true }),

  setCategory: (key) => {
    const {
      decoded,
      meta,
      viewMode,
      activeCountry,
      costOnly,
      selectedIndex,
      activeCity,
      selectedCategory,
    } = get();
    if (!decoded || !meta) {
      set({ selectedCategory: key });
      return;
    }
    const { values, ranks } = computeValuesAndRanks(decoded, meta, key, viewMode);
    const keepCostOnly = costOnly && isCostToggleEligible(values, decoded, activeCountry);
    const origin: [number, number] =
      selectedIndex !== null
        ? [decoded.xNorm[selectedIndex], decoded.zNorm[selectedIndex]]
        : [-0.04, 0.08];
    const cityCallouts = computeCityCallouts(activeCity, meta, decoded, values, viewMode);

    set({
      selectedCategory: key,
      activeColumnValues: values,
      nationRanks: ranks,
      costOnly: keepCostOnly,
      rangeNorm: selectedCategory === key ? get().rangeNorm : null,
      cityCallouts,
      rippleId: selectedCategory === key ? get().rippleId : ++rippleCounter,
      rippleOrigin: origin,
    });
    syncUrlFromState(get());
  },

  setViewMode: (mode) => {
    const { decoded, meta, selectedCategory, activeCountry, costOnly, activeCity } = get();
    if (!decoded || !meta) {
      set({ viewMode: mode });
      return;
    }
    const { values, ranks } = computeValuesAndRanks(decoded, meta, selectedCategory, mode);
    const keepCostOnly = costOnly && isCostToggleEligible(values, decoded, activeCountry);
    const cityCallouts = computeCityCallouts(activeCity, meta, decoded, values, mode);
    set({
      viewMode: mode,
      activeColumnValues: values,
      nationRanks: ranks,
      costOnly: keepCostOnly,
      rangeNorm: null,
      cityCallouts,
    });
    syncUrlFromState(get());
  },

  setActiveCountry: (countryIdx, isMobile) => {
    const { activeCountry: current, activeColumnValues, decoded, costOnly, reducedMotion } = get();
    const mobile = isMobile ?? (typeof window !== 'undefined' && window.innerWidth < 768);
    const next = current === countryIdx ? null : countryIdx;
    const keepCostOnly = costOnly && isCostToggleEligible(activeColumnValues, decoded, next);
    if (next === null) {
      const base = mobile ? MOBILE_DEFAULT_CAMERA : DESKTOP_DEFAULT_CAMERA;
      set({
        activeCountry: null,
        activeCity: null,
        cityCallouts: null,
        costOnly: keepCostOnly,
        cameraFlight: {
          id: ++flightCounter,
          position: base.position,
          target: base.target,
          instant: reducedMotion,
        },
      });
      syncUrlFromState(get());
      return;
    }
    const pose = COUNTRY_CAMERA_POSES[next] ?? DESKTOP_DEFAULT_CAMERA;
    set({
      activeCountry: next,
      activeCity: null,
      cityCallouts: null,
      costOnly: keepCostOnly,
      cameraFlight: {
        id: ++flightCounter,
        position: pose.position,
        target: pose.target,
        instant: reducedMotion,
      },
    });
    syncUrlFromState(get());
  },

  toggleCostOnly: () => {
    set((state) => ({
      costOnly: !state.costOnly,
      rangeNorm: null,
    }));
    syncUrlFromState(get());
  },

  setRangeNorm: (range) =>
    set({
      rangeNorm: range,
      costOnly: false,
    }),

  setRegionSelectMode: (enabled) =>
    set((state) => ({
      regionSelectMode: enabled,
      regionSummary: enabled ? state.regionSummary : state.regionSummary,
    })),

  selectRegionCircle: (circle) => {
    const { decoded, meta, spatialIndex, activeColumnValues, viewMode, activeCountry } = get();
    if (!decoded || !meta || !spatialIndex || !activeColumnValues) return;

    const candidates = spatialIndex.within(circle.xNorm, circle.zNorm, circle.radiusNorm);
    const activeVals: number[] = [];
    let areaCount = 0;
    let modelledCount = 0;
    let totalPop = 0;
    let activeTotal = 0;

    const catSums = new Float64Array(VALUE_COLUMNS.length);

    for (const idx of candidates) {
      if (activeCountry !== null && decoded.country[idx] !== activeCountry) continue;
      areaCount++;
      if (decoded.hasData[idx] !== 1) continue;
      modelledCount++;
      const pop = decoded.population[idx];
      totalPop += pop;
      const activeVal = activeColumnValues[idx];
      activeVals.push(activeVal);
      activeTotal += activeVal;

      for (let c = 0; c < VALUE_COLUMNS.length; c++) {
        const q = decoded.qValues[c][idx];
        const colMeta = meta.columns[c];
        let raw = q * colMeta.scale;
        if (q === 0 && meta.subQuantumExact?.[colMeta.key]) {
          const hit = meta.subQuantumExact[colMeta.key]?.find(([exactIdx]) => exactIdx === idx);
          if (hit) raw = hit[1];
        }
        const v = viewMode === 'perPerson' ? (pop > 0 ? (raw * 1_000_000) / pop : 0) : raw;
        catSums[c] += v;
      }
    }

    activeVals.sort((a, b) => a - b);
    const activeMedian =
      activeVals.length === 0
        ? 0
        : activeVals.length % 2 === 1
          ? activeVals[(activeVals.length - 1) / 2]
          : (activeVals[activeVals.length / 2 - 1] + activeVals[activeVals.length / 2]) * 0.5;

    const topCategories = meta.columns
      .filter((c) => c.key !== 'sum')
      .map((c) => {
        const ci = VALUE_COLUMNS.indexOf(c.key);
        return {
          key: c.key,
          label: c.label,
          meanVal: modelledCount > 0 ? catSums[ci] / modelledCount : 0,
        };
      })
      .sort((a, b) => Math.abs(b.meanVal) - Math.abs(a.meanVal))
      .slice(0, 4);

    set({
      regionSelectMode: false,
      regionSummary: {
        circle,
        areaCount,
        modelledCount,
        population: totalPop,
        activeTotal: viewMode === 'perPerson' ? (modelledCount > 0 ? activeTotal / modelledCount : 0) : activeTotal,
        activeMedian,
        topCategories,
      },
    });
  },

  clearRegionSummary: () => set({ regionSummary: null, regionSelectMode: false }),

  setHoveredIndex: (idx, pointerScreen, hoveredScreen = null) =>
    set({ hoveredIndex: idx, pointerScreen, hoveredScreen }),

  selectArea: (idx) => {
    set((state) => {
      if (state.compareArmed && idx !== null && idx !== state.selectedIndex) {
        return {
          compareIndex: idx,
          compareArmed: false,
          hasInteracted: true,
        };
      }
      return {
        selectedIndex: idx,
        compareArmed: false,
        compareIndex: idx === null ? null : state.compareIndex,
        compareScreen: idx === null ? null : state.compareScreen,
        hasInteracted: state.hasInteracted || idx !== null,
        selectedScreen: idx === null ? null : state.selectedScreen,
      };
    });
    syncUrlFromState(get());
  },

  armCompare: () =>
    set((state) => ({
      compareArmed: state.selectedIndex !== null ? !state.compareArmed : false,
    })),

  clearCompare: () => {
    set({ compareArmed: false, compareIndex: null, compareScreen: null });
    syncUrlFromState(get());
  },

  swapCompare: () => {
    set((state) => {
      if (state.selectedIndex === null || state.compareIndex === null) return state;
      return {
        selectedIndex: state.compareIndex,
        compareIndex: state.selectedIndex,
        selectedScreen: state.compareScreen,
        compareScreen: state.selectedScreen,
      };
    });
    syncUrlFromState(get());
  },

  setSelectedScreen: (screen) => set({ selectedScreen: screen }),
  setCompareScreen: (screen) => set({ compareScreen: screen }),
  setCityCalloutScreens: (screens) => set({ cityCalloutScreens: screens }),

  flyTo: (position, target, instant) => {
    const reduced = instant ?? get().reducedMotion;
    set({
      cameraFlight: {
        id: ++flightCounter,
        position,
        target,
        instant: reduced,
      },
    });
  },

  flyToArea: (idx) => {
    const { decoded, reducedMotion } = get();
    if (!decoded || idx < 0 || idx >= decoded.count) return;
    const x = decoded.xNorm[idx];
    const z = decoded.zNorm[idx];
    set((state) => ({
      selectedIndex: idx,
      compareArmed: false,
      activeCity: null,
      cityCallouts: null,
      hasInteracted: true,
      cameraFlight: {
        id: ++flightCounter,
        position: [x, 0.28, z + 0.13],
        target: [x, 0, z],
        instant: reducedMotion,
      },
    }));
    syncUrlFromState(get());
  },

  flyToLocalAuthority: (laIndex) => {
    const { decoded, meta, reducedMotion } = get();
    if (!decoded || !meta) return;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    let hits = 0;
    for (let i = 0; i < decoded.count; i++) {
      if (decoded.laIdx[i] !== laIndex) continue;
      const x = decoded.xNorm[i];
      const z = decoded.zNorm[i];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      hits++;
    }
    if (hits === 0) return;
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const span = Math.max(maxX - minX, maxZ - minZ, 0.08);
    const dist = Math.min(Math.max(span * 2.2, 0.22), 1.4);
    set({
      activeCountry: null,
      activeCity: null,
      cityCallouts: null,
      cameraFlight: {
        id: ++flightCounter,
        position: [cx, dist * 1.15, cz + dist * 0.55],
        target: [cx, 0, cz],
        instant: reducedMotion,
      },
    });
    syncUrlFromState(get());
  },

  flyToCity: (cityName) => {
    const { meta, decoded, activeColumnValues, viewMode, reducedMotion } = get();
    if (!meta) return;
    const city = meta.cityAnchors.find((c) => c.name === cityName);
    if (!city) return;
    const d = city.zoomDistance;
    const cityCallouts = computeCityCallouts(cityName, meta, decoded, activeColumnValues, viewMode);
    set({
      activeCountry: null,
      activeCity: cityName,
      cityCallouts,
      cameraFlight: {
        id: ++flightCounter,
        position: [city.xNorm, d * 1.15, city.zNorm + d * 0.55],
        target: [city.xNorm, 0, city.zNorm],
        instant: reducedMotion,
      },
    });
    syncUrlFromState(get());
  },

  resetView: (isMobile) => {
    const mobile = isMobile ?? (typeof window !== 'undefined' && window.innerWidth < 768);
    const base = mobile ? MOBILE_DEFAULT_CAMERA : DESKTOP_DEFAULT_CAMERA;
    const { reducedMotion } = get();
    set({
      activeCountry: null,
      activeCity: null,
      cityCallouts: null,
      cityCalloutScreens: { best: null, worst: null },
      costOnly: false,
      rangeNorm: null,
      regionSummary: null,
      regionSelectMode: false,
      compareArmed: false,
      compareIndex: null,
      compareScreen: null,
      selectedIndex: null,
      selectedScreen: null,
      cameraFlight: {
        id: ++flightCounter,
        position: base.position,
        target: base.target,
        instant: reducedMotion,
      },
    });
    syncUrlFromState(get());
  },

  setAboutOpen: (open) => set({ aboutOpen: open }),
  setTableOpen: (open) => set({ tableOpen: open }),
}));
