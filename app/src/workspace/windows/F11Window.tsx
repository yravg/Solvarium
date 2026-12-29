// F11 Assignments grid and productivity / workload calculator. One row per activity x resource, crew or skill pool: Number (fractional), Prod, Load,
// Variable with minimums, team, type key, delay flag, resource-hours and cost that scale with the workload; the calculator solves
// volume = prod x number x load x hours for the unknown you pick, previews Now / After and writes through api.commit (one undo step).
// Data model and every number: workspace/logic/resModel.js (assignments), assignCalc.js (the relation), resize.js (variable minimums), plan.js (the plan on screen).
import React from 'react';
import * as RM from '../logic/resModel.js';
import { defaultUnits, unitsForAssign } from '../../analysis/alice/assignDefault.ts';
import * as CALC from '../logic/assignCalc.js';
import { resizePreview, variableRows } from '../logic/resize.ts';
import { planContext, usageOf, spiderOn } from '../logic/plan.js';
import { S, mono, useLive, Btn, Pill, Tabs, NumCell, TextCell, Check, Sel, n0, n1, n2, n3, saveProject } from './c05ui.tsx';
import CodeLoad from './F11CodeLoad.tsx';
import { loadByCode } from '../logic/codeLoad.ts';
import './f11.css';
import { keyActivate } from '../../util/keyActivate.ts';
import type { WinWindowProps } from './winApi.ts';

const TOPT: any = new Set(CALC.OPTIONAL_COLUMNS);

