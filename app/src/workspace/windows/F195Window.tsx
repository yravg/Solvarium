// F195 Generated views (Intelligent Scheduling S5, docs/roadmap/intelligent-scheduling.md; boards IS11, IS12, IS14, IS19): line of balance with a zone
// set as the location axis, a look-ahead grouped by any fields with pro-rated quantities, a user field set on the selected tasks with the generated
// zone / methodology fields beside it, and the P6 export mapping (ZONE / METH activity codes, GENKEY user field) plus flat BI tables. Reads the CPM
// the screens show (api.cpm); edits go through api.commit (one undo step). Logic: analysis/gen/views.js.
import React, { useState, useEffect, useMemo, Fragment } from 'react';
import './genBoard.css';
import { tr, addStrings, useLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/genw.json' with { type: 'json' };
import { Sec, Btn, Chip, Kpi, Tabs, Radio, useAppRev } from './c04kit.tsx';
import { downloadBytes } from './c08kit.tsx';
import { libraryOf } from '../../analysis/gen/template.ts';
import { genNames, lobByZone, lookahead, lookaheadRows, bulkSet, withGenCodes, biTables } from '../../analysis/gen/views.ts';
import { writeXlsx, XLSX_MIME } from '../../analysis/quality/xlsx.js';
import { extOf } from '../logic/userFields.js';

addStrings(strings);
const TABS = ['lob', 'lookahead', 'fields', 'export'] as const;
const n0 = (v: unknown): string => (+(v as number) || 0).toLocaleString('en-GB', { maximumFractionDigits: 0 });
const DAY = 86400000;

type GenLib = ReturnType<typeof libraryOf>;
type GenProject = Parameters<typeof genNames>[0] & {
  dataDate?: number;
  ext?: { F16?: { codes?: Record<string, { ZONE?: string }> } };
  activities: { id: string; name?: string; gen?: { key?: string; path?: string[] } }[];
};
type GenCpm = Parameters<typeof lobByZone>[1] & { ok?: boolean };
type LookaheadNode = {
  key?: string;
  cost?: number;
  groups?: LookaheadNode[];
  tasks?: { id: string; name: string; start: string; finish: string; full?: boolean; qty: number; qtyAll: number; cost: number }[];
};

export interface F195Api {
  project: () => GenProject | null;
  cpm: () => GenCpm | null;
  ext: (id: string) => unknown;
  selection: () => string[];
  commit: (proj: unknown, label: string) => { ok?: boolean; error?: string } | void;
  open: (id: string, props?: unknown) => void;
  app?: { state?: { startDate?: string } };
  [k: string]: unknown;
}

export interface F195WindowProps {
  api: F195Api;
  props?: { tab?: string; token?: unknown };
}

function Lob({ p, cpm, lib, start }: { p: GenProject; cpm: GenCpm; lib: GenLib; start: string }) {
  const sets = lib.zoneSets.filter(z => p.activities.some(a => a.gen && (a.gen.path || []).some(x => z.items.some(i => i.id === x))));
  const [sid, setSid] = useState<string>(() => (sets[sets.length - 1] || { id: '' }).id || '');
  const [where, setWhere] = useState<string>('');
  const zs = sets.find(z => z.id === sid) || sets[0];
  const others = sets.filter(z => z !== zs);
  if (!zs) return <p data-testid="f195-lob-none">{tr('ws.genw.v_none')}</p>;
  const lob = lobByZone(p, cpm, zs, { where: where ? [where] : [] }), names = genNames(p, lib);
  const t1 = Math.max(1, ...lob.lines.flatMap(l => l.pts.map(x => x.finish))), W = 860, H = 40 + 34 * lob.axis.length, x = (t: number) => 120 + (t / t1) * (W - 140), y = (i: number) => H - 24 - i * 34;
  return (
    <div data-testid="f195-lob">
      <div className="c4-row">
        <label>{tr('ws.genw.v_axis')} <select aria-label={tr('ws.genw.v_axis')} value={zs.id} onChange={e => setSid(e.target.value)} data-testid="f195-lob-set">{sets.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}</select></label>
        {others.length ? <label>{tr('ws.genw.v_zone')} <select aria-label={tr('ws.genw.v_zone')} value={where} onChange={e => setWhere(e.target.value)} data-testid="f195-lob-where"><option value="">{tr('ws.genw.v_all')}</option>
          {others.flatMap(z => z.items.map(i => <option key={i.id} value={i.id}>{z.name + ': ' + i.name}</option>))}</select></label> : null}
        <Kpi label={tr('ws.genw.v_lines')} value={lob.lines.length} testid="f195-lob-n" />
      </div>
      <svg role="img" aria-label={tr('ws.genw.v_lob_aria', { z: zs.name, n: lob.lines.length })} width={W} height={H} viewBox={'0 0 ' + W + ' ' + H} data-testid="f195-lob-svg" style={{ maxWidth: '100%', height: 'auto' }}>
        {lob.axis.map((z, i) => <g key={z.id}><line x1={120} x2={W - 20} y1={y(i)} y2={y(i)} stroke="var(--line, #ccc)" /><text className="gen-zl" x={8} y={y(i) - 10} fontSize="11" fill="currentColor">{z.name}</text></g>)}
        {lob.lines.map(l => <g key={l.meth} data-testid={'f195-line-' + l.meth}>
          <polyline fill="none" stroke={l.colour} strokeWidth="2" points={l.pts.flatMap(q => [x(q.start) + ',' + y(q.i), x(q.finish) + ',' + (y(q.i) - 34)]).join(' ')} />
          {l.pts.map(q => <title key={q.id}>{(names.get(q.id) || { meth: '' }).meth + ' · ' + q.zone}</title>)}</g>)}
        <text className="gen-ax" x={120} y={H - 6} fontSize="10" fill="currentColor">{start ? new Date(Date.parse(start + 'T00:00:00Z')).toISOString().slice(0, 10) : '0'}</text>
      </svg>
      <div className="c4-row">{lob.lines.map(l => <Chip key={l.meth}><span aria-hidden="true" style={{ display: 'inline-block', width: 10, height: 10, background: l.colour, marginRight: 4 }} />{(lib.methodologies.flatMap(m => m.items).find(i => i && i.id === l.meth) || { name: '' }).name || l.meth}</Chip>)}</div>
      <p>{tr('ws.genw.v_lob_note')}</p>
    </div>
  );
}

const FIELDS = (lib: GenLib, p: GenProject): { v: string; label: string }[] => [{ v: 'month', label: tr('ws.genw.g_month') }, { v: 'meth', label: tr('ws.genw.g_meth') }, ...(lib.zoneSets.length ? ((p.activities.find(a => a.gen && a.gen.path) || { gen: { path: [] as string[] } }).gen?.path || []).map((z, i) => ({ v: 'zone:' + i, label: (lib.zoneSets.find(s => s.items.some(it => it.id === z)) || { name: tr('ws.genw.g_zone', { n: i + 1 }) }).name })) : []),
  { v: 'wbs', label: 'WBS' }, ...extOf(p).fields.map((f: { code: string; name?: string }) => ({ v: 'uf:' + f.code, label: f.name || f.code }))];

function Ahead({ api, p, cpm, lib, start }: { api: F195Api; p: GenProject; cpm: GenCpm; lib: GenLib; start: string }) {
  const t0 = (p.dataDate || 0) | 0;
  const [weeks, setWeeks] = useState<string>('4');
  const [by, setBy] = useState<string[]>(['month', 'meth']);
  const [add, setAdd] = useState<string>('');
  const to = t0 + (+weeks) * 7, res = lookahead(p, cpm, { from: t0, to, groupBy: by, startISO: start, lib }), opts = FIELDS(lib, p);
  const label = (v: string) => (opts.find(o => o.v === v) || { label: v }).label;
  const iso = (t: number) => new Date(Date.parse(start + 'T00:00:00Z') + t * DAY).toISOString().slice(0, 10);
  const Node = ({ node, depth }: { node: LookaheadNode; depth: number }) => <>{(node.groups || []).map(g => <Fragment key={g.key}><tr className="c4-grp"><td style={{ paddingLeft: depth * 16 }}><b>{g.key}</b></td><td /><td /><td /><td>{n0(g.cost)}</td></tr><Node node={g} depth={depth + 1} /></Fragment>)}
    {(node.tasks || []).map(t => <tr key={t.id + t.start + t.qty}><td style={{ paddingLeft: depth * 16 }}>{t.name}</td><td>{t.start}</td><td>{t.finish}</td><td>{t.full ? n0(t.qty) : tr('ws.genw.l_of', { a: n0(t.qty), b: n0(t.qtyAll) })}</td><td>{n0(t.cost)}</td></tr>)}</>;
  return (
    <div data-testid="f195-ahead">
      <div className="c4-row">
        <span>{iso(t0) + ' – ' + iso(to - 1)}</span>
        <Radio value={weeks} onChange={setWeeks} options={['2', '4', '6'].map(w => ({ v: w, label: tr('ws.genw.l_weeks', { n: w }) }))} testid="f195-weeks" />
      </div>
      <div className="c4-row" data-testid="f195-groupby"><span>{tr('ws.genw.l_group')}</span>
        {by.map((f, i) => <Chip key={f}>{label(f)} <button type="button" aria-label={tr('ws.genw.del') + ' ' + label(f)} onClick={() => setBy(by.filter((_, j) => j !== i))}>✕</button></Chip>)}
        <select aria-label={tr('ws.genw.l_add')} value={add} onChange={e => { if (e.target.value) setBy([...by, e.target.value]); setAdd(''); }} data-testid="f195-group-add"><option value="">{tr('ws.genw.l_add')}</option>{opts.filter(o => !by.includes(o.v)).map(o => <option key={o.v} value={o.v}>{o.label}</option>)}</select>
        <Kpi label={tr('ws.genw.l_tasks')} value={res.n} testid="f195-ahead-n" /><Kpi label={tr('ws.genw.l_cost')} value={n0(res.total)} testid="f195-ahead-cost" />
      </div>
      <table className="c4-tbl" data-testid="f195-ahead-rows"><thead><tr><th>{tr('ws.genw.l_task')}</th><th>{tr('ws.genw.l_start')}</th><th>{tr('ws.genw.l_finish')}</th><th>{tr('ws.genw.l_qty')}</th><th>{tr('ws.genw.l_cost')}</th></tr></thead>
        <tbody><Node node={res as unknown as LookaheadNode} depth={0} /></tbody></table>
      <div className="c4-row"><Btn data-testid="f195-ahead-xlsx" onClick={() => downloadBytes(api, 'look-ahead.xlsx', writeXlsx([{ name: 'Look-ahead', rows: lookaheadRows(res) }]), XLSX_MIME)}>{tr('ws.genw.l_xlsx')}</Btn><span>{tr('ws.genw.l_note')}</span></div>
    </div>
  );
}

function Fields({ api, p, lib }: { api: F195Api; p: GenProject; lib: GenLib }) {
  const sel = api.selection(), e = extOf(p) as { fields: { code: string; name?: string; type?: string; options?: { value: string }[] }[]; values: Record<string, Record<string, string>> };
  const [code, setCode] = useState<string>('SUB');
  const [name, setName] = useState<string>(tr('ws.genw.f_sub'));
  const [val, setVal] = useState<string>('');
  const [msg, setMsg] = useState<string>('');
  const names = genNames(p, lib), def = e.fields.find(f => f.code === code);
  const set = () => { const r = api.commit(bulkSet(p, sel, code, val, { name: def ? def.name : name, type: def ? def.type : 'enum' }), tr('ws.genw.undo_bulk', { n: sel.length, f: def ? def.name : name })); setMsg(r && r.ok ? tr('ws.genw.f_done', { n: sel.length }) : tr('ws.genw.not_written', { e: (r && r.error) || '' })); };
  return (
    <div data-testid="f195-fields">
      <Sec title={tr('ws.genw.f_bulk')}>
        <div className="c4-row">
          <label>{tr('ws.genw.f_code')} <input type="text" aria-label={tr('ws.genw.f_code')} value={code} onChange={ev => setCode(ev.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))} style={{ width: 80 }} data-testid="f195-f-code" /></label>
          {!def ? <label>{tr('ws.genw.c_name')} <input type="text" aria-label={tr('ws.genw.c_name')} value={name} onChange={ev => setName(ev.target.value)} /></label> : <Chip>{def.name}</Chip>}
          <label>{tr('ws.genw.z_value')} <input type="text" aria-label={tr('ws.genw.z_value')} value={val} list="f195-vals" onChange={ev => setVal(ev.target.value)} data-testid="f195-f-val" /></label>
          <datalist id="f195-vals">{((def && def.options) || []).map(o => <option key={o.value} value={o.value} />)}</datalist>
          <Btn kind="primary" disabled={!sel.length || !code || !val} onClick={set} data-testid="f195-f-set">{tr('ws.genw.f_set', { n: sel.length })}</Btn>
          <span data-testid="f195-f-msg">{msg}</span>
        </div>
        <p>{sel.length ? tr('ws.genw.f_sel', { n: sel.length }) : tr('ws.genw.f_nosel')}</p>
      </Sec>
      <Sec title={tr('ws.genw.f_gen')}>
        <table className="c4-tbl" data-testid="f195-f-gen"><thead><tr><th>{tr('ws.genw.c_task')}</th><th>{tr('ws.genw.f_zon')}</th><th>{tr('ws.genw.f_met')}</th><th>{def ? def.name : code}</th></tr></thead>
          <tbody>{p.activities.filter(a => a.gen).slice(0, 40).map(a => <tr key={a.id}><td>{a.name}</td><td>{(names.get(a.id) || { zone: '' }).zone}</td><td>{(names.get(a.id) || { meth: '' }).meth}</td><td>{((e.values[a.id] || {})[code]) ?? ''}</td></tr>)}</tbody></table>
        <p>{tr('ws.genw.f_gen_note')}</p>
      </Sec>
    </div>
  );
}

