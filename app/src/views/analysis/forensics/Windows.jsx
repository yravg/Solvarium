import React, { useMemo, useState } from 'react';
import './forensics.css';
import { usePrepped, projectKey } from './useRevisions.js';
import { fxCaption } from './Compare.jsx';
import { MIP_WINDOW, CONCURRENCY_WORDING, CONCURRENCY_NOTE, windowList, windowPaths, floatErosion, concurrency } from '../../../analysis/forensics/windows.js';
import { MIP_HALFSTEP, RESPONSIBILITY_NOTE, halfStep } from '../../../analysis/forensics/halfStep.js';
import { loadRegister } from '../../../analysis/forensics/eot.js';
import { loadEvents } from '../../../analysis/forensics/tia.js';
import { dmy, dm, fin, sgn, wdDiff, finishIso, finishActivity } from '../../../analysis/forensics/rev.js';
import { WINDOWS, PATHS, EROSION, CONCURRENCY, HALFSTEP } from '../../../analysis/forensics/demo.js';
import { download } from '../../../analysis/forensics/xlsx.js';

const Mip = ({ m }) => <span className="tag sm ink">{m}</span>;
const ER = 'minmax(0,1fr) 108px 108px 36px 108px 36px 120px';
const HS = 'minmax(0,1fr) 42px 42px 42px 56px 58px 38px';

// real-project analysis shared by Windows and Half-step: every window, and the selected one in full
export function useWindows(ctx, sel) {
  const { revs, loading } = usePrepped(ctx);
  const key = projectKey(ctx);
  const data = useMemo(() => {
    if (ctx.isDemo || revs.length < 2) return null;
    const wins = windowList(revs).map(w => { try { const h = halfStep(w.A, w.B, [w.finishId]); return { ...w, P: h.finish ? h.finish.progress : null, R: h.finish ? h.finish.revision : null }; } catch { return { ...w, P: null, R: null }; } });
    return { wins, register: loadRegister(key), events: loadEvents(key) || [] };
  }, [ctx.isDemo, revs, key]);
  const i = data ? (sel == null || sel >= data.wins.length ? data.wins.length - 1 : sel) : 0;
  const cur = useMemo(() => {
    if (!data) return null;
    const w = data.wins[i], paths = windowPaths(w.A, w.B);
    const regActs = data.register ? data.register.milestones.map(m => m.act).filter(Boolean) : null;
    return { w, paths, erosion: floatErosion(w.A, w.B, data.register), conc: concurrency(w.A, w.B, data.events, paths), hs: halfStep(w.A, w.B, regActs && regActs.length ? regActs : null) };
  }, [data, i]);
  return { revs, loading, data, i, cur };
}

function WindowCards({ ctx, data, i, setSel }) {
  const demo = ctx.isDemo;
  const wins = demo ? WINDOWS : data ? data.wins.map(w => ({ label: w.label, dF: w.dF, pair: w.A.label + ' → ' + w.B.label + ' · ' + dm(w.dd), P: w.P, R: w.R })) : [];
  const sum = (k) => wins.reduce((s, w) => s + (w[k] || 0), 0);
  const on = demo ? wins.length - 1 : i;
  const fid = demo ? 'M060' : data ? data.wins[data.wins.length - 1].finishId : '';
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 7, padding: '9px 12px 10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="lbl">Update windows</span><span className="cap">pairs of consecutive updates · {fid} finish movement · half-step split P progress / R revision</span><div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10, color: '#8A8264' }}>Σ {sgn(sum('dF'))} wd = P {sgn(sum('P'))} · R {sgn(sum('R'))}</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(6, Math.max(1, wins.length))}, minmax(0, 1fr))`, gap: 6, maxHeight: 132, overflow: 'auto' }}>
        {wins.map((w, k) => {
          const sel = k === on, fl = demo ? w.flags : null;
          return (
            <button type="button" key={w.label} className={'win' + (sel ? ' on' : '')} onClick={() => setSel && setSel(k)} disabled={demo}>
              <span style={{ display: 'flex', justifyContent: 'space-between' }}><b style={{ fontSize: 12 }}>{w.label}</b><span className={'num' + (sel ? '' : w.dF > 0 ? ' up' : ' mut')} style={sel ? { color: '#FFB9A6' } : undefined}>{w.dF ? sgn(w.dF) + ' wd' : '0 wd'}</span></span>
              <span className="mono" style={{ fontSize: 9.5, color: sel ? '#9DB4A8' : '#8A8264' }}>{w.pair}</span>
              <span className="mono" style={{ fontSize: 9.5, color: sel ? '#F2EBDD' : '#5C6B60' }}>P {sgn(w.P)} · R {sgn(w.R)}{fl ? ' · ⚑ ' + fl : ''}</span>
            </button>
          );
        })}
        {!wins.length ? <span className="cap">Save at least two versions of this project to see update windows.</span> : null}
      </div>
    </div>
  );
}

