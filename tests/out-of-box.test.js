import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveDshCli } from '../src/dsh-cli.js';
import { ensureAutoDshHome, preflightConfig, preflightDsh } from '../src/preflight.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'src', 'cli.js');
const EXAMPLE = path.join(ROOT, 'examples', 'skill-ab');

function mk(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function copyExample() {
  const dir = mk('dsh-ab-oob-ex-');
  fs.cpSync(EXAMPLE, path.join(dir, 'example'), {
    recursive: true,
    filter: (src) => !/\\ab-report\.(html|md)$/.test(src),
  });
  return path.join(dir, 'example');
}

function baseEnv(extra = {}) {
  const empty = mk('dsh-ab-oob-empty-');
  const home = mk('dsh-ab-oob-home-');
  return {
    root: path.dirname(empty),
    env: {
      ...process.env,
      DSH_HOME: '',
      DSH_AB_DSH_CMD: '',
      DSH_NODE_EXECUTABLE: '',
      DSH_INSTALL_DIR: '',
      DEEPSEEK_API_KEY: '',
      HOME: home,
      USERPROFILE: home,
      LOCALAPPDATA: empty,
      ...extra,
    },
    cleanup() {
      fs.rmSync(empty, { recursive: true, force: true });
      fs.rmSync(home, { recursive: true, force: true });
    },
  };
}

test('resolveDshCli: env override, then PATH, then Windows desktop auto-detection', () => {
  const root = mk('dsh-ab-oob-desktop-');
  try {
    const appDir = path.join(root, 'Programs', 'DeepSeek Harness');
    fs.mkdirSync(path.join(appDir, 'resources'), { recursive: true });
    fs.writeFileSync(path.join(appDir, 'DeepSeek Harness.exe'), '');
    fs.writeFileSync(path.join(appDir, 'resources', 'app.asar'), '');

    const desktopEnv = { PATH: '', LOCALAPPDATA: root, PATHEXT: '.CMD' };
    const desktop = resolveDshCli(desktopEnv, 'win32');
    assert.equal(desktop.found, true);
    assert.equal(desktop.source, 'desktop');
    assert.equal(desktop.electron, true);
    assert.equal(desktop.cmd, path.join(appDir, 'DeepSeek Harness.exe'));
    assert.equal(desktop.prefix[0], path.join(appDir, 'resources', 'app.asar', 'dsh', 'lib', 'bin.js'));

    const binDir = path.join(root, 'bin');
    fs.mkdirSync(binDir);
    fs.writeFileSync(path.join(binDir, 'dsh.CMD'), '@echo off\r\n');
    const pathFirst = resolveDshCli({ PATH: binDir, LOCALAPPDATA: root, PATHEXT: '.CMD' }, 'win32');
    assert.equal(pathFirst.source, 'path');
    assert.equal(pathFirst.path, path.join(binDir, 'dsh.CMD'));
    assert.equal(pathFirst.shell, true);

    const override = resolveDshCli({ PATH: binDir, DSH_AB_DSH_CMD: 'dsh', LOCALAPPDATA: root, PATHEXT: '.CMD' }, 'win32');
    assert.equal(override.source, 'env');
    assert.equal(override.found, true);

    const missing = resolveDshCli({ PATH: '', LOCALAPPDATA: path.join(root, 'none') }, 'win32');
    assert.equal(missing.found, false);
    assert.match(missing.hint, /找不到 DSH CLI/);
    assert.match(missing.hint, /DSH_AB_DSH_CMD/);

    const badOverride = resolveDshCli({ PATH: '', DSH_AB_DSH_CMD: path.join(root, 'gone.cmd') }, 'win32');
    assert.equal(badOverride.found, false);
    assert.match(badOverride.hint, /DSH_AB_DSH_CMD/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('ensureAutoDshHome: without DSH_HOME a self-contained home is generated; an explicit DSH_HOME is respected', () => {
  const root = mk('dsh-ab-oob-auto-');
  try {
    const configDir = path.join(root, 'example');
    fs.mkdirSync(configDir, { recursive: true });
    const env = { DEEPSEEK_API_KEY: 'sk-test', HOME: path.join(root, 'empty-home'), USERPROFILE: path.join(root, 'empty-home') };
    const res = preflightDsh({ profile: 'headless', env, configDir, defaultHome: path.join(root, 'empty-home', '.dsh') });
    assert.equal(res.ok, true);
    assert.equal(res.provider, 'deepseek-official');
    assert.equal(res.model, 'deepseek-flash');
    assert.equal(res.homeSource, 'auto');
    assert.equal(res.keyPresent, true);
    assert.equal(res.home, path.join(configDir, '.dsh-ab'));

    const profileDir = path.join(configDir, '.dsh-ab', 'profiles', 'headless');
    const patch = fs.readFileSync(path.join(profileDir, 'cordis.patch.yml'), 'utf8');
    assert.match(patch, /provider: deepseek-official/);
    assert.match(patch, /model: deepseek-flash/);
    assert.doesNotMatch(patch, /sk-test/);
    const manifest = JSON.parse(fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8'));
    assert.deepEqual(manifest.dsh.profile.bundles, ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-headless']);
    assert.equal(manifest.private, true);

    const install = path.join(root, 'fake-dsh');
    fs.mkdirSync(path.join(install, 'lib'), { recursive: true });
    fs.writeFileSync(path.join(install, 'lib', 'bin.js'), '');
    const cfg = {
      adapter: { type: 'dsh', profile: 'headless' },
      variants: [{ id: 'baseline' }, { id: 'candidate' }],
    };
    const failures = preflightConfig(cfg, { ...env, DSH_NODE_EXECUTABLE: process.execPath, DSH_INSTALL_DIR: install }, { configDir });
    assert.equal(failures.length, 0);

    const userHome = path.join(root, 'user-home');
    fs.mkdirSync(path.join(userHome, 'profiles', 'headless'), { recursive: true });
    fs.writeFileSync(path.join(userHome, 'profiles', 'headless', 'cordis.patch.yml'),
      "- name: '@deepseek-ai/dsh-agent-default-model'\n  config:\n    provider: deepseek-official\n    model: deepseek-chat\n");
    const otherConfig = path.join(root, 'other');
    fs.mkdirSync(otherConfig, { recursive: true });
    const userRes = preflightDsh({ profile: 'headless', env: { ...env, DSH_HOME: userHome }, configDir: otherConfig, defaultHome: path.join(root, 'empty-home', '.dsh') });
    assert.equal(userRes.ok, true);
    assert.equal(userRes.homeSource, 'user');
    assert.equal(userRes.home, userHome);
    assert.equal(fs.existsSync(path.join(otherConfig, '.dsh-ab')), false);

    const inactive = ensureAutoDshHome(otherConfig, { DSH_HOME: userHome });
    assert.equal(inactive.active, false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('CLI run works out of the box with empty HOME: auto profile + fake dsh, no DSH_HOME needed', () => {
  const example = copyExample();
  const outDir = mk('dsh-ab-oob-out-');
  const base = baseEnv({
    NODE_PATH_SAFE: '',
    DSH_NODE_EXECUTABLE: process.execPath,
    DSH_INSTALL_DIR: path.join(EXAMPLE, 'fake-dsh'),
    DEEPSEEK_API_KEY: 'sk-fake',
    DSH_AB_SESSIONS_DIR: path.join(outDir, 'sessions'),
  });
  try {
    const run = spawnSync(process.execPath, [CLI, 'run', path.join(example, 'ab.yaml'), '--format', 'markdown', '--out', path.join(outDir, 'report.md')], {
      cwd: ROOT, encoding: 'utf8', env: base.env, timeout: 60000,
    });
    assert.equal(run.status, 0, run.stderr + run.stdout);
    assert.match(run.stdout, /baseline\s+0\/1 \(0%\)/);
    assert.match(run.stdout, /candidate\s+1\/1 \(100%\)/);
    assert.match(run.stdout, /RESULT: candidate wins \(\+100 pts\)/);
    assert.equal(fs.existsSync(path.join(outDir, 'report.md')), true);

    const profileDir = path.join(example, '.dsh-ab', 'profiles', 'headless');
    const manifest = JSON.parse(fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8'));
    assert.deepEqual(manifest.dsh.profile.bundles, ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-headless']);
    const patch = fs.readFileSync(path.join(profileDir, 'cordis.patch.yml'), 'utf8');
    assert.match(patch, /provider: deepseek-official/);
    assert.match(patch, /model: deepseek-flash/);
    assert.doesNotMatch(patch, /sk-fake/);

    const doc = spawnSync(process.execPath, [CLI, 'doctor', path.join(example, 'ab.yaml')], {
      cwd: ROOT, encoding: 'utf8', env: base.env, timeout: 30000,
    });
    assert.equal(doc.status, 0, doc.stderr + doc.stdout);
    assert.match(doc.stdout, /\[OK\] dsh CLI: .*（env 覆盖）/);
    assert.match(doc.stdout, /\[OK\] DSH 预检 profile "headless": provider=deepseek-official/);
    assert.match(doc.stdout, /profile 来源=自带（.*\.dsh-ab）/);
    assert.match(doc.stdout, /key=已设置（DEEPSEEK_API_KEY）/);
  } finally {
    base.cleanup();
    fs.rmSync(example, { recursive: true, force: true });
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

test('CLI run fails fast without DEEPSEEK_API_KEY and names MISSING_CREDENTIAL', () => {
  const example = copyExample();
  const base = baseEnv({
    DSH_NODE_EXECUTABLE: process.execPath,
    DSH_INSTALL_DIR: path.join(EXAMPLE, 'fake-dsh'),
  });
  try {
    const run = spawnSync(process.execPath, [CLI, 'run', path.join(example, 'ab.yaml')], {
      cwd: ROOT, encoding: 'utf8', env: base.env, timeout: 30000,
    });
    assert.equal(run.status, 1);
    const text = run.stderr + run.stdout;
    assert.match(text, /预检失败/);
    assert.match(text, /MISSING_CREDENTIAL/);
    assert.match(text, /DEEPSEEK_API_KEY/);
    assert.match(text, /profile 来源=自带/);
    assert.match(text, /key=未设置/);
    assert.doesNotMatch(run.stderr, /\n\s+at .*:\d+:\d+/);
    assert.equal(fs.existsSync(path.join(example, 'ab-report.html')), false);
  } finally {
    base.cleanup();
    fs.rmSync(example, { recursive: true, force: true });
  }
});

test('CLI run fails fast with a friendly message when no DSH CLI can be found', () => {
  const example = copyExample();
  const empty = mk('dsh-ab-oob-empty-');
  const base = baseEnv({ DEEPSEEK_API_KEY: 'sk-fake', PATH: '', LOCALAPPDATA: empty });
  try {
    const run = spawnSync(process.execPath, [CLI, 'run', path.join(example, 'ab.yaml')], {
      cwd: ROOT, encoding: 'utf8', env: base.env, timeout: 30000,
    });
    assert.equal(run.status, 1);
    const text = run.stderr + run.stdout;
    assert.match(text, /找不到 DSH CLI/);
    assert.match(text, /DSH_AB_DSH_CMD/);
    assert.doesNotMatch(run.stderr, /\n\s+at .*:\d+:\d+/);

    const doc = spawnSync(process.execPath, [CLI, 'doctor', path.join(example, 'ab.yaml')], {
      cwd: ROOT, encoding: 'utf8', env: base.env, timeout: 30000,
    });
    assert.equal(doc.status, 1);
    assert.match(doc.stdout, /\[--\] dsh CLI: 未找到 — 找不到 DSH CLI/);
    assert.match(doc.stdout, /\[!!\] dsh 不可用：没有找到对应 CLI/);
    assert.match(doc.stdout, /profile 来源=自带/);
  } finally {
    base.cleanup();
    fs.rmSync(empty, { recursive: true, force: true });
    fs.rmSync(example, { recursive: true, force: true });
  }
});
