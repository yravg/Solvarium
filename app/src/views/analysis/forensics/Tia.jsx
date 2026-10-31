import React, { useMemo, useState } from 'react';
import './forensics.css';
import { fxCaption } from './Compare.jsx';
import { usePrepped, projectKey, forgetRevisions, tiaStoreFor } from './useRevisions.js';
import { EotPanel, useRegister, exportRegister } from './EotRegister.jsx';
import { withNoticeDefault } from '../../../analysis/forensics/eot.js';
import { MIP_TIA, PARTIES, insertFragnets, impact, tiaRun, updateBefore, tiaPackHtml, tiaReportMd, tiaRows, validateFragnet, resolveId, overlayRows, attachmentOf, ATTACH_MAX } from '../../../analysis/forensics/tia.js';
import { download, rowsCsv } from '../../../analysis/forensics/xlsx.js';
import { dmy, dm, sgn, wdDiff, finishIso, finishActivity, milestoneIds, addDaysIso } from '../../../analysis/forensics/rev.js';
import { createStore } from '../../../projects/store.js';
import { TIA_EVENT, TIA_ROWS, TIA_FOOT, EOT_REGISTER } from '../../../analysis/forensics/demo.js';
import { tr } from '../../../i18n/index.js';
import OverlayBars from './OverlayBars.jsx';

const FA = '64px minmax(0,1fr) 48px 120px 24px';
const LN = 'minmax(0,1fr) 44px 40px 24px', LN_DEMO = 'minmax(0,1fr) 34px 40px';
const RES = '112px minmax(0,1fr) 78px repeat(var(--n), 44px) 52px 164px';
const TAGS = PARTIES;
const TYPES = ['FS', 'SS', 'FF', 'SF'];

// T-34-03 · split Gantt overlay: each row has the unimpacted bar (upper, outline) over the impacted bar (lower)
function ImpactOverlay({ p, eventIso }) {
  const o = useMemo(() => overlayRows(p), [p]);
  if (!o.rows.length) return null;
  const ev = eventIso ? Math.round((Date.parse(eventIso) - Date.parse(p.base.startDate)) / 864e5) : null;
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 8, overflow: 'hidden' }} data-testid="fx-tia-overlay">
      <div className="r h" style={{ gridTemplateColumns: 'minmax(0,1fr) auto' }}><span>{tr('forensics.overlay_title')}</span>
        <span className="mono" style={{ fontSize: 10, display: 'flex', gap: 10 }}><span><i style={{ display: 'inline-block', width: 12, height: 6, border: '1px solid var(--line-2)', marginRight: 4 }} />{tr('forensics.unimpacted')}</span><span><i style={{ display: 'inline-block', width: 12, height: 6, background: 'var(--bad)', marginRight: 4 }} />{tr('forensics.impacted')}</span><span><i style={{ display: 'inline-block', width: 12, height: 6, background: '#E0A43A', marginRight: 4 }} />{tr('forensics.fragnet')}</span></span></div>
      <OverlayBars o={o} ev={ev} label={tr('forensics.overlay_title')} evText={eventIso ? tr('forensics.event_line', { date: dm(eventIso) }) : ''} />
      {o.more > 0 ? <div className="foot">{tr('forensics.overlay_more', { n: o.more })}</div> : null}
    </div>);
}

const blankEvent = (n, date) => ({ id: 'EV-' + String(n).padStart(2, '0'), title: tr('forensics.new_delay_event'), date, source: '', tag: 'employer', via: '',
  fragnet: { acts: [{ id: 'F-01', name: 'Fragnet activity', dur: 5 }], links: [], ties: [], snet: { act: 'F-01', iso: date } } });

