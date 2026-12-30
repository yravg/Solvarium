// F206 skills in the browser: the Home skill menu (mode switch, All skills with Auto switches, Groups with a starter template,
// Only this and an own group, New skill with the alike check, Edit) and screen F206 (health, table, float window, r=F206).
// Local mode (no accounts API) and a mocked /api/skills (page.route). Needs a dev server on UI_URL. Run from app/: node scripts/test-skills-ui.mjs
import { chromium } from 'playwright';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33033';
let n = 0, bad = 0;
const ok = (c, m) => { n++; if (!c) bad++; console.log((c ? '  ok  ' : '  FAIL ') + m); };
const b = await chromium.launch();
const fresh = async (vp, setup) => {
  const ctx = await b.newContext({ viewport: vp });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message));
  if (setup) await setup(pg);
  await pg.goto(BASE + '/'); await pg.waitForFunction(() => window.__wsApp && window.__wsApp.state.ready, null, { timeout: 40000 }).catch(() => {});
  await pg.waitForSelector('[data-testid=home-cmp-skill]', { timeout: 60000 }).catch(() => {});
  return { ctx, pg, errs };
};
const count = (pg, sel) => pg.locator(sel).count();
const attr = (pg, sel, a) => pg.locator(sel).first().getAttribute(a);
const local = (pg) => pg.evaluate(() => JSON.parse(localStorage.getItem('solv.skills.v1') || '{}'));
const geometry = (pg, sel) => pg.evaluate((s) => {
  const m = document.querySelector(s); if (!m) return null;
  const r = m.getBoundingClientRect(), rows = [...m.querySelectorAll(':scope > [role^=menuitem], :scope .sk-g')].map(x => x.getBoundingClientRect());
  let overlap = 0; for (let i = 1; i < rows.length; i++) if (rows[i].top < rows[i - 1].bottom - 1) overlap++;
  return { inside: r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0, overlap, fits: document.documentElement.scrollWidth <= innerWidth + 2 };
}, sel);

