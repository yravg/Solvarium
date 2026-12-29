import { createRun } from '../../../workspace/logic/simpleRun.ts'; // Simple mode stage 2 (owner 13-Dec-2026): Run on the open project. It recalculates (CPM, levelling, DCMA checks) on copies and shows what would change; the project changes only on Apply (app.simpleLevelApply: undo snapshot, then the chat's own level commit), and Undo puts it back. Steps are real work: the pinned summary shows each one as it runs.
import { runChanges } from '../../../workspace/logic/simpleData.js';
import { runHealth } from '../../../agent/dcma.js';
import { finishDayOf } from '../../../util/finishDay.js';

export type RealRunTranslate = (key: string, vars?: Record<string, unknown>) => string;
export type RealRunChangeRow = [string, string, string | null];

export interface RealRunState {
  no?: number;
  run?: string;
  task?: string;
  phase?: 'run' | 'proposed' | 'done' | 'applied' | 'undone' | 'closed';
  changes?: RealRunChangeRow[] | null;
  note?: string;
  status?: string;
  i?: number;
  steps?: unknown[];
}

export interface RealRunCompareInput {
  unit?: string;
  before: number | string;
  after: number | string;
  overNow: number;
  overLev: number;
  moved: number;
}

interface ScheduleResultLike {
  ok?: boolean;
  error?: string;
  makespan: number;
  overloads?: unknown[];
}

interface RealRunApp {
  project: {
    name?: string;
    resources?: Array<{ id: string }>;
    activities: Array<{ req?: Record<string, number> }>;
  };
  baseline?: ScheduleResultLike | null;
  leveled?: ScheduleResultLike | null;
  order?: unknown;
  _simpleRunNo?: number;
  schedule: () => {
    cpm: (p: RealRunApp['project']) => ScheduleResultLike | null;
    levelAsync: (order: unknown, p: RealRunApp['project']) => Promise<ScheduleResultLike | null>;
  };
  agentPush?: (msg: { role: string; text: string; chips: unknown[]; refs: unknown[]; mode: string }) => void;
  fmtDate: (day: number) => string;
  unit: () => string;
  span: (res: ScheduleResultLike | null | undefined) => number | string;
  activeScheme?: () => unknown;
  healthOpts?: () => unknown;
  simpleLevelPropose: (res: ScheduleResultLike, now: ScheduleResultLike | null | undefined, spanNow: number | string) => void;
  simpleLevelStale: () => boolean;
  gtIsViewer?: () => boolean;
  simpleLevelApply: () => boolean;
  simpleLevelReject: () => void;
  simpleUndo: () => void;
  simpleSet: (simple: boolean) => void;
  wsOpen?: (screen: string) => void;
}

interface RunJobHandle {
  state: () => { status: string; i: number; steps: unknown[] };
  start: () => Promise<{ status: string; i: number; steps: unknown[]; out: Record<string, { changes?: RunChangesResult; res?: ScheduleResultLike; now?: ScheduleResultLike | null; sum?: string }> }>;
  pause: () => void;
  resume: () => void;
  stop: () => void;
}

interface RunChangesResult {
  any: boolean;
  finishBefore: string;
  finishAfter: string;
  spanBefore: number | string;
  spanAfter: number | string;
  overBefore: number;
  overAfter: number;
  moved: number;
}

export interface RealRunApi {
  run: () => Promise<void> | undefined;
  runPause: () => void;
  runResume: () => void;
  runStop: () => void;
  apply: () => void;
  discard: () => void;
  undo: () => void;
  side: () => void;
  runClose: () => void;
  fromChat: (compare: RealRunCompareInput) => void;
  state: () => RealRunState | null;
}

const pad = (n: number): string => 'R-' + String(n).padStart(4, '0');

