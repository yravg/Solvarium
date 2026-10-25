// PLG-011: Spider-script commands of an extension (plugins/commands.js descriptors and placements, plugins/cmdRun.js the run). A command is a
// runtime descriptor x:<key>:<command> in the palette, on its ribbon group and on the activity row menu; Run is a dry run on a copy (the input
// project never changes), the proposal lists what changes before -> after with the project duration, Accept is ONE api.commit (one undo step)
// and Undo (the app's own wsCommit / history.js code) gives back the project byte for byte; a viewer is refused; a JS command is left to the worker (PLG-021); uninstall removes the command.
//   node scripts/test-plg-commands.mjs
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { validateManifest } from '../src/plugins/manifest.js';
import { commandDescriptors, placedAt, placementLabel, activateCommands, deactivateCommands, bootCommands, cmdRecordOf } from '../src/plugins/commands.js';
import { openRegistry, memoryBackend } from '../src/plugins/localRegistry.js';
import { dryRun, accept, diffProject } from '../src/plugins/cmdRun.js';
import { runtimeFeatures } from '../src/workspace/registry.js';
import { descriptorsOf } from '../src/plugins/runtime.js';
import { makeApi } from '../src/workspace/api.js';
import { setRole } from '../src/projects/role.js';
import { workspaceActions } from '../src/state/workspace.js';
import { historyActions } from '../src/state/history.js';
import { scheduleActions } from '../src/state/schedule.js';
import { agentActions } from '../src/state/agent.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const memStore = () => { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, key: i => Object.keys(m)[i] ?? null, get length() { return Object.keys(m).length; } }; };
globalThis.localStorage = memStore();
const enc = (s) => new TextEncoder().encode(s);

const MANIFEST = {
  key: 'acme.slip', name: 'Slip check', version: '1.0.0', apps: ['solvarium'], scopes: ['schedule:read', 'schedule:propose', 'engine:run'],
  commands: [
    { id: 'slip', name: 'Slip 5 days', kind: 'spider-script', file: 'slip.spd', placements: [{ at: 'palette' }, { at: 'ribbon.group', tab: 'schedule', label: 'Slip 5 d' }, { at: 'gantt.rowMenu', when: { selected: 'activity' }, label: 'Slip this 5 days' }] },
    { id: 'ms', kind: 'spider-script', file: 'ms.spd', placements: [{ at: 'gantt.rowMenu', when: { selected: 'milestone' } }] },
    { id: 'noop', kind: 'spider-script', file: 'noop.spd', placements: [{ at: 'ribbon.group' }] },
    { id: 'jsx', kind: 'js', file: 'cmd.js', placements: [{ at: 'palette' }] },
  ],
};
const FILES = { 'slip.spd': enc('SM_DELAY(<<ACT>>, 5)\n'), 'ms.spd': enc('SM_SETDUR(<<ACT>>, 0)\n'), 'noop.spd': enc('// reads only\n'), 'cmd.js': enc('export default () => 1;') };
const record = { key: MANIFEST.key, version: MANIFEST.version, enabled: true, manifest: MANIFEST, files: FILES };

// ---------- manifest ----------
{
  const v = validateManifest(MANIFEST, { files: FILES });
  ok(v.ok, 'the command manifest is valid: ' + v.errors.join('; '));
  const clash = { ...record, manifest: { ...MANIFEST, windows: [{ id: 'slip', entry: 'w.html' }] } };
  ok(!commandDescriptors(clash).some(d => d.id === 'x:acme.slip:slip'), 'a command with the id of a window is not registered (the window keeps x:<key>:<id>)');
}

// ---------- descriptors and placements ----------
{
  const d = commandDescriptors(record);
  ok(d.length === 3 && d.every(x => /^x:acme\.slip:/.test(x.id)), 'one descriptor x:<key>:<command> per Spider-script command');
  ok(!d.some(x => x.id === 'x:acme.slip:jsx'), 'a JS command is not registered here: it runs in the extension worker (PLG-021)');
  ok(d.every(x => x.ext.pack === 'acme.slip' && !x.ext.key), 'the descriptors carry ext.pack, so the window runtime never drops them on its sync');
  ok(d[0].name === 'Slip 5 days' && d[1].name === 'Slip check: ms', 'the name is the command name, else the extension name and id');
  ok(d.every(x => x.category === 'automation' && typeof x.load === 'function'), 'commands sit in Automation and load the command window lazily');
  const before = runtimeFeatures().length, reg = activateCommands(record);
  ok(reg.length === 3 && runtimeFeatures().length === before + 3, 'activateCommands registers every command (the palette lists runtime features)');
  ok(cmdRecordOf('acme.slip') === record, 'the command window finds the record behind the command');
  const all = runtimeFeatures();
  const rib = placedAt(all, 'ribbon.group', { gid: 'schedule' }).map(f => f.id);
  ok(rib.length === 2 && rib.includes('x:acme.slip:slip') && rib.includes('x:acme.slip:noop'), 'ribbon group schedule: the slip command (tab schedule) and the one with no tab: ' + rib);
  const rib2 = placedAt(all, 'ribbon.group', { gid: 'analyse' }).map(f => f.id);
  ok(rib2.length === 1 && rib2[0] === 'x:acme.slip:noop', 'another group shows only the command with no tab');
  ok(placementLabel(all.find(f => f.id === 'x:acme.slip:slip'), 'ribbon.group') === 'Slip 5 d', 'the ribbon label is the placement label');
  const P = E.buildConstruction(), act = P.activities.find(a => a.dur > 0), ms = { id: 'M', dur: 0 };
  const row = placedAt(all, 'gantt.rowMenu', { activity: act }).map(f => f.id), rowM = placedAt(all, 'gantt.rowMenu', { activity: ms }).map(f => f.id);
  ok(row.length === 1 && row[0] === 'x:acme.slip:slip', 'row menu of an activity: the command for activities, not the milestone one');
  ok(rowM.includes('x:acme.slip:ms') && rowM.includes('x:acme.slip:slip'), 'row menu of a milestone: the milestone command too');
  ok(placedAt(all, 'gantt.rowMenu', {}).length === 0, 'no activity, no row-menu commands');
}