function PathRow({ lbl, rev, chips }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
      <div style={{ flex: '0 0 84px', display: 'flex', flexDirection: 'column', gap: 1 }}><span className="lbl">{lbl}</span><b style={{ fontSize: 12.5 }}>{rev.label}</b><span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>DD {rev.dd}</span></div>
      {chips.map((c, k) => (
        <React.Fragment key={c.id + k}>
          {k ? <span className="arr">→</span> : null}
          <div className={'chip ' + (c.cls === 'end' ? '' : c.cls)} style={c.cls === 'end' || c.end ? { borderColor: '#14332C' } : undefined} title={c.name}>
            <i>{c.was ? c.id + ' ← ' + c.was : c.id}</i><b>{c.name}</b><i className={c.up ? 'up' : undefined}>{c.efTxt}</i>
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}
// long paths: keep the first chips and the tail so the row stays readable
const squeeze = (chips, n = 7) => (chips.length <= n ? chips : [...chips.slice(0, 2), { id: '…', name: '+' + (chips.length - n + 1) + ' more', efTxt: 'on the path', cls: '' }, ...chips.slice(chips.length - (n - 3))]);

function PathPanel({ ctx, cur }) {
  const demo = ctx.isDemo;
  let P = PATHS;
  if (!demo && cur) {
    const { paths, w } = cur, last = (a) => a.length - 1;
    const map = (arr, r) => arr.map((c, k) => ({ ...c, efTxt: k === last(arr) ? fin(c.ef) : 'EF ' + dm(c.ef) + ' · TF ' + (c.tf == null ? '—' : sgn(c.tf)), end: k === last(arr), up: k === last(arr) && r === 'B' && c.ef > paths.before[last(paths.before)].ef }));
    P = {
      A: { label: w.A.label, dd: dmy(w.A.ddIso) }, B: { label: w.B.label, dd: dmy(w.B.ddIso) },
      before: squeeze(map(paths.before, 'A')), after: squeeze(map(paths.after, 'B')),
      summary: {
        counts: [paths.entered.length, paths.left.length, paths.done.length, paths.ren.length],
        entered: paths.entered.map(c => c.id).join(', ') || '—', left: paths.left.map(c => c.id + ' ' + c.name + (c.tfNow != null ? ', TF now ' + sgn(c.tfNow) : '')).join('; ') || '—',
        completed: paths.done.map(c => c.id).join(', ') || '—', renumbered: paths.ren.map(c => c.was + ' → ' + c.id).join(', ') || '—', volatility: paths.volatility.join(' / '),
      },
    };
  }
  const s = P.summary;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="ph"><span className="lbl">Longest path · {demo ? 'W6' : cur ? cur.w.label : '—'}</span><Mip m={MIP_WINDOW} /><span className="cap">{P.A.label} → {P.B.label} · remaining work · traced on the minute CPM</span><div style={{ flexGrow: 1 }} />
        <span className="tag sm" style={{ borderColor: '#2F6B4F', background: '#EEF4EF', color: '#2F6B4F' }}>entered</span><span className="tag sm bad" style={{ borderStyle: 'dashed' }}>left</span><span className="tag sm warn">renumbered</span><span className="tag sm" style={{ opacity: .6 }}>completed</span>
      </div>
      {!demo && !cur ? <div className="foot">Save at least two versions of this project to trace the longest path per window.</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 14px' }}>
          <PathRow lbl="Before" rev={P.A} chips={P.before} />
          <PathRow lbl="After" rev={P.B} chips={P.after} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '7px 10px', borderRadius: 8, background: '#F6F0E2', fontSize: 11.5, color: '#3E4B41', flexWrap: 'wrap' }}>
            <span><b>{s.counts[0]}</b> entered · {s.entered}</span><span><b>{s.counts[1]}</b> left · {s.left}</span><span><b>{s.counts[2]}</b> completed · {s.completed}</span><span><b>{s.counts[3]}</b> renumbered, matched · {s.renumbered}</span><div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10, color: '#8A8264' }}>path volatility {s.volatility}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function ErosionPanel({ ctx, cur }) {
  const demo = ctx.isDemo;
  const rows = demo ? EROSION : cur ? cur.erosion.map(e => ({ name: e.id + ' ' + e.name, contract: fin(e.contract), finA: fin(e.finA), tfA: e.tfA, finB: fin(e.finB), tfB: e.tfB, erosion: e.erosion })) : [];
  const A = demo ? 'rev 06' : cur ? cur.w.A.label : '—', B = demo ? 'rev 07' : cur ? cur.w.B.label : '—';
  const neg = (v) => (v != null && v < 0 ? ' up' : '');
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="ph"><span className="lbl">Milestone float erosion · {demo ? 'W6' : cur ? cur.w.label : '—'}</span><Mip m={MIP_WINDOW} /><span className="cap">float to contract date · contract dates from the Contract / EoT register · working days</span></div>
      <div className="r h" style={{ gridTemplateColumns: ER }}><span>Milestone</span><span>Contract date</span><span>{A} finish</span><span style={{ textAlign: 'right' }}>TF</span><span>{B} finish</span><span style={{ textAlign: 'right' }}>TF</span><span>Erosion</span></div>
      {rows.map((r, k) => (
        <div key={r.name} className="r" style={{ gridTemplateColumns: ER, fontWeight: r.bold || k === rows.length - 1 ? 600 : undefined, borderBottom: k === rows.length - 1 ? 0 : undefined }}>
          <span>{r.name}</span><span className="num">{r.contract}</span><span className="num">{r.finA}</span><span className={'num' + neg(r.tfA)} style={{ textAlign: 'right' }}>{sgn(r.tfA)}</span>
          <span className="num">{r.finB}</span><span className={'num' + neg(r.tfB)} style={{ textAlign: 'right' }}>{sgn(r.tfB)}</span>
          <span className={'num' + (r.erosion < 0 ? ' up' : r.erosion > 0 ? ' dn' : ' mut')} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><i className="bar" style={{ width: Math.min(60, Math.abs(r.erosion || 0) * 10), background: r.erosion > 0 ? '#2F6B4F' : '#D9482B' }} />{r.erosion == null ? '—' : sgn(r.erosion) + ' wd'}</span>
        </div>
      ))}
      {!rows.length ? <div className="foot">No contract milestones linked yet. Add them in Forensics → EoT register (contract dates are typed, never computed).</div> : null}
    </div>
  );
}

