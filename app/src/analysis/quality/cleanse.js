// F19 cleanse: rule-based proposals to repair a schedule's quality findings. Proposal-only:
// nothing touches the source project; accepted proposals are applied to a clone (the draft revision)
// with a change log, and DCMA-14 plus the scheme composite are re-run before and after.
import { solveCPM } from '../../engine/engine.js';
import { scheduleOf, dayFmt, HARD } from './schedule.js';
import { runDcma14 } from './dcma14.js';
import { runScheme } from './metrics.js';
import { contractMilestones } from '../forensics/windows.js';
import { findRedundant, findReverse } from './integrity.js';

export const SHORT = { SNLT: 'SOB', FNLT: 'FOB' };
const ct = t => SHORT[t] || t;
export const LAG_WD = 5; // PRD US-CL01: a lag over 5 working days becomes an explicit activity
export const CAND_N = 5; // candidate links offered per open end
export const RULES = [
  { key: 'open', name: 'Open ends', desc: 'no predecessor or successor → candidate links to choose from · project start and finish excluded' },
  { key: 'leads', name: 'Leads FS−n', desc: '→ SS+(pred dur − n) · never an equal lag' },
  { key: 'lags', name: 'Lags', desc: 'lag > 5 wd → an explicit activity' },
  { key: 'hard', name: 'Hard → soft constraints', desc: 'MSO → SNET · MFO → FNET · contract milestones and project finish kept' },
  { key: 'float', name: 'High float', desc: 'TF > 44 wd → flag missing successor · LOE candidates tagged' },
  { key: 'dur', name: 'High duration', desc: 'rem dur > 44 wd → propose a split (point and part names editable)' },
  { key: 'redundant', name: 'Redundant relationships', desc: 'a link already implied by a chain of FS links → remove it' },
  { key: 'reverse', name: 'Reverse logic', desc: 'actual dates oppose a link → choose: overlap type (SS) or flip the link' },
  { key: 'neg', name: 'Negative float', desc: 'driving constraints listed · never relaxed automatically', report: true },
];
const TAG = { open: 'open end', leads: 'lead', lags: 'lag', hard: 'constraint', float: 'high float', dur: 'duration', redundant: 'redundant', reverse: 'reverse' };
// PRD rule 4: only the two mandatory constraints are converted. The rest is an option (hardAll), off by default.
const TO_SOFT_PRD = { MSO: 'SNET', MFO: 'FNET' };
const TO_SOFT_ALL = { SO: 'SNET', MSO: 'SNET', FO: 'FNET', MFO: 'FNET', SNLT: null, FNLT: null };
export const LOE_RE = /\b(support|supervis\w*|manage\w*|management|admin\w*|monitor\w*|maintain\w*|maintenance|security|coordinat\w*|oversight|overhead|site (?:office|facilit\w*)|temporary|general conditions|mobili[sz]ation)\b/i;
export const DEFAULT_SPLIT_NAMES = ['fab', 'install'];

// Clone deep enough that applying proposals never reaches the source (calendars are shared, read-only).
export function cloneProject(p) {
  return { ...p, activities: p.activities.map(a => ({ ...a, preds: (a.preds || []).map(x => ({ ...x })), req: { ...(a.req || {}) }, cstr: a.cstr ? { ...a.cstr } : a.cstr, cstr2: a.cstr2 ? { ...a.cstr2 } : a.cstr2 })) };
}
const freeId = (p, base) => { const ids = new Set(p.activities.map(a => a.id)); let id = base, n = 2; while (ids.has(id)) id = base + n++; return id; };

/** Ids of contractual milestones: the EoT register's activities, milestones flagged in the Data tab, and any activity
 * carrying the `contract` flag. Their constraints are never touched by the cleanse. */
export function contractIdsOf(register, project) {
  const ids = new Set();
  try { for (const ms of contractMilestones(register, project)) if (ms && ms.act) ids.add(ms.act); } catch { /* unreadable register: the flags below still apply */ }
  for (const a of (project && project.activities) || []) if (a.contract) ids.add(a.id);
  return ids;
}