// ---------- the surfaces read the placements (static wiring) ----------
{
  const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  ok(/placedAt\(runtimeFeatures\(\), 'gantt\.rowMenu'/.test(src('state/ganttEdit.js')), 'the Gantt row menu lists gantt.rowMenu commands');
  ok(/item\.ext\) ed\.openFeature\(item\.ext, \{ activity: id \}\)/.test(src('views/GanttInteract.jsx')), 'a row-menu command opens on the activity of the row');
  ok(/placedAt\(runtimeFeatures\(\), 'ribbon\.group', \{ gid \}\)/.test(src('workspace/shell/Ribbon.jsx')), 'the ribbon shows ribbon.group commands of the open group');
  ok(src('workspace/WindowHost.jsx').includes("import('../plugins/extBoot.js').then(m => m.bootAll(app))"), 'the window host boots windows and commands on one registry');
  ok(src('plugins/extBoot.js').includes('bootExtensions(app, { registry }), bootCommands(app, { registry })'), 'extBoot runs both boots on the shared registry');
}

// ---------- dry run -> proposal ----------
const P = E.buildConstruction();
const succ = P.activities.find(a => (a.preds || []).length && a.dur > 0), frozen = JSON.stringify(P);
const r = dryRun({ E, project: P, startDate: '2024-07-15', record, command: 'slip', args: { activity: succ.id } });
{
  ok(r.ok && r.exit === 0, 'the dry run ends with exit 0: ' + (r.error || r.exit));
  ok(JSON.stringify(P) === frozen, 'the dry run never changes the open project');
  ok(r.changes.length === 1 && r.changes[0].id === succ.id && r.changes[0].what === 'predecessors', 'the proposal lists the lag change on ' + succ.id + ': ' + JSON.stringify(r.changes));
  ok(/\+5/.test(r.changes[0].to) && !/\+5/.test(r.changes[0].from), 'before -> after shows the 5 wd lag');
  ok(r.finish && typeof r.finish.before === 'number' && r.finish.after >= r.finish.before, 'the proposal carries the project duration before and after: ' + JSON.stringify(r.finish));
  ok(r.log.length === 1 && r.log[0].status === 'ok', 'the script log has the one line');
  const none = dryRun({ E, project: P, startDate: '2024-07-15', record, command: 'noop' });
  ok(none.ok && none.changes.length === 0 && none.after === null, 'a script that changes nothing gives no proposal to accept');
  ok(dryRun({ E, project: P, record, command: 'jsx' }).error === 'js', 'a JS command waits for the extension worker (PLG-021)');
  ok(/not in the package/.test(dryRun({ E, project: P, record: { ...record, files: {} }, command: 'slip' }).error), 'a missing script file is said');
  ok(/no command/.test(dryRun({ E, project: P, record, command: 'nope' }).error), 'an unknown command is said');
  const add = diffProject(P, { ...P, activities: [...P.activities.slice(1), { id: 'NEW', name: 'New', dur: 3 }] });
  ok(add.some(x => x.what === 'added' && x.id === 'NEW') && add.some(x => x.what === 'removed' && x.id === P.activities[0].id), 'the proposal also lists added and removed activities');
}

