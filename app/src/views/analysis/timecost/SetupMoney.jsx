import React, { useEffect, useMemo, useRef, useState } from 'react';
import { solveCPM, wdBetween } from '../../../engine/engine.js';
import { demoInputs } from '../../../analysis/timecost/demo.js';
import { saveInputs, emptyInputs, readTemplate, applyTemplate, priceProject } from '../../../analysis/timecost/costs.js';
import { baseOf, inputsFor, idxDate, dateIdx, isoDate } from '../../../analysis/timecost/model.js';

// Projects · Setup, contract + money half (Setup.dc.html sections B, C, D and the demo banner). F42.
// Values live in the costs sidecar per project + revision; every save writes audit rows (field, old, new, role, time).

/** "‹set in project setup›" link: opens Projects · Setup with the named field focused. */
export function SetInSetup({ ctx, field, label }) {
  return (
    <button type="button" className="mono" data-testid="set-in-setup" onClick={() => { ctx.setAn('timecost', { focus: field }); ctx.go('projects', 'setup'); }}
      style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', color: '#9A6E12', fontSize: 'inherit', textDecoration: 'underline dotted' }}>
      ‹{label || 'set in project setup'}›
    </button>
  );
}

const MONEY = [
  ['ldRate', 'LD rate · per day', 'LD rate'], ['ldCap', 'LD cap · total', 'LD cap'],
  ['sec:M040', 'Sectional LD · M040 per day', 'sectional LD M040'], ['sec:M050', 'Sectional LD · M050 per day', 'sectional LD M050'],
  ['vesselDayRate', 'Vessel day rate', 'vessel day rate'], ['indirectRateWeek', 'Indirect rate · per week', 'indirect rate'],
  ['weatherAllowance', 'Weather allowance', 'weather allowance'],
];
const numOrNull = (s) => (s === '' || s == null || !isFinite(+s) ? null : +s);
const ROW = 'minmax(0, 1fr) 130px 72px';
const CROW = '50px minmax(0, 1fr) 118px 110px 118px 200px';
const SROW = '50px minmax(0, 1fr) 60px 70px 118px';
const inp = { width: '100%', height: 20, boxSizing: 'border-box', border: '1px solid var(--line)', borderRadius: 4, background: 'var(--card)', color: 'var(--text)', font: '10.5px var(--font-mono)', padding: '0 6px' };

