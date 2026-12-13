// Repeatable before/after bench for the scheduling app.
// Synthetic projects only. Writes JSON and a markdown table.
//   node scripts/bench-pyramid.mjs --label before --runs 5
//   node scripts/bench-pyramid.mjs --smoke
//   node scripts/bench-pyramid.mjs --compare before.json after.json --out ../docs/BENCHMARKS.md
import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';
import { airl, makeCalendar, makeOrder, mulberry32, solveCPM, toXER } from '../src/engine/engine.js';
import { xerToProject } from '../src/io/xer.js';
import { availableParallelism } from 'node:os';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const repoDir = join(appDir, '..');
const WEEK = [1, 1, 1, 1, 1, 1, 1];

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

const smoke = flag('--smoke');
const runs = smoke ? 1 : Math.max(1, Number(opt('--runs', '5')) || 5);
const label = opt('--label', smoke ? 'smoke' : 'latest');
const outDir = opt('--out-dir', join(repoDir, 'docs', 'benchmarks'));
const skipUi = smoke || flag('--skip-ui');
const skipTrust = flag('--skip-trust');
const skipBuild = smoke || flag('--skip-build');

function synth(n, seed = 1) {
  const rnd = mulberry32(seed);
  const width = 40;
  const maxDur = 5;
  const depth = Math.ceil(n / width);
  const horizon = depth * maxDur + 32;
  const activities = [];
  for (let i = 0; i < n; i++) {
    const layer = Math.floor(i / width);
    const preds = [];
    if (layer > 0) {
      const base = (layer - 1) * width;
      const prevCount = Math.min(width, n - base);
      const p = base + (i % prevCount);
      preds.push({ id: 'A' + p, type: 'FS', lag: 0 });
      if (rnd() < 0.15 && prevCount > 1) {
        const q = base + ((i + 7) % prevCount);
        if (q !== p) preds.push({ id: 'A' + q, type: 'FS', lag: 0 });
      }
    }
    activities.push({
      id: 'A' + i,
      name: 'Activity ' + i,
      dur: 1 + Math.floor(rnd() * maxDur),
      preds,
      req: i % 7 === 0 ? { R1: 1 } : {},
      cal: 'all7',
    });
  }
  return {
    key: 'synth-' + n,
    name: 'Synthetic ' + n,
    unit: 'd',
    horizon,
    defaultCal: 'all7',
    calendars: { all7: makeCalendar('all7', 'Continuous', WEEK, 0, horizon) },
    resources: [{ id: 'R1', name: 'Crew', cap: 8, rate: 100 }],
    activities,
    dayCost: 0,
    deadlineWd: null,
    penaltyPerDay: 0,
    currency: 'USD',
  };
}

function quantile(sorted, p) {
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
  return sorted[i];
}

function summarise(samples) {
  const s = samples.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!s.length) return { n: 0, median: null, min: null, max: null, p90: null };
  return { n: s.length, median: s[Math.floor((s.length - 1) / 2)], min: s[0], max: s[s.length - 1], p90: quantile(s, 0.9) };
}

function timeCalls(fn, n) {
  fn();
  const samples = [];
  let errors = 0;
  let work = null;
  let cpuMs = 0;
  let wallMs = 0;
  for (let i = 0; i < n; i++) {
    const cpu0 = process.cpuUsage();
    const t0 = performance.now();
    let result;
    try { result = fn(); } catch (e) { errors++; work = { ok: false, error: String(e.message || e).slice(0, 200) }; continue; }
    const wall = performance.now() - t0;
    const cpu = process.cpuUsage(cpu0);
    cpuMs += (cpu.user + cpu.system) / 1000;
    wallMs += wall;
    if (!result || result.ok === false) { errors++; work = { ok: false, error: result && result.error }; continue; }
    samples.push(wall);
    work = result.work;
  }
  const stats = summarise(samples);
  const ratio = wallMs >= 20 ? cpuMs / wallMs : null;
  const limiter = ratio == null
    ? 'under 20 ms total, shorter than the CPU timer'
    : 'one JS thread, cpu/wall ' + ratio.toFixed(2) + ' across ' + n + ' runs';
  return { ...stats, errors, work, limiter, unit: 'ms', higherBetter: false };
}

function metric(id, title, extra) {
  return { id, title, ...extra };
}

