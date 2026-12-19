import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { summarize, compare } from '../src/compare.js';
import { formatText, renderHtml, renderMarkdown } from '../src/report.js';
import { variantMeta, normalizeConfig } from '../src/runner.js';
import { findOnPath, detectAgentCli, doctorReport, formatDoctor } from '../src/doctor.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'src', 'cli.js');

const row = (taskId, variantId, passed, durationMs = 10, tokens = null) => ({ taskId, variantId, passed, durationMs, tokens });
const triConfig = { variants: [{ id: 'baseline' }, { id: 'mid' }, { id: 'best' }], tasks: [{ id: 't1' }, { id: 't2' }] };

function triResults(passes) {
  const out = [];
  for (const [variantId, flags] of Object.entries(passes)) {
    flags.forEach((ok, i) => out.push(row('t' + (i + 1), variantId, ok)));
  }
  return out;
}

test('compare: 3 variants pick the best challenger and keep every per-task column', () => {
  const cmp = compare(summarize(triResults({ baseline: [false, false], mid: [true, false], best: [true, true] }), triConfig));
  assert.equal(cmp.baselineId, 'baseline');
  assert.equal(cmp.candidateId, 'best');
  assert.equal(cmp.winner, 'candidate');
  assert.equal(cmp.deltaPassRate, 1);
  assert.deepEqual(cmp.variantIds, ['baseline', 'mid', 'best']);
  assert.equal(cmp.variants.length, 3);
  assert.equal(cmp.variants[1].deltaPassRate, 0.5);
  assert.deepEqual(cmp.perTask[0].cells, {
    baseline: { passed: 0, total: 1, deltaPassRate: 0, change: 'same' },
    mid: { passed: 1, total: 1, deltaPassRate: 1, change: 'improved' },
    best: { passed: 1, total: 1, deltaPassRate: 1, change: 'improved' },
  });
  assert.equal(cmp.perTask[1].cells.mid.passed, 0);
  assert.equal(cmp.perTask[1].cells.best.passed, 1);
});

test('compare: 3 variants where baseline is best, and a 3-way tie', () => {
  const baseWins = compare(summarize(triResults({ baseline: [true, true], mid: [true, false], best: [false, true] }), triConfig));
  assert.equal(baseWins.winner, 'baseline');
  assert.equal(baseWins.candidateId, 'mid');
  assert.equal(baseWins.deltaPassRate, -0.5);
  assert.match(formatText(baseWins), /RESULT: baseline wins \(-50 pts\)/);

  const tie = compare(summarize(triResults({ baseline: [true, false], mid: [false, true], best: [true, false] }), triConfig));
  assert.equal(tie.winner, 'tie');
  assert.equal(tie.deltaPassRate, 0);
});

test('variantMeta: adapter from platform or adapter.type, model from variant or adapter, else null', () => {
  const meta = variantMeta({
    adapter: { type: 'dsh', model: 'deepseek-chat' },
    variants: [{ id: 'baseline' }, { id: 'candidate', platform: 'codex', model: 'gpt-5-codex' }, { id: 'third', platform: 'claude' }],
  });
  assert.deepEqual(meta, {
    baseline: { adapter: 'dsh', model: 'deepseek-chat' },
    candidate: { adapter: 'codex', model: 'gpt-5-codex' },
    third: { adapter: 'claude', model: 'deepseek-chat' },
  });
  assert.deepEqual(variantMeta({ adapter: { type: 'command' }, variants: [{ id: 'a' }, { id: 'b' }] }).a, { adapter: 'command', model: null });
});

test('two-variant and three-variant reports show adapter and model, "-" when unknown', () => {
  const two = compare(summarize(triResults({ baseline: [false, true], best: [true, true] }), { variants: [{ id: 'baseline' }, { id: 'best' }], tasks: triConfig.tasks }));
  const meta = { variants: { baseline: { adapter: 'command', model: null }, best: { adapter: 'dsh', model: 'deepseek-chat' } } };
  const text = formatText(two, meta);
  assert.match(text, /baseline\s+1\/2 \(50%\).*command\s+-/);
  assert.match(text, /best\s+2\/2 \(100%\).*dsh\s+deepseek-chat/);
  assert.match(formatText(two), /baseline\s+1\/2 \(50%\).*-\s+-/);
  const md = renderMarkdown(two, meta);
  assert.match(md, /\| `baseline` \| 1\/2 \(50%\) \| 10 \| - \| command \| - \|/);
  assert.match(md, /\| `best` \| 2\/2 \(100%\) \| 10 \| - \| dsh \| deepseek-chat \|/);
  const html = renderHtml(two, meta);
  assert.match(html, /<td>command<\/td><td>-<\/td>/);
  assert.match(html, /<td>dsh<\/td><td>deepseek-chat<\/td>/);
});

