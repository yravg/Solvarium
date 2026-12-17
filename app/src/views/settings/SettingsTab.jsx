// Settings as a full page (chat-shell CH07-CH14, route #tab=settings; #tab=models opens it on AI Provider Accounts). Back to app, a search box
// (Ctrl + F) over every row, the grouped nav with its badges and the update dot, the scope bar, one page at a time. Absorbs the Models tab:
// its controls moved here with the same test ids and calls (providers.jsx, aiPages.jsx). Pattern after Orca's settings (MIT, @153d6d0),
// written for Solvarium; see NOTICE-ai-capabilities.md.
import React from 'react';
import { addStrings, tr, useLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/settings.json' with { type: 'json' };
import { navHistory } from '../../workspace/quick/QuickAccess.jsx';
import { NAV, PAGES, ROWS, AIC_SECTION_KEY, PAGE_KEY, SETTINGS_OPEN, startPage, searchSettings } from './model.js';
import { takePending } from './open.js';
import { useUpdates } from './updates.js';
import { Ic, Mk, PageHead } from './parts.jsx';
import { AccountsPage } from './providers.jsx';
import { useAiCap, ChatPage, AgentsPage, OrchPage, BenchPage, SolversListPage, ReadyPage, LabPage } from './aiPages.jsx';
import { GeneralPage, OnboardPage, IntegPage, TeamPage, BillingPage } from './setupPages.jsx';
import UpdatesPage from './UpdatesPage.jsx';
import './settings.css';
addStrings(strings);

const LEGACY_NAV = { agents: 'models-tab-agents', accounts: 'models-tab-conn', orch: 'models-tab-orch', bench: 'models-tab-bench', solvers: 'models-tab-solvers' }; // the Models tab's nav ids, kept
const WIDE = ['accounts', 'agents', 'orch'];
const OWN_HEAD = ['lab', 'bench', 'solvers', 'ready']; // the Skill Lab and Quality pages (views/skilllab, views/quality) draw their own title and column
const take = (k, keep) => { try { const v = sessionStorage.getItem(k); if (!keep) sessionStorage.removeItem(k); return v; } catch { return null; } };
const remember = (p) => { try { sessionStorage.setItem(PAGE_KEY, p); } catch (e) { bestEffort('blocked storage: Settings opens on General next time')(e); } };
// Back to app: the last screen in the view history that is not Settings (Home when there is none)
const backTab = () => { const l = navHistory.list(); for (let i = navHistory.index(); i >= 0; i--) { const e = l[i]; if (e && e.tab && e.tab !== 'settings' && e.tab !== 'models') return e.tab; } return 'home'; };

export default function SettingsTab({ v, app }) {
  useLocale();
  const ms = v.ms, chat = v.agChat, api = app.wsApi();
  const [pend] = React.useState(takePending); // the 'solv:settings-open' event that opened Settings, if any
  const [page, setPageRaw] = React.useState(() => { const aic = take(AIC_SECTION_KEY), pg = take(PAGE_KEY, true); return pend ? startPage({ tab: 'settings', page: pend.page }) : startPage({ tab: app.state.tab, aicSection: aic, page: pg }); });
  const [detail, setDetail] = React.useState(pend || {}); // what the opener asked for on that page (skillId, solver, focus)
  const [q, setQ] = React.useState(''), [hl, setHl] = React.useState(null);
  const search = React.useRef(null), main = React.useRef(null), back = React.useRef(backTab());
  const local = ms.providers.some(p => p.storedIn === 'server'), aic = useAiCap(local);
  const upd = useUpdates();
  const go = React.useCallback((p, row = null, d = {}) => { if (!PAGES.includes(p)) return; setPageRaw(p); remember(p); setHl(row); setDetail(d || {}); setQ(''); if (main.current) main.current.scrollTop = 0; }, []);
  const onOpen = React.useCallback((p, d) => go(p, null, d), [go]); // the Skill Lab and Quality pages' cross links
  React.useEffect(() => { const on = (e) => { const d = (e && e.detail) || {}; go(d.page, null, d); }; window.addEventListener(SETTINGS_OPEN, on); return () => window.removeEventListener(SETTINGS_OPEN, on); }, [go]);
  React.useEffect(() => { // Ctrl + F (Cmd + F) focuses the search box while Settings is open; the box's data-pin-combo keeps Find from taking the key
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'f' || e.key === 'F')) { e.preventDefault(); if (search.current) { search.current.focus(); search.current.select(); } } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  React.useEffect(() => { // a search pick scrolls its row into view and marks it
    if (!hl) return undefined;
    const el = main.current && main.current.querySelector('[data-srow="' + hl + '"]');
    if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center' });
    if (el) el.classList.add('s-hl');
    const t = setTimeout(() => setHl(null), 2600);
    return () => { clearTimeout(t); if (el) el.classList.remove('s-hl'); };
  }, [hl, page]);
  const res = searchSettings(q, ROWS, tr);
  const label = (p) => tr('ws.set.p_' + p);
  const props = { ms, chat, aic, local, app, api, go, onOpen, detail };
  const body = {
    chat: <ChatPage {...props} />, agents: <AgentsPage {...props} />, lab: <LabPage {...props} />, orch: <OrchPage {...props} />,
    bench: <BenchPage {...props} />, solvers: <SolversListPage {...props} />, ready: <ReadyPage {...props} />,
    general: <GeneralPage {...props} />, onboard: <OnboardPage {...props} />, integ: <IntegPage {...props} />, team: <TeamPage {...props} />,
    billing: <BillingPage {...props} />, updates: <UpdatesPage {...props} />,
  };
  return (
    <div className="s-win" data-testid="settings-page">
      <aside className="s-nav" aria-label={tr('ws.set.nav')}>
        <button type="button" className="s-back" data-testid="settings-back" onClick={() => app.setState({ tab: back.current, menu: null })}><Ic n="back" />{tr('ws.set.back')}</button>
        <div className={'s-srch' + (q ? ' on' : '')} data-pin-combo="Ctrl+F">
          <Ic n="search" s={14} />
          <input ref={search} type="search" value={q} placeholder={tr('ws.set.search')} aria-label={tr('ws.set.search')} aria-controls="s-main" data-testid="settings-search"
            onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ(''); } }} />
          <kbd className="s-kbd" aria-hidden="true">{q ? tr('ws.set.esc') : tr('ws.set.ctrl_f')}</kbd>
        </div>
        <nav className="s-nlist" aria-label={tr('ws.set.nav')} data-testid="aic-nav">
          {res && !res.pages.length ? <div className="s-nomatch" role="status" data-testid="settings-nomatch">{tr('ws.set.nomatch')}</div> : null}
          {NAV.map(g => {
            const items = g.items.filter(i => !res || res.pages.includes(i.id));
            if (!items.length) return null;
            return (
              <React.Fragment key={g.id}>
                <h2 className="s-ng" id={'s-ng-' + g.id}>{tr('ws.set.g_' + g.id)}</h2>
                <ul aria-labelledby={'s-ng-' + g.id}>
                  {items.map(i => (
                    <li key={i.id}>
                      <button type="button" className={'s-ni' + (i.id === page && !res ? ' on' : '')} aria-current={i.id === page && !res ? 'page' : undefined}
                        data-testid={LEGACY_NAV[i.id] || 'settings-nav-' + i.id} title={label(i.id)} onClick={() => go(i.id)}>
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
        <div className="s-scope" data-testid="settings-scope"><b>{tr('ws.set.scope')}</b><span className="s-scope-v">{tr('ws.set.personal')}</span><span>{res ? tr('ws.set.h_search') : tr('ws.set.h_' + page)}</span></div>
        <div className="s-scroll" id="s-main" ref={main}>
          {res ? <div className="s-col" key="search"><Results res={res} q={q} go={go} /></div>
            : OWN_HEAD.includes(page) ? <div key={page} data-testid={'settings-p-' + page}>{body[page]}</div>
            : page !== 'accounts' ? <div className={'s-col' + (WIDE.includes(page) ? ' wide' : '')} key={page}><PageHead title={label(page)} desc={tr('ws.set.d_' + page)} /><div data-testid={'settings-p-' + page}>{body[page]}</div></div> : null}
          {/* AI Provider Accounts stays mounted, as on the Models tab: text typed in a provider form survives a page change or a search */}
          <div className="s-col wide" hidden={page !== 'accounts' || !!res}><PageHead title={label('accounts')} desc={tr('ws.set.d_accounts')} /><div data-testid="settings-p-accounts"><AccountsPage {...props} /></div></div>
        </div>
      </div>
    </div>
  );
}

function Results({ res, q, go }) {
  const n = res.hits.reduce((s, h) => s + h.rows.length, 0);
  return (
    <div data-testid="settings-results">
      <h1 className="s-h">{tr('ws.set.results', { q: q.trim() })}</h1>
      <p className="s-d" role="status">{n ? tr('ws.set.results_n', { n, m: res.hits.length }) : tr('ws.set.nomatch')}</p>
      {res.hits.map(h => (
        <section key={h.page} className="s-card" aria-label={tr('ws.set.p_' + h.page)} data-testid={'settings-hits-' + h.page}>
          <div className="s-ch"><h2>{tr('ws.set.p_' + h.page)}</h2></div>
          {h.rows.map(r => (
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

import { bestEffort } from '../../util/safe.js';