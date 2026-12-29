// F122 HLV book (XLG-60..64, 76..79, 165): the hourly Gantt of the HLV Aurora book (one row, three layers, 6 h columns from the 06:00
// report day, EN / Local text, 2WLA print preset), the Dashboard tiles and weighted progress, and the Change Log with the file-name checks
// and the reissue rule. Numbers: workspace/logic/fieldBooks.js hlvModel over analysis/xlg/hlv*.js on the synthetic sample book.
import React, { useMemo, useState } from 'react';
import { Sec, Kpi, Chip, Btn, Tabs, Radio } from './c04kit.tsx';
import { useBook, Empty, Tbl, Layers, fmt, n1 } from './F122kit.tsx';
import type { BookApi } from './F122kit.tsx';
import { hlvModel, HLV_WINDOW } from '../logic/fieldBooks.js';
import { textOf, isInterface, closePeriod } from '../../analysis/xlg/hlvGantt.ts';
import { reissue, fileName } from '../../analysis/xlg/fieldIssue.ts';
import { DAY } from '../../analysis/xlg/fieldTime.ts';
import { useHostView } from '../logic/hostView.js';

const W = 360;

const VIEWS = ['gantt', 'dash', 'log'] as const;
type ViewKey = (typeof VIEWS)[number];

interface HlvBookState {
  loaded?: boolean;
  periods?: unknown[];
  [key: string]: unknown;
}

type HlvFileRow = { name: string; cutoff: number; status: string; missingHours?: number };
type HlvSpan = { start: number; finish: number; hours: number };
type HlvActRow = { id: string; base?: HlvSpan | null; actual?: HlvSpan | null; forecast?: HlvSpan | null };
type HlvTimeRow = { cls: string; toDate: number; pct: number; last24: number };
type HlvWbsRow = { id: string; weight: number; pct: number; earned: number; source: string };
type HlvLogRow = { name: string; hash: string; first?: boolean; toActual?: number; moved: unknown[]; flag?: boolean };
type HlvCheckRow = { name: string; pass: boolean; flags: { msg: string }[] };

interface HlvModel {
  cutoff: number;
  issues: { name: string; content: { items: unknown[] } }[];
  imp: { counts: { plan: number; actual: number; forecast: number }; activities: unknown[]; logbook: unknown[]; unpaired: unknown[]; confirm: unknown[] };
  scale: { perDay: number; cols: unknown[] };
  files: HlvFileRow[];
  acts: HlvActRow[];
  print: { pages: unknown[]; cols: number; paper: string; repeatRows: string | number; collapsed: number; signOff: string[] };
  tiles: { id: string; value: string | number; sub?: string; source: { sheet: string; rows: string | number } }[];
  time: { rows: HlvTimeRow[] };
  wbs: { overall: number; plan: number; spi: number; rows: HlvWbsRow[] };
  log: HlvLogRow[];
  checks: HlvCheckRow[];
}

export interface F122WindowProps {
  api: BookApi & {
    t: (key: string, params?: Record<string, unknown>) => string;
    prefs: (id: string) => { get: (k: string, def: string) => string; set: (k: string, v: string) => void };
  };
  props?: Record<string, unknown>;
}