function engineMetrics() {
  const sizes = smoke ? [100] : [100, 1000, 10000];
  const out = [];
  for (const n of sizes) {
    const project = synth(n, 1);
    const cpm = timeCalls(() => {
      const res = solveCPM(project);
      return { ok: !!(res && res.ok && res.makespan > 0), error: res && res.error, work: { ok: !!(res && res.ok), makespan: res && res.makespan, activities: n } };
    }, runs);
    out.push(metric('cpm_' + n, 'Recalculate, ' + n + ' activities', { ...cpm, note: 'solveCPM on a generated layered network. This is the calculation F9 runs in JS, not the Gantt repaint.' }));
    const solved = solveCPM(project);
    const order = solved.ok ? makeOrder(project, 'LST', 1, solved) : [];
    const level = timeCalls(() => {
      const res = airl(project, order);
      return { ok: !!(res && res.ok && res.makespan > 0), error: res && res.error, work: { ok: !!(res && res.ok), makespan: res && res.makespan, activities: n } };
    }, n >= 10000 && !smoke ? Math.min(runs, 3) : runs);
    out.push(metric('level_' + n, 'Level, ' + n + ' activities', { ...level, note: 'airl given an LST order from the CPM above. One pass, not the search.' }));
  }
  if (!smoke) {
    for (const n of [100, 1000]) {
      const project = synth(n, 2);
      const solved = solveCPM(project);
      const exp = timeCalls(() => {
        const text = toXER(project, solved, { start: '2024-01-01', cpm: solved });
        return { ok: typeof text === 'string' && text.startsWith('ERMHDR'), work: { ok: true, bytes: text.length } };
      }, runs);
      out.push(metric('xer_export_' + n, 'XER export, ' + n + ' activities', exp));
      const text = toXER(project, solved, { start: '2024-01-01', cpm: solved });
      const imp = timeCalls(() => {
        const back = xerToProject(text);
        const got = back && back.project && back.project.activities ? back.project.activities.length : 0;
        return { ok: got === n, work: { ok: got === n, activities: got } };
      }, runs);
      out.push(metric('xer_import_' + n, 'XER import, ' + n + ' activities', imp));
    }
  }
  return out;
}

function walk(dir, pred, acc = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === 'coverage') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, pred, acc);
    else if (pred(name)) acc.push(p);
  }
  return acc;
}

function stripCode(text) {
  let out = '';
  let i = 0;
  let inStr = null;
  let inBlock = false;
  while (i < text.length) {
    const c = text[i];
    const n = text[i + 1];
    if (inBlock) {
      if (c === '*' && n === '/') { inBlock = false; out += '  '; i += 2; continue; }
      out += c === '\n' ? '\n' : ' ';
      i++;
      continue;
    }
    if (inStr) {
      if (c === '\\') { out += '  '; i += 2; continue; }
      if (c === inStr) { inStr = null; out += ' '; i++; continue; }
      out += c === '\n' ? '\n' : ' ';
      i++;
      continue;
    }
    if (c === '/' && n === '/') { while (i < text.length && text[i] !== '\n') { out += ' '; i++; } continue; }
    if (c === '/' && n === '*') { inBlock = true; out += '  '; i += 2; continue; }
    if (c === "'" || c === '"' || c === '`') { inStr = c; out += ' '; i++; continue; }
    out += c;
    i++;
  }
  return out;
}

