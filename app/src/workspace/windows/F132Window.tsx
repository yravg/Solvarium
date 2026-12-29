// F132 CD risk (XLG-179..182, board 64): P50 / P80 / P90 and the probability to meet each open CD from the risk iterations, LD per CD
// deterministic (driver forecast) and at P80 against the cap with the confirmed / draft flags, a disputed term computed both ways with the
// amount at stake, the EoT notice and time-bar tracker, and the payment milestones that hang on a CD. Numbers: analysis/xlg/cdRisk.js.
// Iterations: contract.risk.samples[cd] (finish days since 1970-01-01) when the contract carries them, else the demo's anchor-built samples.
import React, { useMemo } from 'react';
import type { ReactNode, RefObject } from 'react';
import { cdRegister } from '../../analysis/xlg/cdRegister.ts';
import { pDates, ldExposure, disputeReadings, eotTracker, paymentShifts } from '../../analysis/xlg/cdRisk.ts';
import { demoSamples } from '../../analysis/xlg/contractDemo.ts';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgcd.json' with { type: 'json' };
import { contractOf, withOpenSchedule, driverOf, dmy, usdM } from '../logic/xlgContract.js';
import { useAppRev, Sec, Kpi, Chip, signed } from './c08kit.tsx';
import { useHostScroll } from '../logic/hostView.ts';

addStrings(strings);
const EOT: Record<string, string> = { 'in time': 'good', late: 'warn', barred: 'bad', open: 'na' };

const SECTIONS = { risk: 'f132-risk', ld: 'f132-ld', payments: 'f132-pay', excdisp: 'f132-disp' };

interface CdRow {
  key: string;
  actual?: number | null;
  required: number;
  forecast: number;
}

interface RiskSummary {
  p: Record<number, string | number>;
  meet: number;
}

interface LdRow {
  key: string;
  days: number | null;
  usd: number;
  p80Days: number | null;
  p80Usd: number;
}

interface LdExposure {
  total: number;
  p80Total: number;
  p80OfCap: number | null;
  cap: number;
  capStatus?: string;
  rate: number;
  rateStatus: string;
  rows: LdRow[];
}

interface DisputeView {
  id: string;
  key: string;
  platform: string;
  letter: string;
  stakeDays: number;
  stakeUsd: number;
  status: string;
  readings: { party: string; note?: string; book?: boolean; days: number; required: number; late: number | null; ld: number; p80Late: number | null }[];
}

interface EotRow {
  id: string;
  label: string;
  first: number;
  notified: number;
  notifyDue: number;
  noticed: number;
  noticeDue: number;
  status: string;
  lateDays?: number;
}

interface PayRow {
  id: string;
  label: string;
  phase: string;
  offset: number;
  plan: number;
  forecast: number;
  delta: number;
}

interface ContractData {
  name?: string;
  dataDate?: number;
  sources?: { id: string; label?: string }[];
  risk?: { samples?: Record<string, number[]>; anchors?: Record<string, unknown>; iterations?: number };
  ld?: unknown;
  disputes?: { id: string; ntp: string; cd: string }[];
  eot?: { notifyDays?: number; noticeDays?: number };
}

type CdRiskModel =
  | { error?: undefined; open: CdRow[]; risk: Record<string, RiskSummary | null>; ld: LdExposure; disputes: DisputeView[]; eot: EotRow[]; pay: PayRow[]; sampled: boolean }
  | { error: string; open?: undefined };

export interface F132WindowProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    project: () => unknown;
    cpm: () => unknown;
    app?: { day0ISO?: () => string };
  };
  props?: Record<string, unknown>;
}

