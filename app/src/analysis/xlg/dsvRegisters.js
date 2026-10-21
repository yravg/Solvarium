// XLG-50..57 the DSV book registers (boards 33 / 34): the Spools register linked to the Gantt by spool ID, the flange-class gasket rule and
// computed tie-in counts, removal spools and their events, the spool name-variant merge, the chain per sealine and the lift check, the Punch
// List, the Mech. Connector repair as a fragnet, and the leftover deliverables sheet. Pure; moments are integer minutes (dsvTime.js).
//
// steps (the Gantt rows of spool steps): [{ sealine, code, desc, spool, weight, prog10, prog14, aStart, aFinish, fStart, fFinish }]
// spools: [{ id, sealine, name, from, to, up, down (flange text: '18" SW 900#', 'weld', 'mech. conn.', 'existing'), dry (t | null = TBC), fab,
//   kind new | removal, side export | receiving, events? }]
//
// spoolStatus(spools, steps) -> Map(id -> { status installed | in progress | planned | recovered | wet stored | no step, pct, date, steps })
//   read from the Gantt row(s) linked by spool ID; a removal at 1..99 % is wet stored.
// gasketOf(flange, rules = GASKET_RULES) -> 'R70' | 'R71' | 'CHECK' | null (no flange: weld, mech. conn., existing, blank)
// register(spools, steps) -> rows [{ ...spool, gskUp, gskDown, status, pct, date, style removal | closing | gn | new }] + byLine + total; a spool
//   with no export / receiving side (a book without the Side column) counts in the scope only
// tieInCounts(spools, rules) -> { total, newFlanges, existing, R70, R71, CHECK, risers, plems, bySealine }
// removalLog(spool) -> { events (sorted), weightTbc }
// mergeVariants(mentions, spools) -> Map(registerId -> { spellings: [{ sheet, text, rows }], rows }) a mention goes to the spool of ITS sealine
//   with the same number; the text is normalised (case, spaces, '#', '-', 'CS', 'Sp' / 'Spool').
// spoolChain(spools, sealine) -> [{ id, from, to }] in flow order from the end that no spool flows into; throws on a loop.
// liftCheck(spools, { swl }) -> { heaviest, dry, pct, tbc: [ids] }
// punchSummary(items, { dueBy }) -> { open, closed, dueBy: [no] } (due on or before dueBy)
// closePunch(item, { evidence, by, at }) -> the closed item; refuses without evidence or a name.
// certificates(items, certs) -> [{ sealine, state, carries: [no] }]
// fragnet(def, { predecessorFinish }) -> { steps: [{ no, text, start, finish, float }], summary: { start, finish, hours } } via placeHours:
//   steps chained FS, a step marked SS starts with the summary, the step after it waits for both; the summary starts lag after the predecessor.
// deliverables(rows) -> { rows, received } and archiveSheet(name) -> [{ op: 'hide', sheet }] (an archive never deletes).
import { placeHours } from './dsvGantt.js';

export const GASKET_RULES = [['900#', 'R70'], ['1500#', 'R71']];

export function spoolStatus(spools, steps) {
  const out = new Map();
  for (const sp of spools) {
    const st = steps.filter((s) => s.spool === sp.id);
    if (!st.length) { out.set(sp.id, { status: 'no step', pct: null, date: null, steps: [] }); continue; }
    const w = st.reduce((a, s) => a + s.weight, 0), pct = Math.round((st.reduce((a, s) => a + s.weight * s.prog14, 0) / w) * 10) / 10;
    const done = pct >= 100, date = done ? Math.max(...st.map((s) => s.aFinish ?? -Infinity)) : Math.max(...st.map((s) => s.fFinish ?? -Infinity));
    const status = sp.kind === 'removal' ? (done ? 'recovered' : pct > 0 ? 'wet stored' : 'planned') : done ? 'installed' : pct > 0 ? 'in progress' : 'planned';
    out.set(sp.id, { status, pct, date: Number.isFinite(date) ? date : null, steps: st.map((s) => `${s.sealine}/${s.code}`) });
  }
  return out;
}

