// F120 DSV dashboard and S-curve (XLG-40..49): the spool step table computed from the Gantt and the Spools register (weighted block and
// overall %, previous + today = cumulative from two cut-offs, the shutdown tag), the KPI cards and spool counts per sealine, the DPR block,
// the stale-value check of the typed Dashboard cells with Use computed / Keep typed, and the S-curve: planned from the baseline, actual from
// the cut-off snapshots, forecast from the current cut-off, spools completed, the live log charts and the S-Curve sheet as .xlsx.
// Numbers: workspace/logic/dsvStore.js dashModel over analysis/xlg/dsvDash.js (the sample book: one imported book has no cut-off history).
import React, { useMemo, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { Sec, Kpi, Chip, Btn, Tabs, Radio } from './c04kit.tsx';
import { useDsv, BookBar, DsvEmpty, Msg, SrcNote, Tbl as RawTbl, WriteBtn, fm, hh, n1 } from './dsvkit.tsx';
import type { HeldDsvBook } from './dsvkit.tsx';
import type { BookApi } from './F122kit.tsx';
import { dashModel } from '../logic/dsvStore.ts';
import { writeXlsx, download } from '../../analysis/quality/xlsx.ts';
import { useHostView } from '../logic/hostView.ts';

const Tbl = RawTbl as unknown as <R = Record<string, unknown>>(props: {
  cols: { k: string; label: ReactNode; f?: (row: R) => ReactNode; num?: boolean }[];
  rows: R[];
  testid: string;
  rowKey?: (row: R) => string | number;
  rowClass?: (row: R) => string | undefined;
}) => ReactElement | null;

const show = (v: unknown): string => (typeof v === 'number' && v > 2e7 ? fm(v) : v == null ? '—' : String(v));
const LINE: Record<string, string> = { planned: '#7A8594', actual: '#2F6FB0', forecast: '#C98A1B' };

interface CurveEnd { label: string; kind: string; }
interface DashLineStats { scope: number; done: number; export: [number, number]; receiving: [number, number]; removals: [number, number]; pct: string | number; }
interface DashStep { code: string; desc: string; spool?: string; shutdown?: string; weight: number; start: number; startFc?: boolean; complete: number; completeFc?: boolean; prev: number; today: number; cum: number; overall: number; }
interface DashBlock { sealine: string; name: string; pct: number; prevPct: number; shutdown?: string; steps: DashStep[]; }
interface StaleFinding { topic: string; cells: { ref: string; typed: unknown; computed: unknown }[]; }
interface WriteOp { op: string; note?: unknown; sheet?: string; name?: string; to?: string; }

interface DashModelData {
  K: { complete: number; deltaPts: number; rows: [number, number]; finish: number; finishDeltaD: number; campaignDays: number; loggedDays: number; operational: { pct: number; min: number }; weather: { pct: number; days: number } };
  lines: [string, DashLineStats][];
  regTotal: DashLineStats;
  T: { blocks: DashBlock[] };
  text: string[];
  stale: { findings: StaleFinding[]; fills: unknown[] };
  ops: WriteOp[];
  write: WriteOp[];
  ends: CurveEnd[];
  planned: (number | null)[] | null;
  actual: (number | null)[];
  forecast: (number | null)[];
  spools: { done: (number | null)[]; cum: number[] };
  scurve: unknown[][];
  charts: { opDays: [string, number][]; byCategory: [string, number][] };
  [k: string]: unknown;
}

function Curve({ d, t }: { d: DashModelData; t: (k: string, v?: Record<string, unknown>) => string }) {
  const w = 520, h = 180, n = d.ends.length, x = (i: number) => 30 + (i * (w - 50)) / Math.max(1, n - 1), y = (p: number) => h - 20 - (p / 100) * (h - 40);
  const path = (arr: (number | null)[] | null) => (arr || []).map((v, i) => (v == null ? null : `${x(i)},${y(v)}`)).filter(Boolean).join(' ');
  const maxN = Math.max(1, ...d.spools.cum);
  return (
    <svg width={w} height={h} role="img" aria-label={t('ws.xlgdsv.curve_aria')} data-testid="f120-curve">
      {d.spools.done.map((v, i) => (v ? <rect key={i} x={x(i) - 6} y={h - 20 - (v / maxN) * (h - 40)} width={12} height={(v / maxN) * (h - 40)} fill="#2F7D4F" fillOpacity="0.35" /> : null))}
      {(['planned', 'actual', 'forecast'] as const).map((k) => <polyline key={k} points={path(d[k] as (number | null)[] | null)} fill="none" stroke={LINE[k]} strokeWidth="2" strokeDasharray={k === 'forecast' ? '4 3' : undefined} />)}
      {d.ends.map((e, i) => <text key={i} x={x(i)} y={h - 4} fontSize="10" textAnchor="middle">{e.label}</text>)}
      <line x1={30} x2={w - 20} y1={h - 20} y2={h - 20} stroke="var(--line-2)" />
    </svg>
  );
}

const VIEWS = ['dash', 'scurve'];
const DASH_SHEET = 'Dashboard'; // the book's sheet the stale-value writes go to (XLG-44)

export interface F120WindowProps {
  api: {
    t: (k: string, v?: Record<string, unknown>) => string;
    prefs: (id: string) => { get: <T>(k: string, fb: T) => T; set: (k: string, v: unknown) => void };
    [k: string]: unknown;
  };
  props?: Record<string, unknown>;
}

export default function F120Window({ api, props }: F120WindowProps) {
  const t = api.t, pf = api.prefs('F120');
  const [st, save, held] = useDsv(api as unknown as BookApi) as unknown as [{ dash?: Record<string, string>; [k: string]: unknown } | null, (next: unknown, label?: string) => void, HeldDsvBook | null];
  const [tab, setTab] = useHostView(props, VIEWS, () => pf.get('tab', 'dash')) as [string, (v: string) => void];
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const d = useMemo<DashModelData | null>(() => (st ? (dashModel(st) as unknown as DashModelData) : null), [st]);
  if (!st || !d) return <DsvEmpty t={t} save={save} testid="f120" />;
  const go = (v: string) => { pf.set('tab', v); setTab(v); setMsg(null); };
  const decide = (topic: string, v: string) => save({ ...st, dash: { ...(st.dash || {}), [topic]: v } }, t('ws.xlgdsv.decide'));
  const copy = () => { try { navigator.clipboard.writeText(d.text.join('\n')); setMsg({ ok: true, text: t('ws.xlgdsv.copied') }); } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); } };
  const xlsx = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const exportCurve = () => { download('S-Curve.xlsx', writeXlsx([{ name: 'S-Curve', rows: d.scurve }]), xlsx); setMsg({ ok: true, text: t('ws.xlgdsv.curve_saved') }); };
  const K = d.K;

  return (
    <div className="c4" data-testid="f120">
      <BookBar t={t} api={api} title={t('ws.xlgdsv.f120')} testid="f120" save={save} held={held} setMsg={setMsg} />
      <Tabs value={tab} onChange={go} tabs={VIEWS.map((v) => ({ v, label: t('ws.xlgdsv.tab_' + v) }))} />
      <div className="c4-body">
        <Msg msg={msg} testid="f120-msg" />
        <SrcNote t={t} src="sample" held={held} testid="f120-src" />
        {tab === 'dash' ? (<>
          <div className="c4-kpis" data-testid="f120-kpis">
            <Kpi label={t('ws.xlgdsv.complete_pct')} value={n1(K.complete) + '%'} sub={t('ws.xlgdsv.delta_pts', { d: n1(K.deltaPts) })} testid="f120-complete" />
            <Kpi label={t('ws.xlgdsv.rows_done')} value={`${K.rows[0]} / ${K.rows[1]}`} testid="f120-rows" />
            <Kpi label={t('ws.xlgdsv.forecast_finish')} value={fm(K.finish)} sub={t('ws.xlgdsv.finish_delta', { d: K.finishDeltaD })} testid="f120-finish" />
            <Kpi label={t('ws.xlgdsv.campaign')} value={t('ws.xlgdsv.days_n', { n: K.campaignDays })} sub={t('ws.xlgdsv.logged', { n: K.loggedDays })} testid="f120-days" />
            <Kpi label={t('ws.xlgdsv.operational')} value={n1(K.operational.pct) + '%'} sub={t('ws.xlgdsv.hours', { h: hh(K.operational.min) })} testid="f120-op" />
            <Kpi label={t('ws.xlgdsv.weather')} value={n1(K.weather.pct) + '%'} sub={t('ws.xlgdsv.days_n', { n: K.weather.days })} testid="f120-wx" />
          </div>
          <Sec title={t('ws.xlgdsv.counts_title')} testid="f120-counts">
            <Tbl testid="f120-counts-tbl" rows={[...d.lines, ['', d.regTotal] as [string, DashLineStats]]} rowKey={(r) => r[0]} cols={[{ k: 'l', label: t('ws.xlgdsv.sealine'), f: (r) => r[0] || t('ws.xlgdsv.total') },
              { k: 's', label: t('ws.xlgdsv.scope'), num: true, f: (r) => r[1].scope }, { k: 'd', label: t('ws.xlgdsv.installed'), num: true, f: (r) => r[1].done },
              { k: 'e', label: t('ws.xlgdsv.export_side'), f: (r) => `${r[1].export[0]} / ${r[1].export[1]}` }, { k: 'r', label: t('ws.xlgdsv.receiving_side'), f: (r) => `${r[1].receiving[0]} / ${r[1].receiving[1]}` },
              { k: 'x', label: t('ws.xlgdsv.removals'), f: (r) => `${r[1].removals[0]} / ${r[1].removals[1]}` }, { k: 'p', label: t('ws.xlgdsv.pct'), num: true, f: (r) => r[1].pct }]} />
          </Sec>
          {d.T.blocks.map((b) => (
            <Sec key={b.sealine} title={t('ws.xlgdsv.block', { sl: b.sealine, name: b.name, pct: n1(b.pct), prev: n1(b.prevPct) })} testid={'f120-block-' + b.sealine} right={b.shutdown ? <Chip kind="warn">{b.shutdown}</Chip> : null}>
              <Tbl testid="f120-steps" rows={b.steps} rowKey={(s) => s.code} rowClass={(s) => (s.spool && /^R-/.test(s.spool) ? 'c4-alt' : undefined)} cols={[
                { k: 'code', label: t('ws.xlgdsv.step') }, { k: 'desc', label: t('ws.xlgdsv.desc') }, { k: 'spool', label: t('ws.xlgdsv.spool') }, { k: 'shutdown', label: t('ws.xlgdsv.shutdown') },
                { k: 'weight', label: t('ws.xlgdsv.weight_d'), num: true }, { k: 's', label: t('ws.xlgdsv.start'), f: (s) => <>{fm(s.start)}{s.startFc ? <> <Chip>{t('ws.xlgdsv.fc')}</Chip></> : null}</> },
                { k: 'c', label: t('ws.xlgdsv.complete'), f: (s) => <>{fm(s.complete)}{s.completeFc ? <> <Chip>{t('ws.xlgdsv.fc')}</Chip></> : null}</> },
                { k: 'prev', label: t('ws.xlgdsv.prev'), num: true }, { k: 'today', label: t('ws.xlgdsv.today_pct'), num: true }, { k: 'cum', label: t('ws.xlgdsv.cum'), num: true },
                { k: 'o', label: t('ws.xlgdsv.overall'), num: true, f: (s) => n1(s.overall, 2) }]} />
            </Sec>))}
          <Sec title={t('ws.xlgdsv.dpr_title')} testid="f120-dpr" right={<Btn onClick={copy} title={t('ws.xlgdsv.copy_tip')} data-testid="f120-copy">{t('ws.xlgdsv.copy')}</Btn>}>
            {d.text.map((line, i) => <div key={i} className="c4-note" data-testid="f120-dpr-line">{line}</div>)}
          </Sec>
          <Sec title={t('ws.xlgdsv.stale_title', { n: d.stale.findings.reduce((a, f) => a + f.cells.length, 0), fills: d.stale.fills.length })} testid="f120-stale" right={<WriteBtn t={t} api={api} setMsg={setMsg} ops={d.ops} sheet={DASH_SHEET} sample testid="f120-write-dash" tip={t('ws.xlgdsv.write_sample_tip')} />}>
            <div className="c4-note">{t('ws.xlgdsv.stale_note')}</div>
            {d.stale.findings.map((f) => (
              <div key={f.topic} data-testid={'f120-stale-' + f.topic}>
                <Radio value={(st.dash || {})[f.topic] || 'use'} onChange={(v) => decide(f.topic, v)} testid={'f120-dec-' + f.topic} options={[{ v: 'use', label: t('ws.xlgdsv.use_computed') }, { v: 'keep', label: t('ws.xlgdsv.keep_typed') }]} />
                <Tbl testid="f120-stale-tbl" rows={f.cells} rowKey={(c) => c.ref} cols={[{ k: 'ref', label: t('ws.xlgdsv.cell') }, { k: 'ty', label: t('ws.xlgdsv.typed'), f: (c) => show(c.typed) },
                  { k: 'co', label: t('ws.xlgdsv.computed'), f: (c) => show(c.computed) }, { k: 'tp', label: t('ws.xlgdsv.topic'), f: () => t('ws.xlgdsv.t_' + f.topic) }]} />
              </div>))}
            <div className="c4-note" data-testid="f120-ops">{t('ws.xlgdsv.write_ops', { n: d.ops.length, notes: d.ops.filter((o) => o.note || o.op === 'note').length })}</div>
          </Sec>
        </>) : null}
        {tab === 'scurve' ? (<>
          <Sec title={t('ws.xlgdsv.curve_title')} testid="f120-scurve" right={<><WriteBtn t={t} api={api} setMsg={setMsg} ops={d.write} sample testid="f120-write-curve" tip={t('ws.xlgdsv.write_sample_tip')} /><Btn onClick={exportCurve} title={t('ws.xlgdsv.curve_export_tip')} data-help={t('ws.xlgdsv.curve_export_tip')} data-testid="f120-export">{t('ws.xlgdsv.curve_export')}</Btn></>}>
            {d.planned ? null : <div className="c4-note" data-testid="f120-nobase">{t('ws.xlgdsv.no_baseline')}</div>}
            <Curve d={d} t={t} />
            <div className="c4-note">{t('ws.xlgdsv.curve_legend')}</div>
            <Tbl testid="f120-curve-tbl" rows={d.ends.map((e, i) => ({ e, i }))} rowKey={(r) => r.i} cols={[{ k: 'e', label: t('ws.xlgdsv.period_end'), f: (r) => <>{r.e.label}{r.e.kind !== 'month' ? <> <Chip>{t('ws.xlgdsv.pk_' + r.e.kind)}</Chip></> : null}</> },
              { k: 'p', label: t('ws.xlgdsv.planned_cum'), num: true, f: (r) => (d.planned ? n1(d.planned[r.i]) : '—') }, { k: 'a', label: t('ws.xlgdsv.actual_cum'), num: true, f: (r) => (d.actual[r.i] == null ? '—' : n1(d.actual[r.i])) },
              { k: 'f', label: t('ws.xlgdsv.forecast_cum'), num: true, f: (r) => (d.forecast[r.i] == null ? '—' : n1(d.forecast[r.i])) },
              { k: 's', label: t('ws.xlgdsv.spools_done'), num: true, f: (r) => (d.spools.done[r.i] == null ? '—' : d.spools.done[r.i]) }, { k: 'c', label: t('ws.xlgdsv.spools_cum'), num: true, f: (r) => d.spools.cum[r.i] }]} />
            <div className="c4-note" data-testid="f120-write">{t('ws.xlgdsv.curve_write', { list: d.write.map((o) => o.op + (o.sheet || o.name || o.to ? ' ' + (o.sheet || o.name || o.to) : '')).join('; ') })}</div>
          </Sec>
          <Sec title={t('ws.xlgdsv.opdays_title')} testid="f120-opdays">
            <Tbl testid="f120-opdays-tbl" rows={d.charts.opDays} rowKey={(r) => r[0]} cols={[{ k: 'p', label: t('ws.xlgdsv.platform'), f: (r) => r[0] }, { k: 'd', label: t('ws.xlgdsv.op_days'), num: true, f: (r) => n1(r[1], 2) }]} />
          </Sec>
          <Sec title={t('ws.xlgdsv.bycat_title')} testid="f120-bycat">
            <Tbl testid="f120-bycat-tbl" rows={d.charts.byCategory} rowKey={(r) => r[0]} cols={[{ k: 'c', label: t('ws.xlgdsv.category'), f: (r) => r[0] }, { k: 'h', label: t('ws.xlgdsv.total_h'), num: true, f: (r) => hh(r[1]) }]} />
          </Sec>
        </>) : null}
      </div>
    </div>
  );
}
