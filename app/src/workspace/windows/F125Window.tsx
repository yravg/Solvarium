// F125 PLV registers (XLG-89..95): Pipe Tally (one row per joint, measured against nominal, heat search), Cargo & Shipments (each shipment
// balances, laid of shipped), the pipe-on-board warning and the MOM material summary; Crossings (as-laid KP from the Lay Log, NCR on a short
// separation), A&R log, heads against the target box (a head out of the box proposes a metrology job to the DSV book, never edits it),
// final deliverables, punch list and the handover certificate. The PLV book edits live on api.ext('F124').
import React, { useMemo, useState } from 'react';
import { Sec, Kpi, Chip, Btn, Tabs } from './c04kit.tsx';
import { useBook, Empty, Tbl, fmt, fmtDay, n0, n1 } from './F122kit.tsx';
import { plvModel } from '../logic/fieldBooks.ts';
import { heatSearch } from '../../analysis/xlg/plvTally.ts';
import { DAY } from '../../analysis/xlg/fieldTime.ts';
import { useHostView } from '../logic/hostView.ts';

const VIEWS = ['tally', 'cargo', 'cross', 'handover'] as const;
type ViewKey = (typeof VIEWS)[number];

interface PlvBookState {
  loaded?: boolean;
  proposals?: string[];
  [key: string]: unknown;
}

type PlvTallyRow = {
  line: string;
  joint: number;
  pipe: string;
  heat: string;
  len: number;
  cum: number;
  ship: string;
  bay: string;
  status: string;
  weld?: string;
  kp: number;
  dpr?: string;
};

type PlvCargoRow = {
  id: string;
  barge: string;
  line: string;
  shipped: number;
  rejected: number;
  laid: number;
  returned: number;
  deck: number;
  state: string;
  arrived?: number | null;
  eta: number;
  etaWas?: number | null;
  balanced: boolean;
};

type PlvCrossingRow = {
  id: string;
  line: string;
  kpDesign: number;
  kpLaid: number;
  joint: number;
  asset?: string;
  protection?: string;
  sub?: string;
  sepLaid: number;
  sepDesign: number;
  day?: number;
  status: string;
};

type PlvArRow = {
  id: string;
  line: string;
  joint: number;
  reason?: string;
  abandon: number;
  recover: number;
  hours: number;
  code: string;
  party: string;
  agreed: boolean;
};

type PlvHeadRow = {
  line: string;
  end: string;
  at?: string | number;
  iface?: string;
  along: number;
  across: number;
  inBox: boolean;
  outside: number;
  coa?: string;
};

type PlvDelivRow = { name: string; status: string; due?: number | null };
type PlvPunchRow = { id: string; cls: string; text: string; open: boolean };

interface PlvModel {
  book: { name: string };
  shifts: { line: string; repairs: number[] }[];
  tally: PlvTallyRow[];
  rejected: unknown[];
  roll: { rate: number };
  warning?: { days: number; stockOut: number; joint: number; kp: number; next: string; arrives: number; gapH: number; owner: string; code: string } | null;
  mom: { welds: number; remaining: number; onBoard: number; toArrive: number; rejected: number; returned: number };
  cargo: { deck: number; toDate: number; laid: number; arrived: number; planned: number; rows: PlvCargoRow[] };
  crossings: { rows: PlvCrossingRow[] };
  ar: { events: number; hours: number; weather: number; client: number; own: number; rows: PlvArRow[] };
  heads: { inBox: number; total: number; rows: PlvHeadRow[]; proposals: { text: string; why: string; to: string }[] };
  handover: { issued: number; due: number; openA: number; openB: number; closed: number; items: number; certificate: { at: number; carries: string[] } };
  deliverables: PlvDelivRow[];
  punch: PlvPunchRow[];
}

interface HeatSearchResult {
  heat: string;
  pipes: number;
  laid: number;
  from?: { joint: number; kp: number } | null;
  to?: { joint: number; kp: number } | null;
  deck: number;
  rejected: { pipe: string; why: string }[];
  repairs: { joint: number }[];
}

export interface F125WindowProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    prefs: (id: string) => { get: (k: string, def: string) => string; set: (k: string, v: string) => void };
    ext: (id: string) => unknown;
    setExt: (id: string, val: unknown, label?: string) => void;
    app?: unknown;
  };
  props?: Record<string, unknown>;
}

