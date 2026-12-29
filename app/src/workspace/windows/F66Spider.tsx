// F66 > Spider risk tab (help wave C), written from the Spider help topics: Common risks (Start, Probability, Off schedule, Monte Carlo), Risk periods,
// Risk exceptions, Triggers with states (probabilities that add up to 100), Trigger description table, Trigger diagram, Risk impact analysis (tornado),
// Areas for risk analysis by MC (parameters, Invert) and the Risk Gantt. Logic: analysis/risk/spiderRisk.js. What the run reads: trigger states and the calendar
// exceptions of common risks. Everything else is labelled on screen: "kept as data" (risk periods), "approximation" (exceptions), "read-out only".
import React, { useState } from 'react';
import * as S from '../../analysis/risk/spiderRisk.ts';
import { Sec, Btn, Chip, Num, Txt, Sel, Check, HBars } from './c09kit.tsx';

interface CommonRisk { id: string; name: string; start: string; prob: number; off?: boolean; mc?: boolean; }
interface RiskPeriod { id: string; risk: string; kind: string; from: string; to: string; lag: number; value: number; pct?: boolean; sched?: boolean; }
interface RiskException { id: string; risk: string; name: string; typeValue: string; lag: number; o: number; ml: number; p: number; [k: string]: unknown; }
interface TriggerState { id: string; name?: string; prob: number; acts: string[]; risks: string[]; o: number; ml: number; p: number; cost: number; [k: string]: unknown; }
interface RiskTrigger { id: string; name?: string; prob: number; states: TriggerState[]; }
interface RiskAreaParam { field: string; cond: string; value: string | number; }
interface RiskArea { id: string; name?: string; invert?: boolean; params: RiskAreaParam[]; }

interface SpiderRiskData {
  day0?: string;
  risks: CommonRisk[];
  periods: RiskPeriod[];
  exceptions: RiskException[];
  triggers: RiskTrigger[];
  areas: RiskArea[];
}

export interface F66SpiderApi {
  t: (k: string, v?: Record<string, unknown>) => string;
  app: { startUTC?: () => number; [k: string]: unknown };
}

export interface F66SpiderProps {
  api: F66SpiderApi;
  project: unknown;
  setup: unknown;
  upd: (patch: Record<string, unknown>, label?: string) => void;
  view?: { res?: { hasCost?: boolean; iterations?: number; [k: string]: unknown } } | null;
  ro: boolean;
}

const split = (v: unknown): string[] => String(v || '').split(/[\s,;]+/).filter(Boolean);
const f1 = (x: number): string => (Math.round(x * 10) / 10).toString();
const nextId = (list: { id: string }[], p: string): string => { let i = list.length + 1; while (list.some(x => x.id === p + i)) i++; return p + i; };
const KINDS = ['cost', 'material', 'resource', 'productivity'] as const;

