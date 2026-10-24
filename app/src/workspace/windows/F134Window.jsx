// F134 Report standards (XLG-140..158; boards 56-60): the Solvarium report standard v1.0 applied to synthetic sample DPRs, one tab per part
// (DPR core, DSV, HLV, PLV, MOM and POB, report numbers and spread XLG-160..164), plus the file-name check and the revision / sign-off flow,
// kept with the project (api.setExt).
import React from 'react';
import { useAppRev } from './c08kit.jsx';
import { ROOT, muted, Table, Btn, Err, Note } from './fieldkit.jsx';
import { addStrings } from '../../i18n/index.js';
import xlgstd from '../../i18n/ws/xlgstd.js';
import { canEdit, issue, parseFileName, ROLES, SECTIONS, sign } from '../../analysis/xlg/stdCore.js';
import { coreView, dsvView, hlvView, plvView, momView, reportsView, SAMPLES } from '../../analysis/xlg/stdView.js';
import { nextDpr } from '../../analysis/xlg/stdReports.js';
import { useHostView } from '../logic/hostView.js';
addStrings(xlgstd);

const TABS = ['core', 'dsv', 'hlv', 'plv', 'mom', 'reports', 'files'];
const box = { display: 'grid', gap: 8, alignContent: 'start', overflow: 'auto', minHeight: 0 };
const yn = (t, v) => t(v ? 'ws.xlgstd.yes' : 'ws.xlgstd.no');

export function StdTabs({ t, tabs, tab, setTab, id }) {
  return (
    <div role="tablist" aria-label={t('ws.xlgstd.tabs')} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {tabs.map(k => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={id + '-tab-' + k} title={t('ws.xlgstd.d_' + k)} onClick={() => setTab(k)}
          style={{ padding: '4px 10px', border: '1px solid ' + (tab === k ? '#2F5347' : '#CFC6B2'), borderRadius: 6, background: tab === k ? '#EFE8D6' : '#FFF', cursor: 'pointer', fontSize: 12 }}>
          {t('ws.xlgstd.t_' + k)}
        </button>
      ))}
    </div>
  );
}

function Core({ t }) {
  const [type, setType] = React.useState('DSV');
  const v = React.useMemo(() => coreView(type), [type]), c = v.check;
  return (
    <div style={box} data-testid="f134-core">
      <label style={{ fontSize: 11 }} title={t('ws.xlgstd.sample_tip')}>{t('ws.xlgstd.sample')}{' '}
        <select value={type} onChange={e => setType(e.target.value)} data-testid="f134-sample">
          {Object.keys(SAMPLES).map(k => <option key={k} value={k}>{SAMPLES[k].header.no} · {SAMPLES[k].header.vessel}</option>)}
        </select>
      </label>
      <div style={{ fontSize: 12 }} data-testid="f134-day">{t('ws.xlgstd.report_day', { no: v.no, label: v.day.label, issue: v.day.issueBy, sign: v.day.signBy })} · {v.file}</div>
      <div style={{ fontSize: 12 }} data-testid="f134-check">{t('ws.xlgstd.check', { fields: c.fields, sections: c.sections, a: c.byClass.A, b: c.byClass.B, c: c.byClass.C, state: t(c.ok ? 'ws.xlgstd.check_ok' : 'ws.xlgstd.check_bad') })}</div>
      <Note testid="f134-coverage" msg={v.coverage.ok ? t('ws.xlgstd.complete') : t('ws.xlgstd.missing', { list: v.coverage.missing.join(', ') })} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 8 }}>
        <Table testid="f134-classes" caption={t('ws.xlgstd.classes')} cols={[['code', t('ws.xlgstd.class')], ['name', ''], ['hours', t('ws.xlgstd.hours')]]} rows={v.classes} empty="" />
        <Table testid="f134-streams" caption={t('ws.xlgstd.streams')} cols={[['stream', t('ws.xlgstd.stream')], ['min', t('ws.xlgstd.minutes')], ['gaps', t('ws.xlgstd.gaps')], ['overlaps', t('ws.xlgstd.overlaps')]]} rows={v.streams} empty="" />
        <Table testid="f134-ledgers" caption={t('ws.xlgstd.ledgers')} cols={[['liquid', t('ws.xlgstd.liquid')], ['opening', t('ws.xlgstd.opening')], ['received', t('ws.xlgstd.received')], ['transferred', t('ws.xlgstd.transferred')], ['used', t('ws.xlgstd.used')], ['rob', 'ROB'], ['cover', t('ws.xlgstd.cover')]]} rows={v.ledgers} empty="" />
      </div>
      <span style={muted} data-testid="f134-campaign">{t('ws.xlgstd.campaign', { h: v.petrel })}</span>
      <Table testid="f134-fields" caption={t('ws.xlgstd.fields')} empty=""
        cols={[['section', t('ws.xlgstd.section')], ['field', t('ws.xlgstd.field')], ['type', t('ws.xlgstd.type')], ['unit', t('ws.xlgstd.unit')], ['rule', t('ws.xlgstd.rule')], ['src', t('ws.xlgstd.source')], ['ex', t('ws.xlgstd.class')]]} rows={v.fields} />
    </div>
  );
}

