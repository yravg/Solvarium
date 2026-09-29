import React, { useMemo, useRef, useState } from 'react';
import './quality.css';
import { METRICS } from '../../../analysis/quality/demo.js';
import { scheduleOf } from '../../../analysis/quality/schedule.js';
import { runGuards } from '../../../analysis/quality/integrity.js';
import { LIBRARY, CATEGORIES, PRESETS, presetScheme, defOf, evaluate, runScheme, bandText, storedText, validateDef, exportScheme, importScheme, libraryByCode } from '../../../analysis/quality/metrics.js';
import { download } from '../../../analysis/quality/xlsx.js';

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
  const steps = [['1 Pick scheme', ['assurance', 'metrics']], ['2 Run', ['assurance', 'metrics']], ['3 Ribbon', ['assurance', 'ribbon']], ['4 Drill-down to activities', ['assurance', 'quality']], ['5 Report', ['reports', 'reports']]];
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }} data-testid="quality-stepper">
      {steps.map(([t, to], i) => (
        <React.Fragment key={t}>
          {i ? <span style={{ color: '#B3A88C', fontSize: 11 }}>→</span> : null}
          <button type="button" className="mono" onClick={() => ctx && ctx.go(to[0], to[1])} style={{ display: 'inline-flex', alignItems: 'center', height: 22, padding: '0 8px', borderRadius: 99, fontSize: 10.5, fontWeight: 600, whiteSpace: 'nowrap', cursor: 'pointer',
            ...(i + 1 === on ? { background: '#14332C', border: '1px solid #14332C', color: '#F2EBDD' } : { background: '#FBF7EE', border: '1px solid #E0D6C2', color: '#5C6B60' }) }}>{t}</button>
        </React.Fragment>
      ))}
    </div>
  );
}

export function schemeOf(ctx) {
  const bag = (ctx.an && ctx.an.quality) || {};
  if (bag.scheme) return bag.scheme;
  if (ctx.isDemo) return METRICS.scheme;
  return (ctx.project && ctx.project.assurance && ctx.project.assurance.scheme) || presetScheme('DCMA');
}
export function setScheme(ctx, next) {
  if (!ctx.isDemo && ctx.project) ctx.project.assurance = { ...(ctx.project.assurance || {}), scheme: next };
  ctx.setAn('quality', { scheme: next });
}

// What changed against the preset the scheme started from: "edited · 3 bands, 2 weights, 4 added".
function editedNote(scheme) {
  const base = PRESETS[scheme.preset];
  if (!base) return ['custom scheme', ''];
  const bm = new Map(base.metrics.map(m => [m.code, m]));
  let bands = 0, weights = 0, added = 0;
  for (const m of scheme.metrics) {
    const b = bm.get(m.code);
    if (!b) { added++; continue; }
    if (m.weight !== b.weight) weights++;
    if (m.bands || m.filter || m.denominator) bands++;
  }
  const removed = base.metrics.filter(m => !scheme.metrics.some(x => x.code === m.code)).length;
  if (!bands && !weights && !added && !removed) return ['as preset', ''];
  return ['edited · ' + bands + ' band' + (bands === 1 ? '' : 's') + ',', weights + ' weight' + (weights === 1 ? '' : 's') + ', ' + added + ' added' + (removed ? ', ' + removed + ' removed' : '')];
}

