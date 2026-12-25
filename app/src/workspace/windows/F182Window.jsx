import WhatIfButton from '../../views/whatif/WhatIfButton.jsx';
// F182 GridCraft: upstream GridCraft in a same-origin frame (?host=parent), talking through the postMessage bridge (logic/gridcraftBridge.js).
// A workbook arrives as props { name, bytes, token } (F115 "Edit in GridCraft", F127 "Open in GridCraft") or from the picker. GridCraft's save never
// edits anything: it becomes a pending change with a cell diff, accepted or rejected here, with undo of the last accept. The accepted workbook
// stays in this window (and can be downloaded); it does not write back into the schedule.
// shortcut: the review state lives in this window only (not in the project), so closing the window drops it; upgrade when a workbook store exists.
import React from 'react';
import { Btn, useAppRev, downloadBytes } from './c08kit.jsx';
import { FilePick, muted, Err } from './fieldkit.jsx';
import { sizeProblem } from '../../io/uploadGuard.js';
import { writeXlsx } from '../../analysis/quality/xlsx.js';
import { addStrings } from '../../i18n/index.js';
import gridcraft from '../../i18n/ws/gridcraft.json' with { type: 'json' };
import * as G from '../logic/gridcraftBridge.js';
import * as M from '../logic/milestoneHandoff.js';
import { orgRequest } from '../logic/collab.js';
import { auditOrg } from '../../projects/auditLog.js';
addStrings(gridcraft);

const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const FRAME_URL = BASE + 'gridcraft/index.html?host=parent';
const STAMP_URL = BASE + 'gridcraft/gridcraft.build.json';
const START_MS = 30000;
const empty = () => writeXlsx([{ name: 'Sheet1', rows: [] }]);

