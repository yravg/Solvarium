// I-05 Targets tab of the F67 window: saved FTP / FTPS / SFTP / cloud destinations. The list and the form talk to the server layer (app/storagetargets.mjs,
// /api/storage-targets): a password, passphrase or token is sent once and never comes back, the page only sees "set". Without that layer (a static build)
// the tab says so and offers nothing to store. ASSUMED field list (Spider's F67 Web page is not documented here); no upload is built, only the test.
import React from 'react';
import { Btn, Chip, Sec } from './c08kit.jsx';
import { bestEffort } from '../../util/safe.js';

const TYPES = [['ftp', 'FTP'], ['ftps', 'FTPS'], ['sftp', 'SFTP'], ['cloud', 'tg_t_cloud']];
const PORT = { ftp: 21, ftps: 990, sftp: 22 };
const BLANK = { id: '', name: '', type: 'sftp', host: '', port: '', user: '', folder: '', auth: 'password', keyFile: '', hostKey: '', url: '', bucket: '', password: '', passphrase: '', token: '' };
const dm = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '');
const where = (x) => (x.type === 'cloud' ? (x.bucket ? x.bucket + ' · ' : '') + (x.url || '') : x.host + ':' + x.port + (x.folder ? ' ' + x.folder : ''));

export async function call(method, path, body, signal) {
  const r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, signal });
  const txt = await r.text();
  let o = null; try { o = JSON.parse(txt); } catch (e) { bestEffort('storage targets: the dev server answers a page for an unknown path')(e); }
  if (!o || typeof o !== 'object') throw Object.assign(new Error('no server'), { off: true });
  if (!r.ok) throw new Error(o.error || 'HTTP ' + r.status);
  return o;
}

