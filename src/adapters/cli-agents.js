// CLI-agent adapters: codex / claude / cursor. Each knows the non-interactive
// invocation of its CLI; tasks, checks, scoring and reporting stay shared.
import { spawn } from 'node:child_process';
import { extractTokens } from './dsh.js';

export const CLI_AGENT_TYPES = ['codex', 'claude', 'cursor'];

export const DEFAULT_BIN = { codex: 'codex', claude: 'claude', cursor: 'cursor-agent' };

export const ENV_CMD = {
  codex: 'DSH_AB_CODEX_CMD',
  claude: 'DSH_AB_CLAUDE_CMD',
  cursor: 'DSH_AB_CURSOR_CMD',
};

// {prompt} marks where the prompt goes; {model} and {cwd} are substituted too.
export const DEFAULT_ARGS = {
  codex: ['exec', '--full-auto', '--skip-git-repo-check', '--json', '{prompt}'],
  claude: ['-p', '{prompt}', '--permission-mode', 'acceptEdits', '--output-format', 'json'],
  cursor: ['-p', '{prompt}', '--force', '--output-format', 'json'],
};

const MODEL_FLAG = { codex: '-m', claude: '--model', cursor: '--model' };

export function buildCliAgentInvocation(type, { prompt, cwd, variant = {}, cfg = {}, env = process.env }) {
  if (!CLI_AGENT_TYPES.includes(type)) throw new Error(`unknown cli agent type: ${type}`);
  const cmd = variant.command || cfg.command || env[ENV_CMD[type]] || DEFAULT_BIN[type];
  const template = Array.isArray(variant.args) ? variant.args : Array.isArray(cfg.args) ? cfg.args : DEFAULT_ARGS[type];
  const hasPrompt = template.some((a) => String(a).includes('{prompt}'));
  const args = template.map((a) => String(a).replaceAll('{prompt}', prompt).replaceAll('{cwd}', cwd).replaceAll('{model}', variant.model || cfg.model || ''));
  if (!hasPrompt) args.push(prompt);
  const model = variant.model || cfg.model;
  if (model && !args.some((a) => a === '--model' || a === '-m')) args.push(MODEL_FLAG[type], String(model));
  return { cmd, args };
}

function quoteArg(s) {
  const str = String(s);
  if (process.platform === 'win32') return '"' + str.replace(/"/g, '\\"') + '"';
  return "'" + str.replace(/'/g, "'\\''") + "'";
}

export function createCliAgentAdapter(type, cfg = {}) {
  if (!CLI_AGENT_TYPES.includes(type)) throw new Error(`unknown cli agent type: ${type}`);
  return {
    name: type,
    run({ prompt, cwd, variant, trial, env, timeoutMs }) {
      const { cmd, args } = buildCliAgentInvocation(type, { prompt, cwd, variant, cfg, env });
      const useShell = process.platform === 'win32';
      return new Promise((resolve) => {
        const started = Date.now();
        let child;
        try {
          child = useShell
            ? spawn([cmd, ...args].map(quoteArg).join(' '), { cwd, env, shell: true, windowsHide: true })
            : spawn(cmd, args, { cwd, env, windowsHide: true });
        } catch (e) {
          resolve({ exitCode: null, stdout: '', stderr: String(e.message || e), durationMs: Date.now() - started, tokens: null });
          return;
        }
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        const timer = setTimeout(() => { timedOut = true; try { child.kill(); } catch { /* ignore */ } }, timeoutMs);
        child.stdout.on('data', (d) => { stdout += d; });
        child.stderr.on('data', (d) => { stderr += d; });
        child.on('error', (e) => {
          clearTimeout(timer);
          resolve({ exitCode: null, stdout, stderr: stderr + String(e.message || e), durationMs: Date.now() - started, tokens: null });
        });
        child.on('close', (code) => {
          clearTimeout(timer);
          resolve({
            exitCode: timedOut ? null : code,
            stdout,
            stderr: timedOut ? stderr + '\n[dsh-ab] timed out' : stderr,
            durationMs: Date.now() - started,
            tokens: extractTokens(stdout + '\n' + stderr),
          });
        });
      });
    },
  };
}
