// F05 Storage, Save as and the version manager: pure rules plus thin helpers over the Projects store (projects/store.js) and a Storage
// (localStorage-shaped). Nothing here changes the engine or the store: records (store.saveRecord) carry what the store has no column for.
//
//   versionFileName(code, ver) / parseVersionFileName(name)     'RIV.005' <-> { code, ver }   (the screen shows 5)
//   FORMAT, readContainer(text), containerOf(...)               the native versioned container (format number, undo journal, TSV text)
//   costFields(project) / stripCosts(project)                   Save without costs: what goes, and the project without it
//   lifecycleOf(ctx)                                            Draft | Calculated | Saved | Updated | Scenario | Truncated (+ baseline, exported, superseded)
//   baselineOf(project) / withBaseline(project, ref) / baselineStatus(rows, baseline)   the designated baseline (project.ext.F23.baseline) and its relink check
//   saveAs(store, o)                                            Save as CODE.VERSION: a new project, or a new version of an existing code (never overwrites)
//   makeBackup / autoBackup / listBackups / pruneBackups / restoreBackup / testRestore   backups on save (+ the automatic ring), 30-day retention, restore as a NEW version, restore test
//   atomicSet / autoSave / readAutoSave / clearAutoSave / recoveryNote       autosave every 30 s with atomic writes and the crash-recovery note
import { versionLabel, nextPeriod, serializeProject, reviveProject, isDemoGalleryProject, latestCutoff } from '../../projects/store.js';
import { projectToSpiderTabText } from '../../io/spider.js';
import { bestEffort } from '../../util/safe.js';
import { BACKUP_BUDGET_BYTES, pruneLocalBackupBudget } from '../../util/storageMigrate.ts';
import { saveRefusal } from './editions.js';

export const FORMAT = 1;
export const KIND = 'schedmate-version';
export const RETENTION_DAYS = 30;
export const BACKUP_MAX = 8; // per project, the default: a backup is a full copy, the browser quota is small; the owner's Settings value (savePrefs backupMax, 1..50) is passed in
const capOf = (n) => (Number.isFinite(+n) && +n >= 1 ? Math.floor(+n) : BACKUP_MAX);
export const AUTO_MAX = 10; // per project: automatic saves are their own ring (UI-SAVE-UNDO), the owner's Settings value is passed in; they never count against BACKUP_MAX
export const STATES = ['Draft', 'Calculated', 'Saved', 'Baseline', 'Scenario', 'Updated', 'Truncated', 'Exported'];
// transitions a version may take (the screen offers only these): a stored version never goes back to Draft, and never changes once superseded
export const TRANSITIONS = { Draft: ['Calculated', 'Saved'], Calculated: ['Saved'], Saved: ['Baseline', 'Scenario', 'Updated', 'Truncated', 'Exported'], Scenario: ['Saved'], Updated: ['Baseline', 'Exported'], Truncated: ['Exported'], Baseline: ['Exported'], Exported: [] };

// ---------------------------------------------------------------- names
export const pad = (ver) => String(ver).padStart(3, '0');
export const versionFileName = (code, ver) => String(code) + '.' + pad(ver);
export function parseVersionFileName(name) {
  const m = /^(.+)\.(\d{3,})$/.exec(String(name || '').trim());
  return m ? { code: m[1], ver: parseInt(m[2], 10) } : null;
}
export const noCostsLabel = (label) => (/\(no costs\)$/.test(label) ? label : label + ' (no costs)');
const CODE = /^[A-Z0-9][A-Z0-9-]{0,15}$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const validIso = (s) => ISO.test(s || '') && !isNaN(Date.parse(s + 'T00:00:00Z'));

