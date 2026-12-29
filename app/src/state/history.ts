// Multi-step undo / redo over the app's one-step snapshot (F31, SP-17-39 SP-AA-06 SP-05-38). schedule.js keeps snapUndo(label) / undo() as the names every
// editor and the undo button call; they delegate here (histSnap / histUndo), which wrap the original one-step code (snapOnce / undoOnce). The undo
// button keeps reading `this._undo` (truthy = something to undo, .label = the step): it always points at the snapshot of the newest applied step.
// Pure timeline: workspace/logic/undoHistory.ts. Every flushed step also lands in the append-only audit log (action 'edit', field changes).
// Also here (F05): autosave while there are unsaved edits (every N seconds, Settings > Undo and saving, default 30), the crash-recovery offer, and what a Save version leaves behind (backup, undo journal).
// UI-SAVE-UNDO: the owner's Undo steps / Autosave / Max automatic saves / interval (workspace/logic/savePrefs.js, applied without a reload), the automatic-save ring
// (versions.js autoBackup, newest `autoMax` per project, manual saves untouched) and what the top-bar Save menu reads: histSaveInfo, histRecent, histRestoreBackup.
import * as H from '../workspace/logic/undoHistory.ts';
import * as P from '../workspace/logic/savePrefs.ts';
import { createAuditLog, auditUser } from '../projects/auditLog.ts';
import { LAZY } from '../analysis/gantt/rowWindow.ts';
import { tr } from '../i18n/index.js';
import { askFirst, spiderOpt } from '../util/userPrefs.ts';
import { recordOutcome as memRecord } from '../agent/memory/index.js';
import { bestEffort } from '../util/safe.ts';
import { isDemoSandbox } from '../projects/account.ts';
import type { MethodGroup } from './mixin.ts';

export interface HistoryInfo {
  count: number;
  cursor: number;
  canUndo: boolean;
  canRedo: boolean;
  label: string;
  redoLabel: string;
  unsaved: number;
  cleared: { steps: number; at: number } | null;
}

export interface HistorySaveInfo {
  unsaved: number;
  savedAt: number;
  stored: string;
  autoOn: boolean;
  autoMax: number;
  autoSec: number;
  autoAt: number;
  autoErr: string;
  tooLarge: boolean;
}

export interface HistoryRecentItem {
  id: string;
  at: number;
  kind: 'save' | 'auto' | 'restore';
  label: string;
  edits: number;
}

export interface HistorySideEffect {
  undo: () => void;
  redo: () => void;
}

// workspace/logic/versions.js is a lazy chunk (the F05 window loads it too): it is fetched on the first edit or save, never in the main bundle
const versionsMod = () => import('../workspace/logic/versions.js');
const store = (): Storage | null => (typeof localStorage === 'undefined' ? null : localStorage);

const kindOf = (label: string): string => (/^(Level|Optimi[sz]e|Spider RSC|Spider view)/i.test(label) ? 'calc' : /import/i.test(label) ? 'import' : /^Accept/i.test(label) ? 'accept' : 'edit');
const editable = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null;
  return !!(el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable));
};

