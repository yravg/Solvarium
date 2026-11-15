#!/usr/bin/env node
// Real captures of the running Solvarium app for the social films, written to marketing/motion/materials/.
//
// ASSUMES the dev server is already running on http://localhost:33033 (this script never starts or stops it):
//   cd app && npm run dev
// Safer for captures (no local folder can ever be listed on the Projects screen):
//   cd app && SCHEDMATE_LIBRARY_DIR=<an empty folder> AIRL_P6_DIR=/nonexistent npm run dev
//
// Data: ONLY the built-in demo project "1km road #5" (opened with ./?demo, public/uploads/spider-demo) and the landing
// page's Riverside Depot sample (the engine's own sample). Never a client file, never AIRL_P6_DIR, never a local library.
// Every group opens a fresh browser profile (empty localStorage), so runs are repeatable.
//
// Usage (from marketing/motion/):
//   node tools/capture.mjs                 every group
//   node tools/capture.mjs gantt dcma      only these groups
//   node tools/capture.mjs --list          the groups and the files each writes
// Env: SOLV_URL (default http://localhost:33033), OUT (default: materials/ next to tools/).
// Needs: Playwright with Chromium (preinstalled; falls back to app/node_modules), ffmpeg with libx264 for the .mp4,
// ImageMagick `convert` (optional) to bring a PNG over 800 KB under it with a 256-colour palette.
// Stills: viewport 1440x900 at deviceScaleFactor 2, so a full-window PNG is 2880x1800. The recording is 1440x900.
import { createRequire } from 'node:module';
import { mkdirSync, statSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT = path.resolve(process.env.OUT || path.join(ROOT, 'materials'));
const BASE = (process.env.SOLV_URL || 'http://localhost:33033').replace(/\/$/, '');
const MAX_PNG = 800 * 1024;
const VIEW = { width: 1440, height: 900 };
// resting spots for the mouse, tried in order until no hover tip bubble shows (the app tips nearly every region; the top-left corner raises none)
const NEUTRAL = [[0, 0], [1110, 165], [1439, 899]];

function loadPlaywright() {
  for (const from of [import.meta.url, path.join(ROOT, '../../app/package.json')]) {
    try { return createRequire(from)('playwright'); } catch { /* next */ }
  }
  throw new Error('playwright not found (preinstalled globally, or app/node_modules)');
}
const { chromium } = loadPlaywright();

// ---------- helpers ----------
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const written = [];
function pngSize(file) { const b = readFileSync(file); return b.toString('ascii', 1, 4) === 'PNG' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null; }
function fit(file) {
  if (!file.endsWith('.png') || statSync(file).size <= MAX_PNG) return '';
  try { execFileSync('convert', [file, '-strip', '+dither', '-colors', '256', '-define', 'png:compression-level=9', 'PNG8:' + file]); return ' (palette 256)'; }
  catch { return ' (over 800 KB: ImageMagick convert not found)'; }
}
function note(file) {
  const extra = fit(file), s = pngSize(file), kb = Math.round(statSync(file).size / 1024);
  written.push(file);
  console.log('  ✓ ' + path.relative(ROOT, file) + (s ? '  ' + s[0] + 'x' + s[1] : '') + '  ' + kb + ' KB' + extra);
}
// Masks (lead's rule, 2026-11-15): no user avatar or initials, no user / account label, no PlanLab ribbon button (nor the PlanLab card of
// the Mode picker). Hidden with visibility, so nothing else moves. guard() refuses a capture whose area still shows one of them.
const MASK = ['[data-testid="settings-toggle"]', '[data-testid="ws-sb-p6-user"]', '[data-testid="hdr-item-planlab"]', '[data-testid="mode-planlab"]'];
async function mask(p) {
  await p.evaluate((sel) => {
    if (document.getElementById('cap-mask')) return;
    const st = document.createElement('style'); st.id = 'cap-mask'; st.textContent = sel.join(',') + '{visibility:hidden !important}'; document.head.appendChild(st);
  }, MASK);
}
async function guard(p, box) {
  const hits = await p.evaluate(({ box, sel }) => {
    const shown = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && r.right > box.x && r.x < box.x + box.width && r.bottom > box.y && r.y < box.y + box.height; };
    const out = [...document.querySelectorAll(sel.join(','))].filter(shown).map(e => e.getAttribute('data-testid'));
    for (const e of document.querySelectorAll('body *')) if (e.children.length === 0 && /PlanLab|@[\w-]+\.\w/.test(e.textContent) && shown(e)) out.push('text: ' + e.textContent.trim().slice(0, 40));
    return out;
  }, { box, sel: MASK });
  if (hits.length) throw new Error('mask check failed: ' + hits.join(' | '));
}
async function settle(p, ms = 700) {
  await mask(p);
  for (const xy of NEUTRAL) { await p.mouse.move(...xy); await p.waitForTimeout(600); if (!(await p.locator('[data-testid="wq-tipbubble"]:visible').count())) break; }
  // no text selection, no focus ring or focus tooltip left by a click
  await p.evaluate(() => { getSelection().removeAllRanges(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); return document.fonts.ready; });
  await p.waitForTimeout(ms);
}
async function shot(p, name, opts = {}) { await settle(p); await guard(p, { x: 0, y: 0, ...VIEW }); const f = path.join(OUT, name); await p.screenshot({ path: f, ...opts }); note(f); }
async function crop(p, loc, name) { await settle(p); await guard(p, await loc.boundingBox()); const f = path.join(OUT, name); await loc.screenshot({ path: f }); note(f); }
async function clip(p, name, box) {
  await settle(p);
  const c = { x: Math.max(0, Math.round(box.x)), y: Math.max(0, Math.round(box.y)) };
  c.width = Math.min(VIEW.width - c.x, Math.round(box.width)); c.height = Math.min(VIEW.height - c.y, Math.round(box.height));
  await guard(p, c);
  const f = path.join(OUT, name); await p.screenshot({ path: f, clip: c }); note(f);
}
async function clickAll(p, sel) { const l = p.locator(sel); for (let i = 0, n = await l.count(); i < n; i++) if (await l.nth(i).isVisible().catch(() => false)) await l.nth(i).click().catch(() => {}); }

