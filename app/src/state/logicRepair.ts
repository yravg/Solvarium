// AI logic repair (T-23-13): detect a schedule with no usable logic, generate P6/Spider-style links, preview, then Save or retry.
import { detectNoLogic, applyLogic, scoreLogic } from '../analysis/logic/generate.ts';
import type { GeneratedLink } from '../analysis/logic/generate.ts';
import { runRepair } from '../analysis/logic/review.ts';
import { datesFromProject } from '../analysis/logic/dates.ts';
import { activeProvider, providerReady } from '../agent/models.js';
import { commitEdit } from './commit.ts';

export interface LogicRepairState {
  open: boolean;
  detect: unknown;
  depth: number;
  passes: number;
  running: boolean;
  result: { best: number; passes: Array<{ links: GeneratedLink[]; score: { openStarts: number; openEnds: number } }> } | null;
  sel: number;
  error: string;
  before: unknown;
  progress?: number;
  usedAi?: boolean;
}

export interface LogicRepairHost {
  project: any;
  state: { logic: LogicRepairState | null; agent: { model?: { on?: boolean; [key: string]: any } } };
  modelStore?: { chat: (id: string, model: string, system: unknown, messages: unknown) => Promise<unknown> } | null;
  _logicCancel?: boolean;
  setState: (patch: Record<string, any> | ((s: Record<string, any>) => Record<string, any> | null)) => void;
  logicDetect: () => unknown;
  logicSet: (patch: Partial<LogicRepairState>) => void;
}

export default {
  logicDetect(this: LogicRepairHost): unknown { return this.project ? detectNoLogic(this.project) : null; },
  logicOpen(this: LogicRepairHost): void {
    const d = this.logicDetect();
    this.setState({ logic: { open: true, detect: d, depth: 1, passes: 3, running: false, result: null, sel: 0, error: '', before: this.project ? scoreLogic(this.project) : null } });
  },
  logicClose(this: LogicRepairHost): void { this._logicCancel = true; this.setState({ logic: null }); },
  logicSet(this: LogicRepairHost, patch: Partial<LogicRepairState>): void {
    this.setState((s) => ({ logic: s.logic ? { ...s.logic, ...patch } : s.logic }));
  },
  async logicRun(this: LogicRepairHost): Promise<void> {
    const L = this.state.logic; if (!L || L.running) return;
    const ag = this.state.agent, prov = ag.model && ag.model.on ? activeProvider(ag.model) : null;
    const chat = prov && providerReady(prov) && this.modelStore ? (system: unknown, messages: unknown) => this.modelStore!.chat(prov.id, prov.model, system, messages) : null;
    this._logicCancel = false;
    this.setState((s) => ({ logic: { ...s.logic, running: true, error: '', result: null, sel: 0, progress: 0, usedAi: !!chat } }));
    try {
      const run = runRepair as (project: any, opts: Record<string, unknown>) => Promise<NonNullable<LogicRepairState['result']>>;
      const out = await run(this.project, { depth: L.depth, passes: L.passes, dates: datesFromProject(this.project), chat, isCancelled: () => this._logicCancel, onPass: (_r: unknown, all: unknown[]) => this.setState((s) => (s.logic ? { logic: { ...s.logic, progress: all.length } } : null)) });
      if (!this.state.logic) return;
      this.setState((s) => ({ logic: { ...s.logic, running: false, result: out, sel: Math.max(0, out.best) } }));
    } catch (e: unknown) {
      const msg = (e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message) || e;
      this.setState((s) => ({ logic: { ...s.logic, running: false, error: String(msg) } }));
    }
  },
  // Save: the generated links become real predecessors (tagged ai:true), one Undo step.
  logicSave(this: LogicRepairHost): void {
    const L = this.state.logic; if (!L || !L.result) return;
    const pass = L.result.passes[L.sel]; if (!pass) return;
    // the one commit path (state/commit.ts); the priority order is kept and a Spider plan is not levelled again, as before
    const r = commitEdit(this, 'AI logic', applyLogic(this.project, pass.links), {
      order: null, relevel: false, view: { logic: null },
      toast: 'Saved ' + pass.links.length + ' generated links', parity: 'AI logic saved',
      update: ['accepted', 'AI logic saved', pass.links.length + ' links · ' + (pass.score.openStarts + pass.score.openEnds) + ' open ends left'],
    });
    if (!r.ok) this.logicSet({ error: 'Not saved: ' + r.error });
  },
};