const kpiRows = (o) => Object.entries(o).map(([kpi, value]) => ({ kpi, value: value && typeof value === 'object' ? JSON.stringify(value) : value }));
const KPI = ({ t, o, testid }) => <Table testid={testid} caption={t('ws.xlgstd.kpis')} cols={[['kpi', t('ws.xlgstd.kpi')], ['value', t('ws.xlgstd.value')]]} rows={kpiRows(o)} empty="" />;

function Dsv({ t }) {
  const v = React.useMemo(dsvView, []), s = v.spools.total;
  return (
    <div style={box} data-testid="f134-dsv">
      <div style={{ fontSize: 12 }} data-testid="f134-dive-totals">{t('ws.xlgstd.dive_totals', { dives: v.totals.dives, bottom: v.totals.bottom, h: v.totals.inWaterH, depth: v.totals.maxDepth, surd: v.totals.surdRuns })}</div>
      <Table testid="f134-dives" caption={t('ws.xlgstd.dives')} empty="" cols={[['no', 'No'], ['diver', 'Diver'], ['standby', 'Standby'], ['depth', 'm'], ['table', 'Table'], ['bottom', 'Bottom min'], ['inWater', 'In water min'], ['task', 'Task']]} rows={v.dives} />
      <Table testid="f134-divers" caption={t('ws.xlgstd.per_diver')} empty="" cols={[['diver', 'Diver'], ['dives', 'Dives'], ['inWater', 'In water min'], ['surd', 'SurD min'], ['standby', 'Standby'], ['interval', 'Interval min'], ['ok', t('ws.xlgstd.interval_ok')]]}
        rows={v.perDiver.map(p => ({ ...p, ok: yn(t, p.intervalOk) }))} />
      <div style={{ fontSize: 12 }} data-testid="f134-sat">{t('ws.xlgstd.sat', { today: v.sat.bellToday, toDate: v.sat.bellToDate, rov: v.sat.rov })}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 8 }}>
        <Table testid="f134-teams" empty="" cols={[['team', t('ws.xlgstd.team')], ['size', 'Size'], ['days', t('ws.xlgstd.days_sat')], ['warn', t('ws.xlgstd.warn')], ['decomp', 'Decomp']]}
          rows={v.sat.teams.map(x => ({ ...x, warn: yn(t, x.warn), decomp: x.decomp ? x.decomp.day + ' / ' + x.decomp.of : '' }))} />
        <Table testid="f134-gas" caption={t('ws.xlgstd.gas')} empty="" cols={[['mix', t('ws.xlgstd.mix')], ['opening', t('ws.xlgstd.opening')], ['received', t('ws.xlgstd.received')], ['used', t('ws.xlgstd.used')], ['rob', 'ROB'], ['cover', t('ws.xlgstd.cover')]]} rows={v.gas} />
      </div>
      <div style={{ fontSize: 12 }} data-testid="f134-spool-total">{t('ws.xlgstd.spool_total', s)}</div>
      <Table testid="f134-spools" caption={t('ws.xlgstd.spools')} empty="" cols={[['sl', 'SL'], ['new', 'New'], ['installed', 'Installed'], ['removal', 'Removal'], ['removed', 'Removed'], ['cls', 'Class'], ['gasket', 'Gasket'], ['g', 'Gasket ok'], ['weight', 'd'], ['pct', '%'], ['earned', 'Earned d'], ['punch', 'Punch']]}
        rows={v.spools.rows.map(r => ({ ...r, g: yn(t, r.gasketOk) }))} />
      <KPI t={t} o={v.kpis} testid="f134-dsv-kpis" />
    </div>
  );
}

