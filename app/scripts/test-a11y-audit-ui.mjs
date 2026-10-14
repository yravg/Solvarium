// A-02: automated accessibility audit of EVERY workspace window (names, roles, ARIA references, tab order, keyboard reach, focus indicator) with axe-like rules
// written in plain JS (scripts/lib-a11y-rules.mjs, no dependency), on the synthetic demo project of the workspace dev harness. A real screen-reader pass stays open.
// Static rules: duplicate-id, role-valid, aria-ref-exists, aria-required-attr, tabindex-positive, aria-hidden-focus, button-name, link-name, input-name, img-alt, img-name,
// dialog-name, composite-name, role-focusable, pointer-only, empty-th, table-header. Keyboard walk (Tab through the window): tab-trap, tab-order, tab-unreached, focus-indicator.
// Usage: node node_modules/vite/bin/vite.js --port 33176 &  UI_URL=http://localhost:33176 node scripts/test-a11y-audit-ui.mjs
//   ONLY=F01,F09 audits some windows; KEYS=0 skips the keyboard walk; VERBOSE=1 lists every window, ALL=1 every violation.
import { chromium } from 'playwright';
import { loadFeatures } from './lib-workspace.mjs';
import { auditRoot, installWalk, RULES, SAMPLE_BAD, SAMPLE_GOOD } from './lib-a11y-rules.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const only = process.env.ONLY ? process.env.ONLY.split(',') : null, keys = process.env.KEYS !== '0', verbose = !!process.env.VERBOSE;
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));

// ---------------------------------------------------------------- the rule engine finds what it should (and nothing on good markup)
console.log('Rule engine self-check on synthetic markup');
await pg.setContent('<main id="r"></main>');
const run = async (html) => { await pg.evaluate((h) => { document.getElementById('r').innerHTML = h; }, html); return pg.evaluate(auditRoot, '#r'); };
for (const rule of RULES) {
  const got = (await run(SAMPLE_BAD[rule] || '')).map(v => v.rule);
  ok(got.includes(rule), rule + ': flagged on bad markup' + (got.includes(rule) ? '' : ' [got ' + JSON.stringify(got) + ']'));
}
ok((await run(SAMPLE_GOOD)).length === 0, 'good markup raises nothing ' + JSON.stringify(await run(SAMPLE_GOOD)));

// ---------------------------------------------------------------- the windows
const all = (await loadFeatures()).map(x => x.d).filter(d => d && typeof d.load === 'function');
const list = all.filter(d => !only || only.includes(d.id));
console.log('\nAudit of ' + list.length + ' windows' + (keys ? ' (static rules + keyboard walk)' : ' (static rules)'));

async function walk(maxSteps) {
  await pg.evaluate(installWalk);
  const n = await pg.evaluate(() => window.__a11y.start());
  const found = [];
  let prev = -1, same = 0, left = false, last = null;
  for (let i = 0; i < Math.min(n, maxSteps) + 3; i++) {
    await pg.keyboard.press('Tab');
    const st = await pg.evaluate(() => window.__a11y.step());
    if (st.judged && !st.judged.visible) found.push({ rule: 'focus-indicator', sel: st.judged.sel, text: st.judged.text });
    if (st.out) { left = true; break; }
    if (!st.fresh) { if (st.sel === last) { if (++same >= 6) { found.push({ rule: 'tab-trap', sel: st.sel, text: st.text }); break; } } else break; /* looped round */ } else same = 0;
    if (st.fresh && st.idx >= 0 && prev >= 0 && st.idx < prev) found.push({ rule: 'tab-order', sel: st.sel, text: st.text });
    prev = st.idx; last = st.sel;
  }
  // unreached: only judged when the walk left the window (every stop was passed) and the window is not huge
  if (n <= maxSteps && left) found.push(...await pg.evaluate(() => window.__a11y.missed()));
  return { n, found };
}

const totals = {}, perWin = [];
for (const d of list) {
  let viol = [], n = 0;
  try {
    await pg.goto(BASE + '/ws-harness.html?f=' + d.id);
    await pg.waitForSelector('[data-ws-harness="' + d.id + '"]', { timeout: 60000 });
    await pg.waitForFunction(() => { const h = document.querySelector('[data-ws-harness]'); return h && h.children.length > 0 && h.innerText.trim().length > 0 && !/^Loading/.test(h.innerText.trim()); }, null, { timeout: 30000 }).catch(() => { /* judged below */ });
    await pg.waitForTimeout(500);
    if (await pg.locator('[data-ws-harness] pre').count() && /Error|no descriptor/.test(await pg.locator('[data-ws-harness] pre').first().innerText())) viol.push({ rule: 'window-error', sel: d.id, text: (await pg.locator('[data-ws-harness] pre').first().innerText()).slice(0, 80) });
    viol.push(...await pg.evaluate(auditRoot, '[data-ws-harness]'));
    if (keys) { const w = await walk(120); n = w.n; viol.push(...w.found); }
  } catch (e) { viol.push({ rule: 'audit-error', sel: d.id, text: String(e.message || e).split('\n')[0].slice(0, 90) }); }
  for (const v of viol) totals[v.rule] = (totals[v.rule] || 0) + 1;
  perWin.push({ id: d.id, name: d.name, n, viol });
  if (viol.length || verbose) {
    const by = {}; viol.forEach(v => { (by[v.rule] = by[v.rule] || []).push(v); });
    console.log((viol.length ? '  FAIL ' : '  ok   ') + d.id + ' ' + d.name + ' (' + n + ' tab stops): ' + Object.entries(by).map(([r, a]) => r + ' x' + a.length).join(', '));
    if (verbose || viol.length) for (const [r, a] of Object.entries(by)) for (const v of a.slice(0, process.env.ALL ? 999 : 4)) console.log('         ' + r + ' ' + v.sel + ' "' + v.text + '"');
  }
}
const bad = perWin.filter(w => w.viol.length);
console.log('\n' + list.length + ' windows, ' + (list.length - bad.length) + ' clean, ' + bad.length + ' with findings; by rule: ' + JSON.stringify(totals));
ok(bad.length === 0, 'no window has an accessibility finding');
ok(errors.length === 0, 'no page error while auditing' + (errors.length ? ' [' + [...new Set(errors)].slice(0, 3).join(' | ').slice(0, 300) + ']' : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall ok');
process.exit(fails ? 1 : 0);
