import type { ReactElement, ReactNode } from 'react';
import { tr } from '../i18n/index.js';
import type { ReleaseEntry } from './notes.ts';
import './release-notes.css';

export interface ReleaseNotesProps {
  releases: readonly ReleaseEntry[];
  version: string;
}

// A change may open with **a bold headline.**; the rest stays plain text.
function Item({ text }: { text: string }): ReactElement {
  return (
    <>
      {text
        .replace(/`/g, '')
        .split('**')
        .map((t, i): ReactNode => (i % 2 ? <b key={i}>{t}</b> : t))}
    </>
  );
}

// Release notes (T-16-04): every release with its version, date and changes.
export default function ReleaseNotes({ releases, version }: ReleaseNotesProps): ReactElement {
  return (
    <div data-testid="release-notes">
      <div className="cap" style={{ marginBottom: 12 }}>{tr('help.running_version', { version })}</div>
      {releases.map((r) => (
        <section key={r.version} className="rn-row" data-testid={'release-' + r.version}>
          <div>
            <div className="rn-v">{r.version === 'Unreleased' ? tr('help.unreleased') : r.version}</div>
            <div className="rn-d">{r.date || tr('help.not_released_yet')}</div>
            {r.version === version ? <span className="tag" style={{ marginTop: 6 }}>{tr('help.this_version')}</span> : null}
          </div>
          <div>
            {r.intro ? <p style={{ fontSize: 13, margin: '0 0 6px' }}>{r.intro}</p> : null}
            {r.sections.map((s, i) => (
              <div key={i}>
                {s.title ? <div className="rn-t">{s.title}</div> : null}
                <ul>{s.items.map((it, j) => <li key={j}><Item text={it} /></li>)}</ul>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