// ---------------------------------------------------------------- Save without costs
// Cost-bearing data of the day-grid project: resource rates, day cost and delay penalty, activity cost, crash costs, and the cost records of the
// cost screens (project.ext keys), the fixed cost of an activity, the cost per hour of a resource (F17), material prices and delivered costs (F59), and the actual
// costs of the performance archive, the costs and materials of the phases (F21 attrs), the cost per day of an availability period (F57) and the values of
// the user fields with the cost role (F49). The Spider source never holds costs (io/spider.js drops them). Not swept: F36 / F66 comparison and Monte Carlo
// results are figures computed from the costs, they are not edited cost data.
export const COST_EXT_KEYS = ['F32', 'F58', 'F64', 'F73'];
const mapVals = (o, f) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, f(v, k)]));
const phaseEntries = (project) => Object.values((project.ext && project.ext.F21 && project.ext.F21.attrs) || {}).flatMap(nodes => Object.values(nodes || {})).filter(at => at && ((at.costs || []).length || (at.mats || []).length));
const availCosts = (project) => Object.values((project.ext && project.ext.F57 && project.ext.F57.avail) || {}).flat().filter(p => p && p.cost != null && p.cost !== '');
const costRoleCodes = (project) => ((project.ext && project.ext.F49 && project.ext.F49.fields) || []).filter(f => f.role === 'cost').map(f => f.code);
const costRoleValues = (project) => Object.values((project.ext && project.ext.F49 && project.ext.F49.values) || {}).filter(v => v && costRoleCodes(project).some(c => v[c] != null && v[c] !== ''));
export function costFields(project) {
  const out = [], acts = project.activities || [];
  const rated = (project.resources || []).filter(r => +r.rate > 0);
  if (rated.length) out.push({ id: 'rate', field: 'Resource day rates', count: rated.length, sample: rated.slice(0, 3).map(r => r.id + ' ' + r.rate).join(', ') });
  if (+project.dayCost > 0) out.push({ id: 'dayCost', field: 'Project day cost', count: 1, sample: String(project.dayCost) });
  if (+project.penaltyPerDay > 0) out.push({ id: 'penalty', field: 'Delay penalty per day', count: 1, sample: String(project.penaltyPerDay) });
  const costed = acts.filter(a => +a.cost > 0);
  if (costed.length) out.push({ id: 'cost', field: 'Activity cost', count: costed.length, sample: costed.slice(0, 3).map(a => a.id + ' ' + a.cost).join(', ') });
  const fixed = acts.filter(a => +a.fixedCost > 0);
  if (fixed.length) out.push({ id: 'fixedCost', field: 'Fixed cost on activities', count: fixed.length, sample: fixed.slice(0, 3).map(a => a.id + ' ' + a.fixedCost).join(', ') });
  const crash = acts.filter(a => a.crash);
  if (crash.length) out.push({ id: 'crash', field: 'Crash costs', count: crash.length, sample: crash.slice(0, 3).map(a => a.id + ' ' + a.crash.costPerDay + '/d').join(', ') });
  const hire = Object.entries((project.ext && project.ext.F17 && project.ext.F17.res) || {}).filter(([, r]) => r && r.costs);
  if (hire.length) out.push({ id: 'resCost', field: 'Resource cost per hour', count: hire.length, sample: hire.slice(0, 3).map(([id]) => id).join(', ') });
  const mat = project.ext && project.ext.F59, priced = mat ? (mat.materials || []).filter(m => +m.price > 0).length + Object.keys(mat.prices || {}).length + (mat.actuals || []).filter(a => a.cost != null).length + Object.keys(mat.budgets || {}).length : 0;
  if (priced) out.push({ id: 'matPrice', field: 'Material prices, costs and budgets', count: priced, sample: '' });
  const ph = phaseEntries(project); if (ph.length) out.push({ id: 'phaseCost', field: 'Phase costs and materials', count: ph.length, sample: '' });
  const av = availCosts(project); if (av.length) out.push({ id: 'availCost', field: 'Cost per day of availability periods', count: av.length, sample: '' });
  const uc = costRoleValues(project); if (uc.length) out.push({ id: 'userCost', field: 'Values of the cost user fields', count: uc.length, sample: costRoleCodes(project).join(', ') });
  const ext = COST_EXT_KEYS.filter(k => project.ext && project.ext[k] != null);
  if (ext.length) out.push({ id: 'ext', field: 'Cost records', count: ext.length, sample: ext.join(', ') });
  const arch = project.ext && project.ext.F34 && Array.isArray(project.ext.F34.archive) ? project.ext.F34.archive : [];
  const facts = arch.reduce((n, p) => n + (p.rows || []).filter(r => r.actualCost > 0 || r.matCost > 0).length, 0);
  if (facts) out.push({ id: 'archive', field: 'Actual costs in the performance archive', count: facts, sample: '' });
  return out;
}
export function stripCosts(project) {
  const ext = { ...(project.ext || {}) };
  for (const k of COST_EXT_KEYS) delete ext[k];
  if (ext.F17 && ext.F17.res) ext.F17 = { ...ext.F17, res: Object.fromEntries(Object.entries(ext.F17.res).map(([id, r]) => { const { costs, ...rest } = r || {}; return [id, rest]; })) };
  if (ext.F21 && ext.F21.attrs) ext.F21 = { ...ext.F21, attrs: mapVals(ext.F21.attrs, nodes => mapVals(nodes, ({ costs, mats, ...rest } = {}) => rest)) };
  if (ext.F57 && ext.F57.avail) ext.F57 = { ...ext.F57, avail: mapVals(ext.F57.avail, ps => (ps || []).map(({ cost, ...rest }) => rest)) };
  if (ext.F49 && ext.F49.values && costRoleCodes(project).length) { const cs = costRoleCodes(project); ext.F49 = { ...ext.F49, values: mapVals(ext.F49.values, v => Object.fromEntries(Object.entries(v || {}).filter(([c]) => !cs.includes(c)))) }; }
  if (ext.F59) ext.F59 = { ...ext.F59, materials: (ext.F59.materials || []).map(m => ({ ...m, price: 0 })), prices: {}, budgets: {}, actuals: (ext.F59.actuals || []).map(({ cost, ...rest }) => rest) };
  if (ext.F34 && Array.isArray(ext.F34.archive)) ext.F34 = { ...ext.F34, archive: ext.F34.archive.map(p => ({ ...p, rows: (p.rows || []).map(r => { const { actualCost, matCost, ...rest } = r; return rest; }) })) };
  const out = {
    ...project, dayCost: 0, penaltyPerDay: 0,
    resources: (project.resources || []).map(r => (r.rate ? { ...r, rate: 0 } : r)),
    activities: (project.activities || []).map(a => { if (!(+a.cost > 0) && !a.crash && a.fixedCost === undefined) return a; const { cost, fixedCost, ...rest } = a; return { ...rest, crash: null }; }),
  };
  if (Object.keys(ext).length) out.ext = ext; else delete out.ext;
  return out;
}

