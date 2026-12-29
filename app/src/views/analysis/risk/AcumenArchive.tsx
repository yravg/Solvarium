import { Select } from '../../../design/ui';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../../../i18n/index.js';
import { parseXER } from '../../../io/xer.js';
import { projectSelection } from '../../../io/schedOptions.js';

export interface AcumenArchiveProps {
  archive: Record<string, any>;
  xer?: string | null;
  close: () => void;
  apply: (project: Record<string, any>, kind: 'unc' | 'register') => void;
}

const date = (v: number): string => Number.isFinite(v) && Math.abs(v) < 8640000000000000 ? new Date(v).toISOString().slice(0, 10) : tr('ws.fuse.na');
const line: CSSProperties = { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 };
const cell: CSSProperties = { padding: '5px 9px', textAlign: 'left', borderBottom: '1px solid var(--line)', overflowWrap: 'anywhere' };
export default function AcumenArchive({ archive, xer, close, apply }: AcumenArchiveProps): ReactElement {
  const dialog = useRef<HTMLDialogElement | null>(null);
  const [index, select] = useState(0), [query, filter] = useState(''), [page, turn] = useState(0);
  useEffect(() => { const el = dialog.current; if (!el) return; el.showModal(); return () => el.close(); }, []);
  const p = archive.projects?.[index];
  const ids = useMemo<Set<string>>(() => {
    if (!xer || !p) return new Set();
    const parsed = parseXER(xer), { proj } = projectSelection(parsed);
    const unique = new Set<string>(), duplicate = new Set<string>();
    for (const row of parsed.tables.TASK?.rows || []) if (row.proj_id === proj?.proj_id) {
      if (unique.has(row.task_code)) duplicate.add(row.task_code);
      unique.add(row.task_code);
    }
    for (const id of duplicate) unique.delete(id);
    return unique;
  }, [xer, p]);
  const unmatched = (values: string[]): number => new Set(values.filter(id => !ids.has(id))).size;
  const uncMissing = unmatched((p?.unc?.rows || []).map((r: { id: string }) => r.id));
  const regMissing = unmatched((p?.register?.links || []).map((r: { act: string }) => r.act));
  const [events, showEvents] = useState(false);
  const rows: any[] = useMemo(() => {
    if (p) return (events ? p.register.events : p.rows).filter((r: { id: string; name?: string }) => !query || (r.id + ' ' + r.name).toLowerCase().includes(query.toLowerCase()));
    return archive.order;
  }, [p, query, archive, events]);
  const headers = events ? [tr('ws.fuse.col_id'), tr('ws.acr.c_name'), tr('ws.acr.tab_mappings')] : p ? [tr('ws.fuse.col_id'), tr('ws.fuse.col_desc'), tr('ws.acr.finish'), 'P50', 'P80'] : ['#', tr('ws.acr.iterations'), tr('ws.acr.criticality')];
  return createPortal(<dialog ref={dialog} aria-label={archive.name} onCancel={close} data-testid="acu-archive" style={{ color: 'var(--text)', background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, width: 'min(920px, 94vw)', maxHeight: '88vh', padding: 16 }}>
    <div style={{ display: 'grid', gap: 12, fontSize: 12 }}>
      <div style={line}><b style={{ flex: 1, overflowWrap: 'anywhere' }}>{archive.name}</b><button type="button" className="btn sm" onClick={close}>{tr('ws.dk.close')}</button></div>
      {p && <Select aria-label={tr('ws.fuse.col_project')} value={index} onChange={(e: ChangeEvent<HTMLSelectElement>) => { select(+e.target.value); showEvents(false); filter(''); turn(0); }}>{archive.projects.map((v: { name: string }, i: number) => <option key={i} value={i}>{v.name}</option>)}</Select>}
      <div style={line} data-testid="acu-archive-counts"><b>{tr('ws.acr.g_activities')}: {p ? p.rows.length : archive.activities}</b><span>{tr('ws.acr.iterations')}: {p ? p.iterations : archive.iterations}</span>
        {p && <><span>{tr('ws.fuse.views')}: {archive.groups.length}</span><span>{tr('ws.acr.v_register')}: {p.register?.events.length || 0}</span><span>{tr('ws.acr.tab_mappings')}: {p.register?.links.length || 0}</span><span>{tr('ws.acr.t_uncertainty')}: {p.unc?.rows.length || 0}</span></>}
      </div>
      {p ? <><div style={line}><b>{tr('ws.acr.finish')} · P50 {date(p.p50)} · P80 {date(p.p80)}</b><input className="cell" aria-label={tr('ws.fuse.col_desc')} placeholder={tr('ws.fuse.col_id') + ' / ' + tr('ws.fuse.col_desc')} value={query} onChange={e => { filter(e.target.value); turn(0); }} /></div>
        <div>{tr('ws.fuse.archive', { n: p.skipped, m: uncMissing + regMissing })}</div>
        {p.register && <div style={line}>{[false, true].map(on => <button key={String(on)} className={'btn sm' + (events === on ? ' primary' : ' ghost')} aria-pressed={events === on} onClick={() => { showEvents(on); turn(0); filter(''); }}>{tr(on ? 'ws.acr.v_register' : 'ws.acr.g_activities')}</button>)}</div>}</> : <div>{tr('ws.fuse.sidecar', { n: archive.driving })}</div>}
      <div style={{ overflow: 'auto', maxHeight: '42vh' }}><table style={{ borderCollapse: 'collapse', width: '100%' }}><thead><tr>{headers.map(h => <th key={h} style={{ ...cell, position: 'sticky', top: 0, background: 'var(--panel)' }}>{h}</th>)}</tr></thead>
        <tbody>{Array.from(rows.slice(page * 50, page * 50 + 50)).map((r, i) => <tr key={i}>{(events ? [String(r.id), String(r.name ?? ''), p.register.links.filter((l: { risk: string }) => l.risk === r.id).length] : p ? [r.id, r.name, date(r.finish), date(r.p50), date(r.p80)] : [r, archive.critical[r], (100 * archive.critical[r] / archive.iterations).toFixed(2) + '%']).map((v, j) => <td key={j} style={cell}>{v}</td>)}</tr>)}</tbody>
      </table></div>
      <div style={line}><button className="btn sm" disabled={!page} onClick={() => turn(page - 1)}>‹</button><span>{page + 1} / {Math.max(1, Math.ceil(rows.length / 50))}</span><button className="btn sm" disabled={(page + 1) * 50 >= rows.length} onClick={() => turn(page + 1)}>›</button>
        {p && (p.register || p.unc) && !xer && <span>{tr('risk.acu_needs_xer')}</span>}
        {p?.unc && <button className="btn primary sm" style={{ marginLeft: 'auto' }} disabled={!xer || !!uncMissing || !!p.uncSkipped} data-testid="acu-apply" onClick={() => apply(p, 'unc')}>{tr('ws.fuse.replace')} · {tr('ws.acr.t_uncertainty')}</button>}
        {p?.register && <button className="btn sm" disabled={!xer || !!regMissing || !!p.registerSkipped} data-testid="acu-apply-register" onClick={() => apply(p, 'register')}>{tr('ws.fuse.replace')} · {tr('ws.acr.v_register')}</button>}
      </div>
    </div>
  </dialog>, document.body);
}