const reach = (map, id) => { const seen = new Set(), st = [id]; while (st.length) for (const x of map.get(st.pop()) || []) if (!seen.has(x)) { seen.add(x); st.push(x); } return seen; };
const graphOf = p => ({ preds: new Map(p.activities.map(a => [a.id, (a.preds || []).map(x => x.id)])), succs: (() => { const m = new Map(p.activities.map(a => [a.id, []])); for (const a of p.activities) for (const x of a.preds || []) if (m.has(x.id)) m.get(x.id).push(a.id); return m; })() });
function ancestors(p, id, g = graphOf(p)) { return reach(g.preds, id); }

// How close a candidate is to an activity: working-grid days between the dates, plus a penalty off its WBS branch.
const wbsPenalty = (a, c) => (a.wbs && a.wbs === c.wbs ? 0 : a.wbs1 !== '—' && a.wbs1 === c.wbs1 ? 3 : 10);
const rank = (xs, n, keep) => { const out = xs.sort((x, y) => x.score - y.score || (x.c.id < y.c.id ? -1 : 1)).slice(0, n); if (keep && !out.some(o => o.c.id === keep.c.id)) { out.pop(); out.push(keep); } return out; };

/** Proposals for a solved project. opts: { rules: Set of rule keys, startDate, floatWd, durWd, lagWd, hardAll, contractIds }. */
export function proposeCleanse(project, cpm, { rules, startDate, floatWd = 44, durWd = 44, lagWd = LAG_WD, hardAll = false, contractIds = null, candN = CAND_N } = {}) {
  const on = k => !rules || rules.has(k);
  const s = scheduleOf(project, cpm);
  const d = v => dayFmt(startDate, v, true);
  const src = new Map(project.activities.map(a => [a.id, a]));
  const found = Object.fromEntries(RULES.map(r => [r.key, 0]));
  const props = [], excluded = [];
  const toSoft = hardAll ? TO_SOFT_ALL : TO_SOFT_PRD;
  const contract = new Set([...(contractIds || []), ...project.activities.filter(a => a.contract).map(a => a.id)]);
  const add = (rule, id, title, detail, change, extra = {}) => { found[rule]++; props.push({ id: extra.pid || rule + ':' + id + ':' + JSON.stringify(change), rule, tag: extra.tag || TAG[rule], title, detail, change, ...(extra.candidates ? { candidates: extra.candidates, lead: extra.lead || '' } : {}), ...(extra.loe ? { loe: true } : {}) }); };
  const live = a => a.incomplete && !a.loe;
  const g = graphOf(project);
  const succOf = new Map(), predOf = new Map();
  for (const l of s.links) { (succOf.get(l.from) || succOf.set(l.from, new Set()).get(l.from)).add(l.to); (predOf.get(l.to) || predOf.set(l.to, new Set()).get(l.to)).add(l.from); }
  const gap = (x, y) => (x == null || y == null ? 0 : Math.max(0, y - x));

  // candidate successors of a (start at or after a's finish, not already linked, never an ancestor: loop-safe)
  const succCands = a => {
    const anc = ancestors(project, a.id, g), have = succOf.get(a.id) || new Set();
    const ok = c => c.id !== a.id && live(c) && !anc.has(c.id) && !have.has(c.id);
    const list = s.acts.filter(c => ok(c) && c.id !== s.sinkId && c.es != null && a.ef != null && c.es >= a.ef).map(c => ({ c, score: gap(a.ef, c.es) + wbsPenalty(a, c) }));
    const sink = s.sinkId && s.sinkId !== a.id ? s.byId.get(s.sinkId) : null;
    const keep = sink && ok(sink) ? { c: sink, score: 1e9 } : null;
    return rank(list, keep ? candN - 1 : candN, null).concat(keep ? [keep] : []).map(({ c }) => ({ id: c.id, name: c.name, why: (c.es != null && a.ef != null ? 'starts ' + gap(a.ef, c.es) + ' d after' : '') + (a.wbs && a.wbs === c.wbs ? ' · same WBS' : ''), change: { op: 'link', from: a.id, to: c.id, type: 'FS', lag: 0 }, detail: `link to ${c.id} ${c.name}, FS 0` }));
  };
  // candidate predecessors of a (finish at or before a's start, not already linked, never a descendant)
  const predCands = a => {
    const desc = reach(g.succs, a.id), have = predOf.get(a.id) || new Set();
    const ok = c => c.id !== a.id && live(c) && !desc.has(c.id) && !have.has(c.id);
    const list = s.acts.filter(c => ok(c) && c.id !== s.startId && c.ef != null && a.es != null && c.ef <= a.es).map(c => ({ c, score: gap(c.ef, a.es) + wbsPenalty(a, c) }));
    const st0 = s.startId && s.startId !== a.id ? s.byId.get(s.startId) : null;
    const keep = st0 && ok(st0) ? { c: st0, score: 1e9 } : null;
    return rank(list, keep ? candN - 1 : candN, null).concat(keep ? [keep] : []).map(({ c }) => ({ id: c.id, name: c.name, why: (c.ef != null && a.es != null ? 'finishes ' + gap(c.ef, a.es) + ' d before' : '') + (a.wbs && a.wbs === c.wbs ? ' · same WBS' : ''), change: { op: 'link', from: c.id, to: a.id, type: 'FS', lag: 0 }, detail: `link from ${c.id} ${c.name}, FS 0` }));
  };

  if (on('open')) for (const a of s.acts) {
    if (!live(a) || !a.openEnd) continue;
    if (!a.nPred && a.id !== s.startId && s.startId) {
      const cs = predCands(a);
      if (cs.length) add('open', a.id, `${a.id} ${a.name}`, `no predecessor → ${cs[0].detail}${cs.length > 1 ? ` · ${cs.length} candidates, choose one` : ''}`, cs[0].change, { pid: 'open:' + a.id + ':pred', candidates: cs, lead: 'no predecessor → ' });
    }
    if (!a.nSucc && a.id !== s.sinkId && s.sinkId) {
      const cs = succCands(a);
      if (cs.length) add('open', a.id, `${a.id} ${a.name}`, `no successor → ${cs[0].detail}${cs.length > 1 ? ` · ${cs.length} candidates, choose one` : ''}`, cs[0].change, { pid: 'open:' + a.id + ':succ', candidates: cs, lead: 'no successor → ' });
    }
  }
  if (on('leads') || on('lags')) for (const l of s.links) {
    const to = s.byId.get(l.to), from = s.byId.get(l.from);
    if (!to.incomplete) continue;
    const name = `${l.from} ${from.name} → ${l.to} ${to.name}`;
    if (on('leads') && l.lag < 0 && l.type === 'FS') {
      const lag = Math.max(0, from.dur + l.lag);
      add('leads', l.to, name, `FS${l.lag} → SS+${lag} (pred dur ${from.dur} − ${-l.lag})`, { op: 'relink', from: l.from, to: l.to, type: 'SS', lag });
    }
    if (on('lags') && l.lag > lagWd && (l.type === 'FS' || l.type === 'SS')) {
      const nid = freeId(project, l.to + '-L');
      add('lags', l.to, name, `${l.type}+${l.lag} → insert ${nid} Wait · ${l.lag} wd, ${l.type === 'FS' ? 'FS' : 'SS'} 0 in, FS 0 out`, { op: 'insert', from: l.from, to: l.to, type: l.type, lag: l.lag, nid });
    }
  }
  if (on('hard')) for (const a of s.acts) {
    const hard = a.cstr.filter(c => c.type in toSoft);
    if (!hard.length) continue;
    const text = hard.map(c => ct(c.type) + ' ' + d(c.day)).join(' · ');
    if (!a.incomplete) { excluded.push({ id: a.id, name: a.name, text, why: 'complete · not counted' }); continue; }
    if (contract.has(a.id)) { excluded.push({ id: a.id, name: a.name, text, why: 'kept · contract milestone', contract: true }); continue; }
    if (a.id === s.sinkId) { excluded.push({ id: a.id, name: a.name, text, why: 'kept · project finish target' }); continue; }
    for (const c of hard) {
      const soft = toSoft[c.type];
      add('hard', a.id, `${a.id} ${a.name}`, `${ct(c.type)} ${d(c.day)} → ${soft ? soft + ' ' + d(c.day) : 'none · date kept as a target line'}`, { op: 'cstr', id: a.id, slot: src.get(a.id).cstr && src.get(a.id).cstr.type === c.type ? 'cstr' : 'cstr2', type: soft, day: c.day });
    }
  }
  if (on('float')) {
    const crit = s.acts.filter(a => live(a) && a.crit).sort((x, y) => x.es - y.es);
    for (const a of s.acts) {
      if (!live(a) || a.tfWd == null || a.tfWd <= floatWd || a.id === s.sinkId) continue;
      const anc = ancestors(project, a.id, g);
      const x = crit.find(c => c.es >= a.ef && c.id !== a.id && !anc.has(c.id)) || (s.sinkId !== a.id ? s.byId.get(s.sinkId) : null);
      if (!x) continue;
      const first = { id: x.id, name: x.name, why: 'driving path', change: { op: 'link', from: a.id, to: x.id, type: 'FS', lag: 0 }, detail: `link to ${x.id} ${x.name}, FS 0` };
      const cs = [first, ...succCands(a).filter(c => c.id !== x.id)].slice(0, candN);
      // LOE candidate: supervision-type work with no resources (or one spanning most of the job) belongs on a level-of-effort type
      const span = s.makespan != null ? s.makespan : 0;
      const loe = a.task && !a.hasRes && (LOE_RE.test(a.name) || (span > 0 && a.dur >= 0.6 * span));
      add('float', a.id, `${a.id} ${a.name} · TF ${a.tfWd} wd`, `flag: ${loe ? 'LOE candidate (no resources, support-type work) · set its type to LOE in Data, or ' : 'missing successor → '}${first.detail}${cs.length > 1 ? ` · ${cs.length} candidates` : ''}`, first.change, { candidates: cs, lead: `flag: ${loe ? 'LOE candidate (no resources, support-type work) · set its type to LOE in Data, or ' : 'missing successor → '}`, loe, tag: loe ? 'LOE candidate' : undefined });
    }
  }
  // ponytail: splits not-started work only; an in-progress split needs progress re-apportioned.
  if (on('dur')) for (const a of s.acts) {
    if (!live(a) || a.status !== 'NotStart' || !a.task || a.rem <= durWd || a.dur < 2) continue;
    const h = Math.ceil(a.dur / 2), nid = freeId(project, a.id + '-2');
    const [na, nb] = DEFAULT_SPLIT_NAMES;
    add('dur', a.id, `${a.id} ${a.name} · ${a.dur} wd`, splitDetail(a.id, nid, h, a.dur, na, nb), { op: 'split', id: a.id, nid, first: h, dur: a.dur, nameA: `${a.name} · ${na}`, nameB: `${a.name} · ${nb}`, short: [na, nb] });
  }
  // redundant: the Validation tab's own detector (an FS-0 link already reached through another FS-0 path of 2+ links); the proposal removes it
  if (on('redundant')) for (const r of findRedundant(project)) {
    const a = s.byId.get(r.from), b = s.byId.get(r.to);
    if (!a || !b || !b.incomplete) continue;
    add('redundant', b.id, `${a.id} ${a.name} → ${b.id} ${b.name}`, `FS 0 already implied via ${r.via.join(' → ')} · remove the link`, { op: 'unlink', from: a.id, to: b.id, type: 'FS', lag: 0 });
  }
  // reverse: the Validation tab's detector (the successor's actual dates violate the link type). The planner chooses the repair:
  // keep the direction with an overlap type, or flip the link when the as-built order is the other way round.
  if (on('reverse')) for (const r of findReverse(project)) {
    const a = s.byId.get(r.from), b = s.byId.get(r.to);
    if (!a || !b || (r.type !== 'FS' && r.type !== 'SS' && r.type !== 'FF')) continue;
    const l = s.links.find(x => x.from === r.from && x.to === r.to && x.type === r.type);
    if (!l) continue;
    // the flipped link b → a closes a loop when a is already an ancestor of b through another predecessor
    const safe = !(g.preds.get(r.to) || []).some(y => y !== r.from && reach(g.preds, y).has(r.from)) && !(g.preds.get(r.from) || []).includes(r.to);
    const cs = [];
    const pa = project.activities.find(x => x.id === r.from);
    const flipOk = safe && (r.type !== 'FS' || (pa.actStart == null || (src.get(r.to).actFinish != null && src.get(r.to).actFinish <= pa.actStart)));
    if (r.type === 'FS') cs.push({ id: 'ss', name: 'keep the direction, SS+0', why: 'overlap as built', detail: `${r.from} → ${r.to} FS → SS+0 (${r.to} started before ${r.from} finished)`, change: { op: 'relink', from: r.from, to: r.to, type: 'SS', lag: 0 } });
    if (safe) cs.push({ id: 'flip', name: `flip to ${r.to} → ${r.from}`, why: 'as-built order', detail: `flip ${r.from} → ${r.to} ${r.type} to ${r.to} → ${r.from} ${r.type} 0`, change: { op: 'flip', from: r.from, to: r.to, type: r.type, lag: l.lag, newType: r.type } });
    if (!cs.length) continue;
    if (flipOk && cs.length > 1) cs.reverse();
    add('reverse', r.to, `${a.id} ${a.name} → ${b.id} ${b.name}`, `${r.note} · ${cs[0].detail}${cs.length > 1 ? ' · 2 repairs, choose one' : ''}`, cs[0].change, { pid: 'reverse:' + r.from + ':' + r.to + ':' + r.type, candidates: cs, lead: r.note + ' · ' });
  }
  let neg = null;
  if (on('neg')) {
    const xs = s.acts.filter(a => a.incomplete && a.tfWd != null && a.tfWd < 0);
    found.neg = xs.length;
    if (xs.length) {
      const drv = [...xs, s.byId.get(s.sinkId)].filter(Boolean).flatMap(a => a.cstr.filter(c => HARD.has(c.type)).map(c => `${ct(c.type)} ${d(c.day)} on ${a.id} ${a.name}`));
      const min = Math.min(...xs.map(a => a.tfWd));
      neg = { ids: xs.map(a => a.id), title: `${xs.slice(0, 4).map(a => a.id).join(' · ')}${xs.length > 4 ? ' +' + (xs.length - 4) : ''} at TF ${min} wd`,
        detail: (drv.length ? 'driving constraint: ' + [...new Set(drv)].join(' · ') : project.deadlineWd != null ? 'driving: the contract finish date' : 'no hard constraint drives it') + ' · reported only, not relaxed' };
    }
  }
  return { s, props, excluded, found, neg, opts: { lagWd, hardAll, floatWd, durWd } };
}

