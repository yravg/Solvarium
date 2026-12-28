// F172 Connectors tab (PLG-063 screen; server/connectors.mjs). An owner sets up a connector: an https base URL, the header that carries
// the secret, and the secret itself (sent once, sealed on the server, never shown again: the list shows only its last four characters).
// Server runs: the commands a live company extension runs on the server at its cadence, their last result, and Run now (owner or editor).
import React from 'react';
import { Sec, Btn } from './c08kit.jsx';
import { connectors } from '../../plugins/storePublic.js';
import { orgStore } from '../../plugins/orgStore.js';
import { getRole } from '../../projects/role.js';
import { tr } from '../../i18n/index.js';
import { confirmDialog } from '../../util/appDialog.ts';

const BLANK = { name: '', baseUrl: '', header: 'authorization', secret: '' };
const err = (r) => (r.body && r.body.error) || (r.status === 0 ? 'offline' : String(r.status));

export default function F172Connectors({ k }) {
  const cx = React.useMemo(() => connectors(), []), store = React.useMemo(() => orgStore(), []);
  const [list, setList] = React.useState(null), [form, setForm] = React.useState(BLANK), [msg, setMsg] = React.useState('');
  const [pkgs, setPkgs] = React.useState([]), [key, setKey] = React.useState(''), [runs, setRuns] = React.useState(null);
  const role = getRole(), owner = role === 'owner', writer = owner || role === 'editor';
  const load = React.useCallback(() => cx.list().then(r => setList(r.status === 200 ? r.body : { connectors: [], error: err(r) })), [cx]);
  React.useEffect(() => { if (cx.connected) { load(); store.list().then(r => setPkgs(r.status === 200 && r.body ? (r.body.packages || []).filter(p => p.live && !p.removedAt) : [])); } }, [cx, store, load]);
  const loadRuns = React.useCallback((kk) => { setRuns(null); if (kk) cx.runs(kk).then(r => setRuns(r.status === 200 ? r.body : { runs: [], error: err(r) })); }, [cx]);
  React.useEffect(() => { loadRuns(key); }, [key, loadRuns]);
  if (!cx.connected) return <div className="c4-note" data-testid="f172-cx-offline">{k('cx_offline')}</div>;
  const save = async () => {
    const r = await cx.save(form.name.trim(), { baseUrl: form.baseUrl.trim(), header: form.header.trim(), secret: form.secret });
    setMsg(r.status === 200 ? k('cx_saved', { name: r.body.connector.name }) : k('cx_failed', { error: err(r) }));
    if (r.status === 200) { setForm(BLANK); load(); }
  };
  const remove = async (name) => {
    if (!(await confirmDialog({ title: tr('ws.dlg.remove_title'), message: k('cx_remove_q', { name }), confirmLabel: tr('ws.dlg.remove'), tone: 'danger', testid: 'f172-cx-remove' }))) return;
    const r = await cx.remove(name);
    setMsg(r.status === 200 ? k('cx_removed', { name }) : k('cx_failed', { error: err(r) }));
    load();
  };
  const runNow = async (command) => {
    const r = await cx.runNow(key, command);
    setMsg(r.status === 200 ? k('cx_ran', { command, status: (r.body && r.body.status) || 'ok' }) : k('cx_failed', { error: err(r) }));
    loadRuns(key);
  };
  return <>
    <div className="c4-note">{k('cx_lead')}</div>
    {msg ? <div className="c4-note" role="status" data-testid="f172-cx-msg">{msg}</div> : null}
    <Sec title={k('cx_title')} testid="f172-cx">
      {!list ? <div className="c4-note" role="status">{k('loading')}</div> : <>
        {list.canStoreSecrets === false ? <div className="c4-note" data-testid="f172-cx-nosecret">{k('cx_no_secret')}</div> : null}
        {!list.connectors.length ? <div className="c4-note" data-testid="f172-cx-none">{k('cx_none')}</div>
          : <table className="c4-tbl" data-testid="f172-cx-list"><thead><tr><th>{k('cx_name')}</th><th>{k('cx_url')}</th><th>{k('cx_header')}</th><th>{k('cx_secret')}</th><th /></tr></thead>
            <tbody>{list.connectors.map(c => <tr key={c.name} data-testid={'f172-cx-' + c.name}><td>{c.name}</td><td>{c.baseUrl}</td><td>{c.header}</td><td>{c.secretSet ? k('cx_secret_set', { hint: c.hint || '' }) : k('cx_secret_none')}</td>
              <td>{owner ? <><Btn onClick={() => setForm({ name: c.name, baseUrl: c.baseUrl, header: c.header, secret: '' })} data-testid={'f172-cx-edit-' + c.name}>{k('cx_edit')}</Btn> <Btn onClick={() => remove(c.name)} data-testid={'f172-cx-del-' + c.name}>{k('cx_remove')}</Btn></> : null}</td></tr>)}</tbody></table>}
      </>}
    </Sec>
    {owner ? <Sec title={k('cx_setup')} testid="f172-cx-form">
      <div className="c4-row" style={{ flexWrap: 'wrap', gap: 6 }}>
        <label>{k('cx_name')} <input className="c4-in" value={form.name} onChange={e => setForm({ ...form, name: e.target.value.toLowerCase() })} placeholder="crm" data-testid="f172-cx-in-name" /></label>
        <label>{k('cx_url')} <input className="c4-in" value={form.baseUrl} onChange={e => setForm({ ...form, baseUrl: e.target.value })} placeholder="https://api.example.com/v1" data-testid="f172-cx-in-url" style={{ minWidth: 240 }} /></label>
        <label>{k('cx_header')} <input className="c4-in" value={form.header} onChange={e => setForm({ ...form, header: e.target.value })} data-testid="f172-cx-in-header" /></label>
        <label>{k('cx_secret')} <input className="c4-in" type="password" autoComplete="new-password" value={form.secret} onChange={e => setForm({ ...form, secret: e.target.value })} placeholder={k('cx_secret_keep')} data-testid="f172-cx-in-secret" /></label>
        <Btn kind="primary" disabled={!form.name || !form.baseUrl} onClick={save} data-testid="f172-cx-save">{k('cx_save')}</Btn>
      </div>
      <div className="c4-note">{k('cx_secret_note')}</div>
    </Sec> : <div className="c4-note">{k('cx_owner_only')}</div>}
    <Sec title={k('runs_title')} testid="f172-runs">
      <label>{k('runs_pick')} <select className="c4-in" value={key} onChange={e => setKey(e.target.value)} data-testid="f172-runs-key"><option value="">-</option>{pkgs.map(p => <option key={p.key} value={p.key}>{p.name || p.key} {p.live}</option>)}</select></label>
      {!key ? null : !runs ? <div className="c4-note" role="status">{k('loading')}</div> : runs.error ? <div className="c4-note">{k('cx_failed', { error: runs.error })}</div>
        : !runs.runs.length ? <div className="c4-note" data-testid="f172-runs-none">{k('runs_none')}</div>
          : <table className="c4-tbl" data-testid="f172-runs-list"><thead><tr><th>{k('runs_cmd')}</th><th>{k('runs_cadence')}</th><th>{k('runs_last')}</th><th>{k('runs_status')}</th><th>{k('runs_next')}</th><th /></tr></thead>
            <tbody>{runs.runs.map(x => <tr key={x.command} data-testid={'f172-run-' + x.command}><td>{x.name}</td><td>{x.cadence}</td><td>{x.lastAt ? String(x.lastAt).slice(0, 16) : '-'}</td><td>{x.status || '-'}{x.error ? ': ' + x.error : ''}</td><td>{String(x.nextAt || '').slice(0, 16)}</td>
              <td>{writer ? <Btn onClick={() => runNow(x.command)} data-testid={'f172-run-now-' + x.command}>{k('runs_now')}</Btn> : null}</td></tr>)}</tbody></table>}
      {runs && runs.refused ? <div className="c4-note">{k('runs_refused', { why: runs.refused.message || runs.refused.code || runs.refused })}</div> : null}
    </Sec>
  </>;
}
