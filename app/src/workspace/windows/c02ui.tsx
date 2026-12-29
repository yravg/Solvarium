// Small building blocks shared by the c02 windows (F03 F04 F15 F21 F61 F69): panels, dense tables, segmented controls, notes, a row menu.
// Inline styles over the app's tokens (styles.css :root), so the windows match the app chrome without touching the shared stylesheet.
import React, { useEffect } from 'react';
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { pressable } from '../logic/gridA11y.ts';
import './c02.css';

export const mono: CSSProperties = { fontFamily: 'var(--font-mono)' };
export const lbl: CSSProperties = { fontFamily: 'var(--font-mono)', fontSize: 9.5, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--muted)' };
export const inp: CSSProperties = { height: 26, border: '1px solid var(--line-2)', borderRadius: 6, background: '#fff', padding: '0 7px', fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text)', minWidth: 0 };

export interface RootProps {
  children?: ReactNode;
  testid?: string;
}
export function Root({ children, testid }: RootProps) {
  return <div className="an" data-testid={testid} style={{ height: '100%', display: 'flex', flexDirection: 'column', background: 'var(--panel)', fontSize: 12.5, color: 'var(--text)', minHeight: 0 }}>{children}</div>;
}

export interface StripProps {
  title?: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
}
// header strip: title, sub, tabs and actions on one row
export function Strip({ title, sub, children }: StripProps) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid var(--line)', flexWrap: 'wrap', background: 'var(--card)' }}>
      <span style={{ ...lbl, color: 'var(--text)', fontWeight: 700, fontSize: 10.5 }}>{title}</span>
      {sub ? <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{sub}</span> : null}
      <span style={{ flex: 1 }} />
      {children}
    </div>
  );
}

export interface PanelProps {
  title?: ReactNode;
  sub?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  testid?: string;
  style?: CSSProperties;
  bodyStyle?: CSSProperties;
}
export function Panel({ title, sub, right, children, testid, style, bodyStyle }: PanelProps) {
  return (
    <section data-testid={testid} style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10, minWidth: 0, display: 'flex', flexDirection: 'column', ...style }}>
      {title ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 12px 6px', borderBottom: '1px solid var(--track)' }}>
          <span style={{ ...lbl, color: 'var(--text)', fontWeight: 700 }}>{title}</span>
          {sub ? <span style={{ fontSize: 11, color: 'var(--muted)' }}>{sub}</span> : null}
          <span style={{ flex: 1 }} />{right}
        </div>
      ) : null}
      <div style={{ padding: '8px 12px', minWidth: 0, ...bodyStyle }}>{children}</div>
    </section>
  );
}

export interface SegOption<T extends string = string> {
  k: T;
  label: ReactNode;
  disabled?: boolean;
  title?: string;
}
export interface SegProps<T extends string = string> {
  options: SegOption<T>[];
  value: T;
  onChange?: (k: T) => void;
  testid?: string;
  disabled?: boolean;
}
export function Seg<T extends string = string>({ options, value, onChange, testid, disabled }: SegProps<T>) {
  return (
    <span className="seg" data-testid={testid}>
      {options.map(o => (
        <button key={o.k} type="button" className={'pill' + (o.k === value ? ' on' : '')} data-k={o.k} disabled={disabled || o.disabled} title={o.title || ''}
          onClick={() => !disabled && onChange && onChange(o.k)}>{o.label}</button>
      ))}
    </span>
  );
}

export interface BtnProps {
  children?: ReactNode;
  kind?: string;
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  testid?: string;
  title?: string;
  small?: boolean;
  style?: CSSProperties;
}
export function Btn({ children, kind, onClick, disabled, testid, title, small = true, style }: BtnProps) {
  return <button type="button" className={'btn' + (small ? ' sm' : '') + (kind ? ' ' + kind : '')} onClick={onClick} disabled={disabled} data-testid={testid} title={title} style={{ ...(disabled ? { opacity: .5, cursor: 'default' } : {}), ...style }}>{children}</button>;
}