const splitDetail = (id, nid, first, dur, na, nb) => `split → ${id} (${na}) ${first} wd + ${nid} (${nb}) ${dur - first} wd, FS 0`;

/** The planner's edits to a proposal before accepting: { pick } chooses one candidate of a choose-one group; for a split
 * { first, nameA, nameB } set the split point (clamped to 1…dur−1) and the two part names. → the proposal as it will be applied. */
export function resolveProposal(p, tw) {
  if (!tw) return p;
  if (p.candidates && tw.pick) { const c = p.candidates.find(x => x.id === tw.pick); if (c) return { ...p, change: c.change, detail: (p.lead || '') + c.detail, pick: c.id }; }
  const c = p.change;
  if (c.op === 'split') {
    const first = Math.min(c.dur - 1, Math.max(1, Number.isFinite(+tw.first) && tw.first !== '' && tw.first != null ? Math.round(+tw.first) : c.first));
    const clean = (v, dflt) => { const t = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 80); return t || dflt; };
    const nameA = clean(tw.nameA, c.nameA), nameB = clean(tw.nameB, c.nameB);
    return { ...p, change: { ...c, first, nameA, nameB }, detail: splitDetail(c.id, c.nid, first, c.dur, nameA, nameB) };
  }
  return p;
}
export const resolveAll = (props, tweaks = {}) => props.map(p => resolveProposal(p, tweaks[p.id]));

