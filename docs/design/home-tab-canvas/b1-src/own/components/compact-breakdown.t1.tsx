// Compact Breakdown, template 1: affectUI's Compact Breakdown (clean style), ported one to one.
// A total with its change, a stacked bar and a ranked list of parts. Hover a part to see its value and share;
// switching the period tweens every number and slides the rows into their new order.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useReducedMotion } from "../_shared";

export type BreakdownItem = { id?: string; label: string; value: number; color?: string };
export type BreakdownPeriod = { id: string; label: string };

export type CompactBreakdownProps = {
  title?: string;
  items: BreakdownItem[];
  periods?: BreakdownPeriod[];
  period?: string;
  defaultPeriod?: string;
  onPeriodChange?: (id: string) => void;
  delta?: number;
  format?: (value: number) => string;
  totalLabel?: string;
  footer?: ReactNode | null;
  className?: string;
};

type Part = { key: string; label: string; color: string };

const whole = (n: number) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n);
const COLORS = ["var(--ui-cbc-c1)", "var(--ui-cbc-c2)", "var(--ui-cbc-c3)", "var(--ui-cbc-c4)", "var(--ui-cbc-c5)"];
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const easeOutQuart = (t: number) => 1 - (1 - t) ** 4;
const keyOf = (item: BreakdownItem) => item.id ?? item.label;
const nonNegative = (n: number) => (Number.isFinite(n) ? Math.max(0, n) : 0);
const percent = (n: number) => (n > 0 && n < 1 ? "<1%" : n > 99 && n < 100 ? ">99%" : `${Math.round(n)}%`);

