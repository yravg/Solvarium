import type { MutableRefObject, ReactElement } from 'react';
import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { daysBetween } from '../../io/xlsxGantt.js';
import { SLV_MIME } from '../../io/slvFormat.js';
import { XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import { downloadFile } from '../../util/download.ts';
import { describeEdit, forecast, reviewBook, scenarioBytes } from '../../workspace/logic/whatIfFile.ts';
import { createScenarioEntry, loadWhatIfLabState, saveWhatIfLabState } from '../simple/scenarioStore.ts';
import { bestEffort } from '../../util/safe.ts';
import { labels, pretty, signed } from './labels.ts';
import type { SavedWhatIfCase } from './Review.tsx';
import { ActivityGrid, Cases, CheckList, Idle } from './Review.tsx';
import type { WhatIfEdit, WhatIfRun, WhatIfSource } from './Inspector.tsx';
import Inspector from './Inspector.tsx';
import DeliveryRaw from './Delivery.tsx';
const Delivery = DeliveryRaw as unknown as (props: Record<string, unknown>) => ReactElement | null;
import { deliveryLabels } from './deliveryLabels.ts';
import { confirmDialog } from '../../util/appDialog.ts';
import type { WhatIfTemplateCopy } from './Original.tsx';
import Original from './Original.tsx';
import { templateCopy } from '../../io/whatIfTemplate.ts';
import type { LiveAgentTrialResult } from './LiveAgents.tsx';

const LiveAgents = lazy(() => import('./LiveAgents.tsx'));

export interface WhatIfLiveContext {
  app: {
    project: { name?: string; activities?: unknown[]; resources?: unknown[]; startDate?: string };
    state: { startDate?: string };
    loadScenarios: () => Array<{ id: string }>;
    [k: string]: unknown;
  };
  project: { name?: string; activities?: unknown[]; resources?: unknown[]; startDate?: string };
  day0: string;
}

export interface WhatIfRestoredState {
  cases: SavedWhatIfCase[];
  target?: string;
  deadline?: string;
}

export interface StudyProps {
  src: WhatIfSource;
  book: { name: string; bytes: Uint8Array } | null;
  view: string;
  see: (view: string) => void;
  live?: WhatIfLiveContext | null;
  mark: MutableRefObject<boolean>;
  name: string;
  restored?: WhatIfRestoredState | null;
}

interface StudyModelState {
  edits: WhatIfEdit[];
  run: WhatIfRun;
  future: WhatIfEdit[];
}

export default function Study({ src, book, view, see, live, mark, name, restored }: StudyProps) {
  const L = labels(), base = src.base;
  const persisted = useMemo(() => {
    if (restored) return null;
    const raw = loadWhatIfLabState(live?.app as never, name);
    const hydratedCases: SavedWhatIfCase[] = (raw.cases || []).map((c): SavedWhatIfCase | null => {
      try { return { name: c.name, edits: (c.edits || []) as WhatIfEdit[], run: forecast(src, c.edits || []) as WhatIfRun, spare: (c.spare || {}) as Record<string, string>, reviewed: !!c.reviewed }; }
      catch (e) { bestEffort('hydrate persisted whatif case')(e); return null; }
    }).filter((x): x is SavedWhatIfCase => Boolean(x));
    let activeRun = base, activeEdits: WhatIfEdit[] = [];
    if (raw.edits && raw.edits.length) {
      try { activeRun = forecast(src, raw.edits) as WhatIfRun; activeEdits = raw.edits as WhatIfEdit[]; }
      catch (e) { bestEffort('hydrate persisted whatif edits')(e); }
    }
    return { cases: hydratedCases, edits: activeEdits, run: activeRun, target: raw.target || '', deadline: raw.deadline || '', spare: (raw.spare || {}) as Record<string, string> };
  }, [restored, live?.app, name, src, base]);
  const saved = restored?.cases?.[0], D = deliveryLabels();
  const [model, set] = useState<StudyModelState>(() => ({ edits: saved?.edits || persisted?.edits || [], run: saved?.run || persisted?.run || base, future: [] }));
  const [selected, pick] = useState<string>((base.rows.find(r => r.a.dur && !r.locked) || base.rows[0]).id);
  const [target, watch] = useState<string>(restored?.target || persisted?.target || ''), [deadline, limit] = useState<string>(restored?.deadline || persisted?.deadline || ''), [resource, filter] = useState<string>('');
  const [cases, keep] = useState<SavedWhatIfCase[]>(restored?.cases || persisted?.cases || []), [label, rename] = useState<string>(saved?.name || ''), [ack, confirm] = useState<boolean>(false);
  const [error, fail] = useState(''), [note, report] = useState('');
  const { edits, run, future } = model;
  const canPlace = !!book && src.layout === 'gantt';
  const [spare, mapRow] = useState<Record<string, string>>(saved?.spare || persisted?.spare || {});
  useEffect(() => {
    saveWhatIfLabState(live?.app as never, name, {
      cases: cases.map(c => ({ name: c.name, edits: c.edits, spare: c.spare || {}, reviewed: !!c.reviewed })),
      edits, target, deadline, spare,
    });
  }, [live?.app, name, cases, edits, target, deadline, spare]);
  const copy = useMemo<WhatIfTemplateCopy | null>(() => {
    if (!canPlace || !book) return null;
    try { return templateCopy(book.bytes, src as never, run as never, spare) as unknown as WhatIfTemplateCopy; }
    catch (e) { return { error: e instanceof Error ? e.message : String(e) }; }
  }, [book, src, run, spare, canPlace]);
  const focus = run.index.get(target), r = run.index.get(selected) || run.rows[0];
  const blocked = run.blockers.length + src.mismatches.length;
  const review = !!(src.notes.length || run.warnings.length || run.engine !== 'wasm' || edits.some(e => e.kind !== 'duration'));
  const ready = !blocked && (!review || ack);
  const filename = name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '-').slice(0, 90) || L.product;
  const nameOf = label.trim().replace(/[\\/:*?"<>|]/g, '-') || `${L.nextCase} ${cases.length + 1}`;
  const same = (c: SavedWhatIfCase) => JSON.stringify(c.edits) === JSON.stringify(edits);
  const canDeliver = (c: SavedWhatIfCase) => !c.run.blockers.length && !src.mismatches.length && (c.reviewed || (same(c) && ready) || !(src.notes.length || c.run.warnings.length || c.run.engine !== 'wasm' || c.edits.some(e => e.kind !== 'duration')));
  const deliver = (list: SavedWhatIfCase[]) => ({ title: filename, day0: src.day0, src, book, target, deadline, reviewed: list.every(canDeliver), base: { name: L.original, project: base.project, res: base.res }, cases: list.map(c => ({ name: c.name, project: c.run.project, res: c.run.res, edits: c.edits, spare: same(c) ? spare : c.spare || {} })) });
  const markDirty = () => { mark.current = true; };
  const attempt = (f: () => void) => { fail(''); report(''); try { f(); } catch (e) { fail(e instanceof Error ? e.message : String(e)); } };
  const update = (ops: WhatIfEdit[], rest: WhatIfEdit[] = []) => attempt(() => {
    const next = forecast(src, ops) as WhatIfRun;
    set({ edits: ops, run: next, future: rest }); confirm(false); markDirty();
    if (!next.project.resources.some(a => a.id === resource)) filter('');
  });
  const apply = (edit: WhatIfEdit) => update([...edits, edit]);
  const undo = () => { const last = edits.at(-1); if (last) update(edits.slice(0, -1), [last, ...future]); };
  const redo = () => update([...edits, future[0]], future.slice(1));
  const pin = () => attempt(() => {
    if (cases.length >= 12) throw new Error(L.maxCases);
    if (cases.some(c => c.name.toLowerCase() === nameOf.toLowerCase())) throw new Error(L.duplicate);
    keep([...cases, { name: nameOf, edits, run, spare, reviewed: ready }]); rename(''); markDirty();
    if (live?.app) {
      createScenarioEntry(live.app as never, { name: nameOf, project: run.project as never, note: edits.map(describeEdit).join('; '), source: 'whatif_lab', pinned: true, startISO: live.day0 });
    }
    report(`${L.archived}: ${nameOf}`);
  });
  const keepTrials = (trials: LiveAgentTrialResult[]) => attempt(() => {
    if (cases.length + trials.length > 12) throw new Error(L.maxCases);
    const names = new Set(cases.map(c => c.name.toLowerCase()));
    const added: SavedWhatIfCase[] = trials.map(t => {
      let n = 1, nm = t.name;
      while (names.has(nm.toLowerCase())) nm = t.name + ' (' + (++n) + ')';
      names.add(nm.toLowerCase());
      return { ...t, name: nm };
    });
    keep([...cases, ...added]); markDirty(); see('compare');
  });
  const restore = (c: SavedWhatIfCase, next = 'edit') => { update(c.edits); rename(c.name); mapRow(c.spare || {}); see(next); };
  const accept = (value: boolean) => { confirm(value); keep(old => old.map(c => (same(c) ? { ...c, spare, reviewed: value } : c))); };
  const pending = cases.find(c => !canDeliver(c));
  const current: SavedWhatIfCase = { name: label.trim() || cases.find(same)?.name || nameOf, edits, run, spare };
  const data = { src, run, resource, filter };
  const saveLayout = () => attempt(() => {
    if (!ready) { see('checks'); return; }
    if (!copy?.bytes) { see('layout'); throw new Error(copy?.error || L.noFallback); }
    const macro = /\.xlsm$/i.test(name);
    downloadFile(filename + ' - ' + nameOf + (macro ? '.xlsm' : '.xlsx'), copy.bytes, macro ? 'application/vnd.ms-excel.sheet.macroEnabled.12' : XLSX_MIME, { audit: false });
    report(copy.verified + ' ' + L.placed);
  });
  const save = () => attempt(() => {
    const bytes = scenarioBytes(src, run);
    downloadFile(filename + ' - ' + nameOf + '.slv', bytes, SLV_MIME, { audit: false }); report(L.published);
  });
  const fork = () => attempt(() => {
    if (!live) return;
    const { app, project, day0 } = live;
    if (app.project !== project || JSON.stringify(app.project.activities) !== JSON.stringify(base.project.activities) || JSON.stringify(app.project.resources) !== JSON.stringify(base.project.resources) || (app.state.startDate || project.startDate) !== day0) throw new Error(L.stale);
    const entry = createScenarioEntry(app as never, { name: nameOf, note: edits.map(describeEdit).join('; '), project: run.project as never, source: 'whatif_lab', startISO: day0 });
    if (!entry) throw new Error(L.stale);
    report(app.loadScenarios().some(c => c.id === entry.id) ? L.saved : L.session);
  });
  const exportBook = () => attempt(() => downloadFile(filename + ' - ' + L.compare + '.xlsx', reviewBook(src, [{ name: L.current, run, edits }, ...cases], target), XLSX_MIME, { audit: false }));
  const status = blocked ? L.blocked : ready ? L.clear : L.review;
  const state = blocked ? 'bad' : ready ? 'ok' : 'warn';
  if (view === 'agents') return <div className="wi-stage">
    {error && <div role="alert" className="wi-alert wi-error">{error}<button onClick={() => fail('')}>{L.close}</button></div>}
    <Suspense fallback={<p role="status">{L.loading}</p>}><LiveAgents {...{ src, run, edits, book, copy, spare, target, selected, see, keepTrials }} preview={trial => { update(trial.edits); pick(trial.item.id); see(canPlace ? 'layout' : 'edit'); }} /></Suspense>
  </div>;
  return <div hidden={view === 'grid'} className="wi-stage">
    <div className="wi-stats" aria-live="polite">
      <div><small>{L.baseline}</small><strong>{pretty(base.finish, true)}</strong></div>
      <div><small>{L.finish}</small><strong data-testid="wi-finish">{pretty(run.finish, true)}</strong></div>
      <div><small>{L.impact}</small><strong className={run.delta > 0 ? 'wi-late' : run.delta < 0 ? 'wi-early' : ''} data-testid="wi-delta">{signed(run.delta).replace('-', '−')}</strong></div>
      <div><small>{L.moved}</small><strong data-testid="wi-changed">{run.changed}</strong></div>
      <div title={focus?.a.name}><small>{focus ? L.watch + ' · ' + focus.id : L.deadline}</small>{focus ? <strong data-testid="wi-watched">{pretty(focus.end, true)} <em>{signed(focus.delta || 0)}</em></strong> : <input aria-label={L.deadline} type="date" value={deadline} onChange={e => limit(e.target.value)} />}</div>
      <div><small>{focus ? L.deadline : L.margin}</small>{focus ? <label className="wi-due"><input type="date" aria-label={L.deadline} value={deadline} onChange={e => limit(e.target.value)} />{deadline && <span>{signed(daysBetween(focus.end, deadline))}</span>}</label> : <strong>{deadline ? signed(daysBetween(run.finish, deadline)) : '·'}</strong>}</div>
    </div>
    <div className="wi-status"><button data-testid="wi-check-summary" data-state={state} onClick={() => see('checks')}>{status}{blocked ? ' · ' + blocked : ''}</button>
      <span>{src.matched + src.mismatches.length + src.unchecked.length ? `${src.matched} / ${src.matched + src.mismatches.length + src.unchecked.length} ${L.matched}` : L.noDate}</span><span>{run.audit.checkedLinks} {L.links}</span>
      <div className="wi-history"><button disabled={!edits.length} data-testid="wi-undo" onClick={undo}>{L.undo}</button><button data-testid="wi-redo" disabled={!future.length} onClick={redo}>{L.redo}</button><button disabled={!edits.length} data-testid="wi-reset" onClick={async () => { if (await confirmDialog({ title: L.reset, message: L.resetNotice, confirmLabel: L.reset, tone: 'danger', testid: 'wi-reset' })) { mapRow({}); update([]); } }}>{L.reset}</button></div>
    </div>
    {error && <div role="alert" className="wi-alert wi-error">{error}<button onClick={() => fail('')}>{L.close}</button></div>}
    {blocked > 0 && view !== 'checks' && <div className="wi-alert wi-error" role="alert">{run.blockers[0] || src.mismatches[0]}<button onClick={() => see('checks')}>{L.checks}</button></div>}
    <div hidden={view !== 'edit' && view !== 'layout'} className="wi-model">
      {view === 'layout' && canPlace && book && copy ? <Original {...{ src, run, book, copy, pick, selected, spare, mapRow, see }} /> : <ActivityGrid {...data} selected={selected} pick={pick} target={target} />}
      <aside><Inspector key={selected + ':' + JSON.stringify(edits)} {...{ src, run, r, edits, apply, target, watch }} />
        <button className="wi-agent-entry" data-testid="wi-send-agent" disabled={r.locked || (!r.a.dur && !r.a.preds.length)} onClick={() => see('agents')}>{L.runAgents}</button>
        {edits.length > 0 && <details className="wi-historylist"><summary>{L.changeLabel} · {edits.length}</summary><ol>{edits.map((op, i) => <li key={i}>{describeEdit(op)}</li>)}</ol></details>}
      </aside>
    </div>
    {view === 'compare' && <Cases {...{ src, run, cases, edits, target, deadline }} restore={restore} present={(c, i) => <Delivery test={'wi-present-' + i} review={canDeliver(c) ? null : () => restore(c, 'checks')} make={() => deliver([c])} />} bulk={cases.length > 1 && <Delivery label={D.batch} test="wi-batch" count={cases.length} review={pending ? () => restore(pending, 'checks') : null} make={() => deliver(cases)} />} remove={i => keep(cases.filter((_, j) => i !== j))} />}
    {view === 'checks' && <CheckList {...{ src, run, ack }} confirm={accept} />}
    {view === 'waits' && <Idle {...data} go={id => { pick(id); see('edit'); }} />}
    <div className="wi-actions"><input value={label} aria-label={L.pinName} maxLength={55} onChange={e => rename(e.target.value)} placeholder={nameOf} /><button data-testid="wi-pin" disabled={!edits.length} onClick={pin}>{L.pin} · {cases.length}</button>
      <span className="wi-note" role="status">{note || (review && !ready && !blocked ? L.reviewFirst : L.private)}</span>
      {live?.app && <button disabled={!ready || !edits.length} onClick={fork}>{L.saveTo}</button>}
      <Delivery test="wi-present" primary review={ready ? null : () => see('checks')} make={() => deliver([current])} />
      <button data-testid="wi-excel" onClick={exportBook}>{L.workbook}</button><button data-testid="wi-native" disabled={!ready} title={ready ? L.download : L.checks} onClick={save}>{L.download}</button>
      {canPlace && <button data-testid="wi-template-save" onClick={saveLayout}>{L.saveLayout}</button>}
    </div>
  </div>;
}
