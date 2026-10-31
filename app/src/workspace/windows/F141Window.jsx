// F141 Production-rate dashboard (XLG-215..219; board 73), opened full screen. The close-out look of one vessel profile: basis box, KPI cards,
// daily rate series with P10 / P50 / P90 and the flagged days, learning curve and fit, S-curve by count and hours against the plan, rate against
// line length and campaign order, productive vs downtime by cause, repair rate per line, the DSV event histogram and Pareto, the HLV activity x
// location matrix. Every panel carries its basis chip. Read-only over the demo library (rateDemo.js).
import React from 'react';
import { ROOT, PANE, GRID2, Tabs, Kpis, Kpi, Sec, Table, Basis, BASIS, HBars, Lines, Cols, muted, useAppRev } from './F140Kit.jsx';
import { seriesCurve, learning, powerFit } from '../../analysis/xlg/rateProfile.js';
import { lineTable, sCurve, pearson, downtimeSplit, repairRates, histogram, pareto, matrix } from '../../analysis/xlg/rateCurves.js';
import { kestrelSeries, KESTREL_LINE_TABLE, KESTREL_DOWNTIME, DOWNTIME_CAUSES, petrelEvents, EVENT_BINS, ALBATROSS_MATRIX } from '../../analysis/xlg/rateDemo.js';

const TABS = ['kestrel', 'albatross', 'petrel'];
const PLAN = 80; // jts / calendar day of the Package 1 plan
const BIN_LABELS = ['≤0.5 h', '0.5-1', '1-2', '2-4', '4-8', '>8 h'];

