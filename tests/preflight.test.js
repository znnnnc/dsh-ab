import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { preflightDsh, preflightConfig, formatPreflight, readProfileModelConfig } from '../src/preflight.js';
import { createDshAdapter } from '../src/adapters/dsh.js';
import { doctorReport, formatDoctor } from '../src/doctor.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'src', 'cli.js');

function mk(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function cleanup(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
}

function writeHome(root, name, provider, { profile = 'headless' } = {}) {
  const home = path.join(root, name);
  const dir = path.join(home, 'profiles', profile);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'cordis.patch.yml'), [
    "- name: '@deepseek-ai/dsh-agent-default-model'",
    '  config:',
    `    provider: ${provider}`,
    '    model: deepseek-chat',
    '',
  ].join('\n'));
  return home;
}

function saveCredentials(home) {
  fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, '.credentials.yaml'), '# fixture\n');
}

function fakeInstall(root) {
  const install = path.join(root, 'fake-install');
  fs.mkdirSync(path.join(install, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(install, 'lib', 'bin.js'), [
    "const fs = require('node:fs');",
    "fs.writeFileSync('spawned.txt', JSON.stringify(process.argv.slice(2)));",
    "console.log(JSON.stringify({ usage: { input_tokens: 3, output_tokens: 2 } }));",
    '',
  ].join('\n'));
  return install;
}

test('preflight: deepseek-account in an isolated/custom DSH home fails fast with both fixes', () => {
  const root = mk('dsh-ab-preflight-');
  try {
    const home = writeHome(root, 'isolated', 'deepseek-account');
    const res = preflightDsh({
      profile: 'headless',
      env: { DSH_HOME: home },
      defaultHome: path.join(root, 'real-home', '.dsh'),
    });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'ACCOUNT_NOT_SIGNED_IN');
    assert.equal(res.provider, 'deepseek-account');
    assert.match(res.message, /ACCOUNT_SIGN_IN_REQUIRED/);
    const text = formatPreflight(res);
    assert.match(text, /deepseek-official/);
    assert.match(text, /DEEPSEEK_API_KEY/);
    assert.match(text, /DSH_HOME/);
    assert.match(text, /DSH_AB_SKIP_PREFLIGHT=1/);
  } finally {
    cleanup(root);
  }
});

test('preflight: account provider with a credentials file still warns in a custom home, passes in the real home', () => {
  const root = mk('dsh-ab-preflight-');
  try {
    const home = writeHome(root, 'isolated', 'deepseek-account');
    saveCredentials(home);
    const custom = preflightDsh({ profile: 'headless', env: { DSH_HOME: home }, defaultHome: path.join(root, 'real-home', '.dsh') });
    assert.equal(custom.ok, false);
    assert.equal(custom.code, 'ACCOUNT_IN_ISOLATED_HOME');

    const real = preflightDsh({ profile: 'headless', env: { DSH_HOME: home }, defaultHome: home });
    assert.equal(real.ok, true);
    assert.equal(real.customHome, false);

    const override = preflightDsh({
      profile: 'headless',
      env: { DSH_HOME: home, DSH_AB_ALLOW_ISOLATED_ACCOUNT: '1' },
      defaultHome: path.join(root, 'real-home', '.dsh'),
    });
    assert.equal(override.ok, true);
  } finally {
    cleanup(root);
  }
});

test('preflight: account provider in the default home without credentials fails as not signed in', () => {
  const root = mk('dsh-ab-preflight-');
  try {
    const home = writeHome(root, 'real', 'deepseek-account');
    const res = preflightDsh({ profile: 'headless', env: { DSH_HOME: home }, defaultHome: home });
    assert.equal(res.ok, false);
    assert.equal(res.code, 'ACCOUNT_NOT_SIGNED_IN');
    assert.match(res.message, /没有登录凭据/);
  } finally {
    cleanup(root);
  }
});

