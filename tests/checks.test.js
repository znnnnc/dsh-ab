import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runCheck, runChecks } from '../src/checks.js';

function ws(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-ab-check-'));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
  }
  return dir;
}

test('file_exists and file_absent', () => {
  const d = ws({ 'a.txt': 'hi' });
  assert.equal(runCheck({ type: 'file_exists', path: 'a.txt' }, d).ok, true);
  assert.equal(runCheck({ type: 'file_exists', path: 'b.txt' }, d).ok, false);
  assert.equal(runCheck({ type: 'file_absent', path: 'b.txt' }, d).ok, true);
  assert.equal(runCheck({ type: 'file_absent', path: 'a.txt' }, d).ok, false);
  fs.rmSync(d, { recursive: true, force: true });
});

test('contains / not_contains / regex', () => {
  const d = ws({ 'n.txt': 'DONE: ship v1\n' });
  assert.equal(runCheck({ type: 'contains', path: 'n.txt', text: 'DONE: ship v1' }, d).ok, true);
  assert.equal(runCheck({ type: 'contains', path: 'n.txt', text: 'TODO' }, d).ok, false);
  assert.equal(runCheck({ type: 'not_contains', path: 'n.txt', text: 'TODO' }, d).ok, true);
  assert.equal(runCheck({ type: 'regex', path: 'n.txt', pattern: 'ship\\s+v\\d' }, d).ok, true);
  assert.equal(runCheck({ type: 'regex', path: 'n.txt', pattern: '^TODO', flags: 'm' }, d).ok, false);
  fs.rmSync(d, { recursive: true, force: true });
});

test('json_field compares nested fields deeply and reports mismatch', () => {
  const d = ws({ 'o.json': JSON.stringify({ name: 'demo', version: '2.0.0', meta: { tags: ['a', 'b'] } }) });
  assert.equal(runCheck({ type: 'json_field', path: 'o.json', field: 'version', equals: '2.0.0' }, d).ok, true);
  assert.equal(runCheck({ type: 'json_field', path: 'o.json', field: 'meta.tags', equals: ['a', 'b'] }, d).ok, true);
  const bad = runCheck({ type: 'json_field', path: 'o.json', field: 'version', equals: '1.0.0' }, d);
  assert.equal(bad.ok, false);
  assert.match(bad.detail, /expected "1\.0\.0", got "2\.0\.0"/);
  fs.rmSync(d, { recursive: true, force: true });
});

test('path escaping the workspace is rejected', () => {
  const d = ws({ 'a.txt': 'x' });
  for (const type of ['file_exists', 'file_absent', 'contains']) {
    const r = runCheck({ type, path: '../outside.txt', text: 'x' }, d);
    assert.equal(r.ok, false);
    assert.match(r.detail, /escapes workspace/);
  }
  assert.equal(runCheck({ type: 'file_exists', path: d }, d).ok, false);
  fs.rmSync(d, { recursive: true, force: true });
});

test('invalid JSON and unknown check types fail without throwing', () => {
  const d = ws({ 'bad.json': '{oops' });
  const r = runCheck({ type: 'json_field', path: 'bad.json', field: 'x', equals: 1 }, d);
  assert.equal(r.ok, false);
  assert.match(r.detail, /invalid JSON/);
  assert.equal(runCheck({ type: 'nope' }, d).ok, false);
  fs.rmSync(d, { recursive: true, force: true });
});

test('exit_code check runs a command inside the workspace', () => {
  const d = ws({ 'f.txt': 'ok' });
  const q = `"${process.execPath}"`;
  assert.equal(runCheck({ type: 'exit_code', command: `${q} -e "process.exit(0)"` }, d).ok, true);
  assert.equal(runCheck({ type: 'exit_code', command: `${q} -e "process.exit(3)"` }, d).ok, false);
  assert.equal(runCheck({ type: 'exit_code', command: `${q} -e "process.exit(3)"`, equals: 3 }, d).ok, true);
  fs.rmSync(d, { recursive: true, force: true });
});

test('runChecks maps every check in order', () => {
  const d = ws({ 'a.txt': 'hello' });
  const rs = runChecks([
    { type: 'file_exists', path: 'a.txt' },
    { type: 'contains', path: 'a.txt', text: 'bye' },
  ], d);
  assert.deepEqual(rs.map((r) => r.ok), [true, false]);
  fs.rmSync(d, { recursive: true, force: true });
});
