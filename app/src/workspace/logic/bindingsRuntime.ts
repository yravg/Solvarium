// Script bindings at run time (board S-03): the app calls `fireEvent(api, ev)` when a trigger happens, and the bindings that match run their library script in
// proposal mode on a copy. Where the app calls it (all through `app.wsBind(ev)` in state/wsWindows.js, which loads this file only when the project has an enabled
// binding for that trigger):
//   calc_before / calc_after   workspace/windows/F10Window.tsx calcCommand / endRun (CPM and Level)
//   baseline_before / _after   state/scenarios.js setChangeBaselineNow
//   win_open / win_close       state/wsWindows.js wsOpen / wsClose
//   menu                       a bound item in the menu bar (menuBar.js ctx.bound -> barActions.js 'binding')
//   key                        workspace/WindowHost.jsx keydown (app.wsBindKey)
// ASSUMED: a "before" trigger fires when the action starts and does not hold it back (the calculation / the baseline save go on at once); a binding never fires on the
// Bindings window itself (F71) so a proposal that opens it cannot raise the next event.
import { addStrings } from '../../i18n/index.ts';
import { confirmDialog } from '../../util/appDialog.ts';
import sbind from '../../i18n/ws/sbind.json' with { type: 'json' };
import { bindingsOf, rank, createGuard, fire } from './bindingsCore.ts';
import { runProposal } from './scriptBindings.ts';
import { visibleScripts } from './scriptLib.js';
import { demoFs } from './cmdDemo.js';
import { bestEffort } from '../../util/safe.ts';
addStrings(sbind);

export interface PendingBindingProposal {
  id: string;
  name: string;
  script: string;
  trigger: string;
  rows: any[];
  after: any;
  audit: any[];
  base: any;
  at: number;
}

const guard = createGuard();
const pending: PendingBindingProposal[] = [], subs = new Set<() => void>();
/** proposals waiting for Accept (one per binding), newest last; the Bindings tab lists them */
export const pendingList = (): PendingBindingProposal[] => pending.slice();
export const subscribe = (f: () => void): (() => void) => { subs.add(f); return () => { subs.delete(f); }; };
const notify = (): void => { subs.forEach(f => { try { f(); } catch (e) { bestEffort('a bad listener never breaks the others')(e); } }); };
export const dropPending = (id: string): void => { const i = pending.findIndex(p => p.id === id); if (i >= 0) { pending.splice(i, 1); notify(); } };

/** the scripts a binding can pick: project scripts, then the signed-in user's */
export const libraryOf = (api: any): any[] => visibleScripts((api.ext('F71') || {}).scripts, api.prefs('F71').get('scripts', []));
const nameOf = (b: any, lib: any[]): string => b.name || (lib.find(s => s.id === b.script) || {}).name || b.script;
const recordRun = (api: any, id: string, info: Record<string, unknown>): void => { const p = api.prefs('F71'); p.set('bindRuns', { ...p.get('bindRuns', {}), [id]: { at: new Date().toISOString().slice(0, 16).replace('T', ' '), ...info } }); };
const envOf = (api: any): Record<string, any> => ({ E: api.engine(), project: api.project(), startDate: api.app.state.startDate, fs: demoFs(), user: (() => { try { return api.app.wsShellInfo().user; } catch { return 'me'; } })(), role: api.role() });

/** run a binding's script as a proposal; nothing is changed. -> { script, ...runProposal } or { missing: true } */
export function dryRun(api: any, b: any, ev: Record<string, any> = {}): any {
  const s = libraryOf(api).find(x => x.id === b.script);
  const ctx = { trigger: b.trigger, window: String(b.where || '').replace(/^window:/, ''), ...ev }; // the trigger's sample context, shown by the Test run
  return s ? { script: s, ctx, ...runProposal(b, s, envOf(api), ctx) } : { missing: true, ctx };
}

/** put a proposal's result on the open project (the F71 Accept path: one undo step, the script's audit rows join the trail) */
export function applyProposal(api: any, p: any): boolean {
  const P = api.project();
  if (P !== p.base) { api.toast(api.t('ws.s3.rt_stale')); return false; }
  const same = p.after.activities.length === P.activities.length && p.after.activities.every((a: any) => P.activities.some((b: any) => b.id === a.id));
  if (!same) { api.toast(api.t('ws.s3.rt_refused')); return false; }
  const prev = (P.ext && P.ext.F35 && P.ext.F35.audit) || [];
  const r = api.commit({ ...p.after, ext: { ...(P.ext || {}), F35: { ...((P.ext && P.ext.F35) || {}), audit: [...prev, ...p.audit].slice(-200) } } }, api.t('ws.s3.accept') + ': ' + p.name);
  if (r && r.ok === false) return false;
  api.toast(api.t('ws.s3.rt_applied', { n: p.name, k: p.rows.length }));
  return true;
}

function runOne(api: any, b: any, ev: Record<string, any>): Record<string, any> {
  const t = api.t, lib = libraryOf(api), name = nameOf(b, lib), r = dryRun(api, b, ev);
  if (r.missing) { api.toast(t('ws.s3.rt_missing', { n: name })); recordRun(api, b.id, { exit: 2, message: t('ws.s3.rt_missing', { n: name }) }); return { exit: 2 }; }
  recordRun(api, b.id, { exit: r.exit, message: r.message });
  if (r.exit === 2) { api.toast(t('ws.s3.rt_failed', { n: name, x: r.exit, m: r.message })); return { exit: r.exit }; }
  if (!r.changed) { api.toast(t('ws.s3.rt_nochange', { n: name })); return { exit: r.exit, changed: 0 }; }
  const p: PendingBindingProposal = { id: b.id, name, script: r.script.name, trigger: b.trigger, rows: r.rows, after: r.after, audit: r.audit, base: api.project(), at: Date.now() };
  if (b.mode === 'ask') {
    confirmDialog({ title: t('ws.dlg.binding_title'), message: t('ws.s3.rt_ask', { n: name, s: p.script, k: r.rows.length }), confirmLabel: t('ws.dlg.binding_confirm'), tone: 'primary', testid: 'binding-ask' })
      .then((yes) => { if (yes) applyProposal(api, p); else api.toast(t('ws.s3.rt_declined', { n: name })); });
    return { exit: r.exit, changed: r.rows.length, asked: true };
  }
  // proposal (and silent, which validate() allows only for read-only scripts and so never gets here with changes): wait for Accept in the Bindings tab
  const i = pending.findIndex(x => x.id === b.id); if (i >= 0) pending.splice(i, 1);
  pending.push(p); notify();
  api.toast(t('ws.s3.rt_proposal', { n: name, k: r.rows.length }));
  return { exit: r.exit, changed: r.rows.length, proposed: true };
}

/** an event happened: run every enabled binding that matches. A viewer never runs one. Returns the dispatcher's list of results. */
export function fireEvent(api: any, ev: Record<string, any>): any[] {
  if (ev.window === 'F71' || rank(api.role()) < rank('planner')) return [];
  const bindings = bindingsOf(api.project());
  if (!bindings.length) return [];
  const out = fire({ trigger: ev.trigger || '', project: api.project().name, ...ev }, { bindings, guard, run: (b: any) => runOne(api, b, ev) });
  if (out.some((o: any) => o.proposed)) api.open('F71', { tab: 'bindings' });
  return out;
}
