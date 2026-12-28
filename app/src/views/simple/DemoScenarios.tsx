import Delivery from '../whatif/Delivery.jsx';
import { boardSpec } from '../whatif/deliverySources.js';
import WhatIfButton from '../whatif/WhatIfButton.jsx';
import { getPanels } from '../../workspace/logic/panels.js';
import ScenarioPrintPreview from './ScenarioPrintPreview.tsx';
import { scenarioLabels as L } from './simpleLabels.ts';
import { appStateFor } from '../../workspace/logic/simpleMode.js';
import React, { useEffect, useState } from 'react';
import ScenarioCanvas from './ScenarioCanvas.tsx';
import { assess, compareSteps } from '../../projects/demoRisk.ts';
import { projectRevisions } from '../../analysis/forensics/revisions.ts';
import { createScenarioEntry, hydrateScenarios } from './scenarioStore.ts';
import ScenarioWorkbench from './ScenarioWorkbench.tsx';
import { RunTrace, MilestoneReview } from './RunReview.tsx';
import type { ReviewMilestoneItem } from './RunReview.tsx';
import type { ScheduleProject } from './scenarioTypes.ts';
import type { PrintResultInput } from './scenarioPrintModel.ts';
import { tr } from '../../i18n/index.js';
import './demo-scenarios.css';

interface TrendPoint {
  date: string;
  value: number;
}

interface NativeTrendRow {
  code: string;
  points: TrendPoint[];
}

interface ScenarioSourceEvidence {
  trials: number;
  p50: number;
  p80: number;
  trends: NativeTrendRow[];
}

export interface DemoScenarioCard {
  title: string;
  end: string;
  day: number;
  done: number;
  total: number;
  target?: string;
  dataDate?: string;
  probability?: number | null;
  actual?: number | null;
  p50?: string;
  p80?: string;
  driver?: string | null;
  name?: string;
  run?: unknown;
  project: ScheduleProject;
  milestones: ReviewMilestoneItem[];
  review: { action?: string; reason?: string };
  source?: ScenarioSourceEvidence;
  taskId?: string;
  taskLabel?: string;
  taskBody?: string;
  changed?: boolean;
  detail?: string;
  [key: string]: unknown;
}

export interface DemoHistoryRow extends DemoScenarioCard {
  label?: string;
  date?: string;
  cid?: string;
}

export interface DemoScenariosState {
  cards?: DemoScenarioCard[];
  history?: DemoHistoryRow[];
  unreadable?: string[];
  name?: string;
  version?: string;
  error?: string;
}

export interface DemoScenariosProps {
  app: Record<string, any>;
  request: { q: string; project: ScheduleProject };
  close: () => void;
  ask: (q: string) => void;
  canvas?: boolean;
  scope: string;
  toggle: () => void;
}

const DeliveryView = Delivery as (props: { test?: string; make: () => unknown }) => React.ReactElement | null;
const WhatIfButtonView = WhatIfButton as (props: { app: Record<string, any>; book?: unknown; disabled?: boolean }) => React.ReactElement | null;

const pct = (r: { probability?: number | null; done?: number; total?: number }): string =>
  r.probability == null ? (r.done === r.total ? 'Closed' : 'Not simulated') : (r.probability * 100).toFixed(1) + '%';
const cost = (r: { actual?: number | null }): string =>
  r.actual == null ? 'Not recorded' : r.actual.toLocaleString('en-US', { maximumFractionDigits: 2 });
const method = 'Local CPM · 250 Monte Carlo trials · seed 7123 · independent triangular remaining durations 85 / 100 / 130%. No resource levelling or extra recovery costs. P80 is the date met in 80% of trials.';