function Hlv({ t }) {
  const v = React.useMemo(hlvView, []);
  return (
    <div style={box} data-testid="f134-hlv">
      <Table testid="f134-lifts" caption={t('ws.xlgstd.lifts')} empty="" cols={[['id', 'Lift'], ['item', 'Item'], ['dry', 'Dry t'], ['rig', 'Rig t'], ['daf', 'DAF'], ['cont', 'Cont %'], ['hookLoad', 'Hook t'], ['hook', 'Hook'], ['radius', 'Radius m'], ['cap', 'Cap t'], ['util', 'Util %'], ['flag', '> 90 %'], ['status', t('ws.xlgstd.status')], ['coa', 'CoA'], ['blocked', t('ws.xlgstd.blocked')]]}
        rows={v.lifts.map(r => ({ ...r, flag: yn(t, r.flag), blocked: yn(t, r.blocked) }))} />
      <span style={muted} data-testid="f134-lift-today">{t('ws.xlgstd.lift_today', v.today)}</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 8 }}>
        <Table testid="f134-piles" caption={t('ws.xlgstd.piles', v.piles)} empty="" cols={[['step', t('ws.xlgstd.step')], ['C', 'C'], ['P', 'P'], ['L', 'L']]} rows={v.steps} />
        <Table testid="f134-hookup" caption={t('ws.xlgstd.hookup')} empty="" cols={[['platform', t('ws.xlgstd.platform')], ['done', 'Done'], ['applicable', 'Applicable'], ['pct', '%'], ['openItems', t('ws.xlgstd.open_items')], ['target', 'Target']]} rows={v.hookup} />
        <Table testid="f134-wbs" caption={t('ws.xlgstd.wbs', v.wbs)} empty="" cols={[['id', t('ws.xlgstd.platform')], ['jacket', 'Jacket'], ['topside', 'Topside'], ['pct', '%']]} rows={v.wbs.rows} />
      </div>
      <Table testid="f134-limits" caption={t('ws.xlgstd.limits')} empty="" cols={[['op', t('ws.xlgstd.operation')], ['hs', 'Hs m'], ['wind', 'Wind kn'], ['windows', t('ws.xlgstd.windows')]]} rows={v.windows} />
      <span style={{ fontSize: 12 }} data-testid="f134-condor">{t('ws.xlgstd.condor', { total: v.condor.total, weather: v.condor.weather, pct: v.condor.weatherPct, agreed: v.condor.agreed, not: v.condor.notAgreed })}</span>
      <KPI t={t} o={v.kpis} testid="f134-hlv-kpis" />
    </div>
  );
}

