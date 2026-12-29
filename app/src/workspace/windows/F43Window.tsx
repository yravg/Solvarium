// F43 Analyze risks (SDPM): a required probability per parameter (default 75 %) gives a Finish target and a Total Cost target for the project,
// every WBS phase and every activity; a value gives its probability; the curve model page compares the models with Spider's published points.
// The three-point values come from the three versions (F60); targets are fixed for the trend and buffers in F63.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { a20Fixture, targetRows, probOfValue, fixTargets, exportRows, toCsv, toMarkdown, DEFAULT_PROB, clampProb } from '../logic/riskTargets.js';
import { MODELS, MODEL_LABELS, A20_REFERENCE, compareModels, cdf } from '../logic/riskCurves.js';
import { parameterGroups, cleanChosen, addChosen, removeChosen, DEFAULT_CHOSEN, calcRows, analysisReport, itemOf } from '../logic/riskParams.ts';
import { useAppRev, Chip, Btn, Sec, Tabs, Radio, Check, money } from './c09kit.tsx';
import { Num, Sel, saveText, saveXlsx } from './c09kit.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const f2 = (x: any) => (x == null ? '—' : (Math.round(x * 100) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const COLS = ['key', 'kind', 'name', 'prob', 'finishTarget', 'finishBuffer', 'costTarget', 'costBuffer', 'model', 'seed', 'iterations', 'fingerprint'];

