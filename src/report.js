// Terminal table + self-contained single-file HTML comparison card.
// All renderers accept 2 or more variants (variants[0] is the baseline; `candidate`
// is the strongest challenger, so two-variant output stays unchanged).

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const pct = (r) => `${Math.round((Number(r) || 0) * 100)}%`;
const pad = (s, n) => { s = String(s); return s.length >= n ? s : s + ' '.repeat(n - s.length); };
const hasCost = (cmp) => variantSummaries(cmp).some((s) => s.cost !== undefined);

const variantSummaries = (cmp) => (Array.isArray(cmp.variants) && cmp.variants.length ? cmp.variants.map((v) => v.summary) : [cmp.baseline, cmp.candidate]);
const variantIds = (cmp) => (Array.isArray(cmp.variantIds) && cmp.variantIds.length ? cmp.variantIds : [cmp.baselineId, cmp.candidateId]);
const isMulti = (cmp) => variantIds(cmp).length > 2;
function taskCount(t, id, baselineId) {
  if (t.cells && t.cells[id]) return t.cells[id];
  return id === baselineId ? t.baseline : t.candidate;
}

// Adapter / model shown per variant; anything unknown is rendered as "-".
function metaFor(meta, id) {
  const m = meta && meta.variants && meta.variants[id];
  const adapter = m && m.adapter ? String(m.adapter) : '-';
  const model = m && m.model ? String(m.model) : '-';
  return { adapter, model };
}

const tokenText = (s) => {
  if (!s.tokens) return '-';
  let t = `${s.tokens.input}/${s.tokens.output}`;
  if (s.tokens.cacheHit) t += ` (cache ${s.tokens.cacheHit})`;
  return t;
};
const costText = (s, currency) => (s.cost === null || s.cost === undefined ? '-' : `${Number(s.cost).toFixed(4)} ${currency || ''}`.trim());

const mdCell = (s) => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

// Heuristic wording for the paired per-task statistics (see compare.computeStats).
export function statsLine(stats, lang = 'zh') {
  if (!stats) return '';
  const d = Math.round((Number(stats.meanDelta) || 0) * 100);
  const dText = `${d > 0 ? '+' : ''}${d} pts`;
  if (stats.verdict === 'insufficient') {
    const why = stats.trials < 2
      ? `trials=${stats.trials}（每道题仅跑 ${stats.trials} 次）`
      : `仅 ${stats.tasks} 道题`;
    if (lang === 'en') {
      return stats.trials < 2
        ? `Stats: trials=${stats.trials} (one run per task) → sample too small to tell whether a gap is stable; set trials >= 3 and add more tasks.`
        : `Stats: only ${stats.tasks} task → sample too small to estimate variance; add more tasks.`;
    }
    return `统计提示：${why} → 样本不足，无法判断差异是否稳定；建议 trials ≥ 3 且多道题。`;
  }
  const sd = Math.round(stats.sd * 100);
  const zText = Number.isFinite(stats.z) ? `z=${stats.z.toFixed(2)}` : 'z=∞';
  const sig = stats.verdict === 'significant';
  if (lang === 'en') {
    return `Stats: trials=${stats.trials}, tasks=${stats.tasks}, mean Δ ${dText}, sd ${sd} pts, ${zText} → ${sig ? 'unlikely to be pure noise (heuristic, not a formal test)' : 'not significant (could be noise; heuristic, not a formal test)'}`;
  }
  return `统计提示：trials=${stats.trials}, tasks=${stats.tasks}, 平均差 ${dText}, sd ${sd} pts, ${zText} → ${sig ? '差异较可能不是偶然（启发式，非严格检验）' : '差异不显著（可能是偶然；启发式，非严格检验）'}`;
}

function verdictWords(cmp) {
  const d = Math.round(cmp.deltaPassRate * 100);
  const sign = d > 0 ? '+' : '';
  if (cmp.winner === 'candidate') return `${cmp.candidateId} wins (${sign}${d} pts)`;
  if (cmp.winner === 'baseline') return `${cmp.baselineId} wins (${sign}${d} pts)`;
  return 'tie (0 pts)';
}

function headerLine(cmp) {
  const ids = variantIds(cmp);
  if (ids.length === 2) return `A/B result: ${cmp.baselineId} (baseline) vs ${cmp.candidateId} (candidate)`;
  return `A/B result: ${cmp.baselineId} (baseline) vs ${ids.slice(1).map((id) => `${id} (challenger)`).join(', ')}`;
}

