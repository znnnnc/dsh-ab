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

// Paired per-task statistics on the pass-rate difference. A heuristic, not a
// formal test: the z value is only a sanity signal for "is this gap likely noise".
export function computeStats(perTask) {
  const n = perTask.length;
  let trials = 0;
  const deltas = perTask.map((t) => {
    trials = Math.max(trials, t.baseline.total || 0, t.candidate.total || 0);
    const br = t.baseline.total ? t.baseline.passed / t.baseline.total : 0;
    const cr = t.candidate.total ? t.candidate.passed / t.candidate.total : 0;
    return cr - br;
  });
  const mean = n ? deltas.reduce((a, b) => a + b, 0) / n : 0;
  let sd = null;
  let se = null;
  let z = null;
  if (n >= 2) {
    sd = Math.sqrt(deltas.reduce((a, d) => a + (d - mean) ** 2, 0) / (n - 1));
    se = sd / Math.sqrt(n);
    if (sd === 0) z = mean === 0 ? 0 : (mean > 0 ? Infinity : -Infinity);
    else z = mean / se;
  }
  let verdict;
  if (trials < 2 || n < 2) verdict = 'insufficient';
  else if (z !== null && Math.abs(z) >= 1.96) verdict = 'significant';
  else verdict = 'not_significant';
  return { trials, tasks: n, meanDelta: mean, sd, se, z, verdict };
}

// Two or more variants: variants[0] is the baseline, every later variant is a
// challenger. `candidate` in the result is the strongest challenger (the second
// variant when there are only two), so the original two-variant shape is kept.
export function compare(summaries) {
  const ids = Object.keys(summaries);
  if (ids.length < 2) throw new Error('compare needs at least two variants (baseline first, then candidates)');
  const [baselineId, ...otherIds] = ids;
  const base = summaries[baselineId];
  const rate = (s) => (s.total ? s.passed / s.total : 0);
  let candidateId = otherIds[0];
  for (const id of otherIds) {
    if (rate(summaries[id]) > rate(summaries[candidateId])) candidateId = id;
  }
  const cand = summaries[candidateId];
  const perTask = Object.keys(base.perTask).map((taskId) => {
    const b = base.perTask[taskId];
    const c = cand.perTask[taskId];
    const d = rate(c) - rate(b);
    const cells = {};
    for (const id of ids) {
      const cell = summaries[id].perTask[taskId];
      const dd = rate(cell) - rate(b);
      cells[id] = { passed: cell.passed, total: cell.total, deltaPassRate: dd, change: dd > 0 ? 'improved' : dd < 0 ? 'regressed' : 'same' };
    }
    return { taskId, baseline: b, candidate: c, cells, deltaPassRate: d, change: d > 0 ? 'improved' : d < 0 ? 'regressed' : 'same' };
  });
  const deltaPassRate = cand.passRate - base.passRate;
  const winner = deltaPassRate > 0 ? 'candidate' : deltaPassRate < 0 ? 'baseline' : 'tie';
  const variants = ids.map((id) => {
    const s = summaries[id];
    const d = s.passRate - base.passRate;
    return { variantId: id, summary: s, deltaPassRate: d, isBaseline: id === baselineId };
  });
  return {
    baselineId,
    candidateId,
    variantIds: ids,
    variants,
    baseline: base,
    candidate: cand,
    perTask,
    deltaPassRate,
    winner,
    stats: computeStats(perTask),
  };
}
