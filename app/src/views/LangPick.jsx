// F40 language picker (T-17-01), shared by the main header, the analysis shell and the Settings panel.
// Each language is named in its own script. Every language except English and Indonesian is a draft translation.
import React from 'react';
import { tr, useLocale, setLocale, LOCALES, isFallback, loadError, isDraft } from '../i18n/index.js';

const draftOf = l => (isDraft(l.code) ? ' · ' + tr('shell.draft_translation') : '');

export function DraftBadge({ code, short }) {
  return isDraft(code) ? <span className="tag warn" data-testid={'lang-draft-' + code} title={tr('shell.draft_title')}>{tr(short ? 'shell.draft_badge' : 'shell.draft_translation')}</span> : null;
}

export function LangPick({ testid = 'lang-pick' }) {
  const loc = useLocale();
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      {isFallback(loc) ? <span className="tag warn" data-testid="lang-fallback" title={loadError(loc) ? tr('shell.table_load_failed', { name: (LOCALES.find(l => l.code === loc) || {}).name || loc, reason: loadError(loc) }) : tr('shell.fallback_title')}><span className="dot" />{loadError(loc) ? tr('shell.table_load_failed_short') : tr('shell.english_fallback')}</span> : null}
      <DraftBadge code={loc} />
      <select className="mono" aria-label={tr('shell.language')} data-testid={testid} value={loc} onChange={e => setLocale(e.target.value)}
        style={{ height: 22, fontSize: 10.5, border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--text)' }}>
        {LOCALES.map(l => <option key={l.code} value={l.code} lang={l.code}>{l.name + draftOf(l)}</option>)}
      </select>
    </span>
  );
}

export function LangSettings() {
  const loc = useLocale();
  const reviewed = LOCALES.filter(l => !isDraft(l.code));
  const drafts = LOCALES.filter(l => isDraft(l.code));
  const row = (l) => (
    <button key={l.code} type="button" className={'export-item' + (l.code === loc ? ' on' : '')} data-testid={'settings-lang-' + l.code} onClick={() => setLocale(l.code)}
      style={{ display: 'flex', alignItems: 'center', gap: 8 }} aria-pressed={l.code === loc ? 'true' : 'false'}>
      <span lang={l.code} dir={l.rtl ? 'rtl' : 'ltr'} style={{ flexGrow: 1 }}>{l.name}</span><DraftBadge code={l.code} short />
    </button>
  );
  return (
    <div data-testid="settings-language" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <div className="menu-hd">{tr('shell.language')}</div>
      <div data-testid="lang-reviewed-summary" style={{ color: 'var(--ink-muted)', padding: '2px 10px 4px', lineHeight: 1.4 }}>{tr('shell.lang_reviewed_note', { reviewed: reviewed.length, drafts: drafts.length })}</div>
      {reviewed.map(row)}
      <div className="menu-hd" data-testid="draft-langs-heading">{tr('shell.draft_group', { n: drafts.length })}</div>
      {drafts.map(row)}
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--ink-muted)', padding: '6px 10px 4px', lineHeight: 1.4 }}>{tr('shell.lang_saved_note')}</div>
    </div>
  );
}

// T-17-14 (UX-19): EN | ID pill for surfaces that still want a one-click switch; Settings keeps the full language list.
export function LangToggle({ testid = 'lang-toggle' }) {
  const loc = useLocale(), next = loc === 'en' ? 'id' : 'en', name = tr('ws.lang.' + next + '_full');
  return <button type="button" lang={loc} className="lang-toggle" data-testid={testid} aria-label={tr('ws.lang.toggle') + ': ' + name} title={tr('ws.lang.toggle') + ': ' + name} onClick={() => setLocale(next)}>{loc.slice(0, 2).toUpperCase()}</button>;
}
