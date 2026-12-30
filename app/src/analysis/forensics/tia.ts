// F16 · Time impact analysis with fragnets, MIP 3.6 / 3.7.
// An event = { id, title, date ('YYYY-MM-DD'), time?, source, tag ('employer' | 'contractor' | 'neutral'), via?, from?, to?,
//   fragnet: { acts: [{ id, name, dur, cal? }], links: [{ from, to, type, lag }], ties: [{ from, to, type, lag }], snet?: { act, iso } } }
// `ties` connect fragnet activities to existing activities of the update. Inserting works on a clone:
// the source update is never changed. Impact is in working days only; no money in these tables.
import { rowsMd } from './xlsx.ts';
import { prep, cloneProject, daysBetweenIso, finishIso, wdDiff, finishActivity, dataDateIso, tfWd } from './rev.ts';
import { requireAnalysisWasm, wasmForensicsTiaFloatPaths } from '../../engine/analysisWasmBridge.ts';

export const MIP_TIA = 'MIP 3.6/3.7';
// AUD2-D4 · the method as a claim names it: 3.6 = modelled / additive / single base, 3.7 = modelled / additive / multiple base (window by window)
export const TIA_METHOD = 'AACE 29R-03 MIP 3.6 / 3.7 (modelled, additive)';
export const methodOf = (run: any): string => 'AACE 29R-03 ' + run.mip + ' (modelled, additive, ' + (run.mip === 'MIP 3.6' ? 'single' : 'multiple') + ' base)';
// delay party tags: who owns an event's delay. The Update windows concurrency flag reads employer vs contractor.
export const PARTIES = ['employer', 'contractor', 'neutral'];
// TIA-001 · an attachment of a delay event: the file's name, size and type, and its content (a data URL) only up to ATTACH_MAX bytes so the
// event library stays inside the browser's storage; a larger file is kept by name. nextEventId: the first free EV-nn.
export const ATTACH_MAX = 200000;
export const attachmentOf = (file: { name?: string; size?: number; type?: string }, dataUrl?: string | ArrayBuffer | null) => ({ name: String(file.name || 'file').slice(0, 120), size: (file.size || 0) | 0, type: file.type || '', ...(dataUrl && (file.size || 0) <= ATTACH_MAX ? { data: dataUrl } : {}) });
export const nextEventId = (events: readonly any[]): string => { const id = (n: number) => 'EV-' + String(n).padStart(2, '0'), used = new Set(events.map(e => e.id)); let n = 1; while (used.has(id(n))) n++; return id(n); };
// one event as stored: party tag always one of PARTIES (a missing or unknown tag from an old library → 'neutral')
export const eventRecord = <T extends Record<string, any>>(ev: T) => ({ ...ev, tag: PARTIES.includes(ev.tag) ? ev.tag : 'neutral', via: ev.via || '' });

// insert one or more events' fragnets into a copy of revision r → a new revision (proposal)
export function insertFragnets(r: any, events: any, label?: string): any {
  const q = cloneProject(r.project), have = new Set<string>(q.activities.map((a: any) => a.id));
  const byId = new Map<string, any>(q.activities.map((a: any) => [a.id, a]));
  const cals = Object.keys(q.calendars);
  const evList: any[] = ([] as any[]).concat(events);
  for (const ev of evList) {
    const f = ev.fragnet || {};
    const rn = new Map<string, string>();
    for (const a of f.acts || []) {
      const id = have.has(a.id) ? ev.id + '.' + a.id : a.id; // never overwrite an update activity
      rn.set(a.id, id); have.add(id);
      const na = { id, name: a.name, wbs: 'TIA ' + ev.id, dur: Math.max(0, a.dur | 0), cal: cals.includes(a.cal) ? a.cal : q.defaultCal, preds: [], req: {}, tia: ev.id };
      q.activities.push(na); byId.set(id, na);
    }
    const idOf = (x: string): string => rn.get(x) || x;
    for (const l of [...(f.links || []), ...(f.ties || [])]) {
      const s = byId.get(idOf(l.to)), p = idOf(l.from);
      if (!s || !byId.has(p) || s.id === p) continue;
      const lt = l.type || 'FS', lg = l.lag | 0;
      if (!s.preds.some((x: any) => x.id === p && (x.type || 'FS') === lt && (x.lag | 0) === lg)) s.preds.push({ id: p, type: lt, lag: lg });
    }
    if (f.snet) {
      const snetAct = byId.get(idOf(f.snet.act));
      if (snetAct) snetAct.cstr = { type: 'SNET', day: Math.max(0, daysBetweenIso(r.startDate, f.snet.iso)) };
    }
  }
  return { ...r, cpm: undefined, byId: undefined, label: label || r.label + ' · TIA ' + evList.map((e: any) => e.id).join('+'), project: q, tia: true };
}

