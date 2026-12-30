// G41: milestones on the elements selected in the 3D view or the explorer. The overview is bim/milestones.js.
// Add stores the milestone (one undo, no schedule change). Lock writes Finish On or Before through api.commit
// (one undo; Spider sync is that path). A row selects its elements, so the 3D view highlights them the same way as a selection set.
import React, { useMemo } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { tr } from '../../i18n/index.js';
import { isoOf } from '../logic/projectProps.ts';
import { linksOf } from '../../bim/links.ts';
import { elementMilestones, addMilestone, lockMilestone, unlockMilestone } from '../../bim/milestones.ts';

const same = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

interface BimMilestoneRow {
  id: string;
  elements: string[];
  activities: string[];
  open: string[];
  day: number | null;
  late: number;
  locked: boolean;
}

export interface BimMilestonesProps {
  api: {
    project: () => unknown;
    role?: () => string;
    app?: { state?: { startDate?: string } };
    setExt: (id: string, next: unknown, label?: string) => { ok?: boolean; error?: string } | null | undefined;
    commit: (project: unknown, label?: string) => { ok?: boolean; error?: string } | null | undefined;
  };
  index: unknown;
  selected: string[];
  onSelect?: (ids: string[]) => void;
  onMsg?: (msg: string) => void;
}

export default function BimMilestones({ api, index, selected, onSelect, onMsg }: BimMilestonesProps) {
  const p = api.project();
  const viewer = api.role && api.role() === 'viewer';
  const start = (api.app && api.app.state && api.app.state.startDate) || '';
  const view = useMemo<{ byId: Map<string, unknown>; rows: BimMilestoneRow[] } | null>(() => {
    if (!p || !index) return null;
    const byId = linksOf(p, index).byId as Map<string, unknown>;
    return { byId, rows: elementMilestones(p, byId) as BimMilestoneRow[] };
  }, [p, index]);
  if (!index) return <div className="bim-ms" data-testid="bim-ms"><p className="bim-note" data-testid="bim-ms-nomodel">{tr('ws.bim.ms_nomodel')}</p></div>;

  const why = !p ? tr('ws.bim.ms_noproj') : viewer ? tr('ws.bim.ms_viewer') : !selected.length ? tr('ws.bim.ms_need_sel') : '';
  const rows = view ? view.rows : [];
  const openSel = view ? selected.filter((id) => !view.byId.has(id)) : [];
  const dateOf = (day: number | null) => (day == null ? '' : (isoOf(day > 0 ? day - 1 : day, start) || String(day)));
  const say = (t?: string) => { if (onMsg && t) onMsg(t); };
  const add = () => {
    const r = addMilestone(p, selected) as { project: { ext: { F187: unknown } } };
    const saved = api.setExt('F187', r.project.ext.F187, tr('ws.bim.ms_add_l'));
    if (saved && saved.ok === false) { say(saved.error); return; }
    say(tr(openSel.length ? 'ws.bim.ms_added_open' : 'ws.bim.ms_added', { n: selected.length }));
  };
  const toggle = (row: BimMilestoneRow) => {
    if (!view) return;
    const r = (row.locked ? unlockMilestone(p, row.id) : lockMilestone(p, view.byId, row.id)) as { ok: boolean; project?: unknown };
    if (!r.ok) { say(tr(row.day == null ? 'ws.bim.ms_open' : 'ws.bim.ms_full')); return; }
    const saved = api.commit(r.project, tr(row.locked ? 'ws.bim.ms_unlock_l' : 'ws.bim.ms_lock_l'));
    if (saved && saved.ok === false) say(saved.error);
  };
  const pick = (row: BimMilestoneRow) => { if (onSelect) onSelect(row.elements); };

  return (
    <div className="bim-ms" data-testid="bim-ms">
      <div className="bim-be-tools" role="toolbar" aria-label={tr('ws.bim.ms_title')}>
        <button type="button" className="bim-ib wide" data-testid="bim-ms-add" aria-disabled={why ? 'true' : undefined} title={why || tr('ws.bim.ms_add')} onClick={why ? undefined : add}>{tr('ws.bim.ms_add')}</button>
      </div>
      {openSel.length ? <p className="bim-warn" data-testid="bim-ms-warn">{tr('ws.bim.ms_open')}</p> : null}
      {!rows.length ? <p className="bim-note" data-testid="bim-ms-none">{tr('ws.bim.ms_none')}</p> : (
        <div className="bim-se-list">
          <table className="bim-se-t">
            <thead><tr><th>{tr('ws.bim.ms_el')}</th><th>{tr('ws.bim.ms_act')}</th><th>{tr('ws.bim.ms_date')}</th><th>{tr('ws.bim.ms_lock')}</th><th>{tr('ws.bim.ms_state')}</th></tr></thead>
            <tbody>
              {rows.map((row) => {
                const off = !!why || (!row.locked && row.day == null);
                return (
                  <tr key={row.id} data-testid={'bim-ms-row-' + row.id} aria-selected={same(row.elements, selected)} tabIndex={0} onClick={() => pick(row)} onKeyDown={(e: ReactKeyboardEvent<HTMLTableRowElement>) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(row); } }}>
                    <td>{tr('ws.bim.ms_n_el', { n: row.elements.length })}</td>
                    <td>{row.activities.length ? row.activities.join(', ') : tr('ws.bim.ms_open')}{row.open.length && row.activities.length ? <span className="bim-warn" data-testid={'bim-ms-open-' + row.id}>{tr('ws.bim.ms_open')}</span> : null}</td>
                    <td className={row.late > 0 ? 'bim-ms-late' : undefined} data-testid={'bim-ms-date-' + row.id}>{dateOf(row.day) || tr('ws.bim.ms_nodate')}</td>
                    <td><input type="checkbox" data-testid={'bim-ms-lock-' + row.id} checked={row.locked} disabled={off} aria-label={tr('ws.bim.ms_lock')} title={why || (row.locked ? tr('ws.bim.ms_unlock_l') : row.day == null ? tr('ws.bim.ms_open') : tr('ws.bim.ms_lock_l'))} onClick={(e: ReactMouseEvent<HTMLInputElement>) => e.stopPropagation()} onChange={() => toggle(row)} /></td>
                    <td>{row.late > 0 ? <span className="bim-ms-late" data-testid={'bim-ms-late-' + row.id}>{tr('ws.bim.ms_late', { n: row.late })}</span> : row.locked ? tr('ws.bim.ms_ontime') : tr('ws.bim.ms_report')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
