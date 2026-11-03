import React from 'react';
import ParityBadge from '../projects/ParityBadge.jsx';
import { tr } from '../i18n/index.js';
import LazyBoundary from './LazyBoundary.jsx';
import Board from '../dashboard/Board.jsx';
import { useWsStrings } from '../workspace/strings.js';
import { KpiTile, Section, Skeleton, StatusPill } from '../design/ui';
import './dashboard.css';
const IndicatorsDash = React.lazy(() => import('./IndicatorsDash.jsx')); // the indicator maths loads with the tiles, not with the app

// Project dashboard (PlanLab-style overview): KPIs, health checks, critical
// path, milestones/phases, float distribution, resources, scenarios, updates.
// Dumb renderer of v.dash (built by App.dashVals).

const TONE = { pass: 'ok', warn: 'warn', fail: 'bad' };

function Bar({ pct, color, w }) {
  return <span className="dsh-track" style={w ? { width: w, flex: 'none' } : undefined}><i style={{ width: Math.min(100, Math.max(0, pct)) + '%', background: color }} /></span>;
}

function Empty({ text }) { return <div className="dsh-empty">{text}</div>; }

// One row of a list; a row that does something is a button, so the keyboard reaches it.
function Row({ onClick, title, active, children }) {
  return onClick
    ? <button type="button" className={'dsh-tr' + (active ? ' on' : '')} title={title} onClick={onClick}>{children}</button>
    : <div className="dsh-tr" title={title}>{children}</div>;
}

