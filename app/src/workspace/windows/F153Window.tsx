import RawDelivery from '../../views/whatif/Delivery.tsx';
import { fromEntries } from '../../views/whatif/deliverySources.ts';
// F153 Scenario compare (XLG-234, board 13; also Excel Data > What-If): the open schedule and every scenario side by side on their CPM dates,
// deltas against the pinned baseline (logic/xlgVessel.js compareScenarios: finish, sequence breaks, vessel days, platforms behind CD), SIMOPS
// windows and the finish per platform when the field has coordinates. Pin as baseline (per user), Make it the plan (app.restoreScenario, the
// scenario restore path with its own undo notice), New scenario from chat (F152) and Write to workbook (F154).
import React, { useMemo, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { simopsWindows } from '../../analysis/xlg/vesselUse.ts';
import { platformOf } from '../../analysis/xlg/sequence.ts';
import { compareScenarios, tracksOf } from '../logic/xlgVessel.ts';
import { finishDayOf } from '../../util/finishDay.js';
import { useAppRev, Sec, Btn, Chip, signed } from './c04kit.tsx';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgvessel.json' with { type: 'json' };
addStrings(strings);

const Delivery = RawDelivery as (props: { test?: string; disabled?: boolean; make: () => unknown }) => ReactElement | null;

interface ScenarioProject {
  calendars?: unknown;
  fieldCoords?: { code: string }[];
  activities: { id: string; name?: string }[];
}

interface ScenarioPlan {
  S: Record<string, number>;
  F: Record<string, number>;
  makespan: number;
}

interface ScenarioEntry {
  id: string;
  name: string;
  note?: string;
  project: ScenarioProject;
  plan: ScenarioPlan;
}

interface CompareRow {
  name: string;
  finish: number;
  vesselDays: number;
  breaks: number;
  behind?: number | null;
}

interface CompareData {
  error?: undefined;
  entries: ScenarioEntry[];
  rows: CompareRow[];
  bi: number;
  simops: number[] | null;
  platFinish: { code: string; f: (number | null)[] }[];
}

type CompareResult = CompareData | { error: string; entries?: undefined };

export interface F153WindowProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    prefs: (id: string) => { get: (k: string, def: string) => string; set: (k: string, v: string) => void };
    project: () => ScenarioProject | null | undefined;
    cpm: () => { ES?: Record<string, number>; EF?: Record<string, number>; makespan?: number } | null | undefined;
    open: (id: string, props?: Record<string, unknown>) => void;
    toast: (msg: string) => void;
    app: {
      scenarios?: { id: string; name: string; note?: string; prompt?: string; project: ScenarioProject }[];
      _custom?: { kind?: string; meta?: { platforms?: { code: string }[] } } | null;
      schedule: () => { cpm: (p: ScenarioProject) => { ES: Record<string, number>; EF: Record<string, number>; makespan: number } };
      fmtDate?: (d: number) => string;
      restoreScenario: (id: string) => void;
    };
  };
}

