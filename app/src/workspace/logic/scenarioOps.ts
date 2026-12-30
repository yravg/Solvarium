// PlanLab scenarios (SCN-001, 003, 004, 005): a scenario is a named, edited copy of a project with a parent. Pure over engine projects
// ({ activities: [{ id, name, dur, preds: [{ id, type, lag }], req, cal, wbs }] }), no React, no engine call except the injected `solve`.
//
//   scenarioMeta(scenarios, { name, creator, dataDate, parent })   the record fields every scenario carries: id, name, parent, creator, dataDate, createdAt
//   changeSet(base, other)       what `other` changes against `base`, one item per field / link / activity, each with a stable key
//   groupByActivity(items)       [{ id, name, items }] for the "Review edits" list
//   applyItems(base, other, keys)  base with the chosen items taken from `other`. Merge into the parent = applyItems(parent, scenario, keys);
//                                  undo of one item inside the scenario = applyItems(scenario, parent, keys) (the same call, sides swapped)
//   compareRows(list, solve, cost)  finish / delta days / cost per scenario against the first row
//   bookTables(entries, solve, unit)  the Summary and Changes sheets of the Excel scenario book (io/xlsxGantt.js scenariosToGanttWorkbook)
//   scenarioBook(entries, opts)   the whole book (Impact summary, Scope and key dates, Summary, Changes) from any creator's scenarios; weatherPairs, keyDates, impactTable below
const FIELDS = ['name', 'dur', 'cal', 'wbs'] as const;
const byId = (p: any): Map<string, any> => new Map((p.activities || []).map((a: any) => [a.id, a]));
const linkKey = (l: any): string => l.id + ':' + (l.type || 'FS');
const lagOf = (l: any): number => +l.lag || 0;
const reqOf = (a: any): Record<string, number> => a.req || {};

export function scenarioMeta(scenarios: any[], { name, creator = 'user', dataDate = null, parent = null }: { name?: any; creator?: string; dataDate?: any; parent?: any } = {}) {
  const id = 'sc' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const taken = new Set((scenarios || []).map((s: any) => s.name));
  const want = String(name || '').trim();
  let nm = want || 'Scenario ' + ((scenarios || []).length + 1), i = 2;
  while (taken.has(nm)) nm = (want || 'Scenario') + ' ' + i++;
  return { id, name: nm, parent, creator, dataDate, createdAt: Date.now() };
}

export function changeSet(base: any, other: any) {
  const A = byId(base), B = byId(other), items: any[] = [];
  for (const [id, b] of B) {
    const a = A.get(id);
    if (!a) { items.push({ key: id + '|add', id, name: b.name, kind: 'added', field: 'activity', before: null, after: b.name }); continue; }
    for (const f of FIELDS) if ((a[f] ?? null) !== (b[f] ?? null)) items.push({ key: id + '|' + f, id, name: b.name, kind: 'changed', field: f, before: a[f] ?? null, after: b[f] ?? null });
    const ra = reqOf(a), rb = reqOf(b);
    for (const r of new Set([...Object.keys(ra), ...Object.keys(rb)])) if ((ra[r] || 0) !== (rb[r] || 0)) items.push({ key: id + '|req:' + r, id, name: b.name, kind: 'changed', field: 'req ' + r, before: ra[r] || 0, after: rb[r] || 0 });
    const la = new Map<string, any>((a.preds || []).map((l: any) => [linkKey(l), l])), lb = new Map<string, any>((b.preds || []).map((l: any) => [linkKey(l), l]));
    for (const [k, l] of lb) {
      if (!la.has(k)) items.push({ key: id + '|link:' + k, id, name: b.name, kind: 'added', field: 'link ' + k, before: null, after: lagOf(l) });
      else if (lagOf(la.get(k)) !== lagOf(l)) items.push({ key: id + '|link:' + k, id, name: b.name, kind: 'changed', field: 'lag ' + k, before: lagOf(la.get(k)), after: lagOf(l) });
    }
    for (const [k, l] of la) if (!lb.has(k)) items.push({ key: id + '|link:' + k, id, name: b.name, kind: 'removed', field: 'link ' + k, before: lagOf(l), after: null });
  }
  for (const [id, a] of A) if (!B.has(id)) items.push({ key: id + '|add', id, name: a.name, kind: 'removed', field: 'activity', before: a.name, after: null });
  return items;
}

