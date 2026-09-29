import React, { useMemo, useState } from 'react';
import './forensics.css';
import { fxCaption } from './Compare.jsx';
import { usePrepped, projectKey } from './useRevisions.js';
import { ldDate, claimStatus, wdBetweenIso, loadRegister, saveRegister, blankRegister, eotRows } from '../../../analysis/forensics/eot.js';
import { writeXlsx, download } from '../../../analysis/forensics/xlsx.js';
import { dmy, dm, fin, wdDiff, finishIso, milestoneIds } from '../../../analysis/forensics/rev.js';
import { EOT_REGISTER } from '../../../analysis/forensics/demo.js';

const G = 'minmax(0,1fr) 76px 70px 72px 50px 80px';
const statusTag = (c) => { const s = claimStatus(c); return <span className={'tag sm ' + (s === 'in time' ? 'ok' : 'bad')}>{s}</span>; };

// forecast finish of each linked milestone in the latest revision
function forecasts(reg, last) {
  const out = {};
  if (last) for (const m of reg.milestones) if (m.act && last.byId.has(m.act)) out[m.id] = finishIso(last, m.act);
  return out;
}

// Right column of the TIA artboard: the register, the excluded-claim note and the LD date cards. Read-only.
export function EotPanel({ ctx, reg, fc, last, onEdit, onExport }) {
  const ms = reg.milestones;
  const excluded = ms.flatMap(m => (m.claims || []).filter(c => claimStatus(c) !== 'in time').map(c => ({ m, c })));
  const withLd = ms.filter(m => m.claims && m.claims.length).sort((a, b) => (b.ld || '').includes('whole') - (a.ld || '').includes('whole'));
  const past = (m) => { const f = fc[m.id], ld = ldDate(m).iso; return f && ld ? (last ? wdDiff(last, ld, f) : wdBetweenIso(ld, f)) : null; };
  const [main, ...rest] = withLd;
  return (
    <div className="panel t-eot" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
      <div className="ph"><span className="lbl">Contract / EoT register</span><span className="cap">read-only to schedule calculations</span><div style={{ flexGrow: 1 }} />
        <button className="btn sm" type="button" onClick={onEdit}>＋ Claim</button><button className="btn ghost sm" type="button" onClick={onExport}>Export</button>
      </div>
      <div style={{ overflow: 'auto', minHeight: 0, flexShrink: 1 }}>
        <div className="r h" style={{ gridTemplateColumns: G, columnGap: 6, padding: '0 10px', letterSpacing: '.05em' }}><span>Milestone</span><span>Contract date</span><span style={{ textAlign: 'right' }}>EoT claimed</span><span style={{ textAlign: 'right' }}>EoT awarded</span><span>Notice ref</span><span>Time-bar</span></div>
        {ms.map(m => (
          <React.Fragment key={m.id}>
            <div className="r" style={{ gridTemplateColumns: G, columnGap: 6, padding: '0 10px', background: '#F6F0E2', fontWeight: 600 }}><span>{m.id} {m.name}</span><span className="num">{dmy(m.contract)}</span><span /><span /><span /><span className="mono mut" style={{ fontSize: 9.5 }}>{m.ld || ''}</span></div>
            {(m.claims || []).map((c, k) => {
              const bad = claimStatus(c) !== 'in time';
              return (
                <div key={k} className="r" style={{ gridTemplateColumns: G, columnGap: 6, padding: '0 10px', background: bad ? '#FBE9E3' : undefined, boxShadow: bad ? 'inset 3px 0 0 #D9482B' : undefined }}>
                  <span className="num" style={{ paddingLeft: 12 }}>{c.ev}</span><span className="num mut">—</span>
                  <span className={'num' + (bad ? ' mut' : '')} style={{ textAlign: 'right', textDecoration: bad ? 'line-through' : undefined }}>{c.claimed ?? '—'} wd</span>
                  <span className={'num' + (c.awarded == null ? ' mut' : '')} style={{ textAlign: 'right' }}>{bad ? '0 wd' : c.awarded == null ? 'pending' : c.awarded + ' wd'}</span>
                  <span className="num">{c.notice || '—'}</span><span>{statusTag(c)}</span>
                </div>
              );
            })}
          </React.Fragment>
        ))}
        {!ms.length ? <div className="foot">No contract milestones yet. Add them in Forensics → EoT register.</div> : null}
        {excluded.map(({ m, c }, k) => <div key={k} style={{ padding: '6px 12px 0', fontSize: 10.5, color: '#B23A20' }}>{c.ev} · notice {c.notice || '—'}{c.noticeDays != null ? ' served ' + c.noticeDays + ' days after the event, limit ' + c.limitDays + ' days' : ' marked ' + claimStatus(c)} · excluded from the {m.id} LD date.</div>)}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px 12px', flexGrow: 1, minHeight: 0 }}>
        {main ? (() => {
          const l = ldDate(main), p = past(main);
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '10px 12px', border: '1px solid #14332C', borderRadius: 9, background: '#FFFDF6' }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}><span className="lbl">{main.id} · LD date</span><b style={{ fontSize: 20, letterSpacing: '-.3px' }} className="mono">{fin(l.iso)}</b><div style={{ flexGrow: 1 }} /><span className="tag sm">from register</span></div>
              <span className="mono" style={{ fontSize: 11, color: '#3E4B41' }}>= contract {fin(main.contract)} + {l.awarded} wd awarded{l.counted.length ? ' (' + l.counted.map(c => c.ev + ' ' + c.awarded).join(' + ') + ')' : ''}</span>
              {l.excluded.map(c => <span key={c.ev} style={{ fontSize: 11, color: '#B23A20' }}>{c.ev} marked {claimStatus(c)} · LD date unchanged at {dmy(l.iso)}</span>)}
              {l.pending.map(c => <span key={c.ev} style={{ fontSize: 11, color: '#8A8264' }}>{c.ev} pending · not counted until awarded</span>)}
              {fc[main.id] ? <span style={{ fontSize: 11, color: '#3E4B41' }}>{ctx.isDemo ? 'rev 07' : last ? last.label : ''} forecast {fin(fc[main.id])} · <b className={p > 0 ? 'up' : 'dn'}>{p > 0 ? p + ' wd past the LD date' : 'within the LD date'}</b></span> : null}
            </div>
          );
        })() : null}
        {rest.map(m => { const l = ldDate(m), p = past(m); return (
          <div key={m.id} style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '8px 12px', border: '1px solid #E0D6C2', borderRadius: 9, background: '#FFFDF6' }}>
            <span className="lbl">{m.id} · LD date</span><b className="mono" style={{ fontSize: 14 }}>{dmy(l.iso)}</b><span className="mono" style={{ fontSize: 10.5, color: '#8A8264' }}>= {dmy(m.contract)} + {l.awarded} wd</span><div style={{ flexGrow: 1 }} />
            {fc[m.id] ? <span style={{ fontSize: 11, color: p > 0 ? '#B23A20' : '#2F6B4F' }}>forecast {dm(fc[m.id])} · {Math.max(0, p || 0)} wd past</span> : null}
          </div>
        ); })}
        <div style={{ flexGrow: 1 }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '8px 12px', borderRadius: 8, background: '#F6F0E2', fontSize: 10.5, lineHeight: 1.5, color: '#5C6B60' }}>
          <span>Contract dates are typed from the contract, never computed from the schedule. LD date = contract date + EoT awarded; time-barred or non-compliant claims are excluded.</span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Feeds CPLI, Time–Cost and Risk exposure at <span className="mono" style={{ color: '#16261F' }}>‹LD rate›</span><span className="tag sm warn">placeholder rate</span></span>
          <span className="mono" style={{ fontSize: 10, color: '#8A8264' }}>set in Project setup by the planner / contract engineer · demo value on demo projects</span>
        </div>
      </div>
    </div>
  );
}

