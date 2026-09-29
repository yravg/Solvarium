// F19 cleanse: rule-based proposals to repair a schedule's quality findings. Proposal-only:
// nothing touches the source project; accepted proposals are applied to a clone (the draft revision)
// with a change log, and DCMA-14 plus the scheme composite are re-run before and after.
import { solveCPM } from '../../engine/engine.js';
import { scheduleOf, dayFmt } from './schedule.js';
import { runDcma14 } from './dcma14.js';
import { runScheme } from './metrics.js';

export const SHORT = { SNLT: 'SOB', FNLT: 'FOB' };
const ct = t => SHORT[t] || t;
export const RULES = [
  { key: 'open', name: 'Open ends', desc: 'no predecessor or successor → candidate links · project start and finish excluded' },
  { key: 'leads', name: 'Leads FS−n', desc: '→ SS+(pred dur − n) · never an equal lag' },
  { key: 'lags', name: 'Lags', desc: 'lag ≥ 2 wd → an explicit activity' },
  { key: 'hard', name: 'Hard → soft constraints', desc: 'SO · MSO → SNET · FO · MFO → FNET · SOB · FOB → target line · project finish kept' },
  { key: 'float', name: 'High float', desc: 'TF > 44 wd → flag missing successor or LOE candidate' },
  { key: 'dur', name: 'High duration', desc: 'rem dur > 44 wd → propose a split' },
  { key: 'neg', name: 'Negative float', desc: 'driving constraints listed · never relaxed automatically', report: true },
];
const TAG = { open: 'open end', leads: 'lead', lags: 'lag', hard: 'constraint', float: 'high float', dur: 'duration' };
const TO_SOFT = { SO: 'SNET', MSO: 'SNET', FO: 'FNET', MFO: 'FNET', SNLT: null, FNLT: null };

// Clone deep enough that applying proposals never reaches the source (calendars are shared, read-only).
export function cloneProject(p) {
  return { ...p, activities: p.activities.map(a => ({ ...a, preds: (a.preds || []).map(x => ({ ...x })), req: { ...(a.req || {}) }, cstr: a.cstr ? { ...a.cstr } : a.cstr, cstr2: a.cstr2 ? { ...a.cstr2 } : a.cstr2 })) };
}
const freeId = (p, base) => { const ids = new Set(p.activities.map(a => a.id)); let id = base, n = 2; while (ids.has(id)) id = base + n++; return id; };

