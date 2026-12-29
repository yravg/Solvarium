// NFR-006 / NFR-007 suite: the IndexedDB journal (autosave of a project too large for localStorage, crash recovery, backups on save)
// and the portfolio capacity (500 projects). A small fake IndexedDB stands in for the browser's. Usage: npm run test:nfr-journal
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.ts';
import { historyActions } from '../src/state/history.ts';
import { LAZY } from '../src/analysis/gantt/rowWindow.ts';
import * as V from '../src/workspace/logic/versions.ts';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, _m: m }; };
globalThis.localStorage = mem();

// the part of IndexedDB the journal uses: open (+ upgrade), transaction, objectStore put / get / getAll / delete, request and transaction events
function fakeIDB({ failOpen = false } = {}) {
  const stores = new Map(), later = (f) => setTimeout(f, 0);
  const request = (fn) => { const r = {}; const v = fn(); later(() => { r.result = v; if (r.onsuccess) r.onsuccess(); }); return r; };
  return {
    stores,
    open() {
      const o = {};
      later(() => {
        if (failOpen) { o.error = new Error('blocked'); if (o.onerror) o.onerror(); return; }
        const db = {
          createObjectStore: (name, opt) => { stores.set(name, { kp: opt.keyPath, rows: new Map() }); },
          transaction: (name) => {
            const s = stores.get(name), tx = {};
            tx.objectStore = () => ({
              put: (v) => request(() => { s.rows.set(v[s.kp], structuredClone(v)); }),
              get: (k) => request(() => (s.rows.has(k) ? structuredClone(s.rows.get(k)) : undefined)),
              getAll: () => request(() => [...s.rows.values()].map(v => structuredClone(v))),
              delete: (k) => request(() => { s.rows.delete(k); }),
            });
            later(() => later(() => { if (tx.oncomplete) tx.oncomplete(); }));
            return tx;
          },
          close() {},
        };
        o.result = db;
        if (!stores.has('rec') && o.onupgradeneeded) o.onupgradeneeded();
        if (o.onsuccess) o.onsuccess();
      });
      return o;
    },
  };
}

const wk5 = [1, 1, 1, 1, 1, 0, 0], HB = 4000;
const act = (id, dur, preds = []) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req: {} });
const net = (N) => ({ key: 'custom', name: 'net', unit: 'wd', horizon: HB, defaultCal: 'wd5', dataDate: 0, calendars: { wd5: E.makeCalendar('wd5', '5-day', wk5, 0, HB) }, resources: [{ id: 'CREW', name: 'Crew', cap: 2 }],
  activities: Array.from({ length: N }, (_, i) => act('A' + i, 1 + (i % 4), i % 40 < 2 ? [] : ['A' + (i - 2)])) });

console.log('journal: autosave record');
const big = net(LAZY.rows + 5000);
{
  const idb = fakeIDB();
  ok(await V.journalAuto(idb, 'p1.c1', { project: big, startDate: '2025-01-06', edits: 3, labels: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], at: 1700000000000 }) === true, 'a ' + big.activities.length + '-activity project is written (above the localStorage cap)');
  const r = await V.journalReadAuto(idb, 'p1.c1');
  ok(r && r.v === 1 && r.edits === 3 && r.startDate === '2025-01-06' && r.at === 1700000000000 && r.labels.join('') === 'cdefg', 'it reads back with the autosave record shape (v, at, edits, last 5 labels, start date)');
  const p = V.reviveAutoSave(E, r);
  ok(p.activities.length === big.activities.length && E.solveCPM(p).makespan === E.solveCPM(big).makespan, 'the revived project solves to the same finish as the original');
  ok(V.recoveryNote(r).startsWith('Recovered 3 edits'), 'the recovery note reads the same record');
  ok(await V.journalReadAuto(idb, 'other') === null, 'no record for another version');
  await V.journalAuto(idb, 'p1.c1', { project: net(10), edits: 0 });
  ok(await V.journalReadAuto(idb, 'p1.c1') === null, 'a record with no edits is not offered');
  await V.journalAuto(idb, 'p1.c1', { project: net(10), edits: 2 });
  await V.journalClearAuto(idb, 'p1.c1');
  ok(await V.journalReadAuto(idb, 'p1.c1') === null, 'clear removes it (after a save or a discard)');
  const bad = fakeIDB({ failOpen: true });
  ok(await V.journalAuto(bad, 'x', { project: net(10), edits: 1 }) === false && await V.journalReadAuto(bad, 'x') === null, 'a blocked database reports false / null and never throws');
}

