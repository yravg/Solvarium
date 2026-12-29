// F49 User fields and formulas: field definitions (text, number, date, enumerated, signal; by formula, sum to phase, switch / cost role,
// risk flags), the formula editor (field picker, functions, aggregates, live result, error position, cycle path), batch fill for the current
// filter, change values in tables, standard-field renames, phase roll-ups and the migration of soft activity codes. Everything is stored in
// project.ext.F49 through api.setExt (one undo step each, saved with the version). Logic: workspace/logic/userFields.js and formula.js.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { useC01Css } from '../components/c01css.ts';
import { bus } from '../components/useBus.js';
import { TYPES, STANDARD, extOf, checkField, saveField, removeField, computeTable, rollup, display, signalOf, fillPreview, fillApply, changePreview, changeApply, codesToMigrate, migrateCodes, setRename } from '../logic/userFields.js';
import F49Model2dRaw from './F49Model2d.tsx';
const F49Model2d = F49Model2dRaw as any;
import { compile, FUNCTIONS, FUNCTION_HELP, AGGREGATES } from '../logic/formula.js';
import { TAM_ROWS, TAM_FIELDS, CLASS_LETTER, CLASS_COLOR, matrixGrid, place, classCounts, rowsFromValues } from '../logic/stakeholderMatrix.js';
import { keyActivate } from '../../util/keyActivate.js';
import type { WinApi, WinWindowProps } from './winApi.ts';

const DAY0 = Date.UTC(2024, 6, 15);
const TABS = ['fields', 'formula', 'fill', 'change', 'standard', 'matrix', 'model2d'];
const RENAMABLE = [['Duration', 'DurPlan'], ['Start', 'Start'], ['Finish', 'Fin'], ['Total float', 'Reserv'], ['Free float', 'f_FreeReservH'], ['Volume', 'VolPlan'], ['Priority', 'Prior'], ['Name', 'Name'], ['Calendar', 'Calen'], ['Cost', 'CostPlan'], ['State', 'State'], ['Type', 'DPH'], ['Scheduling', 'Alap']];
// enumerated standard fields: the standard values a project may label (SP-05-26, e.g. State: Not started / In progress / Completed)
const ENUM_VALUES = { State: ['Not started', 'In progress', 'Interrupted', 'Completed', 'Cancelled'], DPH: ['Duration', 'Productivity', 'Milestone', 'Hammock'], Alap: ['ASAP', 'ALAP'] };
const blankField = () => ({ code: '', name: '', type: 'number', options: [], byFormula: false, formula: '', sumToPhase: '', signal: false, monteCarlo: false, useInRisk: false, changeInTables: true, role: '' });

// the TAM worked example (TAM_ROWS, TAM_FIELDS) lives in logic/stakeholderMatrix.js

