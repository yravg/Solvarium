// Billing Schedule, template 1: affectUI's Billing Schedule (clean style), ported one to one.
// Build a contract phase: start date and duration, product lines with how often they repeat and when they're
// billed, plus an optional discount and minimum commitment. The first invoice and phase total update live.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

export type RepeatId = "once" | "monthly" | "quarterly" | "yearly";
export type DurationId = "milestone" | "1m" | "3m" | "6m" | "12m";
export type CatalogItem = { name: string; repeat: RepeatId; price: number };
export type ScheduleLine =
  | { id: string; kind: "product"; name: string; repeat: RepeatId; price: number; timing: "advance" | "arrears" }
  | { id: string; kind: "discount"; name: string; percent: number }
  | { id: string; kind: "minimum"; name: string; amount: number };
export type BillingScheduleValue = { phase: string; start: string; duration: DurationId; lines: ScheduleLine[] };

export type BillingScheduleProps = {
  title?: string;
  phase?: string;
  currency?: string;
  catalog?: CatalogItem[];
  defaultLines?: ScheduleLine[];
  defaultStart?: string;
  onChange?: (schedule: BillingScheduleValue) => void;
  className?: string;
};

const DURATIONS: { id: DurationId; label: string; months: number }[] = [
  { id: "milestone", label: "Milestone", months: 0 },
  { id: "1m", label: "1 month", months: 1 },
  { id: "3m", label: "3 months", months: 3 },
  { id: "6m", label: "6 months", months: 6 },
  { id: "12m", label: "12 months", months: 12 },
];
const REPEATS: { id: RepeatId; label: string; perYear: number }[] = [
  { id: "once", label: "Once", perYear: 0 },
  { id: "monthly", label: "Monthly", perYear: 12 },
  { id: "quarterly", label: "Quarterly", perYear: 4 },
  { id: "yearly", label: "Yearly", perYear: 1 },
];
const CATALOG: CatalogItem[] = [
  { name: "Set-up fee", repeat: "once", price: 4999 },
  { name: "Platform licence", repeat: "monthly", price: 1200 },
  { name: "Premium support", repeat: "monthly", price: 350 },
  { name: "Extra seats (10)", repeat: "monthly", price: 240 },
  { name: "Onboarding workshop", repeat: "once", price: 1500 },
];
const repeatOf = (id: string) => REPEATS.find((r) => r.id === id) ?? REPEATS[0];
const finite = (n: number) => (Number.isFinite(n) ? n : 0);
let lineCount = 0;
const nextId = () => `l${++lineCount}`;

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);
const REPEAT_ICON = "M17 3.5 19.5 6 17 8.5M19.5 6H9a5 5 0 0 0-5 5M7 20.5 4.5 18 7 15.5M4.5 18H15a5 5 0 0 0 5-5";
const DISCOUNT_ICON = "M9 15 15 9M9.5 9.5h.01M14.5 14.5h.01M12 3l2.1 1.6 2.6-.2.9 2.5 2.3 1.2-.4 2.6L21 12.6l-1.5 2.1.4 2.6-2.3 1.2-.9 2.5-2.6-.2L12 21.4l-2.1-1.6-2.6.2-.9-2.5L4.1 16.3l.4-2.6L3 12l1.5-2.1-.4-2.6 2.3-1.2.9-2.5 2.6.2Z";
const MINIMUM_ICON = "M5 19.5h14M7 15.5h10M9 11.5h6M10 7.5h4M12 4v1";

