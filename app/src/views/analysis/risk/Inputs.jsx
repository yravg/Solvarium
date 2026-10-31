import React, { useState } from 'react';
import { RiskStyle, riskState, modelStore, matrixProblem, branchProblem, currentResult, templateInputs, download, fmtFinish, pctS, saveInputs } from './common.jsx';
import { riskTags, riskCaption } from './Results.jsx';
import { checkOmlp, DISTS, pct } from '../../../analysis/risk/sample.js';
import { TEMPLATES, applyTemplate, coverage } from '../../../analysis/risk/uncertainty.js';
import { tr } from '../../../i18n/index.js';
import { spearman, checkMatrix } from '../../../analysis/risk/correlate.js';
import { uncertaintyToWorkbook, readUncertaintyWorkbook } from '../../../io/xlsxGantt.js';
import { XLSX_MIME } from '../../../analysis/quality/xlsx.js';
import AcumenRun from './AcumenRun.jsx';

// Excel import review (F25): parsed rows that will be applied and the rows skipped with their reason.
// Nothing reaches the ranges until Apply; Apply saves to the open version like Save does.
const SKIP_KEY = { unknown: 'risk.skip_unknown', complete: 'risk.skip_complete', numbers: 'risk.skip_numbers', duplicate: 'risk.skip_duplicate' };
export function ImportReview({ review, onApply, onCancel }) {
  const G = { display: 'grid', gridTemplateColumns: '44px 70px minmax(0, 1fr) 50px 50px 50px 70px', alignItems: 'center', gap: 6, padding: '0 14px', fontSize: 11, minHeight: 22 };
  return <div className="panel" style={{ marginTop: 8, overflow: 'hidden' }} data-testid="risk-import-review">
    <div className="hd"><span className="lbl">{tr('risk.import_review')}</span><span className="cap">{tr('risk.import_review_cap', { file: review.name, n: review.rows.length, k: review.skipped.length })}</span><div style={{ flexGrow: 1 }} />
      <button type="button" className="btn cream sm" onClick={onCancel}>{tr('risk.import_cancel')}</button>
      <button type="button" className="btn ink sm" data-testid="risk-import-apply" disabled={!review.rows.length} onClick={onApply}>{tr('risk.import_apply', { n: review.rows.length })}</button></div>
    <div style={{ maxHeight: 220, overflow: 'auto' }}>
      <div className="th" style={G}><span className="lbl">{tr('risk.row')}</span><span className="lbl">ID</span><span className="lbl">{tr('risk.activity')}</span><span className="lbl">O</span><span className="lbl">ML</span><span className="lbl">P</span><span className="lbl">{tr('risk.dist')}</span></div>
      {review.rows.map(r => <div key={'r' + r.row} style={{ ...G, borderBottom: '1px solid var(--line)' }}><span className="mono">{r.row}</span><span className="mono">{r.id}</span><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span><span className="mono">{r.o}</span><span className="mono">{r.ml}</span><span className="mono">{r.p}</span><span className="mono">{DISTS[r.dist] || r.dist}</span></div>)}
      {review.skipped.map(r => <div key={'s' + r.row} data-testid="risk-import-skip" style={{ ...G, gridTemplateColumns: '44px 70px minmax(0, 1fr)', borderBottom: '1px solid #F0F0F0', background: '#FBF1E6' }}><span className="mono">{r.row}</span><span className="mono">{r.id}</span><span style={{ color: '#B4451F' }}>{r.reason === 'range' ? r.detail : tr(SKIP_KEY[r.reason] || 'risk.skip_numbers')}</span></div>)}
    </div>
  </div>;
}

// Risk · uncertainty inputs (F25) with correlation groups and conditional branches (F31).
// Edits stay in a draft until Save; any O/ML/P error names the activity and blocks saving.
const live = P => (P ? P.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && !(a.dur === 0 && !a.remain)) : []);
const mlOf = a => (a.status === 'Active' ? (a.remain ?? a.dur) : a.dur);

export function parseCsv(text) {
  const rows = String(text).replace(/\r/g, '').split('\n').filter(l => l.trim() && !l.startsWith('#'));
  const head = rows.shift().split(',').map(h => h.trim().toLowerCase());
  const col = k => head.indexOf(k);
  return rows.map(l => {
    const c = l.split(',');
    return { id: (c[col('activity_id')] || '').trim(), o: +c[col('o')], ml: +c[col('ml')], p: +c[col('p')], basis: (c[col('basis')] || '').trim(), dist: (c[col('dist')] || 'tri').trim() || 'tri' };
  }).filter(r => r.id);
}