export default function F11Window({ api, props }: WinWindowProps) {
  const bump: any = useLive(api);
  const t: any = api.t, p: any = api.project(), app: any = api.app;
  const pc: any = planContext(app);
  const uP: any = usageOf(app, 'leveled') || usageOf(app, 'unleveled'); // the plan on screen prices the resource cost periods
  const A: any = React.useMemo(() => RM.readAssignments(p, { assigned: pc.assigned, delays: pc.delays, plan: uP }), [p, pc.run, pc.leveled, uP && uP.S]);
  const tot: any = React.useMemo(() => RM.rollup(p, A.rows), [A]);
  const src: any = RM.srcOf(p), cur: any = p.currency || '';
  const [view, setView] = React.useState((props && props.view) || 'all');
  const [chip, setChip] = React.useState('all');
  const [filter, setFilter] = React.useState('');
  const [sel, setSel] = React.useState((props && props.key) || null);
  const [msg, setMsg] = React.useState<any>(null);
  // Table settings (board: View > Assignments > Table settings, Ctrl+S in this window): which optional columns show, saved per user
  const prefs: any = React.useMemo(() => api.prefs('F11'), [api]);
  const [hidden, setHidden] = React.useState(() => CALC.cleanHidden(prefs.get('hidden', CALC.DEFAULT_HIDDEN))), [setOpen, setSetOpen] = React.useState(false);
  const tpl: any = CALC.gridTemplate(hidden);
  const pickHidden: any = (list: any) => { const h = CALC.cleanHidden(list); setHidden(h); prefs.set('hidden', h); };
  const counts: any = { res: A.rows.filter((r: any) => r.kind === 'res').length, prod: A.rows.filter((r: any) => r.prod != null).length, skill: A.rows.filter((r: any) => r.kind === 'skill').length, crew: A.rows.filter((r: any) => r.kind === 'crew').length, team: A.rows.filter((r: any) => r.team).length };
  const show: any = (r: any) => (view === 'res' ? r.kind === 'res' : view === 'prod' ? r.prod != null : view === 'skill' ? r.kind === 'skill' : view === 'crew' ? r.kind === 'crew' : view === 'team' ? !!r.team : true)
    && (chip === 'var' ? r.variable : chip === 'delay' ? r.delayFlag : chip === 'nonorm' ? r.normMissing : true);
  const q: any = filter.trim().toLowerCase();
  const rows: any = A.rows.filter((r: any) => show(r) && (!q || (r.act + ' ' + r.actName + ' ' + r.code + ' ' + r.name + ' ' + r.typeKey + ' ' + r.team).toLowerCase().includes(q)));
  const groups: any = []; for (const r of rows) { const g = groups[groups.length - 1]; if (g && g.act === r.act) g.rows.push(r); else groups.push({ act: r.act, rows: [r] }); }
  const row: any = A.rows.find((r: any) => r.key === sel) || null;

  const errText: any = (e: any) => t('ws.f11.err_' + String(e).replace(/[A-Z]/g, (c: any) => '_' + c.toLowerCase()).replace(/-/g, '_'));
  const edit: any = (key: any, patch: any, label: any) => {
    const r: any = RM.setAssignment(api.project(), key, patch);
    if (r.error) { setMsg({ tone: 'bad', text: errText(r.error) }); return false; }
    const res: any = saveProject(api, api.project(), r.project, label || t('ws.f11.edit_label'));
    bump();
    if (res && res.ok === false) { setMsg({ tone: 'bad', text: res.error || errText('commit') }); return false; }
    setMsg(null); return true;
  };
  const num: any = (key: any, field: any, min: any) => (v: any) => { if (v !== null && !Number.isFinite(v)) return setMsg({ tone: 'bad', text: errText(field) }); edit(key, { [field]: v }); };

  const viewItems: any = [
    { id: 'all', label: t('ws.f11.view_all'), count: A.rows.length }, { id: 'res', label: t('ws.f11.view_res'), count: counts.res }, { id: 'prod', label: t('ws.f11.view_prod'), count: counts.prod },
    { id: 'skill', label: t('ws.f11.view_skill'), count: counts.skill }, { id: 'crew', label: t('ws.f11.view_crew'), count: counts.crew },
    { id: 'team', label: t('ws.f11.view_team'), count: counts.team },
  ];
  const chips: any = [
    { id: 'all', label: t('ws.f11.chip_all'), n: A.rows.length }, { id: 'var', label: t('ws.f11.chip_var'), n: A.rows.filter((r: any) => r.variable).length },
    { id: 'delay', label: t('ws.f11.chip_delay'), n: A.rows.filter((r: any) => r.delayFlag).length }, { id: 'nonorm', label: t('ws.f11.chip_nonorm'), n: A.rows.filter((r: any) => r.normMissing).length },
  ];
  const nWarnVar: any = A.rows.filter((r: any) => r.variable).length;
  const noSrcFraction: any = !src && A.rows.length > 0;

  return (
    <div style={S.root} data-testid="f11-root" tabIndex={-1} onKeyDown={(e: any) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); setSetOpen((o: any) => !o); } }}>
      {hidden.length ? <style>{hidden.map((k: any) => '[data-testid="f11-grid"] [data-c="' + k + '"]').join(',') + '{overflow:hidden;padding:0!important;min-width:0;visibility:hidden}'}</style> : null}
      <div style={S.bar}>
        <span style={S.title}>{t('ws.f11.title')}</span>
        <span style={S.sub}>{t('ws.f11.sub')}</span>
        <span style={{ flex: 1 }} />
        <Btn disabled={!sel} onClick={() => api.open('F104', { kind: 'asg', ids: [sel] })} testid="f11-props">{t('ws.pr.g_props')}</Btn>
        <input value={filter} onChange={(e: any) => setFilter(e.target.value)} placeholder={t('ws.f11.filter')} data-testid="f11-filter" style={{ ...S.input, width: 150 }} />
        <Pill tone={src ? 'ok' : undefined} title={src ? t('ws.f11.src_spider_tip') : t('ws.f11.src_day_tip')} testid="f11-source">{src ? t('ws.f11.src_spider') : t('ws.f11.src_day')}</Pill>
      </div>
      <div style={{ ...S.bar, borderBottom: '1px solid var(--line)', padding: '5px 14px' }}>
        <Tabs items={viewItems} value={view} onChange={setView} testid="f11-view" />
        <span style={{ flex: 1 }} />
        <span style={{ position: 'relative' }}>
          <Btn onClick={() => setSetOpen((o: any) => !o)} title="Ctrl+S" testid="f11-settings">{t('ws.f11.table_settings')}</Btn>
          {setOpen ? <div style={{ position: 'absolute', right: 0, top: '100%', zIndex: 6, background: 'var(--card)', border: '1px solid var(--line-2)', borderRadius: 6, padding: 8, minWidth: 190, boxShadow: '0 4px 14px rgba(0,0,0,.12)' }} data-testid="f11-settings-menu">
            {CALC.OPTIONAL_COLUMNS.map((k: any) => <label key={k} style={{ display: 'flex', gap: 6, fontSize: 11.5, padding: '2px 0' }}><input type="checkbox" checked={!hidden.includes(k)} onChange={() => pickHidden(hidden.includes(k) ? hidden.filter((x: any) => x !== k) : [...hidden, k])} data-testid={'f11-col-' + k} />{t('ws.f11.col_' + k) || t('ws.f11.col_flag_tip').split(':')[0]}</label>)}
            <button type="button" onClick={() => pickHidden([])} data-testid="f11-settings-reset" style={{ font: 'inherit', fontSize: 11, marginTop: 4, border: 'none', background: 'transparent', color: 'var(--accent)', cursor: 'pointer', padding: 0 }}>{t('ws.f11.settings_reset')}</button>
          </div> : null}
        </span>
        <Btn onClick={() => api.open('F57', { tab: 'prod' })} title={t('ws.f11.open_periods_tip')} testid="f11-open-periods">{t('ws.f11.open_periods')}</Btn>
        <Btn onClick={() => api.open('F51', { tab: 'teams' })} testid="f11-open-teams">{t('ws.f11.open_teams')}</Btn>
      </div>
      <div style={{ display: 'flex', gap: 6, padding: '6px 14px 0', alignItems: 'center' }} data-testid="f11-chips">
        {chips.map((c: any) => <button key={c.id} type="button" onClick={() => setChip(c.id)} data-testid={'f11-chip-' + c.id} data-on={chip === c.id ? '1' : undefined} style={{ font: 'inherit', fontSize: 11.5, padding: '2px 10px', borderRadius: 12, border: '1px solid ' + (chip === c.id ? 'var(--accent)' : 'var(--line-2)'), background: chip === c.id ? 'var(--accent-soft)' : 'transparent', color: 'var(--text)', cursor: 'pointer' }}>{c.label} <b style={{ fontFamily: mono, fontSize: 10.5 }}>{c.n}</b></button>)}
      </div>
      {noSrcFraction ? <div style={{ ...S.warn, margin: '8px 14px 0' }} data-testid="f11-dayhint">{t('ws.f11.day_hint')}{app && app.spiderRebuild && p.key === 'custom' ? <> <Btn onClick={() => app.spiderRebuild()} testid="f11-build-spider">{t('ws.f11.build_spider')}</Btn></> : null}</div> : null}
      {msg ? <div style={{ ...(msg.tone === 'bad' ? S.bad : S.warn), margin: '8px 14px 0' }} data-testid="f11-msg">{msg.text}</div> : null}
      <div className="f11-body" style={{ display: 'flex', flex: 1, minHeight: 0, gap: 12, padding: '10px 14px' }}>
        <div className="f11-main" style={{ ...S.card, flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ overflow: 'auto', flex: 1 }} data-testid="f11-grid">
            <div style={{ display: 'grid', gridTemplateColumns: tpl, alignItems: 'center', position: 'sticky', top: 0, background: 'var(--card)', zIndex: 2, borderBottom: '1px solid var(--line)' }}>
              {['act', 'res', 'type', 'num', 'nummin', 'prod', 'load', 'ldmin', 'var', 'team', 'flag', 'start', 'finish', 'float', 'hours', 'cost', ''].map((k: any) => (
                <span key={k} data-c={TOPT.has(k) ? k : undefined} style={{ ...S.th, textAlign: ['num', 'nummin', 'start', 'finish', 'float', 'prod', 'load', 'ldmin', 'hours', 'cost'].includes(k) ? 'right' : 'left' }} title={k === 'flag' ? t('ws.f11.col_flag_tip') : undefined}>{k ? t('ws.f11.col_' + k) : ''}</span>
              ))}
            </div>
            {groups.length === 0 ? <div style={{ padding: 16, color: 'var(--muted)' }} data-testid="f11-empty">{t('ws.f11.empty')}</div> : null}
            {groups.map((g: any) => {
              const a: any = p.activities.find((x: any) => x.id === g.act), vol: any = RM.volumeOf(p, g.act), ao: any = tot.byAct.get(g.act) || { hours: 0, cost: 0 };
              const d: any = pc.delays.get(g.act);
              return (
                <div key={g.act} data-testid={'f11-act-' + g.act}>
                  <div style={{ display: 'grid', gridTemplateColumns: tpl, background: 'var(--card-2)', alignItems: 'center', padding: '3px 0', borderTop: '1px solid var(--line)' }}>
                    <span style={{ ...S.td, fontWeight: 700, fontFamily: mono }}>{g.act}</span>
                    <span style={{ ...S.td, gridColumn: 'span 13', fontWeight: 600 }}>{a ? a.name : ''} <span style={{ color: 'var(--muted)', fontWeight: 400 }}>· {n0(a && a.dur)} {t('ws.f11.wd')} · {n1(RM.activityHours(p, a))} h{vol ? ' · ' + t('ws.f11.volume') + ' ' + n1(vol.vol) + ' ' + vol.unit : ''}{d && d.resource == null ? ' · ' + t('ws.f11.delayed_days', { n: d.days }) : ''}</span></span>
                    <span style={{ ...S.td, ...S.num, fontWeight: 700 }}>{n1(ao.hours)}</span>
                    <span style={{ ...S.td, ...S.num, fontWeight: 700 }}>{n0(ao.cost)}</span>
                    <span />
                  </div>
                  {g.rows.map((r: any) => <AsgRow key={r.key} tpl={tpl} r={r} sel={sel === r.key} onSel={() => setSel(r.key)} edit={edit} num={num} t={t} src={!!src} times={CALC.actTimes(app && app.baseline, r.act)} onRemove={() => edit(r.key, { number: 0 }, t('ws.f11.remove_label'))} />)}
                </div>
              );
            })}
          </div>
          <div style={{ borderTop: '1px solid var(--line)', padding: '6px 10px', display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }} data-testid="f11-footer">
            <span style={S.lbl}>{t('ws.f11.total')}</span>
            <span style={{ fontFamily: mono, fontSize: 11.5 }}>{A.rows.length} {t('ws.f11.assignments')}</span>
            <span style={{ fontFamily: mono, fontSize: 11.5 }} data-testid="f11-total-hours">{n1(tot.hours)} h</span>
            <span style={{ fontFamily: mono, fontSize: 11.5 }} data-testid="f11-total-cost">{cur}{n0(tot.cost)}</span>
            <span style={{ flex: 1 }} />
            {nWarnVar ? <Pill tone="warn" title={t('ws.f11.var_warn_tip')} testid="f11-var-warn">{t('ws.f11.var_warn', { n: nWarnVar })}</Pill> : null}
            <span style={{ color: 'var(--muted)', fontSize: 11 }}>{t('ws.f11.formula')}</span>
          </div>
          <AddRow p={p} t={t} A={A} onAdd={(act: any, rid: any, n: any) => edit(RM.keyOf(act, 'r', rid), { number: n }, t('ws.f11.add_label'))} onGroup={(ids: any, rid: any, n: any) => { const r = RM.addAssignmentToGroup(api.project(), ids, rid, n); if (r.error) return setMsg({ tone: 'bad', text: errText(r.error) }); const res = saveProject(api, api.project(), r.project, t('ws.f11.add_label')); bump(); setMsg(res && res.ok === false ? { tone: 'bad', text: res.error || errText('commit') } : { tone: 'warn', text: t('ws.f11.group_done', { a: r.added, s: r.skipped }) }); }} src={!!src} />
          <CodeLoad p={p} t={t} onApply={(type: any, picks: any) => { const r = loadByCode(api.project(), type, picks); if (r.error) { setMsg({ tone: 'bad', text: t('ws.f11.cl_err_' + r.error) }); return false; } const res = saveProject(api, api.project(), r.project, t('ws.f11.cl_label', { type })); bump(); if (res && res.ok === false) { setMsg({ tone: 'bad', text: res.error || errText('commit') }); return false; } setMsg({ tone: 'warn', text: t('ws.f11.group_done', { a: r.added, s: r.skipped }) }); return true; }} />
        </div>
        <div style={{ width: 330, flexShrink: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }} data-testid="f11-side">
          <Calculator key={row ? row.key : 'none'} api={api} p={p} row={row} t={t} setMsg={setMsg} bump={bump} siblings={row ? (A.byAct.get(row.act) || []) : []} />
          <Norms api={api} p={p} A={A} t={t} setMsg={setMsg} row={row} edit={edit} bump={bump} />
          {src ? <RoundTrip p={p} A={A} t={t} app={app} /> : null}
          <Resize p={p} A={A} pc={pc} t={t} />
        </div>
      </div>
    </div>
  );
}