test('three-variant terminal, markdown and HTML reports render one column per variant', () => {
  const cmp = compare(summarize(triResults({ baseline: [false, false], mid: [true, false], best: [true, true] }), triConfig));
  const meta = { variants: { baseline: { adapter: 'command', model: null }, mid: { adapter: 'codex', model: 'gpt-5-codex' }, best: { adapter: 'claude', model: 'claude-sonnet' } } };
  const text = formatText(cmp, meta);
  assert.match(text, /A\/B result: baseline \(baseline\) vs mid \(challenger\), best \(challenger\)/);
  assert.match(text, /baseline\s+0\/2 \(0%\)/);
  assert.match(text, /mid\s+1\/2 \(50%\)/);
  assert.match(text, /best\s+2\/2 \(100%\)/);
  assert.match(text, /RESULT: best wins \(\+100 pts\)/);
  assert.match(text, /t1\s+0\/1\s+1\/1\s+1\/1\s+improved/);
  assert.match(text, /t2\s+0\/1\s+0\/1\s+1\/1\s+improved/);

  const md = renderMarkdown(cmp, meta);
  assert.match(md, /### dsh-ab · A\/B result: `baseline` vs `mid` vs `best`/);
  assert.match(md, /\| variant \| pass \| avg ms \| tokens in\/out \| adapter \| model \|/);
  assert.match(md, /\| `mid` \| 1\/2 \(50%\) \| 10 \| - \| codex \| gpt-5-codex \|/);
  assert.match(md, /\| task \| `baseline` \| `mid` \| `best` \| change \|/);
  assert.match(md, /\| `t2` \| 0\/1 \| 0\/1 \| 1\/1 \| improved \|/);
  assert.match(md, /\*\*RESULT: best wins \(\+100 pts\)\*\*/);

  const html = renderHtml(cmp, meta);
  assert.match(html, /<th>baseline<\/th><th>mid<\/th><th>best<\/th><th>结论<\/th>/);
  assert.match(html, /<tr><td class="task">t2<\/td><td>0\/1<\/td><td>0\/1<\/td><td>1\/1<\/td><td class="good">变好<\/td><\/tr>/);
  assert.match(html, /best 最好（相对 baseline 更好）/);
  assert.match(html, /<td>codex<\/td><td>gpt-5-codex<\/td>/);
  assert.match(html, /<td>claude<\/td><td>claude-sonnet<\/td>/);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /(?:src|href)\s*=\s*["']https?:/i);
});

test('findOnPath and detectAgentCli resolve PATH, PATHEXT and adapter env overrides', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-doc-'));
  try {
    fs.writeFileSync(path.join(dir, 'toolx.CMD'), '@echo off\r\n');
    fs.writeFileSync(path.join(dir, 'codex.CMD'), '@echo off\r\n');
    const env = { PATH: dir, PATHEXT: '.CMD' };
    assert.equal(findOnPath('toolx', env, 'win32'), path.join(dir, 'toolx.CMD'));
    assert.equal(findOnPath('missing', env, 'win32'), null);
    assert.equal(findOnPath('toolx', { PATH: dir }, 'linux'), null);
    assert.equal(findOnPath(path.join(dir, 'toolx.cmd'), env, 'win32'), path.join(dir, 'toolx.cmd'));
    assert.equal(findOnPath(path.join(dir, 'nope.cmd'), env, 'win32'), null);

    const fromPath = detectAgentCli('codex', env, 'win32');
    assert.equal(fromPath.found, true);
    assert.equal(fromPath.source, 'path');
    assert.equal(fromPath.path, path.join(dir, 'codex.CMD'));

    const fromEnv = detectAgentCli('codex', { ...env, DSH_AB_CODEX_CMD: path.join(dir, 'toolx.CMD') }, 'win32');
    assert.equal(fromEnv.found, true);
    assert.equal(fromEnv.source, 'env');
    assert.equal(fromEnv.path, path.join(dir, 'toolx.CMD'));

    const badEnv = detectAgentCli('claude', { ...env, DSH_AB_CLAUDE_CMD: path.join(dir, 'gone.cmd') }, 'win32');
    assert.equal(badEnv.found, false);
    assert.match(badEnv.hint, /DSH_AB_CLAUDE_CMD/);

    const viaNode = detectAgentCli('dsh', { PATH: '', DSH_NODE_EXECUTABLE: process.execPath, DSH_INSTALL_DIR: dir }, 'win32');
    assert.equal(viaNode.source, 'env');
    assert.equal(viaNode.found, false);
    fs.mkdirSync(path.join(dir, 'lib'));
    fs.writeFileSync(path.join(dir, 'lib', 'bin.js'), '');
    const viaNodeOk = detectAgentCli('dsh', { PATH: '', DSH_NODE_EXECUTABLE: process.execPath, DSH_INSTALL_DIR: dir }, 'win32');
    assert.equal(viaNodeOk.found, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('doctorReport checks Node, CLIs and the config without calling any model', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-doc-'));
  try {
    const cfgPath = path.join(dir, 'ab.yaml');
    fs.writeFileSync(cfgPath, [
      'adapter:', '  type: command', 'tasks:',
      '  - id: t1', '    prompt: "p"', '    fixture: fx', '    checks:', '      - type: file_exists', '        path: out/a.txt',
      'variants:', '  - id: baseline', '  - id: candidate', '',
    ].join('\n'));
    const ok = doctorReport({ configPath: cfgPath, env: { PATH: dir, PATHEXT: '.CMD' }, platform: 'win32', nodeVersion: '22.23.4' });
    assert.equal(ok.node.ok, true);
    assert.equal(ok.ok, true);
    assert.equal(ok.tools.length, 4);
    assert.equal(ok.tools.every((t) => t.found === false && t.hint), true);
    assert.equal(ok.config.status, 'ok');
    assert.deepEqual(ok.config.adapters, [{ name: 'command', ok: true, detail: 'command adapter：不需要外部 CLI' }]);
    const text = formatDoctor(ok);
    assert.match(text, /\[OK\] Node 22\.23\.4/);
    assert.match(text, /\[--\] codex CLI: 未找到/);
    assert.match(text, /\[OK\] command adapter/);

    const old = doctorReport({ env: { PATH: '' }, platform: 'linux', nodeVersion: '20.11.0' });
    assert.equal(old.node.ok, false);
    assert.equal(old.ok, false);
    assert.match(formatDoctor(old), /\[!!\] Node 20\.11\.0/);

    const dshCfg = path.join(dir, 'dsh.yaml');
    fs.writeFileSync(dshCfg, [
      'adapter:', '  type: dsh', 'tasks:',
      '  - id: t1', '    prompt: "p"', '    fixture: fx',
      'variants:', '  - id: baseline', '  - id: candidate', '',
    ].join('\n'));
    const noDsh = doctorReport({ configPath: dshCfg, env: { PATH: dir, PATHEXT: '.CMD' }, platform: 'win32', nodeVersion: '22.0.0' });
    assert.equal(noDsh.config.adapters[0].ok, false);
    assert.match(noDsh.config.adapters[0].detail, /dsh 不可用/);
    fs.writeFileSync(path.join(dir, 'dsh.CMD'), '@echo off\r\n');
    const withDsh = doctorReport({ configPath: dshCfg, env: { PATH: dir, PATHEXT: '.CMD' }, platform: 'win32', nodeVersion: '22.0.0' });
    assert.equal(withDsh.config.adapters[0].ok, true);
    assert.match(withDsh.config.adapters[0].detail, /PATH → /);

    const badCfg = path.join(dir, 'bad.yaml');
    fs.writeFileSync(badCfg, 'adapter:\n  type: command\ntasks: []\nvariants:\n  - id: a\n  - id: b\n');
    const bad = doctorReport({ configPath: badCfg, env: { PATH: '' }, platform: 'linux', nodeVersion: '22.0.0' });
    assert.equal(bad.config.status, 'invalid');
    assert.equal(bad.ok, false);
    assert.match(formatDoctor(bad), /配置有误/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI: init writes a zero-cost runnable example; run works immediately without a model', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-init-'));
  try {
    const target = path.join(dir, 'my-ab');
    const init = spawnSync(process.execPath, [CLI, 'init', target], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(init.status, 0, init.stderr + init.stdout);
    assert.match(init.stdout, /dsh-ab run ab.yaml/);
    const yamlText = fs.readFileSync(path.join(target, 'ab.yaml'), 'utf8');
    assert.match(yamlText, /type: command/);
    const val = spawnSync(process.execPath, [CLI, 'validate', 'ab.yaml'], { cwd: target, encoding: 'utf8' });
    assert.equal(val.status, 0, val.stderr + val.stdout);
    const run = spawnSync(process.execPath, [CLI, 'run', 'ab.yaml'], { cwd: target, encoding: 'utf8', timeout: 60000 });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    assert.match(run.stdout, /RESULT: candidate wins \(\+100 pts\)/);
    assert.match(run.stdout, /baseline\s+0\/2 \(0%\)/);
    assert.match(run.stdout, /candidate\s+2\/2 \(100%\)/);
    const html = fs.readFileSync(path.join(target, 'ab-report.html'), 'utf8');
    assert.match(html, />0%</);
    assert.match(html, />100%</);
    const doc = spawnSync(process.execPath, [CLI, 'doctor', 'ab.yaml'], { cwd: target, encoding: 'utf8' });
    assert.equal(doc.status, 0, doc.stderr + doc.stdout);
    assert.match(doc.stdout, /\[OK\] Node/);
    assert.match(doc.stdout, /command adapter：不需要外部 CLI/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI: doctor fails cleanly for an explicit missing config', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-doc-'));
  try {
    const r = spawnSync(process.execPath, [CLI, 'doctor', path.join(dir, 'nope.yaml')], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /dsh-ab: 找不到配置文件/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI: a three-variant run produces three-column text, markdown and HTML reports', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-tri-'));
  try {
    const writeJs = [
      "const fs = require('node:fs');",
      "if (process.env.DSH_AB_VARIANT === 'mid' && fs.existsSync('input2.txt')) process.exit(0);",
      "fs.mkdirSync('out', { recursive: true });",
      "fs.writeFileSync('out/done.txt', 'ok');",
    ].join('\n');
    for (const [fx, input] of [['t1', 'input.txt'], ['t2', 'input2.txt']]) {
      fs.mkdirSync(path.join(dir, 'fx', fx), { recursive: true });
      fs.writeFileSync(path.join(dir, 'fx', fx, input), 'hello');
      fs.writeFileSync(path.join(dir, 'fx', fx, 'write.js'), writeJs);
    }
    fs.writeFileSync(path.join(dir, 'ab.yaml'), [
      'adapter:', '  type: command', 'trials: 1', 'tasks:',
      '  - id: task-one', '    prompt: "write out/done.txt"', '    fixture: fx/t1', '    checks:',
      '      - type: file_exists', '        path: out/done.txt',
      '  - id: task-two', '    prompt: "write out/done.txt"', '    fixture: fx/t2', '    checks:',
      '      - type: file_exists', '        path: out/done.txt',
      "variants:", "  - id: baseline", "    command: 'echo baseline'", "  - id: mid", "    command: 'node write.js'",
      "  - id: best", "    command: 'node write.js'", '',
    ].join('\n'));
    const val = spawnSync(process.execPath, [CLI, 'validate', 'ab.yaml'], { cwd: dir, encoding: 'utf8' });
    assert.equal(val.status, 0, val.stderr + val.stdout);
    assert.match(val.stdout, /variants: baseline vs mid vs best/);
    assert.match(val.stdout, /2 task × 3 variant × 1 trial = 6 次/);
    const outBase = path.join(dir, 'reports', 'tri.html');
    const run = spawnSync(process.execPath, [CLI, 'run', 'ab.yaml', '--format', 'both', '--out', outBase], { cwd: dir, encoding: 'utf8', timeout: 60000 });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    assert.match(run.stdout, /A\/B result: baseline \(baseline\) vs mid \(challenger\), best \(challenger\)/);
    assert.match(run.stdout, /RESULT: best wins \(\+100 pts\)/);
    assert.match(run.stdout, /task-one\s+0\/1\s+1\/1\s+1\/1\s+improved/);
    assert.match(run.stdout, /task-two\s+0\/1\s+0\/1\s+1\/1\s+improved/);
    const html = fs.readFileSync(outBase, 'utf8');
    assert.match(html, /<th>baseline<\/th><th>mid<\/th><th>best<\/th>/);
    assert.match(html, /best 最好（相对 baseline 更好）/);
    const md = fs.readFileSync(outBase.replace(/\.html$/, '.md'), 'utf8');
    assert.match(md, /`baseline` vs `mid` vs `best`/);
    assert.match(md, /\| `task-one` \| 0\/1 \| 1\/1 \| 1\/1 \| improved \|/);
    assert.match(md, /\| `task-two` \| 0\/1 \| 0\/1 \| 1\/1 \| improved \|/);
    // default command-adapter metadata: adapter is shown, model is "-"
    assert.match(run.stdout, /baseline\s+0\/2 \(0%\).*command\s+-/);
    assert.match(md, /\| `mid` \| 1\/2 \(50%\) \| \d+ \| - \| command \| - \|/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
