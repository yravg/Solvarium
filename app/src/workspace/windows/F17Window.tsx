// F17 Resource master table and resource properties. The resources table of the plan on screen (Spider shot 38), a properties panel (type, calendar,
// decimal quantity, cost per hour per component, flags use in scheduling / peak / aggregate with their effect previewed, notify), resource centres with
// simple-sum limits and a histogram against the limit, and the sub-view tabs below (multi-resources, skills, periods, overtime, production open the
// window's own panes here, embedded). Data model and numbers: workspace/logic/resMaster.js, resModel.js, loading.js.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { askFirst } from '../../util/userPrefs.ts';
import { pressable } from '../logic/gridA11y.ts';
import * as RM from '../logic/resModel.js';
import * as MST from '../logic/resMaster.js';
import * as LD from '../logic/loading.js';
import { planContext, usageOf, bookingsOf, spiderOn } from '../logic/plan.js';
import { availabilityFn } from '../logic/periods.js';
import { runSpiderLevel } from '../../analysis/parity/spiderLevel.js';
import { levelAsync } from '../../analysis/parity/spiderDragPool.ts';
import { BIG } from '../logic/offPage.js';
import { parseXER } from '../../io/xer.js';
import { fmtDay } from '../../i18n/format.js';
import { tableToXlsx, tableToCsv } from '../logic/tableExport.ts';
import { download as saveFile, XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import { S, mono, useLive, Btn, Pill, Tabs, NumCell, TextCell, Check, Sel, n0, n1, n2, saveProject } from './c05ui.tsx';
import NotCalculated from './NotCalculated.tsx';
import F51Window from './F51Window.tsx';
import F57Window from './F57Window.tsx';
import { injectCss } from './injectCss.ts';
import type { WinWindowProps } from './winApi.ts';

injectCss('f17-resp', '.f17-body{display:flex;flex:1;min-height:0;gap:12px;padding:10px 14px}.f17-side{width:350px;flex-shrink:0;overflow:auto}.f17-centres-body{display:flex;flex:1;min-height:0;gap:12px;padding:10px 14px}.f17-centres-side{width:280px;flex-shrink:0}@container wspane (max-width:760px){.f17-body,.f17-centres-body{flex-direction:column;overflow:auto}.f17-side,.f17-centres-side{width:auto;flex:none;overflow:visible}}@media (max-width:640px){.f17-body,.f17-centres-body{flex-direction:column;overflow:auto}.f17-side,.f17-centres-side{width:auto;flex:none;overflow:visible}}');

const DAY: any = 86400000;
const COLW: any = { code: '52px', name: 'minmax(110px,1fr)', pool: '58px', type: '78px', flags: '52px', qty: '56px', cost: '88px', dur: '66px', workers: '64px', vol_rem: '84px', vol_act: '76px', days_act: '64px', start: '78px', finish: '78px', num_plan: '70px', num_fact: '70px', wl_avail: '96px', deficit: '84px' };
const NUMCOL: any = new Set(['qty', 'cost', 'dur', 'workers', 'vol_rem', 'vol_act', 'days_act', 'num_plan', 'num_fact', 'wl_avail', 'deficit']);
const TH: any = { whiteSpace: 'normal', lineHeight: 1.15, verticalAlign: 'bottom', padding: '6px 4px', fontSize: 9 };
const FILTERS: any = ['all', 'labour', 'nonlabour', 'nouse', 'nopeak'];

export default function F17Window({ api, props }: WinWindowProps) {
  const bump: any = useLive(api);
  const t: any = api.t, p: any = api.project(), app: any = api.app;
  const [tab, setTab] = React.useState((props && props.tab) || 'resources');
  const [filter, setFilter] = React.useState('all');
  const [q, setQ] = React.useState('');
  const prefs: any = React.useMemo(() => api.prefs('F17'), [api]);
  const [pool, setPool] = React.useState('');
  const [grouped, setGrouped] = React.useState(false);
  const [colsPick, setColsPick] = React.useState(() => prefs.get('cols', null)), [colsOpen, setColsOpen] = React.useState(false);
  const [sel, setSel] = React.useState((props && props.id) || null);
  React.useEffect(() => { if (props && props.tab) setTab(props.tab); if (props && props.id) setSel(props.id); }, [props]); // L-10: opened again with another target (a warning row): follow it
  const [which, setWhich] = React.useState<any>(null); // plan shown: null = the levelled plan when there is one
  const [msg, setMsg] = React.useState<any>(null);
  const pc: any = planContext(app);
  const R: any = React.useMemo(() => RM.readResources(p), [p]);
  const uP: any = usageOf(app, 'leveled') || usageOf(app, 'unleveled'); // the plan on screen prices the resource cost periods
  const A: any = React.useMemo(() => RM.readAssignments(p, { assigned: pc.assigned, plan: uP }), [p, pc.run, uP && uP.S]);
  const uL: any = usageOf(app, 'leveled'), uU: any = usageOf(app, 'unleveled');
  const planKey: any = which || (uL ? 'leveled' : 'unleveled'), plan: any = planKey === 'leveled' && uL ? uL : uU;
  const day0: any = (plan && plan.day0) || 0, df: any = (d: any) => (d == null ? '—' : fmtDay(day0 + d * DAY));
  const table: any = React.useMemo(() => (plan ? MST.resourceTable(p, A, plan) : []), [p, A, plan && plan.usage]);
  const row: any = table.find((r: any) => r.id === sel) || null;
  const cur: any = p.currency || '';
  const counts: any = { all: table.length, labour: table.filter((r: any) => r.type === 'labour').length, nonlabour: table.filter((r: any) => r.type !== 'labour').length, nouse: table.filter((r: any) => !r.flags.use).length, nopeak: table.filter((r: any) => !r.flags.peak).length };
  const shown: any = MST.filterResourceTable(table, ({ filter, pool, q } as any));
  const cols: any = MST.visibleColumns(colsPick), COLS: any = cols.map((k: any) => (COLW as any)[k]).join(' ');
  const pools: any = MST.poolsOf(table), groups: any = grouped ? MST.groupByPool(shown) : null;
  const pickCols: any = (list: any) => { setColsPick(list); prefs.set('cols', list); };
  const toggleCol: any = (k: any) => pickCols(MST.visibleColumns(cols.includes(k) ? cols.filter((x: any) => x !== k) : [...cols, k]));
  const exportTable: any = (kind: any) => {
    const tb: any = MST.tableForExport(shown, cols, (k: any) => t('ws.f17.col_' + k), df), stamp: any = t('ws.f17.title') + ' ' + (planKey === 'leveled' ? t('ws.f17.plan_lev') : t('ws.f17.plan_unlev'));
    if (kind === 'xlsx') saveFile('resources.xlsx', tableToXlsx(tb, { stamp }), XLSX_MIME); else saveFile('resources.csv', tableToCsv(tb, { stamp }), 'text/csv');
    setMsg({ tone: 'ok', text: t('ws.f17.exported', { n: shown.length, c: tb.cols.length }) });
  };
  const tot: any = shown.reduce((a: any, r: any) => ({ qty: a.qty + r.qty, cost: a.cost + r.cost, dur: a.dur + r.durHours, vol: a.vol + r.volRemaining, act: a.act + r.volActual }), { qty: 0, cost: 0, dur: 0, vol: 0, act: 0 });
  const first: any = Math.min(...shown.map((r: any) => r.start ?? Infinity)), last: any = Math.max(...shown.map((r: any) => r.finish ?? -Infinity));

  const cell: any = (k: any, r: any) => {
    switch (k) {
      case 'code': return <span key={k} style={{ ...S.td, fontFamily: mono, fontWeight: 700 }}>{r.id}</span>;
      case 'name': return <span key={k} style={{ ...S.td, display: 'flex', gap: 6, alignItems: 'center' }}><span style={{ width: 9, height: 9, borderRadius: 2, background: r.color }} />{r.name}{r.pool && !cols.includes('pool') ? <Pill>{r.pool}</Pill> : null}</span>;
      case 'pool': return <span key={k} style={{ ...S.td, fontFamily: mono }} data-testid={'f17-pool-' + r.id}>{r.pool || '—'}</span>;
      case 'type': return <span key={k} style={S.td}>{r.type}</span>;
      case 'flags': return (
        <span key={k} style={{ ...S.td, fontFamily: mono, fontSize: 10, letterSpacing: '.1em' }} data-testid={'f17-flags-' + r.id}>
          {[['S', 'use'], ['P', 'peak'], ['A', 'aggregate']].map(([c, f]: any) => <span key={f} title={t('ws.f17.flag_' + f)} style={{ textDecoration: r.flags[f] ? 'none' : 'line-through', opacity: r.flags[f] ? 1 : .45, marginRight: 3 }} data-flag={f + (r.flags[f] ? '1' : '0')}>{c}</span>)}
        </span>);
      case 'qty': return <span key={k} style={{ ...S.td, ...S.num }}>{n2(r.qty)}</span>;
      case 'cost': return <span key={k} style={{ ...S.td, ...S.num }}>{n0(r.cost)}</span>;
      case 'dur': return <span key={k} style={{ ...S.td, ...S.num }} data-testid={'f17-dur-' + r.id}>{n0(r.durHours)}</span>;
      case 'workers': return <span key={k} style={{ ...S.td, ...S.num }} data-testid={'f17-workers-' + r.id}>{n0(r.workers)}</span>;
      case 'vol_rem': return <span key={k} style={{ ...S.td, ...S.num }} data-testid={'f17-vol-' + r.id}>{n0(r.volRemaining)} h</span>;
      case 'vol_act': return <span key={k} style={{ ...S.td, ...S.num }}>{n0(r.volActual)} h</span>;
      case 'days_act': return <span key={k} style={{ ...S.td, ...S.num }}>{n0(r.durDaysActual)}</span>;
      case 'num_plan': return <span key={k} style={{ ...S.td, ...S.num }}>{n2(r.numPlan)}</span>;
      case 'num_fact': return <span key={k} style={{ ...S.td, ...S.num }}>{r.numFact == null ? '—' : n2(r.numFact)}</span>;
      case 'wl_avail': return <span key={k} style={{ ...S.td, ...S.num }} data-testid={'f17-wlavail-' + r.id}>{r.workloadAvail == null ? '—' : n0(r.workloadAvail) + ' h'}</span>;
      case 'deficit': return <span key={k} style={{ ...S.td, ...S.num, color: r.deficit > 0 ? 'var(--bad-ink)' : undefined }} data-testid={'f17-deficit-' + r.id}>{r.deficit == null ? '—' : n2(r.deficit)}</span>;
      case 'start': return <span key={k} style={{ ...S.td, ...S.num }}>{df(r.start)}</span>;
      default: return <span key={k} style={{ ...S.td, ...S.num }}>{df(r.finish)}</span>;
    }
  };
  const totCell: any = (k: any, i: any) => (k === 'code' ? t('ws.f17.total') : k === 'qty' ? n2(tot.qty) : k === 'cost' ? cur + n0(tot.cost) : k === 'vol_rem' ? n0(tot.vol) + ' h' : k === 'vol_act' ? n0(tot.act) + ' h'
    : k === 'start' ? (isFinite(first) ? df(first) : '—') : k === 'finish' ? (isFinite(last) ? df(last) : '—') : '');
  const subs: any = [
    { id: 'resources', label: t('ws.f17.sub_resources'), count: table.length }, { id: 'multi', label: t('ws.f17.sub_multi') }, { id: 'skills', label: t('ws.f17.sub_skills') },
    { id: 'centres', label: t('ws.f17.sub_centres'), count: MST.readCentres(p).length }, { id: 'periods', label: t('ws.f17.sub_periods') }, { id: 'overtime', label: t('ws.f17.sub_overtime') }, { id: 'production', label: t('ws.f17.sub_production') },
  ];
  // every sub-view opens here, in this window: F51 panes for multi/skills, F57 panes for periods/overtime/production
  const goSub: any = (id: any) => setTab(id);
  const EMB51: any = { multi: 'crews', skills: 'skills' }, EMB57: any = { periods: 'avail', overtime: 'overtime', production: 'production' };
  const apply: any = (rid: any, patch: any, label: any) => {
    const r: any = MST.setResource(api.project(), rid, patch);
    if (r.error) { setMsg({ tone: 'bad', text: t('ws.f17.err_' + r.error) }); return false; }
    const hadAirl: any = !!app.leveled && !(app.spiderRunOf && app.spiderRunOf(app.leveled));
    const res: any = saveProject(api, api.project(), r.project, label || t('ws.f17.edit_label'));
    bump();
    if (res && res.ok === false) { setMsg({ tone: 'bad', text: res.error || t('ws.f17.err_commit') }); return false; }
    setMsg(null); return { hadAirl };
  };

  return (
    <div style={S.root} data-testid="f17-root">
      <div style={S.bar}>
        <span style={S.title}>{t('ws.f17.title')}</span>
        <span style={S.sub}>{t('ws.f17.sub', { n: R.length, c: MST.readCentres(p).length })}</span>
        <span style={{ flex: 1 }} />
        <Btn onClick={() => api.open('F213', { tab: 'rates', id: sel })} testid="f17-open-f213">5-Tier Rates & Roles (F213) ↗</Btn>
        <Btn disabled={!sel} onClick={() => api.open('F104', { kind: 'res', ids: [sel] })} testid="f17-props">{t('ws.pr.g_props')}</Btn>
        {plan ? <Seg value={planKey} onChange={setWhich} items={[{ id: 'unleveled', label: t('ws.f17.plan_unlev') }, { id: 'leveled', label: t('ws.f17.plan_lev'), disabled: !uL }]} /> : null}
      </div>
      <div style={{ ...S.bar, padding: '5px 14px' }}><Tabs items={subs} value={tab} onChange={goSub} testid="f17-sub" /></div>
      {msg ? <div style={{ ...(msg.tone === 'bad' ? S.bad : msg.tone === 'ok' ? S.good : S.warn), margin: '8px 14px 0' }} data-testid="f17-msg">{msg.text}</div> : null}
      {tab === 'resources' && !plan ? <NotCalculated api={api} /> : null}
      {tab === 'resources' && plan ? (
        <div className="f17-body">
          <div style={{ ...S.card, flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', gap: 6, padding: '8px 10px', alignItems: 'center', flexWrap: 'wrap', borderBottom: '1px solid var(--line)' }}>
              {FILTERS.map((f: any) => <button key={f} type="button" onClick={() => setFilter(f)} data-testid={'f17-filter-' + f} style={{ font: 'inherit', fontSize: 11.5, padding: '2px 10px', borderRadius: 12, border: '1px solid ' + (filter === f ? 'var(--accent)' : 'var(--line-2)'), background: filter === f ? 'var(--accent-soft)' : 'transparent', color: 'var(--text)', cursor: 'pointer' }}>{t('ws.f17.filter_' + f)} <b style={{ fontFamily: mono, fontSize: 10.5 }}>{counts[f]}</b></button>)}
              <input value={q} onChange={(e: any) => setQ(e.target.value)} placeholder={t('ws.f17.search')} data-testid="f17-search" style={{ ...S.input, width: 150 }} />
              <Sel value={pool} onChange={setPool} width={118} testid="f17-pool" title={t('ws.f17.pool_filter')} options={[{ value: '', label: t('ws.f17.pool_all') }, ...pools.map((x: any) => ({ value: x.pool || MST.POOL_NONE, label: (x.pool || t('ws.f17.pool_none')) + ' (' + x.n + ')' }))]} />
              <label style={{ fontSize: 11.5, display: 'flex', gap: 4, alignItems: 'center', cursor: 'pointer' }}><input type="checkbox" checked={grouped} onChange={(e: any) => setGrouped(e.target.checked)} data-testid="f17-group" />{t('ws.f17.group_pool')}</label>
              <span style={{ flex: 1 }} />
              <span style={{ position: 'relative' }}>
                <Btn onClick={() => setColsOpen((o: any) => !o)} testid="f17-cols">{t('ws.f17.columns')} {cols.length}/{MST.TABLE_COLUMNS.length + MST.EXTRA_COLUMNS.length}</Btn>
                {colsOpen ? <div style={{ position: 'absolute', right: 0, top: '100%', zIndex: 6, background: 'var(--card)', border: '1px solid var(--line-2)', borderRadius: 6, padding: 8, minWidth: 190, boxShadow: '0 4px 14px rgba(0,0,0,.12)' }} data-testid="f17-cols-menu">
                  {MST.ALL_COLUMNS.map((k: any) => <label key={k} style={{ display: 'flex', gap: 6, fontSize: 11.5, padding: '2px 0', opacity: k === 'code' || k === 'name' ? .6 : 1 }}><input type="checkbox" checked={cols.includes(k)} disabled={k === 'code' || k === 'name'} onChange={() => toggleCol(k)} data-testid={'f17-col-' + k} />{t('ws.f17.col_' + k)}</label>)}
                  <button type="button" onClick={() => pickCols(null)} data-testid="f17-cols-reset" style={{ font: 'inherit', fontSize: 11, marginTop: 4, border: 'none', background: 'transparent', color: 'var(--accent)', cursor: 'pointer', padding: 0 }}>{t('ws.f17.cols_reset')}</button>
                </div> : null}
              </span>
              <Btn onClick={() => exportTable('xlsx')} testid="f17-xlsx">Excel</Btn>
              <Btn onClick={() => exportTable('csv')} testid="f17-csv">CSV</Btn>
              <AddResource t={t} p={p} onAdd={(v: any) => { const r = MST.addResource(api.project(), v); if (r.error) return setMsg({ tone: 'bad', text: t('ws.f17.err_' + r.error) }); saveProject(api, api.project(), r.project, t('ws.f17.add_label')); bump(); setSel(v.id); setMsg(null); }} />
            </div>
            <div style={{ overflow: 'auto', flex: 1 }} data-testid="f17-table">
              <div style={{ display: 'grid', gridTemplateColumns: COLS, position: 'sticky', top: 0, background: 'var(--card)', zIndex: 2, borderBottom: '1px solid var(--line)' }}>
                {cols.map((k: any) => <span key={k} style={{ ...S.th, ...TH, textAlign: NUMCOL.has(k) ? 'right' : 'left' }} title={t('ws.f17.col_' + k + '_tip')}>{t('ws.f17.col_' + k)}</span>)}
              </div>
              {(groups || [{ pool: null, rows: shown }]).map((g: any) => (
                <React.Fragment key={g.pool == null ? 'all' : 'g:' + g.pool}>
                  {g.pool == null ? null : <div style={{ display: 'flex', gap: 10, padding: '4px 8px', background: 'var(--track)', fontSize: 11, fontWeight: 700, borderTop: '1px solid var(--line)' }} data-testid={'f17-group-' + (g.pool || 'none')}>
                    <span>{g.pool || t('ws.f17.pool_none')}</span><span style={{ fontWeight: 400, color: 'var(--muted)' }}>{g.rows.length}</span><span style={{ flex: 1 }} /><span style={{ fontFamily: mono }} data-testid={'f17-group-cost-' + (g.pool || 'none')}>{cur}{n0(g.cost)}</span></div>}
                  {g.rows.map((r: any) => (
                    <div key={r.id} {...pressable(() => setSel(r.id))} data-testid={'f17-row-' + r.id} data-sel={sel === r.id ? '1' : undefined} style={{ display: 'grid', gridTemplateColumns: COLS, alignItems: 'center', borderTop: '1px solid var(--track)', cursor: 'pointer', background: sel === r.id ? 'var(--accent-soft)' : 'transparent' }}>
                      {cols.map((k: any) => cell(k, r))}
                    </div>
                  ))}
                </React.Fragment>
              ))}
              <div style={{ display: 'grid', gridTemplateColumns: COLS, alignItems: 'center', borderTop: '2px solid var(--line-2)', fontWeight: 700 }} data-testid="f17-total">
                {cols.map((k: any, i: any) => <span key={k} style={k === 'code' ? S.td : { ...S.td, ...(NUMCOL.has(k) || k === 'start' || k === 'finish' ? S.num : {}) }} data-testid={k === 'cost' ? 'f17-total-cost' : undefined}>{totCell(k, i)}</span>)}
              </div>
            </div>
            <div style={{ padding: '6px 10px', borderTop: '1px solid var(--line)', color: 'var(--muted)', fontSize: 11 }}>{t('ws.f17.legend')}</div>
          </div>
          <div className="f17-side">
            {row ? <Properties key={row.id} api={api} p={p} t={t} r={R.find((x: any) => x.id === row.id)} row={row} plan={uU} apply={apply} setMsg={setMsg} bump={bump} app={app} cur={cur} onRemoved={() => setSel(null)} /> : <div style={{ ...S.card, padding: 12, color: 'var(--muted)' }} data-testid="f17-pick">{t('ws.f17.pick')}</div>}
          </div>
        </div>
      ) : null}
      {tab === 'centres' ? <Centres {...{ api, p, t, R, A, bk: bookingsOf(A.rows), plan, uU, uL, bump, setMsg, df, day0, app }} /> : null}
      {((EMB51 as any)[tab] || (EMB57 as any)[tab]) ? (
        <div data-testid="f17-embedded" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          {(EMB51 as any)[tab] ? <F51Window api={api} props={{ tab: (EMB51 as any)[tab], embedded: true, id: sel }} /> : null}
          {(EMB57 as any)[tab] ? <F57Window api={api} props={{ tab: (EMB57 as any)[tab], embedded: true, id: sel }} /> : null}
        </div>
      ) : null}
    </div>
  );
}

function Seg({ value, onChange, items }: any) {
  return (
    <span style={{ display: 'inline-flex', border: '1px solid var(--line-2)', borderRadius: 8, overflow: 'hidden' }} data-testid="f17-plan">
      {items.map((it: any) => <button key={it.id} type="button" disabled={it.disabled} data-testid={'f17-plan-' + it.id} onClick={() => onChange(it.id)} style={{ font: 'inherit', fontSize: 11.5, fontWeight: 600, padding: '3px 9px', border: 0, borderRight: '1px solid var(--line-2)', background: value === it.id ? 'var(--accent-soft)' : 'transparent', color: it.disabled ? 'var(--dim)' : 'var(--text)', cursor: it.disabled ? 'default' : 'pointer' }}>{it.label}</button>)}
    </span>
  );
}

function AddResource({ t, p, onAdd }: any) {
  const [open, setOpen] = React.useState(false), [id, setId] = React.useState(''), [name, setName] = React.useState(''), [cap, setCap] = React.useState('1'), [rate, setRate] = React.useState('0'), [otRate, setOtRate] = React.useState('0'), [type, setType] = React.useState('labour'), [calendar, setCalendar] = React.useState('');
  const src: any = RM.srcOf(p), cals: any = src ? (src.calendars || []).map((c: any) => ({ value: String(c.Code), label: String(c.Name || c.Code) })) : Object.values(p.calendars || {}).map((c: any) => ({ value: c.id, label: c.name || c.id }));
  if (!open) return <Btn onClick={() => setOpen(true)} testid="f17-add">{t('ws.f17.add')}</Btn>;
  const go: any = () => { onAdd({ id, name, cap: parseFloat(cap.replace(',', '.')), perHour: parseFloat(rate.replace(',', '.')) || 0, overtimeRate: parseFloat(otRate.replace(',', '.')) || 0, type, calendar }); setOpen(false); setId(''); setName(''); setOtRate('0'); setType('labour'); setCalendar(''); };
  return (
    <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }} data-testid="f17-add-form">
      <input value={id} onChange={(e: any) => setId(e.target.value)} placeholder={t('ws.f17.f_code')} data-testid="f17-add-code" style={{ ...S.input, width: 62 }} />
      <input value={name} onChange={(e: any) => setName(e.target.value)} placeholder={t('ws.f17.f_name')} data-testid="f17-add-name" style={{ ...S.input, width: 112 }} />
      <Sel value={type} onChange={setType} width={96} testid="f17-add-type" options={[{ value: 'labour', label: t('ws.f17.type_labour') }, { value: 'nonlabour', label: t('ws.f17.type_nonlabour') }, { value: 'material', label: t('ws.f17.type_material') }]} />
      <input value={cap} onChange={(e: any) => setCap(e.target.value)} title={t('ws.f17.f_qty')} placeholder="Cap" data-testid="f17-add-qty" style={{ ...S.input, ...S.num, width: 44 }} />
      <input value={rate} onChange={(e: any) => setRate(e.target.value)} title={t('ws.f17.f_perhour')} placeholder="Std/h" data-testid="f17-add-rate" style={{ ...S.input, ...S.num, width: 52 }} />
      <input value={otRate} onChange={(e: any) => setOtRate(e.target.value)} title="Overtime rate per hour" placeholder="OT/h" data-testid="f17-add-ot-rate" style={{ ...S.input, ...S.num, width: 52 }} />
      <Sel value={calendar} onChange={setCalendar} width={104} testid="f17-add-cal" options={[{ value: '', label: t('ws.f17.cal_none') }, ...cals]} />
      <Btn kind="primary" onClick={go} testid="f17-add-go">{t('ws.f17.add_go')}</Btn><Btn onClick={() => setOpen(false)}>{t('ws.f17.cancel')}</Btn>
    </span>
  );
}

function Properties({ api, p, t, r, row, plan, apply, setMsg, bump, app, cur, onRemoved }: any) {
  const mkDraft: any = (x: any) => ({ name: x.name, cap: String(x.cap), calendar: x.calendar, type: x.type, pool: x.pool, use: x.use, peak: x.peak, aggregate: x.aggregate, notify: x.notify, email: x.email, overtimeRate: x.overtimeRate ? String(x.overtimeRate) : '', costs: x.costs.map((c: any) => ({ ...c })) });
  const [d, setD] = React.useState(() => mkDraft(r));
  React.useEffect(() => { setD(mkDraft(r)); }, [r.id, r.name, r.cap, r.calendar, r.type, r.overtimeRate, r.rate]);
  const src: any = RM.srcOf(p), cals: any = src ? (src.calendars || []).map((c: any) => ({ value: String(c.Code), label: String(c.Name || c.Code) })) : Object.values(p.calendars || {}).map((c: any) => ({ value: c.id, label: c.name || c.id }));
  const set: any = (k: any, v: any) => setD((x: any) => ({ ...x, [k]: v }));
  const capN: any = parseFloat(String(d.cap).replace(',', '.'));
  const otN: any = d.overtimeRate === '' ? 0 : parseFloat(String(d.overtimeRate).replace(',', '.'));
  const patch: any = {};
  if (d.name !== r.name) patch.name = d.name;
  if (Number.isFinite(capN) && capN !== r.cap) patch.cap = capN; else if (!Number.isFinite(capN)) patch.cap = NaN;
  if (d.calendar !== r.calendar) patch.calendar = d.calendar;
  if (Number.isFinite(otN) && otN !== (r.overtimeRate || 0)) patch.overtimeRate = otN; else if (!Number.isFinite(otN)) patch.overtimeRate = NaN;
  for (const k of ['type', 'pool', 'use', 'peak', 'aggregate', 'notify', 'email']) if (d[k] !== r[k]) patch[k] = d[k];
  if (JSON.stringify(d.costs) !== JSON.stringify(r.costs)) patch.costs = d.costs.map((c: any) => ({ comp: c.comp, perHour: +c.perHour }));
  const dirty: any = Object.keys(patch).length > 0;
  // Basis: where the number comes from. A value equal to the saved one is the rate the resource already had (per day = per hour x hours); zero is not set; an edit is new
  const basisOf: any = (c: any, i: any) => { const was = r.costs[i], v = +c.perHour || 0; if (was && was.comp === c.comp && (+was.perHour || 0) === v) return v > 0 ? t('ws.f17.basis_existing', { d: n2(v * hpd) }) : t('ws.f17.basis_unset'); return v > 0 ? t('ws.f17.basis_edited') : t('ws.f17.basis_unset'); };
  const hpd: any = RM.hoursPerDay(p, d.calendar || p.defaultCal), perHour: any = d.costs.reduce((s: any, c: any) => s + (+c.perHour || 0), 0);
  // effect previews (computed on a copy; nothing is written)
  // NFR-003: the "Use in scheduling" preview levels the project twice; from BIG activities both runs go to Spider workers (levelAsync) and the
  // line lands when they arrive (useFx); an answer for a project that changed meanwhile is dropped. Under BIG it is made at once, as before.
  const big: any = !!src && p.activities.length >= BIG, wantUse: any = d.use !== r.use && !d.use;
  const prev: any = (flag: any) => (plan ? MST.flagPreview(p, r.id, flag, plan, { runLevel: (src ? (pr: any) => (big ? levelAsync(pr, {}) : runSpiderLevel(pr, {})) : null) as any }) : null);
  const [useFx, setUseFx] = React.useState<any>(null);
  React.useEffect(() => {
    if (!big || !wantUse) return undefined;
    let live: any = true; setUseFx(null);
    const e: any = prev('use');
    Promise.resolve(e && e.levelled).then((l: any) => { if (live) setUseFx({ cost: e ? e.cost : 0, levelled: l }); }, () => { if (live) setUseFx({ cost: e ? e.cost : 0, levelled: null }); });
    return () => { live = false; };
  }, [big, wantUse, p, r.id, !!plan]); // the 'use' line reads only the project (two levellings and the cost), not the plan shown
  const effects: any = [];
  if (d.peak !== r.peak && !d.peak) { const e = prev('peak'); if (e) effects.push({ k: 'peak', text: t('ws.f17.fx_peak', { name: r.id, a: e.before, b: e.after, n: e.left, cost: cur + n0(e.cost) }) }); }
  if (d.aggregate !== r.aggregate && !d.aggregate) { const e = prev('aggregate'); if (e && e.centres.length) effects.push({ k: 'agg', text: e.centres.map((c: any) => t('ws.f17.fx_agg', { name: c.name, a: n1(c.before), b: n1(c.after) })).join(' ') }); else effects.push({ k: 'agg', text: t('ws.f17.fx_agg_none') }); }
  if (wantUse) { const e = big ? useFx : prev('use'); if (big && !e) effects.push({ k: 'use', text: t('ws.f17.fx_use_wait', { n: p.activities.length }) }); else effects.push({ k: 'use', text: e && e.levelled ? t('ws.f17.fx_use', { a: n1(e.levelled.before), b: n1(e.levelled.after), cost: cur + n0(e.cost) }) : t('ws.f17.fx_use_day', { cost: cur + n0(e ? e.cost : 0) }) }); }
  const save: any = () => {
    const x: any = apply(r.id, patch, t('ws.f17.edit_label'));
    if (x) { setD((s: any) => ({ ...s })); }
  };
  const saveRelevel: any = () => { const x = apply(r.id, patch, t('ws.f17.edit_label')); if (x && x.hadAirl && !(app.leveled)) { app.runLevel(false); bump(); } };
  const remove: any = async () => {
    const x: any = MST.removeResource(api.project(), r.id);
    if (x.error === 'in-use') { if (!(await askFirst('warnUsed', true, t('ws.f17.remove_confirm', { n: x.n }), { title: t('ws.f17.remove'), confirmLabel: t('ws.f17.remove'), tone: 'danger', testid: 'f17-remove-res' }))) return; const y = MST.removeResource(api.project(), r.id, { withAssignments: true }); saveProject(api, api.project(), y.project, t('ws.f17.remove_label')); bump(); onRemoved(); return; }
    if (x.error) return setMsg({ tone: 'bad', text: t('ws.f17.err_' + x.error) });
    saveProject(api, api.project(), x.project, t('ws.f17.remove_label')); bump(); onRemoved();
  };
  const field: any = (lab: any, node: any, tip: any) => <label style={{ display: 'grid', gridTemplateColumns: '108px 1fr', alignItems: 'center', gap: 6, fontSize: 12 }} title={tip}><span style={{ color: 'var(--muted)' }}>{lab}</span>{node}</label>;
  const flag: any = (k: any, lab: any, desc: any) => (
    <div style={{ borderTop: '1px solid var(--line)', paddingTop: 6 }}>
      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontWeight: 600, fontSize: 12 }}><Check checked={d[k]} onChange={(v: any) => set(k, v)} testid={'f17-flag-' + k} />{lab}</label>
      <div style={{ color: 'var(--muted)', fontSize: 11, marginLeft: 22 }}>{desc}</div>
    </div>
  );
  return (
    <div style={{ ...S.card, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="f17-props">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span style={S.lbl}>{t('ws.f17.props')}</span><b style={{ fontFamily: mono }}>{r.id}</b><span style={{ flex: 1 }} /><Btn onClick={remove} testid="f17-remove" title={t('ws.f17.remove')}>{t('ws.f17.remove')}</Btn></div>
      {field(t('ws.f17.f_code'), <b style={{ fontFamily: mono }}>{r.id}</b>)}
      {field(t('ws.f17.f_name'), <input value={d.name} onChange={(e: any) => set('name', e.target.value)} data-testid="f17-f-name" style={S.input} />)}
      {field(t('ws.f17.f_type'), <Sel value={d.type} onChange={(v: any) => set('type', v)} testid="f17-f-type" options={[{ value: 'labour', label: t('ws.f17.type_labour') }, { value: 'nonlabour', label: t('ws.f17.type_nonlabour') }, { value: 'material', label: t('ws.f17.type_material') }]} />)}
      {field(t('ws.f17.f_pool'), <input value={d.pool} onChange={(e: any) => set('pool', e.target.value.toUpperCase())} placeholder="MO / MAQ / EQP / SRV" data-testid="f17-f-pool" style={{ ...S.input, width: 150 }} />, t('ws.f17.f_pool_tip'))}
      {field(t('ws.f17.f_calendar'), <Sel value={d.calendar} onChange={(v: any) => set('calendar', v)} testid="f17-f-calendar" options={[{ value: '', label: t('ws.f17.cal_none') }, ...cals]} />, src ? t('ws.f17.cal_tip_spider') : t('ws.f17.cal_tip_day'))}
      {!src ? <div style={{ ...S.sub, marginLeft: 114 }}>{t('ws.f17.cal_tip_day')}</div> : null}
      {field(t('ws.f17.f_qty'), <input value={d.cap} onChange={(e: any) => set('cap', e.target.value)} data-testid="f17-f-qty" style={{ ...S.input, ...S.num, width: 90 }} aria-invalid={!Number.isFinite(capN) ? 'true' : undefined} />, src ? t('ws.f17.qty_tip_spider') : t('ws.f17.qty_tip_day'))}
      <div style={{ ...S.sub, marginLeft: 114 }}>{src ? t('ws.f17.qty_tip_spider') : t('ws.f17.qty_tip_day')}</div>
      <div style={{ borderTop: '1px solid var(--line)', paddingTop: 6 }}>
        <div style={S.lbl}>{t('ws.f17.costs')}</div>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead><tr><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f17.cost_comp')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f17.cost_hour')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f17.cost_day', { h: n1(hpd) })}</th><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f17.cost_basis')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>
            {d.costs.map((c: any, i: any) => (
              <tr key={i} data-testid={'f17-cost-' + i}>
                <td style={S.td}><input value={c.comp} onChange={(e: any) => set('costs', d.costs.map((x: any, j: any) => (j === i ? { ...x, comp: e.target.value } : x)))} style={{ ...S.input, width: 96 }} data-testid={'f17-cost-comp-' + i} /></td>
                <td style={{ ...S.td, ...S.num }}><input value={c.perHour} onChange={(e: any) => set('costs', d.costs.map((x: any, j: any) => (j === i ? { ...x, perHour: e.target.value.replace(',', '.') } : x)))} style={{ ...S.input, ...S.num, width: 64 }} data-testid={'f17-cost-hour-' + i} /></td>
                <td style={{ ...S.td, ...S.num, color: 'var(--muted)' }}>{n2((+c.perHour || 0) * hpd)}</td>
                <td style={{ ...S.td, fontSize: 10.5, color: 'var(--muted)' }} data-testid={'f17-cost-basis-' + i}>{basisOf(c, i)}</td>
                <td><button type="button" onClick={() => set('costs', d.costs.filter((_: any, j: any) => j !== i))} style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}>{'×'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <Btn onClick={() => set('costs', [...d.costs, { comp: t('ws.f17.cost_new'), perHour: 0 }])} testid="f17-cost-add">{t('ws.f17.cost_add')}</Btn>
        <span style={{ ...S.sub, marginLeft: 8 }} data-testid="f17-cost-sum">{t('ws.f17.cost_sum', { h: n2(perHour), d: n2(perHour * hpd), cur })}</span>
        <div style={{ marginTop: 6 }}>{field('Overtime / h', <input value={d.overtimeRate} onChange={(e: any) => set('overtimeRate', e.target.value.replace(',', '.'))} placeholder="0" data-testid="f17-f-ot-rate" style={{ ...S.input, ...S.num, width: 90 }} aria-invalid={!Number.isFinite(otN) ? 'true' : undefined} />, 'Overtime hourly cost rate')}</div>
      </div>
      {flag('use', t('ws.f17.flag_use_t'), t('ws.f17.flag_use_d'))}
      {flag('peak', t('ws.f17.flag_peak_t'), t('ws.f17.flag_peak_d'))}
      {flag('aggregate', t('ws.f17.flag_agg_t'), t('ws.f17.flag_agg_d'))}
      {effects.map((e: any) => <div key={e.k} style={S.warn} data-testid={'f17-fx-' + e.k}>{e.text}</div>)}
      {field(t('ws.f17.f_notify'), <input value={d.notify} onChange={(e: any) => set('notify', e.target.value)} data-testid="f17-f-notify" style={S.input} />)}
      {field(t('ws.f17.f_email'), <input value={d.email} onChange={(e: any) => set('email', e.target.value)} data-testid="f17-f-email" style={S.input} />)}
      <div style={S.sub}>{t('ws.f17.notify_tip')}</div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <Btn kind="primary" disabled={!dirty} onClick={save} testid="f17-apply">{t('ws.f17.apply')}</Btn>
        <Btn disabled={!dirty} onClick={saveRelevel} testid="f17-apply-level">{t('ws.f17.apply_level')}</Btn>
        <Btn disabled={!dirty} onClick={() => setD(mkDraft(r))} testid="f17-cancel">{t('ws.f17.cancel')}</Btn>
      </div>
    </div>
  );
}

function Centres({ api, p, t, R, A, bk, plan, uU, uL, bump, setMsg, df, day0, app }: any) {
  const centres: any = MST.readCentres(p);
  const [sel, setSel] = React.useState(centres[0] ? centres[0].id : null);
  const c: any = centres.find((x: any) => x.id === sel) || null;
  const [d, setD] = React.useState<any>(null);
  React.useEffect(() => { if (c) setD({ id: c.id, name: c.name, limit: c.limit == null ? '' : String(c.limit), simpleSum: !!c.simpleSum, members: [...c.members] }); }, [sel, p]);
  const avail: any = availabilityFn(p, day0);
  const mk: any = (u: any) => (u ? LD.loadingModel({ project: p, resources: R, usage: u.usage, S: u.S, F: u.F, makespan: u.makespan, bookings: bk, day0: u.day0, avail }) : null);
  const mU: any = mk(uU), mL: any = mk(uL);
  const cu: any = mU && c ? MST.centreModel(p, mU).find((x: any) => x.id === c.id) : null, cl: any = mL && c ? MST.centreModel(p, mL).find((x: any) => x.id === c.id) : null;
  const save: any = (rec: any) => { const r = MST.setCentre(api.project(), rec); if (r.error) return setMsg({ tone: 'bad', text: t('ws.f17.cerr_' + r.error) }); saveProject(api, api.project(), r.project, t('ws.f17.centre_label')); bump(); setSel(rec.id); setMsg(null); };
  const xer: any = app && app._custom && app._custom.xer, groups: any = React.useMemo(() => { if (!xer) return null; try { return MST.centresFromXer(p, parseXER(xer).tables); } catch { return null; } }, [xer, p]);
  const importCodes: any = () => { let proj = api.project(); for (const g of groups) { const r = MST.setCentre(proj, { id: g.id, name: g.name, members: g.members, source: 'p6:' + g.type }); if (!r.error) proj = r.project; } saveProject(api, api.project(), proj, t('ws.f17.centre_import_label')); bump(); };
  const hist: any = (m: any) => {
    if (!m) return null;
    const w: any = Math.max(300, (m.series.length) * 5), h: any = 90, vmax: any = Math.max(1, m.peak, m.limit || 0), sc: any = (h - 6) / vmax;
    return (
      <svg width={w} height={h} style={{ display: 'block' }}>
        {Array.from(m.series).map((v: any, i: any) => (v > 0 ? <rect key={i} x={i * 5} y={h - v * sc} width={4} height={v * sc} fill={m.limit != null && v > m.limit + 1e-9 ? '#C2410C' : '#7D5BA6'} opacity={0.75} /> : null))}
        {m.limit != null ? <line x1={0} x2={w} y1={h - m.limit * sc} y2={h - m.limit * sc} stroke="var(--ink)" strokeDasharray="4 3" /> : null}
      </svg>
    );
  };
  return (
    <div className="f17-centres-body" data-testid="f17-centres">
      <div className="f17-centres-side" style={{ ...S.card, padding: 10, display: 'flex', flexDirection: 'column', gap: 6, overflow: 'auto' }}>
        <div style={S.lbl}>{t('ws.f17.centres')}</div>
        {centres.map((x: any) => <button key={x.id} type="button" onClick={() => setSel(x.id)} data-testid={'f17-centre-' + x.id} style={{ textAlign: 'left', font: 'inherit', border: '1px solid ' + (sel === x.id ? 'var(--accent)' : 'var(--line)'), background: sel === x.id ? 'var(--accent-soft)' : 'transparent', borderRadius: 7, padding: '6px 9px', cursor: 'pointer', color: 'var(--text)' }}><b>{x.name}</b> <span style={{ color: 'var(--muted)', fontFamily: mono, fontSize: 10.5 }}>{x.members.join('+')}{x.limit != null ? ' · ' + t('ws.f17.limit') + ' ' + x.limit : ''}</span>{x.source ? <Pill>{x.source.replace('p6:', 'P6 ')}</Pill> : null}</button>)}
        <Btn onClick={() => { setSel(null); setD({ id: '', name: '', limit: '', simpleSum: false, members: [] }); }} testid="f17-centre-new">{t('ws.f17.centre_new')}</Btn>
        <div style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
          <div style={S.lbl}>{t('ws.f17.p6codes')}</div>
          {groups && groups.length ? <><div style={S.sub}>{t('ws.f17.p6codes_found', { n: groups.length })}</div><div style={{ fontFamily: mono, fontSize: 11 }}>{groups.map((g: any) => g.type + ' / ' + g.value + ' = ' + g.members.join(' ')).map((s2: any, i: any) => <div key={i}>{s2}</div>)}</div><Btn kind="primary" onClick={importCodes} testid="f17-centre-import">{t('ws.f17.p6codes_import')}</Btn></> : <div style={S.sub} data-testid="f17-p6-none">{t('ws.f17.p6codes_none')}</div>}
        </div>
      </div>
      <div style={{ ...S.card, flex: 1, minWidth: 0, padding: 12, display: 'flex', flexDirection: 'column', gap: 8, overflow: 'auto' }}>
        {d ? <>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={S.sub}>{t('ws.f17.f_code')} <input value={d.id} disabled={!!c} onChange={(e: any) => setD({ ...d, id: e.target.value })} data-testid="f17-centre-code" style={{ ...S.input, width: 80 }} /></label>
            <label style={S.sub}>{t('ws.f17.f_name')} <input value={d.name} onChange={(e: any) => setD({ ...d, name: e.target.value })} data-testid="f17-centre-name" style={{ ...S.input, width: 200 }} /></label>
            <label style={S.sub}>{t('ws.f17.limit')} <input value={d.limit} onChange={(e: any) => setD({ ...d, limit: e.target.value.replace(',', '.') })} data-testid="f17-centre-limit" style={{ ...S.input, ...S.num, width: 60 }} /></label>
            <label style={S.sub}><input type="checkbox" checked={!!d.simpleSum} onChange={(e: any) => setD({ ...d, simpleSum: e.target.checked })} data-testid="f17-centre-simple" /> {t('ws.f17.simple_sum')}</label>
            <Pill>{t('ws.f17.simple_sum')}</Pill>
          </div>
          <table style={{ borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr><th style={S.th} /><th style={{ ...S.th, textAlign: 'left' }}>{t('ws.f17.member')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f17.f_qty')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f17.peak_cpm')}</th></tr></thead>
            <tbody>{R.map((r: any) => { const on = d.members.includes(r.id), mr = mU && mU.res.find((x: any) => x.id === r.id); return (
              <tr key={r.id} data-testid={'f17-member-' + r.id}><td style={S.td}><Check checked={on} onChange={(v: any) => setD({ ...d, members: v ? [...d.members, r.id] : d.members.filter((x: any) => x !== r.id) })} testid={'f17-member-chk-' + r.id} /></td><td style={S.td}><b style={{ fontFamily: mono }}>{r.id}</b> {r.name}{r.aggregate ? '' : <Pill title={t('ws.f17.flag_aggregate')}>{t('ws.f17.agg_off')}</Pill>}</td><td style={{ ...S.td, ...S.num }}>{n2(r.cap)}</td><td style={{ ...S.td, ...S.num }}>{mr ? n1(mr.peak) : '—'}</td></tr>); })}</tbody>
          </table>
          <div style={{ display: 'flex', gap: 6 }}>
            <Btn kind="primary" onClick={() => save({ id: d.id, name: d.name, members: d.members, limit: d.limit === '' ? null : parseFloat(d.limit), simpleSum: !!d.simpleSum, source: c && c.source })} testid="f17-centre-save">{t('ws.f17.centre_save')}</Btn>
            {c ? <Btn onClick={() => { const r = MST.removeCentre(api.project(), c.id); saveProject(api, api.project(), r.project, t('ws.f17.centre_label')); bump(); setSel(null); setD(null); }} testid="f17-centre-remove">{t('ws.f17.remove')}</Btn> : null}
          </div>
          {c && cu ? (
            <div data-testid="f17-centre-hist">
              <div style={S.lbl}>{t('ws.f17.centre_hist')}</div>
              <div style={{ overflowX: 'auto' }}>{hist(cu)}</div>
              <div style={{ fontFamily: mono, fontSize: 11.5, marginTop: 4 }} data-testid="f17-centre-sum">{t('ws.f17.centre_sum', { peak: n1(cu.peak), limit: cu.limit == null ? '—' : n1(cu.limit), over: cu.over })}{cl ? ' · ' + t('ws.f17.centre_after', { peak: n1(cl.peak), over: cl.over }) : ''}</div>
              <div style={S.sub}>{t('ws.f17.centre_note')}</div>
            </div>
          ) : null}
        </> : <div style={{ color: 'var(--muted)' }}>{t('ws.f17.centre_pick')}</div>}
      </div>
    </div>
  );
}
