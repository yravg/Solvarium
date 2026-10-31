import React, { useMemo, useState } from 'react';
import './forensics.css';
import { usePrepped, projectKey, tiaStoreFor } from './useRevisions.js';
import { fxCaption, showInGantt } from './Compare.jsx';
import { MIP_WINDOW, CONCURRENCY_WORDING, CONCURRENCY_NOTE, windowList, windowPaths, floatErosion, floatTrend, concurrency, windowEvents } from '../../../analysis/forensics/windows.js';
import { MIP_HALFSTEP, RESPONSIBILITY_NOTE, halfStep } from '../../../analysis/forensics/halfStep.js';
import { loadRegister } from '../../../analysis/forensics/eot.js';
import { PARTIES } from '../../../analysis/forensics/tia.js';
import { dmy, dm, fin, sgn, wdDiff, finishIso, finishActivity } from '../../../analysis/forensics/rev.js';
import { WINDOWS, PATHS, EROSION, CONCURRENCY, HALFSTEP } from '../../../analysis/forensics/demo.js';
import { download } from '../../../analysis/forensics/xlsx.js';
import { tr } from '../../../i18n/index.js';

const Mip = ({ m }) => <span className="tag sm ink">{m}</span>;
const ER = 'minmax(0,1fr) 108px 108px 36px 108px 36px 120px 96px';
const HS = 'minmax(0,1fr) 42px 42px 42px 56px 58px 38px';

// real-project analysis shared by Windows and Half-step: every window, and the selected one in full
export function useWindows(ctx, sel) {
  const { revs, loading, skipped } = usePrepped(ctx);
  const key = projectKey(ctx);
  const [ver, setVer] = useState(0); // bumps after a party tag is changed in the delay list
  const data = useMemo(() => {
    if (ctx.isDemo || revs.length < 2) return null;
    const wins = windowList(revs).map(w => { try { const h = halfStep(w.A, w.B, [w.finishId]); return { ...w, P: h.finish ? h.finish.progress : null, R: h.finish ? h.finish.revision : null }; } catch { return { ...w, P: null, R: null }; } });
    const register = loadRegister(key, ctx.project, ctx.startDate);
    return { wins, register, events: tiaStoreFor(ctx).events(), trend: floatTrend(revs, register) };
  }, [ctx.isDemo, revs, key, ver]);
  // T-32-04 · retag one event from the delay list: saved with the TIA events (the event log shows the same tag)
  const retag = (ev, tag) => {
    const { onPath, ...clean } = ev;
    if (!tiaStoreFor(ctx).saveEvent({ ...clean, tag })) { ctx.toast(tr('forensics.could_not_save_the_event_library_in')); return; }
    setVer(v => v + 1);
  };
  const i = data ? (sel == null || sel >= data.wins.length ? data.wins.length - 1 : sel) : 0;
  const cur = useMemo(() => {
    if (!data) return null;
    const w = data.wins[i], paths = windowPaths(w.A, w.B);
    const regActs = data.register ? data.register.milestones.map(m => m.act).filter(Boolean) : null;
    return { w, paths, erosion: floatErosion(w.A, w.B, data.register), conc: concurrency(w.A, w.B, data.events, paths), delays: windowEvents(w.A, w.B, data.events, paths), hs: halfStep(w.A, w.B, regActs && regActs.length ? regActs : null) };
  }, [data, i]);
  return { revs, loading, data, i, cur, skipped, retag };
}

