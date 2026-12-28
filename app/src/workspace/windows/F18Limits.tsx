// F18 section: funding / material limits inside the leveller (RCS-015). The list is the saved record (ext F18 limits); a new limit is built in a small
// form and only added when logic/limitUse.js normalizeLimits accepts it (real dates, from before to, cap 0 or more, a new ID, a material for a material limit).
import React, { useState } from 'react';
import { normalizeLimits, fundingInflows, limitsForEngine, limitPeriodsText } from '../logic/limitUse.js';
import { fundingLimit } from '../logic/fundingSchedule.js';
import { dayToIso } from '../logic/ctx.js';
import { normalizeMaterials } from '../logic/materials.js';
import { normalizeCentres } from '../logic/costCentres.js';
import { Btn, Chip, Sec, Check } from './c04kit.tsx';

interface LimitPeriod {
  from: string;
  to: string;
  cap: string | number;
}

export interface LimitRecord {
  id: string;
  kind: 'funding' | 'material' | 'costcentre' | string;
  mat: string;
  cc: string;
  cumulative: boolean;
  periods: LimitPeriod[];
}

interface MaterialItem {
  id: string;
  code: string;
  name: string;
}

interface CostCentreItem {
  id: string;
  code?: string;
  name?: string;
  derived?: boolean;
}

export interface F18LimitsProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    ext: (id: string) => unknown;
    app: {
      project?: { currency?: string } | null;
      startUTC: () => number;
    };
  };
  spider?: boolean;
  limits: LimitRecord[];
  onChange: (next: LimitRecord[]) => void;
}

const blank = (mat: string, cc: string): LimitRecord => ({ id: '', kind: 'funding', mat, cc, cumulative: false, periods: [{ from: '', to: '', cap: '' }] });

