import React, { useMemo, useState } from 'react';
import './forensics.css';
import { fxCaption } from './Compare.jsx';
import { usePrepped, projectKey, forgetRevisions } from './useRevisions.js';
import { EotPanel, useRegister, exportRegister } from './EotRegister.jsx';
import { MIP_TIA, insertFragnets, impact, tiaRun, updateBefore, loadEvents, saveEvents, tiaPackHtml } from '../../../analysis/forensics/tia.js';
import { download } from '../../../analysis/forensics/xlsx.js';
import { dmy, dm, sgn, wdDiff, finishIso, finishActivity, milestoneIds, addDaysIso } from '../../../analysis/forensics/rev.js';
import { createStore } from '../../../projects/store.js';
import { TIA_EVENT, TIA_ROWS, TIA_FOOT, EOT_REGISTER } from '../../../analysis/forensics/demo.js';

const FA = '64px minmax(0,1fr) 48px 120px 24px';
const LN = 'minmax(0,1fr) 44px 40px 24px', LN_DEMO = 'minmax(0,1fr) 34px 40px';
const RES = '112px minmax(0,1fr) 78px repeat(var(--n), 44px) 52px 164px';
const TAGS = ['employer', 'contractor', 'neutral'];
const TYPES = ['FS', 'SS', 'FF', 'SF'];

const blankEvent = (n, date) => ({ id: 'EV-' + String(n).padStart(2, '0'), title: 'New delay event', date, source: '', tag: 'employer', via: '',
  fragnet: { acts: [{ id: 'F-01', name: 'Fragnet activity', dur: 5 }], links: [], ties: [], snet: { act: 'F-01', iso: date } } });

