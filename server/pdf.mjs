// Server-side PDF for reports (PRD Integration §4: "server-side PDF rendering, no client-side printing dependency, charts embedded as
// vector SVG"). POST /api/orgs/:org/reports/pdf { html, name? } renders the posted report page in headless Chromium (playwright) and
// answers application/pdf. The page's own @page rules (A4, margin boxes, repeated table heads) and its inline SVG charts are kept,
// so the PDF text and vectors are the same as the browser's print-to-PDF.
//
// Safety: the HTML is whatever the signed-in member posted, so it is rendered with JavaScript off and every request that is not a
// data: or about: URL aborted (no network, no file reads). A member of the organisation is required; a stranger gets 404.
//
// playwright is a devDependency. A host without it, or without a Chromium, answers 501 { code: 'pdf-unavailable' } and the app
// falls back to the browser's own print-to-PDF.
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { HttpError } from './auth.mjs';

export const PDF_MAX_HTML = 6 * 1024 * 1024;
export const PDF_TIMEOUT_MS = 28_000;
const MAX_PARALLEL = 2;

// Chromium to launch: SCHEDMATE_CHROMIUM, else playwright's own download, else a chromium in PLAYWRIGHT_BROWSERS_PATH or /opt/pw-browsers.
export function chromiumCandidates(env = process.env) {
  const out = [];
  if (env.SCHEDMATE_CHROMIUM) out.push(env.SCHEDMATE_CHROMIUM);
  out.push(undefined);
  for (const root of [env.PLAYWRIGHT_BROWSERS_PATH, '/opt/pw-browsers'].filter(Boolean)) {
    out.push(join(root, 'chromium'));
    try { for (const d of readdirSync(root).filter(x => /^chromium-\d+$/.test(x)).sort().reverse()) out.push(join(root, d, 'chrome-linux', 'chrome')); } catch { /* no such folder */ }
  }
  return [...new Set(out)].filter(p => p === undefined || existsSync(p));
}

const HERE = dirname(fileURLToPath(import.meta.url));
// playwright is a dev dependency of the app (app/node_modules); the server sits beside it, so look there when a plain import fails.
async function loadPlaywright() {
  try { return await import('playwright'); } catch { /* not resolvable from server/ */ }
  const req = createRequire(join(HERE, '..', 'app', 'package.json'));
  return import(pathToFileURL(req.resolve('playwright')).href);
}

// → a launched playwright browser, or throws Error with code 'pdf-unavailable'.
export async function launchChromium(env = process.env) {
  let chromium;
  try { const pw = await loadPlaywright(); chromium = pw.chromium || (pw.default && pw.default.chromium); if (!chromium) throw new Error('no chromium export'); } catch (e) { throw Object.assign(new Error('playwright is not installed'), { code: 'pdf-unavailable' }); }
  const root = typeof process.getuid === 'function' && process.getuid() === 0;
  let last = null;
  for (const executablePath of chromiumCandidates(env)) {
    try { return await chromium.launch({ ...(executablePath ? { executablePath } : {}), args: [...(root ? ['--no-sandbox'] : []), '--disable-dev-shm-usage'] }); } catch (e) { last = e; }
  }
  throw Object.assign(new Error('no Chromium could be started' + (last ? ': ' + String(last.message).split('\n')[0] : '')), { code: 'pdf-unavailable' });
}

// One shared browser, at most MAX_PARALLEL pages at a time. close() ends it (tests, shutdown).
export function createPdfRenderer({ launch = launchChromium, timeoutMs = PDF_TIMEOUT_MS, idleMs = 60_000 } = {}) {
  let browser = null, starting = null, active = 0, idle = null;
  const waiting = [];
  const get = async () => {
    if (browser && browser.isConnected()) return browser;
    if (!starting) starting = launch().then(b => { browser = b; b.on('disconnected', () => { if (browser === b) browser = null; }); return b; }).finally(() => { starting = null; });
    return starting;
  };
  const slot = () => new Promise(res => { if (active < MAX_PARALLEL) { active++; res(); } else waiting.push(res); });
  const free = () => { const n = waiting.shift(); if (n) n(); else active--; };
  return {
    async available() { try { await get(); return true; } catch { return false; } },
    // html → Buffer of the PDF
    async render(html, { landscape = false } = {}) {
      if (idle) { clearTimeout(idle); idle = null; }
      await slot();
      let ctx = null;
      try {
        const b = await get();
        ctx = await b.newContext({ javaScriptEnabled: false, viewport: { width: 1100, height: 1400 } });
        await ctx.route('**/*', r => (/^(data|about):/.test(r.request().url()) ? r.continue() : r.abort()));
        const page = await ctx.newPage();
        page.setDefaultTimeout(timeoutMs);
        await page.setContent(html, { waitUntil: 'load', timeout: timeoutMs });
        await page.emulateMedia({ media: 'print' });
        return await page.pdf({ preferCSSPageSize: true, printBackground: true, landscape, timeout: timeoutMs });
      } finally {
        if (ctx) await ctx.close().catch(() => {}); free();
        // an idle server does not keep a Chromium resident: it is closed after idleMs without a render and relaunched on the next one
        if (!active && !idle && idleMs > 0) { idle = setTimeout(() => { idle = null; if (!active) this.close(); }, idleMs); if (idle.unref) idle.unref(); }
      }
    },
    async close() { if (idle) { clearTimeout(idle); idle = null; } const b = browser; browser = null; if (b) await b.close().catch(() => {}); },
  };
}

const safeName = (n) => (String(n || 'report').replace(/\.(pdf|html?)$/i, '').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'report') + '.pdf';

// Routes for index.mjs, in its [method, pattern, handler, signedIn] shape. auth = createAuth() (roleIn); renderer is injectable for tests.
// The handler answers { file: { type, name, bytes } }, which index.mjs sends as a download.
export function pdfRoutes({ auth, renderer = createPdfRenderer(), onExport = null } = {}) {
  const route = ['POST', /^\/api\/orgs\/([\w-]+)\/reports\/pdf$/, async ({ user, m, body }) => {
    if (!(await auth.roleIn(user.id, m[1]))) throw new HttpError(404, 'Not found.'); // the tenant check: members only, never 403
    const html = body && body.html;
    if (typeof html !== 'string' || !html.trim()) throw new HttpError(400, 'Give the report page as html.');
    if (html.length > PDF_MAX_HTML) throw new HttpError(413, 'The report page is too large to render.');
    let bytes;
    try { bytes = await renderer.render(html, { landscape: !!body.landscape }); } catch (e) {
      if (e && e.code === 'pdf-unavailable') throw Object.assign(new HttpError(501, 'PDF rendering is not available on this server.'), { extra: { code: 'pdf-unavailable' } });
      console.error(e);
      throw new HttpError(500, 'The PDF could not be rendered.');
    }
    const name = safeName(body.name);
    if (onExport) { try { onExport({ user, org: m[1], name, bytes: bytes.length }); } catch { /* an audit hook never fails the export */ } }
    return { file: { type: 'application/pdf', name, bytes: Buffer.from(bytes) } };
  }, true];
  return Object.assign([route], { renderer });
}
