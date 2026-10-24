// XLG-231 / XLG-237 UI smoke: every Field / Contract ribbon command of a field window (F118-F135, F140-F143) opened in the workspace
// harness with props { cmd, inHost: true } at the task pane width (420 px) and the sheet width (1180 px): the window opens on the tab the
// command names (or scrolls to its section, or narrows the extractor), and nothing is wider than the frame (wide tables scroll inside it).
// Usage: node node_modules/vite/bin/vite.js --port 3341 --strictPort &  UI_URL=http://localhost:3341 node scripts/test-xlg-hostview-ui.mjs
import { chromium } from 'playwright';
import { COMMANDS, menuItem } from '../src/workspace/xlhost/ribbon.js';

const BASE = process.env.UI_URL || 'http://localhost:3341';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got) + ']' : '')); if (!c) fails++; };
const SECTIONS = { F131: { countdown: 'f131-count', forecast: 'f131-mon', driver: 'f131-driver', path: 'f131-path' }, F132: { risk: 'f132-risk', ld: 'f132-ld', payments: 'f132-pay' }, F133: { excdisp: 'f132-disp' } };
const ROOT = { 'F133:excdisp': 'f132' }; // F133 hands the disputes to F132
const ACCEPT = { pdf: '.pdf', excel: '.xlsx,.xlsm', word: '.docx' };

const isField = (f) => /^F1(1[89]|2\d|3[0-5]|4[0-3])$/.test(f);
const cmds = [];
for (const c of COMMANDS.filter(x => (x.tab === 'field' || x.tab === 'contract') && isField(x.feature)).flatMap(x => [x, ...(x.menu || []).map(m => menuItem(x, m))])) {
  if (isField(c.feature) && !cmds.some(y => y.feature === c.feature && y.cmd === c.cmd)) cmds.push(c);
}

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const errors = [];
  let pg = null;
  for (const c of cmds) {
    // a fresh page per command: reloading one page ~60 times exhausts Chromium (ERR_INSUFFICIENT_RESOURCES on the dev server's modules)
    if (pg) await pg.close();
    pg = await ctx.newPage();
    pg.on('pageerror', e => errors.push(e.message));
    const f = c.feature, key = f + ':' + c.cmd, low = ROOT[key] || f.toLowerCase();
    if (process.env.TRACE) console.log('  ..   ' + key);
    await pg.goto(BASE + '/ws-harness.html?f=' + f + '&props=' + encodeURIComponent(JSON.stringify({ cmd: c.cmd, inHost: true })), { timeout: 180000 });
    await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 120000 });
    await pg.waitForSelector('[data-testid="' + low + '"]', { timeout: 60000 });
    if (await pg.locator('[data-testid="' + low + '-load"]').count()) { await pg.click('[data-testid="' + low + '-load"]'); await pg.waitForSelector('[data-testid="' + low + '"] [role=tab]', { timeout: 10000 }); }
    const sec = (SECTIONS[f] || {})[c.cmd];
    for (const w of [0, 1180, 420]) { // 0: the size the window mounted at (the section scroll happens on mount; a later resize moves it)
      const r = await pg.evaluate(({ w, cmd, sec, low }) => {
        const box = document.querySelector('[data-ws-harness]'); if (w) { box.style.width = w + 'px'; box.style.height = '700px'; }
        const root = box.querySelector('[data-testid="' + low + '"]');
        const tabs = [...root.querySelectorAll('[role=tab]')], hit = tabs.find(b => /(^|-)tab-/.test(b.dataset.testid || '') && (b.dataset.testid === 'tab-' + cmd || b.dataset.testid.endsWith('-tab-' + cmd)));
        let secTop = null, atEnd = false;
        if (sec) {
          const el = root.querySelector('[data-testid^="' + sec + '"]'), body = el && el.closest('.c4-body');
          secTop = el && body ? el.getBoundingClientRect().top - body.getBoundingClientRect().top : -1;
          atEnd = !!body && body.scrollTop > 0 && body.scrollTop + body.clientHeight >= body.scrollHeight - 2; // a section near the end cannot reach the top
        }
        const pick = root.querySelector('input[type=file]');
        return { wide: box.scrollWidth - box.clientWidth, atEnd, tab: hit ? hit.getAttribute('aria-selected') : null, tabs: tabs.length, secTop, accept: pick && pick.accept };
      }, { w, cmd: c.cmd, sec, low });
      if (!w) { if (sec) ok(r.secTop != null && r.secTop >= -2 && (r.secTop < 60 || r.atEnd), key + ': scrolled to its section', r.secTop); continue; }
      ok(r.wide <= 1, key + ' @' + w + ': nothing wider than the frame', r.wide);
      if (w !== 1180) continue;
      if (sec) continue;
      if (f === 'F127') ok(r.accept === ACCEPT[c.cmd], key + ': the picker takes that extractor only', r.accept);
      else if (r.tab != null) ok(r.tab === 'true', key + ': opens on its tab', r.tab);
      else ok(f === 'F141' || f === 'F142', key + ': one-view window', r.tabs);
    }
  }
  ok(errors.length === 0, 'no page errors', errors.slice(0, 3));
  ok(cmds.length >= 50, 'commands walked', cmds.length);
} finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