export default function F43Window({ api, props }: WinWindowProps) {
  const t = api.t, app = api.app;
  useAppRev(api);
  const project = app.project, x = api.ext('F43') || {}, ro = api.role() === 'viewer';
  const prob = clampProb(x.prob == null ? DEFAULT_PROB : x.prob), probs = x.probs || {}, model = MODELS.includes(x.model) ? x.model : 'spider', base = x.base === 'opt' ? 'opt' : 'ml';
  const [tab, setTab] = React.useState(props && ['targets', 'analyze', 'value', 'curve', 'export'].includes(props.tab) ? props.tab : 'targets'), [kind, setKind] = React.useState('all'), [vf, setVf] = React.useState(''), [vc, setVc] = React.useState(''), [msg, setMsg] = React.useState('');
  const chosen = React.useMemo(() => cleanChosen(project, x.chosen), [project, x.chosen]), showReport = x.showReport !== false, showBefore = !!x.showBefore;
  const [grp, setGrp] = React.useState('all'), [ana, setAna] = React.useState<any>(null);
  const save = (patch: any, label?: any) => api.setExt('F43', { ...x, prob, probs, model, base, ...patch }, label || t('ws.risk.edit'));
  const rows = React.useMemo(() => targetRows(project, { prob, probs, model, base }), [project, prob, JSON.stringify(probs), model, base]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = rows.filter((r: any) => r.key === 'project' || kind === 'all' || r.kind === kind);
  const proj = rows[0], cur = project!.currency;
  const exp = exportRows(rows, { model });
  const base0 = (project!.name || 'project').replace(/[^\w.-]+/g, '_');
  const setRowProb = (key: any, v?: any) => save({ probs: { ...probs, [key]: clampProb(v) } }, t('ws.risk.row_prob', { k: key }));
  const resetRow = (key: any) => { const p = { ...probs }; delete p[key]; save({ probs: p }); };
  const fix = () => {
    const f = fixTargets(project, { prob, probs, model, base }), e63 = api.ext('F63') || {};
    api.setExt('F63', { ...e63, fixed: f, trends: e63.trends || [] }, t('ws.risk.fix'));
    setMsg(t('ws.risk.fixed', { n: Object.keys(f.targets).length }));
  };
  const groups = React.useMemo(() => parameterGroups(project), [project]);
  const labelOf = (id: any) => { const it = itemOf(groups, id); return it ? (it.label || t('ws.risk.p_' + it.id)) : id; };
  const analyze = () => {
    const r = calcRows(project, chosen, { model, base });
    setAna({ rows: r, report: analysisReport(project, chosen, r) });
    setTab('analyze');
    if (props && props.before) api.open('F66', { tab: 'results', run: true });
  };
  const vfP = proj && proj.finish && vf !== '' ? probOfValue(proj, 'finish', +vf, model) : null, vcP = proj && proj.cost && vc !== '' ? probOfValue(proj, 'cost', +vc, model) : null;
  const fx = React.useMemo(() => a20Fixture(api.engine ? api.engine() : undefined), [api]);
  const ref = compareModels(A20_REFERENCE_TP, { prob: 0.7, values: [23, 25] } as any);
  const tabs = [{ v: 'targets', label: t('ws.risk.tab_targets') }, { v: 'analyze', label: t('ws.risk.tab_analyze') }, { v: 'value', label: t('ws.risk.tab_value') }, { v: 'curve', label: t('ws.risk.tab_curve') }, { v: 'export', label: t('ws.risk.tab_export') }];
  return (
    <div className="c4" data-testid="f43">
      <div className="c4-head">
        <span className="c4-title">{t('ws.risk.title')}</span>
        <Chip kind="good" testid="f43-model-chip">{(MODEL_LABELS as any)[model]}</Chip>
        <span className="c4-sub">{t('ws.risk.sub')}</span><span className="c4-grow" />
        <Btn onClick={analyze} disabled={!proj || !proj.finish} data-testid="f43-analyze">{t('ws.risk.analyze')}</Btn>
        <Btn kind="primary" onClick={fix} disabled={ro || !proj || !proj.finish} data-testid="f43-fix">{t('ws.risk.fix')}</Btn>
      </div>
      {msg ? <div className="c4-note" style={{ padding: '6px 14px 0' }} data-testid="f43-msg">{msg}</div> : null}
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="c4-body">
        {tab === 'targets' ? (<>
          <Sec title={t('ws.risk.params')} testid="f43-params">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
              {t('ws.risk.prob')}<Num label={t('ws.risk.prob')} value={prob} min={0} max={100} width={60} onChange={(v: any) => save({ prob: v }, t('ws.risk.prob'))} testid="f43-prob" /><span>%</span>
              {[50, 70, 75, 80, 90].map((q: any) => <Btn key={q} kind={prob === q ? 'primary' : undefined} onClick={() => save({ prob: q }, t('ws.risk.prob'))} data-testid={'f43-q' + q}>P{q}</Btn>)}
              {t('ws.risk.model')}<Sel label={t('ws.risk.model')} value={model} onChange={(v: any) => save({ model: v })} testid="f43-model" options={MODELS.map((m: any) => ({ v: m, label: (MODEL_LABELS as any)[m] }))} />
              {t('ws.risk.plan')}<Sel label={t('ws.risk.plan')} value={base} onChange={(v: any) => save({ base: v })} testid="f43-base" options={[{ v: 'ml', label: t('ws.risk.plan_ml') }, { v: 'opt', label: t('ws.risk.plan_opt') }]} /></div>
            <div style={{ marginTop: 8 }}><Radio value={kind} onChange={setKind} testid="f43-kind" options={[{ v: 'project', label: t('ws.risk.k_project') }, { v: 'wbs', label: t('ws.risk.k_wbs') }, { v: 'act', label: t('ws.risk.k_act') }, { v: 'all', label: t('ws.risk.k_all') }]} /></div>
          </Sec>
          <Sec title={t('ws.risk.table') + ' · ' + shown.length} testid="f43-table">
            <table className="c4-tbl"><thead><tr><th>{t('ws.risk.param')}</th><th className="n">%</th><th className="n">{t('ws.risk.f_plan')}</th><th className="n">{t('ws.risk.f_target')}</th><th className="n">{t('ws.risk.f_buffer')}</th><th className="n">{t('ws.risk.c_plan')}</th><th className="n">{t('ws.risk.c_target')}</th><th className="n">{t('ws.risk.c_buffer')}</th></tr></thead>
              <tbody>{shown.map((r: any) => (
                <tr key={r.key} data-testid={'f43-row-' + r.key}><td><b>{r.kind === 'project' ? t('ws.risk.k_project') : r.id}</b> <span className="c4-muted">{r.kind === 'project' ? r.name : r.kind === 'wbs' ? '' : r.name}</span></td>
                  <td className="n"><Num label={t('ws.risk.prob') + ' ' + (r.id || r.key)} value={Math.round(r.prob * 100) / 100} min={0} max={100} width={54} onChange={(v: any) => setRowProb(r.key, v)} testid={'f43-p-' + r.key} />{r.key in probs ? <Btn kind="link" onClick={() => resetRow(r.key)}>x</Btn> : null}</td>
                  {r.finish ? <><td className="n">{f2(r.finish.plan)}</td><td className="n" data-testid={'f43-ft-' + r.key}><b>{f2(r.finish.target)}</b></td><td className="n">{f2(r.finish.buffer)}</td>
                    <td className="n">{f2(r.cost.plan)}</td><td className="n" data-testid={'f43-ct-' + r.key}><b>{f2(r.cost.target)}</b></td><td className="n">{f2(r.cost.buffer)}</td></> : <td colSpan="6" className="c4-muted">{t('ws.risk.no_three')}</td>}</tr>))}</tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.risk.note', { cur: cur || '' })}</div>
          </Sec>
        </>) : null}

        {tab === 'analyze' ? (<>
          <Sec title={t('ws.risk.picker_title')} testid="f43-picker" >
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
              {t('ws.risk.show_groups')}
              <Sel value={grp} onChange={setGrp} testid="f43-groups" options={[{ v: 'all', label: t('ws.risk.g_all') }, ...groups.map((g: any) => ({ v: g.id, label: t('ws.risk.g_' + g.id) + ' ' + g.items.length }))]} />
            </div>
            <table className="c4-tbl" style={{ marginTop: 6 }}><thead><tr><th>{t('ws.risk.param')}</th><th>{t('ws.risk.group')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
              <tbody>{groups.filter((g: any) => grp === 'all' || g.id === grp).flatMap((g: any) => g.items.map((it: any) => {
                const on = chosen.some((c: any) => c.id === it.id);
                return <tr key={it.id} data-testid={'f43-item-' + it.id}><td>{it.label || t('ws.risk.p_' + it.id)} {it.calc ? null : <Chip kind="na">{t('ws.risk.not_calc')}</Chip>}</td><td className="c4-muted">{t('ws.risk.g_' + g.id)}</td>
                  <td><Btn kind="link" disabled={ro || on} onClick={() => save({ chosen: addChosen(project, chosen, it.id) }, t('ws.risk.picker_title'))} data-testid={'f43-add-' + it.id}>{on ? t('ws.risk.chosen') : t('ws.risk.add')}</Btn></td></tr>;
              }))}</tbody></table>
          </Sec>
          <Sec title={t('ws.risk.chosen_title') + ' · ' + chosen.length} testid="f43-chosen">
            <table className="c4-tbl"><thead><tr><th>{t('ws.risk.param')}</th><th className="n">{t('ws.risk.req_prob')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
              <tbody>{chosen.map((c: any) => (
                <tr key={c.id} data-testid={'f43-chosen-' + c.id}><td>{labelOf(c.id)}</td>
                  <td className="n"><Num value={c.prob} min={0} max={100} width={60} onChange={(v: any) => save({ chosen: chosen.map((y: any) => (y.id === c.id ? { ...y, prob: v } : y)) }, t('ws.risk.req_prob'))} testid={'f43-cp-' + c.id} /> %</td>
                  <td><Btn kind="link" disabled={ro} onClick={() => save({ chosen: removeChosen(chosen, c.id) }, t('ws.risk.picker_title'))} data-testid={'f43-rm-' + c.id}>{t('ws.risk.remove')}</Btn></td></tr>))}
                {!chosen.length ? <tr><td colSpan="3" className="c4-muted">{t('ws.risk.chosen_none')}</td></tr> : null}</tbody></table>
            <div className="c4-note" style={{ marginTop: 4 }}>{t('ws.risk.new_prob', { p: DEFAULT_PROB })}</div>
            <div style={{ marginTop: 8 }}>
              <Check checked={showReport} onChange={(v: any) => save({ showReport: v }, t('ws.risk.sw_report'))} label={t('ws.risk.sw_report')} sub={t('ws.risk.sw_report_sub')} testid="f43-sw-report" />
              <Check checked={showBefore} onChange={(v: any) => save({ showBefore: v }, t('ws.risk.sw_before'))} label={t('ws.risk.sw_before')} sub={t('ws.risk.sw_before_sub')} testid="f43-sw-before" />
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <Btn onClick={() => save({ chosen: DEFAULT_CHOSEN.map((c: any) => ({ ...c })) }, t('ws.risk.reset'))} disabled={ro} data-testid="f43-reset">{t('ws.risk.reset')}</Btn>
              <Btn kind="primary" onClick={analyze} data-testid="f43-run">{t('ws.risk.analyze')}</Btn></div>
          </Sec>
          {ana ? (
            <Sec title={t('ws.risk.results_title')} testid="f43-results">
              <table className="c4-tbl"><thead><tr><th>{t('ws.risk.object')}</th>{Object.keys((ana.rows[0] || { params: {} }).params).map((id: any) => <th key={id} className="n">{labelOf(id)}</th>)}</tr></thead>
                <tbody>{ana.rows.map((r: any) => <tr key={r.key} data-testid={'f43-res-' + r.key}><td><b>{r.kind === 'project' ? t('ws.risk.k_project') : r.id}</b> <span className="c4-muted">{r.kind === 'act' ? r.name : ''}</span></td>
                  {Object.entries(r.params).map(([id, m]: any) => <td key={id} className="n" data-testid={'f43-res-' + r.key + '-' + id}>{m ? (id === 'cost' || id.startsWith('comp:') ? money(cur, m.target) : f2(m.target)) + ' @' + m.prob : '—'}</td>)}</tr>)}</tbody></table>
            </Sec>) : null}
          {ana && showReport ? (
            <Sec title={t('ws.risk.report_title')} testid="f43-report">
              <div data-testid="f43-report-line">{t('ws.risk.report_line', { v: ana.report.versions, p: ana.report.project, w: ana.report.phases, a: ana.report.activities })}</div>
              {ana.report.warnings.length ? ana.report.warnings.map((w: any) => <div key={w.code} className="c4-note c4-bad" data-testid={'f43-warn-' + w.code}>{t('ws.risk.warn_' + w.code, { ids: w.ids.slice(0, 8).join(', ') })}</div>) : <div className="c4-note">{t('ws.risk.warn_none')}</div>}
            </Sec>) : null}
        </>) : null}

        {tab === 'value' ? (
          <Sec title={t('ws.risk.value_title')} testid="f43-value">
            {proj && proj.finish ? (<>
              <div className="c4-grid">
                <div><div style={{ fontSize: 12 }}>{t('ws.risk.v_finish')} (wd) [{f2(proj.finish.tp.o)} / {f2(proj.finish.tp.ml)} / {f2(proj.finish.tp.p)}]</div>
                  <input type="number" value={vf} onChange={(e: any) => setVf(e.target.value)} data-testid="f43-vf" style={{ width: 90, padding: 3 }} /> <b className="c4-mono" data-testid="f43-vf-p">{vfP == null ? '—' : f2(vfP) + ' %'}</b></div>
                <div><div style={{ fontSize: 12 }}>{t('ws.risk.v_cost')} [{money(cur, (proj as any)!.cost.tp.o)} / {money(cur, (proj as any)!.cost.tp.ml)} / {money(cur, (proj as any)!.cost.tp.p)}]</div>
                  <input type="number" value={vc} onChange={(e: any) => setVc(e.target.value)} data-testid="f43-vc" style={{ width: 110, padding: 3 }} /> <b className="c4-mono" data-testid="f43-vc-p">{vcP == null ? '—' : f2(vcP) + ' %'}</b></div>
              </div>
              <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.risk.v_plan', { f: f2(proj.finish.planProb), c: f2((proj as any)!.cost.planProb) })}</div>
            </>) : <div className="c4-note">{t('ws.risk.no_three')}</div>}
          </Sec>
        ) : null}

        {tab === 'curve' ? (<>
          <Sec title={t('ws.risk.curve_title')} testid="f43-curve">
            <div className="c4-note">{t('ws.risk.curve_ref')}</div>
            <table className="c4-tbl" style={{ marginTop: 6 }}><thead><tr><th>{t('ws.risk.model')}</th><th className="n">{t('ws.risk.c_p70')}</th><th className="n">P(23 d)</th><th className="n">P(25 d)</th><th className="n">{t('ws.risk.c_vs')}</th></tr></thead>
              <tbody>
                <tr data-testid="f43-ref-published"><td><b>Spider</b> <span className="c4-muted">{t('ws.risk.published')}</span></td><td className="n">{f2(A20_REFERENCE.target)}</td><td className="n">71.6 %</td><td className="n">80 %</td><td className="c4-muted">{t('ws.risk.c_ref')}</td></tr>
                {ref.map((r: any) => <tr key={r.model} data-testid={'f43-ref-' + r.model}><td>{(MODEL_LABELS as any)[r.model]}</td>{r.compared ? <><td className="n">{f2(r.target)}</td>{r.at.map((p: any, i?: any) => <td key={i} className="n">{f2(p * 100)} %</td>)}<td className="n" data-testid={'f43-vs-' + r.model}>{r.at.map((p: any, i?: any) => { const d = p * 100 - A20_REFERENCE.at[i ? 25 : 23] * 100; return (d > 0 ? '+' : '') + (Math.round(d * 10) / 10); }).join(' / ')} {t('ws.risk.pts')}</td></> : <td colSpan="3" className="c4-muted">{t('ws.risk.not_compared')}</td>}</tr>)}
              </tbody></table>
            <div className="c4-note c4-bad" style={{ marginTop: 8 }} data-testid="f43-statement">{t('ws.risk.statement')}</div>
          </Sec>
          <Sec title={t('ws.risk.chart_title')} testid="f43-chart-sec"><CurveChart tp={A20_REFERENCE_TP} t={t} /></Sec>
          <Sec title={t('ws.risk.fix_title')} right={<span className="c4-muted">{t('ws.risk.fix_sub')}</span>} testid="f43-fixture">
            <div className="c4-kpis">
              <div className="c4-kpi"><span>{t('ws.risk.fx_ml')}</span><b>{fx.ml.wd} wd</b></div><div className="c4-kpi"><span>{t('ws.risk.fx_opt')}</span><b>{fx.opt.wd} wd</b></div><div className="c4-kpi"><span>{t('ws.risk.fx_pes')}</span><b>{fx.pes.wd} wd</b></div>
              <div className="c4-kpi"><span>{t('ws.risk.fx_t70')}</span><b>{f2(fx.target)} wd</b></div><div className="c4-kpi"><span>{t('ws.risk.fx_res')}</span><b>{f2(fx.timeBuffer)} wd</b></div>
            </div>
            <table className="c4-tbl" style={{ marginTop: 6 }}><tbody>
              {fx.checks.map((c: any) => <tr key={c.id} data-testid={'f43-fx-' + c.id}><td>{t('ws.risk.fxc_' + c.id)}</td><td className="c4-mono">{Array.isArray(c.got) ? c.got.join(' / ') : f2(c.got)}</td><td><Chip kind={c.ok ? 'good' : 'bad'}>{c.ok ? t('ws.risk.fx_pass') : t('ws.risk.fx_fail')}</Chip></td></tr>)}
              {fx.tracked.map((x: any) => <tr key={x.id} data-testid={'f43-fx-' + x.id}><td>{t('ws.risk.fxt_' + x.id)}</td><td className="c4-mono">{t('ws.risk.fx_book')} {f2(x.book)} · {t('ws.risk.fx_here')} {f2(x.here)}</td><td><Chip kind="warn">{t('ws.risk.fx_tracked')}</Chip></td></tr>)}
            </tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }} data-testid="f43-fx-summary">{t('ws.risk.fx_summary', { a: fx.passed, b: fx.hard, n: fx.tracked.length })}</div>
          </Sec>
        </>) : null}

        {tab === 'export' ? (
          <Sec title={t('ws.risk.export_title')} testid="f43-export">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Btn onClick={() => saveText((api as any), base0 + '-targets.csv', toCsv(exp))} data-testid="f43-csv">CSV</Btn>
              <Btn onClick={() => saveText((api as any), base0 + '-targets.md', toMarkdown(exp), 'text/markdown')} data-testid="f43-md">Markdown</Btn>
              <Btn onClick={() => saveXlsx(base0 + '-targets.xlsx', [{ name: 'Targets', rows: [COLS, ...exp.map((r: any) => COLS.map((c: any) => (r[c] == null ? '' : r[c])))] }])} data-testid="f43-xlsx">XLSX</Btn></div>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.risk.export_note')}</div>
            <div className="c4-stamp" data-testid="f43-export-first">{exp[0] ? COLS.map((c: any) => exp[0][c] == null ? '' : exp[0][c]).join(' | ') : ''}</div>
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
const A20_REFERENCE_TP = { o: 12, ml: 19, p: 35 };

const CURVE_COLORS = { spider: '#C2410C', tri: '#2457C5', pert: '#1E7A4D', uniform: '#6B6B6B' };
/** the probability curves of the models for the A20 triple, with the 70 % line, Spider's two published points and the three versions on the axis */
function CurveChart({ tp, t }: any) {
  const w = 520, h = 190, x0 = 40, x1 = w - 12, y0 = h - 28, y1 = 10, lo = tp.o - 1, hi = tp.p + 1, X = (v: any) => x0 + (v - lo) / (hi - lo) * (x1 - x0), Y = (p: any) => y0 - p * (y0 - y1);
  const pts = (m: any) => { const o = []; for (let v = tp.o; v <= tp.p + 1e-9; v += 0.5) o.push(X(v).toFixed(1) + ',' + Y(cdf(m, tp, v)).toFixed(1)); return o.join(' '); };
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: w }} data-testid="f43-chart" role="img" aria-label={t('ws.risk.chart_title')}>
      {[0, 0.25, 0.5, 0.75, 1].map((p: any) => <g key={p}><line x1={x0} x2={x1} y1={Y(p)} y2={Y(p)} stroke="var(--track)" /><text x="2" y={Y(p) + 3} fontSize="9" fill="var(--dim)">{Math.round(p * 100)}%</text></g>)}
      <line x1={x0} x2={x1} y1={Y(0.7)} y2={Y(0.7)} stroke="var(--bad)" strokeDasharray="4 3" /><text x={x1} y={Y(0.7) - 3} fontSize="9" textAnchor="end" fill="var(--bad)">70 %</text>
      {Object.entries(CURVE_COLORS).map(([m, c]: any) => <polyline key={m} fill="none" stroke={c} strokeWidth="1.6" points={pts(m)} data-testid={'f43-curve-' + m} />)}
      <circle cx={X(A20_REFERENCE.target)} cy={Y(0.7)} r="4" fill="none" stroke="#000" /><circle cx={X(23)} cy={Y(A20_REFERENCE.at[23])} r="4" fill="#000" /><circle cx={X(25)} cy={Y(A20_REFERENCE.at[25])} r="4" fill="#000" />
      {[['O', tp.o], ['ML', tp.ml], ['P', tp.p]].map(([k, v]: any) => <g key={k}><line x1={X(v)} x2={X(v)} y1={y0} y2={y0 + 4} stroke="#555" /><text x={X(v)} y={h - 8} fontSize="9" textAnchor="middle" fill="#555">{k} {v}</text></g>)}
      <g fontSize="9">{Object.entries(CURVE_COLORS).map(([m, c]: any, i?: any) => <g key={m}><rect x={x0 + 6 + i * 92} y="4" width="8" height="3" fill={c} /><text x={x0 + 17 + i * 92} y="9" fill="#555">{m}</text></g>)}</g>
    </svg>
  );
}
