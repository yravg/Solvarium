import React, { useEffect, useMemo, useState } from 'react';
import {
  PLANNER_GUIDES,
  TASK_GUIDES,
  SECONDARY_SCREEN_GUIDES,
  getGuideById,
  getGuideForScreen,
  parseGuideMarkdown,
  searchPlannerGuides,
} from '../../help/plannerGuidesMap.js';
import { inlineTokens } from '../../help/guides.js';
import { lt } from '../../learn/learnI18n.js';
import { injectCss } from './injectCss.js';
import css from './f220.css?inline';

injectCss('f220', css);

const RAW_MD = import.meta.glob(
  ['../../../../docs/user-guide/1[0-9]-*.md', '../../../../docs/user-guide/screens/f*.md'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

const SHOTS = import.meta.glob('../../../../docs/user-guide/images/guide-*.webp', {
  import: 'default',
  eager: true,
});

function mdFor(file) {
  const key = Object.keys(RAW_MD).find((k) => k.endsWith('/' + file));
  return key ? RAW_MD[key] : '';
}

function shotFor(file) {
  if (!file) return null;
  const key = Object.keys(SHOTS).find((k) => k.endsWith('/' + file));
  return key ? SHOTS[key] : `/docs/images/${file}`;
}

function Inline({ text }) {
  return inlineTokens(text).map((tok, idx) =>
    tok.b ? (
      <strong key={idx}>{tok.b}</strong>
    ) : tok.code ? (
      <code key={idx}>{tok.code}</code>
    ) : (
      <React.Fragment key={idx}>{tok.t}</React.Fragment>
    ),
  );
}

export default function F220Window({ api, props }) {
  const app = api && api.app;
  const initialGuide = useMemo(() => {
    if (props && props.guide && getGuideById(props.guide)) return props.guide;
    if (props && props.screen) {
      const hit = getGuideForScreen(props.screen);
      if (hit) return hit.guideId;
    }
    return PLANNER_GUIDES[0].id;
  }, [props]);

  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [activeId, setActiveId] = useState(initialGuide);
  const [showIndex, setShowIndex] = useState(() => Boolean(props && props.index));

  useEffect(() => {
    if (props && props.index) {
      setShowIndex(true);
    } else if (props && props.guide && getGuideById(props.guide)) {
      setShowIndex(false);
      setActiveId(props.guide);
    } else if (props && props.screen) {
      const hit = getGuideForScreen(props.screen);
      if (hit) {
        setShowIndex(false);
        setActiveId(hit.guideId);
      } else {
        setShowIndex(true);
      }
    }
  }, [props]);

  const rawById = useMemo(() => {
    const out = {};
    for (const g of PLANNER_GUIDES) out[g.id] = mdFor(g.file);
    return out;
  }, []);

  const allHits = useMemo(() => searchPlannerGuides(query, rawById), [query, rawById]);
  const hits = useMemo(() => {
    if (query.trim() || kindFilter === 'all') return allHits;
    return allHits.filter((h) => h.guide.kind === kindFilter);
  }, [allHits, query, kindFilter]);
  const active = getGuideById(activeId) || (hits[0] && hits[0].guide) || PLANNER_GUIDES[0];
  const parsed = useMemo(() => parseGuideMarkdown(rawById[active.id]), [active.id, rawById]);
  const imgSrc = shotFor(active.screenshot);
  const fromScreen = props && props.fromScreen ? props.fromScreen : null;

  const openScreen = (fid) => {
    if (fid === 'F11' && app && typeof app.wsHome === 'function') {
      app.wsHome();
      return;
    }
    if (app && typeof app.wsOpen === 'function') {
      app.wsOpen(fid);
    }
  };

  return (
    <div className="f220" data-testid="f220">
      <aside className="f220-side" aria-label="Planner guides">
        <button
          type="button"
          className="f220-chip"
          data-testid="f220-open-learn"
          onClick={() => openScreen('F221')}
        >
          {`${lt('learn.btn_open_learn')} (F221)`}
        </button>
        <input
          type="search"
          className="f220-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search guides, P6 terms, or F-number..."
          aria-label="Search planner guides"
          data-testid="f220-search"
        />
        <div className="f220-filters" role="group" aria-label="Filter guide type">
          {[
            ['all', `All (${PLANNER_GUIDES.length})`],
            ['task', `Tasks (${TASK_GUIDES.length})`],
            ['screen', `Screens (${SECONDARY_SCREEN_GUIDES.length})`],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={'f220-filter' + (kindFilter === k ? ' on' : '')}
              aria-pressed={kindFilter === k ? 'true' : 'false'}
              data-testid={'f220-filter-' + k}
              onClick={() => setKindFilter(k)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="f220-meta" data-testid="f220-count">
          <span>
            {hits.length} of {PLANNER_GUIDES.length} guides
          </span>
          {query ? (
            <button
              type="button"
              className="f220-chip"
              onClick={() => setQuery('')}
              data-testid="f220-clear"
            >
              Clear
            </button>
          ) : null}
        </div>
        <div className="f220-list" role="listbox" aria-label="Guide list">
          {hits.length ? (
            hits.map((h) => (
              <button
                key={h.guide.id}
                type="button"
                role="option"
                aria-selected={!showIndex && h.guide.id === active.id ? 'true' : 'false'}
                className={'f220-item' + (!showIndex && h.guide.id === active.id ? ' on' : '')}
                data-testid={'f220-guide-' + h.guide.id}
                onClick={() => {
                  setShowIndex(false);
                  setActiveId(h.guide.id);
                }}
              >
                <span className="f220-item-cat">{h.guide.category}</span>
                <span className="f220-item-title">{h.guide.title}</span>
                <span className="f220-item-short">{h.guide.short}</span>
              </button>
            ))
          ) : (
            <div className="f220-empty" data-testid="f220-empty">
              No guides match &ldquo;{query}&rdquo;. Try a task (baseline, F9, XER, TIA) or an F-number (F209, F218).
            </div>
          )}
        </div>
      </aside>

      {showIndex ? (
        <article className="f220-main" data-testid="f220-index">
          <header className="f220-head">
            <div>
              <h1 className="f220-title" data-testid="f220-title">
                Planner How-to Center — All Guides
              </h1>
              {fromScreen ? (
                <p className="f220-index-note" data-testid="f220-index-note">
                  No dedicated guide is linked for <code>{fromScreen}</code> yet. Pick a task guide below or search by P6 / MS Project / Spider term.
                </p>
              ) : null}
            </div>
            <div className="f220-actions">
              <a
                className="f220-link"
                href="/docs/"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="f220-docs-link"
              >
                Open /docs portal
              </a>
            </div>
          </header>
          <div className="f220-index-grid">
            {hits.map((h) => (
              <button
                key={h.guide.id}
                type="button"
                className="f220-index-card"
                data-testid={'f220-index-card-' + h.guide.id}
                onClick={() => {
                  setShowIndex(false);
                  setActiveId(h.guide.id);
                }}
              >
                <span className="f220-item-cat">{h.guide.category}</span>
                <span className="f220-item-title">{h.guide.title}</span>
                <span className="f220-item-short">{h.guide.short}</span>
              </button>
            ))}
          </div>
        </article>
      ) : (
      <article className="f220-main" data-testid={'f220-open-' + active.id}>
        <header className="f220-head">
          <div>
            <h1 className="f220-title" data-testid="f220-title">
              {parsed.title || active.title}
            </h1>
          </div>
          <div className="f220-actions">
            <button
              type="button"
              className="f220-link"
              data-testid="f220-all-guides"
              onClick={() => setShowIndex(true)}
            >
              All guides
            </button>
            <a
              className="f220-link"
              href={active.docsUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="f220-docs-link"
            >
              Open in /docs
            </a>
          </div>
        </header>

        <div className="f220-screens" data-testid="f220-screens">
          <span className="f220-screens-lbl">Screens:</span>
          {active.screens.map((fid) => (
            <button
              key={fid}
              type="button"
              className={'f220-chip' + (fromScreen === fid ? ' hit' : '')}
              data-testid={'f220-screen-' + fid}
              onClick={() => openScreen(fid)}
              title={'Open ' + fid}
            >
              {fid}
            </button>
          ))}
        </div>

        {imgSrc ? (
          <figure className="f220-fig">
            <img src={imgSrc} alt={parsed.imageAlt || active.title} loading="lazy" />
            <figcaption>{parsed.imageAlt || active.title}</figcaption>
          </figure>
        ) : null}

        <div className="f220-body" data-testid="f220-body">
          {parsed.blocks.map((b, idx) => {
            if (b.type === 'heading') {
              return b.level === 2 ? (
                <h2 key={idx}>{b.text}</h2>
              ) : (
                <h3 key={idx}>{b.text}</h3>
              );
            }
            if (b.type === 'p') {
              return (
                <p key={idx}>
                  <Inline text={b.text} />
                </p>
              );
            }
            if (b.type === 'ol') {
              return (
                <ol key={idx}>
                  {b.items.map((it, j) => (
                    <li key={j}>
                      <Inline text={it.text} />
                      {it.sub && it.sub.length ? (
                        <ul>
                          {it.sub.map((s, k) => (
                            <li key={k}>
                              <Inline text={s} />
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </li>
                  ))}
                </ol>
              );
            }
            if (b.type === 'ul') {
              return (
                <ul key={idx}>
                  {b.items.map((it, j) => (
                    <li key={j}>
                      <Inline text={it} />
                    </li>
                  ))}
                </ul>
              );
            }
            if (b.type === 'table') {
              return (
                <div className="f220-table-wrap" key={idx}>
                  <table className="f220-table">
                    <thead>
                      <tr>
                        {b.headers.map((h, j) => (
                          <th key={j}>
                            <Inline text={h} />
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {b.rows.map((r, j) => (
                        <tr key={j}>
                          {r.map((c, k) => (
                            <td key={k}>
                              <Inline text={c} />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            }
            return null;
          })}
        </div>
      </article>
      )}
    </div>
  );
}
