import React, { useMemo, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import './forensics.css';
import { fxCaption } from './Compare.tsx';
import { useWindows, HalfStepPanel } from './Windows.tsx';
import { MIP_HALFSTEP, PLAN_KINDS, halfStep, validatePair, planChanges, halfStepMd, halfStepRecord, halfStepRecordMd, saveHalfStep, loadHalfSteps } from '../../../analysis/forensics/halfStep.ts';
import { sgn } from '../../../analysis/forensics/rev.ts';
import { WINDOWS, HALFSTEP_CHANGES, HALFSTEP_PAST } from '../../../analysis/forensics/demo.ts';
import { download } from '../../../analysis/forensics/xlsx.ts';
import { appStore } from '../../../projects/appStore.ts';
import { tr } from '../../../i18n/index.js';
import NeedVersions from './NeedVersions.tsx';
import { Select } from '../../../design/ui';
import { keyActivate } from '../../../util/keyActivate.ts';

// Half-step sub-tab: the Windows artboard's half-step panel, with the split for every window beside it.
const G = '48px minmax(0,1fr) 56px 56px 56px';
const PG = '78px 110px minmax(0,1fr) 92px 72px 72px';

// T-33-01 · plan edits between the Half-step schedule and Current: what the revision effect is made of
function PlanChanges({ pc, A, B, onMd, onSave }: { pc: Record<string, any>; A: string; B: string; onMd: (() => void) | null; onSave: (() => void) | null }): ReactElement {
  return (
    <div className="panel" data-testid="fx-halfstep-changes">
      <div className="ph"><span className="lbl">{tr('forensics.plan_changes')}</span><span className="cap">{tr('forensics.plan_changes_cap', { A, B, n: pc.changes.length })}</span><div style={{ flexGrow: 1 }} />
        {PLAN_KINDS.filter(k => pc.counts[k]).map(k => <span key={k} className="tag sm">{tr('forensics.plan_kind_' + k)} {pc.counts[k]}</span>)}
        <button className="btn ghost sm" type="button" disabled={!onMd} onClick={onMd || undefined} data-testid="fx-halfstep-md">{tr('forensics.save_md')}</button>
        <button className="btn ink sm" type="button" disabled={!onSave} onClick={onSave || undefined} data-testid="fx-halfstep-save">{tr('forensics.past_save')}</button></div>
      {!pc.changes.length ? <div className="foot">{tr('forensics.plan_changes_none')}</div> : <>
        <div className="r h" style={{ gridTemplateColumns: PG }}><span>{tr('forensics.plan_change_kind')}</span><span>ID</span><span>{tr('forensics.activity')}</span><span>{tr('forensics.plan_change_field')}</span><span>A*</span><span>{B}</span></div>
        <div className="fx-scroll" style={{ maxHeight: 260 }}>
          {pc.changes.map((c: Record<string, any>, j: number) => <div key={j} className="r" style={{ gridTemplateColumns: PG }}><span><span className="tag sm">{tr('forensics.plan_kind_' + c.kind)}</span></span><span>{c.id}</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.item}</span><span>{c.field}</span><span className="num">{c.a}</span><span className="num">{c.b}</span></div>)}
        </div></>}
    </div>
  );
}
// T-33-02 · Past analyses: saved half-step records of the open version, newest first; click one to reopen it
const mdName = (A: string, B: string): string => ('halfstep-' + A + '-' + B).replace(/[^\w-]+/g, '_') + '.md';
const PPG = '112px minmax(0,1fr) 52px 52px 52px 60px';
function versionStore(ctx: Record<string, any>): { s: ReturnType<typeof appStore>; cid: string } | null {
  try { const s = appStore(ctx.E), ss = s.session(); return ss && ss.cutoff_id ? { s, cid: ss.cutoff_id } : null; } catch { return null; }
}
function PastAnalyses({ list, open, setOpen }: { list: Array<Record<string, any>>; open: string | number | null; setOpen: (id: string | number | null) => void }): ReactElement {
  const r = list.find(x => x.id === open);
  return (
    <div className="panel" data-testid="fx-halfstep-past">
      <div className="ph"><span className="lbl">{tr('forensics.past_analyses')}</span><span className="cap">{tr('forensics.past_analyses_cap', { n: list.length })}</span></div>
      {!list.length ? <div className="foot">{tr('forensics.past_analyses_none')}</div> : <>
        <div className="r h" style={{ gridTemplateColumns: PPG }}><span>{tr('forensics.past_saved')}</span><span>{tr('forensics.updates')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.progress')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.revision')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.total')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.plan_changes')}</span></div>
        <div className="fx-scroll" style={{ maxHeight: 220 }}>
          {list.map(x => <div key={x.id} className="r click" onClick={() => setOpen(x.id === open ? null : x.id)} style={{ gridTemplateColumns: PPG, background: x.id === open ? 'var(--card)' : undefined, fontWeight: x.id === open ? 600 : undefined }} role="button" tabIndex={0} onKeyDown={keyActivate(() => setOpen(x.id === open ? null : x.id))}>
            <span className="linkbtn">{x.at.slice(0, 16).replace('T', ' ')}</span><span>{x.baseline.label} → {x.current.label}</span>
            <span className="num" style={{ textAlign: 'right', color: 'var(--warn-ink)' }}>{sgn(x.finish && x.finish.progress)}</span><span className="num up" style={{ textAlign: 'right' }}>{sgn(x.finish && x.finish.revision)}</span>
            <span className="num" style={{ textAlign: 'right', fontWeight: 600 }}>{sgn(x.finish && x.finish.total)}</span><span className="num" style={{ textAlign: 'right' }}>{x.changes.length}</span></div>)}
        </div></>}
      {r ? <div className="r" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'baseline', padding: '6px 10px', borderTop: '1px solid var(--line)' }} data-testid="fx-halfstep-past-open">
        <span className="fx-b">{r.baseline.label} ({r.baseline.dataDate}) → {r.current.label} ({r.current.dataDate})</span>
        {r.finish ? <span className="cap">{r.finish.id} {r.finish.a} · A* {r.finish.s} · {r.finish.b} · {sgn(r.finish.progress)} + {sgn(r.finish.revision)} = {sgn(r.finish.total)} wd</span> : null}
        <div style={{ flexGrow: 1 }} />
        <button className="btn ghost sm" type="button" onClick={() => download(mdName(r.baseline.label, r.current.label), halfStepRecordMd(r as any), 'text/markdown')} data-testid="fx-halfstep-past-md">{tr('forensics.save_md')}</button>
      </div> : null}
    </div>
  );
}

