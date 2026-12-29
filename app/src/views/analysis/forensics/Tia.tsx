import ForensicsNav from './ForensicsNav.tsx';
import React, { useMemo, useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import './forensics.css';
import { fxCaption } from './Compare.tsx';
import { usePrepped, projectKey, forgetRevisions, tiaStoreFor } from './useRevisions.js';
import { EotPanel, useRegister, exportRegister } from './EotRegister.tsx';
import { withNoticeDefault } from '../../../analysis/forensics/eot.ts';
import { MIP_TIA, PARTIES, impact, tiaRun, updateBefore, tiaPackHtml, tiaReportMd, tiaRows, validateFragnet, resolveId, overlayRows, attachmentOf, ATTACH_MAX } from '../../../analysis/forensics/tia.js';
import { buildClaimsPackData, claimsPackHtml, claimsPackJson } from '../../../analysis/forensics/claimsPack.ts';
import { printHtml } from '../../../analysis/forensics/print.ts';
import { download, rowsCsv } from '../../../analysis/forensics/xlsx.ts';
import { dmy, dm, sgn, wdDiff, finishIso, finishActivity, milestoneIds, addDaysIso } from '../../../analysis/forensics/rev.ts';
import { appStore } from '../../../projects/appStore.ts';
import { TIA_EVENT, TIA_ROWS, TIA_FOOT, EOT_REGISTER } from '../../../analysis/forensics/demo.ts';
import { tr } from '../../../i18n/index.js';
import NeedVersions from './NeedVersions.tsx';
import { Input, Select } from '../../../design/ui';
import DateInput from './DateInput.tsx';
import OverlayBars from './OverlayBars.tsx';

const FA = '64px minmax(0,1fr) 48px 120px 24px';
const LN = 'minmax(0,1fr) 44px 40px 24px', LN_DEMO = 'minmax(0,1fr) 34px 40px';
const RES = '112px minmax(0,1fr) 78px repeat(var(--n), 44px) 52px 164px';
const TAGS: string[] = PARTIES;
const TYPES = ['FS', 'SS', 'FF', 'SF'];

// T-34-03 · split Gantt overlay: each row has the unimpacted bar (upper, outline) over the impacted bar (lower)
function ImpactOverlay({ p, eventIso }: { p: Record<string, any>; eventIso?: string }): ReactElement | null {
  const o = useMemo(() => overlayRows(p), [p]);
  if (!o.rows.length) return null;
  const ev = eventIso ? Math.round((Date.parse(eventIso) - Date.parse(p.base.startDate)) / 864e5) : null;
  return (
    <div className="fx-box" data-testid="fx-tia-overlay">
      <div className="r h" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{tr('forensics.overlay_title')}</span>
        <span className="fx-row"><span><i style={{ display: 'inline-block', width: 12, height: 6, border: '1px solid var(--line-2)', marginRight: 4 }} />{tr('forensics.unimpacted')}</span><span><i style={{ display: 'inline-block', width: 12, height: 6, background: 'var(--bad)', marginRight: 4 }} />{tr('forensics.impacted')}</span><span><i style={{ display: 'inline-block', width: 12, height: 6, background: 'var(--warn)', marginRight: 4 }} />{tr('forensics.fragnet')}</span></span></div>
      <OverlayBars o={o} ev={ev} label={tr('forensics.overlay_title')} evText={eventIso ? tr('forensics.event_line', { date: dm(eventIso) }) : ''} />
      {o.more > 0 ? <div className="foot">{tr('forensics.overlay_more', { n: o.more })}</div> : null}
    </div>);
}

const blankEvent = (n: number, date: string): Record<string, any> => ({ id: 'EV-' + String(n).padStart(2, '0'), title: tr('forensics.new_delay_event'), date, source: '', tag: 'employer', via: '',
  fragnet: { acts: [{ id: 'F-01', name: 'Fragnet activity', dur: 5 }], links: [], ties: [], snet: { act: 'F-01', iso: date } } });

function NodeStrip({ ev, nameOf }: { ev: Record<string, any>; nameOf: (id: string) => string }): ReactElement {
  const f = ev.fragnet, ids = new Set<string>(f.acts.map((a: { id: string }) => a.id));
  const outTies = f.ties.filter((t: { from: string; to: string }) => ids.has(t.from) && !ids.has(t.to)), inTies = f.ties.filter((t: { from: string; to: string }) => !ids.has(t.from) && ids.has(t.to));
  const cols = 1 + f.acts.length + outTies.length;
  const tpl = Array.from({ length: cols }, () => 'minmax(0,1fr)').join(' 16px ');
  return (
    <div style={{ display: 'grid', gridTemplateColumns: tpl, rowGap: 4, alignItems: 'center' }}>
      <div className="node ev"><i>{tr('forensics.event_2', { v0: dmy(ev.date), v1: ev.time ? ' ' + ev.time : '' })}</i><b>{(ev.source || ev.title).split(' · ')[0]}</b><i>{tr('forensics.tag_2', { tag: ev.tag })}</i></div>
      {f.acts.map((a: { id: string; dur: number; name: string }) => (
        <React.Fragment key={a.id}><span className="arr">→</span>
          <div className="node fr"><i>{a.id} · {a.dur} d{f.snet && f.snet.act === a.id ? ' · SNET ' + dm(f.snet.iso) : ''}</i><b>{a.name}</b><i>{tr('forensics.fragnet')}</i></div>
        </React.Fragment>
      ))}
      {outTies.map((t: { to: string; toName?: string }) => (
        <React.Fragment key={'o' + t.to}><span className="arr">→</span>
          <div className="node tie"><i>{tr('forensics.tie_in_2', { to: t.to })}</i><b>{t.toName || nameOf(t.to)}</b><i>{tr('forensics.existing')}</i></div>
        </React.Fragment>
      ))}
      {inTies.map((t: { from: string; to: string; type?: string; lag?: number; fromName?: string }) => {
        const k = f.acts.findIndex((a: { id: string }) => a.id === t.to);
        return (
          <div key={'i' + t.from} className="node tie" style={{ gridColumn: 2 * (k + 1) + 1, flexDirection: 'row', alignItems: 'center', gap: 6, padding: '4px 8px' }}>
            <span className="arr" style={{ flex: '0 0 auto' }}>↑</span><span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><i>{tr('forensics.tie_in_3', { from: t.from, v1: t.type || 'FS', v2: (t.lag || 0) | 0 })}</i><b>{t.fromName || nameOf(t.from)}</b></span>
          </div>
        );
      })}
    </div>
  );
}

export default function Tia({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const demo = !!ctx.isDemo;
  const key = projectKey(ctx as any);
  const { revs, raw, loading } = usePrepped(ctx as any);
  const [reg] = useRegister(ctx);
  // events + saved analyses: records of the open Projects-store version, else this browser's library
  const tia = useMemo(() => tiaStoreFor(ctx as any), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [events, setEvents] = useState<Array<Record<string, any>>>(() => (demo ? [TIA_EVENT as unknown as Record<string, any>] : tia.events()));
  const [cur, setCur] = useState(0);
  const [into, setInto] = useState<number | null>(null);
  const [proposal, setProposal] = useState<Record<string, any> | null>(null);
  const [applied, setApplied] = useState<{ id: string; project: unknown } | null>(null);
  const appliedEvId = applied?.project === ctx.project ? applied?.id : null;
  const [rec, setRec] = useState<Record<string, any> | null>(null);
  const [mode, setMode] = useState<'sequential' | 'single'>('sequential');
  const [msPick, setMsPick] = useState<string[] | null>(() => (demo ? null : tia.milestones()));
  const [lib, setLib] = useState(false);
  const ev = events[cur] || null;
  const last = revs[revs.length - 1] || null;
  const nameOf = (id: string): string => { for (let k = revs.length - 1; k >= 0; k--) if (revs[k].byId.has(id)) return revs[k].byId.get(id).name; return id; };

  const saveEvs = (list: Array<Record<string, any>>): void => { setEvents(list); if (!demo && !tia.saveEvents(list)) ctx.toast(tr('forensics.could_not_save_the_event_library_in')); setProposal(null); };
  const patch = (p: Record<string, unknown>): void => saveEvs(events.map((e, k) => (k === cur ? { ...e, ...p } : e)));
  // TIA-001 · attachments of the event: content kept up to ATTACH_MAX, a larger file by name only
  const attach = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const files = Array.from(e.target.files || []), add: unknown[] = []; e.target.value = '';
    for (const f of files) add.push(attachmentOf(f, f.size > ATTACH_MAX ? null : await new Promise<string | ArrayBuffer | null>(res => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(f); })));
    if (ev) patch({ attachments: [...(ev.attachments || []), ...add] });
  };
  const patchF = (p: Record<string, unknown>): void => { if (ev) patch({ fragnet: { ...ev.fragnet, ...p } }); };
  const intoIdx = ev ? (into != null ? into : updateBefore(revs, ev)) : -1;
  const intoRev = intoIdx >= 0 ? revs[intoIdx] : null;

  // milestones for the days table: register links first, else the latest revision's milestones (at most 3)
  // T-34-04 · the planner's own pick (stored with the events) wins over the automatic three
  const msAll = useMemo<string[]>(() => {
    const r = (reg.milestones || []).map(m => m.act).filter(Boolean);
    return [...new Set([...r, ...(last ? (milestoneIds(last) as string[]).filter(id => id !== finishActivity(last)) : [])])];
  }, [reg, last]);
  const msIds = useMemo<string[]>(() => {
    if (msPick && msPick.length) return msPick;
    const r = (reg.milestones || []).map(m => m.act).filter(Boolean);
    return (r.length ? r : msAll).slice(-3);
  }, [reg, msAll, msPick]);
  const toggleMs = (id: string): void => {
    const next = msIds.includes(id) ? msIds.filter(x => x !== id) : [...msIds, id];
    setMsPick(next);
    if (!tia.saveMilestones(next)) ctx.toast(tr('forensics.tia_ms_not_saved'));
  };
  const run = useMemo<Record<string, any> | null>(() => {
    if (demo || !revs.length || !events.length) return null;
    try { return tiaRun(revs, events, msIds, mode === 'single' ? 'single' : 'sequential', mode === 'single' ? revs.length - 1 : undefined); } catch (e) { return { error: e instanceof Error ? e.message : String(e), rows: [] }; }
  }, [demo, revs, events, msIds, mode]);

  const doInsert = (): void => {
    if (!intoRev) { ctx.toast(tr('forensics.no_update_on_or_before_the_event_date')); return; }
    const v = validateFragnet(intoRev, ev);
    if (!v.ok) { ctx.toast(tr('forensics.fragnet_invalid', { msg: v.errors.map((e: { msg: string }) => e.msg).join(' ') })); return; }
    try { setProposal({ ...impact(intoRev, ev, msIds), ev: ev!.id }); setRec(null); } catch (e) { ctx.toast(tr('forensics.fragnet_could_not_be_scheduled', { message: e instanceof Error ? e.message : String(e) })); }
  };
  // TIA-006 · where time can be recovered on the impacted schedule: duration cuts and the optimiser, loaded on demand; nothing is applied
  const doRecover = async (): Promise<void> => {
    if (!proposal || !ev) return;
    try {
      const R = await import('../../../analysis/forensics/recovery.ts');
      setRec({ ev: ev.id, cuts: R.recoveryPlan(proposal.base, [ev]), opt: await R.recoveryAsync(proposal.base, [ev], { budgetMs: 3000 }) });
    } catch (e) { ctx.toast(tr('forensics.fragnet_could_not_be_scheduled', { message: e instanceof Error ? e.message : String(e) })); }
  };
  const doSave = async (): Promise<void> => {
    if (!proposal || !ev) return;
    const r = proposal.base;
    if (!r.cid) { ctx.toast(tr('forensics.save_the_open_project_as_a_version')); return; }
    try {
      const store = appStore(ctx.E);
      const p = (await store.projects()).find((x: { id: unknown }) => x.id === r.pid);
      const taken = new Set((p ? p.cutoffs : []).map((c: { cutoff_date: string }) => c.cutoff_date));
      let d = addDaysIso(r.cutoff, 1); while (taken.has(d)) d = addDaysIso(d, 1);
      await store.saveVersion(r.cid, { project: proposal.impacted.project, startDate: r.startDate, label: r.label + ' · TIA ' + ev.id, cutoff_date: d, notes: 'tia ' + ev.id + ' · proposal · source ' + r.label + ' unchanged' });
      forgetRevisions(ctx.project);
      ctx.toast(tr('forensics.saved_as_new_revision_tia_unchanged', { label: r.label, id: ev.id }));
    } catch (e) { ctx.toast(tr('forensics.could_not_save', { message: e instanceof Error ? e.message : String(e) })); }
  };
  const saveAnalysis = (): void => {
    try { const a = tia.saveAnalysis(run, { mode, milestones: msIds } as any); ctx.toast(tr('forensics.tia_analysis_saved', { name: a.name, n: tia.analyses().length })); } catch (e) { ctx.toast(tr('forensics.could_not_save', { message: e instanceof Error ? e.message : String(e) })); }
  };
  const doApplyToSchedule = (): void => {
    if (!proposal || !ev || proposal.base.project !== ctx.project || appliedEvId) return;
    const commit = ctx.v && typeof ctx.v.onCommitProject === 'function' ? ctx.v.onCommitProject : null;
    if (!commit) { ctx.toast(tr('forensics.save_the_open_project_as_a_version')); return; }
    const res = commit(proposal.impacted.project, 'TIA ' + ev.id);
    if (res && res.ok === false) { ctx.toast(tr('forensics.could_not_save', { message: res.error || 'commit refused' })); return; }
    forgetRevisions(ctx.project);
    setApplied({ id: ev.id, project: res.project });
    setProposal(null);
    setRec(null);
    ctx.toast(tr('forensics.tia_applied_toast', { id: ev.id }));
  };
  const doUndoApply = (): void => {
    const undoFn = ctx.v && typeof ctx.v.onUndo === 'function' ? ctx.v.onUndo : null;
    if (!undoFn) return;
    undoFn();
    forgetRevisions(ctx.project);
    const id = appliedEvId || (ev ? ev.id : '');
    setApplied(null);
    ctx.toast(tr('forensics.tia_undone_toast', { id }));
  };
  const exportClaimsPack = (fmt: 'html' | 'pdf' | 'json'): void => {
    const r = demo ? { mip: 'MIP 3.7', rows: TIA_ROWS.map((x) => ({ ev: { id: x.ev, title: x.title, date: '2024-08-01', tag: 'employer' }, window: { n: x.w.slice(1, 2), a: x.into, b: x.w.split('→ ')[1] }, into: { label: x.into }, rows: ['M040', 'M050', 'M060'].map((m, k) => ({ id: m, days: x.d[k] })), sum: x.sum, finish: { before: '2024-11-29', after: '2024-12-05', days: x.sum, cd: x.sum } })) } : run;
    const pack = buildClaimsPackData({
      projectName: demo ? 'Riverside · 30 (Demo)' : (ctx.meta?.name || ctx.project?.name || 'Schedule'),
      project: ctx.project,
      revisions: demo ? [] : revs,
      events,
      tiaRun: r,
      register: reg,
    });
    if (fmt === 'json') { download('claims-pack.json', claimsPackJson(pack), 'application/json'); return; }
    const html = claimsPackHtml(pack);
    if (fmt === 'pdf') { if (!printHtml(html)) download('claims-pack.html', html, 'text/html'); return; }
    download('claims-pack.html', html, 'text/html');
  };
  const exportPack = (fmt: 'html' | 'csv' | 'md'): void => {
    const r = demo ? { mip: 'MIP 3.7', rows: TIA_ROWS.map((x) => ({ ev: { id: x.ev, title: x.title }, window: { n: x.w.slice(1, 2), a: x.into, b: x.w.split('→ ')[1] }, into: { label: x.into }, rows: ['M040', 'M050', 'M060'].map((m, k) => ({ id: m, days: x.d[k] })), sum: x.sum, finish: null })) } : run;
    const title = demo ? 'Riverside · 30 · TIA pack (demo data)' : tr('forensics.tia_pack', { name: ctx.meta.name });
    if (fmt === 'csv') { download('tia-impact.csv', rowsCsv(tiaRows(r)), 'text/csv'); return; }
    if (fmt === 'md') { download('tia-impact.md', tiaReportMd(r, title), 'text/markdown'); return; } // AUD2-D4: method, wd + cd, became critical
    download('tia-pack.html', tiaPackHtml(r, title), 'text/html');
  };

  if (!demo && loading) return <div className="fx fx-b1"><div className="panel fx-pad"><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;

  const savedLabels = new Set<string>(raw.filter((r: { tia?: boolean }) => r.tia).map((r: { label: string }) => r.label));
  const resRows: Array<Record<string, any>> = demo ? (TIA_ROWS as unknown as Array<Record<string, any>>) : run ? run.rows.map((x: Record<string, any>) => ({
    w: x.window ? 'W' + x.window.n + ' · ' + x.window.a + ' → ' + x.window.b.replace(/^rev /, '') : '—', ev: x.ev.id, title: x.ev.title + (x.ev.source ? ' · ' + x.ev.source.split(' · ')[0] : ''), into: x.into ? x.into.label : '—',
    d: msIds.map(m => { const c = x.rows.find((r: { id: string }) => r.id === m); return c ? c.days : null; }), fin: x.finish ? x.finish.days : null, sum: x.sum,
    saved: x.into && savedLabels.has(x.into.label + ' · TIA ' + x.ev.id) ? x.into.label + ' · TIA ' + x.ev.id : null, cur: ev && x.ev.id === ev.id, err: x.error,
  })) : [];
  const cols = demo ? ['M040', 'M050', 'M060'] : msIds;
  const observed = demo ? TIA_FOOT.observed : revs.length > 1 ? (() => { const f = finishActivity(last); return revs[0].byId.has(f) ? wdDiff(last, finishIso(revs[0], f), finishIso(last, f)) : null; })() : null;
  const explained = demo ? TIA_FOOT.explained : resRows.length ? resRows[resRows.length - 1].sum : 0;
  const f = ev && ev.fragnet;
  const allActs: Array<{ id: string; name: string }> = intoRev ? intoRev.project.activities : last ? last.project.activities : [];
  const endpoints: string[] = f ? [...f.acts.map((a: { id: string }) => a.id), ...allActs.map(a => a.id)] : [];
  const known = new Set(endpoints);
  // T-34-02 · # activity picker: type # (or any part of an ID or name) and pick from the fragnet and the update
  const pickCell = (k: 'links' | 'ties', j: number, l: Record<string, any>, end: 'from' | 'to'): ReactElement => (
    <Input list="tia-acts" aria-label={tr(end === 'from' ? 'forensics.from' : 'forensics.to')} placeholder={tr('forensics.pick_activity')}
      invalid={!known.has(l[end])} title={known.has(l[end]) ? undefined : tr('forensics.unknown_activity', { id: l[end] || '—' })}
      value={l[end] || ''} onChange={(e: ChangeEvent<HTMLInputElement>) => patchF({ [k]: f[k].map((x: Record<string, any>, i: number) => (i === j ? { ...x, [end]: e.target.value.replace(/^#+/, '') } : x)) })}
      onBlur={(e: React.FocusEvent<HTMLInputElement>) => { const id = resolveId(e.target.value, endpoints); if (id !== l[end]) patchF({ [k]: f[k].map((x: Record<string, any>, i: number) => (i === j ? { ...x, [end]: id } : x)) }); }} data-testid={'tia-' + k + '-' + end + '-' + j} />
  );

  return (
    <div className="fx fx-b1" data-testid="fx-tia">
      <ForensicsNav go={ctx.go} current="tia" />
      {!demo && (!raw.some((r: { cid?: unknown }) => r.cid != null) || (ev && !intoRev)) ? <div className="panel"><NeedVersions ctx={ctx} text={tr('ws.wfver.tia_need')} revs={raw} /></div> : null}
      <div className="fx-2col fx-eot-cols">
        <div className="fx-col">
          <div className="panel" style={{ position: 'relative' }}>
            <div className="ph"><span className="lbl">{tr('forensics.fragnet_editor')}</span><span className="tag sm ink">{MIP_TIA}</span><span className="tag sm warn">{tr('forensics.proposal')}</span><span className="cap">{tr('forensics.fragnet_library_holds_event', { v0: ev ? ev.id + ' · ' : '', v1: demo ? 4 : events.length, v2: events.length === 1 && !demo ? '' : 's' })}</span><div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" onClick={() => setLib(!lib)} disabled={demo || !events.length}>{tr('forensics.library')}</button>
              <button className="btn sm" type="button" disabled={demo} onClick={() => { saveEvs([...events, blankEvent(events.length + 1, last ? last.ddIso : '2024-01-01')]); setCur(events.length); setInto(null); }}>{tr('forensics.new_event')}</button>
            </div>
            {lib ? (
              <div className="panel fx-pop" style={{ right: 110, top: 38, width: 320, padding: 6 }}>
                {events.map((e, k) => <button key={k} type="button" className={'cat' + (k === cur ? ' on' : '')} style={{ width: '100%' }} onClick={() => { setCur(k); setInto(null); setProposal(null); setLib(false); }}>{e.id} · {e.title}<b>{dm(e.date)}</b></button>)}
              </div>
            ) : null}
            {!ev ? <div className="foot">{tr('forensics.no_delay_events_yet_add_one_with_new')}</div> : (
              <div className="fx-pad fx-stack">
                <NodeStrip ev={ev} nameOf={nameOf} />
                <div className="fx-tia-form">
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                    {demo ? <>
                      <div className="fld"><span className="lbl">{tr('forensics.delay_event')}</span><span className="inp">{ev.id} · {ev.title}</span></div>
                      <div className="fld"><span className="lbl">{tr('forensics.event_date')}</span><span className="inp">{dmy(ev.date)} {ev.time}</span></div>
                      <div className="fld"><span className="lbl">{tr('forensics.source_document')}</span><span className="inp">{ev.source}</span></div>
                      <div className="fld"><span className="lbl">{tr('forensics.tag_for_concurrency')}</span><span className="inp">{ev.tag} ▾</span></div>
                      <div className="fld"><span className="lbl">{tr('forensics.insert_into_update_before_the_event')}</span><span className="inp">{ev.into} <span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>▾</span></span></div>
                    </> : <>
                      <div className="fld"><span className="lbl">{tr('forensics.delay_event')}</span><span style={{ display: 'flex', gap: 4 }}><Input style={{ width: 70 }} aria-label={tr('forensics.event_id')} value={ev.id} onChange={(e: ChangeEvent<HTMLInputElement>) => patch({ id: e.target.value })} /><Input aria-label={tr('forensics.event_title')} value={ev.title} onChange={(e: ChangeEvent<HTMLInputElement>) => patch({ title: e.target.value })} /></span></div>
                      <div className="fld"><span className="lbl">{tr('forensics.event_date')}</span><DateInput aria-label={tr('forensics.event_date')} value={ev.date} onChange={d => { patch({ date: d, fragnet: { ...f, snet: f.snet ? { ...f.snet, iso: d } : null } }); setInto(null); }} /></div>
                      <div className="fld"><span className="lbl">{tr('forensics.source_document')}</span><Input aria-label={tr('forensics.source_document')} value={ev.source} placeholder={tr('forensics.si_000_site_instruction_date')} onChange={(e: ChangeEvent<HTMLInputElement>) => patch({ source: e.target.value })} /></div>
                      <div className="fld" data-testid="fx-tia-attach"><span className="lbl">{tr('forensics.attachments')}</span>
                        {(ev.attachments || []).map((a: { data?: string; name: string; size: number }, k: number) => <span key={k} className="inp">{a.data ? <a href={a.data} download={a.name}>{a.name}</a> : a.name}{' · ' + Math.ceil(a.size / 1024) + ' kB' + (a.data ? '' : ' · ' + tr('forensics.attach_name_only'))}<button className="btn ghost sm" type="button" style={{ marginLeft: 'auto' }} title={tr('forensics.remove')} aria-label={tr('forensics.remove') + ' ' + a.name} onClick={() => patch({ attachments: ev.attachments.filter((_: unknown, j: number) => j !== k) })}>×</button></span>)}
                        <input type="file" multiple aria-label={tr('forensics.attachments')} onChange={attach} /></div>
                      <div className="fld"><span className="lbl">{tr('forensics.tag_for_concurrency_reaches_the_path_via')}</span><span style={{ display: 'flex', gap: 4 }}><Select aria-label={tr('forensics.tag')} value={ev.tag} onChange={(e: ChangeEvent<HTMLSelectElement>) => patch({ tag: e.target.value })}>{TAGS.map(t => <option key={t}>{t}</option>)}</Select><Select aria-label={tr('forensics.via_activity')} value={ev.via || ''} onChange={(e: ChangeEvent<HTMLSelectElement>) => patch({ via: e.target.value })}><option value="">{tr('forensics.via')}</option>{allActs.map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}</Select></span></div>
                      <div className="fld"><span className="lbl">{tr('forensics.insert_into_update_before_the_event')}</span><Select aria-label={tr('forensics.insert_into')} value={intoIdx} onChange={(e: ChangeEvent<HTMLSelectElement>) => { setInto(Number(e.target.value)); setProposal(null); }}>{intoIdx < 0 ? <option value={-1}>{tr('forensics.no_update_on_or_before', { v0: dmy(ev.date) })}</option> : null}{revs.map((r: { label: string; ddIso: string }, k: number) => <option key={k} value={k}>{r.label} · DD {dmy(r.ddIso)}{k + 1 < revs.length ? ' · W' + (k + 1) : ''}</option>)}</Select></div>
                    </>}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
                    <div className="fx-box">
                      <div className="r h" style={{ gridTemplateColumns: FA }}><span>{tr('forensics.activity')}</span><span>{tr('forensics.name')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.dur')}</span><span>{tr('forensics.calendar')}</span><span /></div>
                      {f.acts.map((a: { id: string; name: string; dur: number; cal?: string }, k: number) => demo ? (
                        <div key={a.id} className="r" style={{ gridTemplateColumns: FA }}><span className="num">{a.id}</span><span>{a.name}</span><span className="num" style={{ textAlign: 'right' }}>{a.dur} d</span><span className="num mut">{a.cal}</span><span /></div>
                      ) : (
                        <div key={k} className="r" style={{ gridTemplateColumns: FA, height: 28 }}>
                          <Input aria-label={tr('forensics.fragnet_id')} value={a.id} onChange={(e: ChangeEvent<HTMLInputElement>) => patchF({ acts: f.acts.map((x: Record<string, any>, j: number) => (j === k ? { ...x, id: e.target.value } : x)) })} />
                          <Input aria-label={tr('forensics.fragnet_name')} value={a.name} onChange={(e: ChangeEvent<HTMLInputElement>) => patchF({ acts: f.acts.map((x: Record<string, any>, j: number) => (j === k ? { ...x, name: e.target.value } : x)) })} />
                          <Input type="number" min="0" aria-label={tr('forensics.duration')} value={a.dur} onChange={(e: ChangeEvent<HTMLInputElement>) => patchF({ acts: f.acts.map((x: Record<string, any>, j: number) => (j === k ? { ...x, dur: Number(e.target.value) } : x)) })} />
                          <Select aria-label={tr('forensics.calendar')} value={a.cal || ''} onChange={(e: ChangeEvent<HTMLSelectElement>) => patchF({ acts: f.acts.map((x: Record<string, any>, j: number) => (j === k ? { ...x, cal: e.target.value } : x)) })}><option value="">{tr('forensics.default')}</option>{Object.keys((intoRev || last || { project: { calendars: {} } }).project.calendars).map(c => <option key={c}>{c}</option>)}</Select>
                          <button className="btn ghost sm" type="button" title={tr('forensics.remove')} onClick={() => patchF({ acts: f.acts.filter((_: unknown, j: number) => j !== k) })}>×</button>
                        </div>
                      ))}
                      {!demo ? <div style={{ padding: '3px 8px' }}><button className="btn ghost sm" type="button" onClick={() => { const id = 'F-' + String(f.acts.length + 1).padStart(2, '0'); const prev = f.acts[f.acts.length - 1]; patchF({ acts: [...f.acts, { id, name: 'Fragnet activity', dur: 3 }], links: prev ? [...f.links, { from: prev.id, to: id, type: 'FS', lag: 0 }] : f.links }); }}>{tr('forensics.activity_2')}</button></div> : null}
                    </div>
                    {!demo ? <datalist id="tia-acts">{f.acts.map((a: { id: string; name: string }) => <option key={'F' + a.id} value={a.id}>{a.name + ' · ' + tr('forensics.fragnet')}</option>)}{allActs.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</datalist> : null}
                    <div className="fx-tia-links">
                      {([[tr('forensics.links'), 'links'], [tr('forensics.tie_in_points'), 'ties']] as const).map(([title, k]) => (
                        <div key={k} className="fx-box">
                          <div className="r h" style={{ gridTemplateColumns: demo ? LN_DEMO : LN }}><span>{title}</span><span>{tr('forensics.type')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.lag')}</span><span /></div>
                          {k === 'ties' && f.snet ? <div className="r" style={{ gridTemplateColumns: demo ? LN_DEMO : LN }}><span className="num">{tr('forensics.date', { v0: (ev.source || ev.id).split(' · ')[0], act: f.snet.act })}</span><span className="num">SNET</span><span className="num" style={{ textAlign: 'right' }}>{dm(f.snet.iso)}</span><span /></div> : null}
                          {f[k].map((l: Record<string, any>, j: number) => demo ? (
                            <div key={j} className="r" style={{ gridTemplateColumns: demo ? LN_DEMO : LN }}><span className="num">{l.from}{l.fromName ? ' ' + l.fromName : ''} → {l.to}{l.toName ? ' ' + l.toName : ''}</span><span className="num">{l.type}</span><span className="num" style={{ textAlign: 'right' }}>{l.lag}</span><span /></div>
                          ) : (
                            <div key={j} className="r" style={{ gridTemplateColumns: LN, height: 28 }}>
                              <span style={{ display: 'flex', gap: 2 }}>
                                {pickCell(k, j, l, 'from')}
                                {pickCell(k, j, l, 'to')}
                              </span>
                              <Select aria-label={tr('forensics.type')} value={l.type || 'FS'} onChange={(e: ChangeEvent<HTMLSelectElement>) => patchF({ [k]: f[k].map((x: Record<string, any>, i: number) => (i === j ? { ...x, type: e.target.value } : x)) })}>{TYPES.map(t => <option key={t}>{t}</option>)}</Select>
                              <Input type="number" aria-label={tr('forensics.lag')} value={(l.lag || 0) | 0} onChange={(e: ChangeEvent<HTMLInputElement>) => patchF({ [k]: f[k].map((x: Record<string, any>, i: number) => (i === j ? { ...x, lag: Number(e.target.value) } : x)) })} />
                              <button className="btn ghost sm" type="button" title={tr('forensics.remove')} onClick={() => patchF({ [k]: f[k].filter((_: unknown, i: number) => i !== j) })}>×</button>
                            </div>
                          ))}
                          {!demo ? <div style={{ padding: '3px 8px' }}><button className="btn ghost sm" type="button" disabled={!f.acts.length} onClick={() => patchF({ [k]: [...f[k], { from: k === 'ties' ? (allActs[0] || f.acts[0]).id : f.acts[0].id, to: f.acts[f.acts.length - 1].id, type: 'FS', lag: 0 }] })}>＋ {k === 'ties' ? tr('forensics.tie_in') : tr('forensics.link')}</button></div> : null}
                        </div>
                      ))}
                    </div>
                    {proposal && proposal.ev === ev.id ? (
                      <div className="fx-box">
                        <div className="r h" style={{ gridTemplateColumns: 'minmax(0,1fr) 90px 90px 60px 60px' }}><span>{tr('forensics.impact', { label: proposal.base.label })}</span><span>{tr('forensics.before')}</span><span>{tr('forensics.after')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.days')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.calendar_days')}</span></div>
                        {[...proposal.rows, ...(proposal.finish && proposal.finish.at ? [{ ...proposal.finish, id: 'Σ finish · ' + proposal.finish.at, name: proposal.finish.atName }] : [])].map((r: Record<string, any>) => <div key={r.id} className="r" style={{ gridTemplateColumns: 'minmax(0,1fr) 90px 90px 60px 60px' }}><span>{r.id} {r.name}</span><span className="num">{dmy(r.before)}</span><span className="num">{dmy(r.after)}</span><span className={'num' + (r.days > 0 ? ' up' : ' mut')} style={{ textAlign: 'right' }}>{sgn(r.days)} wd</span><span className={'num' + (r.cd > 0 ? ' up' : ' mut')} style={{ textAlign: 'right' }} data-testid={'fx-tia-cd-' + r.id}>{sgn(r.cd)} cd</span></div>)}
                      </div>
                    ) : null}
                    {proposal && proposal.ev === ev.id ? <ImpactOverlay p={proposal} eventIso={ev.date} /> : null}
                    {rec && rec.ev === ev.id && proposal ? (
                      <div className="fx-box" data-testid="fx-tia-recovery">
                        <div className="r h" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}><span>{tr('forensics.recovery')}</span></div>
                        <div className="foot">{rec.cuts.edits.length ? tr('forensics.rec_cuts', { a: rec.cuts.recoveredWd, b: rec.cuts.delayWd, c: rec.cuts.residualWd }) : tr('forensics.rec_none')}</div>
                        {rec.cuts.edits.map((e: { activityId: string; activityName: string; before: number; after: number }) => <div key={e.activityId} className="r" style={{ gridTemplateColumns: 'minmax(0,1fr) 110px' }}><span>{e.activityId} {e.activityName}</span><span className="num" style={{ textAlign: 'right' }}>{e.before} → {e.after} wd</span></div>)}
                        <div className="foot">{rec.opt.ok ? tr('forensics.rec_opt', { a: rec.opt.beforeWd, b: rec.opt.afterWd, c: rec.opt.recoveredWd, d: rec.opt.delayWd }) : tr('forensics.rec_no_res')}</div>
                        {rec.opt.ok ? rec.opt.rows.map((x: { id: string; name: string; days: number }) => <div key={x.id} className="r" style={{ gridTemplateColumns: 'minmax(0,1fr) 110px' }}><span>{x.id} {x.name}</span><span className="num" style={{ textAlign: 'right' }}>{tr('forensics.rec_earlier', { n: x.days })}</span></div>) : null}
                        {rec.opt.ok ? rec.opt.caveats.slice(0, 2).map((c: string, k: number) => <div key={k} className="foot">{c}</div>) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            )}
            <div className="fx-tia-foot">
              <span className="cap"><b>{tr('forensics.proposal_2')}</b>{' '}{tr('forensics.stays_unchanged_result', { v0: demo ? 'rev 06' : intoRev ? intoRev.label : '—' })}{' '}<b>{tr('forensics.saved_as_new_revision')}</b> <span>{demo ? tr('forensics.rev_06_tia_ev_04') : intoRev && ev ? intoRev.label + ' · TIA ' + ev.id : '—'}</span></span>
              <div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" disabled={demo || !proposal} onClick={() => { setProposal(null); setRec(null); }} data-testid="fx-tia-discard">{tr('forensics.discard')}</button>
              {!demo && ev && !intoRev ? <span data-testid="fx-tia-no-update" className="fx-err">{tr('forensics.no_prior_update')}</span> : null}
              <button className="btn ink sm" type="button" disabled={demo || !ev || !intoRev} onClick={doInsert} data-testid="fx-tia-insert">{tr('forensics.insert_reschedule')}</button>
              <button className="btn ghost sm" type="button" disabled={demo || !proposal} onClick={doRecover} data-testid="fx-tia-recover">{tr('forensics.recovery')}</button>
              {!demo && appliedEvId ? <button className="btn ghost sm" type="button" onClick={doUndoApply} data-testid="fx-tia-undo">{tr('forensics.tia_undo_apply')}</button> : null}
              <button className="btn primary sm" type="button" disabled={demo || !proposal || proposal.base.project !== ctx.project || !!appliedEvId} onClick={doApplyToSchedule} data-testid="fx-tia-apply">{tr('forensics.tia_apply_schedule')}</button>
              <button className="btn ghost sm" type="button" disabled={demo || !proposal} onClick={doSave} data-testid="fx-tia-save-rev">{tr('forensics.save_as_new_revision')}</button>
            </div>
          </div>

          <div className="panel t-res fx-wide" style={{ '--n': cols.length } as CSSProperties}>
            <div className="ph"><span className="lbl">{tr('forensics.days_of_impact')}</span><span className="tag sm ink">{MIP_TIA}</span><span className="cap">{tr('forensics.working_days_no_currency_in_this_table')}</span><div style={{ flexGrow: 1 }} />
              <div className="seg"><button type="button" className={'pill' + (mode === 'single' ? ' on' : '')} disabled={demo} onClick={() => setMode('single')}>{tr('forensics.per_event_3_6')}</button><button type="button" className={'pill' + (mode !== 'single' ? ' on' : '')} onClick={() => setMode('sequential')}>{tr('forensics.sequential_3_7')}</button></div>
              <button className="btn ghost sm" type="button" disabled={demo || !run || !!run.error} onClick={saveAnalysis} data-testid="fx-tia-save-analysis">{tr('forensics.save_analysis')}</button><button className="btn ghost sm" type="button" disabled={!demo && !run} onClick={() => exportPack('html')}>{tr('forensics.tia_pack_html')}</button><button className="btn ghost sm" type="button" onClick={() => exportClaimsPack('html')} data-testid="fx-tia-claims-html">{tr('forensics.claims_pack_html')}</button><button className="btn ghost sm" type="button" onClick={() => exportClaimsPack('pdf')} data-testid="fx-tia-claims-pdf">{tr('forensics.claims_pack_pdf')}</button><button className="btn ghost sm" type="button" onClick={() => exportClaimsPack('json')} data-testid="fx-tia-claims-json">{tr('forensics.claims_pack_json')}</button><button className="btn ghost sm" type="button" disabled={!demo && !run} title={tr('forensics.export_md_title')} onClick={() => exportPack('md')}>{tr('shell.ext_md')}</button><button className="btn ghost sm" type="button" disabled={!demo && !run} title={tr('forensics.export_csv_title')} onClick={() => exportPack('csv')}>{tr('shell.ext_csv')}</button>
            </div>
            {!demo && msAll.length ? <div className="ph" style={{ gap: 4, flexWrap: 'wrap' }} data-testid="fx-tia-ms">
              <span className="cap">{tr('forensics.tia_milestones')}</span>
              {msAll.map(id => <button key={id} type="button" className={'pill' + (msIds.includes(id) ? ' on' : '')} title={nameOf(id)} onClick={() => toggleMs(id)} data-testid="fx-tia-ms-pick">{id}</button>)}
              <span className="cap">{msPick && msPick.length ? tr('forensics.tia_ms_chosen') : tr('forensics.tia_ms_auto')}</span>
            </div> : null}
            <div className="r h" style={{ gridTemplateColumns: RES }}><span>{tr('forensics.window')}</span><span>{tr('forensics.event')}</span><span>{tr('forensics.inserted_into')}</span>{cols.map(c => <span key={c} style={{ textAlign: 'right' }}>{c}</span>)}<span style={{ textAlign: 'right' }}>Σ {demo ? 'M060' : 'finish'}</span><span>{tr('forensics.saved_as')}</span></div>
            {resRows.map((x, k) => (
              <div key={k} className="r" style={{ gridTemplateColumns: RES, background: x.cur ? 'var(--card)' : undefined, fontWeight: x.cur ? 600 : undefined }}>
                <span className="num">{x.w}</span><span><b>{x.ev}</b> {x.err || x.title}</span><span className="num">{x.into}</span>
                {x.d.map((v: number | null, j: number) => <span key={j} className={'num' + ((v ?? 0) > 0 ? ' up' : ' mut')} style={{ textAlign: 'right' }}>{v == null ? '—' : sgn(v)}</span>)}
                <span className="num" style={{ textAlign: 'right' }}>{sgn(x.sum)}</span>
                <span>{x.saved ? (x.cur ? <span className="tag sm ok">{tr('forensics.new', { saved: x.saved })}</span> : <span className="num mut">{x.saved}</span>) : <span className="num mut">{tr('forensics.not_saved')}</span>}</span>
              </div>
            ))}
            {!resRows.length ? <div className="foot">{tr('forensics.add_delay_events_with_fragnets_to_see')}</div> : null}
            <div className="foot"><span>{tr('forensics.observed_movement', { v0: demo ? 'M060' : 'finish', v1: demo ? 'rev 01 → rev 07' : revs.length ? revs[0].label + ' → ' + last.label : '' })}{' '}<b>{sgn(observed)} wd</b>{' '}{tr('forensics.events_explain')}{' '}<b>{sgn(explained)} wd</b>{observed != null && observed - explained ? tr('forensics.wd_has_no_logged_event', { v0: sgn(observed - explained) }) : ''}</span><div style={{ flexGrow: 1 }} /><span>{tr('forensics.schedule_proven_days_only_valuation_is')}</span></div>
          </div>
        </div>
        <EotPanel ctx={ctx} reg={withNoticeDefault(reg)} fc={demo ? ((EOT_REGISTER.forecast as Record<string, string>) || {}) : (() => { const o: Record<string, string> = {}; if (last) for (const m of reg.milestones) if (m.act && last.byId.has(m.act)) { const iso = finishIso(last, m.act); if (iso) o[m.id] = iso; } return o; })()} last={demo ? null : last} onEdit={() => ctx.go('forensics', 'eot')} onExport={(f) => exportRegister(reg, f)} />
      </div>
    </div>
  );
}
Tia.caption = fxCaption;
