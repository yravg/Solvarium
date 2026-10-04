// Where the memory goes when a large synthetic schedule opens in the main Gantt (pl4-gantt, GNT-017 / IMP-007 / NFR-001).
// NOT part of any suite: it needs a dev server, a headless Chromium and several GB of memory. One memory-heavy run at a time.
// Usage: npx vite --port 33142 & UI_URL=http://localhost:33142 N=100000 node scripts/measure-pl4-gantt-mem.mjs
//   N=150000,300000,1000000  sizes, each in a fresh page (a crash of one size does not stop the next report line)
//   PROFILE=1                sampling heap profile of the open: top functions by allocated bytes (garbage included)
//   LIVE=1                   with PROFILE=1: only the objects still alive after the open (what the heap keeps), not the garbage
//   CPU=1                    CPU profile of the open, the scroll, each selection and each edit: top functions by own time
//   TIMEOUT=600              seconds one size may take (default 600): a blocked or crashed page ends as a FAILED line, the next size still runs
//   IDLE=60                  seconds the page then sits untouched; a tab that dies while idle is reported
//   WHO=solveCPM             with CPU=1: the call paths that reach that function
import { chromium } from 'playwright';
import { withDeadline } from './lib-deadline.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33142';
const SIZES = (process.env.N || '100000').split(',').map(Number);
const PROFILE = !!process.env.PROFILE, LIVE = !!process.env.LIVE, CPU = !!process.env.CPU;
const LIMIT = (+process.env.TIMEOUT || 600) * 1000, IDLE = +process.env.IDLE || 0;
const MB = (b) => (b / 1048576).toFixed(0) + ' MB';
const browser = await chromium.launch({ args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] });
let fails = 0;
for (const N of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  await ctx.routeWebSocket(/.*/, () => {});
  const pg = await ctx.newPage();
  let crashed = false; pg.on('crash', () => { crashed = true; });
  const errors = []; pg.on('pageerror', e => errors.push(e.message.slice(0, 160)));
  pg.on('console', m => { if (m.text().startsWith('[mem]')) console.log('    ' + m.text()); }); // streamed: a crashed tab still shows how far it got
  try { await withDeadline((async () => {
    await pg.goto(BASE + '/ws-harness.html?f=none');
    await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
    await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; });
    const cdp = await ctx.newCDPSession(pg);
    const heap = () => pg.evaluate(() => { if (window.gc) window.gc(); return performance.memory.usedJSHeapSize; });
    const h0 = await heap();
    if (PROFILE) await cdp.send('HeapProfiler.startSampling', { samplingInterval: 65536, includeObjectsCollectedByMajorGC: !LIVE, includeObjectsCollectedByMinorGC: !LIVE });
    if (CPU) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start'); }
    const r = await pg.evaluate(async (N) => {
      const app = window.__wsApp, P = JSON.parse(JSON.stringify({ ...app.project, calendars: undefined })), cal = app.project.calendars, acts = [];
      for (let c = 0; acts.length < N; c++) for (const a of P.activities) if (acts.length < N) acts.push({ ...a, id: c + '-' + a.id, preds: a.preds.map(p => ({ ...p, id: c + '-' + p.id })) });
      const mark = {}, t0 = performance.now(), stamp = (k) => { mark[k] = [Math.round(performance.now() - t0), performance.memory.usedJSHeapSize]; console.log('[mem] ' + k + ' ' + mark[k][0] + ' ms heap ' + Math.round(mark[k][1] / 1048576) + ' MB'); };
      app.setCustom('PRJ', 'Synthetic ' + N, { ...P, calendars: cal, name: 'Synthetic ' + N, activities: acts }, {});
      stamp('built');
      app.initDataset('custom', false); stamp('initDataset');
      app.setState({ tab: 'gantt' });
      await new Promise(res => { const tick = () => (document.querySelector('[data-testid=gantt-scroll] [data-rowkey]') && app.project.activities.length === N ? requestAnimationFrame(() => res()) : setTimeout(tick, 20)); tick(); });
      stamp('drawn');
      return { mark, limit: performance.memory.jsHeapSizeLimit };
    }, N);
    const cpuTop = async (what) => {
      const { profile } = await cdp.send('Profiler.stop'), by = new Map(), dt = profile.timeDeltas, idx = new Map(profile.nodes.map(n => [n.id, n]));
      let total = 0;
      profile.samples.forEach((id, i) => { const f = idx.get(id).callFrame, key = (f.functionName || '(anonymous)') + '  ' + f.url.replace(/^.*\/src\//, 'src/').replace(/\?.*$/, '') + ':' + (f.lineNumber + 1); by.set(key, (by.get(key) || 0) + dt[i]); total += dt[i]; });
      console.log('    CPU during the ' + what + ': ' + Math.round(total / 1000) + ' ms; top functions by own time:');
      [...by].sort((a, b) => b[1] - a[1]).slice(0, +process.env.TOP || 25).forEach(([k, t]) => console.log('    ' + String(Math.round(t / 1000)).padStart(7) + ' ms  ' + (100 * t / total).toFixed(1).padStart(5) + ' %  ' + k));
      if (process.env.WHO) { // WHO=solveCPM: the callers of the samples in that function (own time per call path, innermost first)
        const up = new Map(); profile.nodes.forEach(n => (n.children || []).forEach(c => up.set(c, n.id)));
        const paths = new Map();
        profile.samples.forEach((id, i) => { if (idx.get(id).callFrame.functionName !== process.env.WHO) return; const path = []; for (let x = up.get(id); x != null && path.length < 7; x = up.get(x)) path.push(idx.get(x).callFrame.functionName || '(anonymous)'); const k = path.join(' < '); paths.set(k, (paths.get(k) || 0) + dt[i]); });
        [...paths].sort((a, b) => b[1] - a[1]).slice(0, 5).forEach(([k, t]) => console.log('      ' + process.env.WHO + ' ' + Math.round(t / 1000) + ' ms < ' + k));
      }
    };
    if (CPU) await cpuTop('open');
    const h1 = await heap();
    console.log(N.toLocaleString('en-GB') + ' activities: open ' + r.mark.drawn[0] + ' ms; heap before ' + MB(h0) + ', after the open and a GC ' + MB(h1) + ' (' + Math.round((h1 - h0) / N) + ' B per activity kept); limit ' + MB(r.limit));
    if (CPU) await cdp.send('Profiler.start');
    // top to bottom in 60 steps, one per frame (as scripts/test-pl3-gantt-ui.mjs): frame times, the rows in the DOM, the heap the scroll leaves
    const sc = await pg.evaluate(async () => {
      const el = document.querySelector('[data-testid=gantt-scroll]'), max = el.scrollHeight - el.clientHeight, dts = [];
      let last = performance.now(), maxRows = 0;
      for (let i = 1; i <= 60; i++) {
        el.scrollTop = i === 60 ? el.scrollHeight : (max * i) / 60;
        await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
        const now = performance.now(); dts.push((now - last) / 2); last = now;
        maxRows = Math.max(maxRows, el.querySelectorAll('[data-rowkey]').length);
      }
      const at = dts.indexOf(Math.max(...dts)) + 1; dts.sort((a, b) => a - b);
      return { median: dts[30], p95: dts[56], worst: dts[59], second: dts[58], at, maxRows, lastKey: [...el.querySelectorAll('[data-rowkey]')].pop().dataset.rowkey, gap: el.scrollHeight - el.clientHeight - el.scrollTop, h: el.scrollHeight };
    });
    console.log('    scroll top to bottom (' + sc.h.toLocaleString('en-GB') + ' px): frame median ' + sc.median.toFixed(1) + ' ms, p95 ' + sc.p95.toFixed(1) + ' ms, worst ' + sc.worst.toFixed(1) + ' ms (step ' + sc.at + ' of 60, the next worst ' + sc.second.toFixed(1) + ' ms); at most ' + sc.maxRows + ' rows in the DOM; last row ' + sc.lastKey + (sc.gap > 2 ? ' (' + sc.gap + ' px short of the end)' : '') + '; heap after the scroll and a GC ' + MB(await heap()));
    if (CPU) await cpuTop('scroll');
    if (sc.gap > 2 || sc.maxRows > 120) fails++;
    // IMP-007: a selection, then one duration edit through the Gantt's own commit (cell editor path, CPM included), on the last row.
    // ms = until the frame that shows it; block = the longest gap between two frames while it ran (what the user feels as a frozen page)
    const op = (kind) => pg.evaluate(async (kind) => {
      const app = window.__wsApp, id = [...document.querySelectorAll('[data-testid=gantt-scroll] [data-rowkey]')].pop().dataset.rowkey;
      const frame = () => new Promise(res => requestAnimationFrame(res));
      let on = true, last = performance.now(), block = 0;
      const loop = (t) => { block = Math.max(block, t - last); last = t; if (on) requestAnimationFrame(loop); };
      requestAnimationFrame(loop); await frame();
      const t0 = performance.now(), cpm = app.baseline;
      let call = 0, note = '';
      if (kind === 'select') { app.setState({ selection: null }); await frame(); app.setState({ selection: id }); }
      else {
        const a = app.project.activities.findLast(x => x.dur > 0 && x.kind !== 'LOE'); // a milestone has no duration to edit
        const api = app.gtEditApi({ p: app.project, cpm, dd: app.displayData(), ppd: 1, fvs: null, gs: { tipFields: [], spiderCols: [], reserveCols: [] } });
        const r = await api.commitCell(a.id, 'dur', String(a.dur + 3));
        call = performance.now() - t0; note = r && r.committed ? '' : ' NOT COMMITTED ' + JSON.stringify(r && (r.text || r.reason));
        while (!note && app.baseline === cpm && performance.now() - t0 < 300000) await frame(); // the CPM of a large schedule comes back from the worker
      }
      await frame(); await frame();
      const ms = performance.now() - t0; on = false;
      return { ms, block, call, note };
    }, kind);
    for (const kind of ['select', 'select', 'edit', 'edit', 'select']) {
      if (CPU) await cdp.send('Profiler.start');
      const o = await op(kind);
      console.log('    ' + kind + ': ' + Math.round(o.ms) + ' ms to the frame that shows it, longest frame gap ' + Math.round(o.block) + ' ms' + (kind === 'edit' ? ', commit call returned after ' + Math.round(o.call) + ' ms' : '') + o.note);
      if (o.note) fails++;
      if (CPU) await cpuTop(kind);
    }
    for (let t = 5; t <= IDLE; t += 5) { // untouched: does the tab live, and what does it hold
      await new Promise(r => setTimeout(r, 5000));
      const h = await withDeadline(pg.evaluate(() => performance.memory.usedJSHeapSize), 30000, 'idle ping at ' + t + ' s');
      if (t % 30 === 0 || t === IDLE) console.log('    idle ' + t + ' s: heap ' + MB(h));
    }
    if (PROFILE) {
      const { profile } = await cdp.send('HeapProfiler.stopSampling');
      const by = new Map(); let total = 0;
      const walk = (n) => { const f = n.callFrame, key = (f.functionName || '(anonymous)') + '  ' + f.url.replace(/^.*\/src\//, 'src/').replace(/\?.*$/, '') + ':' + (f.lineNumber + 1); by.set(key, (by.get(key) || 0) + n.selfSize); total += n.selfSize; (n.children || []).forEach(walk); };
      walk(profile.head);
      console.log('    ' + (LIVE ? 'alive after the open: ' : 'allocated during the open (garbage included): ') + MB(total) + '; top functions by own allocation:');
      [...by].sort((a, b) => b[1] - a[1]).slice(0, +process.env.TOP || 25).forEach(([k, b]) => console.log('    ' + MB(b).padStart(8) + '  ' + (100 * b / total).toFixed(1).padStart(5) + ' %  ' + k));
    }
  })(), LIMIT, N.toLocaleString('en-GB') + ' activities'); } catch (e) {
    fails++;
    console.log(N.toLocaleString('en-GB') + ' activities: FAILED' + (crashed ? ' (the tab crashed: out of memory)' : '') + ' ' + String(e.message).split('\n')[0].slice(0, 200) + (errors.length ? ' | page: ' + errors.slice(0, 2).join(' | ') : ''));
  }
  await Promise.race([ctx.close().catch(() => {}), new Promise(r => setTimeout(r, 10000))]); // a hung renderer is left to browser.close
}
await Promise.race([browser.close().catch(() => {}), new Promise(r => setTimeout(r, 10000))]);
process.exit(fails ? 1 : 0);