export default function F18Limits({ api, spider, limits, onChange }: F18LimitsProps) {
  const t = api.t;
  const mats = (normalizeMaterials(api.ext('F59')) as { materials: MaterialItem[] }).materials;
  const allCentres = (normalizeCentres(api.ext('F58')) as { centres: CostCentreItem[] }).centres;
  const centres = allCentres.filter((c) => !c.derived); // only a base centre draws cost lines (limitUse.js)
  const [nl0, setNl] = useState<LimitRecord>(() => blank(mats[0] ? mats[0].id : '', ''));
  const nl = centres.some((c) => c.id === nl0.cc) ? nl0 : { ...nl0, cc: centres[0] ? centres[0].id : '' }; // centres may be defined after the form opened: the select shows the first one, so the record must hold it
  const ccName = (id: string) => { const c = allCentres.find((x) => x.id === id); return c ? (c.code || c.id) + (c.name ? ' ' + c.name : '') : id; };
  const [bad, setBad] = useState<boolean | string>(false); // false, true (the form is invalid) or the key of the message to show
  const patchP = (i: number, patch: Partial<LimitPeriod>) => setNl((x) => ({ ...x, periods: x.periods.map((p, k) => (k === i ? { ...p, ...patch } : p)) }));
  const add = () => {
    const one = normalizeLimits([nl]) as LimitRecord[];
    if (one.length !== 1 || limits.some((l) => l.id === one[0].id)) { setBad(true); return; }
    setBad(false);
    onChange([...limits, one[0]]);
    setNl(blank(nl.mat, nl.cc));
  };
  const off = !spider;
  const cur = (api.app.project && api.app.project.currency) || '';
  const capBad = bad === true && nl.periods.some((p) => String(p.cap).trim() === '' || !(Number(p.cap) >= 0)); // the Budget field is red when the cap is the reason
  // RCS-015: the F64 funding schedule (tranches and money-in cost lines) as a cumulative funding limit, replacing a limit of the same ID
  const fromFunding = () => {
    let start: string | null;
    try { start = new Date(api.app.startUTC()).toISOString().slice(0, 10); } catch { start = null; }
    const lim = start && (fundingLimit as unknown as (inflows: unknown, opts: Record<string, unknown>) => unknown)(fundingInflows(api), { id: 'FUND', fromIso: start, endIso: dayToIso(start, 3650) });
    const one = (lim ? normalizeLimits([lim]) : []) as LimitRecord[];
    if (one.length !== 1) { setBad('ws.rcs.lim_fund_none'); return; }
    // nothing draws on it (no cost component flagged use-in-scheduling, e.g. a Spider "Total cost" file): say so, the limit would have no effect
    setBad((limitsForEngine(one, api) as { use: Record<string, unknown> }[]).every((l) => !Object.keys(l.use).length) ? 'ws.rcs.lim_fund_nouse' : false);
    onChange([...limits.filter((l) => l.id !== one[0].id), one[0]]);
  };
  return (
    <Sec title={<>{t('ws.rcs.lim_hd')} <Chip kind="warn" testid="f18-lim-changed">{t('ws.rcs.pv_changed')}</Chip></>} testid="f18-limits">
      <div className="c4-note">{t('ws.rcs.lim_note')}</div>
      {limits.length ? (
        <table className="c4-tbl plain"><thead><tr><th>{t('ws.rcs.lim_col_limit')}</th><th>{t('ws.rcs.lim_col_periods')}</th><th /></tr></thead><tbody>{limits.map((l) => (
          <tr key={l.id} data-testid={'f18-lim-' + l.id}>
            <td><b>{l.id}</b> <span className="c4-muted">{t('ws.rcs.lim_' + l.kind)}{l.kind === 'material' ? ' ' + ((mats.find((m) => m.id === l.mat) || { code: '' }).code || l.mat) : l.kind === 'costcentre' ? ' ' + ccName(l.cc) : ''}{l.cumulative ? ' · ' + t('ws.rcs.lim_cum').toLowerCase() : ''}</span>{l.kind === 'costcentre' ? <> <Chip kind="good" testid={'f18-lim-new-' + l.id}>{t('ws.props.tag_new')}</Chip></> : null}</td>
            <td>{limitPeriodsText(l, cur)}</td>
            <td><Btn onClick={() => onChange(limits.filter((x) => x.id !== l.id))} data-testid={'f18-lim-rm-' + l.id}>{t('ws.rcs.lim_remove')}</Btn></td>
          </tr>))}</tbody></table>
      ) : <div className="c4-note" data-testid="f18-lim-none">{t('ws.rcs.lim_none')}</div>}
      <div className="c4-grid" style={{ marginTop: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <label className="c4-field">{t('ws.rcs.lim_id')}<input value={nl.id} disabled={off} onChange={(e) => setNl({ ...nl, id: e.target.value })} data-testid="f18-lim-id" /></label>
        <label className="c4-field"><span>{t('ws.rcs.lim_kind')} <Chip kind="good">{t('ws.props.tag_new')}</Chip></span>
          <select value={nl.kind} disabled={off} onChange={(e) => setNl({ ...nl, kind: e.target.value })} data-testid="f18-lim-kind">
            <option value="funding">{t('ws.rcs.lim_funding')}</option><option value="material">{t('ws.rcs.lim_material')}</option><option value="costcentre">{t('ws.rcs.lim_costcentre')}</option>
          </select></label>
        {nl.kind === 'material' ? (
          <label className="c4-field">{t('ws.rcs.lim_mat')}
            <select value={nl.mat} disabled={off || !mats.length} onChange={(e) => setNl({ ...nl, mat: e.target.value })} data-testid="f18-lim-mat">
              {mats.length ? mats.map((m) => <option key={m.id} value={m.id}>{m.code} {m.name}</option>) : <option value="">{t('ws.rcs.lim_no_mat')}</option>}
            </select></label>
        ) : null}
        {nl.kind === 'costcentre' ? (
          <label className="c4-field"><span>{t('ws.rcs.lim_cc')} <Chip kind="good">{t('ws.props.tag_new')}</Chip></span>
            <select value={nl.cc} disabled={off || !centres.length} onChange={(e) => setNl({ ...nl, cc: e.target.value })} data-testid="f18-lim-cc">
              {centres.length ? centres.map((c) => <option key={c.id} value={c.id}>{c.code || c.id} {c.name}</option>) : <option value="">{t('ws.rcs.lim_no_cc')}</option>}
            </select>
            {centres.length ? null : <><small className="c4-note" data-testid="f18-lim-cc-help">{t('ws.rcs.lim_no_cc_help')}</small><Chip kind="warn sym" testid="f18-lim-cc-empty">{t('ws.rcs.lim_empty_src')}</Chip></>}</label>
        ) : null}
      </div>
      <Check off={off} checked={nl.cumulative} onChange={(v) => setNl({ ...nl, cumulative: v })} label={t('ws.rcs.lim_cum')} sub={t('ws.rcs.lim_cum_sub')} testid="f18-lim-cum" />
      {nl.periods.map((p, i) => (
        <div key={i} className="c4-row" style={{ gap: 8 }} data-testid={'f18-lim-p' + i}>
          <label className="c4-field">{t('ws.rcs.lim_from')}<input type="date" value={p.from} disabled={off} onChange={(e) => patchP(i, { from: e.target.value })} data-testid={'f18-lim-from' + i} /></label>
          <label className="c4-field">{t('ws.rcs.lim_to')}<input type="date" value={p.to} disabled={off} onChange={(e) => patchP(i, { to: e.target.value })} data-testid={'f18-lim-to' + i} /></label>
          <label className="c4-field">{nl.kind === 'costcentre' ? t('ws.rcs.lim_budget') + (cur ? ' (' + cur + ')' : '') : t('ws.rcs.lim_cap')}<input type="number" min="0" value={p.cap} disabled={off} className={capBad ? 'bad' : ''} aria-invalid={capBad || undefined} onChange={(e) => patchP(i, { cap: e.target.value })} data-testid={'f18-lim-cap' + i} /></label>
        </div>
      ))}
      <div className="c4-row" style={{ gap: 8, marginTop: 6 }}>
        <Btn onClick={() => setNl((x) => ({ ...x, periods: [...x.periods, { from: '', to: '', cap: '' }] }))} disabled={off} data-testid="f18-lim-addp">{t('ws.rcs.lim_add_period')}</Btn>
        <Btn kind="primary" onClick={add} disabled={off} data-testid="f18-lim-add">{t('ws.rcs.lim_add')}</Btn>
        <Btn onClick={fromFunding} disabled={off} data-testid="f18-lim-fund">{t('ws.rcs.lim_from_fund')}</Btn>
        {off ? <span className="c4-key">{t('ws.opts.spider_only')}</span> : null}
      </div>
      {bad ? <div className="c4-note c4-bad" role="alert" data-testid="f18-lim-bad">{bad === true ? <span aria-hidden="true">{'✗ '}</span> : null}{t(bad !== true ? bad : capBad ? 'ws.rcs.lim_bad_budget' : 'ws.rcs.lim_bad')}</div> : null}
    </Sec>
  );
}
