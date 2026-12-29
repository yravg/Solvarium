import React, { useState, useEffect } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import Delivery from '../../whatif/Delivery.jsx';
import { deliveryLabels } from '../../whatif/deliveryLabels.js';
import { RiskStyle, savedRiskInputs, sameRiskVersion, RunBar, riskState, currentResult, fmtFinish, loadScenarios, saveScenario, scenarioKey, download } from './common.tsx';
import type { RiskScenarioRecord } from './common.tsx';
import { renameScenario, deleteScenario, SCENARIO_CAP, scenariosCsv, scenariosMd, compareRows, compareTsv, revisionRemoved, costOverlay } from '../../../analysis/risk/scenarios.ts';
import { wdBefore } from '../../../engine/engine.js';
import { records } from '../../../analysis/timecost/model.js';
import { tr } from '../../../i18n/index.js';
import { Select } from '../../../design/ui';

// Risk · scenarios (F32). Saved runs with their revision and seed; overlaid cumulative curves and a
// comparison table. Reopening a scenario restores its inputs and seed, so a re-run gives the same P-values.
// No artboard yet: built from the Results panel vocabulary.
const COLORS = ['#171717', '#C13E24', '#C08A1E', '#2F6B4F', '#636363', '#9A6E12'];
const TB: CSSProperties = { gridTemplateColumns: '14px minmax(0, 1fr) 56px 44px 58px repeat(3, 84px) repeat(3, 44px) 54px 54px 264px', gap: 8 };

