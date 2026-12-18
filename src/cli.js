#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from './yaml.js';
import { runAb, normalizeConfig } from './runner.js';
import { createAdapter } from './adapters/index.js';
import { summarize, compare } from './compare.js';
import { formatText, renderHtml } from './report.js';

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const HELP = `dsh-ab — 给 agent 的 Skill / 预设 / 配置做 A/B 对比的本地 CLI

用法:
  dsh-ab init [dir]             在当前目录（或 dir）生成示例 ab.yaml 和 fixtures
  dsh-ab run [ab.yaml] [--out report.html]
                                运行 A/B，打印终端表并写出单文件 HTML 对比卡
  dsh-ab validate [ab.yaml]     只解析并校验配置，不调用模型
  dsh-ab help

配置见 template/ab.yaml 与 README.md。每个 task × variant × trial 会启动一个新的
headless agent 进程，工作区是该 task 的 fixture 的临时副本。`;

function fail(msg) {
  console.error('dsh-ab: ' + msg);
  process.exit(1);
}

function cmdInit(dirArg) {
  const dir = path.resolve(dirArg || '.');
  const tpl = path.join(PKG_DIR, 'template');
  if (!fs.existsSync(tpl)) fail('template directory missing: ' + tpl);
  fs.mkdirSync(dir, { recursive: true });
  const copied = [];
  for (const rel of ['ab.yaml', 'fixtures/json-task/input.json', 'fixtures/text-task/notes.txt']) {
    const src = path.join(tpl, rel);
    const dest = path.join(dir, rel);
    if (fs.existsSync(dest)) { console.log('skip (exists): ' + rel); continue; }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    copied.push(rel);
  }
  console.log(`dsh-ab init: 已写入 ${dir}`);
  for (const c of copied) console.log('  + ' + c);
  if (!copied.length) console.log('  （没有文件被改动）');
  console.log('下一步: 编辑 ab.yaml 里的任务和 candidate 配置，然后运行 dsh-ab run ab.yaml');
}

function loadConfig(configPath) {
  const abs = path.resolve(configPath || 'ab.yaml');
  if (!fs.existsSync(abs)) fail(`找不到配置文件: ${abs}（先运行 dsh-ab init）`);
  let config;
  try { config = parseYaml(fs.readFileSync(abs, 'utf8')); } catch (e) { fail('解析配置失败: ' + e.message); }
  return { abs, dir: path.dirname(abs), config };
}

function cmdValidate(configPath) {
  const { abs, config } = loadConfig(configPath);
  let cfg;
  try { cfg = normalizeConfig(config); } catch (e) { fail('配置有误: ' + e.message); }
  console.log(`OK: ${abs}`);
  console.log(`adapter: ${cfg.adapter.type}${cfg.adapter.profile ? ' (profile ' + cfg.adapter.profile + ')' : ''}`);
  console.log(`variants: ${cfg.variants.map((v) => v.id).join(' vs ')}`);
  console.log(`trials: ${cfg.trials}, timeoutMs: ${cfg.timeoutMs}`);
  for (const t of cfg.tasks) {
    const count = Array.isArray(t.checks) ? t.checks.length : 0;
    console.log(`task ${t.id}: fixture=${t.fixture}, checks=${count}`);
    if (!count) console.log('  warning: 该 task 没有 checks，将永远判定为不通过');
  }
  console.log(`将启动 ${cfg.tasks.length} task × ${cfg.variants.length} variant × ${cfg.trials} trial = ${cfg.tasks.length * cfg.variants.length * cfg.trials} 次 agent 调用`);
}

async function cmdRun(configPath, outPath) {
  const { abs, dir, config } = loadConfig(configPath);
  let cfg;
  try { cfg = normalizeConfig(config); } catch (e) { fail('配置有误: ' + e.message); }
  let adapter;
  try { adapter = createAdapter(cfg.adapter); } catch (e) { fail(e.message); }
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
      console.log(`[${n}/${total}] ${r.taskId} · ${r.variantId} · trial ${r.trial} → ${r.passed ? 'PASS' : 'FAIL'} (${r.durationMs} ms)${failed ? ' — ' + failed : ''}`);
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
  console.log(formatText(cmp));
  const html = renderHtml(cmp, { generatedAt: new Date().toISOString() });
  const reportPath = path.resolve(outPath || path.join(dir, 'ab-report.html'));
  fs.writeFileSync(reportPath, html, 'utf8');
  console.log(`report: ${reportPath}`);
}

const args = process.argv.slice(2);
const cmd = args[0] || 'help';
if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
  console.log(HELP);
} else if (cmd === 'init') {
  cmdInit(args[1]);
} else if (cmd === 'validate') {
  cmdValidate(args[1]);
} else if (cmd === 'run') {
  let out;
  const rest = [];
  for (let k = 1; k < args.length; k++) {
    if (args[k] === '--out') { out = args[++k]; continue; }
    rest.push(args[k]);
  }
  await cmdRun(rest[0], out);
} else {
  console.error(`未知命令: ${cmd}\n`);
  console.log(HELP);
  process.exit(1);
}