function Plv({ t }) {
  const v = React.useMemo(plvView, []), d = v.day, c = v.close, l2 = v.lines.find(r => r.line === v.shifts[0].line);
  return (
    <div style={box} data-testid="f134-plv">
      <div style={{ fontSize: 12 }} data-testid="f134-prod-day">{t('ws.xlgstd.prod_day', { line: l2.line, joints: d.joints, m: d.metres, from: d.kpFrom, to: d.kpTo, h: d.prodH, left: l2.balance, days: v.balance.days, fc: v.balance.forecast })}</div>
      <Table testid="f134-shifts" caption={t('ws.xlgstd.production')} empty="" cols={[['shift', 'Shift'], ['joints', 'Joints'], ['metres', 'm'], ['kpFrom', 'KP from'], ['kpTo', 'KP to'], ['prodH', 'Prod h'], ['jph', 'j/h'], ['fjc', 'FJC'], ['ndt', 'NDT'], ['accepted', 'Accepted'], ['repairs', 'Repairs']]} rows={v.shifts} />
      <Table testid="f134-lines" caption={t('ws.xlgstd.lines')} empty="" cols={[['line', 'Line'], ['size', 'Size'], ['joints', 'Joints'], ['km', 'km'], ['laid', 'Laid'], ['balance', 'Balance'], ['rate', 'Repair %'], ['layDays', 'Lay d'], ['perDay', 'j/d'], ['note', 'Note']]} rows={v.lines} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 8 }}>
        <Table testid="f134-special" caption={t('ws.xlgstd.special')} empty="" cols={[['type', t('ws.xlgstd.type')], ['id', 'ID'], ['kp', 'KP'], ['status', t('ws.xlgstd.status')], ['hours', 'A&R h']]} rows={v.special} />
        <Table testid="f134-anchors" caption={t('ws.xlgstd.anchors')} empty="" cols={[['id', 'Anchor'], ['brg', 'Brg'], ['status', t('ws.xlgstd.status')], ['by', 'By']]} rows={v.anchors} />
      </div>
      <span style={{ fontSize: 12 }} data-testid="f134-bd">{t('ws.xlgstd.bd', { total: v.bd.total })} · {Object.entries(v.bd.bySub).map(([k, h]) => 'BD.' + k + ' ' + h + ' h').join(' · ')}</span>
      <span style={{ fontSize: 12 }} data-testid="f134-close">{t('ws.xlgstd.close', { perDay: c.perDay.join(' / '), peak: c.peak, down: c.downtimePct, wx: c.weatherPct, rate: c.rate })}</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 8 }}>
        <Table testid="f134-heron-op" caption={t('ws.xlgstd.heron', { total: v.heron.total, same: yn(t, v.heron.same) })} empty="" cols={[['cls', t('ws.xlgstd.class')], ['hours', t('ws.xlgstd.hours')]]} rows={v.heron.operator} />
        <Table testid="f134-heron-coded" empty="" cols={[['code', 'Code'], ['wpk', 'WPK'], ['sub', 'SubCode'], ['hours', t('ws.xlgstd.hours')]]} rows={v.heron.coded} />
      </div>
    </div>
  );
}

