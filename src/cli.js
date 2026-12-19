#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from './yaml.js';
import { runAb, normalizeConfig, resolvePostRunFiles, taskTurns, variantMeta } from './runner.js';
import { createAdapter } from './adapters/index.js';
import { summarize, compare } from './compare.js';
import { formatText, renderHtml, renderMarkdown } from './report.js';
import { doctorReport, formatDoctor } from './doctor.js';
import { preflightConfig, formatPreflight, ensureAutoDshHome } from './preflight.js';

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const PACKS_DIR = path.join(PKG_DIR, 'packs');

const HELP = `dsh-ab — 给 agent 的 Skill / 预设 / 配置 / 模型做 A/B 对比的本地 CLI

用法:
  dsh-ab init [dir]             生成示例 ab.yaml 和 fixtures（默认是零成本 command adapter 示例，
                                直接 run 就能出对比卡，不调用模型）
  dsh-ab init --pack <name> [dir]
                                生成指定任务包（ab.yaml + fixtures + solution）
  dsh-ab packs                  列出内置任务包
  dsh-ab doctor [ab.yaml]       检查环境：Node 版本、PATH 上的 dsh/codex/claude/cursor、
                                配置是否有效（不调用模型）
  dsh-ab run [ab.yaml] [--out report.html] [--format html|markdown|both]
                                运行 A/B，打印终端表并写出对比卡（默认单文件 HTML；
                                markdown 是可直接贴进 PR 评论 / CI summary 的表格）
  dsh-ab validate [ab.yaml]     只解析并校验配置，不调用模型
  dsh-ab help

adapter.type: dsh（默认）| codex | claude | cursor | command
配置见 template/ab.yaml 与 README.md。每个 task × variant × trial 会启动一个新的
headless agent 进程，工作区是该 task 的 fixture 的临时副本。`;

function fail(msg) {
  console.error('dsh-ab: ' + msg);
  process.exit(1);
}

function listPacks() {
  if (!fs.existsSync(PACKS_DIR)) return [];
  return fs.readdirSync(PACKS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(PACKS_DIR, d.name, 'ab.yaml')))
    .map((d) => {
      let desc = '';
      const readme = path.join(PACKS_DIR, d.name, 'README.md');
      if (fs.existsSync(readme)) {
        const first = fs.readFileSync(readme, 'utf8').split(/\r?\n/)[0] || '';
        desc = first.replace(/^#\s*/, '').replace(/^[^—]+—\s*/, '');
      }
      return { name: d.name, desc };
    });
}

function walkFiles(root, rel = '') {
  const out = [];
  for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? rel + '/' + entry.name : entry.name;
    if (entry.isDirectory()) out.push(...walkFiles(root, r));
    else out.push(r);
  }
  return out;
}

function cmdPacks() {
  const packs = listPacks();
  if (!packs.length) { console.log('（没有内置任务包）'); return; }
  console.log('内置任务包（dsh-ab init --pack <name> <dir>）：');
  for (const p of packs) console.log(`  ${p.name.padEnd(14)} ${p.desc}`);
  console.log('每个包里的 solution/ 是该任务的一个参考解，可用来核对检查项。');
}

function cmdInit(dirArg, packName) {
  const src = packName ? path.join(PACKS_DIR, packName) : path.join(PKG_DIR, 'template');
  if (packName && !fs.existsSync(path.join(src, 'ab.yaml'))) {
    fail(`没有任务包 "${packName}"。可用：${listPacks().map((p) => p.name).join(', ') || '（无）'}`);
  }
  if (!fs.existsSync(src)) fail('template directory missing: ' + src);
  const dir = path.resolve(dirArg || '.');
  fs.mkdirSync(dir, { recursive: true });
  const copied = [];
  for (const rel of walkFiles(src)) {
    if (packName && rel === 'README.md') continue;
    if (/^ab-report\.(html|md)$/i.test(rel)) continue;
    const dest = path.join(dir, rel);
    if (fs.existsSync(dest)) { console.log('skip (exists): ' + rel); continue; }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(src, rel), dest);
    copied.push(rel);
  }
  console.log(`dsh-ab init${packName ? ' --pack ' + packName : ''}: 已写入 ${dir}`);
  for (const c of copied) console.log('  + ' + c);
  if (!copied.length) console.log('  （没有文件被改动）');
  if (packName) console.log(`包说明: packs/${packName}/README.md（仓库内）；solution/ 是参考解，不属于运行必需。`);
  console.log('下一步: 先直接运行 dsh-ab run ab.yaml 看零成本示例（command adapter，不调用模型）；');
  console.log('        dsh-ab doctor ab.yaml 可检查本机 Node / CLI 环境（同样不调用模型）；');
  console.log('        要测真实 agent 时，把 ab.yaml 的 adapter.type 改成 dsh / codex / claude / cursor 并补上 variant 的 model 等配置。');
}

