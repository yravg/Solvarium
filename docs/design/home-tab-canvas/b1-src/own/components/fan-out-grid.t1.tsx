// Fan-out Grid, template 1: affectUI's Fan-out Grid (clean style), ported one to one.
// One cell per task of a parallel job, colored by status, with done count, cost and time left in the bar.
// Hover or arrow keys show a task's details; the legend filters by status; failed tasks can be retried.
import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

export type FanoutStatus = "queued" | "running" | "retrying" | "done" | "failed";
export type FanoutTask = {
  id: string;
  label: string;
  status: FanoutStatus;
  worker?: string;
  start?: number;
  end?: number;
  cost?: number;
  attempts?: number;
  result?: string;
  error?: string;
};
export type FanoutGridProps = {
  tasks: FanoutTask[];
  job?: string;
  workers?: number;
  now?: number;
  onRetry?: (ids: string[]) => void;
  onSelect?: (task: FanoutTask | null) => void;
  formatCost?: (amount: number) => string;
  title?: string;
  icon?: ReactNode;
  className?: string;
};

const STATUSES: FanoutStatus[] = ["done", "running", "retrying", "failed", "queued"];
const LEGEND: FanoutStatus[] = ["done", "running", "retrying", "failed"];
const STATUS_LABEL: Record<FanoutStatus, string> = { queued: "Queued", running: "Running", retrying: "Retrying", done: "Done", failed: "Failed" };
const SECOND = 1e3;
const finite = (n: number | undefined) => (n !== undefined && Number.isFinite(n) ? n : undefined);
const dollars = (n: number) =>
  n === 0 ? "$0" : n < 1e-3 ? "<$0.001" : n < 0.01 ? `$${n.toFixed(3)}` : n < 100 ? `$${n.toFixed(2)}` : `$${Math.round(n).toLocaleString("en-US")}`;
const formatDuration = (ms: number) => {
  const t = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  if (t < SECOND) return `${Math.round(t)}ms`;
  if (t < 10 * SECOND) return `${(t / SECOND).toFixed(1)}s`;
  const s = Math.round(t / SECOND);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
};
const num = (n: number) => n.toLocaleString("en-US");

const Cell = memo(function Cell({
  i,
  status,
  dim,
  on,
  pinned,
  setRef,
  onEnter,
  onPick,
}: {
  i: number;
  status: FanoutStatus;
  dim: boolean;
  on: boolean;
  pinned: boolean;
  setRef: (i: number, el: HTMLSpanElement | null) => void;
  onEnter: (i: number) => void;
  onPick: (i: number) => void;
}) {
  return (
    <span
      ref={(el) => setRef(i, el)}
      className="ui-fogc__cell"
      data-status={status}
      data-dim={dim ? "" : undefined}
      data-on={on ? "" : undefined}
      data-pinned={pinned ? "" : undefined}
      style={{ "--i": i, "--d": Math.min(i, 240) } as CSSProperties}
      onMouseEnter={() => onEnter(i)}
      onClick={() => onPick(i)}
    />
  );
});

const FanoutIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="3" cy="8" r="1.9" fill="currentColor" />
    <rect x="10.2" y="1.6" width="3.6" height="3.6" rx="1" fill="currentColor" opacity="0.9" />
    <rect x="10.2" y="6.2" width="3.6" height="3.6" rx="1" fill="currentColor" opacity="0.6" />
    <rect x="10.2" y="10.8" width="3.6" height="3.6" rx="1" fill="currentColor" opacity="0.3" />
    <path d="M4.9 8H7c.6 0 .9-.3 1-.9l.4-2.4c.1-.6.4-.9 1-.9h.6M4.9 8h5.1M4.9 8H7c.6 0 .9.3 1 .9l.4 2.4c.1.6.4.9 1 .9h.6" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
  </svg>
);
const RetryIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M20.0092 2V5.13219C20.0092 5.42605 19.6418 5.55908 19.4537 5.33333C17.6226 3.2875 14.9617 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22C17.5228 22 22 17.5228 22 12" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
  </svg>
);

