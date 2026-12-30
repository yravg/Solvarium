// I-09 IFC 4D binding tab of the F12 window: open an IFC (STEP text) file, see its element groups, bind each group to an activity (by hand or by name), move a
// 4D date and see which groups are done, in progress or not started by the schedule dates. The binding is kept on the project (ext.F12.ifc: groups and
// bindings and the chosen view, never the file or its geometry). View: schematic tiles (default) or a 3D view of the element boxes (F12Ifc3d.jsx); the boxes live only in
// this session (`geo`), so after a reload the 3D view asks for the file again. The whole pane (binding and 3D) is gated by the BIM edition flag. Nothing here changes the schedule.
import React, { useState, useRef, useMemo } from 'react';
import type { ChangeEvent } from 'react';
import { autoBind, bindRows, fourD, MAX_BYTES, IFC_SCHEMAS, fmtSize, groupKey } from '../logic/ifcBind.ts';
import { engineApi } from '../../engine/engineApi.js';
import { importIfcOrIfcx, type BimModelSnapshot } from '../../io/ifcExchange.ts';
import { flagRefusal } from '../logic/editions.js';
import { isoOf } from '../logic/projectProps.ts';
import { Btn, Chip, Sec } from './c07kit.tsx';
import F12Ifc3d from './F12Ifc3d.tsx';
import './imex.css';

interface IfcGroup {
  key: string;
  name: string;
  cls: string;
  n: number;
}

interface IfcModel {
  file: string;
  schema?: string;
  format?: string;
  sourceSha256?: string;
  sourceBytesBase64?: string;
  total: number;
  groups: IfcGroup[];
  view?: string;
  bind?: Record<string, string>;
  snapshot?: BimModelSnapshot;
}

interface IfcGeo {
  file: string;
  total: number;
  boxes: unknown[];
  truncated?: boolean;
  noGeometry?: number;
}

interface BindRow {
  key: string;
  name: string;
  cls: string;
  n: number;
  activity?: string;
  state: string;
}

export interface F12IfcApi {
  t: (k: string, v?: Record<string, unknown>) => string;
  role: () => string;
  project: () => { activities: { id: string; name?: string }[]; ext?: { F12?: { ifc?: IfcModel; [k: string]: unknown } } };
  cpm: () => { F?: Record<string, number> } | null;
  setExt: (id: string, val: unknown, label: string) => void;
  app: { state?: { startDate?: string } };
}

export interface F12IfcProps {
  api: F12IfcApi;
}

const KIND: Record<string, string> = { bound: 'good', unbound: 'warn', stale: 'bad' };

