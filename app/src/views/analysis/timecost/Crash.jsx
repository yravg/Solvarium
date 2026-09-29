import React, { useState } from 'react';
import { wdBetween } from '../../../engine/engine.js';
import { idxDate, dateIdx, k, opsOf, replay, listScenarios, saveScenario } from '../../../analysis/timecost/model.js';
import { crashModel } from '../../../analysis/timecost/crash.js';
import { priceProject } from '../../../analysis/timecost/costs.js';
import { useCrash } from './useCrash.js';
import { SetInSetup } from './SetupMoney.jsx';
import Acceleration from './Acceleration.jsx';
import { NetworkPreview } from './Network.jsx';

// Time–Cost · Crash (TimeCost.dc.html): KPI cards, total cost vs duration curve, step log, manual cut, acceleration
// and the logic network preview. F20 engine, F21 screen, F44 acceleration box.
const LOG = '22px 54px minmax(0, 1fr) 36px 44px 48px 58px';
const CUT = '52px minmax(0, 1fr) 48px 54px 44px 44px 50px 50px 150px 110px';
const tagSm = { height: 18, padding: '0 7px', fontSize: 9.5, letterSpacing: '.04em' };
const mini = { height: 18, width: 20, padding: 0, justifyContent: 'center' };

export default function Crash({ ctx }) {
  const C = useCrash(ctx);
  const { mo, model, hist, cur, full, setHist } = C;
  const [cutBy, setCutBy] = useState({});
  const [scOpen, setScOpen] = useState(false);
  const names = Object.fromEntries(mo.project.activities.map(a => [a.id, a.name]));
  const defCal = mo.project.calendars[mo.project.defaultCal];
  const applied = cur.log, projected = full[full.length - 1].log;
  const normal = applied[0], now = applied[applied.length - 1], last = projected[projected.length - 1];
  const lc = model.leastCost(projected);
  const ld = last; // least duration = end of the fully crashed curve
  const fin = (r) => idxDate(mo.day0, r.end, { finish: true, short: true, time: false });
  const push = (states) => setHist([...hist, ...states]);
  const toLeast = () => { if (lc && lc.step > now.step) push(full.slice(1, lc.step - now.step + 1)); };
  const main = (mo.inputs.contract || []).find(c => c.main);
  const indirectSet = mo.inputs.money && mo.inputs.money.indirectRateWeek > 0;
  const placeholder = mo.inputs.demo;
  const hard = hist.length === 1 && cur.stop && /hard constraint/.test(cur.stop);

  const saveSc = () => {
    const sc = { id: 'cs-' + Date.now(), name: 'Crash · ' + now.wd + ' wd · ' + (now.total == null ? 'no cost' : k(now.total)), createdAt: new Date().toISOString(), rev: mo.rev,
      inputs: mo.inputs, ops: opsOf(cur), softened: cur.softened && cur.softened.length > 0, end: now.end, wd: now.wd, total: now.total };
    saveScenario(mo.projectId, sc);
    ctx.toast && ctx.toast('Saved scenario "' + sc.name + '"');
  };
  const openSc = (sc) => {
    const price = priceProject(mo.project, mo.cpm, sc.inputs, null);
    const m2 = crashModel(mo.project, sc.inputs, { normalDirect: price.direct, coverage: price.coverage.state });
    const s = replay(m2, sc.ops, sc.softened);
    ctx.toast && ctx.toast('Reopened "' + sc.name + '" · ' + s.log[s.log.length - 1].wd + ' wd · ' + k(s.log[s.log.length - 1].total) + (JSON.stringify(sc.inputs) !== JSON.stringify(mo.inputs) ? ' · with the inputs it was run with' : ''));
    ctx.setAn('timecost', { scenario: { name: sc.name, state: s } });
    setScOpen(false);
  };
  const scenarios = listScenarios(mo.projectId);
  const opened = ctx.an.timecost && ctx.an.timecost.scenario;

  const kpi = (lbl, r, d, extra) => (
    <div className="kpi" style={{ width: 186, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2, height: 62, padding: '0 14px', ...(extra || {}) }}>
      <span className="lbl">{lbl}</span>
      {r ? <span className="v" style={extra && extra.vColor ? { color: extra.vColor } : null}>{r.wd}<small>wd · {fin(r)} 17:00</small></span> : <span className="v mono" style={{ fontSize: 15, color: '#8A8264' }}>none</span>}
      <span className="d">{d}</span>
    </div>);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="tc-crash">
      <div style={{ display: 'flex', alignItems: 'stretch', gap: 10, padding: '10px 14px 0', flexWrap: 'wrap' }}>
        {kpi('Normal', normal, normal.total == null ? 'direct ' + k(normal.direct) + ' · ' + model.label : k(normal.total) + ' = ' + normal.direct.toFixed(1) + ' + ' + normal.indirect.toFixed(1) + ' ind')}
        {kpi('Current', now, (now.total == null ? model.label : k(now.total)) + ' · ' + (applied.length - 1) + ' steps · +' + k(now.added), { borderColor: '#14332C', boxShadow: 'inset 0 -3px 0 #D9482B' })}
        {kpi('Least cost', lc, lc ? k(lc.total) + ' · after step ' + lc.step : !indirectSet ? 'needs the indirect rate' : !model.endGiven ? 'needs the end milestone' : model.label + ' · not priced', { borderColor: '#B7CFC0', vColor: '#2F6B4F' })}
        {kpi('Least duration', ld, (ld.total == null ? '' : k(ld.total) + ' · ') + (projected.length - 1) + ' steps · ' + (mo.inputs.crashLimitPct ?? 20) + '% cap')}
        <div className="kpi" style={{ width: 186, boxSizing: 'border-box', borderStyle: 'dashed', borderColor: '#D9B868', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2, height: 62, padding: '0 14px' }}>
          <span className="lbl">Indirect rate</span>
          <span className="v mono" style={{ fontSize: 15, color: '#9A6E12' }}>{indirectSet ? k(mo.inputs.money.indirectRateWeek) : <SetInSetup ctx={ctx} field="indirectRateWeek" label="indirect rate" />}</span>
          <span className="d">per week · {indirectSet ? (placeholder ? 'demo value' : 'entered') + ' · ' + k(mo.inputs.money.indirectRateWeek / 7, 2) + '/cd' : 'set in project setup'}</span>
        </div>
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-end', gap: 6, position: 'relative' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {model.label !== 'optimal' && <span className={'tag ' + (model.label === 'best found' ? '' : 'bad')} style={tagSm} data-testid="tc-label"><span className="dot" />{model.label}</span>}
            {placeholder && <span className="tag warn" style={tagSm}><span className="dot" />placeholder rate · every cost below</span>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="mono" style={{ width: 270, fontSize: 9, lineHeight: 1.3, color: '#8A8264', textAlign: 'right' }}>set in Project setup by the planner / contract engineer · demo value on demo projects</span>
            {scenarios.length > 0 && <button className="btn sm" type="button" onClick={() => setScOpen(o => !o)}>Scenarios ({scenarios.length}) ▾</button>}
            <button className="btn primary" type="button" onClick={saveSc} data-testid="tc-save-scenario">Save as scenario</button>
          </div>
          {scOpen && (
            <div className="panel" style={{ position: 'absolute', top: '100%', right: 0, zIndex: 5, minWidth: 320, boxShadow: '0 8px 24px rgba(0,0,0,.12)' }}>
              {scenarios.map(sc => <div key={sc.id} className="tr" style={{ gridTemplateColumns: 'minmax(0,1fr) 60px', cursor: 'pointer' }} onClick={() => openSc(sc)}><span>{sc.name}</span><span className="m">{sc.rev}</span></div>)}
            </div>)}
        </div>
      </div>
      {(model.warnings.length > 0 || hard || opened) && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 14px 0', flexWrap: 'wrap', fontSize: 11 }}>
          {model.warnings.map(w => <span key={w} className="tag warn" style={tagSm}><span className="dot" />{w}</span>)}
          {hard && <><span className="tag bad" style={tagSm}><span className="dot" />{cur.stop}</span><button className="btn sm" type="button" onClick={() => setHist([model.soften()])}>Soften constraints (what-if)</button></>}
          {opened && <span className="tag ok" style={tagSm}><span className="dot" />scenario "{opened.name}" · {opened.state.log[opened.state.log.length - 1].wd} wd · {k(opened.state.log[opened.state.log.length - 1].total)}</span>}
          {cur.softened && cur.softened.length > 0 && <span className="tag warn" style={tagSm}><span className="dot" />what-if · softened {cur.softened.join(', ')}</span>}
        </div>)}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 520px', gridTemplateRows: '318px minmax(260px, 1fr)', gap: 10, padding: '10px 14px 12px', flexGrow: 1, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">Total cost vs duration</span><span className="cap">direct + indirect per step · LD is computed downstream from the register</span><div style={{ flexGrow: 1 }} />
            <button className="btn ink sm" type="button" disabled={!!cur.stop} onClick={() => push([full[1]].filter(Boolean))} data-testid="tc-step">Crash one step ▸</button>
            <button className="btn ink sm" type="button" disabled={!lc || lc.step <= now.step} onClick={toLeast} data-testid="tc-least">To least cost ▸</button>
            <button className="btn sm" type="button" disabled={full.length < 2} onClick={() => push(full.slice(1))} data-testid="tc-full">Fully crash</button></div>
          <Curve applied={applied} projected={projected} lc={lc} ld={ld} now={now} fin={fin} mo={mo} main={main} defCal={defCal} />
          <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '4px 14px 8px', fontSize: 10.5, color: '#5C6B60', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 16, height: 2, background: '#14332C', display: 'inline-block' }} />applied</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 16, height: 0, borderTop: '2px dashed #14332C', display: 'inline-block' }} />projected</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 9, height: 9, borderRadius: '50%', background: '#2F6B4F', display: 'inline-block' }} />least cost</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 9, height: 9, borderRadius: '50%', border: '1.5px solid #14332C', boxSizing: 'border-box', display: 'inline-block' }} />least duration</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 9, height: 9, borderRadius: '50%', background: '#D9482B', display: 'inline-block' }} />current</span>
            <div style={{ flexGrow: 1 }} />
            <span>indirect = <span style={{ color: '#9A6E12' }}>{indirectSet ? k(mo.inputs.money.indirectRateWeek) + '/wk ÷ 7' : '‹indirect rate›'}</span> × calendar days to {model.endId}</span>
            {placeholder && <span className="tag warn" style={tagSm}><span className="dot" />placeholder rate</span>}
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">Step log</span><span className="cap">{applied.length - 1} applied · {projected.length - 1 - (applied.length - 1)} projected</span><div style={{ flexGrow: 1 }} />
            <button className="btn sm" type="button" disabled={hist.length < 2} onClick={() => setHist(hist.slice(0, -1))} data-testid="tc-undo">↶ Undo</button>
            <button className="btn ghost sm" type="button" disabled={hist.length < 2} onClick={() => setHist([hist[0]])}>Reset</button></div>
          <div className="tr h" style={{ gridTemplateColumns: LOG, gap: 6 }}><span>#</span><span>Type</span><span>Activity</span><span>Cut</span><span>Slope</span><span>Finish</span><span>Total</span></div>
          <div style={{ overflow: 'auto', flex: '1 1 auto', minHeight: 0 }}>
            {applied.slice(1).map(r => <LogRow key={'a' + r.step} r={r} names={names} lc={lc} ld={ld} />)}
            {projected.length > applied.length && <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 14px 2px' }}><span className="lbl">Projected from step {now.step}</span><div style={{ flexGrow: 1, borderTop: '1px dashed #D8CDB8' }} /></div>}
            {projected.slice(applied.length).map(r => <LogRow key={'p' + r.step} r={r} names={names} lc={lc} ld={ld} projected />)}
            {(full[full.length - 1].stop || cur.stop) && <div className="mono" style={{ padding: '4px 14px', fontSize: 9.5, color: '#8A8264' }}>stops: {cur.stop || full[full.length - 1].stop}</div>}
          </div>
          <Acceleration ctx={ctx} C={C} />
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">Manual cut</span><span className="cap">crash candidates · remaining work on and near the driving path · current state</span><div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10, color: '#8A8264' }}>slope in k per wd</span></div>
          <div className="tr h" style={{ gridTemplateColumns: CUT, gap: 6 }}><span>ID</span><span>Activity</span><span>Path</span><span>Normal</span><span>Limit {mo.inputs.crashLimitPct ?? 20}%</span><span>Cut</span><span>Slope</span><span>TF</span><span>Cut by</span><span>Status</span></div>
          <div style={{ overflow: 'auto', flex: '1 1 auto', minHeight: 0 }}>
            {model.candidates(cur).map(c => {
              const n = Math.min(cutBy[c.id] ?? (c.room ? 1 : 0), c.room);
              const lastManual = [...applied].reverse().find(r => r.type === 'manual' && r.acts[0] === c.id);
              const noTime = lastManual && lastManual.noTime;
              return (
                <div key={c.id} className="tr" style={{ gridTemplateColumns: CUT, gap: 6, background: noTime ? '#FBF1DC' : undefined }} data-testid={'tc-cand-' + c.id}>
                  <b className="mono">{c.id}</b><span>{c.name}</span><span className="m">{c.path}</span><span className="m">{c.normal} wd</span><span className="m">{c.limit}</span><span className="m">{c.cut}</span>
                  <span className="m">{c.slope.toFixed(1)}</span>{c.tf ? <b className="mono" style={{ color: '#9A6E12' }}>+{c.tf}</b> : <span className="m">0</span>}
                  {c.room && c.eligible ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button className="btn sm" type="button" style={mini} onClick={() => setCutBy({ ...cutBy, [c.id]: Math.max(1, n - 1) })}>−</button>
                      <b className="mono" style={{ width: 18, textAlign: 'center' }}>{n}</b>
                      <button className="btn sm" type="button" style={mini} onClick={() => setCutBy({ ...cutBy, [c.id]: Math.min(c.room, n + 1) })}>+</button>
                      <button className="btn ink sm" type="button" style={{ height: 18, padding: '0 8px', fontSize: 10.5 }} onClick={() => push([model.manual(cur, c.id, n)])}>Cut ▸</button>
                    </div>) : <span className="mono" style={{ color: '#B3A88C' }}>—</span>}
                  {noTime ? <span><span className="tag warn" style={tagSm}>bought no time</span></span>
                    : <span className="mono" style={{ fontSize: 10, color: c.room ? '#5C6B60' : '#8A8264' }}>{!c.eligible ? 'left out' : c.room ? c.room + ' wd left' : 'at crash limit'}</span>}
                </div>);
            })}
          </div>
          <div style={{ padding: '6px 14px 10px', fontSize: 10.5, color: '#5C6B60' }}>Path 1 = the driving path to {model.endId}; higher paths have more float. Limit = {mo.inputs.crashLimitPct ?? 20}% of remaining duration; slopes and limits set in Project setup{placeholder ? ' (demo values)' : ''}. Each cut re-runs CPM; the log flags a cut that bought no time.</div>
        </div>

        <NetworkPreview ctx={ctx} C={C} />
      </div>
    </div>
  );
}

