import { spawn } from 'node:child_process';

// Platform-agnostic adapter: run any CLI agent command. The prompt is available
// as the DSH_AB_PROMPT env var, and {prompt} in variant.command is replaced with
// a quoted prompt for CLIs that only accept it as an argument.
export function createCommandAdapter() {
  return {
    name: 'command',
    run({ prompt, cwd, variant, trial, env, timeoutMs, turn = 0, turns = null }) {
      const raw = variant.command || 'echo';
      const quoted = process.platform === 'win32'
        ? '"' + prompt.replace(/"/g, '\\"') + '"'
        : "'" + prompt.replace(/'/g, "'\\''") + "'";
      const cmd = String(raw).replaceAll('{prompt}', quoted);
      const childEnv = {
        ...env,
        DSH_AB_PROMPT: prompt,
        DSH_AB_TRIAL: String(trial),
        DSH_AB_VARIANT: variant.id,
        DSH_AB_WORKSPACE: cwd,
        DSH_AB_TURN: String(turn),
        DSH_AB_TURNS: String(Array.isArray(turns) && turns.length ? turns.length : 1),
      };
      return new Promise((resolve) => {
        const started = Date.now();
        const child = spawn(cmd, { cwd, env: childEnv, shell: true, windowsHide: true });
        let stdout = '';
        let stderr = '';
        let timedOut = false;
        const timer = setTimeout(() => { timedOut = true; try { child.kill(); } catch { /* ignore */ } }, timeoutMs);
        child.stdout.on('data', (d) => { stdout += d; });
        child.stderr.on('data', (d) => { stderr += d; });
        child.on('error', (e) => { clearTimeout(timer); resolve({ exitCode: null, stdout, stderr: stderr + String(e.message || e), durationMs: Date.now() - started, tokens: null }); });
        child.on('close', (code) => {
          clearTimeout(timer);
          resolve({ exitCode: timedOut ? null : code, stdout, stderr: timedOut ? stderr + '\n[dsh-ab] timed out' : stderr, durationMs: Date.now() - started, tokens: null });
        });
      });
    },
  };
}
