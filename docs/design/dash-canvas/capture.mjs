// Captures the real Dashboard and Gantt screens of the Riverside demo from the dev server (:33033) for the Before views and the
// chrome slices. Design source, not part of the app. Usage: node capture.mjs [base]
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';
const HERE = new URL('.', import.meta.url);
const req = createRequire(new URL('../../../app/package.json', HERE));
const { chromium } = req('playwright');
const { openTab } = await import(pathToFileURL(fileURLToPath(new URL('../../../app/scripts/nav-lib.mjs', HERE))).href);
const BASE = process.argv[2] || 'http://localhost:33033';
const IMG = fileURLToPath(new URL('project/img/', HERE));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1528, height: 960 }, deviceScaleFactor: 1, colorScheme: 'light' });
const pg = await ctx.newPage();
const errs = []; pg.on('pageerror', e => errs.push(e.message));
await pg.goto(BASE + '#tab=projects'); await pg.waitForSelector('.gtop', { timeout: 60000 });
await openTab(pg, 'Projects');
await pg.click('[data-testid="catalog-card-DEMO-RIV"]');
await pg.click('button:text-is("Just open")');
await pg.waitForSelector('[data-testid="version-picker"]', { timeout: 60000 });
await openTab(pg, 'Dashboard'); await pg.waitForTimeout(2500);
await pg.screenshot({ path: IMG + 'b-dash.png' });
// chrome lines from the DOM: header bottom, left rail right edge, status bar top
const m = await pg.evaluate(() => { const r = (s) => { const e = document.querySelector(s); return e ? e.getBoundingClientRect().toJSON() : null; }; return { gtop: r('.gtop'), main: r('main') || r('.gmain'), status: r('.gstatus') || r('footer'), rail: r('.rail') || r('nav') }; });
console.log(JSON.stringify(m));
await pg.mouse.wheel(0, 900); await pg.waitForTimeout(800);
await pg.screenshot({ path: IMG + 'b-dash-2.png' });
await openTab(pg, 'Gantt'); await pg.waitForTimeout(2500);
await pg.screenshot({ path: IMG + 'b-gantt.png' });
console.log('errs', errs.slice(0, 3));
await b.close();