const GROUP_OF = { gantt: 'schedule', timecost: 'schedule', valid: 'analyse', assurance: 'analyse', risk: 'analyse', forensics: 'analyse', agent: 'assist' };
async function tab(p, key) {
  await p.click('[data-testid="hdr-group-' + GROUP_OF[key] + '"]');
  await p.click('[data-testid="hdr-item-' + key + '"]');
  await p.waitForTimeout(2500); // the "Suggested left panel" card appears after a tab switch; tidy() dismisses it
}
// Close what is not the subject: suggestion cards (dismiss = keep things as they are), the bottom Activity Details panel, the inspector.
async function tidy(p) {
  for (const s of ['ol-rec-dismiss', 'ws-fav-dismiss', 'bp-close']) await clickAll(p, '[data-testid="' + s + '"]');
  for (let i = 0; i < 6; i++) { const l = p.locator('[data-testid^="insp-pane-close-"]:visible'); if (!(await l.count())) break; await l.first().click().catch(() => {}); await p.waitForTimeout(250); }
  await p.waitForTimeout(300);
}
const foldNav = (p) => clickAll(p, '[data-testid="nav-fold"]');

async function newCtx(browser, extra = {}) {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, ...extra });
  const p = await ctx.newPage();
  p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  p.on('dialog', d => d.dismiss().catch(() => {}));
  return { ctx, p };
}
// The demo and benchmark project 1km road #5 (SP-ROAD-5), opened from ./?demo on a clean profile.
async function openDemo(browser, extra) {
  const { ctx, p } = await newCtx(browser, extra);
  await p.goto(BASE + '/?demo', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => !!document.querySelector('[data-testid="ws-sb-calc"]') && document.body.innerText.includes('SP-ROAD-5 [Update') && !document.querySelector('[data-testid="demo-loading"]'), null, { timeout: 180000 });
  await clickAll(p, '[data-testid="login-submit"]'); // the Spider file lists users: the first one has no passphrase
  await p.waitForTimeout(1500);
  return { ctx, p };
}
// Gantt with only the grid and the bars: diagram panes removed, navigator folded.
async function ganttClean(p) {
  await tab(p, 'gantt'); await tidy(p);
  for (let i = 0; i < 6; i++) { const l = p.locator('[data-testid^="gantt-panel-close-"]:visible'); if (!(await l.count())) break; await l.first().click().catch(() => {}); await p.waitForTimeout(250); }
  await foldNav(p); await p.waitForTimeout(500);
}
// Table/chart splitter: keyboard nudges (16 px each), more reliable than a drag. Moves it left until it sits at or left of x.
async function splitTo(p, x) {
  const s = p.locator('[data-testid="gantt-splitter"]');
  await s.focus();
  for (let i = 0; i < 120; i++) { const b = await s.boundingBox({ timeout: 2000 }).catch(() => null); if (!b || b.x <= x) break; await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(15); }
  await s.blur().catch(() => {});
}
async function zoom(p, label) {
  await p.click('[data-testid="gantt-zoom-select"]'); await p.waitForTimeout(300);
  await p.locator('[role^="menuitem"]').filter({ hasText: label }).first().click(); await p.waitForTimeout(700);
}
const boxOf = (p, sel) => p.locator(sel).first().boundingBox();
// right edge of the finish column (FINISH on the CPM plan, LEV. FINISH after a levelling run)
async function finishEdge(p) { const b = await p.locator('[data-testid^="gt-head-"]').filter({ hasText: /finish/i }).first().boundingBox(); return b.x + b.width; }