/** Apply proposals to a clone. Returns { project, log: [{ pid, rule, id, before, after }], skipped: [pid] }. The source is untouched.
 * A proposal that no longer applies (its link is gone, or it would close a logic loop) is skipped and named, never forced. */
export function applyProposals(project, props) {
  const p = cloneProject(project);
  const by = () => new Map(p.activities.map(a => [a.id, a]));
  const log = [], skipped = [];
  const loops = (from, to) => ancestors(p, from).has(to) || from === to; // from → to closes a loop when `to` already leads to `from`
  for (const pr of props) {
    const c = pr.change, m = by(), n0 = log.length;
    if (c.op === 'link') { const to = m.get(c.to); if (!to || !m.get(c.from) || to.preds.some(x => x.id === c.from) || loops(c.from, c.to)) { skipped.push(pr.id); continue; } to.preds.push({ id: c.from, type: c.type, lag: c.lag }); log.push({ pid: pr.id, rule: pr.rule, id: c.to, before: 'no link from ' + c.from, after: `${c.from} → ${c.to} ${c.type} ${c.lag}` }); }
    if (c.op === 'relink') { const x = m.get(c.to).preds.find(q => q.id === c.from); if (!x) { skipped.push(pr.id); continue; } const b = `${x.type}${x.lag}`; x.type = c.type; x.lag = c.lag; log.push({ pid: pr.id, rule: pr.rule, id: c.to, before: `${c.from} ${b}`, after: `${c.from} ${c.type}+${c.lag}` }); }
    if (c.op === 'insert') {
      const to = m.get(c.to), from = m.get(c.from), x = to && to.preds.find(q => q.id === c.from);
      if (!x || m.has(c.nid)) { skipped.push(pr.id); continue; }
      p.activities.push({ id: c.nid, name: 'Wait · ' + c.from + ' → ' + c.to, dur: c.lag, preds: [{ id: c.from, type: c.type, lag: 0 }], req: {}, cal: from.cal, wbs: to.wbs });
      x.id = c.nid; x.type = 'FS'; x.lag = 0;
      log.push({ pid: pr.id, rule: pr.rule, id: c.nid, before: `${c.from} → ${c.to} ${c.type}+${c.lag}`, after: `${c.from} → ${c.nid} (${c.lag} wd) → ${c.to}` });
    }
    if (c.op === 'cstr') { const a = m.get(c.id); const b = a && a[c.slot]; if (!b) { skipped.push(pr.id); continue; } a[c.slot] = c.type ? { type: c.type, day: c.day } : null; log.push({ pid: pr.id, rule: pr.rule, id: c.id, before: ct(b.type) + ' day ' + b.day, after: c.type ? c.type + ' day ' + c.day : 'none (target line)' }); }
    if (c.op === 'split') {
      const a = m.get(c.id); if (!a || m.has(c.nid) || !(c.first >= 1 && c.first < a.dur)) { skipped.push(pr.id); continue; }
      const rest = a.dur - c.first, nameA = c.nameA || a.name, nameB = c.nameB || a.name + ' (2)';
      const fin = [a.cstr, a.cstr2].map(k => (k && /^F|MFO/.test(k.type) ? k : null));
      p.activities.push({ ...a, id: c.nid, name: nameB, dur: rest, preds: [{ id: a.id, type: 'FS', lag: 0 }], req: { ...(a.req || {}) }, cstr: fin[0], cstr2: fin[1] });
      if (fin[0]) a.cstr = null; if (fin[1]) a.cstr2 = null;
      for (const s of p.activities) if (s.id !== c.nid) for (const x of s.preds || []) if (x.id === a.id && (x.type === 'FS' || x.type === 'FF')) x.id = c.nid;
      log.push({ pid: pr.id, rule: pr.rule, id: c.id, before: `${a.id} ${a.dur} wd`, after: `${a.id} (${nameA}) ${c.first} wd + ${c.nid} (${nameB}) ${rest} wd` });
      a.dur = c.first; a.name = nameA;
    }
    if (c.op === 'unlink') {
      const to = m.get(c.to), i = to ? to.preds.findIndex(x => x.id === c.from && (x.type || 'FS') === c.type && (x.lag || 0) === c.lag) : -1;
      if (i < 0) { skipped.push(pr.id); continue; }
      to.preds.splice(i, 1);
      log.push({ pid: pr.id, rule: pr.rule, id: c.to, before: `${c.from} → ${c.to} ${c.type}${c.lag ? (c.lag > 0 ? '+' : '') + c.lag : ''}`, after: 'link removed (implied by a chain of FS links)' });
    }
    if (c.op === 'flip') {
      const to = m.get(c.to), from = m.get(c.from), i = to ? to.preds.findIndex(x => x.id === c.from && (x.type || 'FS') === c.type) : -1;
      if (i < 0 || !from || from.preds.some(x => x.id === c.to)) { skipped.push(pr.id); continue; }
      to.preds.splice(i, 1);
      if (loops(c.to, c.from)) { to.preds.splice(i, 0, { id: c.from, type: c.type, lag: c.lag }); skipped.push(pr.id); continue; }
      from.preds.push({ id: c.to, type: c.newType || 'FS', lag: 0 });
      log.push({ pid: pr.id, rule: pr.rule, id: c.from, before: `${c.from} → ${c.to} ${c.type}`, after: `${c.to} → ${c.from} ${c.newType || 'FS'} 0` });
    }
    if (log.length === n0 && !skipped.includes(pr.id)) skipped.push(pr.id);
  }
  return { project: p, log, skipped };
}

