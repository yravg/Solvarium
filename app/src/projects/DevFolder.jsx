// Development shelf panels (C2): the run panel in the side area, and the update cycle block in a project's Detail. Logic in devFolder.js.
import React, { useEffect, useState } from 'react';
import { Btn } from './a1.jsx';
import { tr } from '../i18n/index.js';
import { runDev, ensureDevProject, saveDevRun, CADENCES, defaultCadence, nextDue, runProjectUpdate, exploreRun, exploreText } from './devFolder.js';
import { compareSolutions } from '../agent/workflow/explore.js';
import { fmtDate } from './store.js';
import { k } from '../../vendor/yravg-a1/screens/app-shell';

const sg = (n) => (n > 0 ? '+' + n : String(n));
const status = (t) => (t.pending ? 'pending' : t.pass ? 'pass' : 'fail');
const sayGot = (g) => (g && g.kind ? `${g.kind} ${g.value} · ${(g.ids || []).join(', ') || '-'}` : '-');
const sayWant = (t) => (t.kind ? `${t.kind} ${t.value} · ${(t.ids || []).join(', ')}` : '');

function Stages({ stages }) {
  return (
    <>
      <table className="dv-table" aria-label={tr('ws.dv.title')} data-testid="dev-stages">
        <thead><tr><th>{tr('ws.dv.col_stage')}</th><th>{tr('ws.dv.col_result')}</th><th>{tr('ws.dv.col_value')}</th></tr></thead>
        {stages.map(s => (
          <tbody key={s.stage}>
            <tr data-testid={'dev-stage-' + s.stage}><td>{s.stage}</td><td data-result={s.pass ? 'pass' : 'fail'}>{tr(s.pass ? 'ws.dv.pass' : 'ws.dv.fail')}</td><td>{s.value}</td></tr>
            <tr><td colSpan={3} className="dv-detail"><span className={k('sr')}>{tr('ws.dv.col_detail')}: </span>{s.detail}</td></tr>
          </tbody>
        ))}
      </table>
      {stages.filter(s => s.turns && s.turns.length).map(s => (
        <details key={s.stage} className="dv-turns">
          <summary>{tr('ws.dv.turns', { stage: s.stage, n: s.turns.length })}</summary>
          <ul>{s.turns.map((t, i) => (
            <li key={i}><b>{t.q}</b>{t.got !== undefined ? <> · {tr('ws.dv.produced')}: {sayGot(t.got)}{sayWant(t) ? <> · {tr('ws.dv.expected')}: {sayWant(t)}</> : null}</> : null} · <span data-result={status(t)}>{tr('ws.dv.' + status(t))}</span>{t.detail ? ': ' + t.detail : ''}</li>
          ))}</ul>
        </details>
      ))}
    </>
  );
}

function Periods({ periods }) {
  return (
    <>
      <table className="dv-table" aria-label={tr('ws.dv.kind_cycle')} data-testid="dev-periods">
        <thead><tr><th>{tr('ws.dv.col_period')}</th><th>{tr('ws.dv.col_dd')}</th><th>{tr('ws.dv.col_prev')}</th><th>{tr('ws.dv.col_base')}</th><th>{tr('ws.dv.col_crit')}</th><th>{tr('ws.dv.col_float')}</th></tr></thead>
        <tbody>{periods.map(p => <tr key={p.label}><td>{p.label}</td><td>{p.dataDate}</td><td>{sg(p.finish.movePrev)}</td><td>{sg(p.finish.moveBase)}</td><td>{p.critical.added.length}</td><td>{p.floatErosion.length}</td></tr>)}</tbody>
      </table>
      <h3 className="pj-detail-h">{tr('ws.dv.narrative')}</h3>
      {periods.map((p, i) => <details key={p.label} className="dv-turns" open={i === periods.length - 1}><summary>{p.label}</summary><ul data-testid="dev-narrative">{p.narrative.map((l, j) => <li key={j}>{l}</li>)}</ul></details>)}
    </>
  );
}

