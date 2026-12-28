import React, { useMemo, useRef, useState } from 'react';
import './quality.css';
import { METRICS } from '../../../analysis/quality/demo.js';
import { scheduleOf } from '../../../analysis/quality/schedule.js';
import { runGuards } from '../../../analysis/quality/integrity.js';
import { LIBRARY, CATEGORIES, PRESETS, presetScheme, defOf, evaluate, runScheme, bandText, storedText, validateDef, exportScheme, importScheme, libraryByCode, schemeMarkdown, failingFirst, versionDelta, editableScheme, aliceBand, aliceIssueSheets } from '../../../analysis/quality/metrics.js';
import './aliceStrings.js';
import { maturity } from '../../../analysis/quality/scorecard.ts';
import { useRevisions } from '../forensics/useRevisions.js';
import { confirmDialog } from '../../../util/appDialog.ts';
import { download, writeXlsx, XLSX_MIME } from '../../../analysis/quality/xlsx.js';
import { cellActs, actsCsv } from '../../../analysis/quality/ribbon.js';
import { healthInput } from '../../../agent/dcma.js';
import { tr } from '../../../i18n/index.js';
import { Input, Select, Stepper as Steps, Tabs } from '../../../design/ui';
import { ACT_FIELDS, LINK_FIELDS, clauseOf } from '../../../analysis/quality/metrics.js';
import { buildConstruction, solveCPM } from '../../../engine/engine.js';

// T-26-02: the edit card previews every draft on the Riverside Depot fixture too, so a metric can be tried with no project open.
let FIXTURE = null;
const fixtureS = () => FIXTURE || (FIXTURE = (() => { const p = buildConstruction(); return scheduleOf(p, solveCPM(p)); })());
const NUM_FIELDS = new Set(['dur', 'rem', 'tf_wd', 'tf', 'crew', 'lag']);
import { loadSchemes, saveSchemes, createSet, updateSet, duplicateSet, deleteSet, attachSet, attachedSet, schemeOfSet, activeScheme, projectKeyOf, browserStore } from '../../../analysis/quality/schemeStore.ts';
import { keyActivate } from '../../../util/keyActivate.js';
import { assureReadError, assureDemoBand } from './Quality.jsx';
import { fileStem } from '../../../util/fileStem.js';

// Assurance · Metrics (Metrics.dc.html, F08/F09): metric library, the project's scheme, edit one metric, JSON profile.
const COLS = '34px 160px 1fr 136px 30px 132px 44px 12px';
const CHIP = { pass: 'p', warn: 'w', fail: 'f', info: 'n', 'n/c': 'n' };
const CAT_NOTE = {
  Constraints: 'hard = SO FO SOB FOB MSO MFO · soft = SNET FNET ALAP',
  Float: "working days on each activity's own calendar",
  'Critical path': 'the test re-runs CPM · a static filter does not count',
};

// Five-step strip shared by Metrics and Ribbon (artboard stepper in place of the caption).
export function Stepper({ on, ctx }) {
  const steps = [[tr('quality.1_pick_scheme'), ['assurance', 'metrics']], ['2 Run', ['assurance', 'metrics']], ['3 Ribbon', ['assurance', 'ribbon']], [tr('quality.4_drill_down_to_activities'), ['assurance', 'quality']], ['5 Report', ['reports', 'reports']]];
  return <Steps label={tr('ws.as.flow')} testid="quality-stepper" value={on} steps={steps.map(([label, to], i) => ({ value: i + 1, label, to }))} onChange={v => { const to = steps[v - 1][1]; if (ctx) ctx.go(to[0], to[1]); }} />;
}

export { projectKeyOf };
// The demo keeps its artboard set on the assurance screens; everything else reads the active set.
export const schemeOf = ctx => (ctx.isDemo && !(ctx.an && ctx.an.quality && ctx.an.quality.scheme) ? METRICS.scheme : activeScheme(ctx));
export function setScheme(ctx, next) {
  if (!ctx.isDemo && ctx.project) ctx.project.assurance = { ...(ctx.project.assurance || {}), scheme: next };
  ctx.setAn('quality', { scheme: next });
}

// What changed against the preset the scheme started from: "edited · 3 bands, 2 weights, 4 added".
function editedNote(scheme) {
  const base = PRESETS[scheme.preset || scheme.from]; // a custom copy of a read-only preset (C7) diffs against it
  if (!base) return [tr('quality.custom_scheme'), ''];
  const bm = new Map(base.metrics.map(m => [m.code, m]));
  let bands = 0, weights = 0, added = 0;
  for (const m of scheme.metrics) {
    const b = bm.get(m.code);
    if (!b) { added++; continue; }
    if (m.weight !== b.weight) weights++;
    const J = x => JSON.stringify(x == null ? null : x); // an override that the preset itself carries is not an edit
    if (J(m.bands) !== J(b.bands) || J(m.filter) !== J(b.filter) || J(m.denominator) !== J(b.denominator)) bands++;
  }
  const removed = base.metrics.filter(m => !scheme.metrics.some(x => x.code === m.code)).length;
  if (!bands && !weights && !added && !removed) return [tr('quality.as_preset'), ''];
  return [tr('quality.edited_band', { bands, v1: bands === 1 ? '' : 's' }), tr('quality.weight_added', { weights, v1: weights === 1 ? '' : 's', added, v3: removed ? ', ' + removed + ' removed' : '' })];
}

