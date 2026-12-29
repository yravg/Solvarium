// F142 Rates to the schedule (XLG-220..223; board 74). The profile rate of a line becomes a duration with every basis step shown (production h
// / u = calendar time), a line text expands into the template activities, and the result feeds a P6 draft copy (never the base schedule),
// Spider (productivity on volume), AIRL (one vessel unit with the learning ramp) and the risk model (3-point, correlation, weather event).
// Previews only; Send keeps the feed on the project (api.setExt('F142')) for the P6 writer, nothing touches the schedule here.
import React, { useMemo, useState } from 'react';
import { PANE, GRID2, Kpis, Kpi, Sec, Table, Btn, Basis, BASIS, Err, Note, muted, useAppRev, Num, Txt } from './F140Kit.tsx';
import { rateToDuration, expandTemplate, p6Feed, spiderFeed, airlFeed, riskFeed } from '../../analysis/xlg/rateFeeds.ts';
import { HERON, L314, R14, P3_TEMPLATE } from '../../analysis/xlg/rateDemo.js';

const LINE_TEXT = 'Lay L3-14 14.6 km 18 in';
const HERON_LAY = ['F2-PL14-20', 'F2-PL13-20', 'F2-PL12-20'];

interface RateParams {
  km: number;
  jointM: number;
  rate: number;
  u: number;
  text: string;
  target: string;
  weather: boolean;
}

interface RateDurationStep {
  step: string;
  basis?: string;
  factor?: string;
  qty?: string;
  rate?: number | null;
  unit?: string;
  result?: number | null;
}

interface RateCalcOk {
  error?: undefined;
  rd: {
    days: number;
    joints: number;
    crossDays: number;
    agrees: boolean;
    steps: RateDurationStep[];
    held: { value: number; days: number; delta: number };
  };
  ex: { activities: Record<string, unknown>[]; total: number } | null;
  exErr: string;
  sp: { productivity: number; volume: number; hours: number };
  airl: { u: number; firstN: number; ramp: number; steady: number; days: number };
  risk: { min: number; ml: number; max: number; rho: number; event?: { uUsed: number } | null };
}

type RateCalc = RateCalcOk | { error: string; rd?: undefined };

type P6FeedResult = { error?: undefined; file: string; writes: Record<string, unknown>[] } | { error: string; file?: undefined };

export interface F142WindowProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    ext: (id: string) => { p6?: { file: string }; at?: string } | null | undefined;
    setExt: (id: string, val: unknown, label?: string) => { ok?: boolean; error?: string } | null | undefined;
    app?: unknown;
  };
}

