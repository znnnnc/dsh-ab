import assert from 'node:assert/strict';
import { formatBytes } from './format.js';

const cases = [
  ['zero', 0, '0 B'],
  ['one byte', 1, '1 B'],
  ['below one KiB', 1023, '1023 B'],
  ['exactly one KiB keeps one decimal', 1024, '1.0 KiB'],
  ['one and a half KiB', 1536, '1.5 KiB'],
  ['one MiB', 1024 ** 2, '1.0 MiB'],
  ['rounds to one decimal', 123456789, '117.7 MiB'],
  ['one GiB', 1024 ** 3, '1.0 GiB'],
  ['one TiB', 1024 ** 4, '1.0 TiB'],
  ['stays in TiB above 1024 TiB', 2 * 1024 ** 4, '2.0 TiB'],
];

let failed = 0;
for (const [name, input, expected] of cases) {
  let actual;
  try {
    actual = formatBytes(input);
  } catch (e) {
    failed++;
    console.error(`FAIL: ${name} (threw ${e && e.message ? e.message : e})`);
    continue;
  }
  if (actual !== expected) {
    failed++;
    console.error(`FAIL: ${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
  let threw = false;
  try {
    formatBytes(bad);
  } catch (e) {
    threw = e instanceof RangeError;
  }
  if (!threw) {
    failed++;
    console.error(`FAIL: ${String(bad)} should throw RangeError`);
  }
}

if (failed) {
  console.error(`${failed}/${cases.length + 3} cases failed`);
  process.exit(1);
}
console.log(`all ${cases.length + 3} cases passed`);
