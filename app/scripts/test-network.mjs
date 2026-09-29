// test:network — the logic network models (F22, Hub T-43-07): AOA dummy count, lead and lag styling,
// loop detection and the 5,000-activity layout time.
import * as E from '../src/engine/engine.js';
import { aon, aoa, findLoop, loadNetView, saveNetView, svgFile, NET_VIEW_KEY, traceSet, findAct, zoomStep, fitZoom, WINDOW_AT, boxInView, criticalOnly } from '../src/analysis/timecost/network.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mk = (rows) => ({ key: 't', name: 't', unit: 'd', horizon: 40000, defaultCal: 'C', dataDate: 0, resources: [],
  calendars: { C: E.makeCalendar('C', 'C', [1, 1, 1, 1, 1, 1, 1], 0, 40000) },
  activities: rows.map(([id, dur, preds]) => ({ id, name: id, dur, cal: 'C', req: {}, preds: preds.map(p => (typeof p === 'string' ? { id: p, type: 'FS', lag: 0 } : p)) })) });
const solve = (p) => E.solveCPM(p);

console.log('dummy count');
{
  const classic = mk([['S', 0, []], ['A', 2, ['S']], ['B', 2, ['S']], ['C', 2, ['A', 'B']], ['D', 2, ['A']], ['E', 0, ['C', 'D']]]);
  const g = aoa(classic, solve(classic));
  ok(g.arrows.length === 6 && g.dummies.length === 2, `classic case (C after A+B, D after A): 6 arrows, ${g.dummies.length} dummies (A→C and the parallel split)`);
  const chain = mk([['A', 1, []], ['B', 1, ['A']], ['C', 1, ['B']]]);
  ok(aoa(chain, solve(chain)).dummies.length === 0, 'a plain chain needs no dummy');
  const par = mk([['S', 0, []], ['A', 3, ['S']], ['B', 3, ['S']], ['E', 0, ['A', 'B']]]);
  const gp = aoa(par, solve(par));
  ok(gp.dummies.length === 1 && new Set(gp.arrows.map(a => a.from + '>' + a.to)).size === 4, 'two parallel arrows: one dummy splits them');
}

console.log('leads and lags');
{
  const p = mk([['A', 5, []], ['B', 4, [{ id: 'A', type: 'FS', lag: -2 }]], ['C', 3, [{ id: 'B', type: 'SS', lag: 1 }]], ['D', 0, ['C']]]);
  const r = solve(p), n = aon(p, r), g = aoa(p, r);
  const lead = n.links.find(l => l.from === 'A' && l.to === 'B');
  ok(lead && lead.lag === -2 && lead.type === 'FS', 'AON keeps the lead on its link (drawn dashed when lag < 0)');
  ok(g.dummies.some(d => d.label === 'FS-2') && g.dummies.some(d => d.label === 'SS+1'), 'AOA: the lead and the SS lag stay as labelled (dashed) dummies: ' + g.dummies.map(d => d.label || '·').join(' '));
  ok(r.S.B === 3, 'the lead starts B 2 days before A finishes');
}

console.log('WBS bands (T-43-02)');
{
  const p = mk([['A', 2, []], ['B', 3, ['A']], ['C', 2, ['A']], ['D', 1, ['B', 'C']]]);
  Object.assign(p.activities[0], { wbs: 'W1' }); Object.assign(p.activities[1], { wbs: 'W2' }); Object.assign(p.activities[2], { wbs: 'W1' }); Object.assign(p.activities[3], { wbs: 'W2' });
  const r = solve(p), g = aon(p, r, null, 0, true), lane = Object.fromEntries(g.nodes.map(n => [n.id, n.lane]));
  const b1 = g.bands.find(b => b.wbs === 'W1'), b2 = g.bands.find(b => b.wbs === 'W2');
  const inside = (id, b) => lane[id] >= b.lane0 && lane[id] < b.lane0 + b.lanes;
  ok(g.bands.length === 2 && inside('A', b1) && inside('C', b1) && inside('B', b2) && inside('D', b2) && b2.lane0 === b1.lane0 + b1.lanes, 'each WBS code owns a contiguous block of lanes, in start order');
  ok(aon(p, r).bands.length === 0 && g.links.length === aon(p, r).links.length, 'bands off: no bands, same links');
  const src = (await import('fs')).readFileSync(new URL('../src/views/analysis/timecost/Network.jsx', import.meta.url), 'utf8');
  ok(/data-testid="tc-wbs-bands"/.test(src) && /data-testid="tc-date-scale"/.test(src) && /data-testid="tc-net-wbs"/.test(src), 'Network tab draws WBS bands, a date scale strip and a WBS toggle');
}

console.log('zoom, Fit, search and Trace (T-43-04)');
{
  const p = mk([['A', 2, []], ['B', 3, ['A']], ['C', 2, ['A']], ['D', 1, ['B']], ['E', 1, []]]);
  p.activities[2].name = 'Pour slab';
  ok([...traceSet(p, 'B')].sort().join() === 'A,B,D', 'Trace from B: its ancestors and descendants only');
  ok(traceSet(p, 'E').size === 1, 'Trace of an unlinked activity is itself');
  ok(findAct(p.activities, 'b').id === 'B' && findAct(p.activities, 'slab').id === 'C' && findAct(p.activities, 'zzz') === null && findAct(p.activities, ' ') === null, 'search: exact ID, then ID or name text; no hit gives null');
  ok(zoomStep(1, 1) === 1.25 && zoomStep(1, -1) === 0.8 && zoomStep(4, 1) === 4 && zoomStep(0.25, -1) === 0.25, 'zoom steps stay between 25% and 400%');
  ok(fitZoom(1040, 100, 20) === 0.5 && fitZoom(100000, 10, 20) === 4, 'Fit shows the whole span in the box width');
  const src = (await import('fs')).readFileSync(new URL('../src/views/analysis/timecost/Network.jsx', import.meta.url), 'utf8');
  ok(['tc-net-search', 'tc-zoom-in', 'tc-zoom-out', 'tc-zoom-fit', 'tc-net-trace'].every(id => src.includes('data-testid="' + id + '"')) && /netZoom/.test(src), 'Network toolbar has search, zoom −/+, Fit and Trace; zoom kept in the shared view state');
}

