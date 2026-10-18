import React, { useMemo, useState } from 'react';
import './quality.css';
import { parseXER, decodeXERBytes } from '../../../io/xer.js';
import { readAfwMetrics } from '../../../io/afw.js';
import { fuseRowsFromXer, fuseRibbons, evalMetrics, fuseFormat, fieldKey, FUSE_LIBRARY, pickProj } from '../../../analysis/quality/fuse.js';
import { tr } from '../../../i18n/index.js';
import { engineApi } from '../../../engine/engineApi.js';

// Assurance · Fuse: Acumen Fuse's S2 // Diagnostics ribbon analyzer on the imported P6 file. Ribbons down, the metrics of one metric view
// across (Fuse column order), each cell = primary result over (secondary %) on its tripwire colour; a cell lists its activities below
// (Activity Browser). Metric views = the built-in Schedule Quality (Fuse Schedule Index) and DCMA 14 Point groups, plus the groups of an
// .afw workbook the user picks. Numbers = solvarium-fuse in WASM, else fuse.js evalMetric (engineApi.fuseMetrics; golden: test-fuse-golden.mjs, test-engine-wasm.mjs).
const VARS = { floatcriticality: 30 }; // ASSUMED: Fuse's default Float Criticality project variable (all six owner goldens match with it)
const argb = (c) => (/^#[0-9a-f]{8}$/i.test(c || '') ? '#' + c.slice(3) : c || null);
const day = (d) => (d == null ? '—' : new Date(d * 86400000).toISOString().slice(0, 10));
const dur = (x) => (x == null ? '' : String(+x.toFixed(2)));
const BCOLS = '90px minmax(0, 2fr) minmax(0, 1fr) 110px 120px 80px'; // Acumen's default Activity Browser columns, then Total Float

async function inflate(file) {
  const b = new Uint8Array(await file.arrayBuffer());
  if (b[0] !== 0x1f || b[1] !== 0x8b) return b;
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

export default function FuseMetrics({ ctx }) {
  const bag = (ctx.an && ctx.an.fuse) || {};
  const set = (patch) => (ctx.setAn ? ctx.setAn('fuse', patch) : null);
  const [pick, setPick] = useState(null); // { metric, ribbon }
  const [msg, setMsg] = useState(null);
  const text = !ctx.isDemo && ctx.source && typeof ctx.source.xer === 'string' ? ctx.source.xer : null;
  const xer = useMemo(() => { try { return text ? parseXER(text) : null; } catch { return null; } }, [text]);
  const data = useMemo(() => (xer ? fuseRowsFromXer(xer, { baseline: bag.baseline ? bag.baseline.xer : null }) : null), [xer, bag.baseline]);
  const views = useMemo(() => [...FUSE_LIBRARY, ...(bag.groups || [])], [bag.groups]);
  const view = views[Math.min(bag.view || 0, views.length - 1)];
  const codeFields = useMemo(() => (xer && xer.tables.ACTVTYPE ? [...new Set(xer.tables.ACTVTYPE.rows.map(a => a.actv_code_type).filter(Boolean))] : []), [xer]);
  const field = bag.field || '';
  const ribbons = useMemo(() => (data ? fuseRibbons(data.rows, field) : []), [data, field]);
  const grid = useMemo(() => ribbons.map(rb => engineApi.fuseMetrics({ metrics: view.metrics, rows: rb.rows, project: data.project, vars: VARS }, evalMetrics)), [ribbons, view, data]);

  if (!data || !data.rows.length) return <div className="panel" data-testid="fuse-empty"><div className="ph"><span className="lbl">{tr('ws.fuse.title')}</span></div><div style={{ padding: '10px 14px', fontSize: 12, color: '#5C6B60' }}>{tr('ws.fuse.no_xer')}</div></div>;

  const projName = (pickProj(xer.tables) || {}).proj_short_name || tr('ws.fuse.by_project'), ribbonLabel = (rb) => (field ? rb.label : projName);
  // the ribbon column is headed by the Ribbons choice, as Acumen: Project / Snapshot, else the selected field
  const ribbonHead = !field ? tr('ws.fuse.ribbon_col') : field === '_wbs1' ? tr('ws.fuse.by_wbs') : field === 'activitystatus' ? tr('ws.fuse.by_status') : codeFields.find(c => fieldKey(c) === field) || field;
  const onBaseline = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { set({ baseline: { name: f.name, xer: parseXER(decodeXERBytes(new Uint8Array(await f.arrayBuffer()))) } }); setMsg(null); } catch (err) { setMsg(tr('ws.fuse.read_fail', { name: f.name, why: err.message })); }
  };
  const onWorkbook = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      const g = readAfwMetrics(await inflate(f)).groups.filter(x => x.name && x.metrics.length);
      set({ groups: [...(bag.groups || []), ...g], view: FUSE_LIBRARY.length + (bag.groups || []).length });
      setMsg(tr('ws.fuse.workbook_added', { n: g.length, name: f.name }));
    } catch (err) { setMsg(tr('ws.fuse.read_fail', { name: f.name, why: err.message })); }
  };
  const sel = pick && ribbons[pick.ribbon] && view.metrics[pick.metric] ? { rb: ribbons[pick.ribbon], m: view.metrics[pick.metric], r: grid[pick.ribbon][pick.metric] } : null;
  const selRows = sel ? (() => { const ids = new Set(sel.r.ids); return sel.rb.rows.filter(r => ids.has(r.id)); })() : [];

  return (
    <>
      <div className="panel" data-testid="fuse-panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div className="ph" style={{ flexWrap: 'wrap', gap: 8 }}>
          <span className="lbl">{tr('ws.fuse.title')}</span>
          <span className="cap">{tr('ws.fuse.cap', { n: data.rows.length, dd: day(data.project.projecttimenow) })}</span>
          <div style={{ flexGrow: 1 }} />
          <label className="mono" style={{ fontSize: 11, display: 'inline-flex', gap: 4, alignItems: 'center' }}>{tr('ws.fuse.ribbons')}
            <select data-testid="fuse-ribbon-field" value={field} onChange={e => { set({ field: e.target.value }); setPick(null); }}>
              <option value="">{tr('ws.fuse.by_project')}</option>
              <option value="_wbs1">{tr('ws.fuse.by_wbs')}</option>
              <option value="activitystatus">{tr('ws.fuse.by_status')}</option>
              {codeFields.map(c => <option key={c} value={fieldKey(c)}>{c}</option>)}
            </select>
          </label>
          <label className="btn ghost sm" title={bag.baseline ? tr('ws.fuse.baseline_on', { name: bag.baseline.name }) : tr('ws.fuse.baseline_none')}>
            {bag.baseline ? tr('ws.fuse.baseline_on', { name: bag.baseline.name }) : tr('ws.fuse.baseline')}
            <input type="file" accept=".xer" data-testid="fuse-baseline" onChange={onBaseline} style={{ display: 'none' }} />
          </label>
          {bag.baseline ? <button type="button" className="btn ghost sm" data-testid="fuse-baseline-clear" onClick={() => set({ baseline: null })}>{tr('ws.fuse.baseline_clear')}</button> : null}
          <label className="btn ghost sm">{tr('ws.fuse.workbook')}
            <input type="file" accept=".afw" data-testid="fuse-workbook" onChange={onWorkbook} style={{ display: 'none' }} />
          </label>
        </div>
        {msg ? <div role="status" data-testid="fuse-msg" style={{ padding: '4px 14px', fontSize: 11.5, color: '#5C6B60' }}>{msg}</div> : null}
        <div style={{ overflow: 'auto', maxHeight: 420 }}>
          <table data-testid="fuse-grid" style={{ borderCollapse: 'collapse', fontSize: 11.5, minWidth: '100%' }}>
            <thead>
              <tr>
                <th scope="col" style={{ textAlign: 'left', padding: '4px 8px', position: 'sticky', left: 0, background: '#FBF7EE' }}>{ribbonHead}</th>
                {view.metrics.map(m => <th key={m.name} scope="col" title={m.description || undefined} style={{ padding: '4px 6px', fontWeight: 600, maxWidth: 92, verticalAlign: 'bottom', whiteSpace: 'normal' }}>{m.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {ribbons.map((rb, i) => (
                <tr key={rb.key} data-testid="fuse-ribbon">
                  <th scope="row" style={{ textAlign: 'left', padding: '4px 8px', fontWeight: 600, position: 'sticky', left: 0, background: '#FBF7EE', whiteSpace: 'nowrap' }}>{ribbonLabel(rb)}</th>
                  {view.metrics.map((m, j) => {
                    const r = grid[i][j], na = !!r.error || r.primary == null;
                    const p = fuseFormat(m.formulaFormat, r.primary), s = m.usePercentFormula ? fuseFormat(m.percentFormulaFormat || '{0:0%}', r.secondary) : '';
                    const value = na ? tr('ws.fuse.na') : p + (s ? ' (' + s + ')' : '');
                    const on = pick && pick.ribbon === i && pick.metric === j;
                    return (
                      <td key={m.name} style={{ padding: 2 }}>
                        <button type="button" data-testid="fuse-cell" aria-pressed={!!on} title={na ? r.error || tr('ws.fuse.na_why') : (r.band && r.band.description) || undefined}
                          aria-label={tr('ws.fuse.cell', { metric: m.name, ribbon: ribbonLabel(rb), value, band: (r.band && r.band.name) || '—' })}
                          onClick={() => setPick(on ? null : { ribbon: i, metric: j })}
                          style={{ width: '100%', minWidth: 64, padding: '3px 4px', border: on ? '2px solid #14332C' : '1px solid #E0D6C2', borderRadius: 3, cursor: 'pointer', font: 'inherit', lineHeight: 1.25,
                            background: na ? '#EFEAE0' : argb(r.band && r.band.color) || '#FBF7EE', color: na ? '#8A8264' : '#111' }}>
                          {na ? value : <><b className="mono" style={{ color: 'inherit' }}>{p}</b>{s ? <><br /><span className="mono" style={{ color: 'inherit' }}>({s})</span></> : null}</>}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div role="tablist" aria-label={tr('ws.fuse.views')} style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: '6px 14px', borderTop: '1px solid #EAE0CC' }}>
          {views.map((g, k) => (
            <button key={k} type="button" role="tab" aria-selected={g === view} data-testid="fuse-view" className={'btn sm' + (g === view ? '' : ' ghost')} onClick={() => { set({ view: k }); setPick(null); }}>{g.name}</button>
          ))}
        </div>
        <div style={{ padding: '4px 14px 8px', fontSize: 10.5, color: '#8A8264' }}>{tr('ws.fuse.note')}{bag.baseline ? '' : ' · ' + tr('ws.fuse.baseline_none')}</div>
      </div>

      <div className="panel" data-testid="fuse-browser" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {sel ? <>
          <div className="ph"><span className="lbl">{tr('ws.fuse.browser', { metric: sel.m.name, ribbon: ribbonLabel(sel.rb), n: selRows.length, total: sel.rb.rows.length })}</span><div style={{ flexGrow: 1 }} />
            <button type="button" className="btn ghost sm" data-testid="fuse-gantt" disabled={!selRows.length || !ctx.showInGantt} onClick={() => ctx.showInGantt(selRows.map(r => r.id), sel.m.name)}>{tr('forensics.show_in_gantt')}</button></div>
          <div className="tr h" style={{ gridTemplateColumns: BCOLS, padding: '0 14px' }}><span>{tr('ws.fuse.col_id')}</span><span>{tr('ws.fuse.col_desc')}</span><span>{tr('ws.fuse.col_project')}</span><span className="n">{tr('ws.fuse.col_od')}</span><span className="n">{tr('ws.fuse.col_rd')}</span><span className="n">{tr('ws.fuse.col_tf')}</span></div>
          <div style={{ maxHeight: 260, overflow: 'auto' }}>
            {selRows.map(r => (
              <div key={r.id} className="tr" data-testid="fuse-act" style={{ gridTemplateColumns: BCOLS, padding: '0 14px' }}>
                <span className="m">{r.id}</span><span>{r.activityname}</span><span>{projName}</span><span className="n">{dur(r.originalduration)}</span><span className="n">{dur(r.remainingduration)}</span><span className="n">{r.totalfloat}</span>
              </div>
            ))}
          </div>
        </> : <div style={{ padding: '10px 14px', fontSize: 11.5, color: '#5C6B60' }}>{tr('ws.fuse.browser_hint')}</div>}
      </div>
    </>
  );
}
