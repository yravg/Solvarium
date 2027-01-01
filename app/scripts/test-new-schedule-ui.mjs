// UI smoke for the New schedule wizard (F190, NS-06/07). SKIPs (exit 0) without a browser or server.
// Usage: UI_URL=http://localhost:33141 SHOT_DIR=../docs/design/new-schedule-canvas/shots node scripts/test-new-schedule-ui.mjs
import { mkdirSync } from 'fs';
import * as E from '../src/engine/engine.js';
import { projectToXER } from '../src/io/xer.js';
import { xerToP6XML } from '../src/io/xerExport.ts';
import { seedReturningPlanner } from './lib/returning-planner.ts';
let chromium;
try { ({ chromium } = await import('playwright')); } catch { console.log('SKIP: playwright missing'); process.exit(0); }
const BASE = process.env.UI_URL || 'http://localhost:33141', SHOTS = process.env.SHOT_DIR || '';
const SAMPLE = new URL('../public/uploads/new-schedule-sample.csv', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
let browser;
try { browser = await chromium.launch(); } catch { console.log('SKIP: no browser'); process.exit(0); }
const T = (id) => `[data-testid="${id}"]`;
let fails = 0;
const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) fails++; };

// one run of the whole flow at a width; shots only when SHOT_DIR is set
async function run(w, full) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, reducedMotion: full ? 'no-preference' : 'reduce' }), pg = await ctx.newPage(), errors = [];
  await seedReturningPlanner(ctx);
  pg.on('pageerror', (e) => errors.push(e.message));
  try { await pg.goto(BASE, { timeout: 8000 }); } catch { console.log('SKIP: no server at ' + BASE); await browser.close(); process.exit(0); }
  const snap = async (n) => { if (SHOTS) { await pg.waitForTimeout(full ? 900 : 100);  mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: `${SHOTS}/${n}-${w}.png` }); } };
  await pg.waitForFunction(() => window.__wsApp?.state.ready, null, { timeout: 30000 });
  for (const id of ['ol-rec-dismiss', 'planner-checklist-pill-hide']) {
    const dismiss = pg.getByTestId(id);
    if (await dismiss.isVisible()) await dismiss.click();
  }
  await pg.evaluate(() => window.__wsApp.wsOpen('F190'));
  await pg.waitForSelector(T('f190'), { timeout: 15000 });
  ok(await pg.locator(T('ns-q-identity')).count() === 1, `${w}: first question is the identity form`);
  ok(await pg.locator('.ns-step').count() === 11, `${w}: the rail lists 11 questions`);
  await snap('q1');
  // required question refuses an empty name
  await pg.click(T('ns-next'));
  ok(await pg.locator(T('ns-err')).count() === 1, `${w}: an empty name shows an error and stays`);
  // drop the sample file
  await pg.click(T('ns-drop-btn'));
  await pg.setInputFiles(T('ns-file'), SAMPLE);
  await pg.waitForSelector(T('ns-map'), { timeout: 10000 });
  ok(/10/.test(await pg.locator(T('ns-map-rows')).innerText()), `${w}: mapping preview reads 10 rows`);
  await snap('drop');
  await pg.click(T('ns-use'));
  // walk the questions; fill what the file did not give
  for (let i = 0; i < 14 && await pg.locator(T('ns-summary')).count() === 0; i++) {
    if (await pg.locator(T('ns-name')).count() && !(await pg.inputValue(T('ns-name')))) { await pg.fill(T('ns-name'), 'Sample tower'); await pg.fill(T('ns-code'), 'NS-SMP'); }
    if (await pg.locator(T('ns-start')).count() && !(await pg.inputValue(T('ns-start')))) await pg.fill(T('ns-start'), '2025-03-03');
    if (i === 3) await snap('q4');
    await pg.click(T('ns-next'));
    await pg.waitForTimeout(40);
  }
  await pg.waitForSelector(T('ns-summary'), { timeout: 5000 });
  ok(await pg.locator('[data-testid^=ns-sum-]').count() === 11, `${w}: the summary lists 11 answers with a source badge each`);
  await snap('summary');
  await pg.click(T('ns-build'));
  await pg.waitForSelector(`${T('ns-result')}, ${T('ns-review')}, ${T('ns-problems')}`, { timeout: 20000 });
  if (await pg.locator(T('ns-review')).count()) { await snap('review'); await pg.click(T('ns-continue')); }
  await pg.waitForSelector(T('ns-result'), { timeout: 5000 });
  ok(await pg.locator(`${T('ns-bars')} .ns-bar`).count() > 0, `${w}: the result shows assembling bars`);
  ok(await pg.locator(T('ns-dcma-card')).count() === 1, `${w}: the DCMA card shows`);
  await pg.waitForTimeout(full ? 900 : 100);
  await snap('result');
  if (full) {
    const rowsOf = () => pg.evaluate(() => window.__wsApp.projApi.projects().then(r => r.map(p => ({ id: p.id, ver: p.cutoffs.map(c => c.ver) }))));
    const before = await rowsOf();
    await pg.click(T('ns-accept'));
    await pg.waitForSelector(T('f190'), { state: 'detached', timeout: 15000 });
    const n = await pg.evaluate(() => window.__wsApp.project.activities.length);
    ok(n === 10, 'accept: the new project opens with the 10 activities of the file (got ' + n + ')');
    ok(before !== undefined, 'accept: the window closed');
    const after = await rowsOf(), added = after.filter(p => !before.some(q => q.id === p.id));
    ok(added.length === 1 && added[0].ver.length === 1 && added[0].ver[0] === 1, 'accept: exactly one project is added, with one version, version 1 (' + JSON.stringify(added) + ')');
    await pg.evaluate(() => window.__wsApp.undo());
    await pg.waitForFunction(() => window.__wsApp.projApi.projects().then(r => r.length), null, { timeout: 5000 }).catch(() => {});
    const undone = await rowsOf();
    ok(JSON.stringify(undone) === JSON.stringify(before), 'undo: one Undo removes exactly what Accept added (' + before.length + ' -> ' + after.length + ' -> ' + undone.length + ')');
  }
  ok(errors.length === 0, `${w}: no page errors` + (errors.length ? ': ' + errors[0] : ''));
  await ctx.close();
}

