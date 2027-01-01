// F21 WBS / phases & additional structures: the selector bar 'WBS 1 (Code: struct_main)', the structure tree with roll-ups (start, finish,
// duration, cost, volume by the key-volume rule, resource-hours), phase properties (code, name, parent, priority, manager, phase-level cost
// and material), the phase operations menu (New phase Alt+Ins / Ctrl+Alt+Ins, enclose, add level by field values, copy as project, insert
// project as phase, update phase from project, exclude / include), expand to level (Alt+1..9), additional structures (OBS by hand, RBS by
// resource, structures by fields or by formula with Other, a saved filter on them, main structure), memberships, the WBS-OBS cross view and
// the programme's PBS as a selectable structure. Main-WBS edits rewrite the activities' paths, so the
// Gantt regroups at once; every operation is one api.commit (one undo step, one row in the updates feed).
import React, { useEffect, useMemo, useState } from 'react';
import * as ST from '../logic/structures.ts';
import { savedOf } from '../logic/filterBuilder.ts';
import { solve, fmtWhen } from '../logic/c02common.ts';
import { computeWbsRollup, readWbsCollapsed, writeWbsCollapsed, wbsStorageScope } from '../../analysis/wbs/wbsRollups.ts';
import { Root, Strip, Panel, Seg, Btn, Note, Tag, Field, Table, Menu, Check, inp, lbl, mono } from './c02ui.tsx';
import { keyActivate } from '../../util/keyActivate.ts';
import type { WinWindowProps } from './winApi.ts';

const money: any = (x: any) => (x ? Math.round(x).toLocaleString('en-GB') : '–');
const fmtN: any = (x: any) => (x ? (+x.toFixed(1)).toLocaleString('en-GB') : '–');