export default function F142Window({ api }: F142WindowProps) {
  const t = api.t;
  useAppRev(api);
  const [p, setP] = useState<RateParams>({ km: L314.km, jointM: HERON.jointM, rate: HERON.perProdH, u: HERON.u, text: LINE_TEXT, target: 'R15 draft', weather: false });
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const set = <K extends keyof RateParams>(k: K) => (v: RateParams[K]) => setP((x) => ({ ...x, [k]: v }));
  const calc = useMemo<RateCalc>(() => {
    try {
      const rd = (rateToDuration as unknown as (args: Record<string, unknown>) => RateCalcOk['rd'])({
        km: p.km, jointM: p.jointM, rate: { value: p.rate, basis: 'production h', unit: 'jts/prod h' }, u: p.u, cross: { value: HERON.p50, basis: 'calendar day' }, p10: HERON.p10, p90: HERON.p90,
        held: { value: R14.rate, basis: null, days: R14.durationD },
      });
      let ex: RateCalcOk['ex'] = null;
      let exErr = '';
      try { ex = expandTemplate(p.text, P3_TEMPLATE, L314, { layDays: rd.days }) as RateCalcOk['ex']; } catch (e: unknown) { exErr = e instanceof Error ? e.message : String(e); }
      return {
        rd, ex, exErr,
        sp: spiderFeed({ joints: rd.joints, dayRate: p.rate * p.u * 24 }) as RateCalcOk['sp'],
        airl: airlFeed({ joints: rd.joints, dayRate: rd.joints / rd.days, factor: HERON.learn, firstN: 3, u: p.u }) as RateCalcOk['airl'],
        risk: (riskFeed as unknown as (args: Record<string, unknown>) => RateCalcOk['risk'])({ joints: rd.joints, p10: HERON.p10, p50: HERON.p50, p90: HERON.p90, rho: 0.6, activities: HERON_LAY, weather: { on: p.weather, u: HERON.u, uFree: HERON.uWeatherFree } }),
      };
    } catch (e: unknown) { return { error: e instanceof Error ? e.message : String(e) }; }
  }, [p]);
  const okCalc = calc.error === undefined ? calc : null;
  const feed: P6FeedResult | null = okCalc ? (() => {
    try { return p6Feed({ base: 'R14', target: p.target.trim(), activity: 'F2-PL14-20', days: okCalc.rd.days, wasDays: R14.durationD, rate: p.rate, basis: 'production h', u: p.u, source: HERON.profile + ' R-H03' }) as P6FeedResult; }
    catch (e: unknown) { return { error: e instanceof Error ? e.message : String(e) }; }
  })() : null;
  const okFeed = feed && feed.error === undefined ? feed : null;
  const send = () => {
    if (!okCalc || !okFeed) return;
    setErr('');
    setMsg('');
    const r = api.setExt('F142', { p6: okFeed, spider: okCalc.sp, airl: okCalc.airl, risk: okCalc.risk, at: '2026-09-14' }, t('ws.xlgrates.send_label', { f: okFeed.file }));
    if (r && r.ok === false) setErr(r.error || t('ws.xlgrates.refused'));
    else setMsg(t('ws.xlgrates.sent', { f: okFeed.file }));
  };
  const sent = api.ext('F142');
  return (
    <div className="c4" data-testid="f142" data-help="F142" style={PANE}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 11 }} data-testid="f142-inputs">
        <span>{t('ws.xlgrates.profile_line', { v: HERON.profile, l: L314.line })}</span>
        <label>{t('ws.xlgrates.km')} <Num value={p.km} onChange={(v) => set('km')(v ?? 0)} testid="f142-km" label={t('ws.xlgrates.km')} step={0.1} /></label>
        <label>{t('ws.xlgrates.joint')} <Num value={p.jointM} onChange={(v) => set('jointM')(v ?? 0)} testid="f142-joint" label={t('ws.xlgrates.joint')} step={0.001} /></label>
        <label>{t('ws.xlgrates.jts_prod_h')} <Num value={p.rate} onChange={(v) => set('rate')(v ?? 0)} testid="f142-rate" label={t('ws.xlgrates.jts_prod_h')} step={0.1} /></label>
        <label>u <Num value={p.u} onChange={(v) => set('u')(v ?? 0)} testid="f142-u" label="u" step={0.01} min={0} max={1} /></label>
      </div>
      {!okCalc ? <Err msg={calc.error} testid="f142-calc-error" /> : <>
        <Sec title={t('ws.xlgrates.to_duration')} right={<Basis t={t} basis={BASIS.cal} />} testid="f142-steps">
          <Table testid="f142-steps-tbl" cols={[['step', t('ws.xlgrates.step')], ['basisChip', t('ws.xlgrates.basis')], ['factor', t('ws.xlgrates.factor')], ['res', t('ws.xlgrates.result')]]} empty=""
            rows={okCalc.rd.steps.map((s) => ({ step: s.step, basisChip: s.basis ? <Basis t={t} basis={s.basis} /> : '', factor: s.factor || s.qty || (s.rate != null ? s.rate + ' ' + s.unit : ''), res: s.result != null ? s.result.toLocaleString('en-GB') + ' ' + s.unit : '' }))} />
          <div data-testid="f142-cross" style={{ fontSize: 12 }}>{t('ws.xlgrates.cross', { j: okCalc.rd.joints.toLocaleString('en-GB'), p50: HERON.p50, d: okCalc.rd.crossDays, ok: okCalc.rd.agrees ? t('ws.xlgrates.agrees') : t('ws.xlgrates.disagrees') })}</div>
          <div data-testid="f142-held" style={muted}>{t('ws.xlgrates.held', { r: okCalc.rd.held.value, d: okCalc.rd.held.days, delta: okCalc.rd.held.delta })}</div>
        </Sec>
        <Sec title={t('ws.xlgrates.template')} testid="f142-template">
          <Txt value={p.text} onChange={set('text')} width={260} testid="f142-text" label={t('ws.xlgrates.template')} />
          {okCalc.ex ? <>
            <Table testid="f142-acts" cols={[['code', t('ws.xlgrates.code')], ['name', t('ws.xlgrates.activity')], ['qty', t('ws.xlgrates.qty')], ['days', t('ws.xlgrates.days')], ['logic', t('ws.xlgrates.logic')], ['source', t('ws.xlgrates.source')]]} rows={okCalc.ex.activities} empty="" />
            <div data-testid="f142-total" style={{ fontSize: 12 }}>{t('ws.xlgrates.expanded', { n: okCalc.ex.activities.length, d: okCalc.ex.total })}</div>
          </> : <Err msg={okCalc.exErr} testid="f142-text-error" />}
        </Sec>
        <div style={GRID2}>
          <Sec title={t('ws.xlgrates.p6')} testid="f142-p6">
            <label style={{ fontSize: 11 }}>{t('ws.xlgrates.target')} <Txt value={p.target} onChange={set('target')} width={120} testid="f142-target" label={t('ws.xlgrates.target')} /></label>
            {feed && feed.error ? <Err msg={feed.error} testid="f142-p6-error" /> : okFeed ? <>
              <div style={muted} data-testid="f142-p6-file">{okFeed.file}</div>
              <Table testid="f142-p6-writes" cols={[['field', t('ws.xlgrates.field')], ['value', t('ws.xlgrates.value')], ['was', t('ws.xlgrates.was')]]} rows={okFeed.writes} empty="" />
              <span><Btn kind="primary" onClick={send} data-testid="f142-send" title={t('ws.xlgrates.send_tip')}>{t('ws.xlgrates.send')}</Btn></span>
            </> : null}
            <Err msg={err} testid="f142-error" /><Note msg={msg} testid="f142-msg" />
            {sent && sent.p6 ? <div style={muted} data-testid="f142-sent">{t('ws.xlgrates.sent_before', { f: sent.p6.file, at: sent.at })}</div> : null}
          </Sec>
          <Sec title={t('ws.xlgrates.spider')} testid="f142-spider">
            <Kpis><Kpi label={t('ws.xlgrates.productivity')} value={okCalc.sp.productivity + ' ' + t('ws.xlgrates.jts_h')} testid="f142-k-prod" /><Kpi label={t('ws.xlgrates.volume')} value={okCalc.sp.volume.toLocaleString('en-GB')} /><Kpi label={t('ws.xlgrates.hours')} value={okCalc.sp.hours + ' h'} testid="f142-k-hours" /></Kpis>
          </Sec>
          <Sec title={t('ws.xlgrates.airl')} testid="f142-airl">
            <div data-testid="f142-airl-sum" style={{ fontSize: 12 }}>{t('ws.xlgrates.airl_sum', { u: okCalc.airl.u, f: HERON.learn, n: okCalc.airl.firstN, r: okCalc.airl.ramp, s: okCalc.airl.steady, d: okCalc.airl.days })}</div>
          </Sec>
          <Sec title={t('ws.xlgrates.risk')} testid="f142-risk">
            <label style={{ fontSize: 11 }}><input type="checkbox" checked={p.weather} onChange={(e) => set('weather')(e.target.checked)} data-testid="f142-weather" /> {t('ws.xlgrates.weather_event')}</label>
            <div data-testid="f142-risk-sum" style={{ fontSize: 12 }}>{t('ws.xlgrates.risk_sum', { a: okCalc.risk.min, b: okCalc.risk.ml, c: okCalc.risk.max.toFixed(1), rho: okCalc.risk.rho, n: HERON_LAY.length })}</div>
            <div style={muted}>{okCalc.risk.event ? t('ws.xlgrates.weather_on', { u: okCalc.risk.event.uUsed }) : t('ws.xlgrates.weather_off', { u: HERON.u })}</div>
          </Sec>
        </div>
      </>}
    </div>
  );
}