for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  const tag = vp.width + 'x' + vp.height;
  const { ctx, pg, errs } = await fresh(vp);
  if (!(await count(pg, '[data-testid=home-cmp-skill]'))) { ok(vp.width < 600, tag + ': no Home composer on this phone layout (skill menu not shown there)'); await ctx.close(); continue; }
  const chip = '[data-testid=home-cmp-skill]', menu = '[data-testid=hc-skills]';
  await pg.locator(chip).click();
  ok(await attr(pg, '[data-testid=sk-mode-auto]', 'aria-pressed') === 'true', tag + ': the mode switch reads Auto by default');
  ok(await count(pg, menu + ' [role=menuitemradio]') === 7 && await count(pg, '[data-testid=hc-sk-groups]') === 1 && await count(pg, '[data-testid=hc-sk-new]') === 1 && await count(pg, '[data-testid=hc-sk-health]') === 1, tag + ': Auto, No skill, five skills, then All, Groups, New skill, Skills health');
  let g = await geometry(pg, menu);
  ok(g && g.inside && g.overlap === 0 && g.fits, tag + ': the menu sits in the viewport, rows do not overlap, no sideways scroll ' + JSON.stringify(g));
  await pg.locator('[data-testid=sk-mode-manual]').click();
  ok(!/Auto/.test(await pg.locator(chip).innerText()) && (await local(pg)).prefs.mode === 'manual', tag + ': Manual: the chip drops Auto and the mode is saved');
  await pg.locator('[data-testid=sk-mode-auto]').click();
  ok(/Auto/.test(await pg.locator(chip).innerText()) && (await local(pg)).prefs.mode === 'auto', tag + ': Auto again');

  // All skills: the Auto switch per skill
  await pg.locator('[data-testid=hc-sk-all]').click();
  ok(await count(pg, menu + ' [role=menuitemradio]') === 14, tag + ': All skills lists the 14 presets');
  ok(await attr(pg, '[data-testid=sk-auto-dcma]', 'aria-checked') === 'true', tag + ': DCMA is in Auto');
  await pg.locator('[data-testid=sk-auto-dcma]').click();
  ok(await attr(pg, '[data-testid=sk-auto-dcma]', 'aria-checked') === 'false' && (await local(pg)).prefs.off.includes('dcma') && await count(pg, menu) === 1, tag + ': the switch takes DCMA out of Auto, the menu stays open');
  await pg.locator('[data-testid=sk-sort-name]').click();
  ok(await attr(pg, '[data-testid=sk-sort-name]', 'aria-pressed') === 'true', tag + ': sort A-Z');
  await pg.locator('[data-testid=hc-sk-back]').click();

  // Groups
  await pg.locator('[data-testid=hc-sk-groups]').click();
  await pg.locator('[data-testid=sk-tpl-add-health]').click();
  ok(await count(pg, '[data-testid=sk-group-g0]') === 1 && await pg.locator('[data-testid=sk-tpl-add-health]').isDisabled(), tag + ': the starter template becomes my group');
  ok(await attr(pg, '[data-testid=sk-group-sw-g0]', 'aria-checked') === 'mixed', tag + ': DCMA off makes the group mixed');
  await pg.locator('[data-testid=sk-group-sw-g0]').click();
  ok(await attr(pg, '[data-testid=sk-group-sw-g0]', 'aria-checked') === 'true' && !(await local(pg)).prefs.off.includes('dcma'), tag + ': a mixed group switches all on');
  await pg.locator('[data-testid=sk-group-sw-g0]').click();
  ok(await attr(pg, '[data-testid=sk-group-sw-g0]', 'aria-checked') === 'false' && (await local(pg)).prefs.off.length === 3, tag + ': and all off');
  await pg.locator('[data-testid=sk-only-g0]').click();
  ok((await local(pg)).prefs.off.length === 11 && await attr(pg, '[data-testid=sk-group-sw-g0]', 'aria-checked') === 'true', tag + ': Only this switches the 11 others off');
  await pg.locator('[data-testid=sk-group-name]').fill('Mine');
  await pg.locator('[data-testid=sk-group-save]').click();
  ok(await count(pg, '[data-testid=sk-group-g1]') === 1 && (await local(pg)).prefs.groups[1].ids.length === 3, tag + ': save the skills that are on as a group');
  await pg.locator('[data-testid=sk-group-name]').fill('mine');
  await pg.locator('[data-testid=sk-group-save]').click();
  ok(await count(pg, '[data-testid=sk-groups-note]') === 1 && await count(pg, '[data-testid=sk-group-g2]') === 0, tag + ': a name used twice is refused');
  g = await geometry(pg, menu);
  ok(g && g.inside && g.overlap === 0 && g.fits, tag + ': groups view geometry ' + JSON.stringify(g));
  await pg.locator('[data-testid=hc-sk-back]').click();

  // New skill: alike check, Make it anyway, then a plain one
  await pg.locator('[data-testid=hc-sk-new]').click();
  await pg.locator('[data-testid=sk-new-name]').fill('Schedule health (DCMA)');
  await pg.locator('[data-testid=sk-new-description]').fill('My own health checks');
  ok(await count(pg, '[data-testid=sk-alike-dcma]') === 1 && await pg.locator('[data-testid=sk-new-save]').isDisabled(), tag + ': a near copy is shown and Create waits');
  await pg.locator('[data-testid=sk-make-anyway]').click();
  ok(!(await pg.locator('[data-testid=sk-new-save]').isDisabled()), tag + ': Make it anyway enables Create');
  ok(await count(pg, '[data-testid=sk-local-note]') === 1, tag + ': not signed in: saved on this device only');
  await pg.locator('[data-testid=sk-new-save]').click();
  ok(await count(pg, menu + ' [role=menuitemradio]') === 15 && await count(pg, '[data-testid=hc-sk-schedule-health-dcma]') === 1, tag + ': the own skill joins All skills');
  await pg.locator('[data-testid=hc-sk-back]').click();
  await pg.locator('[data-testid=hc-sk-new]').click();
  await pg.locator('[data-testid=sk-new-name]').fill('Crane check');
  await pg.locator('[data-testid=sk-new-description]').fill('Check crane lifts against the lift plan and the weather window');
  await pg.locator('[data-testid=sk-new-body]').fill('List crane lifts and the wind limit of each.');
  ok(await count(pg, '[data-testid=sk-alike]') === 0, tag + ': nothing alike');
  await pg.locator('[data-testid=sk-new-save]').click();
  await pg.locator('[data-testid=sk-edit-crane-check]').click();
  ok(await pg.locator('[data-testid=sk-new-name]').inputValue() === 'Crane check', tag + ': Edit opens the skill');
  await pg.locator('[data-testid=sk-new-description]').fill('Check crane lifts and wind');
  await pg.locator('[data-testid=sk-new-save]').click();
  ok((await local(pg)).own.find(s => s.id === 'crane-check').description === 'Check crane lifts and wind', tag + ': Edit saves');
  await pg.locator('[data-testid=hc-sk-crane-check]').click();
  ok(/Crane check/.test(await pg.locator(chip).innerText()), tag + ': an own skill can be chosen');

  // F206
  await pg.locator(chip).click();
  await pg.locator('[data-testid=hc-sk-health]').click();
  await pg.waitForSelector('[data-testid=f206]', { timeout: 15000 }).catch(() => {});
  ok(await count(pg, '[data-testid=f206]') === 1 && await count(pg, menu) === 0, tag + ': Skills health opens screen F206 and closes the menu');
  ok(await count(pg, '[data-testid=f206-same]') === 1 && await count(pg, '[data-testid=f206-stale-crane-check]') === 1, tag + ': F206 lists the same-name copy and the unused own skill');
  ok(await count(pg, '[data-testid=f206-row-crane-check]') === 1 && await count(pg, '[data-testid=f206-export]') === 1, tag + ': the table and the local export');
  const layoutSuggestion = pg.getByTestId('ol-rec-dismiss');
  if (await layoutSuggestion.isVisible()) await layoutSuggestion.click();
  await pg.locator('[data-testid=f206-auto-crane-check]').click();
  ok((await local(pg)).prefs.off.includes('crane-check'), tag + ': the F206 switch takes a skill out of Auto');
  ok(/r=F206/.test(pg.url()) && /F206/.test(await pg.locator('body').innerText()), tag + ': the link carries r=F206 and the window title shows F206');
  const fit = await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2);
  ok(fit, tag + ': no sideways scroll with F206 open');
  ok(errs.length === 0, tag + ': no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// signed in (mocked API): the server's own skills show and a switch is a PUT
{
  const puts = []; let failPut = false;
  const { ctx, pg, errs } = await fresh({ width: 1440, height: 900 }, async (p) => {
    await p.route('**/api/skills', (r) => {
      if (r.request().method() === 'PUT') { const body = r.request().postDataJSON(); puts.push(body); if (failPut) return r.fulfill({ status: 500, json: { error: 'disk full' } }); return r.fulfill({ json: { prefs: body } }); }
      return r.fulfill({ json: { prefs: { mode: 'auto', off: [], groups: [], used: [{ id: 'srv-skill', at: '2026-12-01T00:00:00.000Z' }] }, own: [{ id: 'srv-skill', name: 'Server skill', description: 'From the server', body: 'x', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' }] } });
    });
  });
  await pg.locator('[data-testid=home-cmp-skill]').click();
  await pg.locator('[data-testid=hc-sk-all]').click();
  ok(await count(pg, '[data-testid=hc-sk-srv-skill]') === 1 && /Used 2026-12-01/.test(await pg.locator('[data-testid=hc-sk-srv-skill]').innerText()), 'signed in: the server skill with its last used date');
  await pg.locator('[data-testid=sk-auto-srv-skill]').click();
  await pg.waitForTimeout(300);
  ok(puts.length === 1 && puts[0].off.includes('srv-skill'), 'signed in: the switch is one PUT /api/skills');
  ok(await count(pg, '[data-testid=sk-save-err]') === 0, 'signed in: no save error after a good PUT');
  failPut = true;
  await pg.locator('[data-testid=sk-auto-srv-skill]').click();
  await pg.waitForSelector('[data-testid=sk-save-err]', { timeout: 5000 }).catch(() => null);
  ok(/disk full/.test(await pg.locator('[data-testid=sk-save-err]').innerText().catch(() => '')), 'signed in: a failed save is shown in the menu (role=alert)');
  ok(errs.length === 0, 'signed in: no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

// Auto + an own skill: the bubble keeps the typed text; the instructions travel hidden (assist o.skills / turn context.skills)
const OWN = { prefs: { mode: 'auto', off: [], groups: [], used: [] }, own: [{ id: 'crane-check', name: 'Crane check', description: 'Check crane lifts against the lift plan and the weather window', body: 'SECRET-INSTR list every crane lift with its wind limit.', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' }] };
const seed = (p) => p.addInitScript((o) => { try { localStorage.setItem('solv.skills.v1', JSON.stringify(o)); } catch { /* none */ } }, OWN);
const TYPED = 'check crane lifts for the weather window';
const bubble = (pg) => pg.evaluate(() => (window.__wsApp.state.agent.msgs.filter(m => m.role === 'user').at(-1) || {}).text);
{
  const { ctx, pg, errs } = await fresh({ width: 1440, height: 900 }, seed);
  await pg.evaluate(() => { const app = window.__wsApp, orig = app.agentSend; window.__skCalls = []; app.agentSend = function (t, by, o) { window.__skCalls.push({ t, o: o || {} }); return orig.call(this, t, by, o); }; window.__wsApp.setState(st => ({ ...st })); });
  await pg.waitForTimeout(200);
  await pg.locator('[data-testid=home-cmp-text]').fill(TYPED);
  await pg.locator('[data-testid=home-cmp-send]').click();
  await pg.waitForFunction(() => window.__skCalls && window.__skCalls.length, null, { timeout: 10000 }).catch(() => {});
  const call = await pg.evaluate(() => window.__skCalls[0] || null);
  ok(call && call.t === TYPED && /### Skill: Crane check\nSECRET-INSTR/.test(call.o.skills || ''), 'assist: agentSend gets the typed text and the skill as o.skills' + (call && call.t === TYPED && /SECRET-INSTR/.test(call.o.skills || '') ? '' : ' ' + JSON.stringify(call)));
  ok(await bubble(pg) === TYPED, 'assist: the user bubble is exactly the typed text');
  ok(await count(pg, '[data-testid=sk-used-line]') === 1 && /Crane check/.test(await pg.locator('[data-testid=sk-used-line]').innerText()), 'assist: the Skills used line names the skill');
  await pg.waitForFunction(() => !window.__wsApp.state.agent.busy, null, { timeout: 30000 }).catch(() => {});
  ok(!(await pg.evaluate(() => JSON.stringify(window.__wsApp.state.agent.msgs))).includes('SECRET-INSTR'), 'assist: the instructions are in no chat message');
  ok(errs.length === 0, 'assist: no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}
{
  const ME = { plan: 'free', mode: 'credits', wallet: 'personal', balance: { personal: { balance: 240, starter: 40, monthly: 0, purchased: 200, starterExpiresAt: null }, org: null },
    limits: { dailyCreditMessages: 20, usedToday: 0, compareMax: 2, compareRunsPerDay: 3, compareRunsUsed: 0, models: 'standard', fairUse: null }, byok: { status: 'unset', provider: null, hint: null, models: [] } };
  const MODELS = [{ id: 'gpt', name: 'GPT-5.5', vendor: 'OpenAI', tier: 'standard', vision: true, cost: 2, locked: false }];
  const sse = (frames) => frames.map(([e, d]) => 'event: ' + e + '\ndata: ' + JSON.stringify(d) + '\n\n').join('');
  const bodies = []; let gateNext = false;
  const { ctx, pg, errs } = await fresh({ width: 1440, height: 900 }, async (p) => {
    await seed(p);
    await p.route('**/api/ai/shell/me', r => r.fulfill({ json: ME }));
    await p.route('**/api/ai/shell/models*', r => r.fulfill({ json: MODELS }));
    await p.route('**/api/ai/shell/turn', r => {
      const body = JSON.parse(r.request().postData() || '{}'); bodies.push(body);
      if (gateNext) { gateNext = false; return r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 'byok_refused', message: 'Your key was refused.', cta: { action: 'credits-once' } }) }); }
      return r.fulfill({ status: 200, contentType: 'text/event-stream', body: sse([['start', { turnId: body.turnId, columns: [{ col: 0, model: 'gpt', name: 'GPT-5.5' }], hold: 2 }], ['delta', { col: 0, text: 'Two lifts.' }], ['done', { col: 0, usage: { inTok: 10, outTok: 5, credits: 1 } }], ['end', { turnId: body.turnId, balance: null }]]) });
    });
  });
  await pg.waitForTimeout(500);
  await pg.locator('[data-testid=home-cmp-model]').click();
  await pg.locator('[data-testid=hc-pk-gpt]').click();
  await pg.locator('[data-testid=home-cmp-text]').fill(TYPED);
  await pg.locator('[data-testid=home-cmp-send]').click();
  await pg.waitForFunction(() => !window.__wsApp.state.agent.busy, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(300);
  const tb = bodies[0] || {};
  ok(tb.context && Array.isArray(tb.context.skills) && tb.context.skills[0].name === 'Crane check' && /SECRET-INSTR/.test(tb.context.skills[0].text), 'turn: the request carries context.skills');
  ok(tb.skills === undefined && !JSON.stringify(tb.messages || []).includes('SECRET-INSTR') && (tb.messages || []).at(-1).content === TYPED, 'turn: the messages carry only the typed text');
  ok(await bubble(pg) === TYPED, 'turn: the user bubble is exactly the typed text');
  ok(await count(pg, '[data-testid=sk-used-line]') === 1, 'turn: the Skills used line shows');
  ok(errs.length === 0, 'turn: no page errors' + (errs.length ? ': ' + errs[0] : ''));
  // a credits-once retry resends the same skills (no new pick, the used date is not marked twice)
  gateNext = true; bodies.length = 0;
  await pg.locator('[data-testid=home-cmp-text]').fill(TYPED);
  const usedBefore = await pg.evaluate(() => JSON.parse(localStorage.getItem('solv.skills.v1')).prefs.used);
  await pg.locator('[data-testid=home-cmp-send]').click();
  await pg.waitForSelector('[data-testid=cbill-gate-cta]', { timeout: 10000 }).catch(() => {});
  const usedMid = await pg.evaluate(() => JSON.parse(localStorage.getItem('solv.skills.v1')).prefs.used);
  await pg.locator('[data-testid=cbill-gate-cta]').click();
  await pg.waitForFunction((n) => !window.__wsApp.state.agent.busy, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(300);
  const usedAfter = await pg.evaluate(() => JSON.parse(localStorage.getItem('solv.skills.v1')).prefs.used);
  ok(bodies.length === 2 && bodies[1].mode === 'credits' && JSON.stringify(bodies[1].context.skills) === JSON.stringify(bodies[0].context.skills) && /SECRET-INSTR/.test(bodies[1].context.skills[0].text), 'credits-once retry: the same context.skills as the first try');
  ok(JSON.stringify(usedAfter) === JSON.stringify(usedMid) && JSON.stringify(usedMid) !== JSON.stringify(usedBefore), 'credits-once retry: no second pick (used dates marked once)');
  ok(errs.length === 0, 'retry: no page errors' + (errs.length ? ': ' + errs[0] : ''));
  await ctx.close();
}

await b.close();
console.log(`\n${n - bad}/${n} passed`);
process.exit(bad ? 1 : 0);
