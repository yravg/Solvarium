// F97 Licence and activation (E-02): what licence this device holds, the machine ID, and the offline key check. A key is checked by the server when
// there is one (POST /api/licence/check), else on this device (logic/licenceKey.js verifyLicence); only a verdict that is ok can be activated.
// The licence is a switch on this device, not access control (licenceStore.js header says why).
import React, { useState, useMemo, useRef, Fragment } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { useAppRev, Chip, Btn, Sec, copyText, readFile } from './c10kit.tsx';
import { readEdition, writeEdition, lockedFlags, EXPIRY, GRACE_DAYS } from '../logic/editions.js';
import { machineId, checkLicence, readLicence, licenceState, activate, removeLicence, requestFile, FALLBACK_EDITION } from '../logic/licenceStore.js';
import { G as RawG } from '../shell/glyphs.jsx';
import { downloadFile } from '../../util/download.js';
const G = RawG as unknown as (p: { n: string; s?: number; style?: unknown; cls?: string }) => ReactElement | null;

interface LicenceRec {
  edition: string;
  holder?: string;
  issued?: string;
  expires?: string;
  machine?: string;
  via?: string;
}

interface LicenceCheckResult {
  busy?: boolean;
  ok?: boolean;
  code?: string;
  text?: string;
  via?: string;
  edition?: string;
  holder?: string;
  issued?: string;
  expires?: string;
  machine?: string;
  token?: string;
}

