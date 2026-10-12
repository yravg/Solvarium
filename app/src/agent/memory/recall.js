// Agent memory, retrieval: an inverted token index over the records plus a class-similarity weighting. No network, no embeddings.
// A record here is the stored shape made by store.js (c class, q request, sc scope, ed edit {op, v, s, m}, kb / ka KPIs, u unit, out outcome, src source, t time, lid, why).
//   derive(r)                       the fields the queries read: tokens, gain, weight, class key, edit key
//   createIndex()                   { rebuild(list), add(r), recall(cls, tokens, k, o), best(cls, k, o) }
//   view(r) / memoryLine / memoryRefs / applyRerank   what the agent shows, and the seam where Jev `score` answers can rerank
import { tokenize, classSim, classKey, gainOf, OUTCOME_W, SEED_W } from './similarity.js';

const DAY = 86400000;
const MIN_CLASS = 0.2;      // below this a record is a different kind of project: not recalled
const MIN_BEST_CLASS = 0.5; // best results come from similar projects only
const GAIN_SCALE = 6;       // a 10 % better finish lifts a recall score by 60 %
const OP_MULT = 1.5;        // the op token counts more than a scope word

/** recency 1 at once, half after a year, never below 0.3; a seed has no time and does not age */
const recency = (t, now) => (t == null ? 1 : Math.max(0.3, 0.5 ** (Math.max(0, now - t) / (365 * DAY))));
/** how long a record is worth keeping (store.js evicts the lowest first) */
export const keepScore = (r, now) => r.w * (1 + Math.max(0, r.g || 0)) * recency(r.t, now);

/** the derived fields, set on a record when it is created, loaded or its outcome changes */
export function derive(r) {
  r.tk = tokenize([r.q, ...r.sc, r.ed.s].join(' '));
  r.tk.push('op:' + r.ed.op);
  r.g = gainOf(r.kb, r.ka);
  r.w = r.src === 'seed' ? SEED_W : OUTCOME_W[r.out];
  r.ck = classKey(r.c);
  r.ek = r.ed.op + '|' + r.ed.v + '|' + tokenize(r.ed.s).join(',');
  return r;
}

const r6 = (x) => Math.round(x * 1e6) / 1e6;
/** a record as the agent sees it */
export function view(r) {
  const fin = r.kb && r.ka && Number.isFinite(r.kb.finish) && Number.isFinite(r.ka.finish) ? { before: r.kb.finish, after: r.ka.finish, unit: r.u } : null;
  return {
    id: r.id, outcome: r.out, source: r.src, request: r.q, scope: r.sc, edit: { op: r.ed.op, value: r.ed.v, scope: r.ed.s, summary: r.ed.m },
    cls: r.c, gain: r.g, finish: fin, kpi: { before: r.kb, after: r.ka }, why: r.why || '', lid: r.lid || null, t: r.t,
  };
}

// top-k that keeps one item per key; best first, ties by id (deterministic)
const before = (a, b) => a.s > b.s || (a.s === b.s && a.r.id < b.r.id);
function offer(top, k, item) {
  if (top.length >= k && !before(item, top[top.length - 1])) return;
  const j = top.findIndex(t => t.key === item.key);
  if (j >= 0) { if (!before(item, top[j])) return; top.splice(j, 1); }
  let p = top.length; while (p > 0 && before(item, top[p - 1])) p--;
  top.splice(p, 0, item);
  if (top.length > k) top.pop();
}