const COLORS = ['#1f77b4', '#d95f02', '#2ca02c', '#9467bd', '#c9a100', '#17becf', '#e7298a', '#7f7f7f']; // one per what-if; the base plan is the hollow ring
const money = (v) => Math.round(v).toLocaleString('en-GB');

function Cloud({ series, hidden, pick, onPick }) {
  const pts = series.flatMap((s, si) => (hidden.has(s.id) ? [] : s.solutions.map((x, i) => ({ x, si, i, sid: s.id, name: s.name }))));
  if (pts.length < 2) return null;
  const W = 520, H = 260, P = 44, xs = pts.map(p => p.x.calendarDays), ys = pts.map(p => p.x.cost);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const sx = (v) => P + (x1 === x0 ? 0.5 : (v - x0) / (x1 - x0)) * (W - 2 * P), sy = (v) => H - P - (y1 === y0 ? 0.5 : (v - y0) / (y1 - y0)) * (H - 2 * P);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={tr('ws.dv.ex_scatter')} data-testid="ex-scatter" style={{ maxWidth: '100%', height: 'auto' }}>
      <line x1={P} y1={H - P} x2={W - P} y2={H - P} stroke="currentColor" opacity=".4" /><line x1={P} y1={P} x2={P} y2={H - P} stroke="currentColor" opacity=".4" />
      <text x={W / 2} y={H - 8} fontSize="11" textAnchor="middle" fill="currentColor">{tr('ws.dv.ex_axis_days')} ({x0}-{x1})</text>
      <text x={12} y={H / 2} fontSize="11" textAnchor="middle" fill="currentColor" transform={`rotate(-90 12 ${H / 2})`}>{tr('ws.dv.ex_axis_cost')} ({money(y0)}-{money(y1)})</text>
      {pts.map(p => {
        const on = pick && pick.sid === p.sid && pick.i === p.i, c = p.si ? COLORS[(p.si - 1) % COLORS.length] : 'currentColor';
        return <circle key={p.sid + p.i} cx={sx(p.x.calendarDays)} cy={sy(p.x.cost)} r={on ? 8 : 5.5} tabIndex={0} role="button" data-testid={`ex-pt-${p.sid}-${p.i}`}
          aria-label={`${p.name}: ${p.x.calendarDays} ${tr('ws.dv.ex_days')}, ${money(p.x.cost)}`} aria-pressed={!!on} onClick={() => onPick({ sid: p.sid, i: p.i })}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick({ sid: p.sid, i: p.i }); } }}
          fill={p.si ? c : 'none'} fillOpacity=".6" stroke={c} strokeWidth={p.si ? 1 : 2} style={{ cursor: 'pointer' }} />;
      })}
    </svg>
  );
}