function WindowCards({ ctx, data, i, setSel }) {
  const demo = ctx.isDemo;
  const wins = demo ? WINDOWS : data ? data.wins.map(w => ({ label: w.label, dF: w.dF, pair: w.A.label + ' → ' + w.B.label + ' · ' + dm(w.dd), P: w.P, R: w.R })) : [];
  const sum = (k) => wins.reduce((s, w) => s + (w[k] || 0), 0);
  const on = demo ? wins.length - 1 : i;
  const fid = demo ? 'M060' : data ? data.wins[data.wins.length - 1].finishId : '';
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 7, padding: '9px 12px 10px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="lbl">{tr('forensics.update_windows_2')}</span><span className="cap">{tr('forensics.pairs_of_consecutive_updates_finish', { fid })}</span><div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>Σ {sgn(sum('dF'))} wd = P {sgn(sum('P'))} · R {sgn(sum('R'))}</span></div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(6, Math.max(1, wins.length))}, minmax(0, 1fr))`, gap: 6, maxHeight: 132, overflow: 'auto' }}>
        {wins.map((w, k) => {
          const sel = k === on, fl = demo ? w.flags : null;
          return (
            <button type="button" key={w.label} className={'win' + (sel ? ' on' : '')} onClick={() => setSel && setSel(k)} disabled={demo}>
              <span style={{ display: 'flex', justifyContent: 'space-between' }}><b style={{ fontSize: 12 }}>{w.label}</b><span className={'num' + (sel ? '' : w.dF > 0 ? ' up' : ' mut')} style={sel ? { color: '#FFB9A6' } : undefined}>{w.dF ? sgn(w.dF) + ' wd' : '0 wd'}</span></span>
              <span className="mono" style={{ fontSize: 9.5, color: sel ? 'var(--ink-muted)' : 'var(--muted)' }}>{w.pair}</span>
              <span className="mono" style={{ fontSize: 9.5, color: sel ? 'var(--on-ink)' : 'var(--muted)' }}>P {sgn(w.P)} · R {sgn(w.R)}{fl ? ' · ⚑ ' + fl : ''}</span>
            </button>
          );
        })}
        {!wins.length ? <span className="cap">{tr('forensics.save_at_least_two_versions_of_this_4')}</span> : null}
      </div>
    </div>
  );
}

function PathRow({ lbl, rev, chips }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
      <div style={{ flex: '0 0 84px', display: 'flex', flexDirection: 'column', gap: 1 }}><span className="lbl">{lbl}</span><b style={{ fontSize: 12.5 }}>{rev.label}</b><span className="mono" style={{ fontSize: 9.5, color: 'var(--muted)' }}>DD {rev.dd}</span></div>
      {chips.map((c, k) => (
        <React.Fragment key={c.id + k}>
          {k ? <span className="arr">→</span> : null}
          <div className={'chip ' + (c.cls === 'end' ? '' : c.cls)} style={c.cls === 'end' || c.end ? { borderColor: '#171717' } : undefined} title={c.name}>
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
        entered: paths.entered.map(c => c.id).join(', ') || '—', left: paths.left.map(c => c.id + ' ' + c.name + (c.tfNow != null ? tr('forensics.tf_now', { v0: sgn(c.tfNow) }) : '')).join('; ') || '—',
        completed: paths.done.map(c => c.id).join(', ') || '—', renumbered: paths.ren.map(c => c.was + ' → ' + c.id).join(', ') || '—', volatility: paths.volatility.join(' / '),
      },
    };
  }
  const s = P.summary;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="ph"><span className="lbl">{tr('forensics.longest_path', { v0: demo ? 'W6' : cur ? cur.w.label : '—' })}</span><Mip m={MIP_WINDOW} /><span className="cap">{tr('forensics.remaining_work_traced_on_the_minute_cpm', { label: P.A.label, label_: P.B.label })}</span><div style={{ flexGrow: 1 }} />
        <button className="btn ghost sm" type="button" data-testid="fx-window-gantt" disabled={!demo && !cur} onClick={() => showInGantt(ctx, (demo ? P.after : cur.paths.after).map(c => c.id).filter(id => id !== '…'), tr('forensics.longest_path', { v0: demo ? 'W6' : cur.w.label }))}>{tr('forensics.show_in_gantt')}</button>
        <span className="tag sm" style={{ borderColor: 'var(--ok)', background: '#EEF4EF', color: 'var(--ok-ink)' }}>{tr('forensics.entered')}</span><span className="tag sm bad" style={{ borderStyle: 'dashed' }}>{tr('forensics.left')}</span><span className="tag sm warn">{tr('forensics.renumbered')}</span><span className="tag sm" style={{ opacity: .6 }}>{tr('forensics.completed')}</span>
      </div>
      {!demo && !cur ? <div className="foot">{tr('forensics.save_at_least_two_versions_of_this_5')}</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 14px' }}>
          <PathRow lbl={tr('forensics.before')} rev={P.A} chips={P.before} />
          <PathRow lbl={tr('forensics.after')} rev={P.B} chips={P.after} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '7px 10px', borderRadius: 8, background: 'var(--card)', fontSize: 11.5, color: 'var(--text-2)', flexWrap: 'wrap' }}>
            <span><b>{s.counts[0]}</b>{' '}{tr('forensics.entered_2', { entered: s.entered })}</span><span><b>{s.counts[1]}</b>{' '}{tr('forensics.left_2', { left: s.left })}</span><span><b>{s.counts[2]}</b>{' '}{tr('forensics.completed_2', { completed: s.completed })}</span><span><b>{s.counts[3]}</b>{' '}{tr('forensics.renumbered_matched', { renumbered: s.renumbered })}</span><div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{tr('forensics.path_volatility', { volatility: s.volatility })}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// float of one milestone across every version: a line over the zero-float axis, below zero in red
