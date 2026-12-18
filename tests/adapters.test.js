import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { buildCliAgentInvocation, createCliAgentAdapter, CLI_AGENT_TYPES, DEFAULT_ARGS, ENV_CMD } from '../src/adapters/cli-agents.js';
import { createAdapter } from '../src/adapters/index.js';

test('default invocations for codex / claude / cursor', () => {
  const clean = {};
  const prompt = 'fix the bug in math.js';
  const codex = buildCliAgentInvocation('codex', { prompt, cwd: '/w', env: clean });
  assert.equal(codex.cmd, 'codex');
  assert.deepEqual(codex.args, ['exec', '--full-auto', '--skip-git-repo-check', '--json', prompt]);

  const claude = buildCliAgentInvocation('claude', { prompt, cwd: '/w', env: clean });
  assert.equal(claude.cmd, 'claude');
  assert.deepEqual(claude.args, ['-p', prompt, '--permission-mode', 'acceptEdits', '--output-format', 'json']);

  const cursor = buildCliAgentInvocation('cursor', { prompt, cwd: '/w', env: clean });
  assert.equal(cursor.cmd, 'cursor-agent');
  assert.deepEqual(cursor.args, ['-p', prompt, '--force', '--output-format', 'json']);

  for (const type of CLI_AGENT_TYPES) assert.ok(DEFAULT_ARGS[type].some((a) => a.includes('{prompt}')));
});

test('prompt stays a single argv element and is never shell-interpolated', () => {
  const prompt = 'a "quoted" prompt && echo pwned; $(rm -rf /)';
  const { args } = buildCliAgentInvocation('claude', { prompt, cwd: '/w', env: {} });
  assert.equal(args.filter((a) => a === prompt).length, 1);
  assert.equal(args.some((a) => a.includes('pwned') && a !== prompt), false);
});

test('model from adapter config or variant; variant wins; no duplicate flag', () => {
  const a = buildCliAgentInvocation('claude', { prompt: 'p', cwd: '/w', env: {}, cfg: { model: 'claude-sonnet-4-5' } });
  assert.deepEqual(a.args.slice(-2), ['--model', 'claude-sonnet-4-5']);
  const b = buildCliAgentInvocation('codex', { prompt: 'p', cwd: '/w', env: {}, cfg: { model: 'gpt-5-codex' }, variant: { model: 'o4-mini' } });
  assert.deepEqual(b.args.slice(-2), ['-m', 'o4-mini']);
  const c = buildCliAgentInvocation('cursor', { prompt: 'p', cwd: '/w', env: {}, cfg: { args: ['-p', '{prompt}', '--model', '{model}'], model: 'gpt-5' } });
  assert.deepEqual(c.args, ['-p', 'p', '--model', 'gpt-5']);
});

test('command escape hatch: env var, then adapter config, then variant override', () => {
  const env = { [ENV_CMD.codex]: '/opt/fake/codex' };
  assert.equal(buildCliAgentInvocation('codex', { prompt: 'p', cwd: '/w', env }).cmd, '/opt/fake/codex');
  assert.equal(buildCliAgentInvocation('codex', { prompt: 'p', cwd: '/w', env, cfg: { command: '/cfg/codex' } }).cmd, '/cfg/codex');
  assert.equal(buildCliAgentInvocation('codex', { prompt: 'p', cwd: '/w', env, cfg: { command: '/cfg/codex' }, variant: { command: '/var/codex' } }).cmd, '/var/codex');
  assert.equal(buildCliAgentInvocation('cursor', { prompt: 'p', cwd: '/w', env: {} }).cmd, 'cursor-agent');
});

test('custom args without {prompt} get the prompt appended; {cwd} is substituted', () => {
  const r = buildCliAgentInvocation('codex', { prompt: 'hello', cwd: '/tmp/ws', env: {}, cfg: { args: ['run', '--dir', '{cwd}'] } });
  assert.deepEqual(r.args, ['run', '--dir', '/tmp/ws', 'hello']);
});

test('createAdapter accepts the new types and rejects unknown ones', () => {
  for (const type of ['codex', 'claude', 'cursor']) {
    const a = createAdapter({ type });
    assert.equal(a.name, type);
    assert.equal(typeof a.run, 'function');
  }
  assert.throws(() => createAdapter({ type: 'bogus' }), /unknown adapter type: bogus/);
});

test('adapter.run passes the prompt as argv, writes files in cwd and parses usage tokens', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-adapters-'));
  const script = "const fs=require('node:fs'); const p=process.argv[1]; fs.writeFileSync('got.txt', p); console.log(JSON.stringify({usage:{input_tokens:11,output_tokens:7}}));";
  const adapter = createCliAgentAdapter('codex', { args: ['-e', script, '{prompt}'] });
  const prompt = 'make out/result.json';
  const r = await adapter.run({
    prompt,
    taskId: 't1',
    cwd: tmp,
    variant: { id: 'candidate' },
    trial: 1,
    env: { ...process.env, [ENV_CMD.codex]: process.execPath },
    timeoutMs: 15000,
  });
  assert.equal(r.exitCode, 0);
  assert.deepEqual(r.tokens, { input: 11, output: 7 });
  assert.equal(fs.readFileSync(path.join(tmp, 'got.txt'), 'utf8'), prompt);
  assert.ok(r.durationMs >= 0);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('per-variant platform: createAdapter multiplexes and validates completeness', async () => {
  const variants = [
    { id: 'a', platform: 'dsh', profile: 'headless' },
    { id: 'b', platform: 'codex', model: 'gpt-5-codex' },
    { id: 'c', platform: 'claude' },
    { id: 'd', platform: 'cursor' },
  ];
  const multi = createAdapter({ type: 'dsh', profile: 'headless' }, { variants });
  assert.equal(multi.name, 'multi(dsh+codex+claude+cursor)');
  assert.throws(() => createAdapter({}, { variants: [{ id: 'a', platform: 'dsh' }, { id: 'b' }] }), /都必须写 platform/);
  assert.throws(() => createAdapter({}, { variants: [{ id: 'a', platform: 'nope' }, { id: 'b', platform: 'codex' }] }), /unknown adapter type: nope/);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-multi-'));
  const realMulti = createAdapter({}, { variants: [{ id: 'a', platform: 'command', command: 'echo one' }, { id: 'b', platform: 'command', command: 'echo two' }] });
  const r = await realMulti.run({ prompt: 'p', taskId: 't', cwd: tmp, variant: { id: 'a', platform: 'command', command: 'echo one' }, trial: 1, env: process.env, timeoutMs: 10000 });
  assert.equal(r.exitCode, 0);
  assert.match(r.stdout, /one/);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('adapter.run reports a clean failure when the CLI binary does not exist', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-adapters-'));
  const adapter = createCliAgentAdapter('claude', {});
  const r = await adapter.run({
    prompt: 'p', taskId: 't1', cwd: tmp, variant: { id: 'v', command: 'dsh-ab-definitely-not-a-real-binary-xyz' },
    trial: 1, env: { ...process.env }, timeoutMs: 5000,
  });
  // POSIX spawn emits ENOENT (exitCode null); Windows' shell exits 1 with a message on stderr.
  assert.ok(r.exitCode === null || r.exitCode !== 0, `unexpected exitCode ${r.exitCode}`);
  assert.equal(typeof r.stderr, 'string');
  fs.rmSync(tmp, { recursive: true, force: true });
});
