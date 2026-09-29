import React, { useState } from 'react';
import { RiskStyle, RunStamp, riskState, download, startRun, fmtFinish, fmt1 } from './common.jsx';
import { riskTags, riskCaption } from './Results.jsx';
import { PROB_BANDS, IMPACT_BANDS, cellOf, score, heat, proposeRisks, acceptProposal, validateRisk, registerToCsv, registerFromCsv } from '../../../analysis/risk/register.js';
import { DEMO_PROPOSED, DEMO_ACT_MAP } from '../../../analysis/risk/demo.js';
import { percentiles } from '../../../analysis/risk/sensitivity.js';

// Risk · register and 5×5 map (F26). Port of the register + heatmap panels of Exposure.dc.html.
const RG = { gridTemplateColumns: '44px minmax(0, 1fr) 78px 76px 84px 58px 94px 46px 176px 62px', gap: 6 };
const shown = r => (r.actsShown || r.acts || []).join(' ');

export function proposals(ctx, st) {
  const done = (ctx.an.risk && ctx.an.risk.decided) || {};
  const list = ctx.isDemo && (!ctx.project || !ctx.an.risk || !ctx.an.risk.result) ? DEMO_PROPOSED.map(p => ({ ...p, actsShown: p.acts, acts: p.acts.map(a => DEMO_ACT_MAP[a] || a) }))
    : proposeRisks(ctx.project, ctx.cpm, st.result);
  return list.filter(p => !done[p.text]);
}

function setReg(ctx, register) { ctx.setAn('risk', { register }); }