export function FanoutGrid({ tasks, job, workers, now = 0, onRetry, onSelect, formatCost = dollars, title = "Fan-out", icon, className }: FanoutGridProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const cells = useRef<(HTMLSpanElement | null)[]>([]);
  const tipId = `${useId()}-tip`;
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const [only, setOnly] = useState<FanoutStatus | null>(null);

  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<FanoutStatus, number>;
  for (const t of tasks) counts[t.status]++;
  const total = tasks.length;
  const settled = counts.done + counts.failed;
  const cost = tasks.reduce((sum, t) => sum + (finite(t.cost) ?? 0), 0);
  const finished = total > 0 && settled === total;
  const durations = tasks.filter((t) => t.status === "done" && finite(t.start) !== undefined && finite(t.end) !== undefined).map((t) => t.end! - t.start!);
  const average = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
  const busy = counts.running + counts.retrying;
  const remaining = total - settled;
  const lanes = Math.max(1, finite(workers) ?? busy);
  // Time left: the average task length times the tasks still to run, spread over the workers.
  const left = durations.length >= 3 && remaining > 0 ? (average * remaining) / lanes : null;
  const elapsed = finished ? tasks.reduce((max, t) => Math.max(max, finite(t.end) ?? 0), 0) : finite(now) ?? 0;
  const pinnedIndex = pinnedId ? tasks.findIndex((t) => t.id === pinnedId) : -1;
  const shownIndex = pinnedIndex >= 0 ? pinnedIndex : hovered ?? cursor;
  const shown = shownIndex !== null && shownIndex >= 0 ? tasks[shownIndex] : undefined;
  const pick = (i: number | null) => {
    const task = i === null ? undefined : tasks[i];
    const id = task && task.id !== pinnedId ? task.id : null;
    setPinnedId(id);
    onSelect?.(id ? task! : null);
  };
  // Memoised cells get stable callbacks.
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const onPick = useCallback((i: number) => pickRef.current(i), []);
  const setCellRef = useCallback((i: number, el: HTMLSpanElement | null) => {
    cells.current[i] = el;
  }, []);

  // The tooltip sits above its cell, or below it near the top; --x points the arrow at the cell.
  useLayoutEffect(() => {
    const tip = tipRef.current;
    const panel = panelRef.current;
    const cell = shownIndex === null ? null : cells.current[shownIndex];
    if (!tip || !panel || !cell) return;
    const box = panel.getBoundingClientRect();
    const scale = panel.offsetWidth ? box.width / panel.offsetWidth : 1;
    const rect = cell.getBoundingClientRect();
    const x = (rect.left + rect.width / 2 - box.left) / scale;
    const top = (rect.top - box.top) / scale;
    const bottom = (rect.bottom - box.top) / scale;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const below = top - h - 10 < 4;
    const left = Math.max(8, Math.min(x - w / 2, panel.offsetWidth - w - 8));
    tip.style.left = `${left}px`;
    tip.style.top = `${below ? bottom + 10 : top - h - 10}px`;
    tip.style.setProperty("--x", `${x - left}px`);
    tip.dataset.side = below ? "below" : "above";
  });

  const perRow = () => {
    const first = cells.current[0];
    const grid = gridRef.current;
    if (!first || !grid) return 1;
    const top = first.offsetTop;
    let n = 0;
    for (const el of cells.current) {
      if (!el || el.offsetTop !== top) break;
      n++;
    }
    return Math.max(1, n);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!total) return;
    const row = perRow();
    const at = cursor ?? 0;
    const moves: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: row, ArrowUp: -row, Home: -at, End: total - 1 - at };
    if (e.key in moves) {
      e.preventDefault();
      setPinnedId(null);
      setCursor(Math.max(0, Math.min(total - 1, cursor === null ? 0 : at + moves[e.key])));
      return;
    }
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(at);
    } else if (e.key === "Escape") {
      setPinnedId(null);
      setCursor(null);
      onSelect?.(null);
    }
  };
  // The live region speaks at every tenth of progress, not on every task.
  const step = total ? Math.floor((settled / total) * 10) : 0;
  const announcement = finished
    ? `Finished: ${num(counts.done)} done, ${num(counts.failed)} failed, ${formatCost(cost)}.`
    : `${num(counts.done)} of ${num(total)} done${counts.failed ? `, ${num(counts.failed)} failed` : ""}.`;

  return (
    <div className={["ui-fogc", className].filter(Boolean).join(" ")}>
      <style href="ui-fan-out-grid-clean" precedence="default">{CSS}</style>
      <header className="ui-fogc__bar">
        <span className="ui-fogc__mark">{icon ?? <FanoutIcon />}</span>
        <span className="ui-fogc__title" title={title}>{title}</span>
        {job && <span className="ui-fogc__job" dir="auto" title={job}>{job}</span>}
        <span className="ui-fogc__sum">
          <span>
            <b>{num(counts.done)}</b>
            {" / "}
            {num(total)}
          </span>
          <span>
            <b>{formatCost(cost)}</b>
          </span>
          <span className="ui-fogc__time" data-done={finished ? "" : undefined}>
            {finished ? `Finished in ${formatDuration(elapsed)}` : left === null ? `${formatDuration(elapsed)} so far` : `~${formatDuration(left)} left`}
          </span>
        </span>
      </header>
      <div ref={panelRef} className="ui-fogc__panel">
        <div
          ref={gridRef}
          className="ui-fogc__grid"
          role="group"
          aria-label={`${num(total)} tasks – arrow keys move, Enter keeps the details`}
          aria-describedby={shown ? tipId : undefined}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onMouseLeave={() => setHovered(null)}
          onBlur={() => setCursor(null)}
        >
          {tasks.map((t, i) => (
            <Cell
              key={t.id}
              i={i}
              status={t.status}
              dim={!!only && only !== t.status}
              on={shownIndex === i}
              pinned={pinnedId === t.id}
              setRef={setCellRef}
              onEnter={setHovered}
              onPick={onPick}
            />
          ))}
        </div>
        <div className="ui-fogc__foot">
          <div className="ui-fogc__legend" role="group" aria-label="Show only">
            {LEGEND.map((s) => (
              <button
                key={s}
                type="button"
                className="ui-fogc__key"
                data-status={s}
                aria-pressed={only === s}
                data-off={only && only !== s ? "" : undefined}
                data-zero={counts[s] === 0 && s !== "done" ? "" : undefined}
                onClick={() => setOnly((o) => (o === s ? null : s))}
              >
                <span className="ui-fogc__swatch" aria-hidden="true" />
                <span className="ui-fogc__n">{num(counts[s])}</span>
                {" "}
                {STATUS_LABEL[s].toLowerCase()}
              </button>
            ))}
          </div>
          {onRetry && counts.failed > 0 && (
            <button type="button" className="ui-fogc__retry" onClick={() => onRetry(tasks.filter((t) => t.status === "failed").map((t) => t.id))}>
              <RetryIcon />
              Retry failed
            </button>
          )}
        </div>
        {shown && (
          <div key={shown.id} ref={tipRef} id={tipId} role="tooltip" className="ui-fogc__tip" data-status={shown.status}>
            <span className="ui-fogc__tip-head">
              <span className="ui-fogc__tip-label" dir="auto">{shown.label}</span>
              <span className="ui-fogc__pill" data-status={shown.status}>{STATUS_LABEL[shown.status]}</span>
            </span>
            <span className="ui-fogc__tip-meta">
              {[
                shown.worker,
                finite(shown.start) === undefined ? undefined : formatDuration((finite(shown.end) ?? Math.max(finite(now) ?? 0, shown.start!)) - shown.start!),
                finite(shown.cost) ? formatCost(shown.cost!) : undefined,
                (finite(shown.attempts) ?? 1) > 1 ? `${num(shown.attempts!)} attempts` : undefined,
              ]
                .filter(Boolean)
                .join(" · ") || "Waiting for a worker"}
            </span>
            {shown.error && (shown.status === "failed" || shown.status === "retrying") && <span className="ui-fogc__tip-error" dir="auto">{shown.error}</span>}
            {shown.result && shown.status === "done" && <span className="ui-fogc__tip-result" dir="auto">{shown.result}</span>}
          </div>
        )}
      </div>
      <div className="ui-fogc__sr" aria-live="polite" aria-atomic="true" data-step={step}>
        {announcement}
      </div>
    </div>
  );
}

