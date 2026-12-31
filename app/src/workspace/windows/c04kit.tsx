// Small UI kit shared by the c04 windows (F10 F18 F19 F23 F25 F41 F44): sections, chips, buttons, radios, tabs and the app-change hook.
import React, { useEffect, useReducer, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import './c04.css';
import { replayJ12051 } from '../logic/levelResults.ts';
import { reportFailure } from '../../util/safe.js';
import { moneyText } from '../../util/money.ts';
import { tr } from '../../i18n/index.js';

export interface C04App {
  state?: {
    editRev?: number;
    calcRev?: number;
    display?: unknown;
    anim?: { phase?: unknown } | null;
    startDate?: string;
  };
  project?: { key?: string; name?: string } | null;
  leveled?: unknown;
  baseline?: unknown;
  calcProfile?: () => string;
  _custom?: { proj?: { code?: string; label?: string } } | null;
  _fileBest?: { order?: unknown } | null;
  E?: unknown;
}

export interface C04Api {
  app?: C04App;
  select?: (ids: string[]) => void;
  goTab?: (tab: string) => void;
}

/** Re-render when the schedule on screen changes (an edit, a levelling, a profile switch) even when the host does not re-render the window. */
export function useAppRev(api: C04Api | unknown): string {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let last = sig(api);
    const h = setInterval(() => { const s = sig(api); if (s !== last) { last = s; tick(); } }, 250);
    return () => clearInterval(h);
  }, [api]);
  return sig(api);
}
const ids = new WeakMap<object, number>();
let seq = 0;
const idOf = (o: unknown): number => {
  if (!o || typeof o !== 'object') return 0;
  if (!ids.has(o)) ids.set(o, ++seq);
  return ids.get(o) || 0;
};
export function sig(api: C04Api | unknown): string {
  const a = (api as C04Api | null | undefined)?.app;
  if (!a || !a.state) return '';
  const st = a.state;
  return [st.editRev, st.calcRev || 0, st.display, st.anim && st.anim.phase, idOf(a.project), idOf(a.leveled), idOf(a.baseline), a.calcProfile ? a.calcProfile() : ''].join('|');
}

/** select the activities and switch to the Gantt */
export function showInGantt(api: C04Api | unknown, idList?: string[] | null): void {
  const c = api as C04Api | null | undefined;
  if (idList && idList.length && c?.select) c.select(idList);
  if (c?.goTab) c.goTab('gantt');
}

export interface ChipProps {
  kind?: string;
  children?: ReactNode;
  testid?: string;
  title?: string;
}
export const Chip = ({ kind, children, testid, title }: ChipProps) => <span className={'c4-chip' + (kind ? ' ' + kind : '')} data-testid={testid} title={title}>{children}</span>;

export interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  kind?: string;
  children?: ReactNode;
}
export const Btn = ({ kind, children, ...p }: BtnProps) => <button type="button" className={'c4-btn' + (kind ? ' ' + kind : '')} {...p}>{children}</button>;

export interface SecProps {
  title?: ReactNode;
  kind?: string;
  right?: ReactNode;
  children?: ReactNode;
  testid?: string;
}
export function Sec({ title, kind, right, children, testid }: SecProps) {
  return (
    <section className={'c4-sec' + (kind ? ' ' + kind : '')} data-testid={testid}>
      {title != null ? <h4>{title}{right ? <span className="c4-grow" /> : null}{right}</h4> : null}
      {children}
    </section>
  );
}

export interface KpiProps {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  testid?: string;
}
export const Kpi = ({ label, value, sub, testid }: KpiProps) => <div className="c4-kpi" data-testid={testid}><span>{label}</span><b>{value}</b>{sub ? <span>{sub}</span> : null}</div>;

export interface CheckProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  label: ReactNode;
  sub?: ReactNode;
  off?: boolean;
  testid?: string;
}
export function Check({ checked, onChange, label, sub, off, testid }: CheckProps) {
  return (
    <label className={'c4-check' + (off ? ' off' : '')}>
      <input type="checkbox" checked={!!checked} disabled={!!off} onChange={(e) => onChange && onChange(e.target.checked)} data-testid={testid} />
      <span>{label}{sub ? <small>{sub}</small> : null}</span>
    </label>
  );
}

