import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  VALUE_COLUMNS,
  decodeAreasBinary,
  decodeColumnValues,
  type AreasMeta,
} from '../src/lib/areasCodec';
import {
  CONDITION_COLUMNS,
  ENGLAND_AREA_COUNT,
  decodeConditionsBinary,
  getConditionValueAt,
  type ConditionsMeta,
} from '../src/lib/conditionsCodec';

describe('England v2 condition datasets integrity', () => {
  const meta = JSON.parse(
    fs.readFileSync(path.resolve('public', 'data', 'meta.json'), 'utf8')
  ) as AreasMeta;
  const condMeta = JSON.parse(
    fs.readFileSync(path.resolve('public', 'data', 'conditions-en.json'), 'utf8')
  ) as ConditionsMeta;
  const condBuf = fs.readFileSync(path.resolve('public', 'data', 'conditions-en.bin'));
  const ab = condBuf.buffer.slice(condBuf.byteOffset, condBuf.byteOffset + condBuf.byteLength);
  const decodedCond = decodeConditionsBinary(ab, condMeta);

  const areaBuf = fs.readFileSync(path.resolve('public', 'data', 'areas.bin'));
  const areaAb = areaBuf.buffer.slice(areaBuf.byteOffset, areaBuf.byteOffset + areaBuf.byteLength);
  const decodedAreas = decodeAreasBinary(areaAb, meta);

  it('covers all 33,755 English E01 areas without missing values and omits Heat cleanly', () => {
    expect(condMeta.scope).toBe('England');
    expect(condMeta.englandCount).toBe(ENGLAND_AREA_COUNT);
    expect(condMeta.nonEnglandMessage).toBe('Condition data not yet added');
    expect(condMeta.columns.map((c) => c.key)).toEqual([...CONDITION_COLUMNS]);

    for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
      expect(meta.codes[i].startsWith('E01')).toBe(true);
      expect(Number.isFinite(decodedCond.pm25[i])).toBe(true);
      expect(Number.isFinite(decodedCond.no2[i])).toBe(true);
      expect(Number.isFinite(decodedCond.noise55Pct[i])).toBe(true);
      expect(Number.isFinite(decodedCond.fuelPoverty[i])).toBe(true);
      expect(Number.isFinite(decodedCond.incomeScore[i])).toBe(true);
      expect(decodedCond.incomeDecile[i]).toBeGreaterThanOrEqual(1);
      expect(decodedCond.incomeDecile[i]).toBeLessThanOrEqual(10);
      expect(decodedCond.incomeRank[i]).toBeGreaterThanOrEqual(1);
      expect(decodedCond.incomeRank[i]).toBeLessThanOrEqual(ENGLAND_AREA_COUNT);
    }

    // Non-England indices return NaN cleanly
    expect(Number.isNaN(getConditionValueAt(decodedCond, ENGLAND_AREA_COUNT, 'pm25'))).toBe(true);
    expect(Number.isNaN(getConditionValueAt(decodedCond, 40000, 'fuel_poverty'))).toBe(true);
  });

  it('computes consistent top-third priority quadrants and pairs Cold homes with excess cold + dampness', () => {
    expect(condMeta.priorityIssues.map((p) => p.id)).toEqual([
      'air_pm25',
      'air_no2',
      'noise',
      'cold_homes',
    ]);

    for (const issue of condMeta.priorityIssues) {
      const total =
        issue.counts.actFirst +
        issue.counts.needsOtherMeasures +
        issue.counts.opportunity +
        issue.counts.monitor;
      expect(total).toBe(ENGLAND_AREA_COUNT);
      expect(issue.counts.actFirst).toBeGreaterThan(1000);
    }

    const cold = condMeta.priorityIssues.find((p) => p.id === 'cold_homes')!;
    expect(cold.gainKeys).toEqual(['excess_cold', 'dampness']);

    const ecIdx = VALUE_COLUMNS.indexOf('excess_cold');
    const dpIdx = VALUE_COLUMNS.indexOf('dampness');
    const ecM = decodeColumnValues(decodedAreas, meta, ecIdx);
    const dpM = decodeColumnValues(decodedAreas, meta, dpIdx);
    let actFirst = 0;
    for (let i = 0; i < ENGLAND_AREA_COUNT; i++) {
      const pop = decodedAreas.population[i];
      const gainGbp = ((ecM[i] + dpM[i]) * 1_000_000) / pop;
      if (
        decodedCond.fuelPoverty[i] >= cold.pressureTopThird &&
        gainGbp >= cold.gainTopThirdGbp
      ) {
        actFirst++;
      }
    }
    expect(Math.abs(actFirst - cold.counts.actFirst)).toBeLessThanOrEqual(5);
  });

  it('stays lightweight in gzipped download size alongside 296 English LAs', () => {
    expect(condMeta.englandLAConditions).toHaveLength(296);
    const gz =
      zlib.gzipSync(condBuf).length +
      zlib.gzipSync(fs.readFileSync(path.resolve('public', 'data', 'conditions-en.json'))).length;
    expect(gz).toBeLessThan(450 * 1024);
  });

  it('verifies actions.json excludes ECO4, includes Warm Homes Local Grant, and records lastChecked', () => {
    const actionsPath = path.resolve('public', 'data', 'actions.json');
    const raw = fs.readFileSync(actionsPath, 'utf8');
    expect(raw).not.toMatch(/ECO4/i);
    const parsed = JSON.parse(raw) as {
      lastChecked: string;
      rules: Array<{
        id: string;
        lastChecked: string;
        sourceUrl: string;
        supportingQuote: string;
        action: string;
        tradeOff: string;
        whoCanAct: string;
      }>;
    };
    expect(parsed.lastChecked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(parsed.rules.length).toBe(6);
    const warmHomes = parsed.rules.find((r) => r.id === 'cold_homes_act_first');
    expect(warmHomes?.sourceUrl).toBe('https://www.gov.uk/government/publications/warm-homes-local-grant');
    for (const rule of parsed.rules) {
      expect(rule.lastChecked).toBe(parsed.lastChecked);
      expect(rule.sourceUrl).toMatch(/^https:\/\//);
      expect(rule.supportingQuote.length).toBeGreaterThan(25);
      expect(rule.action.length).toBeGreaterThan(20);
      expect(rule.tradeOff.length).toBeGreaterThan(20);
      expect(rule.whoCanAct.length).toBeGreaterThan(5);
    }
  });
});