export function BillingSchedule({
  title = "Create a billing schedule",
  phase = "Build-out phase",
  currency = "$",
  catalog = CATALOG,
  defaultLines = [{ id: "seed-1", kind: "product", name: "Set-up fee", repeat: "once", price: 4999, timing: "advance" }],
  defaultStart = "2026-01-01",
  onChange,
  className,
}: BillingScheduleProps) {
  const [phaseName, setPhaseName] = useState(phase);
  const [start, setStart] = useState(defaultStart);
  const [duration, setDuration] = useState<DurationId>("milestone");
  const [lines, setLines] = useState<ScheduleLine[]>(defaultLines);
  const [menu, setMenu] = useState<"duration" | "product" | null>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const outerRef = useAutoHeight(rowsRef);
  useEffect(() => {
    onChange?.({ phase: phaseName, start, duration, lines });
  }, [phaseName, start, duration, lines, onChange]);

  const money = (value: number) => {
    const n = finite(value);
    return n !== 0 && Math.abs(n) < 0.005
      ? `${n < 0 ? "-" : ""}<${currency}0.01`
      : `${n < 0 ? "-" : ""}${currency}${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };
  const dateText = (d: Date) => (isNaN(d.getTime()) ? "–" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
  const isoText = (iso: string) => dateText(new Date(`${iso}T12:00:00`));
  const span = DURATIONS.find((d) => d.id === duration)!;
  const end = (() => {
    if (!span.months) return "Milestone";
    const d = new Date(`${start}T12:00:00`);
    return isNaN(d.getTime()) ? "–" : (d.setMonth(d.getMonth() + span.months), d.setDate(d.getDate() - 1), dateText(d));
  })();
  const update = (id: string, change: Partial<ScheduleLine>) => setLines((list) => list.map((l) => (l.id === id ? ({ ...l, ...change } as ScheduleLine) : l)));
  const remove = (id: string) => setLines((list) => list.filter((l) => l.id !== id));
  // New products go after the other products, above a discount or minimum.
  const addProduct = (item: CatalogItem) => {
    setLines((list) => [...list.filter((l) => l.kind === "product"), { id: nextId(), kind: "product", ...item, timing: "advance" }, ...list.filter((l) => l.kind !== "product")]);
    setMenu(null);
  };
  const hasDiscount = lines.some((l) => l.kind === "discount");
  const hasMinimum = lines.some((l) => l.kind === "minimum");
  const products = lines.filter((l): l is Extract<ScheduleLine, { kind: "product" }> => l.kind === "product");
  const discount = lines.find((l): l is Extract<ScheduleLine, { kind: "discount" }> => l.kind === "discount");
  const minimum = lines.find((l): l is Extract<ScheduleLine, { kind: "minimum" }> => l.kind === "minimum");
  const factor = 1 - Math.min(100, Math.max(0, finite(discount?.percent ?? 0))) / 100;
  const firstInvoice = products.filter((p) => p.timing === "advance").reduce((sum, p) => sum + finite(p.price), 0) * factor;
  const months = span.months || 1;
  const phaseSum =
    products.reduce((sum, p) => {
      const perYear = repeatOf(p.repeat).perYear;
      return sum + (perYear ? finite(p.price) * Math.max(1, Math.round((perYear * months) / 12)) : finite(p.price));
    }, 0) * factor;
  const floor = finite(minimum?.amount ?? 0);
  const phaseTotal = Math.max(phaseSum, floor);

  return (
    <div className={["ui-bsc", className].filter(Boolean).join(" ")}>
      <style href="ui-billing-schedule-clean" precedence="default">
        {CSS}
      </style>
      <div className="ui-bsc__head">
        <p className="ui-bsc__title" dir="auto">
          {title}
        </p>
        <div className="ui-bsc__summary">
          <input
            className="ui-bsc__phase"
            value={phaseName}
            onChange={(e) => setPhaseName(e.target.value)}
            aria-label="Phase name"
            title={phaseName}
            dir="auto"
            size={Math.max(6, Math.min(40, phaseName.length))}
          />
          <span className="ui-bsc__dot" aria-hidden="true">
            {"·"}
          </span>
          <span className="ui-bsc__date">{isoText(start)}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12h14m0 0-5-5m5 5-5 5" />
          </svg>
          <span key={end} className="ui-bsc__end">
            {end}
          </span>
        </div>
      </div>
      <div className="ui-bsc__fields">
        <label className="ui-bsc__field">
          <span className="ui-bsc__label">Start date</span>
          <span className="ui-bsc__input">
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
            <Icon d="M7 4v3M17 4v3M4.5 9.5h15M6 6h12a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 18 20H6a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 6 6Z" />
          </span>
        </label>
        <div className="ui-bsc__field">
          <span className="ui-bsc__label" id="ui-bsc-duration">
            Duration
          </span>
          <Dropdown open={menu === "duration"} onOpenChange={(open) => setMenu(open ? "duration" : null)} label={span.label} labelledBy="ui-bsc-duration">
            {DURATIONS.map((d) => (
              <button key={d.id} type="button" role="option" aria-selected={d.id === duration} onClick={() => (setDuration(d.id), setMenu(null))}>
                {d.label}
                {d.id === duration && <Icon d="m6 12.5 4 4 8-9" />}
              </button>
            ))}
          </Dropdown>
        </div>
      </div>
      <div className="ui-bsc__table" role="table" aria-label="Billing lines">
        <div className="ui-bsc__row ui-bsc__row--head" role="row">
          <span role="columnheader">Name</span>
          <span role="columnheader">Repeats</span>
          <span role="columnheader" className="ui-bsc__right">
            Price
          </span>
        </div>
        <div className="ui-bsc__rows-outer" ref={outerRef}>
          <div ref={rowsRef}>
            {lines.length === 0 && <p className="ui-bsc__empty">No products yet {"–"} add one below.</p>}
            {lines.map((line) => (
              <div key={line.id} className="ui-bsc__row" role="row" data-kind={line.kind}>
                <span role="cell" className="ui-bsc__name">
                  {line.kind !== "product" && (
                    <span className="ui-bsc__tag" aria-hidden="true">
                      <Icon d={line.kind === "discount" ? DISCOUNT_ICON : MINIMUM_ICON} />
                    </span>
                  )}
                  <span className="ui-bsc__name-text" dir="auto" title={line.name}>
                    {line.name}
                  </span>
                </span>
                <span role="cell">
                  {line.kind === "product" ? (
                    <label className="ui-bsc__repeat">
                      <Icon d={REPEAT_ICON} />
                      <select value={repeatOf(line.repeat).id} onChange={(e) => update(line.id, { repeat: e.target.value as RepeatId })} aria-label={`${line.name} repeats`}>
                        {REPEATS.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <span className="ui-bsc__muted">{line.kind === "discount" ? "Whole phase" : "Per phase"}</span>
                  )}
                </span>
                <span role="cell" className="ui-bsc__price">
                  <span className="ui-bsc__price-main">
                    {line.kind === "product" && (
                      <>
                        <NumberInput value={line.price} prefix={currency} onChange={(price) => update(line.id, { price })} label={`${line.name} price`} />
                        <span className="ui-bsc__muted">
                          / {repeatOf(line.repeat).id === "once" ? "once" : repeatOf(line.repeat).label.toLowerCase().replace("ly", "")}
                        </span>
                      </>
                    )}
                    {line.kind === "discount" && (
                      <>
                        <NumberInput value={line.percent} suffix="%" max={100} onChange={(percent) => update(line.id, { percent })} label="Discount percent" />
                        <span className="ui-bsc__muted">off</span>
                      </>
                    )}
                    {line.kind === "minimum" && (
                      <>
                        <NumberInput value={line.amount} prefix={currency} onChange={(amount) => update(line.id, { amount })} label="Minimum commitment" />
                        <span className="ui-bsc__muted">minimum</span>
                      </>
                    )}
                    <button type="button" className="ui-bsc__remove" aria-label={`Remove ${line.name}`} onClick={() => remove(line.id)}>
                      <Icon d="M7 7l10 10M17 7 7 17" />
                    </button>
                  </span>
                  {line.kind === "product" && (
                    <select
                      className="ui-bsc__timing"
                      value={line.timing}
                      onChange={(e) => update(line.id, { timing: e.target.value as "advance" | "arrears" })}
                      aria-label={`${line.name} billed`}
                    >
                      <option value="advance">Billed in advance</option>
                      <option value="arrears">Billed in arrears</option>
                    </select>
                  )}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="ui-bsc__actions">
        <Dropdown
          open={menu === "product"}
          onOpenChange={(open) => setMenu(open ? "product" : null)}
          label={
            <>
              <Icon d="M12 5.5v13M5.5 12h13" />
              Add product
            </>
          }
          button
          up
        >
          {catalog.length === 0 && <p className="ui-bsc__menu-empty">No products to add</p>}
          {catalog.map((item, i) => (
            <button key={`${item.name}-${i}`} type="button" role="option" aria-selected={false} onClick={() => addProduct(item)}>
              <span>
                {item.name}
                <small>
                  {money(item.price)} {"·"} {repeatOf(item.repeat).label.toLowerCase()}
                </small>
              </span>
            </button>
          ))}
        </Dropdown>
        <span className="ui-bsc__spacer" />
        <button
          type="button"
          className="ui-bsc__btn"
          disabled={hasDiscount}
          onClick={() => setLines((list) => [...list, { id: nextId(), kind: "discount", name: "Discount", percent: 10 }])}
        >
          <Icon d={DISCOUNT_ICON} />
          Add discount
        </button>
        <button
          type="button"
          className="ui-bsc__btn"
          disabled={hasMinimum}
          onClick={() => setLines((list) => [...list, { id: nextId(), kind: "minimum", name: "Minimum commitment", amount: 10000 }])}
        >
          <Icon d={MINIMUM_ICON} />
          Add minimum
        </button>
      </div>
      <div className="ui-bsc__totals" aria-live="polite">
        <span className="ui-bsc__total">
          <span className="ui-bsc__total-label">First invoice</span>
          <b>{money(firstInvoice)}</b>
        </span>
        <span className="ui-bsc__total ui-bsc__total--phase">
          {minimum && phaseTotal === floor && phaseSum < floor && <em>Minimum applies</em>}
          <span className="ui-bsc__total-label">{span.months ? `Phase total (${span.label})` : "Phase total"}</span>
          <b>{money(phaseTotal)}</b>
        </span>
      </div>
    </div>
  );
}

/** Amount field: shows a formatted number, edits the raw one, commits on blur or Enter. */
function NumberInput({ value, onChange, prefix, suffix, max, label }: { value: number; onChange: (n: number) => void; prefix?: string; suffix?: string; max?: number; label: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const n = Math.min(max ?? Infinity, Number.isFinite(value) ? value : 0);
  const negative = draft === null && n < 0;
  const shown = draft ?? Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: suffix ? 0 : 2, maximumFractionDigits: 2 });
  return (
    <span className="ui-bsc__num">
      {negative && "-"}
      {prefix}
      <input
        value={shown}
        inputMode="decimal"
        aria-label={label}
        size={Math.max(2, shown.length)}
        onFocus={() => setDraft(String(n))}
        onChange={(e) => setDraft(e.target.value.replace(/[^\d.]/g, ""))}
        onBlur={() => {
          onChange(Math.max(0, Math.min(max ?? Infinity, parseFloat(draft ?? "") || 0)));
          setDraft(null);
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
      {suffix}
    </span>
  );
}

function Dropdown({
  open,
  onOpenChange,
  label,
  labelledBy,
  accent,
  button,
  up,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: ReactNode;
  labelledBy?: string;
  accent?: boolean;
  button?: boolean;
  up?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onOpenChange(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onOpenChange(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open, onOpenChange]);
  return (
    <div className="ui-bsc__dd" ref={ref}>
      <button
        type="button"
        className={button ? "ui-bsc__btn" : accent ? "ui-bsc__select ui-bsc__select--accent" : "ui-bsc__select"}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={labelledBy}
        onClick={() => onOpenChange(!open)}
      >
        <span className="ui-bsc__select-label">{label}</span>
        {!button && <Icon d="m7 10 5 5 5-5" />}
      </button>
      {open && (
        <div className="ui-bsc__menu" role="listbox" data-up={up ? "" : undefined}>
          {children}
        </div>
      )}
    </div>
  );
}

/** Keeps the outer box at the inner box's height, so added and removed rows slide (after the first frame). */
function useAutoHeight(inner: RefObject<HTMLDivElement | null>) {
  const outer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = outer.current;
    const content = inner.current;
    if (!box || !content) return;
    const fit = () => {
      box.style.height = `${content.offsetHeight}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(content);
    const frame = requestAnimationFrame(() => box.setAttribute("data-smooth", ""));
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [inner]);
  return outer;
}