function realModel(ctx, active) {
  const g = runGuards(ctx.project);
  if (g.blocked) return { blocked: g.blocked };
  const { cpm, scheme } = healthInput(ctx, active);
  const s = scheduleOf(ctx.project, cpm);
  const all = [...LIBRARY, ...scheme.custom.filter(c => !libraryByCode.has(c.code))];
  const inScheme = new Map(scheme.metrics.map(m => [m.code, m]));
  const rows = all.map(d0 => {
    const e = inScheme.get(d0.code);
    const def = e ? defOf(e, scheme.custom) : d0;
    let ev; try { ev = evaluate(def, s); } catch (err) { ev = { result: 'n/c', text: '—', why: err.message, ids: [] }; }
    let text = ev.text;
    if (!def.denominator && !def.special && ev.ids && ev.ids.length && ev.ids.length <= 3) text = ev.ids.length + ' · ' + ev.ids.join(' ');
    return { def, weight: e ? e.weight : def.weight || 0, on: !!e, ...ev, text };
  });
  const run = runScheme(scheme, s);
  const m = ctx.meta;
  return {
    s, rows, composite: run.composite == null ? '—' : run.composite.toFixed(1), weightsSum: run.weights,
    excluded: run.excluded.length ? run.excluded.join(' · ') : 'none', excludedN: run.excluded.length,
    catNotes: {
      Progress: tr('quality.data_date', { dataDate: m.dataDate }), 'Resources & cost': s.hasCost ? '' : tr('quality.cost_not_loaded_in', { rev: m.rev }),
      Baseline: s.hasBaseline ? tr('quality.baseline_dates_from_the_file') : tr('quality.no_baseline_dates_in_the_file'),
    },
  };
}

function demoModel(scheme) {
  const inScheme = new Map(scheme.metrics.map(m => [m.code, m]));
  const rows = LIBRARY.filter(d => METRICS.values[d.code]).map(d0 => {
    const e = inScheme.get(d0.code);
    const def = e ? defOf(e, scheme.custom) : d0;
    return { def, weight: e ? e.weight : METRICS.weights[d0.code] ?? def.weight ?? 0, on: !!e, ids: [], ...METRICS.values[d0.code] };
  });
  return { rows, composite: METRICS.composite, weightsSum: METRICS.weightsSum, excluded: METRICS.excluded, excludedN: 2, catNotes: METRICS.catNotes, demo: true };
}

const pctIn = (d, v) => (v == null ? 'none' : (d.denominator && d.unit !== 'ratio') || d.unit === 'pct' ? (100 * v).toFixed(1) + '%' : String(v));
const pctOut = (d, t) => { const n = parseFloat(String(t).replace('−', '-').replace(/[^\d.-]/g, '')); if (isNaN(n)) return null; return (d.denominator && d.unit !== 'ratio') || d.unit === 'pct' ? n / 100 : n; };