const CSS = `
.ui-fogc{--ui-fogc-panel: #ffffff;--ui-fogc-card: #ffffff;--ui-fogc-strong: #000000;--ui-fogc-ink: rgba(0, 0, 0, 0.88);--ui-fogc-text: rgba(0, 0, 0, 0.61);--ui-fogc-muted: rgba(0, 0, 0, 0.45);--ui-fogc-faint: rgba(0, 0, 0, 0.27);--ui-fogc-line: rgba(0, 0, 0, 0.06);--ui-fogc-fill: rgba(0, 0, 0, 0.06);--ui-fogc-accent: rgba(0, 96, 226, 0.765);--ui-fogc-focus: rgba(0, 96, 226, 0.35);--ui-fogc-queued-bg: rgba(0, 0, 0, 0.035);--ui-fogc-queued-edge: rgba(0, 0, 0, 0.07);--ui-fogc-running-bg: rgba(0, 96, 226, 0.12);--ui-fogc-running-edge: rgba(0, 96, 226, 0.36);--ui-fogc-running-ink: #0058cf;--ui-fogc-retrying-bg: #ff9c0030;--ui-fogc-retrying-edge: rgba(214, 120, 0, 0.45);--ui-fogc-retrying-ink: #cc4e00;--ui-fogc-done-bg: rgba(0, 164, 51, 0.2);--ui-fogc-done-edge: rgba(0, 140, 50, 0.38);--ui-fogc-done-ink: #007d2ee0;--ui-fogc-failed-bg: #f52b002e;--ui-fogc-failed-edge: rgba(215, 36, 0, 0.48);--ui-fogc-failed-ink: #d72400da;--ui-fogc-shine: rgba(255, 255, 255, 0.85);--ui-fogc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-fogc-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.18), 0 1px 2px rgba(0, 0, 0, 0.05);--ui-fogc-cell: 12px;--ui-fogc-gap: 4px;--ui-fogc-ease: cubic-bezier(0.32, 0.72, 0.24, 1);position: relative;box-sizing: border-box;width: 100%;min-width: 0;container: ui-fogc / inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-fogc-text);text-align: left;-webkit-font-smoothing: antialiased}
.ui-fogc *, .ui-fogc *::before, .ui-fogc *::after{box-sizing: border-box}
:where(.ui-fogc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}
.ui-fogc button:focus-visible{outline: 2px solid var(--ui-fogc-focus);outline-offset: 1px}
.ui-fogc svg{display: block;flex: none}
.ui-fogc__sr{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}
.ui-fogc__n{font-variant-numeric: tabular-nums}
.ui-fogc__bar{display: flex;flex-wrap: wrap;align-items: center;gap: 4px 8px;min-width: 0;margin-bottom: 16px}
.ui-fogc__mark{display: grid;flex: none;place-items: center;width: 16px;color: var(--ui-fogc-accent)}
.ui-fogc__mark > svg{width: 16px;height: 16px}
.ui-fogc__title{flex: 0 1 auto;min-width: 0;overflow: hidden;font-weight: 500;color: var(--ui-fogc-strong);white-space: nowrap;text-overflow: ellipsis}
.ui-fogc__job{min-width: 0;overflow: hidden;color: var(--ui-fogc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-fogc__sum{display: flex;flex-wrap: wrap;align-items: center;gap: 2px 14px;margin-left: auto;font-size: 12px;line-height: 16px;color: var(--ui-fogc-muted);font-variant-numeric: tabular-nums;white-space: nowrap}
.ui-fogc__sum b{font-weight: 500;color: var(--ui-fogc-ink)}
.ui-fogc__time[data-done]{color: var(--ui-fogc-done-ink)}
.ui-fogc__panel{position: relative;display: grid;gap: 14px;padding: 16px 16px 14px;border-radius: 10px;background: var(--ui-fogc-panel);box-shadow: var(--ui-fogc-shadow)}
.ui-fogc__foot{display: flex;flex-wrap: wrap;align-items: center;gap: 4px 12px;min-width: 0}
.ui-fogc__legend{display: flex;flex-wrap: wrap;gap: 0 2px;margin: -3px -6px}
.ui-fogc__key{display: inline-flex;align-items: center;gap: 6px;height: 24px;padding: 0 6px;border-radius: 6px;font-size: 12px;line-height: 16px;color: var(--ui-fogc-muted);transition: background-color 160ms ease, color 160ms ease, opacity 200ms ease}
.ui-fogc__key:hover, .ui-fogc__key[aria-pressed="true"]{background: var(--ui-fogc-fill);color: var(--ui-fogc-ink)}
.ui-fogc__key[data-zero]{display: none}
.ui-fogc__key[data-off]{opacity: 0.45}
.ui-fogc__key .ui-fogc__n{color: var(--ui-fogc-ink)}
.ui-fogc__swatch{width: 8px;height: 8px;border-radius: 2.5px;background: var(--k-bg);box-shadow: inset 0 0 0 0.5px var(--k-edge)}
.ui-fogc__retry{display: inline-flex;align-items: center;gap: 5px;height: 24px;margin: -3px -6px -3px auto;padding: 0 6px;border-radius: 6px;font-size: 12px;font-weight: 500;color: var(--ui-fogc-failed-ink);animation: ui-fogc-in 260ms var(--ui-fogc-ease) both;transition: background-color 160ms ease}
.ui-fogc__retry:hover{background: var(--ui-fogc-failed-bg)}
.ui-fogc__retry > svg{width: 13px;height: 13px}
.ui-fogc [data-status="queued"]{--k-bg: var(--ui-fogc-queued-bg);--k-edge: var(--ui-fogc-queued-edge);--k-ink: var(--ui-fogc-muted)}
.ui-fogc [data-status="running"]{--k-bg: var(--ui-fogc-running-bg);--k-edge: var(--ui-fogc-running-edge);--k-ink: var(--ui-fogc-running-ink)}
.ui-fogc [data-status="retrying"]{--k-bg: var(--ui-fogc-retrying-bg);--k-edge: var(--ui-fogc-retrying-edge);--k-ink: var(--ui-fogc-retrying-ink)}
.ui-fogc [data-status="done"]{--k-bg: var(--ui-fogc-done-bg);--k-edge: var(--ui-fogc-done-edge);--k-ink: var(--ui-fogc-done-ink)}
.ui-fogc [data-status="failed"]{--k-bg: var(--ui-fogc-failed-bg);--k-edge: var(--ui-fogc-failed-edge);--k-ink: var(--ui-fogc-failed-ink)}
.ui-fogc__grid{display: grid;grid-template-columns: repeat(auto-fill, var(--ui-fogc-cell));gap: var(--ui-fogc-gap);justify-content: space-between;padding: 2px;margin: -2px;border-radius: 6px;outline: none}
.ui-fogc__grid:focus-visible{box-shadow: 0 0 0 2px var(--ui-fogc-focus)}
.ui-fogc__cell{position: relative;width: var(--ui-fogc-cell);height: var(--ui-fogc-cell);border-radius: 3px;background: var(--k-bg);box-shadow: inset 0 0 0 0.5px var(--k-edge);overflow: hidden;cursor: pointer;transition: background-color 360ms ease, box-shadow 200ms ease, opacity 220ms ease, transform 160ms ease;animation: ui-fogc-cell-in 420ms var(--ui-fogc-ease) calc(var(--d, 0) * 2ms) backwards}
.ui-fogc__cell[data-status="running"]::before{content: "";position: absolute;inset: 0;background: linear-gradient(110deg, transparent 25%, var(--ui-fogc-shine) 50%, transparent 75%) 0 0 / 300% 100%;opacity: 0.75;animation: ui-fogc-cell-sweep 1300ms linear calc(var(--i, 0) * -97ms) infinite}
.ui-fogc__cell[data-status="retrying"]{animation: ui-fogc-breathe 1100ms ease-in-out infinite alternate}
.ui-fogc__cell:is([data-status="done"], [data-status="failed"]){animation: ui-fogc-pop 420ms var(--ui-fogc-ease)}
.ui-fogc__cell:hover, .ui-fogc__cell[data-on]{box-shadow: inset 0 0 0 1px var(--k-ink);transform: scale(1.3);z-index: 1}
.ui-fogc__cell[data-pinned]{box-shadow: inset 0 0 0 1px var(--k-ink), 0 0 0 2px var(--ui-fogc-focus)}
.ui-fogc__cell[data-dim]{opacity: 0.18}
.ui-fogc__tip{position: absolute;top: 0;left: 0;z-index: 5;display: grid;gap: 3px;width: max-content;max-width: min(280px, calc(100% - 16px));padding: 9px 12px 10px;border-radius: 10px;background: var(--ui-fogc-card);box-shadow: var(--ui-fogc-pop);pointer-events: none;transform-origin: var(--x, 50%) bottom;animation: ui-fogc-tip 160ms var(--ui-fogc-ease) both}
.ui-fogc__tip[data-side="below"]{transform-origin: var(--x, 50%) top}
.ui-fogc__tip-head{display: flex;align-items: flex-start;gap: 8px;min-width: 0}
.ui-fogc__tip-label{display: -webkit-box;min-width: 0;overflow: hidden;font-weight: 500;color: var(--ui-fogc-ink);text-align: start;overflow-wrap: anywhere;-webkit-line-clamp: 2;-webkit-box-orient: vertical}
.ui-fogc__pill{flex: none;margin-top: 1px;height: 18px;margin-left: auto;padding: 0 6px;border-radius: 4px;background: var(--k-bg);font-size: 11px;font-weight: 500;line-height: 18px;color: var(--k-ink)}
.ui-fogc__tip-meta{font-size: 12px;line-height: 16px;color: var(--ui-fogc-muted);font-variant-numeric: tabular-nums;overflow-wrap: anywhere}
.ui-fogc__tip-result{display: -webkit-box;overflow: hidden;font-size: 12.5px;line-height: 18px;color: var(--ui-fogc-text);text-align: start;white-space: pre-line;overflow-wrap: anywhere;-webkit-line-clamp: 4;-webkit-box-orient: vertical}
.ui-fogc__tip-error{display: -webkit-box;overflow: hidden;font-size: 12.5px;line-height: 18px;color: var(--ui-fogc-failed-ink);text-align: start;white-space: pre-line;overflow-wrap: anywhere;-webkit-line-clamp: 4;-webkit-box-orient: vertical}
@container ui-fogc (max-width: 520px){.ui-fogc__panel{--ui-fogc-cell: 10px;--ui-fogc-gap: 3px;padding: 12px}.ui-fogc__sum{flex-basis: 100%;justify-content: space-between;margin-left: 0}.ui-fogc__foot{align-items: center}.ui-fogc__legend{display: grid;grid-template-columns: repeat(2, max-content)}.ui-fogc__key[data-zero]{display: inline-flex;opacity: 0.45}.ui-fogc__retry{flex: none;margin-left: auto}}
@keyframes ui-fogc-cell-in{from{opacity: 0;transform: scale(0.6)}}
@keyframes ui-fogc-pop{0%{transform: scale(0.7)}55%{transform: scale(1.18)}100%{transform: scale(1)}}
@keyframes ui-fogc-cell-sweep{from{background-position: 100% 0}to{background-position: -50% 0}}
@keyframes ui-fogc-breathe{from{opacity: 0.55}to{opacity: 1}}
@keyframes ui-fogc-tip{from{opacity: 0;transform: translateY(3px) scale(0.97)}}
@keyframes ui-fogc-in{from{opacity: 0;transform: translateY(2px)}}
@media (prefers-reduced-motion: reduce){.ui-fogc *, .ui-fogc *::before, .ui-fogc *::after{animation: none !important;transition: none !important}}
:where([data-reduce="1"]) .ui-fogc *, :where([data-reduce="1"]) .ui-fogc *::before, :where([data-reduce="1"]) .ui-fogc *::after{animation: none !important;transition: none !important}
:where(.dark, [data-theme="dark"]) .ui-fogc{--ui-fogc-panel: #1c1c1f;--ui-fogc-card: #232326;--ui-fogc-strong: #ffffff;--ui-fogc-ink: rgba(255, 255, 255, 0.9);--ui-fogc-text: rgba(255, 255, 255, 0.62);--ui-fogc-muted: rgba(255, 255, 255, 0.45);--ui-fogc-faint: rgba(255, 255, 255, 0.28);--ui-fogc-line: rgba(255, 255, 255, 0.08);--ui-fogc-fill: rgba(255, 255, 255, 0.08);--ui-fogc-accent: #5b9aff;--ui-fogc-focus: rgba(91, 154, 255, 0.45);--ui-fogc-queued-bg: rgba(255, 255, 255, 0.05);--ui-fogc-queued-edge: rgba(255, 255, 255, 0.09);--ui-fogc-running-bg: rgba(60, 130, 255, 0.24);--ui-fogc-running-edge: rgba(112, 170, 255, 0.5);--ui-fogc-running-ink: #8ab8ff;--ui-fogc-retrying-bg: rgba(255, 160, 40, 0.24);--ui-fogc-retrying-edge: rgba(255, 180, 70, 0.5);--ui-fogc-retrying-ink: #ffb357;--ui-fogc-done-bg: rgba(40, 200, 110, 0.22);--ui-fogc-done-edge: rgba(60, 220, 130, 0.42);--ui-fogc-done-ink: #3dd68c;--ui-fogc-failed-bg: rgba(255, 70, 50, 0.24);--ui-fogc-failed-edge: rgba(255, 110, 90, 0.5);--ui-fogc-failed-ink: #ff977d;--ui-fogc-shine: rgba(255, 255, 255, 0.3);--ui-fogc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-fogc-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6)}
`;

