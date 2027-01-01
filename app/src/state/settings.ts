// Search settings (the Tweaks panel) and the P6 / source-tool parity badge and values. Mixed into App (T-08-01).
import { S } from './shared.ts';
import { analysisDates, parityFor } from '../analysis/parity/api.ts';
import { DEFAULT_UNITS, DISPLAYS, fmtDate as fmtMoment, fmtWork } from '../analysis/parity/units.ts';
import { tr } from '../i18n/index.js';
import { fmtDayP6 } from '../util/shell.ts';
import type { MethodGroup } from './mixin.ts';

export interface ParityWhyResult {
  lines: string[];
  acts: Array<{ code: string; name: string }>;
}

export interface ParityBadgeState {
  parity: Record<string, any> | null;
  applicable: boolean;
  onClick: () => void;
  headLabel: string | null;
  why: ParityWhyResult | null;
  whyOpen: boolean;
  onWhy: () => void;
}

export interface UnitsSwitchOption {
  key: string;
  label: string;
  on: boolean;
  off: boolean;
  onClick: () => void;
}

export const settingsActions: MethodGroup = {
  // ---------- search settings (the prototype's Tweaks-panel props) ----------
  setTweak(this: any, patch: Record<string, unknown>): void { this.setState({ tweaks: { ...this.tw(), ...patch } }); },
  setRule(this: any, rule: string): void {
    let order;
    try { order = this.E.makeOrder(this.project, rule); } catch (e) { return this.toastUndo('Cannot order by ' + rule + ': ' + (e instanceof Error ? e.message : String(e)), 15000); } // a precedence loop
    this.setTweak({ rule });
    this.orderRule = rule; this.order = order;
    this.leveled = null; this.levelEvents = null; this._opt = null; this.conv = []; this._critCache = null; this._dragCache = {};
    this.stopLoop();
    this.setState({ display: 'cpm', anim: { ...this.state.anim, phase: 'idle', playing: false, cursor: 0 }, convRev: this.state.convRev + 1 });
  },
  tweakVals(this: any): Record<string, unknown> {
    const st = this.state;
    const tw = this.tw();
    const chip = (on: boolean): string => S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: 'none', cursor: 'pointer', background: on ? '#C2410C' : 'transparent', color: on ? '#FFF3E8' : '#A3A3A3' });
    const intOrNull = (v: string, lo: number, hi: number): number | null => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null; };
    return {
      twOpen: !!st.twOpen,
      onTwToggle: () => this.setState((s: any) => ({ twOpen: !s.twOpen, exportOpen: false, menu: null })),
      twEffortChips: ['quick', 'standard', 'deep'].map(k => ({
        key: k, label: k, on: tw.searchEffort === k, onClick: () => this.setTweak({ searchEffort: k }), style: chip(tw.searchEffort === k),
      })),
      twIters: tw.saIterations ?? '', onTwIters: (e: { target: { value: string } }) => this.setTweak({ saIterations: intOrNull(e.target.value, 50, 200000) }),
      twSamples: tw.saSamples ?? '', onTwSamples: (e: { target: { value: string } }) => this.setTweak({ saSamples: intOrNull(e.target.value, 0, 20000) }),
      twSeed: tw.seed ?? 12, onTwSeed: (e: { target: { value: string } }) => this.setTweak({ seed: intOrNull(e.target.value, 1, 9999) ?? 12 }),
      twRule: tw.rule || 'LST', onTwRule: (e: { target: { value: string } }) => this.setRule(e.target.value),
      twLinks: tw.showDependencyLinks ?? true,
      onTwLinks: () => this.setTweak({ showDependencyLinks: !(tw.showDependencyLinks ?? true) }),
    };
  },
  // ---------- render ----------
  // P6 parity badge of the open version (header, dashboard, DCMA score, Drag Lab): the result stored on
  // the version by the P6 parity screen, else the live check of the imported XER, else Not applicable.
  parityBadgeVals(this: any): ParityBadgeState {
    const st = this.state, c = this._custom, custom = c && this.project && this.project.key === 'custom';
    const open = custom && c.proj ? c.proj : null;
    const row = open && (st.projRows || []).find((r: any) => r.id === open.id);
    const cut = row && (row.cutoffs || []).find((x: any) => x.id === open.cutoffId);
    let parity = (cut && cut.parity) || null;
    const mv = custom && c.xer ? this.minuteView() : null;
    if (!parity && mv) parity = mv.a.parity;
    const go = (): void => this.setState((s: any) => ({ tab: 'assurance', menu: null, tour: -1, sub: { ...s.sub, assurance: 'parity' } }));
    // T-18-12: the header names what drives the dates; a click on "Parity not passed" lists why and which activities
    const passed = !!parity && parity.state === 'passed';
    return {
      parity, applicable: !!parity, onClick: go, headLabel: parity ? tr(passed ? 'nav.parity_p6_passed' : 'nav.parity_not_passed') : null,
      why: parity && !passed ? parityWhy(parity, custom ? c.xer : null, mv ? mv.a.unit : 60000) : null,
      whyOpen: st.menu === 'parity', onWhy: () => this.setState((s: any) => ({ menu: s.menu === 'parity' ? null : 'parity', exportOpen: false, twOpen: false })),
    };
  },
  // T-18-12: minute-resolution CPM of the open P6 file (analysis/parity), formatted in the header's display unit.
  // passed = parity passed, so these dates drive the Gantt, KPIs and analysis; otherwise the day grid stays.
  minuteView(this: any): Record<string, any> | null {
    const st = this.state, c = this._custom, p = this.project;
    if (!p) return null;
    const disp = ((st.an || {}).parity || {}).display || DEFAULT_UNITS.display;
    // one object per state: p6Cpm and cpmForView cache by identity, and problemsOf keys its memo on the cpmForView result
    const d = [p, c, c && c.p6Fp, this._p6Live, this.calcProfile(), disp, st.startDate, st.an, st.editRev, st.calcRev];
    const k = this._minuteView;
    if (k && k.d.length === d.length && k.d.every((x: any, i: number) => x === d[i])) return k.v;
    const v = (() => {
      const live = this._p6Live && this._p6Live.project === p && this._p6Live.res && this._p6Live.res.ok ? this._p6Live : null;
      if (live && this.calcProfile() !== 'day') {
        const { net, res } = live, unit = net.unit || 60000, perH = 3600000 / unit;
        const rows: any[] = [], byCode = new Map<string, any>();
        net.tasks.forEach((t: any, i: number) => {
          const cal = net.cals[t.cal], tf = res.TF[i];
          const row = { i, code: t.code, name: t.name, type: t.type, cal: t.cal, calName: (net.calMeta && net.calMeta[t.cal] && net.calMeta[t.cal].name) || t.cal, status: t.status, ES: res.ES[i], EF: res.EF[i], LS: res.LS[i], LF: res.LF[i], TF: tf, TFh: tf == null ? null : tf / perH, TFwd: tf == null ? null : tf / cal.unitsPerDay(), FF: res.FF[i], FFh: res.FF[i] == null ? null : res.FF[i] / perH, critical: !!res.critical[i], longestPath: !!(res.longestPath && res.longestPath[i]) };
          rows.push(row); byCode.set(t.code, row);
        });
        const a = { source: c && c.xer ? 'xer' : 'project', parity: { state: 'passed', mismatches: 0 }, unit, net, res, rows, byCode, finish: res.finish };
        return { a, disp, passed: rows.length > 0, date: (t: number) => fmtMoment(t, disp, { year4: true }), work: (units: number, r: { cal: string }) => { const h = (net.calMeta && net.calMeta[r.cal] || {}).hoursPerDay, w = fmtWork(units, unit, h > 0 ? h * 3600000 / unit : net.cals[r.cal].unitsPerDay(), disp); return disp === 'd' && w !== '—' ? w + 'd' : w; } };
      }
      if (!c || !c.xer || p.key !== 'custom') return null;
      let a: any; try { a = analysisDates({ project: p, source: { xer: c.xer }, startDate: st.startDate, an: st.an }); } catch { return null; }
      // the calculation profile (state/spider.js): 'day' puts the SchedMate day grid back in charge of dates, the parity result itself is unchanged
      // an edit of the day grid after the import makes the file's dates stale: the day grid answers until the edit is undone (state/spider.js p6Stale)
      return {
        a, disp, passed: a.parity.state === 'passed' && a.rows.length > 0 && this.calcProfile() !== 'day' && !(this.p6Stale && this.p6Stale()),
        date: (t: number) => fmtMoment(t, disp, { year4: true }),
        // a day = the calendar's hours per day (P6's day_hr_cnt, network.js calMeta), as P6 shows durations and floats, not the calendar's working hours
        work: (units: number, r: { cal: string }) => { const h = (a.net.calMeta[r.cal] || {}).hoursPerDay, w = fmtWork(units, a.unit, h > 0 ? h * 3600000 / a.unit : a.net.cals[r.cal].unitsPerDay(), disp); return disp === 'd' && w !== '—' ? w + 'd' : w; },
      };
    })();
    this._minuteView = { d, v };
    return v;
  },
  // Header units switch (Days · hh:mm · hh:mm:ss): display only, never recalculates. Shown while a P6 file is open.
  // always = the layout popover and the View menu: they list the switch on every project, greyed (off) where there are no moments to show
  unitsSwitchVals(this: any, always?: boolean): UnitsSwitchOption[] | null {
    const c = this._custom;
    const spider = this.spiderOn && this.spiderOn() && this.project && this.project.key === 'custom'; // the Spider profile shows moments to the minute too
    const off = !spider && (!c || !c.xer || !this.project || this.project.key !== 'custom' || this.calcProfile() === 'day');
    if (off && !always) return null;
    const cur = ((this.state.an || {}).parity || {}).display || DEFAULT_UNITS.display;
    return DISPLAYS.map((d: string) => ({
      key: d, label: d === 'd' ? tr('parity.days') : d.replace('h', 'hh'), on: d === cur, off,
      onClick: () => this.setState((s: any) => ({ an: { ...s.an, parity: { ...(s.an.parity || {}), display: d } } })),
    }));
  },
  // ---------- source-tool parity (imported P6 / Spider / Excel dates vs our CPM) ----------
  parityVals(this: any): Record<string, any> | null {
    const c = this._custom;
    if (!c || !this.project || this.project.key !== 'custom' || !this.baseline) return null;
    const m = c.meta || {};
    const key = [c.name, this.state.editRev, this.baseline].join('|');
    if (this._parityCache && this._parityCache.key === key) return this._parityCache.val;
    let src: Record<string, { s: number; f: number; raw: string }> | null = null, label = '';
    if (m.p6Dates) { src = {}; for (const [id, d] of Object.entries<any>(m.p6Dates)) if (d.ESd != null) src[id] = { s: d.ESd, f: d.EFd, raw: d.ES ? String(d.ES).slice(0, 10) : '' }; label = 'Classic Layout (early dates in file)'; }
    else if (m.spiderDates) { src = {}; for (const [id, d] of Object.entries<any>(m.spiderDates)) if (d.startDay != null && !d.synthetic) src[id] = { s: d.startDay, f: d.finDay, raw: d.start ? String(d.start).slice(0, 10) : '' }; label = 'SDPM Layout (Start/Fin in file)'; }
    else if (m.asPlanned) { src = {}; for (const [id, d] of Object.entries<any>(m.asPlanned)) if (d.offset != null) src[id] = { s: d.offset, f: d.offset + Math.max(0, Math.round((new Date(d.end + 'T00:00:00Z').getTime() - new Date(d.start + 'T00:00:00Z').getTime()) / 86400000)) + 1, raw: d.start }; label = 'Excel Gantt (as-planned bars)'; }
    if (!src) { this._parityCache = { key, val: null }; return null; }
    const cpm = this.baseline;
    const byId = new Map<string, any>(this.project.activities.map((a: any) => [a.id, a]));
    let n = 0, w1 = 0, w3 = 0, sumAbs = 0, srcMk = 0, ourMk = 0;
    const devs: Array<{ id: string; name: string; src: string; srcDay: number; ours: number; delta: number }> = [];
    for (const [id, d] of Object.entries(src)) {
      const a = byId.get(id); if (!a || cpm.ES[id] === undefined) continue;
      const es = cpm.ES[id]; const delta = es - d.s;
      n++; sumAbs += Math.abs(delta); if (Math.abs(delta) <= 1) w1++; if (Math.abs(delta) <= 3) w3++;
      if (d.f != null && d.f > srcMk) srcMk = d.f;
      devs.push({ id, name: a.name, src: d.raw || ('day ' + d.s), srcDay: d.s, ours: es, delta });
    }
    ourMk = cpm.makespan;
    devs.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
    const top = devs.slice(0, 10).map(d => ({ ...d, oursLabel: this.fmtDate(d.ours), srcLabel: d.src && /^\d{4}-\d{2}-\d{2}$/.test(d.src) ? fmtDayP6(Date.UTC(+d.src.slice(0, 4), +d.src.slice(5, 7) - 1, +d.src.slice(8, 10))) : this.fmtDate(d.srcDay), deltaLabel: (d.delta > 0 ? '+' : '') + d.delta + ' d' }));
    const constraintsBy: Record<string, number> = {}; for (const k of (m.constraints || [])) constraintsBy[k.type || '?'] = (constraintsBy[k.type || '?'] || 0) + 1;
    const leads = this.project.activities.reduce((k: number, a: any) => k + (a.preds || []).filter((x: any) => (x.lag || 0) < 0).length, 0);
    const excDays = (m.calendars || []).reduce((k: number, cal: any) => k + (cal.exceptionsCount || cal.exceptionDays || 0), 0);
    const reasons: Array<[string, number]> = ([
      ...Object.entries(constraintsBy).map(([t, k]): [string, number] => ['constraint ' + t, k]),
      ['progressed (actuals)', m.actuals ? Object.keys(m.actuals).length : 0],
      ['calendar exception days', excDays],
      ['leads (negative lags)', leads],
      ['rows skipped', Array.isArray(m.skipped) ? m.skipped.length : 0],
      ['links dropped', m.tasks ? (m.tasks.unresolvedLinks || 0) + (m.tasks.externalLinks || 0) : 0],
    ] as Array<[string, number]>).filter(([, k]) => k > 0);
    const val = {
      label, n, srcMk, ourMk, mkDelta: ourMk - srcMk,
      pct1: n ? Math.round(1000 * w1 / n) / 10 : 0, pct3: n ? Math.round(1000 * w3 / n) / 10 : 0, meanAbs: n ? Math.round(10 * sumAbs / n) / 10 : 0,
      top, reasons,
    };
    this._parityCache = { key, val };
    return val;
  },
};

