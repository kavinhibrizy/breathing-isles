import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AreasMeta } from '../src/lib/areasCodec';
import { buildSearchParamsFromState, parseSearchParamsToState } from '../src/lib/v2UrlState';

describe('Shareable URL state round-trip (Part 4)', () => {
  const meta = JSON.parse(
    fs.readFileSync(path.resolve('public/data/meta.json'), 'utf8')
  ) as AreasMeta;
  const codeToIndex = new Map<string, number>();
  meta.codes.forEach((c, idx) => codeToIndex.set(c, idx));

  it('serialises and parses Explore + selected area + unit cleanly', () => {
    const areaIdx = codeToIndex.get('E01000856')!;
    const params = buildSearchParamsFromState(
      {
        showStartScreen: false,
        storyActive: false,
        tableViewOpen: false,
        workspaceTab: 'explore',
        layerDomain: 'cobens',
        activeCobensKey: 'air_quality',
        cobensUnit: 'per_area',
        activeConditionKey: 'pm25',
        combineMode: 'bivariate',
        combineLayerA: { kind: 'condition', key: 'pm25' },
        combineLayerB: { kind: 'condition', key: 'noise_55db' },
        priorityIssue: 'cold_homes',
        selectedAreaIdx: areaIdx,
        compareTargetA: null,
        compareTargetB: null,
      },
      meta
    );

    const parsed = parseSearchParamsToState(`?${params.toString()}`, meta, codeToIndex);
    expect(parsed.hasParams).toBe(true);
    expect(parsed.tab).toBe('explore');
    expect(parsed.domain).toBe('cobens');
    expect(parsed.cobensKey).toBe('air_quality');
    expect(parsed.unit).toBe('per_area');
    expect(parsed.areaIdx).toBe(areaIdx);
  });

  it('serialises and parses Compare pair (area vs local authority) and Table view cleanly', () => {
    const areaIdx = codeToIndex.get('E01000147')!;
    const params = buildSearchParamsFromState(
      {
        showStartScreen: false,
        storyActive: false,
        tableViewOpen: false,
        workspaceTab: 'compare',
        layerDomain: 'cobens',
        activeCobensKey: 'sum',
        cobensUnit: 'per_person',
        activeConditionKey: 'pm25',
        combineMode: 'bivariate',
        combineLayerA: { kind: 'condition', key: 'pm25' },
        combineLayerB: { kind: 'condition', key: 'noise_55db' },
        priorityIssue: 'cold_homes',
        selectedAreaIdx: null,
        compareTargetA: { kind: 'area', idx: areaIdx },
        compareTargetB: { kind: 'la', laIdx: 0 },
      },
      meta
    );

    const parsed = parseSearchParamsToState(`?${params.toString()}`, meta, codeToIndex);
    expect(parsed.tab).toBe('compare');
    expect(parsed.compareA).toEqual({ kind: 'area', idx: areaIdx });
    expect(parsed.compareB).toEqual({ kind: 'la', laIdx: 0 });

    const tableParsed = parseSearchParamsToState('?tab=table&domain=condition&layer=pm25', meta, codeToIndex);
    expect(tableParsed.tab).toBe('table');
    expect(tableParsed.domain).toBe('condition');
    expect(tableParsed.conditionKey).toBe('pm25');
  });
});
