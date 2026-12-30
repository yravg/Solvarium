// UI-SAVE-UNDO: the always-visible Undo and Save buttons at the foot of the right rail, above Changes.
import React from 'react';
import { saveNewProject } from './saveResult.ts';
import { tr } from '../../i18n/index.ts';
import { G } from '../shell/glyphs.jsx';
import { canEditNow } from '../logic/appOps.js';
import { useRole } from '../../projects/role.ts';
import UndoMenu from '../../views/UndoMenu.tsx';
import { saveRefusal } from '../logic/editions.js';
import { saveStatusLine as statusLine, when } from '../logic/saveStatus.ts';

const Glyph = G as (props: { n: string; s?: number; style?: React.CSSProperties; cls?: string }) => React.ReactElement | null;

export interface SaveBarProps {
  app: Record<string, any>;
  q: Record<string, any>;
  a: Record<string, any> | null;
}

export async function saveSchedule(app: Record<string, any>, a: Record<string, any> | null): Promise<boolean> {
  if (!canEditNow(app)) return false;
  const why = saveRefusal(app.project), pv = !a && app.projVals ? app.projVals() : null;
  if (why) { app.wsToast(why); return false; }
  if (a) { const c = await app.projSaveVersion(a.cutoff.id); if (c) app.wsToast(tr('ws.bar.saved', { name: a.project.code + ' · ' + c.label })); return !!c; }
  if (pv && pv.saveCurrent) return saveNewProject(pv, () => app.wsToast(tr('ws.sv.saved_new')));
  app.wsToast(tr('ws.bar.save_none')); return false;
}

export default function SaveBar({ app, q, a }: SaveBarProps) {
  const [, tick] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => { const h = setInterval(tick, 1000); return () => clearInterval(h); }, []);
  const role = useRole();
  if (role === 'viewer' || !canEditNow(app) || !app.histSaveInfo) return null;
  const info = app.histSaveInfo(), line = statusLine(info);
  const pv = !a && app.projVals ? app.projVals() : null, canSave = !!a || !!(pv && pv.saveCurrent), why = saveRefusal(app.project);
  const save = () => saveSchedule(app, a);
  const item = (key: string, label: string, hint: string, run: (() => void) | null, extra?: Record<string, any> | null) => ({ type: 'item', key, label, hint, run, ...extra });
  const menu = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const tag: Record<string, string> = { save: 'ws.sv.k_save', auto: 'ws.sv.k_auto', restore: 'ws.sv.k_restore' };
    const recent: any[] = app.histRecent(10), notes = [info.tooLarge ? tr('ws.sv.m_big') : info.autoErr ? tr('ws.sv.m_err') : null].filter(Boolean);
    q.menu({
      x: r.left, flipX: r.left - 6, y: r.top, title: line,
      items: [
        item('now', tr('ws.sv.m_now'), tr(a ? 'ws.pj.save_in_place' : 'ws.rvux.open_save'), save, why ? { locked: true, reason: why } : canSave ? null : { disabled: true, reason: tr('ws.bar.save_none') }),
        item('as', tr('ws.sv.m_as'), tr('ws.sv.m_as_h'), () => app.wsOpen('F05', { tab: 'saveas' })),
        { type: 'head', title: tr('ws.sv.m_recent') },
        ...(recent.length ? recent.map((b: any) => item('r' + b.id, when(b.at) + ' · ' + tr(tag[b.kind]), b.edits ? tr('ws.sv.edits', { n: b.edits }) : '', () => app.histRestoreBackup(b.id)))
          : [item('none', tr('ws.sv.m_none'), '', null, { disabled: true })]),
        ...notes.map((n: any) => ({ type: 'head', title: n })),
        item('auto', info.autoOn ? tr('ws.sv.m_auto_on', { n: info.autoMax }) : tr('ws.sv.m_auto_off'), info.autoOn ? '' : tr('ws.sv.m_auto_off_h'), () => app.histSetPrefs({ autoSave: !info.autoOn }), { on: info.autoOn }),
        item('open', tr('ws.sv.m_open'), '', () => app.wsOpen('F05')),
      ],
    });
  };
  return (
    <span className="sv" data-testid="wq-save-wrap">
      <UndoMenu app={app as any} strip tid="wq-undo" />
      <span className="split sv-split" style={{ position: 'relative' }}>
        <button type="button" className="btn ghost" data-testid="wq-save" disabled={!canSave} aria-disabled={why ? 'true' : undefined} title={(why || ((a ? tr('ws.pj.save_in_place') : tr('ws.rvux.open_save')) + ' · ' + line))} aria-label={(why || ((a ? tr('ws.pj.save_in_place') : tr('ws.rvux.open_save')) + ' · ' + line))} onClick={save}>
          <Glyph n={why ? 'lock' : 'save'} s={14} /><span className="lbl">{tr('ws.sv.save')}</span>{info.unsaved ? <i className="sv-dot" data-testid="wq-save-dot" aria-hidden="true" /> : null}
        </button>
        <button type="button" className="btn ghost" data-testid="wq-save-caret" aria-haspopup="menu" title={tr('ws.sv.menu_t')} aria-label={tr('ws.sv.menu_t')} onClick={menu}><Glyph n="chevd" s={11} /></button>
      </span>
      <span className="sv-st" data-testid="wq-save-status" role="status" title={info.savedAt || info.stored ? line : tr('ws.sv.st_never_tip')}>{line}</span>
    </span>
  );
}
