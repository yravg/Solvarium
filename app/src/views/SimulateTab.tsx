// @ts-nocheck
import Rail from './Rail.tsx';
import React from 'react';
import sx from '../util/sx.ts';
import { tr } from '../i18n/index.js';
import { KpiBand, KpiTile, StatusPill } from '../design/ui';
import './SimulateTab.css';
import { keyActivate } from '../util/keyActivate.ts';

const mono = "var(--font-mono)";

function TourOverlay({ v }) {
  return (
    <div style={{ position: 'absolute', left: '50%', top: 20, transform: 'translateX(-50%)', width: 540, background: 'var(--surface)', color: 'var(--text)', borderRadius: 'var(--radius-l)', boxShadow: 'var(--shadow-win-focus)', zIndex: 30, animation: 'fadeIn .3s' }}>
      <div style={{ padding: '14px 18px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.14em', color: 'var(--bad-ink)' }}>STEP {v.tourStepLabel}</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {v.tourDots.map(d => <span key={d.key} style={{ width: 6, height: 6, borderRadius: '50%', background: d.bg, display: 'inline-block' }} />)}
          </div>
          <div style={{ flex: 1 }} />
          <button onClick={v.onTourSkip} style={{ border: 'none', background: 'none', color: 'var(--muted)', fontSize: 11, cursor: 'pointer', fontWeight: 600 }}>{tr('simulatetab.skip_tour')}</button>
        </div>
        <div style={{ fontSize: 16, fontWeight: 700, marginTop: 8 }}>{v.tourTitle}</div>
        <div style={{ fontSize: 12.5, lineHeight: 1.55, color: 'var(--text-2)', marginTop: 5 }}>{v.tourBody}</div>
      </div>
      <div style={{ display: 'flex', gap: 8, padding: '0 18px 14px' }}>
        {v.tourCanBack ? (
          <button onClick={v.onTourBack} style={{ fontSize: 12, fontWeight: 600, padding: '7px 13px', borderRadius: 6, border: '1px solid var(--line-2)', background: 'transparent', color: 'var(--text-2)', cursor: 'pointer' }}>{tr('simulatetab.back')}</button>
        ) : null}
        <button onClick={v.onTourNext} className="btn primary">{v.tourPrimary}</button>
      </div>
    </div>
  );
}

