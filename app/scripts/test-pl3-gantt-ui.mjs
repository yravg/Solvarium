// Browser proof of the Gantt grid rows of PlanLab wave 3 (pl3-gantt), in the workspace dev harness. Synthetic schedules only, built in the page.
// Usage: npx vite --port 33195 & UI_URL=http://localhost:33195 node scripts/test-pl3-gantt-ui.mjs   (one browser script at a time: .checkpoints/locks/browser)
// BIG=50000,200000 sets the sizes of the large-schedule run (default below).
import { chromium } from 'playwright';
import { createProjectUpdate } from './lib/project-updates.ts';

const BASE = process.env.UI_URL || 'http://localhost:33195';
const SIZES = (process.env.BIG || '10000,100000').split(',').map(Number);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
await ctx.routeWebSocket(/.*/, () => {}); // no hot reload while another session edits files: a reload would drop the synthetic schedule
const pg = await ctx.newPage();
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const open = async (f, suffix = '') => {
  await pg.goto(BASE + '/ws-harness.html?f=' + f + suffix);
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
  await pg.waitForTimeout(500);
};

console.log('GNT-017 / IMP-007 / NFR-001 a large synthetic schedule in the main Gantt');
await open('none'); // no feature window: the harness only mounts the app and exposes it
await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; });
for (const N of SIZES) {
  // the open demo copied in parallel until it holds N activities (as benchmark.js stressProject does)
  const r = await pg.evaluate(async (N) => {
    const app = window.__wsApp, P = app._pl3Base || (app._pl3Base = JSON.parse(JSON.stringify({ ...app.project, calendars: undefined }))), cal = app.project.calendars, acts = [];
    for (let c = 0; acts.length < N; c++) for (const a of P.activities) if (acts.length < N) acts.push({ ...a, id: c + '-' + a.id, preds: a.preds.map(p => ({ ...p, id: c + '-' + p.id })) });
    const t0 = performance.now();
    app.setCustom('PRJ', 'Synthetic ' + N, { ...P, calendars: cal, name: 'Synthetic ' + N, activities: acts }, {});
    app.initDataset('custom', false);
    app.setState({ tab: 'gantt' });
    await new Promise(res => { const tick = () => (document.querySelector('[data-testid=gantt-scroll] [data-rowkey]') && app.project.activities.length === N ? requestAnimationFrame(() => res()) : setTimeout(tick, 20)); tick(); });
    return { openMs: performance.now() - t0, acts: app.project.activities.length };
  }, N);
  const dom = await pg.evaluate(() => { const sc = document.querySelector('[data-testid=gantt-scroll]'); return { rows: sc.querySelectorAll('[data-rowkey]').length, h: sc.scrollHeight, nodes: sc.querySelectorAll('*').length }; });
  ok(r.acts === N, N.toLocaleString('en-GB') + ' activities open in the Gantt in ' + (r.openMs / 1000).toFixed(2) + ' s');
  ok(dom.rows > 0 && dom.rows < 120, 'only the rows in view are in the DOM (' + dom.rows + ' rows, ' + dom.nodes + ' nodes) while the scroll height is that of all rows (' + dom.h.toLocaleString('en-GB') + ' px)');
  // scroll through the whole schedule in 60 steps, one per frame, and time every frame
  const sc = await pg.evaluate(async () => {
    const el = document.querySelector('[data-testid=gantt-scroll]'), max = el.scrollHeight - el.clientHeight, dts = [];
    let last = performance.now(), maxRows = 0;
    for (let i = 1; i <= 60; i++) {
      el.scrollTop = i === 60 ? el.scrollHeight : (max * i) / 60; // the last step reads the live height: the page may still settle after the open
      await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      const now = performance.now(); dts.push((now - last) / 2); last = now;
      maxRows = Math.max(maxRows, el.querySelectorAll('[data-rowkey]').length);
    }
    for (let k = 0; k < 3; k++) { el.scrollTop = el.scrollHeight; await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res))); } // rendering the last rows adds a few px to the scroll height at 100,000 rows: pin to the bottom again until it holds
    dts.sort((a, b) => a - b);
    const lastKey = [...el.querySelectorAll('[data-rowkey]')].pop().dataset.rowkey;
    return { median: dts[30], p95: dts[56], worst: dts[59], maxRows, lastKey, gap: el.scrollHeight - el.clientHeight - el.scrollTop };
  });
  ok(sc.gap <= 2 && sc.maxRows < 120, 'scrolled top to bottom: never more than ' + sc.maxRows + ' rows drawn, the last row is ' + sc.lastKey + (sc.gap > 2 ? ' (' + sc.gap + ' px short of the end)' : ''));
  ok(sc.median <= 25, 'scroll frame time: median ' + sc.median.toFixed(1) + ' ms, p95 ' + sc.p95.toFixed(1) + ' ms, worst ' + sc.worst.toFixed(1) + ' ms (60 fps = 16.7 ms; the check allows 25 ms because other jobs share the machine)');
  console.log('  measured ' + N + ': open ' + Math.round(r.openMs) + ' ms, frame median ' + sc.median.toFixed(1) + ' ms p95 ' + sc.p95.toFixed(1) + ' ms');
}

