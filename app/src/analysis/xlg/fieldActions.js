// XLG-132..135 Action register from MOMs (board 54) and XLG-116 / 133 due dates read from text. Pure.
// dueFromText(text, momDate, { linkStart }) -> { iso | null, rule, confirm, ask }: a written date (day before month, as the books write it)
//   or 'w/e <date>' is sure; an ordinal day ('by 5th'), a weekday ('next Mon', 'by Friday') or 'end of <month>' is a proposal a person
//   confirms; an event word ('before tie-in') takes the start of the linked activity; anything else ('ASAP', 'each shift') asks for a date.
// actionRegister(moms, { dataDate, activities }) -> { actions, vessels, fleet }
//   moms: [{ vessel, mom: 'MOM-103', date: ISO, actions: [{ no, text, owner, due (as written), status: 'Open'|'Closed'|'Info', link }] }]
//   One action, one ID for its whole life: matched by its number, else by its text against the vessel's open actions (word overlap
//   >= 0.6). Status is the latest MOM's; closed only when a MOM says closed (never by Solvarium). activities: { id: start ISO }.
// carryInto(actions, vessel, date) -> open actions for the next MOM, overdue first; onGantt(actions, activities, dataDate) -> links;
// actionMarker(ext, dataDate) -> (activityId, startIso) => { n, red, ids } | null: the Gantt row marker of an activity's open actions.
import { textDate, addDays, weekday, dayNo, monthEnd, MONTHS } from './fieldUtil.js';

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export function dueFromText(raw, momDate, { linkStart } = {}) {
  const t = String(raw == null ? '' : raw).trim().toLowerCase().replace(/\s+/g, ' ');
  const out = (iso, rule, confirm = false) => ({ iso, rule, confirm, ask: false });
  const ask = (rule) => ({ iso: null, rule, confirm: false, ask: true });
  if (!t || /^(asap|immediate(ly)?|urgent|tba|tbc|ongoing|each shift|every shift|daily|continuous|-)$/.test(t)) return ask('no date');
  let m = /^(?:w\/e|week ending|w\.e\.?)\s*(.+)$/.exec(t);
  if (m && textDate(m[1], momDate)) return out(textDate(m[1], momDate), 'week ending');
  const bare = t.replace(/^(by|before|on|due|until|not later than|nlt)\s+/, '');
  if (textDate(bare, momDate)) return out(textDate(bare, momDate), 'date');
  m = /^(\d{1,2})(st|nd|rd|th)$/.exec(bare);
  if (m) {
    const d = +m[1]; let y = +momDate.slice(0, 4), mo = +momDate.slice(5, 7);
    for (let k = 0; k < 2; k++) { const iso = textDate(`${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`); if (iso && iso >= momDate) return out(iso, 'day of month', true); mo++; if (mo > 12) { mo = 1; y++; } }
    return ask('to set');
  }
  m = /^(?:next |this |coming )?(sun|mon|tue|wed|thu|fri|sat)[a-z]*$/.exec(bare);
  if (m) { const want = DAYS.indexOf(m[1]); let k = (want - weekday(momDate) + 7) % 7; if (k === 0) k = 7; return out(addDays(momDate, k), 'weekday', true); }
  m = /^end of (?:the )?([a-z]{3})[a-z]*$/.exec(bare);
  if (m && (MONTHS.includes(m[1]) || m[1] === 'mon')) {
    let y = +momDate.slice(0, 4), mo = m[1] === 'mon' ? +momDate.slice(5, 7) : MONTHS.indexOf(m[1]) + 1;
    if (monthEnd(y, mo) < momDate) y++;
    return out(monthEnd(y, mo), 'end of month', true);
  }
  if (/^(before|prior to|after|at|for|ahead of)\b/.test(t) && linkStart) return out(linkStart, 'linked activity');
  return ask('to set');
}

const words = (s) => new Set(String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter(w => w.length > 2));
const overlap = (a, b) => { const A = words(a), B = words(b); if (!A.size || !B.size) return 0; let k = 0; for (const w of A) if (B.has(w)) k++; return k / Math.max(A.size, B.size); };
const norm = (s) => String(s || '').trim();
const statusOf = (s) => /^clos/i.test(s) ? 'Closed' : /^info/i.test(s) ? 'Info' : 'Open';
const vesselKey = (v) => (String(v).split(/\s+/).pop() || 'X')[0].toUpperCase();

