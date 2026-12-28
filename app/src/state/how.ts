// How it works tab: the demo, the twice-run consistency check, replay of the best order and the tab's values. Mixed into App (T-08-01).
import type { MethodGroup } from './mixin.ts';

export interface HowSearchPoint {
  i: number;
  v: number;
  b: number;
}

export interface HowSearchResult {
  pts: HowSearchPoint[];
  best: number;
  evals: number;
  gens: number;
}

export interface HowBarRect {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  stroke: string;
  sw: number;
}

export interface HowBarLabel {
  key: string;
  x: number;
  y: number;
  label: string;
  fill: string;
  anchor: 'start' | 'end';
}

export interface HowWhisker {
  key: string;
  x1: number;
  x2: number;
  y: number;
  yt: number;
  yb: number;
}

export interface HowGhost {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HowCapCell {
  key: string;
  x: number;
  w: number;
  fill: string;
  label: string;
  lx: number;
}

export const howActions: MethodGroup = {
  // ---------- How-it-works tab ----------
  howDemo(this: any): Record<string, any> {
    if (this._howDemo) return this._howDemo;
    const E = this.E, H = 60;
    const A = (id: string, dur: number, preds: string[], u: number) => ({ id, name: id, dur, preds: preds.map(x => ({ id: x, type: 'FS', lag: 0 })), req: u ? { R1: u } : {}, cal: 'all7', crash: null });
    this._howDemo = {
      key: 'howdemo', name: 'demo', unit: 'd', horizon: H, defaultCal: 'all7',
      calendars: { all7: E.makeCalendar('all7', 'Continuous', [1, 1, 1, 1, 1, 1, 1], 0, H) },
      resources: [{ id: 'R1', name: 'Crew', cap: 2, rate: 100, color: '#3E7CB1' }],
      activities: [A('A', 3, [], 1), A('B', 3, [], 1), A('C', 5, [], 2), A('D', 4, ['A'], 1), A('E', 2, ['B'], 1), A('F', 4, ['C'], 1), A('G', 2, ['D', 'E'], 2), A('H', 3, ['F', 'G'], 1)],
      dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£',
    };
    return this._howDemo;
  },
  howBase(this: any): Record<string, any> {
    if (!this._howBase) {
      const E = this.E, demo = this.howDemo();
      const order = E.makeOrder(demo, 'LST');
      this._howBase = { demo, cpm: E.solveCPM(demo), order, lev: E.airl(demo, order) };
    }
    return this._howBase;
  },
  howSearch(this: any): HowSearchResult {
    if (!this._howSearch) {
      const opt = this.E.createOptimizer(this.howDemo(), { objective: 'time', seed: 7, iters: 500, samples: 40 });
      const total = opt.total ?? 540;
      const pts: HowSearchPoint[] = [];
      while (opt.iter < total) { const e = opt.step(); pts.push({ i: e.iter, v: e.makespan, b: e.bestMakespan }); }
      this._howSearch = { pts, best: opt.best.res.makespan, evals: opt.iter, gens: opt.gen || 0 };
    }
    return this._howSearch;
  },
  howOrdHash(order: string[]): string { let x = 7; const s = order.join('·'); for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) >>> 0; return x.toString(16).padStart(8, '0'); },
  howRunPair(this: any): void {
    const run = (): { mk: number; hash: string } => {
      const opt = this.E.createOptimizer(this.howDemo(), { objective: 'time', seed: 7, iters: 500, samples: 40 });
      const total = opt.total ?? 540;
      while (opt.iter < total) opt.step();
      return { mk: opt.best.res.makespan, hash: this.howOrdHash(opt.best.order) };
    };
    const a = run(), b = run();
    this.setState({ howTwice: { a, b, equal: a.mk === b.mk && a.hash === b.hash } });
  },
  howReplayBest(this: any): void {
    const bk = this.bestKnown(); if (!bk) return;
    const res = this.E.airl(this.project, bk.order);
    this.setState({ howReplay: { got: res.makespan, want: bk.mk, ok: res.makespan === bk.mk } });
  },
  howVals(this: any, st: Record<string, any>, ready: boolean): Record<string, any> {
    const how = st.how || { stage: 0, step: 3 };
    const stage = Math.max(0, Math.min(4, how.stage));
    // 5-step interactive tour (PRD FR-14)
    const STAGES: Array<[string, string]> = [
      ['The base schedule — pure CPM', 'logic-only dates · capacity-blind'],
      ['The overload problem', 'resource histogram · red = over capacity'],
      ['AIRL serial placement', 'step through one iteration'],
      ['Priority ordering matters', 'different orderings → different durations'],
      ['Optimization search', 'convergence curve · what wins'],
    ];
    const out: Record<string, any> = {
      howVisible: st.tab === 'how',
      howNodes: STAGES.map(([title, sub], i) => ({
        key: 'n' + i, num: String(i + 1), title, sub,
        onClick: () => this.setState({ how: { ...how, stage: i } }),
        on: i === stage,
      })),
      howStageNum: String(stage + 1) + '/5', howTitle: STAGES[stage][0], howBody: '', howCaption: '',
      howDataVisible: false, howDataRows: [] as any[], howDataFoot: '',
      howBarsVisible: false, howBarsW: 660, howBarsH: 60, howTicks: [] as any[], howGhosts: [] as HowGhost[], howBarRects: [] as HowBarRect[], howBarLabels: [] as HowBarLabel[], howWhisks: [] as HowWhisker[], howMkShow: false, howMkX: 0, howMkLabel: '',
      howStepVisible: false, howStepInfo: '', onHowPrev: () => {}, onHowNext: () => {}, onHowAll: () => {}, onHowReset: () => {},
      howCapVisible: false, howCapCells: [] as HowCapCell[], howCapLabel: '',
      howOrderVisible: false, howOrderRows: [] as any[],
      howJustVisible: false,
      howSearchVisible: false, howSparkPts: '', howBestPts: '', howLbShow: false, howLbY: 0, howSearchStats: [] as any[],
      howConsistVisible: false, howRecipeRows: [] as any[], howEffortRows: [] as any[],
      howHasBk: false, howHasBkNot: true, howBkTitle: '', howBkSub: '', howNoBkText: '',
      onHowReplay: this.howReplayBest, howReplayVisible: false, howReplayText: '', howReplayColor: '#2F6B4F',
      onHowRunPair: this.howRunPair, howTwiceVisible: false, howTwiceRows: [] as any[], howTwiceVerdict: '', howTwiceColor: '#2F6B4F',
    };
    if (!ready || !out.howVisible) return out;
    const { demo, cpm, order, lev } = this.howBase();
    const acts: any[] = demo.activities;
    const dmap = new Map<string, any>(acts.map(a => [a.id, a]));
    const cap: number = demo.resources[0].cap;
    let work = 0; for (const a of acts) work += a.dur * (a.req.R1 || 0);
    const lb = Math.ceil(work / cap);
    const maxT = Math.max(cpm.makespan, lev.makespan) + 1;
    const x0 = 26, plotW = 660 - x0 - 8;
    const ppd = Math.max(6, Math.floor(plotW / maxT));
    const rowH = 26, barH = 17, topPad = 16;
    const rowY = (i: number): number => topPad + i * rowH + 4;
    const mkTicks = (): Array<{ key: string; x: number; label: string }> => { const s2 = maxT > 16 ? 2 : 1, tk: Array<{ key: string; x: number; label: string }> = []; for (let t = 0; t <= maxT; t += s2) tk.push({ key: 't' + t, x: x0 + t * ppd, label: String(t) }); return tk; };

    if (stage === 0) {
      // Step 1: The base schedule — pure CPM
      const useC = new Int16Array(maxT + 2);
      for (const a of acts) for (let t = cpm.S[a.id]; t < cpm.F[a.id]; t++) useC[t] += (a.req.R1 || 0);
      out.howBody = 'The project is defined by three tables — activities with durations, finish-to-start links, and crew demands against a fixed capacity. Running a CPM forward pass gives the earliest dates each activity can start, assuming unlimited resources. The schedule shown is optimistic: it ignores crews completely. This 8-activity demo (capacity ' + cap + ') is the one used throughout Steps 2–5.';
      out.howDataVisible = true;
      out.howDataRows = acts.map(a => ({ key: a.id, id: a.id, dur: a.dur + 'd', needs: (a.req.R1 || 0) + '× crew', after: a.preds.length ? 'after ' + a.preds.map((x: any) => x.id).join(', ') : '—' }));
      out.howDataFoot = 'Two hard floors: crew-work ' + work + ' crew-days ÷ capacity ' + cap + ' ⇒ at least ' + lb + ' days; longest logic chain ⇒ at least ' + cpm.makespan + ' days.';
      out.howBarsVisible = true; out.howTicks = mkTicks(); out.howBarsH = topPad + acts.length * rowH + 8;
      acts.forEach((a, i) => {
        const s2 = cpm.S[a.id], f = cpm.F[a.id], tf = cpm.TF[a.id];
        out.howBarRects.push({ key: 'b' + a.id, x: x0 + s2 * ppd, y: rowY(i), w: Math.max(2, (f - s2) * ppd - 1), h: barH, fill: tf === 0 ? '#C2410C' : '#3F76A6', stroke: 'none', sw: 0 });
        out.howBarLabels.push({ key: 'l' + a.id, x: x0 + s2 * ppd + 5, y: rowY(i) + 12.5, label: a.id + ' · ' + a.dur + 'd', fill: '#FFF6EA', anchor: 'start' });
        if (tf > 0) out.howWhisks.push({ key: 'w' + a.id, x1: x0 + f * ppd, x2: x0 + (f + tf) * ppd, y: rowY(i) + barH / 2, yt: rowY(i) + barH / 2 - 4, yb: rowY(i) + barH / 2 + 4 });
      });
      out.howMkShow = true; out.howMkX = x0 + cpm.makespan * ppd; out.howMkLabel = cpm.makespan + 'd CPM';
      out.howCaption = 'red = zero float (critical) · whisker = total float · logic floor ' + cpm.makespan + 'd';
    } else if (stage === 1) {
      // Step 2: The overload problem — show CPM bars + resource histogram with red overloads
      const useC = new Int16Array(maxT + 2);
      for (const a of acts) for (let t = cpm.S[a.id]; t < cpm.F[a.id]; t++) useC[t] += (a.req.R1 || 0);
      let peakC = 0; for (const v of useC) if (v > peakC) peakC = v;
      out.howBody = 'The CPM dates pack activities as tightly as logic allows — but look at the resource histogram. Some days need ' + peakC + ' crews simultaneously; capacity is only ' + cap + '. The red bars are days when we would need to hire more people than we have. This plan is not executable as-is. Step 3 shows how AIRL serial placement resolves every overload, one activity at a time.';
      out.howBarsVisible = true; out.howTicks = mkTicks(); out.howBarsH = topPad + acts.length * rowH + 8;
      acts.forEach((a, i) => {
        const s2 = cpm.S[a.id], f = cpm.F[a.id], tf = cpm.TF[a.id];
        out.howBarRects.push({ key: 'b' + a.id, x: x0 + s2 * ppd, y: rowY(i), w: Math.max(2, (f - s2) * ppd - 1), h: barH, fill: '#3F76A6', stroke: 'none', sw: 0 });
        out.howBarLabels.push({ key: 'l' + a.id, x: x0 + s2 * ppd + 5, y: rowY(i) + 12.5, label: a.id, fill: '#FFF6EA', anchor: 'start' });
        if (tf > 0) out.howWhisks.push({ key: 'w' + a.id, x1: x0 + f * ppd, x2: x0 + (f + tf) * ppd, y: rowY(i) + barH / 2, yt: rowY(i) + barH / 2 - 4, yb: rowY(i) + barH / 2 + 4 });
      });
      out.howCapVisible = true;
      // Build capacity histogram with red = over capacity
      for (let t = 0; t < maxT; t++) {
        const u = useC[t];
        out.howCapCells.push({ key: 'c' + t, x: x0 + t * ppd, w: Math.max(1, ppd - 1), fill: u === 0 ? '#F0F0F0' : u > cap ? '#C2410C' : u === cap ? '#2F6B4F' : '#A9C4B6', label: ppd >= 16 && u > 0 ? String(u) : '', lx: x0 + t * ppd + ppd / 2 });
      }
      out.howCapLabel = 'crew demand per day — RED = exceeds capacity ' + cap + ' (plan not executable)';
      out.howMkShow = true; out.howMkX = x0 + cpm.makespan * ppd; out.howMkLabel = cpm.makespan + 'd CPM';
      out.howCaption = 'This is a resource conflict. ' + peakC + ' crews needed on day 0 vs capacity ' + cap + '. CPM never resolves this.';
    } else if (stage === 2) {
      // Step 3: AIRL serial placement — animated step-by-step
      const nEv = lev.events.length;
      const step2 = Math.max(0, Math.min(how.step, nEv));
      out.howBody = 'The serial placement rule — the heart of AIRL: take the next activity in the priority order, start it where logic allows, and if crews are short anywhere in its run, push it right to the first day the whole run fits. Then book the crews and move on. A schedule built this way can never overload a resource — feasible by construction.';
      out.howBarsVisible = true; out.howStepVisible = true; out.howCapVisible = true;
      out.howTicks = mkTicks(); out.howBarsH = topPad + acts.length * rowH + 8;
      const placed: any[] = lev.events.slice(0, step2);
      const rowIdx = new Map<string, number>(acts.map((a, i) => [a.id, i]));
      placed.forEach((ev, k) => {
        const a = dmap.get(ev.id), i = rowIdx.get(ev.id)!, last = k === step2 - 1;
        if (ev.delayed > 0) out.howGhosts.push({ key: 'g' + ev.id, x: x0 + ev.precStart * ppd, y: rowY(i), w: Math.max(2, a.dur * ppd - 1), h: barH });
        out.howBarRects.push({ key: 'b' + ev.id, x: x0 + ev.start * ppd, y: rowY(i), w: Math.max(2, a.dur * ppd - 1), h: barH, fill: ev.delayed > 0 ? '#C88A2D' : '#3F76A6', stroke: last ? '#171717' : 'none', sw: last ? 1.6 : 0 });
        out.howBarLabels.push({ key: 'l' + ev.id, x: x0 + ev.start * ppd + 5, y: rowY(i) + 12.5, label: ev.id + (ev.delayed > 0 ? ' +' + ev.delayed + 'd' : ''), fill: '#FFF6EA', anchor: 'start' });
      });
      acts.forEach((a, i) => { if (!placed.some(e => e.id === a.id)) out.howBarLabels.push({ key: 'u' + a.id, x: x0 - 5, y: rowY(i) + 12.5, label: a.id, fill: '#C9BCA2', anchor: 'end' }); });
      if (step2 === nEv) { out.howMkShow = true; out.howMkX = x0 + lev.makespan * ppd; out.howMkLabel = lev.makespan + 'd feasible'; }
      const use2 = new Int16Array(maxT + 2);
      for (const ev of placed) { const a = dmap.get(ev.id); for (let t = ev.start; t < ev.finish; t++) use2[t] += (a.req.R1 || 0); }
      for (let t = 0; t < maxT; t++) {
        const u = use2[t];
        out.howCapCells.push({ key: 'c' + t, x: x0 + t * ppd, w: Math.max(1, ppd - 1), fill: u === 0 ? '#F0F0F0' : u < cap ? '#A9C4B6' : '#2F6B4F', label: ppd >= 16 && u > 0 ? String(u) : '', lx: x0 + t * ppd + ppd / 2 });
      }
      out.howCapLabel = 'crew booked per day — dark green = at capacity (' + cap + '), never above it';
      if (step2 === 0) out.howStepInfo = 'Nothing placed yet — Next places ' + lev.events[0].id + ', first in the priority order.';
      else {
        const ev = placed[step2 - 1];
        out.howStepInfo = ev.id + ': logic allows day ' + ev.precStart + (ev.delayed > 0 ? ', crews busy → pushed +' + ev.delayed + 'd to day ' + ev.start : ', crews free → starts day ' + ev.start) + ' · ' + step2 + '/' + nEv + (step2 === nEv ? ' — complete: ' + lev.makespan + ' days.' : ' · next: ' + lev.events[step2].id);
      }
      out.onHowPrev = () => this.setState({ how: { ...how, step: Math.max(0, step2 - 1) } });
      out.onHowNext = () => this.setState({ how: { ...how, step: Math.min(nEv, step2 + 1) } });
      out.onHowAll = () => this.setState({ how: { ...how, step: nEv } });
      out.onHowReset = () => this.setState({ how: { ...how, step: 0 } });
      out.howCaption = 'green = starts at its logic date · ochre = pushed right by crew limits · dashed outline = the logic date it left behind';
    } else if (stage === 3) {
      // Step 4: Priority ordering matters — compare LST vs LFT orderings
      const E = this.E;
      const altOrder = E.makeOrder(demo, 'LFT');
      const altLev = E.airl(demo, altOrder);
      out.howBody = 'AIRL never searches dates — it searches a priority ORDER. Any permutation that respects predecessor links maps to exactly one feasible schedule through serial placement. The first candidate is the LST order (least slack first). Here you can see how the LFT order (latest finish time first) gives a different — usually longer — schedule for the same project. This is what the optimizer searches: find the permutation whose placement produces the shortest plan.';
      out.howOrderVisible = true;
      out.howOrderRows = (order as string[]).map((id, i) => { const a = dmap.get(id), tf = cpm.TF[id]; return { key: id, pos: String(i + 1), id, dur: a.dur + 'd', ls: 'LS ' + cpm.LS[id], tf: tf + 'd float', tfColor: tf === 0 ? '#C2410C' : '#6B6B6B' }; });
      // Show both placement outcomes as bars
      out.howBarsVisible = true; out.howTicks = mkTicks(); out.howBarsH = topPad + acts.length * rowH * 2 + 24;
      const rowIdx = new Map<string, number>(acts.map((a, i) => [a.id, i]));
      // LST result (top half)
      lev.events.forEach((ev: any) => {
        const a = dmap.get(ev.id), i = rowIdx.get(ev.id)!;
        out.howBarRects.push({ key: 'lst' + ev.id, x: x0 + ev.start * ppd, y: rowY(i), w: Math.max(2, a.dur * ppd - 1), h: barH - 2, fill: '#3F76A6', stroke: 'none', sw: 0 });
        out.howBarLabels.push({ key: 'lstl' + ev.id, x: x0 + ev.start * ppd + 4, y: rowY(i) + 11.5, label: ev.id, fill: '#FFF6EA', anchor: 'start' });
      });
      // LFT result (bottom half, offset)
      const offset = acts.length * rowH + 8;
      altLev.events.forEach((ev: any) => {
        const a = dmap.get(ev.id), i = rowIdx.get(ev.id)!;
        out.howBarRects.push({ key: 'lft' + ev.id, x: x0 + ev.start * ppd, y: rowY(i) + offset, w: Math.max(2, a.dur * ppd - 1), h: barH - 2, fill: '#7D5BA6', stroke: 'none', sw: 0 });
      });
      out.howMkShow = true; out.howMkX = x0 + lev.makespan * ppd; out.howMkLabel = 'LST: ' + lev.makespan + 'd';
      // Second makespan line for LFT
      out.howBarLabels.push({ key: 'lftmk', x: x0 + altLev.makespan * ppd + 5, y: offset + topPad + 12, label: 'LFT: ' + altLev.makespan + 'd', fill: '#7D5BA6', anchor: 'start' });
      out.howCaption = 'green (top) = LST order → ' + lev.makespan + 'd · purple (bottom) = LFT order → ' + altLev.makespan + 'd · same project, different permutation, different duration';
    } else if (stage === 4) {
      // Step 5: Optimization search — convergence curve
      const hs: HowSearchResult = this.howSearch();
      out.howBody = 'The optimizer tries thousands of permutations. Each candidate order is placed with AIRL and scored. Good orders survive; bad ones are discarded. The red staircase shows the best makespan found so far — it only ever goes down. The tan cloud is every candidate evaluated. Below: a live run on the demo using ' + hs.evals + ' evaluated schedules.';
      out.howSearchVisible = true;
      let vmax = lb, vmin = lb;
      for (const q of hs.pts) { if (q.v > vmax) vmax = q.v; if (q.b < vmin) vmin = q.b; }
      const X2 = (i: number): number => 10 + (i / Math.max(1, hs.evals)) * 640;
      const Y2 = (v: number): number => 10 + ((vmax - v) / Math.max(1, vmax - vmin)) * 110;
      out.howSparkPts = hs.pts.map(q => X2(q.i).toFixed(1) + ',' + Y2(q.v).toFixed(1)).join(' ');
      out.howBestPts = hs.pts.map(q => X2(q.i).toFixed(1) + ',' + Y2(q.b).toFixed(1)).join(' ');
      out.howLbShow = true; out.howLbY = Y2(lb);
      out.howSearchStats = [
        { key: 's1', label: 'schedules evaluated', value: String(hs.evals) },
        { key: 's2', label: 'first candidate', value: hs.pts.length ? hs.pts[0].b + 'd' : '—' },
        { key: 's3', label: 'best found', value: hs.best + 'd' },
        { key: 's4', label: 'crew-work floor', value: lb + 'd' },
        { key: 's5', label: 'gap to floor', value: hs.best > lb ? '+' + (hs.best - lb) + 'd' : '= floor ✓' },
      ];
      out.howCaption = 'tan = every candidate · red staircase = best so far · dashed = ' + lb + 'd floor (crew-work ÷ capacity)' + (hs.best === lb ? ' — the search hit the provable optimum' : '');
    }
    return out;
  },
};
