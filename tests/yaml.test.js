import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml, parseScalar } from '../src/yaml.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('parseScalar handles types', () => {
  assert.equal(parseScalar('42'), 42);
  assert.equal(parseScalar('true'), true);
  assert.equal(parseScalar('null'), null);
  assert.equal(parseScalar('"2.0.0"'), '2.0.0');
  assert.equal(parseScalar("'it''s'"), "it's");
  assert.deepEqual(parseScalar('[a, b, 3]'), ['a', 'b', 3]);
  assert.deepEqual(parseScalar('[]'), []);
  assert.equal(parseScalar('plain text'), 'plain text');
});

test('parseYaml parses the bundled template', () => {
  const text = fs.readFileSync(path.join(ROOT, 'template', 'ab.yaml'), 'utf8');
  const cfg = parseYaml(text);
  assert.equal(cfg.adapter.type, 'command');
  assert.equal(cfg.trials, 1);
  assert.equal(cfg.timeoutMs, 30000);
  assert.equal(cfg.tasks.length, 2);
  assert.equal(cfg.tasks[0].id, 'json-version');
  assert.equal(cfg.tasks[0].fixture, 'fixtures/json-task');
  assert.deepEqual(cfg.tasks[0].checks[0], { type: 'file_exists', path: 'out/result.json' });
  assert.equal(cfg.tasks[0].checks[1].equals, '2.0.0');
  assert.equal(cfg.tasks[1].checks[2].type, 'not_contains');
  assert.equal(cfg.variants.length, 2);
  assert.equal(cfg.variants[0].id, 'baseline');
  assert.equal(cfg.variants[1].id, 'candidate');
  assert.equal(cfg.variants[1].command, 'node write.js');
});

test('comments, block scalars, quoted keys, blank lines', () => {
  const cfg = parseYaml([
    '# top comment',
    'name: "demo # not a comment"   # trailing comment',
    'desc: |',
    '  line one',
    '  line two',
    'folded: >-',
    '  a',
    '  b',
    'items:',
    '  - id: one',
    '    value: 1',
    '  - id: two',
    '    value: 2',
  ].join('\n'));
  assert.equal(cfg.name, 'demo # not a comment');
  assert.equal(cfg.desc, 'line one\nline two\n');
  assert.equal(cfg.folded, 'a b');
  assert.deepEqual(cfg.items, [{ id: 'one', value: 1 }, { id: 'two', value: 2 }]);
});

test('block scalars keep blank lines, --- markers, # and indentation literally', () => {
  const cfg = parseYaml([
    'file: |',
    '  ---',
    '  name: demo',
    '',
    '  # heading',
    '  - indented',
    '  ---',
    'next: 1',
  ].join('\n'));
  assert.equal(cfg.file, '---\nname: demo\n\n# heading\n- indented\n---\n');
  assert.equal(cfg.next, 1);
});

test('bad indentation throws', () => {
  assert.throws(() => parseYaml('a:\n  b: 1\n c: 2\n'));
});
