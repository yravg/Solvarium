// Small kit shared by the c07 windows (F12 F13 F16 F45 F65 F70): the stylesheet (injected with the chunk), chips, buttons, sections, the app-change hook,
// file reading, downloads and the context object the export / publish logic takes from the app.
import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import css from './c07.css?inline';
import { injectCss } from './injectCss.ts';
import { levelResults } from '../logic/levelResults.ts';
import * as CM from '../logic/costModel.js';
import * as CC from '../logic/costCentres.js';
import * as MT from '../logic/materials.js';
import { costBasis } from '../logic/eva.js';
import { makeCtx } from '../logic/ctx.js';
import c07 from '../../i18n/ws/c07.json' with { type: 'json' };

injectCss('c07', css);
// the strings travel with the window chunk, not the main one: registered once, English and Indonesian (other locales fall back to English per key)
addStrings(c07);

export interface C07Api {
  t: (key: string, vars?: Record<string, unknown>) => string;
  project: () => { key?: string; name?: string; activities: unknown[]; [k: string]: unknown };
  engine: () => unknown;
  ext: (id: string) => Record<string, unknown> | null | undefined;
  setExt: (id: string, val: unknown, label?: string) => unknown;
  app: {
    state?: { editRev?: number; tab?: string; display?: unknown };
    leveled?: unknown;
    project?: { name?: string; activities: unknown[] } | null;
    baseline?: { S?: unknown } | null;
    _custom?: unknown;
    downloadBlob?: (name: string, blob: Blob) => void;
    wsShellInfo?: () => { version?: string | number; user?: string };
    exportRes?: () => unknown;
    day0ISO?: () => string;
    exportBase?: () => string;
    calcStamp?: () => string;
    minuteOut?: () => unknown;
  };
}

export const useT = (api: { t: (key: string, vars?: Record<string, unknown>) => string }) =>
  useCallback((k: string, v?: Record<string, unknown>) => api.t('ws.c7.' + k, v), [api]);

/** re-render when the schedule on screen changes (an edit, a replaced project) even when the host does not re-render the window */
export function useRev(api: C07Api | unknown): string {
  const c = api as C07Api;
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const sig = () => { const a = c?.app; return a && a.state ? [a.state.editRev, a.state.tab, a.state.display, a.leveled ? 1 : 0, a.project && a.project.name, a.project && a.project.activities.length].join('|') : ''; };
  useEffect(() => { let last = sig(); const h = setInterval(() => { const s = sig(); if (s !== last) { last = s; tick(); } }, 300); return () => clearInterval(h); }, [c]); // eslint-disable-line react-hooks/exhaustive-deps
  return sig();
}

export interface ChipProps { kind?: string; children?: ReactNode; testid?: string; title?: string; }
export const Chip = ({ kind, children, testid, title }: ChipProps) => <span className={'c7-chip' + (kind ? ' ' + kind : '')} data-testid={testid} title={title}>{children}</span>;

export interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> { kind?: string; children?: ReactNode; testid?: string; }
export const Btn = ({ kind, children, testid, ...p }: BtnProps) => <button type="button" className={'c7-btn' + (kind ? ' ' + kind : '')} data-testid={testid} {...p}>{children}</button>;

export interface CalloutProps { kind?: string; testid?: string; children?: ReactNode; }
/** the note box of the design boards: icon, then text (lead in <b>). kind: info | bad | warn | 'warn lock' */
export const Callout = ({ kind = 'info', testid, children }: CalloutProps) => <div className={'c7-sec callout ' + kind} role={kind === 'bad' ? 'alert' : 'status'} data-testid={testid}><span className="c7-cb">{children}</span></div>;

/** bold first sentence of a note, the rest plain (the design boards' note boxes) */
export const lead = (s: string): ReactNode => { const m = /^(.+?[.:])\s+(.*)$/.exec(s); return m ? <><b>{m[1]}</b> {m[2]}</> : s; };

