import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeDemBinary, type DemMeta } from '../src/lib/demCodec';

describe('Copernicus DEM GLO-30 heightmap integrity (Part 2)', () => {
  const binPath = path.resolve('public/data/dem-uk.bin');
  const metaPath = path.resolve('public/data/dem-uk.json');
  const binBuf = fs.readFileSync(binPath);
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as DemMeta;

  it('decodes cleanly under the 2 MB asset budget with UK and Ireland separated', () => {
    const ab = binBuf.buffer.slice(binBuf.byteOffset, binBuf.byteOffset + binBuf.byteLength);
    const dem = decodeDemBinary(ab);

    expect(dem.width).toBe(meta.width);
    expect(dem.height).toBe(meta.height);
    expect(meta.source).toContain('Copernicus DEM GLO-30');
    expect(meta.credit).toContain('ESA');

    // Well under 2 MB even uncompressed
    expect(binBuf.length + fs.readFileSync(metaPath).length).toBeLessThan(2 * 1024 * 1024);
    expect(zlib.gzipSync(binBuf).length).toBeLessThan(300 * 1024);

    let ukCount = 0;
    let ireCount = 0;
    let seaCount = 0;
    let maxH = 0;
    for (let i = 0; i < dem.region.length; i++) {
      const r = dem.region[i];
      if (r === 1) ukCount++;
      else if (r === 2) ireCount++;
      else seaCount++;
      if (dem.heightsM[i] > maxH) maxH = dem.heightsM[i];
    }

    expect(ukCount).toBeGreaterThan(15000);
    expect(ireCount).toBeGreaterThan(4000);
    expect(seaCount).toBeGreaterThan(50000);
    expect(maxH).toBeGreaterThan(1000);
    expect(meta.cities.length).toBe(7);
  });
});
