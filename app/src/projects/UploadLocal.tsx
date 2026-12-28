// "Upload local projects" on the Projects tab (T-10-05). Shown only when signed in to the SchedMate API with an
// organisation you can write to; the single file, the dev server and signed-out use never see it.
import React, { useEffect, useRef, useState, type ReactElement } from 'react';
import { tr } from '../i18n/index.js';
import { uploadLocalProjects, recordsApi, type UploadSkippedItem, type UploadSummary } from './uploadLocal.ts';
import { readAccount, pickOrg, savedOrg } from './account.js';
import { canEdit } from './role.js';

interface ActiveOrg {
  id: string;
  name: string;
  role: string;
}

export default function UploadLocal(): ReactElement | null {
  const [org, setOrg] = useState<ActiveOrg | null>(null);
  const [busy, setBusy] = useState(false);
  const [sum, setSum] = useState<UploadSummary | null>(null);
  const [error, setError] = useState('');
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    let live = true;
    readAccount()
      .then(({ me }: any) => {
        const o = me && me.user ? pickOrg(me, savedOrg(localStorage)) : null;
        if (live && o && canEdit(o.role)) setOrg(o);
      })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!sum) return undefined;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setSum(null);
        setError('');
        btnRef.current?.focus();
      }
    };
    const onDown = (e: PointerEvent): void => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setSum(null);
        setError('');
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [sum]);
  if (!org) return null;

  const close = (): void => { setSum(null); setError(''); btnRef.current?.focus(); };
  const run = async (): Promise<void> => {
    setBusy(true);
    setError('');
    try { setSum(await uploadLocalProjects(localStorage, recordsApi(org.id))); }
    catch (e) { setError((e instanceof Error && e.message) || String(e)); setSum({ copied: [], skipped: [], updates: 0 }); }
    finally { setBusy(false); }
  };
  const reason = (s: UploadSkippedItem): string => s.reason === 'refused' ? tr('upload.skip_refused', { detail: s.detail }) : tr('upload.skip_' + s.reason);
  return (
    <span className="pj-upload" ref={wrapRef}>
      <button ref={btnRef} type="button" className="dc-btn ghost" onClick={run} disabled={busy} aria-expanded={!!sum} aria-haspopup="dialog" data-testid="upload-local" title={tr('upload.title', { org: org.name })}>{busy ? tr('upload.running') : tr('upload.button')}</button>
      {sum ? (
        <div className="export-menu pj-upload-pop" role="dialog" aria-label={tr('upload.summary')} data-testid="upload-summary">
          <div className="pj-upload-hd">
            <div className="menu-hd">{tr('upload.summary')} · {org.name}</div>
          </div>
          <div className="pj-upload-body">
            {error ? <div className="error" role="alert">{error}</div> : null}
            <div className="pj-upload-sec">
              <div className={sum.copied.length ? 'pj-upload-sec-hd is-ok' : 'pj-upload-sec-hd'}>{tr('upload.copied', { n: sum.copied.length })}</div>
              {sum.copied.length ? (
                <ul className="pj-upload-list">
                  {sum.copied.map((c, i) => (
                    <li key={c.code || i} data-testid={'upload-copied-' + c.code} className="pj-upload-item">
                      <div className="pj-upload-item-hd"><span className="pj-upload-code">{c.code}</span><span className="pj-upload-name" title={c.name}>{c.name}</span></div>
                      <div className="pj-upload-item-meta">{tr('upload.counts', { versions: c.versions, scenarios: c.scenarios, sessions: c.sessions, lessons: c.lessons })}</div>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            {sum.skipped.length ? (
              <div className="pj-upload-sec">
                <div className="pj-upload-sec-hd">{tr('upload.skipped', { n: sum.skipped.length })}</div>
                <ul className="pj-upload-list">
                  {sum.skipped.map((s, i) => (
                    <li key={s.code || i} data-testid={'upload-skipped-' + s.code} className="pj-upload-item">
                      <div className="pj-upload-item-hd"><span className="pj-upload-code">{s.code}</span><span className="pj-upload-name" title={s.name}>{s.name}</span></div>
                      <div className="pj-upload-item-meta">{reason(s)}</div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          <div className="pj-upload-ft">
            <div className="pj-upload-note">{sum.updates > 0 ? tr('upload.updates', { n: sum.updates }) + ' ' : ''}{tr('upload.local_kept')}</div>
            <button type="button" className="dc-btn compact ghost" onClick={close}>{tr('upload.close')}</button>
          </div>
        </div>
      ) : null}
    </span>
  );
}