function Grid({ ctx, draft, setDraft, errors }) {
  const acts = live(ctx.project);
  const set = (id, k, v) => setDraft(d => ({ ...d, [id]: { ...(d[id] || { dist: 'tri', basis: 'analyst' }), [k]: k === 'dist' || k === 'basis' ? v : v === '' ? undefined : +v } }));
  const clear = id => setDraft(d => { const n = { ...d }; delete n[id]; return n; });
  const G = { display: 'grid', gridTemplateColumns: '70px minmax(0, 1fr) 50px 60px 60px 60px 90px 110px 26px', alignItems: 'center', gap: 6, padding: '0 14px' };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-input-grid">
      <div className="hd"><span className="lbl">{tr('risk.duration_uncertainty')}</span><span className="cap">{tr('risk.remaining_working_days_o_ml_p')}</span><div style={{ flexGrow: 1 }} />{Object.keys(errors).length ? <span className="tag bad sm" data-testid="risk-input-errors">{tr('risk.error_save_blocked', { length: Object.keys(errors).length, v1: Object.keys(errors).length > 1 ? 's' : '' })}</span> : null}</div>
      <div className="th" style={G}><span className="lbl">ID</span><span className="lbl">{tr('risk.activity')}</span><span className="lbl">{tr('risk.dur')}</span><span className="lbl">O</span><span className="lbl">ML</span><span className="lbl">P</span><span className="lbl">{tr('risk.dist')}</span><span className="lbl">{tr('risk.basis')}</span><span /></div>
      <div style={{ overflow: 'auto', flexGrow: 1 }}>
        {acts.length ? acts.map(a => {
          const r = draft[a.id], e = errors[a.id];
          return <div key={a.id} style={{ borderBottom: '1px solid #F0F0F0', background: ctx.an.risk && ctx.an.risk.focus === a.id ? '#F3EAD8' : undefined }}>
            <div style={{ ...G, height: 26, fontSize: 11 }}>
              <span className="mono">{a.id}</span><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}</span><span className="mono" style={{ color: 'var(--muted)' }}>{mlOf(a)}</span>
              {['o', 'ml', 'p'].map(k => <input key={k} aria-label={`${a.id} ${k.toUpperCase()}`} className={'cell mono' + (e && ((k === 'o' && /O \(/.test(e)) || (k === 'ml' && /ML \(/.test(e)) || /numbers/.test(e)) ? ' err' : '')} value={r && r[k] != null && isFinite(r[k]) ? r[k] : ''} placeholder={r ? '' : '—'} onChange={ev => set(a.id, k, ev.target.value)} />)}
              <select className="cell" aria-label={`${a.id} distribution`} value={(r && r.dist) || 'tri'} disabled={!r} onChange={ev => set(a.id, 'dist', ev.target.value)} style={{ height: 20, fontSize: 11 }}>{Object.entries(DISTS).map(([d, l]) => <option key={d} value={d}>{l}</option>)}</select>
              <input className="cell" aria-label={`${a.id} basis`} value={(r && r.basis) || ''} disabled={!r} onChange={ev => set(a.id, 'basis', ev.target.value)} />
              {r ? <button type="button" className="btn cream ghost sm" style={{ height: 20, padding: '0 4px' }} title={tr('risk.leave_deterministic')} onClick={() => clear(a.id)}>×</button> : <span className="tag sm" style={{ height: 16, padding: '0 4px' }} title={tr('risk.unmodelled_deterministic')}>{tr('risk.det')}</span>}
            </div>
            {e ? <div className="mono" style={{ padding: '0 14px 4px 90px', fontSize: 10, color: 'var(--bad-ink)' }}>{e}</div> : null}
          </div>;
        }) : <div className="cap" style={{ padding: 14 }}>{ctx.isDemo ? tr('risk.demo_view_the_riverside_inputs_are') : tr('risk.open_a_schedule_to_enter_o_ml_p')}</div>}
      </div>
    </div>
  );
}

