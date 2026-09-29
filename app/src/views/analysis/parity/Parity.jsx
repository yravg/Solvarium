import React, { useMemo, useState } from 'react';
import { parityFor, runParity } from '../../../analysis/parity/api.js';
import { checkPreconditions, optionInPlay } from '../../../analysis/parity/parity.js';
import { solveTimeCpm } from '../../../analysis/parity/timeCpm.js';
import { RESOLUTIONS, DEFAULT_UNITS, DISPLAYS, fmtDate, fmtHours } from '../../../analysis/parity/units.js';
import { PARITY_DEMO } from './demo.js';

// Assurance · Parity (Parity.dc.html, F01–F02): scheduling options read from the file, the six
// preconditions, the zero-tolerance comparison with P6's own dates and the mismatch table.
// Riverside demo = artboard values; an imported XER is computed by the analysis CPM (analysis/parity).
const OCOLS = '96px 1fr 110px';
const RCOLS = '50px minmax(0, 1fr) 80px 94px 94px 94px 94px 36px 42px 44px';
const MCOLS = '50px 120px 30px 100px 100px 44px 84px minmax(0, 1fr)';
const FLOAT = [['FT_FF', 'Finish'], ['FT_SF', 'Start'], ['FT_Smallest', 'Smallest']];
const RED = '#D9482B', OK = '#2F6B4F', BAD = '#B4451F';
const Row = ({ cols, last, children, style }) => <div className="tr" style={{ gridTemplateColumns: cols, ...(last ? { borderBottom: 0 } : null), ...style }}>{children}</div>;
const signed = (s) => String(s).replace(/^-/, '−');

// Real file -> the same shape the demo uses.
export function parityModel(ctx, { unit, display, floatCopy, run }) {
  const xer = ctx.source && ctx.source.xer;
  if (!xer) return null;
  const p = run ? runParity(xer, { unit }) : parityFor(xer, unit);
  const net = p.net;
  if (!net) return { state: p.state, reason: p.reason, empty: true };
  const res = floatCopy && floatCopy !== net.options.floatType && p.res && p.res.ok
    ? solveTimeCpm({ ...net, options: { ...net.options, floatType: floatCopy } }) : p.res;
  const pre = p.pre || checkPreconditions(net);
  const cm = net.calMeta, perH = 3600000 / unit;
  const calLabel = (id) => { const c = cm[id]; if (!c) return id; const d = Object.values(c.week || {}).filter(x => x && x.length).length; return c.name + (d ? ' ' + d + 'd×' + c.hoursPerDay + 'h' : ''); };
  const cals = [...new Set(net.tasks.map(t => t.cal))];
  const levelNote = pre.items.find(i => i.key === 'level').note;
  const options = [
    ...net.optionRows.map(r => r.key === 'open' ? { ...r, value: r.value + ' · ' + net.info.openEnds + ' found' }
      : r.key === 'outer' ? { ...r, value: r.value + ' · ' + net.info.external + ' in file' } : r),
    { key: 'level', label: 'Levelling', value: /no levelling/.test(levelNote) ? 'Not applied · unlevelled' : 'Early dates compared · unlevelled', field: 'restart_date' },
    { key: 'cals', label: 'Calendars', value: cals.length + ' · ' + cals.map(c => (cm[c] && cm[c].name) || c).slice(0, 3).join(' · ') + (cals.length > 3 ? ' …' : ''), field: cals.slice(0, 3).map(c => (cm[c] ? cm[c].hoursPerDay : '?') + 'h').join(' · ') + '/day' },
  ];
  const cmp = p.cmp;
  const miss = new Map(); if (cmp) for (const m of cmp.mismatches) miss.set(m.i, (miss.get(m.i) || 0) + 1);
  const rows = [];
  if (res && res.ok) net.tasks.forEach((t, i) => {
    if (t.type === 'loe' || t.type === 'wbs') return;
    const cal = net.cals[t.cal], tf = res.TF[i];
    const scored = t.status === 'NotStart' && cmp;
    rows.push({ id: t.code, name: t.name + (t.type === 'finish' || t.type === 'start' ? ' ◆' : ''), cal: calLabel(t.cal), es: res.ES[i], ef: res.EF[i], ls: res.LS[i], lf: res.LF[i],
      tfh: tf == null ? null : tf / perH, tfwd: tf == null ? null : tf / cal.unitsPerDay(), p6: scored ? (5 - (miss.get(i) || 0)) + '/5' : t.status === 'Complete' ? 'done' : 'active', off: miss.has(i) });
  });
  rows.sort((a, b) => (a.off === b.off ? (a.es || 0) - (b.es || 0) : a.off ? -1 : 1));
  let finIdx = -1;
  if (res && res.ok) res.EF.forEach((v, i) => { if (v === res.finish && (finIdx < 0 || net.tasks[i].type === 'finish')) finIdx = i; });
  const fmtVal = (m, v) => m.field === 'TF' ? fmtHours(v) + 'h · ' + (v * perH / net.cals[m.cal].unitsPerDay()).toFixed(1) + ' wd' : fmtDate(v, display);
  return {
    state: p.state, reason: p.reason || null, mismatches: p.mismatches, dataDate: net.dataDate, version: net.info.version,
    options, pre: pre.items, preMet: pre.items.filter(i => i.ok).length,
    compared: cmp ? cmp.fields : null, acts: cmp ? cmp.activities : null,
    finish: res && res.ok ? res.finish : null, finishCode: finIdx >= 0 ? net.tasks[finIdx].code : '',
    p6Same: res && res.ok && net.info.scdEnd != null ? net.cals[net.tasks[finIdx].cal].idx(net.info.scdEnd) === net.cals[net.tasks[finIdx].cal].idx(res.finish) : null,
    rows, floatType: net.options.floatType, copy: res !== p.res,
    mism: (cmp ? cmp.mismatches : []).map(m => ({ id: m.code, name: m.name, field: m.field, p6: fmtVal(m, m.p6), ours: fmtVal(m, m.ours),
      delta: (m.deltaUnits > 0 ? '+' : '') + signed(fmtHours(m.deltaUnits / perH)) + 'h', cal: calLabel(m.cal), option: optionInPlay(net, m) })),
  };
}

