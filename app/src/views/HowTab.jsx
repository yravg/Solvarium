import Rail from './Rail.jsx';
import React from 'react';
import sx from '../util/sx.js';
import { tr } from '../i18n/index.js';

const mono = "var(--font-mono)";
const card = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: 'var(--muted)' };

// Static schematic for the double-justification stage: forward build with a
// trapped gap → right-justified packing → forward rebuild, shorter.
function JustifySchematic() {
  const lbl = (x, y, t, fill = 'var(--dim)') => (
    <text key={t + x} x={x} y={y} fontFamily={mono} fontSize="9" fill={fill}>{t}</text>
  );
  const bar = (x, y, w, fill) => <rect x={x} y={y} width={w} height={13} rx={2} fill={fill} />;
  const G = '#3F76A6', O = '#C88A2D';
  return (
    <svg width="660" height="188" style={{ display: 'block' }}>
      {/* pass 1: forward, with a trapped gap */}
      {lbl(10, 14, '1 · SERIAL FORWARD BUILD — a gap is trapped mid-plan', '#404040')}
      {bar(10, 22, 90, G)}{bar(10, 39, 60, G)}
      {bar(104, 22, 70, G)}{bar(212, 39, 96, O)}{bar(312, 22, 60, G)}
      <rect x="176" y="39" width="32" height="13" rx="2" fill="none" stroke="var(--bad)" strokeWidth="1" strokeDasharray="3 3" />
      {lbl(178, 34, 'gap', '#B4451F')}
      <line x1="376" y1="18" x2="376" y2="56" stroke="var(--bad)" strokeWidth="1.2" strokeDasharray="4 3" />
      {lbl(382, 30, 'finish', '#C2410C')}
      {/* pass 2: right justify */}
      {lbl(10, 82, '2 · RIGHT-JUSTIFY — pack everything as late as possible, successors first (fresh random tie-breaks)', '#404040')}
      {bar(96, 90, 90, G)}{bar(126, 107, 60, G)}
      {bar(190, 90, 70, G)}{bar(276, 107, 96, O)}{bar(312, 90, 60, G)}
      <line x1="376" y1="86" x2="376" y2="124" stroke="var(--bad)" strokeWidth="1.2" strokeDasharray="4 3" />
      {lbl(190, 121, '→ slack slides to the FRONT of the plan', '#6B6B6B')}
      {/* pass 3: rebuild forward */}
      {lbl(10, 150, '3 · REBUILD FORWARD from the packed order — the gap is gone, the project is shorter (repeat while it shrinks)', '#404040')}
      {bar(10, 158, 90, G)}{bar(10, 175, 60, G)}
      {bar(104, 158, 70, G)}{bar(74, 175, 96, O)}{bar(178, 158, 60, G)}
      <line x1="242" y1="154" x2="242" y2="188" stroke="var(--ok)" strokeWidth="1.4" />
      {lbl(248, 166, 'new finish — never worse', '#2F6B4F')}
      <line x1="242" y1="181" x2="376" y2="181" stroke="var(--ok)" strokeWidth="1" strokeDasharray="2 3" />
      {lbl(300, 177, 'saved', '#2F6B4F')}
    </svg>
  );
}

