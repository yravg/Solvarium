// F110 Calculation options (AUD2-D1): the P6 planner's view of what the schedule on screen is calculated with, each option marked Honoured,
// Display only or Not applicable for the engine on screen. On the day grid progress logic and the critical rule are set here (one undo step).
// Logic: analysis/forensics/calcPanel.js (readCalcOptions is the one adapter, commitCalcOption the one write).
import React, { useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { readCalcOptions, calcPanelRows, commitCalcOption, critLabel } from '../../analysis/forensics/calcPanel.ts';
import type { CalcPanelRow } from '../../analysis/forensics/calcPanel.ts';
import { PROGRESS_MODES, CRITICAL_TYPES } from '../logic/calcEngine.ts';
import { useAppRev, Chip as RawChip, Btn as RawBtn, Sec as RawSec } from './c04kit.tsx';

const Chip = RawChip as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Sec = RawSec as unknown as (props: Record<string, unknown>) => ReactElement | null;

const KIND: Record<string, string> = { yes: 'good', no: 'warn', na: 'na' };
const ROW_FEATURE: Record<string, string> = { progress: 'PXO13', critical: 'PXO14', useExpectEnd: 'PXO11', multiPath: 'PXO15', dataDate: 'PXO17' };

export interface F110WindowProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    project: () => unknown;
    app: Record<string, unknown>;
    open: (id: string) => void;
  };
}

export default function F110Window({ api }: F110WindowProps) {
  useAppRev(api);
  const t = api.t;
  const [err, setErr] = useState<string | null>(null);
  if (!api.project()) return <div className="c4" data-testid="f110" data-screen="F110"><div className="c4-body"><div className="c4-note">{t('ws.fx2.no_project')}</div></div></div>;
  const m = calcPanelRows(readCalcOptions(api.app as never));
  const set = (r: CalcPanelRow, v: string | boolean) => {
    if (!r.edit) return;
    const res = commitCalcOption(api.app as never, { [r.edit]: v }, t('ws.fx2.co_title')) as { ok?: boolean; error?: string } | null;
    setErr(res && res.ok === false ? res.error || 'error' : null);
  };
  const choices = (r: CalcPanelRow): Array<[string, string]> => (
    r.edit === 'progress'
      ? (PROGRESS_MODES as string[]).map((v) => [v, v])
      : (CRITICAL_TYPES as string[]).map((c) => [c, c === r.raw ? String(r.value ?? '') : critLabel(c)])
  );
  return (
    <div className="c4" data-testid="f110" data-screen="F110">
      <div className="c4-head">
        <span className="c4-title">{t('ws.fx2.co_title')}</span>
        <span data-feature="PXO22"><Chip testid="f110-profile">{t('ws.fx2.co_profile', { v: t('ws.fx2.prof_' + m.profile) })}</Chip></span>
        <span className="c4-grow" />
        <Btn onClick={() => api.open('F10')} data-testid="f110-open-f10" data-feature="PXO21">{t('ws.fx2.open_f10')}</Btn>
        <Btn onClick={() => api.open('F19')} data-testid="f110-open-f19">{t('ws.fx2.open_f19')}</Btn>
      </div>
      <div className="c4-body">
        <div className="c4-note">{t('ws.fx2.co_sub')}</div>
        <Sec>
          <table className="c4-tbl" data-testid="f110-rows">
            <thead><tr><th>{t('ws.fx2.col_opt')}</th><th>{t('ws.fx2.col_val')}</th><th>{t('ws.fx2.col_src')}</th><th>{t('ws.fx2.col_eng')}</th></tr></thead>
            <tbody>{m.rows.map((r) => (
              <tr key={r.key} data-testid={'f110-' + r.key} data-feature={ROW_FEATURE[r.key] || undefined}>
                <td><b>{t('ws.fx2.opt_' + r.key)}</b></td>
                <td className="c4-mono">{r.edit && r.kind === 'bool'
                  ? <label><input type="checkbox" checked={!!r.value} onChange={(e: ChangeEvent<HTMLInputElement>) => set(r, !!e.target.checked)} aria-label={t('ws.fx2.co_set', { v: t('ws.fx2.opt_' + r.key) })} data-testid={'f110-set-' + r.key} /> {t(r.value ? 'ws.fx2.bool_on' : 'ws.fx2.bool_off')}</label>
                  : r.edit
                    ? <select value={String(r.raw || r.value || '')} onChange={(e: ChangeEvent<HTMLSelectElement>) => set(r, e.target.value)} aria-label={t('ws.fx2.co_set', { v: t('ws.fx2.opt_' + r.key) })} data-testid={'f110-set-' + r.key}>
                      {choices(r).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
                    : r.kind === 'bool' ? t(r.value ? 'ws.fx2.bool_on' : 'ws.fx2.bool_off') : r.value == null ? '—' : String(r.value)}</td>
                <td>{t('ws.fx2.src_' + r.source)}</td>
                <td><Chip kind={KIND[r.honoured]} testid={'f110-h-' + r.key}>{t('ws.fx2.h_' + r.honoured)}</Chip><div className="c4-note">{t('ws.fx2.why_' + r.why, { v: r.latest || '' })}</div></td>
              </tr>))}</tbody>
          </table>
        </Sec>
        {err ? <div className="c4-note c4-bad" role="alert">{err}</div> : null}
        {m.whatIf ? <div className="c4-note c4-warn" role="status" data-testid="f110-whatif">{t('ws.fx2.whatif')}</div> : null}
      </div>
    </div>
  );
}