function trustMetrics() {
  const src = join(appDir, 'src');
  const files = walk(src, (n) => /\.(js|jsx|ts|tsx)$/.test(n));
  let anyCount = 0;
  let dupWindows = 0;
  const seen = new Map();
  for (const file of files) {
    const raw = readFileSync(file, 'utf8');
    const code = stripCode(raw);
    anyCount += (code.match(/:\s*any\b|as any\b|@type\s*\{\s*any\s*\}/g) || []).length;
    if (smoke) continue;
    const lines = code.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('import ') && !l.startsWith('export '));
    for (let i = 0; i + 12 <= lines.length; i += 6) {
      const key = lines.slice(i, i + 12).join('\n');
      if (key.length < 80) continue;
      const hit = seen.get(key);
      if (!hit) seen.set(key, file);
      else if (hit !== file) dupWindows++;
    }
  }
  const pkg = JSON.parse(readFileSync(join(appDir, 'package.json'), 'utf8'));
  const testScripts = Object.keys(pkg.scripts).filter(k => k.startsWith('test:')).length;
  const rulesPath = join(repoDir, 'docs', 'rules', 'rules.json');
  let rules = { configured: false };
  try {
    const body = JSON.parse(readFileSync(rulesPath, 'utf8'));
    rules = { configured: true, rules: Array.isArray(body.rules) ? body.rules.length : 0 };
  } catch { /* absent on the before run */ }
  const tsconfig = join(appDir, 'tsconfig.json');
  let types = { configured: false };
  try { JSON.parse(readFileSync(tsconfig, 'utf8')); types = { configured: true }; } catch { /* absent */ }
  return [
    metric('test_scripts', 'npm test:* scripts', { n: 1, median: testScripts, min: testScripts, max: testScripts, p90: testScripts, errors: 0, unit: 'count', higherBetter: true, limiter: 'package.json keys', work: { ok: true, count: testScripts } }),
    metric('explicit_any', 'Explicit any annotations', { n: 1, median: anyCount, min: anyCount, max: anyCount, p90: anyCount, errors: 0, unit: 'count', higherBetter: false, limiter: 'text scan of src after comments and strings are blanked', work: { ok: true, count: anyCount }, note: 'A JS file has no any type. The count is annotations, not untyped variables.' }),
    metric('rules_configured', 'Rule runner present', { n: 1, median: rules.configured ? 1 : 0, min: rules.configured ? 1 : 0, max: rules.configured ? 1 : 0, p90: rules.configured ? 1 : 0, errors: 0, unit: 'bool', higherBetter: true, limiter: 'docs/rules/rules.json', work: rules }),
    metric('types_configured', 'Strict TypeScript project present', { n: 1, median: types.configured ? 1 : 0, min: types.configured ? 1 : 0, max: types.configured ? 1 : 0, p90: types.configured ? 1 : 0, errors: 0, unit: 'bool', higherBetter: true, limiter: 'app/tsconfig.json', work: types }),
    metric('dup_windows', 'Duplicated 12-line windows', { n: 1, median: smoke ? null : dupWindows, min: smoke ? null : dupWindows, max: smoke ? null : dupWindows, p90: smoke ? null : dupWindows, errors: 0, unit: 'count', higherBetter: false, limiter: 'hash of non-import lines, step 6', work: { ok: !smoke, count: dupWindows }, note: smoke ? 'skipped in smoke' : 'Overlapping windows, so the count is a ceiling, not a clone-tool score.' }),
  ];
}

function runCmd(args, timeout, extraEnv) {
  const r = spawnSync(args[0], args.slice(1), { cwd: appDir, timeout, encoding: 'utf8', maxBuffer: 20_000_000, env: { ...process.env, ...extraEnv } });
  return { status: r.status, error: r.error ? r.error.message : '', tail: ((r.stdout || '') + '\n' + (r.stderr || '')).slice(-1500) };
}

function bundleMetric() {
  if (skipBuild) return metric('bundle_js_css', 'JS and CSS bundle', { n: 0, median: null, errors: 0, unit: 'bytes', higherBetter: false, note: 'skipped', work: { ok: false } });
  const built = runCmd(['npm', 'run', 'build'], 300000, { NODE_OPTIONS: '--max-old-space-size=8192' });
  if (built.status !== 0) {
    return metric('bundle_js_css', 'JS and CSS bundle', { n: 1, median: null, errors: 1, unit: 'bytes', higherBetter: false, work: { ok: false, error: built.error || built.tail.slice(-400) }, note: 'npm run build failed' });
  }
  const assets = join(appDir, 'dist', 'assets');
  let bytes = 0;
  let files = 0;
  try {
    for (const name of readdirSync(assets)) {
      if (!/\.(js|css)$/.test(name)) continue;
      bytes += statSync(join(assets, name)).size;
      files++;
    }
  } catch (e) {
    return metric('bundle_js_css', 'JS and CSS bundle', { n: 1, median: null, errors: 1, unit: 'bytes', higherBetter: false, work: { ok: false, error: String(e.message) } });
  }
  return metric('bundle_js_css', 'JS and CSS bundle', { n: 1, median: bytes, min: bytes, max: bytes, p90: bytes, errors: 0, unit: 'bytes', higherBetter: false, limiter: 'sum of dist/assets js and css after vite build', work: { ok: files > 0, files, bytes } });
}

