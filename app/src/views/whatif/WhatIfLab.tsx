import type { ChangeEvent, DragEvent, MutableRefObject, ReactElement } from 'react';
import React, { useEffect, useRef, useState } from 'react';
import { Select } from '../../design/ui/index.jsx';
import { readSchedule } from '../../io/readSchedule.js';
import { readXerArchive } from '../../io/xerArchive.ts';
import { listWorkbookSheets } from '../../io/xlsxGantt.js';
import { engineApi } from '../../engine/engineApi.js';
import { buildConstruction } from '../../engine/engine.js';
import { guardUpload, sizeProblem } from '../../io/uploadGuard.js';
import { studySource } from '../../workspace/logic/whatIfFile.js';
import * as G from '../../workspace/logic/gridcraftBridge.js';
import { labels } from './labels.ts';
import { confirmDialog } from '../../util/appDialog.ts';
import type { WhatIfLiveContext, WhatIfRestoredState } from './Study.tsx';
import Study from './Study.tsx';
import DeliveryRaw from './Delivery.jsx';
const Delivery = DeliveryRaw as unknown as (props: Record<string, unknown>) => ReactElement | null;
import type { WhatIfEdit, WhatIfRun, WhatIfSource } from './Inspector.tsx';
import './whatif.css';

interface WorkbookRef {
  name: string;
  bytes: Uint8Array;
}

interface PendingBookChange {
  diff: { total: number; changes: Array<{ sheet: string; ref: string; was: string; now: string }> };
  bytes: Uint8Array;
  name: string;
}

interface ArchiveEntry {
  name: string;
  bytes: Uint8Array;
}

interface ArchiveBundle {
  name: string;
  files: ArchiveEntry[];
}

interface WorkbookSheetMeta {
  name: string;
  hidden?: boolean;
}

interface WhatIfSession {
  id: number;
  src?: WhatIfSource;
  book?: WorkbookRef | null;
  sheets: WorkbookSheetMeta[];
  name: string;
  live?: WhatIfLiveContext | null;
  note?: string;
  archive?: ArchiveBundle | null;
  restored?: WhatIfRestoredState | null;
}

interface RebuildResumePayload {
  source?: Uint8Array;
  model: {
    src: WhatIfSource;
    plans: Array<{ name: string; s: { edits: WhatIfEdit[]; spare?: Record<string, string> }; labRun: WhatIfRun }>;
    title: string;
    target?: string;
    deadline?: string;
    input: { lab: { ext: string } };
  };
}

type OpenableInput = File | WorkbookRef | ArchiveEntry | null;

const types = '.xlsx,.xlsm,.xer,.slv,.csv,.xml,.p6xml';
const excel = (name: string) => /\.xls[mx]$/i.test(name);

async function fromDesktop(): Promise<File | null> {
  const token = new URLSearchParams(window.location.hash.slice(1)).get('open');
  if (!token) return null;
  history.replaceState(null, '', location.pathname + location.search);
  if (location.hostname !== '127.0.0.1' || !/^[a-f0-9]{32,128}$/.test(token)) throw new Error(labels().expired);
  const r = await fetch('/__solv_open', { method: 'POST', referrerPolicy: 'same-origin', credentials: 'omit', redirect: 'error', cache: 'no-store', headers: { 'X-Solvarium-Open': token } });
  if (!r.ok) throw new Error(labels().expired);
  const name = decodeURIComponent(r.headers.get('X-Solvarium-Name') || '');
  if (!name || /[\\/]/.test(name) || sizeProblem(Number(r.headers.get('content-length')))) throw new Error(labels().fileError);
  return new File([await r.blob()], name);
}

interface SheetProps {
  book: WorkbookRef;
  show: boolean;
  accept: (pending: PendingBookChange) => void;
  mark: (dirty: boolean) => void;
  agents: (() => void) | null;
}