/* Demo: 240 lead lookups on 16 workers, a few retry and three fail; the failed ones get retried, then it loops. */

const PREFIXES = [`north`, `blue`, `bright`, `silver`, `cedar`, `lumen`, `vertex`, `harbor`, `pixel`, `orbit`, `maple`, `atlas`, `nimbus`, `quartz`, `river`, `summit`];
const STEMS = [`wind`, `stack`, `labs`, `works`, `flow`, `forge`, `grid`, `scale`, `loop`, `field`, `line`, `base`, `path`, `sync`, `ware`];
const TLDS = [`.io`, `.com`, `.ai`, `.co`];
const COUNT = 240;
const WORKERS = 16;
const rand = (e2: number) => {
  let t2 = Math.sin(e2 * 9301 + 49297) * 233280;
  return t2 - Math.floor(t2);
};
const RESULTS = [`Series B · 214 people · CTO found`, `Seed · 18 people · founder email found`, `Public · 3,400 people · VP Eng found`, `Series A · 62 people · Head of Data found`, `Bootstrapped · 9 people · CEO found`, `Series C · 540 people · CIO found`];
const ERRORS = [`Rate limited by the enrichment API (429)`, `The website blocked the crawler`, `No company found for this domain`, `Timed out after 30s`];
const PLAN = ((): { label: string; worker: string; start: number; first: number; end: number; retry: boolean; fails: boolean; cost: number; result: string; error: string }[] => {
  let e2 = Array(WORKERS).fill(0), t2 = [];
  for (let n2 = 0; n2 < COUNT; n2++) {
    let r2 = e2.indexOf(Math.min(...e2)), i2 = e2[r2] + 60, a2 = 650 + rand(n2) * 1300, o2 = rand(n2 + 500) < 0.07, s2 = n2 === 61 || n2 === 143 || n2 === 208, c2 = o2 || s2 ? i2 + a2 * 0.55 : i2 + a2, l2 = o2 || s2 ? c2 + 450 + a2 : c2;
    e2[r2] = l2, t2.push({ label: `${PREFIXES[n2 % 16]}${STEMS[Math.floor(n2 / 16) % 15]}${TLDS[n2 % 4]}`, worker: `Researcher ${r2 + 1}`, start: i2, first: c2, end: l2, retry: o2 || s2, fails: s2, cost: 6e-3 + rand(n2 + 900) * 0.014, result: RESULTS[n2 % RESULTS.length], error: ERRORS[n2 * 7 % ERRORS.length] });
  }
  return t2;
})();
const LAST_END = Math.max(...PLAN.map((e2) => e2.end));
const HOLD_MS = 1800;
const RETRY_MS = 1400;
const RESTART_MS = 4500;
const tasksAt = (e2: number, t2: number | null): FanoutTask[] => PLAN.map((n2, r2) => {
  let i2 = { id: String(r2), label: n2.label, worker: n2.worker, start: n2.start, cost: n2.cost };
  return e2 < n2.start ? { ...i2, status: `queued`, worker: void 0, start: void 0, cost: void 0 } : e2 < n2.first ? { ...i2, status: `running`, cost: n2.cost * ((e2 - n2.start) / (n2.first - n2.start)) } : n2.retry && e2 < n2.end ? { ...i2, status: `retrying`, attempts: 2, error: n2.error } : n2.fails ? t2 === null || e2 < t2 ? { ...i2, status: `failed`, end: n2.end, attempts: 2, error: n2.error } : e2 < t2 + RETRY_MS ? { ...i2, status: `running`, start: t2, attempts: 3 } : { ...i2, status: `done`, start: t2, end: t2 + RETRY_MS, attempts: 3, cost: n2.cost * 1.5, result: n2.result } : { ...i2, status: `done`, end: n2.end, attempts: n2.retry ? 2 : 1, result: n2.result };
});

function DemoBody() {
  const [now, setNow] = useState(0);
  const [retriedAt, setRetriedAt] = useState<number | null>(null);
  const startedAt = useRef(performance.now());
  const retried = useRef<number | null>(null);
  retried.current = retriedAt;
  useEffect(() => {
    const timer = window.setInterval(() => {
      const t = performance.now() - startedAt.current;
      if (retried.current === null && t > LAST_END + HOLD_MS) setRetriedAt(t);
      if (retried.current !== null && t > retried.current + RETRY_MS + RESTART_MS) {
        startedAt.current = performance.now();
        setRetriedAt(null);
        setNow(0);
        return;
      }
      setNow(t);
    }, 100);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="fog-demo" style={{ gridTemplateColumns: "minmax(0, 760px)", justifyContent: "center", width: "100%", display: "grid" }}>
      <FanoutGrid tasks={tasksAt(now, retriedAt)} job="Enrich 240 leads" workers={WORKERS} now={now} onRetry={() => setRetriedAt(performance.now() - startedAt.current)} />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .fog-demo{align-self:center;padding-inline:24px}@media (width<=760px){.stage .fog-demo{margin-top:84px;padding-inline:0}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-fan-out-grid" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