/** Proposals for a solved project. opts: { rules: Set of rule keys, startDate, floatWd, durWd }. */
export function proposeCleanse(project, cpm, { rules, startDate, floatWd = 44, durWd = 44 } = {}) {
  const on = k => !rules || rules.has(k);
  const s = scheduleOf(project, cpm);
  const d = v => dayFmt(startDate, v, true);
  const src = new Map(project.activities.map(a => [a.id, a]));
  const found = Object.fromEntries(RULES.map(r => [r.key, 0]));
  const props = [], excluded = [];
  const add = (rule, id, title, detail, change) => { found[rule]++; props.push({ id: rule + ':' + id + ':' + JSON.stringify(change), rule, tag: TAG[rule], title, detail, change }); };
  const live = a => a.incomplete && !a.loe;

  if (on('open')) for (const a of s.acts) {
    if (!live(a) || !a.openEnd) continue;
    if (!a.nPred && a.id !== s.startId && s.startId) add('open', a.id, `${a.id} ${a.name}`, `no predecessor → link from ${s.startId} ${s.byId.get(s.startId).name}, FS 0`, { op: 'link', from: s.startId, to: a.id, type: 'FS', lag: 0 });
    if (!a.nSucc && a.id !== s.sinkId && s.sinkId) add('open', a.id, `${a.id} ${a.name}`, `no successor → link to ${s.sinkId} ${s.byId.get(s.sinkId).name}, FS 0`, { op: 'link', from: a.id, to: s.sinkId, type: 'FS', lag: 0 });
  }
  if (on('leads') || on('lags')) for (const l of s.links) {
    const to = s.byId.get(l.to), from = s.byId.get(l.from);
    if (!to.incomplete) continue;
    const name = `${l.from} ${from.name} → ${l.to} ${to.name}`;
    if (on('leads') && l.lag < 0 && l.type === 'FS') {
      const lag = Math.max(0, from.dur + l.lag);
      add('leads', l.to, name, `FS${l.lag} → SS+${lag} (pred dur ${from.dur} − ${-l.lag})`, { op: 'relink', from: l.from, to: l.to, type: 'SS', lag });
    }
    if (on('lags') && l.lag >= 2 && (l.type === 'FS' || l.type === 'SS')) {
      const nid = freeId(project, l.to + '-L');
      add('lags', l.to, name, `${l.type}+${l.lag} → insert ${nid} Wait · ${l.lag} wd, ${l.type === 'FS' ? 'FS' : 'SS'} 0 in, FS 0 out`, { op: 'insert', from: l.from, to: l.to, type: l.type, lag: l.lag, nid });
    }
  }
  if (on('hard')) for (const a of s.acts) {
    const hard = a.cstr.filter(c => c.type in TO_SOFT);
    if (!hard.length) continue;
    const text = hard.map(c => ct(c.type) + ' ' + d(c.day)).join(' · ');
    if (!a.incomplete) { excluded.push({ id: a.id, name: a.name, text, why: 'complete · not counted' }); continue; }
    if (a.id === s.sinkId) { excluded.push({ id: a.id, name: a.name, text, why: 'kept · project finish target' }); continue; }
    for (const c of hard) {
      const soft = TO_SOFT[c.type];
      add('hard', a.id, `${a.id} ${a.name}`, `${ct(c.type)} ${d(c.day)} → ${soft ? soft + ' ' + d(c.day) : 'none · date kept as a target line'}`, { op: 'cstr', id: a.id, slot: src.get(a.id).cstr && src.get(a.id).cstr.type === c.type ? 'cstr' : 'cstr2', type: soft, day: c.day });
    }
  }
  if (on('float')) {
    const crit = s.acts.filter(a => live(a) && a.crit).sort((x, y) => x.es - y.es);
    for (const a of s.acts) {
      if (!live(a) || a.tfWd == null || a.tfWd <= floatWd || a.id === s.sinkId) continue;
      const anc = ancestors(project, a.id);
      const x = crit.find(c => c.es >= a.ef && c.id !== a.id && !anc.has(c.id)) || (s.sinkId !== a.id ? s.byId.get(s.sinkId) : null);
      if (!x) continue;
      add('float', a.id, `${a.id} ${a.name} · TF ${a.tfWd} wd`, `flag: missing successor → link to ${x.id} ${x.name}, FS 0`, { op: 'link', from: a.id, to: x.id, type: 'FS', lag: 0 });
    }
  }
  // ponytail: splits not-started work only; an in-progress split needs progress re-apportioned.
  if (on('dur')) for (const a of s.acts) {
    if (!live(a) || a.status !== 'NotStart' || !a.task || a.rem <= durWd) continue;
    const h = Math.ceil(a.dur / 2), nid = freeId(project, a.id + '-2');
    add('dur', a.id, `${a.id} ${a.name} · ${a.dur} wd`, `split → ${a.id} ${h} wd + ${nid} ${a.dur - h} wd, FS 0`, { op: 'split', id: a.id, nid, first: h });
  }
  let neg = null;
  if (on('neg')) {
    const xs = s.acts.filter(a => a.incomplete && a.tfWd != null && a.tfWd < 0);
    found.neg = xs.length;
    if (xs.length) {
      const drv = [...xs, s.byId.get(s.sinkId)].filter(Boolean).flatMap(a => a.cstr.filter(c => c.type in TO_SOFT).map(c => `${ct(c.type)} ${d(c.day)} on ${a.id} ${a.name}`));
      const min = Math.min(...xs.map(a => a.tfWd));
      neg = { ids: xs.map(a => a.id), title: `${xs.slice(0, 4).map(a => a.id).join(' · ')}${xs.length > 4 ? ' +' + (xs.length - 4) : ''} at TF ${min} wd`,
        detail: (drv.length ? 'driving constraint: ' + [...new Set(drv)].join(' · ') : project.deadlineWd != null ? 'driving: the contract finish date' : 'no hard constraint drives it') + ' · reported only, not relaxed' };
    }
  }
  return { s, props, excluded, found, neg };
}