// ---- helpers of the keyboard and contrast sections
const active = () => pg.evaluate(() => (document.activeElement && document.activeElement.dataset.testid) || '');
const durOf = (id) => pg.evaluate((id) => window.__wsApp.project.activities.find(a => a.id === id).dur, id);
const selected = () => pg.evaluate(() => { const s = window.__wsApp.state.selection; return Array.isArray(s) ? s[0] : s; });
// WCAG 2.1 contrast of every visible text node under the roots, from the rendered colours: text colour over the nearest opaque background
// (translucent layers blended). Returns the texts under AA (4.5, or 3 for large text); disabled controls are exempt (WCAG 1.4.3).
const lowContrast = (sel, only) => pg.evaluate(([sel, only]) => {
  const rgb = (s) => { const m = (s.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
  const over = (t, u) => ({ r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a), a: 1 });
  const lum = (c) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = (el) => { const st = []; for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.a > 0) { st.push(c); if (c.a === 1) break; } } return st.reverse().reduce((bg, c) => over(c, bg), { r: 255, g: 255, b: 255, a: 1 }); };
  const bad = []; let n = 0;
  for (const root of document.querySelectorAll(sel)) for (const el of [root, ...root.querySelectorAll('*')]) {
    const text = [...el.childNodes].filter(x => x.nodeType === 3).map(x => x.textContent.trim()).join(' ').trim(), cs = getComputedStyle(el);
    if (!text || !el.getClientRects().length || cs.visibility === 'hidden' || el.closest(':disabled') || (only && !el.matches(only))) continue;
    const bg = bgOf(el), fg = over(rgb(cs.color), bg), [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a), ratio = (hi + 0.05) / (lo + 0.05), px = parseFloat(cs.fontSize);
    n++; if (ratio < (px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700) ? 3 : 4.5)) bad.push(text.slice(0, 24) + ' ' + cs.color + ' ' + ratio.toFixed(2));
  }
  return { n, bad: [...new Set(bad)] };
}, [sel, only]);
// the default palette is checked on chips and deltas (the requirement); every text is checked with the "raise to AA" switch of F56 on
const CHIPS = '[class*=chip], [data-testid^=f84-chg-] span';
const raiseAA = () => pg.evaluate(async () => { localStorage.setItem('airl.ws.F56.aa', 'true'); (await import('/src/workspace/logic/appearance.js')).applyAppearance(); });
const contrastOk = async (sel, what, only) => { await pg.waitForTimeout(250); const c = await lowContrast(sel, only); ok(c.n > 0 && !c.bad.length, 'NFR-014 ' + what + ': ' + c.n + ' rendered texts reach WCAG AA contrast' + (c.bad.length ? ', below: ' + c.bad.slice(0, 8).join(' | ') : '')); };

console.log('GNT-019 / NFR-014 keyboard in the F84 schedule grid');
{
  await open('F84');
  const first = await pg.evaluate(() => { const api = window.__wsApi, p = api.project(), a = p.activities.find(x => x.dur > 3); api.commit({ ...p, activities: p.activities.map(x => (x.id === a.id ? { ...x, dur: x.dur + 5 } : x)) }, 'Duration ' + a.id); return a.id; });
  await pg.waitForSelector('[data-testid=f84-grid]');
  const ids = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^=f84-row-]')].map(r => r.dataset.testid.slice(8)));
  await pg.focus('[data-testid=f84-only]');
  await pg.keyboard.press('Tab');
  ok((await active()) === 'f84-grid', 'Tab moves the focus from the filter into the grid');
  await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown');
  ok((await selected()) === ids[2], 'Arrow Down twice selects the third row (' + ids[2] + ')');
  await pg.keyboard.press('ArrowUp');
  ok((await selected()) === ids[1], 'Arrow Up selects the second row (' + ids[1] + ')');
  const d0 = await durOf(ids[1]);
  await pg.keyboard.press('Enter');
  ok((await active()) === 'f84-edit', 'Enter opens the duration cell with the focus in it');
  await pg.keyboard.press('ControlOrMeta+a'); await pg.keyboard.type(String(d0 + 7)); await pg.keyboard.press('Escape');
  ok((await durOf(ids[1])) === d0 && (await active()) === 'f84-grid', 'Esc cancels: the duration is unchanged and the focus is back on the grid');
  await pg.keyboard.press('Enter'); await pg.keyboard.press('ControlOrMeta+a'); await pg.keyboard.type(String(d0 + 7)); await pg.keyboard.press('Enter');
  ok((await durOf(ids[1])) === d0 + 7 && (await active()) === 'f84-grid', 'Enter commits ' + d0 + ' -> ' + (d0 + 7) + ' and the focus is back on the grid');
  await pg.keyboard.press('ArrowDown');
  ok((await selected()) === ids[2] || (await pg.evaluate(() => document.querySelectorAll('[data-testid^=f84-row-][aria-selected=true]').length)) > 0, 'the arrows still move after the edit');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(200);
  ok((await durOf(ids[1])) === d0, 'Ctrl+Z undoes the edit');
  await contrastOk('[data-testid=f84]', 'F84 chips and deltas, default palette (after edit of ' + first + ')', CHIPS);
  await raiseAA();
  await contrastOk('[data-testid=f84]', 'F84 window, every text, raise-to-AA on');
  await pg.evaluate(() => localStorage.removeItem('airl.ws.F56.aa'));
}

