// F123 HLV registers (XLG-65..75, 166): Lift Register (hook load, utilisation flag, CoA gate), Pile Log (refusal sign-off), Hook-up Tracker
// (ticks write the cut-off day, coat order, steps past target, roll-up per bar), SIMOPS (cuts per shift, dive hours, Main tasks inside a dive),
// barges (sea-fastening release, 3 -> 2 scenario), vessel pool clashes and the fuel model. Edits live with the HLV book (api.ext('F122')).
import React, { useMemo, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { Sec, Kpi, Chip, Btn, Tabs } from './c04kit.tsx';
import { useBook, Empty, Tbl as RawTbl, fmt, fmtDay, n1 } from './F122kit.tsx';
import type { BookApi } from './F122kit.tsx';
import { hlvModel, hookupPlatform } from '../logic/fieldBooks.js';
import { liftRow, closePile } from '../../analysis/xlg/hlvLifts.ts';
import { tick, STEPS, COATS, STEP_NAMES, COAT_NAMES } from '../../analysis/xlg/hlvHookup.ts';
import { releaseBarge } from '../../analysis/xlg/hlvSimops.ts';
import { DAY } from '../../analysis/xlg/fieldTime.ts';
import { useHostView } from '../logic/hostView.js';

const Tbl = RawTbl as unknown as <R = Record<string, unknown>>(props: {
  cols: { k: string; label: ReactNode; f?: (row: R) => ReactNode; num?: boolean }[];
  rows: R[];
  testid: string;
  rowKey?: (row: R) => string | number;
  rowClass?: (row: R) => string | undefined;
}) => ReactElement | null;

const VIEWS = ['lifts', 'piles', 'hookup', 'simops', 'barges'];

interface LiftRow { id: string; item: string; dry: number; rig: number; daf: number; hook: number; util: number; flag?: boolean; cap: number; barReady?: boolean; coa?: string; gate: { bar: string }; status: string; done?: number | null; }
interface PileRow { platform: string; pile: string; leg: string; pen: number; target: number; last: number; signOff?: string; refusal?: boolean; }
interface HookupStepCell { done?: number | null; target?: number | null; }
interface HookupItem { no: string; text: string; steps: Record<string, HookupStepCell>; coats: Record<string, HookupStepCell>; }
interface SimopsShift { id: string; aFrom: number; cuts: number; dives: number; diveH: number; fits: boolean; }
interface BargeRow { id: string; cargo: string; sfCut: number; sfTotal: number; released?: boolean; }
interface HlvModelData {
  cutoff: number;
  kpis: { lifts: number; dryT: number; lifted: number; total: number; piles: number; pilesTotal: number; hPerPile: number };
  reg: { flagged: unknown[]; rows: LiftRow[] };
  piles: PileRow[];
  hookup: {
    counts: { done: number; total: number; pct: number };
    late: { ref: string; delay: number; holds: string[] }[];
    confirm: unknown[];
    rollup: { bars: { bar: string; done: number; total: number; pct: number }[] };
    p: { id: string; rev: string; items: HookupItem[]; coats: HookupItem[] };
  };
  simops: {
    hours: { cuts: number; diveH: number; windowH: number; liftH: number; overflow: string[]; rows: SimopsShift[] };
    matrix: { depths: string[]; legs: { leg: string; cells: string[] }[] };
    main: { flagged: { id: string; start: number; offer?: { from: number; to: number }[] }[] };
  };
  barges: BargeRow[];
  bargeScenario: { from: number; to: number; offHire: number; bargeDays: number; finish: number };
  bookings: { vessel: string; project: string; start: number; end: number }[];
  pool: { clashes: { vessel: string; a: string; b: string; from: number; to: number }[] };
  fuel: { rows: { mode: string; start: number; hours: number; burn: number; rob: number }[]; bunker?: { at: number; pct: number; rob: number } | null };
}

export interface F123WindowProps {
  api: {
    t: (k: string, v?: Record<string, unknown>) => string;
    prefs: (id: string) => { get: <T>(k: string, fb: T) => T; set: (k: string, v: unknown) => void };
    [k: string]: unknown;
  };
  props?: Record<string, unknown>;
}

export default function F123Window({ api, props }: F123WindowProps) {
  const t = api.t, pf = api.prefs('F123');
  const [st, save] = useBook(api as unknown as BookApi, 'F122') as unknown as [{ daf?: Record<string, number>; ticks?: { no: string; key: string }[]; moves?: { leg: string; depth: number; shift: string }[]; [k: string]: unknown } | null, (next: unknown, label?: string) => void];
  const [tab, setTab] = useHostView(props, VIEWS, () => pf.get('tab', 'lifts')) as [string, (v: string) => void];
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const md = useMemo<HlvModelData | null>(() => (st ? (hlvModel(st) as unknown as HlvModelData) : null), [st]);
  const go = (v: string) => { pf.set('tab', v); setTab(v); setMsg(null); };
  if (!st || !md) return <div className="c4" data-testid="f123"><div className="c4-body"><Empty t={t} what={t('ws.fieldbook.hlv_book')} testid="f123" onLoad={() => save({ loaded: true }, t('ws.fieldbook.load'))} /></div></div>;

  const say = (ok: boolean, text: string) => setMsg({ ok, text });
  const setDaf = (l: LiftRow, v: number) => {
    try { const r = liftRow({ ...l, daf: v }) as { signOffNeeded?: boolean; hook: number; util: number }; save({ ...st, daf: { ...(st.daf || {}), [l.id]: v } }, t('ws.fieldbook.daf')); say(!r.signOffNeeded, r.signOffNeeded ? t('ws.fieldbook.signoff_needed', { id: l.id, util: r.util }) : t('ws.fieldbook.hook_load', { id: l.id, hook: r.hook, util: r.util })); }
    catch (e) { say(false, e instanceof Error ? e.message : String(e)); }
  };
  const doTick = (no: string, key: string) => {
    const r = tick((hookupPlatform(st.ticks) as { p: unknown }).p, { no, key }, Math.floor(md.cutoff / DAY)) as { error?: string };
    if (r.error) { say(false, r.error); return; }
    save({ ...st, ticks: [...(st.ticks || []), { no, key }] }, t('ws.fieldbook.tick')); say(true, t('ws.fieldbook.ticked', { ref: no + '.' + key, day: fmtDay(md.cutoff) }));
  };
  const moveCell = (leg: string, depth: number, shift: string) => save({ ...st, moves: [...(st.moves || []), { leg, depth, shift }] }, t('ws.fieldbook.move_cut'));
  const hu = md.hookup, sim = md.simops, late = new Set(hu.late.map(d => d.ref));
  const stepNames = STEP_NAMES as Record<string, string>, coatNames = COAT_NAMES as Record<string, string>;
  const stepCell = (row: HookupItem, k: string, coat: boolean) => {
    const s = (coat ? row.coats : row.steps)[k]; if (!s) return null;
    if (s.done != null) return <span title={fmtDay(s.done * DAY)}>✓</span>;
    const ref = row.no + '.' + k, name = (coat ? coatNames : stepNames)[k];
    return <Btn kind={late.has(ref) ? 'bad' : undefined} onClick={() => doTick(row.no, k)} title={t('ws.fieldbook.tick_tip', { ref, name, day: s.target != null ? fmtDay(s.target * DAY) : '—' })} aria-label={t('ws.fieldbook.tick_tip', { ref, name, day: s.target != null ? fmtDay(s.target * DAY) : '—' })} data-testid={'f123-tick-' + ref}>{s.target != null ? fmtDay(s.target * DAY) : '○'}</Btn>;
  };
  return (
    <div className="c4" data-testid="f123">
      <div className="c4-head"><span className="c4-title">{t('ws.fieldbook.hlv_registers')}</span><Chip>{t('ws.fieldbook.cutoff', { at: fmt(md.cutoff) })}</Chip></div>
      <Tabs value={tab} onChange={go} tabs={VIEWS.map(v => ({ v, label: t('ws.fieldbook.tab_' + v) }))} />
      <div className="c4-body">
        {msg ? <div className={'c4-note' + (msg.ok ? '' : ' c4-bad')} role={msg.ok ? 'status' : 'alert'} data-testid="f123-msg">{msg.text}</div> : null}
        {tab === 'lifts' ? (<>
          <div className="c4-kpis">
            <Kpi label={t('ws.fieldbook.dpr_lifts')} value={`${md.kpis.lifts} · ${n1(md.kpis.dryT)} t`} testid="f123-dpr-lifts" />
            <Kpi label={t('ws.fieldbook.lifted')} value={`${md.kpis.lifted} / ${md.kpis.total}`} testid="f123-lifted" />
            <Kpi label={t('ws.fieldbook.flagged')} value={md.reg.flagged.length} sub={t('ws.fieldbook.flag_rule')} testid="f123-flagged" />
          </div>
          <Tbl testid="f123-lifts" rows={md.reg.rows} rowKey={r => r.id} cols={[
            { k: 'id', label: t('ws.fieldbook.id') }, { k: 'item', label: t('ws.fieldbook.item') }, { k: 'dry', label: t('ws.fieldbook.dry_t'), num: true }, { k: 'rig', label: t('ws.fieldbook.rig_t'), num: true },
            { k: 'daf', label: t('ws.fieldbook.daf'), f: r => <input type="number" step="0.05" min="1" defaultValue={r.daf} aria-label={t('ws.fieldbook.daf_of', { id: r.id })} title={t('ws.fieldbook.daf_tip')} onBlur={e => +e.target.value !== r.daf && setDaf(r, +e.target.value)} data-testid={'f123-daf-' + r.id} style={{ width: 60 }} /> },
            { k: 'hook', label: t('ws.fieldbook.hook_t'), num: true, f: r => n1(r.hook) }, { k: 'util', label: t('ws.fieldbook.util'), num: true, f: r => (r.flag ? <Chip kind="bad">{n1(r.util)} %</Chip> : n1(r.util) + ' %') },
            { k: 'cap', label: t('ws.fieldbook.cap_t'), num: true }, { k: 'coa', label: t('ws.fieldbook.coa'), f: r => (r.barReady ? r.coa : <Chip kind="bad">{t('ws.fieldbook.no_coa', { bar: r.gate.bar })}</Chip>) },
            { k: 'status', label: t('ws.fieldbook.status') }, { k: 'done', label: t('ws.fieldbook.done_at'), f: r => (r.done != null ? fmt(r.done) : '') }]} />
        </>) : null}
        {tab === 'piles' ? (<>
          <div className="c4-kpis"><Kpi label={t('ws.fieldbook.piles')} value={`${md.kpis.piles} / ${md.kpis.pilesTotal}`} sub={t('ws.fieldbook.h_per_pile', { h: md.kpis.hPerPile })} testid="f123-piles" /></div>
          <Tbl testid="f123-piles-tbl" rows={md.piles.filter(p => p.platform === 'PB-05')} rowKey={p => p.pile} cols={[
            { k: 'pile', label: t('ws.fieldbook.pile') }, { k: 'leg', label: t('ws.fieldbook.leg') }, { k: 'pen', label: t('ws.fieldbook.pen_m'), num: true }, { k: 'target', label: t('ws.fieldbook.target_m'), num: true },
            { k: 'last', label: t('ws.fieldbook.last_blows'), num: true }, { k: 'signOff', label: t('ws.fieldbook.signoff'), f: p => p.signOff || '' },
            { k: 'c', label: '', f: p => (p.refusal ? <Btn onClick={() => { const r = closePile(p) as { error?: string }; say(!r.error, r.error || t('ws.fieldbook.pile_closed', { pile: p.pile, ref: p.signOff })); }} title={t('ws.fieldbook.close_pile_tip')} data-testid={'f123-close-' + p.pile}>{t('ws.fieldbook.close_pile')}</Btn> : null) }]} />
        </>) : null}
        {tab === 'hookup' ? (<>
          <div className="c4-kpis">
            <Kpi label={t('ws.fieldbook.hookup')} value={`${hu.counts.done} / ${hu.counts.total}`} sub={`${hu.counts.pct} %`} testid="f123-hu-count" />
            <Kpi label={t('ws.fieldbook.past_target')} value={hu.late.length} testid="f123-hu-late" />
            <Kpi label={t('ws.fieldbook.to_confirm')} value={hu.confirm.length} sub={t('ws.fieldbook.red_fonts')} testid="f123-hu-confirm" />
          </div>
          <Sec title={t('ws.fieldbook.rollup')} testid="f123-rollup">
            <Tbl testid="f123-rollup-tbl" rows={hu.rollup.bars} cols={[{ k: 'bar', label: t('ws.fieldbook.bar') }, { k: 'n', label: t('ws.fieldbook.steps'), num: true, f: b => `${b.done} / ${b.total}` }, { k: 'pct', label: '%', num: true }]} />
          </Sec>
          <Sec title={t('ws.fieldbook.tracker', { p: hu.p.id, rev: hu.p.rev })} testid="f123-tracker">
            <Tbl testid="f123-items" rows={hu.p.items} rowKey={r => r.no} cols={[{ k: 'no', label: t('ws.fieldbook.no') }, { k: 'text', label: t('ws.fieldbook.item') }, ...(STEPS as string[]).map(k => ({ k, label: stepNames[k], f: (r: HookupItem) => stepCell(r, k, false) }))]} />
            <Tbl testid="f123-coats" rows={hu.p.coats} rowKey={r => r.no} cols={[{ k: 'no', label: t('ws.fieldbook.no') }, { k: 'text', label: t('ws.fieldbook.item') }, ...(COATS as string[]).map(k => ({ k, label: coatNames[k], f: (r: HookupItem) => stepCell(r, k, true) }))]} />
          </Sec>
          <Sec title={t('ws.fieldbook.delays')} testid="f123-delays">
            <Tbl testid="f123-delays-tbl" rows={hu.late} cols={[{ k: 'ref', label: t('ws.fieldbook.step') }, { k: 'delay', label: t('ws.fieldbook.delay_d'), num: true, f: d => '+' + d.delay }, { k: 'holds', label: t('ws.fieldbook.holds'), f: d => d.holds.join(', ') }]} />
          </Sec>
        </>) : null}
        {tab === 'simops' ? (<>
          <div className="c4-kpis">
            <Kpi label={t('ws.fieldbook.cuts')} value={sim.hours.cuts} testid="f123-cuts" />
            <Kpi label={t('ws.fieldbook.dive_h')} value={n1(sim.hours.diveH)} sub={t('ws.fieldbook.window_h', { w: sim.hours.windowH, l: sim.hours.liftH })} testid="f123-dive" />
            <Kpi label={t('ws.fieldbook.overflow')} value={sim.hours.overflow.join(', ') || '—'} testid="f123-overflow" />
          </div>
          <Sec title={t('ws.fieldbook.matrix')} testid="f123-matrix">
            <Tbl testid="f123-matrix-tbl" rows={sim.matrix.legs} rowKey={l => l.leg} cols={[{ k: 'leg', label: t('ws.fieldbook.leg') }, ...sim.matrix.depths.map((dp, i) => ({ k: 'd' + i, label: dp, f: (l: { leg: string; cells: string[] }) => (
              <select value={l.cells[i]} aria-label={t('ws.fieldbook.cut_of', { leg: l.leg, depth: dp })} onChange={e => moveCell(l.leg, i, e.target.value)} data-testid={`f123-cut-${l.leg}-${i}`}>{sim.hours.rows.map(s => <option key={s.id} value={s.id}>{s.id}</option>)}</select>) }))]} />
            <Tbl testid="f123-shifts" rows={sim.hours.rows} cols={[{ k: 'id', label: t('ws.fieldbook.shift') }, { k: 'a', label: t('ws.fieldbook.a_part'), f: s => fmt(s.aFrom) }, { k: 'cuts', label: t('ws.fieldbook.cuts'), num: true }, { k: 'dives', label: t('ws.fieldbook.dives'), num: true }, { k: 'diveH', label: t('ws.fieldbook.dive_h'), num: true }, { k: 'fits', label: t('ws.fieldbook.fits'), f: s => (s.fits ? '✓' : <Chip kind="bad">{t('ws.fieldbook.overflows')}</Chip>) }]} />
          </Sec>
          <Sec title={t('ws.fieldbook.main_check')} testid="f123-main">
            {sim.main.flagged.map(f => <div key={f.id} className="c4-note c4-bad" data-testid="f123-main-flag">{t('ws.fieldbook.main_flag', { id: f.id, at: fmt(f.start), offer: (f.offer || []).map(o => fmt(o.from) + '-' + fmt(o.to).slice(-5)).join(' + ') })}</div>)}
          </Sec>
        </>) : null}
        {tab === 'barges' ? (<>
          <Tbl testid="f123-barges" rows={md.barges} rowKey={b => b.id} cols={[{ k: 'id', label: t('ws.fieldbook.barge') }, { k: 'cargo', label: t('ws.fieldbook.cargo') }, { k: 'sf', label: t('ws.fieldbook.seafast'), num: true, f: b => `${b.sfCut} / ${b.sfTotal}` },
            { k: 'r', label: t('ws.fieldbook.status'), f: b => (b.released ? t('ws.fieldbook.released') : <Btn onClick={() => { const r = releaseBarge(b) as { error?: string }; say(!r.error, r.error || t('ws.fieldbook.released_now', { id: b.id })); }} title={t('ws.fieldbook.release_tip')} data-testid={'f123-release-' + b.id}>{t('ws.fieldbook.release')}</Btn>) }]} />
          <div className="c4-note" data-testid="f123-scenario">{t('ws.fieldbook.barge_scenario', { from: md.bargeScenario.from, to: md.bargeScenario.to, off: md.bargeScenario.offHire, d: md.bargeScenario.bargeDays, fin: fmt(md.bargeScenario.finish) })}</div>
          <Sec title={t('ws.fieldbook.pool')} testid="f123-pool">
            <Tbl testid="f123-pool-tbl" rows={md.bookings} cols={[{ k: 'vessel', label: t('ws.fieldbook.vessel') }, { k: 'project', label: t('ws.fieldbook.project') }, { k: 's', label: t('ws.fieldbook.from'), f: b => fmt(b.start) }, { k: 'e', label: t('ws.fieldbook.to'), f: b => fmt(b.end) }]} />
            {md.pool.clashes.map((c, i) => <div key={i} className="c4-note c4-bad" role="alert" data-testid="f123-clash">{t('ws.fieldbook.clash', { v: c.vessel, a: c.a, b: c.b, from: fmt(c.from), to: fmt(c.to) })}</div>)}
          </Sec>
          <Sec title={t('ws.fieldbook.fuel')} testid="f123-fuel">
            <Tbl testid="f123-fuel-tbl" rows={md.fuel.rows} cols={[{ k: 'mode', label: t('ws.fieldbook.mode') }, { k: 's', label: t('ws.fieldbook.from'), f: r => fmt(r.start) }, { k: 'hours', label: t('ws.fieldbook.hours'), num: true }, { k: 'burn', label: t('ws.fieldbook.burn_t'), num: true }, { k: 'rob', label: t('ws.fieldbook.rob_t'), num: true }]} />
            {md.fuel.bunker ? <div className="c4-note" data-testid="f123-bunker">{t('ws.fieldbook.bunker', { at: fmt(md.fuel.bunker.at), pct: md.fuel.bunker.pct, rob: md.fuel.bunker.rob })}</div> : null}
          </Sec>
        </>) : null}
      </div>
    </div>
  );
}
