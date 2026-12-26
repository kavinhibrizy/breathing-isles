import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  decodeAreasBinary,
  type AreasMeta,
  type ValueColumnKey,
} from '../src/lib/areasCodec';
import {
  decodeConditionsBinary,
  type ConditionsMeta,
} from '../src/lib/conditionsCodec';
import {
  buildComparisonReport,
  type ActionsDataset,
} from '../src/lib/v2Analysis';

describe('Side-by-side Compare calculations & difference significance (Step 3)', () => {
  const meta = JSON.parse(fs.readFileSync(path.resolve('public/data/meta.json'), 'utf8')) as AreasMeta;
  const condMeta = JSON.parse(
    fs.readFileSync(path.resolve('public/data/conditions-en.json'), 'utf8')
  ) as ConditionsMeta;
  const actionsData = JSON.parse(
    fs.readFileSync(path.resolve('public/data/actions.json'), 'utf8')
  ) as ActionsDataset;
  const names = JSON.parse(fs.readFileSync(path.resolve('public/data/names.json'), 'utf8')) as string[];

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

  it('compares two neighbourhoods per person cleanly and marks excess heat & tiny gaps as too small to matter', () => {
    const idxCamden = codeToIdx.get('E01000946')!;
    const idxLancaster = codeToIdx.get('E01025105')!;

    const report = buildComparisonReport(
      { kind: 'area', idx: idxCamden },
      { kind: 'area', idx: idxLancaster },
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      actionsData,
      names,
      cache
    );

    expect(report.mixedGranularity).toBe(false);
    expect(report.placeA.title).toBe('Camden 021B');
    expect(report.placeB.title).toBe('Lancaster 019A');
    expect(report.cobensRows.length).toBe(12);

    const heatRow = report.cobensRows.find((r) => r.key === 'excess_heat')!;
    expect(heatRow.tooSmallToMatter).toBe(true);

    // Self-comparison flags every finite metric cleanly as too small to matter
    const selfReport = buildComparisonReport(
      { kind: 'area', idx: idxCamden },
      { kind: 'area', idx: idxCamden },
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      actionsData,
      names,
      cache
    );
    expect(selfReport.tooSmallConditionCount).toBe(selfReport.conditionRows.length);
    expect(selfReport.tooSmallCobensCount).toBe(selfReport.cobensRows.length);
  });

  it('compares two local authorities using population-weighted CO-BENS per person, condition baselines, and action counts', () => {
    const camdenLa = meta.localAuthorities.findIndex((la) => la.name === 'Camden');
    const cardiffLa = meta.localAuthorities.findIndex((la) => la.name === 'Cardiff');
    expect(camdenLa).toBeGreaterThanOrEqual(0);
    expect(cardiffLa).toBeGreaterThanOrEqual(0);

    const report = buildComparisonReport(
      { kind: 'la', laIdx: camdenLa },
      { kind: 'la', laIdx: cardiffLa },
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      actionsData,
      names,
      cache
    );

    expect(report.mixedGranularity).toBe(false);
    expect(report.placeA.isEngland).toBe(true);
    expect(report.placeB.isEngland).toBe(false);

    // Population-weighted sum matches meta.localAuthorities[k].perPersonWeightedMean * 1e6
    const sumRow = report.cobensRows.find((r) => r.key === 'sum')!;
    expect(Math.abs(sumRow.valA - meta.localAuthorities[camdenLa].perPersonWeightedMean * 1_000_000)).toBeLessThan(1);
    expect(Math.abs(sumRow.valB - meta.localAuthorities[cardiffLa].perPersonWeightedMean * 1_000_000)).toBeLessThan(1);

    // Outside England shows "Condition data not yet added" cleanly
    const fpRow = report.conditionRows.find((r) => r.key === 'fuel_poverty')!;
    expect(fpRow.formattedB).toBe('Condition data not yet added');
    expect(report.actionSummaries.length).toBeGreaterThan(0);
    expect(report.actionSummaries[0].bMatchedAreas).toBe(0);
  });
});
