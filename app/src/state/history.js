// Multi-step undo / redo over the app's one-step snapUndo (F31, SP-17-39 SP-AA-06 SP-05-38). Mixed into App AFTER scheduleActions so it wraps
// snapUndo / undo / initDataset: every existing editor keeps calling snapUndo(label) and the undo button keeps reading `this._undo`
// (truthy = something to undo, .label = the step). `this._undo` always points at the snapshot of the newest applied step.
// Pure timeline: workspace/logic/undoHistory.js. Every flushed step also lands in the append-only audit log (action 'edit', field changes).
import { scheduleActions } from './schedule.js';
import { projectActions } from './projects.js';
import * as H from '../workspace/logic/undoHistory.js';
import { createAuditLog, auditUser } from '../projects/auditLog.js';

const kindOf = (label) => (/^(Level|Optimi[sz]e|Spider RSC|Spider view)/i.test(label) ? 'calc' : /import/i.test(label) ? 'import' : /^Accept/i.test(label) ? 'accept' : 'edit');
const editable = (t) => t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);

export const historyActions = {
  histDepth() { const e = this.project && this.project.ext && this.project.ext.F31; return e && e.depth > 0 ? e.depth | 0 : 200; },
  histProjectKey() { const c = this._custom && this._custom.proj; return c ? c.code : (this.project && this.project.name) || ''; },
  histVersionLabel() { const c = this._custom && this._custom.proj; return c ? c.label : ''; },
  // The timeline, kept in step with `_undo`: a foreign object there (the AI builder's run) joins it as a step; a null with applied steps means
  // another module cleared it (a project was opened), so the timeline restarts.
  histSync() {
    const h = this._hist || (this._hist = H.createHistory());
    const u = this._undo, top = H.topStep(h);
    if (!u && h.cursor > 0) H.reset(h);
    else if (u && (!top || top.snap !== u)) { H.reset(h); H.push(h, { label: u.label, kind: 'edit', snap: u, user: auditUser() }); }
    if (!this._histKeys) this.histInstallKeys();
    return h;
  },
  snapUndo(label, kind) {
    const h = this.histSync();
    this.histFlush();
    scheduleActions.snapUndo.call(this, label);
    H.push(h, { label, kind: kind || kindOf(String(label)), snap: this._undo, user: auditUser() });
    this._histDirty = (this._histDirty || 0) + 1;
  },
  histCapture() { const keep = this._undo; scheduleActions.snapUndo.call(this, 'state'); const s = this._undo; this._undo = keep; return s; },
  // write the newest applied step to the audit log with the field changes it made (its after-state is the live project)
  histFlush() {
    const h = this._hist; if (!h || h.cursor !== h.steps.length || !h.cursor) return;
    const s = h.steps[h.cursor - 1]; if (s.logged || !s.snap || s.snap.run) return;
    s.logged = true;
    try {
      createAuditLog().append({ action: 'edit', user: s.user || auditUser(), project: this.histProjectKey(), version: this.histVersionLabel(), text: s.label, kind: s.kind, at: s.at,
        changes: H.changesBetween(s.snap.project, this.project) });
    } catch { /* the audit log must never block an edit */ }
  },
  histRestore(snap, text) {
    this.stopLoop(); this._opt = null;
    Object.assign(this, { project: snap.project, baseline: snap.baseline, order: snap.order.slice(), orderRule: snap.orderRule, leveled: snap.leveled, levelEvents: snap.levelEvents, changeBaseline: snap.changeBaseline });
    this._dragCache = {}; this._critCache = null;
    clearTimeout(this._toastT);
    this.setState(s => ({
      display: snap.display, anim: { ...s.anim, phase: 'idle', playing: false, cursor: snap.levelEvents ? snap.levelEvents.length : 0 },
      editRev: s.editRev + 1, convRev: s.convRev + 1, toast: null, draft: null, draftErrors: [], selection: null, lastMove: null,
    }));
    this.pushUpdate('reset', text, 'back to ' + snap.before + ' ' + this.unit());
  },
  // move the timeline to `to` (0 = before every step, steps.length = live); returns false when nothing moved
  histMove(to, verb) {
    const h = this.histSync(), top = H.topStep(h), from = h.cursor;
    if (to === from - 1 && top && top.snap.run) { H.reset(h); scheduleActions.undo.call(this); return true; } // AI builder: its own run() removes what it built
    this.histFlush();
    const snap = H.moveTo(h, to, () => this.histCapture());
    if (!snap) return false;
    const step = h.steps[Math.min(from, to)];
    this.histRestore(snap, verb + ' · ' + (to < from ? step.label : h.steps[to - 1].label));
    const t = H.topStep(h); this._undo = t ? t.snap : null;
    try { createAuditLog().append({ action: verb.toLowerCase(), user: auditUser(), project: this.histProjectKey(), version: this.histVersionLabel(), text: step.label }); } catch { /* audit is best effort */ }
    this._histDirty = Math.max(0, (this._histDirty || 0) + (to < from ? -1 : 1) * Math.abs(to - from));
    return true;
  },
  undo() { const h = this.histSync(); return h.cursor > 0 ? this.histMove(h.cursor - 1, 'Undo') : undefined; },
  redo() { const h = this.histSync(); return h.cursor < h.steps.length ? this.histMove(h.cursor + 1, 'Redo') : undefined; },
  undoTo(index) { return this.histMove(index, index < this.histSync().cursor ? 'Undo' : 'Redo'); }, // revert to the state BEFORE steps[index]
  histInfo() {
    const h = this.histSync(), top = H.topStep(h), next = h.cursor < h.steps.length ? h.steps[h.cursor] : null;
    return { count: h.steps.length, cursor: h.cursor, canUndo: H.canUndo(h), canRedo: H.canRedo(h), label: top ? top.label : '', redoLabel: next ? next.label : '', unsaved: this._histDirty || 0, cleared: this._histCleared || null };
  },
  histRows() { return H.rows(this.histSync()); },
  // logbook rows (user, time, object, field, before, after), newest first, the last `depth` rows of this project's audit trail
  histLogbook(depth = this.histDepth()) {
    this.histSync(); this.histFlush();
    const proj = this.histProjectKey(), out = [];
    for (const r of createAuditLog().list(proj).slice().reverse()) {
      if (r.action !== 'edit') continue;
      const ch = r.changes && r.changes.length ? r.changes : [{ obj: '', field: '', before: '', after: '' }];
      for (const c of ch) { out.push({ user: r.user, at: r.at, step: r.text, version: r.version, obj: c.obj ?? c.id ?? '', field: c.field, before: c.before, after: c.after }); if (out.length >= depth) return out; }
    }
    return out;
  },
  // a new project / version replaces the working schedule: the undo history goes with it (the notice is kept for the unsaved-changes prompt)
  initDataset(...a) {
    const h = this._hist;
    if (h && h.steps.length) this._histCleared = { steps: h.steps.length, at: Date.now() };
    if (h) H.reset(h);
    this._histDirty = 0;
    return scheduleActions.initDataset.apply(this, a);
  },
  // saving a version writes the working schedule: nothing is unsaved any more (the timeline itself stays: undo still works after a save)
  async projSaveVersion(...a) { const c = await projectActions.projSaveVersion.apply(this, a); if (c) this._histDirty = 0; return c; },
  histInstallKeys() {
    this._histKeys = true;
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', (e) => {
      if (!this.state || !this.state.ready || editable(e.target)) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && k === 'z' && !e.shiftKey) { if (this._undo) { e.preventDefault(); this.undo(); } }
      else if ((mod && !e.altKey && (k === 'y' || (k === 'z' && e.shiftKey)))) { if (this.histInfo().canRedo) { e.preventDefault(); this.redo(); } }
      else if (e.altKey && !mod && k === 'backspace') { if (this._undo) { e.preventDefault(); this.undo(); } }
    });
    window.addEventListener('beforeunload', () => this.histFlush());
  },
};
