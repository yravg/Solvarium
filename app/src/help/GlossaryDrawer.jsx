import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GLOSSARY_ENTRIES, GLOSSARY_DRAWER_EVENT } from './plannerGlossaryData.js';
import { searchGlossary } from './plannerGlossaryCore.js';
import { readPlannerOnboarding } from '../onboarding/plannerOnboarding.js';
import './glossary-drawer.css';

const TOOL_FILTERS = [
  { id: 'all', label: 'All tools' },
  { id: 'p6', label: 'Primavera P6' },
  { id: 'msp', label: 'MS Project' },
  { id: 'spider', label: 'Spider Project' },
];

function defaultToolFromRole() {
  try {
    const role = readPlannerOnboarding().role;
    if (role === 'p6' || role === 'msp' || role === 'spider') return role;
  } catch {
    /* ignore */
  }
  return 'all';
}

export default function GlossaryDrawer({ app }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [tool, setTool] = useState('all');
  const inputRef = useRef(null);

  useEffect(() => {
    const onEvent = (e) => {
      const d = (e && e.detail) || {};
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
    const onKey = (e) => {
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

  const matches = useMemo(() => searchGlossary(GLOSSARY_ENTRIES, { query, tool }), [query, tool]);

  const grouped = useMemo(() => {
    const map = new Map();
    for (const item of matches) {
      if (!map.has(item.section)) map.set(item.section, []);
      map.get(item.section).push(item);
    }
    return [...map.entries()];
  }, [matches]);

  if (!open) return null;

  const openScreen = (screenId) => {
    if (!app || !screenId) return;
    if (app.state && app.state.simple && app.state.simple.on && typeof app.setState === 'function') {
      app.setState(s => ({ simple: { ...(s.simple || {}), on: false } }));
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
        aria-label="Planner Glossary"
        data-testid="glossary-drawer"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="gl-head">
          <div className="gl-head-text">
            <h2 className="gl-title">Planner Glossary</h2>
            <div className="gl-sub">P6, MS Project &amp; Spider terms mapped to Solvarium screens</div>
          </div>
          <button
            type="button"
            className="gl-close"
            aria-label="Close glossary drawer"
            title="Close glossary (Esc)"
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
              placeholder="Search P6, MS Project, Spider term or F-number..."
              aria-label="Search glossary terms"
              data-testid="glossary-search"
            />
            {query ? (
              <button
                type="button"
                className="gl-clear"
                aria-label="Clear glossary search"
                title="Clear search"
                data-testid="glossary-clear"
                onClick={() => setQuery('')}
              >
                ×
              </button>
            ) : null}
          </div>
          <div className="gl-tools" role="tablist" aria-label="Filter by source tool">
            {TOOL_FILTERS.map(f => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={tool === f.id}
                className={'gl-tool-btn' + (tool === f.id ? ' on' : '')}
                data-testid={'glossary-tool-' + f.id}
                onClick={() => setTool(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="gl-count" data-testid="glossary-count">
            {matches.length} of {GLOSSARY_ENTRIES.length} terms
          </div>
        </div>

        <div className="gl-body" data-testid="glossary-list">
          {grouped.length === 0 ? (
            <div className="gl-empty" data-testid="glossary-empty">
              No glossary terms match "{query}". Try "Total Float", "Data Date", "Baseline", or "F18".
            </div>
          ) : (
            grouped.map(([section, items]) => (
              <section key={section} className="gl-sec">
                <h3 className="gl-sec-title">{section}</h3>
                {items.map(item => (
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
                            title={`Open ${sc.id} ${sc.label}`}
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
                        )
                      )}
                    </div>
                  </article>
                ))}
              </section>
            ))
          )}
        </div>

        <div className="gl-foot">
          <span>Tip: press Ctrl+K and type "glossary" anytime</span>
          <button
            type="button"
            className="gl-foot-btn"
            data-testid="glossary-open-f220"
            onClick={() => openScreen('F220')}
          >
            Open How-to Center (F220)
          </button>
        </div>
      </aside>
    </div>
  );
  return typeof document !== 'undefined' ? createPortal(node, document.body) : node;
}
