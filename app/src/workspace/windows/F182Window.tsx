import WhatIfButton from '../../views/whatif/WhatIfButton.jsx';
// F182 GridCraft: upstream GridCraft in a same-origin frame (?host=parent), talking through the postMessage bridge (logic/gridcraftBridge.js).
// A workbook arrives as props { name, bytes, token } (F115 "Edit in GridCraft", F127 "Open in GridCraft") or from the picker. GridCraft's save never
// edits anything: it becomes a pending change with a cell diff, accepted or rejected here, with undo of the last accept. The accepted workbook
// stays in this window (and can be downloaded); it does not write back into the schedule.
// shortcut: the review state lives in this window only (not in the project), so closing the window drops it; upgrade when a workbook store exists.
import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Btn, useAppRev, downloadBytes } from './c08kit.tsx';
import { FilePick, muted, Err } from './fieldkit.tsx';
import { sizeProblem } from '../../io/uploadGuard.js';
import { writeXlsx } from '../../analysis/quality/xlsx.js';
import { addStrings } from '../../i18n/index.js';
import gridcraft from '../../i18n/ws/gridcraft.json' with { type: 'json' };
import * as G from '../logic/gridcraftBridge.js';
import * as M from '../logic/milestoneHandoff.js';
import { orgRequest } from '../logic/collab.js';
import { auditOrg } from '../../projects/auditLog.js';
addStrings(gridcraft);

interface GridBook {
  name: string;
  bytes: Uint8Array;
}

interface PendingDiff {
  id: string;
  name: string;
  diff: {
    total: number;
    changes: { sheet: string; ref: string; was?: string; now?: string }[];
  };
}

interface GridState {
  base: GridBook | null;
  reload: number;
  pending: PendingDiff[];
  log: { at: string; by: string; text: string }[];
}

