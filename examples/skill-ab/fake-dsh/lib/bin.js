// Zero-cost fake `dsh` for examples/skill-ab: writes the reference implementation
// only when the workspace contains the ab-skill, otherwise a naive 1000-based one.
const fs = require('node:fs');
const path = require('node:path');

const argv = process.argv.slice(2);
const json = argv.includes('--json');
if (json) console.log(JSON.stringify({ type: 'session', sessionId: 'fake-session', cwd: process.cwd() }));

const hasSkill = fs.existsSync(path.join(process.cwd(), '.dsh', 'skills', 'ab-skill', 'SKILL.md'));
const solution = path.resolve(__dirname, '..', '..', 'solution', 'format-bytes', 'format.js');
const naive = [
  'export function formatBytes(n) {',
  "  const units = ['B', 'KB', 'MB', 'GB'];",
  '  if (n < 1000) return `${n} B`;',
  '  let value = n;',
  '  let i = 0;',
  '  while (value >= 1000 && i < units.length - 1) { value /= 1000; i++; }',
  '  return `${value.toFixed(1)} ${units[i]}`;',
  '}',
  '',
].join('\n');
const code = hasSkill ? fs.readFileSync(solution, 'utf8') : naive;
fs.writeFileSync(path.join(process.cwd(), 'format.js'), code);
console.log(json ? JSON.stringify({ type: 'final', sessionId: 'fake-session', result: 'done' }) : 'done');
