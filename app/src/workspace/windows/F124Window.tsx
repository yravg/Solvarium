// F124 PLV book (XLG-80..88, 96..99): the PLB Kestrel book: KP Gantt (rows Sealine > Phase, KP from / to editable, generated labels, baseline
// thin / actual solid / forecast hatched with the no-pipe hold, A&R ticks), KP strip, lay-rate scenarios and start-up gates; the Lay Log
// (b/f derived, close-out with the repair threshold, the day's lay rate, standby code on a 0-joint shift); the Dashboard (tiles, km-weighted
// S-curve, forecast history, vessel time, downtime by cause and party, sign-off). Numbers: workspace/logic/fieldBooks.js plvModel.
import React, { useMemo, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { Sec, Kpi, Chip, Btn, Tabs } from './c04kit.tsx';
import { useBook, Empty, Tbl as RawTbl, Layers, fmt, fmtDay, n0, n1 } from './F122kit.tsx';
import type { BookApi, LayerSpan } from './F122kit.tsx';
import { plvModel, shiftKey } from '../logic/fieldBooks.js';
import { postShift, STANDBY } from '../../analysis/xlg/plvLayLog.ts';
import { DAY } from '../../analysis/xlg/fieldTime.ts';
import { useHostView } from '../logic/hostView.ts';

const Tbl = RawTbl as unknown as <R = Record<string, unknown>>(props: {
  cols: { k: string; label: ReactNode; f?: (row: R) => ReactNode; num?: boolean }[];
  rows: R[];
  testid: string;
  rowKey?: (row: R) => string | number;
  rowClass?: (row: R) => string | undefined;
}) => ReactElement | null;

const W = 420;
const VIEWS = ['kp', 'laylog', 'dash'];

interface KpRow { id?: string; line?: string; kind?: string; label: string; kpFrom?: number | null; kpTo?: number | null; km?: number | null; joints?: number | null; }
interface ZeroShift { line: string; day: number; shift: number; standby?: string; }
interface PlvBar { baseline?: LayerSpan | null; actual?: LayerSpan | null; forecast?: LayerSpan[] | null; }
interface PlvModelData {
  mob: number;
  closeAt: number;
  cutoff: number;
  baselineEnd: number;
  book: { name: string; sheets: string[] };
  rows: KpRow[];
  bars: { bars: Map<string, PlvBar> };
  ticks: { id: string; row?: string }[];
  ar: { rows: { id: string; abandon: number }[] };
  strip: { line: string; kp: number; kpTo: number; baselineKp: number }[];
  scenarios: { id: string; rate: number; end: number }[];
  gates: { line: string; open: { kind: string; ref: string; party: string; due: number }[] };
  closeOut: { rows: Record<string, unknown>[]; total: Record<string, unknown>; threshold: number };
  qty: { from: number; joints: number; note?: string }[];
  layLog: { bf: { joints: number; kp: number }; toDate: { joints: number; kp: number }; rows: Record<string, unknown>[] };
  day: { day: number; joints: number; ofPlan: number; ofTarget: number; prodH: number; perHour: number; cycleMedian: number; cycleRows: number };
  zero: ZeroShift[];
  tiles: { id: string; value: string | number; sub?: string; source: { sheet: string } }[];
  curve: { t: number; planned: number; actual: number }[];
  weights: { rows: { line: string; km: number; pct: number }[] };
  history: { rows: { at: number; rate: number; end: number; vsBaseline: number }[]; baselineEnd: number; actualEnd: number; actualVs: number };
  time: { total: number; downtime: number; rows: { cls: string; h: number; pct: number }[]; causes: { k: string; h: number }[]; parties: { k: string; h: number }[] };
  signOff: { signed: number; of: number; rows: { role: string; party: string; at?: number | null; method: string }[] };
}

export interface F124WindowProps {
  api: {
    t: (k: string, v?: Record<string, unknown>) => string;
    prefs: (id: string) => { get: <T>(k: string, fb: T) => T; set: (k: string, v: unknown) => void };
    [k: string]: unknown;
  };
  props?: Record<string, unknown>;
}

export default function F124Window({ api, props }: F124WindowProps) {
  const t = api.t, pf = api.prefs('F124');
  const [st, save] = useBook(api as unknown as BookApi, 'F124') as unknown as [{ kp?: Record<string, { kpFrom: number; kpTo: number }>; standby?: Record<string, string>; [k: string]: unknown } | null, (next: unknown, label?: string) => void];
  const [tab, setTab] = useHostView(props, VIEWS, () => pf.get('tab', 'kp')) as [string, (v: string) => void];
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [code, setCode] = useState<Record<string, string>>({});
  const md = useMemo<PlvModelData | null>(() => (st ? (plvModel(st) as unknown as PlvModelData) : null), [st]);
  const go = (v: string) => { pf.set('tab', v); setTab(v); setMsg(null); };
  if (!st || !md) return <div className="c4" data-testid="f124"><div className="c4-body"><Empty t={t} what={t('ws.fieldbook.plv_book')} testid="f124" onLoad={() => save({ loaded: true }, t('ws.fieldbook.load'))} /></div></div>;

  const x = (m: number) => Math.max(0, Math.min(W, (m - md.mob) / (md.closeAt - md.mob) * W));
  const setKp = (r: KpRow, k: 'kpFrom' | 'kpTo', v: number) => {
    if (!Number.isFinite(v) || v < 0) { setMsg({ ok: false, text: t('ws.fieldbook.kp_bad') }); return; }
    const rid = r.id || '';
    const prev = (st.kp || {})[rid];
    const cur = { kpFrom: prev?.kpFrom ?? r.kpFrom ?? 0, kpTo: prev?.kpTo ?? r.kpTo ?? 0, [k]: v };
    if (cur.kpTo != null && cur.kpTo <= cur.kpFrom) { setMsg({ ok: false, text: t('ws.fieldbook.kp_order') }); return; }
    save({ ...st, kp: { ...(st.kp || {}), [rid]: cur } }, t('ws.fieldbook.kp_edit')); setMsg(null);
  };
  const post = (s: ZeroShift) => {
    const sk = shiftKey(s) as string;
    const r = postShift(s, code[sk]) as unknown as { posted?: boolean; options?: string[]; row?: { standby: string } };
    if (!r.posted || !r.row) { setMsg({ ok: false, text: t('ws.fieldbook.need_standby', { opts: (r.options || []).join(' / ') }) }); return; }
    save({ ...st, standby: { ...(st.standby || {}), [sk]: r.row.standby } }, t('ws.fieldbook.post')); setMsg({ ok: true, text: t('ws.fieldbook.posted', { day: fmtDay(s.day * DAY), code: r.row.standby }) });
  };
  const tickAt = new Map<string, { id: string; row?: string }[]>(); for (const k of md.ticks) if (k.row) tickAt.set(k.row, [...(tickAt.get(k.row) || []), k]);
  const ar = new Map(md.ar.rows.map(e => [e.id, e.abandon])), curve = md.curve, cx = (tt: number) => x(tt), cy = (p: number) => 110 - p;
  return (
    <div className="c4" data-testid="f124">
      <div className="c4-head">
        <span className="c4-title">{t('ws.fieldbook.plv_book')}</span>
        <Chip testid="f124-file" title={t('ws.fieldbook.file_tip')}>{md.book.name}</Chip>
        <Chip testid="f124-cutoff">{t('ws.fieldbook.cutoff', { at: fmt(md.cutoff - 1).slice(0, 6) + ' 24:00' })}</Chip>
        <span className="c4-grow" />
        <Btn onClick={() => save({ loaded: true }, t('ws.fieldbook.reset'))} title={t('ws.fieldbook.reset_tip')} data-help={t('ws.fieldbook.reset_tip')} data-testid="f124-reset">{t('ws.fieldbook.reset')}</Btn>
      </div>
      <Tabs value={tab} onChange={go} tabs={VIEWS.map(v => ({ v, label: t('ws.fieldbook.tab_' + v) }))} />
      <div className="c4-body">
        {msg ? <div className={'c4-note' + (msg.ok ? '' : ' c4-bad')} role={msg.ok ? 'status' : 'alert'} data-testid="f124-msg">{msg.text}</div> : null}
        {tab === 'kp' ? (<>
          <div className="c4-row" data-testid="f124-sheets" title={t('ws.fieldbook.sheets_tip')}>{md.book.sheets.map(s => <Chip key={s}>{s}</Chip>)}</div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <Sec title={t('ws.fieldbook.kp_gantt')} testid="f124-gantt">
              <Tbl testid="f124-rows" rows={md.rows} rowKey={r => r.id || (r.line + '-h')} rowClass={r => (r.kind === 'line' ? 'c4-strong' : undefined)} cols={[
                { k: 'id', label: t('ws.fieldbook.id'), f: r => r.id || '' }, { k: 'label', label: t('ws.fieldbook.phase'), f: r => <span data-testid={r.id ? 'f124-label-' + r.id : undefined}>{r.label}</span> },
                { k: 'kpFrom', label: t('ws.fieldbook.kp_from'), num: true, f: r => (r.kpFrom == null ? '' : r.kpFrom.toFixed(3)) },
                { k: 'kpTo', label: t('ws.fieldbook.kp_to'), num: true, f: r => (r.kind === 'lay' ? <input type="number" step="0.001" min="0" defaultValue={r.kpTo ?? ''} key={String(r.kpTo)} aria-label={t('ws.fieldbook.kp_to_of', { id: r.id })} title={t('ws.fieldbook.kp_tip')} onBlur={e => +e.target.value !== r.kpTo && setKp(r, 'kpTo', +e.target.value)} data-testid={'f124-kpto-' + r.id} style={{ width: 70 }} /> : r.kpTo == null ? '' : r.kpTo.toFixed(3)) },
                { k: 'km', label: t('ws.fieldbook.km'), num: true, f: r => (r.km == null ? '' : r.km.toFixed(2)) }, { k: 'joints', label: t('ws.fieldbook.jts'), num: true, f: r => (r.joints == null ? '' : n0(r.joints)) },
                { k: 'bar', label: t('ws.fieldbook.bars'), f: r => { const b = r.id ? md.bars.bars.get(r.id) : null; return b ? <Layers x={x} w={W} base={b.baseline} actual={b.actual} forecast={b.forecast} cut={md.cutoff} ticks={(tickAt.get(r.id!) || []).map(k => ar.get(k.id)).filter((v): v is number => v != null)} /> : null; } }]} />
              <div className="c4-note">{t('ws.fieldbook.layers_note')}</div>
            </Sec>
            <div style={{ minWidth: 260 }}>
              <Sec title={t('ws.fieldbook.kp_strip')} testid="f124-strip">
                <Tbl testid="f124-strip-tbl" rows={md.strip} cols={[{ k: 'line', label: t('ws.fieldbook.line') }, { k: 'kp', label: t('ws.fieldbook.actual_kp'), num: true, f: r => `${r.kp.toFixed(3)} / ${r.kpTo.toFixed(3)}` }, { k: 'b', label: t('ws.fieldbook.baseline_kp'), num: true, f: r => r.baselineKp.toFixed(3) }]} />
              </Sec>
              <Sec title={t('ws.fieldbook.scenarios')} testid="f124-scen">
                <Tbl testid="f124-scen-tbl" rows={md.scenarios} cols={[{ k: 'id', label: t('ws.fieldbook.scenario'), f: s => t('ws.fieldbook.sc_' + s.id) }, { k: 'rate', label: t('ws.fieldbook.rate'), num: true, f: s => n1(s.rate) }, { k: 'end', label: t('ws.fieldbook.end_lay'), f: s => <span data-testid={'f124-end-' + s.id}>{fmtDay(s.end)}</span> }]} />
                <div className="c4-note" data-testid="f124-base-end">{t('ws.fieldbook.base_end', { d: fmtDay(md.baselineEnd * DAY), v: Math.floor(md.scenarios[1].end / DAY) - md.baselineEnd })}</div>
              </Sec>
              <Sec title={t('ws.fieldbook.gates', { line: md.gates.line })} testid="f124-gates">
                {md.gates.open.map(g => <div key={g.kind} className="c4-note c4-bad" data-testid="f124-gate">{t('ws.fieldbook.gate', { kind: g.kind, ref: g.ref, party: g.party, due: fmtDay(g.due * DAY) })}</div>)}
              </Sec>
            </div>
          </div>
        </>) : null}
        {tab === 'laylog' ? (<>
          <Sec title={t('ws.fieldbook.close_out')} testid="f124-close">
            <Tbl testid="f124-close-tbl" rows={[...md.closeOut.rows, md.closeOut.total]} rowKey={r => String(r.line)} cols={[{ k: 'line', label: t('ws.fieldbook.line') }, { k: 'joints', label: t('ws.fieldbook.jts'), num: true, f: r => n0(r.joints as number) }, { k: 'metres', label: t('ws.fieldbook.metres'), num: true, f: r => n0(r.metres as number) },
              { k: 'laid', label: t('ws.fieldbook.laid'), num: true, f: r => n0(r.laid as number) }, { k: 'balance', label: t('ws.fieldbook.balance'), num: true }, { k: 'layDays', label: t('ws.fieldbook.lay_d'), num: true, f: r => n1(r.layDays as number) }, { k: 'perDay', label: t('ws.fieldbook.jd'), num: true },
              { k: 'repairs', label: t('ws.fieldbook.rep'), num: true }, { k: 'rate', label: t('ws.fieldbook.rep_rate'), num: true, f: r => (r.red ? <Chip kind="bad" testid={'f124-red-' + r.line}>{n1(r.repairRate as number)} %</Chip> : n1(r.repairRate as number) + ' %') },
              { k: 'ndt', label: t('ws.fieldbook.ndt'), num: true, f: r => n0(r.ndt as number) }, { k: 'anchors', label: t('ws.fieldbook.anch'), num: true }, { k: 'peak', label: t('ws.fieldbook.peak'), num: true }]} />
            <div className="c4-note">{t('ws.fieldbook.threshold', { p: md.closeOut.threshold })} {md.qty.map(q => t('ws.fieldbook.qty', { d: fmtDay(q.from * DAY), n: q.joints, note: q.note || '' })).join(' · ')}</div>
          </Sec>
          <Sec title={t('ws.fieldbook.lay_log', { bf: md.layLog.bf.joints, kp: md.layLog.bf.kp.toFixed(3) })} testid="f124-laylog">
            <Tbl testid="f124-log-tbl" rows={md.layLog.rows} cols={[{ k: 'd', label: t('ws.fieldbook.date'), f: r => (r.shift ? '' : fmtDay((r.day as number) * DAY)) }, { k: 'shiftLabel', label: t('ws.fieldbook.shift') }, { k: 'kpFrom', label: t('ws.fieldbook.kp_from'), num: true, f: r => (r.kpFrom as number).toFixed(3) }, { k: 'kpTo', label: t('ws.fieldbook.kp_to'), num: true, f: r => (r.kpTo as number).toFixed(3) },
              { k: 'laid', label: t('ws.fieldbook.laid'), num: true }, { k: 'metres', label: t('ws.fieldbook.metres'), num: true, f: r => n1(r.metres as number) }, { k: 'rep', label: t('ws.fieldbook.rep'), num: true, f: r => (r.rep ? `${r.rep} · ${(r.repairs as string[]).join(', ')}` : '') }, { k: 'ndt', label: t('ws.fieldbook.ndt'), num: true },
              { k: 'anchors', label: t('ws.fieldbook.anch'), num: true }, { k: 'day', label: t('ws.fieldbook.day_jts'), num: true, f: r => (r.dayJoints == null ? '' : `${r.dayJoints} · ${r.vsPlan} %`) }, { k: 'dpr', label: t('ws.fieldbook.dpr'), f: r => (r.shift ? '' : String(r.dpr ?? '')) }]} />
            <div className="c4-note" data-testid="f124-todate">{t('ws.fieldbook.to_date', { n: md.layLog.toDate.joints, kp: md.layLog.toDate.kp.toFixed(3) })}</div>
          </Sec>
          <div className="c4-kpis" data-testid="f124-day">
            <Kpi label={t('ws.fieldbook.day_rate', { d: fmtDay(md.day.day * DAY) })} value={`${md.day.joints} j/d`} sub={t('ws.fieldbook.of_plan', { p: md.day.ofPlan, t: md.day.ofTarget })} testid="f124-day-jd" />
            <Kpi label={t('ws.fieldbook.prod_h')} value={n1(md.day.prodH) + ' h'} testid="f124-day-h" />
            <Kpi label={t('ws.fieldbook.per_hour')} value={n1(md.day.perHour, 2)} testid="f124-day-jh" />
            <Kpi label={t('ws.fieldbook.cycle')} value={md.day.cycleMedian + ' min'} sub={t('ws.fieldbook.of_rows', { n: md.day.cycleRows })} testid="f124-day-cycle" />
          </div>
          <Sec title={t('ws.fieldbook.zero_shifts')} testid="f124-zero">
            <Tbl testid="f124-zero-tbl" rows={md.zero} rowKey={(s) => shiftKey(s) as string} cols={[{ k: 'line', label: t('ws.fieldbook.line') }, { k: 'd', label: t('ws.fieldbook.date'), f: s => fmtDay(s.day * DAY) }, { k: 'sh', label: t('ws.fieldbook.shift'), f: s => (s.shift ? '12-24' : '00-12') },
              { k: 'code', label: t('ws.fieldbook.standby'), f: s => { const sk = shiftKey(s) as string; return s.standby ? <Chip>{s.standby}</Chip> : <select value={code[sk] || ''} aria-label={t('ws.fieldbook.standby')} onChange={e => setCode(c => ({ ...c, [sk]: e.target.value }))} data-testid={'f124-code-' + sk}><option value="">—</option>{Object.keys(STANDBY).map(k => <option key={k} value={k}>{k}</option>)}</select>; } },
              { k: 'p', label: '', f: s => (s.standby ? null : <Btn onClick={() => post(s)} title={t('ws.fieldbook.post_tip')} data-testid={'f124-post-' + shiftKey(s)}>{t('ws.fieldbook.post')}</Btn>) }]} />
          </Sec>
        </>) : null}
        {tab === 'dash' ? (<>
          <div className="c4-kpis" data-testid="f124-tiles">{md.tiles.map(x => <div key={x.id} title={t('ws.fieldbook.source', { sheet: x.source.sheet, rows: '' })}><Kpi label={t('ws.fieldbook.ptile_' + x.id)} value={x.value} sub={x.sub} testid={'f124-tile-' + x.id} /></div>)}</div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <Sec title={t('ws.fieldbook.scurve')} testid="f124-scurve">
              <svg viewBox={`0 0 ${W} 120`} width={W} height={120} role="img" aria-label={t('ws.fieldbook.scurve_aria', { a: curve[curve.length - 1].actual, p: curve[curve.length - 1].planned })} style={{ maxWidth: '100%' }}>
                <polyline points={curve.map(c => cx(c.t) + ',' + cy(c.planned)).join(' ')} fill="none" stroke="#7A8594" strokeWidth="1.5" strokeDasharray="4 2" />
                <polyline points={curve.map(c => cx(c.t) + ',' + cy(c.actual)).join(' ')} fill="none" stroke="#2F6FB0" strokeWidth="2" data-testid="f124-actual-line" />
                <line x1={cx(md.cutoff)} x2={cx(md.cutoff)} y1={0} y2={110} stroke="var(--bad)" strokeDasharray="2 2" />
              </svg>
              <Tbl testid="f124-weights" rows={md.weights.rows} cols={[{ k: 'line', label: t('ws.fieldbook.line') }, { k: 'km', label: t('ws.fieldbook.km'), num: true, f: r => r.km.toFixed(3) }, { k: 'pct', label: t('ws.fieldbook.weight'), num: true, f: r => r.pct.toFixed(1) + ' %' }]} />
              <div className="c4-note">{t('ws.fieldbook.inside_line')}</div>
            </Sec>
            <Sec title={t('ws.fieldbook.history')} testid="f124-history">
              <Tbl testid="f124-history-tbl" rows={md.history.rows} cols={[{ k: 'at', label: t('ws.fieldbook.cutoff_col'), f: r => fmtDay(r.at * DAY) }, { k: 'rate', label: t('ws.fieldbook.rate'), num: true, f: r => n1(r.rate) }, { k: 'end', label: t('ws.fieldbook.end_lay'), f: r => fmtDay(r.end * DAY) }, { k: 'v', label: t('ws.fieldbook.vs_base'), num: true, f: r => '+' + r.vsBaseline + ' d' }]} />
              <div className="c4-note" data-testid="f124-actual-end">{t('ws.fieldbook.actual_end', { b: fmtDay(md.history.baselineEnd * DAY), a: fmtDay(md.history.actualEnd * DAY), v: md.history.actualVs })}</div>
            </Sec>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <Sec title={t('ws.fieldbook.vessel_time_h', { h: n0(md.time.total) })} testid="f124-time">
              <Tbl testid="f124-time-tbl" rows={md.time.rows} cols={[{ k: 'cls', label: t('ws.fieldbook.class') }, { k: 'h', label: t('ws.fieldbook.hours'), num: true, f: r => n0(r.h) }, { k: 'pct', label: '%', num: true, f: r => n1(r.pct) }]} />
            </Sec>
            <Sec title={t('ws.fieldbook.downtime_h', { h: n0(md.time.downtime) })} testid="f124-down">
              <Tbl testid="f124-causes" rows={md.time.causes} cols={[{ k: 'k', label: t('ws.fieldbook.cause') }, { k: 'h', label: t('ws.fieldbook.hours'), num: true, f: r => n0(r.h) }]} />
              <Tbl testid="f124-parties" rows={md.time.parties} cols={[{ k: 'k', label: t('ws.fieldbook.party') }, { k: 'h', label: t('ws.fieldbook.hours'), num: true, f: r => n0(r.h) }]} />
            </Sec>
            <Sec title={t('ws.fieldbook.signoff_of', { n: md.signOff.signed, of: md.signOff.of })} testid="f124-sign">
              <Tbl testid="f124-sign-tbl" rows={md.signOff.rows} cols={[{ k: 'role', label: t('ws.fieldbook.role') }, { k: 'party', label: t('ws.fieldbook.party') }, { k: 'at', label: t('ws.fieldbook.signed'), f: r => (r.at != null ? fmt(r.at) : '—') }, { k: 'method', label: t('ws.fieldbook.method') }]} />
            </Sec>
          </div>
        </>) : null}
      </div>
    </div>
  );
}
