// Document tabs of the multi-project workspace (U08): the projects / versions the user has open, as tabs above the workspace. Only one
// version is live in the app at a time (the active tab); the others are one click away, or shown read-only beside it (logic/sideBySide.js).
// A tab pins at most one baseline per project. Kept per user in localStorage; stale tabs (a deleted version) are pruned against the
// projects store. Pure: node tests drive it with a memory storage and plain rows.
export const tabsKey = (user) => 'airl.ws.U08.tabs.v1:' + user;
export const TABS_MAX = 12;

// row = a projects-store row { id, code, name, cutoffs: [{ id, label, cutoff_date }] }
export const tabFromRow = (row, cutoff, extra = {}) => ({ pid: row.id, cid: cutoff.id, code: row.code, name: row.name, label: cutoff.label, date: cutoff.cutoff_date || '', baseline: false, calc: '', ...extra });
export const tabLabel = (t) => t.code + ' ' + t.label;

export function createDocTabs(storage, user = 'local', max = TABS_MAX) {
  let list = [];
  try {
    const v = JSON.parse(storage && storage.getItem(tabsKey(user)));
    if (Array.isArray(v)) {
      const seen = new Map();
      for (const t of v) if (t && t.cid != null && t.pid != null) seen.set(t.pid, t);
      list = [...seen.values()].slice(0, max);
    }
  } catch { /* none saved */ }
  let ver = 0;
  const subs = new Set();
  const commit = (next) => {
    list = next;
    try { storage && storage.setItem(tabsKey(user), JSON.stringify(list)); } catch { /* storage blocked: tabs stay for this session */ }
    ver++; subs.forEach(f => { try { f(); } catch { /* a bad listener never breaks the others */ } });
  };
  return {
    list: () => list,
    has: (cid) => list.some(t => t.cid === cid),
    get: (cid) => list.find(t => t.cid === cid) || null,
    getByProject: (pid) => list.find(t => t.pid === pid) || null,
    add(tab) {
      const i = list.findIndex(t => t.pid === tab.pid);
      if (i >= 0) {
        const prev = list[i];
        const bc = prev.baselineCid ?? (prev.baseline ? prev.cid : null);
        const updated = { ...prev, ...tab, baselineCid: bc, baseline: bc != null && bc === tab.cid };
        commit(list.map((t, j) => (j === i ? updated : t)));
        return updated;
      }
      let next = [...list, { baseline: false, baselineCid: null, calc: '', ...tab }];
      while (next.length > max) { const drop = next.findIndex(t => !t.baseline && !t.baselineCid && t.pid !== tab.pid); next.splice(drop < 0 ? 0 : drop, 1); }
      commit(next);
      return next[next.length - 1];
    },
    remove(cid) { if (list.some(t => t.cid === cid)) commit(list.filter(t => t.cid !== cid)); },
    closeOthers(cid) { commit(list.filter(t => t.cid === cid)); },
    toggleBaseline(cid) {
      const t = list.find(x => x.cid === cid);
      if (!t) return false;
      const prevBc = t.baselineCid ?? (t.baseline ? t.cid : null);
      const on = prevBc !== cid;
      commit(list.map(x => (x.pid === t.pid ? { ...x, baselineCid: on ? cid : null, baseline: on } : x)));
      return on;
    },
    baselineOf: (pid, exceptCid) => {
      const t = list.find(x => x.pid === pid);
      const bc = t && (t.baselineCid ?? (t.baseline ? t.cid : null));
      return bc && bc !== exceptCid ? bc : null;
    },
    prune(rows) {
      const byPid = new Map();
      const cut = new Map();
      for (const r of rows || []) {
        byPid.set(r.id, r);
        for (const c of r.cutoffs || []) cut.set(c.id, [r, c]);
      }
      const next = [];
      for (const t of list) {
        const pair = cut.get(t.cid);
        if (pair) {
          const [r, c] = pair;
          const bc = t.baselineCid != null && cut.has(t.baselineCid) ? t.baselineCid : (t.baseline ? c.id : null);
          next.push({ ...t, pid: r.id, code: r.code, name: r.name, label: c.label, date: c.cutoff_date || '', baselineCid: bc, baseline: bc === c.id });
        } else {
          const r = byPid.get(t.pid);
          if (r && r.cutoffs && r.cutoffs.length) {
            const c = r.cutoffs[r.cutoffs.length - 1];
            const bc = t.baselineCid != null && cut.has(t.baselineCid) ? t.baselineCid : null;
            next.push({ ...t, pid: r.id, cid: c.id, code: r.code, name: r.name, label: c.label, date: c.cutoff_date || '', baselineCid: bc, baseline: bc === c.id });
          }
        }
      }
      if (next.length !== list.length || next.some((t, i) => t.cid !== list[i].cid || t.label !== list[i].label || t.code !== list[i].code || t.date !== list[i].date)) commit(next);
    },
    setCalc(cid, calc) { const t = list.find(x => x.cid === cid); if (t && t.calc !== calc) commit(list.map(x => (x.cid === cid ? { ...x, calc } : x))); },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
    version: () => ver,
  };
}

// The tab to activate when `cid` closes: the one on its right, else on its left; null when it was the only one.
export function neighbour(list, cid) {
  const i = list.findIndex(t => t.cid === cid);
  if (i < 0) return null;
  return (list[i + 1] || list[i - 1] || {}).cid || null;
}

let shared = null;
export function getDocTabs(user = 'local') {
  if (!shared) shared = createDocTabs(typeof localStorage !== 'undefined' ? localStorage : null, user);
  return shared;
}

// The version to show beside the open one: the pinned baseline of its project, else another open version of it, else any other tab.
export function compareTarget(tabs, cid, rows) {
  const cur = tabs.get(cid);
  if (!cur) return null;
  const pinned = tabs.baselineOf(cur.pid, cid);
  if (pinned) return pinned;
  const row = (rows || []).find(r => r.id === cur.pid);
  const otherCut = row && (row.cutoffs || []).find(c => c.id !== cid);
  if (otherCut) return otherCut.id;
  return (tabs.list().find(t => t.cid !== cid && t.pid === cur.pid) || tabs.list().find(t => t.cid !== cid) || {}).cid || null;
}
// Open the side-by-side window: left / right are version ids, or '$cur' for the version that is open now.
export const openBeside = (app, left, right) => app.wsOpen('U08', { left, right });