test('preflight: deepseek-official needs DEEPSEEK_API_KEY or a saved credential', () => {
  const root = mk('dsh-ab-preflight-');
  try {
    const home = writeHome(root, 'api', 'deepseek-official');
    const defaultHome = path.join(root, 'real-home', '.dsh');
    const missing = preflightDsh({ profile: 'headless', env: { DSH_HOME: home }, defaultHome });
    assert.equal(missing.ok, false);
    assert.equal(missing.code, 'MISSING_API_KEY');
    assert.match(missing.message, /MISSING_CREDENTIAL/);
    assert.match(missing.message, /DEEPSEEK_API_KEY/);

    const withEnv = preflightDsh({ profile: 'headless', env: { DSH_HOME: home, DEEPSEEK_API_KEY: 'sk-test' }, defaultHome });
    assert.equal(withEnv.ok, true);

    const blankEnv = preflightDsh({ profile: 'headless', env: { DSH_HOME: home, DEEPSEEK_API_KEY: '   ' }, defaultHome });
    assert.equal(blankEnv.ok, false);

    saveCredentials(home);
    const withCred = preflightDsh({ profile: 'headless', env: { DSH_HOME: home }, defaultHome });
    assert.equal(withCred.ok, true);
  } finally {
    cleanup(root);
  }
});

test('preflight: unknown provider is left alone; profile patch overrides the home-wide patch', () => {
  const root = mk('dsh-ab-preflight-');
  try {
    const none = preflightDsh({ profile: 'headless', env: { DSH_HOME: path.join(root, 'empty') }, defaultHome: path.join(root, 'real', '.dsh') });
    assert.equal(none.ok, true);
    assert.equal(none.provider, null);

    const home = writeHome(root, 'override', 'deepseek-official');
    fs.writeFileSync(path.join(home, 'cordis.patch.yml'), [
      "- name: '@deepseek-ai/dsh-agent-default-model'",
      '  config:',
      '    provider: deepseek-account',
      '',
    ].join('\n'));
    const info = readProfileModelConfig('headless', { home });
    assert.equal(info.provider, 'deepseek-official');
    const res = preflightDsh({
      profile: 'headless',
      env: { DSH_HOME: home, DEEPSEEK_API_KEY: 'sk-test' },
      defaultHome: path.join(root, 'real-home', '.dsh'),
    });
    assert.equal(res.ok, true);
    assert.equal(res.provider, 'deepseek-official');
  } finally {
    cleanup(root);
  }
});

test('preflightConfig: only dsh variants are checked, and DSH_AB_SKIP_PREFLIGHT disables it', () => {
  const root = mk('dsh-ab-preflight-');
  try {
    const home = writeHome(root, 'isolated', 'deepseek-account');
    const cfg = {
      adapter: { type: 'dsh', profile: 'headless' },
      variants: [
        { id: 'baseline' },
        { id: 'candidate', platform: 'command' },
      ],
    };
    const env = { DSH_HOME: home };
    const failures = preflightConfig(cfg, env, { defaultHome: path.join(root, 'real-home', '.dsh') });
    assert.equal(failures.length, 1);
    assert.equal(failures[0].variantId, 'baseline');
    assert.equal(preflightConfig(cfg, { ...env, DSH_AB_SKIP_PREFLIGHT: '1' }, { defaultHome: path.join(root, 'real-home', '.dsh') }).length, 0);
  } finally {
    cleanup(root);
  }
});

test('dsh adapter: preflight blocks the spawn instead of waiting for a timeout', async () => {
  const root = mk('dsh-ab-preflight-');
  try {
    const home = writeHome(root, 'isolated', 'deepseek-account');
    const install = fakeInstall(root);
    const cwd = path.join(root, 'ws');
    fs.mkdirSync(cwd);
    const adapter = createDshAdapter({ profile: 'headless' });
    const started = Date.now();
    const r = await adapter.run({
      prompt: 'hello', cwd, variant: { id: 'baseline' }, trial: 1,
      env: {
        DSH_HOME: home,
        DSH_NODE_EXECUTABLE: process.execPath,
        DSH_INSTALL_DIR: install,
        DSH_AB_SESSIONS_DIR: path.join(root, 'sessions'),
      },
      timeoutMs: 60000,
    });
    assert.equal(r.exitCode, null);
    assert.ok(Date.now() - started < 3000);
    assert.match(r.stderr, /启动前预检|预检/);
    assert.match(r.stderr, /deepseek-account/);
    assert.match(r.stderr, /ACCOUNT_SIGN_IN_REQUIRED/);
    assert.equal(fs.existsSync(path.join(cwd, 'spawned.txt')), false);
  } finally {
    cleanup(root);
  }
});

