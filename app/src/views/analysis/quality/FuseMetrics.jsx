import React, { useMemo, useState } from 'react';
import './quality.css';
import { parseXER, decodeXERBytes } from '../../../io/xer.js';
import { openAcumen } from '../../../io/acumenClient.js';
import { fuseRowsFromXer, fuseRibbons, evalMetric, evalMetrics, fuseScore, fusePhases, phaseRows, fuseFormat, fieldKey, FUSE_LIBRARY, pickProj } from '../../../analysis/quality/fuse.js';
import { tr } from '../../../i18n/index.js';
import { engineApi } from '../../../engine/engineApi.js';
import { assureReadError } from './Quality.jsx';

// Assurance · Fuse: Acumen Fuse's S2 // Diagnostics ribbon analyzer on the imported P6 file. Ribbons down, the metrics of one metric view
// across (Fuse column order), each cell = primary result over (secondary %) on its tripwire colour, then the record-based Score; a cell
// lists its tripwire exceptions below (Activity Browser) and the Phase Analyzer splits the picked ribbon into year phases. Metric views = the built-in Schedule Quality (Fuse Schedule Index) and DCMA 14 Point groups, plus the groups of an
// .afw workbook the user picks. Numbers = solvarium-fuse in WASM, else fuse.js evalMetric (engineApi.fuseMetrics; golden: test-fuse-golden.mjs, test-engine-wasm.mjs).
const VARS = { floatcriticality: 30 }; // ASSUMED: Fuse's default Float Criticality project variable (all six owner goldens match with it)
const argb = (c) => (/^#[0-9a-f]{8}$/i.test(c || '') ? '#' + c.slice(3) : c || null);
const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const bandInk = (hex) => {
  const h = argb(hex);
  if (!h || !/^#[0-9a-f]{6}$/i.test(h)) return 'var(--text)';
  const n = parseInt(h.slice(1), 16);
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // taste-ignore V08 Acumen red #FF0000: --text is 4.48:1, #111 is 4.72:1
  return L < 0.179 ? 'var(--surface)' : '#111';
};
const day = (d) => (d == null ? '—' : new Date(d * 86400000).toISOString().slice(0, 10));
const dur = (x) => (x == null ? '' : String(+x.toFixed(2)));
// the overall score's colour: Acumen's default scorecard range, under 50 % red, above 75 % green, yellow between (help, Project Scoring)
const scoreBg = (v) => (v == null ? '#EFEAE0' : v < 0.5 ? '#FF0000' : v > 0.75 ? '#008000' : '#FFFF00');
const scoreInk = (v) => (v == null ? 'var(--muted)' : bandInk(scoreBg(v)));
const pct = (v) => (v == null ? tr('ws.fuse.na') : Math.round(100 * v) + '%');
const BCOLS = '90px minmax(0, 2fr) minmax(0, 1fr) 110px 120px 80px'; // Acumen's default Activity Browser columns, then Total Float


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
  const scores = useMemo(() => { const on = view.metrics.map(m => m.appliesToRibbons !== false);
    return ribbons.map((rb, i) => fuseScore(view.metrics.filter((m, j) => on[j]), grid[i].filter((r, j) => on[j]), rb.rows)); }, [ribbons, view, grid]);
  const phRibbon = ribbons[pick && ribbons[pick.ribbon] ? pick.ribbon : 0];
  // Phase Analyzer (JS only: the phase parameter is not in solvarium-fuse): the metrics that apply to phases over each year phase
  const phase = useMemo(() => {
    if (!phRibbon) return null;
    const ms = view.metrics.filter(m => m.appliesToPhases !== false), ph = fusePhases(phRibbon.rows);
    const cells = ph.map(p => ms.map(m => evalMetric(m, phRibbon.rows, data.project, VARS, p)));
    return { ms, ph, cells, score: ph.map((p, k) => fuseScore(ms, cells[k], phaseRows(phRibbon.rows, p))) };
  }, [phRibbon, view, data]);

  const onWorkbook = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try {
      setMsg(f.name + '…');
      const { groups: g } = await openAcumen(f, 'metrics');
      const previous = (bag.groups || []).filter(x => x.sourceFile !== f.name);
      setPick(null);
      set({ groups: [...previous, ...g.map(x => ({ ...x, sourceFile: f.name }))], view: FUSE_LIBRARY.length + previous.length });
      setMsg(tr('ws.fuse.workbook_added', { n: g.length, name: f.name }));
    } catch (err) { setMsg(tr('ws.fuse.read_fail', { name: f.name, why: err.message })); }
  };
  const workbookButton = (<label className="btn ghost sm">{tr('ws.fuse.workbook')}
            <input type="file" accept=".afw,.aft,.xml" data-testid="fuse-workbook" onChange={onWorkbook} style={{ display: 'none' }} />
          </label>);
  const readErr = assureReadError(ctx, 'fuse-read-error');
  if (readErr) return readErr;
  if (!data || !data.rows.length) {
    const v = ctx.v || {};
    const importAnother = () => { const r = v.smFileRef && v.smFileRef.current; if (r) r.click(); else if (ctx.go) ctx.go('projects'); };
    return (
      <div className="anq"><div className="panel" data-testid="fuse-empty" style={{ padding: 14, fontSize: 12, color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
        <b style={{ color: 'var(--text)', fontSize: 13 }}>{tr('ws.fuse.title')}</b>
        <span>{tr('ws.fuse.no_xer')}</span>
        <div>{workbookButton}</div>
        {msg && <span role="status" data-testid="fuse-msg">{msg}</span>}
        {bag.groups?.length > 0 && <details><summary>{tr('ws.fuse.views')} ({bag.groups.length})</summary>
          {bag.groups.map((group, i) => <details key={i}><summary>{group.name} ({group.metrics.length})</summary>
            {group.metrics.map((m, j) => <div key={j}><b>{m.name}</b> · {m.description} {m.thresholds.map(t => t.description).filter(Boolean).join(' · ')}</div>)}
          </details>)}
        </details>}
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn primary sm" type="button" data-testid="fuse-empty-import" onClick={importAnother}>{tr('quality.sc_import_another')}</button>
          <button className="btn ghost sm" type="button" data-testid="fuse-empty-projects" onClick={() => ctx.go && ctx.go('projects')}>{tr('quality.sc_open_projects')}</button>
        </div>
      </div></div>
    );
  }

  const projName = (pickProj(xer.tables) || {}).proj_short_name || tr('ws.fuse.by_project'), ribbonLabel = (rb) => (field ? rb.label : projName);
  // the ribbon column is headed by the Ribbons choice, as Acumen: Project / Snapshot, else the selected field
  const ribbonHead = !field ? tr('ws.fuse.ribbon_col') : field === '_wbs1' ? tr('ws.fuse.by_wbs') : field === 'activitystatus' ? tr('ws.fuse.by_status') : codeFields.find(c => fieldKey(c) === field) || field;
  const onBaseline = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { set({ baseline: { name: f.name, xer: parseXER(decodeXERBytes(new Uint8Array(await f.arrayBuffer()))) } }); setMsg(null); } catch (err) { setMsg(tr('ws.fuse.read_fail', { name: f.name, why: err.message })); }
  };
  const sel = pick && ribbons[pick.ribbon] && view.metrics[pick.metric] ? { rb: ribbons[pick.ribbon], m: view.metrics[pick.metric], r: grid[pick.ribbon][pick.metric] } : null;
  const selRows = sel ? (() => { const ids = new Set(sel.r.ids); return sel.rb.rows.filter(r => ids.has(r.id)); })() : [];

  return (
    <div className="anq">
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
          {workbookButton}
        </div>
        {msg ? <div role="status" data-testid="fuse-msg" style={{ padding: '4px 14px', fontSize: 11.5, color: 'var(--muted)' }}>{msg}</div> : null}
        <div style={{ overflow: 'auto', maxHeight: 420 }}>
          <table data-testid="fuse-grid" style={{ borderCollapse: 'collapse', fontSize: 11.5, minWidth: '100%' }}>
            <thead>
              <tr>
                <th scope="col" style={{ textAlign: 'left', padding: '4px 8px', position: 'sticky', left: 0, background: 'var(--panel)' }}>{ribbonHead}</th>
                {view.metrics.map(m => <th key={m.name} scope="col" title={m.description || undefined} style={{ padding: '4px 6px', fontWeight: 600, maxWidth: 92, verticalAlign: 'bottom', whiteSpace: 'normal' }}>{m.name}</th>)}
                <th scope="col" title={tr('ws.fuse.score_why')} style={{ padding: '4px 6px', fontWeight: 600, verticalAlign: 'bottom' }}>{tr('ws.fuse.score')}</th>
              </tr>
            </thead>
            <tbody>
              {ribbons.map((rb, i) => (
                <tr key={rb.key} data-testid="fuse-ribbon">
                  <th scope="row" style={{ textAlign: 'left', padding: '4px 8px', fontWeight: 600, position: 'sticky', left: 0, background: 'var(--panel)', whiteSpace: 'nowrap' }}>{ribbonLabel(rb)}</th>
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
                          style={{ width: '100%', minWidth: 64, padding: '3px 4px', border: on ? '2px solid var(--ink)' : '1px solid var(--line-2)', borderRadius: 3, cursor: 'pointer', font: 'inherit', lineHeight: 1.25,
                            // taste-ignore V08 argb(band.color) is the Fuse band colour
                            background: na ? 'var(--card)' : argb(r.band && r.band.color) || 'var(--surface)', color: na ? 'var(--muted)' : bandInk(r.band && r.band.color) }}>
                          {na ? value : <><b className="mono" style={{ color: 'inherit' }}>{p}</b>{s ? <><br /><span className="mono" style={{ color: 'inherit' }}>({s})</span></> : null}</>}
                        </button>
                      </td>
                    );
                  })}
                  <td style={{ padding: 2 }}><span data-testid="fuse-score" className="mono" aria-label={tr('ws.fuse.score_cell', { ribbon: ribbonLabel(rb), value: pct(scores[i]) })}
                    style={{ display: 'block', minWidth: 52, padding: '3px 4px', border: '1px solid var(--line)', borderRadius: 3, textAlign: 'center', fontWeight: 700, background: scoreBg(scores[i]), color: scoreInk(scores[i]) }}>{pct(scores[i])}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div role="tablist" aria-label={tr('ws.fuse.views')} style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: '6px 14px', borderTop: '1px solid var(--line)' }}>
          {views.map((g, k) => (
            <button key={k} type="button" role="tab" aria-selected={g === view} data-testid="fuse-view" className={'btn sm' + (g === view ? '' : ' ghost')} onClick={() => { set({ view: k }); setPick(null); }}>{g.name}</button>
          ))}
        </div>
        <div style={{ padding: '4px 14px 8px', fontSize: 10.5, color: 'var(--muted)' }}>{tr('ws.fuse.note')}{bag.baseline ? '' : ' · ' + tr('ws.fuse.baseline_none')}</div>
      </div>

      {phase && phase.ph.length ? <div className="panel" data-testid="fuse-phases" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div className="ph"><span className="lbl">{tr('ws.fuse.phases', { ribbon: ribbonLabel(phRibbon) })}</span><span className="cap">{tr('ws.fuse.phases_cap')}</span></div>
        <div style={{ overflow: 'auto', maxHeight: 360 }}>
          <table style={{ borderCollapse: 'collapse', fontSize: 11.5, minWidth: '100%' }}>
            <thead><tr>
              <th scope="col" style={{ textAlign: 'left', padding: '4px 8px', position: 'sticky', left: 0, background: 'var(--panel)' }}>{tr('ws.fuse.phase_metric')}</th>
              {phase.ph.map(p => <th key={p.label} scope="col" style={{ padding: '4px 6px', fontWeight: 600 }}>{p.label}</th>)}
            </tr></thead>
            <tbody>
              {phase.ms.map((m, j) => (
                <tr key={m.name} data-testid="fuse-phase-row">
                  <th scope="row" title={m.description || undefined} style={{ textAlign: 'left', padding: '4px 8px', fontWeight: 600, position: 'sticky', left: 0, background: 'var(--panel)', whiteSpace: 'nowrap' }}>{m.name}</th>
                  {phase.cells.map((row, k) => {
                    const r = row[j], na = !!r.error || r.primary == null;
                    const s = m.usePercentFormula ? (r.secondary == null ? tr('ws.fuse.na') : fuseFormat(m.percentFormulaFormat || '{0:0%}', r.secondary)) : '';
                    const value = na ? tr('ws.fuse.na') : fuseFormat(m.formulaFormat, r.primary) + (s ? ' (' + s + ')' : '');
                    return <td key={k} data-testid="fuse-phase-cell" className="mono" title={na ? r.error || tr('ws.fuse.na_why') : (r.band && r.band.description) || undefined}
                      style={{ padding: '3px 6px', border: '1px solid var(--line)', textAlign: 'center', whiteSpace: 'nowrap', background: na ? 'var(--card)' : argb(r.band && r.band.color) || 'var(--surface)', color: na ? 'var(--muted)' : bandInk(r.band && r.band.color) }}>{value}</td>;
                  })}
                </tr>
              ))}
              <tr>
                <th scope="row" style={{ textAlign: 'left', padding: '4px 8px', position: 'sticky', left: 0, background: 'var(--panel)' }}>{tr('ws.fuse.score')}</th>
                {phase.score.map((v, k) => <td key={k} data-testid="fuse-phase-score" className="mono" style={{ padding: '3px 6px', border: '1px solid var(--line)', textAlign: 'center', fontWeight: 700, background: scoreBg(v), color: scoreInk(v) }}>{pct(v)}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      </div> : null}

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
        </> : <div style={{ padding: '10px 14px', fontSize: 11.5, color: 'var(--muted)' }}>{tr('ws.fuse.browser_hint')}</div>}
      </div>
    </div>
  );
}
