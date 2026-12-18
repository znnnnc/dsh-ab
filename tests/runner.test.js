import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeConfig, runAb, runOne } from '../src/runner.js';
import { parseYaml } from '../src/yaml.js';

function makeFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-fx-'));
  fs.writeFileSync(path.join(dir, 'input.json'), JSON.stringify({ name: 'demo', version: '1.0.0' }), 'utf8');
  return dir;
}

function baseConfig(fixtureDir, extra = {}) {
  return {
    adapter: { type: 'command' },
    trials: 1,
    timeoutMs: 5000,
    tasks: [{
      id: 'json-version',
      prompt: 'bump version',
      fixture: fixtureDir,
      checks: [{ type: 'json_field', path: 'out/result.json', field: 'version', equals: '2.0.0' }],
    }],
    variants: [
      { id: 'baseline', command: 'node -e "console.log(\'base\')"' },
      { id: 'candidate', command: 'node -e "require(\'fs\').mkdirSync(\'out\',{recursive:true});require(\'fs\').writeFileSync(\'out/result.json\',JSON.stringify({name:\'demo\',version:\'2.0.0\'}))"' },
    ],
    ...extra,
  };
}

test('normalizeConfig validates required shapes and applies defaults', () => {
  const cfg = normalizeConfig({ tasks: [{ id: 'a', prompt: 'p', fixture: 'f' }], variants: [{ id: 'x' }, { id: 'y' }] });
  assert.equal(cfg.trials, 1);
  assert.equal(cfg.timeoutMs, 180000);
  assert.equal(cfg.adapter.type, 'dsh');
  assert.equal(cfg.adapter.profile, 'headless');
  assert.throws(() => normalizeConfig({ tasks: [], variants: [{ id: 'x' }, { id: 'y' }] }), /tasks is empty/);
  assert.throws(() => normalizeConfig({ tasks: [{ id: 'a', prompt: 'p', fixture: 'f' }], variants: [{ id: 'x' }, { id: 'y' }, { id: 'z' }] }), /exactly 2/);
  assert.throws(() => normalizeConfig({ tasks: [{ id: 'a', prompt: 'p', fixture: 'f' }], variants: [{ id: 'x' }, { id: 'x' }] }), /distinct/);
  assert.throws(() => normalizeConfig({ tasks: [{ id: 'a', fixture: 'f' }], variants: [{ id: 'x' }, { id: 'y' }] }), /id, prompt, fixture/);
});

test('runOne runs in a fresh copy: baseline fails, candidate passes, fixture untouched', async () => {
  const fx = makeFixture();
  const cfg = normalizeConfig(baseConfig(fx));
  const seen = [];
  const adapter = {
    name: 'fake',
    async run(ctx) {
      seen.push(ctx);
      ctx.env.DSH_AB_PROBE = '1';
      if (ctx.variant.id === 'candidate') {
        fs.mkdirSync(path.join(ctx.cwd, 'out'), { recursive: true });
        fs.writeFileSync(path.join(ctx.cwd, 'out', 'result.json'), JSON.stringify({ name: 'demo', version: '2.0.0' }));
      }
      return { exitCode: 0, stdout: 'ok', stderr: '', durationMs: 5, tokens: { input: 1, output: 2 } };
    },
  };
  const b = await runOne({ cfg, task: cfg.tasks[0], variant: cfg.variants[0], trial: 1, configDir: fx, adapter });
  const c = await runOne({ cfg, task: cfg.tasks[0], variant: cfg.variants[1], trial: 1, configDir: fx, adapter });
  assert.equal(b.passed, false);
  assert.equal(c.passed, true);
  assert.equal(b.checks[0].ok, false);
  assert.equal(c.checks[0].ok, true);
  assert.notEqual(seen[0].cwd, seen[1].cwd);
  assert.equal(seen[0].cwd.startsWith(fs.realpathSync(os.tmpdir())), true);
  assert.equal(fs.existsSync(path.join(fx, 'out', 'result.json')), false, 'fixture must stay untouched');
  assert.equal(fs.existsSync(seen[0].cwd), false, 'temp workspace must be cleaned up');
  assert.equal(fs.existsSync(seen[1].cwd), false);
  assert.equal(seen[0].prompt, 'bump version');
  assert.equal(seen[0].timeoutMs, 5000);
  fs.rmSync(fx, { recursive: true, force: true });
});

test('variant files and env are applied to the temp copy; escaping file paths are rejected', async () => {
  const fx = makeFixture();
  const cfg = normalizeConfig(baseConfig(fx));
  cfg.variants[0].files = [{ path: '.dsh-ab/note.md', content: 'hello' }];
  cfg.variants[0].env = { MY_FLAG: 'yes' };
  cfg.variants[0].command = 'node -e "require(\'fs\').writeFileSync(\'out.txt\', process.env.MY_FLAG + \':\' + require(\'fs\').readFileSync(\'.dsh-ab/note.md\',\'utf8\'))"';
  const task = { ...cfg.tasks[0], checks: [{ type: 'contains', path: 'out.txt', text: 'yes:hello' }] };
  const adapter = {
    name: 'fake',
    async run({ cwd, env }) {
      const fsmod = await import('node:fs');
      fsmod.writeFileSync(path.join(cwd, 'out.txt'), `${env.MY_FLAG}:${fsmod.readFileSync(path.join(cwd, '.dsh-ab', 'note.md'), 'utf8')}`);
      return { exitCode: 0, stdout: '', stderr: '', durationMs: 1, tokens: null };
    },
  };
  const ok = await runOne({ cfg, task, variant: cfg.variants[0], trial: 1, configDir: fx, adapter });
  assert.equal(ok.passed, true);

  const bad = normalizeConfig(baseConfig(fx));
  bad.variants[0].files = [{ path: '../escape.txt', content: 'x' }];
  const r = await runOne({ cfg: bad, task: bad.tasks[0], variant: bad.variants[0], trial: 1, configDir: fx, adapter });
  assert.equal(r.passed, false);
  assert.equal(r.exitCode, null);
  assert.match(r.stderr, /escapes workspace/);
  fs.rmSync(fx, { recursive: true, force: true });
});

test('runAb iterates task x trial x variant and a throwing adapter becomes a failed run', async () => {
  const fx = makeFixture();
  const cfg = normalizeConfig({ ...baseConfig(fx), trials: 2 });
  const calls = [];
  const adapter = {
    name: 'fake',
    async run(ctx) {
      calls.push(`${ctx.taskId}|${ctx.variant.id}|${ctx.trial}`);
      if (ctx.trial === 2 && ctx.variant.id === 'candidate') throw new Error('boom');
      return { exitCode: 0, stdout: '', stderr: '', durationMs: 1, tokens: null };
    },
  };
  const results = await runAb({ config: cfg, configDir: fx, adapter });
  assert.equal(results.length, 4);
  assert.deepEqual(calls, ['json-version|baseline|1', 'json-version|candidate|1', 'json-version|baseline|2', 'json-version|candidate|2']);
  const boom = results.find((r) => r.trial === 2 && r.variantId === 'candidate');
  assert.equal(boom.passed, false);
  assert.match(boom.stderr, /boom/);
  fs.rmSync(fx, { recursive: true, force: true });
});

test('the bundled template parses and normalizes', () => {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const cfg = normalizeConfig(parseYaml(fs.readFileSync(path.join(ROOT, 'template', 'ab.yaml'), 'utf8')));
  assert.equal(cfg.tasks.length, 2);
  assert.equal(cfg.variants[1].id, 'candidate');
});
