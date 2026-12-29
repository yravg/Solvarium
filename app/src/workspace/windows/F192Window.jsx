import Delivery from '../../views/whatif/Delivery.jsx';
import { optimizedSpec } from '../../views/whatif/deliverySources.js';
import React from 'react';
import '../../i18n/ws/optimize.js';
import './F192.css';
import { tr } from '../../i18n/index.js';
import { hasResourceDemand } from '../../engine/resourceDemand.ts';
import { Segmented, Select, Input, EmptyState } from '../../design/ui';
import { isDemoGalleryProject } from '../../projects/store.js';
import { planWhatIfs, whatIfFromText, savedPlan } from '../../agent/workflow/explore.js';
import { DEFAULT_AXES, axisChoices, axisValue, normalizeAxes, paretoOptimal, filterSolutions, setFavourite, rangeSummary, clusterNear } from '../../analysis/optimize/solutionSet.ts';
import { optimizeAcrossPlans, scoreTargeted } from '../../analysis/optimize/solutionMetrics.ts';
import { useAppRev, useVersionList, Btn, Chip } from './c08kit.tsx';
import { Scatter, Popover, colorFor, axisName, fmtAxis, money } from './F192Chart.tsx';
import Compare from './F192Compare.tsx';

const dayIso = (start, d) => (start ? new Date(Date.parse(start + 'T00:00:00Z') + d * 86400000).toISOString().slice(0, 10) : String(d));
const pct = (s) => (s === '' || s == null ? '' : Number(s) / 100);
const range = (recs) => { const r = rangeSummary(recs); const f = ([a, b]) => (a === b ? a : a + '–' + b); return r ? tr('ws.opt.range', { wd: f(r.wd), cal: f(r.calendar) }) : tr('ws.opt.range_none'); };

