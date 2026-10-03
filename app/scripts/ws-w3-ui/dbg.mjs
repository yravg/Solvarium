export default async function dbg(h) {
  const { pg, T, app } = h;
  await h.toGantt();
  await app(() => {
    const A = window.__wsApp, R = window.__wsReact;
    for (const id of ['F01', 'F15', 'F03', 'F21', 'F36', 'F31', 'F17', 'F14', 'F32', 'F46']) {
      A.wsRegister({ id, name: 'Stub ' + id, category: 'plan', state: 'available', minRole: 'viewer', keywords: [], stories: [], hotkey: null, singleton: true, size: { w: 420, h: 280 }, dock: null, icon: null,
        load: () => Promise.resolve({ default: () => R.createElement('div', { 'data-testid': 'stub-' + id, style: { padding: 12 } }, 'stub ' + id) }) });
    }
    A.wsOpen('U09');
  });
  await pg.waitForSelector(T('u09'));
  await pg.click(T('u09-apply-planner'));
  await pg.click(T('u09-custom-planner'));
  await pg.fill(T('u09-name'), 'Review week');
  await pg.click(T('u09-save'));
  console.log('mine', await app(() => localStorage.getItem('airl.ws.U09.mine.v1:local')));
  await pg.click(T('u09-apply-manager'));
  await pg.click(T('u09-mine-apply-Review week'));
  await pg.waitForTimeout(500);
  console.log('pins', await app(() => localStorage.getItem('airl.ws.pins.v1:local')));
  console.log('ws', await app(() => JSON.stringify(window.__wsApp.state.ws.groups.map(g => [g.keys.join('+'), g.mode, g.zone, g.min]))));
  const r = await pg.evaluate(() => { const e = document.querySelector('[data-testid="gantt-scroll"]'); const b = e.getBoundingClientRect(); return [b.width, b.height, getComputedStyle(e).display]; });
  console.log('gantt box', r, await app(() => window.__wsApp.state.tab));
}
