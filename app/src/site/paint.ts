// G36 site canvas: colour, days, timelapse, group / filter and the drawn sequence as schedule links (C-05 apply, C-06, C-07, C-08). Pure.
// Reads the project and ONE cpm ({ S, F } per activity on the day grid, the one the Gantt shows, or a solution's own); never solves.
//   blockSpan(project, cpm, block)  -> { start, finish, calendar, working } | null   calendar = finish - start; working = wdBetween on the project calendar
//   blockPaint(project, cpm, canvas, { by, day }) -> { blocks: [{ id, key, label, colour, state, start, finish, calendar, working }], legend: [{ key, label, colour }] }
//     by crew | equipment | material: the resource of that kind with the most demand (qty x duration) on the block's tasks; ties go to the
//     first in project.resources. by status: done | progress | notstarted | unlinked on `day`. No demand = no key, neutral colour.
//     ASSUMED: a resource with no `kind` is a crew (engine resources are labour by default); kind 'labor' / 'labour' also read as crew.
//   blockStateAt(project, cpm, block, day) all tasks done = done, none started = notstarted, else progress; no tasks = unlinked.
//   stepDay(day, unit, dir, last) / frameDays(last, unit)  Day = 1, Week = 7, Month = 30 days, clamped to 0..last (same steps as the BIM 4D play).
//   groupByBlock(project, canvas) -> { groups: [{ id, name, ids }], ungrouped }   a task on two blocks is in both groups.
//   filterByBlocks(project, canvas, blockIds) -> Set of activity ids, or null when no block is ticked (no filter). Nothing is deleted.
//   sequenceLinks(project, cpm, canvas) / applySequence: a line A -> B becomes one FS link from the task of A that finishes last to the task
//     of B that starts first (ASSUMED: the design draws lines, not task pairs). Same task, existing link, loop, or a block with no scheduled
//     task is skipped and reported. applySequence returns a NEW project for api.commit (one Undo); it never writes the open one.
import { stateAt } from '../workspace/logic/ifcBind.ts';
import { wdBetween } from '../engine/engine.js';
import { addLink } from '../workspace/logic/selectionOps.js';
import { SC_HEX } from './tokens.ts';

