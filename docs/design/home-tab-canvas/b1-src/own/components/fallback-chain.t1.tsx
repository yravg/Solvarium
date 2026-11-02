// Fallback Chain, template 1: affectUI's Fallback Chain (clean style), ported one to one.
// Request -> ordered fallback models -> response diagram with curved/tree links, block progress bars, and rich hover cards.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";

export type FallbackAttemptStatus = "waiting" | "trying" | "failed" | "answered" | "skipped";

export type FallbackDetail = {
  label: string;
  value: ReactNode;
};

export type FallbackAttempt = {
  id: string;
  model: string;
  provider?: string;
  providerLogo?: ReactNode;
  region?: string;
  logo?: ReactNode;
  status: FallbackAttemptStatus;
  startedAt?: number | Date;
  duration?: number;
  timeout?: number;
  cost?: number;
  reason?: string;
  note?: string;
  details?: FallbackDetail[];
};

export type ChainEnd = {
  name?: string;
  logo?: ReactNode;
  text?: string;
  details?: FallbackDetail[];
};

export type FallbackChainProps = {
  attempts: FallbackAttempt[];
  title?: string;
  route?: string;
  request?: ChainEnd;
  response?: ChainEnd;
  now?: number;
  onRetry?: () => void;
  className?: string;
};

const ROW_H = 60;
const ROW_GAP = 10;
const LINK_W = 48;
const BLOCK_W = 5;
const BLOCK_GAP = 2;

const toMs = (v: unknown): number => (typeof v === "number" ? v : v instanceof Date ? v.getTime() : NaN);

const fmtDuration = (ms: number): string => {
  const t = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  if (t < 1e3) return `${Math.round(t / 10) * 10}ms`;
  if (t < 6e4) return `${(t / 1e3).toFixed(1)}s`;
  const s = Math.round(t / 1e3);
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
  const m = Math.round(s / 60);
  return `${Math.floor(m / 60).toLocaleString("en-US")}h ${String(m % 60).padStart(2, "0")}m`;
};

const fmtCost = (usd: number): string => {
  const t = Math.max(0, Number.isFinite(usd) ? usd : 0);
  return t === 0
    ? "$0"
    : t < 1e-4
      ? "<$0.0001"
      : t < 0.01
        ? `$${t.toFixed(4)}`
        : t < 1
          ? `$${t.toFixed(3)}`
          : `$${t.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const graphemes = (str: string): string[] =>
  typeof Intl < "u" && "Segmenter" in Intl ? Array.from(new Intl.Segmenter().segment(str), (x) => x.segment) : Array.from(str);

const modelInitials = (model: string): string => {
  const parts = String(model ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const words = parts.filter((w) => /^\p{L}/u.test(w));
  return (words.length ? words : parts)
    .slice(0, 2)
    .map((w) => graphemes(w)[0])
    .join("")
    .toUpperCase();
};

const VALID_STATUSES: FallbackAttemptStatus[] = ["waiting", "trying", "failed", "answered", "skipped"];
const getTimeout = (a: FallbackAttempt): number =>
  typeof a.timeout === "number" && Number.isFinite(a.timeout) && a.timeout > 0 ? a.timeout : 1e4;
const hideOnError = (e: SyntheticEvent<HTMLElement>) => {
  e.currentTarget.style.display = "none";
};

function ModelMark({ logo, model }: { logo?: ReactNode; model: string }) {
  const [failed, setFailed] = useState(false);
  const showLogo = logo && !failed;
  return (
    <span className="ui-fcc__mark" data-logo={showLogo ? "" : undefined} onErrorCapture={() => setFailed(true)}>
      {showLogo ? logo : modelInitials(model)}
    </span>
  );
}

const curvePath = (y1: number, y2: number, w: number): string => `M0 ${y1}C${w * 0.55} ${y1} ${w * 0.45} ${y2} ${w} ${y2}`;
const treePath = (y: number, x: number): string => `M${x} 0V${Math.max(0, y - 10)}Q${x} ${y} ${x + 10} ${y}H${x + 22}`;

const RouteIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="3.5" cy="3.5" r="1.75" fill="currentColor" opacity="0.45" />
    <circle cx="12.5" cy="8" r="1.75" fill="currentColor" opacity="0.45" />
    <circle cx="3.5" cy="12.5" r="2.25" fill="currentColor" />
    <path
      d="M5.2 3.5h4.3a3 3 0 0 1 0 6H6.3a1.5 1.5 0 0 0 0 3"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      opacity="0.7"
    />
  </svg>
);

const BubbleIcon = ({ filled }: { filled?: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path
      d="M3 4.5A1.5 1.5 0 0 1 4.5 3h7A1.5 1.5 0 0 1 13 4.5v5a1.5 1.5 0 0 1-1.5 1.5H8l-3 2.5V11h-.5A1.5 1.5 0 0 1 3 9.5v-5Z"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    <path
      d="M5.75 6.25h4.5M5.75 8.25h2.75"
      stroke={filled ? "var(--ui-fcc-card)" : "currentColor"}
      strokeWidth="1.3"
      strokeLinecap="round"
    />
  </svg>
);

const BADGE_LABEL: Record<FallbackAttemptStatus, string> = {
  waiting: "Waiting",
  trying: "Trying",
  failed: "Failed",
  answered: "Answered",
  skipped: "Not needed",
};

function PopCard({
  id,
  logo,
  title,
  sub,
  badge,
  tone,
  quote,
  rows,
  place,
}: {
  id: string;
  logo?: ReactNode;
  title: string;
  sub?: string;
  badge?: string;
  tone?: string;
  quote?: string;
  rows: FallbackDetail[];
  place: "start" | "end" | "below" | "above";
}) {
  return (
    <span className="ui-fcc__pop" id={id} role="tooltip" data-place={place}>
      <span className="ui-fcc__pop-head">
        {logo && (
          <span className="ui-fcc__pop-logo" onErrorCapture={hideOnError}>
            {logo}
          </span>
        )}
        <span className="ui-fcc__pop-who">
          <span className="ui-fcc__pop-title">{title}</span>
          {sub && <span className="ui-fcc__pop-sub">{sub}</span>}
        </span>
        {badge && (
          <span className="ui-fcc__pop-badge" data-tone={tone}>
            {badge}
          </span>
        )}
      </span>
      {quote && (
        <span className="ui-fcc__pop-quote">
          <span>{quote}</span>
        </span>
      )}
      {rows.length > 0 && (
        <span className="ui-fcc__pop-rows">
          {rows.map((r, i) => (
            <span key={`${r.label}-${i}`} className="ui-fcc__pop-row">
              <span className="ui-fcc__pop-label">{r.label}</span>
              <span className="ui-fcc__pop-value">{r.value}</span>
            </span>
          ))}
        </span>
      )}
    </span>
  );
}

function RunningLight({ id, d, size, vertical }: { id: string; d: string; size: number; vertical?: boolean }) {
  const span = Math.min(size * 0.7, 120);
  const coords = vertical ? { x1: 0, y1: 0, x2: 0, y2: span } : { x1: 0, y1: 0, x2: span, y2: 0 };
  const range = vertical ? [`0 ${-span}`, `0 ${size}`] : [`${-span} 0`, `${size} 0`];
  return (
    <>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" {...coords}>
          <stop offset="0" style={{ stopColor: "var(--ui-fcc-accent)", stopOpacity: 0 }} />
          <stop offset="0.5" style={{ stopColor: "var(--ui-fcc-accent)", stopOpacity: 1 }} />
          <stop offset="1" style={{ stopColor: "var(--ui-fcc-accent)", stopOpacity: 0 }} />
          <animateTransform
            attributeName="gradientTransform"
            type="translate"
            from={range[0]}
            to={range[1]}
            dur="1.4s"
            repeatCount="indefinite"
            calcMode="spline"
            keyTimes="0;1"
            keySplines="0.45 0 0.55 1"
          />
        </linearGradient>
      </defs>
      <path className="ui-fcc__light" d={d} stroke={`url(#${id})`} />
    </>
  );
}

