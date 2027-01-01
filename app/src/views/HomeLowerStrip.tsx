// HOD-005 (board HM19) lower strip; Accept is v.onAgentDecide, as ProposalCard.
import React from 'react';
import type { KeyboardEvent } from 'react';
import { tr } from '../i18n/index.js';
import { bestEffort } from '../util/safe.ts';
import { CATALOG } from '../projects/store.ts';
import { openDemoProject } from '../projects/demo.ts';
import { isDemoSandbox } from '../projects/account.ts';
import * as S from '../workspace/logic/homeStrip.ts';
import HomeRecent from './HomeRecent.tsx';

export interface HomeLowerStripProps {
  app: any;
  v: any;
  open: any;
  ask: (prompt: string) => void;
  onReview: () => void;
}

const TAB_KEY = 'solvarium.home.strip.v1:';
const readTab = (user: string): string => { try { return S.stripTab(localStorage.getItem(TAB_KEY + user)); } catch (e) { bestEffort('no storage: the strip opens on Recent schedules')(e); return 'recent'; } };
const saveTab = (user: string, t: string): void => { try { localStorage.setItem(TAB_KEY + user, t); } catch (e) { bestEffort('no storage: the strip tab lasts this visit only')(e); } };
const LABEL: Record<string, string> = { recent: 'ws.home.od.tab_recent', ms: 'ws.home.od.tab_ms', props: 'ws.home.od.tab_props', demos: 'ws.home.od.tab_demos' };

function isoOf(app: any): ((d: number) => string) | null {
  let day0: number | null = null;
  try { day0 = app.startUTC ? app.startUTC() : null; } catch (e) { bestEffort('no start date: milestone dates are left out')(e); }
  return day0 == null ? null : (d: number) => new Date(day0 + Math.max(0, d) * 86400000).toISOString().slice(0, 10);
}

