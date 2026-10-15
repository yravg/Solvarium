// F66 > Spider risk tab (help wave C): common risks (Start, Off schedule, risk periods, risk exceptions), triggers with states (diagram +
// description table), user-defined areas with conditions (Area table), the distribution table, trigger-state impact and the Risk Gantt create /
// delete. Logic: analysis/risk/spiderRisk.js. Common risks and trigger states change the run; the areas, the diagram, the distribution table and the
// Risk Gantt copy are read-outs and say so on screen.
import React from 'react';
import * as S from '../../analysis/risk/spiderRisk.js';
import { inputsOf, riskGantt } from '../logic/mcSetup.js';
import { Sec, Btn, Chip, Num, Txt, Sel } from './c09kit.jsx';

const split = (v) => String(v || '').split(/[\s,;]+/).filter(Boolean);
const f1 = (x) => (Math.round(x * 10) / 10).toString();
const nextId = (list, p) => { let i = list.length + 1; while (list.some(x => x.id === p + i)) i++; return p + i; };

export default function F66Spider({ api, project, setup, upd, view, ro }) {
  const t = api.t, sp = S.spiderOf(setup), probs = S.problems(sp);
  const put = (patch, label) => upd({ spider: { ...sp, day0: sp.day0 || new Date(api.app.startUTC ? api.app.startUTC() : Date.UTC(2024, 6, 15)).toISOString().slice(0, 10), ...patch } }, label || t('ws.wc.sr_title'));
  const common = (patch, label) => put({ common: { ...sp.common, ...patch } }, label);
  const date = (v, onChange, tid, label) => <input type="date" value={v || ''} disabled={ro} aria-label={label} data-testid={tid} onChange={e => onChange(e.target.value)} />;
  const [dia, setDia] = React.useState(false);
  const ro_ = (key) => <span data-testid={'f66-sr-ro-' + key}><Chip kind="na">{t('ws.wc.sr_readout')}</Chip></span>;
  const periodTable = (kind, list, label) => (
    <div data-testid={'f66-sr-' + kind}>
      <b>{label}</b>
      {list.map(p => (
        <div key={p.id} className="c4-row" data-testid={'f66-sr-' + kind + '-' + p.id}>
          <span className="c4-mono">{p.id}</span>{date(p.from, v => common({ [kind]: list.map(x => (x.id === p.id ? { ...x, from: v } : x)) }), 'f66-sr-' + kind + '-from-' + p.id, t('ws.wc.sr_from'))}
          {date(p.to, v => common({ [kind]: list.map(x => (x.id === p.id ? { ...x, to: v } : x)) }), 'f66-sr-' + kind + '-to-' + p.id, t('ws.wc.sr_to'))}
          <Txt value={(p.events || []).join(', ')} width={120} placeholder={t('ws.wc.sr_events_all')} label={t('ws.wc.sr_events')} onChange={v => common({ [kind]: list.map(x => (x.id === p.id ? { ...x, events: split(v) } : x)) })} testid={'f66-sr-' + kind + '-ev-' + p.id} />
          <Btn kind="link" disabled={ro} onClick={() => common({ [kind]: list.filter(x => x.id !== p.id) })}>{t('ws.mc.remove')}</Btn>
        </div>))}
      <Btn disabled={ro} onClick={() => common({ [kind]: [...list, { id: nextId(list, kind === 'periods' ? 'RP' : 'RX'), from: sp.day0 || '2024-07-15', to: sp.day0 || '2024-07-15', events: [] }] })} data-testid={'f66-sr-' + kind + '-add'}>{t('ws.mc.add')}</Btn>
    </div>);
  const setTrig = (id, patch) => put({ triggers: sp.triggers.map(x => (x.id === id ? { ...x, ...patch } : x)) }, t('ws.wc.sr_triggers'));
  const setState = (tid, sid, patch) => setTrig(tid, { states: sp.triggers.find(x => x.id === tid).states.map(s => (s.id === sid ? { ...s, ...patch } : s)) });
  const gantt = view ? riskGantt(view.res, project) : null;
  const impact = view && sp.triggers.length ? S.triggerImpact(view.res, sp.triggers) : [];
  const areaRows = view && sp.areas.length ? S.areaRows(view.res, project, sp.areas) : [];
  const dist = S.distRows(inputsOf(project, setup).inputs);
  const dg = dia ? S.triggerDiagram(sp.triggers) : null;
  return (
    <div data-testid="f66-spider">
      {probs.length ? <div role="alert" className="c4-note" data-testid="f66-sr-problems">{probs.map(p => t('ws.wc.sr_err_' + p.key) + ' (' + p.id + ')').join(' · ')}</div> : null}

      <Sec title={t('ws.wc.sr_common')} testid="f66-sr-common">
        <div className="c4-note">{t('ws.wc.sr_common_hint')}</div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', fontSize: 12 }}>
          {t('ws.wc.sr_start')}{date(sp.common.start, v => common({ start: v }), 'f66-sr-start', t('ws.wc.sr_start'))}
          {t('ws.wc.sr_off')}<Txt value={sp.common.offSchedule.join(', ')} width={140} placeholder="E1, E2" label={t('ws.wc.sr_off')} onChange={v => common({ offSchedule: split(v) })} testid="f66-sr-off" />
        </div>
        {periodTable('periods', sp.common.periods, t('ws.wc.sr_periods'))}
        {periodTable('exceptions', sp.common.exceptions, t('ws.wc.sr_exceptions'))}
      </Sec>

      <Sec title={t('ws.wc.sr_triggers')} testid="f66-sr-triggers">
        <div className="c4-note">{t('ws.wc.sr_trig_hint')}</div>
        {sp.triggers.map(tr => (
          <div key={tr.id} data-testid={'f66-sr-trig-' + tr.id} style={{ marginBottom: 8 }}>
            <div className="c4-row"><b>{tr.id}</b><Txt value={tr.name || ''} width={140} placeholder={t('ws.wc.sr_name')} label={t('ws.wc.sr_name')} onChange={v => setTrig(tr.id, { name: v })} testid={'f66-sr-trig-name-' + tr.id} />
              <Btn disabled={ro} onClick={() => setTrig(tr.id, { states: [...tr.states, { id: nextId(tr.states, 'S'), name: '', prob: 0, acts: [], o: 0, ml: 0, p: 0, cost: 0 }] })} data-testid={'f66-sr-state-add-' + tr.id}>{t('ws.wc.sr_state_add')}</Btn>
              <Btn kind="link" disabled={ro} onClick={() => put({ triggers: sp.triggers.filter(x => x.id !== tr.id) })}>{t('ws.mc.remove')}</Btn></div>
            <table className="c4-tbl"><thead><tr><th>{t('ws.wc.sr_state')}</th><th>{t('ws.wc.sr_name')}</th><th className="n">%</th><th>{t('ws.mc.e_acts')}</th><th className="n">O</th><th className="n">ML</th><th className="n">P</th><th className="n">{t('ws.mc.e_cost')}</th><th aria-label={t('ws.mc.remove')} /></tr></thead>
              <tbody>{tr.states.map(s => (
                <tr key={s.id} data-testid={'f66-sr-st-' + tr.id + '-' + s.id}><td><b>{s.id}</b></td>
                  <td><Txt value={s.name || ''} width={90} label={t('ws.wc.sr_name')} onChange={v => setState(tr.id, s.id, { name: v })} /></td>
                  <td className="n"><Num value={s.prob} width={52} min={0} max={100} onChange={v => setState(tr.id, s.id, { prob: v })} testid={'f66-sr-st-prob-' + tr.id + '-' + s.id} /></td>
                  <td><Txt value={s.acts.join(', ')} width={100} label={t('ws.mc.e_acts')} onChange={v => setState(tr.id, s.id, { acts: split(v) })} testid={'f66-sr-st-acts-' + tr.id + '-' + s.id} /></td>
                  {['o', 'ml', 'p', 'cost'].map(k => <td key={k} className="n"><Num value={s[k]} width={46} onChange={v => setState(tr.id, s.id, { [k]: v })} /></td>)}
                  <td><Btn kind="link" disabled={ro} onClick={() => setTrig(tr.id, { states: tr.states.filter(x => x.id !== s.id) })}>{t('ws.mc.remove')}</Btn></td></tr>))}</tbody></table>
          </div>))}
        <Btn disabled={ro} onClick={() => put({ triggers: [...sp.triggers, { id: nextId(sp.triggers, 'T'), name: '', states: [] }] })} data-testid="f66-sr-trig-add">{t('ws.wc.sr_trig_add')}</Btn>
        {sp.triggers.length ? (<>
          <div style={{ marginTop: 8 }}><b>{t('ws.wc.sr_table')}</b> {ro_('table')}
            <table className="c4-tbl" data-testid="f66-sr-desc"><thead><tr><th>{t('ws.wc.sr_trigger')}</th><th>{t('ws.wc.sr_state')}</th><th className="n">%</th><th>{t('ws.mc.e_acts')}</th></tr></thead>
              <tbody>{S.triggerTable(sp.triggers).map(r => <tr key={r.trigger + r.state}><td>{r.name}</td><td>{r.stateName}</td><td className="n">{r.prob}</td><td>{r.acts.join(', ')}</td></tr>)}</tbody></table></div>
          <div style={{ marginTop: 8 }}><Btn onClick={() => setDia(!dia)} data-testid="f66-sr-dia-btn">{t('ws.wc.sr_diagram')}</Btn> {ro_('diagram')}
            {dg ? (
              <svg role="img" aria-label={t('ws.wc.sr_diagram')} data-testid="f66-sr-diagram" width="100%" viewBox={`0 0 ${40 + 150 * (1 + Math.max(1, ...sp.triggers.map(x => x.states.length)))} ${20 + 44 * sp.triggers.length}`} style={{ maxWidth: 760 }}>
                {dg.nodes.filter(n => n.kind === 'state').map(n => { const p = dg.nodes.find(x => x.id === n.id.split(':')[0]); return <line key={n.id} x1={10 + 150 * p.col + 120} y1={20 + 44 * p.row} x2={10 + 150 * n.col} y2={20 + 44 * n.row} stroke="#8A8264" />; })}
                {dg.nodes.map(n => <g key={n.id}><rect x={10 + 150 * n.col} y={6 + 44 * n.row} width="120" height="28" rx="4" fill={n.kind === 'trigger' ? '#14332C' : '#F3EEDC'} stroke="#14332C" /><text x={16 + 150 * n.col} y={24 + 44 * n.row} fontSize="11" fill={n.kind === 'trigger' ? '#fff' : '#14332C'}>{n.label.slice(0, 18)}</text></g>)}
              </svg>) : null}
          </div>
        </>) : null}
        {impact.length ? (
          <div style={{ marginTop: 8 }} data-testid="f66-sr-impact"><b>{t('ws.wc.sr_impact')}</b>
            <table className="c4-tbl"><thead><tr><th>{t('ws.wc.sr_state')}</th><th className="n">{t('ws.wc.sr_fired')}</th><th className="n">{t('ws.wc.sr_delta')}</th><th className="n">{t('ws.wc.sr_p80d')}</th></tr></thead>
              <tbody>{impact.map(r => <tr key={r.id}><td>{r.trigger} / {r.state}</td><td className="n">{Math.round(r.share * 100)} %</td><td className="n">{f1(r.delta)}</td><td className="n">{f1(r.p80Delta)}</td></tr>)}</tbody></table></div>) : null}
      </Sec>

      <Sec title={t('ws.wc.sr_areas')} testid="f66-sr-areas">
        <div className="c4-note">{t('ws.wc.sr_areas_hint')} {ro_('areas')}</div>
        {sp.areas.map(a => (
          <div key={a.id} className="c4-row" data-testid={'f66-sr-area-' + a.id}><b>{a.id}</b>
            <Txt value={a.name || ''} width={100} placeholder={t('ws.wc.sr_name')} label={t('ws.wc.sr_name')} onChange={v => put({ areas: sp.areas.map(x => (x.id === a.id ? { ...x, name: v } : x)) })} />
            <Txt value={a.wbs || ''} width={100} placeholder="WBS" label="WBS" onChange={v => put({ areas: sp.areas.map(x => (x.id === a.id ? { ...x, wbs: v } : x)) })} testid={'f66-sr-area-wbs-' + a.id} />
            <Sel value={a.resource || ''} label={t('ws.wc.sr_resource')} options={[{ v: '', label: t('ws.wc.sr_any_res') }, ...(project.resources || []).map(r => ({ v: r.id, label: r.id }))]} onChange={v => put({ areas: sp.areas.map(x => (x.id === a.id ? { ...x, resource: v } : x)) })} />
            <Txt value={a.text || ''} width={100} placeholder={t('ws.wc.sr_text')} label={t('ws.wc.sr_text')} onChange={v => put({ areas: sp.areas.map(x => (x.id === a.id ? { ...x, text: v } : x)) })} />
            <Num value={a.minDur || 0} width={50} min={0} label={t('ws.wc.sr_mindur')} onChange={v => put({ areas: sp.areas.map(x => (x.id === a.id ? { ...x, minDur: v } : x)) })} />
            <span className="c4-mono" data-testid={'f66-sr-area-n-' + a.id}>{S.areaMembers(project, a).length} {t('ws.wc.sr_members')}</span>
            <Btn kind="link" disabled={ro} onClick={() => put({ areas: sp.areas.filter(x => x.id !== a.id) })}>{t('ws.mc.remove')}</Btn></div>))}
        <Btn disabled={ro} onClick={() => put({ areas: [...sp.areas, { id: nextId(sp.areas, 'AR'), name: '' }] })} data-testid="f66-sr-area-add">{t('ws.wc.sr_area_add')}</Btn>
        {areaRows.length ? (
          <table className="c4-tbl" data-testid="f66-sr-area-table"><thead><tr><th>{t('ws.wc.sr_area')}</th><th className="n">{t('ws.wc.sr_members')}</th><th className="n">{t('ws.wc.sr_maxcrit')}</th><th className="n">{t('ws.wc.sr_meancrit')}</th><th>{t('ws.wc.sr_events')}</th></tr></thead>
            <tbody>{areaRows.map(r => <tr key={r.id}><td>{r.name}</td><td className="n">{r.n}</td><td className="n">{r.maxCrit.toFixed(2)}</td><td className="n">{r.meanCrit.toFixed(2)}</td><td>{r.events.join(', ')}</td></tr>)}</tbody></table>) : null}
      </Sec>

      <Sec title={t('ws.wc.sr_dist')} testid="f66-sr-dist">
        <div className="c4-note">{t('ws.wc.sr_dist_hint')} {ro_('dist')}</div>
        <table className="c4-tbl"><thead><tr><th>ID</th><th>{t('ws.wc.sr_shape')}</th><th className="n">O</th><th className="n">ML</th><th className="n">P</th><th className="n">{t('ws.wc.sr_mean')}</th><th className="n">P10</th><th className="n">P50</th><th className="n">P90</th></tr></thead>
          <tbody>{dist.map(r => <tr key={r.id}><td>{r.id}</td><td>{r.dist}</td><td className="n">{r.o}</td><td className="n">{r.ml}</td><td className="n">{r.p}</td><td className="n">{f1(r.mean)}</td><td className="n">{f1(r.p10)}</td><td className="n">{f1(r.p50)}</td><td className="n">{f1(r.p90)}</td></tr>)}</tbody></table>
      </Sec>

      <Sec title={t('ws.wc.sr_gantt')} testid="f66-sr-gantt">
        <div className="c4-note">{t('ws.wc.sr_gantt_hint')} {ro_('gantt')}</div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Btn disabled={ro || !gantt} onClick={() => put({ gantt: S.createRiskGantt(gantt, new Date().toISOString().slice(0, 10)) })} data-testid="f66-sr-gantt-create">{t('ws.wc.sr_gantt_create')}</Btn>
          <Btn disabled={ro || !sp.gantt} onClick={() => put({ gantt: null })} data-testid="f66-sr-gantt-delete">{t('ws.wc.sr_gantt_delete')}</Btn>
          <span data-testid="f66-sr-gantt-state">{sp.gantt ? t('ws.wc.sr_gantt_kept', { n: sp.gantt.rows.length, at: sp.gantt.at }) : (gantt ? '' : t('ws.mc.norun'))}</span>
        </div>
      </Sec>
    </div>
  );
}