function csv(model, meta) {
  const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const lines = [['Parity', model.state, model.mismatches ?? '', meta.name, meta.rev].map(q).join(','), ['ID', 'Activity', 'Calendar', 'ES', 'EF', 'LS', 'LF', 'TF h', 'TF wd', 'P6'].map(q).join(',')];
  for (const r of model.rows) lines.push([r.id, r.name, r.cal, fmtDate(r.es), fmtDate(r.ef), fmtDate(r.ls), fmtDate(r.lf), fmtHours(r.tfh), r.tfwd == null ? '' : r.tfwd.toFixed(1), r.p6].map(q).join(','));
  if (model.mism.length) { lines.push(''); lines.push(['ID', 'Activity', 'Field', 'P6 value', 'SchedMate', 'Delta', 'Calendar', 'Option in play'].map(q).join(',')); for (const m of model.mism) lines.push([m.id, m.name, m.field, m.p6, m.ours, m.delta, m.cal, m.option].map(q).join(',')); }
  return lines.join('\r\n');
}
function download(name, text) {
  if (typeof document === 'undefined') return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function Parity({ ctx }) {
  const bag = ctx.an.parity || {};
  const units = { ...DEFAULT_UNITS, ...(bag.units || {}) };
  const unit = RESOLUTIONS[units.resolution] || 60000;
  const [display, setDisplay] = useState(bag.display || units.display);
  const [floatSel, setFloatSel] = useState(null);
  const [floatCopy, setFloatCopy] = useState(null);
  const [run, setRun] = useState(0);
  const xer = ctx.source && ctx.source.xer;
  const real = useMemo(() => (ctx.isDemo ? null : parityModel(ctx, { unit, display, floatCopy, run })), [ctx.isDemo, xer, unit, display, floatCopy, run]);
  const demo = ctx.isDemo || !real;
  const D = PARITY_DEMO;
  const m = ctx.meta;
  const state = demo ? 'passed' : real.state;
  const mis = demo ? 0 : real.mismatches;
  const selFloat = floatSel || (demo ? 'FT_FF' : real.floatType);

  const rerun = () => { setRun(n => n + 1); ctx.toast(demo ? 'Re-run · demo values' : 'Parity re-checked against the file'); };
  const recalc = () => {
    if (demo) return ctx.toast('Demo project · open a P6 file to recalculate a copy');
    setFloatCopy(selFloat === real.floatType ? null : selFloat);
    ctx.toast(selFloat === real.floatType ? 'Copy matches the file option' : 'Copy recalculated · ' + FLOAT.find(f => f[0] === selFloat)[1].toLowerCase() + ' float · ' + m.rev + ' untouched');
  };
  const exp = () => { if (demo) return ctx.toast('Demo project · open a P6 file to export its parity report'); download('parity-' + String(m.name || 'project').replace(/\W+/g, '-') + '.csv', csv(real, m)); };
  const setDisp = (d) => { setDisplay(d); ctx.setAn('parity', { display: d }); };
  const dt = (t) => fmtDate(t, display);

  if (!demo && real.empty) {
    return (
      <div style={{ padding: '10px 14px 12px' }} data-testid="parity-screen">
        <div className="panel" style={{ padding: 14, fontSize: 12, color: '#5C6B60' }}><b style={{ color: BAD }}>Parity not checked.</b> {real.reason}</div>
      </div>
    );
  }
  const options = demo ? D.options : real.options;
  const pre = demo ? D.pre : real.pre;
  const preMet = demo ? 6 : real.preMet;
  const rows = demo ? D.rows : real.rows;
  const mism = demo ? D.mism : real.mism;
  const noteRej = demo ? D.rejected : state === 'rejected' ? { head: m.rev + ' · REJECTED, NOT SCORED', text: real.reason } : state === 'loop' ? { head: m.rev + ' · CIRCULAR LOGIC, NOT SCORED', text: real.reason } : null;
  const kTone = state === 'passed' ? { borderColor: '#B7CFC0', background: '#EEF4EC' } : state === 'failed' ? { borderColor: '#EBB9AC', background: '#FBEFE9' } : { borderColor: '#E3CD98', background: '#F8F0DC' };
  const kColor = state === 'passed' ? OK : state === 'failed' ? BAD : '#9A6C12';

  return (
    <div data-testid="parity-screen" style={{ display: 'grid', gridTemplateColumns: '440px minmax(0, 1fr)', gap: 10, padding: '10px 14px 12px', boxSizing: 'border-box', minHeight: '100%' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">Scheduling options · from file</span><div style={{ flexGrow: 1 }} />
            {demo ? <span className="tag ok"><span className="dot" />same as rev 06</span> : <span className="tag"><span className="dot" style={{ background: '#8A8264' }} />P6 {real.version || '—'}</span>}
          </div>
          <div className="tr h" style={{ gridTemplateColumns: OCOLS }}><span>Option</span><span>Value</span><span>File field</span></div>
          {options.map((o, i) => (
            <Row key={o.key || o.label} cols={OCOLS} last={i === options.length - 1}><span>{o.label}</span><b style={{ fontSize: 11.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={o.value}>{o.value}</b><span className="m" style={{ color: '#8A8264' }} title={o.field}>{o.field}</span></Row>
          ))}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px 4px', borderTop: '1px solid #EAE0CC', background: '#F6F0E2' }}>
            <span className="lbl">Float on a copy</span>
            <div className="seg">{FLOAT.map(([k, l]) => <button key={k} type="button" className={'pill' + (selFloat === k ? ' on' : '')} onClick={() => setFloatSel(k)}>{l}</button>)}</div>
            <div style={{ flexGrow: 1 }} />
            <button className="btn ink sm" type="button" onClick={recalc} data-testid="parity-copy">Recalculate copy</button>
          </div>
          <div style={{ padding: '2px 14px 8px', background: '#F6F0E2', fontSize: 11, color: '#5C6B60' }}>
            {!demo && real.copy ? <><b>Showing the copy</b> · {FLOAT.find(f => f[0] === floatCopy)[1].toLowerCase()} float. </> : null}
            The copy's float changes as the option describes and shows in its Gantt. {m.rev} stays untouched.
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flexGrow: 1, minHeight: 0 }}>
          <div className="ph"><span className="lbl">Parity preconditions</span><span className="cap"><span style={{ color: preMet === pre.length ? OK : BAD }}>{preMet}/{pre.length} met</span></span><div style={{ flexGrow: 1 }} /><span className="cap">fail = rejected, not scored</span></div>
          <div style={{ padding: '5px 14px', display: 'flex', flexDirection: 'column', fontSize: 11.5 }}>
            {pre.map(p => (
              <div key={p.key || p.label} style={{ display: 'grid', gridTemplateColumns: '14px 1fr', gap: '0 8px', padding: '3px 0' }}>
                <b style={{ color: p.ok ? OK : BAD }}>{p.ok ? '✓' : '✗'}</b><span><b>{p.label}</b> <span className="mono" style={{ fontSize: 10, color: '#8A8264' }}>{p.note}</span></span>
              </div>
            ))}
          </div>
          {noteRej ? (
            <div style={{ margin: '2px 14px 10px', padding: '6px 10px', border: '1px solid #EBB9AC', borderLeft: '3px solid ' + RED, borderRadius: 6, background: '#FBEFE9', fontSize: 11, lineHeight: 1.5, color: '#5C3A2E' }} data-testid="parity-rejected">
              <span className="mono" style={{ fontSize: 10, fontWeight: 600, color: BAD }}>{noteRej.head}</span><br />{noteRej.text}
            </div>
          ) : null}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="ph"><span className="lbl">Parity result · {m.rev} vs file dates</span><span className="cap">zero tolerance · ES EF LS LF TF</span><div style={{ flexGrow: 1 }} />
            <div className="seg">{DISPLAYS.map(d => <button key={d} type="button" className={'pill' + (display === d ? ' on' : '')} onClick={() => setDisp(d)}>{d}</button>)}</div>
            <button className="btn ghost sm" type="button" onClick={exp}>↓ Export report</button>
            <button className="btn ink sm" type="button" onClick={rerun} data-testid="parity-rerun">Re-run check</button>
          </div>
          <div style={{ display: 'flex', alignItems: 'stretch', gap: 10, padding: '10px 14px 8px' }}>
            <div className="kpi" style={{ minWidth: 150, height: 58, boxSizing: 'border-box', ...kTone }}><span className="lbl">Parity</span>
              <span className="v" style={{ color: kColor }}>{mis == null ? '—' : mis}<small>{mis == null ? state : 'mismatches'}</small></span><span className="d">{state} · {m.rev}</span></div>
            <div className="kpi" style={{ minWidth: 120, height: 58, boxSizing: 'border-box' }}><span className="lbl">Compared</span>
              <span className="v">{demo ? 150 : real.compared ?? '—'}<small>values</small></span><span className="d">{demo ? '30' : real.acts ?? 0} activities × 5 fields</span></div>
            <div className="kpi" style={{ minWidth: 150, height: 58, boxSizing: 'border-box' }}><span className="lbl">{units.resolution === 'second' ? 'Second' : 'Minute'} CPM finish</span>
              <span className="v" style={{ fontSize: 17 }}>{demo ? D.finish : dt(real.finish)}</span>
              <span className="d">{demo ? D.finishNote : real.finishCode + (real.p6Same == null ? '' : real.p6Same ? ' · P6 same' : ' · P6 differs')}</span></div>
            <div style={{ flexGrow: 1, display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
              {(demo ? D.revs : [{ rev: m.rev, date: fmtDate(real.dataDate, 'd').slice(0, 5), res: state === 'passed' ? 'pass' : state === 'failed' ? real.mismatches + ' off' : state === 'loop' ? 'loop' : 'reject', cur: true }]).map(r => (
                <div key={r.rev} className="card" title={r.title} style={{ padding: '5px 6px', display: 'flex', flexDirection: 'column', gap: 2, ...(r.cur ? { borderColor: '#14332C', background: '#FBF7EE' } : r.res === 'loop' ? { borderColor: '#E3CD98' } : r.res !== 'pass' ? { borderColor: '#EBB9AC' } : null) }}>
                  <span className="mono" style={{ fontSize: 10, fontWeight: 600 }}>{r.rev}</span><span className="mono" style={{ fontSize: 9, color: '#8A8264' }}>{r.date}</span>
                  <span><span className={'res ' + (r.res === 'pass' ? 'pass' : r.res === 'loop' ? 'warn' : 'fail')}>{r.res}</span></span>
                </div>
              ))}
            </div>
          </div>
          <div className="tr h" style={{ gridTemplateColumns: RCOLS }}><span>ID</span><span>Activity</span><span>Calendar</span><span>ES</span><span>EF</span><span>LS</span><span>LF</span><span className="n">TF h</span><span className="n">TF wd</span><span className="n">P6</span></div>
          <div style={{ maxHeight: demo ? undefined : 260, overflow: 'auto' }} data-testid="parity-rows">
            {rows.map((r, i) => {
              const neg = demo ? r.neg : r.tfh != null && r.tfh <= 0;
              return (
                <Row key={r.id + i} cols={RCOLS}>
                  <span className="m">{r.id}</span><span title={r.name}>{r.name}</span><span className="m" style={{ color: '#8A8264' }}>{r.cal}</span>
                  <span className="m">{demo ? r.es : dt(r.es)}</span><span className="m">{demo ? r.ef : dt(r.ef)}</span><span className="m">{demo ? r.ls : dt(r.ls)}</span><span className="m">{demo ? r.lf : dt(r.lf)}</span>
                  <span className="n" style={neg ? { color: RED } : undefined}>{demo ? r.tfh : fmtHours(r.tfh)}</span>
                  <span className="n" style={neg ? { color: RED } : undefined}>{demo ? r.tfwd : r.tfwd == null ? '—' : signed(r.tfwd.toFixed(1))}</span>
                  <span className="n" style={{ color: r.off ? BAD : /\/5$/.test(r.p6) ? OK : '#8A8264' }}>{r.p6}</span>
                </Row>
              );
            })}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 14px 8px', fontSize: 11, color: '#8A8264' }}>
            <span className="mono" style={{ fontSize: 10 }}>{demo ? '+ 22 more activities · all 5/5' : rows.length + ' activities · not-started ones compared'}</span>
            <span className="mono" style={{ fontSize: 10, color: OK }}>CPM to the minute · seconds optional · drives Gantt, KPIs and analysis once parity passes</span>
            <div style={{ flexGrow: 1 }} /><span>TF wd on own calendar</span>
          </div>
        </div>

        <div className="panel" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', flexGrow: 1, minHeight: 0 }}>
          <div className="ph"><span className="lbl">Mismatch table · {demo ? 'rev 05' : m.rev}</span>
            {demo ? <span className="tag bad"><span className="dot" />Parity failed · 4 mismatches · rev 05</span>
              : state === 'failed' ? <span className="tag bad"><span className="dot" />Parity failed · {mis} mismatches · {m.rev}</span>
              : state === 'passed' ? <span className="tag ok"><span className="dot" />no mismatches</span> : <span className="tag warn"><span className="dot" />not scored</span>}
            <span className="cap">data date {demo ? '13/09/2024 08:00' : fmtDate(real.dataDate, 'h:mm', { year4: true })}</span><div style={{ flexGrow: 1 }} />
            <button className="btn ghost sm" type="button" onClick={exp}>↓ Export</button>
          </div>
          <div className="tr h" style={{ gridTemplateColumns: MCOLS }}><span>ID</span><span>Activity</span><span>Field</span><span>P6 value</span><span>SchedMate</span><span className="n">Δ</span><span>Calendar</span><span>Option in play</span></div>
          <div style={{ overflow: 'auto', minHeight: 0, maxHeight: demo ? undefined : 240 }} data-testid="parity-mismatches">
            {mism.map((x, i) => (
              <Row key={x.id + x.field + i} cols={MCOLS}>
                <span className="m">{x.id}</span><span title={x.name}>{x.name}</span><b className="m">{x.field}</b><span className="m">{x.p6}</span>
                <span className="m" style={{ color: BAD }}>{x.ours}</span><span className="n" style={{ color: BAD }}>{x.delta}</span><span className="m" style={{ color: '#8A8264' }}>{x.cal}</span><span title={x.option}>{x.option}</span>
              </Row>
            ))}
            {!demo && !mism.length ? <div style={{ padding: '8px 14px', fontSize: 11, color: '#5C6B60' }}>{state === 'passed' ? 'Every compared value equals the date P6 stored.' : 'Not scored: ' + (real.reason || state) + '.'}</div> : null}
          </div>
          {demo ? (
            <div style={{ margin: '8px 14px 10px', padding: '6px 10px', border: '1px solid #E0D6C2', borderRadius: 6, background: '#F6F0E2', fontSize: 11, lineHeight: 1.5, color: '#3E4B41' }}>
              <b>Cause.</b> {D.cause} <span className="res fail">parity failed</span> stamp.
            </div>
          ) : state === 'failed' ? (
            <div style={{ margin: '8px 14px 10px', padding: '6px 10px', border: '1px solid #E0D6C2', borderRadius: 6, background: '#F6F0E2', fontSize: 11, lineHeight: 1.5, color: '#3E4B41' }}>
              Every metric, diff and simulation on {m.rev} keeps its <span className="res fail">parity failed</span> stamp until the dates match.
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