function Export({ api, p, cpm, lib, start }: { api: F195Api; p: GenProject; cpm: GenCpm; lib: GenLib; start: string }) {
  const names = genNames(p, lib), zones = new Set([...names.values()].map(n => n.zone)), meths = new Set([...names.values()].map(n => n.meth));
  const has = !!(p.ext && p.ext.F16 && p.ext.F16.codes && [...names.keys()].every(id => (p.ext!.F16!.codes![id] || {}).ZONE === names.get(id)?.zone));
  const [msg, setMsg] = useState<string>('');
  const write = () => { const r = api.commit(withGenCodes(p, lib), tr('ws.genw.undo_codes', { n: names.size })); setMsg(r && r.ok ? tr('ws.genw.e_done') : tr('ws.genw.not_written', { e: (r && r.error) || '' })); };
  return (
    <div data-testid="f195-export">
      <table className="c4-tbl"><thead><tr><th>{tr('ws.genw.e_field')}</th><th>{tr('ws.genw.e_p6col')}</th><th>{tr('ws.genw.e_values')}</th></tr></thead><tbody>
        <tr><td>{tr('ws.genw.f_zon')}</td><td>{tr('ws.genw.e_code', { c: 'ZONE' })}</td><td data-testid="f195-e-zones">{zones.size}</td></tr>
        <tr><td>{tr('ws.genw.f_met')}</td><td>{tr('ws.genw.e_code', { c: 'METH' })}</td><td>{meths.size}</td></tr>
        <tr><td>{tr('ws.genw.e_genkey')}</td><td>{tr('ws.genw.e_udf')}</td><td>{tr('ws.genw.e_each')}</td></tr></tbody></table>
      <div className="c4-row">
        <Btn kind="primary" onClick={write} disabled={!names.size} data-testid="f195-e-write">{tr('ws.genw.e_write')}</Btn>
        {has ? <Chip kind="ok" testid="f195-e-has">{tr('ws.genw.e_has')}</Chip> : null}
        <Btn onClick={() => api.open('F12', { tab: 'export', token: Date.now() })} data-testid="f195-e-p6">{tr('ws.genw.e_p6')}</Btn>
        <Btn onClick={() => downloadBytes(api, 'bi-tables.xlsx', writeXlsx(biTables(p, cpm, lib, { startISO: start })), XLSX_MIME)} data-testid="f195-e-bi">{tr('ws.genw.e_bi')}</Btn>
        <span data-testid="f195-e-msg">{msg}</span>
      </div>
      <p>{tr('ws.genw.e_note')}</p>
    </div>
  );
}