// delta (wd) at each milestone and at completion between the update and the impacted copy
export function impact(r0: any, events: any, milestones?: string[]) {
  const r = prep(r0), imp = prep(insertFragnets(r, events));
  return { base: r, impacted: imp, ...impactBetween(r, imp, milestones), crit: criticalChange(r, imp) };
}

/** AUD2-D4 · open activities that became critical (total float, working days of their own calendar, went from > 0 or absent to <= 0) and the
 *  ones that stopped being critical, between an update and its impacted copy. Fragnet activities count as became-critical when they are critical. */
export function criticalChange(base: any, impacted: any) {
  const became: Array<{ id: string; name: string; fragnet: boolean; before: number | null; after: number }> = [];
  const left: Array<{ id: string; name: string; fragnet: boolean; before: number; after: number }> = [];
  for (const a of impacted.project.activities) {
    const after = tfWd(impacted, a.id);
    if (after == null) continue;
    const before = a.tia ? null : tfWd(base, a.id);
    if (after <= 0 && (before == null ? !!a.tia : before > 0)) became.push({ id: a.id, name: a.name, fragnet: !!a.tia, before, after });
    else if (before != null && before <= 0 && after > 0) left.push({ id: a.id, name: a.name, fragnet: false, before, after });
  }
  return { became, left };
}

/** T-34-03 · Split Gantt overlay of one impact: the fragnet activities and every open activity whose finish moved,
 *  each with its unimpacted bar (before, null for a fragnet activity) and its impacted bar (after), as day indices
 *  of the update. Sorted by impacted start; at most max rows, the rest counted in `more`. */
export function overlayRows(p: any, max = 14) {
  const b = p.base, m = p.impacted, all: Array<{ id: string; name: string; fragnet: boolean; ms: boolean; before: { s: number; f: number } | null; after: { s: number; f: number }; days: number | null }> = [];
  for (const a of m.project.activities) {
    const S = m.cpm.S[a.id], F = m.cpm.F[a.id];
    if (S == null || a.status === 'Complete' || a.kind === 'LOE' || a.kind === 'WBS') continue;
    const fragnet = !!a.tia, bs = b.cpm.S[a.id], bf = b.cpm.F[a.id];
    if (!fragnet && (bf == null || bf === F)) continue;
    all.push({ id: a.id, name: a.name, fragnet, ms: a.dur === 0, before: fragnet ? null : { s: bs, f: bf }, after: { s: S, f: F }, days: fragnet ? null : F - bf });
  }
  all.sort((x, y) => x.after.s - y.after.s || String(x.id).localeCompare(String(y.id)));
  const rows = all.slice(0, max), xs = rows.flatMap(r => [r.after.s, r.after.f, ...(r.before ? [r.before.s, r.before.f] : [])]);
  return { rows, more: all.length - rows.length, t0: xs.length ? Math.min(...xs) : 0, t1: xs.length ? Math.max(...xs) : 1 };
}