async function uiMetrics() {
  if (skipUi) return [];
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch (e) {
    return [metric('ui', 'Browser metrics', { n: 0, median: null, errors: 1, unit: 'ms', work: { ok: false, error: String(e.message) }, note: 'playwright did not load' })];
  }
  const port = 4179;
  const base = 'http://127.0.0.1:' + port;
  const { spawn } = await import('node:child_process');
  const child = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: appDir, stdio: 'ignore', detached: true });
  let browser;
  try {
    let up = false;
    for (let i = 0; i < 40; i++) {
      try { const r = await fetch(base); if (r.ok) { up = true; break; } } catch { /* not yet */ }
      await new Promise(r => setTimeout(r, 250));
    }
    if (!up) return [metric('ui_server', 'Preview server', { n: 1, median: null, errors: 1, unit: 'ms', work: { ok: false }, note: 'vite preview did not answer on ' + base })];
    browser = await chromium.launch();
    const samples = { load: [], paint: [], open: [], scroll: [], zoom: [], type: [], view: [], heap: [] };
    let errors = 0;
    for (let i = 0; i < runs; i++) {
      const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
      const page = await ctx.newPage();
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));
      const t0 = performance.now();
      await page.goto(base + '#tab=gantt', { waitUntil: 'load' });
      await page.waitForSelector('.gtop', { timeout: 20000 });
      const nav = await page.evaluate(() => {
        const n = performance.getEntriesByType('navigation')[0];
        const paints = performance.getEntriesByType('paint');
        const fp = paints.find(p => p.name === 'first-contentful-paint') || paints[0];
        const app = window.__wsApp;
        const acts = app && app.project && app.project.activities ? app.project.activities.length : 0;
        return { load: n ? n.loadEventEnd : null, paint: fp ? fp.startTime : null, acts };
      });
      if (nav.load == null) errors++;
      else {
        samples.load.push(nav.load);
        if (nav.paint != null) samples.paint.push(nav.paint);
      }
      const heap = await page.evaluate(() => {
        const m = performance.memory;
        return m ? m.usedJSHeapSize : null;
      }).catch(() => null);
      if (heap) samples.heap.push(heap);
      await ctx.close();
      if (pageErrors.length) errors++;
    }
    // One interactive session for open, scroll, zoom, type, and view switch.
    const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(base + '#tab=projects', { waitUntil: 'load' });
    await page.waitForSelector('.gtop', { timeout: 20000 });
    await page.waitForSelector('[data-testid="catalog-card-DEMO-J30"]', { timeout: 15000 });
    const openSamples = [];
    for (let i = 0; i < runs; i++) {
      try {
        await page.goto(base + '#tab=projects', { waitUntil: 'load' });
        const card = page.locator('[data-testid="catalog-card-DEMO-J30"]');
        await card.waitFor({ timeout: 15000 });
        const t0 = performance.now();
        await card.click();
        const just = page.locator('button:text-is("Just open")');
        if (await just.count()) await just.click();
        await page.waitForSelector('[data-testid="version-picker"], [data-testid="gantt-scroll"]', { timeout: 20000 });
        openSamples.push(performance.now() - t0);
      } catch { /* this open did not finish */ }
    }
    await page.goto(base + '#tab=gantt', { waitUntil: 'load' });
    await page.waitForSelector('[data-testid="gantt-scroll"]', { timeout: 20000 }).catch(() => {});
    for (let i = 0; i < runs; i++) {
      try {
        const frame = await page.evaluate(async () => {
          const el = document.querySelector('[data-testid="gantt-scroll"]');
          if (!el) return null;
          const gaps = [];
          let last = performance.now();
          await new Promise(resolve => {
            let steps = 0;
            const tick = (t) => {
              gaps.push(t - last);
              last = t;
              el.scrollTop += 120;
              steps++;
              if (steps < 30) requestAnimationFrame(tick);
              else resolve();
            };
            requestAnimationFrame(tick);
          });
          gaps.shift();
          gaps.sort((a, b) => a - b);
          return gaps.length ? gaps[Math.floor((gaps.length - 1) / 2)] : null;
        });
        if (frame != null) samples.scroll.push(frame);
        const zoomOut = page.locator('[data-testid="gantt-zoom-out"]');
        const zoomIn = page.locator('[data-testid="gantt-zoom-in"]');
        const zoom = (await zoomOut.count() && await zoomOut.isEnabled()) ? zoomOut : zoomIn;
        if (await zoom.count() && await zoom.isEnabled()) {
          const z0 = performance.now();
          await zoom.click({ timeout: 5000 });
          await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
          samples.zoom.push(performance.now() - z0);
        }
      } catch { /* this gesture did not complete */ }
    }
    await page.goto(base + '#tab=data', { waitUntil: 'load' });
    const cell = page.locator('[data-testid^="dur-"]').first();
    await cell.waitFor({ timeout: 15000 }).catch(() => {});
    if (await cell.count()) {
      await cell.click();
      for (const ch of ['3', '4', '5', '6', '7']) {
        await page.evaluate(() => {
          const el = document.activeElement;
          window.__t0 = performance.now();
          window.__t1 = null;
          el.addEventListener('input', () => { window.__t1 = performance.now(); }, { once: true });
        });
        await page.keyboard.press(ch);
        await page.waitForFunction(() => window.__t1 != null, null, { timeout: 2000 }).catch(() => {});
        const dt = await page.evaluate(() => (window.__t1 == null ? null : window.__t1 - window.__t0));
        if (dt != null) samples.type.push(dt);
      }
    }
    for (let i = 0; i < runs; i++) {
      await page.evaluate(() => { location.hash = '#tab=projects'; });
      await page.waitForFunction(() => !document.querySelector('[data-testid="gantt-scroll"]'), null, { timeout: 8000 }).catch(() => {});
      const ms = await page.evaluate(() => new Promise(resolve => {
        const t0 = performance.now();
        const mo = new MutationObserver(() => {
          if (document.querySelector('[data-testid="gantt-scroll"]')) { mo.disconnect(); resolve(performance.now() - t0); }
        });
        mo.observe(document.body, { childList: true, subtree: true });
        location.hash = '#tab=gantt';
        setTimeout(() => { mo.disconnect(); resolve(null); }, 8000);
      }));
      if (ms != null && ms > 0) samples.view.push(ms);
    }
    await ctx.close();
    const row = (id, title, list, note) => {
      const s = summarise(list);
      return metric(id, title, { ...s, errors: list.length ? 0 : 1, unit: id === 'ui_heap' ? 'bytes' : 'ms', higherBetter: false, work: { ok: list.length > 0, samples: list.length }, note, limiter: 'Playwright on vite preview of the production build' });
    };
    return [
      row('ui_load', 'Cold load', samples.load, 'Navigation loadEventEnd on a fresh context, built-in demo.'),
      row('ui_paint', 'First contentful paint', samples.paint, 'PerformancePaintTiming on the same load.'),
      row('ui_open', 'Open the J30 demo', openSamples, 'Click the catalog card and Just open, until the version picker or the Gantt.'),
      row('ui_scroll', 'Gantt scroll frame', samples.scroll, 'Median frame gap while scrolling gantt-scroll. One number per gesture.'),
      row('ui_zoom', 'Gantt zoom click', samples.zoom, 'Click the enabled zoom control, then two frames. Zoom in starts disabled at the closest step.'),
      row('ui_type', 'Type into a duration cell', samples.type, 'Median and p90 are on the samples. Includes Playwright key delivery.'),
      row('ui_view', 'Switch to the Gantt', samples.view, 'Hash change until gantt-scroll is in the document.'),
      row('ui_heap', 'JS heap after load', samples.heap, 'performance.memory.usedJSHeapSize when Chromium exposes it.'),
    ];
  } catch (e) {
    return [metric('ui', 'Browser metrics', { n: 0, median: null, errors: 1, unit: 'ms', work: { ok: false, error: String(e && e.message || e).slice(0, 300) }, note: 'UI bench failed' })];
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (child && child.pid) { try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child.kill('SIGTERM'); } catch { /* already gone */ } } }
  }
}

