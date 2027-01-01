// F200 Reviews window, browser half of scripts/test-review-workflow.mjs (local, not CI: needs Chromium). A document goes through the
// steps of the inspector: signed in order by different people, the author refused at Approval, returned with a reason, re-issued as A2,
// a wrong file refused by its checksum; the book is saved in the project; a chat proposal is approved and applied; a saved version is sent for approval and the version history shows the approval. Starts its own Vite server.
// Run: node scripts/test-review-ui.mjs [shots dir]
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { chromium } from 'playwright';

const PORT = 33983, BASE = 'http://127.0.0.1:' + PORT, SHOTS = process.argv[2] || '';
const T = (id) => '[data-testid="' + id + '"]';
let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ok  ' + m); };
const file = (text) => ({ name: 'narrative.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 ' + text) });
const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
try {
  for (let i = 0; ; i++) { try { if ((await fetch(BASE + '/')).ok) break; } catch { /* not up yet */ } if (i > 120) throw new Error('vite did not start'); await new Promise(r => setTimeout(r, 500)); }
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 1400, height: 950 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage(), errors = [];
  pg.on('pageerror', (e) => errors.push(e.message));
  const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: join(SHOTS, name + '.png') }); };
  const as = async (who) => { await pg.fill(T('f200-who'), who); };
  const sign = async (who, note, { refused = false } = {}) => {
    const step = await pg.innerText(T('f200-m-step'));
    await as(who);
    if (note) await pg.fill(T('f200-note'), note);
    await pg.click(T('f200-sign'));
    if (refused) await pg.getByTestId('f200-error').waitFor();
    else await pg.waitForFunction(previous =>
      document.querySelector('[data-testid="f200-m-step"]')?.textContent !== previous, step);
  };
  const err = async () => (await pg.locator(T('f200-error')).count()) ? pg.innerText(T('f200-error')) : '';

  await pg.goto(BASE + '/ws-harness.html?f=F200', { timeout: 240000, waitUntil: 'domcontentloaded' });
  await pg.waitForSelector(T('f200'), { timeout: 240000 });
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 90000 });
  ok(await pg.locator(T('f200-empty')).count() === 1 && await pg.locator(T('f200-pick')).count() === 1, 'an empty register says how to start; the inspector waits for a pick');

  await pg.click(T('f200-new'));
  await pg.click(T('f200-create'));
  ok(/Type your name/.test(await err()), 'no name under Signing as: nothing starts');
  await as('A. Planner');
  await pg.locator(T('f200-new-file-input')).setInputFiles(file('first issue'));
  await pg.waitForSelector(T('f200-new-file-name'));
  ok(/narrative\.pdf · checksum [0-9a-f]{12}/.test(await pg.innerText(T('f200-new-file-name'))) && await pg.inputValue(T('f200-new-title')) === 'narrative', 'the attached file shows its checksum and names the review');
  await pg.fill(T('f200-new-title'), 'Baseline schedule narrative'); await pg.fill(T('f200-new-docNo'), 'PRJ-GEN-PLN-0001');
  await pg.fill(T('f200-new-discipline'), 'Planning'); await pg.fill(T('f200-new-type'), 'Report'); await pg.fill(T('f200-new-originator'), 'CTR'); await pg.fill(T('f200-new-party'), 'CPY'); await pg.fill(T('f200-new-due'), '2020-01-10');
  await pg.click(T('f200-create'));
  await pg.waitForSelector(T('f200-inspector'));
  ok(await pg.innerText(T('f200-docno')) === 'PRJ-GEN-PLN-0001 · Rev A1' && await pg.innerText(T('f200-status')) === 'DRAFT' && /\d+d overdue/.test(await pg.innerText(T('f200-overdue'))), 'the inspector: document number · Rev A1, DRAFT, days overdue');
  ok(await pg.locator(T('f200-cycle-A1') + ' [data-testid^="f200-step-"]').count() === 11 && /EXTERNAL · CPY/.test(await pg.innerText(T('f200-cycle-A1'))), 'the workflow shows 5 internal and 6 external steps for CPY');
  ok(await pg.innerText(T('f200-m-step')) === 'Draft' && /narrative\.pdf/.test(await pg.innerText(T('f200-subject'))), 'current step Draft; the file under review is named');

  await sign('A. Planner'); await sign('B. Reviewer', 'two typos'); await sign('C. Lead');
  ok(await pg.innerText(T('f200-status')) === 'IN REVIEW' && await pg.innerText(T('f200-m-step')) === 'Approval' && await pg.getAttribute(T('f200-step-lead'), 'data-state') === 'done', 'three signatures: IN REVIEW, next is Approval');
  await sign('A. Planner', undefined, { refused: true });
  ok(/A\. Planner prepared this revision and cannot sign Approval/.test(await err()) && await pg.innerText(T('f200-m-step')) === 'Approval', 'the author is refused at Approval');
  await sign('D. Manager'); await sign('A. Planner'); await sign('E. DocControl');
  ok(await pg.innerText(T('f200-m-step')) === 'Distributed' && /B\. Reviewer/.test(await pg.innerText(T('f200-step-review'))) && /two typos/.test(await pg.innerText(T('f200-step-review'))), 'each step shows who signed and the note');
  await shot('f200-in-review');

  await as('F. Client'); await pg.click(T('f200-return'));
  ok(/Give the reason/.test(await err()), 'a return without a reason is refused');
  await pg.fill(T('f200-note'), 'Float path of area B is missing'); await pg.click(T('f200-return'));
  await pg.waitForSelector(T('f200-revise'));
  ok(await pg.innerText(T('f200-status')) === 'RETURNED' && await pg.locator(T('f200-sign')).count() === 0, 'returned: no step can be signed, New revision is offered');
  await pg.locator(T('f200-verify-input')).setInputFiles(file('first issue'));
  ok(/is the file under review/.test(await pg.innerText(T('f200-msg'))), 'the same file checks out by its checksum');
  await as('A. Planner'); await pg.click(T('f200-revise'));
  ok(/what changed/.test(await err()), 'a revision must say what changed');
  await pg.locator(T('f200-verify-input')).setInputFiles(file('second issue'));
  await pg.waitForSelector(T('f200-next-file'));
  await pg.fill(T('f200-note'), 'Area B float path added'); await pg.click(T('f200-revise'));
  await pg.waitForSelector(T('f200-cycle-A2'));
  ok(await pg.innerText(T('f200-docno')) === 'PRJ-GEN-PLN-0001 · Rev A2' && await pg.innerText(T('f200-status')) === 'DRAFT', 'Rev A2 is open on the new file');
  await pg.locator(T('f200-verify-input')).setInputFiles(file('first issue'));
  ok(/is not the file under review/.test(await err()), 'the old file is refused for A2: its checksum differs');
  const hist = await pg.innerText(T('f200-history'));
  ok(/A2[\s\S]*Area B float path added[\s\S]*A1[\s\S]*Superseded/.test(hist), 'revision history: A2 current, A1 superseded');
  await pg.uncheck(T('f200-current-only'));
  ok(await pg.locator(T('f200-cycle-A1')).count() === 1 && /Returned at Distributed — Rev A1: Float path of area B is missing/.test(await pg.innerText(T('f200-audit'))), 'earlier cycles on request; the audit trail holds the return and its reason');
  const stored = await pg.evaluate(() => { const b = window.__wsApp.project.ext.F200; return { n: b.items.length, revs: b.items[0].cycles.map(c => c.rev + ':' + c.status), audit: b.items[0].audit.length, bytes: JSON.stringify(b).includes('second issue') }; });
  ok(stored.n === 1 && stored.revs.join() === 'A1:superseded,A2:open' && stored.audit === 9 && !stored.bytes, 'the book is in the project (ext.F200): 2 cycles, 9 audit lines, and no file content');
  ok(/1 reviews · 0 in review · 0 returned · 0 approved · 1 overdue/.test(await pg.innerText(T('f200-counts'))), 'the header counts the register');
  await shot('f200-a2');

  // a schedule change: a pending proposal of the chat is sent for approval, approved by other people, then applied
  await pg.evaluate(() => window.__wsApp.agentSend('Add 50% to the duration of all #Piling activities'));
  await pg.waitForFunction(() => (window.__wsApp.state.agent.msgs || []).some(m => m.proposal && m.proposal.status === 'pending'), null, { timeout: 60000 });
  const before = await pg.evaluate(() => JSON.stringify(window.__wsApp.project.activities.map(a => a.dur)));
  await as('A. Planner'); await pg.click(T('f200-new')); await pg.selectOption(T('f200-new-kind'), 'change');
  await pg.selectOption(T('f200-new-proposal'), { index: 1 });
  ok((await pg.inputValue(T('f200-new-title'))).length > 5, 'a pending chat proposal is offered and names the review');
  await pg.click(T('f200-create'));
  await pg.waitForSelector(T('f200-cycle-A1'));
  ok(await pg.locator(T('f200-cycle-A1') + ' [data-testid^="f200-step-"]').count() === 3 && await pg.locator(T('f200-apply')).count() === 0, 'a schedule change: Proposed, Impact check, Approval; nothing can be applied before approval');
  await sign('A. Planner'); await sign('C. Lead'); await sign('A. Planner', undefined, { refused: true });
  ok(/cannot sign Approval/.test(await err()), 'the proposer cannot approve the change');
  await sign('D. Manager');
  await pg.waitForSelector(T('f200-apply'));
  ok(await pg.innerText(T('f200-status')) === 'APPROVED' && await pg.evaluate((b) => JSON.stringify(window.__wsApp.project.activities.map(a => a.dur)) === b, before), 'approved, and the schedule is still unchanged until it is applied');
  await pg.click(T('f200-apply'));
  await pg.waitForFunction((b) => JSON.stringify(window.__wsApp.project.activities.map(a => a.dur)) !== b, before, { timeout: 30000 });
  await pg.waitForFunction(() => /Approved change applied to the schedule/.test(document.querySelector('[data-testid="f200-audit"]').innerText), null, { timeout: 30000 });
  ok(await pg.evaluate(() => window.__wsApp.state.agent.msgs.some(m => m.proposal && m.proposal.status === 'accepted')) && /Approved change applied to the schedule/.test(await pg.innerText(T('f200-audit'))), 'Apply accepts the proposal in the chat: durations change and the audit trail says so');
  await shot('f200-change');

  await pg.click('[data-testid="tab-versions"]');
  await pg.waitForSelector(T('f200-versions'));
  await pg.waitForFunction(() => !/Reading the saved versions/.test(document.querySelector('[data-testid="f200-versions"]').innerText), null, { timeout: 30000 });
  // a baseline: the open project is saved as a version, that version is sent for approval, approved, and the history shows it
  if (await pg.locator(T('f200-v-none')).count() === 1) {
    await pg.evaluate(() => window.__wsApp.projSaveDemo());
    await pg.waitForFunction(() => (window.__wsApp.state.projRows || []).length > 0, null, { timeout: 60000 });
    await pg.evaluate(() => { const a = window.__wsApp; return a.projOpen(a.state.projRows[a.state.projRows.length - 1]); });
    await pg.waitForSelector('[data-testid^="f200-v-send-"]', { timeout: 60000 });
  }
  const ver = (await pg.locator('[data-testid^="f200-v-send-"]').first().getAttribute('data-testid')).replace('f200-v-send-', '');
  ok(/not reviewed/.test(await pg.innerText(T('f200-v-' + ver))), 'the version history lists the saved version as not reviewed');
  await pg.click(T('f200-v-send-' + ver));
  await pg.waitForSelector(T('f200-form'));
  ok(await pg.inputValue(T('f200-new-kind')) === 'baseline' && await pg.inputValue(T('f200-new-version')) === ver && /^Baseline /.test(await pg.inputValue(T('f200-new-title'))), 'Send for approval opens the form on that version');
  await as('A. Planner'); await pg.click(T('f200-create'));
  await pg.waitForSelector(T('f200-step-prepared'));
  ok(/[0-9a-f]{12}/.test(await pg.innerText(T('f200-subject'))) && await pg.locator(T('f200-cycle-A1') + ' [data-testid^="f200-step-"]').count() === 4, 'the baseline review names the version with its checksum; four internal steps');
  await sign('A. Planner'); await sign('C. Lead'); await sign('D. Manager'); await sign('A. Planner');
  ok(await pg.innerText(T('f200-status')) === 'APPROVED', 'prepared, checked, approved by another person, issued: APPROVED');
  await pg.click('[data-testid="tab-versions"]');
  await pg.waitForFunction((v) => /APPROVED/.test(document.querySelector('[data-testid="f200-v-' + v + '"]').innerText), ver, { timeout: 30000 });
  ok(/Rev A1 · A\. Planner/.test(await pg.innerText(T('f200-v-' + ver))), 'the version history shows which review approved the version, by whom and when');
  await shot('f200-versions');
  ok(errors.length === 0, 'no page error: ' + errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log('review ui: ' + n + ' checks ok');
} finally { try { process.kill(-vite.pid); } catch { /* already gone */ } }
