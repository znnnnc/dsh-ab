import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, compare } from '../src/compare.js';
import { formatText, renderHtml, escapeHtml } from '../src/report.js';

const config = {
  variants: [{ id: 'baseline' }, { id: 'candidate' }],
  tasks: [{ id: 't1' }, { id: 't2' }],
};
const results = [
  { taskId: 't1', variantId: 'baseline', passed: false, durationMs: 1200, tokens: { input: 100, output: 20 } },
  { taskId: 't2', variantId: 'baseline', passed: true, durationMs: 800, tokens: { input: 50, output: 10 } },
  { taskId: 't1', variantId: 'candidate', passed: true, durationMs: 1100, tokens: { input: 120, output: 25 } },
  { taskId: 't2', variantId: 'candidate', passed: true, durationMs: 900, tokens: { input: 60, output: 12 } },
];
const cmp = compare(summarize(results, config));

test('escapeHtml escapes all five characters', () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;');
});

test('formatText prints both variants, each task and the verdict', () => {
  const text = formatText(cmp);
  assert.match(text, /A\/B result: baseline \(baseline\) vs candidate \(candidate\)/);
  assert.match(text, /baseline\s+1\/2 \(50%\)/);
  assert.match(text, /candidate\s+2\/2 \(100%\)/);
  assert.match(text, /t1\s+0\/1\s+1\/1\s+improved/);
  assert.match(text, /t2\s+1\/1\s+1\/1\s+same/);
  assert.match(text, /RESULT: candidate wins \(\+50 pts\)/);
  assert.match(text, /150\/30/);
  assert.match(text, /180\/37/);
});

test('renderHtml produces a self-contained card with no external links', () => {
  const html = renderHtml(cmp, { generatedAt: '2026-12-19T00:00:00.000Z' });
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /50%/);
  assert.match(html, /100%/);
  assert.match(html, /\+50 pts/);
  assert.match(html, /candidate 更好/);
  assert.match(html, /<td class="task">t1<\/td><td>0\/1<\/td><td>1\/1<\/td><td class="good">变好<\/td>/);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /(?:src|href)\s*=\s*["']https?:/i);
  assert.doesNotMatch(html, /@import|url\(/i);
});

test('renderHtml escapes untrusted ids and text', () => {
  const evil = compare(summarize([
    { taskId: '<img src=x onerror=alert(1)>', variantId: 'baseline', passed: false, durationMs: 1, tokens: null },
    { taskId: '<img src=x onerror=alert(1)>', variantId: 'candidate', passed: true, durationMs: 1, tokens: null },
  ], { variants: config.variants, tasks: [{ id: '<img src=x onerror=alert(1)>' }] }));
  const html = renderHtml(evil);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(html, /<img/i);
});