function Templates({ ctx, draft, setDraft }) {
  const acts = live(ctx.project);
  const wbs = [...new Set(acts.map(a => a.wbs || tr('risk.all_activities')))];
  const [t, setT] = useState({ wbs: 'all', tpl: 'custom', lo: 90, hi: 140 });
  const [proposal, setProposal] = useState(null);
  const [over, setOver] = useState(false);
  // single-step Undo: offered only while the draft is still exactly what the last Accept produced
  const [undo, setUndo] = useState(null);
  const accept = () => { const { next, applied } = applyTemplate(draft, proposal, over); setUndo({ prev: draft, after: next, n: applied.length }); setDraft(next); setProposal(null); };
  const pick = id => { const x = TEMPLATES.find(y => y.id === id); setT({ ...t, tpl: id, lo: Math.round(x.lo * 100), hi: Math.round(x.hi * 100) }); setProposal(null); };
  const propose = () => {
    const p = templateInputs(ctx.project, t.lo / 100, t.hi / 100, 1, a => t.wbs === 'all' || (a.wbs || 'All activities') === t.wbs);
    for (const k of Object.keys(p)) p[k].basis = `template ${t.lo}/100/${t.hi}`;
    setProposal(p);
  };
  const rows = proposal ? Object.entries(proposal) : [];
  return (
    <div className="panel" style={{ overflow: 'hidden' }} data-testid="risk-templates">
      <div className="hd"><span className="lbl">{tr('risk.templates_by_activity_type')}</span><span className="cap">{tr('risk.applied_as_proposals')}</span></div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', padding: '8px 14px 0 14px' }} data-testid="risk-template-list">
        {TEMPLATES.map(x => <button key={x.id} type="button" className={'btn sm ' + (t.tpl === x.id ? 'ink' : 'cream ghost')} aria-pressed={t.tpl === x.id} onClick={() => pick(x.id)}>{tr('risk.tpl_' + x.id)}{x.id === 'custom' ? '' : ` ${Math.round(x.lo * 100)}/100/${Math.round(x.hi * 100)}`}</button>)}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 14px', flexWrap: 'wrap', fontSize: 11 }}>
        <select aria-label={tr('risk.template_wbs')} value={t.wbs} onChange={e => { setT({ ...t, wbs: e.target.value }); setProposal(null); }} style={{ height: 24, fontSize: 11 }}><option value="all">{tr('risk.all_live_activities')}</option>{wbs.map(w => <option key={w} value={w}>{w}</option>)}</select>
        <span className="mono">O <input className="cell mono" style={{ width: 44 }} aria-label={tr('risk.template_o')} value={t.lo} onChange={e => setT({ ...t, tpl: 'custom', lo: +e.target.value || 0 })} />%</span>
        <span className="mono">P <input className="cell mono" style={{ width: 44 }} aria-label={tr('risk.template_p')} value={t.hi} onChange={e => setT({ ...t, tpl: 'custom', hi: +e.target.value || 0 })} />%</span>
        <button type="button" className="btn cream sm" onClick={propose} disabled={!ctx.project}>{tr('risk.propose')}</button>
      </div>
      {proposal ? <div style={{ padding: '0 14px 10px 14px', fontSize: 11 }}>
        <div style={{ marginBottom: 6 }}><b>{Object.keys(proposal).length}</b>{' '}{tr('risk.activities_proposed', { v0: !over && Object.keys(proposal).filter(id => draft[id]).length ? tr('risk.already_have_values_and_are_kept', { length: Object.keys(proposal).filter(id => draft[id]).length }) : '' })}</div>
        <div data-testid="risk-template-preview" style={{ marginBottom: 6, maxHeight: 150, overflow: 'auto', border: '1px solid #F0F0F0', borderRadius: 4 }}><div className="th" style={{ gridTemplateColumns: '60px minmax(0, 1fr) 44px 44px 44px 70px', padding: '0 6px' }}><span className="lbl">ID</span><span className="lbl">{tr('risk.activity')}</span><span className="lbl">O</span><span className="lbl">ML</span><span className="lbl">P</span><span /></div>{rows.slice(0, 40).map(([id, r]) => <div key={id} className="tr mono" style={{ display: 'grid', gridTemplateColumns: '60px minmax(0, 1fr) 44px 44px 44px 70px', padding: '0 6px', alignItems: 'center', color: draft[id] && !over ? '#6B6B6B' : undefined }}><span>{id}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'inherit' }}>{(acts.find(a => a.id === id) || {}).name}</span><span>{r.o}</span><span>{r.ml}</span><span>{r.p}</span>{draft[id] ? <span className={'tag sm' + (over ? ' warn' : '')}>{tr(over ? 'risk.tpl_replaced' : 'risk.tpl_kept')}</span> : <span />}</div>)}{rows.length > 40 ? <div className="cap" style={{ padding: '2px 6px' }}>{tr('risk.corr_matrix_more', { n: rows.length - 40 })}</div> : null}{!rows.length ? <div className="cap" style={{ padding: '4px 6px' }}>{tr('risk.tpl_none_match')}</div> : null}</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="btn ink sm" data-testid="risk-template-accept" onClick={accept}>{tr('risk.accept_proposal')}</button>
          <button type="button" className="btn cream ghost sm" onClick={() => setProposal(null)}>{tr('risk.reject')}</button>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 'auto' }}><input type="checkbox" data-testid="risk-template-overwrite" checked={over} onChange={e => setOver(e.target.checked)} />{tr('risk.tpl_overwrite')}</label>
        </div></div> : null}
      {undo && undo.after === draft ? <div data-testid="risk-template-undo" style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '0 14px 10px 14px', fontSize: 11 }}><span>{tr('risk.tpl_applied', { n: undo.n })}</span><button type="button" className="btn cream sm" onClick={() => { setDraft(undo.prev); setUndo(null); }}>{tr('risk.tpl_undo')}</button></div> : null}
    </div>
  );
}

// Fragnet of one branch: the branch activity, then its steps in chain order, tied back into `rejoin`
// (or into every successor of the activity it follows). Simulation only: never on the Gantt.
function Fragnet({ b, ids, onChange }) {
  const steps = b.steps || [];
  const setStep = (k, patch) => onChange({ steps: steps.map((s, j) => (j === k ? { ...s, ...patch } : s)) });
  const G = { display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr) 40px 40px 40px 26px', gap: 6, alignItems: 'center' };
  return (
    <div style={{ gridColumn: '1 / -1', margin: '2px 0 4px 34px', borderLeft: '2px solid var(--line)', paddingLeft: 8 }} data-testid="risk-fragnet">
      <div className="cap" style={{ fontSize: 10 }}>{tr('risk.fragnet_chain', { v0: [b.after || '?', b.name, ...steps.map(s => s.name || '…'), b.rejoin || tr('risk.successors_of', { id: b.after || '?' })].join(' → ') })}</div>
      {steps.map((s, k) => <div key={k} style={G}>
        <span className="mono" style={{ color: 'var(--muted)' }}>+{k + 1}</span>
        <input className="cell" aria-label={`${b.id} step ${k + 1} name`} value={s.name || ''} onChange={e => setStep(k, { name: e.target.value })} />
        {['o', 'ml', 'p'].map(x => <input key={x} className={'cell mono' + (checkOmlp(b.id, s) ? ' err' : '')} aria-label={`${b.id} step ${k + 1} ${x}`} value={s[x] ?? ''} onChange={e => setStep(k, { [x]: +e.target.value })} />)}
        <button type="button" className="btn cream ghost sm" style={{ height: 20, padding: '0 4px' }} onClick={() => onChange({ steps: steps.filter((_, j) => j !== k) })}>×</button>
      </div>)}
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 2 }}>
        <button type="button" className="btn cream ghost sm" onClick={() => onChange({ steps: [...steps, { name: tr('risk.step_n', { n: steps.length + 1 }), o: 1, ml: 2, p: 4 }] })}>{tr('risk.add_step')}</button>
        <span className="cap">{tr('risk.ties_back_into')}</span>
        <input className={'cell mono' + (b.rejoin && !ids.has(b.rejoin) ? ' err' : '')} style={{ width: 70 }} aria-label={`${b.id} rejoin`} placeholder="—" value={b.rejoin || ''} onChange={e => onChange({ rejoin: e.target.value.trim() || undefined })} />
      </div>
    </div>
  );
}