export default function F192Window({ api }) {
  const t = (k, v) => tr('ws.opt.' + k, v);
  useAppRev(api);
  const project = api.project();
  const { vers, active } = useVersionList(api);
  const ext = api.ext('F192') || {}, prefs = api.prefs('F192'), canWrite = api.role() !== 'viewer';
  const [mode, setMode] = React.useState('scenarios');
  const [axes, setAxes] = React.useState({ ...DEFAULT_AXES, color: 'scenario' });
  const [cluster, setCluster] = React.useState(false);
  const [spec, setSpec] = React.useState({ costMax: '', daysMax: '', utilMin: '', critMax: '', types: [] });
  const [scen, setScen] = React.useState(() => [{ id: 'base', name: t('current'), levers: {} }]);
  const [colors, setColors] = React.useState(() => prefs.get('colors', {}));
  const [planSel, setPlanSel] = React.useState(null);
  const [records, setRecords] = React.useState([]);
  const [busy, setBusy] = React.useState(false);
  const [note, setNote] = React.useState('');
  const [openKey, setOpenKey] = React.useState(null);
  const [ticked, setTicked] = React.useState(() => new Set());
  const [analyze, setAnalyze] = React.useState(null);
  const [showCmp, setShowCmp] = React.useState(false);
  const [form, setForm] = React.useState(null);
  const [appliedKey, setAppliedKey] = React.useState(null);
  const tgt = (api.app.state.an.timecost || {}).targeted || null;

  if (!project) return <div className="opt" data-testid="f192"><p>{t('no_project')}</p></div>;
  const startDate = api.app.state.startDate, cpm = api.cpm(), cpmOk = !!(cpm && cpm.ok), noRes = !hasResourceDemand(project);
  const openPlanId = active ? active.cutoff.id : 'open';
  const planList = vers.length > 1 ? vers.map(v => ({ id: v.id, label: v.label, startDate: v.startDate, project: v.project })) : [{ id: 'open', label: project.name || t('current'), startDate, project }];
  const selected = planSel || [openPlanId];
  const milestones = project.activities.filter(a => a.dur === 0).map(a => ({ id: a.id, name: a.name || a.id }));
  const choices = axisChoices(milestones), ax = normalizeAxes({ color: 'scenario', ...axes }, choices);
  const colorAxis = ax.color || 'scenario';
  const scOrder = [...scen.map(s => s.id), 'targeted'];
  const sample = !!(active && (() => { try { return isDemoGalleryProject(active.project); } catch (_e) { return false; } })());
  const openPlanLabel = project.name || t('current');
  const targetedRec = React.useMemo(() => {
    if (!tgt || !cpmOk) return null;
    try { return scoreTargeted(project, tgt, { n: records.length + 1, planId: openPlanId, planLabel: openPlanLabel, startDate, scenarioName: t('targeted') }); } catch (_e) { return null; }
  }, [tgt, project, cpmOk, records.length, openPlanId, openPlanLabel, startDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const rawAll = targetedRec ? [...records, targetedRec] : records;
  const all = rawAll.filter((r) => Number.isFinite(Number(r.calendarDays)) && Number.isFinite(Number(r.cost)) && Number.isFinite(Number(r.finish)));
  const paretoSet = React.useMemo(() => new Set(paretoOptimal(all, ax.x, ax.y)), [all, ax.x, ax.y]);
  const specN = { costMax: spec.costMax, daysMax: spec.daysMax, utilMin: pct(spec.utilMin), critMax: pct(spec.critMax), types: spec.types };
  const match = mode === 'solutions' && all.length ? new Set(filterSolutions(all, specN).match) : null;
  const hasSpec = !!(spec.costMax !== '' || spec.daysMax !== '' || spec.utilMin !== '' || spec.critMax !== '' || spec.types.length);
  const favourite = all.some(r => r.key === ext.favourite) ? ext.favourite : null;
  const byKey = new Map(all.map(r => [r.key, r]));
  const rec = openKey ? byKey.get(openKey) : null;
  const pickedRecs = all.filter(r => ticked.has(r.key));
  const cVals = colorAxis !== 'scenario' && all.length ? all.map(r => axisValue(r, colorAxis)).filter(Number.isFinite) : [];

  const setColor = (id, c) => { const next = { ...colors, [id]: c }; setColors(next); prefs.set('colors', next); };
  const star = (key) => { const r = api.setExt('F192', { ...ext, ...setFavourite(ext, key) }, t('star')); if (r && r.ok === false) api.toast(r.error); };
  const tick = (key) => setTicked(s => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const run = () => {
    setBusy(true); setNote('');
    setTimeout(() => {
      try {
        const plans = planList.filter(p => selected.includes(p.id));
        const out = optimizeAcrossPlans(plans, scen, { seed: 1, n: 12, budget: 60 });
        const errs = out.errors.map(e => t('plan_err', { plan: (planList.find(p => p.id === e.planId) || {}).label, error: e.error })).join('; ');
        if (out.records.length) { setRecords(out.records); setTicked(new Set()); setOpenKey(null); setAnalyze(null); setShowCmp(false); setMode(m => (m === 'scenarios' ? 'solutions' : m)); setNote(errs); }
        else setNote(errs || t('no_plan'));
      } catch (e) { setNote(String(e && e.message || e)); }
      setBusy(false);
    }, 30);
  };
  const suggestions = React.useMemo(() => { try { return planWhatIfs(project); } catch (_e) { return []; } }, [project]);
  const addScenario = () => {
    let w = suggestions.find(s => s.id === form.pick);
    if (!w && form.text.trim()) { const r = whatIfFromText(project, form.text); if (!r.levers) { setForm(f => ({ ...f, bad: r.reason })); return; } w = { id: 'u' + (scen.length), name: r.name, levers: r.levers }; }
    if (!w) return;
    setScen(xs => (xs.some(x => x.id === w.id) ? xs : [...xs, { id: w.id, name: w.name, levers: w.levers }]));
    setForm(null);
  };
  const goTargeted = () => api.app.setState(s => ({ tab: 'timecost', menu: null, sub: { ...s.sub, timecost: 'crash' } }));
  const apply = (r) => {
    const sc = scen.find(s => s.id === r.scenarioId) || { levers: {} };
    let res; try { res = api.commit(savedPlan(project, sc.levers, r.sol), t('applied', { n: r.n })); } catch (e) { res = { ok: false, error: String(e && e.message || e) }; }
    if (res && res.ok === false) api.toast(res.error);
    else setAppliedKey(r.key);
  };
  const undoApply = () => {
    if (api.app && api.app.undo) api.app.undo();
    setAppliedKey(null);
  };
  const members = rec ? clusterNear(all, { off: !cluster }).find(c => c.members.some(m => m.key === rec.key)).members : [];
  const disabled = busy || !cpmOk || noRes;

  return (
    <div className="opt" data-testid="f192">
      <header className="opt-head">
        <h2>{t('title')}</h2>
        <span className="opt-muted">{project.name}</span>
        {cpmOk && Number.isFinite(Number(cpm.makespan)) ? <Chip testid="f192-makespan">{String(cpm.makespan)}</Chip> : null}
        {sample ? <Chip testid="f192-sample">{t('sample')}</Chip> : null}
        {all.length ? <Chip kind="good" testid="f192-pareto-chip">{t('pareto_n', { n: paretoSet.size })}</Chip> : null}
      </header>
      <div className="opt-bar" data-testid="f192-bar">
        <Segmented label={t('show')} value={mode} onChange={setMode} items={[{ value: 'plans', label: t('f_plans'), testid: 'f192-mode-plans' }, { value: 'scenarios', label: t('f_scen'), testid: 'f192-mode-scenarios' }, { value: 'solutions', label: t('f_sols'), testid: 'f192-mode-solutions' }]} />
        <span className="opt-axes" role="group" aria-label={t('axes')} data-feature="SDV16">
          <label>{t('ax_x')} <Select value={ax.x} onChange={e => setAxes({ ...ax, x: e.target.value })} options={choices.x.map(k => ({ value: k, label: axisName(k, milestones) }))} data-testid="f192-ax-x" /></label>
          <label>{t('ax_y')} <Select value={ax.y} onChange={e => setAxes({ ...ax, y: e.target.value })} options={choices.y.map(k => ({ value: k, label: axisName(k, milestones) }))} data-testid="f192-ax-y" /></label>
          <label>{t('ax_color')} <Select value={colorAxis} onChange={e => setAxes({ ...ax, color: e.target.value })} options={choices.color.map(k => ({ value: k, label: axisName(k, milestones) }))} data-testid="f192-ax-color" /></label>
        </span>
        <label className="opt-check" title={t('cluster_tip')}><input type="checkbox" checked={cluster} onChange={e => setCluster(e.target.checked)} data-testid="f192-cluster" /> {t('cluster')}</label>
      </div>
      <div className="opt-row" aria-label={t('add')}>
        <Btn disabled={!cpmOk} onClick={goTargeted} data-testid="f192-targeted">{t('targeted')}</Btn>
        <Btn disabled={!cpmOk || noRes} onClick={() => setForm(f => f || { pick: '', text: '', bad: '' })} data-testid="f192-new">{t('new_scen')}</Btn>
        <Btn kind="primary" disabled={disabled} onClick={run} data-testid="f192-run">{busy ? t('running') : t('run')}</Btn>
        {!canWrite ? <span className="opt-muted">{t('viewer')}</span> : null}
      </div>
      {form ? <div className="opt-form" data-testid="f192-form">
        <label>{t('ns_pick')} <Select value={form.pick} onChange={e => setForm(f => ({ ...f, pick: e.target.value, bad: '' }))} options={[{ value: '', label: '' }, ...suggestions.map(s => ({ value: s.id, label: s.name }))]} data-testid="f192-ns-pick" /></label>
        <label>{t('ns_text')} <Input value={form.text} placeholder={t('ns_ph')} onChange={e => setForm(f => ({ ...f, text: e.target.value, bad: '' }))} data-testid="f192-ns-text" /></label>
        <Btn onClick={addScenario} data-testid="f192-ns-add">{t('ns_add')}</Btn><Btn onClick={() => setForm(null)}>{t('close')}</Btn>
        {form.bad ? <p role="alert" className="opt-err" data-testid="f192-ns-bad">{t('ns_bad', { reason: form.bad })}</p> : null}
      </div> : null}
      {note ? <p role="status" className="opt-note" data-testid="f192-note">{note}</p> : null}
      <div className="opt-body">
        <aside className="opt-list" data-testid="f192-list">
          {mode === 'scenarios' ? <ul>{scen.map((s, i) => { const rs = records.filter(r => r.scenarioId === s.id); return (
            <li key={s.id} data-testid={'f192-sc-' + s.id}>
              <input type="color" aria-label={t('colour', { name: s.name })} value={colorFor(colors, s.id, i)} onChange={e => setColor(s.id, e.target.value)} data-testid={'f192-color-' + s.id} />
              <span><b>{s.name}</b><br /><span className="opt-muted">{range(rs)}</span></span>
              {s.id !== 'base' ? <button type="button" className="c4-btn" aria-label={t('ns_remove', { name: s.name })} onClick={() => { setScen(xs => xs.filter(x => x.id !== s.id)); setRecords(rr => rr.filter(r => r.scenarioId !== s.id)); }}>×</button> : null}
            </li>); })}
            {targetedRec ? <li key="targeted" data-testid="f192-sc-targeted">
              <input type="color" aria-label={t('colour', { name: t('targeted') })} value={colorFor(colors, 'targeted', scOrder.indexOf('targeted'))} onChange={e => setColor('targeted', e.target.value)} data-testid="f192-color-targeted" />
              <span><b>{t('targeted')}</b><br /><span className="opt-muted">{range([targetedRec])}</span></span>
              <button type="button" className="c4-btn" aria-label={t('targeted_clear')} onClick={() => api.app.setState(st => ({ an: { ...st.an, timecost: { ...(st.an.timecost || {}), targeted: null } } }))} data-testid="f192-targeted-clear">×</button>
            </li> : null}</ul> : null}
          {mode === 'plans' ? (planList.length > 1 ? <>
            <h3>{t('pl_title')}</h3>
            <ul>{planList.map(p => { const rs = all.filter(r => r.planId === p.id); return (
              <li key={p.id} data-testid={'f192-plan-' + p.id}>
                <input type="checkbox" id={'f192-pl-' + p.id} checked={selected.includes(p.id)} onChange={() => setPlanSel(selected.includes(p.id) ? selected.filter(x => x !== p.id) : [...selected, p.id])} />
                <label htmlFor={'f192-pl-' + p.id}><b>{p.label}</b>{p.id === openPlanId ? ' · ' + t('pl_open') : ''}<br /><span className="opt-muted">{range(rs)}</span></label>
              </li>); })}</ul>
          </> : <p className="opt-muted" data-testid="f192-plans-none">{t('pl_none')}</p>) : null}
          {mode === 'solutions' ? <>
            <div className="opt-filter" data-testid="f192-filter">
              {[['costMax', 'f_cost'], ['daysMax', 'f_dur'], ['utilMin', 'f_util'], ['critMax', 'f_crit']].map(([k, s]) => <label key={k}>{t(s)} <Input type="number" min="0" value={spec[k]} onChange={e => setSpec(x => ({ ...x, [k]: e.target.value }))} data-testid={'f192-flt-' + k} /></label>)}
              <fieldset><legend>{t('f_type')}</legend>{['crew', 'hold', 'order', 'targeted'].map(k => <label key={k} className="opt-check"><input type="checkbox" checked={spec.types.includes(k)} onChange={() => setSpec(x => ({ ...x, types: x.types.includes(k) ? x.types.filter(y => y !== k) : [...x.types, k] }))} data-testid={'f192-flt-type-' + k} /> {t('type_' + k)}</label>)}</fieldset>
              {match && hasSpec ? <p role="status" data-testid="f192-match">{t('match', { n: match.size })}. {t('match_note')}</p> : null}
            </div>
            {all.length ? <div className="opt-scroll"><table className="c4-tbl" data-testid="f192-table"><thead><tr><th /><th>{t('col_n')}</th><th className="opt-col-scen">{t('col_scen')}</th><th>{t('col_cal')}</th><th>{t('col_cost')}</th><th>{t('col_util')}</th></tr></thead>
              <tbody>{all.map(r => <tr key={r.key} className={match && !match.has(r.key) ? 'dim' : ''} aria-selected={r.key === openKey}>
                <td><input type="checkbox" checked={ticked.has(r.key)} aria-label={t('tick') + ' ' + t('sol_n', { n: r.n })} onChange={() => tick(r.key)} data-testid={'f192-tick-' + r.n} /></td>
                <td><button type="button" className="c4-link" onClick={() => setOpenKey(r.key)}>{favourite === r.key ? '★ ' : ''}{paretoSet.has(r.key) ? '◆ ' : ''}{r.n}</button></td><td className="opt-col-scen">{r.scenarioName}</td><td className="n">{r.calendarDays}</td><td className="n">{money(r.cost)}</td><td className="n">{Math.round(r.utilization * 100)}%</td></tr>)}</tbody></table></div> : null}
          </> : null}
        </aside>
        <div className="opt-chart" data-testid="f192-chart">
          {!cpmOk ? <div role="alert" className="opt-state err" data-testid="f192-error"><h3>{t('err_t')}</h3><p>{t('err_b')}</p></div>
            : noRes ? <EmptyState title={t('e_res_t')} body={t('e_res_b')} testid="f192-empty-res" />
            : !all.length ? <EmptyState title={t('e_sol_t')} body={t('e_sol_b')} testid="f192-empty-sol" />
            : <>
              <Scatter recs={all} axes={ax} milestones={milestones} cluster={cluster} match={match} colors={colors} scOrder={scOrder} favourite={favourite} ticked={ticked} openKey={openKey} onOpen={k => { setOpenKey(k); setAnalyze(null); }} />
              {cVals.length ? (
                <p className="opt-muted" data-testid="f192-color-legend">
                  {t('color_range', { axis: axisName(colorAxis, milestones), lo: fmtAxis(colorAxis, Math.min(...cVals)), hi: fmtAxis(colorAxis, Math.max(...cVals)) })}
                </p>
              ) : null}
            </>}
          {rec ? <Popover rec={rec} members={members} pareto={paretoSet.has(rec.key)} favourite={favourite} ticked={ticked} canWrite={canWrite} onStar={() => star(rec.key)} onTick={() => tick(rec.key)} onAnalyze={() => setAnalyze(rec.key)} onClose={() => setOpenKey(null)} /> : null}
        </div>
      </div>
      {pickedRecs.length >= 2 ? (showCmp ? <Compare recs={pickedRecs} project={project} onClose={() => setShowCmp(false)} /> : <Btn onClick={() => setShowCmp(true)} data-testid="f192-open-compare">{t('compare_n', { n: pickedRecs.length })}</Btn>) : null}
      {analyze && byKey.get(analyze) ? (() => { const r = byKey.get(analyze), mine = (r.planId === openPlanId || r.planId === 'open') && r.type !== 'targeted'; return (
        <section className="opt-cmp" data-testid="f192-analyze" aria-label={t('analyze_title', { n: r.n })}>
          <header className="opt-pop-h"><b>{t('analyze_title', { n: r.n })}</b><span className="opt-row">
            <Delivery test="f192-present" make={()=>optimizedSpec(r,planList,scen,tgt)}/>
            <Btn kind="primary" disabled={!canWrite || !mine} onClick={() => apply(r)} data-testid="f192-apply">{t('apply')}</Btn>
            {appliedKey === r.key ? <Btn onClick={undoApply} data-testid="f192-undo">{t('undo_apply')}</Btn> : null}
            <Btn onClick={() => setAnalyze(null)}>{t('close')}</Btn></span></header>
          <p className="opt-muted">{mine ? t('analyze_note') : r.type === 'targeted' ? t('apply_targeted') : t('apply_other')}</p>
          <div className="opt-scroll"><table className="c4-tbl"><thead><tr><th>{t('col_act')}</th><th>{t('col_start')}</th><th>{t('col_end')}</th></tr></thead>
            <tbody>{project.activities.filter(a => r.S[a.id] != null).slice(0, 60).map(a => <tr key={a.id}><td>{a.name || a.id}</td><td>{dayIso(startDate, r.S[a.id])}</td><td>{dayIso(startDate, Math.max(r.S[a.id], r.ms[a.id] - 1))}</td></tr>)}</tbody></table></div>
        </section>); })() : null}
    </div>
  );
}
