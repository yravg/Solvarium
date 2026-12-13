// Write defects found by the aside test on 13 Dec 2026 (docs/handoff/aside-write-defects.md): the node half of each fix.
// The browser half (signed in, real storage flow) is scripts/test-aside-write-ui.mjs.
import * as Engine from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { projectActions } from '../src/state/projects.js';
import { useAppStore, appStore } from '../src/projects/appStore.js';
import { loadRevisions, defaultPair, cache } from '../src/analysis/forensics/revisions.js';
import { records } from '../src/analysis/timecost/model.js';
import { saveStatusLine as statusLine } from '../src/workspace/logic/saveStatus.js';
import { fileStem } from '../src/util/fileStem.js';
import { actStartDay, actFinishDay } from '../src/util/finishDay.js';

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

console.log('P2-c Forensic Compare reads every saved version from the app store');
{
  const S = store();
  const p = await S.createProject({ from_template: 'blank', name: 'Compare me', cutoff_date: '2026-11-01' });
  const v2 = await S.saveVersion(p.cutoffs[0].id, {}), v3 = await S.saveVersion(v2.id, {});
  S.setSession(p.id, v3.id);
  const open = (await S.loadVersion(v3.id)).project;
  const ctx = { E: Engine, project: open, startDate: '2026-11-01', meta: { name: 'Compare me', rev: v3.label } };
  const before = await loadRevisions(ctx);
  ok(before.length === 1, 'with no app store handed in (the live defect), only the open version is listed: ' + before.length);
  useAppStore(S);
  ok(appStore() === S && records() === S, 'useAppStore: appStore() and the Time-Cost records() are the app store');
  const ctx2 = { ...ctx, project: (await S.loadVersion(v3.id)).project };
  const revs = await loadRevisions(ctx2);
  ok(revs.length === 3 && revs.map(r => r.ver).join() === '1,2,3', 'with the app store, all 3 saved versions are listed: ' + revs.map(r => r.label).join(', '));
  ok(defaultPair(revs, { code: p.code, version: '1' }).join() === '0,2', 'Base defaults to the baseline version (Update 1), Compare to the latest');
  ok(defaultPair(revs, null).join() === '1,2' && defaultPair(revs, { code: p.code, version: '3' }).join() === '1,2', 'no baseline, or the baseline is the latest: the version before the latest');
  ok(defaultPair(revs, { code: 'OTHER', version: '1' }).join() === '1,2' && defaultPair(revs.slice(0, 1), { version: '1' }).join() === '0,0', "another project's baseline is not taken; one version compares with itself");
  useAppStore(null); cache.delete && cache.delete(ctx2.project);
}

console.log('P2-d one save status');
{
  ok(statusLine({ savedAt: 0, stored: 'Update 1', autoOn: true, autoAt: 0, unsaved: 0 }) === 'Saved as Update 1', 'a stored version not saved in this browser says which version is saved, not "Not saved yet": ' + statusLine({ savedAt: 0, stored: 'Update 1', autoOn: true, unsaved: 0 }));
  ok(statusLine({ savedAt: 0, stored: '', autoOn: true, autoAt: 0, unsaved: 1 }) === 'Not saved yet · 1 unsaved edit', 'a schedule that is not stored still says "Not saved yet"');
}

console.log('P3 export names and finish milestone dates');
{
  ok(fileStem('\u25a4 ASIDET1') === 'ASIDET1' && fileStem('My plan (v2)') === 'My-plan-v2' && fileStem('') === 'project' && fileStem('***') === 'project', 'a file stem has no leading or trailing "-": ' + fileStem('\u25a4 ASIDET1'));
  const fm = { id: 'F', dur: 0, preds: [{ id: 'A' }] }, fmS = 5, fmF = 5;
  ok(actStartDay(fm, fmS) === 4 && actFinishDay(fm, fmF) === 4, 'a finish milestone prints its start on its finish day (start = finish), as P6 shows it');
}

console.log(fails ? `\n${fails} FAILED` : '\naside write: all passed');
process.exit(fails ? 1 : 0);
