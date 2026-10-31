import React, { useState, useEffect } from 'react';
import { RiskStyle, RunStamp, riskState, download, startRun, fmtFinish, fmt1, regStore } from './common.jsx';
import { riskTags, riskCaption } from './Results.jsx';
import { PROB_BANDS, IMPACT_BANDS, CATEGORIES, cellOf, score, heat, scoreHeat, sortRegister, parseDue, isOverdue, proposeRisks, p6Risks, acceptProposal, validateRisk, registerToCsv, registerFromCsv, registerToXlsx, registerFromXlsx } from '../../../analysis/risk/register.js';
import { DEMO_PROPOSED, DEMO_ACT_MAP } from '../../../analysis/risk/demo.js';
import { docRisks, applyDocRisks, kbFacts } from '../../../agent/docRisks.js';
import { percentiles } from '../../../analysis/risk/sensitivity.js';
import { XLSX_MIME } from '../../../analysis/quality/xlsx.js';
import { tr } from '../../../i18n/index.js';

// Risk · register and 5×5 map (F26). Port of the register + heatmap panels of Exposure.dc.html.
const RG = { gridTemplateColumns: '44px minmax(0, 1fr) 88px 78px 76px 84px 58px 94px 56px 176px 62px', gap: 6 };
const shown = r => (r.actsShown || r.acts || []).join(' ');
// The date overdue is judged against: the data date of what is open (dd/mm/yyyy or ISO), else today.
const asOfOf = ctx => parseDue(ctx.meta && ctx.meta.dataDate) || new Date();
// A chip on the map or a row in the list opens that risk: in the editor on the Register screen, else by going there.
export const openRisk = (ctx, onEdit, id) => { if (onEdit) onEdit(id); else { ctx.setAn('risk', { focus: id, openRisk: id }); ctx.go('risk', 'register'); } };

export function proposals(ctx, st) {
  const done = (ctx.an.risk && ctx.an.risk.decided) || {};
  const list = ctx.isDemo && (!ctx.project || !ctx.an.risk || !ctx.an.risk.result) ? DEMO_PROPOSED.map(p => ({ ...p, actsShown: p.acts, acts: p.acts.map(a => DEMO_ACT_MAP[a] || a) }))
    // ponytail: the knowledge base is parsed from localStorage on every call; cache it if it shows in profiles
    : [...proposeRisks(ctx.project, ctx.cpm, st.result), ...p6Risks(ctx.project, st.register), ...docRisks(kbFacts(), { project: ctx.project, register: st.register }).rows];
  return list.filter(p => !done[p.text]);
}

// into the session and, for a Projects-store version, its 'risk' records (kept across reloads)
function setReg(ctx, register, extra) {
  ctx.setAn('risk', { ...extra, register });
  const rs = regStore(ctx);
  if (rs) try { rs.replace(register); } catch (e) { ctx.toast(tr('risk.register_not_saved', { error: e.message })); }
}