// ---------- groups ----------
const GROUPS = {
  landing: {
    files: ['landing-page.png', 'landing-levelling-start.png', 'landing-levelling.png'],
    async run(browser) {
      const { ctx, p } = await newCtx(browser);
      // the search runs on setTimeout ticks: a paused clock shows the panel before the first step (search 0 / 1500)
      await p.clock.install(); await p.clock.pauseAt(new Date('2026-11-16T01:00:00Z'));
      await p.goto(BASE + '/?landing', { waitUntil: 'networkidle' });
      await p.waitForSelector('[data-testid="landing"]');
      await crop(p, p.locator('[data-testid="landing"] .panel').first(), 'landing-levelling-start.png');
      await p.clock.resume();
      await p.waitForFunction(() => !document.querySelector('[data-testid="landing-rerun"]').disabled, null, { timeout: 120000 });
      await p.waitForTimeout(600);
      const col = await p.locator('[data-testid="landing"] > div').first().boundingBox();
      await clip(p, 'landing-page.png', { x: col.x - 24, y: col.y - 24, width: col.width + 48, height: col.height + 48 });
      await crop(p, p.locator('[data-testid="landing"] .panel').first(), 'landing-levelling.png');
      const t = async (id) => (await p.locator('[data-testid="' + id + '"]').innerText()).trim();
      console.log('    landing numbers: CPM ' + await t('landing-cpm') + ' · serial ' + await t('landing-first') + ' · AIRL ' + await t('landing-best') + ' · ' + await t('landing-gap') + ' · ' + await t('landing-iter'));
      await ctx.close();
    },
  },
  'landing-video': {
    files: ['landing-levelling.mp4', 'landing-levelling-panel.mp4'],
    async run(browser) {
      const tmp = path.join(os.tmpdir(), 'solv-capture-video-' + process.pid); mkdirSync(tmp, { recursive: true });
      const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, recordVideo: { dir: tmp, size: VIEW } });
      const p = await ctx.newPage(); const t0 = Date.now();
      await p.goto(BASE + '/?landing', { waitUntil: 'domcontentloaded' });
      await p.waitForSelector('[data-testid="landing"]'); await p.evaluate(() => document.fonts.ready);
      const tIn = (Date.now() - t0) / 1000;
      const done = () => p.waitForFunction(() => !document.querySelector('[data-testid="landing-rerun"]').disabled, null, { timeout: 120000 });
      await done(); await p.waitForTimeout(2200);
      await p.click('[data-testid="landing-rerun"]'); await p.waitForTimeout(300); await done(); await p.waitForTimeout(2500);
      const tEnd = (Date.now() - t0) / 1000;
      const panel = await p.locator('[data-testid="landing"] .panel').first().boundingBox();
      const head = await p.locator('[data-testid="landing"] h1').first().boundingBox();
      const vid = p.video(); await ctx.close(); const webm = await vid.path();
      const ss = Math.max(0, tIn - 0.1).toFixed(2), dur = (tEnd - tIn).toFixed(2);
      const enc = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an'];
      const full = path.join(OUT, 'landing-levelling.mp4'), part = path.join(OUT, 'landing-levelling-panel.mp4');
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', ss, '-i', webm, '-t', dur, ...enc, full]);
      // headline + levelling panel, even sizes for yuv420p
      const ev = (n) => Math.floor(n / 2) * 2, x = ev(panel.x - 16), y = ev(head.y - 16), w = ev(panel.width + 32), h = ev(panel.y + panel.height + 16 - y);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', ss, '-i', webm, '-t', dur, '-vf', `crop=${w}:${h}:${x}:${y}`, ...enc, part]);
      for (const f of [full, part]) { written.push(f); console.log('  ✓ ' + path.relative(ROOT, f) + '  ' + dur + ' s  ' + Math.round(statSync(f).size / 1024) + ' KB'); }
      rmSync(tmp, { recursive: true, force: true });
    },
  },
  home: {
    files: ['home-first-look.png', 'home-first-look-card.png'],
    async run(browser) {
      const { ctx, p } = await openDemo(browser);
      await tidy(p);
      await p.waitForSelector('[data-testid="home-first-look"]');
      await shot(p, 'home-first-look.png');
      await crop(p, p.locator('[data-testid="home-first-look"]'), 'home-first-look-card.png');
      await ctx.close();
    },
  },
  gantt: {
    files: ['gantt-1km-road-wide.png', 'gantt-1km-road-crop.png'],
    async run(browser) {
      const { ctx, p } = await openDemo(browser);
      await ganttClean(p);
      await splitTo(p, await finishEdge(p)); await zoom(p, 'Whole project');
      await shot(p, 'gantt-1km-road-wide.png');
      // close crop of the chart only (bars carry their names): rows Stone Bed .. Prime Coat, the critical surface chain and its links
      const sp = await boxOf(p, '[data-testid="gantt-splitter"]'), foot = await boxOf(p, '[data-testid="gantt-foot"]');
      const a = await p.locator('[data-testid="gantt-scroll"]').getByText('Sand Bed', { exact: true }).first().boundingBox(); // the row above Stone Bed, so its incoming links show
      const z = await p.locator('[data-testid="gantt-group-row"]').filter({ hasText: 'UTILITIES' }).first().boundingBox();
      const top = a.y - 8, left = sp.x + sp.width + 12; // +12: past the group rows' finish dates that overflow into the chart
      await clip(p, 'gantt-1km-road-crop.png', { x: left, y: top, width: foot.x + foot.width - left, height: z.y - top });
      await ctx.close();
    },
  },
  dcma: {
    files: ['dcma14-panel.png', 'dcma14-checks.png'],
    async run(browser) {
      const { ctx, p } = await openDemo(browser);
      await tab(p, 'valid'); await tidy(p); await foldNav(p);
      await p.waitForSelector('[data-testid="valid-health"]'); await p.waitForTimeout(800);
      await shot(p, 'dcma14-panel.png');
      // the 14 numbered checks with n / N (%): from the column header row to the end of #14
      const score = await boxOf(p, '[data-testid="valid-score"]');
      const health = await boxOf(p, '[data-testid="valid-health"]');
      const side = await boxOf(p, '[data-testid="logic-integrity"]');
      const end = await p.evaluate(() => { const el = [...document.querySelectorAll('[data-testid="valid-health"] *')].find(e => e.children.length === 0 && e.textContent.trim() === '#14 BEI'); const row = el && (el.closest('tr') || el.parentElement); return row ? row.getBoundingClientRect().bottom : null; });
      await clip(p, 'dcma14-checks.png', { x: health.x, y: score.y + score.height, width: side.x - health.x, height: end - (score.y + score.height) + 1 });
      await ctx.close();
    },
  },
  level: {
    files: ['kpi-before.png', 'level-result-menu.png', 'level-result-gantt.png', 'kpi-after.png'],
    async run(browser) {
      const { ctx, p } = await openDemo(browser);
      await ganttClean(p);
      await splitTo(p, await finishEdge(p)); await zoom(p, 'Whole project'); // set before the run: the levelled table adds columns and keeps this width
      await crop(p, p.locator('[data-testid="kpi-chips"]'), 'kpi-before.png');
      const before = await p.locator('[data-testid="kpi-finish"]').innerText();
      await p.click('[data-testid="level-airl"]'); await p.waitForTimeout(300);
      await p.click('[data-testid="level-spider-opt"]'); // Optimization (Solvarium): the ordering search on the Spider dispatch
      await p.waitForFunction((b) => document.querySelector('[data-testid="kpi-finish"]').innerText !== b, before, { timeout: 120000 });
      await p.waitForTimeout(800);
      if (!(await p.locator('[data-testid="level-menu"]').isVisible().catch(() => false))) { await p.click('[data-testid="level-airl"]'); await p.waitForTimeout(400); }
      await p.waitForSelector('[data-testid="level-summary"]');
      await crop(p, p.locator('[data-testid="level-menu"]'), 'level-result-menu.png');
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      await zoom(p, 'Whole project');
      await shot(p, 'level-result-gantt.png');
      await crop(p, p.locator('[data-testid="kpi-chips"]'), 'kpi-after.png');
      console.log('    finish ' + before.replace(/\s+/g, ' ') + ' -> ' + (await p.locator('[data-testid="kpi-finish"]').innerText()).replace(/\s+/g, ' '));
      await ctx.close();
    },
  },
  xer: {
    files: ['xer-export-dialog.png', 'xer-export-wide.png'],
    async run(browser) {
      const { ctx, p } = await openDemo(browser);
      await ganttClean(p);
      await splitTo(p, await finishEdge(p)); await zoom(p, 'Whole project');
      await p.click('[data-testid="picker-export-xer"]'); await p.waitForSelector('[data-testid="xer-export-dialog"]');
      await p.click('[data-testid="xer-roundtrip-run"]'); await p.waitForSelector('[data-testid="roundtrip-ok"]', { timeout: 60000 });
      await crop(p, p.locator('[data-testid="xer-export-dialog"]'), 'xer-export-dialog.png');
      await shot(p, 'xer-export-wide.png');
      await p.click('[data-testid="xer-export-cancel"]'); // nothing is downloaded
      await ctx.close();
    },
  },
  spider: {
    files: ['mode-switch.png', 'spider-rsc-table.png', 'spider-mode-gantt.png'],
    async run(browser) {
      // Spider Project mode, then Spider RSC (Advance): serial priority list, earliest resource-feasible start
      const toSpider = async (p) => {
        await p.click('[data-testid="mode-spider"]'); await p.waitForTimeout(1500);
        await p.keyboard.press('Escape'); await p.waitForTimeout(300);
        if (await p.locator('[data-testid="mode-pop"]').isVisible().catch(() => false)) { await p.mouse.click(700, 885); await p.waitForTimeout(300); }
        await tidy(p);
        await p.click('[data-testid="level-airl"]'); await p.waitForTimeout(300);
        await p.click('[data-testid="level-spider-rsc"]');
        await p.waitForFunction(() => /window [\d.]+ h \(CPM/.test(document.body.innerText), null, { timeout: 60000 }).catch(() => {}); // the RSC notice
        await p.waitForTimeout(1500);
        if (await p.locator('[data-testid="level-menu"]').isVisible().catch(() => false)) await p.keyboard.press('Escape');
        await p.waitForTimeout(500);
      };
      let { ctx, p } = await openDemo(browser);
      await ganttClean(p);
      await p.click('[data-testid="hdr-mode"]'); await p.waitForSelector('[data-testid="mode-pop"]');
      await crop(p, p.locator('[data-testid="mode-pop"]'), 'mode-switch.png');
      await toSpider(p);
      await shot(p, 'spider-rsc-table.png'); // the whole RSC table: LEV. START / LEV. FINISH, RC FLT, DELAY REASON, Volume, Unit, Expenses
      await ctx.close();
      // a fresh profile: the split is set on the CPM table first (nudging it on the wider RSC table flips the Gantt out of its sticky layout)
      ({ ctx, p } = await openDemo(browser));
      await ganttClean(p);
      await splitTo(p, await finishEdge(p)); await zoom(p, 'Whole project');
      await p.click('[data-testid="hdr-mode"]'); await p.waitForSelector('[data-testid="mode-pop"]');
      await toSpider(p);
      const opts = await p.locator('[data-testid="gantt-pane-mode"] option').allInnerTexts();
      const rl = opts.find(o => /Resource loading/.test(o)); // a Spider Mode: loads its panes under the Gantt
      if (rl) { await p.selectOption('[data-testid="gantt-pane-mode"]', { label: rl }); await p.waitForTimeout(1500); }
      await zoom(p, 'Whole project');
      await clickAll(p, '[data-testid="toast"] button.x'); // the RSC notice would cover the Workload pane
      await shot(p, 'spider-mode-gantt.png');
      await ctx.close();
    },
  },
  agent: {
    files: ['agent-answer.png', 'agent-answer-crop.png'],
    async run(browser) {
      const { ctx, p } = await openDemo(browser);
      await tab(p, 'agent'); await tidy(p); await foldNav(p);
      const q = 'Which activities are critical?';
      await p.locator('[data-testid="agent-input"]').click(); await p.keyboard.type(q);
      await p.click('[data-testid="ag-send-pill"]');
      await p.waitForFunction(() => /critical activities \(Spider CPM/.test(document.body.innerText), null, { timeout: 60000 });
      await p.waitForTimeout(1500);
      // the thread column only (the History panel on the right repeats the question): question bubble, answer, its Copy / Copy MD / Fork row
      const find = (q) => {
        const leafs = [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return e.children.length === 0 && r.width > 0 && r.x > 250 && r.x < innerWidth * 0.65; });
        const qe = leafs.find(e => e.textContent.trim() === q), fork = leafs.filter(e => e.textContent.trim() === 'Fork').pop();
        let c = qe; while (c && fork && !c.contains(fork)) c = c.parentElement;
        return { qe, fork, c };
      };
      await p.evaluate((src) => { window.__capFind = (0, eval)('(' + src + ')'); }, find.toString());
      const ok = await p.evaluate((q) => { const { qe, fork, c } = window.__capFind(q); if (qe) qe.scrollIntoView({ block: 'start' }); return !!(qe && fork && c); }, q);
      if (!ok) throw new Error('agent question or answer not found');
      await p.evaluate(() => { const s = document.scrollingElement; if (s) s.scrollTop = 0; }); // only the thread scrolls
      await p.waitForTimeout(400);
      await shot(p, 'agent-answer.png');
      const box = await p.evaluate((q) => {
        const { qe, fork, c } = window.__capFind(q);
        const r1 = qe.getBoundingClientRect(), r2 = fork.getBoundingClientRect(), rc = c.getBoundingClientRect();
        return { x: rc.x, y: r1.y - 44, right: rc.right, bottom: r2.bottom + 14 }; // -44: the "You" label above the bubble
      }, q);
      await clip(p, 'agent-answer-crop.png', { x: box.x, y: box.y, width: box.right - box.x, height: box.bottom - box.y });
      await ctx.close();
    },
  },
  risk: {
    files: ['risk-monte-carlo.png', 'risk-histogram.png'],
    async run(browser) {
      const { ctx, p } = await openDemo(browser);
      await tab(p, 'risk'); await tidy(p); await foldNav(p);
      await p.click('[data-testid="sub-results"]'); await p.waitForTimeout(800);
      await p.click('[data-testid="risk-run"]'); // 10,000 iterations, seed 42 (the defaults)
      await p.waitForFunction(() => !/No run yet/.test(document.querySelector('[data-testid="risk-results"]').innerText) && !!document.querySelector('[data-testid="risk-distribution"]'), null, { timeout: 180000 });
      await p.waitForTimeout(2500);
      await shot(p, 'risk-monte-carlo.png');
      await crop(p, p.locator('[data-testid="risk-distribution"]'), 'risk-histogram.png');
      await ctx.close();
    },
  },
  ribbon: {
    files: ['ribbon-header.png'],
    async run(browser) {
      const { ctx, p } = await openDemo(browser);
      await tab(p, 'gantt'); await tidy(p);
      const r = await boxOf(p, '[data-testid="ribbon"]');
      await clip(p, 'ribbon-header.png', { x: 0, y: 0, width: VIEW.width, height: r.y + r.height + 2 });
      await ctx.close();
    },
  },
};

// ---------- main ----------
const args = process.argv.slice(2);
if (args.includes('--list')) { for (const [k, g] of Object.entries(GROUPS)) console.log(k.padEnd(14) + g.files.join(', ')); process.exit(0); }
const pick = args.length ? args : Object.keys(GROUPS);
const bad = pick.filter(k => !GROUPS[k]);
if (bad.length) { console.error('unknown group: ' + bad.join(', ') + ' (see --list)'); process.exit(2); }
try { const r = await fetch(BASE + '/'); if (!r.ok) throw new Error('HTTP ' + r.status); }
catch (e) { console.error('Solvarium is not answering on ' + BASE + ' (' + e.message + '). Start it first: cd app && npm run dev'); process.exit(1); }
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
let fails = 0;
for (const k of pick) {
  console.log(k);
  try { await GROUPS[k].run(browser); }
  catch (e) { fails++; console.error('  ✗ ' + k + ': ' + e.message.split('\n')[0]); }
}
await browser.close();
console.log((fails ? 'FAILED ' + fails + ' group(s); ' : '') + written.length + ' file(s) in ' + (path.relative(process.cwd(), OUT) || '.'));
process.exit(fails ? 1 : 0);