export function gasketOf(flange, rules = GASKET_RULES) {
  const f = String(flange ?? '').trim();
  if (!f || /^(weld|existing|mech\.? ?conn\.?|-)$/i.test(f)) return null;
  for (const [has, g] of rules) if (f.includes(has)) return g;
  return 'CHECK';
}

export function register(spools, steps, rules = GASKET_RULES) {
  const st = spoolStatus(spools, steps);
  const rows = spools.map((sp) => ({ ...sp, gskUp: gasketOf(sp.up, rules), gskDown: gasketOf(sp.down, rules), ...st.get(sp.id),
    style: sp.kind === 'removal' ? 'removal' : /closing/i.test(sp.fab) ? 'closing' : /^GN$/i.test(sp.fab) ? 'gn' : 'new' }));
  const byLine = new Map();
  for (const r of rows) {
    const b = byLine.get(r.sealine) || { scope: 0, done: 0, export: [0, 0], receiving: [0, 0], removals: [0, 0] };
    if (r.kind === 'removal') { b.removals[1]++; if (r.status === 'recovered') b.removals[0]++; }
    else { const d = r.status === 'installed'; b.scope++; if (d) b.done++; const s = r.side === 'export' || r.side === 'receiving' ? b[r.side] : null; if (s) { s[1]++; if (d) s[0]++; } }
    byLine.set(r.sealine, b);
  }
  const total = { scope: 0, done: 0, export: [0, 0], receiving: [0, 0], removals: [0, 0] };
  for (const b of byLine.values()) for (const k of ['export', 'receiving', 'removals']) { total[k][0] += b[k][0]; total[k][1] += b[k][1]; }
  for (const b of byLine.values()) { total.scope += b.scope; total.done += b.done; }
  for (const b of [...byLine.values(), total]) { b.remaining = b.scope - b.done; b.pct = b.scope ? Math.round((b.done / b.scope) * 100) : 0; }
  return { rows, byLine, total };
}

const kindOf = (to) => (/^PB-\d+/.test(to) ? 'riser' : /^PLEM/.test(to) ? 'plem' : /^existing|^old/.test(to) ? 'existing' : 'spool');
export function tieInCounts(spools, rules = GASKET_RULES) {
  const c = { total: 0, newFlanges: 0, existing: 0, R70: 0, R71: 0, CHECK: 0, risers: 0, plems: 0, bySealine: {} };
  for (const sp of spools) {
    if (sp.kind !== 'new') continue;
    for (const [fl, to] of [[sp.up, sp.from], [sp.down, sp.to]]) {
      const g = gasketOf(fl, rules);
      if (!g) continue;
      c.total++; c[g]++; c.bySealine[sp.sealine] = (c.bySealine[sp.sealine] || 0) + 1;
      const k = kindOf(to);
      if (k === 'existing') c.existing++; else c.newFlanges++;
      if (k === 'riser') c.risers++;
      if (k === 'plem') c.plems++;
    }
  }
  return c;
}

export function removalLog(spool) {
  return { events: (spool.events || []).slice().sort((a, b) => a.at - b.at), weightTbc: spool.kind === 'removal' && spool.dry == null };
}

