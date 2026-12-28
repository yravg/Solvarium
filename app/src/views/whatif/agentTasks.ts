import { addDays, daysBetween, readGanttWorkbook, idxToCol } from '../../io/xlsxGantt.js';
import { forecast } from '../../workspace/logic/whatIfFile.js';

export interface TrialActivityPred {
  id: string;
  type?: string;
  lag?: number;
}

export interface TrialActivity {
  id: string;
  name?: string;
  dur: number;
  cal?: string;
  preds: TrialActivityPred[];
}

export interface TrialRow {
  id: string;
  start: string;
  end: string;
  locked?: boolean;
  a: TrialActivity;
}

export interface TrialCalendar {
  week?: boolean[];
  exceptions?: unknown[];
  workExceptions?: unknown[];
}

export interface TrialForecastRun {
  finish: string;
  blockers: string[];
  rows: TrialRow[];
  index: Map<string, TrialRow>;
  res: { F: Record<string, number> };
  project: {
    horizon: number;
    defaultCal: string;
    calendars: Record<string, TrialCalendar>;
  };
}

export interface TrialSourceModel {
  day0: string;
  mismatches: unknown[];
  unchecked: unknown[];
  meta: {
    sheetName: string;
    asPlanned: Record<string, { row: number } | undefined>;
  };
}

export interface TrialFieldSpec {
  key: string;
  kind: 'duration' | 'release' | 'lag';
  value: number | string;
  from?: string;
  type?: string;
  anchor?: string;
}

export type TrialEditOp =
  | { kind: 'duration'; id: string; days: number }
  | { kind: 'link'; id: string; from: string; type: string; lag: number };

export interface PlannedTrial {
  op: TrialEditOp;
  spec: TrialFieldSpec;
  n: number;
  value: string | number;
}

export interface TrialResultOutput {
  run: TrialForecastRun;
  edits: TrialEditOp[];
  item: TrialRow | undefined;
  watch: TrialRow | undefined;
  moved: number;
}

export interface CellReadBackPayload {
  cell?: string;
  formula?: unknown;
  python?: unknown;
  value?: unknown;
  input?: string;
}

function check(ok: unknown, msg: string): asserts ok {
  if (!ok) throw new Error(msg);
}

const clean = (text: unknown): string => String(text ?? '').replace(/\s+/g, ' ').trim();

export function trialFields(src: TrialSourceModel, run: TrialForecastRun, id: string): TrialFieldSpec[] {
  const row = run.index.get(id);
  if (!row || row.locked) return [];
  const { a } = row;
  const fields: TrialFieldSpec[] = a.dur ? [{ key: 'duration', value: a.dur, kind: 'duration' }] : [];
  a.preds.forEach((p, i) => {
    const prior = run.index.get(p.id)?.a;
    const c = prior ? run.project.calendars[prior.cal || run.project.defaultCal] : undefined;
    const type = p.type || 'FS';
    const lag = p.lag || 0;
    if (!prior || !Number.isInteger(lag)) return;
    const link = { from: p.id, type };
    if (type === 'FS' && c?.week?.every(Boolean) && !c.exceptions?.length && !c.workExceptions?.length) {
      const anchor = addDays(src.day0, run.res.F[p.id]) as string;
      fields.push({ key: 'release:' + i, kind: 'release', ...link, anchor, value: addDays(anchor, lag) as string });
    }
    fields.push({ key: 'lag:' + i, kind: 'lag', ...link, value: lag });
  });
  return fields;
}

