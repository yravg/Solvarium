// F190 New schedule: the eleven question forms (analysis/newschedule/questions.js). Each form edits a draft value of its question; the window
// validates and commits it with setAnswer on Next. Text keys ws.ns.f.* (fields), ws.ns.q.* / ws.ns.w.* (title, what this changes).
import React from 'react';
import type { ChangeEvent, CSSProperties, ReactElement, ReactNode } from 'react';
import { Field, Input, Select } from '../../../design/ui';
import { INDUSTRY_PACKS, CONTRACTS, packById } from '../../../agent/industry/index.ts';
import { CONTRACT_FAMILIES } from '../../../agent/industry/contracts.ts';

type TranslateFn = (key: string, vars?: Record<string, unknown>) => string;

const packName = (p: { label: string }): string => p.label.split(' (')[0];
const num = (s: string): number | '' => (s === '' ? '' : Number(s));

interface RowsProps<R> {
  t: TranslateFn;
  head: string[];
  rows: R[];
  empty: ReactNode;
  onAdd: () => void;
  onRemove: (index: number) => void;
  cell: (row: R, index: number) => ReactNode;
  testid: string;
}

function Rows<R>({ t, head, rows, empty, onAdd, onRemove, cell, testid }: RowsProps<R>) {
  return (
    <div>
      {rows.length ? (
        <table className="ns-tbl" data-testid={testid}>
          <thead><tr>{head.map(h => <th key={h}>{t('ws.ns.f.' + h)}</th>)}<th /></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i} style={{ '--i': i } as CSSProperties}>{cell(r, i)}<td><button type="button" className="btn" aria-label={t('ws.ns.remove') + ' ' + (i + 1)} onClick={() => onRemove(i)}>{t('ws.ns.remove')}</button></td></tr>))}
          </tbody>
        </table>) : <div className="ns-cite">{empty}</div>}
      <div style={{ marginTop: 8 }}><button type="button" className="btn" data-testid={testid + '-add'} onClick={onAdd}>{t('ws.ns.add')}</button></div>
    </div>
  );
}

export interface ScreenFormProps<V = any> {
  t: TranslateFn;
  v: V;
  set: (next: V) => void;
  answers?: { identity: { pack?: string }; [k: string]: unknown };
}

