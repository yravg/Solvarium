// F142 Rates to the schedule (XLG-220..223; board 74). The profile rate of a line becomes a duration with every basis step shown (production h
// / u = calendar time), a line text expands into the template activities, and the result feeds a P6 draft copy (never the base schedule),
// Spider (productivity on volume), AIRL (one vessel unit with the learning ramp) and the risk model (3-point, correlation, weather event).
// Previews only; Send keeps the feed on the project (api.setExt('F142')) for the P6 writer, nothing touches the schedule here.
import React from 'react';
import { PANE, GRID2, Kpis, Kpi, Sec, Table, Btn, Basis, BASIS, Err, Note, muted, useAppRev, Num, Txt } from './F140Kit.jsx';
import { rateToDuration, expandTemplate, p6Feed, spiderFeed, airlFeed, riskFeed } from '../../analysis/xlg/rateFeeds.js';
import { HERON, L314, R14, P3_TEMPLATE } from '../../analysis/xlg/rateDemo.js';

const LINE_TEXT = 'Lay L3-14 14.6 km 18 in';
const HERON_LAY = ['F2-PL14-20', 'F2-PL13-20', 'F2-PL12-20'];

export default function F142Window({ api }) {
  const t = api.t; useAppRev(api);
  const [p, setP] = React.useState({ km: L314.km, jointM: HERON.jointM, rate: HERON.perProdH, u: HERON.u, text: LINE_TEXT, target: 'R15 draft', weather: false });
  const [err, setErr] = React.useState(''), [msg, setMsg] = React.useState('');
  const set = (k) => (v) => setP(x => ({ ...x, [k]: v }));
  const calc = React.useMemo(() => {
    try {
      const rd = rateToDuration({ km: p.km, jointM: p.jointM, rate: { value: p.rate, basis: 'production h', unit: 'jts/prod h' }, u: p.u, cross: { value: HERON.p50, basis: 'calendar day' }, p10: HERON.p10, p90: HERON.p90,
        held: { value: R14.rate, basis: null, days: R14.durationD } });
      let ex = null, exErr = '';
      try { ex = expandTemplate(p.text, P3_TEMPLATE, L314, { layDays: rd.days }); } catch (e) { exErr = e.message; }
      return { rd, ex, exErr, sp: spiderFeed({ joints: rd.joints, dayRate: p.rate * p.u * 24 }), airl: airlFeed({ joints: rd.joints, dayRate: rd.joints / rd.days, factor: HERON.learn, firstN: 3, u: p.u }),
        risk: riskFeed({ joints: rd.joints, p10: HERON.p10, p50: HERON.p50, p90: HERON.p90, rho: 0.6, activities: HERON_LAY, weather: { on: p.weather, u: HERON.u, uFree: HERON.uWeatherFree } }) };
    } catch (e) { return { error: e.message }; }
  }, [p]);
  const feed = calc.rd ? (() => { try { return p6Feed({ base: 'R14', target: p.target.trim(), activity: 'F2-PL14-20', days: calc.rd.days, wasDays: R14.durationD, rate: p.rate, basis: 'production h', u: p.u, source: HERON.profile + ' R-H03' }); } catch (e) { return { error: e.message }; } })() : null;
  const send = () => {
    setErr(''); setMsg('');
    const r = api.setExt('F142', { p6: feed, spider: calc.sp, airl: calc.airl, risk: calc.risk, at: '2026-09-14' }, t('ws.xlgrates.send_label', { f: feed.file }));
    if (r && r.ok === false) setErr(r.error || t('ws.xlgrates.refused')); else setMsg(t('ws.xlgrates.sent', { f: feed.file }));
  };
  const sent = api.ext('F142');
  return (
    <div className="c4" data-testid="f142" data-help="F142" style={PANE}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 11 }} data-testid="f142-inputs">
        <span>{t('ws.xlgrates.profile_line', { v: HERON.profile, l: L314.line })}</span>
        <label>{t('ws.xlgrates.km')} <Num value={p.km} onChange={set('km')} testid="f142-km" label={t('ws.xlgrates.km')} step={0.1} /></label>
        <label>{t('ws.xlgrates.joint')} <Num value={p.jointM} onChange={set('jointM')} testid="f142-joint" label={t('ws.xlgrates.joint')} step={0.001} /></label>
        <label>{t('ws.xlgrates.jts_prod_h')} <Num value={p.rate} onChange={set('rate')} testid="f142-rate" label={t('ws.xlgrates.jts_prod_h')} step={0.1} /></label>
        <label>u <Num value={p.u} onChange={set('u')} testid="f142-u" label="u" step={0.01} min={0} max={1} /></label>
      </div>
      {calc.error ? <Err msg={calc.error} testid="f142-calc-error" /> : <>
        <Sec title={t('ws.xlgrates.to_duration')} right={<Basis t={t} basis={BASIS.cal} />} testid="f142-steps">
          <Table testid="f142-steps-tbl" cols={[['step', t('ws.xlgrates.step')], ['basisChip', t('ws.xlgrates.basis')], ['factor', t('ws.xlgrates.factor')], ['res', t('ws.xlgrates.result')]]} empty=""
            rows={calc.rd.steps.map(s => ({ step: s.step, basisChip: s.basis ? <Basis t={t} basis={s.basis} /> : '', factor: s.factor || s.qty || (s.rate != null ? s.rate + ' ' + s.unit : ''), res: s.result != null ? s.result.toLocaleString('en-GB') + ' ' + s.unit : '' }))} />
          <div data-testid="f142-cross" style={{ fontSize: 12 }}>{t('ws.xlgrates.cross', { j: calc.rd.joints.toLocaleString('en-GB'), p50: HERON.p50, d: calc.rd.crossDays, ok: calc.rd.agrees ? t('ws.xlgrates.agrees') : t('ws.xlgrates.disagrees') })}</div>
          <div data-testid="f142-held" style={muted}>{t('ws.xlgrates.held', { r: calc.rd.held.value, d: calc.rd.held.days, delta: calc.rd.held.delta })}</div>
        </Sec>
        <Sec title={t('ws.xlgrates.template')} testid="f142-template">
          <Txt value={p.text} onChange={set('text')} width={260} testid="f142-text" label={t('ws.xlgrates.template')} />
          {calc.ex ? <>
            <Table testid="f142-acts" cols={[['code', t('ws.xlgrates.code')], ['name', t('ws.xlgrates.activity')], ['qty', t('ws.xlgrates.qty')], ['days', t('ws.xlgrates.days')], ['logic', t('ws.xlgrates.logic')], ['source', t('ws.xlgrates.source')]]} rows={calc.ex.activities} empty="" />
            <div data-testid="f142-total" style={{ fontSize: 12 }}>{t('ws.xlgrates.expanded', { n: calc.ex.activities.length, d: calc.ex.total })}</div>
          </> : <Err msg={calc.exErr} testid="f142-text-error" />}
        </Sec>
        <div style={GRID2}>
          <Sec title={t('ws.xlgrates.p6')} testid="f142-p6">
            <label style={{ fontSize: 11 }}>{t('ws.xlgrates.target')} <Txt value={p.target} onChange={set('target')} width={120} testid="f142-target" label={t('ws.xlgrates.target')} /></label>
            {feed && feed.error ? <Err msg={feed.error} testid="f142-p6-error" /> : feed ? <>
              <div style={muted} data-testid="f142-p6-file">{feed.file}</div>
              <Table testid="f142-p6-writes" cols={[['field', t('ws.xlgrates.field')], ['value', t('ws.xlgrates.value')], ['was', t('ws.xlgrates.was')]]} rows={feed.writes} empty="" />
              <span><Btn kind="primary" onClick={send} data-testid="f142-send" title={t('ws.xlgrates.send_tip')}>{t('ws.xlgrates.send')}</Btn></span>
            </> : null}
            <Err msg={err} testid="f142-error" /><Note msg={msg} testid="f142-msg" />
            {sent && sent.p6 ? <div style={muted} data-testid="f142-sent">{t('ws.xlgrates.sent_before', { f: sent.p6.file, at: sent.at })}</div> : null}
          </Sec>
          <Sec title={t('ws.xlgrates.spider')} testid="f142-spider">
            <Kpis><Kpi label={t('ws.xlgrates.productivity')} value={calc.sp.productivity + ' ' + t('ws.xlgrates.jts_h')} testid="f142-k-prod" /><Kpi label={t('ws.xlgrates.volume')} value={calc.sp.volume.toLocaleString('en-GB')} /><Kpi label={t('ws.xlgrates.hours')} value={calc.sp.hours + ' h'} testid="f142-k-hours" /></Kpis>
          </Sec>
          <Sec title={t('ws.xlgrates.airl')} testid="f142-airl">
            <div data-testid="f142-airl-sum" style={{ fontSize: 12 }}>{t('ws.xlgrates.airl_sum', { u: calc.airl.u, f: HERON.learn, n: calc.airl.firstN, r: calc.airl.ramp, s: calc.airl.steady, d: calc.airl.days })}</div>
          </Sec>
          <Sec title={t('ws.xlgrates.risk')} testid="f142-risk">
            <label style={{ fontSize: 11 }}><input type="checkbox" checked={p.weather} onChange={e => set('weather')(e.target.checked)} data-testid="f142-weather" /> {t('ws.xlgrates.weather_event')}</label>
            <div data-testid="f142-risk-sum" style={{ fontSize: 12 }}>{t('ws.xlgrates.risk_sum', { a: calc.risk.min, b: calc.risk.ml, c: calc.risk.max.toFixed(1), rho: calc.risk.rho, n: HERON_LAY.length })}</div>
            <div style={muted}>{calc.risk.event ? t('ws.xlgrates.weather_on', { u: calc.risk.event.uUsed }) : t('ws.xlgrates.weather_off', { u: HERON.u })}</div>
          </Sec>
        </div>
      </>}
    </div>
  );
}