export default function F195Window({ api, props }: F195WindowProps) {
  useLocale();
  useAppRev(api);
  const p = api.project(), cpm = api.cpm();
  const [tab, setTab] = useState<string>((props && props.tab) || 'lob');
  useEffect(() => { if (props && props.tab) setTab(props.tab); }, [props && props.tab, props && props.token]); // deep link
  const lib = useMemo(() => libraryOf((p && api.ext('F194')) as Parameters<typeof libraryOf>[0], (p && api.ext('F186')) as Parameters<typeof libraryOf>[1]), [p, api]);
  const start = (api.app && api.app.state && api.app.state.startDate) || '2024-07-15';
  if (!p || !cpm || !cpm.ok) return <div className="c4-win gen-board" data-testid="f195"><p>{tr('ws.genw.v_nocpm')}</p></div>;
  const generated = p.activities.some(a => a.gen && a.gen.key);
  return (
    <div className="c4-win gen-board" data-testid="f195">
      <Tabs value={tab} onChange={setTab} tabs={TABS.map(v => ({ v, label: tr('ws.genw.vt_' + v) }))} />
      {!generated ? <p data-testid="f195-none">{tr('ws.genw.v_none')}</p> : null}
      {generated && tab === 'lob' ? <Lob p={p} cpm={cpm} lib={lib} start={start} /> : null}
      {tab === 'lookahead' ? <Ahead api={api} p={p} cpm={cpm} lib={lib} start={start} /> : null}
      {tab === 'fields' ? <Fields api={api} p={p} lib={lib} /> : null}
      {generated && tab === 'export' ? <Export api={api} p={p} cpm={cpm} lib={lib} start={start} /> : null}
    </div>
  );
}