export default function F67Targets({ api }) {
  const t = api.t, viewer = api.role() === 'viewer';
  const [data, setData] = React.useState(null);       // null = loading, { off } = no server layer, { targets } = loaded
  const [sel, setSel] = React.useState('');          // '' = none, 'new', or a target id
  const [form, setForm] = React.useState(BLANK);
  const [busy, setBusy] = React.useState('');         // '' | 'test' | 'save'
  const [res, setRes] = React.useState(null);         // the last test shown in the form
  const [err, setErr] = React.useState('');
  const [ask, setAsk] = React.useState(false);        // Delete asks once more
  const abort = React.useRef(null), base = React.useRef('');
  const set = (p) => setForm(f => ({ ...f, ...p }));
  React.useEffect(() => { call('GET', '/api/storage-targets').then(setData, e => setData(e.off ? { off: true } : { off: true, why: e.message })); }, []);

  const pick = (x) => { const f = x ? { ...BLANK, ...x, password: '', passphrase: '', token: '' } : BLANK; base.current = JSON.stringify(f); setSel(x ? x.id : 'new'); setForm(f); setRes(x && x.lastTest ? { ...x.lastTest, kept: true } : null); setErr(''); setAsk(false); };
  const cur = data && data.targets && sel && sel !== 'new' ? data.targets.find(x => x.id === sel) : null;
  const body = () => { const { id, passwordSet, passphraseSet, tokenSet, tokenHint, lastTest, ...f } = form; return { ...(sel !== 'new' && sel ? { id: sel } : {}), ...f, name: f.name || f.host || '' }; };
  const run = async (what, fn) => { setErr(''); setBusy(what); try { await fn(); } catch (e) { if (e.name !== 'AbortError') setErr(e.message); } finally { setBusy(''); } };
  const save = () => run('save', async () => {
    const o = await call('PUT', '/api/storage-targets', { target: body() });
    setData(o); const x = o.targets.find(y => y.id === (o.savedId || sel)); if (x) pick(x); api.toast(t('ws.imx.tg_saved'));
  });
  const test = () => run('test', async () => {
    abort.current = new AbortController(); setRes(null);
    const b = body(), draft = Object.fromEntries(Object.entries(b).filter(([k, v]) => k !== 'id' && (v !== '' || k === 'folder')));
    const dirty = !cur || JSON.stringify(form) !== base.current;   // an unchanged stored target is tested as stored, so the result is kept on it
    const o = await call('POST', '/api/storage-targets/test', dirty ? { ...(cur ? { id: cur.id } : {}), target: draft } : { id: cur.id }, abort.current.signal);
    setRes(o); if (o.cfg) setData(d => ({ ...d, ...o.cfg }));
  });
  const del = () => { if (!ask) { setAsk(true); return; } run('save', async () => { setData(await call('DELETE', '/api/storage-targets?id=' + encodeURIComponent(cur.id))); setSel(''); setForm(BLANK); setRes(null); setAsk(false); api.toast(t('ws.imx.tg_deleted')); }); };
  const stop = () => { if (abort.current) abort.current.abort(); };

  const lastText = (x) => (!x.lastTest ? '– ' + t('ws.imx.tg_never') : (x.lastTest.ok ? '✓ ' + t(x.lastTest.level === 'reach' ? 'ws.imx.tg_reach' : 'ws.imx.tg_ok') : '✕ ' + t('ws.imx.tg_fail')) + ' ' + dm(x.lastTest.at));
  const ty = form.type, off = viewer || !!busy, secret = (set_, name, label, hint, tid) => (
    <label className="c4-sub tg-f">{label}
      <input type="password" autoComplete="new-password" value={form[name]} disabled={off} placeholder={set_ ? t('ws.imx.tg_kept') + (hint ? ' ' + hint : '') : ''} onChange={e => set({ [name]: e.target.value })} data-testid={'f67-tg-' + tid} />
      {set_ ? <button type="button" className="tg-clear" disabled={off} onClick={() => run('save', async () => { const o = await call('PUT', '/api/storage-targets', { target: { id: sel, clear: [name] } }); setData(o); pick(o.targets.find(y => y.id === sel)); })} data-testid={'f67-tg-clear-' + tid}>{t('ws.imx.tg_clear')}</button> : null}
    </label>);
  const field = (name, label, tid, extra = {}) => (
    <label className="c4-sub tg-f">{label}<input type="text" value={form[name]} disabled={off} onChange={e => set({ [name]: e.target.value })} data-testid={'f67-tg-' + tid} {...extra} /></label>);

  if (!data) return <Sec title={t('ws.imx.tg_list')} testid="f67-tg"><div className="c4-note" data-testid="f67-tg-loading">{t('ws.imx.tg_loading')}</div></Sec>;
  if (data.off) return <Sec title={t('ws.imx.tg_list')} testid="f67-tg"><div className="c8-banner warn" data-testid="f67-tg-noserver"><Chip kind="warn">{t('ws.imx.tg_disabled')}</Chip> <span>{t('ws.imx.tg_no_server')}</span></div></Sec>;
  return (
    <>
      <Sec title={'1 · ' + t('ws.imx.tg_list')} testid="f67-tg" right={<Btn kind="primary" onClick={() => pick(null)} disabled={viewer} title={viewer ? t('ws.imx.tg_viewer') : undefined} data-testid="f67-tg-add">{t('ws.imx.tg_add')}</Btn>}>
        {viewer ? <div className="c4-note" data-testid="f67-tg-viewer">{t('ws.imx.tg_viewer')}</div> : null}
        {!data.targets.length ? <div className="c4-note" data-testid="f67-tg-empty">{t('ws.imx.tg_empty')}</div> : (
          <table className="c4-tbl" data-testid="f67-tg-list">
            <thead><tr><th>{t('ws.imx.tg_c_name')}</th><th>{t('ws.imx.tg_c_type')}</th><th>{t('ws.imx.tg_c_where')}</th><th>{t('ws.imx.tg_c_test')}</th></tr></thead>
            <tbody>{data.targets.map(x => (
              <tr key={x.id} className={sel === x.id ? 'on' : ''}>
                <td><button type="button" className="tg-link" onClick={() => pick(x)} aria-pressed={sel === x.id} data-testid={'f67-tg-row-' + x.id}>{x.name}</button></td>
                <td><Chip kind="info">{x.type === 'cloud' ? t('ws.imx.tg_t_cloud') : x.type.toUpperCase()}</Chip></td>
                <td className="c4-mono">{where(x)}</td>
                <td><span className={x.lastTest ? (x.lastTest.ok ? 'tg-good' : 'tg-bad') : ''} data-testid={'f67-tg-last-' + x.id}>{lastText(x)}</span></td>
              </tr>))}</tbody>
          </table>)}
        <div className="c4-note">{t('ws.imx.tg_scope_note')}</div>
      </Sec>
      {sel ? (
        <Sec title={'2 · ' + t('ws.imx.tg_edit')} testid="f67-tg-form">
          <div className="tg-grid">
            {field('name', t('ws.imx.tg_name'), 'name')}
            <label className="c4-sub tg-f">{t('ws.imx.tg_type')}
              <select value={ty} disabled={off || !!cur} onChange={e => set({ type: e.target.value })} data-testid="f67-tg-type">{TYPES.map(([v, l]) => <option key={v} value={v}>{l.startsWith('tg_') ? t('ws.imx.' + l) : l}</option>)}</select></label>
            {ty !== 'cloud' ? (<>
              {field('host', t('ws.imx.tg_host'), 'host', { placeholder: 'sftp.example.org' })}
              {field('port', t('ws.imx.tg_port'), 'port', { inputMode: 'numeric', placeholder: String(PORT[ty]) })}
              {field('user', t('ws.imx.tg_user'), 'user')}
              {ty === 'sftp' ? (
                <label className="c4-sub tg-f">{t('ws.imx.tg_signin')}
                  <select value={form.auth} disabled={off} onChange={e => set({ auth: e.target.value })} data-testid="f67-tg-auth"><option value="password">{t('ws.imx.tg_auth_pw')}</option><option value="key">{t('ws.imx.tg_auth_key')}</option></select></label>) : null}
              {ty !== 'sftp' || form.auth === 'password' ? secret(cur && cur.passwordSet, 'password', t('ws.imx.tg_password'), '', 'password') : null}
              {ty === 'sftp' && form.auth === 'key' ? (<>{field('keyFile', t('ws.imx.tg_keyfile'), 'keyfile', { placeholder: '/home/user/.ssh/id_ed25519' })}{secret(cur && cur.passphraseSet, 'passphrase', t('ws.imx.tg_passphrase'), '', 'passphrase')}</>) : null}
              {field('folder', t('ws.imx.tg_folder'), 'folder', { placeholder: '/plans' })}
              {ty === 'sftp' ? field('hostKey', t('ws.imx.tg_hostkey'), 'hostkey', { placeholder: 'SHA256:…' }) : null}
            </>) : (<>
              {field('url', t('ws.imx.tg_url'), 'url', { placeholder: 'https://storage.example.org' })}
              {field('bucket', t('ws.imx.tg_bucket'), 'bucket')}
              {secret(cur && cur.tokenSet, 'token', t('ws.imx.tg_token'), cur && cur.tokenHint, 'token')}
            </>)}
          </div>
          {ty === 'ftp' ? <div className="c4-note" data-testid="f67-tg-ftp-note">{t('ws.imx.tg_ftp_plain')}</div> : null}
          {ty === 'sftp' ? <div className="c4-note" data-testid="f67-tg-sftp-note"><Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> {t('ws.imx.tg_sftp_note')}</div> : null}
          <div className="c4-note" data-testid="f67-tg-secret-note"><Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> {t('ws.imx.tg_secret_note')}</div>
          <div className="c8-bar">
            <Btn onClick={test} disabled={viewer || !!busy} data-testid="f67-tg-test">{t('ws.imx.tg_test')}</Btn>
            {busy === 'test' ? <><span className="c4-note" role="status" data-testid="f67-tg-testing">{t('ws.imx.tg_testing', { host: ty === 'cloud' ? form.url : form.host })}</span><Btn onClick={stop} data-testid="f67-tg-stop">{t('ws.imx.tg_stop')}</Btn></> : null}
            <span className="c4-grow" />
            {cur ? <Btn kind={ask ? 'danger' : ''} onClick={del} disabled={viewer || !!busy} data-testid="f67-tg-delete">{ask ? t('ws.imx.tg_delete_ask', { name: cur.name }) : t('ws.imx.tg_delete')}</Btn> : null}
            <Btn kind="primary" onClick={save} disabled={viewer || !!busy} data-testid="f67-tg-save">{t('ws.imx.tg_save')}</Btn>
          </div>
          {res ? <div className={'c8-banner ' + (res.ok ? 'good' : 'bad')} role="status" data-testid="f67-tg-result"><Chip kind={res.ok ? 'good' : 'bad'}>{res.ok ? '✓ ' + t(res.level === 'reach' ? 'ws.imx.tg_reach' : 'ws.imx.tg_ok') : '✕ ' + t('ws.imx.tg_fail')}</Chip> <span>{res.kept ? dm(res.at) + ' · ' : ''}{res.detail}{res.ms != null && !res.kept ? ' · ' + t('ws.imx.tg_in', { s: (res.ms / 1000).toFixed(1) }) : ''}</span></div> : null}
          {err ? <div className="c8-banner bad" role="alert" data-testid="f67-tg-error"><span>{err}</span></div> : null}
        </Sec>) : null}
    </>);
}