// GitHub-flavored markdown card, meant for PR comments / CI job summaries.
export function renderMarkdown(cmp, meta = {}) {
  const currency = meta.currency || '';
  const ids = variantIds(cmp);
  const lines = [];
  lines.push(`### dsh-ab · A/B result: ${ids.map((id) => '`' + mdCell(id) + '`').join(' vs ')}`);
  lines.push('');
  lines.push(`| variant | pass | avg ms | tokens in/out | adapter | model |${hasCost(cmp) ? ' est. cost |' : ''}`);
  lines.push(`| --- | --- | --- | --- | --- | --- |${hasCost(cmp) ? ' --- |' : ''}`);
  for (const s of variantSummaries(cmp)) {
    const pass = `${s.passed}/${s.total} (${pct(s.passRate)})`;
    const ms = s.avgDurationMs === null ? '-' : String(s.avgDurationMs);
    const mm = metaFor(meta, s.variantId);
    const cost = hasCost(cmp) ? ` ${costText(s, currency)} |` : '';
    lines.push(`| \`${mdCell(s.variantId)}\` | ${pass} | ${ms} | ${mdCell(tokenText(s))} | ${mdCell(mm.adapter)} | ${mdCell(mm.model)} |${cost}`);
  }
  lines.push('');
  lines.push(`| task | ${ids.map((id) => '`' + mdCell(id) + '`').join(' | ')} | change |`);
  lines.push(`| --- | ${ids.map(() => '---').join(' | ')} | --- |`);
  for (const t of cmp.perTask) {
    const label = t.change === 'improved' ? 'improved' : t.change === 'regressed' ? 'regressed' : 'same';
    const cells = ids.map((id) => { const c = taskCount(t, id, cmp.baselineId); return `${c.passed}/${c.total}`; });
    lines.push(`| \`${mdCell(t.taskId)}\` | ${cells.join(' | ')} | ${label} |`);
  }
  lines.push('');
  lines.push(`**RESULT: ${verdictWords(cmp)}**`);
  const st = statsLine(cmp.stats);
  if (st) lines.push('', `> ${mdCell(st)}`);
  if (meta.generatedAt) lines.push('', `<sub>generated by dsh-ab at ${mdCell(new Date(meta.generatedAt).toISOString())} — local tool, no data uploaded</sub>`);
  return lines.join('\n') + '\n';
}

export function formatText(cmp, meta = {}) {
  const currency = meta.currency || '';
  const ids = variantIds(cmp);
  const colW = Math.max(12, ...ids.map((id) => String(id).length + 2));
  const lines = [];
  lines.push(headerLine(cmp));
  lines.push('');
  lines.push(`${pad('variant', 14)} ${pad('pass', 16)} ${pad('avg ms', 10)} ${pad('tokens in/out', 26)}${pad('adapter', 10)}${pad('model', 16)}${hasCost(cmp) ? ' cost' : ''}`.replace(/\s+$/, ''));
  for (const s of variantSummaries(cmp)) {
    const pass = `${s.passed}/${s.total} (${pct(s.passRate)})`;
    const ms = s.avgDurationMs === null ? '-' : String(s.avgDurationMs);
    const mm = metaFor(meta, s.variantId);
    lines.push(`${pad(s.variantId, 14)} ${pad(pass, 16)} ${pad(ms, 10)} ${pad(tokenText(s), 26)}${pad(mm.adapter, 10)}${pad(mm.model, 16)}${hasCost(cmp) ? costText(s, currency) : ''}`.replace(/\s+$/, ''));
  }
  lines.push('');
  lines.push(`${pad('task', 20)} ${ids.map((id) => pad(id, colW)).join(' ')} change`);
  for (const t of cmp.perTask) {
    const label = t.change === 'improved' ? 'improved' : t.change === 'regressed' ? 'REGRESSED' : 'same';
    const cells = ids.map((id) => { const c = taskCount(t, id, cmp.baselineId); return `${c.passed}/${c.total}`; });
    lines.push(`${pad(t.taskId, 20)} ${cells.map((c) => pad(c, colW)).join(' ')} ${label}`);
  }
  lines.push('');
  const verdict = verdictWords(cmp);
  lines.push(`RESULT: ${verdict}`);
  const st = statsLine(cmp.stats);
  if (st) lines.push(st);
  return lines.join('\n');
}