function loadConfig(configPath) {
  const abs = path.resolve(configPath || 'ab.yaml');
  if (!fs.existsSync(abs)) fail(`找不到配置文件: ${abs}（先运行 dsh-ab init）`);
  let config;
  try { config = parseYaml(fs.readFileSync(abs, 'utf8')); } catch (e) { fail('解析配置失败: ' + e.message); }
  return { abs, dir: path.dirname(abs), config };
}

function cmdValidate(configPath) {
  const { abs, dir, config } = loadConfig(configPath);
  let cfg;
  try { cfg = normalizeConfig(config); } catch (e) { fail('配置有误: ' + e.message); }
  for (const t of cfg.tasks) {
    let entries;
    try { entries = resolvePostRunFiles(t, dir); } catch (e) { fail('配置有误: ' + e.message); }
    for (const e of entries) {
      if (!fs.existsSync(e.from) || !fs.statSync(e.from).isFile()) fail(`配置有误: task ${t.id} 的 ${e.kind} 文件不存在: ${e.from}`);
    }
  }
  console.log(`OK: ${abs}`);
  console.log(`adapter: ${cfg.adapter.type}${cfg.adapter.profile ? ' (profile ' + cfg.adapter.profile + ')' : ''}`);
  console.log(`variants: ${cfg.variants.map((v) => `${v.id}${v.platform ? '[' + v.platform + (v.model ? ':' + v.model : '') + ']' : ''}`).join(' vs ')}`);
  console.log(`trials: ${cfg.trials}, timeoutMs: ${cfg.timeoutMs}`);
  for (const t of cfg.tasks) {
    const count = Array.isArray(t.checks) ? t.checks.length : 0;
    const post = resolvePostRunFiles(t, dir);
    const postNote = post.length ? `, postRunFiles=${post.length}` : '';
    const turns = taskTurns(t);
    const turnNote = turns.length > 1 ? `, turns=${turns.length}` : '';
    console.log(`task ${t.id}: fixture=${t.fixture}, checks=${count}${turnNote}${postNote}`);
    if (!count) console.log('  warning: 该 task 没有 checks，将永远判定为不通过');
  }
  console.log(`将启动 ${cfg.tasks.length} task × ${cfg.variants.length} variant × ${cfg.trials} trial = ${cfg.tasks.length * cfg.variants.length * cfg.trials} 次 agent 调用`);
}

