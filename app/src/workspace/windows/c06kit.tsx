// Small UI kit shared by the c06 windows (F32 F58 F59 F64 F68 F73): hooks that follow the open schedule and the project's ext data,
// editable cells that commit on blur / Enter, tabs, segmented controls, chips and a few SVG helpers. Scoped by c06.css (.c6).
import React, { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import './c06.css';
import { makeCtx, r2 } from '../logic/ctx.js';
import { moneyText } from '../../util/money.ts';
import strings from '../../i18n/ws/c06.strings.json' with { type: 'json' };

// the c06 strings load with the windows (not with the main chunk): register them in the English and Indonesian tables before the first render
addStrings(strings);

export interface C06Api {
  app: {
    state?: {
      editRev?: number;
      display?: unknown;
      startDate?: string;
      gantt?: { showMaterials?: boolean };
    };
    project?: unknown;
    leveled?: unknown;
    baseline?: unknown;
    calcProfile?: () => string;
    startUTC: () => number;
    downloadText?: (name: string, text: string, type: string) => void;
  };
  project: () => unknown;
  cpm: () => { S?: unknown } | null;
  ext: (id: string) => unknown;
  setExt: (id: string, next: unknown, label?: string) => unknown;
}

/** Re-render when the schedule or the project's ext data changes, even when the host does not re-render the window. */
export function useRev(api: C06Api | unknown): string {
  const c = api as C06Api;
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let last = sig(c);
    const h = setInterval(() => { const s = sig(c); if (s !== last) { last = s; tick(); } }, 250);
    return () => clearInterval(h);
  }, [c]);
  return sig(c);
}
const ids = new WeakMap<object, number>(); let seq = 0;
const idOf = (o: unknown): number => { if (!o || typeof o !== 'object') return 0; if (!ids.has(o)) ids.set(o, ++seq); return ids.get(o) || 0; };
function sig(api: C06Api): string {
  const a = api.app; if (!a || !a.state) return '';
  return [a.state.editRev, a.state.display, idOf(a.project), idOf(a.leveled), idOf(a.baseline), a.calcProfile ? a.calcProfile() : '', a.state.startDate, a.state.gantt && a.state.gantt.showMaterials ? 1 : 0].join('|');
}

