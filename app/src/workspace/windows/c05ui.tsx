// Small shared pieces of the c05 windows (F11 F14 F17 F51 F57): live re-render, committed cells, buttons, tabs. Plain React, inline styles on the
// app's CSS variables (styles.css), so a theme change reaches the windows. No state of its own beyond a cell's draft text.
import React, { useEffect, useReducer, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { tr } from '../../i18n/index.js';
import { fmtNum, parseNum } from '../../i18n/format.js';
import { moneyText } from '../../util/money.ts';

export const mono = "var(--font-mono)";
export const S: Record<string, CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, background: 'var(--panel)', color: 'var(--text)', fontFamily: 'var(--font-sans)', fontSize: 12.5 },
  bar: { display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' },
  title: { fontWeight: 700, fontSize: 14 },
  sub: { color: 'var(--muted)', fontSize: 11.5 },
  card: { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 8 },
  lbl: { fontFamily: mono, fontSize: 9.5, letterSpacing: '.1em', color: 'var(--muted)', textTransform: 'uppercase' },
  th: { fontFamily: mono, fontSize: 9.5, letterSpacing: '.08em', color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 600, padding: '6px 6px', whiteSpace: 'nowrap' },
  td: { padding: '3px 6px', fontSize: 12 },
  input: { font: 'inherit', fontSize: 12, padding: '3px 6px', borderRadius: 5, border: '1px solid var(--line-2)', background: 'var(--panel)', color: 'var(--text)', minWidth: 0 },
  num: { textAlign: 'right', fontFamily: mono, fontSize: 11.5 },
  warn: { background: 'rgba(200,138,45,.13)', border: '1px solid rgba(200,138,45,.45)', borderRadius: 6, padding: '6px 10px', fontSize: 11.5 },
  bad: { background: 'rgba(217,72,43,.10)', border: '1px solid rgba(217,72,43,.45)', borderRadius: 6, padding: '6px 10px', fontSize: 11.5, color: 'var(--bad-ink)' },
  good: { background: 'rgba(47,107,79,.10)', border: '1px solid rgba(47,107,79,.4)', borderRadius: 6, padding: '6px 10px', fontSize: 11.5, color: 'var(--ok-ink)' },
};

export interface C05Project {
  activities?: unknown;
  resources?: unknown;
  spiderSource?: unknown;
  calendars?: unknown;
  ext?: Record<string, unknown>;
}

export interface C05Api {
  app: {
    state?: { editRev?: number; calcRev?: number; display?: unknown };
    leveled?: unknown;
    baseline?: unknown;
  };
  project: () => C05Project;
  commit: (next: C05Project, label?: string) => { ok?: boolean; error?: string };
  setExt: (key: string, val: unknown, label?: string) => { ok?: boolean; error?: string };
}

/** Re-render when the open project or the plan on screen changes (works in any host: no dependence on who re-renders the window). */
export function useLive(api: C05Api, ms = 250): () => void {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const last = useRef<unknown[] | null>(null);
  useEffect(() => {
    const check = () => {
      const a = api.app, st = a.state || {};
      const sig = [api.project(), a.leveled, a.baseline, st.editRev, st.calcRev, st.display];
      const prev = last.current;
      if (!prev || sig.some((x, i) => x !== prev[i])) { last.current = sig; tick(); }
    };
    check();
    const id = setInterval(check, ms);
    return () => clearInterval(id);
  }, [api.app]);
  return tick;
}

export interface BtnProps {
  children?: ReactNode;
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  kind?: string;
  disabled?: boolean;
  title?: string;
  testid?: string;
  style?: CSSProperties;
}
export const Btn = ({ children, onClick, kind, disabled, title, testid, style }: BtnProps) => (
  <button type="button" className={'btn sm' + (kind ? ' ' + kind : '')} onClick={onClick} disabled={disabled} title={title} data-testid={testid} style={style}>{children}</button>
);

export interface PillProps {
  children?: ReactNode;
  tone?: 'ok' | 'warn' | 'bad' | string;
  title?: string;
  testid?: string;
}
export const Pill = ({ children, tone, title, testid }: PillProps) => {
  const map: Record<string, string> = { ok: 'var(--ok-ink)', warn: 'var(--warn-ink)', bad: 'var(--bad-ink)' };
  const c = (tone && map[tone]) || 'var(--muted)';
  return <span title={title} data-testid={testid} style={{ fontFamily: mono, fontSize: 10, fontWeight: 600, padding: '1px 7px', borderRadius: 10, border: '1px solid ' + c, color: c, whiteSpace: 'nowrap' }}>{children}</span>;
};

