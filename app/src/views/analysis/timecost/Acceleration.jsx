import React, { useRef, useState } from 'react';
import { accelPlan, planCuts, accelSummary, patchXER, ACCEL_PCT } from '../../../analysis/timecost/accel.js';
import { k } from '../../../analysis/timecost/model.js';
import { decodeXERBytes, projectToXER } from '../../../io/xer.js';
import { solveCPM } from '../../../engine/engine.js';
import { SetInSetup } from './SetupMoney.jsx';

// Acceleration box under the step log (F44): the applied crash cuts as an acceleration plan (≤ 20% of each
// remaining duration, never completed work), days saved vs the contract variance, price vs LD avoided, and the
// write-back of the plan into a new XER revision.
const tagSm = { fontSize: 9, padding: '1px 6px' };
const sgn = (v) => (v > 0 ? '+' : '') + v;

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Acceleration({ ctx, C }) {
  const { mo, cur } = C;
  const file = useRef(null);
  const [msg, setMsg] = useState('');
  const rows = accelPlan(mo.project, cur.cuts);
  const cuts = planCuts(rows);
  const log = cur.log, normal = log[0], now = log[log.length - 1];
  const main = (mo.inputs.contract || []).find(c => c.main);
  const money = mo.inputs.money || {};
  const s = accelSummary({ cal: mo.project.calendars[mo.project.defaultCal], day0: mo.day0, main, money, normal, now });
  const placeholder = mo.inputs.demo;
  const PH = placeholder ? <span className="tag warn" style={tagSm} data-testid="tc-accel-placeholder"><span className="dot" />placeholder rate</span> : null;
  const name = (mo.projectId + '-' + mo.rev + '-accelerated').replace(/[^\w.-]+/g, '_') + '.xer';

  const write = (text, from) => {
    const out = patchXER(text, cuts);
    download(name, out.text);
    setMsg('Wrote ' + name + ' from ' + from + ' · ' + out.patched + ' TASK durations changed · logic, lags and constraints copied unchanged');
  };
  const pick = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { write(decodeXERBytes(new Uint8Array(await f.arrayBuffer())), 'the picked XER'); } catch (err) { setMsg('Not written: ' + err.message); }
  };
  const fromSchedule = () => write(projectToXER(mo.project, solveCPM(mo.project), { start: mo.day0 }), 'the schedule on screen');

  return (
    <div style={{ margin: '6px 14px 10px', padding: '6px 10px', borderRadius: 8, background: '#F3EAD8', fontSize: 10.5, lineHeight: 1.45, color: '#3E4B41' }} data-testid="tc-accel">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">Acceleration · crash ≤ {ACCEL_PCT}%</span></div>
      {!rows.length ? <div className="cap">Apply crash steps or manual cuts to build a plan.</div> : <>
        <div className="mono" data-testid="tc-accel-rows">{rows.map(r => <span key={r.id} style={{ marginRight: 10, color: r.why ? '#B23A20' : undefined }}>{r.id} −{r.take}/{r.cap} wd{r.why ? ' (' + r.why + ')' : ''}</span>)}</div>
        <div className="mono" data-testid="tc-accel-days">saves <b>{s.saved} wd</b> · variance to contract {s.variance == null ? <SetInSetup ctx={ctx} field="contract" label="contract date" /> : sgn(s.variance) + ' wd'}{s.net != null && <> · net <b style={{ color: s.net >= 0 ? '#2F6B4F' : '#B23A20' }}>{sgn(s.net)} wd</b>{s.net >= 0 ? ' (recovered)' : ' still late'}</>}</div>
        <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }} data-testid="tc-accel-money">
          price <b>{k(s.price)}</b> vs LD avoided <b>{money.ldRate == null ? <SetInSetup ctx={ctx} field="ldRate" label="LD rate" /> : k(s.ldAvoided)}</b>
          {s.ldAvoided != null && s.price != null && <span style={{ color: s.ldAvoided >= s.price ? '#2F6B4F' : '#B23A20' }}>{s.ldAvoided >= s.price ? 'pays for itself' : 'costs more than it avoids'}</span>}{PH}
        </div>
        {rows.some(r => r.why) && <div className="cap" style={{ color: '#B23A20' }}>Capped cuts are written at the cap; days and price above are from the crash curve.</div>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
          <button className="btn ink sm" type="button" disabled={!Object.keys(cuts).length} onClick={() => file.current && file.current.click()} data-testid="tc-accel-write">Write XER from original…</button>
          <button className="btn ghost sm" type="button" disabled={!Object.keys(cuts).length} onClick={fromSchedule}>from schedule on screen</button>
          <input ref={file} type="file" accept=".xer" style={{ display: 'none' }} onChange={pick} />
        </div>
        {msg && <div className="mono" style={{ fontSize: 9.5, color: '#5C6B60' }}>{msg}</div>}
      </>}
    </div>);
}
