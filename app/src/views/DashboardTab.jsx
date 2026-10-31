import React from 'react';
import ParityBadge from '../projects/ParityBadge.jsx';
import { tr } from '../i18n/index.js';
import LazyBoundary from './LazyBoundary.jsx';
import DashCompose, { PageBar } from './DashCompose.jsx';
import { useWsStrings } from '../workspace/strings.js';
const IndicatorsDash = React.lazy(() => import('./IndicatorsDash.jsx')); // the indicator maths loads with the tiles, not with the app

// Project dashboard (PlanLab-style overview): KPIs, health checks, critical
// path, milestones/phases, float distribution, resources, scenarios, updates.
// Dumb renderer of v.dash (built by App.dashVals).

const mono = "var(--font-mono)";
const card = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8, display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' };
const hd = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: 'var(--muted)', padding: '9px 12px', borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 8, flex: 'none' };
const body = { flex: 1, minHeight: 0, overflow: 'auto', padding: '6px 0' };
const row = { display: 'flex', alignItems: 'center', gap: 8, padding: '4px 12px', fontSize: 11.5, color: 'var(--text)', borderBottom: '1px solid var(--line)' };
const dim = { fontFamily: mono, fontSize: 10, color: 'var(--muted)' };
const btn = { fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 5, border: '1px solid var(--line-2)', background: 'transparent', color: 'var(--muted)', cursor: 'pointer' };
const STATUS = { pass: { bg: '#DCE8DD', color: 'var(--ok-ink)', icon: '✓' }, warn: { bg: '#F9EFD3', color: 'var(--warn-ink)', icon: '⚠' }, fail: { bg: '#F7E3DC', color: 'var(--bad-ink)', icon: '✗' } };

function Mark({ status }) {
  const c = STATUS[status] || { bg: '#EAE0CC', color: 'var(--muted)', icon: '?' };
  return <span style={{ fontFamily: mono, fontSize: 9, fontWeight: 700, padding: '1px 6px', borderRadius: 10, background: c.bg, color: c.color, flex: 'none', minWidth: 44, textAlign: 'center' }}>{c.icon} {status.toUpperCase()}</span>;
}

function Bar({ pct, color, w = 90 }) {
  return <span style={{ display: 'inline-block', width: w, height: 7, background: 'var(--track)', borderRadius: 4, overflow: 'hidden', flex: 'none' }}><span style={{ display: 'block', width: Math.min(100, Math.max(0, pct)) + '%', height: '100%', background: color }} /></span>;
}

function Empty({ text }) { return <div style={{ ...dim, padding: '10px 12px' }}>{text}</div>; }

