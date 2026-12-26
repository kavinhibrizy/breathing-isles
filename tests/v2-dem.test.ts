import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DemMeta } from '../src/lib/demCodec';

describe('Copernicus DEM 3D diorama assets (Part 2)', () => {
  it('provides valid 1024-wide height, normal/hillshade and coast PNGs under 2 MB total', () => {
    const dataDir = path.resolve('public/data');
    const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'dem-uk.json'), 'utf8')) as DemMeta;

    expect(meta.version).toBe(2);
    expect(meta.width).toBeGreaterThanOrEqual(960);
    expect(meta.verticalExaggeration).toBe(7);
    expect(meta.source).toContain('Copernicus DEM GLO-30');
    expect(meta.credit).toContain('DLR');
    expect(meta.ukLandPixels).toBeGreaterThan(200_000);
    expect(meta.irelandLandPixels).toBeGreaterThan(50_000);
    expect(meta.ukBounds.maxX).toBeGreaterThan(meta.ukBounds.minX);
    expect(meta.ukBounds.maxZ).toBeGreaterThan(meta.ukBounds.minZ);
    expect(meta.cities.length).toBeGreaterThanOrEqual(7);

    const pngMagic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    let totalBytes = 0;
    for (const rel of [meta.files.height, meta.files.relief, meta.files.coast]) {
      const fullPath = path.join(path.resolve('public'), rel.replace(/^\//, ''));
      expect(fs.existsSync(fullPath)).toBe(true);
      const buf = fs.readFileSync(fullPath);
      expect(buf.subarray(0, 8).equals(pngMagic)).toBe(true);
      totalBytes += buf.length;
    }

    // Strict 2 MB total diorama asset budget (including MIT Three.js waternormals.jpg)
    const waterNormalsPath = path.join(path.resolve('public'), 'textures', 'waternormals.jpg');
    expect(fs.existsSync(waterNormalsPath)).toBe(true);
    totalBytes += fs.statSync(waterNormalsPath).size;
    expect(totalBytes).toBeLessThan(2 * 1024 * 1024);
  });
});