export function planTrial(
  src: TrialSourceModel,
  run: TrialForecastRun,
  { id, field, value }: { id: string; field: string; value: string | number },
): PlannedTrial {
  const spec = trialFields(src, run, id).find((f) => f.key === field);
  check(spec, 'Choose an editable activity and an existing link or duration.');
  const release = spec.kind === 'release';
  if (release) {
    const strVal = String(value);
    check(
      /^\d{4}-\d{2}-\d{2}$/.test(strVal) && Number.isFinite(Date.parse(strVal)) && addDays(strVal, 0) === strVal && strVal >= src.day0,
      'Choose a valid date on or after project start.',
    );
  } else {
    check(/^-?\d+$/.test(String(value)), 'Enter whole working days.');
  }
  const n = release ? (daysBetween(spec.anchor, String(value)) as number) : Number(value);
  check(Number.isSafeInteger(n) && Math.abs(n) < run.project.horizon, 'The value is outside the calendar.');
  check(release ? value !== spec.value : n !== spec.value, 'Choose a different value from the current one.');
  if (spec.kind === 'duration') {
    check(n > 0, 'Use at least one working day.');
  } else {
    const priorDur = spec.from ? (run.index.get(spec.from)?.a.dur ?? 0) : 0;
    check(n >= 0 || priorDur > 0, 'A release cannot precede the project origin.');
  }
  const op: TrialEditOp = spec.kind === 'duration'
    ? { kind: 'duration', id, days: n }
    : { kind: 'link', id, from: spec.from || '', type: spec.type || 'FS', lag: n };
  return { op, spec, n, value: release ? value : n };
}

export function trialResult(
  src: TrialSourceModel,
  edits: TrialEditOp[],
  plan: PlannedTrial,
  target?: string,
): TrialResultOutput {
  check(!src.mismatches.length && !src.unchecked.length, 'Reconcile source dates in Checks first.');
  const working = forecast(src, edits) as unknown as TrialForecastRun;
  const id = plan.op.id;
  const now = trialFields(src, working, id).find((field) => field.key === plan.spec.key);
  check(
    now && now.value === plan.spec.value && now.from === plan.spec.from && now.type === plan.spec.type,
    'The working schedule changed. Recreate this trial.',
  );
  const ops = [...edits, plan.op];
  const run = forecast(src, ops) as unknown as TrialForecastRun;
  check(!run.blockers.length, run.blockers[0]);
  const item = run.index.get(plan.op.id);
  const changed = run.rows.filter((r) => {
    const before = working.index.get(r.id);
    return !before || before.start !== r.start || before.end !== r.end;
  });
  const watch = (target ? run.index.get(target) : undefined) || changed.filter((r) => r.a.dur).sort((a, b) => b.end.localeCompare(a.end))[0] || item;
  return { run, edits: ops, item, watch, moved: changed.length };
}

export function sourceCells(
  bytes: Uint8Array,
  src: TrialSourceModel,
): (row: TrialRow, locations?: Record<string, number>) => { cell: string; label: string; header: string } {
  const { dateHeader, rows } = readGanttWorkbook(bytes, { sheet: src.meta.sheetName }) as unknown as {
    dateHeader: { row: number; colOfDate: Record<string, number> };
    rows: Array<{ kind: string; row: number; spans: Array<{ col: number; end: string; label: string }> }>;
  };
  const spans = new Map<string, { col: number; end: string; label: string }>(
    rows.filter((r) => r.kind === 'vessel').flatMap((r) => r.spans.map((s) => [r.row + ':' + s.col, s] as const)),
  );
  return (row, locations) => {
    const number = locations?.[row.id] || src.meta.asPlanned[row.id]?.row;
    const col = dateHeader.colOfDate[row.start];
    const span = spans.get(number + ':' + col);
    check(span && span.end === row.end && clean(span.label) === clean(row.a.name), `Cannot verify the source bar for ${row.id}.`);
    return { cell: idxToCol(col) + number, label: span.label, header: idxToCol(col) + dateHeader.row };
  };
}

export function readBack(data: CellReadBackPayload | null | undefined, cell: string, expected: number | string): number | string | undefined {
  check(
    data?.cell === cell &&
      !data.formula &&
      !data.python &&
      (typeof expected === 'number' ? data.value === expected : clean(data.input) === clean(expected)),
    `GridCraft read-back did not match ${cell}. No case was applied.`,
  );
  return typeof expected === 'number' ? (data.value as number) : data.input;
}
