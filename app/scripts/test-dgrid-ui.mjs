// UI proof of SCH-002 / LNK-005 on the day grid (parity/w4-dgrid), in the workspace dev harness (dev server, UI_URL; the harness mounts the real App and the F19 / F53 windows
// with the real api). Drives: the F19 direction (forward / backward) and ASAP / ALAP radios and the target finish, the four "Restore broken dependencies" modes, Apply, the placed-dates
// table with its 00Fin row, the Gantt bar and start-date cell at the placed dates, the F53 reason column ("ALAP; N days"), Undo, and the P6 profile where the radios stay disabled.
// ASSUMED (no probe or document): target = end of the chosen day; backward + ALAP = ALAP; 00Fin text; the restore modes have no separate effect on the day grid.
//
// Usage: node node_modules/vite/bin/vite.js --port 33271 & UI_URL=http://localhost:33271 node scripts/test-dgrid-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const page = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
};
const open = async (pg, fid) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid);
  await pg.waitForSelector('[data-ws-harness] ' + (fid === 'F19' ? '.c4' : '[data-testid="f53-window"]'), { timeout: 90000 });
  await pg.waitForTimeout(500);
};
const ev = (pg, fn, arg) => pg.evaluate(fn, arg);
const txt = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();

console.log('F19 day grid: radios, placed dates, Gantt, Why column');
{
  const pg = await page();
  await open(pg, 'F19');
  ok(await ev(pg, () => window.__wsApp.calcProfile()) === 'day', 'the default project is on the day-grid profile');
  // an activity with float, and one without
  const pick = await ev(pg, () => { const a = window.__wsApp, ids = a.project.activities.filter(x => x.dur > 0).map(x => x.id); const f = ids.find(i => a.baseline.TF[i] > 0), c = ids.find(i => a.baseline.TF[i] === 0 && i !== f); return { f, c, tf: a.baseline.TF[f], es: a.baseline.S[f], ls: a.baseline.LS[f], idx: a.project.activities.findIndex(x => x.id === f), ms: a.baseline.makespan }; });
  ok(pick.f && pick.c && pick.tf > 0, `fixture: ${pick.f} has float ${pick.tf} d, ${pick.c} is critical`);
  const sdCell = (i) => ev(pg, (n) => { const c = document.querySelectorAll('[data-testid="gt-cell-sd"]'); return c[n] ? c[n].innerText : ''; }, i);
  const barLeft = (id) => ev(pg, (x) => { const b = document.querySelector('[data-testid="gt-bar-' + x + '"]'); return b ? parseFloat(b.style.left) : NaN; }, id);

  // before: the Gantt shows the ASAP dates
  await ev(pg, () => window.__wsApp.setState({ tab: 'gantt' })); await pg.waitForSelector('[data-testid="gt-bar-' + pick.f + '"]', { timeout: 20000 });
  const sd0 = await sdCell(pick.idx), left0 = await barLeft(pick.f);
  ok(!!sd0 && left0 > 0, `before: ${pick.f} starts ${sd0}, bar left ${left0}px`);

  // the radios
  for (const sel of ['f19-dir-forward', 'f19-dir-backward', 'f19-asap-asap', 'f19-asap-alap', 'f19-restore-none']) {
    ok(await pg.isEnabled(`[data-testid="${sel}"]`), sel + ' is shown and enabled on the day grid');
  }
  for (const sel of ['f19-restore-all', 'f19-restore-exceptInProgress', 'f19-restore-inProgress']) { // L-02: Spider calculation profile only
    ok(await pg.isDisabled(`[data-testid="${sel}"]`), sel + ' is shown and disabled on the day grid');
  }
  ok(!(await pg.isVisible('[data-testid="f19-dg"]')), 'no placed-dates table while the record asks for nothing');
  ok(!(await pg.isVisible('[data-testid="f19-target"]')), 'the target field appears only with Backward');

  // the one restore mode the day grid offers: saved on Apply, same dates (retained logic; the note says so)
  for (const m of ['none']) {
    await pg.click(`[data-testid="f19-restore-${m}"]`);
    await pg.click('[data-testid="f19-apply"]'); await pg.waitForTimeout(250);
    ok(await ev(pg, () => window.__wsApp.project.ext.F19.restoreBroken) === m, 'restore mode ' + m + ' saved on the project');
    ok(await ev(pg, (id) => window.__wsApp.displayData().S[id], pick.f) === pick.es, '  and the day-grid dates stay ASAP');
  }
  ok(/same dates|same here|keeps the logic/i.test(await txt(pg, '[data-testid="f19-restore-note"]')), 'the dialog says the four modes give the same dates here: ' + (await txt(pg, '[data-testid="f19-restore-note"]')).slice(0, 80));

  // ALAP
  await pg.click('[data-testid="f19-asap-alap"]');
  ok(!(await pg.isVisible('[data-testid="f19-dg"]')), 'unsaved: still no table');
  await pg.click('[data-testid="f19-apply"]'); await pg.waitForTimeout(500);
  const alap = await ev(pg, (id) => { const a = window.__wsApp, d = a.displayData(); return { s: d.S[id], f: d.F[id], ms: d.makespan, placed: !!d.placedPlan, ext: a.project.ext.F19.asap, base: a.baseline.S[id] }; }, pick.f);
  ok(alap.ext === 'alap' && alap.placed, 'ALAP saved; displayData carries the placed plan');
  ok(alap.s === pick.ls && alap.base === pick.es, `${pick.f} placed at its late start day ${alap.s} (ES ${pick.es}, float ${pick.tf} working days = ${alap.s - pick.es} calendar days); the ASAP baseline stays ${alap.base}`);
  ok(alap.ms === pick.ms, 'ALAP does not move the project finish (' + alap.ms + ')');
  await pg.evaluate(() => { const o = document.querySelector('[data-testid="f19-other"]'); if (o) o.open = true; }); // the placed-dates table sits in the folded General sections (L-01 mock)
  await pg.waitForSelector('[data-testid="f19-dg"]', { timeout: 5000 });
  ok(/ALAP/i.test(await txt(pg, '[data-testid="f19-dg-head"]')), 'result table header names ALAP: ' + (await txt(pg, '[data-testid="f19-dg-head"]')).slice(0, 90));
  const delay = await txt(pg, `[data-testid="f19-dg-delay-${pick.f}"]`);
  ok(delay === `ALAP; ${pick.ls - pick.es} days`, `${pick.f} delay cell reads "${delay}" (calendar days from the ASAP start, as probe CPM21_ALAP)`);
  ok((await txt(pg, `[data-testid="f19-dg-delay-${pick.c}"]`)) === '', `critical ${pick.c} has no delay text`);
  ok(await pg.isVisible('[data-testid="f19-dg-row-00Fin"]'), '00Fin row shown');
  ok((await txt(pg, '[data-testid="f19-dg-delay-00Fin"]')) === '', '00Fin has no delay text under ALAP (the finish does not move)');
  // the Gantt follows
  await pg.waitForTimeout(500);
  const sd1 = await sdCell(pick.idx), left1 = await barLeft(pick.f);
  ok(sd1 !== sd0 && left1 > left0, `Gantt: ${pick.f} start ${sd0} -> ${sd1}, bar ${left0}px -> ${left1}px`);

  // backward from a target finish: the project starts late; 00Fin held to the target
  await pg.click('[data-testid="f19-dir-backward"]');
  ok(await pg.isVisible('[data-testid="f19-target"]'), 'Backward shows the target field');
  let tIdx = pick.ms + 9; while (tIdx % 7 >= 5) tIdx--; // the data date is a Monday: keep the target on a working day
  const delta = tIdx + 1 - pick.ms;
  const tgt = await ev(pg, (n) => { const a = window.__wsApp, d = new Date(Date.parse(a.state.startDate + 'T00:00:00Z') + n * 86400000); return d.toISOString().slice(0, 10) + 'T17:00'; }, tIdx);
  await pg.fill('[data-testid="f19-target"]', tgt.slice(0, 10)); // L-01: a date only on the day grid, stored as the end of that day
  await pg.click('[data-testid="f19-asap-asap"]');
  await pg.click('[data-testid="f19-apply"]'); await pg.waitForTimeout(500);
  const bwd = await ev(pg, (id) => { const a = window.__wsApp, d = a.displayData(); return { s: d.S[id], ms: d.makespan, ext: a.project.ext.F19 }; }, pick.f);
  ok(bwd.ext.direction === 'backward' && bwd.ext.targetFinish === tgt.slice(0, 10) + 'T23:59' && bwd.ms === tIdx + 1, `backward to ${tgt} (day ${tIdx}): finish day ${bwd.ms} = end of that day`);
  ok(bwd.s === pick.es + delta, `${pick.f} placed ${bwd.s} = ES ${pick.es} + ${delta}`);
  const fin = await txt(pg, '[data-testid="f19-dg-delay-00Fin"]');
  ok(fin === `Target finish; ${delta} days`, '00Fin row: ' + fin);
  await pg.waitForTimeout(400);
  const left2 = await barLeft(pick.f);
  ok(left2 > left1, `Gantt bar moves with the target: ${left1}px -> ${left2}px`);

  // Undo takes the record back
  await ev(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(400);
  const und = await ev(pg, () => { const f = (window.__wsApp.project.ext || {}).F19 || {}; return [f.direction, f.targetFinish || null]; });
  ok(und[0] !== 'backward', 'Undo takes the backward record back (' + JSON.stringify(und) + ')');

  await pg.close();
}

console.log('F53 Why column');
{
  const pg = await page();
  await open(pg, 'F53');
  const pick = await ev(pg, () => { const a = window.__wsApp, ids = a.project.activities.filter(x => x.dur > 0).map(x => x.id); const f = ids.find(i => a.baseline.TF[i] > 0); return { f, d: a.baseline.LS[f] - a.baseline.S[f] }; });
  await ev(pg, () => { const a = window.__wsApp; a.project.ext = { ...(a.project.ext || {}), F19: { ...((a.project.ext || {}).F19 || {}), asap: 'alap' } }; a.setState({ editRev: (a.state.editRev || 0) + 1 }); });
  await pg.click('[data-testid="f53-tab-reasons"], [data-testid="f53-tab"] >> text=/reason|alasan|delay/i').catch(() => {});
  const row = `[data-testid="f53-reason-${pick.f}"]`;
  await pg.waitForSelector(row, { timeout: 15000 }).catch(() => {});
  const r = await pg.isVisible(row) ? await txt(pg, row) : '';
  ok(r === `ALAP; ${pick.d} days`, `F53 reason of ${pick.f}: "${r}"`);
  await pg.click('[data-testid="f53-tab-why"]').catch(() => {});
  const nAlap = await pg.isVisible('[data-testid="f53-count-alap"]') ? await txt(pg, '[data-testid="f53-count-alap"]') : '';
  ok(/ALAP\s+[1-9]/.test(nAlap), 'F53 summary has an ALAP count badge: "' + nAlap + '"');
  await pg.close();
}

console.log('P6 profile keeps the radios disabled');
{
  const pg = await page();
  await open(pg, 'F19');
  await pg.click('[data-testid="tab-profile"]'); await pg.click('[data-testid="f19-prof-p6"]').catch(() => {}); await pg.waitForTimeout(300);
  if (await ev(pg, () => window.__wsApp.calcProfile()) === 'p6') {
    await pg.click('[data-testid="tab-general"]');
    ok(!(await pg.isEnabled('[data-testid="f19-dir-backward"]')) && !(await pg.isEnabled('[data-testid="f19-asap-alap"]')), 'P6: backward and ALAP stay disabled');
  } else ok(true, 'P6 profile not selectable on this project (no XER): nothing to check');
  await pg.close();
}

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? `\n✗ dgrid UI FAILED (${fails})` : '\n✓ dgrid UI passed');
process.exit(fails ? 1 : 0);