export default function F66Spider({ api, project, setup, upd, view, ro }: F66SpiderProps) {
  const t = api.t, sp = S.spiderOf(setup as never) as unknown as SpiderRiskData, probs = S.problems(sp as never) as { key: string; id: string }[];
  const put = (patch: Partial<SpiderRiskData>, label?: string) => upd({ spider: { ...sp, day0: sp.day0 || new Date(api.app.startUTC ? api.app.startUTC() : Date.UTC(2024, 6, 15)).toISOString().slice(0, 10), ...patch } }, label || t('ws.wc.sr_title'));
  const [basis, setBasis] = useState<string>('ml');
  const [measure, setMeasure] = useState<string>('sensitivity');
  const date = (v: string, onChange: (val: string) => void, tid: string, label: string) => <input type="date" value={v || ''} disabled={ro} aria-label={label} data-testid={tid} onChange={e => onChange(e.target.value)} />;
  const tag = (kind: string, key: string, text: string) => <span data-testid={'f66-sr-ro-' + key}><Chip kind={kind}>{text}</Chip></span>;
  const setRisk = (id: string, patch: Partial<CommonRisk>) => put({ risks: sp.risks.map(x => (x.id === id ? { ...x, ...patch } : x)) });
  const setPeriod = (id: string, patch: Partial<RiskPeriod>) => put({ periods: sp.periods.map(x => (x.id === id ? { ...x, ...patch } : x)) });
  const setExc = (id: string, patch: Partial<RiskException>) => put({ exceptions: sp.exceptions.map(x => (x.id === id ? { ...x, ...patch } : x)) });
  const setTrig = (id: string, patch: Partial<RiskTrigger>) => put({ triggers: sp.triggers.map(x => (x.id === id ? { ...x, ...patch } : x)) }, t('ws.wc.sr_triggers'));
  const setState = (tid: string, sid: string, patch: Partial<TriggerState>) => setTrig(tid, { states: sp.triggers.find(x => x.id === tid)!.states.map(s => (s.id === sid ? { ...s, ...patch } : s)) });
  const riskOpts = sp.risks.map(r => ({ v: r.id, label: r.id }));
  const ok = !probs.length;
  const dg = (sp.triggers.length ? S.triggerDiagram(sp as never, project as never) : null) as { nodes: { id: string; col: number; row: number; label: string; prob: number }[]; edges: { from: string; to: string }[] } | null;
  const impact = (ok && sp.triggers.length ? S.triggerImpact(sp as never, project as never, { basis, measure } as never) : []) as { trigger: string; state?: string; impact: number; sens: number }[];
  const res = view && view.res;
  const area = (a: RiskArea): { n: number; prob: number; points: { x: number; y: number; in?: boolean }[] } | null => (res && a.params.length && !a.params.some(p => p.value === '') && (res.hasCost || !a.params.some(p => p.field === 'cost')) ? S.areaResult(res as never, a as never) as unknown as { n: number; prob: number; points: { x: number; y: number; in?: boolean }[] } : null);
  const bars = S.riskGanttRows(sp as never) as unknown as { id: string; name: string; bars?: { kind: string; from: string; to: string }[] }[];
  return (
    <div data-testid="f66-spider">
      {probs.length ? <div role="alert" className="c4-note" data-testid="f66-sr-problems">{probs.map(p => t('ws.wc.sr_err_' + p.key) + ' (' + p.id + ')').join(' · ')}</div> : null}

      <Sec title={t('ws.wc.sr_common')} testid="f66-sr-common">
        <div className="c4-note">{t('ws.wc.sr_common_hint')}</div>
        <table className="c4-tbl" data-testid="f66-sr-risks"><thead><tr><th>{t('ws.wc.sr_code')}</th><th>{t('ws.wc.sr_name')}</th><th>{t('ws.wc.sr_start')}</th><th className="n">{t('ws.wc.sr_prob')}</th><th>{t('ws.wc.sr_off')}</th><th>{t('ws.wc.sr_mc')}</th><th aria-label={t('ws.wc.sr_delete')} /></tr></thead>
          <tbody>{sp.risks.map(r => (
            <tr key={r.id} data-testid={'f66-sr-risk-' + r.id}><td className="c4-mono">{r.id}</td>
              <td><Txt value={r.name} width={110} label={t('ws.wc.sr_name')} onChange={v => setRisk(r.id, { name: v })} /></td>
              <td>{date(r.start, v => setRisk(r.id, { start: v }), 'f66-sr-risk-start-' + r.id, t('ws.wc.sr_start'))}</td>
              <td className="n"><Num value={r.prob} width={52} min={0} max={100} label={t('ws.wc.sr_prob')} onChange={v => setRisk(r.id, { prob: v ?? undefined })} testid={'f66-sr-risk-prob-' + r.id} /></td>
              <td><Check checked={!!r.off} onChange={v => setRisk(r.id, { off: v })} label={t('ws.wc.sr_off')} testid={'f66-sr-risk-off-' + r.id} /></td>
              <td><Check checked={r.mc !== false} onChange={v => setRisk(r.id, { mc: v })} label={t('ws.wc.sr_mc')} testid={'f66-sr-risk-mc-' + r.id} /></td>
              <td><Btn kind="link" disabled={ro} onClick={() => put(S.removeRisk(sp as never, r.id) as unknown as Partial<SpiderRiskData>)}>{t('ws.wc.sr_delete')}</Btn></td></tr>))}</tbody></table>
        <Btn disabled={ro} onClick={() => put({ risks: [...sp.risks, { id: nextId(sp.risks, 'R'), name: '', start: sp.day0 || '', prob: 0, off: false, mc: true }] })} data-testid="f66-sr-risk-add">{t('ws.wc.sr_risk_add')}</Btn>

        <div style={{ marginTop: 10 }}><b>{t('ws.wc.sr_periods')}</b> {tag('na', 'periods', t('ws.wc.sr_stored'))}</div>
        <table className="c4-tbl" data-testid="f66-sr-periods"><tbody>{sp.periods.map(p => (
          <tr key={p.id} data-testid={'f66-sr-period-' + p.id}><td className="c4-mono">{p.id}</td>
            <td><Sel value={p.risk} label={t('ws.wc.sr_risk')} options={[{ v: '', label: '' }, ...riskOpts]} onChange={v => setPeriod(p.id, { risk: v })} /></td>
            <td><Sel value={p.kind} label={t('ws.wc.sr_kind')} options={KINDS.map(k => ({ v: k, label: t('ws.wc.sr_kind_' + k) }))} onChange={v => setPeriod(p.id, { kind: v })} /></td>
            <td>{date(p.from, v => setPeriod(p.id, { from: v }), 'f66-sr-period-from-' + p.id, t('ws.wc.sr_from'))}</td><td>{date(p.to, v => setPeriod(p.id, { to: v }), 'f66-sr-period-to-' + p.id, t('ws.wc.sr_to'))}</td>
            <td><Num value={p.lag} width={46} label={t('ws.wc.sr_lag')} onChange={v => setPeriod(p.id, { lag: v ?? undefined })} /></td>
            <td><Num value={p.value} width={60} label={t('ws.wc.sr_value')} onChange={v => setPeriod(p.id, { value: v ?? undefined })} /></td>
            <td><Check checked={!!p.pct} onChange={v => setPeriod(p.id, { pct: v })} label={t('ws.wc.sr_pct')} /></td>
            <td><Check checked={p.sched !== false} onChange={v => setPeriod(p.id, { sched: v })} label={t('ws.wc.sr_sched')} /></td>
            <td><Btn kind="link" disabled={ro} onClick={() => put({ periods: sp.periods.filter(x => x.id !== p.id) })}>{t('ws.wc.sr_delete')}</Btn></td></tr>))}</tbody></table>
        <Btn disabled={ro || !sp.risks.length} onClick={() => put({ periods: [...sp.periods, { id: nextId(sp.periods, 'RP'), risk: sp.risks[0].id, kind: 'cost', from: sp.day0 || '', to: sp.day0 || '', lag: 0, value: 0, pct: false, sched: true }] })} data-testid="f66-sr-period-add">{t('ws.wc.sr_period_add')}</Btn>

        <div style={{ marginTop: 10 }}><b>{t('ws.wc.sr_exceptions')}</b> {tag('warn', 'exceptions', t('ws.wc.sr_approx'))}</div>
        <table className="c4-tbl" data-testid="f66-sr-exceptions"><thead><tr><th>{t('ws.wc.sr_code')}</th><th>{t('ws.wc.sr_risk')}</th><th>{t('ws.wc.sr_name')}</th><th>{t('ws.wc.sr_cal_type')}</th><th className="n">{t('ws.wc.sr_lag')}</th><th className="n">O</th><th className="n">ML</th><th className="n">P</th><th aria-label={t('ws.wc.sr_delete')} /></tr></thead>
          <tbody>{sp.exceptions.map(x => (
            <tr key={x.id} data-testid={'f66-sr-exc-' + x.id}><td className="c4-mono">{x.id}</td>
              <td><Sel value={x.risk} label={t('ws.wc.sr_risk')} options={[{ v: '', label: '' }, ...riskOpts]} onChange={v => setExc(x.id, { risk: v })} /></td>
              <td><Txt value={x.name} width={90} label={t('ws.wc.sr_name')} onChange={v => setExc(x.id, { name: v })} /></td>
              <td><Txt value={x.typeValue} width={80} label={t('ws.wc.sr_cal_type')} onChange={v => setExc(x.id, { typeValue: v })} /></td>
              {(['lag', 'o', 'ml', 'p'] as const).map(k => <td key={k} className="n"><Num value={x[k]} width={46} label={k} onChange={v => setExc(x.id, { [k]: v })} testid={'f66-sr-exc-' + k + '-' + x.id} /></td>)}
              <td><Btn kind="link" disabled={ro} onClick={() => put({ exceptions: sp.exceptions.filter(q => q.id !== x.id) })}>{t('ws.wc.sr_delete')}</Btn></td></tr>))}</tbody></table>
        <Btn disabled={ro || !sp.risks.length} onClick={() => put({ exceptions: [...sp.exceptions, { id: nextId(sp.exceptions, 'RX'), risk: sp.risks[0].id, name: '', typeValue: '', o: 1, ml: 1, p: 1, lag: 0 }] })} data-testid="f66-sr-exc-add">{t('ws.wc.sr_exc_add')}</Btn>
      </Sec>

      <Sec title={t('ws.wc.sr_triggers')} testid="f66-sr-triggers">
        <div className="c4-note">{t('ws.wc.sr_trig_hint')}</div>
        {sp.triggers.map(tr => {
          const sum = tr.states.reduce((s, x) => s + (Number(x.prob) || 0), 0);
          return (
            <div key={tr.id} data-testid={'f66-sr-trig-' + tr.id} style={{ marginBottom: 8 }}>
              <div className="c4-row"><b>{tr.id}</b><Txt value={tr.name || ''} width={140} placeholder={t('ws.wc.sr_name')} label={t('ws.wc.sr_name')} onChange={v => setTrig(tr.id, { name: v })} testid={'f66-sr-trig-name-' + tr.id} />
                <Num value={tr.prob} width={52} min={0} max={100} label={t('ws.wc.sr_prob')} onChange={v => setTrig(tr.id, { prob: v ?? undefined })} testid={'f66-sr-trig-prob-' + tr.id} />
                <Chip kind={Math.abs(sum - 100) < 1e-6 || !tr.states.length ? 'good' : 'bad'} testid={'f66-sr-trig-sum-' + tr.id}>{t('ws.wc.sr_sum', { n: sum })}</Chip>
                <Btn disabled={ro} onClick={() => setTrig(tr.id, { states: [...tr.states, { id: nextId(tr.states, 'S'), name: '', prob: tr.states.length ? 0 : 100, acts: [], risks: [], o: 0, ml: 0, p: 0, cost: 0 }] })} data-testid={'f66-sr-state-add-' + tr.id}>{t('ws.wc.sr_state_add')}</Btn>
                <Btn kind="link" disabled={ro} onClick={() => put({ triggers: sp.triggers.filter(x => x.id !== tr.id) })}>{t('ws.wc.sr_delete')}</Btn></div>
              <table className="c4-tbl"><thead><tr><th>{t('ws.wc.sr_state')}</th><th>{t('ws.wc.sr_name')}</th><th className="n">%</th><th>{t('ws.mc.e_acts')}</th><th>{t('ws.wc.sr_common')}</th><th className="n">O</th><th className="n">ML</th><th className="n">P</th><th className="n">{t('ws.mc.e_cost')}</th><th aria-label={t('ws.wc.sr_delete')} /></tr></thead>
                <tbody>{tr.states.map(s => (
                  <tr key={s.id} data-testid={'f66-sr-st-' + tr.id + '-' + s.id}><td><b>{s.id}</b></td>
                    <td><Txt value={s.name || ''} width={90} label={t('ws.wc.sr_name')} onChange={v => setState(tr.id, s.id, { name: v })} /></td>
                    <td className="n"><Num value={s.prob} width={52} min={0} max={100} label="%" onChange={v => setState(tr.id, s.id, { prob: v ?? undefined })} testid={'f66-sr-st-prob-' + tr.id + '-' + s.id} /></td>
                    <td><Txt value={s.acts.join(', ')} width={100} label={t('ws.mc.e_acts')} onChange={v => setState(tr.id, s.id, { acts: split(v) })} testid={'f66-sr-st-acts-' + tr.id + '-' + s.id} /></td>
                    <td><Txt value={s.risks.join(', ')} width={80} label={t('ws.wc.sr_common')} onChange={v => setState(tr.id, s.id, { risks: split(v) })} testid={'f66-sr-st-risks-' + tr.id + '-' + s.id} /></td>
                    {(['o', 'ml', 'p', 'cost'] as const).map(k => <td key={k} className="n"><Num value={s[k]} width={46} label={k} onChange={v => setState(tr.id, s.id, { [k]: v })} /></td>)}
                    <td><Btn kind="link" disabled={ro} onClick={() => setTrig(tr.id, { states: tr.states.filter(x => x.id !== s.id) })}>{t('ws.wc.sr_delete')}</Btn></td></tr>))}</tbody></table>
            </div>);
        })}
        <Btn disabled={ro} onClick={() => put({ triggers: [...sp.triggers, { id: nextId(sp.triggers, 'T'), name: '', prob: 100, states: [] }] })} data-testid="f66-sr-trig-add">{t('ws.wc.sr_trig_add')}</Btn>

        {sp.triggers.length ? (<>
          <div style={{ marginTop: 8 }}><b>{t('ws.wc.sr_table')}</b> {tag('na', 'table', t('ws.wc.sr_readout'))}
            <table className="c4-tbl" data-testid="f66-sr-desc"><thead><tr><th>{t('ws.wc.sr_trigger')}</th><th>{t('ws.wc.sr_state')}</th><th className="n">%</th></tr></thead>
              <tbody>{(S.triggerTable(sp.triggers as never) as { trigger: string; state: string; name: string; stateName: string; prob: number }[]).map(r => <tr key={r.trigger + r.state}><td>{r.name}</td><td>{r.stateName}</td><td className="n">{r.prob}</td></tr>)}</tbody></table></div>

          <div style={{ marginTop: 8 }}><b>{t('ws.wc.sr_diagram')}</b> {tag('na', 'diagram', t('ws.wc.sr_readout'))}
            {dg && dg.edges.length ? (
              <svg role="img" aria-label={t('ws.wc.sr_diagram')} data-testid="f66-sr-diagram" width="100%" viewBox={`0 0 ${20 + 170 * (1 + Math.max(...dg.nodes.map(n => n.col)))} ${20 + 44 * Math.max(1, ...dg.nodes.map(n => n.row + 1))}`} style={{ maxWidth: 760 }}>
                {dg.edges.map(e => { const a = dg.nodes.find(n => n.id === e.from)!, b = dg.nodes.find(n => n.id === e.to)!; return <line key={e.from + e.to} x1={10 + 170 * a.col + 130} y1={20 + 44 * a.row} x2={10 + 170 * b.col} y2={20 + 44 * b.row} stroke="#6B6B6B" />; })}
                {dg.nodes.map(n => <g key={n.id}><rect x={10 + 170 * n.col} y={6 + 44 * n.row} width="130" height="28" rx="4" fill="var(--ink)" /><text x={16 + 170 * n.col} y={24 + 44 * n.row} fontSize="11" fill="#fff">{n.label.slice(0, 16)} · {n.prob} %</text></g>)}
              </svg>) : <div className="c4-muted" data-testid="f66-sr-diagram-none">{t('ws.wc.sr_diagram_none')}</div>}
          </div>

          <div style={{ marginTop: 8 }} data-testid="f66-sr-impact"><b>{t('ws.wc.sr_impact')}</b> {tag('na', 'impact', t('ws.wc.sr_readout'))}
            <div className="c4-note">{t('ws.wc.sr_impact_hint')}</div>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <Sel value={basis} label={t('ws.wc.sr_basis')} options={[{ v: 'o', label: t('ws.wc.sr_basis_o') }, { v: 'ml', label: t('ws.wc.sr_basis_ml') }, { v: 'p', label: t('ws.wc.sr_basis_p') }]} onChange={setBasis} testid="f66-sr-basis" />
              <Sel value={measure} label={t('ws.wc.sr_measure')} options={[{ v: 'sensitivity', label: t('ws.wc.sr_m_sens') }, { v: 'impact', label: t('ws.wc.sr_m_impact') }]} onChange={setMeasure} testid="f66-sr-measure" />
            </div>
            {impact.length ? <HBars testid="f66-sr-tornado" rows={impact.map(r => ({ label: r.state ? '  ' + r.trigger + ' / ' + r.state : r.trigger, value: measure === 'impact' ? r.impact : r.sens }))} fmt={f1} color="#C2410C" /> : null}
          </div>
        </>) : null}
      </Sec>

      <Sec title={t('ws.wc.sr_areas')} testid="f66-sr-areas">
        <div className="c4-note">{t('ws.wc.sr_areas_hint')} {tag('na', 'areas', t('ws.wc.sr_readout'))}</div>
        {sp.areas.map(a => {
          const setA = (patch: Partial<RiskArea>) => put({ areas: sp.areas.map(x => (x.id === a.id ? { ...x, ...patch } : x)) });
          const setP = (i: number, patch: Partial<RiskAreaParam>) => setA({ params: a.params.map((q, j) => (j === i ? { ...q, ...patch } : q)) });
          const r = area(a), pts = r ? r.points.slice(0, 400) : [];
          const xs = pts.map(q => q.x), ys = pts.map(q => q.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
          return (
            <div key={a.id} data-testid={'f66-sr-area-' + a.id} style={{ marginBottom: 8 }}>
              <div className="c4-row"><b>{a.id}</b><Txt value={a.name || ''} width={120} placeholder={t('ws.wc.sr_name')} label={t('ws.wc.sr_name')} onChange={v => setA({ name: v })} />
                <Check checked={!!a.invert} onChange={v => setA({ invert: v })} label={t('ws.wc.sr_invert')} testid={'f66-sr-area-inv-' + a.id} />
                <Btn disabled={ro} onClick={() => setA({ params: [...a.params, { field: a.params.length ? 'cost' : 'finish', cond: '<=', value: '' }] })} data-testid={'f66-sr-param-add-' + a.id}>{t('ws.wc.sr_param_add')}</Btn>
                <Btn kind="link" disabled={ro} onClick={() => put({ areas: sp.areas.filter(x => x.id !== a.id) })}>{t('ws.wc.sr_delete')}</Btn></div>
              {a.params.map((q, i) => (
                <div key={i} className="c4-row" data-testid={'f66-sr-param-' + a.id + '-' + i}>
                  <Sel value={q.field} label={t('ws.wc.sr_field')} options={(S.AREA_FIELDS as readonly string[]).map(f => ({ v: f, label: t(f === 'cost' ? 'ws.wc.sr_f_cost' : 'ws.wc.sr_f_finish') }))} onChange={v => setP(i, { field: v })} />
                  <Sel value={q.cond} label={t('ws.wc.sr_cond')} options={(S.AREA_CONDS as readonly string[]).map(c => ({ v: c, label: c }))} onChange={v => setP(i, { cond: v })} />
                  <Txt value={String(q.value)} width={90} label={t('ws.wc.sr_value')} onChange={v => setP(i, { value: v })} testid={'f66-sr-param-val-' + a.id + '-' + i} />
                  <Btn kind="link" disabled={ro} onClick={() => setA({ params: a.params.filter((_, j) => j !== i) })}>{t('ws.wc.sr_delete')}</Btn></div>))}
              {r && res ? <div className="c4-mono" data-testid={'f66-sr-area-n-' + a.id}>{t('ws.wc.sr_hit')}: {r.n} / {res.iterations} ({(r.prob * 100).toFixed(1)} %)</div> : null}
              {pts.length ? (
                <svg role="img" aria-label={t('ws.wc.sr_scatter')} data-testid={'f66-sr-scatter-' + a.id} width="100%" viewBox="0 0 300 160" style={{ maxWidth: 360, border: '1px solid var(--line)' }}>
                  {pts.map((q, i) => <circle key={i} cx={8 + (x1 === x0 ? 0.5 : (q.x - x0) / (x1 - x0)) * 284} cy={152 - (y1 === y0 ? 0.5 : (q.y - y0) / (y1 - y0)) * 144} r="2" fill={q.in ? '#C2410C' : '#6B6B6B'} opacity=".7" />)}
                </svg>) : null}
            </div>);
        })}
        <Btn disabled={ro} onClick={() => put({ areas: [...sp.areas, { id: nextId(sp.areas, 'AR'), name: '', invert: false, params: [] }] })} data-testid="f66-sr-area-add">{t('ws.wc.sr_area_add')}</Btn>
      </Sec>

      <Sec title={t('ws.wc.sr_gantt')} testid="f66-sr-gantt">
        <div className="c4-note">{t('ws.wc.sr_gantt_hint')}</div>
        <table className="c4-tbl" data-testid="f66-sr-gantt-table"><tbody>{bars.map(r => (
          <tr key={r.id}><td className="c4-mono">{r.id}</td><td>{r.name}</td><td>{(r.bars || []).map(b => b.kind + ' ' + b.from + ' .. ' + b.to).join(' | ')}</td>
            <td><Btn kind="link" disabled={ro} onClick={() => put(S.removeRisk(sp as never, r.id) as unknown as Partial<SpiderRiskData>)} data-testid={'f66-sr-gantt-delete-' + r.id}>{t('ws.wc.sr_delete')}</Btn></td></tr>))}</tbody></table>
        <Btn disabled={ro} onClick={() => put({ risks: [...sp.risks, { id: nextId(sp.risks, 'R'), name: '', start: sp.day0 || '', prob: 0, off: false, mc: true }] })} data-testid="f66-sr-gantt-create">{t('ws.wc.sr_gantt_create')}</Btn>
      </Sec>
    </div>
  );
}
