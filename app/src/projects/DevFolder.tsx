// Development shelf panels (C2): the run panel in the side area, and the update cycle block in a project's Detail. Logic in devFolder.ts.
import React, { useEffect, useState } from 'react';
import { Btn, k } from './a1.jsx';
import { tr } from '../i18n/index.js';
import { runDev, ensureDevProject, saveDevRun, CADENCES, defaultCadence, nextDue, runProjectUpdate } from './devFolder.ts';
import { Explore } from './ExploreScenarios.tsx';
import { fmtDate } from './store.js';

const BtnComp = Btn as (props: Record<string, any>) => React.ReactElement;

export interface DevTurnGot {
  kind?: string;
  value?: unknown;
  ids?: string[];
}

export interface DevTurn {
  q: string;
  got?: DevTurnGot;
  kind?: string;
  value?: unknown;
  ids?: string[];
  pending?: boolean;
  pass?: boolean;
  detail?: string;
}

export interface DevStage {
  stage: string;
  pass: boolean;
  value: unknown;
  detail?: string;
  turns?: DevTurn[];
}

export interface DevPeriod {
  label: string;
  dataDate: string;
  finish: { movePrev: number; moveBase: number };
  critical: { added: unknown[] };
  floatErosion: unknown[];
  narrative: string[];
}

export interface DevRunResult {
  kind?: string;
  score?: number | null;
  stages?: DevStage[];
  periods?: DevPeriod[];
  [key: string]: unknown;
}

export interface DevRow {
  key: string;
  code: string;
  name: string;
  details: string;
  runs: DevRunResult[];
  item: Record<string, any>;
  p?: { id: string; code: string; name: string; cutoffs: unknown[]; [key: string]: any } | null;
}

export interface DevPanelProps {
  row: DevRow;
  pv: Record<string, any>;
  onSaved: () => void;
}

export interface UpdateCycleProps {
  p: { id: string; name: string; cutoffs: unknown[]; [key: string]: any };
  pv: Record<string, any>;
}

const sg = (n: number): string => (n > 0 ? '+' + n : String(n));
const status = (t: DevTurn): string => (t.pending ? 'pending' : t.pass ? 'pass' : 'fail');
const sayGot = (g: DevTurnGot | undefined): string => (g && g.kind ? `${g.kind} ${g.value} · ${(g.ids || []).join(', ') || '-'}` : '-');
const sayWant = (t: DevTurn): string => (t.kind ? `${t.kind} ${t.value} · ${(t.ids || []).join(', ')}` : '');

function Stages({ stages }: { stages: DevStage[] }) {
  return (
    <>
      <table className="dv-table" aria-label={tr('ws.dv.title')} data-testid="dev-stages">
        <thead><tr><th>{tr('ws.dv.col_stage')}</th><th>{tr('ws.dv.col_result')}</th><th>{tr('ws.dv.col_value')}</th></tr></thead>
        {stages.map(s => (
          <tbody key={s.stage}>
            <tr data-testid={'dev-stage-' + s.stage}><td>{s.stage}</td><td data-result={s.pass ? 'pass' : 'fail'}>{tr(s.pass ? 'ws.dv.pass' : 'ws.dv.fail')}</td><td>{String(s.value ?? '')}</td></tr>
            <tr><td colSpan={3} className="dv-detail"><span className={k('sr')}>{tr('ws.dv.col_detail')}: </span>{s.detail}</td></tr>
          </tbody>
        ))}
      </table>
      {stages.filter(s => s.turns && s.turns.length).map(s => (
        <details key={s.stage} className="dv-turns">
          <summary>{tr('ws.dv.turns', { stage: s.stage, n: s.turns!.length })}</summary>
          <ul>{s.turns!.map((t, i) => (
            <li key={i}><b>{t.q}</b>{t.got !== undefined ? <> · {tr('ws.dv.produced')}: {sayGot(t.got)}{sayWant(t) ? <> · {tr('ws.dv.expected')}: {sayWant(t)}</> : null}</> : null} · <span data-result={status(t)}>{tr('ws.dv.' + status(t))}</span>{t.detail ? ': ' + t.detail : ''}</li>
          ))}</ul>
        </details>
      ))}
    </>
  );
}

