import { spawn } from 'node:child_process';
import path from 'node:path';
import { collectSessionTokens, resolveSessionRoots } from '../usage.js';
import { preflightDsh, formatPreflight } from '../preflight.js';

function killChildTree(child) {
  if (!child) return;
  if (process.platform === 'win32' && child.pid) {
    try {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      return;
    } catch { /* fall through to child.kill */ }
  }
  try { child.kill('SIGTERM'); } catch { /* already gone */ }
  const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* already gone */ } }, 1500);
  if (timer.unref) timer.unref();
}

function resolveDsh(env) {
  if (env.DSH_AB_DSH_CMD) return { cmd: env.DSH_AB_DSH_CMD, prefix: [], shell: false };
  if (env.DSH_NODE_EXECUTABLE && env.DSH_INSTALL_DIR) {
    return {
      cmd: env.DSH_NODE_EXECUTABLE,
      prefix: [path.join(env.DSH_INSTALL_DIR, 'lib', 'bin.js')],
      electron: true,
      shell: false,
    };
  }
  return { cmd: process.platform === 'win32' ? 'dsh.cmd' : 'dsh', prefix: [], shell: process.platform === 'win32' };
}

function quoteArg(s) {
  const str = String(s);
  if (process.platform === 'win32') return '"' + str.replace(/"/g, '\\"') + '"';
  return "'" + str.replace(/'/g, "'\\''") + "'";
}

const USAGE_KEYS = ['input_tokens', 'output_tokens', 'prompt_tokens', 'completion_tokens', 'inputTokens', 'outputTokens'];

export function extractTokens(text) {
  let input = 0;
  let output = 0;
  let found = false;
  for (const line of String(text).split(/\r?\n/)) {
    const s = line.trim();
    if (!s.startsWith('{') || !s.endsWith('}')) continue;
    let obj;
    try { obj = JSON.parse(s); } catch { continue; }
    const candidates = [obj.usage, obj.tokens, obj.result && obj.result.usage, obj.data && obj.data.usage];
    for (const u of candidates) {
      if (!u || typeof u !== 'object') continue;
      if (!USAGE_KEYS.some((k) => k in u)) continue;
      input += Number(u.input_tokens ?? u.prompt_tokens ?? u.inputTokens ?? 0) || 0;
      output += Number(u.output_tokens ?? u.completion_tokens ?? u.outputTokens ?? 0) || 0;
      found = true;
    }
  }
  return found ? { input, output } : null;
}

function sessionTokens(env, variant, sessionDirs, startedAt) {
  try {
    const extra = [...(sessionDirs || []), ...(variant.sessionDirs || [])];
    const roots = resolveSessionRoots(env, extra);
    return collectSessionTokens({ roots, sinceMs: startedAt, env });
  } catch {
    return null;
  }
}

// With --json the headless runner prints one JSON object per line; the first
// projected event is {type:"session", sessionId, cwd}. That id lets later turns
// adopt the same persisted session via --session-id.
export function extractSessionId(stdout) {
  for (const line of String(stdout || '').split(/\r?\n/)) {
    const s = line.trim();
    if (!s.startsWith('{')) continue;
    try {
      const o = JSON.parse(s);
      if (o && typeof o.sessionId === 'string' && (o.type === 'session' || o.type === 'final')) return o.sessionId;
    } catch { /* not a JSON event line */ }
  }
  return null;
}

export function createDshAdapter({ profile, sessionDirs } = {}) {
  let sessionId = null;
  return {
    name: 'dsh',
    run({ prompt, cwd, variant, trial, env, timeoutMs, turn = 0, turns = null }) {
      const r = resolveDsh(env);
      const targetProfile = variant.profile || profile || 'headless';
      const pre = preflightDsh({ profile: targetProfile, env });
      if (!pre.ok) {
        return Promise.resolve({
          exitCode: null, stdout: '', stderr: '[dsh-ab] 预检失败：' + formatPreflight(pre), durationMs: 0, tokens: null,
        });
      }
      const multi = Array.isArray(turns) && turns.length > 1;
      if (turn === 0) sessionId = null;
      if (multi && turn > 0 && !sessionId) {
        return Promise.resolve({
          exitCode: null, stdout: '', stderr: '[dsh-ab] previous turn produced no session id; cannot continue the conversation', durationMs: 0, tokens: null,
        });
      }
      const argv = [
        ...r.prefix, '--profile', targetProfile,
        ...(multi && turn > 0 ? ['--session-id', sessionId] : []),
        ...(multi ? ['--json'] : []),
        prompt,
      ];
      const childEnv = { ...env };
      if (r.electron) childEnv.ELECTRON_RUN_AS_NODE = '1';
      return new Promise((resolve) => {
        const started = Date.now();
        // mtime granularity on some filesystems is coarse; look slightly back.
        const sinceMs = started - 1500;
        let child;
        try {
          child = r.shell
            ? spawn([r.cmd, ...argv].map(quoteArg).join(' '), { cwd, env: childEnv, shell: true, windowsHide: true })
            : spawn(r.cmd, argv, { cwd, env: childEnv, windowsHide: true });
        } catch (e) {
          resolve({ exitCode: null, stdout: '', stderr: String(e.message || e), durationMs: Date.now() - started, tokens: null });
          return;
        }
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        const timer = setTimeout(() => { timedOut = true; killChildTree(child); }, timeoutMs);
        child.stdout.on('data', (d) => { stdout += d; });
        child.stderr.on('data', (d) => { stderr += d; });
        const done = (code) => {
          clearTimeout(timer);
          if (multi) {
            const id = extractSessionId(stdout);
            if (id) sessionId = id;
          }
          let tokens = extractTokens(stdout + '\n' + stderr);
          let tokensSource = tokens ? 'stdout' : null;
          if (!tokens) {
            const fromSession = sessionTokens(env, variant, sessionDirs, sinceMs);
            if (fromSession) { tokens = fromSession; tokensSource = 'session'; }
          }
          resolve({
            exitCode: timedOut ? null : code,
            stdout,
            stderr: timedOut ? stderr + '\n[dsh-ab] timed out' : stderr,
            durationMs: Date.now() - started,
            tokens,
            tokensSource,
          });
        };
        child.on('error', (e) => { clearTimeout(timer); resolve({ exitCode: null, stdout, stderr: stderr + String(e.message || e), durationMs: Date.now() - started, tokens: null }); });
        child.on('close', done);
      });
    },
  };
}