const spoolNo = (text) => {
  const t = String(text).toLowerCase().replace(/\bcs\b|\(cs\)/g, ' ').replace(/[#\-_().]/g, ' ').replace(/\s+/g, ' ').trim();
  const m = /^(?:spool|sp)\s*0*(\d+)$/.exec(t) || /^0*(\d+)\s*(?:spool|sp)$/.exec(t) || /^(?:spool|sp)?\s*0*(\d+)\s*(?:spool)?$/.exec(t);
  return m ? +m[1] : null;
};
export function mergeVariants(mentions, spools) {
  const out = new Map(), unmatched = [];
  for (const m of mentions) {
    const n = spoolNo(m.text);
    const sp = n == null ? null : spools.find((s) => s.kind === 'new' && s.sealine === m.sealine && spoolNo(s.name) === n);
    if (!sp) { unmatched.push(m); continue; }
    const e = out.get(sp.id) || { spellings: [], rows: 0 };
    e.spellings.push({ sheet: m.sheet, text: m.text, rows: m.rows, register: !!m.register }); if (!m.register) e.rows += m.rows;
    out.set(sp.id, e);
  }
  return { bySpool: out, unmatched };
}

export function spoolChain(spools, sealine) {
  const line = spools.filter((s) => s.sealine === sealine && s.kind === 'new');
  const code = (s) => s.id.replace(/^SP-/, '');
  const byCode = new Map(line.map((s) => [code(s), s]));
  let cur = line.find((s) => !byCode.has(s.from)) || line[0];
  const out = [], seen = new Set();
  while (cur) {
    if (seen.has(cur.id)) throw new Error(`spool chain ${sealine} loops at ${cur.id}`);
    seen.add(cur.id); out.push({ id: cur.id, from: cur.from, to: cur.to, up: cur.up, down: cur.down });
    cur = byCode.get(cur.to);
  }
  return out;
}

export function liftCheck(spools, { swl }) {
  const neu = spools.filter((s) => s.kind === 'new' && s.dry != null);
  const h = neu.reduce((a, s) => (!a || s.dry > a.dry ? s : a), null);
  return { heaviest: h && h.id, dry: h && h.dry, pct: h ? Math.round((h.dry / swl) * 100) : null, tbc: spools.filter((s) => s.dry == null).map((s) => s.id) };
}

export function punchSummary(items, { dueBy }) {
  const open = items.filter((p) => p.status !== 'CLOSED');
  return { open: open.length, closed: items.length - open.length, dueBy: open.filter((p) => p.due != null && p.due <= dueBy).map((p) => p.no) };
}
export function closePunch(item, { evidence, by, at }) {
  if (!String(evidence || '').trim()) throw new Error(`${item.no}: closing needs evidence (photo or survey)`);
  if (!String(by || '').trim()) throw new Error(`${item.no}: closing needs the name of who closed it`);
  if (!Number.isFinite(at)) throw new Error(`${item.no}: closing needs a date`);
  return { ...item, status: 'CLOSED', evidence, closedBy: by, closedAt: at };
}
export function certificates(items, certs) {
  return certs.map((c) => ({ ...c, carries: items.filter((p) => p.status !== 'CLOSED' && p.related.split(' ')[0] === c.sealine).map((p) => p.no) }));
}

export function fragnet(def, { predecessorFinish }) {
  const H = 60, start = predecessorFinish + (def.inLagH || 0) * H;
  const tasks = def.steps.map(([text, h], i) => ({ id: i + 1, text, dur: h * H, ...(i === 0 ? { snet: start } : {}) }));
  const links = [];
  def.steps.forEach(([, , rel], i) => {
    if (i === 0) return;
    if (rel === 'SS') { links.push({ from: 1, to: i + 1, type: 'SS', lagMin: 0 }); return; }
    links.push({ from: i, to: i + 1, type: 'FS', lagMin: 0 });
    if (def.steps[i - 1][2] === 'SS' && i >= 2) links.push({ from: i - 1, to: i + 1, type: 'FS', lagMin: 0 });
  }); // the step after an SS step waits for the chain before it and for the SS step
  const placed = placeHours({ tasks, links });
  const steps = placed.map((p, i) => ({ no: i + 1, text: tasks[i].text, start: p.start, finish: p.finish, float: p.float }));
  const s = Math.min(...steps.map((x) => x.start)), f = Math.max(...steps.map((x) => x.finish));
  return { steps, summary: { start: s, finish: f, hours: (f - s) / H } };
}

export function deliverables(rows) {
  return { rows: rows.map((r) => ({ ...r, state: r.received != null ? 'received' : 'open' })), received: rows.filter((r) => r.received != null).length };
}
export const archiveSheet = (sheet) => [{ op: 'hide', sheet, state: 'hidden' }];