export function actionRegister(moms, { dataDate, activities = {} } = {}) {
  const list = [...moms].sort((a, b) => a.vessel < b.vessel ? -1 : a.vessel > b.vessel ? 1 : a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const actions = [], byId = new Map(), momsPer = new Map();
  for (const mom of list) {
    momsPer.set(mom.vessel, (momsPer.get(mom.vessel) || new Set()).add(mom.mom));
    for (const a of mom.actions || []) {
      let act = a.no ? byId.get(mom.vessel + '|' + norm(a.no)) : null;
      if (!act && !a.no) act = actions.filter(x => x.vessel === mom.vessel && x.status === 'Open').map(x => [x, overlap(x.text, a.text)]).filter(([, s]) => s >= 0.6).sort((p, q) => q[1] - p[1]).map(([x]) => x)[0] || null;
      if (!act) {
        const id = a.no ? norm(a.no) : `ACT-${vesselKey(mom.vessel)}-${String(actions.filter(x => x.vessel === mom.vessel).length + 1).padStart(3, '0')}`;
        act = { id, vessel: mom.vessel, raisedMom: mom.mom, raised: mom.date, owner: a.owner || '', text: a.text || '', written: '', due: null, link: null, status: 'Open', closedMom: null, history: [] };
        actions.push(act); byId.set(mom.vessel + '|' + id, act);
      }
      if (a.owner) act.owner = a.owner;
      if (a.link) act.link = a.link;
      if (a.due && !act.written) act.written = String(a.due);
      act.status = statusOf(a.status);
      if (act.status === 'Closed' && !act.closedMom) act.closedMom = mom.mom;
      act.history.push({ mom: mom.mom, date: mom.date, status: act.status, text: a.note || a.text || '' });
    }
  }
  for (const act of actions) {
    act.due = act.status === 'Info' ? null : dueFromText(act.written, act.raised, { linkStart: act.link ? activities[act.link] : undefined });
    const due = act.due && act.due.iso;
    act.late = act.status === 'Open' && due && dataDate && due < dataDate ? dayNo(dataDate) - dayNo(due) : 0;
    for (const h of act.history) if (h.status === 'Open' && due && h.date > due) h.status = 'Overdue';
  }
  const tally = (v) => { const a = actions.filter(x => !v || x.vessel === v); return { actions: a.length, closed: a.filter(x => x.status === 'Closed').length, open: a.filter(x => x.status === 'Open').length, overdue: a.filter(x => x.late > 0).length, info: a.filter(x => x.status === 'Info').length }; };
  const vessels = [...momsPer.keys()].map(v => ({ vessel: v, moms: momsPer.get(v).size, ...tally(v) }));
  return { actions, vessels, fleet: { moms: vessels.reduce((s, v) => s + v.moms, 0), ...tally(null) } };
}

/** open actions of `vessel` for the MOM held on `date`: overdue first (oldest due first), then by due, undated last */
export function carryInto(actions, vessel, date) {
  const open = actions.filter(a => a.vessel === vessel && a.status === 'Open');
  const dueOf = (a) => (a.due && a.due.iso) || '9999-12-31', over = (a) => dueOf(a) < date;
  return open.sort((a, b) => (over(b) - over(a)) || (dueOf(a) < dueOf(b) ? -1 : dueOf(a) > dueOf(b) ? 1 : 0)).map(a => ({ ...a, overdue: over(a) }));
}

/** open actions on the Gantt row they hold; red once the due passes the activity start (or no due, or overdue at the data date) */
export function onGantt(actions, activities, dataDate) {
  return actions.filter(a => a.status === 'Open' && a.link && activities[a.link]).map(a => {
    const due = a.due && a.due.iso, start = activities[a.link];
    return { action: a.id, vessel: a.vessel, activity: a.link, start, due, red: !due || due > start || (!!dataDate && due < dataDate) };
  });
}

/** the MOMs of the field extracts kept on the project (ext F126), in the shape actionRegister reads */
export const momsOf = (extracts = []) => extracts.filter(x => x.mom).map(x => ({ vessel: x.vessel || '-', mom: 'MOM-' + (x.mom.no || x.name), date: x.mom.date, actions: x.mom.actions })).filter(m => m.date);

/** XLG-135 the marker on a Gantt row: (project ext, data date) -> (activity id, start ISO) => { n, red, ids } | null for its open actions */
export function actionMarker(ext, dataDate) {
  const moms = momsOf(((ext || {}).F126 || {}).extracts);
  if (!moms.length) return () => null;
  const by = new Map();
  for (const a of actionRegister(moms, { dataDate }).actions) if (a.status === 'Open' && a.link) by.set(a.link, [...(by.get(a.link) || []), a]);
  return (id, start) => {
    const list = by.get(id);
    if (!list || !start) return null;
    const g = onGantt(list, { [id]: start }, dataDate);
    return { n: g.length, red: g.some(x => x.red), ids: g.map(x => x.action) };
  };
}
