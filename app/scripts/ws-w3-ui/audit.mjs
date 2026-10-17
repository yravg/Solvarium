// Coverage audit, generated from the registry (never a hand-written list): every feature window is opened through the real window host and every
// control in its frame must carry a tip (data-tip, title, aria-label, placeholder, a label or visible text - what the shared tooltip layer shows),
// and a right-click inside the window must offer "What is this?" (the shared menu, or a window menu that carries it). The shell zones are scanned the same way.
// Windows that still fail are listed in KNOWN_OPEN below: the test fails when one of them is fully covered (remove it) or when any other window fails.
import { KNOWN_OPEN } from './auditOpen.mjs';

const CONTROLS = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], [role="checkbox"], summary';

// runs in the page: the controls of a root with no name a tooltip could show (the same ctrlName the tip layer uses)
const scan = async ([root, sel]) => {
  const r = document.querySelector(root);
  if (!r) return null;
  const { ctrlName } = await import('/src/workspace/logic/ctrlName.js');
  const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
  const all = [...r.querySelectorAll(sel)].filter(vis);
  const bad = all.filter(e => !ctrlName(e)).map(e => (e.tagName.toLowerCase() + (e.getAttribute('data-testid') ? '[' + e.getAttribute('data-testid') + ']' : '') + (e.type ? ':' + e.type : '')));
  return { total: all.length, bad };
};

export default async function audit(h) {
  const { pg, ok, app } = h;
  console.log('Audit');
  const ids = await app(() => window.__wsApp.wsFeatures().map(f => f.id));
  ok(ids.length >= 80, 'the audit walks the registry: ' + ids.length + ' features');
  const failing = {}, noHelp = [], summary = [], shell = [];
  await app(() => window.__wsApp.wsCloseAll()); // a window an earlier section left docked (U07) would cover the title of the one under test
  for (const id of ids) {
    const res = await app((i) => window.__wsApp.wsOpen(i), id);
    const frame = res && res.ok === false ? null : await pg.waitForSelector('[data-testid^="ws-win-' + id + '"]', { timeout: 2500 }).catch(() => null);
    if (!frame) { // a screen that is not a window (a header popover, a panel): scanned with the shell zones
      shell.push(id);
      await app(() => window.__wsApp.setState({ menu: null }));
      continue;
    }
    await pg.waitForTimeout(350);
    const root = '[data-testid^="ws-win-' + id + '"]';
    const r = await pg.evaluate(scan, [root, CONTROLS]);
    if (r && r.bad.length) failing[id] = r.bad;
    // right-click on the window title: a menu that offers What is this?
    await pg.click(root + ' [data-ws-title]', { button: 'right' }).catch(() => {});
    await pg.waitForTimeout(120);
    const menu = await pg.evaluate(() => { const m = document.querySelector('.wq-cm'); return m ? m.innerText : ''; });
    if (!/What is this\?|Apa ini\?/.test(menu)) noHelp.push(id);
    await pg.keyboard.press('Escape');
    await app((i) => window.__wsApp.wsClose(i), id);
    summary.push(id + ':' + (r ? r.total : 0));
  }
  // shell zones: header, left rail, navigator, inspector, bottom dock, status bar (opened with their own keys)
  await app(() => window.__wsApp.setState({ menu: null }));
  await app(() => window.__wsApp.setState({ tab: 'gantt' }));
  await pg.evaluate(async () => { const { getPanels } = await import('/src/workspace/logic/panels.js'); const P = getPanels(); P.patch('nav', { open: true, folded: false }); P.patch('insp', { open: true, folded: false }); P.patch('bottom', { open: true }); });
  await pg.waitForTimeout(400);
  const zones = { header: '.gtop', rail: '[data-testid="ws-rail"]', nav: '[data-testid="nav-panel"]', inspector: '[data-testid="insp-panel"]', bottom: '[data-testid="bp-panel"]', status: '[data-testid="ws-status"]' };
  const zoneBad = {}, zoneInfo = [];
  for (const [z, root] of Object.entries(zones)) {
    const r = await pg.evaluate(scan, [root, CONTROLS]);
    zoneInfo.push(z + ':' + (r ? r.total : 'absent'));
    if (r && r.bad.length) zoneBad[z] = r.bad;
  }
  console.log('  shell zones scanned: ' + zoneInfo.join(' '));
  const zb = Object.keys(zoneBad);
  console.log('  shell zones with controls lacking a tip: ' + zb.length + '  ' + zb.map(z => z + ' ' + zoneBad[z].join(',')).join(' | '));
  ok(zb.filter(z => !KNOWN_OPEN.zones.includes(z)).length === 0, 'every shell zone has a tip on every control' + (zb.length ? ': ' + zb.join(', ') : ''));
  ok(KNOWN_OPEN.zones.filter(z => !zb.includes(z)).length === 0, 'KNOWN_OPEN lists no zone that is now covered');
  console.log('  controls scanned per window: ' + summary.join(' '));
  console.log('  features that are not windows (shell zones): ' + shell.join(' '));
  const failIds = Object.keys(failing);
  console.log('  windows with controls lacking a tip: ' + failIds.length + '  ' + failIds.map(i => i + ' x' + failing[i].length + ' ' + [...new Set(failing[i].map(x => x.replace(/-[^\]]*\]/, ']')))].join(', ')).join(' | '));
  console.log('  windows whose title menu lacks What is this?: ' + noHelp.length + '  ' + noHelp.join(' '));
  const unexpected = failIds.filter(i => !KNOWN_OPEN.tips.includes(i)), fixed = KNOWN_OPEN.tips.filter(i => !failIds.includes(i));
  ok(unexpected.length === 0, 'every window outside KNOWN_OPEN has a tip on every control' + (unexpected.length ? ': ' + unexpected.join(', ') : ''));
  ok(fixed.length === 0, 'KNOWN_OPEN lists no window that is now covered' + (fixed.length ? ' (remove ' + fixed.join(', ') + ')' : ''));
  const noHelpBad = noHelp.filter(i => !KNOWN_OPEN.help.includes(i)), helpFixed = KNOWN_OPEN.help.filter(i => !noHelp.includes(i));
  ok(noHelpBad.length === 0, 'every window outside KNOWN_OPEN offers What is this? on right-click' + (noHelpBad.length ? ': ' + noHelpBad.join(', ') : ''));
  ok(helpFixed.length === 0, 'KNOWN_OPEN.help lists no window that now offers it' + (helpFixed.length ? ' (remove ' + helpFixed.join(', ') + ')' : ''));
}
