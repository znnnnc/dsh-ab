// Token / cache / cost accounting for agent runs.
// Two sources: usage objects printed on stdout/stderr, and session transcripts
// (JSONL/JSON files) written by the agent runtime during the run.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const num = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /^\d+$/.test(v)) return Number(v);
  return undefined;
};

const pick = (o, keys) => {
  for (const k of keys) {
    const n = num(o[k]);
    if (n !== undefined) return n;
  }
  return undefined;
};

// Returns null unless the object looks like an LLM usage report.
export function normalizeUsage(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const details = o.prompt_tokens_details || o.input_tokens_details || o.promptTokensDetails || o.inputTokensDetails || o.cache_details;
  const round = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
  const detailsHit = details && typeof details === 'object'
    ? pick(details, ['cached_tokens', 'cache_read_tokens', 'cache_read_input_tokens', 'cacheHitTokens', 'cache_hit_tokens', 'hit_tokens'])
    : undefined;
  let cacheHit = pick(o, [
    'cache_read_input_tokens', 'cache_read_tokens', 'cacheReadInputTokens', 'cacheReadTokens',
    'prompt_cache_hit_tokens', 'promptCacheHitTokens', 'cacheHitTokens', 'cache_hit_tokens',
    'cached_tokens', 'cachedTokens', 'hit_tokens',
  ]);
  if (cacheHit === undefined) cacheHit = detailsHit;
  const cacheMiss = pick(o, [
    'cache_creation_input_tokens', 'cache_write_tokens', 'prompt_cache_miss_tokens', 'promptCacheMissTokens',
    'cacheMissTokens', 'cache_miss_tokens', 'miss_tokens',
  ]);
  let input = pick(o, ['input_tokens', 'prompt_tokens', 'inputTokens', 'promptTokens']);
  if (input === undefined && cacheHit !== undefined && cacheMiss !== undefined) input = cacheHit + cacheMiss;
  let output = pick(o, ['output_tokens', 'completion_tokens', 'outputTokens', 'completionTokens']);
  const total = pick(o, ['total_tokens', 'totalTokens']);
  if (output === undefined) {
    // Some logs only carry total_tokens: derive output when input is known.
    if (input !== undefined && total !== undefined && total >= input) output = total - input;
    else return null;
  }
  if (input === undefined) return null;
  if (input === 0 && output === 0) return null;
  const out = { input, output };
  if (cacheHit) out.cacheHit = cacheHit;
  if (cacheMiss) out.cacheMiss = cacheMiss;
  if (total) out.total = total;
  return out;
}

function addUsage(acc, u) {
  acc.input += u.input || 0;
  acc.output += u.output || 0;
  acc.cacheHit += u.cacheHit || 0;
  acc.cacheMiss += u.cacheMiss || 0;
  acc.total += u.total || 0;
  acc.turns += 1;
  acc.seen = true;
}

function finalize(acc) {
  if (!acc.seen) return null;
  const out = { input: acc.input, output: acc.output };
  if (acc.cacheHit) out.cacheHit = acc.cacheHit;
  if (acc.cacheMiss) out.cacheMiss = acc.cacheMiss;
  if (acc.total) out.total = acc.total;
  out.turns = acc.turns;
  return out;
}

// Walk a parsed JSON value; count each usage-like object once and do not descend into it.
function walk(value, acc, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 40) return;
  if (Array.isArray(value)) {
    for (const v of value) walk(v, acc, depth + 1);
    return;
  }
  const u = normalizeUsage(value);
  if (u) { addUsage(acc, u); return; }
  for (const k of Object.keys(value)) {
    const v = value[k];
    if (v && typeof v === 'object') walk(v, acc, depth + 1);
  }
}

// Extract one usage object per usage-bearing record from text (JSONL, pretty JSON, or mixed).
export function extractUsage(text) {
  const src = String(text || '');
  const acc = { input: 0, output: 0, cacheHit: 0, cacheMiss: 0, total: 0, turns: 0, seen: false };
  const trimmed = src.trim();
  if (!trimmed) return null;
  const tryWhole = () => {
    if (!(trimmed.startsWith('{') || trimmed.startsWith('['))) return false;
    try { walk(JSON.parse(trimmed), acc); return true; } catch { return false; }
  };
  if (!tryWhole()) {
    for (const line of src.split(/\r?\n/)) {
      const s = line.trim();
      if (!s || (s[0] !== '{' && s[0] !== '[')) continue;
      try { walk(JSON.parse(s), acc); } catch { /* not JSON */ }
    }
  }
  return finalize(acc);
}

