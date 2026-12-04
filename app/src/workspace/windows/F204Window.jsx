import React from 'react'; // F204 Feedback inbox (the Solvarium port of Clausarium F307 / C109): the notes sent from the Feedback button, with their pinned elements. Signed in: GET /api/feedback for the active organisation (its owner reads it; the server refuses anyone else), status changes with PATCH, exports from /api/feedback/export. No server here: the notes saved on this device (the local owner), same columns and exports. Pure part: logic/feedbackCapture.js; server: engine-rs/crates/solvarium-server/src/feedback.rs (twin server/feedback.mjs).
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/feedback.js';
import { Table, Th, ExpandRow, Select, StatusPill, EmptyState, Skeleton, Section } from '../../design/ui/index.jsx';
import { readAccount, pickOrg, savedOrg } from '../../projects/account.js';
import { STATUSES, filterRows, setLocalStatus, toCsv } from '../logic/feedbackCapture.js';
import { readLocal, writeLocal } from '../shell/FeedbackButton.jsx';
import { downloadText, stamp } from './c08kit.jsx';
addStrings(strings);

const LIMIT = 50;
const TONE = { open: 'warn', done: 'ok' };
const errText = (e) => String((e && e.message) || e);
async function api(method, path, body) {
  const r = await fetch(path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error(j.error || 'HTTP ' + r.status), { status: r.status }); }
  return r;
}
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)).toString();

function Detail({ t, row, onStatus, openScreen }) {
  const c = row.context || {}, vp = c.viewport || {};
  return (
    <div style={{ display: 'grid', gap: 6 }} data-testid="f204-detail">
      <div style={{ whiteSpace: 'pre-wrap' }}>{row.text}</div>
      <div style={{ color: 'var(--muted)' }}>{t('ws.fb.page_url')}: <code>{row.url || '/'}</code>{vp.w ? ` · ${vp.w}x${vp.h}` : ''}{c.theme ? ' · ' + c.theme : ''}{c.appVersion ? ' · ' + c.appVersion : ''}</div>
      {(row.pins || []).map(p => (
        <div key={p.n} data-testid={'f204-pin-' + p.n} style={{ display: 'flex', gap: 6, alignItems: 'baseline', flexWrap: 'wrap' }}>
          <b>{t('ws.fb.pin_n', { n: p.n })}</b>
          <StatusPill tone={p.intent === 'wrong' ? 'bad' : p.intent === 'missing' ? 'warn' : undefined} dot={false}>{t('ws.fb.intent_' + p.intent)}</StatusPill>
          <code title={t('ws.fb.selector')} style={{ wordBreak: 'break-all' }}>{p.selector}</code>
          {p.label ? <span>({p.label})</span> : null}
          {p.note ? <span>{p.note}</span> : null}
          {p.screen && p.screen !== row.screen ? <button type="button" className="btn sm" onClick={() => openScreen(p.screen)} data-testid={'f204-pin-open-' + p.n}>{t('ws.fb.open_screen', { screen: p.screen })}</button> : null}
        </div>
      ))}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        {row.screen ? <button type="button" className="btn sm" onClick={() => openScreen(row.screen)} data-testid="f204-open-screen">{t('ws.fb.open_screen', { screen: row.screen })}</button> : null}
        <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>{t('ws.fb.set_status')}
          <Select value={row.status} onChange={e => onStatus(row, e.target.value)} style={{ width: 'auto' }} data-testid="f204-set-status"
            options={STATUSES.map(s => ({ value: s, label: t('ws.fb.status_' + s) }))} />
        </label>
      </div>
    </div>
  );
}

