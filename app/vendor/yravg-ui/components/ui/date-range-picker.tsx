// Date range picker: presets, two calendars with a hover preview, comparison with the previous period or year, keyboard control.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-date-range-picker { position: relative; display: inline-block; font-family: var(--font); color: var(--ink); }
.yr-date-range-picker__trigger { display: inline-flex; align-items: center; gap: 10px; padding: 9px 14px; border: 1px solid var(--line-strong); border-radius: 10px;
  background: var(--surface); color: var(--ink); font: inherit; font-size: 14px; cursor: pointer; transition: border-color 160ms ease, transform 160ms ease; }
.yr-date-range-picker__trigger:hover { border-color: var(--ink-faint); }
.yr-date-range-picker__trigger:active { transform: scale(.98); }
.yr-date-range-picker__trigger small { color: var(--ink-faint); font-size: 12px; }
.yr-date-range-picker button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-date-range-picker__panel { position: absolute; top: calc(100% + 8px); left: 0; z-index: 10; display: grid; grid-template-columns: 150px auto; border: 1px solid var(--line);
  border-radius: 16px; background: var(--surface); box-shadow: 0 30px 60px -28px rgba(0,0,0,.5); transform-origin: top left;
  animation: yr-date-range-picker-in 300ms cubic-bezier(.22,1,.36,1); }
.yr-date-range-picker__presets { display: flex; flex-direction: column; gap: 2px; padding: 10px; border-right: 1px solid var(--line); }
.yr-date-range-picker__preset { text-align: left; padding: 7px 10px; border: 0; border-radius: 8px; background: transparent; color: var(--ink-dim); font: inherit; font-size: 13px; cursor: pointer;
  transition: background 140ms ease, color 140ms ease; }
.yr-date-range-picker__preset:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink); }
.yr-date-range-picker__preset[aria-pressed="true"] { background: color-mix(in srgb, var(--accent) 15%, transparent); color: var(--ink); font-weight: 600; }
.yr-date-range-picker__sep { height: 1px; margin: 6px 4px; background: var(--line); }
.yr-date-range-picker__cmp-label { padding: 4px 10px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-faint); }
.yr-date-range-picker__main { position: relative; padding: 14px 16px 0; }
.yr-date-range-picker__months { display: flex; gap: 22px; overflow: hidden; }
.yr-date-range-picker__month { width: 238px; }
.yr-date-range-picker__month[data-dir="1"] { animation: yr-date-range-picker-next 340ms cubic-bezier(.22,1,.36,1); }
.yr-date-range-picker__month[data-dir="-1"] { animation: yr-date-range-picker-prev 340ms cubic-bezier(.22,1,.36,1); }
.yr-date-range-picker__head { display: flex; align-items: center; justify-content: center; height: 30px; font-size: 14px; font-weight: 600; position: relative; }
.yr-date-range-picker__nav { position: absolute; top: 0; width: 30px; height: 30px; display: grid; place-items: center; border: 0; border-radius: 8px;
  background: transparent; color: var(--ink-dim); cursor: pointer; }
.yr-date-range-picker__nav:hover { background: color-mix(in srgb, var(--ink) 7%, transparent); color: var(--ink); }
.yr-date-range-picker__grid { display: grid; grid-template-columns: repeat(7, 34px); margin-top: 8px; }
.yr-date-range-picker__dow { height: 26px; display: grid; place-items: center; font-size: 11px; color: var(--ink-faint); }
.yr-date-range-picker__cell { position: relative; height: 34px; display: grid; place-items: center; }
.yr-date-range-picker__cell[data-band]::before { content: ""; position: absolute; inset: 3px 0; background: color-mix(in srgb, var(--accent) 14%, transparent); }
.yr-date-range-picker__cell[data-band~="s"]::before { left: 50%; }
.yr-date-range-picker__cell[data-band~="e"]::before { right: 50%; }
.yr-date-range-picker__cell[data-band~="s"][data-band~="e"]::before { display: none; }
.yr-date-range-picker__cell[data-preview]::before { background: color-mix(in srgb, var(--accent) 8%, transparent); }
.yr-date-range-picker__cell[data-cmp]::after { content: ""; position: absolute; left: 0; right: 0; bottom: 3px; height: 2px; background: var(--warn); opacity: .8; }
.yr-date-range-picker__day { position: relative; width: 30px; height: 30px; border: 0; border-radius: 99px; background: transparent; color: var(--ink); font: inherit; font-size: 13px;
  cursor: pointer; transition: background 140ms ease, color 140ms ease, transform 200ms cubic-bezier(.34,1.56,.64,1); font-variant-numeric: tabular-nums; }
