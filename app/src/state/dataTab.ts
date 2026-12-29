// Guided tour, the Data tab editor (draft, validation, apply) and the j30/j120 benchmarks. Mixed into App (T-08-01).
import { contractError, growCalendars } from './shared.ts';
import { commitEdit } from './commit.ts';
import { dataCrashError as crashError } from '../crash/validate.js';
import { parseNum } from '../i18n/format.js';
import { parsePredText } from '../util/preds.ts';
import { reportFailure } from '../util/safe.ts';
import { tr } from '../i18n/index.js';
import type { MethodGroup } from './mixin.ts';

export interface DraftResource {
  id: string;
  name: string;
  cap: number | string;
  rate: number | string;
  color: string;
}

export interface DraftActivity {
  id: string;
  name: string;
  dur: number | string;
  cal: string;
  preds: string;
  req: Record<string, number | string>;
  contract: boolean;
  contractDate: string;
  crashCut: number | string;
  crashCost: number | string;
}

export interface ProjectDraft {
  dayCost: number | string;
  deadlineWd: number | string;
  penaltyPerDay: number | string;
  resources: DraftResource[];
  activities: DraftActivity[];
}

export interface TourStep {
  title: string;
  body: string;
  primary: string;
}

// The Data tab's editable view of a project (nine activity fields, three project fields, resources). Apply compares the
// edited draft with a fresh draftOf(project) and writes back only what differs: everything else the project carries
// (status, actuals, constraints, baseline, calendars, schedOptions, ...) stays exactly as it was.
export function draftOf(p: Record<string, any>): ProjectDraft {
  const ser = (a: Record<string, any>): string => a.preds.map((x: any) => x.id + ((x.type && x.type !== 'FS') ? x.type : '') + (x.lag ? (x.lag > 0 ? '+' + x.lag : String(x.lag)) : '')).join(', ');
  return {
    dayCost: p.dayCost, deadlineWd: p.deadlineWd ?? '', penaltyPerDay: p.penaltyPerDay,
    resources: p.resources.map((r: any) => ({ id: r.id, name: r.name, cap: r.cap, rate: r.rate, color: r.color })),
    activities: p.activities.map((a: any) => ({ id: a.id, name: a.name, dur: a.dur, cal: a.cal || p.defaultCal, preds: ser(a), req: { ...a.req }, contract: !!a.contract, contractDate: a.contractDate || '', crashCut: a.crash ? a.crash.maxCut : '', crashCost: a.crash ? a.crash.costPerDay : '' })),
  };
}
const same = (x: unknown, y: unknown): boolean => String(x ?? '') === String(y ?? '');