export function RegisterPanel({ ctx, st, edit, onEdit, style }) {
  const cell = ctx.an.risk && ctx.an.risk.cell;
  const acc = st.register.filter(r => r.status !== 'proposed');
  const post = st.mode === 'post', asOf = asOfOf(ctx);
  const rows = sortRegister(cell ? acc.filter(r => cellOf(r, post) === cell) : acc, post); // high (red) first, low (green) last
  const props = proposals(ctx, st);
  const decide = (p, ok) => {
    const decided = { ...((ctx.an.risk && ctx.an.risk.decided) || {}), [p.text]: ok ? 'accepted' : 'rejected' };
    const doc = ok && p.origin === 'document' ? applyDocRisks(st.register, [p], { actIds: new Set(ctx.project.activities.map(a => a.id)) }) : null;
    if (doc && doc.refused.length) return ctx.toast(doc.refused[0].error);
    if (doc) setReg(ctx, doc.register, { decided }); else if (ok) setReg(ctx, acceptProposal(st.register, p).map((r, i, a) => (i === a.length - 1 ? { ...r, actsShown: p.actsShown } : r)), { decided }); else ctx.setAn('risk', { decided });
    ctx.toast(ok ? tr('risk.proposed_risk_accepted_into_the') : tr('risk.proposed_risk_rejected'));
  };
  const importCsv = async e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    let rows;
    try { rows = /\.xlsx$/i.test(f.name) ? registerFromXlsx(await f.arrayBuffer()) : registerFromCsv(await f.text()); } catch (err) { ctx.toast(`Import refused: ${err.message}`); e.target.value = ''; return; }
    const ids = ctx.project ? new Set(ctx.project.activities.map(a => a.id)) : null;
    const bad = rows.map(r => validateRisk(r, ids)).filter(Boolean);
    if (bad.length) ctx.toast(`Import refused: ${bad[0]}${bad.length > 1 ? ` (+${bad.length - 1} more)` : ''}`);
    else { setReg(ctx, rows); ctx.toast(`Imported ${rows.length} risks`); }
    e.target.value = '';
  };
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden', ...style }} data-testid="risk-register">
      <div className="hd" style={{ flexShrink: 0 }}><span className="lbl">{tr('risk.risk_register')}</span><span className="cap">{tr('risk.accepted_proposed_pre_post_mitigation', { length: acc.length, length_: props.length })}</span>
        {cell ? <button type="button" className="tag sm" style={{ cursor: 'pointer' }} onClick={() => ctx.setAn('risk', { cell: null })}>{tr('risk.cell', { cell })}</button> : null}
        <div style={{ flexGrow: 1 }} />
        {edit ? <label className="btn cream ghost sm" style={{ cursor: 'pointer' }}>{tr('risk.import')}<input type="file" accept=".csv,.xlsx,text/csv" data-testid="risk-import" onChange={importCsv} style={{ display: 'none' }} /></label> : null}
        <button className="btn cream ghost sm" type="button" onClick={() => download('risk-register.xlsx', registerToXlsx(st.register), XLSX_MIME)}>{tr('risk.excel')}</button>
        <button className="btn cream ghost sm" type="button" onClick={() => download('risk-register.csv', registerToCsv(st.register))}>{tr('risk.csv')}</button>
        <button className="btn cream sm" type="button" onClick={() => (onEdit ? onEdit('new') : ctx.go('risk', 'register'))}>{tr('risk.risk')}</button></div>
      <div className="th" style={{ ...RG, flexShrink: 0 }}><span className="lbl">ID</span><span className="lbl">{tr('risk.risk_event')}</span><span className="lbl">{tr('risk.rr_category')}</span><span className="lbl">{tr('risk.mapped')}</span><span className="lbl">{tr('risk.prob')}</span><span className="lbl">O/ML/P wd</span><span className="lbl">{tr('risk.cost')}</span><span className="lbl">{tr('risk.owner')}</span><span className="lbl">{tr('risk.due')}</span><span className="lbl">{tr('risk.mitigation')}</span><span className="lbl">{tr('risk.score')}</span></div>
      <div style={{ overflow: 'auto', flex: '1 1 0', minHeight: 112 }}>
        {rows.map(r => {
          const s0 = score(r), s1 = score(r, true), od = isOverdue(r, asOf);
          return <div key={r.id} className={'tr' + (onEdit ? ' click' : '')} data-testid={'risk-row-' + r.id} title={[r.source && tr('risk.rr_source') + ': ' + r.source, r.description].filter(Boolean).join(' · ') || undefined} style={{ ...RG, height: 22, ...(ctx.an.risk && ctx.an.risk.focus === r.id ? { background: '#F3EAD8' } : {}) }} onClick={onEdit ? () => onEdit(r.id) : undefined}>
            <b className="mono">{r.id}</b><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</span><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--muted)' }}>{r.category || '—'}</span><span className="mono" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shown(r)}</span>
            <span className="mono">{r.prob}→{r.postProb ?? r.prob}%</span>
            <span className="mono">{r.weather || r.ml == null ? <span style={{ color: 'var(--ok-ink)' }}>{tr('risk.weather_win')}</span> : `${r.o} / ${r.ml} / ${r.p}`}</span>
            <span className="mono" style={{ color: 'var(--warn-ink)' }}>{r.cost && !ctx.isDemo ? fmt1(r.cost) : '‹est.›'}</span>
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.owner || '—'}</span><span className="mono" data-testid={od ? 'risk-overdue' : undefined} title={od ? tr('risk.rr_overdue') : undefined} style={od ? { color: 'var(--bad-ink)', fontWeight: 700 } : {}}>{r.due || '—'}{od ? ' !' : ''}</span>
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--muted)' }}>{r.mitigation || '—'}</span>
            <span className="mono"><b style={{ background: scoreHeat(s0), padding: '0 4px', borderRadius: 3 }}>{s0}</b> → <b style={{ background: scoreHeat(s1), padding: '0 4px', borderRadius: 3 }}>{s1}</b></span></div>;
        })}
        {!rows.length ? <div className="cap" style={{ padding: '8px 14px' }}>{cell ? tr('risk.no_accepted_risk_in_this_cell') : tr('risk.no_accepted_risks_yet_add_one_or_accept')}</div> : null}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px 5px 14px', flexShrink: 0 }}><span className="lbl" style={{ color: 'var(--warn-ink)' }}>{tr('risk.proposed_from_schedule_analysis')}</span><span className="cap">{tr('risk.not_in_the_register_or_the_simulation')}</span></div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '0px 14px 10px 14px', overflow: 'auto', flex: '0 1 auto', maxHeight: 230, minHeight: 36 }} data-testid="risk-proposed">
        {props.map(p => <div key={p.id + p.text} style={{ display: 'grid', gridTemplateColumns: '44px 150px minmax(0, 1fr) 110px auto', gap: 8, alignItems: 'center', height: 28, padding: '0px 6px 0px 10px', border: '1px dashed #D9B868', borderRadius: 7, background: 'var(--panel)', fontSize: 11 }}>
          <b className="mono" style={{ color: 'var(--warn-ink)' }}>{p.id}</b><span className="tag sm">{p.kind}</span><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={p.text}>{p.text}</span><span className="mono" style={{ color: 'var(--muted)' }}>{shown(p)}</span>
          <div style={{ display: 'flex', gap: 4 }}><button className="btn primary sm" type="button" style={{ height: 22, boxShadow: 'none' }} onClick={() => decide(p, true)}>{tr('risk.accept')}</button>{onEdit && p.state !== 'update' ? <button className="btn cream sm" type="button" style={{ height: 22 }} onClick={() => onEdit({ proposal: p })}>{tr('risk.edit_then_accept')}</button> : null}<button className="btn cream ghost sm" type="button" style={{ height: 22 }} onClick={() => decide(p, false)}>{tr('risk.reject')}</button></div></div>)}
        {!props.length ? <div className="cap">{tr('risk.no_open_proposals')}</div> : null}
      </div>
    </div>
  );
}