function realModel(ctx, scheme) {
  const g = runGuards(ctx.project);
  if (g.blocked) return { blocked: g.blocked };
  const s = scheduleOf(ctx.project, ctx.cpm);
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
      Progress: 'data date ' + m.dataDate, 'Resources & cost': s.hasCost ? '' : 'cost not loaded in ' + m.rev,
      Baseline: s.hasBaseline ? 'baseline dates from the file' : 'no baseline dates in the file',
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
  const model = useMemo(() => (ctx.isDemo ? demoModel(scheme) : realModel(ctx, scheme)), [ctx.isDemo, ctx.project, ctx.cpm, scheme]);
  const [filter, setFilter] = useState('all');
  const [sel, setSel] = useState(ctx.isDemo ? METRICS.selected : null);
  const [draft, setDraft] = useState(null);
  const fileRef = useRef(null);
  if (model.blocked) {
    return <div className="anq"><div className="panel" style={{ padding: 14, fontSize: 12, color: '#5C6B60' }} data-testid="metrics-blocked"><b style={{ color: '#B4451F' }}>Not scored: circular logic.</b> {model.blocked.ids.join(' → ')} → {model.blocked.ids[0]}. Fix the loop on the Quality screen first.</div></div>;
  }
  const rows = model.rows;
  const selRow = rows.find(r => r.def.code === sel) || rows.find(r => r.on && r.result === 'fail') || rows[0];
  const d = { ...selRow.def, ...(draft || {}) };
  const weight = draft && draft.weight != null ? draft.weight : selRow.weight;
  const nIn = rows.filter(r => r.on).length, nNc = rows.filter(r => r.result === 'n/c').length;
  const shown = rows.filter(r => filter === 'all' || (filter === 'in' ? r.on : r.result === 'n/c'));
  const total = LIBRARY.length + scheme.custom.filter(c => !libraryByCode.has(c.code)).length;
  const demoToast = () => ctx.toast('Demo project · schemes save on your own projects');

  const toggle = code => {
    if (ctx.isDemo) return demoToast();
    const on = scheme.metrics.some(m => m.code === code);
    const def = rows.find(r => r.def.code === code).def;
    setScheme(ctx, { ...scheme, metrics: on ? scheme.metrics.filter(m => m.code !== code) : [...scheme.metrics, { code, weight: def.weight || 5 }] });
  };
  const pick = code => { setSel(code); setDraft(null); };
  const save = () => {
    if (ctx.isDemo) return demoToast();
    const err = validateDef({ ...d, weight });
    if (err) return ctx.toast(d.code + ': ' + err);
    const entry = { code: d.code, weight };
    const base = libraryByCode.get(d.code);
    if (base) for (const k of ['filter', 'denominator', 'bands', 'direction']) if (JSON.stringify(d[k]) !== JSON.stringify(base[k])) entry[k] = d[k];
    const custom = base ? scheme.custom : scheme.custom.map(c => (c.code === d.code ? { ...c, ...d, weight: undefined } : c));
    const has = scheme.metrics.some(m => m.code === d.code);
    setScheme(ctx, { ...scheme, custom, metrics: has ? scheme.metrics.map(m => (m.code === d.code ? entry : m)) : [...scheme.metrics, entry] });
    setDraft(null);
    ctx.toast(d.code + ' saved to the scheme');
  };
  const newMetric = () => {
    if (ctx.isDemo) return demoToast();
    let n = 1; while (scheme.custom.some(c => c.code === 'CU' + n) || libraryByCode.has('CU' + n)) n++;
    const c = { code: 'CU' + n, name: 'Custom metric ' + n, cat: selRow.def.cat, scope: 'acts', filter: 'incomplete AND normal', denominator: 'incomplete AND normal', aggregate: 'ratio', bands: { pass: 0.05, warn: 0.05 }, direction: 'lower', formula: 'custom · edit the filter' };
    setScheme(ctx, { ...scheme, custom: [...scheme.custom, c], metrics: [...scheme.metrics, { code: c.code, weight: 0 }] });
    pick(c.code);
  };
  const preset = k => { if (ctx.isDemo) return demoToast(); setScheme(ctx, presetScheme(k)); setDraft(null); ctx.toast(PRESETS[k].label + ' preset loaded'); };
  const exp = () => download('scheme-' + (scheme.preset || 'custom').toLowerCase() + '.json', exportScheme(scheme), 'application/json');
  const imp = e => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (ctx.isDemo) return demoToast();
    f.text().then(t => { const next = importScheme(t); setScheme(ctx, next); ctx.toast('Scheme imported · ' + next.metrics.length + ' metrics'); }).catch(err => ctx.toast('Import refused: ' + err.message));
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
  const chipTxt = r => (r.result === 'n/c' ? 'n/c' : r.result) + (r.value != null && r.result !== 'n/c' && r.def.denominator ? ' · ' + (r.def.unit === 'ratio' ? r.value.toFixed(2) : (100 * r.value).toFixed(1) + '%') : '');
  const selChip = ctx.isDemo && selRow.def.code === 'FL1' ? 'fail · 6.7%' : chipTxt(ev.def ? ev : { ...ev, def: d });

  return (
    <div className="anq" data-testid="metrics-screen" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 404px', gap: 10 }}>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
        <div className="ph"><span className="lbl">Metric library</span><span style={{ fontSize: 11.5, color: '#8A8264' }}>{total} metrics · {CATEGORIES.length} categories · values for {ctx.meta.rev} · data date {ctx.meta.dataDate}</span><div style={{ flexGrow: 1 }} />
          <div className="seg">{[['all', 'All'], ['in', 'In scheme · ' + nIn], ['nc', 'Not computable · ' + nNc]].map(([k, l]) => <button key={k} type="button" className={'pill' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{l}</button>)}</div>
          <button className="btn sm" type="button" onClick={newMetric}>＋ New metric</button>
        </div>
        <div className="tr" style={{ gridTemplateColumns: COLS, height: 24, background: '#FBF7EE' }}><span className="th">Code</span><span className="th">Metric</span><span className="th">Formula · filter ÷ denominator</span><span className="th">Bands pass · warn · fail</span><span className="th" style={{ textAlign: 'right' }}>Wt</span><span className="th" style={{ textAlign: 'right' }}>Current value</span><span className="th">Band</span><span className="th"></span></div>
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'auto' }}>
          {CATEGORIES.map(cat => {
            const inCat = shown.filter(r => r.def.cat === cat);
            if (!inCat.length) return null;
            const all = LIBRARY.filter(m => m.cat === cat).length;
            const note = model.catNotes[cat] ?? CAT_NOTE[cat] ?? (inCat.length < all ? inCat.length + ' of ' + all + ' shown' : '');
            return (
              <React.Fragment key={cat}>
                <div className="cat">{cat}<div style={{ flexGrow: 1 }} /><span style={{ fontWeight: 400, letterSpacing: '.04em', textTransform: 'none', color: '#8A8264' }}>{note}</span></div>
                {inCat.map(r => {
                  const nc = r.result === 'n/c', isSel = r.def.code === selRow.def.code;
                  return (
                    <div key={r.def.code} className="tr click" data-testid={'metric-' + r.def.code} onClick={() => pick(r.def.code)}
                      style={{ gridTemplateColumns: COLS, height: 21, ...(isSel ? { background: '#F6EDDA', boxShadow: 'inset 3px 0 0 #D9482B' } : nc ? { background: '#F7F2E6' } : null) }}>
                      <span className="code">{r.def.code}</span>
                      <span style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...(nc ? { color: '#5C6B60' } : null) }}>{r.def.name}</span>
                      <span className="code" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', ...(nc ? { color: '#8A8264' } : null) }} title={r.def.filter || r.def.special}>{r.def.formula}</span>
                      <span className="code" style={{ color: '#8A8264' }}>{bandText(r.def)}</span>
                      <span className="mono" style={{ fontSize: 11, textAlign: 'right', ...(nc ? { color: '#8A8264' } : null) }}>{r.weight}</span>
                      {nc ? <span className="chip n" style={{ gridColumn: 'span 2', justifySelf: 'end', fontSize: 9.5 }}>not computable · {r.why}</span> : <>
                        <span className="mono" style={{ fontSize: 11, textAlign: 'right', fontWeight: 600 }}>{r.text}</span>
                        <span className={'chip ' + CHIP[r.result]}>{r.result}</span>
                      </>}
                      <button type="button" className={'cb' + (r.on ? ' on' : '')} aria-label={(r.on ? 'Remove ' : 'Add ') + r.def.code} onClick={e => { e.stopPropagation(); toggle(r.def.code); }} />
                    </div>
                  );
                })}
              </React.Fragment>
            );
          })}
        </div>
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 14px', borderTop: '1px solid #EAE0CC', fontSize: 11, color: '#8A8264' }}>
          <span className="mono" style={{ fontSize: 10 }}>showing {shown.length} of {total}{shown.length < total && filter === 'all' ? ' · scroll for more' : ''}</span><span>·</span><span>not computable = the data is missing and named; it is never scored as a pass</span><div style={{ flexGrow: 1 }} /><span className="cb on" /><span className="mono" style={{ fontSize: 10 }}>in this project's scheme</span>
        </div>
      </div>

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'auto' }}>
        <div className="ph"><span className="lbl">Scheme</span><span style={{ fontSize: 11.5, color: '#8A8264' }}>{scheme.metrics.length} metrics · JSON</span><div style={{ flexGrow: 1 }} />
          <button className="btn sm" type="button" onClick={() => fileRef.current && fileRef.current.click()}>⤒ Import</button>
          <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: 'none' }} onChange={imp} />
          <button className="btn ghost sm" type="button" onClick={exp}>⤓ Export</button>
        </div>
        <div style={{ padding: '10px 14px 0', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="lbl">Start from preset</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="seg">{Object.entries(PRESETS).map(([k, p]) => <button key={k} type="button" className={'pill' + (scheme.preset === k ? ' on' : '')} onClick={() => preset(k)}>{p.label}</button>)}</div>
            {(() => { const n = ctx.isDemo ? METRICS.edited : editedNote(scheme); return <span className="mono" style={{ fontSize: 9.5, color: '#8A8264', lineHeight: 1.4 }}>{n[0]}{n[1] ? <><br />{n[1]}</> : null}</span>; })()}
          </div>
          <span style={{ fontSize: 11, color: '#8A8264' }}>Generic presets. No contract claims are attached; which set a contract references is recorded per project.</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, padding: '10px 14px 0' }}>
          <div className="kpi" style={{ minWidth: 0, height: 58, padding: '0 10px', border: '1px solid #E0D6C2', borderRadius: 12, background: '#FBF7EE' }}><span className="lbl">Composite</span><span className="v" style={{ fontSize: 20 }}>{model.composite}<small style={{ fontSize: 11, fontWeight: 500, color: '#8A8264', marginLeft: 4 }}>/100</small></span><span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>weighted · {ctx.meta.rev}</span></div>
          <div className="kpi" style={{ minWidth: 0, height: 58, padding: '0 10px', border: '1px solid #E0D6C2', borderRadius: 12, background: '#FBF7EE' }}><span className="lbl">Weights</span><span className="v" style={{ fontSize: 20 }}>{model.weightsSum}</span><span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>{scheme.metrics.length} metrics</span></div>
          <div className="kpi" style={{ minWidth: 0, height: 58, padding: '0 10px', border: '1px solid #E0D6C2', borderRadius: 12, background: '#FBF7EE' }}><span className="lbl">Excluded</span><span className="v" style={{ fontSize: 20, color: '#8A8264' }}>{model.excludedN}</span><span className="mono" style={{ fontSize: 9.5, color: '#8A8264', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{model.excluded}</span></div>
        </div>
        <div style={{ margin: '10px 14px 0', border: '1px solid #E0D6C2', borderRadius: 9, background: '#FFFDF6', display: 'flex', flexDirection: 'column' }} data-testid="metric-edit">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderBottom: '1px solid #EFE6D4' }}><span className="lbl" style={{ color: '#D9482B' }}>Edit</span><b style={{ fontSize: 12.5 }}>{d.code} · {d.name}</b><div style={{ flexGrow: 1 }} /><span className={'chip ' + CHIP[ev.result]}>{selChip}</span></div>
          <div style={{ display: 'grid', gridTemplateColumns: '74px minmax(0, 1fr)', gap: '7px 10px', padding: '9px 12px', alignItems: 'center', fontSize: 11.5 }}>
            <span className="lbl">Filter</span>
            {d.special ? <span className="mono" style={{ fontSize: 10.5, color: '#5C6B60' }}>{d.formula} · re-runs the engine, not a filter</span>
              : <textarea className="mono" aria-label="Filter" rows={2} value={d.filter || ''} onChange={e => setDraft({ ...(draft || {}), filter: e.target.value })} style={{ width: '100%', boxSizing: 'border-box', minWidth: 0, fontSize: 10.5, lineHeight: 1.5, padding: '5px 8px', border: '1px solid #D8CDB8', borderRadius: 6, background: '#FBF7EE', resize: 'vertical', color: '#16261F' }} />}
            <span className="lbl">Aggregate</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div className="seg"><button type="button" className="pill on">count</button><button type="button" className="pill" disabled title="sum is not in this build">sum</button></div>
              <span style={{ color: '#8A8264' }}>÷</span>
              <input className="inp" aria-label="Denominator" value={d.denominator || ''} placeholder="none (count)" disabled={!!d.special} onChange={e => setDraft({ ...(draft || {}), denominator: e.target.value || null })} style={{ fontWeight: 500, fontSize: 11.5, flexGrow: 1, minWidth: 0 }} />
            </div>
            <span className="lbl">Direction</span>
            <button type="button" className="lnk" style={{ textAlign: 'left' }} onClick={() => setDraft({ ...(draft || {}), direction: d.direction === 'lower' ? 'higher' : 'lower' })}>{d.direction === 'higher' ? 'higher is better' : 'lower is better'}</button>
            <span className="lbl">Bands</span>
            {d.bands ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                <span className="chip p">pass</span>
                <input className="inp" aria-label="Pass band" style={{ width: 62 }} value={draft && draft._pass != null ? draft._pass : (d.direction === 'higher' ? '≥ ' : '≤ ') + pctIn(d, d.bands.pass)}
                  onChange={e => { const v = pctOut(d, e.target.value); setDraft({ ...(draft || {}), _pass: e.target.value, ...(v != null ? { bands: { ...d.bands, pass: v } } : null) }); }} />
                <span className="chip w">warn</span>
                <input className="inp" aria-label="Warn band" style={{ width: 62 }} value={draft && draft._warn != null ? draft._warn : d.bands.warn == null || d.bands.warn === d.bands.pass ? 'none' : pctIn(d, d.bands.warn)}
                  onChange={e => { const v = /none/i.test(e.target.value) ? d.bands.pass : pctOut(d, e.target.value); setDraft({ ...(draft || {}), _warn: e.target.value, ...(v != null ? { bands: { ...d.bands, warn: v } } : null) }); }} />
                <span className="chip f">fail {d.direction === 'higher' ? '<' : '>'} {pctIn(d, d.bands.warn ?? d.bands.pass)}</span>
              </div>
            ) : <span style={{ color: '#8A8264' }}>report only · not scored</span>}
            <span className="lbl">Weight</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="range" min="0" max="20" step="1" aria-label="Weight" value={weight} onChange={e => setDraft({ ...(draft || {}), weight: +e.target.value })} style={{ flexGrow: 1, minWidth: 0, accentColor: '#14332C' }} />
              <span className="inp" style={{ width: 40, justifyContent: 'center' }}>{weight}</span>
            </div>
            <span className="lbl">Drill-down</span>
            <span style={{ color: '#3E4B41' }}>lists {drill[0]} {selRow.def.scope === 'links' ? 'link' + (drill[0] === 1 ? '' : 's') : drill[0] === 1 ? 'activity' : 'activities'} · <span className="mono" style={{ fontSize: 10.5 }}>{drill[1]}</span></span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderTop: '1px solid #EFE6D4' }}>
            <span className="mono" style={{ fontSize: 10, color: '#8A8264' }}>{footer}</span><div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" onClick={() => setDraft(null)}>Cancel</button>
            <button className="btn primary sm" type="button" onClick={save}>Save to scheme</button>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px 0' }}>
          <button className="btn sm" type="button" onClick={() => (selRow.on ? ctx.toast(selRow.def.code + ' is already in the scheme · pick a metric without a tick') : toggle(selRow.def.code))}>＋ Add metric from library</button>
          <span style={{ fontSize: 11, color: '#8A8264', lineHeight: 1.35 }}>or import a JSON profile · it appears in the scorecard with no code change</span>
        </div>
        <div style={{ padding: '10px 14px 12px', display: 'flex', flexDirection: 'column', gap: 5, minHeight: 0 }}>
          <span className="lbl">Definition as stored · scheme.json</span>
          <div className="mono" style={{ fontSize: 10.5, lineHeight: 1.55, color: '#3E4B41', padding: '8px 10px', borderRadius: 8, background: '#F3ECDD', border: '1px solid #E0D6C2', whiteSpace: 'pre', overflow: 'auto' }}>{storedText(d, weight)}</div>
        </div>
      </div>
    </div>
  );
}
Metrics.caption = ctx => <Stepper on={1} ctx={ctx} />;