console.log('history: the 30 s autosave and the recovery offer');
{
  const idb = fakeIDB(); globalThis.indexedDB = idb;
  const mk = (project) => ({ ...historyActions, project, _histDirty: 4, _hist: null, state: { startDate: '2025-01-06' }, _V: V, E, histAutoId: () => 'p1.c1', setState() {}, toastUndo() {} });
  const app = mk(big);
  const r = await app.histAutosave();
  ok(r === true && app._auto.ok === true && app._auto.edits === 4, 'above LAZY.rows the autosave goes to the journal and reports ok');
  ok([...localStorage._m.keys()].every(k => !k.includes('auto')), 'nothing was written to localStorage for it');
  const fresh = mk(net(10));
  await fresh.histCheckRecovery();
  ok(fresh._recovery && fresh._recovery.edits === 4, 'on the next open the recovery offer is read from the journal');
  fresh.histClearAuto(); await new Promise(r2 => setTimeout(r2, 20));
  ok(fresh._recovery === null && await V.journalReadAuto(idb, 'p1.c1') === null, 'discarding clears the journal record too');
  // a small project whose localStorage write is refused falls back to the journal
  const small = mk(net(30)); const keep = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem() {} };
  try { ok(await small.histAutosave() === true && (await V.journalReadAuto(idb, 'p1.c1')).edits === 4, 'a refused localStorage write (quota) falls back to the journal'); } finally { globalThis.localStorage = keep; }
  // both records present (older in localStorage, newer in the journal, and the reverse): the newer one is offered
  V.autoSave(localStorage, 'p9.c1', { project: net(30), edits: 3, at: 1000 });
  await V.journalAuto(idb, 'p9.c1', { project: net(30), edits: 40, at: 2000 });
  const both = mk(net(10)); both.histAutoId = () => 'p9.c1'; await both.histCheckRecovery();
  ok(both._recovery && both._recovery.edits === 40, 'with an older localStorage and a newer journal record, the journal one (40 edits) is offered');
  V.autoSave(localStorage, 'p9.c1', { project: net(30), edits: 5, at: 3000 });
  await both.histCheckRecovery();
  ok(both._recovery.edits === 5, 'with a newer localStorage record, that one is offered');
  V.clearAutoSave(localStorage, 'p9.c1'); await V.journalClearAuto(idb, 'p9.c1');
  // no IndexedDB at all (private window): nothing is serialised, the status strip sees ok false
  delete globalThis.indexedDB;
  const none = mk(big);
  ok(await none.histAutosave() === false, 'without IndexedDB a large project is skipped as before');
}

{
  const id = 'account.synthetic.planner.5.6';
  const draft = { activities: [{ id: 'A1', dur: '17' }] };
  const app = {
    ...historyActions, histAutoId: () => id, project: net(10), state: { draft }, _V: V, setState() {},
  };
  app.histCheckpoint();
  ok(V.readAutoSave(localStorage, id)?.draft.activities[0].dur === '17', 'unapplied input is available before the timer or unload');
  app.state.draft = null;
  app.histCheckpoint();
  ok(V.readAutoSave(localStorage, id) === null, 'reverting unapplied input removes its recovery offer');
}

console.log('journal: backups on save');
{
  const idb = fakeIDB(), T0 = Date.now(), st = createStore({ E, storage: mem() });
  const p = await st.createProject({ project: net(20), code: 'BIG', name: 'Big', startDate: '2025-01-06', cutoff_date: '2025-01-06' }), PID = p.id;
  const bk = (i, pid = PID) => V.journalBackup(idb, { pid, code: 'BIG', cid: 100 + i, ver: i + 1, label: 'Update ' + (i + 1), project: net(40 + i), startDate: '2025-01-06', at: T0 + i });
  const item = await bk(0);
  ok(item && item.activities === 40 && item.bytes > 1000 && !('project' in item), 'a backup returns its list row (no payload)');
  for (let i = 1; i < V.BACKUP_MAX + 3; i++) await bk(i);
  await bk(0, PID + 1);
  const mine = await V.journalBackups(idb, PID, T0 + 100);
  ok(mine.length === V.BACKUP_MAX && mine[0].ver === V.BACKUP_MAX + 3 && mine.every(b => b.pid === PID && !('project' in b)), 'the newest ' + V.BACKUP_MAX + ' per project are kept, newest first');
  ok((await V.journalBackups(idb, PID + 1, T0 + 100)).length === 1, 'another project keeps its own');
  ok((await V.journalBackups(idb, PID, T0 + (V.RETENTION_DAYS + 1) * 86400000)).length === 0, 'the retention window applies');
  // restore: the backup becomes the next version, nothing is overwritten
  const b = (await V.journalBackups(idb, PID, T0 + 100))[0];
  const c = await V.restoreJournalBackup(st, idb, E, b.key);
  const row = (await st.projects()).find(r => r.id === p.id);
  ok(row.cutoffs.length === 2 && /restored/.test(c.label) && (await st.loadVersion(c.id)).project.activities.length === b.activities, 'restore adds a version of ' + b.activities + ' activities and keeps the old one');
}

console.log('history: a refused localStorage backup falls back to the journal');
{
  const idb = fakeIDB(); globalThis.indexedDB = idb;
  const st = createStore({ E, storage: mem() });
  const pr = await st.createProject({ project: net(20), code: 'BIG', name: 'Big', startDate: '2025-01-06', cutoff_date: '2025-01-06' });
  const cut = pr.cutoffs[0];
  const app = { projApi: st, state: { projRows: await st.projects() }, _hist: null, _histDirty: 2, ...historyActions, _V: V };
  const keep = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem() {} };
  try { await app.histSaved(cut, false, 'x'); } finally { globalThis.localStorage = keep; }
  const l = await V.journalBackups(idb, pr.id);
  ok(l.length === 1 && l[0].cid === cut.id && l[0].activities === 20, 'Save version left a journal backup when browser storage refused it');
  delete globalThis.indexedDB;
}

console.log('NFR-007 portfolio capacity: 500 projects');
{
  const st = createStore({ E, storage: mem() }), N = 500, tpl = E.datasets.construction();
  const t0 = performance.now();
  for (let i = 0; i < N; i++) await st.createProject({ project: tpl, code: 'P' + String(i).padStart(3, '0'), name: 'Project ' + i, startDate: '2025-01-06', cutoff_date: '2025-01-06' });
  const rows = await st.projects();
  ok(rows.length === N && new Set(rows.map(r => r.code)).size === N, N + ' projects created and listed, codes unique (' + Math.round(performance.now() - t0) + ' ms)');
  const t1 = performance.now(), pf = await st.portfolio();
  ok(pf.snapshots.length === N && pf.failures.length === 0 && pf.snapshots.every(s => s.score >= 0), 'the portfolio report returns ' + N + ' snapshots, no failure (' + Math.round(performance.now() - t1) + ' ms)');
}

console.log('nfr-journal: ' + n + ' checks passed');
process.exit(0);
