import React from 'react';
import { tr, translationCoverage, useLocale } from '../i18n/index.js';

// Validation tab · translation coverage (T-17-03): one row per locale with the share of English source keys
// its table fills; locales without a table show "English fallback". `rows` overrides the live tables (tests).
const mono = "var(--font-mono)";
export default function TranslationCoverage({ rows }) {
  const cur = useLocale(); // re-renders when the locale changes or a table finishes loading
  const list = rows || translationCoverage();
  return (
    <div style={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8 }} data-testid="translation-coverage">
      <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid var(--line)' }}>
        <span style={{ fontFamily: mono, fontSize: 10, fontWeight: 700, letterSpacing: '.12em', color: 'var(--muted)' }}>{tr('coverage.title')}</span>
        <div style={{ flex: 1 }} />
        <span style={{ fontFamily: mono, fontSize: 10, color: 'var(--muted)' }}>{tr('coverage.keys', { n: list[0] ? list[0].total : 0 })}</span>
      </div>
      <div style={{ padding: '6px 14px 10px' }}>
        {list.map(r => (
          <div key={r.code} data-testid={'coverage-' + r.code} dir={r.rtl ? 'rtl' : undefined} style={{ display: 'grid', gridTemplateColumns: '140px 1fr 52px', gap: 8, alignItems: 'center', fontSize: 11, padding: '3px 0', borderBottom: '1px dotted #EAE0CC', fontWeight: r.code === cur ? 700 : 400 }}>
            <span>{r.name} <span style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)' }}>{r.code}</span></span>
            <span style={{ height: 6, background: 'var(--card-2)', borderRadius: 3, overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: r.pct + '%', background: r.pct >= 100 ? 'var(--ok)' : r.pct > 0 ? '#C88A2D' : '#D9CDB5' }} /></span>
            <span style={{ fontFamily: mono, fontSize: 10.5, textAlign: 'right', color: r.fallback ? 'var(--muted)' : '#1F2A24' }} title={r.fallback ? tr('coverage.fallback') : tr('coverage.missing', { n: r.missing })}>{r.fallback ? tr('coverage.fallback_short') : r.pct + '%'}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
