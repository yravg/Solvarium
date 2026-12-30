// Exploratory QA walker (not a CI suite, no assertions): opens every workspace window (F01..F90, U01..U06) in the dev harness on three project
// states (demo, imported Spider project, empty project) and reports console errors, page errors, hangs (> LOAD_MS), blank windows, raw i18n keys,
// "undefined" / "NaN" / "[object Object]" in the visible text, and basic accessibility gaps (button / input / image without a name).
// Usage: dev server up (node node_modules/vite/bin/vite.js --port 33944), UI_URL=http://localhost:33944 node scripts/qa-walk-ui.mjs [demo|spider|empty] [F01,F02,...]
import { chromium } from 'playwright';
import { readdirSync, writeFileSync } from 'node:fs';
import { build, act, link } from './spider-synth.mjs';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const MODE = process.argv[2] || 'demo';
const ONLY = (process.argv[3] || '').split(',').filter(Boolean);
const LOAD_MS = +(process.env.LOAD_MS || 15000);
const ids = readdirSync(new URL('../src/workspace/features/', import.meta.url)).map(f => f.replace(/\.(js|ts)$/, '')).filter(f => /^[FU]\d\d$/.test(f)).filter(f => !ONLY.length || ONLY.includes(f));

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
let errors = [];
pg.on('pageerror', e => errors.push('pageerror: ' + e.message.slice(0, 240)));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION|favicon/i.test(m.text())) errors.push('console: ' + m.text().slice(0, 240)); });

const spiderFile = () => build({
  acts: [act('S', 0, { Name: 'Notice to proceed' }), act('A', 16, { Name: 'Bulk excavation' }), act('B', 8, { Name: 'Site clearing' }), act('C', 8, { Name: 'Piling works' }), act('D', 24, { Name: 'Foundations' })],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'C'), link('C', 'D')],
  over: { resources: [{ Code: 'R1', Name: 'Crew 1', Number: '1', Calen: 'CAL' }], assigns: [{ OperCode: 'A', ResCode: 'R1', Number: '1', Load: '100' }, { OperCode: 'B', ResCode: 'R1', Number: '1', Load: '100' }] },
});

// get the app into the wanted project state (it is stored, so every later harness load comes back with it)
await pg.goto(BASE + '/ws-harness.html?f=F01');
await pg.waitForSelector('[data-ws-harness="F01"]', { timeout: 60000 });
if (MODE === 'spider') {
  await pg.evaluate(() => { const el = document.querySelector('[data-ws-harness]'); if (el) el.style.display = 'none'; });
  await openTab(pg, 'Projects');
  await pg.setInputFiles('[data-testid="project-import-input"]', { name: 'qa.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(spiderFile())) });
  await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]', { timeout: 30000 });
  if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
  await pg.waitForTimeout(500);
} else if (MODE === 'empty') {
  await pg.evaluate(() => window.__wsApp.initDataset('custom', false));
  await pg.waitForTimeout(500);
} else {
  await pg.evaluate(() => window.__wsApp.initDataset('construction', false));
  await pg.waitForFunction(() => window.__wsApp.project.key === 'construction');
  await pg.waitForTimeout(500);
}

const report = [];
for (const id of ids) {
  errors = [];
  const t0 = Date.now(), r = { id, mode: MODE, ms: 0, problems: [] };
  try {
    await pg.goto(BASE + '/ws-harness.html?f=' + id, { timeout: LOAD_MS });
    await pg.waitForSelector('[data-ws-harness="' + id + '"]', { timeout: LOAD_MS });
    await pg.waitForFunction((i) => { const h = document.querySelector('[data-ws-harness="' + i + '"]'); return h && h.innerText.trim().length > 0 && !/^\s*Loading/i.test(h.innerText); }, id, { timeout: LOAD_MS }).catch(() => r.problems.push('window stayed blank or "Loading" for ' + LOAD_MS + ' ms'));
    await pg.waitForTimeout(500);
    const info = await pg.evaluate((i) => {
      const h = document.querySelector('[data-ws-harness="' + i + '"]'); if (!h) return null;
      const txt = h.innerText || '';
      const raw = [...new Set(txt.match(/\b(?:ws|hdr|gt|rb|app|ui|set|help|nav|proj|common|win|rpt|dlg)\.[a-z0-9_]+(?:\.[a-z0-9_]+)+\b/gi) || [])].slice(0, 6);
      const bad = [...new Set(txt.match(/\bundefined\b|\bNaN\b|\[object Object\]|\bInfinity\b/g) || [])];
      const name = (el) => (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || (el.innerText || '').trim() || el.getAttribute('alt') || '').trim();
      const noName = [...h.querySelectorAll('button, [role="button"]')].filter(b => !name(b) && !b.querySelector('svg title')).length;
      const noLabel = [...h.querySelectorAll('input:not([type=hidden]), select, textarea')].filter(el => !(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title') || el.getAttribute('placeholder') || (el.id && h.querySelector('label[for="' + el.id + '"]')) || el.closest('label'))).length;
      const noAlt = [...h.querySelectorAll('img')].filter(im => im.getAttribute('alt') == null).length;
      const boundary = /something went wrong|error boundary|failed to load|cannot read prop|is not a function/i.test(txt) ? txt.slice(0, 200).replace(/\s+/g, ' ') : '';
      return { len: txt.trim().length, raw, bad, noName, noLabel, noAlt, boundary, controls: h.querySelectorAll('button,input,select,textarea,table,svg,canvas').length };
    }, id);
    r.ms = Date.now() - t0;
    if (!info) r.problems.push('window not mounted');
    else {
      r.len = info.len; r.controls = info.controls;
      if (info.len < 15) r.problems.push('blank window (' + info.len + ' chars)');
      if (info.raw.length) r.problems.push('raw i18n key: ' + info.raw.join(', '));
      if (info.bad.length) r.problems.push('shows ' + info.bad.join(', '));
      if (info.boundary) r.problems.push('error text: ' + info.boundary);
      if (info.noName) r.problems.push(info.noName + ' button(s) without a name');
      if (info.noLabel) r.problems.push(info.noLabel + ' field(s) without a label');
      if (info.noAlt) r.problems.push(info.noAlt + ' img without alt');
    }
  } catch (e) { r.ms = Date.now() - t0; r.problems.push('load failed: ' + String(e.message).split('\n')[0]); }
  for (const e of [...new Set(errors)]) r.problems.push(e);
  report.push(r);
  console.log((r.problems.length ? '! ' : '  ') + id + ' ' + r.ms + ' ms' + (r.problems.length ? '  ' + r.problems.join(' | ') : ''));
}
writeFileSync(process.env.QA_OUT || `qa-walk-${MODE}.json`, JSON.stringify(report, null, 1));
console.log(`\n${report.filter(r => r.problems.length).length} of ${report.length} windows with findings (${MODE})`);
await browser.close();