export default function F125Window({ api, props }: F125WindowProps) {
  const t = api.t;
  const pf = api.prefs('F125');
  const [st, save] = useBook(api as never, 'F124') as [PlvBookState | null, (next: PlvBookState, label?: string) => void];
  const [tab, setTab] = useHostView(props, VIEWS, () => pf.get('tab', 'tally')) as [ViewKey, (v: ViewKey) => void];
  const [heat, setHeat] = useState('H-41825');
  const [from, setFrom] = useState(837);
  const md = useMemo<PlvModel | null>(() => (st ? (plvModel(st) as PlvModel) : null), [st]);
  const sent = (st && st.proposals) || [];
  const go = (v: ViewKey) => { pf.set('tab', v); setTab(v); };
  if (!md) return <div className="c4" data-testid="f125"><div className="c4-body"><Empty t={t} what={t('ws.fieldbook.plv_book')} testid="f125" onLoad={() => save({ loaded: true }, t('ws.fieldbook.load'))} /></div></div>;

  const repairs = md.shifts.flatMap((s) => s.repairs.map((j) => ({ line: s.line, joint: j })));
  const hs = (heatSearch as (inp: unknown, q: string) => HeatSearchResult)({ rows: md.tally, rejected: md.rejected, repairs }, heat.trim());
  const w = md.warning;
  const cg = md.cargo;
  const l2 = md.tally.filter((r) => r.line === 'L2' && r.joint >= from && r.joint < from + 18);
  return (
    <div className="c4" data-testid="f125">
      <div className="c4-head"><span className="c4-title">{t('ws.fieldbook.plv_registers')}</span><Chip>{md.book.name}</Chip></div>
      <Tabs value={tab} onChange={go} tabs={VIEWS.map((v) => ({ v, label: t('ws.fieldbook.tab_' + v) }))} />
      <div className="c4-body">
        {tab === 'tally' ? (<>
          {w ? <div className="c4-note c4-bad" role="alert" data-testid="f125-warning">{t('ws.fieldbook.stock_out', { n: md.cargo.deck, rate: n1(md.roll.rate, 0), d: w.days, at: fmt(w.stockOut), j: w.joint, kp: w.kp.toFixed(3), next: w.next, arr: fmt(w.arrives), gap: w.gapH, owner: w.owner, code: w.code })}</div> : null}
          <div className="c4-kpis" data-testid="f125-mom">
            <Kpi label={t('ws.fieldbook.welds')} value={n0(md.mom.welds)} testid="f125-welds" /><Kpi label={t('ws.fieldbook.remaining')} value={n0(md.mom.remaining)} testid="f125-remaining" />
            <Kpi label={t('ws.fieldbook.on_board')} value={`${md.mom.onBoard} / ${n0(md.mom.toArrive)}`} testid="f125-onboard" /><Kpi label={t('ws.fieldbook.rej_ret')} value={`${md.mom.rejected} / ${md.mom.returned}`} testid="f125-rejret" />
          </div>
          <Sec title={t('ws.fieldbook.heat_search')} testid="f125-heat" right={<input value={heat} onChange={(e) => setHeat(e.target.value)} aria-label={t('ws.fieldbook.heat')} title={t('ws.fieldbook.heat_tip')} data-testid="f125-heat-input" style={{ width: 100 }} />}>
            <div className="c4-note" data-testid="f125-heat-result">{hs.pipes ? t('ws.fieldbook.heat_result', { heat: hs.heat, pipes: hs.pipes, laid: hs.laid, a: hs.from ? hs.from.joint : '—', b: hs.to ? hs.to.joint : '—', ka: hs.from ? hs.from.kp.toFixed(3) : '—', kb: hs.to ? hs.to.kp.toFixed(3) : '—', deck: hs.deck, rej: hs.rejected.map((r) => `${r.pipe} (${r.why})`).join(', ') || '0', rep: hs.repairs.map((r) => r.joint).join(', ') || '0' }) : t('ws.fieldbook.heat_none', { heat })}</div>
          </Sec>
          <Sec title={t('ws.fieldbook.tally')} testid="f125-tally" right={<label className="c4-field">{t('ws.fieldbook.from_joint')}<input type="number" min="1" value={from} onChange={(e) => setFrom(Math.max(1, +e.target.value || 1))} data-testid="f125-from" style={{ width: 70 }} /></label>}>
            <Tbl testid="f125-tally-tbl" rows={l2} rowKey={(r) => r.joint} cols={[{ k: 'joint', label: t('ws.fieldbook.joint'), num: true }, { k: 'pipe', label: t('ws.fieldbook.pipe') }, { k: 'heat', label: t('ws.fieldbook.heat') }, { k: 'len', label: t('ws.fieldbook.tally_m'), num: true, f: (r) => r.len.toFixed(3) },
              { k: 'cum', label: t('ws.fieldbook.cum_km'), num: true, f: (r) => r.cum.toFixed(3) }, { k: 'ship', label: t('ws.fieldbook.ship') }, { k: 'bay', label: t('ws.fieldbook.bay') }, { k: 'status', label: t('ws.fieldbook.status') }, { k: 'weld', label: t('ws.fieldbook.weld'), f: (r) => r.weld || '' },
              { k: 'kp', label: t('ws.fieldbook.kp'), num: true, f: (r) => (r.status === 'laid' ? r.kp.toFixed(3) : '') }, { k: 'dpr', label: t('ws.fieldbook.dpr'), f: (r) => r.dpr || '' }]} />
          </Sec>
        </>) : null}
        {tab === 'cargo' ? (<>
          <div className="c4-kpis"><Kpi label={t('ws.fieldbook.util_to_date')} value={n1(cg.toDate) + ' %'} sub={t('ws.fieldbook.laid_of', { a: n0(cg.laid), b: n0(cg.arrived) })} testid="f125-util" /><Kpi label={t('ws.fieldbook.util_planned')} value={n1(cg.planned) + ' %'} testid="f125-planned" /></div>
          <Tbl testid="f125-cargo" rows={cg.rows} rowKey={(s) => s.id} cols={[{ k: 'id', label: t('ws.fieldbook.ship') }, { k: 'barge', label: t('ws.fieldbook.barge') }, { k: 'line', label: t('ws.fieldbook.line') }, { k: 'shipped', label: t('ws.fieldbook.shipped'), num: true }, { k: 'rejected', label: t('ws.fieldbook.rejected'), num: true },
            { k: 'laid', label: t('ws.fieldbook.laid'), num: true }, { k: 'returned', label: t('ws.fieldbook.returned'), num: true }, { k: 'deck', label: t('ws.fieldbook.on_deck'), num: true }, { k: 'state', label: t('ws.fieldbook.status'), f: (s) => <Chip kind={s.state === 'late' ? 'bad' : undefined}>{t('ws.fieldbook.ship_' + s.state.replace(' ', '_'))}</Chip> },
            { k: 'eta', label: t('ws.fieldbook.arrived_eta'), f: (s) => (s.arrived != null ? fmtDay(s.arrived * DAY) : s.etaWas != null ? t('ws.fieldbook.eta_was', { now: fmt(s.eta), was: fmtDay(s.etaWas) }) : fmtDay(s.eta)) },
            { k: 'bal', label: t('ws.fieldbook.balance'), f: (s) => (s.balanced ? `${s.laid} of ${s.shipped}` : <Chip kind="bad">{t('ws.fieldbook.unbalanced')}</Chip>) }]} />
        </>) : null}
        {tab === 'cross' ? (<>
          <Sec title={t('ws.fieldbook.crossings')} testid="f125-cross">
            <Tbl testid="f125-cross-tbl" rows={md.crossings.rows} rowKey={(c) => c.id} cols={[{ k: 'id', label: t('ws.fieldbook.id') }, { k: 'line', label: t('ws.fieldbook.line') }, { k: 'kpDesign', label: t('ws.fieldbook.kp_design'), num: true, f: (c) => c.kpDesign.toFixed(3) }, { k: 'kpLaid', label: t('ws.fieldbook.kp_laid'), num: true, f: (c) => <span title={t('ws.fieldbook.kp_from_joint', { j: c.joint })}>{c.kpLaid.toFixed(3)}</span> },
              { k: 'asset', label: t('ws.fieldbook.asset') }, { k: 'protection', label: t('ws.fieldbook.protection') }, { k: 'sub', label: t('ws.fieldbook.subcode') }, { k: 'sep', label: t('ws.fieldbook.sep_mm'), num: true, f: (c) => `${c.sepLaid} / ${c.sepDesign}` }, { k: 'd', label: t('ws.fieldbook.date'), f: (c) => (c.day != null ? fmtDay(c.day * DAY) : '') },
              { k: 'status', label: t('ws.fieldbook.status'), f: (c) => (c.status === 'closed' ? t('ws.fieldbook.closed_st') : <Chip kind="bad" testid={'f125-ncr-' + c.id}>{c.status}</Chip>) }]} />
          </Sec>
          <Sec title={t('ws.fieldbook.ar_log', { n: md.ar.events, h: md.ar.hours, w: md.ar.weather, c: md.ar.client, o: md.ar.own })} testid="f125-ar">
            <Tbl testid="f125-ar-tbl" rows={md.ar.rows} rowKey={(e) => e.id} cols={[{ k: 'id', label: t('ws.fieldbook.event') }, { k: 'line', label: t('ws.fieldbook.line') }, { k: 'joint', label: t('ws.fieldbook.joint'), num: true }, { k: 'reason', label: t('ws.fieldbook.reason') },
              { k: 'ab', label: t('ws.fieldbook.abandon_recover'), f: (e) => `${fmt(e.abandon)} / ${fmt(e.recover)}` }, { k: 'hours', label: t('ws.fieldbook.hours'), num: true, f: (e) => n1(e.hours) }, { k: 'code', label: t('ws.fieldbook.s_code') }, { k: 'party', label: t('ws.fieldbook.party') }, { k: 'agreed', label: t('ws.fieldbook.agreed'), f: (e) => (e.agreed ? t('ws.fieldbook.agreed') : t('ws.fieldbook.own')) }]} />
          </Sec>
          <Sec title={t('ws.fieldbook.heads', { n: md.heads.inBox, of: md.heads.total })} testid="f125-heads">
            <Tbl testid="f125-heads-tbl" rows={md.heads.rows} rowKey={(h) => h.line + h.end} cols={[{ k: 'end', label: t('ws.fieldbook.head') }, { k: 'line', label: t('ws.fieldbook.line') }, { k: 'at', label: t('ws.fieldbook.at') }, { k: 'iface', label: t('ws.fieldbook.interface') }, { k: 'along', label: t('ws.fieldbook.along_m'), num: true }, { k: 'across', label: t('ws.fieldbook.across_m'), num: true },
              { k: 'box', label: t('ws.fieldbook.in_box'), f: (h) => (h.inBox ? '✓' : <Chip kind="bad">{t('ws.fieldbook.out_by', { m: h.outside })}</Chip>) }, { k: 'coa', label: t('ws.fieldbook.coa') }]} />
            {md.heads.proposals.map((p) => <div key={p.text} className="c4-note c4-bad" data-testid="f125-proposal">{p.why}. {sent.includes(p.text) ? t('ws.fieldbook.proposal_sent', { to: p.to }) : <Btn onClick={() => save({ ...st, proposals: [...sent, p.text] }, t('ws.fieldbook.propose', { text: p.text }))} title={t('ws.fieldbook.propose_tip')} data-testid="f125-propose">{t('ws.fieldbook.propose', { text: p.text })}</Btn>}</div>)}
          </Sec>
        </>) : null}
        {tab === 'handover' ? (<>
          <div className="c4-kpis"><Kpi label={t('ws.fieldbook.deliverables')} value={t('ws.fieldbook.issued_due', { i: md.handover.issued, d: md.handover.due })} testid="f125-deliv" /><Kpi label={t('ws.fieldbook.punch')} value={t('ws.fieldbook.punch_open', { a: md.handover.openA, b: md.handover.openB })} sub={t('ws.fieldbook.closed_of', { n: md.handover.closed, of: md.handover.items })} testid="f125-punch" /></div>
          <Tbl testid="f125-deliv-tbl" rows={md.deliverables} rowKey={(d) => d.name} cols={[{ k: 'name', label: t('ws.fieldbook.deliverable') }, { k: 'status', label: t('ws.fieldbook.status'), f: (d) => t('ws.fieldbook.dl_' + d.status) }, { k: 'due', label: t('ws.fieldbook.due'), f: (d) => (d.due != null ? fmtDay(d.due * DAY) : '') }]} />
          <Tbl testid="f125-punch-tbl" rows={md.punch.filter((p) => p.open)} rowKey={(p) => p.id} cols={[{ k: 'id', label: t('ws.fieldbook.id') }, { k: 'cls', label: t('ws.fieldbook.cls') }, { k: 'text', label: t('ws.fieldbook.item') }]} />
          <div className="c4-note" data-testid="f125-cert">{t('ws.fieldbook.certificate', { d: fmtDay(md.handover.certificate.at), items: md.handover.certificate.carries.join(', ') })}</div>
        </>) : null}
      </div>
    </div>
  );
}