function FloatSpark({ pts }) {
  const v = pts.map(p => p.tf).filter(t => t != null);
  if (v.length < 2) return <span className="mut">—</span>;
  const W = 90, H = 20, lo = Math.min(0, ...v), hi = Math.max(0, ...v), span = hi - lo || 1;
  const X = (i) => 3 + i * (W - 6) / (pts.length - 1), Y = (t) => 2 + (hi - t) * (H - 4) / span;
  const d = pts.map((p, i) => (p.tf == null ? null : [X(i), Y(p.tf)])).filter(Boolean).map((q, k) => (k ? 'L' : 'M') + q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
  const last = v[v.length - 1];
  return (
    <svg width={W} height={H} data-testid="fx-float-trend" aria-label={tr('forensics.float_trend_aria', { v0: pts.map(p => p.label + ' ' + (p.tf == null ? '—' : sgn(p.tf))).join(', ') })}>
      <line x1="0" x2={W} y1={Y(0)} y2={Y(0)} stroke="var(--track)" />
      <path d={d} fill="none" stroke={last < 0 ? 'var(--bad)' : 'var(--ok)'} strokeWidth="1.5" />
      {pts.map((p, i) => (p.tf == null ? null : <circle key={i} cx={X(i)} cy={Y(p.tf)} r="1.8" fill={p.tf < 0 ? 'var(--bad)' : 'var(--ink)'}><title>{p.label + ': ' + sgn(p.tf) + ' wd'}</title></circle>))}
    </svg>);
}

function ErosionPanel({ ctx, cur, trend }) {
  const tOf = new Map((trend || []).map(t => [t.id, t.points]));
  const demo = ctx.isDemo;
  const rows = demo ? EROSION : cur ? cur.erosion.map(e => ({ trend: tOf.get(e.id), name: e.id + ' ' + e.name, contract: fin(e.contract), finA: fin(e.finA), tfA: e.tfA, finB: fin(e.finB), tfB: e.tfB, erosion: e.erosion })) : [];
  const A = demo ? 'rev 06' : cur ? cur.w.A.label : '—', B = demo ? 'rev 07' : cur ? cur.w.B.label : '—';
  const neg = (v) => (v != null && v < 0 ? ' up' : '');
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="ph"><span className="lbl">{tr('forensics.milestone_float_erosion', { v0: demo ? 'W6' : cur ? cur.w.label : '—' })}</span><Mip m={MIP_WINDOW} /><span className="cap">{tr('forensics.float_to_contract_date_contract_dates')}</span></div>
      <div className="r h" style={{ gridTemplateColumns: ER }}><span>{tr('forensics.milestone')}</span><span>{tr('forensics.contract_date')}</span><span>{tr('forensics.finish_4', { A })}</span><span style={{ textAlign: 'right' }}>TF</span><span>{tr('forensics.finish_5', { B })}</span><span style={{ textAlign: 'right' }}>TF</span><span>{tr('forensics.erosion')}</span><span>{tr('forensics.float_trend')}</span></div>
      {rows.map((r, k) => (
        <div key={r.name} className="r" style={{ gridTemplateColumns: ER, fontWeight: r.bold || k === rows.length - 1 ? 600 : undefined, borderBottom: k === rows.length - 1 ? 0 : undefined }}>
          <span>{r.name}</span><span className="num">{r.contract}</span><span className="num">{r.finA}</span><span className={'num' + neg(r.tfA)} style={{ textAlign: 'right' }}>{sgn(r.tfA)}</span>
          <span className="num">{r.finB}</span><span className={'num' + neg(r.tfB)} style={{ textAlign: 'right' }}>{sgn(r.tfB)}</span>
          <span className={'num' + (r.erosion < 0 ? ' up' : r.erosion > 0 ? ' dn' : ' mut')} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><i className="bar" style={{ width: Math.min(60, Math.abs(r.erosion || 0) * 10), background: r.erosion > 0 ? 'var(--ok)' : 'var(--bad)' }} />{r.erosion == null ? '—' : sgn(r.erosion) + ' wd'}</span>
          <span>{r.trend ? <FloatSpark pts={r.trend} /> : null}</span>
        </div>
      ))}
      {!rows.length ? <div className="foot">{tr('forensics.no_contract_milestones_linked_yet_add')}</div> : null}
    </div>
  );
}

