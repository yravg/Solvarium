import React, { useEffect, useMemo, useState } from 'react';
import { tr, useLocale } from '../../i18n/index.js';
import {
  PLANNER_GUIDES,
  TASK_GUIDES,
  SECONDARY_SCREEN_GUIDES,
  getGuideById,
  getGuideForScreen,
  parseGuideMarkdown,
  searchPlannerGuides,
} from '../../help/plannerGuidesMap.js';
import { inlineTokens } from '../../help/guides.ts';
import { lt } from '../../learn/learnI18n.ts';
import { injectCss } from './injectCss.ts';
import css from './f220.css?inline';
import type { WinWindowProps } from './winApi.ts';

injectCss('f220', css);

const RAW_MD: any = import.meta.glob(
  ['../../../../docs/user-guide/1[0-9]-*.md', '../../../../docs/user-guide/screens/f*.md'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

const SHOTS: any = import.meta.glob('../../../../docs/user-guide/images/guide-*.webp', {
  import: 'default',
  eager: true,
});

function mdFor(file: any) {
  const key: any = Object.keys(RAW_MD).find((k: any) => k.endsWith('/' + file));
  return key ? (RAW_MD as any)[key] : '';
}

function shotFor(file: any) {
  if (!file) return null;
  const key: any = Object.keys(SHOTS).find((k: any) => k.endsWith('/' + file));
  return key ? (SHOTS as any)[key] : `/docs/images/${file}`;
}

function Inline({ text }: any) {
  return <>{inlineTokens(text).map((tok: any, idx: any) =>
    tok.b ? (
      <strong key={idx}>{tok.b}</strong>
    ) : tok.code ? (
      <code key={idx}>{tok.code}</code>
    ) : (
      <React.Fragment key={idx}>{tok.t}</React.Fragment>
    ),
  )}</>;
}

export default function F220Window({ api, props }: WinWindowProps) {
  useLocale();
  const app: any = api && api.app;
  const initialGuide: any = useMemo(() => {
    if (props && props.guide && getGuideById(props.guide)) return props.guide;
    if (props && props.screen) {
      const hit: any = getGuideForScreen(props.screen);
      if (hit) return hit.guideId;
    }
    return (PLANNER_GUIDES as any)[0].id;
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
      const hit: any = getGuideForScreen(props.screen);
      if (hit) {
        setShowIndex(false);
        setActiveId(hit.guideId);
      } else {
        setShowIndex(true);
      }
    }
  }, [props]);

  const rawById: any = useMemo(() => {
    const out: any = {};
    for (const g of PLANNER_GUIDES) out[g.id] = mdFor(g.file);
    return out;
  }, []);

  const allHits: any = useMemo(() => searchPlannerGuides(query, rawById), [query, rawById]);
  const hits: any = useMemo(() => {
    if (query.trim() || kindFilter === 'all') return allHits;
    return allHits.filter((h: any) => h.guide.kind === kindFilter);
  }, [allHits, query, kindFilter]);
  const active: any = getGuideById(activeId) || (hits[0] && hits[0].guide) || (PLANNER_GUIDES as any)[0];
  const parsed: any = useMemo(() => parseGuideMarkdown(rawById[active.id]), [active.id, rawById]);
  const imgSrc: any = shotFor(active.screenshot);
  const fromScreen: any = props && props.fromScreen ? props.fromScreen : null;

  const openScreen: any = (fid: any) => {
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
      <aside className="f220-side" aria-label={tr('ws.ph.f220_side_aria')}>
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
          onChange={(e: any) => setQuery(e.target.value)}
          placeholder={tr('ws.ph.f220_search_ph')}
          aria-label={tr('ws.ph.f220_search_aria')}
          data-testid="f220-search"
        />
        <div className="f220-filters" role="group" aria-label={tr('ws.ph.f220_filter_aria')}>
          {[
            ['all', tr('ws.ph.f220_filter_all', { n: PLANNER_GUIDES.length })],
            ['task', tr('ws.ph.f220_filter_task', { n: TASK_GUIDES.length })],
            ['screen', tr('ws.ph.f220_filter_screen', { n: SECONDARY_SCREEN_GUIDES.length })],
          ].map(([k, label]: any) => (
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
            {tr('ws.ph.f220_count', { n: hits.length, total: PLANNER_GUIDES.length })}
          </span>
          {query ? (
            <button
              type="button"
              className="f220-chip"
              onClick={() => setQuery('')}
              data-testid="f220-clear"
            >
              {tr('ws.ph.f220_clear')}
            </button>
          ) : null}
        </div>
        <div className="f220-list" role="listbox" aria-label={tr('ws.ph.f220_list_aria')}>
          {hits.length ? (
            hits.map((h: any) => (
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
              {tr('ws.ph.f220_empty', { query })}
            </div>
          )}
        </div>
      </aside>

      {showIndex ? (
        <article className="f220-main" data-testid="f220-index">
          <header className="f220-head">
            <div>
              <h1 className="f220-title" data-testid="f220-title">
                {tr('ws.ph.f220_index_title')}
              </h1>
              {fromScreen ? (
                <p className="f220-index-note" data-testid="f220-index-note">
                  {tr('ws.ph.f220_index_note', { screen: fromScreen })}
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
                {tr('ws.ph.f220_open_portal')}
              </a>
            </div>
          </header>
          <div className="f220-index-grid">
            {hits.map((h: any) => (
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
              {tr('ws.ph.f220_all_guides')}
            </button>
            <a
              className="f220-link"
              href={active.docsUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="f220-docs-link"
            >
              {tr('ws.ph.f220_open_in_docs')}
            </a>
          </div>
        </header>

        <div className="f220-screens" data-testid="f220-screens">
          <span className="f220-screens-lbl">{tr('ws.ph.f220_screens_lbl')}</span>
          {active.screens.map((fid: any) => (
            <button
              key={fid}
              type="button"
              className={'f220-chip' + (fromScreen === fid ? ' hit' : '')}
              data-testid={'f220-screen-' + fid}
              onClick={() => openScreen(fid)}
              title={tr('ws.ph.f220_open_screen', { id: fid })}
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
          {parsed.blocks.map((b: any, idx: any) => {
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
                  {b.items.map((it: any, j: any) => (
                    <li key={j}>
                      <Inline text={it.text} />
                      {it.sub && it.sub.length ? (
                        <ul>
                          {it.sub.map((s: any, k: any) => (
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
                  {b.items.map((it: any, j: any) => (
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
                        {b.headers.map((h: any, j: any) => (
                          <th key={j}>
                            <Inline text={h} />
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {b.rows.map((r: any, j: any) => (
                        <tr key={j}>
                          {r.map((c: any, k: any) => (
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
