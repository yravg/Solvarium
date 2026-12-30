// WF-T06 Drafts window UI smoke (dev server, UI_URL): the nine drafts render, edit / Reset, Copy, Word / Excel / PowerPoint downloads, Preview,
// Insert into chat, keyboard pick, the chat reply of agent/draftChat.js, the shell path (Ctrl+K "Drafts") and the draft finish = the status bar FINISH,
// at 1440 and 1024 px. OUT=<dir> keeps the screenshots and the downloaded files for an outside reader.
// Usage: npx vite --port 33185 --strictPort &  UI_URL=http://127.0.0.1:33185 node scripts/test-drafts-ui.mjs
import { chromium } from 'playwright';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const BASE = process.env.UI_URL || 'http://localhost:33033', OUT = process.env.OUT || mkdtempSync(join(tmpdir(), 'drafts-ui-'));
let fails = 0; const ok = (c, m, got) => { console.log((c ? '  ok   ' : '  FAIL ') + m + (!c && got !== undefined ? '  [got ' + JSON.stringify(got).slice(0, 300) + ']' : '')); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch(); const errors = [];
try {
  for (const [w, h] of [[1440, 900], [1024, 768]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] });
    await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
    const pg = await ctx.newPage(); pg.on('pageerror', (e) => errors.push(e.message));
    await pg.goto(BASE + '/ws-harness.html?f=F198');
    await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 90000 });
    await pg.waitForSelector(T('f198-text'), { timeout: 60000 });
    const txt = () => pg.locator(T('f198-text')).inputValue();
    const t0 = await txt();
    ok(/^Subject: .*weekly schedule status/.test(t0) && /\[\d\]/.test(t0) && t0.includes('\nSources:\n'), w + ': weekly email drafted with citations', t0.slice(0, 200));
    ok(/Sources cited/.test(await pg.locator(T('f198-status')).innerText()), w + ': status line counts sources');
    await pg.screenshot({ path: OUT + '/f198-email-' + w + '.png' });
    if (w === 1024) { await ctx.close(); continue; }
    for (const k of ['monthly-narrative', 'basis-of-schedule', 'eot-letter', 'milestone-table', 'lookahead-sheet', 'weekly-onepager', 'mpr-section', 'meeting-slides']) {
      await pg.click(T('f198-kind-' + k));
      await pg.waitForFunction((k) => document.querySelector('[data-testid="f198"]').dataset.kind === k, k);
      const v = await txt();
      ok(v.length > 80 && !/undefined|NaN/.test(v), k + ': drafted (' + v.split('\n')[0].slice(0, 70) + ')');
    }
    await pg.click(T('f198-kind-monthly-narrative'));
    await pg.screenshot({ path: OUT + '/f198-narrative-1440.png' });
    // edit, then reset
    const before = await txt();
    await pg.locator(T('f198-text')).fill(before + '\nCause of the drainage slip: wet weather week 31.');
    ok((await txt()).endsWith('wet weather week 31.') && /edited/i.test(await pg.locator(T('f198-status')).innerText()), 'editing changes the draft, status says edited');
    // export Word from the edited text
    let dl = pg.waitForEvent('download'); await pg.click(T('f198-save-docx')); let d = await dl; await d.saveAs(OUT + '/narrative.docx');
    ok(/\.docx$/.test(d.suggestedFilename()), 'Word export: ' + d.suggestedFilename());
    // copy
    await pg.click(T('f198-copy'));
    const clip = await pg.evaluate(() => navigator.clipboard.readText());
    ok(clip === await txt(), 'Copy puts the edited text on the clipboard');
    await pg.click(T('f198-reset'));
    ok((await txt()) === before, 'Reset to the schedule restores the generated draft');
    // preview
    await pg.click(T('f198-view-preview')); await pg.waitForSelector(T('f198-preview'));
    const heading = pg.frameLocator(T('f198-preview')).locator('h1');
    await heading.first().waitFor();
    ok(await heading.count() === 1 && await heading.innerText() === before.split('\n')[0].replace(/^#\s+/, ''), 'Preview renders the generated draft title');
    await pg.screenshot({ path: OUT + '/f198-preview-1440.png' });
    await pg.click(T('f198-view-edit'));
    // milestone table -> xlsx ; slides -> pptx ; look-ahead -> xlsx
    await pg.click(T('f198-kind-milestone-table')); dl = pg.waitForEvent('download'); await pg.click(T('f198-save-xlsx')); d = await dl; await d.saveAs(OUT + '/milestones.xlsx'); ok(/\.xlsx$/.test(d.suggestedFilename()), 'Excel export of the milestone table');
    await pg.click(T('f198-kind-lookahead-sheet')); dl = pg.waitForEvent('download'); await pg.click(T('f198-save-xlsx')); d = await dl; await d.saveAs(OUT + '/lookahead.xlsx'); ok(true, 'Excel export of the look-ahead');
    await pg.click(T('f198-kind-meeting-slides')); dl = pg.waitForEvent('download'); await pg.click(T('f198-save-pptx')); d = await dl; await d.saveAs(OUT + '/slides.pptx'); ok(/\.pptx$/.test(d.suggestedFilename()), 'PowerPoint export of the slides');
    await pg.click(T('f198-kind-eot-letter')); dl = pg.waitForEvent('download'); await pg.click(T('f198-save-docx')); d = await dl; await d.saveAs(OUT + '/letter.docx');
    ok(/No delay event chosen|notice of the delay event/.test(await txt()), 'EoT letter: says plainly whether an event is chosen');
    await pg.screenshot({ path: OUT + '/f198-letter-1440.png' });
    // insert into chat
    await pg.click(T('f198-kind-weekly-email'));
    const em = await txt();
    await pg.click(T('f198-insert'));
    const last = await pg.evaluate(() => { const m = window.__wsApp.state.agent.msgs; return m[m.length - 1]; });
    ok(last && last.role === 'agent' && last.text === em, 'Insert into chat puts the draft in the thread as is');
    // keyboard: focus the first kind, Tab to the next, Enter picks it
    await pg.locator(T('f198-kind-weekly-email')).focus(); await pg.keyboard.press('Tab'); await pg.keyboard.press('Enter');
    await pg.waitForFunction(() => document.querySelector('[data-testid="f198"]').dataset.kind === 'monthly-narrative');
    ok(true, 'keyboard: Tab + Enter picks the next draft');
    // chat route (simulated until the router lands): the reply the router would push, with its Open chip
    const rep = await pg.evaluate(async () => { const m = await import('/src/agent/draftChat.ts'); return m.draftReply(window.__wsApp, 'Draft the weekly status email for the client'); });
    ok(rep && rep.opens && rep.opens[0].feature === 'F198' && rep.text.includes('Nothing is sent'), 'draftReply: chat reply with the Open chip');
    ok(await pg.evaluate(async () => (await import('/src/agent/draftChat.ts')).draftReply(window.__wsApp, 'When does the project finish?')) === null, 'draftReply: other questions fall through');
    await ctx.close();
  }
  // the real shell: Search (Ctrl+K) -> "drafts" -> Enter opens the window
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
    const pg = await ctx.newPage(); pg.on('pageerror', (e) => errors.push(e.message));
    await pg.goto(BASE + '/demo#tab=gantt');
    const box = pg.getByTestId('wq-palette-input');
    await pg.getByTestId('hdr-search').getByText('Ctrl+K', { exact: true }).waitFor();
    await pg.waitForFunction(() => window.__wsApp?.state.ready && window.__wsApp?.wsFeature('F28'));
    await pg.keyboard.press('ControlOrMeta+k');
    await box.waitFor(); await box.fill('Drafts');
    await pg.waitForTimeout(800);
    await pg.screenshot({ path: OUT + '/palette-1440.png' });
    await pg.keyboard.press('Enter');
    const got = await pg.waitForSelector(T('f198-text'), { timeout: 30000 }).then(() => true, () => false);
    ok(got, 'shell: Ctrl+K "Drafts" opens the Drafts window');
    const sb = await pg.evaluate(() => document.body.innerText.match(/FINISH\s+(\d\d)-(\w\w\w)-(\d\d)/));
    const dt = await pg.locator(T('f198-text')).inputValue();
    ok(sb && dt.includes('Forecast completion is ' + (+sb[1]) + ' ' + sb[2] + ' 20' + sb[3]), 'the draft finish equals the status bar FINISH', sb && sb[0]);
    await pg.waitForTimeout(500);
    await pg.screenshot({ path: OUT + '/shell-f198-1440.png' });
    await ctx.close();
  }
} finally { await browser.close(); }
ok(!errors.length, 'no page errors', errors);
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