export function FallbackChain({
  attempts: rawAttempts,
  title = "Request",
  route,
  request,
  response,
  now,
  onRetry,
  className,
}: FallbackChainProps) {
  const uid = `fcc${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const attempts = (Array.isArray(rawAttempts) ? rawAttempts : []).filter(Boolean);

  const statusOf = (a: FallbackAttempt): FallbackAttemptStatus =>
    VALID_STATUSES.includes(a.status) ? a.status : "waiting";

  const hasLiveTimer = attempts.some((a) => statusOf(a) === "trying" && Number.isFinite(toMs(a.startedAt)));
  const listRef = useRef<HTMLOListElement>(null);
  const [blockCount, setBlockCount] = useState(30);

  useLayoutEffect(() => {
    const el = listRef.current?.querySelector(".ui-fcc__blocks") as HTMLElement | null;
    if (!el) return;
    const measure = () => setBlockCount(Math.max(8, Math.floor((el.clientWidth + BLOCK_GAP) / 7)));
    measure();
    if (typeof ResizeObserver > "u") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [attempts.length]);

  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    if (now !== undefined || !hasLiveTimer) return;
    const t = window.setInterval(() => setClock(Date.now()), 100);
    return () => window.clearInterval(t);
  }, [now, hasLiveTimer]);

  const curNow = now ?? clock;
  const isActiveOrDone = (a: FallbackAttempt) => ["trying", "failed", "answered"].includes(statusOf(a));

  const elapsedFor = (a: FallbackAttempt): number => {
    const st = statusOf(a);
    const ms = st === "trying" ? curNow - toMs(a.startedAt) : st === "failed" || st === "answered" ? Number(a.duration) : 0;
    return Number.isFinite(ms) ? Math.max(0, ms) : 0;
  };

  const tryingIdx = attempts.findIndex((a) => statusOf(a) === "trying");
  const answeredIdx = attempts.findIndex((a) => statusOf(a) === "answered");
  const triedList = attempts.filter(isActiveOrDone);
  const allFailed =
    attempts.length > 0 &&
    attempts.every((a) => ["failed", "skipped"].includes(statusOf(a))) &&
    attempts.some((a) => statusOf(a) === "failed");

  const totalTime = triedList.reduce((sum, a) => sum + elapsedFor(a), 0);
  const costOf = (a: FallbackAttempt) => (typeof a.cost === "number" && Number.isFinite(a.cost) ? Math.max(0, a.cost) : 0);
  const totalCost = triedList.reduce((sum, a) => sum + costOf(a), 0);

  const winner = answeredIdx >= 0 ? attempts[answeredIdx] : undefined;
  const overallState = winner ? "answered" : allFailed ? "failed" : tryingIdx >= 0 ? "trying" : "waiting";

  const count = Math.max(1, attempts.length);
  const svgH = count * ROW_H + (count - 1) * ROW_GAP;
  const midY = svgH / 2;
  const rowCenterY = (idx: number) => idx * 70 + ROW_H / 2;

  const statusText = (a: FallbackAttempt, idx: number): string => {
    const st = statusOf(a);
    return st === "trying"
      ? "Trying…"
      : st === "failed"
        ? a.reason || "Failed"
        : st === "answered"
          ? a.note
            ? `Answered · ${a.note}`
            : "Answered"
          : st === "skipped"
            ? "Not needed"
            : idx === triedList.length && overallState === "trying"
              ? "Up next"
              : "Waiting";
  };

  const renderInLinks = (pathFn: (y: number) => string, size: number, vertical?: boolean) =>
    attempts.map((a, idx) => {
      const st = statusOf(a);
      const d = pathFn(rowCenterY(idx));
      return (
        <g key={idx}>
          <path key={st} className="ui-fcc__link" data-status={st} d={d} pathLength={1} />
          {st === "trying" && <RunningLight id={`${uid}-${vertical ? "t" : "w"}${idx}`} d={d} size={size} vertical={vertical} />}
        </g>
      );
    });

  return (
    <div className={["ui-fcc", className].filter(Boolean).join(" ")}>
      <style href="ui-fallback-chain-clean" precedence="default">
        {STYLE_CSS}
      </style>
      <header className="ui-fcc__bar">
        <span className="ui-fcc__title" title={title}>
          {title}
        </span>
        <span className="ui-fcc__summary" data-state={overallState} role="status">
          <span key={overallState} className="ui-fcc__state">
            {overallState === "answered" ? (
              "Answered"
            ) : overallState === "failed" ? (
              "No model answered"
            ) : overallState === "trying" ? (
              <>
                Attempt <b key={tryingIdx}>{tryingIdx + 1}</b> of {attempts.length}
              </>
            ) : (
              "Waiting"
            )}
          </span>
          <span className="ui-fcc__total" aria-label="Time so far">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <circle cx="6" cy="6" r="4.6" stroke="currentColor" strokeWidth="1.2" />
              <path d="M6 3.6V6l1.6 1" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            {fmtDuration(totalTime)}
          </span>
          <span className="ui-fcc__total" aria-label="Cost so far">
            {fmtCost(totalCost)}
          </span>
        </span>
        {overallState === "failed" && onRetry && (
          <button type="button" className="ui-fcc__btn" onClick={onRetry}>
            Retry
          </button>
        )}
      </header>

      <div className="ui-fcc__card">
        <div className="ui-fcc__flow">
          <div className="ui-fcc__node ui-fcc__node--from ui-fcc__hov" tabIndex={0} aria-describedby={`${uid}-req`}>
            <span className="ui-fcc__node-icon">
              <RouteIcon />
            </span>
            <span className="ui-fcc__node-text">
              <span className="ui-fcc__node-title">Request</span>
              {route && (
                <span className="ui-fcc__node-sub" title={route}>
                  {route}
                </span>
              )}
            </span>
            <PopCard
              id={`${uid}-req`}
              place="start"
              logo={request?.logo ?? <RouteIcon />}
              title={request?.name ?? "Request"}
              sub={route}
              quote={request?.text}
              rows={[
                ...(request?.details ?? []),
                {
                  label: "Tried so far",
                  value: `${triedList.length.toLocaleString("en-US")} of ${attempts.length.toLocaleString("en-US")}`,
                },
              ]}
            />
          </div>

          <svg
            className="ui-fcc__links ui-fcc__links--wide"
            width={LINK_W}
            height={svgH}
            viewBox={`0 0 ${LINK_W} ${svgH}`}
            aria-hidden="true"
          >
            {renderInLinks((y) => curvePath(midY, y, LINK_W), LINK_W)}
          </svg>

          <svg
            className="ui-fcc__links ui-fcc__links--tree"
            width="44"
            height={svgH}
            viewBox={`0 0 44 ${svgH}`}
            aria-hidden="true"
          >
            {renderInLinks((y) => treePath(y, 20), svgH, true)}
          </svg>

          <ol ref={listRef} className="ui-fcc__models" aria-label="Models, in the order they're tried">
            {attempts.length === 0 && <li className="ui-fcc__empty">No models in this chain</li>}
            {attempts.map((a, idx) => {
              const st = statusOf(a);
              const pct = Math.min(1, elapsedFor(a) / getTimeout(a));
              return (
                <li
                  key={idx}
                  className="ui-fcc__model ui-fcc__hov"
                  data-status={st}
                  tabIndex={0}
                  aria-describedby={`${uid}-m${idx}`}
                >
                  <span className="ui-fcc__logo">
                    <ModelMark logo={a.logo} model={a.model} />
                    <span className="ui-fcc__n">{idx + 1}</span>
                  </span>
                  <span className="ui-fcc__who">
                    <span className="ui-fcc__top">
                      <span className="ui-fcc__name" title={a.model}>
                        {a.model}
                      </span>
                      {a.provider && <span className="ui-fcc__provider">{a.provider}</span>}
                    </span>
                    <span key={st} className="ui-fcc__status" title={statusText(a, idx)}>
                      {statusText(a, idx)}
                    </span>
                  </span>
                  <span className="ui-fcc__meta">
                    <span>{isActiveOrDone(a) ? fmtDuration(elapsedFor(a)) : "–"}</span>
                    <span>{isActiveOrDone(a) ? fmtCost(costOf(a)) : ""}</span>
                  </span>
                  <span className="ui-fcc__blocks" aria-hidden="true">
                    {Array.from({ length: blockCount }, (_, bIdx) => {
                      const lit = Math.round(pct * blockCount);
                      return (
                        <i
                          key={bIdx}
                          data-on={bIdx < lit || undefined}
                          data-head={st === "trying" && bIdx === lit - 1 || undefined}
                        />
                      );
                    })}
                  </span>
                  <PopCard
                    id={`${uid}-m${idx}`}
                    place={idx < count / 2 ? "below" : "above"}
                    logo={a.providerLogo ?? a.logo}
                    title={a.provider ?? a.model}
                    sub={a.region}
                    badge={BADGE_LABEL[st]}
                    tone={st}
                    rows={[
                      { label: "Model", value: a.model },
                      {
                        label: "Time",
                        value: isActiveOrDone(a)
                          ? `${fmtDuration(elapsedFor(a))} of ${fmtDuration(getTimeout(a))}`
                          : `up to ${fmtDuration(getTimeout(a))}`,
                      },
                      ...(isActiveOrDone(a) ? [{ label: "Cost", value: fmtCost(costOf(a)) }] : []),
                      ...(Array.isArray(a.details) ? a.details.filter(Boolean) : []),
                      ...(st === "failed"
                        ? [{ label: "Why", value: <span className="ui-fcc__pop-err">{a.reason || "Failed"}</span> }]
                        : []),
                    ]}
                  />
                </li>
              );
            })}
          </ol>

          <svg
            className="ui-fcc__links ui-fcc__links--wide"
            width={LINK_W}
            height={svgH}
            viewBox={`0 0 ${LINK_W} ${svgH}`}
            aria-hidden="true"
          >
            {attempts.map((_, idx) => (
              <path
                key={`${idx}-${idx === answeredIdx}`}
                className="ui-fcc__link ui-fcc__link--out"
                data-status={idx === answeredIdx ? "answered" : "idle"}
                d={curvePath(rowCenterY(idx), midY, LINK_W)}
                pathLength={1}
              />
            ))}
          </svg>

          <div
            className="ui-fcc__node ui-fcc__node--to ui-fcc__hov"
            data-state={overallState}
            tabIndex={0}
            aria-describedby={`${uid}-res`}
          >
            <span className="ui-fcc__node-icon">
              <BubbleIcon filled={overallState === "answered"} />
            </span>
            <span className="ui-fcc__node-text">
              <span className="ui-fcc__node-title">{overallState === "failed" ? "No answer" : "Response"}</span>
              {(() => {
                const sub =
                  overallState === "answered"
                    ? winner?.note || winner?.model
                    : overallState === "failed"
                      ? `${attempts.filter((a) => statusOf(a) === "failed").length.toLocaleString("en-US")} failed`
                      : "Waiting…";
                return (
                  <span key={overallState} className="ui-fcc__node-sub" title={sub}>
                    {sub}
                  </span>
                );
              })()}
            </span>
            <PopCard
              id={`${uid}-res`}
              place="end"
              logo={response?.logo ?? <BubbleIcon filled={overallState === "answered"} />}
              title={response?.name ?? "Response"}
              sub={
                overallState === "answered"
                  ? `from ${winner?.model}`
                  : overallState === "failed"
                    ? "No model answered"
                    : "Waiting for an answer"
              }
              badge={overallState === "answered" ? "Delivered" : overallState === "failed" ? "Failed" : "Pending"}
              tone={overallState === "answered" ? "answered" : overallState === "failed" ? "failed" : "waiting"}
              quote={overallState === "answered" ? response?.text : undefined}
              rows={[
                { label: "Total time", value: fmtDuration(totalTime) },
                { label: "Total cost", value: fmtCost(totalCost) },
                {
                  label: "Attempts",
                  value: `${triedList.length.toLocaleString("en-US")} of ${attempts.length.toLocaleString("en-US")}`,
                },
                ...(overallState === "answered" ? (response?.details ?? []) : []),
              ]}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

const STYLE_CSS = `.ui-fcc{--ui-fcc-card: #ffffff;--ui-fcc-strong: #000000;--ui-fcc-ink: rgba(0, 0, 0, 0.88);--ui-fcc-text: rgba(0, 0, 0, 0.61);--ui-fcc-muted: rgba(0, 0, 0, 0.45);--ui-fcc-faint: rgba(0, 0, 0, 0.27);--ui-fcc-line: rgba(0, 0, 0, 0.06);--ui-fcc-link: rgba(0, 0, 0, 0.14);--ui-fcc-fill: rgba(0, 0, 0, 0.05);--ui-fcc-idle: #f4f4f5;--ui-fcc-wait: #f9f9fa;--ui-fcc-area: #fbfbfb;--ui-fcc-grid: rgba(0, 0, 0, 0.05);--ui-fcc-accent: #0060e2;--ui-fcc-accent-soft: rgba(0, 96, 226, 0.3);--ui-fcc-accent-bg: rgba(0, 96, 226, 0.07);--ui-fcc-ok: #108a4a;--ui-fcc-ok-soft: rgba(16, 138, 74, 0.34);--ui-fcc-ok-bg: rgba(16, 138, 74, 0.07);--ui-fcc-fail: #d72400;--ui-fcc-fail-soft: rgba(215, 36, 0, 0.38);--ui-fcc-fail-bg: rgba(215, 36, 0, 0.07);--ui-fcc-focus: rgba(0, 96, 226, 0.35);--ui-fcc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-fcc-ease: cubic-bezier(0.22, 1, 0.36, 1);--ui-fcc-row: 60px;--ui-fcc-gap: 10px;position: relative;box-sizing: border-box;width: 100%;max-width: 740px;container-type: inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-fcc-text);text-align: left;-webkit-font-smoothing: antialiased}.ui-fcc *, .ui-fcc *::before, .ui-fcc *::after{box-sizing: border-box}:where(.ui-fcc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}.ui-fcc button:focus-visible{outline: 2px solid var(--ui-fcc-focus);outline-offset: 1px}:where(.ui-fcc) ol{margin: 0;padding: 0;list-style: none}:where(.ui-fcc) svg{display: block;flex: none}.ui-fcc b{font-weight: 500}.ui-fcc__bar{display: flex;align-items: center;gap: 12px;min-width: 0;min-height: 28px;margin-bottom: 10px;padding: 0 2px}.ui-fcc__title{flex: 1;min-width: 0;overflow: hidden;font-weight: 500;color: var(--ui-fcc-strong);white-space: nowrap;text-overflow: ellipsis}.ui-fcc__summary{display: flex;flex: none;align-items: center;gap: 12px;font-size: 12px;line-height: 16px;color: var(--ui-fcc-muted);white-space: nowrap;font-variant-numeric: tabular-nums}.ui-fcc__state{display: inline-flex;align-items: center;gap: 6px;animation: ui-fcc-swap 300ms var(--ui-fcc-ease)}.ui-fcc__state::before{content: "";width: 6px;height: 6px;border-radius: 50%;background: var(--ui-fcc-faint);transition: background-color 300ms ease}.ui-fcc__summary[data-state="trying"] .ui-fcc__state::before{background: var(--ui-fcc-accent);animation: ui-fcc-breathe 1200ms ease-in-out infinite alternate}.ui-fcc__summary[data-state="answered"] .ui-fcc__state{color: var(--ui-fcc-ok)}.ui-fcc__summary[data-state="answered"] .ui-fcc__state::before{background: var(--ui-fcc-ok)}.ui-fcc__summary[data-state="failed"] .ui-fcc__state{color: var(--ui-fcc-fail)}.ui-fcc__summary[data-state="failed"] .ui-fcc__state::before{background: var(--ui-fcc-fail)}.ui-fcc__state b{color: var(--ui-fcc-ink)}.ui-fcc__total{display: inline-flex;align-items: center;gap: 4px;padding-left: 12px;box-shadow: inset 0.5px 0 0 var(--ui-fcc-link);color: var(--ui-fcc-ink)}.ui-fcc__total svg{color: var(--ui-fcc-faint)}.ui-fcc__btn{flex: none;height: 28px;padding: 0 10px;border-radius: 6px;background: var(--ui-fcc-card);box-shadow: var(--ui-fcc-shadow);font-weight: 500;color: var(--ui-fcc-strong);transition: background-color 160ms ease}.ui-fcc__btn:hover{background: var(--ui-fcc-fill)}.ui-fcc__card{border-radius: 12px;background: var(--ui-fcc-area);box-shadow: var(--ui-fcc-shadow)}.ui-fcc__flow{display: grid;grid-template-columns: 140px 48px minmax(0, 1fr) 48px 140px;align-items: center;padding: 22px 16px;border-radius: inherit;background-image: radial-gradient(circle, var(--ui-fcc-grid) 0.9px, transparent 1.1px);background-size: 12px 12px;background-position: 6px 6px}.ui-fcc__links{overflow: visible}.ui-fcc__links--tree{display: none}.ui-fcc__node{position: relative;z-index: 1;display: flex;align-items: center;gap: 8px;min-width: 0;height: 52px;padding: 0 8px;border-radius: 10px;background: var(--ui-fcc-card);box-shadow: var(--ui-fcc-shadow);transition: background-color 400ms ease, box-shadow 400ms ease}.ui-fcc__node-icon{display: grid;flex: none;place-items: center;width: 24px;height: 24px;border-radius: 7px;background: var(--ui-fcc-fill);color: var(--ui-fcc-text);transition: background-color 400ms ease, color 400ms ease}.ui-fcc__node--from .ui-fcc__node-icon{background: var(--ui-fcc-accent-bg);color: var(--ui-fcc-accent)}.ui-fcc__node-text{display: grid;min-width: 0}.ui-fcc__node-title{overflow: hidden;font-size: 12.5px;font-weight: 500;line-height: 17px;color: var(--ui-fcc-ink);white-space: nowrap;text-overflow: ellipsis;transition: color 400ms ease}.ui-fcc__node-sub{overflow: hidden;font-size: 11px;line-height: 15px;color: var(--ui-fcc-muted);white-space: nowrap;text-overflow: ellipsis;font-variant-numeric: tabular-nums;animation: ui-fcc-swap 300ms var(--ui-fcc-ease)}.ui-fcc__node--from .ui-fcc__node-sub{font-family: ui-monospace, "SF Mono", Menlo, monospace;font-size: 10px;letter-spacing: -0.1px;animation: none}.ui-fcc__node--to:is([data-state="waiting"], [data-state="trying"]){background: var(--ui-fcc-wait);box-shadow: var(--ui-fcc-shadow)}.ui-fcc__node--to:is([data-state="waiting"], [data-state="trying"]) .ui-fcc__node-icon{background: var(--ui-fcc-card);box-shadow: var(--ui-fcc-shadow);color: var(--ui-fcc-faint)}.ui-fcc__node--to:is([data-state="waiting"], [data-state="trying"]) .ui-fcc__node-title{color: var(--ui-fcc-muted)}.ui-fcc__node--to[data-state="answered"]{box-shadow: 0 0 0 1px var(--ui-fcc-ok-soft), 0 0 0 4px var(--ui-fcc-ok-bg), var(--ui-fcc-shadow);transition-delay: 500ms}.ui-fcc__node--to[data-state="answered"] .ui-fcc__node-icon{background: var(--ui-fcc-ok-bg);color: var(--ui-fcc-ok);transition-delay: 500ms}.ui-fcc__node--to[data-state="answered"] .ui-fcc__node-sub{color: var(--ui-fcc-ok)}.ui-fcc__node--to[data-state="failed"]{box-shadow: 0 0 0 1px var(--ui-fcc-fail-soft), var(--ui-fcc-shadow)}.ui-fcc__node--to[data-state="failed"] .ui-fcc__node-icon{background: var(--ui-fcc-fail-bg);color: var(--ui-fcc-fail)}.ui-fcc__node--to[data-state="failed"] .ui-fcc__node-sub{color: var(--ui-fcc-fail)}.ui-fcc__link{fill: none;stroke: var(--ui-fcc-link);stroke-width: 1.25;stroke-linecap: round;vector-effect: non-scaling-stroke}.ui-fcc__link:is([data-status="waiting"], [data-status="idle"]){stroke-dasharray: 0.012 0.03}.ui-fcc__link[data-status="skipped"]{stroke-dasharray: 0.012 0.03;opacity: 0.5}.ui-fcc__link[data-status="trying"]{stroke: var(--ui-fcc-accent-soft);stroke-dasharray: 1 1;animation: ui-fcc-draw 600ms var(--ui-fcc-ease) both}.ui-fcc__link[data-status="failed"]{stroke: var(--ui-fcc-fail-soft);stroke-dasharray: 0.035 0.035;animation: ui-fcc-fade 500ms ease both}.ui-fcc__link[data-status="answered"]{stroke: var(--ui-fcc-ok);stroke-width: 1.5;stroke-dasharray: 1 1;animation: ui-fcc-draw 500ms var(--ui-fcc-ease) both}.ui-fcc__link--out[data-status="answered"]{animation-delay: 300ms}.ui-fcc__light{fill: none;stroke-width: 2.5;stroke-linecap: round;vector-effect: non-scaling-stroke;animation: ui-fcc-fade 400ms ease 300ms both}.ui-fcc__models{display: grid;grid-auto-rows: var(--ui-fcc-row);gap: var(--ui-fcc-gap);min-width: 0}.ui-fcc__model{position: relative;display: grid;grid-template-columns: 26px minmax(0, 1fr) auto;grid-template-rows: auto auto;row-gap: 7px;align-content: center;align-items: center;column-gap: 10px;min-width: 0;padding: 0 12px 0 10px;border-radius: 10px;background: var(--ui-fcc-card);box-shadow: var(--ui-fcc-shadow);transition: box-shadow 400ms ease, opacity 400ms ease}.ui-fcc__model[data-status="trying"]{box-shadow: 0 0 0 1px var(--ui-fcc-accent-soft), 0 0 0 4px var(--ui-fcc-accent-bg), var(--ui-fcc-shadow)}.ui-fcc__model[data-status="answered"]{box-shadow: 0 0 0 1px var(--ui-fcc-ok-soft), 0 0 0 4px var(--ui-fcc-ok-bg), var(--ui-fcc-shadow)}.ui-fcc__model[data-status="waiting"] :is(.ui-fcc__logo, .ui-fcc__name){opacity: 0.6}.ui-fcc__model[data-status="skipped"] > :not(.ui-fcc__pop){opacity: 0.5}.ui-fcc__logo{position: relative;grid-row: 1 / 3;display: grid;place-items: center;width: 26px;height: 26px;border-radius: 7px;background: var(--ui-fcc-fill);font-size: 10px;font-weight: 500;letter-spacing: 0.3px;color: var(--ui-fcc-text);transition: opacity 400ms ease}.ui-fcc__logo:has(> .ui-fcc__mark[data-logo]){background: var(--ui-fcc-card);box-shadow: var(--ui-fcc-shadow)}.ui-fcc__mark{display: grid;place-items: center}.ui-fcc__mark > :is(svg, img){width: 14px;height: 14px;object-fit: contain}.ui-fcc__n{position: absolute;right: -5px;bottom: -4px;display: grid;place-items: center;min-width: 13px;height: 13px;padding: 0 3px;border-radius: 7px;background: var(--ui-fcc-card);box-shadow: 0 0 0 0.5px var(--ui-fcc-line), 0 1px 2px rgba(0, 0, 0, 0.08);font-size: 8.5px;font-weight: 500;line-height: 13px;color: var(--ui-fcc-muted);font-variant-numeric: tabular-nums;transition: background-color 300ms ease, color 300ms ease}.ui-fcc__model[data-status="trying"] .ui-fcc__n{background: var(--ui-fcc-accent);color: var(--ui-fcc-card);box-shadow: none}.ui-fcc__model[data-status="failed"] .ui-fcc__n{background: var(--ui-fcc-fail);color: var(--ui-fcc-card);box-shadow: none}.ui-fcc__model[data-status="answered"] .ui-fcc__n{background: var(--ui-fcc-ok);color: var(--ui-fcc-card);box-shadow: none}.ui-fcc__who{display: grid;min-width: 0}.ui-fcc__top{display: flex;align-items: baseline;gap: 6px;min-width: 0}.ui-fcc__name{flex: 0 1 auto;min-width: 0;overflow: hidden;font-size: 12.5px;font-weight: 500;line-height: 17px;color: var(--ui-fcc-ink);white-space: nowrap;text-overflow: ellipsis;transition: opacity 400ms ease}.ui-fcc__provider{flex: 0 1000 auto;min-width: 0;overflow: hidden;font-size: 11px;line-height: 16px;color: var(--ui-fcc-faint);white-space: nowrap;text-overflow: ellipsis}.ui-fcc__status{min-width: 0;overflow: hidden;font-size: 11.5px;line-height: 16px;color: var(--ui-fcc-muted);white-space: nowrap;text-overflow: ellipsis;animation: ui-fcc-swap 300ms var(--ui-fcc-ease)}.ui-fcc__model[data-status="trying"] .ui-fcc__status{color: var(--ui-fcc-accent)}.ui-fcc__model[data-status="failed"] .ui-fcc__status{color: var(--ui-fcc-fail)}.ui-fcc__model[data-status="answered"] .ui-fcc__status{color: var(--ui-fcc-ok)}.ui-fcc__meta{display: grid;justify-items: end;font-size: 11.5px;line-height: 16px;color: var(--ui-fcc-muted);font-variant-numeric: tabular-nums;white-space: nowrap}.ui-fcc__meta > :first-child{line-height: 17px;color: var(--ui-fcc-ink)}.ui-fcc__model:is([data-status="waiting"], [data-status="skipped"]) .ui-fcc__meta > :first-child{color: var(--ui-fcc-faint)}.ui-fcc__blocks{grid-column: 2 / 4;display: flex;justify-content: space-between;gap: 2px;min-width: 0;overflow: hidden}.ui-fcc__blocks > i{flex: none;width: 5px;height: 5px;border-radius: 1.25px;background: var(--ui-fcc-fill);transition: background-color 220ms ease, opacity 220ms ease}.ui-fcc__model[data-status="trying"] .ui-fcc__blocks > i[data-on]{background: var(--ui-fcc-accent);opacity: 0.7}.ui-fcc__model[data-status="failed"] .ui-fcc__blocks > i[data-on]{background: var(--ui-fcc-fail-soft)}.ui-fcc__model[data-status="answered"] .ui-fcc__blocks > i[data-on]{background: var(--ui-fcc-ok-soft)}.ui-fcc__model:is([data-status="waiting"], [data-status="skipped"]) .ui-fcc__blocks > i{opacity: 0.55}.ui-fcc__blocks > i[data-head]{animation: ui-fcc-breathe 700ms ease-in-out infinite alternate}.ui-fcc__empty{display: grid;place-items: center;height: var(--ui-fcc-row);font-size: 12px;color: var(--ui-fcc-muted)}.ui-fcc__model[data-status="trying"] .ui-fcc__meta > span, .ui-fcc__summary[data-state="trying"] .ui-fcc__total{--ui-fcc-shine: var(--ui-fcc-ink);background: linear-gradient(100deg, var(--ui-fcc-shine) 0 40%, var(--ui-fcc-faint) 50%, var(--ui-fcc-shine) 60% 100%) 100% 0 / 300% 100% no-repeat;-webkit-background-clip: text;background-clip: text;color: transparent;animation: ui-fcc-shimmer 2600ms ease-in-out infinite}.ui-fcc__model[data-status="trying"] .ui-fcc__meta > span:last-child{--ui-fcc-shine: var(--ui-fcc-muted)}.ui-fcc__summary[data-state="trying"] .ui-fcc__total svg{color: var(--ui-fcc-faint)}.ui-fcc__hov{outline: none;cursor: default}.ui-fcc__hov:is(:hover, :focus-visible){z-index: 20}.ui-fcc__model.ui-fcc__hov:focus-visible, .ui-fcc__node.ui-fcc__hov:focus-visible{box-shadow: 0 0 0 2px var(--ui-fcc-focus), var(--ui-fcc-shadow)}.ui-fcc__pop{position: absolute;z-index: 30;display: grid;gap: 10px;width: 280px;padding: 12px;border-radius: 12px;background: var(--ui-fcc-card);box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 4px 12px -4px rgba(0, 0, 0, 0.12), 0 16px 32px -12px rgba(0, 0, 0, 0.16);text-align: left;opacity: 0;visibility: hidden;pointer-events: none;transition: opacity 160ms ease, transform 200ms var(--ui-fcc-ease), visibility 0s linear 200ms}.ui-fcc__pop[data-place="below"]{top: calc(100% + 8px);left: 50%;transform: translate(-50%, -4px)}.ui-fcc__pop[data-place="above"]{bottom: calc(100% + 8px);left: 50%;transform: translate(-50%, 4px)}.ui-fcc__pop[data-place="start"]{top: calc(100% + 8px);left: 0;transform: translateY(-4px)}.ui-fcc__pop[data-place="end"]{top: calc(100% + 8px);right: 0;transform: translateY(-4px)}.ui-fcc__hov:is(:hover, :focus-visible) > .ui-fcc__pop{opacity: 1;visibility: visible;transition: opacity 160ms ease 140ms, transform 220ms var(--ui-fcc-ease) 140ms, visibility 0s}.ui-fcc__hov:is(:hover, :focus-visible) > .ui-fcc__pop:is([data-place="below"], [data-place="above"]){transform: translate(-50%, 0)}.ui-fcc__hov:is(:hover, :focus-visible) > .ui-fcc__pop:is([data-place="start"], [data-place="end"]){transform: none}.ui-fcc__pop-head{display: flex;align-items: center;gap: 9px;min-width: 0}.ui-fcc__pop-logo{display: grid;flex: none;place-items: center;width: 28px;height: 28px;border-radius: 8px;background: var(--ui-fcc-card);box-shadow: var(--ui-fcc-shadow);color: var(--ui-fcc-text)}.ui-fcc__pop-logo > :is(svg, img){width: 16px;height: 16px;object-fit: contain}.ui-fcc__pop-who{display: grid;flex: 1;min-width: 0}.ui-fcc__pop-title{overflow: hidden;font-size: 12.5px;font-weight: 500;line-height: 17px;color: var(--ui-fcc-strong);white-space: nowrap;text-overflow: ellipsis}.ui-fcc__pop-sub{overflow: hidden;font-size: 11.5px;line-height: 16px;color: var(--ui-fcc-muted);white-space: nowrap;text-overflow: ellipsis}.ui-fcc__pop-badge{flex: none;height: 20px;padding: 0 7px;border-radius: 6px;background: var(--ui-fcc-fill);font-size: 11px;font-weight: 500;line-height: 20px;color: var(--ui-fcc-text);white-space: nowrap}.ui-fcc__pop-badge[data-tone="trying"]{background: var(--ui-fcc-accent-bg);color: var(--ui-fcc-accent)}.ui-fcc__pop-badge[data-tone="failed"]{background: var(--ui-fcc-fail-bg);color: var(--ui-fcc-fail)}.ui-fcc__pop-badge[data-tone="answered"]{background: var(--ui-fcc-ok-bg);color: var(--ui-fcc-ok)}.ui-fcc__pop-quote{display: block;padding: 8px 10px;border-radius: 8px;background: var(--ui-fcc-idle);font-size: 12px;line-height: 17px;color: var(--ui-fcc-text)}.ui-fcc__pop-quote > span{display: -webkit-box;overflow: hidden;-webkit-box-orient: vertical;-webkit-line-clamp: 3;overflow-wrap: anywhere}.ui-fcc__pop-rows{display: grid;gap: 5px;padding-top: 10px;border-top: 0.5px solid var(--ui-fcc-line)}.ui-fcc__pop-row{display: flex;align-items: baseline;gap: 12px;min-width: 0;font-size: 12px;line-height: 16px}.ui-fcc__pop-label{flex: none;color: var(--ui-fcc-muted)}.ui-fcc__pop-value{display: -webkit-box;flex: 1;min-width: 0;overflow: hidden;color: var(--ui-fcc-ink);text-align: right;overflow-wrap: anywhere;font-variant-numeric: tabular-nums;-webkit-box-orient: vertical;-webkit-line-clamp: 3}.ui-fcc__pop-err{color: var(--ui-fcc-fail)}@keyframes ui-fcc-swap{from{opacity: 0;transform: translateY(2px)}}@keyframes ui-fcc-shimmer{0%{background-position: 100% 0}55%, 100%{background-position: 0 0}}@keyframes ui-fcc-breathe{from{opacity: 0.4}to{opacity: 1}}@keyframes ui-fcc-draw{from{stroke-dashoffset: 1}to{stroke-dashoffset: 0}}@keyframes ui-fcc-fade{from{opacity: 0}}@container (max-width: 680px){.ui-fcc__provider{display: none}}@container (max-width: 520px){.ui-fcc__flow{grid-template-columns: 44px minmax(0, 1fr);padding: 16px 12px 16px 14px}.ui-fcc__node--from{grid-column: 1 / -1;justify-self: start;min-width: 150px;margin-bottom: 12px}.ui-fcc__links--wide, .ui-fcc__node--to{display: none}.ui-fcc__links--tree{display: block;align-self: start;margin-top: -12px}.ui-fcc__bar{flex-wrap: wrap;row-gap: 4px}.ui-fcc__title{flex-basis: 100%}.ui-fcc__pop{width: min(280px, calc(100cqw - 24px))}.ui-fcc__pop:is([data-place="below"], [data-place="above"]){left: auto;right: 0;transform: translateY(-4px)}.ui-fcc__hov:is(:hover, :focus-visible) > .ui-fcc__pop:is([data-place="below"], [data-place="above"]){transform: none}}@media (prefers-reduced-motion: reduce){.ui-fcc *, .ui-fcc *::before, .ui-fcc *::after{animation: none !important;transition: none !important}.ui-fcc__light{display: none}}:where([data-reduce="1"]) .ui-fcc *, :where([data-reduce="1"]) .ui-fcc *::before, :where([data-reduce="1"]) .ui-fcc *::after{animation: none !important;transition: none !important}:where([data-reduce="1"]) .ui-fcc__light{display: none}:where(.dark, [data-theme="dark"]) .ui-fcc{--ui-fcc-card: #232327;--ui-fcc-strong: #ffffff;--ui-fcc-ink: rgba(255, 255, 255, 0.9);--ui-fcc-text: rgba(255, 255, 255, 0.62);--ui-fcc-muted: rgba(255, 255, 255, 0.45);--ui-fcc-faint: rgba(255, 255, 255, 0.28);--ui-fcc-line: rgba(255, 255, 255, 0.08);--ui-fcc-link: rgba(255, 255, 255, 0.2);--ui-fcc-fill: rgba(255, 255, 255, 0.08);--ui-fcc-idle: #1f1f22;--ui-fcc-wait: #1f1f22;--ui-fcc-area: #19191b;--ui-fcc-grid: rgba(255, 255, 255, 0.06);--ui-fcc-accent: #70b8ff;--ui-fcc-accent-soft: rgba(112, 184, 255, 0.5);--ui-fcc-accent-bg: rgba(112, 184, 255, 0.1);--ui-fcc-ok: #3dd68c;--ui-fcc-ok-soft: rgba(61, 214, 140, 0.45);--ui-fcc-ok-bg: rgba(61, 214, 140, 0.1);--ui-fcc-fail: #ff977d;--ui-fcc-fail-soft: rgba(255, 151, 125, 0.5);--ui-fcc-fail-bg: rgba(255, 151, 125, 0.12);--ui-fcc-focus: rgba(91, 154, 255, 0.45);--ui-fcc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4)}:where(.dark, [data-theme="dark"]) .ui-fcc__pop{background: #2a2a2f;box-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 16px 32px -12px rgba(0, 0, 0, 0.6)}:where(.dark, [data-theme="dark"]) .ui-fcc__pop-logo{background: #333338}`;

const ClaudeLogo = () => (
  <svg viewBox="0 0 1200 1200" aria-hidden="true">
    <path
      fill="#D97757"
      d="M 233.959793 800.214905 L 468.644287 668.536987 L 472.590637 657.100647 L 468.644287 650.738403 L 457.208069 650.738403 L 417.986633 648.322144 L 283.892639 644.69812 L 167.597321 639.865845 L 54.926208 633.825623 L 26.577238 627.785339 L 3.3e-05 592.751709 L 2.73832 575.27533 L 26.577238 559.248352 L 60.724873 562.228149 L 136.187973 567.382629 L 249.422867 575.194763 L 331.570496 580.026978 L 453.261841 592.671082 L 472.590637 592.671082 L 475.328857 584.859009 L 468.724915 580.026978 L 463.570557 575.194763 L 346.389313 495.785217 L 219.543671 411.865906 L 153.100723 363.543762 L 117.181267 339.060425 L 99.060455 316.107361 L 91.248367 266.01355 L 123.865784 230.093994 L 167.677887 233.073853 L 178.872513 236.053772 L 223.248367 270.201477 L 318.040283 343.570496 L 441.825592 434.738342 L 459.946411 449.798706 L 467.194672 444.64447 L 468.080597 441.020203 L 459.946411 427.409485 L 392.617493 305.718323 L 320.778564 181.932983 L 288.80542 130.630859 L 280.348999 99.865845 C 277.369171 87.221436 275.194641 76.590698 275.194641 63.624268 L 312.322174 13.20813 L 332.8591 6.604126 L 382.389313 13.20813 L 403.248352 31.328979 L 434.013519 101.71814 L 483.865753 212.537048 L 561.181274 363.221497 L 583.812134 407.919434 L 595.892639 449.315491 L 600.40271 461.959839 L 608.214783 461.959839 L 608.214783 454.711609 L 614.577271 369.825623 L 626.335632 265.61084 L 637.771851 131.516846 L 641.718201 93.745117 L 660.402832 48.483276 L 697.530334 24.000122 L 726.52356 37.852417 L 750.362549 72 L 747.060486 94.067139 L 732.886047 186.201416 L 705.100708 330.52356 L 686.979919 427.167847 L 697.530334 427.167847 L 709.61084 415.087341 L 758.496704 350.174561 L 840.644348 247.490051 L 876.885925 206.738342 L 919.167847 161.71814 L 946.308838 140.29541 L 997.61084 140.29541 L 1035.38269 196.429626 L 1018.469849 254.416199 L 965.637634 321.422852 L 921.825562 378.201538 L 859.006714 462.765259 L 819.785278 530.41626 L 823.409424 535.812073 L 832.75177 534.92627 L 974.657776 504.724915 L 1051.328979 490.872559 L 1142.818848 475.167786 L 1184.214844 494.496582 L 1188.724854 514.147644 L 1172.456421 554.335693 L 1074.604126 578.496765 L 959.838989 601.449829 L 788.939636 641.879272 L 786.845764 643.409485 L 789.261841 646.389343 L 866.255127 653.637634 L 899.194702 655.409424 L 979.812134 655.409424 L 1129.932861 666.604187 L 1169.154419 692.537109 L 1192.671265 724.268677 L 1188.724854 748.429688 L 1128.322144 779.194641 L 1046.818848 759.865845 L 856.590759 714.604126 L 791.355774 698.335754 L 782.335693 698.335754 L 782.335693 703.731567 L 836.69812 756.885986 L 936.322205 846.845581 L 1061.073975 962.81897 L 1067.436279 991.490112 L 1051.409424 1014.120911 L 1034.496704 1011.704712 L 924.885986 929.234924 L 882.604126 892.107544 L 786.845764 811.48999 L 780.483276 811.48999 L 780.483276 819.946289 L 802.550415 852.241699 L 919.087341 1027.409424 L 925.127625 1081.127686 L 916.671204 1098.604126 L 886.469849 1109.154419 L 853.288696 1103.114136 L 785.073914 1007.355835 L 714.684631 899.516785 L 657.906067 802.872498 L 650.979858 806.81897 L 617.476624 1167.704834 L 601.771851 1186.147705 L 565.530212 1200 L 535.328857 1177.046997 L 519.302124 1139.919556 L 535.328857 1066.550537 L 554.657776 970.792053 L 570.362488 894.68457 L 584.536926 800.134277 L 592.993347 768.724976 L 592.429626 766.630859 L 585.503479 767.516968 L 514.22821 865.369263 L 405.825531 1011.865906 L 320.053711 1103.677979 L 299.516815 1111.812256 L 263.919525 1093.369263 L 267.221497 1060.429688 L 287.114136 1031.114136 L 405.825531 880.107361 L 477.422913 786.52356 L 523.651062 732.483276 L 523.328918 724.671265 L 520.590698 724.671265 L 205.288605 929.395935 L 149.154434 936.644409 L 124.993355 914.01355 L 127.973183 876.885986 L 139.409409 864.80542 L 234.201385 799.570435 L 233.879227 799.8927 Z"
    />
  </svg>
);

const OpenAILogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-fcc-strong, #000)" }}>
    <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" />
  </svg>
);

const GeminiLogo = () => {
  const id = `gm${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1C7DFF" />
          <stop offset="0.52" stopColor="#1C69FF" />
          <stop offset="1" stopColor="#B04DFF" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id})`}
        d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81"
      />
    </svg>
  );
};

