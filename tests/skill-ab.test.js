import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../src/yaml.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'src', 'cli.js');
const EXAMPLE = path.join(ROOT, 'examples', 'skill-ab');

function mk(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function workspace() {
  const dir = mk('dsh-ab-skill-ws-');
  fs.cpSync(path.join(EXAMPLE, 'fixtures', 'format-bytes'), dir, { recursive: true });
  fs.copyFileSync(path.join(EXAMPLE, 'hidden', 'format-bytes', 'test.js'), path.join(dir, 'test.js'));
  return dir;
}

test('skill-ab: ab.yaml is valid and its inline ab-skill matches the readable source file', () => {
  const val = spawnSync(process.execPath, [CLI, 'validate', path.join(EXAMPLE, 'ab.yaml')], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(val.status, 0, val.stderr + val.stdout);
  const cfg = parseYaml(fs.readFileSync(path.join(EXAMPLE, 'ab.yaml'), 'utf8'));
  assert.equal(cfg.adapter.type, 'dsh');
  const candidate = cfg.variants.find((v) => v.id === 'candidate');
  const file = candidate.files.find((f) => f.path === '.dsh/skills/ab-skill/SKILL.md');
  const source = fs.readFileSync(path.join(EXAMPLE, 'skills', 'ab-skill', 'SKILL.md'), 'utf8');
  assert.equal(file.content.trim(), source.trim());
  assert.equal(cfg.variants.find((v) => v.id === 'baseline').files, undefined);
});

test('skill-ab: hidden tests fail on the stub, pass on the reference solution', () => {
  const stub = workspace();
  const sol = workspace();
  try {
    const r1 = spawnSync(process.execPath, ['test.js'], { cwd: stub, encoding: 'utf8' });
    assert.notEqual(r1.status, 0);
    assert.match(r1.stderr, /not implemented/);

    fs.copyFileSync(path.join(EXAMPLE, 'solution', 'format-bytes', 'format.js'), path.join(sol, 'format.js'));
    const r2 = spawnSync(process.execPath, ['test.js'], { cwd: sol, encoding: 'utf8' });
    assert.equal(r2.status, 0, r2.stderr + r2.stdout);
    assert.match(r2.stdout, /all 13 cases passed/);
  } finally {
    fs.rmSync(stub, { recursive: true, force: true });
    fs.rmSync(sol, { recursive: true, force: true });
  }
});

test('skill-ab: the fake dsh gives a zero-cost baseline 0/1 vs candidate 1/1 comparison', () => {
  const out = mk('dsh-ab-skill-out-');
  try {
    const fakeHome = path.join(EXAMPLE, 'fake-dsh-home');
    const fakeInstall = path.join(EXAMPLE, 'fake-dsh');
    const env = {
      ...process.env,
      DSH_NODE_EXECUTABLE: process.execPath,
      DSH_INSTALL_DIR: fakeInstall,
      DSH_HOME: fakeHome,
      DEEPSEEK_API_KEY: 'sk-fake',
      DSH_AB_SESSIONS_DIR: path.join(fakeHome, 'sessions'),
    };
    const run = spawnSync(process.execPath, [CLI, 'run', path.join(EXAMPLE, 'ab.yaml'), '--format', 'both', '--out', path.join(out, 'report.html')], {
      cwd: ROOT, encoding: 'utf8', env, timeout: 60000,
    });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    assert.match(run.stdout, /baseline\s+0\/1 \(0%\)/);
    assert.match(run.stdout, /candidate\s+1\/1 \(100%\)/);
    assert.match(run.stdout, /RESULT: candidate wins \(\+100 pts\)/);
    assert.equal(fs.existsSync(path.join(out, 'report.html')), true);
    assert.equal(fs.existsSync(path.join(out, 'report.md')), true);

    const doc = spawnSync(process.execPath, [CLI, 'doctor', path.join(EXAMPLE, 'ab.yaml')], {
      cwd: ROOT, encoding: 'utf8', env, timeout: 30000,
    });
    assert.equal(doc.status, 0, doc.stderr + doc.stdout);
    assert.match(doc.stdout, /\[OK\] DSH 预检 profile "headless": provider=deepseek-official/);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
