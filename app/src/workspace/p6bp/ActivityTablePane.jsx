import '../../views/nativeScheduleTheme.css';
import React, { useState, useMemo } from 'react';
import { selectedIds } from '../shell/adapter.js';
import { tr, addStrings } from '../../i18n/index.js';
import w3b from '../../i18n/ws/p6Wave3b.json' with { type: 'json' };

addStrings(w3b);

export default function ActivityTablePane({ app, title }) {
  const heading = title || tr('ws.w3b.act_table_v2');
  const project = (app && app.project) || { activities: [] };
  const api = app && app.wsApi ? app.wsApi() : null;
  const locked = api && api.role && api.role() === 'viewer';
  const sel = selectedIds(app);
  const [filterText, setFilterText] = useState('');
  const [sortBy, setSortBy] = useState('id');
  const [showCols, setShowCols] = useState({ wbs: true, status: true, pct: true });

  const cpm = useMemo(() => {
    try { return api && api.cpm ? api.cpm() : {}; } catch { return {}; }
  }, [api, project]);

  const rows = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = (project.activities || []).filter((a) => !q || String(a.id).toLowerCase().includes(q) || String(a.name || '').toLowerCase().includes(q) || String(a.wbs || '').toLowerCase().includes(q));
    return [...list].sort((a, b) => {
      if (sortBy === 'name') return String(a.name || '').localeCompare(String(b.name || ''));
      if (sortBy === 'dur') return Number(b.dur || 0) - Number(a.dur || 0);
      if (sortBy === 'tf') return Number((cpm.TF && cpm.TF[a.id]) ?? 0) - Number((cpm.TF && cpm.TF[b.id]) ?? 0);
      return String(a.id).localeCompare(String(b.id));
    });
  }, [project, filterText, sortBy, cpm]);

  const editField = (actId, field, value) => {
    if (locked || !api || !api.commit) return;
    const next = {
      ...project,
      activities: (project.activities || []).map((a) => (
        String(a.id) === String(actId) ? { ...a, [field]: value } : a
      )),
    };
    api.commit(next, `Edit ${actId} ${field}`);
  };

  return (
    <div className="p6w3-pane native-schedule" data-testid="p6bp-table-pane" style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0, overflow: 'hidden', background: 'var(--surface)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' }}>
        <strong style={{ color: 'var(--text)' }}>{heading}</strong>
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder={tr('ws.w3b.filter_v2')}
          aria-label={tr('ws.w3b.filter_v2_aria')}
          data-testid="p6bp-table-filter"
          style={{ minWidth: 120 }}
        />
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label={tr('ws.w3b.sort_v2_aria')} data-testid="p6bp-table-sort">
          <option value="id">{tr('ws.w3b.sort_id')}</option>
          <option value="name">{tr('ws.w3b.sort_name')}</option>
          <option value="dur">{tr('ws.w3b.sort_dur')}</option>
          <option value="tf">{tr('ws.w3b.sort_tf')}</option>
        </select>
        {['wbs', 'status', 'pct'].map((col) => (
          <label key={col} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: 'var(--text-2)' }}>
            <input type="checkbox" checked={!!showCols[col]} onChange={(e) => setShowCols((s) => ({ ...s, [col]: e.target.checked }))} />
            {col.toUpperCase()}
          </label>
        ))}
        <span style={{ marginLeft: 'auto', color: 'var(--muted)' }} data-testid="p6bp-table-count">{tr('ws.w3b.rows_count', { n: rows.length })}</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        <table className="ws-bp-table" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th>{tr('ws.w3b.col_id')}</th>
              <th>{tr('ws.w3b.col_name')}</th>
              <th>{tr('ws.w3b.col_dur_d')}</th>
              {showCols.wbs ? <th>{tr('ws.w3b.wbs')}</th> : null}
              {showCols.status ? <th>{tr('ws.w3b.col_status')}</th> : null}
              {showCols.pct ? <th>%</th> : null}
              <th>TF</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 200).map((a) => {
              const isSel = sel.includes(String(a.id));
              const tf = cpm && cpm.TF && Number.isFinite(cpm.TF[a.id]) ? cpm.TF[a.id] : 0;
              return (
                <tr
                  key={a.id}
                  data-selected={isSel || undefined}
                  data-testid={'p6bp-table-row-' + a.id}
                  onClick={() => api && api.select && api.select([String(a.id)])}
                  style={{ background: isSel ? 'var(--track)' : undefined }}
                >
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{a.id}</td>
                  <td>
                    <input
                      type="text"
                      defaultValue={a.name || ''}
                      disabled={locked}
                      aria-label={`Name ${a.id}`}
                      data-testid={'p6bp-edit-name-' + a.id}
                      onBlur={(e) => { if (e.target.value !== (a.name || '')) editField(a.id, 'name', e.target.value); }}
                      style={{ width: '100%', minWidth: 80, background: 'transparent', border: '1px solid transparent', color: 'var(--text)' }}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      defaultValue={Number(a.dur || 0)}
                      disabled={locked}
                      aria-label={`Duration ${a.id}`}
                      data-testid={'p6bp-edit-dur-' + a.id}
                      onBlur={(e) => { const v = Math.max(0, Number(e.target.value) || 0); if (v !== Number(a.dur || 0)) editField(a.id, 'dur', v); }}
                      style={{ width: 56, fontFamily: 'var(--font-mono)', background: 'transparent', border: '1px solid var(--line)', color: 'var(--text)' }}
                    />
                  </td>
                  {showCols.wbs ? <td style={{ fontFamily: 'var(--font-mono)' }}>{a.wbs || '—'}</td> : null}
                  {showCols.status ? <td>{a.status || tr('ws.w3b.not_started')}</td> : null}
                  {showCols.pct ? <td style={{ fontFamily: 'var(--font-mono)' }}>{Number(a.pct ?? 0)}%</td> : null}
                  <td style={{ fontFamily: 'var(--font-mono)', color: tf <= 0 ? 'var(--bad-ink)' : 'var(--text)' }}>{tf}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