export default function F12Ifc({ api }: F12IfcProps) {
  const t = api.t, viewer = api.role() === 'viewer', project = api.project(), cpm = api.cpm();
  const model = (project.ext && project.ext.F12 && project.ext.F12.ifc) || null, startISO = (api.app.state && api.app.state.startDate) || '';
  const [msg, setMsg] = useState<string>('');
  const [bad, setBad] = useState<boolean>(false);
  const [sel, setSel] = useState<string>('');
  const [pick, setPick] = useState<string>('');
  const [day, setDay] = useState<number>(0);
  const [view, setView] = useState<'tiles' | '3d'>(model && model.view === '3d' ? '3d' : 'tiles');   // Schematic (default, as before) or 3D
  const [rd, setRd] = useState<{ name: string; size: number; pct: number } | null>(null);   // { name, size, pct } while a file is being read
  const file = useRef<HTMLInputElement | null>(null);
  const save = (ifc: IfcModel | null, label: string) => { const { ifc: _drop, ...rest } = (api.project().ext && api.project().ext!.F12) || {}; void _drop; api.setExt('F12', ifc ? { ...rest, ifc } : Object.keys(rest).length ? rest : null, label); };
  const say = (m: string, isBad?: boolean) => { setMsg(m); setBad(!!isBad); };

  const open = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (f.size > MAX_BYTES) { say(t('ws.imx.if_big_to', { mb: MAX_BYTES / 1048576 }), true); return; }
    say(''); setRd({ name: f.name, size: f.size, pct: 0 });
    try {
      await Promise.resolve(engineApi.load()).catch(() => {});
      const bytes = new Uint8Array(await f.arrayBuffer());
      setRd({ name: f.name, size: f.size, pct: 100 });
      await new Promise(r => setTimeout(r, 0));   // let the bar paint before the one synchronous pass over the text
      const old = (model && model.bind) || {};
      const parsed = importIfcOrIfcx(bytes, f.name);
      if (!parsed.ok || !parsed.model) {
        throw Object.assign(new Error(parsed.errors?.[0] || 'Invalid IFC model'), { code: parsed.errorCode || 'broken', schema: parsed.schema });
      }
      const snap = parsed.model;
      const gmap = new Map<string, IfcGroup>();
      for (const el of snap.elements || []) {
        const key = groupKey(el.cls, el.name);
        const g = gmap.get(key) || { key, name: key.split('|')[1] || el.name, cls: el.cls, n: 0 };
        g.n++;
        gmap.set(key, g);
      }
      const groups = [...gmap.values()].sort((a, b) => a.cls.localeCompare(b.cls) || a.name.localeCompare(b.name));
      save({
        file: f.name,
        schema: snap.ifcxVersion || snap.schema,
        format: parsed.format,
        sourceSha256: parsed.sourceSha256,
        sourceBytesBase64: parsed.sourceBytesBase64,
        total: snap.elements.length,
        groups,
        ...(view !== 'tiles' ? { view } : {}),
        bind: Object.fromEntries(Object.entries(old).filter(([k]) => groups.some((g) => g.key === k))),
        snapshot: snap,
      }, t('ws.imx.if_label'));
      say('');
    } catch (x) {
      const err = x as { code?: string; schema?: string; message?: string };
      say(err.code === 'schema' ? t('ws.imx.if_schema_bad', { schema: err.schema, list: IFC_SCHEMAS.join(', ') }) : t('ws.imx.if_bad', { msg: String(err.message || x) }), true);
    }
    finally { setRd(null); }
  };
  const setViewTo = (v: 'tiles' | '3d') => { setView(v); if (model && !viewer) save({ ...model, view: v }, t('ws.imx.if_label')); };
  const doAuto = () => {
    if (!model) return;
    const found = autoBind(model.groups, project.activities), n = Object.keys(found).filter(k => !(model.bind || {})[k]).length;
    if (n) save({ ...model, bind: { ...found, ...model.bind } }, t('ws.imx.if_label'));
    say(n ? t('ws.imx.if_autodone', { n }) : t('ws.imx.if_autonone'), !n);
  };
  const doBind = (id: string) => { if (!model) return; const bind = { ...(model.bind || {}) }; if (id) bind[sel] = id; else delete bind[sel]; save({ ...model, bind }, t('ws.imx.if_label')); };

  const activeGeo = useMemo<IfcGeo | null>(() => {
    if (!model?.snapshot?.elements?.length) return null;
    const boxes: unknown[] = [];
    let noGeometry = 0;
    for (const el of model.snapshot.elements) {
      const k = groupKey(el.cls, el.name);
      if (el.box) boxes.push({ k, o: el.box.o, u: el.box.u, v: el.box.v, w: el.box.w });
      else noGeometry++;
    }
    return { file: model.file, total: model.snapshot.elements.length, boxes, truncated: false, noGeometry };
  }, [model]);

  const locked = flagRefusal('bim');   // BIM edition lock: binding and 3D view are one feature, the refusal is the edition gate's own text
  if (locked) {
    return (
      <Sec title={t('ws.imx.if_title')} testid="f12-ifc">
        <div className="c7-note bad" role="alert" data-testid="f12-ifc-locked">{locked}</div>
      </Sec>
    );
  }
  const reading = rd ? (
    <div role="status" data-testid="f12-ifc-reading">
      <div className="c7-note">{t('ws.imx.if_reading', { name: rd.name, size: fmtSize(rd.size) })}</div>
      <progress className="c7-prog" max="100" value={rd.pct} aria-label={t('ws.imx.if_reading_bar')} data-testid="f12-ifc-progress" />
    </div>
  ) : null;
  const schemas = <div className="c7-note" data-testid="f12-ifc-schemas">{t('ws.imx.if_schemas', { list: IFC_SCHEMAS.join(', ') })}</div>;
  if (!model) {
    return (
      <Sec title={t('ws.imx.if_title')} testid="f12-ifc">
        <div className="c7-note">{t('ws.imx.if_intro')}</div>
        {schemas}
        <div className="c7-row">
          <Btn kind="primary" disabled={viewer || !!rd} title={viewer ? t('ws.imx.if_viewer') : t('ws.imx.if_open')} onClick={() => file.current && file.current.click()} data-testid="f12-ifc-open">{t('ws.imx.if_open')}</Btn>
          <input ref={file} type="file" accept=".ifc,.ifcx,application/json,text/plain" hidden onChange={open} data-testid="f12-ifc-file" aria-label={t('ws.imx.if_open')} />
        </div>
        {reading}
        {rd ? null : <div className="c7-note info" data-testid="f12-ifc-none">{t('ws.imx.if_none')}</div>}
        {msg ? <div className={'c7-note' + (bad ? ' bad' : '')} role={bad ? 'alert' : 'status'} data-testid="f12-ifc-msg">{msg}</div> : null}
        <div className="c7-note"><Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> {t('ws.imx.if_assumed')}</div>
      </Sec>
    );
  }
  const b = bindRows(model.groups, model.bind, project.activities) as { rows: BindRow[]; bound: number; unbound: number };
  const end = Math.max(1, ...Object.values(cpm && cpm.F ? cpm.F : { x: 1 }));
  const d = Math.min(day, end), f4 = fourD(b.rows, project.activities, cpm, d) as { list: { key: string; st: string }[]; counts: Record<string, number> };
  const state: Record<string, string> = Object.fromEntries(f4.list.map(x => [x.key, x.st]));
  const acts = project.activities;
  const names: Record<string, BindRow> = Object.fromEntries(b.rows.map(r => [r.key, r]));
  return (
    <Sec title={t('ws.imx.if_title')} testid="f12-ifc">
      <div className="c7-row">
        <b data-testid="f12-ifc-file-name">{model.file}</b>
        <Chip kind="info" testid="f12-ifc-summary">{t('ws.imx.if_summary', { schema: model.schema || 'IFC', n: model.total })}</Chip>
        <Chip kind="good" testid="f12-ifc-bound"><span aria-hidden="true">✓</span> {t('ws.imx.if_bound', { n: b.bound })}</Chip>
        <Chip kind={b.unbound ? 'warn' : 'na'} testid="f12-ifc-unbound"><span aria-hidden="true">!</span> {t('ws.imx.if_unbound', { n: b.unbound })}</Chip>
        <span className="c7-grow" />
        <Btn disabled={viewer || !!rd} title={viewer ? t('ws.imx.if_viewer') : t('ws.imx.if_open')} onClick={() => file.current && file.current.click()} data-testid="f12-ifc-open">{t('ws.imx.if_open')}</Btn>
        <input ref={file} type="file" accept=".ifc,.ifcx,application/json,text/plain" hidden onChange={open} data-testid="f12-ifc-file" aria-label={t('ws.imx.if_open')} />
        <Btn disabled={viewer} title={t('ws.imx.if_auto')} onClick={doAuto} data-testid="f12-ifc-auto">{t('ws.imx.if_auto')}</Btn>
        <Btn disabled={viewer} title={t('ws.imx.if_clear')} onClick={() => { save(null, t('ws.imx.if_label')); setSel(''); }} data-testid="f12-ifc-clear">{t('ws.imx.if_clear')}</Btn>
      </div>
      {reading}
      {msg ? <div className={'c7-note' + (bad ? ' bad' : '')} role={bad ? 'alert' : 'status'} data-testid="f12-ifc-msg">{msg}</div> : null}
      <table className="c7-tbl" data-testid="f12-ifc-table">
        <thead><tr><th scope="col">{t('ws.imx.if_h_group')}</th><th scope="col">{t('ws.imx.if_h_class')}</th><th scope="col" className="n">{t('ws.imx.if_h_n')}</th><th scope="col">{t('ws.imx.if_h_act')}</th><th scope="col">{t('ws.imx.if_h_state')}</th></tr></thead>
        <tbody>{b.rows.map((r, i) => (
          <tr key={r.key} aria-selected={sel === r.key} className={sel === r.key ? 'imx-sel' : ''} data-testid={'f12-ifc-row-' + i}>
            <td><button type="button" className="imx-link" onClick={() => { setSel(r.key); setPick(r.activity || ''); }} title={t('ws.imx.if_bind_act', { group: r.name })} data-testid={'f12-ifc-pick-' + i}>{r.name}</button></td>
            <td className="c7-mono">{r.cls}</td><td className="n">{r.n}</td>
            <td className="c7-mono">{r.activity || <span className="c7-note">{t('ws.imx.if_pick')}</span>}</td>
            <td><Chip kind={KIND[r.state]}>{t('ws.imx.if_s_' + r.state)}</Chip></td>
          </tr>))}</tbody>
      </table>
      <div className="c7-row">
        <label className="c7-lab">{sel ? t('ws.imx.if_bind_act', { group: (b.rows.find(r => r.key === sel) || { name: '' }).name }) : t('ws.imx.if_h_act')}
          <select value={pick} disabled={!sel || viewer} onChange={e => setPick(e.target.value)} data-testid="f12-ifc-act">
            <option value="">{t('ws.imx.if_pick')}</option>{acts.map(a => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}</select></label>
        <Btn kind="primary" disabled={!sel || viewer || !pick} title={t('ws.imx.if_bind_tip')} onClick={() => doBind(pick)} data-testid="f12-ifc-bind">{t('ws.imx.if_bind')}</Btn>
        <Btn disabled={!sel || viewer || !(model.bind || {})[sel]} title={t('ws.imx.if_unbind_tip')} onClick={() => { doBind(''); setPick(''); }} data-testid="f12-ifc-unbind">{t('ws.imx.if_unbind')}</Btn>
      </div>
      <div className="c7-row">
        <label className="c7-lab">{t('ws.imx.if_date')}
          <input type="range" min="0" max={end} value={d} onChange={e => setDay(+e.target.value)} aria-valuetext={isoOf(d, startISO) || String(d)} data-testid="f12-ifc-day" /></label>
        <span className="c7-mono" data-testid="f12-ifc-date">{isoOf(d, startISO) || 'day ' + d}</span>
        {['done', 'progress', 'notstarted'].map(k => <Chip key={k} kind={k === 'done' ? 'good' : k === 'progress' ? 'warn' : 'na'} testid={'f12-ifc-n-' + k}>{t('ws.imx.if_' + k)}: {f4.counts[k]}</Chip>)}
      </div>
      <div className="c7-row">
        <div className="c7-lab" title={t('ws.imx.if_view_tip')}>{t('ws.imx.if_view')}
          <span className="c7-seg" role="radiogroup" aria-label={t('ws.imx.if_view')} data-testid="f12-ifc-view">
            {([['tiles', 'if_view_tiles'], ['3d', 'if_view_3d']] as const).map(([v, k]) => <label key={v}><input type="radio" name="f12-ifc-view" checked={view === v} onChange={() => setViewTo(v)} data-testid={'f12-ifc-view-' + v} />{t('ws.imx.' + k)}</label>)}
          </span>
        </div>
        <span className="c7-note">{t('ws.imx.if_view_tip')}</span>
      </div>
      {view === '3d' ? (
        activeGeo ? (
          <>
            <F12Ifc3d t={t} boxes={activeGeo.boxes} state={state} names={names} onPick={(k) => { setSel(k); setPick((model.bind || {})[k] || ''); }} />
            <div className="c7-row">
              {['done', 'progress', 'notstarted', 'unbound'].map(k => <span key={k} className="c7-note"><span className={'imx-sw ' + k} aria-hidden="true" />{t('ws.imx.if_' + (k === 'unbound' ? 'legend_unbound' : k))}</span>)}
            </div>
            {activeGeo.truncated ? <div className="c7-note" data-testid="f12-ifc-3d-cut">{t('ws.imx.if_3d_cut', { n: activeGeo.boxes.length + (activeGeo.noGeometry || 0), total: activeGeo.total })}</div> : null}
            {activeGeo.noGeometry ? <div className="c7-note" data-testid="f12-ifc-3d-nogeo">{t('ws.imx.if_3d_nogeo', { n: activeGeo.noGeometry })}</div> : null}
            <div className="c7-note"><Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> {t('ws.imx.if_3d_assumed')}</div>
          </>
        ) : <div className="c7-note" role="status" data-testid="f12-ifc-3d-reopen">{t('ws.imx.if_3d_reopen')}</div>
      ) : (
        <>
          <div className="imx-tiles" role="img" aria-label={t('ws.imx.if_tiles')} data-testid="f12-ifc-tiles">
            {b.rows.map(r => <span key={r.key} className={'imx-tile ' + (state[r.key] || 'unbound')} title={r.name + ' · ' + r.cls + ' · ' + r.n} data-state={state[r.key] || 'unbound'}>{r.name}<small>{r.n}</small></span>)}
          </div>
          <div className="c7-note">{t('ws.imx.if_tiles')}</div>
        </>
      )}
      {schemas}
      <div className="c7-note"><Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> {t('ws.imx.if_assumed')}</div>
    </Sec>
  );
}