function Kestrel({ t }) {
  const [full, setFull] = React.useState(false);
  const s = React.useMemo(() => kestrelSeries(), []), all = seriesCurve(s), fd = seriesCurve(s, { filter: 'full' }), ln = learning(s);
  const lt = lineTable(KESTREL_LINE_TABLE), fit = powerFit([1, 2, 3, 4], lt.rows.map(r => r.perProdH)), total = lt.total.joints, sc = sCurve(s, total / 33);
  const avgs = KESTREL_LINE_TABLE.map(l => l.joints / l.layDays), rKm = pearson(KESTREL_LINE_TABLE.map(l => l.km), avgs), rOrder = pearson(KESTREL_LINE_TABLE.map(l => l.order), avgs);
  const dt = downtimeSplit(KESTREL_DOWNTIME, DOWNTIME_CAUSES), rep = repairRates(KESTREL_LINE_TABLE), cur = full ? fd : all;
  const plan = Array.from({ length: s.length }, (_, i) => [i + 1, Math.min(100, (i + 1) * PLAN / total * 100)]);
  return (
    <div style={PANE} data-testid="f141-kestrel">
      <div style={{ display: 'flex', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <b style={{ fontSize: 15 }}>{t('ws.xlgrates.kestrel_title')}</b>
        <span style={muted}>{t('ws.xlgrates.kestrel_sub', { km: lt.total.km, j: total.toLocaleString('en-GB') })}</span>
      </div>
      <div style={{ ...muted, border: '1px solid var(--line-2)', borderRadius: 6, padding: '4px 8px' }} data-testid="f141-basis">{t('ws.xlgrates.basis_box', { d: s.length, l: lt.total.layDays })}</div>
      <label style={{ fontSize: 11 }}><input type="checkbox" checked={full} onChange={e => setFull(e.target.checked)} data-testid="f141-full" /> {t('ws.xlgrates.full_only')}</label>
      <Kpis testid="f141-kpis">
        <Kpi label={t('ws.xlgrates.k_p50', { f: full ? t('ws.xlgrates.full_days') : t('ws.xlgrates.all_days') })} value={cur.p50 + ' ' + t('ws.xlgrates.jts_day')} sub={t('ws.xlgrates.k_p50_sub', { p10: cur.p10, p90: cur.p90, cv: cur.cv, n: cur.n, fl: cur.flagged })} testid="f141-k-p50" />
        <Kpi label={t('ws.xlgrates.k_learn')} value={'×' + ln.factor} sub={t('ws.xlgrates.k_learn_sub', { a: ln.first, b: ln.steady })} testid="f141-k-learn" />
        <Kpi label={t('ws.xlgrates.k_plan')} value={(Math.floor(all.p50 / PLAN * 1000 + 0.5) / 10) + ' %'} sub={t('ws.xlgrates.k_plan_sub', { p: all.p50, plan: PLAN })} testid="f141-k-plan" />
        <Kpi label={t('ws.xlgrates.k_repair')} value={rep.total.pct + ' %'} sub={t('ws.xlgrates.k_repair_sub', { r: rep.total.repairs, j: rep.total.joints.toLocaleString('en-GB') })} testid="f141-k-repair" />
        <Kpi label={t('ws.xlgrates.k_down')} value={dt.total + ' h'} sub={t('ws.xlgrates.k_down_sub', { w: dt.byCause[0].h, p: dt.byCause[0].pct, e: dt.byCause[1].h })} testid="f141-k-down" />
      </Kpis>
      <Sec title={t('ws.xlgrates.daily_rate')} right={<Basis t={t} basis={BASIS.cal} />} testid="f141-daily">
        <Cols values={s.map(d => d.qty)} testid="f141-daily-chart" w={620} mark={(i) => s[i].flag !== 'full'} />
        <div style={muted}>{t('ws.xlgrates.daily_note', { p50: cur.p50, p90: cur.p90 })}</div>
      </Sec>
      <div style={GRID2}>
        <Sec title={t('ws.xlgrates.learning')} right={<Basis t={t} basis={BASIS.prod} />} testid="f141-learning">
          <Cols values={ln.byDay} labels={ln.byDay.map((_, i) => String(i + 1))} testid="f141-learn-chart" />
          <div data-testid="f141-fit" style={{ fontSize: 12 }}>{t('ws.xlgrates.fit', { r: lt.rows.map(r => r.perProdH).join(' → '), a: fit.a, b: fit.b })}</div>
        </Sec>
        <Sec title={t('ws.xlgrates.scurve')} right={<Basis t={t} basis={BASIS.cal} />} testid="f141-scurve">
          <Lines testid="f141-s-chart" series={[{ name: 'count', color: 'var(--text)', pts: sc.count.map((v, i) => [i + 1, v]) }, { name: 'hours', color: '#C5793A', pts: sc.hours.map((v, i) => [i + 1, v]) }, { name: 'plan', color: 'var(--muted)', pts: plan }]} />
          <div data-testid="f141-s-sum" style={{ fontSize: 12 }}>{t('ws.xlgrates.s_sum', { plan: PLAN, p: sc.planDone, a: sc.actualDone })}</div>
        </Sec>
        <Sec title={t('ws.xlgrates.vs_norm')} right={<Basis t={t} basis={BASIS.cal} />} testid="f141-norm">
          <Table testid="f141-lines" cols={[['line', t('ws.xlgrates.line')], ['km', 'km'], ['layDays', t('ws.xlgrates.lay_days')], ['joints', t('ws.xlgrates.joints')], ['avg', t('ws.xlgrates.jts_day')], ['perProdH', t('ws.xlgrates.jts_prod_h')], ['u', 'u']]} rows={lt.rows} empty="" />
          <div data-testid="f141-r" style={{ fontSize: 12 }}>{t('ws.xlgrates.r_sum', { a: rKm, b: rOrder })}</div>
        </Sec>
        <Sec title={t('ws.xlgrates.downtime')} right={<Basis t={t} basis="window" />} testid="f141-downtime">
          <HBars testid="f141-dt-chart" rows={dt.byCause.map(c => ({ label: c.cause, value: c.h, sub: c.pct + ' %' }))} fmt={(v) => v + ' h'} />
          <Table testid="f141-repairs" cols={[['line', t('ws.xlgrates.line')], ['repairs', t('ws.xlgrates.repairs')], ['joints', t('ws.xlgrates.joints')], ['pct', '%']]} rows={rep.rows} empty="" />
        </Sec>
      </div>
    </div>
  );
}

function Albatross({ t }) {
  const mx = matrix(ALBATROSS_MATRIX), held = (a, loc) => mx.held.find(h => h.activity === a && h.location === loc);
  const rows = [...mx.rows.map(r => ({ activity: r.activity, ...Object.fromEntries(ALBATROSS_MATRIX.locations.map((l, k) => [l, r.h[k] + (held(r.activity, l) ? ' ' + held(r.activity, l).check : '')])), spread: r.spread, _r: r })),
    { activity: t('ws.xlgrates.hookup_total'), ...Object.fromEntries(ALBATROSS_MATRIX.locations.map((l, k) => [l, mx.totals[k]])), spread: mx.total.toLocaleString('en-GB') }];
  const hot = (r, k) => (r._r ? (r._r.fastest.includes(k) ? '#E3F0E6' : r._r.slowest.includes(k) ? '#FBE3D9' : '') : '');
  return (
    <div style={PANE} data-testid="f141-albatross">
      <Sec title={t('ws.xlgrates.matrix')} right={<Basis t={t} basis={ALBATROSS_MATRIX.basis} />} testid="f141-matrix">
        <Table testid="f141-matrix-tbl" cols={[['activity', t('ws.xlgrates.activity')], ...ALBATROSS_MATRIX.locations.map(l => [l, l]), ['spread', t('ws.xlgrates.spread_h')]]} rows={rows} hot={hot} empty="" />
        <div style={muted}>{t('ws.xlgrates.matrix_note')}</div>
      </Sec>
    </div>
  );
}

function Petrel({ t }) {
  const ev = React.useMemo(() => petrelEvents(), []), h = histogram(ev, EVENT_BINS), p = pareto(ev, 'support');
  return (
    <div style={{ ...PANE, ...GRID2 }} data-testid="f141-petrel">
      <Sec title={t('ws.xlgrates.histogram', { n: ev.length.toLocaleString('en-GB') })} right={<Basis t={t} basis={BASIS.direct} />} testid="f141-hist">
        <Cols values={h} labels={BIN_LABELS} testid="f141-hist-chart" />
        <div data-testid="f141-hist-sum" style={{ fontSize: 12 }}>{h.join(' / ')}</div>
      </Sec>
      <Sec title={t('ws.xlgrates.pareto', { h: p.total.toLocaleString('en-GB') })} right={<Basis t={t} basis={BASIS.direct} />} testid="f141-pareto">
        <HBars testid="f141-pareto-chart" rows={p.rows.map(r => ({ label: r.cat, value: r.h, sub: r.cumPct + ' %' }))} fmt={(v) => v + ' h'} />
        <Table testid="f141-pareto-tbl" cols={[['cat', t('ws.xlgrates.category')], ['h', 'h'], ['cumPct', t('ws.xlgrates.cum_pct')]]} rows={p.rows} empty="" />
      </Sec>
    </div>
  );
}

export default function F141Window({ api, props }) {
  const t = api.t; useAppRev(api);
  const [tab, setTab] = React.useState('kestrel');
  React.useEffect(() => { // the dashboard opens full screen (board 73); the add-in host has its own frame
    if (props && props.inHost) return;
    const ws = api.app && api.app.state && api.app.state.ws, g = ws && ws.groups.find(x => x.keys.some(k => (ws.wins[k] || {}).id === 'F141'));
    if (g && !g.max && api.app.wsToggleMax) api.app.wsToggleMax(g.gid);
  }, [api]);
  return (
    <div className="c4" data-testid="f141" data-help="F141" style={ROOT}>
      <Tabs t={t} tabs={TABS} tab={tab} setTab={setTab} id="f141" />
      {tab === 'kestrel' ? <Kestrel t={t} /> : tab === 'albatross' ? <Albatross t={t} /> : <Petrel t={t} />}
    </div>
  );
}
