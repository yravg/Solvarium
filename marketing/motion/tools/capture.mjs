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
import { mkdirSync, statSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
// a group may hide more on its own page (p.extraMask), e.g. the Validation tab's "Acumen Fuse" sentence (claims C50)
const masks = (p) => MASK.concat(p.extraMask || []);
async function mask(p) {
  await p.evaluate((sel) => {
    if (document.getElementById('cap-mask')) return;
    const st = document.createElement('style'); st.id = 'cap-mask'; st.textContent = sel.join(',') + '{visibility:hidden !important}'; document.head.appendChild(st);
  }, masks(p));
}
async function guard(p, box) {
  const hits = await p.evaluate(({ box, sel }) => {
    const shown = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && r.right > box.x && r.x < box.x + box.width && r.bottom > box.y && r.y < box.y + box.height; };
    const out = [...document.querySelectorAll(sel.join(','))].filter(shown).map(e => e.getAttribute('data-testid'));
    for (const e of document.querySelectorAll('body *')) if (e.children.length === 0 && /PlanLab|@[\w-]+\.\w/i.test(e.textContent) && shown(e)) out.push('text: ' + e.textContent.trim().slice(0, 40));
    return out;
  }, { box, sel: masks(p) });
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

// ---------- Riverside Depot inside the app: DCMA #3 and Skedy (2026-11-18 and 2026-11-19 films) ----------
// Data: the engine's own sample, Riverside Depot — new build (buildConstruction: 30 activities, 41 links, 6 crews), opened with ?start=sample on a
// fresh profile (workspace/logic/startOpen.js). Skedy is the assistant docked in the right panel (the inspector's Agent tab) and answers with the
// built-in rules, no API key. Edits are made in the page and lost with it: nothing is saved, nothing is downloaded.
// Crops are taken at deviceScaleFactor 4 (a 268 px dock becomes 1072 px) because the films zoom into them 3 to 4x. Recordings are 1440x900 at
// scale 1: Playwright's recorder writes CSS pixels, so a 2x context only fills the top-left quarter of a 2880x1800 video.
const HI = { deviceScaleFactor: 4 };
async function openRiverside(browser, extra) {
  const { ctx, p } = await newCtx(browser, extra);
  await p.goto(BASE + '/?start=sample', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => !!document.querySelector('[data-testid="ws-sb-calc"]') && /Riverside Depot — new build/.test(document.body.innerText), null, { timeout: 180000 });
  await p.waitForTimeout(1500);
  return { ctx, p };
}
// the Gantt with Skedy beside it: bottom panel closed, navigator folded, the inspector on its Agent tab
async function ganttWithSkedy(p) {
  await tab(p, 'gantt'); await tidy(p); await foldNav(p);
  await p.click('[data-testid="insp-tab-agent"]');
  await p.waitForSelector('[data-testid="insp-pane-agent"] [data-testid="agent-input"]'); await p.waitForTimeout(800);
}
// grid cut right of DUR (start / finish dates and float stay off the plates); rows scrolled so `first` sits under the header (null: the top),
// the chart scrolled so bar `bar` starts `lead` px right of the splitter
async function ganttFrame(p, first, bar, lead = 60) {
  const dur = await boxOf(p, '[data-testid="gt-head-dur"]');
  await splitTo(p, dur.x + dur.width);
  await p.evaluate(({ first, bar, lead }) => {
    const s = document.querySelector('[data-testid="gantt-scroll"]'), head = document.querySelector('[data-testid="gt-head-id"]').getBoundingClientRect();
    s.scrollTop = first ? s.scrollTop + document.querySelector('[data-aid="' + first + '"]').getBoundingClientRect().top - head.bottom : 0;
    const split = document.querySelector('[data-testid="gantt-splitter"]').getBoundingClientRect();
    s.scrollLeft += document.querySelector('[data-testid="gt-bar-' + bar + '"]').getBoundingClientRect().left - (split.right + lead);
  }, { first, bar, lead });
  await p.waitForTimeout(600);
}
// the plate: grid's left edge to the chart's right edge (or `right` css px), from row `first` (null: under the header) to the bottom of row `last`
const rowsBox = (p, first, last, right) => p.evaluate(({ first, last, right }) => {
  const s = document.querySelector('[data-testid="gantt-scroll"]').getBoundingClientRect(), head = document.querySelector('[data-testid="gt-head-id"]').getBoundingClientRect();
  const top = first ? document.querySelector('[data-aid="' + first + '"]').getBoundingClientRect().top : head.bottom;
  return { x: s.x, y: top, width: Math.min(right || Infinity, s.right - 12) - s.x, height: document.querySelector('[data-aid="' + last + '"]').getBoundingClientRect().bottom - top };
}, { first, last, right });
// bar boxes relative to a plate (css px), for a film that rebuilds the bars in code over the plate
const barsIn = (p, box, ids) => p.evaluate(({ box, ids }) => Object.fromEntries(ids.map(id => {
  const e = document.querySelector('[data-testid="gt-bar-' + id + '"]'); if (!e) return [id, null];
  const r = e.getBoundingClientRect(), cs = getComputedStyle(e), row = document.querySelector('[data-aid="' + id + '"]');
  return [id, { x: +(r.x - box.x).toFixed(1), y: +(r.y - box.y).toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), fill: cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? cs.backgroundColor : e.getAttribute('fill'), row: row ? +(row.getBoundingClientRect().y - box.y).toFixed(1) : null }];
})), { box, ids });
function writeJson(name, data) { const f = path.join(OUT, name); writeFileSync(f, JSON.stringify(data, null, 1) + '\n'); written.push(f); console.log('  ✓ ' + path.relative(ROOT, f)); }
// Validation tab: one check row by its label ('#3 Lags'), or from the column header row down to that row
const vldBox = (p, label, fromHeader) => p.evaluate(({ label, fromHeader }) => {
  const b = [...document.querySelectorAll('[data-testid="dcma-rule"]')].find(e => e.textContent.trim() === label);
  const row = b && b.closest('.vld-tr'); if (!row) return null;
  const r = row.getBoundingClientRect(), top = fromHeader ? document.querySelector('[data-testid="valid-health"] .vld-th').getBoundingClientRect().top : r.top;
  return { x: r.x, y: top, width: r.width, height: r.bottom - top };
}, { label, fromHeader });
// the Validation tab's "Acumen Fuse's DCMA 14 Point ... is under Assurance › Fuse" sentence and its right rail (its "Tool comparison ·
// j12051_2 (PLANLAB.ai 2024)" row): third-party names stay off the captures (claims C50, C07)
const VLD_MASK = ['[data-testid="valid-lead"]', '.vld-rail'];
async function validation(p) {
  p.extraMask = VLD_MASK;
  await tab(p, 'valid'); await tidy(p); await foldNav(p);
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="dcma-rule"]')].some(e => e.textContent.trim() === '#3 Lags'), null, { timeout: 60000 });
  await p.waitForTimeout(800);
}
const textOf = (p, sel) => p.locator(sel).first().innerText().then(t => t.replace(/\s+/g, ' ').trim());
// Skedy (docked): type the request, send it, wait for the proposal
async function askSkedy(p, text, delay = 0) {
  await p.locator('[data-testid="insp-pane-agent"] [data-testid="agent-input"]').click();
  await p.keyboard.type(text, { delay });
  await p.keyboard.press('Escape'); // the # picker, if still open
  await p.click('[data-testid="insp-pane-agent"] [data-testid="agent-send"]');
  await p.waitForSelector('[data-testid="insp-pane-agent"] [data-testid="agent-accept"]', { timeout: 60000 });
  await p.waitForTimeout(1200);
}
const DRYING = 'Add a new activity "Plaster drying" of 2 days between #A24 and #A27';
const PILING = 'Add 20% to the duration of all #Piling activities';
// a recording at 1440x900, the masks in place from the first frame; rec.mark(what) notes a time, rec.save(name) trims from rec.start() and encodes
async function recorder(browser, extraMask = []) {
  const tmp = path.join(os.tmpdir(), 'solv-capture-rec-' + process.pid + '-' + Date.now()); mkdirSync(tmp, { recursive: true });
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 1, recordVideo: { dir: tmp, size: VIEW } });
  await ctx.addInitScript((css) => {
    const add = () => { if (document.getElementById('cap-mask')) return; const st = document.createElement('style'); st.id = 'cap-mask'; st.textContent = css; (document.head || document.documentElement).appendChild(st); };
    add(); document.addEventListener('DOMContentLoaded', add);
  }, MASK.concat(extraMask).join(',') + '{visibility:hidden !important}');
  const p = await ctx.newPage(); const t0 = Date.now(); let t1 = 0; const marks = [];
  p.extraMask = extraMask; p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.dismiss().catch(() => {}));
  const now = () => (Date.now() - t0) / 1000;
  return {
    p, start() { t1 = now(); }, mark(what) { marks.push([now(), what]); },
    async save(name) {
      const vid = p.video(); await ctx.close(); const webm = await vid.path(), f = path.join(OUT, name), end = now();
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', t1.toFixed(2), '-i', webm, '-t', (end - t1).toFixed(2), '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', f]);
      written.push(f); console.log('  ✓ ' + path.relative(ROOT, f) + '  ' + (end - t1).toFixed(1) + ' s  ' + Math.round(statSync(f).size / 1024) + ' KB');
      for (const [t, w] of marks) console.log('    ' + Math.max(0, t - t1).toFixed(1).padStart(5) + ' s  ' + w);
      rmSync(tmp, { recursive: true, force: true });
    },
  };
}
// mouse glides to an element's centre (the recording shows no pointer; the glide keeps hover states natural), then clicks
async function glide(p, sel, steps = 18) { const l = p.locator(sel).first(); await l.scrollIntoViewIfNeeded(); await p.waitForTimeout(200); const b = await l.boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps }); await p.waitForTimeout(250); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }

