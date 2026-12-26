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
  buildAreaPrintBriefData,
  type ActionsDataset,
} from '../src/lib/v2Analysis';

describe('One-page printable area brief (Step 4)', () => {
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

  it('builds complete summary, figures, verified sources + last-checked dates, and limitations for an English area', () => {
    const camdenIdx = codeToIdx.get('E01000946')!;
    const brief = buildAreaPrintBriefData(
      camdenIdx,
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      actionsData,
      names,
      cache
    );

    expect(brief.areaName).toBe('Camden 021B');
    expect(brief.issueLine.length).toBeGreaterThan(20);
    expect(brief.optionLine.length).toBeGreaterThan(20);
    expect(brief.conditions).toHaveLength(4);
    expect(brief.cobensRows).toHaveLength(11);
    expect(brief.options.length).toBeGreaterThan(0);
    for (const opt of brief.options) {
      expect(opt.sourceUrl).toMatch(/^https:\/\//);
      expect(opt.lastCheckedFormatted).toBe('26 Dec 2026');
    }
    expect(brief.limitations.length).toBeGreaterThanOrEqual(3);
    expect(brief.creditLine).toContain('Sudmant');
  });

  it('handles non-England areas and Northern Ireland No-data areas honestly', () => {
    const glasgowIdx = codeToIdx.get('S01010304')!;
    const glasgowBrief = buildAreaPrintBriefData(
      glasgowIdx,
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      actionsData,
      names,
      cache
    );
    expect(glasgowBrief.isEngland).toBe(false);
    expect(glasgowBrief.options).toHaveLength(0);
    expect(glasgowBrief.limitations.join(' ')).toContain('not yet added');

    const niNoDataIdx = codeToIdx.get('N20001080')!;
    const niBrief = buildAreaPrintBriefData(
      niNoDataIdx,
      decodedAreas,
      meta,
      decodedCond,
      condMeta,
      actionsData,
      names,
      cache
    );
    expect(niBrief.hasCobensData).toBe(false);
    expect(niBrief.netPerPersonFormatted).toBe('No data');
    expect(niBrief.limitations.join(' ')).toContain('No data, never zero');
  });
});
