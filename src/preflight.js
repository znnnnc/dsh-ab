// Startup preflight for the dsh adapter: catch the account-provider / missing-key
// cases before spawning `dsh`, which would otherwise sit until the timeout.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseYaml } from './yaml.js';

export function defaultDshHome() {
  return path.join(os.homedir(), '.dsh');
}

function samePath(a, b) {
  const na = path.resolve(a);
  const nb = path.resolve(b);
  return process.platform === 'win32' ? na.toLowerCase() === nb.toLowerCase() : na === nb;
}

export function resolveDshHome(env = process.env, defaultHome = defaultDshHome()) {
  const configured = env.DSH_HOME && String(env.DSH_HOME).trim();
  const home = configured ? path.resolve(configured) : path.resolve(defaultHome);
  return { home, customHome: !!configured && !samePath(home, defaultHome) };
}

function collectProvider(node, out) {
  if (Array.isArray(node)) {
    for (const item of node) collectProvider(item, out);
    return;
  }
  if (!node || typeof node !== 'object') return;
  const label = typeof node.name === 'string' ? node.name : typeof node.id === 'string' ? node.id : '';
  if (label.includes('agent-default-model')) {
    const cfg = node.config && typeof node.config === 'object' ? node.config : node;
    if (typeof cfg.provider === 'string' && cfg.provider) out.provider = cfg.provider;
    if (typeof cfg.model === 'string' && cfg.model) out.model = cfg.model;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key.includes('agent-default-model') && value && typeof value === 'object' && !Array.isArray(value)) {
      const cfg = value.config && typeof value.config === 'object' ? value.config : value;
      if (typeof cfg.provider === 'string' && cfg.provider) out.provider = cfg.provider;
      if (typeof cfg.model === 'string' && cfg.model) out.model = cfg.model;
    }
    if (value && typeof value === 'object' && ['insert', 'children', 'rows', 'plugins', 'entries'].includes(key)) {
      collectProvider(value, out);
    }
  }
}

// Effective default-model config: home-wide patch, then the profile patch overrides it.
export function readProfileModelConfig(profile, { home, env = process.env } = {}) {
  const out = { provider: null, model: null, sources: [] };
  const files = [
    path.join(home, 'cordis.patch.yml'),
    path.join(home, 'profiles', String(profile), 'cordis.patch.yml'),
  ];
  for (const file of files) {
    try {
      if (!fs.existsSync(file)) continue;
      collectProvider(parseYaml(fs.readFileSync(file, 'utf8')), out);
      out.sources.push(file);
    } catch { /* unreadable or malformed patch: treat as no information */ }
  }
  return out;
}

const FIX_API_KEY = '在 profile 的 cordis.patch.yml 把 agent-default-model 的 provider 改为 deepseek-official，并在环境设置 DEEPSEEK_API_KEY（或在 DSH 设置里保存 API key）';
const FIX_REAL_HOME = '复用真实已登录的 DSH home（取消 DSH_HOME 或指向真实的 ~/.dsh），不要用隔离 home 配 deepseek-account';

function fail(res, code, message, hints) {
  res.ok = false;
  res.code = code;
  res.message = message;
  res.hints = hints;
  return res;
}

export function preflightDsh({ profile = 'headless', env = process.env, variant = null, defaultHome = defaultDshHome() } = {}) {
  const effEnv = variant && variant.env ? { ...env, ...variant.env } : env;
  const { home, customHome } = resolveDshHome(effEnv, defaultHome);
  const info = readProfileModelConfig(profile, { home, env: effEnv });
  const res = {
    ok: true, code: null, profile, provider: info.provider, model: info.model,
    home, customHome, message: '', hints: [],
  };
  if (effEnv.DSH_AB_SKIP_PREFLIGHT === '1') return res;
  let credentialsPresent = false;
  try { credentialsPresent = fs.existsSync(path.join(home, '.credentials.yaml')); } catch { /* ignore */ }
  const hasKey = !!(effEnv.DEEPSEEK_API_KEY && String(effEnv.DEEPSEEK_API_KEY).trim());

  if (info.provider === 'deepseek-account') {
    if (!credentialsPresent) {
      const where = customHome ? `隔离/自定义 DSH home（${home}）` : `DSH home（${home}）`;
      return fail(
        res,
        'ACCOUNT_NOT_SIGNED_IN',
        `profile "${profile}" 的默认模型 provider 是 deepseek-account（登录态），但${where}里没有登录凭据，DSH 会报 ACCOUNT_SIGN_IN_REQUIRED 或卡住。`,
        [FIX_API_KEY, FIX_REAL_HOME],
      );
    }
    if (customHome && effEnv.DSH_AB_ALLOW_ISOLATED_ACCOUNT !== '1') {
      return fail(
        res,
        'ACCOUNT_IN_ISOLATED_HOME',
        `profile "${profile}" 的默认模型 provider 是 deepseek-account（登录态），但当前使用隔离/自定义 DSH home（${home}），登录态通常不可用，DSH 会报 ACCOUNT_SIGN_IN_REQUIRED 或卡住。`,
        [FIX_API_KEY, FIX_REAL_HOME],
      );
    }
    return res;
  }
  if (info.provider === 'deepseek-official') {
    if (!hasKey && !credentialsPresent) {
      return fail(
        res,
        'MISSING_API_KEY',
        `profile "${profile}" 的默认模型 provider 是 deepseek-official（API key），但环境没有 DEEPSEEK_API_KEY，DSH home（${home}）里也没有已保存的凭据（MISSING_CREDENTIAL）。`,
        ['设置环境变量 DEEPSEEK_API_KEY 后重试，或在 DSH 设置里保存 DeepSeek API key 后重试', '也可以把 provider 改成 deepseek-account 并复用已登录的真实 ~/.dsh（不要用隔离 home）'],
      );
    }
    return res;
  }
  return res;
}

export function formatPreflight(res) {
  const lines = [res.message];
  if (res.hints && res.hints.length) {
    lines.push('修复建议：');
    for (const h of res.hints) lines.push('  - ' + h);
  }
  lines.push('（确认后可用环境变量 DSH_AB_SKIP_PREFLIGHT=1 跳过本检查）');
  return lines.join('\n');
}

// One entry per dsh variant that would hit the problematic provider state.
export function preflightConfig(cfg, env = process.env, opts = {}) {
  const failures = [];
  for (const variant of cfg.variants) {
    const platform = variant.platform || cfg.adapter.type || 'dsh';
    if (platform !== 'dsh') continue;
    const profile = variant.profile || cfg.adapter.profile || 'headless';
    const res = preflightDsh({ profile, env, variant, ...opts });
    if (!res.ok) failures.push({ variantId: variant.id, ...res });
  }
  return failures;
}
