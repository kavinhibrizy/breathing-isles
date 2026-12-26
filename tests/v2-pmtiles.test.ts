import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PMTiles, TileType, Compression, type Source } from 'pmtiles';

describe('UK vector boundaries PMTiles integrity', () => {
  const pmPath = path.resolve('public', 'data', 'areas.pmtiles');

  it('produces a valid clustered PMTiles v3 MVT archive covering UK cities', async () => {
    expect(fs.existsSync(pmPath)).toBe(true);
    const stat = fs.statSync(pmPath);
    expect(stat.size).toBeGreaterThan(500 * 1024);
    expect(stat.size).toBeLessThan(45 * 1024 * 1024);

    const fileBuf = fs.readFileSync(pmPath);
    const src: Source = {
      getKey: () => pmPath,
      getBytes: async (offset, length) => {
        const slice = fileBuf.subarray(offset, offset + length);
        return {
          data: slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength),
        };
      },
    };

    const archive = new PMTiles(src);
    const header = await archive.getHeader();
    expect(header.specVersion).toBe(3);
    expect(header.tileType).toBe(TileType.Mvt);
    expect(header.tileCompression).toBe(Compression.Gzip);
    expect(header.minZoom).toBe(3);
    expect(header.maxZoom).toBe(10);
    expect(header.numAddressedTiles).toBeGreaterThan(800);

    // Verify major UK urban tiles exist and decode non-empty (London, Manchester, Glasgow, Belfast)
    const checks: Array<[number, number, number]> = [
      [3, 3, 2], // Mobile UK full-extent overview
      [5, 15, 10], // UK overview
      [10, 511, 340], // London
      [10, 505, 331], // Manchester
      [10, 499, 319], // Glasgow
      [10, 495, 326], // Belfast
    ];
    for (const [z, x, y] of checks) {
      const tile = await archive.getZxy(z, x, y);
      expect(tile?.data.byteLength ?? 0).toBeGreaterThan(100);
    }
  });
});