export function RegisterPanel({ ctx, st, edit, onEdit, style }) {
  const cell = ctx.an.risk && ctx.an.risk.cell;
  const acc = st.register.filter(r => r.status !== 'proposed');
  const rows = cell ? acc.filter(r => cellOf(r, st.mode === 'post') === cell) : acc;
  const props = proposals(ctx, st);
  const decide = (p, ok) => {
    const decided = { ...((ctx.an.risk && ctx.an.risk.decided) || {}), [p.text]: ok ? 'accepted' : 'rejected' };
    ctx.setAn('risk', ok ? { decided, register: acceptProposal(st.register, p).map((r, i, a) => (i === a.length - 1 ? { ...r, actsShown: p.actsShown } : r)) } : { decided });
    ctx.toast(ok ? 'Proposed risk accepted into the register · set its probability and impact' : 'Proposed risk rejected');
  };
  const importCsv = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const rows = registerFromCsv(await f.text());
    const ids = ctx.project ? new Set(ctx.project.activities.map(a => a.id)) : null;
    const bad = rows.map(r => validateRisk(r, ids)).filter(Boolean);
    if (bad.length) ctx.toast(`Import refused: ${bad[0]}${bad.length > 1 ? ` (+${bad.length - 1} more)` : ''}`);
    else { setReg(ctx, rows); ctx.toast(`Imported ${rows.length} risks`); }
    e.target.value = '';
  };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden', ...style }} data-testid="risk-register">
      <div className="hd"><span className="lbl">Risk register</span><span className="cap">{acc.length} accepted · {props.length} proposed · pre → post mitigation</span>
        {cell ? <button type="button" className="tag sm" style={{ cursor: 'pointer' }} onClick={() => ctx.setAn('risk', { cell: null })}>cell {cell} ×</button> : null}
        <div style={{ flexGrow: 1 }} />
        {edit ? <label className="btn cream ghost sm" style={{ cursor: 'pointer' }}>⤒ Import<input type="file" accept=".csv,text/csv" onChange={importCsv} style={{ display: 'none' }} /></label> : null}
        <button className="btn cream ghost sm" type="button" onClick={() => download('risk-register.csv', registerToCsv(st.register))}>⤓ Excel</button>
        <button className="btn cream sm" type="button" onClick={() => (onEdit ? onEdit('new') : ctx.go('risk', 'register'))}>＋ Risk</button></div>
      <div className="th" style={RG}><span className="lbl">ID</span><span className="lbl">Risk event</span><span className="lbl">Mapped</span><span className="lbl">Prob.</span><span className="lbl">O/ML/P wd</span><span className="lbl">Cost</span><span className="lbl">Owner</span><span className="lbl">Due</span><span className="lbl">Mitigation</span><span className="lbl">Score</span></div>
      <div style={{ overflow: 'auto', minHeight: 0 }}>
        {rows.map(r => {
          const s0 = score(r), s1 = score(r, true);
          return <div key={r.id} className={'tr' + (onEdit ? ' click' : '')} style={{ ...RG, height: 22, ...(ctx.an.risk && ctx.an.risk.focus === r.id ? { background: '#F3EAD8' } : {}) }} onClick={onEdit ? () => onEdit(r.id) : undefined}>
            <b className="mono">{r.id}</b><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</span><span className="mono" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shown(r)}</span>
            <span className="mono">{r.prob}→{r.postProb ?? r.prob}%</span>
            <span className="mono">{r.weather || r.ml == null ? <span style={{ color: '#2F6B4F' }}>weather win.</span> : `${r.o} / ${r.ml} / ${r.p}`}</span>
            <span className="mono" style={{ color: '#9A6E12' }}>{r.cost && !ctx.isDemo ? fmt1(r.cost) : '‹est.›'}</span>
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.owner || '—'}</span><span className="mono">{r.due || '—'}</span>
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: '#5C6B60' }}>{r.mitigation || '—'}</span>
            <span className="mono"><b style={{ background: s0 <= 4 ? '#DCE8DF' : '#F3E5C3', padding: '0 4px', borderRadius: 3 }}>{s0}</b> → {s1}</span></div>;
        })}
        {!rows.length ? <div className="cap" style={{ padding: '8px 14px' }}>{cell ? 'No accepted risk in this cell.' : 'No accepted risks yet. Add one or accept a proposal below.'}</div> : null}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px 5px 14px' }}><span className="lbl" style={{ color: '#9A6E12' }}>Proposed from schedule analysis</span><span className="cap">not in the register or the simulation until accepted</span></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '0px 14px 10px 14px' }} data-testid="risk-proposed">
        {props.map(p => <div key={p.id + p.text} style={{ display: 'grid', gridTemplateColumns: '44px 150px minmax(0, 1fr) 110px auto', gap: 8, alignItems: 'center', height: 28, padding: '0px 6px 0px 10px', border: '1px dashed #D9B868', borderRadius: 7, background: '#FDF7E8', fontSize: 11 }}>
          <b className="mono" style={{ color: '#9A6E12' }}>{p.id}</b><span className="tag sm">{p.kind}</span><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={p.text}>{p.text}</span><span className="mono" style={{ color: '#5C6B60' }}>{shown(p)}</span>
          <div style={{ display: 'flex', gap: 4 }}><button className="btn primary sm" type="button" style={{ height: 22, boxShadow: 'none' }} onClick={() => decide(p, true)}>Accept</button><button className="btn cream ghost sm" type="button" style={{ height: 22 }} onClick={() => decide(p, false)}>Reject</button></div></div>)}
        {!props.length ? <div className="cap">No open proposals.</div> : null}
      </div>
    </div>
  );
}

