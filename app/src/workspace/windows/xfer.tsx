// I-05 / E-06 shared bits of the two windows that upload through the server (Targets tab of F67, Distribution tab of F74): which server answers, the text of a failed transfer,
// and the session-only secret field. The secret lives in the caller's React state only: never stored, never in the project, forgotten when the window closes. Client: io/transportClient.js.
import React, { useState, useEffect } from 'react';
import * as X from '../../io/transportClient.ts';

export type XferStatusState = 'loading' | 'no-server' | 'signed-out' | 'no-org' | 'denied' | 'ok';

export interface XferOrg {
  id: string;
  [key: string]: unknown;
}

export interface XferState {
  state: XferStatusState | string;
  org: XferOrg | null;
  ftp: boolean;
  sftp: boolean;
}

export interface UseXferResult extends XferState {
  reload: () => void;
}

export interface XferTarget {
  type?: string;
  auth?: string;
}

export interface XferSecret {
  password?: string;
  privateKey?: string;
  keyName?: string;
  keyBig?: boolean;
}

export interface SecretFieldProps {
  target: XferTarget;
  value: XferSecret;
  onChange: (value: XferSecret) => void;
  disabled?: boolean;
  t: (key: string, params?: Record<string, unknown>) => string;
  className?: string;
  tid: string;
}

/** -> { state: 'loading' | 'no-server' | 'signed-out' | 'no-org' | 'denied' | 'ok', org, ftp, sftp, reload } */
export function useXfer(): UseXferResult {
  const [s, setS] = useState<XferState>({ state: 'loading', org: null, ftp: false, sftp: false });
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    (async () => {
      const h = await X.hostedOrg();
      const out = h.state === 'none' ? { state: 'no-server' } : h.state === 'signed-in' ? await X.transportStatus(h.org.id) : { state: h.state };
      if (live) setS({ ftp: false, sftp: false, ...out, org: h.org });
    })();
    return () => { live = false; };
  }, [n]);
  return { ...s, reload: () => setN((k) => k + 1) };
}

const WHY: Record<string, string> = {
  'no-server': 'xf_s_noserver',
  'signed-out': 'xf_s_signin',
  'no-org': 'xf_s_noorg',
  denied: 'xf_s_denied',
};

/** the reason an upload cannot start for this target type, as a string key of ws.xfer, or '' when it can */
export const whyOff = (x: Pick<XferState, 'state' | 'ftp' | 'sftp'>, type: string): string =>
  x.state === 'loading'
    ? 'xf_s_loading'
    : WHY[x.state] || (type === 'ftp' && !x.ftp ? 'xf_s_noftp' : type === 'sftp' && !x.sftp ? 'xf_s_nosftp' : '');

/** a failed transfer in the person's language; the server's own sentence follows where it names the remote reason */
export function xferError(t: (key: string, params?: Record<string, unknown>) => string, e: unknown): string {
  if (!(e instanceof X.TransportError)) {
    const msg = e && typeof e === 'object' && 'message' in e ? (e as { message?: unknown }).message : e;
    return String(msg || e);
  }
  const te = e as X.TransportError & { seen?: string; pinned?: string };
  const head = t('ws.xfer.err_' + te.code, { seen: te.seen || '', pinned: te.pinned || '' });
  return ['remote', 'bad', 'timeout'].includes(te.code) && te.message ? head + ' ' + te.message : head;
}

/**
 * The secret of one upload: a password, or for an SFTP target with key sign-in a private key file (PEM) read in the browser.
 * value: { password } | { privateKey, keyName } | { keyBig, keyName } (over 12 KB: the server takes 16384 base64 characters, so it is refused here, visibly); onChange(value). className: the label class of the window using it.
 */
export function SecretField({ target, value, onChange, disabled, t, className, tid }: SecretFieldProps) {
  const key = target.type === 'sftp' && target.auth === 'key';
  if (key) {
    return (
      <label className={className}>{t('ws.xfer.up_key')}
        <input
          type="file"
          disabled={disabled}
          aria-label={t('ws.xfer.up_key')}
          accept=".pem,.key,.ppk,text/plain,*/*"
          data-testid={tid + '-key'}
          onChange={async (e) => {
            const f = e.target.files && e.target.files[0];
            e.target.value = '';
            if (f) onChange(f.size <= 12000 ? { privateKey: await f.text(), keyName: f.name } : { keyBig: true, keyName: f.name });
          }}
        />
        {value.privateKey ? <span className="c4-note" data-testid={tid + '-keyname'}>{t('ws.xfer.up_keyloaded', { name: value.keyName })}</span> : null}
        {value.keyBig ? <span className="c4-note" role="alert" data-testid={tid + '-keybig'}>{t('ws.xfer.up_keybig', { name: value.keyName })}</span> : null}
      </label>
    );
  }
  return (
    <label className={className}>{t('ws.xfer.up_pw')}
      <input
        type="password"
        autoComplete="new-password"
        aria-label={t('ws.xfer.up_pw')}
        disabled={disabled}
        value={value.password || ''}
        onChange={(e) => onChange({ password: e.target.value })}
        data-testid={tid + '-pw'}
      />
    </label>
  );
}

export const hasSecret = (target: XferTarget, v: XferSecret): boolean =>
  !!(target.type === 'sftp' && target.auth === 'key' ? v.privateKey : v.password);
export const asciiName = (s: unknown): string => String(s).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'file';