// ---------------------------------------------------------------- the native container
// A version file: format number first, so an older build refuses a newer file with a plain message instead of misreading it.
export function containerOf({ code, name, ver, label, cutoff_date, startDate, project, journal = [], notes = '' }) {
  let tsv = '';
  try { tsv = projectToSpiderTabText(project); } catch { tsv = ''; }
  return { format: FORMAT, kind: KIND, code, name, ver, label, cutoff_date, startDate: startDate || null, notes, journal, tsv, project: serializeProject(project) };
}
export const serializeContainer = (c) => JSON.stringify(c);
export const ROUTES = ['XER (Classic Layout)', 'Excel (.xlsx)', 'SDPM Layout JSON'];
// text -> container; throws an Error with .code 'notcontainer' | 'newer' | 'bad'
export function readContainer(text) {
  let c;
  try { c = JSON.parse(text); } catch { throw Object.assign(new Error('The file is not a Solvarium version file'), { code: 'notcontainer' }); }
  if (!c || c.kind !== KIND) throw Object.assign(new Error('The file is not a Solvarium version file'), { code: 'notcontainer' });
  if (!Number.isInteger(c.format) || c.format < 1) throw Object.assign(new Error('The version file has no valid format number'), { code: 'bad' });
  if (c.format > FORMAT) throw Object.assign(new Error('File format ' + c.format + ' is newer than this build (it reads format ' + FORMAT + '). Export it as ' + ROUTES.join(', ') + ' from the build that wrote it, then open that file.'), { code: 'newer', format: c.format });
  if (typeof c.project !== 'string') throw Object.assign(new Error('The version file holds no schedule'), { code: 'bad' });
  return c;
}
export const isContainerText = (text) => { try { const c = JSON.parse(text); return !!c && c.kind === KIND; } catch { return false; } };

// ---------------------------------------------------------------- lifecycle
// ctx: { stored: record state ('Updated' | 'Truncated' | 'Scenario' | null), open (this is the working version), dirty (unsaved edits), calculated (a levelled plan on screen),
//        baseline (designated), exported, superseded (a later version exists) }
export function lifecycleOf(ctx) {
  let state = ctx.stored || 'Saved';
  if (ctx.open && ctx.dirty) state = ctx.calculated ? 'Calculated' : 'Draft';
  return { state, baseline: !!ctx.baseline, exported: !!ctx.exported, superseded: !!ctx.superseded, immutable: !!ctx.superseded || state === 'Baseline',
    next: (TRANSITIONS[state] || []).filter(s => s !== 'Baseline') };
}
export const LIFECYCLE_KIND = 'lifecycle';
export const readState = (store, cid) => { const r = store.loadRecords(cid, LIFECYCLE_KIND).find(x => x.id === 'state'); return r ? r.state : null; };
export function setState(store, cid, state, at = new Date().toISOString()) {
  if (!['Updated', 'Truncated', 'Scenario', 'Saved'].includes(state)) throw new Error('A version cannot be set to ' + state + ' by hand');
  return store.saveRecord(cid, LIFECYCLE_KIND, { id: 'state', state, at });
}
// versions the audit trail shows as exported ('export' rows carry project code and version label)
export const exportedSet = (auditRows, code) => new Set(auditRows.filter(r => r.action === 'export' && r.project === code && r.version).map(r => r.version));

