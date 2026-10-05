// F40 language picker (T-17-01), shared by the main header, the analysis shell and the Settings panel.
// Each language is named in its own script. Every language except English and Indonesian is a draft translation.
import React from 'react';
import { tr, useLocale, setLocale, LOCALES, isFallback, loadError, isDraft } from '../i18n/index.js';

const draftOf = l => (isDraft(l.code) ? ' · ' + tr('shell.draft_translation') : '');

export function DraftBadge({ code }) {
  return isDraft(code) ? <span className="tag warn" data-testid={'lang-draft-' + code} title={tr('shell.draft_title')}>{tr('shell.draft_translation')}</span> : null;
}

// Compact select: the header and the analysis sub-strip.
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

// Settings panel: the full list, one row per language with its draft badge.
export function LangSettings() {
  const loc = useLocale();
  return (
    <div data-testid="settings-language" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <div className="menu-hd">{tr('shell.language')}</div>
      {LOCALES.map(l => (
        <button key={l.code} type="button" className={'export-item' + (l.code === loc ? ' on' : '')} data-testid={'settings-lang-' + l.code} onClick={() => setLocale(l.code)}
          style={{ display: 'flex', alignItems: 'center', gap: 8 }} aria-pressed={l.code === loc ? 'true' : 'false'}>
          <span lang={l.code} dir={l.rtl ? 'rtl' : 'ltr'} style={{ flexGrow: 1 }}>{l.name}</span><DraftBadge code={l.code} />
        </button>
      ))}
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9, color: 'var(--ink-muted)', padding: '6px 10px 4px', lineHeight: 1.4 }}>{tr('shell.lang_saved_note')}</div>
    </div>
  );
}

// T-17-14 (UX-19): the visible EN | ID switch of the header. One click between the two reviewed languages; any other language stays in Settings.
export function LangToggle({ testid = 'lang-toggle' }) {
  const loc = useLocale();
  return (
    <div className="seg lang-toggle" role="group" aria-label={tr('ws.lang.toggle')} data-testid={testid}>
      {[['en', 'EN'], ['id', 'ID']].map(([c, l]) => (
        <button key={c} type="button" lang={c} className={'pill' + (loc === c ? ' on' : '')} aria-pressed={loc === c ? 'true' : 'false'} data-testid={testid + '-' + c}
          aria-label={tr('ws.lang.' + c + '_full')} title={tr('ws.lang.' + c + '_full')} onClick={() => setLocale(c)}>{l}</button>
      ))}
    </div>
  );
}
