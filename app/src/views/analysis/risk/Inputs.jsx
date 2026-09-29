import React, { useState } from 'react';
import { RiskStyle, riskState, currentResult, templateInputs, download, fmtFinish, pctS } from './common.jsx';
import { riskTags, riskCaption } from './Results.jsx';
import { checkOmlp, DISTS, pct } from '../../../analysis/risk/sample.js';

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
      <div className="hd"><span className="lbl">Duration uncertainty</span><span className="cap">remaining working days · O ≤ ML ≤ P</span><div style={{ flexGrow: 1 }} />{Object.keys(errors).length ? <span className="tag bad sm" data-testid="risk-input-errors">{Object.keys(errors).length} error{Object.keys(errors).length > 1 ? 's' : ''} · save blocked</span> : null}</div>
      <div className="th" style={G}><span className="lbl">ID</span><span className="lbl">Activity</span><span className="lbl">Dur</span><span className="lbl">O</span><span className="lbl">ML</span><span className="lbl">P</span><span className="lbl">Dist.</span><span className="lbl">Basis</span><span /></div>
      <div style={{ overflow: 'auto', flexGrow: 1 }}>
        {acts.length ? acts.map(a => {
          const r = draft[a.id], e = errors[a.id];
          return <div key={a.id} style={{ borderBottom: '1px solid #EFE6D4', background: ctx.an.risk && ctx.an.risk.focus === a.id ? '#F3EAD8' : undefined }}>
            <div style={{ ...G, height: 26, fontSize: 11 }}>
              <span className="mono">{a.id}</span><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}</span><span className="mono" style={{ color: '#8A8264' }}>{mlOf(a)}</span>
              {['o', 'ml', 'p'].map(k => <input key={k} aria-label={`${a.id} ${k.toUpperCase()}`} className={'cell mono' + (e && ((k === 'o' && /O \(/.test(e)) || (k === 'ml' && /ML \(/.test(e)) || /numbers/.test(e)) ? ' err' : '')} value={r && r[k] != null && isFinite(r[k]) ? r[k] : ''} placeholder={r ? '' : '—'} onChange={ev => set(a.id, k, ev.target.value)} />)}
              <select className="cell" aria-label={`${a.id} distribution`} value={(r && r.dist) || 'tri'} disabled={!r} onChange={ev => set(a.id, 'dist', ev.target.value)} style={{ height: 20, fontSize: 11 }}>{Object.entries(DISTS).map(([d, l]) => <option key={d} value={d}>{l}</option>)}</select>
              <input className="cell" aria-label={`${a.id} basis`} value={(r && r.basis) || ''} disabled={!r} onChange={ev => set(a.id, 'basis', ev.target.value)} />
              {r ? <button type="button" className="btn cream ghost sm" style={{ height: 20, padding: '0 4px' }} title="Leave deterministic" onClick={() => clear(a.id)}>×</button> : <span className="tag sm" style={{ height: 16, padding: '0 4px' }} title="unmodelled · deterministic">det</span>}
            </div>
            {e ? <div className="mono" style={{ padding: '0 14px 4px 90px', fontSize: 10, color: '#B23A20' }}>{e}</div> : null}
          </div>;
        }) : <div className="cap" style={{ padding: 14 }}>{ctx.isDemo ? 'Demo view: the Riverside inputs are shown on the Risk board. Open the demo schedule to edit them.' : 'Open a schedule to enter O/ML/P.'}</div>}
      </div>
    </div>
  );
}