// ---- synthetic sources, built here (no client data): XER and P6 XML from the demo project, MSP XML and a text PDF by hand
const demo = E.buildConstruction(), demoCpm = E.solveCPM(demo);
const XER = projectToXER(demo, demoCpm, { cpm: demoCpm, start: '2024-07-15' });
const MSP = '<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project"><Name>M</Name><StartDate>2027-01-05T08:00:00</StartDate><MinutesPerDay>480</MinutesPerDay><CalendarUID>1</CalendarUID><Calendars><Calendar><UID>1</UID><Name>S</Name><IsBaseCalendar>1</IsBaseCalendar></Calendar></Calendars><Tasks>' +
  [['1', 'Mobilise', 'PT40H0M0S', ''], ['2', 'Dig trench', 'PT80H0M0S', '1'], ['3', 'Lay pipe', 'PT80H0M0S', '2']].map(([u, n, d, p]) => `<Task><UID>${u}</UID><ID>${u}</ID><Name>${n}</Name><OutlineLevel>1</OutlineLevel><WBS>${u}</WBS><Duration>${d}</Duration>${p ? `<PredecessorLink><PredecessorUID>${p}</PredecessorUID><Type>1</Type></PredecessorLink>` : ''}</Task>`).join('') + '</Tasks></Project>';