test('CLI run: preflight failure exits 1 before creating a workspace or spawning the fake dsh', () => {
  const root = mk('dsh-ab-preflight-');
  try {
    const home = writeHome(root, 'isolated', 'deepseek-account');
    const install = fakeInstall(root);
    fs.mkdirSync(path.join(root, 'fixtures', 't1'), { recursive: true });
    const cfgPath = path.join(root, 'ab.yaml');
    fs.writeFileSync(cfgPath, [
      'adapter:',
      '  type: dsh',
      '  profile: headless',
      'tasks:',
      '  - id: t1',
      '    prompt: "hi"',
      '    fixture: fixtures/t1',
      '    checks:',
      '      - type: file_exists',
      '        path: spawned.txt',
      'variants:',
      '  - id: baseline',
      '    env:',
      `      DSH_HOME: ${JSON.stringify(home)}`,
      `      DSH_INSTALL_DIR: ${JSON.stringify(install)}`,
      '  - id: candidate',
      '',
    ].join('\n'));
    const r = spawnSync(process.execPath, [CLI, 'run', cfgPath], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, DSH_NODE_EXECUTABLE: process.execPath },
      timeout: 30000,
    });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /启动前预检失败/);
    assert.match(r.stderr, /deepseek-account/);
    assert.match(r.stderr, /deepseek-official/);
    assert.equal(fs.existsSync(path.join(root, 'ab-report.html')), false);
    assert.equal(fs.existsSync(path.join(root, 'spawned.txt')), false);
  } finally {
    cleanup(root);
  }
});

test('dsh adapter: a timed-out child is killed promptly and reported as timed out', async () => {
  const root = mk('dsh-ab-timeout-');
  try {
    const home = writeHome(root, 'api', 'deepseek-official');
    const install = path.join(root, 'fake-install');
    fs.mkdirSync(path.join(install, 'lib'), { recursive: true });
    fs.writeFileSync(path.join(install, 'lib', 'bin.js'), [
      "const fs = require('node:fs');",
      "fs.writeFileSync('started.txt', String(process.pid));",
      'setInterval(() => {}, 1000);',
      '',
    ].join('\n'));
    const cwd = path.join(root, 'ws');
    fs.mkdirSync(cwd);
    const adapter = createDshAdapter({ profile: 'headless' });
    const started = Date.now();
    const r = await adapter.run({
      prompt: 'hang', cwd, variant: { id: 'baseline' }, trial: 1,
      env: {
        DSH_HOME: home,
        DEEPSEEK_API_KEY: 'sk-test',
        DSH_NODE_EXECUTABLE: process.execPath,
        DSH_INSTALL_DIR: install,
        DSH_AB_SESSIONS_DIR: path.join(root, 'sessions'),
      },
      timeoutMs: 800,
    });
    const elapsed = Date.now() - started;
    assert.equal(r.exitCode, null);
    assert.match(r.stderr, /timed out/);
    assert.ok(elapsed < 10000, `timed out child took ${elapsed} ms to die`);
    assert.equal(fs.existsSync(path.join(cwd, 'started.txt')), true);
  } finally {
    cleanup(root);
  }
});

test('doctor: reports the preflight failure, formats it and exits non-zero from the CLI', () => {
  const root = mk('dsh-ab-doctor-');
  try {
    const home = writeHome(root, 'isolated', 'deepseek-account');
    const install = fakeInstall(root);
    fs.mkdirSync(path.join(root, 'fixtures', 't1'), { recursive: true });
    const cfgPath = path.join(root, 'ab.yaml');
    fs.writeFileSync(cfgPath, [
      'adapter:',
      '  type: dsh',
      '  profile: headless',
      'tasks:',
      '  - id: t1',
      '    prompt: "hi"',
      '    fixture: fixtures/t1',
      '    checks:',
      '      - type: file_exists',
      '        path: x',
      'variants:',
      '  - id: baseline',
      '  - id: candidate',
      '',
    ].join('\n'));
    const env = {
      ...process.env,
      DSH_HOME: home,
      DEEPSEEK_API_KEY: 'sk-test',
      DSH_NODE_EXECUTABLE: process.execPath,
      DSH_INSTALL_DIR: install,
    };
    const rep = doctorReport({ configPath: cfgPath, env, platform: process.platform, nodeVersion: '22.0.0' });
    assert.equal(rep.ok, false);
    assert.equal(rep.preflight.length, 1);
    assert.equal(rep.preflight[0].ok, false);
    assert.match(formatDoctor(rep), /\[!!\] DSH 预检/);
    const cli = spawnSync(process.execPath, [CLI, 'doctor', cfgPath], { cwd: root, encoding: 'utf8', env, timeout: 30000 });
    assert.equal(cli.status, 1, cli.stdout + cli.stderr);
    assert.match(cli.stdout, /\[!!\] DSH 预检/);
  } finally {
    cleanup(root);
  }
});
