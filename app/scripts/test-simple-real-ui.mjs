// Simple mode stage 2 on a real schedule from the local Project folders library (app/library.local.json, gitignored):
// the first P6 file there is opened the way the Projects shelf opens it. SKIP when the library is empty or missing (CI,
// other machines): client files never enter the repo. At 1440 and 1024: cards only from the data the file holds, the
// "Not in this file" note, Run with the real levelling result, then one ordinary in-app edit (resource capacity in the
// Resource master table F17, an undoable commit on the open copy; the file itself is never written) and Run -> Apply -> Undo.
//   UI_URL=http://127.0.0.1:33071/ node scripts/test-simple-real-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033/';
const T = (id) => `[data-testid="${id}"]`;
let pass = 0, fail = 0;
const check = (c, name, seen) => { console.log(`${c ? 'PASS' : 'FAIL'} ${name}${seen !== undefined && !c ? ' - ' + JSON.stringify(seen).slice(0, 400) : ''}`); if (c) pass++; else fail++; };
const fits = (pg) => pg.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2 && document.body.scrollWidth <= window.innerWidth + 2);
const st = (pg) => pg.evaluate(() => window.__solvSimpleE.state());
const sched = (pg) => pg.evaluate(() => { const a = window.__wsApp; return { span: a.span(a.curSchedule()), lev: !!(a.leveled && a.leveled.ok), cap: (a.project.resources || []).map(r => r.cap).join(',') }; });
const pin = (pg) => pg.$eval('.sme .pin', e => e.textContent.replace(/\s+/g, ' ')).catch(() => '');
const runDone = (pg) => pg.waitForFunction(() => { const s = window.__solvSimpleE.state(); return s.run && ['done', 'stopped'].includes(s.run.status); }, null, { timeout: 180000 });
const intoSimple = async (pg) => { await pg.keyboard.press('Control+Shift+M'); await pg.waitForSelector(T('simple-real'), { timeout: 30000 }); await pg.waitForTimeout(800); };

