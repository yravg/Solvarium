import React, { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { parityFor, runParity } from '../../../analysis/parity/api.ts';
import { checkPreconditions, optionInPlay, parityMarkdown } from '../../../analysis/parity/parity.ts';
import { solveTimeCpm } from '../../../analysis/parity/timeCpm.js';
import { RESOLUTIONS, DEFAULT_UNITS, DISPLAYS, fmtDate, fmtHours } from '../../../analysis/parity/units.ts';
import { PARITY_DEMO } from './demo.ts';
import type { ParityMismatchItem, ParityOptionItem, ParityPreconditionItem, ParityRevisionCard } from './demo.ts';
import { tr } from '../../../i18n/index.js';
import { assureDemoBand } from '../quality/Quality.tsx';
import { Select } from '../../../design/ui';
import '../quality/quality.css';
import './parity.css';
import { downloadFile } from '../../../util/download.ts';
import { bestEffort } from '../../../util/safe.ts';
import { fileStem } from '../../../util/fileStem.ts';

export interface ParityStoreCutoff {
  id: string;
  label: string;
  cutoff_date: string;
  ver: number;
  parity?: { state?: string; mismatches?: number | null } | null;
}

export interface ParityStoreRow {
  id: string;
  cutoffs: ParityStoreCutoff[];
}

export interface ParityCtx {
  isDemo?: boolean;
  source?: { xer?: string | null; [key: string]: unknown } | null;
  parity?: { state?: string; reason?: string; mismatches?: number | null; [key: string]: unknown } | null;
  meta: { name?: string; rev?: string; [key: string]: unknown };
  an: { parity?: { units?: { resolution?: string; display?: string }; display?: string; cause?: string }; [key: string]: unknown };
  store?: {
    rows?: ParityStoreRow[];
    openId?: string;
    api?: {
      session?: () => { project_id?: string; cutoff_id?: string } | null;
      runParity?: (cid: string, fn: () => unknown) => Promise<unknown>;
      patchCutoff: (cid: string, patch: Record<string, unknown>) => Promise<unknown>;
    };
    reload: () => void;
  };
  setAn: (area: string, patch: Record<string, unknown>) => void;
  toast: (msg: string) => void;
  go?: (tab: string, sub?: string) => void;
  [key: string]: unknown;
}

export interface ParityRealRow {
  id: string;
  name: string;
  cal: string;
  es: number | null;
  ef: number | null;
  ls: number | null;
  lf: number | null;
  tfh: number | null;
  tfwd: number | null;
  p6: string;
  p6Fields: string;
  off: boolean;
  neg?: boolean;
}

export interface ParityRealModel {
  state: string;
  reason?: string | null;
  empty?: boolean;
  mismatches?: number | null;
  dataDate?: number;
  version?: string;
  options?: ParityOptionItem[];
  pre?: ParityPreconditionItem[];
  preMet?: number;
  compared?: number | null;
  acts?: number | null;
  activeActs?: number;
  finish?: number | null;
  finishCode?: string;
  p6Same?: boolean | null;
  rows?: ParityRealRow[];
  floatType?: string;
  copy?: boolean;
  mism?: ParityMismatchItem[];
}

// Assurance · Parity (Parity.dc.html, F01–F02): scheduling options read from the file, the six
// preconditions, the zero-tolerance comparison with P6's own dates and the mismatch table.
// Riverside demo = artboard values; an imported XER is computed by the analysis CPM (analysis/parity).
const OCOLS = 'minmax(96px, .8fr) minmax(0, 1.3fr) minmax(0, 1fr)';
const PCOLS = '16px minmax(0, 1.5fr) minmax(0, 1.2fr)';
// A2 widths: dates follow the display unit and never shrink; below the minimum the table scrolls sideways.
const DATE_W = { d: 62, 'h:mm': 98, 'h:mm:ss': 118 } as Record<string, number>;
const rcols = (w: number): string => `56px minmax(130px, 1.3fr) minmax(84px, 1fr) minmax(${w}px, 1fr) minmax(${w}px, 1fr) minmax(${w}px, 1fr) minmax(${w}px, 1fr) 40px 44px 36px`;
const mcols = (w: number): string => `56px minmax(130px, 1fr) 36px minmax(${w}px, 1fr) minmax(${w}px, 1fr) 48px 84px minmax(250px, 2fr)`;
const tableMin = (tracks: number[]): number => tracks.reduce((a, b) => a + b, 0) + (tracks.length - 1) * 8 + 16;
const FLOAT: ReadonlyArray<readonly [string, string]> = [['FT_FF', 'Finish'], ['FT_SF', 'Start'], ['FT_Smallest', 'Smallest']];
const RED = 'var(--bad)', OK = 'var(--ok-ink)', BAD = 'var(--bad-ink)';
const Row = ({ cols, last, children, style }: { cols: string; last?: boolean; children?: ReactNode; style?: CSSProperties }): ReactElement => (
  <div className="tr" style={{ gridTemplateColumns: cols, ...(last ? { borderBottom: 0 } : null), ...style }}>{children}</div>
);
const signed = (s: string | number): string => String(s).replace(/^-/, '−');

const resOf = (state: string | undefined, mismatches: number | null | undefined): string =>
  (state === 'passed' ? 'pass' : state === 'failed' ? mismatches + ' off' : state === 'loop' ? 'loop' : state === 'stale' ? 'stale' : state ? 'reject' : 'not run');

// Revision cards of a saved project: every version in the Projects store, oldest first (last 7), each
// with the parity result recorded when it was open; the open version shows the live result.
export function revisionCards(row: ParityStoreRow | null | undefined, openCid: string | null | undefined, live: ParityRevisionCard): ParityRevisionCard[] {
  if (!row || !row.cutoffs || !row.cutoffs.length) return [live];
  const cuts = [...row.cutoffs].sort((a, b) => a.cutoff_date.localeCompare(b.cutoff_date) || a.ver - b.ver);
  return cuts.map(c => (c.id === openCid ? { ...live, rev: c.label } : {
    rev: c.label, date: c.cutoff_date.slice(8, 10) + '/' + c.cutoff_date.slice(5, 7),
    res: c.parity ? resOf(c.parity.state, c.parity.mismatches) : 'not run', title: c.parity ? undefined : 'open this version to check parity',
  })).slice(-7);
}

// Real file -> the same shape the demo uses.
export function parityModel(ctx: ParityCtx, { unit, display, floatCopy, run }: { unit: number; display: string; floatCopy: string | null; run: number }): ParityRealModel {
  const xer = ctx.source && ctx.source.xer;
  if (!xer) return { state: 'none', reason: ctx.parity && ctx.parity.reason, empty: true };
  const p = run ? runParity(xer, { unit }) : parityFor(xer, unit);
  const net = p.net;
  if (!net) return { state: p.state, reason: p.reason, empty: true };
  const res = floatCopy && floatCopy !== net.options.floatType && p.res && p.res.ok
    ? solveTimeCpm({ ...net, options: { ...net.options, floatType: floatCopy } }) : p.res;
  const pre = p.pre || checkPreconditions(net);
  const cm = net.calMeta, perH = 3600000 / unit;
  const calLabel = (id: string): string => { const c = cm[id]; if (!c) return id; const d = Object.values(c.week || {}).filter((x: unknown) => Array.isArray(x) && x.length).length; return c.name + (d ? ' ' + d + 'd×' + c.hoursPerDay + 'h' : ''); };
  const cals = [...new Set(net.tasks.map((t: { cal: string }) => t.cal))] as string[];
  const levelNote = (pre.items.find((i: ParityPreconditionItem) => i.key === 'level') || { note: '' }).note;
  const options: ParityOptionItem[] = [
    ...net.optionRows.map((r: ParityOptionItem) => r.key === 'open' ? { ...r, value: r.value + ' · ' + net.info.openEnds + ' found' }
      : r.key === 'outer' ? { ...r, value: tr('parity.in_file', { value: r.value, external: net.info.external }) } : r),
    { key: 'level', label: tr('parity.levelling'), value: /no levelling/.test(levelNote) ? tr('parity.not_applied_unlevelled') : tr('parity.early_dates_compared_unlevelled'), field: 'restart_date' },
    { key: 'cals', label: tr('parity.calendars'), value: cals.length + ' · ' + cals.map(c => (cm[c] && cm[c].name) || c).slice(0, 3).join(' · ') + (cals.length > 3 ? ' …' : ''), field: cals.slice(0, 3).map(c => (cm[c] ? cm[c].hoursPerDay : '?') + 'h').join(' · ') + '/day' },
  ];
  const cmp = p.cmp;
  const miss = new Map<number, number>(); if (cmp) for (const m of cmp.mismatches) miss.set(m.i, (miss.get(m.i) || 0) + 1);
  const rows: ParityRealRow[] = [];
  if (res && res.ok) net.tasks.forEach((t: { code: string; name: string; type: string; cal: string; status: string }, i: number) => {
    if (t.type === 'loe' || t.type === 'wbs') return;
    const cal = net.cals[t.cal], tf = res.TF[i];
    // not-started rows are scored on ES EF LS LF TF (5), in-progress rows on EF LF TF (3): the comparator's FIELDS / FIELDS_ACTIVE
    const nf = !cmp ? 0 : t.status === 'NotStart' ? 5 : t.status === 'Active' ? 3 : 0;
    const scored = nf > 0;
    rows.push({ id: t.code, name: t.name + (t.type === 'finish' || t.type === 'start' ? ' ◆' : ''), cal: calLabel(t.cal), es: res.ES[i], ef: res.EF[i], ls: res.LS[i], lf: res.LF[i],
      tfh: tf == null ? null : tf / perH, tfwd: tf == null ? null : tf / cal.unitsPerDay(), p6: scored ? (nf - (miss.get(i) || 0)) + '/' + nf : t.status === 'Complete' ? 'done' : 'active', p6Fields: nf === 3 ? 'EF · LF · TF' : nf === 5 ? 'ES · EF · LS · LF · TF' : '', off: miss.has(i) });
  });
  rows.sort((a, b) => (a.off === b.off ? (a.es || 0) - (b.es || 0) : a.off ? -1 : 1));
  let finIdx = -1;
  if (res && res.ok) res.EF.forEach((v: number, i: number) => { if (v === res.finish && (finIdx < 0 || net.tasks[i].type === 'finish')) finIdx = i; });
  const fmtVal = (m: { field: string; cal: string }, v: number): string => m.field === 'TF' ? fmtHours(v) + 'h · ' + (v * perH / net.cals[m.cal].unitsPerDay()).toFixed(1) + ' wd' : fmtDate(v, display);
  return {
    state: p.state, reason: p.reason || null, mismatches: p.mismatches, dataDate: net.dataDate, version: net.info.version,
    options, pre: pre.items, preMet: pre.items.filter((i: ParityPreconditionItem) => i.ok).length,
    compared: cmp ? cmp.fields : null, acts: cmp ? cmp.activities : null, activeActs: cmp ? cmp.activeActs || 0 : 0,
    finish: res && res.ok ? res.finish : null, finishCode: finIdx >= 0 ? net.tasks[finIdx].code : '',
    p6Same: res && res.ok && net.info.scdEnd != null ? net.cals[net.tasks[finIdx].cal].idx(net.info.scdEnd) === net.cals[net.tasks[finIdx].cal].idx(res.finish) : null,
    rows, floatType: net.options.floatType, copy: res !== p.res,
    mism: (cmp ? cmp.mismatches : []).map((m: { code: string; name: string; field: string; p6: number; ours: number; deltaUnits: number; cal: string }) => ({ id: m.code, name: m.name, field: m.field, p6: fmtVal(m, m.p6), ours: fmtVal(m, m.ours),
      delta: (m.deltaUnits > 0 ? '+' : '') + signed(fmtHours(m.deltaUnits / perH)) + 'h', cal: calLabel(m.cal), option: optionInPlay(net, m) })),
  };
}

function csv(model: ParityRealModel, meta: ParityCtx['meta']): string {
  const q = (v: unknown): string => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const lines = [[tr('parity.parity'), model.state, model.mismatches ?? '', meta.name, meta.rev].map(q).join(','), ['ID', tr('parity.activity'), tr('parity.calendar'), 'ES', 'EF', 'LS', 'LF', 'TF h', 'TF wd', 'P6'].map(q).join(',')];
  for (const r of (model.rows || [])) lines.push([r.id, r.name, r.cal, fmtDate(r.es), fmtDate(r.ef), fmtDate(r.ls), fmtDate(r.lf), fmtHours(r.tfh), r.tfwd == null ? '' : r.tfwd.toFixed(1), r.p6].map(q).join(','));
  if ((model.mism || []).length) { lines.push(''); lines.push(['ID', tr('parity.activity'), tr('parity.field'), 'P6 value', 'Solvarium', tr('parity.delta'), tr('parity.calendar'), tr('parity.option_in_play')].map(q).join(',')); for (const m of (model.mism || [])) lines.push([m.id, m.name, m.field, m.p6, m.ours, m.delta, m.cal, m.option].map(q).join(',')); }
  return lines.join('\r\n');
}
const download = (name: string, text: string, type = 'text/csv'): void => { downloadFile(name, text, type, { stamp: false }); }; // util/download.ts (CODE-17)

export default function Parity({ ctx }: { ctx: ParityCtx }): ReactElement {
  const bag = ctx.an.parity || {};
  const units = { ...(DEFAULT_UNITS as { resolution: string; display: string }), ...(bag.units || {}) };
  const unit = (RESOLUTIONS as Record<string, number>)[units.resolution] || 60000;
  const display = bag.display || units.display; // shared with the header units switch (T-18-12)
  const [floatSel, setFloatSel] = useState<string | null>(null);
  const [floatCopy, setFloatCopy] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const [cause, setCause] = useState<string>(bag.cause || 'all'); // mismatch table grouped by the option in play
  const xer = ctx.source && ctx.source.xer;
  const real = useMemo<ParityRealModel | null>(() => (ctx.isDemo ? null : parityModel(ctx, { unit, display, floatCopy, run })), [ctx.isDemo, xer, unit, display, floatCopy, run]);
  const demo = ctx.isDemo;
  const D = PARITY_DEMO;
  // Record the open version's result on its cutoff so the revision cards of later versions can show it.
  const store = ctx.store, row = store && (store.rows || []).find(r => r.id === store.openId);
  const sess = store && store.api && store.api.session ? store.api.session() : null, openCid = sess && row && sess.project_id === row.id ? sess.cutoff_id : null;
  useEffect(() => {
    if (demo || !openCid || !real || real.empty || !row || !store || !store.api) return;
    const c = row.cutoffs.find(x => x.id === openCid);
    if (!c || (c.parity && c.parity.state === real.state && c.parity.mismatches === (real.mismatches ?? null))) return;
    if (c.parity && c.parity.state === 'stale' && !run) return; // data changed since the check: only Re-run clears it
    (store.api.runParity ? store.api.runParity(openCid, () => real) : store.api.patchCutoff(openCid, { parity: { state: real.state, mismatches: real.mismatches ?? null } })).then(() => store.reload()).catch(bestEffort('parity stamp on the version: a read-only role keeps it unsaved, the card still shows it'));
  }, [demo, openCid, run, real && real.state, real && real.mismatches]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = ctx.meta;
  const state = demo || !real ? 'unknown' : real.state;
  const mis = demo || !real ? null : real.mismatches;
  const selFloat = floatSel || (demo || !real ? 'FT_FF' : real.floatType || 'FT_FF');

  const rerun = (): void => { setRun(n => n + 1); ctx.toast(demo ? tr('parity.re_run_demo_values') : tr('parity.parity_re_checked_against_the_file')); };
  const recalc = (): void => {
    if (demo || !real) { ctx.toast(tr('parity.demo_project_open_a_p6_file_to')); return; }
    setFloatCopy(selFloat === real.floatType ? null : selFloat);
    const fl = FLOAT.find(f => f[0] === selFloat);
    ctx.toast(selFloat === real.floatType ? tr('parity.copy_matches_the_file_option') : tr('parity.copy_recalculated_float_untouched', { v0: (fl ? fl[1] : selFloat).toLowerCase(), rev: m.rev }));
  };
  const exp = (): void => { if (demo || !real) { ctx.toast(tr('parity.demo_project_open_a_p6_file_to_export')); return; } download('parity-' + fileStem(m.name) + '.csv', csv(real, m)); };
  const expMd = (): void => { if (demo || !real) { ctx.toast(tr('parity.demo_project_open_a_p6_file_to_export')); return; } download('parity-' + fileStem(m.name) + '.md', parityMarkdown(real, m, display), 'text/markdown'); };
  const setDisp = (d: string): void => ctx.setAn('parity', { display: d });
  const dt = (t: number | null | undefined): string => fmtDate(t, display);

  if (!demo && (!real || real.empty)) {
    return (
      <div className="anq" data-testid="parity-screen">
        <div className="panel anq-pad cap"><b style={{ color: BAD }}>{tr('parity.parity_not_checked')}</b> {real && real.reason}</div>
      </div>
    );
  }
  const dateW = DATE_W[display] || DATE_W['h:mm'], RCOLS = rcols(dateW), MCOLS = mcols(dateW);
  const options = demo ? D.options : (real!.options || []);
  const pre = demo ? D.pre : (real!.pre || []);
  const preMet = demo ? 6 : (real!.preMet || 0);
  const rows: Array<ParityRealRow | (typeof D.rows)[number]> = demo ? D.rows : (real!.rows || []);
  const mismAll = demo ? D.mism : (real!.mism || []);
  const causes = [...mismAll.reduce((acc, x) => acc.set(x.option, (acc.get(x.option) || 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));
  const mism = cause === 'all' || !causes.some(c => c[0] === cause) ? mismAll : mismAll.filter(x => x.option === cause);
  const noteRej = demo ? D.rejected : state === 'rejected' ? { head: tr('parity.rejected_not_scored', { rev: m.rev }), text: real!.reason } : state === 'loop' ? { head: tr('parity.circular_logic_not_scored', { rev: m.rev }), text: real!.reason } : null;
  const kColor = state === 'passed' ? OK : state === 'failed' ? BAD : 'var(--warn-ink)';

  return (
    <div className="anq" data-testid="parity-screen">
      {assureDemoBand(ctx)}
      <div className="anq-kpis">
            <div className="kpi" style={{ background: state === 'passed' ? 'var(--ok-soft)' : state === 'failed' ? 'var(--bad-soft)' : 'var(--warn-soft)' }}><span className="lbl">{tr('parity.parity')}</span>
              <span className="v" style={{ color: kColor }}>{mis == null ? '—' : mis}<small>{mis == null ? tr('parity.not_scored_2') : 'mismatches'}</small></span><span className="d">{demo ? tr('parity.parity_not_checked') : state} · {m.rev}</span></div>
            <div className="kpi"><span className="lbl">{tr('parity.compared')}</span>
              <span className="v">{demo ? 150 : real!.compared ?? '—'}<small>{tr('parity.values')}</small></span><span className="d">{!demo && real!.activeActs ? tr('parity.activities_mixed_fields', { v0: real!.acts ?? 0, v1: real!.activeActs }) : tr('parity.activities_5_fields', { v0: demo ? '30' : real!.acts ?? 0 })}</span></div>
            <div className="kpi"><span className="lbl">{tr('parity.cpm_finish', { v0: units.resolution === 'second' ? tr('parity.second') : tr('parity.minute') })}</span>
              <span className="v">{demo ? D.finish : dt(real!.finish)}</span>
              <span className="d">{demo ? D.finishNote : real!.finishCode + (real!.p6Same == null ? '' : real!.p6Same ? ' · P6 same' : ' · P6 differs')}</span></div>
            <div className="anq-revs">
              {(demo ? D.revs : revisionCards(row, openCid, { rev: String(m.rev || ''), date: fmtDate(real!.dataDate, 'd').slice(0, 5), res: resOf(state, real!.mismatches), cur: true })).map(r => (
                <div key={r.rev} className={'card' + (r.cur ? ' cur' : r.res === 'pass' ? '' : r.res === 'loop' ? ' warn' : r.res === 'not run' ? ' nr' : ' bad')} title={r.title}>
                  <span className="cap">{r.rev} · {r.date}</span>
                  <span><span className={'res ' + (r.res === 'pass' ? 'pass' : r.res === 'loop' || r.res === 'not run' ? 'warn' : 'fail')}>{r.res}</span></span>
                </div>
              ))}
            </div>
          </div>
      <div className="pa2-col">
        <div className="panel pa2" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('parity.parity_result_vs_file_dates', { rev: m.rev })}</span><span className="cap">{tr('parity.zero_tolerance_es_ef_ls_lf_tf')}</span><div style={{ flexGrow: 1 }} />
            <div className="seg">{(DISPLAYS as string[]).map(d => <button key={d} type="button" className={'pill' + (display === d ? ' on' : '')} onClick={() => setDisp(d)}>{d}</button>)}</div>
            <button className="btn ghost sm" type="button" onClick={exp}>{tr('parity.export_report')}</button>
            <button className="btn ghost sm" type="button" onClick={expMd} data-testid="parity-export-md">{tr('parity.export_md')}</button>
            <button className="btn ink sm" type="button" onClick={rerun} data-testid="parity-rerun">{tr('parity.re_run_check')}</button>
          </div>
          <div className="pa2-x"><div style={{ minWidth: tableMin([56, 130, 84, dateW, dateW, dateW, dateW, 40, 44, 36]) }}>
          <div className="tr h" style={{ gridTemplateColumns: RCOLS }}><span>ID</span><span>{tr('parity.activity')}</span><span>{tr('parity.calendar')}</span><span>ES</span><span>EF</span><span>LS</span><span>LF</span><span className="n">TF h</span><span className="n">TF wd</span><span className="n">P6</span></div>
          <div style={{ maxHeight: demo ? undefined : 260, overflow: 'auto' }} data-testid="parity-rows">
            {rows.map((r, i) => {
              const neg = demo ? !!r.neg : typeof r.tfh === 'number' && r.tfh <= 0;
              return (
                <Row key={r.id + i} cols={RCOLS}>
                  <span className="m">{r.id}</span><span title={r.name}>{r.name}</span><span className="m" style={{ color: 'var(--muted)' }}>{r.cal}</span>
                  <span className="m dt">{demo ? String(r.es) : dt(r.es as number | null)}</span><span className="m dt">{demo ? String(r.ef) : dt(r.ef as number | null)}</span><span className="m dt">{demo ? String(r.ls) : dt(r.ls as number | null)}</span><span className="m dt">{demo ? String(r.lf) : dt(r.lf as number | null)}</span>
                  <span className="n" style={neg ? { color: RED } : undefined}>{demo ? String(r.tfh) : fmtHours(r.tfh as number | null)}</span>
                  <span className="n" style={neg ? { color: RED } : undefined}>{demo ? String(r.tfwd) : r.tfwd == null ? '—' : signed((r.tfwd as number).toFixed(1))}</span>
                  <span className="n" title={r.p6Fields ? tr('parity.scored_fields', { fields: r.p6Fields }) : undefined} style={{ color: r.off ? BAD : /\/\d$/.test(r.p6) ? OK : 'var(--muted)' }}>{r.p6}</span>
                </Row>
              );
            })}
          </div>
          </div></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '6px 8px 8px', fontSize: 11, color: 'var(--muted)' }}>
            <span className="mono" style={{ fontSize: 11 }}>{demo ? tr('parity.22_more_activities_all_5_5') : tr('parity.activities_not_started_ones_compared', { length: rows.length })}{!demo && real!.activeActs ? ' · ' + tr('parity.active_scored_note', { n: real!.activeActs }) : ''}</span>
            <span className="mono" style={{ fontSize: 11, color: OK }}>{tr('parity.cpm_to_the_minute_seconds_optional')}</span>
            <div style={{ flexGrow: 1 }} /><span>{tr('parity.tf_wd_on_own_calendar')}</span>
          </div>
        </div>

        <div className="panel pa2" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flexGrow: 1, minHeight: 0 }}>
          <div className="ph"><span className="lbl">{tr('parity.mismatch_table', { v0: demo ? 'rev 05' : m.rev })}</span>
            {demo ? <span className="tag bad"><span className="dot" />{tr('parity.parity_failed_4_mismatches_rev_05')}</span>
              : state === 'failed' ? <span className="tag bad"><span className="dot" />{tr('parity.parity_failed_mismatches', { mis, rev: m.rev })}</span>
              : state === 'passed' ? <span className="tag ok"><span className="dot" />{tr('parity.no_mismatches')}</span> : <span className="tag warn"><span className="dot" />{tr('parity.not_scored_2')}</span>}
            <span className="cap">{tr('parity.data_date', { v0: demo ? '13/09/2024 08:00' : fmtDate(real!.dataDate, 'h:mm', { year4: true }) })}</span><div style={{ flexGrow: 1 }} />
            {causes.length > 1 ? (
              <Select aria-label={tr('parity.group_by_cause')} data-testid="parity-cause" value={cause} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setCause(e.target.value)}>
                <option value="all">{tr('parity.all_causes', { n: mismAll.length })}</option>
                {causes.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}
              </Select>
            ) : null}
            <button className="btn ghost sm" type="button" onClick={exp}>{tr('parity.export')}</button>
          </div>
          <div className="pa2-x"><div style={{ minWidth: tableMin([56, 130, 36, dateW, dateW, 48, 84, 250]) }}>
          <div className="tr h" style={{ gridTemplateColumns: MCOLS }}><span>ID</span><span>{tr('parity.activity')}</span><span>{tr('parity.field')}</span><span>{tr('parity.p6_value')}</span><span>Solvarium</span><span className="n">Δ</span><span>{tr('parity.calendar')}</span><span>{tr('parity.option_in_play')}</span></div>
          <div style={{ overflow: 'auto', minHeight: 0, maxHeight: demo ? undefined : 240 }} data-testid="parity-mismatches">
            {mism.map((x, i) => (
              <Row key={x.id + x.field + i} cols={MCOLS}>
                <span className="m">{x.id}</span><span title={x.name}>{x.name}</span><b className="m">{x.field}</b><span className="m dt">{x.p6}</span>
                <span className="m dt" style={{ color: BAD }}>{x.ours}</span><span className="n" style={{ color: BAD }}>{x.delta}</span><span className="m" style={{ color: 'var(--muted)' }}>{x.cal}</span><span className="wrap">{x.option}</span>
              </Row>
            ))}
            {!demo && !mism.length ? <div style={{ padding: '8px 14px', fontSize: 11, color: 'var(--text-2)' }}>{state === 'passed' ? tr('parity.every_compared_value_equals_the_date_p6') : tr('parity.not_scored', { v0: real!.reason || state })}</div> : null}
          </div>
          </div></div>
          {demo ? (
            <div className="cap anq-pad">
              <b>{tr('parity.cause')}</b> {D.cause} <span className="res fail">{tr('parity.parity_failed')}</span>{' '}{tr('parity.stamp')}</div>
          ) : state === 'failed' ? (
            <div className="cap anq-pad">{tr('parity.every_metric_diff_and_simulation_on', { rev: m.rev })}{' '}<span className="res fail">{tr('parity.parity_failed')}</span>{' '}{tr('parity.stamp_until_the_dates_match')}</div>
          ) : null}
        </div>
        <div className="pa2-two">
        <div className="panel pa2" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">{tr('parity.scheduling_options_from_file')}</span><div style={{ flexGrow: 1 }} />
            {demo ? <span className="tag ok"><span className="dot" />{tr('parity.same_as_rev_06')}</span> : <span className="tag"><span className="dot" style={{ background: 'var(--dim)' }} />P6 {real!.version || '—'}</span>}
          </div>
          <div className="tr h" style={{ gridTemplateColumns: OCOLS }}><span>{tr('parity.option')}</span><span>{tr('parity.value')}</span><span>{tr('parity.file_field')}</span></div>
          {options.map((o, i) => (
            <Row key={o.key || o.label} cols={OCOLS} last={i === options.length - 1}><span>{o.label}</span><b style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={o.value}>{o.value}</b><span className="m" style={{ color: 'var(--muted)' }} title={o.field}>{o.field}</span></Row>
          ))}
          <div className="anq-row anq-pad">
            <span className="cap">{tr('parity.float_on_a_copy')}</span>
            <div className="seg">{FLOAT.map(([k, l]) => <button key={k} type="button" className={'pill' + (selFloat === k ? ' on' : '')} onClick={() => setFloatSel(k)}>{l}</button>)}</div>
            <div style={{ flexGrow: 1 }} />
            <button className="btn ink sm" type="button" onClick={recalc} data-testid="parity-copy">{tr('parity.recalculate_copy')}</button>
          </div>
          <div className="cap anq-pad" style={{ paddingTop: 0 }}>
            {!demo && real!.copy ? <><b>{tr('parity.showing_the_copy')}</b>{' '}{tr('parity.float', { v0: (FLOAT.find(f => f[0] === floatCopy)?.[1] || '').toLowerCase() })}{' '}</> : null}{tr('parity.the_copy_s_float_changes_as_the_option', { rev: m.rev })}</div>
        </div>

        <div className="panel pa2" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flexGrow: 1, minHeight: 0 }}>
          <div className="ph"><span className="lbl">{tr('parity.parity_preconditions')}</span><span className="cap"><span style={{ color: preMet === pre.length ? OK : BAD }}>{tr('parity.met', { preMet, length: pre.length })}</span></span><div style={{ flexGrow: 1 }} /><span className="cap">{tr('parity.fail_rejected_not_scored')}</span></div>
          <div className="tr h" style={{ gridTemplateColumns: PCOLS }}><span /><span>{tr('quality.check')}</span><span>{tr('forensics.note')}</span></div>
          {pre.map(p => (
            <Row key={p.key || p.label} cols={PCOLS}><b style={{ color: p.ok ? OK : BAD }}>{p.ok ? '✓' : '✗'}</b><b className="wrap">{p.label}</b><span className="wrap">{p.note}</span></Row>
          ))}
          {noteRej ? (
            <div className="anq-band bad" data-testid="parity-rejected">
              <span className="mono" style={{ fontSize: 11, fontWeight: 600, color: BAD }}>{noteRej.head}</span><br />{noteRej.text}
            </div>
          ) : null}
        </div>
        </div>
      </div>
    </div>
  );
}
