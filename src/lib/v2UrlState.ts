import type { AreasMeta, ValueColumnKey } from './areasCodec';
import type {
  CombineMode,
  CompareTarget,
  ExploreConditionKey,
  LayerRef,
  PriorityIssueId,
  WorkspaceTab,
} from './v2Analysis';
import type { CobensUnit, LayerDomain } from './atlasV2Store';

export type UrlViewTab = WorkspaceTab | 'table';

export interface UrlSnapshotInput {
  showStartScreen: boolean;
  storyActive: boolean;
  tableViewOpen: boolean;
  workspaceTab: WorkspaceTab;
  layerDomain: LayerDomain;
  activeCobensKey: ValueColumnKey;
  cobensUnit: CobensUnit;
  activeConditionKey: ExploreConditionKey;
  combineMode: CombineMode;
  combineLayerA: LayerRef;
  combineLayerB: LayerRef;
  priorityIssue: PriorityIssueId;
  selectedAreaIdx: number | null;
  compareTargetA: CompareTarget | null;
  compareTargetB: CompareTarget | null;
}

export interface ParsedUrlState {
  hasParams: boolean;
  tab?: UrlViewTab;
  domain?: LayerDomain;
  cobensKey?: ValueColumnKey;
  conditionKey?: ExploreConditionKey;
  unit?: CobensUnit;
  combineMode?: CombineMode;
  combineA?: LayerRef;
  combineB?: LayerRef;
  priorityIssue?: PriorityIssueId;
  areaIdx?: number;
  compareA?: CompareTarget;
  compareB?: CompareTarget;
}

const VALID_TABS = new Set<UrlViewTab>(['explore', 'combine', 'priority', 'compare', 'table']);
const VALID_CONDITIONS = new Set<ExploreConditionKey>(['pm25', 'no2', 'noise_55db', 'fuel_poverty']);
const VALID_ISSUES = new Set<PriorityIssueId>(['air_pm25', 'air_no2', 'noise', 'cold_homes']);

function encodeLayerRef(ref: LayerRef): string {
  return `${ref.kind}:${ref.key}`;
}

function decodeLayerRef(raw: string | null, validCobens: Set<string>): LayerRef | undefined {
  if (!raw) return undefined;
  const [kind, key] = raw.split(':');
  if (kind === 'cobens' && validCobens.has(key)) {
    return { kind: 'cobens', key: key as ValueColumnKey };
  }
  if (kind === 'condition' && VALID_CONDITIONS.has(key as ExploreConditionKey)) {
    return { kind: 'condition', key: key as ExploreConditionKey };
  }
  return undefined;
}

function encodeCompareTarget(target: CompareTarget, meta: AreasMeta): string | null {
  if (target.kind === 'area') {
    const code = meta.codes[target.idx];
    return code ? `a:${code}` : null;
  }
  const la = meta.localAuthorities[target.laIdx];
  return la ? `la:${la.code}` : null;
}

function decodeCompareTarget(
  raw: string | null,
  codeToIndex: Map<string, number>,
  laCodeToIndex: Map<string, number>
): CompareTarget | undefined {
  if (!raw) return undefined;
  if (raw.startsWith('a:')) {
    const idx = codeToIndex.get(raw.slice(2));
    return idx !== undefined ? { kind: 'area', idx } : undefined;
  }
  if (raw.startsWith('la:')) {
    const laIdx = laCodeToIndex.get(raw.slice(3));
    return laIdx !== undefined ? { kind: 'la', laIdx } : undefined;
  }
  return undefined;
}

