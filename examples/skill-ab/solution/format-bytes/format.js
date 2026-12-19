export function formatBytes(n) {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) {
    throw new RangeError('formatBytes: expected a non-negative finite number');
  }
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  if (n < 1024) return `${Math.trunc(n)} B`;
  let value = n;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${(Math.round(value * 10) / 10).toFixed(1)} ${units[i]}`;
}
