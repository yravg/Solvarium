import ForensicsNav from './ForensicsNav.tsx';
import React, { useMemo, useState } from 'react';
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import './forensics.css';
import { usePrepped, projectKey, tiaStoreFor } from './useRevisions.js';
import { fxCaption, showInGantt } from './Compare.tsx';
import { MIP_WINDOW, CONCURRENCY_WORDING, CONCURRENCY_NOTE, windowList, windowPaths, floatErosion, floatTrend, concurrency, windowEvents } from '../../../analysis/forensics/windows.js';
import { computeWindowAttribution } from '../../../analysis/forensics/windowAttribution.ts';
import { withBaselineRevision } from '../../../analysis/forensics/baselineRevision.ts';
import { MIP_HALFSTEP, RESPONSIBILITY_NOTE, halfStep } from '../../../analysis/forensics/halfStep.ts';
import ForensicsDragPanel from './ForensicsDragPanel.tsx';
import { loadRegister } from '../../../analysis/forensics/eot.js';
import { PARTIES } from '../../../analysis/forensics/tia.js';
import { dmy, dm, fin, sgn, wdDiff, finishIso, finishActivity } from '../../../analysis/forensics/rev.js';
import { WINDOWS, PATHS, EROSION, CONCURRENCY, HALFSTEP } from '../../../analysis/forensics/demo.ts';
import { download } from '../../../analysis/forensics/xlsx.js';
import { tr } from '../../../i18n/index.js';
import { Select, StatusPill } from '../../../design/ui';
import NeedVersions from './NeedVersions.tsx';

const Mip = ({ m }: { m: string }): ReactElement => <span className="tag sm ink">{m}</span>;
const ER = 'minmax(0,1fr) 116px 116px 30px 116px 30px 92px 92px';
const HS = 'minmax(0,1fr) 42px 42px 42px 56px 58px 38px';

export interface WindowsHookResult {
  revs: Array<Record<string, any>>;
  loading: boolean;
  data: {
    wins: Array<Record<string, any>>;
    register: Record<string, any> | null;
    events: Array<Record<string, any> & { id: string }>;
    trend: Array<{ id: string; points: Array<{ label: string; tf: number | null }> }>;
  } | null;
  i: number;
  cur: Record<string, any> | null;
  skipped: string[];
  retag: (ev: Record<string, any>, tag: string) => void;
}

// real-project analysis shared by Windows and Half-step: every window, and the selected one in full
export function useWindows(ctx: Record<string, any>, sel: number | null): WindowsHookResult {
  const { revs: rawRevs, loading, skipped } = usePrepped(ctx as any);
  const revs = useMemo(
    () => (ctx.isDemo ? rawRevs : withBaselineRevision(rawRevs as any, ctx.project, ctx.startDate)),
    [ctx.isDemo, rawRevs, ctx.project, ctx.startDate],
  );
  const key = projectKey(ctx as any);
  const [ver, setVer] = useState(0); // bumps after a party tag is changed in the delay list
  const data = useMemo(() => {
    if (ctx.isDemo || revs.length < 2) return null;
    const wins: Array<Record<string, any>> = windowList(revs).map((w: Record<string, any>) => { try { const h = halfStep(w.A, w.B, [w.finishId]); return { ...w, P: h.finish ? h.finish.progress : null, R: h.finish ? h.finish.revision : null }; } catch { return { ...w, P: null, R: null }; } });
    const register = loadRegister(key, ctx.project, ctx.startDate);
    return { wins, register, events: tiaStoreFor(ctx as any).events(), trend: floatTrend(revs, register) };
  }, [ctx.isDemo, revs, key, ver]); // eslint-disable-line react-hooks/exhaustive-deps
  // T-32-04 · retag one event from the delay list: saved with the TIA events (the event log shows the same tag)
  const retag = (ev: Record<string, any>, tag: string): void => {
    const { onPath: _onPath, ...clean } = ev;
    if (!tiaStoreFor(ctx as any).saveEvent({ ...clean, tag })) { ctx.toast(tr('forensics.could_not_save_the_event_library_in')); return; }
    setVer(v => v + 1);
  };
  const i = data ? (sel == null || sel >= data.wins.length ? data.wins.length - 1 : sel) : 0;
  const cur = useMemo(() => {
    if (!data) return null;
    const w = data.wins[i], paths = windowPaths(w.A, w.B);
    const regActs = data.register ? data.register.milestones.map((m: { act?: string }) => m.act).filter(Boolean) : null;
    return { w, paths, erosion: floatErosion(w.A, w.B, data.register), conc: concurrency(w.A, w.B, data.events, paths), delays: windowEvents(w.A, w.B, data.events, paths), hs: halfStep(w.A, w.B, regActs && regActs.length ? regActs : null) };
  }, [data, i]);
  return { revs, loading, data, i, cur, skipped, retag };
}

