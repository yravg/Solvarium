import type { ReactElement } from 'react';
import { tr } from '../i18n/index.ts';
import { Body } from './HelpTab.tsx';
import type { LegalDocId, LegalDocument } from './legal.ts';

export interface LegalViewProps {
  docs: readonly LegalDocument[];
  doc?: string | null;
  onDoc?: (id: LegalDocId) => void;
}

// Terms, Privacy and Licence (T-13-05): one document at a time, with its version and effective date.
export default function LegalView({ docs, doc, onDoc }: LegalViewProps): ReactElement {
  const d = docs.find((x) => x.id === doc) || docs[0];
  return (
    <div data-testid="legal" style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 720 }}>
      <div className="seg">
        {docs.map((x) => (
          <button
            key={x.id}
            type="button"
            className={'pill' + (x.id === d.id ? ' on' : '')}
            onClick={() => onDoc && onDoc(x.id)}
            data-testid={'legal-tab-' + x.id}
          >
            {x.title}
          </button>
        ))}
      </div>
      <div data-testid={'legal-' + d.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <b style={{ fontSize: 16 }}>{d.title}</b>
          <span className="mono cap" data-testid="legal-version">
            {tr('legal.version_effective', { version: d.version, date: d.effective })}
          </span>
          {d.draft ? <span className="tag" data-testid="legal-draft">{tr('legal.draft')}</span> : null}
        </div>
        {d.sections.map((s) => (
          <section key={s.id} id={'legal-' + d.id + '-' + s.id} style={{ fontSize: 12.5 }}>
            <b>{s.title}</b>
            <Body text={s.body} />
          </section>
        ))}
      </div>
    </div>
  );
}