function Mom({ t }) {
  const v = React.useMemo(momView, []), tc = v.templates;
  return (
    <div style={box} data-testid="f134-mom">
      <Table testid="f134-mom-items" caption={t('ws.xlgstd.mom_items', { no: v.no })} empty=""
        cols={[['no', '#'], ['item', t('ws.xlgstd.item')], ['from', t('ws.xlgstd.from')], ['value', t('ws.xlgstd.value')], ['open', t('ws.xlgstd.open')], ['closed', t('ws.xlgstd.closed')], ['new', t('ws.xlgstd.new')], ['carried', t('ws.xlgstd.carried')]]} rows={v.items} />
      <Table testid="f134-actions" caption={t('ws.xlgstd.actions')} empty="" cols={[['id', 'ID'], ['item', '#'], ['text', t('ws.xlgstd.item')], ['owner', t('ws.xlgstd.owner')], ['due', t('ws.xlgstd.due')], ['status', t('ws.xlgstd.status')], ['from', 'MOM'], ['c', t('ws.xlgstd.carried')]]}
        rows={v.actions.map(a => ({ ...a, c: yn(t, a.carried) }))} />
      {v.refused.map((r, i) => <Err key={i} testid="f134-refused" msg={t('ws.xlgstd.refused', r)} />)}
      <Table testid="f134-pob-columns" caption={t('ws.xlgstd.pob_columns')} empty="" cols={[['column', t('ws.xlgstd.column')], ['rule', t('ws.xlgstd.rule')], ['type', t('ws.xlgstd.type')], ['source', t('ws.xlgstd.source')]]} rows={v.columns} />
      <span style={{ fontSize: 12 }} data-testid="f134-never">{t('ws.xlgstd.never', { list: v.never.join(', ') })}</span>
      <Note testid="f134-templates" msg={tc.ok ? t('ws.xlgstd.templates_ok') : t('ws.xlgstd.templates_bad', { list: tc.identity.map(x => x.template + ': ' + x.column).join(', ') })} />
      <span style={{ fontSize: 12 }} data-testid="f134-pob-read">{t('ws.xlgstd.pob_read', { read: v.pob.read.join(', ') || '-', skipped: v.pob.skipped.map(s => s.sheet).join(', ') || '-' })}</span>
      <Table testid="f134-snapshot" caption={t('ws.xlgstd.snapshot', v.snapshot)} empty="" cols={[['id', t('ws.xlgstd.check_id')], ['p', t('ws.xlgstd.pass')], ['d', t('ws.xlgstd.detail')]]}
        rows={v.snapshot.checks.map(c => ({ id: c.id, p: yn(t, c.pass), d: c.detail.join(', ') }))} />
      <span style={{ fontSize: 12 }} data-testid="f134-hse">{t('ws.xlgstd.hse_ratio', { ratio: v.hse.ratio || '-', target: v.hse.target, sorc: v.hse.sorc, mh: v.hse.manhours, state: t(v.hse.meets ? 'ws.xlgstd.meets' : 'ws.xlgstd.misses') })}</span>
      {v.carry.ok ? <>
        <span style={{ fontSize: 12 }} data-testid="f134-permits">{t('ws.xlgstd.permits', v.carry.permits)}</span>
        <Table testid="f134-endurance" caption={t('ws.xlgstd.endurance')} empty="" cols={[['vessel', t('ws.xlgstd.vessel')], ['mgo', 'MGO'], ['fw', 'FW'], ['food', t('ws.xlgstd.food')]]} rows={v.carry.spread} />
        <Table testid="f134-stock" caption={t('ws.xlgstd.stock')} empty="" cols={[['item', t('ws.xlgstd.item')], ['stock', t('ws.xlgstd.stock_c')], ['today', t('ws.xlgstd.today')], ['prev', t('ws.xlgstd.prev')], ['cum', t('ws.xlgstd.cum')], ['remaining', t('ws.xlgstd.remaining')]]} rows={v.carry.stock} />
      </> : <Err testid="f134-carry-bad" msg={v.carry.reason} />}
    </div>
  );
}

