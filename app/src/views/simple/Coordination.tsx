import { tr, useLocale } from '../../i18n/index.js';
import React, { useState, useRef, useEffect } from 'react';
import { searchBranch } from '../../projects/coordinateTeam.ts';
import { parseUpdates, scheduleUpdates } from '../../projects/coordination.js';
import { readSchedule } from '../../io/readSchedule.js';
import { isoOf } from '../../workspace/logic/projectProps.js';
import { targetOf } from '../../workspace/logic/collab.js';
import { forkProposalToF80Scenario } from './simpleProposalOps.ts';
import { coordText as L } from './plannerDesk.ts';
import { clashTargetId } from './simpleCollabStore.ts';
import type { CoordDecisionRecord } from './simpleCollabStore.ts';
import type { SimpleCollabController } from './useSimpleCollab.ts';
import CollabPresenceBar from './CollabPresenceBar.tsx';
import { SavedByOtherBanner, CoordCommentsPanel, CoordDecisionsPanel } from './CoordCollabPanel.tsx';
import type { ScheduleProject } from './scenarioTypes.ts';
import './coordination.css';

interface CoordRow {
  id: string;
  name: string;
  band: string;
  group: string;
  lo: number;
  s: number;
  f: number;
  baseS: number;
  baseF: number;
  source: string;
}

interface CoordConflict {
  band: string;
  a: string;
  b: string;
  start: number;
  end: number;
}

interface CoordChangeRow {
  id: string;
  name: string;
  source: string;
  contractor: string;
  from: number;
  days: number;
  actual?: string;
  addFS?: string;
}

interface CoordEvent {
  name: string;
  text: string;
}

interface CoordMilestone {
  id: string;
  name: string;
  dates: string[];
}

interface CoordCheckItem {
  id: string;
  status: string;
  title: string;
  message: string;
}

interface CoordResult {
  hold: boolean;
  worker?: unknown;
  ends: [string, string, string];
  before: CoordConflict[];
  after: CoordConflict[];
  links: Array<{ pred: string; succ: string }>;
  changes: CoordChangeRow[];
  exceptions: string[];
  resolve: boolean;
  trace: CoordEvent[];
  trials: number;
  rows: CoordRow[];
  excluded: string[];
  project: ScheduleProject;
  milestones: CoordMilestone[];
  checks: CoordCheckItem[];
  originalChecks: { fail: number };
  submittedChecks: { fail: number };
  stored?: boolean;
}

interface CoordDurationChange {
  id: string;
  days: number;
  source: string;
  contractor: string;
}

interface ChartProps {
  result: CoordResult;
  start: string;
  edit: (row: CoordRow, days: number) => void;
  onDiscuss: ((target: string) => void) | null;
}

export interface CoordinationProps {
  app: Record<string, any>;
  intent?: { q?: string; target?: string | null } | null;
  collab?: SimpleCollabController | null;
  close: () => void;
}