function LogRow({ r, names, lc, ld, projected }) {
  const label = r.acts.map(id => id + ' ' + (names[id] || '')).join(' + ') + (r.lengthen.length ? ' · give back ' + r.lengthen.join(', ') : '');
  const manual = r.type === 'manual';
  return (<>
    <div className="tr" style={{ gridTemplateColumns: LOG, gap: 6, height: 21, ...(manual ? { background: '#FBF1DC', borderBottom: r.noTime ? 0 : undefined } : {}), ...(projected ? { color: '#5C6B60', fontStyle: 'italic' } : {}) }}>
      <span className="mono" style={{ color: manual ? '#9A6E12' : '#8A8264' }}>{r.step}</span>
      <span className="mono" style={{ fontSize: 10, color: manual ? '#9A6E12' : undefined }}>{projected ? r.kind : r.type}</span>
      <span title={label}>{label}{lc && lc.step === r.step && <span className="tag ok" style={{ ...tagSm, marginLeft: 4, fontStyle: 'normal' }}>least cost</span>}{ld && ld.step === r.step && <span className="tag" style={{ ...tagSm, marginLeft: 4, fontStyle: 'normal' }}>least duration</span>}</span>
      <span className="mono">−{r.cut}</span><span className="mono">{r.slope == null ? '—' : r.slope.toFixed(1)}</span><span className="mono">{r.wd} wd</span>
      {lc && lc.step === r.step ? <b className="mono" style={{ color: '#2F6B4F' }}>{r.total.toFixed(1)}</b> : <span className="mono">{r.total == null ? '—' : r.total.toFixed(1)}</span>}
    </div>
    {r.noTime && <div className="mono" style={{ padding: '0 14px 3px 96px', fontSize: 9.5, color: '#9A6E12', background: '#FBF1DC', borderBottom: '1px solid #EFE6D4' }}>{r.why}</div>}
  </>);
}