Object.assign(GROUPS, {
  'riverside-dcma3': {
    files: ['riverside-dcma3-rows-before-4x.png', 'riverside-dcma3-row-before-4x.png', 'riverside-dcma3-head-4x.png', 'riverside-gantt-lags-before-4x.png', 'riverside-gantt-excavation-4x.png',
      'riverside-dcma3-edit-4x.png', 'riverside-gantt-lags-after-4x.png', 'riverside-dcma3-row-after-4x.png', 'riverside-kpi-dur-93-4x.png', 'riverside-gantt-bars.json'],
    async run(browser) {
      const { ctx, p } = await openRiverside(browser, HI);
      await validation(p);
      console.log('    before: ' + await textOf(p, '[data-testid="valid-health"] .vld-head') + ' · score ' + await textOf(p, '[data-testid="valid-score"]'));
      await clip(p, 'riverside-dcma3-rows-before-4x.png', await vldBox(p, '#4 FS relationship share', true)); // header, #1 to #4: every count here is in claims C23
      await clip(p, 'riverside-dcma3-row-before-4x.png', await vldBox(p, '#3 Lags'));
      const head = await p.locator('[data-testid="valid-health"] .vld-th').boundingBox();
      await clip(p, 'riverside-dcma3-head-4x.png', head);
      const row3 = (await p.locator('.vld-tr', { has: p.locator('[data-testid="dcma-rule"]', { hasText: /^#3 Lags$/ }) }).innerText()).replace(/\s+/g, ' ');
      console.log('    #3 row before: ' + row3);
      // the three lags on the Gantt: A23 → A25 SS +3 and A24 → A27 FS +2 (Internals & MEP); A4 → A6 SS +3 (Groundworks)
      p.extraMask = [];
      await ganttWithSkedy(p);
      await ganttFrame(p, 'A21', 'A21');
      const deadline = await p.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="gantt-scroll"] *')].find(e => e.children.length === 0 && /^deadline/.test(e.textContent.trim())); return e ? e.getBoundingClientRect().x - 8 : null; }); // its date is not a claim
      let box = await rowsBox(p, 'A21', 'A27', deadline);
      await clip(p, 'riverside-gantt-lags-before-4x.png', box);
      const before = await barsIn(p, box, ['A21', 'A22', 'A23', 'A24', 'A25', 'A26', 'A27']);
      await ganttFrame(p, 'A3', 'A3');
      const boxX = await rowsBox(p, 'A3', 'A8');
      await clip(p, 'riverside-gantt-excavation-4x.png', boxX);
      const excavation = await barsIn(p, boxX, ['A3', 'A4', 'A5', 'A6', 'A7', 'A8']);
      // the planner's edit, typed to Skedy: a 2-day activity in place of the FS +2 lag (claims C24); Skedy proposes, the planner accepts
      await askSkedy(p, DRYING);
      await crop(p, p.locator('[data-testid="insp-pane-agent"] [data-testid="agent-proposal"]'), 'riverside-dcma3-edit-4x.png');
      console.log('    proposal: ' + await textOf(p, '[data-testid="insp-pane-agent"] [data-testid="agent-proposal"]'));
      await p.click('[data-testid="insp-pane-agent"] [data-testid="agent-accept"]'); await p.waitForTimeout(1500);
      console.log('    toast: ' + await textOf(p, '[data-testid="toast"]'));
      await clickAll(p, '[data-testid="toast"] button.x');
      await ganttFrame(p, 'A21', 'A21');
      box = await rowsBox(p, 'A21', 'A27', deadline);
      await clip(p, 'riverside-gantt-lags-after-4x.png', box);
      const after = await barsIn(p, box, ['A21', 'A22', 'A23', 'A24', 'A31', 'A25', 'A26', 'A27']);
      await crop(p, p.locator('[data-testid="kpi-dur"]'), 'riverside-kpi-dur-93-4x.png');
      console.log('    finish after the edit: ' + await textOf(p, '[data-testid="kpi-dur"]'));
      writeJson('riverside-gantt-bars.json', { note: 'css px inside the plate of the same name (multiply by 4 for the PNG); taken by tools/capture.mjs riverside-dcma3', 'riverside-gantt-lags-before-4x.png': before, 'riverside-gantt-excavation-4x.png': excavation, 'riverside-gantt-lags-after-4x.png': after });
      await validation(p);
      await clip(p, 'riverside-dcma3-row-after-4x.png', await vldBox(p, '#3 Lags'));
      console.log('    #3 row after: ' + (await p.locator('.vld-tr', { has: p.locator('[data-testid="dcma-rule"]', { hasText: /^#3 Lags$/ }) }).innerText()).replace(/\s+/g, ' ') + ' · score ' + await textOf(p, '[data-testid="valid-score"]'));
      await ctx.close();
    },
  },
  'skedy-piling': {
    files: ['skedy-dock-empty-4x.png', 'skedy-composer-typed-4x.png', 'skedy-gantt-piling-before-4x.png', 'skedy-thread-4x.png', 'skedy-proposal-4x.png', 'skedy-edits-4x.png',
      'skedy-gantt-piling-pending-4x.png', 'skedy-toast-accepted-4x.png', 'skedy-gantt-piling-after-4x.png', 'skedy-kpi-dur-95-4x.png', 'skedy-ribbon-undo-4x.png', 'skedy-undo-list-4x.png', 'skedy-gantt-piling-undone-4x.png', 'skedy-kpi-dur-93-4x.png', 'skedy-gantt-bars.json'],
    async run(browser) {
      const { ctx, p } = await openRiverside(browser, HI);
      await ganttWithSkedy(p);
      await ganttFrame(p, null, 'A4');
      const box = await rowsBox(p, null, 'A10');
      const pane = p.locator('[data-testid="insp-pane-agent"]');
      await crop(p, pane, 'skedy-dock-empty-4x.png');
      await clip(p, 'skedy-gantt-piling-before-4x.png', box);
      const bars = { before: await barsIn(p, box, ['A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10']) };
      await pane.locator('[data-testid="agent-input"]').click(); await p.keyboard.type(PILING); await p.keyboard.press('Escape');
      await crop(p, pane.locator('[data-testid="agent-composer"]'), 'skedy-composer-typed-4x.png');
      await p.click('[data-testid="insp-pane-agent"] [data-testid="agent-send"]');
      await p.waitForSelector('[data-testid="insp-pane-agent"] [data-testid="agent-accept"]', { timeout: 60000 }); await p.waitForTimeout(1200);
      // the request (its #Piling pill), Skedy's reply and the Proposal card with Accept / Reject, from the request bubble down
      const q = await p.evaluate(() => { const e = [...document.querySelectorAll('[data-testid="insp-pane-agent"] *')].find(e => e.children.length === 0 && /^Add 20% to the duration of all/.test(e.textContent.trim())); if (!e) return null; const b = e.parentElement; b.scrollIntoView({ block: 'start' }); return true; });
      if (!q) throw new Error('request bubble not found');
      await p.waitForTimeout(400);
      const th = await p.evaluate(() => { const pane = document.querySelector('[data-testid="insp-pane-agent"]').getBoundingClientRect(); const e = [...document.querySelectorAll('[data-testid="insp-pane-agent"] *')].find(e => e.children.length === 0 && /^Add 20% to the duration of all/.test(e.textContent.trim())).parentElement.getBoundingClientRect(); const pr = document.querySelector('[data-testid="insp-pane-agent"] [data-testid="agent-proposal"]').getBoundingClientRect(); return { x: pane.x, y: e.top - 8, width: pane.width, height: Math.min(pr.bottom + 8, pane.bottom) - (e.top - 8) }; });
      await clip(p, 'skedy-thread-4x.png', th);
      await crop(p, pane.locator('[data-testid="agent-proposal"]'), 'skedy-proposal-4x.png');
      console.log('    proposal: ' + await textOf(p, '[data-testid="insp-pane-agent"] [data-testid="agent-proposal"]'));
      // "2 Edits proposed", opened: the rows A7 9wd → 11wd, A8 8wd → 10wd and the impact cells
      await pane.getByText('2 Edits proposed').first().click(); await p.waitForTimeout(600);
      const card = pane.locator('[data-testid="agent-impact-table"]').locator('xpath=ancestor::*[.//text()[contains(., "Edits proposed")]][1]');
      await card.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
      await crop(p, card, 'skedy-edits-4x.png');
      console.log('    edits: ' + (await card.innerText()).replace(/\s+/g, ' '));
      await clip(p, 'skedy-gantt-piling-pending-4x.png', box); // nothing has changed yet
      bars.pending = await barsIn(p, box, ['A7', 'A8']);
      await p.click('[data-testid="insp-pane-agent"] [data-testid="agent-accept"]'); await p.waitForTimeout(700);
      await crop(p, p.locator('[data-testid="toast"]').first(), 'skedy-toast-accepted-4x.png');
      console.log('    toast: ' + await textOf(p, '[data-testid="toast"]'));
      await clickAll(p, '[data-testid="toast"] button.x');
      await clip(p, 'skedy-gantt-piling-after-4x.png', box);
      bars.after = await barsIn(p, box, ['A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10']);
      await crop(p, p.locator('[data-testid="kpi-dur"]'), 'skedy-kpi-dur-95-4x.png');
      const ub = await boxOf(p, '[data-testid="hdr-undo"]'), uc = await boxOf(p, '[data-testid="hdr-undo-caret"]'); // the ribbon's Undo, enabled by the Accept
      await clip(p, 'skedy-ribbon-undo-4x.png', { x: ub.x - 10, y: ub.y - 8, width: uc.x + uc.width - ub.x + 20, height: ub.height + 16 });
      console.log('    after Accept: ' + await textOf(p, '[data-testid="kpi-dur"]'));
      await p.click('[data-testid="hdr-undo-caret"]'); await p.waitForTimeout(600);
      const menu = p.locator('[role="menu"]').filter({ hasText: 'Accept' }).first();
      if (await menu.count()) { await crop(p, menu, 'skedy-undo-list-4x.png'); console.log('    undo list: ' + (await menu.innerText()).replace(/\s+/g, ' ')); }
      else console.log('    undo list: menu not found, skipped');
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      await p.click('[data-testid="hdr-undo"]'); await p.waitForTimeout(1200);
      await clip(p, 'skedy-gantt-piling-undone-4x.png', box);
      bars.undone = await barsIn(p, box, ['A7', 'A8']);
      await crop(p, p.locator('[data-testid="kpi-dur"]'), 'skedy-kpi-dur-93-4x.png');
      console.log('    after Undo: ' + await textOf(p, '[data-testid="kpi-dur"]'));
      writeJson('skedy-gantt-bars.json', { note: 'css px inside the skedy-gantt-piling-*-4x.png plates (multiply by 4 for the PNG); taken by tools/capture.mjs skedy-piling', ...bars });
      await ctx.close();
    },
  },
  'skedy-piling-card': {
    files: ['skedy-card-4x.png', 'skedy-card-boxes.json'],
    async run(browser) {
      // the same request on the full Agent page (Assist > Agent): its proposal card is 750 px wide, so the activity names show in full
      const { ctx, p } = await openRiverside(browser, HI);
      await tab(p, 'agent'); await tidy(p); await foldNav(p);
      await p.locator('[data-testid="agent-input"]').first().click(); await p.keyboard.type(PILING); await p.keyboard.press('Escape');
      await p.click('[data-testid="ag-send-pill"]'); await p.waitForSelector('[data-testid="agent-accept"]', { timeout: 60000 }); await p.waitForTimeout(1200);
      const card = p.locator('[data-testid="agent-proposal"]').first();
      await card.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
      await crop(p, card, 'skedy-card-4x.png');
      console.log('    card: ' + (await card.innerText()).replace(/\s+/g, ' '));
      // boxes of the pieces a film cuts out of the card (css px from the card's top left; multiply by 4 for the PNG)
      const boxes = await card.evaluate((c) => {
        const cb = c.getBoundingClientRect(), rel = (e) => { const r = e.getBoundingClientRect(); return { x: +(r.x - cb.x).toFixed(1), y: +(r.y - cb.y).toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; };
        const cell = (t) => [...c.querySelectorAll('td, th')].find(e => e.textContent.trim() === t);
        const text = (t) => [...c.querySelectorAll('*')].find(e => e.children.length === 0 && e.textContent.trim() === t);
        const ink = (e) => { const r = document.createRange(); r.selectNodeContents(e); const b = r.getBoundingClientRect(); return { x: +(b.x - cb.x).toFixed(1), y: +(b.y - cb.y).toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
        const out = { card: rel(c), impact: rel(c.querySelector('[data-testid="agent-impact-table"]')), accept: rel(c.querySelector('[data-testid="agent-accept"]')), reject: rel(text('Reject').closest('button')) };
        for (const t of ['A7 Piling — zone A', 'A8 Piling — zone B', '9wd', '11wd', '8wd', '10wd', 'Activity', 'Before', 'After']) { const e = cell(t); if (e) out[t] = { cell: rel(e), ink: ink(e) }; }
        const fin = text('Finish'); out.finish = { label: ink(fin), box: rel(fin.parentElement) };
        return out;
      });
      writeJson('skedy-card-boxes.json', { note: 'css px inside skedy-card-4x.png (multiply by 4); taken by tools/capture.mjs skedy-piling-card', ...boxes });
      await ctx.close();
    },
  },
  'skedy-piling-narrow': {
    files: ['skedy-reply-narrow-4x.png', 'skedy-reply-narrow.json'],
    async run(browser) {
      // the same request with the docked panel at its narrowest (240 px, dragged by its own separator): the reply wraps short, so the
      // line "Found 2 activities by filtering activities with name piling." can be shown large without re-flowing it
      const { ctx, p } = await openRiverside(browser, HI);
      await ganttWithSkedy(p);
      const sp = await boxOf(p, '[data-testid="insp-split"]');
      await p.mouse.move(sp.x + 3, sp.y + 200); await p.mouse.down(); await p.mouse.move(sp.x + 113, sp.y + 200, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(600);
      console.log('    dock width: ' + Math.round((await boxOf(p, '[data-testid="insp-pane-agent"]')).width) + ' css px');
      await askSkedy(p, PILING);
      // the smallest element that holds the whole sentence (its "2" is a span of its own), outside the Proposal card; the reply box is the
      // first ancestor wider than 150 px
      const box = await p.evaluate(() => {
        const want = 'Found 2 activities by filtering activities with name piling.';
        const pane = document.querySelector('[data-testid="insp-pane-agent"]');
        const els = [...pane.querySelectorAll('*')].filter((e) => !e.closest('[data-testid="agent-proposal"]') && e.textContent.replace(/\s+/g, ' ').includes(want));
        const line = els.filter((e) => ![...e.children].some((c) => c.textContent.replace(/\s+/g, ' ').includes(want))).pop();
        if (!line) return null;
        let reply = line; while (reply && reply.getBoundingClientRect().width < 200) reply = reply.parentElement;
        reply.scrollIntoView({ block: 'center' });
        const rb = reply.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(line);
        return { box: { x: rb.x, y: rb.y, width: rb.width, height: rb.height }, text: line.textContent.replace(/\s+/g, ' ').trim(), lines: [...r.getClientRects()].filter((q) => q.width > 4).map((q) => ({ x: +(q.x - rb.x).toFixed(1), y: +(q.y - rb.y).toFixed(1), w: +q.width.toFixed(1), h: +q.height.toFixed(1) })) };
      });
      if (!box) throw new Error('reply line not found');
      await p.waitForTimeout(300);
      await clip(p, 'skedy-reply-narrow-4x.png', box.box);
      console.log('    line: "' + box.text + '" in ' + box.lines.length + ' line boxes');
      writeJson('skedy-reply-narrow.json', { note: 'css px inside skedy-reply-narrow-4x.png (multiply by 4); taken by tools/capture.mjs skedy-piling-narrow', text: box.text, lines: box.lines });
      await ctx.close();
    },
  },
  'riverside-dcma3-video': {
    files: ['riverside-dcma3.mp4'],
    async run(browser) {
      const rec = await recorder(browser, VLD_MASK), p = rec.p;
      await p.goto(BASE + '/?start=sample', { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => !!document.querySelector('[data-testid="ws-sb-calc"]') && /Riverside Depot — new build/.test(document.body.innerText), null, { timeout: 180000 });
      await p.waitForTimeout(1500);
      await validation(p); await settle(p, 300); await guard(p, { x: 0, y: 0, ...VIEW });
      rec.start(); rec.mark('Validation: #3 Lags 3 / 41 (7.3%) Fail'); await p.waitForTimeout(3000);
      await glide(p, '[data-testid="hdr-group-schedule"]'); await glide(p, '[data-testid="hdr-item-gantt"]'); await p.waitForTimeout(1500); await tidy(p);
      await glide(p, '[data-testid="insp-tab-agent"]'); await p.waitForTimeout(600);
      await ganttFrame(p, 'A21', 'A21'); rec.mark('Gantt, Internals & MEP: Plastering & linings, then Decorations 2 days later'); await p.waitForTimeout(2000);
      await glide(p, '[data-testid="insp-pane-agent"] [data-testid="agent-input"]'); rec.mark('typing to Skedy');
      await p.keyboard.type(DRYING, { delay: 45 }); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
      await glide(p, '[data-testid="insp-pane-agent"] [data-testid="agent-send"]'); rec.mark('send');
      await p.waitForSelector('[data-testid="insp-pane-agent"] [data-testid="agent-accept"]', { timeout: 60000 }); rec.mark('proposal: insert A31 "Plaster drying" (2d) between A24 and A27'); await p.waitForTimeout(3000);
      await glide(p, '[data-testid="insp-pane-agent"] [data-testid="agent-accept"]'); rec.mark('Accept'); await p.waitForTimeout(800);
      await ganttFrame(p, 'A21', 'A21'); rec.mark('Gantt: A31 Plaster drying between A24 and A27, finish unchanged'); await p.waitForTimeout(3000);
      await guard(p, { x: 0, y: 0, ...VIEW });
      await glide(p, '[data-testid="hdr-group-analyse"]'); await glide(p, '[data-testid="hdr-item-valid"]'); await p.waitForTimeout(1200); await tidy(p);
      rec.mark('Validation: #3 Lags 2 / 42 (4.8%) Pass'); await p.waitForTimeout(3500);
      await guard(p, { x: 0, y: 0, ...VIEW });
      await rec.save('riverside-dcma3.mp4');
    },
  },
  'skedy-piling-video': {
    files: ['skedy-piling.mp4'],
    async run(browser) {
      const rec = await recorder(browser), p = rec.p;
      await p.goto(BASE + '/?start=sample', { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => !!document.querySelector('[data-testid="ws-sb-calc"]') && /Riverside Depot — new build/.test(document.body.innerText), null, { timeout: 180000 });
      await p.waitForTimeout(1500);
      await ganttWithSkedy(p); await ganttFrame(p, null, 'A4'); await settle(p, 300); await guard(p, { x: 0, y: 0, ...VIEW });
      rec.start(); rec.mark('Gantt + Skedy docked; Piling — zone A 9wd, zone B 8wd, project 93wd'); await p.waitForTimeout(1500);
      await glide(p, '[data-testid="insp-pane-agent"] [data-testid="agent-input"]'); rec.mark('typing');
      await p.keyboard.type(PILING, { delay: 55 }); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
      await glide(p, '[data-testid="insp-pane-agent"] [data-testid="agent-send"]'); rec.mark('send');
      await p.waitForSelector('[data-testid="insp-pane-agent"] [data-testid="agent-accept"]', { timeout: 60000 }); rec.mark('proposal shown (nothing changed yet)'); await p.waitForTimeout(2500);
      await p.locator('[data-testid="insp-pane-agent"]').getByText('2 Edits proposed').first().click(); rec.mark('2 Edits proposed opened: A7 9wd → 11wd, A8 8wd → 10wd, finish 93wd → 95wd'); await p.waitForTimeout(3000);
      await glide(p, '[data-testid="insp-pane-agent"] [data-testid="agent-accept"]'); rec.mark('Accept: toast "Accepted · 93 → 95 wd", bars grow'); await p.waitForTimeout(3000);
      await glide(p, '[data-testid="hdr-undo-caret"]'); rec.mark('undo list: Accept'); await p.waitForTimeout(1800);
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      await glide(p, '[data-testid="hdr-undo"]'); rec.mark('Undo: back to 93 wd'); await p.waitForTimeout(3000);
      await guard(p, { x: 0, y: 0, ...VIEW });
      await rec.save('skedy-piling.mp4');
    },
  },
});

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
