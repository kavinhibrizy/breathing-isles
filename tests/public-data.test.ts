import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { feature } from 'topojson-client';
import type * as TopoJSON from 'topojson-specification';
import {
  VALUE_COLUMNS,
  createUKTransverseMercator,
  decodeAreasBinary,
  decodeColumnValues,
  projectLonLatToNormalized,
  type AreasMeta,
} from '../src/lib/areasCodec';

describe('Public binary & metadata integrity (no raw files required)', () => {
  const metaPath = path.resolve('public', 'data', 'meta.json');
  const namesPath = path.resolve('public', 'data', 'names.json');
  const binPath = path.resolve('public', 'data', 'areas.bin');
  const coastPath = path.resolve('public', 'data', 'coastline.topojson');

  const contoursPath = path.resolve('public', 'data', 'coastal-contours.json');

  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as AreasMeta;
  const names = JSON.parse(fs.readFileSync(namesPath, 'utf8')) as string[];
  const binBuffer = fs.readFileSync(binPath);
  const arrayBuffer = binBuffer.buffer.slice(
    binBuffer.byteOffset,
    binBuffer.byteOffset + binBuffer.byteLength
  );
  const decoded = decodeAreasBinary(arrayBuffer, meta);

  it('contains all 46,428 areas, confirmed units, and reconciled CB7 temporal series', () => {
    expect(decoded.count).toBe(46428);
    expect(meta.modelledCount).toBe(46426);
    expect(meta.codes).toHaveLength(46428);
    expect(names).toHaveLength(46428);
    expect(meta.columns.map((c) => c.key)).toEqual([...VALUE_COLUMNS]);
    expect(meta.unitConfirmed).toBe(true);
    expect(meta.unit).toBe('£ million');
    expect(meta.unitPerPerson).toBe('£');
    expect('names' in meta).toBe(false);
    expect(meta.nationalTemporal.years).toHaveLength(26);
    expect(meta.nationalTemporal.years[0]).toBe(2025);
    expect(meta.nationalTemporal.years[25]).toBe(2050);

    // Reconcile CB7 annual series totals against Level 1 column totals
    for (const col of meta.columns) {
      const seriesSum = meta.nationalTemporal.seriesTotalMillions[col.key].reduce(
        (s, v) => s + v,
        0
      );
      expect(Math.abs(seriesSum - col.total)).toBeLessThan(1e-4);
    }

    // Separate clipping per category & per view; excess_heat held above near-zero floor
    const heat = meta.columns.find((c) => c.key === 'excess_heat')!;
    expect(heat.isNearZero).toBe(true);
    expect(heat.displayClipPerArea).toBeGreaterThanOrEqual(0.05);
    expect(heat.displayClipPerPersonGbp).toBeGreaterThanOrEqual(30);
  });

  it('marks N20001080 and N20001366 strictly as No data (hasData=0, decoded NaN, never zero)', () => {
    expect(meta.joins.noDataAreaCodes).toEqual(['N20001080', 'N20001366']);
    const idxMap = new Map(meta.codes.map((c, i) => [c, i]));
    const noDataIndices = ['N20001080', 'N20001366'].map((c) => idxMap.get(c)!);

    for (const idx of noDataIndices) {
      expect(decoded.hasData[idx]).toBe(0);
    }

    for (let colIdx = 0; colIdx < VALUE_COLUMNS.length; colIdx++) {
      const vals = decodeColumnValues(decoded, meta, colIdx);
      for (const idx of noDataIndices) {
        expect(Number.isNaN(vals[idx])).toBe(true);
      }
    }
  });

  it('keeps all normalised coordinates inside [-1, 1] with accurate UK geographic orientation', () => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let nonFinite = 0;

    for (let i = 0; i < decoded.count; i++) {
      const x = decoded.xNorm[i];
      const z = decoded.zNorm[i];
      if (!Number.isFinite(x) || !Number.isFinite(z)) {
        nonFinite++;
        continue;
      }
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    expect(nonFinite).toBe(0);
    expect(minX).toBeGreaterThanOrEqual(-1.0001);
    expect(maxX).toBeLessThanOrEqual(1.0001);
    expect(minZ).toBeGreaterThanOrEqual(-1.0001);
    expect(maxZ).toBeLessThanOrEqual(1.0001);

    const projection = createUKTransverseMercator();
    const [, zNorth] = projectLonLatToNormalized(-3.07, 58.64, projection, meta.projection);
    const [, zSouth] = projectLonLatToNormalized(-5.71, 50.07, projection, meta.projection);
    const [xEast] = projectLonLatToNormalized(1.76, 52.48, projection, meta.projection);
    const [xWest] = projectLonLatToNormalized(-5.93, 54.6, projection, meta.projection);

    expect(zNorth).toBeLessThan(zSouth);
    expect(xEast).toBeGreaterThan(xWest);
  });

  it('retains 100% official metadata joins and consistent per-person metrics', () => {
    expect(meta.joins.namesMatched).toBe(46428);
    expect(meta.joins.laMatched).toBe(46428);
    expect(meta.joins.populationMatched).toBe(46428);
    expect(meta.joins.populationZeroCount).toBe(3);

    for (const c of meta.countries) {
      expect(c.population).toBeGreaterThan(0);
      expect(c.perPersonWeightedMean).toBeCloseTo(c.totalSum / c.population, 10);
    }
  });

  it('verifies both headline claims ("Most places gain overall" and "Almost all spend longer travelling")', () => {
    const sumIdx = VALUE_COLUMNS.indexOf('sum');
    const hassleIdx = VALUE_COLUMNS.indexOf('hassle_costs');
    const sumVals = decodeColumnValues(decoded, meta, sumIdx);
    const hassleVals = decodeColumnValues(decoded, meta, hassleIdx);

    let sumPos = 0;
    let sumNeg = 0;
    let hassleNeg = 0;
    let hasslePos = 0;
    let modelled = 0;

    for (let i = 0; i < decoded.count; i++) {
      if (decoded.hasData[i] !== 1) continue;
      modelled++;
      if (sumVals[i] > 0) sumPos++;
      else if (sumVals[i] < 0) sumNeg++;
      if (hassleVals[i] < 0) hassleNeg++;
      else if (hassleVals[i] > 0) hasslePos++;
    }

    expect(modelled).toBe(46426);
    expect(sumNeg).toBe(177);
    expect(sumPos).toBe(46246);
    expect(sumPos / modelled).toBeGreaterThan(0.99);
    expect(hassleNeg).toBe(46423);
    expect(hasslePos).toBe(0);
    expect(hassleNeg / modelled).toBeGreaterThan(0.999);
  });

  it('produces valid coastline TopoJSON and coastal offset contours within the 1.5 MB initial compressed budget', () => {
    const topo = JSON.parse(fs.readFileSync(coastPath, 'utf8')) as TopoJSON.Topology;
    expect(topo.type).toBe('Topology');
    const countries = feature(topo, topo.objects.countries);
    expect(countries.type).toBe('FeatureCollection');
    if (countries.type === 'FeatureCollection') {
      expect(countries.features.length).toBe(4);
    }

    const contours = JSON.parse(fs.readFileSync(contoursPath, 'utf8')) as {
      levels: Array<{ offset: number; segments: number[] }>;
    };
    expect(contours.levels.length).toBe(3);
    for (const lv of contours.levels) {
      expect(lv.segments.length).toBeGreaterThan(40);
      expect(lv.segments.length % 4).toBe(0);
    }

    const gzInitial =
      zlib.gzipSync(binBuffer).length +
      zlib.gzipSync(fs.readFileSync(metaPath)).length +
      zlib.gzipSync(fs.readFileSync(coastPath)).length +
      zlib.gzipSync(fs.readFileSync(contoursPath)).length;

    expect(gzInitial).toBeLessThan(1.5 * 1024 * 1024);
  });
});
