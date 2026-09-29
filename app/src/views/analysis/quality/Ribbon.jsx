import React, { useMemo, useState } from 'react';
import './quality.css';
import { RIBBON } from '../../../analysis/quality/demo.js';
import { scheduleOf } from '../../../analysis/quality/schedule.js';
import { runGuards } from '../../../analysis/quality/integrity.js';
import { PRESETS } from '../../../analysis/quality/metrics.js';
import { buildRibbon, cellActs } from '../../../analysis/quality/ribbon.js';
import { writeXlsx, download, XLSX_MIME } from '../../../analysis/quality/xlsx.js';
import { Stepper, schemeOf } from './Metrics.jsx';

// Assurance · Ribbon (Ribbon.dc.html, F11): the scheme's metrics down, one axis across, a cell opens its activities.
const CHIP = { pass: 'p', warn: 'w', fail: 'f', 'n/c': 'n', info: 'n' };
const EMPTY = { border: '1px dashed #E0D6C2', color: '#B3A88C' };
const AXES = [['wbs', 'WBS'], ['period', 'Period'], ['revision', 'Revision']];
const AXIS_HEAD = { wbs: 'Metric · WBS level 1 →', period: 'Metric · period →', revision: 'Metric · revision →' };
const ACOLS = '58px minmax(0, 1fr) 190px 150px 100px 100px 44px';

function Cell({ c, on, onClick }) {
  const k = CHIP[c.result];
  return <span className={'chip' + (k ? ' ' + k : '')} onClick={onClick} title={c.why || undefined}
    style={{ width: '100%', boxSizing: 'border-box', height: 18, ...(k ? {} : EMPTY), ...(on ? { outline: '2px solid #14332C', outlineOffset: 1 } : {}), ...(onClick ? { cursor: 'pointer' } : {}) }}>{c.text}</span>;
}
function Score({ x }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <div style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
        <span className="chip p" style={{ minWidth: 0, padding: '0 5px' }}>{x.pass}</span><span className="chip w" style={{ minWidth: 0, padding: '0 5px' }}>{x.warn}</span><span className="chip f" style={{ minWidth: 0, padding: '0 5px' }}>{x.fail}</span>
        <b className="mono" style={{ fontSize: 13, marginLeft: 2 }}>{x.score == null ? '—' : x.score}</b>
      </div>
      <span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>{x.note}</span>
    </div>
  );
}
const noteOf = (x, n) => (x.scored === n ? x.scored + ' scored' : x.scored + ' scored' + (x.nc ? ' · ' + x.nc + ' n/c' : ' · rest —'));

