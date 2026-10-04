// Browser smoke for the chat agent's live analysis answers (QSR-012, TIA-001, PRG-001): the real glue of agent/analysisLive.js `live`
// (risk state, worker-pool Monte Carlo, TIA store) on an open project, and the demo note on the demo. Synthetic PSPLIB project, no client data.
// Usage: UI_URL=http://localhost:33182 node scripts/test-pl2-agent-ui.mjs   (dev server up)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + String(got).slice(0, 300) : '')); if (!c) fails++; };

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE);
  // the App class instance, through the React fiber of the root
  await page.waitForFunction(() => {
    const root = document.getElementById('root'), k = root && Object.keys(root).find(x => x.startsWith('__reactContainer$'));
    let f = k && root[k]; const seen = [];
    while (f) { if (f.stateNode && f.stateNode.agentAnalysis) { window.__app = f.stateNode; return f.stateNode.state.ready; } f = f.child || (seen.push(f), f.sibling) || null; }
    return false;
  }, null, { timeout: 60000 });
  const ask = (q) => page.evaluate(async (m) => { const r = await window.__app.agentAnalysis(m, null); return r ? { text: r.text, demo: r.record.demo, state: r.record.state, proposal: !!r.proposal } : null; }, q);

  const demo = await ask('What is the P80 finish?');
  ok(demo && demo.demo === true && /Demo data: not this project\.$/.test(demo.text), 'demo project: the answer says it is demo data', demo && demo.text);

  await page.evaluate(() => window.__app.initDataset('j30', false));
  await page.waitForFunction(() => window.__app.state.ready && window.__app.state.datasetKey === 'j30' && window.__app.project, null, { timeout: 60000 });
  const info = await page.evaluate(() => { const p = window.__app.project, c = window.__app.E.solveCPM(p); const crit = p.activities.filter(a => a.dur > 1 && c.TF[a.id] === 0 && a.preds.length); return { n: p.activities.length, host: crit[0].id, start: window.__app.state.startDate, snap: JSON.stringify(p.activities) }; });
  const d = (n) => new Date(Date.parse(info.start + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10).split('-').reverse().join('/');

  const none = await ask('What is the P80 finish?');
  ok(none && none.demo === false && none.state === 'unavailable' && /nothing to simulate/.test(none.text), 'open project without ranges or risks: no number is made up', none && none.text);

  await page.evaluate(() => { const p = window.__app.project, inputs = {}; for (const a of p.activities) if (a.dur > 0) inputs[a.id] = { o: a.dur, ml: a.dur, p: a.dur + 3, dist: 'tri' }; return new Promise(res => window.__app.setState(s => ({ an: { ...s.an, risk: { ...(s.an.risk || {}), inputs, iterations: 1000 } } }), res)); });
  const p80 = await ask('Run the QSRA and give me P50 and P80');
  ok(p80 && p80.state === 'ok' && /The finish is \*\*P50 \d\d\/\d\d\/\d{4} · P80 \d\d\/\d\d\/\d{4}\*\*/.test(p80.text) && /Monte Carlo run in this turn \(not saved\) · 1,000 iterations · seed 42/.test(p80.text), 'open project with ranges: Monte Carlo runs in the turn (worker pool) and the asked P-dates come back', p80 && p80.text);
  const drv = await ask('What are the top risk drivers?');
  ok(drv && drv.state === 'ok' && /Most often critical: \*\*/.test(drv.text), 'risk drivers come from a run made in the turn', drv && drv.text);

  const fr = await ask(`Insert a fragnet: late delivery, 5 days before ${info.host}`);
  ok(fr && fr.state === 'ok' && /Completion \d\d\/\d\d\/\d{4} → \*\*\d\d\/\d\d\/\d{4} \(\+5 wd\)\*\*/.test(fr.text) && /Entitlement\*\* 5 wd by prospective TIA/.test(fr.text) && !fr.proposal, 'fragnet draft: +5 wd on a critical activity of the open project', fr && fr.text);

  const pr = await ask(`Record progress as of ${d(6)}: ${info.host} started ${d(4)} 50%`);
  ok(pr && pr.state === 'ok' && new RegExp(`Progress as of ${d(6)} \\(partial\\): \\*\\*\\d+ changes on 1 activity\\*\\*`).test(pr.text) && /Preview only/.test(pr.text) && !pr.proposal, 'progress: free text becomes a preview of statusUpdate', pr && pr.text);

  ok(await page.evaluate((snap) => JSON.stringify(window.__app.project.activities) === snap, info.snap), 'the open project is unchanged after every answer');
  ok(errors.length === 0, 'no page errors', errors.join(' | '));
} finally { await browser.close(); }
console.log(fails ? `\n${fails} FAILED` : '\nall pl2-agent UI checks passed');
process.exit(fails ? 1 : 0);