function ancestors(p, id) {
  const preds = new Map(p.activities.map(a => [a.id, (a.preds || []).map(x => x.id)]));
  const seen = new Set(), st = [id];
  while (st.length) for (const x of preds.get(st.pop()) || []) if (!seen.has(x)) { seen.add(x); st.push(x); }
  return seen;
}

/** Apply proposals to a clone. Returns { project, log: [{ rule, id, before, after }] }. The source is untouched. */
export function applyProposals(project, props) {
  const p = cloneProject(project);
  const by = () => new Map(p.activities.map(a => [a.id, a]));
  const log = [];
  for (const pr of props) {
    const c = pr.change, m = by();
    if (c.op === 'link') { const to = m.get(c.to); if (!to || to.preds.some(x => x.id === c.from)) continue; to.preds.push({ id: c.from, type: c.type, lag: c.lag }); log.push({ pid: pr.id, rule: pr.rule, id: c.to, before: 'no link from ' + c.from, after: `${c.from} → ${c.to} ${c.type} ${c.lag}` }); }
    if (c.op === 'relink') { const x = m.get(c.to).preds.find(q => q.id === c.from); if (!x) continue; const b = `${x.type}${x.lag}`; x.type = c.type; x.lag = c.lag; log.push({ pid: pr.id, rule: pr.rule, id: c.to, before: `${c.from} ${b}`, after: `${c.from} ${c.type}+${c.lag}` }); }
    if (c.op === 'insert') {
      const to = m.get(c.to), from = m.get(c.from), x = to.preds.find(q => q.id === c.from);
      if (!x || m.has(c.nid)) continue;
      p.activities.push({ id: c.nid, name: 'Wait · ' + c.from + ' → ' + c.to, dur: c.lag, preds: [{ id: c.from, type: c.type, lag: 0 }], req: {}, cal: from.cal, wbs: to.wbs });
      x.id = c.nid; x.type = 'FS'; x.lag = 0;
      log.push({ pid: pr.id, rule: pr.rule, id: c.nid, before: `${c.from} → ${c.to} ${c.type}+${c.lag}`, after: `${c.from} → ${c.nid} (${c.lag} wd) → ${c.to}` });
    }
    if (c.op === 'cstr') { const a = m.get(c.id); const b = a[c.slot]; if (!b) continue; a[c.slot] = c.type ? { type: c.type, day: c.day } : null; log.push({ pid: pr.id, rule: pr.rule, id: c.id, before: ct(b.type) + ' day ' + b.day, after: c.type ? c.type + ' day ' + c.day : 'none (target line)' }); }
    if (c.op === 'split') {
      const a = m.get(c.id); if (!a || m.has(c.nid)) continue;
      const rest = a.dur - c.first;
      const fin = [a.cstr, a.cstr2].map(k => (k && /^F|MFO/.test(k.type) ? k : null));
      p.activities.push({ ...a, id: c.nid, name: a.name + ' (2)', dur: rest, preds: [{ id: a.id, type: 'FS', lag: 0 }], req: { ...(a.req || {}) }, cstr: fin[0], cstr2: fin[1] });
      if (fin[0]) a.cstr = null; if (fin[1]) a.cstr2 = null;
      for (const s of p.activities) if (s.id !== c.nid) for (const x of s.preds || []) if (x.id === a.id && (x.type === 'FS' || x.type === 'FF')) x.id = c.nid;
      log.push({ pid: pr.id, rule: pr.rule, id: c.id, before: `${a.id} ${a.dur} wd`, after: `${a.id} ${c.first} wd + ${c.nid} ${rest} wd` });
      a.dur = c.first;
    }
  }
  return { project: p, log };
}