export function groupByActivity(items: any[]) {
  const g = new Map<string, { id: any; name: any; items: any[] }>();
  for (const it of items) { if (!g.has(it.id)) g.set(it.id, { id: it.id, name: it.name, items: [] }); g.get(it.id)!.items.push(it); }
  return [...g.values()];
}

const clone = (a: any) => ({ ...a, preds: (a.preds || []).map((l: any) => ({ ...l })), req: { ...reqOf(a) } });

export function applyItems(base: any, other: any, keys: Iterable<string>) {
  const want = new Set(keys), items = changeSet(base, other).filter(i => want.has(i.key));
  const A = new Map<string, any>((base.activities || []).map((a: any) => [a.id, clone(a)])), B = byId(other);
  const order: string[] = (base.activities || []).map((a: any) => a.id);
  for (const it of items) {
    const tail = it.key.slice(it.id.length + 1), b = B.get(it.id);
    if (tail === 'add') {
      if (it.kind === 'added') { A.set(it.id, { ...clone(b), preds: [] }); order.push(it.id); } // its links are set below, once every added activity exists
      else A.delete(it.id);
      continue;
    }
    const a = A.get(it.id); if (!a) continue;
    if ((FIELDS as readonly string[]).includes(tail)) { if (b[tail] === undefined) delete a[tail]; else a[tail] = b[tail]; }
    else if (tail.startsWith('req:')) { const r = tail.slice(4), v = reqOf(b)[r] || 0; if (v) a.req[r] = v; else delete a.req[r]; }
    else if (tail.startsWith('link:')) {
      const k = tail.slice(5), bl = (b.preds || []).find((l: any) => linkKey(l) === k);
      a.preds = a.preds.filter((l: any) => linkKey(l) !== k);
      if (bl) a.preds.push({ ...bl });
    }
  }
  for (const it of items) if (it.kind === 'added' && it.field === 'activity') A.get(it.id).preds = (B.get(it.id).preds || []).map((l: any) => ({ ...l }));
  for (const a of A.values()) a.preds = a.preds.filter((l: any) => A.has(l.id)); // a removed activity leaves no dangling link
  return { ...base, activities: order.filter(id => A.has(id)).map(id => A.get(id)) };
}

// entries: [{ name, parentName, creator, dataDate, project, base }], the first one is the reference of the change columns.
// solve(project) -> { makespan (in `unit`), finish (date text), critical (count), cost (number | null) }. Row 1 of each table is its header.
export function bookTables(entries: any[], solve: any, unit = 'd') {
  const r = entries.map(e => solve(e.project)), d = (a: any, b: any) => (a == null || b == null ? '' : Math.round(a - b));
  const edits = entries.map(e => (e.base ? changeSet({ activities: e.base }, e.project) : null));
  return [
    { name: 'Summary', rows: [['Scenario', 'Parent', 'Created by', 'Data date', 'Activities', 'Finish', 'Duration (' + unit + ')', 'Change (' + unit + ')', 'Cost', 'Cost change', 'Critical activities', 'Edits'],
      ...entries.map((e, i) => [e.name, e.parentName || '', e.creator || '', e.dataDate || '', (e.project.activities || []).length, r[i].finish, r[i].makespan, i ? d(r[i].makespan, r[0].makespan) : '', r[i].cost == null ? '' : Math.round(r[i].cost), i ? d(r[i].cost, r[0].cost) : '', r[i].critical, edits[i] ? edits[i].length : ''])] },
    { name: 'Changes', rows: [['Scenario', 'Activity ID', 'Activity', 'Change', 'Field', 'Before', 'After'],
      ...entries.flatMap((e, i) => (edits[i] || []).map((c: any) => [e.name, c.id, c.name, c.kind, c.field, c.before, c.after]))] },
  ];
}

// ---- scenario plans and the impact summary of the Excel scenario book
/** The engine behind scenario dates: AIRL levelling unless the planner chose CPM; Spider RSC only when the schedule has a Spider source. */
export const planEngine = (pref: any, hasSpider: any) => (pref === 'cpm' ? 'cpm' : pref === 'spider' && hasSpider ? 'spider' : 'airl');

