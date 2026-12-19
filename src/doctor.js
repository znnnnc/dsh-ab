// Environment checks for `dsh-ab doctor`: no model calls, no network, no installs.
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_BIN, ENV_CMD } from './adapters/cli-agents.js';
import { parseYaml } from './yaml.js';
import { normalizeConfig } from './runner.js';
import { preflightDsh } from './preflight.js';
import { findOnPath, resolveDshCli } from './dsh-cli.js';

export { findOnPath };

export const MIN_NODE_MAJOR = 22;
export const AGENT_CLIS = ['dsh', 'codex', 'claude', 'cursor'];

const HINTS = {
  codex: 'Codex CLI 不在 PATH 上：安装并登录 codex，或设置 DSH_AB_CODEX_CMD 指向它的可执行文件；只做零成本 demo 可以忽略。',
  claude: 'Claude Code CLI 不在 PATH 上：安装并登录 claude，或设置 DSH_AB_CLAUDE_CMD；只做零成本 demo 可以忽略。',
  cursor: 'Cursor CLI (cursor-agent) 不在 PATH 上：安装并登录 cursor-agent，或设置 DSH_AB_CURSOR_CMD；只做零成本 demo 可以忽略。',
};

// How the adapter would locate this CLI: env override first, then PATH, then (for dsh) desktop auto-detection.
export function detectAgentCli(name, env = process.env, platform = process.platform) {
  if (name === 'dsh') {
    const cli = resolveDshCli(env, platform);
    return { name, found: cli.found, source: cli.source, cmd: cli.path || 'dsh', path: cli.path || null, hint: cli.found ? null : cli.hint };
  }
  const envVar = ENV_CMD[name];
  const override = envVar ? env[envVar] : null;
  if (override) {
    const p = findOnPath(override, env, platform);
    return { name, found: !!p, source: 'env', cmd: override, path: p, hint: p ? null : `${envVar} 指向的文件不存在。` };
  }
  const cmd = DEFAULT_BIN[name] || name;
  const p = findOnPath(cmd, env, platform);
  return { name, found: !!p, source: 'path', cmd, path: p, hint: p ? null : HINTS[name] };
}

function parseNodeVersion(v) {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(v || ''));
  return m ? { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) } : null;
}

export function doctorReport({ configPath, env = process.env, platform = process.platform, nodeVersion = process.versions.node } = {}) {
  const nv = parseNodeVersion(nodeVersion);
  const node = {
    version: String(nodeVersion),
    ok: !!nv && nv.major >= MIN_NODE_MAJOR,
    hint: nv && nv.major >= MIN_NODE_MAJOR ? null : `Node ${MIN_NODE_MAJOR} 或更新版本才支持 dsh-ab（当前 ${nodeVersion || '未知'}）。`,
  };
  const tools = AGENT_CLIS.map((name) => {
    const t = detectAgentCli(name, env, platform);
    return { ...t, hint: t.found ? null : (t.hint || HINTS[name]) };
  });
  const result = { ok: node.ok, node, tools, config: null, preflight: [] };

  if (configPath) {
    const abs = path.resolve(configPath);
    const cfgRes = { path: abs, status: 'missing', message: '找不到配置文件（可先运行 dsh-ab init）', adapters: [] };
    if (!fs.existsSync(abs)) {
      result.config = cfgRes;
      return result;
    }
    let cfg;
    try {
      cfg = normalizeConfig(parseYaml(fs.readFileSync(abs, 'utf8')));
    } catch (e) {
      cfgRes.status = 'invalid';
      cfgRes.message = '配置有误: ' + (e && e.message ? e.message : String(e));
      result.config = cfgRes;
      result.ok = false;
      return result;
    }
    const names = [...new Set(cfg.variants.map((v) => v.platform || cfg.adapter.type || 'dsh'))];
    const adapters = names.map((name) => {
      if (name === 'command') return { name, ok: true, detail: 'command adapter：不需要外部 CLI' };
      const t = tools.find((x) => x.name === name);
      if (t && t.found) {
        const via = t.source === 'env' ? 'env 覆盖' : t.source === 'desktop' ? 'Windows 桌面版自动探测' : 'PATH';
        return { name, ok: true, detail: `${via} → ${t.path || t.cmd}` };
      }
      return { name, ok: false, detail: `${name} 不可用：没有找到对应 CLI（${t ? t.hint : '未知适配器'}）` };
    });
    if (adapters.some((a) => !a.ok)) result.ok = false;
    result.config = {
      path: abs,
      status: 'ok',
      message: `adapter=${cfg.adapter.type}, variants=${cfg.variants.length} (${cfg.variants.map((v) => v.id).join(', ')}), tasks=${cfg.tasks.length}, trials=${cfg.trials}`,
      adapters,
      config: cfg,
    };
    const configDir = path.dirname(abs);
    const seen = new Set();
    for (const variant of cfg.variants) {
      const platform = variant.platform || cfg.adapter.type || 'dsh';
      if (platform !== 'dsh') continue;
      const profile = variant.profile || cfg.adapter.profile || 'headless';
      const homeKey = (variant.env && variant.env.DSH_HOME) || env.DSH_HOME || '';
      const key = profile + '|' + path.resolve(String(homeKey || '.')) + '|' + configDir;
      if (seen.has(key)) continue;
      seen.add(key);
      const p = preflightDsh({ profile, env, variant, configDir });
      result.preflight.push({ variantId: variant.id, ...p });
      if (!p.ok) result.ok = false;
    }
  }
  return result;
}

