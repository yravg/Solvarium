// I-05 Targets tab of the F67 window: saved FTP / FTPS / SFTP / cloud destinations. The list and the form talk to the server layer (app/storagetargets.mjs,
// /api/storage-targets): a password, passphrase or token is sent once and never comes back, the page only sees "set". Without that layer (a static build)
// the tab says so and offers nothing to store. ASSUMED field list (Spider's F67 Web page is not documented here). The Upload section sends through the org transport routes
// (io/transportClient.js): the secret is typed per use and kept in memory only; an SFTP server is pinned by its host key on first use.
import React from 'react';
import { Btn, Chip, Sec } from './c08kit.tsx';
import { bestEffort } from '../../util/safe.js';
import * as X from '../../io/transportClient.js';
import { readEffective } from '../logic/editions.js';
import { useXfer, whyOff, xferError, SecretField, hasSecret, asciiName } from './xfer.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const TYPES = [['ftp', 'FTP'], ['ftps', 'FTPS'], ['sftp', 'SFTP'], ['cloud', 'tg_t_cloud']];
const PORT = { ftp: 21, ftps: 990, sftp: 22 };
const BLANK = { id: '', name: '', type: 'sftp', host: '', port: '', user: '', folder: '', auth: 'password', mode: 'passive', keyFile: '', hostKey: '', url: '', bucket: '', password: '', passphrase: '', token: '' };
const dm = (iso: any) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '');
const dmy = (iso: any) => (iso ? dm(iso) + '/' + iso.slice(2, 4) : '');
/** a fingerprint as the board shows it: SHA256:Qk3x…9mWc */
const fpHexOf = (v: any) => X.fpHex(v);
const shortFp = (v: any) => (v && v.length > 20 ? v.slice(0, 11) + '…' + v.slice(-4) : v || '');
const where = (x: any) => (x.type === 'cloud' ? (x.bucket ? x.bucket + ' · ' : '') + (x.url || '') : x.host + ':' + x.port + (x.folder ? ' ' + x.folder : ''));

export async function call(method: any, path?: any, body?: any, signal?: any) {
  const r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, signal });
  const txt = await r.text();
  let o = null; try { o = JSON.parse(txt); } catch (e) { bestEffort('storage targets: the dev server answers a page for an unknown path')(e); }
  if (!o || typeof o !== 'object') throw Object.assign(new Error('no server'), { off: true });
  if (!r.ok) throw new Error(o.error || 'HTTP ' + r.status);
  return o;
}

