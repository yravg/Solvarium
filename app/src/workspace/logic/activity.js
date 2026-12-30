// Activity centre model (U11): what is running, what finished, what needs attention, and the save state. Pure: the adapter
// (shell/ActivityCentre.jsx) reads the App (Monte Carlo state, the Spider RSC drag job, the optimize search, the updates feed,
// the problems, the agent thread) and passes plain values in; these functions only shape them.
export const DONE_MAX = 12, TOASTS_MAX = 30, AUTOSAVE_S = 30, PROGRESS_DELAY_MS = 300;
export const UNDOABLE = ['level', 'accepted', 'data'];

const pct = (done, total) => (total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0);

// mc = state.an.risk.running { done, total, mode, stopping } | null; drag = Spider RSC drag snap { done, total, pct, mode } | null;
// opt = { running, paused, iter } | null (AIRL search). workers = Monte Carlo worker count (info only).
export function runningJobs({ mc, drag, opt, workers, jobs = [] }) {
  const out = [];
  if (mc) out.push({ id: 'mc', kind: 'montecarlo', done: mc.done | 0, total: mc.total | 0, pct: pct(mc.done, mc.total), detail: workers ? 'workers ' + workers : '', stopping: !!mc.stopping, cancel: true, keepsPartial: true });
  if (drag) out.push({ id: 'drag', kind: 'rscdrag', done: drag.done | 0, total: drag.total | 0, pct: drag.pct != null ? drag.pct : pct(drag.done, drag.total), detail: drag.mode || '', cancel: true, keepsPartial: false });
  if (opt && opt.running) out.push({ id: 'opt', kind: 'optimize', done: opt.iter | 0, total: 0, pct: null, detail: opt.paused ? 'paused' : '', cancel: false, pause: true, session: opt.session || null });
  for (const j of jobs) out.push({ id: j.id, kind: j.kind, done: 0, total: 0, pct: j.pct == null ? null : j.pct, detail: j.label || '', stopping: !!j.stopping, cancel: !!j.cancel, keepsPartial: false, session: j.session || null }); // session: the Skedy session that started it (SES-007)
  return out;
}

// The jobs whose progress toast is due: running for at least 300 ms (a quick job never flashes a toast).
export const progressToasts = (jobs, now, delay = PROGRESS_DELAY_MS) => (jobs || []).filter(j => now - j.at >= delay);

// An error toast offers Details (the technical message) and Retry (when the raiser gave an action); an ordinary toast offers neither.
export function errorToastModel(text, extra) {
  const error = isErrorToast(text), x = extra || {};
  return { error, details: error && x.details ? String(x.details) : '', canRetry: error && typeof x.retry === 'function' };
}

// Earlier toasts beneath the current one: how many show and how many fold into "+N more in the Activity centre".
export const stackFold = (total, max = 2) => ({ shown: Math.min(total, max), more: Math.max(0, total - max) });

// updates: the app's feed, newest first [{ t, kind, title, detail, when }]. Items cleared (older than clearedAt) are dropped.
// Undo is offered on the newest item only, when it is an undoable kind and the app holds an undo step. report: a Level-like run.
export function doneItems(updates, { clearedAt = 0, canUndo = false, max = DONE_MAX } = {}) {
  const list = (updates || []).filter(u => +new Date(u.when) > clearedAt).slice(0, max);
  return list.map((u, i) => ({
    id: String(u.t), kind: u.kind, title: u.title, detail: u.detail || '', at: +new Date(u.when),
    undo: i === 0 && canUndo && UNDOABLE.includes(u.kind), report: u.kind === 'level' || u.kind === 'optimize',
  }));
}

// problems = { error, warn }, over = overloaded res-days, proposal = last agent proposal { status, summary } | null,
// imports = [{ id, title, detail }], dismissed = Set of notification ids the user cleared.
export function notifications({ problems = { error: 0, warn: 0 }, over = 0, proposal = null, imports = [], dismissed = new Set(), stale = false }) {
  const out = [];
  if (problems.error > 0) out.push({ id: 'errors:' + problems.error, sev: 'error', key: 'errors', n: problems.error, link: { kind: 'problems' } });
  if (problems.warn > 0) out.push({ id: 'warn:' + problems.warn + ':' + over, sev: 'warn', key: 'warnings', n: problems.warn, over, link: { kind: 'problems' } });
  if (proposal && proposal.status === 'pending') out.push({ id: 'proposal:' + proposal.summary, sev: 'info', key: 'proposal', summary: proposal.summary, msgT: proposal.t, link: { kind: 'agent' } });
  if (stale) out.push({ id: 'spider-stale', sev: 'warn', key: 'stale', link: { kind: 'gantt' } });
  for (const i of imports) out.push({ id: 'import:' + i.id, sev: 'info', key: 'import', title: i.title, detail: i.detail, link: { kind: 'projects' } });
  return out.filter(n => !dismissed.has(n.id));
}

export const isErrorToast = (text) => /\b(fail(ed|ure)?|error|cannot|can't|could not|couldn't|invalid|refused|not a readable|aborted)\b/i.test(String(text || ''));

// A toast history (newest first, capped) so a muted or expired toast is still in the centre.
export function pushToast(list, text, now = Date.now(), max = TOASTS_MAX) {
  const t = String(text || '').trim();
  if (!t) return list || [];
  if (list && list[0] && list[0].text === t && now - list[0].at < 1000) return list; // the same toast set twice in a render burst
  const history = list || [];
  const prefix = 'toast:' + now + ':';
  let suffix = history.length;
  for (const item of history) {
    if (item.id?.startsWith(prefix)) suffix = Math.max(suffix, Number(item.id.slice(prefix.length)) + 1);
  }
  return [{ id: prefix + suffix, text: t, at: now, error: isErrorToast(t) }, ...history].slice(0, max);
}

// Save state strip: unsaved edit count (the undo history's counter), the autosave the history keeps every 30 s (state/history.js `_auto`), the last
// backup a Save version left (logic/versions.js listBackups), last saved / last export from the feed, and whether Save now can act.
export function saveState({ unsaved = 0, updates = [], canSave = false, autosave = null, lastBackup = null }) {
  const at = (kind) => { const u = (updates || []).find(x => x.kind === kind); return u ? +new Date(u.when) : null; };
  return { unsaved, lastSaved: at('version'), lastExport: at('export'), lastAuto: autosave && autosave.ok ? autosave.at : null, lastBackup, canSave, state: unsaved > 0 ? 'dirty' : 'clean' };
}

// Status bar badge: running jobs + notifications that are not dismissed + a persistent error toast.
export const badgeCount = ({ running = 0, notes = 0, errorToast = false }) => running + notes + (errorToast ? 1 : 0);