export default function HomeLowerStrip({ app, v, open, ask, onReview }: HomeLowerStripProps) {
  const user: string = app.wsUser ? app.wsUser() : 'local';
  const [tab, setTab] = React.useState<string>(() => (isDemoSandbox() ? 'demos' : readTab(user)));
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const pick = (t: string, focus?: boolean) => { setTab(t); saveTab(user, t); if (focus && refs.current[t]) refs.current[t]?.focus(); };
  const project = open ? app.project : null, cpm = open ? (app.baseline || null) : null;
  const findings = open ? app.state.dcma : null, msgs = v.agMsgs || [];
  const ms: any[] = S.milestoneRows(project, cpm, isoOf(app));
  const health: any = S.healthRow(findings);
  const props: any[] = S.pendingProposals(msgs);
  const demos: any[] = S.demoRows(CATALOG);
  const counts: Record<string, number | null> = S.stripCounts({ recent: app.state.projRows, project, cpm, findings, msgs, catalog: CATALOG });
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = S.STRIP_TABS.indexOf(tab);
    const next = e.key === 'ArrowRight' ? (i + 1) % S.STRIP_TABS.length : e.key === 'ArrowLeft' ? (i + S.STRIP_TABS.length - 1) % S.STRIP_TABS.length : e.key === 'Home' ? 0 : e.key === 'End' ? S.STRIP_TABS.length - 1 : -1;
    if (next >= 0) { e.preventDefault(); pick(S.STRIP_TABS[next], true); }
  };
  const toGantt = () => app.setState({ tab: 'gantt', menu: null });
  return (
    <section className="home-sec home-strip" aria-label={tr('ws.home.od.strip')} data-testid="home-strip">
      <div className="home-strip-tabs" role="tablist" aria-label={tr('ws.home.od.strip') + ' ' + tr('ws.home.od.q_tabs')} onKeyDown={onKey}>
        {S.STRIP_TABS.map((t: string) => (
          <button key={t} type="button" role="tab" id={'home-strip-tab-' + t} aria-controls={'home-strip-panel-' + t} aria-selected={tab === t} tabIndex={tab === t ? 0 : -1}
            ref={(el) => { refs.current[t] = el; }} data-testid={'home-strip-tab-' + t} onClick={() => pick(t)}>
            {tr(LABEL[t])}{counts[t] ? <i className="home-strip-n" data-testid={'home-strip-n-' + t}>{counts[t]}</i> : null}
          </button>))}
      </div>
      <div role="tabpanel" id={'home-strip-panel-' + tab} aria-labelledby={'home-strip-tab-' + tab} data-testid={'home-strip-panel-' + tab}>
        {tab === 'recent' ? <HomeRecent app={app} bare /> : null}
        {tab === 'ms' ? (!project ? <p className="home-strip-em">{tr('ws.home.od.ms_open')}</p> : (
          <ul className="home-strip-ls">
            {ms.map((r) => (
              <li key={r.id} className="home-strip-item" data-testid={'home-ms-' + r.id} onClick={(e) => { if (e.target === e.currentTarget) toGantt(); }}><button type="button" className="home-strip-rw" onClick={toGantt}>
                <b>{r.name}</b><span className="home-strip-mu">{r.date}</span>
                {r.tf == null ? null : <i className={'home-strip-pill ' + (r.crit ? 'bad' : 'ok')}>{r.crit ? tr('ws.home.od.crit') + ' · ' : ''}{tr('ws.home.od.float', { n: r.tf })}</i>}
              </button></li>))}
            {!ms.length ? <li className="home-strip-em">{tr('ws.home.od.ms_none')}</li> : null}
            <li data-testid="home-ms-health">{health ? (
              <span className="home-strip-rw"><b>{tr('ws.home.od.health')}</b>
                <i className={'home-strip-pill ' + health.tone}>{tr('ws.home.od.health_counts', { pass: health.pass, warn: health.warn, fail: health.fail })}</i></span>
            ) : (
              <button type="button" className="home-lnk" data-testid="home-ms-health-run" onClick={() => ask(tr('ws.home.od.health_ask'))}>{tr('ws.home.od.health_run')}</button>
            )}</li>
          </ul>)) : null}
        {tab === 'props' ? (props.length ? (
          <ul className="home-strip-ls">
            {props.map((p) => (
              <li key={p.t} className="home-strip-rw" data-testid={'home-prop-' + p.t}>
                <b>{p.summary}</b><span className="home-strip-mu">{tr('ws.home.od.props_edits', { n: p.edits })}</span>
                <span className="home-strip-acts">
                  <button type="button" className="home-strip-btn" data-testid={'home-prop-review-' + p.t} onClick={onReview}>{tr('ws.home.od.review')}</button>
                  {p.dash ? null : <button type="button" className="home-strip-btn pri" data-testid={'home-prop-accept-' + p.t} disabled={!!v.agBusy} onClick={() => v.onAgentDecide && v.onAgentDecide(p.t, true)}>{tr('ws.home.od.accept')}</button>}
                </span>
              </li>))}
          </ul>) : <p className="home-strip-em" data-testid="home-props-none">{tr('ws.home.od.props_none')}</p>) : null}
        {tab === 'demos' ? (
          <ul className="home-strip-ls">
            {demos.map((d) => {
              const openDemo = () => openDemoProject(app, { key: d.key }).then((ok: boolean) => {
                if (ok) {
                  app.setState({ tab: isDemoSandbox() ? 'gantt' : 'dash', menu: null });
                  if (app.viewUrlWrite) app.viewUrlWrite(true);
                }
              });
              return (
                <li key={d.key} className="home-strip-item" data-testid={'home-demo-row-' + d.key} onClick={(e) => { if (e.target === e.currentTarget) openDemo(); }}>
                  <button type="button" className="home-strip-rw" title={d.desc} onClick={openDemo}>
                    <b>{d.name}</b><span className="home-strip-mu">{d.code}</span><i className="home-tag">{tr(d.shelf === 'demos' ? 'ws.home.od.demo' : 'ws.home.od.template')}</i>
                  </button>
                </li>
              );
            })}
          </ul>) : null}
      </div>
    </section>
  );
}