export default function HalfStep({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const [sel, setSel] = useState<number | null>(null);
  const { revs, loading, data, i, cur } = useWindows(ctx, sel) as { revs: any[]; loading: boolean; data: any; i: number; cur: any };
  const vs = useMemo(() => (ctx.isDemo ? null : versionStore(ctx)), [ctx.isDemo]); // eslint-disable-line react-hooks/exhaustive-deps
  const [past, setPast] = useState<Array<Record<string, any>>>(() => (ctx.isDemo ? (HALFSTEP_PAST as unknown as Array<Record<string, any>>) : vs ? loadHalfSteps(vs.s as any, vs.cid) : []));
  const [open, setOpen] = useState<string | number | null>(null);
  // T-33-11 · any Baseline → Current pair of saved updates: Run is enabled only when validatePair passes
  const n = revs.length;
  const [pick, setPick] = useState<[number, number] | null>(null), [ran, setRan] = useState<[number, number] | null>(null);
  const dr: [number, number] = pick || ran || [Math.max(0, n - 2), n - 1];
  const check = useMemo(() => {
    if (ctx.isDemo || n < 2) return null;
    try { return validatePair(revs[dr[0]], revs[dr[1]]); } catch (e) { return { ok: false, errors: [{ code: 'error', msg: e instanceof Error ? e.message : String(e) }] }; }
  }, [ctx.isDemo, revs, dr[0], dr[1], n]); // eslint-disable-line react-hooks/exhaustive-deps
  const custom = useMemo(() => {
    if (ctx.isDemo || !ran || !revs[ran[0]] || !revs[ran[1]]) return null;
    const A = revs[ran[0]], B = revs[ran[1]], acts = data && data.register ? data.register.milestones.map((m: { act?: string }) => m.act).filter(Boolean) : [];
    try { return { w: { label: A.label + ' → ' + B.label, A, B }, hs: halfStep(A as any, B as any, acts.length ? acts : null) }; } catch { return null; }
  }, [ctx.isDemo, ran, revs, data]);
  const shown = custom || cur;
  const errText = (e: Record<string, any>): string => (e.code === 'error' ? String(e.msg || '') : tr('forensics.hs_err_' + String(e.code || '').replace('-', '_'), e));
  const pc = useMemo(() => (ctx.isDemo ? HALFSTEP_CHANGES : shown ? (() => { try { return planChanges(shown.hs.A, shown.hs.B, shown.hs.S); } catch { return null; } })() : null), [ctx.isDemo, shown]);
  if (!ctx.isDemo && loading) return <div className="fx fx-b1"><div className="panel fx-pad"><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;
  const wins = ctx.isDemo ? WINDOWS : data ? data.wins.map((w: Record<string, any>) => ({ label: w.label, pair: w.A.label + ' → ' + w.B.label, P: w.P, R: w.R, dF: w.dF })) : [];
  const on = ctx.isDemo ? wins.length - 1 : i;
  return (
    <div className="fx fx-b1" data-testid="fx-halfstep">
      {!ctx.isDemo && n >= 2 ? (
        <div className="panel fx-pad fx-stack" data-testid="fx-halfstep-pick">
          <div className="fx-row">
            {([0, 1] as const).map(j => (
              <label key={j} className="cap fx-row">{tr(j ? 'forensics.hs_current' : 'forensics.hs_baseline')}
                <Select value={dr[j]} onChange={(e: ChangeEvent<HTMLSelectElement>) => { const x: [number, number] = [dr[0], dr[1]]; x[j] = Number(e.target.value); setPick(x); }} data-testid={'fx-halfstep-' + (j ? 'current' : 'baseline')}>
                  {revs.map((r: Record<string, any>, k: number) => <option key={k} value={k}>{r.label}</option>)}
                </Select></label>))}
            <button className="btn ink sm" type="button" disabled={!check || !check.ok} onClick={() => { setRan(dr); setPick(null); setSel(null); }} data-testid="fx-halfstep-run">{tr('forensics.hs_run')}</button>
            {custom ? <span className="cap">{tr('forensics.hs_showing', { pair: custom.w.label })}</span> : null}
          </div>
          {check && !check.ok ? <div className="fx-err" data-testid="fx-halfstep-invalid">{(check.errors as Array<Record<string, any>>).map(errText).join(' · ')}</div> : null}
        </div>) : null}
      <div className="fx-2col">
        <div className="fx-col">
        <div className="panel">
          <div className="ph"><span className="lbl">{tr('forensics.split_per_window')}</span><span className="tag sm ink">{MIP_HALFSTEP}</span><span className="cap">{tr('forensics.finish_movement_working_days_click_a')}</span></div>
          <div className="r h" style={{ gridTemplateColumns: G }}><span>{tr('forensics.window')}</span><span>{tr('forensics.updates')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.progress')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.revision')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.total')}</span></div>
          {wins.map((w: Record<string, any>, k: number) => (
            <div key={w.label} className={'r' + (ctx.isDemo ? '' : ' click')} onClick={() => { if (!ctx.isDemo) { setSel(k); setRan(null); } }} style={{ gridTemplateColumns: G, background: k === on && !custom ? 'var(--card)' : undefined, fontWeight: k === on && !custom ? 600 : undefined }} role={ctx.isDemo ? undefined : 'button'} tabIndex={ctx.isDemo ? undefined : 0} onKeyDown={keyActivate(() => { if (!ctx.isDemo) { setSel(k); setRan(null); } })}>
              <span className="num">{w.label}</span><span>{w.pair}</span>
              <span className="num" style={{ textAlign: 'right', color: 'var(--warn-ink)' }}>{sgn(w.P)}</span><span className="num up" style={{ textAlign: 'right' }}>{sgn(w.R)}</span><span className="num" style={{ textAlign: 'right', fontWeight: 600 }}>{sgn(w.dF)}</span>
            </div>
          ))}
          {!wins.length ? <NeedVersions ctx={ctx} text={tr('forensics.save_at_least_two_versions_of_this')} revs={revs} /> : null}
          <div className="foot"><span>{tr('forensics.progress_revision_total_wd', { v0: sgn(wins.reduce((s: number, w: Record<string, any>) => s + (w.P || 0), 0)), v1: sgn(wins.reduce((s: number, w: Record<string, any>) => s + (w.R || 0), 0)), v2: sgn(wins.reduce((s: number, w: Record<string, any>) => s + (w.dF || 0), 0)) })}</span></div>
        </div>
      {pc ? <PlanChanges pc={pc} A={ctx.isDemo ? 'rev 06' : shown.hs.A.label} B={ctx.isDemo ? 'rev 07' : shown.hs.B.label}
        onMd={ctx.isDemo ? null : () => download(mdName(shown.hs.A.label, shown.hs.B.label), halfStepMd(shown.hs, pc as any), 'text/markdown')}
        onSave={ctx.isDemo || !vs ? null : () => {
          try { const row = saveHalfStep(vs.s as any, vs.cid, halfStepRecord(shown.hs, pc as any, { baselineCid: shown.w.A.cid ?? null, currentCid: shown.w.B.cid ?? vs.cid })); setPast(loadHalfSteps(vs.s as any, vs.cid)); setOpen(row.id ?? null); }
          catch (e) { if (ctx.toast) ctx.toast(tr('forensics.past_save_failed', { msg: e instanceof Error ? e.message : String(e) })); }
        }} /> : null}
        <PastAnalyses list={past} open={open} setOpen={setOpen} />
        </div>
        <HalfStepPanel ctx={ctx} cur={shown} revs={revs} />
      </div>
    </div>
  );
}
HalfStep.caption = fxCaption;
