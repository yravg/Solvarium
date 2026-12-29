import * as E from '../engine/engine.js';
import { hasNonWorkingCalendar } from '../analysis/forensics/dragAnalysis.ts';
import { tr } from '../i18n/index.js';

export interface DragLabActivity {
  id: string;
  name: string;
  dur: number;
  crash?: unknown;
}

export interface DragLabProject {
  name: string;
  defaultCal: string;
  dayCost?: number;
  calendars: Record<string, unknown>;
  activities: DragLabActivity[];
}

export interface DragLabState {
  sample: 'fig1' | 'reverse' | 'calendar' | 'dataset' | string;
  mode: 'cpm' | 'airl' | string;
  zeroed?: string | null;
  results: Record<string, { drag: number; withD: number; withoutD: number }>;
}

export interface DragLabGeom {
  W: number;
  H: number;
  Hb: number;
  bars: unknown[];
  ghosts: unknown[];
  links: unknown[];
  strip: unknown[];
  bands: unknown[];
  base: { critical: Set<string>; TF: Record<string, number> } | null;
  shown: unknown;
}

export interface DragTableRow {
  id: string;
  name: string;
  dur: number;
  drag: number;
  dragWd: number;
  dragCost?: number;
  withDur: number;
  withWd: number;
  withoutDur: number;
  withoutWd: number;
  float: number;
  critical: boolean;
}

export interface DragLabRowView {
  key: string;
  id: string;
  code: string;
  name?: string;
  dur: number;
  withD: string;
  withoutD: string;
  drag: string;
  dragColor: string;
  dragCost: string;
  float: string;
  dot: string;
  bg: string;
  zeroed?: boolean;
  btn: string;
  onZero?: () => void;
}

export interface CrashRowView {
  key: string;
  label: string;
  value: string;
  color: string;
}

export interface DragLabApp {
  dlProject: () => DragLabProject;
  dlGeom: () => DragLabGeom;
  dragTable: (mode: string) => { rows: DragTableRow[] };
  fmtMoney: (n: number) => string;
  dlZero: (id: string) => void;
  memo: <T>(key: string, deps: unknown[], fn: () => T) => T;
  order: unknown;
  baseline: { makespan: number };
}

export interface DragLabContext {
  p: DragLabProject;
  st: { dragLab: DragLabState; crash: { actId?: string | null; cut: number } };
  isCon: boolean;
  unit: string;
}