const GrokLogo = () => (
  <svg viewBox="0 0 33.4 32" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-fcc-strong, #000)" }}>
    <path d="M12.8734 20.5407L23.9549 12.3506C24.4982 11.9491 25.2747 12.1057 25.5336 12.7294C26.896 16.0185 26.2873 19.9712 23.5766 22.6851C20.866 25.3989 17.0944 25.9941 13.6471 24.6386L9.88123 26.3843C15.2826 30.0806 21.8416 29.1665 25.9403 25.0601C29.1914 21.8051 30.1983 17.3683 29.2568 13.3673L29.2653 13.3758C27.9 7.49809 29.601 5.14871 33.0853 0.344576C33.1677 0.230667 33.2502 0.116757 33.3327 0L28.7476 4.59055V4.57631L12.8706 20.5436" />
    <path d="M10.5867 22.5312C6.70979 18.8234 7.37821 13.0852 10.6862 9.77618C13.1323 7.3271 17.14 6.32755 20.6385 7.79698L24.3959 6.05986C23.719 5.57005 22.8514 5.04322 21.8559 4.67301C17.3562 2.81914 11.969 3.7418 8.31115 7.40114C4.79271 10.9238 3.68626 16.3402 5.58628 20.9621C7.0056 24.4164 4.67893 26.8597 2.3352 29.3259C1.50465 30.2001 0.67126 31.0744 0 31.9999L10.5838 22.534" />
  </svg>
);

const AwsLogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-fcc-strong, #000)" }}>
    <path d="M6.763 10.036c0 .296.032.535.088.71.064.176.144.368.256.576.04.063.056.127.056.183 0 .08-.048.16-.152.24l-.503.335a.383.383 0 0 1-.208.072c-.08 0-.16-.04-.239-.112a2.47 2.47 0 0 1-.287-.375 6.18 6.18 0 0 1-.248-.471c-.622.734-1.405 1.101-2.347 1.101-.67 0-1.205-.191-1.596-.574-.391-.384-.59-.894-.59-1.533 0-.678.239-1.23.726-1.644.487-.415 1.133-.623 1.955-.623.272 0 .551.024.846.064.296.04.6.104.918.176v-.583c0-.607-.127-1.03-.375-1.277-.255-.248-.686-.367-1.3-.367-.28 0-.568.031-.863.103-.295.072-.583.16-.862.272a2.287 2.287 0 0 1-.28.104.488.488 0 0 1-.127.023c-.112 0-.168-.08-.168-.247v-.391c0-.128.016-.224.056-.28a.597.597 0 0 1 .224-.167c.279-.144.614-.264 1.005-.36a4.84 4.84 0 0 1 1.246-.151c.95 0 1.644.216 2.091.647.439.43.662 1.085.662 1.963v2.586zm-3.24 1.214c.263 0 .534-.048.822-.144.287-.096.543-.271.758-.51.128-.152.224-.32.272-.512.047-.191.08-.423.08-.694v-.335a6.66 6.66 0 0 0-.735-.136 6.02 6.02 0 0 0-.75-.048c-.535 0-.926.104-1.19.32-.263.215-.39.518-.39.917 0 .375.095.655.295.846.191.2.47.296.838.296zm6.41.862c-.144 0-.24-.024-.304-.08-.064-.048-.12-.16-.168-.311L7.586 5.55a1.398 1.398 0 0 1-.072-.32c0-.128.064-.2.191-.2h.783c.151 0 .255.025.31.08.065.048.113.16.16.312l1.342 5.284 1.245-5.284c.04-.16.088-.264.151-.312a.549.549 0 0 1 .32-.08h.638c.152 0 .256.025.32.08.063.048.12.16.151.312l1.261 5.348 1.381-5.348c.048-.16.104-.264.16-.312a.52.52 0 0 1 .311-.08h.743c.127 0 .2.065.2.2 0 .04-.009.08-.017.128a1.137 1.137 0 0 1-.056.2l-1.923 6.17c-.048.16-.104.263-.168.311a.51.51 0 0 1-.303.08h-.687c-.151 0-.255-.024-.32-.08-.063-.056-.119-.16-.15-.32l-1.238-5.148-1.23 5.14c-.04.16-.087.264-.15.32-.065.056-.177.08-.32.08zm10.256.215c-.415 0-.83-.048-1.229-.143-.399-.096-.71-.2-.918-.32-.128-.071-.215-.151-.247-.223a.563.563 0 0 1-.048-.224v-.407c0-.167.064-.247.183-.247.048 0 .096.008.144.024.048.016.12.048.2.08.271.12.566.215.878.279.319.064.63.096.95.096.502 0 .894-.088 1.165-.264a.86.86 0 0 0 .415-.758.777.777 0 0 0-.215-.559c-.144-.151-.416-.287-.807-.415l-1.157-.36c-.583-.183-1.014-.454-1.277-.813a1.902 1.902 0 0 1-.4-1.158c0-.335.073-.63.216-.886.144-.255.335-.479.575-.654.24-.184.51-.32.83-.415.32-.096.655-.136 1.006-.136.175 0 .359.008.535.032.183.024.35.056.518.088.16.04.312.08.455.127.144.048.256.096.336.144a.69.69 0 0 1 .24.2.43.43 0 0 1 .071.263v.375c0 .168-.064.256-.184.256a.83.83 0 0 1-.303-.096 3.652 3.652 0 0 0-1.532-.311c-.455 0-.815.071-1.062.223-.248.152-.375.383-.375.71 0 .224.08.416.24.567.159.152.454.304.877.44l1.134.358c.574.184.99.44 1.237.767.247.327.367.702.367 1.117 0 .343-.072.655-.207.926-.144.272-.336.511-.583.703-.248.2-.543.343-.886.447-.36.111-.734.167-1.142.167zM21.698 16.207c-2.626 1.94-6.442 2.969-9.722 2.969-4.598 0-8.74-1.7-11.87-4.526-.247-.223-.024-.527.272-.351 3.384 1.963 7.559 3.153 11.877 3.153 2.914 0 6.114-.607 9.06-1.852.439-.2.814.287.383.607zM22.792 14.961c-.336-.43-2.22-.207-3.074-.103-.255.032-.295-.192-.063-.36 1.5-1.053 3.967-.75 4.254-.399.287.36-.08 2.826-1.485 4.007-.215.184-.423.088-.327-.151.32-.79 1.03-2.57.695-2.994z" />
  </svg>
);

const AzureLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#F25022" d="M1 1h10.5v10.5H1z" />
    <path fill="#7FBA00" d="M12.5 1H23v10.5H12.5z" />
    <path fill="#00A4EF" d="M1 12.5h10.5V23H1z" />
    <path fill="#FFB900" d="M12.5 12.5H23V23H12.5z" />
  </svg>
);

const GoogleLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.81Z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.9l-3.87-3c-1.08.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.95H1.27v3.1A12 12 0 0 0 12 24Z" />
    <path fill="#FBBC05" d="M5.27 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
    <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.6 4.59 1.8l3.43-3.43A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.27 6.6l4 3.1C6.22 6.86 8.87 4.75 12 4.75Z" />
  </svg>
);

const HubSpotLogo = () => (
  <svg viewBox="0 0 24 24" fill="#FF7A59" aria-hidden="true">
    <path d="M18.164 7.93V5.084a2.198 2.198 0 001.267-1.978v-.067A2.2 2.2 0 0017.238.845h-.067a2.2 2.2 0 00-2.193 2.193v.067a2.196 2.196 0 001.252 1.973l.013.006v2.852a6.22 6.22 0 00-2.969 1.31l.012-.01-7.828-6.095A2.497 2.497 0 104.3 4.656l-.012.006 7.697 5.991a6.176 6.176 0 00-1.038 3.446c0 1.343.425 2.588 1.147 3.607l-.013-.02-2.342 2.343a1.968 1.968 0 00-.58-.095h-.002a2.033 2.033 0 102.033 2.033 1.978 1.978 0 00-.1-.595l.005.014 2.317-2.317a6.247 6.247 0 104.782-11.134l-.036-.005zm-.964 9.378a3.206 3.206 0 113.215-3.207v.002a3.206 3.206 0 01-3.207 3.207z" />
  </svg>
);

