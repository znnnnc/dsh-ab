// Fake CLI agent used by the adapter tests. It mimics the non-interactive
// output format of codex / claude / cursor-agent as documented publicly, so the
// adapter's command line, output parsing and pass/fail handling can be tested
// without installing those CLIs or paying for model calls.
//
// usage: node tests/fake-cli/agent.js <codex|claude|cursor> <cli args...>
import fs from 'node:fs';
import path from 'node:path';

const [type, ...argv] = process.argv.slice(2);
const flagValue = (flag) => { const i = argv.indexOf(flag); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : undefined; };
const die = (msg) => { process.stderr.write(`[fake-${type}] ${msg}\n`); process.exit(2); };

let prompt;
let resume = false;
let model;
if (type === 'codex') {
  if (argv[0] !== 'exec') die(`expected "exec" subcommand, got: ${argv.join(' ')}`);
  if (!argv.includes('--json')) die('missing --json');
  resume = argv.includes('resume');
  if (resume && !argv.includes('--last')) die('resume needs --last');
  const valueFlags = new Set(['-m', '--model', '-c', '--config', '--output-schema', '--color', '-C', '--cd', '--profile', '-i', '--image']);
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (valueFlags.has(a)) { i++; continue; }
    if (a.startsWith('-') || a === 'resume') continue;
    prompt = a;
    break;
  }
  model = flagValue('-m') || flagValue('--model');
} else if (type === 'claude') {
  const i = argv.indexOf('-p');
  if (i < 0) die('missing -p');
  prompt = argv[i + 1];
  if (flagValue('--output-format') !== 'json') die('missing --output-format json');
  resume = argv.includes('--continue');
  model = flagValue('--model');
} else if (type === 'cursor') {
  const i = argv.indexOf('-p');
  if (i < 0) die('missing -p');
  prompt = argv[i + 1];
  if (flagValue('--output-format') !== 'json') die('missing --output-format json');
  if (!argv.includes('--force')) die('missing --force');
  resume = argv.includes('--resume');
  model = flagValue('--model');
} else {
  die(`unknown cli type: ${type}`);
}
if (typeof prompt !== 'string' || !prompt) die('empty prompt');

const cwd = process.cwd();
const logFile = path.join(cwd, 'fake-cli-log.ndjson');
const stateFile = path.join(cwd, 'fake-cli-session.json');
const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : { turns: [] };
if (resume && !state.turns.length) die('resume requested but no previous turn in this workspace');
if (!resume && state.turns.length) die('second turn did not request continuation');
state.turns.push(prompt);
fs.writeFileSync(stateFile, JSON.stringify(state));
fs.appendFileSync(logFile, JSON.stringify({ type, argv, prompt, resume, model: model || null, turns: state.turns.length }) + '\n');

const turn = state.turns.length;
const reply = `[${type} turn ${turn}] ${prompt}`;

if (prompt.includes('[EXIT1]')) {
  if (type === 'codex') process.stdout.write(JSON.stringify({ type: 'turn.failed', error: { message: 'fake failure' } }) + '\n');
  else if (type === 'claude') process.stdout.write(JSON.stringify({ type: 'result', subtype: 'error_during_execution', is_error: true, result: 'fake failure', usage: { input_tokens: 150, output_tokens: 1 } }) + '\n');
  else process.stdout.write(JSON.stringify({ type: 'result', subtype: 'error', is_error: true, result: 'fake failure' }) + '\n');
  process.exit(1);
}

fs.writeFileSync(path.join(cwd, 'last-prompt.txt'), prompt);

if (type === 'codex') {
  process.stdout.write(JSON.stringify({ type: 'thread.started', thread_id: 'thr_fake_1' }) + '\n');
  process.stdout.write(JSON.stringify({ type: 'item.completed', item: { id: 'item_1', type: 'agent_message', text: reply } }) + '\n');
  process.stdout.write(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 120, cached_input_tokens: 0, output_tokens: 30 } }) + '\n');
} else if (type === 'claude') {
  process.stdout.write(JSON.stringify({
    type: 'result', subtype: 'success', is_error: false, duration_ms: 12, result: reply, session_id: 'sess_fake_1',
    total_cost_usd: 0.001, usage: { input_tokens: 150, output_tokens: 40, cache_read_input_tokens: 10 },
  }) + '\n');
} else {
  process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: reply, session_id: 'cur_fake_1', usage: { inputTokens: 140, outputTokens: 35 } }) + '\n');
}
