// F199 PdfCraft: upstream PdfCraft in a same-origin frame (?host=parent), talking through the postMessage bridge (logic/pdfcraftBridge.js).
// A PDF arrives as props { name, bytes, token } or from the picker. PdfCraft's save never replaces anything: it becomes a version here
// (the opened file is V-000 and is never dropped); any version can be shown again, downloaded, or attached to the Home chat.
// shortcut: the versions live in this window only (not in the project), so closing the window drops them; upgrade when a document store exists.
import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { CSSProperties } from 'react';
import { Btn, useAppRev, downloadBytes } from './c08kit.tsx';
import { FilePick, muted, Err } from './fieldkit.tsx';
import { sizeProblem } from '../../io/uploadGuard.js';
import { addStrings } from '../../i18n/index.js';
import pdfcraft from '../../i18n/ws/pdfcraft.json' with { type: 'json' };
import * as P from '../logic/pdfcraftBridge.js';
addStrings(pdfcraft);

interface PdfVersion {
  id: string;
  name: string;
  at?: string;
  bytes: Uint8Array;
}

interface PdfBridgeState {
  versions: PdfVersion[];
  current: number;
  reload: number;
}

export interface F199Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  role: () => string;
  app: {
    chatRefAdd: (f: File) => Promise<string | null | undefined>;
    setState: (fn: () => { tab: string; menu: null }) => void;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface F199WindowProps {
  api: F199Api;
  props?: {
    name?: string;
    bytes?: Uint8Array | ArrayBuffer | ArrayLike<number>;
    token?: unknown;
  };
}

const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const FRAME_URL = BASE + 'pdfcraft/index.html?host=parent';
const STAMP_URL = BASE + 'pdfcraft/pdfcraft.build.json';
const START_MS = 120000; // the first start downloads the 60 MB engine

export default function F199Window({ api, props }: F199WindowProps) {
  const t = api.t; useAppRev(api);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const [build, setBuild] = useState<'checking' | 'missing' | 'ready'>('checking'); // checking | missing | ready
  const [tag, setTag] = useState<string>('');
  const [ready, setReady] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);
  const [fail, setFail] = useState<string>('');
  const [s, setS] = useState<PdfBridgeState | null>(null);
  const [epoch, setEpoch] = useState<number>(0);
  const [err, setErr] = useState<string>('');
  const viewer = api.role() === 'viewer';
  const now = () => new Date().toISOString();

  // the build is there and stamped (a dev server answers a missing file with index.html, which is not JSON)
  useEffect(() => {
    let live = true;
    fetch(STAMP_URL, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => {
      if (!live) return;
      if (j && j.app === 'pdfcraft' && typeof j.tag === 'string') { setTag(j.tag.slice(0, 20)); setBuild('ready'); } else setBuild('missing');
    }).catch(() => { if (live) setBuild('missing'); });
    return () => { live = false; };
  }, []);

  const openDoc = useCallback((name: string, bytes: Uint8Array) => { setErr(''); setS(P.start(name, bytes, new Date().toISOString()) as PdfBridgeState); setEpoch(n => n + 1); }, []);
  const tokenSeen = useRef<unknown>(null);
  useEffect(() => {
    if (!props || !props.bytes || tokenSeen.current === props.token) return;
    tokenSeen.current = props.token;
    const bytes = props.bytes instanceof Uint8Array ? props.bytes : new Uint8Array(props.bytes);
    if (P.isPdf(bytes)) openDoc(props.name || 'Document.pdf', bytes);
  }, [props, openDoc]);

  // our frame, our origin, nothing else
  useEffect(() => {
    const h = (ev: MessageEvent) => {
      if (!P.trusted(ev, frame.current && frame.current.contentWindow, window.location.origin)) return;
      const m = P.parse(ev.data);
      if (!m) return;
      if (m.type === 'ready') setReady(true);
      else if (m.type === 'dirty') setDirty(!!m.dirty);
      else if (m.type === 'failed') setFail(m.error || '');
      else if (m.type === 'save' && !viewer) { setS(cur => (cur ? P.reduce(cur, { type: 'save', name: m.name, bytes: m.bytes, at: now() }) : P.start(m.name, m.bytes, now())) as PdfBridgeState); setDirty(false); }
    };
    window.addEventListener('message', h);
    return () => window.removeEventListener('message', h);
  }, [viewer]);
  useEffect(() => {
    if (build !== 'ready' || ready || fail) return undefined;
    const id = setTimeout(() => setFail('no answer from the frame'), START_MS);
    return () => clearTimeout(id);
  }, [build, ready, fail]);

  // the shown version goes to the editor when a file opens, and again after Show; a save is already on screen there
  const reload = s ? s.reload : 0;
  useEffect(() => {
    if (!ready || !s || !frame.current || !frame.current.contentWindow) return;
    const v = P.current(s) as PdfVersion, copy = v.bytes.slice();
    frame.current.contentWindow.postMessage(P.openMessage(v.name, copy), window.location.origin, [copy.buffer]);
    setDirty(false);
  }, [ready, epoch, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (files: FileList | File[]) => {
    const f = files[0], big = sizeProblem(f.size);
    if (big) { setErr(t('ws.pdfcraft.too_big', { name: f.name, why: big })); return; }
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (!P.isPdf(bytes)) { setErr(t('ws.pdfcraft.not_pdf', { name: f.name })); return; }
    openDoc(f.name, bytes);
  };
  const cur: PdfVersion | null = s ? P.current(s) as PdfVersion : null;
  const ask = async () => {
    if (!cur) return;
    const e = await api.app.chatRefAdd(new File([cur.bytes as BlobPart], cur.name, { type: 'application/pdf' }));
    if (e) setErr(t('ws.pdfcraft.ask_failed', { error: e })); else api.app.setState(() => ({ tab: 'home', menu: null }));
  };

  const root: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, height: '100%', minHeight: 0, padding: 8, boxSizing: 'border-box', fontSize: 12 };
  if (build === 'checking') return <div className="c4" data-testid="f199" data-help="F199" role="status" style={{ padding: 16 }}>{t('ws.pdfcraft.checking')}</div>;
  if (build === 'missing') return <div className="c4" data-testid="f199" data-help="F199" role="alert" style={{ padding: 16 }}><span data-testid="f199-missing">{t('ws.pdfcraft.missing')}</span></div>;

  const cell: CSSProperties = { border: '1px solid var(--line)', padding: '1px 5px', textAlign: 'left', verticalAlign: 'middle', whiteSpace: 'nowrap' };
  const kb = (n: number) => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB');
  return (
    <div className="c4" data-testid="f199" data-help="F199" style={root}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {viewer ? <span style={muted}>{t('ws.pdfcraft.viewer')}</span> : <FilePick accept=".pdf" label={t('ws.pdfcraft.open')} title={t('ws.pdfcraft.open_tip')} onFiles={pick} testid="f199-open" />}
        <span data-testid="f199-doc" style={muted}>{cur ? t('ws.pdfcraft.doc', { name: cur.name, id: cur.id }) : ''}</span>
        {dirty ? <span role="status" data-testid="f199-dirty" style={{ color: 'var(--muted)' }}>{t('ws.pdfcraft.dirty')}</span> : null}
        <span style={{ ...muted, marginLeft: 'auto' }}>{t('ws.pdfcraft.version', { tag })}</span>
      </div>
      <Err msg={err || (fail ? t('ws.pdfcraft.failed', { error: fail }) : '')} testid="f199-error" />
      <div style={{ position: 'relative', flex: '1 1 auto', minHeight: 260, border: '1px solid var(--line-2)' }}>
        {!ready && !fail ? <div role="status" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--muted)', pointerEvents: 'none' }}>{t('ws.pdfcraft.loading')}</div> : null}
        <iframe ref={frame} src={FRAME_URL} title={t('ws.pdfcraft.frame')} data-testid="f199-frame" data-ready={ready ? '1' : '0'} referrerPolicy="same-origin" style={{ border: 0, width: '100%', height: '100%', display: 'block' }} />
      </div>
      <section aria-label={t('ws.pdfcraft.versions')} data-testid="f199-versions" style={{ flex: '0 0 auto', maxHeight: '30%', overflow: 'auto', border: '1px solid var(--line-2)', padding: 6, display: 'grid', gap: 6 }}>
        {s ? (
          <table style={{ borderCollapse: 'collapse', fontSize: 11, width: '100%' }}>
            <thead><tr>{['version', 'file', 'when', 'size', 'do'].map(k => <th key={k} scope="col" style={cell}>{t('ws.pdfcraft.col_' + k)}</th>)}</tr></thead>
            <tbody>{s.versions.map((v, i) => (
              <tr key={v.id} data-testid={'f199-v-' + v.id} aria-current={i === s.current ? 'true' : undefined}>
                <td style={cell}>{v.id}{i === 0 ? ' · ' + t('ws.pdfcraft.opened') : ''}{i === s.current ? ' · ' + t('ws.pdfcraft.shown') : ''}</td>
                <td style={{ ...cell, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{v.name}</td>
                <td style={cell}>{String(v.at || '').slice(0, 19).replace('T', ' ')}</td>
                <td style={cell}>{kb(v.bytes.length)}</td>
                <td style={cell}>
                  <span style={{ display: 'inline-flex', gap: 6 }}>
                    <Btn onClick={() => setS(c => (c ? P.reduce(c, { type: 'restore', id: v.id }) as PdfBridgeState : c))} disabled={i === s.current} data-testid={'f199-show-' + v.id} title={t('ws.pdfcraft.show_tip')}>{t('ws.pdfcraft.show')}</Btn>
                    <Btn onClick={() => downloadBytes(api, v.name, v.bytes, 'application/pdf')} data-testid={'f199-download-' + v.id}>{t('ws.pdfcraft.download')}</Btn>
                  </span>
                </td>
              </tr>
            ))}</tbody>
          </table>
        ) : <span data-testid="f199-none" style={muted}>{t('ws.pdfcraft.none')}</span>}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Btn onClick={ask} disabled={!cur} data-testid="f199-ask" title={t('ws.pdfcraft.ask_tip')}>{t('ws.pdfcraft.ask')}</Btn>
        </div>
      </section>
    </div>
  );
}
