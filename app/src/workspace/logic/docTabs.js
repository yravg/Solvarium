// U08 Multi-project workspace: document tabs, split and side-by-side. Pure model, no React and no DOM (node-tested in scripts/test-ws-w3.mjs).
//
// A tab is one saved version of one project (key 'projectId:versionId'). Exactly one tab is the ACTIVE one: it is the schedule the app is editing
// (state.project, every edit goes through api.commit). A split puts a second tab beside it as the read-only REFERENCE; it is never edited here.
// The pinned baseline is the reference the difference markers are measured against (the other pane of a side-by-side view).
//
//   state = { v, tabs: [{ key, pid, cid, code, name, label, dataDate }], active, baseline, split: null | { other, side: 'left'|'right' }, ratio, link: { scroll, selection, markers } }
//   emptyDocs / openTab / activate / closeTab / closeOthers / closeRight / moveTab / retarget / pinBaseline / splitWith / canSplit / unsplit / swapPanes / setRatio / toggleLink
//   syncTabs(state, projectRows)    follow the store: renamed versions, deleted versions
//   tabView(state, { dirty })       what the tab bar draws
//   sanitizeDocs(raw)               stored data is a trust boundary
//   sideDiff(cur, ref)              the rows behind "finish +6 wd": per activity start and finish in both versions, shifts in working days, critical or not, the causes
//   bringActivities / bringResource / missingResources   move work across: a plan { ok, edited, label, ... } for api.commit (never a write into the open project)
import { prep, finishActivity, finishIso, startIso, wdDiff, daysBetweenIso, tfWd } from '../../analysis/forensics/rev.js';
import { matchActivities } from '../../analysis/forensics/diff.js';

export const tabKey = (pid, cid) => pid + ':' + cid;
export const LINKS = ['scroll', 'selection', 'markers'];
export const RATIO = [20, 80];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const str = (v, n = 80) => (typeof v === 'string' ? v.slice(0, n) : '');
const has = (v) => v !== undefined && v !== null && v !== '' && (typeof v === 'string' || typeof v === 'number');

export const emptyDocs = () => ({ v: 1, tabs: [], active: null, baseline: null, split: null, ratio: 50, link: { scroll: true, selection: true, markers: true } });

// one normalising pass: the active tab, the pin and the split always point at open tabs
function fix(st) {
  const keys = new Set(st.tabs.map(t => t.key));
  const active = keys.has(st.active) ? st.active : (st.tabs[0] ? st.tabs[0].key : null);
  const sp = st.split;
  const split = sp && keys.has(sp.other) && sp.other !== active && (sp.side === 'left' || sp.side === 'right') ? { other: sp.other, side: sp.side } : null;
  return { ...st, active, baseline: keys.has(st.baseline) ? st.baseline : null, split };
}

const tabOf = (r) => ({ key: tabKey(r.pid, r.cid), pid: r.pid, cid: r.cid, code: str(r.code, 24), name: str(r.name, 80), label: str(r.label, 60), dataDate: str(r.dataDate, 10) });

export function openTab(st, ref) {
  if (!ref || !has(ref.pid) || !has(ref.cid)) return st;
  const t = tabOf(ref), at = st.tabs.findIndex(x => x.key === t.key);
  const tabs = at >= 0 ? st.tabs.map((x, i) => (i === at ? { ...x, ...t } : x)) : [...st.tabs, t];
  return activate({ ...st, tabs }, t.key);
}

export function activate(st, key) {
  if (!st.tabs.some(t => t.key === key) || key === st.active) return st;
  const sp = st.split;
  const split = sp && sp.other === key && st.active ? { other: st.active, side: sp.side === 'right' ? 'left' : 'right' } : sp;
  return fix({ ...st, active: key, split });
}

