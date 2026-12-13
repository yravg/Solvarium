// Simple mode stage 2 in a real browser on the Riverside Depot demo, at 1440 and 1024 wide: the Simple | Full switch and
// Ctrl+Shift+M, board E on the open project (cards from the schedule, the "Not in this file" note), every right-pane
// control (preview of the selected card, open it, close / reopen, minimap), Run with Take over / Hand back / Stop, the
// changes first, Apply (snapshot) / Undo / Discard / Side by side (F208), Skedy's chat, wording, geometry, page errors.
//   SOLV_API_URL=http://127.0.0.1:9 npx vite --port 33071 --strictPort ; UI_URL=http://127.0.0.1:33071/ node scripts/test-simple-mode-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033/';
const WIDTHS = [1440, 1024];
const T = (id) => `[data-testid="${id}"]`;
let pass = 0, fail = 0;
const check = (c, name, seen) => { console.log(`${c ? 'PASS' : 'FAIL'} ${name}${seen !== undefined && !c ? ' - ' + JSON.stringify(seen) : ''}`); if (c) pass++; else fail++; };
const fits = (pg) => pg.evaluate(() => ({ ok: document.documentElement.scrollWidth <= window.innerWidth + 2 && document.body.scrollWidth <= window.innerWidth + 2, sw: document.documentElement.scrollWidth, w: window.innerWidth }));
const box = (pg, sel) => pg.$eval(sel, e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; });
const st = (pg) => pg.evaluate(() => window.__solvSimpleE.state());
const sched = (pg) => pg.evaluate(() => { const a = window.__wsApp; return { span: a.span(a.curSchedule()), lev: !!(a.leveled && a.leveled.ok), msgs: (a.state.agent && a.state.agent.msgs || []).length }; });
const pin = (pg) => pg.$eval('.sme .pin', e => e.textContent.replace(/\s+/g, ' ')).catch(() => '');
const runDone = (pg) => pg.waitForFunction(() => { const s = window.__solvSimpleE.state(); return s.run && ['done', 'stopped'].includes(s.run.status); }, null, { timeout: 60000 });
const click = async (pg, sel) => { await pg.click(sel); await pg.waitForTimeout(120); };