function Periods({ periods }: { periods: DevPeriod[] }) {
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


/** Side panel for one development project: run it, save the run on its current version, open it, update it. Remount per row. */
export function DevPanel({ row, pv, onSaved }: DevPanelProps) {
  const last = row.runs[0], it = row.item;
  const [res, setRes] = useState<DevRunResult | null>(last ? { ...last, kind: last.periods ? 'cycle' : 'scenario' } : null), [fresh, setFresh] = useState(false); // the last saved run shows first; Save run is for a new one
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const guard = async <T,>(fn: () => Promise<T>): Promise<T | null> => { setErr(''); try { return await fn(); } catch (e) { setErr(tr('ws.dv.failed', { error: (e as Error).message })); return null; } };
  const run = async () => { setBusy(true); setMsg(''); const r = await guard(() => runDev(it)); setBusy(false); if (r) { setRes(r); setFresh(true); } };
  const save = () => guard(async () => { const p = row.p || await ensureDevProject(pv, it); if (p) { saveDevRun(pv, p, it, res); setFresh(false); setMsg(tr('ws.dv.saved', { code: p.code })); onSaved(); } });
  return (
    <aside className="pj-detail" data-testid="dev-panel" aria-label={tr('ws.dv.title')}>
      <div className="project-meta">{row.code}</div>
      <h2 className="pj-detail-name">{row.name}</h2>
      <div className="project-meta">{row.details}</div>
      <div className="home-feature-acts">
        <BtnComp primary data-testid="dev-run" disabled={busy} onClick={run}>{tr(busy ? 'ws.dv.running' : 'ws.dv.run')}</BtnComp>
        <BtnComp data-testid="dev-save" disabled={!fresh} onClick={save}>{tr('ws.dv.save')}</BtnComp>
        <BtnComp data-testid="dev-open" disabled={!row.p} onClick={() => pv.requestOpen(row.p)}>{tr('ws.dv.open')}</BtnComp>
      </div>
      <div role="status" aria-live="polite">{busy ? tr('ws.dv.running') : msg ? <span data-testid="dev-msg">{msg}</span> : null}</div>
      {err ? <div className="error" role="alert">{err}</div> : null}
      {res && res.score != null ? <div className="project-name" data-testid="dev-score">{tr('ws.dv.score')}: {res.score}/100</div> : null}
      {res && res.stages && res.stages.length ? <Stages stages={res.stages} /> : null}
      {res && res.periods ? <Periods periods={res.periods} /> : null}
      <Explore key={row.key + (row.p ? row.p.id : '')} row={row} pv={pv} onSaved={onSaved} />
      {row.p ? <UpdateCycle key={row.p.id} p={row.p} pv={pv} /> : null}
    </aside>
  );
}

/** Cadence, next due date and "Run update" for the project in Detail. Reads versions; never changes the schedule. */
export function UpdateCycle({ p, pv }: UpdateCycleProps) {
  const [cadence, setCadence] = useState<string>(() => defaultCadence(p.name)), [due, setDue] = useState<string | null>(null), [res, setRes] = useState<{ narrative: string[]; saved?: { ym?: string; error?: string } } | null>(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { setRes(null); setErr(''); }, [p.id]);
  useEffect(() => { let on = true; nextDue(p, cadence).then((d: string | null) => on && setDue(d), () => on && setDue(null)); return () => { on = false; }; }, [p.id, p.cutoffs.length, cadence]);
  const go = async () => { setBusy(true); setErr(''); try { setRes(await runProjectUpdate(pv, p, cadence)); } catch (e) { setRes(null); setErr((e as Error).message); } setBusy(false); };
  return (
    <section aria-label={tr('ws.dv.uc_hd')} data-testid="update-cycle">
      <h3 className="pj-detail-h">{tr('ws.dv.uc_hd')}</h3>
      <label className="home-field">{tr('ws.dv.uc_cadence')}
        <select data-testid="uc-cadence" value={cadence} onChange={(e) => setCadence(e.target.value)}>{CADENCES.map((c: string) => <option key={c} value={c}>{tr('ws.dv.' + c)}</option>)}</select>
      </label>
      {due ? <div className="project-meta" data-testid="uc-due">{tr('ws.dv.uc_next', { date: fmtDate(due) })}</div> : null}
      <BtnComp data-testid="uc-run" disabled={busy || p.cutoffs.length < 2} title={p.cutoffs.length < 2 ? tr('ws.dv.uc_need') : undefined} onClick={go}>{tr('ws.dv.uc_run')}</BtnComp>
      {p.cutoffs.length < 2 ? <div className="project-meta">{tr('ws.dv.uc_need')}</div> : null}
      {err ? <div className="error" role="alert">{err}</div> : null}
      {res ? <div data-testid="uc-result">
        <ul className="dv-lines" data-testid="uc-narrative">{res.narrative.map((l, i) => <li key={i}>{l}</li>)}</ul>
        <div className="project-meta">{res.saved && res.saved.ym ? tr('ws.dv.uc_saved', { ym: res.saved.ym }) : tr('ws.dv.uc_unsaved', { error: res.saved ? res.saved.error : '' })}</div>
      </div> : null}
    </section>
  );
}