function ConcurrencyPanel({ ctx, cur }) {
  const demo = ctx.isDemo;
  const c = demo ? { flag: true, cap: CONCURRENCY.cap, events: CONCURRENCY.events } : cur && cur.conc.flag ? {
    flag: true, cap: cur.w.label + ' · ' + cur.conc.events.length + ' tagged events reach the longest path' + (cur.conc.overlap ? ', ' + dm(cur.conc.overlap[0]) + ' – ' + dmy(cur.conc.overlap[1]) : ''),
    events: cur.conc.events.map(e => ({ id: e.id, title: e.title, line: 'tag: ' + e.tag + ' · via ' + e.via + ' · ' + dm(e.from || e.date) + ' – ' + dm(e.to || e.from || e.date) })),
  } : null;
  if (!c) return <div className="panel" style={{ padding: '10px 14px' }}><span className="cap">Concurrency · no flag in {cur ? cur.w.label : 'this window'}: fewer than two parties' tagged events reach the longest path. Tag events in the TIA event library.</span></div>;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 7, padding: '10px 14px', borderColor: '#E3CB94', boxShadow: 'inset 3px 0 0 #C08A1E' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="tag warn">⚑ {CONCURRENCY_WORDING}</span><span className="cap">{c.cap}</span><div style={{ flexGrow: 1 }} />
        <button className="btn sm" type="button" onClick={() => ctx.go('forensics', 'tia')}>Open event log</button>
        <button className="btn ghost sm" type="button" onClick={() => download('concurrency-flag.csv', [['id', 'event', 'detail'], ...c.events.map(e => [e.id, e.title, e.line])].map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\n') + '\n', 'text/csv')}>Export</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        {c.events.map(e => (
          <div key={e.id} style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '6px 10px', border: '1px solid #EAE0CC', borderRadius: 8, background: '#FFFDF6' }}>
            <span style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}><b className="mono" style={{ fontSize: 11 }}>{e.id}</b><span style={{ fontSize: 12, fontWeight: 600 }}>{e.title}</span></span>
            <span className="mono" style={{ fontSize: 10, color: '#8A8264' }}>{e.line}</span>
          </div>
        ))}
      </div>
      <span style={{ fontSize: 11, color: '#9A6B12' }}>{CONCURRENCY_NOTE}</span>
    </div>
  );
}