export function closeTab(st, key) {
  const at = st.tabs.findIndex(t => t.key === key);
  if (at < 0) return st;
  const tabs = st.tabs.filter(t => t.key !== key);
  const active = st.active === key ? (tabs[Math.min(at, tabs.length - 1)] || { key: null }).key : st.active;
  return fix({ ...st, tabs, active, split: st.active === key || (st.split && st.split.other === key) ? null : st.split });
}
export function closeOthers(st, key) {
  if (!st.tabs.some(t => t.key === key)) return st;
  return fix({ ...st, tabs: st.tabs.filter(t => t.key === key), active: key, split: null });
}
export function closeRight(st, key) {
  const at = st.tabs.findIndex(t => t.key === key);
  if (at < 0 || at === st.tabs.length - 1) return st;
  const tabs = st.tabs.slice(0, at + 1);
  return fix({ ...st, tabs, active: tabs.some(t => t.key === st.active) ? st.active : key });
}
export function moveTab(st, key, to) {
  const at = st.tabs.findIndex(t => t.key === key);
  if (at < 0 || !Number.isFinite(to)) return st;
  const rest = st.tabs.filter(t => t.key !== key), tabs = [...rest];
  tabs.splice(clamp(Math.round(to), 0, rest.length), 0, st.tabs[at]);
  return { ...st, tabs };
}
// per-tab version: the tab points at another version (refused when that one is already open in another tab)
export function retarget(st, key, ref) {
  const at = st.tabs.findIndex(t => t.key === key), t = ref && has(ref.pid) && has(ref.cid) ? tabOf(ref) : null;
  if (at < 0 || !t) return st;
  if (t.key !== key && st.tabs.some(x => x.key === t.key)) return st;
  const swap = (k) => (k === key ? t.key : k);
  return fix({ ...st, tabs: st.tabs.map((x, i) => (i === at ? t : x)), active: swap(st.active), baseline: swap(st.baseline), split: st.split ? { ...st.split, other: swap(st.split.other) } : null });
}
export const pinBaseline = (st, key) => (st.tabs.some(t => t.key === key) ? { ...st, baseline: st.baseline === key ? null : key } : st);

/** '' when the tab can be put beside the active one, else why not: 'missing' | 'self' */
export function canSplit(st, key) {
  if (!st.tabs.some(t => t.key === key)) return 'missing';
  return key === st.active ? 'self' : '';
}
// mode 'left' | 'right': the reference sits on that side of the current pane; 'replace' swaps the reference and keeps the side
export function splitWith(st, key, mode) {
  if (canSplit(st, key)) return st;
  const side = mode === 'replace' ? (st.split ? st.split.side : 'right') : mode === 'left' ? 'left' : 'right';
  return { ...st, split: { other: key, side } };
}
export const unsplit = (st) => (st.split ? { ...st, split: null } : st);
export const swapPanes = (st) => (st.split ? { ...st, split: { ...st.split, side: st.split.side === 'right' ? 'left' : 'right' } } : st);
export const paneKeys = (st) => (!st.split ? { left: st.active, right: null } : st.split.side === 'right' ? { left: st.active, right: st.split.other } : { left: st.split.other, right: st.active });
export const setRatio = (st, r) => (Number.isFinite(r) ? { ...st, ratio: clamp(Math.round(r), RATIO[0], RATIO[1]) } : st);
export const toggleLink = (st, name) => (LINKS.includes(name) ? { ...st, link: { ...st.link, [name]: !st.link[name] } } : st);

/** Follow the store (rows = projects with cutoffs): a renamed version shows its new label and data date, a deleted one loses its tab. null = rows not loaded yet. */
export function syncTabs(st, rows) {
  if (!Array.isArray(rows)) return st;
  const tabs = [];
  for (const t of st.tabs) {
    const p = rows.find(x => String(x.id) === String(t.pid)), c = p && (p.cutoffs || []).find(x => String(x.id) === String(t.cid));
    if (!c) continue;
    tabs.push({ ...t, code: str(p.code, 24), name: str(p.name, 80), label: str(c.label, 60), dataDate: str(c.cutoff_date, 10) });
  }
  return tabs.length === st.tabs.length && tabs.every((t, i) => JSON.stringify(t) === JSON.stringify(st.tabs[i])) ? st : fix({ ...st, tabs });
}

