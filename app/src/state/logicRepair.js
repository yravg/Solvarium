// AI logic repair (T-23-13): detect a schedule with no usable logic, generate P6/Spider-style links, preview, then Save or retry.
import { detectNoLogic, applyLogic, scoreLogic } from '../analysis/logic/generate.js';
import { runRepair } from '../analysis/logic/review.js';
import { datesFromProject } from '../analysis/logic/dates.js';
import { activeProvider, providerReady } from '../agent/models.js';

export default {
  logicDetect() { return this.project ? detectNoLogic(this.project) : null; },
  logicOpen() {
    const d = this.logicDetect();
    this.setState({ logic: { open: true, detect: d, depth: 1, passes: 3, running: false, result: null, sel: 0, error: '', before: this.project ? scoreLogic(this.project) : null } });
  },
  logicClose() { this._logicCancel = true; this.setState({ logic: null }); },
  logicSet(patch) { this.setState(s => ({ logic: s.logic ? { ...s.logic, ...patch } : s.logic })); },
  async logicRun() {
    const L = this.state.logic; if (!L || L.running) return;
    const ag = this.state.agent, prov = ag.model && ag.model.on ? activeProvider(ag.model) : null;
    const chat = prov && providerReady(prov) && this.modelStore ? (system, messages) => this.modelStore.chat(prov.id, prov.model, system, messages) : null;
    this._logicCancel = false;
    this.setState(s => ({ logic: { ...s.logic, running: true, error: '', result: null, sel: 0, progress: 0, usedAi: !!chat } }));
    try {
      const out = await runRepair(this.project, { depth: L.depth, passes: L.passes, dates: datesFromProject(this.project), chat, isCancelled: () => this._logicCancel, onPass: (r, all) => this.setState(s => (s.logic ? { logic: { ...s.logic, progress: all.length } } : null)) });
      if (!this.state.logic) return;
      this.setState(s => ({ logic: { ...s.logic, running: false, result: out, sel: Math.max(0, out.best) } }));
    } catch (e) { this.setState(s => ({ logic: { ...s.logic, running: false, error: String((e && e.message) || e) } })); }
  },
  // Save: the generated links become real predecessors (tagged ai:true), one Undo step.
  logicSave() {
    const L = this.state.logic; if (!L || !L.result) return;
    const pass = L.result.passes[L.sel]; if (!pass) return;
    const proj = applyLogic(this.project, pass.links), cpm = this.E.solveCPM(proj);
    if (!cpm.ok) { this.logicSet({ error: 'Not saved: ' + cpm.error }); return; }
    this.snapUndo('AI logic');
    this.project = this.spiderSyncEdit(proj); this.baseline = cpm; this.leveled = null; this.levelEvents = null; this._opt = null; this._dragCache = {}; this._critCache = null;
    this.stopLoop();
    this.setState(s => ({ logic: null, display: 'cpm', editRev: s.editRev + 1, convRev: s.convRev + 1, selection: null, draft: null, draftErrors: [] }));
    this.toastUndo('Saved ' + pass.links.length + ' generated links');
    if (this.parityStale) this.parityStale('AI logic saved');
    this.pushUpdate('accepted', 'AI logic saved', pass.links.length + ' links · ' + (pass.score.openStarts + pass.score.openEnds) + ' open ends left');
  },
};