export default function Scenarios({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const st = riskState(ctx);
  const res = currentResult(ctx, st);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const list = loadScenarios(ctx); // re-read on every render; scenariosRev bumps after a save
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null); // { id, name } while a scenario is being renamed
  const remove = (id: string): void => { deleteScenario(scenarioKey(ctx), id); ctx.setAn('risk', { scenariosRev: Date.now() }); };
  const rename = (): void => { if (editing && renameScenario(scenarioKey(ctx), editing.id, editing.name)) ctx.setAn('risk', { scenariosRev: Date.now() }); setEditing(null); };
  const reopen = (s: RiskScenarioRecord): void => { ctx.setAn('risk', { ...s.state, result: null, resultPost: null }); ctx.toast(`Reopened ${s.name} · seed ${s.seed} · run to reproduce`); };
  const all = list.flatMap(s => s.curve.filter(Number.isFinite));
  const lo = all.length ? Math.min(...all) : 0, hi = all.length ? Math.max(...all) : 1;
  const X = (t: number): number => 40 + (t - lo) / Math.max(1, hi - lo) * 480, Y = (q: number): number => 190 - q * 176;
  const d = (t: number): string => fmtFinish(ctx.startDate, t, 'd');
  const cov = costOverlay(list as any), cAll = cov.flatMap(x => x.pts.map(p => p[0])), cLo = cAll.length ? Math.min(...cAll) : 0, cHi = cAll.length ? Math.max(...cAll) : 1;
  const CX = (c: number): number => 40 + (c - cLo) / Math.max(1e-9, cHi - cLo) * 480;
  const [baseId, setBaseId] = useState<string | null>(null);
  // every version id in the Projects store, to tag scenarios whose revision was deleted (null until read)
  const [cids, setCids] = useState<Set<string> | null>(null);
  useEffect(() => { let on = true; try { records().projects().then((ps: Array<{ cutoffs: Array<{ id: string }> }>) => { if (on) setCids(new Set(ps.flatMap(p => p.cutoffs.map(c => c.id)))); }, () => {}); } catch { /* no store */ } return () => { on = false; }; }, [list.length]);
  const cal = ctx.project && ctx.project.calendars && ctx.project.calendars[ctx.project.defaultCal];
  const rows = compareRows(list as any, baseId, (t: number) => (cal && cal.idxBefore ? wdBefore(cal, t) : t));
  const copy = (): void => { const t = compareTsv(rows, d); try { navigator.clipboard.writeText(t).then(() => ctx.toast(tr('risk.table_copied')), () => ctx.toast(tr('risk.copy_failed'))); } catch { ctx.toast(tr('risk.copy_failed')); } };
  const delta = (n: number | null | undefined): ReactElement | null => (n ? <span style={{ color: n > 0 ? 'var(--bad-ink)' : 'var(--ok-ink)', fontWeight: 700, marginLeft: 4 }}>{n > 0 ? '+' : ''}{n}</span> : null);
  return (
    <div className="rk rk-page" data-testid="risk-scenarios">
      <RiskStyle />
      <RunBar ctx={ctx} note={tr('risk.save_the_current_run_as_a_scenario')} showConv={false}>
        <input className="cell" aria-label={tr('risk.scenario_name')} placeholder={tr('risk.scenario', { v0: list.length + 1 })} value={name} onChange={e => setName(e.target.value)} style={{ width: 150 }} />
        <input className="cell" aria-label={tr('risk.scenario_note')} placeholder={tr('risk.scenario_note')} value={note} onChange={e => setNote(e.target.value)} style={{ width: 150 }} />
        <button className="btn primary sm" type="button" disabled={!res} onClick={() => { saveScenario(ctx, name.trim() || undefined, note); setName(''); setNote(''); }}>{tr('risk.save_scenario')}</button>
      </RunBar>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 14px 12px 14px', minHeight: 0, overflow: 'auto' }}>
        {!list.length ? <div className="panel" style={{ padding: 14, fontSize: 12, lineHeight: 1.5 }} data-testid="risk-no-scenarios"><b>{tr('risk.no_saved_scenarios')}</b> {res ? tr('risk.save_the_current_run_to_start_comparing') : tr('risk.run_the_simulation_then_save_it_here_or')}</div> : <>
          {list.length < 2 ? <div className="panel" style={{ padding: '8px 14px', fontSize: 12 }} data-testid="risk-scenarios-too-few">{tr('risk.scenarios_too_few')}</div> : null}
          {list.length >= SCENARIO_CAP ? <div className="panel" style={{ padding: '8px 14px', fontSize: 12, borderColor: 'var(--warn-line)', background: 'var(--panel)' }} data-testid="risk-scenarios-too-many">{tr('risk.scenarios_too_many', { n: list.length, oldest: list[0].name })}</div> : null}
          <div className="panel" data-testid="risk-scenario-curves">
            <div className="hd"><span className="lbl">{tr('risk.cumulative_finish')}</span><span className="cap">{tr('risk.scenario_probability_of_finishing_by', { length: list.length, v1: list.length > 1 ? 's' : '' })}</span></div>
            <div style={{ padding: '0 10px 6px 6px' }}>
              <svg viewBox="0 0 540 214" width="100%" style={{ display: 'block', maxHeight: 300, fontFamily: 'var(--font-mono)' }}>
                <line x1="40" y1="190" x2="520" y2="190" stroke="var(--line-2)" /><line x1="40" y1="14" x2="40" y2="190" stroke="var(--line-2)" />
                {[0.5, 0.8].map(q => <g key={q}><line x1="40" y1={Y(q)} x2="520" y2={Y(q)} stroke="var(--card-2)" /><text x="36" y={Y(q) + 3} fontSize="8.5" fill="var(--dim)" textAnchor="end">P{q * 100}</text></g>)}
                <text x="36" y="193" fontSize="8.5" fill="var(--dim)" textAnchor="end">0</text><text x="36" y="17" fontSize="8.5" fill="var(--dim)" textAnchor="end">100%</text>
                {[0, 0.5, 1].map(f => { const t = Math.round(lo + f * (hi - lo)); return <text key={f} x={X(t)} y="204" fontSize="8.5" fill="var(--dim)" textAnchor="middle">{d(t)}</text>; })}
                {list.map((s, i) => <polyline key={s.id} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth="1.6" points={s.curve.map((t, j) => `${X(t).toFixed(1)},${Y(j / 20).toFixed(1)}`).join(' ')} />)}
              </svg>
            </div>
          </div>
          {cov.length ? <div className="panel" data-testid="risk-scenario-cost-curves">
            <div className="hd"><span className="lbl">{tr('risk.rr_cost_curve')}</span><span className="cap">{tr('risk.rr_cost_curve_cap', { n: cov.length })}</span></div>
            <div style={{ padding: '0 10px 6px 6px' }}>
              <svg viewBox="0 0 540 214" width="100%" style={{ display: 'block', maxHeight: 300, fontFamily: 'var(--font-mono)' }}>
                <line x1="40" y1="190" x2="520" y2="190" stroke="var(--line-2)" /><line x1="40" y1="14" x2="40" y2="190" stroke="var(--line-2)" />
                {[0.5, 0.8].map(q => <g key={q}><line x1="40" y1={Y(q)} x2="520" y2={Y(q)} stroke="var(--card-2)" /><text x="36" y={Y(q) + 3} fontSize="8.5" fill="var(--dim)" textAnchor="end">P{q * 100}</text></g>)}
                {[0, 0.5, 1].map(f => { const c = cLo + f * (cHi - cLo); return <text key={f} x={CX(c)} y="204" fontSize="8.5" fill="#6B6B6B" textAnchor={f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}>{Math.round(c).toLocaleString('en-GB')}</text>; })}
                {cov.map(({ s, i, pts }) => <g key={s.id}><polyline fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth="1.6" points={pts.map(([c, q]) => `${CX(c).toFixed(1)},${Y(q).toFixed(1)}`).join(' ')} />
                  {pts.length <= 3 ? pts.map(([c, q]) => <circle key={q} cx={CX(c)} cy={Y(q)} r="2.6" fill={COLORS[i % COLORS.length]} />) : null}</g>)}
              </svg>
            </div>
          </div> : null}
          <div className="panel" data-testid="risk-scenario-table" style={{ overflowX: 'auto' }}>
            <div className="hd"><span className="lbl">{tr('risk.comparison')}</span><span className="cap">{tr('risk.finish_dates_cost_index_ld_and_weather')}</span><div style={{ flexGrow: 1 }} />
              <span className="cap">{tr('risk.baseline')}</span>
              <Select aria-label={tr('risk.baseline')} data-testid="risk-scenario-baseline" style={{ width: 160 }} value={rows.find(r => r.base)?.s.id || ''} onChange={(e: ChangeEvent<HTMLSelectElement>) => setBaseId(e.target.value)}>{list.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
              <button type="button" className="btn cream sm" data-testid="risk-scenarios-copy" onClick={copy}>{tr('risk.copy_table')}</button>
              <button type="button" className="btn cream sm" data-testid="risk-scenarios-csv" onClick={() => download(`risk-scenarios-${ctx.meta.rev}.csv`, scenariosCsv(list as any, d))}>{tr('risk.export_csv')}</button>
              <button type="button" className="btn cream sm" data-testid="risk-scenarios-md" onClick={() => download(`risk-scenarios-${ctx.meta.rev}.md`, scenariosMd(list as any, d, ctx.meta.name + ' · risk scenarios'), 'text/markdown')}>{tr('risk.export_md')}</button></div>
            <div className="th" style={TB}><span /><span className="lbl">{tr('risk.scenario_2')}</span><span className="lbl">Rev</span><span className="lbl">{tr('risk.seed_2')}</span><span className="lbl">P10</span><span className="lbl">P50</span><span className="lbl">P80</span><span className="lbl">P90</span><span className="lbl">C50</span><span className="lbl">C80</span><span className="lbl">C90</span><span className="lbl">LD P80</span><span className="lbl">{tr('risk.wx_p80')}</span><span /></div>
            {rows.map(({ s: rawS, base, d: dd }, i) => {
              const s = rawS as unknown as RiskScenarioRecord;
              return <div key={s.id} className="tr mono" style={{ ...TB, height: 24 }}>
                <i style={{ width: 10, height: 3, background: COLORS[i % COLORS.length], alignSelf: 'center' }} />
                {editing && editing.id === s.id
                  ? <input className="cell" autoFocus aria-label={tr('risk.rename_scenario', { name: s.name })} value={editing.name} onChange={e => setEditing({ id: s.id, name: e.target.value })} onBlur={rename} onKeyDown={e => { if (e.key === 'Enter') rename(); if (e.key === 'Escape') setEditing(null); }} style={{ minWidth: 0 }} />
                  : <span style={{ fontFamily: 'var(--font-sans)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={tr('risk.it_mitigation', { iterations: s.iterations, mode: s.mode, v2: s.state.rc ? ' · resource-constrained' : '' })}><b>{s.name}</b>{base ? <span className="tag sm" style={{ marginLeft: 4 }}>{tr('risk.baseline')}</span> : null}{revisionRemoved(s as any, cids) ? <span className="tag warn sm" data-testid="risk-scenario-rev-removed" style={{ marginLeft: 4 }} title={tr('risk.revision_removed_hint')}>{tr('risk.revision_removed')}</span> : null}{s.note ? <span style={{ color: 'var(--muted)', fontWeight: 400 }}> · {s.note}</span> : null}</span>}
                <span title={[s.project, s.rev, s.dataDate].filter(Boolean).join(' · ')}>{s.rev}</span><span>{s.seed}</span>
                {([10, 50, 80, 90] as const).map(q => <span key={q} style={q === 80 ? { fontWeight: 700 } : {}}>{d(s.p[q])}{q > 10 ? delta((dd as Record<number, number | null>)[q]) : null}</span>)}
                {([50, 80, 90] as const).map(q => <span key={q}>{s.cost ? Math.round(s.cost[q]) : '—'}</span>)}
                <span>{s.ldP80 == null ? '—' : s.ldP80 + ' d'}</span><span>{s.weatherP80 == null ? '—' : s.weatherP80 + ' wd'}</span>
                <span style={{ display: 'flex', gap: 4 }}>{React.createElement(Delivery as any, { test: 'risk-present-' + s.id, make: () => {
                  if (!sameRiskVersion(ctx, s)) throw new Error(deliveryLabels().riskFail);
                  return { title: ctx.project.name || ctx.meta.name, day0: ctx.startDate, base: { name: deliveryLabels().reference, project: ctx.project }, cases: [{ name: s.name, note: s.note, project: ctx.project, risk: savedRiskInputs(ctx, s) }] };
                } })}<button type="button" className="btn cream sm" onClick={() => reopen(s)}>{tr('risk.reopen')}</button><button type="button" className="btn cream ghost sm" aria-label={tr('risk.rename_scenario', { name: s.name })} title={tr('risk.rename_scenario', { name: s.name })} onClick={() => setEditing({ id: s.id, name: s.name })}>✎</button><button type="button" className="btn cream ghost sm" aria-label={tr('risk.delete', { name: s.name })} onClick={() => remove(s.id)}>×</button></span>
              </div>;
            })}
          </div>
        </>}
      </div>
    </div>
  );
}
Scenarios.caption = (): null => null;
Scenarios.tags = (): null => null;
