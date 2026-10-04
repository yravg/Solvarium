// PlanLab wave 2 (pl2-shell): proofs for the workspace rows (WS, SHR, HCK-008: project page in window F05), schedule generation (GEN),
// import (IMP) and the schedule view (GNT). Node, no browser.
// Usage: node scripts/test-pl2-shell.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { createAuditLog } from '../src/projects/auditLog.js';
import * as V from '../src/workspace/logic/versions.js';
import * as S from '../src/workspace/logic/schedulePage.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const src = (p) => readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');

console.log('WS-010 Editors and Last Update, WS-003 Schedules table, WS-006 Baseline column');
const store = createStore({ E, storage: mem(), fetchText: async () => '' });
const prj = await store.createProject({ project: E.buildConstruction(), code: 'BLD', name: 'Building' });
const c1 = prj.cutoffs[0];
const c2 = await store.saveVersion(c1.id, {});
const row = (await store.projects()).find(p => p.id === prj.id);
{
  const log = createAuditLog({ storage: mem(), clock: () => 1000 });
  log.append({ action: 'edit', user: 'ana@x', project: 'BLD', version: c2.label, text: 'Duration', at: 5000 });
  log.append({ action: 'accept', user: 'budi@x', project: 'BLD', version: c2.label, text: 'Agent', at: 9000 });
  log.append({ action: 'edit', user: 'ana@x', project: 'BLD', version: c2.label, text: 'Lag', at: 7000 });
  log.append({ action: 'export', user: 'cici@x', project: 'BLD', version: c2.label, at: 9900 });
  log.append({ action: 'edit', user: 'dedi@x', project: 'OTHER', version: c2.label, at: 9950 });
  const audit = log.list();
  eq(S.editorsOf(audit, 'BLD', c2.label), { editors: ['ana@x', 'budi@x'], last: 9000 }, 'WS-010: every editor once, the newest edit is Last Update; an export or another project is not an edit');
  eq(S.editorsOf(audit, 'BLD', c1.label), { editors: [], last: null }, 'a schedule nobody edited has no editor');

  const open = V.withBaseline((await store.loadVersion(c2.id)).project, { code: 'BLD', version: c1.ver });
  const scenarios = [{ id: 'a', name: 'Crash', parent: null, createdAt: 50, creator: 'user' }, { id: 'b', name: 'Crash + night shift', parent: 'a', createdAt: 60, creator: 'agent' }];
  S.saveTag(store, c2.id, 'Issued for review', { project: open, by: 'ana@x', at: 8000 });
  const rows = S.scheduleRows(row, { audit, projects: [row], baselines: { [c2.id]: V.baselineOf(open) }, openCid: c2.id, scenarios, tags: { [c2.id]: S.listTags(store, c2.id) } });
  eq(rows.map(r => [r.kind, r.depth, r.name]), [['schedule', 0, c2.label], ['tag', 1, 'Issued for review'], ['clone', 1, 'Crash'], ['clone', 2, 'Crash + night shift'], ['schedule', 0, c1.label]],
    'WS-003: schedules newest first, clones as a tree under their source, tags under their schedule');
  const r2 = rows[0];
  eq([r2.baseline, r2.editors, r2.last, r2.date, r2.isOpen], ['BLD · ' + c1.label, ['ana@x', 'budi@x'], 9000, c2.cutoff_date, true], 'WS-006 / WS-010: the row carries Baseline, Editors, Last Update and the data date');
  eq(rows[4].baseline, '', 'a schedule without a baseline has an empty Baseline cell');
  eq(S.baselineName({ code: 'BLD', version: 9 }, [row], 'BLD'), 'BLD · 9 ?', 'a baseline that no longer exists is flagged');
  eq(V.baselineStatus(V.baselineOf(open), [row], 'BLD').cutoff.id, c1.id, 'WS-006: the reference resolves to the stored schedule (any version of any project can be the baseline)');
  eq(V.baselineOf(V.withBaseline(open, null)), null, 'clearing the baseline empties the cell');
}

