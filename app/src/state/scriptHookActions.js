// Wave D: the "Execute after transferring performance data / after cost calculation / after scheduling" hooks of the project scripts (ext.F71.scripts), and the
// repeat-scripts list of this session (Script history window). Pure parts: workspace/logic/scriptHooks.js. A hook run applies its result as one Undo step
// when the script did not stop on an error and changed the schedule; a failed hook leaves the project as it was and says so on the toast.
import { runHooks, addHistory } from '../workspace/logic/scriptHooks.js';

// the command system (cmdSession and the registry behind it) loads the first time a hook has a script to run (bundle plan step 3)
let cmd = null;
const loadCmd = () => import('../workspace/logic/cmdSession.js').then(m => (cmd = m));

const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

export const scriptHookActions = {
  scriptHistory() { return this._scriptHist || []; },
  /** one run of a script for the history window: { name, text, exit, trigger? } */
  noteScriptRun(e) { this._scriptHist = addHistory(this._scriptHist, { ...e, at: stamp() }); },
  /** trigger: 'perf' | 'cost' | 'sched'. Returns the rows of runHooks (empty when nothing is flagged). */
  runScriptHooks(trigger) {
    if (trigger !== 'sched' && this.runAutoFormulas) this.runAutoFormulas(trigger, this.baseline); // F108 formulas flagged for this trigger ('sched' ones already ran in wsCommit)
    return this.runProjectScripts(trigger);
  },
  /** the project-script part of runScriptHooks; the first run with a script waits for the command system, then runs (rows: []) */
  runProjectScripts(trigger) {
    const P = this.project, list = (P && P.ext && P.ext.F71 && P.ext.F71.scripts) || [];
    if (!list.length || !this.E) return [];
    if (!cmd) { loadCmd().then(() => this.runProjectScripts(trigger), (e) => this.toastUndo && this.toastUndo('Scripts could not load: ' + e.message, 8000)); return []; }
    const { createSession, memFs } = cmd;
    this._hookGuard = this._hookGuard || { busy: false };
    const rows = runHooks(list, trigger, (s) => {
      const before = this.project, sess = createSession({ E: this.E, project: before, startDate: this.state.startDate, fs: memFs(), user: 'hook', role: 'admin' });
      const r = sess.run(s.text, { file: s.name });
      this.noteScriptRun({ name: s.name, text: s.text, exit: r.exit, trigger });
      if (r.exit < 2) { const after = sess.project(); if (after && after !== before && JSON.stringify(after.activities) !== JSON.stringify(before.activities)) this.wsCommit(after, 'Script: ' + s.name); }
      return r;
    }, { guard: this._hookGuard });
    const bad = rows.find(r => r.exit === 2);
    if (bad && this.toastUndo) this.toastUndo('Script "' + bad.name + '" stopped on an error (after ' + ({ perf: 'transferring performance data', cost: 'cost calculation', sched: 'scheduling' })[trigger] + ')', 8000);
    return rows;
  },
};
