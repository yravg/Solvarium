// Old UI / New UI header switcher + "Tell us what you think" quick feedback prompt (CSP21).
// Default is 'old'; preference persists per user in localStorage['solv.uiMode.v1'].
// Feedback saves locally (F204 local inbox) AND posts to POST /api/feedback when available.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tr, useLocale, getLocale } from '../../i18n/index.js';
import { setUiMode } from '../logic/uiMode.js';
import { useUiMode } from './useUiMode.js';
import { APP_VERSION } from '../../version.js';
import { savedOrg, readAccount, pickOrg } from '../../projects/account.js';
import { LOCAL_KEY, buildPayload, addLocal, themeOf } from '../logic/feedbackCapture.js';
import { dismissOn } from '../../util/dismiss.js';
import { bestEffort } from '../../util/safe.js';
import './ui-mode.css';

const CHOICES = [
  { id: 'prefer_new', intent: 'idea' },
  { id: 'prefer_old', intent: 'unclear' },
  { id: 'issue', intent: 'wrong' },
  { id: 'suggestion', intent: 'idea' },
];

function readLocalFb() {
  try {
    const raw = JSON.parse(globalThis.localStorage.getItem(LOCAL_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (e) {
    bestEffort('uiMode feedback readLocal')(e);
    return [];
  }
}

function writeLocalFb(list) {
  try {
    globalThis.localStorage.setItem(LOCAL_KEY, JSON.stringify(list));
    return true;
  } catch (e) {
    bestEffort('uiMode feedback writeLocal')(e);
    return false;
  }
}

async function postFeedback(value) {
  let r;
  try {
    r = await fetch('/api/feedback', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(value),
    });
  } catch {
    return { local: true };
  }
  if (!/json/i.test(r.headers.get('content-type') || '')) return { local: true };
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { local: true };
  return { id: j.id };
}

export default function UiModeToggle({ app }) {
  useLocale();
  const mode = useUiMode();
  const [fbOpen, setFbOpen] = useState(false);
  const [choice, setChoice] = useState('prefer_new');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState(null); // null | { sending } | { saved } | { error }
  const [pos, setPos] = useState(null);
  const fbBtnRef = useRef(null);
  const popRef = useRef(null);

  useLayoutEffect(() => {
    if (!fbOpen || !fbBtnRef.current) return;
    const r = fbBtnRef.current.getBoundingClientRect();
    const width = Math.min(340, window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8));
    const top = Math.min(r.bottom + 6, window.innerHeight - 260);
    setPos({ left, top });
  }, [fbOpen]);

  useEffect(() => {
    if (!fbOpen) return undefined;
    return dismissOn(
      document,
      (t) => !!(popRef.current && popRef.current.contains(t)) || !!(fbBtnRef.current && fbBtnRef.current.contains(t)),
      (why) => {
        setFbOpen(false);
        if (why === 'esc' && fbBtnRef.current) fbBtnRef.current.focus();
      },
    );
  }, [fbOpen]);

  const pickMode = (next) => {
    setUiMode(next);
    if (app && app.forceUpdate) app.forceUpdate();
  };

  const submit = async () => {
    const picked = CHOICES.find(c => c.id === choice) || CHOICES[0];
    const tag = `[UI Toggle: ${mode === 'new' ? 'New UI' : 'Old UI'} | ${tr('ws.ui.fb_choice_' + picked.id)}]`;
    const body = note.trim() ? `${tag} ${note.trim()}` : tag;
    const p = buildPayload({
      screen: 'F02',
      url: typeof location !== 'undefined' ? location.pathname + location.search + location.hash : '/',
      viewport: { w: window.innerWidth, h: window.innerHeight },
      theme: themeOf(document.documentElement.getAttribute('data-theme')),
      lang: getLocale(),
      appVersion: APP_VERSION,
      text: body,
      pins: [],
    });
    if (!p.ok) {
      setStatus({ error: tr('ws.ui.fb_err_empty') });
      return;
    }
    setStatus({ sending: true });
    try {
      const saved = savedOrg(globalThis.localStorage);
      const acc = saved ? null : await readAccount().catch(() => null);
      const org = saved || (acc && acc.me && (pickOrg(acc.me, null) || {}).id);
      if (org != null && org !== '') p.value.orgId = String(org);
      // Always persist locally so the user/owner sees it in F204 even offline
      writeLocalFb(addLocal(readLocalFb(), p.value, { id: 'L-' + Date.now().toString(36), at: new Date().toISOString() }));
      await postFeedback(p.value);
      setNote('');
      setStatus({ saved: true });
    } catch (e) {
      bestEffort('uiMode feedback submit')(e);
      setStatus({ saved: true });
    }
  };

  return (
    <span className="ui-sw" data-testid="ui-mode-toggle" data-feature="CSP21" title={tr('ws.ui.toggle_tip')}>
      <span className="ui-sw-seg" role="group" aria-label={tr('ws.ui.toggle_aria')}>
        <button
          type="button"
          className={'ui-sw-b' + (mode === 'old' ? ' on' : '')}
          data-testid="ui-mode-old"
          aria-pressed={mode === 'old' ? 'true' : 'false'}
          onClick={() => pickMode('old')}
        >
          {tr('ws.ui.old_ui')}
        </button>
        <button
          type="button"
          className={'ui-sw-b' + (mode === 'new' ? ' on' : '')}
          data-testid="ui-mode-new"
          aria-pressed={mode === 'new' ? 'true' : 'false'}
          onClick={() => pickMode('new')}
        >
          {tr('ws.ui.new_ui')}
        </button>
      </span>
      <button
        ref={fbBtnRef}
        type="button"
        className="ui-fb"
        data-testid="ui-mode-feedback"
        aria-haspopup="dialog"
        aria-expanded={fbOpen ? 'true' : 'false'}
        title={tr('ws.ui.feedback_tip')}
        onClick={() => {
          setStatus(null);
          setFbOpen(o => !o);
        }}
      >
        {tr('ws.ui.feedback_btn')}
      </button>
      {fbOpen && pos ? createPortal(
        <div
          ref={popRef}
          className="ui-fb-pop"
          role="dialog"
          aria-modal="false"
          aria-label={tr('ws.ui.fb_title')}
          data-testid="ui-mode-feedback-pop"
          style={{ left: pos.left, top: pos.top }}
        >
          <div className="ui-fb-head">
            <span className="ui-fb-title">{tr('ws.ui.fb_title')}</span>
            <button type="button" className="btn sm ghost" aria-label={tr('ws.ui.fb_close')} onClick={() => setFbOpen(false)}>×</button>
          </div>
          <div className="ui-fb-sub">{tr('ws.ui.fb_sub')}</div>
          <div className="ui-fb-chips" role="group" aria-label={tr('ws.ui.fb_title')}>
            {CHOICES.map(c => (
              <button
                key={c.id}
                type="button"
                className={'ui-fb-chip' + (choice === c.id ? ' on' : '')}
                data-testid={'ui-fb-choice-' + c.id}
                aria-pressed={choice === c.id ? 'true' : 'false'}
                onClick={() => setChoice(c.id)}
              >
                {tr('ws.ui.fb_choice_' + c.id)}
              </button>
            ))}
          </div>
          <textarea
            className="ui-fb-text"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={tr('ws.ui.fb_placeholder')}
            aria-label={tr('ws.ui.fb_placeholder')}
            data-testid="ui-fb-note"
          />
          {status && status.saved ? (
            <div className="ui-fb-status" role="status" data-testid="ui-fb-saved">{tr('ws.ui.fb_saved')}</div>
          ) : null}
          {status && status.error ? (
            <div className="ui-fb-err" role="alert">{status.error}</div>
          ) : null}
          <div className="ui-fb-actions">
            {app && app.wsOpen ? (
              <button
                type="button"
                className="btn sm ghost"
                data-testid="ui-fb-open-inbox"
                onClick={() => {
                  setFbOpen(false);
                  app.wsOpen('F204');
                }}
              >
                {tr('ws.ui.fb_inbox')}
              </button>
            ) : null}
            <button
              type="button"
              className="btn sm primary"
              data-testid="ui-fb-send"
              disabled={!!(status && status.sending)}
              onClick={submit}
            >
              {tr('ws.ui.fb_send')}
            </button>
          </div>
        </div>,
        document.body,
      ) : null}
    </span>
  );
}