// ---------------------------------------------------------------- baseline (project.ext.F23.baseline = { code, version, storage }, the project properties record)
// WS-006: a saved tag of a schedule (schedulePage.saveTag) can be the baseline; the reference then names the tag record of that version
const tagRef = (b) => (b.tag != null && b.tag !== '' ? { tag: b.tag, tagName: String(b.tagName || '') } : {});
export const baselineOf = (project) => { const b = project && project.ext && project.ext.F23 && project.ext.F23.baseline; return b && b.version ? { code: String(b.code || ''), version: String(b.version), storage: String(b.storage || ''), ...tagRef(b) } : null; };
export function withBaseline(project, ref) {
  const f23 = { ...((project.ext && project.ext.F23) || {}), baseline: ref ? { code: ref.code, version: String(ref.version), storage: ref.storage || '', ...tagRef(ref) } : { code: '', version: '', storage: '' } };
  return { ...project, ext: { ...(project.ext || {}), F23: f23 } };
}
// FEAT-08 named baselines (P6 project + user baselines): 'project' is the single baseline above (ext.F23.baseline, every old reader unchanged);
// 'contract' (the contract / LD baseline) and 'last' (last period) live in ext.F23.baselines = { contract: ref, last: ref }.
export const BASELINE_SLOTS = ['project', 'contract', 'last'];
const refOf = (b) => (b && typeof b === 'object' && b.version ? { code: String(b.code || ''), version: String(b.version), storage: String(b.storage || ''), ...tagRef(b) } : null);
export function baselinesOf(project) {
  const named = (project && project.ext && project.ext.F23 && project.ext.F23.baselines) || {}, ok = named && typeof named === 'object';
  return { project: baselineOf(project), contract: ok ? refOf(named.contract) : null, last: ok ? refOf(named.last) : null };
}
export function withNamedBaseline(project, slot, ref) {
  if (!BASELINE_SLOTS.includes(slot)) throw new Error('unknown baseline slot ' + slot);
  if (slot === 'project') return withBaseline(project, ref);
  const f23 = (project.ext && project.ext.F23) || {}, cur = f23.baselines && typeof f23.baselines === 'object' ? { ...f23.baselines } : {};
  if (ref) cur[slot] = refOf(ref); else delete cur[slot];
  return { ...project, ext: { ...(project.ext || {}), F23: { ...f23, baselines: cur } } };
}
/** the slots that are set, in slot order: [{ slot, ref }] (the Comparison picker) */
export const baselineChoices = (project) => { const b = baselinesOf(project); return BASELINE_SLOTS.filter(s => b[s]).map(s => ({ slot: s, ref: b[s] })); };
// rows = the project row's cutoffs; the baseline is found by version number when its code is this project's, by code on another project otherwise
// tagsOf(cid) -> the tags of a version (schedulePage.listTags): when given, a tag baseline whose tag was deleted is missing too
export function baselineStatus(baseline, projects, thisCode, tagsOf = null) {
  if (!baseline) return { set: false, ok: false, missing: false };
  const p = projects.find(x => x.code === (baseline.code || thisCode));
  const c = p && p.cutoffs.find(x => String(x.ver) === String(baseline.version));
  if (c && baseline.tag != null && tagsOf && !tagsOf(c.id).some(t => t.id === baseline.tag)) return { set: true, ok: false, missing: true, reason: 'tag ' + baseline.tagName + ' of ' + p.code + ' no longer exists' };
  return c ? { set: true, ok: true, missing: false, project: p, cutoff: c } : { set: true, ok: false, missing: true, reason: p ? 'version ' + baseline.version + ' of ' + p.code + ' no longer exists' : 'project ' + (baseline.code || thisCode) + ' is not in this storage' };
}

// ---------------------------------------------------------------- Save as
// o: { cid (open version), code, name, label, date, project (working), startDate, noCosts }.
// code of another project -> a new version of THAT project (next ver); a new code -> a new project, version 1; the same code -> next version here.
export async function saveAs(store, o) {
  const code = String(o.code || '').trim().toUpperCase();
  if (!CODE.test(code)) throw new Error('Code: letters, digits and - only (max 16)');
  if (o.date && !validIso(o.date)) throw new Error('Date must be yyyy-mm-dd');
  const why = saveRefusal(o.project); // W-58: edition cap / Free Viewer; null unless an edition is chosen
  if (why) throw new Error(why);
  let project = o.project;
  if (o.noCosts) project = stripCosts(project);
  const rows = await store.projects();
  const target = rows.find(p => p.code === code);
  const label = o.label ? String(o.label).trim() : '';
  const finalLabel = (l) => (o.noCosts ? noCostsLabel(l) : l);
  if (target) {
    const latest = target.cutoffs.reduce((a, b) => (a.cutoff_date >= b.cutoff_date ? a : b));
    const ver = Math.max(...target.cutoffs.map(x => x.ver)) + 1;
    const c = await store.saveVersion(latest.id, { project, startDate: o.startDate, cutoff_date: o.date || nextPeriod(latest.cutoff_date), label: finalLabel(label || versionLabel(ver)) });
    return { project: target, cutoff: c, created: false };
  }
  const p = await store.createProject({ from_template: 'blank', project, name: o.name || project.name, code, cutoff_date: o.date, startDate: o.startDate });
  let c = p.cutoffs[0];
  if (label || o.noCosts) c = await store.patchCutoff(c.id, { label: finalLabel(label || c.label) });
  return { project: p, cutoff: c, created: true };
}
// label / date / notes of a superseded version are frozen: the one rule the version manager adds on top of the store
export const supersededIds = (row) => { const last = row.cutoffs.reduce((a, b) => (a.ver >= b.ver ? a : b)); return new Set(row.cutoffs.filter(c => c.id !== last.id).map(c => c.id)); };
export async function patchVersionMeta(store, row, cid, body) {
  if (supersededIds(row).has(cid)) throw new Error('This version is superseded and read-only. Save a new version to change anything.');
  return store.patchCutoff(cid, body);
}

