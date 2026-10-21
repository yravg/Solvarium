// XLG-124..127 Downtime by cause across vessels (board 52). Pure.
// downtimeEvents(rows, { causes }) -> { events, droppedSheets, spellings, unlisted }
//   rows: [{ vessel, date: ISO, from: 'hh:mm', to: 'hh:mm', cause (as reported), critical: 'Y'|'N'|bool, weather: 'Agreed'|'Not agreed'|''|null,
//            platform, source (DPR no.), sheet (summary sheet name, optional), response (Operator response line, kept) }]
//   One event per row; hours from from / to, a 'to' at or before 'from' runs past midnight. Cause -> canonical cause by the cause list, then the
//   alias map (trailing spaces, case, the client's name for the Operator), then keywords (unlisted, flagged). Group -> account: Weather and
//   Operator causes go to the Operator, Contractor and Equipment causes to the Contractor. Copies of one summary sheet ('DOWNTIME (1)',
//   'DOWNTIME (2)') are read once per vessel. "Agreed" is never decided here: it comes from the row (the Operator response, set by a person).
// downtimeSummary(events, { calendar: { vessel: hours }, reported: { vessel: hours } }) -> campaigns, per day critical / non-critical,
//   claimable standby, balance checks. Hours to 2 decimals, percentages to 0.1.
import { span, h2, r1 } from './fieldUtil.js';

export const GROUPS = ['Weather', 'Operator', 'Contractor', 'Equipment'];
const ACCOUNT = { Weather: 'Operator', Operator: 'Operator', Contractor: 'Contractor', Equipment: 'Contractor' };
export const DEFAULT_CAUSES = {
  list: [['WEATHER', 'Weather'], ['STAND BY - CPY', 'Weather'], ['OPERATOR STANDBY', 'Operator'], ['STAND BY - CTR', 'Contractor'], ['EQUIPMENT', 'Equipment'],
    ['BREAKDOWN ROV', 'Equipment'], ['TENSIONER', 'Equipment'], ['WELDING REPAIR', 'Contractor'], ['ANCHOR HANDLING', 'Contractor']].map(([cause, group]) => ({ cause, group })),
  aliases: { 'OPR B': 'OPERATOR STANDBY', 'OPERATOR B': 'OPERATOR STANDBY', 'STANDBY - CPY': 'STAND BY - CPY' },
};
const KEYWORDS = [[/WEATHER|\bWOW\b|\bHS\b|SWELL/, 'Weather'], [/STAND ?BY.*(CPY|COMPANY|OPERATOR|CLIENT)|OPERATOR|PERMIT/, 'Operator'],
  [/BREAKDOWN|EQUIPMENT|TENSIONER|CRANE|\bROV\b|WINCH|FAULT/, 'Equipment']];
const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toUpperCase();
const flagY = (v) => v === true || /^(y|yes|1|true)$/i.test(String(v == null ? '' : v).trim());
function weatherFlag(v) {
  const t = String(v == null ? '' : v).trim().toLowerCase();
  if (!t) return 'open';
  if (/^(not|n\b|no\b|disagree)/.test(t)) return 'not agreed';
  if (/^(agreed|y|yes|a)$/.test(t)) return 'agreed';
  return 'open';
}

/** raw cause -> { cause, group, unlisted } */
export function mapCause(raw, causes = DEFAULT_CAUSES) {
  const n = norm(raw), byName = new Map(causes.list.map(c => [norm(c.cause), c]));
  const hit = byName.get(n) || byName.get(norm(causes.aliases[n]));
  if (hit) return { cause: hit.cause, group: hit.group, unlisted: false };
  // a listed cause followed by a detail in brackets or after a space ('WELDING REPAIR (PILE)'), else keywords
  const pre = [...byName.keys()].filter(k => n.startsWith(k + ' ')).sort((a, b) => b.length - a.length)[0];
  if (pre) { const c = byName.get(pre); return { cause: n, group: c.group, unlisted: true, parent: c.cause }; }
  const kw = KEYWORDS.find(([re]) => re.test(n));
  return { cause: n, group: kw ? kw[1] : 'Contractor', unlisted: true };
}