export default function F49Window({ api, props, close }: WinWindowProps) {
  useC01Css();
  const T = (k: any, v?: any) => api.t('ws.f49.' + k, v);
  const [, setTick] = useState(0);
  const [fnSel, setFnSel] = useState('');
  useEffect(() => { const h = setInterval(() => setTick((n: any) => n + 1), 500); return () => clearInterval(h); }, []);
  const project = api.project();
  const [tab, setTab] = useState((props && props.tab) || 'fields');
  const [edit, setEdit] = useState<any>(null); // { def, prev }
  const [formula, setFormula] = useState('');
  const [fillCode, setFillCode] = useState(''), [fillFormula, setFillFormula] = useState(''), [fillRows, setFillRows] = useState<any>(null);
  const [chCode, setChCode] = useState(''), [chFrom, setChFrom] = useState(''), [chTo, setChTo] = useState('');
  const [hideMig, setHideMig] = useState(api.prefs('F49').get('noMigrate', false));
  const [msg, setMsg] = useState('');
  const taRef = useRef<any>(null);
  const day0 = api.app && api.app.startUTC ? api.app.startUTC() : DAY0;
  const cpm = api.cpm();
  const table = useMemo(() => (project ? computeTable(project, { cpm, day0 }) : null), [project, cpm, day0]);
  const tam = useMemo(() => {
    let p = { name: 'TAM', resources: [], calendars: {}, activities: TAM_ROWS.map(([id, name]: any) => ({ id, name, dur: 0, preds: [], req: {} })), ext: {} };
    for (const f of TAM_FIELDS) p = saveField(p, f);
    for (const [id, , i, a] of TAM_ROWS) { const e = extOf(p); p = { ...p, ext: { F49: { ...e, values: { ...e.values, [id]: { COD_US030: i, COD_US040: a } } } } }; }
    return { rows: TAM_ROWS, t: computeTable(p, {}), sig: extOf(p).fields.find((f: any) => f.code === 'COD_SIG01') };
  }, []);
  if (!project) return <div className="c01" style={{ padding: 16 }}>{T('no_project')}</div>;
  const ro = api.role() === 'viewer';
  const ext = extOf(project);
  const write = (p: any, label?: any, note?: any) => { const r = api.setExt('F49', p.ext.F49, label); if (r && (r as any).ok) setMsg(note || label); else setMsg((r && (r as any).error) || 'not saved'); };
  const mig = codesToMigrate(project), migrated = ext.fields.some((f: any) => f.migrated);
  const cur = edit ? edit.def : null;
  const others = ext.fields.filter((f: any) => !edit || f.code !== edit.prev);
  const errs = cur ? checkField(cur, [...others, cur]) : [];
  const fErr = (k: any) => { const e = errs.find((x: any) => x.field === k); return e ? e.msg : ''; };
  const setDef = (patch: any) => setEdit({ ...edit, def: { ...cur, ...patch } });
  const known = [...STANDARD, ...ext.fields.map((f: any) => f.code)];
  const editorText = tab === 'formula' ? formula : '';
  const comp = editorText ? compile(editorText, { fields: known }) : null;
  const insert = (s: any) => { const el = taRef.current, t = formula; const a = el ? el.selectionStart : t.length, b = el ? el.selectionEnd : t.length; const next = t.slice(0, a) + s + t.slice(b); setFormula(next); setTimeout(() => { if (el) { el.focus(); el.selectionStart = el.selectionEnd = a + s.length; } }, 0); };
  const live = (text: any) => {
    if (!text.trim()) return null;
    const tmp = { ...project, ext: { ...(project.ext || {}), F49: { ...ext, fields: [...ext.fields.filter((f: any) => f.code !== '__live'), { code: '__live', name: 'live', type: 'text', byFormula: true, formula: text }] } } };
    const t = computeTable(tmp, { cpm, day0 });
    return project.activities.slice(0, 40).map((a: any) => ({ a, v: t.values.get(a.id).__live }));
  };
  const filterIds = (() => { const f = bus.get('filter'); return f && f.ids ? f.ids : null; })();
  const ufCols = ext.fields;
  const onKey = (e: any) => { if (e.altKey && (e.key === 'r' || e.key === 'R')) { e.preventDefault(); setTab('formula'); if (cur && cur.byFormula) setFormula(cur.formula); } };

  const migBanner = mig.codes.length && !migrated && !hideMig ? (
    <div className="c01-banner" data-testid="f49-migrate" style={{ margin: '8px 12px 0' }}>
      <div style={{ flex: '1 1 300px' }}><b>{T('mig_title')}</b> {T('mig_body', { n: mig.codes.length, a: mig.activities, list: mig.codes.join(', ') })}</div>
      <button type="button" className="btn sm" onClick={() => { setHideMig(true); api.prefs('F49').set('noMigrate', true); }}>{T('not_now')}</button>
      <button type="button" className="btn sm primary" disabled={ro} data-testid="f49-migrate-go" onClick={() => write(migrateCodes(project), T('l_migrate'), T('migrated'))}>{T('migrate')}</button>
    </div>
  ) : null;

  const fieldsTab = () => (
    <div className="c01-split" style={{ gridTemplateColumns: 'minmax(0, 0.9fr) minmax(0, 1.1fr)' }}>
      <div>
        <table className="c01-tbl" data-testid="f49-fields"><thead><tr><th>{T('code')}</th><th>{T('name')}</th><th>{T('type')}</th></tr></thead>
          <tbody>{ext.fields.map((f: any) => <tr key={f.code} onClick={() => setEdit({ def: { ...blankField(), ...f, options: (f.options || []).map((o: any) => ({ ...o })) }, prev: f.code })} style={{ cursor: 'pointer', background: edit && edit.prev === f.code ? 'var(--accent-soft)' : undefined }} data-testid={'f49-field-' + f.code} tabIndex={0} onKeyDown={keyActivate(() => setEdit({ def: { ...blankField(), ...f, options: (f.options || []).map((o: any) => ({ ...o })) }, prev: f.code }))}>
            <td className="c01-mono"><b>{f.code}</b></td><td>{f.name}</td><td><span className="c01-chip ink">{T('t_' + f.type)}</span>{f.byFormula ? <span className="c01-chip warn" style={{ marginLeft: 4 }}>{T('formula')}</span> : null}{f.role ? <span className="c01-chip" style={{ marginLeft: 4 }}>{T('role_' + f.role)}</span> : null}</td></tr>)}</tbody></table>
        {!ext.fields.length ? <p className="c01-muted">{T('no_fields')}</p> : null}
        <div className="c01-row" style={{ marginTop: 8 }}>
          <button type="button" className="btn sm primary" disabled={ro} data-testid="f49-new" onClick={() => setEdit({ def: blankField(), prev: null })}>+ {T('new_field')}</button>
          <button type="button" className="btn sm" disabled={ro || !edit || !edit.prev} onClick={() => setEdit({ def: { ...cur, code: cur.code + '_2', name: cur.name + ' (copy)' }, prev: null })}>{T('duplicate')}</button>
          <button type="button" className="btn sm" disabled={ro || !edit || !edit.prev} data-testid="f49-delete" onClick={() => { write(removeField(project, edit.prev), T('l_delete', { c: edit.prev })); setEdit(null); }}>{T('delete')}</button>
          <button type="button" className="btn sm" data-testid="f49-formulas" onClick={() => api.open('F108', {})}>{api.t('ws.e2.fm_title')}</button>
          <span className="c01-muted">{T('n_fields', { n: ext.fields.length })}</span>
        </div>
        {ext.fields.filter((f: any) => f.sumToPhase).map((f: any) => { const r = rollup(project, table, f.code, f.sumToPhase); return (
          <div key={f.code} className="c01-box" style={{ marginTop: 10 }} data-testid={'f49-rollup-' + f.code}><div className="c01-lbl" style={{ marginBottom: 4 }}>{T('rollup', { c: f.code, m: f.sumToPhase })}</div>
            <table className="c01-tbl"><tbody>{[...r.entries()].map(([path, v]: any) => <tr key={path}><td>{path}</td><td className="num">{Math.round(v * 1000) / 1000}</td></tr>)}</tbody></table></div>); })}
      </div>
      <div>
        {cur ? <div className="c01-box" data-testid="f49-def">
          <div className="c01-lbl" style={{ marginBottom: 8 }}>{T('definition')} {edit.prev ? '· ' + edit.prev : ''}</div>
          <div className="c01-grid" style={{ gridTemplateColumns: '1fr 1.4fr' }}>
            <div className="c01-f"><label>{T('code')}</label><input className={'c01-in' + (fErr('code') ? ' bad' : '')} value={cur.code} disabled={ro} data-testid="f49-def-code" onChange={(e: any) => setDef({ code: e.target.value })} />{fErr('code') ? <span className="c01-msg">{fErr('code')}</span> : null}</div>
            <div className="c01-f"><label>{T('name')}</label><input className={'c01-in' + (fErr('name') ? ' bad' : '')} value={cur.name} disabled={ro} data-testid="f49-def-name" onChange={(e: any) => setDef({ name: e.target.value })} /></div>
          </div>
          <div className="c01-f" style={{ marginTop: 8 }}><label>{T('type')}</label><span className="c01-seg">{TYPES.map((t: any) => <button key={t} type="button" className={cur.type === t ? 'on' : ''} disabled={ro} data-testid={'f49-type-' + t} onClick={() => setDef({ type: t })}>{T('t_' + t)}</button>)}</span></div>
          {cur.type === 'enum' || cur.type === 'signal' ? <div className="c01-f" style={{ marginTop: 8 }}><label>{T(cur.type === 'signal' ? 'signal_values' : 'enum_values')}</label>
            {(cur.options || []).map((o: any, i?: any) => <div key={i} className="c01-row" style={{ flexWrap: 'nowrap', marginBottom: 4 }}>
              <input className="c01-in" style={{ width: 90 }} value={o.value} placeholder={T('value')} disabled={ro} data-testid={'f49-opt-value-' + i} onChange={(e: any) => setDef({ options: cur.options.map((x: any, j?: any) => (j === i ? { ...x, value: e.target.value } : x)) })} />
              <input className="c01-in" value={o.label || ''} placeholder={T('label')} disabled={ro} onChange={(e: any) => setDef({ options: cur.options.map((x: any, j?: any) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              {cur.type === 'signal' ? <input type="color" value={o.color || '#2F6B4F'} disabled={ro} aria-label={T('colour')} onChange={(e: any) => setDef({ options: cur.options.map((x: any, j?: any) => (j === i ? { ...x, color: e.target.value } : x)) })} /> : null}
              <button type="button" className="btn sm ghost" disabled={ro} onClick={() => setDef({ options: cur.options.filter((_: any, j?: any) => j !== i) })} aria-label={T('remove')}>×</button></div>)}
            <button type="button" className="btn sm" disabled={ro} data-testid="f49-opt-add" onClick={() => setDef({ options: [...(cur.options || []), { value: '', label: '' }] })}>+ {T('add_value')}</button>
            {fErr('options') ? <span className="c01-msg">{fErr('options')}</span> : null}</div> : null}
          <div className="c01-grid" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 10 }}>
            <label className="c01-check"><input type="checkbox" checked={!!cur.byFormula} disabled={ro} data-testid="f49-def-byformula" onChange={(e: any) => setDef({ byFormula: e.target.checked })} />{T('by_formula')}</label>
            <label className="c01-check">{T('sum_to_phase')}<select className="c01-in" style={{ width: 90 }} value={cur.sumToPhase || ''} disabled={ro || !(cur.type === 'number' || cur.type === 'signal')} onChange={(e: any) => setDef({ sumToPhase: e.target.value })} data-testid="f49-def-sum"><option value="">—</option><option value="sum">sum</option><option value="min">min</option><option value="max">max</option></select></label>
            <label className="c01-check"><input type="checkbox" checked={!!cur.monteCarlo} disabled={ro} onChange={(e: any) => setDef({ monteCarlo: e.target.checked })} />{T('monte_carlo')}</label>
            <label className="c01-check"><input type="checkbox" checked={!!cur.useInRisk} disabled={ro} onChange={(e: any) => setDef({ useInRisk: e.target.checked })} />{T('use_in_risk')}</label>
            <label className="c01-check"><input type="checkbox" checked={!!cur.useInComparison} disabled={ro} data-testid="f49-def-compare" onChange={(e: any) => setDef({ useInComparison: e.target.checked })} />{T('use_in_comparison')}</label>
            <label className="c01-check"><input type="checkbox" checked={!!cur.changeInTables} disabled={ro} onChange={(e: any) => setDef({ changeInTables: e.target.checked })} />{T('change_in_tables')}</label>
            <label className="c01-check">{T('role')}<select className="c01-in" style={{ width: 140 }} value={cur.role || ''} disabled={ro} data-testid="f49-def-role" onChange={(e: any) => setDef({ role: e.target.value })}><option value="">—</option><option value="switch">{T('role_switch')}</option><option value="cost">{T('role_cost')}</option></select></label>
          </div>
          {cur.byFormula ? <div className="c01-f" style={{ marginTop: 10 }}><label>{T('formula')} <span className="c01-kbd">Alt+R</span></label>
            <input className={'c01-in c01-mono' + (fErr('formula') ? ' bad' : '')} value={cur.formula} disabled={ro} data-testid="f49-def-formula" onChange={(e: any) => setDef({ formula: e.target.value })} />
            {fErr('formula') ? <span className="c01-msg" data-testid="f49-def-error">{fErr('formula')}</span> : <span className="c01-ok">{T('valid')}</span>}
            <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => { setFormula(cur.formula); setTab('formula'); }}>{T('open_editor')}</button></div> : null}
          <div className="c01-row" style={{ marginTop: 12 }}>
            <button type="button" className="btn sm primary" disabled={ro || errs.length > 0} data-testid="f49-def-save" onClick={() => { write(saveField(project, cur, edit.prev), T('l_save', { c: cur.code }), T('saved', { c: cur.code })); setEdit({ def: cur, prev: cur.code }); }}>{T('save_field')}</button>
            <button type="button" className="btn sm" onClick={() => setEdit(null)}>{T('cancel')}</button>
            {errs.length ? <span className="c01-msg">{T('n_errors', { n: errs.length })}</span> : null}
          </div>
        </div> : <p className="c01-muted">{T('pick_field')}</p>}
      </div>
    </div>
  );

  const formulaTab = () => {
    const rows = comp && comp.ok ? live(formula) : null;
    const pos = comp && !comp.ok ? (comp as any)!.error.pos : null;
    return (
      <div className="c01-split" style={{ gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 0.7fr)' }}>
        <div>
          <textarea ref={taRef} className={'c01-code' + (pos ? ' bad' : '')} value={formula} onChange={(e: any) => setFormula(e.target.value)} data-testid="f49-editor" placeholder="if(COD_US050 >= 900, 3, 2)" aria-label={T('formula')} />
          {comp ? (comp.ok ? <div className="c01-row"><span className="c01-chip ok" data-testid="f49-valid">{T('valid')}</span><span className="c01-muted">{T('reads', { list: (comp as any).refs.join(', ') || '—' })}</span></div>
            : <div className="c01-box" style={{ borderColor: 'var(--accent)' }} data-testid="f49-error">
              <div className="c01-code" style={{ minHeight: 0, border: 0, padding: 0, background: 'transparent' }}>{formula.slice(0, pos - 1)}<span className="c01-caret">{formula.slice(pos - 1, pos) || ' '}</span>{formula.slice(pos)}</div>
              <div className="c01-msg">{T('error_at', { p: (comp as any)!.error.pos, m: (comp as any)!.error.message })}</div></div>) : null}
          {cur && cur.byFormula ? <button type="button" className="btn sm" style={{ marginTop: 6 }} disabled={ro || !comp || !comp.ok} data-testid="f49-use-formula" onClick={() => { setDef({ formula }); setTab('fields'); }}>{T('use_in', { c: cur.code || T('field') })}</button> : null}
          {rows ? <><div className="c01-lbl" style={{ margin: '10px 0 4px' }}>{T('live')}</div>
            <table className="c01-tbl" data-testid="f49-live"><thead><tr><th>ID</th><th>{T('activity')}</th>{(comp as any)!.refs.slice(0, 3).map((r: any) => <th key={r}>{r}</th>)}<th>{T('result')}</th></tr></thead>
              <tbody>{rows.map(({ a, v }: any) => <tr key={a.id}><td className="c01-mono">{a.id}</td><td>{a.name}</td>{(comp as any)!.refs.slice(0, 3).map((r: any) => { const x = (table!.values.get(a.id) || {})[r]; const sv = table!.std.get(a.id) || {}; const val = x !== undefined ? x : sv[r]; return <td key={r} className="c01-mono">{val instanceof Error ? '#ERR' : String(val ?? '')}</td>; })}
                <td className="c01-mono" data-testid={'f49-live-' + a.id}><b>{v instanceof Error ? <span className="c01-msg">{v.message}</span> : String(v)}</b></td></tr>)}</tbody></table></> : null}
          <div className="c01-box" style={{ marginTop: 12 }} data-testid="f49-tam">
            <div className="c01-lbl" style={{ marginBottom: 6 }}>{T('tam_title')}</div>
            <table className="c01-tbl"><thead><tr><th>{T('user')}</th><th className="num">COD_US030</th><th className="num">COD_US040</th><th className="num">COD_US050</th><th className="num">COD_US060</th><th>COD_SIG01</th></tr></thead>
              <tbody>{tam.rows.map(([id, name, i, a]: any) => { const r = tam.t.values.get(id), s = signalOf(tam.sig, r.COD_SIG01); return <tr key={id}><td>{name}</td><td className="num">{i}</td><td className="num">{a}</td><td className="num" data-testid={'f49-tam-' + id}><b>{r.COD_US050}</b></td><td className="num">{r.COD_US060}</td><td><span style={{ color: s ? s.color : undefined }}>●</span> {display(tam.sig, r.COD_SIG01)}</td></tr>; })}</tbody></table>
            <div className="c01-muted c01-mono" style={{ marginTop: 4, fontSize: 10.5 }}>{TAM_FIELDS.filter((f: any) => f.byFormula).map((f: any) => f.code + ' = ' + f.formula).join('   ')}</div>
          </div>
        </div>
        <div>
          <div className="c01-lbl" style={{ marginBottom: 4 }}>{T('field_picker')}</div>
          <div className="c01-row" style={{ marginBottom: 8 }}>{[...ext.fields.map((f: any) => f.code), ...STANDARD].map((k: any) => <button key={k} type="button" className="c01-chip" onClick={() => insert(k)} data-testid={'f49-pick-' + k}>{k}</button>)}</div>
          <div className="c01-lbl" style={{ marginBottom: 4 }}>{T('functions')}</div>
          <table className="c01-tbl"><tbody>{Object.entries(FUNCTIONS).map(([cat, list]: any) => <tr key={cat}><td className="c01-lbl">{T('fn_' + cat)}</td><td>{list.map((f: any) => <button key={f} type="button" className="btn sm ghost" style={{ padding: '2px 5px' }} onClick={() => { setFnSel(f); insert(/^[a-z]/.test(f) ? f + '(' : f[0] === '#' ? f : ' ' + f + ' '); }} onMouseEnter={() => setFnSel(f)} onFocus={() => setFnSel(f)} data-testid={'f49-fn-' + f}>{f}</button>)}</td></tr>)}</tbody></table>
          {fnSel && (FUNCTION_HELP as any)[fnSel] ? <div className="c01-box" style={{ marginTop: 6 }} data-testid="f49-fn-desc"><div className="c01-lbl">{T('fn_desc')}</div><div className="c01-mono">{(FUNCTION_HELP as any)[fnSel].sig}</div><div>{T('fh_' + fnSel.replace('#', '').toLowerCase())}</div><button type="button" className="btn sm" style={{ marginTop: 4 }} onClick={() => insert(fnSel[0] === '#' ? fnSel : (FUNCTION_HELP as any)[fnSel].sig)} data-testid="f49-fn-insert">{T('fn_insert')}</button></div> : null}
          <div className="c01-box" style={{ marginTop: 8 }}><div className="c01-lbl">{T('aggregate')}</div><div className="c01-mono" style={{ margin: '4px 0' }}><button type="button" className="btn sm ghost" onClick={() => insert('DurSum[Code, "' + (((project.activities.find((a: any) => a.wbs) || {}) as any).wbs || 'Phase') + '"]')}>DurSum[Code, "Phase"]</button> {AGGREGATES.map((a: any) => <button key={a} type="button" className="btn sm ghost" onClick={() => insert(a + '[Duration]')}>{a}[…]</button>)}</div><div className="c01-muted">{T('aggregate_note')}</div></div>
        </div>
      </div>
    );
  };

  const fillTab = () => {
    const def = ext.fields.find((f: any) => f.code === fillCode);
    return (
      <>
        <div className="c01-row" style={{ marginBottom: 8 }}>
          <select className="c01-in" style={{ width: 200 }} value={fillCode} onChange={(e: any) => { setFillCode(e.target.value); setFillRows(null); }} data-testid="f49-fill-field"><option value="">{T('pick_field')}</option>{ext.fields.filter((f: any) => !f.byFormula).map((f: any) => <option key={f.code} value={f.code}>{f.code + ' · ' + f.name}</option>)}</select>
          <input className="c01-in c01-mono" style={{ flex: 1 }} placeholder="if(Critical, 2, 1)" value={fillFormula} onChange={(e: any) => { setFillFormula(e.target.value); setFillRows(null); }} data-testid="f49-fill-formula" />
          <span className="c01-chip" data-testid="f49-fill-scope">{filterIds ? T('filter_rows', { n: filterIds.length }) : T('all_rows', { n: project.activities.length })}</span>
          <button type="button" className="btn sm" disabled={!def || !fillFormula} data-testid="f49-fill-preview" onClick={() => { const r = fillPreview(project, fillCode, fillFormula, filterIds, { cpm, day0 }); if (!r.ok) { setMsg((r as any).error); setFillRows(null); } else setFillRows(r.rows); }}>{T('preview_btn')}</button>
        </div>
        {fillRows ? <><table className="c01-tbl" data-testid="f49-fill-rows"><thead><tr><th>ID</th><th>{T('activity')}</th><th>{T('before')}</th><th>{T('after')}</th></tr></thead>
          <tbody>{fillRows.slice(0, 100).map((r: any) => <tr key={r.id}><td className="c01-mono">{r.id}</td><td>{r.name}</td><td>{String(r.before ?? '')}</td><td><b>{r.error ? <span className="c01-msg">{r.error}</span> : String(r.after)}</b></td></tr>)}</tbody></table>
          <div className="c01-row" style={{ marginTop: 8 }}><button type="button" className="btn sm" onClick={() => setFillRows(null)}>{T('cancel')}</button><button type="button" className="btn sm primary" disabled={ro} data-testid="f49-fill-go" onClick={() => { write(fillApply(project, fillCode, fillRows), T('l_fill', { c: fillCode, n: fillRows.filter((r: any) => !r.error).length })); setFillRows(null); }}>{T('fill_n', { n: fillRows.filter((r: any) => !r.error).length })}</button></div></> : <p className="c01-muted">{T('fill_note')}</p>}
      </>
    );
  };

  const changeTab = () => {
    const vals = chCode ? [...new Set(Object.values(ext.values).map((r: any) => r[chCode]).filter((v: any) => v != null && v !== ''))] : [];
    const prev = chCode && chFrom !== '' ? changePreview(project, chCode, chFrom) : [];
    return (
      <>
        <div className="c01-row" style={{ marginBottom: 8 }}>
          <select className="c01-in" style={{ width: 200 }} value={chCode} onChange={(e: any) => { setChCode(e.target.value); setChFrom(''); }} data-testid="f49-ch-field"><option value="">{T('pick_field')}</option>{ext.fields.filter((f: any) => !f.byFormula && f.changeInTables !== false).map((f: any) => <option key={f.code} value={f.code}>{f.code + ' · ' + f.name}</option>)}</select>
          <select className="c01-in" style={{ width: 160 }} value={chFrom} onChange={(e: any) => setChFrom(e.target.value)} data-testid="f49-ch-from"><option value="">{T('from')}</option>{vals.map((v: any) => <option key={v} value={v}>{v}</option>)}</select>
          <span>→</span>
          <input className="c01-in" style={{ width: 160 }} value={chTo} placeholder={T('to')} onChange={(e: any) => setChTo(e.target.value)} data-testid="f49-ch-to" />
          <button type="button" className="btn sm primary" disabled={ro || !prev.length || !chTo} data-testid="f49-ch-go" onClick={() => { write(changeApply(project, chCode, chFrom, chTo), T('l_change', { c: chCode, n: prev.length })); setChFrom(chTo); }}>{T('change_n', { n: prev.length })}</button>
        </div>
        {prev.length ? <div className="c01-row" data-testid="f49-ch-preview"><span className="c01-chip warn">{T('change_preview', { n: prev.length })}</span>{prev.map((r: any) => <span key={r.id} className="c01-chip">{r.id}</span>)}</div> : <p className="c01-muted">{T('change_note')}</p>}
      </>
    );
  };

  const standardTab = () => (
    <>
      <table className="c01-tbl" data-testid="f49-std"><thead><tr><th>{T('std_field')}</th><th>{T('spider_name')}</th><th>{T('alt_name')}</th><th>{T('short')}</th><th>{T('enum_labels')}</th></tr></thead>
        <tbody>{RENAMABLE.map(([name, alt]: any) => { const rn = ext.renames[alt] || {}; const upd = (patch: any) => write(setRename(project, alt, { ...rn, ...patch }), T('l_rename', { f: name })); return (
          <tr key={alt}><td>{name}</td><td className="c01-mono">{alt}</td>
            <td><input className="c01-in" defaultValue={rn.alt || ''} disabled={ro} data-testid={'f49-alt-' + alt} onBlur={(e: any) => { if (e.target.value !== (rn.alt || '')) upd({ alt: e.target.value }); }} /></td>
            <td><input className="c01-in" style={{ width: 80 }} defaultValue={rn.short || ''} disabled={ro} data-testid={'f49-short-' + alt} onBlur={(e: any) => { if (e.target.value !== (rn.short || '')) upd({ short: e.target.value }); }} /></td>
            <td>{(ENUM_VALUES as any)[alt] ? <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{(ENUM_VALUES as any)[alt].map((v: any) => <label key={v} className="c01-muted" style={{ fontSize: 11 }}>{v}<br /><input className="c01-in" style={{ width: 96 }} defaultValue={(rn.enumLabels || {})[v] || ''} placeholder={v} disabled={ro} data-testid={'f49-enum-' + alt + '-' + v} onBlur={(e: any) => { if (e.target.value !== ((rn.enumLabels || {})[v] || '')) upd({ enumLabels: { ...(rn.enumLabels || {}), [v]: e.target.value } }); }} /></label>)}</div> : null}</td></tr>); })}</tbody></table>
      <p className="c01-muted">{T('std_note')}</p>
    </>
  );

  // stakeholder matrix (PRD 18.3): the project's own stakeholders when it has the Interest / Authority values, else the synthetic worked example
  const matrixTab = () => {
    const mine = rowsFromValues(project.activities, ext.values), live = mine.length > 0, rows = live ? mine : TAM_ROWS;
    const pl = place(rows), cnt = classCounts(rows), name = (id: any) => (rows.find((r: any) => r[0] === id) || [])[1] || id;
    return (
      <div data-testid="f49-matrix">
        <p className="c01-muted" style={{ margin: '0 0 6px' }}>{T('mx_sub')}{live ? '' : ' ' + T('mx_empty')}</p>
        <table className="c01-tbl" style={{ tableLayout: 'fixed' }}>
          <thead><tr><th>{T('mx_axis_i')}  {T('mx_axis_a')}</th>{matrixGrid()[0].cells.map((c: any) => <th key={c.authority} className="num">{c.authority}</th>)}</tr></thead>
          <tbody>{matrixGrid().map((r: any) => (
            <tr key={r.interest}><th className="num">{r.interest}</th>{r.cells.map((c: any) => { const ids = (pl as any).cells[r.interest + '|' + c.authority] || []; return (
              <td key={c.authority} data-testid={'f49-mx-' + r.interest + '-' + c.authority} data-cls={(CLASS_LETTER as any)[c.cls]} style={{ borderLeft: '4px solid ' + (CLASS_COLOR as any)[c.cls], verticalAlign: 'top' }}>
                <div className="c01-mono" style={{ fontSize: 11 }}>{c.score} · <b>{(CLASS_LETTER as any)[c.cls]}</b></div>
                {ids.map((id: any) => <div key={id} className="c01-chip" title={name(id)} style={{ marginTop: 2 }} data-testid={'f49-mx-user-' + id}>{id}</div>)}
              </td>); })}</tr>))}</tbody></table>
        <div className="c01-row" style={{ marginTop: 8 }} data-testid="f49-mx-legend">{[3, 2, 4, 1].map((k: any) => <span key={k} className="c01-chip"><span style={{ color: (CLASS_COLOR as any)[k] }}>●</span> {T('mx_cls_' + k)} · {(cnt as any)[k]}</span>)}</div>
        <div className="c01-muted" style={{ marginTop: 4, fontSize: 11 }}>{T('mx_legend')} · {T('mx_counts', { n: rows.length - pl.outside.length })}</div>
        {pl.outside.length ? <div className="c01-msg" data-testid="f49-mx-outside">{T('mx_outside', { list: pl.outside.join(', ') })}</div> : null}
      </div>
    );
  };
  const body = { fields: fieldsTab, formula: formulaTab, fill: fillTab, change: changeTab, standard: standardTab, matrix: matrixTab, model2d: () => <F49Model2d api={api} project={project} table={table as any} cpm={cpm} ext={ext} ro={ro} T={T} day0={day0} /> };
  return (
    <div className="c01" tabIndex={0} onKeyDown={onKey} data-testid="f49">
      <div className="c01-head"><b>{T('title')}</b><span className="sub">{T('sub')}</span><span className="grow" />{close ? <button type="button" className="x" aria-label={T('close')} onClick={close}>×</button> : null}</div>
      <div className="c01-tb"><span className="c01-seg" role="tablist" aria-label={tr('ws.a11y.sections')}>{TABS.map((t: any) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} data-testid={'f49-tab-' + t} onClick={() => setTab(t)}>{T('tab_' + t)}</button>)}</span>
        <span className="grow" /><button type="button" className="btn sm" onClick={() => api.open('F09', { view: 'activities' })}>{T('open_table')}</button></div>
      {migBanner}
      <div className="c01-page">{(body as any)[tab]()}</div>
      <div className="c01-foot"><span className="note" data-testid="f49-msg">{msg}</span>{ufCols.length ? <span className="c01-muted">{T('saved_with_version')}</span> : null}</div>
    </div>
  );
}