/** Score a project: DCMA-14 rows + scheme composite. */
export function scoreProject(p, scheme, thresholds) {
  const s = scheduleOf(p, solveCPM(p));
  return { s, dcma: runDcma14(s, thresholds), composite: runScheme(scheme, s).composite };
}

// Per-proposal gain re-solves CPM once per proposal. gainsOf scores the first GAIN_CAP proposals not yet cached (what the screen
// shows on its first paint); gainsBatch scores the rest in chunks that yield to the event loop, so a long list fills in
// without freezing the page. A gain is cached per proposal id + change, so choosing another candidate re-scores only that row.
export const GAIN_CAP = 40;
export const gainKey = pr => pr.id + '|' + JSON.stringify(pr.change);
const gainOne = (project, pr, scheme, thresholds, before) => { const c = scoreProject(applyProposals(project, [pr]).project, scheme, thresholds).composite; return c == null || before == null ? null : c - before; };
export function gainsOf(project, props, scheme, thresholds, before, { limit = GAIN_CAP, cache = new Map() } = {}) {
  let n = 0;
  for (const pr of props) { if (cache.has(gainKey(pr))) continue; if (n++ >= limit) break; cache.set(gainKey(pr), gainOne(project, pr, scheme, thresholds, before)); }
  return Object.fromEntries(props.filter(pr => cache.has(gainKey(pr))).map(pr => [pr.id, cache.get(gainKey(pr))]));
}
export async function gainsBatch(project, props, scheme, thresholds, before, { cache, chunk = 10, onChunk = () => {}, cancelled = () => false } = {}) {
  const todo = props.filter(pr => !cache.has(gainKey(pr)));
  for (let i = 0; i < todo.length; i += chunk) {
    await new Promise(r => setTimeout(r, 0));
    if (cancelled()) return false;
    for (const pr of todo.slice(i, i + chunk)) cache.set(gainKey(pr), gainOne(project, pr, scheme, thresholds, before));
    onChunk();
  }
  return true;
}