const SlackLogo = () => (
  <svg viewBox="0 0 49.883 49.877" fill="none" aria-hidden="true">
    <g transform="translate(0 0)">
      <path d="M18.3549 10.4784C15.4713 10.4784 13.1157 8.12279 13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V10.4784H18.3549Z" fill="#36C5F0" />
      <path d="M18.3575 13.12C21.2411 13.12 23.5967 15.4756 23.5967 18.3592C23.5967 21.2428 21.2411 23.5984 18.3575 23.5984H5.2392C2.35561 23.5984 0 21.2428 0 18.3592C0 15.4756 2.35561 13.12 5.2392 13.12H18.3575Z" fill="#36C5F0" />
    </g>
    <g transform="translate(26.28 0)">
      <path d="M13.1244 18.3592C13.1244 15.4756 15.48 13.12 18.3636 13.12C21.2472 13.12 23.6028 15.4756 23.6028 18.3592C23.6028 21.2428 21.2472 23.5984 18.3636 23.5984H13.1244V18.3592Z" fill="#2EB67D" />
      <path d="M10.4785 18.3575C10.4785 21.2411 8.12286 23.5967 5.23927 23.5967C2.35568 23.5967 7.4362e-05 21.2411 7.4362e-05 18.3575V5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0C8.12286 0 10.4785 2.35561 10.4785 5.2392V18.3575Z" fill="#2EB67D" />
    </g>
    <g transform="translate(0 26.28)">
      <path d="M10.4784 5.2392C10.4784 8.12279 8.12279 10.4784 5.2392 10.4784C2.35561 10.4784 0 8.12279 0 5.2392C0 2.35561 2.35561 0 5.2392 0H10.4784V5.2392Z" fill="#E01E5A" />
      <path d="M13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V18.3575C23.5941 21.2411 21.2385 23.5967 18.3549 23.5967C15.4713 23.5967 13.1157 21.2411 13.1157 18.3575V5.2392Z" fill="#E01E5A" />
    </g>
    <g transform="translate(26.28 26.28)">
      <path d="M5.23927 13.1157C8.12286 13.1157 10.4785 15.4713 10.4785 18.3549C10.4785 21.2385 8.12286 23.5941 5.23927 23.5941C2.35568 23.5941 7.4362e-05 21.2385 7.4362e-05 18.3549V13.1157H5.23927Z" fill="#ECB22E" />
      <path d="M5.23927 10.4784C2.35568 10.4784 7.4362e-05 8.12279 7.4362e-05 5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0H18.3576C21.2412 0 23.5968 2.35561 23.5968 5.2392C23.5968 8.12279 21.2412 10.4784 18.3576 10.4784H5.23927Z" fill="#ECB22E" />
    </g>
  </svg>
);

