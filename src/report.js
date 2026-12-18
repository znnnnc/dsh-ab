// Terminal table + self-contained single-file HTML comparison card.

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const pct = (r) => `${Math.round((Number(r) || 0) * 100)}%`;
const pad = (s, n) => { s = String(s); return s.length >= n ? s : s + ' '.repeat(n - s.length); };
const hasCost = (cmp) => cmp.baseline.cost !== undefined || cmp.candidate.cost !== undefined;

const tokenText = (s) => {
  if (!s.tokens) return '-';
  let t = `${s.tokens.input}/${s.tokens.output}`;
  if (s.tokens.cacheHit) t += ` (cache ${s.tokens.cacheHit})`;
  return t;
};
const costText = (s, currency) => (s.cost === null || s.cost === undefined ? '-' : `${Number(s.cost).toFixed(4)} ${currency || ''}`.trim());

export function formatText(cmp, meta = {}) {
  const currency = meta.currency || '';
  const lines = [];
  lines.push(`A/B result: ${cmp.baselineId} (baseline) vs ${cmp.candidateId} (candidate)`);
  lines.push('');
  lines.push(`${pad('variant', 14)} ${pad('pass', 16)} ${pad('avg ms', 10)} ${pad('tokens in/out', 26)}${hasCost(cmp) ? ' cost' : ''}`);
  for (const s of [cmp.baseline, cmp.candidate]) {
    const pass = `${s.passed}/${s.total} (${pct(s.passRate)})`;
    const ms = s.avgDurationMs === null ? '-' : String(s.avgDurationMs);
    lines.push(`${pad(s.variantId, 14)} ${pad(pass, 16)} ${pad(ms, 10)} ${pad(tokenText(s), 26)}${hasCost(cmp) ? costText(s, currency) : ''}`.replace(/\s+$/, ''));
  }
  lines.push('');
  lines.push(`${pad('task', 20)} ${pad(cmp.baselineId, 12)} ${pad(cmp.candidateId, 12)} change`);
  for (const t of cmp.perTask) {
    const label = t.change === 'improved' ? 'improved' : t.change === 'regressed' ? 'REGRESSED' : 'same';
    lines.push(`${pad(t.taskId, 20)} ${pad(`${t.baseline.passed}/${t.baseline.total}`, 12)} ${pad(`${t.candidate.passed}/${t.candidate.total}`, 12)} ${label}`);
  }
  lines.push('');
  const d = Math.round(cmp.deltaPassRate * 100);
  const sign = d > 0 ? '+' : '';
  const verdict = cmp.winner === 'candidate' ? `candidate wins (${sign}${d} pts)` : cmp.winner === 'baseline' ? `baseline wins (${sign}${d} pts)` : 'tie (0 pts)';
  lines.push(`RESULT: ${verdict}`);
  return lines.join('\n');
}

export function renderHtml(cmp, meta = {}) {
  const e = escapeHtml;
  const b = cmp.baseline;
  const c = cmp.candidate;
  const d = Math.round(cmp.deltaPassRate * 100);
  const verdict = cmp.winner === 'candidate' ? 'candidate 更好' : cmp.winner === 'baseline' ? 'baseline 更好' : '持平';
  const dCls = d > 0 ? 'good' : d < 0 ? 'bad' : 'flat';
  const rows = cmp.perTask.map((t) => {
    const label = t.change === 'improved' ? '变好' : t.change === 'regressed' ? '变差' : '持平';
    const cls = t.change === 'improved' ? 'good' : t.change === 'regressed' ? 'bad' : 'flat';
    return `<tr><td class="task">${e(t.taskId)}</td><td>${t.baseline.passed}/${t.baseline.total}</td><td>${t.candidate.passed}/${t.candidate.total}</td><td class="${cls}">${label}</td></tr>`;
  }).join('\n');
  const ms = (s) => (s.avgDurationMs === null ? '—' : `${s.avgDurationMs} ms`);
  const tk = (s) => (s.tokens ? `${s.tokens.input} / ${s.tokens.output}` + (s.tokens.cacheHit ? ` · cache ${s.tokens.cacheHit}` : '') : '—');
  const currency = meta.currency || '';
  const showCost = hasCost(cmp);
  const costCell = (s) => (s.cost === null || s.cost === undefined ? '—' : `${Number(s.cost).toFixed(4)}${currency ? ' ' + e(currency) : ''}`);
  const costTh = showCost ? '<th>估算成本</th>' : '';
  const costTd = (s) => (showCost ? `<td>${costCell(s)}</td>` : '');
  const generated = meta.generatedAt ? new Date(meta.generatedAt).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : '';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>dsh-ab 对比卡 · ${e(cmp.baselineId)} vs ${e(cmp.candidateId)}</title>
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;padding:24px;background:#0d1117;color:#e6edf3;font:15px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}
.card{max-width:760px;margin:0 auto;background:#161b22;border:1px solid #30363d;border-radius:14px;padding:24px}
h1{font-size:18px;margin:0 0 2px}
.sub{color:#8b949e;font-size:13px;margin-bottom:18px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:16px}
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
.foot{color:#8b949e;font-size:12px;border-top:1px solid #30363d;padding-top:12px}
</style>
</head>
<body>
<div class="card">
  <h1>dsh-ab · A/B 对比卡</h1>
  <div class="sub">${e(cmp.baselineId)} (baseline) → ${e(cmp.candidateId)} (candidate)</div>
  <div class="grid">
    <div class="metric"><div class="k">${e(cmp.baselineId)} · 通过率</div><div class="v">${e(pct(b.passRate))}</div><div class="n">${b.passed}/${b.total} 次通过</div></div>
    <div class="metric"><div class="k">${e(cmp.candidateId)} · 通过率</div><div class="v">${e(pct(c.passRate))}</div><div class="n">${c.passed}/${c.total} 次通过</div></div>
    <div class="metric"><div class="k">通过率变化</div><div class="v ${dCls}">${d > 0 ? '+' : ''}${d} pts</div><div class="n">${e(verdict)}</div></div>
  </div>
  <table>
    <thead><tr><th>task</th><th>${e(cmp.baselineId)}</th><th>${e(cmp.candidateId)}</th><th>结论</th></tr></thead>
    <tbody>
${rows}
    </tbody>
  </table>
  <table>
    <thead><tr><th>variant</th><th>平均耗时</th><th>tokens (in / out)</th>${costTh}</tr></thead>
    <tbody>
      <tr><td class="task">${e(cmp.baselineId)}</td><td>${e(ms(b))}</td><td>${e(tk(b))}</td>${costTd(b)}</tr>
      <tr><td class="task">${e(cmp.candidateId)}</td><td>${e(ms(c))}</td><td>${e(tk(c))}</td>${costTd(c)}</tr>
    </tbody>
  </table>
  <div class="verdict">结论：${e(verdict)}${d !== 0 ? `（通过率 ${d > 0 ? '+' : ''}${d} pts）` : ''}</div>
  <div class="foot">本地生成，无数据上传${generated ? ' · ' + e(generated) : ''} · 单文件报告，可离线打开</div>
</div>
</body>
</html>
`;
}
