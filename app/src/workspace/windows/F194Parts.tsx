// F194 Schedule generator, the library tabs (Intelligent Scheduling S3; boards IS03 methodology, IS04 zones, IS05 scope sets, IS06 options): tables
// first, the graph canvas later (roadmap S3). Each tab edits a draft and Save writes the library (api.setExt('F194'), one undo step). Logic: analysis/gen/.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { Sec, Btn, Chip, Check, Kpi, Radio } from './c04kit.tsx';
import { costItemList, fromCostItems, checkMethodology, setLink, removeLink, methCounts, LINK_TYPES } from '../../analysis/gen/methodology.ts';
import { matchSet, setsFromTag, locationCheck, applyFixes, setMembers, zonesOf } from '../../analysis/gen/scopeSets.ts';
import { createRelations } from '../../analysis/gen/boq.ts';
import { settingsOf, roundingTable, DEFAULT_SETTINGS, buildInput } from '../../analysis/gen/template.ts';
import { generate } from '../../analysis/gen/generate.ts';
import { regenerate, diffRows } from '../../analysis/gen/regen.ts';
import { writeXlsx, XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import { downloadBytes } from './c08kit.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const n0 = (v: any) => (+v || 0).toLocaleString('en-GB', { maximumFractionDigits: 2 });
const Sel = ({ label, value, onChange, options, testid }: any) => (
  <select aria-label={label} value={value} onChange={(e: any) => onChange(e.target.value)} data-testid={testid}>{options.map((o: any) => <option key={o.v} value={o.v}>{o.label}</option>)}</select>);
const Num = ({ label, value, onChange, testid, step }: any) => <input type="number" aria-label={label} value={value ?? ''} step={step || 'any'} onChange={(e: any) => onChange(e.target.value === '' ? null : +e.target.value)} data-testid={testid} style={{ width: 72 }} />;
const Txt = ({ label, value, onChange, testid, w }: any) => <input type="text" aria-label={label} value={value ?? ''} onChange={(e: any) => onChange(e.target.value)} data-testid={testid} style={{ width: w || 140 }} />;
// a tab edits a draft of its part of the library; a new saved value (undo, another window) replaces the draft only while nothing is unsaved
const useDraft = (src: any) => {
  const [d, setD] = React.useState(src), [dirty, setDirty] = React.useState(false), key = JSON.stringify(src);
  React.useEffect(() => { if (!dirty) setD(src); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return [d, (v: any) => { setD(v); setDirty(true); }, dirty, () => setDirty(false)];
};
const Errors = ({ list, testid }: any) => (list.length ? <div role="alert" data-testid={testid}><ul>{list.map((e: any) => <li key={e}>{e}</li>)}</ul></div> : null);
const SaveRow = ({ dirty, ok, onSave, testid }: any) => (
  <div className="c4-row"><Btn kind="primary" disabled={!dirty || !ok} onClick={onSave} data-testid={testid}>{tr('ws.genw.save')}</Btn>{dirty ? <Chip kind="warn">{tr('ws.genw.unsaved')}</Chip> : null}</div>);

// New relation proposes the first pair in list order that has no relation yet, so repeated clicks build the chain
const nextPair = (items: any, links?: any) => {
  for (let i = 1; i < items.length; i++) if (!links.some((l: any) => l.pred === items[i - 1].id && l.succ === items[i].id)) return { pred: items[i - 1].id, succ: items[i].id };
  return { pred: items[0].id, succ: items[1].id };
};

// ------------------------------------------------------------------------------------------------ methodology (IS03)
export function MethodTab({ lib, boq, save }: any) {
  const [list, setList, dirty, clean] = useDraft(lib.methodologies);
  const [sel, setSel] = React.useState(0), [mk, setMk] = React.useState<any>(null);
  const m = list[Math.min(sel, list.length - 1)];
  const cost = React.useMemo(() => costItemList((boq && boq.scope) || [], (boq && boq.costItems) || {}), [boq]);
  const put = (next: any) => setList(list.map((x: any, i?: any) => (x === m ? next : x)));
  const make = () => {
    const pick = cost.filter((c: any) => mk.codes.includes(c.code));
    const items = fromCostItems(pick, { mode: mk.mode, name: mk.name, group: mk.group });
    if (mk.into && m) put({ ...m, items: [...m.items, ...items.filter((i: any) => !m.items.some((x: any) => x.id === i.id))] });
    else { setList([...list, { id: 'm' + (list.length + 1) + '-' + Date.now().toString(36), name: mk.name || tr('ws.genw.m_new_name', { n: list.length + 1 }), items, links: [] }]); setSel(list.length); }
    setMk(null);
  };
  const chk = m ? checkMethodology(m) : { ok: true, errors: [] }, k = m ? methCounts(m) : null;
  const opts = m ? m.items.map((i: any) => ({ v: i.id, label: i.name })) : [], groups = m ? m.items.filter((i: any) => i.level === 1) : [];
  const setItem = (i: any, f?: any, v?: any) => put({ ...m, items: m.items.map((x: any, j?: any) => (j === i ? { ...x, [f]: v } : x)) });
  const setRel = (i: any, f?: any, v?: any) => put({ ...m, links: m.links.map((x: any, j?: any) => (j === i ? { ...x, [f]: v } : x)) });
  return (
    <div data-testid="f194-method">
      <div className="c4-row">
        {list.length ? <Sel label={tr('ws.genw.m_pick')} value={String(Math.min(sel, list.length - 1))} onChange={(v: any) => setSel(+v)} options={list.map((x: any, i?: any) => ({ v: String(i), label: x.name + ' (' + x.items.length + ')' }))} testid="f194-m-pick" /> : null}
        <Btn data-testid="f194-m-from" disabled={!cost.length} onClick={() => setMk({ codes: cost.map((c: any) => c.code), mode: 'each', name: '', group: '', into: false })}>{tr('ws.genw.m_from')}</Btn>
        {m ? <Btn data-testid="f194-m-del" onClick={() => { setList(list.filter((x: any) => x !== m)); setSel(0); }}>{tr('ws.genw.m_del')}</Btn> : null}
        {!cost.length ? <span>{tr('ws.genw.need_boq')}</span> : null}
      </div>
      {mk ? <Sec title={tr('ws.genw.m_from_t')} testid="f194-m-make">
        <table className="c4-tbl"><thead><tr><th>{tr('ws.genw.use')}</th><th>{tr('ws.gen.f_code')}</th><th>{tr('ws.genw.cost_item')}</th><th>{tr('ws.gen.f_unit')}</th><th>{tr('ws.gen.f_qty')}</th></tr></thead>
          <tbody>{cost.map((c: any) => <tr key={c.code}><td><Check checked={mk.codes.includes(c.code)} label={c.code} onChange={(on: any) => setMk({ ...mk, codes: on ? [...mk.codes, c.code] : mk.codes.filter((x: any) => x !== c.code) })} /></td><td>{c.code}</td><td>{c.desc}</td><td>{c.unit}</td><td>{n0(c.qty)}</td></tr>)}</tbody></table>
        <Radio value={mk.mode} onChange={(v: any) => setMk({ ...mk, mode: v })} options={[{ v: 'each', label: tr('ws.genw.m_each') }, { v: 'one', label: tr('ws.genw.m_one') }]} testid="f194-m-mode" />
        <div className="c4-row"><label>{tr('ws.genw.m_name')} <Txt label={tr('ws.genw.m_name')} value={mk.name} onChange={(v: any) => setMk({ ...mk, name: v })} /></label>
          <label>{tr('ws.genw.m_group')} <Txt label={tr('ws.genw.m_group')} value={mk.group} onChange={(v: any) => setMk({ ...mk, group: v })} /></label>
          {m ? <Check checked={mk.into} label={tr('ws.genw.m_into', { m: m.name })} onChange={(v: any) => setMk({ ...mk, into: v })} /> : null}</div>
        <div className="c4-row"><Btn kind="primary" disabled={!mk.codes.length} onClick={make} data-testid="f194-m-make-go">{tr('ws.genw.make')}</Btn><Btn onClick={() => setMk(null)}>{tr('ws.genw.cancel')}</Btn></div>
      </Sec> : null}
      {!m ? <p data-testid="f194-m-empty">{tr('ws.genw.m_empty')}</p> : <>
        <div className="c4-row"><label>{tr('ws.genw.m_name')} <Txt label={tr('ws.genw.m_name')} value={m.name} onChange={(v: any) => put({ ...m, name: v })} w={220} /></label>
          <Kpi label={tr('ws.genw.k_items')} value={k!.items} testid="f194-m-n" /><Kpi label={tr('ws.genw.k_rel')} value={k!.relations} /><Kpi label={tr('ws.genw.k_copy')} value={k!.copy} /><Kpi label={tr('ws.genw.k_constr')} value={k!.constructive} /></div>
        <Sec title={tr('ws.genw.items')}>
          <table className="c4-tbl"><thead><tr><th>{tr('ws.genw.c_id')}</th><th>{tr('ws.genw.c_name')}</th><th>{tr('ws.genw.c_level')}</th><th>{tr('ws.genw.c_group')}</th><th>{tr('ws.genw.c_codes')}</th><th>{tr('ws.genw.c_hours')}</th></tr></thead>
            <tbody>{m.items.map((it: any, i?: any) => <tr key={it.id}><td>{it.id}</td><td><Txt label={tr('ws.genw.c_name')} value={it.name} onChange={(v: any) => setItem(i, 'name', v)} w={200} /></td><td>{it.level}</td>
              <td>{it.level === 2 ? <Sel label={tr('ws.genw.c_group')} value={it.parent || ''} onChange={(v: any) => setItem(i, 'parent', v || undefined)} options={[{ v: '', label: tr('ws.gen.none') }, ...groups.map((g: any) => ({ v: g.id, label: g.name }))]} /> : null}</td>
              <td>{(it.codes || []).join(', ')}</td><td>{it.level === 2 ? <Num label={tr('ws.genw.c_hours')} value={it.hours} onChange={(v: any) => setItem(i, 'hours', v == null ? undefined : v)} /> : null}</td></tr>)}</tbody></table>
        </Sec>
        <Sec title={tr('ws.genw.rels')} right={<Btn data-testid="f194-rel-add" disabled={opts.length < 2} onClick={() => put(setLink(m, { ...nextPair(m.items.filter((i: any) => i.level !== 1), m.links), type: 'FS', lag: 0 }))}>{tr('ws.genw.rel_new')}</Btn>}>
          <table className="c4-tbl"><thead><tr><th>{tr('ws.genw.c_pred')}</th><th>{tr('ws.genw.c_succ')}</th><th>{tr('ws.genw.c_type')}</th><th>{tr('ws.genw.c_lag')}</th><th>{tr('ws.genw.c_unit')}</th><th>{tr('ws.genw.c_copy')}</th><th>{tr('ws.genw.c_constr')}</th><th /></tr></thead>
            <tbody>{m.links.map((l: any, i?: any) => <tr key={i} data-testid={'f194-rel-' + i}>
              <td><Sel label={tr('ws.genw.c_pred')} value={l.pred} onChange={(v: any) => setRel(i, 'pred', v)} options={opts} /></td><td><Sel label={tr('ws.genw.c_succ')} value={l.succ} onChange={(v: any) => setRel(i, 'succ', v)} options={opts} /></td>
              <td><Sel label={tr('ws.genw.c_type')} value={l.type || 'FS'} onChange={(v: any) => setRel(i, 'type', v)} options={LINK_TYPES.map((t: any) => ({ v: t, label: t }))} testid={'f194-rel-type-' + i} /></td>
              <td><Num label={tr('ws.genw.c_lag')} value={l.lag} onChange={(v: any) => setRel(i, 'lag', v || 0)} testid={'f194-rel-lag-' + i} /></td>
              <td><Sel label={tr('ws.genw.c_unit')} value={l.lagType || 'hours'} onChange={(v: any) => setRel(i, 'lagType', v)} options={[{ v: 'hours', label: tr('ws.genw.u_hours') }, { v: 'pct', label: tr('ws.genw.u_pct') }]} /></td>
              <td><Check checked={l.copyToChildren !== false} label={tr('ws.genw.c_copy')} onChange={(v: any) => setRel(i, 'copyToChildren', v)} /></td>
              <td><Num label={tr('ws.genw.c_constr')} step="1" value={l.constructive || 0} onChange={(v: any) => setRel(i, 'constructive', v ? Math.trunc(v) : undefined)} testid={'f194-rel-c-' + i} /></td>
              <td><Btn aria-label={tr('ws.genw.del')} onClick={() => put(removeLink(m, i))}>{tr('ws.genw.del')}</Btn></td></tr>)}</tbody></table>
          <p>{tr('ws.genw.rel_note')}</p>
        </Sec>
        <Errors list={chk.errors} testid="f194-m-errors" />
      </>}
      <SaveRow dirty={dirty} ok={list.every((x: any) => checkMethodology(x).ok)} testid="f194-m-save" onSave={() => { save({ ...lib, methodologies: list }, tr('ws.genw.undo_meth')); clean(); }} />
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ zone sets (IS04)
const kindOf = (z: any) => (z.range ? 'range' : z.set ? 'set' : 'tag');
export function ZonesTab({ lib, boq, save }: any) {
  const [list, setList, dirty, clean] = useDraft(lib.zoneSets);
  const [sel, setSel] = React.useState(0), [err, setErr] = React.useState('');
  const zs = list[Math.min(sel, list.length - 1)];
  const put = (next: any) => setList(list.map((x: any) => (x === zs ? { ...next, fromBoq: false } : x)));
  const setItem = (i: any, next?: any) => put({ ...zs, items: zs.items.map((x: any, j?: any) => (j === i ? next : x)) });
  const setRel = (i: any, f?: any, v?: any) => put({ ...zs, links: zs.links.map((x: any, j?: any) => (j === i ? { ...x, [f]: v } : x)) });
  const tags = [...new Set(((boq && boq.scope) || []).flatMap((s: any) => Object.keys(s.tags || {})))];
  const chk = React.useMemo(() => (zs && boq ? locationCheck(boq.scope, [zs], lib.scopeSets || [], boq.costItems) : null), [zs, boq, lib.scopeSets]);
  const opts = zs ? zs.items.map((z: any) => ({ v: z.id, label: z.name })) : [];
  const members = React.useMemo(() => (boq ? setMembers(lib.scopeSets || [], boq.scope, boq.costItems) : new Map()), [boq, lib.scopeSets]);
  const newItem = () => { const id = zs.id + ':' + (zs.items.length + 1) + '-' + Date.now().toString(36); put({ ...zs, items: [...zs.items, { id, name: tr('ws.genw.z_item_n', { n: zs.items.length + 1 }), match: { [String(tags[0] || 'zone')]: '' } }] }); };
  const kind = (i: any, k?: any) => { const z = zs.items[i], base = { id: z.id, name: z.name }; setItem(i, k === 'range' ? { ...base, range: { tag: tags[0] || '', from: 0, to: 0 } } : k === 'set' ? { ...base, set: ((lib.scopeSets || [])[0] || {}).id || '' } : { ...base, match: { [String(tags[0] || 'zone')]: '' } }); };
  return (
    <div data-testid="f194-zones">
      <div className="c4-row">
        {list.length ? <Sel label={tr('ws.genw.z_pick')} value={String(Math.min(sel, list.length - 1))} onChange={(v: any) => setSel(+v)} options={list.map((x: any, i?: any) => ({ v: String(i), label: x.name + ' (' + x.items.length + ')' + (x.fromBoq ? ' · ' + tr('ws.genw.z_from_boq') : '') }))} testid="f194-z-pick" /> : null}
        <Btn data-testid="f194-z-new" onClick={() => { setList([...list, { id: 'zs' + Date.now().toString(36), name: tr('ws.genw.z_new_name', { n: list.length + 1 }), items: [], links: [] }]); setSel(list.length); }}>{tr('ws.genw.z_new')}</Btn>
        {zs ? <><Btn data-testid="f194-z-item" onClick={newItem}>{tr('ws.genw.z_item')}</Btn>
          <Btn data-testid="f194-z-rel" disabled={zs.items.length < 2} onClick={() => { const r = createRelations(zs); if (r.ok) { put(r.zoneSet); setErr(''); } else setErr((r as any).error); }}>{tr('ws.gen.rel')}</Btn>
          <Btn data-testid="f194-z-rel-add" disabled={zs.items.length < 2} onClick={() => put({ ...zs, links: [...zs.links, { ...nextPair(zs.items, zs.links), type: 'FS', lag: 0, lagType: 'hours', copyToChildren: true }] })}>{tr('ws.genw.rel_new')}</Btn>
          <Btn onClick={() => { setList(list.filter((x: any) => x !== zs)); setSel(0); }}>{tr('ws.genw.z_del')}</Btn></> : null}
      </div>
      {!zs ? <p>{tr('ws.genw.z_empty')}</p> : <>
        <div className="c4-row"><label>{tr('ws.genw.m_name')} <Txt label={tr('ws.genw.m_name')} value={zs.name} onChange={(v: any) => put({ ...zs, name: v })} /></label>
          <Check checked={!!zs.constructive} label={tr('ws.genw.z_constr')} sub={tr('ws.genw.z_constr_sub')} onChange={(v: any) => put({ ...zs, constructive: v })} testid="f194-z-constr" />
          <Kpi label={tr('ws.genw.k_items')} value={zs.items.length} /><Kpi label={tr('ws.genw.k_rel')} value={zs.links.length} testid="f194-z-nrel" />
          {chk ? <Kpi label={tr('ws.genw.k_nozone')} value={chk.counts.none} testid="f194-z-none" /> : null}</div>
        <Sec title={tr('ws.genw.items')}>
          <table className="c4-tbl"><thead><tr><th>{tr('ws.genw.c_name')}</th><th>{tr('ws.genw.z_is')}</th><th>{tr('ws.genw.z_ref')}</th><th>{tr('ws.genw.k_match')}</th><th /></tr></thead>
            <tbody>{zs.items.map((z: any, i?: any) => { const k = kindOf(z), tag = k === 'tag' ? Object.keys(z.match || {})[0] || '' : '';
              const hits = boq ? boq.scope.filter((s: any) => zonesOf(({ items: [z] } as any), s, members).length).length : 0;
              return <tr key={z.id}><td><Txt label={tr('ws.genw.c_name')} value={z.name} onChange={(v: any) => setItem(i, { ...z, name: v })} /></td>
                <td><Sel label={tr('ws.genw.z_is')} value={k} onChange={(v: any) => kind(i, v)} options={[{ v: 'tag', label: tr('ws.genw.z_tag') }, { v: 'range', label: tr('ws.genw.z_range') }, { v: 'set', label: tr('ws.genw.z_set') }]} /></td>
                <td>{k === 'tag' ? <><Txt label={tr('ws.genw.z_tagname')} value={tag} w={90} onChange={(v: any) => setItem(i, { ...z, match: { [v]: z.match[tag] } })} /> = <Txt label={tr('ws.genw.z_value')} value={z.match[tag]} w={90} onChange={(v: any) => setItem(i, { ...z, match: { [tag]: v } })} /></>
                  : k === 'range' ? <><Txt label={tr('ws.genw.z_tagname')} value={z.range.tag} w={80} onChange={(v: any) => setItem(i, { ...z, range: { ...z.range, tag: v } })} /> <Num label={tr('ws.genw.z_from')} value={z.range.from} onChange={(v: any) => setItem(i, { ...z, range: { ...z.range, from: v || 0 } })} /> – <Num label={tr('ws.genw.z_to')} value={z.range.to} onChange={(v: any) => setItem(i, { ...z, range: { ...z.range, to: v || 0 } })} /></>
                    : <Sel label={tr('ws.genw.z_set')} value={z.set} onChange={(v: any) => setItem(i, { ...z, set: v })} options={(lib.scopeSets || []).map((s: any) => ({ v: s.id, label: s.name }))} />}</td>
                <td>{hits}</td><td><Btn onClick={() => put({ ...zs, items: zs.items.filter((_: any, j?: any) => j !== i), links: zs.links.filter((l: any) => l.pred !== z.id && l.succ !== z.id) })}>{tr('ws.genw.del')}</Btn></td></tr>; })}</tbody></table>
        </Sec>
        <Sec title={tr('ws.genw.rels')}>
          <table className="c4-tbl"><thead><tr><th>{tr('ws.genw.c_pred')}</th><th>{tr('ws.genw.c_succ')}</th><th>{tr('ws.genw.c_type')}</th><th>{tr('ws.genw.c_lag')}</th><th>{tr('ws.genw.c_unit')}</th><th /></tr></thead>
            <tbody>{zs.links.map((l: any, i?: any) => <tr key={i} data-testid={'f194-zrel-' + i}>
              <td><Sel label={tr('ws.genw.c_pred')} value={l.pred} onChange={(v: any) => setRel(i, 'pred', v)} options={opts} /></td><td><Sel label={tr('ws.genw.c_succ')} value={l.succ} onChange={(v: any) => setRel(i, 'succ', v)} options={opts} /></td>
              <td><Sel label={tr('ws.genw.c_type')} value={l.type || 'FS'} onChange={(v: any) => setRel(i, 'type', v)} options={LINK_TYPES.map((t: any) => ({ v: t, label: t }))} /></td>
              <td><Num label={tr('ws.genw.c_lag')} value={l.lag} onChange={(v: any) => setRel(i, 'lag', v || 0)} testid={'f194-zrel-lag-' + i} /></td>
              <td><Sel label={tr('ws.genw.c_unit')} value={l.lagType || 'hours'} onChange={(v: any) => setRel(i, 'lagType', v)} options={[{ v: 'hours', label: tr('ws.genw.u_hours') }, { v: 'pct', label: tr('ws.genw.u_pct') }]} testid={'f194-zrel-unit-' + i} /></td>
              <td><Btn onClick={() => put({ ...zs, links: zs.links.filter((_: any, j?: any) => j !== i) })}>{tr('ws.genw.del')}</Btn></td></tr>)}</tbody></table>
        </Sec>
      </>}
      {err ? <p role="alert">{err}</p> : null}
      <SaveRow dirty={dirty} ok testid="f194-z-save" onSave={() => { save({ ...lib, zoneSets: list }, tr('ws.genw.undo_zones')); clean(); }} />
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ scope sets and the location check (IS05)
const OPS = ['is', 'contains', 'after', 'before', 'gte', 'lte', 'empty'];
export function SetsTab({ api, lib, boq, save }: any) {
  const [list, setList, dirty, clean] = useDraft(lib.scopeSets || []);
  const [sel, setSel] = React.useState(0), [view, setView] = React.useState('sets'), [tagPick, setTagPick] = React.useState(''), [msg, setMsg] = React.useState('');
  const scope = (boq && boq.scope) || [], costItems = (boq && boq.costItems) || {};
  const set = list[Math.min(sel, list.length - 1)];
  const tags = [...new Set(scope.flatMap((s: any) => Object.keys(s.tags || {})))];
  const fields = [{ v: 'code', label: tr('ws.gen.f_code') }, { v: 'desc', label: tr('ws.gen.f_desc') }, { v: 'unit', label: tr('ws.gen.f_unit') }, { v: 'qty', label: tr('ws.gen.f_qty') }, ...tags.map((t: any) => ({ v: 'tag:' + t, label: t }))];
  const put = (next: any) => setList(list.map((x: any) => (x === set ? next : x)));
  const setCond = (i: any, f?: any, v?: any) => put({ ...set, rule: { ...set.rule, conds: set.rule.conds.map((c: any, j?: any) => (j === i ? { ...c, [f]: v } : c)) } });
  const hit = set ? matchSet(set, scope, costItems) : null;
  const chk = React.useMemo(() => (view === 'check' ? locationCheck(scope, lib.zoneSets, list, costItems) : null), [view, scope, lib.zoneSets, list, costItems]);
  const fix = () => {
    const r = applyFixes(scope, chk!.rows);
    const w = api.setExt('F186', { ...boq, scope: r.scope }, tr('ws.genw.undo_fix', { n: r.applied }));
    setMsg(!w || w.ok !== false ? tr('ws.genw.fixed', { n: r.applied, left: r.left.length }) : tr('ws.gen.not_saved', { e: (w && w.error) || '' }));
  };
  return (
    <div data-testid="f194-sets">
      <div className="c4-row">
        <Radio value={view} onChange={setView} options={[{ v: 'sets', label: tr('ws.genw.s_sets') }, { v: 'check', label: tr('ws.genw.s_check') }]} testid="f194-s-view" />
        {view === 'sets' ? <><Btn data-testid="f194-s-new" onClick={() => { setList([...list, { id: 'set' + Date.now().toString(36), name: tr('ws.genw.s_new_name', { n: list.length + 1 }), rule: { any: false, conds: [{ field: 'code', op: 'is', value: '' }] } }]); setSel(list.length); }}>{tr('ws.genw.s_new')}</Btn>
          <Sel label={tr('ws.genw.s_from_tag')} value={tagPick} onChange={setTagPick} options={[{ v: '', label: tr('ws.genw.s_from_tag') }, ...tags.map((t: any) => ({ v: t, label: t }))]} testid="f194-s-tag" />
          <Btn data-testid="f194-s-tag-go" disabled={!tagPick} onClick={() => { const add = setsFromTag(scope, tagPick).filter((s: any) => !list.some((x: any) => x.id === s.id)); setList([...list, ...add]); setTagPick(''); }}>{tr('ws.genw.make')}</Btn>
          {set ? <Btn onClick={() => { setList(list.filter((x: any) => x !== set)); setSel(0); }}>{tr('ws.genw.del')}</Btn> : null}</> : null}
      </div>
      {view === 'sets' ? (!set ? <p>{tr('ws.genw.s_empty')}</p> : <>
        <div className="c4-row">
          <Sel label={tr('ws.genw.s_pick')} value={String(Math.min(sel, list.length - 1))} onChange={(v: any) => setSel(+v)} options={list.map((x: any, i?: any) => ({ v: String(i), label: x.name + ' (' + matchSet(x, scope, costItems).n + ')' }))} testid="f194-s-pick" />
          <label>{tr('ws.genw.m_name')} <Txt label={tr('ws.genw.m_name')} value={set.name} onChange={(v: any) => put({ ...set, name: v })} /></label>
          <Radio value={set.rule.any ? 'any' : 'all'} onChange={(v: any) => put({ ...set, rule: { ...set.rule, any: v === 'any' } })} options={[{ v: 'all', label: tr('ws.genw.s_all') }, { v: 'any', label: tr('ws.genw.s_any') }]} testid="f194-s-any" />
        </div>
        <table className="c4-tbl"><thead><tr><th>{tr('ws.genw.s_field')}</th><th>{tr('ws.genw.s_op')}</th><th>{tr('ws.genw.z_value')}</th><th>{tr('ws.genw.s_not')}</th><th /></tr></thead>
          <tbody>{set.rule.conds.map((c: any, i?: any) => <tr key={i} data-testid={'f194-s-cond-' + i}>
            <td><Sel label={tr('ws.genw.s_field')} value={c.field} onChange={(v: any) => setCond(i, 'field', v)} options={fields} testid={'f194-s-field-' + i} /></td>
            <td><Sel label={tr('ws.genw.s_op')} value={c.op} onChange={(v: any) => setCond(i, 'op', v)} options={OPS.map((o: any) => ({ v: o, label: tr('ws.genw.op_' + o) }))} testid={'f194-s-op-' + i} /></td>
            <td>{c.op === 'empty' ? null : <Txt label={tr('ws.genw.z_value')} value={c.value} onChange={(v: any) => setCond(i, 'value', v)} testid={'f194-s-val-' + i} />}</td>
            <td><Check checked={!!c.not} label={tr('ws.genw.s_not')} onChange={(v: any) => setCond(i, 'not', v)} /></td>
            <td><Btn onClick={() => put({ ...set, rule: { ...set.rule, conds: set.rule.conds.filter((_: any, j?: any) => j !== i) } })}>{tr('ws.genw.del')}</Btn></td></tr>)}</tbody></table>
        <div className="c4-row"><Btn data-testid="f194-s-cond-add" onClick={() => put({ ...set, rule: { ...set.rule, conds: [...set.rule.conds, { field: 'code', op: 'is', value: '' }] } })}>{tr('ws.genw.s_cond')}</Btn>
          <Kpi label={tr('ws.genw.k_match')} value={hit!.n} testid="f194-s-n" /><Kpi label={tr('ws.gen.f_qty')} value={n0(hit!.qty)} /><Kpi label={tr('ws.gen.cost')} value={n0(Math.round(hit!.cost))} /></div>
        <p>{tr('ws.genw.s_note')}</p>
      </>) : <Sec title={tr('ws.genw.s_check')} testid="f194-s-check">
        <div className="c4-row"><Kpi label={tr('ws.gen.items')} value={chk!.counts.items} /><Kpi label={tr('ws.genw.k_nozone')} value={chk!.counts.none} testid="f194-c-none" /><Kpi label={tr('ws.genw.k_many')} value={chk!.counts.many} testid="f194-c-many" /><Kpi label={tr('ws.genw.k_fine')} value={chk!.counts.fine} /></div>
        <table className="c4-tbl"><thead><tr><th>{tr('ws.gen.row')}</th><th>{tr('ws.gen.f_code')}</th><th>{tr('ws.gen.f_desc')}</th><th>{tr('ws.genw.c_set')}</th><th>{tr('ws.genw.c_problem')}</th><th>{tr('ws.genw.c_fix')}</th></tr></thead>
          <tbody>{chk!.rows.slice(0, 50).map((r: any) => <tr key={r.id + r.set}><td>{r.id}</td><td>{r.code}</td><td>{r.desc}</td><td>{r.setName}</td>
            <td>{r.problem === 'none' ? tr('ws.genw.p_none') : tr('ws.genw.p_many', { z: r.zones.join(', ') })}</td><td>{r.fix ? (r.fix.pin ? tr('ws.genw.fix_pin', { z: r.fix.label }) : tr('ws.genw.fix_above', { v: r.fix.label })) : tr('ws.genw.fix_none')}</td></tr>)}</tbody></table>
        <div className="c4-row"><Btn kind="primary" data-testid="f194-c-apply" disabled={!chk!.rows.some((r: any) => r.fix)} onClick={fix}>{tr('ws.genw.fix_go', { n: chk!.rows.filter((r: any) => r.fix).length })}</Btn><span data-testid="f194-c-msg">{msg}</span></div>
      </Sec>}
      {view === 'sets' ? <SaveRow dirty={dirty} ok testid="f194-s-save" onSave={() => { save({ ...lib, scopeSets: list }, tr('ws.genw.undo_sets')); clean(); }} /> : null}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ generator options (IS06)
export function OptionsTab({ lib, save }: any) {
  const [s, setS, dirty, clean] = useDraft(settingsOf(lib));
  const rt = roundingTable(s);
  return (
    <div data-testid="f194-options">
      <Sec title={tr('ws.genw.o_title')}>
        <div className="c4-row"><label>{tr('ws.genw.o_hours')} <Num label={tr('ws.genw.o_hours')} value={s.defaultHours} onChange={(v: any) => setS({ ...s, defaultHours: v || 0 })} testid="f194-o-hours" /></label>
          <span data-testid="f194-o-days">{tr('ws.genw.o_days', { d: rt[0].days })}</span>
          <label>{tr('ws.genw.o_hpd')} <Num label={tr('ws.genw.o_hpd')} value={s.hoursPerDay} onChange={(v: any) => setS({ ...s, hoursPerDay: v || 8 })} testid="f194-o-hpd" /></label>
          <label>{tr('ws.genw.o_joiner')} <Txt label={tr('ws.genw.o_joiner')} value={s.nameJoiner} w={60} onChange={(v: any) => setS({ ...s, nameJoiner: v })} testid="f194-o-joiner" /></label></div>
        <div className="c4-row"><span>{tr('ws.genw.o_colour')}</span><Radio value={s.colourBy} onChange={(v: any) => setS({ ...s, colourBy: v })} options={[{ v: 'critical', label: tr('ws.genw.o_c_crit') }, { v: 'meth', label: tr('ws.genw.o_c_meth') }, { v: 'zone:0', label: tr('ws.genw.o_c_zone') }]} testid="f194-o-colour" /></div>
        <p>{tr('ws.genw.o_round')}</p>
        <table className="c4-tbl" data-testid="f194-o-table"><thead><tr><th>{tr('ws.genw.o_t_hours')}</th><th>{tr('ws.genw.o_t_day')}</th><th>{tr('ws.genw.o_t_spider')}</th></tr></thead>
          <tbody>{rt.map((r: any) => <tr key={r.label}><td>{r.label === 'default' ? n0(r.hours) + ' h' : r.label}</td><td>{r.days} d</td><td>{n0(r.minutes)} min</td></tr>)}</tbody></table>
        <p>{tr('ws.genw.o_note')}</p>
      </Sec>
      <div className="c4-row"><Btn onClick={() => setS({ ...DEFAULT_SETTINGS })} data-testid="f194-o-reset">{tr('ws.genw.o_reset')}</Btn></div>
      <SaveRow dirty={dirty} ok={s.hoursPerDay > 0} testid="f194-o-save" onSave={() => { save({ ...lib, settings: s }, tr('ws.genw.undo_opts')); clean(); }} />
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ regenerate (S4, IS09)
const KINDS = ['all', 'added', 'removed', 'changed', 'kept'];
const inKind = (f: any, r?: any) => f === 'all' || (f === 'removed' ? r.kind === 'removed' || r.kind === 'flagged' : f === 'kept' ? r.kind === 'kept' || r.kind === 'manual' : r.kind === f);
export function RegenTab({ api, lib, boq }: any) {
  const p = api.project();
  const [tid, setTid] = React.useState(() => (p && p.gen && p.gen.template) || ((lib.templates || [])[0] || {}).id || '');
  const [rm, setRm] = React.useState(true), [f, setF] = React.useState('all'), [msg, setMsg] = React.useState('');
  const generated = !!(p && p.activities.some((a: any) => a.gen && a.gen.key));
  const input = React.useMemo(() => (generated ? buildInput(lib, boq, tid) : null), [generated, lib, boq, tid]);
  const r = React.useMemo(() => (input && !(input as any).error ? regenerate(p, generate((input as any)), { removeUnstarted: rm }) : null), [input, p, rm]);
  if (!generated) return <p data-testid="f194-regen-none">{tr('ws.genw.rg_none')}</p>;
  const accept = () => { const w = api.commit((r as any)!.project, tr('ws.genw.undo_regen', { a: (r as any)!.counts.added, r: (r as any)!.counts.removed, c: (r as any)!.counts.changed })); setMsg(w && w.ok ? tr('ws.genw.rg_done') : tr('ws.genw.not_written', { e: (w && w.error) || '' })); };
  return (
    <div data-testid="f194-regen">
      <div className="c4-row">
        <label>{tr('ws.genw.template')} <Sel label={tr('ws.genw.template')} value={tid} onChange={setTid} options={(lib.templates || []).map((t: any) => ({ v: t.id, label: t.name }))} testid="f194-rg-tpl" /></label>
        {r ? <>{[['added', (r as any).counts.added], ['removed', (r as any).counts.removed + (r as any).counts.flagged], ['changed', (r as any).counts.changed], ['kept', (r as any).counts.kept + (r as any).counts.manual]].map(([k, v]: any) => <Kpi key={k} label={tr('ws.genw.rg_' + k)} value={v} testid={'f194-rg-' + k} />)}</> : null}
      </div>
      {input && (input as any).error ? <p role="alert">{(input as any).error}</p> : null}
      {r && !r.ok ? <p role="alert" data-testid="f194-rg-err">{r.error}</p> : null}
      {r && r.ok ? <>
        <Radio value={f} onChange={setF} options={KINDS.map((k: any) => ({ v: k, label: tr('ws.genw.rg_f_' + k) }))} testid="f194-rg-filter" />
        <table className="c4-tbl" data-testid="f194-rg-rows"><thead><tr><th /><th>{tr('ws.genw.c_task')}</th><th>{tr('ws.genw.rg_what')}</th><th>{tr('ws.genw.rg_why')}</th></tr></thead>
          <tbody>{r.rows.filter((x: any) => inKind(f, x)).slice(0, 200).map((x: any) => <tr key={x.id} data-kind={x.kind}><td>{tr('ws.genw.rg_k_' + x.kind)}</td><td>{x.name}</td><td>{x.what.join('; ')}</td><td>{x.why}</td></tr>)}</tbody></table>
        <Check checked={rm} label={tr('ws.genw.rg_rm')} sub={tr('ws.genw.rg_rm_sub')} onChange={setRm} testid="f194-rg-rm" />
        <div className="c4-row">
          <Btn data-testid="f194-rg-export" onClick={() => downloadBytes(api, 'regenerate-diff.xlsx', writeXlsx([{ name: 'Diff', rows: diffRows(r.rows) }]), XLSX_MIME)}>{tr('ws.genw.rg_export')}</Btn>
          <Btn kind="primary" data-testid="f194-rg-accept" onClick={accept}>{tr('ws.genw.rg_accept')}</Btn>
          <span data-testid="f194-rg-msg">{msg}</span>
        </div>
        <p>{tr('ws.genw.rg_note')}</p>
      </> : null}
    </div>
  );
}
