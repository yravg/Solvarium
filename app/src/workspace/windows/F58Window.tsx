// F58 Cost centres and derived centres (SP-05-11, SP-08-04, SP-18-16, SP-20-19): centres group components (and resources / materials) and
// roll cost up per activity, resource, assignment and WBS phase; derived centres are computed from other centres. Every column says whether the
// unit cost was applied or ignored. Logic: workspace/logic/costCentres.js over the F32 cost calculation. Data: project.ext.F58 (+ F32 order).
import React from 'react';
import { tr } from '../../i18n/index.js';
import * as C from '../logic/costModel.js';
import * as G from '../logic/costCentres.ts';
import * as M from '../logic/materials.js';
import { useSchedule, useExt, Chip, Btn, Del, Sec, Tabs, Seg, Check, Txt, Sel, Err, money as moneyPlain, download, csvOf } from './c06kit.tsx';
import { moneyText } from '../../util/money.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

export default function F58Window({ api }: WinWindowProps) {
  const t = api.t;
  const S = useSchedule((api as any));
  const [cost, saveCost] = useExt((api as any), 'F32', C.normalizeModel);
  const [cents, saveCents] = useExt((api as any), 'F58', G.normalizeCentres);
  const [mats] = useExt((api as any), 'F59', M.normalizeMaterials);
  const [tab, setTab] = React.useState('centres');
  const [source, setSource] = React.useState('project');
  const [dim, setDim] = React.useState('phase');
  const [msg, setMsg] = React.useState<any>(null);
  const [pick, setPick] = React.useState({}), [part, setPart] = React.useState({});
  const example = source === 'example';
  const exCost = React.useMemo(() => C.houseAModel(), []);
  const exCents = React.useMemo(() => G.houseACentres(exCost), [exCost]);
  const cm = example ? exCents : cents, costM = example ? exCost : cost;
  const ctx = S.ctx, project = S.project;
  // MONEY-01: every amount on this screen carries the project's currency code - the same number never reads bare here and coded next door.
  const money = (v: any) => moneyText(v, (project && (project as any).currency) || '£');
  const calc = React.useMemo(() => (ctx ? C.calcModel(costM, ctx, { materials: example ? null : mats }) : null), [costM, ctx, mats, example]);
  const vals = React.useMemo(() => (calc ? G.centreValues(calc, cm) : {}), [calc, cm]);
  const edit = (fn: any, label?: any) => {
    if (example) return t('ws.cent.example_ro');
    const r = fn(cents);
    if (r && r.ok === false) { setMsg(r.error); return r.error; }
    setMsg(null); saveCents(r && r.model ? r.model : r, label || t('ws.cent.title')); return null;
  };
  if (!ctx || !calc) return <div className="c6" data-testid="f58"><div className="c6-body"><div className="c6-note">{t('ws.cost.no_schedule')}</div></div></div>;
  const base = cm.centres.filter((c: any) => !c.derived), derived = cm.centres.filter((c: any) => c.derived);
  const compName = (id: any) => { const c = costM.components.find((x: any) => x.id === id); return c ? c.code : id; };
  const memberLabel = (m: any) => (m.type === 'component' ? compName(m.id) : m.type === 'resource' ? m.id : (mats.materials.find((x: any) => x.id === m.id) || { code: m.id }).code);
  const memberOptions = (c: any) => {
    const inThis = new Set((c.members || []).map((m: any) => m.type + ':' + m.id));
    const out = [{ v: '', label: t('ws.cent.add_member') }];
    for (const x of costM.components) if (!x.system || x.system === 'td') if (!inThis.has('component:' + x.id)) out.push({ v: 'component:' + x.id, label: t('ws.cent.k_component') + ' ' + x.code });
    for (const r of (project as any).resources) if (!inThis.has('resource:' + r.id)) out.push({ v: 'resource:' + r.id, label: t('ws.cent.k_resource') + ' ' + r.id });
    for (const x of mats.materials) if (!inThis.has('material:' + x.id)) out.push({ v: 'material:' + x.id, label: t('ws.cent.k_material') + ' ' + x.code });
    return out;
  };
  const badge = (mode: any) => <span className={'c6-badge ' + mode} data-testid={'f58-badge-' + mode}>{t('ws.cent.unit_' + mode)}</span>;
  const unlike = (c: any) => { const v = (vals as any)[c.id]; return !!v && v.formulaTotal != null && Math.abs(Math.abs(v.value) - Math.abs(v.formulaTotal)) > 0.005; };
  const hasProfitDep = derived.some((d: any) => (d.derived || []).some((p: any) => { const s = cm.centres.find((x: any) => x.id === p.centre); return s && s.incProfit; }));

  const renderCentres = () => (
    <>
      <Sec title={t('ws.cent.centres')} sub={t('ws.cent.centres_sub', { n: base.length, d: derived.length })} testid="f58-centres"
        right={<><Btn onClick={() => edit((m: any) => G.addCentre(m, { name: t('ws.cent.new_centre') }), t('ws.cent.add'))} disabled={example} testid="f58-add">+ {t('ws.cent.centre')}</Btn>
          <Btn onClick={() => edit((m: any) => { const r = G.addCentre(m, { name: t('ws.cent.new_derived'), incSpend: false, derived: [] }); return r; }, t('ws.cent.add_derived'))} disabled={example || !base.length} testid="f58-add-derived">+ {t('ws.cent.derived')}</Btn>
          <Btn onClick={() => edit(() => G.suggestCentres(project, costM), t('ws.cent.suggest'))} disabled={example || cents.centres.length > 0} testid="f58-suggest" title={t('ws.cent.suggest_hint')}>{t('ws.cent.suggest')}</Btn></>}>
        <div className="c6-scroll"><table className="c6-tbl fixed" style={{ minWidth: 960 }} data-testid="f58-table">
          <colgroup><col style={{ width: 56 }} /><col style={{ width: 150 }} /><col style={{ width: 56 }} /><col style={{ width: 66 }} /><col style={{ width: 66 }} /><col style={{ width: 66 }} /><col /><col style={{ width: 138 }} /><col style={{ width: 138 }} /><col style={{ width: 28 }} /></colgroup>
          <thead><tr><th>{t('ws.cent.code')}</th><th>{t('ws.cent.name')}</th><th>{t('ws.cent.short')}</th><th>{t('ws.cent.incspend')}</th><th>{t('ws.cent.incprof')}</th><th>{t('ws.cent.allmat')}</th><th>{t('ws.cent.members')}</th>
            <th className="n">{t('ws.cent.value')}<div>{badge('applied')}</div></th><th className="n">{t('ws.cent.formula_total')}<div>{badge('ignored')}</div></th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>
            {base.map((c: any) => {
              const v = (vals as any)[c.id] || {};
              return (
                <tr key={c.id} data-testid={'f58-row-' + c.code}>
                  <td><Txt mono value={c.code} disabled={example} onCommit={(x: any) => edit((m: any) => G.updateCentre(m, c.id, { code: x.trim() }), t('ws.cent.edit'))} testid={'f58-code-' + c.code} /></td>
                  <td><Txt value={c.name} disabled={example} onCommit={(x: any) => edit((m: any) => G.updateCentre(m, c.id, { name: x }), t('ws.cent.edit'))} testid={'f58-name-' + c.code} /></td>
                  <td><Txt value={c.short} disabled={example} onCommit={(x: any) => edit((m: any) => G.updateCentre(m, c.id, { short: x }), t('ws.cent.edit'))} /></td>
                  <td><input type="checkbox" checked={!!c.incSpend} disabled={example} onChange={(e: any) => edit((m: any) => G.updateCentre(m, c.id, { incSpend: e.target.checked }), t('ws.cent.edit'))} data-testid={'f58-incspend-' + c.code} /></td>
                  <td><input type="checkbox" checked={!!c.incProfit} disabled={example} onChange={(e: any) => edit((m: any) => G.updateCentre(m, c.id, { incProfit: e.target.checked }), t('ws.cent.edit'))} data-testid={'f58-incprof-' + c.code} /></td>
                  <td><input type="checkbox" checked={!!c.allMaterials} disabled={example} title={t('ws.cent.allmat_hint')} aria-label={t('ws.cent.allmat')} onChange={(e: any) => edit((m: any) => G.updateCentre(m, c.id, { allMaterials: e.target.checked }), t('ws.cent.edit'))} data-testid={'f58-allmat-' + c.code} /></td>
                  <td>
                    {(c.members || []).map((m: any) => <span key={m.type + m.id} className="c6-pill" title={t('ws.cent.k_' + m.type)}>{memberLabel(m)}{example ? null : <button type="button" onClick={() => edit((mm: any) => G.setMember(mm, c.id, m.type, m.id, false), t('ws.cent.edit'))} aria-label={t('ws.cost.remove')}>×</button>}</span>)}
                    {example ? null : <Sel value={(pick as any)[c.id] || ''} options={memberOptions(c)} width={118} testid={'f58-addmember-' + c.code} onChange={(x: any) => { if (!x) return; const [ty, id] = x.split(':'); setPick((p: any) => ({ ...p, [c.id]: '' })); edit((mm: any) => G.setMember(mm, c.id, ty, id, true), t('ws.cent.edit')); }} />}
                  </td>
                  <td className="n" data-testid={'f58-value-' + c.code}>{money(v.shown)}<div>{badge(v.mode || 'applied')}{example ? null : <button type="button" className="c6-btn link sm" onClick={() => edit((mm: any) => G.updateCentre(mm, c.id, { ignoreUnitCost: !c.ignoreUnitCost }), t('ws.cent.edit'))} data-testid={'f58-mode-' + c.code} title={t('ws.cent.toggle_mode')}>⇄</button>}</div></td>
                  <td className="n" data-testid={'f58-formula-' + c.code}>{v.formulaTotal == null ? '–' : money(v.formulaTotal)}</td>
                  <td><Del title={t('ws.cost.remove')} testid={'f58-del-' + c.code} onClick={() => edit((mm: any) => G.removeCentre(mm, c.id), t('ws.cent.remove'))} /></td>
                </tr>
              );
            })}
            {derived.length ? <tr className="grp"><td colSpan={9}>{t('ws.cent.derived_head')}</td></tr> : null}
            {derived.map((c: any) => {
              const v = (vals as any)[c.id] || {};
              const free = base.concat(derived).filter((x: any) => x.id !== c.id && !(c.derived || []).some((p: any) => p.centre === x.id));
              return (
                <tr key={c.id} data-testid={'f58-row-' + c.code}>
                  <td><Txt mono value={c.code} disabled={example} onCommit={(x: any) => edit((m: any) => G.updateCentre(m, c.id, { code: x.trim() }), t('ws.cent.edit'))} testid={'f58-code-' + c.code} /></td>
                  <td><Txt value={c.name} disabled={example} onCommit={(x: any) => edit((m: any) => G.updateCentre(m, c.id, { name: x }), t('ws.cent.edit'))} testid={'f58-name-' + c.code} /></td>
                  <td><Txt value={c.short} disabled={example} onCommit={(x: any) => edit((m: any) => G.updateCentre(m, c.id, { short: x }), t('ws.cent.edit'))} /></td>
                  <td><input type="checkbox" checked={!!c.incSpend} disabled={example} onChange={(e: any) => edit((m: any) => G.updateCentre(m, c.id, { incSpend: e.target.checked }), t('ws.cent.edit'))} /></td>
                  <td><input type="checkbox" checked={!!c.incProfit} disabled={example} onChange={(e: any) => edit((m: any) => G.updateCentre(m, c.id, { incProfit: e.target.checked }), t('ws.cent.edit'))} /></td>
                  <td>
                    {(c.derived || []).map((p: any, i?: any) => { const s = cm.centres.find((x: any) => x.id === p.centre); return (
                      <span key={p.centre} className="c6-pill">{i ? (p.sign < 0 ? '− ' : '+ ') : (p.sign < 0 ? '− ' : '')}{s ? s.code : '?'}
                        {example ? null : <><button type="button" title={t('ws.cent.flip_sign')} onClick={() => edit((mm: any) => G.updateCentre(mm, c.id, { derived: c.derived.map((q: any) => (q.centre === p.centre ? { ...q, sign: -(q.sign || 1) } : q)) }), t('ws.cent.edit'))}>±</button>
                          <button type="button" aria-label={t('ws.cost.remove')} onClick={() => edit((mm: any) => G.updateCentre(mm, c.id, { derived: c.derived.filter((q: any) => q.centre !== p.centre) }), t('ws.cent.edit'))}>×</button></>}</span>); })}
                    {example ? null : <Sel value="" width={110} testid={'f58-addpart-' + c.code} options={[{ v: '', label: t('ws.cent.add_part') }, ...free.map((x: any) => ({ v: x.id, label: x.code }))]} onChange={(x: any) => { if (x) edit((mm: any) => G.updateCentre(mm, c.id, { derived: [...(c.derived || []), { centre: x, sign: 1 }] }), t('ws.cent.edit')); }} />}
                  </td>
                  <td className="n" data-testid={'f58-value-' + c.code}>{money(v.shown)}<div>{badge(v.mode || 'applied')}{example ? null : <button type="button" className="c6-btn link sm" onClick={() => edit((mm: any) => G.updateCentre(mm, c.id, { ignoreUnitCost: !c.ignoreUnitCost }), t('ws.cent.edit'))} data-testid={'f58-mode-' + c.code} title={t('ws.cent.toggle_mode')}>⇄</button>}</div></td>
                  <td className="n">{v.formulaTotal == null ? '–' : money(v.formulaTotal)}</td>
                  <td><Del title={t('ws.cost.remove')} onClick={() => edit((mm: any) => G.removeCentre(mm, c.id), t('ws.cent.remove'))} /></td>
                </tr>
              );
            })}
            {!cm.centres.length ? <tr><td colSpan={9} className="c6-note">{t('ws.cent.none')}</td></tr> : null}
          </tbody>
        </table></div>
        <Err text={msg} testid="f58-msg" />
        {base.some((c: any) => unlike(c)) ? (
          <div className="c6-note" style={{ marginTop: 8 }} data-testid="f58-noconv">
            {base.filter((c: any) => unlike(c)).map((c: any) => <div key={c.id}>{t('ws.cent.noconv', { name: c.name, value: money((vals as any)[c.id].shown), formula: money((vals as any)[c.id].formulaTotal) })}</div>)}
          </div>
        ) : null}
        {hasProfitDep ? <div className="c6-callout" style={{ marginTop: 8 }} data-testid="f58-open-question"><b>{t('ws.cent.open_question')}</b> {t('ws.cent.sign_question')}</div> : null}
      </Sec>
      {(() => { const tot = G.centreTotals(calc, cm); return (
        <div className="c6-row" data-testid="f58-totals"><Chip>{t('ws.cent.spend')}: {money(tot.spend)}</Chip><Chip>{t('ws.cent.profit')}: {money(tot.profit)}</Chip>
          {G.centreIssues(cm, costM).slice(0, 3).map((i: any, k?: any) => <Chip key={k} kind="warn">{i.text}</Chip>)}</div>); })()}
    </>
  );

  const labelOf = (key: any) => {
    if (dim === 'activity') { const a = ctx.byId.get(key); return key + (a ? ' ' + a.name : ''); }
    if (dim === 'resource') { const r = (project as any).resources.find((x: any) => x.id === key); return key + (r ? ' ' + r.name : ''); }
    if (dim === 'assignment') { const [a, r] = key.split('|'); return a + ' × ' + r; }
    return key;
  };
  const renderRollup = () => {
    const ru = G.rollup(calc, cm, dim, labelOf);
    const cols = ru.columns, hasNone = ru.rows.some((r: any) => r.cells.none);
    return (
      <Sec title={t('ws.cent.rollup')} sub={t('ws.cent.rollup_sub')} testid="f58-rollup"
        right={<><Seg testid="f58-dim" value={dim} onChange={setDim} options={['activity', 'resource', 'assignment', 'phase'].map((d: any) => ({ v: d, label: t('ws.cent.dim_' + d) }))} />
          <Btn onClick={() => download(api, 'cost-centres-' + dim + '.csv', csvOf([[dim, ...cols.map((c: any) => c.code), 'none', 'total'], ...ru.rows.map((r: any) => [r.label, ...cols.map((c: any) => (r.cells[c.id] || 0).toFixed(2)), (r.cells.none || 0).toFixed(2), r.total.toFixed(2)])]))} testid="f58-csv">CSV</Btn></>}>
        <div className="c6-scroll" style={{ maxHeight: 440 }}><table className="c6-tbl" data-testid="f58-rollup-table">
          <thead><tr><th>{t('ws.cent.dim_' + dim)}</th>{cols.map((c: any) => <th key={c.id} className="n">{c.name}<div>{badge(c.mode)}</div></th>)}{hasNone ? <th className="n">{t('ws.cost.no_centre')}</th> : null}<th className="n">{t('ws.cost.total')}</th></tr></thead>
          <tbody>
            {ru.rows.map((r: any) => <tr key={r.key} data-testid={'f58-ru-' + r.key}><td>{r.label}</td>{cols.map((c: any) => <td key={c.id} className="n" data-testid={'f58-ru-' + r.key + '-' + c.code}>{r.cells[c.id] ? money(r.cells[c.id]) : '–'}</td>)}{hasNone ? <td className="n">{r.cells.none ? money(r.cells.none) : '–'}</td> : null}<td className="n"><b>{money(r.total)}</b></td></tr>)}
            <tr className="tot"><td>{t('ws.cost.total')}</td>{cols.map((c: any) => <td key={c.id} className="n" data-testid={'f58-ru-total-' + c.code}>{(ru as any).totals[c.id] ? money((ru as any).totals[c.id]) : '–'}</td>)}{hasNone ? <td className="n">{money((ru.totals as any).none)}</td> : null}<td className="n" data-testid="f58-ru-grand">{money(ru.totals.total)}</td></tr>
          </tbody></table></div>
        <div className="c6-note" style={{ marginTop: 6 }}>{t('ws.cent.rollup_note')}</div>
      </Sec>
    );
  };

  const moveComp = (id: any, dir?: any) => { if (example) return; saveCost(C.moveComponent(cost, id, dir), t('ws.cent.reorder')); };
  const renderStructure = () => (
    <div className="c6-cols eq">
      <Sec title={t('ws.cent.comp_struct', { n: costM.components.length })} sub={t('ws.cent.comp_struct_sub')} testid="f58-struct-comps">
        <table className="c6-tbl"><tbody>
          {costM.components.map((c: any, i?: any) => {
            const cur = cm.centres.find((x: any) => !x.derived && (x.members || []).some((m: any) => m.type === 'component' && m.id === c.id));
            return (
              <tr key={c.id} data-testid={'f58-comp-' + c.code}>
                <td className="c6-mono"><b>{c.code}</b></td><td>{c.name}</td>
                <td><Sel value={cur ? cur.id : ''} disabled={example} width={130} testid={'f58-comp-centre-' + c.code} options={[{ v: '', label: '—' }, ...base.map((x: any) => ({ v: x.id, label: x.code + ' ' + x.name }))]} onChange={(x: any) => edit((m: any) => (x ? G.setMember(m, x, 'component', c.id, true) : G.setMember(m, '', 'component', c.id, false)), t('ws.cent.edit'))} /></td>
                <td style={{ whiteSpace: 'nowrap' }}><button type="button" className="c6-x" disabled={example || i === 0} onClick={() => moveComp(c.id, -1)} data-testid={'f58-comp-up-' + c.code} aria-label={t('ws.cent.up')}>↑</button><button type="button" className="c6-x" disabled={example || i === costM.components.length - 1} onClick={() => moveComp(c.id, 1)} aria-label={t('ws.cent.down')}>↓</button></td>
              </tr>
            );
          })}
        </tbody></table>
      </Sec>
      <Sec title={t('ws.cent.centre_struct', { n: cm.centres.length })} sub={t('ws.cent.centre_struct_sub')} testid="f58-struct-centres">
        <table className="c6-tbl"><tbody>
          {cm.centres.map((c: any, i?: any) => (
            <tr key={c.id} data-testid={'f58-cstruct-' + c.code} draggable={!example} title={example ? undefined : t('ws.cent.drag_tip')} style={{ cursor: example ? undefined : 'grab' }}
              onDragStart={(e: any) => { e.dataTransfer.setData('text/plain', c.id); e.dataTransfer.effectAllowed = 'move'; }} onDragOver={(e: any) => { if (!example) e.preventDefault(); }}
              onDrop={(e: any) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (id && !example) edit((m: any) => ({ ok: true, model: G.moveCentreTo(m, id, c.id) }), t('ws.cent.reorder')); }}><td className="c6-mono">{i + 1}</td><td className="c6-mono"><b>{c.code}</b></td><td>{c.name}</td><td className="c6-muted">{c.derived ? t('ws.cent.derived') : (c.members || []).length}</td>
              <td style={{ whiteSpace: 'nowrap' }}><button type="button" className="c6-x" disabled={example || i === 0} onClick={() => edit((m: any) => G.moveCentre(m, c.id, -1), t('ws.cent.reorder'))} data-testid={'f58-cup-' + c.code} aria-label={t('ws.cent.up')}>↑</button><button type="button" className="c6-x" disabled={example || i === cm.centres.length - 1} onClick={() => edit((m: any) => G.moveCentre(m, c.id, 1), t('ws.cent.reorder'))} data-testid={'f58-cdown-' + c.code} aria-label={t('ws.cent.down')}>↓</button></td></tr>
          ))}
        </tbody></table>
        <div className="c6-note" style={{ marginTop: 8 }}>{t('ws.cent.struct_note')}</div>
      </Sec>
    </div>
  );

  const tabs = [{ v: 'centres', label: t('ws.cent.tab_centres') }, { v: 'rollup', label: t('ws.cent.tab_rollup') }, { v: 'structure', label: t('ws.cent.tab_structure') }];
  return (
    <div className="c6" data-testid="f58">
      <div className="c6-head">
        <span className="c6-title">{t('ws.cent.title')}</span><span className="c6-sub">{costM.components.length} {t('ws.cost.components_n')} · {cm.centres.length} {t('ws.cent.centres_n')}</span><span className="c6-grow" />
        <Seg testid="f58-source" value={source} onChange={setSource} options={[{ v: 'project', label: t('ws.cost.src_project') }, { v: 'example', label: t('ws.cost.src_example') }]} />
      </div>
      {example ? <div className="c6-banner"><div className="c6-ro" data-testid="f58-example-note">{t('ws.cent.example_note')}</div></div> : null}
      <Tabs tabs={tabs} value={tab} onChange={setTab} prefix="f58-tab" />
      <div className="c6-body">{tab === 'centres' ? renderCentres() : tab === 'rollup' ? renderRollup() : renderStructure()}</div>
    </div>
  );
}