export const FORMS: Record<string, (props: ScreenFormProps) => ReactElement> = {
  identity: ({ t, v, set }) => (
    <div className="ns-grid">
      <Field label={t('ws.ns.f.name')}><Input value={v.name} data-testid="ns-name" onChange={(e: ChangeEvent<HTMLInputElement>) => set({ ...v, name: e.target.value })} /></Field>
      <Field label={t('ws.ns.f.code')}><Input value={v.code} data-testid="ns-code" maxLength={20} onChange={(e: ChangeEvent<HTMLInputElement>) => set({ ...v, code: e.target.value })} /></Field>
      <Field label={t('ws.ns.f.pack')}>
        <Select value={v.pack || 'none'} data-testid="ns-pack" aria-label={t('ws.ns.f.pack')} onChange={(e: ChangeEvent<HTMLSelectElement>) => set({ ...v, pack: e.target.value })}
          options={[{ value: 'none', label: t('ws.ns.f.none') }, ...(INDUSTRY_PACKS as { id: string; label: string }[]).map(p => ({ value: p.id, label: packName(p) }))]} />
      </Field>
    </div>),
  scope: ({ t, v, set, answers }) => {
    const p = packById(answers?.identity.pack) as { scopes?: ([string, string?] | { id: string; label?: string })[] } | null;
    const list = ((p && p.scopes) || []).map(s => (Array.isArray(s) ? { id: s[0], label: s[1] || s[0] } : { id: s.id, label: s.label || s.id }));
    return (
      <div className="ns-grid">
        <Field label={t('ws.ns.f.scope')}>
          <Select value={v.scope || ''} data-testid="ns-scope" aria-label={t('ws.ns.f.scope')} onChange={(e: ChangeEvent<HTMLSelectElement>) => set({ ...v, scope: e.target.value || null })}
            options={[{ value: '', label: t('ws.ns.f.no_form') }, ...list.map(s => ({ value: s.id, label: s.label }))]} />
        </Field>
        {v.km != null ? <Field label={t('ws.ns.f.km')}><Input type="number" min="0" value={v.km} data-testid="ns-km" onChange={(e: ChangeEvent<HTMLInputElement>) => set({ ...v, km: e.target.value === '' ? null : Number(e.target.value) })} /></Field> : null}
      </div>);
  },
  dates: ({ t, v, set }) => (
    <div className="ns-grid">
      <Field label={t('ws.ns.f.start')}><Input type="date" value={v.start || ''} data-testid="ns-start" onChange={(e: ChangeEvent<HTMLInputElement>) => set({ ...v, start: e.target.value, dataDate: v.dataDate && v.dataDate >= e.target.value ? v.dataDate : e.target.value })} /></Field>
      <Field label={t('ws.ns.f.dataDate')}><Input type="date" value={v.dataDate || ''} data-testid="ns-datadate" onChange={(e: ChangeEvent<HTMLInputElement>) => set({ ...v, dataDate: e.target.value })} /></Field>
      <Field label={t('ws.ns.f.target')}><Input type="date" value={v.target || ''} data-testid="ns-target" onChange={(e: ChangeEvent<HTMLInputElement>) => { const { target: _t, ...rest } = v; set(e.target.value ? { ...rest, target: e.target.value } : rest); }} /></Field>
    </div>),
  week: ({ t, v, set }) => (
    <div className="ns-grid">
      <div role="group" aria-label={t('ws.ns.f.workdays')} style={{ display: 'grid', gap: 4 }}>
        <span className="ns-cite">{t('ws.ns.f.workdays')}</span>
        <div className="ns-seg">{[5, 6, 7].map(n => <button key={n} type="button" aria-pressed={v.workdays === n} data-testid={'ns-wd-' + n} onClick={() => set({ ...v, workdays: n })}>{t('ws.ns.d_' + n)}</button>)}</div>
      </div>
      <Field label={t('ws.ns.f.hoursPerDay')}><Input type="number" min="1" max="24" value={v.hoursPerDay} data-testid="ns-hours" onChange={(e: ChangeEvent<HTMLInputElement>) => set({ ...v, hoursPerDay: num(e.target.value) })} /></Field>
    </div>),
  holidays: ({ t, v, set }) => (
    <div style={{ display: 'grid', gap: 10 }}>
      <Field label={t('ws.ns.f.holidays')}>
        <textarea className="ui-input" rows={4} data-testid="ns-holidays" defaultValue={(v.holidays as string[]).join('\n')} onChange={e => set({ ...v, holidays: e.target.value.split(/[\s,;]+/).filter(Boolean) })} />
      </Field>
      <div>
        <div className="ns-cite">{t('ws.ns.f.extra')}</div>
        <Rows<{ id: string; workdays: number }> t={t} testid="ns-extra" head={['calid', 'workdays']} rows={v.extra} empty={t('ws.ns.none_rows')}
          onAdd={() => v.extra.length < 3 && set({ ...v, extra: [...v.extra, { id: 'CAL' + (v.extra.length + 1), workdays: 5 }] })}
          onRemove={i => set({ ...v, extra: (v.extra as { id: string; workdays: number }[]).filter((_, j) => j !== i) })}
          cell={(r, i) => (<>
            <td><Input value={r.id} aria-label={t('ws.ns.f.calid')} onChange={(e: ChangeEvent<HTMLInputElement>) => set({ ...v, extra: (v.extra as { id: string; workdays: number }[]).map((c, j) => (j === i ? { ...c, id: e.target.value } : c)) })} /></td>
            <td><Select value={r.workdays} aria-label={t('ws.ns.f.workdays')} onChange={(e: ChangeEvent<HTMLSelectElement>) => set({ ...v, extra: (v.extra as { id: string; workdays: number }[]).map((c, j) => (j === i ? { ...c, workdays: Number(e.target.value) } : c)) })} options={[5, 6, 7].map(n => ({ value: n, label: t('ws.ns.d_' + n) }))} /></td></>)} />
      </div>
    </div>),
  units: ({ t, v, set }) => (
    <div className="ns-grid">
      <Field label={t('ws.ns.f.currency')}><Input value={v.currency} maxLength={4} data-testid="ns-currency" onChange={(e: ChangeEvent<HTMLInputElement>) => set({ ...v, currency: e.target.value })} /></Field>
      <Field label={t('ws.ns.f.dateFormat')}><Select value={v.dateFormat} aria-label={t('ws.ns.f.dateFormat')} data-testid="ns-dateformat" onChange={(e: ChangeEvent<HTMLSelectElement>) => set({ ...v, dateFormat: e.target.value })} options={['dd/mm/yyyy', 'mm/dd/yyyy', 'yyyy-mm-dd', 'dd-Mon-yy']} /></Field>
    </div>),
  structure: ({ t, v, set }) => (
    <div className="ns-grid">
      <Field label={t('ws.ns.f.levels')}><Input type="number" min="1" max="5" value={v.levels} data-testid="ns-levels" onChange={(e: ChangeEvent<HTMLInputElement>) => set({ ...v, levels: num(e.target.value) })} /></Field>
      <Field label={t('ws.ns.f.prefix')}><Input value={v.prefix} maxLength={4} data-testid="ns-prefix" onChange={(e: ChangeEvent<HTMLInputElement>) => set({ ...v, prefix: e.target.value.toUpperCase() })} /></Field>
      <Field label={t('ws.ns.f.step')}><Input type="number" min="1" value={v.step} data-testid="ns-step" onChange={(e: ChangeEvent<HTMLInputElement>) => set({ ...v, step: num(e.target.value) })} /></Field>
    </div>),
  resources: ({ t, v, set }) => {
    const up = (i: number, patch: Record<string, unknown>) => set({ resources: (v.resources as Record<string, unknown>[]).map((r, j) => (j === i ? { ...r, ...patch } : r)) });
    return (
      <div style={{ display: 'grid', gap: 8 }}>
        <Rows<{ name: string; cap: number | ''; rate?: number | '' }> t={t} testid="ns-res" head={['res_name', 'cap', 'rate']} rows={v.resources} empty={t('ws.ns.none_rows')}
          onAdd={() => set({ resources: [...v.resources, { name: '', cap: 1, rate: 0 }] })} onRemove={i => set({ resources: (v.resources as unknown[]).filter((_, j) => j !== i) })}
          cell={(r, i) => (<>
            <td><Input value={r.name} aria-label={t('ws.ns.f.res_name')} onChange={(e: ChangeEvent<HTMLInputElement>) => up(i, { name: e.target.value })} /></td>
            <td><Input type="number" min="0" value={r.cap} aria-label={t('ws.ns.f.cap')} onChange={(e: ChangeEvent<HTMLInputElement>) => up(i, { cap: num(e.target.value) })} /></td>
            <td><Input type="number" min="0" value={r.rate ?? 0} aria-label={t('ws.ns.f.rate')} onChange={(e: ChangeEvent<HTMLInputElement>) => up(i, { rate: num(e.target.value) })} /></td></>)} />
        <div className="ns-cite">{t('ws.ns.res_note')}</div>
      </div>);
  },
  materials: ({ t, v, set }) => {
    const up = (i: number, patch: Record<string, unknown>) => set({ materials: (v.materials as Record<string, unknown>[]).map((r, j) => (j === i ? { ...r, ...patch } : r)) });
    return (
      <Rows<{ name: string; unit?: string; qty?: number | '' }> t={t} testid="ns-mat" head={['mat_name', 'unit', 'qty']} rows={v.materials} empty={t('ws.ns.none_rows')}
        onAdd={() => set({ materials: [...v.materials, { name: '', unit: '', qty: 0 }] })} onRemove={i => set({ materials: (v.materials as unknown[]).filter((_, j) => j !== i) })}
        cell={(r, i) => (<>
          <td><Input value={r.name} aria-label={t('ws.ns.f.mat_name')} onChange={(e: ChangeEvent<HTMLInputElement>) => up(i, { name: e.target.value })} /></td>
          <td><Input value={r.unit || ''} maxLength={8} aria-label={t('ws.ns.f.unit')} onChange={(e: ChangeEvent<HTMLInputElement>) => up(i, { unit: e.target.value })} /></td>
          <td><Input type="number" min="0" value={r.qty ?? 0} aria-label={t('ws.ns.f.qty')} onChange={(e: ChangeEvent<HTMLInputElement>) => up(i, { qty: num(e.target.value) })} /></td></>)} />);
  },
  contract: ({ t, v, set }) => {
    const up = (i: number, patch: Record<string, unknown>) => set({ ...v, milestones: (v.milestones as Record<string, unknown>[]).map((r, j) => (j === i ? { ...r, ...patch } : r)) });
    return (
      <div style={{ display: 'grid', gap: 10 }}>
        <Field label={t('ws.ns.f.form')}>
          <Select value={v.form || ''} data-testid="ns-form" aria-label={t('ws.ns.f.form')} onChange={(e: ChangeEvent<HTMLSelectElement>) => set({ ...v, form: e.target.value || null })}>
            <option value="">{t('ws.ns.f.no_form')}</option>
            {(CONTRACT_FAMILIES as string[]).map(f => <optgroup key={f} label={f}>{(CONTRACTS as { id: string; family: string; label: string }[]).filter(c => c.family === f).map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</optgroup>)}
          </Select>
        </Field>
        <Rows<{ id: string; date?: string | null }> t={t} testid="ns-ms" head={['ms_id', 'ms_date']} rows={v.milestones} empty={t('ws.ns.none_rows')}
          onAdd={() => set({ ...v, milestones: [...v.milestones, { id: '', date: null }] })} onRemove={i => set({ ...v, milestones: (v.milestones as unknown[]).filter((_, j) => j !== i) })}
          cell={(r, i) => (<>
            <td><Input value={r.id} aria-label={t('ws.ns.f.ms_id')} onChange={(e: ChangeEvent<HTMLInputElement>) => up(i, { id: e.target.value })} /></td>
            <td><Input type="date" value={r.date || ''} aria-label={t('ws.ns.f.ms_date')} onChange={(e: ChangeEvent<HTMLInputElement>) => up(i, { date: e.target.value || null })} /></td></>)} />
      </div>);
  },
  quality: ({ t, v, set }) => (
    <div style={{ display: 'grid', gap: 10 }}>
      <label className="ns-check"><input type="checkbox" checked={v.dcma} data-testid="ns-dcma" onChange={e => set({ ...v, dcma: e.target.checked })} />{t('ws.ns.f.dcma')}</label>
      <label className="ns-check"><input type="checkbox" checked={v.baseline} data-testid="ns-baseline" onChange={e => set({ ...v, baseline: e.target.checked })} />{t('ws.ns.f.baseline')}</label>
      <Field label={t('ws.ns.f.highFloat')}><Input type="number" min="1" max="365" value={v.highFloat} data-testid="ns-highfloat" style={{ maxWidth: 160 }} onChange={(e: ChangeEvent<HTMLInputElement>) => set({ ...v, highFloat: num(e.target.value) })} /></Field>
    </div>),
};