/** "Explore scenarios": what-ifs of a principal planner, a cloud of solutions each, time vs cost; click a point to compare it with the base plan. */
function Explore({ row, pv }) {
  const [ex, setEx] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [hidden, setHidden] = useState(() => new Set()), [pick, setPick] = useState(null), [text, setText] = useState(''), [extra, setExtra] = useState([]);
  const guard = async (fn) => { setErr(''); setBusy(true); try { return await fn(); } catch (e) { setErr(tr('ws.dv.failed', { error: e.message })); return null; } finally { setBusy(false); } };
  const find = async () => { const r = await guard(() => exploreRun(pv, row)); if (r) { setEx(r); setExtra([]); setHidden(new Set()); setPick(null); } };
  const add = async () => {
    const r = await guard(() => exploreText(ex.project, text));
    if (!r) return;
    if (r.reason) setErr(tr('ws.dv.ex_refused', { reason: r.reason })); else { setExtra(x => [...x, r]); setText(''); }
  };
  const series = ex ? [ex.base, ...ex.scenarios, ...extra] : [];
  const sel = pick && series.find(s => s.id === pick.sid), sol = sel && sel.solutions[pick.i], d = sol && compareSolutions(ex.base.best, sol);
  const sg = (n) => (n > 0 ? '+' : '') + n;
  return (
    <section aria-label={tr('ws.dv.explore_hd')} data-testid="dev-explore">
      <h3 className="pj-detail-h">{tr('ws.dv.explore_hd')}</h3>
      <Btn data-testid="ex-find" disabled={busy} onClick={find}>{tr(busy && !ex ? 'ws.dv.running' : ex ? 'ws.dv.ex_again' : 'ws.dv.ex_find')}</Btn>
      {err ? <div className="error" role="alert" data-testid="ex-err">{err}</div> : null}
      {ex ? <>
        <ul className="dv-legend" aria-label={tr('ws.dv.ex_legend')}>{series.map((s, si) => (
          <li key={s.id}><label><input type="checkbox" data-testid={'ex-legend-' + s.id} checked={!hidden.has(s.id)} onChange={() => setHidden(h => { const n = new Set(h); n.has(s.id) ? n.delete(s.id) : n.add(s.id); return n; })} />
            <span className="dv-swatch" aria-hidden="true" style={{ background: si ? COLORS[(si - 1) % COLORS.length] : 'transparent', borderColor: si ? COLORS[(si - 1) % COLORS.length] : 'currentColor' }} /> {s.name}</label></li>
        ))}</ul>
        <Cloud series={series} hidden={hidden} pick={pick} onPick={setPick} />
        {sol ? <div className="project-meta" role="status" data-testid="ex-pick">{sel.name}: {tr('ws.dv.ex_finish', { wd: sol.finish, cd: sol.calendarDays })} · {tr('ws.dv.ex_cost', { cost: money(sol.cost) })} · {tr('ws.dv.ex_delta', { cd: sg(d.calendarDays), cost: sg(Math.round(d.cost)) })}</div> : <div className="project-meta">{tr('ws.dv.ex_pickhint')}</div>}
        <label className="home-field">{tr('ws.dv.ex_text')}
          <input data-testid="ex-text" value={text} placeholder={tr('ws.dv.ex_text_ph')} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && text.trim() && !busy) add(); }} />
        </label>
        <Btn data-testid="ex-add" disabled={busy || !text.trim()} onClick={add}>{tr('ws.dv.ex_add')}</Btn>
        <table className="dv-table" aria-label={tr('ws.dv.ex_table')} data-testid="ex-table">
          <thead><tr><th>{tr('ws.dv.ex_what')}</th><th>{tr('ws.dv.ex_n')}</th><th>{tr('ws.dv.ex_range')}</th><th>{tr('ws.dv.ex_best')}</th></tr></thead>
          <tbody>{series.map(s => <tr key={s.id} data-testid={'ex-row-' + s.id}><td>{s.name}</td><td>{s.solutions.length}</td><td>{s.range.days[0]}-{s.range.days[1]} {tr('ws.dv.ex_days')}</td><td>{s.best.calendarDays} {tr('ws.dv.ex_days')} · {money(s.best.cost)}</td></tr>)}</tbody>
        </table>
        {ex.own ? null : <div className="project-meta" data-testid="ex-synthetic">{tr('ws.dv.ex_synthetic')}</div>}
      </> : null}
    </section>
  );
}