const FIELD_KEY: Record<string, string> = { ES: 'nav.parity_f_start', EF: 'nav.parity_f_finish', LS: 'nav.parity_f_late_start', LF: 'nav.parity_f_late_finish', TF: 'nav.parity_f_float' };
// T-18-12: why parity did not pass. { lines: ["Finish differs from P6 by 2 h on 3 activities", …], acts: [{ code, name }] }.
// A failed live check groups its mismatches per field (largest difference in hours); any other state gives its reason.
export function parityWhy(parity: { reason?: string; mismatches?: number | string | null }, xer: unknown, unit = 60000): ParityWhyResult {
  const p = xer ? parityFor(xer, unit) : null;
  const mism: Array<{ field: string; deltaUnits: number; code: string; name: string }> = (p && p.cmp && p.cmp.mismatches) || [];
  if (!mism.length) return { lines: [parity.reason || tr('nav.parity_failed', { n: parity.mismatches ?? '?' })], acts: [] };
  const hr = unit / 3600000, by = new Map<string, { h: number; codes: Set<string> }>(), acts = new Map<string, string>();
  for (const m of mism) {
    const g = by.get(m.field) || { h: 0, codes: new Set<string>() };
    g.h = Math.max(g.h, Math.abs(m.deltaUnits) * hr); g.codes.add(m.code); by.set(m.field, g);
    acts.set(m.code, m.name);
  }
  const lines = [...by].map(([f, g]) => tr('nav.parity_why', { field: tr(FIELD_KEY[f] || 'nav.parity_f_finish'), h: Math.round(g.h * 100) / 100, n: g.codes.size }));
  return { lines, acts: [...acts].map(([code, name]) => ({ code, name })) };
}