/** The Upload section of one saved FTP / SFTP target: Test sign-in and Upload now go through the server; the secret stays in this component's state. */
function Upload({ api, cur, viewer, onSaved }: any) {
  const t = api.t, x = useXfer(), sftp = cur.type === 'sftp';
  const [fp, setFp] = React.useState(false);
  const [secret, setSecret] = React.useState({}), [busy, setBusy] = React.useState(''), [msg, setMsg] = React.useState<any>(null), [seen, setSeen] = React.useState<any>(null);
  const fileIn = React.useRef<any>(null);
  React.useEffect(() => { setSecret({}); setMsg(null); setSeen(null); setFp(false); }, [cur.id]);
  const off = whyOff(x, cur.type), pin = sftp ? X.fpHex(cur.hostKey) : '', need = sftp && !pin, dis = viewer || !!busy || !!off || need || !hasSecret(cur, secret);
  const go = async (what: any, fn?: any) => { setMsg(null); setBusy(what); try { await fn(); } catch (e) { if (e instanceof X.TransportError && e.code === 'hostkey' && fpHexOf((e as any).seen)) { setSeen({ hex: fpHexOf((e as any).seen), label: (e as any).seen }); setFp(false); } else setMsg({ ok: false, text: xferError(t, e) }); } finally { setBusy(''); } };
  const changed = !!(seen && pin && seen.hex !== pin);
  const setPin = (hostKey: any) => go('pin', async () => { onSaved(await call('PUT', '/api/storage-targets', { target: { id: cur.id, hostKey } })); setSeen(null); api.toast(t(hostKey ? 'ws.xfer.hk_pinned_toast' : 'ws.xfer.hk_forgot_toast')); });
  const upload = (name: any, bytes?: any) => go('up', async () => { await X.send((x as any)!.org.id, cur, ({ secret, fileName: name, bytes } as any)); setMsg({ ok: true, text: t('ws.xfer.up_ok', { name, where: where(cur) }) }); });
  return (
    <Sec title={t('ws.xfer.up_h')} testid="f67-up">
      {off ? <div className="c8-banner warn" data-testid="f67-up-off"><Chip kind="warn">{t('ws.imx.tg_disabled')}</Chip> <span>{t('ws.xfer.' + off)}</span></div> : null}
      {cur.type === 'ftp' ? <div className="c4-note" data-testid="f67-up-mode">{t('ws.xfer.up_mode_is', { mode: t('ws.xfer.mode_' + (cur.mode === 'active' ? 'active' : 'passive')) })}</div> : null}
      {sftp ? (
        <div data-testid="f67-up-hk">
          <div className="c4-note">{pin ? <>{t('ws.xfer.hk_pinned')} <span className="c4-mono" data-testid="f67-up-pinned">{X.fpLabel(pin)}</span></> : t('ws.xfer.hk_none')}</div>
          {seen && !changed ? <div className="c8-banner warn" role="status" data-testid="f67-up-seen"><span>{t(!pin ? 'ws.xfer.hk_seen' : 'ws.xfer.hk_same')} <span className="c4-mono" data-testid="f67-up-seen-fp">{seen.label}</span></span></div> : null}
          {changed ? <div className="c8-banner bad" role="alert" data-testid="f67-up-seen"><span>{'✕ ' + t(cur.hostKeyAt ? 'ws.imx.tg_hk_changed' : 'ws.imx.tg_hk_changed_nd', { date: dmy(cur.hostKeyAt) })}{fp ? <> <span className="c4-mono" data-testid="f67-up-seen-fp">{seen.label}</span></> : null}</span></div> : null}
          <div className="c8-bar">
            <Btn onClick={() => go('hk', async () => setSeen(await X.hostKey((x as any)!.org.id, cur)))} disabled={viewer || !!busy || !!off} data-testid="f67-up-fetch">{t('ws.xfer.hk_fetch')}</Btn>
            {changed ? <Btn onClick={() => setFp((v: any) => !v)} aria-expanded={fp} data-testid="f67-up-show-fp">{t(fp ? 'ws.imx.tg_hk_hide' : 'ws.imx.tg_hk_show')}</Btn> : null}
            {seen && seen.hex !== pin ? <Btn kind={changed ? 'dash' : 'primary'} onClick={() => setPin(seen.label)} disabled={viewer || !!busy} data-testid="f67-up-pin">{t(changed ? 'ws.imx.tg_hk_trust' : 'ws.xfer.hk_pin')}</Btn> : null}
            {pin ? <Btn onClick={() => setPin('')} disabled={viewer || !!busy} data-testid="f67-up-forget">{t('ws.xfer.hk_forget')}</Btn> : null}
          </div>
        </div>) : null}
      <div className="tg-grid"><SecretField target={cur} value={secret} onChange={setSecret} disabled={viewer || !!busy} t={t} className="c4-sub tg-f" tid="f67-up" /></div>
      <div className="c4-note" data-testid="f67-up-note">{t('ws.xfer.up_note')}</div>
      <div className="c8-bar">
        <Btn onClick={() => go('test', async () => { await X.send((x as any)!.org.id, cur, { secret, test: true }); setMsg({ ok: true, text: t('ws.xfer.up_test_ok') }); })} disabled={dis} data-testid="f67-up-test">{t('ws.xfer.up_test')}</Btn>
        <Btn kind="primary" onClick={() => upload(asciiName(api.project().name || 'plan') + '.json', JSON.stringify(api.project()))} disabled={dis} data-testid="f67-up-project">{t('ws.xfer.up_project')}</Btn>
        <Btn onClick={() => fileIn.current && fileIn.current.click()} disabled={dis} data-testid="f67-up-choose">{t('ws.xfer.up_file')}</Btn>
        <input ref={fileIn} type="file" hidden aria-label={t('ws.xfer.up_file')} data-testid="f67-up-file" onChange={(e: any) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) f.arrayBuffer().then((b: any) => upload(asciiName(f.name), new Uint8Array(b))); }} />
        {busy ? <span className="c4-note" role="status" data-testid="f67-up-busy">{t('ws.xfer.up_busy')}</span> : null}
      </div>
      {msg ? <div className={'c8-banner ' + (msg.ok ? 'good' : 'bad')} role={msg.ok ? 'status' : 'alert'} data-testid={msg.ok ? 'f67-up-ok' : 'f67-up-err'}><span>{msg.text}</span></div> : null}
    </Sec>);
}

