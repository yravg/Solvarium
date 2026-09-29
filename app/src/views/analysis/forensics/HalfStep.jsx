import React, { useMemo, useState } from 'react';
import './forensics.css';
import { fxCaption } from './Compare.jsx';
import { useWindows, HalfStepPanel } from './Windows.jsx';
import { MIP_HALFSTEP, PLAN_KINDS, planChanges, halfStepMd, halfStepRecord, halfStepRecordMd, saveHalfStep, loadHalfSteps } from '../../../analysis/forensics/halfStep.js';
import { sgn } from '../../../analysis/forensics/rev.js';
import { WINDOWS, HALFSTEP_CHANGES, HALFSTEP_PAST } from '../../../analysis/forensics/demo.js';
import { download } from '../../../analysis/forensics/xlsx.js';
import { createStore } from '../../../projects/store.js';
import { tr } from '../../../i18n/index.js';

// Half-step sub-tab: the Windows artboard's half-step panel, with the split for every window beside it.
const G = '48px minmax(0,1fr) 56px 56px 56px';
const PG = '78px 110px minmax(0,1fr) 92px 72px 72px';

// T-33-01 · plan edits between the Half-step schedule and Current: what the revision effect is made of
function PlanChanges({ pc, A, B, onMd, onSave }) {
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="fx-halfstep-changes">
      <div className="ph"><span className="lbl">{tr('forensics.plan_changes')}</span><span className="cap">{tr('forensics.plan_changes_cap', { A, B, n: pc.changes.length })}</span><div style={{ flexGrow: 1 }} />
        {PLAN_KINDS.filter(k => pc.counts[k]).map(k => <span key={k} className="tag sm">{tr('forensics.plan_kind_' + k)} {pc.counts[k]}</span>)}
        <button className="btn ghost sm" type="button" disabled={!onMd} onClick={onMd} data-testid="fx-halfstep-md">{tr('forensics.save_md')}</button>
        <button className="btn ink sm" type="button" disabled={!onSave} onClick={onSave} data-testid="fx-halfstep-save">{tr('forensics.past_save')}</button></div>
      {!pc.changes.length ? <div className="foot">{tr('forensics.plan_changes_none')}</div> : <>
        <div className="r h" style={{ gridTemplateColumns: PG }}><span>{tr('forensics.plan_change_kind')}</span><span>ID</span><span>{tr('forensics.activity')}</span><span>{tr('forensics.plan_change_field')}</span><span>A*</span><span>{B}</span></div>
        <div style={{ overflow: 'auto', maxHeight: 260 }}>
          {pc.changes.map((c, j) => <div key={j} className="r" style={{ gridTemplateColumns: PG }}><span className="tag sm">{tr('forensics.plan_kind_' + c.kind)}</span><span className="mono">{c.id}</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.item}</span><span>{c.field}</span><span className="num">{c.a}</span><span className="num">{c.b}</span></div>)}
        </div></>}
    </div>
  );
}
// T-33-02 · Past analyses: saved half-step records of the open version, newest first; click one to reopen it
const mdName = (A, B) => ('halfstep-' + A + '-' + B).replace(/[^\w-]+/g, '_') + '.md';
const PPG = '112px minmax(0,1fr) 52px 52px 52px 60px';
function versionStore(ctx) {
  try { const s = createStore({ E: ctx.E, fetchText: async () => '' }), ss = s.session(); return ss && ss.cutoff_id ? { s, cid: ss.cutoff_id } : null; } catch { return null; }
}
function PastAnalyses({ list, open, setOpen }) {
  const r = list.find(x => x.id === open);
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="fx-halfstep-past">
      <div className="ph"><span className="lbl">{tr('forensics.past_analyses')}</span><span className="cap">{tr('forensics.past_analyses_cap', { n: list.length })}</span></div>
      {!list.length ? <div className="foot">{tr('forensics.past_analyses_none')}</div> : <>
        <div className="r h" style={{ gridTemplateColumns: PPG }}><span>{tr('forensics.past_saved')}</span><span>{tr('forensics.updates')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.progress')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.revision')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.total')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.plan_changes')}</span></div>
        <div style={{ overflow: 'auto', maxHeight: 220 }}>
          {list.map(x => <div key={x.id} className="r click" onClick={() => setOpen(x.id === open ? null : x.id)} style={{ gridTemplateColumns: PPG, background: x.id === open ? '#EFE6D4' : undefined, fontWeight: x.id === open ? 600 : undefined }}>
            <span className="num">{x.at.slice(0, 16).replace('T', ' ')}</span><span>{x.baseline.label} → {x.current.label}</span>
            <span className="num" style={{ textAlign: 'right', color: '#9A6B12' }}>{sgn(x.finish && x.finish.progress)}</span><span className="num up" style={{ textAlign: 'right' }}>{sgn(x.finish && x.finish.revision)}</span>
            <span className="num" style={{ textAlign: 'right', fontWeight: 600 }}>{sgn(x.finish && x.finish.total)}</span><span className="num" style={{ textAlign: 'right' }}>{x.changes.length}</span></div>)}
        </div></>}
      {r ? <div className="r" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'baseline', padding: '6px 10px', borderTop: '1px solid #E6DCC8' }} data-testid="fx-halfstep-past-open">
        <span className="lbl">{r.baseline.label} ({r.baseline.dataDate}) → {r.current.label} ({r.current.dataDate})</span>
        {r.finish ? <span className="mono" style={{ fontSize: 10.5 }}>{r.finish.id} {r.finish.a} · A* {r.finish.s} · {r.finish.b} · {sgn(r.finish.progress)} + {sgn(r.finish.revision)} = {sgn(r.finish.total)} wd</span> : null}
        <div style={{ flexGrow: 1 }} />
        <button className="btn ghost sm" type="button" onClick={() => download(mdName(r.baseline.label, r.current.label), halfStepRecordMd(r), 'text/markdown')} data-testid="fx-halfstep-past-md">{tr('forensics.save_md')}</button>
      </div> : null}
    </div>
  );
}

