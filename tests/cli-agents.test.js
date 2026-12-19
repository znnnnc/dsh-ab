import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCliAgentInvocation, createCliAgentAdapter, DEFAULT_ARGS, ENV_CMD } from '../src/adapters/cli-agents.js';
import { createAdapter } from '../src/adapters/index.js';
import { runAb } from '../src/runner.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAKE = path.join(ROOT, 'tests', 'fake-cli', 'agent.js');
const mk = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
const clean = (p) => fs.rmSync(p, { recursive: true, force: true });

// A fake-CLI config: the env override points the adapter's binary at the node
// running the test, and args prepend the fake script before the CLI's own args.
function fakeConfig(type, { tasks, env = {}, args } = {}) {
  return {
    adapter: { type, args: args || [FAKE, type, ...DEFAULT_ARGS[type]] },
    trials: 1,
    timeoutMs: 30000,
    tasks: tasks || [{
      id: 't1',
      prompt: 'hello from the test',
      fixture: 'fixtures/t1',
      checks: [
        { type: 'file_exists', path: 'last-prompt.txt' },
        { type: 'contains', path: 'last-prompt.txt', text: 'hello from the test' },
      ],
    }],
    variants: [
      { id: 'baseline', env: { [ENV_CMD[type]]: process.execPath, ...env } },
      { id: 'candidate', env: { [ENV_CMD[type]]: process.execPath, ...env } },
    ],
  };
}

async function runFake(type, opts = {}) {
  const configDir = mk(`dsh-ab-fake-${type}-`);
  fs.mkdirSync(path.join(configDir, 'fixtures', 't1'), { recursive: true });
  const config = fakeConfig(type, opts);
  const adapter = createAdapter(config.adapter, config);
  const results = await runAb({ config, configDir, adapter });
  clean(configDir);
  return results;
}

test('fake CLIs follow the documented headless flags and output format for codex, claude, cursor', async () => {
  const expected = { codex: { input: 120, output: 30 }, claude: { input: 150, output: 40 }, cursor: { input: 140, output: 35 } };
  for (const type of ['codex', 'claude', 'cursor']) {
    const results = await runFake(type);
    assert.equal(results.length, 2, type);
    for (const r of results) {
      assert.equal(r.exitCode, 0, `${type}: ${r.stderr}`);
      assert.equal(r.passed, true, `${type}: ${JSON.stringify(r.checks)}`);
      assert.deepEqual(r.tokens, expected[type], `${type} tokens`);
      assert.equal(r.turns, 1);
    }
  }
});

test('fake CLI rejects a wrong invocation: adapter surfaces the non-zero exit and the check fails', async () => {
  // A custom args list that drops --json makes the fake codex exit 2.
  const results = await runFake('codex', { args: [FAKE, 'codex', 'exec', '{prompt}'] });
  for (const r of results) {
    assert.equal(r.exitCode, 2);
    assert.equal(r.passed, false);
    assert.match(r.stderr, /missing --json/);
  }
});

test('a failing turn (non-zero exit, is_error) is reported, not swallowed', async () => {
  const tasks = [{
    id: 't1', prompt: 'please [EXIT1] now', fixture: 'fixtures/t1',
    checks: [{ type: 'file_exists', path: 'last-prompt.txt' }],
  }];
  for (const type of ['codex', 'claude', 'cursor']) {
    const [r] = await runFake(type, { tasks });
    assert.equal(r.exitCode, 1, type);
    assert.equal(r.passed, false, type);
  }
});

test('model flag reaches each CLI', async () => {
  for (const type of ['codex', 'claude', 'cursor']) {
    const tmp = mk('dsh-ab-model-');
    const adapter = createCliAgentAdapter(type, { model: 'test-model-1', args: [FAKE, type, ...DEFAULT_ARGS[type]] });
    const r = await adapter.run({
      prompt: 'hi', taskId: 't', cwd: tmp, variant: { id: 'v' }, trial: 1,
      env: { ...process.env, [ENV_CMD[type]]: process.execPath }, timeoutMs: 15000,
    });
    assert.equal(r.exitCode, 0, `${type}: ${r.stderr}`);
    const log = JSON.parse(fs.readFileSync(path.join(tmp, 'fake-cli-log.ndjson'), 'utf8').trim().split('\n')[0]);
    assert.equal(log.model, 'test-model-1', type);
    clean(tmp);
  }
});