function NodeStrip({ ev, nameOf }) {
  const f = ev.fragnet, ids = new Set(f.acts.map(a => a.id));
  const outTies = f.ties.filter(t => ids.has(t.from) && !ids.has(t.to)), inTies = f.ties.filter(t => !ids.has(t.from) && ids.has(t.to));
  const cols = 1 + f.acts.length + outTies.length;
  const tpl = Array.from({ length: cols }, () => 'minmax(0,1fr)').join(' 16px ');
  return (
    <div style={{ display: 'grid', gridTemplateColumns: tpl, rowGap: 4, alignItems: 'center' }}>
      <div className="node ev"><i>{tr('forensics.event_2', { v0: dmy(ev.date), v1: ev.time ? ' ' + ev.time : '' })}</i><b>{(ev.source || ev.title).split(' · ')[0]}</b><i>{tr('forensics.tag_2', { tag: ev.tag })}</i></div>
      {f.acts.map(a => (
        <React.Fragment key={a.id}><span className="arr">→</span>
          <div className="node fr"><i>{a.id} · {a.dur} d{f.snet && f.snet.act === a.id ? ' · SNET ' + dm(f.snet.iso) : ''}</i><b>{a.name}</b><i>{tr('forensics.fragnet')}</i></div>
        </React.Fragment>
      ))}
      {outTies.map(t => (
        <React.Fragment key={'o' + t.to}><span className="arr">→</span>
          <div className="node tie"><i>{tr('forensics.tie_in_2', { to: t.to })}</i><b>{t.toName || nameOf(t.to)}</b><i>{tr('forensics.existing')}</i></div>
        </React.Fragment>
      ))}
      {inTies.map(t => {
        const k = f.acts.findIndex(a => a.id === t.to);
        return (
          <div key={'i' + t.from} className="node tie" style={{ gridColumn: 2 * (k + 1) + 1, flexDirection: 'row', alignItems: 'center', gap: 6, padding: '4px 8px' }}>
            <span className="arr" style={{ flex: '0 0 auto' }}>↑</span><span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><i>{tr('forensics.tie_in_3', { from: t.from, v1: t.type || 'FS', v2: t.lag | 0 })}</i><b>{t.fromName || nameOf(t.from)}</b></span>
          </div>
        );
      })}
    </div>
  );
}