export interface SecProps { title?: ReactNode; kind?: string; right?: ReactNode; children?: ReactNode; testid?: string; }
export function Sec({ title, kind, right, children, testid }: SecProps) {
  return (
    <section className={'c7-sec' + (kind ? ' ' + kind : '')} data-testid={testid}>
      {title != null ? <h4>{title}{right ? <><span className="c7-grow" />{right}</> : null}</h4> : null}
      {children}
    </section>
  );
}

export interface KpiProps { label: ReactNode; value: ReactNode; sub?: ReactNode; testid?: string; }
export const Kpi = ({ label, value, sub, testid }: KpiProps) => <div className="c7-kpi" data-testid={testid}><b>{value}</b><span>{label}</span>{sub ? <small className="c7-mono">{sub}</small> : null}</div>;

export interface CheckProps { checked?: boolean; onChange?: (checked: boolean) => void; label?: ReactNode; sub?: ReactNode; off?: boolean; testid?: string; }
export function Check({ checked, onChange, label, sub, off, testid }: CheckProps) {
  return (
    <label className={'c7-check' + (off ? ' off' : '')}>
      <input type="checkbox" checked={!!checked} disabled={!!off} onChange={(e) => onChange && onChange(e.target.checked)} data-testid={testid} />
      <span>{label}{sub ? <small>{sub}</small> : null}</span>
    </label>
  );
}

export interface TabsProps<T extends string = string> { tabs: [T, ReactNode][]; value: T; onChange: (id: T) => void; testid?: string; }
export function Tabs<T extends string = string>({ tabs, value, onChange, testid }: TabsProps<T>) {
  return (
    <div className="c7-tabs" role="tablist" aria-label={tr('ws.a11y.sections')} data-testid={testid}>
      {tabs.map(([id, label]) => <button key={id} type="button" role="tab" className="c7-tab" aria-selected={id === value} onClick={() => onChange(id)} data-testid={(testid || 'tab') + '-' + id}>{label}</button>)}
    </div>
  );
}

export interface Finding { code?: string; ids?: string[]; text: ReactNode; }
export interface FindingsProps { list?: Finding[] | null; title: string; kind?: string; testid?: string; }
/** findings of a report: [{ code, ids?, text }] as a list; kind decides the colour of the heading */
export function Findings({ list, title, kind, testid }: FindingsProps) {
  if (!list || !list.length) return null;
  return (
    <Sec title={title + ' (' + list.length + ')'} kind={kind} testid={testid}>
      <ul className="c7-list">{list.map((f, i) => <li key={i} data-testid={testid ? testid + '-' + f.code : undefined}>{f.text}</li>)}</ul>
    </Sec>
  );
}

export interface ReadFile { name: string; bytes: Uint8Array; }
/** FileList -> [{ name, bytes: Uint8Array }] */
export async function readFiles(list: Iterable<File> | ArrayLike<File>): Promise<ReadFile[]> {
  return Promise.all([...Array.from(list)].map(async f => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
}

export interface DropZoneProps {
  onFiles: (files: ReadFile[]) => void;
  label: ReactNode;
  accept?: string;
  multiple?: boolean;
  testid?: string;
  folderLabel?: ReactNode;
}
/** a drop zone + file picker: onFiles([{ name, bytes }]) */
export function DropZone({ onFiles, label, accept, multiple = true, testid, folderLabel }: DropZoneProps) {
  const [over, setOver] = useState(false), ref = useRef<HTMLInputElement | null>(null), dirRef = useRef<HTMLInputElement | null>(null);
  const exts = accept ? accept.split(',').map(x => x.trim().toLowerCase()) : null;
  const folderFiles = (list: FileList | null) => [...Array.from(list || [])].filter(f => !exts || exts.some(x => f.name.toLowerCase().endsWith(x)));
  const dirAttrs = { webkitdirectory: '', directory: '' } as Record<string, string>;
  return (
    <div className={'c7-drop' + (over ? ' over' : '')} data-testid={testid}
      onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={async e => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) onFiles(await readFiles(e.dataTransfer.files)); }}>
      <div>{label}</div>
      <div style={{ marginTop: 8 }}><Btn onClick={() => ref.current && ref.current.click()} testid={testid && testid + '-pick'}>{'…'}</Btn>
        <input ref={ref} type="file" multiple={multiple} accept={accept} style={{ display: 'none' }} data-testid={testid ? testid + '-input' : undefined} onChange={async e => { if (e.target.files && e.target.files.length) onFiles(await readFiles(e.target.files)); e.target.value = ''; }} />
        {folderLabel ? <>
          <Btn onClick={() => dirRef.current && dirRef.current.click()} data-testid={testid && testid + '-folder'}>{folderLabel}</Btn>
          <input ref={dirRef} type="file" {...dirAttrs} multiple style={{ display: 'none' }} data-testid={testid ? testid + '-folder-input' : undefined} onChange={async e => { const fs = folderFiles(e.target.files); if (fs.length) onFiles(await readFiles(fs)); e.target.value = ''; }} />
        </> : null}</div>
    </div>
  );
}