export function buildDragLabVals(app: DragLabApp, { p, st, isCon, unit }: DragLabContext) {
  const dls = st.dragLab;
  const dlSamples = [
    ['fig1', 'Four activities (A–D)', 'FS + SS · the canonical example'],
    ['reverse', 'Reverse critical path', 'FF link · negative drag'],
    ['calendar', 'Multiple calendars', 'drag > duration via a weekend'],
    ['dataset', 'Current dataset', p.name],
  ].map(([value, label, title]) => ({ value, label, title, testid: 'draglab-sample-' + value }));
  const dlModeChips = [['cpm', 'CPM drag'], ['airl', 'AIRL drag (resource-constrained)']].map(([value, label]) => ({ value, label, testid: 'draglab-mode-' + value }));
  const dragColor = (d: number): string => (d > 0 ? 'var(--bad-ink)' : d < 0 ? 'var(--ok-ink)' : 'var(--text)');
  const dlIsDataset = dls.sample === 'dataset';
  const dlP = app.dlProject();
  const dlIsCon = hasNonWorkingCalendar(dlP);
  const dlUnit = dlIsCon ? 'wd' : 'd';
  let dlG: DragLabGeom = { W: 900, H: 80, Hb: 60, bars: [], ghosts: [], links: [], strip: [], bands: [], base: null, shown: null };
  if (!dlIsDataset) dlG = app.dlGeom();
  const dlTableSrc = dlIsDataset ? app.dragTable(dls.mode) : null;
  const dayCostD = dlP.dayCost || 0;
  let dlRows: DragLabRowView[];
  if (dlIsDataset && dlTableSrc) {
    dlRows = dlTableSrc.rows.map(r => {
      const dragShown = dlIsCon ? r.dragWd : r.drag;
      const costVal = Number.isFinite(Number(r.dragCost)) ? Number(r.dragCost) : r.dragWd * dayCostD;
      return {
        key: r.id, id: r.id, code: r.id, name: r.name, dur: r.dur,
        withD: (dlIsCon ? r.withWd : r.withDur) + dlUnit,
        withoutD: (dlIsCon ? r.withoutWd : r.withoutDur) + dlUnit,
        drag: (dragShown > 0 ? '+' : '') + dragShown + dlUnit,
        dragColor: dragColor(dragShown),
        dragCost: dragShown > 0 ? app.fmtMoney(costVal) : '—',
        float: r.float + 'd',
        dot: r.critical ? '#C2410C' : 'var(--line-2)',
        bg: 'transparent',
        btn: 'included in table',
      };
    });
  } else {
    dlRows = dlP.activities.filter(a => a.dur > 0).map(a => {
      const res = dls.results[a.id];
      const zeroActive = dls.zeroed === a.id;
      const crit = !!(dlG.base && dlG.base.critical.has(a.id));
      const dragShown = res ? res.drag : null;
      return {
        key: a.id, id: a.id, code: a.name, dur: a.dur,
        withD: res ? res.withD + dlUnit : '·',
        withoutD: res ? res.withoutD + dlUnit : 'run to calc',
        drag: res && dragShown != null ? (dragShown > 0 ? '+' : '') + dragShown + dlUnit : '—',
        dragColor: !res || dragShown == null ? 'var(--muted)' : dragColor(dragShown),
        dragCost: res && dragShown != null && dragShown > 0 ? app.fmtMoney(dragShown * dayCostD) : res && dragShown != null && dragShown < 0 ? 'accelerating hurts' : '—',
        float: (dlG.base ? dlG.base.TF[a.id] : 0) + 'd',
        dot: crit ? '#C2410C' : 'var(--line-2)',
        bg: zeroActive ? 'var(--card)' : 'transparent',
        zeroed: zeroActive,
        btn: zeroActive ? '↺ restore duration' : 'Set duration to 0 → solve CPM',
        onZero: () => app.dlZero(a.id),
      };
    });
  }
  const dlNotes: Record<string, string> = {
    fig1: 'A(3)→B(5)→C(2) finish-to-start; B→D(4) start-to-start. Project = 10 days. Zero each activity in turn: A and B carry 3 days of drag (D’s float caps B), C carries its full 2, D — off the critical path — carries none.',
    reverse: 'A(10) drives B(5) finish-to-finish; B drives C(10) start-to-start. Shorten B and its start moves LATER (its finish is pinned to A), dragging C with it: the project GROWS. Negative drag — a reverse critical path.',
    calendar: 'Project starts Friday. “Lay sand” (5-day week) covers Fri + Mon, straddling the weekend; the 24/7 set runs Tue–Wed; setting works Thu. Zero the 2-day lay and the set covers Fri–Sat, works land Monday: 3 working days saved from 2 days of duration.',
    dataset: `Removal-based drag on ${p.name}: each row re-solves the whole ${dls.mode === 'airl' ? 'AIRL leveling (same priority order)' : 'CPM network'} with that activity at zero duration. Drag cost = drag × ${app.fmtMoney(dayCostD)}/day time-related cost.`,
  };
  const crashable = app.memo('crashable', [p], () => p.activities.filter(a => a.crash));
  const crashA = crashable.find(a => a.id === st.crash.actId) || crashable[0] || null;
  let crashRows: CrashRowView[] = [];
  let crashNet = '—';
  let crashNetTone = '';
  interface CrashWhatIfResult {
    newMakespan: number;
    baseMakespan: number;
    savedWd: number;
    timeSaving: number;
    penaltySaving: number;
    crashCost: number;
    net: number;
  }
  let crashRes: CrashWhatIfResult | null = null;
  if (crashA && dlIsDataset) {
    crashRes = (E.crashWhatIf as (proj: DragLabProject, actId: string, cut: number, opts: { mode: string; order: unknown }) => CrashWhatIfResult | null)(p, crashA.id, st.crash.cut, { mode: 'airl', order: app.order });
    if (crashRes) {
      const wdOf = (t: number): number => (isCon ? (E.wdBefore(p.calendars[p.defaultCal], t) as number) : t);
      crashRows = [
        { label: tr('draglab.crash_new_levelled'), value: wdOf(crashRes.newMakespan) + unit, color: 'var(--text)' },
        { label: tr('draglab.crash_now_vs_cpm'), value: wdOf(crashRes.baseMakespan) + unit + ' · ' + wdOf(app.baseline.makespan) + unit, color: 'var(--muted)' },
        { label: 'time saved', value: crashRes.savedWd + unit, color: crashRes.savedWd > 0 ? 'var(--ok-ink)' : 'var(--muted)' },
        { label: 'time + LD saving', value: app.fmtMoney(crashRes.timeSaving + crashRes.penaltySaving), color: 'var(--ok-ink)' },
        { label: 'crash cost', value: '−' + app.fmtMoney(crashRes.crashCost), color: 'var(--bad-ink)' },
      ].map((r, i) => ({ ...r, key: 'cr' + i }));
      crashNet = (crashRes.net >= 0 ? '+' : '') + app.fmtMoney(crashRes.net);
      crashNetTone = crashRes.net >= 0 ? 'ok' : 'bad';
    }
  }
  return { dls, dlP, dlIsCon, dlSamples, dlModeChips, dlIsDataset, dlUnit, dlG, dlTableSrc, dayCostD, dlRows, dlNotes, crashable, crashA, crashRows, crashNet, crashNetTone, crashRes };
}