export function Heatmap({ ctx, st, onEdit }) {
  const post = !!(ctx.an.risk && ctx.an.risk.heatPost);
  const cell = ctx.an.risk && ctx.an.risk.cell;
  const acc = st.register.filter(r => r.status === 'accepted');
  const by = {};
  for (const r of sortRegister(acc, post)) (by[cellOf(r, post)] = by[cellOf(r, post)] || []).push(r.id);
  const nProp = proposals(ctx, st).length;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="risk-heatmap">
      <div className="hd"><span className="lbl">{tr('risk.probability_impact')}</span><span className="cap">{tr('risk.5_5_accepted_risks')}</span><div style={{ flexGrow: 1 }} />
        <div className="seg cream"><button type="button" className={post ? '' : 'on'} onClick={() => ctx.setAn('risk', { heatPost: false })}>{tr('risk.pre')}</button><button type="button" className={post ? 'on' : ''} onClick={() => ctx.setAn('risk', { heatPost: true })}>{tr('risk.post')}</button></div></div>
      <div style={{ padding: '10px 14px 0px 10px', display: 'grid', gridTemplateColumns: '30px repeat(5, minmax(0, 1fr))', gridAutoRows: 40, gap: 3 }}>
        {[4, 3, 2, 1, 0].map(pb => <React.Fragment key={pb}>
          <span className="lbl" style={{ display: 'grid', placeItems: 'center' }}>{PROB_BANDS[pb]}</span>
          {[0, 1, 2, 3, 4].map(ib => {
            const k = `${PROB_BANDS[pb]}:${ib}`, ids = by[k] || [];
            return <div key={ib} className={ids.length ? 'click' : ''} role={ids.length ? 'button' : undefined} title={ids.length ? tr('risk.filter_the_register_to_this_cell') : undefined}
              onClick={ids.length ? () => ctx.setAn('risk', { cell: cell === k ? null : k }) : undefined}
              style={{ background: heat(pb, ib), borderRadius: 4, display: 'flex', flexWrap: 'wrap', alignContent: 'center', justifyContent: 'center', gap: 2, ...(cell === k ? { boxShadow: 'inset 0 0 0 2px #14332C' } : {}) }}>
              {ids.map(id => <button key={id} type="button" className="mono" data-testid={'risk-chip-' + id} title={tr('risk.rr_open_risk', { id })} onClick={e => { e.stopPropagation(); openRisk(ctx, onEdit, id); }} style={{ fontSize: 9.5, fontWeight: 600, padding: '1px 4px', borderRadius: 3, background: 'var(--panel)', border: '1px solid transparent', cursor: 'pointer', color: 'inherit' }}>{id}</button>)}</div>;
          })}
        </React.Fragment>)}
      </div>
      <div style={{ padding: '4px 14px 0px 10px', display: 'grid', gridTemplateColumns: '30px repeat(5, minmax(0, 1fr))', gap: 3 }} className="mono"><span style={{ fontSize: 8.5, color: 'var(--muted)', textAlign: 'center' }}>P↑</span>{IMPACT_BANDS.map(b => <span key={b} style={{ fontSize: 9, color: 'var(--muted)', textAlign: 'center' }}>{b}</span>)}</div>
      <div className="mono" style={{ padding: '2px 14px 0px 44px', fontSize: 9, color: 'var(--muted)', textAlign: 'center' }}>{tr('risk.impact_most_likely_wd')}</div>
      <div style={{ flexGrow: 1 }} />
      <div style={{ margin: '0px 14px 12px 14px', padding: '6px 10px', border: '1px dashed #D9B868', borderRadius: 7, fontSize: 10.5, lineHeight: 1.45, color: '#5C6B60' }}>{tr('risk.proposed_risk_stay_off_the_map_until', { nProp, v1: nProp === 1 ? '' : 's' })}</div>
    </div>
  );
}