export default function Tia({ ctx }) {
  const demo = ctx.isDemo;
  const key = projectKey(ctx);
  const { revs, raw, loading } = usePrepped(ctx);
  const [reg] = useRegister(ctx);
  // events + saved analyses: records of the open Projects-store version, else this browser's library
  const tia = useMemo(() => tiaStoreFor(ctx), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [events, setEvents] = useState(() => (demo ? [TIA_EVENT] : tia.events()));
  const [cur, setCur] = useState(0);
  const [into, setInto] = useState(null);
  const [proposal, setProposal] = useState(null);
  const [rec, setRec] = useState(null);
  const [mode, setMode] = useState('sequential');
  const [msPick, setMsPick] = useState(() => (demo ? null : tia.milestones()));
  const [lib, setLib] = useState(false);
  const ev = events[cur] || null;
  const last = revs[revs.length - 1] || null;
  const nameOf = (id) => { for (let k = revs.length - 1; k >= 0; k--) if (revs[k].byId.has(id)) return revs[k].byId.get(id).name; return id; };

  const saveEvs = (list) => { setEvents(list); if (!demo && !tia.saveEvents(list)) ctx.toast(tr('forensics.could_not_save_the_event_library_in')); setProposal(null); };
  const patch = (p) => saveEvs(events.map((e, k) => (k === cur ? { ...e, ...p } : e)));
  // TIA-001 · attachments of the event: content kept up to ATTACH_MAX, a larger file by name only
  const attach = async (e) => {
    const files = [...e.target.files], add = []; e.target.value = '';
    for (const f of files) add.push(attachmentOf(f, f.size > ATTACH_MAX ? null : await new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => res(null); r.readAsDataURL(f); })));
    patch({ attachments: [...(ev.attachments || []), ...add] });
  };
  const patchF = (p) => patch({ fragnet: { ...ev.fragnet, ...p } });
  const intoIdx = ev ? (into != null ? into : updateBefore(revs, ev)) : -1;
  const intoRev = intoIdx >= 0 ? revs[intoIdx] : null;

  // milestones for the days table: register links first, else the latest revision's milestones (at most 3)
  // T-34-04 · the planner's own pick (stored with the events) wins over the automatic three
  const msAll = useMemo(() => {
    const r = (reg.milestones || []).map(m => m.act).filter(Boolean);
    return [...new Set([...r, ...(last ? milestoneIds(last).filter(id => id !== finishActivity(last)) : [])])];
  }, [reg, last]);
  const msIds = useMemo(() => {
    if (msPick && msPick.length) return msPick;
    const r = (reg.milestones || []).map(m => m.act).filter(Boolean);
    return (r.length ? r : msAll).slice(-3);
  }, [reg, msAll, msPick]);
  const toggleMs = (id) => {
    const next = msIds.includes(id) ? msIds.filter(x => x !== id) : [...msIds, id];
    setMsPick(next);
    if (!tia.saveMilestones(next)) ctx.toast(tr('forensics.tia_ms_not_saved'));
  };
  const run = useMemo(() => {
    if (demo || !revs.length || !events.length) return null;
    try { return tiaRun(revs, events, msIds, mode === 'single' ? 'single' : 'sequential', mode === 'single' ? revs.length - 1 : undefined); } catch (e) { return { error: e.message, rows: [] }; }
  }, [demo, revs, events, msIds, mode]);

  const doInsert = () => {
    if (!intoRev) return ctx.toast(tr('forensics.no_update_on_or_before_the_event_date'));
    const v = validateFragnet(intoRev, ev);
    if (!v.ok) return ctx.toast(tr('forensics.fragnet_invalid', { msg: v.errors.map(e => e.msg).join(' ') }));
    try { setProposal({ ...impact(intoRev, ev, msIds), ev: ev.id }); setRec(null); } catch (e) { ctx.toast(tr('forensics.fragnet_could_not_be_scheduled', { message: e.message })); }
  };
  // TIA-006 · where time can be recovered on the impacted schedule: duration cuts and the optimiser, loaded on demand; nothing is applied
  const doRecover = async () => {
    try {
      const R = await import('../../../analysis/forensics/recovery.js');
      setRec({ ev: ev.id, cuts: R.recoveryPlan(proposal.base, [ev]), opt: await R.recoveryAsync(proposal.base, [ev], { budgetMs: 3000 }) });
    } catch (e) { ctx.toast(tr('forensics.fragnet_could_not_be_scheduled', { message: e.message })); }
  };
  const doSave = async () => {
    if (!proposal) return;
    const r = proposal.base;
    if (!r.cid) return ctx.toast(tr('forensics.save_the_open_project_as_a_version'));
    try {
      const store = createStore({ E: ctx.E, fetchText: async () => '' });
      const p = (await store.projects()).find(x => x.id === r.pid);
      const taken = new Set((p ? p.cutoffs : []).map(c => c.cutoff_date));
      let d = addDaysIso(r.cutoff, 1); while (taken.has(d)) d = addDaysIso(d, 1);
      await store.saveVersion(r.cid, { project: proposal.impacted.project, startDate: r.startDate, label: r.label + ' · TIA ' + ev.id, cutoff_date: d, notes: 'tia ' + ev.id + ' · proposal · source ' + r.label + ' unchanged' });
      forgetRevisions(ctx.project);
      ctx.toast(tr('forensics.saved_as_new_revision_tia_unchanged', { label: r.label, id: ev.id }));
    } catch (e) { ctx.toast(tr('forensics.could_not_save', { message: e.message })); }
  };
  const saveAnalysis = () => {
    try { const a = tia.saveAnalysis(run, { mode, milestones: msIds }); ctx.toast(tr('forensics.tia_analysis_saved', { name: a.name, n: tia.analyses().length })); } catch (e) { ctx.toast(tr('forensics.could_not_save', { message: e.message })); }
  };
  const exportPack = (fmt) => {
    const r = demo ? { mip: 'MIP 3.7', rows: TIA_ROWS.map((x) => ({ ev: { id: x.ev, title: x.title }, window: { n: x.w.slice(1, 2), a: x.into, b: x.w.split('→ ')[1] }, into: { label: x.into }, rows: ['M040', 'M050', 'M060'].map((m, k) => ({ id: m, days: x.d[k] })), sum: x.sum, finish: null })) } : run;
    const title = demo ? 'Riverside · 30 · TIA pack (demo data)' : tr('forensics.tia_pack', { name: ctx.meta.name });
    if (fmt === 'csv') return download('tia-impact.csv', rowsCsv(tiaRows(r)), 'text/csv');
    if (fmt === 'md') return download('tia-impact.md', tiaReportMd(r, title), 'text/markdown'); // AUD2-D4: method, wd + cd, became critical
    download('tia-pack.html', tiaPackHtml(r, title), 'text/html');
  };

  if (!demo && loading) return <div className="fx"><div className="panel" style={{ padding: 14 }}><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;

  const savedLabels = new Set(raw.filter(r => r.tia).map(r => r.label));
  const resRows = demo ? TIA_ROWS : run ? run.rows.map(x => ({
    w: x.window ? 'W' + x.window.n + ' · ' + x.window.a + ' → ' + x.window.b.replace(/^rev /, '') : '—', ev: x.ev.id, title: x.ev.title + (x.ev.source ? ' · ' + x.ev.source.split(' · ')[0] : ''), into: x.into ? x.into.label : '—',
    d: msIds.map(m => { const c = x.rows.find(r => r.id === m); return c ? c.days : null; }), fin: x.finish ? x.finish.days : null, sum: x.sum,
    saved: x.into && savedLabels.has(x.into.label + ' · TIA ' + x.ev.id) ? x.into.label + ' · TIA ' + x.ev.id : null, cur: ev && x.ev.id === ev.id, err: x.error,
  })) : [];
  const cols = demo ? ['M040', 'M050', 'M060'] : msIds;
  const observed = demo ? TIA_FOOT.observed : revs.length > 1 ? (() => { const f = finishActivity(last); return revs[0].byId.has(f) ? wdDiff(last, finishIso(revs[0], f), finishIso(last, f)) : null; })() : null;
  const explained = demo ? TIA_FOOT.explained : resRows.length ? resRows[resRows.length - 1].sum : 0;
  const f = ev && ev.fragnet;
  const allActs = intoRev ? intoRev.project.activities : last ? last.project.activities : [];
  const endpoints = f ? [...f.acts.map(a => a.id), ...allActs.map(a => a.id)] : [];
  const known = new Set(endpoints);
  // T-34-02 · # activity picker: type # (or any part of an ID or name) and pick from the fragnet and the update
  const pickCell = (k, j, l, end) => <input className="inp cellin mono" list="tia-acts" aria-label={tr(end === 'from' ? 'forensics.from' : 'forensics.to')} placeholder={tr('forensics.pick_activity')}
    style={known.has(l[end]) ? null : { borderColor: 'var(--bad)' }} title={known.has(l[end]) ? undefined : tr('forensics.unknown_activity', { id: l[end] || '—' })}
    value={l[end] || ''} onChange={e => patchF({ [k]: f[k].map((x, i) => (i === j ? { ...x, [end]: e.target.value.replace(/^#+/, '') } : x)) })}
    onBlur={e => { const id = resolveId(e.target.value, endpoints); if (id !== l[end]) patchF({ [k]: f[k].map((x, i) => (i === j ? { ...x, [end]: id } : x)) }); }} data-testid={'tia-' + k + '-' + end + '-' + j} />;

  return (
    <div className="fx" data-testid="fx-tia">
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 500px', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0, minWidth: 0 }}>
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
            <div className="ph"><span className="lbl">{tr('forensics.fragnet_editor')}</span><span className="tag sm ink">{MIP_TIA}</span><span className="tag sm warn">{tr('forensics.proposal')}</span><span className="cap">{tr('forensics.fragnet_library_holds_event', { v0: ev ? ev.id + ' · ' : '', v1: demo ? 4 : events.length, v2: events.length === 1 && !demo ? '' : 's' })}</span><div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" onClick={() => setLib(!lib)} disabled={demo || !events.length}>{tr('forensics.library')}</button>
              <button className="btn sm" type="button" disabled={demo} onClick={() => { saveEvs([...events, blankEvent(events.length + 1, last ? last.ddIso : '2024-01-01')]); setCur(events.length); setInto(null); }}>{tr('forensics.new_event')}</button>
            </div>
            {lib ? (
              <div className="panel" style={{ position: 'absolute', right: 110, top: 38, zIndex: 20, width: 320, padding: 6, boxShadow: '0 12px 30px -12px rgba(20,40,32,.4)' }}>
                {events.map((e, k) => <button key={k} type="button" className={'cat' + (k === cur ? ' on' : '')} style={{ width: '100%' }} onClick={() => { setCur(k); setInto(null); setProposal(null); setLib(false); }}>{e.id} · {e.title}<b>{dm(e.date)}</b></button>)}
              </div>
            ) : null}
            {!ev ? <div className="foot">{tr('forensics.no_delay_events_yet_add_one_with_new')}</div> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 14px', flexGrow: 1, minHeight: 0, overflow: 'auto' }}>
                <NodeStrip ev={ev} nameOf={nameOf} />
                <div style={{ display: 'grid', gridTemplateColumns: '270px minmax(0, 1fr)', gap: 14, flexGrow: 1, minHeight: 0 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                    {demo ? <>
                      <div className="fld"><span className="lbl">{tr('forensics.delay_event')}</span><span className="inp">{ev.id} · {ev.title}</span></div>
                      <div className="fld"><span className="lbl">{tr('forensics.event_date')}</span><span className="inp mono" style={{ fontSize: 11.5 }}>{dmy(ev.date)} {ev.time}</span></div>
                      <div className="fld"><span className="lbl">{tr('forensics.source_document')}</span><span className="inp">{ev.source}</span></div>
                      <div className="fld"><span className="lbl">{tr('forensics.tag_for_concurrency')}</span><span className="inp">{ev.tag} ▾</span></div>
                      <div className="fld"><span className="lbl">{tr('forensics.insert_into_update_before_the_event')}</span><span className="inp" style={{ borderColor: 'var(--ink)' }}>{ev.into} <span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>▾</span></span></div>
                    </> : <>
                      <div className="fld"><span className="lbl">{tr('forensics.delay_event')}</span><span style={{ display: 'flex', gap: 4 }}><input className="inp" style={{ width: 70 }} aria-label={tr('forensics.event_id')} value={ev.id} onChange={e => patch({ id: e.target.value })} /><input className="inp" aria-label={tr('forensics.event_title')} value={ev.title} onChange={e => patch({ title: e.target.value })} /></span></div>
                      <div className="fld"><span className="lbl">{tr('forensics.event_date')}</span><input className="inp mono" type="date" aria-label={tr('forensics.event_date')} value={ev.date} onChange={e => { patch({ date: e.target.value, fragnet: { ...f, snet: f.snet ? { ...f.snet, iso: e.target.value } : null } }); setInto(null); }} /></div>
                      <div className="fld"><span className="lbl">{tr('forensics.source_document')}</span><input className="inp" aria-label={tr('forensics.source_document')} value={ev.source} placeholder={tr('forensics.si_000_site_instruction_date')} onChange={e => patch({ source: e.target.value })} /></div>
                      <div className="fld" data-testid="fx-tia-attach"><span className="lbl">{tr('forensics.attachments')}</span>
                        {(ev.attachments || []).map((a, k) => <span key={k} className="inp" style={{ fontSize: 11 }}>{a.data ? <a href={a.data} download={a.name}>{a.name}</a> : a.name}{' · ' + Math.ceil(a.size / 1024) + ' kB' + (a.data ? '' : ' · ' + tr('forensics.attach_name_only'))}<button className="btn ghost sm" type="button" style={{ marginLeft: 'auto' }} title={tr('forensics.remove')} aria-label={tr('forensics.remove') + ' ' + a.name} onClick={() => patch({ attachments: ev.attachments.filter((_, j) => j !== k) })}>×</button></span>)}
                        <input type="file" multiple aria-label={tr('forensics.attachments')} style={{ fontSize: 11 }} onChange={attach} /></div>
                      <div className="fld"><span className="lbl">{tr('forensics.tag_for_concurrency_reaches_the_path_via')}</span><span style={{ display: 'flex', gap: 4 }}><select className="inp" aria-label={tr('forensics.tag')} value={ev.tag} onChange={e => patch({ tag: e.target.value })}>{TAGS.map(t => <option key={t}>{t}</option>)}</select><select className="inp" aria-label={tr('forensics.via_activity')} value={ev.via || ''} onChange={e => patch({ via: e.target.value })}><option value="">{tr('forensics.via')}</option>{allActs.map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}</select></span></div>
                      <div className="fld"><span className="lbl">{tr('forensics.insert_into_update_before_the_event')}</span><select className="inp" aria-label={tr('forensics.insert_into')} style={{ borderColor: 'var(--ink)' }} value={intoIdx} onChange={e => { setInto(Number(e.target.value)); setProposal(null); }}>{intoIdx < 0 ? <option value={-1}>{tr('forensics.no_update_on_or_before', { v0: dmy(ev.date) })}</option> : null}{revs.map((r, k) => <option key={k} value={k}>{r.label} · DD {dmy(r.ddIso)}{k + 1 < revs.length ? ' · W' + (k + 1) : ''}</option>)}</select></div>
                    </>}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--line)', borderRadius: 8, overflow: 'hidden' }}>
                      <div className="r h" style={{ gridTemplateColumns: FA }}><span>{tr('forensics.activity')}</span><span>{tr('forensics.name')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.dur')}</span><span>{tr('forensics.calendar')}</span><span /></div>
                      {f.acts.map((a, k) => demo ? (
                        <div key={a.id} className="r" style={{ gridTemplateColumns: FA }}><span className="num">{a.id}</span><span>{a.name}</span><span className="num" style={{ textAlign: 'right' }}>{a.dur} d</span><span className="num mut">{a.cal}</span><span /></div>
                      ) : (
                        <div key={k} className="r" style={{ gridTemplateColumns: FA, height: 28 }}>
                          <input className="inp cellin" aria-label={tr('forensics.fragnet_id')} value={a.id} onChange={e => patchF({ acts: f.acts.map((x, j) => (j === k ? { ...x, id: e.target.value } : x)) })} />
                          <input className="inp cellin" aria-label={tr('forensics.fragnet_name')} value={a.name} onChange={e => patchF({ acts: f.acts.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)) })} />
                          <input className="inp cellin" type="number" min="0" aria-label={tr('forensics.duration')} value={a.dur} onChange={e => patchF({ acts: f.acts.map((x, j) => (j === k ? { ...x, dur: Number(e.target.value) } : x)) })} />
                          <select className="inp cellin" aria-label={tr('forensics.calendar')} value={a.cal || ''} onChange={e => patchF({ acts: f.acts.map((x, j) => (j === k ? { ...x, cal: e.target.value } : x)) })}><option value="">{tr('forensics.default')}</option>{Object.keys((intoRev || last || { project: { calendars: {} } }).project.calendars).map(c => <option key={c}>{c}</option>)}</select>
                          <button className="btn ghost sm" type="button" title={tr('forensics.remove')} onClick={() => patchF({ acts: f.acts.filter((_, j) => j !== k) })}>×</button>
                        </div>
                      ))}
                      {!demo ? <div style={{ padding: '3px 8px' }}><button className="btn ghost sm" type="button" onClick={() => { const id = 'F-' + String(f.acts.length + 1).padStart(2, '0'); const prev = f.acts[f.acts.length - 1]; patchF({ acts: [...f.acts, { id, name: 'Fragnet activity', dur: 3 }], links: prev ? [...f.links, { from: prev.id, to: id, type: 'FS', lag: 0 }] : f.links }); }}>{tr('forensics.activity_2')}</button></div> : null}
                    </div>
                    {!demo ? <datalist id="tia-acts">{f.acts.map(a => <option key={'F' + a.id} value={a.id}>{a.name + ' · ' + tr('forensics.fragnet')}</option>)}{allActs.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</datalist> : null}
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 0.8fr) minmax(0, 1.2fr)', gap: 8 }}>
                      {[[tr('forensics.links'), 'links'], [tr('forensics.tie_in_points'), 'ties']].map(([title, k]) => (
                        <div key={k} style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--line)', borderRadius: 8, overflow: 'hidden' }}>
                          <div className="r h" style={{ gridTemplateColumns: demo ? LN_DEMO : LN }}><span>{title}</span><span>{tr('forensics.type')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.lag')}</span><span /></div>
                          {k === 'ties' && f.snet ? <div className="r" style={{ gridTemplateColumns: demo ? LN_DEMO : LN }}><span className="num">{tr('forensics.date', { v0: (ev.source || ev.id).split(' · ')[0], act: f.snet.act })}</span><span className="num">SNET</span><span className="num" style={{ textAlign: 'right' }}>{dm(f.snet.iso)}</span><span /></div> : null}
                          {f[k].map((l, j) => demo ? (
                            <div key={j} className="r" style={{ gridTemplateColumns: demo ? LN_DEMO : LN }}><span className="num">{l.from}{l.fromName ? ' ' + l.fromName : ''} → {l.to}{l.toName ? ' ' + l.toName : ''}</span><span className="num">{l.type}</span><span className="num" style={{ textAlign: 'right' }}>{l.lag}</span><span /></div>
                          ) : (
                            <div key={j} className="r" style={{ gridTemplateColumns: LN, height: 28 }}>
                              <span style={{ display: 'flex', gap: 2 }}>
                                {pickCell(k, j, l, 'from')}
                                {pickCell(k, j, l, 'to')}
                              </span>
                              <select className="inp cellin" aria-label={tr('forensics.type')} value={l.type || 'FS'} onChange={e => patchF({ [k]: f[k].map((x, i) => (i === j ? { ...x, type: e.target.value } : x)) })}>{TYPES.map(t => <option key={t}>{t}</option>)}</select>
                              <input className="inp cellin" type="number" aria-label={tr('forensics.lag')} value={l.lag | 0} onChange={e => patchF({ [k]: f[k].map((x, i) => (i === j ? { ...x, lag: Number(e.target.value) } : x)) })} />
                              <button className="btn ghost sm" type="button" title={tr('forensics.remove')} onClick={() => patchF({ [k]: f[k].filter((_, i) => i !== j) })}>×</button>
                            </div>
                          ))}
                          {!demo ? <div style={{ padding: '3px 8px' }}><button className="btn ghost sm" type="button" disabled={!f.acts.length} onClick={() => patchF({ [k]: [...f[k], { from: k === 'ties' ? (allActs[0] || f.acts[0]).id : f.acts[0].id, to: f.acts[f.acts.length - 1].id, type: 'FS', lag: 0 }] })}>＋ {k === 'ties' ? tr('forensics.tie_in') : tr('forensics.link')}</button></div> : null}
                        </div>
                      ))}
                    </div>
                    {proposal && proposal.ev === ev.id ? (
                      <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--ink)', borderRadius: 8, overflow: 'hidden' }}>
                        <div className="r h" style={{ gridTemplateColumns: 'minmax(0,1fr) 90px 90px 60px 60px' }}><span>{tr('forensics.impact', { label: proposal.base.label })}</span><span>{tr('forensics.before')}</span><span>{tr('forensics.after')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.days')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.calendar_days')}</span></div>
                        {[...proposal.rows, ...(proposal.finish && proposal.finish.at ? [{ ...proposal.finish, id: 'Σ finish · ' + proposal.finish.at, name: proposal.finish.atName }] : [])].map(r => <div key={r.id} className="r" style={{ gridTemplateColumns: 'minmax(0,1fr) 90px 90px 60px 60px' }}><span>{r.id} {r.name}</span><span className="num">{dmy(r.before)}</span><span className="num">{dmy(r.after)}</span><span className={'num' + (r.days > 0 ? ' up' : ' mut')} style={{ textAlign: 'right' }}>{sgn(r.days)} wd</span><span className={'num' + (r.cd > 0 ? ' up' : ' mut')} style={{ textAlign: 'right' }} data-testid={'fx-tia-cd-' + r.id}>{sgn(r.cd)} cd</span></div>)}
                      </div>
                    ) : null}
                    {proposal && proposal.ev === ev.id ? <ImpactOverlay p={proposal} eventIso={ev.date} /> : null}
                    {rec && rec.ev === ev.id && proposal ? (
                      <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--line)', borderRadius: 8, overflow: 'hidden' }} data-testid="fx-tia-recovery">
                        <div className="r h" style={{ gridTemplateColumns: 'minmax(0,1fr)' }}><span>{tr('forensics.recovery')}</span></div>
                        <div className="foot">{rec.cuts.edits.length ? tr('forensics.rec_cuts', { a: rec.cuts.recoveredWd, b: rec.cuts.delayWd, c: rec.cuts.residualWd }) : tr('forensics.rec_none')}</div>
                        {rec.cuts.edits.map(e => <div key={e.activityId} className="r" style={{ gridTemplateColumns: 'minmax(0,1fr) 110px' }}><span>{e.activityId} {e.activityName}</span><span className="num" style={{ textAlign: 'right' }}>{e.before} → {e.after} wd</span></div>)}
                        <div className="foot">{rec.opt.ok ? tr('forensics.rec_opt', { a: rec.opt.beforeWd, b: rec.opt.afterWd, c: rec.opt.recoveredWd, d: rec.opt.delayWd }) : tr('forensics.rec_no_res')}</div>
                        {rec.opt.ok ? rec.opt.rows.map(x => <div key={x.id} className="r" style={{ gridTemplateColumns: 'minmax(0,1fr) 110px' }}><span>{x.id} {x.name}</span><span className="num" style={{ textAlign: 'right' }}>{tr('forensics.rec_earlier', { n: x.days })}</span></div>) : null}
                        {rec.opt.ok ? rec.opt.caveats.slice(0, 2).map((c, k) => <div key={k} className="foot" style={{ fontSize: 10.5 }}>{c}</div>) : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderTop: '1px solid var(--line)', background: 'var(--card)', borderRadius: '0 0 10px 10px' }}>
              <span style={{ fontSize: 11.5, color: 'var(--text-2)' }}><b>{tr('forensics.proposal_2')}</b>{' '}{tr('forensics.stays_unchanged_result', { v0: demo ? 'rev 06' : intoRev ? intoRev.label : '—' })}{' '}<b>{tr('forensics.saved_as_new_revision')}</b> <span className="mono" style={{ fontSize: 10.5 }}>{demo ? tr('forensics.rev_06_tia_ev_04') : intoRev && ev ? intoRev.label + ' · TIA ' + ev.id : '—'}</span></span>
              <div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" disabled={demo || !proposal} onClick={() => setProposal(null)}>{tr('forensics.discard')}</button>
              {!demo && ev && !intoRev ? <span data-testid="fx-tia-no-update" style={{ fontSize: 11, color: 'var(--bad-ink)' }}>{tr('forensics.no_prior_update')}</span> : null}
              <button className="btn ink sm" type="button" disabled={demo || !ev || !intoRev} onClick={doInsert} data-testid="fx-tia-insert">{tr('forensics.insert_reschedule')}</button>
              <button className="btn ghost sm" type="button" disabled={demo || !proposal} onClick={doRecover} data-testid="fx-tia-recover">{tr('forensics.recovery')}</button>
              <button className="btn primary sm" type="button" disabled={demo || !proposal} onClick={doSave}>{tr('forensics.save_as_new_revision')}</button>
            </div>
          </div>

          <div className="panel t-res" style={{ display: 'flex', flexDirection: 'column', flexShrink: 0, '--n': cols.length }}>
            <div className="ph"><span className="lbl">{tr('forensics.days_of_impact')}</span><span className="tag sm ink">{MIP_TIA}</span><span className="cap">{tr('forensics.working_days_no_currency_in_this_table')}</span><div style={{ flexGrow: 1 }} />
              <div className="seg"><button type="button" className={'pill' + (mode === 'single' ? ' on' : '')} disabled={demo} onClick={() => setMode('single')}>{tr('forensics.per_event_3_6')}</button><button type="button" className={'pill' + (mode !== 'single' ? ' on' : '')} onClick={() => setMode('sequential')}>{tr('forensics.sequential_3_7')}</button></div>
              <button className="btn ghost sm" type="button" disabled={demo || !run || !!run.error} onClick={saveAnalysis} data-testid="fx-tia-save-analysis">{tr('forensics.save_analysis')}</button><button className="btn ghost sm" type="button" disabled={!demo && !run} onClick={() => exportPack('html')}>{tr('forensics.tia_pack_html')}</button><button className="btn ghost sm" type="button" disabled={!demo && !run} title={tr('forensics.export_md_title')} onClick={() => exportPack('md')}>{tr('shell.ext_md')}</button><button className="btn ghost sm" type="button" disabled={!demo && !run} title={tr('forensics.export_csv_title')} onClick={() => exportPack('csv')}>{tr('shell.ext_csv')}</button>
            </div>
            {!demo && msAll.length ? <div className="ph" style={{ gap: 4, flexWrap: 'wrap' }} data-testid="fx-tia-ms">
              <span className="lbl">{tr('forensics.tia_milestones')}</span>
              {msAll.map(id => <button key={id} type="button" className={'pill' + (msIds.includes(id) ? ' on' : '')} title={nameOf(id)} onClick={() => toggleMs(id)} data-testid="fx-tia-ms-pick">{id}</button>)}
              <span className="cap">{msPick && msPick.length ? tr('forensics.tia_ms_chosen') : tr('forensics.tia_ms_auto')}</span>
            </div> : null}
            <div className="r h" style={{ gridTemplateColumns: RES }}><span>{tr('forensics.window')}</span><span>{tr('forensics.event')}</span><span>{tr('forensics.inserted_into')}</span>{cols.map(c => <span key={c} style={{ textAlign: 'right' }}>{c}</span>)}<span style={{ textAlign: 'right' }}>Σ {demo ? 'M060' : 'finish'}</span><span>{tr('forensics.saved_as')}</span></div>
            {resRows.map((x, k) => (
              <div key={k} className="r" style={{ gridTemplateColumns: RES, background: x.cur ? 'var(--card-2)' : undefined, fontWeight: x.cur ? 600 : undefined }}>
                <span className="num">{x.w}</span><span><b className="mono" style={{ fontSize: 10.5 }}>{x.ev}</b> {x.err || x.title}</span><span className="num">{x.into}</span>
                {x.d.map((v, j) => <span key={j} className={'num' + (v > 0 ? ' up' : ' mut')} style={{ textAlign: 'right' }}>{v == null ? '—' : sgn(v)}</span>)}
                <span className="num" style={{ textAlign: 'right' }}>{sgn(x.sum)}</span>
                <span>{x.saved ? (x.cur ? <span className="tag sm ok">{tr('forensics.new', { saved: x.saved })}</span> : <span className="num mut">{x.saved}</span>) : <span className="num mut">{tr('forensics.not_saved')}</span>}</span>
              </div>
            ))}
            {!resRows.length ? <div className="foot">{tr('forensics.add_delay_events_with_fragnets_to_see')}</div> : null}
            <div className="foot"><span>{tr('forensics.observed_movement', { v0: demo ? 'M060' : 'finish', v1: demo ? 'rev 01 → rev 07' : revs.length ? revs[0].label + ' → ' + last.label : '' })}{' '}<b className="mono" style={{ color: 'var(--text)' }}>{sgn(observed)} wd</b>{' '}{tr('forensics.events_explain')}{' '}<b className="mono" style={{ color: 'var(--text)' }}>{sgn(explained)} wd</b>{observed != null && observed - explained ? tr('forensics.wd_has_no_logged_event', { v0: sgn(observed - explained) }) : ''}</span><div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10 }}>{tr('forensics.schedule_proven_days_only_valuation_is')}</span></div>
          </div>
        </div>
        <EotPanel ctx={ctx} reg={withNoticeDefault(reg)} fc={demo ? EOT_REGISTER.forecast : (() => { const o = {}; if (last) for (const m of reg.milestones) if (m.act && last.byId.has(m.act)) o[m.id] = finishIso(last, m.act); return o; })()} last={demo ? null : last} onEdit={() => ctx.go('forensics', 'eot')} onExport={(f) => exportRegister(reg, f)} />
      </div>
    </div>
  );
}
Tia.caption = fxCaption;