// Store rows: removed ones are deleted, valid ones upserted; a half-typed row stays in the session until valid.
function sync(prev, next, save, del) {
  const keep = new Set(next.map(x => x.id));
  for (const x of prev) if (!keep.has(x.id)) del(x.id);
  for (const x of next) save({ ...x, name: x.name || x.id });
}

// T-46-10: critical-path coverage strip. One block per critical activity in ES order, green when it carries
// O/ML/P, amber when it stays deterministic; reads the draft so it follows edits before Save.
function CritCoverage({ ctx, draft }) {
  const cv = coverage(ctx.project, draft, ctx.cpm && ctx.cpm.critical, ctx.cpm && ctx.cpm.ES);
  if (!cv.crit.length) return null;
  const cr = cv.crit.filter(x => x.ranged).length;
  return (
    <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 14px', marginTop: 8 }} data-testid="risk-crit-coverage">
      <span className="lbl">{tr('risk.crit_coverage')}</span>
      <span className={'tag sm ' + (cr === cv.crit.length ? 'ok' : 'warn')}><span className="dot" />{tr('risk.crit_coverage_count', { r: cr, n: cv.crit.length })}</span>
      <div style={{ display: 'flex', gap: 1, flexGrow: 1, minWidth: 0 }} role="img" aria-label={tr('risk.crit_coverage_count', { r: cr, n: cv.crit.length })}>
        {cv.crit.map(x => <span key={x.id} title={x.id + ' · ' + (x.ranged ? tr('risk.crit_ranged') : tr('risk.det'))} style={{ flex: 1, height: 10, minWidth: 2, borderRadius: 1, background: x.ranged ? '#2F6B55' : 'var(--warn)' }} />)}
      </div>
    </div>
  );
}

// F31 matrix the groups imply (Spearman ρs per pair), a consistency banner, and when the strengths contradict
// each other the nearest valid values as a preview. The run stays blocked until the analyst changes them.
function CorrMatrix({ groups }) {
  const m = checkMatrix((groups || []).filter(g => new Set(g.acts).size >= 2));
  if (!m.ids.length) return null;
  const ids = m.ids.slice(0, 12), sug = m.suggestion && m.suggestion.rho;
  const clash = new Set(m.conflicts.flatMap(c => [c.a + '|' + c.b, c.b + '|' + c.a]));
  const cell = v => (v > 0 ? `rgba(47,107,85,${0.12 + 0.5 * v})` : v < 0 ? `rgba(217,72,43,${0.12 - 0.5 * v})` : undefined);
  return (
    <div style={{ padding: '4px 14px 6px 14px', fontSize: 10.5 }} data-testid="risk-corr-matrix">
      <div data-testid={m.ok ? 'risk-corr-consistent' : 'risk-corr-inconsistent'} className="mono" style={{ padding: '4px 8px', borderRadius: 4, marginBottom: 4, background: m.ok ? '#E6F1EA' : 'var(--bad-soft)', color: m.ok ? '#2F6B55' : 'var(--bad-ink)' }}>
        {m.ok ? tr('risk.corr_matrix_ok', { n: m.ids.length }) : matrixProblem(groups)}
      </div>
      <div style={{ overflow: 'auto' }}>
        <table className="mono" style={{ borderCollapse: 'collapse', fontSize: 10 }}>
          <thead><tr><th />{ids.map(id => <th key={id} style={{ padding: '1px 4px', color: 'var(--muted)', fontWeight: 600 }}>{id}</th>)}</tr></thead>
          <tbody>{ids.map((a, i) => <tr key={a}><th style={{ padding: '1px 4px', color: 'var(--muted)', fontWeight: 600, textAlign: 'left' }}>{a}</th>
            {ids.map((b, j) => {
              const v = m.rho[i][j], to = sug && i !== j && Math.abs(sug[i][j] - v) >= 0.005 ? sug[i][j] : null;
              return <td key={b} title={clash.has(a + '|' + b) ? tr('risk.corr_matrix_clash') : ''} style={{ padding: '1px 4px', textAlign: 'right', border: '1px solid #F0F0F0', background: clash.has(a + '|' + b) ? '#F7C9BC' : i === j ? '#F0F0F0' : cell(v), color: i === j ? '#6B6B6B' : undefined }}>
                {i === j ? '1' : v ? v.toFixed(2) : '·'}{to != null ? <span style={{ color: '#2F6B55' }}> → {to.toFixed(2)}</span> : null}</td>;
            })}</tr>)}</tbody>
        </table>
      </div>
      {m.ids.length > ids.length ? <div className="cap">{tr('risk.corr_matrix_more', { n: m.ids.length - ids.length })}</div> : null}
      {m.suggestion && m.suggestion.changes.length ? <div data-testid="risk-corr-repair" style={{ marginTop: 4 }}>
        <span className="lbl">{tr('risk.corr_repair_preview')}</span>{' '}<span className="cap">{tr('risk.corr_repair_note')}</span>
        {m.suggestion.changes.map(c => <div key={c.a + c.b} className="mono">{c.a} – {c.b}: {c.from.toFixed(2)} → <b>{c.to.toFixed(2)}</b></div>)}
      </div> : null}
    </div>
  );
}

