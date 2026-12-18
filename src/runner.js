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
    const checks = runChecks(task.checks || [], tmp, {});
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