// ---------------------------------------------------------------- atomic writes, autosave, crash recovery
// write the new text beside the old one, check it reads back, then swap: a refused write (quota) leaves the previous value in place
export function atomicSet(storage, key, text) {
  const tmp = key + '.tmp';
  try {
    storage.setItem(tmp, text);
    if (storage.getItem(tmp) !== text) throw new Error('read-back differs');
    storage.setItem(key, text);
    storage.removeItem(tmp);
    return true;
  } catch { try { storage.removeItem(tmp); } catch { /* nothing to clean */ } return false; }
}
const AUTO = 'airl.ws.F05.auto.';
export const autoKey = (id) => AUTO + String(id);
// { project (engine project), startDate, edits, labels: [last step labels] } -> true when written
export function autoSave(storage, id, { project, startDate = null, edits = 0, labels = [], draft, at = Date.now() }) {
  const ok = atomicSet(storage, autoKey(id), JSON.stringify({ v: 1, at, edits, labels: labels.slice(-5), startDate, project: serializeProject(project), draft }));
  if (ok) pruneLocalBackupBudget(storage);
  return ok;
}
export function readAutoSave(storage, id) { try { const r = JSON.parse(storage.getItem(autoKey(id)) || 'null'); return r && r.v === 1 && r.edits > 0 ? r : null; } catch { return null; } }
export function clearAutoSave(storage, id) { try { storage.removeItem(autoKey(id)); storage.removeItem(autoKey(id) + '.tmp'); } catch { /* blocked storage */ } }
export const recoveryNote = (a) => 'Recovered ' + a.edits + ' edit' + (a.edits === 1 ? '' : 's') + ' from ' + String(new Date(a.at).getHours()).padStart(2, '0') + ':' + String(new Date(a.at).getMinutes()).padStart(2, '0');
export const reviveAutoSave = (E, a) => reviveProject(E, a.project);