const browser = await chromium.launch();
try {
  for (const w of [1440, 1024]) {
    const tag = w + 'px';
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
    const pg = await ctx.newPage();
    const errs = [];
    pg.on('pageerror', (e) => errs.push(String(e.message).slice(0, 200)));
    await pg.goto(BASE + '#tab=gantt', { waitUntil: 'load' });
    await pg.waitForSelector(T('simple-switch'), { timeout: 40000 });
    const lib = await pg.evaluate(() => fetch('/api/library').then(r => (r.ok ? r.json() : null)).catch(() => null));
    const f = lib && (lib.files || []).find(x => x.cat === 'p6');
    if (!f) { console.log('SKIP test-simple-real-ui: no P6 file in the local library (app/library.local.json)'); await ctx.close(); process.exit(0); }
    await pg.evaluate((f) => window.__wsApp.projOpenLibraryFile({ root: f.root, rel: f.rel, name: f.rel.split('/').pop() }, false), f);
    await pg.waitForFunction(() => window.__wsApp.state.datasetKey === 'custom' && window.__wsApp.project && window.__wsApp.project.activities.length > 0, null, { timeout: 90000 });
    const facts = await pg.evaluate(() => { const p = window.__wsApp.project; const rates = (p.resources || []).some(r => r.rate > 0); return { n: p.activities.length, res: (p.resources || []).length, rates }; });
    await intoSimple(pg);
    let s = await st(pg);
    check(s.REAL && s.cards.includes('SRC') && s.cards.includes('CPM') && s.cards.includes('DCMA'), tag + ' real file (' + facts.n + ' activities) opens on the board', s.cards);
    check(!facts.rates === (!s.cards.includes('COST') && !s.cards.includes('SC')), tag + ' Cost / S-curve cards only when the file has cost rates (rates: ' + facts.rates + ')', s.cards);
    const txt = await pg.$eval(T('simple-e'), e => e.textContent);
    check(!s.cards.includes('BL') === /no baseline project/.test(txt), tag + ' no Baseline card, and the note says the file has no baseline project');
    check(facts.rates || /no cost rates/.test(txt), tag + ' the note says the file has no cost rates');
    check(!/Claude/.test(txt) && (await fits(pg)), tag + ' Skedy wording, no horizontal overflow');

    // Run on the file as it is
    const s0 = await sched(pg);
    await pg.click('.sme [data-run]');
    await runDone(pg);
    const t1 = await pin(pg), levFailed = /Levelling failed/.test(t1);
    console.log('  run 1: ' + (await pg.$eval('.sme .pin .agent', e => e.textContent.replace(/\s+/g, ' ')).catch(() => '')).slice(0, 500));
    check(/Re-run the critical path · Finish/.test(t1) && /checks fail/.test(t1), tag + ' Run shows each real step result');
    if (levFailed) {
      check(!(await pg.$('.sme .pin [data-ag="apply"]')) && (await sched(pg)).span === s0.span, tag + ' levelling fails on this file with the engine\'s reason; nothing to apply, nothing changed');
      check(await pg.$eval('.sme [data-n="LEV"]', e => /fail/i.test(e.textContent + ' ' + e.className)).catch(() => false), tag + ' the Level resources card shows the failure');
      // one ordinary in-app edit on the open copy: the resource capacity in F17 (undoable; the file is not written)
      // the smallest capacity the app's own levelling accepts (largest single demand, plus what level-of-effort work reserves)
      const need = await pg.evaluate(() => {
        const a = window.__wsApp, p = a.project, m = {};
        for (const x of p.activities) for (const [r, u] of Object.entries(x.req || {})) m[r] = Math.max(m[r] || 0, Math.ceil(u));
        for (let k = 0; k < 40; k++) {
          const q = { ...p, resources: p.resources.map(r => ({ ...r, cap: Math.max(r.cap, m[r.id] || 0) })) };
          const lv = a.levelPlan(a.E.makeOrder(q, 'LST', 1, a.E.solveCPM(q)), q);
          if (lv && lv.ok) return m;
          const hit = /needs [\d.]+ (\S+) but only/.exec((lv && lv.error) || '');
          if (!hit || !(hit[1] in m)) return m;
          m[hit[1]] += 5;
        }
        return m;
      });
      console.log('  capacity the levelling needs: ' + JSON.stringify(need));
      await pg.keyboard.press('Control+Shift+M');
      await pg.waitForFunction(() => !document.querySelector('[data-testid="simple-real"]'));
      await pg.evaluate(() => window.__wsApp.wsOpen('F17'));
      await pg.waitForSelector(T('f17-root'), { timeout: 20000 });
      for (const r of await pg.evaluate(() => window.__wsApp.project.resources.map(x => ({ id: x.id, cap: x.cap })))) {
        if (!(need[r.id] > r.cap)) continue;
        await pg.click(T('f17-row-' + r.id));
        await pg.fill(T('f17-f-qty'), String(Math.ceil(need[r.id])));
        await pg.click(T('f17-apply'));
        await pg.waitForTimeout(500);
      }
      const capped = await sched(pg);
      check(capped.cap !== s0.cap, tag + ' capacity raised in F17 (' + s0.cap + ' → ' + capped.cap + ')', capped);
      await intoSimple(pg);
      await pg.click('.sme [data-run]');
      await runDone(pg);
      console.log('  run 2: ' + (await pg.$eval('.sme .pin .agent', e => e.textContent.replace(/\s+/g, ' ')).catch(() => '')).slice(0, 700));
    }
    const s1 = await sched(pg), proposed = !!(await pg.$('.sme .pin [data-ag="apply"]'));
    check(proposed && !s1.lev, tag + ' Run levels on a copy and shows the changes; the project is not levelled yet', s1);
    if (proposed) {
      await pg.click('.sme .pin [data-ag="apply"]');
      await pg.waitForTimeout(800);
      const s2 = await sched(pg);
      check(s2.lev && /Undo/.test(await pin(pg)), tag + ' Apply levels the project (' + s1.span + ' → ' + s2.span + ')', s2);
      await pg.click('.sme .pin [data-ag="undo"]');
      await pg.waitForTimeout(800);
      const s3 = await sched(pg);
      check(!s3.lev && s3.span === s1.span, tag + ' Undo puts it back (' + s3.span + ')', s3);
    }
    check(await fits(pg), tag + ' no horizontal overflow');
    check(errs.length === 0, tag + ' 0 page errors', errs);
    await ctx.close();
  }
} finally { await browser.close(); }
console.log(`test-simple-real-ui: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