export const historyActions: MethodGroup = {
  // ---- the owner's preferences (savePrefs.js): read once, kept in memory, written through on every change
  histPrefs(this: any): Record<string, any> { return this._prefs || (this._prefs = P.readPrefs(store())); },
  histSetPrefs(this: any, patch: Record<string, any>): Record<string, any> {
    const next = this._prefs = P.writePrefs(store(), { ...this.histPrefs(), ...patch }), h = this._hist;
    if (h) { // a lower Undo steps drops the oldest steps; the undo button keeps pointing at the newest applied one
      this.histSync(); const n = h.steps.length; H.setMax(h, next.undoSteps);
      if (h.steps.length !== n) { const t = H.topStep(h); this._undo = t ? t.snap : null; }
    }
    if (this._histKeys) this.histArm();
    return next;
  },
  histUndoMax(this: any): number { return this.histPrefs().undoSteps; },
  histDepth(this: any): number { return P.depthOf(this.project, this.histPrefs()); },
  histProjectKey(this: any): string { const c = this._custom && this._custom.proj; return c ? c.code : (this.project && this.project.name) || ''; },
  histVersionLabel(this: any): string { const c = this._custom && this._custom.proj; return c ? c.label : ''; },
  // The timeline, kept in step with `_undo`: a foreign object there (the AI builder's run) joins it as a step; a null with applied steps means
  // another module cleared it (a project was opened), so the timeline restarts.
  histSync(this: any): ReturnType<typeof H.createHistory> {
    const h = this._hist || (this._hist = H.createHistory(this.histUndoMax()));
    const u = this._undo, top = H.topStep(h);
    if (!u && h.cursor > 0) H.reset(h);
    else if (u && (!top || top.snap !== u)) { H.reset(h); H.push(h, { label: u.label, kind: 'edit', snap: u, user: auditUser() }); }
    if (!this._histKeys) this.histInstallKeys();
    return h;
  },
  histSnap(this: any, label: string, kind?: string): void {
    const h = this.histSync();
    this.histFlush();
    this.snapOnce(label);
    this._undo.startDate = this.state.startDate;
    H.push(h, { label, kind: kind || kindOf(String(label)), snap: this._undo, user: auditUser() });
    this._histDirty = (this._histDirty || 0) + 1;
  },
  // WF-T10: a step whose change lives outside the schedule (the delay event log): the schedule snapshot is the state as it is, and histMove runs
  // side.undo / side.redo of every such step it crosses, so Undo and Redo take the change back and forth as one step like any edit
  histSide(this: any, label: string, side: HistorySideEffect, kind = 'accept'): void {
    const h = this.histSync();
    this.histFlush();
    this.snapOnce(label);
    this._undo.startDate = this.state.startDate;
    H.push(h, { label, kind, snap: this._undo, user: auditUser(), side } as any);
    this._histDirty = (this._histDirty || 0) + 1;
  },
  histCapture(this: any): any { const keep = this._undo; this.snapOnce('state'); const s = this._undo; s.startDate = this.state.startDate; this._undo = keep; return s; },
  // write the newest applied step to the audit log with the field changes it made (its after-state is the live project)
  histFlush(this: any): void {
    const h = this._hist; if (!h || h.cursor !== h.steps.length || !h.cursor) return;
    const s = h.steps[h.cursor - 1]; if (s.logged || !s.snap || s.snap.run) return;
    s.logged = true;
    try {
      createAuditLog().append({ action: 'edit', user: s.user || auditUser(), project: this.histProjectKey(), version: this.histVersionLabel(), text: s.label, kind: s.kind, at: s.at,
        changes: H.changesBetween(s.snap.project, this.project) });
    } catch { /* the audit log must never block an edit */ }
  },
  histRestore(this: any, snap: Record<string, any>, text: string): void {
    this.stopLoop(); this._opt = null;
    Object.assign(this, { project: snap.project, baseline: snap.baseline, order: snap.order.slice(), orderRule: snap.orderRule, leveled: snap.leveled, levelEvents: snap.levelEvents, changeBaseline: snap.changeBaseline, _p6Level: snap.p6Level || null, _p6Live: snap.p6Live || null });
    this._dragCache = {}; this._critCache = null; this._draft = null;
    if (this.wsBigCatchUp) this.wsBigCatchUp(); // IMP-007: a large project restored before its CPM came back
    clearTimeout(this._toastT);
    this.setState((s: Record<string, any>) => ({
      startDate: snap.startDate || s.startDate, display: snap.display, anim: { ...s.anim, phase: 'idle', playing: false, cursor: snap.levelEvents ? snap.levelEvents.length : 0 },
      editRev: s.editRev + 1, calcRev: (s.calcRev || 0) + 1, convRev: s.convRev + 1, toast: null, draft: null, draftErrors: [], selection: null, lastMove: null,
    }));
    this.pushUpdate('reset', text, 'back to ' + snap.before + ' ' + this.unit());
  },
  // move the timeline to `to` (0 = before every step, steps.length = live); returns false when nothing moved
  histMove(this: any, to: number, verb: string): boolean {
    const h: any = this.histSync(), top = H.topStep(h), from: number = h.cursor;
    if (to === from - 1 && top && (top.snap as any).run) { H.reset(h); this.undoOnce(); return true; } // AI builder: its own run() removes what it built
    this.histFlush();
    const snap = H.moveTo(h, to, () => this.histCapture());
    if (!snap) return false;
    const step = h.steps[Math.min(from, to)];
    for (let i = to; i < from; i++) if (h.steps[i].memId) try { memRecord({ id: h.steps[i].memId, outcome: 'undone' }); } catch (e) { bestEffort('agent memory: undone')(e); } // an Accept taken back is learned as undone
    this.histRestore(snap, verb + ' · ' + (to < from ? step.label : h.steps[to - 1].label));
    for (let i = from - 1; i >= to; i--) if (h.steps[i].side) try { h.steps[i].side.undo(); } catch (e) { bestEffort('undo: a change outside the schedule')(e); }
    for (let i = from; i < to; i++) if (h.steps[i].side) try { h.steps[i].side.redo(); } catch (e) { bestEffort('redo: a change outside the schedule')(e); }
    const t = H.topStep(h); this._undo = t ? t.snap : null;
    try { createAuditLog().append({ action: verb.toLowerCase(), user: auditUser(), project: this.histProjectKey(), version: this.histVersionLabel(), text: step.label }); } catch { /* audit is best effort */ }
    this._histDirty = Math.max(0, (this._histDirty || 0) + (to < from ? -1 : 1) * Math.abs(to - from));
    return true;
  },
  histUndo(this: any): boolean | undefined { const h = this.histSync(); return h.cursor > 0 ? this.histMove(h.cursor - 1, 'Undo') : undefined; },
  redo(this: any): boolean | undefined { const h = this.histSync(); return h.cursor < h.steps.length ? this.histMove(h.cursor + 1, 'Redo') : undefined; },
  undoTo(this: any, index: number): boolean { return this.histMove(index, index < this.histSync().cursor ? 'Undo' : 'Redo'); }, // revert to the state BEFORE steps[index]
  histInfo(this: any): HistoryInfo {
    const h = this.histSync(), top = H.topStep(h), next = h.cursor < h.steps.length ? h.steps[h.cursor] : null;
    return { count: h.steps.length, cursor: h.cursor, canUndo: H.canUndo(h), canRedo: H.canRedo(h), label: top ? top.label : '', redoLabel: next ? next.label : '', unsaved: this._histDirty || 0, cleared: this._histCleared || null };
  },
  histRows(this: any): H.UndoRow[] { return H.rows(this.histSync()); },
  // logbook rows (user, time, object, field, before, after), newest first, the last `depth` rows of this project's audit trail
  histLogbook(this: any, depth: number = this.histDepth()): Record<string, any>[] {
    this.histSync(); this.histFlush();
    const proj = this.histProjectKey(), out: Record<string, any>[] = [];
    for (const r of createAuditLog().list(proj).slice().reverse()) {
      if (r.action !== 'edit') continue;
      const ch = r.changes && r.changes.length ? r.changes : [{ obj: '', field: '', before: '', after: '' }];
      for (const c of ch) { out.push({ user: r.user, at: r.at, step: r.text, version: r.version, obj: c.obj ?? c.id ?? '', field: c.field, before: c.before, after: c.after }); if (out.length >= depth) return out; }
    }
    return out;
  },
  // a new project / version replaces the working schedule: the undo history goes with it (the notice is kept for the unsaved-changes prompt)
  histReset(this: any): void {
    const h = this._hist;
    if (h && h.steps.length) this._histCleared = { steps: h.steps.length, at: Date.now() };
    if (h) H.reset(h);
    this._undo = null; this._histDirty = 0; this._auto = null; this._recovery = null;
  },
  // after a Save version: a backup, the undo journal and the lifecycle record on the new version (F05); nothing is unsaved any more
  // (the timeline itself stays: undo still works after a save); the autosave of the version it came from is cleared
  async histSaved(this: any, c: Record<string, any>, wasOpen: boolean, autoId: string): Promise<void> {
    try {
      const row = (this.state.projRows || []).find((r: Record<string, any>) => r.id === c.project_id), v = await this.projApi.loadVersion(c.id);
      const steps = wasOpen && this._hist ? this._hist.steps.slice(0, this._hist.cursor) : [];
      const { onVersionSaved } = await versionsMod();
      if (row) {
        const out = onVersionSaved(this.projApi, localStorage, { row, cutoff: c, project: v.project, startDate: v.startDate, steps, edits: wasOpen ? this._histDirty || 0 : 0, backupMax: this.histPrefs().backupMax });
        // NFR-006: browser storage refused the backup (a large project): keep it in the IndexedDB journal
        if (!out.backup && typeof indexedDB !== 'undefined') {
          const { journalBackup } = await versionsMod();
          await journalBackup(indexedDB, { pid: row.id, code: row.code, cid: c.id, ver: c.ver, label: c.label, project: v.project, startDate: v.startDate, backupMax: this.histPrefs().backupMax });
        }
      }
    } catch { /* the version is saved; a missing backup shows on the Backups tab */ }
    if (wasOpen) { this._savedAt = Date.now(); this._histDirty = 0; await this.histClearAuto(autoId); }
  },
  // ---- autosave every 30 s while there are unsaved edits, and the crash-recovery offer when the version opens again
  histAutoId(this: any): string {
    const c = this._custom?.proj, id = c ? c.id + '.' + c.cutoffId : 'scratch';
    return this._draftScope ? 'account.' + this._draftScope + '.' + id : id;
  },
  histCheckpoint(this: any): void {
    if (this._recovery) return;
    if (!(this._histDirty > 0) && !this.state.draft) {
      if (this._auto?.id === this.histAutoId()) this.histClearAuto();
      return;
    }
    this.histAutosave(true);
  },
  // One tick: the single crash-recovery slot (always the latest) plus one copy in the project's ring of automatic saves, both only when something changed
  // since the last tick. Off in Settings = neither is written. A full storage costs the oldest automatic copy, never a manual save; when it still does not fit
  // the owner is told once (the Save menu keeps saying it). Returns whether the recovery slot was written.
  histAutosave(this: any, checkpointOnly = false): boolean | Promise<boolean> {
    const pr = this.histPrefs(), st = store(), idb = typeof indexedDB === 'undefined' ? null : indexedDB;
    const draft = this.state.draft || undefined, dirty = this._histDirty || 0;
    if (!pr.autoSave || !this.project || this._recovery || (!dirty && !draft) || (!st && !idb)) return false;
    const big = this.project.activities.length > LAZY.rows; // IMP-007: ~200 chars per activity never fits localStorage: those go to the IndexedDB journal (NFR-006) or nowhere
    if (big && !idb) return false;
    const id = this.histAutoId();
    if (!this._V) {
      return versionsMod().then(m => {
        this._V = m;
        return id === this.histAutoId() && this.histAutosave(checkpointOnly);
      }, () => false);
    }
    const h = this._hist;
    const sig = [id, h?.seq, h?.cursor, dirty, this.state.startDate].join('|');
    const known = this._auto?.sig === sig && this._auto.draft === draft && this._auto.project === this.project ? this._auto : null;
    if (known?.ok && (checkpointOnly || known.ringSaved)) return true;
    const V = this._V, a = this.projActive ? this.projActive() : null;
    const o = { project: this.project, startDate: this.state.startDate, edits: dirty + Number(!!draft), draft, labels: h ? h.steps.slice(Math.max(0, h.cursor - 5), h.cursor).map((s: Record<string, any>) => s.label) : [] };
    const sequence = this._checkpointSequence = (this._checkpointSequence || 0) + 1;
    const done = (ok: boolean, ring: boolean): boolean => { // a full storage costs the oldest automatic copy, never a manual save; the owner is told once
      if (id !== this.histAutoId() || sequence !== this._checkpointSequence) return ok;
      this._auto = { id, at: Date.now(), ok, ringSaved: !checkpointOnly && ring, edits: o.edits, sig, draft, project: o.project, err: ok && ring ? '' : 'full' };
      if (this._auto.err) { if (!this._autoWarned) { this._autoWarned = true; if (this.toastUndo) this.toastUndo(tr('ws.sv.auto_full'), 10000); } } else this._autoWarned = false;
      return ok;
    };
    let ok = known?.ok || (!big && !!st && V.autoSave(st, id, o));
    if (!ok && !big && st && a && V.dropOldestAuto(st, a.project.id)) ok = V.autoSave(st, id, o); // the recovery copy outranks the ring
    // a scratch schedule (not a stored project) has no ring: the recovery slot is all it gets; a large project has none either (its copy is the journal)
    const ring = checkpointOnly || !dirty || big || !st || !a || !!V.autoBackup(st, { pid: a.project.id, code: a.project.code, cid: a.cutoff.id, ver: a.cutoff.ver, label: a.cutoff.label, project: this.project, startDate: this.state.startDate, edits: dirty }, pr.autoMax);
    if (ok || !idb) return done(ok, ring);
    this._auto = { id, sig, draft, project: o.project };
    return this._autoJournal = Promise.resolve(this._autoJournal).then(() => {
      if (id === this.histAutoId() && sequence !== this._checkpointSequence) return false;
      return V.journalAuto(idb, id, o).then((saved: boolean) => done(saved, true));
    });
  },
  histArm(this: any): void { clearInterval(this._autoH); this._autoH = typeof window === 'undefined' ? null : setInterval(() => this.histAutosave(), this.histPrefs().autoSec * 1000); },
  // what the top-bar Save button and its menu show
  histSaveInfo(this: any): HistorySaveInfo {
    const pr = this.histPrefs(), au = this._auto, recent = this.histRecent(50).find((r: HistoryRecentItem) => r.kind === 'save');
    const open = this.projActive ? this.projActive() : null; // a stored version is saved even when this browser has no save record of it
    return { unsaved: this._histDirty || 0, savedAt: this._savedAt || (recent ? recent.at : 0), stored: open ? open.cutoff.label : '', autoOn: pr.autoSave, autoMax: pr.autoMax, autoSec: pr.autoSec,
      autoAt: au && au.ok ? au.at : 0, autoErr: au ? au.err : '', tooLarge: !!(this.project && this.project.activities.length > LAZY.rows) };
  },
  // the newest saves of the open stored version's project, manual and automatic, newest first: [{ id, at, kind: 'save' | 'auto' | 'restore', label, edits }]
  histRecent(this: any, limit = 10): HistoryRecentItem[] {
    const a = this.projActive ? this.projActive() : null, st = store();
    if (!a || !st || !this._V) return [];
    return this._V.listBackups(st, a.project.id).slice(0, limit).map((b: Record<string, any>): HistoryRecentItem => ({ id: b.id, at: b.at, kind: b.trigger === 'autosave' ? 'auto' : b.trigger === 'before-restore' ? 'restore' : 'save', label: b.label || '', edits: b.edits | 0 }));
  },
  // restore one of them: what is on screen is backed up first (when it has unsaved edits), the copy becomes the next version of its project (never overwrites) and opens
  async histRestoreBackup(this: any, id: string): Promise<Record<string, any> | null> {
    try {
      const V = this._V = this._V || await versionsMod(), st = store(), a = this.projActive ? this.projActive() : null;
      const item = V.listBackups(st, a ? a.project.id : null).find((b: Record<string, any>) => b.id === id);
      if (!item) throw new Error(tr('ws.sv.gone'));
      const kept = a && this.project && this._histDirty > 0 ? V.makeBackup(st, { pid: a.project.id, code: a.project.code, cid: a.cutoff.id, ver: a.cutoff.ver, label: a.cutoff.label, project: this.project, startDate: this.state.startDate, trigger: 'before-restore', edits: this._histDirty, backupMax: this.histPrefs().backupMax }) : null;
      const c = await V.restoreBackup(this.projApi, st, this.E, id), row = (await this.projLoad()).find((r: Record<string, any>) => r.id === item.pid);
      if (row) await this.projOpen(row, c.id);
      if (this.toastUndo) this.toastUndo(tr(kept ? 'ws.sv.restored_kept' : 'ws.sv.restored', { label: c.label }), 9000);
      return c;
    } catch (e) { if (this.projErr) this.projErr(e); return null; }
  },
  async histClearAuto(this: any, id = this.histAutoId()): Promise<void> {
    this._checkpointSequence = (this._checkpointSequence || 0) + 1;
    const V = this._V, local = store(), recovery = this._recovery;
    if (V && local) V.clearAutoSave(local, id);
    this._auto = null;
    if (V && typeof indexedDB !== 'undefined') {
      await (this._autoJournal = Promise.resolve(this._autoJournal).then(() => V.journalClearAuto(indexedDB, id)));
    }
    if (recovery && recovery === this._recovery && id === this.histAutoId()) {
      this._recovery = null;
      this.setState((s: Record<string, any>) => ({ calcRev: (s.calcRev || 0) + 1 }));
    }
  },
  async histCheckRecovery(this: any): Promise<void> {
    if (isDemoSandbox() && !this._custom?.proj) return;
    const id = this.histAutoId(), load = this._loadRev;
    try {
      const V = this._V = this._V || await versionsMod();
      const ls = V.readAutoSave(store(), id), jr = typeof indexedDB !== 'undefined' ? await V.journalReadAuto(indexedDB, id) : null;
      if (id !== this.histAutoId() || load !== this._loadRev) return;
      this._recovery = ls && jr ? (jr.at > ls.at ? jr : ls) : ls || jr; // both can exist (quota refused a later write, or the project grew): the newer one wins
      if (this._recovery) this.setState((s: Record<string, any>) => ({ calcRev: (s.calcRev || 0) + 1 }));
    } catch (e) { bestEffort('draft recovery: saved draft could not be read')(e); }
  },
  // restore the autosaved edits onto the open version (one undoable step); the offer is consumed
  histRecover(this: any): Record<string, any> {
    const a = this._recovery; if (!a) return { ok: false, error: 'nothing to recover' };
    try {
      const r = this.wsCommit(this._V.reviveAutoSave(this.E, a), this._V.recoveryNote(a));
      if (!r.ok) return r;
      this._recovery = null;
      if (a.startDate) this.setState({ startDate: a.startDate });
      if (a.draft) {
        this._draft = a.draft;
        this.setState({ draft: a.draft });
      }
      return r;
    } catch (e) { return { ok: false, error: String(e) }; }
  },
  histInstallKeys(this: any): void {
    this._histKeys = true;
    if (typeof window === 'undefined') return;
    versionsMod().then(m => { this._V = m; }, () => {});
    this.histArm();
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (!this.state || !this.state.ready || editable(e.target)) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      const doUndo = () => { if (!spiderOpt('askUndo', false)) this.undo(); else askFirst('askUndo', false, tr('ws.e4.ask_undo'), { title: tr('ws.dlg.undo_title'), confirmLabel: tr('ws.dlg.undo_confirm'), tone: 'primary', testid: 'history-undo' }).then((yes: boolean) => { if (yes) this.undo(); }); };
      if (mod && !e.altKey && k === 'z' && !e.shiftKey) { if (this._undo) { e.preventDefault(); doUndo(); } }
      else if ((mod && !e.altKey && (k === 'y' || (k === 'z' && e.shiftKey)))) { if (this.histInfo().canRedo) { e.preventDefault(); this.redo(); } }
      else if (e.altKey && !mod && k === 'backspace') { if (this._undo) { e.preventDefault(); doUndo(); } }
    });
    window.addEventListener('beforeunload', () => { this.histFlush(); this.histAutosave(); });
  },
};
