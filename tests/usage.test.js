import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { extractUsage, estimateCost, normalizeUsage, resolveSessionRoots, findRecentSessionFiles, collectSessionTokens } from '../src/usage.js';
import { createDshAdapter } from '../src/adapters/dsh.js';
import { summarize } from '../src/compare.js';

test('extractUsage understands OpenAI / DeepSeek style usage lines', () => {
  const log = [
    JSON.stringify({ type: 'session_start', id: 's1' }),
    JSON.stringify({ type: 'turn', usage: { prompt_tokens: 120, completion_tokens: 30, prompt_cache_hit_tokens: 64, prompt_cache_miss_tokens: 56, total_tokens: 150 } }),
    JSON.stringify({ type: 'message', text: 'not usage', note: '{"prompt_tokens":999,"completion_tokens":999}' }),
  ].join('\n');
  const u = extractUsage(log);
  assert.equal(u.input, 120);
  assert.equal(u.output, 30);
  assert.equal(u.cacheHit, 64);
  assert.equal(u.cacheMiss, 56);
  assert.equal(u.total, 150);
  assert.equal(u.turns, 1);
});

test('extractUsage understands Anthropic style nested usage and sums multiple turns', () => {
  const log = [
    JSON.stringify({ type: 'assistant', message: { role: 'assistant', usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 80, cache_creation_input_tokens: 10 } } }),
    JSON.stringify({ type: 'assistant', message: { role: 'assistant', usage: { input_tokens: 50, output_tokens: 10, cache_read_input_tokens: 40, cache_creation_input_tokens: 5 } } }),
  ].join('\n');
  const u = extractUsage(log);
  assert.equal(u.input, 150);
  assert.equal(u.output, 30);
  assert.equal(u.cacheHit, 120);
  assert.equal(u.cacheMiss, 15);
  assert.equal(u.turns, 2);
});

test('extractUsage returns null for logs without usage and ignores non-usage numbers', () => {
  assert.equal(extractUsage(''), null);
  assert.equal(extractUsage('plain text\n{ broken json'), null);
  assert.equal(extractUsage(JSON.stringify({ type: 'tool', input_tokens_hint: 5, count: 3 })), null);
  assert.equal(extractUsage(JSON.stringify({ usage: { prompt_tokens: 0, completion_tokens: 0 } })), null);
});

test('normalizeUsage derives input from cache hit + miss and output from total_tokens', () => {
  const a = normalizeUsage({ prompt_cache_hit_tokens: 10, prompt_cache_miss_tokens: 5, completion_tokens: 7 });
  assert.deepEqual(a, { input: 15, output: 7, cacheHit: 10, cacheMiss: 5 });
  const b = normalizeUsage({ input_tokens: 100, total_tokens: 130 });
  assert.deepEqual(b, { input: 100, output: 30, total: 130 });
  assert.equal(normalizeUsage({ input_tokens: 5 }), null);
});

test('estimateCost prices input, cache hits and output per million tokens', () => {
  const tokens = { input: 1_000_000, output: 500_000, cacheHit: 400_000 };
  // 0.6M * 2 + 0.4M * 0.5 + 0.5M * 8 = 1.2 + 0.2 + 4.0 = 5.4
  const cost = estimateCost(tokens, { input: 2, output: 8, cacheHit: 0.5, currency: 'CNY' });
  assert.equal(cost, 5.4);
  assert.equal(estimateCost(tokens, { input: 2, output: 8 }), 1_000_000 * 2 / 1e6 + 500_000 * 8 / 1e6);
  assert.equal(estimateCost(tokens, null), null);
  assert.equal(estimateCost(tokens, { input: 'x', output: 8 }), null);
});

