// Environment checks for `dsh-ab doctor`: no model calls, no network, no installs.
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_BIN, ENV_CMD } from './adapters/cli-agents.js';
import { parseYaml } from './yaml.js';
import { normalizeConfig } from './runner.js';
import { preflightDsh } from './preflight.js';

export const MIN_NODE_MAJOR = 22;
export const AGENT_CLIS = ['dsh', 'codex', 'claude', 'cursor'];

const HINTS = {
  dsh: 'DSH (DeepSeek Harness) 不在 PATH 上：可在真实运行环境里设置 DSH_NODE_EXECUTABLE 和 DSH_INSTALL_DIR，或设置 DSH_AB_DSH_CMD 指向可执行文件；只做零成本 demo 可以忽略。',
  codex: 'Codex CLI 不在 PATH 上：安装并登录 codex，或设置 DSH_AB_CODEX_CMD 指向它的可执行文件；只做零成本 demo 可以忽略。',
  claude: 'Claude Code CLI 不在 PATH 上：安装并登录 claude，或设置 DSH_AB_CLAUDE_CMD；只做零成本 demo 可以忽略。',
  cursor: 'Cursor CLI (cursor-agent) 不在 PATH 上：安装并登录 cursor-agent，或设置 DSH_AB_CURSOR_CMD；只做零成本 demo 可以忽略。',
};

function isExecutableFile(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

export function findOnPath(cmd, env = process.env, platform = process.platform) {
  if (!cmd) return null;
  if (cmd.includes('/') || cmd.includes('\\') || path.isAbsolute(cmd)) return isExecutableFile(cmd) ? cmd : null;
  const pathVar = env.PATH || env.Path || env.path || '';
  const dirs = String(pathVar).split(path.delimiter).filter(Boolean);
  const exts = platform === 'win32' ? String(env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, cmd + ext);
      if (isExecutableFile(candidate)) return candidate;
    }
  }
  return null;
}

// How the adapter would locate this CLI: env override first (same precedence as the adapters), then PATH.
export function detectAgentCli(name, env = process.env, platform = process.platform) {
  if (name === 'dsh') {
    if (env.DSH_AB_DSH_CMD) {
      const p = findOnPath(env.DSH_AB_DSH_CMD, env, platform);
      return { name, found: !!p, source: 'env', cmd: env.DSH_AB_DSH_CMD, path: p, hint: p ? null : 'DSH_AB_DSH_CMD 指向的文件不存在。' };
    }
    if (env.DSH_NODE_EXECUTABLE && env.DSH_INSTALL_DIR) {
      const bin = path.join(env.DSH_INSTALL_DIR, 'lib', 'bin.js');
      const ok = isExecutableFile(env.DSH_NODE_EXECUTABLE) && isExecutableFile(bin);
      return { name, found: ok, source: 'env', cmd: `${env.DSH_NODE_EXECUTABLE} ${bin}`, path: ok ? env.DSH_NODE_EXECUTABLE : null, hint: ok ? null : 'DSH_NODE_EXECUTABLE 或 DSH_INSTALL_DIR/lib/bin.js 不存在。' };
    }
    const p = findOnPath(DEFAULT_BIN.dsh || 'dsh', env, platform);
    return { name, found: !!p, source: 'path', cmd: DEFAULT_BIN.dsh || 'dsh', path: p, hint: p ? null : HINTS.dsh };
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
      if (t && t.found) return { name, ok: true, detail: `${t.source === 'env' ? 'env 覆盖' : 'PATH'} → ${t.path || t.cmd}` };
      return { name, ok: false, detail: `${name} 不可用：没有找到对应 CLI（${t ? t.hint : '未知适配器'}）` };
    });
    result.config = {
      path: abs,
      status: 'ok',
      message: `adapter=${cfg.adapter.type}, variants=${cfg.variants.length} (${cfg.variants.map((v) => v.id).join(', ')}), tasks=${cfg.tasks.length}, trials=${cfg.trials}`,
      adapters,
      config: cfg,
    };
    const seen = new Set();
    for (const variant of cfg.variants) {
      const platform = variant.platform || cfg.adapter.type || 'dsh';
      if (platform !== 'dsh') continue;
      const profile = variant.profile || cfg.adapter.profile || 'headless';
      const homeKey = (variant.env && variant.env.DSH_HOME) || env.DSH_HOME || '';
      const key = profile + '|' + path.resolve(String(homeKey || '.'));
      if (seen.has(key)) continue;
      seen.add(key);
      const p = preflightDsh({ profile, env, variant });
      result.preflight.push({ variantId: variant.id, ...p });
      if (!p.ok) result.ok = false;
    }
  }
  return result;
}

export function formatDoctor(rep) {
  const lines = [];
  const mark = (ok) => (ok ? '[OK]' : '[!!]');
  lines.push('dsh-ab doctor（只做本地检查，不调用模型）');
  lines.push(`  ${mark(rep.node.ok)} Node ${rep.node.version}${rep.node.ok ? '' : ' — ' + rep.node.hint}`);
  for (const t of rep.tools) {
    if (t.found) lines.push(`  [OK] ${t.name} CLI: ${t.path || t.cmd}${t.source === 'env' ? '（env 覆盖）' : ''}`);
    else lines.push(`  [--] ${t.name} CLI: 未找到 — ${t.hint}`);
  }
  if (rep.config) {
    lines.push(`配置: ${rep.config.path}`);
    if (rep.config.status === 'ok') {
      lines.push(`  [OK] ${rep.config.message}`);
      for (const a of rep.config.adapters) lines.push(`  ${mark(a.ok)} ${a.detail}`);
      for (const p of rep.preflight || []) {
        if (p.ok) {
          lines.push(`  [OK] DSH 预检 profile "${p.profile}": provider=${p.provider || '未知'}${p.customHome ? '（隔离/自定义 DSH home）' : ''}`);
        } else {
          lines.push(`  [!!] DSH 预检 profile "${p.profile}": ${p.message}`);
          for (const h of p.hints || []) lines.push(`       → ${h}`);
        }
      }
    } else {
      lines.push(`  ${rep.config.status === 'invalid' ? '[!!]' : '[--]'} ${rep.config.message}`);
    }
  }
  const preflightOk = !(rep.preflight || []).some((p) => !p.ok);
  lines.push(rep.ok && preflightOk ? '结论: 环境可用于 dsh-ab（真正运行某个 adapter 前，确认对应 CLI 已安装并登录）。' : '结论: 有检查项未通过，请按上面的提示处理。');
  return lines.join('\n');
}