const RANK = { pass: 0, warn: 1, fail: 2 };
/** Checks whose band gets worse between two DCMA runs. */
export const worse = (a, b) => b.rows.filter(r => { const x = a.rows.find(y => y.no === r.no); return x && r.result in RANK && x.result in RANK && RANK[r.result] > RANK[x.result] || (x && r.no === 7 && r.num > x.num); });

export const LOCAL_USER = 'local user';
/** Who accepted: the signed-in account's name (else email, else id); with no account, the labelled local user. */
export const identityOf = account => { const u = account && account.state === 'signed-in' && account.me && account.me.user; return (u && (u.name || u.email || (u.id != null ? String(u.id) : ''))) || LOCAL_USER; };
/** ISO 8601 timestamp with the year (UTC), the form the change log stores and exports. */
export const stamp = (d = new Date()) => d.toISOString();
/** Screen form of a stamp (dd/mm/yyyy hh:mm local); anything that is not an ISO stamp is shown as typed. */
export function fmtStamp(iso) {
  if (!/^\d{4}-\d\d-\d\dT/.test(String(iso || ''))) return iso || '';
  const d = new Date(iso), p = n => String(n).padStart(2, '0');
  return Number.isNaN(d.getTime()) ? iso : p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
/** The optional label of the new revision (e.g. REV08C): trimmed, one line, at most 40 characters; blank → null (the store names it). */
export const revisionLabel = text => { const t = String(text == null ? '' : text).replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40); return t || null; };

