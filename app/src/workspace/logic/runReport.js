// Calculation report and run history (U05 SP-UX-05-01): what the plan on screen says, and how it moved since the previous run.
// A "run" is a distinct state of the plan on screen (CPM, an AIRL levelled plan, a Spider RSC plan): the panel records one whenever
// the plan, its duration, its finish or its overloads change, so a Level run shows "-3 wd against the previous run".
// Pure: no React, no engine call. The adapter (shell/BottomPanel.jsx) supplies the numbers the Gantt and the KPI strip show.
export const RUNS_MAX = 20;

const same = (a, b) => a && b && a.kind === b.kind && a.span === b.span && a.finish === b.finish && a.over === b.over && a.label === b.label;

// runs: newest first. Returns the same list when the state is the one already on top (no duplicate rows on a re-render).
export function pushRun(runs, run, max = RUNS_MAX) {
  const list = runs || [];
  if (!run || same(list[0], run)) return list;
  return [run, ...list].slice(0, max);
}

// Each run with its change against the next older run: spanDelta (working days or days of the run's unit), overDelta.
export function withDeltas(runs) {
  return (runs || []).map((r, i) => {
    const prev = runs[i + 1];
    return { ...r, spanDelta: prev ? round1(r.span - prev.span) : null, overDelta: prev ? r.over - prev.over : null };
  });
}
const round1 = (x) => Math.round(x * 10) / 10;

export const signed = (n, unit = '') => (n == null ? '' : (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n) + (unit ? ' ' + unit : ''));

// The report rows. plan = { label, finish, span, unit, over, critical, activities }, cpmSpan = the logic-bound duration (CPM),
// runs = withDeltas(run history), problems = { error, warn }. tone: 'good' | 'bad' | 'warn' | null.
export function reportModel({ plan, cpmSpan, runs, problems, stamp }) {
  const d = plan && runs && runs[0] ? runs[0].spanDelta : null;
  const vsCpm = plan && cpmSpan != null ? round1(plan.span - cpmSpan) : null;
  return {
    stamp: stamp || '',
    rows: [
      { key: 'plan', value: plan ? plan.label : '', tone: null },
      { key: 'finish', value: plan ? plan.finish : '', tone: null },
      { key: 'duration', value: plan ? plan.span + ' ' + plan.unit : '', tone: null },
      { key: 'vs_prev', value: d == null ? '' : signed(d, plan.unit), tone: d == null || d === 0 ? null : d < 0 ? 'good' : 'bad', none: d == null },
      { key: 'vs_cpm', value: vsCpm == null ? '' : signed(vsCpm, plan.unit), tone: vsCpm > 0 ? 'warn' : null, none: vsCpm == null },
      { key: 'activities', value: plan ? String(plan.activities) : '', tone: null },
      { key: 'critical', value: plan ? String(plan.critical) : '', tone: null },
      { key: 'overload', value: plan ? String(plan.over) : '', tone: plan && plan.over > 0 ? 'warn' : 'good' },
      { key: 'problems', value: problems ? problems.error + ' / ' + problems.warn : '', tone: problems && problems.error ? 'bad' : problems && problems.warn ? 'warn' : 'good' },
    ],
    runs: runs || [],
  };
}