function Chart({ result: r, start, edit, onDiscuss }: ChartProps) {
  const [query, filter] = useState<string>('');
  const [pick, select] = useState<CoordRow | null>(null);
  const [days, setDays] = useState<string>('');
  const ids = new Set(r.after.flatMap((x) => [x.a, x.b]));
  const rows = r.rows
    .filter((x) => `${x.band} ${x.id} ${x.name}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => a.group.localeCompare(b.group) || a.lo - b.lo || a.s - b.s);
  const min = Math.min(0, ...r.rows.map((x) => Math.min(x.s, x.baseS)));
  const max = Math.max(1, ...r.rows.map((x) => Math.max(x.f, x.baseF)));
  const pos = (s: number, f: number): React.CSSProperties => ({
    left: `${(100 * (s - min)) / (max - min)}%`,
    width: `${(100 * (f - s)) / (max - min)}%`,
  });
  const date = (d: number): string => isoOf(d, start) as string;
  return (
    <div className="co-chart">
      <div className="pd-actions">
        <input placeholder={L.filter} aria-label={L.filter} value={query} onChange={(e: React.ChangeEvent<HTMLInputElement>) => filter(e.target.value)} />
        <span>{rows.length + ' / ' + r.rows.length}</span>
        <span>{L.legend}</span>
      </div>
      {pick && (
        <form className="pd-actions" onSubmit={(e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); edit(pick, Number(days)); }}>
          <b>{pick.id + ' · ' + pick.name}</b>
          <label>
            {L.days}
            <input type="number" required min="1" max="3650" value={days} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDays(e.target.value)} />
          </label>
          <button className="smw-btn">{L.apply}</button>
          {onDiscuss && (
            <button type="button" className="smw-btn" data-testid="coord-discuss-activity" onClick={() => onDiscuss(targetOf('activity', pick.id))}>
              {L.discuss}
            </button>
          )}
        </form>
      )}
      {!r.rows.length ? (
        <p>{L.empty}</p>
      ) : (
        <div className="co-scroll">
          <div className="co-axis">
            <strong>{L.chart}</strong>
            <div>{[0, 1, 2, 3, 4].map((i) => <span key={i}>{date(Math.round(min + ((max - min - 1) * i) / 4))}</span>)}</div>
          </div>
          {rows.map((x) => (
            <button
              type="button"
              className="co-lane"
              key={x.id}
              title={`${x.name} · ${x.source} · ${date(x.s)} / ${date(x.f - 1)}`}
              aria-pressed={pick?.id === x.id}
              onClick={() => {
                select(x);
                const a = r.project.activities.find((act) => act.id === x.id);
                if (a) setDays(String(a.status === 'Active' || a.actStart != null ? (a.remain ?? a.dur) : a.dur));
              }}
            >
              <span><b>{x.id + ' · ' + x.band}</b><small>{x.name}</small></span>
              <span className="co-track">
                <i style={pos(x.baseS, x.baseF)} />
                <i data-conflict={ids.has(x.id)} style={pos(x.s, x.f)} />
              </span>
            </button>
          ))}
        </div>
      )}
      <p>{L.exclusions}</p>
      <details><summary>{L.missing + ' · ' + r.excluded.length}</summary>{r.excluded.join(', ')}</details>
    </div>
  );
}

export default function Coordination({ app, intent, collab, close }: CoordinationProps) {
  useLocale();
  const master = app.project as ScheduleProject;
  const start = (app.state?.startDate || master.startDate) as string;
  const [text, write] = useState<string>('');
  const [files, setFiles] = useState<File[]>([]);
  const [hold, protect] = useState<boolean>(true);
  const [state, set] = useState<CoordResult | null>(null);
  const [events, log] = useState<CoordEvent[]>([]);
  const [tab, show] = useState<'chart' | 'conflicts' | 'review'>('chart');
  const [error, fail] = useState<string>('');
  const [busy, working] = useState<boolean>(false);
  const [ok, approve] = useState<boolean>(false);
  const [saved, save] = useState<boolean>(false);
  const [wide, expand] = useState<boolean>(false);
  const [options, offer] = useState<CoordResult[]>([]);
  const [choice, choose] = useState<number>(0);
  const [form, toggle] = useState<boolean>(false);
  const [commentsOpen, setCommentsOpen] = useState<boolean>(Boolean(intent?.target));
  const [commentTarget, setCommentTarget] = useState<string>(intent?.target || 'schedule');
  const [decisionsOpen, setDecisionsOpen] = useState<boolean>(false);
  const [decisionNote, setDecisionNote] = useState<string>('');
  const [recorded, setRecorded] = useState<boolean>(false);
  const revision = useRef<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const serial = useRef<number>(0);
  const picker = useRef<HTMLInputElement | null>(null);

  const invalidate = (): void => {
    serial.current++;
    controller.current?.abort();
    offer([]);
    choose(0);
    working(false);
    approve(false);
    save(false);
    setRecorded(false);
    fail('');
    set(null);
    log([]);
  };

  async function run(resolve = false, change: CoordDurationChange | null = null): Promise<void> {
    invalidate();
    working(true);
    controller.current = new AbortController();
    const signal = controller.current.signal;
    const id = serial.current;
    const stale = (): boolean => id !== serial.current || app.project !== master;
    const step = async (event: CoordEvent): Promise<void> => {
      if (stale()) return;
      log((xs) => [...xs.filter((x) => x.name !== event.name), event]);
      await new Promise<void>((r) => setTimeout(r, 0));
    };
    try {
      revision.current = JSON.stringify(master);
      const updates: Array<Record<string, any>> = text.trim() ? parseUpdates(text) : [];
      const exceptions: string[] = [];
      if (files.length > 12 || files.reduce((s, f) => s + f.size, 0) > 25000000) throw Error('Limit: 12 files, 25 MB total');
      for (const f of files) {
        if (stale()) return;
        if (/\.csv$/i.test(f.name)) {
          updates.push(...parseUpdates(await f.text(), f.name));
        } else {
          const parsed = readSchedule(await f.arrayBuffer(), f.name, {}) as { project: ScheduleProject };
          const x = scheduleUpdates(master, parsed.project, f.name) as { rows: Array<Record<string, any>>; exceptions: string[] };
          updates.push(...x.rows);
          exceptions.push(...x.exceptions);
        }
      }
      if (change) {
        if (updates.some((u) => u.actual || u.addFS)) throw Error('Edit progress and links in the source submission.');
        if (updates.some((u) => String(u.id) === String(change.id) && u.source !== L.planner)) throw Error(`${change.id}: edit the source submission instead`);
        const rows = updates.filter((u) => u.source === L.planner && String(u.id) !== String(change.id));
        if (/[\n,\t"]/.test(String(change.id))) throw Error('Unsupported CSV identifier');
        rows.push(change);
        const revised = ['ID,Days,Contractor', ...rows.map((r) => [r.id, r.days, r.contractor].join(','))].join('\n');
        if (stale()) return;
        write(revised);
        updates.splice(0, updates.length, ...updates.filter((u) => u.source !== L.planner), ...parseUpdates(revised));
      }
      if (stale()) return;
      const results = (await Promise.all(
        (resolve ? [hold, !hold] : [hold]).map(async (protectDates) => {
          const trace: CoordEvent[] = [];
          const candidate = (await searchBranch(master, start, updates, {
            hold: protectDates,
            resolve,
            signal,
            onStep: async (raw: unknown) => {
              const e = raw as CoordEvent;
              trace.push(e);
              await step({ ...e, name: (resolve ? (protectDates ? L.fixed : L.flex) + ' · ' : '') + e.name });
            },
          })) as Omit<CoordResult, 'exceptions' | 'resolve' | 'trace'>;
          if (stale()) return null;
          const dedupTrace = trace.filter((e, i) => {
            let last = -1;
            for (let j = trace.length - 1; j >= 0; j--) {
              if (trace[j].name === e.name) { last = j; break; }
            }
            return last === i;
          });
          return { ...candidate, exceptions, resolve, trace: dedupTrace } as CoordResult;
        }),
      )).filter((v): v is CoordResult => v !== null);
      if (stale() || !results.length) return;
      const firstResult = results[0];
      offer(results);
      log(firstResult.trace);
      toggle(!updates.length && !files.length && /contractor/i.test(intent?.q || ''));
      if (!stale()) {
        set({ ...firstResult, exceptions, resolve });
        show(change ? 'chart' : resolve ? 'conflicts' : updates.length || exceptions.length ? 'review' : 'chart');
      }
    } catch (e: unknown) {
      if (!stale()) {
        controller.current?.abort();
        fail(e instanceof Error ? e.message : String(e));
      }
    } finally {
      if (!stale()) working(false);
    }
  }

  useEffect(() => {
    if (intent?.target) {
      setCommentTarget(intent.target);
      setCommentsOpen(true);
    }
  }, [intent?.target]);

  useEffect(() => {
    if (/contractor/i.test(intent?.q || '')) toggle(true);
    void run(/^(resolve|test)\b/i.test(intent?.q || ''));
    return () => {
      serial.current++;
      controller.current?.abort();
    };
  }, [master, start, intent]);

  const r = state;
  const changed = Boolean(r && (r.links.length || r.changes.some((x) => x.days !== x.from || x.actual || x.addFS)));

  const buildDecisionRecord = (scenarioId?: string): CoordDecisionRecord => ({
    id: 'dec-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    projectKey: collab?.projectScope || master.name || 'schedule',
    projectName: master.name || '',
    savedAt: new Date().toISOString(),
    savedBy: collab?.meName || 'local user',
    start,
    hold: Boolean(r?.hold),
    ends: [String(r?.ends[0] || ''), String(r?.ends[1] || ''), String(r?.ends[2] || '')],
    beforeCount: r?.before.length || 0,
    afterCount: r?.after.length || 0,
    linksCount: r?.links.length || 0,
    changesCount: r?.changes.length || 0,
    exceptionsCount: r?.exceptions.length || 0,
    scenarioId,
    summary: events.map((e) => e.text).join('\n'),
    note: decisionNote.trim() || undefined,
    changes: (r?.changes || []).map((x) => ({ id: x.id, name: x.name, source: x.source, contractor: x.contractor, from: x.from, days: x.days })),
    links: (r?.links || []).map((x) => ({ pred: x.pred, succ: x.succ })),
    conflicts: (r?.after || []).map((x) => ({ band: x.band, a: x.a, b: x.b, start: x.start, end: x.end })),
  });

  const persistDecision = async (scenarioId?: string): Promise<void> => {
    if (!r || !collab) return;
    await collab.saveDecision(buildDecisionRecord(scenarioId));
    setRecorded(true);
    setDecisionNote('');
  };

  const store = (): void => {
    if (!ok || saved || !changed || !r || r.exceptions.length || master !== app.project) return;
    if (revision.current !== JSON.stringify(master) || start !== (app.state.startDate || master.startDate)) {
      invalidate();
      fail('Master changed. Review updates again.');
      return;
    }
    try {
      const entry = forkProposalToF80Scenario(
        app,
        { title: `${L.title} · ${r.hold ? L.fixed : L.flex} · ${r.ends[2]}`, summary: events.map((e) => e.text).join('\n'), forkSpec: { project: r.project } },
        { startISO: start },
      );
      if (!entry?.id || !app.loadScenarios().some((x: { id: string }) => x.id === entry.id)) throw Error(L.error);
      offer((list) => list.map((v, i) => (i === choice ? { ...v, stored: true } : v)));
      save(true);
      void persistDecision(entry.id);
    } catch (e: unknown) {
      fail(e instanceof Error ? e.message : String(e));
    }
  };

  const downloadJson = (payload: unknown, filename = 'Coordination.json'): void => {
    const link = document.createElement('a');
    link.download = filename;
    link.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  const download = (): void => {
    if (!r) return;
    const { project: _ignored, ...record } = r;
    downloadJson(
      {
        name: master.name,
        start,
        events,
        alternatives: options.map((x) => ({ hold: x.hold, worker: !!x.worker, finish: x.ends[2], overlaps: x.after.length, links: x.links })),
        assumption: L.warn,
        ...record,
      },
      'Coordination.json',
    );
  };

  const openDiscussion = (target: string): void => {
    setCommentTarget(target);
    setCommentsOpen(true);
  };

  const reject = r?.checks.filter((x) => x.status === 'fail') || [];
  const commentCount = (collab?.commentsByTarget?.[commentTarget] || []).length;
  const decisionCount = collab?.decisions?.length || 0;
  const tabLabels: Record<'chart' | 'conflicts' | 'review', string> = { chart: L.chart, conflicts: L.conflicts, review: L.review };

  return (
    <section className={'pd-page co-page' + (wide && r ? ' co-wide' : '')} data-testid="coordination">
      <header>
        <div className="co-head-left">
          <h2>{L.title}</h2>
          {collab && <CollabPresenceBar collab={collab} focus={commentTarget} />}
        </div>
        <div className="pd-actions">
          {collab && (
            <button type="button" className="smw-btn" aria-pressed={commentsOpen} data-testid="coord-comments-toggle" onClick={() => setCommentsOpen((v) => !v)}>
              {commentCount > 0 ? `${L.comments} (${commentCount})` : L.comments}
            </button>
          )}
          {collab && (
            <button type="button" className="smw-btn" aria-pressed={decisionsOpen} data-testid="coord-decisions-toggle" onClick={() => setDecisionsOpen((v) => !v)}>
              {`${L.decisions} (${decisionCount})`}
            </button>
          )}
          <button type="button" className="smw-btn" onClick={close}>{L.back}</button>
        </div>
      </header>
      {collab && <SavedByOtherBanner collab={collab} onRefresh={() => { void run(); }} />}
      <p>{master.name + ' · ' + L.explain}</p>
      {collab && commentsOpen && (
        <CoordCommentsPanel
          collab={collab}
          open={commentsOpen}
          onClose={() => setCommentsOpen(false)}
          target={commentTarget}
          onTargetChange={setCommentTarget}
          activities={(master.activities || []).slice(0, 200)}
          clashes={r?.after || []}
        />
      )}
      {collab && decisionsOpen && (
        <CoordDecisionsPanel
          decisions={collab.decisions}
          hosted={collab.hosted}
          onRemove={(id) => collab.removeDecision(id)}
          onExport={(rec) => downloadJson(rec, `Coordination-decision-${rec.id}.json`)}
        />
      )}
      <details open={form} onToggle={(e: React.SyntheticEvent<HTMLDetailsElement>) => toggle(Boolean(e.currentTarget.open))}>
        <summary>{L.files + ' · ' + files.length}</summary>
        <p>{L.hint}</p>
        <input
          type="file"
          ref={picker}
          aria-label={L.files}
          accept=".csv,.xer,.xml,.sprj"
          multiple
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
            invalidate();
            setFiles(Array.from(e.target.files || []));
          }}
        />
        <textarea aria-label={L.input} value={text} placeholder={'ID,Days,Contractor'} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => { invalidate(); write(e.target.value); }} />
        <button className="smw-btn" onClick={() => { invalidate(); setFiles([]); write(''); if (picker.current) picker.current.value = ''; }}>{L.clear}</button>
      </details>
      <div className="pd-actions">
        <button className="smw-btn" disabled={busy} onClick={() => { void run(); }}>{L.check}</button>
        <button className="smw-btn co-primary" disabled={busy} onClick={() => { void run(true); }}>{L.solve}</button>
        <label>
          <input type="checkbox" checked={hold} onChange={(e: React.ChangeEvent<HTMLInputElement>) => { invalidate(); protect(Boolean(e.target.checked)); }} />
          {L.hold}
        </label>
        {busy && <button className="smw-btn" onClick={invalidate}>{L.stop}</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      <details className="co-log" open={busy}>
        <summary>{L.team + ' · ' + events.length}</summary>
        <div className="co-team" role="status">
          {events.map((e) => <div key={e.name}><strong>{e.name}</strong>{e.text}</div>)}
          {busy && <b>{L.running}</b>}
        </div>
      </details>
      {options.length === 2 && (
        <div className="co-options">
          {options.map((o, i) => {
            const delta = Math.round((Date.parse(o.ends[2]) - Date.parse(o.ends[1])) / 86400000);
            return (
              <button
                key={i}
                className="smw-btn"
                aria-pressed={choice === i}
                onClick={() => {
                  if (i === choice) return;
                  choose(i);
                  set(o);
                  log(o.trace);
                  approve(false);
                  save(!!o.stored);
                  setRecorded(false);
                  fail('');
                }}
              >
                <b>{o.hold ? L.fixed : L.flex}</b>
                <span>{o.ends[2] + ' · ' + (delta > 0 ? '+' : '') + delta + ' ' + L.diff}</span>
                <span>{L.conflicts + ' ' + o.before.length + ' → ' + o.after.length + ' · ' + o.trials + ' ' + L.trials}</span>
              </button>
            );
          })}
        </div>
      )}
      {r && (
        <>
          <div className="co-stats">
            {([
              [L.original, r.ends[0]],
              [L.submitted, r.ends[1]],
              [L.proposed, r.ends[2]],
              [L.conflicts, `${r.before.length} → ${r.after.length}`],
              [L.reason, r.exceptions.length],
            ] as Array<[string, string | number]>).map(([k, v]) => <div key={k}>{k}<b>{v}</b></div>)}
          </div>
          <p>{L.warn}</p>
          <div className="pd-actions">
            {(['chart', 'conflicts', 'review'] as const).map((k) => (
              <button className="smw-btn" key={k} aria-pressed={k === tab} onClick={() => { expand(false); show(k); }}>{tabLabels[k]}</button>
            ))}
            {tab === 'chart' && <button className="smw-btn" onClick={() => expand(!wide)}>{wide ? L.shrink : L.fit}</button>}
            <button className="smw-btn" onClick={download}>{L.export}</button>
            {collab && (
              <input
                className="smw-input"
                value={decisionNote}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDecisionNote(e.target.value)}
                placeholder={L.decisionNote}
                aria-label={L.decisionNote}
                data-testid="coord-decision-note"
              />
            )}
            {collab && (
              <button type="button" className="smw-btn" data-testid="coord-record-decision" onClick={() => { void persistDecision(undefined); setDecisionsOpen(true); }}>
                {recorded ? L.recorded : L.recordDecision}
              </button>
            )}
          </div>
          {changed && (
            <div className="pd-actions">
              <label>
                <input type="checkbox" disabled={!!r.exceptions.length} checked={ok} onChange={(e: React.ChangeEvent<HTMLInputElement>) => approve(Boolean(e.target.checked))} />
                {L.confirm}
              </label>
              <button className="smw-btn" disabled={!ok || saved || !!r.exceptions.length} onClick={store}>{saved ? L.saved : L.save}</button>
            </div>
          )}
          {tab === 'chart' && (
            <Chart
              result={r}
              start={start}
              edit={(x, days) => { void run(false, { id: x.id, days, source: L.planner, contractor: L.planner }); }}
              onDiscuss={collab ? openDiscussion : null}
            />
          )}
          {tab === 'conflicts' && (
            <>
              <h3>{L.logic + ' · ' + r.links.length}</h3>
              {r.links.map((x) => <p key={JSON.stringify(x)}>{`${x.pred} → ${x.succ}`}</p>)}
              {r.resolve && !r.links.length && r.before.length > 0 && <p>{L.safe}</p>}
              <h3>{L.conflicts + ' · ' + r.after.length}</h3>
              <div className="co-scroll">
                {r.after.map((x) => (
                  <div className="co-conflict-row" key={JSON.stringify(x)}>
                    <p>{`${x.band} · ${x.a} / ${x.b} · ${isoOf(x.start, start)} → ${isoOf(x.end - 1, start)}`}</p>
                    {collab && (
                      <button type="button" className="smw-btn sm" data-testid={'coord-discuss-clash-' + x.a + '-' + x.b} onClick={() => openDiscussion(clashTargetId(x.band, x.a, x.b))}>
                        {L.discuss}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          {tab === 'review' && (
            <>
              <h3>{L.review + ' · ' + r.changes.length}</h3>
              {r.changes.map((x) => (
                <p key={x.id}>
                  {`${x.source} / ${x.contractor} · ${x.id} ${x.name} · ${x.from} → ${x.days} wd${x.actual ? ' · ' + tr('ws.studio.actual', { date: x.actual }) : ''}${x.addFS ? ' · ' + tr('ws.studio.link', { id: x.addFS }) : ''}`}
                </p>
              ))}
              <details open={!!r.exceptions.length}>
                <summary>{L.reason + ' · ' + r.exceptions.length}</summary>
                {r.exceptions.map((s, i) => <p key={i}>{s}</p>)}
              </details>
              <div className="co-scroll">
                <table>
                  <thead>
                    <tr>{[L.target, L.original, L.submitted, L.proposed].map((k) => <th key={k}>{k}</th>)}</tr>
                  </thead>
                  <tbody>
                    {r.milestones.map((m) => (
                      <tr key={m.id}>
                        <th>{m.id + ' · ' + m.name}</th>
                        {m.dates.map((d, i) => <td key={i}>{d}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h3>{`${L.failed} · ${r.originalChecks.fail} → ${r.submittedChecks.fail} → ${reject.length}`}</h3>
              {reject.map((x) => <p key={x.id}>{x.title + ' · ' + x.message}</p>)}
            </>
          )}
        </>
      )}
    </section>
  );
}
