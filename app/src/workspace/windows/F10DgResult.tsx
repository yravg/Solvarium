// F10 section "Calculation result · day grid" (L-05): the outcome of the last day-grid calculation, from the plan on screen. Model: logic/dgResult.js.
// The Spider and P6 profiles show their own results elsewhere, so this section is the day grid's only. An aborted run shows its reason here (empty table).
import React, { useState } from 'react';
import type { ReactNode } from 'react';
import { dayGridPlan } from '../logic/dayGridCalc.ts';
import { dgResultModel } from '../logic/dgResult.ts';
import { effectiveReview } from '../logic/critThreshold.js';
import { showInGantt, Chip, Btn, Sec, Tabs, signed } from './c04kit.tsx';
import { formatDurationDays } from '../../util/durationFormat.ts';

const CAP = 200; // rows drawn; Show in Gantt still selects every activity

const COLS = ['id', 'act', 'dur', 'es', 'ef', 'ls', 'lf', 'tf', 'drag', 'crit'] as const;
const numCol = (c: string) => (c === 'dur' || c === 'tf' || c === 'drag' ? 'n' : '');

interface AbortRow {
  rule: string;
  ids: string[];
}

interface DgRow {
  id: string;
  name: string;
  dur: number;
  es: number;
  ef: number;
  ls: number;
  lf: number;
  tf: number | null;
  drag: number | null;
  critical: boolean;
}

interface DgModel {
  mode: { backward: boolean; alap: boolean };
  bold: 'early' | 'late';
  floatsOff: boolean;
  target: number | null;
  finish: number;
  margin: number | null;
  critical: number;
  total: number;
  rows: DgRow[];
  negative: DgRow[];
}

interface CalcRunInfo {
  n: number;
  at?: number | string;
  ms?: number | null;
}

export interface F10DgResultProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    close: (id: string) => void;
    select?: (ids: string[]) => void;
    goTab?: (tab: string) => void;
    app: {
      project: unknown;
      baseline?: unknown;
      state: { startDate?: string };
      calcProfile?: () => string;
      fmtDate: (d: number) => string;
      dragTable: (kind: string) => unknown;
    };
  };
  last?: CalcRunInfo | null;
  aborted?: boolean;
  abortRows?: AbortRow[];
  good?: CalcRunInfo | null;
  itemText: (rule: string, row: AbortRow) => string;
  onCalc?: () => void;
  viewer?: boolean;
}