/** The open project, the CPM the screens show and a ctx for the c06 logic. */
export function useSchedule(api: C06Api) {
  const rev = useRev(api);
  const project = api.project(), cpm = api.cpm();
  const startIso = useMemo(() => { try { return new Date(api.app.startUTC()).toISOString().slice(0, 10); } catch { return '2024-07-15'; } }, [rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctx = useMemo(() => (project && cpm && cpm.S ? makeCtx(project, cpm, startIso) : null), [project, cpm, startIso]);
  return { rev, project, cpm, startIso, ctx };
}

/** Feature data kept on the project: [model, save(model, label), forceRender]. normalize(raw, project) fills the defaults. */
export function useExt<M>(api: C06Api, id: string, normalize: (raw: unknown, project: unknown) => M): [M, (next: M, label?: string) => unknown, () => void] {
  const [, force] = useReducer((n: number) => n + 1, 0);
  useRev(api);
  const project = api.project(), raw = api.ext(id);
  const model = useMemo(() => normalize(raw, project), [raw, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useCallback((next: M, label?: string) => { const r = api.setExt(id, next, label); force(); return r; }, [api, id]);
  return [model, save, force];
}

export interface ChipProps { kind?: string; children?: ReactNode; testid?: string; title?: string; }
export const Chip = ({ kind, children, testid, title }: ChipProps) => <span className={'c6-chip' + (kind ? ' ' + kind : '')} data-testid={testid} title={title}>{children}</span>;

export interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> { kind?: string; children?: ReactNode; testid?: string; }
export const Btn = ({ kind, children, testid, ...p }: BtnProps) => <button type="button" className={'c6-btn' + (kind ? ' ' + kind : '')} data-testid={testid} {...p}>{children}</button>;

export interface DelProps { onClick?: () => void; title?: string; testid?: string; }
export const Del = ({ onClick, title, testid }: DelProps) => <button type="button" className="c6-x" onClick={onClick} title={title} aria-label={title} data-testid={testid}>×</button>;

export interface SecProps { title?: ReactNode; sub?: ReactNode; right?: ReactNode; kind?: string; children?: ReactNode; testid?: string; }
export function Sec({ title, sub, right, kind, children, testid }: SecProps) {
  return (
    <section className={'c6-sec' + (kind ? ' ' + kind : '')} data-testid={testid}>
      {title != null ? <h4>{title}{sub ? <span className="c6-sub">{sub}</span> : null}<span className="c6-grow" />{right}</h4> : null}
      {children}
    </section>
  );
}

export interface TabOption<T extends string = string> { v: T; label: ReactNode; }
export interface TabsProps<T extends string = string> { tabs: TabOption<T>[]; value: T; onChange: (v: T) => void; prefix?: string; }
export function Tabs<T extends string = string>({ tabs, value, onChange, prefix = 'tab' }: TabsProps<T>) {
  return <div className="c6-tabs" role="tablist" aria-label={tr('ws.a11y.sections')}>{tabs.map(x => <button key={x.v} type="button" role="tab" className="c6-tab" aria-selected={x.v === value} onClick={() => onChange(x.v)} data-testid={prefix + '-' + x.v}>{x.label}</button>)}</div>;
}

export interface SegOption<T extends string = string> { v: T; label: ReactNode; off?: boolean; title?: string; }
export interface SegProps<T extends string = string> { value: T; options: SegOption<T>[]; onChange: (v: T) => void; testid?: string; }
export function Seg<T extends string = string>({ value, options, onChange, testid }: SegProps<T>) {
  return <div className="c6-seg" data-testid={testid}>{options.map(o => <button key={o.v} type="button" aria-pressed={o.v === value} disabled={o.off} title={o.title || ''} onClick={() => onChange(o.v)} data-testid={testid ? testid + '-' + o.v : undefined}>{o.label}</button>)}</div>;
}

export interface KpiProps { label: ReactNode; value: ReactNode; testid?: string; }
export const Kpi = ({ label, value, testid }: KpiProps) => <div className="c6-kpi" data-testid={testid}><span>{label}</span><b>{value}</b></div>;

export interface CheckProps { checked?: boolean; onChange?: (checked: boolean) => void; label?: ReactNode; disabled?: boolean; testid?: string; }
export function Check({ checked, onChange, label, disabled, testid }: CheckProps) {
  return <label className="c6-check"><input type="checkbox" checked={!!checked} disabled={disabled} onChange={e => onChange && onChange(e.target.checked)} data-testid={testid} />{label}</label>;
}

export interface FieldProps { label: ReactNode; children?: ReactNode; }
export function Field({ label, children }: FieldProps) { return <div className="c6-field"><span className="c6-lbl">{label}</span>{children}</div>; }

export interface NumProps {
  value: number | string | null | undefined;
  onCommit: (val: number | null) => unknown;
  dec?: number;
  disabled?: boolean;
  testid?: string;
  placeholder?: string;
  width?: number | string;
  blank?: boolean;
  grouped?: boolean;
  label?: string;
}
/** Number cell: commits on blur / Enter (null = blank), Esc cancels. onCommit(value|null) may return an error string, shown in red until the next edit. */
export function Num({ value, onCommit, dec, disabled, testid, placeholder, width, blank, grouped, label }: NumProps) {
  const [txt, setTxt] = useState<string | null>(null), [bad, setBad] = useState(false);
  const plain = value == null || value === '' ? '' : (dec != null && isFinite(+value) ? String(Math.round(+value * 10 ** dec) / 10 ** dec) : String(value));
  const shown = txt != null ? txt : (grouped && plain !== '' && isFinite(+plain) ? Number(plain).toLocaleString('en-GB', { maximumFractionDigits: dec == null ? 6 : dec }) : plain);
  const done = () => {
    if (txt == null) return;
    const s = txt.trim().replace(/,/g, ''); setTxt(null);
    if (s === '') { setBad(false); if (blank !== false) onCommit(null); return; }
    const v = Number(s);
    if (!isFinite(v)) { setBad(true); return; }
    const r = onCommit(v); setBad(typeof r === 'string');
  };
  return <input className={'c6-in n' + (bad ? ' bad' : '')} style={width ? { width } : undefined} value={shown} disabled={disabled} placeholder={placeholder} aria-label={label} data-testid={testid}
    onFocus={e => { setTxt(plain); e.currentTarget.select(); }} onChange={e => setTxt(e.target.value)} onBlur={done}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { setTxt(null); setBad(false); e.currentTarget.blur(); } }} />;
}

export interface TxtProps {
  value: string | number | null | undefined;
  onCommit: (val: string) => unknown;
  disabled?: boolean;
  testid?: string;
  mono?: boolean;
  placeholder?: string;
  width?: number | string;
  title?: string;
  label?: string;
}
/** Text cell with the same commit rules. onCommit(text) may return an error string. */
export function Txt({ value, onCommit, disabled, testid, mono, placeholder, width, title, label }: TxtProps) {
  const [txt, setTxt] = useState<string | null>(null), [bad, setBad] = useState(false);
  const shown = txt != null ? txt : (value == null ? '' : String(value));
  const done = () => { if (txt == null) return; const s = txt; setTxt(null); if (s === (value == null ? '' : String(value))) { setBad(false); return; } const r = onCommit(s); setBad(typeof r === 'string'); };
  return <input className={'c6-in' + (mono ? '' : ' text') + (bad ? ' bad' : '')} style={width ? { width } : undefined} value={shown} disabled={disabled} placeholder={placeholder} title={title} aria-label={label} data-testid={testid}
    onFocus={e => { setTxt(shown); e.currentTarget.select(); }} onChange={e => setTxt(e.target.value)} onBlur={done}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { setTxt(null); setBad(false); e.currentTarget.blur(); } }} />;
}

