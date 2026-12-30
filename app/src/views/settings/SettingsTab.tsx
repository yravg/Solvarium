// Consolidated Settings page (14 -> 9 pages, AHR30-AHR34): 5 AI & Agents (F215) tabs + 4 Quality & Workspace pages.
// Every legacy route (#tab=models, airl.aic.sec, old page ids) resolves cleanly via resolvePage().
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { addStrings, tr, useLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/settings.json' with { type: 'json' };
import { navHistory } from '../../workspace/quick/QuickAccess.jsx';
import { settingsReturn } from '../../workspace/quick/settingsReturn.ts';
import { NAV, ROWS, AIC_SECTION_KEY, PAGE_KEY, SETTINGS_OPEN, startPage, resolvePage, settingsDetail, searchSettings } from './model.ts';
import type { SettingsPageId, SettingsSearchResult } from './model.ts';
import { consumePending, takePending } from './open.ts';
import { useUpdates } from './updates.ts';
import { Ic, Mk, PageHead } from './parts.tsx';
import { AgentApplyModeCard, useAiCap, QualityPage, LabPage, MemoryPage } from './aiPages.tsx';
import type { SettingsApiLike, SettingsAppSessionsLike, SettingsDetail } from './aiPages.tsx';
import { GeneralPage, OnboardPage, IntegPage, TeamPage, BillingPage } from './setupPages.tsx';
import type { SetupPageApp } from './setupPages.tsx';
import UpdatesPage from './UpdatesPage.tsx';
import type { UpdatesPageApp } from './UpdatesPage.tsx';
import { F215Section } from '../../workspace/windows/F215Window.tsx';
import { bestEffort } from '../../util/safe.ts';
import './settings.css';
addStrings(strings);

export interface SettingsTabViewModel {
  ms: {
    providers: Array<{ storedIn?: string; [key: string]: unknown }>;
    applyMode?: string;
    onApplyMode?: (mode: string) => void;
    [key: string]: unknown;
  };
  agChat?: unknown;
}

export interface SettingsTabApp extends SetupPageApp, UpdatesPageApp, SettingsAppSessionsLike {
  state: { tab?: string; [key: string]: unknown };
  wsApi: () => SettingsApiLike;
}

export interface SettingsTabProps {
  v: SettingsTabViewModel;
  app: SettingsTabApp;
}

const LEGACY_NAV: Partial<Record<SettingsPageId, string>> = { models: 'models-tab-conn', quality: 'models-tab-bench' };
const WIDE: readonly SettingsPageId[] = ['models', 'capabilities', 'memory', 'permissions', 'developers', 'quality', 'team'];
const OVERLAY_SEL = '.wq-find, .wq-scrim, .wq-cm, .wq-mt, .ph-btn, .ph-tabs, .ph-scrim, .ws-layer';

const take = (k: string, keep?: boolean): string | null => {
  try {
    const v = sessionStorage.getItem(k);
    if (!keep) sessionStorage.removeItem(k);
    return v;
  } catch {
    return null;
  }
};

const readPage = (): string | null => {
  const s = take(PAGE_KEY, true);
  if (s) return s;
  try {
    return localStorage.getItem(PAGE_KEY);
  } catch {
    return null;
  }
};

const remember = (p: SettingsPageId): void => {
  try {
    sessionStorage.setItem(PAGE_KEY, p);
  } catch (e) {
    bestEffort('blocked sessionStorage: Settings page falls back to localStorage')(e);
  }
  try {
    localStorage.setItem(PAGE_KEY, p);
  } catch (e) {
    bestEffort('blocked localStorage: Settings opens on General next time')(e);
  }
};

const backTab = (): string => {
  const l = navHistory.list() as Array<{ tab?: string } | undefined>;
  for (let i = navHistory.index() as number; i >= 0; i--) {
    const e = l[i];
    if (e && e.tab && e.tab !== 'settings' && e.tab !== 'models') return e.tab;
  }
  return 'home';
};

export default function SettingsTab({ v, app }: SettingsTabProps): ReactElement {
  useLocale();
  const ms = v.ms;
  const chat = v.agChat;
  const api = app.wsApi();
  const [pend] = useState<SettingsDetail | null>(() => takePending() as SettingsDetail | null);
  const [page, setPageRaw] = useState<SettingsPageId>(() => {
    const aic = take(AIC_SECTION_KEY);
    const pg = readPage();
    return pend ? startPage({ tab: 'settings', page: pend.page }) : startPage({ tab: app.state.tab, aicSection: aic, page: pg });
  });
  const [detail, setDetail] = useState<SettingsDetail>(pend || {});
  useEffect(() => { consumePending(pend); }, [pend]);
  const [q, setQ] = useState('');
  const [hl, setHl] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const main = useRef<HTMLDivElement>(null);
  const back = useRef<string>(settingsReturn(app) ?? backTab());
  const local = ms.providers.some((p) => p.storedIn === 'server');
  const aic = useAiCap(local);
  const upd = useUpdates();

  const closeSettings = useCallback(() => {
    app.setState({ tab: back.current, menu: null });
  }, [app]);

  const go = useCallback((raw: string | null | undefined, row: string | null = null, d: SettingsDetail = {}) => {
    const p = resolvePage(raw);
    if (!p) return;
    const nextDetail = settingsDetail(raw, d || {});
    setPageRaw(p);
    remember(p);
    setHl(row);
    setDetail(nextDetail);
    setQ('');
    setNavOpen(false);
    if (main.current) main.current.scrollTop = 0;
  }, []);

  const onOpen = useCallback((p: string, d?: SettingsDetail) => go(p, null, d), [go]);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    document.documentElement.dataset.settingsOpen = '1';
    const hidden = Array.from(document.querySelectorAll<HTMLElement>(OVERLAY_SEL)).filter((el) => !el.inert);
    hidden.forEach((el) => {
      el.inert = true;
    });
    if (frameRef.current) frameRef.current.focus({ preventScroll: true });
    return () => {
      delete document.documentElement.dataset.settingsOpen;
      hidden.forEach((el) => {
        el.inert = false;
      });
      if (prev && prev.isConnected && typeof prev.focus === 'function') prev.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const on = (e: Event): void => {
      const d = ((e as CustomEvent<SettingsDetail>) && (e as CustomEvent<SettingsDetail>).detail) || {};
      go(d.page, null, d);
    };
    window.addEventListener(SETTINGS_OPEN, on);
    return () => window.removeEventListener(SETTINGS_OPEN, on);
  }, [go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        if (window.innerWidth <= 780) setNavOpen(true);
        if (search.current) {
          search.current.focus();
          search.current.select();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('.s-dialog-scrim, [data-testid="cbill-wallet"], [role="dialog"]:not([data-testid="settings-window"])')) return;
      if (q) {
        e.preventDefault();
        setQ('');
        return;
      }
      if (navOpen && window.innerWidth <= 780) {
        e.preventDefault();
        setNavOpen(false);
        return;
      }
      e.preventDefault();
      closeSettings();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [q, navOpen, closeSettings]);

  useEffect(() => {
    if (!hl) return undefined;
    const el = main.current && main.current.querySelector('[data-srow="' + hl + '"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
    if (el) el.classList.add('s-hl');
    const t = setTimeout(() => setHl(null), 2600);
    return () => {
      clearTimeout(t);
      if (el) el.classList.remove('s-hl');
    };
  }, [hl, page]);

  const res = searchSettings(q, ROWS, tr);
  const resCount = res ? res.hits.reduce((s, h) => s + h.rows.length, 0) : 0;
  const label = (p: SettingsPageId): string => tr('ws.set.p_' + p);
  const props = { ms, chat, aic, local, app, api, go, onOpen, detail };
  const body: Record<SettingsPageId, ReactElement> = {
    models: <div className="s-stack"><F215Section tab="models" {...props} /><AgentApplyModeCard ms={ms} /></div>,
    capabilities: detail && detail.showLab
      ? <LabPage {...props} />
      : <div className="s-stack"><F215Section tab="capabilities" {...props} /><IntegPage {...props} /></div>,
    memory: <MemoryPage {...props} />,
    permissions: <F215Section tab="permissions" {...props} />,
    developers: <F215Section tab="developers" {...props} />,
    quality: <QualityPage {...props} />,
    general: <div className="s-stack"><GeneralPage {...props} /><OnboardPage {...props} /></div>,
    team: <div className="s-stack"><TeamPage {...props} /><BillingPage {...props} /></div>,
    updates: <UpdatesPage {...props} />,
  };

  return (
    <div className="s-win" data-testid="settings-page" data-feature="AHR33" onMouseDown={(e) => { if (e.target === e.currentTarget) closeSettings(); }}>
      <div ref={frameRef} className="s-frame" role="dialog" aria-modal="true" aria-label={tr('ws.set.title')} tabIndex={-1} data-testid="settings-window">
        <header className="s-titlebar" data-testid="settings-titlebar">
          <button type="button" className="s-nav-toggle" data-testid="settings-nav-toggle" aria-expanded={navOpen ? 'true' : 'false'} aria-controls="s-sidebar" aria-label={tr('ws.set.toggle_nav')} onClick={() => setNavOpen((o) => !o)}>
            <Ic n="menu" s={16} />
          </button>
          <button type="button" className="s-back" data-testid="settings-back" onClick={closeSettings}><Ic n="back" s={15} /><span>{tr('ws.set.back')}</span></button>
          <span className="s-tb-sep" aria-hidden="true" />
          <div className="s-tb-title">
            <span className="s-tb-emblem" aria-hidden="true"><Ic n="sliders" s={14} /></span>
            <span className="s-tb-app">{tr('ws.set.title')}</span>
            <span className="s-tb-crumb" aria-hidden="true">/</span>
            <span className="s-tb-sec">{res ? tr('ws.set.results', { q: q.trim() }) : label(page)}</span>
          </div>
          <span className="s-sp" />
          <button type="button" className="s-close" data-testid="settings-close" aria-label={tr('ws.set.close_window')} title={tr('ws.set.close_window')} onClick={closeSettings}>
            <Ic n="x" s={15} />
          </button>
        </header>
        <div className="s-body">
          {navOpen ? <div className="s-nav-scrim" data-testid="settings-nav-scrim" aria-hidden="true" onClick={() => setNavOpen(false)} /> : null}
          <aside id="s-sidebar" className={'s-nav' + (navOpen ? ' open' : '')} aria-label={tr('ws.set.nav')}>
            <div className={'s-srch' + (q ? ' on' : '')} data-pin-combo="Ctrl+F">
              <Ic n="search" s={14} />
              <input
                ref={search}
                type="search"
                value={q}
                placeholder={tr('ws.set.search')}
                aria-label={tr('ws.set.search')}
                aria-controls="s-main"
                data-testid="settings-search"
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && q) {
                    e.preventDefault();
                    e.stopPropagation();
                    setQ('');
                  }
                }}
              />
              {q ? (
                <button
                  type="button"
                  className="s-srch-clr"
                  data-testid="settings-search-clear"
                  aria-label={tr('ws.set.search_clear')}
                  title={tr('ws.set.search_clear')}
                  onClick={() => {
                    setQ('');
                    if (search.current) search.current.focus();
                  }}
                >
                  <Ic n="x" s={12} />
                </button>
              ) : null}
              <kbd className="s-kbd" aria-hidden="true">{q ? tr('ws.set.esc') : tr('ws.set.ctrl_f')}</kbd>
            </div>
            {res ? (
              <div className="s-srch-meta" role="status" aria-live="polite" data-testid="settings-search-count">
                {resCount === 1 ? tr('ws.set.search_count_one') : tr('ws.set.search_count', { n: resCount })}
              </div>
            ) : null}
            <nav className="s-nlist" aria-label={tr('ws.set.nav')} data-testid="aic-nav" data-settings-pages={NAV.reduce((s, g) => s + g.items.length, 0)}>
              {res && !res.pages.length ? <div className="s-nomatch" role="status" data-testid="settings-nomatch">{tr('ws.set.nomatch')}</div> : null}
              {NAV.map((g) => {
                const items = g.items.filter((i) => !res || res.pages.includes(i.id));
                if (!items.length) return null;
                return (
                  <React.Fragment key={g.id}>
                    <h2 className="s-ng" id={'s-ng-' + g.id}>{tr('ws.set.g_' + g.id)}</h2>
                    <ul aria-labelledby={'s-ng-' + g.id} data-settings-group={g.id}>
                      {items.map((i) => (
                        <li key={i.id}>
                          <button
                            type="button"
                            className={'s-ni' + (i.id === page && !res ? ' on' : '')}
                            aria-current={i.id === page && !res ? 'page' : undefined}
                            data-testid={LEGACY_NAV[i.id] || 'settings-nav-' + i.id}
                            title={label(i.id)}
                            onClick={() => go(i.id)}
                          >
                            <Ic n={i.icon} /><span><Mk text={label(i.id)} q={q} /></span>
                            {i.badge ? <span className="s-bd">{tr('ws.set.badge_' + i.badge)}</span> : null}
                            {i.id === 'updates' && upd.u.dot ? <span className="s-dot-u" role="img" aria-label={tr('ws.set.upd_dot')} data-testid="settings-update-dot" /> : null}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </React.Fragment>
                );
              })}
            </nav>
          </aside>
          <div className="s-main" data-testid="models-tab">
            <div className="s-scroll" id="s-main" ref={main}>
              {res ? (
                <div className="s-col" key="search">
                  <div className="s-scope" data-testid="settings-scope" aria-label={tr('ws.set.scope')}><span className="s-scope-pills"><span className="s-scope-v">{tr('ws.set.personal')}</span></span><span className="s-scope-hint">{tr('ws.set.h_search')}</span></div>
                  <Results res={res} q={q} go={go} />
                </div>
              ) : (
                <div className={'s-col' + (WIDE.includes(page) ? ' wide' : '')} key={page}>
                  <div className="s-scope" data-testid="settings-scope" aria-label={tr('ws.set.scope')}><span className="s-scope-pills"><span className="s-scope-v">{tr('ws.set.personal')}</span></span><span className="s-scope-hint">{tr('ws.set.h_' + page)}</span></div>
                  <PageHead title={label(page)} desc={tr('ws.set.d_' + page)} />
                  <div data-testid={'settings-p-' + page}>{body[page]}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Results({ res, q, go }: { res: SettingsSearchResult; q: string; go: (page: SettingsPageId, row?: string | null) => void }): ReactElement {
  const n = res.hits.reduce((s, h) => s + h.rows.length, 0);
  return (
    <div data-testid="settings-results">
      <h1 className="s-h">{tr('ws.set.results', { q: q.trim() })}</h1>
      <p className="s-d" role="status">{n ? tr('ws.set.results_n', { n, m: res.hits.length }) : tr('ws.set.nomatch')}</p>
      {res.hits.map((h) => (
        <section key={h.page} className="s-card" aria-label={tr('ws.set.p_' + h.page)} data-testid={'settings-hits-' + h.page}>
          <div className="s-ch"><h2>{tr('ws.set.p_' + h.page)}</h2></div>
          {h.rows.map((r) => (
            <div key={r.id} className="s-r">
              <div className="s-rt"><b><Mk text={tr(r.k)} q={q} /></b>{r.d ? <span><Mk text={tr(r.d)} q={q} /></span> : null}</div>
              <div className="s-rc"><button type="button" className="s-bt sm" data-testid={'settings-hit-' + r.id} aria-label={tr('ws.set.open') + ' ' + tr(r.k)} onClick={() => go(h.page, r.id)}>{tr('ws.set.open')}</button></div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