function Curve({ applied, projected, lc, ld, now, fin, mo, main, defCal }) {
  const W = 850, H0 = 14, H1 = 206, X0 = 50, X1 = 830;
  const priced = projected[0].total != null;
  const val = (r) => (priced ? r.total : r.added);
  const wds = projected.map(r => r.wd), vals = projected.map(val);
  let lo = Math.min(...wds), hi = Math.max(...wds);
  const DD = mo.project.dataDate | 0;
  const ldWd = main && main.ldDate ? wdBetween(defCal, DD, dateIdx(mo.day0, main.ldDate) + 1) : null;
  const cWd = main && main.contractDate ? wdBetween(defCal, DD, dateIdx(mo.day0, main.contractDate) + 1) : null;
  for (const w of [ldWd, cWd]) if (w != null && w >= lo - 3 && w <= hi + 3) { lo = Math.min(lo, w); hi = Math.max(hi, w); }
  if (hi === lo) { hi += 1; lo -= 1; }
  const vmin = Math.min(...vals), vmax = Math.max(...vals), pad = Math.max(1, (vmax - vmin) * 0.15);
  const y0 = vmin - pad, y1 = vmax + pad;
  const pad2 = (X1 - X0) / (hi - lo + 1) / 2;
  const x = (w) => X1 - pad2 - (hi - w) * (X1 - X0 - 2 * pad2) / (hi - lo || 1);
  const y = (v) => H1 - (v - y0) * (H1 - H0 - 13) / (y1 - y0 || 1);
  const ticks = []; const stepV = niceStep((y1 - y0) / 6);
  for (let v = Math.ceil(y0 / stepV) * stepV; v <= y1; v += stepV) ticks.push(v);
  const pts = (rs) => rs.map(r => x(r.wd).toFixed(2) + ',' + y(val(r)).toFixed(2)).join(' ');
  const proj = projected.slice(applied.length - 1);
  const xs = []; for (let w = lo; w <= hi; w++) xs.push(w);
  const everyX = Math.ceil(xs.length / 16);
  const lbl = (r) => r.wd + ' wd · ' + fin(r) + ' · ' + (priced ? k(val(r)) : '+' + k(val(r)));
  return (
    <div style={{ padding: '6px 14px 0 8px' }}>
      <svg viewBox={`0 0 ${W} 236`} width="100%" height="236" style={{ display: 'block', fontFamily: "'IBM Plex Mono', monospace" }} data-testid="tc-curve">
        <line x1={X0} y1={H1} x2={X1} y2={H1} stroke="#C9BDA3" />
        {ticks.map(v => <g key={v}><line x1={X0} y1={y(v)} x2={X1} y2={y(v)} stroke="#EFE6D4" /><text x={44} y={y(v) + 3} fontSize="9" fill="#8A8264" textAnchor="end">{v.toFixed(stepV < 1 ? 1 : 0)}k</text></g>)}
        {ldWd != null && ldWd >= lo && ldWd <= hi && <><line x1={x(ldWd)} y1={H0} x2={x(ldWd)} y2={H1} stroke="#D9482B" strokeWidth="1.2" /><text x={x(ldWd) + 5} y={16} fontSize="9" fill="#B23A20" fontWeight="600">LD date {main.ldDate.slice(8, 10)}/{main.ldDate.slice(5, 7)} · register</text></>}
        {cWd != null && cWd >= lo && cWd <= hi && cWd !== ldWd && <><line x1={x(cWd)} y1={H0} x2={x(cWd)} y2={H1} stroke="#B23A20" strokeDasharray="1 3" /><text x={x(cWd) + 5} y={16} fontSize="9" fill="#B23A20">contract {main.contractDate.slice(8, 10)}/{main.contractDate.slice(5, 7)}</text></>}
        <polyline points={pts(applied)} fill="none" stroke="#14332C" strokeWidth="2.2" />
        {proj.length > 1 && <polyline points={pts(proj)} fill="none" stroke="#14332C" strokeWidth="1.6" strokeDasharray="6 4" />}
        <g fill="#14332C">{applied.map(r => <circle key={r.step} cx={x(r.wd)} cy={y(val(r))} r="4" />)}</g>
        <g fill="#FBF7EE" stroke="#14332C" strokeWidth="1.5">{proj.slice(1).map(r => <circle key={r.step} cx={x(r.wd)} cy={y(val(r))} r="3.5" />)}</g>
        {lc && <><circle cx={x(lc.wd)} cy={y(val(lc))} r="4.5" fill="#2F6B4F" /><circle cx={x(lc.wd)} cy={y(val(lc))} r="9" fill="none" stroke="#2F6B4F" strokeWidth="1.5" />
          <text x={Math.min(700, Math.max(160, x(lc.wd)))} y={H1 - 7} fontSize="10" fill="#2F6B4F" textAnchor="middle" fontWeight="700">Least cost{lc.step === ld.step ? ' = least duration' : ''} · {lbl(lc)}</text></>}
        {ld.step !== 0 && <><circle cx={x(ld.wd)} cy={y(val(ld))} r="9" fill="none" stroke="#14332C" strokeWidth="1.5" />
          {!(lc && lc.step === ld.step) && <text x={Math.min(560, x(ld.wd) + 14)} y={Math.max(44, y(val(ld)) - 14)} fontSize="10" fill="#14332C" fontWeight="600">Least duration · {lbl(ld)}</text>}</>}
        <text x={820} y={32} fontSize="10" fill="#14332C" textAnchor="end" fontWeight="600">Normal · {lbl(projected[0])}</text>
        <circle cx={x(now.wd)} cy={y(val(now))} r="5" fill="#D9482B" />
        {now.step > 0 && <text x={Math.max(250, x(now.wd) - 11)} y={y(val(now)) - 6} fontSize="10" fill="#B23A20" fontWeight="700" textAnchor="end">Current · {now.wd} wd · {priced ? k(val(now)) : '+' + k(val(now))}</text>}
        {now.noTime && <text x={Math.max(250, x(now.wd) - 11)} y={y(val(now)) + 7} fontSize="9" fill="#B23A20" textAnchor="end">step {now.step} · {now.acts[0]} cut bought no time</text>}
        {xs.map((w, i) => (i % everyX === 0 ? <text key={w} x={x(w)} y={222} fontSize="9" fill="#8A8264" textAnchor="middle">{w}</text> : null))}
        <text x={830} y={234} fontSize="9" fill="#8A8264" textAnchor="end">remaining duration from {idxDate(mo.day0, DD, { short: true })} · wd{priced ? '' : ' · y = added direct cost (not priced)'}</text>
      </svg>
    </div>);
}
function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1))), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

Crash.caption = (ctx) => <span className="mono" style={{ fontSize: 10.5, color: '#8A8264' }}>{ctx.meta.rev} · DD {ctx.meta.dataDate} · remaining work only · costs in k{ctx.isDemo ? ' (demo)' : ''} · CPM on the day grid</span>;