export function realRun(app: RealRunApp, tr: RealRunTranslate, onState: (state: RealRunState) => void): RealRunApi {
  let job: RunJobHandle | null = null, rs: RealRunState | null = null;
  const set = (patch: Partial<RealRunState>) => { rs = { ...(rs || {}), ...patch }; onState(rs); };
  const say = (text: string) => { if (app.agentPush) app.agentPush({ role: 'agent', text, chips: [], refs: [], mode: 'rules' }); };
  const fin = (mk: number) => app.fmtDate(finishDayOf(mk));
  const unit = () => app.unit();
  const spanTxt = (r: ScheduleResultLike) => app.span(r) + ' ' + unit();
  const rows = (c: RunChangesResult): RealRunChangeRow[] => [
    ['Finish', c.finishBefore, c.finishAfter],
    ['Duration', c.spanBefore + ' ' + unit(), c.spanAfter + ' ' + unit()],
    ['Overloads', String(c.overBefore), String(c.overAfter)],
    ['Activities that move', String(c.moved), null],
  ];

  function steps() {
    const p = app.project, S = app.schedule();
    const now = app.leveled && app.leveled.ok ? app.leveled : app.baseline;
    const known = new Set((p.resources || []).map(r => r.id));
    const demand = p.activities.some(a => Object.entries(a.req || {}).some(([r, u]) => u > 0 && known.has(r)));
    const list: Array<{ id: string; node: string; label: string; run: (out: Record<string, { cpm?: ScheduleResultLike; res?: ScheduleResultLike }>) => unknown }> = [{ id: 'cpm', node: 'CPM', label: tr('ws.simple.e_st_cpm'), run: () => {
      const c = S.cpm(p);
      if (!c || !c.ok) return { ok: false, error: (c && c.error) || 'CPM' };
      const same = app.baseline && app.baseline.ok && c.makespan === app.baseline.makespan;
      return { ok: true, cpm: c, sum: same ? tr('ws.simple.e_cpm_same', { date: fin(c.makespan), span: spanTxt(c) }) : tr('ws.simple.e_cpm_diff', { date: fin(c.makespan), span: spanTxt(c), was: app.baseline && app.baseline.ok ? fin(app.baseline.makespan) : '—' }) };
    } }];
    if (demand) list.push({ id: 'lev', node: 'LEV', label: tr('ws.simple.e_st_lev'), run: async () => {
      const r = await S.levelAsync(app.order, p);
      if (!r || !r.ok) return { ok: false, error: tr('ws.simple.e_lev_fail', { why: (r && r.error) || '—' }) };
      return { ok: true, res: r, sum: tr('ws.simple.e_lev_sum', { span: spanTxt(r), date: fin(r.makespan), n: (r.overloads || []).length }) };
    } });
    list.push({ id: 'chk', node: 'DCMA', label: tr('ws.simple.e_st_chk'), run: (out) => {
      const c = (out.cpm && out.cpm.cpm) || app.baseline;
      const h = (runHealth(p, c, app.activeScheme ? app.activeScheme() : undefined, (app.healthOpts ? app.healthOpts() : undefined) as Record<string, unknown> | undefined) || []) as Array<{ no?: number | null; status: string }>;
      const scored = h.filter(f => f.no != null && ['pass', 'warn', 'fail'].includes(f.status));
      return { ok: true, sum: tr('ws.simple.e_chk_sum', { n: scored.filter(f => f.status === 'fail').length, of: scored.length }) };
    } });
    list.push({ id: 'cmp', node: '', label: tr('ws.simple.e_st_cmp'), run: (out) => {
      const res = out.lev && out.lev.res;
      const c = (res ? runChanges({ now, after: res, project: p, fmtFinish: fin, unit: unit() }) : null) as RunChangesResult | null;
      if (!c || !c.any || app.project !== p) return { ok: true, sum: tr('ws.simple.e_cmp_none'), changes: null };
      return { ok: true, changes: c, res, now, sum: tr('ws.simple.e_cmp_some', { a: c.finishBefore, b: c.finishAfter, moved: c.moved, o0: c.overBefore, o1: c.overAfter }) };
    } });
    return list;
  }

  const api: RealRunApi = {
    run() {
      if (job && ['running', 'paused'].includes(job.state().status)) return;
      const no = app._simpleRunNo = (app._simpleRunNo || 0) + 1; // run numbers go on across Simple and Full in this session
      const run = pad(no), name = (app.project && app.project.name) || '';
      job = createRun(steps(), { onChange: ((st: { status: string; i: number; steps: unknown[] }) => set({ status: st.status, i: st.i, steps: st.steps })) as () => void }) as RunJobHandle;
      const s0 = job.state();
      set({ no, run, task: tr('ws.simple.e_run_task', { run, name }), phase: 'run', changes: null, note: '', status: s0.status, i: 0, steps: s0.steps });
      return job.start().then((st) => {
        if (st.status === 'stopped') { say(tr('ws.simple.e_msg_stop', { run, n: Math.min(st.i + 1, st.steps.length) })); set({ phase: 'run' }); return; }
        const cmp = st.out.cmp || {};
        if (cmp.changes && cmp.res) {
          app.simpleLevelPropose(cmp.res, cmp.now, app.span(cmp.now));
          set({ phase: 'proposed', changes: rows(cmp.changes), note: '' });
        } else {
          set({ phase: 'done', changes: null, note: '' }); // the steps already say what failed and that nothing is to apply
        }
        say(tr('ws.simple.e_msg_done', { run, res: (cmp.sum || '') + '.' }));
      });
    },
    runPause() { if (job) job.pause(); },
    runResume() { if (job) job.resume(); },
    runStop() { if (job) job.stop(); },
    apply() {
      const why = app.simpleLevelStale() ? tr('ws.simple.e_stale') : app.gtIsViewer && app.gtIsViewer() ? tr('ws.simple.e_viewer') : '';
      if (why || !app.simpleLevelApply()) { const note = tr('ws.simple.e_msg_apply_no', { why: why || tr('ws.simple.e_stale') }); say(note); set({ phase: 'done', changes: null, note }); return; }
      set({ phase: 'applied', note: tr('ws.simple.applied') });
    },
    discard() { app.simpleLevelReject(); set({ phase: 'done', changes: null, note: tr('ws.simple.rejected') }); },
    undo() { app.simpleUndo(); const note = tr('ws.simple.e_msg_undo'); say(note); set({ phase: 'undone', note }); },
    side() { app.simpleSet(false); if (app.wsOpen) app.wsOpen('F208'); },
    runClose() { if (job && ['running', 'paused'].includes(job.state().status)) return; set({ phase: 'closed' }); },
    fromChat(compare) { // a levelling proposed from the chat (Skedy's level answer) waits in the same place as a Run's
      if (rs && (rs.phase === 'proposed' || rs.status === 'running' || rs.status === 'paused')) return;
      const u = ' ' + (compare.unit || unit());
      set({ status: 'done', i: 0, steps: [], run: tr('ws.simple.k_compare'), task: tr('ws.pl.n_lev'), phase: 'proposed', note: '',
        changes: [['Duration', compare.before + u, compare.after + u], ['Overloads', String(compare.overNow), String(compare.overLev)], ['Activities that move', String(compare.moved), null]] });
    },
    state: () => rs,
  };
  return api;
}