export default function HowTab({ v }) {
  return (
    <div style={{ height: '100%', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 12, padding: '12px 18px', minHeight: 0 }}>

      {/* Flowchart rail */}
      <Rail id="how-left" side="left" label="HOW IT WORKS" width={280}>
      <div style={{ ...card, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)' }}>
          <span style={secLbl}>HOW IT WORKS — 5 STEPS</span>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px', display: 'flex', flexDirection: 'column' }}>
          {v.howNodes.map(n => (
            <React.Fragment key={n.key}>
              <button onClick={n.onClick} style={sx(n.style)}>
                <span style={sx(n.badgeStyle)}>{n.num}</span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: n.titleColor }}>{n.title}</span>
                  <span style={{ display: 'block', fontFamily: mono, fontSize: 9, color: n.subColor, marginTop: 1 }}>{n.sub}</span>
                </span>
              </button>
              {n.hasArrow ? (
                <div style={{ textAlign: 'center', color: 'var(--dim)', fontSize: 11, lineHeight: '14px' }}>↓</div>
              ) : null}
            </React.Fragment>
          ))}
        </div>
        <div style={{ padding: '8px 12px', borderTop: '1px solid var(--line)', fontFamily: mono, fontSize: 9.5, color: 'var(--muted)', lineHeight: 1.5 }}>{tr('howtab.every_stage_below_runs_the_same_engine')}</div>
      </div>
      </Rail>

      {/* Stage detail */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto' }}>
        <div style={card}>
          <div style={{ padding: '12px 16px 0' }}>
            <div style={{ fontFamily: mono, fontSize: 9.5, fontWeight: 600, letterSpacing: '.14em', color: 'var(--bad-ink)' }}>STEP {v.howStageNum}</div>
            <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--text)', marginTop: 4 }}>{v.howTitle}</div>
            <div style={{ fontSize: 12.5, lineHeight: 1.6, color: 'var(--text-2)', marginTop: 6, maxWidth: 720 }}>{v.howBody}</div>
          </div>

          <div style={{ padding: '12px 16px 14px' }}>
            {v.howDataVisible ? (
              <div style={{ border: '1px solid var(--line)', borderRadius: 6, overflow: 'hidden', maxWidth: 660 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '60px 70px 110px 1fr', gap: '0 10px', padding: '6px 12px', background: 'var(--card)', fontFamily: mono, fontSize: 9, letterSpacing: '.11em', color: 'var(--muted)' }}>
                  <span>ID</span><span>{tr('howtab.duration')}</span><span>{tr('howtab.needs')}</span><span>{tr('howtab.logic')}</span>
                </div>
                {v.howDataRows.map(r => (
                  <div key={r.key} style={{ display: 'grid', gridTemplateColumns: '60px 70px 110px 1fr', gap: '0 10px', padding: '4px 12px', borderTop: '1px solid var(--line)', fontFamily: mono, fontSize: 11 }}>
                    <span style={{ fontWeight: 600, color: 'var(--text)' }}>{r.id}</span>
                    <span style={{ color: 'var(--text-2)' }}>{r.dur}</span>
                    <span style={{ color: 'var(--text-2)' }}>{r.needs}</span>
                    <span style={{ color: 'var(--muted)' }}>{r.after}</span>
                  </div>
                ))}
                <div style={{ padding: '8px 12px', borderTop: '1px solid var(--line)', fontSize: 11, lineHeight: 1.55, color: 'var(--muted)', background: 'var(--card)' }}>{v.howDataFoot}</div>
              </div>
            ) : null}

            {v.howOrderVisible ? (
              <div style={{ border: '1px solid var(--line)', borderRadius: 6, overflow: 'hidden', maxWidth: 480 }}>
                {v.howOrderRows.map(r => (
                  <div key={r.key} style={{ display: 'grid', gridTemplateColumns: '34px 40px 50px 60px 1fr', gap: '0 10px', padding: '4.5px 12px', borderTop: '1px solid var(--line)', fontFamily: mono, fontSize: 11, alignItems: 'baseline' }}>
                    <span style={{ color: 'var(--dim)', textAlign: 'right' }}>{r.pos}</span>
                    <span style={{ fontWeight: 700, color: 'var(--text)' }}>{r.id}</span>
                    <span style={{ color: 'var(--text-2)' }}>{r.dur}</span>
                    <span style={{ color: 'var(--muted)' }}>{r.ls}</span>
                    <span style={{ color: r.tfColor }}>{r.tf}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {v.howBarsVisible ? (
              <svg width={v.howBarsW} height={v.howBarsH} style={{ display: 'block', overflow: 'visible' }}>
                {v.howTicks.map(t => (
                  <g key={t.key}>
                    <line x1={t.x} y1="14" x2={t.x} y2={v.howBarsH} stroke="var(--track)" strokeWidth="1" />
                    <text x={t.x} y="10" fontFamily={mono} fontSize="8.5" fill="var(--dim)" textAnchor="middle">{t.label}</text>
                  </g>
                ))}
                {v.howGhosts.map(g => (
                  <rect key={g.key} x={g.x} y={g.y} width={g.w} height={g.h} rx="2" fill="none" stroke="var(--warn)" strokeWidth="1.1" strokeDasharray="3 3" opacity="0.85" />
                ))}
                {v.howBarRects.map(b => (
                  <rect key={b.key} x={b.x} y={b.y} width={b.w} height={b.h} rx="2.5" fill={b.fill} stroke={b.stroke} strokeWidth={b.sw} />
                ))}
                {v.howWhisks.map(w => (
                  <g key={w.key}>
                    <line x1={w.x1} y1={w.y} x2={w.x2} y2={w.y} stroke="var(--line-2)" strokeWidth="1.4" />
                    <line x1={w.x2} y1={w.yt} x2={w.x2} y2={w.yb} stroke="var(--line-2)" strokeWidth="1.4" />
                  </g>
                ))}
                {v.howBarLabels.map(l => (
                  <text key={l.key} x={l.x} y={l.y} fontFamily={mono} fontSize="10" fontWeight="600" fill={l.fill} textAnchor={l.anchor} style={{ pointerEvents: 'none' }}>{l.label}</text>
                ))}
                {v.howMkShow ? (
                  <g>
                    <line x1={v.howMkX} y1="14" x2={v.howMkX} y2={v.howBarsH} stroke="var(--bad)" strokeWidth="1.4" strokeDasharray="5 4" />
                    <text x={v.howMkX + 5} y="24" fontFamily={mono} fontSize="9" fill="var(--bad)">{v.howMkLabel}</text>
                  </g>
                ) : null}
              </svg>
            ) : null}

            {v.howCapVisible ? (
              <div style={{ marginTop: 8 }}>
                <svg width={v.howBarsW} height="30" style={{ display: 'block' }}>
                  {v.howCapCells.map(c => (
                    <g key={c.key}>
                      <rect x={c.x} y="2" width={c.w} height="18" rx="2" fill={c.fill} />
                      {c.label ? <text x={c.lx} y="15" fontFamily={mono} fontSize="9" fontWeight="600" fill="var(--panel)" textAnchor="middle">{c.label}</text> : null}
                    </g>
                  ))}
                </svg>
                <div style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)', marginTop: 2 }}>{v.howCapLabel}</div>
              </div>
            ) : null}

            {v.howStepVisible ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                <button onClick={v.onHowReset} className="btn sm">{tr('howtab.reset')}</button>
                <button onClick={v.onHowPrev} className="btn sm">{tr('howtab.prev')}</button>
                <button onClick={v.onHowNext} className="btn sm ink">{tr('howtab.next')}</button>
                <button onClick={v.onHowAll} className="btn sm">{tr('howtab.place_all')}</button>
                <span style={{ fontFamily: mono, fontSize: 10.5, color: 'var(--text-2)', lineHeight: 1.5 }}>{v.howStepInfo}</span>
              </div>
            ) : null}

            {v.howJustVisible ? <JustifySchematic /> : null}

            {v.howSearchVisible ? (
              <div>
                <svg width="660" height="130" style={{ display: 'block', background: 'var(--card)', borderRadius: 6 }}>
                  {v.howLbShow ? <line x1="10" y1={v.howLbY} x2="650" y2={v.howLbY} stroke="var(--ink)" strokeWidth="1" strokeDasharray="4 3" opacity="0.5" /> : null}
                  <polyline points={v.howSparkPts} fill="none" stroke="#C9BCA2" strokeWidth="1" />
                  <polyline points={v.howBestPts} fill="none" stroke="var(--bad)" strokeWidth="1.8" />
                </svg>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8, marginTop: 10, maxWidth: 660 }}>
                  {v.howSearchStats.map(s => (
                    <div key={s.key} style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '7px 9px', background: 'var(--surface)' }}>
                      <div style={{ fontFamily: mono, fontSize: 8.5, letterSpacing: '.08em', color: 'var(--muted)', textTransform: 'uppercase' }}>{s.label}</div>
                      <div style={{ fontFamily: mono, fontSize: 15, fontWeight: 700, color: 'var(--text)', marginTop: 2 }}>{s.value}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {v.howConsistVisible ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, maxWidth: 760 }}>
                <div style={{ border: '1px solid var(--line)', borderRadius: 6 }}>
                  <div style={{ padding: '8px 12px 5px', borderBottom: '1px solid var(--line)' }}><span style={secLbl}>{tr('howtab.the_recipe_of_a_run')}</span></div>
                  <div style={{ padding: '6px 12px 10px' }}>
                    {v.howRecipeRows.map(r => (
                      <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontFamily: mono, fontSize: 10.5, padding: '3px 0', borderBottom: '1px dotted var(--line)' }}>
                        <span style={{ color: 'var(--muted)' }}>{r.label}</span><span style={{ color: r.color, fontWeight: 600, textAlign: 'right' }}>{r.value}</span>
                      </div>
                    ))}
                  </div>
                  <div style={{ padding: '0 12px 10px' }}>
                    {v.howEffortRows.map(r => (
                      <div key={r.key} style={{ display: 'grid', gridTemplateColumns: '16px 70px 40px 1fr', gap: '0 8px', fontFamily: mono, fontSize: 10.5, padding: '3px 6px', borderRadius: 4, background: r.bg, fontWeight: r.fw, color: 'var(--text-2)' }}>
                        <span style={{ color: 'var(--bad-ink)' }}>{r.dot}</span><span>{r.label}</span><span style={{ color: 'var(--muted)' }}>{r.mult}</span><span style={{ textAlign: 'right' }}>{r.iters}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {v.howHasBk ? (
                    <div style={{ border: '1px solid #BCD4C2', background: '#E7EFE7', borderRadius: 6, padding: '10px 12px' }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--ok-ink)' }}>{v.howBkTitle}</div>
                      <div style={{ fontSize: 11, lineHeight: 1.55, color: 'var(--text-2)', marginTop: 4 }}>{v.howBkSub}</div>
                    </div>
                  ) : null}
                  {v.howHasBkNot ? (
                    <div style={{ border: '1px solid var(--line)', background: 'var(--card)', borderRadius: 6, padding: '10px 12px', fontSize: 11, lineHeight: 1.55, color: 'var(--muted)' }}>{v.howNoBkText}</div>
                  ) : null}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <button onClick={v.onHowReplay} className="btn sm ink">{tr('howtab.replay_stored_best')}</button>
                    {v.howReplayVisible ? <span style={{ fontFamily: mono, fontSize: 10.5, fontWeight: 600, color: v.howReplayColor }}>{v.howReplayText}</span> : null}
                  </div>
                  <div>
                    <button onClick={v.onHowRunPair} className="btn sm">{tr('howtab.run_the_demo_search_twice')}</button>
                    {v.howTwiceVisible ? (
                      <div style={{ marginTop: 8, border: '1px solid var(--line)', borderRadius: 6, padding: '8px 12px' }}>
                        {v.howTwiceRows.map(r => (
                          <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', fontFamily: mono, fontSize: 10.5, padding: '2px 0' }}>
                            <span style={{ color: 'var(--muted)' }}>{r.label}</span><span style={{ color: 'var(--text)' }}>{r.value}</span>
                          </div>
                        ))}
                        <div style={{ fontFamily: mono, fontSize: 10.5, fontWeight: 700, color: v.howTwiceColor, marginTop: 4 }}>{v.howTwiceVerdict}</div>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {v.howCaption ? (
              <div style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)', lineHeight: 1.5, marginTop: 10 }}>{v.howCaption}</div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