export default function F10DgResult({ api, last, aborted, abortRows = [], good, itemText, onCalc, viewer }: F10DgResultProps) {
  const t = api.t;
  const app = api.app;
  const p = app.project;
  const [tab, setTab] = useState<'dg-act' | 'dg-sum' | 'dg-warn'>('dg-act');
  if (!p || (app.calcProfile ? app.calcProfile() : 'day') !== 'day') return null;
  const title = t('ws.calc.dg_title');
  if (aborted) { // the run produced no schedule: the reason and the loop here, the table empty, the last good run not shown as current (board L-05 "Calculation aborted")
    const ids = [...new Set(abortRows.flatMap((a) => a.ids))].slice(0, 8);
    return (
      <Sec title={<>{title} <Chip kind="bad" testid="f10-dg-ok">{t('ws.calc.st_aborted')}</Chip></>} testid="f10-dg">
        <Sec kind="bad" testid="f10-dg-aborted">
          <b>{t('ws.calc.dg_aborted')}</b> {abortRows.map((a) => itemText(a.rule, a)).join(' · ')} {ids.map((id) => <Btn key={id} kind="link" onClick={() => showInGantt(api, [id])} data-testid={'f10-dg-aborted-show-' + id}>{t('ws.calc.dg_show', { id })}</Btn>)}
          <div className="c4-note">{good ? t('ws.calc.dg_aborted_note', { n: good.n }) : t('ws.calc.dg_aborted_first')}</div>
        </Sec>
        <table className="c4-tbl" data-testid="f10-dg-table"><thead><tr>{COLS.map((c) => <th key={c} className={numCol(c)}>{t('ws.calc.dg_c_' + c)}</th>)}</tr></thead><tbody /></table>
      </Sec>
    );
  }
  if (abortRows.length) return null; // a calculation would abort: the F10 banner above says so
  if (!last || !app.baseline) return <Sec title={title} testid="f10-dg"><div className="c4-note" data-testid="f10-dg-empty">{t('ws.calc.dg_empty')}<div style={{ marginTop: 8 }}><Btn kind="primary" disabled={viewer} title={viewer ? t('ws.calc.dg_viewer') : undefined} onClick={onCalc} data-testid="f10-dg-empty-cpm">{t('ws.calc.cpm')} <span className="c4-key">F9</span></Btn></div></div></Sec>;
  const floats = effectiveReview(p).floats !== false;
  const dg = dayGridPlan(p, app.state.startDate);
  const fmt = (d: number) => app.fmtDate(d);
  const m = dgResultModel({ project: p, cpm: app.baseline, dg, drag: floats ? app.dragTable('cpm') : null, floats }) as DgModel | null;
  if (!m) return null;
  const dir = t(m.mode.backward ? 'ws.opts.lb_bwd' : 'ws.opts.lb_fwd');
  const type = m.mode.alap ? 'ALAP' : 'ASAP';
  const tfText = (r: DgRow) => (r.tf == null ? '—' : r.tf < 0 ? t('ws.calc.dg_behind', { n: signed(r.tf) }) : formatDurationDays(r.tf));
  const shown = m.rows.slice(0, CAP);
  const late = m.bold === 'late';
  const B = (on: boolean, v: ReactNode) => (on ? <b>{v}</b> : v);
  const kpi = (k: string, v: ReactNode, id: string) => <div className="c4-kpi" data-testid={'f10-dg-' + id}><span>{t('ws.calc.dg_' + k)}</span><b>{v}</b></div>;
  return (
    <Sec title={<>{title} <Chip kind="good" testid="f10-dg-ok">✓ {t('ws.calc.dg_ok')}</Chip> <Chip kind="na" testid="f10-dg-engine">{t('ws.opts.prof_day')}</Chip> {m.floatsOff ? <Chip kind="na" testid="f10-dg-floatsoff">{t('ws.calc.dg_floats_off')}</Chip> : null} <span className="c4-sub" data-testid="f10-dg-run">{t('ws.calc.dg_run', { n: last.n, time: last.at ? new Date(last.at).toLocaleTimeString('en-GB') : '—', ms: last.ms == null ? '—' : last.ms + ' ms' })}</span></>} testid="f10-dg" right={<><Btn onClick={() => showInGantt(api, m.rows.map((r) => r.id))} data-testid="f10-dg-show">{t('ws.calc.show')}</Btn> <Btn onClick={() => api.close('F10')} data-testid="f10-dg-close">{t('ws.calc.dg_close')}</Btn></>}>
      <div className="c4-kpis" data-testid="f10-dg-kpis">
        {kpi('mode', t('ws.calc.dg_mode_text', { dir, type }), 'mode')}
        {m.target != null ? kpi('target', fmt(Math.max(0, m.target - 1)), 'target') : null}
        {kpi('finish', fmt(m.finish), 'finish')}
        {m.margin != null ? <div className="c4-kpi" data-testid="f10-dg-margin"><span>{t('ws.calc.dg_margin')}</span><b className={m.margin < 0 ? 'c4-bad' : ''}>{formatDurationDays(m.margin, { signed: true })}</b></div> : null}
        {kpi('critical', t('ws.calc.dg_critical_n', { k: m.critical, n: m.total }), 'critical')}
      </div>
      <Tabs tabs={[{ v: 'dg-act', label: t('ws.calc.dg_tab_act') }, { v: 'dg-sum', label: t('ws.calc.dg_tab_sum') }, { v: 'dg-warn', label: t('ws.calc.dg_tab_warn') + (m.negative.length ? ' ' + m.negative.length : '') }]} value={tab} onChange={setTab} />
      {tab === 'dg-act' ? (<>
        <div className="c4-dg-h">{t(late ? 'ws.calc.dg_act_hd_late' : 'ws.calc.dg_act_hd_early')}</div>
        <div style={{ maxHeight: 260, overflow: 'auto' }}>
          <table className="c4-tbl" data-testid="f10-dg-table">
            <thead><tr>{COLS.map((c) => <th key={c} className={numCol(c)}>{t('ws.calc.dg_c_' + c)}</th>)}</tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.id} data-testid={'f10-dg-row-' + r.id} style={r.critical ? { boxShadow: 'inset 3px 0 0 #A83F1C' } : undefined}>
                <td><b>{r.id}</b></td><td>{r.name}</td><td className="n">{formatDurationDays(r.dur)}</td>
                <td className="c4-mono">{B(!late, fmt(r.es))}</td><td className="c4-mono">{B(!late, fmt(r.ef))}</td><td className="c4-mono">{B(late, fmt(r.ls))}</td><td className="c4-mono">{B(late, fmt(r.lf))}</td>
                <td className={'n' + (r.tf != null && r.tf < 0 ? ' c4-bad' : '')} data-testid={'f10-dg-tf-' + r.id}>{tfText(r)}</td>
                <td className="n">{formatDurationDays(r.drag)}</td>
                <td><Chip kind={r.critical ? 'bad' : 'na'}>{r.critical ? '× ' : '− '}{t(r.critical ? 'ws.calc.dg_crit' : 'ws.calc.dg_notcrit')}</Chip></td>
              </tr>))}</tbody>
          </table>
        </div>
        {m.rows.length > CAP ? <div className="c4-note" data-testid="f10-dg-cap">{t('ws.calc.dg_cap', { n: CAP, total: m.rows.length })}</div> : null}
        {m.target != null ? <div className="c4-note">{t('ws.calc.dg_foot')}</div> : null}
      </>) : null}
      {tab === 'dg-sum' ? (
        <table className="c4-tbl" data-testid="f10-dg-summary"><tbody>
          <tr><td>{t('ws.calc.dg_sum_act')}</td><td className="n">{m.total}</td></tr>
          <tr><td>{t('ws.calc.dg_critical')}</td><td className="n">{m.critical}</td></tr>
          <tr><td>{t('ws.calc.dg_sum_neg')}</td><td className="n">{m.negative.length}</td></tr>
          <tr><td>{t('ws.calc.dg_sum_drag')}</td><td className="n">{m.rows.filter((r) => r.drag != null).length}</td></tr>
        </tbody></table>
      ) : null}
      {tab === 'dg-warn' ? (m.negative.length ? (
        <table className="c4-tbl" data-testid="f10-dg-neg"><thead><tr><th>{t('ws.calc.dg_c_id')}</th><th>{t('ws.calc.dg_c_lf')}</th><th className="n">{t('ws.calc.dg_c_tf')}</th></tr></thead>
          <tbody>{m.negative.map((r) => <tr key={r.id}><td><b>{r.id}</b></td><td className="c4-mono">{fmt(r.lf)}</td><td className="n c4-bad">{tfText(r)}</td></tr>)}</tbody></table>
      ) : <div className="c4-note" data-testid="f10-dg-neg-none">{t('ws.calc.dg_neg_none')}</div>) : null}
    </Sec>
  );
}