export default function F67Targets({ api }: WinWindowProps) {
  const t = api.t, viewer = api.role() === 'viewer', lock = readEffective(typeof localStorage !== 'undefined' ? localStorage : null).edition === 'viewer', ro = viewer || lock;   // ro: the role or the Free Viewer edition leaves the targets read-only (ASSUMED: a paid edition holds them; F67 itself is already locked below the portfolio flag)
  const [data, setData] = React.useState<any>(null);       // null = loading, { off } = no server layer, { targets } = loaded
  const [sel, setSel] = React.useState('');          // '' = none, 'new', or a target id
  const [form, setForm] = React.useState(BLANK);
  const [busy, setBusy] = React.useState('');         // '' | 'test' | 'save'
  const [res, setRes] = React.useState<any>(null);         // the last test shown in the form
  const [err, setErr] = React.useState('');
  const [ask, setAsk] = React.useState(false);        // Delete asks once more
  const abort = React.useRef<any>(null), base = React.useRef('');
  const set = (p: any) => setForm((f: any) => ({ ...f, ...p }));
  React.useEffect(() => { call('GET', '/api/storage-targets').then(setData, (e: any) => setData(e.off ? { off: true } : { off: true, why: e.message })); }, []);

  const pick = (x: any) => { const f = x ? { ...BLANK, ...x, password: '', passphrase: '', token: '' } : BLANK; base.current = JSON.stringify(f); setSel(x ? x.id : 'new'); setForm(f); setRes(x && x.lastTest ? { ...x.lastTest, kept: true } : null); setErr(''); setAsk(false); };
  const cur = data && data.targets && sel && sel !== 'new' ? data.targets.find((x: any) => x.id === sel) : null;
  const body = () => { const { id, passwordSet, passphraseSet, tokenSet, tokenHint, lastTest, ...f } = form as any; return { ...(sel !== 'new' && sel ? { id: sel } : {}), ...f, name: f.name || f.host || '' }; };
  const run = async (what: any, fn?: any) => { setErr(''); setBusy(what); try { await fn(); } catch (e) { if ((e as any).name !== 'AbortError') setErr((e as any).message); } finally { setBusy(''); } };
  const save = () => run('save', async () => {
    const o = await call('PUT', '/api/storage-targets', { target: body() });
    setData(o); const x = o.targets.find((y: any) => y.id === (o.savedId || sel)); if (x) pick(x); api.toast(t('ws.imx.tg_saved'));
  });
  const test = () => run('test', async () => {
    abort.current = new AbortController(); setRes(null);
    const b = body(), draft = Object.fromEntries(Object.entries(b).filter(([k, v]: any) => k !== 'id' && (v !== '' || k === 'folder')));
    const dirty = !cur || JSON.stringify(form) !== base.current;   // an unchanged stored target is tested as stored, so the result is kept on it
    const o = await call('POST', '/api/storage-targets/test', dirty ? { ...(cur ? { id: cur.id } : {}), target: draft } : { id: cur.id }, abort.current.signal);
    setRes(o); if (o.cfg) setData((d: any) => ({ ...d, ...o.cfg }));
  });
  const del = () => { if (!ask) { setAsk(true); return; } run('save', async () => { setData(await call('DELETE', '/api/storage-targets?id=' + encodeURIComponent(cur.id))); setSel(''); setForm(BLANK); setRes(null); setAsk(false); api.toast(t('ws.imx.tg_deleted')); }); };
  const stop = () => { if (abort.current) abort.current.abort(); };

  const lastText = (x: any) => (!x.lastTest ? '– ' + t('ws.imx.tg_never') : (x.lastTest.ok ? '✓ ' + t(x.lastTest.level === 'reach' ? 'ws.imx.tg_reach' : 'ws.imx.tg_ok') : '✕ ' + t('ws.imx.tg_fail')) + ' ' + dm(x.lastTest.at));
  const ty = form.type, off = ro || !!busy, secret = (set_: any, name?: any, label?: any, hint?: any, tid?: any, w: any = '') => (
    <label className={'c4-sub tg-f ' + w}>{label}
      <input type="password" autoComplete="new-password" value={(form as any)[name]} disabled={off} placeholder={set_ ? t('ws.imx.tg_kept') + (hint ? ' ' + hint : '') : ''} onChange={(e: any) => set({ [name]: e.target.value })} data-testid={'f67-tg-' + tid} />
      {set_ ? <button type="button" className="tg-clear" disabled={off} onClick={() => run('save', async () => { const o = await call('PUT', '/api/storage-targets', { target: { id: sel, clear: [name] } }); setData(o); pick(o.targets.find((y: any) => y.id === sel)); })} data-testid={'f67-tg-clear-' + tid}>{t('ws.imx.tg_clear')}</button> : null}
    </label>);
  const field = (name: any, label?: any, tid?: any, extra: any = {}, w: any = '') => (
    <label className={'c4-sub tg-f ' + w}>{label}<input type="text" value={(form as any)[name]} disabled={off} onChange={(e: any) => set({ [name]: e.target.value })} data-testid={'f67-tg-' + tid} {...extra} /></label>);
  const seg = (tid: any, label?: any, value?: any, opts?: any, onPick?: any, dis?: any) => (   // a segmented choice; each button keeps its own test id
    <div className="c4-sub tg-f"><span id={'f67-tg-' + tid + '-l'}>{label}</span>
      <div className="imx-seg" role="radiogroup" aria-labelledby={'f67-tg-' + tid + '-l'} data-testid={'f67-tg-' + tid}>
        {opts.map(([v, l]: any) => <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} disabled={dis} onClick={() => onPick(v)} data-testid={'f67-tg-' + tid + '-' + v}>{l}</button>)}
      </div></div>);

  if (!data) return <Sec title={t('ws.imx.tg_list')} testid="f67-tg"><div className="c4-note" data-testid="f67-tg-loading">{t('ws.imx.tg_loading')}</div></Sec>;
  if (data.off) return (
    <Sec title={t('ws.imx.tg_list')} testid="f67-tg">
      <div className="c8-banner warn" data-testid="f67-tg-noserver"><Chip kind="warn">{t('ws.imx.tg_disabled')}</Chip> <span>{t('ws.imx.tg_no_server')}</span></div>
      {seg('type', t('ws.imx.tg_type'), '', TYPES.map(([v, l]: any) => [v, l.startsWith('tg_') ? t('ws.imx.' + l) : l]), () => {}, true)}
      <div className="c4-note" data-testid="f67-tg-off-types"><Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> {t('ws.imx.tg_off_types')}</div>
    </Sec>);
  return (
    <>
      <Sec title={t('ws.imx.tg_list')} testid="f67-tg">
        {viewer ? <div className="c4-note" data-testid="f67-tg-viewer">{t('ws.imx.tg_viewer')}</div> : null}
        {!data.targets.length ? (
          <div className="c8-banner info" data-testid="f67-tg-empty"><Chip kind="na">{'– ' + t('ws.imx.tg_empty_chip')}</Chip> <span>{t('ws.imx.tg_empty')}</span></div>) : (
          <table className="c4-tbl" data-testid="f67-tg-list">
            <thead><tr><th>{t('ws.imx.tg_c_name')}</th><th>{t('ws.imx.tg_c_type')}</th><th>{t('ws.imx.tg_c_where')}</th><th>{t('ws.imx.tg_c_test')}</th></tr></thead>
            <tbody>{data.targets.map((x: any) => (
              <tr key={x.id} className={sel === x.id ? 'on' : ''}>
                <td><button type="button" className="tg-link" onClick={() => pick(x)} aria-pressed={sel === x.id} data-testid={'f67-tg-row-' + x.id}>{x.name}</button></td>
                <td><Chip kind="info">{'i ' + (x.type === 'cloud' ? t('ws.imx.tg_t_cloud') : x.type.toUpperCase())}</Chip></td>
                <td className="c4-mono">{where(x)}</td>
                <td><Chip kind={x.lastTest ? (x.lastTest.ok ? 'good' : 'bad') : 'na'} testid={'f67-tg-last-' + x.id}>{lastText(x)}</Chip></td>
              </tr>))}</tbody>
          </table>)}
        <div className="c8-bar">
          <Btn kind={ro ? 'dash' : data.targets.length ? '' : 'primary'} onClick={() => pick(null)} disabled={ro} title={lock ? t('ws.imx.tg_locked') : viewer ? t('ws.imx.tg_viewer') : undefined} data-testid="f67-tg-add">{t('ws.imx.tg_add')}</Btn>
          {data.targets.length ? <span className="c4-note">{t('ws.imx.tg_used_by')} {t('ws.imx.tg_scope_note')}</span> : null}
        </div>
        {lock ? <div className="c4-note" data-testid="f67-tg-locked"><Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> {t('ws.imx.tg_locked')}</div> : null}
      </Sec>
      {sel ? (
        <Sec title={t('ws.imx.tg_edit')} testid="f67-tg-form">
          <div className="tg-row">
            {field('name', t('ws.imx.tg_name'), 'name', {}, 'tg-w-l')}
            {seg('type', t('ws.imx.tg_type'), ty, TYPES.map(([v, l]: any) => [v, l.startsWith('tg_') ? t('ws.imx.' + l) : l]), (v: any) => set({ type: v }), off || !!cur)}
          </div>
          {ty !== 'cloud' ? (<>
            <div className="tg-row">
              {field('host', t('ws.imx.tg_host'), 'host', { placeholder: 'sftp.example.org' }, 'tg-w-l')}
              {field('port', t('ws.imx.tg_port'), 'port', { inputMode: 'numeric', placeholder: String((PORT as any)[ty]) }, 'tg-w-s')}
              {field('user', t('ws.imx.tg_user'), 'user', {}, 'tg-w-m')}
            </div>
            <div className="tg-row">
              {ty === 'sftp' ? seg('auth', t('ws.imx.tg_signin'), form.auth, [['password', t('ws.imx.tg_auth_pw')], ['key', t('ws.imx.tg_auth_key')]], (v: any) => set({ auth: v }), off) : null}
              {ty !== 'sftp' || form.auth === 'password' ? secret(cur && cur.passwordSet, 'password', t('ws.imx.tg_password'), '', 'password', 'tg-w-m') : null}
              {ty === 'sftp' && form.auth === 'key' ? (<>{field('keyFile', t('ws.imx.tg_keyfile'), 'keyfile', { placeholder: '/home/user/.ssh/id_ed25519' }, 'tg-w-l')}{secret(cur && cur.passphraseSet, 'passphrase', t('ws.imx.tg_passphrase'), '', 'passphrase', 'tg-w-m')}</>) : null}
            </div>
            {ty === 'sftp' && form.auth === 'key' && form.keyFile.trim() ? <div className="c4-note" data-testid="f67-tg-keyname">{t('ws.imx.tg_keyread', { name: form.keyFile.trim().split(/[\/]/).pop() })}{cur && cur.passphraseSet ? ' ' + t('ws.imx.tg_passset') : ''}</div> : null}
            <div className="tg-row">
              {field('folder', t('ws.imx.tg_folder'), 'folder', { placeholder: '/plans' }, 'tg-w-m')}
              {ty === 'ftp' ? (
                <label className="c4-sub tg-f tg-w-m">{t('ws.xfer.mode_l')}
                  <select value={form.mode} disabled={off} onChange={(e: any) => set({ mode: e.target.value })} aria-describedby="f67-tg-mode-help" data-testid="f67-tg-mode"><option value="passive">{t('ws.xfer.mode_passive')} ({t('ws.xfer.recommended')})</option><option value="active">{t('ws.xfer.mode_active')}</option></select></label>) : null}
              {ty === 'sftp' ? field('hostKey', t('ws.imx.tg_hostkey'), 'hostkey', { placeholder: 'SHA256:…' }, 'tg-w-l') : null}
            </div>
          </>) : (
            <div className="tg-row">
              {field('url', t('ws.imx.tg_url'), 'url', { placeholder: 'https://storage.example.org' }, 'tg-w-l')}
              {field('bucket', t('ws.imx.tg_bucket'), 'bucket', {}, 'tg-w-m')}
              {secret(cur && cur.tokenSet, 'token', t('ws.imx.tg_token'), cur && cur.tokenHint, 'token', 'tg-w-m')}
            </div>)}
          {ty === 'sftp' && cur && cur.hostKey ? <div className="c4-note" data-testid="f67-tg-hostkey-pin">{t('ws.xfer.hk_pinned')} <span className="c4-mono">{shortFp(cur.hostKey)}</span>{cur.hostKeyAt ? ' (' + t('ws.imx.tg_hk_trusted', { date: dmy(cur.hostKeyAt) }) + ')' : ''}</div> : null}
          {ty === 'ftp' ? <div className="c4-note" id="f67-tg-mode-help" data-testid="f67-tg-mode-help">{t('ws.xfer.mode_help')}</div> : null}
          {ty === 'ftp' ? <div className="c4-note" data-testid="f67-tg-ftp-note">{t('ws.imx.tg_ftp_plain')}</div> : null}
          {ty === 'sftp' ? <div className="c4-note" data-testid="f67-tg-sftp-note"><Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> {t('ws.imx.tg_sftp_note')}</div> : null}
          <div className="c4-note" data-testid="f67-tg-secret-note"><Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> {t('ws.imx.tg_secret_note')}</div>
          <div className="c8-bar">
            <Btn onClick={test} disabled={ro || !!busy} data-testid="f67-tg-test">{t('ws.imx.tg_test')}</Btn>
            {res ? <span className="tg-res" role="status" data-testid="f67-tg-result"><Chip kind={res.ok ? 'good' : 'bad'}>{res.ok ? '✓ ' + t(res.level === 'reach' ? 'ws.imx.tg_reach' : 'ws.imx.tg_ok') : '✕ ' + t('ws.imx.tg_fail')}</Chip> <span>{res.kept ? dm(res.at) + ' · ' : ''}{res.detail}{res.ms != null && !res.kept ? ' · ' + t('ws.imx.tg_in', { s: (res.ms / 1000).toFixed(1) }) : ''}</span></span> : null}
            {busy === 'test' ? <><span className="c4-note" role="status" data-testid="f67-tg-testing">{t('ws.imx.tg_testing', { host: ty === 'cloud' ? form.url : form.host })}</span><Btn onClick={stop} data-testid="f67-tg-stop">{t('ws.imx.tg_stop')}</Btn></> : null}
            <span className="c4-grow" />
            {cur ? <Btn kind={ask ? 'danger' : ''} onClick={del} disabled={ro || !!busy} data-testid="f67-tg-delete">{ask ? t('ws.imx.tg_delete_ask', { name: cur.name }) : t('ws.imx.tg_delete')}</Btn> : null}
            <Btn kind="primary" onClick={save} disabled={ro || !!busy} data-testid="f67-tg-save">{t('ws.imx.tg_save')}</Btn>
          </div>
          {busy === 'test' ? <div className="tg-skel" aria-hidden="true" data-testid="f67-tg-skel"><i /><i /><i /></div> : null}
          {err ? <div className="c8-banner bad" role="alert" data-testid="f67-tg-error"><span>{err}</span></div> : null}
        </Sec>) : null}
      {cur && (cur.type === 'ftp' || cur.type === 'sftp') ? <Upload api={api} cur={cur} viewer={ro} onSaved={(o: any) => { setData(o); const y = o.targets.find((z: any) => z.id === cur.id); if (y) pick(y); }} /> : null}
      {cur && !(cur.type === 'ftp' || cur.type === 'sftp') ? <div className="c4-note" data-testid="f67-up-unsupported">{t('ws.xfer.up_unsupported')}</div> : null}
    </>);
}