export function renderHtml(cmp, meta = {}) {
  const e = escapeHtml;
  const ids = variantIds(cmp);
  const summaries = variantSummaries(cmp);
  const multi = isMulti(cmp);
  const b = cmp.baseline;
  const c = cmp.candidate;
  const d = Math.round(cmp.deltaPassRate * 100);
  const dCls = d > 0 ? 'good' : d < 0 ? 'bad' : 'flat';
  const verdict = cmp.winner === 'candidate'
    ? (multi ? `${cmp.candidateId} 最好（相对 ${cmp.baselineId} 更好）` : 'candidate 更好')
    : cmp.winner === 'baseline'
      ? (multi ? `${cmp.baselineId} 仍然最好` : 'baseline 更好')
      : '持平';
  const firstOther = (t) => (t.cells && cmp.candidateId in t.cells ? t.cells[cmp.candidateId] : t.candidate);
  const rows = cmp.perTask.map((t) => {
    const cc = firstOther(t);
    const dd = Math.round((cc.deltaPassRate !== undefined ? cc.deltaPassRate : t.deltaPassRate) * 100);
    const change = cc.change !== undefined ? cc.change : t.change;
    const label = change === 'improved' ? '变好' : change === 'regressed' ? '变差' : '持平';
    const cls = change === 'improved' ? 'good' : change === 'regressed' ? 'bad' : 'flat';
    const cells = ids.map((id) => { const x = taskCount(t, id, cmp.baselineId); return `<td>${x.passed}/${x.total}</td>`; }).join('');
    return `<tr><td class="task">${e(t.taskId)}</td>${cells}<td class="${cls}">${label}</td></tr>`;
  }).join('\n');
  const ms = (s) => (s.avgDurationMs === null ? '—' : `${s.avgDurationMs} ms`);
  const tk = (s) => (s.tokens ? `${s.tokens.input} / ${s.tokens.output}` + (s.tokens.cacheHit ? ` · cache ${s.tokens.cacheHit}` : '') : '—');
  const currency = meta.currency || '';
  const showCost = hasCost(cmp);
  const costCell = (s) => (s.cost === null || s.cost === undefined ? '—' : `${Number(s.cost).toFixed(4)}${currency ? ' ' + e(currency) : ''}`);
  const costTh = showCost ? '<th>估算成本</th>' : '';
  const costTd = (s) => (showCost ? `<td>${costCell(s)}</td>` : '');
  const generated = meta.generatedAt ? new Date(meta.generatedAt).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '';
  const metrics = summaries.map((s) => `<div class="metric"><div class="k">${e(s.variantId)} · 通过率</div><div class="v">${e(pct(s.passRate))}</div><div class="n">${s.passed}/${s.total} 次通过</div></div>`).join('\n    ');
  const bodyRows = summaries.map((s) => {
    const mm = metaFor(meta, s.variantId);
    return `<tr><td class="task">${e(s.variantId)}</td><td>${e(ms(s))}</td><td>${e(tk(s))}</td><td>${e(mm.adapter)}</td><td>${e(mm.model)}</td>${costTd(s)}</tr>`;
  }).join('\n      ');
  const taskHead = ids.map((id) => `<th>${e(id)}</th>`).join('');
  const subLine = multi
    ? `${e(cmp.baselineId)} (baseline) · ${ids.slice(1).map((id) => e(id)).join(' · ')} (challengers)`
    : `${e(cmp.baselineId)} (baseline) → ${e(cmp.candidateId)} (candidate)`;
  const deltaLabel = multi ? '最佳 challenger − baseline' : '通过率变化';
  const verdictLine = multi
    ? `结论：${e(verdict)}${d !== 0 ? `（${e(cmp.candidateId)} 相对 ${e(cmp.baselineId)} 通过率 ${d > 0 ? '+' : ''}${d} pts）` : ''}`
    : `结论：${e(verdict)}${d !== 0 ? `（通过率 ${d > 0 ? '+' : ''}${d} pts）` : ''}`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>dsh-ab 对比卡 · ${ids.map((id) => e(id)).join(' vs ')}</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;padding:24px;background:#0d1117;color:#e6edf3;font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.card{max-width:760px;margin:0 auto;background:#161b22;border:1px solid #30363d;border-radius:14px;padding:24px}
h1{font-size:18px;margin:0 0 2px}
.sub{color:#8b949e;font-size:13px;margin-bottom:18px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:16px}
.metric{background:#0d1117;border:1px solid #30363d;border-radius:10px;padding:12px 14px}
.metric .k{color:#8b949e;font-size:12px}
.metric .v{font-size:26px;font-weight:700;margin-top:2px}
.metric .n{color:#8b949e;font-size:12px}
.good{color:#3fb950}.bad{color:#f85149}.flat{color:#d29922}
table{width:100%;border-collapse:collapse;font-size:14px;margin:6px 0 14px}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #30363d}
th{color:#8b949e;font-weight:500;font-size:12px}
td.task{font-family:ui-monospace,Consolas,monospace}
.verdict{font-size:15px;font-weight:600;padding:10px 12px;border-radius:8px;background:#0d1117;border:1px solid #30363d;margin-bottom:12px}
.stats{font-size:13px;color:#8b949e;padding:8px 12px;border:1px dashed #30363d;border-radius:8px;margin-bottom:12px}
.foot{color:#8b949e;font-size:12px;border-top:1px solid #30363d;padding-top:12px}
</style>
</head>
<body>
<div class="card">
  <h1>dsh-ab · A/B 对比卡</h1>
  <div class="sub">${subLine}</div>
  <div class="grid">
    ${metrics}
    <div class="metric"><div class="k">${deltaLabel}</div><div class="v ${dCls}">${d > 0 ? '+' : ''}${d} pts</div><div class="n">${e(verdict)}</div></div>
  </div>
  <table>
    <thead><tr><th>task</th>${taskHead}<th>结论</th></tr></thead>
    <tbody>
${rows}
    </tbody>
  </table>
  <table>
    <thead><tr><th>variant</th><th>平均耗时</th><th>tokens (in / out)</th><th>适配器</th><th>模型</th>${costTh}</tr></thead>
    <tbody>
      ${bodyRows}
    </tbody>
  </table>
  <div class="verdict">${verdictLine}</div>
  ${cmp.stats ? `<div class="stats">${e(statsLine(cmp.stats))}</div>` : ''}
  <div class="foot">本地生成，无数据上传${generated ? ' · ' + e(generated) : ''} · 单文件报告，可离线打开</div>
</div>
</body>
</html>
`;
}