// XLG-160, 161, 164: the report set of a campaign, the reprint stamp, spread and PLANT tags, DPR numbering and the equipment on board
function Reports({ t }) {
  const v = React.useMemo(reportsView, []), [no, setNo] = React.useState('DPR-0115'), nx = nextDpr(v.dprs, no.trim());
  return (
    <div style={box} data-testid="f134-reports">
      <Table testid="f134-set" caption={t('ws.xlgstd.set')} empty="" cols={[['vessel', t('ws.xlgstd.vessel')], ['campaign', t('ws.xlgstd.set_campaign')], ['first', t('ws.xlgstd.set_first')], ['last', t('ws.xlgstd.last')], ['count', 'n'], ['g', t('ws.xlgstd.gaps')], ['d', t('ws.xlgstd.duplicates')]]}
        rows={v.set.groups.map(g => ({ ...g, g: g.gaps.join(', '), d: g.duplicates.join(', ') }))} />
      {v.set.noFinal.length ? <div role="alert" data-testid="f134-nofinal" style={{ color: '#9B2C2C', fontSize: 12 }}>{t('ws.xlgstd.no_final', { list: v.set.noFinal.join(', ') })}</div> : null}
      <span style={{ fontSize: 12 }} data-testid="f134-reprint">{t('ws.xlgstd.reprint', { rev: v.reprint.rev, issued: v.reprint.issuedAt, printed: v.reprint.printedAt })}</span>
      <Table testid="f134-spread" caption={t('ws.xlgstd.spread')} empty="" cols={[['name', t('ws.xlgstd.vessel')], ['role', t('ws.xlgstd.role')], ['onHire', t('ws.xlgstd.on_hire')], ['offHire', t('ws.xlgstd.off_hire')], ['status', t('ws.xlgstd.status')], ['eta', 'ETA']]} rows={v.spread} />
      <Table testid="f134-assets" caption={t('ws.xlgstd.assets')} empty="" cols={[['tag', t('ws.xlgstd.tag')], ['field', t('ws.xlgstd.asset_field')]]} rows={v.assets} />
      <span style={{ fontSize: 12, fontFamily: 'monospace' }} data-testid="f134-number">{v.number.fileNo} · {v.number.file}</span>
      <label style={{ fontSize: 11 }}>{t('ws.xlgstd.next_no', { list: v.dprs.join(', ') })} <input value={no} onChange={e => setNo(e.target.value)} data-testid="f134-next" style={{ width: 100 }} /></label>
      {nx.ok ? <Note testid="f134-next-ok" msg={t('ws.xlgstd.next_ok', { no })} /> : <Err testid="f134-next-bad" msg={t('ws.xlgstd.next_bad', { no, reason: nx.reason, list: nx.missing.join(', ') || '-' })} />}
      <Table testid="f134-onboard" caption={t('ws.xlgstd.onboard', { date: '2026-02-14' })} empty="" cols={[['tag', t('ws.xlgstd.tag')], ['name', t('ws.xlgstd.item')], ['arrive', t('ws.xlgstd.arrive')], ['depart', t('ws.xlgstd.depart')], ['on', t('ws.xlgstd.on_board')]]}
        rows={v.equipment.map(e => ({ ...e, on: yn(t, v.onBoard.some(o => o.tag === e.tag)) }))} />
    </div>
  );
}

