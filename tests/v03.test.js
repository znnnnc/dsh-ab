import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { summarize, compare, computeStats } from '../src/compare.js';
import { formatText, renderHtml, renderMarkdown, statsLine } from '../src/report.js';
import { extractSessionId, createDshAdapter } from '../src/adapters/dsh.js';
import { runAb } from '../src/runner.js';

const mk = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
const clean = (p) => fs.rmSync(p, { recursive: true, force: true });

const variants = [{ id: 'baseline' }, { id: 'candidate' }];
const tasks = [{ id: 't1' }, { id: 't2' }];
const row = (taskId, variantId, passed, durationMs = 100, tokens = null) => ({ taskId, variantId, passed, durationMs, tokens });

test('computeStats: trials=1 is flagged as insufficient sample', () => {
  const cmp = compare(summarize([
    row('t1', 'baseline', false), row('t2', 'baseline', true),
    row('t1', 'candidate', true), row('t2', 'candidate', true),
  ], { variants, tasks }));
  assert.equal(cmp.stats.trials, 1);
  assert.equal(cmp.stats.tasks, 2);
  assert.equal(cmp.stats.verdict, 'insufficient');
  assert.match(statsLine(cmp.stats), /trials=1/);
  assert.match(statsLine(cmp.stats), /样本不足/);
  assert.match(statsLine(cmp.stats, 'en'), /sample too small/);
  assert.match(formatText(cmp), /统计提示：trials=1/);
  assert.match(renderHtml(cmp), /class="stats"/);
});

const trials = (spec) => {
  // spec: { taskId: [baselinePassed, candidatePassed, trials] }
  const results = [];
  for (const [taskId, [b, c, n]] of Object.entries(spec)) {
    for (let i = 0; i < n; i++) {
      results.push(row(taskId, 'baseline', i < b));
      results.push(row(taskId, 'candidate', i < c));
    }
  }
  return summarize(results, { variants, tasks: Object.keys(spec).map((id) => ({ id })) });
};

test('computeStats: consistent improvement across tasks and trials is significant', () => {
  const cmp = compare(trials({ t1: [0, 3, 3], t2: [0, 3, 3] }));
  assert.equal(cmp.stats.trials, 3);
  assert.equal(cmp.stats.verdict, 'significant');
  assert.equal(cmp.stats.meanDelta, 1);
  assert.equal(cmp.stats.sd, 0);
  assert.match(statsLine(cmp.stats), /差异较可能不是偶然/);
  assert.match(statsLine(cmp.stats, 'en'), /unlikely to be pure noise/);
});

test('computeStats: mixed results with trials>1 are reported as not significant', () => {
  const cmp = compare(trials({ t1: [0, 3, 3], t2: [0, 2, 3], t3: [0, 0, 3] }));
  assert.equal(cmp.stats.trials, 3);
  assert.equal(cmp.stats.tasks, 3);
  assert.equal(cmp.stats.verdict, 'not_significant');
  assert.ok(cmp.stats.z < 1.96);
  assert.match(statsLine(cmp.stats), /差异不显著/);
});

test('computeStats: 2 of 3 tasks improved gives z=2.0, 1 of 3 gives z=1.0', () => {
  const two = computeStats([
    { baseline: { passed: 0, total: 3 }, candidate: { passed: 3, total: 3 } },
    { baseline: { passed: 0, total: 3 }, candidate: { passed: 3, total: 3 } },
    { baseline: { passed: 0, total: 3 }, candidate: { passed: 0, total: 3 } },
  ]);
  assert.ok(Math.abs(two.z - 2) < 1e-9);
  assert.equal(two.verdict, 'significant');
  const one = computeStats([
    { baseline: { passed: 0, total: 3 }, candidate: { passed: 3, total: 3 } },
    { baseline: { passed: 0, total: 3 }, candidate: { passed: 0, total: 3 } },
    { baseline: { passed: 0, total: 3 }, candidate: { passed: 0, total: 3 } },
  ]);
  assert.ok(Math.abs(one.z - 1) < 1e-9);
  assert.equal(one.verdict, 'not_significant');
});

