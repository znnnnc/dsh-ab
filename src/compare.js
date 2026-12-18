// Pure aggregation: results -> per-variant summary -> baseline/candidate comparison.

import { estimateCost } from './usage.js';

export function summarize(results, config) {
  const variants = (config.variants || []).map((v) => v.id);
  const tasks = (config.tasks || []).map((t) => t.id);
  const out = {};
  for (const vid of variants) {
    const rows = results.filter((r) => r.variantId === vid);
    const passed = rows.filter((r) => r.passed).length;
    const durs = rows.map((r) => r.durationMs).filter((n) => typeof n === 'number');
    const tokenRows = rows.filter((r) => r.tokens && typeof r.tokens === 'object');
    let tokens = null;
    if (tokenRows.length) {
      const acc = { input: 0, output: 0, cacheHit: 0, cacheMiss: 0, total: 0, turns: 0 };
      for (const r of tokenRows) {
        acc.input += Number(r.tokens.input) || 0;
        acc.output += Number(r.tokens.output) || 0;
        acc.cacheHit += Number(r.tokens.cacheHit) || 0;
        acc.cacheMiss += Number(r.tokens.cacheMiss) || 0;
        acc.total += Number(r.tokens.total) || 0;
        acc.turns += Number(r.tokens.turns) || 0;
      }
      tokens = { input: acc.input, output: acc.output };
      if (acc.cacheHit) tokens.cacheHit = acc.cacheHit;
      if (acc.cacheMiss) tokens.cacheMiss = acc.cacheMiss;
      if (acc.total) tokens.total = acc.total;
      if (acc.turns) tokens.turns = acc.turns;
    }
    const perTask = {};
    for (const tid of tasks) {
      const tr = rows.filter((r) => r.taskId === tid);
      perTask[tid] = { passed: tr.filter((r) => r.passed).length, total: tr.length };
    }
    const summary = {
      variantId: vid,
      total: rows.length,
      passed,
      passRate: rows.length ? passed / rows.length : 0,
      avgDurationMs: durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : null,
      tokens,
      perTask,
    };
    if (config.pricing && tokenRows.length) {
      let cost = 0;
      let known = false;
      for (const r of tokenRows) {
        const c = estimateCost(r.tokens, config.pricing);
        if (c !== null) { cost += c; known = true; }
      }
      if (known) summary.cost = Math.round(cost * 1e6) / 1e6;
    }
    out[vid] = summary;
  }
  return out;
}

export function compare(summaries) {
  const ids = Object.keys(summaries);
  if (ids.length !== 2) throw new Error('compare needs exactly two variants');
  const [baselineId, candidateId] = ids;
  const base = summaries[baselineId];
  const cand = summaries[candidateId];
  const rate = (s) => (s.total ? s.passed / s.total : 0);
  const perTask = Object.keys(base.perTask).map((taskId) => {
    const b = base.perTask[taskId];
    const c = cand.perTask[taskId];
    const d = rate(c) - rate(b);
    return { taskId, baseline: b, candidate: c, deltaPassRate: d, change: d > 0 ? 'improved' : d < 0 ? 'regressed' : 'same' };
  });
  const deltaPassRate = cand.passRate - base.passRate;
  const winner = deltaPassRate > 0 ? 'candidate' : deltaPassRate < 0 ? 'baseline' : 'tie';
  return { baselineId, candidateId, baseline: base, candidate: cand, perTask, deltaPassRate, winner };
}