export default function F204Window({ api: wapi }) {
  const t = wapi.t;
  const [mode, setMode] = React.useState(null); // null (reading the account) | { local: true } | { org }
  const [status, setStatus] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [data, setData] = React.useState(null); // null loading | { rows, total } | { error } | { notOwner }
  const [openId, setOpenId] = React.useState(null);
  const [note, setNote] = React.useState(null); // a status or export failure

  React.useEffect(() => {
    readAccount().then(a => setMode(a.state === 'none' ? { local: true } : { org: (pickOrg(a.me, savedOrg(globalThis.localStorage)) || {}).id ?? '' }));
  }, []);
  const load = React.useCallback(() => {
    if (!mode) return;
    setData(null); setNote(null);
    if (mode.local) {
      const all = filterRows(readLocal(), status);
      setData({ rows: all.slice((page - 1) * LIMIT, page * LIMIT), total: all.length });
      return;
    }
    api('GET', '/api/feedback?' + qs({ org: mode.org, status, page, limit: LIMIT }))
      .then(r => r.json()).then(j => setData({ rows: j.rows, total: j.total }),
        e => setData(e.status === 403 ? { notOwner: true } : { error: errText(e) }));
  }, [mode, status, page]);
  React.useEffect(load, [load]);

  const onStatus = (row, s) => {
    if (mode.local) { writeLocal(setLocalStatus(readLocal(), row.id, s, new Date().toISOString())); load(); return; }
    api('PATCH', '/api/feedback/' + row.id, { status: s }).then(load, e => setNote(t('ws.fb.status_failed', { error: errText(e) })));
  };
  const doExport = (format) => {
    const name = 'solvarium-feedback.' + format, type = format === 'csv' ? 'text/csv' : 'application/json';
    if (mode.local) {
      const rows = filterRows(readLocal(), status);
      downloadText(wapi, name, format === 'csv' ? toCsv(rows) : JSON.stringify({ rows }), type);
      return;
    }
    api('GET', '/api/feedback/export?' + qs({ org: mode.org, status, format })).then(r => r.text())
      .then(text => downloadText(wapi, name, text, type), e => setNote(t('ws.fb.load_failed', { error: errText(e) })));
  };
  const openScreen = (id) => wapi.open(id);
  const pages = data && data.rows ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;
  const ready = !!(data && data.rows);

  return (
    <div className="c4" data-testid="f204" data-help="F204" style={{ display: 'grid', gap: 8, padding: 12, alignContent: 'start' }}>
      <div style={{ color: 'var(--muted)' }}>{mode && mode.local ? t('ws.fb.inbox_local') : t('ws.fb.inbox_lead')}</div>
      <Section title={t('ws.fb.inbox')} testid="f204-list"
        actions={<span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          <Select aria-label={t('ws.fb.status')} value={status} style={{ width: 'auto' }} data-testid="f204-status"
            onChange={e => { setStatus(e.target.value); setPage(1); }}
            options={[{ value: '', label: t('ws.fb.status_all') }, ...STATUSES.map(s => ({ value: s, label: t('ws.fb.status_' + s) }))]} />
          <button type="button" className="btn sm" onClick={load} data-testid="f204-refresh" title={t('ws.fb.refresh')}>{t('ws.fb.refresh')}</button>
          <button type="button" className="btn sm" onClick={() => doExport('csv')} disabled={!ready || !data.total} data-testid="f204-export-csv" title={t('ws.fb.export_csv')}>{t('ws.fb.export_csv')}</button>
          <button type="button" className="btn sm" onClick={() => doExport('json')} disabled={!ready || !data.total} data-testid="f204-export-json" title={t('ws.fb.export_json')}>{t('ws.fb.export_json')}</button>
        </span>}>
        {note ? <div role="alert" data-testid="f204-note">{note}</div> : null}
        {!data ? <Skeleton lines={4} label={t('ws.fb.loading')} testid="f204-loading" /> : null}
        {data && data.notOwner ? <div role="status" data-testid="f204-not-owner">{t('ws.fb.not_owner')}</div> : null}
        {data && data.error ? <div role="alert" data-testid="f204-error">{t('ws.fb.load_failed', { error: data.error })} <button type="button" className="btn sm" onClick={load}>{t('ws.fb.retry')}</button></div> : null}
        {ready && !data.rows.length ? <EmptyState title={t('ws.fb.empty_title')} body={status ? t('ws.fb.empty_filter') : t('ws.fb.empty_body')} testid="f204-empty" /> : null}
        {ready && data.rows.length ? <Table label={t('ws.fb.inbox')} testid="f204-table">
          <thead><tr><th aria-hidden="true" /><Th>{t('ws.fb.col_when')}</Th><Th>{t('ws.fb.col_screen')}</Th><Th>{t('ws.fb.col_note')}</Th><Th>{t('ws.fb.col_author')}</Th><Th num>{t('ws.fb.col_pins')}</Th><Th>{t('ws.fb.status')}</Th></tr></thead>
          <tbody>{data.rows.map(r => (
            <ExpandRow key={r.id} cols={7} testid={'f204-row-' + r.id} open={openId === r.id} onToggle={() => setOpenId(id => (id === r.id ? null : r.id))}
              label={t('ws.fb.open_note', { id: r.id })} panel={<Detail t={t} row={r} onStatus={onStatus} openScreen={openScreen} />}>
              <td style={{ whiteSpace: 'nowrap' }}>{stamp(Date.parse(r.createdAt))}</td>
              <td>{r.screen || ''}</td>
              <td title={r.text} style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.text}</td>
              <td title={r.email}>{r.author || r.email}</td>
              <td className="num">{(r.pins || []).length}</td>
              <td><StatusPill tone={TONE[r.status]}>{t('ws.fb.status_' + r.status)}</StatusPill></td>
            </ExpandRow>
          ))}</tbody>
        </Table> : null}
        {ready && data.total ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'flex-end', paddingTop: 6 }}>
          <span style={{ color: 'var(--muted)' }} data-testid="f204-page">{t('ws.fb.page', { page, pages, total: data.total })}</span>
          {pages > 1 ? <><button type="button" className="btn sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)} data-testid="f204-prev">{t('ws.fb.prev')}</button>
          <button type="button" className="btn sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)} data-testid="f204-next">{t('ws.fb.next')}</button></> : null}
        </div> : null}
      </Section>
    </div>
  );
}
