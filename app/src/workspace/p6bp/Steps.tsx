import React, { useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { selectedIds } from '../shell/adapter.js';
import ColumnChooser from './ColumnChooser.tsx';
import { STEP_CATALOGUE, STEP_DEFAULT } from './columns4.ts';
import { copySteps, moveItem, pasteSteps, p6bpExt, pickedActivity, saveTemplate, setStepDone, templateSteps, weightPercent, withSteps } from './w4.ts';
import { appendTemplate, deleteSteps, insertNewStep, moveAllowed } from './w13b.ts';
import PaneSplit from './PaneSplit.tsx';
import { keyActivate } from '../../util/keyActivate.ts';

export interface StepsProps {
  app: Record<string, any>;
}

let copied: any[] | null = null;
const cap = (field: string): string => tr((STEP_CATALOGUE.find(c => c.field === field) || { key: field }).key || field);

function show(step: Record<string, any>, field: string, steps: any[], i: number) {
  if (field === 'proc_name') return step.name;
  if (field === 'complete_pct') return step.pct;
  if (field === 'proc_wt') return step.weight;
  if (field === 'proc_pct') return weightPercent(steps, i);
  if (field === 'proc_descr') return step.desc || '';
  if (field === 'seq_num') return i + 1;
  if (field === 'proj_id' || field === 'row_count') return '';
  return '';
}

export default function Steps({ app }: StepsProps) {
  const ids = selectedIds(app);
  const a = pickedActivity(app.project, ids);
  const api = app.wsApi();
  const prefs = api && api.prefs ? api.prefs('P6BP') : { get: (_k: string, d: any) => d, set: () => {} };
  const [cols, setCols] = useState<string[]>(() => prefs.get('stepCols', STEP_DEFAULT));
  const [sel, setSel] = useState<number[]>([]);
  const [editing, setEditing] = useState(-1);
  const [menu, setMenu] = useState(false);
  const [chooser, setChooser] = useState(false);
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState<Record<string, any> | null>(null);
  const [tpl, setTpl] = useState('');
  const [from, setFrom] = useState('');
  if (!a) return <div className="p6bp-locked" data-testid="bp-no-sel" aria-disabled="true">{ids.length > 1 ? tr('ws.bp.sel_many', { n: ids.length }) : tr('ws.bp.sel_none')}</div>;
  const ro = api.role() === 'viewer';
  const steps: any[] = a.steps || [];
  const shown = (cols && cols.length ? cols : STEP_DEFAULT).filter(f => STEP_CATALOGUE.some(c => c.field === f));
  const commit = (next: any[], i: number | number[] | null) => { const res = api.commit(withSteps(app.project, a.id, next), 'Steps'); if (res && res.ok) setSel(Array.isArray(i) ? i : (i == null || i < 0 ? [] : [i])); };
  const one = sel.length === 1 ? sel[0] : -1;
  const cur = one >= 0 ? steps[one] : null;
  const ext = p6bpExt(app.project);
  const names = Object.keys(ext.templates || {});
  const gridText = steps.map(s => s.name).join('\n');
  return (
    <div className="p6bp4" data-testid="p6bp4-steps">
      <PaneSplit id="steps" testId="p6bp-step-split" left={(
        <div className="p6bp4-main">
          <table className="ws-bp-table" data-testid="p6bp4-step-grid">
            <thead><tr>{shown.map(f => <th key={f}>{cap(f)}</th>)}</tr></thead>
            <tbody>
              {steps.map((s, i) => (
                <tr key={i} aria-selected={sel.includes(i) ? 'true' : 'false'} data-testid={'p6bp4-step-' + i} onClick={(e) => { setSel(prev => (e.ctrlKey || e.metaKey ? (prev.includes(i) ? prev.filter(x => x !== i) : prev.concat(i)) : [i])); setEdit(false); }} tabIndex={0} onKeyDown={keyActivate((e: any) => { setSel(prev => (e.ctrlKey || e.metaKey ? (prev.includes(i) ? prev.filter(x => x !== i) : prev.concat(i)) : [i])); setEdit(false); })}>
                  {shown.map(f => (
                    <td key={f}>{f === 'complete_flag'
                      ? <input type="checkbox" checked={numDone(s)} disabled={ro} aria-label={cap(f)} data-testid={'p6bp4-step-done-' + i} onChange={e => commit(setStepDone(steps, i, e.target.checked), [i])} onClick={e => e.stopPropagation()} />
                      : (f === 'proc_name' && editing === i
                        ? <input aria-label={cap(f)} autoFocus defaultValue={s.name} data-testid={'p6bp4-step-edit-' + i} onFocus={e => e.target.select()} onBlur={e => { setEditing(-1); if (e.target.value !== s.name) commit(steps.map((row, k) => k === i ? { ...row, name: e.target.value } : row), [i]); }} />
                        : show(s, f, steps, i))}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {!steps.length ? <div className="p6bp4-note">{tr('ws.p6bp4.no_steps')}</div> : null}
          <div className="p6bp-actions">
            <button type="button" disabled={ro} data-testid="p6bp4-step-add" onClick={() => { const r = insertNewStep(steps); setEditing(r.editing); commit(r.steps, r.selected); }}>{tr('ws.p6bp4.add')}</button>
            <label>{tr('ws.p6bp4.add_tpl')}<select aria-label={tr('ws.p6bp4.add_tpl')} data-testid="p6bp4-step-from" value={from} disabled={ro || !names.length} onChange={e => setFrom(e.target.value)}><option value="" />{names.map(n => <option key={n} value={n}>{n}</option>)}</select></label>
            <button type="button" disabled={ro || !from} data-testid="p6bp4-step-from-ok" onClick={() => { const add = templateSteps(ext, from); if (add) { const r = appendTemplate(steps, add); commit(r.steps, r.selected); } }}>{tr('ws.p6bp4.add')}</button>
            <button type="button" disabled={ro || !sel.length} data-testid="p6bp4-step-del" onClick={() => { const r = deleteSteps(steps, sel); commit(r.steps, r.selected); }}>{tr('ws.p6bp4.delete')}</button>
            <button type="button" disabled={ro || !moveAllowed(sel) || sel[0] <= 0} data-testid="p6bp4-step-up" onClick={() => commit(moveItem(steps, sel[0], -1), [sel[0] - 1])}>{tr('ws.p6bp4.up')}</button>
            <button type="button" disabled={ro || !moveAllowed(sel) || sel[0] >= steps.length - 1} data-testid="p6bp4-step-down" onClick={() => commit(moveItem(steps, sel[0], 1), [sel[0] + 1])}>{tr('ws.p6bp4.down')}</button>
            <button type="button" disabled={ro || !cur} data-testid="p6bp4-step-mod" onClick={() => { setForm({ ...cur }); setEdit(true); }}>{tr('ws.p6bp4.modify')}</button>
            <button type="button" data-testid="p6bp4-step-print" onClick={() => { if (typeof window !== 'undefined' && window.print) window.print(); }}>{tr('ws.p6bp4.print')}</button>
            <button type="button" disabled={!steps.length} data-testid="p6bp4-step-copy" onClick={() => { copied = copySteps(steps); const clip = typeof navigator !== 'undefined' && navigator.clipboard; if (clip && clip.writeText) clip.writeText(gridText); }}>{tr('ws.p6bp4.copy')}</button>
            <button type="button" aria-expanded={menu ? 'true' : 'false'} aria-haspopup="menu" data-testid="p6bp4-step-menu" onClick={() => setMenu(m => !m)}>{tr('ws.p6bp4.menu')}</button>
          </div>
          {menu ? (
            <div className="p6bp-menu" role="menu" data-testid="p6bp4-step-menu-list">
              <button type="button" role="menuitem" data-testid="p6bp4-step-cols" onClick={() => { setMenu(false); setChooser(true); }}>{tr('ws.p6bp4.menu_cols')}</button>
              <button type="button" role="menuitem" data-testid="p6bp4-step-mcopy" onClick={() => { copied = copySteps(steps); setMenu(false); }}>{tr('ws.p6bp4.copy')}</button>
              <button type="button" role="menuitem" disabled={ro || !copied} data-testid="p6bp4-step-paste" onClick={() => { commit(pasteSteps(steps, copied), steps.length); setMenu(false); }}>{tr('ws.p6bp4.paste')}</button>
              <label>{tr('ws.p6bp4.tpl_name')}<input aria-label={tr('ws.p6bp4.tpl_name')} data-testid="p6bp4-tpl-name" value={tpl} disabled={ro} onChange={e => setTpl(e.target.value)} /></label>
              <button type="button" role="menuitem" disabled={ro || !tpl.trim()} data-testid="p6bp4-step-tpl" onClick={() => { api.setExt('P6BP', saveTemplate(ext, tpl, steps), 'Steps template'); setTpl(''); setMenu(false); }}>{tr('ws.p6bp4.menu_tpl')}</button>
            </div>
          ) : null}
          {edit && form ? (
            <div className="p6bp4-form" role="group" aria-label={tr('ws.p6bp4.modify')}>
              <label>{cap('proc_name')}<input aria-label={cap('proc_name')} data-testid="p6bp4-step-name" value={form.name} disabled={ro} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
              <label>{cap('proc_wt')}<input aria-label={cap('proc_wt')} data-testid="p6bp4-step-wt" value={form.weight} disabled={ro} inputMode="decimal" onChange={e => setForm({ ...form, weight: e.target.value })} /></label>
              <label>{cap('complete_pct')}<input aria-label={cap('complete_pct')} data-testid="p6bp4-step-pct" value={form.pct} disabled={ro} inputMode="decimal" onChange={e => setForm({ ...form, pct: e.target.value })} /></label>
              <button type="button" disabled={ro} data-testid="p6bp4-step-save" onClick={() => { const next = steps.map((s, i) => i === one ? { ...s, name: form.name, weight: +form.weight || 0, pct: +form.pct || 0, desc: form.desc || s.desc || '' } : s); commit(next, [one]); setEdit(false); }}>{tr('ws.p6bp4.save')}</button>
            </div>
          ) : null}
        </div>
      )} right={(
        <div className="p6bp4-side">
          <h3>{tr('ws.p6bp4.step_pane')}</h3>
          <textarea key={a.id + ':' + one + ':' + (cur ? cur.desc || '' : '')} aria-label={tr('ws.p6bp4.step_pane')} data-testid="p6bp4-step-desc" defaultValue={cur ? (cur.desc || '') : ''} disabled={ro || !cur} onBlur={e => { if (!cur || e.target.value === (cur.desc || '')) return; commit(steps.map((s, i) => i === one ? { ...s, desc: e.target.value } : s), [one]); }} />
        </div>
      )} />
      {chooser ? <ColumnChooser catalogue={STEP_CATALOGUE} selected={shown} defaults={STEP_DEFAULT} onClose={() => setChooser(false)} onApply={(fields) => { setCols(fields); prefs.set('stepCols', fields); setChooser(false); }} /> : null}
      {ro ? <div className="p6bp4-note">{tr('ws.insp.read_only')}</div> : null}
    </div>
  );
}

function numDone(s: Record<string, any>): boolean { return (+s.pct || 0) >= 100; }