export const dataTabActions: MethodGroup = {
  // ---------- tour ----------
  tourSpec(this: any): TourStep[] {
    const p = this.project;
    const over = this.baseline ? this.baseline.overloads : [];
    const worst = over.slice().sort((a: any, b: any) => b.peak - a.peak).slice(0, 3)
      .map((o: any) => { const r = p.resources.find((x: any) => x.id === o.res); return `${r ? r.name : o.res} at ${o.peak}/${r ? r.cap : '?'}`; }).join(' · ');
    const u = this.unit();
    return [
      { title: 'The base schedule — pure CPM', body: `Every activity sits at its earliest logic date (FS/SS/FF/SF + lags, working calendars). ${this.span(this.baseline)}${u} end-to-end — but CPM assumes infinite resources.`, primary: 'Show the problem' },
      { title: 'The problem: stacked resource demand', body: `The red spikes below are physically impossible: ${worst || 'demand exceeds capacity'}. Planners fix this by hand with artificial lags. AIRL fixes it by construction.`, primary: 'Run the AIRL loop' },
      { title: 'AIRL places one activity at a time', body: 'The loop: take the highest-priority activity whose predecessors are placed → put it at its earliest logic date → push it right until every crew it needs is free. Dashed outlines show the push.', primary: 'Watching…' },
      { title: 'Now search the space of orderings', body: 'The ordering IS the schedule — so optimize the ordering. A population of orderings evolves: crossover splices good subsequences, mutation nudges them, and every candidate is polished by randomized justification — slide everything right, rebuild forward, repeat while it shortens.', primary: 'Searching…' },
      { title: 'Leveled, feasible, faster', body: 'Zero overloads, and shorter than the first-fit plan. Next: open the Drag Lab to see which activities are actually adding time — removal-based drag, drag cost in money, and crash what-ifs.', primary: 'Open Drag Lab' },
    ];
  },
  tourNext(this: any): void {
    const t = this.state.tour;
    if (t === 0) this.setState({ tour: 1 });
    else if (t === 1) { this.setState({ tour: 2 }); this.runLevel(true); }
    else if (t === 2) { if (this.state.anim.phase === 'placing') this.skipPhase(); else { this.setState({ tour: 3 }); this.runOptimize(); } }
    else if (t === 3) { if (this.state.anim.phase === 'searching') { this.finishSearch(); } else this.setState({ tour: 4 }); }
    else if (t === 4) this.setState({ tour: -1, tab: 'drag', dragLab: { ...this.state.dragLab, sample: 'dataset' } });
  },
  skipPhase(this: any): void {
    const { anim, tour } = this.state;
    if (anim.phase === 'placing') this.setState({ anim: { ...anim, cursor: this.levelEvents.length, phase: 'idle', playing: false }, tour: tour === 2 ? 3 : tour });
    else if (anim.phase === 'searching') this.finishSearch();
  },
  // ---------- data tab ----------
  ensureDraft(this: any): ProjectDraft { return this._draft || draftOf(this.project); }, // this._draft is the working draft, set at once by setDraft: state.draft (batched by React 18) only re-renders, so an Apply in a blur's tick sees the edit
  revertDraft(this: any): void { this._draft = null; this.setState((s: any) => ({ draft: null, draftErrors: [], editRev: s.editRev + 1 })); },
  // Gantt table column drag: gantt.colW[key] = width in px; ganttView sums the columns into the table width.
  gtColDown(this: any, key: string, w0: number, e: PointerEvent & { currentTarget: Element }): void {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX, dir = getComputedStyle(e.currentTarget).direction === 'rtl' ? -1 : 1;
    let raf = 0, lastX = x0;
    const move = (ev: PointerEvent): void => {
      lastX = ev.clientX;
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0;
        const w = Math.max(28, Math.min(700, Math.round(w0 + dir * (lastX - x0))));
        this.setState((s: any) => { const g = s.gantt || { zoom: 'week', links: null }; return { gantt: { ...g, colW: { ...g.colW, [key]: w } } }; });
      });
    };
    const up = (): void => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  },
  // Gantt pane divider drag: gantt[key] = pane width in px (paneW = right / only table pane, paneL = left pane); at or past the columns' width it clears (the pane shows every column).
  gtPaneDown(this: any, key: string, w0: number, colsW: number, e: PointerEvent): void {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX;
    let raf = 0, lastX = x0;
    const move = (ev: PointerEvent): void => {
      lastX = ev.clientX;
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0;
        const w = Math.max(40, Math.round(w0 + lastX - x0));
        this.setState((s: any) => ({ gantt: { ...(s.gantt || {}), [key]: w >= colsW ? null : w } }));
      });
    };
    const up = (): void => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  },
  setDraft(this: any, fn: (d: ProjectDraft) => void): void { const d = this.ensureDraft(); fn(d); this._draft = d; this.setState(() => ({ draft: { ...d } })); },
  predPrefix(this: any): string { return this.state.datasetKey === 'construction' ? 'A' : 'J'; },
  // T-32-05: a contract milestone is a zero-duration activity with a typed contract date (YYYY-MM-DD)
  applyDraft(this: any): void {
    const d: ProjectDraft = this.ensureDraft();
    const E = this.E; const p = this.project;
    const errors: Array<{ msg: string }> = [];
    const prefix = this.predPrefix();
    const parsePreds = (s: string, selfId: string, ids: Set<string>): Array<Record<string, any>> => {
      const r = parsePredText(s, selfId, ids, prefix);
      for (const e of r.errors) errors.push({ msg: selfId + ': ' + e });
      return r.links;
    };
    const ids = new Set(d.activities.map(a => a.id));
    const base = draftOf(p), baseOf = new Map(base.activities.map(a => [a.id, a]));
    const blank = (x: unknown): boolean => x === '' || x == null;
    // Each row starts from the project's own activity (status, actuals, constraints, baseline, codes, ... all ride along)
    // and only the cells the user changed are written.
    const acts = d.activities.map(a => {
      const old = p.activities.find((x: any) => x.id === a.id), b: Partial<DraftActivity> = baseOf.get(a.id) || {};
      const dur = Math.max(0, Math.round(parseNum(a.dur) || 0));
      if (!same(a.dur, b.dur) && !blank(a.dur) && !(parseNum(a.dur) >= 0)) errors.push({ msg: a.id + ': duration "' + a.dur + '" is not a number of days (0 or more)' }); // D2: not a silent 0
      const cErr = contractError(a, dur), kErr = crashError(a, dur);
      if (cErr) errors.push({ msg: a.id + ': ' + cErr });
      if (kErr) errors.push({ msg: a.id + ': ' + kErr });
      const out: Record<string, any> = { ...(old || { id: a.id, wbs: undefined }), preds: ((old && old.preds) || []).map((x: any) => ({ ...x })), req: { ...((old && old.req) || {}) } };
      if (!same(a.name, b.name)) out.name = a.name || a.id;
      if (!same(a.dur, b.dur)) out.dur = dur;
      if (!same(a.cal, b.cal)) out.cal = a.cal;
      if (!same(a.preds, b.preds)) {
        const prev = (old && old.preds) || [];
        out.preds = parsePreds(a.preds, a.id, ids).map(l => { const o = prev.find((x: any) => x.id === l.id && (x.type || 'FS') === l.type && (x.lag || 0) === l.lag); return o ? { ...o } : l; });
      }
      for (const [k, v] of Object.entries(a.req || {})) {
        if (same(v, (b.req || {})[k])) continue;
        const n = Math.max(0, Math.round(Number(v) || 0));
        if (n > 0) out.req[k] = n; else delete out.req[k];
      }
      if (!same(a.crashCut, b.crashCut) || !same(a.crashCost, b.crashCost)) {
        out.crash = blank(a.crashCut) && blank(a.crashCost) ? null : { ...(old && old.crash), maxCut: Math.round(Number(a.crashCut)), costPerDay: Number(a.crashCost) };
      }
      if (!!a.contract !== !!b.contract || !same(a.contractDate, b.contractDate)) {
        delete out.contract; delete out.contractDate;
        if (a.contract) { out.contract = true; out.contractDate = a.contractDate; }
      }
      return out;
    });
    const resources = d.resources.map((r, i) => {
      const o = p.resources[i], b: Partial<DraftResource> = base.resources[i] || {};
      return { ...o, name: same(r.name, b.name) ? o.name : r.name, cap: same(r.cap, b.cap) ? o.cap : Math.max(1, Math.round(parseNum(r.cap) || 1)), rate: same(r.rate, b.rate) ? o.rate : Math.max(0, Math.round(parseNum(r.rate) || 0)) };
    });
    const sumDur = (list: Array<{ dur: number }>): number => list.reduce((s, a) => s + a.dur, 0);
    const horizon = sumDur(acts as Array<{ dur: number }>) === sumDur(p.activities) ? p.horizon : Math.max(p.horizon, Math.ceil(sumDur(acts as Array<{ dur: number }>) * 1.6) + 20);
    const day0 = p.calendars[p.defaultCal].day0;
    const proj = {
      ...p, horizon, resources, activities: acts,
      dayCost: same(d.dayCost, base.dayCost) ? p.dayCost : Math.max(0, Number(d.dayCost) || 0),
      deadlineWd: same(d.deadlineWd, base.deadlineWd) ? p.deadlineWd : d.deadlineWd === '' || d.deadlineWd === null ? null : Math.max(1, Math.round(Number(d.deadlineWd) || 0)),
      penaltyPerDay: same(d.penaltyPerDay, base.penaltyPerDay) ? p.penaltyPerDay : Math.max(0, Number(d.penaltyPerDay) || 0),
      // every calendar the project has stays (imported ids, weeks, holidays); the 5-day / 24/7 ones are added when an activity is switched to them
      calendars: growCalendars(E, p.calendars, horizon, day0, acts.some(a => a.cal === 'wd5' || a.cal === 'all7')),
    };
    if (errors.length) { this.setState({ draftErrors: errors }); return; }
    // the one commit path (state/commit.ts): undo, Spider source follows, LST order, caches and view reset, a Spider plan levelled again
    const r = commitEdit(this, 'Apply', proj, {
      toast: (cpm, before) => 'Data applied · ' + before + ' → ' + this.span(cpm) + ' ' + this.unit(),
      parity: 'data edits applied',
      update: (cpm) => ['data', 'Data edits applied', proj.activities.length + ' activities · CPM ' + this.span(cpm) + this.unit()],
    });
    if (!r.ok) this.setState({ draftErrors: [{ msg: r.error }] });
  },
  // ---------- benchmarks ----------
  runBench(this: any, key: string): void {
    if (this.state.benchRun[key]) return;
    const E = this.E;
    const p = key === 'j30' ? E.buildJ30() : E.buildJ120();
    const iters = key === 'j30' ? 1500 : 400;
    const cpm = E.solveCPM(p);
    const first = E.airl(p, E.makeOrder(p, 'LST'));
    const opt = E.createOptimizer(p, { objective: 'time', seed: 5, iters });
    const target = opt.total ?? iters;
    this.setState({ benchRun: { ...this.state.benchRun, [key]: { done: 0, target } } });
    const chunk = (): void => {
      const t1 = performance.now();
      while (performance.now() - t1 < 30 && opt.iter < target) opt.step();
      if (opt.iter < target) {
        this.setState({ benchRun: { ...this.state.benchRun, [key]: { done: opt.iter, target } } });
        setTimeout(chunk, 0);
      } else {
        const bench = { cpm: cpm.makespan, first: first.makespan, best: opt.best.res.makespan, iters: target, audit: E.auditSchedule(p, opt.best.res).ok };
        this.setState({ bench: { ...this.state.bench, [key]: bench }, benchRun: { ...this.state.benchRun, [key]: null } });
      }
    };
    setTimeout(chunk, 30);
  },
  // Load a specific j120 instance from the manifest file picker
  loadJ120Instance(this: any, key: string): void {
    if (!this._j120Map) return;
    const path = this._j120Map[key]; if (!path) return;
    // path looks like './uploads/j1201_j12050/j1201_1-xxx.sm' — strip ./uploads/ prefix
    const fetchPath = path.replace(/^\.\/uploads\//, '');
    fetch('/uploads/' + fetchPath).then(r => r.ok ? r.text() : null).then(text => {
      if (!text) { reportFailure(this, tr('ws.act.failed_dataset', { name: key + '.sm' }), '/uploads/' + fetchPath + ' not found'); return; }
      try {
        const p = this.E.buildFromSMText(text, key + '.sm');
        this.setCustom('SM', key + '.sm', p, { warnings: [] }, text);
        this.setState({ customName: key + '.sm', customKind: 'SM', j120PickKey: key });
        this.initDataset('custom', false);
      } catch (e) { reportFailure(this, tr('ws.act.failed_dataset', { name: key + '.sm' }), e); }
    }).catch(e => reportFailure(this, tr('ws.act.failed_dataset', { name: key + '.sm' }), e));
  },
};
