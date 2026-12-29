// Shared bottom-panel grid (P6BP W3). Header sort, row pick, in-cell editors.
import React, { useState } from 'react';
import type { CSSProperties } from 'react';
import { addStrings } from '../../i18n/index.ts';
import pack from '../../i18n/ws/p6bp3.json' with { type: 'json' };
import { gridCatalogue, loadGridColumns, saveGridColumns, columnGroups, unavailableColumns, columnById } from './catalogue.ts';
import type { GridColumn } from './catalogue.ts';

addStrings(pack);

export interface GridFieldSpec {
  type?: string;
  options?: Array<{ value: string; label: string }>;
  get?: (row: Record<string, any>) => any;
  set?: (row: Record<string, any>, value: any) => void;
  lock?: (row: Record<string, any>) => boolean;
}

export interface GridProps {
  api: Record<string, any>;
  gridId: string;
  prefKey?: string;
  menuKey?: string;
  rows: Array<Record<string, any>>;
  fields?: Record<string, GridFieldSpec>;
  picked?: string | number | null;
  onPick?: (key: any) => void;
  disabled?: boolean;
  testId?: string;
  onContext?: () => void;
}

const box: CSSProperties = { border: '1px solid var(--line)', background: 'var(--panel)', color: 'var(--text)', borderRadius: 8 };
const cell: CSSProperties = { padding: '3px 6px', borderBottom: '1px solid var(--line)', fontSize: 12, fontFamily: 'var(--font-sans)', textAlign: 'left', whiteSpace: 'nowrap' };

function cmp(a: unknown, b: unknown): number {
  const na = a == null || a === '', nb = b == null || b === '';
  if (na || nb) return na === nb ? 0 : na ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean' || typeof b === 'boolean') return (a ? 1 : 0) - (b ? 1 : 0);
  return String(a).localeCompare(String(b));
}

interface EditorProps {
  col: GridColumn;
  field?: GridFieldSpec;
  value: unknown;
  readOnly: boolean;
  label: string;
  stored: string;
  onCommit: (value: any) => void;
}

function Editor({ col, field, value, readOnly, label, stored, onCommit }: EditorProps) {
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

export default function Grid({ api, gridId, prefKey, menuKey, rows, fields, picked, onPick, disabled, testId, onContext }: GridProps) {
  const t = api.t;
  const cat = gridCatalogue(gridId);
  const key = prefKey || gridId;
  const prefs = api.prefs('P6BP');
  const [rev, setRev] = useState(0);
  const [sort, setSort] = useState<{ id: string; dir: 'asc' | 'desc' } | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [capId, setCapId] = useState('');
  const [capText, setCapText] = useState('');
  void rev;
  const ids = loadGridColumns(prefs, gridId, key);
  const caps: Record<string, string> = prefs.get(key + ':cap', {}) || {};
  const widths: Record<string, number> = prefs.get(key + ':w', {}) || {};
  const titleOf = (c: GridColumn): string => (caps[c.id] || c.caption);
  const cols = ids.map(id => columnById(gridId, id)).filter((c): c is GridColumn => Boolean(c));
  const valueOf = (row: Record<string, any>, c: { id: string }) => {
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
        <table data-testid={testId} onContextMenu={onContext ? (e: React.MouseEvent<HTMLTableElement>) => { e.preventDefault(); onContext(); } : undefined} style={{ borderCollapse: 'collapse', width: '100%', ...box }}>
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
              <tr key={row.key != null ? row.key : n} aria-selected={picked === row.key} tabIndex={0} onClick={() => onPick && onPick(row.key)} onKeyDown={(e: React.KeyboardEvent<HTMLTableRowElement>) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick && onPick(row.key); } }} style={{ background: picked === row.key ? 'var(--accent-soft)' : 'transparent' }}>
                {cols.map(c => {
                  const f = fields && fields[c.id];
                  const readOnly = !!(disabled || !f || !f.set || (f.lock && f.lock(row)));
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
          <div style={{ fontWeight: 600, fontSize: 12, fontFamily: 'var(--font-sans)', marginBottom: 6 }}>{t('ws.p6bp3.cols_title')}</div>
          {columnGroups(gridId).map(g => (
            <fieldset key={g.group} style={{ border: '1px solid var(--line)', marginBottom: 6 }}>
              <legend>{g.group}</legend>
              {g.columns.map(c => (
                <label key={c.id} style={{ display: 'flex', gap: 6, fontSize: 12, fontFamily: 'var(--font-sans)' }}>
                  <input type="checkbox" checked={draft.includes(c.id)} aria-label={c.caption} onChange={() => setDraft(d => (d.includes(c.id) ? d.filter(x => x !== c.id) : d.concat(c.id)))} />
                  <span>{c.caption}</span>
                </label>
              ))}
            </fieldset>
          ))}
          {unavailableColumns(gridId).map(c => (
            <label key={c.id} style={{ display: 'flex', gap: 6, fontSize: 12, fontFamily: 'var(--font-sans)', color: 'var(--muted)' }}>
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