export function Heatmap({ ctx, st }) {
  const post = !!(ctx.an.risk && ctx.an.risk.heatPost);
  const cell = ctx.an.risk && ctx.an.risk.cell;
  const acc = st.register.filter(r => r.status === 'accepted');
  const by = {};
  for (const r of acc) (by[cellOf(r, post)] = by[cellOf(r, post)] || []).push(r.id);
  const nProp = proposals(ctx, st).length;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-heatmap">
      <div className="hd"><span className="lbl">Probability × impact</span><span className="cap">5×5 · accepted risks</span><div style={{ flexGrow: 1 }} />
        <div className="seg cream"><button type="button" className={post ? '' : 'on'} onClick={() => ctx.setAn('risk', { heatPost: false })}>Pre</button><button type="button" className={post ? 'on' : ''} onClick={() => ctx.setAn('risk', { heatPost: true })}>Post</button></div></div>
      <div style={{ padding: '10px 14px 0px 10px', display: 'grid', gridTemplateColumns: '30px repeat(5, minmax(0, 1fr))', gridAutoRows: 40, gap: 3 }}>
        {[4, 3, 2, 1, 0].map(pb => <React.Fragment key={pb}>
          <span className="lbl" style={{ display: 'grid', placeItems: 'center' }}>{PROB_BANDS[pb]}</span>
          {[0, 1, 2, 3, 4].map(ib => {
            const k = `${PROB_BANDS[pb]}:${ib}`, ids = by[k] || [];
            return <div key={ib} className={ids.length ? 'click' : ''} role={ids.length ? 'button' : undefined} title={ids.length ? 'Filter the register to this cell' : undefined}
              onClick={ids.length ? () => ctx.setAn('risk', { cell: cell === k ? null : k }) : undefined}
              style={{ background: heat(pb, ib), borderRadius: 4, display: 'flex', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center', gap: 2, ...(cell === k ? { boxShadow: 'inset 0 0 0 2px #14332C' } : {}) }}>
              {ids.map(id => <span key={id} className="mono" style={{ fontSize: 9.5, fontWeight: 600, padding: '1px 4px', borderRadius: 3, background: '#FBF7EE' }}>{id}</span>)}</div>;
          })}
        </React.Fragment>)}
      </div>
      <div style={{ padding: '4px 14px 0px 10px', display: 'grid', gridTemplateColumns: '30px repeat(5, minmax(0, 1fr))', gap: 3 }} className="mono"><span style={{ fontSize: 8.5, color: '#8A8264', textAlign: 'center' }}>P↑</span>{IMPACT_BANDS.map(b => <span key={b} style={{ fontSize: 9, color: '#8A8264', textAlign: 'center' }}>{b}</span>)}</div>
      <div className="mono" style={{ padding: '2px 14px 0px 44px', fontSize: 9, color: '#8A8264', textAlign: 'center' }}>impact · most-likely wd</div>
      <div style={{ flexGrow: 1 }} />
      <div style={{ margin: '0px 14px 12px 14px', padding: '6px 10px', border: '1px dashed #D9B868', borderRadius: 7, fontSize: 10.5, lineHeight: 1.45, color: '#5C6B60' }}>{nProp} proposed risk{nProp === 1 ? '' : 's'} stay off the map until accepted. Click a cell to filter the register.</div>
    </div>
  );
}

const L = ({ l, children, w }) => <label style={{ display: 'flex', flexDirection: 'column', gap: 2, width: w, fontSize: 11 }}><span className="lbl">{l}</span>{children}</label>;
const BLANK = { title: '', acts: [], prob: 30, postProb: 30, o: 1, ml: 3, p: 6, cost: 0, mitigationCost: 0, owner: '', due: '', mitigation: '', status: 'accepted' };
function Editor({ ctx, st, id, onClose }) {
  const orig = id === 'new' ? null : st.register.find(r => r.id === id);
  const next = 'R-' + String(Math.max(0, ...st.register.map(r => +String(r.id).replace(/\D/g, '') || 0)) + 1).padStart(2, '0');
  const [r, setR] = useState(orig ? { ...orig } : { ...BLANK, id: next });
  const ids = ctx.project ? new Set(ctx.project.activities.map(a => a.id)) : null;
  const err = validateRisk(r, ids);
  const f = (k, num) => ({ value: Array.isArray(r[k]) ? r[k].join(' ') : r[k] ?? '', onChange: e => setR({ ...r, [k]: k === 'acts' ? e.target.value.split(/[\s,]+/).filter(Boolean) : num ? (e.target.value === '' ? null : +e.target.value) : e.target.value, ...(k === 'acts' ? { actsShown: undefined } : {}) }) });
  const save = () => { if (err) return; setReg(ctx, orig ? st.register.map(x => (x.id === id ? r : x)) : [...st.register, r]); onClose(); };
  return (
    <div className="panel" style={{ padding: '8px 14px 10px 14px' }} data-testid="risk-editor">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}><span className="lbl">{orig ? 'Edit ' + r.id : 'New risk ' + r.id}</span><div style={{ flexGrow: 1 }} />
        {orig ? <button type="button" className="btn cream ghost sm" onClick={() => { setReg(ctx, st.register.filter(x => x.id !== id)); onClose(); }}>Remove</button> : null}
        <button type="button" className="btn cream sm" onClick={onClose}>Cancel</button><button type="button" className="btn ink sm" disabled={!!err} onClick={save}>Save</button></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <L l="Risk event" w={260}><input className="cell" {...f('title')} /></L>
        <L l="Mapped activities" w={130}><input className={'cell mono' + (/activity|map it/.test(err) ? ' err' : '')} {...f('acts')} placeholder="A18 A28" /></L>
        <L l="Prob. %" w={56}><input className="cell mono" {...f('prob', 1)} /></L>
        <L l="Post %" w={56}><input className="cell mono" {...f('postProb', 1)} /></L>
        {!r.weather ? ['o', 'ml', 'p'].map(k => <L key={k} l={k.toUpperCase() + ' wd'} w={46}><input className={'cell mono' + (/O ≤ ML/.test(err) ? ' err' : '')} {...f(k, 1)} /></L>) : <L l="Impact" w={120}><span className="mono" style={{ color: '#2F6B4F' }}>weather window</span></L>}
        <L l="Cost idx" w={60}><input className="cell mono" {...f('cost', 1)} /></L>
        <L l="Mitig. cost" w={66}><input className="cell mono" {...f('mitigationCost', 1)} /></L>
        <L l="Owner" w={110}><input className="cell" {...f('owner')} /></L>
        <L l="Due" w={70}><input className="cell mono" {...f('due')} placeholder="dd/mm" /></L>
        <L l="Mitigation" w={240}><input className="cell" {...f('mitigation')} /></L>
      </div>
      {err ? <div className="mono" style={{ marginTop: 6, fontSize: 10, color: '#B23A20' }}>{err}</div> : null}
    </div>
  );
}

