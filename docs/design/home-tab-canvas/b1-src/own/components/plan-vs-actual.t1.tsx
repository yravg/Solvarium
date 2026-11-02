// Plan vs Actual, template 1: affectUI's Plan vs Actual (clean style), ported one to one.
// An agent run as a Gantt: each step's planned bar as a ghost, the actual bar growing live, overruns in red,
// waiting steps forecast from their dependencies, an ETA line against the plan and a cost tally.
import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { useReducedMotion } from "../_shared";

export type PlanStep = {
  id: string;
  title: string;
  icon?: ReactNode;
  /** planned duration, ms */
  plan: number;
  /** ms since the run started */
  start?: number;
  end?: number;
  cost?: number;
  planCost?: number;
  deps?: string[];
};
export type PlanVsActualProps = {
  steps: PlanStep[];
  /** ms since the run started */
  now: number;
  task?: string;
  formatTime?: (ms: number) => string;
  formatCost?: (cost: number) => string;
  title?: string;
  className?: string;
};

type Status = "waiting" | "running" | "done";
/** A step placed on the timeline: planned start/end (ps, pe) and actual or forecast start/end (as, ae). */
type Placed = { step: PlanStep; index: number; status: Status; ps: number; pe: number; as: number; ae: number };

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (s: number) =>
  s >= 86400
    ? `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`
    : s >= 3600
      ? `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
      : `${Math.floor(s / 60)}:${pad(s % 60)}`;
const defaultTime = (ms: number) => clock(Math.max(0, Math.round(ms / 1e3)));
const signed = (ms: number) => {
  const s = Math.round(Math.abs(ms) / 1e3);
  return `${ms < 0 ? "−" : "+"}${s < 60 ? `${s}s` : clock(s)}`;
};
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const defaultCost = (n: number) => (n !== 0 && Math.abs(n) < 5e-3 ? `${n < 0 ? "-" : ""}<$0.01` : usd.format(n));
const SLACK = 1500; // differences under 1.5 s count as on plan
const TICKS = [3e4, 6e4, 12e4, 3e5, 6e5, 9e5, 18e5, 36e5, 72e5, 108e5, 216e5, 432e5, 864e5, 1728e5, 6048e5];
const num = (n: unknown) => (typeof n == "number" && Number.isFinite(n) ? n : undefined);

/** Places every step after its dependencies, on plan and in reality; waiting steps are forecast from now. */
function schedule(steps: PlanStep[], now: number): Placed[] {
  const byId = new Map(steps.map((s) => [s.id, s])),
    indexOf = new Map(steps.map((s, i) => [s, i])),
    placed = new Map<string, Placed>(),
    visiting = new Set<string>(),
    place = (step: PlanStep, index: number): Placed => {
      const known = placed.get(step.id);
      if (known) return known;
      visiting.add(step.id);
      // A dependency cycle is cut where it closes.
      const deps = (step.deps ?? [])
        .map((id) => byId.get(id))
        .filter((d): d is PlanStep => !!d && !visiting.has(d.id))
        .map((d) => place(d, indexOf.get(d)!));
      visiting.delete(step.id);
      const ps = Math.max(0, ...deps.map((d) => d.pe)),
        pe = ps + step.plan,
        status: Status = step.end === undefined ? (step.start === undefined ? "waiting" : "running") : "done";
      let as: number, ae: number;
      status === "done"
        ? ((as = step.start ?? step.end! - step.plan), (ae = step.end!))
        : status === "running"
          ? ((as = step.start!), (ae = Math.max(now, as + step.plan)))
          : ((as = Math.max(now, ...deps.map((d) => d.ae))), (ae = as + step.plan));
      const p = { step, index, status, ps, pe, as, ae };
      return placed.set(step.id, p), p;
    };
  return steps.map((s, i) => place(s, i));
}

const Mark = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="1.5" y="2.5" width="7" height="3" rx="1.5" fill="currentColor" />
    <rect x="5" y="6.5" width="8" height="3" rx="1.5" fill="currentColor" opacity="0.6" />
    <rect x="8.5" y="10.5" width="6" height="3" rx="1.5" fill="currentColor" opacity="0.32" />
  </svg>
);
const StateIcon = ({ status }: { status: Status }) =>
  status === "done" ? (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M3 7.4 5.7 10 11 4.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : status === "running" ? (
    <svg className="ui-pvac__spin" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="5" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1.5" />
      <path d="M7 2a5 5 0 0 1 5 5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 2" />
    </svg>
  );
const span = (start: number, end: number) => ({ "--s": start, "--d": Math.max(0, end - start) }) as CSSProperties;

/** Values that jump by more than `jump` ease toward their target frame by frame instead of snapping. */
function useEased(targets: Record<string, number>, jump: number) {
  const shown = useRef<Record<string, number>>({}),
    moving = useRef(new Set<string>()),
    lastFrame = useRef(0),
    [, tick] = useState(0),
    reduced = useReducedMotion(),
    now = typeof performance > "u" ? 0 : performance.now(),
    dt = lastFrame.current ? Math.min(64, now - lastFrame.current) : 0;
  lastFrame.current = now;
  const next: Record<string, number> = {};
  for (const key in targets) {
    const target = targets[key],
      was = shown.current[key],
      gap = was === undefined ? 0 : Math.abs(target - was);
    gap > jump && moving.current.add(key),
      reduced || was === undefined || !moving.current.has(key) || gap < jump * 0.04
        ? (moving.current.delete(key), (next[key] = target))
        : (next[key] = was + (target - was) * (1 - Math.exp(-dt / 110)));
  }
  shown.current = next;
  const busy = moving.current.size > 0;
  useEffect(() => {
    if (!busy) return;
    const frame = requestAnimationFrame(() => tick((n) => n + 1));
    return () => cancelAnimationFrame(frame);
  });
  return next;
}

type RowProps = {
  p: Placed;
  now: number;
  wait: number;
  range: number;
  track: number;
  focused: boolean;
  lit: boolean;
  formatTime: (ms: number) => string;
  formatCost: (cost: number) => string;
  setFocus: Dispatch<SetStateAction<string | null>>;
};

const Row = memo(function Row({ p, now, wait, range, track, focused, lit, formatTime, formatCost, setFocus }: RowProps) {
  const { step, status } = p,
    plan = step.plan,
    took = status === "done" ? p.ae - p.as : status === "running" ? now - p.as : 0,
    over = status !== "waiting" && took - plan >= SLACK,
    diff = status === "done" || over ? took - plan : 0,
    actualEnd = status === "running" ? now : p.ae,
    showDiff = (status === "done" || over) && Math.abs(diff) >= SLACK,
    showCost = step.cost !== undefined && focused,
    // Rough tag width in px (7 per character plus padding) to decide which side of the bars it fits.
    tagWidth = (status === "waiting" ? formatTime(plan) : formatTime(took) + (showDiff ? signed(diff) : "") + (showCost ? formatCost(step.cost!) : "")).length * 7 + 8 + (showDiff ? 13 : 0) + (showCost ? 10 : 0),
    left = Math.min(p.as, p.ps),
    right = Math.max(p.ae, p.pe);
  let side: "before" | "after" = right / range > 0.8 ? "before" : "after";
  if (track > 0) {
    const roomAfter = track - (right / range) * track - 3,
      roomBefore = (left / range) * track - 3;
    side === "after" && tagWidth > roomAfter && roomBefore > roomAfter ? (side = "before") : side === "before" && tagWidth > roomBefore && roomAfter > roomBefore && (side = "after");
  }
  const id = step.id;
  return (
    <div
      className="ui-pvac__row"
      role="listitem"
      tabIndex={0}
      data-status={status}
      data-lit={lit ? "" : undefined}
      data-focus={focused ? "" : undefined}
      onPointerEnter={() => setFocus(() => id)}
      onPointerLeave={() => setFocus((f) => (f === id ? null : f))}
      onFocus={() => setFocus(() => id)}
      onBlur={() => setFocus((f) => (f === id ? null : f))}
      aria-label={`${step.title}: ${
        status === "done" ? `took ${formatTime(took)}, planned ${formatTime(plan)}` : status === "running" ? `running for ${formatTime(took)} of ${formatTime(plan)} planned` : `starts in about ${formatTime(wait * 1e3)}`
      }${step.cost === undefined ? "" : `, ${formatCost(step.cost)}`}`}
    >
      <span className="ui-pvac__name">
        <span className="ui-pvac__state" data-status={status}>
          <StateIcon status={status} />
        </span>
        {step.icon && <span className="ui-pvac__icon">{step.icon}</span>}
        <span className="ui-pvac__label" dir="auto" title={step.title}>
          {step.title}
        </span>
      </span>
      <span className="ui-pvac__track">
        {status === "waiting" ? (
          <span className="ui-pvac__bar" data-kind="forecast" style={span(p.as, p.ae)} />
        ) : (
          <>
            {status === "running" && !over && <span className="ui-pvac__bar" data-kind="forecast" data-rest="" style={span(now, p.ae)} />}
            <span className="ui-pvac__bar" data-kind="actual" data-status={status} data-over={over ? "" : undefined} style={span(p.as, actualEnd)} />
            {over && <span className="ui-pvac__bar" data-kind="over" data-status={status} style={span(p.as + plan, actualEnd)} />}
          </>
        )}
        <span className="ui-pvac__ghost" style={span(p.ps, p.pe)} />
        <span className="ui-pvac__tag" data-side={side} data-status={status} style={{ "--s": side === "after" ? right : left, "--tw": tagWidth } as CSSProperties}>
          {status === "waiting" ? (
            formatTime(plan)
          ) : (
            <>
              <span className="ui-pvac__took">{formatTime(took)}</span>
              {showDiff && (
                <span className="ui-pvac__diff" data-late={diff > 0 ? "" : undefined}>
                  {signed(diff)}
                </span>
              )}
            </>
          )}
          {showCost && <span className="ui-pvac__cost">{formatCost(step.cost!)}</span>}
        </span>
      </span>
    </div>
  );
}, same);

function same(a: RowProps, b: RowProps) {
  const x = a.p,
    y = b.p;
  return (
    a.now === b.now &&
    a.wait === b.wait &&
    a.range === b.range &&
    a.track === b.track &&
    a.focused === b.focused &&
    a.lit === b.lit &&
    a.formatTime === b.formatTime &&
    a.formatCost === b.formatCost &&
    x.status === y.status &&
    x.as === y.as &&
    x.ae === y.ae &&
    x.ps === y.ps &&
    x.pe === y.pe &&
    x.step.id === y.step.id &&
    x.step.title === y.step.title &&
    x.step.icon === y.step.icon &&
    x.step.cost === y.step.cost &&
    x.step.plan === y.step.plan
  );
}

export function PlanVsActual({ steps, now, task, formatTime = defaultTime, formatCost = defaultCost, title = "Plan vs actual", className }: PlanVsActualProps) {
  const titleId = useId(),
    [focus, setFocus] = useState<string | null>(null),
    bodyRef = useRef<HTMLDivElement>(null),
    at = num(now) ?? 0,
    clean = steps.map((s) => ({ ...s, plan: Math.max(0, num(s.plan) ?? 0), start: num(s.start), end: num(s.end), cost: num(s.cost), planCost: num(s.planCost) })),
    placed = schedule(clean, at),
    planEnd = Math.max(0, ...placed.map((p) => p.pe)),
    actualEnd = Math.max(0, ...placed.map((p) => p.ae)),
    allDone = placed.filter((p) => p.status === "done").length === placed.length,
    extent = Math.max(planEnd, actualEnd, at) * 1.22;
  let tick = Math.max(planEnd, actualEnd) > 24e4 ? 6e4 : 3e4;
  for (const t of TICKS) t > tick && extent / tick > 10 && (tick = t);
  const range = Math.ceil(extent / tick) * tick || tick,
    ticks = Array.from({ length: Math.floor(range / tick) }, (_v, i) => (i + 1) * tick).filter((t) => t < range),
    [track, setTrack] = useState(0);
  useLayoutEffect(() => {
    const el = bodyRef.current?.querySelector(".ui-pvac__track");
    if (!el) return;
    const measure = () => setTrack(el.getBoundingClientRect().width);
    measure();
    const ro = new ResizeObserver(measure);
    return ro.observe(el), () => ro.disconnect();
  }, [clean.length > 0]);
  // Forecasts jump when a step finishes early or late; ease them and the ETA instead.
  const targets: Record<string, number> = { eta: actualEnd };
  for (const p of placed) (targets[`${p.step.id}:s`] = p.as), (targets[`${p.step.id}:e`] = p.ae);
  const eased = useEased(targets, range * 0.012),
    rows = placed.map((p) => (p.status === "waiting" ? { ...p, as: eased[`${p.step.id}:s`], ae: eased[`${p.step.id}:e`] } : p)),
    byId = new Map(rows.map((p) => [p.step.id, p])),
    eta = eased.eta,
    drift = actualEnd - planEnd,
    hasCost = clean.some((s) => s.cost !== undefined || s.planCost !== undefined),
    spent = clean.reduce((sum, s) => sum + (s.cost ?? 0), 0),
    budget = clean.reduce((sum, s) => sum + (s.planCost ?? 0), 0),
    focused = focus ? byId.get(focus) : undefined,
    links: [Placed, Placed][] = focused
      ? [
          ...(focused.step.deps ?? []).flatMap((id): [Placed, Placed][] => (byId.get(id) ? [[byId.get(id)!, focused]] : [])),
          ...rows.filter((p) => p.step.deps?.includes(focused.step.id)).map((p): [Placed, Placed] => [focused, p]),
        ]
      : [],
    linked = new Set(links.flatMap(([a, b]) => [a.step.id, b.step.id])),
    state = Math.abs(drift) < SLACK ? "on" : drift > 0 ? "late" : "early",
    verdict = Math.abs(drift) < SLACK ? "On plan" : drift > 0 ? `${signed(drift)} ${allDone ? "late" : "behind"}` : `${signed(drift).slice(1)} ${allDone ? "early" : "ahead"}`;
  return (
    <div className={["ui-pvac", className].filter(Boolean).join(" ")} style={{ "--ui-pvac-range": range, "--ui-pvac-rows": rows.length } as CSSProperties}>
      <style href="ui-plan-vs-actual-clean" precedence="default">{CSS}</style>
      <header className="ui-pvac__head">
        <span className="ui-pvac__mark">
          <Mark />
        </span>
        <span className="ui-pvac__title" id={titleId} dir="auto" title={title}>
          {title}
        </span>
        {task && (
          <span className="ui-pvac__task" dir="auto" title={task}>
            {task}
          </span>
        )}
        <dl className="ui-pvac__stats">
          <div className="ui-pvac__stat" data-over={!allDone && at > planEnd ? "" : undefined}>
            <dt>Time</dt>
            <dd>
              <b className="ui-pvac__live" data-live={allDone ? undefined : ""}>
                {formatTime(allDone ? actualEnd : at)}
              </b>
              <span>
                {" / "}
                {formatTime(planEnd)}
              </span>
            </dd>
          </div>
          {hasCost && (
            <div className="ui-pvac__stat" data-over={budget > 0 && spent > budget ? "" : undefined}>
              <dt>Cost</dt>
              <dd>
                <b className="ui-pvac__live" data-live={allDone ? undefined : ""}>
                  {formatCost(spent)}
                </b>
                {budget > 0 && (
                  <span>
                    {" / "}
                    {formatCost(budget)}
                  </span>
                )}
              </dd>
            </div>
          )}
        </dl>
        <span className="ui-pvac__verdict" data-state={state}>
          {verdict}
        </span>
      </header>
      <div ref={bodyRef} className="ui-pvac__body" role="list" aria-labelledby={titleId} data-focus={focus ? "" : undefined}>
        <div className="ui-pvac__layer" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="ui-pvac__tick" data-flip={track > 0 && (t / range) * track + 6 + formatTime(t).length * 7 > track ? "" : undefined} style={{ "--v": t } as CSSProperties}>
              <span>{formatTime(t)}</span>
            </span>
          ))}
          {Math.abs(drift) >= SLACK && <span className="ui-pvac__gap" data-state={drift > 0 ? "late" : "early"} style={span(Math.min(planEnd, eta), Math.max(planEnd, eta))} />}
          <span className="ui-pvac__finish" data-kind="plan" data-side={drift < 0 ? "right" : "left"} style={{ "--v": planEnd } as CSSProperties}>
            <span>Plan {formatTime(planEnd)}</span>
          </span>
          <span
            className="ui-pvac__finish"
            data-kind="eta"
            data-side={drift < 0 ? "left" : "right"}
            data-state={state}
            data-hidden={Math.abs(drift) < SLACK ? "" : undefined}
            style={{ "--v": eta } as CSSProperties}
          >
            <span>
              {allDone ? "Done" : "ETA"} {formatTime(actualEnd)}
            </span>
          </span>
          {!allDone && <span className="ui-pvac__now" style={{ "--v": at } as CSSProperties} />}
        </div>
        <div className="ui-pvac__axis" aria-hidden="true">
          Step
        </div>
        {rows.map((p) => (
          <Row
            key={p.step.id}
            p={p}
            now={p.status === "running" ? at : 0}
            wait={p.status === "waiting" ? Math.max(0, Math.round((p.as - at) / 1e3)) : 0}
            range={range}
            track={track}
            focused={focus === p.step.id}
            lit={focus === p.step.id || linked.has(p.step.id)}
            formatTime={formatTime}
            formatCost={formatCost}
            setFocus={setFocus}
          />
        ))}
        <div className="ui-pvac__links" aria-hidden="true">
          {links.map(([a, b]) => (
            <span key={`${a.step.id}-${b.step.id}`} className="ui-pvac__link" style={{ "--a0": a.as, "--a1": a.ae, "--b0": Math.max(a.ae, b.as), "--from": a.index, "--to": b.index } as CSSProperties} />
          ))}
        </div>
        <div className="ui-pvac__foot" aria-hidden="true">
          <span className="ui-pvac__key" data-kind="plan">
            Plan
          </span>
          <span className="ui-pvac__key" data-kind="actual">
            Actual
          </span>
          <span className="ui-pvac__key" data-kind="over">
            Over plan
          </span>
        </div>
      </div>
    </div>
  );
}

const CSS = `@property --ui-pvac-range{syntax: "<number>";inherits: true;initial-value: 60000}.ui-pvac{--ui-pvac-card: #ffffff;--ui-pvac-strong: #000000;--ui-pvac-ink: rgba(0, 0, 0, 0.88);--ui-pvac-text: rgba(0, 0, 0, 0.61);--ui-pvac-muted: rgba(0, 0, 0, 0.45);--ui-pvac-faint: rgba(0, 0, 0, 0.27);--ui-pvac-line: rgba(0, 0, 0, 0.06);--ui-pvac-grid: rgba(0, 0, 0, 0.04);--ui-pvac-hover: rgba(0, 0, 0, 0.018);--ui-pvac-accent: rgba(0, 96, 226, 0.765);--ui-pvac-now: rgba(0, 96, 226, 0.4);--ui-pvac-ghost: rgba(0, 0, 0, 0.26);--ui-pvac-link: rgba(0, 0, 0, 0.5);--ui-pvac-actual-bg: rgba(91, 91, 214, 0.1);--ui-pvac-actual-edge: rgba(91, 91, 214, 0.3);--ui-pvac-actual-mark: rgba(91, 91, 214, 0.72);--ui-pvac-over-bg: rgba(255, 140, 0, 0.15);--ui-pvac-over-edge: rgba(214, 102, 0, 0.42);--ui-pvac-over-ink: #c24a00;--ui-pvac-forecast-bg: rgba(0, 0, 0, 0.035);--ui-pvac-forecast-edge: rgba(0, 0, 0, 0.07);--ui-pvac-early-ink: #007d2ee0;--ui-pvac-early-fill: rgba(0, 164, 51, 0.1);--ui-pvac-shine: rgba(0, 0, 0, 0.1);--ui-pvac-late-bg: rgba(255, 140, 0, 0.07);--ui-pvac-early-bg: rgba(0, 164, 51, 0.06);--ui-pvac-focus: rgba(0, 96, 226, 0.35);--ui-pvac-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-pvac-row: 32px;--ui-pvac-bar: 14px;--ui-pvac-axis: 30px;--ui-pvac-foot: 40px;--ui-pvac-name: 188px;--ui-pvac-pad: 16px;--ui-pvac-gap: 14px;--ui-pvac-end: 16px;--ui-pvac-ease: cubic-bezier(0.32, 0.72, 0.24, 1);position: relative;box-sizing: border-box;width: 100%;border-radius: 12px;background: var(--ui-pvac-card);box-shadow: var(--ui-pvac-shadow);container: ui-pvac / inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-pvac-text);text-align: left;-webkit-font-smoothing: antialiased;transition: --ui-pvac-range 700ms var(--ui-pvac-ease)}.ui-pvac *, .ui-pvac *::before, .ui-pvac *::after{box-sizing: border-box}.ui-pvac svg{display: block;flex: none}.ui-pvac__head{display: flex;align-items: center;gap: 8px;min-width: 0;padding: 12px 14px 12px 16px;border-bottom: 0.5px solid var(--ui-pvac-line)}.ui-pvac__mark{display: grid;flex: none;place-items: center;width: 16px;color: var(--ui-pvac-accent)}.ui-pvac__title{flex: 0 1 auto;min-width: 0;overflow: hidden;font-weight: 500;color: var(--ui-pvac-strong);white-space: nowrap;text-overflow: ellipsis}.ui-pvac__task{flex: 1;min-width: 0;overflow: hidden;color: var(--ui-pvac-muted);white-space: nowrap;text-overflow: ellipsis}.ui-pvac__stats{display: flex;flex: none;align-items: center;gap: 14px;margin: 0 4px 0 0;font-size: 12px;line-height: 16px;font-variant-numeric: tabular-nums;white-space: nowrap}.ui-pvac__stat{display: flex;align-items: baseline;gap: 6px;white-space: nowrap}.ui-pvac__stat dt{color: var(--ui-pvac-muted)}.ui-pvac__stat dd{margin: 0;font-weight: 500;color: var(--ui-pvac-ink);transition: color 300ms ease}.ui-pvac__stat dd > span{font-weight: 400;color: var(--ui-pvac-muted)}.ui-pvac__stat[data-over] dd{color: var(--ui-pvac-over-ink)}.ui-pvac__live{font-weight: inherit}.ui-pvac__live[data-live]{background: linear-gradient(90deg, currentColor 0%, currentColor 38%, var(--ui-pvac-shine) 50%, currentColor 62%, currentColor 100%) 0 0 / 300% 100%;-webkit-background-clip: text;background-clip: text;-webkit-text-fill-color: transparent;animation: ui-pvac-shine 900ms linear infinite}.ui-pvac__verdict{flex: none;min-width: 92px;height: 22px;padding: 0 8px;border-radius: 6px;background: rgba(0, 0, 0, 0.045);font-size: 12px;font-weight: 500;line-height: 22px;color: var(--ui-pvac-text);text-align: center;font-variant-numeric: tabular-nums;white-space: nowrap;transition: background-color 300ms ease, color 300ms ease}.ui-pvac__verdict[data-state="late"]{background: var(--ui-pvac-over-bg);color: var(--ui-pvac-over-ink)}.ui-pvac__verdict[data-state="early"]{background: var(--ui-pvac-early-fill);color: var(--ui-pvac-early-ink)}.ui-pvac__body{position: relative;padding-bottom: 0}.ui-pvac__layer{position: absolute;top: 0;bottom: 0;left: calc(var(--ui-pvac-pad) + var(--ui-pvac-name) + var(--ui-pvac-gap));right: var(--ui-pvac-end);pointer-events: none}.ui-pvac__tick{position: absolute;top: 0;bottom: var(--ui-pvac-foot);left: calc(var(--v) * 100% / var(--ui-pvac-range));width: 0.5px;background: var(--ui-pvac-grid);animation: ui-pvac-fade 420ms ease both}.ui-pvac__tick[data-flip] > span{left: auto;right: 6px}.ui-pvac__tick > span{position: absolute;top: 7px;left: 6px;font-size: 12px;line-height: 16px;color: var(--ui-pvac-muted);white-space: nowrap;font-variant-numeric: tabular-nums}.ui-pvac__now{position: absolute;top: var(--ui-pvac-axis);bottom: var(--ui-pvac-foot);left: calc(var(--v) * 100% / var(--ui-pvac-range));width: 1px;background: var(--ui-pvac-now)}.ui-pvac__now::before{content: "";position: absolute;top: -2.5px;left: -2px;width: 5px;height: 5px;border-radius: 50%;background: var(--ui-pvac-accent);box-shadow: 0 0 0 3px var(--ui-pvac-card)}.ui-pvac__gap{position: absolute;top: var(--ui-pvac-axis);bottom: calc(var(--ui-pvac-foot) - 1px);left: calc(var(--s) * 100% / var(--ui-pvac-range));width: calc(var(--d) * 100% / var(--ui-pvac-range));background: var(--ui-pvac-late-bg);animation: ui-pvac-fade 300ms ease both}.ui-pvac__gap[data-state="early"]{background: var(--ui-pvac-early-bg)}.ui-pvac__finish{position: absolute;top: var(--ui-pvac-axis);bottom: calc(var(--ui-pvac-foot) - 6px);left: calc(var(--v) * 100% / var(--ui-pvac-range));width: 0;border-left: 1px dashed var(--ui-pvac-ghost)}.ui-pvac__finish[data-kind="eta"]{border-left: 1px solid var(--ui-pvac-over-edge)}.ui-pvac__finish[data-kind="eta"][data-state="early"]{border-left-color: rgba(0, 140, 50, 0.45)}.ui-pvac__finish[data-kind="eta"][data-hidden]{opacity: 0}.ui-pvac__finish > span{position: absolute;top: calc(100% + 2px);height: 20px;padding: 0 6px;border-radius: 5px;font-size: 12px;font-weight: 500;line-height: 20px;white-space: nowrap;font-variant-numeric: tabular-nums}.ui-pvac__finish[data-side="left"] > span{right: -1px;border-top-right-radius: 0}.ui-pvac__finish[data-side="right"] > span{left: -1px;border-top-left-radius: 0}.ui-pvac__finish[data-kind="plan"] > span{background: rgba(0, 0, 0, 0.045);color: var(--ui-pvac-text)}.ui-pvac__finish[data-kind="eta"] > span{background: var(--ui-pvac-over-bg);color: var(--ui-pvac-over-ink)}.ui-pvac__finish[data-kind="eta"][data-state="early"] > span{background: var(--ui-pvac-early-fill);color: var(--ui-pvac-early-ink)}.ui-pvac__finish[data-kind="plan"]:has(~ .ui-pvac__finish[data-hidden]) > span{right: auto;left: 50%;transform: translateX(-50%);border-radius: 5px}.ui-pvac__links{position: absolute;top: 0;bottom: 0;z-index: 1;left: calc(var(--ui-pvac-pad) + var(--ui-pvac-name) + var(--ui-pvac-gap));right: var(--ui-pvac-end);pointer-events: none}.ui-pvac__link{position: absolute;top: calc(var(--ui-pvac-axis) + var(--from) * var(--ui-pvac-row) + var(--ui-pvac-row) / 2 + var(--ui-pvac-bar) / 2);--x0: max(calc(var(--a0) * 100% / var(--ui-pvac-range) + 3px), min(calc(var(--a1) * 100% / var(--ui-pvac-range)), calc(var(--b0) * 100% / var(--ui-pvac-range) - 12px)));left: calc(var(--x0) - 0.5px);width: calc(var(--b0) * 100% / var(--ui-pvac-range) - var(--x0) + 0.5px);height: calc((var(--to) - var(--from)) * var(--ui-pvac-row) - var(--ui-pvac-bar) / 2);border-bottom-left-radius: 5px;border-left: 1px solid var(--ui-pvac-link);border-bottom: 1px solid var(--ui-pvac-link);animation: ui-pvac-draw 260ms var(--ui-pvac-ease) both}.ui-pvac__link::before, .ui-pvac__link::after{content: "";position: absolute;width: 5px;height: 5px;border: 1px solid var(--ui-pvac-link);border-radius: 1px;background: var(--ui-pvac-card)}.ui-pvac__link::before{top: -2.5px;left: -3px}.ui-pvac__link::after{right: -2.5px;bottom: -3px;background: var(--ui-pvac-link)}.ui-pvac__axis{display: flex;align-items: center;height: var(--ui-pvac-axis);padding-left: var(--ui-pvac-pad);border-bottom: 0.5px solid var(--ui-pvac-line);font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-pvac-muted)}.ui-pvac__row{position: relative;display: grid;grid-template-columns: var(--ui-pvac-name) minmax(0, 1fr);column-gap: var(--ui-pvac-gap);height: var(--ui-pvac-row);padding: 0 var(--ui-pvac-end) 0 var(--ui-pvac-pad);outline: none;transition: background-color 140ms ease, opacity 200ms ease}.ui-pvac__row:hover, .ui-pvac__row[data-focus]{background: var(--ui-pvac-hover)}.ui-pvac__row:focus-visible{box-shadow: inset 0 0 0 2px var(--ui-pvac-focus)}.ui-pvac__body[data-focus] .ui-pvac__row:not([data-lit]){opacity: 0.45}.ui-pvac__name{display: flex;align-items: center;gap: 8px;min-width: 0}.ui-pvac__state{display: grid;flex: none;place-items: center;width: 16px;color: var(--ui-pvac-faint);transition: color 240ms ease}.ui-pvac__state[data-status="running"]{color: var(--ui-pvac-accent)}.ui-pvac__state[data-status="done"]{color: var(--ui-pvac-muted)}.ui-pvac__state > svg{animation: ui-pvac-pop 240ms var(--ui-pvac-ease) both}.ui-pvac__spin{animation: ui-pvac-spin 900ms linear infinite !important}.ui-pvac__icon{display: grid;flex: none;place-items: center;width: 20px;height: 20px;border-radius: 5px;background: var(--ui-pvac-card);box-shadow: var(--ui-pvac-shadow)}.ui-pvac__icon > :is(svg, img){width: 12px;height: 12px;object-fit: contain}.ui-pvac__label{min-width: 0;overflow: hidden;color: var(--ui-pvac-ink);text-align: start;white-space: nowrap;text-overflow: ellipsis;transition: color 240ms ease}.ui-pvac__row[data-status="waiting"] .ui-pvac__label{color: var(--ui-pvac-text)}.ui-pvac__track{position: relative;min-width: 0;height: var(--ui-pvac-row)}.ui-pvac__bar, .ui-pvac__ghost{position: absolute;top: calc(50% - var(--ui-pvac-bar) / 2);left: calc(var(--s) * 100% / var(--ui-pvac-range));width: max(2px, calc(var(--d) * 100% / var(--ui-pvac-range)));height: var(--ui-pvac-bar);border-radius: 4px}.ui-pvac__bar{overflow: hidden;background: var(--k-bg);box-shadow: inset 0 0 0 0.5px var(--k-edge)}.ui-pvac__bar[data-kind="actual"]{--k-bg: var(--ui-pvac-actual-bg);--k-edge: var(--ui-pvac-actual-edge)}.ui-pvac__row:is(:hover, [data-focus]) .ui-pvac__bar[data-kind="actual"]{box-shadow: inset 0 0 0 1px var(--ui-pvac-actual-mark)}.ui-pvac__bar[data-kind="over"]{--k-bg: var(--ui-pvac-over-bg);--k-edge: var(--ui-pvac-over-edge);border-top-left-radius: 0;border-bottom-left-radius: 0;background: linear-gradient(var(--k-bg), var(--k-bg)), var(--ui-pvac-card);animation: ui-pvac-fade 200ms ease both}.ui-pvac__bar[data-kind="forecast"]{--k-bg: var(--ui-pvac-forecast-bg);--k-edge: var(--ui-pvac-forecast-edge);animation: ui-pvac-fade 320ms ease both}.ui-pvac__bar[data-rest]{border-top-left-radius: 0;border-bottom-left-radius: 0;animation: none}.ui-pvac__bar[data-status="running"]:not([data-over])::before, .ui-pvac__bar[data-kind="over"][data-status="running"]::before{content: "";position: absolute;inset: 0;background: linear-gradient(90deg, transparent, var(--ui-pvac-card), transparent) -60px 0 / 60px 100% no-repeat;opacity: 0.7;animation: ui-pvac-sweep 1500ms linear infinite}.ui-pvac__bar[data-status="running"]:not([data-over])::after, .ui-pvac__bar[data-kind="over"][data-status="running"]::after{content: "";position: absolute;top: 0;right: 0;bottom: 0;width: min(28px, 100%);background: linear-gradient(90deg, transparent, var(--k-edge));animation: ui-pvac-glow 1100ms ease-in-out infinite alternate}.ui-pvac__ghost{border: 1px dashed var(--ui-pvac-ghost);pointer-events: none}.ui-pvac__tag{position: absolute;top: calc(50% - 9px);display: flex;align-items: center;gap: 5px;height: 18px;padding: 0 4px;border-radius: 4px;background: var(--ui-pvac-card);font-size: 12px;line-height: 16px;color: var(--ui-pvac-text);white-space: nowrap;font-variant-numeric: tabular-nums;pointer-events: none}.ui-pvac__tag[data-side="after"]{left: max(0px, min(calc(var(--s) * 100% / var(--ui-pvac-range) + 3px), calc(100% - var(--tw) * 1px)))}.ui-pvac__tag[data-side="before"]{right: max(0px, min(calc(100% - var(--s) * 100% / var(--ui-pvac-range) + 3px), calc(100% - var(--tw) * 1px)))}.ui-pvac__tag[data-status="waiting"]{color: var(--ui-pvac-faint)}.ui-pvac__cost{color: var(--ui-pvac-text);animation: ui-pvac-pop 180ms var(--ui-pvac-ease) both}.ui-pvac__cost::before{content: "\xB7";margin-right: 5px;color: var(--ui-pvac-faint)}.ui-pvac__row:is(:hover, [data-focus]) .ui-pvac__tag{background: none}.ui-pvac__took{color: var(--ui-pvac-ink)}.ui-pvac__diff{height: 16px;padding: 0 4px;border-radius: 4px;background: var(--ui-pvac-early-fill);font-weight: 500;line-height: 16px;color: var(--ui-pvac-early-ink);animation: ui-pvac-pop 220ms var(--ui-pvac-ease) both}.ui-pvac__diff[data-late]{background: var(--ui-pvac-over-bg);color: var(--ui-pvac-over-ink)}.ui-pvac__foot{display: flex;align-items: center;gap: 14px;height: var(--ui-pvac-foot);margin-top: 4px;padding-left: var(--ui-pvac-pad);border-top: 0.5px solid var(--ui-pvac-line);font-size: 12px;line-height: 16px;color: var(--ui-pvac-muted)}.ui-pvac__key{display: flex;align-items: center;gap: 6px}.ui-pvac__key::before{content: "";width: 14px;height: 8px;border-radius: 2.5px}.ui-pvac__key[data-kind="plan"]::before{border: 1px dashed var(--ui-pvac-ghost)}.ui-pvac__key[data-kind="actual"]::before{background: var(--ui-pvac-actual-bg);box-shadow: inset 0 0 0 0.5px var(--ui-pvac-actual-edge)}.ui-pvac__key[data-kind="over"]::before{background: var(--ui-pvac-over-bg);box-shadow: inset 0 0 0 0.5px var(--ui-pvac-over-edge)}@container ui-pvac (max-width: 560px){.ui-pvac__body{--ui-pvac-name: 120px;--ui-pvac-pad: 12px;--ui-pvac-gap: 10px;--ui-pvac-end: 12px;--ui-pvac-foot: 14px}.ui-pvac__finish > span, .ui-pvac__foot{visibility: hidden}.ui-pvac__head{padding: 10px 12px}.ui-pvac__task{display: none}.ui-pvac__head{flex-wrap: wrap;row-gap: 6px}.ui-pvac__verdict{margin-left: auto}.ui-pvac__stats{order: 3;flex-basis: 100%;flex-wrap: wrap;gap: 4px 16px;margin: 0}.ui-pvac__icon{display: none}.ui-pvac__foot .ui-pvac__key{display: none}.ui-pvac__tick:nth-child(even) > span{display: none}}@keyframes ui-pvac-fade{from{opacity: 0}}@keyframes ui-pvac-pop{from{opacity: 0;transform: scale(0.85)}}@keyframes ui-pvac-draw{from{opacity: 0;clip-path: inset(0 100% 0 0)}to{opacity: 1;clip-path: inset(-4px -4px -4px -4px)}}@keyframes ui-pvac-sweep{to{background-position: calc(100% + 60px) 0}}@keyframes ui-pvac-glow{from{opacity: 0.45}to{opacity: 1}}@keyframes ui-pvac-spin{to{transform: rotate(360deg)}}@keyframes ui-pvac-shine{from{background-position: 100% 0}to{background-position: 0 0}}@media (prefers-reduced-motion: reduce){.ui-pvac{transition: none}.ui-pvac *, .ui-pvac *::before, .ui-pvac *::after{animation: none !important;transition: none !important}}:where([data-reduce="1"]) .ui-pvac{transition: none}:where([data-reduce="1"]) .ui-pvac *, :where([data-reduce="1"]) .ui-pvac *::before, :where([data-reduce="1"]) .ui-pvac *::after{animation: none !important;transition: none !important}:where(.dark, [data-theme="dark"]) .ui-pvac{--ui-pvac-card: #1c1c1f;--ui-pvac-strong: #ffffff;--ui-pvac-ink: rgba(255, 255, 255, 0.9);--ui-pvac-text: rgba(255, 255, 255, 0.62);--ui-pvac-muted: rgba(255, 255, 255, 0.45);--ui-pvac-faint: rgba(255, 255, 255, 0.28);--ui-pvac-line: rgba(255, 255, 255, 0.08);--ui-pvac-grid: rgba(255, 255, 255, 0.05);--ui-pvac-hover: rgba(255, 255, 255, 0.025);--ui-pvac-accent: #5b9aff;--ui-pvac-now: rgba(91, 154, 255, 0.55);--ui-pvac-ghost: rgba(255, 255, 255, 0.3);--ui-pvac-link: rgba(255, 255, 255, 0.55);--ui-pvac-actual-bg: rgba(130, 130, 255, 0.16);--ui-pvac-actual-edge: rgba(130, 130, 255, 0.38);--ui-pvac-actual-mark: rgba(140, 140, 255, 0.8);--ui-pvac-over-bg: rgba(255, 140, 30, 0.18);--ui-pvac-over-edge: rgba(255, 150, 60, 0.45);--ui-pvac-over-ink: #ffa057;--ui-pvac-forecast-bg: rgba(255, 255, 255, 0.05);--ui-pvac-forecast-edge: rgba(255, 255, 255, 0.09);--ui-pvac-early-ink: #3dd68c;--ui-pvac-early-fill: rgba(40, 200, 110, 0.14);--ui-pvac-shine: rgba(255, 255, 255, 0.4);--ui-pvac-late-bg: rgba(255, 140, 30, 0.07);--ui-pvac-early-bg: rgba(40, 200, 110, 0.06);--ui-pvac-focus: rgba(91, 154, 255, 0.45);--ui-pvac-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4)}:where(.dark, [data-theme="dark"]) .ui-pvac :is(.ui-pvac__verdict, .ui-pvac__finish[data-kind="plan"] > span){background: rgba(255, 255, 255, 0.07)}`;

/* Demo: an agent shipping a pricing page, replayed at 10x and looped after a 4 s pause. */

const RUN = [
  { id: "brief", title: "Read the brief", plan: 2e4, planCost: 0.04, took: 16e3, spent: 0.03 },
  { id: "copy", title: "Draft the copy", plan: 4e4, planCost: 0.18, deps: ["brief"], took: 52e3, spent: 0.23 },
  { id: "layout", title: "Build the layout", plan: 6e4, planCost: 0.32, deps: ["brief"], took: 85e3, spent: 0.47 },
  { id: "tests", title: "Write the tests", plan: 3e4, planCost: 0.1, deps: ["copy"], took: 28e3, spent: 0.09 },
  { id: "stripe", title: "Wire up Stripe", plan: 45e3, planCost: 0.16, deps: ["layout"], took: 38e3, spent: 0.14 },
  { id: "run", title: "Run tests and fix", plan: 35e3, planCost: 0.2, deps: ["stripe", "tests"], took: 55e3, spent: 0.31 },
  { id: "pr", title: "Open the pull request", plan: 15e3, planCost: 0.03, deps: ["run"], took: 14e3, spent: 0.03 },
];
// Real start and end of each step: one second after its last dependency ends.
const TIMES = (() => {
  const ends = new Map<string, number>();
  return RUN.map((s) => {
    const start = Math.max(0, ...(s.deps ?? []).map((d) => ends.get(d)! + 1e3));
    return ends.set(s.id, start + s.took), { id: s.id, start, end: start + s.took };
  });
})();
const RUN_END = Math.max(...TIMES.map((t) => t.end));
const SPEED = 10;
const PAUSE = 4e3;

function DemoBody() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    let frame = 0,
      start = performance.now(),
      last = 0;
    const tick = (t: number) => {
      if (((frame = requestAnimationFrame(tick)), t - last < 32)) return;
      last = t;
      const elapsed = (t - start) * SPEED;
      elapsed > RUN_END + PAUSE * SPEED && (start = t), setNow(Math.min(RUN_END, Math.max(0, elapsed)));
    };
    return (frame = requestAnimationFrame(tick)), () => cancelAnimationFrame(frame);
  }, []);
  const steps: PlanStep[] = RUN.map(({ took, spent, ...step }, i) => {
    const t = TIMES[i],
      started = t.start <= now;
    return { ...step, start: started ? t.start : undefined, end: t.end <= now ? t.end : undefined, cost: started ? spent * Math.min(1, (now - t.start) / took) : undefined };
  });
  return (
    <div className="pva-demo" style={{ display: "grid", gridTemplateColumns: "minmax(0, 760px)", justifyContent: "center", width: "100%" }}>
      <PlanVsActual steps={steps} now={now} task="Ship the pricing page" />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .pva-demo{align-self:center;padding-inline:24px}@media (width<=760px){.stage .pva-demo{margin-top:84px;padding-inline:0}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-plan-vs-actual" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