test('summarize carries cache fields and cost only when present in rows/config', () => {
  const config = { variants: [{ id: 'baseline' }, { id: 'candidate' }], tasks: [{ id: 't1' }], pricing: { input: 2, output: 8, cacheHit: 0.5, currency: 'CNY' } };
  const s = summarize([
    { taskId: 't1', variantId: 'baseline', passed: true, durationMs: 10, tokens: { input: 1_000_000, output: 0, cacheHit: 400_000 } },
    { taskId: 't1', variantId: 'candidate', passed: true, durationMs: 10, tokens: { input: 1_000_000, output: 0 } },
  ], config);
  assert.deepEqual(s.baseline.tokens, { input: 1_000_000, output: 0, cacheHit: 400_000 });
  assert.equal(s.baseline.cost, 1.4); // 0.6M*2 + 0.4M*0.5
  assert.equal(s.candidate.cost, 2);
  const noPricing = summarize([{ taskId: 't1', variantId: 'baseline', passed: true, durationMs: 10, tokens: { input: 10, output: 5 } }], { variants: config.variants, tasks: config.tasks });
  assert.equal('cost' in noPricing.baseline, false);
});

test('session discovery finds recent JSONL logs under extra/env roots and reads newest usage', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-usage-'));
  const sessions = path.join(tmp, 'sessions', '2026-12');
  fs.mkdirSync(sessions, { recursive: true });
  const old = path.join(sessions, 'old.jsonl');
  fs.writeFileSync(old, JSON.stringify({ usage: { input_tokens: 1, output_tokens: 1 } }));
  const oldTime = new Date(Date.now() - 3600_000);
  fs.utimesSync(old, oldTime, oldTime);
  const fresh = path.join(sessions, 'run.jsonl');
  fs.writeFileSync(fresh, [
    JSON.stringify({ type: 'turn', usage: { prompt_tokens: 700, completion_tokens: 50, prompt_cache_hit_tokens: 512, prompt_cache_miss_tokens: 188 } }),
  ].join('\n'));

  const since = Date.now() - 1000;
  const roots = resolveSessionRoots({ DSH_HOME: tmp });
  assert.deepEqual(roots, [tmp]);
  const files = findRecentSessionFiles(roots, since);
  assert.equal(files[0].file, fresh);
  assert.equal(files.some((f) => f.file === old), false);
  const u = collectSessionTokens({ roots, sinceMs: since });
  assert.equal(u.input, 700);
  assert.equal(u.output, 50);
  assert.equal(u.cacheHit, 512);
  assert.equal(u.cacheMiss, 188);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('dsh adapter falls back to session logs when stdout has no usage', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-dsh-'));
  const libDir = path.join(tmp, 'lib');
  fs.mkdirSync(libDir, { recursive: true });
  fs.writeFileSync(path.join(libDir, 'bin.js'), "console.log('done without usage');\n");
  const sessionDir = path.join(tmp, 'sessions');
  fs.mkdirSync(sessionDir, { recursive: true });
  fs.writeFileSync(path.join(sessionDir, 's.jsonl'), JSON.stringify({ type: 'turn_end', usage: { prompt_tokens: 300, completion_tokens: 40, prompt_cache_hit_tokens: 128 } }) + '\n');

  const adapter = createDshAdapter({});
  const r = await adapter.run({
    prompt: 'hello', taskId: 't1', cwd: tmp, variant: { id: 'baseline' }, trial: 1,
    env: { ...process.env, DSH_HOME: tmp, DSH_NODE_EXECUTABLE: process.execPath, DSH_INSTALL_DIR: tmp, DSH_AB_SESSIONS_DIR: sessionDir },
    timeoutMs: 15000,
  });
  assert.equal(r.exitCode, 0);
  assert.equal(r.tokensSource, 'session');
  assert.equal(r.tokens.input, 300);
  assert.equal(r.tokens.output, 40);
  assert.equal(r.tokens.cacheHit, 128);

  // stdout usage still wins when present
  fs.writeFileSync(path.join(libDir, 'bin.js'), "console.log(JSON.stringify({usage:{input_tokens:9,output_tokens:3}}));\n");
  const r2 = await adapter.run({
    prompt: 'hello', taskId: 't1', cwd: tmp, variant: { id: 'baseline' }, trial: 1,
    env: { ...process.env, DSH_HOME: tmp, DSH_NODE_EXECUTABLE: process.execPath, DSH_INSTALL_DIR: tmp, DSH_AB_SESSIONS_DIR: sessionDir },
    timeoutMs: 15000,
  });
  assert.equal(r2.tokensSource, 'stdout');
  assert.equal(r2.tokens.input, 9);
  fs.rmSync(tmp, { recursive: true, force: true });
});