function PrePost({ ctx, st }) {
  const p80 = r => (r ? percentiles(r, 0)[80] : null);
  const a = p80(st.result), b = p80(st.resultPost);
  const mit = st.register.filter(r => r.status === 'accepted').reduce((s, r) => s + (+r.mitigationCost || 0), 0);
  const gain = a != null && b != null && st.result.wdIdx ? st.result.wdIdx[a] - st.result.wdIdx[b] : null;
  return (
    <div className="panel" style={{ overflow: 'hidden' }} data-testid="risk-prepost">
      <div className="hd"><span className="lbl">Pre vs post mitigation</span><span className="cap">same seed · P80 of the finish</span><div style={{ flexGrow: 1 }} />
        <button type="button" className="btn cream sm" onClick={() => startRun(ctx, 'pre')}>Run pre</button><button type="button" className="btn ink sm" onClick={() => startRun(ctx, 'post')}>Run post</button></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, padding: '10px 14px' }}>
        <div className="kpi"><span className="lbl">P80 pre</span><span className="v">{a != null ? fmtFinish(ctx.startDate, a, 'd') : '—'}</span><span className="d">{st.result ? <RunStamp ctx={ctx} res={st.result} /> : 'not run'}</span></div>
        <div className="kpi"><span className="lbl">P80 post</span><span className="v">{b != null ? fmtFinish(ctx.startDate, b, 'd') : '—'}{gain != null ? <small>{gain >= 0 ? '−' : '+'}{Math.abs(gain)} wd</small> : null}</span><span className="d">{st.resultPost ? <RunStamp ctx={ctx} res={st.resultPost} /> : 'not run'}</span></div>
        <div className="kpi"><span className="lbl">Mitigation cost</span><span className="v">{fmt1(mit)}<small>index</small></span><span className="d">sum over accepted risks · {ctx.isDemo ? 'demo value' : 'from the register'}</span></div>
      </div>
    </div>
  );
}

export default function Register({ ctx }) {
  const st = riskState(ctx);
  const [editing, setEditing] = useState(null);
  return (
    <div className="rk" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="risk-register-screen">
      <RiskStyle />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gridTemplateRows: 'auto minmax(0, 1fr)', gap: 10, padding: '10px 14px 12px 14px', flexGrow: 1, minHeight: 0 }}>
        <div style={{ gridColumn: '1 / 3', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <PrePost ctx={ctx} st={st} />
          {editing ? <Editor key={editing} ctx={ctx} st={st} id={editing} onClose={() => setEditing(null)} /> : null}
        </div>
        <RegisterPanel ctx={ctx} st={st} edit onEdit={setEditing} />
        <Heatmap ctx={ctx} st={st} />
      </div>
    </div>
  );
}
Register.caption = riskCaption;
Register.tags = riskTags;
