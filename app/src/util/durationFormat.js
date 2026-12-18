// Single duration formatter for planner-facing tables, reports, and toasts.
// Compact grid cells use "<n>d" (e.g. "0d", "5d", "-4d") under a "Duration (working days)" header;
// prose messages (toasts, summaries) use "<n> working days".

export const DURATION_COL_HEADER = 'Duration (working days)';

export function formatDurationDays(value, { signed = false, empty = '—', decimals = 1 } = {}) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return empty;
  const n = Number(value);
  const scale = Math.pow(10, decimals);
  const rounded = Math.round(n * scale) / scale;
  const prefix = signed && rounded > 0 ? '+' : '';
  return `${prefix}${rounded}d`;
}

export function formatDurationProse(value, { empty = '—', decimals = 1 } = {}) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return empty;
  const n = Number(value);
  const scale = Math.pow(10, decimals);
  const rounded = Math.round(n * scale) / scale;
  const unit = Math.abs(rounded) === 1 ? 'working day' : 'working days';
  return `${rounded} ${unit}`;
}
