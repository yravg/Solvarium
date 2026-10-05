// UX-02 (Hub T-08-11): the header "Level now" behaves like the ribbon Level: the plan and the KPIs are final at once, the placement
// replay is opt-in (the Simulate tab, or "Replay" on the toast), and while a replay runs the KPIs read the final plan, not the
// partly placed one (the review saw "DURATION 0wd", "vs CPM -93wd" for 90 s).
// Usage: node scripts/test-level-now.mjs
import { readFileSync } from 'node:fs';
import { loadKit } from './agent-harness.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

const K = await loadKit();
const fresh = () => { const a = K.makeApp(K.E.buildConstruction()); a.snapUndo = function () { this._undo = { before: this.span(this.curSchedule()) }; }; a.startLoop = () => {}; a.unit = () => 'wd'; return a; };

console.log('== header Level now = the ribbon fast path');
const app = src('App.jsx');
ok(/onLevel: \(\) => this\.levelAsync\(st\.tab === 'sim'\)/.test(app), 'the header button levels without the replay outside Simulate (levelAsync(st.tab === \'sim\'))');
ok(app.includes("action: act('level', tr('ws.kpi.level_now'), () => (this.spiderOn() ? this.spiderLevelRun({}) : this.runLevel(st.tab === 'sim')))"), 'the KPI next-step button keeps the same rule');
{
  const a = fresh(); a.levelAsync(false);
  ok(a.leveled && a.leveled.ok !== false && a.state.anim.phase === 'idle' && a.state.anim.cursor === a.levelEvents.length, 'levelled at once: phase idle, every placement shown');
  ok(a._toastReplay === true, 'the toast offers the replay');
}

console.log('== replay is opt-in and shows final KPIs');
{
  const a = fresh(); a.runLevel(false);
  const final = a.leveled;
  ok(typeof a.levelReplay === 'function', 'levelReplay exists');
  a.levelReplay();
  ok(a.state.anim.phase === 'placing' && a.state.anim.cursor === 0 && a.state.display === 'airl', 'Replay starts the placement animation from the first activity');
  a.state.anim = { ...a.state.anim, cursor: 3 };
  const dd = a.displayData();
  ok(dd.kind === 'placing' && dd.makespan < final.makespan, 'the Gantt still draws the partial placement (' + dd.makespan + ' of ' + final.makespan + ' d)');
  const kd = a.kpiView(dd);
  ok(kd.makespan === final.makespan && kd.res === final && kd.kind === 'airl', 'kpiView reads the final plan during the replay (makespan ' + kd.makespan + ')');
  ok(kd.overloads === final.overloads && kd.usage === final.usage, 'overloads and usage are the final ones');
  ok(a.kpiView(a.displayData()) !== null, 'kpiView passes other displays through');
  a.state.anim = { ...a.state.anim, cursor: a.levelEvents.length, phase: 'idle', playing: false };
  const d2 = a.displayData();
  ok(a.kpiView(d2) === d2, 'outside a replay kpiView returns the display as it is');
  ok(/const kd = this\.kpiView\(dd\)/.test(app) && /E\.computeCosts\(p, kd\.res \|\| this\.baseline\)/.test(app), 'App reads the KPI strip from kpiView');
}
{
  const a = fresh(); a.runLevel(true);
  ok(a._toastReplay !== true, 'an animated level (Simulate) does not offer a second replay');
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