function Templates({ ctx, draft, setDraft }) {
  const acts = live(ctx.project);
  const wbs = [...new Set(acts.map(a => a.wbs || 'All activities'))];
  const [t, setT] = useState({ wbs: 'all', lo: 90, hi: 140 });
  const [proposal, setProposal] = useState(null);
  const propose = () => {
    const p = templateInputs(ctx.project, t.lo / 100, t.hi / 100, 1, a => t.wbs === 'all' || (a.wbs || 'All activities') === t.wbs);
    for (const k of Object.keys(p)) p[k].basis = `template ${t.lo}/100/${t.hi}`;
    setProposal(p);
  };
  return (
    <div className="panel" style={{ overflow: 'hidden' }} data-testid="risk-templates">
      <div className="hd"><span className="lbl">Templates by activity type</span><span className="cap">applied as proposals</span></div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 14px', flexWrap: 'wrap', fontSize: 11 }}>
        <select aria-label="template WBS" value={t.wbs} onChange={e => setT({ ...t, wbs: e.target.value })} style={{ height: 24, fontSize: 11 }}><option value="all">All live activities</option>{wbs.map(w => <option key={w} value={w}>{w}</option>)}</select>
        <span className="mono">O <input className="cell mono" style={{ width: 44 }} aria-label="template O %" value={t.lo} onChange={e => setT({ ...t, lo: +e.target.value || 0 })} />%</span>
        <span className="mono">P <input className="cell mono" style={{ width: 44 }} aria-label="template P %" value={t.hi} onChange={e => setT({ ...t, hi: +e.target.value || 0 })} />%</span>
        <button type="button" className="btn cream sm" onClick={propose} disabled={!ctx.project}>Propose</button>
      </div>
      {proposal ? <div style={{ padding: '0 14px 10px 14px', fontSize: 11 }}>
        <div style={{ marginBottom: 6 }}><b>{Object.keys(proposal).length}</b> activities proposed{Object.keys(proposal).filter(id => draft[id]).length ? ` · ${Object.keys(proposal).filter(id => draft[id]).length} already have values and are kept` : ''}.</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="btn ink sm" onClick={() => { setDraft(d => ({ ...proposal, ...d })); setProposal(null); }}>Accept proposal</button>
          <button type="button" className="btn cream ghost sm" onClick={() => setProposal(null)}>Reject</button>
        </div></div> : null}
    </div>
  );
}

