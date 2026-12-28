import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { tr } from '../i18n/index.js';
import { searchGuides, inlineTokens } from './guides.js';
import type { GuideSection } from './legal.ts';

export interface HelpGuide {
  id: string;
  title: string;
  sections: GuideSection[];
}

export interface GuideSearchHit {
  guide: HelpGuide;
  section?: GuideSection | null;
}

interface InlineToken {
  b?: string;
  code?: string;
  t?: string;
}

type BodyBlock = { ul: string[]; p?: undefined } | { p: string; ul?: undefined };

export interface HelpTabProps {
  guides: readonly HelpGuide[];
  guide?: string;
  section?: string;
}

function Inline({ s }: { s: string }): ReactElement {
  const tokens = inlineTokens(s) as InlineToken[];
  return (
    <>
      {tokens.map((t, i) =>
        t.b ? (
          <b key={i}>{t.b}</b>
        ) : t.code ? (
          <code key={i} className="mono">{t.code}</code>
        ) : (
          <React.Fragment key={i}>{t.t}</React.Fragment>
        ),
      )}
    </>
  );
}

export function Body({ text }: { text: string }): ReactElement {
  const blocks: BodyBlock[] = [];
  for (const line of text.split('\n')) {
    if (/^- /.test(line)) {
      const last = blocks[blocks.length - 1];
      if (last && last.ul) last.ul.push(line.slice(2));
      else blocks.push({ ul: [line.slice(2)] });
    } else if (line.trim()) {
      blocks.push({ p: line });
    }
  }
  return (
    <>
      {blocks.map((b, i) =>
        b.ul ? (
          <ul key={i} style={{ margin: '4px 0', paddingLeft: 18 }}>
            {b.ul.map((x, j) => (
              <li key={j}><Inline s={x} /></li>
            ))}
          </ul>
        ) : (
          <p key={i} style={{ margin: '4px 0' }}><Inline s={b.p ?? ''} /></p>
        ),
      )}
    </>
  );
}

// Help centre (T-16-01): searchable index on the left, the open guide on the right.
// `guide` / `section` open a guide directly (Help link on a tab, ? icons next to controls).
export default function HelpTab({ guides, guide, section }: HelpTabProps): ReactElement {
  const [q, setQ] = useState('');
  const [cur, setCur] = useState<{ guide: string; section: string | null }>({
    guide: guide || guides[0].id,
    section: section || null,
  });
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (guide) setCur({ guide, section: section || null });
  }, [guide, section]);
  useEffect(() => {
    const el = cur.section && ref.current && ref.current.querySelector('[data-section="' + cur.section + '"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
  }, [cur]);
  const hits = useMemo(() => searchGuides(guides, q) as GuideSearchHit[], [guides, q]);
  const g = guides.find((x) => x.id === cur.guide) || guides[0];
  return (
    <div data-testid="help-centre" style={{ display: 'grid', gridTemplateColumns: '240px minmax(0, 1fr)', gap: 14, minHeight: '100%' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={tr('help.search_guides')}
          aria-label={tr('help.search_guides')}
          data-testid="help-search"
          style={{ font: 'inherit', fontSize: 12.5, padding: '6px 9px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--card)' }}
        />
        {hits.length ? (
          hits.map((h) => (
            <button
              key={h.guide.id}
              type="button"
              className={'btn sm' + (h.guide.id === g.id ? ' on' : '')}
              style={{ textAlign: 'left', whiteSpace: 'normal', height: 'auto', padding: '6px 10px' }}
              data-testid={'help-guide-' + h.guide.id}
              onClick={() => setCur({ guide: h.guide.id, section: q && h.section ? h.section.id : null })}
            >
              {h.guide.title}
              {q && h.section ? <span className="cap" style={{ display: 'block', fontWeight: 400 }}>{h.section.title}</span> : null}
            </button>
          ))
        ) : (
          <span className="cap">{tr('help.no_guide_matches', { q })}</span>
        )}
      </div>
      <article ref={ref} data-testid={'help-open-' + g.id} style={{ fontSize: 12.5, lineHeight: 1.5 }}>
        <h2 style={{ fontSize: 18, margin: '0 0 8px' }}>{g.title}</h2>
        {g.sections.map((s) => (
          <section
            key={s.id}
            data-section={s.id}
            style={{ padding: '6px 10px', margin: '0 -10px 6px', borderRadius: 8, background: s.id === cur.section ? 'var(--accent-soft, #FBEFE9)' : 'transparent' }}
          >
            <h3 style={{ fontSize: 13.5, margin: '0 0 2px' }}>{s.title}</h3>
            <Body text={s.body} />
          </section>
        ))}
      </article>
    </div>
  );
}