export default function F153Window({ api }: F153WindowProps) {
  useAppRev(api);
  const t = api.t;
  const app = api.app;
  const pf = api.prefs('F153');
  const project = api.project();
  const cpm = api.cpm();
  const [base, setBaseS] = useState(() => pf.get('base', 'open'));
  const setBase = (id: string) => { pf.set('base', id); setBaseS(id); };
  const list = app.scenarios || [];
  const data = useMemo<CompareResult | null>(() => {
    if (!project || !cpm || !cpm.ES || !cpm.EF) return null;
    try {
      const withCal = (p: ScenarioProject): ScenarioProject => (p.calendars ? p : { ...p, calendars: project.calendars });
      const planOf = (p: ScenarioProject): ScenarioPlan => { const r = api.app.schedule().cpm(withCal(p)); return { S: r.ES, F: r.EF, makespan: r.makespan }; };
      const entries: ScenarioEntry[] = [{ id: 'open', name: t('ws.xlgvessel.open_schedule'), project, plan: { S: cpm.ES, F: cpm.EF, makespan: cpm.makespan || 0 } },
        ...list.map((s) => ({ id: s.id, name: s.name, note: s.note || s.prompt || '', project: s.project, plan: planOf(s.project) }))];
      const c = app._custom && app._custom.kind === 'XLSX' ? app._custom : null;
      const meta = (c && c.meta) || {};
      const bi = Math.max(0, entries.findIndex((e) => e.id === base));
      const rows = compareScenarios(entries, { meta, base: bi }) as CompareRow[];
      const coords = project.fieldCoords || [];
      const simops = coords.length ? entries.map((e) => (simopsWindows((tracksOf({ project: e.project, plan: e.plan, coords }) as { simops: unknown[] }).simops) as unknown[]).length) : null;
      const plats = (coords.length ? coords : meta.platforms || []).map((p) => p.code);
      const platFinish = plats.map((code) => ({
        code,
        f: entries.map((e) => {
          const ends = e.project.activities.filter((a) => platformOf(a.name || '', plats.map((x) => ({ code: x }))) === code && e.plan.F[a.id] != null).map((a) => e.plan.F[a.id]);
          return ends.length ? Math.max(...ends) : null;
        }),
      })).filter((r) => r.f.some((x) => x != null));
      return { entries, rows, bi, simops, platFinish };
    } catch (e: unknown) { return { error: e instanceof Error ? e.message : String(e) }; }
  }, [project, cpm, list, base]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!project) return <div className="c4" data-testid="f153"><div className="c4-body"><div className="c4-note" role="status">{t('ws.xlgvessel.no_project')}</div></div></div>;
  if (!data) return <div className="c4" data-testid="f153"><div className="c4-body"><div className="c4-note" role="alert">{t('ws.xlgvessel.no_dates')}</div></div></div>;
  if (data.error !== undefined) return <div className="c4" data-testid="f153"><div className="c4-body"><div className="c4-note c4-bad" role="alert" data-testid="f153-error">{data.error}</div></div></div>;
  const dt = (f: number) => (app.fmtDate ? app.fmtDate(finishDayOf(f)) : 'd' + f); // f = an exclusive finish day
  const { rows, bi } = data;
  const delta = (v: number | null | undefined, b: number | null | undefined) => (v == null || b == null ? '-' : v === b ? t('ws.xlgvessel.same') : signed(v - b) + ' d');
  const cell = (i: number, body: ReactNode) => <td key={i} style={i === bi ? { background: 'rgba(47,111,176,.06)' } : undefined}>{body}</td>;
  return (
    <div className="c4" data-testid="f153" data-help="F153">
      <div className="c4-head"><span className="c4-title">{t('ws.xlgvessel.compare_title')}</span><span className="c4-grow" />
        <Btn onClick={() => api.open('F152', { cmd: 'chat' })} data-testid="f153-chat">{t('ws.xlgvessel.new_chat')}</Btn>
        <Delivery test="f153-present" disabled={!list.length} make={() => fromEntries(app, data.entries, bi)} />
        <Btn kind="primary" disabled={!list.length} onClick={() => api.open('F154', { cmd: 'book' })} data-testid="f153-write">{t('ws.xlgvessel.write_book')}</Btn></div>
      <div className="c4-body">
        {!list.length ? <div className="c4-note" role="status" data-testid="f153-empty">{t('ws.xlgvessel.compare_none')}</div> : null}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} data-testid="f153-cards">
          {data.entries.map((e, i) => (
            <Sec key={e.id} title={e.name} right={i === bi ? <Chip kind="good">{t('ws.xlgvessel.baseline')}</Chip> : <Btn kind="link" onClick={() => setBase(e.id)} data-testid={'f153-pin-' + i}>{t('ws.xlgvessel.pin')}</Btn>} testid="f153-card">
              {e.note ? <div className="c4-note">{e.note}</div> : null}
              <div><b>{dt(rows[i].finish)}</b> <span className="c4-note">{i === bi ? t('ws.xlgvessel.baseline') : delta(rows[i].finish, rows[bi].finish)}</span></div>
              {e.id !== 'open' ? <Btn onClick={() => { app.restoreScenario(e.id); api.toast(t('ws.xlgvessel.made_plan', { name: e.name })); }} data-testid={'f153-plan-' + i}>{t('ws.xlgvessel.make_plan')}</Btn> : null}
            </Sec>))}
        </div>
        <Sec title={t('ws.xlgvessel.per_scenario')} testid="f153-table">
          <div style={{ overflowX: 'auto' }}>
            <table className="c4-tbl"><thead><tr><th scope="col" aria-label={t('quality.metric')} />{rows.map((r, i) => <th key={i}>{r.name}</th>)}</tr></thead>
              <tbody>
                <tr data-testid="f153-finish"><td>{t('ws.xlgvessel.finish')}</td>{rows.map((r, i) => cell(i, <>{dt(r.finish)} <span className="c4-note">{i === bi ? '' : delta(r.finish, rows[bi].finish)}</span></>))}</tr>
                <tr><td>{t('ws.xlgvessel.vessel_days')}</td>{rows.map((r, i) => cell(i, <>{r.vesselDays} d <span className="c4-note">{i === bi ? '' : delta(r.vesselDays, rows[bi].vesselDays)}</span></>))}</tr>
                <tr data-testid="f153-breaks"><td>{t('ws.xlgvessel.breaks')}</td>{rows.map((r, i) => cell(i, r.breaks + (i === bi ? '' : ' (' + signed(r.breaks - rows[bi].breaks) + ')')))}</tr>
                {data.simops ? <tr><td>{t('ws.xlgvessel.k_windows')}</td>{data.simops.map((n, i) => cell(i, n + (i === bi ? '' : ' (' + signed(n - data.simops![bi]) + ')')))}</tr> : null}
                {rows.some((r) => r.behind != null) ? <tr><td>{t('ws.xlgvessel.behind')}</td>{rows.map((r, i) => cell(i, r.behind == null ? '-' : r.behind))}</tr> : null}
              </tbody></table>
          </div>
        </Sec>
        {data.platFinish.length ? <Sec title={t('ws.xlgvessel.per_platform')} testid="f153-platforms">
          <div style={{ overflowX: 'auto' }}>
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgvessel.platform')}</th>{rows.map((r, i) => <th key={i}>{r.name}</th>)}</tr></thead>
              <tbody>{data.platFinish.map((p) => <tr key={p.code}><td>{p.code}</td>{p.f.map((f, i) => cell(i, f == null ? '-' : <>{dt(f)} <span className="c4-note">{i === bi ? '' : delta(f, p.f[bi])}</span></>))}</tr>)}</tbody></table>
          </div>
        </Sec> : null}
        <div className="c4-note">{t('ws.xlgvessel.compare_rule')}</div>
      </div>
    </div>
  );
}