const LOOP_S = 13;
const TIMEOUT_MS = 5000;
const START_DELAY_S = 0.8;

const DEMO_MODELS: Array<{
  id: string;
  model: string;
  provider: string;
  providerLogo: ReactNode;
  region: string;
  price: string;
  after: FallbackDetail[];
  logo: ReactNode;
  end?: number;
  ends: "failed" | "answered";
  spend: number;
  reason?: string;
  note?: string;
}> = [
  {
    id: "opus",
    model: "Claude Opus 5.5",
    provider: "AWS Bedrock",
    providerLogo: <AwsLogo />,
    region: "us-east-1",
    price: "$5 / $25 per 1M",
    after: [{ label: "Code", value: "429 · Too many requests" }],
    logo: <ClaudeLogo />,
    end: 1.6,
    ends: "failed",
    spend: 0,
    reason: "Rate limited · 429",
  },
  {
    id: "gpt",
    model: "GPT-6",
    provider: "Azure OpenAI",
    providerLogo: <AzureLogo />,
    region: "Sweden Central",
    price: "$1.25 / $10 per 1M",
    after: [{ label: "Tokens", value: "1,284 in · 0 out" }],
    logo: <OpenAILogo />,
    end: 6.6,
    ends: "failed",
    spend: 0.0006,
    reason: "Timed out",
  },
  {
    id: "gemini",
    model: "Gemini 3.8 Pro",
    provider: "Google Vertex",
    providerLogo: <GoogleLogo />,
    region: "europe-west4",
    price: "$1.25 / $5 per 1M",
    after: [{ label: "Tokens", value: "1,284 in · 412 out" }],
    logo: <GeminiLogo />,
    end: 8.5,
    ends: "answered",
    spend: 0.0021,
    note: "412 tokens",
  },
  {
    id: "grok",
    model: "Grok 4",
    provider: "xAI",
    providerLogo: <GrokLogo />,
    region: "us-west",
    price: "$3 / $15 per 1M",
    after: [],
    logo: <GrokLogo />,
    ends: "answered",
    spend: 0,
  },
];

