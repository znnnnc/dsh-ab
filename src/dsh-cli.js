// Locate the DSH CLI: env overrides, then PATH, then the Windows desktop install.
import fs from 'node:fs';
import path from 'node:path';

function isFile(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

export function findOnPath(cmd, env = process.env, platform = process.platform) {
  if (!cmd) return null;
  if (cmd.includes('/') || cmd.includes('\\') || path.isAbsolute(cmd)) return isFile(cmd) ? cmd : null;
  const pathVar = env.PATH || env.Path || env.path || '';
  const dirs = String(pathVar).split(path.delimiter).filter(Boolean);
  const exts = platform === 'win32' ? String(env.PATHEXT || '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean) : [''];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, cmd + ext);
      if (isFile(candidate)) return candidate;
    }
  }
  return null;
}

function isWindowsShell(cmd, platform) {
  return platform === 'win32' && /\.(cmd|bat)$/i.test(cmd);
}

// Plain Node cannot stat paths inside app.asar; Electron (ELECTRON_RUN_AS_NODE=1)
// resolves `resources/app.asar/dsh/lib/bin.js` itself, so the archive file is enough.
export function desktopDshInstall(env = process.env, platform = process.platform) {
  if (platform !== 'win32') return null;
  const local = env.LOCALAPPDATA && String(env.LOCALAPPDATA).trim();
  if (!local) return null;
  const appDir = path.join(local, 'Programs', 'DeepSeek Harness');
  const exe = path.join(appDir, 'DeepSeek Harness.exe');
  if (!isFile(exe)) return null;
  const asarDir = path.join(appDir, 'resources', 'app.asar');
  const bin = path.join(asarDir, 'dsh', 'lib', 'bin.js');
  if (!isFile(bin) && !isFile(asarDir)) return null;
  return { exe, bin, prefix: [bin], electron: true, source: 'desktop' };
}

const NOT_FOUND_HINT_WIN = '找不到 DSH CLI：把 dsh 加入 PATH，或设置 DSH_AB_DSH_CMD 指向可执行文件；Windows 桌面版会自动探测 %LOCALAPPDATA%\\Programs\\DeepSeek Harness（未找到）。只做零成本 demo 不需要 DSH。';
const NOT_FOUND_HINT_OTHER = '找不到 DSH CLI：把 dsh 加入 PATH，或设置 DSH_AB_DSH_CMD，或设置 DSH_NODE_EXECUTABLE + DSH_INSTALL_DIR。只做零成本 demo 不需要 DSH。';

export function resolveDshCli(env = process.env, platform = process.platform) {
  const missing = (extra) => ({
    found: false, source: extra || 'none', cmd: null, prefix: [], shell: false, electron: false, path: null,
    hint: platform === 'win32' ? NOT_FOUND_HINT_WIN : NOT_FOUND_HINT_OTHER,
  });
  if (env.DSH_AB_DSH_CMD) {
    const cmd = String(env.DSH_AB_DSH_CMD);
    const p = findOnPath(cmd, env, platform);
    if (!p) return { ...missing('env'), hint: `DSH_AB_DSH_CMD 指向的文件不存在：${cmd}` };
    return { found: true, source: 'env', cmd: p, prefix: [], shell: isWindowsShell(p, platform), electron: false, path: p, hint: null };
  }
  if (env.DSH_NODE_EXECUTABLE && env.DSH_INSTALL_DIR) {
    const exe = String(env.DSH_NODE_EXECUTABLE);
    const bin = path.join(String(env.DSH_INSTALL_DIR), 'lib', 'bin.js');
    if (!isFile(exe) || !isFile(bin)) return { ...missing('env'), hint: 'DSH_NODE_EXECUTABLE 或 DSH_INSTALL_DIR/lib/bin.js 不存在。' };
    return { found: true, source: 'env', cmd: exe, prefix: [bin], shell: false, electron: true, path: exe, hint: null };
  }
  const onPath = findOnPath('dsh', env, platform);
  if (onPath) {
    return { found: true, source: 'path', cmd: onPath, prefix: [], shell: isWindowsShell(onPath, platform), electron: false, path: onPath, hint: null };
  }
  const desktop = desktopDshInstall(env, platform);
  if (desktop) {
    return { found: true, source: 'desktop', cmd: desktop.exe, prefix: desktop.prefix, shell: false, electron: true, path: desktop.exe, hint: null };
  }
  return missing();
}