export default function F132Window({ api, props }: F132WindowProps) {
  useAppRev(api);
  const box = useHostScroll(props, SECTIONS) as RefObject<HTMLDivElement>;
  const t = api.t;
  const { contract: base, demo, state } = contractOf(api) as { contract: ContractData; demo: boolean; state: unknown };
  const app = api.app || {};
  const contract = useMemo<ContractData>(
    () => withOpenSchedule(base, api.project(), api.cpm(), app.day0ISO && app.day0ISO(), { label: t('ws.xlgcd.open_src'), stamp: '' }) as ContractData,
    [base, api.project(), api.cpm()] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const driver = driverOf(contract, state) as string;
  const model = useMemo<CdRiskModel>(() => {
    try {
      const reg = (cdRegister(contract, { driver }) as { rows: CdRow[] }).rows;
      const open = reg.filter((r) => !r.actual);
      const R = contract.risk || {};
      const samples = (r: CdRow) => (R.samples && R.samples[r.key]) || (R.anchors && R.anchors[r.key] ? (demoSamples(R.anchors[r.key], r.required, R.iterations) as number[]) : null);
      const risk: Record<string, RiskSummary | null> = Object.fromEntries(open.map((r) => { const s = samples(r); return [r.key, s ? (pDates(s, r.required) as unknown as RiskSummary) : null]; }));
      const ld = ldExposure(open.map((r) => ({ key: r.key, required: r.required, forecast: r.forecast, p80: risk[r.key] ? risk[r.key]!.p[80] : null })), contract.ld) as LdExposure;
      const disputes = (contract.disputes || []).map((d) => {
        const k = `${d.ntp}/${d.cd}`;
        const row = reg.find((r) => r.key === k);
        return (disputeReadings as unknown as (c: unknown, id: string, opts: Record<string, unknown>) => DisputeView)(contract, d.id, { forecast: row && row.forecast, p80: risk[k] ? risk[k]!.p[80] : null });
      });
      return { open, risk, ld, disputes, eot: contract.eot ? (eotTracker(contract.eot, contract.dataDate) as EotRow[]) : [], pay: paymentShifts(contract, reg) as PayRow[], sampled: !(R.samples) };
    } catch (e: unknown) { return { error: e instanceof Error ? e.message : String(e) }; }
  }, [contract, driver]);
  const wrap = (body: ReactNode) => <div className="c4" data-testid="f132" data-help="F132" ref={box}><div className="c4-body">{body}</div></div>;
  if (model.error !== undefined) return wrap(<div className="c4-note c4-bad" role="alert" data-testid="f132-error">{model.error}</div>);
  const { ld } = model;
  const flag = (s: string) => <Chip kind={s === 'confirmed' ? 'good' : 'warn'} title={s === 'draft' ? t('ws.xlgcd.draft_tip') : undefined}>{t('ws.xlgcd.flag_' + (s === 'confirmed' ? 'confirmed' : 'draft'))}</Chip>;
  const pct = (v: number | null | undefined) => (v == null ? '—' : Math.round(v * 100) + ' %');
  const src = (contract.sources || []).find((s) => s.id === driver) || { label: '' };
  return (
    <div className="c4" data-testid="f132" data-help="F132" ref={box}>
      <div className="c4-head">
        <span className="c4-title">{t('ws.xlgcd.f132_title')}</span>
        <span className="c4-sub">{contract.name} · {t('ws.xlgcd.k_driver')} {src.label}</span>
      </div>
      <div className="c4-body">
        {demo ? <div className="c4-note" data-testid="f132-demo">{t('ws.xlgcd.demo')}</div> : null}
        <div className="c4-kpis" data-testid="f132-ld">
          <Kpi label={t('ws.xlgcd.ld_det')} value={usdM(ld.total)} testid="f132-total" />
          <Kpi label={t('ws.xlgcd.ld_p80')} value={usdM(ld.p80Total)} sub={ld.p80OfCap == null ? '' : t('ws.xlgcd.of_cap', { p: pct(ld.p80OfCap) })} testid="f132-p80" />
          <Kpi label={t('ws.xlgcd.cap')} value={<>{usdM(ld.cap)} {ld.capStatus ? flag(ld.capStatus) : null}</>} testid="f132-cap" />
          <Kpi label={t('ws.xlgcd.rate')} value={<>{ld.rate.toLocaleString('en-GB')} {flag(ld.rateStatus)}</>} sub={t('ws.xlgcd.per_day')} testid="f132-rate" />
        </div>
        <Sec title={t('ws.xlgcd.risk_title')} testid="f132-risk">
          {model.sampled ? <div className="c4-muted" data-testid="f132-sampled">{t('ws.xlgcd.sampled', { n: (contract.risk || {}).iterations || '—' })}</div> : null}
          <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.c_cd')}</th><th>{t('ws.xlgcd.c_required')}</th><th>{t('ws.xlgcd.r_fc')}</th><th>P50</th><th>P80</th><th>P90</th><th>{t('ws.xlgcd.r_meet')}</th>
            <th>{t('ws.xlgcd.r_ld_days')}</th><th>{t('ws.xlgcd.r_ld')}</th><th>{t('ws.xlgcd.r_p80_days')}</th><th>{t('ws.xlgcd.r_p80_ld')}</th></tr></thead>
            <tbody>{model.open.map((r) => { const k = model.risk[r.key]; const l = ld.rows.find((x) => x.key === r.key); return (
              <tr key={r.key} data-testid={'f132-row-' + r.key}><td className="c4-mono">{r.key}</td><td className="n">{dmy(r.required)}</td><td className="n">{dmy(r.forecast)}</td>
                <td className="n">{k ? dmy(k.p[50]) : '—'}</td><td className="n">{k ? dmy(k.p[80]) : '—'}</td><td className="n">{k ? dmy(k.p[90]) : '—'}</td><td className="n" data-testid="f132-meet">{k ? pct(k.meet) : '—'}</td>
                <td className="n">{!l || l.days == null ? '—' : l.days}</td><td className="n">{l ? usdM(l.usd) : '—'}</td><td className="n">{!l || l.p80Days == null ? '—' : l.p80Days}</td><td className="n">{l ? usdM(l.p80Usd) : '—'}</td></tr>); })}</tbody></table>
        </Sec>
        {model.disputes.map((d) => (
          <Sec key={d.id} title={t('ws.xlgcd.disp_title', { id: d.id, cd: d.key, pf: d.platform, l: d.letter })} testid={'f132-disp-' + d.id}>
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.d_party')}</th><th>{t('ws.xlgcd.l_days')}</th><th>{t('ws.xlgcd.c_required')}</th><th>{t('ws.xlgcd.r_ld_days')}</th><th>{t('ws.xlgcd.r_ld')}</th><th>{t('ws.xlgcd.r_p80_days')}</th></tr></thead>
              <tbody>{d.readings.map((x) => <tr key={x.party} title={x.note}><td>{x.party}{x.book ? <> <Chip kind="na">{t('ws.xlgcd.book')}</Chip></> : null}</td><td className="n">{x.days}</td><td className="n">{dmy(x.required)}</td>
                <td className="n">{x.late == null ? '—' : x.late}</td><td className="n">{usdM(x.ld)}</td><td className="n">{x.p80Late == null ? '—' : x.p80Late}</td></tr>)}</tbody></table>
            <div data-testid="f132-stake"><b>{t('ws.xlgcd.stake', { d: d.stakeDays, r: ld.rate.toLocaleString('en-GB'), u: usdM(d.stakeUsd) })}</b> <Chip kind="warn">{d.status}</Chip></div>
          </Sec>))}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <Sec title={t('ws.xlgcd.eot_title', { a: (contract.eot || {}).notifyDays, b: (contract.eot || {}).noticeDays })} testid="f132-eot">
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.e_event')}</th><th>{t('ws.xlgcd.e_first')}</th><th>{t('ws.xlgcd.e_notify')}</th><th>{t('ws.xlgcd.e_notice')}</th><th>{t('ws.xlgcd.l_status')}</th></tr></thead>
              <tbody>{model.eot.map((e) => (
                <tr key={e.id} data-testid={'f132-eot-' + e.id}><td><span className="c4-mono">{e.id}</span> {e.label}</td><td className="n">{dmy(e.first)}</td>
                  <td className="n">{dmy(e.notified)} <span className="c4-muted">/ {dmy(e.notifyDue)}</span></td><td className="n">{dmy(e.noticed)} <span className="c4-muted">/ {dmy(e.noticeDue)}</span></td>
                  <td><Chip kind={EOT[e.status]}>{t('ws.xlgcd.eot_' + e.status.replace(' ', '_'))}{e.lateDays ? ' ' + e.lateDays + ' d' : ''}</Chip></td></tr>))}</tbody></table>
          </Sec>
          <Sec title={t('ws.xlgcd.pay_title')} testid="f132-pay">
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgcd.pm')}</th><th>{t('ws.xlgcd.pm_plan')}</th><th>{t('ws.xlgcd.r_fc')}</th><th>{t('ws.xlgcd.c_delta')}</th></tr></thead>
              <tbody>{model.pay.map((p) => <tr key={p.id} data-testid={'f132-pay-' + p.id} title={t('ws.xlgcd.pm_rule', { ph: p.phase, n: p.offset })}><td><span className="c4-mono">{p.id}</span> {p.label}</td>
                <td className="n">{dmy(p.plan)}</td><td className="n">{dmy(p.forecast)}</td><td className="n">{signed(p.delta)}</td></tr>)}</tbody></table>
          </Sec>
        </div>
      </div>
    </div>
  );
}