console.log('WS-004 the Open caret');
{
  const ids = (m) => m.filter(i => !i.disabled).map(i => i.id);
  const other = { kind: 'schedule', isOpen: false }, opened = { kind: 'schedule', isOpen: true };
  eq(S.openMenu(other, { versions: 2 }).map(i => i.id), ['newtab', 'clone', 'baseline', 'rename', 'delete'], 'the caret offers open in new tab, clone, set baseline, rename, delete');
  eq(ids(S.openMenu(other, { versions: 2 })), ['newtab', 'clone', 'baseline', 'rename', 'delete'], 'all five work on another schedule');
  eq(S.openMenu(opened, { versions: 2 }).filter(i => i.disabled).map(i => [i.id, i.reason]), [['baseline', 'self'], ['delete', 'open']], 'the open schedule cannot be its own baseline or be deleted, and says why');
  eq(S.openMenu(other, { versions: 1 }).find(i => i.id === 'delete').reason, 'last', 'the only schedule cannot be deleted');
  eq(S.openMenu(other, { versions: 2, locked: true }).find(i => i.id === 'rename').reason, 'locked', 'a superseded schedule cannot be renamed');
  eq(ids(S.openMenu(other, { versions: 2, role: 'viewer' })), ['newtab'], 'a viewer can only open');
  eq(ids(S.openMenu({ kind: 'tag' }, {})), ['delete'], 'a tag can be deleted, nothing else from the caret');
  // the actions behind the items are the store's own: clone = saveVersion (WS-005), rename = patchCutoff, delete = deleteCutoff
  const c3 = await store.saveVersion(c2.id, {});
  eq((await store.patchCutoff(c3.id, { label: 'Recovery plan' })).label, 'Recovery plan', 'rename');
  ok(await store.deleteCutoff(c3.id) && !(await store.projects()).find(p => p.id === prj.id).cutoffs.some(c => c.id === c3.id), 'delete removes that schedule only');
}

console.log('WS-007 Save as tag');
{
  const live = (await store.loadVersion(c1.id)).project, d0 = live.activities[3].dur;
  const t = S.saveTag(store, c1.id, '  Contract programme ', { project: live, startDate: '2024-07-15', by: 'ana@x', at: 4000 });
  eq([t.name, t.by, t.at, t.activities, 'project' in t], ['Contract programme', 'ana@x', 4000, live.activities.length, false], 'the tag keeps its name, who and when');
  live.activities[3].dur = d0 + 9;
  const frozen = S.tagProject(store, E, c1.id, t.id);
  ok(frozen.project.activities[3].dur === d0 && frozen.startDate === '2024-07-15' && E.solveCPM(frozen.project).ok, 'the tag is frozen: a later edit does not reach it, and it still solves');
  eq(S.listTags(store, c1.id).map(x => x.name), ['Contract programme'], 'tags are listed under Saved tags of their schedule');
  for (const [name, why] of [['', 'empty'], ['contract PROGRAMME', 'duplicate'], ['x'.repeat(61), 'long']])
    assert.throws(() => S.saveTag(store, c1.id, name, { project: live }), e => e.problem === why, why), n++;
  eq(S.listTags(store, c1.id).length, 1, 'a refused name writes nothing');
  const c4 = await store.saveVersion(c1.id, {});
  eq(S.listTags(store, c4.id), [], 'a tag stays on its schedule: a clone starts without tags');
  store.deleteRecord(c1.id, S.TAG, t.id);
  eq(S.listTags(store, c1.id), [], 'a tag can be deleted');
}

console.log('F05 window wiring (WS-003 / 004 / 006 / 007 / 010, HCK-008)');
{
  const w = src('workspace/windows/F05Window.jsx');
  for (const id of ['f05-schedules', 'f05-caret-', 'f05-tag-name', 'f05-tag-save', 'f05-tags', 'f05-checks']) ok(w.includes(id), 'the Versions tab has ' + id);
  ok(/scheduleRows\(/.test(w) && /openMenu\(/.test(w) && /saveTag\(/.test(w), 'the table, the caret and Save as tag come from logic/schedulePage.js');
  ok(/api\.open\('F85', \{ tab: 'all', run: true \}\)/.test(w), 'HCK-008: the Checks button of the project page opens the checks across all schedules and runs them');
  ok(/props\.run/.test(src('workspace/windows/F85Window.jsx')), 'F85 runs the checks when asked to');
}

console.log('SHR-001 Share button in the header');
{
  const h = src('views/Header.jsx');
  eq((h.match(/data-testid="share-toggle"/g) || []).length, 2, 'both header layouts have the Share button');
  ok(/onClick=\{v\.onShare\}/.test(h) && /onShare: \(\) => this\.wsOpen\('F65'\)/.test(src('App.jsx')), 'Share opens the sharing dialog (window F65)');
  ok(/id: 'F65'/.test(src('workspace/features/F65.js')), 'F65 is a registered window');
  for (const l of ['en', 'id']) ok(new RegExp("'shell\\.share': '\\S").test(src('i18n/' + l + '.js')), 'the button has its ' + l + ' label');
}

console.log('pl2-shell: ' + n + ' checks passed');