function homeSourceLabel(p) {
  if (p.homeSource === 'auto') return `自带（${p.home}）`;
  if (p.homeSource === 'user') return `用户 DSH_HOME（${p.home}）`;
  return `默认（${p.home}）`;
}

function keyLabel(p) {
  if (p.keyPresent) return '已设置（DEEPSEEK_API_KEY）';
  if (p.credentialsPresent) return '未设环境变量（home 里有已保存凭据）';
  return '未设置（没有 DEEPSEEK_API_KEY，也没有已保存凭据）';
}

function toolSourceLabel(t) {
  if (t.source === 'env') return '（env 覆盖）';
  if (t.source === 'desktop') return '（Windows 桌面版自动探测）';
  return '';
}

export function formatDoctor(rep) {
  const lines = [];
  const mark = (ok) => (ok ? '[OK]' : '[!!]');
  lines.push('dsh-ab doctor（只做本地检查，不调用模型）');
  lines.push(`  ${mark(rep.node.ok)} Node ${rep.node.version}${rep.node.ok ? '' : ' — ' + rep.node.hint}`);
  for (const t of rep.tools) {
    if (t.found) lines.push(`  [OK] ${t.name} CLI: ${t.path || t.cmd}${toolSourceLabel(t)}`);
    else lines.push(`  [--] ${t.name} CLI: 未找到 — ${t.hint}`);
  }
  if (rep.config) {
    lines.push(`配置: ${rep.config.path}`);
    if (rep.config.status === 'ok') {
      lines.push(`  [OK] ${rep.config.message}`);
      for (const a of rep.config.adapters) lines.push(`  ${mark(a.ok)} ${a.detail}`);
      for (const p of rep.preflight || []) {
        if (p.ok) {
          lines.push(`  [OK] DSH 预检 profile "${p.profile}": provider=${p.provider || '未知'}，profile 来源=${homeSourceLabel(p)}，key=${keyLabel(p)}${p.homeSource === 'auto' ? '（自带 home，key 只读环境变量）' : p.customHome ? '（隔离/自定义 DSH home）' : ''}`);
        } else {
          lines.push(`  [!!] DSH 预检 profile "${p.profile}": ${p.message}`);
          lines.push(`       profile 来源=${homeSourceLabel(p)}，key=${keyLabel(p)}`);
          for (const h of p.hints || []) lines.push(`       → ${h}`);
        }
      }
    } else {
      lines.push(`  ${rep.config.status === 'invalid' ? '[!!]' : '[--]'} ${rep.config.message}`);
    }
  }
  const preflightOk = !(rep.preflight || []).some((p) => !p.ok);
  lines.push(rep.ok && preflightOk ? '结论: 环境可用于 dsh-ab（运行前确认对应的 CLI 与凭据已就绪，真实调用会花 token）。' : '结论: 有检查项未通过，请按上面的提示处理。');
  return lines.join('\n');
}
