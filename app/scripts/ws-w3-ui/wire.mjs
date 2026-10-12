// Every feature hotkey of the registry opens its window through the real window host and keymap (generated, never a hand-written list).
// A key that equals a Spider built-in stays with the built-in (command.sharedKey): the screen opens from the palette, and that is checked too.
const PW = (k) => k.split('+').map(p => ({ ctrl: 'Control', alt: 'Alt', shift: 'Shift', meta: 'Meta' }[p.toLowerCase()] || (p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1)))).join('+');

export default async function wire(h) {
  const { pg, ok, app, T } = h;
  console.log('Hotkeys through the real window host');
  await h.reset();
  await h.toGantt();
  const plan = await pg.evaluate(async () => {
    const A = window.__wsApp, { buildCommands } = await import('/src/workspace/logic/commands.js'), { canon } = await import('/src/workspace/logic/keys.js');
    const feats = A.wsFeatures(), cmds = buildCommands({ app: A, features: feats, views: [], role: A.wsRole ? A.wsRole() : 'planner', projects: [] });
    return feats.filter(f => f.hotkey).map(f => { const c = cmds.find(x => x.id === 'open:' + f.id); return { id: f.id, key: f.hotkey, own: !!(c && (c.keys || []).includes(canon(f.hotkey))), shared: !!(c && c.sharedKey), pinned: !!document.querySelector('[data-pin-combo="' + canon(f.hotkey) + '"]'), covers: cmds.some(x => x.covers === f.id && (x.keys || []).length) }; });
  });
  // a Quick pin that carries the key (Alt+T, the mock's Table pin) owns it, like a Spider built-in: that feature opens from Ctrl+K
  const own = plan.filter(p => p.own && !p.pinned), left = plan.filter(p => !p.own || p.pinned);
  ok(own.length >= 5, 'the registry has ' + own.length + ' feature hotkeys of its own, ' + left.length + ' kept by a Spider built-in (' + left.map(p => p.id + ':' + p.key).join(' ') + ')');
  const failed = [];
  for (const p of own) {
    await app(() => { const A = window.__wsApp; Object.keys(A.state.ws.wins).forEach(k => A.wsClose(k)); A.setState({ menu: null }); if (document.activeElement) document.activeElement.blur(); });
    await pg.evaluate(async () => { const P = (await import('/src/workspace/logic/panels.js')).getPanels(); P.patch('bottom', { open: false }); P.patch('insp', { open: false }); }); // both open by default in the four-panel frame; Ctrl+J / Alt+I toggle them
    let opened = false; // the key dispatcher is a lazy chunk: press again until it is mounted
    for (let i = 0; i < 6 && !opened; i++) {
    await pg.keyboard.press(PW(p.key));
    opened = await pg.waitForFunction((id) => Object.keys(window.__wsApp.state.ws.wins).some(k => k === id || k.startsWith(id + ':')) || (id === 'U05' && !!document.querySelector('[data-testid="bp-panel"]')) || (id === 'U04' && !!document.querySelector('[data-testid="insp-panel"]:not(.ws-insp-closed)')), p.id, { timeout: 1500 }).then(() => true, () => false); // U05: the shell's own Ctrl+J docks the same panel
    }
    if (!opened) failed.push(p.id + ' (' + p.key + ')');
  }
  ok(failed.length === 0, 'every feature hotkey opens its window through the real host (' + own.length + ' pressed)' + (failed.length ? ': ' + failed.join(', ') : ''));
  // the shared ones open from the palette
  const viaPalette = [];
  for (const p of left) {
    await app(() => { const A = window.__wsApp; Object.keys(A.state.ws.wins).forEach(k => A.wsClose(k)); A.setState({ menu: null }); if (document.activeElement) document.activeElement.blur(); }); await pg.keyboard.press('Escape');
    await pg.evaluate(async () => (await import('/src/workspace/logic/panels.js')).getPanels().patch('bottom', { open: false }));
    await pg.keyboard.press('Control+k');
    await pg.waitForSelector(T('wq-palette-input'));
    await pg.fill(T('wq-palette-input'), p.id);
    const row = await pg.waitForSelector(T('wq-pal-row-open:' + p.id), { timeout: 2000 }).catch(() => null);
    if (row) { await row.click(); /* not Enter: the query F10 also ranks the Shift+F10 Context menu row first */ const o = await pg.waitForFunction((id) => Object.keys(window.__wsApp.state.ws.wins).some(k => k === id || k.startsWith(id + ':')) || (id === 'F10' && !!document.querySelector('[data-testid="bp-panel"]')), p.id, { timeout: 8000 }).then(() => true, () => false); if (!o) viaPalette.push(p.id); } else { viaPalette.push(p.id); await pg.keyboard.press('Escape'); }
  }
  ok(viaPalette.length === 0, 'features whose key is a Spider built-in open from Ctrl+K (' + left.length + ')' + (viaPalette.length ? ': ' + viaPalette.join(', ') : ''));
  // the palette lists the wave-2 features (the newest ids of the registry), found from the registry itself
  const ids = await app(() => window.__wsApp.wsFeatures().map(f => f.id).filter(i => /^F\d+$/.test(i)).sort().slice(-4));
  const miss = [];
  for (const id of ids) {
    await pg.keyboard.press('Control+k'); await pg.waitForSelector(T('wq-palette-input')); await pg.fill(T('wq-palette-input'), id);
    if (!(await pg.waitForSelector(T('wq-pal-row-open:' + id), { timeout: 2000 }).catch(() => null))) miss.push(id);
    await pg.keyboard.press('Escape');
  }
  ok(miss.length === 0, 'Ctrl+K lists the newest registry features ' + ids.join(' ') + (miss.length ? ' (missing ' + miss.join(', ') + ')' : ''));
  await app(() => { const A = window.__wsApp; Object.keys(A.state.ws.wins).forEach(k => A.wsClose(k)); });
}