function Files({ api, t }) {
  const no = SAMPLES.DSV.header.no, revs = (api.ext('F134') || {}).revs || [], last = revs[revs.length - 1];
  const [name, setName] = React.useState('P1-DSV_Petrel_DPR-0113_260214_R0.xlsx'), [form, setForm] = React.useState({ reason: '', sec: '3', text: '' });
  const [sigs, setSigs] = React.useState({}), [method, setMethod] = React.useState('digital'), [err, setErr] = React.useState(''), [, bump] = React.useReducer(x => x + 1, 0);
  const pf = parseFileName(name);
  const save = (next, label) => { const r = api.setExt('F134', { revs: next }, label); if (r && r.ok === false) { setErr(r.error || ''); return false; } setErr(''); setSigs({}); bump(); return true; }; // ext writes do not re-render the window
  const doIssue = () => {
    const sections = { ...(last ? last.sections : {}), ...(form.text.trim() ? { [form.sec]: form.text.trim() } : {}) };
    const r = issue(revs, { reason: form.reason, sections });
    if (!r.ok) { setErr(r.reason); return; }
    if (save(r.revs, t('ws.xlgstd.issue_label', { no, rev: r.revs[r.revs.length - 1].rev }))) setForm({ ...form, reason: '', text: '' });
  };
  const doSign = () => {
    const r = sign(last, ROLES.filter(k => sigs[k]).map(role => ({ role, method })));
    if (!r.ok) { setErr(r.reason); return; }
    save([...revs.slice(0, -1), r.rev], t('ws.xlgstd.sign_label', { no, rev: last.rev }));
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <div style={box} data-testid="f134-files">
      <label style={{ fontSize: 11, fontWeight: 600 }} htmlFor="f134-name">{t('ws.xlgstd.name_check')}</label>
      <input id="f134-name" value={name} onChange={e => setName(e.target.value)} title={t('ws.xlgstd.name_tip')} placeholder={t('ws.xlgstd.name_tip')} data-testid="f134-name" style={{ fontFamily: 'monospace', fontSize: 12 }} />
      {pf.ok ? <Note testid="f134-name-ok" msg={t('ws.xlgstd.name_ok', pf)} /> : <Err testid="f134-name-bad" msg={t('ws.xlgstd.name_bad', pf)} />}
      <div style={{ fontWeight: 600, fontSize: 12 }}>{t('ws.xlgstd.revisions', { no })}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11, alignItems: 'center' }}>
        <label>{t('ws.xlgstd.reason')} <input value={form.reason} onChange={set('reason')} data-testid="f134-reason" style={{ width: 180 }} /></label>
        <label>{t('ws.xlgstd.changed_sec')} <select value={form.sec} onChange={set('sec')} data-testid="f134-sec">{SECTIONS.map((s, i) => <option key={i} value={i}>{i} {s}</option>)}</select></label>
        <label>{t('ws.xlgstd.sec_text')} <input value={form.text} onChange={set('text')} data-testid="f134-sec-text" style={{ width: 200 }} /></label>
        <Btn kind="primary" onClick={doIssue} data-testid="f134-issue" title={t('ws.xlgstd.issue_tip')}>{t('ws.xlgstd.issue')}</Btn>
      </div>
      {last ? (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 11, alignItems: 'center' }}>
          {ROLES.map(k => <label key={k}><input type="checkbox" checked={!!sigs[k]} disabled={last.signed} onChange={e => setSigs({ ...sigs, [k]: e.target.checked })} data-testid={'f134-sig-' + k} /> {t('ws.xlgstd.role_' + k)}</label>)}
          <label>{t('ws.xlgstd.method')} <select value={method} onChange={e => setMethod(e.target.value)} data-testid="f134-method"><option value="digital">{t('ws.xlgstd.digital')}</option><option value="wet">{t('ws.xlgstd.wet')}</option></select></label>
          <Btn onClick={doSign} disabled={last.signed} data-testid="f134-sign" title={t('ws.xlgstd.sign_tip')}>{t('ws.xlgstd.sign')}</Btn>
          <Btn onClick={() => save([], t('ws.xlgstd.reset_label'))} data-testid="f134-reset" title={t('ws.xlgstd.reset_tip')}>{t('ws.xlgstd.reset')}</Btn>
        </div>
      ) : null}
      <Err msg={err} testid="f134-error" />
      <Table testid="f134-revs" empty={t('ws.xlgstd.no_revs')} cols={[['rev', t('ws.xlgstd.rev')], ['reason', t('ws.xlgstd.reason')], ['changed', t('ws.xlgstd.changed')], ['signed', t('ws.xlgstd.signed')], ['edit', t('ws.xlgstd.editable')]]}
        rows={revs.map(r => ({ rev: 'R' + r.rev, reason: r.reason, changed: r.changed.join(', '), signed: yn(t, r.signed), edit: yn(t, canEdit(r)) }))} />
    </div>
  );
}

export default function F134Window({ api, props }) {
  const t = api.t; useAppRev(api);
  const [tab, setTab] = useHostView(props, TABS, 'core');
  const View = { core: Core, dsv: Dsv, hlv: Hlv, plv: Plv, mom: Mom, reports: Reports, files: Files }[tab];
  return (
    <div className="c4" data-testid="f134" data-help="F134" style={ROOT}>
      <div style={{ display: 'grid', gap: 4 }}>
        <StdTabs t={t} tabs={TABS} tab={tab} setTab={setTab} id="f134" />
        <span style={muted}>{t('ws.xlgstd.sample_note')}</span>
      </div>
      <View api={api} t={t} />
    </div>
  );
}