// o.active: the key the app really shows (null = a demo or file is open, no tab is current); default is the stored one
export function tabView(st, o = {}) {
  const dirty = o.dirty || (() => false), cur = o.active !== undefined ? o.active : st.active;
  return st.tabs.map(t => ({
    key: t.key, label: (t.code || t.name) + ' · ' + t.label, code: t.code, name: t.name, version: t.label, dataDate: t.dataDate,
    active: t.key === cur, baseline: t.key === st.baseline, other: !!st.split && t.key === st.split.other, dirty: !!dirty(t.key),
  }));
}

export function sanitizeDocs(raw) {
  const out = emptyDocs();
  if (!raw || typeof raw !== 'object') return out;
  const seen = new Set();
  for (const r of Array.isArray(raw.tabs) ? raw.tabs.slice(0, 24) : []) {
    if (!r || typeof r !== 'object' || !has(r.pid) || !has(r.cid)) continue;
    const t = tabOf(r);
    if (!seen.has(t.key)) { seen.add(t.key); out.tabs.push(t); }
  }
  out.active = typeof raw.active === 'string' ? raw.active : null;
  out.baseline = typeof raw.baseline === 'string' ? raw.baseline : null;
  out.split = raw.split && typeof raw.split === 'object' ? { other: String(raw.split.other), side: raw.split.side } : null;
  out.ratio = Number.isFinite(raw.ratio) ? clamp(Math.round(raw.ratio), RATIO[0], RATIO[1]) : 50;
  const l = raw.link && typeof raw.link === 'object' ? raw.link : {};
  for (const k of LINKS) out.link[k] = l[k] === undefined ? true : !!l[k];
  return fix(out);
}

// ---------------------------------------------------------------- the difference behind a finish shift
// cur / ref = { label, project, startDate (day 0), dataDate? }. Rows: every activity of the current version (matched by id, then by name and WBS) with both spans and the
// shifts in working days on the current calendar, then the activities only the reference has (only: 'ref'). `causes` = matched activities whose duration changed.
export function sideDiff(cur, ref) {
  const Up = prep({ label: cur.label, project: cur.project, startDate: cur.startDate }), Rp = prep({ label: ref.label, project: ref.project, startDate: ref.startDate });
  const m = matchActivities(Rp, Up), refOf = new Map(m.pairs.map(([x, y]) => [y, x]));
  const span = (P, id) => { const s = startIso(P, id), f = finishIso(P, id); return s && f ? { s, f } : null; };
  const rows = [], causes = [];
  for (const a of Up.project.activities) {
    const rid = refOf.get(a.id), c = span(Up, a.id);
    if (rid == null) { rows.push({ id: a.id, name: a.name, cur: c, ref: null, dStart: 0, dFinish: 0, moved: false, critical: tfWd(Up, a.id) === 0, only: 'cur' }); continue; }
    const r = span(Rp, rid), ra = Rp.byId.get(rid);
    const dStart = c && r ? wdDiff(Up, r.s, c.s, a.cal) : 0, dFinish = c && r ? wdDiff(Up, r.f, c.f, a.cal) : 0;
    rows.push({ id: a.id, refId: rid, name: a.name, cur: c, ref: r, dStart, dFinish, moved: dStart !== 0 || dFinish !== 0, critical: tfWd(Up, a.id) === 0, only: null });
    if (ra && ra.dur !== a.dur) causes.push({ id: a.id, name: a.name, from: ra.dur, to: a.dur });
  }
  for (const id of m.deleted) { const a = Rp.byId.get(id); rows.push({ id, name: a.name, cur: null, ref: span(Rp, id), dStart: 0, dFinish: 0, moved: false, critical: false, only: 'ref' }); }
  const moved = rows.filter(r => r.moved);
  const fc = finishActivity(Up), fr = finishActivity(Rp), finCur = fc ? finishIso(Up, fc) : null, finRef = fr ? finishIso(Rp, fr) : null;
  const dur = (P, fin) => (fin ? wdDiff(P, P.startDate, fin) + 1 : 0);
  const crit = moved.filter(r => r.critical).length;
  return {
    rows, moved, causes, counts: { critical: crit, noncritical: moved.length - crit, only: rows.filter(r => r.only).length },
    finishCur: finCur, finishRef: finRef, finishDeltaWd: finCur && finRef ? wdDiff(Up, finRef, finCur) : 0, durCur: dur(Up, finCur), durRef: dur(Rp, finRef),
    dataDateDeltaDays: daysBetweenIso(ref.dataDate || ref.startDate, cur.dataDate || cur.startDate), labels: { cur: cur.label, ref: ref.label },
  };
}

