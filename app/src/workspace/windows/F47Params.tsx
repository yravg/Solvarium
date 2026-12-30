// F47 · Parameters: the per-parameter editor of the report (help: Properties of Report parameters, Properties of Report formula parameter).
// One row per parameter: name, measure, version (Current / Baseline / Compared), type, cumulative, summarize at the beginning, column width; a formula
// parameter has a name and a formula over the rows above it. The numbers come from logic/reportParams.js; this file only draws and edits the list.
import React, { useState } from 'react';
import * as RP from '../logic/reportParams.ts';
import { Btn, Chip, Sec } from './c10kit.tsx';

interface SelProps {
  value: string;
  onChange: (v: string) => void;
  options: { v: string; label: string }[];
  testid?: string;
}

const Sel = ({ value, onChange, options, testid }: SelProps) => (
  <select className="c10-input" value={value} onChange={(e) => onChange(e.target.value)} data-testid={testid}>{options.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}</select>
);
const num = (v: number) => Math.round(v * 100) / 100;

interface ReportParam {
  name: string;
  kind?: string;
  formula?: string;
  measure: string;
  res: string[];
  version: string;
  type: string;
  cumulative: string;
  summarize: string;
  width: number | string;
}

interface ReportRun {
  labels: string[];
  lines: { name: string; error?: string; width: number; cells: number[]; total: number }[];
}

interface ResourceEntry {
  id: string;
  name?: string;
  type?: string;
}

export interface F47ParamsProps {
  t: (key: string, params?: Record<string, unknown>) => string;
  d: { params?: Partial<ReportParam>[]; measure?: string };
  setD: (patch: { params: ReportParam[] }) => void;
  run?: ReportRun | null;
  status: Record<string, boolean | string | undefined>;
  can?: boolean;
  resources?: ResourceEntry[];
}