function pdf(lines) { // one page, uncompressed text stream, exact xref
  const stream = 'BT /F1 11 Tf 40 740 Td 14 TL ' + lines.map(l => `(${l}) '`).join(' ') + ' ET';
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let out = '%PDF-1.4\n'; const off = [];
  objs.forEach((o, i) => { off.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + off.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
const PDF = pdf(['Commencement of works 5 January 2027.', 'Completion of works 30 June 2027.', 'The contractor deploys 2 pipelay crews.']);
const LOOP = 'Activity ID,Activity Name,Duration,Predecessors\nL1,First,3,L2\nL2,Second,4,L1\n';
const buf = (name, data, mimeType = 'application/octet-stream') => ({ name, mimeType, buffer: Buffer.isBuffer(data) ? data : Buffer.from(data) });
const nProjects = (pg) => pg.evaluate(() => window.__wsApp.projApi.projects().then(r => r.length));

async function open(w) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 1000 }, reducedMotion: 'reduce' }), pg = await ctx.newPage(), errors = [];
  await seedReturningPlanner(ctx);
  pg.on('pageerror', (e) => errors.push(e.message));
  try { await pg.goto(BASE, { timeout: 8000 }); } catch { console.log('SKIP: no server at ' + BASE); await browser.close(); process.exit(0); }
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.evaluate(() => window.__wsApp.wsOpen('F190'));
  await pg.waitForSelector(T('f190'), { timeout: 15000 });
  return { ctx, pg, errors };
}
const dropFile = async (pg, f) => { await pg.click(T('ns-drop-btn')); await pg.setInputFiles(T('ns-file'), f); await pg.waitForSelector(`${T('ns-map')}, ${T('ns-drop-err')}`, { timeout: 15000 }); };
async function toSummary(pg, label) {
  for (let i = 0; i < 14 && await pg.locator(T('ns-summary')).count() === 0; i++) {
    if (await pg.locator(T('ns-name')).count() && !(await pg.inputValue(T('ns-name')))) { await pg.fill(T('ns-name'), 'Src ' + label); await pg.fill(T('ns-code'), 'NS-SRC'); }
    if (await pg.locator(T('ns-start')).count() && !(await pg.inputValue(T('ns-start')))) await pg.fill(T('ns-start'), '2027-01-05');
    await pg.click(T('ns-next')); await pg.waitForTimeout(40);
  }
  await pg.waitForSelector(T('ns-summary'), { timeout: 5000 });
}

// each reader: the mapping preview, the filled answers carry a source badge and a cite, the build reaches the merge review or the result
async function sources() {
  for (const [label, f, isProject, badge] of [['XER', buf('demo.xer', XER), true, 'file'], ['P6 XML', buf('demo.xml', xerToP6XML(XER).text, 'text/xml'), true, 'file'], ['MSP XML', buf('plan.xml', MSP, 'text/xml'), true, 'file'], ['PDF', buf('scope.pdf', PDF, 'application/pdf'), false, 'pdf']]) {
    const { ctx, pg, errors } = await open(1440);
    await dropFile(pg, f);
    ok(await pg.locator(T('ns-map')).count() === 1, `${label}: the mapping preview shows` + (await pg.locator(T('ns-drop-err')).count() ? ' (error: ' + await pg.locator(T('ns-drop-err')).innerText() + ')' : ''));
    if (await pg.locator(T('ns-map')).count() !== 1) { await ctx.close(); continue; }
    if (isProject) ok(/\d+/.test(await pg.locator(T('ns-map-rows')).innerText()), `${label}: the preview counts activities`);
    else ok(/2027/.test(await pg.locator(T('ns-map')).innerText()), 'PDF: the preview quotes the page');
    await pg.click(T('ns-use'));
    await toSummary(pg, label);
    ok(await pg.locator(`[data-testid^=ns-sum-] [data-testid=ns-src-${badge}]`).count() > 0, `${label}: the summary shows a "${badge}" badge`);
    ok(await pg.locator('[data-testid^=ns-sum-] .ns-cite').filter({ hasText: /\S/ }).count() > 0, `${label}: a cite shows in the summary`);
    if (isProject) {
      await pg.click(T('ns-build'));
      await pg.waitForSelector(`${T('ns-result')}, ${T('ns-review')}, ${T('ns-problems')}`, { timeout: 20000 });
      if (await pg.locator(T('ns-review')).count()) {
        await pg.waitForTimeout(900);
        const n = async (k) => +((await pg.locator(T('ns-c-' + k)).innerText()).match(/\d+/) || [0])[0];
        const [m, a, k] = [await n('matched'), await n('added'), await n('kept')];
        ok(m + a + k > 0, `${label}: the merge review counts matched ${m}, added ${a}, kept ${k}`);
      } else ok(await pg.locator(T('ns-result')).count() === 1, `${label}: built straight to the result`);
    }
    ok(errors.length === 0, `${label}: no page errors` + (errors.length ? ': ' + errors[0] : ''));
    await ctx.close();
  }
}

