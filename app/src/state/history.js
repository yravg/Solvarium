// Multi-step undo / redo over the app's one-step snapshot (F31, SP-17-39 SP-AA-06 SP-05-38). schedule.js keeps snapUndo(label) / undo() as the names every
// editor and the undo button call; they delegate here (histSnap / histUndo), which wrap the original one-step code (snapOnce / undoOnce). The undo
// button keeps reading `this._undo` (truthy = something to undo, .label = the step): it always points at the snapshot of the newest applied step.
// Pure timeline: workspace/logic/undoHistory.js. Every flushed step also lands in the append-only audit log (action 'edit', field changes).
// Also here (F05): autosave every 30 s, the crash-recovery offer, and what a Save version leaves behind (backup, undo journal).
import * as H from '../workspace/logic/undoHistory.js';
import { createAuditLog, auditUser } from '../projects/auditLog.js';
import { LAZY } from '../analysis/gantt/rowWindow.js';
// workspace/logic/versions.js is a lazy chunk (the F05 window loads it too): it is fetched on the first edit or save, never in the main bundle
const versionsMod = () => import('../workspace/logic/versions.js');
const AUTOSAVE_MS = 30000;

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
  histSnap(label, kind) {
    const h = this.histSync();
    this.histFlush();
    this.snapOnce(label);
    H.push(h, { label, kind: kind || kindOf(String(label)), snap: this._undo, user: auditUser() });
    this._histDirty = (this._histDirty || 0) + 1;
  },
  histCapture() { const keep = this._undo; this.snapOnce('state'); const s = this._undo; this._undo = keep; return s; },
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
    if (this.wsBigCatchUp) this.wsBigCatchUp(); // IMP-007: a large project restored before its CPM came back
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
    if (to === from - 1 && top && top.snap.run) { H.reset(h); this.undoOnce(); return true; } // AI builder: its own run() removes what it built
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
  histUndo() { const h = this.histSync(); return h.cursor > 0 ? this.histMove(h.cursor - 1, 'Undo') : undefined; },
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
  histReset() {
    const h = this._hist;
    if (h && h.steps.length) this._histCleared = { steps: h.steps.length, at: Date.now() };
    if (h) H.reset(h);
    this._undo = null; this._histDirty = 0;
  },
  // after a Save version: a backup, the undo journal and the lifecycle record on the new version (F05); nothing is unsaved any more
  // (the timeline itself stays: undo still works after a save); the autosave of the version it came from is cleared
  async histSaved(c, wasOpen, autoId) {
    try {
      const row = (this.state.projRows || []).find(r => r.id === c.project_id), v = await this.projApi.loadVersion(c.id);
      const steps = wasOpen && this._hist ? this._hist.steps.slice(0, this._hist.cursor) : [];
      const { onVersionSaved } = await versionsMod();
      if (row) {
        const out = onVersionSaved(this.projApi, localStorage, { row, cutoff: c, project: v.project, startDate: v.startDate, steps });
        // NFR-006: browser storage refused the backup (a large project): keep it in the IndexedDB journal
        if (!out.backup && typeof indexedDB !== 'undefined') {
          const { journalBackup } = await versionsMod();
          await journalBackup(indexedDB, { pid: row.id, code: row.code, cid: c.id, ver: c.ver, label: c.label, project: v.project, startDate: v.startDate });
        }
      }
    } catch { /* the version is saved; a missing backup shows on the Backups tab */ }
    if (wasOpen) { this._histDirty = 0; try { const V = await versionsMod(); V.clearAutoSave(localStorage, autoId); if (typeof indexedDB !== 'undefined') await V.journalClearAuto(indexedDB, autoId); } catch { /* no storage */ } this._auto = null; this._recovery = null; }
  },
  // ---- autosave every 30 s while there are unsaved edits, and the crash-recovery offer when the version opens again
  histAutoId() { const c = this._custom && this._custom.proj; return c ? c.id + '.' + c.cutoffId : 'scratch'; },
  histAutosave() {
    if (!this.project || !(this._histDirty > 0) || typeof localStorage === 'undefined') return false;
    const big = this.project.activities.length > LAZY.rows; // IMP-007: ~200 chars per activity never fits localStorage: those go to the IndexedDB journal (NFR-006) or nowhere
    if (big && typeof indexedDB === 'undefined') return false;
    const steps = this._hist ? this._hist.steps.slice(0, this._hist.cursor).map(s => s.label) : [];
    if (!this._V) { versionsMod().then(m => { this._V = m; }, () => {}); return false; } // the module loads on the first tick; the next one writes
    const rec = { project: this.project, startDate: this.state.startDate, edits: this._histDirty, labels: steps };
    const ok = !big && this._V.autoSave(localStorage, this.histAutoId(), rec);
    this._auto = { at: Date.now(), ok, edits: this._histDirty };
    if (ok || typeof indexedDB === 'undefined' || this._jBusy) return ok;
    // localStorage refused it (quota) or the project is large: the journal. The write is async, so the status strip learns the result when it ends.
    this._jBusy = true;
    return this._V.journalAuto(indexedDB, this.histAutoId(), rec).then(j => { this._auto = { at: Date.now(), ok: j, edits: rec.edits }; return j; }).finally(() => { this._jBusy = false; });
  },
  histClearAuto() {
    try { if (this._V) { this._V.clearAutoSave(localStorage, this.histAutoId()); if (typeof indexedDB !== 'undefined') this._V.journalClearAuto(indexedDB, this.histAutoId()); } } catch { /* no storage */ }
    this._auto = null; this._recovery = null;
  },
  async histCheckRecovery() {
    try {
      const V = this._V = this._V || await versionsMod();
      const ls = V.readAutoSave(localStorage, this.histAutoId()), jr = typeof indexedDB !== 'undefined' ? await V.journalReadAuto(indexedDB, this.histAutoId()) : null;
      this._recovery = ls && jr ? (jr.at > ls.at ? jr : ls) : ls || jr; // both can exist (quota refused a later write, or the project grew): the newer one wins
      if (this._recovery) { this.toastUndo(V.recoveryNote(this._recovery) + ' - open Storage to restore or discard', 12000); this.setState(s => ({ editRev: s.editRev + 1 })); }
    } catch { this._recovery = null; }
  },
  // restore the autosaved edits onto the open version (one undoable step); the offer is consumed
  histRecover() {
    const a = this._recovery; if (!a) return { ok: false, error: 'nothing to recover' };
    const r = this.wsCommit(this._V.reviveAutoSave(this.E, a), 'Recovered ' + a.edits + ' edits');
    if (r.ok) { this.histClearAuto(); this._histDirty = a.edits; }
    return r;
  },
  histInstallKeys() {
    this._histKeys = true;
    if (typeof window === 'undefined') return;
    versionsMod().then(m => { this._V = m; }, () => {});
    this._autoH = setInterval(() => this.histAutosave(), AUTOSAVE_MS);
    window.addEventListener('keydown', (e) => {
      if (!this.state || !this.state.ready || editable(e.target)) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && k === 'z' && !e.shiftKey) { if (this._undo) { e.preventDefault(); this.undo(); } }
      else if ((mod && !e.altKey && (k === 'y' || (k === 'z' && e.shiftKey)))) { if (this.histInfo().canRedo) { e.preventDefault(); this.redo(); } }
      else if (e.altKey && !mod && k === 'backspace') { if (this._undo) { e.preventDefault(); this.undo(); } }
    });
    window.addEventListener('beforeunload', () => { this.histFlush(); this.histAutosave(); });
  },
};
