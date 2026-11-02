// Usage Meter, template 1: affectUI's Usage Meter (clean style), ported one to one.
// Credits used against a plan: a stacked bar by category with a tooltip, a legend, a per-day sparkline,
// plan limits and a footer that turns into "Running low" / "Limit reached" with a top-up action.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { useReducedMotion } from "../_shared";

export type UsageState = "ok" | "warn" | "limit";
export type UsageCategory = { label: string; value: number; color?: string };
export type UsageLimit = { label: string; used: number; total: number | null; unit?: string; decimals?: number };
export type UsageDay = { label: string; value: number | null };
export type UsagePeriod = { id: string; label: string };

export type UsageMeterProps = {
  total: number;
  used: UsageCategory[];
  limits?: UsageLimit[];
  periods?: UsagePeriod[];
  period?: string;
  defaultPeriod?: string;
  onPeriodChange?: (id: string) => void;
  resetAt?: string | number | Date;
  daily?: UsageDay[];
  onUpgrade?: (state: UsageState) => void;
  title?: string;
  plan?: string;
  unit?: string;
  warnAt?: number;
  upgradeLabel?: string;
  topUpLabel?: string;
  className?: string;
};

type Row = UsageCategory & { color: string; leaving?: boolean };

const fmtNum = (n: number, decimals = 0) => new Intl.NumberFormat(`en-US`, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(n);
const withUnit = (value: string, unit?: string) => (unit ? `${value}\xA0${unit}` : value);
const DAY = new Intl.DateTimeFormat(`en-US`, { month: `short`, day: `numeric` });
const DAY_YEAR = new Intl.DateTimeFormat(`en-US`, { month: `short`, day: `numeric`, year: `numeric` });
const num = (v: unknown) => (typeof v == `number` && Number.isFinite(v) ? v : 0);
/** A value under one shows as "<1" instead of a rounded 0. */
const small = (value: number, shown: number) => (value > 0 && value < 1 ? `<1` : fmtNum(shown));

function resetText(date: Date) {
  const days = Math.ceil((date.getTime() - Date.now()) / 864e5);
  return days <= 0 ? `Resets today` : days === 1 ? `Resets tomorrow` : days > 60 ? `Resets ${DAY_YEAR.format(date)}` : `Resets in ${days}\xA0days`;
}

const COLORS = [`var(--ui-umc-c1)`, `var(--ui-umc-c2)`, `var(--ui-umc-c3)`, `var(--ui-umc-c4)`, `var(--ui-umc-c5)`];
const ease = (t: number) => 1 - (1 - t) ** 4;

/** Tweens every value of the object; the first non-zero run takes `first` ms, later runs `after` ms. */
function useTween(values: Record<string, number>, first: number, after: number, reduced: boolean) {
  const [shown, setShown] = useState<Record<string, number>>(() => Object.fromEntries(Object.keys(values).map((k) => [k, 0])));
  const current = useRef(shown);
  const started = useRef(false);
  const key = JSON.stringify(values);
  useEffect(() => {
    const to: Record<string, number> = JSON.parse(key);
    const from = { ...current.current };
    if (reduced) {
      current.current = to;
      setShown(to);
      return;
    }
    const nonZero = Object.values(to).some((v) => v !== 0);
    const duration = nonZero && !started.current ? first : after;
    if (nonZero) started.current = true;
    const t0 = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / duration);
      const k = ease(t);
      const next: Record<string, number> = {};
      for (const name in to) next[name] = (from[name] ?? 0) + (to[name] - (from[name] ?? 0)) * k;
      current.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [key, reduced]);
  return (name: string) => shown[name] ?? 0;
}

/** Moves the sliding pill onto the selected option; the first placement does not animate. */
function placePill(container: HTMLElement | null, pill: HTMLElement | null, selector: string) {
  if (!container || !pill) return;
  const target = container.querySelector<HTMLElement>(selector);
  if (!target || !target.offsetWidth) {
    pill.style.opacity = `0`;
    return;
  }
  const first = !pill.dataset.ready;
  if (first) pill.style.transition = `none`;
  pill.style.opacity = `1`;
  pill.style.width = `${target.offsetWidth}px`;
  pill.style.height = `${target.offsetHeight}px`;
  pill.style.transform = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`;
  if (first) {
    pill.dataset.ready = `1`;
    void pill.offsetWidth;
    pill.style.transition = ``;
  }
}

/** Keeps rows that left in place (at zero) so they can animate out. */
function withLeaving(prev: Row[], next: Row[]) {
  const out = [...next];
  prev.forEach((row, i) => {
    if (!next.some((n) => n.label === row.label)) out.splice(Math.min(i, out.length), 0, { ...row, value: 0, leaving: true });
  });
  return out;
}

export function UsageMeter({
  total,
  used,
  limits = [],
  periods,
  period,
  defaultPeriod,
  onPeriodChange,
  resetAt,
  daily,
  onUpgrade,
  title = `Usage`,
  plan,
  unit = `credits`,
  warnAt = 0.8,
  upgradeLabel = `Upgrade`,
  topUpLabel = `Add credits`,
  className,
}: UsageMeterProps) {
  const reduced = useReducedMotion();
  const id = useId();
  const rootRef = useRef<HTMLElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const switchRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const actionInnerRef = useRef<HTMLSpanElement>(null);
  const [ownPeriod, setOwnPeriod] = useState(defaultPeriod ?? periods?.[0]?.id);
  const current = period ?? ownPeriod;
  const [seen, setSeen] = useState(false);
  const [active, setActiveLabel] = useState<string | null>(null);
  const [tipLabel, setTipLabel] = useState<string | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [announce, setAnnounce] = useState(``);
  // A category keeps its color across periods.
  const colorOf = useRef(new Map<string, string>());
  const pickColor = (c: UsageCategory) => {
    if (c.color) return c.color;
    if (!colorOf.current.has(c.label)) colorOf.current.set(c.label, COLORS[colorOf.current.size % COLORS.length]);
    return colorOf.current.get(c.label)!;
  };
  const colored: Row[] = used.map((c) => ({ ...c, color: pickColor(c) }));
  const [rows, setRows] = useState<Row[]>(colored);
  const usedKey = used.map((c) => `${c.label}:${c.value}:${c.color ?? ``}`).join(`|`);
  const firstRun = useRef(true);

  useLayoutEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    setRows((prev) => withLeaving(prev.filter((r) => !r.leaving), colored));
    const t = window.setTimeout(() => setRows((prev) => prev.filter((r) => !r.leaving)), 460);
    return () => clearTimeout(t);
  }, [usedKey]);

  // Numbers count up the first time the meter scrolls into view.
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver > `u`) {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(root);
    return () => io.disconnect();
  }, []);

  const max = Math.max(0, num(total));
  const usedSum = used.reduce((s, c) => s + Math.max(0, num(c.value)), 0);
  const ratio = max > 0 ? usedSum / max : usedSum > 0 ? Infinity : 0;
  const state: UsageState = ratio >= 1 ? `limit` : ratio >= warnAt ? `warn` : `ok`;
  const scaleMax = Math.max(max, usedSum) || 1;
  const targets: Record<string, number> = { used: usedSum, left: Math.max(0, max - usedSum), pct: Math.min(ratio * 100, 1e3) };
  rows.forEach((r) => (targets[`r:${r.label}`] = r.leaving ? 0 : Math.max(0, num(r.value))));
  limits.forEach((l) => (targets[`l:${l.label}`] = num(l.used)));
  daily?.forEach((d, i) => (targets[`d:${i}`] = num(d.value)));
  if (!seen) for (const k in targets) targets[k] = 0;
  const tween = useTween(targets, 1200, 650, reduced);

  let offset = 0;
  const segs = rows.map((r) => {
    const width = (tween(`r:${r.label}`) / scaleMax) * 100;
    const seg = { ...r, left: offset, width };
    offset += width;
    return seg;
  });
  const activeRow = rows.find((r) => r.label === active && !r.leaving);
  const tipRow = rows.find((r) => r.label === tipLabel);
  const tipSeg = segs.find((s) => s.label === tipLabel);
  const tipX = tipSeg ? Math.min(100, Math.max(0, tipSeg.left + tipSeg.width / 2)) : 50;
  // The tooltip keeps its last category while it fades out.
  const setActive = (label: string | null) => {
    setActiveLabel(label);
    if (label) setTipLabel(label);
  };
  const segAt = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 100;
    return segs.find((s) => !s.leaving && s.width > 0 && x >= s.left && x <= s.left + s.width)?.label ?? null;
  };
  const barKey = (e: KeyboardEvent) => {
    const live = rows.filter((r) => !r.leaving && r.value > 0);
    if (!live.length) return;
    const i = live.findIndex((r) => r.label === active);
    if (e.key === `ArrowRight`) setActive(live[(i + 1) % live.length].label);
    else if (e.key === `ArrowLeft`) setActive(live[(i - 1 + live.length) % live.length].label);
    else if (e.key === `Escape`) setActive(null);
    else return;
    e.preventDefault();
  };

  const days = daily ?? [];
  const peak = Math.max(1, ...days.map((d) => num(d.value)));
  const past = days.filter((d) => d.value !== null);
  const avg = past.length ? past.reduce((s, d) => s + num(d.value), 0) / past.length : 0;
  const dayAt = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * days.length);
    return Math.min(days.length - 1, Math.max(0, i));
  };
  const sparkKey = (e: KeyboardEvent) => {
    if (days.length) {
      if (e.key === `ArrowRight`) setDay((d) => Math.min(days.length - 1, d === null ? 0 : d + 1));
      else if (e.key === `ArrowLeft`) setDay((d) => Math.max(0, d === null ? days.length - 1 : d - 1));
      else if (e.key === `Escape`) setDay(null);
      else return;
      e.preventDefault();
    }
  };
  const dayShown = day === null ? undefined : days[day];
  // A different number of days remounts the sparkline so its bars grow again.
  const dayCount = useRef(days.length);
  const regrow = useRef(false);
  if (dayCount.current !== days.length) {
    dayCount.current = days.length;
    regrow.current = true;
  }

  const pick = (p: string) => {
    if (p !== current) {
      if (period === undefined) setOwnPeriod(p);
      onPeriodChange?.(p);
      setActiveLabel(null);
      setDay(null);
    }
  };
  const switchKey = (e: KeyboardEvent) => {
    if (!periods?.length) return;
    const i = periods.findIndex((p) => p.id === current);
    let next = -1;
    if (e.key === `ArrowRight` || e.key === `ArrowDown`) next = (i + 1) % periods.length;
    else if (e.key === `ArrowLeft` || e.key === `ArrowUp`) next = (i - 1 + periods.length) % periods.length;
    if (next < 0) return;
    e.preventDefault();
    pick(periods[next].id);
    switchRef.current?.querySelectorAll<HTMLElement>(`[role=radio]`)[next]?.focus();
  };

  useLayoutEffect(() => {
    placePill(switchRef.current, pillRef.current, `[aria-checked="true"]`);
  });
  useLayoutEffect(() => {
    const el = switchRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => placePill(el, pillRef.current, `[aria-checked="true"]`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The card glides to the height of its content.
  useLayoutEffect(() => {
    const card = cardRef.current;
    const inner = innerRef.current;
    if (!card || !inner) return;
    const fit = () => (card.style.height = `${inner.offsetHeight}px`);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(inner);
    return () => ro.disconnect();
  }, []);
  // The action button glides to the width of its label.
  useLayoutEffect(() => {
    const button = actionRef.current;
    const inner = actionInnerRef.current;
    if (!button || !inner) return;
    const fit = () => (button.style.width = `${inner.offsetWidth}px`);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(inner);
    return () => ro.disconnect();
  }, []);

  const lastState = useRef(state);
  useEffect(() => {
    if (lastState.current !== state) {
      lastState.current = state;
      setAnnounce(
        state === `limit`
          ? `${title}: limit reached, ${fmtNum(usedSum)} of ${fmtNum(max)} ${unit} used`
          : state === `warn`
            ? `${title}: running low, ${Math.round(ratio * 100)}% of ${unit} used`
            : `${title}: ${fmtNum(usedSum)} of ${fmtNum(max)} ${unit} used`,
      );
    }
  }, [state]);

  const reset = resetAt === undefined ? null : new Date(resetAt);
  const resetDate = reset && !Number.isNaN(reset.getTime()) ? reset : null;
  const alert = state !== `ok`;
  const pct = tween(`pct`);

  return (
    <section ref={rootRef} className={[`ui-umc`, className].filter(Boolean).join(` `)} aria-labelledby={`${id}-title`} data-state={state}>
      <style href="ui-usage-meter-clean" precedence="default">{CSS}</style>
      <div ref={cardRef} className="ui-umc__card">
        <div ref={innerRef} className="ui-umc__inner">
          <header className="ui-umc__head">
            <div className="ui-umc__heading">
              <h3 id={`${id}-title`} className="ui-umc__title" title={title} dir="auto">
                {title}
              </h3>
              {(plan || resetDate) && (
                <p className="ui-umc__sub" title={[plan, resetDate && resetText(resetDate)].filter(Boolean).join(` \xB7 `)}>
                  {plan}
                  {plan && resetDate && <span className="ui-umc__sep">{`\xB7`}</span>}
                  {resetDate && (
                    <time dateTime={resetDate.toISOString()} title={`Resets on ${DAY.format(resetDate)}`}>
                      {resetText(resetDate)}
                    </time>
                  )}
                </p>
              )}
            </div>
            {periods && periods.length > 1 && (
              <div ref={switchRef} className="ui-umc__switch" role="radiogroup" aria-label="Period" onKeyDown={switchKey}>
                <span ref={pillRef} className="ui-umc__pill" aria-hidden="true" />
                {periods.map((p) => (
                  <button key={p.id} type="button" role="radio" aria-checked={p.id === current} tabIndex={p.id === current ? 0 : -1} className="ui-umc__option" title={p.label} onClick={() => pick(p.id)}>
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </header>
          <div className="ui-umc__figure">
            <p className="ui-umc__amount">
              <span className="ui-umc__big">{fmtNum(tween(`used`))}</span>
              <span className="ui-umc__of">
                {`of `}
                {withUnit(fmtNum(max), unit)}
              </span>
            </p>
            <span className="ui-umc__pct" data-state={state}>
              {alert && <span className="ui-umc__dot" aria-hidden="true" />}
              {pct > 999 ? `>999` : fmtNum(pct)}
              {`%`}
            </span>
          </div>
          <div
            className="ui-umc__bar"
            tabIndex={0}
            role="group"
            aria-label={`${fmtNum(usedSum)} of ${fmtNum(max)} ${unit} used – arrow keys read each category`}
            data-active={activeRow ? `` : undefined}
            onPointerMove={(e) => e.pointerType === `mouse` && setActive(segAt(e))}
            onPointerLeave={(e) => e.pointerType === `mouse` && setActive(null)}
            onPointerUp={(e) => {
              if (e.pointerType === `mouse`) return;
              const label = segAt(e);
              setActive(label === active ? null : label);
            }}
            onKeyDown={barKey}
            onBlur={() => setActive(null)}
          >
            <div className="ui-umc__track" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(usedSum, max)} aria-valuetext={`${fmtNum(usedSum)} of ${fmtNum(max)} ${unit}`}>
              {segs.map((s) => (
                <span key={s.label} className="ui-umc__seg" data-active={s.label === active || undefined} style={{ width: `${s.width}%`, background: s.color }} />
              ))}
            </div>
            <div className="ui-umc__tip" data-open={activeRow ? `` : undefined} style={{ left: `${tipX}%`, "--ui-umc-tip-x": `${-tipX}%` } as CSSProperties} aria-live="polite">
              {tipRow && (
                <>
                  <span className="ui-umc__tip-label">
                    <span className="ui-umc__swatch" style={{ background: tipRow.color }} />
                    <span className="ui-umc__tip-name" dir="auto">
                      {tipRow.label}
                    </span>
                  </span>
                  <span className="ui-umc__tip-value">
                    {withUnit(small(num(tipRow.value), num(tipRow.value)), unit)}
                    <span className="ui-umc__muted">
                      {` \xB7 `}
                      {fmtNum(usedSum ? (num(tipRow.value) / usedSum) * 100 : 0)}
                      {`%`}
                    </span>
                  </span>
                </>
              )}
            </div>
          </div>
          <ul className="ui-umc__legend" aria-label="By category" data-active={activeRow ? `` : undefined}>
            {rows.map((r) => {
              const shown = tween(`r:${r.label}`);
              return (
                <li key={r.label} className="ui-umc__row" data-leaving={r.leaving || undefined}>
                  <div
                    className="ui-umc__item"
                    data-active={r.label === active || undefined}
                    onPointerEnter={(e) => e.pointerType === `mouse` && !r.leaving && setActive(r.label)}
                    onPointerLeave={(e) => e.pointerType === `mouse` && setActive(null)}
                    onPointerUp={(e) => e.pointerType !== `mouse` && !r.leaving && setActive(r.label === active ? null : r.label)}
                  >
                    <span className="ui-umc__swatch" style={{ background: r.color }} />
                    <span className="ui-umc__label" title={r.label} dir="auto">
                      {r.label}
                    </span>
                    <span className="ui-umc__value">{small(num(r.value), shown)}</span>
                    <span className="ui-umc__share">
                      {fmtNum(tween(`used`) ? (shown / tween(`used`)) * 100 : 0)}
                      {`%`}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          {days.length > 0 && (
            <div className="ui-umc__daily">
              <div className="ui-umc__daily-head">
                <span>Per day</span>
                <span key={dayShown ? `d${day}` : `avg`} className="ui-umc__daily-read">
                  {dayShown ? (
                    <>
                      {dayShown.label}
                      {` \xB7 `}
                      <b>{dayShown.value === null ? `–` : withUnit(fmtNum(dayShown.value), unit)}</b>
                    </>
                  ) : (
                    <>
                      {`Avg `}
                      <b>{fmtNum(avg)}</b>
                      {` / day`}
                    </>
                  )}
                </span>
              </div>
              <div
                key={days.length}
                className="ui-umc__spark"
                tabIndex={0}
                role="img"
                aria-label={`${title} per day, ${fmtNum(avg)} ${unit} on average – arrow keys read each day`}
                data-hover={day !== null || undefined}
                data-regrow={regrow.current || undefined}
                data-few={days.length <= 14 || undefined}
                data-many={days.length > 45 ? (days.length > 120 ? `dense` : ``) : undefined}
                onPointerMove={(e) => setDay(dayAt(e))}
                onPointerDown={(e) => setDay(dayAt(e))}
                onPointerLeave={(e) => e.pointerType === `mouse` && setDay(null)}
                onKeyDown={sparkKey}
                onBlur={() => setDay(null)}
              >
                {days.map((d, i) => (
                  <span key={i} className="ui-umc__day" data-future={d.value === null || undefined} data-active={i === day || undefined} style={{ "--i": i } as CSSProperties}>
                    <span style={{ height: d.value === null ? undefined : `${Math.max(4, (tween(`d:${i}`) / peak) * 100)}%` }} />
                  </span>
                ))}
              </div>
            </div>
          )}
          {limits.length > 0 && (
            <ul className="ui-umc__limits" aria-label="Plan limits" style={{ "--n": Math.min(3, limits.length) } as CSSProperties}>
              {limits.map((l) => {
                const unlimited = l.total == null || !isFinite(l.total);
                const total = l.total as number;
                const decimals = l.decimals ?? (Number.isInteger(num(l.used)) && (unlimited || Number.isInteger(total)) ? 0 : 1);
                const usedL = num(l.used);
                const ratioL = unlimited ? 0 : usedL / Math.max(total, 1e-9);
                const st = unlimited ? `ok` : ratioL >= 1 ? `limit` : ratioL >= warnAt ? `warn` : `ok`;
                const shown = tween(`l:${l.label}`);
                const totalText = unlimited ? `∞` : fmtNum(total, Number.isInteger(total) ? 0 : decimals);
                return (
                  <li key={l.label} className="ui-umc__limit" data-state={st}>
                    <span className="ui-umc__limit-label">
                      <span className="ui-umc__limit-name" title={l.label} dir="auto">
                        {l.label}
                      </span>
                      {st !== `ok` && <span className="ui-umc__dot" aria-label={st === `limit` ? `At the limit` : `Close to the limit`} />}
                    </span>
                    <span className="ui-umc__limit-value">
                      {fmtNum(shown, decimals)}
                      <span className="ui-umc__muted">
                        {` of `}
                        {withUnit(totalText, unlimited ? undefined : l.unit)}
                      </span>
                    </span>
                    {unlimited ? (
                      <span className="ui-umc__thin" data-unlimited="" aria-label={`${l.label}: ${fmtNum(usedL, decimals)}, unlimited`} role="img" />
                    ) : (
                      <span className="ui-umc__thin" role="meter" aria-label={l.label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.min(usedL, total)} aria-valuetext={`${fmtNum(usedL, decimals)} of ${withUnit(totalText, l.unit)}`}>
                        <span style={{ width: `${Math.min(100, (shown / Math.max(total, 1e-9)) * 100)}%` }} />
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      <div className="ui-umc__foot">
        <span key={state} className="ui-umc__status">
          {alert && <span className="ui-umc__dot" aria-hidden="true" />}
          {state === `limit` ? (
            <>
              <b>Limit reached</b>
              {usedSum > max && <span className="ui-umc__muted">{withUnit(fmtNum(usedSum - max), `over`)}</span>}
            </>
          ) : (
            <>
              {state === `warn` && <b>Running low</b>}
              <span className={state === `warn` ? `ui-umc__muted` : undefined}>
                {withUnit(fmtNum(tween(`left`)), unit)}
                {` left`}
              </span>
            </>
          )}
        </span>
        <button ref={actionRef} type="button" className="ui-umc__action" data-strong={alert || undefined} onClick={() => onUpgrade?.(state)}>
          <span ref={actionInnerRef} className="ui-umc__action-inner">
            <span key={alert ? `top-up` : `upgrade`} className="ui-umc__action-text">
              {alert ? topUpLabel : upgradeLabel}
            </span>
          </span>
        </button>
      </div>
      <span className="ui-umc__live" aria-live="polite">
        {announce}
      </span>
    </section>
  );
}

const CSS = `
.ui-umc{--ui-umc-card: #ffffff;--ui-umc-strong: #000000;--ui-umc-ink: rgba(0, 0, 0, 0.88);--ui-umc-text: rgba(0, 0, 0, 0.61);--ui-umc-muted: rgba(0, 0, 0, 0.45);--ui-umc-faint: rgba(0, 0, 0, 0.27);--ui-umc-line: rgba(0, 0, 0, 0.06);--ui-umc-wash: rgba(0, 0, 0, 0.03);--ui-umc-fill: rgba(0, 0, 0, 0.06);--ui-umc-track: rgba(0, 0, 0, 0.06);--ui-umc-spark: rgba(0, 0, 0, 0.12);--ui-umc-accent: rgba(0, 96, 226, 0.765);--ui-umc-warn: #e8a20c;--ui-umc-warn-text: #b07800;--ui-umc-warn-bg: rgba(232, 162, 12, 0.12);--ui-umc-full: #e5484d;--ui-umc-full-text: #d63f44;--ui-umc-full-bg: rgba(229, 72, 77, 0.08);--ui-umc-c1: rgba(0, 96, 226, 0.765);--ui-umc-c2: rgba(0, 96, 226, 0.5);--ui-umc-c3: rgba(0, 96, 226, 0.3);--ui-umc-c4: rgba(0, 96, 226, 0.16);--ui-umc-c5: rgba(0, 0, 0, 0.14);--ui-umc-dark: rgba(0, 0, 0, 0.88);--ui-umc-on-dark: #fcfcfc;--ui-umc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-umc-tip-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 2px 0 rgba(0, 0, 0, 0.05), 0 8px 20px -8px rgba(0, 0, 0, 0.14);--ui-umc-focus: rgba(0, 96, 226, 0.35);--ui-umc-ease: cubic-bezier(0.22, 1, 0.36, 1);box-sizing: border-box;container-type: inline-size;position: relative;display: grid;grid-template-columns: minmax(0, 1fr);width: 100%;max-width: 460px;border-radius: 10px;background: var(--ui-umc-card);box-shadow: var(--ui-umc-shadow);font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-umc-ink);text-align: left;-webkit-font-smoothing: antialiased}
.ui-umc *, .ui-umc *::before, .ui-umc *::after{box-sizing: border-box}
:where(.ui-umc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}
:where(.ui-umc) :is(h3, p, ul){margin: 0;padding: 0}
:where(.ui-umc) ul{list-style: none}
.ui-umc :is(button, [tabindex="0"]):focus-visible{outline: 2px solid var(--ui-umc-focus);outline-offset: 1px}
.ui-umc b{font-weight: 500;color: var(--ui-umc-ink)}
.ui-umc__muted{color: var(--ui-umc-muted)}
.ui-umc__card{overflow: hidden;border-radius: 10px 10px 0 0;transition: height 360ms var(--ui-umc-ease)}
.ui-umc__inner{display: flow-root;padding: 16px 16px 16px}
.ui-umc__head{display: flex;align-items: flex-start;justify-content: space-between;gap: 12px}
.ui-umc__heading{flex: 1 1 auto;min-width: min(120px, 40%)}
.ui-umc__title{overflow: hidden;font-size: 15px;font-weight: 500;line-height: 24px;color: var(--ui-umc-strong);white-space: nowrap;text-overflow: ellipsis}
.ui-umc__sub{overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-umc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-umc__sep{margin: 0 6px;color: var(--ui-umc-faint)}
.ui-umc__switch{position: relative;display: grid;grid-auto-columns: minmax(0, auto);grid-auto-flow: column;gap: 8px;flex: 0 1 auto;min-width: 0}
.ui-umc__pill{position: absolute;top: 0;left: 0;border-radius: 6px;background: var(--ui-umc-fill);opacity: 0;pointer-events: none;transition: transform 320ms var(--ui-umc-ease), width 320ms var(--ui-umc-ease), height 320ms var(--ui-umc-ease), opacity 200ms ease}
.ui-umc__option{position: relative;z-index: 1;min-width: 0;height: 28px;padding: 4px 10px;overflow: hidden;border-radius: 6px;box-shadow: inset 0 0 0 0.5px var(--ui-umc-line);font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-umc-text);white-space: nowrap;text-overflow: ellipsis;transition: color 200ms ease, background-color 120ms ease}
.ui-umc__option[aria-checked="true"]{color: var(--ui-umc-ink)}
@media (hover: hover){.ui-umc__option[aria-checked="false"]:hover{background: var(--ui-umc-wash);color: var(--ui-umc-ink)}
}
.ui-umc__figure{display: flex;align-items: center;justify-content: space-between;gap: 12px;margin-top: 14px}
.ui-umc__amount{display: flex;flex-wrap: wrap;align-items: baseline;column-gap: 8px;min-width: 0}
.ui-umc__big{font-size: 24px;font-weight: 500;line-height: 32px;letter-spacing: -0.24px;color: var(--ui-umc-strong);font-variant-numeric: tabular-nums}
.ui-umc__of{font-size: 12px;line-height: 16px;color: var(--ui-umc-muted);font-variant-numeric: tabular-nums;white-space: nowrap}
.ui-umc__pct{display: inline-flex;flex: none;align-items: center;gap: 5px;height: 20px;padding: 0 6px;border-radius: 5px;background: var(--ui-umc-fill);font-size: 12px;font-weight: 500;line-height: 16px;color: var(--ui-umc-text);font-variant-numeric: tabular-nums;transition: color 260ms ease, background-color 260ms ease}
.ui-umc__pct[data-state="warn"]{background: var(--ui-umc-warn-bg);color: var(--ui-umc-warn-text)}
.ui-umc__pct[data-state="limit"]{background: var(--ui-umc-full-bg);color: var(--ui-umc-full-text)}
.ui-umc__dot{display: inline-block;flex: none;width: 6px;height: 6px;border-radius: 50%;background: var(--ui-umc-warn);animation: ui-umc-pop 420ms cubic-bezier(0.34, 1.56, 0.64, 1) both}
.ui-umc[data-state="limit"] :is(.ui-umc__pct, .ui-umc__status) .ui-umc__dot, .ui-umc__limit[data-state="limit"] .ui-umc__dot{background: var(--ui-umc-full)}
.ui-umc__bar{position: relative;margin-top: 10px;padding: 4px 0;border-radius: 4px;cursor: default}
.ui-umc__track{display: flex;height: 8px;overflow: hidden;border-radius: 4px;background: var(--ui-umc-track)}
.ui-umc__seg{position: relative;flex: none;height: 100%;overflow: hidden;transition: opacity 200ms ease}
.ui-umc__seg::after{content: "";position: absolute;top: 0;right: 0;bottom: 0;width: 2px;background: var(--ui-umc-card)}
.ui-umc__bar[data-active] .ui-umc__seg:not([data-active]){opacity: 0.3}
.ui-umc__tip{position: absolute;bottom: calc(100% + 6px);z-index: 2;display: grid;gap: 2px;padding: 6px 10px 7px;border-radius: 8px;background: var(--ui-umc-card);box-shadow: var(--ui-umc-tip-shadow);max-width: 100%;white-space: nowrap;pointer-events: none;opacity: 0;transform: translate(var(--ui-umc-tip-x), 4px) scale(0.97);transition: left 260ms var(--ui-umc-ease), transform 260ms var(--ui-umc-ease), opacity 160ms ease}
.ui-umc__tip[data-open]{opacity: 1;transform: translate(var(--ui-umc-tip-x), 0)}
.ui-umc__tip-label{display: flex;align-items: center;gap: 6px;font-size: 12px;line-height: 16px;color: var(--ui-umc-muted)}
.ui-umc__tip-name{min-width: 0;overflow: hidden;text-overflow: ellipsis}
.ui-umc__tip-value{font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-umc-ink);font-variant-numeric: tabular-nums}
.ui-umc__tip-value .ui-umc__muted{font-weight: 400}
.ui-umc__legend{display: grid;margin-top: 10px}
.ui-umc__row{display: grid;grid-template-rows: 1fr;animation: ui-umc-grow 380ms var(--ui-umc-ease) both;transition: grid-template-rows 320ms var(--ui-umc-ease) 80ms, opacity 200ms ease}
.ui-umc__row[data-leaving]{grid-template-rows: 0fr;opacity: 0;pointer-events: none}
.ui-umc__item{display: flex;align-items: center;gap: 10px;min-height: 0;height: 32px;margin: 0 -8px;padding: 0 8px;overflow: hidden;border-radius: 6px;transition: background-color 120ms ease-out, opacity 200ms ease}
.ui-umc__row[data-leaving] .ui-umc__item{background: none}
.ui-umc__item[data-active]{background: var(--ui-umc-wash)}
.ui-umc__legend[data-active] .ui-umc__item:not([data-active]){opacity: 0.45}
.ui-umc__swatch{flex: none;width: 8px;height: 8px;border-radius: 2px}
.ui-umc__label{flex: 1;min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis;color: var(--ui-umc-ink)}
.ui-umc__value{color: var(--ui-umc-ink);font-weight: 500;font-variant-numeric: tabular-nums}
.ui-umc__share{width: 40px;font-size: 12px;line-height: 16px;text-align: right;color: var(--ui-umc-muted);font-variant-numeric: tabular-nums}
.ui-umc__daily{margin-top: 14px}
.ui-umc__daily-head{display: flex;align-items: center;justify-content: space-between;gap: 12px;font-size: 12px;line-height: 16px;color: var(--ui-umc-muted);white-space: nowrap}
.ui-umc__daily-head > :first-child{font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase}
.ui-umc__daily-read{font-variant-numeric: tabular-nums;animation: ui-umc-in 220ms var(--ui-umc-ease) both}
.ui-umc__spark{display: flex;align-items: stretch;gap: 2px;height: 32px;margin-top: 8px;border-radius: 4px;cursor: default}
.ui-umc__spark[data-few]{gap: 5px}
.ui-umc__spark[data-many]{gap: 1px}
.ui-umc__spark[data-many="dense"]{gap: 0}
.ui-umc__day{display: flex;flex: 1 1 0;align-items: flex-end;min-width: 0}
.ui-umc__day > span{width: 100%;border-radius: 2px;background: var(--ui-umc-spark);transform-origin: bottom;transition: background-color 160ms ease, opacity 160ms ease}
.ui-umc__spark[data-regrow] .ui-umc__day > span{animation: ui-umc-rise 520ms var(--ui-umc-ease) both;animation-delay: calc(var(--i) * 18ms)}
.ui-umc__day[data-future] > span{height: 2px;background: var(--ui-umc-track)}
.ui-umc__spark[data-hover] .ui-umc__day:not([data-active]) > span{opacity: 0.6}
.ui-umc__day[data-active] > span{background: var(--ui-umc-accent)}
.ui-umc__limits{display: grid;grid-template-columns: repeat(var(--n, 3), minmax(0, 1fr));gap: 12px 18px;margin-top: 16px;padding-top: 14px;border-top: 0.5px solid var(--ui-umc-line)}
.ui-umc__limit{display: grid;grid-template-columns: minmax(0, 1fr);align-content: start;min-width: 0}
.ui-umc__limit-label{display: flex;align-items: center;gap: 6px;min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-umc-muted);white-space: nowrap}
.ui-umc__limit-name{min-width: 0;overflow: hidden;text-overflow: ellipsis}
.ui-umc__limit-value{color: var(--ui-umc-ink);font-weight: 500;font-variant-numeric: tabular-nums;overflow-wrap: anywhere}
.ui-umc__limit-value .ui-umc__muted{font-weight: 400}
.ui-umc__thin{position: relative;display: block;height: 4px;margin-top: 6px;overflow: hidden;border-radius: 2px;background: var(--ui-umc-track)}
.ui-umc__thin > span{position: absolute;top: 0;bottom: 0;left: 0;border-radius: inherit;background: var(--ui-umc-accent);transition: background-color 260ms ease}
.ui-umc__limit[data-state="warn"] .ui-umc__thin > span{background: var(--ui-umc-warn)}
.ui-umc__limit[data-state="limit"] .ui-umc__thin > span{background: var(--ui-umc-full)}
.ui-umc__thin[data-unlimited]{background: repeating-linear-gradient(-45deg, var(--ui-umc-track) 0 3px, transparent 3px 6px)}
.ui-umc__foot{display: flex;flex-wrap: wrap;align-items: center;justify-content: space-between;gap: 8px 12px;min-height: 44px;padding: 6px 8px 6px 16px;border-top: 0.5px solid var(--ui-umc-line);font-size: 12px;line-height: 16px;color: var(--ui-umc-muted)}
.ui-umc__status{display: flex;align-items: center;gap: 6px;min-width: 0;overflow: hidden;white-space: nowrap;font-variant-numeric: tabular-nums;animation: ui-umc-in 260ms var(--ui-umc-ease) both}
.ui-umc__status > :last-child{overflow: hidden;text-overflow: ellipsis}
.ui-umc__action{display: inline-flex;flex: none;justify-content: center;max-width: 100%;height: 28px;margin-left: auto;overflow: hidden;border-radius: 6px;font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-umc-strong);background: var(--ui-umc-card);box-shadow: var(--ui-umc-shadow);transition: background-color 280ms ease, color 280ms ease, box-shadow 280ms ease, width 320ms var(--ui-umc-ease), transform 140ms ease}
.ui-umc__action:hover{background: #fafafa}
.ui-umc__action:active{transform: scale(0.97)}
.ui-umc__action[data-strong]{background: var(--ui-umc-dark);color: var(--ui-umc-on-dark);box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.12);animation: ui-umc-nudge 520ms cubic-bezier(0.34, 1.56, 0.64, 1)}
.ui-umc__action[data-strong]:hover{background: var(--ui-umc-dark);opacity: 0.88}
.ui-umc__action-inner{display: inline-flex;align-items: center;flex: none;height: 100%;padding: 0 10px;white-space: nowrap}
.ui-umc__action-text{animation: ui-umc-in 260ms var(--ui-umc-ease) both}
.ui-umc__live{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}
@keyframes ui-umc-in{from{opacity: 0;transform: translateY(3px);filter: blur(2px)}
to{opacity: 1;transform: none;filter: none}
}
@keyframes ui-umc-grow{from{grid-template-rows: 0fr;opacity: 0}
to{grid-template-rows: 1fr;opacity: 1}
}
@keyframes ui-umc-rise{from{transform: scaleY(0)}
to{transform: none}
}
@keyframes ui-umc-pop{0%{transform: scale(0.3)}
60%{transform: scale(1.25)}
100%{transform: scale(1)}
}
@keyframes ui-umc-nudge{0%{transform: scale(0.94)}
60%{transform: scale(1.04)}
100%{transform: scale(1)}
}
@container (max-width: 400px){.ui-umc__inner{padding: 14px 14px 14px}
.ui-umc__foot{padding: 6px 8px 6px 14px}
.ui-umc__head{flex-direction: column;align-items: stretch;gap: 12px}
.ui-umc__switch{grid-auto-columns: minmax(0, auto);gap: 4px}
.ui-umc__option{padding: 4px 8px}
.ui-umc__limits{grid-template-columns: minmax(0, 1fr);gap: 12px}
.ui-umc__limit{grid-template-columns: minmax(0, 1fr) fit-content(60%);column-gap: 12px}
.ui-umc__limit-value{font-size: 12px;line-height: 16px;text-align: end}
.ui-umc__thin{grid-column: 1 / -1;margin-top: 6px}
}
@container (max-width: 300px){.ui-umc__option{padding: 4px 6px}
.ui-umc__share{width: 34px}
}
@media (hover: none) and (pointer: coarse){.ui-umc__option{height: 34px;padding: 7px 10px}
.ui-umc__item{height: 36px}
.ui-umc__action{height: 36px}
.ui-umc__foot{min-height: 52px}
.ui-umc__bar{padding: 10px 0;margin-top: 4px}
}
@media (prefers-reduced-motion: reduce){.ui-umc *, .ui-umc *::before, .ui-umc *::after{animation: none !important;transition: none !important}
}
:where([data-reduce="1"]) .ui-umc *, :where([data-reduce="1"]) .ui-umc *::before, :where([data-reduce="1"]) .ui-umc *::after{animation: none !important;transition: none !important}
:where(.dark, [data-theme="dark"]) .ui-umc{--ui-umc-card: #1c1c1e;--ui-umc-strong: #ffffff;--ui-umc-ink: rgba(255, 255, 255, 0.9);--ui-umc-text: rgba(255, 255, 255, 0.62);--ui-umc-muted: rgba(255, 255, 255, 0.46);--ui-umc-faint: rgba(255, 255, 255, 0.3);--ui-umc-line: rgba(255, 255, 255, 0.08);--ui-umc-wash: rgba(255, 255, 255, 0.04);--ui-umc-fill: rgba(255, 255, 255, 0.08);--ui-umc-track: rgba(255, 255, 255, 0.08);--ui-umc-spark: rgba(255, 255, 255, 0.16);--ui-umc-accent: #4d8dff;--ui-umc-warn: #f0b43a;--ui-umc-warn-text: #f0b43a;--ui-umc-warn-bg: rgba(232, 162, 12, 0.16);--ui-umc-full: #ff6b70;--ui-umc-full-text: #ff8a8e;--ui-umc-full-bg: rgba(229, 72, 77, 0.14);--ui-umc-c1: #4d8dff;--ui-umc-c2: rgba(77, 141, 255, 0.62);--ui-umc-c3: rgba(77, 141, 255, 0.4);--ui-umc-c4: rgba(77, 141, 255, 0.22);--ui-umc-c5: rgba(255, 255, 255, 0.16);--ui-umc-dark: rgba(255, 255, 255, 0.9);--ui-umc-on-dark: #111113;--ui-umc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-umc-tip-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 8px 20px -8px rgba(0, 0, 0, 0.6);--ui-umc-focus: rgba(77, 141, 255, 0.5)}
:where(.dark, [data-theme="dark"]) .ui-umc__action:hover{background: #232326}
:where(.dark, [data-theme="dark"]) .ui-umc__tip{background: #2a2a2d}
`;

/* Demo: a Pro plan whose period switches every few seconds until you touch it. */

const PERIODS: UsagePeriod[] = [
  { id: `month`, label: `This month` },
  { id: `last`, label: `Last month` },
  { id: `7d`, label: `7 days` },
];
const DAY_LABEL = new Intl.DateTimeFormat(`en-US`, { month: `short`, day: `numeric` });
const addDays = (date: Date, n: number) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);

/** Seeded daily values that add up to `total`: quieter weekends, a slow rise; days past `count` are still to come. */
function fakeDaily(start: Date, count: number, total: number, seed: number, length = count): UsageDay[] {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const weights = Array.from({ length: count }, (_, i) => {
    const weekday = addDays(start, i).getDay();
    return (weekday === 0 || weekday === 6 ? 0.45 : 1) * (0.7 + rand() * 0.6) * (1 + i / count / 3);
  });
  const sum = weights.reduce((a, w) => a + w, 0);
  const values = weights.map((w) => Math.round((w / sum) * total));
  values[values.length - 1] += total - values.reduce((a, v) => a + v, 0);
  return Array.from({ length }, (_, i) => ({ label: DAY_LABEL.format(addDays(start, i)), value: i < count ? values[i] : null }));
}

const DATA: Record<string, { used: UsageCategory[]; limits: UsageLimit[]; days: (today: Date) => UsageDay[] }> = {
  month: {
    used: [
      { label: `Chat`, value: 3980 },
      { label: `Search`, value: 1640 },
      { label: `Image`, value: 1120 },
      { label: `API`, value: 680 },
    ],
    limits: [
      { label: `Seats`, used: 8, total: 10 },
      { label: `Storage`, used: 3.2, total: 5, unit: `GB` },
      { label: `Projects`, used: 12, total: null },
    ],
    days: (today) => fakeDaily(addDays(today, -21), 22, 7420, 11, 30),
  },
  last: {
    used: [
      { label: `Chat`, value: 5210 },
      { label: `Search`, value: 2140 },
      { label: `Image`, value: 1690 },
      { label: `API`, value: 960 },
    ],
    limits: [
      { label: `Seats`, used: 10, total: 10 },
      { label: `Storage`, used: 2.9, total: 5, unit: `GB` },
      { label: `Projects`, used: 11, total: null },
    ],
    days: (today) => fakeDaily(addDays(today, -51), 30, 1e4, 29),
  },
  "7d": {
    used: [
      { label: `Chat`, value: 1260 },
      { label: `Search`, value: 540 },
      { label: `API`, value: 340 },
    ],
    limits: [
      { label: `Seats`, used: 8, total: 10 },
      { label: `Storage`, used: 3.2, total: 5, unit: `GB` },
      { label: `Projects`, used: 12, total: null },
    ],
    days: (today) => fakeDaily(addDays(today, -6), 7, 2140, 5),
  },
};

export function Demo() {
  const [period, setPeriod] = useState(`month`);
  const touched = useRef(false);
  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);
  const daily = useMemo(() => DATA[period].days(today), [period, today]);
  useEffect(() => {
    const timers = [`last`, `7d`, `month`].map((p, n) => window.setTimeout(() => !touched.current && setPeriod(p), 3600 + n * 3200));
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <div
      className="usage-demo"
      style={{ gridTemplateColumns: "minmax(0, 460px)", placeContent: "center", width: "100%", display: "grid" }}
      onPointerDown={() => (touched.current = true)}
      onKeyDown={() => (touched.current = true)}
    >
      <UsageMeter
        title="Acme AI"
        plan="Pro plan"
        total={1e4}
        used={DATA[period].used}
        limits={DATA[period].limits}
        daily={daily}
        periods={PERIODS}
        period={period}
        onPeriodChange={setPeriod}
        resetAt={addDays(today, 9)}
        onUpgrade={() => {}}
      />
    </div>
  );
}
