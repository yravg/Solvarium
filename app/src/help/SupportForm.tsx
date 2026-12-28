import { useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { tr } from '../i18n/index.js';
import { SEVERITIES, severityOf, diagnostics, sendSupport, SUPPORT_EMAIL } from './support.ts';
import type { SendSupportOptions, SendSupportResult, SupportSeverityKey, SupportSubmissionInput } from './support.ts';

interface SupportFormState {
  severity: SupportSeverityKey;
  email: string;
  message: string;
  includeDiagnostics: boolean;
}

export interface SupportFormProps {
  version: string;
  locale: string;
  tab: string;
  online?: boolean;
  send?: (input: SupportSubmissionInput, opts?: SendSupportOptions) => Promise<SendSupportResult>;
}

// Support request (T-16-03): severity with its response target, opt-in diagnostics shown in full
// before sending, a reference number after sending, and an email fallback when offline.
export default function SupportForm({ version, locale, tab, online, send = sendSupport }: SupportFormProps): ReactElement {
  const [f, setF] = useState<SupportFormState>({ severity: 'minor', email: '', message: '', includeDiagnostics: false });
  const [done, setDone] = useState<Extract<SendSupportResult, { ok: true }> | null>(null);
  const [err, setErr] = useState('');
  const isOnline = online != null ? online : typeof navigator === 'undefined' || navigator.onLine !== false;
  const diag = diagnostics({ version, locale, tab, userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '' });
  const sev = severityOf(f.severity);
  const set =
    <K extends keyof SupportFormState>(k: K) =>
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
      const target = e.target as HTMLInputElement;
      const value = target.type === 'checkbox' ? target.checked : target.value;
      setF({ ...f, [k]: value });
    };
  const submit = async (): Promise<void> => {
    const r = await send({ ...f, diag }, { online: isOnline });
    if (!r.ok) {
      setErr(tr('help.support_empty'));
      return;
    }
    setErr('');
    setDone(r);
  };
  if (done) {
    return (
      <div data-testid="support-done" className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 560 }}>
        <b style={{ fontSize: 15 }}>{tr('help.support_sent')}</b>
        <span>{tr('help.support_reference')} <b className="mono" data-testid="support-ref">{done.ref}</b></span>
        <span className="cap">{tr('help.support_target', { hours: severityOf(done.ticket.severity).hours })}</span>
        {done.via === 'email' ? (
          <>
            <span className="cap">{tr('help.support_offline_email', { email: SUPPORT_EMAIL })}</span>
            <a className="btn sm" href={done.mailto} data-testid="support-mailto" style={{ alignSelf: 'flex-start', textDecoration: 'none' }}>{tr('help.support_open_email')}</a>
          </>
        ) : null}
        <button className="btn ghost sm" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => { setDone(null); setF({ ...f, message: '' }); }}>{tr('help.support_new')}</button>
      </div>
    );
  }
  return (
    <div data-testid="support-form" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 300px', gap: 14 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="card" style={{ background: 'var(--card-2)', borderColor: 'var(--warn-line)', fontSize: 11.5 }} data-testid="support-draft">{tr('help.support_draft_note')}</div>
        <div className="lbl">{tr('help.support_severity')}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
          {SEVERITIES.map((s) => (
            <label key={s.key} className="card" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer', borderColor: s.key === f.severity ? 'var(--accent)' : undefined }}>
              <input type="radio" name="sev" value={s.key} checked={s.key === f.severity} onChange={set('severity')} />
              <span><b>{tr('help.sev_' + s.key)}</b><span className="cap" style={{ display: 'block' }}>{tr('help.sev_' + s.key + '_hint')}</span></span>
            </label>
          ))}
        </div>
        <div data-testid="support-target" style={{ fontSize: 12.5 }}>{tr('help.support_target', { hours: sev.hours })}</div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span className="lbl">{tr('help.support_email')}</span>
          <input type="email" value={f.email} onChange={set('email')} style={{ font: 'inherit', padding: '6px 9px', border: '1px solid var(--line)', borderRadius: 8 }} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span className="lbl">{tr('help.support_message')}</span>
          <textarea value={f.message} onChange={set('message')} rows={6} data-testid="support-message" style={{ font: 'inherit', padding: '6px 9px', border: '1px solid var(--line)', borderRadius: 8, resize: 'vertical' }} />
        </label>
        {err ? <span style={{ color: 'var(--bad-ink, #B4451F)', fontSize: 12 }}>{err}</span> : null}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button className="btn primary" type="button" onClick={submit} data-testid="support-send">{isOnline ? tr('help.support_send') : tr('help.support_send_email')}</button>
          {!isOnline ? <span className="cap">{tr('help.support_offline')}</span> : null}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5 }}>
          <input type="checkbox" checked={f.includeDiagnostics} onChange={set('includeDiagnostics')} data-testid="support-diag" />
          {tr('help.support_include_diag')}
        </label>
        <span className="cap">{f.includeDiagnostics ? tr('help.support_diag_sent') : tr('help.support_diag_not_sent')}</span>
        <pre className="mono" data-testid="support-diag-preview" style={{ margin: 0, padding: '8px 10px', fontSize: 10.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word', background: 'var(--card-2)', border: '1px solid var(--line)', borderRadius: 8, opacity: f.includeDiagnostics ? 1 : 0.5 }}>
          {Object.entries(diag).map(([k, v]) => k + ': ' + v).join('\n')}
        </pre>
      </div>
    </div>
  );
}