export default function HalfStep({ ctx }) {
  const [sel, setSel] = useState(null);
  const { revs, loading, data, i, cur } = useWindows(ctx, sel);
  const vs = useMemo(() => (ctx.isDemo ? null : versionStore(ctx)), [ctx.isDemo]);
  const [past, setPast] = useState(() => (ctx.isDemo ? HALFSTEP_PAST : vs ? loadHalfSteps(vs.s, vs.cid) : []));
  const [open, setOpen] = useState(null);
  const pc = useMemo(() => (ctx.isDemo ? HALFSTEP_CHANGES : cur ? (() => { try { return planChanges(cur.hs.A, cur.hs.B, cur.hs.S); } catch { return null; } })() : null), [ctx.isDemo, cur]);
  if (!ctx.isDemo && loading) return <div className="fx"><div className="panel" style={{ padding: 14 }}><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;
  const wins = ctx.isDemo ? WINDOWS : data ? data.wins.map(w => ({ label: w.label, pair: w.A.label + ' → ' + w.B.label, P: w.P, R: w.R, dF: w.dF })) : [];
  const on = ctx.isDemo ? wins.length - 1 : i;
  return (
    <div className="fx" data-testid="fx-halfstep">
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 520px', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden', alignSelf: 'start' }}>
          <div className="ph"><span className="lbl">{tr('forensics.split_per_window')}</span><span className="tag sm ink">{MIP_HALFSTEP}</span><span className="cap">{tr('forensics.finish_movement_working_days_click_a')}</span></div>
          <div className="r h" style={{ gridTemplateColumns: G }}><span>{tr('forensics.window')}</span><span>{tr('forensics.updates')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.progress')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.revision')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.total')}</span></div>
          {wins.map((w, k) => (
            <div key={w.label} className={'r' + (ctx.isDemo ? '' : ' click')} onClick={() => !ctx.isDemo && setSel(k)} style={{ gridTemplateColumns: G, background: k === on ? '#EFE6D4' : undefined, fontWeight: k === on ? 600 : undefined }}>
              <span className="num">{w.label}</span><span>{w.pair}</span>
              <span className="num" style={{ textAlign: 'right', color: '#9A6B12' }}>{sgn(w.P)}</span><span className="num up" style={{ textAlign: 'right' }}>{sgn(w.R)}</span><span className="num" style={{ textAlign: 'right', fontWeight: 600 }}>{sgn(w.dF)}</span>
            </div>
          ))}
          {!wins.length ? <div className="foot">{tr('forensics.save_at_least_two_versions_of_this')}</div> : null}
          <div className="foot"><span>{tr('forensics.progress_revision_total_wd', { v0: sgn(wins.reduce((s, w) => s + (w.P || 0), 0)), v1: sgn(wins.reduce((s, w) => s + (w.R || 0), 0)), v2: sgn(wins.reduce((s, w) => s + (w.dF || 0), 0)) })}</span></div>
        </div>
        <HalfStepPanel ctx={ctx} cur={cur} revs={revs} />
      </div>
      {pc ? <PlanChanges pc={pc} A={ctx.isDemo ? 'rev 06' : cur.hs.A.label} B={ctx.isDemo ? 'rev 07' : cur.hs.B.label}
        onMd={ctx.isDemo ? null : () => download(mdName(cur.hs.A.label, cur.hs.B.label), halfStepMd(cur.hs, pc), 'text/markdown')}
        onSave={ctx.isDemo || !vs ? null : () => {
          try { const row = saveHalfStep(vs.s, vs.cid, halfStepRecord(cur.hs, pc, { currentCid: vs.cid })); setPast(loadHalfSteps(vs.s, vs.cid)); setOpen(row.id); }
          catch (e) { if (ctx.toast) ctx.toast(tr('forensics.past_save_failed', { msg: e.message || String(e) })); }
        }} /> : null}
      <PastAnalyses list={past} open={open} setOpen={setOpen} />
    </div>
  );
}
HalfStep.caption = fxCaption;