/** TIA-004 · float consumption per affected path. Affected = every open activity whose total float (working days, own calendar) fell between
 *  the update and the impacted copy. A path ends at an affected activity with no affected successor and runs back through the affected
 *  predecessor with the least float left; its float is the float of its last activity. -> [{ ids, before, after, used }], tightest first. */
export function floatPaths(base: any, impacted: any) {
  const acts = base.project.activities;
  const n = acts.length;
  if (!n) return [];
  const idToIdx = new Map<string, number>();
  const tfBase = new Float64Array(n), tfImp = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const id = acts[i].id;
    idToIdx.set(id, i);
    const b = tfWd(base, id), c = tfWd(impacted, id);
    tfBase[i] = b != null ? b : Number.NaN;
    tfImp[i] = c != null ? c : Number.NaN;
  }
  const predOff = new Uint32Array(n + 1);
  const predIdxList: number[] = [];
  for (let i = 0; i < n; i++) {
    predOff[i] = predIdxList.length;
    const impAct = impacted.byId.get(acts[i].id);
    if (impAct && impAct.preds) {
      for (const l of impAct.preds) {
        const pi = idToIdx.get(l.id);
        if (pi != null) predIdxList.push(pi);
      }
    }
  }
  predOff[n] = predIdxList.length;
  const w = requireAnalysisWasm('floatPaths', wasmForensicsTiaFloatPaths(tfBase, tfImp, predOff, Uint32Array.from(predIdxList)), new Float64Array([0]));
  const nPaths = w[0] | 0;
  const res: Array<{ ids: string[]; before: number; after: number; used: number }> = [];
  let pos = 1;
  for (let k = 0; k < nPaths; k++) {
    const before = w[pos++], after = w[pos++], used = w[pos++], len = w[pos++] | 0;
    const ids: string[] = new Array(len);
    for (let j = 0; j < len; j++) ids[j] = acts[w[pos++] | 0].id;
    res.push({ ids, before, after, used });
  }
  return res;
}

// the update just before the event: latest revision whose data date is on or before the event date
export const updateBefore = (revs: any[], ev: any): number => { let k = -1; revs.forEach((r, i) => { if (dataDateIso(prep(r)) <= ev.date) k = i; }); return k; };

// MIP 3.7: each event into the update before it (its window), days per window, running Σ at completion.
// MIP 3.6 ('single'): all events into one update, one at a time; each row is the marginal impact.
export function tiaRun(revs0: any[], events: any[], milestones?: string[], mode = 'sequential', into?: number | null) {
  const revs = revs0.map(prep), evs = [...events].sort((a, b) => a.date.localeCompare(b.date));
  const rows: any[] = []; let sum = 0;
  if (mode === 'single') {
    const r = revs[into == null ? Math.max(0, updateBefore(revs, evs[0] || { date: '9999' })) : into];
    let prev = r, done: any[] = [];
    for (const ev of evs) {
      done = [...done, ev];
      const cur = prep(insertFragnets(r, done));
      const res = impactBetween(prev, cur, milestones);
      sum += (res.finish && res.finish.days) || 0;
      rows.push({ ev, window: null, into: r, rows: res.rows, finish: res.finish, sum, crit: criticalChange(prev, cur) });
      prev = cur;
    }
    return { mip: 'MIP 3.6', rows };
  }
  for (const ev of evs) {
    const k = updateBefore(revs, ev);
    if (k < 0) { rows.push({ ev, window: null, into: null, rows: [], finish: null, sum, error: 'no update on or before the event date' }); continue; }
    const res = impact(revs[k], ev, milestones);
    sum += (res.finish && res.finish.days) || 0;
    rows.push({ ev, window: k + 1 < revs.length ? { n: k + 1, a: revs[k].label, b: revs[k + 1].label } : null, into: revs[k], impacted: res.impacted, rows: res.rows, finish: res.finish, sum, crit: res.crit });
  }
  return { mip: 'MIP 3.7', rows };
}
// rows: each milestone and the unimpacted finish activity, a → b. finish: project completion, the latest finish of a → the latest finish
// of b, which is another activity (`at`) when the impact only moves another open end.
function impactBetween(a: any, b: any, milestones?: string[]) {
  const fin = finishActivity(a), fb = finishActivity(b), at = b.cpm.F[fin] >= b.cpm.F[fb] ? fin : fb;
  const ids = [...new Set([...(milestones || []), fin])].filter(id => a.byId.has(id));
  const row = (id: string, to: string) => { const x = finishIso(a, id), y = finishIso(b, to); return { id, name: a.byId.get(id).name, before: x, after: y, days: wdDiff(a, x, y), cd: x && y ? daysBetweenIso(x, y) : null }; };
  const rows = ids.map(id => row(id, id));
  return { rows, finish: at === fin ? rows.find(x => x.id === fin) : { ...row(fin, at), at, atName: b.byId.get(at).name } };
}