// ---------------------------------------------------------------- bring work across (one api.commit = one undo step)
const fresh = (id, taken) => { for (let n = 2; ; n++) { const c = id + '-' + n; if (!taken.has(c)) return c; } };

/** Copy activities of `source` into `target`. A free id is kept, a taken one gets 'A7-2'; links inside the brought set follow the new ids, links to activities the target has are kept,
 *  the rest are dropped (counted); the resources they use are added when the target lacks them. Progress is not carried (a brought activity is not started). */
export function bringActivities(target, source, ids, o = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  if (!ids || !ids.length) return { ok: false, reason: 'none' };
  const src = new Map(source.activities.map(a => [a.id, a]));
  if (ids.some(i => !src.has(i))) return { ok: false, reason: 'missing' };
  const pick = source.activities.filter(a => ids.includes(a.id));
  const taken = new Set(target.activities.map(a => a.id)), map = new Map();
  for (const a of pick) { const id = taken.has(a.id) ? fresh(a.id, taken) : a.id; taken.add(id); map.set(a.id, id); }
  const have = new Set(target.activities.map(a => a.id)), resIds = new Set((target.resources || []).map(r => r.id)), addRes = [];
  let dropped = 0;
  const made = pick.map(a => {
    const { status, actStart, actFinish, remain, p6, ...rest } = a;
    const req = {};
    for (const [k, n] of Object.entries(a.req || {})) {
      req[k] = n;
      if (!resIds.has(k)) { const r = (source.resources || []).find(x => x.id === k); if (r) { addRes.push({ ...r }); resIds.add(k); } }
    }
    const preds = [];
    for (const p of a.preds || []) {
      if (map.has(p.id)) preds.push({ ...p, id: map.get(p.id) });
      else if (have.has(p.id)) preds.push({ ...p });
      else dropped++;
    }
    return { ...rest, id: map.get(a.id), req, preds, cal: (target.calendars || {})[a.cal] ? a.cal : target.defaultCal };
  });
  const added = made.map(a => a.id), from = o.sourceLabel ? ' from ' + o.sourceLabel : '';
  return {
    ok: true, added, droppedLinks: dropped, resources: addRes.map(r => r.id),
    edited: { ...target, resources: [...(target.resources || []), ...addRes], activities: [...target.activities, ...made] },
    label: 'Bring ' + added.length + (added.length === 1 ? ' activity' : ' activities') + from,
  };
}

export const missingResources = (target, source) => {
  const have = new Set((target.resources || []).map(r => r.id));
  return (source.resources || []).filter(r => !have.has(r.id));
};

export function bringResource(target, source, rid, o = {}) {
  if (o.role === 'viewer') return { ok: false, reason: 'viewer' };
  const r = (source.resources || []).find(x => x.id === rid);
  if (!r) return { ok: false, reason: 'missing' };
  if ((target.resources || []).some(x => x.id === rid)) return { ok: false, reason: 'exists' };
  return { ok: true, edited: { ...target, resources: [...(target.resources || []), { ...r }] }, label: 'Bring resource ' + rid + (o.sourceLabel ? ' from ' + o.sourceLabel : '') };
}