const L = ({ l, children, w }) => <label style={{ display: 'flex', flexDirection: 'column', gap: 2, width: w, fontSize: 11 }}><span className="lbl">{l}</span>{children}</label>;
const BLANK = { title: '', category: '', source: 'manual', description: '', acts: [], prob: 30, postProb: 30, o: 1, ml: 3, p: 6, cost: 0, mitigationCost: 0, owner: '', due: '', mitigation: '', status: 'accepted' };
// id: a register id, 'new', or { proposal } for Edit then accept (the proposal enters the register on Save only).
function Editor({ ctx, st, id, onClose }) {
  const prop = id && id.proposal;
  const orig = id === 'new' || prop ? null : st.register.find(r => r.id === id);
  const next = 'R-' + String(Math.max(0, ...st.register.map(r => +String(r.id).replace(/\D/g, '') || 0)) + 1).padStart(2, '0');
  const [r, setR] = useState(orig ? { ...orig } : prop ? { ...acceptProposal(st.register, prop).pop(), actsShown: prop.actsShown } : { ...BLANK, id: next });
  const ids = ctx.project ? new Set(ctx.project.activities.map(a => a.id)) : null;
  const err = validateRisk(r, ids);
  const f = (k, num) => ({ value: Array.isArray(r[k]) ? r[k].join(' ') : (typeof r[k] === 'number' && !Number.isFinite(r[k])) || r[k] == null ? '' : r[k], onChange: e => setR({ ...r, [k]: k === 'acts' ? e.target.value.split(/[\s,]+/).filter(Boolean) : num ? (e.target.value === '' || !Number.isFinite(+e.target.value) ? null : +e.target.value) : e.target.value, ...(k === 'acts' ? { actsShown: undefined } : {}) }) });
  const save = () => {
    if (err) return;
    const register = orig ? st.register.map(x => (x.id === id ? r : x)) : [...st.register, r];
    if (prop) { setReg(ctx, register, { decided: { ...((ctx.an.risk && ctx.an.risk.decided) || {}), [prop.text]: 'accepted' } }); ctx.toast(tr('risk.proposed_risk_accepted_into_the')); } else setReg(ctx, register);
    onClose();
  };
  return (
    <div className="panel" style={{ padding: '8px 14px 10px 14px' }} data-testid="risk-editor">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}><span className="lbl">{orig ? tr('risk.edit_2', { id: r.id }) : tr('risk.new_risk', { id: r.id })}</span><div style={{ flexGrow: 1 }} />
        {orig ? <button type="button" className="btn cream ghost sm" onClick={() => { setReg(ctx, st.register.filter(x => x.id !== id)); onClose(); }}>{tr('risk.remove')}</button> : null}
        <button type="button" className="btn cream sm" onClick={onClose}>{tr('risk.cancel')}</button><button type="button" className="btn ink sm" disabled={!!err} onClick={save}>{tr('risk.save')}</button></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <L l={tr('risk.risk_event')} w={260}><input className="cell" {...f('title')} /></L>
        <L l={tr('risk.rr_category')} w={130}><input className="cell" list="risk-categories" {...f('category')} /><datalist id="risk-categories">{CATEGORIES.map(c => <option key={c} value={c} />)}</datalist></L>
        <L l={tr('risk.rr_description')} w={400}><input className="cell" data-testid="risk-description" {...f('description')} placeholder={tr('risk.rr_description_hint')} /></L>
        {r.source ? <L l={tr('risk.rr_source')} w={130}><span className="mono" style={{ fontSize: 10.5, lineHeight: '22px' }}>{r.source}</span></L> : null}
        <L l={tr('risk.mapped_activities')} w={130}><input className={'cell mono' + (/activity|map it/.test(err) ? ' err' : '')} {...f('acts')} placeholder="A18 A28" /></L>
        <L l={tr('risk.prob_2')} w={56}><input className="cell mono" {...f('prob', 1)} /></L>
        <L l={tr('risk.post_2')} w={56}><input className="cell mono" {...f('postProb', 1)} /></L>
        {!r.weather ? ['o', 'ml', 'p'].map(k => <L key={k} l={k.toUpperCase() + ' wd'} w={46}><input className={'cell mono' + (/O ≤ ML/.test(err) ? ' err' : '')} {...f(k, 1)} /></L>) : <L l={tr('risk.impact')} w={120}><span className="mono" style={{ color: 'var(--ok-ink)' }}>{tr('risk.weather_window_2')}</span></L>}
        <L l={tr('risk.cost_idx')} w={60}><input className="cell mono" {...f('cost', 1)} /></L>
        <L l={tr('risk.mitig_cost')} w={66}><input className="cell mono" {...f('mitigationCost', 1)} /></L>
        <L l={tr('risk.owner')} w={110}><input className="cell" {...f('owner')} /></L>
        <L l={tr('risk.due')} w={90}><input className="cell mono" {...f('due')} placeholder={tr('risk.dd_mm')} /></L>
        <L l={tr('risk.mitigation')} w={240}><input className="cell" {...f('mitigation')} /></L>
      </div>
      {err ? <div className="mono" style={{ marginTop: 6, fontSize: 10, color: 'var(--bad-ink)' }}>{err}</div> : null}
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
      <div className="hd"><span className="lbl">{tr('risk.pre_vs_post_mitigation')}</span><span className="cap">{tr('risk.same_seed_p80_of_the_finish')}</span><div style={{ flexGrow: 1 }} />
        <button type="button" className="btn cream sm" onClick={() => startRun(ctx, 'pre')}>{tr('risk.run_pre')}</button><button type="button" className="btn ink sm" onClick={() => startRun(ctx, 'post')}>{tr('risk.run_post')}</button></div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, padding: '10px 14px' }}>
        <div className="kpi"><span className="lbl">{tr('risk.p80_pre')}</span><span className="v">{a != null ? fmtFinish(ctx.startDate, a, 'd') : '—'}</span><span className="d">{st.result ? <RunStamp ctx={ctx} res={st.result} /> : tr('risk.not_run')}</span></div>
        <div className="kpi"><span className="lbl">{tr('risk.p80_post')}</span><span className="v">{b != null ? fmtFinish(ctx.startDate, b, 'd') : '—'}{gain != null ? <small>{gain >= 0 ? '−' : '+'}{Math.abs(gain)} wd</small> : null}</span><span className="d">{st.resultPost ? <RunStamp ctx={ctx} res={st.resultPost} /> : tr('risk.not_run')}</span></div>
        <div className="kpi"><span className="lbl">{tr('risk.mitigation_cost')}</span><span className="v">{fmt1(mit)}<small>{tr('risk.index')}</small></span><span className="d">{tr('risk.sum_over_accepted_risks', { v0: ctx.isDemo ? tr('risk.demo_value') : tr('risk.from_the_register') })}</span></div>
      </div>
    </div>
  );
}

export default function Register({ ctx }) {
  const st = riskState(ctx);
  const want = ctx.an.risk && ctx.an.risk.openRisk; // set by a chip clicked on another screen
  const [editing, setEditing] = useState(want && st.register.some(r => r.id === want) ? want : null);
  useEffect(() => { if (want) ctx.setAn('risk', { openRisk: null }); }, []);
  return (
    <div className="rk" style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="risk-register-screen">
      <RiskStyle />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gridTemplateRows: 'auto minmax(0, 1fr)', gap: 10, padding: '10px 14px 12px 14px', flexGrow: 1, minHeight: 0 }}>
        <div style={{ gridColumn: '1 / 3', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <PrePost ctx={ctx} st={st} />
          {editing ? <Editor key={editing.proposal ? 'prop:' + editing.proposal.text : editing} ctx={ctx} st={st} id={editing} onClose={() => setEditing(null)} /> : null}
        </div>
        <RegisterPanel ctx={ctx} st={st} edit onEdit={setEditing} />
        <Heatmap ctx={ctx} st={st} onEdit={setEditing} />
      </div>
    </div>
  );
}
Register.caption = riskCaption;
Register.tags = riskTags;
