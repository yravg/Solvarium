// @ts-nocheck
// The "Why?" trace (F53): explains one start, finish or cost of an activity: the driving link, the controlling constraint, the calendar, the resource
// reason. A dumb renderer of the model from workspace/logic/whyTrace.js (explainWhy); drawn beside the Gantt when a date cell is clicked and inside the
// F53 window. Every number is the one the schedule on screen shows; nothing here calculates a second schedule.
import React from 'react';
import { tr } from '../i18n/index.js';

const mono = "var(--font-mono)";
const INK = '#171717', MUTED = '#6B6B6B', SOFT = '#636363', LINE = '#E5E5E5';
const WD = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const money = (v, cur = '') => { const s = v < 0 ? '-' : ''; v = Math.abs(v); return s + cur + (v >= 1e6 ? (v / 1e6).toFixed(2) + 'm' : v >= 1e4 ? Math.round(v / 1e3) + 'k' : String(Math.round(v * 100) / 100)); };

const Sec = ({ n, title, children, testid }) => (
  <section data-testid={testid} style={{ display: 'grid', gridTemplateColumns: '22px 1fr', gap: '2px 8px', padding: '9px 0', borderTop: '1px solid ' + LINE }}>
    <span style={{ fontFamily: mono, fontSize: 11, color: MUTED, paddingTop: 1 }}>{n}</span>
    <div style={{ minWidth: 0 }}>
      <div style={{ fontFamily: mono, fontSize: 10, letterSpacing: '.11em', fontWeight: 600, color: SOFT, marginBottom: 3 }}>{title}</div>
      <div style={{ fontSize: 12, lineHeight: 1.45, color: 'var(--text-2)' }}>{children}</div>
    </div>
  </section>
);