export default function F122Window({ api, props }: F122WindowProps) {
  const t = api.t;
  const pf = api.prefs('F122');
  const [st, save] = useBook<HlvBookState>(api, 'F122');
  const [tab, setTab] = useHostView(props, VIEWS, () => pf.get('tab', 'gantt')) as [ViewKey, (v: ViewKey) => void];
  const [mode, setMode] = useState(() => pf.get('text', 'en'));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [print, setPrint] = useState(false);
  const [reason, setReason] = useState('');
  const md = useMemo<HlvModel | null>(() => (st ? (hlvModel(st) as HlvModel) : null), [st]);
  const go = (v: ViewKey) => { pf.set('tab', v); setTab(v); setMsg(null); };
  if (!st || !md) return <div className="c4" data-testid="f122"><div className="c4-body"><Empty t={t} what={t('ws.fieldbook.hlv_book')} testid="f122" onLoad={() => save({ loaded: true }, t('ws.fieldbook.load'))} /></div></div>;

  const x = (m: number) => Math.max(0, Math.min(W, (m - HLV_WINDOW) / (16 * DAY) * W));
  const last = md.issues[md.issues.length - 1];
  const book = fileName({ project: 'P1', type: 'HLV', vessel: 'Aurora', kind: '2WLA', cutoff: md.cutoff, rev: 0 });
  const tryClose = () => {
    try {
      const r = (closePeriod as unknown as (args: Record<string, unknown>) => { periods: unknown[]; writes: unknown[] })({ periods: st.periods || [], dpr: 'DPR-111', from: md.cutoff - DAY, to: md.cutoff, at: md.cutoff, acts: md.imp.activities });
      save({ ...st, periods: r.periods }, t('ws.fieldbook.close_period'));
      setMsg({ ok: true, text: t('ws.fieldbook.closed', { dpr: 'DPR-111', n: r.writes.length }) });
    } catch (e: unknown) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); }
  };
  const same = () => {
    const r = reissue({ prevName: last.name, prev: last.content, next: JSON.parse(JSON.stringify(last.content)), reason: reason || t('ws.fieldbook.no_reason') }) as { refused?: boolean; why?: string; keep?: string; name?: string };
    setMsg(r.refused ? { ok: false, text: t('ws.fieldbook.refused', { why: r.why, keep: r.keep }) } : { ok: true, text: r.name || '' });
  };
  const changed = () => {
    const r = reissue({ prevName: last.name, prev: last.content, next: { ...last.content, items: [...last.content.items, { no: 29 }] }, reason }) as { refused?: boolean; why?: string; keep?: string; name?: string };
    setMsg(r.refused ? { ok: false, text: t('ws.fieldbook.refused', { why: r.why, keep: r.keep }) } : { ok: true, text: t('ws.fieldbook.reissued', { name: r.name }) });
  };

  return (
    <div className="c4" data-testid="f122">
      <div className="c4-head">
        <span className="c4-title">{t('ws.fieldbook.hlv_book')}</span>
        <Chip testid="f122-file" title={t('ws.fieldbook.file_tip')}>{book}</Chip>
        <Chip testid="f122-cutoff">{t('ws.fieldbook.cutoff', { at: fmt(md.cutoff) })}</Chip>
        <span className="c4-grow" />
        <Btn onClick={() => save({ loaded: true }, t('ws.fieldbook.reset'))} title={t('ws.fieldbook.reset_tip')} data-help={t('ws.fieldbook.reset_tip')} data-testid="f122-reset">{t('ws.fieldbook.reset')}</Btn>
      </div>
      <Tabs value={tab} onChange={go} tabs={VIEWS.map((v) => ({ v, label: t('ws.fieldbook.tab_' + v) }))} />
      <div className="c4-body">
        {msg ? <div className={'c4-note' + (msg.ok ? '' : ' c4-bad')} role={msg.ok ? 'status' : 'alert'} data-testid="f122-msg">{msg.text}</div> : null}
        {tab === 'gantt' ? (<>
          <div className="c4-kpis">
            <Kpi label={t('ws.fieldbook.legacy_rows')} value={`${md.imp.counts.plan} / ${md.imp.counts.actual} / ${md.imp.counts.forecast}`} sub={t('ws.fieldbook.legacy_sub')} testid="f122-rows" />
            <Kpi label={t('ws.fieldbook.activities')} value={md.imp.activities.length} testid="f122-acts" />
            <Kpi label={t('ws.fieldbook.to_logbook')} value={md.imp.logbook.length} sub={t('ws.fieldbook.unpaired', { n: md.imp.unpaired.length })} testid="f122-logbook" />
            <Kpi label={t('ws.fieldbook.to_confirm')} value={md.imp.confirm.length} testid="f122-confirm" />
            <Kpi label={t('ws.fieldbook.timescale')} value={t('ws.fieldbook.per_day', { n: md.scale.perDay })} sub={t('ws.fieldbook.cols', { n: md.scale.cols.length })} testid="f122-scale" />
          </div>
          <Sec title={t('ws.fieldbook.legacy_files')} testid="f122-files">
            <Tbl testid="f122-files-tbl" rows={md.files} cols={[{ k: 'name', label: t('ws.fieldbook.file') }, { k: 'c', label: t('ws.fieldbook.cutoff_col'), f: (r) => fmt(r.cutoff) }, { k: 's', label: t('ws.fieldbook.status'), f: (r) => (r.status === 'flagged' ? <Chip kind="bad">{t('ws.fieldbook.not_reported', { h: r.missingHours })}</Chip> : t('ws.fieldbook.gap_' + r.status)) }]} />
          </Sec>
          <Sec title={t('ws.fieldbook.window', { n: md.acts.length })} testid="f122-gantt" right={<>
            <Radio value={mode} onChange={(v) => { pf.set('text', v); setMode(v); }} testid="f122-text" options={[{ v: 'en', label: t('ws.fieldbook.text_en') }, { v: 'local', label: t('ws.fieldbook.text_local') }, { v: 'both', label: t('ws.fieldbook.text_both') }]} />
            <Btn onClick={tryClose} title={t('ws.fieldbook.close_tip')} data-help={t('ws.fieldbook.close_tip')} data-testid="f122-close">{t('ws.fieldbook.close_period')}</Btn>
            <Btn onClick={() => setPrint((p) => !p)} data-testid="f122-print" title={t('ws.fieldbook.print_tip')}>{t('ws.fieldbook.print')}</Btn></>}>
            {print ? <div className="c4-note" data-testid="f122-print-plan">{t('ws.fieldbook.print_plan', { pages: md.print.pages.length, cols: md.print.cols, paper: md.print.paper, rows: md.print.repeatRows, done: md.print.collapsed, sign: md.print.signOff.join(' / ') })}</div> : null}
            <Tbl testid="f122-acts-tbl" rows={md.acts.slice(0, 60)} rowKey={(a) => a.id} cols={[
              { k: 'id', label: t('ws.fieldbook.id') }, { k: 'tx', label: t('ws.fieldbook.text'), f: (a) => <>{textOf(a, mode)}{isInterface(a, 'HLV Aurora') ? <> <Chip>{t('ws.fieldbook.interface')}</Chip></> : null}</> },
              { k: 'b', label: t('ws.fieldbook.base_h'), num: true, f: (a) => (a.base ? n1(a.base.hours) : '') }, { k: 'a', label: t('ws.fieldbook.actual_h'), num: true, f: (a) => (a.actual ? n1(a.actual.hours) : '') },
              { k: 'f', label: t('ws.fieldbook.forecast_h'), num: true, f: (a) => (a.forecast ? n1(a.forecast.hours) : '') },
              { k: 'bar', label: t('ws.fieldbook.bars'), f: (a) => <Layers x={x} w={W} base={a.base ? { t0: a.base.start, t1: a.base.finish } : null} actual={a.actual ? { t0: a.actual.start, t1: a.actual.finish } : null} forecast={a.forecast ? [{ t0: a.forecast.start, t1: a.forecast.finish }] : null} cut={md.cutoff} /> }]} />
            {md.acts.length > 60 ? <div className="c4-note">{t('ws.fieldbook.more', { n: md.acts.length - 60 })}</div> : null}
          </Sec>
        </>) : null}
        {tab === 'dash' ? (<>
          <div className="c4-kpis" data-testid="f122-tiles">
            {md.tiles.map((x) => <div key={x.id} title={t('ws.fieldbook.source', { sheet: x.source.sheet, rows: x.source.rows })} data-help={t('ws.fieldbook.tile_help')}><Kpi label={t('ws.fieldbook.tile_' + x.id)} value={x.value} sub={x.sub} testid={'f122-tile-' + x.id} /></div>)}
          </div>
          <Sec title={t('ws.fieldbook.vessel_time')} testid="f122-time">
            <Tbl testid="f122-time-tbl" rows={md.time.rows} cols={[{ k: 'cls', label: t('ws.fieldbook.class') }, { k: 'toDate', label: t('ws.fieldbook.to_date_h'), num: true, f: (r) => n1(r.toDate) }, { k: 'pct', label: '%', num: true, f: (r) => n1(r.pct) }, { k: 'last24', label: t('ws.fieldbook.last24'), num: true, f: (r) => n1(r.last24) }]} />
          </Sec>
          <Sec title={t('ws.fieldbook.weighted', { o: md.wbs.overall, p: md.wbs.plan, spi: md.wbs.spi })} testid="f122-wbs">
            <Tbl testid="f122-wbs-tbl" rows={md.wbs.rows} cols={[{ k: 'id', label: t('ws.fieldbook.wbs') }, { k: 'weight', label: t('ws.fieldbook.weight'), num: true, f: (r) => r.weight.toFixed(3) }, { k: 'pct', label: '%', num: true }, { k: 'earned', label: t('ws.fieldbook.earned'), num: true, f: (r) => r.earned.toFixed(3) }, { k: 'source', label: t('ws.fieldbook.from') }]} />
          </Sec>
        </>) : null}
        {tab === 'log' ? (<>
          <Sec title={t('ws.fieldbook.change_log')} testid="f122-log">
            <Tbl testid="f122-log-tbl" rows={md.log} cols={[{ k: 'name', label: t('ws.fieldbook.file') }, { k: 'hash', label: t('ws.fieldbook.hash'), f: (r) => <code>{r.hash}</code> }, { k: 'a', label: t('ws.fieldbook.to_actual'), num: true, f: (r) => (r.first ? '' : r.toActual) }, { k: 'm', label: t('ws.fieldbook.moved'), num: true, f: (r) => (r.first ? '' : r.moved.length) }, { k: 'flag', label: t('ws.fieldbook.flag'), f: (r) => (r.flag ? <Chip kind="bad">{t('ws.fieldbook.identical')}</Chip> : '') }]} />
          </Sec>
          <Sec title={t('ws.fieldbook.checks')} testid="f122-checks">
            <Tbl testid="f122-checks-tbl" rows={md.checks} cols={[{ k: 'name', label: t('ws.fieldbook.file') }, { k: 'p', label: t('ws.fieldbook.status'), f: (r) => (r.pass ? t('ws.fieldbook.pass') : <Chip kind="bad">{r.flags.map((f) => f.msg).join('; ')}</Chip>) }]} />
          </Sec>
          <Sec title={t('ws.fieldbook.reissue', { name: last.name })} testid="f122-reissue">
            <label className="c4-field">{t('ws.fieldbook.reason')}<input value={reason} onChange={(e) => setReason(e.target.value)} data-testid="f122-reason" /></label>
            <Btn onClick={same} data-testid="f122-reissue-same" title={t('ws.fieldbook.same_tip')}>{t('ws.fieldbook.reissue_same')}</Btn>
            <Btn onClick={changed} data-testid="f122-reissue-change" title={t('ws.fieldbook.change_tip')}>{t('ws.fieldbook.reissue_change')}</Btn>
          </Sec>
        </>) : null}
      </div>
    </div>
  );
}