const CSS = `.ui-bsc{--ui-bsc-card: #ffffff;--ui-bsc-ink: rgba(0, 0, 0, 0.88);--ui-bsc-strong: #000000;--ui-bsc-text: rgba(0, 0, 0, 0.61);--ui-bsc-muted: rgba(0, 0, 0, 0.45);--ui-bsc-faint: rgba(0, 0, 0, 0.27);--ui-bsc-icon: rgba(0, 0, 0, 0.447);--ui-bsc-line: rgba(0, 0, 0, 0.06);--ui-bsc-wash: rgba(0, 0, 0, 0.03);--ui-bsc-fill: rgba(0, 0, 0, 0.06);--ui-bsc-accent: rgba(0, 96, 226, 0.765);--ui-bsc-pick: rgba(0, 96, 226, 0.05);--ui-bsc-pick-edge: rgba(0, 96, 226, 0.35);--ui-bsc-focus: rgba(0, 96, 226, 0.35);--ui-bsc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-bsc-shadow-hover: 0 0 0 0.5px rgba(0, 0, 0, 0.12), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-bsc-shadow-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.16), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-bsc-ease: cubic-bezier(0.22, 1, 0.36, 1);position: relative;box-sizing: border-box;container-type: inline-size;width: 100%;max-width: 560px;border-radius: 10px;background: var(--ui-bsc-card);box-shadow: var(--ui-bsc-shadow);font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-bsc-ink);-webkit-font-smoothing: antialiased}.ui-bsc *, .ui-bsc *::before, .ui-bsc *::after{box-sizing: border-box}:where(.ui-bsc) button, :where(.ui-bsc) select, :where(.ui-bsc) input{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit}:where(.ui-bsc) button{cursor: pointer;-webkit-tap-highlight-color: transparent}.ui-bsc button:focus-visible, .ui-bsc select:focus-visible{outline: 2px solid var(--ui-bsc-focus);outline-offset: 1px}.ui-bsc svg{display: block;width: 16px;height: 16px;flex: none;fill: none;stroke: currentColor;stroke-width: 1.65;stroke-linecap: round;stroke-linejoin: round}.ui-bsc__head{display: grid;gap: 2px;padding: 14px 14px 12px}.ui-bsc__title{margin: 0;overflow-wrap: anywhere;font-size: 15px;line-height: 24px;font-weight: 500;color: var(--ui-bsc-strong)}.ui-bsc__summary{display: flex;align-items: center;gap: 6px;min-width: 0;color: var(--ui-bsc-text);white-space: nowrap}.ui-bsc__phase{min-width: 0;max-width: 100%;margin-left: -4px;padding: 0 4px;border-radius: 5px;font-weight: 500;color: var(--ui-bsc-ink);outline: none;text-overflow: ellipsis;field-sizing: content;transition: background-color 120ms ease, box-shadow 120ms ease}.ui-bsc__phase:hover{background: var(--ui-bsc-wash)}.ui-bsc__phase:focus{background: var(--ui-bsc-pick);box-shadow: inset 0 0 0 0.5px var(--ui-bsc-pick-edge)}.ui-bsc__dot{color: var(--ui-bsc-faint)}.ui-bsc__summary svg{width: 14px;height: 14px;color: var(--ui-bsc-faint)}.ui-bsc__end{animation: ui-bsc-fade 260ms ease both}.ui-bsc__fields{display: grid;grid-template-columns: 1fr 1fr;gap: 10px;padding: 0 14px 14px}.ui-bsc__field{display: grid;gap: 6px;min-width: 0}.ui-bsc__label{font-size: 12px;line-height: 16px;color: var(--ui-bsc-text)}.ui-bsc__input, .ui-bsc__select{position: relative;display: flex;align-items: center;justify-content: space-between;gap: 8px;width: 100%;height: 32px;padding: 0 8px 0 10px;border-radius: 8px;background: var(--ui-bsc-card);box-shadow: var(--ui-bsc-shadow);color: var(--ui-bsc-ink);text-align: left;transition: box-shadow 140ms ease}.ui-bsc__select:hover, .ui-bsc__input:hover{box-shadow: var(--ui-bsc-shadow-hover)}.ui-bsc__input input{flex: 1;min-width: 0;height: 100%;outline: none;font-variant-numeric: tabular-nums}.ui-bsc__input input::-webkit-calendar-picker-indicator{position: absolute;inset: 0;width: auto;height: auto;opacity: 0;cursor: pointer}.ui-bsc__input svg{color: var(--ui-bsc-icon);pointer-events: none}.ui-bsc__input:focus-within{outline: 2px solid var(--ui-bsc-focus);outline-offset: 1px}.ui-bsc__select svg{color: var(--ui-bsc-icon);transition: transform 220ms var(--ui-bsc-ease)}.ui-bsc__select[aria-expanded="true"] svg{transform: rotate(180deg)}.ui-bsc__select--accent{background: var(--ui-bsc-pick);box-shadow: inset 0 0 0 0.5px var(--ui-bsc-pick-edge)}.ui-bsc__dd{position: relative}.ui-bsc__menu{position: absolute;top: calc(100% + 6px);left: 0;right: 0;z-index: 5;display: grid;gap: 1px;min-width: 220px;padding: 4px;border-radius: 10px;background: var(--ui-bsc-card);box-shadow: var(--ui-bsc-shadow-pop);animation: ui-bsc-menu 200ms var(--ui-bsc-ease) both;transform-origin: top}.ui-bsc__menu{max-width: min(360px, calc(100vw - 32px));max-height: min(320px, 60vh);overflow-y: auto;overscroll-behavior: contain}.ui-bsc__menu button{overflow-wrap: anywhere}.ui-bsc__menu-empty{margin: 0;padding: 6px 8px;color: var(--ui-bsc-muted)}.ui-bsc__menu[data-up]{top: auto;bottom: calc(100% + 6px);right: auto;transform-origin: bottom left}.ui-bsc__menu button{display: flex;align-items: center;justify-content: space-between;gap: 10px;min-height: 28px;padding: 4px 8px;border-radius: 6px;text-align: left;color: var(--ui-bsc-ink);transition: background-color 90ms ease-out}.ui-bsc__menu button:hover{background: var(--ui-bsc-fill)}.ui-bsc__menu button svg{color: var(--ui-bsc-accent)}.ui-bsc__menu small{display: block;font-size: 12px;line-height: 16px;color: var(--ui-bsc-muted)}.ui-bsc__table{border-top: 0.5px solid var(--ui-bsc-line)}.ui-bsc__row{display: grid;grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr) 216px;align-items: center;gap: 12px;min-height: 48px;padding: 6px 10px 6px 14px;border-bottom: 0.5px solid var(--ui-bsc-line);transition: background-color 120ms ease;animation: ui-bsc-row 320ms var(--ui-bsc-ease) both}.ui-bsc__rows-outer .ui-bsc__row:hover{background: var(--ui-bsc-wash)}.ui-bsc__row--head{min-height: 32px;padding-top: 8px;padding-bottom: 8px;font-size: 10px;line-height: 16px;font-weight: 500;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-bsc-muted);animation: none}.ui-bsc__right{text-align: right;padding-right: 36px}.ui-bsc__rows-outer{overflow: hidden}.ui-bsc__rows-outer[data-smooth]{transition: height 320ms var(--ui-bsc-ease)}.ui-bsc__empty{margin: 0;padding: 14px;border-bottom: 0.5px solid var(--ui-bsc-line);color: var(--ui-bsc-muted)}.ui-bsc__name{display: flex;align-items: center;gap: 8px;min-width: 0;font-weight: 500;color: var(--ui-bsc-ink)}.ui-bsc__name-text{min-width: 0;overflow: hidden;text-overflow: ellipsis;white-space: nowrap}.ui-bsc__tag{display: grid;place-items: center;width: 20px;height: 20px;flex: none;border-radius: 5px;background: var(--ui-bsc-fill);color: var(--ui-bsc-icon)}.ui-bsc__tag svg{width: 14px;height: 14px}.ui-bsc__muted{font-size: 12px;line-height: 16px;color: var(--ui-bsc-muted);white-space: nowrap}.ui-bsc__repeat{position: relative;display: inline-flex;align-items: center;gap: 4px;color: var(--ui-bsc-icon)}.ui-bsc__repeat select{color: var(--ui-bsc-text)}.ui-bsc__repeat select, .ui-bsc__timing{height: 24px;padding: 0 6px;border-radius: 6px;appearance: none;cursor: pointer;transition: background-color 120ms ease, color 120ms ease}.ui-bsc__repeat select:hover, .ui-bsc__timing:hover{background: var(--ui-bsc-fill);color: var(--ui-bsc-ink)}.ui-bsc__timing{height: 20px;margin: 0 30px 0 0;padding: 0 4px;font-size: 12px;line-height: 16px;color: var(--ui-bsc-muted);text-align: right}.ui-bsc__price{display: grid;justify-items: end;min-width: 0}.ui-bsc__price-main{display: flex;align-items: center;gap: 4px;white-space: nowrap}.ui-bsc__num{display: inline-flex;align-items: center;font-weight: 500;color: var(--ui-bsc-ink);font-variant-numeric: tabular-nums}.ui-bsc__num input{height: 24px;padding: 0 1px;border-radius: 5px;outline: none;font-weight: 500;text-align: right;font-variant-numeric: tabular-nums;field-sizing: content;min-width: 2ch;transition: background-color 120ms ease, box-shadow 120ms ease}.ui-bsc__num input:hover{background: var(--ui-bsc-fill)}.ui-bsc__num input:focus{background: var(--ui-bsc-pick);box-shadow: inset 0 0 0 0.5px var(--ui-bsc-pick-edge)}.ui-bsc__remove{display: grid;place-items: center;width: 28px;height: 28px;margin-left: 2px;border-radius: 6px;color: var(--ui-bsc-icon);opacity: 0;transition: opacity 120ms ease, background-color 120ms ease, color 120ms ease}.ui-bsc__row:hover .ui-bsc__remove, .ui-bsc__remove:focus-visible{opacity: 1}.ui-bsc__remove:hover{background: var(--ui-bsc-wash);color: var(--ui-bsc-ink)}.ui-bsc__actions{display: flex;align-items: center;gap: 8px;padding: 10px 14px 12px}.ui-bsc__spacer{flex: 1}.ui-bsc__btn{display: inline-flex;align-items: center;gap: 6px;height: 28px;padding: 0 10px 0 8px;border-radius: 6px;background: var(--ui-bsc-card);box-shadow: var(--ui-bsc-shadow);font-weight: 500;color: var(--ui-bsc-strong);white-space: nowrap;transition: box-shadow 140ms ease, opacity 200ms ease, transform 140ms ease}.ui-bsc__btn:hover:not(:disabled){box-shadow: var(--ui-bsc-shadow-hover)}.ui-bsc__btn:active:not(:disabled){transform: scale(0.97)}.ui-bsc__btn:disabled{opacity: 0.4;cursor: default}.ui-bsc__btn svg{color: var(--ui-bsc-icon)}.ui-bsc__select-label{display: inline-flex;align-items: center;gap: 6px;min-width: 0}.ui-bsc__totals{display: flex;align-items: center;justify-content: space-between;gap: 6px 16px;flex-wrap: wrap;padding: 10px 14px;border-top: 0.5px solid var(--ui-bsc-line)}.ui-bsc__total{display: inline-flex;align-items: baseline;gap: 8px;min-width: 0;white-space: nowrap}.ui-bsc__total-label{font-size: 12px;line-height: 16px;color: var(--ui-bsc-muted)}.ui-bsc__total{flex-wrap: wrap;white-space: normal}.ui-bsc__total-label{white-space: nowrap}.ui-bsc__total b{white-space: nowrap;font-size: 15px;line-height: 24px;font-weight: 500;color: var(--ui-bsc-strong);font-variant-numeric: tabular-nums}.ui-bsc__total em{align-self: center;padding: 2px 6px;border-radius: 5px;background: var(--ui-bsc-pick);font-size: 11px;line-height: 16px;font-style: normal;font-weight: 500;color: var(--ui-bsc-accent);animation: ui-bsc-fade 220ms ease both}@keyframes ui-bsc-fade{from{opacity: 0}}@keyframes ui-bsc-row{from{opacity: 0;transform: translateY(-4px)}}@keyframes ui-bsc-menu{from{opacity: 0;transform: scale(0.97) translateY(-4px)}}@container (max-width: 500px){.ui-bsc__fields{grid-template-columns: 1fr}.ui-bsc__summary{flex-wrap: wrap;row-gap: 0}.ui-bsc__row{grid-template-columns: minmax(0, 1fr);gap: 2px;padding: 10px 8px 10px 14px}.ui-bsc__row > :nth-child(2){display: none}.ui-bsc__row--head{display: none}.ui-bsc__price{justify-items: stretch}.ui-bsc__price-main{justify-content: flex-start}.ui-bsc__num{margin-left: -2px}.ui-bsc__timing{justify-self: start;margin: 0 0 0 -4px}.ui-bsc__remove{opacity: 1;margin-left: auto}.ui-bsc__actions{flex-wrap: wrap}.ui-bsc__spacer{display: none}.ui-bsc__totals{flex-direction: column;align-items: stretch}.ui-bsc__total{justify-content: space-between}.ui-bsc__total--phase .ui-bsc__total-label{margin-right: auto;order: -1}}@media (hover: none) and (pointer: coarse){.ui-bsc__input, .ui-bsc__select{height: 40px}.ui-bsc__btn{height: 36px;padding: 0 12px 0 10px}.ui-bsc__menu button{min-height: 40px}.ui-bsc__remove{width: 36px;height: 36px;opacity: 1}.ui-bsc__repeat select{height: 32px}.ui-bsc__num input{height: 32px}}@media (prefers-reduced-motion: reduce){.ui-bsc__rows-outer[data-smooth]{transition: none}.ui-bsc__row, .ui-bsc__menu, .ui-bsc__end, .ui-bsc__total em{animation: none}}:where([data-reduce="1"]) .ui-bsc__rows-outer[data-smooth]{transition: none}:where([data-reduce="1"]) .ui-bsc__row, :where([data-reduce="1"]) .ui-bsc__menu, :where([data-reduce="1"]) .ui-bsc__end, :where([data-reduce="1"]) .ui-bsc__total em{animation: none}.ui-bsc input:not([type="checkbox"]):not([type="radio"]):focus-visible, .ui-bsc textarea:focus-visible, .ui-bsc [contenteditable]:focus-visible{outline: none}:where(.dark, [data-theme="dark"]) .ui-bsc{--ui-bsc-card: #1c1c1e;--ui-bsc-ink: rgba(255, 255, 255, 0.9);--ui-bsc-strong: #ffffff;--ui-bsc-text: rgba(255, 255, 255, 0.62);--ui-bsc-muted: rgba(255, 255, 255, 0.46);--ui-bsc-faint: rgba(255, 255, 255, 0.3);--ui-bsc-icon: rgba(255, 255, 255, 0.5);--ui-bsc-line: rgba(255, 255, 255, 0.08);--ui-bsc-wash: rgba(255, 255, 255, 0.04);--ui-bsc-fill: rgba(255, 255, 255, 0.08);--ui-bsc-accent: #4d8dff;--ui-bsc-pick: rgba(77, 141, 255, 0.14);--ui-bsc-pick-edge: rgba(77, 141, 255, 0.5);--ui-bsc-focus: rgba(77, 141, 255, 0.5);--ui-bsc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-bsc-shadow-hover: 0 0 0 0.5px rgba(255, 255, 255, 0.18), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-bsc-shadow-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 12px 28px -10px rgba(0, 0, 0, 0.6), 0 1px 2px 0 rgba(0, 0, 0, 0.4)}:where(.dark, [data-theme="dark"]) .ui-bsc__input input{color-scheme: dark}:where(.dark, [data-theme="dark"]) .ui-bsc select option{background: #1c1c1e;color: rgba(255, 255, 255, 0.9)}`;

function DemoBody() {
  return (
    <div className="billing-schedule-demo" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", placeItems: "center", width: "100%" }}>
      <BillingSchedule />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `@media (width>=761px){.stage .billing-schedule-demo .ui-bsc{zoom:1.08}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-billing-schedule" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