// Half-step waterfall (MIP 3.4) — right column of the Windows artboard; the Half-step sub-tab shows it alone.
export function HalfStepPanel({ ctx, cur, revs }) {
  const demo = ctx.isDemo;
  let H = HALFSTEP;
  if (!demo && cur) {
    const h = cur.hs, f = h.finish, B = cur.w.B;
    const fid = f ? f.id : finishActivity(B), first = revs[0], ref = first && first.byId.has(fid) ? finishIso(first, fid) : f && f.a;
    const off = (iso) => wdDiff(B, ref, iso);
    H = {
      w: cur.w.label, A: h.A.label, B: h.B.label, ref: (first ? first.label : '') + ' finish ' + dmy(ref), fid,
      bars: f ? { a: off(f.a), p: f.progress, r: f.revision, b: off(f.b) } : null,
      aFin: f && dmy(f.a), sFin: f && dmy(f.s), bFin: f && dmy(f.b), progress: f && f.progress, revision: f && f.revision, total: f && f.total,
      rows: h.rows.map(r => ({ name: r.id + ' ' + r.name, a: dm(r.a), s: dm(r.s), b: dm(r.b), progress: r.progress, revision: r.revision, total: r.total, bold: r.finish })),
      options: h.optionsChanged ? 'revision effect includes 1 scheduling-option change · ' + h.optionsChanged.join(' → ').toLowerCase() + ' · see Compare' : 'no scheduling-option change between the two updates',
    };
  }
  const b = H && H.bars, top = b ? Math.max(1, b.a, b.a + b.p, b.b) : 1, k = 143 / top;
  const seg = (lo, hi) => ({ bottom: Math.max(0, Math.min(lo, hi)) * k, height: Math.max(2, Math.abs(hi - lo) * k) });
  return (
    <div className="panel t-hs" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
      <div className="ph"><span className="lbl">Half-step · {demo ? H.w : cur ? cur.w.label : '—'}</span><Mip m={MIP_HALFSTEP} /><span className="cap">bifurcated</span></div>
      {!demo && !cur ? <div className="foot">Save at least two versions of this project to split progress from revisions.</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 14px 12px', flexGrow: 1, minHeight: 0 }}>
          <span style={{ fontSize: 11.5, lineHeight: 1.5, color: '#3E4B41' }}><b>A*</b> = {H.A} plus only the actual progress reported in {H.B} (no logic, duration, constraint or option revisions), rescheduled on the minute CPM.</span>
          {b ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="lbl">{demo ? 'M060 Handover' : H.fid} · wd after {H.ref}</span>
              <div style={{ position: 'relative', height: 176, borderBottom: '1px solid #D8CDB8', display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', columnGap: 18, padding: '0 8px' }}>
                {[b.a, b.a + b.p, b.b].map((v, j) => <div key={j} style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(0, v) * k, borderTop: '1px dashed #E0D6C2' }} />)}
                {[[0, b.a, '#14332C', sgn(b.a), '#16261F'], [b.a, b.a + b.p, '#C08A1E', sgn(b.p), '#9A6B12'], [b.a + b.p, b.b, '#D9482B', sgn(b.r), '#B23A20'], [0, b.b, '#14332C', sgn(b.b), '#16261F']].map(([lo, hi, bg, t, col], j) => {
                  const g = seg(lo, hi);
                  return <div key={j} style={{ position: 'relative' }}><div style={{ position: 'absolute', left: 0, right: 0, bottom: g.bottom, height: g.height, borderRadius: j === 0 || j === 3 ? '3px 3px 0 0' : 3, background: bg }} /><span className="num" style={{ position: 'absolute', left: 0, right: 0, bottom: g.bottom + g.height + 4, textAlign: 'center', fontWeight: 600, color: col }}>{t}</span></div>;
                })}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', columnGap: 18, padding: '0 8px', textAlign: 'center' }}>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><b style={{ fontSize: 11.5 }}>{H.A} finish</b><span className="num mut">{H.aFin}</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><b style={{ fontSize: 11.5, color: '#9A6B12' }}>Progress effect</b><span className="num mut">A* {H.sFin}</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><b style={{ fontSize: 11.5, color: '#B23A20' }}>Revision effect</b><span className="num mut">{H.B} − A*</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><b style={{ fontSize: 11.5 }}>{H.B} finish</b><span className="num mut">{H.bFin}</span></span>
              </div>
            </div>
          ) : null}
          <span className="tag ok" style={{ alignSelf: 'flex-start' }}><span className="dot" />progress {sgn(H.progress)} + revision {sgn(H.revision)} = total {sgn(H.total)} wd · to the day</span>
          <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid #EAE0CC', borderRadius: 8, overflow: 'auto', minHeight: 0 }}>
            <div className="r h" style={{ gridTemplateColumns: HS, columnGap: 8 }}><span>Milestone</span><span>{H.A}</span><span>A*</span><span>{H.B}</span><span style={{ textAlign: 'right' }}>Progress</span><span style={{ textAlign: 'right' }}>Revision</span><span style={{ textAlign: 'right' }}>Total</span></div>
            {H.rows.map((r, j) => (
              <div key={r.name} className="r" style={{ gridTemplateColumns: HS, columnGap: 8, fontWeight: r.bold ? 600 : undefined, borderBottom: j === H.rows.length - 1 ? 0 : undefined }}>
                <span>{r.name}</span><span className="num">{r.a}</span><span className="num">{r.s}</span><span className="num">{r.b}</span>
                <span className="num" style={{ textAlign: 'right', color: '#9A6B12' }}>{sgn(r.progress)}</span><span className="num up" style={{ textAlign: 'right' }}>{sgn(r.revision)}</span><span className="num" style={{ textAlign: 'right', fontWeight: 600 }}>{sgn(r.total)}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '9px 12px', border: '1px solid #E3CB94', borderRadius: 8, background: '#FBF1DC' }}>
            <b style={{ fontSize: 12, color: '#9A6B12' }}>⚠ {RESPONSIBILITY_NOTE}</b>
            <span style={{ fontSize: 11, lineHeight: 1.5, color: '#5C6B60' }}>The split says how much movement came from reported progress and how much from plan revisions. It does not say who caused either.</span>
            <span className="mono" style={{ fontSize: 10, color: '#8A8264' }}>{H.options}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Windows({ ctx }) {
  const [sel, setSel] = useState(null);
  const { revs, loading, data, i, cur } = useWindows(ctx, sel);
  if (!ctx.isDemo && loading) return <div className="fx"><div className="panel" style={{ padding: 14 }}><span className="cap">Loading revisions…</span></div></div>;
  return (
    <div className="fx" data-testid="fx-windows">
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 468px', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0, minWidth: 0 }}>
          <WindowCards ctx={ctx} data={data} i={i} setSel={setSel} />
          <PathPanel ctx={ctx} cur={cur} />
          <ErosionPanel ctx={ctx} cur={cur} />
          <ConcurrencyPanel ctx={ctx} cur={cur} />
        </div>
        <HalfStepPanel ctx={ctx} cur={cur} revs={revs} />
      </div>
    </div>
  );
}
Windows.caption = fxCaption;