/** d = the report definition (params inside), setD patches it, run = reportParams.runParams result or null, status = { baseline, compared } -> 'good' | 'warn' for the loaded versions */
export default function F47Params({ t, d, setD, run, status, can, resources = [] }: F47ParamsProps) {
  const list = RP.normalizeParams(d.params) as ReportParam[];
  const [wz, setWz] = useState<{ open: boolean; type: string; picks: Record<string, boolean>; measures: Record<'hours' | 'cost', boolean>; ptype: string; version: string }>({ open: false, type: '', picks: {}, measures: { hours: true, cost: false }, ptype: 'consumption', version: 'current' });
  const [so, setSo] = useState<{ order: string[]; desc: boolean; msg: string }>({ order: RP.SORT_BY as string[], desc: false, msg: '' });
  const types = [...new Set(resources.map((r) => r.type).filter((x): x is string => Boolean(x)))];
  const shown = resources.filter((r) => !wz.type || r.type === wz.type);
  const chosen = shown.filter((r) => wz.picks[r.id]);
  const measures = (['hours', 'cost'] as const).filter((m) => wz.measures[m]);
  const addWz = () => setD({ params: [...list, ...(RP.wizardParams(chosen, { measures, type: wz.ptype, version: wz.version, labels: { hours: t('ws.e4.pm_wz_qty'), cost: t('ws.e4.pm_measure_cost') } }) as ReportParam[])].slice(0, RP.MAX_PARAMS) });
  const sortNow = () => {
    const r = RP.sortParams(list, so.order, so.desc) as { error?: string; params: ReportParam[] };
    if (r.error) setSo({ ...so, msg: t('ws.e4.pm_sort_formula') });
    else { setSo({ ...so, msg: '' }); setD({ params: r.params }); }
  };
  const moveSo = (i: number, k: number) => {
    const o = [...so.order];
    const j = i + k;
    if (j < 0 || j >= o.length) return;
    [o[i], o[j]] = [o[j], o[i]];
    setSo({ ...so, order: o });
  };
  const set = (i: number, patch: Partial<ReportParam>) => setD({ params: list.map((p, k) => (k === i ? { ...p, ...patch } : p)) });
  const add = (formula: boolean) => setD({ params: [...list, RP.normalizeParam(formula ? { kind: 'formula', formula: list.length ? 'P1' : '' } : { measure: d.measure }, list.length) as ReportParam].slice(0, RP.MAX_PARAMS) });
  const opts = (key: string, vals: string[]) => vals.map((v) => ({ v, label: t('ws.e4.pm_' + key + '_' + v) }));
  return (
    <Sec title={t('ws.e4.pm_title')} testid="f47-params" right={
      <span className="c10-filters">
        <Btn onClick={() => add(false)} disabled={!can || list.length >= RP.MAX_PARAMS} testid="f47-pm-add">{t('ws.e4.pm_add')}</Btn>
        <Btn onClick={() => add(true)} disabled={!can || list.length >= RP.MAX_PARAMS} testid="f47-pm-add-formula">{t('ws.e4.pm_add_formula')}</Btn>
        <Btn onClick={() => setWz({ ...wz, open: !wz.open })} testid="f47-pm-wizard">{t('ws.e4.pm_wz')}</Btn>
      </span>}>
      {wz.open ? (
        <div className="c10-filters" style={{ marginBottom: 8, flexWrap: 'wrap' }} role="group" aria-label={t('ws.e4.pm_wz')} data-testid="f47-pm-wz">
          <label className="c4-muted">{t('ws.e4.pm_wz_type')} <Sel value={wz.type} onChange={(v) => setWz({ ...wz, type: v, picks: {} })} options={[{ v: '', label: t('ws.e4.pm_wz_all') }, ...types.map((x) => ({ v: x, label: x }))]} testid="f47-pm-wz-type" /></label>
          <span data-testid="f47-pm-wz-list">{shown.map((r) => <label key={r.id} className="c4-muted" style={{ marginRight: 8 }}><input type="checkbox" checked={!!wz.picks[r.id]} onChange={(e) => setWz({ ...wz, picks: { ...wz.picks, [r.id]: e.target.checked } })} data-testid={'f47-pm-wz-' + r.id} /> {r.name || r.id}</label>)}{shown.length ? null : <span className="c4-muted">{t('ws.e4.pm_wz_none')}</span>}</span>
          <label className="c4-muted"><input type="checkbox" checked={wz.measures.hours} onChange={(e) => setWz({ ...wz, measures: { ...wz.measures, hours: e.target.checked } })} data-testid="f47-pm-wz-qty" /> {t('ws.e4.pm_wz_qty')}</label>
          <label className="c4-muted"><input type="checkbox" checked={wz.measures.cost} onChange={(e) => setWz({ ...wz, measures: { ...wz.measures, cost: e.target.checked } })} data-testid="f47-pm-wz-cost" /> {t('ws.e4.pm_measure_cost')}</label>
          <Sel value={wz.ptype} onChange={(v) => setWz({ ...wz, ptype: v })} options={opts('type', RP.TYPES as string[])} testid="f47-pm-wz-ptype" />
          <Sel value={wz.version} onChange={(v) => setWz({ ...wz, version: v })} options={opts('ver', RP.VERSIONS as string[])} testid="f47-pm-wz-ver" />
          <Btn kind="primary" onClick={addWz} disabled={!can || !chosen.length || !measures.length} testid="f47-pm-wz-add">{t('ws.e4.pm_wz_add')}</Btn>
        </div>) : null}
      {list.length > 1 ? (
        <div className="c10-filters" style={{ marginBottom: 8 }} role="group" aria-label={t('ws.e4.pm_sort')} data-testid="f47-pm-sort">
          <span className="c4-muted">{t('ws.e4.pm_sort')}</span>
          {so.order.map((a, i) => <span key={a} data-testid={'f47-pm-so-' + a}>{t('ws.e4.pm_sb_' + a)}
            <Btn onClick={() => moveSo(i, -1)} disabled={i === 0} testid={'f47-pm-so-up-' + a}>{'↑'}</Btn><Btn onClick={() => moveSo(i, 1)} disabled={i === so.order.length - 1} testid={'f47-pm-so-down-' + a}>{'↓'}</Btn></span>)}
          <label className="c4-muted"><input type="checkbox" checked={so.desc} onChange={(e) => setSo({ ...so, desc: e.target.checked })} data-testid="f47-pm-so-desc" /> {t('ws.e4.pm_sort_desc')}</label>
          <Btn onClick={sortNow} disabled={!can} testid="f47-pm-sort-go">{t('ws.e4.pm_sort_go')}</Btn>
          {so.msg ? <span role="alert" style={{ color: 'var(--bad-ink)' }} data-testid="f47-pm-sort-msg">{so.msg}</span> : null}
        </div>) : null}
      {!list.length ? <div className="c10-note" data-testid="f47-pm-none">{t('ws.e4.pm_none')}</div> : (
        <>
          {list.map((p, i) => {
            const chk = p.kind === 'formula' ? (RP.checkFormula(p.formula, i) as { ok: boolean; error?: string }) : null;
            return (
              <div key={i} className="c10-filters" style={{ marginBottom: 6 }} data-testid={'f47-pm-' + i}>
                <b>{'P' + (i + 1)}</b>
                <input className="c10-input" style={{ width: 130 }} value={d.params && d.params[i] && d.params[i].name != null ? d.params[i].name : p.name} onChange={(e) => set(i, { name: e.target.value })} aria-label={t('ws.e4.pm_name')} data-testid={'f47-pm-name-' + i} />
                {p.kind === 'formula' && chk ? (
                  <>
                    <input className="c10-input" style={{ width: 200 }} value={p.formula || ''} onChange={(e) => set(i, { formula: e.target.value })} aria-label={t('ws.e4.pm_formula')} placeholder="P1 - P2" data-testid={'f47-pm-formula-' + i} />
                    <Chip kind={chk.ok ? 'good' : 'bad'} testid={'f47-pm-fchip-' + i}>{chk.ok ? t('ws.e4.pm_f_ok') : t('ws.e4.pm_f_' + chk.error, { n: i })}</Chip>
                  </>
                ) : (
                  <>
                    <Sel value={p.measure} onChange={(v) => set(i, { measure: v })} options={opts('measure', ['cost', 'hours'])} testid={'f47-pm-measure-' + i} />
                    {p.res.length ? <Chip kind="na" testid={'f47-pm-res-' + i}>{p.res.join(', ')}</Chip> : null}
                    <Sel value={p.version} onChange={(v) => set(i, { version: v })} options={opts('ver', RP.VERSIONS as string[])} testid={'f47-pm-version-' + i} />
                    {p.version !== 'current' ? <Chip kind={status[p.version] ? 'good' : 'warn'} testid={'f47-pm-vchip-' + i}>{t(status[p.version] ? 'ws.e4.ver_loaded' : p.version === 'baseline' ? 'ws.e4.pm_no_baseline' : 'ws.e4.ver_none')}</Chip> : null}
                  </>
                )}
                <Sel value={p.type} onChange={(v) => set(i, { type: v })} options={opts('type', RP.TYPES as string[])} testid={'f47-pm-type-' + i} />
                <label className="c4-muted">{t('ws.e4.pm_cumulative')} <Sel value={p.cumulative} onChange={(v) => set(i, { cumulative: v })} options={opts('tri', RP.TRI as string[])} testid={'f47-pm-cum-' + i} /></label>
                <label className="c4-muted">{t('ws.e4.pm_summarize')} <Sel value={p.summarize} onChange={(v) => set(i, { summarize: v })} options={opts('tri', RP.TRI as string[])} testid={'f47-pm-sum-' + i} /></label>
                <label className="c4-muted">{t('ws.e4.pm_width')} <input type="number" className="c10-input" style={{ width: 64 }} min={RP.MIN_WIDTH} max={RP.MAX_WIDTH} value={d.params && d.params[i] && d.params[i].width != null ? d.params[i].width : p.width} onChange={(e) => set(i, { width: e.target.value })} data-testid={'f47-pm-width-' + i} /></label>
                <Btn onClick={() => setD({ params: list.filter((_, k) => k !== i) })} disabled={!can} testid={'f47-pm-del-' + i}>{t('ws.e4.pm_remove')}</Btn>
              </div>
            );
          })}
          {run ? (
            <div className="c10-tbl-wrap">
              <table className="c4-tbl" data-testid="f47-pm-table">
                <thead><tr><th>{t('ws.e4.pm_param')}</th>{run.labels.map((l, i) => <th key={i} style={{ textAlign: 'right' }}>{l}</th>)}<th style={{ textAlign: 'right' }}>{t('ws.f47.total')}</th></tr></thead>
                <tbody>{run.lines.map((l, i) => (
                  <tr key={i} data-testid={'f47-pm-row-' + i}>
                    <td>{l.name}{l.error ? <span className="c4-muted"> ({t('ws.e4.pm_f_' + l.error, { n: i })})</span> : null}</td>
                    {l.cells.map((c, k) => <td key={k} style={{ textAlign: 'right', minWidth: l.width }}>{num(c).toLocaleString('en-US')}</td>)}
                    <td style={{ textAlign: 'right', minWidth: l.width }}>{num(l.total).toLocaleString('en-US')}</td>
                  </tr>))}
                </tbody>
              </table>
            </div>
          ) : null}
          <div className="c10-note" style={{ marginTop: 6 }}>{t('ws.e4.pm_note')}</div>
        </>
      )}
    </Sec>
  );
}