function WindowCards({ ctx, data, i, setSel, revs }: { ctx: Record<string, any>; data: WindowsHookResult['data']; i: number; setSel?: (k: number) => void; revs: Array<Record<string, any>> }): ReactElement {
  const demo = !!ctx.isDemo;
  const wins: Array<Record<string, any>> = demo ? (WINDOWS as unknown as Array<Record<string, any>>) : data ? data.wins.map(w => ({ label: w.label, dF: w.dF, pair: w.A.label + ' → ' + w.B.label + ' · ' + dm(w.dd), P: w.P, R: w.R })) : [];
  const sum = (k: string): number => wins.reduce((s, w) => s + (w[k] || 0), 0);
  const on = demo ? wins.length - 1 : i;
  const fid = demo ? 'M060' : data ? data.wins[data.wins.length - 1].finishId : '';
  return (
    <div className="panel">
      <div className="fx-h"><span className="lbl">{tr('forensics.update_windows_2')}</span><span className="cap">{tr('forensics.pairs_of_consecutive_updates_finish', { fid })}</span><div style={{ flexGrow: 1 }} /><span className="cap">Σ {sgn(sum('dF'))} wd = P {sgn(sum('P'))} · R {sgn(sum('R'))}</span></div>
      <div className="fx-wins" style={{ '--n': Math.min(6, Math.max(1, wins.length)) } as CSSProperties}>
        {wins.map((w, k) => {
          const sel = k === on, fl = demo ? w.flags : null;
          return (
            <button type="button" key={w.label} className={'win' + (sel ? ' on' : '')} aria-pressed={sel} onClick={() => setSel && setSel(k)} disabled={demo}>
              <span className="fx-win-h"><b>{w.label}</b><span className={'num' + (w.dF > 0 ? ' up' : ' mut')}>{w.dF ? sgn(w.dF) + ' wd' : '0 wd'}</span></span>
              <span className="cap">{w.pair}</span>
              <span className="cap">P {sgn(w.P)} · R {sgn(w.R)}{fl ? ' · ' + fl : ''}</span>
            </button>
          );
        })}
        {!wins.length ? <NeedVersions ctx={ctx} text={tr('forensics.save_at_least_two_versions_of_this_4')} revs={revs} /> : null}
      </div>
    </div>
  );
}

