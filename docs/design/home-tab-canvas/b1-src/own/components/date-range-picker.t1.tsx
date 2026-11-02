// Date Range Picker, template 1: affectUI's Date Range Picker (clean style), ported one to one.
// A trigger with the applied range; the panel has presets, two months with hover preview, keyboard grid
// navigation, an optional comparison period, and Cancel / Apply.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

export type DateRange = { start: Date; end: Date };
export type CompareMode = "off" | "previous" | "year";
export type DateRangePreset = { id: string; label: string; range: (today: Date) => DateRange };

export type DateRangePickerProps = {
  value?: DateRange;
  defaultValue?: DateRange;
  onChange?: (range: DateRange, compare: DateRange | null, mode: CompareMode) => void;
  presets?: DateRangePreset[];
  compare?: boolean;
  defaultCompare?: CompareMode;
  weekStartsOn?: 0 | 1;
  max?: Date;
  min?: Date;
  defaultOpen?: boolean;
  today?: Date;
  className?: string;
};

type Draft = { start: Date; end: Date | null };

const dayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const addMonths = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth() + n, 1);
const startOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1);
const endOfMonth = (d: Date) => new Date(d.getFullYear(), d.getMonth() + 1, 0);
const sameDay = (a?: Date | null, b?: Date | null) => !!a && !!b && a.getTime() === b.getTime();
const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
/** Days in a range, both ends included; UTC so daylight saving never shifts the count. */
const daysBetween = (a: Date, b: Date) => Math.round((utc(b) - utc(a)) / 864e5) + 1;
const clamp = (d: Date, min?: Date, max?: Date) => (min && d < min ? min : max && d > max ? max : d);
const ordered = (a: Date, b: Date): DateRange => (a <= b ? { start: a, end: b } : { start: b, end: a });
const isDate = (d: unknown): d is Date => d instanceof Date && !Number.isNaN(d.getTime());
const normalize = (r: DateRange | undefined, fallback: DateRange) => (r && isDate(r.start) && isDate(r.end) ? ordered(dayOf(r.start), dayOf(r.end)) : fallback);

const numbers = new Intl.NumberFormat("en-US");
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const fullDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const monthName = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });
const dayName = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });

function formatRange({ start, end }: { start: Date; end: Date }) {
  if (!isDate(start) || !isDate(end)) return "–";
  if (sameDay(start, end)) return fullDate.format(start);
  return `${(start.getFullYear() === end.getFullYear() ? shortDate : fullDate).format(start)} – ${fullDate.format(end)}`;
}

function compareRange(r: DateRange, mode: CompareMode): DateRange | null {
  if (mode === "previous") {
    const n = daysBetween(r.start, r.end);
    return { start: addDays(r.start, -n), end: addDays(r.start, -1) };
  }
  if (mode === "year") {
    // Feb 29 falls back to Feb 28 in the year before.
    const back = (d: Date) => new Date(d.getFullYear() - 1, d.getMonth(), Math.min(d.getDate(), endOfMonth(new Date(d.getFullYear() - 1, d.getMonth(), 1)).getDate()));
    return { start: back(r.start), end: back(r.end) };
  }
  return null;
}

const startOfQuarter = (d: Date) => new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1);

export const DEFAULT_PRESETS: DateRangePreset[] = [
  { id: "today", label: "Today", range: (t) => ({ start: t, end: t }) },
  { id: "yesterday", label: "Yesterday", range: (t) => ({ start: addDays(t, -1), end: addDays(t, -1) }) },
  { id: "7d", label: "Last 7 days", range: (t) => ({ start: addDays(t, -6), end: t }) },
  { id: "30d", label: "Last 30 days", range: (t) => ({ start: addDays(t, -29), end: t }) },
  { id: "90d", label: "Last 90 days", range: (t) => ({ start: addDays(t, -89), end: t }) },
  { id: "month", label: "This month", range: (t) => ({ start: startOfMonth(t), end: t }) },
  { id: "last-month", label: "Last month", range: (t) => ({ start: addMonths(t, -1), end: endOfMonth(addMonths(t, -1)) }) },
  { id: "quarter", label: "This quarter", range: (t) => ({ start: startOfQuarter(t), end: t }) },
  { id: "ytd", label: "Year to date", range: (t) => ({ start: new Date(t.getFullYear(), 0, 1), end: t }) },
];

const COMPARE_MODES: { id: CompareMode; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "previous", label: "Previous period" },
  { id: "year", label: "Previous year" },
];