test('renderMarkdown emits GitHub-flavored tables, verdict and stat hint', () => {
  const cmp = compare(summarize([
    row('t1', 'baseline', true, 1200, { input: 100, output: 20 }),
    row('t2', 'baseline', true, 800, { input: 50, output: 10 }),
    row('t1', 'candidate', true, 1100, { input: 120, output: 25 }),
    row('t2', 'candidate', true, 900, { input: 60, output: 12 }),
  ], { variants, tasks }));
  cmp.baseline.cost = 0.0014;
  cmp.candidate.cost = 0.0009;
  const md = renderMarkdown(cmp, { currency: 'CNY', generatedAt: '2026-12-19T00:00:00.000Z' });
  assert.match(md, /^### dsh-ab · A\/B result: `baseline` vs `candidate`/);
  assert.match(md, /\| variant \| pass \| avg ms \| tokens in\/out \| adapter \| model \| est\. cost \|/);
  assert.match(md, /\| `baseline` \| 2\/2 \(100%\) \| 1000 \| 150\/30 \| - \| - \| 0\.0014 CNY \|/);
  assert.match(md, /\| `candidate` \| 2\/2 \(100%\) \| 1000 \| 180\/37 \| - \| - \| 0\.0009 CNY \|/);
  assert.match(md, /\| `t1` \| 1\/1 \| 1\/1 \| same \|/);
  assert.match(md, /\*\*RESULT: tie \(0 pts\)\*\*/);
  assert.match(md, /> 统计提示：trials=1/);
  assert.match(md, /2026-12-19T00:00:00\.000Z/);
  // without cost there is no cost column
  const plainCmp = compare(summarize([row('t1', 'baseline', true), row('t1', 'candidate', true)], { variants, tasks: [{ id: 't1' }] }));
  const plain = renderMarkdown(plainCmp);
  assert.doesNotMatch(plain, /est\. cost/);
});

test('renderMarkdown escapes pipes and backticks-safe ids', () => {
  const cmp = compare(summarize([
    row('a|b', 'base|line', true), row('a|b', 'cand`id', false),
  ], { variants: [{ id: 'base|line' }, { id: 'cand`id' }], tasks: [{ id: 'a|b' }] }));
  const md = renderMarkdown(cmp);
  assert.match(md, /a\\\|b/);
  assert.match(md, /base\\\|line/);
});

test('extractSessionId reads the first projected session event', () => {
  const out = [
    JSON.stringify({ type: 'session', sessionId: 'session-abc', cwd: '/w' }),
    JSON.stringify({ type: 'final', sessionId: 'session-abc', result: 'done' }),
  ].join('\n');
  assert.equal(extractSessionId(out), 'session-abc');
  assert.equal(extractSessionId('plain text output\n'), null);
  assert.equal(extractSessionId(''), null);
});

test('dsh adapter: multi-turn passes --json, captures sessionId and resumes with --session-id', async () => {
  const install = mk('dsh-ab-fake-dsh-');
  fs.mkdirSync(path.join(install, 'lib'), { recursive: true });
  fs.mkdirSync(path.join(install, 'sessions'), { recursive: true });
  fs.writeFileSync(path.join(install, 'lib', 'bin.js'), `
const fs = require('node:fs');
const argv = process.argv.slice(2);
const idx = argv.indexOf('--profile');
const profile = argv[idx + 1];
const sidIdx = argv.indexOf('--session-id');
const sid = sidIdx >= 0 ? argv[sidIdx + 1] : null;
const json = argv.includes('--json');
const prompt = argv[argv.length - 1];
fs.appendFileSync('dsh-calls.log', JSON.stringify({ argv, json }) + '\\n');
if (json) console.log(JSON.stringify({ type: 'session', sessionId: sid || 'session-fake-1', cwd: process.cwd() }));
console.log(json ? JSON.stringify({ type: 'final', sessionId: sid || 'session-fake-1', result: 'ok' }) : 'plain answer');
`);

  const configDir = mk('dsh-ab-dsh-cfg-');
  fs.mkdirSync(path.join(configDir, 'fixtures', 't1'), { recursive: true });
  const env = {
    DSH_NODE_EXECUTABLE: process.execPath,
    DSH_INSTALL_DIR: install,
    DSH_AB_SESSIONS_DIR: path.join(install, 'sessions'),
  };
  const config = {
    adapter: { type: 'dsh', profile: 'headless' },
    trials: 1,
    timeoutMs: 30000,
    tasks: [
      { id: 'single', prompt: 'one shot', fixture: 'fixtures/t1', checks: [{ type: 'contains', path: 'dsh-calls.log', text: '"--profile","headless","one shot"' }] },
      { id: 'convo', conversation: [{ prompt: 'first turn' }, { prompt: 'second turn' }], fixture: 'fixtures/t1', checks: [
        { type: 'contains', path: 'dsh-calls.log', text: '["--profile","headless","--json","first turn"]' },
        { type: 'contains', path: 'dsh-calls.log', text: '"--session-id","session-fake-1"' },
        { type: 'contains', path: 'dsh-calls.log', text: 'second turn"]' },
      ] },
    ],
    variants: [
      { id: 'baseline', env },
      { id: 'candidate', env },
    ],
  };
  const results = await runAb({ config, configDir, adapter: createDshAdapter({ profile: 'headless' }) });
  for (const r of results) {
    assert.equal(r.exitCode, 0, `${r.taskId}: ${r.stderr}`);
    assert.equal(r.passed, true, `${r.taskId}: ${JSON.stringify(r.checks)}`);
    assert.equal(r.turns, r.taskId === 'convo' ? 2 : 1);
  }
  clean(configDir);
  clean(install);
});
