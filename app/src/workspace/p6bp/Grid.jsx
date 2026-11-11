// Shared bottom-panel grid (P6BP W3). Header sort, row pick, in-cell editors.
// Column choice is per user and per grid (api.prefs 'P6BP'). W1's ColumnChooser is not on this branch;
// this dialog is the chooser until that wave is on main.
import React, { useState } from 'react';
import { addStrings } from '../../i18n/index.js';
import pack from '../../i18n/ws/p6bp3.js';
import { gridCatalogue, loadGridColumns, saveGridColumns, columnGroups, unavailableColumns, columnById } from './catalogue.js';
import { keyActivate } from '../../util/keyActivate.js';

addStrings(pack);

const box = { border: '1px solid var(--line)', background: 'var(--panel)', color: 'var(--text)', borderRadius: 8 };
const cell = { padding: '3px 6px', borderBottom: '1px solid var(--line)', font: '12px var(--font-sans)', textAlign: 'left', whiteSpace: 'nowrap' };

function cmp(a, b) {
  const na = a == null || a === '', nb = b == null || b === '';
  if (na || nb) return na === nb ? 0 : na ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' || typeof b === 'boolean') return (a ? 1 : 0) - (b ? 1 : 0);
  return String(a).localeCompare(String(b));
}

function Editor({ col, field, value, readOnly, label, stored, onCommit }) {
  const type = (field && field.type) || col.type;
  if (type === 'checkbox') {
    return <input type="checkbox" aria-label={label} checked={!!value} disabled={readOnly} onChange={e => onCommit(e.target.checked)} />;
  }
  if (type === 'combo' || type === 'picker') {
    const opts = (field && field.options) || [];
    return (
      <select aria-label={label} disabled={readOnly} value={value == null ? '' : String(value)} onChange={e => onCommit(e.target.value)}>
        <option value="">{''}</option>
        {opts.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    );
  }
  const date = type === 'date';
  const shown = value == null ? '' : String(value);
  return (
    <input
      aria-label={label}
      title={shown === '#VALUE' ? shown : date ? stored : undefined}
      type={date && /^\d{4}-\d{2}-\d{2}$/.test(shown) ? 'date' : (type === 'number' || date) && shown !== '#VALUE' ? 'number' : 'text'}
      step={type === 'number' || date ? 'any' : undefined}
      disabled={readOnly}
      defaultValue={shown}
      key={shown}
      onBlur={e => { if (!readOnly && e.target.value !== shown) onCommit(e.target.value); }}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    />
  );
}

export default function Grid({ api, gridId, prefKey, menuKey, rows, fields, picked, onPick, disabled, testId, onContext }) {
  const t = api.t;
  const cat = gridCatalogue(gridId);
  const key = prefKey || gridId;
  const prefs = api.prefs('P6BP');
  const [rev, setRev] = useState(0);
  const [sort, setSort] = useState(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState([]);
  const [capId, setCapId] = useState('');
  const [capText, setCapText] = useState('');
  void rev;
  const ids = loadGridColumns(prefs, gridId, key);
  const caps = prefs.get(key + ':cap', {}) || {};
  const widths = prefs.get(key + ':w', {}) || {};
  const titleOf = (c) => (caps[c.id] || c.caption);
  const cols = ids.map(id => columnById(gridId, id)).filter(Boolean);
  const valueOf = (row, c) => {
    const f = fields && fields[c.id];
    return f && f.get ? f.get(row) : row[c.id];
  };
  const shown = rows.slice();
  if (sort) shown.sort((a, b) => cmp(valueOf(a, columnById(gridId, sort.id) || { id: sort.id }), valueOf(b, columnById(gridId, sort.id) || { id: sort.id })) * (sort.dir === 'desc' ? -1 : 1));
  const name = t(menuKey || ('ws.p6bp3.grid_' + gridId));

  const apply = () => {
    saveGridColumns(prefs, gridId, draft, key);
    if (cat && cat.editColumn && capId) {
      const next = { ...caps, [capId]: capText };
      prefs.set(key + ':cap', next);
    }
    setRev(n => n + 1);
    setOpen(false);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 4 }}>
        <button type="button" className="btn sm" onClick={() => { setDraft(ids.slice()); setCapId(ids[0] || ''); setCapText(caps[ids[0]] || ''); setOpen(true); }}>{t('ws.p6bp3.customize', { name })}</button>
      </div>
      <div style={{ overflow: 'auto' }}>
        <table data-testid={testId} onContextMenu={onContext ? (e) => { e.preventDefault(); onContext(); } : undefined} style={{ borderCollapse: 'collapse', width: '100%', ...box }}>
          <thead>
            <tr>
              {cols.map(c => (
                <th key={c.id} scope="col" aria-sort={sort && sort.id === c.id ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} style={{ ...cell, ...(widths[c.id] != null ? { width: widths[c.id] } : {}) }}>
                  <button type="button" className="btn sm" aria-label={t('ws.p6bp3.sort', { name: titleOf(c) })} onClick={() => setSort(s => (s && s.id === c.id && s.dir === 'asc' ? { id: c.id, dir: 'desc' } : { id: c.id, dir: 'asc' }))}>{titleOf(c)}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 ? <tr><td style={cell} colSpan={Math.max(1, cols.length)}>{t('ws.p6bp3.empty')}</td></tr> : null}
            {shown.map((row, n) => (
              <tr key={row.key != null ? row.key : n} aria-selected={picked === row.key} tabIndex={0} onClick={() => onPick && onPick(row.key)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick && onPick(row.key); } }} style={{ background: picked === row.key ? 'var(--accent-soft)' : 'transparent' }}>
                {cols.map(c => {
                  const f = fields && fields[c.id];
                  const readOnly = disabled || !f || !f.set || (f.lock && f.lock(row));
                  return (
                    <td key={c.id} style={cell}>
                      <Editor col={c} field={f} value={valueOf(row, c)} readOnly={readOnly} label={titleOf(c)} stored={t('ws.p6bp3.stored')} onCommit={v => f && f.set && f.set(row, v)} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open ? (
        <div role="dialog" aria-modal="true" aria-label={t('ws.p6bp3.customize', { name })} style={{ ...box, marginTop: 8, padding: 8 }}>
          <div style={{ font: '600 12px var(--font-sans)', marginBottom: 6 }}>{t('ws.p6bp3.cols_title')}</div>
          {columnGroups(gridId).map(g => (
            <fieldset key={g.group} style={{ border: '1px solid var(--line)', marginBottom: 6 }}>
              <legend>{g.group}</legend>
              {g.columns.map(c => (
                <label key={c.id} style={{ display: 'flex', gap: 6, font: '12px var(--font-sans)' }}>
                  <input type="checkbox" checked={draft.includes(c.id)} aria-label={c.caption} onChange={() => setDraft(d => (d.includes(c.id) ? d.filter(x => x !== c.id) : d.concat(c.id)))} />
                  <span>{c.caption}</span>
                </label>
              ))}
            </fieldset>
          ))}
          {unavailableColumns(gridId).map(c => (
            <label key={c.id} style={{ display: 'flex', gap: 6, font: '12px var(--font-sans)', color: 'var(--muted)' }}>
              <input type="checkbox" disabled aria-label={c.caption} />
              <span>{c.caption}</span>
              <span>{t('ws.p6bp3.na')}</span>
            </label>
          ))}
          <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'center' }}>
            <button type="button" className="btn sm" disabled={!cat || !cat.editColumn}>{t('ws.p6bp3.edit_col')}</button>
            {cat && cat.editColumn ? (
              <>
                <select aria-label={t('ws.p6bp3.edit_col')} value={capId} onChange={e => { const id = e.target.value; setCapId(id); const col = columnById(gridId, id); setCapText((id && caps[id]) || (col && col.caption) || ''); }}>
                  {draft.map(id => { const col = columnById(gridId, id); return <option key={id} value={id}>{col ? col.caption : id}</option>; })}
                </select>
                <input aria-label={t('ws.p6bp3.col_title')} value={capText} onChange={e => setCapText(e.target.value)} />
              </>
            ) : null}
            <button type="button" className="btn sm" onClick={apply}>{t('ws.p6bp3.apply')}</button>
            <button type="button" className="btn sm" onClick={() => setOpen(false)}>{t('ws.p6bp3.close')}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