// Pricing is per 1M tokens: { input, output, cacheHit?, currency? }. cacheHit defaults to input price.
export function estimateCost(tokens, pricing) {
  if (!tokens || !pricing || typeof pricing !== 'object') return null;
  const priceIn = Number(pricing.input);
  const priceOut = Number(pricing.output);
  if (!Number.isFinite(priceIn) || !Number.isFinite(priceOut)) return null;
  const priceHit = Number.isFinite(Number(pricing.cacheHit)) ? Number(pricing.cacheHit) : priceIn;
  const input = Number(tokens.input) || 0;
  const output = Number(tokens.output) || 0;
  const hit = Math.min(Number(tokens.cacheHit) || 0, input);
  const cost = ((input - hit) * priceIn + hit * priceHit + output * priceOut) / 1e6;
  return Math.round(cost * 1e6) / 1e6;
}

const SKIP_DIRS = new Set(['node_modules', '.git', 'cache', 'Cache', 'blobs']);
const SESSION_FILE_RE = /\.(jsonl|ndjson|json|log)$/i;
const MAX_FILE_BYTES = 8 * 1024 * 1024;

// Directories that may hold DSH session transcripts. Explicit (env/config) entries come first.
export function resolveSessionRoots(env = process.env, extra = []) {
  const roots = [];
  const add = (p) => { if (p && typeof p === 'string') roots.push(path.resolve(p)); };
  if (env.DSH_AB_SESSIONS_DIR) {
    for (const p of String(env.DSH_AB_SESSIONS_DIR).split(path.delimiter)) add(p.trim());
  }
  for (const p of extra || []) add(p);
  if (env.DSH_HOME) add(env.DSH_HOME);
  if (roots.length) return [...new Set(roots)];
  const home = env.USERPROFILE || env.HOME || os.homedir();
  if (home) {
    add(path.join(home, '.dsh'));
    add(path.join(home, '.deepseek-harness'));
    add(path.join(home, '.config', 'dsh'));
  }
  if (env.APPDATA) add(path.join(env.APPDATA, 'dsh'));
  if (env.LOCALAPPDATA) add(path.join(env.LOCALAPPDATA, 'dsh'));
  if (env.XDG_DATA_HOME) add(path.join(env.XDG_DATA_HOME, 'dsh'));
  return [...new Set(roots)];
}

// Session-like files touched during (or just before) the run, newest first.
export function findRecentSessionFiles(roots, sinceMs, { maxDepth = 6, maxFiles = 40, maxEntries = 5000 } = {}) {
  const found = [];
  const stack = (roots || []).map((r) => [r, 0]);
  let visited = 0;
  while (stack.length && visited < maxEntries) {
    const [dir, depth] = stack.pop();
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      visited += 1;
      if (visited >= maxEntries) break;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (depth < maxDepth && !SKIP_DIRS.has(e.name)) stack.push([full, depth + 1]);
        continue;
      }
      if (!e.isFile() || !SESSION_FILE_RE.test(e.name)) continue;
      let st;
      try { st = fs.statSync(full); } catch { continue; }
      if (st.size === 0 || st.size > MAX_FILE_BYTES) continue;
      if (st.mtimeMs + 2000 < sinceMs) continue;
      found.push({ file: full, mtimeMs: st.mtimeMs, size: st.size });
    }
  }
  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found.slice(0, maxFiles);
}

// Read the newest recent session file that contains usage; returns null when none does.
export function readSessionTokens(files) {
  for (const f of files || []) {
    let text;
    try { text = fs.readFileSync(f.file, 'utf8'); } catch { continue; }
    const u = extractUsage(text);
    if (u && (u.input || u.output)) return u;
  }
  return null;
}

export function collectSessionTokens({ roots, sinceMs, env = process.env, maxFiles = 40 } = {}) {
  const allRoots = roots && roots.length ? roots : resolveSessionRoots(env);
  return readSessionTokens(findRecentSessionFiles(allRoots, sinceMs, { maxFiles }));
}
