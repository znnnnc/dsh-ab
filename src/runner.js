import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runChecks } from './checks.js';

export function normalizeConfig(config) {
  if (!config || typeof config !== 'object') throw new Error('config must be an object');
  const tasks = Array.isArray(config.tasks) ? config.tasks : [];
  const variants = Array.isArray(config.variants) ? config.variants : [];
  if (!tasks.length) throw new Error('config.tasks is empty');
  if (variants.length !== 2) throw new Error('config.variants must have exactly 2 entries: baseline, candidate');
  for (const t of tasks) {
    if (!t || !t.id || !t.prompt || !t.fixture) throw new Error('each task needs id, prompt, fixture');
    resolvePostRunFiles(t, path.resolve('.'));
  }
  for (const v of variants) if (!v || !v.id) throw new Error('each variant needs an id');
  if (variants[0].id === variants[1].id) throw new Error('variants need distinct ids');
  const PLATFORMS = ['dsh', 'codex', 'claude', 'cursor', 'command'];
  const withPlatform = variants.filter((v) => v.platform);
  if (withPlatform.length && withPlatform.length !== variants.length) {
    throw new Error(`variant "${variants.find((v) => !v.platform).id}": 一旦有 variant 写了 platform，每个 variant 都必须写 platform`);
  }
  for (const v of variants) {
    if (v.platform && !PLATFORMS.includes(v.platform)) {
      throw new Error(`variant ${v.id}: unknown platform "${v.platform}" (supported: ${PLATFORMS.join(', ')})`);
    }
  }
  const trials = Number(config.trials) > 0 ? Math.floor(Number(config.trials)) : 1;
  return {
    adapter: config.adapter || { type: 'dsh', profile: 'headless' },
    tasks,
    variants,
    trials,
    timeoutMs: Number(config.timeoutMs) || 180000,
    pricing: config.pricing && typeof config.pricing === 'object' ? config.pricing : null,
  };
}

function copyFixture(fixtureDir, dest) {
  if (!fs.existsSync(fixtureDir)) throw new Error(`fixture not found: ${fixtureDir}`);
  fs.cpSync(fixtureDir, dest, { recursive: true });
}

function listOf(value, label) {
  if (value === undefined || value === null) return [];
  const arr = typeof value === 'string' ? [value] : Array.isArray(value) ? value : null;
  if (!arr) throw new Error(`${label} must be a path or an array of paths`);
  return arr;
}

// hiddenTests: files copied to the workspace root after the agent finishes (invisible during the run)
// postRunFiles: strings keep their relative path under the workspace; {from, to} objects place explicitly
export function resolvePostRunFiles(task, configDir) {
  const label = `task ${task && task.id}`;
  const entries = [];
  for (const item of listOf(task && task.hiddenTests, `${label}: hiddenTests`)) {
    if (typeof item !== 'string' || !item.trim()) throw new Error(`${label}: hiddenTests entries must be non-empty path strings`);
    entries.push({ from: path.resolve(configDir, item), to: path.basename(item), kind: 'hiddenTests' });
  }
  for (const item of listOf(task && task.postRunFiles, `${label}: postRunFiles`)) {
    if (typeof item === 'string' && item.trim()) {
      entries.push({ from: path.resolve(configDir, item), to: item, kind: 'postRunFiles' });
    } else if (item && typeof item === 'object' && typeof item.from === 'string' && item.from.trim()) {
      entries.push({ from: path.resolve(configDir, item.from), to: String(item.to || item.from), kind: 'postRunFiles' });
    } else {
      throw new Error(`${label}: postRunFiles entries must be path strings or {from, to} objects`);
    }
  }
  for (const e of entries) {
    const normalized = e.to.replace(/\\/g, '/');
    if (path.isAbsolute(normalized) || !normalized || normalized.split('/').includes('..')) {
      throw new Error(`${label}: post-run file destination escapes workspace: ${e.to}`);
    }
  }
  return entries;
}

export function applyPostRunFiles(task, configDir, workspaceDir) {
  const entries = resolvePostRunFiles(task, configDir);
  for (const e of entries) {
    if (!fs.existsSync(e.from) || !fs.statSync(e.from).isFile()) {
      throw new Error(`${e.kind} file not found: ${e.from}`);
    }
    const dest = path.resolve(workspaceDir, e.to);
    const rel = path.relative(workspaceDir, dest);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`post-run file escapes workspace: ${e.to}`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(e.from, dest);
  }
  return entries;
}

export async function runOne({ cfg, task, variant, trial, configDir, adapter }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-'));
  try {
    let run;
    try {
      copyFixture(path.resolve(configDir, task.fixture), tmp);
      for (const f of variant.files || []) {
        const dest = path.resolve(tmp, String(f.path));
        const rel = path.relative(tmp, dest);
        if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`variant file escapes workspace: ${f.path}`);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, f.content === undefined ? '' : String(f.content), 'utf8');
      }
      const env = { ...process.env, ...(variant.env || {}) };
      run = await adapter.run({ prompt: task.prompt, taskId: task.id, cwd: tmp, variant, trial, env, timeoutMs: cfg.timeoutMs });
    } catch (e) {
      run = { exitCode: null, stdout: '', stderr: String(e && e.message ? e.message : e), durationMs: 0, tokens: null };
    }
    let checks;
    try {
      applyPostRunFiles(task, configDir, tmp);
      checks = runChecks(task.checks || [], tmp, {});
    } catch (e) {
      checks = [{ type: 'post_run_files', ok: false, detail: String(e && e.message ? e.message : e), actual: null }];
    }
    const passed = checks.length ? checks.every((c) => c.ok) : false;
    return {
      taskId: task.id,
      variantId: variant.id,
      trial,
      passed,
      checks,
      exitCode: run.exitCode === undefined ? null : run.exitCode,
      durationMs: run.durationMs || 0,
      tokens: run.tokens || null,
      tokensSource: run.tokensSource || null,
      stdout: run.stdout || '',
      stderr: run.stderr || '',
    };
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}

export async function runAb({ config, configDir, adapter, onResult }) {
  const cfg = normalizeConfig(config);
  const results = [];
  for (const task of cfg.tasks) {
    for (let trial = 1; trial <= cfg.trials; trial++) {
      for (const variant of cfg.variants) {
        const r = await runOne({ cfg, task, variant, trial, configDir, adapter });
        results.push(r);
        if (onResult) onResult(r);
      }
    }
  }
  return results;
}
