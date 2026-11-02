// UI-SAVE-UNDO: the always-visible Undo and Save buttons at the foot of the right rail, above Changes. Undo is the shared UndoMenu (steps list, Redo);
// Save is a split button: the main click saves a new version (a schedule that is not stored yet becomes a My project first), the caret menu lists Save now,
// Save as new version, the recent saves (manual and automatic, click restores as a new version), the Autosave switch and Open Storage. The status text under it
// says what is saved and what is not. All numbers come from state/history.js (histSaveInfo, histRecent): nothing is computed twice.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { G } from '../shell/glyphs.jsx';
import UndoMenu from '../../views/UndoMenu.jsx';
import { saveRefusal } from '../logic/editions.js';

const two = (n) => String(n).padStart(2, '0');
const hhmm = (ms) => { const d = new Date(ms); return two(d.getHours()) + ':' + two(d.getMinutes()); };
const when = (ms) => (new Date(ms).toDateString() === new Date().toDateString() ? hhmm(ms) : new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' ' + hhmm(ms));

// "Saved 12:04 · autosaved 12:10 · 3 unsaved edits"
export function statusLine(i) {
  const parts = [i.savedAt ? tr('ws.sv.st_saved', { t: when(i.savedAt) }) : tr('ws.sv.st_never')];
  parts.push(i.autoOn ? (i.autoAt ? tr('ws.sv.st_auto', { t: hhmm(i.autoAt) }) : null) : tr('ws.sv.st_auto_off'));
  parts.push(i.unsaved ? (i.unsaved === 1 ? tr('ws.sv.st_unsaved1') : tr('ws.sv.st_unsaved', { n: i.unsaved })) : null);
  return parts.filter(Boolean).join(' · ');
}

// the same call as File > Save; an unsaved schedule goes through the Projects "Save to My projects" path. Shared with the canvas UnsavedBanner.
export async function saveSchedule(app, a) {
  const why = saveRefusal(app.project), pv = !a && app.projVals ? app.projVals() : null;
  if (why) { app.wsToast(why); return false; }
  if (a) { const c = await app.projSaveVersion(a.cutoff.id); if (c) app.wsToast(tr('ws.bar.saved', { name: a.project.code + ' · ' + c.label })); return !!c; }
  if (pv && pv.saveCurrent) { await pv.saveCurrent(); app.wsToast(tr('ws.sv.saved_new')); return true; }
  app.wsToast(tr('ws.bar.save_none')); return false;
}

export default function SaveBar({ app, q, a }) {
  const [, tick] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => { const h = setInterval(tick, 1000); return () => clearInterval(h); }, []); // the timeline and the save state are not React state
  if (!app.histSaveInfo) return null;
  const info = app.histSaveInfo(), line = statusLine(info);
  const pv = !a && app.projVals ? app.projVals() : null, canSave = !!a || !!(pv && pv.saveCurrent), why = saveRefusal(app.project); // E-01: an edition that cannot save (Free Viewer, over the cap) keeps Save focusable, aria-disabled, with the refusal as its reason
  const save = () => saveSchedule(app, a);
  const item = (key, label, hint, run, extra) => ({ type: 'item', key, label, hint, run, ...extra });
  const menu = (e) => {
    const r = e.currentTarget.parentElement.getBoundingClientRect(), tag = { save: 'ws.sv.k_save', auto: 'ws.sv.k_auto', restore: 'ws.sv.k_restore' };
    const recent = app.histRecent(10), notes = [info.tooLarge ? tr('ws.sv.m_big') : info.autoErr ? tr('ws.sv.m_err') : null].filter(Boolean);
    q.menu({
      x: r.left, flipX: r.left - 6, y: r.top, title: line,
      items: [
        item('now', tr('ws.sv.m_now'), tr('ws.sv.m_now_h'), save, why ? { locked: true, reason: why } : canSave ? null : { disabled: true, reason: tr('ws.bar.save_none') }),
        item('as', tr('ws.sv.m_as'), tr('ws.sv.m_as_h'), () => app.wsOpen('F05', { tab: 'saveas' })),
        { type: 'head', title: tr('ws.sv.m_recent') },
        ...(recent.length ? recent.map(b => item('r' + b.id, when(b.at) + ' · ' + tr(tag[b.kind]), b.edits ? tr('ws.sv.edits', { n: b.edits }) : '', () => app.histRestoreBackup(b.id)))
          : [item('none', tr('ws.sv.m_none'), '', null, { disabled: true })]),
        ...notes.map(n => ({ type: 'head', title: n })),
        item('auto', info.autoOn ? tr('ws.sv.m_auto_on', { n: info.autoMax }) : tr('ws.sv.m_auto_off'), info.autoOn ? '' : tr('ws.sv.m_auto_off_h'), () => app.histSetPrefs({ autoSave: !info.autoOn }), { on: info.autoOn }),
        item('open', tr('ws.sv.m_open'), '', () => app.wsOpen('F05')),
      ],
    });
  };
  return (
    <span className="sv" data-testid="wq-save-wrap">
      <UndoMenu app={app} strip tid="wq-undo" />
      <span className="split sv-split" style={{ position: 'relative' }}>
        <button type="button" className="btn ghost" data-testid="wq-save" disabled={!canSave} aria-disabled={why ? 'true' : undefined} title={why || ((a ? tr('ws.sv.save_t') : tr('ws.sv.save_new_t')) + ' · ' + line)} onClick={save}>
          <G n={why ? 'lock' : 'save'} s={14} /><span className="lbl">{tr('ws.sv.save')}</span>{info.unsaved ? <i className="sv-dot" data-testid="wq-save-dot" aria-hidden="true" /> : null}
        </button>
        <button type="button" className="btn ghost" data-testid="wq-save-caret" aria-haspopup="menu" title={tr('ws.sv.menu_t')} aria-label={tr('ws.sv.menu_t')} onClick={menu}><G n="chevd" s={11} /></button>
      </span>
      <span className="sv-st" data-testid="wq-save-status" role="status" title={line}>{line}</span>
    </span>
  );
}
