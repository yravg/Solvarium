// Shared bits of the field windows F126-F129 (XLG-100..139): tabs, a plain table, a file / folder picker and a paste box. Strings ws.xlgfield.*.
import React, { useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import { Btn as RawBtn } from './c08kit.tsx';
import { addStrings } from '../../i18n/index.js';
import xlgfield from '../../i18n/ws/xlgfield.json' with { type: 'json' };
import { keyActivate } from '../../util/keyActivate.ts';
addStrings(xlgfield);
export { RawBtn as Btn };

const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;

export const ROOT: CSSProperties = { display: 'grid', gridTemplateRows: 'auto 1fr', gap: 8, height: '100%', minHeight: 0 };
export const muted: CSSProperties = { fontSize: 11, color: 'var(--muted)' };

export interface FieldTabsProps {
  t: (key: string, vars?: Record<string, unknown>) => string;
  tabs: string[];
  tab: string;
  setTab: (tab: string) => void;
  id: string;
}

export function Tabs({ t, tabs, tab, setTab, id }: FieldTabsProps) {
  return (
    <div role="tablist" aria-label={t('ws.xlgfield.tabs')} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {tabs.map((k) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={id + '-tab-' + k} title={t('ws.xlgfield.d_' + k)} onClick={() => setTab(k)}
          style={{ padding: '4px 10px', border: '1px solid ' + (tab === k ? '#3F76A6' : '#D4D4D4'), borderRadius: 6, background: tab === k ? '#F0F0F0' : '#FFF', cursor: 'pointer', fontSize: 12 }}>
          {t('ws.xlgfield.t_' + k)}
        </button>
      ))}
    </div>
  );
}

export interface FieldTableProps<Row extends Record<string, unknown> = Record<string, unknown>> {
  cols: Array<[string, string]>;
  rows: Row[];
  testid: string;
  empty?: string;
  caption?: string;
  onRow?: (row: Row, index: number) => void;
  sel?: number;
}

/** cols: [[key, label]]; rows: objects. Empty rows show `empty`. */
export function Table<Row extends Record<string, unknown> = Record<string, unknown>>({ cols, rows, testid, empty, caption, onRow, sel }: FieldTableProps<Row>) {
  if (!rows.length) return <div style={muted} data-testid={testid + '-empty'}>{empty}</div>;
  return (
    <table data-testid={testid} style={{ borderCollapse: 'collapse', fontSize: 11, width: '100%' }}>
      {caption ? <caption style={{ textAlign: 'left', fontWeight: 600, padding: '2px 0' }}>{caption}</caption> : null}
      <thead><tr>{cols.map(([k, l]) => <th key={k} scope="col" style={{ textAlign: 'left', borderBottom: '1px solid var(--line-2)', padding: '2px 6px' }}>{l}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => (
        <tr key={i} data-testid={testid + '-row'} onClick={onRow ? () => onRow(r, i) : undefined} aria-selected={onRow ? sel === i : undefined}
          style={{ cursor: onRow ? 'pointer' : 'default', background: sel === i ? '#F0F0F0' : 'transparent' }} tabIndex={onRow ? 0 : undefined} onKeyDown={keyActivate(onRow ? () => onRow(r, i) : undefined)}>
          {cols.map(([k]) => <td key={k} style={{ borderBottom: '1px solid #EEE7D8', padding: '2px 6px' }}>{r[k] == null || r[k] === '' ? '-' : String(r[k])}</td>)}
        </tr>))}</tbody>
    </table>
  );
}

export interface FieldFilePickProps {
  label: string;
  title?: string;
  accept?: string;
  multiple?: boolean;
  dir?: boolean;
  onFiles: (files: File[]) => void;
  testid: string;
}

/** a hidden file input behind a button; dir = pick a whole folder (paths only are used unless onFiles reads them) */
export function FilePick({ label, title, accept, multiple, dir, onFiles, testid }: FieldFilePickProps) {
  const ref = useRef<HTMLInputElement | null>(null);
  const extra: Record<string, string> = dir ? { webkitdirectory: '', directory: '' } : {};
  return (
    <>
      <Btn onClick={() => ref.current && ref.current.click()} data-testid={testid} title={title}>{label}</Btn>
      <input ref={ref} type="file" accept={accept} multiple={multiple || dir} {...extra} style={{ display: 'none' }} aria-label={label} data-testid={testid + '-input'}
        onChange={(e: ChangeEvent<HTMLInputElement>) => { const f = Array.from(e.target.files || []); e.target.value = ''; if (f.length) onFiles(f); }} />
    </>
  );
}

export interface FieldPasteProps {
  t: (key: string, vars?: Record<string, unknown>) => string;
  label: string;
  hint?: string;
  onRead: (text: string) => void;
  testid: string;
}

/** a paste box: the text stays in this box only until Read; onRead(text) gets it and the box clears */
export function Paste({ t, label, hint, onRead, testid }: FieldPasteProps) {
  const [v, setV] = useState<string>('');
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <label style={{ fontSize: 11, fontWeight: 600 }} htmlFor={testid + '-box'}>{label}</label>
      <textarea id={testid + '-box'} value={v} onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setV(e.target.value)} rows={4} placeholder={hint} data-testid={testid + '-box'} title={hint}
        style={{ fontFamily: 'monospace', fontSize: 11, width: '100%', boxSizing: 'border-box' }} />
      <span><Btn kind="primary" disabled={!v.trim()} onClick={() => { const text = v; setV(''); onRead(text); }} data-testid={testid + '-read'} title={t('ws.xlgfield.read_tip')}>{t('ws.xlgfield.read')}</Btn></span>
    </div>
  );
}

export const Err = ({ msg, testid }: { msg?: string; testid?: string }) => (msg ? <div role="alert" data-testid={testid} style={{ color: '#9B2C2C', fontSize: 12 }}>{msg}</div> : null);
export const Note = ({ msg, testid }: { msg?: string; testid?: string }) => (msg ? <div role="status" data-testid={testid} style={{ fontSize: 11 }}>{msg}</div> : null);
