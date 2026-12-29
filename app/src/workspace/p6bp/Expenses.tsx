import React, { useState } from 'react';
import type { CSSProperties } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import strings from '../../i18n/ws/p6bp5.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { panelLocked, selectedActivity } from './generalStatus.js';
import { projectShort } from './tabs.ts';
import ColumnChooser from './ColumnChooser.tsx';
import { ACCRUAL, actPct, addExpense, colsOf, commitExpenses, deleteExpense, derived, patchExpense, projectExpenseCount } from './w5.js';
import { expenseView } from './w13b.js';
import Confirm from './Confirm.tsx';
import { keyActivate } from '../../util/keyActivate.ts';

addStrings(strings);

export interface ExpensesProps {
  app: Record<string, any>;
}

const spec = colsOf('expenses')!;
const box: CSSProperties = { padding: '2px 4px', border: '1px solid var(--line-2)', borderRadius: 4, background: 'var(--surface)', color: 'var(--text)', fontSize: 12, fontFamily: 'var(--font-sans)', width: '100%', boxSizing: 'border-box' };

interface ExpenseCellProps {
  col: Record<string, any>;
  line: Record<string, any>;
  extra: Record<string, any>;
  locked: boolean;
  editId: string;
  onCommit: (id: string, field: string, raw: unknown) => void;
}

function Cell({ col, line, extra, locked, editId, onCommit }: ExpenseCellProps) {
  const label = tr(col.key);
  const d = derived(line, extra);
  if (col.edit === 'ro') {
    const v = col.field === 'over' ? tr(d.over ? 'ws.p6bp5.yes' : 'ws.p6bp5.no') : (d as Record<string, any>)[col.field];
    return <span>{v}</span>;
  }
  if (col.edit === 'check') {
    return <input type="checkbox" checked={!!line.auto} disabled={locked} aria-label={label} onChange={(e) => onCommit(line.id, 'auto', e.target.checked)} />;
  }
  if (col.edit === 'accrual') {
    return (
      <select value={line.accrual || 'CL_Uniform'} disabled={locked} aria-label={label} style={box} onChange={(e) => onCommit(line.id, 'accrual', e.target.value)}>
        {ACCRUAL.map(([code, key]: string[]) => <option key={code} value={code}>{tr(key)}</option>)}
      </select>
    );
  }
  const autoLock = line.auto && (col.field === 'actual' || col.field === 'remaining');
  if (autoLock) return <span>{line[col.field]}</span>;
  const view = expenseView(line);
  const val = col.edit === 'num' ? (view as Record<string, any>)[col.field] : (line[col.field] == null ? '' : line[col.field]);
  const fresh = editId === line.id && col.field === 'item';
  return (
    <input key={line.id + col.field + String(val)} defaultValue={val} disabled={locked} aria-label={label} autoFocus={fresh} inputMode={col.edit === 'num' ? 'decimal' : undefined} style={box}
      onFocus={(e) => { if (fresh) e.target.select(); }}
      onBlur={(e) => onCommit(line.id, col.field, e.target.value)} />
  );
}

export default function Expenses({ app }: ExpensesProps) {
  const api = app.wsApi();
  const project = app.project;
  const act = selectedActivity(project, selectedIds(app));
  const locked = panelLocked(project, selectedIds(app), api.role());
  const [pick, setPick] = useState('');
  const [editId, setEditId] = useState('');
  const [ask, setAsk] = useState<string | false>(false);
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const sel = api.prefs('P6BP').get(spec.pref, spec.defaults);
  const fields: string[] = (Array.isArray(sel) && sel.length ? sel : spec.defaults).filter((f: string) => spec.catalogue.some((c: any) => c.field === f));
  const cols: any[] = fields.map((f) => spec.catalogue.find((c: any) => c.field === f));
  const exp: any[] = (act && act.exp) || [];
  const extra = { actName: act ? act.name : '', projectName: projectShort(project), count: projectExpenseCount(project) };
  const go = (next: any[]) => {
    if (locked || !act || next === exp) return;
    const res = commitExpenses(project, act.id, next);
    if (res.ok) api.commit(res.project, tr(res.label || ''));
  };
  const onCommit = (id: string, field: string, raw: unknown) => go(patchExpense(exp, id, field, raw, actPct(act)));
  return (
    <div className="ws-bp-main" data-testid="p6bp-expenses" data-rev={tick} style={{ padding: 8, minHeight: 0 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <button type="button" className="btn sm" disabled={locked} data-testid="p6bp-exp-add" onClick={() => { const next = addExpense(exp); const id = next[next.length - 1] && next[next.length - 1].id; setEditId(id || ''); setPick(id || ''); go(next); }}>{tr('ws.p6bp5.add')}</button>
        <button type="button" className="btn sm" disabled={locked || !pick} data-testid="p6bp-exp-del" onClick={() => setAsk('expenses.delete')}>{tr('ws.p6bp5.delete')}</button>
        <button type="button" className="btn sm" disabled={locked} data-testid="p6bp-exp-cols" onClick={() => setOpen(true)}>{tr('ws.p6bp.columns', { grid: tr('ws.p6bp.tab_expenses') })}</button>
      </div>
      <div style={{ overflow: 'auto' }}>
        <table>
          <thead><tr>{cols.map((c) => <th key={c.field} scope="col">{tr(c.key)}</th>)}</tr></thead>
          <tbody>
            {exp.map((line) => (
              <tr key={line.id} data-testid={'p6bp-exp-' + line.id} aria-selected={pick === line.id ? 'true' : 'false'} style={pick === line.id ? { background: 'var(--accent-soft)' } : undefined}
                onClick={() => setPick(line.id)} tabIndex={0} onKeyDown={keyActivate(() => setPick(line.id))}>
                {cols.map((c) => <td key={c.field}><Cell col={c} line={line} extra={extra} locked={locked} editId={editId} onCommit={onCommit} /></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {open ? <ColumnChooser catalogue={spec.catalogue} selected={fields} defaults={spec.defaults} onClose={() => setOpen(false)} onApply={(next) => { api.prefs('P6BP').set(spec.pref, next); setTick((n) => n + 1); }} /> : null}
      {ask ? <Confirm action={ask} onAnswer={(yes) => { setAsk(false); if (yes) { go(deleteExpense(exp, pick)); setPick(''); } }} /> : null}
    </div>
  );
}