export interface F182Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  role: () => string;
  toast: (msg: string) => void;
  log: (kind: string, title: string, detail: string) => void;
  app: {
    projActive?: () => { project?: { id?: string } } | null;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface F182WindowProps {
  api: F182Api;
  props?: {
    name?: string;
    bytes?: Uint8Array | ArrayBuffer | ArrayLike<number>;
    token?: unknown;
  };
}

const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const FRAME_URL = BASE + 'gridcraft/index.html?host=parent';
const STAMP_URL = BASE + 'gridcraft/gridcraft.build.json';
const START_MS = 30000;
const empty = (): Uint8Array => writeXlsx([{ name: 'Sheet1', rows: [] }]);

export default function F182Window({ api, props }: F182WindowProps) {
  const t = api.t; useAppRev(api);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [build, setBuild] = useState<'checking' | 'missing' | 'ready'>('checking'); // checking | missing | ready
  const [commit, setCommit] = useState<string>('');
  const [ready, setReady] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);
  const [fail, setFail] = useState<string>('');
  const [s, setS] = useState<GridState | null>(null);
  const [epoch, setEpoch] = useState<number>(0);
  const [reason, setReason] = useState<string>('');
  const [err, setErr] = useState<string>('');
  const viewer = api.role() === 'viewer', by = api.role();
  // steps 6 + 7: the Milestone button exists only when the server offers sign-in tickets (docs/plans/gridcraft-shared-signin.md)
  const [ho, setHo] = useState<{ available: boolean; audience: string }>({ available: false, audience: '' });
  const [msBusy, setMsBusy] = useState<boolean>(false);
  const [msNote, setMsNote] = useState<string>('');
  const org = auditOrg();
  useEffect(() => {
    let live = true;
    if (org != null) M.probe(orgRequest()).then((r: { available: boolean; audience: string }) => { if (live) setHo(r); });
    return () => { live = false; };
  }, [org]);
  const now = () => new Date().toISOString();

  // the build is there and stamped (a dev server answers a missing file with index.html, which is not JSON)
  useEffect(() => {
    let live = true;
    fetch(STAMP_URL, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => {
      if (!live) return;
      if (j && j.app === 'gridcraft' && typeof j.commit === 'string') { setCommit(j.commit.slice(0, 12)); setBuild('ready'); } else setBuild('missing');
    }).catch(() => { if (live) setBuild('missing'); });
    return () => { live = false; };
  }, []);

  const openBook = useCallback((name: string, bytes: Uint8Array) => { setErr(''); setReason(''); setS(G.start(name, bytes) as GridState); setEpoch(n => n + 1); }, []);
  const tokenSeen = useRef<unknown>(null);
  useEffect(() => {
    if (!props || !props.bytes || tokenSeen.current === props.token) return;
    tokenSeen.current = props.token;
    openBook(props.name || 'Book.xlsx', props.bytes instanceof Uint8Array ? props.bytes : new Uint8Array(props.bytes));
  }, [props, openBook]);

  // our frame, our origin, nothing else
  useEffect(() => {
    const h = (ev: MessageEvent) => {
      if (!G.trusted(ev, frame.current && frame.current.contentWindow, window.location.origin)) return;
      const m = G.parse(ev.data);
      if (!m) return;
      if (m.type === 'ready') setReady(true);
      else if (m.type === 'dirty') setDirty(!!m.dirty);
      else if (m.type === 'failed') setFail(m.error || '');
      else if (m.type === 'save') setS(cur => G.reduce(cur || G.start(m.name, empty()), { type: 'save', name: m.name, bytes: m.bytes, at: now() }) as GridState);
    };
    window.addEventListener('message', h);
    return () => window.removeEventListener('message', h);
  }, []);
  useEffect(() => {
    if (build !== 'ready' || ready || fail) return undefined;
    const id = setTimeout(() => setFail('no answer from the frame'), START_MS);
    return () => clearTimeout(id);
  }, [build, ready, fail]);

  // the accepted book goes to the grid when it opens, and again after a reject or undo so the grid never shows an unreviewed edit
  const base = s && s.base, reload = s ? s.reload : 0;
  useEffect(() => {
    if (!ready || !base || !frame.current || !frame.current.contentWindow) return;
    const copy = base.bytes.slice();
    frame.current.contentWindow.postMessage(G.openMessage(base.name, copy), window.location.origin, [copy.buffer]);
    setDirty(false);
  }, [ready, epoch, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (files: FileList | File[]) => {
    const f = files[0], big = sizeProblem(f.size);
    if (big) { setErr(t('ws.gridcraft.too_big', { name: f.name, why: big })); return; }
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (!(bytes[0] === 0x50 && bytes[1] === 0x4B)) { setErr(t('ws.gridcraft.not_book', { name: f.name })); return; }
    openBook(f.name, bytes);
  };
  const act = (a: Record<string, unknown>) => setS(cur => (cur ? G.reduce(cur, { ...a, by, at: now() }) as GridState : cur));
  const p = s && s.pending[0];
  const accept = () => { if (!p) return; act({ type: 'accept', id: p.id }); api.toast(t('ws.gridcraft.accepted_toast', { id: p.id, n: p.diff.total })); api.log('import', t('ws.gridcraft.accept'), p.id + ' · ' + p.diff.total); };
  const reject = () => { if (!p) return; act({ type: 'reject', id: p.id, reason }); setReason(''); };
  const act0 = api.app.projActive ? api.app.projActive() : null, projectId = act0 && act0.project ? act0.project.id : null;
  const toMilestone = async () => {
    if (!base) return;
    setMsBusy(true); setMsNote(t('ws.gridcraft.ms_sending'));
    const r = await M.handoff({ request: orgRequest(), org, project: projectId, audience: ho.audience, book: base, open: () => window.open('about:blank', '_blank'), listen: (h: (e: MessageEvent) => void) => { window.addEventListener('message', h); return () => window.removeEventListener('message', h); } });
    setMsBusy(false);
    setMsNote(r.ok ? t('ws.gridcraft.ms_sent', { name: base.name }) : r.code === 'popup' ? t('ws.gridcraft.ms_popup') : r.code === 'timeout' ? t('ws.gridcraft.ms_timeout') : r.error ? t('ws.gridcraft.ms_failed', { error: r.error }) : t('ws.gridcraft.ms_failed_plain'));
  };

  const root: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, height: '100%', minHeight: 0, padding: 8, boxSizing: 'border-box', fontSize: 12 };
  if (build === 'checking') return <div className="c4" data-testid="f182" data-help="F182" role="status" style={{ padding: 16 }}>{t('ws.gridcraft.checking')}</div>;
  if (build === 'missing') return <div className="c4" data-testid="f182" data-help="F182" role="alert" style={{ padding: 16 }}><WhatIfButton app={api.app} book={base} disabled={!!p || dirty}/><span data-testid="f182-missing">{t('ws.gridcraft.missing')}</span></div>;

  const cell: CSSProperties = { border: '1px solid var(--line)', padding: '1px 5px', textAlign: 'left', verticalAlign: 'top', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  const show = (v?: string): ReactNode => v || <span style={muted}>{t('ws.gridcraft.empty')}</span>;
  return (
    <div className="c4" data-testid="f182" data-help="F182" style={root}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <FilePick accept=".xlsx,.xlsm" label={t('ws.gridcraft.open')} title={t('ws.gridcraft.open_tip')} onFiles={pick} testid="f182-open" />
        <WhatIfButton app={api.app} book={base} disabled={!base || !!p || dirty}/><span data-testid="f182-book" style={muted}>{base ? t('ws.gridcraft.book', { name: base.name }) : ''}</span>
        {dirty ? <span role="status" data-testid="f182-dirty" style={{ color: 'var(--muted)' }}>{t('ws.gridcraft.dirty')}</span> : null}
        <span style={{ ...muted, marginLeft: 'auto' }}>{t('ws.gridcraft.version', { commit })}</span>
      </div>
      <Err msg={err || (fail ? t('ws.gridcraft.failed', { error: fail }) : '')} testid="f182-error" />
      <div style={{ position: 'relative', flex: '1 1 auto', minHeight: 240, border: '1px solid var(--line-2)' }}>
        {!ready && !fail ? <div role="status" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--muted)', pointerEvents: 'none' }}>{t('ws.gridcraft.loading')}</div> : null}
        <iframe ref={frame} src={FRAME_URL} title={t('ws.gridcraft.frame')} data-testid="f182-frame" data-ready={ready ? '1' : '0'} referrerPolicy="same-origin" style={{ border: 0, width: '100%', height: '100%', display: 'block' }} />
      </div>
      <section aria-label={t('ws.gridcraft.review')} data-testid="f182-review" style={{ flex: '0 0 auto', maxHeight: '42%', overflow: 'auto', border: '1px solid var(--line-2)', padding: 6, display: 'grid', gap: 6 }}>
        {p ? (
          <>
            <strong data-testid="f182-pending">{t('ws.gridcraft.pending', { id: p.id, n: p.diff.total, name: p.name })}</strong>
            <div style={{ overflow: 'auto', maxHeight: 160 }}>
              <table data-testid="f182-diff" style={{ borderCollapse: 'collapse', fontSize: 11, width: '100%' }}>
                <thead><tr>{['sheet', 'cell', 'was', 'now'].map(k => <th key={k} scope="col" style={cell}>{t('ws.gridcraft.col_' + k)}</th>)}</tr></thead>
                <tbody>{p.diff.changes.map((c, i) => <tr key={i}><td style={cell}>{c.sheet}</td><td style={cell}>{c.ref}</td><td style={cell}>{show(c.was)}</td><td style={cell}>{show(c.now)}</td></tr>)}</tbody>
              </table>
            </div>
            {p.diff.total > p.diff.changes.length ? <span style={muted}>{t('ws.gridcraft.capped', { shown: p.diff.changes.length, total: p.diff.total })}</span> : null}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input value={reason} onChange={e => setReason(e.target.value)} aria-label={t('ws.gridcraft.reason')} placeholder={t('ws.gridcraft.reason')} data-testid="f182-reason" style={{ flex: '1 1 160px', minWidth: 0 }} />
              <Btn kind="primary" onClick={accept} disabled={viewer} data-testid="f182-accept" title={viewer ? t('ws.gridcraft.viewer') : t('ws.gridcraft.accept_tip')}>{t('ws.gridcraft.accept')}</Btn>
              <Btn onClick={reject} disabled={viewer} data-testid="f182-reject" title={viewer ? t('ws.gridcraft.viewer') : t('ws.gridcraft.reject_tip')}>{t('ws.gridcraft.reject')}</Btn>
            </div>
          </>
        ) : <span data-testid="f182-none" style={muted}>{t('ws.gridcraft.none')}</span>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Btn onClick={() => act({ type: 'undo' })} disabled={!s || !G.canUndo(s) || viewer} data-testid="f182-undo" title={t('ws.gridcraft.undo_tip')}>{t('ws.gridcraft.undo')}</Btn>
          <Btn onClick={() => base && downloadBytes(api, base.name, base.bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')} disabled={!base} data-testid="f182-download">{t('ws.gridcraft.download')}</Btn>
          {M.canOffer({ available: ho.available, org, project: projectId, hasBook: !!base }) ? <Btn onClick={toMilestone} disabled={msBusy} data-testid="f182-milestone" title={t('ws.gridcraft.to_milestone_tip')}>{t('ws.gridcraft.to_milestone')}</Btn> : null}
          {msNote ? <span role="status" data-testid="f182-milestone-note" style={muted}>{msNote}</span> : null}
        </div>
        <ul data-testid="f182-log" aria-label={t('ws.gridcraft.log')} style={{ margin: 0, paddingLeft: 16, ...muted }}>
          {s && s.log.length ? s.log.map((l, i) => <li key={i}>{l.at.slice(11, 19)} {l.by}: {l.text}</li>) : <li style={{ listStyle: 'none', marginLeft: -16 }}>{t('ws.gridcraft.log_empty')}</li>}
        </ul>
      </section>
    </div>
  );
}