// ---------------------------------------------------------------- backups on save
// index airl.projects.v1.bak = { seq, items: [{ id, pid, code, cid, ver, label, at, activities, bytes }] }, payload airl.projects.v1.bak.<id>, restore test airl.projects.v1.bak.test
const BAK = 'airl.projects.v1.bak';
const readIdx = (st) => { try { return JSON.parse(st.getItem(BAK) || 'null') || { seq: 0, items: [] }; } catch { return { seq: 0, items: [] }; } };
export const BACKUP_TRIGGERS = ['autosave', 'save', 'before-restore'];
export function makeBackup(storage, { pid, code, cid, ver, label, project, startDate = null, at = Date.now(), trigger = 'save', autoMax = AUTO_MAX, backupMax = BACKUP_MAX, edits = 0 }) {
  const idx = readIdx(storage), text = JSON.stringify({ project: serializeProject(project), startDate });
  const item = { id: ++idx.seq, pid, code, cid, ver, label, at, trigger: BACKUP_TRIGGERS.includes(trigger) ? trigger : 'save', activities: project.activities.length, bytes: text.length, edits: edits | 0 };
  try {
    storage.setItem(BAK + '.' + item.id, text);
    idx.items.push(item);
    // two caps per project: the newest `backupMax` (default BACKUP_MAX) manual copies and the newest `autoMax` automatic ones; the new copy only ever trims its own kind
    const auto = item.trigger === 'autosave';
    const drop = idx.items.filter(x => x.pid === pid && (x.trigger === 'autosave') === auto).sort((a, b) => b.at - a.at || b.id - a.id).slice(auto ? Math.max(1, autoMax | 0) : capOf(backupMax));
    idx.items = idx.items.filter(x => !drop.includes(x));
    // total byte budget across all local backups (always keeping the newly written backup)
    const byNew = [...idx.items].sort((a, b) => (b.id === item.id ? 1 : a.id === item.id ? -1 : (b.at - a.at || b.id - a.id)));
    let usedBytes = 0;
    const keepBudget = [];
    for (const x of byNew) {
      const sz = x.bytes || 0;
      if (x.id === item.id || usedBytes + sz <= BACKUP_BUDGET_BYTES) {
        keepBudget.push(x);
        usedBytes += sz;
      } else {
        drop.push(x);
      }
    }
    idx.items = keepBudget;
    storage.setItem(BAK, JSON.stringify(idx)); // the index first: a failure below never leaves an index row without its payload
    for (const old of drop) { try { storage.removeItem(BAK + '.' + old.id); } catch (e) { bestEffort('backups: an orphan payload only costs space')(e); } }
    return item;
  } catch (e) { try { storage.removeItem(BAK + '.' + item.id); } catch { /* none */ } return null; } // quota: the version itself is saved, the backup is reported as missing
}
// the oldest automatic copy of a project goes (the index row first, then the payload); false when it has none
export function dropOldestAuto(storage, pid) {
  const idx = readIdx(storage), old = idx.items.filter(x => x.pid === pid && x.trigger === 'autosave').sort((a, b) => a.at - b.at || a.id - b.id)[0];
  if (!old) return false;
  try { idx.items = idx.items.filter(x => x !== old && x.id !== old.id); storage.setItem(BAK, JSON.stringify(idx)); storage.removeItem(BAK + '.' + old.id); return true; } catch { return false; }
}
/** one more automatic save for the ring; `max` newest are kept. A full storage costs the oldest automatic copy of this project and one more try, never a manual save: null = it did not fit (the caller says so) */
export function autoBackup(storage, o, max = AUTO_MAX) {
  const put = () => makeBackup(storage, { ...o, trigger: 'autosave', autoMax: max });
  return put() || (dropOldestAuto(storage, o.pid) ? put() : null);
}
export function listBackups(storage, pid = null, now = Date.now()) {
  return readIdx(storage).items.filter(x => (pid == null || x.pid === pid) && now - x.at <= RETENTION_DAYS * 86400000).sort((a, b) => b.at - a.at || b.id - a.id);
}
export function pruneBackups(storage, now = Date.now()) {
  const idx = readIdx(storage), keep = [];
  for (const it of idx.items) { if (now - it.at > RETENTION_DAYS * 86400000) { try { storage.removeItem(BAK + '.' + it.id); } catch { /* none */ } } else keep.push(it); }
  if (keep.length !== idx.items.length) storage.setItem(BAK, JSON.stringify({ ...idx, items: keep }));
  return idx.items.length - keep.length;
}
export const lastRestoreTest = (storage) => { try { return JSON.parse(storage.getItem(BAK + '.test') || 'null'); } catch { return null; } };
// reads the backup, rebuilds the project and solves it: the result is what "restores cleanly" means
export function testRestore(storage, E, id, now = Date.now()) {
  const item = readIdx(storage).items.find(x => x.id === id);
  let res;
  try {
    const raw = JSON.parse(storage.getItem(BAK + '.' + id) || 'null');
    if (!item || !raw) throw new Error('backup ' + id + ' has no data');
    const p = reviveProject(E, raw.project), cpm = E.solveCPM(p);
    res = { at: now, id, ok: !!cpm.ok && p.activities.length === item.activities, activities: p.activities.length, expected: item.activities, error: cpm.ok ? (p.activities.length === item.activities ? '' : 'activity count differs') : cpm.error };
  } catch (e) { res = { at: now, id, ok: false, activities: 0, expected: item ? item.activities : 0, error: e.message }; }
  try { storage.setItem(BAK + '.test', JSON.stringify(res)); } catch { /* quota: the result is still returned */ }
  return res;
}
// Restore never overwrites: the backup becomes the next version of its project (label says where it came from)
export async function restoreBackup(store, storage, E, id, { at = Date.now() } = {}) {
  const item = readIdx(storage).items.find(x => x.id === id); if (!item) throw new Error('Backup not found');
  const raw = JSON.parse(storage.getItem(BAK + '.' + id) || 'null'); if (!raw) throw new Error('Backup has no data');
  return restoreRaw(store, E, item, raw, at);
}
async function restoreRaw(store, E, item, raw, at) {
  const row = (await store.projects()).find(p => p.id === item.pid); if (!row) throw new Error('Project ' + item.code + ' is no longer in this storage');
  const latest = row.cutoffs.reduce((a, b) => (a.cutoff_date >= b.cutoff_date ? a : b)), ver = Math.max(...row.cutoffs.map(x => x.ver)) + 1;
  const d = new Date(item.at), stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const c = await store.saveVersion(latest.id, { project: reviveProject(E, raw.project), startDate: raw.startDate, cutoff_date: nextPeriod(latest.cutoff_date), label: versionLabel(ver) + ' (restored ' + stamp + ')' });
  setState(store, c.id, 'Saved', new Date(at).toISOString());
  return c;
}
// what a successful Save version leaves behind: backup + journal record + lifecycle (called by state/history.js projSaveVersion)
export const JOURNAL_KIND = 'journal';
export function onVersionSaved(store, storage, { row, cutoff, project, startDate, steps = [], state = 'Saved', edits = 0, backupMax = BACKUP_MAX }) {
  const out = { backup: null };
  try { store.saveRecord(cutoff.id, JOURNAL_KIND, { id: 'j', steps: steps.slice(-200).map(s => ({ label: s.label, kind: s.kind, at: s.at, user: s.user })) }); } catch { /* quota: the version stands */ }
  if (state !== 'Saved') { try { setState(store, cutoff.id, state); } catch { /* none */ } }
  out.backup = makeBackup(storage, { pid: row.id, code: row.code, cid: cutoff.id, ver: cutoff.ver, label: cutoff.label, project, startDate, at: Date.now(), edits, backupMax });
  pruneBackups(storage);
  return out;
}
export const journalOf = (store, cid) => { const r = store.loadRecords(cid, JOURNAL_KIND).find(x => x.id === 'j'); return r ? r.steps : []; };

// ---------------------------------------------------------------- Open from storage: the storages
// My projects (own work), Demo projects (the gallery and tutorials), Reference books (the books kept on projects: F70), My reports (the report templates kept on projects: F47)
export const STORAGE_TABS = ['my', 'demo', 'books', 'reports'];
// reg = readStorages(): a project assigned to a named storage is listed there and no longer under My projects; without a registry nothing changes
export const rowsIn = (rows, tab, reg = null) => {
  const mine = (p) => (reg && reg.assign[p.id]) || null;
  return tab === 'demo' ? rows.filter(isDemoGalleryProject) : tab === 'my' ? rows.filter(p => !isDemoGalleryProject(p) && !mine(p)) : reg && reg.list.some(s => s.id === tab) ? rows.filter(p => mine(p) === tab) : [];
};