export default function Ribbon({ ctx }) {
  const [axis, setAxis] = useState('wbs');
  const [pick, setPick] = useState(null);
  const scheme = schemeOf(ctx);
  const model = useMemo(() => {
    if (ctx.isDemo) return { ...RIBBON, demo: true };
    const g = runGuards(ctx.project);
    if (g.blocked) return { blocked: g.blocked };
    const s = scheduleOf(ctx.project, ctx.cpm);
    const r = buildRibbon(s, scheme, { axis, startDate: ctx.startDate, rev: ctx.meta.rev });
    const n = r.rows.length;
    r.scores = r.scores.map(x => ({ ...x, note: noteOf(x, n) }));
    r.total = { ...r.total, note: noteOf(r.total, n) };
    const scored = r.total.scored, nc = r.total.nc;
    const preset = PRESETS[scheme.preset] ? PRESETS[scheme.preset].label + ' preset' : 'custom';
    r.caption = `scheme ${preset} · ${ctx.meta.rev} · data date ${ctx.meta.dataDate} · ${scored} scored, ${nc} not computable`;
    r.totalSub = s.acts.length + ' acts · ' + s.acts.filter(a => a.incomplete).length + ' open';
    r.s = s;
    // Open the first failing cell so the lower panel has something to say.
    let open = null;
    r.rows.some((row, i) => row.cells.some((c, j) => (c.result === 'fail' ? ((open = { row: i, col: j }), true) : false)));
    r.open = open;
    return r;
  }, [ctx.isDemo, ctx.project, ctx.cpm, axis, JSON.stringify(scheme)]);

  if (model.blocked) {
    return <div className="anq"><div className="panel" style={{ padding: 14, fontSize: 12, color: '#5C6B60' }} data-testid="ribbon-blocked"><b style={{ color: '#B4451F' }}>Not scored: circular logic.</b> {model.blocked.ids.join(' → ')} → {model.blocked.ids[0]}. Break the loop, then the ribbon runs.</div></div>;
  }
  const open = pick || model.open;
  const nCols = model.cols.length;
  const COLS = `196px repeat(${nCols}, minmax(0, 1fr)) 128px`;
  const chooseAxis = k => {
    if (k === axis) return;
    if (model.demo) return ctx.toast('Demo project · Period and Revision axes run on your own projects');
    setAxis(k); setPick(null);
  };

  // The open cell: literal on the demo, computed on a real project.
  let cell = null;
  if (open && model.demo) cell = model.cell;
  else if (open) {
    const row = model.rows[open.row], col = open.col === 'total' ? { lbl: 'Project', ids: model.s.acts.map(a => a.id) } : model.cols[open.col];
    const c = open.col === 'total' ? row.total : row.cells[open.col];
    const acts = cellActs(model.s, row.def, c.ids || [], ctx.startDate);
    const note = c.den ? `${c.num} of ${c.den} ${row.def.scope === 'links' ? 'links' : 'activities'}` : `${acts.length} activit${acts.length === 1 ? 'y' : 'ies'}`;
    cell = {
      title: `${row.def.code} ${row.def.name} × ${col.lbl}`, chip: c.result === 'empty' ? '—' : c.result + ' · ' + c.text, result: c.result,
      note: note + (row.def.scope === 'links' ? ' · list shows successors' : ' · list count = cell count'), acts,
      other: [`Project · ${row.total.den ? row.total.num + ' of ' + row.total.den : row.total.text}`, `Revision ${ctx.meta.rev} · ${row.total.text}`],
    };
  }
  const cellChip = cell ? (cell.result ? CHIP[cell.result] : 'f') : null;
  const gantt = () => { const id = cell && cell.acts[0] && cell.acts[0].id; if (id && ctx.v && ctx.v.onAgMatchFocus) ctx.v.onAgMatchFocus(id); else ctx.toast('No activity in this cell'); };
  const xname = t => (ctx.meta.name || 'project').replace(/\W+/g, '-') + '-' + t + '.xlsx';
  const excelRibbon = () => download(xname('ribbon-' + axis), writeXlsx([{ name: 'Ribbon ' + axis, rows: [
    ['Metric', 'Name', ...model.cols.map(c => c.lbl), 'Project'],
    ...model.rows.map(r => [r.def.code, r.def.name, ...r.cells.map(c => c.text), r.total.text]),
    ['Score', 'pass share', ...model.scores.map(x => x.score), model.total.score],
  ] }]), XLSX_MIME);
  const excelCell = () => cell && download(xname('ribbon-cell'), writeXlsx([{ name: 'Cell', rows: [[cell.title], ['ID', 'Name', 'WBS', 'Failing value', 'Start', 'Finish', 'TF'], ...cell.acts.map(a => [a.id, a.name, a.wbs, a.value, a.start, a.finish, a.tf])] }]), XLSX_MIME);

  return (
    <div className="anq" data-testid="ribbon-screen" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div className="ph"><span className="lbl">Ribbon analyzer</span><span style={{ fontSize: 11.5, color: '#8A8264' }}>{model.caption}</span><div style={{ flexGrow: 1 }} />
          <span className="lbl">Axis</span>
          <div className="seg">{AXES.map(([k, t]) => <button key={k} type="button" className={'pill' + (axis === k ? ' on' : '')} onClick={() => chooseAxis(k)}>{t}</button>)}</div>
          <button className="btn ghost sm" type="button" onClick={excelRibbon}>⤓ Excel</button></div>
        <div className="tr" style={{ gridTemplateColumns: COLS, columnGap: 8, padding: '0 14px', height: 40, background: '#F3ECDD' }}>
          <span className="th">{AXIS_HEAD[axis]}</span>
          {model.cols.map(c => (
            <div key={c.key} style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
              <b style={{ fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={c.lbl}>{c.lbl}</b>
              <span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>{c.sub}</span></div>
          ))}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}><b style={{ fontSize: 11.5 }}>Project</b><span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>{model.totalSub}</span></div>
        </div>
        {model.rows.map((r, i) => (
          <div key={r.def.code} className="tr" style={{ gridTemplateColumns: COLS, columnGap: 8, padding: '0 14px', height: 25 }} data-testid={'ribbon-' + r.def.code}>
            <span style={{ display: 'flex', gap: 8, alignItems: 'baseline', whiteSpace: 'nowrap', overflow: 'hidden' }}><span className="code" style={{ width: 28 }}>{r.def.code}</span><b style={{ fontWeight: 600 }}>{r.def.name}</b></span>
            {r.cells.map((c, j) => <Cell key={j} c={c} on={open && open.row === i && open.col === j} onClick={c.result === 'empty' ? undefined : () => setPick({ row: i, col: j })} />)}
            <span><Cell c={r.total} on={open && open.row === i && open.col === 'total'} onClick={model.demo || r.total.result === 'n/c' ? undefined : () => setPick({ row: i, col: 'total' })} /></span>
          </div>
        ))}
        <div className="tr" style={{ gridTemplateColumns: COLS, columnGap: 8, padding: '0 14px', height: 46, borderBottom: 0, background: '#F3ECDD' }}>
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span className="lbl">Ribbon score</span><span className="mono" style={{ fontSize: 9.5, color: '#8A8264' }}>pass · warn · fail · pass share</span></span>
          {model.scores.map((x, j) => <Score key={j} x={x} />)}
          <span><Score x={model.total} /></span>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 420px', gap: 10, flexGrow: 1, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }} data-testid="ribbon-cell">
          {cell ? <>
            <div className="ph"><span className="lbl">Cell</span><b style={{ fontSize: 12.5 }}>{cell.title}</b><span className={'chip' + (cellChip ? ' ' + cellChip : '')} style={cellChip ? undefined : EMPTY}>{cell.chip}</span><span style={{ fontSize: 11.5, color: '#8A8264' }}>{cell.note}</span><div style={{ flexGrow: 1 }} />
              <button className="btn ghost sm" type="button" onClick={gantt}>↗ Gantt</button><button className="btn ghost sm" type="button" onClick={excelCell}>⤓ Excel</button></div>
            <div className="tr" style={{ gridTemplateColumns: ACOLS, height: 24, padding: '0 14px' }}><span className="th">ID</span><span className="th">Name</span><span className="th">WBS</span><span className="th">Failing value</span><span className="th">Start</span><span className="th">Finish</span><span className="th" style={{ textAlign: 'right' }}>TF</span></div>
            {cell.acts.map(a => (
              <div key={a.id} className="tr mono click" style={{ gridTemplateColumns: ACOLS, height: 28, padding: '0 14px', fontSize: 11 }} onClick={() => ctx.v && ctx.v.onAgMatchFocus && ctx.v.onAgMatchFocus(a.id)}>
                <span style={{ fontWeight: 600 }}>{a.id}</span>
                <span style={{ fontFamily: "'Space Grotesk', sans-serif", fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.name}{a.tag ? <span className="tag" style={{ height: 17, padding: '0 7px', fontSize: 9, marginLeft: 4 }}>{a.tag}</span> : null}</span>
                <span style={{ color: '#5C6B60', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.wbs}</span>
                <span style={{ color: '#B63A20', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.value}</span>
                <span>{a.start}</span><span>{a.finish}</span>
                <span style={{ textAlign: 'right', ...(a.tf != null && a.tf <= 0 ? { color: '#B63A20' } : {}) }}>{a.tf == null ? '—' : a.tf}</span>
              </div>
            ))}
            {!cell.acts.length ? <div style={{ padding: '10px 14px', fontSize: 11.5, color: '#8A8264' }}>No activity sits in this cell.</div> : null}
            <div style={{ flexGrow: 1 }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderTop: '1px solid #EAE0CC', fontSize: 11, color: '#8A8264' }}>
              <span>Same cell on the other axes:</span>
              {cell.other.map((t, i) => <React.Fragment key={i}>{i ? <span>·</span> : null}<span className="mono" style={{ fontSize: 10.5, color: '#3E4B41' }}>{t}</span></React.Fragment>)}
              <div style={{ flexGrow: 1 }} /><span className="mono" style={{ fontSize: 10 }}>TF in working days · own calendar</span></div>
          </> : <div style={{ padding: 14, fontSize: 12, color: '#8A8264' }}>No cell fails. Click any cell to list its activities.</div>}
        </div>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">Reading the ribbon</span><div style={{ flexGrow: 1 }} /><span className="chip p">pass</span><span className="chip w">warn</span><span className="chip f">fail</span><span className="chip n">n/c</span><span className="chip" style={EMPTY}>—</span></div>
          <div style={{ padding: '9px 14px', display: 'flex', flexDirection: 'column', gap: 7, fontSize: 11.5, lineHeight: 1.45, color: '#3E4B41' }} data-testid="ribbon-reading">
            <span><b>Across.</b> {model.reading.across}</span>
            <span><b>Down.</b> {model.reading.down}</span>
            <span><b>Axes.</b> {model.demo ? 'Period = months, Oct 2024 = rev 07 vs rev 06; Revision = rev 01 … rev 07. Same metrics, same scheme.' : 'Period = month of forecast or actual finish (half-years past 8 months); Revision = this file. Same metrics, same scheme.'}</span>
            <span style={{ color: '#8A8264' }}>— = no denominator in the column (all activities done, or no baseline finish before the data date). n/c = not computable, named, never a pass.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
Ribbon.caption = ctx => <Stepper on={3} ctx={ctx} />;