export default function SimulateTab({ v }: Record<string, any>) {
  const prioSrc = (v.prioRows[0] ? v.prioRows[0].h : 19) + 2;
  const prioStep = prioSrc >= 26 ? prioSrc : 26;
  const prioRowH = prioStep === prioSrc ? prioSrc - 2 : 24;
  const prioTop = (y) => y * prioStep / prioSrc;
  const prioBoxH = v.prioRows.length ? v.prioRows.reduce((m, r) => Math.max(m, prioTop(r.y) + prioRowH), 0) + 6 : v.prioH;
  return (
    <>
      <div className="sim-page sc-page">

        {/* Priority order rail */}
        <Rail id="sim-left" side="left" label={tr('simulatetab.priority_order')} width={252}>
        <div className="sim-col">
          <div className="sim-head"><h3>{tr('ws.sched.priority_order')}</h3><span>{v.ruleLabel}</span></div>
          <div className="sim-prio-head"><span>#</span><span>{tr('ws.sched.id')}</span><span>{tr('ws.sched.activity')}</span></div>
          <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
            <div style={{ position: 'relative', height: prioBoxH }}>
              {v.prioRows.map(r => {
                const crit = r.idColor === '#C2410C';
                return (
                <div key={r.key} className="sim-prio-row" onClick={r.onClick} style={{ position: 'absolute', left: 0, right: 0, top: prioTop(r.y), height: prioRowH, display: 'flex', alignItems: 'center', gap: 6, padding: '0 8px', borderBottom: '1px solid var(--line)', cursor: 'pointer', background: r.bg, transition: 'top .32s cubic-bezier(.4,0,.2,1), background .3s' }} role="button" tabIndex={0} onKeyDown={keyActivate(r.onClick)}>
                  <span style={{ fontSize: r.fs, color: 'var(--muted)', width: 22, textAlign: 'right', flex: 'none' }}>{r.pos}</span>
                  <span style={{ fontSize: r.fs, fontWeight: crit ? 700 : 600, color: crit ? 'var(--sim-crit)' : 'var(--muted)', width: 34, flex: 'none' }} title={crit ? tr('simulatetab.critical_driving') : undefined}>{r.id}</span>
                  <span style={{ fontSize: r.fs, color: 'var(--text-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>{r.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--warn-ink)', flex: 'none' }}>{r.chip}</span>
                </div>
                );
              })}
            </div>
          </div>
          <div className="sim-foot">{tr('simulatetab.the_ordering_is_the_schedule_airl_maps')}</div>
        </div>
        </Rail>

        {/* Center: Gantt + histograms */}
        <div className="sim-center">
          <div className="sim-col" style={{ flex: 1.25 }}>
            <div className="sim-head"><h3>{tr('ws.sched.schedule')}</h3><span className="sim-cap">{v.ganttCaption}</span>
              <span className="sim-key"><i style={{ background: 'var(--sim-act)' }} />{tr('simulatetab.activity')}</span>
              <span className="sim-key"><i style={{ background: 'var(--sim-crit)' }} />{tr('simulatetab.critical_driving')}</span>
            </div>
            <div style={{ flex: 1, overflow: 'auto', padding: '6px 10px 10px' }}>
              <svg width={v.gw} height={v.gh} style={{ display: 'block' }}>
                <defs>
                  <marker id="arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
                    <path d="M0,0 L8,4 L0,8 z" fill="var(--dim)" />
                  </marker>
                </defs>
                {v.gBands.map(b => <rect key={b.key} x={b.x} y="0" width={b.w} height={v.gh} fill="var(--card-2)" />)}
                {v.gGrid.map(g => (
                  <g key={g.key}>
                    <line x1={g.x} y1="14" x2={g.x} y2={v.gh} stroke="var(--track)" strokeWidth="1" />
                    <text x={g.x} y="10" fontFamily={mono} fontSize="9" fill="var(--dim)" textAnchor="middle">{g.label}</text>
                  </g>
                ))}
                {v.hasDeadline ? (
                  <g>
                    <line x1={v.dlX} y1="12" x2={v.dlX} y2={v.gh} stroke="var(--bad)" strokeWidth="1.5" strokeDasharray="5 4" />
                    <text x={v.dlX} y={v.gh} dy="-4" dx="4" fontFamily={mono} fontSize="9" fill="var(--bad)">{v.dlLabel}</text>
                  </g>
                ) : null}
                {v.showLinks ? v.gLinks.map(l => (
                  <path key={l.key} d={l.d} fill="none" stroke="var(--dim)" strokeWidth="1" opacity="0.55" markerEnd="url(#arr)" />
                )) : null}
                {v.gGhosts.map(g => (
                  <g key={g.key}>
                    <rect x={g.x} y={g.y} width={g.w} height={g.h} rx="2" fill="none" stroke="var(--bad)" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.8" />
                    <line x1={g.lx1} y1={g.ly} x2={g.lx2} y2={g.ly} stroke="var(--bad)" strokeWidth="1.2" strokeDasharray="2 3" opacity="0.7" />
                  </g>
                ))}
                {v.gBars.map(b => (
                  <rect key={b.key} onClick={b.onClick} x={b.x} y={b.y} width={b.w} height={b.h} rx="2.5" fill={b.fill} opacity={b.op} style={{ cursor: 'pointer', transition: 'x .3s cubic-bezier(.4,0,.2,1), width .3s cubic-bezier(.4,0,.2,1)' }} />
                ))}
                {v.gMilestones.map(m => (
                  <path key={m.key} onClick={m.onClick} d={m.d} fill={m.fill} style={{ cursor: 'pointer' }} />
                ))}
                {v.gLabels.map(t => (
                  <text key={t.key} x={t.x} y={t.y} fontFamily="var(--font-sans)" fontSize={t.fs} fill={t.fill} textAnchor={t.anchor} style={{ pointerEvents: 'none' }}>{t.text}</text>
                ))}
              </svg>
            </div>
          </div>

          <div className="sim-col sim-histo" style={sx(v.histoFlash)}>
            <div className="sim-head"><h3>{tr('ws.sched.resource_profiles')}</h3><StatusPill tone={v.overNoteTone}>{v.overNote}</StatusPill></div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '8px 10px' }}>
              {v.histos.map(h => (
                <div key={h.key} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 7 }}>
                  <div style={{ width: 118, flex: 'none' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 9, height: 9, borderRadius: 2, background: h.color, display: 'inline-block' }} />
                      <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-2)' }}>{h.name}</span>
                    </div>
                    <div style={{ fontFamily: mono, fontSize: 9, color: 'var(--muted)', marginTop: 1 }}>{tr('simulatetab.cap_peak', { capLabel: h.capLabel, peakLabel: h.peakLabel })}</div>
                  </div>
                  <svg width={v.gw} height="44" style={{ display: 'block', flex: 'none' }}>
                    <rect x="0" y="0" width={v.gw} height="44" fill="var(--card)" />
                    {h.rects.map(r => <rect key={r.key} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} />)}
                    <line x1="0" y1={h.capY} x2={v.gw} y2={h.capY} stroke="var(--ink)" strokeWidth="1" strokeDasharray="4 3" opacity="0.55" />
                  </svg>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right rail */}
        <Rail id="sim-right" side="right" label={tr('simulatetab.convergence_move_log')} width={300}>
        <div className="sim-col">
          <div style={{ flex: 'none' }}>
            <div className="sim-head"><h3>{tr('ws.sched.convergence')}</h3><span>{v.convXLabel}</span></div>
            <svg width="272" height="128" style={{ display: 'block', margin: '4px 14px' }} role="img" aria-label={tr('ws.sched.convergence')}>
              {!v.convYTicks.length && [30, 64, 98, 127].map(y => <line key={y} x1="26" y1={y} x2="272" y2={y} stroke="var(--track)" strokeWidth="1" />)}
              {!v.convYTicks.length && <text x="149" y="70" fontFamily="var(--font-sans)" fontSize="12" fill="var(--muted)" textAnchor="middle">{tr('ws.sched.conv_empty')}</text>}
              {v.convYTicks.map(t => (
                <g key={t.key}>
                  <line x1="26" y1={t.y} x2="272" y2={t.y} stroke="var(--track)" strokeWidth="1" />
                  <text x="22" y={t.y} dy="3" fontFamily={mono} fontSize="8.5" fill="var(--dim)" textAnchor="end">{t.label}</text>
                </g>
              ))}
              <path d={v.convCurPath} fill="none" stroke="#C9BCA2" strokeWidth="1" />
              <path d={v.convBestPath} fill="none" stroke="var(--bad)" strokeWidth="1.8" />
              {v.convDotShow ? <circle cx={v.convDotX} cy={v.convDotY} r="3" fill="var(--bad)" style={{ animation: 'blinkDot 1s infinite' }} /> : null}
            </svg>
            <KpiBand cols={3} label={tr('ws.sched.convergence')}>
              <KpiTile label={tr('ws.sched.iter')} value={v.convIter} />
              <KpiTile label={tr('ws.sched.best')} value={v.convBest} tone={v.convBest === '—' ? undefined : 'bad'} />
              <KpiTile label={tr('ws.sched.accept')} value={v.convAcc} />
            </KpiBand>
                    </div>

          {v.refCmpVisible ? (
            <div className="sim-box">
              <div className="sim-head"><h3>{tr('ws.sched.reference')}</h3><span>{v.refCmpNote}</span></div>
              <div className="sim-kvs">
                {v.refCmpRows.map(r => (
                  <div key={r.key} className="sim-kv"><span style={{ fontWeight: r.w }}>{r.name}</span><b style={{ fontWeight: r.w, color: r.color }}>{r.value}</b></div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="sim-box" style={{ flex: 1, minHeight: 80, display: 'flex', flexDirection: 'column' }}>
            <div className="sim-head"><h3>{tr('ws.sched.move_log')}</h3></div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '6px 12px' }}>
              {v.moves.map(m => (
                <div key={m.key} style={{ display: 'flex', gap: 7, alignItems: 'baseline', fontSize: 11, padding: '2.5px 0', animation: 'fadeIn .25s' }}>
                  <span style={{ color: m.mark === '✗' ? 'var(--muted)' : m.color, fontWeight: 600, flex: 'none' }}>{m.mark}</span>
                  <span style={{ color: 'var(--text-2)' }}>{m.txt}</span>
                </div>
              ))}
              {v.movesEmpty ? (
                <div style={{ fontSize: 11, color: 'var(--muted)', padding: '8px 2px', lineHeight: 1.5 }}>{tr('simulatetab.no_moves_yet_optimize_swaps_and_shifts')}</div>
              ) : null}
            </div>
          </div>

          {v.selVisible ? (
            <div className="sim-box" style={{ flex: 'none', animation: 'fadeIn .2s' }}>
              <div className="sim-head"><h3>{tr('ws.sched.activity_sel', { selId: v.selId })}</h3><button type="button" className="sim-x" aria-label={tr('ws.sched.close')} onClick={v.onSelClose}>✕</button></div>
              <div style={{ padding: '6px 12px 2px', fontWeight: 600 }}>{v.selName}</div>
              <div className="sim-kvs">
                {v.selRows.map(r => (
                  <div key={r.key} className="sim-kv"><span>{r.label}</span><b style={{ color: r.color }}>{r.value}</b></div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        </Rail>
      </div>

      {v.tourVisible ? <TourOverlay v={v} /> : null}
    </>
  );
}