/** Side panel for one development project: run it, save the run on its current version, open it, update it. Remount per row. */
export function DevPanel({ row, pv, onSaved }) {
  const last = row.runs[0], it = row.item;
  const [res, setRes] = useState(last ? { ...last, kind: last.periods ? 'cycle' : 'scenario' } : null), [fresh, setFresh] = useState(false); // the last saved run shows first; Save run is for a new one
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const guard = async (fn) => { setErr(''); try { return await fn(); } catch (e) { setErr(tr('ws.dv.failed', { error: e.message })); return null; } };
  const run = async () => { setBusy(true); setMsg(''); const r = await guard(() => runDev(it)); setBusy(false); if (r) { setRes(r); setFresh(true); } };
  const save = () => guard(async () => { const p = row.p || await ensureDevProject(pv, it); if (p) { saveDevRun(pv, p, it, res); setFresh(false); setMsg(tr('ws.dv.saved', { code: p.code })); onSaved(); } });
  return (
    <aside className="pj-detail" data-testid="dev-panel" aria-label={tr('ws.dv.title')}>
      <div className="project-meta">{row.code}</div>
      <h2 className="pj-detail-name">{row.name}</h2>
      <div className="project-meta">{row.details}</div>
      <div className="home-feature-acts">
        <Btn primary data-testid="dev-run" disabled={busy} onClick={run}>{tr(busy ? 'ws.dv.running' : 'ws.dv.run')}</Btn>
        <Btn data-testid="dev-save" disabled={!fresh} onClick={save}>{tr('ws.dv.save')}</Btn>
        <Btn data-testid="dev-open" disabled={!row.p} onClick={() => pv.requestOpen(row.p)}>{tr('ws.dv.open')}</Btn>
      </div>
      <div role="status" aria-live="polite">{busy ? tr('ws.dv.running') : msg ? <span data-testid="dev-msg">{msg}</span> : null}</div>
      {err ? <div className="error" role="alert">{err}</div> : null}
      {res && res.score != null ? <div className="project-name" data-testid="dev-score">{tr('ws.dv.score')}: {res.score}/100</div> : null}
      {res && res.stages && res.stages.length ? <Stages stages={res.stages} /> : null}
      {res && res.periods ? <Periods periods={res.periods} /> : null}
      <Explore key={row.key + (row.p ? row.p.id : '')} row={row} pv={pv} />
      {row.p ? <UpdateCycle key={row.p.id} p={row.p} pv={pv} /> : null}
    </aside>
  );
}

/** Cadence, next due date and "Run update" for the project in Detail. Reads versions; never changes the schedule. */
export function UpdateCycle({ p, pv }) {
  const [cadence, setCadence] = useState(() => defaultCadence(p.name)), [due, setDue] = useState(null), [res, setRes] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { setRes(null); setErr(''); }, [p.id]);
  useEffect(() => { let on = true; nextDue(p, cadence).then(d => on && setDue(d), () => on && setDue(null)); return () => { on = false; }; }, [p.id, p.cutoffs.length, cadence]);
  const go = async () => { setBusy(true); setErr(''); try { setRes(await runProjectUpdate(pv, p, cadence)); } catch (e) { setRes(null); setErr(e.message); } setBusy(false); };
  return (
    <section aria-label={tr('ws.dv.uc_hd')} data-testid="update-cycle">
      <h3 className="pj-detail-h">{tr('ws.dv.uc_hd')}</h3>
      <label className="home-field">{tr('ws.dv.uc_cadence')}
        <select data-testid="uc-cadence" value={cadence} onChange={(e) => setCadence(e.target.value)}>{CADENCES.map(c => <option key={c} value={c}>{tr('ws.dv.' + c)}</option>)}</select>
      </label>
      {due ? <div className="project-meta" data-testid="uc-due">{tr('ws.dv.uc_next', { date: fmtDate(due) })}</div> : null}
      <Btn data-testid="uc-run" disabled={busy || p.cutoffs.length < 2} title={p.cutoffs.length < 2 ? tr('ws.dv.uc_need') : undefined} onClick={go}>{tr('ws.dv.uc_run')}</Btn>
      {p.cutoffs.length < 2 ? <div className="project-meta">{tr('ws.dv.uc_need')}</div> : null}
      {err ? <div className="error" role="alert">{err}</div> : null}
      {res ? <div data-testid="uc-result">
        <ul className="dv-lines" data-testid="uc-narrative">{res.narrative.map((l, i) => <li key={i}>{l}</li>)}</ul>
        <div className="project-meta">{res.saved && res.saved.ym ? tr('ws.dv.uc_saved', { ym: res.saved.ym }) : tr('ws.dv.uc_unsaved', { error: res.saved ? res.saved.error : '' })}</div>
      </div> : null}
    </section>
  );
}