function AsgRow({ times, r, sel, onSel, edit, num, t, src, onRemove, tpl }: any) {
  const fixedCrew: any = r.kind !== 'res';
  const kindTag: any = r.kind === 'res' ? '' : r.kind === 'crew' ? t('ws.f11.kind_crew') : t('ws.f11.kind_skill');
  return (
    <>
      <div onClick={onSel} data-testid={'f11-row-' + r.key} data-sel={sel ? '1' : undefined}
        style={{ display: 'grid', gridTemplateColumns: tpl, alignItems: 'center', background: sel ? 'var(--accent-soft)' : 'transparent', cursor: 'pointer', borderTop: '1px solid var(--track)' }} tabIndex={0} onKeyDown={keyActivate(onSel)}>
        <span style={{ ...S.td, color: 'var(--muted)', fontFamily: mono, fontSize: 10.5 }}>{kindTag}</span>
        <span style={S.td}><b style={{ fontFamily: mono, fontSize: 11 }}>{r.code}</b> {r.name !== r.code ? <span style={{ color: 'var(--muted)' }}>{r.name}</span> : null}</span>
        <span data-c="type" style={S.td}><TextCell value={r.typeKey} upper onCommit={(v: any) => edit(r.key, { typeKey: v || null })} width={78} title={t('ws.f11.col_type')} testid={'f11-type-' + r.key} placeholder="—" />
          {r.typeKey ? <span title={r.norm ? t('ws.f11.norm_matched') : t('ws.f11.norm_none')} style={{ marginLeft: 3, color: r.norm ? 'var(--ok-ink)' : 'var(--warn-ink)', fontSize: 11 }}>{r.norm ? '•' : '!'}</span> : null}</span>
        <span style={{ ...S.td, position: 'relative' }}>{r.overCap ? <span title={t('ws.f11.over_cap_tip')} data-testid={'f11-overcap-' + r.key} style={{ position: 'absolute', left: -4, top: 7, color: 'var(--accent)', fontSize: 10 }}>{'\u25b2'}</span> : null}<NumCell value={r.number} onCommit={num(r.key, 'number')} disabled={fixedCrew} title={fixedCrew ? t('ws.f11.crew_number_tip') : t('ws.tipfix.number')} testid={'f11-number-' + r.key} blankOk={false} width={56} /></span>
        <span data-c="nummin" style={S.td}><NumCell value={r.numberMin} onCommit={num(r.key, 'numberMin')} disabled={fixedCrew} title={t('ws.f11.col_nummin')} testid={'f11-numbermin-' + r.key} width={52} placeholder="—" /></span>
        <span data-c="prod" style={S.td}><NumCell value={r.prod} onCommit={num(r.key, 'prod')} disabled={fixedCrew} title={t('ws.f11.col_prod')} testid={'f11-prod-' + r.key} width={56} placeholder="—" /></span>
        <span data-c="load" style={S.td}><NumCell value={r.load} onCommit={num(r.key, 'load')} disabled={fixedCrew} title={t('ws.tipfix.load')} testid={'f11-load-' + r.key} blankOk={false} width={52} /></span>
        <span data-c="ldmin" style={S.td}><NumCell value={r.loadMin} onCommit={num(r.key, 'loadMin')} disabled={fixedCrew} title={t('ws.f11.col_ldmin')} testid={'f11-loadmin-' + r.key} width={52} placeholder="—" /></span>
        <span data-c="var" style={S.td}><Check checked={r.variable} onChange={(v: any) => edit(r.key, { variable: v })} testid={'f11-var-' + r.key} title={t('ws.f11.var_tip')} /></span>
        <span data-c="team" style={S.td}><TextCell value={r.team} onCommit={(v: any) => edit(r.key, { team: v || null })} width={48} title={t('ws.f11.col_team')} testid={'f11-team-' + r.key} /></span>
        <span data-c="flag" style={{ ...S.td, color: 'var(--accent)' }} title={r.delay ? (r.delay.text || t('ws.f11.delay_by', { by: r.delay.blocker })) : ''} data-testid={r.delayFlag ? 'f11-flag-' + r.key : undefined}>{r.delayFlag ? '⚑' : ''}</span>
        <span data-c="start" style={{ ...S.td, ...S.num }} data-testid={'f11-start-' + r.key}>{times ? n0(times.start) : ''}</span>
        <span data-c="finish" style={{ ...S.td, ...S.num }} data-testid={'f11-finish-' + r.key}>{times ? n0(times.finish) : ''}</span>
        <span data-c="float" style={{ ...S.td, ...S.num }} data-testid={'f11-float-' + r.key}>{times && times.float != null ? n0(times.float) : ''}</span>
        <span style={{ ...S.td, ...S.num }}>{n1(r.hours)}</span>
        <span style={{ ...S.td, ...S.num }}>{n0(r.cost)}</span>
        <span style={S.td}>{!fixedCrew ? <button type="button" onClick={(e: any) => { e.stopPropagation(); onRemove(); }} title={t('ws.f11.remove')} data-testid={'f11-remove-' + r.key} style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }}>{'×'}</button> : null}</span>
      </div>
      {r.members ? <div style={{ padding: '0 8px 4px 52px', color: 'var(--muted)', fontSize: 11 }} data-testid={'f11-members-' + r.key}>{r.members.map((m: any) => `${n2(m.units)} ${m.pool && m.res && m.res !== m.code ? m.code + ' > ' + m.res : m.code}`).join(' + ')}</div> : null}
    </>
  );
}

