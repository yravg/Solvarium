// Report review, approval and distribution (RPT-004) and the decision tracker (RPT-006). Pure: no sending happens here. A channel is a function the host
// passes in (mail exists in server/mail.mjs; Slack, Teams and SharePoint are not built), so a channel without a sender is refused, never faked as sent.
//   item: { id, title, author, state: 'draft' | 'in_review' | 'approved' | 'distributed', approver?, history: [{ at, by, to, note }] }
const NEXT = { draft: ['in_review'], in_review: ['draft', 'approved'], approved: ['draft', 'distributed'], distributed: [] };
export const CHANNELS = ['email', 'slack', 'teams', 'discord', 'sharepoint']; // FEAT-11: discord (alerts/notify.js discordPayload)
export const newItem = (id, title, author) => ({ id, title, author, state: 'draft', history: [] });

/** Move an item one step. Approving needs a person other than the author; an edit sends it back to draft. Returns { ok, item } or { ok: false, error }. */
export function transition(item, to, by, at, note = '') {
  if (!(NEXT[item.state] || []).includes(to)) return { ok: false, error: `cannot go from ${item.state} to ${to}` };
  if (!by) return { ok: false, error: 'say who is making the change' };
  if (to === 'approved' && by === item.author) return { ok: false, error: 'the author cannot approve their own report' };
  const next = { ...item, state: to, history: [...item.history, { at, by, to, note }] };
  if (to === 'approved') next.approver = by; else if (to === 'draft') delete next.approver;
  return { ok: true, item: next };
}

/** Distribute an approved item through the given senders { channel: async (item, to) => void }. Only an approved item goes; a channel with no sender is
 *  reported as not sent. The item becomes 'distributed' when at least one channel sent. -> { ok, item, sent: [channel], failed: [{ channel, error }] } */
export async function distribute(item, targets, senders, by, at) {
  if (item.state !== 'approved') return { ok: false, error: 'only an approved report can be distributed', sent: [], failed: [] };
  const sent = [], failed = [];
  for (const t of targets) {
    const send = senders && senders[t.channel];
    if (!CHANNELS.includes(t.channel) || typeof send !== 'function') { failed.push({ channel: t.channel, error: 'no sender is set up for this channel' }); continue; }
    try { await send(item, t.to); sent.push(t.channel); } catch (e) { failed.push({ channel: t.channel, error: e.message }); }
  }
  if (!sent.length) return { ok: false, error: 'nothing was sent', sent, failed, item };
  return { ok: true, item: transition(item, 'distributed', by, at, 'sent: ' + sent.join(', ')).item, sent, failed };
}

// ---- fixed cadence: { every: 'day' | 'week' | 'month', weekday?: 0-6 (Sunday = 0), day?: 1-28, hour?: 0-23 } in UTC
const startOfDay = (ms) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
/** The first slot strictly after `from` (ms). null for a cadence that is not understood. */
export function nextDue(c, from) {
  if (!c || !['day', 'week', 'month'].includes(c.every)) return null;
  const hour = Number.isInteger(c.hour) && c.hour >= 0 && c.hour < 24 ? c.hour : 8, H = hour * 3600000, D = 86400000, day0 = startOfDay(from);
  for (let i = 0; i < 400; i++) {
    const t = day0 + i * D, d = new Date(t);
    const hit = c.every === 'day' || (c.every === 'week' && d.getUTCDay() === (c.weekday ?? 1)) || (c.every === 'month' && d.getUTCDate() === Math.min(28, Math.max(1, c.day || 1)));
    if (hit && t + H > from) return t + H;
  }
  return null;
}
/** Schedules { id, cadence, lastAt?, created? } whose next slot after the last send has passed by `now`: [{ id, due }]. */
export const dueNow = (schedules, now) => schedules.map(s => ({ id: s.id, due: nextDue(s.cadence, s.lastAt ?? s.created ?? 0) })).filter(x => x.due != null && x.due <= now);

// ------------------------------------------------------------------------------------------------ RPT-006 decision tracker
const DAY = 86400000, ms = (iso) => (iso ? Date.parse(iso.length === 10 ? iso + 'T00:00:00Z' : iso) : null);
/** decisions: [{ id, title, firstVisible, informed?, approved?, costPerDay? }] (ISO dates). Pending = not approved. Age runs from first visible to the approval, or to `now`.
 *  The cost of waiting is the planner's own per-day figure times age; with no figure it is null (nothing is estimated for them). */
export function trackDecisions(decisions, now) {
  const rows = decisions.map(d => {
    const a = ms(d.firstVisible), end = ms(d.approved), age = a == null ? null : Math.max(0, Math.floor(((end ?? now) - a) / DAY));
    return { id: d.id, title: d.title, firstVisible: d.firstVisible || null, informed: d.informed || null, approved: d.approved || null, pending: !d.approved, ageDays: age,
      informedAfterDays: a != null && ms(d.informed) != null ? Math.max(0, Math.floor((ms(d.informed) - a) / DAY)) : null,
      waitCost: d.costPerDay != null && age != null ? Math.round(d.costPerDay * age) : null, costIsEstimate: d.costPerDay != null };
  });
  const pend = rows.filter(r => r.pending).sort((x, y) => (y.ageDays ?? -1) - (x.ageDays ?? -1) || String(x.id).localeCompare(String(y.id)));
  return { rows: [...pend, ...rows.filter(r => !r.pending)], pending: pend.length, oldest: pend[0] ? pend[0].id : null, totalWaitCost: pend.some(r => r.waitCost != null) ? pend.reduce((s, r) => s + (r.waitCost || 0), 0) : null };
}
