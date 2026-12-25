import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { describe, expect, it } from 'vitest';
import {
  CSV_TO_COLUMN_KEY,
  VALUE_COLUMNS,
  decodeAreasBinary,
  decodeColumnValues,
  type AreasMeta,
  type ValueColumnKey,
} from '../src/lib/areasCodec';

const officialCsvPath = path.resolve('data-raw', 'official', 'CB7_Model_Run_07_25.csv');
const hasRawFiles = fs.existsSync(officialCsvPath);

describe.skipIf(!hasRawFiles)('Local-only raw CO-BENS reconciliation', () => {
  it(
    'decodes every modelled area and category within Int16 quantisation tolerance',
    async () => {
      const meta = JSON.parse(
        fs.readFileSync(path.resolve('public', 'data', 'meta.json'), 'utf8')
      ) as AreasMeta;
      const binBuf = fs.readFileSync(path.resolve('public', 'data', 'areas.bin'));
      const ab = binBuf.buffer.slice(binBuf.byteOffset, binBuf.byteOffset + binBuf.byteLength);
      const decoded = decodeAreasBinary(ab, meta);

      const codeToIdx = new Map(meta.codes.map((c, i) => [c, i]));
      const decodedCols = VALUE_COLUMNS.map((_, colIdx) =>
        decodeColumnValues(decoded, meta, colIdx)
      );
      const colKeyToIdx = new Map<ValueColumnKey, number>(
        VALUE_COLUMNS.map((k, idx) => [k, idx])
      );

      const rl = readline.createInterface({
        input: fs.createReadStream(officialCsvPath, 'utf8'),
        crlfDelay: Infinity,
      });

      let lineNum = 0;
      let checkedRows = 0;
      let maxErr = 0;
      for await (const line of rl) {
        if (lineNum === 0) {
          lineNum++;
          continue;
        }
        lineNum++;
        if (!line) continue;
        const cols = line.split(',');
        const code = cols[0].trim();
        const coben = cols[1].trim();
        const expected = Number(cols[28]);

        const areaIdx = codeToIdx.get(code);
        if (areaIdx === undefined) {
          throw new Error(`Missing code ${code} in meta.codes`);
        }
        const colKey = CSV_TO_COLUMN_KEY[coben];
        const colIdx = colKeyToIdx.get(colKey)!;
        const tol = meta.columns[colIdx].scale * 0.5 + 1e-10;
        const actual = decodedCols[colIdx][areaIdx];
        const err = Math.abs(actual - expected);

        if (err > tol) {
          throw new Error(`Tolerance exceeded at ${code}/${colKey}: actual=${actual}, expected=${expected}, err=${err}, tol=${tol}`);
        }
        if (err > maxErr) maxErr = err;
        if (expected === 0 && actual !== 0) {
          throw new Error(`Zero preservation failed at ${code}/${colKey}: actual=${actual}`);
        }
        if (expected < 0 && !(actual < 0)) {
          throw new Error(`Negative sign lost at ${code}/${colKey}: actual=${actual}, expected=${expected}`);
        }
        if (expected > 0 && !(actual > 0)) {
          throw new Error(`Positive sign lost at ${code}/${colKey}: actual=${actual}, expected=${expected}`);
        }
        checkedRows++;
      }

      expect(checkedRows).toBe(46426 * 12);
      expect(maxErr).toBeGreaterThanOrEqual(0);
    },
    30_000
  );
});
