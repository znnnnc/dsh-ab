import { createDshAdapter } from './dsh.js';
import { createCommandAdapter } from './command.js';
import { CLI_AGENT_TYPES, createCliAgentAdapter } from './cli-agents.js';

export const ADAPTER_TYPES = ['dsh', 'command', ...CLI_AGENT_TYPES];

function singleAdapter(cfg = {}) {
  const type = cfg.type || 'dsh';
  if (type === 'dsh') return createDshAdapter({ profile: cfg.profile, sessionDirs: cfg.sessionDirs, configDir: cfg.configDir });
  if (type === 'command') return createCommandAdapter();
  if (CLI_AGENT_TYPES.includes(type)) return createCliAgentAdapter(type, cfg);
  throw new Error(`unknown adapter type: ${type} (supported: ${ADAPTER_TYPES.join(', ')})`);
}

// cfg = adapter section; config = normalized ab.yaml (used for per-variant `platform`).
export function createAdapter(cfg = {}, config = {}) {
  const variants = Array.isArray(config.variants) ? config.variants : [];
  const withPlatform = variants.filter((v) => v && v.platform);
  if (!withPlatform.length) return singleAdapter(cfg);
  const without = variants.filter((v) => !v || !v.platform);
  if (without.length) {
    throw new Error(`variant "${without[0] && without[0].id}": 一旦有 variant 写了 platform，每个 variant 都必须写 platform`);
  }
  const cache = new Map();
  const names = [...new Set(variants.map((v) => v.platform))];
  for (const p of names) {
    if (!ADAPTER_TYPES.includes(p)) throw new Error(`unknown adapter type: ${p} (supported: ${ADAPTER_TYPES.join(', ')})`);
  }
  return {
    name: 'multi(' + names.join('+') + ')',
    run(ctx) {
      const platform = ctx.variant.platform;
      if (!cache.has(platform)) cache.set(platform, singleAdapter({ ...cfg, type: platform }));
      return cache.get(platform).run(ctx);
    },
  };
}
