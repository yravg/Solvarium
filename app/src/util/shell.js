// Shell helpers: the one date format and the single "next step" the KPI strip suggests.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// P6 default DD-MMM-YY; reads the same in every locale.
export function fmtDayP6(utcMs) {
  const d = new Date(utcMs);
  return String(d.getUTCDate()).padStart(2, '0') + '-' + MON[d.getUTCMonth()] + '-' + String(d.getUTCFullYear()).slice(-2);
}

// Most urgent first: an overloaded CPM plan cannot be executed, then a finish past the
// deadline, then a leveled plan that still sits above the CPM bound.
export function pickNextAction({ kind, overN, penalty, gap, hasDeadline }) {
  if (kind === 'busy') return null;
  if (kind === 'cpm' && overN > 0) return 'level';
  if (hasDeadline && penalty > 0) return 'accelerate';
  if (kind === 'leveled' && gap > 0) return 'optimize';
  return null;
}