export default function F21Window({ api, props: open }: WinWindowProps) {
  const T: any = (k: any, v?: any) => api.t('ws.struct.' + k, v);
  const app: any = api.app, E: any = api.engine(), project: any = api.project();
  const startUTC: any = app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15);
  const spiderOn: any = !!(app.spiderOn && app.spiderOn());
  const [activeCode, setActive] = useState<any>(null);
  useEffect(() => { // P6 Enterprise > OBS (menu and toolbar) opens on the first OBS, also when the window is open already
    if (!open || open.type !== 'OBS') return;
    const p: any = api.project(), o: any = p ? ST.structureList(p).find((x: any) => x.type === 'OBS') : null;
    if (o) setActive(o.code);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const [level, setLevel] = useState<any>(null);
  const scopeKey: any = 'f21:' + wbsStorageScope(project);
  const [collapsed, setCollapsed] = useState(() => readWbsCollapsed(scopeKey));
  useEffect(() => { setCollapsed(readWbsCollapsed(scopeKey)); }, [scopeKey]);
  const toggleCollapsed: any = (code: any) => setCollapsed((c: any) => {
    const next: any = { ...c, [code]: !c[code] };
    writeWbsCollapsed(scopeKey, next);
    return next;
  });
  const [showActs, setShowActs] = useState(false);
  const [sel, setSel] = useState<any[]>([]); // node codes
  const [selAct, setSelAct] = useState<any[]>([]); // activity ids
  const [menu, setMenu] = useState<any>(null);
  const [msg, setMsg] = useState<any>(null);
  const [builder, setBuilder] = useState<any>(null); // { name, fields: [], delimiter, filterField, filterValue, sort, includeNew, byFormula, formula, useFilter, filterName }
  const [crossObs, setCrossObs] = useState('');
  const [other, setOther] = useState<any>({ mode: null, list: [], pick: '' });
  const solved: any = useMemo(() => { try { return project ? solve(project, ({ E, spider: spiderOn, startUTC } as any)) : null; } catch { return null; } }, [project, spiderOn, startUTC]);
  if (!project) return <Root testid="f21"><div style={{ padding: 16 }}>{T('no_project')}</div></Root>;
  const structs: any = ST.structureList(project);
  const selectable: any = ST.selectorList(project); // the structures and the programme's PBS
  const s: any = selectable.find((x: any) => x.code === (activeCode || (project.ext && project.ext.F21 && project.ext.F21.active))) || structs[0];
  const tree: any = ST.treeOf(project, s, { E, cpm: api.cpm(), day0: startUTC }); // the CPM the screens show, as F24 filters on it
  const attrsAll: any = ((project.ext && project.ext.F21 && project.ext.F21.attrs) || {})[s.code] || {};
  const names: any = new Map(project.activities.map((a: any) => [a.id, a]));
  const kind: any = solved ? solved.kind : 'day';
  const maxLevel: any = Math.max(1, ...tree.nodes.map((x: any) => x.level));
  const commit: any = (r: any, label: any) => {
    if (r.error) { setMsg({ kind: 'bad', text: r.error }); return false; }
    const c: any = api.commit(r.project, label);
    if (!c || !c.ok) { setMsg({ kind: 'bad', text: (c && c.error) || T('commit_failed') }); return false; }
    setMsg({ kind: 'ok', text: T('applied', { label }) }); return true;
  };
  const extOnly: any = (r: any, label: any) => { // feature data only (structures, attributes): no re-solve
    if (r.error) { setMsg({ kind: 'bad', text: r.error }); return false; }
    api.setExt('F21', r.project.ext.F21, label);
    const changedActs: any = r.project.activities !== project.activities;
    if (changedActs) return commit({ project: r.project }, label);
    setMsg({ kind: 'ok', text: T('applied', { label }) }); return true;
  };
  const cur: any = tree.nodes.find((x: any) => x.code === sel[0]) || null;
  const isMain: any = s.kind === 'main';
  // ---- rows: nodes (with roll-ups), activities under them when asked, expand to level
  const hiddenBy: any = (x: any) => { for (let p = x.parent ? tree.byCode.get(x.parent) : null; p; p = p.parent ? tree.byCode.get(p.parent) : null) if (collapsed[p.code] || (level != null && p.level >= level)) return true; return false; };
  const cpmNow: any = api.cpm ? api.cpm() : null;
  const rows: any = [];
  const rollOf: any = (x: any) => {
    const base: any = ST.rollup(project, x.all, { solved, nodeCodes: subtreeCodes(tree, x), attrsOf: (c: any) => attrsAll[c] } as any);
    const actsFor: any = x.all.map((id: any) => names.get(id)).filter(Boolean);
    const wr: any = computeWbsRollup(project, actsFor, cpmNow, { startISO: startUTC, phaseCost: base.phaseCost });
    return { ...base, cost: wr.totalCost, actCost: wr.actCost, pctComplete: wr.pctComplete, minTotalFloat: wr.minTotalFloat };
  };
  const rootBase: any = ST.rollup(project, project.activities.map((a: any) => a.id), { solved, nodeCodes: tree.nodes.map((x: any) => x.code), attrsOf: (c: any) => attrsAll[c] } as any);
  const rootWr: any = computeWbsRollup(project, project.activities, cpmNow, { startISO: startUTC, phaseCost: rootBase.phaseCost });
  const root: any = { ...rootBase, cost: rootWr.totalCost, actCost: rootWr.actCost, pctComplete: rootWr.pctComplete, minTotalFloat: rootWr.minTotalFloat };
  rows.push({ id: '~root', kind: 'root', code: '', name: project.name || T('project'), level: 0, parent: '', r: root, wd: ST.workingDays(project, solved, project.activities.map((a: any) => a.id)) });
  for (const x of tree.nodes) {
    if (hiddenBy(x)) continue;
    rows.push({ id: x.code, kind: 'node', code: x.code, name: x.name, level: x.level, parent: x.parent || '', count: x.all.length, r: rollOf(x), wd: ST.workingDays(project, solved, x.all), hasKids: x.children.length > 0 || (showActs && (x.acts.length > 0 || (x.objs || []).length > 0 || (x.projects || []).length > 0)) });
    if (showActs && !collapsed[x.code] && !(level != null && x.level >= level)) for (const o of ST.nodeObjects(project, x)) rows.push({ id: 'o:' + x.code + ':' + o.code, kind: 'obj', code: o.code, name: o.name + ' · ' + T('obj_' + o.type), level: x.level + 1, parent: x.code, r: ST.rollup(project, []) });
    if (showActs && !collapsed[x.code] && !(level != null && x.level >= level)) for (const id of x.acts) { const a = names.get(id); const ar = computeWbsRollup(project, a ? [a] : [], cpmNow, { startISO: startUTC }); rows.push({ id: 'a:' + id, kind: 'act', code: id, name: a.name, level: x.level + 1, parent: x.code, r: { ...ST.rollup(project, [id], ({ solved } as any)), cost: ar.totalCost, pctComplete: ar.pctComplete, minTotalFloat: ar.minTotalFloat }, wd: ST.workingDays(project, solved, [id]) }); }
  }
  if (tree.loose.length && showActs) for (const id of tree.loose) { const a = names.get(id); const ar = computeWbsRollup(project, a ? [a] : [], cpmNow, { startISO: startUTC }); rows.push({ id: 'a:' + id, kind: 'act', code: id, name: a.name, level: 1, parent: T('unassigned'), r: { ...ST.rollup(project, [id], ({ solved } as any)), cost: ar.totalCost, pctComplete: ar.pctComplete, minTotalFloat: ar.minTotalFloat } }); }
  const cols: any = [
    { k: 'code', label: T('code'), w: '62px', mono: true, render: (r: any) => (r.kind === 'act' || r.kind === 'obj' ? <span style={{ color: 'var(--muted)' }}>{r.code}</span> : <b>{r.code}</b>) },
    { k: 'name', label: T('node'), w: 'minmax(170px,2fr)', render: (r: any) => (
      <span style={{ paddingLeft: r.level * 14, fontWeight: r.kind === 'act' || r.kind === 'obj' ? 400 : 600, color: r.kind === 'act' || r.kind === 'obj' ? 'var(--muted)' : 'var(--text)' }}>
        {r.kind === 'node' ? <button type="button" data-testid={'f21-tog-' + r.code} onClick={(e: any) => { e.stopPropagation(); toggleCollapsed(r.code); }} style={{ border: 0, background: 'transparent', cursor: 'pointer', width: 14, padding: 0, color: 'var(--muted)' }}>{r.hasKids ? (collapsed[r.code] ? '▸' : '▾') : '·'}</button> : null}
        {r.name}
      </span>) },
    { k: 'parent', label: T('parent'), w: '50px', mono: true },
    { k: 'level', label: T('lvl'), w: '30px', align: 'right', mono: true },
    { k: 'count', label: T('acts'), w: '38px', align: 'right', mono: true, render: (r: any) => (r.kind === 'act' || r.kind === 'obj' ? '' : r.r.count) },
    { k: 'start', label: T('start'), w: kind === 'spider' ? '104px' : '78px', mono: true, render: (r: any) => fmtWhen(r.r.start, kind, 'h:mm') },
    { k: 'finish', label: T('finish'), w: kind === 'spider' ? '104px' : '78px', mono: true, render: (r: any) => fmtWhen(r.r.finish, kind, 'h:mm') },
    { k: 'dur', label: T('dur'), w: '44px', align: 'right', mono: true, render: (r: any) => (r.wd != null ? r.wd : r.r.days != null ? r.r.days + 'cd' : '–') },
    { k: 'pct', label: '%', w: '46px', align: 'right', mono: true, render: (r: any) => (r.r.pctComplete != null ? `${r.r.pctComplete}%` : '–') },
    { k: 'tf', label: 'Min TF', w: '50px', align: 'right', mono: true, render: (r: any) => (r.r.minTotalFloat != null ? `${r.r.minTotalFloat}d` : '–') },
    { k: 'cost', label: T('cost'), w: '74px', align: 'right', mono: true, render: (r: any) => money(r.r.cost) },
    { k: 'vol', label: T('vol'), w: '70px', align: 'right', mono: true, render: (r: any) => (r.r.volume ? fmtN(r.r.volume) + ' ' + (r.r.volUnit || '') : '–') },
    { k: 'rh', label: T('res_h'), w: '56px', align: 'right', mono: true, render: (r: any) => fmtN(r.r.resHours) },
  ];
  // ---- operations
  const at: any = cur ? cur.path : null;
  const ops: any = {
    new_same: () => commit(ST.newPhase(project, { at, name: T('new_phase_name') }), T('op_new_same')),
    new_below: () => (at ? commit(ST.newPhase(project, { at, below: true, name: T('new_phase_name') }), T('op_new_below')) : setMsg({ kind: 'bad', text: T('pick_phase') })),
    enclose: () => commit(ST.enclose(project, { paths: sel.map((c: any) => tree.byCode.get(c)).filter(Boolean).map((x: any) => x.path) as any, ids: selAct as any, name: T('new_phase_name') } as any), T('op_enclose')),
    level: (field: any) => (at ? commit(ST.addLevelByField(project, at, field), T('op_level', { field: (ST.FIELDS as any)[field].label })) : setMsg({ kind: 'bad', text: T('pick_phase') })),
    del: () => (at ? commit(ST.deletePhase(project, at), T('op_delete')) : null),
    copy: async () => {
      if (!at) { setMsg({ kind: 'bad', text: T('pick_phase') }); return; }
      const r: any = ST.phaseAsProject(project, at); if (r.error) { setMsg({ kind: 'bad', text: r.error }); return; }
      try {
        const p: any = await app.projApi.createProject({ project: r.project, name: r.project.name, startDate: new Date(startUTC).toISOString().slice(0, 10) } as any);
        if (app.projLoad) await app.projLoad();
        api.log('data', T('op_copy'), p.code + ' · ' + r.count);
        setMsg({ kind: 'ok', text: T('copied', { code: p.code, n: r.count }) });
      } catch (e: any) { setMsg({ kind: 'bad', text: String((e && e.message) || e) }); }
    },
    insert: async () => { const list = await app.projApi.projects(); setOther({ mode: 'insert', list, pick: '' }); },
    update: async () => {
      const ins: any = (((project.ext || {}).F21 || {}).inserted || {})[at];
      if (!ins || !ins.projectId) { setMsg({ kind: 'bad', text: T('not_inserted') }); return; }
      const loaded: any = await loadLatest(app, ins.projectId);
      if (!loaded) { setMsg({ kind: 'bad', text: T('source_gone') }); return; }
      commit(ST.updatePhaseFromProject(project, at, loaded.project), T('op_update'));
    },
    exclude: () => (s.kind !== 'main' ? extOnly(ST.updateStructure(project, s.code, { hidden: !s.hidden }), s.hidden ? T('op_include') : T('op_exclude')) : setMsg({ kind: 'bad', text: T('main_stays') })),
  };
  const doInsert: any = async () => {
    const p: any = other.list.find((x: any) => String(x.id) === other.pick); if (!p) return;
    const loaded: any = await loadLatest(app, p.id);
    if (!loaded) { setMsg({ kind: 'bad', text: T('source_gone') }); return; }
    if (commit(ST.insertProjectAsPhase(project, loaded.project, { name: p.name, source: { projectId: p.id, cutoffId: loaded.cutoffId } } as any), T('op_insert'))) setOther({ mode: null, list: [], pick: '' });
  };
  const onKey: any = (e: any) => {
    if (e.altKey && e.key === 'Insert') { e.preventDefault(); if (e.ctrlKey) ops.new_below(); else ops.new_same(); }
    else if (e.altKey && /^[1-9]$/.test(e.key)) { e.preventDefault(); setLevel(+e.key); }
  };
  const menuItems: any = [
    { k: 'new_same', label: T('op_new_same'), key: 'Alt+Ins', disabled: !isMain }, { k: 'new_below', label: T('op_new_below'), key: 'Ctrl+Alt+Ins', disabled: !isMain || !cur },
    { k: 'enclose', label: T('op_enclose'), disabled: !isMain || (!sel.length && !selAct.length) }, { k: 'del', label: T('op_delete'), disabled: !isMain || !cur },
    { sep: true }, { k: 'exclude', label: s.hidden ? T('op_include') : T('op_exclude'), disabled: isMain || s.kind === 'programme' },
    ...Object.keys(ST.FIELDS).map((f: any) => ({ k: 'level:' + f, label: T('op_level', { field: (ST.FIELDS as any)[f].label }), disabled: !isMain || !cur })),
    { sep: true }, { k: 'copy', label: T('op_copy'), disabled: !isMain || !cur }, { k: 'insert', label: T('op_insert'), disabled: !isMain }, { k: 'update', label: T('op_update'), disabled: !isMain || !cur },
  ];
  const pick: any = (k: any) => { if (k.startsWith('level:')) ops.level(k.slice(6)); else if (ops[k]) ops[k](); };
  // ---- properties of the selected node
  const props: any = cur && (isMain || s.kind === 'manual') ? (
    <Panel testid="f21-props" title={T('props') + ' · ' + cur.code} sub={T('stable_code')}>
      <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr', gap: 8 }}>
        <Field label={T('code')}><input readOnly style={{ ...inp, background: 'var(--card-2)' }} value={cur.code} /></Field>
        <Field label={T('name')}><input style={inp} data-testid="f21-name" key={cur.code + cur.name} defaultValue={cur.name} onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
          onBlur={(e: any) => { if (e.target.value === cur.name) return; if (isMain) commit(ST.renamePhase(project, cur.path, e.target.value), T('op_rename')); else extOnly(ST.updateStructure(project, s.code, { nodes: (s.nodes || []).map((x: any) => (x.code === cur.code ? { ...x, name: e.target.value } : x)) }), T('op_rename')); }} /></Field>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginTop: 6 }}>
        <Field label={T('parent')}><input readOnly style={{ ...inp, background: 'var(--card-2)' }} value={cur.parent ? cur.parent + ' · ' + tree.byCode.get(cur.parent).name : T('top')} /></Field>
        <Field label={T('priority')}><input style={{ ...inp, textAlign: 'right' }} data-testid="f21-priority" key={'p' + cur.code + (attrsAll[cur.code] || {}).priority} defaultValue={(attrsAll[cur.code] || {}).priority ?? ''} onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
          onBlur={(e: any) => { if (String((attrsAll[cur.code] || {}).priority ?? '') !== e.target.value) extOnly(ST.setPhaseAttrs(project, s.code, cur.code, { priority: e.target.value === '' ? null : Number(e.target.value) }), T('op_attrs')); }} /></Field>
        <Field label={T('manager')}><input style={inp} data-testid="f21-manager" key={'m' + cur.code + (attrsAll[cur.code] || {}).manager} defaultValue={(attrsAll[cur.code] || {}).manager || ''} onKeyDown={(e: any) => e.key === 'Enter' && e.target.blur()}
          onBlur={(e: any) => { if (((attrsAll[cur.code] || {}).manager || '') !== e.target.value) extOnly(ST.setPhaseAttrs(project, s.code, cur.code, { manager: e.target.value }), T('op_attrs')); }} /></Field>
      </div>
      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{T('priority_note')}</div>
      {isMain ? <Btn testid="f21-phase-props" onClick={() => api.open('F104', { kind: 'phase', ids: [cur.code] })}>{api.t('ws.pr.g_props')}</Btn> : null}
      <PhaseEntries T={T} entries={(attrsAll[cur.code] || {}).costs || []} testid="f21-costs" title={T('phase_cost')} onChange={(costs: any) => extOnly(ST.setPhaseAttrs(project, s.code, cur.code, { costs }), T('op_attrs'))} />
      <PhaseEntries T={T} entries={(attrsAll[cur.code] || {}).mats || []} testid="f21-mats" title={T('phase_mat')} onChange={(mats: any) => extOnly(ST.setPhaseAttrs(project, s.code, cur.code, { mats }), T('op_attrs'))} />
      {(() => { const r = rollOf(cur); return (
        <div data-testid="f21-rollup" style={{ ...mono, fontSize: 12, background: 'var(--card)', borderRadius: 8, padding: 8, marginTop: 8, lineHeight: 1.6 }}>
          {T('r_acts')} {money(r.actCost)}<br />{T('r_phase')} {money(r.phaseCost)}<br /><b>{T('r_total')} {money(r.cost)}</b> <Tag kind="ok">{T('no_double')}</Tag>
        </div>); })()}
    </Panel>
  ) : null;
  const selActObj: any = selAct.length === 1 ? names.get(selAct[0]) : null;
  const memberPanel: any = selActObj ? (
    <Panel testid="f21-member" title={T('membership') + ' · ' + selActObj.id} sub={selActObj.name}>
      {structs.map((x: any) => {
        const tr: any = ST.treeOf(project, x), node: any = tr.nodes.find((nd: any) => nd.acts.includes(selActObj.id));
        return (
          <div key={x.code} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, marginBottom: 4 }}>
            <span style={{ ...mono, width: 130 }}>{x.name}</span>
            {x.kind === 'main' ? (
              <select style={{ ...inp, flex: 1 }} data-testid={'f21-move-' + x.code} value={node ? node.path : ''} onChange={(e: any) => commit(ST.moveActivities(project, [selActObj.id], e.target.value), T('op_move', { id: selActObj.id }))}>
                <option value="">{T('unassigned')}</option>{tr.nodes.map((nd: any) => <option key={nd.code} value={nd.path}>{nd.code} · {nd.path}</option>)}
              </select>
            ) : x.kind === 'manual' ? (
              <select style={{ ...inp, flex: 1 }} data-testid={'f21-assign-' + x.code} value={node ? node.code : ''} onChange={(e: any) => commit(ST.assignMember(project, x.code, selActObj.id, e.target.value), T('op_assign', { id: selActObj.id }))}>
                <option value="">{T('unassigned')}</option>{tr.nodes.map((nd: any) => <option key={nd.code} value={nd.code}>{nd.code} · {nd.name}</option>)}
              </select>
            ) : <span style={{ color: 'var(--muted)' }}>{node ? node.name : '–'} <i>({x.kind === 'resources' ? T('derived_res') : T('derived_fields')})</i></span>}
          </div>
        );
      })}
    </Panel>
  ) : null;
  const structTable: any = (
    <Panel testid="f21-structs" title={T('structures')} sub={T('structures_sub')}>
      <Table cols={[{ k: 'code', label: T('code'), w: '96px', mono: true }, { k: 'name', label: T('name'), w: '1fr', render: (r: any) => <b>{r.name}</b> }, { k: 'type', label: T('type'), w: '50px', mono: true },
        { k: 'kind', label: T('kind'), w: '70px', render: (r: any) => T('kind_' + r.kind) }, { k: 'nodes', label: T('nodes'), w: '44px', align: 'right', mono: true, render: (r: any) => ST.treeOf(project, r).nodes.length }, { k: 'h', label: '', w: '64px', render: (r: any) => (r.hidden ? <Tag>{T('excluded')}</Tag> : r.main ? <Tag kind="ok">{T('main_tag')}</Tag> : '') }]}
        rows={structs.map((x: any) => ({ ...x, id: x.code }))} selected={[s.code]} onSelect={(k: any) => { setActive(k); setSel([]); }} rowTestid={(r: any) => 'f21-struct-' + r.code} />
      <div style={{ display: 'flex', gap: 4, marginTop: 8, flexWrap: 'wrap' }}>
        <Btn testid="f21-add-obs" onClick={() => { const r = ST.addStructure(project, { name: 'OBS ' + (structs.filter((x: any) => x.type === 'OBS').length + 1), type: 'OBS' }); if (extOnly(r, T('op_add_struct'))) setActive(r.code); }}>+ OBS</Btn>
        {s.type === 'OBS' ? <Btn testid="f21-obs-access" onClick={() => api.open('F74')}>{api.t('ws.p6mode.obs_access')}</Btn> : null /* P6 OBS: user access is part of the OBS dialog; here it lives in F74 */}
        <Btn testid="f21-add-mbs" onClick={() => { const r = ST.addStructure(project, { name: 'MBS ' + (structs.filter((x: any) => x.type === 'MBS').length + 1), type: 'MBS' }); if (extOnly(r, T('op_add_struct'))) setActive(r.code); }}>+ MBS</Btn>
        <Btn testid="f21-add-fields" onClick={() => setBuilder({ name: T('by_fields_name'), fields: ['discipline'], delimiter: ' > ', filterField: '', filterValue: '', sort: 'asc', includeNew: true, byFormula: false, formula: '', useFilter: false, filterName: '' })}>+ {T('by_fields')}</Btn>
        <Btn testid="f21-make-main" disabled={s.kind === 'main' || s.kind === 'programme' || !!s.main} title={T('make_main_note')} onClick={() => extOnly(ST.setMainStructure(project, s.code), T('op_make_main'))}>{T('make_main')}</Btn>
      </div>
    </Panel>
  );
  const builderPanel: any = builder ? (
    <Panel testid="f21-builder" title={T('by_fields')} sub={T('builder_sub')}>
      <Field label={T('name')}><input style={inp} data-testid="f21-b-name" value={builder.name} onChange={(e: any) => setBuilder({ ...builder, name: e.target.value })} /></Field>
      <div style={{ ...lbl, marginTop: 6 }}>FieldCodes</div>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
        {builder.fields.map((f: any, i: any) => <Tag key={f + i} kind="ink">{builder.byFormula ? f : (ST.FIELDS as any)[f].label} <span style={{ cursor: 'pointer' }} onClick={() => setBuilder({ ...builder, fields: builder.fields.filter((_: any, j: any) => j !== i) })} role="button" tabIndex={0} onKeyDown={keyActivate(() => setBuilder({ ...builder, fields: builder.fields.filter((_: any, j: any) => j !== i) }))}>×</span></Tag>)}
        {builder.byFormula ? (
          <input style={{ ...inp, height: 22, flex: 1, minWidth: 140 }} data-testid="f21-b-formula" placeholder={T('formula_hint')} value={builder.formula} onChange={(e: any) => setBuilder({ ...builder, formula: e.target.value })}
            onKeyDown={(e: any) => { if (e.key === 'Enter' && builder.formula.trim()) setBuilder({ ...builder, fields: [...builder.fields, builder.formula.trim()], formula: '' }); }} />
        ) : (
          <select style={{ ...inp, height: 22 }} data-testid="f21-b-field" value="" onChange={(e: any) => e.target.value && setBuilder({ ...builder, fields: [...builder.fields, e.target.value] })}>
            <option value="">+ {T('field')}</option>{Object.entries(ST.FIELDS).map(([k, f]: any) => <option key={k} value={k}>{f.label}</option>)}
          </select>
        )}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr 1fr', gap: 6, marginTop: 6 }}>
        <Field label={T('delimiter')}><input style={inp} value={builder.delimiter} onChange={(e: any) => setBuilder({ ...builder, delimiter: e.target.value })} /></Field>
        <Field label={T('filter')}><select style={inp} value={builder.filterField} onChange={(e: any) => setBuilder({ ...builder, filterField: e.target.value })}><option value="">{T('not_filtered')}</option>{Object.entries(ST.FIELDS).map(([k, f]: any) => <option key={k} value={k}>{f.label}</option>)}</select></Field>
        <Field label={T('equals')}><input style={inp} value={builder.filterValue} disabled={!builder.filterField} onChange={(e: any) => setBuilder({ ...builder, filterValue: e.target.value })} /></Field>
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 6 }}>
        <Seg value={builder.sort} onChange={(v: any) => setBuilder({ ...builder, sort: v })} options={[{ k: 'asc', label: T('sort_asc') }, { k: 'desc', label: T('sort_desc') }]} />
        <Check checked={builder.includeNew} onChange={(v: any) => setBuilder({ ...builder, includeNew: v })} testid="f21-b-new">{T('include_new')}</Check>
        <Check checked={builder.byFormula} onChange={(v: any) => setBuilder({ ...builder, byFormula: v, fields: [], formula: '' })} testid="f21-b-formula-on">{T('by_formula')}</Check>
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 6 }}>
        <Check checked={builder.useFilter} onChange={(v: any) => setBuilder({ ...builder, useFilter: v })} testid="f21-b-use-filter">{T('use_filter')}</Check>
        <select style={{ ...inp, flex: 1 }} data-testid="f21-b-filter-name" disabled={!builder.useFilter} value={builder.filterName} onChange={(e: any) => setBuilder({ ...builder, filterName: e.target.value })}>
          <option value="">{T('saved_filter')}</option>{savedOf(project).map((f: any) => <option key={f.name} value={f.name}>{f.name}</option>)}
        </select>
      </div>
      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{T('other_note')}</div>
      <div style={{ display: 'flex', gap: 6, marginTop: 8, justifyContent: 'flex-end' }}>
        <Btn onClick={() => setBuilder(null)}>{T('cancel')}</Btn>
        <Btn kind="primary" testid="f21-b-create" disabled={!builder.fields.length} onClick={() => {
          const r: any = ST.addStructure(project, { name: builder.name, type: 'WBS', kind: 'fields', byFields: { fields: builder.fields, delimiter: builder.delimiter || ' > ', filter: builder.filterField ? { field: builder.filterField, value: builder.filterValue } : null, sort: builder.sort, includeNew: builder.includeNew, byFormula: builder.byFormula, useFilter: builder.useFilter, filterName: builder.useFilter ? builder.filterName : '' } as any } as any);
          if (extOnly(r, T('op_add_struct'))) { setActive(r.code); setBuilder(null); }
        }}>{T('create')}</Btn>
      </div>
    </Panel>
  ) : null;
  const obsList: any = structs.filter((x: any) => x.type === 'OBS');
  const cross: any = obsList.length ? (
    <Panel testid="f21-cross" title={T('cross')} sub={T('cross_sub')} right={<select style={{ ...inp, height: 22 }} value={crossObs || obsList[0].code} onChange={(e: any) => setCrossObs(e.target.value)}>{obsList.map((o: any) => <option key={o.code} value={o.code}>{o.name}</option>)}</select>}>
      {(() => {
        const ob: any = obsList.find((o: any) => o.code === (crossObs || obsList[0].code)), ot: any = ST.treeOf(project, ob), mt: any = ST.mainTree(project);
        const list: any = project.activities.map((a: any) => ({ id: a.id, name: a.name, wbs: (mt.nodes.find((nd: any) => nd.acts.includes(a.id)) || {}).name || '–', resp: (ot.nodes.find((nd: any) => nd.acts.includes(a.id)) || {}).name || '' })).filter((r: any) => r.resp);
        return <Table testid="f21-cross-table" cols={[{ k: 'id', label: 'ID', w: '46px', mono: true }, { k: 'name', label: T('activity'), w: '1fr' }, { k: 'wbs', label: T('wbs_node'), w: '1fr' }, { k: 'resp', label: T('responsible'), w: '110px', render: (r: any) => <Tag kind="ok">{r.resp}</Tag> }]} rows={list} empty={T('cross_empty')} maxHeight={160} />;
      })()}
    </Panel>
  ) : null;
  return (
    <Root testid="f21">
      <div tabIndex={0} onKeyDown={onKey} style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="f21-keys">
        <Strip title={T('title')} sub={<span style={{ fontSize: 11.5 }}>{isMain ? T('main_sub') : T('extra_sub')}</span>}>
          <span style={lbl}>{T('structure')}</span>
          <select style={{ ...inp, minWidth: 230 }} aria-label={T('structure')} data-testid="f21-selector" value={s.code} onChange={(e: any) => { setActive(e.target.value); setSel([]); }}>
            {selectable.map((x: any) => <option key={x.code} value={x.code}>{ST.structLabel(x)} · {x.type}{x.hidden ? ' · ' + T('excluded') : ''}</option>)}
          </select>
          <span style={lbl}>{T('level')}</span>
          <select style={{ ...inp, minWidth: '5rem' }} aria-label={T('level')} data-testid="f21-level" value={level == null ? '' : String(level)} onChange={(e: any) => setLevel(e.target.value === '' ? null : +e.target.value)}>
            <option value="">{T('all_levels')}</option>{Array.from({ length: Math.max(maxLevel, 3) }, (_: any, i: any) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
          </select>
          <Check testid="f21-show-acts" checked={showActs} onChange={setShowActs}>{T('show_acts')}</Check>
          <Btn kind="ink" testid="f21-phase-menu" onClick={(e: any) => { const b = e.currentTarget.getBoundingClientRect(); setMenu({ x: b.left, y: b.bottom + 4 }); }}>{T('phase')} ▾</Btn>
          <Btn testid="f21-new-phase" disabled={!isMain} onClick={ops.new_same} title="Alt+Ins">+ {T('new_phase')}</Btn>
        </Strip>
        <div className="c02-split" style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 360px', gap: 10, padding: 10, overflow: 'auto' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
            <Panel testid="f21-tree" title={ST.structLabel(s)} sub={s.hidden ? T('excluded_note') : isMain ? T('tree_main_note') : s.kind === 'programme' ? T('pbs_note') : T('tree_note')} bodyStyle={{ padding: 0 }}>
              <Table cols={cols} rows={rows} rowKey={(r: any) => r.id} selected={[...sel, ...selAct.map((id: any) => 'a:' + id)]} rowTestid={(r: any) => 'f21-row-' + r.id.replace(/[^\w.:~-]/g, '_')} maxHeight={420}
                onSelect={(k: any, e: any) => {
                  const multi: any = e && (e.ctrlKey || e.metaKey);
                  if (k.startsWith('a:')) { const id = k.slice(2); setSelAct(multi ? (selAct.includes(id) ? selAct.filter((x: any) => x !== id) : [...selAct, id]) : [id]); if (!multi) setSel([]); }
                  else if (k !== '~root' && !k.startsWith('o:')) { setSel(multi ? (sel.includes(k) ? sel.filter((x: any) => x !== k) : [...sel, k]) : [k]); if (!multi) setSelAct([]); }
                }}
                onMenu={(k: any, e: any) => { if (k !== '~root' && !k.startsWith('a:') && !k.startsWith('o:') && !sel.includes(k)) setSel([k]); setMenu({ x: e.clientX, y: e.clientY }); }}
                rowStyle={(r: any) => (r.kind === 'root' ? { background: 'var(--card)', fontWeight: 700 } : {})} />
              {s.kind === 'manual' ? (
                <div style={{ padding: 8, borderTop: '1px solid var(--line)', display: 'flex', gap: 6 }}>
                  <Btn testid="f21-add-node" onClick={() => extOnly(ST.addNode(project, s.code, { name: T('new_node'), parent: cur ? cur.code : null }), T('op_add_node'))}>+ {T('node_btn')}</Btn>
                  <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{T('manual_note')}</span>
                </div>
              ) : null}
            </Panel>
            {other.mode === 'insert' ? (
              <Panel testid="f21-insert" title={T('op_insert')} sub={T('insert_sub')}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <select style={{ ...inp, flex: 1 }} data-testid="f21-insert-pick" value={other.pick} onChange={(e: any) => setOther({ ...other, pick: e.target.value })}>
                    <option value="">—</option>{other.list.map((p: any) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
                  </select>
                  <Btn kind="primary" testid="f21-insert-go" disabled={!other.pick} onClick={doInsert}>{T('insert')}</Btn>
                  <Btn onClick={() => setOther({ mode: null, list: [], pick: '' })}>{T('cancel')}</Btn>
                </div>
              </Panel>
            ) : null}
            {cross}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
            {builderPanel}
            {props}
            {memberPanel}
            {structTable}
          </div>
        </div>
        {msg ? <div style={{ borderTop: '1px solid var(--line)', padding: '8px 12px', background: 'var(--card)' }}><Note kind={msg.kind} testid="f21-msg">{msg.text}</Note></div> : null}
      </div>
      <Menu testid="f21-menu" at={menu} items={menuItems} onPick={pick} onClose={() => setMenu(null)} />
    </Root>
  );
}

function subtreeCodes(tree: any, x: any) { const out = [x.code]; for (const c of x.children || []) out.push(...subtreeCodes(tree, tree.byCode.get(c))); return out; }
async function loadLatest(app: any, projectId: any) {
  try {
    const list: any = await app.projApi.projects(), p: any = list.find((x: any) => x.id === projectId);
    if (!p || !p.cutoffs || !p.cutoffs.length) return null;
    const c: any = p.cutoffs[p.cutoffs.length - 1], v: any = await app.projApi.loadVersion(c.id);
    return v && v.project ? { project: v.project, cutoffId: c.id } : null;
  } catch { return null; }
}
// phase-level cost or material entries: name, Plan, Fact, Total, Contr, Risk
function PhaseEntries({ T, entries, onChange, testid, title }: any) {
  const [rows, setRows] = useState<any>(null);
  const list: any = rows || entries;
  const set: any = (i: any, k: any, v: any) => { const next = list.map((e: any, j: any) => (j === i ? { ...e, [k]: k === 'name' ? v : (v === '' ? '' : Number(v)) } : e)); setRows(next); };
  return (
    <div data-testid={testid} style={{ marginTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={lbl}>{title}</span><span style={{ flex: 1 }} />
        <Btn testid={testid + '-add'} onClick={() => setRows([...list, { name: '', plan: '', fact: '', total: '', contr: '', risk: '' }])}>+</Btn>
        {rows ? <Btn kind="primary" testid={testid + '-save'} onClick={() => { onChange(rows.filter((e: any) => e.name || e.plan || e.total)); setRows(null); }}>{T('save')}</Btn> : null}
      </div>
      {list.length ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1.4fr repeat(5, 1fr)', gap: 3, marginTop: 4 }}>
          {['name', 'plan', 'fact', 'total', 'contr', 'risk'].map((k: any) => <span key={k} style={{ ...lbl, fontSize: 8.5 }}>{T('e_' + k)}</span>)}
          {list.map((e: any, i: any) => ['name', 'plan', 'fact', 'total', 'contr', 'risk'].map((k: any) => <input key={i + k} data-testid={testid + '-' + i + '-' + k} style={{ ...inp, height: 22, fontSize: 11, textAlign: k === 'name' ? 'left' : 'right' }} value={e[k] ?? ''} onChange={(ev: any) => set(i, k, ev.target.value)} />))}
        </div>
      ) : <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>–</div>}
    </div>
  );
}
