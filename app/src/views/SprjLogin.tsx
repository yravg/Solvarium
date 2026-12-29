import { useState } from 'react';
import { tr } from '../i18n/index.js';
import { checkSprjLogin } from '../io/sprj.js';
import { keyActivate } from '../util/keyActivate.js';

export interface SprjUser {
  login: string;
  name: string;
  [key: string]: any;
}

export interface SprjAccess {
  code?: string;
  version?: string | number;
  name?: string;
  users: SprjUser[];
  [key: string]: any;
}

export interface SprjLoginProps {
  p: { access: SprjAccess };
  onLogin: (user: SprjUser) => void;
  onCancel: () => void;
}

const t = (k: string, p?: Record<string, unknown>) => tr('ws.e4.' + k, p);
const mono = 'var(--font-mono)';
const same = (u: SprjUser, sel: string) => [u.login, u.name].some((x) => x.toLowerCase() === sel);

export default function SprjLogin({ p, onLogin, onCancel }: SprjLoginProps) {
  const a = p.access;
  const [by, setBy] = useState<'login' | 'name'>('login');
  const [value, setValue] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [unchecked, setUnchecked] = useState<SprjUser | null>(null);
  const [help, setHelp] = useState(false);
  const sel = value.trim().toLowerCase();
  const pick = (u: SprjUser) => { setValue(by === 'name' ? u.name : u.login); setMsg(''); setUnchecked(null); };
  const submit = () => {
    if (unchecked) return onLogin(unchecked);
    const r = checkSprjLogin(a, { by, value, password });
    if (r.error) return setMsg(t('lg_err_' + r.error));
    if (!r.checked) return setUnchecked(r.user);
    onLogin(r.user);
  };
  return (
    <div role="dialog" aria-modal="true" aria-label={t('lg_title')} data-testid="sprj-login"
      style={{ position: 'fixed', inset: 0, zIndex: 410, background: 'rgba(20,51,44,.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }}>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}
        style={{ width: 440, maxWidth: 'calc(100vw - 32px)', maxHeight: '85vh', display: 'flex', flexDirection: 'column', background: 'var(--panel)', border: '1px solid var(--line-2)', borderRadius: 10 }}>
        <div style={{ padding: '12px 16px 8px', borderBottom: '1px solid var(--line)' }}>
          <div style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.12em', color: 'var(--muted)' }}>{t('lg_title')}</div>
          <div style={{ fontSize: 12.5, fontWeight: 700, marginTop: 4 }} data-testid="sprj-login-title">{t('lg_restricted', { code: a.code, ver: a.version, name: a.name })}</div>
        </div>
        <div style={{ padding: '8px 16px', overflow: 'auto' }}>
          <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
            <thead><tr><th style={{ textAlign: 'left' }}>{t('lg_name')}</th><th style={{ textAlign: 'left' }}>{t('lg_login')}</th></tr></thead>
            <tbody>
              {a.users.map((u) => (
                <tr key={u.login} onClick={() => pick(u)} data-testid={'sprj-user-' + u.login} style={{ cursor: 'pointer', background: same(u, sel) ? '#E7DFC9' : undefined }} tabIndex={0} onKeyDown={keyActivate(() => pick(u))}>
                  <td>{u.name}</td><td style={{ fontFamily: mono }}>{u.login}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <fieldset style={{ display: 'flex', gap: 12, alignItems: 'center', border: 0, padding: '8px 0 4px', margin: 0, fontSize: 12 }}>
            <legend style={{ fontSize: 11, color: 'var(--muted)' }}>{t('lg_by')}</legend>
            {(['login', 'name'] as const).map((k) => (
              <label key={k} style={{ display: 'flex', flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                <input type="radio" name="sprj-by" checked={by === k} data-testid={'sprj-by-' + k} style={{ width: 'auto' }}
                  onChange={() => { setBy(k); const u = a.users.find((x) => same(x, sel)); if (u) setValue(k === 'name' ? u.name : u.login); }} />
                {t('lg_' + k)}
              </label>
            ))}
          </fieldset>
          <input type="text" aria-label={t(by === 'name' ? 'lg_name' : 'lg_login')} value={value} onChange={(e) => { setValue(e.target.value); setMsg(''); setUnchecked(null); }}
            data-testid="sprj-login-user" autoFocus style={{ width: '100%', boxSizing: 'border-box' }} />
          <label style={{ display: 'block', fontSize: 11, color: 'var(--muted)', marginTop: 8 }}>{t('lg_password')}
            <input type="password" value={password} onChange={(e) => { setPassword(e.target.value); setMsg(''); }} data-testid="sprj-login-password" autoComplete="off"
              style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 2 }} />
          </label>
          {msg ? <div role="alert" style={{ color: 'var(--bad-ink)', fontSize: 12, marginTop: 6 }} data-testid="sprj-login-msg">{msg}</div> : null}
          {unchecked ? <div role="status" style={{ color: 'var(--warn-ink)', fontSize: 12, marginTop: 6 }} data-testid="sprj-login-unchecked">{t('lg_unchecked')}</div> : null}
          {help ? <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>{t('lg_note')}</div> : null}
        </div>
        <div style={{ display: 'flex', gap: 8, padding: '10px 16px', borderTop: '1px solid var(--line)' }}>
          <button type="button" className="btn sm ghost" onClick={() => setHelp((h) => !h)} aria-pressed={help}>{t('lg_help')}</button>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn sm ghost" data-testid="sprj-login-cancel" onClick={onCancel}>{t('lg_cancel')}</button>
          <button type="submit" className="btn sm" data-testid="sprj-login-ok" disabled={!value.trim()}>{t('lg_ok')}</button>
        </div>
      </form>
    </div>
  );
}
