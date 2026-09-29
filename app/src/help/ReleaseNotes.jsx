import React from 'react';
import { tr } from '../i18n/index.js';

// Release notes (T-16-04): every CHANGELOG.md entry with its version, date and changes.
export default function ReleaseNotes({ releases, version }) {
  return (
    <div data-testid="release-notes" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="cap">{tr('help.running_version', { version })}</div>
      {releases.map(r => (
        <section key={r.version} className="card" style={{ padding: '10px 14px' }} data-testid={'release-' + r.version}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <b style={{ fontSize: 15 }}>{r.version === 'Unreleased' ? tr('help.unreleased') : r.version}</b>
            <span className="mono cap">{r.date || tr('help.not_released_yet')}</span>
            {r.version === version ? <span className="tag">{tr('help.this_version')}</span> : null}
          </div>
          {r.intro ? <p style={{ fontSize: 12, margin: '6px 0 0' }}>{r.intro}</p> : null}
          {r.sections.map((s, i) => (
            <div key={i} style={{ marginTop: 8 }}>
              {s.title ? <div className="lbl">{s.title}</div> : null}
              <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12, lineHeight: 1.45 }}>{s.items.map((it, j) => <li key={j}>{it.replace(/`/g, '')}</li>)}</ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
