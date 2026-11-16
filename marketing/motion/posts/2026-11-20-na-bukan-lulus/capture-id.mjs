#!/usr/bin/env node
// One-off capture for the 2026-11-20 film (review round 1): the strict DCMA 14 on the Riverside Depot sample with the app in Bahasa Indonesia.
// Masking copied from marketing/motion/tools/capture.mjs (not imported: another builder is editing that file). Writes to marketing/motion/materials/:
//   riverside-dcma14-id-panel.png   the whole window (masked), for reference
//   riverside-dcma14-id-checks.png  the column header to the end of #14
//   riverside-dcma14-id-row11.png, -row13.png, -row14.png   one N/A row each
// ASSUMES a dev server on SOLV_URL (default http://127.0.0.1:33142), started with an empty library and no P6 folder:
//   cd app && SCHEDMATE_LIBRARY_DIR=$(mktemp -d) AIRL_P6_DIR=/nonexistent npx vite --port 33142 --strictPort --host 127.0.0.1
// Data: only the engine's own sample (?start=sample, Riverside Depot — new build), on a fresh browser profile. Nothing is saved or downloaded.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');                       // marketing/motion
const OUT = path.join(ROOT, 'materials');
const BASE = (process.env.SOLV_URL || 'http://127.0.0.1:33142').replace(/\/$/, '');
const VIEW = { width: 1440, height: 900 };
const NEUTRAL = [[0, 0], [1110, 165], [1439, 899]];
function loadPlaywright() {
  for (const from of [import.meta.url, path.join(ROOT, '../../app/package.json')]) { try { return createRequire(from)('playwright'); } catch { /* next */ } }
  throw new Error('playwright not found');
}
const { chromium } = loadPlaywright();

// the masks of tools/capture.mjs (avatar / initials, the user label, the PlanLab ribbon button and card) and its Validation-tab extras
// (the "Acumen Fuse" sentence and the right rail), hidden with visibility so nothing moves
const MASK = ['[data-testid="settings-toggle"]', '[data-testid="ws-sb-p6-user"]', '[data-testid="hdr-item-planlab"]', '[data-testid="mode-planlab"]',
  '[data-testid="valid-lead"]', '.vld-rail'];
async function mask(p) {
  await p.evaluate((sel) => { if (document.getElementById('cap-mask')) return; const st = document.createElement('style'); st.id = 'cap-mask'; st.textContent = sel.join(',') + '{visibility:hidden !important}'; document.head.appendChild(st); }, MASK);
}
// refuses a capture whose area still shows a masked element, PlanLab, an e-mail-like string or a "User You" label
async function guard(p, box) {
  const hits = await p.evaluate(({ box, sel }) => {
    const shown = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && r.right > box.x && r.x < box.x + box.width && r.bottom > box.y && r.y < box.y + box.height; };
    const out = [...document.querySelectorAll(sel.join(','))].filter(shown).map(e => e.getAttribute('data-testid') || e.className);
    for (const e of document.querySelectorAll('body *')) if (e.children.length === 0 && /PlanLab|@[\w-]+\.\w|User You|Pengguna Anda/i.test(e.textContent) && shown(e)) out.push('text: ' + e.textContent.trim().slice(0, 40));
    return out;
  }, { box, sel: MASK });
  if (hits.length) throw new Error('mask check failed: ' + hits.join(' | '));
}
async function settle(p, ms = 700) {
  await mask(p);
  for (const xy of NEUTRAL) { await p.mouse.move(...xy); await p.waitForTimeout(600); if (!(await p.locator('[data-testid="wq-tipbubble"]:visible').count())) break; }
  await p.evaluate(() => { getSelection().removeAllRanges(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); return document.fonts.ready; });
  await p.waitForTimeout(ms);
}
const size = (f) => { const b = readFileSync(f); return b.readUInt32BE(16) + 'x' + b.readUInt32BE(20); };
async function clip(p, name, box) {
  await settle(p);
  const c = { x: Math.max(0, Math.round(box.x)), y: Math.max(0, Math.round(box.y)) };
  c.width = Math.min(VIEW.width - c.x, Math.round(box.width)); c.height = Math.min(VIEW.height - c.y, Math.round(box.height));
  await guard(p, c);
  const f = path.join(OUT, name); await p.screenshot({ path: f, clip: c });
  console.log('  ✓ materials/' + name + '  ' + size(f) + '  ' + Math.round(statSync(f).size / 1024) + ' KB');
}
async function clickAll(p, sel) { const l = p.locator(sel); for (let i = 0, n = await l.count(); i < n; i++) if (await l.nth(i).isVisible().catch(() => false)) await l.nth(i).click().catch(() => {}); }

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, locale: 'id-ID' });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate_locale', 'id'); } catch (e) { /* none */ } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.dismiss().catch(() => {}));
  await p.goto(BASE + '/?start=sample', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => !!document.querySelector('[data-testid="ws-sb-calc"]') && /Riverside Depot/.test(document.body.innerText), null, { timeout: 180000 });
  await p.waitForTimeout(1500);
  console.log('  html lang: ' + await p.evaluate(() => document.documentElement.lang));
  // Analyse › Validation (the strict DCMA 14 table)
  await p.click('[data-testid="hdr-group-analyse"]'); await p.click('[data-testid="hdr-item-valid"]'); await p.waitForTimeout(2500);
  for (const s of ['ol-rec-dismiss', 'ws-fav-dismiss', 'bp-close']) await clickAll(p, '[data-testid="' + s + '"]');
  for (let i = 0; i < 6; i++) { const l = p.locator('[data-testid^="insp-pane-close-"]:visible'); if (!(await l.count())) break; await l.first().click().catch(() => {}); await p.waitForTimeout(250); }
  await clickAll(p, '[data-testid="nav-fold"]');
  await p.waitForFunction(() => [...document.querySelectorAll('[data-testid="dcma-rule"]')].some(e => /^#14\b/.test(e.textContent.trim())), null, { timeout: 60000 });
  await p.waitForTimeout(800);
  const rows = await p.evaluate(() => [...document.querySelectorAll('[data-testid="dcma-rule"]')].map(e => { const r = e.closest('.vld-tr'); return r ? r.innerText.replace(/\s+/g, ' ').trim() : e.textContent.trim(); }));
  console.log('  rows:\n    ' + rows.join('\n    '));
  await settle(p); await guard(p, { x: 0, y: 0, ...VIEW });
  await p.screenshot({ path: path.join(OUT, 'riverside-dcma14-id-panel.png') }); console.log('  ✓ materials/riverside-dcma14-id-panel.png');
  const box = (re, fromHeader) => p.evaluate(({ re, fromHeader }) => {
    const b = [...document.querySelectorAll('[data-testid="dcma-rule"]')].find(e => new RegExp(re).test(e.textContent.trim()));
    const row = b && b.closest('.vld-tr'); if (!row) return null;
    const r = row.getBoundingClientRect(), top = fromHeader ? document.querySelector('[data-testid="valid-health"] .vld-th').getBoundingClientRect().top : r.top;
    return { x: r.x, y: top, width: r.width, height: r.bottom - top };
  }, { re, fromHeader });
  await clip(p, 'riverside-dcma14-id-checks.png', await box('^#14\\b', true));
  for (const n of [11, 13, 14]) await clip(p, 'riverside-dcma14-id-row' + n + '.png', await box('^#' + n + '\\b'));
  if (errs.length) console.log('  page errors: ' + errs.slice(0, 3).join(' | '));
  await ctx.close();
} finally { await browser.close(); }