/** Score a project: DCMA-14 rows + scheme composite. */
export function scoreProject(p, scheme, thresholds) {
  const s = scheduleOf(p, solveCPM(p));
  return { s, dcma: runDcma14(s, thresholds), composite: runScheme(scheme, s).composite };
}

// ponytail: per-proposal gain re-solves CPM once per proposal; capped at GAIN_CAP, above that the gain shows "—".
export const GAIN_CAP = 40;
export function gainsOf(project, props, scheme, thresholds, before) {
  if (props.length > GAIN_CAP) return {};
  return Object.fromEntries(props.map(pr => { const c = scoreProject(applyProposals(project, [pr]).project, scheme, thresholds).composite; return [pr.id, c == null || before == null ? null : c - before]; }));
}

const RANK = { pass: 0, warn: 1, fail: 2 };
/** Checks whose band gets worse between two DCMA runs. */
export const worse = (a, b) => b.rows.filter(r => { const x = a.rows.find(y => y.no === r.no); return x && r.result in RANK && x.result in RANK && RANK[r.result] > RANK[x.result] || (x && r.no === 7 && r.num > x.num); });

export const logCsv = (log, meta = {}) => ['rule,activity,before,after,by,when', ...log.map(l => [l.rule, l.id, l.before, l.after, l.by || meta.by || 'SchedMate', l.at || ''].map(v => '"' + String(v).replace(/"/g, '""') + '"').join(','))].join('\n');

/** Fingerprint of the source revision the proposals were decided on: logic, durations, progress, constraints
 * and the revision label. Decisions made on another fingerprint are stale (FNV-1a over a canonical string). */
export function sourceKey(project, rev = '') {
  const txt = rev + '|' + (project.dataDate ?? '') + '|' + project.activities.map(a => [a.id, a.dur, a.status || '', a.actStart ?? '', a.actFinish ?? '', a.remain ?? '',
    (a.preds || []).map(p => p.id + (p.type || 'FS') + (p.lag || 0)).join(','), JSON.stringify(a.cstr || null)].join(':')).join(';');
  let h = 0x811c9dc5;
  for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16);
}

// T-39-04 stored shape: a written cleanse draft keeps its proposals and change log as Projects-store records
// on the draft version, so the decisions survive a reload and travel with the version.
//   cleanse.proposal  { id (proposal id), rule, title, detail, change, gain, status: pending|accepted|rejected, at, source }
//   cleanse.log       { id (1..n), proposal, rule, act, before, after, by, at, source }
//   source = { rev, key (sourceKey fingerprint), version (source version id) }
export const CLEANSE_KINDS = { proposal: 'cleanse.proposal', log: 'cleanse.log' };
export function cleanseRecords(props, decisions, log, source) {
  const d = id => decisions[id] || {};
  return {
    proposals: props.map(p => ({ id: p.id, rule: p.rule, title: p.title, detail: p.detail, change: p.change, gain: p.gain ?? null, status: d(p.id).st || 'pending', at: d(p.id).at || '', source })),
    log: log.map((l, i) => ({ id: i + 1, proposal: l.pid, rule: l.rule, act: l.id, before: l.before, after: l.after, by: l.by || 'you', at: d(l.pid).at || '', source })),
  };
}
export function saveCleanseRecords(api, cid, recs) {
  for (const r of recs.proposals) api.saveRecord(cid, CLEANSE_KINDS.proposal, r);
  for (const r of recs.log) api.saveRecord(cid, CLEANSE_KINDS.log, r);
  return recs;
}