export default function DashboardTab({ v }) {
  useWsStrings(); // the indicator tiles read feature-window strings (ws.f52.*, a lazy chunk): load them here instead of waiting for a window to open
  const d = v.dash, [page, setPage] = React.useState('overview');
  if (!d) return null;
  const c = d.compose, cur = c.state.pages.some(p => p.id === page) ? page : 'overview';
  return (
    <div data-testid="dashboard" style={{ height: '100%', overflow: 'auto', padding: '12px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <PageBar c={c} page={cur} setPage={setPage} />
      {cur !== 'overview' ? <div style={{ zoom: c.state.zoom / 100 }}><DashCompose c={c} page={cur} /></div> : null}
      {cur === 'overview' ? <div data-testid="dash-overview" style={{ display: 'flex', flexDirection: 'column', gap: 12, zoom: c.state.zoom / 100 }}>
      {/* title line */}
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flex: 'none' }}>
        <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--text)' }}>{d.title}</div>
        <div style={dim}>{d.subtitle}</div>
        {d.spiderLine ? <div style={dim} data-testid="dash-spider-line">{d.spiderLine}</div> : null}
        <div style={{ flex: 1 }} />
        <span className="tag" style={{ background: d.statusBg, color: d.statusColor, borderColor: 'transparent', fontWeight: 600 }}>{d.status}</span>
      </div>

      {/* KPI cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10, flex: 'none' }}>
        {d.cards.map(c => (
          <div key={c.key} className="kpi" data-testid={'dash-card-' + c.key} style={{ cursor: c.onClick ? 'pointer' : 'default' }} onClick={c.onClick}>
            <div className="k">{c.label}</div>
            <div className="v" style={{ color: c.color }}>{c.value}<small>{c.unit}</small></div>
            <div className="d" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{c.sub}</div>
            {c.action ? <button className="btn sm primary" style={{ marginTop: 5, padding: '3px 9px', fontSize: 11 }} onClick={(e) => { e.stopPropagation(); c.action.onClick(); }}>{c.action.label} ▸</button> : null}
          </div>
        ))}
      </div>

      {/* indicator tiles coloured by signals (F52) */}
      {d.indicators ? (
        <div style={{ flex: 'none' }}>
          <div style={{ ...dim, letterSpacing: '.13em', fontWeight: 600, color: 'var(--muted)', marginBottom: 6 }}>{tr('ws.f52.indicators')}</div>
          <LazyBoundary name="Indicators"><IndicatorsDash inputs={d.indicators} /></LazyBoundary>
        </div>
      ) : null}

      {/* row 2 */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr 1fr', gap: 12, minHeight: 260, height: 290, flex: 'none' }}>
        <div style={card} data-testid="dash-health">
          <div style={hd}>{tr('dashboardtab.health_checks')}{' '}<span style={{ ...dim, fontWeight: 400, letterSpacing: 0 }}>{d.healthLine}</span><div style={{ flex: 1 }} />
            {v.parityBadge ? <ParityBadge {...v.parityBadge} testid="dash-parity" /> : null}
            <button onClick={d.onRunChecks} style={btn}>{d.healthRows.length ? tr('dashboardtab.re_run') : tr('dashboardtab.run_checks')}</button>
            {d.onReport ? <button onClick={d.onReport} style={btn}>{tr('dashboardtab.report')}</button> : null}
          </div>
          <div style={body}>
            {d.healthRows.length === 0 ? <Empty text={tr('dashboardtab.schedule_health_not_run_yet_run_checks')} /> : d.healthRows.map(r => (
              <div key={r.key} style={row} title={r.message}>
                <Mark status={r.status} />
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</span>
                <span style={dim}>{r.count}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={card} data-testid="dash-critical">
          <div style={hd}>{tr('dashboardtab.critical_path')}{' '}<span style={{ ...dim, fontWeight: 400, letterSpacing: 0 }}>{d.critLine}</span><div style={{ flex: 1 }} /><button onClick={d.onOpenGantt} style={btn}>{tr('dashboardtab.gantt')}</button></div>
          <div style={body}>
            {d.critRows.length === 0 ? <Empty text={tr('dashboardtab.no_zero_float_activities')} /> : d.critRows.map(r => (
              <div key={r.key} style={{ ...row, cursor: 'pointer' }} onClick={r.onClick}>
                <span style={{ ...dim, color: 'var(--bad-ink)', fontWeight: 700, minWidth: 44 }}>{r.id}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                <span style={dim}>{r.dates}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
          <div style={{ ...card, flex: 1 }} data-testid="dash-milestones">
            <div style={hd}>{d.msLabel}</div>
            <div style={body}>
              {d.msRows.length === 0 ? <Empty text={tr('dashboardtab.no_milestones_or_wbs_phases')} /> : d.msRows.map(r => (
                <div key={r.key} style={{ ...row, cursor: r.onClick ? 'pointer' : 'default' }} onClick={r.onClick}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: r.color, flex: 'none' }} />
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                  <span style={dim}>{r.date}</span>
                  <span style={{ ...dim, color: r.tfColor, minWidth: 34, textAlign: 'right' }}>{r.tf}</span>
                </div>
              ))}
            </div>
          </div>
          <div style={{ ...card, flex: 'none' }} data-testid="dash-float">
            <div style={hd}>{tr('dashboardtab.float_distribution')}</div>
            <div style={{ padding: '6px 12px 8px', display: 'flex', flexDirection: 'column', gap: 3 }}>
              {d.floatRows.map(r => (
                <div key={r.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
                  <span style={{ ...dim, minWidth: 82 }}>{r.label}</span>
                  <Bar pct={r.pct} color={r.color} w={120} />
                  <span style={{ ...dim, color: 'var(--text)' }}>{r.count}</span>
                </div>
              ))}
              {d.nearCrit && <div style={{ ...dim, fontSize: 10.5 }} data-testid="dash-near-crit">{d.nearCrit.text}</div>}
            </div>
          </div>
        </div>
      </div>

      {/* row 3 */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.15fr 1fr 1fr', gap: 12, minHeight: 240, height: 280, flex: 'none' }}>
        <div style={card} data-testid="dash-resources">
          <div style={hd}>{tr('dashboardtab.resources')}{' '}<span style={{ ...dim, fontWeight: 400, letterSpacing: 0 }}>{d.resLine}</span></div>
          <div style={body}>
            {d.resRows.length === 0 ? <Empty text={tr('dashboardtab.no_resources_on_this_project')} /> : d.resRows.map(r => (
              <div key={r.key} style={row}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: r.color, flex: 'none' }} />
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                <Bar pct={r.utilPct} color={r.utilColor} />
                <span style={{ ...dim, minWidth: 34, textAlign: 'right' }}>{r.util}</span>
                <span style={{ ...dim, color: r.peakColor, minWidth: 64, textAlign: 'right' }}>{tr('dashboardtab.peak', { peak: r.peak, cap: r.cap })}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={card} data-testid="dash-scenarios">
          <div style={hd}>{tr('dashboardtab.scenarios')}{' '}<span style={{ ...dim, fontWeight: 400, letterSpacing: 0 }}>{d.scenLine}</span><div style={{ flex: 1 }} /><button onClick={d.onOpenAgent} style={btn}>{tr('dashboardtab.agent')}</button></div>
          <div style={body}>
            {d.scenRows.length === 0 ? <Empty text={tr('dashboardtab.no_scenarios_yet_accept_an_agent')} /> : d.scenRows.map(r => (
              <div key={r.key} style={{ ...row, cursor: 'pointer', background: r.active ? 'var(--card-2)' : 'transparent' }} onClick={r.onClick}>
                <span style={{ ...dim, color: r.active ? 'var(--ok-ink)' : 'var(--dim)', fontWeight: 700 }}>{r.active ? '●' : '○'}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
                <span style={dim}>{r.when}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={card} data-testid="dash-updates">
          <div style={hd}>{tr('dashboardtab.updates')}{' '}<span style={{ ...dim, fontWeight: 400, letterSpacing: 0 }}>{tr('dashboardtab.logged', { length: d.updates.length })}</span></div>
          <div style={body}>
            {d.updates.length === 0 ? <Empty text={tr('dashboardtab.no_updates_yet')} /> : d.updates.map(u => (
              <div key={u.key} style={{ ...row, alignItems: 'flex-start' }}>
                <span style={{ fontFamily: mono, fontSize: 9, fontWeight: 700, color: u.color, minWidth: 56 }}>{u.kind}</span>
                <span style={{ flex: 1, minWidth: 0 }}>{u.title}<div style={{ ...dim, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{u.detail}</div></span>
                <span style={dim}>{u.time}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      </div> : null}
    </div>
  );
}
