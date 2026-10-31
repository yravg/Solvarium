import { tr } from '../i18n/index.js';
import React from 'react';
import sx from '../util/sx.js';
import ParityBadge from '../projects/ParityBadge.jsx';
import DcmaDrill from './DcmaDrill.jsx';
import TranslationCoverage from './TranslationCoverage.jsx';
import Benchmark from './analysis/quality/Benchmark.jsx';
import HelpDot from '../help/HelpDot.jsx';
import { SpiderParityCard } from './SpiderBits.jsx';
import AskButton from '../community/AskButton.jsx';

const mono = "var(--font-mono)";
const card = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: 'var(--muted)' };

// Traffic-light badge
function StatusBadge({ status }) {
  const cfg = {
    pass: { bg: '#DCE8DD', color: 'var(--ok-ink)', icon: '✓' },
    warn: { bg: '#F9EFD3', color: 'var(--warn-ink)', icon: '⚠' },
    fail: { bg: '#F7E3DC', color: 'var(--bad-ink)', icon: '✗' },
    'n/a': { bg: '#EAE0CC', color: 'var(--muted)', icon: '–' },
  }[status] || { bg: '#EAE0CC', color: 'var(--muted)', icon: '?' };
  return (
    <span style={{ fontFamily: mono, fontSize: 9, fontWeight: 700, padding: '2px 7px', borderRadius: 10,
      background: cfg.bg, color: cfg.color, border: '1px solid ' + cfg.color + '44', flex: 'none' }}>
      {cfg.icon} {status.toUpperCase()}
    </span>
  );
}

// Health score badge
function HealthScore({ score }) {
  if (score == null) return null;
  const color = score >= 80 ? 'var(--ok-ink)' : score >= 50 ? '#C88A2D' : '#D9482B';
  const bg = score >= 80 ? '#DCE8DD' : score >= 50 ? '#F9EFD3' : '#F7E3DC';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ width: 44, height: 44, borderRadius: '50%', background: bg, border: '2px solid ' + color,
        display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
        <span style={{ fontFamily: mono, fontSize: 13, fontWeight: 700, color }}>{score}</span>
      </div>
      <div>
        <div style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.12em', color: 'var(--muted)' }}>HEALTH SCORE</div>
        <div style={{ fontFamily: mono, fontSize: 10, color, fontWeight: 700 }}>
          {score >= 80 ? 'Good' : score >= 50 ? 'Fair — review warnings' : 'Poor — action required'}
        </div>
      </div>
    </div>
  );
}

// T-23-12 · Logic integrity panel: one row per guard (count + Pass / Warning / Blocked); a loop gets a red banner
// naming it in order; every activity named is a link to the Gantt
const GUARD_TONE = { Pass: 'pass', Warning: 'warn', Blocked: 'fail' };
function ActLink({ id, name, v }) {
  return <button type="button" onClick={() => v.onGuardPick(id)} title={tr('validation.open_in_gantt', { id })} data-act={id}
    style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', textDecoration: 'underline', cursor: 'pointer' }}>{name ? id + ' ' + name : id}</button>;
}
function LogicIntegrity({ v }) {
  const lp = v.vLoop;
  return (
    <div style={card} data-testid="logic-integrity">
      <div style={{ padding: '10px 14px 7px', borderBottom: '1px solid var(--line)' }}><span style={secLbl}>{tr('validation.logic_integrity')}</span></div>
      {lp ? <div style={{ margin: '8px 14px 0', padding: '8px 12px', borderRadius: 6, background: 'var(--bad-soft)', border: '1px solid var(--bad)', color: 'var(--bad-ink)', fontSize: 11.5 }} data-testid="loop-banner">
        <b>{tr('validation.loop_banner')}</b>{' '}
        {[...lp, lp[0]].map((a, i) => <React.Fragment key={i}>{i ? ' → ' : ''}<ActLink id={a.id} name={a.name} v={v} /></React.Fragment>)}
      </div> : null}
      <div style={{ padding: '6px 14px 10px' }}>
        {v.vGuards.map(r => (
          <div key={r.guard} data-testid={'guard-' + r.guard} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5, padding: '4px 0', borderBottom: '1px dotted var(--line)' }}>
            <span style={{ flex: '0 0 190px', color: 'var(--text-2)' }}>{tr('validation.guard_' + r.guard)}</span>
            <b style={{ fontFamily: mono, flex: '0 0 36px', textAlign: 'right' }}>{r.n}</b>
            <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 700, color: { pass: 'var(--ok-ink)', warn: '#C88A2D', fail: '#D9482B' }[GUARD_TONE[r.status]] }} data-status={r.status}>{tr('validation.status_' + r.status)}</span>
            <span style={{ fontFamily: mono, fontSize: 10, color: 'var(--muted)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {r.ids.slice(0, 8).map((id, i) => <React.Fragment key={id}>{i ? ', ' : ''}<ActLink id={id} v={v} /></React.Fragment>)}{r.ids.length > 8 ? ' +' + (r.ids.length - 8) : ''}
            </span>
          </div>
        ))}
      </div>
    </div>);
}