function fmt(n, unit) {
  if (n == null || !Number.isFinite(n)) return '';
  if (unit === 'bytes') return n >= 1_000_000 ? (n / 1_000_000).toFixed(2) + ' MB' : Math.round(n) + ' B';
  if (unit === 'ms') return n >= 100 ? n.toFixed(0) + ' ms' : n.toFixed(1) + ' ms';
  if (unit === 'bool') return n ? 'yes' : 'no';
  return String(Math.round(n));
}

function markdown(doc) {
  const lines = ['# Bench ' + doc.label, '', 'Commit `' + doc.commit + '`. Node ' + doc.node + '. ' + doc.cores + ' cores. Load ' + doc.load + '.', '', 'Each timed row is the median of ' + doc.runs + ' runs after one warmup, unless the row says otherwise. Generated schedules only.', '', '| Metric | Median | Min | Max | p90 | Errors |', '| --- | ---: | ---: | ---: | ---: | ---: |'];
  for (const m of doc.metrics) {
    lines.push('| ' + m.title + ' | ' + fmt(m.median, m.unit) + ' | ' + fmt(m.min, m.unit) + ' | ' + fmt(m.max, m.unit) + ' | ' + fmt(m.p90, m.unit) + ' | ' + (m.errors || 0) + ' |');
  }
  lines.push('', '## Notes', '');
  for (const m of doc.metrics) {
    if (m.note || m.limiter) lines.push('- ' + m.title + '. ' + [m.limiter, m.note].filter(Boolean).join(' '));
  }
  lines.push('');
  return lines.join('\n');
}

