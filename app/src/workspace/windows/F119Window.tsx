// F119 DSV logbook and charter (XLG-32..39): the start-only Logbook (End = the next Start, the last 7 days by default), the 24 h day check
// with the 00:00 split, the activity type picker from the lookup, log rows to schedule actuals, breakdowns and the Grey-area note; the
// Charter summary: type to category, hours and day-rate cost per category per month, allowances, the charter period and the standby
// claim sheet as .xlsx. Numbers: workspace/logic/dsvStore.js logModel over analysis/xlg/dsvLog.js.
import React, { useMemo, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { Sec, Kpi, Chip, Btn, Tabs, Radio } from './c04kit.tsx';
import { useDsv, BookBar, DsvEmpty, Msg, SrcNote, Tbl as RawTbl, WriteBtn, fm, hh, n0 } from './dsvkit.tsx';
import type { DsvMsg } from './dsvkit.tsx';
import type { BookApi } from './F122kit.tsx';
import { logModel, logFixOp } from '../logic/dsvStore.ts';
import { writeXlsx, download } from '../../analysis/quality/xlsx.ts';
import { useHostView } from '../logic/hostView.ts';

const VIEWS = ['log', 'charter'] as const;
type ViewKey = (typeof VIEWS)[number];

interface TblCol<R> {
  k: string;
  label: string;
  f?: (r: R) => ReactNode;
  num?: boolean;
}

const Tbl = RawTbl as unknown as <R>(props: {
  cols: TblCol<R>[];
  rows: R[];
  testid: string;
  rowKey?: (r: R) => string | number;
  rowClass?: (r: R) => string | undefined;
}) => ReactElement | null;

interface DsvLogRow {
  i: number;
  band?: boolean;
  day: number;
  start: number;
  end: number;
  nextDay?: boolean;
  dur: number;
  type: string;
  desc?: string;
  sealine?: string;
  platform?: string;
  spool?: string;
  note?: string;
}

interface DayFlagRow {
  day: number;
  typedMin: number;
  cause: string;
}

interface BreakdownRow {
  i: number;
  min: number;
  close?: number | null;
}

interface CharterSummary {
  totalMin: number;
  usd: number;
  claim: { min: number; usd: number };
  unpaid: { usd: number };
  months: string[];
  cat: Record<string, { byMonth: number[]; min: number; usd: number }>;
  perDay: (month: string) => (Record<string, number> & { day: number })[];
}

interface DsvLogModel {
  src: unknown;
  D: DsvLogRow[];
  end: number;
  days: number;
  last7: { rows: number[] };
  dayCheck: { flagged: DayFlagRow[] };
  fix: { splits: number; endFixed: number };
  picker: { error?: string; types: unknown[] };
  toSchedule: { linked: number; total: number };
  grey: { min: number; rows: unknown[]; missing: unknown[] };
  catOf: (type: string) => string | null;
  breakdowns: BreakdownRow[];
  charter?: CharterSummary | null;
  charterError?: string;
  allow: { breakdown: { used: number; allow: number }; standby: { used: number; allow: number } };
  period: { outsideMin: number };
  types: { counts: Record<string, number>; unmapped: string[] };
  sheet: () => unknown[][];
}

export interface F119WindowProps {
  api: BookApi & {
    t: (key: string, params?: Record<string, unknown>) => string;
    prefs: (id: string) => { get: (k: string, def: string) => string; set: (k: string, v: string) => void };
  };
  props?: Record<string, unknown>;
}

export default function F119Window({ api, props }: F119WindowProps) {
  const t = api.t;
  const pf = api.prefs('F119');
  const [st, save, held] = useDsv(api);
  const [tab, setTab] = useHostView(props, VIEWS, () => pf.get('tab', 'log')) as [ViewKey, (v: ViewKey) => void];
  const [days, setDays] = useState(() => pf.get('days', '7'));
  const [msg, setMsg] = useState<DsvMsg | null>(null);
  const [month, setMonth] = useState<string>('');
  const m = useMemo<DsvLogModel | null>(() => (st ? (logModel(st, held) as DsvLogModel) : null), [st, held]);
  const saveAny = save as (next: unknown, label?: string) => unknown;
  if (!st || !m) return <DsvEmpty t={t} save={saveAny} testid="f119" />;
  const go = (v: ViewKey) => { pf.set('tab', v); setTab(v); setMsg(null); };
  const rows = days === '7' ? m.last7.rows.map((i) => m.D[i]) : m.D;
  const tb = m.charter;
  const cats = tb ? Object.keys(tb.cat) : [];
  const exportSheet = () => {
    download('Charter summary.xlsx', writeXlsx([{ name: 'Charter summary', rows: m.sheet() }]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    setMsg({ ok: true, text: t('ws.xlgdsv.charter_saved') });
  };
  const perDay = tb && month ? tb.perDay(month) : null;
  const charterOps = () => [{ op: 'sheet', name: 'Charter summary', values: m.sheet() }]; // XLG-39: in place, values only

  return (
    <div className="c4" data-testid="f119">
      <BookBar t={t} api={api} title={t('ws.xlgdsv.f119')} testid="f119" save={saveAny} held={held} setMsg={setMsg} />
      <Tabs value={tab} onChange={go} tabs={VIEWS.map((v) => ({ v, label: t('ws.xlgdsv.tab_' + v) }))} />
      <div className="c4-body">
        <Msg msg={msg} testid="f119-msg" />
        <SrcNote t={t} src={m.src as never} held={held} testid="f119-src" />
        {tab === 'log' ? (<>
          <div className="c4-kpis">
            <Kpi label={t('ws.xlgdsv.log_rows')} value={n0(m.D.length)} sub={t('ws.xlgdsv.log_to', { end: fm(m.end) })} testid="f119-rows" />
            <Kpi label={t('ws.xlgdsv.days_flagged')} value={m.dayCheck.flagged.length} sub={t('ws.xlgdsv.split_plan', { n: m.fix.splits, e: m.fix.endFixed })} testid="f119-flagged" />
            <Kpi label={t('ws.xlgdsv.types')} value={m.picker.error ? '—' : m.picker.types.length} sub={m.picker.error || t('ws.xlgdsv.types_ok')} testid="f119-types" />
            <Kpi label={t('ws.xlgdsv.linked')} value={`${n0(m.toSchedule.linked)} / ${n0(m.toSchedule.total)}`} sub={t('ws.xlgdsv.linked_sub')} testid="f119-linked" />
            <Kpi label={t('ws.xlgdsv.grey')} value={hh(m.grey.min)} sub={t('ws.xlgdsv.grey_sub', { n: m.grey.rows.length, missing: m.grey.missing.length })} testid="f119-grey" />
          </div>
          <Sec title={t('ws.xlgdsv.log_title')} testid="f119-log" right={<Radio value={days} onChange={(v) => { pf.set('days', v); setDays(v); }} testid="f119-days" options={[{ v: '7', label: t('ws.xlgdsv.last7') }, { v: 'all', label: t('ws.xlgdsv.all_days') }]} />}>
            <Tbl testid="f119-log-tbl" rows={rows.slice(0, 200)} rowKey={(r) => r.i} rowClass={(r) => (r.band ? 'c4-alt' : undefined)} cols={[
              { k: 'day', label: t('ws.xlgdsv.date'), f: (r) => fm(r.day, { time: false }) }, { k: 's', label: t('ws.xlgdsv.start'), f: (r) => fm(r.start) },
              { k: 'e', label: t('ws.xlgdsv.end'), f: (r) => (r.nextDay ? t('ws.xlgdsv.next_day') : fm(r.end)) }, { k: 'd', label: t('ws.xlgdsv.dur_h'), num: true, f: (r) => hh(r.dur) },
              { k: 'type', label: t('ws.xlgdsv.type') }, { k: 'cat', label: t('ws.xlgdsv.category'), f: (r) => <Chip>{m.catOf(r.type) || t('ws.xlgdsv.no_category')}</Chip> },
              { k: 'desc', label: t('ws.xlgdsv.desc') }, { k: 'sealine', label: t('ws.xlgdsv.sealine') }, { k: 'platform', label: t('ws.xlgdsv.platform') }, { k: 'spool', label: t('ws.xlgdsv.spool') }, { k: 'note', label: t('ws.xlgdsv.note') }]} />
            {rows.length > 200 ? <div className="c4-note">{t('ws.xlgdsv.more', { n: rows.length - 200 })}</div> : null}
          </Sec>
          <Sec title={t('ws.xlgdsv.daycheck_title')} testid="f119-daycheck" right={m.fix.splits + m.fix.endFixed ? <WriteBtn t={t} api={api} setMsg={setMsg} ops={() => [logFixOp(m.fix, held)]} testid="f119-write-log" tip={t('ws.xlgdsv.write_log_tip')} /> : null}>
            <div className="c4-note">{t('ws.xlgdsv.daycheck_note')}</div>
            <Tbl testid="f119-daycheck-tbl" rows={m.dayCheck.flagged} rowKey={(d) => d.day} cols={[{ k: 'day', label: t('ws.xlgdsv.date'), f: (d) => fm(d.day, { time: false }) },
              { k: 'h', label: t('ws.xlgdsv.typed_h'), num: true, f: (d) => hh(d.typedMin) }, { k: 'cause', label: t('ws.xlgdsv.cause'), f: (d) => <Chip kind="warn">{d.cause}</Chip> }]} />
          </Sec>
          <Sec title={t('ws.xlgdsv.breakdowns_title', { n: m.breakdowns.length })} testid="f119-bd">
            <Tbl testid="f119-bd-tbl" rows={m.breakdowns} rowKey={(b) => b.i} cols={[{ k: 's', label: t('ws.xlgdsv.start'), f: (b) => fm(m.D[b.i].start) }, { k: 'type', label: t('ws.xlgdsv.type'), f: (b) => m.D[b.i].type },
              { k: 'p', label: t('ws.xlgdsv.platform'), f: (b) => m.D[b.i].platform }, { k: 'h', label: t('ws.xlgdsv.down_h'), num: true, f: (b) => hh(b.min) },
              { k: 'c', label: t('ws.xlgdsv.closed_by'), f: (b) => (b.close == null ? <Chip kind="bad">{t('ws.xlgdsv.open')}</Chip> : fm(m.D[b.close].start)) }]} />
          </Sec>
        </>) : null}
        {tab === 'charter' ? (m.charterError || !tb ? <div className="c4-note c4-bad" role="alert" data-testid="f119-charter-error">{t('ws.xlgdsv.charter_error', { why: m.charterError })}</div> : (<>
          <div className="c4-kpis">
            <Kpi label={t('ws.xlgdsv.total_h')} value={hh(tb.totalMin)} sub={t('ws.xlgdsv.days_n', { n: m.days })} testid="f119-total" />
            <Kpi label={t('ws.xlgdsv.usd')} value={n0(tb.usd)} testid="f119-usd" />
            <Kpi label={t('ws.xlgdsv.claim')} value={hh(tb.claim.min)} sub={t('ws.xlgdsv.claim_usd', { usd: n0(tb.claim.usd) })} testid="f119-claim" />
            <Kpi label={t('ws.xlgdsv.allow_bd')} value={`${hh(m.allow.breakdown.used)} / ${hh(m.allow.breakdown.allow)}`} testid="f119-allow-bd" />
            <Kpi label={t('ws.xlgdsv.allow_sb')} value={`${hh(m.allow.standby.used)} / ${hh(m.allow.standby.allow)}`} testid="f119-allow-sb" />
            <Kpi label={t('ws.xlgdsv.outside')} value={hh(m.period.outsideMin)} sub={t('ws.xlgdsv.outside_sub')} testid="f119-outside" />
          </div>
          <Sec title={t('ws.xlgdsv.types_title', { n: m.types.unmapped.length })} testid="f119-map">
            <Tbl testid="f119-map-tbl" rows={Object.entries(m.types.counts)} rowKey={(r) => r[0]} cols={[{ k: 'c', label: t('ws.xlgdsv.category'), f: (r) => r[0] }, { k: 'n', label: t('ws.xlgdsv.types'), num: true, f: (r) => r[1] }]} />
            {m.types.unmapped.length ? <div className="c4-note c4-bad" data-testid="f119-unmapped">{t('ws.xlgdsv.unmapped', { list: m.types.unmapped.join(', ') })}</div> : null}
          </Sec>
          <Sec title={t('ws.xlgdsv.charter_title')} testid="f119-charter" right={<><WriteBtn t={t} api={api} setMsg={setMsg} ops={charterOps} testid="f119-write-charter" tip={t('ws.xlgdsv.write_charter_tip')} /><Btn onClick={exportSheet} title={t('ws.xlgdsv.charter_export_tip')} data-help={t('ws.xlgdsv.charter_export_tip')} data-testid="f119-export">{t('ws.xlgdsv.charter_export')}</Btn></>}>
            <Tbl testid="f119-charter-tbl" rows={cats} rowKey={(c) => c} cols={[{ k: 'c', label: t('ws.xlgdsv.category'), f: (c) => c },
              ...tb.months.map((mo, i) => ({ k: mo, label: mo, num: true, f: (c: string) => hh(tb.cat[c].byMonth[i]) })),
              { k: 'h', label: t('ws.xlgdsv.total_h'), num: true, f: (c) => hh(tb.cat[c].min) }, { k: 'u', label: t('ws.xlgdsv.usd'), num: true, f: (c) => n0(tb.cat[c].usd) }]} />
            <div className="c4-note" data-testid="f119-unpaid">{t('ws.xlgdsv.unpaid', { usd: n0(tb.unpaid.usd) })}</div>
          </Sec>
          <Sec title={t('ws.xlgdsv.perday_title')} testid="f119-perday" right={<Radio value={month} onChange={setMonth} testid="f119-month" options={tb.months.map((v) => ({ v, label: v }))} />}>
            {perDay ? <Tbl testid="f119-perday-tbl" rows={perDay} rowKey={(d) => d.day} cols={[{ k: 'day', label: t('ws.xlgdsv.date'), f: (d) => fm(d.day, { time: false }) },
              ...cats.map((c) => ({ k: c, label: c, num: true, f: (d: Record<string, number> & { day: number }) => hh(d[c] || 0) }))]} /> : <div className="c4-note">{t('ws.xlgdsv.pick_month')}</div>}
          </Sec>
        </>)) : null}
      </div>
    </div>
  );
}