function DemoBody() {
  const [start, setStart] = useState(() => Date.now());
  const [now, setNow] = useState(start);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const n = Date.now();
      if ((n - start) / 1e3 > LOOP_S) setStart(n);
      setNow(n);
    }, 100);
    return () => window.clearInterval(timer);
  }, [start]);

  const elapsed = (now - start) / 1e3 - START_DELAY_S;
  let prevEnd = 0;
  let phase: "wait" | "go" | "skip" = elapsed < 0 ? "wait" : "go";

  const attempts: FallbackAttempt[] = DEMO_MODELS.map(({ end, ends, spend, price, after, ...rest }) => {
    const base = { ...rest, timeout: TIMEOUT_MS, details: [{ label: "Price", value: price }] };
    if (phase === "skip") return { ...base, status: "skipped" };
    if (phase === "wait") return { ...base, status: "waiting" };
    const started = prevEnd;
    if (end === undefined || elapsed < end) {
      phase = "wait";
      const pct = end === undefined ? 0 : Math.max(0, (elapsed - started) / (end - started));
      return {
        ...base,
        status: "trying",
        startedAt: start + (START_DELAY_S + started) * 1e3,
        cost: spend * pct,
      };
    }
    prevEnd = end;
    if (ends === "answered") phase = "skip";
    return {
      ...base,
      status: ends,
      duration: (end - started) * 1e3,
      cost: spend,
      details: [...after, ...base.details],
    };
  });

  return (
    <div className="fcc-demo">
      <FallbackChain
        title="Summarize support ticket"
        route="openrouter/auto"
        attempts={attempts}
        now={now}
        request={{
          name: "HubSpot · Ticket #4821",
          logo: <HubSpotLogo />,
          text: "Summarize this ticket for the on-call engineer: what broke, who's affected and what the customer already tried.",
          details: [
            { label: "Input", value: "1,284 tokens" },
            { label: "Order", value: "Cheapest first, 5s each" },
          ],
        }}
        response={{
          name: "Slack · #support-escalations",
          logo: <SlackLogo />,
          text: "Checkout fails for EU cards since 14:02 – about 40 merchants affected. The customer cleared caches and retried; the logs point to the new 3-D Secure step.",
          details: [{ label: "Output", value: "412 tokens" }],
        }}
      />
    </div>
  );
}

const STAGE_CSS_SITE = `.fcc-demo{grid-template-columns:minmax(0,740px);justify-content:center;width:100%;display:grid}html.stage body{min-height:680px}html.thumb .fcc-demo{zoom:.76}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-fallback-chain" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
export default Demo;
