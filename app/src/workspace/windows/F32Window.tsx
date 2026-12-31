// F32 Cost components, entries and cost calculation (SP-05-10, SP-08-01/02/03/05/06/15, SP-AA-16, SP-18-20): the cost model kept on the
// project (project.ext.F32), priced on the schedule the screens show. Logic: workspace/logic/costModel.js (+ costFormula.js, costCentres.js).
import React from 'react';
import { tr } from '../../i18n/index.js';
import * as C from '../logic/costModel.js';
import * as G from '../logic/costCentres.ts';
import * as M from '../logic/materials.js';
import { phaseOf, fmtDate, dayToIso, projectDays, actDays } from '../logic/ctx.js';
import { useSchedule, useExt, Chip, Btn, Del, Sec, Tabs, Seg, Kpi, Check, Field, Num, Txt, Sel, DateCell, Err, ticks, kfmt, download, csvOf } from './c06kit.tsx';
import { moneyText } from '../../util/money.ts';
import type { WinWindowProps } from './winApi.ts';

const KINDS: any = ['activity', 'resource', 'assignment', 'material', 'phase', 'project'];

export default function F32Window({ api }: WinWindowProps) {
  const t: any = api.t;
  const S: any = useSchedule(api);
  const [model, save] = useExt(api, 'F32', C.normalizeModel);
  const [mats] = useExt(api, 'F59', M.normalizeMaterials);
  const [cents] = useExt(api, 'F58', G.normalizeCentres);
  const [fin] = useExt(api, 'F64', (r: any) => r || {});
  const [tab, setTab] = React.useState('components');
  const [source, setSource] = React.useState('project');
  const [kind, setKind] = React.useState('activity'), [obj, setObj] = React.useState('');
  const [selComp, setSelComp] = React.useState(''), [bucket, setBucket] = React.useState('weekly');
  const [msg, setMsg] = React.useState<any>(null), [note, setNote] = React.useState<any>(null);
  const [addComp, setAddComp] = React.useState(''), [nd, setNd] = React.useState(''), [nk, setNk] = React.useState('rate'), [nv, setNv] = React.useState(''), [actId, setActId] = React.useState('');
  const [ufName, setUfName] = React.useState(''), [ufVal, setUfVal] = React.useState('');
  const [tc, setTc] = React.useState<any>(null);
  const [tried, setTried] = React.useState<any[]>([]); // the board's TRIED / RESULT table: formulas typed this session and what became of them
  const example: any = source === 'example';
  const exModel: any = React.useMemo(() => C.houseAModel(), []);
  const exCentres: any = React.useMemo(() => G.houseACentres(exModel), [exModel]);
  const m: any = example ? exModel : model, cm: any = example ? exCentres : cents;
  const ctx: any = S.ctx;
  const calc: any = React.useMemo(() => (ctx ? C.calcModel(m, ctx, { materials: example ? null : mats }) : null), [m, ctx, mats, example]);
  const rec: any = React.useMemo(() => (calc && ctx && !example ? C.reconcile(calc, ctx, api.engine()) : null), [calc, ctx, example]); // eslint-disable-line react-hooks/exhaustive-deps
  const project: any = S.project;
  const currencies: any = (fin && fin.currencies) || [];
  // the Time-Cost setup prices fixed amounts per activity; once they are migrated the FX component must equal them (checked when the setup has any)
  React.useEffect(() => {
    let live: any = true;
    if (!calc || example || !project) { setTc(null); return undefined; }
    (async () => {
      try {
        const [mod, costs] = await Promise.all([import('../../analysis/timecost/model.ts'), import('../../analysis/timecost/costs.js')]);
        const price: any = costs.priceProject(project, api.cpm(), mod.inputsFor(api.app._tcBase), null);
        if (live) setTc(C.reconcileTimeCost(calc, price));
      } catch { if (live) setTc(null); }
    })();
    return () => { live = false; };
  }, [calc, project, example]); // eslint-disable-line react-hooks/exhaustive-deps

  // one edit path: build the next model, refuse with a message, else save (one undo step per edit)
  const edit: any = (fn: any, label: any) => {
    if (example) return t('ws.cost.example_ro');
    const r: any = fn(model);
    if (r && r.ok === false) { setMsg(r.error); return r.error; }
    setMsg(null); save(r && r.model ? r.model : r, label || t('ws.cost.title')); return null;
  };
  const setComp: any = (id: any, patch: any) => edit((mm: any) => C.updateComponent(mm, id, patch), t('ws.cost.edit_comp'));
  const compOpts: any = (only: any) => m.components.filter(only || (() => true)).map((c: any) => ({ v: c.id, label: c.code + ' ' + c.name }));

  if (!ctx || !calc) return <div className="c6" data-testid="f32"><div className="c6-body"><div className="c6-note">{t('ws.cost.no_schedule')}</div></div></div>;
  const cur: any = (project && project.currency) || '£';
  // MONEY-01: every amount on this screen carries the project currency code - the one canonical notation shared by all cost screens.
  const money = (v: any) => moneyText(v, cur);
  const money0 = (v: any) => (v == null ? '–' : moneyText(Math.round(v), cur, 0));

  // ---------------- components
  const renderComponents: any = () => (
    <>
      <Sec title={t('ws.cost.components')} sub={t('ws.cost.components_sub')} testid="f32-components"
        right={<><Btn onClick={() => edit((mm: any) => C.addComponent(mm, { basis: 'fixed', name: t('ws.cost.new_component') }), t('ws.cost.add_comp'))} disabled={example} testid="f32-add-comp">+ {t('ws.cost.add_comp')}</Btn></>}>
        <div className="c6-scroll"><table className="c6-tbl fixed" data-testid="f32-comp-table" style={{ minWidth: 1300 }}>
          <colgroup><col style={{ width: 66 }} /><col style={{ width: 190 }} /><col style={{ width: 100 }} /><col style={{ width: 84 }} /><col style={{ width: 92 }} /><col /><col style={{ width: 66 }} /><col style={{ width: 36 }} /><col style={{ width: 42 }} /><col style={{ width: 38 }} /><col style={{ width: 38 }} /><col style={{ width: 38 }} /><col style={{ width: 40 }} /><col style={{ width: 72 }} /><col style={{ width: 112 }} /><col style={{ width: 120 }} /></colgroup>
          <thead><tr>
            <th>{t('ws.cost.code')}</th><th>{t('ws.cost.name')}</th><th>{t('ws.cost.basis')}</th><th className="n">{t('ws.cost.unit_cost')}</th><th className="n">{t('ws.cost.quantity')}</th><th>{t('ws.cost.formula')}</th>
            <th className="n">{t('ws.cost.discount')}</th><th title={t('ws.cost.capital_hint')}>{t('ws.cost.cap')}</th><th title={t('ws.cost.sched_hint')}>{t('ws.cost.sched')}</th><th title={t('ws.cost.risk_hint')}>{t('ws.cost.risk')}</th><th title={t('ws.cost.ot_hint')}>{t('ws.cost.ot')}</th><th title={t('ws.cost.mc_hint')}>{t('ws.cost.mc')}</th><th title={t('ws.cost.funding_hint')}>{t('ws.cost.funding')}</th>
            <th>{t('ws.cost.currency')}</th><th className="n">{t('ws.cost.total')}</th><th aria-label={tr('ws.au.col_actions')} />
          </tr></thead>
          <tbody>
            {m.components.map((c: any) => {
              const row: any = calc.components[c.id] || {}, dis: any = example || !!c.system;
              const periods: any = m.periods[c.id] || [], now: any = periods.length ? C.rateAt(m, c, 9999, S.startIso) : null;
              const bas: any = c.system ? 'system' : c.basis;
              return (
                <tr key={c.id} data-testid={'f32-comp-' + c.code}>
                  <td><Txt mono value={c.code} disabled={example || !!c.system} onCommit={(v: any) => setComp(c.id, { code: v.trim() })} label={t('ws.cost.code') + ' ' + c.code} testid={'f32-code-' + c.code} /></td>
                  <td><div style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Txt value={c.name} disabled={example} onCommit={(v: any) => setComp(c.id, { name: v })} label={t('ws.cost.name') + ' ' + c.code} testid={'f32-name-' + c.code} />{c.system ? <span className="c6-chip">{t('ws.cost.default')}</span> : null}</div></td>
                  <td><Sel value={c.basis} disabled={dis} options={C.BASES.map((b: any) => ({ v: b, label: t('ws.cost.basis_' + b) }))} onChange={(v: any) => setComp(c.id, { basis: v })} label={t('ws.cost.basis') + ' ' + c.code} testid={'f32-basis-' + c.code} /></td>
                  <td className="n"><Num value={c.unitCost} dec={4} disabled={example} onCommit={(v: any) => setComp(c.id, { unitCost: v == null ? 0 : v })} label={t('ws.cost.unit_cost') + ' ' + c.code} testid={'f32-unit-' + c.code} />{now != null ? <div className="c6-note" title={t('ws.cost.periods_hint')}>→ {now}</div> : null}</td>
                  <td className="n"><Num value={c.basis === 'amount' ? c.quantity : null} dec={4} disabled={example || c.basis !== 'amount'} onCommit={(v: any) => setComp(c.id, { quantity: v == null ? 0 : v })} label={t('ws.cost.quantity') + ' ' + c.code} testid={'f32-qty-' + c.code} /></td>
                  <td><Txt mono value={c.formula} placeholder={c.basis === 'formula' ? "'Cost:..' * 'UserField:..'" : ''} disabled={example || !!c.system} onCommit={(v: any) => { const err = setComp(c.id, { formula: v }); if (String(v || '').trim()) setTried((l: any) => [{ comp: c.code, formula: v, error: err }, ...l.filter((x: any) => x.formula !== v || x.comp !== c.code)].slice(0, 8)); }} label={t('ws.cost.formula') + ' ' + c.code} testid={'f32-formula-' + c.code} />
                    {row.error ? <div className="c6-bad" style={{ fontSize: 11 }} data-testid={'f32-ferr-' + c.code}>{row.error}</div> : null}
                    {row.formulaTotal != null ? <div className="c6-note c6-mono" data-testid={'f32-ftotal-' + c.code}>= {money(row.formulaTotal)}</div> : null}</td>
                  <td className="n"><Num value={c.discount} dec={2} disabled={example} onCommit={(v: any) => setComp(c.id, { discount: v == null ? 0 : v })} label={t('ws.cost.discount') + ' ' + c.code} testid={'f32-disc-' + c.code} /></td>
                  <td><input type="checkbox" checked={!!c.capital} disabled={example} onChange={(e: any) => setComp(c.id, { capital: e.target.checked })} aria-label={t('ws.cost.cap') + ' ' + c.code} data-testid={'f32-cap-' + c.code} /></td>
                  <td><input type="checkbox" checked={!!c.sched} disabled={example} onChange={(e: any) => setComp(c.id, { sched: e.target.checked })} aria-label={t('ws.cost.sched') + ' ' + c.code} data-testid={'f32-sched-' + c.code} /></td>
                  <td><input type="checkbox" checked={!!c.risk} disabled={example} onChange={(e: any) => setComp(c.id, { risk: e.target.checked })} aria-label={t('ws.cost.risk') + ' ' + c.code} data-testid={'f32-risk-' + c.code} /></td>
                  <td><input type="checkbox" checked={c.calcOvertime !== false} disabled={example} onChange={(e: any) => setComp(c.id, { calcOvertime: e.target.checked })} aria-label={t('ws.cost.ot') + ' ' + c.code} data-testid={'f32-ot-' + c.code} /></td>
                  <td><input type="checkbox" checked={c.doMC !== false} disabled={example} onChange={(e: any) => setComp(c.id, { doMC: e.target.checked })} aria-label={t('ws.cost.mc') + ' ' + c.code} data-testid={'f32-mc-' + c.code} /></td>
                  <td><input type="checkbox" checked={!!c.funding} disabled={example} onChange={(e: any) => setComp(c.id, { funding: e.target.checked })} aria-label={t('ws.cost.funding') + ' ' + c.code} data-testid={'f32-fund-' + c.code} /></td>
                  <td><Sel label={t('ws.cost.currency')} value={c.currency || ''} disabled={example} options={[{ v: '', label: cur }, ...currencies.map((x: any) => ({ v: x.code, label: x.code }))]} onChange={(v: any) => setComp(c.id, { currency: v })} /></td>
                  <td className="n"><b data-testid={'f32-total-' + c.code}>{money(row.total)}</b><div className="c6-note">{bas}</div></td>
                  <td><Btn kind="sm" onClick={() => api.open('F104', { kind: 'costComp', ids: [c.id] })} testid={'f32-props-' + c.code}>{t('ws.pr.g_props')}</Btn>{c.system ? null : <Del title={t('ws.cost.remove')} testid={'f32-del-' + c.code} onClick={() => edit((mm: any) => C.removeComponent(mm, c.id), t('ws.cost.remove'))} />}</td>
                </tr>
              );
            })}
            <tr className="tot"><td colSpan={14}>{m.components.length} {t('ws.cost.components_n')} · {t('ws.cost.unlimited')}</td><td className="n" data-testid="f32-grand">{money(calc.total.total)}</td><td /></tr>
          </tbody>
        </table></div>
        <Err text={msg} testid="f32-msg" />
        {!example && rec ? migrationLine() : null}
      </Sec>
      <Sec title={t('ws.cost.userfields')} sub={t('ws.cost.userfields_sub')} testid="f32-userfields">
        <div className="c6-row">
          {Object.entries(m.userFields).map(([k, v]: any) => (
            <span key={k} className="c6-row" style={{ gap: 4 }}><span className="c6-mono">{k}</span><Num value={v} dec={6} disabled={example} width={90} testid={'f32-uf-' + k} onCommit={(x: any) => edit((mm: any) => C.setUserField(mm, k, x), t('ws.cost.edit_uf'))} />{example ? null : <Del title={t('ws.cost.remove')} onClick={() => edit((mm: any) => C.setUserField(mm, k, null), t('ws.cost.edit_uf'))} />}</span>
          ))}
          {!example ? userFieldAdd() : null}
        </div>
        <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.cost.formula_help')}</div>
        {tried.length ? <table className="c6-tbl" style={{ marginTop: 8 }} data-testid="f32-tried"><thead><tr><th>{t('ws.cost.tried')}</th><th>{t('ws.cost.tried_result')}</th></tr></thead><tbody>
          {tried.map((x: any, i: any) => <tr key={i} data-testid={'f32-tried-' + i}><td className="c6-mono">{x.comp}: {x.formula}</td><td className={x.error ? 'c6-bad' : 'c6-ok'}>{x.error ? t('ws.cost.tried_rejected') + ' - ' + x.error : t('ws.cost.tried_accepted')}</td></tr>)}
        </tbody></table> : null}
      </Sec>
    </>
  );
  function userFieldAdd() {
    return <span className="c6-row" style={{ gap: 4 }}><input className="c6-in text" style={{ width: 120, border: '1px solid var(--line-2)' }} placeholder={t('ws.cost.uf_name')} value={ufName} onChange={(e: any) => setUfName(e.target.value)} data-testid="f32-uf-new-name" />
      <input className="c6-in n" style={{ width: 80, border: '1px solid var(--line-2)' }} placeholder="0.10" value={ufVal} onChange={(e: any) => setUfVal(e.target.value)} data-testid="f32-uf-new-value" />
      <Btn kind="sm" onClick={() => { if (ufName.trim() && isFinite(+ufVal) && ufVal !== '') { edit((mm: any) => C.setUserField(mm, ufName.trim(), +ufVal), t('ws.cost.edit_uf')); setUfName(''); setUfVal(''); } }} testid="f32-uf-add">+</Btn></span>;
  }
  function migrationLine() {
    const td: any = calc.components.TD, fx: any = calc.components.FX, rs: any = calc.components.RES;
    const migrate: any = async () => {
      try {
        const mod: any = await import('../../analysis/timecost/model.ts');
        const setup: any = mod.inputsFor(api.app._tcBase);
        const r: any = C.migrateFixedFromSetup(model, project, setup);
        if (r.added) { save(r.model, t('ws.cost.migrate')); setNote(t('ws.cost.migrated', { n: r.added })); } else setNote(t('ws.cost.migrated_none'));
      } catch { setNote(t('ws.cost.migrated_none')); }
    };
    return (
      <div className="c6-row" style={{ marginTop: 8 }}>
        {td ? <Chip kind="good" testid="f32-migration">{t('ws.cost.migration_check')}: TD {money(td.total)} · FX {money(fx ? fx.total : 0)} · {t('ws.cost.rate_card')} {money(rs ? rs.total : 0)}</Chip> : null}
        <Btn kind="sm" onClick={migrate} testid="f32-migrate">{t('ws.cost.migrate')}</Btn>{note ? <span className="c6-note" data-testid="f32-migrate-note">{note}</span> : null}
      </div>
    );
  }

  // ---------------- entries
  const objects: any = {
    activity: project.activities.map((a: any) => ({ v: a.id, label: a.id + ' ' + a.name })),
    resource: project.resources.map((r: any) => ({ v: r.id, label: r.id + ' ' + r.name })),
    assignment: project.activities.flatMap((a: any) => Object.keys(a.req || {}).filter((k: any) => a.req[k] > 0).map((k: any) => ({ v: a.id + '|' + k, label: a.id + ' × ' + k }))),
    material: mats.materials.map((x: any) => ({ v: x.id, label: x.code + ' ' + x.name })),
    phase: [...new Set(project.activities.map(phaseOf))].map((p: any) => ({ v: p, label: p })),
    project: [{ v: '', label: t('ws.cost.whole_project') }],
  };
  const firstWork: any = (project.activities.find((a: any) => a.dur > 0 && a.kind !== 'LOE') || project.activities[0] || {}).id;
  const curObj: any = kind === 'project' ? '' : (objects[kind].some((o: any) => o.v === obj) ? obj : (kind === 'activity' ? firstWork : (objects[kind][0] ? objects[kind][0].v : '')));
  const act: any = kind === 'activity' ? ctx.byId.get(curObj) : null;
  const gridLines: any = calc.lines.filter((l: any) => l.entry && l.kind === kind && l.obj === curObj);
  const entryOf: any = (id: any) => m.entries.find((e: any) => e.id === id);
  const renderEntries: any = () => {
    const usable: any = m.components.filter((c: any) => !c.system && c.basis !== 'amount' && c.basis !== 'formula');
    const pick: any = addComp && usable.some((c: any) => c.id === addComp) ? addComp : (usable[0] ? usable[0].id : '');
    const days: any = act ? actDays(ctx, act) : [];
    const vol: any = act ? (m.volumes[act.id] || { qty: act.volume || 0, unit: 'm3' }) : null;
    const planTotal: any = gridLines.reduce((s: any, l: any) => s + l.plan, 0), factTotal: any = gridLines.reduce((s: any, l: any) => s + l.total, 0);
    return (
      <Sec title={t('ws.cost.entries')} sub={t('ws.cost.entries_sub')} testid="f32-entries">
        <div className="c6-row" style={{ marginBottom: 8 }}>
          <Seg testid="f32-kind" value={kind} onChange={(k: any) => { setKind(k); setObj(''); }} options={KINDS.map((k: any) => ({ v: k, label: t('ws.cost.kind_' + k), off: k === 'material' && !mats.materials.length, title: k === 'material' && !mats.materials.length ? t('ws.cost.needs_materials') : '' }))} />
          {kind !== 'project' ? <Sel value={curObj} options={objects[kind]} onChange={setObj} testid="f32-object" width={300} /> : null}
        </div>
        {act ? (
          <div className="c6-row c6-note" style={{ marginBottom: 8 }} data-testid="f32-act-info">
            {days.length ? fmtDate(dayToIso(S.startIso, days[0])) + ' – ' + fmtDate(dayToIso(S.startIso, days[days.length - 1])) : '–'} · {act.dur} {t('ws.cost.wd')} = {act.dur * ((ctx.project.calendars[act.cal || ctx.project.defaultCal] || {}).hoursPerDay || 8)} h · {t('ws.cost.volume')}
            <Num value={vol.qty || null} dec={4} width={86} disabled={example} testid="f32-volume" onCommit={(v: any) => edit((mm: any) => C.setVolume(mm, act.id, v, vol.unit), t('ws.cost.edit_volume'))} />
            <Txt value={vol.unit} width={50} disabled={example} testid="f32-volume-unit" onCommit={(v: any) => edit((mm: any) => C.setVolume(mm, act.id, vol.qty, v), t('ws.cost.edit_volume'))} />
          </div>
        ) : null}
        <table className="c6-tbl" data-testid="f32-entry-table">
          <thead><tr><th>{t('ws.cost.component')}</th><th className="n">{t('ws.cost.fix')}</th><th className="n">{t('ws.cost.hour')}</th><th className="n">{t('ws.cost.pervol')}</th><th className="n">{t('ws.cost.plan')}</th><th className="n">{t('ws.cost.fact')}</th><th className="n">{t('ws.cost.total')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>
            {kind === 'assignment' || kind === 'activity' ? calc.lines.filter((l: any) => l.kind === 'assignment' && (kind === 'assignment' ? l.obj === curObj : l.act === curObj) && !l.entry).map((l: any, i: any) => (
              <tr key={'sys' + i} className="sub"><td>{calc.components[l.comp].code} · {t('ws.cost.rate_card')} {l.res}</td><td className="n">–</td><td className="n">{l.hours != null ? '' : ''}</td><td className="n">–</td><td className="n">{money(l.plan)}</td><td className="n">{money(l.actual)}</td><td className="n">{money(l.total)}</td><td /></tr>
            )) : null}
            {gridLines.map((l: any) => {
              const e: any = entryOf(l.entry), c: any = m.components.find((x: any) => x.id === l.comp), rate: any = c ? C.rateAt(m, c, Math.max(0, ctx.dd), S.startIso) : 0;
              if (!e || !c) return null;
              return (
                <tr key={l.entry} data-testid={'f32-entry-' + l.entry}>
                  <td><b className="c6-mono">{c.code}</b> {c.name}{c.discount ? <span className="c6-chip" style={{ marginLeft: 4 }}>− {c.discount}%</span> : null}</td>
                  <td className="n"><Num value={e.fix || null} dec={4} width={86} disabled={example} testid={'f32-fix-' + l.entry} onCommit={(v: any) => edit((mm: any) => C.updateEntry(mm, e.id, { fix: v == null ? 0 : v }), t('ws.cost.edit_entry'))} /></td>
                  <td className="n"><Num value={e.hour} dec={4} width={86} disabled={example} placeholder={c.basis === 'hour' ? String(rate) : ''} testid={'f32-hour-' + l.entry} onCommit={(v: any) => edit((mm: any) => C.updateEntry(mm, e.id, { hour: v }), t('ws.cost.edit_entry'))} /></td>
                  <td className="n"><Num value={e.vol} dec={4} width={86} disabled={example} placeholder={c.basis === 'volume' ? String(rate) : ''} testid={'f32-vol-' + l.entry} onCommit={(v: any) => edit((mm: any) => C.updateEntry(mm, e.id, { vol: v }), t('ws.cost.edit_entry'))} /></td>
                  <td className="n" data-testid={'f32-plan-' + l.entry}>{money(l.plan)}</td>
                  <td className="n"><Num value={e.fact} dec={2} width={86} disabled={example} testid={'f32-fact-' + l.entry} onCommit={(v: any) => edit((mm: any) => C.updateEntry(mm, e.id, { fact: v }), t('ws.cost.edit_entry'))} /></td>
                  <td className="n" data-testid={'f32-etotal-' + l.entry}><b>{money(l.total)}</b></td>
                  <td><Del title={t('ws.cost.remove')} testid={'f32-edel-' + l.entry} onClick={() => edit((mm: any) => C.removeEntry(mm, e.id), t('ws.cost.remove'))} /></td>
                </tr>
              );
            })}
            {!gridLines.length ? <tr><td colSpan={8} className="c6-note">{t('ws.cost.no_entries')}</td></tr> : null}
            <tr className="tot"><td>{t('ws.cost.object_total')}</td><td colSpan={3} /><td className="n" data-testid="f32-obj-plan">{money(planTotal)}</td><td /><td className="n" data-testid="f32-obj-total">{money(factTotal)}</td><td /></tr>
          </tbody>
        </table>
        <div className="c6-row" style={{ marginTop: 8 }}>
          <Sel value={pick} options={usable.map((c: any) => ({ v: c.id, label: c.code + ' ' + c.name }))} onChange={setAddComp} testid="f32-add-entry-comp" width={220} />
          <Btn onClick={() => { if (pick) edit((mm: any) => C.addEntry(mm, { comp: pick, kind, obj: curObj, fix: 0 }), t('ws.cost.add_entry')); }} disabled={example || !pick} testid="f32-add-entry">+ {t('ws.cost.add_entry')}</Btn>
        </div>
        <div className="c6-eq" style={{ marginTop: 8 }}>{t('ws.cost.formula_line')}</div>
        {gridLines[0] && entryOf(gridLines[0].entry) ? explainLine(gridLines[0]) : null}
      </Sec>
    );
  };
  function explainLine(l: any) {
    const e: any = entryOf(l.entry), c: any = m.components.find((x: any) => x.id === l.comp); if (!e || !c) return null;
    const vol: any = l.kind === 'activity' && act ? (m.volumes[act.id] ? m.volumes[act.id].qty : 0) : 0;
    return <div className="c6-eq" style={{ marginTop: 4 }} data-testid="f32-explain">{c.code}: {money(e.fix || 0)} + {t('ws.cost.hour')} × {Math.round((l.hours || 0) * 100) / 100} h + {t('ws.cost.pervol')} × {vol} {c.discount ? '− ' + c.discount + '% (' + money(l.gross - l.plan) + ')' : ''} = <b>{money(l.plan)}</b></div>;
  }

  // ---------------- periods
  const renderPeriods: any = () => {
    const comps: any = m.components.filter((c: any) => !c.system || c.system === 'td' || c.system === 'res');
    const comp: any = m.components.find((c: any) => c.id === selComp) || comps[0];
    if (!comp) return <Sec title={t('ws.cost.periods')}><div className="c6-note">{t('ws.cost.no_components')}</div></Sec>;
    const ps: any = m.periods[comp.id] || [];
    const aId: any = ctx.byId.has(actId) ? actId : (project.activities.find((a: any) => a.dur > 0) || project.activities[0]).id;
    const a: any = ctx.byId.get(aId), days: any = a ? actDays(ctx, a) : [];
    const rows: any = C.periodRows(m, comp, S.startIso, days);
    const setPs: any = (next: any) => edit((mm: any) => C.setPeriods(mm, comp.id, next), t('ws.cost.edit_periods'));
    return (
      <Sec title={t('ws.cost.periods')} sub={t('ws.cost.periods_sub')} testid="f32-periods">
        <div className="c6-row" style={{ marginBottom: 8 }}><span className="c6-lbl">{t('ws.cost.component')}</span><Sel value={comp.id} options={compOpts()} onChange={setSelComp} testid="f32-period-comp" width={260} />
          <span className="c6-lbl">{t('ws.cost.activity')}</span><Sel value={aId} options={objects.activity} onChange={setActId} testid="f32-period-act" width={260} /></div>
        <table className="c6-tbl" data-testid="f32-period-table">
          <thead><tr><th>{t('ws.cost.start')}</th><th>{t('ws.cost.rate_or_pct')}</th><th className="n">{t('ws.cost.in_force')}</th><th className="n">{aId} {t('ws.cost.days')}</th><th>{t('ws.cost.p_finish')}</th><th>{t('ws.cost.p_repeat')}</th><th>{t('ws.cost.p_use')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>
            {rows.map((r: any, i: any) => (
              <tr key={i} className={r.days ? '' : ''} data-testid={'f32-period-row-' + i}>
                <td>{r.date ? <DateCell value={r.date} disabled={example} testid={'f32-period-date-' + i} onCommit={(d: any) => setPs(ps.map((p: any, j: any) => (j === i - 1 ? { ...p, date: d } : p)))} /> : <span className="c6-mono">{t('ws.cost.base')}</span>}</td>
                <td className="c6-mono">{r.label}</td><td className="n" data-testid={'f32-period-rate-' + i}>{Math.round(r.rate * 1e6) / 1e6}</td><td className="n">{r.days}</td>
                {r.date ? (() => { const p = ps[i - 1] || {}, upd = (patch: any) => setPs(ps.map((q: any, j: any) => (j === i - 1 ? { ...q, ...patch } : q))); return (<>
                  <td><input type="date" className="c6-in" style={{ width: 130, border: '1px solid var(--line-2)' }} value={p.finish || ''} min={p.date} disabled={example} aria-label={t('ws.cost.p_finish')} onChange={(e: any) => upd({ finish: e.target.value || undefined, repeat: e.target.value ? p.repeat : undefined })} data-testid={'f32-period-finish-' + i} /></td>
                  <td><select className="c6-in" value={p.repeat || 'none'} disabled={example || !p.finish} aria-label={t('ws.cost.p_repeat')} onChange={(e: any) => upd({ repeat: e.target.value })} data-testid={'f32-period-repeat-' + i}>{['none', 'weekly', 'monthly', 'yearly'].map((v: any) => <option key={v} value={v}>{t('ws.cost.rep_' + v)}</option>)}</select></td>
                  <td><input type="checkbox" checked={p.use !== false} disabled={example} aria-label={t('ws.cost.p_use')} onChange={(e: any) => upd({ use: e.target.checked })} data-testid={'f32-period-use-' + i} /></td></>); })() : <td colSpan={3} />}
                <td>{r.date ? <Del title={t('ws.cost.remove')} onClick={() => setPs(ps.filter((_: any, j: any) => j !== i - 1))} /> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="c6-row" style={{ marginTop: 8 }}>
          <input type="date" className="c6-in" style={{ width: 140, border: '1px solid var(--line-2)' }} value={nd} onChange={(e: any) => setNd(e.target.value)} data-testid="f32-period-new-date" />
          <Seg value={nk} onChange={setNk} options={[{ v: 'rate', label: t('ws.cost.rate') }, { v: 'pct', label: '%' }]} testid="f32-period-kind" />
          <input className="c6-in n" style={{ width: 90, border: '1px solid var(--line-2)' }} value={nv} onChange={(e: any) => setNv(e.target.value)} placeholder={nk === 'rate' ? '7.00' : '3.0'} data-testid="f32-period-new-value" />
          <Btn onClick={() => { if (nd && nv !== '' && isFinite(+nv)) { const r = setPs([...ps, nk === 'rate' ? { date: nd, rate: +nv } : { date: nd, pct: +nv }]); if (!r) { setNd(''); setNv(''); } } }} disabled={example} testid="f32-period-add">+ {t('ws.cost.add_period')}</Btn>
        </div>
        <div className="c6-note" style={{ marginTop: 8 }}>{t('ws.cost.periods_help')}</div>
        {a ? (
          <div className="c6-row" style={{ marginTop: 8, gap: 3 }} data-testid="f32-period-strip">
            {days.map((d: any) => <span key={d} className="c6-chip" title={dayToIso(S.startIso, d)}><span className="c6-mono">{dayToIso(S.startIso, d).slice(8, 10) + '/' + dayToIso(S.startIso, d).slice(5, 7)}</span> {Math.round(C.rateAt(m, comp, d, S.startIso) * 1e4) / 1e4}</span>)}
          </div>
        ) : null}
      </Sec>
    );
  };

  // ---------------- calculation
  const centreVals: any = G.centreValues(calc, cm);
  const renderCalc: any = () => {
    const comps: any = m.components.map((c: any) => ({ c, r: calc.components[c.id] }));
    const phases: any = Object.entries(calc.byPhase).sort((a: any, b: any) => b[1].total - a[1].total);
    const baseCentres: any = cm.centres.filter((c: any) => !c.derived);
    return (
      <>
        <div className="c6-kpis">
          <Kpi label={t('ws.cost.planned')} value={money0(calc.total.planned)} testid="f32-k-planned" /><Kpi label={t('ws.cost.actual')} value={money0(calc.total.actual)} testid="f32-k-actual" />
          <Kpi label={t('ws.cost.total')} value={money0(calc.total.total)} testid="f32-k-total" /><Kpi label={t('ws.cost.data_date')} value={fmtDate(dayToIso(S.startIso, ctx.dd))} />
        </div>
        {rec ? <div className="c6-row" data-testid="f32-reconcile">
          <Chip kind={rec.ok && (!tc || tc.ok) ? 'good' : 'bad'} testid="f32-recon-chip">{rec.ok && (!tc || tc.ok) ? '✓ ' + t('ws.cost.reconciled') : t('ws.cost.not_reconciled')} {money(rec.total)}</Chip>
          {rec.checks.map((c: any) => <Chip key={c.id} kind={c.ok ? 'good' : 'bad'} title={c.note || ''}>{t('ws.cost.chk_' + c.id)}</Chip>)}
          {tc ? <Chip kind={tc.ok ? 'good' : 'bad'} testid="f32-tc-chip" title={money(tc.a) + ' / ' + money(tc.b)}>{t('ws.cost.chk_tc')}</Chip> : null}
        </div> : null}
        <div className="c6-cols two">
          <Sec title={t('ws.cost.by_component')} sub={t('ws.cost.calc_sub')} testid="f32-by-comp">
            <table className="c6-tbl"><thead><tr><th>{t('ws.cost.component')}</th><th className="n">{t('ws.cost.actual')}</th><th className="n">{t('ws.cost.planned')}</th><th className="n">{t('ws.cost.total')}</th></tr></thead>
              <tbody>
                {comps.map(({ c, r }: any) => <tr key={c.id} data-testid={'f32-calc-' + c.code} className={r.total < 0 ? 'neg' : ''}><td><b className="c6-mono">{c.code}</b> {c.name}</td><td className="n">{money(r.actual)}</td><td className="n">{money(r.planned)}</td><td className="n"><b>{money(r.total)}</b></td></tr>)}
                <tr className="tot"><td>{t('ws.cost.total')}</td><td className="n">{money(calc.total.actual)}</td><td className="n">{money(calc.total.planned)}</td><td className="n">{money(calc.total.total)}</td></tr>
              </tbody></table>
          </Sec>
          <Sec title={t('ws.cost.by_centre')} sub={t('ws.cost.by_centre_sub')} testid="f32-by-centre">
            {cm.centres.length ? (
              <table className="c6-tbl"><thead><tr><th>{t('ws.cost.centre')}</th><th className="n">{t('ws.cost.total')}</th></tr></thead>
                <tbody>{cm.centres.map((c: any) => <tr key={c.id} className={c.derived ? 'grp' : ''}><td>{c.code} {c.name}</td><td className="n">{money(centreVals[c.id] ? centreVals[c.id].shown : 0)}</td></tr>)}
                  {(() => { const un = calc.lines.filter((l: any) => !G.centreOfLine(cm.centres, l)).reduce((s: any, l: any) => s + l.total, 0); return Math.abs(un) > 0.004 ? <tr className="sub"><td>{t('ws.cost.no_centre')}</td><td className="n">{money(un)}</td></tr> : null; })()}</tbody></table>
            ) : <div className="c6-note">{t('ws.cost.no_centres')} <Btn kind="link" onClick={() => api.open('F58')}>F58</Btn></div>}
            {baseCentres.length ? null : null}
          </Sec>
        </div>
        <Sec title={t('ws.cost.by_phase')} sub={t('ws.cost.by_phase_sub')} testid="f32-by-phase">
          <table className="c6-tbl"><thead><tr><th>{t('ws.cost.phase')}</th><th className="n">{t('ws.cost.actual')}</th><th className="n">{t('ws.cost.planned')}</th><th className="n">{t('ws.cost.total')}</th></tr></thead>
            <tbody>{phases.map(([p, r]: any) => <tr key={p} data-testid={'f32-phase-' + p}><td>{p}</td><td className="n">{money(r.actual)}</td><td className="n">{money(r.planned)}</td><td className="n">{money(r.total)}</td></tr>)}
              <tr className="tot"><td>{t('ws.cost.total')}</td><td className="n">{money(calc.total.actual)}</td><td className="n">{money(calc.total.planned)}</td><td className="n">{money(calc.total.total)}</td></tr></tbody></table>
        </Sec>
        <div className="c6-row"><Btn onClick={() => download(api, 'cost-calculation.csv', csvOf([['component', 'actual', 'planned', 'total'], ...comps.map(({ c, r }: any) => [c.code, r.actual.toFixed(2), r.planned.toFixed(2), r.total.toFixed(2)])]))} testid="f32-csv">CSV</Btn></div>
      </>
    );
  };

  // ---------------- profile
  const renderProfile: any = () => {
    const prof: any = C.profileOf(calc, ctx, bucket);
    const W: any = 1040, H: any = 270, L: any = 50, R: any = 12, T: any = 16, B: any = 34, iw: any = W - L - R, ih: any = H - T - B;
    const maxBar: any = Math.max(1, ...prof.map((b: any) => Math.max(b.total, b.actual))), maxCum: any = Math.max(1, prof.length ? prof[prof.length - 1].cum : 1);
    const tk: any = ticks(0, maxBar, 4), bw: any = prof.length ? iw / prof.length : iw;
    const y: any = (v: any) => T + ih - (v / (tk.list[tk.list.length - 1] || maxBar)) * ih, yc: any = (v: any) => T + ih - (v / maxCum) * ih;
    const ddKey: any = (() => { const iso = dayToIso(S.startIso, ctx.dd); const i = prof.findIndex((b: any) => b.from > iso); return i < 0 ? prof.length : Math.max(0, i - 1); })();
    const line: any = prof.map((b: any, i: any) => (i ? 'L' : 'M') + (L + bw * i + bw / 2).toFixed(1) + ',' + yc(b.cum).toFixed(1)).join(' ');
    return (
      <Sec title={t('ws.cost.profile')} sub={t('ws.cost.profile_sub')} testid="f32-profile"
        right={<Seg testid="f32-bucket" value={bucket} onChange={setBucket} options={C.BUCKETS_LIST.map((b: any) => ({ v: b, label: t('ws.cost.b_' + b) }))} />}>
        <svg className="c6-chart" viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label={t('ws.cost.profile')} data-testid="f32-chart">
          {tk.list.map((v: any) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--track)" strokeWidth="1" /><text x={L - 5} y={y(v) + 3} textAnchor="end">{kfmt(v)}</text></g>)}
          {prof.map((b: any, i: any) => (
            <g key={b.key}>
              <rect x={L + bw * i + 1} width={Math.max(1, bw - 2)} y={y(b.total)} height={Math.max(0, y(b.actual) - y(b.total))} fill="var(--card-2)" stroke="#C9BC9C" strokeWidth=".7" />
              <rect x={L + bw * i + 1} width={Math.max(1, bw - 2)} y={y(b.actual)} height={Math.max(0, y(0) - y(b.actual))} fill="var(--ink)" />
              {prof.length <= 20 || i % Math.ceil(prof.length / 18) === 0 ? <text x={L + bw * i + bw / 2} y={H - 8} textAnchor="middle" transform={prof.length > 30 ? 'rotate(-35 ' + (L + bw * i + bw / 2) + ' ' + (H - 8) + ')' : undefined}>{b.label}</text> : null}
            </g>
          ))}
          <path d={line} fill="none" stroke="var(--bad)" strokeWidth="2" />
          {ctx.dd > 0 && prof.length ? <g><line x1={L + bw * ddKey} x2={L + bw * ddKey} y1={T} y2={T + ih} stroke="var(--bad)" strokeDasharray="4 3" /><text x={L + bw * ddKey + 4} y={T + 8} className="red">{t('ws.cost.data_date')}</text></g> : null}
          {prof.length ? <text x={W - R} y={yc(maxCum) - 5} textAnchor="end" className="red">{t('ws.cost.cumulative')} {money0(maxCum)}</text> : null}
        </svg>
        <div className="c6-legend"><span><i style={{ background: 'var(--ink)' }} />{t('ws.cost.legend_actual')}</span><span><i style={{ background: 'var(--card-2)', border: '1px solid #C9BC9C' }} />{t('ws.cost.legend_planned')}</span><span><i style={{ background: 'var(--bad)' }} />{t('ws.cost.cumulative')}</span><span className="c6-muted">{prof.length} {t('ws.cost.buckets')}</span></div>
        <div className="c6-scroll" style={{ maxHeight: 220, marginTop: 8 }}>
          <table className="c6-tbl" data-testid="f32-profile-table"><thead><tr><th>{t('ws.cost.period')}</th><th className="n">{t('ws.cost.actual')}</th><th className="n">{t('ws.cost.planned')}</th><th className="n">{t('ws.cost.total')}</th><th className="n">{t('ws.cost.cumulative')}</th></tr></thead>
            <tbody>{prof.map((b: any) => <tr key={b.key}><td className="c6-mono">{b.label}</td><td className="n">{money(b.actual)}</td><td className="n">{money(b.planned)}</td><td className="n">{money(b.total)}</td><td className="n">{money(b.cum)}</td></tr>)}
              <tr className="tot"><td>{t('ws.cost.total')}</td><td className="n">{money(prof.reduce((s: any, b: any) => s + b.actual, 0))}</td><td className="n">{money(prof.reduce((s: any, b: any) => s + b.planned, 0))}</td><td className="n" data-testid="f32-profile-total">{money(prof.reduce((s: any, b: any) => s + b.total, 0))}</td><td /></tr></tbody></table>
        </div>
      </Sec>
    );
  };

  // ---------------- F8 primary options (saved per version)
  const renderOptions: any = () => {
    const o: any = m.options, set: any = (patch: any) => edit((mm: any) => C.setOptions(mm, patch), t('ws.cost.edit_options'));
    const hasMat: any = mats.materials.length > 0, hasCent: any = cm.centres.length > 0;
    const row: any = (label: any, need: any, ok: any, ctrl: any) => <tr><td><b>{label}</b></td><td>{ctrl}</td><td className="c6-note">{ok ? '' : t('ws.cost.needs') + ' ' + need}</td></tr>;
    return (
      <Sec title={t('ws.cost.f8')} sub={t('ws.cost.f8_sub')} testid="f32-options">
        <table className="c6-tbl"><tbody>
          {row(t('ws.cost.opt_matassign'), 'F59', hasMat, <Sel value={o.materialAssign} disabled={example || !hasMat} options={[{ v: 'off', label: t('ws.cost.not_used') }, { v: 'on', label: t('ws.cost.opt_priced') }]} onChange={(v: any) => set({ materialAssign: v })} testid="f32-opt-matassign" width={200} />)}
          {row(t('ws.cost.opt_phase'), 'F59', hasMat, <Sel value={o.phaseSupply} disabled={example || !hasMat} options={[{ v: 'start', label: t('ws.cost.opt_phase_start') }, { v: 'finish', label: t('ws.cost.opt_phase_finish') }]} onChange={(v: any) => set({ phaseSupply: v })} testid="f32-opt-phase" width={200} />)}
          {row(t('ws.cost.opt_archive'), '', true, <Check checked={o.archive} disabled={example} onChange={(v: any) => set({ archive: v })} label={t('ws.cost.opt_archive_label')} testid="f32-opt-archive" />)}
          {row(t('ws.cost.opt_matsched'), 'F59', hasMat, <Sel value={o.materialSchedule} disabled={example || !hasMat} options={[{ v: 'off', label: t('ws.cost.not_used') }, { v: 'on', label: t('ws.cost.opt_matsched_on') }]} onChange={(v: any) => set({ materialSchedule: v })} testid="f32-opt-matsched" width={200} />)}
          {row(t('ws.cost.opt_distribution'), '', true, <Sel value={o.distribution} disabled={example} options={C.DISTRIBUTIONS.map((d: any) => ({ v: d, label: t('ws.cost.dist_' + d) }))} onChange={(v: any) => set({ distribution: v })} testid="f32-opt-distribution" width={200} />)}
          {row(t('ws.cost.opt_rescentre'), 'F58', hasCent, <Sel value={o.resourceCentre} disabled={example || !hasCent} options={[{ v: 'none', label: t('ws.cost.none') }, ...cents.centres.filter((c: any) => !c.derived).map((c: any) => ({ v: c.id, label: c.code + ' ' + c.name }))]} onChange={(v: any) => set({ resourceCentre: v })} testid="f32-opt-rescentre" width={200} />)}
        </tbody></table>
        <div className="c6-note" style={{ marginTop: 8 }}>{t('ws.cost.f8_help')}</div>
      </Sec>
    );
  };

  const tabs: any = [{ v: 'components', label: t('ws.cost.tab_components') }, { v: 'entries', label: t('ws.cost.tab_entries') }, { v: 'periods', label: t('ws.cost.tab_periods') }, { v: 'calc', label: t('ws.cost.tab_calc') }, { v: 'profile', label: t('ws.cost.tab_profile') }, { v: 'options', label: t('ws.cost.tab_options') }];
  return (
    <div className="c6" data-testid="f32">
      <div className="c6-head">
        <span className="c6-title">{t('ws.cost.title')}</span><span className="c6-sub">{(project && project.name) || ''} · {cur} · {t('ws.cost.data_date')} {fmtDate(dayToIso(S.startIso, ctx.dd))}</span><span className="c6-grow" />
        {rec ? <Chip kind={rec.ok ? 'good' : 'bad'} testid="f32-head-chip">{rec.ok ? '✓ ' + t('ws.cost.reconciled_short') : t('ws.cost.not_reconciled')}</Chip> : null}
        <Seg testid="f32-source" value={source} onChange={setSource} options={[{ v: 'project', label: t('ws.cost.src_project') }, { v: 'example', label: t('ws.cost.src_example') }]} />
      </div>
      {example ? <div className="c6-banner"><div className="c6-ro" data-testid="f32-example-note">{t('ws.cost.example_note')}</div></div> : null}
      {example ? <div className="c6-callout" style={{ margin: '8px 14px 0' }} data-testid="f32-open-question"><b>{t('ws.cent.open_question')}</b> {t('ws.cent.sign_question')} <Btn onClick={() => api.open('F58')} testid="f32-open-f58">{t('ws.cost.open_f58')}</Btn></div> : null}
      <Tabs tabs={tabs} value={tab} onChange={setTab} prefix="f32-tab" />
      <div className="c6-body">
        {tab === 'components' ? renderComponents() : tab === 'entries' ? renderEntries() : tab === 'periods' ? renderPeriods() : tab === 'calc' ? renderCalc() : tab === 'profile' ? renderProfile() : renderOptions()}
      </div>
    </div>
  );
}
