import React, { useMemo, useState } from 'react';
import './quality.css';
import { SCORECARD } from '../../../analysis/quality/demo.js';
import { scheduleOf } from '../../../analysis/quality/schedule.js';
import { runGuards } from '../../../analysis/quality/integrity.js';
import { buildScorecard, HEADLINE, DEFAULT_WEIGHTS, narrativeText } from '../../../analysis/quality/scorecard.js';
import { thresholdsOf } from './Quality.jsx';

// Assurance · Scorecard (Scorecard.dc.html, F10): file facts, 12 headline checks, WBS L1, float and link profiles,
// weighted composite with maturity, and the auto-written reading of the file.
const EDGE = { pass: '#2F6B4F', warn: '#C08A1E', fail: '#D9482B', 'n/c': '#B3A88C' };
const INK = { pass: '#2F6B4F', warn: '#9A6C12', fail: '#B4451F', 'n/c': '#8A8264' };
const WCOLS = '40px minmax(0, 1fr) 76px 56px 64px 56px 150px';

const weightsOf = p => (p && p.assurance && p.assurance.weights) || {};

export default function Scorecard({ ctx }) {
  const [editing, setEditing] = useState(null);
  const [runN, setRunN] = useState(0);
  const saved = weightsOf(ctx.project);
  const model = useMemo(() => {
    if (ctx.isDemo) return SCORECARD;
    const g = runGuards(ctx.project);
    if (g.blocked) return { blocked: g.blocked };
    return buildScorecard(scheduleOf(ctx.project, ctx.cpm), { meta: ctx.meta, startDate: ctx.startDate, thresholds: thresholdsOf(ctx.project), weights: saved });
  }, [ctx.isDemo, ctx.project, ctx.cpm, JSON.stringify(saved), JSON.stringify(thresholdsOf(ctx.project)), runN]);
  if (model.blocked) {
    return <div className="anq"><div className="panel" style={{ padding: 14, fontSize: 12, color: '#5C6B60' }} data-testid="scorecard-blocked"><b style={{ color: '#B4451F' }}>Not scored: circular logic.</b> {model.blocked.ids.join(' → ')} → {model.blocked.ids[0]}. Fix the loop on the Quality screen first.</div></div>;
  }
  const openCheck = no => { ctx.setAn('quality', { openRow: no }); ctx.go('assurance', 'quality'); };
  const c = model.counts;
  const maxBin = Math.max(1, ...model.floatBins.map(b => b.n));
  const maxType = Math.max(1, ...model.types.map(t => t.n));
  const saveWeights = () => {
    if (ctx.isDemo) { setEditing(null); return ctx.toast('Demo project · weights save on your own projects'); }
    const next = {};
    for (const h of HEADLINE) { const v = Math.max(0, Math.round(+editing[h.no] || 0)); if (v !== DEFAULT_WEIGHTS[h.no]) next[h.no] = v; }
    ctx.project.assurance = { ...(ctx.project.assurance || {}), weights: next };
    ctx.setAn('quality', { weights: next });
    setEditing(null);
    ctx.toast('Weights saved with this project');
  };
  const copy = () => {
    const t = narrativeText(model.narrative);
    if (typeof navigator !== 'undefined' && navigator.clipboard) navigator.clipboard.writeText(t).then(() => ctx.toast('Reading copied · paste it into the report'), () => ctx.toast('Copy blocked by the browser'));
  };
  const scoreTxt = model.score == null ? '—' : model.score.toFixed(1);

  return (
    <div className="anq" data-testid="scorecard-screen" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="panel" style={{ display: 'grid', gridTemplateColumns: '92px repeat(9, minmax(0, 1fr))', alignItems: 'center', gap: '0 12px', padding: '8px 14px' }}>
        <span className="lbl" style={{ color: '#14332C' }}>File facts</span>
        {model.facts.map(([k, v, sub]) => (
          <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}><span className="lbl">{k}</span>
            <b className="mono" style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v}{sub ? <span style={{ fontWeight: 400, color: '#8A8264' }}> {sub}</span> : null}</b></div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 460px', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div className="ph"><span className="lbl">Headline checks</span><span className="cap"><span style={{ color: '#2F6B4F' }}>{c.pass} pass</span> · <span style={{ color: '#9A6C12' }}>{c.warn} warn</span> · <span style={{ color: '#B4451F' }}>{c.fail} fail</span>{c['n/c'] ? ' · ' + c['n/c'] + ' not computable' : ''} · every number opens its activity list</span><div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" onClick={() => ctx.go('assurance', 'quality')}>Open in Quality ↗</button></div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 6, padding: '8px 14px 10px' }}>
              {model.cards.map(k => (
                <div key={k.no} className="card click" data-testid={'headline-' + k.no} onClick={() => openCheck(k.no)} style={{ borderLeft: '3px solid ' + EDGE[k.result], display: 'flex', flexDirection: 'column', gap: 1 }}>
                  <span className="lbl">{k.lbl}</span><b style={{ fontSize: 16, color: INK[k.result] }}>{k.value}</b>
                  <span className="mono" style={{ fontSize: 9.5, color: '#8A8264', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{k.sub}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div className="ph"><span className="lbl">WBS level 1</span><span className="cap">flags = activities failing any headline check or guard</span><div style={{ flexGrow: 1 }} /></div>
            <div className="tr h" style={{ gridTemplateColumns: WCOLS }}><span>WBS</span><span>Name</span><span className="n">Activities</span><span className="n">Done</span><span className="n">Critical</span><span className="n">Flags</span><span>Window</span></div>
            {model.wbs.map(w => (
              <div key={w.code} className="tr" style={{ gridTemplateColumns: WCOLS }}><span className="m">{w.code}</span><span>{w.name}</span><span className="n">{w.n}</span><span className="n">{w.done}</span>
                <span className="n" style={w.crit ? { color: '#D9482B' } : undefined}>{w.crit}</span><span className="n" style={w.flags ? { color: '#B4451F' } : undefined}>{w.flags}</span><span className="m" style={{ color: '#5C6B60' }}>{w.window}</span></div>
            ))}
            <div className="tr" style={{ gridTemplateColumns: WCOLS, borderBottom: 0, background: '#F6F0E2', fontWeight: 700 }}><span></span><span>Total</span><span className="n">{model.total.n}</span><span className="n">{model.total.done}</span><span className="n">{model.total.crit}</span><span className="n">{model.total.flags}</span><span className="m" style={{ color: '#5C6B60' }}>{model.total.window}</span></div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, flexGrow: 1, minHeight: 0 }}>
            <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div className="ph"><span className="lbl">Float distribution</span><span className="cap">{model.incN} incomplete · TF wd, own calendar</span></div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, padding: '8px 16px 0', height: 104 }}>
                {model.floatBins.map(b => (
                  <div key={b.lbl} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: 3, height: '100%' }}>
                    <span className="mono" style={{ fontSize: 10, ...(b.n ? { fontWeight: 600, color: b.red ? '#D9482B' : undefined } : { color: '#8A8264' }) }}>{b.n}</span>
                    {b.n ? <div style={{ width: '100%', height: Math.round((70 * b.n) / Math.max(5, maxBin)), background: b.red ? '#D9482B' : '#14332C', borderRadius: '3px 3px 0 0' }} /> : <div style={{ width: '100%', height: 2, background: '#E0D6C2', borderRadius: 2 }} />}
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, padding: '4px 16px 8px', borderTop: '1px solid #E0D6C2' }}>
                {model.floatBins.map(b => <span key={b.lbl} className="mono" style={{ flex: 1, textAlign: 'center', fontSize: 9.5, color: '#8A8264' }}>{b.lbl}</span>)}
              </div>
            </div>

            <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              <div className="ph"><span className="lbl">Relationships &amp; constraints</span><span className="cap">{model.L} links · {model.total.n} activities</span></div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12, padding: '8px 14px 10px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11.5 }}>
                  <span className="lbl">Type</span>
                  {model.types.map(t => (
                    <div key={t.t} style={{ display: 'grid', gridTemplateColumns: '26px 1fr 22px', alignItems: 'center', gap: 6 }}><b className="mono" style={{ fontSize: 10.5 }}>{t.t}</b>
                      <div style={{ height: 8, borderRadius: 4, background: t.t === 'FS' ? '#14332C' : t.n ? '#5C6B60' : '#E0D6C2', width: Math.max(2, Math.round((88 * t.n) / maxType)) + '%' }} />
                      <span className="mono" style={{ fontSize: 10.5, textAlign: 'right' }}>{t.n}</span></div>
                  ))}
                  <span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>successor incomplete: {model.fsPop} of {model.linkPop} FS</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 11.5 }}>
                  <span className="lbl">Constraints</span>
                  {model.cstr.map(k => (
                    <div key={k.lbl} style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...(k.none ? { color: '#8A8264' } : null) }}>{k.lbl}</span>
                      <b className="mono" style={{ fontSize: 10.5, color: k.hard ? '#B4451F' : k.none ? '#8A8264' : undefined }}>{k.n}</b></div>
                  ))}
                  <span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>primary + secondary slots</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div className="ph"><span className="lbl">Composite score</span><span className="cap">weighted · 12 checks · pass 1 · warn ½ · fail 0</span></div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18, padding: '10px 14px 6px' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}><b style={{ fontSize: 46, letterSpacing: '-1.5px', lineHeight: 1 }} data-testid="composite">{scoreTxt}</b><span className="mono" style={{ fontSize: 12, color: '#8A8264' }}>/100</span></div>
              <div style={{ flexGrow: 1, display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span className="lbl">Maturity</span><b style={{ fontSize: 15 }}>{model.maturity ? model.maturity.code + ' · ' + model.maturity.name : '—'}</b></div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 3 }}>
                  {[1, 2, 3, 4, 5].map(l => { const m = model.maturity ? model.maturity.level : 0; return <div key={l} style={{ height: 8, borderRadius: 2, background: l < m ? '#14332C' : l === m ? '#D9482B' : '#E0D6C2' }} />; })}
                </div>
                <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 3 }}>
                  {['L1 <40', 'L2 40', 'L3 65', 'L4 80', 'L5 90'].map((t, i) => <span key={t} style={{ fontSize: 9, ...(model.maturity && model.maturity.level === i + 1 ? { color: '#14332C', fontWeight: 600 } : { color: '#8A8264' }) }}>{t}</span>)}
                </div>
              </div>
            </div>
            <div className="mono" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '3px 10px', padding: '6px 14px 8px', fontSize: 11 }}>
              {HEADLINE.map(h => {
                const ch = model.changed.some(x => x.lbl === h.short);
                return editing ? (
                  <label key={h.no} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>{h.short}
                    <input className="inp" type="number" min="0" max="50" aria-label={h.short + ' weight'} value={editing[h.no]} onChange={e => setEditing({ ...editing, [h.no]: e.target.value })} style={{ width: 44, height: 20, fontSize: 11, padding: '0 4px' }} /></label>
                ) : <span key={h.no} style={ch ? { color: '#D9482B' } : undefined}>{h.short} <b>{model.weights[h.no]}</b></span>;
              })}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px 9px', borderTop: '1px solid #EAE0CC', background: '#F6F0E2', fontSize: 11, color: '#5C6B60' }}>
              {model.changed.length ? <><span style={{ width: 7, height: 7, borderRadius: '50%', background: '#D9482B', flex: 'none' }} /><span>{model.changed.map((x, i) => <React.Fragment key={x.lbl}>{i ? ' · ' : ''}{x.lbl} <b>{x.from} → {x.to}</b></React.Fragment>)} · score <b>{model.scoreDefault == null ? '—' : model.scoreDefault.toFixed(1)} → {scoreTxt}</b></span></>
                : <span>default weights · sum {HEADLINE.reduce((a, h) => a + model.weights[h.no], 0)}</span>}
              <div style={{ flexGrow: 1 }} />
              {editing ? <><button className="btn ghost sm" type="button" onClick={() => setEditing(null)}>Cancel</button><button className="btn primary sm" type="button" onClick={saveWeights}>Save weights</button></>
                : <button className="btn sm" type="button" onClick={() => setEditing({ ...model.weights })}>Edit weights</button>}
            </div>
          </div>

          <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flexGrow: 1, minHeight: 0 }}>
            <div className="ph"><span className="lbl">Reading the file</span><span className="tag warn"><span className="dot" />auto-written · review before issue</span><div style={{ flexGrow: 1 }} /></div>
            <div style={{ padding: '10px 14px 4px', display: 'flex', flexDirection: 'column', gap: 7, fontSize: 11.5, lineHeight: 1.55, color: '#3E4B41' }} data-testid="scorecard-reading">
              <b style={{ fontSize: 14, lineHeight: 1.35, color: '#16261F' }}>{model.narrative.head}</b>
              {model.narrative.lines.map((l, i) => (
                <span key={i}>{l.text} {l.cites.map((ci, j) => <React.Fragment key={j}>{j ? ' ' : ''}<span className="cite" style={ci.no ? { cursor: 'pointer' } : undefined} onClick={ci.no ? () => openCheck(ci.no) : undefined}>{ci.text}</span></React.Fragment>)}</span>
              ))}
            </div>
            <div style={{ flexGrow: 1 }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px 10px', borderTop: '1px solid #EAE0CC' }}><span className="mono" style={{ fontSize: 10, color: '#8A8264' }}>chips open the metric</span><div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" onClick={copy}>↓ Copy to report</button>
              <button className="btn ink sm" type="button" onClick={() => { setRunN(n => n + 1); ctx.toast(ctx.isDemo ? 'Demo reading · rewritten on your own projects' : 'Reading rewritten from ' + ctx.meta.rev); }}>Rewrite</button></div>
          </div>
        </div>
      </div>
    </div>
  );
}
