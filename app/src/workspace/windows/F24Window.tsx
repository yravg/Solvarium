// F24 Filter builder: value conditions, entries, beam, topology, selection and link filters, saved filters on the project, sort. The active
// filter goes to the view bus (the table F09 shows it with status-bar chips) and, on request, to the Gantt (app.showInGantt). Logic:
// workspace/logic/filterBuilder.js. Keys (window focused): Alt+F apply, Alt+V by value, Alt+S only selected, Alt+H hide selected, Alt+I invert,
// Alt+C cancel filters, Alt+O sort asc / desc, Alt+Shift+O initial order.
import React, { useEffect, useMemo, useState } from 'react';
import { useC01Css } from '../components/c01css.ts';
import { useBus, bus } from '../components/useBus.js';
import { OPS, evalFilter, savedOf, saveFilter, removeFilter, describe } from '../logic/filterBuilder.ts';
import { catalog } from '../logic/tableEngine.ts';
import { openEndSets } from '../../analysis/gantt/filters.ts';
import { lookahead, lookaheadSheet, WEEKS } from '../../analysis/lookahead/lookahead.ts';
import { writeXlsx, download, XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import { addStrings } from '../../i18n/index.js';
import p6Wave3a from '../../i18n/ws/p6Wave3a.json' with { type: 'json' };
import type { WinApi, WinWindowProps } from './winApi.ts';
addStrings(p6Wave3a);

const DAY0 = Date.UTC(2024, 6, 15);
const blank = () => ({ join: 'AND', field: 'tf', op: '≤', value: '0' });

export default function F24Window({ api, props, close }: WinWindowProps) {
  useC01Css();
  const T = (k: any, v?: any) => api.t('ws.f24.' + k, v);
  const [, setTick] = useState(0);
  useEffect(() => { const h = setInterval(() => setTick((n: any) => n + 1), 500); return () => clearInterval(h); }, []);
  const project = api.project();
  const [filter, setFilter] = useBus('filter', null);
  const [sortBus, setSort] = useBus('sort.activities', null), sort = [].concat(sortBus || [])[0] || null; // F09 Then by stores a list: F24 shows and edits the first key
  const init = (filter && filter.def) || {};
  const [conds, setConds] = useState(init.conds || (props && props.field ? [{ join: 'AND', field: props.field, op: '=', value: props.value || '' }] : []));
  const [tree, setTree] = useState(init.tree || { mode: 'ALL', items: [] });
  const [perf, setPerf] = useState(!!init.perf);
  const [uses, setUses] = useState(init.uses || { kind: '', id: '' });
  const [beamOn, setBeamOn] = useState(init.beam || null);
  const [topology, setTopology] = useState(init.topology || '');
  const [la, setLa] = useState((init.lookahead && init.lookahead.weeks) || 0); // FEAT-25 look-ahead weeks (0 = off)
  const [invert, setInvert] = useState(!!init.invert);
  const [combine, setCombine] = useState(false);
  const [linkConds, setLinkConds] = useState(init.linkConds || []);
  const [linkMode, setLinkMode] = useState(init.linkMode || 'acts');
  const [name, setName] = useState(init.name || '');
  const [msg, setMsg] = useState('');
  const cpm = api.cpm();
  const day0 = api.app && api.app.startUTC ? api.app.startUTC() : DAY0;
  const ctx = { E: api.engine(), cpm, day0 };
  const fields = useMemo(() => (project ? catalog('activities', project, ctx) : []), [project, cpm]);
  const linkFields = useMemo(() => (project ? catalog('links', project, ctx).filter((f: any) => ['type', 'lag', 'driving'].includes(f.key)) : []), [project, cpm]);
  if (!project) return <div className="c01" style={{ padding: 16 }}>{T('no_project')}</div>;
  const ro = api.role() === 'viewer';
  const selected = () => { const t = bus.get('tableSel'); return t && t.view === 'activities' && t.ids.length ? t.ids : api.selection(); };
  const def = { name: name || undefined, conds, tree: tree.items.length ? tree : undefined, perf, uses: uses.kind ? uses : undefined, beam: beamOn && beamOn.id ? beamOn : undefined, topology: topology || undefined, lookahead: la ? { weeks: la } : undefined, invert, linkConds, linkMode };
  const preview = evalFilter(project, def, ctx);
  const open = openEndSets(project, cpm);
  const apply = (d: any = def, extra?: any) => {
    const r = evalFilter(project, { ...d, combine: combine && filter && filter.ids ? new Set(filter.ids) : undefined, ...(extra || {}) }, ctx);
    if (!r.active) { setFilter(null); bus.set('filterDef', null); setMsg(T('nothing')); return; }
    const chips = r.chips.length ? [{ id: 'f', label: T('chip', { n: r.count, of: r.of }) }, ...r.chips.filter((c: any) => c.id !== 'value').map((c: any) => ({ id: c.id, label: c.label }))] : [];
    setFilter({ ids: [...r.ids], links: r.links && linkMode === 'links' ? [...r.links] : r.links ? [...r.links] : null, chips, def: d, label: d.name || describe(d) });
    bus.set('filterDef', { ...d });
    setMsg(T('applied', { n: r.count, of: r.of }));
  };
  const cancel = () => { setFilter(null); bus.set('filterDef', null); setConds([]); setTree({ mode: 'ALL', items: [] }); setPerf(false); setUses({ kind: '', id: '' }); setBeamOn(null); setTopology(''); setInvert(false); setLinkConds([]); setMsg(T('cancelled')); };
  const selMode = (mode: any) => { const ids = selected(); if (!ids.length) { setMsg(T('no_selection')); return; } apply({ ...def, sel: { mode, ids } }); };
  const byValue = () => { const t = bus.get('tableSel'), f = t && t.key ? t.key : 'name'; setConds([...conds, { join: 'AND', field: f, op: '=', value: (props && props.value) || '' }]); };
  const toggleSort = () => { const key = (sort && (sort as any).key) || (bus.get('tableSel') || {}).key || 'tf'; setSort({ key, dir: sort && (sort as any).dir === 'asc' ? 'desc' : 'asc', col: {} }); };
  const onKey = (e: any) => {
    if (!e.altKey) return;
    const k = e.key.toLowerCase(), act = ({ f: () => apply(), v: byValue, s: () => selMode('only'), h: () => selMode('hide'), i: () => { setInvert(!invert); apply({ ...def, invert: !invert }); }, c: cancel, o: () => (e.shiftKey ? setSort(null) : toggleSort()) } as any)[k];
    if (act) { e.preventDefault(); act(); }
  };
  const condRow = (c: any, i?: any, list?: any, setList?: any, fieldList?: any, testid?: any) => {
    const f = c.field === 'resource' ? null : fieldList.find((x: any) => x.key === c.field);
    const upd = (patch: any) => setList(list.map((x: any, j?: any) => (j === i ? { ...x, ...patch } : x)));
    return (
      <div key={i} className="c01-row" style={{ flexWrap: 'nowrap', marginBottom: 6 }} data-testid={testid + '-' + i}>
        {i ? <select className="c01-in" style={{ width: 78, flex: 'none' }} value={c.join} aria-label={T('join')} onChange={(e: any) => upd({ join: e.target.value })}><option>AND</option><option>OR</option></select> : <span style={{ width: 78, flex: 'none' }} className="c01-muted">{T('where')}</span>}
        <select className="c01-in" style={{ width: 180 }} value={c.field} aria-label={T('field')} data-testid={testid + '-field-' + i} onChange={(e: any) => upd({ field: e.target.value, value: '', op: e.target.value === 'resource' ? '=' : c.op })}>
          {testid === 'f24-cond' ? <option value="resource">{T('resource')}</option> : null}
          {fieldList.map((x: any) => <option key={x.key} value={x.key}>{x.name}</option>)}
        </select>
        <select className="c01-in" style={{ width: 110 }} value={c.op} aria-label={T('op')} data-testid={testid + '-op-' + i} onChange={(e: any) => upd({ op: e.target.value })}>{(c.field === 'resource' ? ['=', '≠'] : OPS).map((o: any) => <option key={o}>{o}</option>)}</select>
        {c.op.startsWith('is ') ? <span style={{ flex: 1 }} /> : c.field === 'resource' ? <select className="c01-in" value={c.value} onChange={(e: any) => upd({ value: e.target.value })} aria-label={T('value')} data-testid={testid + '-value-' + i}><option value="" />{(project.resources || []).map((r: any) => <option key={r.id} value={r.id}>{r.id + ' · ' + r.name}</option>)}</select>
          : f && f.options ? <select className="c01-in" value={c.value} onChange={(e: any) => upd({ value: e.target.value })} aria-label={T('value')} data-testid={testid + '-value-' + i}><option value="" />{f.options.map((o: any) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
            : <input className="c01-in" value={c.value} type="text" placeholder={f && f.type === 'date' ? api.t('ws.p6w3a.f24_date_ph') : ''} onChange={(e: any) => upd({ value: e.target.value })} aria-label={T('value')} data-testid={testid + '-value-' + i} />}
        <button type="button" className="btn sm ghost" aria-label={T('remove')} onClick={() => setList(list.filter((_: any, j?: any) => j !== i))}>×</button>
      </div>
    );
  };
  const saved = savedOf(project);
  return (
    <div className="c01" onKeyDown={onKey} tabIndex={0} data-testid="f24" data-screen="F24">
      <div className="c01-head"><b>{T('title')}</b><span className="sub">{T('sub')}</span><span className="grow" /><span className="c01-kbd" style={{ color: 'var(--ink-muted)', background: 'transparent', borderColor: 'var(--ink-line)' }}>Alt+F</span>{close ? <button type="button" className="x" aria-label={T('close')} onClick={close}>×</button> : null}</div>
      <div className="c01-page" style={{ padding: '10px 14px' }}>
        <div className="c01-split">
          <div>
            <div className="c01-lbl" style={{ marginBottom: 6 }}>{T('conditions')}</div>
            {conds.map((c: any, i?: any) => condRow(c, i, conds, setConds, fields, 'f24-cond'))}
            <div className="c01-row"><button type="button" className="btn sm" data-testid="f24-add" onClick={() => setConds([...conds, blank()])}>+ {T('add_condition')}</button><button type="button" className="btn sm ghost" onClick={byValue} title="Alt+V">{T('by_value')}</button><span className="grow" style={{ flex: 1 }} /><span className="c01-chip ok" data-testid="f24-count">{T('match', { n: preview.count, of: preview.of })}</span></div>
            <div data-feature="PXO49" data-testid="f24-tree" style={{ marginTop: 10, padding: '8px 10px', border: '1px solid var(--ink-line)', borderRadius: 'var(--r-sm, 6px)' }}>
              <div className="c01-row" style={{ marginBottom: 6 }}>
                <span className="c01-lbl">{api.t('ws.p6w3a.f24_tree_title')}</span>
                <select className="c01-in" style={{ width: 80 }} value={tree.mode} aria-label={api.t('ws.p6w3a.f24_tree_title')} data-testid="f24-tree-mode" onChange={(e: any) => setTree({ ...tree, mode: e.target.value })}><option value="ALL">ALL</option><option value="ANY">ANY</option></select>
                <button type="button" className="btn sm" data-testid="f24-tree-add-group" onClick={() => setTree({ ...tree, items: [...tree.items, { mode: tree.mode === 'ALL' ? 'ANY' : 'ALL', items: [{ field: 'start', op: '≤', value: 'DD+3W' }] }] })}>{api.t('ws.p6w3a.f24_add_group')}</button>
                <button type="button" className="btn sm ghost" data-testid="f24-preset-dd3w" onClick={() => setTree({ mode: 'ALL', items: [{ field: 'start', op: '≤', value: 'DD+3W' }, { mode: 'ANY', items: [{ field: 'finish', op: '≥', value: 'DD' }, { field: 'tf', op: '≤', value: '0' }] }] })}>{api.t('ws.p6w3a.f24_preset_dd3w')}</button>
              </div>
              {tree.items.map((g: any, gi?: any) => (
                <div key={gi} className="c01-row" style={{ marginBottom: 4, paddingLeft: 8 }} data-testid={'f24-tree-item-' + gi}>
                  {Array.isArray(g.items) ? (
                    <>
                      <select className="c01-in" style={{ width: 72 }} value={g.mode} onChange={(e: any) => setTree({ ...tree, items: tree.items.map((x: any, j?: any) => (j === gi ? { ...x, mode: e.target.value } : x)) })}><option value="ALL">ALL</option><option value="ANY">ANY</option></select>
                      <span className="c01-muted">{g.items.map((x: any) => x.field + ' ' + x.op + ' ' + x.value).join(' · ')}</span>
                    </>
                  ) : (
                    <span className="c01-muted">{g.field + ' ' + g.op + ' ' + g.value}</span>
                  )}
                  <span className="grow" style={{ flex: 1 }} />
                  <button type="button" className="btn sm ghost" onClick={() => setTree({ ...tree, items: tree.items.filter((_: any, j?: any) => j !== gi) })}>×</button>
                </div>
              ))}
            </div>
            <div className="c01-lbl" style={{ margin: '12px 0 6px' }}>{T('entries')}</div>
            <label className="c01-check" style={{ display: 'flex' }}><input type="checkbox" checked={perf} onChange={(e: any) => setPerf(e.target.checked)} data-testid="f24-perf" />{T('perf')}</label>
            <div className="c01-row" style={{ margin: '6px 0' }}>
              <label className="c01-check"><input type="checkbox" checked={!!uses.kind} data-testid="f24-uses" onChange={(e: any) => setUses(e.target.checked ? { kind: 'resource', id: ((project as any)!.resources[0] || {}).id } : { kind: '', id: '' })} />{T('uses')}</label>
              <span className="c01-seg">{['resource', 'material', 'cost'].map((k: any) => <button key={k} type="button" className={uses.kind === k ? 'on' : ''} disabled={k === 'material' && !(project.materials || []).length} title={k === 'material' && !(project.materials || []).length ? T('no_materials') : ''} onClick={() => setUses({ kind: k, id: k === 'resource' ? uses.id || ((project as any)!.resources[0] || {}).id : '' })}>{T('k_' + k)}</button>)}</span>
              {uses.kind === 'resource' ? <select className="c01-in" style={{ width: 160 }} value={uses.id} data-testid="f24-uses-res" onChange={(e: any) => setUses({ kind: 'resource', id: e.target.value })}>{(project.resources || []).map((r: any) => <option key={r.id} value={r.id}>{r.id + ' · ' + r.name}</option>)}</select> : null}
            </div>
            <div className="c01-row" style={{ margin: '6px 0' }}>
              <label className="c01-check"><input type="checkbox" checked={!!beamOn} data-testid="f24-beam" onChange={(e: any) => setBeamOn(e.target.checked ? { id: selected()[0] || project.activities[0].id, driving: false } : null)} />{T('beam')}</label>
              {beamOn ? <><select className="c01-in" style={{ width: 200 }} value={beamOn.id} data-testid="f24-beam-id" onChange={(e: any) => setBeamOn({ ...beamOn, id: e.target.value })}>{project.activities.map((a: any) => <option key={a.id} value={a.id}>{a.id + ' · ' + a.name}</option>)}</select>
                <label className="c01-check"><input type="checkbox" checked={!!beamOn.driving} data-testid="f24-beam-driving" onChange={(e: any) => setBeamOn({ ...beamOn, driving: e.target.checked })} />{T('driving_only')}</label>
                <label className="c01-check"><input type="checkbox" checked={!!beamOn.direct} data-testid="f24-beam-direct" onChange={(e: any) => setBeamOn({ ...beamOn, direct: e.target.checked })} />{api.t('ws.f24.direct_only')}</label></> : null}
            </div>
            <div className="c01-row" style={{ margin: '6px 0' }}>
              <span className="c01-lbl">{T('topology')}</span>
              <select className="c01-in" style={{ width: 260 }} value={topology} aria-label={T('topology')} data-testid="f24-topology" onChange={(e: any) => setTopology(e.target.value)}>
                <option value="">{T('topo_none')}</option><option value="noPred">{T('topo_nopred', { n: open.noPred.size })}</option><option value="noSucc">{T('topo_nosucc', { n: open.noSucc.size })}</option>
                <option value="driving">{T('topo_driving')}</option><option value="mandatory">{T('topo_mandatory')}</option>
              </select>
            </div>
            <div className="c01-row" style={{ margin: '6px 0' }}>
              <span className="c01-lbl">{T('lookahead')}</span>
              <select className="c01-in" style={{ width: 200 }} value={la} aria-label={T('lookahead')} data-testid="f24-lookahead" onChange={(e: any) => setLa(+e.target.value)}><option value={0}>{T('topo_none')}</option>{WEEKS.map((w: any) => <option key={w} value={w}>{T('la_weeks', { n: w })}</option>)}</select>
              {la ? <button type="button" className="btn sm" data-testid="f24-lookahead-xlsx" onClick={() => { const c = cpm || {}, l = lookahead(project, { S: c.ES || c.S || {}, F: c.EF || c.F || {}, critical: c.critical, TF: c.TF }, { weeks: la, startISO: (api.app && api.app.state && api.app.state.startDate) || undefined }); download((project.name || 'schedule').replace(/[^\w.-]+/g, '_') + '-lookahead-' + la + 'w.xlsx', writeXlsx([lookaheadSheet(l, project.name)]), XLSX_MIME); }}>{T('la_xlsx')}</button> : null}
            </div>
            <div className="c01-row"><label className="c01-check"><input type="checkbox" checked={invert} onChange={(e: any) => setInvert(e.target.checked)} data-testid="f24-invert" />{T('invert')}</label><label className="c01-check"><input type="checkbox" checked={combine} onChange={(e: any) => setCombine(e.target.checked)} />{T('combine')}</label></div>
          </div>
          <div>
            <div className="c01-lbl" style={{ marginBottom: 6 }}>{T('link_filters')}</div>
            {linkConds.map((c: any, i?: any) => condRow(c, i, linkConds, setLinkConds, linkFields, 'f24-link'))}
            <div className="c01-row" style={{ marginBottom: 6 }}><button type="button" className="btn sm" data-testid="f24-add-link" onClick={() => setLinkConds([...linkConds, { join: 'AND', field: 'lag', op: '≠', value: '0' }])}>+ {T('add_link_condition')}</button>{preview.links ? <span className="c01-chip">{T('links_match', { n: preview.links.size })}</span> : null}</div>
            <span className="c01-seg">{[['acts', T('lm_acts')], ['links', T('lm_links')]].map(([k, l]: any) => <button key={k} type="button" className={linkMode === k ? 'on' : ''} onClick={() => setLinkMode(k)} data-testid={'f24-lm-' + k}>{l}</button>)}</span>
            <button type="button" className="btn sm ghost" disabled={!linkConds.length} onClick={() => { setLinkConds([]); apply({ ...def, linkConds: [] }); }}>{T('cancel_links')}</button>
            <div className="c01-lbl" style={{ margin: '14px 0 6px' }}>{T('save_title')}</div>
            <div className="c01-row" style={{ flexWrap: 'nowrap' }}><input className="c01-in" placeholder={T('name_ph')} value={name} data-testid="f24-name" onChange={(e: any) => setName(e.target.value)} />
              <button type="button" className="btn sm ink" disabled={ro} data-testid="f24-save" onClick={() => { try { api.setExt('F24', saveFilter(project, name, def), T('saved_label', { name })); setMsg(T('saved', { name })); } catch (er) { setMsg((er as any).message); } }}>{T('save')}</button></div>
            <div className="c01-muted" style={{ margin: '4px 0 8px' }}>{describe(def)}</div>
            <div className="c01-lbl" style={{ marginBottom: 4 }}>{T('saved_title')} · {saved.length}</div>
            {saved.map((s: any) => { const r = evalFilter(project, s.def, ctx); return (
              <div key={s.name} className="c01-box" style={{ padding: '6px 10px', marginBottom: 6 }} data-testid={'f24-saved-' + s.name}>
                <div className="c01-row"><b style={{ flex: 1 }}>{s.name}</b><span className="c01-chip">{T('n_rows', { n: r.count })}</span>
                  <button type="button" className="btn sm" onClick={() => { setConds(s.def.conds || []); setPerf(!!s.def.perf); setUses(s.def.uses || { kind: '', id: '' }); setBeamOn(s.def.beam || null); setTopology(s.def.topology || ''); setLa((s.def.lookahead && s.def.lookahead.weeks) || 0); setInvert(!!s.def.invert); setLinkConds(s.def.linkConds || []); setName(s.name); apply(s.def); }}>{T('use')}</button>
                  <button type="button" className="btn sm ghost" disabled={ro} aria-label={T('remove')} onClick={() => api.setExt('F24', removeFilter(project, s.name), T('removed_label', { name: s.name }))}>×</button></div>
                <div className="c01-muted c01-mono" style={{ fontSize: 10.5 }}>{describe(s.def)}</div>
              </div>); })}
            <div className="c01-lbl" style={{ margin: '12px 0 6px' }}>{T('sort')}</div>
            <div className="c01-row">
              <select className="c01-in" style={{ width: 170 }} value={(sort && (sort as any).key) || ''} data-testid="f24-sort-field" title={api.t('ws.tipfix.sort_field')} onChange={(e: any) => setSort(e.target.value ? { key: e.target.value, dir: (sort && (sort as any).dir) || 'asc', col: {} } : null)}><option value="">{T('initial_order')}</option>{fields.map((f: any) => <option key={f.key} value={f.key}>{f.name}</option>)}</select>
              <button type="button" className="btn sm" disabled={!sort} onClick={toggleSort} data-testid="f24-sort-dir" title="Alt+O">{sort && (sort as any).dir === 'desc' ? T('desc') : T('asc')}</button>
              <button type="button" className="btn sm ghost" onClick={() => setSort(null)} title="Alt+Shift+O" data-testid="f24-initial">{T('initial_order')}</button>
            </div>
            <div className="c01-muted" style={{ marginTop: 4 }}>{T('sort_note')}</div>
          </div>
        </div>
      </div>
      <div className="c01-foot">
        {(filter && filter.chips || []).map((c: any) => <span key={c.id} className="c01-chip ink" data-testid={'f24-chip-' + c.id}>{c.label}<button type="button" aria-label={T('clear')} onClick={cancel}>×</button></span>)}
        <span className="note" data-testid="f24-msg">{msg}</span>
        <button type="button" className="btn sm" onClick={() => selMode('only')} title="Alt+S" data-testid="f24-only-sel">{T('only_selected')}</button>
        <button type="button" className="btn sm" onClick={() => selMode('hide')} title="Alt+H">{T('hide_selected')}</button>
        <button type="button" className="btn sm" onClick={cancel} title="Alt+C" data-testid="f24-cancel">{T('cancel')}</button>
        <button type="button" className="btn sm" disabled={!filter} data-testid="f24-gantt" onClick={() => api.app && api.app.showInGantt && api.app.showInGantt(filter.ids, filter.label)}>{T('show_gantt')}</button>
        <button type="button" className="btn sm primary" onClick={() => apply()} title="Alt+F" data-testid="f24-apply">{T('apply')}</button>
      </div>
    </div>
  );
}
