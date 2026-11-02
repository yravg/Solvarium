import React from 'react';
import { tr, translationCoverage, useLocale, loadTable } from '../i18n/index.js';
import RailRow from './RailRow.jsx';
import { Meter } from '../design/ui';

// Validation tab · translation coverage (T-17-03): one row per locale with the share of English source keys
// its table fills; locales without a table show "English fallback". `rows` overrides the live tables (tests).
export default function TranslationCoverage({ rows }) {
  const cur = useLocale(); // re-renders when the locale changes or a table finishes loading
  React.useEffect(() => { loadTable('id'); }, []); // the reviewed Indonesian table loads on demand; its coverage is measured once it is in
  const list = rows || translationCoverage();
  return (
    <RailRow testid="translation-coverage" title={tr('ws.rvux.valid_coverage')} status={tr('coverage.keys', { n: list[0] ? list[0].total : 0 })}>
      <div className="vld-pad">
        {list.map(r => (
          <div key={r.code} className="vld-cov" data-testid={'coverage-' + r.code} dir={r.rtl ? 'rtl' : undefined} style={{ fontWeight: r.code === cur ? 600 : 400 }}>
            <span>{r.name} <span className="vld-cap">{r.code}</span></span>
            <Meter value={r.pct} label={r.name} tone={r.pct >= 100 ? 'ok' : r.pct > 0 ? 'warn' : undefined} />
            <span style={{ color: r.fallback ? 'var(--muted)' : 'var(--text)' }} title={r.fallback ? tr('coverage.fallback') : tr('coverage.missing', { n: r.missing })}>{r.fallback ? tr('coverage.fallback_short') : r.pct + '%'}</span>
          </div>
        ))}
      </div>
    </RailRow>
  );
}