async function cmdRun(configPath, outPath, format = 'html') {
  if (!['html', 'markdown', 'both'].includes(format)) fail(`--format 只能是 html、markdown 或 both（收到: ${format}）`);
  const { abs, dir, config } = loadConfig(configPath);
  let cfg;
  try { cfg = normalizeConfig(config); } catch (e) { fail('配置有误: ' + e.message); }
  const preflight = preflightConfig(cfg, process.env, { configDir: dir });
  if (preflight.length) {
    fail('启动前预检失败（没有发起任何模型调用）：\n' + preflight.map((f) => `variant ${f.variantId}（profile ${f.profile}）: ${formatPreflight(f)}`).join('\n'));
  }
  cfg.adapter.configDir = dir;
  const autoHome = ensureAutoDshHome(dir, process.env);
  if (autoHome.active) process.env.DSH_HOME = autoHome.home;
  let adapter;
  try { adapter = createAdapter(cfg.adapter, cfg); } catch (e) { fail(e.message); }
  const total = cfg.tasks.length * cfg.variants.length * cfg.trials;
  console.log(`dsh-ab run: ${cfg.tasks.length} task × ${cfg.variants.length} variant × ${cfg.trials} trial = ${total} 次调用（adapter: ${adapter.name}）`);
  let n = 0;
  const results = await runAb({
    config: cfg,
    configDir: dir,
    adapter,
    onResult(r) {
      n++;
      const failed = r.checks.filter((c) => !c.ok).map((c) => `${c.type}: ${c.detail}`).join('; ');
      const tk = r.tokens ? `, tokens ${r.tokens.input}/${r.tokens.output}${r.tokensSource === 'session' ? ' via session' : ''}` : '';
      console.log(`[${n}/${total}] ${r.taskId} · ${r.variantId} · trial ${r.trial} → ${r.passed ? 'PASS' : 'FAIL'} (${r.durationMs} ms${tk})${failed ? ' — ' + failed : ''}`);
      if (!r.passed && r.exitCode !== 0 && r.exitCode !== null) {
        const tail = (r.stderr || '').trim().split(/\r?\n/).slice(-3).join(' | ');
        if (tail) console.log('      stderr: ' + tail.slice(0, 400));
      }
      if (!r.passed && r.exitCode === null && r.stderr) {
        const tail = r.stderr.trim().split(/\r?\n/).slice(-3).join(' | ');
        console.log('      stderr: ' + tail.slice(0, 400));
      }
    },
  });
  const summary = summarize(results, cfg);
  const cmp = compare(summary);
  console.log('');
  const meta = { generatedAt: new Date().toISOString(), currency: cfg.pricing && cfg.pricing.currency ? String(cfg.pricing.currency) : '', adapterName: adapter.name, variants: variantMeta(cfg) };
  console.log(formatText(cmp, meta));
  const html = renderHtml(cmp, meta);
  const md = renderMarkdown(cmp, meta);
  const baseOut = outPath ? path.resolve(outPath) : null;
  const htmlOut = baseOut && format !== 'markdown' ? baseOut : baseOut ? null : path.join(dir, 'ab-report.html');
  const mdOut = format === 'html' ? null : baseOut && format === 'markdown' ? baseOut : baseOut && format === 'both' ? baseOut.replace(/\.html?$/i, '') + '.md' : path.join(dir, 'ab-report.md');
  if (htmlOut && format !== 'markdown') { fs.mkdirSync(path.dirname(htmlOut), { recursive: true }); fs.writeFileSync(htmlOut, html, 'utf8'); console.log(`report: ${htmlOut}`); }
  if (mdOut) { fs.mkdirSync(path.dirname(mdOut), { recursive: true }); fs.writeFileSync(mdOut, md, 'utf8'); console.log(`markdown: ${mdOut}`); }
}

function cmdDoctor(configPath) {
  let p = configPath;
  if (p && !fs.existsSync(path.resolve(p))) fail(`找不到配置文件: ${path.resolve(p)}`);
  if (!p && fs.existsSync(path.resolve('ab.yaml'))) p = 'ab.yaml';
  const rep = doctorReport({ configPath: p });
  console.log(formatDoctor(rep));
  if (!rep.ok || (rep.config && rep.config.status === 'invalid')) process.exit(1);
}

const args = process.argv.slice(2);
const cmd = args[0] || 'help';
if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
  console.log(HELP);
} else if (cmd === 'packs') {
  cmdPacks();
} else if (cmd === 'init') {
  let pack;
  const rest = [];
  for (let k = 1; k < args.length; k++) {
    if (args[k] === '--pack') { pack = args[++k]; continue; }
    rest.push(args[k]);
  }
  if (pack === undefined && args.includes('--pack')) fail('--pack 后面需要任务包名字（dsh-ab packs 查看）');
  cmdInit(rest[0], pack);
} else if (cmd === 'validate') {
  cmdValidate(args[1]);
} else if (cmd === 'doctor') {
  cmdDoctor(args[1]);
} else if (cmd === 'run') {
  let out;
  let format;
  const rest = [];
  for (let k = 1; k < args.length; k++) {
    if (args[k] === '--out') { out = args[++k]; continue; }
    if (args[k] === '--format') { format = args[++k]; continue; }
    if (args[k].startsWith('--format=')) { format = args[k].slice('--format='.length); continue; }
    rest.push(args[k]);
  }
  await cmdRun(rest[0], out, format || 'html');
} else {
  console.error(`未知命令: ${cmd}\n`);
  console.log(HELP);
  process.exit(1);
}