export interface SelOption { v: string; label: ReactNode; }
export interface SelProps {
  value: string | null | undefined;
  options: SelOption[];
  onChange: (val: string) => void;
  disabled?: boolean;
  testid?: string;
  width?: number | string;
  title?: string;
  label?: string;
  describedby?: string;
}
export function Sel({ value, options, onChange, disabled, testid, width, title, label, describedby }: SelProps) {
  return <select className="c6-in" aria-label={label} aria-describedby={describedby} value={value == null ? '' : value} disabled={disabled} data-testid={testid} style={width ? { width } : undefined} title={title} onChange={e => onChange(e.target.value)}>
    {options.map(o => <option key={o.v} value={o.v}>{o.label}</option>)}
  </select>;
}

export interface DateCellProps {
  value: string | null | undefined;
  onCommit: (val: string) => void;
  disabled?: boolean;
  testid?: string;
  label?: string;
  width?: number | string;
}
export function DateCell({ value, onCommit, disabled, testid, label, width }: DateCellProps) {
  return <input className="c6-in" style={width ? { width } : undefined} type="date" aria-label={label} value={value || ''} disabled={disabled} data-testid={testid} onChange={e => { if (e.target.value) onCommit(e.target.value); }} />;
}

// MONEY-01: the one on-screen money notation (util/money.ts); an optional currency label rides along when the surface knows the
// project's code, so the same amount reads the same on every screen ('USD 563,504.00', never a bare unlabelled number next to a coded one).
export const money = (v: number | null | undefined, cur = ''): string => moneyText(v, cur);
export const money0 = (v: number | null | undefined, cur = ''): string => (v == null ? '–' : moneyText(Math.round(v), cur, 0));
export { r2 };

export interface ErrProps { text?: string | null; testid?: string; }
/** An error line (string or null). */
export const Err = ({ text, testid }: ErrProps) => (text ? <div className="c6-err" role="alert" data-testid={testid}>{text}</div> : null);

/** Nice axis ticks: [{ v, y }] for a value range onto [y0, y1]. */
export function ticks(min: number, max: number, n = 4): { list: number[]; step: number } {
  if (!(max > min)) { max = min + 1; }
  const raw = (max - min) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const out: number[] = []; const top = Math.ceil(max / step - 1e-9) * step; for (let v = Math.ceil(min / step) * step; v <= top + 1e-9; v += step) out.push(Math.round(v / step) * step);
  return { list: out, step };
}
export const kfmt = (v: number): string => { const a = Math.abs(v); const s = v < 0 ? '-' : ''; return a >= 1e6 ? s + (a / 1e6).toFixed(a % 1e6 ? 1 : 0) + 'm' : a >= 1e3 ? s + (a / 1e3).toFixed(a % 1e3 ? 1 : 0) + 'k' : s + String(Math.round(a * 100) / 100); };

/** Download text as a file (CSV exports), through the app when it offers it. */
export function download(api: C06Api | unknown, name: string, text: string, type = 'text/csv'): void {
  const c = api as C06Api | null | undefined;
  try {
    if (c?.app && c.app.downloadText) { c.app.downloadText(name, text, type); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  } catch { /* no download in this environment */ }
}
export const csvOf = (rows: unknown[][]): string => rows.map(r => r.map(x => { const s = x == null ? '' : String(x); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n') + '\n';