function NodeStrip({ ev, nameOf }) {
  const f = ev.fragnet, ids = new Set(f.acts.map(a => a.id));
  const outTies = f.ties.filter(t => ids.has(t.from) && !ids.has(t.to)), inTies = f.ties.filter(t => !ids.has(t.from) && ids.has(t.to));
  const cols = 1 + f.acts.length + outTies.length;
  const tpl = Array.from({ length: cols }, () => 'minmax(0,1fr)').join(' 16px ');
  return (
    <div style={{ display: 'grid', gridTemplateColumns: tpl, rowGap: 4, alignItems: 'center' }}>
      <div className="node ev"><i>event · {dmy(ev.date)}{ev.time ? ' ' + ev.time : ''}</i><b>{(ev.source || ev.title).split(' · ')[0]}</b><i>tag: {ev.tag}</i></div>
      {f.acts.map(a => (
        <React.Fragment key={a.id}><span className="arr">→</span>
          <div className="node fr"><i>{a.id} · {a.dur} d{f.snet && f.snet.act === a.id ? ' · SNET ' + dm(f.snet.iso) : ''}</i><b>{a.name}</b><i>fragnet</i></div>
        </React.Fragment>
      ))}
      {outTies.map(t => (
        <React.Fragment key={'o' + t.to}><span className="arr">→</span>
          <div className="node tie"><i>{t.to} · tie-in</i><b>{t.toName || nameOf(t.to)}</b><i>existing</i></div>
        </React.Fragment>
      ))}
      {inTies.map(t => {
        const k = f.acts.findIndex(a => a.id === t.to);
        return (
          <div key={'i' + t.from} className="node tie" style={{ gridColumn: 2 * (k + 1) + 1, flexDirection: 'row', alignItems: 'center', gap: 6, padding: '4px 8px' }}>
            <span className="arr" style={{ flex: '0 0 auto' }}>↑</span><span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}><i>{t.from} · tie-in · {t.type || 'FS'} {t.lag | 0}</i><b>{t.fromName || nameOf(t.from)}</b></span>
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
  const [events, setEvents] = useState(() => (demo ? [TIA_EVENT] : loadEvents(key) || []));
  const [cur, setCur] = useState(0);
  const [into, setInto] = useState(null);
  const [proposal, setProposal] = useState(null);
  const [mode, setMode] = useState('sequential');
  const [lib, setLib] = useState(false);
  const ev = events[cur] || null;
  const last = revs[revs.length - 1] || null;
  const nameOf = (id) => { for (let k = revs.length - 1; k >= 0; k--) if (revs[k].byId.has(id)) return revs[k].byId.get(id).name; return id; };

  const saveEvs = (list) => { setEvents(list); if (!demo && !saveEvents(key, list)) ctx.toast('Could not save the event library in this browser'); setProposal(null); };
  const patch = (p) => saveEvs(events.map((e, k) => (k === cur ? { ...e, ...p } : e)));
  const patchF = (p) => patch({ fragnet: { ...ev.fragnet, ...p } });
  const intoIdx = ev ? (into != null ? into : updateBefore(revs, ev)) : -1;
  const intoRev = intoIdx >= 0 ? revs[intoIdx] : null;

  // milestones for the days table: register links first, else the latest revision's milestones (at most 3)
  const msIds = useMemo(() => {
    const r = (reg.milestones || []).map(m => m.act).filter(Boolean);
    return (r.length ? r : last ? milestoneIds(last).filter(id => id !== finishActivity(last)) : []).slice(-3);
  }, [reg, last]);
  const run = useMemo(() => {
    if (demo || !revs.length || !events.length) return null;
    try { return tiaRun(revs, events, msIds, mode === 'single' ? 'single' : 'sequential', mode === 'single' ? revs.length - 1 : undefined); } catch (e) { return { error: e.message, rows: [] }; }
  }, [demo, revs, events, msIds, mode]);

  const doInsert = () => {
    if (!intoRev) return ctx.toast('No update on or before the event date');
    try { setProposal({ ...impact(intoRev, ev, msIds), ev: ev.id }); } catch (e) { ctx.toast('Fragnet could not be scheduled: ' + e.message); }
  };
  const doSave = async () => {
    if (!proposal) return;
    const r = proposal.base;
    if (!r.cid) return ctx.toast('Save the open project as a version first (Projects → Save version); a TIA revision is stored next to it.');
    try {
      const store = createStore({ E: ctx.E, fetchText: async () => '' });
      const p = (await store.projects()).find(x => x.id === r.pid);
      const taken = new Set((p ? p.cutoffs : []).map(c => c.cutoff_date));
      let d = addDaysIso(r.cutoff, 1); while (taken.has(d)) d = addDaysIso(d, 1);
      await store.saveVersion(r.cid, { project: proposal.impacted.project, startDate: r.startDate, label: r.label + ' · TIA ' + ev.id, cutoff_date: d, notes: 'tia ' + ev.id + ' · proposal · source ' + r.label + ' unchanged' });
      forgetRevisions(ctx.project);
      ctx.toast('Saved as new revision "' + r.label + ' · TIA ' + ev.id + '" · ' + r.label + ' unchanged');
    } catch (e) { ctx.toast('Could not save: ' + e.message); }
  };
  const exportPack = () => {
    const html = demo
      ? tiaPackHtml({ mip: 'MIP 3.7', rows: TIA_ROWS.map((x) => ({ ev: { id: x.ev, title: x.title }, window: { n: x.w.slice(1, 2), a: x.into, b: x.w.split('→ ')[1] }, into: { label: x.into }, rows: ['M040', 'M050', 'M060'].map((m, k) => ({ id: m, days: x.d[k] })), sum: x.sum, finish: null })) }, 'Riverside · 30 · TIA pack (demo data)')
      : tiaPackHtml(run, ctx.meta.name + ' · TIA pack');
    download('tia-pack.html', html, 'text/html');
  };

  if (!demo && loading) return <div className="fx"><div className="panel" style={{ padding: 14 }}><span className="cap">Loading revisions…</span></div></div>;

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

  return (
    <div className="fx" data-testid="fx-tia">
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 500px', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0, minWidth: 0 }}>
          <div className="panel" style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0, overflow: 'hidden', position: 'relative' }}>
            <div className="ph"><span className="lbl">Fragnet editor</span><span className="tag sm ink">{MIP_TIA}</span><span className="tag sm warn">proposal</span><span className="cap">{ev ? ev.id + ' · ' : ''}fragnet library holds {demo ? 4 : events.length} event{events.length === 1 && !demo ? '' : 's'}</span><div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" onClick={() => setLib(!lib)} disabled={demo || !events.length}>Library ▾</button>
              <button className="btn sm" type="button" disabled={demo} onClick={() => { saveEvs([...events, blankEvent(events.length + 1, last ? last.ddIso : '2024-01-01')]); setCur(events.length); setInto(null); }}>＋ New event</button>
            </div>
            {lib ? (
              <div className="panel" style={{ position: 'absolute', right: 110, top: 38, zIndex: 20, width: 320, padding: 6, boxShadow: '0 12px 30px -12px rgba(20,40,32,.4)' }}>
                {events.map((e, k) => <button key={k} type="button" className={'cat' + (k === cur ? ' on' : '')} style={{ width: '100%' }} onClick={() => { setCur(k); setInto(null); setProposal(null); setLib(false); }}>{e.id} · {e.title}<b>{dm(e.date)}</b></button>)}
              </div>
            ) : null}
            {!ev ? <div className="foot">No delay events yet. Add one with ＋ New event: a fragnet (activities, links, tie-in points) and the source document it comes from.</div> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 14px', flexGrow: 1, minHeight: 0, overflow: 'auto' }}>
                <NodeStrip ev={ev} nameOf={nameOf} />
                <div style={{ display: 'grid', gridTemplateColumns: '270px minmax(0, 1fr)', gap: 14, flexGrow: 1, minHeight: 0 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                    {demo ? <>
                      <div className="fld"><span className="lbl">Delay event</span><span className="inp">{ev.id} · {ev.title}</span></div>
                      <div className="fld"><span className="lbl">Event date</span><span className="inp mono" style={{ fontSize: 11.5 }}>{dmy(ev.date)} {ev.time}</span></div>
                      <div className="fld"><span className="lbl">Source document</span><span className="inp">{ev.source}</span></div>
                      <div className="fld"><span className="lbl">Tag for concurrency</span><span className="inp">{ev.tag} ▾</span></div>
                      <div className="fld"><span className="lbl">Insert into · update before the event</span><span className="inp" style={{ borderColor: '#14332C' }}>{ev.into} <span style={{ marginLeft: 'auto', color: '#8A8264' }}>▾</span></span></div>
                    </> : <>
                      <div className="fld"><span className="lbl">Delay event</span><span style={{ display: 'flex', gap: 4 }}><input className="inp" style={{ width: 70 }} aria-label="Event id" value={ev.id} onChange={e => patch({ id: e.target.value })} /><input className="inp" aria-label="Event title" value={ev.title} onChange={e => patch({ title: e.target.value })} /></span></div>
                      <div className="fld"><span className="lbl">Event date</span><input className="inp mono" type="date" aria-label="Event date" value={ev.date} onChange={e => { patch({ date: e.target.value, fragnet: { ...f, snet: f.snet ? { ...f.snet, iso: e.target.value } : null } }); setInto(null); }} /></div>
                      <div className="fld"><span className="lbl">Source document</span><input className="inp" aria-label="Source document" value={ev.source} placeholder="SI-000 · site instruction · date" onChange={e => patch({ source: e.target.value })} /></div>
                      <div className="fld"><span className="lbl">Tag for concurrency · reaches the path via</span><span style={{ display: 'flex', gap: 4 }}><select className="inp" aria-label="Tag" value={ev.tag} onChange={e => patch({ tag: e.target.value })}>{TAGS.map(t => <option key={t}>{t}</option>)}</select><select className="inp" aria-label="Via activity" value={ev.via || ''} onChange={e => patch({ via: e.target.value })}><option value="">via —</option>{allActs.map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}</select></span></div>
                      <div className="fld"><span className="lbl">Insert into · update before the event</span><select className="inp" aria-label="Insert into" style={{ borderColor: '#14332C' }} value={intoIdx} onChange={e => { setInto(Number(e.target.value)); setProposal(null); }}>{intoIdx < 0 ? <option value={-1}>no update on or before {dmy(ev.date)}</option> : null}{revs.map((r, k) => <option key={k} value={k}>{r.label} · DD {dmy(r.ddIso)}{k + 1 < revs.length ? ' · W' + (k + 1) : ''}</option>)}</select></div>
                    </>}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid #EAE0CC', borderRadius: 8, overflow: 'hidden' }}>
                      <div className="r h" style={{ gridTemplateColumns: FA }}><span>Activity</span><span>Name</span><span style={{ textAlign: 'right' }}>Dur</span><span>Calendar</span><span /></div>
                      {f.acts.map((a, k) => demo ? (
                        <div key={a.id} className="r" style={{ gridTemplateColumns: FA }}><span className="num">{a.id}</span><span>{a.name}</span><span className="num" style={{ textAlign: 'right' }}>{a.dur} d</span><span className="num mut">{a.cal}</span><span /></div>
                      ) : (
                        <div key={k} className="r" style={{ gridTemplateColumns: FA, height: 28 }}>
                          <input className="inp cellin" aria-label="Fragnet id" value={a.id} onChange={e => patchF({ acts: f.acts.map((x, j) => (j === k ? { ...x, id: e.target.value } : x)) })} />
                          <input className="inp cellin" aria-label="Fragnet name" value={a.name} onChange={e => patchF({ acts: f.acts.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)) })} />
                          <input className="inp cellin" type="number" min="0" aria-label="Duration" value={a.dur} onChange={e => patchF({ acts: f.acts.map((x, j) => (j === k ? { ...x, dur: Number(e.target.value) } : x)) })} />
                          <select className="inp cellin" aria-label="Calendar" value={a.cal || ''} onChange={e => patchF({ acts: f.acts.map((x, j) => (j === k ? { ...x, cal: e.target.value } : x)) })}><option value="">default</option>{Object.keys((intoRev || last || { project: { calendars: {} } }).project.calendars).map(c => <option key={c}>{c}</option>)}</select>
                          <button className="btn ghost sm" type="button" title="Remove" onClick={() => patchF({ acts: f.acts.filter((_, j) => j !== k) })}>×</button>
                        </div>
                      ))}
                      {!demo ? <div style={{ padding: '3px 8px' }}><button className="btn ghost sm" type="button" onClick={() => { const id = 'F-' + String(f.acts.length + 1).padStart(2, '0'); const prev = f.acts[f.acts.length - 1]; patchF({ acts: [...f.acts, { id, name: 'Fragnet activity', dur: 3 }], links: prev ? [...f.links, { from: prev.id, to: id, type: 'FS', lag: 0 }] : f.links }); }}>＋ Activity</button></div> : null}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 0.8fr) minmax(0, 1.2fr)', gap: 8 }}>
                      {[['Links', 'links'], ['Tie-in points', 'ties']].map(([title, k]) => (
                        <div key={k} style={{ display: 'flex', flexDirection: 'column', border: '1px solid #EAE0CC', borderRadius: 8, overflow: 'hidden' }}>
                          <div className="r h" style={{ gridTemplateColumns: demo ? LN_DEMO : LN }}><span>{title}</span><span>Type</span><span style={{ textAlign: 'right' }}>Lag</span><span /></div>
                          {k === 'ties' && f.snet ? <div className="r" style={{ gridTemplateColumns: demo ? LN_DEMO : LN }}><span className="num">{(ev.source || ev.id).split(' · ')[0]} date → {f.snet.act}</span><span className="num">SNET</span><span className="num" style={{ textAlign: 'right' }}>{dm(f.snet.iso)}</span><span /></div> : null}
                          {f[k].map((l, j) => demo ? (
                            <div key={j} className="r" style={{ gridTemplateColumns: demo ? LN_DEMO : LN }}><span className="num">{l.from}{l.fromName ? ' ' + l.fromName : ''} → {l.to}{l.toName ? ' ' + l.toName : ''}</span><span className="num">{l.type}</span><span className="num" style={{ textAlign: 'right' }}>{l.lag}</span><span /></div>
                          ) : (
                            <div key={j} className="r" style={{ gridTemplateColumns: LN, height: 28 }}>
                              <span style={{ display: 'flex', gap: 2 }}>
                                <select className="inp cellin" aria-label="From" value={l.from} onChange={e => patchF({ [k]: f[k].map((x, i) => (i === j ? { ...x, from: e.target.value } : x)) })}>{endpoints.map(id => <option key={id}>{id}</option>)}</select>
                                <select className="inp cellin" aria-label="To" value={l.to} onChange={e => patchF({ [k]: f[k].map((x, i) => (i === j ? { ...x, to: e.target.value } : x)) })}>{endpoints.map(id => <option key={id}>{id}</option>)}</select>
                              </span>
                              <select className="inp cellin" aria-label="Type" value={l.type || 'FS'} onChange={e => patchF({ [k]: f[k].map((x, i) => (i === j ? { ...x, type: e.target.value } : x)) })}>{TYPES.map(t => <option key={t}>{t}</option>)}</select>
                              <input className="inp cellin" type="number" aria-label="Lag" value={l.lag | 0} onChange={e => patchF({ [k]: f[k].map((x, i) => (i === j ? { ...x, lag: Number(e.target.value) } : x)) })} />
                              <button className="btn ghost sm" type="button" title="Remove" onClick={() => patchF({ [k]: f[k].filter((_, i) => i !== j) })}>×</button>
                            </div>
                          ))}
                          {!demo ? <div style={{ padding: '3px 8px' }}><button className="btn ghost sm" type="button" disabled={!f.acts.length} onClick={() => patchF({ [k]: [...f[k], { from: k === 'ties' ? (allActs[0] || f.acts[0]).id : f.acts[0].id, to: f.acts[f.acts.length - 1].id, type: 'FS', lag: 0 }] })}>＋ {k === 'ties' ? 'Tie-in' : 'Link'}</button></div> : null}
                        </div>
                      ))}
                    </div>
                    {proposal && proposal.ev === ev.id ? (
                      <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid #14332C', borderRadius: 8, overflow: 'hidden' }}>
                        <div className="r h" style={{ gridTemplateColumns: 'minmax(0,1fr) 90px 90px 60px' }}><span>Impact · {proposal.base.label}</span><span>Before</span><span>After</span><span style={{ textAlign: 'right' }}>Days</span></div>
                        {proposal.rows.map(r => <div key={r.id} className="r" style={{ gridTemplateColumns: 'minmax(0,1fr) 90px 90px 60px' }}><span>{r.id} {r.name}</span><span className="num">{dmy(r.before)}</span><span className="num">{dmy(r.after)}</span><span className={'num' + (r.days > 0 ? ' up' : ' mut')} style={{ textAlign: 'right' }}>{sgn(r.days)} wd</span></div>)}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderTop: '1px solid #EAE0CC', background: '#F6F0E2', borderRadius: '0 0 10px 10px' }}>
              <span style={{ fontSize: 11.5, color: '#3E4B41' }}><b>Proposal.</b> {demo ? 'rev 06' : intoRev ? intoRev.label : '—'} stays unchanged · result <b>saved as new revision</b> <span className="mono" style={{ fontSize: 10.5 }}>{demo ? 'rev 06 · TIA EV-04' : intoRev && ev ? intoRev.label + ' · TIA ' + ev.id : '—'}</span></span>
              <div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" disabled={demo || !proposal} onClick={() => setProposal(null)}>Discard</button>
              <button className="btn ink sm" type="button" disabled={demo || !ev} onClick={doInsert} data-testid="fx-tia-insert">Insert &amp; reschedule</button>
              <button className="btn primary sm" type="button" disabled={demo || !proposal} onClick={doSave}>Save as new revision</button>
            </div>
          </div>

          <div className="panel t-res" style={{ display: 'flex', flexDirection: 'column', flexShrink: 0, '--n': cols.length }}>
            <div className="ph"><span className="lbl">Days of impact</span><span className="tag sm ink">{MIP_TIA}</span><span className="cap">working days · no currency in this table</span><div style={{ flexGrow: 1 }} />
              <div className="seg"><button type="button" className={'pill' + (mode === 'single' ? ' on' : '')} disabled={demo} onClick={() => setMode('single')}>Per event 3.6</button><button type="button" className={'pill' + (mode !== 'single' ? ' on' : '')} onClick={() => setMode('sequential')}>Sequential 3.7</button></div>
              <button className="btn ghost sm" type="button" disabled={!demo && !run} onClick={exportPack}>⤓ TIA pack .html</button>
            </div>
            <div className="r h" style={{ gridTemplateColumns: RES }}><span>Window</span><span>Event</span><span>Inserted into</span>{cols.map(c => <span key={c} style={{ textAlign: 'right' }}>{c}</span>)}<span style={{ textAlign: 'right' }}>Σ {demo ? 'M060' : 'finish'}</span><span>Saved as</span></div>
            {resRows.map((x, k) => (
              <div key={k} className="r" style={{ gridTemplateColumns: RES, background: x.cur ? '#EFE6D4' : undefined, fontWeight: x.cur ? 600 : undefined }}>
                <span className="num">{x.w}</span><span><b className="mono" style={{ fontSize: 10.5 }}>{x.ev}</b> {x.err || x.title}</span><span className="num">{x.into}</span>
                {x.d.map((v, j) => <span key={j} className={'num' + (v > 0 ? ' up' : ' mut')} style={{ textAlign: 'right' }}>{v == null ? '—' : sgn(v)}</span>)}
                <span className="num" style={{ textAlign: 'right' }}>{sgn(x.sum)}</span>
                <span>{x.saved ? (x.cur ? <span className="tag sm ok">new · {x.saved}</span> : <span className="num mut">{x.saved}</span>) : <span className="num mut">not saved</span>}</span>
              </div>
            ))}
            {!resRows.length ? <div className="foot">Add delay events with fragnets to see days of impact per window.</div> : null}
            <div className="foot"><span>Observed {demo ? 'M060' : 'finish'} movement {demo ? 'rev 01 → rev 07' : revs.length ? revs[0].label + ' → ' + last.label : ''}: <b className="mono" style={{ color: '#16261F' }}>{sgn(observed)} wd</b> · events explain <b className="mono" style={{ color: '#16261F' }}>{sgn(explained)} wd</b>{observed != null && observed - explained ? ' · ' + sgn(observed - explained) + ' wd has no logged event' : ''}</span><div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10 }}>schedule-proven days only · valuation is kept separate</span></div>
          </div>
        </div>
        <EotPanel ctx={ctx} reg={reg} fc={demo ? EOT_REGISTER.forecast : (() => { const o = {}; if (last) for (const m of reg.milestones) if (m.act && last.byId.has(m.act)) o[m.id] = finishIso(last, m.act); return o; })()} last={demo ? null : last} onEdit={() => ctx.go('forensics', 'eot')} onExport={() => exportRegister(reg)} />
      </div>
    </div>
  );
}
Tia.caption = fxCaption;