export default function Metrics({ ctx }) {
  const scheme = schemeOf(ctx);
  const model = useMemo(() => (ctx.isDemo ? demoModel(scheme) : realModel(ctx, scheme)), [ctx.isDemo, ctx.project, ctx.cpm, ctx.healthCpm, ctx.healthOpts && ctx.healthOpts.profile, scheme]);
  const [filter, setFilter] = useState('all');
  const [sel, setSel] = useState(ctx.isDemo ? METRICS.selected : null);
  const [draft, setDraft] = useState(null);
  const [rail, setRail] = useState('edit'); // Scheme, Edit and Definition stay mounted
  const [bf, setBf] = useState({ field: '', op: 'is', val: '' });
  const fileRef = useRef(null);
  const [lib, setLib] = useState(() => loadSchemes(browserStore()));
  const [setName, setSetName] = useState('');
  // Version comparison: the same scheme scored on the saved version before the open one.
  const { revs } = useRevisions(ctx);
  const prevRun = useMemo(() => {
    if (ctx.isDemo || !revs) return null;
    const i = revs.findIndex(r => r.project === ctx.project);
    const p = i > 0 ? revs[i - 1] : null;
    if (!p) return null;
    try { const c = runScheme(scheme, scheduleOf(p.project, ctx.E.solveCPM(p.project))).composite; return c == null ? null : { label: p.label, composite: c }; } catch { return null; }
  }, [ctx.isDemo, revs, ctx.project, scheme]); // eslint-disable-line react-hooks/exhaustive-deps
  const readErr = assureReadError(ctx, 'metrics-read-error');
  if (readErr) return readErr;
  if (model.blocked) {
    return <div className="anq"><div className="panel" style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }} data-testid="metrics-blocked"><b style={{ color: 'var(--bad-ink)' }}>{tr('quality.not_scored_circular_logic')}</b>{' '}{tr('quality.fix_the_loop_on_the_quality_screen_first', { v0: model.blocked.ids.join(' → '), v1: model.blocked.ids[0] })}</div></div>;
  }
  const rows = model.rows;
  const selRow = rows.find(r => r.def.code === sel) || rows.find(r => r.on && r.result === 'fail') || rows[0];
  const d = { ...selRow.def, ...(draft || {}) };
  const weight = draft && draft.weight != null ? draft.weight : selRow.weight;
  const nIn = rows.filter(r => r.on).length, nNc = rows.filter(r => r.result === 'n/c').length;
  const shown = rows.filter(r => filter === 'all' || (filter === 'in' ? r.on : r.result === 'n/c'));
  const catList = [...CATEGORIES];
  for (const r of shown) if (r.def.cat && !catList.includes(r.def.cat)) catList.push(r.def.cat);
  const total = LIBRARY.length + scheme.custom.filter(c => !libraryByCode.has(c.code)).length;
  const demoToast = () => ctx.toast(tr('quality.demo_project_schemes_save_on_your_own'));

  const toggle = code => {
    if (ctx.isDemo) return demoToast();
    const on = scheme.metrics.some(m => m.code === code);
    const def = rows.find(r => r.def.code === code).def;
    setScheme(ctx, { ...editableScheme(scheme), metrics: on ? scheme.metrics.filter(m => m.code !== code) : [...scheme.metrics, { code, weight: def.weight || 5 }] });
  };
  const pick = code => { setSel(code); setDraft(null); setRail('edit'); };
  const save = () => {
    if (ctx.isDemo) return demoToast();
    const err = validateDef({ ...d, weight });
    if (err) return ctx.toast(d.code + ': ' + err);
    const entry = { code: d.code, weight };
    const base = libraryByCode.get(d.code);
    if (base) for (const k of ['filter', 'denominator', 'bands', 'direction']) if (JSON.stringify(d[k]) !== JSON.stringify(base[k])) entry[k] = d[k];
    const custom = base ? scheme.custom : scheme.custom.map(c => (c.code === d.code ? { ...c, ...d, weight: undefined } : c));
    const has = scheme.metrics.some(m => m.code === d.code);
    setScheme(ctx, { ...editableScheme(scheme), custom, metrics: has ? scheme.metrics.map(m => (m.code === d.code ? entry : m)) : [...scheme.metrics, entry] });
    setDraft(null);
    ctx.toast(tr('quality.saved_to_the_scheme', { code: d.code }));
  };
  const newMetric = () => {
    if (ctx.isDemo) return demoToast();
    let n = 1; while (scheme.custom.some(c => c.code === 'CU' + n) || libraryByCode.has('CU' + n)) n++;
    const c = { code: 'CU' + n, name: tr('quality.custom_metric', { n }), cat: selRow.def.cat, scope: 'acts', std: 'contract', filter: 'incomplete AND normal', denominator: 'incomplete AND normal', aggregate: 'ratio', bands: { pass: 0.05, warn: 0.05 }, direction: 'lower', formula: 'custom · edit the filter' };
    setScheme(ctx, { ...editableScheme(scheme), custom: [...scheme.custom, c], metrics: [...scheme.metrics, { code: c.code, weight: 0 }] });
    pick(c.code);
  };
  const preset = k => { if (ctx.isDemo) return demoToast(); setScheme(ctx, presetScheme(k)); setDraft(null); ctx.toast(tr('quality.preset_loaded', { label: PRESETS[k].label })); };
  const expMd = () => {
    if (ctx.isDemo) return demoToast();
    const m = ctx.meta;
    download('scorecard-' + (scheme.preset || 'custom').toLowerCase() + '.md', schemeMarkdown(runScheme(scheme, model.s), { name: m.name || ctx.project.name, rev: m.rev, dataDate: m.dataDate, scheme: scheme.preset }), 'text/markdown');
  };
  const expIssues = () => {
    if (ctx.isDemo) return demoToast();
    if (!model.s) return;
    download('alice-issues-' + fileStem(ctx.meta.name) + '.xlsx', writeXlsx(aliceIssueSheets(runScheme(scheme, model.s), model.s, code => tr('quality.alice_' + code.toLowerCase() + '_fix'))), XLSX_MIME);
  };
  const exp = () => download('scheme-' + (scheme.preset || 'custom').toLowerCase() + '.json', exportScheme(scheme), 'application/json');
  const imp = e => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (ctx.isDemo) return demoToast();
    f.text().then(t => { const next = importScheme(t); setScheme(ctx, next); ctx.toast(tr('quality.scheme_imported_metrics', { length: next.metrics.length })); }).catch(err => ctx.toast(tr('quality.import_refused', { message: err.message })));
  };

  // Metric sets: named schemes kept in browser storage, one attached per project.
  const pKey = projectKeyOf(ctx);
  const cur = ctx.isDemo ? null : attachedSet(lib, pKey);
  const keep = next => { setLib(next); if (!saveSchemes(browserStore(), next)) ctx.toast(tr('quality.set_storage_blocked')); };
  const pickSet = id => {
    if (ctx.isDemo) return demoToast();
    const next = attachSet(lib, pKey, id || null); keep(next);
    const s = attachedSet(next, pKey);
    if (s) { setScheme(ctx, schemeOfSet(s)); setDraft(null); ctx.toast(tr('quality.set_attached', { name: s.name })); }
  };
  const saveSet = () => {
    if (ctx.isDemo) return demoToast();
    if (cur && !setName.trim()) { keep(updateSet(lib, cur.id, scheme)); return ctx.toast(tr('quality.set_saved', { name: cur.name })); }
    if (!setName.trim()) return ctx.toast(tr('quality.set_name_first'));
    const r = createSet(lib, setName, scheme); keep(attachSet(r.lib, pKey, r.id)); setSetName('');
    ctx.toast(tr('quality.set_saved', { name: r.lib.sets.find(x => x.id === r.id).name }));
  };
  const dupSet = () => {
    if (ctx.isDemo) return demoToast();
    if (!cur) return;
    const r = duplicateSet(lib, cur.id); keep(attachSet(r.lib, pKey, r.id));
    ctx.toast(tr('quality.set_saved', { name: r.lib.sets.find(x => x.id === r.id).name }));
  };
  const delSet = async () => {
    if (ctx.isDemo) return demoToast();
    if (!cur) return;
    if (!(await confirmDialog({ title: tr('ws.dlg.delete_title'), message: tr('quality.set_delete_confirm', { name: cur.name }), confirmLabel: tr('ws.dlg.delete'), tone: 'danger', testid: 'quality-set-delete' }))) return;
    keep(deleteSet(lib, cur.id)); ctx.toast(tr('quality.set_deleted', { name: cur.name }));
  };

  // Edit-card preview: composite after the draft, on a real project.
  let footer = ctx.isDemo ? METRICS.footer : '';
  if (!ctx.isDemo && (draft || weight !== selRow.weight)) {
    try {
      const trial = { ...scheme, metrics: scheme.metrics.some(m => m.code === d.code) ? scheme.metrics.map(m => (m.code === d.code ? { ...m, ...draft, weight } : m)) : [...scheme.metrics, { code: d.code, ...draft, weight }] };
      const c2 = runScheme(trial, model.s).composite;
      footer = `weight ${selRow.weight} → ${weight} · composite ${model.composite} → ${c2 == null ? '—' : c2.toFixed(1)}`;
    } catch (err) { footer = err.message; }
  }
  let ev = selRow;
  if (!ctx.isDemo && draft) { try { ev = evaluate(d, model.s); } catch (err) { ev = { result: 'n/c', text: '—', why: err.message, ids: [] }; } }
  const drill = ctx.isDemo ? (selRow.def.code === METRICS.selected ? [METRICS.drillN, METRICS.drill] : [0, '—'])
    : [ev.ids ? ev.ids.length : 0, ev.ids && ev.ids.length ? ev.ids.slice(0, 2).map(id => { const a = model.s.byId.get(id); return id + ' ' + (a ? a.name : '') + (a && (d.code === 'FL1' || d.code === 'FL2') ? ' · TF ' + a.tfWd + ' wd' : ''); }).join(' · ') + (ev.ids.length > 2 ? ' …' : '') : '—'];
  // Drill-down list: exactly the activities or links the metric counted (demo: the artboard's one row).
  const drillRows = ctx.isDemo ? (selRow.def.code === METRICS.selected ? [{ id: 'A1280', name: 'Screed drying', wbs: '1.3', value: 'TF 44d 09:00', start: '—', finish: '—', tf: 44 }] : [])
    : cellActs(model.s, d, ev.ids || [], ctx.startDate);
  const toGantt = (ids, title) => { if (!ids.length) return; if (ctx.showInGantt) ctx.showInGantt(ids, title); else ctx.toast(title); };
  const drillCsv = () => { if (ctx.isDemo) return demoToast(); download('metric-' + d.code + '-drill.csv', actsCsv(drillRows), 'text/csv'); };
  const chipTxt = r => (r.result === 'n/c' ? 'n/c' : r.result) + (r.value != null && r.result !== 'n/c' && r.def.denominator ? ' · ' + (r.def.unit === 'ratio' ? r.value.toFixed(2) : (100 * r.value).toFixed(1) + '%') : '');
  let fx; try { fx = evaluate(d, fixtureS()); } catch (err) { fx = { result: 'n/c', text: '—', why: err.message, ids: [] }; }
  const fields = d.scope === 'links' ? LINK_FIELDS : ACT_FIELDS, bField = bf.field in fields ? bf.field : Object.keys(fields)[0];
  const addClause = () => { const c = clauseOf(bField, NUM_FIELDS.has(bField) ? (bf.op === 'is' || bf.op === 'not' ? '>' : bf.op) : bf.op === 'is' || bf.op === 'not' ? bf.op : 'is', bf.val); setDraft({ ...(draft || {}), filter: d.filter ? d.filter + ' AND ' + c : c }); };
  const selChip = ctx.isDemo && selRow.def.code === 'FL1' ? tr('quality.fail_6_7') : chipTxt(ev.def ? ev : { ...ev, def: d });

  return (
    <div className="anq" data-testid="metrics-screen">
      {assureDemoBand(ctx)}
      <div className="anq-split">
      <div className="panel anq-main">
        <div className="ph"><span className="lbl">{tr('quality.metric_library')}</span><span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('quality.metrics_categories_values_for_data_date', { total, length: CATEGORIES.length, rev: ctx.meta.rev, dataDate: ctx.meta.dataDate })}</span><div style={{ flexGrow: 1 }} />
          <div className="seg">{[['all', tr('quality.all')], ['in', tr('quality.in_scheme', { nIn })], ['nc', tr('quality.not_computable', { nNc })]].map(([k, l]) => <button key={k} type="button" className={'pill' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{l}</button>)}</div>
          <button className="btn sm" type="button" onClick={newMetric}>{tr('quality.new_metric')}</button>
        </div>
        <div className="tr" style={{ gridTemplateColumns: COLS, height: 24 }}><span className="th">{tr('quality.code')}</span><span className="th">{tr('quality.metric')}</span><span className="th">{tr('quality.formula_filter_denominator')}</span><span className="th">{tr('quality.bands_pass_warn_fail')}</span><span className="th" style={{ textAlign: 'right' }}>{tr('quality.wt')}</span><span className="th" style={{ textAlign: 'right' }}>{tr('quality.current_value')}</span><span className="th">{tr('quality.band')}</span><span className="th"></span></div>
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'auto' }}>
          {catList.map(cat => {
            const inCat = shown.filter(r => r.def.cat === cat);
            if (!inCat.length) return null;
            const all = LIBRARY.filter(m => m.cat === cat).length;
            const note = model.catNotes[cat] ?? CAT_NOTE[cat] ?? (inCat.length < all ? tr('quality.of_shown', { length: inCat.length, all }) : '');
            return (
              <React.Fragment key={cat}>
                <div className="cat">{cat}<span className="cap">{note}</span></div>
                {inCat.map(r => {
                  const nc = r.result === 'n/c', isSel = r.def.code === selRow.def.code;
                  return (
                    // taste-ignore U02 scheme checkbox is a button inside the row, so the row stays a div
                    <div key={r.def.code} className="tr click" data-testid={'metric-' + r.def.code} onClick={() => pick(r.def.code)}
                      style={{ gridTemplateColumns: COLS, height: 24, ...(isSel ? { background: 'var(--card)', boxShadow: 'inset 2px 0 0 var(--accent)' } : nc ? { background: 'var(--card)' } : null) }} tabIndex={0} onKeyDown={keyActivate(() => pick(r.def.code))}>
                      <span className="code" title={r.def.std ? tr('quality.std') + ': ' + r.def.std : undefined} data-std={r.def.std || undefined}>{r.def.code}</span>
                      <span style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...(nc ? { color: 'var(--muted)' } : null) }} title={[r.def.tipKey ? tr(r.def.tipKey) : '', r.def.fixKey ? tr(r.def.fixKey) : ''].filter(Boolean).join(' — ') || undefined}>{r.def.name}</span>
                      <span className="code" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...(nc ? { color: 'var(--muted)' } : null) }} title={r.def.filter || r.def.special}>{r.def.formula}</span>
                      <span className="code" style={{ color: 'var(--muted)' }}>{bandText(r.def)}</span>
                      <span className="mono" style={{ fontSize: 11, textAlign: 'right', ...(nc ? { color: 'var(--muted)' } : null) }}>{r.weight}</span>
                      {nc ? <span className="chip n" style={{ gridColumn: 'span 2', justifySelf: 'end', fontSize: 11 }}>{tr('quality.not_computable_2', { why: r.why })}</span> : <>
                        <span className="mono" style={{ fontSize: 11, textAlign: 'right', fontWeight: 600 }}>{r.text}</span>
                        <span className={'chip ' + CHIP[r.result]}>{r.result}</span>
                      </>}
                      <button type="button" className={'cb' + (r.on ? ' on' : '')} aria-label={(r.on ? tr('quality.remove') : tr('quality.add')) + r.def.code} onClick={e => { e.stopPropagation(); toggle(r.def.code); }} />
                    </div>
                  );
                })}
              </React.Fragment>
            );
          })}
        </div>
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 14px', borderTop: '1px solid var(--line)', fontSize: 11, color: 'var(--muted)' }}>
          <span className="mono" style={{ fontSize: 11 }}>{tr('quality.showing_of', { length: shown.length, total, v2: shown.length < total && filter === 'all' ? tr('quality.scroll_for_more') : '' })}</span><span>·</span><span>{tr('quality.not_computable_the_data_is_missing_and')}</span><div style={{ flexGrow: 1 }} /><span className="cb on" /><span className="mono" style={{ fontSize: 11 }}>{ctx.isDemo ? tr('quality.demo_scheme_locked') : tr('quality.in_this_project_s_scheme')}</span>
        </div>
      </div>

      <aside className="panel anq-rail">
        <Tabs label={tr('quality.scheme')} value={rail} onChange={setRail} items={[{ value: 'scheme', label: tr('quality.scheme'), testid: 'metric-rail-scheme' }, { value: 'edit', label: tr('quality.edit') + ' ' + d.code, testid: 'metric-rail-edit' }, { value: 'definition', label: tr('draglab.definition'), testid: 'metric-rail-definition' }]} />
        <div hidden={rail !== 'scheme'}>
        <div className="ph"><span className="cap">{tr('quality.metrics_json', { length: scheme.metrics.length })}</span><div style={{ flexGrow: 1 }} />
          <button className="btn sm" type="button" onClick={() => fileRef.current && fileRef.current.click()}>{tr('quality.import')}</button>
          <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={imp} />
          <button className="btn ghost sm" type="button" onClick={exp}>{tr('quality.export_2')}</button>
          <button className="btn ghost sm" type="button" onClick={expMd} data-testid="metrics-scorecard-md">{tr('quality.scorecard_md')}</button>
          {scheme.preset === 'ALICE' ? <button className="btn sm" type="button" onClick={expIssues} data-testid="alice-export-issues">{tr('quality.alice_export')}</button> : null}
        </div>
        <div className="anq-pad anq-stack">
          <span className="cap">{tr('quality.start_from_preset')}</span>
          <div className="anq-row">
            <div className="seg">{Object.entries(PRESETS).map(([k, p]) => <button key={k} type="button" className={'pill' + (scheme.preset === k ? ' on' : '')} title={p.note ? tr('quality.preset_starter_note') : undefined} data-testid={'metric-preset-' + k} onClick={() => preset(k)}>{p.label}</button>)}</div>
            {(() => { const n = ctx.isDemo ? METRICS.edited : editedNote(scheme); return <span className="mono" style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.4 }}>{n[0]}{n[1] ? <><br />{n[1]}</> : null}</span>; })()}
          </div>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.generic_presets_no_contract_claims_are')}</span>
          {PRESETS[scheme.preset] && PRESETS[scheme.preset].note ? <span data-testid="metric-preset-note" style={{ fontSize: 11, color: 'var(--warn-ink)', fontWeight: 600 }}>{PRESETS[scheme.preset].label + ' · ' + tr('quality.preset_starter_note')}</span> : null}
          <span className="cap">{tr('quality.metric_set')}</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }} data-testid="metric-set-picker">
            <Select aria-label={tr('quality.metric_set')} value={cur ? cur.id : ''} onChange={e => pickSet(e.target.value)} style={{ width: 150 }}>
              <option value="">{tr('quality.set_unsaved')}</option>
              {lib.sets.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Input aria-label={tr('quality.set_name')} placeholder={tr('quality.set_name_placeholder')} value={setName} onChange={e => setSetName(e.target.value)} style={{ width: 120 }} />
            <button className="btn sm" type="button" onClick={saveSet} data-testid="metric-set-save">{cur && !setName.trim() ? tr('quality.set_save') : tr('quality.set_save_as')}</button>
            <button className="btn ghost sm" type="button" onClick={dupSet} disabled={!cur} data-testid="metric-set-duplicate">{tr('quality.set_duplicate')}</button>
            <button className="btn ghost sm" type="button" onClick={delSet} disabled={!cur} data-testid="metric-set-delete">{tr('quality.set_delete')}</button>
          </div>
        </div>
        <div className="anq-kpis three">
          <div className="kpi"><span className="lbl">{tr('quality.composite')}</span><span className="v">{model.composite}<small>/100</small></span><span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.weighted', { rev: ctx.meta.rev })}</span></div>
          <div className="kpi" data-testid="weight-total" title={tr('quality.weight_total_info')}><span className="lbl">{tr('quality.weight_total')}</span><span className="v">{model.weightsSum}</span><span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.weight_total_note', { length: scheme.metrics.length })}</span></div>
          <div className="kpi"><span className="lbl">{tr('quality.excluded_2')}</span><span className="v" style={{ color: 'var(--muted)' }}>{model.excludedN}</span><span className="mono" style={{ fontSize: 11, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{model.excluded}</span></div>
        </div>
        {(() => {
          const num = parseFloat(model.composite), band = maturity(isNaN(num) ? null : num);
          const aBand = scheme.preset === 'ALICE' ? aliceBand(isNaN(num) ? null : num) : null;
          const vd = prevRun ? versionDelta(num, prevRun.composite) : null;
          const worst = failingFirst(rows);
          return (
            <div data-testid="score-panel" className="anq-pad">
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'baseline' }}>
                <span className="cap">{tr('quality.score_panel')}</span>
                <b>{model.composite}</b>
                <span data-testid="score-band">{aBand ? <span data-testid="alice-band">{tr('quality.alice_band_' + aBand)}</span> : band ? tr('quality.score_band', { level: band.level, name: band.name }) : tr('quality.score_not_rated')}</span>
                <div style={{ flexGrow: 1 }} />
                <span className="mono" data-testid="score-version" style={{ fontSize: 11, color: vd ? (vd.delta > 0 ? 'var(--ok-ink)' : vd.delta < 0 ? 'var(--bad-ink)' : 'var(--text-2)') : 'var(--muted)' }}>
                  {vd ? tr('quality.score_vs_version', { rev: prevRun.label, prev: vd.prev.toFixed(1), now: vd.now.toFixed(1), delta: (vd.delta > 0 ? '+' : vd.delta < 0 ? '−' : '±') + Math.abs(vd.delta).toFixed(1) }) : tr('quality.score_no_earlier_version')}
                </span>
              </div>
              <div data-testid="score-failing-first" style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>
                {worst.slice(0, 8).map(r => (
                  <button key={r.def.code} type="button" className={'chip ' + (CHIP[r.result] || 'n')} style={{ cursor: 'pointer', border: 0 }} title={r.def.name + ' · ' + tr('quality.score_weight', { weight: r.weight })} onClick={() => { setSel(r.def.code); setDraft(null); }}>{r.def.code} {r.text}</button>
                ))}
                {worst.length > 8 ? <span className="mono" style={{ fontSize: 11, color: 'var(--muted)', alignSelf: 'center' }}>{tr('quality.score_more', { n: worst.length - 8 })}</span> : null}
              </div>
            </div>
          );
        })()}
        {scheme.preset === 'ALICE' ? (
          <div data-testid="alice-fixes" className="anq-pad anq-stack">
            {scheme.metrics.map(m => {
              const def = defOf(m, scheme.custom);
              return <div key={m.code} title={def.tipKey ? tr(def.tipKey) : undefined}><b>{m.code}</b> {def.fixKey ? tr(def.fixKey) : ''}</div>;
            })}
          </div>
        ) : null}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px' }}>
          <button className="btn sm" type="button" onClick={() => (selRow.on ? ctx.toast(tr('quality.is_already_in_the_scheme_pick_a_metric', { code: selRow.def.code })) : toggle(selRow.def.code))}>{tr('quality.add_metric_from_library')}</button>
          <span style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.35 }}>{tr('quality.or_import_a_json_profile_it_appears_in')}</span>
        </div>
        </div>
        <div hidden={rail !== 'edit'}>
        <div data-testid="metric-edit">
          <div className="ph"><b>{d.code} · {d.name}</b>{d.std ? <span className="chip n" data-testid="metric-std" title={tr('quality.std')}>{d.std}</span> : null}<div style={{ flexGrow: 1 }} /><span className={'chip ' + CHIP[ev.result]}>{selChip}</span></div>
          <div className="anq-form">
            <span className="cap">{tr('quality.filter')}</span>
            {d.special ? <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('quality.re_runs_the_engine_not_a_filter', { formula: d.formula })}</span>
              : <textarea aria-label={tr('quality.filter')} rows={2} value={d.filter || ''} onChange={e => setDraft({ ...(draft || {}), filter: e.target.value })} className="ui-input mono anq-area" />}
            {d.special ? null : <><span className="cap">{tr('quality.fb_add')}</span>
              <div data-testid="metric-filter-builder" style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                <Select aria-label={tr('quality.fb_field')} value={bField} onChange={e => setBf({ ...bf, field: e.target.value })} style={{ width: 130 }}>{Object.keys(fields).map(k => <option key={k} value={k} title={fields[k]}>{k} · {fields[k]}</option>)}</Select>
                {NUM_FIELDS.has(bField)
                  ? <><Select aria-label={tr('quality.fb_op')} value={['is', 'not'].includes(bf.op) ? '>' : bf.op} onChange={e => setBf({ ...bf, op: e.target.value })} style={{ width: 64 }}>{['>', '≥', '<', '≤', '=', '≠'].map(o => <option key={o}>{o}</option>)}</Select>
                    <Input aria-label={tr('quality.fb_value')} value={bf.val} onChange={e => setBf({ ...bf, val: e.target.value })} style={{ width: 52 }} /></>
                  : <Select aria-label={tr('quality.fb_op')} value={bf.op === 'not' ? 'not' : 'is'} onChange={e => setBf({ ...bf, op: e.target.value })} style={{ width: 64 }}><option value="is">{tr('quality.fb_is')}</option><option value="not">{tr('quality.fb_not')}</option></Select>}
                <button type="button" className="btn ghost sm" data-testid="metric-filter-add" onClick={addClause}>{tr('quality.fb_and')}</button>
              </div></>}
            <span className="cap">{tr('quality.aggregate')}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div className="seg"><button type="button" className="pill on">{tr('quality.count')}</button><button type="button" className="pill" disabled title={tr('quality.sum_is_not_in_this_build')}>{tr('quality.sum')}</button></div>
              <span style={{ color: 'var(--muted)' }}>÷</span>
              <Input aria-label={tr('quality.denominator')} value={d.denominator || ''} placeholder={tr('quality.none_count')} disabled={!!d.special} onChange={e => setDraft({ ...(draft || {}), denominator: e.target.value || null })} />
            </div>
            <span className="cap">{tr('quality.direction')}</span>
            <button type="button" className="lnk" style={{ textAlign: 'left' }} onClick={() => setDraft({ ...(draft || {}), direction: d.direction === 'lower' ? 'higher' : 'lower' })}>{d.direction === 'higher' ? tr('quality.higher_is_better_2') : tr('quality.lower_is_better_2')}</button>
            <span className="cap">{tr('quality.bands')}</span>
            {d.bands ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                <span className="chip p">{tr('quality.pass')}</span>
                <Input aria-label={tr('quality.pass_band')} style={{ width: 62 }} value={draft && draft._pass != null ? draft._pass : (d.direction === 'higher' ? '≥ ' : '≤ ') + pctIn(d, d.bands.pass)}
                  onChange={e => { const v = pctOut(d, e.target.value); setDraft({ ...(draft || {}), _pass: e.target.value, ...(v != null ? { bands: { ...d.bands, pass: v } } : null) }); }} />
                <span className="chip w">{tr('quality.warn')}</span>
                <Input aria-label={tr('quality.warn_band')} style={{ width: 62 }} value={draft && draft._warn != null ? draft._warn : d.bands.warn == null || d.bands.warn === d.bands.pass ? 'none' : pctIn(d, d.bands.warn)}
                  onChange={e => { const v = /none/i.test(e.target.value) ? d.bands.pass : pctOut(d, e.target.value); setDraft({ ...(draft || {}), _warn: e.target.value, ...(v != null ? { bands: { ...d.bands, warn: v } } : null) }); }} />
                <span className="chip f">{tr('quality.fail', { v0: d.direction === 'higher' ? '<' : '>', v1: pctIn(d, d.bands.warn ?? d.bands.pass) })}</span>
              </div>
            ) : <span style={{ color: 'var(--muted)' }}>{tr('quality.report_only_not_scored')}</span>}
            <span className="cap">{tr('quality.weight')}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="range" min="0" max="20" step="1" aria-label={tr('quality.weight')} value={weight} onChange={e => setDraft({ ...(draft || {}), weight: +e.target.value })} style={{ flexGrow: 1, minWidth: 0, accentColor: 'var(--accent)' }} />
              <span className="inp" style={{ width: 40, justifyContent: 'center' }}>{weight}</span>
            </div>
            <span className="cap">{tr('quality.fixture_preview')}</span>
            <span data-testid="metric-fixture-preview" style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-2)' }}><span className={'chip ' + CHIP[fx.result]}>{chipTxt({ ...fx, def: d })}</span><span className="mono" style={{ fontSize: 11 }}>{fx.result === 'n/c' ? fx.why : tr('quality.fixture_counted', { n: (fx.ids || []).length, text: fx.text })}</span></span>
            <span className="cap">{tr('quality.drill_down')}</span>
            <span style={{ color: 'var(--text-2)' }}>{tr('quality.lists', { v0: drill[0], v1: selRow.def.scope === 'links' ? 'link' + (drill[0] === 1 ? '' : 's') : drill[0] === 1 ? 'activity' : 'activities' })}{' '}<span className="mono" style={{ fontSize: 11 }}>{drill[1]}</span></span>
          </div>
          {drillRows.length ? (
            <div data-testid="metric-drill" style={{ borderTop: '1px solid var(--line)' }}>
              <div className="anq-row anq-pad">
                <span className="cap">{d.code} · {drillRows.length}</span><div style={{ flexGrow: 1 }} />
                <button type="button" className="btn ghost sm" data-testid="metric-drill-gantt" onClick={() => toGantt(drillRows.map(a => a.id), d.code + ' ' + d.name)}>{tr('forensics.show_in_gantt')}</button>
                <button type="button" className="btn ghost sm" data-testid="metric-drill-csv" onClick={drillCsv}>{tr('quality.csv_export')}</button>
              </div>
              <div style={{ maxHeight: 180, overflow: 'auto' }}>
                {drillRows.map((a, j) => (
                  <div key={a.id + j} className="tr click" data-testid="metric-drill-row" onClick={() => toGantt([a.id], a.id + ' ' + a.name)} style={{ gridTemplateColumns: '64px minmax(0, 1fr) minmax(0, 120px) 54px', padding: '0 8px', ...(j === drillRows.length - 1 ? { borderBottom: 0 } : null) }} role="button" tabIndex={0} onKeyDown={keyActivate(() => toGantt([a.id], a.id + ' ' + a.name))}>
                    <span className="m">{a.id}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--bad-ink)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.value}</span>
                    <span className="lnk m" style={{ color: 'var(--ok-ink)' }}>{tr('quality.gantt')}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderTop: '1px solid var(--line)' }}>
            <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>{footer}</span><div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" onClick={() => setDraft(null)}>{tr('quality.cancel')}</button>
            <button className="btn primary sm" type="button" onClick={save}>{tr('quality.save_to_scheme')}</button>
          </div>
        </div>
        </div>
        <div hidden={rail !== 'definition'} className="anq-pad anq-stack">
          <span className="cap">{tr('quality.definition_as_stored_scheme_json')}</span>
          <pre className="anq-code">{storedText(d, weight)}</pre>
        </div>
      </aside>
      </div>
    </div>
  );
}
Metrics.stripRow = ctx => <Stepper on={1} ctx={ctx} />;
Metrics.caption = () => null;
