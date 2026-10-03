// F43 Analyze risks (SDPM): a required probability per parameter (default 75 %) gives a Finish target and a Total Cost target for the project,
// every WBS phase and every activity; a value gives its probability; the curve model page compares the models with Spider's published points.
// The three-point values come from the three versions (F60); targets are fixed for the trend and buffers in F63.
import React from 'react';
import { targetRows, probOfValue, fixTargets, exportRows, toCsv, toMarkdown, DEFAULT_PROB, clampProb } from '../logic/riskTargets.js';
import { MODELS, MODEL_LABELS, A20_REFERENCE, compareModels } from '../logic/riskCurves.js';
import { useAppRev, Chip, Btn, Sec, Tabs, Radio, money } from './c09kit.jsx';
import { Num, Sel, saveText, saveXlsx } from './c09kit.jsx';

const f2 = (x) => (x == null ? '—' : (Math.round(x * 100) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const COLS = ['key', 'kind', 'name', 'prob', 'finishTarget', 'finishBuffer', 'costTarget', 'costBuffer', 'model', 'seed', 'iterations', 'fingerprint'];

export default function F43Window({ api, props }) {
  const t = api.t, app = api.app;
  useAppRev(api);
  const project = app.project, x = api.ext('F43') || {}, ro = api.role() === 'viewer';
  const prob = clampProb(x.prob == null ? DEFAULT_PROB : x.prob), probs = x.probs || {}, model = MODELS.includes(x.model) ? x.model : 'spider', base = x.base === 'opt' ? 'opt' : 'ml';
  const [tab, setTab] = React.useState(props && ['targets', 'value', 'curve', 'export'].includes(props.tab) ? props.tab : 'targets'), [kind, setKind] = React.useState('all'), [vf, setVf] = React.useState(''), [vc, setVc] = React.useState(''), [msg, setMsg] = React.useState('');
  const save = (patch, label) => api.setExt('F43', { prob, probs, model, base, ...patch }, label || t('ws.risk.edit'));
  const rows = React.useMemo(() => targetRows(project, { prob, probs, model, base }), [project, prob, JSON.stringify(probs), model, base]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = rows.filter(r => r.key === 'project' || kind === 'all' || r.kind === kind);
  const proj = rows[0], cur = project.currency;
  const exp = exportRows(rows, { model });
  const base0 = (project.name || 'project').replace(/[^\w.-]+/g, '_');
  const setRowProb = (key, v) => save({ probs: { ...probs, [key]: clampProb(v) } }, t('ws.risk.row_prob', { k: key }));
  const resetRow = (key) => { const p = { ...probs }; delete p[key]; save({ probs: p }); };
  const fix = () => {
    const f = fixTargets(project, { prob, probs, model, base }), e63 = api.ext('F63') || {};
    api.setExt('F63', { ...e63, fixed: f, trends: e63.trends || [] }, t('ws.risk.fix'));
    setMsg(t('ws.risk.fixed', { n: Object.keys(f.targets).length }));
  };
  const vfP = proj && proj.finish && vf !== '' ? probOfValue(proj, 'finish', +vf, model) : null, vcP = proj && proj.cost && vc !== '' ? probOfValue(proj, 'cost', +vc, model) : null;
  const ref = compareModels(A20_REFERENCE_TP, { prob: 0.7, values: [23, 25] });
  const tabs = [{ v: 'targets', label: t('ws.risk.tab_targets') }, { v: 'value', label: t('ws.risk.tab_value') }, { v: 'curve', label: t('ws.risk.tab_curve') }, { v: 'export', label: t('ws.risk.tab_export') }];
  return (
    <div className="c4" data-testid="f43">
      <div className="c4-head">
        <span className="c4-title">{t('ws.risk.title')}</span>
        <Chip kind="good" testid="f43-model-chip">{MODEL_LABELS[model]}</Chip>
        <span className="c4-sub">{t('ws.risk.sub')}</span><span className="c4-grow" />
        <Btn kind="primary" onClick={fix} disabled={ro || !proj || !proj.finish} data-testid="f43-fix">{t('ws.risk.fix')}</Btn>
      </div>
      {msg ? <div className="c4-note" style={{ padding: '6px 14px 0' }} data-testid="f43-msg">{msg}</div> : null}
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="c4-body">
        {tab === 'targets' ? (<>
          <Sec title={t('ws.risk.params')} testid="f43-params">
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12 }}>
              {t('ws.risk.prob')}<Num value={prob} min={0} max={100} width={60} onChange={v => save({ prob: v }, t('ws.risk.prob'))} testid="f43-prob" /><span>%</span>
              {t('ws.risk.model')}<Sel value={model} onChange={v => save({ model: v })} testid="f43-model" options={MODELS.map(m => ({ v: m, label: MODEL_LABELS[m] }))} />
              {t('ws.risk.plan')}<Sel value={base} onChange={v => save({ base: v })} testid="f43-base" options={[{ v: 'ml', label: t('ws.risk.plan_ml') }, { v: 'opt', label: t('ws.risk.plan_opt') }]} /></div>
            <div style={{ marginTop: 8 }}><Radio value={kind} onChange={setKind} testid="f43-kind" options={[{ v: 'project', label: t('ws.risk.k_project') }, { v: 'wbs', label: t('ws.risk.k_wbs') }, { v: 'act', label: t('ws.risk.k_act') }, { v: 'all', label: t('ws.risk.k_all') }]} /></div>
          </Sec>
          <Sec title={t('ws.risk.table') + ' · ' + shown.length} testid="f43-table">
            <table className="c4-tbl"><thead><tr><th>{t('ws.risk.param')}</th><th className="n">%</th><th className="n">{t('ws.risk.f_plan')}</th><th className="n">{t('ws.risk.f_target')}</th><th className="n">{t('ws.risk.f_buffer')}</th><th className="n">{t('ws.risk.c_plan')}</th><th className="n">{t('ws.risk.c_target')}</th><th className="n">{t('ws.risk.c_buffer')}</th></tr></thead>
              <tbody>{shown.map(r => (
                <tr key={r.key} data-testid={'f43-row-' + r.key}><td><b>{r.kind === 'project' ? t('ws.risk.k_project') : r.id}</b> <span className="c4-muted">{r.kind === 'project' ? r.name : r.kind === 'wbs' ? '' : r.name}</span></td>
                  <td className="n"><Num value={Math.round(r.prob * 100) / 100} min={0} max={100} width={54} onChange={v => setRowProb(r.key, v)} testid={'f43-p-' + r.key} />{r.key in probs ? <Btn kind="link" onClick={() => resetRow(r.key)}>x</Btn> : null}</td>
                  {r.finish ? <><td className="n">{f2(r.finish.plan)}</td><td className="n" data-testid={'f43-ft-' + r.key}><b>{f2(r.finish.target)}</b></td><td className="n">{f2(r.finish.buffer)}</td>
                    <td className="n">{f2(r.cost.plan)}</td><td className="n" data-testid={'f43-ct-' + r.key}><b>{f2(r.cost.target)}</b></td><td className="n">{f2(r.cost.buffer)}</td></> : <td colSpan="6" className="c4-muted">{t('ws.risk.no_three')}</td>}</tr>))}</tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.risk.note', { cur: cur || '' })}</div>
          </Sec>
        </>) : null}

        {tab === 'value' ? (
          <Sec title={t('ws.risk.value_title')} testid="f43-value">
            {proj && proj.finish ? (<>
              <div className="c4-grid">
                <div><div style={{ fontSize: 12 }}>{t('ws.risk.v_finish')} (wd) [{f2(proj.finish.tp.o)} / {f2(proj.finish.tp.ml)} / {f2(proj.finish.tp.p)}]</div>
                  <input type="number" value={vf} onChange={e => setVf(e.target.value)} data-testid="f43-vf" style={{ width: 90, padding: 3 }} /> <b className="c4-mono" data-testid="f43-vf-p">{vfP == null ? '—' : f2(vfP) + ' %'}</b></div>
                <div><div style={{ fontSize: 12 }}>{t('ws.risk.v_cost')} [{money(cur, proj.cost.tp.o)} / {money(cur, proj.cost.tp.ml)} / {money(cur, proj.cost.tp.p)}]</div>
                  <input type="number" value={vc} onChange={e => setVc(e.target.value)} data-testid="f43-vc" style={{ width: 110, padding: 3 }} /> <b className="c4-mono" data-testid="f43-vc-p">{vcP == null ? '—' : f2(vcP) + ' %'}</b></div>
              </div>
              <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.risk.v_plan', { f: f2(proj.finish.planProb), c: f2(proj.cost.planProb) })}</div>
            </>) : <div className="c4-note">{t('ws.risk.no_three')}</div>}
          </Sec>
        ) : null}

        {tab === 'curve' ? (<>
          <Sec title={t('ws.risk.curve_title')} testid="f43-curve">
            <div className="c4-note">{t('ws.risk.curve_ref')}</div>
            <table className="c4-tbl" style={{ marginTop: 6 }}><thead><tr><th>{t('ws.risk.model')}</th><th className="n">{t('ws.risk.c_p70')}</th><th className="n">P(23 d)</th><th className="n">P(25 d)</th></tr></thead>
              <tbody>
                <tr data-testid="f43-ref-published"><td><b>Spider</b> <span className="c4-muted">{t('ws.risk.published')}</span></td><td className="n">{f2(A20_REFERENCE.target)}</td><td className="n">71.6 %</td><td className="n">80 %</td></tr>
                {ref.map(r => <tr key={r.model} data-testid={'f43-ref-' + r.model}><td>{MODEL_LABELS[r.model]}</td>{r.compared ? <><td className="n">{f2(r.target)}</td>{r.at.map((p, i) => <td key={i} className="n">{f2(p * 100)} %</td>)}</> : <td colSpan="3" className="c4-muted">{t('ws.risk.not_compared')}</td>}</tr>)}
              </tbody></table>
            <div className="c4-note c4-bad" style={{ marginTop: 8 }} data-testid="f43-statement">{t('ws.risk.statement')}</div>
          </Sec>
        </>) : null}

        {tab === 'export' ? (
          <Sec title={t('ws.risk.export_title')} testid="f43-export">
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Btn onClick={() => saveText(api, base0 + '-targets.csv', toCsv(exp))} data-testid="f43-csv">CSV</Btn>
              <Btn onClick={() => saveText(api, base0 + '-targets.md', toMarkdown(exp), 'text/markdown')} data-testid="f43-md">Markdown</Btn>
              <Btn onClick={() => saveXlsx(base0 + '-targets.xlsx', [{ name: 'Targets', rows: [COLS, ...exp.map(r => COLS.map(c => (r[c] == null ? '' : r[c])))] }])} data-testid="f43-xlsx">XLSX</Btn></div>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.risk.export_note')}</div>
            <div className="c4-stamp" data-testid="f43-export-first">{exp[0] ? COLS.map(c => exp[0][c] == null ? '' : exp[0][c]).join(' | ') : ''}</div>
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
const A20_REFERENCE_TP = { o: 12, ml: 19, p: 35 };