export interface RadioOption<T extends string | number = string> {
  v: T;
  label: ReactNode;
  no?: boolean;
  title?: string;
  tag?: ReactNode;
  sub?: ReactNode;
}
export interface RadioProps<T extends string | number = string> {
  value: T;
  options: RadioOption<T>[];
  onChange: (value: T) => void;
  testid?: string;
  stack?: boolean;
}
/** options: [{ v, label, no (not in SchedMate: shown, not selectable), title, tag (badge after the label), sub (reason line under it) }] */
export function Radio<T extends string | number = string>({ value, options, onChange, testid, stack }: RadioProps<T>) {
  return (
    <div className={'c4-radio' + (stack ? ' stack' : '')} data-testid={testid}>
      {options.map((o) => (
        <label key={String(o.v)} className={(o.v === value ? 'on' : '') + (o.no ? ' no' : '')} title={o.title || ''}>
          <input type="radio" checked={o.v === value} disabled={!!o.no} onChange={() => onChange(o.v)} data-testid={testid ? testid + '-' + o.v : undefined} />
          {o.tag || o.sub ? <span>{o.label}{o.tag ? <> <span className="c4-tag good">{o.tag}</span></> : null}{o.sub ? <small className="c4-rsub">{o.sub}</small> : null}</span> : o.label}
        </label>
      ))}
    </div>
  );
}

export interface TabOption<T extends string = string> {
  v: T;
  label: ReactNode;
}
export interface TabsProps<T extends string = string> {
  tabs: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
}
export function Tabs<T extends string = string>({ tabs, value, onChange }: TabsProps<T>) {
  return (
    <div className="c4-tabs" role="tablist" aria-label={tr('ws.a11y.sections')}>
      {tabs.map((t) => <button key={t.v} type="button" role="tab" className="c4-tab" aria-selected={t.v === value} onClick={() => onChange(t.v)} data-testid={'tab-' + t.v}>{t.label}</button>)}
    </div>
  );
}

export const Bar = ({ pct }: { pct?: number | null }) => <div className="c4-bar"><i style={{ width: Math.max(0, Math.min(100, pct || 0)) + '%' }} /></div>;
export const signed = (v: number | null | undefined, digits = 0): string => (v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-GB', { maximumFractionDigits: digits, minimumFractionDigits: digits }));
// MONEY-01: the one on-screen money notation (util/money.ts) - a letter code gets a space, the sign comes first, digits grouped, 2 decimals.
export const money = (cur: string | undefined, v: number | null | undefined): string => (v == null ? '—' : moneyText(v, cur || '£'));

/** the run log key of the open project + version */
export function runKey(api: C04Api | unknown): string {
  const a = (api as C04Api | null | undefined)?.app;
  const c = a && a._custom && a.project && a.project.key === 'custom' ? a._custom.proj : null;
  return c ? (c.code || '') + '|' + (c.label || '') : (a && a.project ? (a.project.key || 'p') + '|' + (a.project.name || '') : '-');
}

type AirlWindow = Window & { __AIRL_EMBED__?: { sm?: string } };

/** the j12051_2 project text and the stored best order (the embedded copy of the single-file build, else the files of the app) */
export function j227Sources(api: C04Api | unknown): Promise<{ text: string; order: unknown } | null> {
  const app = (api as C04Api | null | undefined)?.app;
  const order = app && app._fileBest && app._fileBest.order;
  const emb = typeof window !== 'undefined' ? (window as AirlWindow).__AIRL_EMBED__ : undefined;
  const text = emb && emb.sm ? Promise.resolve(emb.sm) : fetch('/uploads/j12051_2.sm').then((r) => (r.ok ? r.text() : null));
  const ord = order ? Promise.resolve(order) : fetch('/best-order-227.json').then((r) => (r.ok ? r.json() : null)).then((j: { order?: unknown } | null) => j && j.order);
  return Promise.all([text, ord]).then(([t, o]) => (t && o ? { text: t, order: o } : null));
}

let j227: unknown = null; // the j12051_2 replay, once per page (the stored order through plain airl())
export function useJ227(api: C04Api | unknown): unknown {
  const [v, setV] = useState<unknown>(j227);
  useEffect(() => {
    if (j227) return;
    const app = (api as C04Api | null | undefined)?.app;
    const order = app && app._fileBest && app._fileBest.order;
    const emb = typeof window !== 'undefined' ? (window as AirlWindow).__AIRL_EMBED__ : undefined;
    const text = emb && emb.sm ? Promise.resolve(emb.sm) : fetch('/uploads/j12051_2.sm').then((r) => (r.ok ? r.text() : null));
    const ord = order ? Promise.resolve(order) : fetch('/best-order-227.json').then((r) => (r.ok ? r.json() : null)).then((j: { order?: unknown } | null) => j && j.order);
    Promise.all([text, ord]).then(([t, o]) => { if (t && o && app) { j227 = replayJ12051(app.E, t, o); setV(j227); } }).catch((e) => reportFailure(app, tr('ws.act.failed_calc'), e));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}