// ---- event library (per project, this browser)
const KEY = 'schedmate.forensics.events.v1:';
export function loadEvents(key: string): any[] | null { try { const v = localStorage.getItem(KEY + key); return v ? JSON.parse(v) : null; } catch { return null; } }
export function saveEvents(key: string, evs: any[]): boolean { try { localStorage.setItem(KEY + key, JSON.stringify(evs)); return true; } catch { return false; } }

// ---- milestone selection for the days-of-impact table (per project, this browser): activity ids
const MS_KEY = 'schedmate.forensics.tia-milestones.v1:';

// ---- TIA store: events (each with its fragnet), the chosen milestones and saved analyses.
// Chosen milestones: one 'tia-milestones' record { id: 1, ids } carried into the next version (fallback: MS_KEY);
// null = none chosen yet (the screen picks register links, else the latest milestones).
// With a Projects-store version (store + cid) they are records of that version: 'tia-event' rows (id = event id,
// carried into the next saved version) and 'tia-analysis' rows (stay on the version they were run on).
// Without one they fall back to the per-project localStorage library above (events only; analyses in memory).
// A version with no event rows yet reads the old localStorage library, so existing projects keep their events.
export function tiaStore(key: string, { store = null, cid = null }: { store?: any; cid?: any } = {}) {
  const rec = store && cid ? store : null, mem: any[] = [];
  // migration: a version with no event rows takes the project's old browser library (party tags normalised) once
  const events = (): any[] => {
    if (!rec) return (loadEvents(key) || []).map(eventRecord);
    const rows = rec.loadRecords(cid, 'tia-event');
    if (rows.length) return rows;
    const old = (loadEvents(key) || []).map(eventRecord);
    try { for (const e of old) rec.saveRecord(cid, 'tia-event', e, { carry: true }); } catch { /* read-only version: show, do not migrate */ }
    return old;
  };
  return {
    events,
    // replace the whole library (the editor saves the list); → false when storage refused it
    saveEvents(list: any[]): boolean {
      if (!rec) return saveEvents(key, list);
      try {
        const keep = new Set(list.map(e => e.id));
        for (const e of rec.loadRecords(cid, 'tia-event')) if (!keep.has(e.id)) rec.deleteRecord(cid, 'tia-event', e.id);
        for (const e of list) rec.saveRecord(cid, 'tia-event', eventRecord(e), { carry: true });
        return true;
      } catch { return false; }
    },
    saveEvent(ev: any): boolean { return this.saveEvents([...events().filter((e: any) => e.id !== ev.id), ev]); },
    deleteEvent(id: string): boolean { return this.saveEvents(events().filter((e: any) => e.id !== id)); },
    milestones(): string[] | null {
      try {
        if (!rec) { const v = localStorage.getItem(MS_KEY + key); return v ? JSON.parse(v) : null; }
        const r = rec.loadRecords(cid, 'tia-milestones')[0];
        return r ? r.ids.slice() : null;
      } catch { return null; }
    },
    // → false when storage refused it; an empty list clears the choice
    saveMilestones(ids: unknown[] | null | undefined): boolean {
      const clean = [...new Set((ids || []).filter((x): x is string => typeof x === 'string' && !!x))];
      try {
        if (!rec) { if (clean.length) localStorage.setItem(MS_KEY + key, JSON.stringify(clean)); else localStorage.removeItem(MS_KEY + key); return true; }
        if (clean.length) rec.saveRecord(cid, 'tia-milestones', { id: 1, ids: clean }, { carry: true }); else rec.deleteRecord(cid, 'tia-milestones', 1);
        return true;
      } catch { return false; }
    },
    analyses(): any[] { return rec ? rec.loadRecords(cid, 'tia-analysis') : mem.slice(); },
    // a run as a saved analysis: mode, milestones, events used and the impact rows (working days)
    saveAnalysis(run: any, { name, mode, milestones, at = new Date().toISOString() }: Record<string, any> = {}) {
      const last = run.rows[run.rows.length - 1];
      const a = { name: name || 'TIA ' + at.slice(0, 16).replace('T', ' '), at, mode: mode || 'sequential', mip: run.mip, milestones: milestones || [],
        events: run.rows.map((x: any) => x.ev.id), rows: tiaRows(run), total: last ? last.sum : 0 };
      if (!rec) { const row = { ...a, id: mem.length + 1 }; mem.push(row); return row; }
      return rec.saveRecord(cid, 'tia-analysis', a);
    },
    deleteAnalysis(id: any): boolean { if (!rec) { const i = mem.findIndex(x => x.id === id); if (i >= 0) mem.splice(i, 1); return i >= 0; } return rec.deleteRecord(cid, 'tia-analysis', id); },
  };
}

