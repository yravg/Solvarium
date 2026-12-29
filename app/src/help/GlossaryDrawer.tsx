import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { createPortal } from 'react-dom';
import { tr, useLocale } from '../i18n/index.ts';
import { GLOSSARY_ENTRIES, GLOSSARY_DRAWER_EVENT } from './plannerGlossaryData.ts';
import type { GlossaryEntry } from './plannerGlossaryData.ts';
import { searchGlossary } from './plannerGlossaryCore.js';
import { readPlannerOnboarding } from '../onboarding/plannerOnboarding.ts';
import './glossary-drawer.css';

export type GlossaryToolFilter = 'all' | 'p6' | 'msp' | 'spider';

interface GlossaryDrawerEventDetail {
  open?: boolean;
  query?: string;
  tool?: GlossaryToolFilter;
}

export interface GlossaryDrawerApp {
  state?: { simple?: { on?: boolean; [key: string]: unknown } };
  setState?: (updater: (s: { simple?: { on?: boolean; [key: string]: unknown } }) => Record<string, unknown>) => void;
  wsOpen?: (screenId: string) => void;
}

export interface GlossaryDrawerProps {
  app?: GlossaryDrawerApp | null;
}

const TOOL_FILTERS: ReadonlyArray<{ id: GlossaryToolFilter; label: string }> = [
  { id: 'all', label: 'All tools' },
  { id: 'p6', label: 'Classic Layout' },
  { id: 'msp', label: 'MS Project' },
  { id: 'spider', label: 'SDPM Layout' },
];

function defaultToolFromRole(): GlossaryToolFilter {
  try {
    const role = (readPlannerOnboarding() as { role?: string }).role;
    if (role === 'p6' || role === 'msp' || role === 'spider') return role;
  } catch {
    /* ignore */
  }
  return 'all';
}