function AddRow({ p, t, A, onAdd, onGroup, src }: any) {
  const [act, setAct] = React.useState(''), [res, setRes] = React.useState(''), [n, setN] = React.useState('1');
  const acts: any = p.activities.filter((a: any) => a.dur > 0), rs: any = p.resources, wbs: any = [...new Set(acts.map((a: any) => a.wbs).filter(Boolean))];
  const resObj: any = rs.find((r: any) => r.id === res);
  const picked: any = unitsForAssign(resObj, n, { whole: !src });
  const ready: any = !!(act && res && picked != null);
  return (
    <div style={{ borderTop: '1px solid var(--line)', padding: '6px 10px', display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }} data-testid="f11-add">
      <span style={S.lbl}>{t('ws.f11.add')}</span>
      <Sel value={act} onChange={setAct} width={170} title={t('ws.f11.add_act')} testid="f11-add-act" options={[{ value: '', label: t('ws.f11.add_act') }, ...wbs.map((w: any) => ({ value: 'wbs:' + w, label: t('ws.f11.add_group', { w, n: acts.filter((a: any) => a.wbs === w).length }) })), ...acts.map((a: any) => ({ value: a.id, label: a.id + ' ' + a.name }))]} />
      <Sel value={res} onChange={setRes} width={130} title={t('ws.f11.add_res')} testid="f11-add-res" options={[{ value: '', label: t('ws.f11.add_res') }, ...rs.map((r: any) => ({ value: r.id, label: r.id + ' ' + r.name }))]} />
      <input value={n} onChange={(e: any) => setN(e.target.value.replace(',', '.'))} placeholder={resObj && defaultUnits(resObj) != null ? String(defaultUnits(resObj)) : ''} title={t('ws.tipfix.number')} data-testid="f11-add-number" style={{ ...S.input, ...S.num, width: 52 }} />
      <Btn kind="primary" disabled={!ready} onClick={() => { if (act.startsWith('wbs:')) onGroup(acts.filter((a: any) => a.wbs === act.slice(4)).map((a: any) => a.id), res, picked); else onAdd(act, res, picked); setAct(''); setRes(''); }} testid="f11-add-go">{t('ws.f11.add_go')}</Btn>
    </div>
  );
}

