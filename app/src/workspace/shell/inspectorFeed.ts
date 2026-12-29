import { spiderAnalysis } from '../../analysis/parity/api.ts';
import { daygridAnalysis } from '../logic/reserveView.js';
import { fmtFloatValue, spiderSortValue } from '../../analysis/gantt/spiderCols.ts';
import { actFinishDay, actStartDay } from '../../util/finishDay.js';

export interface InspectorActivityLike {
  id: string;
  [key: string]: unknown;
}

export interface ActivityFacts {
  a: InspectorActivityLike;
  start: string;
  finish: string;
  ls?: string | null;
  lf?: string | null;
  tf: string;
  critical: boolean;
  source: 'grid' | 'spider' | 'spider-rsc' | 'p6';
  rc?: unknown;
  p6?: unknown;
}

interface SpiderInspectorView {
  rsc?: unknown;
  row: (id: string) => { LS?: unknown; LF?: unknown } | null;
  start: (id: string) => string | null | undefined;
  finish: (id: string) => string | null | undefined;
  tf: (id: string) => string;
  critical: (id: string) => boolean;
  rc: (id: string) => unknown;
  fmt: { date: (v: unknown) => string };
}

interface MinuteViewRow {
  ES?: unknown;
  EF?: unknown;
  LS?: unknown;
  LF?: unknown;
  TF?: unknown;
  critical?: unknown;
}

interface MinuteViewLike {
  passed?: boolean;
  a: { byCode: Map<string, MinuteViewRow> };
  date: (v: unknown) => string;
  work: (tf: unknown, row: MinuteViewRow) => string;
}

export interface InspectorFeedAppLike {
  project?: {
    spiderSource?: unknown;
    activities: InspectorActivityLike[];
  } | null;
  state: {
    ready?: boolean;
    startDate?: string;
  };
  baseline: {
    LS?: Record<string, number>;
    LF?: Record<string, number>;
    TF: Record<string, number>;
  };
  spiderOn?: () => boolean;
  displayData: () => {
    kind?: string;
    crashed?: boolean;
    S: Record<string, number>;
    F: Record<string, number>;
  } | null;
  agentSpider: () => { view: SpiderInspectorView } | null;
  critSet: (dd: unknown) => Set<string>;
  fmtDate: (day: number) => string;
  minuteView: () => MinuteViewLike | null;
  p6DatesRow?: (id: string) => unknown;
}

export function freeFloatOf(app: InspectorFeedAppLike, id: string): string {
  try {
    const p = app.project;
    if (!p) return '\u2014';
    const sa = p.spiderSource && app.spiderOn && app.spiderOn() ? spiderAnalysis(p) : null;
    let row = sa && sa.ok ? sa.byCode.get(id) : null;
    if (!row) {
      const d = daygridAnalysis(p, app.state.startDate);
      row = d.ok ? d.a.byCode.get(id) : null;
    }
    return row ? fmtFloatValue(spiderSortValue('ff', row, { unit: 'd' }), 'd') : '\u2014';
  } catch {
    return '\u2014';
  }
}

export function activityFacts(app: InspectorFeedAppLike, id: string): ActivityFacts | null {
  const p = app.project;
  const a = p && p.activities.find((x) => x.id === id);
  if (!a || !app.state.ready) return null;
  const dd = app.displayData();
  let f: Omit<ActivityFacts, 'a'> = { start: '—', finish: '—', tf: '—', critical: false, source: 'grid' };
  if (!dd) return { a, ...f };
  const sv = app.agentSpider();
  if (sv && sv.view.row(id)) {
    const v = sv.view;
    const r = v.row(id);
    return {
      a,
      start: v.start(id) || '—',
      finish: v.finish(id) || '—',
      ls: r ? v.fmt.date(r.LS) : null,
      lf: r ? v.fmt.date(r.LF) : null,
      tf: v.tf(id),
      critical: v.critical(id),
      source: v.rsc ? 'spider-rsc' : 'spider',
      rc: v.rsc ? v.rc(id) : null,
    };
  }
  const S = dd.S[id], F = dd.F[id];
  f.critical = app.critSet(dd).has(id);
  if (S !== undefined) {
    f.start = app.fmtDate(actStartDay(a, S));
    f.finish = app.fmtDate(actFinishDay(a, F));
  }
  const b = app.baseline;
  if (b && b.LS && b.LF && b.LS[id] !== undefined) {
    f.ls = app.fmtDate(actStartDay(a, b.LS[id]));
    f.lf = app.fmtDate(actFinishDay(a, b.LF[id]));
  }
  const tf = app.baseline.TF[id];
  f.tf = tf === undefined ? '—' : tf + 'd';
  try {
    const mv = dd.kind === 'cpm' && !dd.crashed && !(app.spiderOn && app.spiderOn()) ? app.minuteView() : null;
    const mr = mv && mv.passed ? mv.a.byCode.get(id) : null;
    if (mr && mv) {
      f = {
        ...f,
        start: mv.date(mr.ES),
        finish: mv.date(mr.EF),
        ls: mr.LS != null ? mv.date(mr.LS) : null,
        lf: mr.LF != null ? mv.date(mr.LF) : null,
        tf: mv.work(mr.TF, mr),
        critical: !!mr.critical,
        source: 'p6',
      };
    }
  } catch { /* the day-grid values stand */ }
  const p6 = app.p6DatesRow ? app.p6DatesRow(id) : null;
  return { a, ...f, ...(p6 ? { p6 } : {}) };
}
