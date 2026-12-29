import { chart } from './plannerChart.ts';
import { addDays, daysBetween } from '../xlsxGantt.js';
import type { ReplayModel, ReplayPlanResult, ReplayRow } from './model.ts';
import type { ReviewFont, ReviewPage, ReviewPageItem } from './pdf.ts';

interface Palette {
  paper: string;
  ink: string;
  muted: string;
  line: string;
  green: string;
  rust: string;
  soft: string;
}

interface PageMeta {
  section: string;
  title: string;
  caption: string;
  note: string;
  lines?: string[];
  night?: boolean;
  tag?: string;
}

type PageSlot = ReviewPage | null | { plan: ReplayPlanResult; position: number };

const dark: Palette = { paper: '#0C2C39', ink: '#F7F9F5', muted: '#B7CED1', line: '#345866', green: '#7DE4C5', rust: '#FFB88F', soft: '#193E4C' };
const light: Palette = { paper: '#FBFAF6', ink: '#102F3D', muted: '#526B72', line: '#C7D4D2', green: '#007469', rust: '#A54520', soft: '#E1F0EA' };
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const day = (d: string | null | undefined): string => (d ? `${+d.slice(8)} ${months[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : 'Not set');
const shift = (n: number): string => (n === 0 ? 'No change' : `${Math.abs(n)} ${Math.abs(n) === 1 ? 'day' : 'days'} ${n < 0 ? 'earlier' : 'later'}`);
const signed = (n: number): string => (n > 0 ? '+' : '') + n + ' d';
const pad = (n: number): string => String(n).padStart(2, '0');
const clean = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').replace(/→/g, 'to').trim();
const separate = <T,>(list: T[], by: number): T[][] => Array.from({ length: Math.ceil(list.length / by) }, (_, i) => list.slice(i * by, i * by + by));
const measure = (s: string, f?: ReviewFont): number => Array.from(s).reduce((v, k) => v + (f === 'mono' ? .61 : /[ ilI1.,:;'!|]/.test(k) ? .31 : /[MW@%#]/.test(k) ? .91 : k.charCodeAt(0) > 255 ? 1.03 : /[A-Z]/.test(k) ? .73 : .578), 0);
function fit(str: unknown, size: number, max: number, font: ReviewFont): string {
  const val = clean(str); if (measure(val, font) * size <= max) return val;
  let width = 0, out = '';
  for (const c of val) { width += measure(c, font) * size; if (width + size > max) return out + '...'; out += c; }
  return out;
}
function page(pages: PageSlot[], { section, title, caption, note, lines = [], night = false, tag = 'SCHEDULE REVIEW' }: PageMeta) {
  const c = night ? dark : light, items: ReviewPageItem[] = [];
  const box = (x: number, y: number, w: number, h: number, col = c.line, group = 0) => items.push({ k: 'box', x, y, w, h, col, group });
  const text = (x: number, y: number, str: unknown, size = 23, col = c.ink, font: ReviewFont = 'normal', max = 1364 - x, group = 0) => items.push({ k: 'text', x, y, v: fit(str, size, max, font), size, col, font, max, group });
  const rule = (x: number, y: number, w: number, col = c.line) => box(x, y, w, 1.4, col);
  const line = (x: number, y: number, X: number, Y: number, w: number, col: string, group = 0) => items.push({ k: 'line', x, y, X, Y, w, col, group });
  const small = (x: number, y: number, str: unknown, max: number, col = c.muted) => text(x, y, str, 17, col, 'mono', max);
  const label = (x: number, y: number, str: unknown, max: number, col = c.ink, group = 0) => text(x, y, str, 24, col, 'bold', max, group);
  const row = (x: number, y: number, str: unknown, max: number, col = c.ink, group = 0) => text(x, y, str, 22, col, 'normal', max, group);
  const tone = (n: number): string => (n > 0 ? c.rust : n < 0 ? c.green : c.muted);
  const p: ReviewPage = { section, title, caption, note, lines, night, items, tag }; pages.push(p);
  box(0, 0, 1440, 810, c.paper);
  for (let i = 0; i < 3; i++) box(76 + 8 * i, 34 + i * 8, 24 - i * 3, 5, c.green);
  text(128, 54, 'Solvarium', 24, c.ink, 'bold', 160); small(303, 53, section, 670); small(1080, 53, tag, 284, c.green); rule(76, 81, 1288);
  if (!p.night) { text(76, 164, title, 55, c.ink, 'bold', 1288); text(78, 215, caption, 24, c.muted, 'normal', 1282); }
  rule(76, 731, 1288);
  return { c, box, text, line, rule, small, label, row, tone, p };
}
function cover(pages: PageSlot[], m: ReplayModel): void {
  const { base, plans, title } = m, solo = plans.length === 1, first = plans[0];
  const best = plans.reduce((a, b) => (a.finish <= b.finish ? a : b)), last = plans.reduce((a, b) => (a.finish > b.finish ? a : b));
  const heading = solo ? first.name : `${plans.length} schedule options`;
  const detail = solo ? `${day(first.finish)}  /  ${shift(first.delta)}` : `${day(best.finish)} to ${day(last.finish)}`;
  const { c, box, text, small, rule, line } = page(pages, { night: true, section: 'PLANNING  /  WHAT-IF', title: heading, caption: title, note: `Start with ${base.name}, finishing ${day(base.finish)}. ${solo ? first.name + ' finishes ' + day(first.finish) + '.' : 'The earliest calculated finish is ' + day(best.finish) + ' for ' + best.name + '.'} The dates describe the model, not an approved change.`, lines: [`Reference: ${day(base.finish)}`, detail, `${m.day0} / Day zero`, `${first.engine} / ${first.rows.length} activities`] });
  small(78, 177, 'SCENARIO REVIEW    /    ' + (m.src ? 'WHAT-IF LAB' : 'PLANNER'), 750, c.green);
  text(74, 278, heading, Math.max(40, Math.min(79, 1230 / Math.max(1, measure(heading)))), c.ink, 'bold', 1288);
  text(79, 334, title, 30, c.muted, 'normal', 1260);
  rule(78, 398, 580); small(78, 451, solo ? 'CALCULATED FINISH' : 'FINISH RANGE', 650);
  text(74, 532, solo ? day(first.finish) : day(best.finish), 69, c.ink, 'bold', 660, 1);
  text(78, 588, solo ? shift(first.delta) : 'to ' + day(last.finish), 36, solo && first.delta > 0 ? c.rust : c.green, 'bold', 620, 2);
  text(78, 671, `Reference  /  ${day(base.finish)}`, 24, c.muted, 'normal', 600);
  const rows = first.rows.filter(r => r.dur > 0 && r.end <= first.finish).sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const shown = rows.length > 7 ? Array.from({ length: 7 }, (_, i) => rows[Math.round(i * (rows.length - 1) / 6)]) : rows;
  const span = Math.max(1, daysBetween(m.day0, first.finish) + 1), x = (d: string) => 761 + daysBetween(m.day0, d) / span * 582;
  for (let j = 0; j < 7; j++) line(761 + 97 * j, 417, 761 + 97 * j, 632, 1.3, c.line);
  for (const [i, r] of shown.entries()) {
    const y = 421 + (i + .38) * 205 / shown.length;
    box(x(r.start), y, Math.max(3, x(r.end) - x(r.start) + 582 / span), 12, i % 3 === 0 ? c.green : i % 3 === 1 ? '#589FA7' : '#D4E7E4', i + 1);
  }
  small(762, 670, `${solo ? 'SELECTED ACTIVITIES' : 'FIRST CASE'}   /   ${first.engine.toUpperCase()}   /   ${first.rows.length} ACTIVITIES`, 594);
}
function watched(pages: PageSlot[], m: ReplayModel): void {
  if (!m.target || m.plans.length < 2) return;
  const base = m.base.index.get(m.target);
  for (const [i, group] of separate(m.plans, 6).entries()) {
    const rows: Array<{ name: string; focus: ReplayRow; margin?: number | null }> = [...(base ? [{ name: m.base.name, focus: base }] : []), ...group.map(g => ({ name: g.name, focus: g.focus!, margin: g.margin }))];
    const change = (r: { focus: ReplayRow }): string => (r.focus === base ? 'Reference' : r.focus.old ? signed(r.focus.delta) : 'Added');
    const { c, rule, small, label, row, tone } = page(pages, { section: '02   /   WATCHED ACTIVITY', title: 'When does the watched activity finish?' + (m.plans.length > 6 ? '   /   ' + (i + 1) : ''), caption: m.target + '   /   ' + group[0].focus!.name, note: 'These dates are for the selected activity, not the end of the full schedule. The margin is positive when the activity finishes before the deadline.', lines: rows.map(r => [r.name, day(r.focus.end), change(r), r.margin != null ? 'Margin ' + signed(r.margin) : ''].filter(Boolean).join(' · ')) });
    for (const [x, h] of [[78, 'PLAN'], [587, 'FINISH'], [863, 'SHIFT'], [1103, m.deadline ? 'MARGIN' : 'START']] as const) small(x, 284, h, 245);
    rows.forEach((r, j) => { const y = 338 + j * 54; rule(76, y - 31, 1288); label(78, y, r.name, 489, r.focus === base ? c.green : c.ink, j + 1); row(587, y, day(r.focus.end), 235); label(863, y, change(r), 223, tone(r.focus.delta)); row(1103, y, m.deadline ? signed(daysBetween(r.focus.end, m.deadline)) : day(r.focus.start), 260); });
    if (m.deadline) small(78, 708, 'Margin to ' + day(m.deadline) + '. Positive means time remains.', 1150);
  }
}
function ledger(pages: PageSlot[], m: ReplayModel): void {
  const { base, plans } = m;
  for (const [i, group] of separate(plans, 6).entries()) {
    const rows = [base, ...group];
    const { c, box, small, label, row, rule, tone } = page(pages, { section: '01   /   FINISH COMPARISON', title: plans.length > 6 ? `Finish dates   /   ${i + 1}` : 'How does the finish change?', caption: 'Calendar days against the reference. A negative change means an earlier finish.', lines: rows.map(p => `${p.name} · ${day(p.finish)} · ${signed(p.delta)} · ${p.changed.length} moved`), note: `${base.name} is the reference. A shift counts if either end of an existing activity moves. New and removed activities are recorded separately in dates.xlsx.` });
    const max = Math.max(1, ...rows.map(p => Math.abs(p.delta)));
    for (const [x, h] of [[78, 'PLAN'], [485, 'FINISH'], [706, 'SHIFT'], [899, 'EARLIER'], [1058, 'LATER'], [1242, 'MOVED']] as const) small(x, 287, h, 260);
    rows.forEach((p, j) => {
      const y = 331 + j * 54, d = p.delta * 145 / max; rule(76, y - 29, 1288); label(78, y + 5, p.name, 391, j ? c.ink : c.green, j + 1); row(485, y + 5, day(p.finish), 210); label(706, y + 5, signed(p.delta), 164, tone(p.delta), j + 1);
      box(1015, y - 23, 1.6, 43, c.line); box(1015 + Math.min(0, d), y - 11, Math.max(3, Math.abs(d)), 13, tone(p.delta), j + 1); row(1242, y + 5, String(p.changed.length), 120);
    });
    if (rows.length <= 4) {
      const y = 337 + rows.length * 54; rule(76, y, 1288); small(78, y + 51, 'READING THE COMPARISON', 520, c.green);
      const x = group[0]; label(78, y + 94, group.length > 1 ? 'Each option uses the same reference schedule.' : `${x.changed.length} of ${x.rows.length} current activities move.`, 1240);
      row(78, y + 134, group.length > 1 ? 'Compare execution constraints as well as the finish dates.' : `${x.rows.filter(r => !r.old).length} added, ${x.removed.length} removed. The activity register lists every date.`, 1270, c.muted);
    }
  }
}
const caseTag = (i: number, p: ReplayPlanResult): string => `CASE ${pad(i + 1)}    /    ${p.name}`;
function movement(pages: PageSlot[], m: ReplayModel, x: ReplayPlanResult, i: number): void {
  const rows = (x.changed.length ? x.changed : x.rows.filter(r => !r.old || r.critical)).slice(0, 6);
  if (!rows.length) rows.push(...x.rows.slice(0, 6));
  const from = rows.reduce((d, r) => [r.start, r.old?.start].reduce<string>((a, b) => (b && b < a ? b : a), d), rows[0].start);
  const to = rows.reduce((d, r) => [r.end, r.old?.end].reduce<string>((a, b) => (b && b > a ? b : a), d), from);
  const span = daysBetween(from, to) + 1;
  const { c, box, text, small, row, rule, tone } = page(pages, { section: caseTag(i, x), title: x.changed.length ? 'Which activities move most?' : 'Where does the plan hold?', caption: x.changed.length ? 'Largest finish shifts first. Bars show calendar spans, including non-working days.' : 'No existing start or finish moved. Selected activities are shown below.', note: `Compare ${x.name} against ${m.base.name}. The upper bar is the reference; the lower bar is the case. The figure at right is finish movement, not duration.`, lines: rows.map(r => `${r.name} · ${r.old ? day(r.old.end) : 'Added'} to ${day(r.end)} · ${signed(r.delta)}`) });
  const pos = (d: string): number => 490 + daysBetween(from, d) * 714 / span;
  small(78, 282, 'ACTIVITY', 380); small(490, 282, day(from), 220); small(1050, 282, day(to), 162); small(1265, 282, 'SHIFT', 98);
  rows.forEach((r, j) => {
    const y = 324 + j * Math.min(85, 335 / rows.length); rule(76, y - 25, 1288); row(78, y + 10, r.name, 390, c.ink, j + 1);
    for (const [k, a] of [r.old, r].entries()) if (a) box(pos(a.start), y - 13 + k * 15, Math.max(3.5, pos(a.end) - pos(a.start) + 714 / span), 10, k ? (r.delta > 0 ? c.rust : c.green) : '#92A8AD', j + 1);
    text(1265, y + 9, r.old ? signed(r.delta) : 'New', 22, tone(r.delta), 'bold', 98, j + 1);
  });
  if (rows.length < 4) {
    rule(76, 552, 1288); small(78, 603, 'FINISH DATES', 270, c.green);
    const focus = rows[0]; row(334, 603, focus.name + '   /   ' + (focus.old ? day(focus.old.end) + ' to ' : '') + day(focus.end), 1015);
  }
  box(78, 676, 24, 11, '#92A8AD'); small(115, 689, 'Reference', 179); box(314, 676, 24, 11, c.green); small(351, 689, 'Case', 95); box(470, 676, 24, 11, c.rust); small(508, 689, 'Later finish', 234); small(826, 689, `Showing ${rows.length} of ${x.rows.length} activities`, 535);
}
function curve(pages: PageSlot[], m: ReplayModel, x: ReplayPlanResult, i: number): void {
  const end = x.finish > m.base.finish ? x.finish : m.base.finish, span = Math.max(1, daysBetween(m.day0, end) + 1);
  const series = [m.base, x].map(p => p.rows.filter(r => r.dur > 0).map(r => daysBetween(m.day0, r.end) + 1).sort((a, b) => a - b));
  if (!series.every(a => a.length)) return;
  const steps = Math.min(span, 72);
  const ticks = Array.from({ length: steps + 1 }, (_, j) => Math.round(span * j / steps));
  const points = series.map(a => { let j = 0; return ticks.map(t => { while (j < a.length && a[j] <= t) j++; return j / a.length; }); });
  const check = [...new Set([.25, .5, .75, 1].map(v => Math.max(1, Math.round(v * steps))))];
  const pct = (v: number): string => Math.round(v * 100) + '%';
  const when = (j: number): string => day(addDays(m.day0, ticks[j] - 1));
  const { c, box, text, line, rule, small } = page(pages, { section: caseTag(i, x), title: 'When does the work finish?', caption: 'Share of scheduled work activities finished by each date. Each activity counts once.', note: 'This is a count of planned completions, not earned value or actual progress. Milestones are excluded. Each line uses its own activity count.', lines: check.map(j => `${when(j)} · Reference ${pct(points[0][j])} · Case ${pct(points[1][j])}`) });
  const X = (j: number): number => 165 + 1150 * ticks[j] / span, Y = (v: number): number => 607 - v * 292;
  for (const v of [0, .25, .5, .75, 1]) { rule(165, Y(v), 1150); small(76, Y(v) + 5, pct(v), 81); }
  for (const [k, values] of points.entries()) {
    const color = k ? c.green : '#91A7AE';
    for (let j = 1; j < values.length; j++) line(X(j - 1), Y(values[j - 1]), X(j), Y(values[j]), k ? 5 : 7, color, 1 + k);
    for (const j of check) box(X(j) - 5, Y(values[j]) - 5, 10, 10, color, 1 + k);
  }
  small(166, 643, day(m.day0), 195); small(1167, 643, day(end), 195);
  text(165, 696, `Reference   /   ${series[0].length} work activities`, 21, c.muted, 'bold', 540); text(778, 696, `Case   /   ${series[1].length} work activities`, 21, c.green, 'bold', 552);
}
function detail(pages: PageSlot[], m: ReplayModel, x: ReplayPlanResult, i: number): void {
  const watch = x.focus, ms = x.rows.filter(r => !r.dur && r !== watch && r.id !== 'START').sort((a, b) => Number(b.moved) - Number(a.moved) || (a.end < b.end ? -1 : a.end > b.end ? 1 : 0));
  const rows = [...(watch ? [watch] : []), ...ms].slice(0, 6);
  if (rows.length) {
    const { c, small, row, label, text, box, rule, tone } = page(pages, { section: caseTag(i, x), title: watch && rows.length === 1 ? 'The watched activity' : watch ? 'The watched activity and milestones' : 'Milestone dates', caption: m.deadline ? `Deadline ${day(m.deadline)}. Margin: ${signed(x.margin!)}. Positive means time remains.` : 'Event dates from the schedule. Confirm any contractual dates separately.', note: `${m.src ? 'The lab uses milestone event dates.' : 'A finish milestone is shown on the last day of the work it closes.'} ${watch ? 'The first row is the watched activity.' : 'Moved milestones appear first.'}`, lines: rows.map(r => `${r.name} · ${r.old ? day(r.old.end) : 'Added'} to ${day(r.end)}`) });
    if (rows.length === 1) {
      const r = rows[0]; small(78, 305, r.id, 1250, c.green); text(76, 375, r.name, 47, c.ink, 'bold', 1250);
      const marks: Array<[string, string, string]> = [['REFERENCE', r.old ? day(r.old.end) : 'Added', c.muted], ['CASE', day(r.end), c.ink], ['FINISH CHANGE', r.old ? shift(r.delta) : 'New', tone(r.delta)]];
      for (const [j, [k, v, col]] of marks.entries()) {
        const xx = 78 + j * 432; box(xx, 451, 396, 4, j === 1 ? c.green : c.line); small(xx, 504, k, 396); text(xx, 578, v, 43, col, 'bold', 398, j + 1);
      }
      row(78, 681, 'Case start: ' + day(r.start) + '    /    ' + r.dur + ' working days', 1230, c.muted);
    } else {
      for (const [a, h] of [[78, 'ACTIVITY'], [657, 'REFERENCE'], [892, 'CASE'], [1162, 'SHIFT']] as const) small(a, 285, h, 200);
      rows.forEach((r, j) => { const y = 347 + 59 * j; rule(76, y - 36, 1288); row(78, y, r.name, 555, c.ink, j + 1); row(657, y, r.old ? day(r.old.end) : 'Added', 209); label(892, y, day(r.end), 225, c.green, j + 1); row(1162, y, r.old ? signed(r.delta) : 'New', 190, tone(r.delta)); });
    }
  }
  const gaps: Array<{ name: string; from: string; to: string; days: number; next: string }> = [], lanes = new Map<string, ReplayRow[]>(x.p.resources.map((a: Record<string, any>) => [a.id, []]));
  for (const r of x.rows) if (r.dur > 0) for (const [k, v] of Object.entries((r.a.req || {}) as Record<string, number>)) if (v > 0) lanes.get(k)?.push(r);
  for (const a of x.p.resources) {
    let last: ReplayRow | undefined;
    for (const r of (lanes.get(a.id) || []).sort((b, d) => (b.start < d.start ? -1 : b.start > d.start ? 1 : 0))) {
      if (last && daysBetween(last.end, r.start) > 1) gaps.push({ name: a.name || a.id, from: addDays(last.end, 1), to: addDays(r.start, -1), days: daysBetween(last.end, r.start) - 1, next: r.name });
      if (!last || last.end < r.end) last = r;
    }
  }
  if (!gaps.length) return;
  gaps.sort((a, b) => b.days - a.days);
  const entries = gaps.slice(0, 5);
  const { c, box, small, row, label, rule } = page(pages, { section: caseTag(i, x), title: 'Where are the longest gaps?', caption: 'Calendar gaps between assignments. A gap is not proof of standby or available capacity.', note: `${gaps.length} unassigned intervals found. Check calendars, other commitments and release restrictions before moving work.`, lines: entries.map(g => `${g.name} · ${g.days} d · ${day(g.from)} to ${day(g.to)} · Before ${g.next}`) });
  for (const [a, h] of [[78, 'RESOURCE'], [425, 'UNASSIGNED INTERVAL'], [834, 'DAYS'], [1076, 'NEXT ACTIVITY']] as const) small(a, 282, h, 354);
  entries.forEach((g, j) => { const y = 346 + 68 * j; rule(76, y - 38, 1288); label(78, y, g.name, 330, c.ink, j + 1); row(425, y, day(g.from) + ' to ' + day(g.to), 390); label(834, y, g.days, 75, c.rust); box(912, y - 14, 134 * g.days / gaps[0].days, 11, c.rust, j + 1); row(1076, y, g.next, 285); });
}
function riskPage(pages: PageSlot[], x: ReplayPlanResult, i: number): void {
  const r = x.risk; if (!r?.days) return;
  const q = [2, 10, 16, 18], dateAt = (j: number): string => day(r['p' + j * 5]);
  const { box, text, small, c, rule } = page(pages, { section: caseTag(i, x), title: 'How much finish risk remains?', caption: 'Simulated finish dates for ' + r.tracked + '   /   ' + r.iterations + ' trials   /   Seed ' + r.seed, lines: q.map(j => 'P' + j * 5 + ' · ' + dateAt(j)), note: 'P80 is the first finish date reached by at least 80% of the simulated outcomes. The risk dates describe the tracked endpoint, not a deterministic change to the schedule. The pack reruns all 21 saved percentiles.' });
  const lo = r.days[0], hi = r.days[20], span = Math.max(1, hi - lo);
  q.forEach((j, k) => { const y = 327 + k * 82; rule(76, y - 43, 1288); text(78, y, 'P' + j * 5, 25, c.ink, 'bold', 105); text(225, y, dateAt(j), 26, c.ink, 'bold', 240); box(493, y - 13, 845, 3, c.line); box(493, y - 20, Math.max(4, 845 * (r.days[j] - lo) / span), 16, j === 16 ? c.green : '#91A7AE', k + 1); });
  small(78, 689, 'Bars span the saved 0.1% to 100% finish range.  /  Schedule files use the deterministic plan.', 1280);
}
function basis(pages: PageSlot[], m: ReplayModel, x: ReplayPlanResult, i: number): void {
  const sections: Array<[string, string]> = [];
  if (x.s.note) sections.push(['CASE NOTE', x.s.note]);
  if (x.changes.length) sections.push(['INPUT CHANGES', x.changes.slice(0, 3).join('   /   ') + (x.changes.length > 3 ? `   (+${x.changes.length - 3})` : '')]);
  if (x.cost) {
    const { normal, now, steps } = x.cost;
    const amount = (n: number | null | undefined): string => (n == null ? 'Not priced' : String(Math.round(n * 100) / 100));
    sections.push(['TIME AND COST', steps + ' steps   /   ' + normal.wd + ' to ' + now.wd + ' working days to the cost endpoint.']);
    sections.push(['MODEL TOTAL', amount(normal.total) + ' to ' + amount(now.total) + ' (project cost units).']);
  }
  if (x.risk) {
    const r = x.risk;
    sections.push(['FINISH RISK', `P50: ${day(r.p50)}   /   P80: ${day(r.p80)}   /   ${r.iterations} trials, seed ${r.seed}`]);
    if (r.probability != null) sections.push(['TARGET', `${Math.round(100 * r.probability)}% of modelled outcomes finish by ${day(r.target)}.`]);
  }
  if (m.deadline) sections.push([m.target ? 'WATCH ' + m.target : 'DEADLINE', `${day(m.deadline)}   /   ${Math.abs(x.margin!)} days ${x.margin! < 0 ? 'late' : 'remaining'}`]);
  if (x.verified) sections.push(['SOURCE LAYOUT', `${x.verified} bars checked against the original workbook after reopening.`]);
  if (m.notes.length) sections.push(['BASIS', m.notes.join(' ')]);
  if (x.findings.length) sections.unshift(['REVIEW REQUIRED', x.findings[0] + (x.findings.length > 1 ? ` (+${x.findings.length - 1} more)` : '')]);
  sections.push(['DATE CHECK', `${x.rows.length} activities recalculated. ${x.links} ${x.links === 1 ? 'dependency' : 'dependencies'} checked.`]);
  sections.push(['CALCULATION', `${x.engine}   /   Day zero: ${day(m.day0)}   /   ${m.src ? 'Milestones use the event date.' : 'Closing milestones use the last day of work.'}`]);
  const { c, row, rule, small } = page(pages, { section: caseTag(i, x), title: 'What is behind this result?', caption: `${x.engine}  /  ${x.changes.length} recorded input ${x.changes.length === 1 ? 'change' : 'changes'}  /  ${x.findings.length} ${x.findings.length === 1 ? 'item' : 'items'} to review`, note: sections.map(([h, v]) => `${h}: ${v}`).join('\n'), lines: sections.map(([h, v]) => `${h}: ${v}`) });
  sections.slice(0, 5).forEach(([key, v], j) => {
    const y = 292 + j * 83; rule(76, y - 28, 1288); small(78, y + 8, key, 263, key === 'REVIEW REQUIRED' ? c.rust : c.green);
    const s = clean(v), str = fit(s, 22, 972, 'normal');
    if (str === s) row(369, y + 8, s, 990, c.ink, j + 1);
    else { const n = Math.max(str.lastIndexOf(' '), Math.floor(str.length * .72)); row(369, y, s.slice(0, n), 990, c.ink, j + 1); row(369, y + 29, s.slice(n), 990, c.ink, j + 1); }
  });
  small(78, 704, 'Full detail: speaker notes and dates.xlsx', 1270);
}
function close(pages: PageSlot[], m: ReplayModel, id: string): void {
  const count = m.plans.reduce((s, p) => s + p.findings.length, 0);
  const checks: Array<[string, string, string]> = [['01', 'Review the dates', count ? `Resolve ${count} flagged ${count === 1 ? 'item' : 'items'} in the register before relying on the dates.` : 'Confirm real access, handovers and resource availability.'], ['02', 'Keep the evidence', 'Keep the full ZIP private. It includes the source inputs.'], ['03', 'Repeat the run', 'In What-if lab, select Rebuild pack and open the ZIP or case.json.']];
  const { c, text, rule, small, row } = page(pages, { section: 'DECISION  /  NEXT STEPS', title: 'Before adopting a schedule', caption: 'This review does not update the live project.', night: true, note: `Use a trusted copy of the saved case. Solvarium recalculates the dates and compares the output bytes. The checksum detects differences, not the identity of the author. Case ID: ${id}`, lines: checks.map(([, a, b]) => a + ': ' + b) });
  text(74, 199, 'Before adopting a schedule', 64, c.ink, 'bold', 1288);
  text(78, 258, 'This review does not update the live project.', 29, c.muted);
  for (const [j, [n, h, v]] of checks.entries()) {
    const y = 360 + j * 95; rule(76, y - 47, 1288); small(78, y, n, 66, c.green); text(158, y + 1, h, 27, c.ink, 'bold', 332, j + 1); row(515, y, v, 849, c.muted, j + 1);
  }
  small(78, 672, 'REPLAY ID    /    ' + id.slice(0, 24).toUpperCase(), 1000, c.green);
}
export function pagesFor(m: ReplayModel, id: string, template?: string): ReviewPage[] {
  const pages: PageSlot[] = []; if (!template) cover(pages, m); else pages.push(null); ledger(pages, m); watched(pages, m);
  for (const [i, x] of m.plans.entries()) {
    const n = m.position ?? i;
    riskPage(pages, x, n); if (!template) movement(pages, m, x, n); else pages.push({ plan: x, position: n }); curve(pages, m, x, n); detail(pages, m, x, n); basis(pages, m, x, n);
  }
  close(pages, m, id);
  for (const [i, p] of pages.entries()) {
    if (template && (!p || 'plan' in p)) {
      const a = (p && 'plan' in p ? p.plan : null) || m.plans[0], solo = m.plans.length === 1;
      const rows = p ? [...a.changed, ...a.rows.filter(r => !r.moved)] : [...a.rows].sort((u, v) => (u.start < v.start ? -1 : u.start > v.start ? 1 : 0));
      const summary: Array<[string, string | number] | [string, string | number, string]> | undefined = p ? undefined : [['REFERENCE', day(m.base.finish)], ['CASE FINISH', day(a.finish)], ['FINISH SHIFT', signed(a.delta), a.delta > 0 ? 'loss' : a.delta < 0 ? 'gain' : 'ink'], ['MOVED', a.changed.length], ['ACTIVITIES', a.rows.length]];
      pages[i] = chart({ section: p && 'plan' in p ? caseTag(p.position, a) : 'SOLVARIUM   /   ' + (solo ? 'SCHEDULE REVIEW' : 'FIRST OF ' + m.plans.length + ' OPTIONS') + '   /   ' + a.engine.toUpperCase(), title: p ? (a.changed.length ? 'Largest finish shifts first' : 'Activity dates against reference') : a.name, source: m.title + '   /   ' + id.slice(0, 12) + '   /   Model dates, not approval', rows, summary, cover: !p, template, number: i + 1, count: pages.length }) as ReviewPage;
      continue;
    }
    const rp = p as ReviewPage;
    const col = (rp.night ? dark : light).muted;
    rp.items.push({ k: 'text', x: 78, y: 776, v: fit(m.title + '   /   ' + id.slice(0, 12), 17, 1110, 'mono'), size: 17, col, font: 'mono', max: 1110, group: 0 }, { k: 'text', x: 1260, y: 776, v: pad(i + 1) + ' / ' + pad(pages.length), size: 17, col, font: 'mono', max: 104, group: 0 });
  }
  return pages as ReviewPage[];
}
export function briefFor(m: ReplayModel, pages: ReviewPage[], id: string): string {
  return [m.title, 'SOLVARIUM  /  SCENARIO REVIEW', 'Case SHA-256: ' + id, `Project origin: ${m.day0}    Reference: ${m.base.name} / ${m.base.finish} (${m.base.engine})`, m.src ? 'Last occupied day; milestones on the event date.' : 'Finish milestones close on the last day of work.',
    ...pages.map((p, i) => `\n${pad(i + 1)}   ${p.section}\n${p.title}\n${p.caption}\n${p.lines.map(v => '- ' + v).join('\n')}\nNotes: ${p.note}`),
    '\nCASE REGISTER', ...m.plans.map((p, i) => `${pad((m.position ?? i) + 1)}/  ${p.name} | ${p.engine} | ${p.finish} | ${signed(p.delta)} | ${p.changed.length} moved\n${[...p.changes, ...p.findings].join('\n')}`),
    'Rebuild: What-if lab > Rebuild pack > select the original ZIP or case.json. Only use trusted inputs. SHA-256 is not a signature.',
    'The SLV contains the model and the selected placement in extensions.scenarioPlan. Reopen case.json to reproduce the exact engine and order. The XER is a day-grid exchange, not a P6 recalculation guarantee. Its header date is the project origin.', ''].join('\n');
}
