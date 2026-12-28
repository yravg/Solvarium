// Wave D: the "Execute after transferring performance data / after cost calculation / after scheduling" hooks of the project scripts (ext.F71.scripts), and the
// repeat-scripts list of this session (Script history window). Pure parts: workspace/logic/scriptHooks.js. A hook run applies its result as one Undo step
// when the script did not stop on an error and changed the schedule; a failed hook leaves the project as it was and says so on the toast.
import { runHooks, addHistory } from '../workspace/logic/scriptHooks.js';

export type ScriptHookTrigger = 'perf' | 'cost' | 'sched';

export interface ScriptRunEntry {
  name: string;
  text: string;
  exit: number;
  trigger?: ScriptHookTrigger;
  at?: string;
}

export interface ScriptHookHost {
  project?: { ext?: { F71?: { scripts?: Array<{ name: string; text: string; [key: string]: unknown }> } }; activities?: unknown[]; [key: string]: any } | null;
  baseline?: unknown;
  E?: unknown;
  state: { startDate?: unknown };
  _scriptHist?: ScriptRunEntry[];
  _hookGuard?: { busy: boolean };
  toastUndo?: (msg: string, ms?: number) => void;
  runAutoFormulas?: (trigger: ScriptHookTrigger, baseline: unknown) => void;
  wsCommit: (project: any, label: string) => void;
  noteScriptRun: (e: ScriptRunEntry) => void;
  runProjectScripts: (trigger: ScriptHookTrigger) => Array<{ name: string; exit: number; [key: string]: unknown }>;
}

// the command system (cmdSession and the registry behind it) loads the first time a hook has a script to run (bundle plan step 3)
let cmd: any = null;
const loadCmd = (): Promise<any> => import('../workspace/logic/cmdSession.js').then((m) => (cmd = m));

const stamp = (): string => new Date().toISOString().slice(0, 16).replace('T', ' ');
const TRIGGER_LABEL: Record<ScriptHookTrigger, string> = { perf: 'transferring performance data', cost: 'cost calculation', sched: 'scheduling' };

export const scriptHookActions = {
  scriptHistory(this: ScriptHookHost): ScriptRunEntry[] { return this._scriptHist || []; },
  /** one run of a script for the history window: { name, text, exit, trigger? } */
  noteScriptRun(this: ScriptHookHost, e: ScriptRunEntry): void { this._scriptHist = addHistory(this._scriptHist, { ...e, at: stamp() }); },
  /** trigger: 'perf' | 'cost' | 'sched'. Returns the rows of runHooks (empty when nothing is flagged). */
  runScriptHooks(this: ScriptHookHost, trigger: ScriptHookTrigger): Array<{ name: string; exit: number; [key: string]: unknown }> {
    if (trigger !== 'sched' && this.runAutoFormulas) this.runAutoFormulas(trigger, this.baseline); // F108 formulas flagged for this trigger ('sched' ones already ran in wsCommit)
    return this.runProjectScripts(trigger);
  },
  /** the project-script part of runScriptHooks; the first run with a script waits for the command system, then runs (rows: []) */
  runProjectScripts(this: ScriptHookHost, trigger: ScriptHookTrigger): Array<{ name: string; exit: number; [key: string]: unknown }> {
    const P = this.project, list = (P && P.ext && P.ext.F71 && P.ext.F71.scripts) || [];
    if (!list.length || !this.E) return [];
    if (!cmd) {
      loadCmd().then(
        () => this.runProjectScripts(trigger),
        (e: Error) => this.toastUndo && this.toastUndo('Scripts could not load: ' + e.message, 8000),
      );
      return [];
    }
    const { createSession, memFs } = cmd;
    this._hookGuard = this._hookGuard || { busy: false };
    const rows: Array<{ name: string; exit: number; [key: string]: unknown }> = runHooks(list, trigger, (s: { name: string; text: string }) => {
      const before = this.project, sess = createSession({ E: this.E, project: before, startDate: this.state.startDate, fs: memFs(), user: 'hook', role: 'admin' });
      const r = sess.run(s.text, { file: s.name });
      this.noteScriptRun({ name: s.name, text: s.text, exit: r.exit, trigger });
      if (r.exit < 2) {
        const after = sess.project();
        if (after && after !== before && JSON.stringify(after.activities) !== JSON.stringify(before && before.activities)) this.wsCommit(after, 'Script: ' + s.name);
      }
      return r;
    }, { guard: this._hookGuard });
    const bad = rows.find((r) => r.exit === 2);
    if (bad && this.toastUndo) this.toastUndo('Script "' + bad.name + '" stopped on an error (after ' + TRIGGER_LABEL[trigger] + ')', 8000);
    return rows;
  },
};