function compare(before, after) {
  const byId = new Map(after.metrics.map(m => [m.id, m]));
  const rows = [];
  for (const b of before.metrics) {
    const a = byId.get(b.id);
    const bv = b.median;
    const av = a ? a.median : null;
    let pct = null;
    let verdict = 'not measured';
    if (bv != null && av != null && Number.isFinite(bv) && Number.isFinite(av)) {
      if (bv === 0 && av === 0) { pct = 0; verdict = 'same'; }
      else if (bv === 0) { pct = null; verdict = av > 0 ? (b.higherBetter ? 'better' : 'worse') : 'same'; }
      else {
        pct = ((av - bv) / Math.abs(bv)) * 100;
        const timeLike = b.unit === 'ms';
        const gap = Math.abs(av - bv);
        const spread = Math.max((b.max ?? bv) - (b.min ?? bv), a && a.max != null ? a.max - a.min : 0);
        if (timeLike && b.n > 1 && a.n > 1 && gap <= spread) verdict = 'noise';
        else if (Math.abs(pct) < 0.05) verdict = 'same';
        else verdict = (b.higherBetter ? pct > 0 : pct < 0) ? 'better' : 'worse';
      }
    }
    rows.push({ title: b.title, unit: b.unit, before: bv, after: av, pct, verdict, higherBetter: !!b.higherBetter });
  }
  return rows;
}

function compareMarkdown(before, after, rows) {
  const color = { better: '#137333', worse: '#c5221f', noise: '#5f6368', same: '#5f6368', 'not measured': '#5f6368' };
  const lines = ['# Before and after', '', 'Before is `' + before.label + '` at `' + before.commit + '`. After is `' + after.label + '` at `' + after.commit + '`.', '', 'A timed row whose gap sits inside the run-to-run spread is noise. Lower is better for times, bytes, and error counts. Higher is better for counts of tests and for a check that was missing.', '', '<table>', '<thead><tr><th>Metric</th><th>Before</th><th>After</th><th>Change</th></tr></thead>', '<tbody>'];
  for (const r of rows) {
    const pct = r.pct == null ? '' : (r.pct > 0 ? '+' : '') + r.pct.toFixed(1) + '%';
    const label = r.verdict === 'noise' ? 'no measurable difference' : r.verdict;
    lines.push('<tr><td>' + r.title + '</td><td>' + fmt(r.before, r.unit) + '</td><td>' + fmt(r.after, r.unit) + '</td><td style="color:' + (color[r.verdict] || '#5f6368') + '">' + [pct, label].filter(Boolean).join(' ') + '</td></tr>');
  }
  lines.push('</tbody></table>', '');
  return lines.join('\n');
}

function git(args) {
  const r = spawnSync('git', args, { cwd: repoDir, encoding: 'utf8' });
  return (r.stdout || '').trim();
}