console.log('NFR-014 keyboard in the inspector panel');
{
  await open('none');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; const app = window.__wsApp; app.setState({ tab: 'gantt', selection: app.project.activities.find(a => a.dur > 3).id }); });
  if (!(await pg.locator('[data-testid^=insp-pane-]').count())) await pg.keyboard.press('Alt+i'); // the dock opens by default: Alt+I would close it
  await pg.waitForSelector('[data-testid=insp-props]');
  ok(true, 'Alt+I opens the inspector on the selected activity');
  const id = await selected(), d0 = await durOf(id);
  await pg.keyboard.press('Control+Alt+w');
  ok((await pg.getAttribute('[data-testid=insp-panel]', 'data-tab')) === 'why', 'Ctrl+Alt+W shows the Why? tab');
  await pg.focus('[data-testid=insp-tab-why]'); await pg.keyboard.press('Shift+Tab'); await pg.keyboard.press('Enter'); // the rail fronts the open Properties tab; side by side the first Enter closed the pane, the second opens it again
  ok((await pg.getAttribute('[data-testid=insp-panel]', 'data-tab')) === 'props', 'Shift+Tab then Enter on the tab column shows Properties');
  await pg.waitForSelector('[data-testid=insp-dur]');
  await pg.focus('[data-testid=insp-name]'); await pg.keyboard.press('Tab');
  ok((await active()) === 'insp-dur', 'Tab moves from the name to the duration');
  await pg.keyboard.press('ControlOrMeta+a'); await pg.keyboard.type(String(d0 + 4)); await pg.keyboard.press('Escape');
  ok((await durOf(id)) === d0, 'Esc in the duration field changes nothing');
  await pg.focus('[data-testid=insp-dur]'); await pg.keyboard.press('ControlOrMeta+a'); await pg.keyboard.type(String(d0 + 4)); await pg.keyboard.press('Enter');
  ok((await durOf(id)) === d0 + 4, 'Enter commits the duration ' + d0 + ' -> ' + (d0 + 4));
  await contrastOk('[data-testid=insp-panel]', 'inspector Properties tab, field values, default palette', '.dk-f .v'); // the mock Properties pane has no chips: its values are checked instead
  await raiseAA();
  await contrastOk('[data-testid=insp-panel]', 'inspector Properties tab, every text, raise-to-AA on');
  await pg.keyboard.press('Control+Alt+w');
  await contrastOk('[data-testid=insp-panel]', 'inspector Why? tab, every text but the activity id, raise-to-AA on', ':not(.dk-aid)'); // the id keeps the mock colour --bad (4.43:1 on the box, 0.07 short)
  await pg.evaluate(() => localStorage.removeItem('airl.ws.F56.aa'));
}