// T-32-04 · the window's delay events with a party picker each; employer + contractor both on the path = the flag
function DelayList({ ctx, cur, retag }) {
  if (ctx.isDemo || !cur) return null;
  const L = cur.delays, DG = '58px minmax(0,1fr) 104px 64px 118px';
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }} data-testid="fx-delay-list">
      <div className="ph"><span className="lbl">{tr('forensics.delay_list')}</span><span className="cap">{tr('forensics.delay_list_cap', { label: cur.w.label })}</span><div style={{ flexGrow: 1 }} />
        {cur.conc.flag ? <span className="tag sm warn" data-testid="fx-delay-concurrent">⚑ {tr('forensics.concurrent_delay')}</span> : null}
        <button className="btn ghost sm" type="button" onClick={() => ctx.go('forensics', 'tia')}>{tr('forensics.open_event_log')}</button></div>
      {!L.length ? <div className="r"><span className="cap">{tr('forensics.delay_list_empty')}</span></div> : <>
        <div className="r h" style={{ gridTemplateColumns: DG }}><span>ID</span><span>{tr('forensics.event')}</span><span>{tr('forensics.dates')}</span><span>{tr('forensics.delay_via')}</span><span>{tr('forensics.party')}</span></div>
        {L.map(e => (
          <div key={e.id} className="r" style={{ gridTemplateColumns: DG }} data-testid="fx-delay-row">
            <span className="mono">{e.id}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title}</span>
            <span className="mono">{dm(e.from || e.date)} – {dm(e.to || e.from || e.date)}</span>
            <span className={'mono' + (e.onPath ? '' : ' mut')} title={e.onPath ? tr('forensics.via_on_path') : tr('forensics.via_off_path')}>{e.via || '—'}{e.onPath ? ' ●' : ''}</span>
            <select className="inp cellin" aria-label={tr('forensics.party')} value={e.tag || 'neutral'} onChange={ev => retag(e, ev.target.value)} data-testid="fx-delay-party">
              {PARTIES.map(p => <option key={p} value={p}>{tr('forensics.party_' + p)}</option>)}</select>
          </div>))}
      </>}
    </div>
  );
}