export const mimeOf = (name: string): string => (/\.xml$/i.test(name) ? 'application/xml' : /\.json$/i.test(name) ? 'application/json' : /\.csv$/i.test(name) ? 'text/csv' : /\.html$/i.test(name) ? 'text/html' : /\.svg$/i.test(name) ? 'image/svg+xml' : /\.zip$/i.test(name) ? 'application/zip' : /\.ics$/i.test(name) ? 'text/calendar' : /\.xlsx$/i.test(name) ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/octet-stream');
export function download(api: C07Api | unknown, name: string, bytes: BlobPart, mime?: string): void {
  const app = (api as C07Api | null | undefined)?.app; const blob = new Blob([bytes], { type: mime || mimeOf(name) });
  if (app?.downloadBlob) app.downloadBlob(name, blob);
}

/** the context the export / publish logic reads from the open project */
export function exportCtx(api: C07Api, extra: Record<string, unknown> = {}) {
  const app = api.app, p = api.project(), custom = app._custom && p.key === 'custom' ? app._custom : null;
  let resourceLinks: { from: string; to: string }[] = []; try { const r = levelResults(app) as { links?: { from: string; to: string }[] } | null; resourceLinks = r && r.links ? r.links.map(l => ({ from: l.from, to: l.to })) : []; } catch { /* no levelling run */ }
  let info: { version?: string | number; user?: string } = {}; try { info = app.wsShellInfo ? app.wsShellInfo() : {}; } catch { /* no shell info */ }
  return { E: api.engine(), project: p, cpm: app.baseline, res: app.exportRes ? app.exportRes() : app.baseline, startISO: app.day0ISO ? app.day0ISO() : '2024-07-15', base: app.exportBase ? app.exportBase() : p.name,
    stamp: app.calcStamp ? app.calcStamp() : '', custom, minute: app.minuteOut ? app.minuteOut() : null, resourceLinks, hoursPerDay: 8, versionLabel: info.version ? String(info.version) : '', user: info.user || '',
    // the cost centres of the project (F58) and, per centre, the cost the F32 calculation books on each activity (lazy: only the MS Project cost option asks)
    costCentres: () => CC.normalizeCentres(api.ext('F58')).centres.map((c: { id: string; code: string; name: string }) => ({ id: c.id, code: c.code, name: c.name })),
    costByAct: (centreId: string) => { try { const cpm = app.baseline; if (!cpm || !cpm.S) return null; const calc = CM.calcModel(CM.normalizeModel(api.ext('F32'), p), makeCtx(p, cpm, app.day0ISO ? app.day0ISO() : '2024-07-15'), { materials: MT.normalizeMaterials(api.ext('F59')) }); return costBasis(calc, CC.normalizeCentres(api.ext('F58')), { kind: 'centre', centre: centreId }); } catch { return null; } },
    ...extra };
}

export interface F70Data {
  docs: Record<string, unknown>[];
  books: Record<string, unknown>[];
  audit: Record<string, unknown>[];
  [k: string]: unknown;
}
// ---- F70's data on the project (documents, reference books, audit) is written by more than one window
export const f70Get = (api: C07Api): F70Data => ({ docs: [], books: [], audit: [], ...(api.ext('F70') || {}) });
export const f70Set = (api: C07Api, patch: Partial<F70Data>, label?: string) => api.setExt('F70', { ...f70Get(api), ...patch }, label);
