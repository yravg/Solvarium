// QA recording preload: wraps playwright so every browser context records a video and a trace.
// Usage: PW_QA_OUT=<dir> PW_QA_SUITE=<name> node --import ./scripts/qa-record-preload.mjs scripts/test-<x>-ui.mjs
// Videos: <OUT>/video/<suite>/*.webm   Traces: <OUT>/trace/<suite>[-n].zip   (suites stay untouched)
import { mkdirSync } from 'fs';
import { join } from 'path';
import pw from 'playwright';

const OUT = process.env.PW_QA_OUT || join(process.cwd(), 'qa-artifacts');
const SUITE = process.env.PW_QA_SUITE || (process.argv[1] || 'suite').replace(/\\/g, '/').split('/').pop().replace(/\.mjs$/, '');
const videoDir = join(OUT, 'video', SUITE), traceDir = join(OUT, 'trace');
mkdirSync(videoDir, { recursive: true }); mkdirSync(traceDir, { recursive: true });
let n = 0;

function wrapContext(ctx) {
  const idx = n++;
  const tracePath = join(traceDir, SUITE + (idx ? '-' + idx : '') + '.zip');
  const started = ctx.tracing.start({ screenshots: true, snapshots: process.env.PW_QA_SNAPSHOTS !== '0', sources: false }).catch(() => {});
  const close = ctx.close.bind(ctx);
  let closed = false;
  ctx.close = async (...a) => {
    if (closed) return; closed = true;
    await started; await ctx.tracing.stop({ path: tracePath }).catch(() => {});
    return close(...a);
  };
  ctx.on('close', () => { closed = true; });
  return ctx;
}

function wrapBrowser(browser) {
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (opts = {}) => wrapContext(await newContext({ recordVideo: { dir: videoDir, size: opts.viewport || { width: 1280, height: 720 } }, ...opts }));
  const close = browser.close.bind(browser);
  browser.close = async (...a) => { for (const c of browser.contexts()) await c.close().catch(() => {}); return close(...a); };
  return browser;
}

// Playwright's BrowserType is a class instance; patch the prototype so `import { chromium }` bindings see it.
for (const bt of [pw.chromium, pw.firefox, pw.webkit]) {
  const proto = Object.getPrototypeOf(bt);
  if (proto.__qaWrapped) continue;
  proto.__qaWrapped = true;
  const launch = proto.launch;
  proto.launch = async function (...a) { return wrapBrowser(await launch.apply(this, a)); };
  const lpc = proto.launchPersistentContext;
  proto.launchPersistentContext = async function (dir, opts = {}) { return wrapContext(await lpc.call(this, dir, { recordVideo: { dir: videoDir }, ...opts })); };
}