const qualifies = (r) => r.out === 'accepted' && r.g > 0;
const byGain = (a, b) => b.g - a.g || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function createIndex() {
  // recs = every record (seeds first); post = token -> records; pos = the records best() can return, largest gain first;
  // classes = one entry per distinct class key, so a query computes classSim once per class, not once per record
  let recs = [], post = new Map(), pos = [], classes = new Map(), clsList = [], scratch = new Float64Array(0), touched = new Int32Array(0);
  const grow = () => { if (scratch.length < recs.length) { scratch = new Float64Array(recs.length + 256); touched = new Int32Array(recs.length + 256); } };
  const link = (r) => {
    for (const t of r.tk) { const l = post.get(t); if (l) l.push(r); else post.set(t, [r]); }
    let ci = classes.get(r.ck);
    if (ci === undefined) { ci = clsList.length; classes.set(r.ck, ci); clsList.push(r.c); }
    r.ci = ci;
  };
  const insertPos = (r) => { let lo = 0, hi = pos.length; while (lo < hi) { const m = (lo + hi) >> 1; if (byGain(pos[m], r) < 0) lo = m + 1; else hi = m; } pos.splice(lo, 0, r); };
  return {
    rebuild(list) { recs = list; post = new Map(); classes = new Map(); clsList = []; recs.forEach((r, i) => { r.i = i; link(r); }); pos = recs.filter(qualifies).sort(byGain); grow(); },
    add(r) { r.i = recs.length; recs.push(r); link(r); if (qualifies(r)) insertPos(r); grow(); },
    /** a record's outcome changed (tokens and class did not) */
    touch(r) { const j = pos.indexOf(r); if (j >= 0) pos.splice(j, 1); if (qualifies(r)) insertPos(r); },
    /** tokens: query tokens (the op as 'op:<op>'); returns [{r, s}] best first */
    recall(cls, tokens, k, { now, exclude } = {}) {
      const N = recs.length, lists = [];
      let den = 0;
      for (const t of new Set(tokens)) {
        const l = post.get(t);
        if (!l || (N > 50 && l.length > 0.6 * N)) continue; // unseen, or in nearly every record: says nothing
        const w = Math.log(1 + N / l.length) * (t.startsWith('op:') ? OP_MULT : 1);
        lists.push([l, w]); den += w;
      }
      if (!den) return [];
      let nt = 0;
      for (const [l, w] of lists) for (const r of l) { if (scratch[r.i] === 0) touched[nt++] = r.i; scratch[r.i] += w; }
      const sims = new Float64Array(clsList.length).fill(-1), top = [], skip = exclude && exclude.length ? new Set(exclude) : null;
      for (let n = 0; n < nt; n++) {
        const i = touched[n], r = recs[i], cover = scratch[i] / den; scratch[i] = 0;
        let cs = sims[r.ci]; if (cs < 0) cs = sims[r.ci] = classSim(cls, r.c);
        if (cs < MIN_CLASS || (skip && r.lid && skip.has(r.lid))) continue;
        const s = cs * (0.15 + 0.85 * cover) * r.w * recency(r.t, now) * (1 + Math.min(1, Math.max(0, r.g || 0) * GAIN_SCALE));
        if (top.length >= k && s < top[top.length - 1].s) continue;
        offer(top, k, { r, s, key: r.ek + r.ck + r.out });
      }
      return top;
    },
    /**
     * accepted / seed edits with a positive gain on similar projects; op filters. `pos` runs from the largest gain down and a score
     * never exceeds the gain (class similarity, weight and recency are all <= 1), so the scan stops once k results beat the next gain.
     */
    best(cls, k, { now, op } = {}) {
      const sims = new Float64Array(clsList.length).fill(-1), top = [];
      for (const r of pos) {
        if (top.length >= k && r.g < top[top.length - 1].s) break;
        if (op && r.ed.op !== op) continue;
        let cs = sims[r.ci]; if (cs < 0) cs = sims[r.ci] = classSim(cls, r.c);
        if (cs < MIN_BEST_CLASS) continue;
        const s = cs * r.w * recency(r.t, now) * r.g;
        if (top.length >= k && s < top[top.length - 1].s) continue;
        offer(top, k, { r, s, key: r.ek });
      }
      return top;
    },
  };
}

export const withScore = (x) => ({ ...view(x.r), score: r6(x.s) });

// ---------------------------------------------------------------- what the agent shows
const ENG = { airl: 'AIRL', spider: 'Spider RSC', none: 'CPM', any: '' };
const pct = (g) => (g > 0 ? '−' : '+') + Math.abs(Math.round(g * 1000) / 10) + ' %'; // a positive gain shortens: shown as a minus
/** One line for the model brief and the Copy prompt: where it was learned, what was done, what it did to the finish. */
export function memoryLine(h) {
  const where = [ENG[h.cls.eng], h.cls.type + (h.cls.size === 'any' ? '' : '/' + h.cls.size)].filter(Boolean).join(' ');
  const what = h.request || h.edit.summary || h.edit.op;
  const f = h.finish && h.finish.unit !== 'idx' ? `finish ${h.finish.before}${h.finish.unit} → ${h.finish.after}${h.finish.unit} (${pct(h.gain)})` : h.gain != null ? `typically ${pct(h.gain)} on the finish` : '';
  const tag = h.source === 'seed' ? ' [best practice]' : h.outcome !== 'accepted' ? ` [${h.outcome}]` : '';
  return `Earlier on similar projects · ${where} · ${String(what).slice(0, 60)}${f ? ' → ' + f : ''}${tag}`;
}
/** References in the shape refsFor (brain.js) makes. */
export const memoryRefs = (hits) => (hits || []).map(h => ({ kind: 'memory', id: h.id, label: memoryLine(h).replace('Earlier on similar projects · ', '') }));

/**
 * The seam for Jev `score` questions (interface only, nothing calls Jev from here): `scores` = { [hit.id]: 0..1 } from one question per
 * candidate. Blends them with the memory score (relative to the best hit); a hit without a score keeps its memory score.
 */
export function applyRerank(hits, scores, k = Infinity, mix = 0.5) {
  if (!Array.isArray(hits) || !hits.length) return [];
  const m = Math.min(1, Math.max(0, Number.isFinite(mix) ? mix : 0.5)), top = Math.max(...hits.map(h => h.score), 1e-9);
  return hits.map(h => {
    const base = h.score / top, j = scores && Number.isFinite(scores[h.id]) ? Math.min(1, Math.max(0, scores[h.id])) : base;
    return { ...h, score: r6((1 - m) * base + m * j) };
  }).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1)).slice(0, k);
}