function ConcurrencyPanel({ ctx, cur }) {
  const demo = ctx.isDemo;
  const c = demo ? { flag: true, cap: CONCURRENCY.cap, events: CONCURRENCY.events } : cur && cur.conc.flag ? {
    flag: true, cap: tr('forensics.tagged_events_reach_the_longest_path', { label: cur.w.label, length: cur.conc.events.length, v2: cur.conc.overlap ? ', ' + dm(cur.conc.overlap[0]) + ' – ' + dmy(cur.conc.overlap[1]) : '' }),
    events: cur.conc.events.map(e => ({ id: e.id, title: e.title, line: tr('forensics.tag_via', { tag: e.tag, via: e.via, v2: dm(e.from || e.date), v3: dm(e.to || e.from || e.date) }) })),
  } : null;
  if (!c) return <div className="panel" style={{ padding: '10px 14px' }}><span className="cap">{tr('forensics.concurrency_no_flag_in_fewer_than_two', { v0: cur ? cur.w.label : tr('forensics.this_window') })}</span></div>;
  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 7, padding: '10px 14px', borderColor: 'var(--line)', boxShadow: 'inset 3px 0 0 #C08A1E' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="tag warn">⚑ {CONCURRENCY_WORDING}</span><span className="cap">{c.cap}</span><div style={{ flexGrow: 1 }} />
        <button className="btn sm" type="button" onClick={() => ctx.go('forensics', 'tia')}>{tr('forensics.open_event_log')}</button>
        <button className="btn ghost sm" type="button" onClick={() => download('concurrency-flag.csv', [['id', 'event', 'detail'], ...c.events.map(e => [e.id, e.title, e.line])].map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\n') + '\n', 'text/csv')}>{tr('forensics.export')}</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        {c.events.map(e => (
          <div key={e.id} style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '6px 10px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--surface)' }}>
            <span style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}><b className="mono" style={{ fontSize: 11 }}>{e.id}</b><span style={{ fontSize: 12, fontWeight: 600 }}>{e.title}</span></span>
            <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{e.line}</span>
          </div>
        ))}
      </div>
      <span style={{ fontSize: 11, color: 'var(--warn-ink)' }}>{CONCURRENCY_NOTE}</span>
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
      options: h.optionsChanged ? tr('forensics.revision_effect_includes_1_scheduling', { v0: h.optionsChanged.join(' → ').toLowerCase() }) : tr('forensics.no_scheduling_option_change_between_the'),
    };
  }
  const b = H && H.bars, top = b ? Math.max(1, b.a, b.a + b.p, b.b) : 1, k = 143 / top;
  const seg = (lo, hi) => ({ bottom: Math.max(0, Math.min(lo, hi)) * k, height: Math.max(2, Math.abs(hi - lo) * k) });
  return (
    <div className="panel t-hs" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
      <div className="ph"><span className="lbl">{tr('forensics.half_step', { v0: demo ? H.w : cur ? cur.w.label : '—' })}</span><Mip m={MIP_HALFSTEP} /><span className="cap">{tr('forensics.bifurcated')}</span></div>
      {!demo && !cur ? <div className="foot">{tr('forensics.save_at_least_two_versions_of_this_6')}</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '10px 14px 12px', flexGrow: 1, minHeight: 0 }}>
          <span style={{ fontSize: 11.5, lineHeight: 1.5, color: 'var(--text-2)' }}><b>A*</b>{' '}{tr('forensics.plus_only_the_actual_progress_reported', { A: H.A, B: H.B })}</span>
          {b ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="lbl">{tr('forensics.wd_after', { v0: demo ? 'M060 Handover' : H.fid, ref: H.ref })}</span>
              <div style={{ position: 'relative', height: 176, borderBottom: '1px solid var(--line-2)', display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', columnGap: 18, padding: '0 8px' }}>
                {[b.a, b.a + b.p, b.b].map((v, j) => <div key={j} style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(0, v) * k, borderTop: '1px dashed var(--line)' }} />)}
                {[[0, b.a, '#171717', sgn(b.a), '#171717'], [b.a, b.a + b.p, '#C08A1E', sgn(b.p), '#9A6B12'], [b.a + b.p, b.b, '#C2410C', sgn(b.r), '#B23A20'], [0, b.b, '#171717', sgn(b.b), '#171717']].map(([lo, hi, bg, t, col], j) => {
                  const g = seg(lo, hi);
                  return <div key={j} style={{ position: 'relative' }}><div style={{ position: 'absolute', left: 0, right: 0, bottom: g.bottom, height: g.height, borderRadius: j === 0 || j === 3 ? '3px 3px 0 0' : 3, background: bg }} /><span className="num" style={{ position: 'absolute', left: 0, right: 0, bottom: g.bottom + g.height + 4, textAlign: 'center', fontWeight: 600, color: col }}>{t}</span></div>;
                })}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', columnGap: 18, padding: '0 8px', textAlign: 'center' }}>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><b style={{ fontSize: 11.5 }}>{tr('forensics.finish_4', { A: H.A })}</b><span className="num mut">{H.aFin}</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><b style={{ fontSize: 11.5, color: 'var(--warn-ink)' }}>{tr('forensics.progress_effect')}</b><span className="num mut">A* {H.sFin}</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><b style={{ fontSize: 11.5, color: 'var(--bad-ink)' }}>{tr('forensics.revision_effect')}</b><span className="num mut">{H.B} − A*</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><b style={{ fontSize: 11.5 }}>{tr('forensics.finish_5', { B: H.B })}</b><span className="num mut">{H.bFin}</span></span>
              </div>
            </div>
          ) : null}
          <span className="tag ok" style={{ alignSelf: 'flex-start' }}><span className="dot" />{tr('forensics.progress_revision_total_wd_to_the_day', { v0: sgn(H.progress), v1: sgn(H.revision), v2: sgn(H.total) })}</span>
          <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--line)', borderRadius: 8, overflow: 'auto', minHeight: 0 }}>
            <div className="r h" style={{ gridTemplateColumns: HS, columnGap: 8 }}><span>{tr('forensics.milestone')}</span><span>{H.A}</span><span>A*</span><span>{H.B}</span><span style={{ textAlign: 'right' }}>{tr('forensics.progress')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.revision')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.total')}</span></div>
            {H.rows.map((r, j) => (
              <div key={r.name} className="r" style={{ gridTemplateColumns: HS, columnGap: 8, fontWeight: r.bold ? 600 : undefined, borderBottom: j === H.rows.length - 1 ? 0 : undefined }}>
                <span>{r.name}</span><span className="num">{r.a}</span><span className="num">{r.s}</span><span className="num">{r.b}</span>
                <span className="num" style={{ textAlign: 'right', color: 'var(--warn-ink)' }}>{sgn(r.progress)}</span><span className="num up" style={{ textAlign: 'right' }}>{sgn(r.revision)}</span><span className="num" style={{ textAlign: 'right', fontWeight: 600 }}>{sgn(r.total)}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '9px 12px', border: '1px solid var(--line)', borderRadius: 8, background: 'var(--warn-soft)' }}>
            <b style={{ fontSize: 12, color: 'var(--warn-ink)' }}>⚠ {RESPONSIBILITY_NOTE}</b>
            <span style={{ fontSize: 11, lineHeight: 1.5, color: 'var(--muted)' }}>{tr('forensics.the_split_says_how_much_movement_came')}</span>
            <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>{H.options}</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Windows({ ctx }) {
  const [sel, setSel] = useState(null);
  const { revs, loading, data, i, cur, skipped, retag } = useWindows(ctx, sel);
  if (!ctx.isDemo && loading) return <div className="fx"><div className="panel" style={{ padding: 14 }}><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;
  return (
    <div className="fx" data-testid="fx-windows">
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 468px', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0, minWidth: 0 }}>
          {!ctx.isDemo && skipped.length ? <div className="panel" style={{ padding: '7px 12px', background: 'var(--warn-soft)', fontSize: 11.5 }} data-testid="fx-unschedulable">{tr('forensics.unschedulable_versions', { n: skipped.length, labels: skipped.join(', ') })}</div> : null}
          <WindowCards ctx={ctx} data={data} i={i} setSel={setSel} />
          <PathPanel ctx={ctx} cur={cur} />
          <ErosionPanel ctx={ctx} cur={cur} trend={data && data.trend} />
          <DelayList ctx={ctx} cur={cur} retag={retag} />
          <ConcurrencyPanel ctx={ctx} cur={cur} />
        </div>
        <HalfStepPanel ctx={ctx} cur={cur} revs={revs} />
      </div>
    </div>
  );
}
Windows.caption = fxCaption;