export default function F182Window({ api, props }) {
  const t = api.t; useAppRev(api);
  const frame = React.useRef(null);
  const [build, setBuild] = React.useState('checking'); // checking | missing | ready
  const [commit, setCommit] = React.useState('');
  const [ready, setReady] = React.useState(false), [dirty, setDirty] = React.useState(false), [fail, setFail] = React.useState('');
  const [s, setS] = React.useState(null), [epoch, setEpoch] = React.useState(0), [reason, setReason] = React.useState(''), [err, setErr] = React.useState('');
  const viewer = api.role() === 'viewer', by = api.role();
  // steps 6 + 7: the Milestone button exists only when the server offers sign-in tickets (docs/plans/gridcraft-shared-signin.md)
  const [ho, setHo] = React.useState({ available: false, audience: '' }), [msBusy, setMsBusy] = React.useState(false), [msNote, setMsNote] = React.useState('');
  const org = auditOrg();
  React.useEffect(() => {
    let live = true;
    if (org != null) M.probe(orgRequest()).then(r => { if (live) setHo(r); });
    return () => { live = false; };
  }, [org]);
  const now = () => new Date().toISOString();

  // the build is there and stamped (a dev server answers a missing file with index.html, which is not JSON)
  React.useEffect(() => {
    let live = true;
    fetch(STAMP_URL, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => {
      if (!live) return;
      if (j && j.app === 'gridcraft' && typeof j.commit === 'string') { setCommit(j.commit.slice(0, 12)); setBuild('ready'); } else setBuild('missing');
    }).catch(() => { if (live) setBuild('missing'); });
    return () => { live = false; };
  }, []);

  const openBook = React.useCallback((name, bytes) => { setErr(''); setReason(''); setS(G.start(name, bytes)); setEpoch(n => n + 1); }, []);
  const tokenSeen = React.useRef(null);
  React.useEffect(() => {
    if (!props || !props.bytes || tokenSeen.current === props.token) return;
    tokenSeen.current = props.token;
    openBook(props.name || 'Book.xlsx', props.bytes instanceof Uint8Array ? props.bytes : new Uint8Array(props.bytes));
  }, [props, openBook]);

  // our frame, our origin, nothing else
  React.useEffect(() => {
    const h = (ev) => {
      if (!G.trusted(ev, frame.current && frame.current.contentWindow, window.location.origin)) return;
      const m = G.parse(ev.data);
      if (!m) return;
      if (m.type === 'ready') setReady(true);
      else if (m.type === 'dirty') setDirty(m.dirty);
      else if (m.type === 'failed') setFail(m.error);
      else if (m.type === 'save') setS(cur => G.reduce(cur || G.start(m.name, empty()), { type: 'save', name: m.name, bytes: m.bytes, at: now() }));
    };
    window.addEventListener('message', h);
    return () => window.removeEventListener('message', h);
  }, []);
  React.useEffect(() => {
    if (build !== 'ready' || ready || fail) return undefined;
    const id = setTimeout(() => setFail('no answer from the frame'), START_MS);
    return () => clearTimeout(id);
  }, [build, ready, fail]);

  // the accepted book goes to the grid when it opens, and again after a reject or undo so the grid never shows an unreviewed edit
  const base = s && s.base, reload = s ? s.reload : 0;
  React.useEffect(() => {
    if (!ready || !base || !frame.current || !frame.current.contentWindow) return;
    const copy = base.bytes.slice();
    frame.current.contentWindow.postMessage(G.openMessage(base.name, copy), window.location.origin, [copy.buffer]);
    setDirty(false);
  }, [ready, epoch, reload]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (files) => {
    const f = files[0], big = sizeProblem(f.size);
    if (big) { setErr(t('ws.gridcraft.too_big', { name: f.name, why: big })); return; }
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (!(bytes[0] === 0x50 && bytes[1] === 0x4B)) { setErr(t('ws.gridcraft.not_book', { name: f.name })); return; }
    openBook(f.name, bytes);
  };
  const act = (a) => setS(cur => G.reduce(cur, { ...a, by, at: now() }));
  const p = s && s.pending[0];
  const accept = () => { act({ type: 'accept', id: p.id }); api.toast(t('ws.gridcraft.accepted_toast', { id: p.id, n: p.diff.total })); api.log('import', t('ws.gridcraft.accept'), p.id + ' · ' + p.diff.total); };
  const reject = () => { act({ type: 'reject', id: p.id, reason }); setReason(''); };
  const act0 = api.app.projActive ? api.app.projActive() : null, projectId = act0 && act0.project ? act0.project.id : null;
  const toMilestone = async () => {
    setMsBusy(true); setMsNote(t('ws.gridcraft.ms_sending'));
    const r = await M.handoff({ request: orgRequest(), org, project: projectId, audience: ho.audience, book: base, open: () => window.open('about:blank', '_blank'), listen: (h) => { window.addEventListener('message', h); return () => window.removeEventListener('message', h); } });
    setMsBusy(false);
    setMsNote(r.ok ? t('ws.gridcraft.ms_sent', { name: base.name }) : r.code === 'popup' ? t('ws.gridcraft.ms_popup') : r.code === 'timeout' ? t('ws.gridcraft.ms_timeout') : r.error ? t('ws.gridcraft.ms_failed', { error: r.error }) : t('ws.gridcraft.ms_failed_plain'));
  };

  const root = { display: 'flex', flexDirection: 'column', gap: 6, height: '100%', minHeight: 0, padding: 8, boxSizing: 'border-box', fontSize: 12 };
  if (build === 'checking') return <div className="c4" data-testid="f182" data-help="F182" role="status" style={{ padding: 16 }}>{t('ws.gridcraft.checking')}</div>;
  if (build === 'missing') return <div className="c4" data-testid="f182" data-help="F182" role="alert" style={{ padding: 16 }}><WhatIfButton book={base} disabled={!!p || dirty}/><span data-testid="f182-missing">{t('ws.gridcraft.missing')}</span></div>;

  const cell = { border: '1px solid var(--line)', padding: '1px 5px', textAlign: 'left', verticalAlign: 'top', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  const show = (v) => v || <span style={muted}>{t('ws.gridcraft.empty')}</span>;
  return (
    <div className="c4" data-testid="f182" data-help="F182" style={root}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <FilePick accept=".xlsx,.xlsm" label={t('ws.gridcraft.open')} title={t('ws.gridcraft.open_tip')} onFiles={pick} testid="f182-open" />
        <WhatIfButton book={base} disabled={!base || !!p || dirty}/><span data-testid="f182-book" style={muted}>{base ? t('ws.gridcraft.book', { name: base.name }) : ''}</span>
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
          <Btn onClick={() => downloadBytes(api, base.name, base.bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')} disabled={!base} data-testid="f182-download">{t('ws.gridcraft.download')}</Btn>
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
