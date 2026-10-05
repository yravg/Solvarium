// Browser-side perf probes shared by journey.mjs (the slowness UI test) and prepare.mjs (the fixed load metric).
// Chrome via Playwright: web-vitals style PerformanceObservers (paint, LCP, long tasks, event timing) installed
// before the page's own scripts, plus CDP for CPU throttling, heap and the bytes of JS on the wire.
import { chromium } from 'playwright';

// Installed in every document before any app script runs.
const OBSERVERS = `(() => {
  const P = window.__perf = { lcp: 0, fcp: 0, lt: [], ev: [] };
  const on = (type, fn, o = {}) => { try { new PerformanceObserver(l => l.getEntries().forEach(fn)).observe({ type, buffered: true, ...o }); } catch (e) {} };
  on('paint', e => { if (e.name === 'first-contentful-paint') P.fcp = e.startTime; });
  on('largest-contentful-paint', e => { P.lcp = e.startTime; });
  on('longtask', e => P.lt.push([e.startTime, e.duration]));
  on('event', e => { if (e.interactionId) P.ev.push([e.startTime, e.duration, e.name]); }, { durationThreshold: 16 });
})();`;

export async function launch() { return chromium.launch({ args: ['--enable-precise-memory-info'] }); }

/** A context + page with the observers and a CDP session (throttle = CPU slowdown factor, 1 = none). */
export async function openPage(browser, { width = 1440, height = 900, throttle = 1, context = null } = {}) {
  const ctx = context || await browser.newContext({ viewport: { width, height } });
  const page = await ctx.newPage();
  await page.addInitScript(OBSERVERS);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Network.enable');
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  const net = { js: 0, all: 0, types: new Map() };
  cdp.on('Network.responseReceived', e => net.types.set(e.requestId, e.type));
  cdp.on('Network.loadingFinished', e => { net.all += e.encodedDataLength; if (net.types.get(e.requestId) === 'Script') net.js += e.encodedDataLength; });
  page.on('pageerror', e => (page.__errors = page.__errors || []).push(e.message));
  return { ctx, page, cdp, net };
}

/** Reset the long-task / event buffers before an interaction (time origin stays the navigation). */
export const mark = (page) => page.evaluate(() => { const P = window.__perf; P.lt = []; P.ev = []; return performance.now(); });

/** Long tasks and event timings since `t0` (page clock). TBT = sum(max(0, d - 50)). INP-ish = the longest interaction. */
export async function since(page, t0) {
  return page.evaluate((t0) => {
    const P = window.__perf, lt = P.lt.filter(x => x[0] >= t0 - 1), ev = P.ev.filter(x => x[0] >= t0 - 1);
    return { longTasks: lt.length, maxLongTask: Math.round(Math.max(0, ...lt.map(x => x[1]))), tbt: Math.round(lt.reduce((n, x) => n + Math.max(0, x[1] - 50), 0)), inp: Math.round(Math.max(0, ...ev.map(x => x[1]))), elapsed: Math.round(performance.now() - t0) };
  }, t0);
}

/** Wait until no long task has started for `quietMs` (or timeout). */
export async function settle(page, quietMs = 500, timeout = 60000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const last = await page.evaluate(() => { const lt = window.__perf.lt; const l = lt[lt.length - 1]; return { now: performance.now(), last: l ? l[0] + l[1] : 0 }; });
    if (last.now - last.last >= quietMs) return true;
    await page.waitForTimeout(100);
  }
  return false;
}

/** Load metrics of the current navigation. */
export async function loadMetrics(page, cdp, net) {
  const m = await page.evaluate(() => {
    const n = performance.getEntriesByType('navigation')[0] || {}, P = window.__perf;
    const fcp = P.fcp || 0, lt = P.lt;
    return { ttfb: Math.round(n.responseStart || 0), fcp: Math.round(fcp), lcp: Math.round(P.lcp || 0), domContentLoaded: Math.round(n.domContentLoadedEventEnd || 0),
      tbt: Math.round(lt.filter(x => x[0] >= fcp).reduce((s, x) => s + Math.max(0, x[1] - 50), 0)), longTasks: lt.length, maxLongTask: Math.round(Math.max(0, ...lt.map(x => x[1]))) };
  });
  const pm = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  return { ...m, heapMB: Math.round(pm.JSHeapUsedSize / 1048576 * 10) / 10, scriptMs: Math.round((pm.ScriptDuration || 0) * 1000), jsKB: Math.round(net.js / 1024), allKB: Math.round(net.all / 1024) };
}

/** Reach the App instance (class component) as window.__app. */
export async function grabApp(page, timeout = 60000) {
  await page.waitForFunction(() => {
    if (window.__app) return window.__app.state.ready;
    const root = document.getElementById('root'), k = root && Object.keys(root).find(x => x.startsWith('__reactContainer$'));
    const stack = k ? [root[k]] : [];
    for (let n = 0; stack.length && n < 20000; n++) {
      const f = stack.pop();
      if (f.stateNode && f.stateNode.agentSend && f.stateNode.wsOpen) { window.__app = f.stateNode; return f.stateNode.state.ready; }
      if (f.sibling) stack.push(f.sibling);
      if (f.child) stack.push(f.child);
    }
    return false;
  }, null, { timeout });
}

export const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