// F31 results: scatter of two group members' sampled durations (measured vs set ρs) and the finish
// distribution with and without correlation from the same seed. Reads the last run only.
function CorrResults({ ctx, st, res }) {
  const [k, setK] = useState(0);
  const gd = res && res.groupDurs;
  const pairs = [];
  if (gd) for (const g of st.groups) {
    const m = g.acts.filter(id => gd[id]);
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) pairs.push({ g, a: m[i], b: m[j] });
  }
  if (!pairs.length) return null;
  const p = pairs[Math.min(k, pairs.length - 1)], xs = gd[p.a], ys = gd[p.b];
  const measured = spearman(xs, ys);
  const W = 200, H = 130, pad = 18, rng = a => { let lo = Infinity, hi = -Infinity; for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi > lo ? hi : lo + 1]; };
  const [x0, x1] = rng(xs), [y0, y1] = rng(ys), step = Math.max(1, Math.floor(xs.length / 600));
  // integer durations overlap: a fixed golden-ratio jitter of ±0.3 wd keeps the cloud readable
  const jit = i => (((i * 0.618034) % 1) - 0.5) * 0.6;
  const dots = [];
  for (let i = 0; i < xs.length; i += step) dots.push(<circle key={i} r="1.4" cx={pad + ((xs[i] + jit(i) - x0) / (x1 - x0)) * (W - pad - 6)} cy={H - pad - ((ys[i] + jit(i + 7) - y0) / (y1 - y0)) * (H - pad - 6)} fill="#2F6B55" fillOpacity="0.35" />);
  const cdf = res.noCorr ? [res.finish[0], res.noCorr.finish0].map(a => Array.from(a).sort((x, y) => x - y)) : null;
  let compare = null;
  if (cdf) {
    const lo = Math.min(cdf[0][0], cdf[1][0]), hi = Math.max(cdf[0][cdf[0].length - 1], cdf[1][cdf[1].length - 1], lo + 1), n = cdf[0].length;
    const X = v => pad + ((v - lo) / (hi - lo)) * (W - pad - 6), Y = q => H - pad - q * (H - pad - 6);
    const line = a => a.filter((_, i) => i % Math.max(1, Math.floor(n / 200)) === 0 || i === n - 1).map((v, i, arr) => `${X(v).toFixed(1)},${Y(arr.length > 1 ? i / (arr.length - 1) : 1).toFixed(1)}`).join(' ');
    const p80 = cdf.map(a => pct(a, 0.8));
    compare = <div data-testid="risk-corr-compare" style={{ flex: '1 1 200px' }}>
      <div className="lbl" style={{ marginBottom: 2 }}>{tr('risk.corr_compare_title')}</div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={tr('risk.corr_compare_title')}>
        <line x1={pad} y1={H - pad} x2={W - 6} y2={H - pad} stroke="var(--line-2)" /><line x1={pad} y1={6} x2={pad} y2={H - pad} stroke="var(--line-2)" />
        <line x1={pad} x2={W - 6} y1={Y(0.8)} y2={Y(0.8)} stroke="var(--line-2)" strokeDasharray="3 3" /><text x={pad + 2} y={Y(0.8) - 2} fontSize="8" fill="var(--dim)">P80</text>
        <polyline points={line(cdf[1])} fill="none" stroke="var(--dim)" strokeWidth="1.5" strokeDasharray="4 2" />
        <polyline points={line(cdf[0])} fill="none" stroke="var(--ink)" strokeWidth="1.5" />
      </svg>
      <div className="mono" style={{ fontSize: 10 }}><span style={{ color: 'var(--text)' }}>━ {tr('risk.corr_with')} {fmtFinish(ctx.startDate, p80[0], 'd')}</span>{' · '}<span style={{ color: 'var(--muted)' }}>┅ {tr('risk.corr_without')} {fmtFinish(ctx.startDate, p80[1], 'd')}</span></div>
    </div>;
  }
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: '4px 14px 8px 14px', fontSize: 11 }}>
      <div data-testid="risk-corr-scatter" style={{ flex: '1 1 200px' }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 2 }}>
          <span className="lbl">{tr('risk.corr_scatter_title')}</span>
          {pairs.length > 1 ? <select aria-label={tr('risk.corr_scatter_pair')} value={Math.min(k, pairs.length - 1)} onChange={e => setK(+e.target.value)} style={{ height: 20, fontSize: 10.5 }}>{pairs.map((q, i) => <option key={i} value={i}>{q.g.id}: {q.a} × {q.b}</option>)}</select> : <span className="mono">{p.g.id}: {p.a} × {p.b}</span>}
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${p.a} × ${p.b}`}>
          <line x1={pad} y1={H - pad} x2={W - 6} y2={H - pad} stroke="var(--line-2)" /><line x1={pad} y1={6} x2={pad} y2={H - pad} stroke="var(--line-2)" />
          {dots}
          <text x={W - 6} y={H - 4} fontSize="8" textAnchor="end" fill="var(--dim)">{p.a} (wd)</text>
          <text x={2} y={10} fontSize="8" fill="var(--dim)">{p.b}</text>
        </svg>
        <div className="mono" style={{ fontSize: 10 }} data-testid="risk-corr-measured">{tr('risk.corr_measured', { m: measured.toFixed(2), s: (+p.g.rho).toFixed(2) })}{' '}
          <span className={'tag sm ' + (Math.abs(measured - p.g.rho) <= 0.1 ? 'ok' : 'warn')}>{Math.abs(measured - p.g.rho) <= 0.1 ? tr('risk.corr_within') : tr('risk.corr_off')}</span></div>
      </div>
      {compare}
    </div>
  );
}

function Groups({ ctx, st }) {
  const ms = modelStore(ctx);
  const set = patch => {
    ctx.setAn('risk', { groups: st.groups, branches: st.branches, ...patch });
    if (ms) try {
      if (patch.groups) sync(ms.groups(), patch.groups, ms.saveGroup, ms.deleteGroup);
      if (patch.branches) sync(ms.branches(), patch.branches, ms.saveBranch, ms.deleteBranch);
    } catch (e) { ctx.toast(tr('risk.model_not_saved', { error: e.message })); }
  };
  const res = currentResult(ctx, st);
  let effect = null;
  if (res && res.noCorr) {
    const s = a => pct(Array.from(a).sort((x, y) => x - y), 0.8);
    effect = { with: s(res.finish[0]), without: s(res.noCorr.finish0) };
  }
  const ids = new Set(live(ctx.project).map(a => a.id));
  const upd = (i, patch) => set({ groups: st.groups.map((g, k) => (k === i ? { ...g, ...patch } : g)) });
  const updB = (i, patch) => set({ branches: st.branches.map((b, k) => (k === i ? { ...b, ...patch } : b)) });
  return (
    <div className="panel" style={{ overflow: 'hidden' }} data-testid="risk-correlation">
      <div className="hd"><span className="lbl">{tr('risk.correlation_groups')}</span><span className="cap">{tr('risk.spearman_rank_shared_cause')}</span><div style={{ flexGrow: 1 }} /><button type="button" className="btn cream sm" onClick={() => set({ groups: [...st.groups, { id: 'G' + (st.groups.length + 1), acts: [], rho: 0.6 }] })}>{tr('risk.group')}</button></div>
      {st.groups.map((g, i) => {
        const bad = g.acts.filter(id => !ids.has(id));
        return <div key={i} style={{ display: 'grid', gridTemplateColumns: '40px minmax(0, 1fr) 54px 26px', gap: 6, alignItems: 'center', padding: '4px 14px', fontSize: 11 }}>
          <span className="mono">{g.id}</span>
          <input className={'cell mono' + (bad.length ? ' err' : '')} aria-label={`${g.id} activities`} placeholder="A18, A28" value={g.acts.join(', ')} title={bad.length ? tr('risk.unknown', { v0: bad.join(', ') }) : ''} onChange={e => upd(i, { acts: e.target.value.split(/[\s,]+/).filter(Boolean) })} />
          <input className={'cell mono' + (!(g.rho > -1 && g.rho < 1 && g.rho !== 0) ? ' err' : '')} aria-label={`${g.id} rho`} value={g.rho} onChange={e => upd(i, { rho: +e.target.value })} />
          <button type="button" className="btn cream ghost sm" style={{ height: 20, padding: '0 4px' }} onClick={() => set({ groups: st.groups.filter((_, k) => k !== i) })}>×</button>
          {bad.length ? <span className="tag warn sm" data-testid="risk-group-missing" style={{ gridColumn: '2 / 4', justifySelf: 'start' }}>{tr('risk.missing_left_out', { v0: bad.join(', ') })}</span> : null}</div>;
      })}
      {!st.groups.length ? <div className="cap" style={{ padding: '6px 14px' }}>{tr('risk.no_groups_activity_uncertainties_are')}</div> : null}
      <CorrMatrix groups={st.groups} />
      <div style={{ padding: '6px 14px 8px 14px', fontSize: 11 }} data-testid="risk-corr-effect">{effect ? <>{tr('risk.p80_with_correlation')}{' '}<b className="mono">{fmtFinish(ctx.startDate, effect.with, 'd')}</b>{' '}{tr('risk.without')}{' '}<b className="mono">{fmtFinish(ctx.startDate, effect.without, 'd')}</b>{' '}{tr('risk.same_seed', { seed: res.seed })}</> : <span className="cap">{tr('risk.run_with_at_least_one_group_to_see_p80')}</span>}</div>
      <CorrResults ctx={ctx} st={st} res={res} />

      <div className="hd" style={{ borderTop: '1px solid var(--line)' }}><span className="lbl">{tr('risk.conditional_branches')}</span><span className="cap">{tr('risk.fragnet_inserted_after_an_activity_when')}</span><div style={{ flexGrow: 1 }} /><button type="button" className="btn cream sm" onClick={() => set({ branches: [...st.branches, { id: 'B' + (st.branches.length + 1), name: 'Rework loop', prob: 0.2, after: '', o: 2, ml: 4, p: 8 }] })}>{tr('risk.branch')}</button></div>
      {st.branches.length ? <div className="th" style={{ display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr) 60px 50px 40px 40px 40px 26px', gap: 6 }}><span className="lbl">ID</span><span className="lbl">{tr('risk.name')}</span><span className="lbl">{tr('risk.after')}</span><span className="lbl">{tr('risk.prob')}</span><span className="lbl">O</span><span className="lbl">ML</span><span className="lbl">P</span><span /></div> : null}
      {st.branches.map((b, i) => <div key={i} style={{ display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr) 60px 50px 40px 40px 40px 26px', gap: 6, alignItems: 'center', padding: '3px 14px', fontSize: 11 }}>
        <span className="mono">{b.id}</span><input className="cell" aria-label={`${b.id} name`} value={b.name} onChange={e => updB(i, { name: e.target.value })} />
        <input className={'cell mono' + (b.after && !ids.has(b.after) ? ' err' : '')} aria-label={`${b.id} after`} value={b.after} onChange={e => updB(i, { after: e.target.value.trim() })} />
        <input className={'cell mono' + (!(b.prob >= 0 && b.prob <= 1) ? ' err' : '')} aria-label={`${b.id} probability`} value={b.prob} onChange={e => updB(i, { prob: +e.target.value })} />
        {['o', 'ml', 'p'].map(k => <input key={k} className={'cell mono' + (checkOmlp(b.id, b) ? ' err' : '')} aria-label={`${b.id} ${k}`} value={b[k]} onChange={e => updB(i, { [k]: +e.target.value })} />)}
        <button type="button" className="btn cream ghost sm" style={{ height: 20, padding: '0 4px' }} onClick={() => set({ branches: st.branches.filter((_, k) => k !== i) })}>×</button>
        {b.after && !ids.has(b.after) ? <span className="tag warn sm" data-testid="risk-branch-missing" style={{ gridColumn: '2 / 6', justifySelf: 'start' }}>{tr('risk.missing_left_out', { v0: b.after })}</span> : null}
        <Fragnet b={b} ids={ids} onChange={patch => updB(i, patch)} /></div>)}
      {branchProblem(ctx.project, st.branches) ? <div className="mono" data-testid="risk-branch-problem" style={{ padding: '4px 14px', fontSize: 10.5, color: 'var(--bad-ink)' }}>{branchProblem(ctx.project, st.branches)}</div> : null}
      {res && res.branches && res.branches.length ? <div className="cap" style={{ padding: '4px 14px 8px 14px' }}>{tr('risk.last_run', { v0: res.branches.map(b => tr('risk.fired_in', { id: b.id, v1: pctS(b.fired / res.iterations) })).join(' · ') })}</div> : null}
      {!st.branches.length ? <div className="cap" style={{ padding: '6px 14px 10px 14px' }}>{tr('risk.no_branches_a_branch_at_probability_0')}</div> : null}
    </div>
  );
}

export default function Inputs({ ctx }) {
  const st = riskState(ctx);
  const [draft, setDraft] = useState(st.inputs);
  const acts = live(ctx.project);
  const errors = {};
  for (const [id, r] of Object.entries(draft)) { const e = checkOmlp(id, r); if (e) errors[id] = e; }
  const dirty = JSON.stringify(draft) !== JSON.stringify(st.inputs);
  const unmodelled = acts.filter(a => !draft[a.id] && mlOf(a) > 0);
  const save = () => { if (Object.keys(errors).length) { ctx.toast(Object.values(errors)[0]); return; } if (!saveInputs(ctx, draft)) { ctx.toast(tr('risk.inputs_not_saved')); return; } ctx.toast(`Saved O/ML/P for ${Object.keys(draft).length} activities`); };
  const exportCsv = () => download(`uncertainty-template-${(ctx.meta.rev || 'rev').replace(/\s+/g, '')}.csv`,
    ['activity_id,name,duration,O,ML,P,dist,basis', ...acts.map(a => { const r = draft[a.id] || {}; return [a.id, '"' + String(a.name).replace(/"/g, "'") + '"', mlOf(a), r.o ?? '', r.ml ?? '', r.p ?? '', r.dist || '', r.basis || ''].join(','); })].join('\n'));
  const [review, setReview] = useState(null);
  const exportXlsx = () => download(`uncertainty-template-${(ctx.meta.rev || 'rev').replace(/\s+/g, '')}.xlsx`, uncertaintyToWorkbook(ctx.project, draft), XLSX_MIME);
  const applyReview = () => {
    const next = { ...draft };
    for (const r of review.rows) next[r.id] = { o: r.o, ml: r.ml, p: r.p, dist: r.dist, basis: r.basis };
    if (!saveInputs(ctx, next)) { ctx.toast(tr('risk.inputs_not_saved')); return; }
    setDraft(next); setReview(null); ctx.toast(tr('risk.import_applied', { n: review.rows.length, k: review.skipped.length }));
  };
  const importCsv = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    if (/\.xlsx$/i.test(f.name)) {
      const res = readUncertaintyWorkbook(new Uint8Array(await f.arrayBuffer()), ctx.project); e.target.value = '';
      if (!res.ok) { ctx.toast(tr(res.reason === 'no-header' ? 'risk.import_no_header' : 'risk.import_not_workbook')); return; }
      setReview({ name: f.name, rows: res.rows, skipped: res.skipped }); return;
    }
    // an Excel workbook (.xlsx/.xlsm/.xls, or any zip) is refused whole instead of read as garbage rows
    if (!/\.csv$/i.test(f.name) || new Uint8Array(await f.slice(0, 2).arrayBuffer()).join() === '80,75') { e.target.value = ''; ctx.toast(tr('risk.import_csv_only')); return; }
    const rows = parseCsv((await f.text()).replace(/"[^"]*"/g, ''));
    const ids = new Set(acts.map(a => a.id));
    const next = { ...draft }; let n = 0, skipped = 0;
    for (const r of rows) { if (!ids.has(r.id) || !isFinite(r.ml)) { skipped++; continue; } next[r.id] = { o: r.o, ml: r.ml, p: r.p, dist: r.dist in DISTS ? r.dist : 'tri', basis: r.basis || 'import' }; n++; }
    setDraft(next); ctx.toast(`Imported ${n} rows${skipped ? ` · ${skipped} skipped` : ''} · review, then Save`);
    e.target.value = '';
  };
  return (
    <div className="rk" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="risk-inputs">
      <RiskStyle />
      <div style={{ padding: '10px 14px 0px 14px' }}>
        <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 12, height: 44, padding: '0 10px 0 14px' }} data-testid="risk-prerun">
          <span className="lbl">{tr('risk.before_the_run')}</span>
          <span className="mono" style={{ fontSize: 11.5 }}><b>{acts.length - unmodelled.length}</b>{' '}{tr('risk.modelled')}</span>
          <span className={'tag sm ' + (unmodelled.length ? 'warn' : 'ok')} data-testid="risk-unmodelled-count"><span className="dot" />{tr('risk.unmodelled_deterministic_2', { length: unmodelled.length })}</span>
          {ctx.isDemo && !ctx.an.risk?.inputs ? <span className="tag sm">{tr('risk.demo_value_10_40_template')}</span> : null}
          <div style={{ flexGrow: 1 }} />
          <label className="btn cream ghost sm" style={{ cursor: 'pointer' }}>{tr('risk.import_file')}<input type="file" accept=".csv,.xlsx,text/csv" onChange={importCsv} style={{ display: 'none' }} /></label>
          <button type="button" className="btn cream ghost sm" data-testid="risk-xlsx-template" onClick={exportXlsx} disabled={!ctx.project}>{tr('risk.xlsx_template')}</button>
          <button type="button" className="btn cream ghost sm" onClick={exportCsv} disabled={!ctx.project}>{tr('risk.csv_template')}</button>
          <button type="button" className="btn cream sm" disabled={!dirty} onClick={() => setDraft(st.inputs)}>{tr('risk.discard')}</button>
          <button type="button" className="btn ink sm" data-testid="risk-inputs-save" disabled={!dirty || Object.keys(errors).length > 0} onClick={save}>{tr('risk.save')}</button>
        </div>
        <CritCoverage ctx={ctx} draft={draft} />
        {review ? <ImportReview review={review} onApply={applyReview} onCancel={() => setReview(null)} /> : null}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 440px', gap: 10, padding: '10px 14px 12px 14px', flexGrow: 1, minHeight: 0 }}>
        <Grid ctx={ctx} draft={draft} setDraft={setDraft} errors={errors} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0, overflow: 'auto' }}>
          <AcumenRun ctx={ctx} />
          <Templates ctx={ctx} draft={draft} setDraft={setDraft} />
          <div className="panel" style={{ overflow: 'hidden' }} data-testid="risk-unmodelled-list">
            <div className="hd"><span className="lbl">{tr('risk.unmodelled')}</span><span className="cap">{tr('risk.stay_deterministic_in_every_iteration')}</span></div>
            <div className="mono" style={{ padding: '6px 14px 10px 14px', fontSize: 10.5, lineHeight: 1.6, color: 'var(--text-2)', maxHeight: 120, overflow: 'auto' }}>{unmodelled.length ? unmodelled.map(a => `${a.id} ${a.name}`).join(' · ') : tr('risk.every_live_activity_carries_o_ml_p')}</div>
          </div>
          <Groups ctx={ctx} st={st} />
        </div>
      </div>
    </div>
  );
}
Inputs.caption = riskCaption;
Inputs.tags = riskTags;
