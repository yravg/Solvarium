export interface GanttPrintRowInput {
  id?: string | number | null;
  name?: string | null;
  start?: string | null;
  finish?: string | null;
  critical?: boolean;
  milestone?: boolean;
}

export interface GanttPrintCardInput {
  title?: string;
  end?: string | null;
  rows?: GanttPrintRowInput[] | null;
}

export interface GanttPagesInput {
  name?: string | null;
  version?: string | null;
  cards?: GanttPrintCardInput[] | null;
}

interface PreparedRow {
  id: string;
  name: string;
  start: number | null;
  finish: number | null;
  critical?: boolean;
  milestone?: boolean;
}

interface PreparedCard {
  title: string;
  rows: Map<string, PreparedRow>;
  end: number | null;
}

interface AxisTick {
  date: string;
  x: number;
}

interface AxisScale {
  ticks: AxisTick[];
  pos?: (d: number) => number;
}

const dayMs = 86400000;
const capacity = 21;
const escapeMap: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, (c) => escapeMap[c]);
const iso = (day: number): string => new Date(day * dayMs).toISOString().slice(0, 10);

function dayOf(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) return null;
  const day = Date.parse(value + 'T00:00:00Z') / dayMs;
  return Number.isFinite(day) && iso(day) === value ? day : null;
}

function prepare(card: GanttPrintCardInput | null | undefined, index: number): PreparedCard {
  const rows = new Map<string, PreparedRow>();
  const counts = new Map<string, number>();
  let end: number | null = null;
  for (const row of Array.isArray(card?.rows) ? card.rows : []) {
    if (!row) continue;
    const id = String(row.id ?? '');
    const name = String(row.name ?? '');
    const key = id ? 'id:' + id : 'name:' + name;
    const count = counts.get(key) || 0;
    counts.set(key, count + 1);
    const start = dayOf(row.start);
    const finish = dayOf(row.finish);
    if (finish != null && (end == null || finish > end)) end = finish;
    rows.set(`${count}:${key}`, { id, name, start, finish, critical: row.critical, milestone: row.milestone });
  }
  return { title: escape(card?.title || (index ? `Alternative ${index}` : 'Current')), rows, end: dayOf(card?.end) ?? end };
}

function scale(cards: PreparedCard[]): AxisScale {
  let first = Infinity;
  let last = -Infinity;
  for (const card of cards) {
    for (const row of card.rows.values()) {
      for (const d of [row.start, row.finish]) {
        if (d != null) {
          first = Math.min(first, d);
          last = Math.max(last, d);
        }
      }
    }
  }
  const ticks: AxisTick[] = [];
  if (!Number.isFinite(first)) return { ticks };
  const span = last - first + 1;
  const steps = Math.min(8, span - 1);
  const pos = (d: number): number => ((d - first) * 100) / span;
  for (let i = 0; i <= steps; i++) {
    const d = first + Math.round((i * (span - 1)) / (steps || 1));
    ticks.push({ date: iso(d), x: pos(d + 0.5) });
  }
  return { ticks, pos };
}

const date = (d: number | null | undefined): string => (d == null ? '-' : iso(d));
const delta = (a: number | null | undefined, b: number | null | undefined): string =>
  a == null || b == null ? '-' : `${b > a ? '+' : ''}${b - a} d`;

function track(row: PreparedRow | undefined, axis: AxisScale, alt: boolean): string {
  const cls = alt ? 'sgp-alt' : 'sgp-base';
  let mark = '';
  if (row?.start != null && row.finish != null && row.start <= row.finish && axis.pos) {
    const { start, finish } = row;
    const x = axis.pos(start);
    mark = row.milestone
      ? `<i class="sgp-diamond" style="left:clamp(1.5mm,${axis.pos(finish + 0.5)}%,calc(100% - 1.5mm))"></i>`
      : `<i class="sgp-bar" style="left:${x}%;width:${axis.pos(finish + 1) - x}%"></i>`;
  }
  return `<div class="${cls}">${mark}</div>`;
}

function activity(a: PreparedRow | undefined, b: PreparedRow | undefined, axis: AxisScale, paired: boolean): string {
  const row = b || a;
  const dates = (r: PreparedRow | undefined, alt: boolean): string =>
    `<div class="${alt ? 'sgp-alt' : 'sgp-base'}"><b>${r?.critical ? 'C' : ''}</b><span>${r ? date(r.start) : 'Absent'}</span><span>${date(r?.finish)}</span></div>`;
  const change = !a ? 'Added' : !paired ? '-' : !b ? 'Removed' : delta(a.finish, b.finish);
  return `<div class="sgp-row" data-shift="${change.startsWith('+') ? 'late' : change.startsWith('-') && change.length > 1 ? 'early' : 'same'}"><div>${escape(row?.id || '-')}</div><div>${escape(row?.name || '-')}</div>
    <div class="sgp-dates">${dates(a, false)}${paired ? dates(b, true) : ''}</div><div>${change}</div>
    <div class="sgp-chart">${track(a, axis, false)}${paired ? track(b, axis, true) : ''}</div></div>`;
}