export default function WhyPanel({ model: m, fmt, currency = '', onField, onJump, onClose, onReports, onForensics, onGantt, onWindow, compact }) {
  if (!m) return <div data-testid="why-panel" style={{ padding: 14, fontSize: 12, color: MUTED }}>{tr('ws.f53.empty')}</div>;
  const dayName = (d) => tr('ws.f53.wd_' + WD[(((m.calendar.calendarDays0 || 0) + d) % 7 + 7) % 7]);
  const lastDay = Math.max(m.S, m.F - 1);
  const shown = m.field === 'finish' ? lastDay : m.S;
  const c = m.resource, rc = m.calendar;
  const lim = c && c.limit ? tr('ws.sb.delay_limit', { id: c.resource, d: c.delayH == null ? '' : Math.round(c.delayH / 24 * 10) / 10 }) : ''; // same wording as the Gantt delay column
  const day = (ms) => new Date(ms).toISOString().slice(0, 10);
  const reasonLabel = lim || (m.reason ? tr('ws.f53.r_' + m.reason) : tr('ws.f53.r_none'));
  const act = m.status === 'Complete' || m.status === 'Active';
  const cons = m.constraints || [];
  const verb = (l) => tr(l.type === 'SS' || l.type === 'SF' ? 'ws.f53.verb_start' : 'ws.f53.verb_finish');
  const fieldBtn = (f) => (
    <button key={f} type="button" className={'pill' + (m.field === f ? ' on' : '')} aria-pressed={m.field === f} data-testid={'why-field-' + f} onClick={() => onField && onField(f)}>{tr('ws.f53.field_' + f)}</button>
  );
  const chainChip = (n, i, arr) => (
    <React.Fragment key={n.id}>
      <button type="button" data-testid={'why-chain-' + n.id} onClick={() => onJump && onJump(n.id)} title={n.id}
        style={{ fontFamily: mono, fontSize: 10.5, padding: '1px 6px', borderRadius: 4, border: '1px solid ' + (n.id === m.id ? '#171717' : LINE), background: n.id === m.id ? '#171717' : '#FFFDF7', color: n.id === m.id ? '#F2F2F2' : INK, cursor: 'pointer' }}>{n.id}</button>
      {i < arr.length - 1 ? <span aria-hidden="true" style={{ color: n.via === 'resource' ? '#B4451F' : MUTED, fontSize: 11 }} title={tr('ws.f53.via_' + n.via)}>{n.via === 'resource' ? '⇢' : '→'}</span> : null}
    </React.Fragment>
  );

  return (
    <div data-testid="why-panel" data-field={m.field} data-id={m.id} data-reason={m.reason || ''} style={{ display: 'flex', flexDirection: 'column', minHeight: 0, color: INK }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: compact ? '10px 14px 6px' : '0 0 6px', flexWrap: 'wrap' }}>
        <span style={{ fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: SOFT }}>{tr('ws.f53.title').toUpperCase()}</span>
        <span className="seg" role="group" style={{ marginLeft: 4 }}>{['start', 'finish', 'cost'].map(fieldBtn)}</span>
        <span style={{ flex: 1 }} />
        {onWindow ? <button type="button" className="btn ghost sm" data-testid="why-window" onClick={onWindow} title={tr('ws.f53.open_window')}>⤢</button> : null}
        {onClose ? <button type="button" className="btn ghost sm" data-testid="why-close" onClick={onClose} aria-label={tr('ws.f53.close')}>×</button> : null}
      </div>
      <div style={{ padding: compact ? '0 14px 10px' : '0 0 10px', overflow: 'auto', minHeight: 0 }}>
        <div data-testid="why-header" style={{ fontSize: 12.5, color: INK }}><b style={{ fontFamily: mono }}>{m.id}</b> {m.name} · {tr('ws.f53.field_' + m.field)}{m.field === 'cost' ? '' : ' ' + fmt(shown)}</div>
        {m.field === 'cost' ? (
          <div data-testid="why-value" style={{ fontSize: 22, fontWeight: 700, margin: '2px 0 4px' }}>{m.cost.source === 'none' ? '—' : money(m.cost.total, currency)}</div>
        ) : (
          <>
            <div data-testid="why-value" style={{ fontSize: 22, fontWeight: 700, margin: '2px 0 2px' }}>{fmt(shown)}</div>
            <div data-testid="why-summary" style={{ fontSize: 12, color: SOFT, marginBottom: 6 }}>
              {tr('ws.f53.cpm_early', { date: fmt(m.early.S) })}
              {m.placedLaterWd > 0 ? ' · ' + tr('ws.f53.placed_later', { n: m.placedLaterWd }) : ''}
              {' · '}{tr('ws.f53.reason_is')} <b data-testid="why-reason" style={{ color: m.reason === 'resource' || m.reason === 'limit' ? '#B4451F' : INK }}>{reasonLabel}</b>
            </div>
          </>
        )}

        {m.field === 'cost' ? (
          <Sec n="1" title={tr('ws.f53.s_cost')} testid="why-cost">
            {m.cost.source === 'none' ? tr('ws.f53.cost_none') : m.cost.source === 'fixed' ? tr('ws.f53.cost_fixed', { amount: money(m.cost.fixed, currency) }) : (
              <>
                <table style={{ borderCollapse: 'collapse', width: '100%', fontFamily: mono, fontSize: 11 }}>
                  <thead><tr style={{ color: MUTED }}>{['res', 'units', 'days', 'rate', 'amount'].map(k => <th key={k} style={{ textAlign: k === 'res' ? 'left' : 'right', fontWeight: 500, padding: '2px 4px' }}>{tr('ws.f53.cost_' + k)}</th>)}</tr></thead>
                  <tbody>{m.cost.lines.map(l => (
                    <tr key={l.resource} data-testid={'why-cost-' + l.resource}><td style={{ padding: '2px 4px' }}>{l.name}</td><td style={{ textAlign: 'right', padding: '2px 4px' }}>{l.units}</td><td style={{ textAlign: 'right', padding: '2px 4px' }}>{l.days}</td><td style={{ textAlign: 'right', padding: '2px 4px' }}>{l.rate}</td><td style={{ textAlign: 'right', padding: '2px 4px' }}>{money(l.amount, currency)}</td></tr>))}
                  </tbody>
                </table>
                <div style={{ marginTop: 4 }}>{tr('ws.f53.cost_sum', { amount: money(m.cost.total, currency) })}</div>
                <div style={{ color: MUTED }}>{tr('ws.f53.cost_per_day', { amount: money(m.cost.lines.reduce((t, l) => t + l.units * l.rate, 0), currency) })}</div>
              </>
            )}
          </Sec>
        ) : null}

        {m.field !== 'cost' ? (
          <>
            <Sec n="1" title={tr('ws.f53.s_driver')} testid="why-driver">
              {act ? tr('ws.f53.driver_progress') : m.driver ? (
                <>
                  <div data-testid="why-driver-line"><b style={{ fontFamily: mono }}>{m.driver.id}</b> {m.driver.name} → <b style={{ fontFamily: mono }}>{m.id}</b> · {m.driver.type} {tr('ws.f53.lag')} {m.driver.lag}</div>
                  <div style={{ color: SOFT }}>{tr('ws.f53.driver_why', { pred: m.driver.id, verb: verb(m.driver), date: fmt(m.driver.type === 'SS' || m.driver.type === 'SF' ? m.links.find(l => l.id === m.driver.id).predS : Math.max(m.links.find(l => l.id === m.driver.id).predS, m.links.find(l => l.id === m.driver.id).predF - 1)), lag: m.driver.lag, prec: fmt(m.formula.precedence), tf: m.early.TF == null ? '' : ', ' + tr('ws.f53.tf_n', { n: m.early.TF }) })}</div>
                  {m.links.length > 1 ? (
                    <table data-testid="why-links" style={{ borderCollapse: 'collapse', fontFamily: mono, fontSize: 10.5, marginTop: 4 }}>
                      <tbody>{m.links.map(l => (
                        <tr key={l.id} data-testid={'why-link-' + l.id} data-drives={l.drives ? '1' : '0'} style={{ color: l.drives ? INK : MUTED }}>
                          <td style={{ padding: '1px 8px 1px 0' }}>{l.id}</td><td style={{ padding: '1px 8px 1px 0' }}>{l.type}{l.lag ? (l.lag > 0 ? '+' : '') + l.lag : ''}</td><td style={{ padding: '1px 8px 1px 0' }}>{fmt(l.implied)}</td><td>{l.drives ? tr('ws.f53.drives') : ''}</td>
                        </tr>))}
                      </tbody>
                    </table>) : null}
                </>
              ) : tr('ws.f53.no_driver')}
              {m.upstream.length > 1 ? (
                <div data-testid="why-chain" style={{ display: 'flex', flexWrap: 'wrap', gap: 3, alignItems: 'center', marginTop: 6 }}>
                  <span style={{ fontSize: 10.5, color: MUTED, marginRight: 2 }}>{tr('ws.f53.chain')}</span>{m.upstream.map(chainChip)}
                </div>) : null}
              {m.field === 'finish' ? <div style={{ marginTop: 4, color: SOFT }} data-testid="why-finish-note">{tr('ws.f53.finish_note', { dur: m.dur, start: fmt(m.S), finish: fmt(lastDay), cal: rc.name })}</div> : null}
            </Sec>

            <Sec n="2" title={tr('ws.f53.s_constraint')} testid="why-constraint">
              {cons.length === 0 ? tr('ws.f53.c_none', { id: m.id }) : cons.map((k, i) => (
                <div key={i} data-testid={'why-c-' + k.type} data-binding={k.binding ? '1' : '0'}>{tr('ws.f53.c_' + (k.effect === 'late' ? 'late' : k.effect === 'pushes' ? 'binding' : k.effect === 'pins-earlier' ? 'pins' : k.effect), { type: k.type, date: fmt(k.day), prec: fmt(m.formula.precedence) })}</div>))}
            </Sec>

            <Sec n="3" title={tr('ws.f53.s_calendar')} testid="why-calendar">
              <div data-testid="why-cal-line"><b style={{ fontFamily: mono }}>{rc.name}</b> · {tr('ws.f53.cal_week', { days: rc.workingDays })} · {tr('ws.f53.cal_shift', { h: rc.hoursPerDay })}</div>
              <div style={{ color: SOFT }}>
                {!rc.precedenceWorking && !act && m.placedLater === 0 && rc.precedenceDay !== m.S
                  ? tr('ws.f53.cal_off', { prec: fmt(rc.precedenceDay), weekday: dayName(rc.precedenceDay), date: fmt(m.S) })
                  : tr('ws.f53.cal_day', { date: fmt(m.field === 'finish' ? lastDay : m.S), weekday: dayName(m.field === 'finish' ? lastDay : m.S) })}
              </div>
              <div style={{ display: 'flex', gap: 2, marginTop: 4 }} aria-label={tr('ws.f53.cal_week', { days: rc.workingDays })}>
                {WD.map((w, i) => <span key={w} style={{ width: 22, textAlign: 'center', fontFamily: mono, fontSize: 9.5, padding: '1px 0', borderRadius: 3, background: rc.week[i] ? '#E6EFE7' : 'var(--card-2)', color: rc.week[i] ? 'var(--ok-ink)' : MUTED }}>{tr('ws.f53.wd_' + w)}</span>)}
              </div>
            </Sec>

            <Sec n="4" title={tr('ws.f53.s_resource')} testid="why-resource">
              {c && !c.spider ? (
                <>
                  <div data-testid="why-res-line">
                    {tr('ws.f53.res_busy', { res: c.resource, used: c.used, cap: c.cap, from: fmt(c.blockers.reduce((a, b) => Math.min(a, b.from), c.blockers[0].from)), to: fmt(Math.max(...c.blockers.map(b => b.to - 1))) })}
                    {' '}{c.blockers.map(b => tr('ws.f53.res_holds', { id: b.id, res: c.resource, u: b.units, cap: c.cap })).join(' · ')}.
                    {' '}{tr('ws.f53.res_needs', { id: m.id, res: c.resource, units: c.units, date: fmt(c.freeFrom) })}
                  </div>
                  <div data-testid="why-strip" style={{ display: 'flex', alignItems: 'flex-end', gap: 1, height: 34, marginTop: 5, background: 'var(--surface)', border: '1px solid ' + LINE, borderRadius: 5, padding: '2px 3px' }}>
                    {c.histogram.map(h => {
                      const px = 28 / Math.max(1, c.cap);
                      return (
                        <span key={h.day} data-day={h.day} title={fmt(h.day) + ' · ' + h.used + '/' + c.cap + (h.mine ? ' + ' + h.mine : '')} style={{ flex: 1, minWidth: 6, display: 'flex', flexDirection: 'column-reverse', height: 28, background: h.work ? 'transparent' : 'repeating-linear-gradient(45deg,#F0F0F0,#F0F0F0 3px,transparent 3px,transparent 6px)', position: 'relative' }}>
                          <i style={{ height: Math.min(28, h.used * px), background: 'var(--warn)', display: 'block' }} />
                          {h.mine ? <i style={{ height: Math.min(28, h.mine * px), background: '#3E7CB1', display: 'block' }} /> : null}
                        </span>);
                    })}
                  </div>
                  <div style={{ fontSize: 10.5, color: MUTED, marginTop: 2 }}>■ <span style={{ color: 'var(--warn-ink)' }}>{c.blockers.map(b => b.id).join(', ')}</span> · ■ <span style={{ color: '#3E7CB1' }}>{m.id}</span> · {tr('ws.f53.strip_cap', { res: c.resource, cap: c.cap })}</div>
                </>
              ) : c && c.limit ? (
                <div data-testid="why-res-line">{lim}{c.period && c.period.from != null ? ' · ' + day(c.period.from) + ' → ' + day(c.period.to) : ''}</div>
              ) : c && c.spider ? (
                <div data-testid="why-res-line">{tr('ws.f53.res_spider', { res: c.name, blocker: c.blockers[0] ? c.blockers[0].id : '', h: c.delayH == null ? '' : Math.round(c.delayH * 10) / 10 })}</div>
              ) : m.levelled ? tr('ws.f53.res_none') : tr('ws.f53.res_cpm')}
            </Sec>

            <div data-testid="why-formula" style={{ margin: '4px 0 6px', padding: '7px 10px', background: 'var(--card)', borderRadius: 6, fontFamily: mono, fontSize: 11.5 }}>
              {m.field === 'finish'
                ? tr('ws.f53.formula_finish', { start: fmt(m.S), dur: m.dur, finish: fmt(lastDay) })
                : m.resource ? tr('ws.f53.formula_res', { a: fmt(m.formula.precedence), b: fmt(m.formula.resource), c: fmt(m.S) })
                : m.formula.constraint != null ? tr('ws.f53.formula_cstr', { a: fmt(m.formula.precedence), b: fmt(m.formula.constraint), c: fmt(m.S) })
                : tr('ws.f53.formula_prec', { a: fmt(m.formula.precedence), c: fmt(m.S) })}
            </div>
          </>
        ) : null}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '6px 0 4px' }}>
          {onReports ? <button type="button" className="btn ghost sm" data-testid="why-go-reports" onClick={onReports}>{tr('ws.f53.go_reports')}</button> : null}
          {onForensics ? <button type="button" className="btn ghost sm" data-testid="why-go-forensics" onClick={onForensics}>{tr('ws.f53.go_forensics')}</button> : null}
          {onGantt ? <button type="button" className="btn ghost sm" data-testid="why-go-gantt" onClick={onGantt}>{tr('ws.f53.go_gantt')}</button> : null}
        </div>
        <div style={{ fontSize: 10.5, color: MUTED }} data-testid="why-note">{m.levelled ? tr('ws.f53.single_plan', { plan: m.planLabel }) : tr('ws.f53.single_cpm')}</div>
      </div>
    </div>
  );
}