export default function DashboardTab({ v }) {
  useWsStrings(); // the indicator tiles read feature-window strings (ws.f52.*, a lazy chunk): load them here instead of waiting for a window to open
  const d = v.dash, [page, setPage] = React.useState('overview');
  if (!d) return null;
  const c = d.compose, b = d.board, known = c.state.pages.some(p => p.id === page) || b.boards.pages.some(p => p.id === page);
  const cur = known ? page : 'overview', zoom = { zoom: c.state.zoom / 100 };
  // the fixed overview (DSH-001 default); Edit on the Overview tab turns it into the editable "Project overview" board page, Reset brings this back
  const overview = (
      <div data-testid="dash-overview" className="dsh-over" style={zoom}>
        <div className="dsh-bar dsh-title">
          <h2>{d.title}</h2>
          <span className="m">{d.subtitle}</span>
          {d.spiderLine ? <span className="m" data-testid="dash-spider-line">{d.spiderLine}</span> : null}
          <span className="sp" />
          <span className="tag" style={{ background: d.statusBg, color: d.statusColor }}>{d.status}</span>
        </div>

        {/* the schedule tiles over the indicator tiles coloured by signals (F52); the grid places them, dashboard.css */}
        <div className="ui-kpis dsh-kpis" role="group" aria-label={tr('ws.f52.indicators')}>
          {d.cards.map(k => (
            <KpiTile key={k.key} testid={'dash-card-' + k.key} label={k.label} value={<span style={{ color: k.color }}>{k.value}</span>} unit={k.unit}
              note={k.action ? <>{k.sub} <button type="button" className="btn sm primary" onClick={k.action.onClick}>{k.action.label}</button></> : k.sub} onClick={k.action ? undefined : k.onClick} />
          ))}
          {d.indicators ? <LazyBoundary name="Indicators"><React.Suspense fallback={<Skeleton lines={2} label={tr('ws.f52.indicators')} />}><IndicatorsDash inputs={d.indicators} /></React.Suspense></LazyBoundary> : null}
        </div>

        <div className="dsh-cols dsh-r1">
          <div className="dsh-col">
            <Section testid="dash-health" title={tr('dashboardtab.health_checks')} meta={d.healthLine} actions={<>
              {v.parityBadge ? <ParityBadge {...v.parityBadge} testid="dash-parity" /> : null}
              <button type="button" className="btn sm" onClick={d.onRunChecks}>{d.healthRows.length ? tr('dashboardtab.re_run') : tr('dashboardtab.run_checks')}</button>
              {d.onReport ? <button type="button" className="btn sm" onClick={d.onReport}>{tr('dashboardtab.report')}</button> : null}
            </>}>
              {d.healthRows.length === 0 ? <Empty text={tr('dashboardtab.schedule_health_not_run_yet_run_checks')} /> : d.healthRows.map(r => (
                <Row key={r.key} title={r.message}>
                  <span className="dsh-mark"><StatusPill tone={TONE[r.status]} dot={false}>{r.status.toUpperCase()}</StatusPill></span>
                  <span className="n">{r.title}</span>
                  <span className="m">{r.count}</span>
                </Row>
              ))}
            </Section>
          </div>
          <div className="dsh-col">
            <Section testid="dash-critical" title={tr('dashboardtab.critical_path')} meta={d.critLine} actions={<button type="button" className="btn sm" onClick={d.onOpenGantt}>{tr('dashboardtab.gantt')}</button>}>
              {d.critRows.length === 0 ? <Empty text={tr('dashboardtab.no_zero_float_activities')} /> : d.critRows.map(r => (
                <Row key={r.key} onClick={r.onClick}>
                  <span className="dsh-crit">{r.id}</span>
                  <span className="n" title={r.name}>{r.name}</span>
                  <span className="m">{r.dates}</span>
                </Row>
              ))}
            </Section>
          </div>
          <div className="dsh-col">
            <Section testid="dash-milestones" title={d.msLabel}>
              {d.msRows.length === 0 ? <Empty text={tr('dashboardtab.no_milestones_or_wbs_phases')} /> : d.msRows.map(r => (
                <Row key={r.key} onClick={r.onClick}>
                  <i className="dsh-sq" style={{ background: r.color }} />
                  <span className="n" title={r.name}>{r.name}</span>
                  <span className="m">{r.date}</span>
                  <span className="m dsh-w34" style={{ color: r.tfColor }}>{r.tf}</span>
                </Row>
              ))}
            </Section>
            <Section testid="dash-float" title={tr('dashboardtab.float_distribution')}>
              <div className="dsh-float">
                {d.floatRows.map(r => (
                  <div key={r.key} className="dsh-fr">
                    <span className="m">{r.label}</span>
                    <Bar pct={r.pct} color={r.color} />
                    <span className="v">{r.count}</span>
                  </div>
                ))}
                {d.nearCrit && <div className="m dsh-near" data-testid="dash-near-crit">{d.nearCrit.text}</div>}
              </div>
            </Section>
          </div>
        </div>

        <div className="dsh-cols dsh-r2">
          <div className="dsh-col">
            <Section testid="dash-resources" title={tr('dashboardtab.resources')} meta={d.resLine}>
              {d.resRows.length === 0 ? <Empty text={tr('dashboardtab.no_resources_on_this_project')} /> : d.resRows.map(r => (
                <Row key={r.key}>
                  <i className="dsh-sq" style={{ background: r.color }} />
                  <span className="n" title={r.name}>{r.name}</span>
                  <Bar pct={r.utilPct} color={r.utilColor} w={90} />
                  <span className="m dsh-w34">{r.util}</span>
                  <span className="m dsh-w64" style={{ color: r.peakColor }}>{tr('dashboardtab.peak', { peak: r.peak, cap: r.cap })}</span>
                </Row>
              ))}
            </Section>
          </div>
          <div className="dsh-col">
            <Section testid="dash-scenarios" title={tr('dashboardtab.scenarios')} meta={d.scenLine} actions={<button type="button" className="btn sm" onClick={d.onOpenAgent}>{tr('dashboardtab.agent')}</button>}>
              {d.scenRows.length === 0 ? <Empty text={tr('dashboardtab.no_scenarios_yet_accept_an_agent')} /> : d.scenRows.map(r => (
                <Row key={r.key} onClick={r.onClick} active={r.active}>
                  <span className="m" style={{ color: r.active ? 'var(--ok-ink)' : 'var(--dim)' }} aria-hidden="true">{r.active ? '●' : '○'}</span>
                  <span className="n" title={r.name}>{r.name}</span>
                  <span className="m">{r.when}</span>
                </Row>
              ))}
            </Section>
          </div>
          <div className="dsh-col">
            <Section testid="dash-updates" title={tr('dashboardtab.updates')} meta={tr('dashboardtab.logged', { length: d.updates.length })}>
              {d.updates.length === 0 ? <Empty text={tr('dashboardtab.no_updates_yet')} /> : d.updates.map(u => (
                <div key={u.key} className="dsh-up">
                  <span className="k" style={{ color: u.color }}>{u.kind}</span>
                  <span className="t">{u.title}<span className="m" title={u.detail}>{u.detail}</span></span>
                  <span className="m">{u.time}</span>
                </div>
              ))}
            </Section>
          </div>
        </div>
      </div>);
  return (
    <div data-testid="dashboard" className="dsh">
      <Board b={b} c={c} page={cur} setPage={setPage} overview={overview} />
    </div>
  );
}