export interface TabItem<T extends string = string> {
  id: T;
  label: ReactNode;
  count?: number | string | null;
  disabled?: boolean;
}
export interface TabsProps<T extends string = string> {
  items: TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  testid?: string;
}
export function Tabs<T extends string = string>({ items, value, onChange, testid }: TabsProps<T>) {
  return (
    <div role="tablist" aria-label={tr('ws.a11y.sections')} style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }} data-testid={testid}>
      {items.map(it => (
        <button key={it.id} type="button" role="tab" aria-selected={value === it.id} disabled={it.disabled} data-testid={(testid || 'tab') + '-' + it.id} onClick={() => onChange(it.id)}
          style={{ font: 'inherit', fontSize: 12, fontWeight: 600, padding: '5px 11px', borderRadius: 7, border: '1px solid ' + (value === it.id ? 'var(--accent)' : 'transparent'), background: value === it.id ? 'var(--accent-soft)' : 'transparent', color: it.disabled ? 'var(--dim)' : 'var(--text)', cursor: it.disabled ? 'default' : 'pointer' }}>
          {it.label}{it.count != null ? <span style={{ color: 'var(--muted)', fontFamily: mono, fontSize: 10.5, marginLeft: 6 }}>{it.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export interface NumCellProps {
  value: number | null | undefined;
  onCommit: (val: number | null) => void;
  digits?: number;
  width?: number | string;
  disabled?: boolean;
  title?: string;
  testid?: string;
  placeholder?: string;
  blankOk?: boolean;
  bad?: boolean;
}
/** A number cell that commits on blur / Enter and reverts on Escape. value null = empty. onCommit(number | null). */
export function NumCell({ value, onCommit, digits = 4, width = 62, disabled, title, testid, placeholder = '', blankOk = true, bad }: NumCellProps) {
  const shown = value == null ? '' : fmtNum(value, { digits, min: 0 });
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft == null ? shown : draft;
  const commit = () => {
    if (draft == null) return;
    const t = draft.trim(); setDraft(null);
    if (t === '') { if (blankOk && value != null) onCommit(null); return; }
    const n = parseNum(t);
    if (Number.isFinite(n) && n !== value) onCommit(n); else if (!Number.isFinite(n)) onCommit(NaN);
  };
  return (
    <input value={text} disabled={disabled} title={title} data-testid={testid} placeholder={placeholder} inputMode="decimal" aria-invalid={bad ? 'true' : undefined}
      onChange={e => setDraft(e.target.value)} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }}
      style={{ ...S.input, ...S.num, width, ...(disabled ? { opacity: .55 } : null), ...(bad ? { borderColor: 'var(--accent)' } : null) }} />
  );
}

export interface TextCellProps {
  value: string | null | undefined;
  onCommit: (val: string) => void;
  width?: number | string;
  disabled?: boolean;
  title?: string;
  testid?: string;
  placeholder?: string;
  upper?: boolean;
}
export function TextCell({ value, onCommit, width = 70, disabled, title, testid, placeholder = '', upper }: TextCellProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft == null ? (value || '') : draft;
  const commit = () => { if (draft == null) return; const t = upper ? draft.trim().toUpperCase() : draft.trim(); setDraft(null); if (t !== (value || '')) onCommit(t); };
  return (
    <input value={text} disabled={disabled} title={title} data-testid={testid} placeholder={placeholder}
      onChange={e => setDraft(e.target.value)} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }}
      style={{ ...S.input, width }} />
  );
}

export interface CheckProps {
  checked?: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  title?: string;
  testid?: string;
}
export const Check = ({ checked, onChange, disabled, title, testid }: CheckProps) => (
  <input type="checkbox" checked={!!checked} disabled={disabled} title={title} data-testid={testid} onChange={e => onChange(e.target.checked)} />
);

export interface SelOption {
  value: string;
  label: ReactNode;
}
export interface SelProps {
  value: string;
  onChange: (val: string) => void;
  options: SelOption[];
  width?: number | string;
  disabled?: boolean;
  testid?: string;
  title?: string;
  label?: string;
}
export const Sel = ({ value, onChange, options, width, disabled, testid, title, label }: SelProps) => (
  <select aria-label={label} value={value} disabled={disabled} data-testid={testid} title={title} onChange={e => onChange(e.target.value)} style={{ ...S.input, width, padding: '3px 4px' }}>
    {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>
);

export const n0 = (x: number | null | undefined): string => (x == null ? '—' : fmtNum(x, { digits: 0 }));
export const n1 = (x: number | null | undefined): string => (x == null ? '—' : fmtNum(x, { digits: 1, min: 0 }));
export const n2 = (x: number | null | undefined): string => (x == null ? '—' : fmtNum(x, { digits: 2, min: 0 }));
export const n3 = (x: number | null | undefined): string => (x == null ? '—' : fmtNum(x, { digits: 3, min: 0 }));
// MONEY-01: the one on-screen money notation (util/money.ts) - code labelled with a space, sign first, grouped digits, fixed 2 decimals.
export const money = (x: number | null | undefined, cur = ''): string => moneyText(x, cur);

/**
 * Save an edited project made by a c05 logic function: a change of the schedule goes through api.commit (undo snapshot, Spider source follows,
 * CPM re-solved), a change of feature data only through api.setExt. Returns { ok, error? }.
 */
export function saveProject(api: C05Api, before: C05Project, after: C05Project, label?: string): { ok?: boolean; error?: string } {
  const sched = after.activities !== before.activities || after.resources !== before.resources || after.spiderSource !== before.spiderSource || after.calendars !== before.calendars;
  if (sched) return api.commit(after, label);
  const keys = new Set([...Object.keys(before.ext || {}), ...Object.keys(after.ext || {})]);
  let ok = true;
  for (const k of keys) {
    const a = (before.ext || {})[k], b = (after.ext || {})[k];
    if (a === b) continue;
    ok = api.setExt(k, b == null ? null : b, label).ok !== false && ok;
  }
  return { ok };
}
