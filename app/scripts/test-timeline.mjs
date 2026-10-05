// Timeline layout self-tests (pure math, no DOM): node scripts/test-timeline.mjs
import { appSource } from './appSource.mjs';
import * as E from '../src/engine/engine.js';
import { layoutTimeline, barsOverlap, TL } from '../src/views/timelineLayout.js';

let fails = 0, n = 0;
const ok = (cond, msg) => { n++; if (!cond) { fails++; console.log('  FAIL ' + msg); } else console.log('  ok   ' + msg); };
const day0 = Date.UTC(2024, 6, 15);
const dayOf = t => new Date(day0 + t * 86400000);

function critSet(p, cpm) { const s = new Set(); for (const a of p.activities) if (cpm.TF[a.id] === 0) s.add(a.id); return s; }

function runFor(name, p, laneMode, linksOn, withLevel) {
  const cpm = E.solveCPM(p);
  const crit = critSet(p, cpm);
  let S = cpm.S, F = cpm.F, makespan = cpm.makespan, usage = cpm.usage, baseline = null;
  if (withLevel) {
    const order = p.activities.map(a => a.id).sort((x, y) => cpm.LS[x] - cpm.LS[y]);
    const lv = E.airl(p, order);
    S = lv.S; F = lv.F; makespan = lv.makespan; usage = lv.usage; baseline = { S: cpm.S, F: cpm.F };
  }
  const win = makespan + 7;
  const t0 = performance.now();
  const L = layoutTimeline({ activities: p.activities, resources: p.resources, S, F, crit, laneMode, ppd: 7, win, makespan, baseline, linksOn, usage, dayOf, zoom: 'week' });
  const ms = performance.now() - t0;
  console.log(`${name} · lane=${laneMode} links=${linksOn} leveled=${withLevel} · ${L.dims.nLanes} lanes, ${L.bars.length} bars, ${L.links.length} links, ${L.ghosts.length} ghosts · ${ms.toFixed(1)} ms`);
  ok(L.bars.length === p.activities.length, 'bar count == activity count');
  ok(barsOverlap(L.bars) === null, 'no overlapping bars inside a lane');
  ok(L.bars.every(b => b.h >= TL.MIN_H), 'min bar height');
  ok(L.bars.every(b => Math.abs(b.y - (TL.HEAD_H + b.s * 7)) < 0.11), 'bar top == start day × ppd');
  ok(L.lanes.every(ln => ln.w === TL.LANE_PAD * 2 + ln.nCols * TL.BAR_W + (ln.nCols - 1) * TL.COL_GAP), 'lane width = sub-columns × bar width');
  ok(L.bars.every(b => b.x >= TL.AXIS_W), 'bars right of the axis');
  ok(L.dims.makespanY === +(TL.HEAD_H + makespan * 7).toFixed(1), 'makespan line position');
  if (linksOn) { const nPred = p.activities.reduce((s, a) => s + (a.preds || []).length, 0); ok(L.links.length === nPred, 'one polyline per relationship'); }
  if (withLevel) ok(L.ghosts.length > 0, 'ghost bars when leveled differs from CPM');
  ok(L.ticks.length > 0 && L.ticks[0].day === 0, 'axis ticks start at day 0');
  ok(ms < 250, 'layout under 250 ms');
  return L;
}

console.log('== construction');
const con = E.buildConstruction ? E.buildConstruction() : E.buildDemo ? E.buildDemo() : null;
if (con) {
  const Lw = runFor('construction', con, 'wbs', true, false);
  ok(Lw.lanes.length === new Set(con.activities.map(a => a.wbs || 'Other')).size, 'one lane per WBS phase');
  const Lr = runFor('construction', con, 'res', true, true);
  ok(Lr.hists.length === con.resources.length, 'one histogram strip per resource');
  const Lc = runFor('construction', con, 'crit', false, false);
  ok(Lc.lanes.length === 2 && Lc.lanes[0].key === 'Critical', 'critical mode = 2 lanes');
  ok(Lc.lanes[0].count === [...critSet(con, E.solveCPM(con))].length, 'critical lane count == critical activities');
} else console.log('  (no construction builder exported; skipped)');

console.log('== j30');
runFor('j30', E.buildJ30(), 'res', true, true);
console.log('== j120');
const L120 = runFor('j120', E.buildJ120(), 'res', true, true);
runFor('j120', E.buildJ120(), 'crit', true, false);
ok(L120.dims.totalW > TL.AXIS_W, 'j120 total width');

// ---- static wiring checks: PlanLab timeline theme + Dashboard tab (JSX, so read as text)
import { readFileSync } from 'node:fs';
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
console.log('== views wiring');
const tv = src('views/TimelineView.jsx'), gt = src('views/GanttTab.jsx'), app = appSource(), dash = src('views/DashboardTab.jsx');
ok(/export const TL_THEMES = \{[\s\S]*airl:[\s\S]*planlab:/.test(tv), 'TimelineView exports airl + planlab themes');
ok(tv.includes("'#6D5DE7'") && tv.includes("'#E8636F'") && tv.includes('barFill: (b) => (b.isCrit'), 'planlab theme: violet blocks, red critical');
ok(!/fill="#(FBF7EE|F6F0E2|16261F|8A8264)"/.test(tv), 'no hard-coded chrome colours left in the timeline SVG');
ok(gt.includes('data-testid="tl-style"') && gt.includes('gtTlStyleChips') && gt.includes('data-testid="tl-legend"'), 'GanttTab: style chips + PlanLab legend strip');
ok(app.includes("gtTlTheme: gt.style || 'airl'") && app.includes("['planlab', 'PlanLab']"), 'App wires gt.style → gtTlTheme');
ok(app.includes("label: tr('ws.tab.' + k)") && /'ws\.tab\.dash': \['Dashboard'/.test(readFileSync(new URL('../src/i18n/ws/a11y.js', import.meta.url), 'utf8')) && app.includes('dashVals(st, dd') && app.includes('<DashboardTab v={v} />'), 'App: Dashboard tab + dashVals + render');
for (const id of ['dashboard', 'dash-health', 'dash-critical', 'dash-milestones', 'dash-float', 'dash-resources', 'dash-scenarios', 'dash-updates']) ok(dash.includes(`data-testid="${id}"`), 'DashboardTab panel ' + id);
ok(/floatHistogram\(p, (bl|floatTF)\)/.test(app) && app.includes('onRunChecks: this.runDcmaChecks'), 'dashboard uses DCMA float histogram + run checks');

console.log(`\n${n - fails}/${n} checks passed`);
process.exit(fails ? 1 : 0);