const Glyph = ({ d, className }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={["ui-drpc__glyph", className].filter(Boolean).join(" ")} aria-hidden="true">
    <path d={d} />
  </svg>
);
const GLYPHS = {
  calendar: "M7 3v3M17 3v3M4.5 9.5h15M6 5h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z",
  chevron: "M8 10l4 4 4-4",
  left: "M14.5 6l-6 6 6 6",
  right: "M9.5 6l6 6-6 6",
  arrow: "M5 12h14M13 6l6 6-6 6",
};

/** A month as weeks of seven, padded with nulls. */
function weeksOf(month: Date, weekStart: number) {
  const lead = (startOfMonth(month).getDay() - weekStart + 7) % 7;
  const days = endOfMonth(month).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= days; d++) cells.push(new Date(month.getFullYear(), month.getMonth(), d));
  while (cells.length % 7) cells.push(null);
  const weeks: (Date | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export function DateRangePicker({
  value,
  defaultValue,
  onChange,
  presets = DEFAULT_PRESETS,
  compare = true,
  defaultCompare = "previous",
  weekStartsOn = 1,
  max,
  min,
  defaultOpen = false,
  today: todayProp,
  className,
}: DateRangePickerProps) {
  const weekStart = weekStartsOn === 0 ? 0 : 1;
  const today = useMemo(() => dayOf(isDate(todayProp) ? todayProp : new Date()), [todayProp?.getTime()]);
  const maxDay = isDate(max) ? dayOf(max) : today;
  const minDay = isDate(min) && dayOf(min) <= maxDay ? dayOf(min) : undefined;
  const [ownValue, setOwnValue] = useState<DateRange>(() => {
    const end = clamp(today, minDay, maxDay);
    return normalize(defaultValue, { start: clamp(addDays(end, -29), minDay, maxDay), end });
  });
  const applied = value ? normalize(value, ownValue) : ownValue;
  const [mode, setMode] = useState<CompareMode>(compare && COMPARE_MODES.some((m) => m.id === defaultCompare) ? defaultCompare : "off");
  const appliedCompare = compare && mode !== "off" ? compareRange(applied, mode) : null;

  const [open, setOpen] = useState(defaultOpen);
  const [draft, setDraft] = useState<Draft>(applied);
  const [hover, setHover] = useState<Date | null>(null);
  const [draftMode, setDraftMode] = useState<CompareMode>(mode);
  const [month, setMonth] = useState(() => addMonths(applied.end, -1));
  const [direction, setDirection] = useState(1);
  const [focusDay, setFocusDay] = useState(() => clamp(applied.end, minDay, maxDay));
  const rootRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<HTMLDivElement>(null);
  const monthsRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const viaKeyboard = useRef(false);
  const uid = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);
  const presetsRef = useRef<HTMLDivElement>(null);
  const lastCompare = useRef<DateRange | null>(null);

  const show = () => {
    setDraft(applied);
    setDraftMode(mode);
    setMonth(addMonths(applied.end, -1));
    setFocusDay(clamp(applied.end, minDay, maxDay));
    setHover(null);
    setOpen(true);
  };
  const hide = (refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);
  useLayoutEffect(() => {
    if (open && viaKeyboard.current) monthsRef.current?.querySelector<HTMLElement>(`[data-day="${focusDay.getTime()}"]`)?.focus();
  }, [focusDay, month, open]);

  const range = draft.end ? ordered(draft.start, draft.end) : hover ? ordered(draft.start, hover) : null;
  const shown = range ?? { start: draft.start, end: draft.start };
  const draftCompare = compare && range ? compareRange(range, draftMode) : null;
  const presetIndex = draft.end
    ? presets.findIndex((p) => {
        const r = p.range(today);
        return isDate(r?.start) && isDate(r?.end) && sameDay(dayOf(r.start), shown.start) && sameDay(dayOf(r.end), shown.end);
      })
    : -1;
  const activePreset = presets[presetIndex];

  const pickDay = (d: Date) => {
    if (draft.end) setDraft({ start: d, end: null });
    else setDraft(ordered(draft.start, d));
    setHover(null);
    setFocusDay(d);
  };
  const pickPreset = (p: DateRangePreset) => {
    const r = p.range(today);
    if (!isDate(r?.start) || !isDate(r?.end)) return;
    const next = { start: clamp(dayOf(r.start), minDay, maxDay), end: clamp(dayOf(r.end), minDay, maxDay) };
    setDraft(next);
    setHover(null);
    setFocusDay(next.end);
    const first = addMonths(next.end, -1);
    if (first.getTime() !== month.getTime()) {
      setDirection(first > month ? 1 : -1);
      setMonth(first);
    }
  };
  const shiftMonth = (n: number) => {
    setDirection(n > 0 ? 1 : -1);
    setMonth((m) => addMonths(m, n));
  };
  const apply = () => {
    const next = draft.end ? ordered(draft.start, draft.end) : { start: draft.start, end: draft.start };
    if (!value) setOwnValue(next);
    setMode(draftMode);
    onChange?.(next, compare ? compareRange(next, draftMode) : null, draftMode);
    hide();
  };
  const isDisabled = (d: Date) => d > maxDay || (!!minDay && d < minDay);
  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next: Date | null = null;
    if (e.key in moves) next = addDays(focusDay, moves[e.key]);
    else if (e.key === "PageUp") next = new Date(focusDay.getFullYear(), focusDay.getMonth() - 1, Math.min(focusDay.getDate(), 28));
    else if (e.key === "PageDown") next = new Date(focusDay.getFullYear(), focusDay.getMonth() + 1, Math.min(focusDay.getDate(), 28));
    else if (e.key === "Home") next = addDays(focusDay, -((focusDay.getDay() - weekStart + 7) % 7));
    else if (e.key === "End") next = addDays(focusDay, 6 - ((focusDay.getDay() - weekStart + 7) % 7));
    if (!next) return;
    e.preventDefault();
    viaKeyboard.current = true;
    next = clamp(next, minDay, maxDay);
    setFocusDay(next);
    if (!draft.end) setHover(next);
    const lastShown = endOfMonth(addMonths(month, 1));
    if (next < month) shiftMonth(-1);
    else if (next > lastShown) shiftMonth(1);
  };

  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(new Date(2026, 0, 4 + weekStart + i)).slice(0, 2));
  const months = [month, addMonths(month, 1)];
  // Both months get the same number of rows so the grids line up.
  const rowCount = Math.max(...months.map((m) => weeksOf(m, weekStart).length));
  const dayCount = daysBetween(shown.start, shown.end);
  const within = (d: Date, r: DateRange | null) => !!r && d >= r.start && d <= r.end;
  // The fold keeps the last comparison so its text stays while it closes.
  if (draftCompare) lastCompare.current = draftCompare;

  // Keep the active preset in view when the presets scroll sideways (narrow screens).
  const scrolledOnce = useRef(false);
  useEffect(() => {
    if (!open) {
      scrolledOnce.current = false;
      return;
    }
    const list = presetsRef.current;
    const active = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !active || list.scrollWidth <= list.clientWidth) return;
    const left = Math.max(0, active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2);
    list.scrollTo({ left, behavior: scrolledOnce.current ? "smooth" : "auto" });
    scrolledOnce.current = true;
  }, [open, presetIndex]);
  // Shift the panel left when it would run off the right edge of the page.
  useLayoutEffect(() => {
    const panel = rootRef.current?.querySelector<HTMLElement>('[role="dialog"]');
    if (!open || !panel) return;
    panel.style.left = "";
    const box = panel.getBoundingClientRect();
    const over = box.right - (document.documentElement.clientWidth - 8);
    if (over > 0) panel.style.left = `${-Math.max(0, Math.min(over, box.left - 8))}px`;
  }, [open]);
  // The clip follows the body's height so month changes animate the panel size.
  useLayoutEffect(() => {
    const clip = clipRef.current;
    const body = bodyRef.current;
    if (!open || !clip || !body) return;
    const sync = () => (clip.style.height = `${body.offsetHeight}px`);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(body);
    return () => ro.disconnect();
  }, [open]);
  // The trigger's width follows its text, so it can animate when the range changes.
  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const inner = innerRef.current;
    if (!trigger || !inner) return;
    const sync = () => (trigger.style.width = `${inner.offsetWidth + 16}px`);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(inner);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={rootRef} className={["ui-drpc", className].filter(Boolean).join(" ")} data-open={open || undefined}>
      <style href="ui-date-range-picker-clean" precedence="default">{CSS}</style>
      <button ref={triggerRef} type="button" className="ui-drpc__trigger" aria-haspopup="dialog" aria-expanded={open} aria-controls={`${uid}-panel`} onClick={() => (open ? hide() : show())}>
        <span ref={innerRef} className="ui-drpc__trigger-inner">
          <Glyph d={GLYPHS.calendar} />
          <span key={`${formatRange(applied)}-${mode}`} className="ui-drpc__trigger-text">
            <span className="ui-drpc__trigger-range">{formatRange(applied)}</span>
            {appliedCompare && <span className="ui-drpc__trigger-compare">vs. {formatRange(appliedCompare)}</span>}
          </span>
          <Glyph d={GLYPHS.chevron} className="ui-drpc__chevron" />
        </span>
      </button>
      {open && (
        <div
          id={`${uid}-panel`}
          role="dialog"
          aria-label="Choose a date range"
          className="ui-drpc__panel"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              hide();
            }
          }}
        >
          <div ref={clipRef} className="ui-drpc__clip">
            <div ref={bodyRef} className="ui-drpc__body">
              <div ref={presetsRef} className="ui-drpc__presets" role="listbox" aria-label="Presets">
                {presets.map((p, i) => (
                  <button key={`${p.id}-${i}`} type="button" role="option" title={p.label} dir="auto" aria-selected={presetIndex === i} className="ui-drpc__preset" onClick={() => pickPreset(p)}>
                    <span className="ui-drpc__preset-label">{p.label}</span>
                  </button>
                ))}
                <span className="ui-drpc__preset ui-drpc__preset-custom" aria-hidden={!!activePreset} data-active={!activePreset || undefined}>
                  Custom
                </span>
              </div>
              <div className="ui-drpc__cal">
                <div className="ui-drpc__nav">
                  <button type="button" className="ui-drpc__icon-btn" aria-label="Previous month" onClick={() => shiftMonth(-1)}>
                    <Glyph d={GLYPHS.left} />
                  </button>
                  <button type="button" className="ui-drpc__icon-btn" aria-label="Next month" onClick={() => shiftMonth(1)}>
                    <Glyph d={GLYPHS.right} />
                  </button>
                </div>
                <div
                  key={month.getTime()}
                  ref={monthsRef}
                  className="ui-drpc__months"
                  data-dir={direction}
                  onKeyDown={onGridKey}
                  onPointerLeave={() => !draft.end && setHover(null)}
                  onPointerDown={() => (viaKeyboard.current = false)}
                >
                  {months.map((m, mi) => (
                    <div key={m.getTime()} className="ui-drpc__month" data-second={mi === 1 || undefined}>
                      <div className="ui-drpc__month-name" aria-live={mi === 0 ? "polite" : undefined}>{monthName.format(m)}</div>
                      <div role="grid" aria-label={monthName.format(m)} className="ui-drpc__grid">
                        <div role="row" className="ui-drpc__weekdays">
                          {weekdays.map((w) => (
                            <span key={w} role="columnheader" className="ui-drpc__weekday">{w}</span>
                          ))}
                        </div>
                        {Array.from({ length: rowCount }, (_, r) => weeksOf(m, weekStart)[r] ?? Array<Date | null>(7).fill(null)).map((week, wi) => (
                          <div key={wi} role="row" className="ui-drpc__week">
                            {week.map((d, di) => {
                              if (!d) return <span key={di} className="ui-drpc__day ui-drpc__day-empty" role="gridcell" />;
                              const isStart = sameDay(d, shown.start);
                              const isEnd = sameDay(d, shown.end);
                              const inRange = within(d, range);
                              const inCompare = !inRange && within(d, draftCompare);
                              return (
                                <span
                                  key={di}
                                  role="gridcell"
                                  aria-selected={inRange || isStart || undefined}
                                  className="ui-drpc__day"
                                  data-range={inRange || undefined}
                                  data-start={isStart || undefined}
                                  data-end={isEnd || undefined}
                                  data-preview={(!draft.end && inRange) || undefined}
                                  data-compare={inCompare || undefined}
                                  data-compare-start={(draftCompare && sameDay(d, draftCompare.start)) || undefined}
                                  data-compare-end={(draftCompare && sameDay(d, draftCompare.end)) || undefined}
                                  data-row-start={di === 0 || d.getDate() === 1 || undefined}
                                  data-row-end={di === 6 || sameDay(d, endOfMonth(d)) || undefined}
                                >
                                  <button
                                    type="button"
                                    data-day={d.getTime()}
                                    tabIndex={sameDay(d, focusDay) ? 0 : -1}
                                    disabled={isDisabled(d)}
                                    aria-label={dayName.format(d)}
                                    aria-current={sameDay(d, today) ? "date" : undefined}
                                    onClick={() => pickDay(d)}
                                    onPointerEnter={() => !draft.end && setHover(d)}
                                    onFocus={() => setFocusDay(d)}
                                  >
                                    {d.getDate()}
                                  </button>
                                </span>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <div className="ui-drpc__foot">
            <div className="ui-drpc__summary">
              <div className="ui-drpc__summary-range">
                <span key={`${shown.start.getTime()}-${shown.end.getTime()}`}>{draft.end || hover ? formatRange(shown) : `${fullDate.format(draft.start)} – pick an end`}</span>
                <span key={dayCount} className="ui-drpc__count">
                  {numbers.format(dayCount)} {dayCount === 1 ? "day" : "days"}
                </span>
              </div>
              {compare && (
                <div className="ui-drpc__compare">
                  <span className="ui-drpc__compare-label">Compare</span>
                  <div className="ui-drpc__segments" role="radiogroup" aria-label="Compare to">
                    {COMPARE_MODES.map((m) => (
                      <button key={m.id} type="button" role="radio" aria-checked={draftMode === m.id} className="ui-drpc__segment" onClick={() => setDraftMode(m.id)}>
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {compare && (
                <div className="ui-drpc__fold" data-open={!!draftCompare || undefined}>
                  <div>
                    {lastCompare.current && (
                      <div key={`${lastCompare.current.start.getTime()}-${lastCompare.current.end.getTime()}`} className="ui-drpc__compare-range">
                        vs. {formatRange(lastCompare.current)}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="ui-drpc__buttons">
              <button type="button" className="ui-drpc__btn" onClick={() => hide()}>
                Cancel
              </button>
              <button type="button" className="ui-drpc__btn ui-drpc__btn-primary" disabled={!draft.end} onClick={apply}>
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const CSS = `.ui-drpc{--ui-drpc-card: #ffffff;--ui-drpc-ink: rgba(0, 0, 0, 0.88);--ui-drpc-strong: #000000;--ui-drpc-text: rgba(0, 0, 0, 0.61);--ui-drpc-muted: rgba(0, 0, 0, 0.45);--ui-drpc-faint: rgba(0, 0, 0, 0.27);--ui-drpc-icon: rgba(0, 0, 0, 0.447);--ui-drpc-line: rgba(0, 0, 0, 0.06);--ui-drpc-wash: rgba(0, 0, 0, 0.03);--ui-drpc-fill: rgba(0, 0, 0, 0.06);--ui-drpc-fill-strong: rgba(0, 0, 0, 0.1);--ui-drpc-chip: rgba(0, 0, 0, 0.88);--ui-drpc-chip-hover: rgba(0, 0, 0, 0.78);--ui-drpc-on-chip: #fcfcfc;--ui-drpc-band: rgba(0, 0, 0, 0.06);--ui-drpc-band-preview: rgba(0, 0, 0, 0.04);--ui-drpc-compare: rgba(0, 96, 226, 0.08);--ui-drpc-compare-edge: rgba(0, 96, 226, 0.4);--ui-drpc-accent: rgba(0, 96, 226, 0.765);--ui-drpc-today-on-chip: #6ea2ff;--ui-drpc-focus: rgba(0, 96, 226, 0.35);--ui-drpc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-drpc-shadow-hover: 0 0 0 0.5px rgba(0, 0, 0, 0.12), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-drpc-shadow-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.16), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-drpc-ease: cubic-bezier(0.22, 1, 0.36, 1);--ui-drpc-spring: cubic-bezier(0.34, 1.56, 0.64, 1);position: relative;display: inline-block;max-width: 100%;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-drpc-ink);-webkit-font-smoothing: antialiased}.ui-drpc *, .ui-drpc *::before, .ui-drpc *::after{box-sizing: border-box}:where(.ui-drpc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}:where(.ui-drpc) svg{display: block;flex: none}.ui-drpc button:focus-visible{outline: 2px solid var(--ui-drpc-focus);outline-offset: 1px}.ui-drpc__glyph{width: 16px;height: 16px;fill: none;stroke: currentColor;stroke-width: 1.65;stroke-linecap: round;stroke-linejoin: round}.ui-drpc__trigger{display: inline-flex;align-items: center;overflow: hidden;max-width: 100%;height: 32px;padding: 0 8px;border-radius: 8px;background: var(--ui-drpc-card);box-shadow: var(--ui-drpc-shadow);text-align: left;transition: box-shadow 160ms ease, width 320ms var(--ui-drpc-ease)}.ui-drpc__trigger:hover{box-shadow: var(--ui-drpc-shadow-hover)}.ui-drpc__trigger-inner{display: inline-flex;flex: none;align-items: center;gap: 8px;max-width: calc(100vw - 56px);color: var(--ui-drpc-icon)}.ui-drpc__trigger-text{display: flex;align-items: baseline;gap: 6px;min-width: 0;white-space: nowrap;animation: ui-drpc-in 240ms var(--ui-drpc-ease) both}.ui-drpc__trigger-range{flex: 0 0 auto;max-width: 100%;overflow: hidden;color: var(--ui-drpc-ink);font-weight: 500;text-overflow: ellipsis}.ui-drpc__trigger-compare{flex: 0 1 auto;min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-drpc-muted);text-overflow: ellipsis}.ui-drpc__chevron{transition: transform 260ms var(--ui-drpc-ease)}.ui-drpc[data-open] .ui-drpc__chevron{transform: rotate(180deg)}.ui-drpc__panel{position: absolute;z-index: 30;top: calc(100% + 6px);left: 0;container-type: inline-size;width: var(--ui-drpc-panel-width, min(652px, calc(100vw - 32px)));overflow: hidden;border-radius: 10px;background: var(--ui-drpc-card);box-shadow: var(--ui-drpc-shadow-pop);transform-origin: top left;animation: ui-drpc-open 240ms var(--ui-drpc-ease) both}.ui-drpc__clip{overflow: hidden;transition: height 320ms var(--ui-drpc-ease)}.ui-drpc__body{display: grid;grid-template-columns: 140px 1fr}.ui-drpc__presets{position: relative;display: flex;flex-direction: column;gap: 2px;padding: 4px;border-right: 0.5px solid var(--ui-drpc-line)}.ui-drpc__preset{display: flex;align-items: center;flex: none;height: 28px;padding: 0 10px;border-radius: 6px;text-align: left;white-space: nowrap;font-weight: 500;color: var(--ui-drpc-text);transition: background-color 120ms ease, color 120ms ease}.ui-drpc__preset{max-width: 100%;min-width: 0}.ui-drpc__preset-label{min-width: 0;overflow: hidden;text-overflow: ellipsis}button.ui-drpc__preset:hover:not([aria-selected="true"]){background: var(--ui-drpc-wash);color: var(--ui-drpc-ink)}.ui-drpc__preset[aria-selected="true"], .ui-drpc__preset-custom[data-active]{background: var(--ui-drpc-fill);color: var(--ui-drpc-ink)}.ui-drpc__preset-custom{margin-top: auto;color: var(--ui-drpc-faint);cursor: default}.ui-drpc__cal{position: relative;padding: 10px 12px 10px;overflow: hidden}.ui-drpc__nav{position: absolute;top: 10px;left: 12px;right: 12px;z-index: 1;display: flex;justify-content: space-between;pointer-events: none}.ui-drpc__nav > *{pointer-events: auto}.ui-drpc__icon-btn{display: grid;place-items: center;width: 28px;height: 28px;border-radius: 6px;color: var(--ui-drpc-icon);transition: background-color 120ms ease, color 120ms ease}.ui-drpc__icon-btn:hover{background: var(--ui-drpc-wash);color: var(--ui-drpc-ink)}.ui-drpc__months{display: grid;grid-template-columns: repeat(2, auto);justify-content: center;gap: 24px;animation: ui-drpc-slide 320ms var(--ui-drpc-ease) both}.ui-drpc__months[data-dir="-1"]{animation-name: ui-drpc-slide-back}.ui-drpc__month-name{height: 28px;margin-bottom: 4px;font-weight: 500;line-height: 28px;text-align: center;color: var(--ui-drpc-strong)}.ui-drpc__grid{display: grid;gap: 2px}.ui-drpc__weekdays, .ui-drpc__week{display: grid;grid-template-columns: repeat(7, 32px)}.ui-drpc__weekday{height: 24px;font-size: 10px;font-weight: 500;line-height: 24px;letter-spacing: 0.5px;text-transform: uppercase;text-align: center;color: var(--ui-drpc-muted)}.ui-drpc__day{position: relative;display: grid;height: 32px}.ui-drpc__day::before{content: "";position: absolute;inset: 2px 0;transition: background-color 160ms ease, border-radius 220ms var(--ui-drpc-ease), left 220ms var(--ui-drpc-ease), right 220ms var(--ui-drpc-ease)}.ui-drpc__day[data-range]::before{background: var(--ui-drpc-band)}.ui-drpc__day[data-preview]::before{background: var(--ui-drpc-band-preview)}.ui-drpc__day[data-compare]::before{background: var(--ui-drpc-compare)}.ui-drpc__day[data-start]::before, .ui-drpc__day[data-compare-start]::before, .ui-drpc__day[data-row-start]::before{left: 2px;border-top-left-radius: 6px;border-bottom-left-radius: 6px}.ui-drpc__day[data-end]::before, .ui-drpc__day[data-compare-end]::before, .ui-drpc__day[data-row-end]::before{right: 2px;border-top-right-radius: 6px;border-bottom-right-radius: 6px}.ui-drpc__day button{position: relative;margin: 2px;border-radius: 6px;font-size: 13px;line-height: 20px;font-variant-numeric: tabular-nums;color: var(--ui-drpc-ink);transition: background-color 120ms ease, color 120ms ease, box-shadow 120ms ease, transform 160ms var(--ui-drpc-ease)}.ui-drpc__day button:hover:not(:disabled){background: var(--ui-drpc-fill)}.ui-drpc__day button:active:not(:disabled){transform: scale(0.94)}.ui-drpc__day button:disabled{color: var(--ui-drpc-faint);cursor: default}.ui-drpc__day button[aria-current="date"]{color: var(--ui-drpc-accent);font-weight: 500}.ui-drpc__day button[aria-current="date"]::after{content: "";position: absolute;left: 50%;bottom: 3px;width: 4px;height: 4px;margin-left: -2px;border-radius: 50%;background: var(--ui-drpc-accent)}.ui-drpc__day[data-start] button, .ui-drpc__day[data-end] button{background: var(--ui-drpc-chip) !important;color: var(--ui-drpc-on-chip);font-weight: 500;box-shadow: none !important;animation: ui-drpc-pick 380ms var(--ui-drpc-spring)}.ui-drpc__day[data-start] button[aria-current="date"]::after, .ui-drpc__day[data-end] button[aria-current="date"]::after{background: var(--ui-drpc-today-on-chip)}.ui-drpc__day[data-preview][data-end] button{animation: none}.ui-drpc__day[data-compare-start] button, .ui-drpc__day[data-compare-end] button{box-shadow: inset 0 0 0 0.5px var(--ui-drpc-compare-edge)}.ui-drpc__day-empty::before{display: none}.ui-drpc__foot{display: flex;align-items: flex-end;justify-content: space-between;gap: 12px;padding: 10px 10px 10px 14px;border-top: 0.5px solid var(--ui-drpc-line)}.ui-drpc__summary{display: grid;gap: 8px;min-width: 0}.ui-drpc__summary-range{display: flex;align-items: baseline;gap: 8px;min-width: 0;white-space: nowrap;color: var(--ui-drpc-strong);font-weight: 500}.ui-drpc__summary-range > span:first-child{min-width: 0;overflow: hidden;text-overflow: ellipsis;animation: ui-drpc-in 240ms var(--ui-drpc-ease) both}.ui-drpc__count{flex: none;font-size: 12px;line-height: 16px;font-weight: 400;font-variant-numeric: tabular-nums;color: var(--ui-drpc-muted);animation: ui-drpc-in 240ms var(--ui-drpc-ease) both}.ui-drpc__compare{display: flex;align-items: center;gap: 8px}.ui-drpc__compare-label{font-size: 12px;line-height: 16px;color: var(--ui-drpc-muted)}.ui-drpc__segments{display: inline-flex;flex-wrap: wrap;gap: 4px}.ui-drpc__segment{padding: 4px 10px;border-radius: 6px;box-shadow: inset 0 0 0 0.5px var(--ui-drpc-line);font-weight: 500;white-space: nowrap;color: var(--ui-drpc-text);transition: background-color 120ms ease, color 120ms ease}.ui-drpc__segment:hover:not([aria-checked="true"]){background: var(--ui-drpc-wash);color: var(--ui-drpc-ink)}.ui-drpc__segment[aria-checked="true"]{background: var(--ui-drpc-fill);color: var(--ui-drpc-ink)}.ui-drpc__fold{display: grid;grid-template-rows: 0fr;opacity: 0;margin-top: -8px;transition: grid-template-rows 300ms var(--ui-drpc-ease), opacity 200ms ease, margin-top 300ms var(--ui-drpc-ease)}.ui-drpc__fold[data-open]{grid-template-rows: 1fr;opacity: 1;margin-top: 0}.ui-drpc__fold > div{min-height: 0;overflow: hidden}.ui-drpc__compare-range{display: flex;align-items: center;gap: 6px;font-size: 12px;line-height: 16px;color: var(--ui-drpc-muted);animation: ui-drpc-in 220ms var(--ui-drpc-ease) both}.ui-drpc__compare-range::before{content: "";flex: none;width: 14px;height: 8px;border-radius: 3px;background: var(--ui-drpc-compare);box-shadow: inset 0 0 0 0.5px var(--ui-drpc-compare-edge)}.ui-drpc__buttons{display: flex;flex: none;gap: 8px}.ui-drpc__btn{display: inline-flex;align-items: center;height: 28px;padding: 0 10px;border-radius: 6px;background: var(--ui-drpc-card);box-shadow: var(--ui-drpc-shadow);font-weight: 500;color: var(--ui-drpc-strong);transition: background-color 140ms ease, box-shadow 140ms ease, opacity 140ms ease, transform 140ms ease}.ui-drpc__btn:not(.ui-drpc__btn-primary):hover{box-shadow: var(--ui-drpc-shadow-hover)}.ui-drpc__btn-primary{background: var(--ui-drpc-chip);box-shadow: none;color: var(--ui-drpc-on-chip)}.ui-drpc__btn-primary:hover:not(:disabled){background: var(--ui-drpc-chip-hover)}.ui-drpc__btn:active:not(:disabled){transform: scale(0.97)}.ui-drpc__btn-primary:disabled{opacity: 0.35;cursor: default}@keyframes ui-drpc-open{from{opacity: 0;transform: translateY(-4px) scale(0.98)}to{opacity: 1;transform: none}}@keyframes ui-drpc-slide{from{opacity: 0;transform: translateX(14px)}to{opacity: 1;transform: none}}@keyframes ui-drpc-slide-back{from{opacity: 0;transform: translateX(-14px)}to{opacity: 1;transform: none}}@keyframes ui-drpc-in{from{opacity: 0;transform: translateY(3px)}to{opacity: 1;transform: none}}@keyframes ui-drpc-pick{0%{transform: scale(0.82)}60%{transform: scale(1.06)}100%{transform: scale(1)}}@container (max-width: 600px){.ui-drpc__body{grid-template-columns: 1fr}.ui-drpc__presets{flex-direction: row;gap: 4px;padding: 8px;overflow-x: auto;border-right: 0;border-bottom: 0.5px solid var(--ui-drpc-line);scrollbar-width: none}.ui-drpc__presets::-webkit-scrollbar{display: none}.ui-drpc__preset{height: auto;padding: 4px 10px;box-shadow: inset 0 0 0 0.5px var(--ui-drpc-line)}.ui-drpc__preset-custom{display: none}.ui-drpc__months{grid-template-columns: 1fr;justify-items: center}.ui-drpc__month:not([data-second]){display: none}.ui-drpc__foot{flex-direction: column;align-items: stretch;padding: 10px 10px 10px 12px}.ui-drpc__buttons{justify-content: flex-end}.ui-drpc__compare{flex-wrap: wrap}}@container (max-width: 340px){.ui-drpc__weekdays, .ui-drpc__week{grid-template-columns: repeat(7, 1fr)}.ui-drpc__cal{padding: 10px 8px}.ui-drpc__nav{left: 8px;right: 8px}.ui-drpc__months{justify-items: stretch}}@media (hover: none) and (pointer: coarse){.ui-drpc__trigger{height: 40px}.ui-drpc__day{height: 40px}.ui-drpc__weekdays, .ui-drpc__week{grid-template-columns: repeat(7, minmax(0, 40px))}.ui-drpc__icon-btn{width: 36px;height: 36px}.ui-drpc__month-name{height: 36px;line-height: 36px}.ui-drpc__preset{height: 36px}.ui-drpc__btn{height: 36px;padding: 0 14px}.ui-drpc__segment{padding: 8px 12px}}@media (prefers-reduced-motion: reduce){.ui-drpc *, .ui-drpc *::before, .ui-drpc *::after{animation: none !important;transition: none !important}}:where([data-reduce="1"]) .ui-drpc *,:where([data-reduce="1"]) .ui-drpc *::before,:where([data-reduce="1"]) .ui-drpc *::after{animation: none !important;transition: none !important}:where(.dark, [data-theme="dark"]) .ui-drpc{--ui-drpc-card: #1c1c1e;--ui-drpc-ink: rgba(255, 255, 255, 0.9);--ui-drpc-strong: #ffffff;--ui-drpc-text: rgba(255, 255, 255, 0.62);--ui-drpc-muted: rgba(255, 255, 255, 0.46);--ui-drpc-faint: rgba(255, 255, 255, 0.3);--ui-drpc-icon: rgba(255, 255, 255, 0.5);--ui-drpc-line: rgba(255, 255, 255, 0.08);--ui-drpc-wash: rgba(255, 255, 255, 0.04);--ui-drpc-fill: rgba(255, 255, 255, 0.08);--ui-drpc-fill-strong: rgba(255, 255, 255, 0.13);--ui-drpc-chip: rgba(255, 255, 255, 0.9);--ui-drpc-chip-hover: rgba(255, 255, 255, 0.8);--ui-drpc-on-chip: #111113;--ui-drpc-band: rgba(255, 255, 255, 0.08);--ui-drpc-band-preview: rgba(255, 255, 255, 0.05);--ui-drpc-compare: rgba(77, 141, 255, 0.14);--ui-drpc-compare-edge: rgba(77, 141, 255, 0.55);--ui-drpc-accent: #4d8dff;--ui-drpc-today-on-chip: #0060e2;--ui-drpc-focus: rgba(77, 141, 255, 0.5);--ui-drpc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-drpc-shadow-hover: 0 0 0 0.5px rgba(255, 255, 255, 0.18), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-drpc-shadow-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 12px 28px -10px rgba(0, 0, 0, 0.6), 0 1px 2px 0 rgba(0, 0, 0, 0.4)}`;

export function Demo() {
  return (
    <div className="drp-demo" style={{ width: "min(100%, 652px)" }}>
      <style href="drp-demo" precedence="default">{"@media (width<=760px){.drp-demo .ui-drpc{--ui-drpc-panel-width:100%;display:block}}"}</style>
      <DateRangePicker defaultOpen defaultCompare="off" />
    </div>
  );
}