// ---------- Accept = one commit = one undo step; Undo restores ----------
// the app's own commit and undo code: workspace.js wsCommit -> commit.js commitEdit -> schedule.js snapUndo -> history.js histSnap, and
// schedule.js undo -> history.js histUndo / histRestore. Only the React state, the toast, the Spider side and the feed are stand-ins.
{
  const app = Object.assign({
    E, project: P, baseline: E.solveCPM(P), order: E.makeOrder(P, 'LST'), orderRule: 'LST', leveled: null, levelEvents: null, changeBaseline: null, _opt: null, _dragCache: {}, _critCache: null,
    state: { startDate: '2024-07-15', role: 'planner', display: 'cpm', anim: { phase: 'idle', playing: false, cursor: 0, speed: 1 }, editRev: 0, convRev: 0, tweaks: {} }, toasts: [], feed: [],
  }, scheduleActions, historyActions, workspaceActions, { curSchedule: agentActions.curSchedule }, {
    setState(p) { Object.assign(this.state, typeof p === 'function' ? p(this.state) : p); },
    toastUndo(t) { this.toasts.push(t); }, pushUpdate(k, t) { this.feed.push(k + ' ' + t); }, parityStale() {}, stopLoop() {}, histInstallKeys() {},
    spiderSyncEdit: (x) => x, spiderRunOf: () => null, spiderOn: () => false,
  });
  const api = makeApi(app);
  const a = accept(api, r, 'Slip 5 days (' + succ.id + ')');
  const info = app.histInfo();
  ok(a.ok && info.count === 1 && info.cursor === 1 && info.canUndo && /Slip 5 days/.test(info.label), 'Accept is one commit = one undo step in the app history | ' + JSON.stringify(info) + ' ' + JSON.stringify(a));
  ok(app.project.activities.find(x => x.id === succ.id).preds.some(l => l.lag === 5), 'after Accept the lag is on the schedule');
  ok(app.undo() === true && JSON.stringify(app.project) === frozen && !app.histInfo().canUndo, 'Undo gives back the project byte for byte');
  ok(app.redo() === true && app.project.activities.find(x => x.id === succ.id).preds.some(l => l.lag === 5) && app.undo() === true, 'Redo puts the lag back; Undo again');
  ok(!accept(api, { ...r, after: null }, 'x').ok && app.histInfo().count === 1, 'nothing to accept writes nothing');
  setRole('viewer');
  const v = accept(api, r, 'x');
  ok(!v.ok && app.histInfo().count === 1 && JSON.stringify(app.project) === frozen, 'a viewer is refused and nothing is written');
  setRole('planner');
}

// ---------- uninstall removes the commands ----------
{
  const n = deactivateCommands(MANIFEST.key);
  ok(n === 3 && !runtimeFeatures().some(f => f.ext && f.ext.pack === MANIFEST.key), 'deactivate removes every command of the extension');
  ok(placedAt(runtimeFeatures(), 'ribbon.group', { gid: 'schedule' }).length === 0, 'and the ribbon and row menu no longer list them');
  ok(activateCommands({ ...record, enabled: false }).length === 0, 'a disabled extension registers no command');
  // the registry drives them: install, disable, enable, uninstall
  const reg = openRegistry({ backend: memoryBackend() }), boot = await bootCommands({}, { registry: reg });
  const tick = () => new Promise(r => setTimeout(r, 5)), has = () => runtimeFeatures().filter(f => f.ext && f.ext.pack === MANIFEST.key).length;
  const ins = await reg.install({ manifest: MANIFEST, files: FILES }); await tick();
  ok(ins.ok && has() === 3, 'an install registers the commands at once: ' + JSON.stringify(ins.errors || ''));
  await reg.setEnabled(MANIFEST.key, false); await tick(); ok(has() === 0, 'disable drops them');
  await reg.setEnabled(MANIFEST.key, true); await tick(); ok(has() === 3, 'enable brings them back');
  await reg.uninstall(MANIFEST.key); await tick(); ok(has() === 0 && !cmdRecordOf(MANIFEST.key), 'uninstall drops them and the record');
  boot.off();
}

{ // a JS command (PLG-021, runtime.js) carries its placements, so the ribbon group and the row menu show it next to the Spider-script ones
  const rec = { key: 'acme.js', manifest: { key: 'acme.js', name: 'Acme JS', version: '1.0.0', commands: [{ id: 'tidy', kind: 'js', file: 'tidy.js', placements: [{ at: 'palette' }, { at: 'ribbon.group', tab: 'schedule', label: 'Tidy' }, { at: 'gantt.rowMenu' }] }] } };
  const d = descriptorsOf(rec), act = { id: 'a1', dur: 3 };
  ok(placedAt(d, 'ribbon.group', { gid: 'schedule' }).map(f => f.id).join() === 'x:acme.js:tidy' && placementLabel(d.find(f => f.id === 'x:acme.js:tidy'), 'ribbon.group') === 'Tidy', 'a JS command placed on the Schedule ribbon group shows there, with its label');
  ok(placedAt(d, 'ribbon.group', { gid: 'resources' }).length === 0 && placedAt(d, 'gantt.rowMenu', { activity: act }).length === 1, 'and only there, and on the activity row menu');
}

console.log(fail ? 'FAIL ' + fail + ' of ' + (pass + fail) : 'ok ' + pass + ' pass, 0 fail');
process.exit(fail ? 1 : 0);