test('prompts with quotes, &, | and spaces arrive intact (shell quoting on Windows)', async () => {
  const prompt = 'say "hi" & echo ok | more; 100% done $(not-a-cmd)';
  for (const type of ['codex', 'claude', 'cursor']) {
    const tmp = mk('dsh-ab-quote-');
    const adapter = createCliAgentAdapter(type, { args: [FAKE, type, ...DEFAULT_ARGS[type]] });
    const r = await adapter.run({
      prompt, taskId: 't', cwd: tmp, variant: { id: 'v' }, trial: 1,
      env: { ...process.env, [ENV_CMD[type]]: process.execPath }, timeoutMs: 15000,
    });
    assert.equal(r.exitCode, 0, `${type}: ${r.stderr}`);
    assert.equal(fs.readFileSync(path.join(tmp, 'last-prompt.txt'), 'utf8'), prompt, type);
    clean(tmp);
  }
});

test('multi-turn: claude gets --continue and both turns land in the same workspace session', async () => {
  const tasks = [{
    id: 't1',
    fixture: 'fixtures/t1',
    conversation: [{ prompt: 'first: create notes.txt' }, { prompt: 'second: edit notes.txt, keep "quotes" & more' }],
    checks: [
      { type: 'contains', path: 'last-prompt.txt', text: 'second: edit notes.txt, keep "quotes" & more' },
      { type: 'contains', path: 'fake-cli-session.json', text: 'first: create notes.txt' },
      { type: 'contains', path: 'fake-cli-session.json', text: 'second: edit notes.txt' },
    ],
  }];
  const results = await runFake('claude', { tasks });
  for (const r of results) {
    assert.equal(r.exitCode, 0, r.stderr);
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.equal(r.turns, 2);
    // token usage is summed over both turns (150/40 each)
    assert.deepEqual(r.tokens, { input: 300, output: 80 });
  }
});

test('multi-turn: codex uses `exec resume --last` with the model flag before the prompt', async () => {
  const tasks = [{
    id: 't1',
    fixture: 'fixtures/t1',
    conversation: ['turn one', 'turn two'],
    checks: [{ type: 'contains', path: 'last-prompt.txt', text: 'turn two' }],
  }];
  const configDir = mk('dsh-ab-fake-codex-mt-');
  fs.mkdirSync(path.join(configDir, 'fixtures', 't1'), { recursive: true });
  const config = fakeConfig('codex', { tasks });
  config.adapter.model = 'gpt-test';
  const adapter = createAdapter(config.adapter, config);
  const results = await runAb({ config, configDir, adapter });
  clean(configDir);
  for (const r of results) {
    assert.equal(r.exitCode, 0, r.stderr);
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.equal(r.turns, 2);
    assert.deepEqual(r.tokens, { input: 240, output: 60 });
  }

  const second = buildCliAgentInvocation('codex', { prompt: 'turn two', cwd: '/w', env: {}, cfg: { model: 'gpt-test' }, turn: 1, turns: ['a', 'b'] });
  assert.deepEqual(second.args, ['exec', 'resume', '--last', '--full-auto', '--skip-git-repo-check', '--json', '-m', 'gpt-test', 'turn two']);
});

test('multi-turn: cursor is rejected with a clear error; invalid conversation is rejected by normalizeConfig', async () => {
  const tasks = [{ id: 't1', fixture: 'fixtures/t1', conversation: ['a', 'b'], checks: [] }];
  const results = await runFake('cursor', { tasks });
  for (const r of results) {
    assert.equal(r.exitCode, null);
    assert.match(r.stderr, /cursor adapter does not support multi-turn/);
  }
  const configDir = mk('dsh-ab-badconv-');
  fs.mkdirSync(path.join(configDir, 'fixtures', 't1'), { recursive: true });
  await assert.rejects(
    () => runAb({ config: { ...fakeConfig('claude'), tasks: [{ id: 't1', fixture: 'fixtures/t1', conversation: [{ prompt: 'ok' }, { prompt: '  ' }], checks: [] }] }, configDir, adapter: createCliAgentAdapter('claude', {}) }),
    /task t1: conversation\[1\] needs a non-empty prompt/,
  );
  await assert.rejects(
    () => runAb({ config: { ...fakeConfig('claude'), tasks: [{ id: 't1', fixture: 'fixtures/t1', conversation: [], checks: [] }] }, configDir, adapter: createCliAgentAdapter('claude', {}) }),
    /task t1: conversation must be a non-empty list/,
  );
  await assert.rejects(
    () => runAb({ config: { ...fakeConfig('claude'), tasks: [{ id: 't1', fixture: 'fixtures/t1', checks: [] }] }, configDir, adapter: createCliAgentAdapter('claude', {}) }),
    /each task needs id, prompt, fixture/,
  );
  clean(configDir);
});