const browser = await chromium.launch();
try {
  for (const w of WIDTHS) {
    const tag = w + 'px';
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
    const pg = await ctx.newPage();
    const errs = [];
    pg.on('pageerror', (e) => errs.push(String(e.message).slice(0, 200)));
    pg.on('console', (m) => { if (m.type() === 'error' && !/status of 50\d|Failed to load resource/.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)); });
    await pg.goto(BASE + '#tab=gantt', { waitUntil: 'load' });
    await pg.waitForSelector(T('simple-switch'), { timeout: 40000 });
    await pg.waitForTimeout(800);

    // Full is today's app with the switch right after the Mode button
    const mode = await box(pg, T('hdr-mode')), sw = await box(pg, T('simple-switch'));
    check(!(await pg.$(T('simple-real'))) && sw.x >= mode.r - 1 && Math.abs((sw.y + sw.h / 2) - (mode.y + mode.h / 2)) < 6, tag + ' starts in Full; the switch sits right after Mode', { mode, sw });

    // Ctrl+Shift+M into Simple: board E on the open project
    await pg.keyboard.press('Control+Shift+M');
    await pg.waitForSelector(T('simple-real'), { timeout: 20000 });
    await pg.waitForTimeout(800);
    let s = await st(pg);
    check(s.REAL === true && s.EMODE === 'simple', tag + ' Ctrl+Shift+M opens Simple on the project (real board)', s);
    check(!(await pg.$('.ribbon')) && !(await pg.$('.ws-rail')) && !!(await pg.$(T('simple-e'))), tag + ' no ribbon, no rails: the board alone');
    const want = ['SRC', 'RES', 'CAL', 'LOGIC', 'CPM', 'LEV', 'COST', 'DCMA', 'GANTT', 'SC', 'REP'];
    check(want.every(id => s.cards.includes(id)) && !s.cards.includes('MC') && !s.cards.includes('SNAP') && !s.cards.includes('UPD'), tag + ' cards from the schedule: cost and S-curve (the demo has rates), no progress card (no actuals), no Monte Carlo / snapshot', s.cards);
    const txt = await pg.$eval(T('simple-e'), e => e.textContent);
    check(/Not in this file/.test(txt) && /no baseline project/.test(txt) && /no activity has actuals/.test(txt) && !/no cost rates/.test(txt), tag + ' the "Not in this file" note names the missing sources only');
    check(!/Claude/.test(txt), tag + ' the real board never says Claude');
    check(/Riverside/.test(await pg.textContent('.sme .pchip')) && /Data date/.test(await pg.textContent('.sme .pchip')), tag + ' project chip from the project');
    check(await pg.$$eval('.sme .tab', e => e.map(x => x.textContent).join('|')).then(t => /Gantt/.test(t) && /S-curve/.test(t) && /Progress report/.test(t)), tag + ' tabs: Gantt, S-curve (the demo has costs), Progress report');
    const fr = await box(pg, '.sme .frame').catch(() => null), sbar = await box(pg, '.sme-status');
    check(!!fr && fr.b <= sbar.y + 1 && (await fits(pg)).ok, tag + ' board above the status bar, no horizontal overflow', { fr, sbar, fits: await fits(pg) });

    // right pane: header icon (the old black circle), preview of the selected card, open it, close, reopen
    const ico = await box(pg, '.sme .pin .ph2 > svg');
    check(ico.w <= 16 && ico.h <= 16 && await pg.$eval('.sme .pin .ph2 > svg', e => getComputedStyle(e).fill) === 'none', tag + ' pinned header icon is a 14 px outline (no black circle)', ico);
    await click(pg, '.sme .node[data-n="DCMA"], .sme [data-n="DCMA"]');
    check((await st(pg)).SEL === 'DCMA' && /DCMA 14-point/.test(await pg.textContent('.sme .pin .ph2')), tag + ' clicking a card shows it in the preview');
    const sub = await pg.evaluate(() => window.__wsApp && window.__solvSimpleE.state() && document.querySelector('.sme .pin .thumb') && document.querySelector('.sme .pin .thumb').textContent.replace(/\s+/g, ' '));
    check(/checks to review/.test(sub || ''), tag + ' the preview holds the card\'s real content', (sub || '').slice(0, 120));
    await click(pg, '.sme .pin .thumb');
    check((await st(pg)).ETAB === 'DCMA', tag + ' the preview opens the card in a tab', (await st(pg)).ETAB);
    await click(pg, '.sme [data-etab="pipe"]');
    await click(pg, '.sme .pin [data-tog="pin"]');
    check(!(await pg.$('.sme .pin')) && (await st(pg)).PINON === false, tag + ' × closes the pinned summary');
    await click(pg, '.sme .ebar [data-tog="pin"]');
    check(!!(await pg.$('.sme .pin')) && (await st(pg)).PINON === true, tag + ' the pinned toggle reopens it');
    const v0 = await pg.$eval('.sme .icw', e => e.style.transform);
    await click(pg, '.sme .pin [data-mmgo="REP"]');
    const v1 = await pg.$eval('.sme .icw', e => e.style.transform);
    check((await st(pg)).SEL === 'REP' && v1 !== v0, tag + ' the minimap goes to the card it shows (select + move the view)', { v0, v1 });
    await click(pg, '.sme .pin .mm');
    check((await pg.$eval('.sme .icw', e => e.style.transform)) !== v1, tag + ' the minimap background fits the whole canvas');

    // Run: real steps; Take over pauses between steps, Hand back goes on; nothing changes before Apply
    const s0 = await sched(pg);
    const p1 = await pg.evaluate(() => { document.querySelector('.sme [data-run]').click(); const t = document.querySelector('.sme .pin [data-ag="take"]'); if (t) t.click(); return window.__solvSimpleE.state().run; });
    await pg.waitForTimeout(300);
    s = await st(pg);
    check(p1 && s.run.status === 'paused' && s.run.i < 4, tag + ' Take over during the run: Skedy waits between steps', { p1, run: s.run });
    check(/You have control · Skedy (waits|finishes)/.test(await pin(pg)) && !/Claude/.test(await pg.$eval(T('simple-e'), e => e.textContent)) && !!(await pg.$('.sme .pin [data-ag="back"]')) && !!(await pg.$('.sme .pin [data-ag="stop"]')), tag + ' while you have control: "Skedy waits", Hand back and Stop');
    await click(pg, '.sme .pin [data-ag="back"]');
    await runDone(pg);
    const text = await pin(pg);
    check(/Re-run the critical path · Finish/.test(text) && /Levelled:/.test(text) && /checks fail/.test(text) && /Compare with the schedule in force · Finish/.test(text), tag + ' each step shows what it really computed', text.slice(0, 300));
    const s1 = await sched(pg);
    check(s1.span === s0.span && s1.lev === s0.lev && (await st(pg)).run.phase === 'proposed', tag + ' the changes are shown first: the project is unchanged', { s0, s1 });
    check(/Duration/.test(text) && /Overloads/.test(text) && /Activities that move/.test(text) && !!(await pg.$('.sme .pin [data-ag="apply"]')), tag + ' changes listed with Apply / Side by side / Discard');
    check(/Ran \d steps · run R-0001/.test(await pg.textContent('.sme')), tag + ' the run strip records run R-0001');

    // Apply (snapshot) and Undo
    await click(pg, '.sme .pin [data-ag="apply"]');
    await pg.waitForTimeout(400);
    const s2 = await sched(pg);
    check(s2.lev && s2.span !== s0.span && /Undo/.test(await pin(pg)), tag + ' Apply levels the project (' + s0.span + ' → ' + s2.span + ') with Undo', s2);
    const lev = await pg.evaluate(() => (window.__solvSimpleE.state().cards || []).includes('LEV') && document.querySelector('.sme [data-n="LEV"]') && document.querySelector('.sme [data-n="LEV"]').textContent);
    check(!!lev, tag + ' cards follow the project after Apply');
    await click(pg, '.sme .pin [data-ag="undo"]');
    await pg.waitForTimeout(400);
    const s3 = await sched(pg);
    check(s3.span === s0.span && !s3.lev && /Undone/.test(await pin(pg)), tag + ' Undo puts the schedule back (' + s3.span + ')', s3);

    // Stop: nothing changes; Discard: nothing changes; Side by side opens F208 in Full
    await pg.evaluate(() => { document.querySelector('.sme [data-run]').click(); const t = document.querySelector('.sme .pin [data-ag="stop"]'); if (t) t.click(); });
    await runDone(pg);
    s = await st(pg);
    check(s.run.status === 'stopped' && (await sched(pg)).span === s0.span && /Stopped at step/.test(await pin(pg)) && !!(await pg.$('.sme .pin [data-ag="rerun"]')), tag + ' Stop: the run ends, nothing changed, Run again offered', s.run);
    await click(pg, '.sme .pin [data-ag="rerun"]');
    await runDone(pg);
    await click(pg, '.sme .pin [data-ag="discard"]');
    check((await sched(pg)).span === s0.span && (await st(pg)).run.phase === 'done', tag + ' Discard drops the proposal, nothing changed');
    await click(pg, '.sme [data-run]');
    await runDone(pg);
    await click(pg, '.sme .pin [data-ag="side"]');
    await pg.waitForSelector(T('f208'), { timeout: 15000 }).catch(() => null);
    check(!(await pg.$(T('simple-real'))) && !!(await pg.$(T('f208'))) && (await fits(pg)).ok, tag + ' Side by side opens F208 in Full mode with both plans');
    if (await pg.$(T('simple-reject'))) await pg.click(T('simple-reject'));
    await pg.keyboard.press('Control+Shift+M');
    await pg.waitForSelector(T('simple-real'), { timeout: 20000 });
    await pg.waitForTimeout(500);

    // chat: the composer talks to Skedy (the app's own agent)
    const m0 = (await sched(pg)).msgs;
    await pg.fill('.sme #cq', 'What is critical?');
    await pg.press('.sme #cq', 'Enter');
    await pg.waitForFunction((n) => (window.__wsApp.state.agent.msgs || []).length >= n + 2, m0, { timeout: 20000 }).catch(() => null);
    await pg.waitForTimeout(300);
    const chat = await pg.$eval('.sme .msgs', e => e.textContent);
    check(/What is critical\?/.test(chat) && (await sched(pg)).msgs >= m0 + 2, tag + ' the chat asks Skedy and shows the answer');

    // geometry: chat, canvas and pinned summary do not overlap; nothing spills out
    const c = await box(pg, '.sme .chat'), cv = await box(pg, '.sme .cvw'), pn = await box(pg, '.sme .pin');
    check(c.r <= cv.x + 1 && cv.r <= pn.x + 1 && pn.r <= w + 1 && (await fits(pg)).ok, tag + ' chat | canvas | pinned summary side by side, no overflow', { c, cv, pn });
    check(errs.length === 0, tag + ' 0 page errors', errs);
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(`test-simple-mode-ui: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
