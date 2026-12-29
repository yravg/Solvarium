// F186 BoQ to zones (Intelligent Scheduling S2, docs/roadmap/intelligent-scheduling.md; board IS02 in docs/design/is-canvas): a bill of
// quantities (.csv / .xlsx) becomes scope items with unit costs, its location columns become zone sets, "Create relations" chains a zone set
// finish-to-start. Save stores it all with api.setExt('F186') (saved with the version, one undo step), the input the S3 generator window reads; the column
// mapping is kept in this browser (api.prefs) by header names, so the same BoQ layout finds it again. An .ifc model (S6) becomes scope too: one item per
// mapped element, qty = its box volume, a Level zone set by base height (analysis/gen/period.js scopeFromIfc). Logic: analysis/gen/boq.js; this is the screen.
import React, { useState, useMemo, useRef, Fragment } from 'react';
import type { ChangeEvent } from 'react';
import './genBoard.css'; // the IFC part follows the is-canvas board typography
import { tr, addStrings, useLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/gen.json' with { type: 'json' };
import { Sec, Btn, Chip, Check, Kpi, useAppRev } from './c04kit.tsx';
import { sampleEvent } from '../../projects/demoFiles.ts';
import SampleChoice from './SampleChoice.tsx';
import { boqRows, guessMapping, mappingKey, scopeFromRows, zoneSetsFrom, createRelations } from '../../analysis/gen/boq.ts';
import { ifcClasses, scopeFromIfc } from '../../analysis/gen/period.ts';
import { readIfc } from '../logic/ifcBind.ts';

addStrings(strings);

type BoqField = 'code' | 'desc' | 'qty' | 'unit' | 'unitCost';
const FIELDS: readonly BoqField[] = ['code', 'desc', 'qty', 'unit', 'unitCost'];

interface ZoneSet {
  id: string;
  name: string;
  items: { id: string; name: string }[];
  links: unknown[];
}

interface BoqMapping {
  code: number;
  desc: number;
  qty: number;
  unit: number;
  unitCost: number;
  zones: number[];
}

interface BoqBook {
  name: string;
  sheet: string;
  rows: unknown[][];
}

interface ScopeRow {
  id: string;
  code: string;
  desc: string;
  qty: number;
  unit: string;
  tags: Record<string, string>;
}

interface ScopeResult {
  scope: ScopeRow[];
  costItems: Record<string, { unitCost?: number }>;
  skipped: number;
  errors: string[];
}

interface IfcState {
  name: string;
  read: ReturnType<typeof readIfc>;
  map: Record<string, string>;
}

interface SavedGen {
  boq: { file: string };
  scope: unknown[];
  zoneSets: ZoneSet[];
}

export interface F186Api {
  project: () => { currency?: string; [k: string]: unknown } | null;
  ext: (id: string) => SavedGen | null;
  setExt: (id: string, data: unknown, label: string) => { ok?: boolean; error?: string } | void;
  prefs: (id: string) => {
    get: <T>(k: string, def?: T) => T;
    set: (k: string, v: unknown) => void;
  };
  [k: string]: unknown;
}

export interface F186WindowProps {
  api: F186Api;
}

const nRel = (zs: ZoneSet[]): number => zs.reduce((t, z) => t + z.links.length, 0);

export default function F186Window({ api }: F186WindowProps) {
  useLocale();
  useAppRev(api);
  const p = api.project(), saved = (p && api.ext('F186')) || null;
  const prefs = useMemo(() => api.prefs('F186'), [api]);
  const [book, setBook] = useState<BoqBook | null>(null);
  const [map, setMap] = useState<BoqMapping | null>(null);
  const [found, setFound] = useState<boolean>(false);
  const [rel, setRel] = useState<Record<string, ZoneSet>>({});
  const [err, setErr] = useState<string>('');
  const [msg, setMsg] = useState<string>('');
  const [askSample, setAskSample] = useState<boolean>(false);
  const [ifc, setIfc] = useState<IfcState | null>(null); // S6: an IFC model as scope { name, read, map: { IfcClass: cost item code } }
  const fileRef = useRef<HTMLInputElement | null>(null);

  const head = book ? book.rows[0] : [];
  const sc = useMemo<ScopeResult | null>(() => (book && map ? scopeFromRows(book.rows, map) as ScopeResult : null), [book, map]);
  const zones = useMemo<ZoneSet[]>(() => (sc && map ? (zoneSetsFrom(sc.scope, map, head) as ZoneSet[]).map(z => rel[z.id] || z) : []), [sc, rel]); // eslint-disable-line react-hooks/exhaustive-deps
  const cost = sc ? sc.scope.reduce((t, s) => t + s.qty * ((sc.costItems[s.code] || {}).unitCost || 0), 0) : 0;

  const open = async (e: ChangeEvent<HTMLInputElement> | { target: { files?: FileList | File[] | null; value: string } }) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    const buf = await f.arrayBuffer(), headerText = new TextDecoder().decode(buf.slice(0, 200));
    if (/\.ifc$/i.test(f.name) || /^\s*ISO-10303-21/.test(headerText)) {
      try { const read = readIfc(new TextDecoder().decode(buf)); setIfc({ name: f.name, read, map: Object.fromEntries(ifcClasses(read).map(c => [c.cls, c.cls.replace(/^Ifc/i, '').toUpperCase()])) }); setBook(null); setErr(''); setMsg(''); }
      catch (x) { setErr(tr('ws.gen.ifc_bad', { e: (x && (x as Error).message) || String(x) })); }
      return;
    }
    setIfc(null);
    const r = boqRows(buf);
    if (!r.ok || !r.rows || !r.rows.length) { setErr((!r.ok && r.error) || tr('ws.gen.empty')); return; }
    const kept = (prefs.get<Record<string, BoqMapping>>('mappings', {}) || {})[mappingKey(r.rows[0])];
    setBook({ name: f.name, sheet: r.sheet || '', rows: r.rows }); setMap(kept || guessMapping(r.rows[0])); setFound(!!kept); setRel({}); setErr(''); setMsg('');
  };
  const setField = (f: BoqField, v: string) => { setMap(m => (m ? { ...m, [f]: +v } : m)); setRel({}); };
  const setZone = (c: number, on: boolean) => { setMap(m => (m ? { ...m, zones: on ? [...m.zones, c].sort((a, b) => a - b) : m.zones.filter(x => x !== c) } : m)); setRel({}); };
  const relate = (z: ZoneSet) => { const r = createRelations(z); if (r.ok && r.zoneSet) { setRel(x => ({ ...x, [z.id]: r.zoneSet as ZoneSet })); setErr(''); } else setErr((!r.ok && r.error) || ''); };
  const save = () => {
    if (!book || !map || !sc) return;
    prefs.set('mappings', { ...(prefs.get<Record<string, BoqMapping>>('mappings', {}) || {}), [mappingKey(head)]: map });
    const gen = { boq: { file: book.name, sheet: book.sheet, rows: book.rows.length }, mapping: map, scope: sc.scope, costItems: sc.costItems, zoneSets: zones };
    const r = api.setExt('F186', gen, tr('ws.gen.undo', { file: book.name }));
    setFound(true);
    setMsg(!r || r.ok !== false ? tr('ws.gen.saved', { n: sc.scope.length, z: zones.length, r: nRel(zones) }) : tr('ws.gen.not_saved', { e: (r && r.error) || '' }));
  };

  const picker = <input ref={fileRef} type="file" hidden accept=".csv,.xlsx,.xlsm,.txt,.ifc" onChange={open} data-testid="f186-file" />;
  const ifcScope = ifc ? scopeFromIfc(ifc.read, Object.fromEntries(Object.entries(ifc.map).filter(([, v]) => v)), { file: ifc.name }) : null;
  const saveIfc = () => {
    if (!ifc || !ifcScope) return;
    const r = api.setExt('F186', { boq: ifcScope.boq, mapping: { ifc: ifc.map }, scope: ifcScope.scope, costItems: {}, zoneSets: ifcScope.zoneSets }, tr('ws.gen.undo', { file: ifc.name }));
    setMsg(!r || r.ok !== false ? tr('ws.gen.saved', { n: ifcScope.scope.length, z: ifcScope.zoneSets.length, r: 0 }) : tr('ws.gen.not_saved', { e: (r && r.error) || '' }));
  };
  if (!p) return <div className="c4-win" data-testid="f186"><p data-testid="f186-no-project">{tr('ws.gen.no_project')}</p><Btn kind="primary" disabled>{tr('ws.gen.open')}</Btn></div>;
  return (
    <div className="c4-win" data-testid="f186">
      {picker}
      {ifc && ifcScope ? <Sec title={tr('ws.gen.ifc_t', { file: ifc.name })} kind="gen-board" testid="f186-ifc">
        <p>{tr('ws.gen.ifc_note')}</p>
        <table className="c4-tbl"><thead><tr><th>{tr('ws.gen.ifc_cls')}</th><th>{tr('ws.gen.ifc_n')}</th><th>{tr('ws.gen.f_code')}</th></tr></thead>
          <tbody>{ifcClasses(ifc.read).map(c => <tr key={c.cls}><td>{c.cls}</td><td>{c.n}</td><td><input type="text" aria-label={tr('ws.gen.f_code') + ' ' + c.cls} value={ifc.map[c.cls] || ''} onChange={e => setIfc(x => (x ? { ...x, map: { ...x.map, [c.cls]: e.target.value.trim() } } : x))} data-testid={'f186-ifc-' + c.cls} /></td></tr>)}</tbody></table>
        <div className="c4-row"><Kpi label={tr('ws.gen.items')} value={ifcScope.scope.length} testid="f186-ifc-n" /><Kpi label={tr('ws.gen.zones')} value={ifcScope.zoneSets.length ? ifcScope.zoneSets[0].items.length : 0} testid="f186-ifc-levels" />
          {ifcScope.unmapped.length ? <Kpi label={tr('ws.gen.ifc_unmapped')} value={ifcScope.unmapped.join(', ')} /> : null}
          <Btn kind="primary" disabled={!ifcScope.scope.length} onClick={saveIfc} data-testid="f186-ifc-save">{tr('ws.gen.save')}</Btn>
          <Btn onClick={() => fileRef.current && fileRef.current.click()}>{tr('ws.gen.open_other')}</Btn><span data-testid="f186-msg">{msg}</span></div>
      </Sec> : !book || !map || !sc ? <Sec title={tr('ws.gen.empty_t')} testid="f186-empty">
        <p>{tr('ws.gen.empty')}</p>
        {saved ? <p data-testid="f186-on-project">{tr('ws.gen.on_project', { n: saved.scope.length, z: saved.zoneSets.length, r: nRel(saved.zoneSets), file: saved.boq.file })}</p> : null}
        <Btn kind="primary" data-testid="f186-open" onClick={() => fileRef.current && fileRef.current.click()}>{tr('ws.gen.open')}</Btn>
        <Btn data-testid="f186-sample" onClick={() => setAskSample(true)}>{tr('ws.gen.sample')}</Btn>
        {askSample ? <SampleChoice api={api as never} what="boq" note="ws.msample.note_boq" onHere={f => open(sampleEvent(f))} onError={setErr} onClose={() => setAskSample(false)} /> : null}
      </Sec> : <>
        <div className="c4-row" data-testid="f186-head">
          <Kpi label={tr('ws.gen.file')} value={book.name} /><Kpi label={tr('ws.gen.sheet')} value={book.sheet} /><Kpi label={tr('ws.gen.rows')} value={book.rows.length} />
          {found ? <Kpi label={tr('ws.gen.saved_map')} value={tr('ws.gen.found')} testid="f186-found" /> : null}
          <span className="c4-grow" /><Btn data-testid="f186-open" onClick={() => fileRef.current && fileRef.current.click()}>{tr('ws.gen.open_other')}</Btn>
        </div>
        <Sec title={tr('ws.gen.cols')} testid="f186-cols">
          {found ? <p>{tr('ws.gen.cols_saved')}</p> : null}
          <table className="c4-tbl"><thead><tr><th>{tr('ws.gen.field')}</th><th>{tr('ws.gen.column')}</th><th>{tr('ws.gen.first')}</th></tr></thead><tbody>
            {FIELDS.map(f => <tr key={f}><td>{tr('ws.gen.f_' + f)}</td>
              <td><select aria-label={tr('ws.gen.f_' + f)} value={map[f]} onChange={e => setField(f, e.target.value)} data-testid={'f186-map-' + f}>
                <option value={-1}>{tr('ws.gen.none')}</option>{head.map((h, i) => <option key={i} value={i}>{String(h)}</option>)}</select></td>
              <td>{map[f] >= 0 && book.rows[1] ? String(book.rows[1][map[f]] ?? '') : ''}</td></tr>)}
            <tr><td>{tr('ws.gen.zone_cols')}</td><td colSpan={2}>{head.map((h, i) => (FIELDS.some(f => map[f] === i) ? null
              : <Check key={i} checked={map.zones.includes(i)} label={String(h)} testid={'f186-zone-' + i} onChange={on => setZone(i, on)} />))}</td></tr>
          </tbody></table>
        </Sec>
        <Sec title={tr('ws.gen.scope')} testid="f186-scope">
          <div className="c4-row">
            <Kpi label={tr('ws.gen.items')} value={sc.scope.length} testid="f186-n" /><Kpi label={tr('ws.gen.skipped')} value={sc.skipped} />
            <Kpi label={tr('ws.gen.errors')} value={sc.errors.length} testid="f186-nerr" /><Kpi label={tr('ws.gen.cost')} value={(p.currency || '') + ' ' + Math.round(cost).toLocaleString('en-GB')} testid="f186-cost" />
          </div>
          {sc.errors.length ? <div role="alert" data-testid="f186-errors"><b>{tr('ws.gen.left_out', { n: sc.errors.length })}</b><ul>{sc.errors.slice(0, 20).map(x => <li key={x}>{x}</li>)}</ul></div> : null}
          <table className="c4-tbl"><thead><tr><th>{tr('ws.gen.row')}</th>{FIELDS.map(f => <th key={f}>{tr('ws.gen.f_' + f)}</th>)}{zones.map(z => <th key={z.id}>{z.name}</th>)}</tr></thead>
            <tbody>{sc.scope.slice(0, 8).map(s => <tr key={s.id}><td>{s.id}</td><td>{s.code}</td><td>{s.desc}</td><td>{s.qty.toLocaleString('en-GB')}</td><td>{s.unit}</td>
              <td>{(sc.costItems[s.code] || {}).unitCost ?? ''}</td>{zones.map(z => <td key={z.id}>{s.tags[z.id] ?? ''}</td>)}</tr>)}</tbody></table>
        </Sec>
        <Sec title={tr('ws.gen.zones')} testid="f186-zones">
          <p>{zones.length ? tr('ws.gen.zones_note') : tr('ws.gen.no_zones')}</p>
          {zones.map(z => <div key={z.id} className="c4-row" data-testid={'f186-zs-' + z.id}>
            <b>{z.name}</b>{z.items.map((it, k) => <Fragment key={it.id}>{k && z.links.length ? <span aria-hidden="true">→ FS</span> : null}<Chip>{it.name}</Chip></Fragment>)}
            {z.links.length ? <><Chip kind="ok" testid={'f186-rel-n-' + z.id}>{tr('ws.gen.rel_n', { n: z.links.length })}</Chip><Btn onClick={() => setRel(x => ({ ...x, [z.id]: { ...z, links: [] } }))}>{tr('ws.gen.rel_rm')}</Btn></>
              : <Btn data-testid={'f186-rel-' + z.id} disabled={z.items.length < 2} onClick={() => relate(z)}>{tr('ws.gen.rel')}</Btn>}
          </div>)}
        </Sec>
        <div className="c4-row">
          <Btn kind="primary" data-testid="f186-save" disabled={!sc.scope.length} onClick={save}>{tr('ws.gen.save')}</Btn>
          <span data-testid="f186-msg">{msg || tr('ws.gen.save_note')}</span>
        </div>
      </>}
      {err ? <p role="alert" data-testid="f186-err">{err}</p> : null}
    </div>
  );
}