export type NoteKind = 'ok' | 'warn' | 'bad' | 'info';
const NOTE: Record<NoteKind, [string, string, string]> = { ok: ['#E3EEE6', 'var(--ok-ink)', '#CFCFCF'], warn: ['#F8EED6', '#7A5410', '#E3CD98'], bad: ['#F7DDD4', 'var(--bad-ink)', '#EBB9AC'], info: ['var(--card-2)', 'var(--text)', 'var(--line)'] };
export interface NoteProps {
  kind?: NoteKind;
  children?: ReactNode;
  testid?: string;
  style?: CSSProperties;
}
export function Note({ kind = 'info', children, testid, style }: NoteProps) {
  const [bg, fg, bd] = NOTE[kind] || NOTE.info;
  return <div data-testid={testid} role={kind === 'bad' ? 'alert' : undefined} style={{ background: bg, color: fg, border: '1px solid ' + bd, borderRadius: 8, padding: '6px 10px', fontSize: 12, lineHeight: 1.4, ...style }}>{children}</div>;
}

export type TagKind = 'ok' | 'warn' | 'bad' | 'ink' | string;
export interface TagProps {
  kind?: TagKind;
  children?: ReactNode;
  title?: string;
  testid?: string;
}
export function Tag({ kind, children, title, testid }: TagProps) {
  const map: Record<string, [string, string]> = { ok: ['#E3EEE6', 'var(--ok-ink)'], warn: ['#F5E9CC', '#7A5410'], bad: ['#F7DDD4', 'var(--bad-ink)'], ink: ['var(--ink)', 'var(--on-ink-2)'] };
  const c = (kind && map[kind]) || ['var(--card-2)', '#4D5A50'];
  return <span title={title} data-testid={testid} style={{ display: 'inline-block', fontFamily: 'var(--font-mono)', fontSize: 10, fontWeight: 600, letterSpacing: '.04em', padding: '1px 7px', borderRadius: 99, background: c[0], color: c[1], whiteSpace: 'nowrap' }}>{children}</span>;
}

export interface FieldProps {
  label: ReactNode;
  children?: ReactNode;
  style?: CSSProperties;
}
export function Field({ label, children, style }: FieldProps) {
  return <label style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, ...style }}><span style={lbl}>{label}</span>{children}</label>;
}

export interface TableCol<R = Record<string, unknown>> {
  k: string;
  label?: ReactNode;
  w?: string;
  align?: CSSProperties['textAlign'];
  mono?: boolean;
  wrap?: boolean;
  title?: string;
  render?: (row: R) => ReactNode;
}
export interface TableProps<R = Record<string, unknown>> {
  cols: TableCol<R>[];
  rows: R[];
  rowKey?: (row: R) => string | number;
  selected?: string | number | (string | number)[] | null;
  onSelect?: (key: string | number, e: unknown) => void;
  onOpen?: (key: string | number) => void;
  onMenu?: (key: string | number, e: MouseEvent<HTMLDivElement>) => void;
  testid?: string;
  empty?: ReactNode;
  maxHeight?: number | string;
  rowStyle?: (row: R) => CSSProperties | undefined;
  rowTestid?: (row: R) => string | undefined;
  gap?: number;
}
// dense table on a CSS grid; cols = [{ k, label, w ('80px' | '1fr'), align, mono, render(row) }]
export function Table<R extends Record<string, unknown> = Record<string, unknown>>({ cols, rows, rowKey = (r) => r.id as string | number, selected, onSelect, onOpen, onMenu, testid, empty, maxHeight, rowStyle, rowTestid, gap = 8 }: TableProps<R>) {
  const tpl = cols.map(c => c.w || '1fr').join(' ');
  const cell = (c: TableCol<R>): CSSProperties => ({ textAlign: c.align || 'left', whiteSpace: c.wrap ? 'normal' : 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...(c.mono ? mono : {}), fontSize: c.mono ? 11.5 : 12, ...(c.wrap ? { padding: '3px 0' } : {}) });
  return (
    <div data-testid={testid} style={{ minWidth: 0, overflow: 'auto', maxHeight }}>
      <div style={{ display: 'grid', gridTemplateColumns: tpl, columnGap: gap, padding: '0 10px', height: 24, alignItems: 'center', borderBottom: '1px solid var(--line)', position: 'sticky', top: 0, background: 'var(--panel)', zIndex: 1 }}>
        {cols.map(c => <span key={c.k} style={{ ...lbl, fontSize: 9, textAlign: c.align || 'left', whiteSpace: 'nowrap', overflow: 'hidden' }} title={c.title || ''}>{c.label}</span>)}
      </div>
      {rows.length === 0 && empty ? <div style={{ padding: '10px', color: 'var(--muted)', fontSize: 12 }}>{empty}</div> : null}
      {rows.map(r => {
        const k = rowKey(r), sel = selected != null && (Array.isArray(selected) ? selected.includes(k) : selected === k);
        return (
          <div key={k} data-testid={rowTestid ? rowTestid(r) : undefined} data-row={k}
            {...(onSelect ? pressable((e: unknown) => onSelect(k, e), onOpen && (() => onOpen(k))) : {})} onDoubleClick={() => onOpen && onOpen(k)}
            onContextMenu={(e: MouseEvent<HTMLDivElement>) => { if (onMenu) { e.preventDefault(); onMenu(k, e); } }}
            style={{ display: 'grid', gridTemplateColumns: tpl, columnGap: gap, padding: '0 10px', minHeight: 26, alignItems: 'center', borderBottom: '1px solid var(--card-2)',
              background: sel ? 'var(--accent-soft)' : 'transparent', cursor: onSelect ? 'pointer' : 'default', ...(rowStyle ? rowStyle(r) : {}) }}>
            {cols.map(c => <span key={c.k} style={cell(c)}>{c.render ? c.render(r) : (r[c.k] as ReactNode)}</span>)}
          </div>
        );
      })}
    </div>
  );
}