function Groups({ ctx, st }) {
  const set = patch => ctx.setAn('risk', patch);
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
      <div className="hd"><span className="lbl">Correlation groups</span><span className="cap">Spearman rank ρ · shared cause</span><div style={{ flexGrow: 1 }} /><button type="button" className="btn cream sm" onClick={() => set({ groups: [...st.groups, { id: 'G' + (st.groups.length + 1), acts: [], rho: 0.6 }] })}>+ Group</button></div>
      {st.groups.map((g, i) => {
        const bad = g.acts.filter(id => !ids.has(id));
        return <div key={i} style={{ display: 'grid', gridTemplateColumns: '40px minmax(0, 1fr) 54px 26px', gap: 6, alignItems: 'center', padding: '4px 14px', fontSize: 11 }}>
          <span className="mono">{g.id}</span>
          <input className={'cell mono' + (bad.length ? ' err' : '')} aria-label={`${g.id} activities`} placeholder="A18, A28" value={g.acts.join(', ')} title={bad.length ? 'Unknown: ' + bad.join(', ') : ''} onChange={e => upd(i, { acts: e.target.value.split(/[\s,]+/).filter(Boolean) })} />
          <input className={'cell mono' + (!(g.rho > 0 && g.rho < 1) ? ' err' : '')} aria-label={`${g.id} rho`} value={g.rho} onChange={e => upd(i, { rho: +e.target.value })} />
          <button type="button" className="btn cream ghost sm" style={{ height: 20, padding: '0 4px' }} onClick={() => set({ groups: st.groups.filter((_, k) => k !== i) })}>×</button></div>;
      })}
      {!st.groups.length ? <div className="cap" style={{ padding: '6px 14px' }}>No groups: activity uncertainties are sampled independently.</div> : null}
      <div style={{ padding: '6px 14px 8px 14px', fontSize: 11 }} data-testid="risk-corr-effect">{effect ? <>P80 with correlation <b className="mono">{fmtFinish(ctx.startDate, effect.with, 'd')}</b> · without <b className="mono">{fmtFinish(ctx.startDate, effect.without, 'd')}</b> · same seed {res.seed}</> : <span className="cap">Run with at least one group to see P80 with and without correlation.</span>}</div>

      <div className="hd" style={{ borderTop: '1px solid #EAE0CC' }}><span className="lbl">Conditional branches</span><span className="cap">fragnet inserted after an activity when it fires</span><div style={{ flexGrow: 1 }} /><button type="button" className="btn cream sm" onClick={() => set({ branches: [...st.branches, { id: 'B' + (st.branches.length + 1), name: 'Rework loop', prob: 0.2, after: '', o: 2, ml: 4, p: 8 }] })}>+ Branch</button></div>
      {st.branches.length ? <div className="th" style={{ display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr) 60px 50px 40px 40px 40px 26px', gap: 6 }}><span className="lbl">ID</span><span className="lbl">Name</span><span className="lbl">After</span><span className="lbl">Prob.</span><span className="lbl">O</span><span className="lbl">ML</span><span className="lbl">P</span><span /></div> : null}
      {st.branches.map((b, i) => <div key={i} style={{ display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr) 60px 50px 40px 40px 40px 26px', gap: 6, alignItems: 'center', padding: '3px 14px', fontSize: 11 }}>
        <span className="mono">{b.id}</span><input className="cell" aria-label={`${b.id} name`} value={b.name} onChange={e => updB(i, { name: e.target.value })} />
        <input className={'cell mono' + (b.after && !ids.has(b.after) ? ' err' : '')} aria-label={`${b.id} after`} value={b.after} onChange={e => updB(i, { after: e.target.value.trim() })} />
        <input className={'cell mono' + (!(b.prob >= 0 && b.prob <= 1) ? ' err' : '')} aria-label={`${b.id} probability`} value={b.prob} onChange={e => updB(i, { prob: +e.target.value })} />
        {['o', 'ml', 'p'].map(k => <input key={k} className={'cell mono' + (checkOmlp(b.id, b) ? ' err' : '')} aria-label={`${b.id} ${k}`} value={b[k]} onChange={e => updB(i, { [k]: +e.target.value })} />)}
        <button type="button" className="btn cream ghost sm" style={{ height: 20, padding: '0 4px' }} onClick={() => set({ branches: st.branches.filter((_, k) => k !== i) })}>×</button></div>)}
      {res && res.branches && res.branches.length ? <div className="cap" style={{ padding: '4px 14px 8px 14px' }}>Last run: {res.branches.map(b => `${b.id} fired in ${pctS(b.fired / res.iterations)}`).join(' · ')}</div> : null}
      {!st.branches.length ? <div className="cap" style={{ padding: '6px 14px 10px 14px' }}>No branches. A branch at probability 0 gives the same result as no branch.</div> : null}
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
  const save = () => { if (Object.keys(errors).length) { ctx.toast(Object.values(errors)[0]); return; } ctx.setAn('risk', { inputs: draft }); ctx.toast(`Saved O/ML/P for ${Object.keys(draft).length} activities`); };
  const exportCsv = () => download(`uncertainty-template-${(ctx.meta.rev || 'rev').replace(/\s+/g, '')}.csv`,
    ['activity_id,name,duration,O,ML,P,dist,basis', ...acts.map(a => { const r = draft[a.id] || {}; return [a.id, '"' + String(a.name).replace(/"/g, "'") + '"', mlOf(a), r.o ?? '', r.ml ?? '', r.p ?? '', r.dist || '', r.basis || ''].join(','); })].join('\n'));
  const importCsv = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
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
          <span className="lbl">Before the run</span>
          <span className="mono" style={{ fontSize: 11.5 }}><b>{acts.length - unmodelled.length}</b> modelled</span>
          <span className={'tag sm ' + (unmodelled.length ? 'warn' : 'ok')} data-testid="risk-unmodelled-count"><span className="dot" />{unmodelled.length} unmodelled · deterministic</span>
          {ctx.isDemo && !ctx.an.risk?.inputs ? <span className="tag sm">demo value · −10% / +40% template</span> : null}
          <div style={{ flexGrow: 1 }} />
          <label className="btn cream ghost sm" style={{ cursor: 'pointer' }}>⤒ Import CSV<input type="file" accept=".csv,text/csv" onChange={importCsv} style={{ display: 'none' }} /></label>
          <button type="button" className="btn cream ghost sm" onClick={exportCsv} disabled={!ctx.project}>⤓ CSV template</button>
          <button type="button" className="btn cream sm" disabled={!dirty} onClick={() => setDraft(st.inputs)}>Discard</button>
          <button type="button" className="btn ink sm" data-testid="risk-inputs-save" disabled={!dirty || Object.keys(errors).length > 0} onClick={save}>Save</button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 440px', gap: 10, padding: '10px 14px 12px 14px', flexGrow: 1, minHeight: 0 }}>
        <Grid ctx={ctx} draft={draft} setDraft={setDraft} errors={errors} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0, overflow: 'auto' }}>
          <Templates ctx={ctx} draft={draft} setDraft={setDraft} />
          <div className="panel" style={{ overflow: 'hidden' }} data-testid="risk-unmodelled-list">
            <div className="hd"><span className="lbl">Unmodelled</span><span className="cap">stay deterministic in every iteration</span></div>
            <div className="mono" style={{ padding: '6px 14px 10px 14px', fontSize: 10.5, lineHeight: 1.6, color: '#3E4B41', maxHeight: 120, overflow: 'auto' }}>{unmodelled.length ? unmodelled.map(a => `${a.id} ${a.name}`).join(' · ') : 'Every live activity carries O/ML/P.'}</div>
          </div>
          <Groups ctx={ctx} st={st} />
        </div>
      </div>
    </div>
  );
}
Inputs.caption = riskCaption;
Inputs.tags = riskTags;
