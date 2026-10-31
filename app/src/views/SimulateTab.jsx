import Rail from './Rail.jsx';
import React from 'react';
import sx from '../util/sx.js';
import { tr } from '../i18n/index.js';

const mono = "var(--font-mono)";
const card = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: 'var(--muted)' };

function TourOverlay({ v }) {
  return (
    <div style={{ position: 'absolute', left: '50%', top: 20, transform: 'translateX(-50%)', width: 540, background: 'var(--ink)', color: 'var(--on-ink)', borderRadius: 10, boxShadow: '0 12px 40px rgba(20,40,32,.35)', zIndex: 30, animation: 'fadeIn .3s' }}>
      <div style={{ padding: '14px 18px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.14em', color: 'var(--bad-ink)' }}>STEP {v.tourStepLabel}</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {v.tourDots.map(d => <span key={d.key} style={{ width: 6, height: 6, borderRadius: '50%', background: d.bg, display: 'inline-block' }} />)}
          </div>
          <div style={{ flex: 1 }} />
          <button onClick={v.onTourSkip} style={{ border: 'none', background: 'none', color: 'var(--ink-muted)', fontSize: 11, cursor: 'pointer', fontWeight: 600 }}>{tr('simulatetab.skip_tour')}</button>
        </div>
        <div style={{ fontSize: 16, fontWeight: 700, marginTop: 8 }}>{v.tourTitle}</div>
        <div style={{ fontSize: 12.5, lineHeight: 1.55, color: '#C9D8CE', marginTop: 5 }}>{v.tourBody}</div>
      </div>
      <div style={{ display: 'flex', gap: 8, padding: '0 18px 14px' }}>
        {v.tourCanBack ? (
          <button onClick={v.onTourBack} style={{ fontSize: 12, fontWeight: 600, padding: '7px 13px', borderRadius: 6, border: '1px solid #4A6E62', background: 'transparent', color: '#C9D8CE', cursor: 'pointer' }}>{tr('simulatetab.back')}</button>
        ) : null}
        <button onClick={v.onTourNext} className="hv-flame" style={{ fontSize: 12, fontWeight: 700, padding: '7px 16px', borderRadius: 6, border: 'none', background: 'var(--bad)', color: 'var(--on-ink)', cursor: 'pointer' }}>{v.tourPrimary}</button>
      </div>
    </div>
  );
}