export default function ValidationTab({ v, ctx }) {
  return (
    <div style={{ height: '100%', display: 'grid', gridTemplateColumns: '1.15fr .85fr', gap: 12, padding: '12px 18px', minHeight: 0 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto' }}>
        {/* UX-07 (strict review 2026-10-05): Validation opens on the schedule check (DCMA 14-point + the active health set); the engine
            self-tests and the method note are diagnostics, folded below */}
        <div style={{ fontSize: 11.5, color: 'var(--muted)' }} data-testid="valid-lead">{tr('ws.rvux.valid_dcma')}</div>
        <div style={{ ...card, flex: 'none' }} data-testid="valid-health">
          <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid var(--line)' }}>
            <span style={secLbl}>SCHEDULE HEALTH</span>
            <HelpDot to="dcma#score" />
            {v.vDcmaSet ? <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }} data-testid="health-set">{tr('validation.health_set', { name: v.vDcmaSet })}</span> : null}
            <span style={{ fontSize: 11.5, color: v.vDcmaColor }}>{v.vDcmaSummary}</span>
            <div style={{ flex: 1 }} />
            {v.vDcmaHas ? <AskButton from="dcma" info={{ score: v.vDcmaScore, summary: v.vDcmaSummary }} /> : null}
            {v.vDcmaHas && v.onExportHealthReport ? (
              <button onClick={v.onExportHealthReport} className="btn sm ghost" data-testid="dcma-report-md">↓ Report .md</button>
            ) : null}
            {v.vDcmaHas && v.onExportHealthCsv ? <button onClick={v.onExportHealthCsv} className="btn sm ghost" data-testid="dcma-items-csv">{tr('validation.dcma_items_csv')}</button> : null}
            {v.onOpenScorecard ? <button onClick={v.onOpenScorecard} data-testid="validation-open-scorecard" className="btn sm ghost">{tr('import.open_scorecard')}</button> : null}
            <button onClick={v.onRunDcma} className="btn sm ink">{v.vDcmaHas ? 'Re-run' : 'Run checks'}</button>
          </div>
          {v.vLoop ? (
            <div style={{ padding: '10px 14px', fontSize: 12, fontWeight: 600, color: 'var(--bad-ink)' }} data-testid="dcma-not-scored">{tr('validation.not_scored_loop')}</div>
          ) : v.vDcmaHas ? (
            <div style={{ padding: '6px 14px 10px' }}>
              {v.vDcmaScore != null ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '8px 0 10px', borderBottom: '1px solid var(--line)', marginBottom: 6 }}>
                  <HealthScore score={v.vDcmaScore} />
                  {v.parityBadge ? <ParityBadge {...v.parityBadge} testid="dcma-parity" /> : null}
                  <div style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)', lineHeight: 1.6 }}>
                    {tr('validation.health_formula')}<br />
                    {v.vDcmaRows.length} checks · {v.vDcmaRows.filter(r => r.mark === 'PASS').length} pass · {v.vDcmaRows.filter(r => r.mark === 'WARN').length} warn · {v.vDcmaRows.filter(r => r.mark === 'FAIL').length} fail{' · ' + tr('validation.na_count', { n: v.vDcmaRows.filter(r => r.mark === 'N/A').length })}
                  </div>
                </div>
              ) : null}
              {/* AUD2-C10: the strict DCMA 14 first, the Solvarium extras (not DCMA, not scored) in their own group */}
              {[null, 'dcma', 'extras', 'ext'].map(g => [g, v.vDcmaRows.filter(r => (r.group || null) === g)]).filter(([, rs]) => rs.length).map(([g, rs]) => [
                g ? <div key={'g-' + g} style={{ ...secLbl, padding: '8px 0 2px' }} data-testid={'dcma-group-' + g}>{g === 'ext' ? tr('ws.plgr.group_ext') : tr('validation.group_' + g)}</div> : null,
                ...rs.map(r => (
                <DcmaDrill key={r.key} row={r} open={v.vDcmaOpen === r.key} onToggle={v.onDcmaToggle || (() => {})} onAct={v.onDcmaAct || (() => {})}>
                  <StatusBadge status={r.mark.toLowerCase()} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-2)' }} title={tr('validation.dcma_rule_tip', { title: r.title, metric: r.metric ?? '—', threshold: r.threshold ?? '—', mark: r.mark })} data-testid="dcma-rule">{r.title}</div>
                    <div style={{ fontFamily: mono, fontSize: 10, color: 'var(--muted)', marginTop: 1, lineHeight: 1.4 }}>
                      {r.message}
                      {r.ids ? <span style={{ color: r.color }}> — {r.ids}</span> : null}
                    </div>
                  </div>
                </DcmaDrill>
              ))])}
            </div>
          ) : (
            <div style={{ padding: '10px 14px', fontSize: 11, lineHeight: 1.5, color: 'var(--muted)' }}>{tr('validation.health_empty', { name: v.vDcmaSet || '' })}</div>
          )}
        </div>
        <details data-testid="valid-selftests" style={{ ...card, flex: 'none' }}>
        <summary style={{ padding: '10px 14px', cursor: 'pointer', fontSize: 11.5, fontWeight: 600, color: 'var(--text-2)' }}>{tr('ws.rvux.valid_diag')} <span style={{ color: v.vTestSummaryColor, fontWeight: 400 }}>· {v.vTestSummary}</span></summary>
        <div style={{ minHeight: 0, display: 'flex', flexDirection: 'column', maxHeight: 520 }}>
          <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid var(--line)' }}>
            <span style={secLbl}>ENGINE SELF-TESTS</span>
            <span style={{ fontSize: 11.5, color: v.vTestSummaryColor }}>{v.vTestSummary}</span>
            <div style={{ flex: 1 }} />
            <button onClick={v.onRerunTests} className="btn sm ink">Re-run</button>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '8px 14px' }}>
            {v.vTests.map(t => (
              <div key={t.key} style={{ display: 'flex', gap: 10, padding: '8px 10px', borderRadius: 6, marginBottom: 6, background: t.bg, border: '1px solid ' + t.border }}>
                <span style={{ fontFamily: mono, fontSize: 11, fontWeight: 700, color: t.markColor, flex: 'none', width: 38 }}>{t.mark}</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)' }}>{t.name}</div>
                  <div style={{ fontFamily: mono, fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>expected: {t.expected}</div>
                  <div style={{ fontFamily: mono, fontSize: 10, color: t.gotColor }}>got:&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; {t.got}</div>
                </div>
                <span style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--dim)', flex: 'none' }}>{t.ms}</span>
              </div>
            ))}
          </div>
        </div>
        <div style={{ flex: 'none', ...card }}>
          <div style={{ padding: '10px 14px 7px', borderBottom: '1px solid var(--line)' }}><span style={secLbl}>METHOD</span></div>
          <div style={{ padding: '10px 14px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 18px' }}>
            {v.vMethod.map(m => (
              <div key={m.key} style={{ fontSize: 11, lineHeight: 1.5, color: 'var(--muted)', display: 'flex', gap: 7 }}><span style={{ color: 'var(--bad-ink)', fontWeight: 700 }}>·</span><span><strong style={{ color: 'var(--text-2)' }}>{m.head}</strong> {m.body}</span></div>
            ))}
          </div>
        </div>
        </details>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto' }}>
        <div style={{ background: 'var(--panel)', border: '1px solid var(--bad)', borderRadius: 8 }}>
          <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'baseline', gap: 10, borderBottom: '1px solid var(--line)' }}>
            <span style={{ ...secLbl, color: 'var(--bad-ink)' }}>ALGORITHM UPDATE — SEARCH V2</span>
            <div style={{ flex: 1 }} />
            <span style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)' }}>this build</span>
          </div>
          <div style={{ padding: '8px 14px 4px', display: 'flex', flexDirection: 'column', gap: 5 }}>
            {v.vChanges.map(m => (
              <div key={m.key} style={{ fontSize: 11, lineHeight: 1.5, color: 'var(--muted)', display: 'flex', gap: 7 }}><span style={{ color: 'var(--bad-ink)', fontWeight: 700 }}>+</span><span><strong style={{ color: 'var(--text-2)' }}>{m.head}</strong> {m.body}</span></div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, padding: '8px 14px 12px' }}>
            {v.vChangeStats.map(s => (
              <div key={s.key} style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '7px 9px', background: s.bg }}>
                <div style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: s.labelColor }}>{s.label}</div>
                <div style={{ fontFamily: mono, fontSize: 15, fontWeight: 700, color: s.color, marginTop: 2 }}>{s.value}</div>
                <div style={{ fontFamily: mono, fontSize: 8.5, color: s.labelColor, marginTop: 1 }}>{s.sub}</div>
              </div>
            ))}
          </div>
        </div>
        {v.vBenches.map(b => (
          <div key={b.key} style={card}>
            <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid var(--line)' }}>
              <span style={secLbl}>{b.title}</span>
              <div style={{ flex: 1 }} />
              <button onClick={b.onRun} style={sx(b.btnStyle)}>{b.btnLabel}</button>
            </div>
            {b.running ? (
              <div style={{ margin: '10px 14px 0', height: 5, borderRadius: 3, background: 'var(--track)', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: b.progressPct + '%', background: 'var(--bad)', transition: 'width .2s' }} />
              </div>
            ) : null}
            <div style={{ padding: '8px 14px 6px', display: 'flex', flexDirection: 'column', gap: 2 }}>
              {b.rows.map(r => (
                <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontFamily: mono, fontSize: 11, padding: '3px 0', borderBottom: '1px dotted var(--line)' }}>
                  <span style={{ color: 'var(--muted)' }}>{r.label}</span>
                  <span style={{ color: r.color, fontWeight: r.weight }}>{r.value}</span>
                </div>
              ))}
            </div>
            <div style={{ padding: '0 14px 12px', fontSize: 10.5, lineHeight: 1.5, color: 'var(--muted)' }}>{b.note}</div>
          </div>
        ))}
        {v.vSpiderCmp ? (
          <div style={card}>
            <div style={{ padding: '10px 14px 7px', borderBottom: '1px solid var(--line)' }}>
              <span style={secLbl}>TOOL COMPARISON — j12051_2 (PLANLAB.ai 2024)</span>
            </div>
            <div style={{ padding: '8px 14px 6px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: mono, fontSize: 10.5 }}>
                <thead>
                  <tr style={{ color: 'var(--muted)' }}>
                    <th style={{ fontWeight: 600, padding: '3px 6px', textAlign: 'left', borderBottom: '1px solid var(--line)' }}>Tool</th>
                    <th style={{ fontWeight: 600, padding: '3px 6px', textAlign: 'left', borderBottom: '1px solid var(--line)' }}>Instance</th>
                    <th style={{ fontWeight: 600, padding: '3px 6px', textAlign: 'right', borderBottom: '1px solid var(--line)' }}>Makespan</th>
                    <th style={{ fontWeight: 600, padding: '3px 6px', textAlign: 'left', borderBottom: '1px solid var(--line)' }}>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {v.vSpiderCmp.rows.map(r => (
                    <tr key={r.key} style={{ borderBottom: '1px dotted var(--line)' }}>
                      <td style={{ padding: '4px 6px', fontWeight: r.weight, color: r.color }}>{r.tool}</td>
                      <td style={{ padding: '4px 6px', color: 'var(--muted)' }}>{r.instance}</td>
                      <td style={{ padding: '4px 6px', textAlign: 'right', fontWeight: r.weight, color: r.color }}>{r.makespan}</td>
                      <td style={{ padding: '4px 6px', color: 'var(--muted)', fontSize: 10 }}>{r.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </div>
            ) : null}
            {v.vJ120Picker ? (
            <div style={card}>
              <div style={{ padding: '10px 14px 7px', borderBottom: '1px solid var(--line)', display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={secLbl}>J120 INSTANCE PICKER</span>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, color: 'var(--muted)' }}>{v.vJ120Picker.count} instances</span>
              </div>
              <div style={{ padding: '8px 14px 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
                <select
                  value={v.vJ120Picker.selected}
                  onChange={e => v.vJ120Picker.onPick(e.target.value)}
                  style={{ fontFamily: "var(--font-mono)", fontSize: 10.5, padding: '4px 8px', borderRadius: 5, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer', flex: 1, maxWidth: 220 }}
                >
                  {v.vJ120Picker.keys.map(k => <option key={k} value={k}>{k}</option>)}
                </select>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: 'var(--muted)' }}>loads as custom dataset → switch to custom chip</span>
              </div>
            </div>
            ) : null}
        {v.spiderParity ? <SpiderParityCard p={v.spiderParity} /> : null}
        {v.vParity ? (
          <div style={card} data-testid="parity-card">
            <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid var(--line)' }}>
              <span style={secLbl}>SOURCE-TOOL PARITY</span>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>{v.vParity.label}</span>
              <div style={{ flex: 1 }} />
              <span style={{ fontFamily: mono, fontSize: 10, color: 'var(--muted)' }}>{v.vParity.n} activities compared</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 8, padding: '8px 14px 6px' }}>
              {[
                { label: 'MAKESPAN SOURCE', value: v.vParity.srcMk + ' d', sub: 'from file dates' },
                { label: 'MAKESPAN OURS', value: v.vParity.ourMk + ' d', sub: (v.vParity.mkDelta >= 0 ? '+' : '') + v.vParity.mkDelta + ' d vs source', color: v.vParity.mkDelta === 0 ? '#2F6B4F' : '#B4451F' },
                { label: 'ES WITHIN ±1 D', value: v.vParity.pct1 + '%', sub: 'mean |Δ| ' + v.vParity.meanAbs + ' d', color: v.vParity.pct1 >= 90 ? 'var(--ok-ink)' : v.vParity.pct1 >= 60 ? '#C88A2D' : '#D9482B' },
                { label: 'ES WITHIN ±3 D', value: v.vParity.pct3 + '%', sub: 'early start vs ours', color: v.vParity.pct3 >= 90 ? 'var(--ok-ink)' : v.vParity.pct3 >= 60 ? '#C88A2D' : '#D9482B' },
              ].map(s => (
                <div key={s.label} style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '7px 9px', background: 'var(--surface)' }}>
                  <div style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: 'var(--muted)' }}>{s.label}</div>
                  <div style={{ fontFamily: mono, fontSize: 15, fontWeight: 700, color: s.color || 'var(--text)', marginTop: 2 }}>{s.value}</div>
                  <div style={{ fontFamily: mono, fontSize: 8.5, color: 'var(--muted)', marginTop: 1 }}>{s.sub}</div>
                </div>
              ))}
            </div>
            {v.vParity.reasons.length ? (
              <div style={{ padding: '2px 14px 6px', display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {v.vParity.reasons.map(([k, n]) => <span key={k} style={{ fontFamily: mono, fontSize: 9.5, padding: '2px 7px', borderRadius: 10, background: 'var(--card)', color: '#8A6A3A', border: '1px solid var(--line)' }}>{k} · {n}</span>)}
              </div>
            ) : null}
            <div style={{ padding: '4px 14px 10px' }}>
              <div style={{ fontFamily: mono, fontSize: 9, letterSpacing: '.1em', color: 'var(--muted)', marginBottom: 3 }}>TOP DEVIATIONS (EARLY START)</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: mono, fontSize: 10 }}>
                <thead><tr style={{ color: 'var(--muted)', textAlign: 'left' }}><th style={{ fontWeight: 600, padding: '2px 4px' }}>ID</th><th style={{ fontWeight: 600, padding: '2px 4px' }}>Name</th><th style={{ fontWeight: 600, padding: '2px 4px' }}>Source</th><th style={{ fontWeight: 600, padding: '2px 4px' }}>Ours</th><th style={{ fontWeight: 600, padding: '2px 4px', textAlign: 'right' }}>Δ</th></tr></thead>
                <tbody>
                  {v.vParity.top.map(d => (
                    <tr key={d.id} style={{ borderTop: '1px dotted var(--line)' }}>
                      <td style={{ padding: '2px 4px', color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{d.id}</td>
                      <td style={{ padding: '2px 4px', color: 'var(--muted)', maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={d.name}>{d.name}</td>
                      <td style={{ padding: '2px 4px', color: 'var(--muted)', whiteSpace: 'nowrap' }}>{d.srcLabel}</td>
                      <td style={{ padding: '2px 4px', color: 'var(--muted)', whiteSpace: 'nowrap' }}>{d.oursLabel}</td>
                      <td style={{ padding: '2px 4px', textAlign: 'right', fontWeight: 700, color: d.delta === 0 ? '#2F6B4F' : '#B4451F' }}>{d.deltaLabel}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ fontSize: 10, lineHeight: 1.5, color: 'var(--muted)', marginTop: 6 }}>Read-only. Deviations are expected where the source applied constraints, actuals, calendar exceptions or non-modelled lag types; the engine schedules pure logic from day 0.</div>
            </div>
          </div>
        ) : null}
        {v.vGuards ? <LogicIntegrity v={v} /> : null}
        {ctx ? <Benchmark ctx={ctx} compact /> : null}
        <div style={card}>
          <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid var(--line)' }}>
            <span style={secLbl}>FEASIBILITY AUDIT — CURRENT SCHEDULE</span>
            <div style={{ flex: 1 }} />
            <span style={{ fontFamily: mono, fontSize: 11, fontWeight: 700, color: v.vAuditColor }}>{v.vAuditMark}</span>
          </div>
          <div style={{ padding: '8px 14px 12px', display: 'flex', flexDirection: 'column', gap: 2 }}>
            {v.vAuditRows.map(r => (
              <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', fontFamily: mono, fontSize: 11, padding: '3px 0', borderBottom: '1px dotted var(--line)' }}>
                <span style={{ color: 'var(--muted)' }}>{r.label}</span><span style={{ color: r.color, fontWeight: 600 }}>{r.value}</span>
              </div>
            ))}
          </div>
        </div>
        <TranslationCoverage />
      </div>
    </div>
  );
}
