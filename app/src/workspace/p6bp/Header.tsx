// Activity tab header: previous / next in the Gantt table's visible order, id and name (one undo step), project short name.
import React, { useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { selectedIds } from '../shell/adapter.js';
import { visibleRows } from '../quick/rowDom.ts';
import { editActivity } from '../logic/inspector.js';
import { headerLocked, neighborActivity, projectShort } from './tabs.ts';
import { bestEffort } from '../../util/safe.ts';

export interface P6BpHeaderProps {
  app: Record<string, any>;
}

const ERR: Record<string, string> = { name: 'ws.p6bp.err_name', id: 'ws.p6bp.err_id', id_dup: 'ws.p6bp.err_id_dup', id_long: 'ws.p6bp.err_id_long' };

function orderOf(app: Record<string, any>): Array<{ aid: string; isAct: boolean }> {
  const dom = visibleRows();
  if (dom.length) return dom.map((r: any) => ({ aid: r.id, isAct: true }));
  return ((app.project && app.project.activities) || []).map((a: any) => ({ aid: a.id, isAct: true }));
}

export default function Header({ app }: P6BpHeaderProps) {
  const ids = selectedIds(app);
  const locked = headerLocked(app.project, ids);
  let viewer = false;
  try { viewer = app.wsApi().role() === 'viewer'; } catch (e) { bestEffort('the shell api is not on every host')(e); }
  const act = locked ? null : app.project.activities.find((a: any) => a.id === ids[0]);
  const [draft, setDraft] = useState<{ field: string; for: string; value: string } | null>(null);
  const [err, setErr] = useState('');
  const id: string = act ? act.id : '';
  const name: string = act ? (act.name || '') : '';
  const showId = draft && draft.field === 'id' && draft.for === id ? draft.value : (locked ? '' : id);
  const showName = draft && draft.field === 'name' && draft.for === id ? draft.value : (locked ? '' : name);
  const rows = orderOf(app);
  const prev = act ? neighborActivity(rows, act.id, -1) : null;
  const next = act ? neighborActivity(rows, act.id, 1) : null;
  const go = (nid: string | null) => { if (nid) app.setState({ selection: nid }); };
  const commit = (field: string, raw: string) => {
    setDraft(null);
    if (locked || viewer || !act) return;
    const r = editActivity(app.project, act.id, field, raw);
    if (!r.ok) { setErr(ERR[r.error || ''] || 'ws.p6bp.err_save'); setDraft({ field, for: act.id, value: raw }); return; }
    setErr('');
    if (r.same) return;
    let saved = { ok: false };
    try { saved = app.wsApi().commit(r.project, r.label) || { ok: false }; } catch { saved = { ok: false }; }
    if (!saved.ok) { setErr('ws.p6bp.err_save'); return; }
    if (field === 'id') app.setState({ selection: String(raw).trim() });
  };
  const box = (field: string, label: string, value: string, readOnly: boolean) => (
    <label className="p6bp-field">
      <span>{tr(label)}</span>
      <input value={value} disabled={locked || viewer || readOnly} readOnly={readOnly} aria-label={tr(label)} data-testid={'p6bp-' + field}
        onChange={e => { if (!readOnly) { setDraft({ field, for: id, value: e.target.value }); setErr(''); } }}
        onBlur={e => { if (!readOnly) commit(field, e.target.value); }}
        onKeyDown={e => { if (e.key === 'Enter' && !readOnly) { e.preventDefault(); e.currentTarget.blur(); } }} />
    </label>
  );
  return (
    <div className="p6bp-head" data-testid="p6bp-head" data-locked={locked ? '1' : '0'}>
      <button type="button" className="btn sm" data-testid="p6bp-prev" disabled={locked || !prev} onClick={() => go(prev)}>{tr('ws.p6bp.prev')}</button>
      <button type="button" className="btn sm" data-testid="p6bp-next" disabled={locked || !next} onClick={() => go(next)}>{tr('ws.p6bp.next')}</button>
      {box('id', 'ws.p6bp.act_id', showId, false)}
      {box('name', 'ws.p6bp.act_name', showName, false)}
      {box('project', 'ws.p6bp.project', locked ? '' : projectShort(app.project), true)}
      {err ? <span className="p6bp-err" role="alert" data-testid="p6bp-err">{tr(err)}</span> : null}
    </div>
  );
}