export default function GlossaryDrawer({ app }: GlossaryDrawerProps): ReactElement | null {
  useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [tool, setTool] = useState<GlossaryToolFilter>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onEvent = (e: Event): void => {
      const d = ((e as CustomEvent<GlossaryDrawerEventDetail>) && (e as CustomEvent<GlossaryDrawerEventDetail>).detail) || {};
      if (d.open === false) {
        setOpen(false);
        return;
      }
      setQuery(typeof d.query === 'string' ? d.query : '');
      setTool(d.tool || defaultToolFromRole());
      setOpen(true);
    };
    window.addEventListener(GLOSSARY_DRAWER_EVENT, onEvent);
    return () => window.removeEventListener(GLOSSARY_DRAWER_EVENT, onEvent);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      }
    }, 30);
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  const matches = useMemo(() => searchGlossary(GLOSSARY_ENTRIES, { query, tool }) as GlossaryEntry[], [query, tool]);

  const grouped = useMemo(() => {
    const map = new Map<string, GlossaryEntry[]>();
    for (const item of matches) {
      let bucket = map.get(item.section);
      if (!bucket) {
        bucket = [];
        map.set(item.section, bucket);
      }
      bucket.push(item);
    }
    return [...map.entries()];
  }, [matches]);

  if (!open) return null;

  const openScreen = (screenId: string): void => {
    if (!app || !screenId) return;
    if (app.state && app.state.simple && app.state.simple.on && typeof app.setState === 'function') {
      app.setState((s) => ({ simple: { ...(s.simple || {}), on: false } }));
    }
    if (typeof app.wsOpen === 'function') {
      app.wsOpen(screenId);
    }
    setOpen(false);
  };

  const node = (
    <div className="gl-backdrop" data-testid="glossary-backdrop" onClick={() => setOpen(false)}>
      <aside
        className="gl-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={tr('ws.ph.gloss_title')}
        data-testid="glossary-drawer"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="gl-head">
          <div className="gl-head-text">
            <h2 className="gl-title">{tr('ws.ph.gloss_title')}</h2>
            <div className="gl-sub">{tr('ws.ph.gloss_sub')}</div>
          </div>
          <button
            type="button"
            className="gl-close"
            aria-label={tr('ws.ph.gloss_close_aria')}
            title={tr('ws.ph.gloss_close_tip')}
            data-testid="glossary-close"
            onClick={() => setOpen(false)}
          >
            ×
          </button>
        </div>

        <div className="gl-controls">
          <div className="gl-search-wrap">
            <input
              ref={inputRef}
              type="search"
              className="gl-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr('ws.ph.gloss_search_ph')}
              aria-label={tr('ws.ph.gloss_search_aria')}
              data-testid="glossary-search"
            />
            {query ? (
              <button
                type="button"
                className="gl-clear"
                aria-label={tr('ws.ph.gloss_clear_aria')}
                title={tr('ws.ph.gloss_clear_tip')}
                data-testid="glossary-clear"
                onClick={() => setQuery('')}
              >
                ×
              </button>
            ) : null}
          </div>
          <div className="gl-tools" role="tablist" aria-label={tr('ws.ph.gloss_filter_aria')}>
            {TOOL_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={tool === f.id}
                className={'gl-tool-btn' + (tool === f.id ? ' on' : '')}
                data-testid={'glossary-tool-' + f.id}
                onClick={() => setTool(f.id)}
              >
                {f.id === 'all' ? tr('ws.ph.gloss_tool_all') : f.label}
              </button>
            ))}
          </div>
          <div className="gl-count" data-testid="glossary-count">
            {tr('ws.ph.gloss_count', { n: matches.length, total: GLOSSARY_ENTRIES.length })}
          </div>
        </div>

        <div className="gl-body" data-testid="glossary-list">
          {grouped.length === 0 ? (
            <div className="gl-empty" data-testid="glossary-empty">
              {tr('ws.ph.gloss_empty', { query })}
            </div>
          ) : (
            grouped.map(([section, items]) => (
              <section key={section} className="gl-sec">
                <h3 className="gl-sec-title">{section}</h3>
                {items.map((item) => (
                  <article key={item.id} className="gl-card" data-testid={'glossary-item-' + item.id}>
                    <div className="gl-concept">{item.concept}</div>
                    <div className="gl-terms">
                      {item.p6 && item.p6 !== '—' ? (
                        <span className="gl-term"><span className="gl-tool-tag">P6</span> {item.p6}</span>
                      ) : null}
                      {item.msp && item.msp !== '—' ? (
                        <span className="gl-term"><span className="gl-tool-tag">MSP</span> {item.msp}</span>
                      ) : null}
                      {item.spider && item.spider !== '—' ? (
                        <span className="gl-term"><span className="gl-tool-tag">Spider</span> {item.spider}</span>
                      ) : null}
                    </div>
                    <div className="gl-screens">
                      {item.screens.map((sc, idx) =>
                        sc.openable ? (
                          <button
                            key={sc.id + '-' + idx}
                            type="button"
                            className="gl-screen-btn"
                            title={tr('ws.ph.gloss_open_screen', { id: sc.id, label: sc.label })}
                            data-testid={`glossary-open-${sc.id}`}
                            onClick={() => openScreen(sc.id)}
                          >
                            <span className="gl-screen-id">{sc.id}</span>
                            <span>{sc.label}</span>
                          </button>
                        ) : (
                          <span key={idx} className="gl-screen-badge">
                            {sc.id ? <span className="gl-screen-id">{sc.id}</span> : null}
                            <span>{sc.label}</span>
                          </span>
                        ),
                      )}
                    </div>
                  </article>
                ))}
              </section>
            ))
          )}
        </div>

        <div className="gl-foot">
          <span>{tr('ws.ph.gloss_foot_tip')}</span>
          <button
            type="button"
            className="gl-foot-btn"
            data-testid="glossary-open-f220"
            onClick={() => openScreen('F220')}
          >
            {tr('ws.ph.gloss_open_f220')}
          </button>
        </div>
      </aside>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}
