import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from '../src/yaml.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PLUGIN_DIR = path.join(ROOT, 'dsh-plugin');

const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'package.json'), 'utf8'));

test('plugin manifest declares a dsh bundle patch that exists', () => {
  assert.equal(manifest.name, 'dsh-ab-plugin');
  assert.equal(manifest.type, 'module');
  assert.equal(manifest.dependencies, undefined);
  const patchRel = manifest.dsh?.bundle?.patch;
  assert.equal(typeof patchRel, 'string');
  const patchPath = path.join(PLUGIN_DIR, patchRel);
  assert.ok(fs.existsSync(patchPath), 'patch file exists');
  for (const file of manifest.files) {
    if (file.includes('*')) continue;
    assert.ok(fs.existsSync(path.join(PLUGIN_DIR, file)), `files entry exists: ${file}`);
  }
});

test('plugin patch inserts the plugin by package name', () => {
  const patch = parseYaml(fs.readFileSync(path.join(PLUGIN_DIR, manifest.dsh.bundle.patch), 'utf8'));
  assert.ok(Array.isArray(patch));
  const inserted = patch[0].insert;
  assert.ok(Array.isArray(inserted));
  assert.equal(inserted[0].id, 'dsh-ab');
  assert.equal(inserted[0].name, manifest.name);
});

test('plugin locales are valid JSON with meta title and description', () => {
  for (const lang of ['en', 'zh']) {
    const doc = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, 'locale', `${lang}.json`), 'utf8'));
    assert.ok(doc.meta.title.length > 0);
    assert.ok(doc.meta.description.length > 0);
  }
  const icon = fs.readFileSync(path.join(PLUGIN_DIR, 'icon.svg'), 'utf8');
  assert.match(icon, /<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
});

test('apply registers a user- and model-invocable dsh-ab skill', async () => {
  const plugin = await import('../dsh-plugin/index.js');
  const calls = [];
  const ctx = { skills: { register: (skill) => { calls.push(skill); return () => {}; } } };
  plugin.apply(ctx);
  assert.equal(calls.length, 1);
  const skill = calls[0];
  assert.equal(skill.name, 'dsh-ab');
  assert.ok(skill.description.length > 20);
  assert.equal(skill.invocation.userInvocable, true);
  assert.equal(skill.invocation.modelInvocable, true);
  assert.equal(skill.source, 'runtime');
  for (const cmd of ['doctor', 'packs', 'init', 'validate', 'run', '--format both', 'hiddenTests', 'conversation']) {
    assert.ok(skill.content.includes(cmd), `skill content mentions ${cmd}`);
  }
  assert.ok(!skill.content.includes('{{CLI}}'));
});

test('plugin resolves the repo CLI and falls back to npx dsh-ab', async () => {
  const plugin = await import('../dsh-plugin/index.js');
  const resolved = plugin.resolveCli();
  assert.ok(resolved, 'repo CLI resolved');
  assert.equal(resolved, path.join(ROOT, 'src', 'cli.js'));
  assert.ok(fs.existsSync(resolved));

  const local = plugin.buildSkillContent(resolved);
  assert.ok(local.includes(`node "${resolved}"`));
  const fallback = plugin.buildSkillContent(null);
  assert.ok(fallback.includes('npx dsh-ab'));
  assert.ok(!fallback.includes('node "'));
});

test('DSH_AB_CLI overrides the resolved CLI path', async () => {
  const plugin = await import('../dsh-plugin/index.js');
  const prev = process.env.DSH_AB_CLI;
  try {
    process.env.DSH_AB_CLI = path.join(ROOT, 'src', 'cli.js');
    assert.equal(plugin.resolveCli(), path.join(ROOT, 'src', 'cli.js'));
    process.env.DSH_AB_CLI = path.join(ROOT, 'no-such-cli.js');
    assert.equal(plugin.resolveCli(), path.join(ROOT, 'src', 'cli.js'));
  } finally {
    if (prev === undefined) delete process.env.DSH_AB_CLI;
    else process.env.DSH_AB_CLI = prev;
  }
});
