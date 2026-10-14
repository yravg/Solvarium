// I-09 IFC 4D binding tab of the F12 window: open an IFC (STEP text) file, see its element groups, bind each group to an activity (by hand or by name), move a
// 4D date and see which groups are done, in progress or not started by the schedule dates. The binding is kept on the project (ext.F12.ifc: groups and
// bindings and the chosen view, never the file or its geometry). View: schematic tiles (default) or a 3D view of the element boxes (F12Ifc3d.jsx); the boxes live only in
// this session (`geo`), so after a reload the 3D view asks for the file again. The whole pane (binding and 3D) is gated by the BIM edition flag. Nothing here changes the schedule.
import React from 'react';
import { readIfc, autoBind, bindRows, fourD, MAX_BYTES, IFC_SCHEMAS, readTextProgress, fmtSize } from '../logic/ifcBind.js';
import { flagRefusal } from '../logic/editions.js';
import { isoOf } from '../logic/projectProps.js';
import { Btn, Chip, Sec } from './c07kit.jsx';
import F12Ifc3d from './F12Ifc3d.jsx';
import './imex.css';

const KIND = { bound: 'good', unbound: 'warn', stale: 'bad' };
let geo = null;   // { file, total, boxes, truncated, noGeometry } of the file opened in this session

export default function F12Ifc({ api }) {
  const t = api.t, viewer = api.role() === 'viewer', project = api.project(), cpm = api.cpm();
  const model = (project.ext && project.ext.F12 && project.ext.F12.ifc) || null, startISO = (api.app.state && api.app.state.startDate) || '';
  const [msg, setMsg] = React.useState(''), [bad, setBad] = React.useState(false);
  const [sel, setSel] = React.useState(''), [pick, setPick] = React.useState('');
  const [day, setDay] = React.useState(0);
  const [view, setView] = React.useState(model && model.view === '3d' ? '3d' : 'tiles');   // Schematic (default, as before) or 3D
  const [rd, setRd] = React.useState(null);   // { name, size, pct } while a file is being read
  const file = React.useRef(null);
  const save = (ifc, label) => { const { ifc: _drop, ...rest } = (api.project().ext && api.project().ext.F12) || {}; api.setExt('F12', ifc ? { ...rest, ifc } : Object.keys(rest).length ? rest : null, label); };
  const say = (m, isBad) => { setMsg(m); setBad(!!isBad); };

  const open = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (f.size > MAX_BYTES) { say(t('ws.imx.if_big_to', { mb: MAX_BYTES / 1048576 }), true); return; }
    say(''); setRd({ name: f.name, size: f.size, pct: 0 });
    try {
      const text = await readTextProgress(f, pct => setRd(x => x && { ...x, pct }));
      await new Promise(r => setTimeout(r, 0));   // let the bar paint before the one synchronous pass over the text
      const r = readIfc(text), old = (model && model.bind) || {};
      geo = { file: f.name, total: r.total, boxes: r.boxes, truncated: r.truncated, noGeometry: r.noGeometry };
      save({ file: f.name, schema: r.schema, total: r.total, groups: r.groups, ...(view !== 'tiles' ? { view } : {}), bind: Object.fromEntries(Object.entries(old).filter(([k]) => r.groups.some(g => g.key === k))) }, t('ws.imx.if_label'));
      say('');
    } catch (x) { say(x.code === 'schema' ? t('ws.imx.if_schema_bad', { schema: x.schema, list: IFC_SCHEMAS.join(', ') }) : t('ws.imx.if_bad', { msg: String(x.message || x) }), true); }
    finally { setRd(null); }
  };
  const setViewTo = (v) => { setView(v); if (model && !viewer) save({ ...model, view: v }, t('ws.imx.if_label')); };
  const doAuto = () => {
    const found = autoBind(model.groups, project.activities), n = Object.keys(found).filter(k => !(model.bind || {})[k]).length;
    if (n) save({ ...model, bind: { ...found, ...model.bind } }, t('ws.imx.if_label'));
    say(n ? t('ws.imx.if_autodone', { n }) : t('ws.imx.if_autonone'), !n);
  };
  const doBind = (id) => { const bind = { ...(model.bind || {}) }; if (id) bind[sel] = id; else delete bind[sel]; save({ ...model, bind }, t('ws.imx.if_label')); };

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
          <input ref={file} type="file" accept=".ifc,text/plain" hidden onChange={open} data-testid="f12-ifc-file" aria-label={t('ws.imx.if_open')} />
        </div>
        {reading}
        {rd ? null : <div className="c7-note info" data-testid="f12-ifc-none">{t('ws.imx.if_none')}</div>}
        {msg ? <div className={'c7-note' + (bad ? ' bad' : '')} role={bad ? 'alert' : 'status'} data-testid="f12-ifc-msg">{msg}</div> : null}
        <div className="c7-note"><Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> {t('ws.imx.if_assumed')}</div>
      </Sec>
    );
  }
  const b = bindRows(model.groups, model.bind, project.activities), end = Math.max(1, ...Object.values(cpm && cpm.F ? cpm.F : { x: 1 }));
  const d = Math.min(day, end), f4 = fourD(b.rows, project.activities, cpm, d), state = Object.fromEntries(f4.list.map(x => [x.key, x.st]));
  const acts = project.activities;
  const have3d = !!geo && geo.file === model.file && geo.total === model.total, names = Object.fromEntries(b.rows.map(r => [r.key, r]));
  return (
    <Sec title={t('ws.imx.if_title')} testid="f12-ifc">
      <div className="c7-row">
        <b data-testid="f12-ifc-file-name">{model.file}</b>
        <Chip kind="info" testid="f12-ifc-summary">{t('ws.imx.if_summary', { schema: model.schema || 'IFC', n: model.total })}</Chip>
        <Chip kind="good" testid="f12-ifc-bound"><span aria-hidden="true">✓</span> {t('ws.imx.if_bound', { n: b.bound })}</Chip>
        <Chip kind={b.unbound ? 'warn' : 'na'} testid="f12-ifc-unbound"><span aria-hidden="true">!</span> {t('ws.imx.if_unbound', { n: b.unbound })}</Chip>
        <span className="c7-grow" />
        <Btn disabled={viewer || !!rd} title={viewer ? t('ws.imx.if_viewer') : t('ws.imx.if_open')} onClick={() => file.current && file.current.click()} data-testid="f12-ifc-open">{t('ws.imx.if_open')}</Btn>
        <input ref={file} type="file" accept=".ifc,text/plain" hidden onChange={open} data-testid="f12-ifc-file" aria-label={t('ws.imx.if_open')} />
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
        <label className="c7-lab">{sel ? t('ws.imx.if_bind_act', { group: (b.rows.find(r => r.key === sel) || {}).name }) : t('ws.imx.if_h_act')}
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
            {[['tiles', 'if_view_tiles'], ['3d', 'if_view_3d']].map(([v, k]) => <label key={v}><input type="radio" name="f12-ifc-view" checked={view === v} onChange={() => setViewTo(v)} data-testid={'f12-ifc-view-' + v} />{t('ws.imx.' + k)}</label>)}
          </span>
        </div>
        <span className="c7-note">{t('ws.imx.if_view_tip')}</span>
      </div>
      {view === '3d' ? (
        have3d ? (
          <>
            <F12Ifc3d t={t} boxes={geo.boxes} state={state} names={names} onPick={(k) => { setSel(k); setPick((model.bind || {})[k] || ''); }} />
            <div className="c7-row">
              {['done', 'progress', 'notstarted', 'unbound'].map(k => <span key={k} className="c7-note"><span className={'imx-sw ' + k} aria-hidden="true" />{t('ws.imx.if_' + (k === 'unbound' ? 'legend_unbound' : k))}</span>)}
            </div>
            {geo.truncated ? <div className="c7-note" data-testid="f12-ifc-3d-cut">{t('ws.imx.if_3d_cut', { n: geo.boxes.length + geo.noGeometry, total: geo.total })}</div> : null}
            {geo.noGeometry ? <div className="c7-note" data-testid="f12-ifc-3d-nogeo">{t('ws.imx.if_3d_nogeo', { n: geo.noGeometry })}</div> : null}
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