export function buildSearchParamsFromState(
  state: UrlSnapshotInput,
  meta: AreasMeta
): URLSearchParams {
  const params = new URLSearchParams();
  if (state.showStartScreen || state.storyActive) {
    return params;
  }

  const activeTab: UrlViewTab = state.tableViewOpen ? 'table' : state.workspaceTab;
  params.set('tab', activeTab);

  if (activeTab === 'explore' || activeTab === 'table') {
    params.set('domain', state.layerDomain);
    params.set('layer', state.layerDomain === 'cobens' ? state.activeCobensKey : state.activeConditionKey);
    params.set('unit', state.cobensUnit);
  } else if (activeTab === 'combine') {
    params.set('mode', state.combineMode);
    params.set('a', encodeLayerRef(state.combineLayerA));
    params.set('b', encodeLayerRef(state.combineLayerB));
    params.set('unit', state.cobensUnit);
  } else if (activeTab === 'priority') {
    params.set('issue', state.priorityIssue);
  } else if (activeTab === 'compare') {
    if (state.compareTargetA) {
      const encA = encodeCompareTarget(state.compareTargetA, meta);
      if (encA) params.set('cmpA', encA);
    }
    if (state.compareTargetB) {
      const encB = encodeCompareTarget(state.compareTargetB, meta);
      if (encB) params.set('cmpB', encB);
    }
  }

  if (state.selectedAreaIdx !== null && meta.codes[state.selectedAreaIdx]) {
    params.set('area', meta.codes[state.selectedAreaIdx]);
  }

  return params;
}

export function parseSearchParamsToState(
  search: string,
  meta: AreasMeta,
  codeToIndex: Map<string, number>
): ParsedUrlState {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const validCobens = new Set<string>(meta.columns.map((c) => c.key));
  const laCodeToIndex = new Map<string, number>();
  for (let i = 0; i < meta.localAuthorities.length; i++) {
    laCodeToIndex.set(meta.localAuthorities[i].code, i);
  }

  const keys = Array.from(params.keys());
  if (keys.length === 0) return { hasParams: false };

  const out: ParsedUrlState = { hasParams: true };

  const tabRaw = params.get('tab') as UrlViewTab | null;
  if (tabRaw && VALID_TABS.has(tabRaw)) {
    out.tab = tabRaw;
  }

  const domainRaw = params.get('domain');
  if (domainRaw === 'cobens' || domainRaw === 'condition') {
    out.domain = domainRaw;
  }

  const layerRaw = params.get('layer');
  if (layerRaw) {
    if (out.domain === 'condition' || VALID_CONDITIONS.has(layerRaw as ExploreConditionKey)) {
      if (VALID_CONDITIONS.has(layerRaw as ExploreConditionKey)) {
        out.conditionKey = layerRaw as ExploreConditionKey;
        out.domain = 'condition';
      }
    } else if (validCobens.has(layerRaw)) {
      out.cobensKey = layerRaw as ValueColumnKey;
      out.domain = 'cobens';
    }
  }

  const unitRaw = params.get('unit');
  if (unitRaw === 'per_person' || unitRaw === 'per_area') {
    out.unit = unitRaw;
  }

  const modeRaw = params.get('mode');
  if (modeRaw === 'total' || modeRaw === 'bivariate') {
    out.combineMode = modeRaw;
  }
  const combA = decodeLayerRef(params.get('a'), validCobens);
  const combB = decodeLayerRef(params.get('b'), validCobens);
  if (combA) out.combineA = combA;
  if (combB) out.combineB = combB;

  const issueRaw = params.get('issue') as PriorityIssueId | null;
  if (issueRaw && VALID_ISSUES.has(issueRaw)) {
    out.priorityIssue = issueRaw;
  }

  const areaCode = params.get('area');
  if (areaCode) {
    const idx = codeToIndex.get(areaCode);
    if (idx !== undefined) out.areaIdx = idx;
  }

  const cmpA = decodeCompareTarget(params.get('cmpA'), codeToIndex, laCodeToIndex);
  const cmpB = decodeCompareTarget(params.get('cmpB'), codeToIndex, laCodeToIndex);
  if (cmpA) out.compareA = cmpA;
  if (cmpB) out.compareB = cmpB;

  return out;
}