/** Change-log CSV: rule, activity, before and after in separate columns, who accepted it and when (ISO 8601). */
export const logCsv = (log, meta = {}) => ['rule,activity,before,after,accepted_by,when', ...log.map(l => [l.ruleName || l.rule, l.id, l.before ?? '', l.after ?? '', l.by || meta.by || LOCAL_USER, l.at || ''].map(v => '"' + String(v).replace(/"/g, '""') + '"').join(','))].join('\n');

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
//   cleanse.proposal  { id (proposal id), rule, title, detail, change, pick?, gain, status: pending|accepted|rejected, at (ISO), by?, source }
//   cleanse.log       { id (1..n), proposal, rule, act, before, after, by (accepted by), at (ISO), source }
//   source = { rev, key (sourceKey fingerprint), version (source version id) }
export const CLEANSE_KINDS = { proposal: 'cleanse.proposal', log: 'cleanse.log' };
export function cleanseRecords(props, decisions, log, source) {
  const d = id => decisions[id] || {};
  return {
    proposals: props.map(p => ({ id: p.id, rule: p.rule, title: p.title, detail: p.detail, change: p.change, ...(p.pick ? { pick: p.pick } : {}), gain: p.gain ?? null, status: d(p.id).st || 'pending', at: d(p.id).at || '', ...(d(p.id).by ? { by: d(p.id).by } : {}), source })),
    log: log.map((l, i) => ({ id: i + 1, proposal: l.pid, rule: l.rule, act: l.id, before: l.before, after: l.after, by: d(l.pid).by || l.by || LOCAL_USER, at: d(l.pid).at || '', source })),
  };
}
export function saveCleanseRecords(api, cid, recs) {
  for (const r of recs.proposals) api.saveRecord(cid, CLEANSE_KINDS.proposal, r);
  for (const r of recs.log) api.saveRecord(cid, CLEANSE_KINDS.log, r);
  return recs;
}
