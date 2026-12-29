// Small shared pieces of the c03 windows (F06 F07 F22 F39 F52 F53 F55 F72): the app's own palette (styles.css variables), no new dependency.
import React, { useEffect, useReducer, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { getRole, useRole } from '../../projects/role.ts';

export const mono = "var(--font-mono)";
export const C = { ink: '#171717', text: '#171717', muted: '#6B6B6B', dim: '#A3A3A3', line: '#E5E5E5', line2: '#D4D4D4', card: '#F7F7F7', card2: '#F0F0F0', panel: '#FFFFFF', red: '#C2410C', amber: '#C88A2D', green: '#2F6B4F', soft: '#636363' } as const;

export interface SegOption<T = string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  title?: string;
}
export interface SegProps<T = string> {
  options: SegOption<T>[];
  value: T;
  onChange: (value: T) => void;
  testid?: string;
}
export function Seg<T = string>({ options, value, onChange, testid }: SegProps<T>) {
  return (
    <div className="seg" data-testid={testid} role="group" style={{ flexWrap: 'wrap', maxWidth: '100%' }}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" className={'pill' + (o.value === value ? ' on' : '')} aria-pressed={o.value === value} data-testid={testid ? testid + '-' + o.value : undefined}
          disabled={o.disabled} title={o.title} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export interface FieldProps {
  label: ReactNode;
  children?: ReactNode;
  grow?: boolean;
}
export function Field({ label, children, grow }: FieldProps) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: grow ? 1 : 'none', minWidth: 0 }}>
      <span style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.12em', textTransform: 'uppercase', color: C.muted }}>{label}</span>
      {children}
    </label>
  );
}

export const inputStyle: CSSProperties = { font: 'inherit', fontSize: 12.5, padding: '5px 8px', border: '1px solid ' + C.line2, borderRadius: 6, background: 'var(--surface)', color: C.text, boxSizing: 'border-box' };

export interface NumInputProps {
  value: number;
  onCommit: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  width?: number | string;
  testid?: string;
  placeholder?: string;
  label?: string;
  invalid?: boolean;
}
// A number the user types: committed on blur or Enter so a keystroke is not an undo step.
export function NumInput({ value, onCommit, min, max, step, width = 72, testid, placeholder, label, invalid }: NumInputProps) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => { setTxt(String(value)); }, [value]);
  const commit = () => {
    const n = parseFloat(txt);
    if (Number.isFinite(n) && n !== value) onCommit(Math.max(min == null ? -Infinity : min, Math.min(max == null ? Infinity : max, n)));
    else setTxt(String(value));
  };
  return <input type="number" data-testid={testid} aria-label={label} placeholder={placeholder} aria-invalid={invalid || undefined} style={{ ...inputStyle, width, ...(invalid ? { borderColor: '#B4451F', borderWidth: 2 } : null) }} value={txt} min={min} max={max} step={step} onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />;
}

export type BadgeTone = 'muted' | 'ok' | 'warn' | 'bad' | 'ink';
export interface BadgeProps {
  tone?: BadgeTone;
  children?: ReactNode;
  title?: string;
  testid?: string;
}
export function Badge({ tone = 'muted', children, title, testid }: BadgeProps) {
  const tones: Record<BadgeTone, [string, string, string]> = {
    muted: [C.card2, C.soft, C.line2],
    ok: ['#E6EFE7', C.green, '#9FB8A6'],
    warn: ['#FBF1DF', '#7A5314', C.amber],
    bad: ['#FBEDE8', '#B4451F', C.red],
    ink: [C.ink, '#F2F2F2', C.ink],
  };
  const t = tones[tone] || [];
  return <span title={title} data-testid={testid} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 999, background: t[0], color: t[1], border: '1px solid ' + t[2], whiteSpace: 'nowrap' }}>{children}</span>;
}

