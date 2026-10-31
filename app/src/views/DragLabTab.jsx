import Rail from './Rail.jsx';
import React from 'react';
import sx from '../util/sx.js';
import ParityBadge from '../projects/ParityBadge.jsx';

const mono = "var(--font-mono)";
const card = { background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8 };
const secLbl = { fontFamily: mono, fontSize: 10, fontWeight: 600, letterSpacing: '.13em', color: 'var(--muted)' };
const dlGridCols = '170px 1fr 118px 118px 96px 110px 80px';
const headCell = { fontFamily: mono, fontSize: 9, letterSpacing: '.11em', color: 'var(--muted)' };

export default function DragLabTab({ v }) {
  return (
    <div style={{ height: '100%', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 12, padding: '12px 18px', minHeight: 0 }}>
      <Rail id="drag-left" side="left" label="CRITICAL PATH DRAG" width={300}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflowY: 'auto' }}>
        <div style={card}>
          <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)' }}>
            <span style={secLbl}>CRITICAL PATH DRAG</span>
            {v.parityBadge ? <span style={{ float: 'right' }}><ParityBadge {...v.parityBadge} testid="draglab-parity" /></span> : null}
          </div>
          <div style={{ padding: '10px 12px', fontSize: 12, lineHeight: 1.55, color: 'var(--text-2)' }}>
            Drag is how much time an activity <em>adds</em> to the project: set its duration to 0, re-solve, and take the difference. Float tells you what can slip; drag tells you what to attack.
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '0 12px 12px' }}>
            {v.dlSamples.map(s => (
              <button key={s.key} onClick={s.onClick} style={sx(s.style)}>
                <span style={{ fontWeight: 600, fontSize: 12.5 }}>{s.label}</span>
                <span style={{ fontFamily: mono, fontSize: 9.5, opacity: 0.75 }}>{s.sub}</span>
              </button>
            ))}
          </div>
        </div>
        <div style={{ ...card, padding: '10px 12px', fontSize: 11.5, lineHeight: 1.55, color: 'var(--muted)' }}>{v.dlNote}</div>
        {v.dlIsDataset ? (
          <>
            <div style={card}>
              <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)' }}>
                <span style={secLbl}>DRAG MODE</span>
              </div>
              <div style={{ display: 'flex', gap: 6, padding: '10px 12px' }}>
                {v.dlModeChips.map(c => <button key={c.key} onClick={c.onClick} style={sx(c.style)}>{c.label}</button>)}
              </div>
              <div style={{ padding: '0 12px 10px', fontSize: 11, lineHeight: 1.5, color: 'var(--muted)' }}>CPM drag ignores crews; AIRL drag re-levels with the current priority order — resource-constrained drag, which pure CPM tools cannot see.</div>
            </div>
            <div style={card}>
              <div style={{ padding: '10px 12px 7px', borderBottom: '1px solid var(--line)' }}>
                <span style={secLbl}>ACCELERATION WHAT-IF</span>
              </div>
              <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <select onChange={v.onCrashPick} value={v.crashSelId} style={{ fontSize: 12, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--text)' }}>
                  {v.crashOpts.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <input type="range" min="0" max={v.crashMax} step="1" value={v.crashCut} onChange={v.onCrashCut} style={{ flex: 1, accentColor: 'var(--bad)' }} />
                  <span style={{ fontFamily: mono, fontSize: 12, fontWeight: 600, width: 64, textAlign: 'right' }}>−{v.crashCut} d</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {v.crashRows.map(r => (
                    <div key={r.key} style={{ display: 'flex', justifyContent: 'space-between', fontFamily: mono, fontSize: 10.5, borderBottom: '1px dotted var(--line)', padding: '2px 0' }}>
                      <span style={{ color: 'var(--muted)' }}>{r.label}</span><span style={{ color: r.color, fontWeight: 600 }}>{r.value}</span>
                    </div>
                  ))}
                </div>
                <div style={{ borderRadius: 6, padding: '8px 10px', background: v.crashNetBg, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--on-ink)' }}>Net payoff</span>
                  <span style={{ fontFamily: mono, fontSize: 14, fontWeight: 700, color: 'var(--on-ink)' }}>{v.crashNet}</span>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </div>
      </Rail>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0 }}>
        {v.dlShowMini ? (
          <div style={{ flex: 'none', ...card }}>
            <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'baseline', gap: 12, borderBottom: '1px solid var(--line)' }}>
              <span style={secLbl}>SAMPLE SCHEDULE</span>
              <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{v.dlCaption}</span>
              <div style={{ flex: 1 }} />
              <span style={{ fontFamily: mono, fontSize: 11, fontWeight: 600, color: 'var(--bad-ink)' }}>{v.dlDurLabel}</span>
            </div>
            <div style={{ padding: '8px 14px 12px', overflowX: 'auto' }}>
              <svg width={v.dlW} height={v.dlH} style={{ display: 'block' }}>
                <defs>
                  <marker id="arr2" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M0,0 L8,4 L0,8 z" fill="var(--dim)" />
                  </marker>
                </defs>
                {v.dlBands.map(b => <rect key={b.key} x={b.x} y="16" width={b.w} height={v.dlHb} fill="var(--card-2)" />)}
                {v.dlDayStrip.map(d => (
                  <g key={d.key}>
                    <text x={d.x} y="11" fontFamily={mono} fontSize="9" fill={d.fill} textAnchor="middle">{d.label}</text>
                    <line x1={d.lx} y1="16" x2={d.lx} y2={v.dlH} stroke="var(--track)" strokeWidth="1" />
                  </g>
                ))}
                {v.dlLinks.map(l => (
                  <g key={l.key}>
                    <path d={l.d} fill="none" stroke="var(--dim)" strokeWidth="1.1" opacity="0.7" markerEnd="url(#arr2)" />
                    <text x={l.tx} y={l.ty} fontFamily={mono} fontSize="8.5" fill="var(--dim)">{l.label}</text>
                  </g>
                ))}
                {v.dlBars.map(b => (
                  <g key={b.key}>
                    <rect x={b.x} y={b.y} width={b.w} height="18" rx="3" fill={b.fill} opacity={b.op} style={{ transition: 'x .45s cubic-bezier(.4,0,.2,1), width .45s cubic-bezier(.4,0,.2,1)' }} />
                    <text x={b.tx} y={b.ty} fontFamily="var(--font-sans)" fontSize="11" fontWeight="600" fill={b.tfill} textAnchor={b.anchor}>{b.label}</text>
                  </g>
                ))}
                {v.dlGhostBars.map(g => (
                  <rect key={g.key} x={g.x} y={g.y} width={g.w} height="18" rx="3" fill="none" stroke="var(--line-2)" strokeWidth="1" strokeDasharray="3 3" />
                ))}
              </svg>
            </div>
          </div>
        ) : null}

        <div style={{ flex: 1, minHeight: 0, ...card, display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '10px 14px 7px', display: 'flex', alignItems: 'center', gap: 12, borderBottom: '1px solid var(--line)' }}>
            <span style={secLbl}>DRAG CALCULATOR</span>
            <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{v.dlTableCaption}</span>
            <div style={{ flex: 1 }} />
            <button onClick={v.onDlRunAll} className="btn sm ink">Run all</button>
            <button onClick={v.onDlReset} className="btn sm ghost">Reset durations</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: dlGridCols, gap: '0 10px', padding: '7px 14px 5px', borderBottom: '1px solid var(--line)' }}>
            <span style={headCell}>ACTIVITY</span>
            <span style={headCell}>DRAG CALCULATOR</span>
            <span style={{ ...headCell, textAlign: 'right' }}>PROJECT W/ DUR</span>
            <span style={{ ...headCell, textAlign: 'right' }}>PROJECT W/ 0</span>
            <span style={{ ...headCell, textAlign: 'right' }}>DRAG</span>
            <span style={{ ...headCell, textAlign: 'right' }}>DRAG COST</span>
            <span style={{ ...headCell, textAlign: 'right' }}>FLOAT</span>
          </div>
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {v.dlRows.map(r => (
              <div key={r.key} style={{ display: 'grid', gridTemplateColumns: dlGridCols, gap: '0 10px', alignItems: 'center', padding: '5px 14px', borderBottom: '1px solid var(--line)', background: r.bg }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: r.dot, flex: 'none' }} />
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span>
                  <span style={{ fontFamily: mono, fontSize: 9.5, color: 'var(--muted)', flex: 'none' }}>{r.dur}d</span>
                </div>
                <button onClick={r.onZero} style={sx(r.btnStyle)}>{r.btn}</button>
                <span style={{ fontFamily: mono, fontSize: 11.5, textAlign: 'right', color: 'var(--text-2)' }}>{r.withD}</span>
                <span style={{ fontFamily: mono, fontSize: 11.5, textAlign: 'right', color: 'var(--text-2)' }}>{r.withoutD}</span>
                <span style={{ fontFamily: mono, fontSize: 12, fontWeight: 700, textAlign: 'right', color: r.dragColor }}>{r.drag}</span>
                <span style={{ fontFamily: mono, fontSize: 11.5, textAlign: 'right', color: r.dragColor }}>{r.dragCost}</span>
                <span style={{ fontFamily: mono, fontSize: 11, textAlign: 'right', color: 'var(--muted)' }}>{r.float}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