export const STATUS_COLOURS: Record<string, string> = { done: SC_HEX.done, progress: SC_HEX.progress, notstarted: SC_HEX.idle, unlinked: SC_HEX.unlinked, none: SC_HEX.idle };
const lum = (rgb: number[]): number => { const [r, g, b] = rgb.map(v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const hexRgb = (hex: string): number[] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
export function readable(hex: string): { fill: string; fg: string } {
  let rgb = /^#[0-9a-f]{6}$/i.test(hex) ? hexRgb(hex) : hexRgb(SC_HEX.idle);
  const dark = lum(hexRgb(SC_HEX.fgOnLight));
  for (let n = 0; ; n++) {
    const l = lum(rgb), w = 1.05 / (l + 0.05), d = (l + 0.05) / (dark + 0.05);
    if (Math.max(w, d) >= 4.5 || n >= 10) {
      const fill = '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
      return { fill, fg: w >= d ? SC_HEX.fgOnDark : SC_HEX.fgOnLight };
    }
    rgb = rgb.map(v => Math.round(v * 0.92));
  }
}
const PALETTE = SC_HEX.palette;
const STEP: Record<string, number> = { day: 1, week: 7, month: 30 };

const actsOf = (project: any): Map<string, any> => new Map(((project && project.activities) || []).map((a: any) => [a.id, a]));
const scheduled = (cpm: any, a: any): boolean => Boolean(a && cpm && cpm.S && cpm.F && cpm.S[a.id] != null && cpm.F[a.id] != null);
const calOf = (project: any) => (project && project.calendars && project.calendars[project.defaultCal]) || null;

export function blockSpan(project: any, cpm: any, block: any) {
  const by = actsOf(project);
  let start = Infinity, finish = -Infinity;
  for (const id of (block && block.tasks) || []) {
    const a = by.get(id);
    if (!scheduled(cpm, a)) continue;
    start = Math.min(start, cpm.S[id]); finish = Math.max(finish, cpm.F[id]);
  }
  if (start === Infinity) return null;
  const cal = calOf(project);
  return { start, finish, calendar: finish - start, working: cal ? wdBetween(cal, start, finish) : finish - start };
}

export function blockStateAt(project: any, cpm: any, block: any, day: number): 'unlinked' | 'done' | 'notstarted' | 'progress' {
  const by = actsOf(project), states: string[] = [];
  for (const id of (block && block.tasks) || []) { const a = by.get(id); if (a) states.push(stateAt(a, cpm, day)); }
  if (!states.length) return 'unlinked';
  if (states.every(s => s === 'done')) return 'done';
  if (states.every(s => s === 'notstarted')) return 'notstarted';
  return 'progress';
}

const kindOf = (r: any): string => (r && (r.kind === 'equipment' || r.kind === 'material') ? r.kind : 'crew');

function dominant(project: any, block: any, by: string): any {
  const acts = actsOf(project), rs = (project.resources || []).filter((r: any) => kindOf(r) === by);
  const total = new Map<string, number>();
  for (const id of block.tasks) {
    const a = acts.get(id);
    if (!a || !a.req) continue;
    for (const r of rs) { const q = +a.req[r.id]; if (q > 0) total.set(r.id, (total.get(r.id) || 0) + q * (a.dur > 0 ? a.dur : 1)); }
  }
  let best: any = null, bv = 0;
  for (const r of rs) { const v = total.get(r.id) || 0; if (v > bv) { best = r; bv = v; } }
  return best;
}

export function blockPaint(project: any, cpm: any, canvas: any, { by = canvas.by, day = 0 }: { by?: string; day?: number } = {}) {
  const legend: Array<{ key: string; label: string; colour: string }> = [], idx = new Map<string, boolean>(), out: any[] = [];
  const rs: any[] = (project && project.resources) || [];
  for (const b of canvas.blocks) {
    const sp = blockSpan(project, cpm, b) || { start: null, finish: null, calendar: null, working: null };
    const state = blockStateAt(project, cpm, b, day);
    let key: string | null = null, label = '', colour = STATUS_COLOURS.none;
    if (by === 'status') { key = state; label = state; colour = STATUS_COLOURS[state]; }
    else {
      const r = dominant(project || {}, b, by);
      if (r) { key = r.id; label = r.name || r.id; colour = /^#[0-9a-f]{6}$/i.test(r.color || '') ? r.color : PALETTE[Math.max(0, rs.findIndex((x: any) => x.id === r.id)) % PALETTE.length]; }
    }
    if (key !== null && !idx.has(key)) { idx.set(key, true); legend.push({ key, label, colour }); }
    out.push({ id: b.id, key, label, colour, state, ...sp });
  }
  return { blocks: out, legend };
}

export function stepDay(day: number, unit: string, dir: number, last: number): number {
  const s = STEP[unit] || 1;
  return Math.min(Math.max(0, last | 0), Math.max(0, (day | 0) + (dir < 0 ? -s : s)));
}
export function frameDays(last: number, unit: string): number[] {
  const end = Math.max(0, last | 0), days: number[] = [];
  for (let d = 0; d < end; d += STEP[unit] || 1) days.push(d);
  days.push(end);
  return days;
}

export function groupByBlock(project: any, canvas: any) {
  const order: string[] = ((project && project.activities) || []).map((a: any) => a.id), onBlock = new Set<string>(), groups: Array<{ id: string; name: string; ids: string[] }> = [];
  for (const b of canvas.blocks) {
    const have = new Set<string>(b.tasks), ids = order.filter(id => have.has(id));
    if (!ids.length) continue;
    ids.forEach(i => onBlock.add(i));
    groups.push({ id: b.id, name: b.name || b.id, ids });
  }
  return { groups, ungrouped: order.filter(id => !onBlock.has(id)) };
}
export function filterByBlocks(project: any, canvas: any, blockIds: readonly string[] | null | undefined): Set<string> | null {
  if (!blockIds || !blockIds.length) return null;
  const want = new Set(blockIds), out = new Set<string>(), known = new Set<string>(((project && project.activities) || []).map((a: any) => a.id));
  for (const b of canvas.blocks) if (want.has(b.id)) for (const t of b.tasks) if (known.has(t)) out.add(t);
  return out;
}
export function staleTies(project: any, canvas: any): Array<{ block: string; task: string }> {
  const known = new Set<string>(((project && project.activities) || []).map((a: any) => a.id)), out: Array<{ block: string; task: string }> = [];
  for (const b of canvas.blocks) for (const t of b.tasks) if (!known.has(t)) out.push({ block: b.id, task: t });
  return out;
}

function pick(project: any, cpm: any, block: any, last: boolean): string | null {
  if (!block) return null;
  const by = actsOf(project);
  let best: { id: string; v: number } | null = null;
  for (const id of block.tasks) {
    const a = by.get(id);
    if (!scheduled(cpm, a)) continue;
    const v = last ? cpm.F[id] : cpm.S[id];
    if (best === null || (last ? v > best.v : v < best.v)) best = { id, v };
  }
  return best && best.id;
}
export function sequenceLinks(project: any, cpm: any, canvas: any) {
  const blocks = new Map(canvas.blocks.map((b: any) => [b.id, b]));
  return canvas.seq.map(({ from, to }: { from: string; to: string }) => {
    const pred = pick(project, cpm, blocks.get(from), true), succ = pick(project, cpm, blocks.get(to), false);
    return { from, to, pred, succ, reason: !pred || !succ ? 'no-tasks' : pred === succ ? 'same' : '' };
  });
}
export function applySequence(project: any, cpm: any, canvas: any) {
  let p = project;
  const added: Array<{ from: string; to: string; pred: string; succ: string }> = [], skipped: Array<{ from: string; to: string; reason: string }> = [];
  for (const l of sequenceLinks(project, cpm, canvas)) {
    if (l.reason) { skipped.push({ from: l.from, to: l.to, reason: l.reason }); continue; }
    const r = addLink(p, l.pred!, l.succ!, 'FS', 0);
    if (r.ok) { p = r.project; added.push({ from: l.from, to: l.to, pred: l.pred!, succ: l.succ! }); }
    else skipped.push({ from: l.from, to: l.to, reason: r.reason });
  }
  return { project: p, added, skipped };
}
