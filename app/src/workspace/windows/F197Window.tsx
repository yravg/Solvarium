// F197 Generator data (Intelligent Scheduling S7, docs/roadmap/intelligent-scheduling.md; boards IS10, IS13, IS15, IS16, IS17): the selected task's BoQ
// rows, activities with daily output (Sum / Max) and generator origin; levelling on a range with resource and task subsets (delay or stretch); the
// library as a JSON package (export, checked import with add / keep both / replace / skip); scope update from a new BoQ; cost versions with binding,
// compare and monthly snapshots (kept in ext.F197). Schedule edits through api.commit, data through api.setExt (one undo step each). Logic: analysis/gen/.
import React from 'react';
import './genBoard.css';
import { tr, addStrings, useLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/gen7.json' with { type: 'json' };
import { Sec, Btn, Chip, Check, Kpi, Tabs, Radio, useAppRev } from './c04kit.tsx';
import { downloadBytes } from './c08kit.tsx';
import { libraryOf } from '../../analysis/gen/template.ts';
import { taskDuration, taskCost, applyActivities, rowsBehind } from '../../analysis/gen/taskActs.ts';
import { levelRange, peaks } from '../../analysis/gen/levelRange.ts';
import { exportPackage, checkPackage, importPlan, applyImport, matchScope, updateScope } from '../../analysis/gen/library.ts';
import { costVersion, bindCost, compareCost, snapshot } from '../../analysis/gen/costVersions.ts';
import { boqRows, guessMapping, mappingKey, scopeFromRows } from '../../analysis/gen/boq.ts';
import { writeXlsx, XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import type { WinApi, WinWindowProps } from './winApi.ts';

addStrings(strings);
const TABS = ['task', 'level', 'library', 'scope', 'cost'];
const n2 = (v: any) => (v == null ? '—' : (+v || 0).toLocaleString('en-GB', { maximumFractionDigits: 2 }));
const DAY = 86400000;
const Note = ({ msg, testid }: any) => <span data-testid={testid} role="status">{msg}</span>;
const said = (r: any, ok?: any, setMsg?: any) => setMsg(r && r.ok !== false ? ok : tr('ws.gen7.not_done', { e: (r && r.error) || '' }));

function Task({ api, p, boq, lib }: any) {
  // the task stays when a commit clears the Gantt selection; a new selection replaces it
  const picked = api.selection()[0], [kept, setKept] = React.useState(picked);
  React.useEffect(() => { if (picked) setKept(picked); }, [picked]);
  const id = picked || kept, a = p.activities.find((x: any) => x.id === id);
  const seed = () => (a && a.genActs ? a.genActs.rows : a && a.gen ? [{ name: ((lib.methodologies.flatMap((m: any) => m.items).find((i: any) => i.id === a.gen.meth)) || {}).name || a.name, qty: a.gen.qty, unit: '', dailyOutput: '', crew: 1, unitCost: '' }] : []);
  const [rows, setRows] = React.useState(seed), [mode, setMode] = React.useState((a && a.genActs && a.genActs.mode) || 'max'), [msg, setMsg] = React.useState('');
  React.useEffect(() => { setRows(seed()); setMode((a && a.genActs && a.genActs.mode) || 'max'); setMsg(''); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!a) return <p data-testid="f197-task-none">{tr('ws.gen7.t_pick')}</p>;
  if (!a.gen) return <p data-testid="f197-task-manual">{tr('ws.gen7.t_manual', { n: a.name })}</p>;
  const behind = rowsBehind(p, boq, a.id), t = taskDuration(rows, mode), days = t ? t.days : a.dur, cost = taskCost(rows, days);
  const into = p.activities.flatMap((x: any) => (x.preds || []).filter((q: any) => q.id === a.id).map((q: any) => ({ to: x.name, ...q }))), from = (a.preds || []).map((q: any) => ({ from: (p.activities.find((x: any) => x.id === q.id) || {}).name, ...q }));
  const put = (i: any, f?: any, v?: any) => setRows(rows.map((r: any, j?: any) => (j === i ? { ...r, [f]: v } : r)));
  const apply = () => { const q = { ...p, activities: p.activities.map((x: any) => (x.id === a.id ? { ...x, genActs: { rows, mode } } : x)) }; const r = applyActivities(q, [a.id], mode); said(api.commit(r.project, tr('ws.gen7.undo_acts', { n: a.name })), tr('ws.gen7.t_done', { d: days }), setMsg); };
  return (
    <div data-testid="f197-task">
      <h4>{a.name}</h4>
      <Sec title={tr('ws.gen7.t_scope')}>
        <table className="c4-tbl" data-testid="f197-rows"><thead><tr><th>{tr('ws.gen7.c_row')}</th><th>{tr('ws.gen7.c_code')}</th><th>{tr('ws.gen7.c_desc')}</th><th>{tr('ws.gen7.c_qty')}</th><th>{tr('ws.gen7.c_unit')}</th><th>{tr('ws.gen7.c_rate')}</th></tr></thead>
          <tbody>{behind.rows.map((s: any) => <tr key={s.id}><td>{s.id}</td><td>{s.code}</td><td>{s.desc}</td><td>{n2(s.qty)}</td><td>{s.unit}</td><td>{n2(s.unitCost)}</td></tr>)}</tbody></table>
        <div className="c4-row"><Kpi label={tr('ws.gen7.k_rows')} value={behind.rows.length} testid="f197-k-rows" /><Kpi label={tr('ws.gen7.c_qty')} value={n2(behind.qty)} /><Kpi label={tr('ws.gen7.k_cost')} value={n2(behind.cost)} /></div>
      </Sec>
      <Sec title={tr('ws.gen7.t_acts')} right={<Btn onClick={() => setRows([...rows, { name: '', qty: '', unit: '', dailyOutput: '', crew: 1, unitCost: '' }])} data-testid="f197-act-add">{tr('ws.gen7.t_add')}</Btn>}>
        <table className="c4-tbl" data-testid="f197-acts"><thead><tr><th>{tr('ws.gen7.c_act')}</th><th>{tr('ws.gen7.c_qty')}</th><th>{tr('ws.gen7.c_unit')}</th><th>{tr('ws.gen7.c_output')}</th><th>{tr('ws.gen7.c_crew')}</th><th>{tr('ws.gen7.c_rate')}</th><th>{tr('ws.gen7.c_time')}</th><th /></tr></thead>
          <tbody>{rows.map((r: any, i?: any) => <tr key={i}>{['name', 'qty', 'unit', 'dailyOutput', 'crew', 'unitCost'].map((f: any) => <td key={f}><input type={['name', 'unit'].includes(f) ? 'text' : 'number'} aria-label={tr('ws.gen7.f_' + f)} value={r[f] ?? ''} disabled={r.timeBased && ['qty', 'dailyOutput', 'crew'].includes(f)}
            onChange={(e: any) => put(i, f, ['name', 'unit'].includes(f) ? e.target.value : e.target.value === '' ? '' : +e.target.value)} style={{ width: f === 'name' ? 140 : 70 }} data-testid={'f197-act-' + f + '-' + i} /></td>)}
            <td><Check checked={!!r.timeBased} label={tr('ws.gen7.c_time')} onChange={(v: any) => put(i, 'timeBased', v)} /></td><td><Btn onClick={() => setRows(rows.filter((_: any, j?: any) => j !== i))}>{tr('ws.gen7.del')}</Btn></td></tr>)}</tbody></table>
        <div className="c4-row"><span>{tr('ws.gen7.t_from')}</span><Radio value={mode} onChange={setMode} options={[{ v: 'sum', label: tr('ws.gen7.m_sum') }, { v: 'max', label: tr('ws.gen7.m_max') }, { v: 'off', label: tr('ws.gen7.m_off') }]} testid="f197-mode" /></div>
        <p data-testid="f197-t-calc">{t ? tr('ws.gen7.t_calc', { m: tr('ws.gen7.m_' + mode), raw: n2(t.raw), d: t.days }) : tr('ws.gen7.t_keep', { d: a.dur })} {cost.timeCost ? tr('ws.gen7.t_time', { d: days, c: n2(cost.timeCost) }) : ''}</p>
        <div className="c4-row"><Btn kind="primary" onClick={apply} data-testid="f197-t-apply">{tr('ws.gen7.t_apply')}</Btn><Note msg={msg} testid="f197-t-msg" /></div>
      </Sec>
      <Sec title={tr('ws.gen7.t_origin')}>
        <p data-testid="f197-key">{tr('ws.gen7.t_key', { k: a.gen.key })}</p>
        <ul>{from.map((q: any) => <li key={'f' + q.id}>{tr('ws.gen7.t_in', { n: q.from, t: q.type || 'FS', o: (q.gen && q.gen.origin) || tr('ws.gen7.manual') })}</li>)}
          {into.map((q: any) => <li key={'t' + q.to}>{tr('ws.gen7.t_out', { n: q.to, t: q.type || 'FS', o: (q.gen && q.gen.origin) || tr('ws.gen7.manual') })}</li>)}</ul>
      </Sec>
    </div>
  );
}

function Level({ api, p, cpm, start }: any) {
  const day = (iso: any) => Math.round((Date.parse(iso + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / DAY), iso = (t: any) => new Date(Date.parse(start + 'T00:00:00Z') + t * DAY).toISOString().slice(0, 10);
  const end = Math.max(1, ...(Object.values(cpm.F || cpm.EF || {}) as number[]));
  const [from, setFrom] = React.useState(iso(p.dataDate | 0)), [to, setTo] = React.useState(iso(end)), [mode, setMode] = React.useState('delay'), [who, setWho] = React.useState('all');
  const used = (p.resources || []).filter((r: any) => p.activities.some((a: any) => +((a.req || {})[r.id]) > 0));
  const [lim, setLim] = React.useState(() => Object.fromEntries(used.map((r: any) => [r.id, { on: false, max: r.cap ?? 1 }]))), [res, setRes] = React.useState<any>(null), [msg, setMsg] = React.useState('');
  const limits = Object.fromEntries(Object.entries(lim).filter(([, v]: any) => v.on).map(([k, v]: any) => [k, +v.max || 0]));
  const now = peaks(p, cpm, Object.fromEntries(used.map((r: any) => [r.id, 0])), day(from), day(to)), sel = api.selection();
  const run = () => { const r = levelRange(p, { from: day(from), to: day(to), limits, ids: who === 'sel' ? sel : null, mode }); setRes(r); if (!r.ok) { setMsg(r.error); return; } said(api.commit(r.project, tr('ws.gen7.undo_level', { d: (r as any)!.delayed.length, s: (r as any)!.stretched.length })), tr('ws.gen7.l_done', { d: (r as any)!.delayed.length, s: (r as any)!.stretched.length }), setMsg); };
  return (
    <div data-testid="f197-level">
      <div className="c4-row"><label>{tr('ws.gen7.l_from')} <input type="date" aria-label={tr('ws.gen7.l_from')} value={from} onChange={(e: any) => setFrom(e.target.value)} data-testid="f197-l-from" /></label>
        <label>{tr('ws.gen7.l_to')} <input type="date" aria-label={tr('ws.gen7.l_to')} value={to} onChange={(e: any) => setTo(e.target.value)} data-testid="f197-l-to" /></label>
        <Radio value={mode} onChange={setMode} options={[{ v: 'delay', label: tr('ws.gen7.l_delay') }, { v: 'stretch', label: tr('ws.gen7.l_stretch') }]} testid="f197-l-mode" /></div>
      <table className="c4-tbl" data-testid="f197-l-res"><thead><tr><th>{tr('ws.gen7.l_res')}</th><th>{tr('ws.gen7.l_max')}</th><th>{tr('ws.gen7.l_peak')}</th>{res && res.ok ? <th>{tr('ws.gen7.l_after')}</th> : null}</tr></thead>
        <tbody>{used.map((r: any) => <tr key={r.id}><td><Check checked={lim[r.id].on} label={r.name || r.id} onChange={(v: any) => setLim({ ...lim, [r.id]: { ...lim[r.id], on: v } })} testid={'f197-l-on-' + r.id} /></td>
          <td><input type="number" aria-label={tr('ws.gen7.l_max') + ' ' + (r.name || r.id)} value={lim[r.id].max} onChange={(e: any) => setLim({ ...lim, [r.id]: { ...lim[r.id], max: e.target.value } })} style={{ width: 70 }} data-testid={'f197-l-max-' + r.id} /></td>
          <td>{now[r.id]}</td>{res && res.ok ? <td>{res.after[r.id] ?? ''}</td> : null}</tr>)}</tbody></table>
      {!used.length ? <p>{tr('ws.gen7.l_nores')}</p> : null}
      <div className="c4-row"><span>{tr('ws.gen7.l_tasks')}</span><Radio value={who} onChange={setWho} options={[{ v: 'all', label: tr('ws.gen7.l_all') }, { v: 'sel', label: tr('ws.gen7.l_sel', { n: sel.length }) }]} testid="f197-l-who" /></div>
      <p>{tr('ws.gen7.l_note')}</p>
      <div className="c4-row"><Btn kind="primary" disabled={!Object.keys(limits).length} onClick={run} data-testid="f197-l-run">{tr('ws.gen7.l_run')}</Btn><Note msg={msg} testid="f197-l-msg" />
        {res && res.ok && res.unresolved.length ? <Chip kind="warn">{tr('ws.gen7.l_unres', { n: res.unresolved.length })}</Chip> : null}</div>
    </div>
  );
}

function Library({ api, lib, boq }: any) {
  const [pick, setPick] = React.useState({}), [codes, setCodes] = React.useState(true), [pkg, setPkg] = React.useState<any>(null), [act, setAct] = React.useState({}), [err, setErr] = React.useState(''), [msg, setMsg] = React.useState('');
  const ref = React.useRef<any>(null), K = ['methodologies', 'zoneSets', 'templates'];
  const all = K.flatMap((k: any) => (lib[k] || []).map((x: any) => ({ k, x })));
  const exp = () => { const sel = Object.fromEntries(K.map((k: any) => [k, (lib[k] || []).filter((x: any) => (pick as any)[k + ':' + x.id]).map((x: any) => x.id)])); downloadBytes(api, 'generator-library.json', new TextEncoder().encode(JSON.stringify(exportPackage(lib, sel, { withCodes: codes }), null, 1)), 'application/json'); };
  const open = async (e: any) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    let j = null; try { j = JSON.parse(await f.text()); } catch { setErr(tr('ws.gen7.b_json')); setPkg(null); return; }
    const c = checkPackage(j, lib); if (!c.ok) { setErr(c.errors.join('; ')); setPkg(null); return; }
    const plan = importPlan(lib, j, Object.keys((boq && boq.costItems) || {}).concat(((boq && boq.scope) || []).map((s: any) => s.code)));
    setPkg({ name: f.name, j, plan }); setAct(Object.fromEntries(plan.rows.map((r: any) => [r.kind + ':' + r.id, r.action]))); setErr(''); setMsg('');
  };
  const imp = () => { const next = applyImport(lib, pkg.j, act); said(api.setExt('F194', { ...next, zoneSets: (next as any)!.zoneSets.filter((z: any) => !z.fromBoq) }, tr('ws.gen7.undo_import', { f: pkg.name })), tr('ws.gen7.b_done', { n: Object.values(act).filter((v: any) => v !== 'skip').length }), setMsg); setPkg(null); };
  return (
    <div data-testid="f197-library">
      <Sec title={tr('ws.gen7.b_export')}>
        <table className="c4-tbl"><thead><tr><th>{tr('ws.gen7.b_obj')}</th><th>{tr('ws.gen7.b_kind')}</th></tr></thead>
          <tbody>{all.map(({ k, x }: any) => <tr key={k + x.id}><td><Check checked={!!(pick as any)[k + ':' + x.id]} label={x.name} onChange={(v: any) => setPick({ ...pick, [k + ':' + x.id]: v })} testid={'f197-b-pick-' + x.id} /></td><td>{tr('ws.gen7.k_' + k)}{x.fromBoq ? ' · ' + tr('ws.gen7.b_project') : ''}</td></tr>)}</tbody></table>
        <Check checked={codes} label={tr('ws.gen7.b_codes')} onChange={setCodes} />
        <Btn kind="primary" disabled={!Object.values(pick).some(Boolean)} onClick={exp} data-testid="f197-b-export">{tr('ws.gen7.b_export_go')}</Btn>
      </Sec>
      <Sec title={tr('ws.gen7.b_import')}>
        <input ref={ref} type="file" hidden accept=".json" onChange={open} data-testid="f197-b-file" />
        <Btn onClick={() => ref.current && ref.current.click()} data-testid="f197-b-open">{tr('ws.gen7.b_open')}</Btn>
        {err ? <p role="alert" data-testid="f197-b-err">{err}</p> : null}
        {pkg ? <><table className="c4-tbl" data-testid="f197-b-plan"><thead><tr><th>{tr('ws.gen7.b_obj')}</th><th>{tr('ws.gen7.b_kind')}</th><th>{tr('ws.gen7.b_here')}</th><th>{tr('ws.gen7.b_action')}</th></tr></thead>
          <tbody>{pkg.plan.rows.map((r: any) => <tr key={r.kind + r.id}><td>{r.name}</td><td>{tr('ws.gen7.k_' + r.kind)}</td><td>{r.exists ? tr('ws.gen7.b_exists') : '—'}</td>
            <td><select aria-label={tr('ws.gen7.b_action') + ' ' + r.name} value={(act as any)[r.kind + ':' + r.id]} onChange={(e: any) => setAct({ ...act, [r.kind + ':' + r.id]: e.target.value })} data-testid={'f197-b-act-' + r.id}>
              {(r.exists ? ['both', 'replace', 'skip'] : ['add', 'skip']).map((v: any) => <option key={v} value={v}>{tr('ws.gen7.a_' + v)}</option>)}</select></td></tr>)}</tbody></table>
          {pkg.plan.missingCodes.length ? <p data-testid="f197-b-missing">{tr('ws.gen7.b_missing', { n: pkg.plan.missingCodes.length, c: pkg.plan.missingCodes.join(', ') })}</p> : null}
          <Btn kind="primary" onClick={imp} data-testid="f197-b-import">{tr('ws.gen7.b_import_go', { n: Object.values(act).filter((v: any) => v !== 'skip').length })}</Btn></> : null}
        <Note msg={msg} testid="f197-b-msg" />
      </Sec>
    </div>
  );
}

function Scope({ api, boq }: any) {
  const prefs = React.useMemo(() => api.prefs('F186'), [api]), ref = React.useRef<any>(null);
  const [nu, setNu] = React.useState<any>(null), [policy, setPolicy] = React.useState('tag'), [err, setErr] = React.useState(''), [msg, setMsg] = React.useState('');
  if (!boq) return <p>{tr('ws.gen7.s_none')}</p>;
  const open = async (e: any) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    const r = boqRows(await f.arrayBuffer()); if (!r.ok || !r.rows.length) { setErr((r as any).error || tr('ws.gen7.s_empty')); return; }
    const map = (prefs.get('mappings', {}) || {})[mappingKey(r.rows[0])] || boq.mapping || guessMapping(r.rows[0]), sc = scopeFromRows(r.rows, map);
    setNu({ name: f.name, sheet: r.sheet, rows: r.rows.length, sc }); setErr(''); setMsg('');
  };
  const m = nu ? matchScope(boq.scope, nu.sc.scope) : null;
  const go = () => { const scope = updateScope(boq.scope, nu.sc.scope, (policy as any)); said(api.setExt('F186', { ...boq, boq: { file: nu.name, sheet: nu.sheet, rows: nu.rows }, scope, costItems: { ...boq.costItems, ...nu.sc.costItems } }, tr('ws.gen7.undo_scope', { a: boq.boq.file, b: nu.name })), tr('ws.gen7.s_done'), setMsg); setNu(null); };
  return (
    <div data-testid="f197-scope">
      <div className="c4-row"><Kpi label={tr('ws.gen7.s_old')} value={(boq.boq || {}).file || ''} /><Kpi label={tr('ws.gen7.s_new')} value={nu ? nu.name : '—'} testid="f197-s-new" />
        <input ref={ref} type="file" hidden accept=".csv,.xlsx,.xlsm,.txt" onChange={open} data-testid="f197-s-file" /><Btn onClick={() => ref.current && ref.current.click()} data-testid="f197-s-open">{tr('ws.gen7.s_open')}</Btn></div>
      {err ? <p role="alert">{err}</p> : null}
      {m ? <>
        <div className="c4-row"><Kpi label={tr('ws.gen7.s_matched')} value={m.pairs.length} testid="f197-s-matched" /><Kpi label={tr('ws.gen7.s_changed')} value={m.changed.length} testid="f197-s-changed" />
          <Kpi label={tr('ws.gen7.s_added')} value={m.added.length} testid="f197-s-added" /><Kpi label={tr('ws.gen7.s_missing')} value={m.missing.length} testid="f197-s-missing" /></div>
        <div className="c4-row"><span>{tr('ws.gen7.s_policy')}</span><Radio value={policy} onChange={setPolicy} options={[{ v: 'delete', label: tr('ws.gen7.p_delete') }, { v: 'keep', label: tr('ws.gen7.p_keep') }, { v: 'tag', label: tr('ws.gen7.p_tag') }]} testid="f197-s-policy" /></div>
        <p>{tr('ws.gen7.s_note')}</p>
        <Btn kind="primary" onClick={go} data-testid="f197-s-go">{tr('ws.gen7.s_go')}</Btn></> : null}
      <Note msg={msg} testid="f197-s-msg" />
    </div>
  );
}

function Cost({ api, p, cpm, boq }: any) {
  const ext = api.ext('F197') || {}, list = [...(ext.costVersions || []), ...(ext.snapshots || [])];
  const [name, setName] = React.useState(''), [a, setA] = React.useState(''), [b, setB] = React.useState(''), [bind, setBind] = React.useState(''), [msg, setMsg] = React.useState('');
  const va = list.find((v: any) => v.id === a) || list[0], vb = list.find((v: any) => v.id === b) || list[1] || list[0], cmp = va && vb ? compareCost(va, vb) : null;
  const saveExt = (next: any, label?: any, ok?: any) => said(api.setExt('F197', { ...ext, ...next }, label), ok, setMsg);
  const add = () => { if (!boq) return; const v = costVersion(boq, { id: 'cv' + Date.now().toString(36), name: name || tr('ws.gen7.c_new_name', { n: (ext.costVersions || []).length + 1 }) }); saveExt({ costVersions: [...(ext.costVersions || []), v] }, tr('ws.gen7.undo_cv', { n: v.name }), tr('ws.gen7.c_added', { n: v.name })); setName(''); };
  const snap = () => { const at = new Date().toISOString().slice(0, 10), v = snapshot(p, cpm, boq, { id: 'sn' + Date.now().toString(36), name: tr('ws.gen7.c_snap_name', { m: at.slice(0, 7) }), at }); saveExt({ snapshots: [...(ext.snapshots || []), v] }, tr('ws.gen7.undo_cv', { n: v.name }), tr('ws.gen7.c_added', { n: v.name })); };
  const doBind = () => { const v = list.find((x: any) => x.id === (bind || (list[0] || {}).id)); if (!v) return; const r = bindCost(p, boq, v); said(api.commit(r.project, tr('ws.gen7.undo_bind', { n: v.name })), tr('ws.gen7.c_bound', { n: v.name, c: r.changed.length }), setMsg); };
  const bound = p.gen && p.gen.costVersion;
  return (
    <div data-testid="f197-cost">
      <table className="c4-tbl" data-testid="f197-c-list"><thead><tr><th>{tr('ws.gen7.c_version')}</th><th>{tr('ws.gen7.c_source')}</th><th>{tr('ws.gen7.c_items')}</th><th>{tr('ws.gen7.c_total')}</th><th>{tr('ws.gen7.c_bound_h')}</th></tr></thead>
        <tbody>{list.map((v: any) => <tr key={v.id}><td>{v.name}{v.frozen ? ' · ' + tr('ws.gen7.c_frozen') : ''}</td><td>{v.source}</td><td>{v.n}</td><td>{n2(v.total)}</td><td>{bound === v.id ? tr('ws.gen7.c_this') : ''}</td></tr>)}</tbody></table>
      <div className="c4-row"><input type="text" aria-label={tr('ws.gen7.c_name')} placeholder={tr('ws.gen7.c_name')} value={name} onChange={(e: any) => setName(e.target.value)} data-testid="f197-c-name" />
        <Btn disabled={!boq} onClick={add} data-testid="f197-c-add">{tr('ws.gen7.c_add')}</Btn><Btn disabled={!boq} onClick={snap} data-testid="f197-c-snap">{tr('ws.gen7.c_snap')}</Btn></div>
      {list.length ? <div className="c4-row"><span>{tr('ws.gen7.c_bind')}</span><select aria-label={tr('ws.gen7.c_bind')} value={bind || (list[0] || {}).id} onChange={(e: any) => setBind(e.target.value)} data-testid="f197-c-bind">{list.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
        <Btn kind="primary" onClick={doBind} data-testid="f197-c-bind-go">{tr('ws.gen7.c_bind_go')}</Btn></div> : <p>{tr('ws.gen7.c_none')}</p>}
      {cmp ? <Sec title={tr('ws.gen7.c_compare', { a: va.name, b: vb.name, d: (cmp.delta >= 0 ? '+' : '−') + n2(Math.abs(cmp.delta)) })} testid="f197-c-cmp">
        <div className="c4-row"><select aria-label={tr('ws.gen7.c_a')} value={va.id} onChange={(e: any) => setA(e.target.value)} data-testid="f197-c-a">{list.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
          <select aria-label={tr('ws.gen7.c_b')} value={vb.id} onChange={(e: any) => setB(e.target.value)} data-testid="f197-c-b">{list.map((v: any) => <option key={v.id} value={v.id}>{v.name}</option>)}</select>
          <Btn onClick={() => downloadBytes(api, 'cost-compare.xlsx', writeXlsx([{ name: 'Compare', rows: [['Cost item', va.name, vb.name, 'Change', 'State'], ...cmp.rows.map((r: any) => [r.code, r.a ?? '', r.b ?? '', r.change, r.state])] }]), XLSX_MIME)} data-testid="f197-c-export">{tr('ws.gen7.c_export')}</Btn></div>
        <table className="c4-tbl"><thead><tr><th>{tr('ws.gen7.c_code')}</th><th>{va.name}</th><th>{vb.name}</th><th>{tr('ws.gen7.c_change')}</th></tr></thead>
          <tbody>{cmp.rows.filter((r: any) => r.state !== 'same').map((r: any) => <tr key={r.code}><td>{r.code}</td><td>{n2(r.a)}</td><td>{n2(r.b)}</td><td>{r.state === 'new' ? tr('ws.gen7.c_new') : r.state === 'gone' ? tr('ws.gen7.c_gone') : n2(r.change)}</td></tr>)}</tbody></table>
      </Sec> : null}
      <Note msg={msg} testid="f197-c-msg" />
    </div>
  );
}

export default function F197Window({ api, props }: WinWindowProps) {
  useLocale();
  useAppRev(api);
  const p = api.project(), cpm = api.cpm();
  const [tab, setTab] = React.useState((props && props.tab) || 'task');
  React.useEffect(() => { if (props && props.tab) setTab(props.tab); }, [props && props.tab, props && props.token]); // deep link
  const boq = (p && api.ext('F186')) || null, lib = React.useMemo(() => libraryOf(p && api.ext('F194'), boq), [p, api, boq]);
  const start = (api.app && api.app.state && api.app.state.startDate) || '2024-07-15';
  if (!p || !cpm || !cpm.ok) return <div className="c4-win gen-board" data-testid="f197"><p>{tr('ws.gen7.no_cpm')}</p></div>;
  return (
    <div className="c4-win gen-board" data-testid="f197">
      <Tabs value={tab} onChange={setTab} tabs={TABS.map((v: any) => ({ v, label: tr('ws.gen7.tab_' + v) }))} />
      {tab === 'task' ? <Task api={api} p={p} boq={boq} lib={lib} /> : null}
      {tab === 'level' ? <Level api={api} p={p} cpm={cpm} start={start} /> : null}
      {tab === 'library' ? <Library api={api} lib={lib} boq={boq} /> : null}
      {tab === 'scope' ? <Scope api={api} boq={boq} /> : null}
      {tab === 'cost' ? <Cost api={api} p={p} cpm={cpm} boq={boq} /> : null}
    </div>
  );
}