export interface MenuItem {
  k?: string;
  label?: ReactNode;
  key?: string;
  disabled?: boolean;
  sep?: boolean;
}
export interface MenuProps {
  at: { x: number; y: number } | null;
  items: MenuItem[];
  onPick: (k: string) => void;
  onClose: () => void;
  testid?: string;
}
// right-click / button menu: items = [{ k, label, key (shortcut text), disabled, sep }]
export function Menu({ at, items, onPick, onClose, testid }: MenuProps) {
  useEffect(() => {
    if (!at) return undefined;
    const close = () => onClose();
    const t = setTimeout(() => window.addEventListener('click', close), 0);
    return () => { clearTimeout(t); window.removeEventListener('click', close); };
  }, [at]);
  if (!at) return null;
  return (
    <div data-testid={testid} role="menu" style={{ position: 'fixed', left: at.x, top: at.y, zIndex: 10050, minWidth: 200, background: 'var(--panel)', border: '1px solid var(--line-2)', borderRadius: 10, boxShadow: 'var(--shadow-pop)', padding: 5 }}>
      {items.map((it, i) => it.sep ? <div key={'s' + i} style={{ height: 1, background: 'var(--line)', margin: '4px 6px' }} /> : (
        <button key={it.k} type="button" role="menuitem" data-k={it.k} disabled={it.disabled} onClick={(e: MouseEvent<HTMLButtonElement>) => { e.stopPropagation(); onClose(); if (!it.disabled && it.k) onPick(it.k); }}
          style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, padding: '6px 9px', border: 0, background: 'transparent', borderRadius: 6, cursor: it.disabled ? 'default' : 'pointer', fontSize: 12.5, fontWeight: 600, color: it.disabled ? 'var(--dim)' : 'var(--text)', textAlign: 'left' }}
          className="hv-paper">
          <span style={{ flex: 1 }}>{it.label}</span>{it.key ? <span style={{ ...mono, fontSize: 10.5, color: 'var(--muted)' }}>{it.key}</span> : null}
        </button>
      ))}
    </div>
  );
}

export interface CheckProps {
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  children?: ReactNode;
  testid?: string;
  disabled?: boolean;
}
export function Check({ checked, onChange, children, testid, disabled }: CheckProps) {
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? .6 : 1 }}>
      <input type="checkbox" checked={!!checked} disabled={disabled} data-testid={testid} onChange={(e) => onChange && onChange(e.target.checked)} />{children}
    </label>
  );
}

export interface DayBarProps {
  ivals?: [number, number][] | null;
  w?: number;
  h?: number;
  color?: string;
}
// a working-time bar: intervals [[s, e]] in minutes over 0..1440
export function DayBar({ ivals, w = 160, h = 10, color = 'var(--ink)' }: DayBarProps) {
  return (
    <span style={{ position: 'relative', display: 'inline-block', width: w, height: h, background: 'var(--track)', borderRadius: 3, verticalAlign: 'middle', overflow: 'hidden' }}>
      {(ivals || []).map(([s, e], i) => <span key={i} style={{ position: 'absolute', left: (s / 1440) * w, width: Math.max(1, ((e - s) / 1440) * w), top: 0, bottom: 0, background: color, borderRadius: 2 }} />)}
    </span>
  );
}