export function budgetFails(beforeMetrics, afterMetrics, { timeFactor = 3, bundleFactor = 1.05 } = {}) {
  const fails = [];
  const byId = new Map(afterMetrics.map(m => [m.id, m]));
  for (const b of beforeMetrics) {
    if (!/^(cpm_|level_|xer_|bundle_)/.test(b.id)) continue;
    const a = byId.get(b.id);
    if (!a || a.errors || a.median == null) { fails.push(b.id + ' did not complete'); continue; }
    if (b.median == null) continue;
    const factor = b.unit === 'bytes' ? bundleFactor : timeFactor;
    const gap = a.median - b.median;
    const spread = Math.max(0, (b.max ?? b.median) - (b.min ?? b.median));
    if (b.unit === 'ms' && b.n > 1 && gap <= spread) continue;
    if (a.median > b.median * factor) fails.push(b.id + ' ' + Math.round(b.median) + ' -> ' + Math.round(a.median) + ' exceeds x' + factor);
  }
  return fails;
}

function selfTestBudget() {
  const before = [{ id: 'bundle_js_css', median: 100, min: 100, max: 100, n: 1, unit: 'bytes', errors: 0 }];
  const broken = budgetFails(before, [{ id: 'bundle_js_css', median: null, errors: 1, unit: 'bytes' }]);
  const held = budgetFails(before, [{ id: 'bundle_js_css', median: 104, errors: 0, unit: 'bytes', n: 1, min: 104, max: 104 }]);
  const over = budgetFails(before, [{ id: 'bundle_js_css', median: 200, errors: 0, unit: 'bytes', n: 1, min: 200, max: 200 }]);
  if (broken.length !== 1 || held.length !== 0 || over.length !== 1) {
    console.error('budget self-test failed', { broken, held, over });
    process.exit(1);
  }
  console.log('budget self-test passed');
}

async function main() {
  if (flag('--compare')) {
    const files = argv.filter(a => a.endsWith('.json'));
    if (files.length < 2) { console.error('usage: --compare before.json after.json --out docs/BENCHMARKS.md'); process.exit(2); }
    const before = JSON.parse(readFileSync(files[0], 'utf8'));
    const after = JSON.parse(readFileSync(files[1], 'utf8'));
    const rows = compare(before, after);
    const md = compareMarkdown(before, after, rows);
    const dest = opt('--out', join(repoDir, 'docs', 'BENCHMARKS.md'));
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, md);
    console.log('wrote ' + dest);
    return;
  }
  const load = spawnSync('uptime', [], { encoding: 'utf8' }).stdout.trim();
  const doc = {
    label,
    commit: git(['rev-parse', '--short', 'HEAD']),
    node: process.version,
    cores: String(availableParallelism()),
    load,
    runs,
    smoke,
    generated: true,
    metrics: [],
  };
  doc.metrics.push(...engineMetrics());
  if (!skipTrust) doc.metrics.push(...trustMetrics());
  doc.metrics.push(bundleMetric());
  doc.metrics.push(...await uiMetrics());
  mkdirSync(outDir, { recursive: true });
  const jsonPath = join(outDir, label + '.json');
  const mdPath = join(outDir, label + '.md');
  writeFileSync(jsonPath, JSON.stringify(doc, null, 2) + '\n');
  writeFileSync(mdPath, markdown(doc));
  console.log('wrote ' + relative(repoDir, jsonPath) + ' and ' + relative(repoDir, mdPath));
  const bad = doc.metrics.filter(m => m.id.startsWith('cpm_') && (m.errors || !m.work || !m.work.ok));
  if (bad.length) { console.error('CPM work did not complete'); process.exit(1); }
  if (argv.includes('--gate')) {
    const before = JSON.parse(readFileSync(opt('--gate', join(repoDir, 'docs', 'benchmarks', 'before.json')), 'utf8'));
    const fails = budgetFails(before.metrics, doc.metrics, {
      timeFactor: Number(opt('--time-factor', '3')),
      bundleFactor: Number(opt('--bundle-factor', '1.05')),
    });
    if (fails.length) { console.error('benchmark budget exceeded\n' + fails.join('\n')); process.exit(1); }
    console.log('benchmark budget held');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (flag('--self-test')) selfTestBudget();
  else main();
}
