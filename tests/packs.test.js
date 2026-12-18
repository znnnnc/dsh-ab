import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../src/yaml.js';
import { normalizeConfig } from '../src/runner.js';
import { runChecks } from '../src/checks.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACKS = path.join(ROOT, 'packs');
const CLI = path.join(ROOT, 'src', 'cli.js');
const NODE_DIR = path.dirname(process.execPath);
const NODE_ENV = { PATH: NODE_DIR + path.delimiter + (process.env.PATH || '') };

function tmpdir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function withNodeEnv(checks) {
  return checks.map((c) => (c.type === 'exit_code' ? { ...c, env: { ...(c.env || {}), ...NODE_ENV } } : c));
}

const packNames = fs.readdirSync(PACKS, { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(PACKS, d.name, 'ab.yaml')))
  .map((d) => d.name);

test('at least three packs ship: code fix, structured extraction, skill editing', () => {
  for (const name of ['fix-bug', 'json-extract', 'skill-fix']) assert.ok(packNames.includes(name), `missing pack ${name}`);
});

for (const name of packNames) {
  test(`pack ${name}: config valid, starts failing, reference solution passes all checks`, () => {
    const dir = tmpdir(`dsh-ab-pack-${name}-`);
    fs.cpSync(path.join(PACKS, name), dir, { recursive: true });
    const cfg = normalizeConfig(parseYaml(fs.readFileSync(path.join(dir, 'ab.yaml'), 'utf8')));
    assert.equal(cfg.adapter.type, 'dsh');
    assert.deepEqual(cfg.variants.map((v) => v.id), ['baseline', 'candidate']);
    assert.ok(cfg.tasks.length >= 1);
    for (const task of cfg.tasks) {
      const fixture = path.join(dir, task.fixture);
      assert.ok(fs.existsSync(fixture), `missing fixture ${task.fixture}`);
      assert.ok(task.checks && task.checks.length >= 2, 'each task needs checks');
      const solution = path.join(dir, 'solution', path.basename(task.fixture));
      assert.ok(fs.existsSync(solution), `missing solution for ${task.fixture}`);

      const ws = tmpdir('dsh-ab-pack-ws-');
      fs.cpSync(fixture, ws, { recursive: true });
      const before = runChecks(withNodeEnv(task.checks), ws, {});
      assert.ok(before.some((r) => !r.ok), `${name}/${task.id}: raw fixture should not pass all checks`);

      fs.cpSync(solution, ws, { recursive: true });
      const after = runChecks(withNodeEnv(task.checks), ws, {});
      const failed = after.filter((r) => !r.ok).map((r) => `${r.type}: ${r.detail}`);
      assert.deepEqual(failed, [], `${name}/${task.id}: solution should pass`);
      fs.rmSync(ws, { recursive: true, force: true });
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
}

test('CLI: packs lists all packs; init --pack copies ab.yaml, fixtures and solution (no README)', () => {
  const list = spawnSync(process.execPath, [CLI, 'packs'], { encoding: 'utf8' });
  assert.equal(list.status, 0);
  for (const name of packNames) assert.match(list.stdout, new RegExp(`\\b${name}\\b`));

  const out = tmpdir('dsh-ab-init-pack-');
  const init = spawnSync(process.execPath, [CLI, 'init', '--pack', 'json-extract', out], { encoding: 'utf8' });
  assert.equal(init.status, 0, init.stderr);
  for (const rel of ['ab.yaml', 'fixtures/order/inbox/order.txt', 'solution/order/out/order.json']) {
    assert.ok(fs.existsSync(path.join(out, rel)), `missing ${rel}`);
  }
  assert.equal(fs.existsSync(path.join(out, 'README.md')), false);

  const val = spawnSync(process.execPath, [CLI, 'validate', path.join(out, 'ab.yaml')], { encoding: 'utf8' });
  assert.equal(val.status, 0, val.stderr);
  assert.match(val.stdout, /task order-to-json: fixture=fixtures\/order, checks=7/);

  const again = spawnSync(process.execPath, [CLI, 'init', '--pack', 'json-extract', out], { encoding: 'utf8' });
  assert.equal(again.status, 0);
  assert.match(again.stdout, /skip \(exists\): ab\.yaml/);

  fs.rmSync(out, { recursive: true, force: true });
});

test('CLI: init --pack with an unknown or missing pack name fails with a helpful message', () => {
  const bad = spawnSync(process.execPath, [CLI, 'init', '--pack', 'nope'], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /没有任务包 "nope"/);
  assert.match(bad.stderr, /fix-bug/);
  const missing = spawnSync(process.execPath, [CLI, 'init', '--pack'], { encoding: 'utf8' });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /--pack 后面需要任务包名字/);
});
