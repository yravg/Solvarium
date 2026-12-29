// What the activity centre and its bell read from the App: running jobs, notifications.
import { overloadDays } from './adapter.js';
import { problemsOf } from './problemsFeed.ts';
import * as AC from '../logic/activity.js';
import { jobs } from './jobStore.ts';
import * as PB from '../logic/problems.js';

export interface RunningJobLike {
  id: string;
  kind: string;
  done: number;
  total?: number;
  detail?: string;
  pct?: number | null;
  cancel?: boolean;
  pause?: boolean;
  stopping?: boolean;
  keepsPartial?: boolean;
}

export interface ActivityNotificationLike {
  id: string;
  key: string;
  sev: string;
  n?: number;
  over?: number;
  summary?: string;
  title?: string;
  detail?: string;
  msgT?: number | null;
  link: { kind: string };
}

export function runningOf(app: any): RunningJobLike[] {
  const st = app.state, mc = st.an && st.an.risk && st.an.risk.running ? st.an.risk.running : null;
  const dj = app._spDragJob ? app._spDragJob.get() : null;
  let workers = 0;
  try { workers = mc ? (navigator.hardwareConcurrency ? Math.min(8, navigator.hardwareConcurrency) : 4) : 0; } catch { workers = 0; }
  const opt = { running: st.anim && st.anim.phase === 'searching', paused: !(st.anim && st.anim.playing), iter: app._opt && app._opt.iter, session: app._opt && app._opt.session };
  return (AC.runningJobs as any)({ mc, drag: dj, opt, workers, jobs: jobs.list() });
}

export function cancelJob(app: any, v: unknown, j: { id: string }): void {
  if (j.id === 'mc') import('../../views/analysis/risk/common.tsx').then((m) => m.cancelRun(app.analysisCtx(v)));
  else if (j.id === 'drag') app.spiderRscDragCancel();
  else if (j.id === 'opt') app.runOptimize();
  else jobs.cancel(j.id);
}

export function notesOf(app: any, dismissed: Set<string>): ActivityNotificationLike[] {
  const problems = PB.counts(problemsOf(app)), msgs = (app.state.agent && app.state.agent.msgs) || [];
  const last = [...msgs].reverse().find((m: any) => m.role === 'agent' && m.proposal);
  const upd = (app.state.updates || []).find((u: any) => u.kind === 'import' && Date.now() - +new Date(u.when) < 120000);
  return (AC.notifications as any)({
    problems,
    over: overloadDays(app),
    proposal: last ? { status: last.proposal.status, summary: last.proposal.summary, t: last.t } : null,
    dismissed,
    imports: upd ? [{ id: String(upd.t), title: upd.title, detail: upd.detail }] : [],
    stale: !!(app.agentSpiderStale && app.agentSpiderStale()),
  });
}
