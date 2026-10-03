// What the activity centre and its bell read from the App: running jobs, notifications. Main-bundle module (the bell badge needs them always).
import { overloadDays } from './adapter.js';
import { problemsOf } from './problemsFeed.js';
import * as AC from '../logic/activity.js';
import { jobs } from './jobStore.js';
import * as PB from '../logic/problems.js';

export function runningOf(app) {
  const st = app.state, mc = st.an && st.an.risk && st.an.risk.running ? st.an.risk.running : null;
  const dj = app._spDragJob ? app._spDragJob.get() : null;
  let workers = 0;
  try { workers = mc ? (navigator.hardwareConcurrency ? Math.min(8, navigator.hardwareConcurrency) : 4) : 0; } catch { workers = 0; }
  const opt = { running: st.anim && st.anim.phase === 'searching', paused: !(st.anim && st.anim.playing), iter: app._opt && app._opt.iter };
  return AC.runningJobs({ mc, drag: dj, opt, workers, jobs: jobs.list() });
}

export function notesOf(app, dismissed) {
  const problems = PB.counts(problemsOf(app)), msgs = (app.state.agent && app.state.agent.msgs) || [];
  const last = [...msgs].reverse().find(m => m.role === 'agent' && m.proposal);
  const upd = (app.state.updates || []).find(u => u.kind === 'import' && Date.now() - +new Date(u.when) < 120000);
  return AC.notifications({
    problems, over: overloadDays(app), proposal: last ? { status: last.proposal.status, summary: last.proposal.summary, t: last.t } : null, dismissed,
    imports: upd ? [{ id: String(upd.t), title: upd.title, detail: upd.detail }] : [], stale: !!(app.agentSpiderStale && app.agentSpiderStale()),
  });
}
