import { createDshAdapter } from './dsh.js';
import { createCommandAdapter } from './command.js';

export function createAdapter(cfg = {}) {
  const type = cfg.type || 'dsh';
  if (type === 'dsh') return createDshAdapter({ profile: cfg.profile });
  if (type === 'command') return createCommandAdapter();
  throw new Error(`unknown adapter type: ${type} (supported: dsh, command)`);
}