// ---------------------------------------------------------------- named storages (W-57, APP-005): Spider's user-created storage folders
// A registry beside the projects (localStorage key below): { v, seq, list: [{ id, name }], assign: { [projectId]: storageId } }. A project is in one
// storage; its versions and its backups key by project, so they follow it. Deleting a storage only returns its projects to My projects.
// ASSUMED: Spider keeps one project file per storage folder; here the project code stays unique across storages (the store keys by code), and the four
// built-in storages (My projects, Demo projects, Reference books, My reports) cannot be renamed or reused as a name.
export const STORAGES_KEY = 'airl.storages.v1';
export const STORAGE_NAME_MAX = 40;
const BUILTIN_NAMES = ['my projects', 'demo projects', 'reference books', 'my reports', 'templates', 'demos'];
export function readStorages(storage) {
  try {
    const r = JSON.parse(storage.getItem(STORAGES_KEY) || 'null');
    if (!r || r.v !== 1 || !Array.isArray(r.list)) throw new Error('no registry');
    const list = r.list.filter(x => x && typeof x.id === 'string' && typeof x.name === 'string'), ids = new Set(list.map(x => x.id));
    const assign = Object.fromEntries(Object.entries(r.assign && typeof r.assign === 'object' ? r.assign : {}).filter(([, id]) => ids.has(id)));
    return { v: 1, seq: Number.isInteger(r.seq) ? r.seq : list.length, list, assign };
  } catch { return { v: 1, seq: 0, list: [], assign: {} }; }
}
const writeStorages = (storage, reg) => { if (!atomicSet(storage, STORAGES_KEY, JSON.stringify(reg))) throw new Error('The storage list could not be saved (browser storage is full or blocked).'); return reg; };
function storageName(reg, name, selfId = null) {
  const n = String(name == null ? '' : name).trim();
  if (!n) throw new Error('A storage needs a name.');
  if (n.length > STORAGE_NAME_MAX) throw new Error('A storage name has at most ' + STORAGE_NAME_MAX + ' characters.');
  if (BUILTIN_NAMES.includes(n.toLowerCase())) throw new Error(n + ' is a built-in storage name.');
  if (reg.list.some(x => x.id !== selfId && x.name.toLowerCase() === n.toLowerCase())) throw new Error('A storage named ' + n + ' already exists.');
  return n;
}
export function createStorage(storage, name) {
  const reg = readStorages(storage), n = storageName(reg, name), seq = reg.seq + 1, s = { id: 'S' + seq, name: n };
  writeStorages(storage, { ...reg, seq, list: [...reg.list, s] });
  return s;
}
export function renameStorage(storage, id, name) {
  const reg = readStorages(storage); if (!reg.list.some(x => x.id === id)) throw new Error('There is no storage ' + id + '.');
  const n = storageName(reg, name, id);
  writeStorages(storage, { ...reg, list: reg.list.map(x => (x.id === id ? { ...x, name: n } : x)) });
}
/** the projects (ids) the storage held come back to My projects; no project, version or backup is deleted */
export function deleteStorage(storage, id) {
  const reg = readStorages(storage); if (!reg.list.some(x => x.id === id)) throw new Error('There is no storage ' + id + '.');
  const back = Object.keys(reg.assign).filter(pid => reg.assign[pid] === id).map(k => (Number.isFinite(+k) ? +k : k));
  writeStorages(storage, { ...reg, list: reg.list.filter(x => x.id !== id), assign: Object.fromEntries(Object.entries(reg.assign).filter(([, sid]) => sid !== id)) });
  return back;
}
/** put a project (id) into a named storage, or null = back to My projects */
export function assignProject(storage, pid, id) {
  const reg = readStorages(storage), assign = { ...reg.assign };
  if (id == null) delete assign[pid]; else if (reg.list.some(x => x.id === id)) assign[pid] = id; else throw new Error('There is no storage ' + id + '.');
  writeStorages(storage, { ...reg, assign });
}
export const storageOfProject = (reg, pid) => (reg && reg.assign[pid]) || null;
/** the books and the report templates kept on the latest version of every project: { books: [{ project, name, code, version, rules, book }], reports: [{ project, id, kind, name, scope, at }] } */
export async function extItems(store, rows) {
  const books = [], reports = [];
  for (const p of rows) {
    const c = latestCutoff(p); if (!c) continue;
    let ext = null; try { ext = (await store.loadVersion(c.id)).project.ext || null; } catch { continue; }
    for (const b of (ext && ext.F70 && ext.F70.books) || []) books.push({ project: p, cutoff: c, code: b.code, name: b.name || '', version: String(b.version || '1'), rules: (b.rules || []).length, book: b });
    for (const t of (ext && ext.F47 && ext.F47.templates) || []) if (t && t.id && !String(t.id).startsWith('starter:')) reports.push({ project: p, cutoff: c, id: t.id, kind: t.kind, name: t.name || t.id, scope: t.scope || 'project', at: String(t.updatedAt || '').slice(0, 10) });
  }
  return { books, reports };
}

