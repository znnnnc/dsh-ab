// One-off: rebuild the example HTML card from the recorded real run of examples/real-ab.
// Recorded run (trials: 1, dsh headless default model, pricing in examples/real-ab/ab.yaml):
//   no-spec   0/1 18136 ms  tokens 199/158 cache 9472
//   with-spec 1/1 25191 ms  tokens 240/94  cache 12288
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarize, compare } from '../src/compare.js';
import { renderHtml, renderMarkdown, formatText } from '../src/report.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const config = {
  pricing: { input: 2, output: 8, cacheHit: 0.5, currency: 'CNY' },
  variants: [{ id: 'no-spec' }, { id: 'with-spec' }],
  tasks: [{ id: 'csv-parser' }],
};
const results = [
  { taskId: 'csv-parser', variantId: 'no-spec', trial: 1, passed: false, durationMs: 18136, tokens: { input: 199, output: 158, cacheHit: 9472 } },
  { taskId: 'csv-parser', variantId: 'with-spec', trial: 1, passed: true, durationMs: 25191, tokens: { input: 240, output: 94, cacheHit: 12288 } },
];
const summary = summarize(results, config);
const cmp = compare(summary);
const meta = { currency: 'CNY' };
console.log(formatText(cmp, meta));
const html = renderHtml(cmp, meta);
const md = renderMarkdown(cmp, meta);
fs.writeFileSync(path.join(root, 'examples/real-ab/ab-report.html'), html, 'utf8');
fs.mkdirSync(path.join(root, 'docs/demo'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs/demo/report.html'), html, 'utf8');
fs.writeFileSync(path.join(root, 'docs/demo/report.md'), md, 'utf8');
