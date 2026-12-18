// Pure aggregation: results -> per-variant summary -> baseline/candidate comparison.

export function summarize(results, config) {
  const variants = (config.variants || []).map((v) => v.id);
  const tasks = (config.tasks || []).map((t) => t.id);
  const out = {};
  for (const vid of variants) {
    const rows = results.filter((r) => r.variantId === vid);
    const passed = rows.filter((r) => r.passed).length;
    const durs = rows.map((r) => r.durationMs).filter((n) => typeof n === 'number');
    const tokenRows = rows.filter((r) => r.tokens && typeof r.tokens === 'object');
    const tokens = tokenRows.length
      ? tokenRows.reduce((a, r) => ({
          input: a.input + (Number(r.tokens.input) || 0),
          output: a.output + (Number(r.tokens.output) || 0),
        }), { input: 0, output: 0 })
      : null;
    const perTask = {};
    for (const tid of tasks) {
      const tr = rows.filter((r) => r.taskId === tid);
      perTask[tid] = { passed: tr.filter((r) => r.passed).length, total: tr.length };
    }
    out[vid] = {
      variantId: vid,
      total: rows.length,
      passed,
      passRate: rows.length ? passed / rows.length : 0,
      avgDurationMs: durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : null,
      tokens,
      perTask,
    };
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
