// G31: XER re-import into the open schedule. Same preview shape as the MSP card (F16Msp). Nothing is written here.
import React, { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import * as X from '../logic/xerSync.js';
import { Chip as RawChip, Btn as RawBtn, Sec as RawSec, Check as RawCheck, Kpi as RawKpi, Callout as RawCallout } from './c07kit.jsx';
import { tipProps } from './c10kit.tsx';
import './imex.css';

const Chip = RawChip as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Sec = RawSec as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Check = RawCheck as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Kpi = RawKpi as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Callout = RawCallout as unknown as (props: Record<string, unknown>) => ReactElement | null;

const WHY: Record<string, string> = { 'dup-file': 'xs_why_dup_file', 'dup-open': 'xs_why_dup_open' };

interface XerSyncRow {
  act: string;
  wbs: string;
  name: string;
  state: string;
  by?: string;
  reason?: string;
  target?: string;
}

interface XerSyncPlan {
  rows: XerSyncRow[];
  counts: { matched: number; new: number; absent: number; conflicts: number };
}

interface XerSyncPreview {
  state: string;
  plan?: XerSyncPlan | null;
}

export interface F16XerState {
  sync?: boolean;
  keep?: boolean;
  [key: string]: unknown;
}

export interface F16XerProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    project?: () => { name?: string; [key: string]: unknown } | null;
  };
  A: {
    ok?: boolean;
    error?: string;
    name?: string;
    project?: unknown;
    counts?: { activities?: number };
  };
  st: F16XerState;
  setSt: (updater: (prev: F16XerState) => F16XerState) => void;
  onImport: () => void;
  onCancel: () => void;
  importOff?: boolean;
  viewer?: boolean;
}

export default function F16Xer({ api, A, st, setSt, onImport, onCancel, importOff, viewer }: F16XerProps) {
  const t = (k: string, v?: Record<string, unknown>) => api.t('ws.imx.' + k, v);
  const cur = api.project && api.project();
  const [more, setMore] = useState<boolean>(false);
  const view = useMemo<XerSyncPreview>(() => X.preview(cur, (A && A.project) || { activities: [] }), [cur, A]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!cur || view.state === 'no-project') return null;
  if (A && !A.ok && A.error) return <div data-testid="f16-xer-card"><Callout kind="bad" testid="xs-error">{A.error}</Callout></div>;
  const plan = view.plan;
  const rows = (plan && plan.rows) || [];
  const shown = rows.slice(0, more ? 200 : 4);
  const syncOn = X.chosenSync(st.sync, plan) as boolean;
  const off = Boolean(importOff || viewer || (syncOn && (view.state === 'empty' || view.state === 'conflicts')));
  const nAct = (A && A.counts && A.counts.activities) || rows.length;
  const chip = (r: XerSyncRow) => r.state === 'matched'
    ? <Chip kind="good">{t('xs_matched') + ' · ' + t(r.by === 'wbsname' ? 'xs_by_wbs' : 'xs_by_id')}</Chip>
    : <Chip kind={r.state === 'conflict' ? 'warn' : 'info'}>{(r.state === 'conflict' ? t('xs_row_conflict') : t('xs_row_new')) + (r.reason && WHY[r.reason] ? ': ' + t(WHY[r.reason]) : '')}</Chip>;
  return (
    <div data-testid="f16-xer-card">
      <div className="imx-mm-head"><span className="imx-ell">{t('xs_head', { file: A.name || '', n: nAct, p: cur.name || '' })}</span><Chip kind="info" testid="xs-chip">{t('mm_chip')}</Chip></div>
      {view.state === 'empty' ? <Callout kind="bad" testid="xs-empty">{t('xs_empty')}</Callout> : null}
      {view.state === 'conflicts' ? <Callout kind="bad" testid="xs-all">{t('xs_all')}</Callout> : null}
      {(view.state === 'ready' || view.state === 'conflicts') && plan ? (
        <>
          <Sec title={t('xs_h')} testid="xs-s1">
            <div className="c7-note">{t('xs_note')}</div>
            <Check checked={syncOn} onChange={(v: boolean) => setSt((s) => ({ ...s, sync: v }))} label={t('xs_sync')} testid="xs-sync" />
            {syncOn ? <Check checked={st.keep !== false} onChange={(v: boolean) => setSt((s) => ({ ...s, keep: v }))} label={t('xs_keep')} sub={t('xs_keep_s')} testid="xs-keep" /> : null}
            {syncOn ? <div className="c7-note" data-testid="xs-kept">{t('xs_kept')}</div> : null}
            {syncOn && st.keep === false ? <div className="c7-note" data-testid="xs-absent-note">{t('xs_drop')}</div> : null}
            {rows.length ? (
              <div className="imx-box c7-scroll"><div className="c4-muted imx-box-h">{t('mm_cap', { a: shown.length, b: rows.length })}</div>
                <table className="c7-tbl" data-testid="xs-preview">
                  <thead><tr><th>{t('xs_c_id')}</th><th>{t('xs_c_wbs')}</th><th>{t('xs_c_task')}</th><th>{t('xs_c_match')}</th><th>{t('xs_c_open')}</th></tr></thead>
                  <tbody>{shown.map((r, i) => (
                    <tr key={i + ':' + r.act} data-testid={'xs-row-' + r.act + '-' + r.state}>
                      <td className="c7-mono">{r.act}</td><td className="c7-mono">{r.wbs}</td><td>{r.name}</td><td>{chip(r)}</td><td className="c7-mono">{r.state === 'conflict' ? '' : r.target}</td>
                    </tr>))}</tbody>
                </table></div>
            ) : null}
          </Sec>
          <Sec title={t('mm_h3')} kind={plan.counts.conflicts ? 'warn' : ''} testid="xs-s3">
            <div className="c7-kpis imx-mm-tiles">
              <Kpi label={t('xs_matched')} value={plan.counts.matched} testid="xs-n-matched" />
              <Kpi label={t('mm_new')} value={plan.counts.new} testid="xs-n-new" />
              <Kpi label={t('mm_absent')} value={plan.counts.absent} sub={t('mm_absent_sub')} testid="xs-n-absent" />
              <Kpi label={t('mm_conflicts')} value={plan.counts.conflicts} testid="xs-n-conflicts" />
            </div>
          </Sec>
        </>
      ) : null}
      <div className="imx-foot3" data-testid="xs-foot">
        <div className="imx-acts">
          <Btn kind="primary" onClick={onImport} disabled={off} title={viewer ? t('mm_viewer') : undefined} data-testid="xs-import">{t('mm_import', { n: nAct })}</Btn>
          <Btn onClick={() => setMore((m) => !m)} disabled={rows.length <= 4} data-testid="xs-more" {...tipProps('ws.imx.tip_mm_more')}>{more ? t('mm_fewer') : t('mm_preview')}</Btn>
          <Btn onClick={onCancel} data-testid="xs-cancel">{t('cancel')}</Btn>
        </div>
        {viewer ? <Callout kind="warn lock" testid="xs-viewer">{t('mm_viewer')}</Callout> : null}
      </div>
    </div>
  );
}