function Sheet({ book, show, accept, mark, agents }: SheetProps) {
  const L = labels(), frame = useRef<HTMLIFrameElement | null>(null);
  const [status, set] = useState('checking'), [pending, propose] = useState<PendingBookChange | null>(null), [error, fail] = useState('');
  const send = () => {
    const copy = book.bytes.slice();
    frame.current?.contentWindow?.postMessage(G.openMessage(book.name, copy), location.origin, [copy.buffer]);
  };
  useEffect(() => {
    let live = true;
    const timeout = setTimeout(() => { if (live) fail(L.gridFail); }, 30000);
    const receive = (e: MessageEvent) => {
      if (!G.trusted(e, frame.current?.contentWindow, location.origin)) return;
      const m = G.parse(e.data) as { type: string; error?: string; dirty?: boolean; bytes?: Uint8Array; name?: string } | null;
      if (!m) return;
      if (m.type === 'ready') { clearTimeout(timeout); fail(''); set('ready'); send(); }
      if (m.type === 'failed') { clearTimeout(timeout); fail(m.error || L.gridFail); }
      if (m.type === 'dirty' && m.dirty) mark(true);
      if (m.type === 'save' && m.bytes && m.name) {
        try {
          const bad = guardUpload(m.bytes, m.name); if (bad) throw new Error(bad);
          const diff = G.diffBooks(book.bytes, m.bytes) as PendingBookChange['diff'];
          propose(diff.total ? { diff, bytes: m.bytes, name: m.name } : null);
          mark(diff.total > 0); fail('');
        } catch (err) { fail(err instanceof Error ? err.message : String(err)); }
      }
    };
    window.addEventListener('message', receive);
    fetch('/gridcraft/gridcraft.build.json', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then((stamp: { app?: string; commit?: string } | null) => {
      if (!live) return;
      if (stamp?.app === 'gridcraft' && /^[a-f0-9]{40}$/.test(stamp.commit || '')) set('loading');
      else { clearTimeout(timeout); fail(L.noGrid); }
    }).catch(() => { if (live) { clearTimeout(timeout); fail(L.noGrid); } });
    return () => { live = false; clearTimeout(timeout); window.removeEventListener('message', receive); };
  }, [book]);
  return <div className="wi-book" hidden={!show}>
    <div className="wi-line"><b>{L.book}</b><span>{L.gridBlurb}</span>{agents && <button disabled={!!pending} onClick={agents}>{L.agents}</button>}</div>
    {error ? <p role="alert">{error}</p> : status !== 'ready' && <p role="status">{L.gridWait}</p>}
    {status !== 'checking' && <iframe title={L.grid} ref={frame} data-testid="wi-frame" data-ready={status} src="/gridcraft/index.html?host=parent" referrerPolicy="same-origin" />}
    {pending && <div className="wi-pending"><div className="wi-line"><b>{L.gridPending} · {pending.diff.total}</b>
      <button onClick={() => { propose(null); mark(false); send(); }}>{L.discard}</button><button className="wi-primary" onClick={() => accept(pending)}>{L.useCopy}</button></div>
      <table><thead><tr>{[L.sheet, L.ref, L.old, L.next].map(s => <th key={s}>{s}</th>)}</tr></thead><tbody>{pending.diff.changes.map(c => <tr key={c.sheet + ':' + c.ref}><td>{c.sheet}</td><td>{c.ref}</td><td>{c.was}</td><td>{c.now}</td></tr>)}</tbody></table></div>}
  </div>;
}

export interface WhatIfLabProps {
  app?: WhatIfLiveContext['app'] | null;
  book?: WorkbookRef | null;
  close?: () => void;
  exit?: MutableRefObject<(() => Promise<void>) | null> | null;
}

export default function WhatIfLab({ app, book, close, exit }: WhatIfLabProps) {
  const L = labels(), input = useRef<HTMLInputElement | null>(null), ticket = useRef(0), changes = useRef(false), dirty = useRef(false);
  const [session, update] = useState<WhatIfSession | null>(null), [view, see] = useState('edit'), [busy, wait] = useState(false), [error, fail] = useState('');
  const [grid, loadGrid] = useState(false);
  const [rebuild, request] = useState<{ file: OpenableInput } | null>(null);
  const canLeave = async () => !(changes.current || dirty.current) || confirmDialog({ title: L.discard, message: L.confirm, confirmLabel: L.discard, tone: 'danger', testid: 'wi-leave' });
  const leave = async () => { if (await canLeave()) close?.(); };
  if (exit) exit.current = leave;
  const changeView = (k: string) => { if (k === 'grid') loadGrid(true); see(k); };
  const resume = async (result: RebuildResumePayload) => {
    if (!(await canLeave())) return false;
    const { src, plans, title, target, deadline, input: inp } = result.model;
    const fileBook = result.source ? { name: title + '.' + inp.lab.ext, bytes: result.source } : null;
    const restored = plans.map(p => ({ name: p.name, edits: p.s.edits, run: p.labRun, spare: p.s.spare || {}, reviewed: true }));
    dirty.current = false; changes.current = false;
    update({ id: ++ticket.current, src, book: fileBook, sheets: fileBook ? listWorkbookSheets(fileBook.bytes) as WorkbookSheetMeta[] : [], name: fileBook?.name || title, restored: { cases: restored, target, deadline } });
    fail(''); see(fileBook ? 'layout' : 'edit'); loadGrid(false); return true;
  };
  const open = async (file: OpenableInput, sheet?: string | null, live?: WhatIfLiveContext | null, initial = false, archive: ArchiveBundle | null = null) => {
    if (file && /\.(zip|json)$/i.test(file.name)) { request({ file }); return; }
    if (!initial && !(await canLeave())) return;
    const id = ++ticket.current;
    wait(true); fail('');
    try {
      await engineApi.load();
      let src: WhatIfSource | undefined, fileBook: WorkbookRef | undefined, sheets: WorkbookSheetMeta[] = [], name = '', note = '';
      if (live) {
        name = live.project.name || L.schedule;
        src = studySource({ project: live.project, meta: { day0: live.day0 } } as never) as unknown as WhatIfSource;
      } else if (archive) {
        const rejected: string[] = [];
        for (const entry of file ? [file as ArchiveEntry] : archive.files) {
          try {
            src = studySource(readSchedule(entry.bytes, entry.name) as never) as unknown as WhatIfSource;
            name = entry.name;
            break;
          } catch (e) { rejected.push(entry.name + ': ' + (e instanceof Error ? e.message : String(e))); }
        }
        if (!src) throw new Error(rejected[0]);
        note = rejected.join(' · ');
      } else {
        if (!file || !types.split(',').some(ext => file.name.toLowerCase().endsWith(ext))) throw new Error(L.fileError);
        name = file.name;
        const rawSize = 'size' in file ? file.size : file.bytes?.length;
        const big = sizeProblem(rawSize);
        if (big) throw new Error(big);
        const bytes = 'arrayBuffer' in file && typeof file.arrayBuffer === 'function' ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array((file as WorkbookRef).bytes);
        const problem = guardUpload(bytes, name);
        if (problem) throw new Error(problem);
        if (excel(name)) {
          sheets = listWorkbookSheets(bytes) as WorkbookSheetMeta[];
          fileBook = { name, bytes };
        }
        try {
          const read = readSchedule(bytes, name, { sheet }) as { meta: { sheetName?: string } };
          if (sheet && read.meta.sheetName !== sheet) throw new Error(L.gridOnly);
          src = studySource(read as never) as unknown as WhatIfSource;
        } catch (e) {
          if (!fileBook || session || sheet) throw e;
          note = L.gridOnly + ' ' + (e instanceof Error ? e.message : String(e));
        }
      }
      if (id !== ticket.current) return;
      dirty.current = false; changes.current = false;
      update({ id, src, book: fileBook || null, sheets, name, live, note, archive });
      see(src ? (fileBook && src.layout === 'gantt' ? 'layout' : 'edit') : 'grid'); loadGrid(!!fileBook && !src);
    } catch (e) { if (ticket.current === id) fail(e instanceof Error ? e.message : String(e)); }
    finally { if (id === ticket.current) wait(false); }
  };
  const openArchive = (bytes: Uint8Array, name: string): boolean => {
    const files = readXerArchive(bytes) as ArchiveEntry[] | null;
    if (!files) return false;
    open(null, null, null, false, { name, files });
    return true;
  };
  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => { if (changes.current || dirty.current) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', before);
    if (book) open(book, null, null, true);
    else if (app) open(null, null, { project: app.project, day0: app.state.startDate || app.project.startDate || '', app }, true);
    else {
      document.title = L.product + ' · ' + L.lab;
      fromDesktop().then(f => { if (f && !ticket.current) open(f, null, null, true); }).catch((e: unknown) => fail(e instanceof Error ? e.message : String(e)));
    }
    return () => { ticket.current++; window.removeEventListener('beforeunload', before); };
  }, []);
  const sample = () => open(null, null, { project: buildConstruction() as WhatIfLiveContext['project'], day0: '2027-01-04', app: undefined as unknown as WhatIfLiveContext['app'] });
  const src = session?.src;
  const show = (k: 'layout' | 'edit' | 'agents' | 'compare' | 'waits' | 'checks' | 'grid') => <button key={k} className="wi-tab" disabled={!src && k !== 'grid'} data-testid={'wi-' + k} aria-pressed={view === k} onClick={() => changeView(k)}>{L[k]}</button>;
  return <main className="wi-lab" data-screen="S09" data-feature="F80" data-testid="wi-lab" onDragOver={(e: DragEvent<HTMLElement>) => e.preventDefault()} onDrop={(e: DragEvent<HTMLElement>) => { e.preventDefault(); if (e.dataTransfer.files.length === 1) open(e.dataTransfer.files[0]); else fail(L.fileError); }}>
    <div className="wi-top"><div className="wi-brand"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="0" y="0" width="24" height="24" rx="6" fill="currentColor" /><path d="M5 7h9M9 12h10M5 17h7" stroke="var(--on-accent)" strokeWidth="2.4" strokeLinecap="round" /></svg><strong>{L.product}</strong><span>/</span>{L.lab}</div>
      <span className="wi-filename" title={session?.archive?.name ?? session?.name}>{session?.archive?.name ?? session?.name}</span>
      <span className="wi-safe">{L.private}</span><input hidden type="file" data-testid="wi-file" ref={input} accept={types + ',.zip,.json'} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) open(f); }} />
      <Delivery again test="wi-rebuild" disabled={busy} request={rebuild} resume={resume} openArchive={openArchive} />
      <button disabled={busy} onClick={() => input.current?.click()}>{L.open}</button>{close && <button onClick={leave}>{L.close}</button>}
    </div>
    {busy && <div className="wi-alert" role="status">{L.reading}</div>}
    {error && <div className="wi-alert wi-error" role="alert">{error}<button onClick={() => fail('')}>{L.close}</button></div>}
    {!session && !busy && <div className="wi-welcome"><div className="wi-drawing" aria-hidden="true">{[0, 1, 2, 3].map(i => <i key={i} />)}</div><h1>{L.landing}</h1><p>{L.drop}</p><div className="wi-line"><button className="wi-primary" onClick={() => input.current?.click()}>{L.choose}</button><button onClick={sample}>{L.example}</button></div><small>{L.formats}</small></div>}
    {session && <>{session.archive && <div className="wi-archive"><label>{L.archiveSchedule} <Select data-testid="wi-xer-schedule" disabled={busy} value={session.name} onChange={(e: ChangeEvent<HTMLSelectElement>) => {
      const file = session.archive?.files.find(f => f.name === e.target.value);
      if (file) open(file, null, null, false, session.archive);
    }}>{session.archive.files.map(f => <option key={f.name} value={f.name}>{f.name}</option>)}</Select></label></div>}<nav className="wi-nav" aria-label={L.lab}>{([...(src?.layout === 'gantt' && session.book ? ['layout' as const] : []), 'edit' as const, 'agents' as const, 'compare' as const, 'waits' as const, 'checks' as const, ...(session.book ? ['grid' as const] : [])]).map(show)}
      {session.sheets.length > 0 && <label>{L.sheet}<Select data-testid="wi-sheet" value={src?.meta.sheetName || ''} onChange={(e: ChangeEvent<HTMLSelectElement>) => open(session.book || null, e.target.value)}>
        {!src?.meta.sheetName && <option value="" disabled>{L.choose}</option>}{session.sheets.map(s => <option value={s.name} key={s.name}>{s.name}{s.hidden ? ' (' + L.hidden + ')' : ''}</option>)}
      </Select></label>}
    </nav>{session.note && <div className="wi-alert" role="status">{session.note}</div>}
    {src && <Study key={session.id} restored={session.restored} src={src} book={session.book || null} view={view} see={changeView} live={session.live} mark={changes} name={session.name} />}
    {grid && session.book && <Sheet key={'book' + session.id} book={session.book} show={view === 'grid'} agents={src ? () => changeView('agents') : null} mark={v => { dirty.current = v; }} accept={p => open(p, src?.meta.sheetName)} />}
    </>}
  </main>;
}
