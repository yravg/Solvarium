// "Upload local projects" on the Projects tab (T-10-05). Shown only when signed in to the SchedMate API with an
// organisation you can write to; the single file, the dev server and signed-out use never see it.
import React, { useEffect, useState } from 'react';
import { tr } from '../i18n/index.js';
import { uploadLocalProjects, recordsApi } from './uploadLocal.js';

export default function UploadLocal() {
  const [org, setOrg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sum, setSum] = useState(null);
  useEffect(() => {
    let live = true;
    fetch('/api/auth/me', { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : null))
      .then(me => { const o = me && me.user && (me.orgs || []).find(x => x.role !== 'viewer'); if (live && o) setOrg(o); })
      .catch(() => {}); // no API here
    return () => { live = false; };
  }, []);
  if (!org) return null;

  const run = async () => {
    setBusy(true);
    try { setSum(await uploadLocalProjects(localStorage, recordsApi(org.id))); } finally { setBusy(false); }
  };
  const reason = (s) => s.reason === 'refused' ? tr('upload.skip_refused', { detail: s.detail }) : tr('upload.skip_' + s.reason);
  return (
    <span style={{ position: 'relative' }}>
      <button className="dc-btn ghost" onClick={run} disabled={busy} data-testid="upload-local" title={tr('upload.title', { org: org.name })}>{busy ? tr('upload.running') : tr('upload.button')}</button>
      {sum ? (
        <div className="export-menu" role="dialog" aria-label={tr('upload.summary')} data-testid="upload-summary" style={{ width: 360, padding: '8px 10px', whiteSpace: 'normal' }}>
          <div className="menu-hd">{tr('upload.summary')} · {org.name}</div>
          <div style={{ fontSize: 12, fontWeight: 600, margin: '4px 0' }}>{tr('upload.copied', { n: sum.copied.length })}</div>
          {sum.copied.map(c => <div key={c.code} data-testid={'upload-copied-' + c.code} style={{ fontSize: 11.5 }}>{c.code} · {c.name}: {tr('upload.counts', { versions: c.versions, scenarios: c.scenarios, sessions: c.sessions, lessons: c.lessons })}</div>)}
          {sum.skipped.length ? <div style={{ fontSize: 12, fontWeight: 600, margin: '8px 0 4px' }}>{tr('upload.skipped', { n: sum.skipped.length })}</div> : null}
          {sum.skipped.map(s => <div key={s.code} data-testid={'upload-skipped-' + s.code} style={{ fontSize: 11.5 }}>{s.code} · {s.name}: {reason(s)}</div>)}
          <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 6 }}>{tr('upload.updates', { n: sum.updates })} {tr('upload.local_kept')}</div>
          <button className="dc-btn ghost" style={{ marginTop: 6 }} onClick={() => setSum(null)}>{tr('upload.close')}</button>
        </div>
      ) : null}
    </span>
  );
}