export interface F97Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  app: {
    setState: (fn: (s: { edRev?: number }) => { edRev: number }) => void;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface F97WindowProps {
  api: F97Api;
  close?: () => void;
}

const ls = (): Storage | null => (typeof localStorage !== 'undefined' ? localStorage : null);
const edName = (t: (k: string, v?: Record<string, unknown>) => string, e?: string): string => t('ws.ed.tag_' + (e || ''));

export default function F97Window({ api, close }: F97WindowProps) {
  const t = api.t;
  useAppRev(api);
  const machine: string = useMemo(() => machineId(ls()), []);
  const [rec, setRec] = useState<LicenceRec | null>(() => readLicence(ls()) as LicenceRec | null);
  const [text, setText] = useState<string>('');
  const [res, setRes] = useState<LicenceCheckResult | null>(null); // null | { busy } | verdict (+ token)
  const [msg, setMsg] = useState<string>('');
  const [sure, setSure] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const edRec = readEdition(ls()), ed: string = edRec.edition, st = licenceState(rec);
  const bump = () => api.app.setState(s => ({ edRev: (s.edRev || 0) + 1 })); // the banner, guards, locks and status bar read the storage

  const check = async (token = text) => {
    if (!token.trim()) { setRes({ ok: false, code: 'empty', text: t('ws.lic.paste_first') }); return; }
    setRes({ busy: true });
    const v = await checkLicence(token, { machine } as never);
    setRes({ ...v, token });
  };
  const paste = async () => {
    try { const s = await navigator.clipboard.readText(); setText(s); setRes(null); setMsg(''); } catch { setMsg(t('ws.lic.paste_blocked')); }
  };
  const open = async (e: ChangeEvent<HTMLInputElement>) => {
    const s = await readFile(e.target.files && e.target.files[0]); e.target.value = '';
    if (s != null) { setText(s.trim()); setRes(null); setMsg(''); }
  };
  const doActivate = () => {
    if (!res) return;
    const r = activate(ls(), res, res.token) as LicenceRec | null;
    if (!r) return;
    setRec(r); setRes(null); setText(''); setMsg(t('ws.lic.activated', { ed: edName(t, r.edition) })); bump();
  };
  const setExpiry = (onExpiry: string) => { writeEdition(ls(), { onExpiry }); bump(); }; // E-02: what an expired key does; the guards, locks and banner read it at once
  const doRemove = () => {
    removeLicence(ls()); setRec(null); setSure(false); setMsg(t('ws.lic.removed', { ed: edName(t, FALLBACK_EDITION) })); bump();
  };

  const via = (res && res.via) || (rec && rec.via) || '';
  const okv = res && res.ok ? res : null, bad = res && res.ok === false ? res : null;
  const left = (lockedFlags(okv ? okv.edition : ed) as string[]).map(f => t('ws.ed.row_' + f));
  return (
    <div className="c4" data-testid="f97-win">
      <div className="c4-head"><span className="c4-title">{t('ws.lic.title')}</span></div>
      <div className="c4-body">
      <Sec title={t('ws.lic.this')} testid="f97-this">
        {rec ? (
          <Fragment>
            <div className="c4-row" style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <Chip kind="ink" testid="f97-edition">{edName(t, rec.edition)}</Chip>
              <Chip kind={st.state === 'active' ? 'good' : 'bad'} testid="f97-state">{st.state === 'active' ? <G n="check" s={11} /> : null}{t(st.state === 'active' ? 'ws.lic.active' : 'ws.lic.expired')}</Chip>
              <span className="c4-note">{st.daysLeft == null ? t('ws.lic.perpetual') : st.state === 'active' ? t('ws.lic.days', { n: st.daysLeft }) : ''}</span>
            </div>
            <dl className="ws-lk-kv"><dt>{t('ws.lic.holder')}</dt><dd>{rec.holder}</dd><dt>{t('ws.lic.issued')}</dt><dd>{rec.issued || '-'}</dd><dt>{t('ws.lic.expires')}</dt><dd>{rec.expires || t('ws.lic.perpetual')}</dd>
              <dt>{t('ws.lic.machine')}</dt><dd>{rec.machine ? t('ws.lic.bound', { m: rec.machine }) : t('ws.lic.any_machine')}</dd></dl>
            {st.state === 'expired' ? <p className="c4-note" role="note">{t(edRec.onExpiry === 'keep' ? 'ws.lic.expired_note' : 'ws.lic.expired_note_' + edRec.onExpiry, { n: GRACE_DAYS })}</p> : null}
          </Fragment>
        ) : (
          <div className="c4-row" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Chip kind="ink" testid="f97-edition">{edName(t, ed)}</Chip>
            <span className="c4-note" data-testid="f97-none">{t(ed === 'open' ? 'ws.lic.none_open' : 'ws.lic.none_ed')}</span>
          </div>
        )}
      </Sec>

      <Sec title={t('ws.lic.activate_h')}>
        <label className="c4-field f97-step" htmlFor="f97-mid"><i aria-hidden="true">A</i>{t('ws.lic.mid_l')}
          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input id="f97-mid" className="c4-mono" readOnly value={machine} style={{ maxWidth: 240 }} data-testid="f97-machine" />
            <Btn onClick={async () => { setCopied(await copyText(machine)); }} data-testid="f97-copy">{copied ? t('ws.lic.copied') : t('ws.lic.copy')}</Btn>
            <Btn onClick={() => downloadFile('solvarium-licence-request.json', requestFile(machine), 'application/json', { stamp: false })} data-testid="f97-request"><G n="dl" s={12} /> {t('ws.lic.req')}</Btn>
          </span>
          <span className="c4-note">{t('ws.lic.mid_help')}</span>
        </label>
        <p className="f97-step" style={{ margin: '10px 0' }}><i aria-hidden="true">B</i>{t('ws.lic.step2')}</p>
        <label className="c4-field f97-step" htmlFor="f97-key"><i aria-hidden="true">C</i>{t('ws.lic.key_l')}
          <textarea id="f97-key" rows={4} spellCheck={false} autoComplete="off" className="c4-mono" value={text} onChange={e => { setText(e.target.value); setRes(null); setMsg(''); }} data-testid="f97-key" />
        </label>
        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
          <Btn onClick={paste} data-testid="f97-paste">{t('ws.lic.paste')}</Btn>
          <Btn onClick={() => fileRef.current && fileRef.current.click()} data-testid="f97-file"><G n="folder" s={12} /> {t('ws.lic.open_file')}</Btn>
          <input ref={fileRef} type="file" hidden onChange={open} data-testid="f97-file-in" />
          <span className="c4-grow" style={{ flex: 1 }} />
          <Btn kind="primary" onClick={() => check()} data-testid="f97-check">{t('ws.lic.check')}</Btn>
        </div>
      </Sec>

      <div aria-live="polite" data-testid="f97-result">
        {res && res.busy ? <Sec title={t('ws.lic.checking')}><p className="c4-note">{t('ws.lic.via_device')}</p></Sec> : null}
        {okv ? (
          <Sec kind="good" title={t('ws.lic.ok_h')} testid="f97-ok">
            <dl className="ws-lk-kv"><dt>{t('ws.lic.edition')}</dt><dd>{edName(t, okv.edition)}</dd><dt>{t('ws.lic.holder')}</dt><dd>{okv.holder}</dd>
              <dt>{t('ws.lic.valid')}</dt><dd>{(okv.issued || '-') + ' / ' + (okv.expires || t('ws.lic.perpetual'))}</dd>
              <dt>{t('ws.lic.machine')}</dt><dd>{okv.machine ? t('ws.lic.this_machine', { m: okv.machine }) : t('ws.lic.any_machine')}</dd></dl>
            <p style={{ margin: '8px 0 0' }}>{t('ws.lic.will', { ed: edName(t, okv.edition) })} {left.length ? t('ws.lic.stay_locked', { list: left.join(', ') }) : t('ws.lic.all_open')}</p>
          </Sec>
        ) : null}
        {bad ? (
          <Sec kind={bad.code === 'not-yet' ? 'warn' : 'bad'} title={t(bad.code === 'not-yet' ? 'ws.lic.not_yet_h' : 'ws.lic.refused_h')} testid="f97-bad">
            <p style={{ margin: 0 }} role="alert" data-code={bad.code}>{bad.text}{bad.code === 'bad-key' ? ' ' + t('ws.lic.hint_bad_key') : ''}</p>
            {bad.code === 'expired' ? <p className="c4-note">{t('ws.lic.hint_expired')}</p> : null}
            {bad.code === 'machine' ? <p className="c4-note">{t('ws.lic.hint_machine', { m: machine })}</p> : null}
            {bad.code === 'bad-signature' ? <p className="c4-note">{t('ws.lic.hint_bad_signature')}</p> : null}
          </Sec>
        ) : null}
        {msg ? <p className="c4-note" role="status" data-testid="f97-msg">{msg}</p> : null}
      </div>

      <Sec title={t('ws.lic.exp_h')} testid="f97-expiry">
        <label className="c4-field" htmlFor="f97-onexpiry">{t('ws.lic.exp_l')}
          <select id="f97-onexpiry" value={edRec.onExpiry} onChange={e => setExpiry(e.target.value)} aria-describedby="f97-onexpiry-help" data-testid="f97-onexpiry">
            {(EXPIRY as string[]).map(x => <option key={x} value={x}>{t('ws.lic.exp_' + x, { n: GRACE_DAYS })}</option>)}
          </select>
          <span className="c4-note" id="f97-onexpiry-help" data-testid="f97-onexpiry-help">{t('ws.lic.exp_help_' + edRec.onExpiry, { n: GRACE_DAYS })} {t('ws.lic.exp_rec', { n: GRACE_DAYS })}</span>
        </label>
      </Sec>

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', borderTop: '1px solid var(--line)', paddingTop: 10, flexWrap: 'wrap' }}>
        {sure ? (
          <span role="alertdialog" aria-label={t('ws.lic.remove')} data-testid="f97-sure" style={{ display: 'flex', gap: 8, alignItems: 'center', marginRight: 'auto' }}>
            {t('ws.lic.remove_q', { ed: edName(t, FALLBACK_EDITION) })}
            <Btn kind="danger" onClick={doRemove} data-testid="f97-remove-yes">{t('ws.lic.remove_yes')}</Btn>
            <Btn onClick={() => setSure(false)}>{t('ws.lic.cancel')}</Btn>
          </span>
        ) : <Btn kind="danger" disabled={!rec} onClick={() => setSure(true)} data-testid="f97-remove" style={{ marginRight: 'auto' }}><G n="trash" s={12} /> {t('ws.lic.remove')}</Btn>}
        <Btn onClick={() => close && close()} data-testid="f97-close">{t('ws.lic.close')}</Btn>
        <Btn kind="primary" disabled={!okv} onClick={doActivate} data-testid="f97-activate"><G n={okv ? 'key' : 'lock'} s={12} /> {t('ws.lic.activate', { ed: okv ? edName(t, okv.edition) : '' }).trim()}</Btn>
        {!okv ? <span className="c4-note" data-testid="f97-why">{t(text.trim() ? 'ws.lic.check_first' : 'ws.lic.paste_first')}</span> : null}
      </div>
      <p className="c4-note" style={{ margin: '8px 0 0' }}>{t('ws.lic.local_note')}</p>
      </div>
      <div className="f97-foot" data-testid="f97-foot">
        <span>{t('ws.ed.sb', { ed: edName(t, ed) })}</span>
        <span data-testid="f97-via">{via ? t(via === 'server' ? 'ws.lic.sb_srv' : 'ws.lic.sb_dev') : ''}</span>
      </div>
    </div>
  );
}
