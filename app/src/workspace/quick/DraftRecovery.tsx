import React, { useState } from 'react';
import { tr } from '../../i18n/index.js';
import './draft-recovery.css';

type RecoveryHost = {
  _recovery?: { at: number; edits: number };
  histRecover: () => { ok: boolean; error?: string };
  histClearAuto: () => Promise<void>;
};

export default function DraftRecovery({ app }: { app: RecoveryHost }) {
  const [error, setError] = useState('');
  const [discarding, setDiscarding] = useState(false);
  if (!app._recovery) return null;
  const { at, edits } = app._recovery;
  return <aside className="draft-recovery" data-testid="draft-recovery">
    <span role="status">{tr('ws.ver.auto_edits', { n: edits })} · {new Date(at).toLocaleString()}</span>
    <button className="btn primary" type="button" disabled={discarding} data-testid="draft-recovery-restore" onClick={() => {
      const result = app.histRecover();
      setError(result.ok ? '' : result.error || tr('ws.ver.recover'));
    }}>{tr('ws.ver.recover')}</button>
    <button className="btn" type="button" disabled={discarding} data-testid="draft-recovery-discard" onClick={async () => {
      setError('');
      setDiscarding(true);
      try { await app.histClearAuto(); } finally { setDiscarding(false); }
    }}>{tr('ws.ver.discard')}</button>
    {error && <span role="alert">{error}</span>}
  </aside>;
}