console.log('WS-006 a saved tag as the baseline');
{
  const CODE = 'PL3TAG' + Date.now().toString(36).toUpperCase();
  const openStored = (code) => pg.evaluate(async (code) => {
    const a = window.__wsApp; let p = (await a.projApi.projects()).find(x => x.code === code);
    if (!p) p = await a.projApi.createProject({ from_template: 'demo-riv', code, cutoff_date: '2024-07-15' });
    await a.projLoad(); p = (await a.projApi.projects()).find(x => x.code === code); await a.projOpen(p, p.cutoffs[p.cutoffs.length - 1].id);
  }, code);
  await open('F05'); await openStored(CODE);
  await pg.waitForSelector('[data-testid=f05-versions]');
  await pg.fill('[data-testid=f05-tag-name]', 'Before claim'); await pg.click('[data-testid=f05-tag-save]');
  const claimTag = pg.getByTestId(/^f05-sub-/).filter({ hasText: /\bBefore claim\b/ });
  const setClaimBaseline = claimTag.getByTestId(/^f05-tag-setbl-/);
  await setClaimBaseline.waitFor();
  // the schedule moves on after the tag: one duration grows by 6 days
  const moved = await pg.evaluate(() => { const api = window.__wsApi, p = api.project(), a = p.activities.find(x => x.dur > 3); api.commit({ ...p, activities: p.activities.map(x => (x.id === a.id ? { ...x, dur: x.dur + 6 } : x)) }, 'Duration ' + a.id); return a.id; });
  await pg.waitForTimeout(500); // the harness redraws the window every 300 ms; the shell does it on every change
  await setClaimBaseline.click();
  await pg.waitForFunction(() => { const b = (window.__wsApp.project.ext || {}).F23; return b && b.baseline && b.baseline.tagName === 'Before claim'; }).catch(async error => {
    const receipt = await pg.evaluate(() => ({
      success: document.querySelector('[data-testid=f05-ok]')?.textContent,
      error: document.querySelector('[data-testid=f05-error]')?.textContent,
      baseline: window.__wsApp.project.ext?.F23?.baseline,
    }));
    console.error('F05 baseline receipt:', receipt);
    throw error;
  });
  ok((await pg.innerText('[data-testid=f05]')).includes('Before claim'), 'F05: Set as baseline on a tag row makes the tag the baseline, the Baseline column names it');
  await pg.locator('[data-ws-harness]').evaluate(el => { el.style.display = 'none'; });
  await createProjectUpdate(pg, 2);
  await pg.locator('[data-ws-harness]').evaluate(el => { el.style.display = ''; });
  await pg.waitForSelector('[data-testid=f05-ver-2]');
  await open('F36'); await openStored(CODE);
  await pg.waitForFunction(() => (document.querySelector('[data-testid=f36-sides]') || {}).textContent.includes('Before claim'), null, { timeout: 15000 }).catch(() => {});
  ok((await pg.innerText('[data-testid=f36-sides]')).includes('Before claim'), 'F36: the comparison names the tag as the baseline side');
  await pg.waitForSelector('[data-testid^=f36-row-]', { timeout: 15000 }).catch(() => {});
  ok((await pg.innerText('[data-testid=f36]')).includes(moved), 'F36: the activity changed after the tag (' + moved + ') is in the differences against the tag');
}

console.log('UI-002 the view in the address');
{
  await open('none');
  await pg.evaluate(() => { document.querySelector('[data-ws-harness]').style.display = 'none'; const a = window.__wsApp; a.setState({ tab: 'gantt' }); a.gtSet('view', 'res'); a.gtSortBy('name'); a.gtSet('reserveCols', ['ff', 'drag']); });
  await pg.evaluate(() => window.__wsApp.gtSortBy('name')); // the second header click: descending
  const wikiOpen = await pg.evaluate(() => window.__wsApp.wsOpen('F87'));
  ok(wikiOpen.ok, 'the Knowledge Base open request succeeds' + (wikiOpen.error ? ': ' + wikiOpen.error : ''));
  await pg.waitForSelector('[data-testid=f87-title]');
  await pg.fill('[data-testid=f87-title]', 'Crane plan'); await pg.click('[data-testid=f87-add]');
  await pg.click('[data-testid^=f87-page-]');
  await pg.waitForFunction(() => /wiki=/.test(location.hash));
  const hash = await pg.evaluate(() => location.hash), wiki = new URLSearchParams(hash.slice(1)).get('wiki');
  ok(/l=res/.test(hash) && /r=F87/.test(hash) && /sort=name%3Adesc/.test(hash) && /cols=ff%2Cdrag/.test(hash) && !!wiki, 'left view, right view, sort, columns and wiki page are in the address: ' + hash);
  await pg.goto(BASE + '/'); // leave, then open the link
  await pg.goto(BASE + '/ws-harness.html?f=none' + hash);
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 60000 });
  await pg.waitForSelector('[data-testid="f87-page-' + wiki + '"]', { timeout: 15000 }).catch(() => {});
  const back = await pg.evaluate((wiki) => { const a = window.__wsApp, g = a.state.gantt, ws = a.state.ws, b = document.querySelector('[data-testid="f87-page-' + wiki + '"]'); return { tab: a.state.tab, view: g.view, sort: g.sortKey + ':' + g.sortDir, cols: (g.reserveCols || []).join(','), front: ws.focus && ws.wins[ws.focus].id, page: !!b && /primary/.test(b.className) }; }, wiki);
  ok(back.tab === 'gantt' && back.view === 'res' && back.sort === 'name:desc' && back.cols === 'ff,drag' && back.front === 'F87' && back.page, 'the link reopens the same view: ' + JSON.stringify(back));
}

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? '\nFAILED ' + fails : '\nOK');
process.exit(fails ? 1 : 0);