function Calculator({ api, p, row, t, setMsg, bump, siblings }: any) {
  const vol0: any = row ? RM.volumeOf(p, row.act) : null;
  const [vol, setVol] = React.useState(vol0 ? String(vol0.vol) : '');
  const [unit, setUnit] = React.useState(vol0 ? vol0.unit : (row && row.unit) || '');
  const norm: any = row && row.norm;
  const [hist, setHist] = React.useState(norm ? String(norm.prod) : '');
  const [prev, setPrev] = React.useState<any>(null);
  const [alt, setAlt] = React.useState('');
  if (!row) return <div style={{ ...S.card, padding: 12, color: 'var(--muted)' }} data-testid="f11-calc-empty">{t('ws.f11.calc_pick')}</div>;
  const res: any = api.app && RM.readResources(p).find((r: any) => r.id === (row.members ? null : row.code));
  const rate: any = res ? res.perHour : (row.cost && row.hours ? row.cost / row.hours : 0);
  const V: any = parseFloat(String(vol).replace(',', '.'));
  const q: any = { vol: Number.isFinite(V) ? V : null, hours: row.durH, number: row.number, load: row.load, prod: row.prod };
  const run: any = (calc: any) => {
    const H: any = parseFloat(String(hist).replace(',', '.'));
    const r: any = CALC.calculate(q, calc, { rate, prodOverride: calc === 'workload' && Number.isFinite(H) && H > 0 ? H : undefined });
    setPrev({ ...r, calc, hist: calc === 'workload' && Number.isFinite(H) && H > 0 ? H : null });
  };
  const saveVol: any = () => { const r = RM.setVolume(api.project(), row.act, Number.isFinite(V) ? V : null, unit); if (!r.error) { saveProject(api, api.project(), r.project, t('ws.f11.volume_label')); bump(); } };
  const write: any = () => {
    if (!prev || !prev.ok) return;
    const label: any = t('ws.f11.calc_label_' + prev.calc, { act: row.act });
    let proj: any = api.project(), r;
    if (prev.calc === 'duration') { r = RM.setActivityHours(proj, row.act, prev.value); if (r.error) return setMsg({ tone: 'bad', text: t('ws.f11.err_hours') }); proj = r.project; }
    else {
      const patch: any = prev.calc === 'workload' ? { load: CALC.round6(prev.value), ...(prev.hist ? { prod: prev.hist } : {}) } : prev.calc === 'productivity' ? { prod: CALC.round6(prev.value) } : { number: CALC.round6(prev.value) };
      r = RM.setAssignment(proj, row.key, patch); if (r.error) return setMsg({ tone: 'bad', text: t('ws.f11.err_' + r.error) }); proj = r.project;
    }
    const v: any = RM.setVolume(proj, row.act, Number.isFinite(V) ? V : null, unit); if (!v.error) proj = v.project;
    const res2: any = saveProject(api, api.project(), proj, label);
    bump();
    if (res2 && res2.ok === false) return setMsg({ tone: 'bad', text: res2.error || t('ws.f11.err_commit') });
    setMsg(prev.calc === 'duration' && (r as any).rounded ? { tone: 'warn', text: t('ws.f11.rounded_hours', { d: (r as any).dur }) } : null); setPrev(null);
  };
  const al: any = CALC.allocation({ vol: q.vol, hours: q.hours, number: q.number }, (parseFloat as any)(String(alt).replace(',', '.')) || null);
  const prodRows: any = siblings.filter((r: any) => r.kind === 'res' && r.prod != null);
  const split: any = q.vol && prodRows.length >= 2 ? CALC.splitVolume(q.vol, prodRows.map((r: any) => ({ id: r.code, rate: r.prod * r.number * r.load / 100 }))) : null;
  const fmtRow: any = (x: any) => [n3(x.prod), n2(x.load) + ' %', n2(x.hours) + ' h', n2(x.resHours) + ' h', n0(x.cost)];
  const lbls: any = ['prod', 'load', 'duration', 'reshours', 'cost'];
  return (
    <div style={{ ...S.card, padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="f11-calc">
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span style={S.lbl}>{t('ws.f11.calc_title')}</span><b>{row.act} · {row.code}</b></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 10px' }}>
        <label style={S.sub}>{t('ws.f11.volume')}<br /><span style={{ display: 'flex', gap: 4 }}><input value={vol} onChange={(e: any) => setVol(e.target.value)} onBlur={saveVol} data-testid="f11-calc-vol" style={{ ...S.input, ...S.num, width: 70 }} /><input value={unit} onChange={(e: any) => setUnit(e.target.value)} onBlur={saveVol} data-testid="f11-calc-unit" style={{ ...S.input, width: 44 }} placeholder="m3" /></span></label>
        <div style={S.sub}>{t('ws.f11.duration')}<br /><b style={{ fontFamily: mono, color: 'var(--text)' }} data-testid="f11-calc-hours">{n2(row.durH)} h</b></div>
        <div style={S.sub}>{t('ws.f11.col_num')}<br /><b style={{ fontFamily: mono, color: 'var(--text)' }}>{n2(row.number)}</b></div>
        <div style={S.sub}>{t('ws.f11.col_load')}<br /><b style={{ fontFamily: mono, color: 'var(--text)' }}>{n2(row.load)} %</b></div>
        <div style={S.sub}>{t('ws.f11.prod_each')}<br /><b style={{ fontFamily: mono, color: 'var(--text)' }}>{row.prod == null ? '—' : n3(row.prod)}</b></div>
        <label style={S.sub}>{t('ws.f11.hist_prod')}<br /><input value={hist} onChange={(e: any) => setHist(e.target.value)} data-testid="f11-calc-hist" style={{ ...S.input, ...S.num, width: 70 }} placeholder={norm ? '' : '—'} title={t('ws.f11.hist_tip')} /></label>
      </div>
      {row.kind !== 'res' ? <div style={S.warn}>{t('ws.f11.calc_crew')}</div> : null}
      <div style={{ color: 'var(--muted)', fontSize: 11, fontFamily: mono }} data-testid="f11-calc-formula">{t('ws.f11.formula')}</div>
      {row.kind === 'res' ? <>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn kind="primary" onClick={() => run('workload')} testid="f11-calc-workload">{t('ws.f11.calc_workload')}</Btn>
          <Btn onClick={() => run('productivity')} testid="f11-calc-productivity">{t('ws.f11.calc_productivity')}</Btn>
          <Btn onClick={() => run('duration')} testid="f11-calc-duration">{t('ws.f11.calc_duration')}</Btn>
          <Btn onClick={() => run('units')} testid="f11-calc-units">{t('ws.f11.calc_units')}</Btn>
        </div>
        {prev && !prev.ok ? <div style={S.warn} data-testid="f11-calc-fail">{t('ws.f11.calc_missing')}</div> : null}
        {prev && prev.ok ? (
          <div data-testid="f11-calc-preview">
            <div style={{ ...S.lbl, marginBottom: 4 }}>{t('ws.f11.preview')}</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
              <thead><tr><th style={{ ...S.th, textAlign: 'left' }} /><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f11.now')}</th><th style={{ ...S.th, textAlign: 'right' }}>{t('ws.f11.after')}</th></tr></thead>
              <tbody>{lbls.map((k: any, i: any) => {
                const a: any = fmtRow(prev.now)[i], b: any = fmtRow(prev.after)[i];
                return <tr key={k}><td style={{ ...S.td, color: 'var(--muted)' }}>{t('ws.f11.pv_' + k)}</td><td style={{ ...S.td, ...S.num }}>{a}</td><td style={{ ...S.td, ...S.num, fontWeight: a !== b ? 700 : 400 }} data-testid={'f11-pv-after-' + k}>{b}</td></tr>;
              })}</tbody>
            </table>
            {prev.warnings.includes('over100') ? <div style={{ ...S.warn, marginTop: 6 }} data-testid="f11-calc-over100">{t('ws.f11.over100', { n: n1(prev.value) })}</div> : null}
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <Btn kind="primary" onClick={write} disabled={prev.warnings.includes('over100')} testid="f11-calc-write">{t('ws.f11.write', { act: row.act })}</Btn>
              <Btn onClick={() => setPrev(null)} testid="f11-calc-discard">{t('ws.f11.discard')}</Btn>
              <span style={{ ...S.sub, alignSelf: 'center' }}>{t('ws.f11.undo_hint')}</span>
            </div>
          </div>
        ) : null}
        <div style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }} data-testid="f11-alloc">
          <div style={S.lbl}>{t('ws.f11.alloc_title')}</div>
          <div style={{ fontFamily: mono, fontSize: 11.5, marginTop: 3 }}>{t('ws.f11.alloc_each')} <b data-testid="f11-alloc-each">{al.each == null ? '—' : n3(al.each)}</b> · {t('ws.f11.alloc_set')} <b data-testid="f11-alloc-set">{al.set == null ? '—' : n3(al.set)}</b> {unit}/h</div>
          {split ? <div style={{ fontFamily: mono, fontSize: 11.5, marginTop: 4 }} data-testid="f11-split">{t('ws.f11.split')} {split.map((x: any) => <span key={x.id} data-testid={'f11-split-' + x.id} style={{ marginRight: 10 }}>{x.id} <b>{n1(x.vol)}</b> {unit} ({n1(x.pct)} %)</span>)}</div> : null}
          <label style={{ ...S.sub, display: 'flex', gap: 6, alignItems: 'center', marginTop: 4 }}>{t('ws.f11.alloc_at')} <input value={alt} onChange={(e: any) => setAlt(e.target.value)} data-testid="f11-alloc-alt" style={{ ...S.input, ...S.num, width: 60 }} /> {unit}/h → <b data-testid="f11-alloc-load">{al.loadAt == null ? '—' : n1(al.loadAt) + ' %'}</b></label>
        </div>
      </> : null}
    </div>
  );
}

