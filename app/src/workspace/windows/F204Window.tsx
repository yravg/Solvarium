import React, { useEffect, useMemo, useState } from 'react'; // F204 Feedback inbox: the shared inbox of yravg-extensions (EXT-009, owner option A 13-Dec-2026) through Solvarium's adapter (logic/sharedAccessAdapter.js). Filter chips (Open, In progress, Fixed, Won't fix, All), Open a note, Copy note, Copy agent prompt, Mark <state> with a note and a fix commit. Signed in: GET /api/feedback of the active organisation (its owner reads it; the server refuses anyone else and the panel shows no Mark buttons to non-owners), PATCH /api/feedback/:id; no server: the notes saved on this device. Exports stay in the bar above. Server: engine-rs/crates/solvarium-server/src/feedback.rs (twin server/feedback.mjs).
import { makeFeedbackInbox } from '@yravg/extensions/ui/feedback-inbox';
import '@yravg/extensions/ui/access-feedback.css';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/feedback.json' with { type: 'json' };
import { readAccount, pickOrg, savedOrg } from '../../projects/account.ts';
import { toCsv } from '../logic/feedbackCapture.js';
import { solvariumAdapter } from '../logic/sharedAccessAdapter.js';
import { readLocal, writeLocal } from '../shell/FeedbackButton.jsx';
import { downloadText } from './c08kit.tsx';
import './shared-access.css';
addStrings(strings);

const FeedbackInbox = makeFeedbackInbox(React);
const errText = (e: unknown): string => String((e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message) || e);

type FeedbackAcct = { local: true } | { local?: false; me: unknown; org: { id?: string | number } | null };

interface FeedbackAdapter {
  canTriage: (session: unknown) => boolean;
  session: unknown;
}

export interface F204WindowProps {
  api: { t: (key: string, vars?: Record<string, unknown>) => string; [key: string]: unknown };
}

export default function F204Window({ api: wapi }: F204WindowProps) {
  const t = wapi.t;
  const [acct, setAcct] = useState<FeedbackAcct | undefined>(undefined); // undefined reading | { local: true } | { me, org }
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    readAccount().then((a: { state?: string; me?: unknown }) => setAcct(a.state === 'signed-in' ? { me: a.me, org: pickOrg(a.me, savedOrg(globalThis.localStorage)) } : { local: true }), () => setAcct({ local: true }));
  }, []);
  const adapter = useMemo<FeedbackAdapter | null>(() => {
    if (!acct) return null;
    const make = solvariumAdapter as unknown as (opts: Record<string, unknown>) => FeedbackAdapter;
    return acct.local ? make({ local: { read: readLocal, write: writeLocal } }) : make({ me: acct.me, org: acct.org });
  }, [acct]);
  const doExport = (format: 'csv' | 'json') => {
    if (!acct) return;
    setNote(null);
    const name = 'solvarium-feedback.' + format;
    const type = format === 'csv' ? 'text/csv' : 'application/json';
    if (acct.local) { const rows = readLocal(); downloadText(wapi, name, format === 'csv' ? toCsv(rows) : JSON.stringify({ rows }), type); return; }
    const q = new URLSearchParams({ format, ...(acct.org ? { org: String(acct.org.id) } : {}) });
    fetch('/api/feedback/export?' + q, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.text() : r.json().then((j: { error?: string }) => { throw new Error(j.error || 'HTTP ' + r.status); })))
      .then((text) => downloadText(wapi, name, text, type), (e) => setNote(t('ws.fb.load_failed', { error: errText(e) })));
  };
  if (!adapter || !acct) return <div className="solv-yx" data-testid="f204" data-help="F204"><div role="status" data-testid="f204-loading">{t('ws.fb.loading')}</div></div>;
  const owner = adapter.canTriage(adapter.session);
  return (
    <div className="solv-yx yx-fb" data-testid="f204" data-help="F204">
      <div className="yx-bar">
        <span className="yx-sub">{acct.local ? t('ws.fb.inbox_local') : t('ws.fb.inbox_lead')}</span>
        <span className="yx-sp" />
        {owner ? <>
          <button type="button" className="yx-btn" onClick={() => doExport('csv')} data-testid="f204-export-csv">{t('ws.fb.export_csv')}</button>
          <button type="button" className="yx-btn" onClick={() => doExport('json')} data-testid="f204-export-json">{t('ws.fb.export_json')}</button>
        </> : null}
      </div>
      {note ? <div className="yx-err" role="alert" data-testid="f204-note">{note}</div> : null}
      <FeedbackInbox adapter={adapter} />
    </div>
  );
}
