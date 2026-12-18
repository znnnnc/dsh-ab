import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';

function resolveInside(workspace, rel) {
  const root = path.resolve(workspace);
  const full = path.resolve(root, String(rel));
  const r = path.relative(root, full);
  if (r === '' || r.startsWith('..') || path.isAbsolute(r)) return null;
  return full;
}

function readText(workspace, rel) {
  const full = resolveInside(workspace, rel);
  if (!full) return { error: `path escapes workspace: ${rel}` };
  try { return { text: fs.readFileSync(full, 'utf8') }; }
  catch (e) { return { error: `cannot read ${rel}: ${e.code || e.message}` }; }
}

function getField(obj, field) {
  const parts = String(field).split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = cur[p];
  }
  return cur;
}

export function runCheck(check, workspace, opts = {}) {
  const type = check.type;
  const fail = (detail) => ({ type, ok: false, detail });
  const pass = (detail) => ({ type, ok: true, detail });
  switch (type) {
    case 'file_exists': {
      const full = resolveInside(workspace, check.path);
      if (!full) return fail(`path escapes workspace: ${check.path}`);
      return fs.existsSync(full) ? pass(check.path) : fail(`missing file: ${check.path}`);
    }
    case 'file_absent': {
      const full = resolveInside(workspace, check.path);
      if (!full) return fail(`path escapes workspace: ${check.path}`);
      return fs.existsSync(full) ? fail(`file should not exist: ${check.path}`) : pass(check.path);
    }
    case 'contains':
    case 'not_contains': {
      const r = readText(workspace, check.path);
      if (r.error) return fail(r.error);
      const has = r.text.includes(String(check.text));
      const ok = type === 'contains' ? has : !has;
      return ok ? pass(check.path) : fail(type === 'contains' ? `missing text: ${check.text}` : `unexpected text: ${check.text}`);
    }
    case 'regex': {
      const r = readText(workspace, check.path);
      if (r.error) return fail(r.error);
      let re;
      try { re = new RegExp(check.pattern, check.flags || ''); } catch (e) { return fail(`bad regex: ${e.message}`); }
      return re.test(r.text) ? pass(check.path) : fail(`regex did not match: ${check.pattern}`);
    }
    case 'json_field': {
      const r = readText(workspace, check.path);
      if (r.error) return fail(r.error);
      let data;
      try { data = JSON.parse(r.text); } catch (e) { return fail(`invalid JSON in ${check.path}: ${e.message}`); }
      const actual = getField(data, check.field);
      const ok = isDeepStrictEqual(actual, check.equals);
      return ok ? pass(`${check.field} = ${JSON.stringify(actual)}`) : fail(`${check.field} expected ${JSON.stringify(check.equals)}, got ${JSON.stringify(actual)}`);
    }
    case 'exit_code': {
      const res = spawnSync(String(check.command), {
        cwd: workspace,
        shell: true,
        encoding: 'utf8',
        timeout: Number(check.timeoutMs) || opts.checkTimeoutMs || 30000,
        env: { ...process.env, ...(check.env || {}) },
        windowsHide: true,
      });
      const expected = check.equals === undefined ? 0 : check.equals;
      const ok = res.status === expected;
      const errTail = (res.stderr || '').trim().split(/\r?\n/).slice(-1)[0] || '';
      return ok ? pass(`exit ${res.status}`) : fail(`exit ${res.status}, expected ${expected}${errTail ? ' — ' + errTail : ''}`);
    }
    default:
      return fail(`unknown check type: ${type}`);
  }
}

export function runChecks(checks = [], workspace, opts = {}) {
  return (Array.isArray(checks) ? checks : []).map((c) => runCheck(c, workspace, opts));
}
