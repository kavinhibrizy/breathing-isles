import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  VALUE_COLUMNS,
  decodeAreasBinary,
  decodeColumnValues,
  type AreasMeta,
  type ValueColumnKey,
} from '../src/lib/areasCodec';
import {
  ENGLAND_AREA_COUNT,
  decodeConditionsBinary,
  type ConditionsMeta,
} from '../src/lib/conditionsCodec';
import {
  COMBINE_PRESETS,
  computeAreaQuickSummary,
  computeLiveResultSentence,
  describeBivariateCell,
  evaluateCombineLayers,
  evaluatePriorityFinder,
  getTop10CombineCellAreas,
  getTop10PriorityAreas,
  matchActionsForArea,
  type ActionsDataset,
} from '../src/lib/v2Analysis';

describe('Step 3 pipeline reconciliation: Combine, Priority Finder & Actions', () => {
  const meta = JSON.parse(fs.readFileSync(path.resolve('public/data/meta.json'), 'utf8')) as AreasMeta;
  const condMeta = JSON.parse(
    fs.readFileSync(path.resolve('public/data/conditions-en.json'), 'utf8')
  ) as ConditionsMeta;
  const actionsData = JSON.parse(
    fs.readFileSync(path.resolve('public/data/actions.json'), 'utf8')
  ) as ActionsDataset;

  const areaBuf = fs.readFileSync(path.resolve('public/data/areas.bin'));
  const decodedAreas = decodeAreasBinary(
    areaBuf.buffer.slice(areaBuf.byteOffset, areaBuf.byteOffset + areaBuf.byteLength),
    meta
  );

  const condBuf = fs.readFileSync(path.resolve('public/data/conditions-en.bin'));
  const decodedCond = decodeConditionsBinary(
    condBuf.buffer.slice(condBuf.byteOffset, condBuf.byteOffset + condBuf.byteLength),
    condMeta
  );

  const cache: Partial<Record<ValueColumnKey, Float64Array>> = {};
  const codeToIdx = new Map(meta.codes.map((c, idx) => [c, idx]));

  it('reconciles Priority Finder group area counts and England population totals across all 4 issues', () => {
    let expectedEngPop = 0;
    for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
      expectedEngPop += decodedAreas.population[i];
    }

    for (const issue of condMeta.priorityIssues) {
      const res = evaluatePriorityFinder(
        issue.id,
        issue.pressureTopThird,
        issue.gainTopThirdGbp,
        decodedAreas,
        meta,
        decodedCond,
        cache
      );

      expect(res.totalEnglandAreas).toBe(ENGLAND_AREA_COUNT);
      expect(res.totalEnglandResidents).toBe(expectedEngPop);

      const sumAreas = res.groups.reduce((s, g) => s + g.areas, 0);
      const sumRes = res.groups.reduce((s, g) => s + g.residents, 0);
      expect(sumAreas).toBe(ENGLAND_AREA_COUNT);
      expect(sumRes).toBe(expectedEngPop);

      // Exact equality: pipeline build and runtime both evaluate on decoded binary values
      const act = res.groups.find((g) => g.id === 'act_first')!;
      const needs = res.groups.find((g) => g.id === 'needs_other')!;
      const opp = res.groups.find((g) => g.id === 'opportunity')!;
      const mon = res.groups.find((g) => g.id === 'monitor')!;
      expect(act.areas).toBe(issue.counts.actFirst);
      expect(needs.areas).toBe(issue.counts.needsOtherMeasures);
      expect(opp.areas).toBe(issue.counts.opportunity);
      expect(mon.areas).toBe(issue.counts.monitor);
      expect(act.residents).toBeGreaterThan(1_000_000);
    }
  });

  it('computes exact Total value and 3x3 Where both are high counts across all presets & pairs', () => {
    // 1. Total value: Excess cold + Dampness across all UK areas with data (46,426)
    const coldPlusDamp = evaluateCombineLayers(
      { kind: 'cobens', key: 'excess_cold' },
      { kind: 'cobens', key: 'dampness' },
      'total',
      'per_person',
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      cache
    );
    expect(coldPlusDamp.mode).toBe('total');
    if (coldPlusDamp.mode === 'total') {
      const ecTotal = meta.columns.find((c) => c.key === 'excess_cold')!.total;
      const dpTotal = meta.columns.find((c) => c.key === 'dampness')!.total;
      expect(Math.abs(coldPlusDamp.spec.ukTotalMillions - (ecTotal + dpTotal))).toBeLessThan(0.2);
      expect(coldPlusDamp.spec.activeCount + coldPlusDamp.spec.oppositeCount + coldPlusDamp.spec.zeroCount).toBe(46426);
    }

    // 2. Bivariate presets using thirds
    for (const preset of COMBINE_PRESETS) {
      const biv = evaluateCombineLayers(
        preset.layerA,
        preset.layerB,
        'bivariate',
        'per_person',
        decodedAreas,
        meta,
        decodedCond,
        condMeta,
        cache
      );
      expect(biv.mode).toBe('bivariate');
      if (biv.mode === 'bivariate') {
        expect(biv.scope).toBe('england');
        expect(biv.totalAreasInScope).toBe(ENGLAND_AREA_COUNT);
        const gridSum = biv.cellAreas.reduce((s, n) => s + n, 0);
        const gridRes = biv.cellResidents.reduce((s, n) => s + n, 0);
        expect(gridSum).toBe(ENGLAND_AREA_COUNT);
        expect(gridRes).toBe(biv.totalResidentsInScope);
        // Out-of-scope devolved area stays marked 255
        expect(biv.areaCells[ENGLAND_AREA_COUNT]).toBe(255);
      }
    }

    // 3. Two money layers bivariate covers all 46,426 modelled UK areas
    const twoMoney = evaluateCombineLayers(
      { kind: 'cobens', key: 'physical_activity' },
      { kind: 'cobens', key: 'air_quality' },
      'bivariate',
      'per_person',
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      cache
    );
    if (twoMoney.mode === 'bivariate') {
      expect(twoMoney.scope).toBe('uk');
      expect(twoMoney.totalAreasInScope).toBe(46426);
    }

    // 4. Verify Polluted & Noisy Both-high cell matches independent pipeline filter
    const pmCol = condMeta.columns.find((c) => c.key === 'pm25')!;
    const nzCol = condMeta.columns.find((c) => c.key === 'noise_55db')!;
    let expectedBothHigh = 0;
    for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
      if (
        decodedCond.pm25[i] >= pmCol.topThirdCutoff &&
        decodedCond.noise55Pct[i] >= nzCol.topThirdCutoff
      ) {
        expectedBothHigh++;
      }
    }
    const pn = evaluateCombineLayers(
      { kind: 'condition', key: 'pm25' },
      { kind: 'condition', key: 'noise_55db' },
      'bivariate',
      'per_person',
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      cache
    );
    if (pn.mode === 'bivariate') {
      expect(pn.cellAreas[8]).toBe(expectedBothHigh); // (col 2, row 2) = index 8
    }

    // 5. Reconcile Combine vs Priority exact identity where questions match, and distinct names where they differ
    const dirtyAir = evaluateCombineLayers(
      COMBINE_PRESETS.find((p) => p.id === 'dirty_air_gains')!.layerA,
      COMBINE_PRESETS.find((p) => p.id === 'dirty_air_gains')!.layerB,
      'bivariate',
      'per_person',
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      cache
    );
    const pm25Issue = condMeta.priorityIssues.find((p) => p.id === 'air_pm25')!;
    const pm25Priority = evaluatePriorityFinder(
      'air_pm25',
      pm25Issue.pressureTopThird,
      pm25Issue.gainTopThirdGbp,
      decodedAreas,
      meta,
      decodedCond,
      cache
    );
    expect(dirtyAir.mode).toBe('bivariate');
    if (dirtyAir.mode === 'bivariate') {
      expect(dirtyAir.breaksA[2]).toBe(pm25Issue.pressureTopThird);
      expect(dirtyAir.breaksB[2]).toBe(pm25Issue.gainTopThirdGbp);
      expect(dirtyAir.cellAreas[8]).toBe(pm25Priority.groups[0].areas);
      expect(dirtyAir.cellAreas[8]).toBe(pm25Issue.counts.actFirst);
    }

    // Cold homes preset (excess_cold only) asks a narrower question than Priority Cold homes (excess_cold + dampness)
    const coldOnlyPreset = COMBINE_PRESETS.find((p) => p.id === 'cold_gains')!;
    expect(coldOnlyPreset.label).not.toMatch(/cold homes/i);
    const coldOnlyBiv = evaluateCombineLayers(
      coldOnlyPreset.layerA,
      coldOnlyPreset.layerB,
      'bivariate',
      'per_person',
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      cache
    );
    const coldPrioritySpec = condMeta.priorityIssues.find((p) => p.id === 'cold_homes')!;
    const coldPriority = evaluatePriorityFinder(
      'cold_homes',
      coldPrioritySpec.pressureTopThird,
      coldPrioritySpec.gainTopThirdGbp,
      decodedAreas,
      meta,
      decodedCond,
      cache
    );
    expect(coldOnlyBiv.mode).toBe('bivariate');
    if (coldOnlyBiv.mode === 'bivariate') {
      expect(coldOnlyBiv.cellAreas[8]).not.toBe(coldPriority.groups[0].areas);
    }
  });

  it('triggers actions.json rules only when thresholds are met and returns none when unmet or outside England', () => {
    // Non-England area -> 0 actions
    const glasgowIdx = codeToIdx.get('S01010304')!;
    expect(
      matchActionsForArea(glasgowIdx, actionsData, decodedAreas, meta, decodedCond, condMeta, cache)
    ).toEqual([]);

    // English area below all thresholds -> 0 actions
    const lowEngIdx = codeToIdx.get('E01000008')!;
    expect(
      matchActionsForArea(lowEngIdx, actionsData, decodedAreas, meta, decodedCond, condMeta, cache)
    ).toEqual([]);

    // Camden 021B -> air_clean_air_act_first + noise_transport_mitigation + travel_friction_transit_safeguard
    const camdenIdx = codeToIdx.get('E01000946')!;
    const camdenHits = matchActionsForArea(
      camdenIdx,
      actionsData,
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      cache
    ).map((r) => r.id);
    expect(camdenHits).toContain('air_clean_air_act_first');
    expect(camdenHits).toContain('noise_transport_mitigation');

    // Find an area meeting cold_homes_act_first -> triggers Warm Homes: Local Grant (cold_homes_act_first)
    const ecM = decodeColumnValues(decodedAreas, meta, VALUE_COLUMNS.indexOf('excess_cold'));
    const dpM = decodeColumnValues(decodedAreas, meta, VALUE_COLUMNS.indexOf('dampness'));
    const pCold = condMeta.priorityIssues.find((p) => p.id === 'cold_homes')!;
    let coldActIdx = -1;
    for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
      const g = ((ecM[i] + dpM[i]) * 1_000_000) / decodedAreas.population[i];
      if (decodedCond.fuelPoverty[i] >= pCold.pressureTopThird && g >= pCold.gainTopThirdGbp) {
        coldActIdx = i;
        break;
      }
    }
    expect(coldActIdx).toBeGreaterThanOrEqual(0);
    const coldHits = matchActionsForArea(
      coldActIdx,
      actionsData,
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      cache
    ).map((r) => r.id);
    expect(coldHits).toContain('cold_homes_act_first');
    expect(coldHits).not.toContain('cold_homes_needs_other');
  });

  it('produces accurate Part B Top 10 rankings, live result sentences, bivariate explanations & Area Card 2-line summaries', () => {
    const names = JSON.parse(
      fs.readFileSync(path.resolve('public/data/names.json'), 'utf8')
    ) as string[];

    // 1. Bivariate Polluted & Noisy -> result sentence + Top 10 Both high
    const pnBiv = evaluateCombineLayers(
      { kind: 'condition', key: 'pm25' },
      { kind: 'condition', key: 'noise_55db' },
      'bivariate',
      'per_person',
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      cache
    );
    expect(pnBiv.mode).toBe('bivariate');
    if (pnBiv.mode === 'bivariate') {
      const cell8 = describeBivariateCell(8, pnBiv, meta, condMeta);
      expect(cell8.title).toBe('Both high');
      expect(cell8.sentence).toBe(
        `${pnBiv.cellAreas[8].toLocaleString('en-GB')} neighbourhoods in England are both noisy and have fine-particle pollution (PM2.5).`
      );
      const top10 = getTop10CombineCellAreas(pnBiv, decodedAreas, meta, condMeta, names, 8, 10);
      expect(top10.entries).toHaveLength(10);
      expect(top10.sortedByText).toMatch(/Sorted by/i);
      for (const e of top10.entries) {
        expect(pnBiv.areaCells[e.idx]).toBe(8);
      }
    }

    // 2. Priority Cold homes -> 1,359 Act first + Top 10 strictly inside Act first and descending by fuel poverty
    const coldSpec = condMeta.priorityIssues.find((p) => p.id === 'cold_homes')!;
    const coldPriority = evaluatePriorityFinder(
      'cold_homes',
      coldSpec.pressureTopThird,
      coldSpec.gainTopThirdGbp,
      decodedAreas,
      meta,
      decodedCond,
      cache
    );
    const priorityTop10 = getTop10PriorityAreas(
      coldPriority,
      condMeta,
      decodedAreas,
      meta,
      names,
      'act_first',
      10
    );
    expect(priorityTop10.entries).toHaveLength(10);
    for (let k = 0; k < priorityTop10.entries.length; k++) {
      const idx = priorityTop10.entries[k].idx;
      expect(coldPriority.areaGroups[idx]).toBe(0);
      if (k > 0) {
        const prevIdx = priorityTop10.entries[k - 1].idx;
        expect(decodedCond.fuelPoverty[prevIdx]).toBeGreaterThanOrEqual(
          decodedCond.fuelPoverty[idx]
        );
      }
    }

    const coldSentence = computeLiveResultSentence({
      showStartScreen: false,
      searchPromptMode: false,
      selectedAreaIdx: null,
      workspaceTab: 'priority',
      layerDomain: 'cobens',
      activeCobensKey: 'sum',
      cobensUnit: 'per_person',
      activeConditionKey: 'pm25',
      incomeFilter: 'all',
      combineResult: pnBiv,
      bivariateCellHover: null,
      bivariateCellFilter: null,
      priorityResult: coldPriority,
      priorityGroupFilter: 'all',
      meta,
      condMeta,
      names,
      decodedAreas,
      decodedCond,
      quantileSpec: null,
    });
    expect(coldSentence).toContain(
      `${coldSpec.counts.actFirst.toLocaleString('en-GB')} neighbourhoods in England should fix cold homes first`
    );

    // 3. AreaCard 2-line quick summary when no issue applies vs Camden 021B with actions
    const noIssueSummary = computeAreaQuickSummary({
      isEngland: true,
      hasCobensData: true,
      netPerPersonTrue: 1200,
      condRows: [
        { key: 'pm25', label: 'Fine particles', value: 5.5, median: 7.0, verdict: 'Lowest third' },
      ],
      actFirstIssues: [],
      matchedActions: [],
    });
    expect(noIssueSummary.issueLine).toMatch(/No major current issue/i);
    expect(noIssueSummary.optionLine).toMatch(/No verified action rule applies/i);

    const glasgowSummary = computeAreaQuickSummary({
      isEngland: false,
      hasCobensData: true,
      netPerPersonTrue: 1800,
      condRows: [],
      actFirstIssues: [],
      matchedActions: [],
    });
    expect(glasgowSummary.issueLine).toMatch(/not yet added outside England/i);
    expect(glasgowSummary.optionLine).toMatch(/England only/i);
  });
});