function NativeTrends({ trends }: { trends: NativeTrendRow[] }) {
  const dates = [...new Set(trends.flatMap((r) => r.points.map((p) => p.date)))].sort();
  return (
    <div className="sk-scroll">
      <table>
        <caption>{L.trends}</caption>
        <thead>
          <tr><th>{L.series}</th>{dates.map((d) => <th key={d}>{d}</th>)}</tr>
        </thead>
        <tbody>
          {trends.map((row, i) => (
            <tr key={i}>
              <th>{row.code}</th>
              {dates.map((d) => {
                const values = row.points.filter((p) => p.date === d).map((p) => p.value);
                return (
                  <td key={d}>
                    {values.length ? values.map((n, j) => <div className="sk-reading" key={j}><progress max="100" value={n} />{n.toFixed(2) + '%'}</div>) : 'N/A'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DemoScenarios({ app, request, close, ask, canvas, scope, toggle }: DemoScenariosProps) {
  const [state, set] = useState<DemoScenariosState | null>(null);
  const [saved, save] = useState<Record<string, string>>({});
  const [steps, log] = useState<string[]>([]);
  const [showSaved, setShowSaved] = useState<boolean>(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [savedRev, setSavedRev] = useState<number>(0);
  const { q, project } = request;
  const start = (app.state?.startDate || project.startDate) as string;
  const savedList = hydrateScenarios(app);
  void savedRev;

  useEffect(() => {
    let alive = true;
    set(null);
    save({});
    log([]);
    async function run(): Promise<void> {
      const a = app.projActive?.();
      const { revs, unreadable } = (a && a.project.cutoffs.length > 1 && a.project.cutoffs.length <= 24
        ? await projectRevisions(app.projApi, a.project, a.cutoff.id, { project, startDate: start }, start)
        : { revs: [], unreadable: [] }) as { revs: Array<Record<string, any>>; unreadable: string[] };
      if (!alive || project !== app.project) return;
      const rows = revs.slice(0, revs.findIndex((r) => r.cid === a.cutoff.id) + 1);
      const history: DemoHistoryRow[] = [];
      const record = async (text: string): Promise<void> => {
        log((list) => [...list, text]);
        await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
      };
      await record(project.activities.length + ' activities');
      for (const r of rows) {
        if (!alive) return;
        const result = assess(r.project, r.startDate, history[0]?.end) as unknown as DemoScenarioCard;
        history.push({ ...result, label: r.label, date: r.project.dataDate == null ? r.cutoff : result.dataDate, cid: r.cid });
        await record((r.project.dataDate == null ? r.cutoff : result.dataDate) + ' → ' + result.end);
      }
      const cards: DemoScenarioCard[] = [];
      for (const card of compareSteps(project, start, q, history[0]?.end) as Iterable<DemoScenarioCard>) {
        if (!alive || project !== app.project) return;
        cards.push(card);
        await record(card.title + ' · ' + card.end + (card.run ? ' · 250 trials' : ''));
      }
      if (alive) set({ cards, history, unreadable, name: a?.project.name || project.name, version: a?.cutoff.label });
    }
    run().catch((e: unknown) => {
      if (alive) set({ error: e instanceof Error ? e.message : String(e) });
    });
    return () => { alive = false; };
  }, [app, request, project, start, q]);

  const first = state?.cards?.[0];
  const driver = state?.cards?.[1];
  const source = first?.source;

  const fork = (r: Record<string, any>): void => {
    const key = String(r.taskId || r.title);
    if (project !== app.project || saved[key]) return;
    const entry = createScenarioEntry(app, {
      name: (r.taskLabel || r.title) + ' · ' + r.driver,
      note: r.taskBody || q,
      prompt: q,
      project: r.project,
      source: canvas ? 'canvas' : 'demo_scenarios',
      creator: 'agent',
      startISO: start,
    });
    setSavedRev((x) => x + 1);
    save((prev) => ({ ...prev, [key]: entry && hydrateScenarios(app).some((x) => x.id === entry.id) ? 'Saved to F80' : 'Session only' }));
  };

  const report = (): void => {
    if (!state?.cards) return;
    const data = { ...state, method, prompt: q, start, cards: state.cards.map(({ project: _ignored, ...r }) => r) };
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    link.download = 'Skedy-comparison.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  const print = (testId: string, pair?: Array<Record<string, any>>) => (
    <>
      <DeliveryView test={testId + '-present'} make={() => boardSpec(state?.name, start, pair || state?.cards)} />
      <ScenarioPrintPreview
        result={(): PrintResultInput => ({
          ...state,
          app,
          start,
          method,
          theme: app.state.gantt?.ganttTheme || getPanels().get('header').ganttTheme,
          skin: app.state.gantt?.p6Skin || getPanels().get('header').p6Skin,
          linked: !!pair,
          cards: (pair ? pair.map((r) => ({ ...(assess(r.project, start, r.target) as Record<string, unknown>), ...r })) : (state?.cards || [])) as PrintResultInput['cards'],
        })}
        testId={testId}
      />
    </>
  );

  if (canvas && first && state?.cards) {
    return (
      <ScenarioCanvas
        app={app}
        startDate={start}
        print={print}
        scope={scope}
        result={{ cards: state.cards, name: state.name, version: state.version }}
        fork={fork}
        saved={saved}
        toggle={toggle}
        ask={ask}
        prompt={q}
      />
    );
  }

  return (
    <section className="sk-board" aria-label={L.board} data-testid="scenario-board">
      <header>
        <b>{L.heading}</b>
        <button type="button" className="smw-btn" data-testid="demo-saved-scenarios-btn" onClick={() => setShowSaved((v) => !v)}>
          {tr('ws.f219.tab_scenarios', { n: savedList.length })}
        </button>
        <WhatIfButtonView app={app} />
        <button className="smw-btn" onClick={close}>{L.back}</button>
      </header>
      {showSaved ? (
        <ScenarioWorkbench
          app={app}
          project={project}
          startISO={start}
          selectedForCompare={compareIds}
          onToggleCompare={(id) => setCompareIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < 4 ? [...p, id] : p))}
          onOpenMatrix={() => { setShowSaved(false); close(); if (app.simpleOpen) app.simpleOpen('whatif', 'user'); }}
          onToast={(m) => { if (app.toast) app.toast(m); }}
          onChanged={() => setSavedRev((x) => x + 1)}
        />
      ) : null}
      <RunTrace steps={steps} complete={!!first} failed={!!state?.error} />
      {!first || !state?.cards ? (
        <p>{state?.error || L.check}</p>
      ) : (
        <>
          <h2>{state.name}</h2>
          <p>{state.version ? state.version + ' · ' : ''}{first.done}/{first.total}{L.complete}{cost(first)}{L.target}{first.target}{L.baseline}</p>
          <div className="sk-grid">
            {state.cards.map((r, i) => (
              <article key={r.title} data-testid="scenario-card">
                <b>{r.title}</b>
                <h2>{r.end}</h2>
                <span>{`${r.day - first.day > 0 ? '+' : ''}${r.day - first.day} calendar days vs current`}</span>
                <h3>{pct(r)}{r.probability != null && L.chance}</h3>
                {r.probability != null && <progress max="1" value={r.probability} />}
                <p>{r.p50 ? `P50 ${r.p50} · P80 ${r.p80}` : L.noForecast}</p>
                {i > 0 && <button className="smw-btn" disabled={!!saved[r.title]} onClick={() => fork(r)}>{saved[r.title] || L.fork}</button>}
              </article>
            ))}
          </div>
          <p>{driver ? `Changed only #${driver.driver} · ${driver.name}. Each option starts from the current schedule.` : L.closed}</p>
          <MilestoneReview key={q} cards={state.cards} open={() => { close(); app.simpleSet(false); app.setState((s: Record<string, any>) => appStateFor('gantt', s.gantt)); }} />
          <p><b>{L.review}{first.review.action}</b>{' / '}{first.review.reason}{L.experimental}</p>
          {driver && <button className="smw-btn" onClick={() => ask(`Compare scenarios #${driver.driver} 10 days delay vs 5 days recovery`)}>{L.stress}</button>}{' '}
          {print('compare-print')}{' '}
          <button className="smw-btn" onClick={report}>{L.exportRun}</button>
          {source && source.trials > 0 && (
            <details open>
              <summary>{L.source}</summary>
              <p>{source.trials.toLocaleString('en-US') + L.samples + source.p50.toFixed(2) + ' / P80 ' + source.p80.toFixed(2)}</p>
              {source.trends.length > 0 && <NativeTrends trends={source.trends} />}
            </details>
          )}
          {(state.history?.length || 0) > 1 && (
            <>
              <h3>{L.history}</h3>
              <div className="sk-scroll">
                <table>
                  <thead>
                    <tr>{[L.date, 'CPM finish', 'On time', 'P80', 'Actual cost'].map((x) => <th key={x}>{x}</th>)}</tr>
                  </thead>
                  <tbody>
                    {(state.history || []).map((r, i) => (
                      <tr key={i}>
                        <td title={r.label}>
                          {r.date}{' '}
                          {!driver && r.cid !== app.projActive()?.cutoff.id && (
                            <button className="smw-btn sm" onClick={() => app.projOpen(app.projActive().project, r.cid)}>{L.open}</button>
                          )}
                        </td>
                        <td>{r.end}</td>
                        <td>{r.probability != null && <progress max="1" value={r.probability} />} {pct(r)}</td>
                        <td>{r.p80 || 'N/A'}</td>
                        <td>{cost(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {(state.unreadable?.length || 0) > 0 && <p>{L.missing}{state.unreadable?.join(', ')}</p>}
          <p>{method}</p>
        </>
      )}
    </section>
  );
}
