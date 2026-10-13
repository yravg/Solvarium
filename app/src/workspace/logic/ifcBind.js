// I-09 IFC 4D binding, the part that needs no 3D engine: read the element list of an IFC file (STEP text), group the elements, bind each group to an
// activity, and say for a date which groups are done, in progress or not started. Nothing here draws geometry and nothing changes the schedule.
//   readIfc(text)                     -> { schema, total, groups: [{ key, name, cls, n }], skipped }
//   autoBind(groups, activities)      -> { [groupKey]: activityId }   by words of the group name and the class
//   bindRows(groups, bind, activities)-> [{ ...group, activity, state: 'bound' | 'unbound' | 'stale' }] and counts
//   stateAt(activity, cpm, day)       -> 'done' | 'progress' | 'notstarted'
// ASSUMED (Spider's IFC 4D layout and an IFC reader are not documented or chosen): STEP text (.ifc) only, no IFCZIP / ifcXML; an element is an entity of a
// building-element class whose 3rd attribute is its name; a group is class + name with trailing instance numbers cut; a bound activity is done at its finish.
export const MAX_BYTES = 25 * 1024 * 1024;
const ELEMENT = /^IFC(?:BUILDINGELEMENTPROXY|WALL|WALLSTANDARDCASE|COLUMN|COLUMNSTANDARDCASE|BEAM|BEAMSTANDARDCASE|SLAB|SLABSTANDARDCASE|FOOTING|PILE|MEMBER|MEMBERSTANDARDCASE|PLATE|PLATESTANDARDCASE|ROOF|STAIR|STAIRFLIGHT|RAMP|RAMPFLIGHT|DOOR|WINDOW|CURTAINWALL|COVERING|RAILING|BUILDINGELEMENTPART|REINFORCINGBAR|REINFORCINGMESH|PIPESEGMENT|DUCTSEGMENT|CABLECARRIERSEGMENT|FURNISHINGELEMENT|CIVILELEMENT|GEOGRAPHICELEMENT|EARTHWORKSELEMENT|PAVEMENT|KERB|RAIL|TRACK|BEARING|SIGN|SIGNAL|DEEPFOUNDATION|BUILTELEMENT)$/;
export const classLabel = (cls) => { const s = String(cls || '').replace(/^IFC/i, ''); return 'Ifc' + s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(); };

// the first `n` top-level attributes of one STEP entity, from just after its '(': a string as text, anything else (#ref, $, *, a list) as null.
// -> { out, end }: `end` is where the scan stopped, so the caller resumes there (an unclosed list on every line would otherwise be re-read to the end of the file
// once per entity); a single entity is read for at most SCAN characters.
const SCAN = 100000;
function attrs(t, i, n) {
  const out = [], stop = Math.min(t.length, i + SCAN); let depth = 0;
  while (i < stop && out.length < n) {
    const c = t[i];
    if (c === "'") {
      let s = ''; i++;
      while (i < t.length) { if (t[i] === "'") { if (t[i + 1] === "'") { s += "'"; i += 2; continue; } break; } s += t[i++]; }
      i++; if (!depth) out.push(s);
    } else if (c === '(') { depth++; i++; }
    else if (c === ')') { if (!depth) break; i++; if (!--depth) out.push(null); }
    else if (c === ',' || /\s/.test(c)) i++;
    else { while (i < t.length && !/[,()'\s]/.test(t[i])) i++; if (!depth) out.push(null); }
  }
  return { out, end: i };
}
const groupName = (name) => String(name || '').replace(/[\s:#_-]*\d+$/, '').replace(/[\s:#_-]*\d+$/, '').trim();

export function readIfc(text) {
  const src = String(text || '');
  if (src.length > MAX_BYTES) throw new Error('too large');
  if (!/^\s*ISO-10303-21/.test(src.slice(0, 200)) || !/FILE_SCHEMA\s*\(\s*\(\s*'IFC/i.test(src.slice(0, 20000))) throw new Error('not an IFC STEP file');
  const schema = (src.slice(0, 20000).match(/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i) || [])[1] || '';
  const groups = new Map(); let total = 0, skipped = 0;
  const re = /#\d+\s*=\s*(IFC[A-Z0-9]+)\s*\(/g; let m;
  while ((m = re.exec(src))) {
    if (!ELEMENT.test(m[1])) continue;
    const { out: a, end } = attrs(src, re.lastIndex, 3);   // GlobalId, OwnerHistory, Name
    re.lastIndex = Math.max(re.lastIndex, end);
    if (a.length < 3) { skipped++; continue; }
    const cls = classLabel(m[1].replace(/STANDARDCASE$/, '')), name = groupName(a[2]) || '(no name)', key = cls + '|' + name;
    const g = groups.get(key) || { key, name, cls, n: 0 }; g.n++; groups.set(key, g); total++;
    if (groups.size > 5000) throw new Error('too many element groups');
  }
  return { schema, total, groups: [...groups.values()].sort((x, y) => x.cls.localeCompare(y.cls) || x.name.localeCompare(y.name)), skipped };
}

// ---------------------------------------------------------------- binding
const words = (s) => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 3).map(w => w.replace(/(?<!s)s$/, ''));
/** group -> activity by shared words: a group takes the activity that holds at least half of its words and holds the most; a tie binds nothing */
export function autoBind(groups, activities) {
  const act = activities.filter(a => a.dur > 0 || a.dur === 0).map(a => ({ id: a.id, w: new Set(words(a.name + ' ' + a.id)) })), out = {};
  for (const g of groups) {
    const gw = [...new Set(words(g.name + ' ' + g.cls.slice(3)))], need = Math.max(1, Math.ceil(gw.length / 2));
    let best = 0, who = null, tie = false;
    for (const a of act) { const s = gw.filter(w => a.w.has(w)).length; if (s > best) { best = s; who = a.id; tie = false; } else if (s === best && s > 0) tie = true; }
    if (who && best >= need && !tie) out[g.key] = who;
  }
  return out;
}
export function bindRows(groups, bind, activities) {
  const by = new Map(activities.map(a => [a.id, a])), b = bind || {};
  const rows = groups.map(g => { const a = b[g.key] ? by.get(b[g.key]) : null; return { ...g, activity: b[g.key] || '', state: !b[g.key] ? 'unbound' : a ? 'bound' : 'stale' }; });
  const sum = (st) => rows.filter(r => r.state === st).reduce((s, r) => s + r.n, 0);
  return { rows, bound: sum('bound'), unbound: sum('unbound') + sum('stale'), total: rows.reduce((s, r) => s + r.n, 0) };
}

// ---------------------------------------------------------------- 4D
/** the schedule dates only: the activity as the CPM places it (S start index, F exclusive finish index); a milestone is done on its day */
export function stateAt(activity, cpm, day) {
  if (!activity || !cpm || !cpm.S || cpm.S[activity.id] == null) return 'notstarted';
  const s = cpm.S[activity.id], f = cpm.F[activity.id] == null ? s : cpm.F[activity.id];
  if (activity.dur === 0 || f <= s) return day >= s ? 'done' : 'notstarted';
  return day >= f ? 'done' : day >= s ? 'progress' : 'notstarted';
}
export function fourD(rows, activities, cpm, day) {
  const by = new Map(activities.map(a => [a.id, a])), out = { done: 0, progress: 0, notstarted: 0, unbound: 0 };
  const list = rows.map(r => { const st = r.state === 'bound' ? stateAt(by.get(r.activity), cpm, day) : 'unbound'; out[st] += r.n; return { key: r.key, name: r.name, cls: r.cls, n: r.n, activity: r.activity, st }; });
  return { list, counts: out };
}