.yr-date-range-picker__day:hover { background: color-mix(in srgb, var(--ink) 9%, transparent); }
.yr-date-range-picker__day[data-today] { box-shadow: inset 0 0 0 1px var(--line-strong); }
.yr-date-range-picker__day[data-end] { background: var(--accent); color: #fff; font-weight: 600; animation: yr-date-range-picker-pop 320ms cubic-bezier(.34,1.56,.64,1); }
.yr-date-range-picker__foot { display: flex; align-items: center; gap: 8px; margin-top: 8px; padding: 12px 0 14px; border-top: 1px solid var(--line); font-size: 13px; }
.yr-date-range-picker__sum { display: grid; gap: 2px; margin-right: auto; }
.yr-date-range-picker__sum span { color: var(--ink-dim); font-size: 12px; }
.yr-date-range-picker__sum i { display: inline-block; width: 10px; height: 2px; margin-right: 6px; vertical-align: middle; background: var(--warn); }
.yr-date-range-picker__btn { padding: 8px 14px; border-radius: 9px; border: 1px solid var(--line-strong); background: transparent; color: var(--ink); font: inherit; font-size: 13px; cursor: pointer;
  transition: transform 160ms ease, background 160ms ease; }
.yr-date-range-picker__btn:active { transform: scale(.96); }
.yr-date-range-picker__btn--primary { border-color: var(--accent); background: var(--accent); color: #fff; font-weight: 600; }
.yr-date-range-picker__btn:disabled { opacity: .45; cursor: default; }
.yr-date-range-picker--reduced * { animation: none !important; transition: none !important; }
@keyframes yr-date-range-picker-in { from { opacity: 0; transform: translateY(-6px) scale(.98); } }
@keyframes yr-date-range-picker-next { from { opacity: 0; transform: translateX(28px); } }
@keyframes yr-date-range-picker-prev { from { opacity: 0; transform: translateX(-28px); } }
@keyframes yr-date-range-picker-pop { from { transform: scale(.6); } }
@media (max-width: 640px) { .yr-date-range-picker__panel { grid-template-columns: 1fr; } .yr-date-range-picker__presets { flex-direction: row; flex-wrap: wrap; border-right: 0; border-bottom: 1px solid var(--line); }
  .yr-date-range-picker__month + .yr-date-range-picker__month { display: none; } .yr-date-range-picker__sep { display: none; } }
`;

export type DateRange = { start: Date; end: Date };
export type Compare = "none" | "period" | "year";
export type DateRangePickerProps = {
  value: DateRange;
  onChange: (range: DateRange, compare: Compare) => void;
  /** Today; fixed in tests and demos */
  today?: Date;
  defaultOpen?: boolean;
};

const DAY = 86400000;
const day = (y: number, m: number, d: number) => new Date(y, m, d);
const add = (d: Date, n: number) => day(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d: Date, n: number) => day(d.getFullYear(), d.getMonth() + n, 1);
const same = (a?: Date | null, b?: Date | null) => !!a && !!b && a.getTime() === b.getTime();
const span = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY) + 1;
const fmt = (d: Date, year = true) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}) });
const fmtRange = (r: DateRange) => `${fmt(r.start, r.start.getFullYear() !== r.end.getFullYear())} – ${fmt(r.end)}`;

export function compareRange(r: DateRange, mode: Compare): DateRange | null {
  if (mode === "period") { const end = add(r.start, -1); return { start: add(end, 1 - span(r.start, r.end)), end }; }
  if (mode === "year") return { start: day(r.start.getFullYear() - 1, r.start.getMonth(), r.start.getDate()), end: day(r.end.getFullYear() - 1, r.end.getMonth(), r.end.getDate()) };
  return null;
}

function presets(t: Date): [string, DateRange][] {
  const q = Math.floor(t.getMonth() / 3) * 3;
  return [
    ["Today", { start: t, end: t }],
    ["Last 7 days", { start: add(t, -6), end: t }],
    ["Last 30 days", { start: add(t, -29), end: t }],
    ["This month", { start: day(t.getFullYear(), t.getMonth(), 1), end: t }],
    ["Last month", { start: day(t.getFullYear(), t.getMonth() - 1, 1), end: day(t.getFullYear(), t.getMonth(), 0) }],
    ["This quarter", { start: day(t.getFullYear(), q, 1), end: t }],
  ];
}

export function DateRangePicker({ value, onChange, today: todayProp, defaultOpen = false }: DateRangePickerProps) {
  useCss("date-range-picker", CSS);
  const reduced = useReducedMotion();
  const now = new Date();
  const today = todayProp ?? day(now.getFullYear(), now.getMonth(), now.getDate());
  const [open, setOpen] = useState(defaultOpen);
  const [start, setStart] = useState<Date | null>(value.start);
  const [end, setEnd] = useState<Date | null>(value.end);
  const [hover, setHover] = useState<Date | null>(null);
  const [focus, setFocus] = useState(value.end);
  const [view, setView] = useState(addMonths(value.end, -1));
  const [dir, setDir] = useState(0);
  const [compare, setCompare] = useState<Compare>("none");
  const [applied, setApplied] = useState<Compare>("none");
  const grid = useRef<HTMLDivElement>(null);
  const keyed = useRef(false);

  const shift = (n: number) => { setDir(Math.sign(n)); setView((v) => addMonths(v, n)); };
  const reset = () => { setStart(value.start); setEnd(value.end); setCompare(applied); setFocus(value.end); setView(addMonths(value.end, -1)); };
  const close = () => { setOpen(false); reset(); };

  // keep the keyboard-focused day on screen and focused
  useEffect(() => {
    const first = view, last = addMonths(view, 2);
    if (focus < first) shift(-1);
    else if (focus >= last) shift(1);
    if (keyed.current) grid.current?.querySelector<HTMLButtonElement>(`[data-key="${focus.getTime()}"]`)?.focus();
  }, [focus, view]);

  const pick = (d: Date) => {
    setFocus(d);
    if (!start || end || d < start) { setStart(d); setEnd(null); } else setEnd(d);
  };

  const key = (e: React.KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next: Date | null = null;
    if (e.key in moves) next = add(focus, moves[e.key]);
    else if (e.key === "Home") next = add(focus, -((focus.getDay() + 6) % 7));
    else if (e.key === "End") next = add(focus, 6 - ((focus.getDay() + 6) % 7));
    else if (e.key === "PageUp" || e.key === "PageDown") {
      const n = (e.key === "PageUp" ? -1 : 1) * (e.shiftKey ? 12 : 1);
      next = day(focus.getFullYear(), focus.getMonth() + n, Math.min(focus.getDate(), 28));
    }
    if (next) { e.preventDefault(); keyed.current = true; setFocus(next); if (start && !end) setHover(next); }
  };

  const lo = start && !end && hover ? (hover < start ? hover : start) : start;
  const hi = start && !end && hover ? (hover < start ? start : hover) : end;
  const range = start && end ? { start, end } : null;
  const cmp = range ? compareRange(range, compare) : null;
  const activePreset = presets(today).find(([, r]) => range && same(r.start, range.start) && same(r.end, range.end))?.[0];

  const month = (m: Date) => {
    const lead = (m.getDay() + 6) % 7;
    const days = day(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    return (
      <div className="yr-date-range-picker__month" key={m.getTime()} data-dir={dir || undefined} role="grid" aria-label={m.toLocaleDateString("en-US", { month: "long", year: "numeric" })}>
        <div className="yr-date-range-picker__head">{m.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</div>
        <div className="yr-date-range-picker__grid">
          {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <div key={d} className="yr-date-range-picker__dow" role="columnheader">{d}</div>)}
          {Array.from({ length: lead }, (_, i) => <div key={`b${i}`} role="gridcell" />)}
          {Array.from({ length: days }, (_, i) => {
            const d = day(m.getFullYear(), m.getMonth(), i + 1);
            const inBand = lo && hi && d >= lo && d <= hi;
            const band = inBand ? [same(d, lo) && "s", same(d, hi) && "e", "in"].filter(Boolean).join(" ") : undefined;
            return (
              <div key={i} className="yr-date-range-picker__cell" role="gridcell" data-band={band} data-preview={inBand && !end ? "" : undefined}
                data-cmp={cmp && d >= cmp.start && d <= cmp.end ? "" : undefined}>
                <button type="button" className="yr-date-range-picker__day" data-key={d.getTime()} tabIndex={same(d, focus) ? 0 : -1}
                  data-today={same(d, today) ? "" : undefined} data-end={same(d, start) || same(d, end) ? "" : undefined}
                  aria-pressed={!!inBand} aria-label={d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
                  onClick={() => pick(d)} onMouseEnter={() => setHover(d)} onFocus={() => setFocus(d)}>{i + 1}</button>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className={cx("yr-date-range-picker", reduced && "yr-date-range-picker--reduced")} onKeyDown={(e) => { if (e.key === "Escape" && open) close(); }}>
      <button type="button" className="yr-date-range-picker__trigger" aria-expanded={open} aria-haspopup="dialog" onClick={() => (open ? close() : setOpen(true))}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="2" y="3" width="12" height="11" rx="2" /><path d="M2 6.5h12M5 1.5v3M11 1.5v3" /></svg>
        {fmtRange(value)}
        {applied !== "none" && <small>vs {fmtRange(compareRange(value, applied)!)}</small>}
      </button>
      {open && (
        <div className="yr-date-range-picker__panel" role="dialog" aria-label="Choose a date range">
          <div className="yr-date-range-picker__presets">
            {presets(today).map(([label, r]) => (
              <button key={label} type="button" className="yr-date-range-picker__preset" aria-pressed={activePreset === label}
                onClick={() => { setStart(r.start); setEnd(r.end); setFocus(r.end); setDir(0); setView(addMonths(r.end, -1)); }}>{label}</button>
            ))}
            <div className="yr-date-range-picker__sep" />
            <div className="yr-date-range-picker__cmp-label">Compare</div>
            {([["none", "No comparison"], ["period", "Previous period"], ["year", "Previous year"]] as const).map(([k, label]) => (
              <button key={k} type="button" className="yr-date-range-picker__preset" aria-pressed={compare === k} onClick={() => setCompare(k)}>{label}</button>
            ))}
          </div>
          <div className="yr-date-range-picker__main">
            <div className="yr-date-range-picker__months" ref={grid} onKeyDown={key} onMouseLeave={() => setHover(null)}>
              {month(view)}
              {month(addMonths(view, 1))}
            </div>
            <button type="button" className="yr-date-range-picker__nav" style={{ left: 16, top: 14 }} aria-label="Previous month" onClick={() => shift(-1)}>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M9 3L5 7l4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            </button>
            <button type="button" className="yr-date-range-picker__nav" style={{ right: 16, top: 14 }} aria-label="Next month" onClick={() => shift(1)}>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M5 3l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            </button>
            <div className="yr-date-range-picker__foot">
              <div className="yr-date-range-picker__sum" aria-live="polite">
                <strong>{range ? `${fmtRange(range)} · ${span(range.start, range.end)} days` : "Pick an end date"}</strong>
                {cmp && <span><i />vs {fmtRange(cmp)}</span>}
              </div>
              <button type="button" className="yr-date-range-picker__btn" onClick={close}>Cancel</button>
              <button type="button" className="yr-date-range-picker__btn yr-date-range-picker__btn--primary" disabled={!range}
                onClick={() => { if (range) { onChange(range, compare); setApplied(compare); setOpen(false); } }}>Apply</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function Demo() {
  const today = day(2026, 9, 27);
  const [value, setValue] = useState<DateRange>({ start: day(2026, 9, 14), end: day(2026, 9, 27) });
  return (
    <div style={{ width: 720, minHeight: 470, padding: 8, boxSizing: "border-box" }}>
      <DateRangePicker value={value} today={today} defaultOpen onChange={(r) => setValue(r)} />
    </div>
  );
}