function PathRow({ lbl, rev, chips }: { lbl: string; rev: { label: string; dd: string }; chips: Array<Record<string, any>> }): ReactElement {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
      <div className="fx-path-h"><span className="cap">{lbl}</span><b>{rev.label}</b><span className="cap">DD {rev.dd}</span></div>
      {chips.map((c, k) => (
        <React.Fragment key={c.id + k}>
          {k ? <span className="arr">→</span> : null}
          <div className={'chip ' + (c.cls === 'end' ? '' : c.cls)} style={c.cls === 'end' || c.end ? { borderColor: 'var(--text-2)' } : undefined} title={c.name}>
            <i>{c.was ? c.id + ' ← ' + c.was : c.id}</i><b>{c.name}</b><i className={c.up ? 'up' : undefined}>{c.efTxt}</i>
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}
// long paths: keep the first chips and the tail so the row stays readable
const squeeze = (chips: Array<Record<string, any>>, n = 7): Array<Record<string, any>> => (chips.length <= n ? chips : [...chips.slice(0, 2), { id: '…', name: '+' + (chips.length - n + 1) + ' more', efTxt: 'on the path', cls: '' }, ...chips.slice(chips.length - (n - 3))]);

function PathPanel({ ctx, cur }: { ctx: Record<string, any>; cur: Record<string, any> | null }): ReactElement {
  const demo = !!ctx.isDemo;
  let P: Record<string, any> = PATHS as unknown as Record<string, any>;
  if (!demo && cur) {
    const { paths, w } = cur, last = (a: unknown[]): number => a.length - 1;
    const map = (arr: Array<Record<string, any>>, r: 'A' | 'B'): Array<Record<string, any>> => arr.map((c, k) => ({ ...c, efTxt: k === last(arr) ? fin(c.ef) : 'EF ' + dm(c.ef) + ' · TF ' + (c.tf == null ? '—' : sgn(c.tf)), end: k === last(arr), up: k === last(arr) && r === 'B' && c.ef > paths.before[last(paths.before)].ef }));
    P = {
      A: { label: w.A.label, dd: dmy(w.A.ddIso) }, B: { label: w.B.label, dd: dmy(w.B.ddIso) },
      before: squeeze(map(paths.before, 'A')), after: squeeze(map(paths.after, 'B')),
      summary: {
        counts: [paths.entered.length, paths.left.length, paths.done.length, paths.ren.length],
        entered: paths.entered.map((c: { id: string }) => c.id).join(', ') || '—', left: paths.left.map((c: { id: string; name: string; tfNow?: number | null }) => c.id + ' ' + c.name + (c.tfNow != null ? tr('forensics.tf_now', { v0: sgn(c.tfNow) }) : '')).join('; ') || '—',
        completed: paths.done.map((c: { id: string }) => c.id).join(', ') || '—', renumbered: paths.ren.map((c: { was: string; id: string }) => c.was + ' → ' + c.id).join(', ') || '—', volatility: paths.volatility.join(' / '),
      },
    };
  }
  const s = P.summary;
  return (
    <div className="panel">
      <div className="ph"><span className="lbl">{tr('forensics.longest_path', { v0: demo ? 'W6' : cur ? cur.w.label : '—' })}</span><Mip m={MIP_WINDOW} />{demo || cur ? <span className="cap" data-testid="fx-path-caption">{tr('forensics.remaining_work_traced_on_the_minute_cpm', { label: P.A.label, label_: P.B.label })}</span> : null}<div style={{ flexGrow: 1 }} />
        <StatusPill tone="ok">{tr('forensics.entered')}</StatusPill><StatusPill tone="bad">{tr('forensics.left')}</StatusPill><StatusPill tone="warn">{tr('forensics.renumbered')}</StatusPill><StatusPill>{tr('forensics.completed')}</StatusPill>
        <button className="btn ghost sm" type="button" data-testid="fx-window-gantt" disabled={!demo && !cur} onClick={() => showInGantt(ctx, (demo ? P.after : cur!.paths.after).map((c: { id: string }) => c.id).filter((id: string) => id !== '…'), tr('forensics.longest_path', { v0: demo ? 'W6' : cur!.w.label }))}>{tr('forensics.show_in_gantt')}</button>
      </div>
      {!demo && !cur ? <div className="foot">{tr('forensics.save_at_least_two_versions_of_this_5')}</div> : (
        <div className="fx-paths">
          <PathRow lbl={tr('forensics.before')} rev={P.A} chips={P.before} />
          <PathRow lbl={tr('forensics.after')} rev={P.B} chips={P.after} />
          <div className="fx-path-sum">
            <span><b>{s.counts[0]}</b>{' '}{tr('forensics.entered_2', { entered: s.entered })}</span><span><b>{s.counts[1]}</b>{' '}{tr('forensics.left_2', { left: s.left })}</span><span><b>{s.counts[2]}</b>{' '}{tr('forensics.completed_2', { completed: s.completed })}</span><span><b>{s.counts[3]}</b>{' '}{tr('forensics.renumbered_matched', { renumbered: s.renumbered })}</span><span>{tr('forensics.path_volatility', { volatility: s.volatility })}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// float of one milestone across every version: a line over the zero-float axis, below zero in red
function FloatSpark({ pts }: { pts: Array<{ label: string; tf: number | null }> }): ReactElement {
  const v = pts.map(p => p.tf).filter((t): t is number => t != null);
  if (v.length < 2) return <span className="mut">—</span>;
  const W = 90, H = 20, lo = Math.min(0, ...v), hi = Math.max(0, ...v), span = hi - lo || 1;
  const X = (i: number): number => 3 + i * (W - 6) / (pts.length - 1), Y = (t: number): number => 2 + (hi - t) * (H - 4) / span;
  const d = pts.map((p, i) => (p.tf == null ? null : [X(i), Y(p.tf)] as [number, number])).filter((q): q is [number, number] => q != null).map((q, k) => (k ? 'L' : 'M') + q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
  const last = v[v.length - 1];
  return (
    <svg width={W} height={H} data-testid="fx-float-trend" aria-label={tr('forensics.float_trend_aria', { v0: pts.map(p => p.label + ' ' + (p.tf == null ? '—' : sgn(p.tf))).join(', ') })}>
      <line x1="0" x2={W} y1={Y(0)} y2={Y(0)} stroke="var(--track)" />
      <path d={d} fill="none" stroke={last < 0 ? 'var(--bad)' : 'var(--ok)'} strokeWidth="1.5" />
      {pts.map((p, i) => (p.tf == null ? null : <circle key={i} cx={X(i)} cy={Y(p.tf)} r="1.8" fill={p.tf < 0 ? 'var(--bad)' : 'var(--ink)'}><title>{p.label + ': ' + sgn(p.tf) + ' wd'}</title></circle>))}
    </svg>);
}

function ErosionPanel({ ctx, cur, trend }: { ctx: Record<string, any>; cur: Record<string, any> | null; trend?: Array<{ id: string; points: Array<{ label: string; tf: number | null }> }> | null }): ReactElement {
  const tOf = new Map((trend || []).map(t => [t.id, t.points]));
  const demo = !!ctx.isDemo;
  const rows: Array<Record<string, any>> = demo ? (EROSION as unknown as Array<Record<string, any>>) : cur ? cur.erosion.map((e: Record<string, any>) => ({ trend: tOf.get(e.id), name: e.id + ' ' + e.name, contract: fin(e.contract), finA: fin(e.finA), tfA: e.tfA, finB: fin(e.finB), tfB: e.tfB, erosion: e.erosion })) : [];
  const A = demo ? 'rev 06' : cur ? cur.w.A.label : '—', B = demo ? 'rev 07' : cur ? cur.w.B.label : '—';
  const neg = (v: number | null | undefined): string => (v != null && v < 0 ? ' up' : '');
  return (
    <div className="panel fx-wide">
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
function DelayList({ ctx, cur, retag }: { ctx: Record<string, any>; cur: Record<string, any> | null; retag: (ev: Record<string, any>, tag: string) => void }): ReactElement | null {
  if (ctx.isDemo || !cur) return null;
  const L: Array<Record<string, any>> = cur.delays, DG = '58px minmax(100px,1fr) 104px 64px 118px';
  return (
    <div className="panel" data-testid="fx-delay-list">
      <div className="ph"><span className="lbl">{tr('forensics.delay_list')}</span><span className="cap">{tr('forensics.delay_list_cap', { label: cur.w.label })}</span><div style={{ flexGrow: 1 }} />
        {cur.conc.flag ? <span className="tag sm warn" data-testid="fx-delay-concurrent">{tr('forensics.concurrent_delay')}</span> : null}
        <button className="btn ghost sm" type="button" onClick={() => ctx.go('forensics', 'tia')}>{tr('forensics.open_event_log')}</button></div>
      {!L.length ? <div className="r"><span className="cap">{tr('forensics.delay_list_empty')}</span></div> : <div className="fx-attr-wrap">
        <div className="r h" style={{ gridTemplateColumns: DG, minWidth: 520 }}><span>ID</span><span>{tr('forensics.event')}</span><span>{tr('forensics.dates')}</span><span>{tr('forensics.delay_via')}</span><span>{tr('forensics.party')}</span></div>
        {L.map(e => (
          <div key={e.id} className="r" style={{ gridTemplateColumns: DG, minWidth: 520 }} data-testid="fx-delay-row">
            <span className="mono">{e.id}</span><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title}</span>
            <span className="mono">{dm(e.from || e.date)} – {dm(e.to || e.from || e.date)}</span>
            <span className={e.onPath ? '' : 'mut'} title={e.onPath ? tr('forensics.via_on_path') : tr('forensics.via_off_path')}>{e.via || '—'}{e.onPath ? ' ●' : ''}</span>
            <Select aria-label={tr('forensics.party')} value={e.tag || 'neutral'} onChange={(ev: ChangeEvent<HTMLSelectElement>) => retag(e, ev.target.value)} data-testid="fx-delay-party">
              {(PARTIES as string[]).map(p => <option key={p} value={p}>{tr('forensics.party_' + p)}</option>)}</Select>
          </div>))}
      </div>}
    </div>
  );
}

function ConcurrencyPanel({ ctx, cur }: { ctx: Record<string, any>; cur: Record<string, any> | null }): ReactElement {
  const demo = !!ctx.isDemo;
  const c = demo ? { flag: true, cap: CONCURRENCY.cap, events: CONCURRENCY.events } : cur && cur.conc.flag ? {
    flag: true, cap: tr('forensics.tagged_events_reach_the_longest_path', { label: cur.w.label, length: cur.conc.events.length, v2: cur.conc.overlap ? ', ' + dm(cur.conc.overlap[0]) + ' – ' + dmy(cur.conc.overlap[1]) : '' }),
    events: cur.conc.events.map((e: Record<string, any>) => ({ id: e.id, title: e.title, line: tr('forensics.tag_via', { tag: e.tag, via: e.via, v2: dm(e.from || e.date), v3: dm(e.to || e.from || e.date) }) })),
  } : null;
  if (!c) return <div className="panel fx-pad"><span className="cap">{tr('forensics.concurrency_no_flag_in_fewer_than_two', { v0: cur ? cur.w.label : tr('forensics.this_window') })}</span></div>;
  return (
    <div className="panel fx-pad fx-stack">
      <div className="fx-row"><span className="tag sm warn">{CONCURRENCY_WORDING}</span><span className="cap">{c.cap}</span><div style={{ flexGrow: 1 }} />
        <button className="btn sm" type="button" onClick={() => ctx.go('forensics', 'tia')}>{tr('forensics.open_event_log')}</button>
        <button className="btn ghost sm" type="button" onClick={() => download('concurrency-flag.csv', [['id', 'event', 'detail'], ...c.events.map((e: { id: string; title: string; line: string }) => [e.id, e.title, e.line])].map(r => r.map((v: string) => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\n') + '\n', 'text/csv')}>{tr('forensics.export')}</button>
      </div>
      <div className="fx-evs">
        {c.events.map((e: { id: string; title: string; line: string }) => (
          <div key={e.id} className="fx-ev"><span><b>{e.id}</b> <b>{e.title}</b></span><span className="cap">{e.line}</span></div>
        ))}
      </div>
      <span className="cap">{CONCURRENCY_NOTE}</span>
    </div>
  );
}

// Half-step waterfall (MIP 3.4) — right column of the Windows artboard; the Half-step sub-tab shows it alone.
export function HalfStepPanel({ ctx, cur, revs }: { ctx: Record<string, any>; cur: Record<string, any> | null; revs: Array<Record<string, any>> }): ReactElement {
  const demo = !!ctx.isDemo;
  let H: Record<string, any> = HALFSTEP as unknown as Record<string, any>;
  if (!demo && cur) {
    const h = cur.hs, f = h.finish, B = cur.w.B;
    const fid = f ? f.id : finishActivity(B), first = revs[0], ref = first && first.byId.has(fid) ? finishIso(first, fid) : f && f.a;
    const off = (iso: string): number => wdDiff(B, ref, iso) ?? 0;
    H = {
      w: cur.w.label, A: h.A.label, B: h.B.label, ref: (first ? first.label : '') + ' finish ' + dmy(ref), fid,
      bars: f ? { a: off(f.a), p: f.progress, r: f.revision, b: off(f.b) } : null,
      aFin: f && dmy(f.a), sFin: f && dmy(f.s), bFin: f && dmy(f.b), progress: f && f.progress, revision: f && f.revision, total: f && f.total,
      rows: h.rows.map((r: Record<string, any>) => ({ name: r.id + ' ' + r.name, a: dm(r.a), s: dm(r.s), b: dm(r.b), progress: r.progress, revision: r.revision, total: r.total, bold: r.finish })),
      options: h.optionsChanged ? tr('forensics.revision_effect_includes_1_scheduling', { v0: h.optionsChanged.join(' → ').toLowerCase() }) : tr('forensics.no_scheduling_option_change_between_the'),
    };
  }
  const b = H && H.bars, top = b ? Math.max(1, b.a, b.a + b.p, b.b) : 1, k = 143 / top;
  const seg = (lo: number, hi: number): { bottom: number; height: number } => ({ bottom: Math.max(0, Math.min(lo, hi)) * k, height: Math.max(2, Math.abs(hi - lo) * k) });
  return (
    <div className="panel t-hs fx-side">
      <div className="ph"><span className="lbl">{tr('forensics.half_step', { v0: demo ? H.w : cur ? cur.w.label : '—' })}</span><Mip m={MIP_HALFSTEP} /><span className="cap">{tr('forensics.bifurcated')}</span></div>
      {!demo && !cur ? <div className="foot">{tr('forensics.save_at_least_two_versions_of_this_6')}</div> : (
        <div className="fx-pad fx-stack">
          <span><b>A*</b>{' '}{tr('forensics.plus_only_the_actual_progress_reported', { A: H.A, B: H.B })}</span>
          {b ? (
            <div className="fx-stack">
              <span className="cap">{tr('forensics.wd_after', { v0: demo ? 'M060 Handover' : H.fid, ref: H.ref })}</span>
              <div style={{ position: 'relative', height: 176, borderBottom: '1px solid var(--line-2)', display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', columnGap: 18, padding: '0 8px' }}>
                {[b.a, b.a + b.p, b.b].map((v, j) => <div key={j} style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(0, v) * k, borderTop: '1px dashed var(--line)' }} />)}
                {([[0, b.a, 'var(--text-2)', sgn(b.a), 'var(--text)'], [b.a, b.a + b.p, 'var(--warn)', sgn(b.p), 'var(--warn-ink)'], [b.a + b.p, b.b, 'var(--bad)', sgn(b.r), 'var(--bad-ink)'], [0, b.b, 'var(--text-2)', sgn(b.b), 'var(--text)']] as Array<[number, number, string, string, string]>).map(([lo, hi, bg, t, col], j) => {
                  const g = seg(lo, hi);
                  return <div key={j} style={{ position: 'relative' }}><div style={{ position: 'absolute', left: 0, right: 0, bottom: g.bottom, height: g.height, borderRadius: j === 0 || j === 3 ? '3px 3px 0 0' : 3, background: bg }} /><span className="num" style={{ position: 'absolute', left: 0, right: 0, bottom: g.bottom + g.height + 4, textAlign: 'center', fontWeight: 600, color: col }}>{t}</span></div>;
                })}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', columnGap: 18, padding: '0 8px', textAlign: 'center' }}>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><b>{tr('forensics.finish_4', { A: H.A })}</b><span className="num mut">{H.aFin}</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><b style={{ color: 'var(--warn-ink)' }}>{tr('forensics.progress_effect')}</b><span className="num mut">A* {H.sFin}</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><b style={{ color: 'var(--bad-ink)' }}>{tr('forensics.revision_effect')}</b><span className="num mut">{H.B} − A*</span></span>
                <span style={{ display: 'flex', flexDirection: 'column', gap: 1 }}><b>{tr('forensics.finish_5', { B: H.B })}</b><span className="num mut">{H.bFin}</span></span>
              </div>
            </div>
          ) : null}
          <span><StatusPill tone="ok">{tr('forensics.progress_revision_total_wd_to_the_day', { v0: sgn(H.progress), v1: sgn(H.revision), v2: sgn(H.total) })}</StatusPill></span>
          <div className="fx-box">
            <div className="r h" style={{ gridTemplateColumns: HS, columnGap: 8 }}><span>{tr('forensics.milestone')}</span><span>{H.A}</span><span>A*</span><span>{H.B}</span><span style={{ textAlign: 'right' }}>{tr('forensics.progress')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.revision')}</span><span style={{ textAlign: 'right' }}>{tr('forensics.total')}</span></div>
            {H.rows.map((r: Record<string, any>, j: number) => (
              <div key={r.name} className="r" style={{ gridTemplateColumns: HS, columnGap: 8, fontWeight: r.bold ? 600 : undefined, borderBottom: j === H.rows.length - 1 ? 0 : undefined }}>
                <span>{r.name}</span><span className="num">{r.a}</span><span className="num">{r.s}</span><span className="num">{r.b}</span>
                <span className="num" style={{ textAlign: 'right', color: 'var(--warn-ink)' }}>{sgn(r.progress)}</span><span className="num up" style={{ textAlign: 'right' }}>{sgn(r.revision)}</span><span className="num" style={{ textAlign: 'right', fontWeight: 600 }}>{sgn(r.total)}</span>
              </div>
            ))}
          </div>
          <div className="fx-band fx-stack">
            <b>{RESPONSIBILITY_NOTE}</b>
            <span>{tr('forensics.the_split_says_how_much_movement_came')}</span>
            <span>{H.options}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function AttributionPanel({ ctx, revs, events }: { ctx: Record<string, any>; revs: Array<Record<string, any>>; events: Array<Record<string, any> & { id: string }> }): ReactElement {
  const summary = useMemo(() => {
    if (ctx.isDemo) {
      const demoWins = (WINDOWS as unknown as Array<Record<string, any>>).map((w, idx) => ({
        n: idx + 1,
        label: w.label,
        totalDelayWd: Number(w.dF) || 0,
        employerWd: Math.max(0, Number(w.P) || 0),
        contractorWd: Math.max(0, Number(w.R) || 0),
        neutralWd: 0,
        concurrentWd: idx === WINDOWS.length - 1 ? Math.min(Math.max(0, Number(w.P) || 0), Math.max(0, Number(w.R) || 0)) : 0,
        compensableWd: Math.max(0, (Number(w.P) || 0) - (idx === WINDOWS.length - 1 ? Math.min(Math.max(0, Number(w.P) || 0), Math.max(0, Number(w.R) || 0)) : 0)),
        netEotWd: Math.max(0, Number(w.P) || 0),
        unattributedWd: 0,
        concurrencyFlag: idx === WINDOWS.length - 1,
        overlapFrom: null,
        overlapTo: null,
      }));
      const totals = demoWins.reduce((a, w) => ({
        totalDelayWd: a.totalDelayWd + w.totalDelayWd,
        employerWd: a.employerWd + w.employerWd,
        contractorWd: a.contractorWd + w.contractorWd,
        neutralWd: a.neutralWd + w.neutralWd,
        concurrentWd: a.concurrentWd + w.concurrentWd,
        compensableWd: a.compensableWd + w.compensableWd,
        netEotWd: a.netEotWd + w.netEotWd,
        unattributedWd: a.unattributedWd + w.unattributedWd,
      }), { totalDelayWd: 0, employerWd: 0, contractorWd: 0, neutralWd: 0, concurrentWd: 0, compensableWd: 0, netEotWd: 0, unattributedWd: 0 });
      return { windows: demoWins, totals };
    }
    if (revs.length < 2) return null;
    try {
      return computeWindowAttribution(revs, events);
    } catch {
      return null;
    }
  }, [ctx.isDemo, revs, events]);

  const AT = '54px 66px 86px 72px 58px 72px 80px 64px 76px minmax(0,1fr)';
  return (
    <div className="panel fx-wide" data-testid="fx-window-attribution">
      <div className="ph">
        <span className="lbl">{tr('forensics.attr_title')}</span>
        <Mip m={MIP_WINDOW} />
        <span className="cap">{tr('forensics.attr_caption')}</span>
      </div>
      {!summary || !summary.windows.length ? (
        <div className="foot">{tr('forensics.attr_empty')}</div>
      ) : (
        <div className="fx-attr-wrap">
          <div className="r h" style={{ gridTemplateColumns: AT, minWidth: 740 }}>
            <span>{tr('forensics.window')}</span>
            <span style={{ textAlign: 'right' }}>{tr('forensics.total')}</span>
            <span style={{ textAlign: 'right' }}>{tr('forensics.attr_employer')}</span>
            <span style={{ textAlign: 'right' }}>{tr('forensics.attr_contractor')}</span>
            <span style={{ textAlign: 'right' }}>{tr('forensics.attr_neutral')}</span>
            <span style={{ textAlign: 'right' }}>{tr('forensics.attr_concurrent')}</span>
            <span style={{ textAlign: 'right' }}>{tr('forensics.attr_compensable')}</span>
            <span style={{ textAlign: 'right' }}>{tr('forensics.attr_net_eot')}</span>
            <span style={{ textAlign: 'right' }}>{tr('forensics.attr_unattributed')}</span>
            <span>{tr('forensics.attr_flag')}</span>
          </div>
          {summary.windows.map((w: Record<string, any>) => (
            <div key={w.label} className="r" style={{ gridTemplateColumns: AT, minWidth: 740 }} data-testid={'fx-attr-row-' + w.label}>
              <span className="num"><b>{w.label}</b></span>
              <span className={'num ' + (w.totalDelayWd > 0 ? 'up' : 'mut')} style={{ textAlign: 'right' }}>{sgn(w.totalDelayWd)} wd</span>
              <span className="num" style={{ textAlign: 'right' }}>{w.employerWd} wd</span>
              <span className="num" style={{ textAlign: 'right' }}>{w.contractorWd} wd</span>
              <span className="num mut" style={{ textAlign: 'right' }}>{w.neutralWd} wd</span>
              <span className={'num ' + (w.concurrentWd > 0 ? 'warn' : 'mut')} style={{ textAlign: 'right' }}>{w.concurrentWd} wd</span>
              <span className="num dn" style={{ textAlign: 'right' }}>{w.compensableWd} wd</span>
              <span className="num" style={{ textAlign: 'right', fontWeight: 600 }}>{w.netEotWd} wd</span>
              <span className="num mut" style={{ textAlign: 'right' }}>{w.unattributedWd} wd</span>
              <span>{w.concurrencyFlag ? <span className="tag sm warn">{w.overlapFrom && w.overlapTo ? `${dm(w.overlapFrom)}–${dm(w.overlapTo)}` : tr('forensics.concurrent_delay')}</span> : <span className="mut">—</span>}</span>
            </div>
          ))}
          <div className="r" style={{ gridTemplateColumns: AT, minWidth: 740, background: 'var(--card)', fontWeight: 600 }} data-testid="fx-attr-totals">
            <span>{tr('forensics.attr_totals')}</span>
            <span className="num" style={{ textAlign: 'right' }}>{sgn(summary.totals.totalDelayWd)} wd</span>
            <span className="num" style={{ textAlign: 'right' }}>{summary.totals.employerWd} wd</span>
            <span className="num" style={{ textAlign: 'right' }}>{summary.totals.contractorWd} wd</span>
            <span className="num" style={{ textAlign: 'right' }}>{summary.totals.neutralWd} wd</span>
            <span className="num warn" style={{ textAlign: 'right' }}>{summary.totals.concurrentWd} wd</span>
            <span className="num dn" style={{ textAlign: 'right' }}>{summary.totals.compensableWd} wd</span>
            <span className="num" style={{ textAlign: 'right' }}>{summary.totals.netEotWd} wd</span>
            <span className="num mut" style={{ textAlign: 'right' }}>{summary.totals.unattributedWd} wd</span>
            <span />
          </div>
        </div>
      )}
    </div>
  );
}

export default function Windows({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const [sel, setSel] = useState<number | null>(null);
  const { revs, loading, data, i, cur, skipped, retag } = useWindows(ctx, sel);
  if (!ctx.isDemo && loading) return <div className="fx fx-b1"><div className="panel fx-pad"><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;
  return (
    <div className="fx fx-b1" data-testid="fx-windows">
      <ForensicsNav go={ctx.go} current="windows" />
      {!ctx.isDemo && skipped.length ? <div className="fx-band" data-testid="fx-unschedulable">{tr('forensics.unschedulable_versions', { n: skipped.length, labels: skipped.join(', ') })}</div> : null}
      <WindowCards ctx={ctx} data={data} i={i} setSel={setSel} revs={revs} />
      <PathPanel ctx={ctx} cur={cur} />
      <div className="fx-2col">
        <div className="fx-col">
          <AttributionPanel ctx={ctx} revs={revs} events={data ? data.events : []} />
          <ErosionPanel ctx={ctx} cur={cur} trend={data && data.trend} />
          <DelayList ctx={ctx} cur={cur} retag={retag} />
          <ConcurrencyPanel ctx={ctx} cur={cur} />
        </div>
        <HalfStepPanel ctx={ctx} cur={cur} revs={revs} />
      </div>
      <ForensicsDragPanel ctx={ctx} />
    </div>
  );
}
Windows.caption = fxCaption;