export interface SectionProps {
  title: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
  right?: ReactNode;
}
export const Section = ({ title, hint, children, right }: SectionProps) => (
  <section style={{ marginBottom: 14 }}>
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 6 }}>
      <h3 style={{ margin: 0, fontFamily: mono, fontSize: 10, letterSpacing: '.13em', textTransform: 'uppercase', color: C.soft }}>{title}</h3>
      {hint ? <span style={{ fontSize: 11, color: C.muted }}>{hint}</span> : null}
      <span style={{ flex: 1 }} />{right}
    </div>
    {children}
  </section>
);

export const WinFrame = ({ children, testid }: { children?: ReactNode; testid?: string }) => (
  <div data-testid={testid} style={{ height: '100%', display: 'flex', flexDirection: 'column', background: C.panel, color: C.text, fontFamily: "var(--font-sans)", fontSize: 12.5, minHeight: 0 }}>{children}</div>
);

export const thStyle: CSSProperties = { position: 'sticky', top: 0, background: C.card, textAlign: 'right', padding: '6px 8px', fontFamily: mono, fontSize: 9.5, letterSpacing: '.06em', fontWeight: 600, color: C.soft, borderBottom: '1px solid ' + C.line2, whiteSpace: 'nowrap', zIndex: 1 };
export const tdStyle: CSSProperties = { padding: '4px 8px', textAlign: 'right', fontFamily: mono, fontSize: 11, borderBottom: '1px solid ' + C.line, whiteSpace: 'nowrap' };

export interface C03App {
  project?: unknown;
  baseline?: unknown;
  leveled?: unknown;
  state?: {
    editRev?: number;
    calcRev?: number;
    gantt?: unknown;
    selection?: unknown;
    tab?: unknown;
    role?: string;
    an?: { timecost?: unknown };
    startDate?: string;
  };
  componentDidUpdate?: (...args: unknown[]) => void;
  __c03Subs?: Set<() => void>;
}

export interface C03Api {
  app: C03App;
  role?: () => string;
}

// Windows re-render when the App does: one hook on the instance's componentDidUpdate (installed once), plus a slow poll as a fallback for
// changes made without setState (the project object is replaced, then editRev bumped, so the hook sees them).
function appSubscribe(app: C03App, fn: () => void): () => void {
  if (!app.__c03Subs) {
    const subs = new Set<() => void>();
    const orig = app.componentDidUpdate;
    app.componentDidUpdate = function (...a: unknown[]) {
      if (orig) orig.apply(app, a);
      subs.forEach((f) => f());
    };
    app.__c03Subs = subs;
  }
  app.__c03Subs.add(fn);
  return () => { app.__c03Subs?.delete(fn); };
}

/** A value that follows the app: re-renders the window when the project object, the edit counter or the profile change. */
export function useAppRev(api: C03Api): [unknown, number | undefined] {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let last: unknown[] | null = null;
    const check = () => {
      const app = api.app, st = app.state || {}, key = [app.project, st.editRev, st.calcRev, app.baseline, st.gantt, st.selection, st.tab, app.leveled, st.role, st.an && st.an.timecost];
      if (!last || key.some((k, i) => k !== last![i])) { last = key; tick(); }
    };
    const off = appSubscribe(api.app, check);
    const id = setInterval(check, 1000);
    check();
    return () => { off(); clearInterval(id); };
  }, [api.app]);
  return [api.app.project, api.app.state && api.app.state.editRev];
}

export const startDateOf = (api: C03Api): string => (api.app.state && api.app.state.startDate) || '2024-07-15';

/** A viewer (the project role of projects/role.js, or the workspace api's role) may look but not change anything. */
export const isViewer = (api: C03Api): boolean => getRole() === 'viewer' || (api.role ? api.role() === 'viewer' : false);
/** isViewer as a hook: follows the role, so a role change shows without reopening the window. */
export function useViewer(api: C03Api): boolean {
  const r = useRole();
  return r === 'viewer' || (api.role ? api.role() === 'viewer' : false);
}