/** Tweens a record of numbers: the first run takes `first` ms, later changes `later` ms. */
function useTween(target: Record<string, number>, first: number, later: number) {
  const reduced = useReducedMotion();
  const [values, setValues] = useState<Record<string, number>>(() => Object.fromEntries(Object.keys(target).map((k) => [k, 0])));
  const current = useRef(values);
  const started = useRef(false);
  const signature = JSON.stringify(target);
  useEffect(() => {
    const goal: Record<string, number> = JSON.parse(signature);
    const from = { ...current.current };
    if (reduced) {
      current.current = goal;
      setValues(goal);
      return;
    }
    const duration = started.current ? later : first;
    started.current = true;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const k = easeOutQuart(t);
      const next: Record<string, number> = {};
      for (const key in goal) next[key] = (from[key] ?? 0) + (goal[key] - (from[key] ?? 0)) * k;
      current.current = next;
      setValues(next);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [signature]);
  return values;
}

export function CompactBreakdown({
  title = "Breakdown",
  items,
  periods,
  period: periodProp,
  defaultPeriod,
  onPeriodChange,
  delta,
  format = whole,
  totalLabel = "Total",
  footer,
  className,
}: CompactBreakdownProps) {
  const reduced = useReducedMotion();
  const id = useId();
  const [ownPeriod, setOwnPeriod] = useState(defaultPeriod ?? periods?.[0]?.id);
  const period = periodProp ?? ownPeriod;
  const [hovered, setHovered] = useState<string | null>(null);
  // Every part ever seen keeps its slot and color, so colors stay put across periods.
  const parts = useRef<Part[]>([]);
  const seen = new Map<string, number>();
  const keyed = items.map((item) => {
    const base = keyOf(item);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return { item, key: n ? `${base}#${n}` : base };
  });
  for (const { item, key } of keyed) {
    const part = parts.current.find((p) => p.key === key);
    if (part) {
      part.label = item.label;
      if (item.color) part.color = item.color;
    } else parts.current.push({ key, label: item.label, color: item.color ?? COLORS[parts.current.length] ?? "var(--ui-cbc-c5)" });
  }
  const values = new Map(keyed.map(({ item, key }) => [key, nonNegative(item.value)]));
  const total = [...values.values()].reduce((sum, v) => sum + v, 0);
  const active = hovered !== null && values.has(hovered) ? hovered : null;
  const target: Record<string, number> = { "#total": total, "#figure": active ? values.get(active) ?? 0 : total };
  for (const part of parts.current) target[part.key] = values.get(part.key) ?? 0;
  const shown = useTween(target, 900, 620);
  const shownTotal = Math.max(shown["#total"] ?? 0, 1e-4);
  // Parts that left the period fade out at the bottom until their value has tweened to zero.
  const rows = parts.current
    .map((p) => ({ ...p, value: values.get(p.key) ?? 0, leaving: !values.has(p.key) }))
    .filter((p) => !p.leaving || (shown[p.key] ?? 0) > 0.5)
    .sort((a, b) => Number(a.leaving) - Number(b.leaving) || b.value - a.value);
  const order = rows.map((r) => r.key).join("|");
  const largest = rows.find((r) => !r.leaving && r.value > 0);
  const rowEls = useRef(new Map<string, HTMLLIElement>());
  const lastTops = useRef(new Map<string, number>());

  // FLIP the rows into their new ranking.
  useLayoutEffect(() => {
    const tops = new Map<string, number>();
    rowEls.current.forEach((el, k) => tops.set(k, el.offsetTop));
    if (!reduced)
      tops.forEach((top, k) => {
        const before = lastTops.current.get(k);
        const el = rowEls.current.get(k);
        if (el && before !== undefined && before !== top) el.animate([{ transform: `translateY(${before - top}px)` }, { transform: "none" }], { duration: 560, easing: EASE });
      });
    lastTops.current = tops;
  }, [order]);

  const switchRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const pillPlaced = useRef(false);
  // The pill slides under the checked option; the first placement jumps without a transition.
  useLayoutEffect(() => {
    const group = switchRef.current;
    const pill = pillRef.current;
    const checked = group?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!group || !pill || !checked) return;
    const place = () => {
      if (!pillPlaced.current) pill.style.transition = "none";
      pill.style.width = `${checked.offsetWidth}px`;
      pill.style.height = `${checked.offsetHeight}px`;
      pill.style.transform = `translate(${checked.offsetLeft}px, ${checked.offsetTop}px)`;
      pill.style.opacity = "1";
      if (!pillPlaced.current) {
        void pill.offsetWidth;
        pill.style.transition = "";
        pillPlaced.current = true;
      }
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(group);
    return () => observer.disconnect();
  }, [period, periods?.length]);

  const choose = (next: string) => {
    if (periodProp === undefined) setOwnPeriod(next);
    onPeriodChange?.(next);
  };
  const onSwitchKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!periods?.length) return;
    const i = periods.findIndex((p) => p.id === period);
    const next =
      e.key === "ArrowRight" || e.key === "ArrowDown" ? i + 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? periods.length - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const p = periods[(next + periods.length) % periods.length];
    choose(p.id);
    requestAnimationFrame(() => switchRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus());
  };
  const focusPart = active ? rows.find((r) => r.key === active) : undefined;
  const share = (k: string) => ((shown[k] ?? 0) / shownTotal) * 100;
  const hasDelta = delta !== undefined && Number.isFinite(delta);
  const up = (delta ?? 0) >= 0;

  return (
    <div className={["ui-cbc", className].filter(Boolean).join(" ")} role="group" aria-labelledby={`${id}-title`}>
      <style href="ui-compact-breakdown-clean" precedence="default">{CSS}</style>
      <div className="ui-cbc__body">
        <header className="ui-cbc__head">
          <h3 id={`${id}-title`} className="ui-cbc__title" title={title} dir="auto">
            {title}
          </h3>
          {periods && periods.length > 1 && (
            <div ref={switchRef} className="ui-cbc__switch" role="radiogroup" aria-label="Period" onKeyDown={onSwitchKey}>
              <span ref={pillRef} className="ui-cbc__pill" aria-hidden="true" />
              {periods.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={p.id === period} tabIndex={p.id === period ? 0 : -1} className="ui-cbc__option" title={p.label} onClick={() => choose(p.id)}>
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </header>
        <div className="ui-cbc__figure">
          <p className="ui-cbc__big" aria-hidden="true">
            {format(shown["#figure"] ?? 0)}
          </p>
          {hasDelta && !focusPart && (
            <span key={`${period}-${delta}`} className="ui-cbc__delta" data-up={up || undefined}>
              <svg viewBox="0 0 12 12" aria-hidden="true">
                <path d={up ? "M6 9.5v-7M2.8 5.6 6 2.4l3.2 3.2" : "M6 2.5v7M2.8 6.4 6 9.6l3.2-3.2"} />
              </svg>
              {Math.abs(delta ?? 0).toLocaleString("en-US", { maximumFractionDigits: 1 })}%
            </span>
          )}
        </div>
        <p className="ui-cbc__caption" aria-hidden="true">
          <span key={focusPart?.key ?? "#total"} className="ui-cbc__caption-in">
            {focusPart ? (
              <>
                <i className="ui-cbc__swatch" style={{ background: focusPart.color }} />
                <span className="ui-cbc__caption-label" dir="auto">
                  {focusPart.label}
                </span>
                <span className="ui-cbc__caption-share">· {percent(share(focusPart.key))}</span>
              </>
            ) : (
              totalLabel
            )}
          </span>
        </p>
        <p className="ui-cbc__sr">
          {totalLabel}: {format(total)}
          {hasDelta ? `, ${up ? "up" : "down"} ${Math.abs(delta ?? 0).toLocaleString("en-US", { maximumFractionDigits: 1 })}% against the previous period` : ""}
        </p>
        <div className="ui-cbc__bar" data-active={active ? "" : undefined} aria-hidden="true" onPointerLeave={() => setHovered(null)}>
          {parts.current.map((part) => {
            const s = share(part.key);
            return s > 0.05 ? (
              <span
                key={part.key}
                className="ui-cbc__seg"
                data-active={part.key === active || undefined}
                style={{ flexGrow: s, background: part.color }}
                onPointerEnter={() => values.has(part.key) && setHovered(part.key)}
              />
            ) : null;
          })}
        </div>
        <ul className="ui-cbc__list" data-active={active ? "" : undefined} onPointerLeave={() => setHovered(null)}>
          {rows.map((row) => (
            <li
              key={row.key}
              ref={(el) => {
                if (el) rowEls.current.set(row.key, el);
                else rowEls.current.delete(row.key);
              }}
              className="ui-cbc__row"
              data-leaving={row.leaving || undefined}
            >
              <div
                className="ui-cbc__item"
                tabIndex={row.leaving ? -1 : 0}
                data-active={row.key === active || undefined}
                onPointerEnter={() => !row.leaving && setHovered(row.key)}
                onFocus={() => !row.leaving && setHovered(row.key)}
                onBlur={() => setHovered(null)}
              >
                <i className="ui-cbc__swatch" style={{ background: row.color }} />
                <span className="ui-cbc__label" title={row.label} dir="auto">
                  {row.label}
                </span>
                <span className="ui-cbc__value">{format(shown[row.key] ?? 0)}</span>
                <span className="ui-cbc__share">{percent(share(row.key))}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
      {footer !== null && (
        <div className="ui-cbc__foot">
          {footer ??
            (largest && (
              <span key={largest.key} className="ui-cbc__foot-in">
                Largest:{" "}
                <b title={largest.label} dir="auto">
                  {largest.label}
                </b>
              </span>
            ))}
        </div>
      )}
    </div>
  );
}

const CSS = `.ui-cbc{--ui-cbc-card: #ffffff;--ui-cbc-ink: rgba(0, 0, 0, 0.88);--ui-cbc-strong: #000000;--ui-cbc-text: rgba(0, 0, 0, 0.61);--ui-cbc-muted: rgba(0, 0, 0, 0.45);--ui-cbc-faint: rgba(0, 0, 0, 0.27);--ui-cbc-line: rgba(0, 0, 0, 0.06);--ui-cbc-wash: rgba(0, 0, 0, 0.03);--ui-cbc-fill: rgba(0, 0, 0, 0.06);--ui-cbc-up: #1a9a52;--ui-cbc-up-bg: rgba(26, 154, 82, 0.08);--ui-cbc-down: #e5484d;--ui-cbc-down-bg: rgba(229, 72, 77, 0.08);--ui-cbc-c1: rgba(0, 96, 226, 0.765);--ui-cbc-c2: rgba(0, 96, 226, 0.5);--ui-cbc-c3: rgba(0, 96, 226, 0.32);--ui-cbc-c4: rgba(0, 96, 226, 0.18);--ui-cbc-c5: rgba(0, 0, 0, 0.14);--ui-cbc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-cbc-focus: rgba(0, 96, 226, 0.35);--ui-cbc-ease: cubic-bezier(0.22, 1, 0.36, 1);--ui-cbc-snap: cubic-bezier(0.25, 0.9, 0.3, 1);box-sizing: border-box;container-type: inline-size;display: grid;grid-template-columns: minmax(0, 1fr);width: 100%;max-width: 360px;overflow: hidden;border-radius: 10px;background: var(--ui-cbc-card);box-shadow: var(--ui-cbc-shadow);font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-cbc-ink);-webkit-font-smoothing: antialiased}.ui-cbc *, .ui-cbc *::before, .ui-cbc *::after{box-sizing: border-box}:where(.ui-cbc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;cursor: pointer}:where(.ui-cbc) :is(h3, p, ul){margin: 0;padding: 0}:where(.ui-cbc) ul{list-style: none}:where(.ui-cbc) svg{display: block;flex: none}.ui-cbc :is(button, [tabindex="0"]):focus-visible{outline: 2px solid var(--ui-cbc-focus);outline-offset: 1px}.ui-cbc b{font-weight: 500;color: var(--ui-cbc-ink)}.ui-cbc__sr{position: absolute;width: 1px;height: 1px;overflow: hidden;clip: rect(0 0 0 0);white-space: nowrap}.ui-cbc__body{padding: 16px 16px 10px}.ui-cbc__head{display: flex;align-items: center;justify-content: space-between;gap: 12px;min-height: 28px}.ui-cbc__title{overflow: hidden;font-size: 15px;font-weight: 500;line-height: 24px;color: var(--ui-cbc-strong);white-space: nowrap;text-overflow: ellipsis}.ui-cbc__switch{position: relative;display: grid;grid-auto-columns: minmax(0, auto);grid-auto-flow: column;gap: 4px;flex: 0 1 auto;min-width: 0}.ui-cbc__pill{position: absolute;top: 0;left: 0;border-radius: 6px;background: var(--ui-cbc-fill);opacity: 0;pointer-events: none;transition: transform 200ms var(--ui-cbc-snap), width 200ms var(--ui-cbc-snap)}.ui-cbc__option{position: relative;z-index: 1;height: 28px;padding: 4px 10px;border-radius: 6px;box-shadow: inset 0 0 0 0.5px var(--ui-cbc-line);font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-cbc-text);white-space: nowrap;min-width: 0;overflow: hidden;text-overflow: ellipsis;transition: color 90ms ease, background-color 90ms ease}.ui-cbc__option[aria-checked="true"]{color: var(--ui-cbc-ink)}@media (hover: hover){.ui-cbc__option[aria-checked="false"]:hover{background: var(--ui-cbc-wash)}}.ui-cbc__figure{display: flex;align-items: center;gap: 8px;margin-top: 14px}.ui-cbc__big{font-size: 24px;font-weight: 500;line-height: 32px;letter-spacing: -0.02em;color: var(--ui-cbc-strong);font-variant-numeric: tabular-nums}.ui-cbc__delta{display: inline-flex;align-items: center;gap: 2px;height: 20px;padding: 0 6px 0 4px;border-radius: 5px;background: var(--ui-cbc-down-bg);color: var(--ui-cbc-down);font-size: 12px;font-weight: 500;line-height: 16px;font-variant-numeric: tabular-nums;animation: ui-cbc-pop 380ms var(--ui-cbc-ease) both}.ui-cbc__delta[data-up]{background: var(--ui-cbc-up-bg);color: var(--ui-cbc-up)}.ui-cbc__delta svg{width: 12px;height: 12px;fill: none;stroke: currentColor;stroke-width: 1.3;stroke-linecap: round;stroke-linejoin: round}.ui-cbc__caption{height: 16px;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-cbc-muted);font-variant-numeric: tabular-nums}.ui-cbc__caption-label{min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis}.ui-cbc__caption-share{flex: none}.ui-cbc__caption-in{display: inline-flex;max-width: 100%;align-items: center;gap: 6px;animation: ui-cbc-in 260ms var(--ui-cbc-ease) both}.ui-cbc__bar{display: flex;gap: 2px;height: 6px;margin-top: 16px;padding: 0;border-radius: 3px}.ui-cbc__seg{flex: 0 1 0;height: 100%;min-width: 2px;border-radius: 1.5px;transition: opacity 160ms ease, transform 200ms var(--ui-cbc-ease)}.ui-cbc__seg:first-child{border-radius: 3px 1.5px 1.5px 3px}.ui-cbc__seg:last-child{border-radius: 1.5px 3px 3px 1.5px}.ui-cbc__bar[data-active] .ui-cbc__seg:not([data-active]){opacity: 0.3}.ui-cbc__seg[data-active]{transform: scaleY(1.5)}.ui-cbc__list{position: relative;display: grid;margin-top: 10px}.ui-cbc__row{display: grid;grid-template-rows: 1fr;transition: grid-template-rows 320ms var(--ui-cbc-ease), opacity 200ms ease}.ui-cbc__row[data-leaving]{grid-template-rows: 0fr;opacity: 0;pointer-events: none}.ui-cbc__item{display: flex;align-items: center;gap: 10px;min-height: 0;height: 32px;margin: 0 -8px;padding: 0 8px;overflow: hidden;border-radius: 6px;cursor: default;transition: background-color 90ms ease-out, opacity 160ms ease}.ui-cbc__item[data-active]{background: var(--ui-cbc-wash)}.ui-cbc__list[data-active] .ui-cbc__item:not([data-active]){opacity: 0.45}.ui-cbc__swatch{flex: none;width: 8px;height: 8px;border-radius: 2px}.ui-cbc__label{flex: 1;min-width: 0;overflow: hidden;color: var(--ui-cbc-ink);white-space: nowrap;text-overflow: ellipsis}.ui-cbc__value{flex: none;white-space: nowrap;color: var(--ui-cbc-ink);font-weight: 500;font-variant-numeric: tabular-nums}.ui-cbc__share{flex: none;width: 34px;white-space: nowrap;font-size: 12px;line-height: 16px;text-align: right;color: var(--ui-cbc-muted);font-variant-numeric: tabular-nums}.ui-cbc__foot{display: flex;align-items: center;min-height: 40px;padding: 0 16px;overflow: hidden;border-top: 0.5px solid var(--ui-cbc-line);font-size: 12px;line-height: 16px;color: var(--ui-cbc-muted);white-space: nowrap}.ui-cbc__foot-in{overflow: hidden;text-overflow: ellipsis;animation: ui-cbc-in 320ms var(--ui-cbc-ease) both}@keyframes ui-cbc-in{from{opacity: 0;transform: translateY(4px);filter: blur(2px)}to{opacity: 1;transform: none;filter: none}}@keyframes ui-cbc-pop{from{opacity: 0;transform: scale(0.85)}to{opacity: 1;transform: none}}@container (max-width: 320px){.ui-cbc__body{padding: 14px 14px 8px}.ui-cbc__foot{padding: 0 14px}.ui-cbc__switch{gap: 2px}.ui-cbc__option{padding: 4px 8px}}@container (max-width: 250px){.ui-cbc__share{display: none}.ui-cbc__option{padding: 4px 6px}}@media (hover: none) and (pointer: coarse){.ui-cbc__option{height: 32px;padding: 6px 10px}.ui-cbc__item{height: 40px}.ui-cbc__foot{min-height: 44px}}@media (prefers-reduced-motion: reduce){.ui-cbc *, .ui-cbc *::before, .ui-cbc *::after{animation: none !important;transition: none !important}}:where([data-reduce="1"]) .ui-cbc *, :where([data-reduce="1"]) .ui-cbc *::before, :where([data-reduce="1"]) .ui-cbc *::after{animation: none !important;transition: none !important}:where(.dark, [data-theme="dark"]) .ui-cbc{--ui-cbc-card: #1c1c1e;--ui-cbc-ink: rgba(255, 255, 255, 0.9);--ui-cbc-strong: #ffffff;--ui-cbc-text: rgba(255, 255, 255, 0.62);--ui-cbc-muted: rgba(255, 255, 255, 0.46);--ui-cbc-faint: rgba(255, 255, 255, 0.3);--ui-cbc-line: rgba(255, 255, 255, 0.08);--ui-cbc-wash: rgba(255, 255, 255, 0.04);--ui-cbc-fill: rgba(255, 255, 255, 0.08);--ui-cbc-up: #3ec27a;--ui-cbc-up-bg: rgba(62, 194, 122, 0.14);--ui-cbc-down: #ff6b70;--ui-cbc-down-bg: rgba(229, 72, 77, 0.14);--ui-cbc-c1: #4d8dff;--ui-cbc-c2: rgba(77, 141, 255, 0.62);--ui-cbc-c3: rgba(77, 141, 255, 0.4);--ui-cbc-c4: rgba(77, 141, 255, 0.22);--ui-cbc-c5: rgba(255, 255, 255, 0.16);--ui-cbc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-cbc-focus: rgba(77, 141, 255, 0.5)}`;

const PERIODS: BreakdownPeriod[] = [
  { id: "7d", label: "7d" },
  { id: "30d", label: "30d" },
  { id: "90d", label: "90d" },
];
const DATA: Record<string, { delta: number; items: BreakdownItem[] }> = {
  "7d": {
    delta: 12.4,
    items: [
      { label: "Direct", value: 4820 },
      { label: "Organic search", value: 3910 },
      { label: "Referrals", value: 2240 },
      { label: "Social", value: 1680 },
      { label: "Email", value: 940 },
    ],
  },
  "30d": {
    delta: 8.1,
    items: [
      { label: "Organic search", value: 18400 },
      { label: "Direct", value: 16900 },
      { label: "Social", value: 9800 },
      { label: "Referrals", value: 7300 },
      { label: "Email", value: 5200 },
    ],
  },
  "90d": {
    delta: -3.2,
    items: [
      { label: "Organic search", value: 51200 },
      { label: "Social", value: 38600 },
      { label: "Direct", value: 36100 },
      { label: "Email", value: 21400 },
      { label: "Referrals", value: 16900 },
    ],
  },
};
const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** Cycles the periods every 2.8s until the visitor touches it. */
export function Demo() {
  const [period, setPeriod] = useState("7d");
  const touched = useRef(false);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!touched.current) setPeriod((p) => PERIODS[(PERIODS.findIndex((x) => x.id === p) + 1) % PERIODS.length].id);
    }, 2800);
    return () => window.clearInterval(timer);
  }, []);
  const stop = () => (touched.current = true);
  return (
    <div
      className="cb-demo"
      style={{ display: "grid", gridTemplateColumns: "minmax(0, 360px)", placeContent: "center", width: "100%" }}
      onPointerEnter={stop}
      onPointerDownCapture={stop}
      onKeyDownCapture={stop}
      onFocusCapture={stop}
    >
      <CompactBreakdown
        title="Revenue by channel"
        periods={PERIODS}
        period={period}
        onPeriodChange={setPeriod}
        items={DATA[period].items}
        delta={DATA[period].delta}
        format={dollars}
        totalLabel="Total revenue"
      />
    </div>
  );
}