function Norms({ api, p, A, t, setMsg, row, edit, bump }: any) {
  const list: any = RM.norms(p), rep: any = RM.normReport(p, A.rows);
  const [key, setKey] = React.useState(''), [prod, setProd] = React.useState(''), [unit, setUnit] = React.useState('');
  const save: any = (next: any) => { const proj = RM.setNorms(api.project(), next); saveProject(api, api.project(), proj, t('ws.f11.norms_label')); bump(); };
  const add: any = () => { const pv = parseFloat(String(prod).replace(',', '.')); if (!key.trim() || !(pv > 0)) return setMsg({ tone: 'bad', text: t('ws.f11.err_norm') }); save([...list.filter((n: any) => n.key !== key.trim().toUpperCase()), { key, prod: pv, unit }]); setKey(''); setProd(''); setUnit(''); };
  const suggest: any = row && row.kind === 'res' ? RM.suggestTypeKey(p, row.act, row.code) : '';
  return (
    <div style={{ ...S.card, padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="f11-norms">
      <div style={S.lbl}>{t('ws.f11.norms_title')}</div>
      <div style={S.sub}>{t('ws.f11.norms_sub')}</div>
      {list.map((n: any) => (
        <div key={n.key} style={{ display: 'flex', gap: 6, alignItems: 'center', fontFamily: mono, fontSize: 11.5 }} data-testid={'f11-norm-' + n.key}>
          <b style={{ width: 70 }}>{n.key}</b><span style={{ flex: 1 }}>{n3(n.prod)} {n.unit}</span>
          <span style={{ color: 'var(--ok-ink)' }}>{rep.matched.filter((m: any) => m.norm && m.norm.key === n.key).length}</span>
          <button type="button" onClick={() => save(list.filter((x: any) => x.key !== n.key))} style={{ border: 0, background: 'transparent', color: 'var(--muted)', cursor: 'pointer' }} title={t('ws.f11.remove')}>{'×'}</button>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 4 }}>
        <input value={key} onChange={(e: any) => setKey(e.target.value)} placeholder="ZEM_EX" data-testid="f11-norm-key" style={{ ...S.input, width: 78 }} />
        <input value={prod} onChange={(e: any) => setProd(e.target.value)} placeholder="5.0" data-testid="f11-norm-prod" style={{ ...S.input, ...S.num, width: 54 }} />
        <input value={unit} onChange={(e: any) => setUnit(e.target.value)} placeholder="m3/h" data-testid="f11-norm-unit" style={{ ...S.input, width: 54 }} />
        <Btn onClick={add} testid="f11-norm-add">{t('ws.f11.norm_add')}</Btn>
      </div>
      {row && row.kind === 'res' ? (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {suggest && !row.typeKey ? <Btn onClick={() => edit(row.key, { typeKey: suggest })} testid="f11-norm-suggest">{t('ws.f11.norm_suggest', { key: suggest })}</Btn> : null}
          {row.norm ? <Btn onClick={() => edit(row.key, { prod: row.norm.prod, unit: row.norm.unit.replace(/\/h$/, '') || undefined })} testid="f11-norm-apply">{t('ws.f11.norm_apply', { prod: n3(row.norm.prod) })}</Btn> : null}
        </div>
      ) : null}
      {rep.missing.length ? (
        <div style={S.warn} data-testid="f11-norm-missing">
          <b>{t('ws.f11.norm_missing', { n: rep.missing.length })}</b>
          <div style={{ fontFamily: mono, fontSize: 11 }}>{rep.missing.map((m: any) => m.row.act + ' (' + m.row.typeKey + ')').join(', ')}</div>
          <div style={{ color: 'var(--muted)' }}>{t('ws.f11.norm_missing_tip')}</div>
        </div>
      ) : null}
    </div>
  );
}

function RoundTrip({ p, A, t, app }: any) {
  const rt: any = RM.roundTrip(p, A);
  if (!rt) return null;
  const volActs: any = p.activities.filter((a: any) => a.spider && a.spider.volPlan > 0 && A.byAct.get(a.id) && A.byAct.get(a.id).length);
  const volOk: any = volActs.every((a: any) => RM.volumeOf(p, a.id));
  const prodOk: any = A.rows.filter((r: any) => r.kind === 'res' && RM.volumeOf(p, r.act) && r.durH > 0).every((r: any) => Number.isFinite((RM.volumeOf(p, r.act) as any).vol / (r.number * r.load / 100 * r.durH)));
  const loadOk: any = A.rows.filter((r: any) => r.kind === 'res').every((r: any) => r.load > 0);
  const flag: any = (ok: any) => <span style={{ color: ok ? 'var(--ok-ink)' : 'var(--bad-ink)', fontWeight: 700 }}>{ok ? '✓' : '✗'}</span>;
  const wd: any = app && app.baseline ? app.baseline.makespanWd : null;
  const an: any = rt.acts.filter((a: any) => a.rounded).slice(0, 3);
  return (
    <div style={{ ...S.card, padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="f11-roundtrip">
      <div style={S.lbl}>{t('ws.f11.rt_title')}</div>
      <div style={{ display: 'flex', gap: 12, fontSize: 12 }}><span>{t('ws.f11.rt_volume')} {flag(volOk)}</span><span>{t('ws.f11.rt_prod')} {flag(prodOk)}</span><span>{t('ws.f11.rt_load')} {flag(loadOk)}</span><span data-testid="f11-rt-workload">{t('ws.f11.rt_workload')} {flag(rt.ok)}</span></div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
        <thead><tr>{['rt_col_asg', 'rt_col_dur', 'rt_col_rh', 'rt_col_file', 'rt_col_delta'].map((k: any, i: any) => <th key={k} style={{ ...S.th, textAlign: i ? 'right' : 'left' }}>{t('ws.f11.' + k)}</th>)}</tr></thead>
        <tbody>{rt.rows.slice(0, 12).map((r: any) => (
          <tr key={r.key} data-testid={'f11-rt-' + r.key}><td style={S.td}>{r.act} {r.code}</td><td style={{ ...S.td, ...S.num }}>{n3(A.rows.find((x: any) => x.key === r.key).durH)}</td><td style={{ ...S.td, ...S.num }}>{n2(r.hours)}</td><td style={{ ...S.td, ...S.num }}>{n2(r.workloadFile)}</td><td style={{ ...S.td, ...S.num, color: r.ok ? 'var(--muted)' : 'var(--bad-ink)' }}>{n2(r.delta)} h</td></tr>
        ))}</tbody>
      </table>
      {an.length ? <div style={{ ...S.sub, fontFamily: mono }} data-testid="f11-rt-dur">{t('ws.f11.rt_dur', { h: n3(an[0].durH), act: an[0].act, wd: an[0].durWd, spider: n2(an[0].spiderWd) })}</div> : null}
      {wd != null ? <div style={S.sub}>{t('ws.f11.rt_wd', { wd })}</div> : null}
    </div>
  );
}

function Resize({ p, A, pc, t }: any) {
  const caps: any = new Map(RM.readResources(p).map((r: any) => [r.id, r.cap]));
  const items: any = resizePreview(A.rows, pc.delays, caps), vars: any = variableRows(A.rows);
  if (!vars.length) return null;
  return (
    <div style={{ ...S.card, padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }} data-testid="f11-resize">
      <div style={S.lbl}>{t('ws.f11.rs_title')}</div>
      <div style={S.sub}>{t('ws.f11.rs_sub')}</div>
      {vars.map((v: any) => <div key={v.key} style={{ fontFamily: mono, fontSize: 11.5 }}>{v.act} {v.code}: {n2(v.number)} {'→'} {n2(v.numberMin)} ({t('ws.f11.rs_frees', { n: n2(v.frees) })})</div>)}
      {items.map((i: any) => <div key={i.act + i.blocker} style={i.fits ? S.good : S.warn} data-testid={'f11-rs-' + i.act}>{t(i.fits ? 'ws.f11.rs_fits' : 'ws.f11.rs_nofit', { act: i.act, blocker: i.blocker, min: n2(i.blockerMin), demand: n2(i.demand), cap: n2(i.cap), res: i.resource })}</div>)}
      <div style={S.sub}>{t('ws.f11.rs_note')}</div>
    </div>
  );
}
