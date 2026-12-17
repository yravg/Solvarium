// Demo / tutorial / benchmark project (owner ask 14 Oct 2026): 1km road #5 by default, Riverside Depot 30 on a persisted switch.
// Pure logic of src/projects/demo.js with a fake app; the browser side is scripts/test-demo-ui.mjs.
// Usage: node scripts/test-demo.mjs
import { existsSync } from 'node:fs';
import { demoChoice, setDemoChoice, demoEntry, tutorialKey, shelfCatalog, demoFirst, isChosenDemo, isDemoClone, openDemoProject, openBenchmark } from '../src/projects/demo.js';
import { CATALOG, catalogEntry, isTutorial, isDemoGalleryProject } from '../src/projects/store.js';
import en from '../src/i18n/en.js';
import id from '../src/i18n/id.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

console.log('choice and catalog');
{
  const st = mem();
  ok(demoChoice(st) === 'spider' && demoEntry('spider').key === 'demo-spider-5', 'default: 1km road #5 (demo-spider-5)');
  ok(setDemoChoice('riverside', st) === 'riverside' && demoChoice(st) === 'riverside' && demoEntry('riverside').key === 'demo-riv', 'Riverside Depot 30 is one switch away and persists');
  ok(setDemoChoice('nope', st) === 'riverside' && demoChoice(mem()) === 'spider', 'an unknown value is refused; a clean profile gets 1km road #5');
  ok(demoChoice({ getItem() { throw new Error('blocked'); } }) === 'spider', 'blocked storage: the default');
  const e = catalogEntry('demo-spider-5'), t = catalogEntry('tutorial-spider-5');
  ok(e && t && e.spiderJson === t.spiderJson && existsSync(new URL('../public/uploads/' + e.spiderJson, import.meta.url)), 'demo and tutorial point at the shipped 1km_road_5.json (fetched on a click, not bundled)');
  ok(isTutorial({ code: t.code, name: t.name }) && isDemoGalleryProject({ code: t.code, name: t.name }), 'the Spider tutorial lands on the Demos shelf and offers the tour');
  ok(tutorialKey('spider') === 'tutorial-spider-5' && tutorialKey('riverside') === 'tutorial', 'tutorial follows the switch');
  const tpl = (ch) => CATALOG.filter(c => c.shelf === 'templates' && shelfCatalog(c, ch)).map(c => c.key);
  ok(tpl('spider').includes('tutorial-spider-5') && !tpl('spider').includes('tutorial') && tpl('riverside').includes('tutorial') && !tpl('riverside').includes('tutorial-spider-5'), 'Templates shelf shows one tutorial');
  const demos = demoFirst(CATALOG.filter(c => c.shelf === 'demos'), 'spider');
  ok(demos[0].key === 'demo-spider-5' && isChosenDemo(demos[0], 'spider') && demoFirst(CATALOG.filter(c => c.shelf === 'demos'), 'riverside')[0].key === 'demo-riv', 'the chosen demo leads the Demos shelf');
  ok(isDemoClone({ kind: 'demo', code: 'SP-ROAD-5-2' }, 'spider') && !isDemoClone({ kind: 'my', code: 'SP-ROAD-5' }, 'spider') && !isDemoClone({ kind: 'demo', code: 'SP-ROAD-4' }, 'spider'), 'clone codes SP-ROAD-5 / -N carry the badge, other projects do not');
  const keys = Object.keys(en).filter(k => k.startsWith('projects.demo_') || k === 'landing.open_demo');
  ok(keys.length >= 12 && keys.every(k => id[k]), 'every new string has an Indonesian twin');
}

console.log('openDemoProject with a fake app');
{
  const mk = ({ rows = [], failCreate = null, spiderSource = true } = {}) => {
    const log = [], app = {
      log, state: { tab: 'projects' }, project: null,
      wsGuard: (run) => Promise.resolve(run()),
      projUiSet: (p) => log.push(['ui', p]),
      projLoad: async () => rows,
      projApi: { createProject: async (b) => { log.push(['create', b.from_template]); if (failCreate) throw failCreate; const p = { id: 7, kind: 'demo', code: 'SP-ROAD-5', cutoffs: [] }; rows = [...rows, p]; return p; } },
      projOpen: async (p) => { log.push(['open', p.code]); app.project = spiderSource ? { spiderSource: {} } : { }; return true; },
      projErr: (e) => log.push(['err', e.message]),
      setState: (f) => { const patch = typeof f === 'function' ? f(app.state) : f; if (patch) Object.assign(app.state, patch); },
    };
    return app;
  };
  const a = mk();
  ok((await openDemoProject(a)) === true && a.log.some(l => l[0] === 'create' && l[1] === 'demo-spider-5') && a.log.some(l => l[0] === 'open') && a.state.tab === 'dash', 'first call clones demo-spider-5, opens it, leaves the Projects home');
  ok(a.log[0][1].demoLoading && a.log[a.log.length - 1][1].demoLoading === null, 'progress state raised for the whole load and cleared at the end');
  const b = mk({ rows: [{ id: 3, kind: 'demo', code: 'SP-ROAD-5', cutoffs: [] }] });
  await openDemoProject(b);
  ok(!b.log.some(l => l[0] === 'create') && b.log.some(l => l[0] === 'open' && l[1] === 'SP-ROAD-5'), 'second call reuses the saved clone');
  const c = mk({ failCreate: new Error('solvarium-demo/corridor_5.json not found') });
  ok((await openDemoProject(c)) === false && c.log.some(l => l[0] === 'err' && /not part of this copy/.test(l[1])), 'a missing file (offline build) says so clearly');
  const d = mk();
  ok((await openBenchmark(d)) === true && d.state.tab === 'gantt' && d.state.benchOpen === true, 'Benchmark opens the demo with the per-activity Benchmark table (audit v2 F5)');
}
console.log(fails ? '\nFAILED ' + fails : '\nOK');
process.exit(fails ? 1 : 0);