const FIN = ['FNLT', 'FO', 'MFO'], col = (n: number) => { let s = ''; for (n++; n; n = (n - 1) / 26 | 0) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
const days = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const doneOn = (e: any, id: string, day0: string, addDays: (d: string, n: number) => string): string | null => { const S = e.res.S[id], F = e.res.F[id]; return S == null || F == null || !e.project.activities.some((a: any) => a.id === id) ? null : addDays(day0, Math.max(S, F - 1)); };

/** Location / wellhead of an activity from its WBS path (level 1 = platform / location, leaf = wellhead; one level is the location alone). Paths are joined
 *  with ' / ', ' > ' or ' \ ' (io/xer.js, Spider, Excel); a slash inside a name ("G1/61") has no spaces around it and stays. XER imports keep the WBS as an id
 *  path ('6 / 2 / 3') with the names in project.wbsNames ('6' -> 'G1 Field', '6 / 2' -> 'PLTF (...)'): each level is resolved through it, else the id stays. */
const LOADOUT = /load ?-?out|\bLO complete/i;
export function wbsPlace(wbs: any, names?: Record<string, string>) {
  const parts = String(wbs || '').split(/\s[/>\\|]\s/).map(s => s.trim()).filter(Boolean);
  const name = (i: number) => { if (!names) return parts[i]; const sep = String(wbs || '').match(/\s[/>\\|]\s/); const key = parts.slice(0, i + 1).join(sep ? sep[0] : ' / '); return names[key] || parts[i]; };
  return { location: parts.length ? name(0) : '', wellhead: parts.length > 1 ? name(parts.length - 1) : '' };
}
/** the display name of a whole WBS path (every level through project.wbsNames, else the id) */
export function wbsPathName(wbs: any, names?: Record<string, string>) {
  const sep = String(wbs || '').match(/\s[/>\\|]\s/), s = sep ? sep[0] : ' / ', parts = String(wbs || '').split(/\s[/>\\|]\s/).map(x => x.trim()).filter(Boolean);
  if (!names) return parts.join(s);
  return parts.map((x, i) => names[parts.slice(0, i + 1).join(s)] || x).join(s);
}
const loadoutOf = (project: any, act: string): string | null => { const a = project.activities.find((x: any) => x.id === act), lo = a && (project.activities || []).find((x: any) => x.id !== act && (x.wbs || '') === (a.wbs || '') && LOADOUT.test(x.name || '')); return lo ? lo.id : null; };
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Key dates of a schedule: [{ act, name, contract (ISO | null), rfd (ISO | null, the ready-for-drilling / second target date), party, location, wellhead, loadout }]. The contract register
 *  (analysis/forensics/eot.ts) when it has milestones tied to an activity; otherwise the activities with a finish constraint, that constraint being the contract date.
 *  location / wellhead come from the activity's WBS path unless the register row sets them; loadout is the register's `loadout` ISO date, else the id of the "load-out / LO complete"
 *  activity of the same WBS (its finish per scenario is the load-out date), else null. */
export function keyDates(project: any, register: any, day0: string, addDays: (d: string, n: number) => string) {
  const A = byId(project), ms = ((register && register.milestones) || []).filter((m: any) => m.act && A.has(m.act));
  const place = (act: string, m: any = {}) => { const w = wbsPlace(A.get(act).wbs, project.wbsNames); return { location: m.location || w.location, wellhead: m.wellhead || w.wellhead, loadout: (ISO.test(m.loadout || '') && m.loadout) || loadoutOf(project, act) }; };
  if (ms.length) return ms.map((m: any) => ({ act: m.act, name: m.name || A.get(m.act).name, contract: m.contract || null, rfd: m.rfd || null, party: m.ld || '', ...place(m.act, m) }));
  const rows = (project.activities || []).flatMap((a: any) => { const c = [a.cstr, a.cstr2].find((x: any) => x && FIN.includes(x.type)); return c ? [{ act: a.id, name: a.name, contract: addDays(day0, a.dur > 0 ? c.day - 1 : c.day), rfd: null, party: '', ...place(a.id) }] : []; });
  const lo = new Set(rows.map((r: any) => r.loadout)); return rows.filter((r: any) => !lo.has(r.act)); // a constrained load-out activity is the load-out of its key date, not a row of its own
}

const WEATHER = /^(.*?)[\s\-–(]*(?:with\s+monsoon|monsoon|wow)\)?\s*$/i;
/** The scenarios of the book as [{ base, weather | null }], in the order of the base scenarios. A weather (monsoon) variant is an entry with `variantOf` = the id of
 *  another entry and `variant: 'weather'`, or one whose name is another entry's name plus "with monsoon" / "monsoon" / "WOW". A variant without its parent in the list
 *  is a base of its own. */
export function weatherPairs(entries: any[]) {
  const ids = new Map<any, any>(entries.filter(e => e.id != null).map(e => [e.id, e])), names = new Map<string, any>(entries.map(e => [String(e.name || '').trim().toLowerCase(), e]));
  const parentOf = (e: any) => {
    if (e.variant === 'weather' && e.variantOf != null && ids.has(e.variantOf) && ids.get(e.variantOf) !== e) return ids.get(e.variantOf);
    const m = WEATHER.exec(String(e.name || '').trim()), stem = m && m[1].trim().toLowerCase(), p = stem ? names.get(stem) : null;
    return p && p !== e ? p : null;
  };
  const variantOf = new Map<any, any>(), taken = new Set<any>();
  for (const e of entries) { const p = parentOf(e); if (p && !variantOf.has(p) && !taken.has(e)) { variantOf.set(p, e); taken.add(e); } }
  for (const e of entries) if (variantOf.has(e) && taken.has(e)) { taken.delete(variantOf.get(e)); variantOf.delete(e); } // a variant is never a base too
  return entries.filter(e => !taken.has(e)).map(e => ({ base: e, weather: variantOf.get(e) || null }));
}

// Cells of these tables: a number, a text, { d: ISO date }, { f: formula, v: its value }, { b: bold text }.
// entries: [{ id, name, project, res, base, simop, note, variantOf, variant }], the first is the reference. opts: { day0, addDays, rate (LD per day), standbyRate (per day), title, plan (engine label), currency }.
// Columns, in the order of the owner's case impact summary: key date, activity, location, wellhead, contract date, RFD date; per scenario completion, float, RFD float, (CD impact and
// RFD impact against the first), LD exposure; then only when the data has them: SIMOP note per scenario; per weather variant Affected / standby days / completion / float / RFD
// float; load-out complete date (Original = the first scenario, then each other scenario); LD exposure comparison without / with weather per scenario that has a variant.
// Under the totals: standby days per scenario (the most days a key date ends after the first scenario; a cell to edit) x the standby rate; the weather standby cost from its days.
export function impactTable(entries: any[], keys: any[], opts: any) {
  const { day0, addDays } = opts, rate = +opts.rate || 0, sRate = +opts.standbyRate || 0, cur = opts.currency ? ' (' + opts.currency + ')' : '', HEAD = 7, first = HEAD + 1, last = HEAD + keys.length, L = 6;
  const pairs = weatherPairs(entries), bases = pairs.map(p => p.base), wet = pairs.filter(p => p.weather), N = bases.length;
  const at = (i: number) => L + (i ? 4 + (i - 1) * 6 : 0), ldAt = (i: number) => at(i) + (i ? 5 : 3); // 0-based columns of base scenario i
  const simop = bases.some(e => e.simop), lo = keys.some(k => k.loadout), c0 = at(N - 1) + (N > 1 ? 6 : 4);
  const simAt = simop ? c0 : null, wAt0 = c0 + (simop ? N : 0), wAt = (j: number) => wAt0 + j * 5, loAt0 = wAt0 + wet.length * 5, loAt = (i: number) => loAt0 + i, cmpAt0 = loAt0 + (lo ? N : 0), cmpAt = (j: number) => cmpAt0 + j * 2;
  const nCols = cmpAt0 + wet.length * 2, blank = (): any[] => new Array(nCols).fill('');
  const done = (e: any, id: string) => doneOn(e, id, day0, addDays), ref = (c: number, r: number) => col(c) + r;
  const group = blank(), head = blank(), widths = new Array(nCols).fill(13), merges: string[] = [];
  [34, 14, 14, 14, 14, 14].forEach((w, i) => { widths[i] = w; });
  const span = (c1: number, c2: number, label: string) => { group[c1] = { b: label }; if (c2 > c1) merges.push(ref(c1, 6) + ':' + ref(c2, 6)); };
  ['Key date', 'Activity', 'Location', 'Wellhead', 'Contract date', 'RFD date'].forEach((h, i) => { head[i] = { b: h }; });
  bases.forEach((e, i) => {
    const c = at(i); span(c, ldAt(i), e.name);
    [{ b: 'Completion' }, { b: 'Float (d)' }, { b: 'RFD float (d)' }, ...(i ? [{ b: 'CD impact vs ' + bases[0].name + ' (d)' }, { b: 'RFD impact (d)' }] : []), { b: 'LD exposure' }].forEach((h, k) => { head[c + k] = h; });
    widths[ldAt(i)] = 14; if (i) { widths[c + 3] = 16; widths[c + 4] = 14; }
  });
  if (simop) { span(simAt!, simAt! + N - 1, 'SIMOP activity'); bases.forEach((e, i) => { head[simAt! + i] = { b: e.name }; widths[simAt! + i] = 24; }); }
  wet.forEach((p, j) => { const c = wAt(j); span(c, c + 4, 'Weather · ' + p.weather.name); ['Affected', 'Standby (d)', 'Completion', 'Float (d)', 'RFD float (d)'].forEach((h, k) => { head[c + k] = { b: h }; }); widths[c] = 13; widths[c + 1] = 11; });
  if (lo) { span(loAt0, loAt0 + N - 1, 'Load-out complete'); bases.forEach((e, i) => { head[loAt(i)] = { b: i ? e.name : 'Original' }; }); }
  wet.forEach((p, j) => { const c = cmpAt(j); if (!j) span(c, cmpAt0 + wet.length * 2 - 1, 'LD exposure comparison'); head[c] = { b: p.base.name + ' without weather' }; head[c + 1] = { b: p.base.name + ' with weather' }; widths[c] = widths[c + 1] = 18; });
  const rows: any[] = [[{ b: 'Impact summary' + (opts.title ? ' · ' + opts.title : '') }],
    ['Float = contract date minus completion, RFD float = RFD date minus completion, in calendar days; negative = late. Completion dates: ' + (opts.plan || 'AIRL') + ' plan.' + (wet.length ? ' Weather: Affected when the key date of the variant ends on another day than its scenario; standby days = the largest shift of a key date (a cell to edit).' : '')],
    ['LD rate per day' + cur, rate, 'Edit the rate: the LD exposure follows.'], ['Standby rate per day' + cur, sRate, 'Edit the rate or the standby days: the standby cost follows.'], [], group, head];
  const total = bases.map(() => 0), wait = bases.map(() => 0), wTotal = wet.map(() => [0, 0]), wWait = wet.map(() => 0);
  const flt = (e: any, k: any) => { const d = done(e, k.act); return d && k.contract ? days(k.contract, d) : null; };
  wet.forEach((p, j) => { for (const k of keys) { const a = done(p.base, k.act), b = done(p.weather, k.act); if (a && b) wWait[j] = Math.max(wWait[j], days(b, a)); } });
  keys.forEach((k, n) => {
    const r = first + n, row = blank(), d0 = done(bases[0], k.act);
    Object.assign(row, [k.name, k.act, k.location || '', k.wellhead || '', k.contract ? { d: k.contract } : 'n/a', k.rfd ? { d: k.rfd } : 'n/a']);
    bases.forEach((e, i) => {
      const c = at(i), d = done(e, k.act), fl = flt(e, k), ld = fl == null ? 0 : Math.max(0, -fl) * rate;
      total[i] += ld; if (i && d && d0) wait[i] = Math.max(wait[i], days(d, d0));
      const cells = [d ? { d } : 'removed', fl == null ? 'n/a' : { f: 'E' + r + '-' + ref(c, r), v: fl }, d && k.rfd ? { f: 'F' + r + '-' + ref(c, r), v: days(k.rfd, d) } : 'n/a',
        ...(i ? [d && d0 ? { f: '$' + ref(at(0), r) + '-' + ref(c, r), v: days(d0, d) } : 'n/a', d && d0 && k.rfd ? { f: ref(c + 2, r) + '-' + ref(at(0) + 2, r), v: days(d0, d) } : 'n/a'] : []),
        fl == null ? '' : { f: 'MAX(0,-' + ref(c + 1, r) + ')*$B$3', v: ld }];
      cells.forEach((v, j) => { row[c + j] = v; });
      if (simop && !n) row[simAt! + i] = e.simop || '';
      if (lo) row[loAt(i)] = ISO.test(k.loadout || '') ? { d: k.loadout } : k.loadout ? (done(e, k.loadout) ? { d: done(e, k.loadout) } : 'removed') : '';
    });
    wet.forEach((p, j) => {
      const c = wAt(j), a = done(p.base, k.act), b = done(p.weather, k.act), fl = flt(p.weather, k), fa = flt(p.base, k);
      row[c] = a && b ? (a === b ? 'Not Affected' : 'Affected') : 'n/a'; row[c + 1] = n ? '' : wWait[j];
      row[c + 2] = b ? { d: b } : 'removed'; row[c + 3] = fl == null ? 'n/a' : { f: 'E' + r + '-' + ref(c + 2, r), v: fl }; row[c + 4] = b && k.rfd ? { f: 'F' + r + '-' + ref(c + 2, r), v: days(k.rfd, b) } : 'n/a';
      const i = bases.indexOf(p.base), m = cmpAt(j), without = fa == null ? 0 : Math.max(0, -fa) * rate, withW = fl == null ? 0 : Math.max(0, -fl) * rate;
      wTotal[j][0] += without; wTotal[j][1] += withW;
      row[m] = fa == null ? '' : { f: 'MAX(0,-' + ref(at(i) + 1, r) + ')*$B$3', v: without }; row[m + 1] = fl == null ? '' : { f: 'MAX(0,-' + ref(c + 3, r) + ')*$B$3', v: withW };
    });
    rows.push(row);
  });
  if (keys.length > 1) { // the SIMOP note and the weather standby days are one cell over the key date rows
    if (simop) bases.forEach((e, i) => { if (e.simop) merges.push(ref(simAt! + i, first) + ':' + ref(simAt! + i, last)); });
    wet.forEach((_p, j) => merges.push(ref(wAt(j) + 1, first) + ':' + ref(wAt(j) + 1, last)));
  }
  if (keys.length) {
    const t = last + 1, line = (label: string, cell: (i: number, c: string) => any, extra?: (row: any[]) => void) => { const row = blank(); row[0] = { b: label }; bases.forEach((_e, i) => { row[ldAt(i)] = cell(i, col(ldAt(i))); }); if (extra) extra(row); return row; };
    rows.push(line('Total LD exposure', (i, c) => ({ f: 'SUM(' + c + first + ':' + c + last + ')', v: total[i] }), (row) => wet.forEach((_p, j) => [0, 1].forEach(k => { const c = col(cmpAt(j) + k); row[cmpAt(j) + k] = { f: 'SUM(' + c + first + ':' + c + last + ')', v: wTotal[j][k] }; }))),
      line('Standby days', (i) => wait[i]),
      line('Standby cost', (i, c) => ({ f: c + (t + 1) + '*$B$4', v: wait[i] * sRate }), (row) => wet.forEach((_p, j) => { row[wAt(j) + 1] = { f: ref(wAt(j) + 1, first) + '*$B$4', v: wWait[j] * sRate }; })),
      line('Total exposure', (i, c) => ({ f: c + t + '+' + c + (t + 2), v: total[i] + wait[i] * sRate })));
  }
  else rows.push(['No key date: add contract milestones in the Contract / EoT register, or a finish constraint on the activities that carry a contract date.']);
  rows.push([], [{ b: 'Notes' }]);
  entries.forEach((e, i) => {
    const ed = e.base ? changeSet({ activities: e.base }, e.project) : [], pair = pairs.find(p => p.weather === e);
    const note = e.note ? String(e.note).trim().replace(/[.\s]*$/, '') + '. ' : '';
    rows.push(['Scenario #' + (i + 1) + ': ' + e.name, note + (pair ? 'Weather variant of ' + pair.base.name + '. ' : i ? '' : 'Reference. ') + (ed.length ? ed.length + ' edit' + (ed.length > 1 ? 's' : '') + ': ' + ed.slice(0, 6).map(c => c.id + ' ' + c.field + ' ' + (c.before ?? '') + ' > ' + (c.after ?? '')).join('; ') + (ed.length > 6 ? '; … (sheet Changes)' : '') : 'No edit.')]);
  });
  return { name: 'Impact summary', rows, widths, merges };
}

/** The whole scenario book as tables (io/xlsxGantt.js scenariosToGanttWorkbook `tables`), from any creator's scenarios: F80, the chat agent ("Compare: A vs B") or Optimize.
 *  entries as impactTable; opts: { keys (keyDates), solve (bookTables), unit, day0, addDays, rate, standbyRate, currency, title, plan, summaryNotes: [text] }. */
export function scenarioBook(entries: any[], opts: any) {
  const tables = bookTables(entries, opts.solve, opts.unit || 'd');
  if (opts.summaryNotes && opts.summaryNotes.length) tables[0].rows.push([], ...opts.summaryNotes.map((s: any) => [s]));
  return [impactTable(entries, opts.keys || [], opts), scopeTable(entries[0], opts.keys || [], opts), ...tables];
}

/** Scope and key dates of one entry: what the schedule holds per WBS (count, start, finish) and every key date with its contract date and party. */
export function scopeTable(entry: any, keys: any[], opts: any) {
  const { day0, addDays } = opts, p = entry.project, g = new Map<string, { n: number; s: number; f: number }>();
  for (const a of p.activities || []) {
    const S = entry.res.S[a.id], F = entry.res.F[a.id]; if (S == null || a.id === 'START') continue;
    const w = g.get(a.wbs || '') || { n: 0, s: S, f: F }; w.n++; w.s = Math.min(w.s, S); w.f = Math.max(w.f, F); g.set(a.wbs || '', w);
  }
  return { name: 'Scope and key dates', widths: [40, 14, 14, 30, 14, 14], rows: [[{ b: 'Scope and key dates' + (p.name ? ' · ' + p.name : '') }],
    ['Dates: ' + entry.name + ', ' + (opts.plan || 'AIRL') + ' plan. Quantities of the scope of work (number of platforms, pipeline length) are not schedule data: they stay on the sheets of the source workbook.'], [],
    [{ b: 'Schedule' }], ['Activities', (p.activities || []).length], ['Resources', (p.resources || []).length], ['Key dates', keys.length], [],
    [{ b: 'Work breakdown' }, { b: 'Activities' }, { b: 'Start' }, { b: 'Finish' }],
    ...[...g].slice(0, 300).map(([w, x]) => [w ? wbsPathName(w, p.wbsNames) : '(no WBS)', x.n, { d: addDays(day0, x.s) }, { d: addDays(day0, Math.max(x.s, x.f - 1)) }]), ...(g.size > 300 ? [['… ' + (g.size - 300) + ' more']] : []), [],
    [{ b: 'Key date' }, { b: 'Activity' }, { b: 'Contract date' }, { b: 'Contract / party' }, { b: 'Completion' }, { b: 'RFD date' }],
    ...keys.map(k => { const d = doneOn(entry, k.act, day0, addDays); return [k.name, k.act, k.contract ? { d: k.contract } : 'n/a', k.party, d ? { d } : '', k.rfd ? { d: k.rfd } : '']; })] };
}

export function compareRows(list: any[], solve: (project: any) => any, cost: ((project: any, res: any) => any) | null = null) {
  const rows = list.map(r => { const res = solve(r.project); return { name: r.name, finish: res.makespan, cost: cost ? cost(r.project, res) : null }; });
  return rows.map((r, i) => ({ ...r, delta: i ? r.finish - rows[0].finish : 0, costDelta: i && r.cost != null && rows[0].cost != null ? r.cost - rows[0].cost : null }));
}
