import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'dsh-ab';
export const inject = ['skills'];

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL_TEMPLATE = readFileSync(new URL('./skill.md', import.meta.url), 'utf8');

const SKILL_NAME = 'dsh-ab';
const DESCRIPTION =
  'Run local A/B comparisons of agent skills, prompts, presets and models with dsh-ab: same task under baseline and candidate configs, deterministic checks, pass-rate/time/token/cost comparison card. Use when the user asks whether a skill, prompt or model change actually helped.';

export function resolveCli() {
  const fromEnv = process.env.DSH_AB_CLI;
  if (fromEnv && existsSync(fromEnv)) return path.resolve(fromEnv);
  const repoCli = path.resolve(HERE, '..', 'src', 'cli.js');
  if (existsSync(repoCli)) return repoCli;
  return null;
}

export function buildSkillContent(cliPath) {
  const command = cliPath ? `node "${cliPath}"` : 'npx dsh-ab';
  return SKILL_TEMPLATE.replaceAll('{{CLI}}', command);
}

export function apply(ctx) {
  const cliPath = resolveCli();
  ctx.skills.register({
    name: SKILL_NAME,
    description: DESCRIPTION,
    invocation: { modelInvocable: true, userInvocable: true },
    source: 'runtime',
    content: buildSkillContent(cliPath),
  });
}
