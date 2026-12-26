import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AreasMeta } from '../src/lib/areasCodec';
import { decodeConditionsBinary, type ConditionsMeta } from '../src/lib/conditionsCodec';
import {
  COMBINE_PRESETS,
  buildStoryChapters,
  computeEnglandOverlapCounts,
  computeLiveResultSentence,
  describeBivariateCell,
  type CombineBivariateResult,
} from '../src/lib/v2Analysis';

describe('Story chapters & plain wording compliance (Step 1)', () => {
  const meta = JSON.parse(fs.readFileSync(path.resolve('public/data/meta.json'), 'utf8')) as AreasMeta;
  const condMeta = JSON.parse(
    fs.readFileSync(path.resolve('public/data/conditions-en.json'), 'utf8')
  ) as ConditionsMeta;

  it('builds all 5 approved Story chapters from computed pipeline metadata', () => {
    const chapters = buildStoryChapters(meta, condMeta);
    expect(chapters.map((c) => c.id)).toEqual([
      'gives_back',
      'what_it_costs',
      'overlap',
      'act_first',
      'find_place',
    ]);

    expect(chapters[0].headline).toBe(
      'Across the UK, climate action brings £160bn in net benefit, 2025–2050'
    );
    expect(chapters[1].headline).toBe('Almost everywhere pays in longer travel times');
    expect(chapters[2].headline).toBe(
      `${condMeta.storySummary.overlapAnyTwoTopThirdCount.toLocaleString('en-GB')} English neighbourhoods rank high on two or more pressures`
    );
    expect(chapters[2].sentences.join(' ')).toContain('"high" means England\'s top third');
    expect(chapters[3].headline).toBe('Where to act first');
    expect(chapters[3].sentences.join(' ')).toContain('must not be added up');
    expect(chapters[4].headline).toBe('Find your place');
  });

  it('derives every Story number dynamically from input data rather than hand-typed constants', () => {
    const syntheticMeta: AreasMeta = structuredClone(meta);
    syntheticMeta.count = 51_234;
    syntheticMeta.modelledCount = 51_200;
    const sumCol = syntheticMeta.columns.find((c) => c.key === 'sum')!;
    sumCol.total = 240_000;
    sumCol.negatives = 321;
    sumCol.perPersonMedian = 0.0025;
    syntheticMeta.columns.find((c) => c.key === 'physical_activity')!.total = 175_000;
    syntheticMeta.columns.find((c) => c.key === 'air_quality')!.total = 62_000;
    const hassleCol = syntheticMeta.columns.find((c) => c.key === 'hassle_costs')!;
    hassleCol.negatives = 50_111;
    hassleCol.perPersonMedian = -0.00095;

    const syntheticCond: ConditionsMeta = structuredClone(condMeta);
    syntheticCond.storySummary.englandCount = 35_000;
    syntheticCond.storySummary.overlapAnyTwoTopThirdCount = 9_876;
    syntheticCond.storySummary.overlapAllThreeCount = 1_543;
    syntheticCond.priorityIssues.find((p) => p.id === 'cold_homes')!.counts.actFirst = 2_222;
    syntheticCond.priorityIssues.find((p) => p.id === 'air_pm25')!.counts.actFirst = 3_333;
    syntheticCond.priorityIssues.find((p) => p.id === 'noise')!.counts.actFirst = 4_444;

    const synChapters = buildStoryChapters(syntheticMeta, syntheticCond);
    const fullText = synChapters
      .map((c) => `${c.headline} ${c.sentences.join(' ')} ${c.scopeNote}`)
      .join('\n');

    expect(fullText).toContain('£240bn');
    expect(fullText).toContain('£175bn');
    expect(fullText).toContain('£62bn');
    expect(fullText).toContain('51,234');
    expect(fullText).toContain('50,111');
    expect(fullText).toContain('321');
    expect(fullText).toContain('9,876');
    expect(fullText).toContain('1,543');
    expect(fullText).toContain('2,222');
    expect(fullText).toContain('3,333');
    expect(fullText).toContain('4,444');
    expect(fullText).not.toContain('£160bn');
    expect(fullText).not.toContain('11,137');
    expect(fullText).not.toContain('46,428');
  });

  it('uses "fine-particle pollution (PM2.5)" on the noisy-and-polluted question and result sentence', () => {
    const preset = COMBINE_PRESETS.find((p) => p.id === 'polluted_noisy')!;
    expect(preset.description).toContain('fine-particle pollution (PM2.5)');

    const mockBiv: CombineBivariateResult = {
      mode: 'bivariate',
      scope: 'england',
      unit: 'per_person',
      layerA: preset.layerA,
      layerB: preset.layerB,
      breaksA: [0, 6, 7.372, 12],
      breaksB: [0, 20, 40.9, 99],
      cellAreas: [1, 2, 3, 4, 5, 6, 7, 8, 5456],
      cellResidents: [0, 0, 0, 0, 0, 0, 0, 0, 9_000_000],
      totalAreasInScope: 33_755,
      totalResidentsInScope: 56_000_000,
      areaCells: new Uint8Array(0),
      valuesA: new Float64Array(0),
      valuesB: new Float64Array(0),
    };
    const cell8 = describeBivariateCell(8, mockBiv, meta, condMeta);
    expect(cell8.sentence).toContain('fine-particle pollution (PM2.5)');

    const startLine = computeLiveResultSentence({
      showStartScreen: true,
      searchPromptMode: false,
      selectedAreaIdx: null,
      workspaceTab: 'explore',
      layerDomain: 'cobens',
      activeCobensKey: 'sum',
      cobensUnit: 'per_person',
      activeConditionKey: 'pm25',
      incomeFilter: 'all',
      combineResult: null,
      bivariateCellHover: null,
      bivariateCellFilter: null,
      priorityResult: null,
      priorityGroupFilter: 'all',
      meta,
      condMeta,
      names: null,
      decodedAreas: {
        count: meta.count,
        qx: new Int16Array(0),
        qz: new Int16Array(0),
        xNorm: new Float32Array(0),
        zNorm: new Float32Array(0),
        qValues: [],
        population: new Uint16Array(0),
        laIdx: new Uint16Array(0),
        country: new Uint8Array(0),
        hasData: new Uint8Array(0),
      },
      decodedCond: null,
      quantileSpec: null,
    });
    expect(startLine).toContain(meta.count.toLocaleString('en-GB'));
  });

  it('matches Story Chapter 3 overlap array counts identically against conditions-en.json', () => {
    const condBuf = fs.readFileSync(path.resolve('public/data/conditions-en.bin'));
    const decodedCond = decodeConditionsBinary(
      condBuf.buffer.slice(condBuf.byteOffset, condBuf.byteOffset + condBuf.byteLength),
      condMeta
    );
    const counts = computeEnglandOverlapCounts(decodedCond, condMeta);
    let twoPlus = 0;
    let three = 0;
    for (let i = 0; i < counts.length; i++) {
      if (counts[i] >= 2) twoPlus++;
      if (counts[i] === 3) three++;
    }
    expect(twoPlus).toBe(condMeta.storySummary.overlapAnyTwoTopThirdCount);
    expect(three).toBe(condMeta.storySummary.overlapAllThreeCount);
  });
});