export function useRegister(ctx) {
  const key = projectKey(ctx);
  const [reg, setReg] = useState(() => (ctx.isDemo ? EOT_REGISTER : loadRegister(key) || blankRegister()));
  const save = (r) => { setReg(r); if (!ctx.isDemo && !saveRegister(key, r)) ctx.toast('Could not save the register in this browser'); };
  return [reg, save];
}
export const exportRegister = (reg, name) => download((name || 'eot-register') + '.xlsx', writeXlsx([{ name: 'EoT register', rows: eotRows(reg) }]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

const EG = '70px minmax(0,1fr) 120px 128px 110px 30px';
const CG = '28px 70px 70px 80px 80px 64px 64px 150px 30px';
export default function EotRegister({ ctx }) {
  const [reg, save] = useRegister(ctx);
  const { revs, loading } = usePrepped(ctx);
  const last = revs[revs.length - 1] || null;
  const fc = useMemo(() => (ctx.isDemo ? EOT_REGISTER.forecast : forecasts(reg, last)), [reg, last, ctx.isDemo]);
  const acts = last ? last.project.activities : [];
  const msIds = last ? new Set(milestoneIds(last)) : new Set();
  const demo = ctx.isDemo;
  const setMs = (i, patch) => save({ ...reg, milestones: reg.milestones.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  const setClaim = (i, j, patch) => setMs(i, { claims: reg.milestones[i].claims.map((c, k) => (k === j ? { ...c, ...patch } : c)) });
  const num = (v) => (v === '' ? null : Number(v));
  if (!demo && loading) return <div className="fx"><div className="panel" style={{ padding: 14 }}><span className="cap">Loading revisions…</span></div></div>;
  return (
    <div className="fx" data-testid="fx-eot">
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 500px', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">Edit register</span><span className="cap">contract milestones and claims · typed from the contract and the notices</span><div style={{ flexGrow: 1 }} />
            {demo ? <span className="tag sm warn">demo · read-only</span> : <button className="btn sm" type="button" onClick={() => save({ ...reg, milestones: [...reg.milestones, { id: 'M' + String((reg.milestones.length + 1) * 10).padStart(3, '0'), name: '', act: '', contract: '', ld: '', claims: [] }] })}>＋ Milestone</button>}
          </div>
          <div style={{ overflow: 'auto', minHeight: 0 }}>
            <div className="r h" style={{ gridTemplateColumns: EG }}><span>ID</span><span>Name</span><span>Schedule activity</span><span>Contract date</span><span>LD type</span><span /></div>
            {reg.milestones.map((m, i) => (
              <React.Fragment key={i}>
                <div className="r" style={{ gridTemplateColumns: EG, height: 30, background: '#F6F0E2' }}>
                  <input className="inp cellin" aria-label="Milestone id" value={m.id} disabled={demo} onChange={e => setMs(i, { id: e.target.value })} />
                  <input className="inp cellin" aria-label="Milestone name" value={m.name} disabled={demo} onChange={e => setMs(i, { name: e.target.value })} />
                  <select className="inp cellin" aria-label="Linked activity" value={m.act} disabled={demo} onChange={e => setMs(i, { act: e.target.value })}>
                    <option value="">— not linked —</option>
                    {acts.filter(a => msIds.has(a.id)).map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}
                    <optgroup label="all activities">{acts.filter(a => !msIds.has(a.id)).map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}</optgroup>
                  </select>
                  <input className="inp cellin" type="date" aria-label="Contract date" value={m.contract} disabled={demo} onChange={e => setMs(i, { contract: e.target.value })} />
                  <input className="inp cellin" aria-label="LD type" value={m.ld || ''} disabled={demo} onChange={e => setMs(i, { ld: e.target.value })} placeholder="whole-works LD" />
                  {demo ? <span /> : <button className="btn ghost sm" type="button" title="Remove milestone" onClick={() => save({ ...reg, milestones: reg.milestones.filter((_, k) => k !== i) })}>×</button>}
                </div>
                <div className="r h" style={{ gridTemplateColumns: CG, height: 20 }}><span /><span>Event</span><span>Claimed wd</span><span>Awarded wd</span><span>Notice</span><span>Notice d</span><span>Limit d</span><span>Status</span><span /></div>
                {(m.claims || []).map((c, j) => (
                  <div key={j} className="r" style={{ gridTemplateColumns: CG, height: 28 }}>
                    <span />
                    <input className="inp cellin" aria-label="Event" value={c.ev} disabled={demo} onChange={e => setClaim(i, j, { ev: e.target.value })} />
                    <input className="inp cellin" type="number" min="0" aria-label="EoT claimed" value={c.claimed ?? ''} disabled={demo} onChange={e => setClaim(i, j, { claimed: num(e.target.value) })} />
                    <input className="inp cellin" type="number" min="0" aria-label="EoT awarded" placeholder="pending" value={c.awarded ?? ''} disabled={demo} onChange={e => setClaim(i, j, { awarded: num(e.target.value) })} />
                    <input className="inp cellin" aria-label="Notice ref" value={c.notice || ''} disabled={demo} onChange={e => setClaim(i, j, { notice: e.target.value })} />
                    <input className="inp cellin" type="number" min="0" aria-label="Notice served after (days)" value={c.noticeDays ?? ''} disabled={demo} onChange={e => setClaim(i, j, { noticeDays: num(e.target.value) })} />
                    <input className="inp cellin" type="number" min="0" aria-label="Time-bar limit (days)" value={c.limitDays ?? ''} disabled={demo} onChange={e => setClaim(i, j, { limitDays: num(e.target.value) })} />
                    <select className="inp cellin" aria-label="Status" value={c.status || ''} disabled={demo} onChange={e => setClaim(i, j, { status: e.target.value || undefined })}>
                      <option value="">{claimStatus({ ...c, status: undefined })} · from dates</option><option value="time-barred">time-barred</option><option value="non-compliant">non-compliant</option>
                    </select>
                    {demo ? <span /> : <button className="btn ghost sm" type="button" title="Remove claim" onClick={() => setMs(i, { claims: m.claims.filter((_, k) => k !== j) })}>×</button>}
                  </div>
                ))}
                {!demo ? <div style={{ padding: '4px 12px 8px' }}><button className="btn ghost sm" type="button" onClick={() => setMs(i, { claims: [...(m.claims || []), { ev: 'EV-' + String((m.claims || []).length + 1).padStart(2, '0'), claimed: null, awarded: null, notice: '' }] })}>＋ Claim on {m.id}</button></div> : null}
              </React.Fragment>
            ))}
            {!reg.milestones.length ? <div className="foot">Add the contract milestones with the dates written in the contract. The schedule never fills this column.</div> : null}
          </div>
        </div>
        <EotPanel ctx={ctx} reg={reg} fc={fc} last={demo ? null : last} onEdit={() => { if (!demo && reg.milestones.length) setMs(reg.milestones.length - 1, { claims: [...(reg.milestones[reg.milestones.length - 1].claims || []), { ev: 'EV-new', claimed: null, awarded: null, notice: '' }] }); }} onExport={() => exportRegister(reg)} />
      </div>
    </div>
  );
}
EotRegister.caption = fxCaption;