console.log('windowed rendering and critical-only (T-43-10)');
{
  const view = { l: 1000, t: 0, w: 800, h: 400 };
  ok(boxInView(1100, 1200, 50, 60, view) && boxInView(700, 850, 50, 50, view) && !boxInView(0, 500, 50, 60, view) && !boxInView(1100, 1200, 900, 950, view), 'only boxes touching the window (200 px margin) are drawn');
  ok(boxInView(0, 5000, 10, 10, view), 'a long link crossing the window is drawn');
  const p = mk([['A', 2, []], ['B', 3, ['A']], ['C', 1, ['A']], ['D', 1, ['B', 'C']]]);
  const r = solve(p), crit = new Set(p.activities.filter(a => r.TF[a.id] <= 0).map(a => a.id)), c = criticalOnly(p, crit);
  ok(c.activities.map(a => a.id).join() === 'A,B,D' && c.activities[2].preds.map(q => q.id).join() === 'B' && p.activities.length === 4, 'critical-only keeps the critical chain and its links, project untouched');
  const big = [];
  for (let i = 0; i < 2000; i++) big.push(['X' + i, 1 + (i % 5), i && i % 7 ? ['X' + (i - 1)] : []]);
  const bp = mk(big), br = solve(bp), g = aon(bp, br, null, 2), LANE = 44, PX = 12;
  const drawn = g.nodes.filter(n => boxInView(20 + n.x0 * PX, 20 + n.x1 * PX, 28 + n.lane * LANE, 28 + n.lane * LANE + 20, { l: 0, t: 0, w: 1400, h: 700 })).length;
  ok(g.nodes.length > WINDOW_AT && drawn < g.nodes.length / 4, 'a 2,000-activity drawing draws ' + drawn + ' nodes in a 1400×700 window');
  const src = (await import('fs')).readFileSync(new URL('../src/views/analysis/timecost/Network.jsx', import.meta.url), 'utf8');
  ok(/data-testid="tc-net-crit"/.test(src) && /onScroll=\{readView\}/.test(src) && /flushSync\(\(\) => setFull\(true\)\)/.test(src), 'Network tab: critical-only toggle, scroll-driven window, export draws everything');
}

console.log('loop detection');
{
  const loop = mk([['S', 0, []], ['A', 2, ['S', 'C']], ['B', 2, ['A']], ['C', 2, ['B']], ['D', 1, ['S']]]);
  const L = findLoop(loop);
  ok(L && L.length === 3 && ['A', 'B', 'C'].every(x => L.includes(x)) && !L.includes('D') && !L.includes('S'), 'names exactly the activities in the loop: ' + (L || []).join(' → '));
  ok(!solve(loop).ok, 'the engine refuses the looped schedule (the view shows the banner instead)');
  ok(findLoop(mk([['A', 1, []], ['B', 1, ['A']]])) === null, 'no loop → null');
  ok(JSON.stringify(findLoop(mk([['A', 1, ['A']]]))) === '["A"]', 'a self-link is a loop of one');
}

console.log('export and remembered view (T-43-11)');
{
  const mem = new Map(), st = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  ok(loadNetView('p1', st).mode === 'aon', 'default view is AON');
  ok(saveNetView('p1', { mode: 'aoa' }, st) && loadNetView('p1', st).mode === 'aoa' && loadNetView('p2', st).mode === 'aon', 'AOA remembered for project p1 only');
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  ok(loadNetView('p1', blocked).mode === 'aon' && saveNetView('p1', { mode: 'aoa' }, blocked) === false, 'blocked storage falls back to defaults');
  mem.set(NET_VIEW_KEY, '{bad'); ok(loadNetView('p1', st).mode === 'aon', 'unreadable storage falls back to defaults');
  const f = svgFile('<svg width="10" height="10"><g/></svg>');
  ok(f.startsWith('<?xml') && /<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="10"/.test(f) && /<rect width="100%" height="100%" fill="#FFFFFF"\/><g\/>/.test(f), 'SVG export is a standalone file with xmlns and a white page');
  ok(svgFile('<svg xmlns="http://www.w3.org/2000/svg"><g/></svg>').split('xmlns=').length === 2, 'xmlns is not doubled');
}

console.log('5,000-activity layout time');
{
  const N = 5000, rows = Array.from({ length: N }, (_, i) => ['A' + i, 1 + (i % 5), i ? ['A' + Math.floor((i - 1) / 2)] : []]);
  const big = mk(rows), r = solve(big);
  let t0 = performance.now(); const n = aon(big, r, null, 0); const tAon = performance.now() - t0;
  t0 = performance.now(); const g = aoa(big, r); const tAoa = performance.now() - t0;
  t0 = performance.now(); const L = findLoop(big); const tLoop = performance.now() - t0;
  ok(r.ok && n.nodes.length === N && g.arrows.length === N && L === null, '5,000 activities laid out in both modes, no loop');
  ok(tAon < 5000 && tAoa < 5000 && tLoop < 1000, `AON ${Math.round(tAon)} ms, AOA ${Math.round(tAoa)} ms, loop check ${Math.round(tLoop)} ms (each < 5 s)`);
}

console.log(fails ? `\ntest:network: ${fails} failed` : '\ntest:network: all passed');
process.exit(fails ? 1 : 0);