export default function SetupMoney({ ctx }) {
  const base = baseOf(ctx);
  const key = base.projectId + '|' + base.rev;
  const [draft, setDraft] = useState(() => inputsFor(base));
  const [role, setRole] = useState('Planner');
  const [note, setNote] = useState(null);
  const [dirty, setDirty] = useState(false);
  const loaded = useRef(key);
  useEffect(() => { if (loaded.current !== key) { loaded.current = key; setDraft(inputsFor(base)); setDirty(false); } }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const focus = ctx.an.timecost && ctx.an.timecost.focus;
  useEffect(() => { if (focus) { const el = document.getElementById('tc-f-' + focus); if (el) el.focus(); ctx.setAn('timecost', { focus: null }); } }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  const cpm = useMemo(() => solveCPM(base.project), [base.project]);
  const price = useMemo(() => (cpm.ok ? priceProject(base.project, cpm, draft, null) : null), [base.project, cpm, draft]);
  const edit = (fn) => { setDraft(d => fn(structuredClone(d))); setDirty(true); };
  const demoVals = draft.demo;
  const tagCell = (v) => <span><span className="cite">{demoVals ? 'demo value' : v == null ? 'empty' : 'entered'}</span></span>;

  const getMoney = (f) => (f.startsWith('sec:') ? draft.money.sectional?.[f.slice(4)] : draft.money[f]);
  const setMoney = (f, s) => edit(d => {
    const v = f === 'weatherAllowance' ? (s || null) : numOrNull(s);
    if (f.startsWith('sec:')) d.money.sectional = { ...(d.money.sectional || {}), [f.slice(4)]: v }; else d.money[f] = v;
    d.demo = false; return d;
  });
  const save = () => {
    const saved = saveInputs(base.projectId, base.rev, { ...draft, reviewed: role === 'Contract engineer' ? { by: role, when: new Date().toISOString().slice(0, 16) } : draft.reviewed }, { role, note });
    setDraft(saved); setDirty(false); setNote(null);
    ctx.toast && ctx.toast('Setup saved · ' + (saved.audit.length - (draft.audit || []).length) + ' audit rows');
  };
  const onFile = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const r = applyTemplate(draft, readTemplate(new Uint8Array(await f.arrayBuffer())), base.project);
      const n = r.counts;
      setDraft({ ...r.inputs, demo: false }); setDirty(true);
      setNote('Imported cost template · ' + n.Rates + ' rates · ' + n.Spreads + ' spreads · ' + n.LumpSums + ' lump sums · ' + n.WBSEstimate + ' WBS rows · ' + n.Crash_Options + ' crash options');
      ctx.toast && ctx.toast(r.errors.length ? r.errors.length + ' template rows refused: ' + r.errors[0] : 'Cost template read · review and Save');
    } catch (err) { ctx.toast && ctx.toast('Not a cost template: ' + err.message); }
  };
  const fileRef = useRef(null);

  // contract dates + forecast of the main milestone
  const main = (draft.contract || []).find(c => c.main);
  const defCal = base.project.calendars[base.project.defaultCal];
  let foot = null;
  if (main && main.act && cpm.ok && cpm.F[main.act] != null) {
    const F = cpm.F[main.act], ld = dateIdx(base.day0, main.ldDate) + 1;
    const late = F > ld ? wdBetween(defCal, ld, F) : -wdBetween(defCal, F, ld);
    foot = <span>{base.rev} deterministic {main.id} <b className="mono" style={{ fontSize: 11, color: 'var(--text)' }}>{idxDate(base.day0, F, { finish: true })}</b> · {late > 0 ? late + ' wd past' : late === 0 ? 'on' : -late + ' wd before'} the LD date</span>;
  }

  const pct = draft.crashLimitPct ?? 20;
  const remaining = base.project.activities.filter(a => a.status !== 'Complete' && a.kind !== 'LOE' && (a.status === 'Active' ? a.remain : a.dur) > 0);
  const cov = price && price.coverage;

  return (
    <div className="an" style={{ gap: 10, minHeight: 0, overflow: 'auto', display: 'contents' }} data-testid="setup-money">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 8px 7px 14px', border: '1px dashed ' + (base.demo ? '#D9482B' : 'var(--line-2)'), borderRadius: 10, background: base.demo ? '#FBEFE9' : 'var(--card)', flex: 'none', flexWrap: 'wrap', gridArea: 'banner' }}>
        <span className="mono" style={{ fontSize: 10, fontWeight: 600, letterSpacing: '.08em', color: base.demo ? '#B4451F' : 'var(--muted)' }}>{base.demo ? 'DEMO PROJECT' : 'PROJECT SETUP'}</span>
        <span style={{ fontSize: 12, color: base.demo ? '#5C3A2E' : 'var(--muted)' }}>{base.demo ? <>Sample values generated by SchedMate. Real projects start empty and show <b className="mono" style={{ fontSize: 11 }}>‹set in project setup›</b></> : <>{base.projectId} · {base.rev}{draft.inherited ? ' · inputs carried from ' + draft.inherited : ''}</>}</span>
        <div style={{ flexGrow: 1 }} />
        {base.demo
          ? <button className="btn ghost sm" type="button" onClick={() => { setDraft({ ...demoInputs(), audit: draft.audit }); setDirty(true); setNote('Reset to demo values'); }}>Reset to demo values</button>
          : <button className="btn ghost sm" type="button" onClick={() => { setDraft({ ...emptyInputs(), audit: draft.audit }); setDirty(true); setNote('Cleared all inputs'); }}>Clear</button>}
        <button className="btn sm" type="button" onClick={() => {
          const reg = ctx.an.forensics && ctx.an.forensics.register;
          if (reg && reg.length) { edit(d => { d.contract = reg; return d; }); setNote('Imported ' + reg.map(r => r.id).join(' · ') + ' from the contract register'); }
          else if (base.demo) { edit(d => { d.contract = demoInputs().contract; return d; }); setNote('Imported M040 · M050 · M060 · EoT +4 wd'); }
          else ctx.toast && ctx.toast('The contract register has no rows yet · add them in Forensics · EoT register');
        }}>⤓ Import from contract register</button>
        <button className="btn sm" type="button" onClick={() => fileRef.current && fileRef.current.click()} data-testid="tc-import-template">⤓ Cost template</button>
        <input ref={fileRef} type="file" accept=".xlsx" style={{ display: 'none' }} onChange={onFile} />
        <button className="btn primary sm" type="button" onClick={save} disabled={!dirty} data-testid="tc-save">Save</button>
      </div>

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 'none', gridArea: 'b' }}>
        <div className="ph"><span className="lbl">B · Contract dates</span><span className="cap">from the Contract/EoT register · read-only here</span><div style={{ flexGrow: 1 }} /><span className="cite">register · {base.rev}</span></div>
        <div className="tr h" style={{ gridTemplateColumns: CROW }}><span>ID</span><span>Milestone</span><span>Contract date</span><span>EoT</span><span>LD date</span><span>Note</span></div>
        {(draft.contract || []).length === 0 && <div className="tr" style={{ gridTemplateColumns: '1fr', borderBottom: 0 }}><span className="cap">No contract dates · import them from the contract register</span></div>}
        {(draft.contract || []).map((c, i, arr) => (
          <div key={c.id} className="tr" style={{ gridTemplateColumns: CROW, borderBottom: i === arr.length - 1 ? 0 : undefined }}>
            <span className="m">{c.id}</span>
            {c.main ? <b style={{ fontSize: 11.5 }}>{c.name}</b> : <span>{c.name}</span>}
            <span className="m" style={c.contractDate ? null : { color: '#8A8264' }}>{c.contractDate ? isoDate(c.contractDate) + ' 17:00' : 'n/a'}</span>
            {c.timeBarred ? <span><span className="res fail">time-barred</span></span>
              : <span className="m" style={{ color: c.eotWd ? '#2F6B4F' : '#8A8264' }}>{c.eotWd ? '+' + c.eotWd + ' wd awarded' : 'none'}</span>}
            {c.main ? <b className="m" style={{ color: '#B4451F' }}>{isoDate(c.ldDate)} 17:00</b>
              : <span className="m" style={c.ldDate ? null : { color: '#8A8264' }}>{c.ldDate ? isoDate(c.ldDate) + ' 17:00' : 'no change'}</span>}
            <span>{c.note}</span>
          </div>
        ))}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 14px 8px', borderTop: '1px solid #EAE0CC', background: '#F6F0E2', fontSize: 11, color: '#5C6B60' }}>
          {foot || <span>No main milestone linked to an activity</span>}<div style={{ flexGrow: 1 }} /><span className="cap">Risk, Time–Cost and Forensics read these dates</span>
        </div>
      </div>

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 'none', gridArea: 'c' }}>
        <div className="ph"><span className="lbl">C · Money inputs</span><span className="cap">set in Project setup by the planner / contract engineer · demo value on demo projects</span><div style={{ flexGrow: 1 }} />
          {demoVals ? <span className="tag"><span className="dot" style={{ background: '#8A8264' }} />all demo values</span>
            : cov && <span className={'tag ' + (cov.state === 'full' ? 'ok' : cov.state === 'partial' ? 'warn' : 'bad')} data-testid="tc-coverage"><span className="dot" />{cov.state === 'none' ? 'no cost' : cov.state} · driving path {cov.priced}/{cov.of}</span>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 420px) minmax(0, 1fr)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', borderRight: '1px solid #EAE0CC' }}>
            <div className="tr h" style={{ gridTemplateColumns: ROW }}><span>Input</span><span>Value (k)</span><span>Tag</span></div>
            {MONEY.map(([f, label, ph]) => (
              <div key={f} className="tr" style={{ gridTemplateColumns: ROW }}>
                <span>{label}</span>
                <span><input id={'tc-f-' + f} style={inp} type={f === 'weatherAllowance' ? 'text' : 'number'} step="0.1" placeholder={'‹' + ph + '›'} value={getMoney(f) ?? ''} onChange={e => setMoney(f, e.target.value)} /></span>
                {tagCell(getMoney(f))}
              </div>
            ))}
            <div className="tr" style={{ gridTemplateColumns: ROW }}><span>Indirect end milestone</span>
              <span><select id="tc-f-indirectEndMilestone" style={inp} value={draft.indirectEndMilestone || ''} onChange={e => edit(d => { d.indirectEndMilestone = e.target.value || null; d.demo = false; return d; })}>
                <option value="">‹indirect end milestone›</option>
                {base.project.activities.filter(a => a.dur === 0 || (draft.contract || []).some(c => c.act === a.id)).map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}
              </select></span>{tagCell(draft.indirectEndMilestone)}</div>
            <div style={{ padding: '9px 14px 4px', display: 'flex', alignItems: 'center', gap: 8 }}><span className="lbl">Indirect cost split</span><div style={{ flexGrow: 1 }} />
              <input id="tc-f-tdShare" type="number" min="0" max="100" style={{ ...inp, width: 54 }} value={draft.money.tdShare == null ? '' : Math.round(draft.money.tdShare * 100)} placeholder="%" onChange={e => edit(d => { const v = numOrNull(e.target.value); d.money.tdShare = v == null ? null : Math.min(100, Math.max(0, v)) / 100; d.demo = false; return d; })} />
              <span className="cite">{demoVals ? 'demo value' : 'entered'}</span></div>
            {draft.money.tdShare != null ? (
              <div style={{ display: 'flex', height: 18, margin: '0 14px', borderRadius: 4, overflow: 'hidden', fontFamily: "'IBM Plex Mono', monospace", fontSize: 9.5 }}>
                <div style={{ width: draft.money.tdShare * 100 + '%', background: '#14332C', color: '#F2EBDD', display: 'flex', alignItems: 'center', paddingLeft: 7, whiteSpace: 'nowrap' }}>time-dependent {Math.round(draft.money.tdShare * 100)}%</div>
                <div style={{ flexGrow: 1, background: '#EFE6D4', color: '#5C6B60', display: 'flex', alignItems: 'center', paddingLeft: 7, border: '1px solid #E0D6C2', whiteSpace: 'nowrap' }}>fixed {100 - Math.round(draft.money.tdShare * 100)}%</div>
              </div>) : <div className="cap mono" style={{ margin: '0 14px', fontSize: 10.5 }}>‹set in project setup›</div>}
            <div style={{ padding: '5px 14px 8px', fontSize: 10.5, color: '#8A8264' }}>Time-dependent cost scales with each day of prolongation; fixed cost does not.</div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 14px', borderBottom: '1px solid #E0D6C2' }}><span className="lbl">Crash limit</span>
              <input id="tc-f-crashLimitPct" type="number" min="0" max="100" style={{ ...inp, width: 54 }} value={pct} onChange={e => edit(d => { d.crashLimitPct = numOrNull(e.target.value) ?? 0; d.demo = false; return d; })} />
              <span className="cap">% of remaining duration · remaining activities at {base.rev}</span></div>
            <div className="tr h" style={{ gridTemplateColumns: SROW }}><span>ID</span><span>Activity</span><span className="n">Rem.</span><span className="n">Crash max</span><span>Cost slope / day</span></div>
            <div style={{ maxHeight: 260, overflow: 'auto' }}>
              {remaining.map(a => {
                const rem = a.status === 'Active' ? a.remain : a.dur, max = Math.floor(rem * pct / 100 + 1e-9), s = draft.activities?.[a.id]?.slope;
                return (
                  <div key={a.id} className="tr" style={{ gridTemplateColumns: SROW }}>
                    <span className="m">{a.id}</span><span>{a.name}</span><span className="n">{rem}d</span>
                    <span className="n" style={max ? null : { color: '#8A8264' }}>{max ? max + 'd' : 'none'}</span>
                    <span><input style={inp} type="number" step="0.1" placeholder={max ? '‹slope ' + a.id + '›' : 'not crashable'} disabled={!max} value={s ?? ''}
                      onChange={e => edit(d => { d.activities = d.activities || {}; d.activities[a.id] = { ...(d.activities[a.id] || {}), slope: numOrNull(e.target.value) }; d.demo = false; return d; })} /></span>
                  </div>);
              })}
            </div>
            <div style={{ padding: '6px 14px 8px', fontSize: 10.5, color: '#8A8264' }}>Only remaining activities are candidates; completed work is never offered. Crash max in whole working days.{(draft.crashOptions || []).length ? ' ' + draft.crashOptions.length + ' crash options from the template override the slope.' : ''}</div>
          </div>
        </div>
      </div>

      <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flex: 'none', gridArea: 'd' }}>
        <div className="ph"><span className="lbl">D · Who and when</span><div style={{ flexGrow: 1 }} />
          <div className="seg">{['Planner', 'Contract engineer'].map(r => <button key={r} type="button" className={'pill' + (role === r ? ' on' : '')} onClick={() => setRole(r)}>{r}</button>)}</div>
          {draft.reviewed ? <span className="tag ok"><span className="dot" />reviewed</span> : <span className="tag warn"><span className="dot" />not reviewed</span>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', rowGap: 5, padding: '9px 14px 8px', fontSize: 11.5 }}>
          <span className="lbl">Entered by</span><b>{draft.entered?.by || '—'}</b>
          <span className="lbl">Reviewed by</span><b>{draft.reviewed?.by || '—'}</b>
          <span className="lbl">Last change</span><span className="mono" style={{ fontSize: 11 }}>{fmtWhen(draft.audit?.[0]?.when)}</span>
        </div>
        <div className="tr h" style={{ gridTemplateColumns: '104px 104px minmax(0, 1fr)' }}><span>When</span><span>Role</span><span>Change</span></div>
        <div style={{ maxHeight: 150, overflow: 'auto' }}>
          {(draft.audit || []).map((r, i) => <div key={i} className="tr" style={{ gridTemplateColumns: '104px 104px minmax(0, 1fr)' }}><span className="m">{fmtWhen(r.when)}</span><span>{r.role === 'Contract engineer' ? 'Contract eng.' : r.role}</span><span title={r.text}>{r.text}</span></div>)}
        </div>
        <div style={{ padding: '6px 14px 8px', fontSize: 11, color: '#8A8264' }}>{dirty ? 'Unsaved changes · Save writes one audit line per changed field as ' + role + '.' : 'Every save writes one audit line: field, old value, new value, role, time.'}</div>
      </div>
    </div>
  );
}
const fmtWhen = (w) => (w ? w.slice(8, 10) + '/' + w.slice(5, 7) + '/' + w.slice(0, 4) + ' ' + w.slice(11, 16) : '—');