export function downtimeEvents(rows, { causes = DEFAULT_CAUSES } = {}) {
  // one copy per summary-sheet stem and vessel: 'DOWNTIME (2)' is a copy of 'DOWNTIME'
  const stem = (s) => String(s || '').replace(/\s*\(\d+\)\s*$/, '').trim().toUpperCase();
  const keep = new Map(), droppedSheets = [];
  for (const r of rows) {
    if (!r.sheet) continue;
    const k = r.vessel + '|' + stem(r.sheet), cur = keep.get(k);
    if (cur == null || String(r.sheet) < cur) keep.set(k, String(r.sheet));
  }
  const events = [], spell = new Map(), unlisted = new Set(), problems = [];
  for (const r of rows) {
    if (r.sheet && keep.get(r.vessel + '|' + stem(r.sheet)) !== String(r.sheet)) { if (!droppedSheets.includes(r.vessel + ' ' + r.sheet)) droppedSheets.push(r.vessel + ' ' + r.sheet); continue; }
    const min = span(r.from, r.to);
    if (min == null) { problems.push({ source: r.source, reason: 'time' }); continue; }
    const m = mapCause(r.cause, causes);
    if (String(r.cause) !== m.cause && !m.unlisted) spell.set(String(r.cause), m.cause);
    if (m.unlisted) unlisted.add(m.cause);
    events.push({
      vessel: r.vessel, date: r.date, from: r.from, to: r.to, min, hours: h2(min), reported: String(r.cause), cause: m.cause, group: m.group,
      account: ACCOUNT[m.group], critical: flagY(r.critical), weather: m.group === 'Weather' ? weatherFlag(r.weather) : null,
      platform: r.platform || '', source: r.source || '', response: r.response || '', unlisted: m.unlisted,
    });
  }
  return { events, droppedSheets, problems, spellings: [...spell].map(([raw, cause]) => ({ raw, cause })), unlisted: [...unlisted] };
}

export function downtimeSummary(events, { calendar = {}, reported = {} } = {}) {
  const vessels = [...new Set(events.map(e => e.vessel))];
  const sum = (list) => list.reduce((a, e) => a + e.min, 0);
  const campaigns = vessels.map(v => {
    const ev = events.filter(e => e.vessel === v), down = sum(ev), wx = ev.filter(e => e.group === 'Weather');
    const by = {
      wxAgreed: h2(sum(wx.filter(e => e.weather === 'agreed'))), wxOpen: h2(sum(wx.filter(e => e.weather !== 'agreed'))),
      operator: h2(sum(ev.filter(e => e.group === 'Operator'))), contractor: h2(sum(ev.filter(e => e.group === 'Contractor'))), equipment: h2(sum(ev.filter(e => e.group === 'Equipment'))),
    };
    const cal = calendar[v] || 0;
    return { vessel: v, events: ev.length, calendarH: cal, downH: h2(down), pctCal: cal ? r1(down / 60 / cal * 100) : null, weatherH: h2(sum(wx)), pctWeather: down ? r1(sum(wx) / down * 100) : null, byAccount: by,
      criticalH: h2(sum(ev.filter(e => e.critical))), nonCriticalH: h2(sum(ev.filter(e => !e.critical))) };
  });
  const perDay = Object.fromEntries(vessels.map(v => {
    const days = new Map();
    for (const e of events) if (e.vessel === v) { const d = days.get(e.date) || { date: e.date, critical: 0, nonCritical: 0 }; d[e.critical ? 'critical' : 'nonCritical'] += e.min; days.set(e.date, d); }
    return [v, [...days.values()].sort((a, b) => a.date < b.date ? -1 : 1).map(d => ({ date: d.date, critical: h2(d.critical), nonCritical: h2(d.nonCritical) }))];
  }));
  const claims = vessels.map(v => {
    const ev = events.filter(e => e.vessel === v);
    const claimable = sum(ev.filter(e => (e.group === 'Weather' && e.weather === 'agreed') || e.group === 'Operator'));
    const notAgreed = ev.filter(e => e.weather === 'not agreed'), open = ev.filter(e => e.weather === 'open');
    return { vessel: v, claimable: h2(claimable), days: r1(claimable / 60 / 24), notAgreed: h2(sum(notAgreed)), open: h2(sum(open)), toResolve: h2(sum(notAgreed) + sum(open)),
      resolve: [...notAgreed, ...open].map(e => ({ date: e.date, from: e.from, to: e.to, hours: e.hours, weather: e.weather, source: e.source, response: e.response })) };
  });
  const balance = vessels.map(v => {
    const s = h2(sum(events.filter(e => e.vessel === v))), rep = reported[v];
    return { vessel: v, sum: s, reported: rep == null ? null : rep, ok: rep == null || Math.abs(rep - s) < 0.005 };
  });
  return { campaigns, perDay, claims, balance };
}