const css = `<style>
body{margin:0}*,*::before,*::after{box-sizing:border-box}
.sgp{width:396mm;height:259mm;font:9pt/1.2 Arial,sans-serif;color:#142e46;text-align:left;font-variant-numeric:tabular-nums;break-inside:avoid}
.sgp .sgp-top,.sgp .sgp-key{display:flex;align-items:center;justify-content:space-between;gap:6mm;height:10mm;white-space:nowrap}
.sgp .sgp-top{border-bottom:.6mm solid;font-size:11pt}
.sgp .sgp-top strong,.sgp .sgp-key strong{overflow:hidden;text-overflow:ellipsis}
.sgp .sgp-top strong{font-size:15pt}
.sgp .sgp-key{height:12mm;font-size:11pt}
.sgp .sgp-key strong:before{content:'';display:inline-block;border:.45mm solid;width:8mm;height:2mm;margin-right:2mm}
.sgp .sgp-alt{color:#00786e;font-weight:bold}
.sgp .sgp-key .sgp-alt:before,.sgp .sgp-alt .sgp-bar{border-width:1mm}
.sgp .sgp-note{height:8mm;line-height:8mm}
.sgp .sgp-row{display:grid;grid-template-columns:30mm 78mm 55mm 20mm 1fr;height:10mm;align-items:center;border-bottom:.2mm solid #bcc9d0}
.sgp .sgp-row>div{padding:0 1mm;overflow:hidden;overflow-wrap:anywhere;max-height:9mm}
.sgp .sgp-row>div:nth-child(4){text-align:right;padding-right:3mm}
.sgp .sgp-head{height:12mm;border-block:.4mm solid;font-weight:bold}
.sgp .sgp-dates>div{display:grid;grid-template-columns:5mm 24mm 24mm;line-height:4mm}
.sgp .sgp-row .sgp-chart{position:relative;padding:0;height:100%;max-height:none;border-inline:.2mm solid #8da1ab;display:flex;flex-direction:column;justify-content:center}
.sgp .sgp-chart>div{position:relative;height:4mm}
.sgp .sgp-chart i{position:absolute;top:1mm;height:2mm;border:.35mm solid currentColor;min-width:.5mm}
.sgp .sgp-chart .sgp-diamond{width:2mm;transform:translateX(-50%) rotate(45deg);left:50%}
.sgp .sgp-alt .sgp-diamond{border-width:1mm}
.sgp .sgp-plot{position:relative}
.sgp .sgp-grid{position:absolute;inset:0 0 0 183mm;pointer-events:none}
.sgp .sgp-grid i{position:absolute;top:0;bottom:0;border-left:.2mm dotted #aabac3}
.sgp .sgp-chart span{position:absolute;top:4mm;transform:translateX(-50%);font-size:8pt;white-space:nowrap}
.sgp .sgp-head{background:#e8eff3}.sgp .sgp-plot .sgp-row:nth-child(odd){background:#f5f8fa}
.sgp .sgp-row[data-shift=late]>div:nth-child(4){color:#963811;background:#ffeadc;font-weight:bold;padding-block:1mm}
.sgp .sgp-row[data-shift=early]>div:nth-child(4){color:#00665a;background:#dbf4ec;font-weight:bold;padding-block:1mm}
.sgp .sgp-dates b{color:#963811}.sgp .sgp-bar{background:#c7d7e3}.sgp .sgp-alt .sgp-bar{background:#00786e}
</style>`;

function sheet(
  meta: string,
  base: PreparedCard,
  alt: PreparedCard | null,
  keys: string[],
  axis: AxisScale,
  offset: number,
): string {
  const total = keys.length;
  const slice = keys.slice(offset, offset + capacity);
  const ticks = axis.ticks.map(({ date: d, x }) => `<span style="left:clamp(10mm,${x}%,calc(100% - 10mm))">${d}</span>`).join('');
  const lines = axis.ticks.map(({ x }) => `<i style="left:${x}%"></i>`).join('');
  const rows = slice.map((key) => activity(base.rows.get(key), alt?.rows.get(key), axis, !!alt)).join('');
  return `<section class="sgp">${css}
    <div class="sgp-top"><strong>${meta}</strong><span>GANTT &nbsp; / &nbsp; ${total ? `${offset + 1}–${offset + slice.length} of ${total} activities` : 'No activities'}</span></div>
    <div class="sgp-key"><strong>Current: ${base.title} · ${date(base.end)}</strong>${alt ? `<strong class="sgp-alt">Alternative: ${alt.title} · ${date(alt.end)}</strong><span>Finish change: <b>${delta(base.end, alt.end)}</b></span>` : ''}</div>
    <div class="sgp-note">${alt ? 'Upper: current · Lower: alternative · ' : ''}Diamond: milestone · C: critical · Dates inclusive · Finish change in calendar days (+ later, - earlier)</div>
    <div class="sgp-row sgp-head"><div>Activity ID</div><div>Activity name</div><div class="sgp-dates"><div><b>C</b><span>Start</span><span>Finish</span></div></div><div>Change</div><div class="sgp-chart">${ticks || 'No dated activities'}</div></div>
    <div class="sgp-plot"><div class="sgp-grid">${lines}</div>${rows}</div></section>`;
}

export function ganttPages({ name, version, cards }: GanttPagesInput = {}): string[] {
  const prepared = Array.isArray(cards) ? cards.map(prepare) : [];
  if (!prepared.length) return [];
  const [base, ...alternatives] = prepared;
  const axis = scale(prepared);
  const pages: string[] = [];
  const meta = [name, version].filter((v) => v != null && v !== '').map(escape).join(' · ');
  for (const alt of alternatives.length ? alternatives : [null]) {
    const keys = [...new Set([...base.rows.keys(), ...(alt ? alt.rows.keys() : [])])];
    for (let i = 0; i < Math.max(1, keys.length); i += capacity) {
      pages.push(sheet(meta, base, alt, keys, axis, i));
    }
  }
  return pages;
}