// impact report as rows (header first) for the CSV and Markdown exports: one row per window, working days
export function tiaRows(run: any): string[][] {
  const ms: string[] = ((run.rows.find((x: any) => x.rows.length) || {}).rows || []).map((r: any) => r.id); // the first event may be one that could not be analysed (no rows)
  const sg = (v: number | null | undefined): string => v == null ? '' : (v > 0 ? '+' : '') + v;
  return [['Window', 'Event', 'Title', 'Event date', 'Inserted into', ...ms.map(m => m + ' (wd)'), 'Completion before', 'Completion after', 'Completion (wd)', 'Running total (wd)'],
    ...run.rows.map((x: any) => [x.window ? 'W' + x.window.n + ' ' + x.window.a + ' -> ' + x.window.b : '', x.ev.id, x.error || x.ev.title || '', x.ev.date || '', x.into ? x.into.label : '',
      ...ms.map(m => { const c = x.rows.find((r: any) => r.id === m); return c ? sg(c.days) : ''; }),
      x.finish ? x.finish.before || '' : '', x.finish ? x.finish.after || '' : '', x.finish ? sg(x.finish.days) : '', sg(x.sum)])];
}

/** AUD2-D4 · the run as a Markdown report: method, the per-window table (tiaRows), completion in working and calendar days, and the activities
 *  that became critical in each window. A row without `crit` (an old saved analysis, the demo) just has no critical list. */
export function tiaReportMd(run: any, title?: string): string {
  const sg = (v: number): string => (v > 0 ? '+' : '') + v;
  const fin = run.rows.filter((x: any) => x.finish).map((x: any) => `- ${x.ev.id}: ${x.finish.before || 'n/a'} -> ${x.finish.after || 'n/a'}, ${sg(x.finish.days)} wd` + (x.finish.cd != null ? `, ${sg(x.finish.cd)} cd` : ''));
  const crit = run.rows.filter((x: any) => x.crit).map((x: any) => `- ${x.ev.id}: ` + (x.crit.became.length ? x.crit.became.map((c: any) => c.id + (c.fragnet ? ' (fragnet)' : '')).join(', ') : 'none')
    + (x.crit.left.length ? `; no longer critical: ${x.crit.left.map((c: any) => c.id).join(', ')}` : ''));
  return `# ${title || 'Time impact analysis'}\n\n${methodOf(run)}. Each impacted schedule is a copy of its update; the saved versions are unchanged. Days are schedule-proven working days (wd) and calendar days (cd); no money.\n\n`
    + rowsMd(tiaRows(run)) + (fin.length ? '\n## Completion per event\n\n' + fin.join('\n') + '\n' : '') + (crit.length ? '\n## Became critical\n\n' + crit.join('\n') + '\n' : '')
    + '\n## Narrative\n\n' + tiaNarrative(run).join('\n\n') + '\n';
}