// PRD A5: a bad file shows the reader text, the answers stay, nothing is written
async function problems() {
  const { ctx, pg } = await open(1440);
  const before = await nProjects(pg);
  await pg.fill(T('ns-name'), 'Kept name'); await pg.fill(T('ns-code'), 'NS-KEEP');
  await pg.click(T('ns-next'));
  await dropFile(pg, buf('bad.pdf', '%PDF-1.4 x', 'application/pdf'));
  ok(/\S/.test(await pg.locator(T('ns-drop-err')).innerText()), 'bad PDF: the error panel shows the reader text');
  ok(await pg.locator(T('ns-map')).count() === 0, 'bad PDF: no mapping is offered');
  await pg.click(T('ns-step-identity'));
  ok(await pg.inputValue(T('ns-name')) === 'Kept name', 'bad PDF: the wizard keeps the answers');
  ok(await nProjects(pg) === before, 'bad PDF: nothing is written');
  // a loop: the file reads, the build reports the problem and offers no Accept
  await dropFile(pg, buf('loop.csv', LOOP, 'text/csv'));
  await pg.click(T('ns-use'));
  await toSummary(pg, 'loop');
  await pg.click(T('ns-build'));
  await pg.waitForSelector(`${T('ns-result')}, ${T('ns-review')}, ${T('ns-problems')}`, { timeout: 20000 });
  if (await pg.locator(T('ns-review')).count()) await pg.click(T('ns-continue'));
  await pg.waitForSelector(T('ns-problems'), { timeout: 5000 });
  ok(await pg.locator(T('ns-accept')).count() === 0, 'loop: the problem panel shows and Accept is not offered');
  ok(await nProjects(pg) === before, 'loop: nothing is written');
  await ctx.close();
}
// NS-09: a chat sentence opens the wizard prefilled (rules path, no model); nothing is written
async function agentDoor() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' }), pg = await ctx.newPage();
  await seedReturningPlanner(ctx);
  await pg.goto(BASE); await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.waitForFunction(() => window.__wsApp?.state.ready && !window.__wsApp.state.agent.busy);
  const before = await nProjects(pg);
  await pg.evaluate(() => window.__wsApp.agentSend('Open the New schedule wizard for a 12 km pipeline starting 5 Jan 2027'));
  await pg.waitForSelector(T('f190'), { timeout: 15000 }).catch(async error => {
    const reply = await pg.evaluate(() => window.__wsApp?.state.agent.msgs.at(-1)?.text);
    console.error('Schedule builder reply:', reply);
    throw error;
  });
  ok(await pg.locator(T('ns-q-identity')).count() === 1, 'chat: the wizard opens on the identity question (name and code are still asked)');
  ok(/pipeline/i.test(await pg.locator(T('ns-pack')).evaluate(e => e.value + ' ' + e.selectedOptions[0].text).catch(() => '')), 'chat: the pipeline pack is chosen');
  await pg.fill(T('ns-name'), 'Chat pipeline'); await pg.fill(T('ns-code'), 'NS-CHAT'); await pg.click(T('ns-next'));
  ok(await pg.locator(T('ns-km')).count() === 1 && await pg.inputValue(T('ns-km')) === '12', 'chat: the scope question shows the 12 km read from the sentence');
  await toSummary(pg, 'chat');
  ok(/2027-01-05/.test(await pg.locator(T('ns-sum-dates')).innerText()) && /12 km/.test(await pg.locator(T('ns-sum-scope')).innerText()), 'chat: the summary shows start 2027-01-05 and 12 km');
  ok(/chat/.test(await pg.locator(T('ns-sum-dates')).innerText()), 'chat: the answer cites the sentence');
  ok(await nProjects(pg) === before, 'chat: nothing is written before Accept');
  await ctx.close();
}
try {
  await run(1440, true);
  await sources();
  await problems();
  await agentDoor();
  await run(1024, false);
  await run(390, false);
} finally { await browser.close(); }
if (fails) { console.log(fails + ' check(s) failed'); process.exit(1); }
console.log('test-new-schedule-ui: all checks passed');
