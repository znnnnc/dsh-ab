import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, compare } from '../src/compare.js';

const config = {
  variants: [{ id: 'baseline' }, { id: 'candidate' }],
  tasks: [{ id: 't1' }, { id: 't2' }],
};

const row = (taskId, variantId, passed, durationMs, tokens) => ({ taskId, variantId, passed, durationMs, tokens });

test('summarize computes pass rate, avg duration, tokens and per-task counts', () => {
  const results = [
    row('t1', 'baseline', true, 100, { input: 10, output: 5 }),
    row('t1', 'baseline', false, 300, { input: 20, output: 5 }),
    row('t2', 'baseline', true, 200, null),
  ];
  const s = summarize(results, config);
  assert.equal(s.baseline.total, 3);
  assert.equal(s.baseline.passed, 2);
  assert.equal(s.baseline.passRate, 2 / 3);
  assert.equal(s.baseline.avgDurationMs, 200);
  assert.deepEqual(s.baseline.tokens, { input: 30, output: 10 });
  assert.deepEqual(s.baseline.perTask.t1, { passed: 1, total: 2 });
  assert.deepEqual(s.candidate, { variantId: 'candidate', total: 0, passed: 0, passRate: 0, avgDurationMs: null, tokens: null, perTask: { t1: { passed: 0, total: 0 }, t2: { passed: 0, total: 0 } } });
});

test('compare picks the candidate when its pass rate is higher', () => {
  const results = [
    row('t1', 'baseline', false, 10, null),
    row('t2', 'baseline', false, 10, null),
    row('t1', 'candidate', true, 10, null),
    row('t2', 'candidate', false, 10, null),
  ];
  const cmp = compare(summarize(results, config));
  assert.equal(cmp.winner, 'candidate');
  assert.equal(cmp.deltaPassRate, 0.5);
  assert.equal(cmp.perTask[0].change, 'improved');
  assert.equal(cmp.perTask[1].change, 'same');
  assert.equal(cmp.baselineId, 'baseline');
  assert.equal(cmp.candidateId, 'candidate');
});

test('compare reports a regression and a tie correctly', () => {
  const reg = [
    row('t1', 'baseline', true, 10, null),
    row('t2', 'baseline', true, 10, null),
    row('t1', 'candidate', true, 10, null),
    row('t2', 'candidate', false, 10, null),
  ];
  const c1 = compare(summarize(reg, config));
  assert.equal(c1.winner, 'baseline');
  assert.equal(c1.perTask[0].change, 'same');
  assert.equal(c1.perTask[1].change, 'regressed');

  const tie = [
    row('t1', 'baseline', true, 10, null),
    row('t1', 'candidate', true, 10, null),
  ];
  const c2 = compare(summarize(tie, { variants: config.variants, tasks: [{ id: 't1' }] }));
  assert.equal(c2.winner, 'tie');
  assert.equal(c2.deltaPassRate, 0);
});

test('compare rejects anything other than two variants', () => {
  assert.throws(() => compare({ a: summarize([], { variants: [{ id: 'a' }], tasks: [] }) }), /two variants/);
});
