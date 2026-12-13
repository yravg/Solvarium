// Write defects found by the aside test on 13 Dec 2026 (docs/handoff/aside-write-defects.md): the node half of each fix.
// The browser half (signed in, real storage flow) is scripts/test-aside-write-ui.mjs.
import * as Engine from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { projectActions } from '../src/state/projects.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const store = () => createStore({ E: Engine, fetchText: async () => '', storage: mem() });

console.log('P1-c the library row owns the project name');
{
  const S = store();
  const p = await S.createProject({ from_template: 'blank', name: 'Old name', cutoff_date: '2026-12-01' });
  await S.patchProject(p.id, { name: 'Renamed in properties' }); // Project properties > Name > Save, with no new version
  const opened = {};
  const app = { projApi: S, state: { projUi: {} }, _custom: null,
    setCustom(kind, name, project) { opened.name = name; opened.project = project; this._custom = {}; }, setState() {}, initDataset() {}, projErr(e) { opened.err = e; } };
  const row = (await S.projects()).find(r => r.id === p.id);
  ok(await projectActions.projOpen.call(app, row, row.cutoffs[0].id), 'the version opens');
  ok(opened.name === 'Renamed in properties' && opened.project.name === 'Renamed in properties', 'reopened, the version shows the stored row name, not the name its stored copy was saved with: ' + opened.name);
}

console.log(fails ? `\n${fails} FAILED` : '\naside write: all passed');
process.exit(fails ? 1 : 0);
