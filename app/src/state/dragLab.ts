// Gantt/histogram geometry, the Drag Lab and the best-known plan cache. Mixed into App (T-08-01).
import { LAZY } from '../analysis/gantt/rowWindow.ts';
import { bestEffort } from '../util/safe.js';
import { calcEngineOptions } from '../workspace/logic/calcEngine.js';
import { hasNonWorkingCalendar } from '../analysis/forensics/dragAnalysis.ts';
import type { MethodGroup } from './mixin.ts';

export interface GanttGeomResult {
  gw: number;
  gh: number;
  bands: { key: string; x: number; w: number }[];
  grid: { key: string; x: number; label: string }[];
  links: { key: string; d: string }[];
  bars: Record<string, any>[];
  milestones: Record<string, any>[];
  labels: Record<string, any>[];
  ghosts: Record<string, any>[];
  dayW: number;
  win: number;
  hasDeadline: boolean;
  dlX: number;
  dlLabel: string;
  crit: Set<string>;
}

export interface BestKnownEntry {
  mk: number;
  order: string[];
  src: string;
}

export const dragLabActions: MethodGroup = {
  // ---------- geometry builders ----------
  /** The activities the Simulate tab draws. On a large schedule the bars and the priority list are built only while that tab is open (GNT-017): renderVals runs for every tab. */
  simActs(this: any): Record<string, any>[] { const a = this.project.activities; return a.length > Math.min(LAZY.rows, LAZY.view) && this.state.tab !== 'sim' ? [] : a; },
  ganttGeom(this: any, dd: Record<string, any>): GanttGeomResult {
    const p = this.project;
    const isCon = p.defaultCal === 'wd5';
    const acts: Record<string, any>[] = p.activities;
    const big = acts.length > 60;
    const rowH = big ? 7.5 : (acts.length > 34 ? 16 : 21);
    const topPad = 18;
    const cal = p.calendars[p.defaultCal];
    const dlElapsed = p.deadlineWd ? (cal.workList[Math.min(p.deadlineWd - 1, cal.workList.length - 1)] + 1) : null;
    const fullSpan = Math.max(dd.makespan, this.baseline.makespan, dlElapsed || 0, this.leveled ? this.leveled.makespan : 0);
    const win = fullSpan + Math.max(4, Math.round(fullSpan * 0.04));
    const gw = 968;
    const dayW = gw / win;
    const rows = this.simActs().slice().sort((a: Record<string, any>, b: Record<string, any>) => (this.baseline.ES[a.id] - this.baseline.ES[b.id]) || (a.id < b.id ? -1 : 1));
    const yOf: Record<string, number> = {}; rows.forEach((a: Record<string, any>, i: number) => yOf[a.id] = topPad + i * rowH);
    const crit: Set<string> = this.critSet(dd);
    const bars: Record<string, any>[] = [], milestones: Record<string, any>[] = [], labels: Record<string, any>[] = [], ghosts: Record<string, any>[] = [];
    for (const a of rows) {
      const placedS = dd.S[a.id], placedF = dd.F[a.id];
      if (placedS === undefined) continue;
      const y = yOf[a.id], h = Math.max(4, rowH - (big ? 1.5 : 5));
      const isCrit = crit.has(a.id);
      const fill = isCrit ? '#C2410C' : '#3F76A6';
      const sel = this.state.selection === a.id;
      if (a.dur <= 0) {
        const cx = placedS * dayW, cy = y + h / 2, r2 = big ? 3 : 5;
        milestones.push({ key: a.id, d: `M${cx},${cy - r2} L${cx + r2},${cy} L${cx},${cy + r2} L${cx - r2},${cy} Z`, fill: isCrit ? '#C2410C' : '#171717', onClick: () => this.setState({ selection: sel ? null : a.id }) });
        if (!big) labels.push({ key: 'L' + a.id, x: cx + 8, y: cy + 3.5, fs: 10, fill: '#6B6B6B', anchor: 'start', text: a.name });
        continue;
      }
      const x = placedS * dayW, w = Math.max(2, (placedF - placedS) * dayW);
      bars.push({ key: a.id, x, y, w, h, fill, op: sel ? 1 : (dd.partial && dd.current && dd.current.id === a.id ? 1 : 0.92), onClick: () => this.setState({ selection: sel ? null : a.id }) });
      if (!big) {
        labels.push({ key: 'L' + a.id, x: x + w + 5, y: y + h / 2 + 3.5, fs: 10, fill: 'var(--muted)', anchor: 'start', text: a.name });
      }
    }
    if (dd.current && dd.current.delayed > 0) {
      const a = acts.find(x => x.id === dd.current.id);
      if (a && a.dur > 0) {
        const y = yOf[a.id], h = Math.max(4, rowH - (big ? 1.5 : 5));
        const gx = dd.current.precStart * dayW, gw2 = Math.max(2, (dd.current.finish - dd.current.start) * dayW);
        ghosts.push({ key: 'G' + a.id, x: gx, y, w: gw2, h, lx1: gx + gw2, ly: y + h / 2, lx2: dd.current.start * dayW });
      }
    }
    // grid
    const stepD = win > 260 ? 50 : win > 130 ? 20 : win > 60 ? 10 : 5;
    const grid: { key: string; x: number; label: string }[] = []; for (let t = stepD; t < win; t += stepD) grid.push({ key: 'g' + t, x: t * dayW, label: 'd' + t });
    // weekend bands
    const bands: { key: string; x: number; w: number }[] = [];
    if (isCon) { let s = -1; for (let t = 0; t < win; t++) { const wkd = !cal.isWork[t]; if (wkd && s < 0) s = t; if ((!wkd || t === win - 1) && s >= 0) { bands.push({ key: 'b' + s, x: s * dayW, w: ((wkd ? t + 1 : t) - s) * dayW }); s = -1; } } }
    // links
    const links: { key: string; d: string }[] = [];
    if (isCon && (this.tw().showDependencyLinks ?? true) && !big) {
      for (const a of acts) for (const pr of a.preds) {
        const b = acts.find(x => x.id === pr.id); if (!b) continue;
        const type = pr.type || 'FS';
        const x1 = (type === 'SS' || type === 'SF' ? dd.S[b.id] : dd.F[b.id]) * dayW;
        const x2 = (type === 'FF' ? dd.F[a.id] : dd.S[a.id]) * dayW;
        if (dd.S[a.id] === undefined || dd.S[b.id] === undefined) continue;
        const y1 = yOf[b.id] + (rowH - 5) / 2, y2 = yOf[a.id] + (rowH - 5) / 2;
        const midX = x1 + 4;
        links.push({ key: pr.id + '>' + a.id + ':' + (pr.type || 'FS'), d: `M${x1},${y1} L${midX},${y1} L${midX},${y2} L${x2 - 1},${y2}` });
      }
    }
    return {
      gw, gh: topPad + rows.length * rowH + 10, bands, grid, links, bars, milestones, labels, ghosts,
      dayW, win, hasDeadline: !!dlElapsed, dlX: (dlElapsed || 0) * dayW, dlLabel: 'deadline wd' + (p.deadlineWd || ''), crit,
    };
  },
  histoGeom(this: any, dd: Record<string, any>, geom: GanttGeomResult): Record<string, any>[] {
    const p = this.project;
    const out: Record<string, any>[] = [];
    for (const r of p.resources) {
      const u = dd.usage[r.id];
      let peak = 0; for (let t = 0; t < geom.win; t++) peak = Math.max(peak, u[t]);
      const maxV = Math.max(r.cap, peak, 1);
      const H = 44, scale = (H - 6) / maxV;
      const rects: Record<string, any>[] = [];
      for (let t = 0; t < geom.win; t++) {
        const v = u[t]; if (!v) continue;
        const base = Math.min(v, r.cap), over = v - base;
        rects.push({ key: 'u' + t, x: t * geom.dayW, y: H - base * scale, w: Math.max(0.8, geom.dayW - 0.35), h: base * scale, fill: r.color });
        if (over > 0) rects.push({ key: 'o' + t, x: t * geom.dayW, y: H - v * scale, w: Math.max(0.8, geom.dayW - 0.35), h: over * scale, fill: '#C2410C' });
      }
      out.push({ key: r.id, name: r.name, color: r.color, capLabel: String(r.cap), peakLabel: String(peak), rects, capY: H - r.cap * scale });
    }
    return out;
  },
  overloadCount(this: any, dd: Record<string, any>): number {
    let n = 0;
    for (const r of this.project.resources) { const u = dd.usage[r.id]; for (let t = 0; t <= dd.makespan; t++) if (u[t] > r.cap) n++; }
    return n;
  },
  // ---------- drag lab ----------
  dlProject(this: any): Record<string, any> {
    const k: string = this.state.dragLab.sample;
    if (k === 'dataset') return this.project;
    if (!this._dlCache) this._dlCache = {};
    const builders: Record<string, () => any> = { fig1: this.E.buildDragFig1, reverse: this.E.buildDragReverse, calendar: this.E.buildDragCalendar };
    if (!this._dlCache[k]) this._dlCache[k] = builders[k]();
    return this._dlCache[k];
  },
  dlGeom(this: any): Record<string, any> {
    const st = this.state.dragLab;
    const p = this.dlProject();
    const E = this.E;
    const zeroOv = st.zeroed ? { [st.zeroed]: 0 } : {};
    const base = E.solveCPM(p);
    const shown = st.zeroed ? E.solveCPM(p, { durOverride: zeroOv }) : base;
    const win = Math.max(base.makespan, shown.makespan) + 3;
    const W = 900, dayW = W / win, rowH = 30, topPad = 20;
    const acts: Record<string, any>[] = p.activities;
    const yOf: Record<string, number> = {}; acts.forEach((a, i) => yOf[a.id] = topPad + i * rowH);
    const bars: Record<string, any>[] = [], ghosts: Record<string, any>[] = [], links: Record<string, any>[] = [];
    for (const a of acts) {
      const y = yOf[a.id];
      const s = shown.S[a.id], f = shown.F[a.id];
      const isZ = st.zeroed === a.id;
      const crit = base.critical.has(a.id);
      const w = Math.max(isZ ? 4 : 6, (f - s) * dayW);
      bars.push({
        key: a.id, x: s * dayW, y, w, fill: isZ ? '#A3A3A3' : (crit ? '#C2410C' : '#3F76A6'), op: 0.95,
        label: a.name + (isZ ? ' = 0' : ' (' + a.dur + 'd)'),
        tx: s * dayW + w + 7, ty: y + 13, tfill: 'var(--text-2)', anchor: 'start',
      });
      if (st.zeroed && !isZ && (base.S[a.id] !== s || base.F[a.id] !== f)) {
        ghosts.push({ x: base.S[a.id] * dayW, y, w: Math.max(6, (base.F[a.id] - base.S[a.id]) * dayW) });
      }
      for (const pr of a.preds) {
        const b2 = acts.find(x => x.id === pr.id); if (!b2) continue;
        const type = pr.type || 'FS';
        const x1 = (type === 'SS' || type === 'SF' ? shown.S[b2.id] : shown.F[b2.id]) * dayW;
        const x2raw = (type === 'FF' ? shown.F[a.id] : shown.S[a.id]) * dayW;
        const y1 = yOf[b2.id] + 9, y2 = yOf[a.id] + 9;
        const midX = x1 + 6;
        links.push({ d: `M${x1},${y1} L${midX},${y1} L${midX},${y2} L${Math.max(midX, x2raw - 2)},${y2}`, label: type === 'FS' ? '' : type, tx: midX + 3, ty: (y1 + y2) / 2 + 3 });
      }
    }
    // day strip
    const cal = p.calendars[p.defaultCal];
    const strip: Record<string, any>[] = [], bands: Record<string, any>[] = [];
    const isCalSample = st.sample === 'calendar';
    for (let t = 0; t < win; t++) {
      if (isCalSample) strip.push({ x: t * dayW + dayW / 2, lx: t * dayW, label: E.dayLabel(cal, t).slice(0, 2), fill: cal.isWork[t] ? '#8F8F8F' : '#C9A48E', weekend: !cal.isWork[t] });
      else if (t % (win > 25 ? 5 : 1) === 0) strip.push({ x: t * dayW + (win > 25 ? 0 : dayW / 2), lx: t * dayW, label: String(t), fill: '#8F8F8F' });
    }
    if (isCalSample) { let s = -1; for (let t = 0; t < win; t++) { const wkd = !cal.isWork[t]; if (wkd && s < 0) s = t; if ((!wkd || t === win - 1) && s >= 0) { bands.push({ x: s * dayW, w: ((wkd ? t + 1 : t) - s) * dayW }); s = -1; } } }
    return { W, H: topPad + acts.length * rowH + 6, Hb: acts.length * rowH + 6, bars, ghosts, links, strip, bands, base, shown, dayW };
  },
  dlZero(this: any, id: string): void {
    const st = this.state.dragLab;
    const p = this.dlProject();
    const E = this.E;
    const mode = st.sample === 'dataset' ? st.mode : 'cpm';
    const cpm = calcEngineOptions(p).opts; // the calculation options (audit v2 D1)
    const solve = (ov: Record<string, number>) => mode === 'airl' ? E.airl(p, this.order, { ...cpm, durOverride: ov }) : E.solveCPM(p, { ...cpm, durOverride: ov });
    const base = solve({});
    const z = solve({ [id]: 0 });
    const isCon = hasNonWorkingCalendar(p);
    const drag = isCon ? base.makespanWd - z.makespanWd : base.makespan - z.makespan;
    const results = { ...st.results, [id]: { withD: isCon ? base.makespanWd : base.makespan, withoutD: isCon ? z.makespanWd : z.makespan, drag } };
    this.setState({ dragLab: { ...st, zeroed: st.zeroed === id ? null : id, results } });
  },
  dlRunAll(this: any): void {
    const st = this.state.dragLab;
    const p = this.dlProject();
    const mode = st.sample === 'dataset' ? st.mode : 'cpm';
    const table = this.E.computeDragTable(p, { mode, order: this.order, cpm: calcEngineOptions(p).opts });
    const isCon = hasNonWorkingCalendar(p);
    const results: Record<string, any> = {};
    for (const r of table.rows) results[r.id] = { withD: isCon ? r.withWd : r.withDur, withoutD: isCon ? r.withoutWd : r.withoutDur, drag: isCon ? r.dragWd : r.drag };
    this.setState({ dragLab: { ...st, results, zeroed: null } });
  },
  // ---------- best-known plan cache (consistency / warm starts) ----------
  projSig(this: any, p: Record<string, any>): string {
    let d = 0, l = 0;
    for (const a of p.activities) { d += a.dur; l += a.preds.length; }
    return p.activities.length + ':' + d + ':' + l + ':' + p.resources.map((r: Record<string, any>) => r.cap).join(',');
  },
  validOrder(this: any, p: Record<string, any>, o: unknown): o is string[] {
    if (!Array.isArray(o) || o.length !== p.activities.length) return false;
    const ids = new Set(p.activities.map((a: Record<string, any>) => a.id));
    return o.every(id => ids.has(id));
  },
  loadBestFile(this: any): void {
    const emb = typeof window !== 'undefined' && (window as Record<string, any>).__AIRL_EMBED__;
    if (emb && emb.best && Array.isArray(emb.best.order)) {
      this._fileBest = emb.best; this._bk = null; this.forceUpdate();
      return;
    }
    fetch('/best-order-227.json').then(r => (r.ok ? r.json() : null)).then(j => {
      if (j && Array.isArray(j.order)) { this._fileBest = j; this._bk = null; this.forceUpdate(); }
    }).catch(bestEffort('best-order-227.json: optional warm start'));
  },
  bestKnown(this: any): BestKnownEntry | null { // best stored order for the CURRENT project, mk re-verified via airl
    const p = this.project; if (!p || !this.E) return null;
    const sig = this.projSig(p), rev = this._bkRev || 0;
    if (this._bk && this._bk.sig === sig && this._bk.rev === rev) return this._bk.val;
    const cands: { order: string[]; src: string; mk?: number }[] = [];
    try {
      const j = JSON.parse(localStorage.getItem('airl-best:' + sig) || 'null');
      if (j && this.validOrder(p, j.order)) cands.push({ order: j.order, src: 'saved in this browser', mk: j.mk });
    } catch (e) { bestEffort('stored best order unreadable: the file order and the search remain')(e); }
    if (this._fileBest && this.validOrder(p, this._fileBest.order)) cands.push({ order: this._fileBest.order, src: 'best-order-227.json' });
    let val: BestKnownEntry | null = null;
    for (const c of cands) {
      // NFR-003 ponytail: from 2,000 activities the stored makespan is trusted (a replay holds the page); the search levels the order itself
      const res = c.mk != null && p.activities.length >= 2000 ? { ok: true, makespan: c.mk } : this.levelPlan(c.order);
      if (res && res.ok && (!val || res.makespan < val.mk)) val = { mk: res.makespan, order: c.order, src: c.src };
    }
    this._bk = { sig, rev, val };
    return val;
  },
  persistBest(this: any, mk: number, order: string[]): void {
    try {
      const key = 'airl-best:' + this.projSig(this.project);
      const prev = JSON.parse(localStorage.getItem(key) || 'null');
      if (!prev || mk < prev.mk) {
        localStorage.setItem(key, JSON.stringify({ mk, order, when: Date.now() }));
        this._bkRev = (this._bkRev || 0) + 1; this._bk = null;
      }
    } catch (e) { bestEffort('best order not stored (storage full or blocked)')(e); }
  },
};
