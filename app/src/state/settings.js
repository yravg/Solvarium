// Search settings (the Tweaks panel) and the P6 / source-tool parity badge and values. Mixed into App (T-08-01).
import { S } from './shared.js';
import { analysisDates } from '../analysis/parity/api.js';
import { fmtDayP6 } from '../util/shell.js';

export const settingsActions = {
  // ---------- search settings (the prototype's Tweaks-panel props) ----------
  setTweak(patch) { this.setState({ tweaks: { ...this.tw(), ...patch } }); },
  setRule(rule) {
    this.setTweak({ rule });
    this.orderRule = rule; this.order = this.E.makeOrder(this.project, rule);
    this.leveled = null; this.levelEvents = null; this._opt = null; this.conv = []; this._critCache = null; this._dragCache = {};
    this.stopLoop();
    this.setState({ display: 'cpm', anim: { ...this.state.anim, phase: 'idle', playing: false, cursor: 0 }, convRev: this.state.convRev + 1 });
  },
  tweakVals() {
    const st = this.state;
    const tw = this.tw();
    const chip = (on) => S({ fontSize: '11px', fontWeight: 600, padding: '4px 10px', borderRadius: '5px', border: 'none', cursor: 'pointer', background: on ? '#D9482B' : 'transparent', color: on ? '#FFF3E8' : '#9DB4A8' });
    const intOrNull = (v, lo, hi) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : null; };
    return {
      twOpen: !!st.twOpen,
      onTwToggle: () => this.setState(s => ({ twOpen: !s.twOpen, exportOpen: false, menu: null })),
      twEffortChips: ['quick', 'standard', 'deep'].map(k => ({
        key: k, label: k, on: tw.searchEffort === k, onClick: () => this.setTweak({ searchEffort: k }), style: chip(tw.searchEffort === k),
      })),
      twIters: tw.saIterations ?? '', onTwIters: e => this.setTweak({ saIterations: intOrNull(e.target.value, 50, 200000) }),
      twSamples: tw.saSamples ?? '', onTwSamples: e => this.setTweak({ saSamples: intOrNull(e.target.value, 0, 20000) }),
      twSeed: tw.seed ?? 12, onTwSeed: e => this.setTweak({ seed: intOrNull(e.target.value, 1, 9999) ?? 12 }),
      twRule: tw.rule || 'LST', onTwRule: e => this.setRule(e.target.value),
      twLinks: tw.showDependencyLinks ?? true,
      onTwLinks: () => this.setTweak({ showDependencyLinks: !(tw.showDependencyLinks ?? true) }),
    };
  },
  // ---------- render ----------
  // P6 parity badge of the open version (header, dashboard, DCMA score, Drag Lab): the result stored on
  // the version by the P6 parity screen, else the live check of the imported XER, else Not applicable.
  parityBadgeVals() {
    const st = this.state, c = this._custom, custom = c && this.project && this.project.key === 'custom';
    const open = custom && c.proj ? c.proj : null;
    const row = open && (st.projRows || []).find(r => r.id === open.id);
    const cut = row && (row.cutoffs || []).find(x => x.id === open.cutoffId);
    let parity = (cut && cut.parity) || null;
    if (!parity && custom && c.xer) { try { parity = analysisDates({ project: this.project, source: { xer: c.xer }, startDate: st.startDate, an: st.an }).parity; } catch { parity = null; } }
    return { parity, applicable: !!parity, onClick: () => this.setState(s => ({ tab: 'assurance', menu: null, tour: -1, sub: { ...s.sub, assurance: 'parity' } })) };
  },
  // ---------- source-tool parity (imported P6 / Spider / Excel dates vs our CPM) ----------
  parityVals() {
    const c = this._custom;
    if (!c || !this.project || this.project.key !== 'custom' || !this.baseline) return null;
    const m = c.meta || {};
    const key = [c.name, this.state.editRev, this.baseline].join('|');
    if (this._parityCache && this._parityCache.key === key) return this._parityCache.val;
    let src = null, label = '';
    if (m.p6Dates) { src = {}; for (const [id, d] of Object.entries(m.p6Dates)) if (d.ESd != null) src[id] = { s: d.ESd, f: d.EFd, raw: d.ES ? String(d.ES).slice(0, 10) : '' }; label = 'Primavera P6 (early dates in file)'; }
    else if (m.spiderDates) { src = {}; for (const [id, d] of Object.entries(m.spiderDates)) if (d.startDay != null && !d.synthetic) src[id] = { s: d.startDay, f: d.finDay, raw: d.start ? String(d.start).slice(0, 10) : '' }; label = 'Spider Project (Start/Fin in file)'; }
    else if (m.asPlanned) { const d0 = m.day0; src = {}; for (const [id, d] of Object.entries(m.asPlanned)) if (d.offset != null) src[id] = { s: d.offset, f: d.offset + Math.max(0, Math.round((new Date(d.end + 'T00:00:00Z') - new Date(d.start + 'T00:00:00Z')) / 86400000)) + 1, raw: d.start }; label = 'Excel Gantt (as-planned bars)'; }
    if (!src) { this._parityCache = { key, val: null }; return null; }
    const cpm = this.baseline;
    const byId = new Map(this.project.activities.map(a => [a.id, a]));
    let n = 0, w1 = 0, w3 = 0, sumAbs = 0, srcMk = 0, ourMk = 0;
    const devs = [];
    for (const [id, d] of Object.entries(src)) {
      const a = byId.get(id); if (!a || cpm.ES[id] === undefined) continue;
      const es = cpm.ES[id]; const delta = es - d.s;
      n++; sumAbs += Math.abs(delta); if (Math.abs(delta) <= 1) w1++; if (Math.abs(delta) <= 3) w3++;
      if (d.f != null && d.f > srcMk) srcMk = d.f;
      devs.push({ id, name: a.name, src: d.raw || ('day ' + d.s), srcDay: d.s, ours: es, delta });
    }
    ourMk = cpm.makespan;
    devs.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
    const top = devs.slice(0, 10).map(d => ({ ...d, oursLabel: this.fmtDate(d.ours), srcLabel: d.raw && /^\d{4}-\d{2}-\d{2}$/.test(d.src) ? fmtDayP6(Date.UTC(+d.src.slice(0, 4), +d.src.slice(5, 7) - 1, +d.src.slice(8, 10))) :this.fmtDate(d.srcDay), deltaLabel: (d.delta > 0 ? '+' : '') + d.delta + ' d' }));
    const constraintsBy = {}; for (const k of (m.constraints || [])) constraintsBy[k.type || '?'] = (constraintsBy[k.type || '?'] || 0) + 1;
    const leads = this.project.activities.reduce((k, a) => k + (a.preds || []).filter(x => (x.lag || 0) < 0).length, 0);
    const excDays = (m.calendars || []).reduce((k, cal) => k + (cal.exceptionsCount || cal.exceptionDays || 0), 0);
    const reasons = [
      ...Object.entries(constraintsBy).map(([t, k]) => ['constraint ' + t, k]),
      ['progressed (actuals)', m.actuals ? Object.keys(m.actuals).length : 0],
      ['calendar exception days', excDays],
      ['leads (negative lags)', leads],
      ['rows skipped', Array.isArray(m.skipped) ? m.skipped.length : 0],
      ['links dropped', m.tasks ? (m.tasks.unresolvedLinks || 0) + (m.tasks.externalLinks || 0) : 0],
    ].filter(([, k]) => k > 0);
    const val = {
      label, n, srcMk, ourMk, mkDelta: ourMk - srcMk,
      pct1: n ? Math.round(1000 * w1 / n) / 10 : 0, pct3: n ? Math.round(1000 * w3 / n) / 10 : 0, meanAbs: n ? Math.round(10 * sumAbs / n) / 10 : 0,
      top, reasons,
    };
    this._parityCache = { key, val };
    return val;
  },
};
