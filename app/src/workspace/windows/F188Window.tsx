// F188 Google Drive and Sheets (GDS-001/002/003/005/006/009). Logic and wire calls: io/google/drive.js. The token lives in this module for
// the session only (never stored); a schedule change from the Sheet goes through api.commit after the reader ticks the rows.
import React, { useState } from 'react';
import { useAppRev, Chip, Btn, Sec } from './c04kit.tsx';
import * as G from '../../io/google/drive.ts';

interface GdsSession {
  token: string;
  expiresAt: number;
}

interface GdsConfig {
  clientId?: string;
  apiKey?: string;
  ready?: boolean;
}

interface DriveFileRef {
  id: string;
  name: string;
}

interface SheetChange {
  id: string;
  field: string;
  from: unknown;
  to: unknown;
}

interface SheetDiff {
  changes: SheetChange[];
  unknown: string[];
  bad: string[];
}

interface GdsMsg {
  bad?: boolean;
  text: string;
  url?: string;
}

export interface F188Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  prefs: (id: string) => {
    get: <T>(k: string, def?: T) => T;
    set: (k: string, v: unknown) => void;
  };
  project: () => unknown;
  commit: (next: unknown, label: string) => { ok?: boolean; error?: string } | void;
  app: {
    importFile: (f: File, opts: { preview: boolean }) => Promise<void> | void;
    captureFiles: (fn: () => void) => { name: string; blob: Blob }[];
    onExportXER: (fmt: string) => void;
    exportBase?: () => string;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface F188WindowProps {
  api: F188Api;
  props?: { reopen?: { id?: string } };
  gdsFetch?: typeof fetch;
  gdsConfig?: GdsConfig;
}

let session: GdsSession | null = null; // { token, expiresAt }: this tab only, gone on reload or Disconnect
const live = (): GdsSession | null => (session && session.expiresAt > Date.now() + 30000 ? session : null);
const DRIVE_KEY = 'gds.lastDrive', SHEET_KEY = 'gds.lastSheet', RECENT = 'gds.recent'; // RECENT: airl.ws.F188.gds.recent = G.RECENT_KEY (Home reads it)

export default function F188Window({ api, props, gdsFetch, gdsConfig }: F188WindowProps) {
  useAppRev(api);
  const t = (k: string, v?: Record<string, unknown>) => api.t('ws.gds.' + k, v);
  const cfg: GdsConfig = gdsConfig || G.googleConfig();
  const f = gdsFetch || ((...a: Parameters<typeof fetch>) => globalThis.fetch(...a));
  const prefs = api.prefs('F188'), app = api.app, project = api.project();
  const [, bump] = useState<number>(0);
  const [busy, setBusy] = useState<string>('');
  const [msg, setMsg] = useState<GdsMsg | null>(null);
  const [fmt, setFmt] = useState<string>('xer');
  const [over, setOver] = useState<boolean>(false);
  const [sheetId, setSheetId] = useState<string>(() => prefs.get<string>(SHEET_KEY, ''));
  const [review, setReview] = useState<SheetDiff | null>(null);
  const [keep, setKeep] = useState<Record<number, boolean>>({});
  const lastDrive = prefs.get<DriveFileRef | null>(DRIVE_KEY, null);
  const recent = prefs.get<DriveFileRef[]>(RECENT, []);
  const reopen = props && props.reopen && props.reopen.id;
  const remember = (file: DriveFileRef) => prefs.set(RECENT, G.pushRecent(prefs.get<DriveFileRef[]>(RECENT, []), file));
  const run = (label: string, go: () => Promise<unknown>) => async () => {
    setBusy(label); setMsg(null);
    try { await go(); } catch (e) { setMsg({ bad: true, text: t('failed', { msg: (e && (e as Error).message) || String(e) }) }); } finally { setBusy(''); }
  };
  const tok = async (): Promise<string> => { if (!live()) { session = await G.connect(cfg.clientId); bump(n => n + 1); } return (session as GdsSession).token; };
  const connect = run('connect', tok);
  const disconnect = () => { if (session) G.revoke(session.token); session = null; prefs.set(DRIVE_KEY, null); prefs.set(RECENT, []); prefs.set(SHEET_KEY, ''); setSheetId(''); setReview(null); bump(n => n + 1); };
  const open = run('open', async () => {
    const token = await tok(), p = await G.pick({ token, apiKey: cfg.apiKey }) as DriveFileRef | null;
    if (!p) return;
    await openId(token, p);
  });
  const openId = async (token: string, p: DriveFileRef) => { const bytes = await G.download(f, token, p.id); remember(p); await app.importFile(new File([bytes as BlobPart], p.name), { preview: true }); };
  const openRecent = (p: DriveFileRef) => run('open', async () => openId(await tok(), p));
  const save = run('save', async () => {
    const token = await tok(), files = app.captureFiles(() => app.onExportXER(fmt));
    if (!files.length) throw new Error(t('needs_schedule'));
    const { name, blob } = files[0], r = await G.upload(f, token, { name, blob, fileId: (over && lastDrive && lastDrive.name === name ? lastDrive.id : null) as never });
    prefs.set(DRIVE_KEY, { id: r.id, name: r.name || name }); remember({ id: r.id, name: r.name || name }); setMsg({ text: t('saved', { name: r.name || name }) });
  });
  const push = run('push', async () => {
    const token = await tok(), rows = G.tableOf(project), r = await G.sheetCreate(f, token, (app.exportBase ? app.exportBase() : 'Solvarium') + ' activities', rows);
    prefs.set(SHEET_KEY, r.id); setSheetId(r.id); setMsg({ text: t('pushed', { n: rows.length - 1 }), url: r.url });
  });
  const pull = run('pull', async () => {
    const token = await tok(), d = G.diffSheet(api.project(), await G.sheetRead(f, token, sheetId.trim())) as SheetDiff;
    setReview(d); setKeep(Object.fromEntries(d.changes.map((_, i) => [i, true])));
  });
  const apply = () => {
    if (!review) return;
    const pick = review.changes.filter((_, i) => keep[i]);
    const r = api.commit(G.applySheet(api.project(), pick), t('applied', { n: pick.length }));
    if (r && r.ok === false) setMsg({ bad: true, text: t('failed', { msg: r.error || '' }) }); else { setReview(null); setMsg({ text: t('applied', { n: pick.length }) }); }
  };
  const on = !!live(), off = !cfg.ready, noSched = !project;
  const nKeep = review ? review.changes.filter((_, i) => keep[i]).length : 0;
  return (
    <div className="c4" data-testid="f188">
      <div className="c4-head">
        <span className="c4-title">{t('title')}</span>
        {on ? <Chip kind="good" testid="f188-on">{t('connected')}</Chip> : null}
        <span className="c4-grow" />
        {on ? <Btn onClick={disconnect} data-testid="f188-disconnect">{t('disconnect')}</Btn>
          : <Btn kind="primary" onClick={connect} disabled={off || !!busy} data-testid="f188-connect">{t('connect')}</Btn>}
      </div>
      <div className="c4-body">
        <p>{t('lead')}</p>
        {off ? <Sec kind="warn" testid="f188-noconfig"><p>{t('no_config')}</p></Sec> : <p className="c4-muted">{t('scope_note')}</p>}
        {msg ? <p className={msg.bad ? 'c4-bad' : 'c4-good'} role={msg.bad ? 'alert' : 'status'} data-testid="f188-msg">{msg.text}{msg.url ? <> <a href={msg.url} target="_blank" rel="noopener noreferrer">{t('open_sheet')}</a></> : null}</p> : null}
        <Sec title={t('g_drive')} testid="f188-drive">
          <div className="c4-row">
            <Btn onClick={open} disabled={off || !cfg.apiKey || !!busy} title={t('open_tip')} data-testid="f188-open">{t('open')}</Btn>
          </div>
          {recent.length ? (
            <div data-testid="f188-recent">
              <p className="c4-muted">{t('recent')}</p>
              <div className="c4-row">
                {recent.map(r => <Btn key={r.id} kind={r.id === reopen ? 'primary' : undefined} onClick={openRecent(r)} disabled={off || !!busy} data-testid={'f188-recent-' + r.id}>{r.name}</Btn>)}
              </div>
            </div>
          ) : null}
          <div className="c4-row">
            <label>{t('fmt')} <select value={fmt} onChange={e => setFmt(e.target.value)} data-testid="f188-fmt">
              {['xer', 'xml', 'msp'].map(k => <option key={k} value={k}>{t('fmt_' + k)}</option>)}
            </select></label>
            {lastDrive ? <label><input type="checkbox" checked={over} onChange={e => setOver(e.target.checked)} data-testid="f188-over" /> {t('overwrite')} ({lastDrive.name})</label> : null}
            <Btn onClick={save} disabled={off || noSched || !!busy} title={noSched ? t('needs_schedule') : undefined} data-testid="f188-save">{t('save')}</Btn>
          </div>
        </Sec>
        <Sec title={t('g_sheets')} testid="f188-sheets">
          <div className="c4-row">
            <Btn onClick={push} disabled={off || noSched || !!busy} data-testid="f188-push">{t('push')}</Btn>
          </div>
          <div className="c4-row">
            <label>{t('sheet_id')} <input type="text" value={sheetId} onChange={e => setSheetId(e.target.value)} spellCheck={false} data-testid="f188-sheet" /></label>
            <Btn onClick={pull} disabled={off || noSched || !sheetId.trim() || !!busy} data-testid="f188-pull">{t('pull')}</Btn>
          </div>
          {review ? (
            <div data-testid="f188-review">
              <p><b>{review.changes.length ? t('review', { n: review.changes.length }) : t('none')}</b></p>
              {review.changes.length ? (
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {review.changes.map((c, i) => (
                    <li key={i}><label><input type="checkbox" checked={!!keep[i]} onChange={e => setKeep(k => ({ ...k, [i]: e.target.checked }))} data-testid={'f188-chg-' + i} /> {c.id} · {t('f_' + c.field)}: {String(c.from)} → {String(c.to)}</label></li>
                  ))}
                </ul>
              ) : null}
              {review.unknown.length ? <p className="c4-muted">{t('unknown', { ids: review.unknown.slice(0, 12).join(', ') })}</p> : null}
              {review.bad.length ? <p className="c4-bad">{t('bad', { ids: review.bad.slice(0, 12).join(', ') })}</p> : null}
              {review.changes.length ? <Btn kind="primary" onClick={apply} disabled={!nKeep} data-testid="f188-apply">{t('apply', { n: nKeep })}</Btn> : null}
            </div>
          ) : null}
        </Sec>
        {busy ? <p className="c4-muted" role="status">{t('working')}</p> : null}
      </div>
    </div>
  );
}