// ---------------------------------------------------------------- the baseline target is gone: the three ways out
export const BASELINE_USED_BY = ['compare', 'trend', 'gantt'];
/** what the relink prompt offers for a missing baseline: the newest backup of exactly that version (or null), choosing another version, clearing */
export function relinkOptions(baseline, backups, thisCode) {
  if (!baseline) return null;
  const code = baseline.code || thisCode, backup = (backups || []).filter(b => b.code === code && String(b.ver) === String(baseline.version)).sort((a, b) => b.at - a.at)[0] || null;
  return { code, version: baseline.version, backup, choose: true, clear: true };
}
/** relink from a backup: the backup is restored as the next version (never overwrites) and the project's baseline points at it -> { cutoff, project } */
export async function relinkFromBackup(store, storage, E, project, baseline, backup, thisCode) {
  const cutoff = await restoreBackup(store, storage, E, backup.id);
  return { cutoff, project: withBaseline(project, { code: baseline.code || thisCode, version: cutoff.ver, storage: baseline.storage }) };
}

// ---------------------------------------------------------------- IndexedDB journal (NFR-006)
// localStorage keeps ~5 MB and a project takes ~200 characters per activity, so above LAZY.rows (state/history.js) the 30 s autosave and the backup on save
// go to IndexedDB. The autosave record has the localStorage shape, so reviveAutoSave / recoveryNote / the F05 recovery banner work unchanged.
// `idb` is an IDBFactory (indexedDB; a fake in scripts/test-nfr-journal.mjs). Stores: 'data' = payloads, 'rec' = the list rows of backups (no payload).
// ponytail: the write stringifies the whole project on the page thread (~0.3 s at 100k activities, every 30 s while dirty); a worker if that is felt.
const JDB = 'airl.journal.v1';
function jrun(idb, store, mode, fn) {
  return new Promise((res, rej) => {
    const o = idb.open(JDB, 1);
    o.onupgradeneeded = () => { o.result.createObjectStore('data', { keyPath: 'key' }); o.result.createObjectStore('rec', { keyPath: 'key' }); };
    o.onerror = o.onblocked = () => rej(o.error || new Error('journal blocked'));
    o.onsuccess = () => {
      const db = o.result;
      try {
        const tx = db.transaction(store, mode); let out;
        const r = fn(tx.objectStore(store)); r.onsuccess = () => { out = r.result; };
        tx.oncomplete = () => { db.close(); res(out); };
        tx.onerror = tx.onabort = () => { db.close(); rej(tx.error || new Error('journal aborted')); };
      } catch (e) { db.close(); rej(e); }
    };
  });
}
const jput = (idb, store, v) => jrun(idb, store, 'readwrite', os => os.put(v));
const jdel = (idb, store, key) => jrun(idb, store, 'readwrite', os => os.delete(key));
export async function journalAuto(idb, id, { project, startDate = null, edits = 0, labels = [], draft, at = Date.now() }) {
  try { await jput(idb, 'data', { key: 'auto.' + id, v: 1, at, edits, labels: labels.slice(-5), startDate, project: serializeProject(project), draft }); return true; } catch { return false; }
}
export async function journalReadAuto(idb, id) {
  try { const r = await jrun(idb, 'data', 'readonly', os => os.get('auto.' + id)); return r && r.v === 1 && r.edits > 0 ? r : null; } catch { return null; }
}
export async function journalClearAuto(idb, id) { try { await jdel(idb, 'data', 'auto.' + id); return true; } catch { return false; } }
// the backup of a version the localStorage backup could not hold; same row fields as makeBackup plus `key`, the newest BACKUP_MAX per project and the retention window
export async function journalBackup(idb, { pid, code, cid, ver, label, project, startDate = null, at = Date.now(), trigger = 'save', backupMax = BACKUP_MAX }) {
  try {
    const text = serializeProject(project), key = 'bak.' + pid + '.' + cid + '.' + at;
    const item = { key, pid, code, cid, ver, label, at, trigger: BACKUP_TRIGGERS.includes(trigger) ? trigger : 'save', activities: project.activities.length, bytes: text.length };
    await jput(idb, 'data', { key, startDate, project: text });
    await jput(idb, 'rec', item);
    const mine = (await jrun(idb, 'rec', 'readonly', os => os.getAll())).filter(x => x.pid === pid).sort((a, b) => b.at - a.at);
    for (const old of mine.filter((x, i) => i >= capOf(backupMax) || at - x.at > RETENTION_DAYS * 86400000)) { await jdel(idb, 'rec', old.key); await jdel(idb, 'data', old.key); }
    return item;
  } catch { return null; }
}
export async function journalBackups(idb, pid = null, now = Date.now()) {
  try { return (await jrun(idb, 'rec', 'readonly', os => os.getAll())).filter(x => (pid == null || x.pid === pid) && now - x.at <= RETENTION_DAYS * 86400000).sort((a, b) => b.at - a.at); } catch { return []; }
}
export async function restoreJournalBackup(store, idb, E, key, { at = Date.now() } = {}) {
  const item = (await jrun(idb, 'rec', 'readonly', os => os.get(key))), raw = item && await jrun(idb, 'data', 'readonly', os => os.get(key));
  if (!item || !raw) throw new Error('Backup not found');
  return restoreRaw(store, E, item, raw, at);
}