// printable TIA pack: the supporting narrative (one statement per event, from the run), then the exhibits: per-window days table (no currency)
// and completion before / after insertion
const esc = (s: unknown): string => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** One sentence per event of a run, in run order: what was inserted where, what it did to completion, the running total. Nothing that the run does not hold. */
export function tiaNarrative(run: any): string[] {
  const sg = (v: number): string => (v > 0 ? '+' : '') + v;
  return run.rows.map((x: any) => `${x.ev.id}${x.ev.title ? ' ' + x.ev.title : ''}${x.ev.date ? ' (' + x.ev.date + ')' : ''}: ` + (x.error ? `not analysed: ${x.error}.`
    : `inserted into ${x.into ? x.into.label : 'the update'}${x.window ? ' (window ' + x.window.n + ', ' + x.window.a + ' to ' + x.window.b + ')' : ''}; `
      + (x.finish ? `completion moves from ${x.finish.before || 'n/a'} to ${x.finish.after || 'n/a'}, ${sg(x.finish.days)} wd; ` : '') + `running total ${sg(x.sum)} wd.`));
}
export function tiaPackHtml(run: any, title?: string): string {
  const ms: string[] = ((run.rows.find((x: any) => x.rows.length) || {}).rows || []).map((r: any) => r.id); // the first event may be one that could not be analysed (no rows)
  const head = '<tr><th>Window</th><th>Event</th><th>Inserted into</th>' + ms.map(m => `<th>${esc(m)} (wd)</th>`).join('') + '<th>Σ completion (wd)</th></tr>';
  const body = run.rows.map((x: any) => `<tr><td>${x.window ? 'W' + x.window.n + ' · ' + esc(x.window.a) + ' → ' + esc(x.window.b) : '—'}</td><td>${esc(x.ev.id)} ${esc(x.ev.title)}</td><td>${x.into ? esc(x.into.label) : '—'}</td>`
    + ms.map(m => { const c = x.rows.find((r: any) => r.id === m); return `<td class="n">${c ? (c.days > 0 ? '+' : '') + c.days : '—'}</td>`; }).join('') + `<td class="n">${x.sum > 0 ? '+' : ''}${x.sum}</td></tr>`).join('');
  const gantt = run.rows.filter((x: any) => x.finish).map((x: any) => `<tr><td>${esc(x.ev.id)}</td><td>${esc(x.finish.before)}</td><td>${esc(x.finish.after)}</td><td class="n">${x.finish.days > 0 ? '+' : ''}${x.finish.days}</td></tr>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title || 'TIA pack')}</title><style>body{font:13px system-ui,sans-serif;margin:24px;color:#171717}table{border-collapse:collapse;margin:10px 0 20px}th,td{border:1px solid #D4D4D4;padding:4px 8px;text-align:left}td.n{text-align:right;font-family:monospace}h1{font-size:18px}p{color:#636363}</style></head><body>
<h1>${esc(title || 'Time impact analysis')}</h1><p>AACE 29R-03 ${esc(run.mip)} · schedule-proven days only (working days) · valuation is kept separate · every impacted schedule is a proposal; source updates are unchanged.</p>
<h2>Narrative</h2>${tiaNarrative(run).map(s => `<p>${esc(s)}</p>`).join('')}
<h2>Days of impact per window</h2><table>${head}${body}</table>
<h2>Completion before / after insertion</h2><table><tr><th>Event</th><th>Before</th><th>After</th><th>Days</th></tr>${gantt}</table></body></html>`;
}

// T-34-05 · Can this event's fragnet go into update r? → { ok, errors: [{ code, msg }] }.
// 'empty' no fragnet activities · 'no-tie-in' nothing ties an existing activity into the fragnet ·
// 'unknown' a link or tie names an activity in neither the fragnet nor the update ·
// 'completed' a tie drives an activity the update already shows complete · 'loop' the links close a cycle (path named).
export function validateFragnet(r0: any, ev: any) {
  const r = prep(r0), f = (ev && ev.fragnet) || {}, acts: any[] = f.acts || [], errors: Array<{ code: string; msg: string }> = [];
  const own = new Set<string>(acts.map((a: any) => a.id)), key = (x: string) => (own.has(x) ? 'F:' + x : x), name = (k: string) => k.replace(/^F:/, '');
  if (!acts.length) errors.push({ code: 'empty', msg: 'The fragnet has no activities.' });
  const edges: any[] = [...(f.links || []), ...(f.ties || [])];
  for (const l of edges) for (const x of [l.from, l.to]) if (!own.has(x) && !r.byId.has(x)) errors.push({ code: 'unknown', msg: `${x} is in neither the fragnet nor ${r.label}.` });
  const hasIncomingTie = (f.ties || []).some((t: any) => !own.has(t.from) && r.byId.has(t.from) && own.has(t.to));
  const hasSnetOutgoingTie = !!(f.snet && f.snet.iso && own.has(f.snet.act)) && (f.ties || []).some((t: any) => own.has(t.from) && !own.has(t.to) && r.byId.has(t.to));
  if (acts.length && !hasIncomingTie && !hasSnetOutgoingTie) errors.push({ code: 'no-tie-in', msg: 'No tie-in from an existing activity drives the fragnet.' });
  for (const t of f.ties || []) { const a = !own.has(t.to) && r.byId.get(t.to); if (a && a.status === 'Complete') errors.push({ code: 'completed', msg: `Tie ${t.from} → ${t.to}: ${t.to} is already complete in ${r.label}.` }); }
  // loop: successors over the update's logic plus the fragnet's links and ties
  const succ = new Map<string, string[]>(), add = (p: string, s: string) => { if (!succ.has(p)) succ.set(p, []); succ.get(p)!.push(s); };
  for (const a of r.project.activities) for (const p of a.preds || []) add(p.id, a.id);
  for (const l of edges) add(key(l.from), key(l.to));
  const state = new Map<string, number>(), stack: string[] = [];
  const dfs = (u: string): string[] | null => { // iterative would be safer on 50k-activity chains; ponytail: recursion is fine at fragnet-host sizes
    state.set(u, 1); stack.push(u);
    for (const v of succ.get(u) || []) {
      if (state.get(v) === 1) return stack.slice(stack.indexOf(v)).concat(v);
      if (!state.has(v)) { const c = dfs(v); if (c) return c; }
    }
    state.set(u, 2); stack.pop(); return null;
  };
  for (const s of edges.map((l: any) => key(l.from))) { if (state.has(s)) continue; const c = dfs(s); if (c) { errors.push({ code: 'loop', msg: 'The links make a loop: ' + c.map(name).join(' → ') + '.' }); break; } }
  return { ok: !errors.length, errors };
}

// T-34-02 · # activity picker: "#a1010" or "a1010" names Activity ID A1010 (any case) of the fragnet or the update;
// text that names no activity is kept as typed, so validateFragnet can report it.
export function resolveId(text: unknown, endpoints: string[]): string {
  const t = String(text || '').trim().replace(/^#+/, '').trim(), lo = t.toLowerCase();
  return endpoints.find(id => String(id) === t) || endpoints.find(id => String(id).toLowerCase() === lo) || t;
}