export default function SimulateTab({ v }) {
  return (
    <>
      <div style={{ height: '100%', display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: 12, padding: '12px 18px' }}>

        {/* Priority order rail */}
        <Rail id="sim-left" side="left" label={tr('simulatetab.priority_order')} width={252}>
        <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{ padding: '10px 12px 7px', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', borderBottom: '1px solid var(--line)' }}>
            <span style={secLbl}>{tr('simulatetab.priority_order')}</span>
            <span style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)' }}>{v.ruleLabel}</span>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>
            <div style={{ position: 'relative', height: v.prioH, margin: '6px 8px' }}>
              {v.prioRows.map(r => (
                <div key={r.key} onClick={r.onClick} style={{ position: 'absolute', left: 0, right: 0, top: r.y, height: r.h, display: 'flex', alignItems: 'center', gap: 6, padding: '0 7px', borderRadius: 5, cursor: 'pointer', background: r.bg, transition: 'top .32s cubic-bezier(.4,0,.2,1), background .3s' }}>
                  <span style={{ fontFamily: mono, fontSize: r.fs, color: 'var(--dim)', width: 22, textAlign: 'right', flex: 'none' }}>{r.pos}</span>
                  <span style={{ fontFamily: mono, fontSize: r.fs, fontWeight: 600, color: r.idColor, width: 30, flex: 'none' }}>{r.id}</span>
                  <span style={{ fontSize: r.fs, color: 'var(--text-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>{r.name}</span>
                  <span style={{ fontFamily: mono, fontSize: 9, fontWeight: 600, color: r.chipColor, flex: 'none' }}>{r.chip}</span>
                </div>
              ))}
            </div>
          </div>
          <div style={{ padding: '8px 12px', borderTop: '1px solid var(--line)', fontFamily: mono, fontSize: 9.5, color: 'var(--muted)', lineHeight: 1.5 }}>{tr('simulatetab.the_ordering_is_the_schedule_airl_maps')}</div>
        </div>
        </Rail>

        {/* Center: Gantt + histograms */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, minWidth: 0 }}>
          <div style={{ flex: 1.25, minHeight: 0, ...card, display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'baseline', gap: 12, borderBottom: '1px solid var(--line)' }}>
              <span style={secLbl}>{tr('simulatetab.schedule')}</span>
              <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{v.ganttCaption}</span>
              <div style={{ flex: 1 }} />
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: 'var(--muted)' }}><span style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--ink)', display: 'inline-block' }} />{tr('simulatetab.activity')}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, color: 'var(--muted)' }}><span style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--bad)', display: 'inline-block' }} />{tr('simulatetab.critical_driving')}</span>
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

          <div style={{ flex: 1, minHeight: 170, ...card, display: 'flex', flexDirection: 'column', ...sx(v.histoFlash) }}>
            <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'baseline', gap: 12, borderBottom: '1px solid var(--line)' }}>
              <span style={secLbl}>{tr('simulatetab.resource_profiles')}</span>
              <span style={{ fontSize: 11.5, color: v.overNoteColor }}>{v.overNote}</span>
            </div>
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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
          <div style={{ flex: 'none', ...card }}>
            <div style={{ padding: '10px 12px 4px', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={secLbl}>{tr('simulatetab.convergence')}</span>
              <span style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)' }}>{v.convXLabel}</span>
            </div>
            <svg width="272" height="128" style={{ display: 'block', margin: '0 12px' }}>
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
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', padding: '6px 12px 10px', gap: 4 }}>
              <div><div style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: 'var(--muted)' }}>ITER</div><div style={{ fontFamily: mono, fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{v.convIter}</div></div>
              <div><div style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: 'var(--muted)' }}>BEST</div><div style={{ fontFamily: mono, fontSize: 13, fontWeight: 600, color: 'var(--bad-ink)' }}>{v.convBest}</div></div>
              <div><div style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: '.1em', color: 'var(--muted)' }}>{tr('simulatetab.accept')}</div><div style={{ fontFamily: mono, fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{v.convAcc}</div></div>
            </div>
          </div>

          {v.refCmpVisible ? (
            <div style={{ flex: 'none', ...card }}>
              <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={secLbl}>{tr('simulatetab.reference_j12051_2')}</span>
                <span style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)' }}>{v.refCmpNote}</span>
              </div>
              <div style={{ padding: '5px 12px 10px', display: 'flex', flexDirection: 'column' }}>
                {v.refCmpRows.map(r => (
                  <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, padding: '3.5px 0', borderBottom: '1px dotted var(--line)' }}>
                    <span style={{ fontSize: 11.5, fontWeight: r.w, color: 'var(--text-2)', whiteSpace: 'nowrap' }}>{r.name}</span>
                    <span style={{ fontFamily: mono, fontSize: 10.5, fontWeight: r.w, color: r.color, whiteSpace: 'nowrap' }}>{r.value}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div style={{ flex: 1, minHeight: 80, ...card, display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)' }}>
              <span style={secLbl}>MOVE LOG</span>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '6px 12px' }}>
              {v.moves.map(m => (
                <div key={m.key} style={{ display: 'flex', gap: 7, alignItems: 'baseline', fontFamily: mono, fontSize: 10, padding: '2.5px 0', animation: 'fadeIn .25s' }}>
                  <span style={{ color: m.color, fontWeight: 600, flex: 'none' }}>{m.mark}</span>
                  <span style={{ color: 'var(--text-2)' }}>{m.txt}</span>
                </div>
              ))}
              {v.movesEmpty ? (
                <div style={{ fontSize: 11, color: 'var(--muted)', padding: '8px 2px', lineHeight: 1.5 }}>{tr('simulatetab.no_moves_yet_optimize_swaps_and_shifts')}</div>
              ) : null}
            </div>
          </div>

          {v.selVisible ? (
            <div style={{ flex: 'none', ...card, animation: 'fadeIn .2s' }}>
              <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={secLbl}>{tr('simulatetab.activity_2', { selId: v.selId })}</span>
                <button onClick={v.onSelClose} style={{ border: 'none', background: 'none', color: 'var(--muted)', fontSize: 12, cursor: 'pointer', padding: 0 }}>✕</button>
              </div>
              <div style={{ padding: '8px 12px 6px', fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{v.selName}</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px 10px', padding: '0 12px 10px' }}>
                {v.selRows.map(r => (
                  <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', fontFamily: mono, fontSize: 10.5, padding: '2px 0', borderBottom: '1px dotted var(--line)' }}>
                    <span style={{ color: 'var(--muted)' }}>{r.label}</span><span style={{ color: r.color, fontWeight: 600 }}>{r.value}</span>
                  </div>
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
