// Approval Card, template 1: affectUI's Approval Card (clean style), ported one to one.
// An agent asks before it acts: risk, details and a preview, Approve (⌘↵) or Deny (Esc), an optional
// countdown that pauses while the card is hovered or focused, then a compact resolved row.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type ApprovalStatus = "pending" | "approved" | "denied";
export type ApprovalRisk = "low" | "medium" | "high";
export type ApprovalDetail = { label: string; value: ReactNode };
export type DenyReason = "user" | "timeout";

export type ApprovalCardProps = {
  title: string;
  description?: ReactNode;
  risk?: ApprovalRisk;
  icon?: ReactNode;
  details?: ApprovalDetail[];
  preview?: ReactNode;
  children?: ReactNode;
  status?: ApprovalStatus;
  defaultStatus?: ApprovalStatus;
  onApprove?: (info: { always: boolean }) => void | Promise<unknown>;
  onDeny?: (info: { reason: DenyReason }) => void;
  onEdit?: () => void;
  expiresIn?: number;
  onExpire?: () => void;
  allowAlways?: boolean;
  alwaysLabel?: string;
  approveLabel?: string;
  denyLabel?: string;
  editLabel?: string;
  shortcuts?: boolean;
  label?: ReactNode;
  actions?: "card" | "tray";
  className?: string;
};

const RISK = { low: "Low", medium: "Medium", high: "High" };

export function ApprovalCard({
  title,
  description,
  risk,
  icon,
  details,
  preview,
  children,
  status: controlled,
  defaultStatus = "pending",
  onApprove,
  onDeny,
  onEdit,
  expiresIn,
  onExpire,
  allowAlways = true,
  alwaysLabel = "Always allow this action",
  approveLabel = "Approve",
  denyLabel = "Deny",
  editLabel = "Edit",
  shortcuts = true,
  label,
  actions = "card",
  className,
}: ApprovalCardProps) {
  const id = useId();
  const [own, setOwn] = useState<ApprovalStatus>(defaultStatus);
  const status = controlled ?? own;
  const resolved = status !== "pending";
  const [always, setAlways] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState<DenyReason>("user");
  const [resolvedAt, setResolvedAt] = useState<number | null>(() => (resolved ? Date.now() : null));
  const [announce, setAnnounce] = useState("");
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [mod, setMod] = useState("⌘");
  const [prevStatus, setPrevStatus] = useState(status);
  const [leaving, setLeaving] = useState(false);
  const [entering, setEntering] = useState(false);
  // Status changed since last render: reset for a new request, or start the leave animation and announce it.
  if (prevStatus !== status) {
    setPrevStatus(status);
    if (status === "pending") {
      setLeaving(false);
      setEntering(true);
      setAlways(false);
      setBusy(false);
      setReason("user");
      setResolvedAt(null);
      setAnnounce("");
    } else {
      setLeaving(prevStatus === "pending");
      setEntering(false);
      setResolvedAt(Date.now());
      setAnnounce(`${status === "approved" ? "Approved" : reason === "timeout" ? "Expired" : "Denied"}: ${title}`);
    }
  }

  const rootRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const approveRef = useRef<HTMLButtonElement>(null);
  const rowFocused = useRef(false);

  useEffect(() => {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    const platform = nav.userAgentData?.platform ?? navigator.platform ?? "";
    if (!/mac|iphone|ipad|ipod/i.test(platform || navigator.userAgent)) setMod("Ctrl");
  }, []);

  const approve = async () => {
    if (resolved || busy) return;
    const result = onApprove?.({ always });
    if (result && typeof (result as Promise<unknown>).then === "function") {
      setBusy(true);
      try {
        await result;
      } catch {
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    if (controlled === undefined) setOwn("approved");
  };
  const deny = (why: DenyReason = "user") => {
    if (resolved || (busy && why === "user")) return;
    setReason(why);
    if (why === "timeout") onExpire?.();
    onDeny?.({ reason: why });
    if (controlled === undefined) setOwn("denied");
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (resolved || busy || e.defaultPrevented) return;
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      approve();
    } else if (e.key === "Escape") {
      e.preventDefault();
      deny("user");
    }
  };

  const total = expiresIn && expiresIn > 0 ? expiresIn * 1e3 : 0;
  const remaining = useRef(total);
  const [seconds, setSeconds] = useState(Math.ceil(total / 1e3));
  const expire = useRef(() => {});
  useLayoutEffect(() => {
    expire.current = () => deny("timeout");
  });
  useEffect(() => {
    if (status === "pending") {
      remaining.current = total;
      setSeconds(Math.ceil(total / 1e3));
    }
  }, [status, total]);
  const paused = hovered || focused || busy;
  useEffect(() => {
    if (!total || resolved || paused) return;
    let prev = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      remaining.current -= now - prev;
      prev = now;
      setSeconds(Math.max(0, Math.ceil(remaining.current / 1e3)));
      if (remaining.current <= 0) {
        expire.current();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [total, resolved, paused]);

  // Height morph between the pending card and the resolved row.
  const lastHeight = useRef(0);
  const morphing = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (!morphing.current) lastHeight.current = el.offsetHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (!mounted.current) {
      mounted.current = true;
      lastHeight.current = el.offsetHeight;
      return;
    }
    const active = document.activeElement;
    if (resolved && active && el.contains(active)) rowRef.current?.focus({ preventScroll: true });
    if (!resolved && rowFocused.current) approveRef.current?.focus({ preventScroll: true });
    rowFocused.current = false;
    const from = lastHeight.current;
    el.style.height = "";
    const to = el.offsetHeight;
    if (!from || from === to) return;
    morphing.current = true;
    el.style.height = `${from}px`;
    void el.offsetHeight;
    el.style.height = `${to}px`;
    const t = window.setTimeout(() => {
      el.style.height = "";
      morphing.current = false;
      lastHeight.current = el.offsetHeight;
    }, 560);
    return () => {
      window.clearTimeout(t);
      el.style.height = "";
      morphing.current = false;
    };
  }, [resolved]);

  // Re-render every 30s so "x min ago" stays fresh.
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!resolved) return;
    const t = window.setInterval(() => setNow((n) => n + 1), 3e4);
    return () => window.clearInterval(t);
  }, [resolved]);

  const titleId = `${id}-title`;
  const rowId = `${id}-row`;
  const descId = `${id}-desc`;
  const timerId = `${id}-timer`;
  const body = preview ?? children;
  const outcome = status === "approved" ? "Approved" : reason === "timeout" ? "Expired" : "Denied";
  const describedBy = [description ? descId : null, total && !resolved ? timerId : null].filter(Boolean).join(" ");

  const alwaysBox = allowAlways && (
    <label className="ui-apc__always">
      <span className="ui-apc__box">
        <input type="checkbox" checked={always} disabled={busy} onChange={(e) => setAlways(e.target.checked)} />
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M4 8.3 6.8 11 12 5.2" />
        </svg>
      </span>
      <span className="ui-apc__always-label">{alwaysLabel}</span>
    </label>
  );
  const foot = (
    <div className="ui-apc__foot">
      {actions === "card" && alwaysBox}
      {total > 0 && (
        <span className="ui-apc__expires" data-paused={paused || undefined} data-low={seconds <= 10 || undefined} aria-hidden="true">
          <svg viewBox="0 0 16 16">
            <circle cx="8" cy="8" r="6" />
            <path d="M8 5v3.2l2 1.3" />
          </svg>
          Expires in {clock(seconds)}
        </span>
      )}
      <div className="ui-apc__actions">
        {onEdit && (
          <button type="button" className="ui-apc__btn ui-apc__btn--ghost" aria-disabled={busy || undefined} onClick={() => !busy && onEdit()}>
            {editLabel}
          </button>
        )}
        <button type="button" className="ui-apc__btn ui-apc__btn--quiet ui-apc__deny" aria-keyshortcuts="Escape" aria-disabled={busy || undefined} onClick={() => deny("user")}>
          {denyLabel}
          {shortcuts && <kbd className="ui-apc__kbd" aria-hidden="true">Esc</kbd>}
        </button>
        <button
          ref={approveRef}
          type="button"
          className="ui-apc__btn ui-apc__btn--primary ui-apc__approve"
          aria-keyshortcuts="Meta+Enter Control+Enter"
          aria-disabled={busy || undefined}
          onClick={() => void approve()}
        >
          {approveLabel}
          {busy ? (
            <svg className="ui-apc__spinner" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="6" />
            </svg>
          ) : (
            shortcuts && <kbd className="ui-apc__kbd" aria-hidden="true">{mod === "⌘" ? "⌘↵" : "Ctrl ↵"}</kbd>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <div
      ref={rootRef}
      className={["ui-apc", className].filter(Boolean).join(" ")}
      role="group"
      aria-labelledby={resolved ? rowId : titleId}
      aria-describedby={describedBy || undefined}
      aria-busy={busy || undefined}
      data-status={status}
      data-busy={busy || undefined}
      data-label={label ? "" : undefined}
      data-actions={actions}
      onKeyDown={onKeyDown}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
    >
      <style href="ui-approval-card-clean" precedence="default">{CSS}</style>
      {label && (
        <div className="ui-apc__label" title={typeof label === "string" ? label : undefined}>
          {label}
        </div>
      )}
      {(!resolved || leaving) && (
        <div
          className="ui-apc__pending"
          data-leaving={leaving || undefined}
          data-entering={entering || undefined}
          inert={leaving}
          aria-hidden={leaving || undefined}
          onAnimationEnd={(e) => {
            if (e.target !== e.currentTarget) return;
            if (leaving) setLeaving(false);
            if (entering) setEntering(false);
          }}
        >
          <div className="ui-apc__card">
            <div className="ui-apc__head">
              <span className="ui-apc__icon" aria-hidden="true">
                {icon ?? (
                  <svg viewBox="0 0 24 24">
                    <path d="M12 3 5 5.8v5.4c0 4.3 2.9 8.2 7 9.8 4.1-1.6 7-5.5 7-9.8V5.8L12 3Z" />
                    <path d="m9.2 12.2 2 2 3.8-4" />
                  </svg>
                )}
              </span>
              <div className="ui-apc__titles">
                <h3 className="ui-apc__title" dir="auto" title={title} id={leaving ? undefined : titleId}>
                  {title}
                </h3>
                {description && (
                  <p className="ui-apc__desc" dir="auto" title={typeof description === "string" ? description : undefined} id={leaving ? undefined : descId}>
                    {description}
                  </p>
                )}
              </div>
              {risk && (
                <span className="ui-apc__risk" data-risk={risk}>
                  <span className="ui-apc__risk-dot" aria-hidden="true" />
                  {RISK[risk]}
                  <span className="ui-apc__risk-word"> risk</span>
                </span>
              )}
            </div>
            {(body || details?.length) && (
              <div className="ui-apc__preview">
                {body && <div className="ui-apc__custom">{body}</div>}
                {details?.length ? (
                  <dl className="ui-apc__details">
                    {details.map((d, i) => (
                      <div className="ui-apc__detail" key={d.label + i}>
                        <dt>{d.label}</dt>
                        <dd dir="auto">{d.value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </div>
            )}
            {actions === "tray" && alwaysBox}
            {actions === "card" && foot}
          </div>
          {actions === "tray" && foot}
          {total > 0 && (
            <span className="ui-apc__sr" id={leaving ? undefined : timerId}>
              {`Expires in ${spoken(seconds)} unless approved. The timer pauses while the card is hovered or focused.`}
            </span>
          )}
        </div>
      )}
      {resolved && (
        <div
          ref={rowRef}
          className="ui-apc__card ui-apc__resolved"
          tabIndex={-1}
          data-status={status}
          onFocus={() => (rowFocused.current = true)}
          onBlur={(e) => {
            if (e.relatedTarget || e.currentTarget.isConnected) rowFocused.current = false;
          }}
        >
          <span className="ui-apc__mark" aria-hidden="true">
            <svg viewBox="0 0 16 16">
              {status === "approved" ? <path d="M4.2 8.4 6.9 11 11.8 5.6" pathLength={1} /> : <path d="M5.2 5.2 10.8 10.8M10.8 5.2 5.2 10.8" pathLength={1} />}
            </svg>
          </span>
          <span className="ui-apc__row-title" dir="auto" title={title} id={rowId}>
            {title}
          </span>
          <span className="ui-apc__row-status">
            {outcome}
            {status === "approved" && always && <span className="ui-apc__row-extra">{" \xB7 Always"}</span>}
            {resolvedAt !== null && (
              <span className="ui-apc__row-time">
                {" \xB7 "}
                {ago(resolvedAt)}
              </span>
            )}
          </span>
        </div>
      )}
      <span className="ui-apc__sr" role="status" aria-live="polite">
        {announce}
      </span>
    </div>
  );
}

/** 0:42 or 1:02:03 */
function clock(s: number) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return s < 3600 ? `${Math.floor(s / 60)}:${pad(s % 60)}` : `${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
}

/** What a screen reader hears: "45 seconds", "3 minutes". */
function spoken(s: number) {
  const [n, unit] = s < 120 ? [s, "second"] : s < 7200 ? [Math.round(s / 60), "minute"] : [Math.round(s / 3600), "hour"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

function ago(at: number) {
  const s = Math.floor((Date.now() - at) / 1e3);
  return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : `${Math.floor(s / 86400)} d ago`;
}

const CSS = `.ui-apc{--ui-apc-tray: #f0f0f0;--ui-apc-bg: #ffffff;--ui-apc-ink: #171717;--ui-apc-text: #6b6b6b;--ui-apc-muted: #8a8a8a;--ui-apc-line: #ececec;--ui-apc-soft: #fafafa;--ui-apc-tile: #f4f4f4;--ui-apc-hover: #e4e4e5;--ui-apc-primary: #171717;--ui-apc-primary-hover: #2e2e2e;--ui-apc-primary-ink: #ffffff;--ui-apc-primary-kbd: rgba(255, 255, 255, 0.14);--ui-apc-primary-kbd-ink: rgba(255, 255, 255, 0.72);--ui-apc-kbd: rgba(0, 0, 0, 0.055);--ui-apc-box: #d4d4d4;--ui-apc-box-hover: #b5b5b5;--ui-apc-ring: rgba(23, 23, 23, 0.32);--ui-apc-timer-low: #b7791f;--ui-apc-low-bg: #f2f2f2;--ui-apc-low-ink: #6b6b6b;--ui-apc-med-bg: #fbf3e2;--ui-apc-med-ink: #8a5a00;--ui-apc-high-bg: #fdeceb;--ui-apc-high-ink: #b42318;--ui-apc-ok-bg: #e9f6ee;--ui-apc-ok-ink: #1a7f45;--ui-apc-no-bg: #f2f2f2;--ui-apc-no-ink: #6b6b6b;--ui-apc-ease: cubic-bezier(0.22, 1, 0.36, 1);position: relative;box-sizing: border-box;width: 100%;min-width: 0;overflow: hidden;container-type: inline-size;padding: 4px;border-radius: 20px;background: var(--ui-apc-tray);color: var(--ui-apc-text);font-family: "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 1.45;letter-spacing: -0.006em;text-align: left;-webkit-font-smoothing: antialiased;transition: height 520ms var(--ui-apc-ease)}.ui-apc *, .ui-apc *::before, .ui-apc *::after{box-sizing: border-box}.ui-apc__card{position: relative;border-radius: 16px;background: var(--ui-apc-bg);box-shadow: 0 0 0 1px var(--ui-apc-line), 0 1px 2px rgba(0, 0, 0, 0.04)}.ui-apc__pending > .ui-apc__card{padding: 16px}.ui-apc__pending[data-leaving]{position: absolute;top: 4px;left: 4px;right: 4px;pointer-events: none;animation: ui-apc-out 280ms var(--ui-apc-ease) both}.ui-apc__pending[data-entering]{animation: ui-apc-in 420ms var(--ui-apc-ease) 80ms both}.ui-apc[data-busy] .ui-apc__pending{pointer-events: none}.ui-apc__head{display: grid;grid-template-columns: auto minmax(0, 1fr) auto;align-items: start;gap: 12px}.ui-apc__icon{display: grid;place-items: center;width: 32px;height: 32px;border-radius: 9px;background: transparent;box-shadow: inset 0 0 0 1px var(--ui-apc-line);color: var(--ui-apc-ink)}.ui-apc__icon svg{width: 16px;height: 16px;fill: none;stroke: currentColor;stroke-width: 1.7;stroke-linecap: round;stroke-linejoin: round}.ui-apc__titles{min-width: 0;padding-top: 1px}.ui-apc__title{margin: 0;overflow: hidden;color: var(--ui-apc-ink);font-size: 14px;font-weight: 550;line-height: 20px;letter-spacing: -0.011em;text-align: start;white-space: nowrap;text-overflow: ellipsis}.ui-apc__desc{margin: 1px 0 0;overflow: hidden;font-size: 13px;line-height: 18px;text-align: start;white-space: nowrap;text-overflow: ellipsis}.ui-apc__risk{display: inline-flex;align-items: center;gap: 6px;height: 22px;margin-top: 1px;padding: 0 7px;border-radius: 6px;background: var(--ui-apc-low-bg);color: var(--ui-apc-low-ink);font-size: 12px;font-weight: 500;line-height: 1;white-space: nowrap}.ui-apc__risk-dot{display: none}.ui-apc__risk-word{white-space: pre}.ui-apc__risk[data-risk="medium"]{background: var(--ui-apc-med-bg);color: var(--ui-apc-med-ink)}.ui-apc__risk[data-risk="high"]{background: var(--ui-apc-high-bg);color: var(--ui-apc-high-ink)}.ui-apc__preview{display: grid;gap: 12px;max-height: 360px;overflow-y: auto;overscroll-behavior: contain;margin-top: 14px;padding-top: 14px;border-top: 1px solid var(--ui-apc-line)}.ui-apc__custom{min-width: 0}.ui-apc__custom + .ui-apc__details{padding-top: 2px}.ui-apc__details{display: grid;grid-template-columns: fit-content(40%) minmax(0, 1fr);gap: 6px 16px;margin: 0}.ui-apc__detail{display: contents}.ui-apc__detail dt{min-width: 0;color: var(--ui-apc-muted);overflow-wrap: anywhere}.ui-apc__detail dd{min-width: 0;margin: 0;overflow-x: auto;color: var(--ui-apc-ink);text-align: start;overflow-wrap: anywhere}.ui-apc__always{display: flex;width: fit-content;max-width: 100%;margin-top: 14px;align-items: flex-start;gap: 8px;min-width: 0;cursor: pointer;user-select: none}.ui-apc__always-label{min-width: 0;overflow-wrap: anywhere}.ui-apc__box{position: relative;display: grid;flex: none;margin-top: 1.5px;width: 16px;height: 16px}.ui-apc__box input{appearance: none;-webkit-appearance: none;width: 16px;height: 16px;margin: 0;border-radius: 5px;background: var(--ui-apc-bg);box-shadow: inset 0 0 0 1px var(--ui-apc-box);cursor: pointer;transition: background-color 160ms ease, box-shadow 160ms ease}.ui-apc__box input:hover{box-shadow: inset 0 0 0 1px var(--ui-apc-box-hover)}.ui-apc__box input:checked{background: var(--ui-apc-primary);box-shadow: inset 0 0 0 1px var(--ui-apc-primary)}.ui-apc__box input:focus-visible{outline: none;box-shadow: inset 0 0 0 1px var(--ui-apc-primary), 0 0 0 2px var(--ui-apc-bg), 0 0 0 4px var(--ui-apc-ring)}.ui-apc__box svg{position: absolute;inset: 0;width: 16px;height: 16px;fill: none;stroke: var(--ui-apc-primary-ink);stroke-width: 1.8;stroke-linecap: round;stroke-linejoin: round;opacity: 0;transform: scale(0.6);transition: opacity 160ms ease, transform 260ms var(--ui-apc-ease);pointer-events: none}.ui-apc__box input:checked + svg{opacity: 1;transform: none}.ui-apc__label{overflow: hidden;padding: 6px 8px 4px;color: var(--ui-apc-muted);font-size: 12.5px;line-height: 16px;white-space: nowrap;text-overflow: ellipsis}.ui-apc[data-label] .ui-apc__pending[data-leaving]{top: 30px}.ui-apc[data-actions="card"]{padding: 0;border-radius: 16px;background: transparent}.ui-apc[data-actions="card"] .ui-apc__card{box-shadow: inset 0 0 0 1px var(--ui-apc-line)}.ui-apc[data-actions="card"] .ui-apc__pending[data-leaving]{top: 0;left: 0;right: 0}.ui-apc[data-actions="card"][data-label] .ui-apc__pending[data-leaving]{top: 26px}.ui-apc[data-actions="card"] .ui-apc__label{padding-left: 2px}.ui-apc__card > .ui-apc__foot{min-height: 0;margin-top: 16px;padding: 14px 0 0;border-top: 1px solid var(--ui-apc-line)}.ui-apc__card > .ui-apc__foot .ui-apc__always{margin-top: 0}.ui-apc__foot{display: flex;flex-wrap: wrap;align-items: center;gap: 6px 12px;min-height: 44px;padding: 6px 2px 2px 10px}.ui-apc__expires{display: inline-flex;align-items: center;gap: 6px;min-width: 0;color: var(--ui-apc-muted);font-size: 12.5px;font-variant-numeric: tabular-nums;white-space: nowrap;transition: color 300ms ease}.ui-apc__expires svg{width: 14px;height: 14px;flex: none;fill: none;stroke: currentColor;stroke-width: 1.5;stroke-linecap: round;stroke-linejoin: round}.ui-apc__expires[data-low]{color: var(--ui-apc-timer-low)}.ui-apc__actions{display: flex;flex: 0 1 auto;flex-wrap: wrap;justify-content: flex-end;gap: 4px;min-width: 0;margin-left: auto}.ui-apc__btn{display: inline-flex;align-items: center;justify-content: center;gap: 8px;height: 34px;padding: 0 12px;border: 0;border-radius: 10px;font: inherit;font-size: 13px;font-weight: 500;line-height: 1;white-space: nowrap;cursor: pointer;-webkit-tap-highlight-color: transparent;transition: background-color 160ms ease, box-shadow 160ms ease, transform 160ms var(--ui-apc-ease), opacity 160ms ease}.ui-apc__btn:active, .ui-apc__btn[data-pressed]{transform: scale(0.97)}.ui-apc__btn:focus-visible{outline: none}.ui-apc__btn--primary{padding-right: 8px;background: var(--ui-apc-primary);color: var(--ui-apc-primary-ink);box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12)}.ui-apc__btn--primary:hover, .ui-apc__btn--primary[data-pressed]{background: var(--ui-apc-primary-hover)}.ui-apc__btn--primary:focus-visible{box-shadow: 0 0 0 2px var(--ui-apc-tray), 0 0 0 4px var(--ui-apc-ring)}.ui-apc__btn--quiet{padding-right: 8px;background: transparent;color: var(--ui-apc-ink)}.ui-apc__btn--quiet:hover, .ui-apc__btn--quiet[data-pressed]{background: var(--ui-apc-hover)}.ui-apc__btn--quiet:focus-visible{box-shadow: 0 0 0 2px var(--ui-apc-ring)}.ui-apc__btn--ghost{background: transparent;color: var(--ui-apc-text)}.ui-apc__btn--ghost:hover{background: var(--ui-apc-hover);color: var(--ui-apc-ink)}.ui-apc__btn--ghost:focus-visible{box-shadow: 0 0 0 2px var(--ui-apc-ring)}.ui-apc[data-busy] .ui-apc__btn:not(.ui-apc__approve), .ui-apc[data-busy] .ui-apc__always{opacity: 0.5}.ui-apc[data-busy] .ui-apc__approve{cursor: progress}.ui-apc__kbd{display: inline-grid;place-items: center;min-width: 20px;height: 20px;padding: 0 5px;border-radius: 6px;background: var(--ui-apc-kbd);color: var(--ui-apc-muted);font: inherit;font-size: 11px;font-weight: 500;line-height: 1}.ui-apc__btn--primary .ui-apc__kbd{background: var(--ui-apc-primary-kbd);color: var(--ui-apc-primary-kbd-ink)}.ui-apc__spinner{width: 20px;height: 14px;fill: none;stroke: currentColor;stroke-width: 1.8;stroke-linecap: round;stroke-dasharray: 26 38;transform-origin: 50% 50%;animation: ui-apc-spin 800ms linear infinite}.ui-apc__resolved{display: flex;align-items: center;gap: 10px;min-height: 48px;padding: 12px 14px;outline: none;animation: ui-apc-in 420ms var(--ui-apc-ease) 120ms both}.ui-apc__resolved:focus-visible{box-shadow: 0 0 0 1px var(--ui-apc-line), inset 0 0 0 2px var(--ui-apc-ring)}.ui-apc__mark{display: grid;flex: none;place-items: center;width: 22px;height: 22px;border-radius: 50%;background: var(--ui-apc-ok-bg);color: var(--ui-apc-ok-ink);animation: ui-apc-pop 460ms var(--ui-apc-ease) 140ms both}.ui-apc__resolved[data-status="denied"] .ui-apc__mark{background: var(--ui-apc-no-bg);color: var(--ui-apc-no-ink)}.ui-apc__mark svg{width: 14px;height: 14px;fill: none;stroke: currentColor;stroke-width: 1.9;stroke-linecap: round;stroke-linejoin: round}.ui-apc__mark path{stroke-dasharray: 1;stroke-dashoffset: 1;animation: ui-apc-draw 420ms var(--ui-apc-ease) 300ms forwards}.ui-apc__row-title{flex: 1 1 auto;min-width: 0;overflow: hidden;color: var(--ui-apc-ink);font-size: 13.5px;font-weight: 500;white-space: nowrap;text-overflow: ellipsis}.ui-apc__row-status{flex: none;color: var(--ui-apc-muted);white-space: nowrap}.ui-apc__sr{position: absolute;width: 1px;height: 1px;margin: -1px;padding: 0;overflow: hidden;clip: rect(0 0 0 0);white-space: nowrap;border: 0}@container (max-width: 400px){.ui-apc__actions{flex: 1 1 100%;margin-left: 0}.ui-apc__foot{padding-left: 2px}.ui-apc__expires{padding-left: 8px}.ui-apc__actions .ui-apc__btn{flex: 1 1 0;padding: 0 10px}.ui-apc__kbd{display: none}}@container (max-width: 340px){.ui-apc__pending > .ui-apc__card{padding: 14px}.ui-apc__head{gap: 10px}.ui-apc__risk-word{display: none}.ui-apc__row-time{display: none}.ui-apc__details{column-gap: 12px}}@media (hover: none){.ui-apc__kbd{display: none}}@keyframes ui-apc-out{to{opacity: 0;transform: translateY(-6px) scale(0.985);filter: blur(2px)}}@keyframes ui-apc-in{from{opacity: 0;transform: translateY(4px);filter: blur(2px)}to{opacity: 1;transform: none;filter: none}}@keyframes ui-apc-pop{from{opacity: 0;transform: scale(0.5)}to{opacity: 1;transform: none}}@keyframes ui-apc-draw{to{stroke-dashoffset: 0}}@keyframes ui-apc-spin{to{transform: rotate(360deg)}}@media (prefers-reduced-motion: reduce){.ui-apc, .ui-apc *, .ui-apc *::before, .ui-apc *::after{animation-duration: 1ms !important;animation-delay: 0ms !important;transition-duration: 1ms !important}.ui-apc__spinner{animation: ui-apc-spin 1.6s linear infinite !important}.ui-apc__mark path{stroke-dashoffset: 0}}:where([data-reduce="1"]) .ui-apc, :where([data-reduce="1"]) .ui-apc *, :where([data-reduce="1"]) .ui-apc *::before, :where([data-reduce="1"]) .ui-apc *::after{animation-duration: 1ms !important;animation-delay: 0ms !important;transition-duration: 1ms !important}:where([data-reduce="1"]) .ui-apc__spinner{animation: ui-apc-spin 1.6s linear infinite !important}:where([data-reduce="1"]) .ui-apc__mark path{stroke-dashoffset: 0}:where(.dark, [data-theme="dark"]) .ui-apc{--ui-apc-tray: #111113;--ui-apc-bg: #19191b;--ui-apc-ink: #ededed;--ui-apc-text: #a1a1a1;--ui-apc-muted: #8b8b92;--ui-apc-line: #2a2a2e;--ui-apc-soft: #1f1f22;--ui-apc-tile: #1f1f22;--ui-apc-hover: #222225;--ui-apc-primary: #ededed;--ui-apc-primary-hover: #ffffff;--ui-apc-primary-ink: #19191b;--ui-apc-primary-kbd: rgba(0, 0, 0, 0.08);--ui-apc-primary-kbd-ink: rgba(25, 25, 27, 0.6);--ui-apc-kbd: rgba(255, 255, 255, 0.07);--ui-apc-box: rgba(255, 255, 255, 0.2);--ui-apc-box-hover: rgba(255, 255, 255, 0.32);--ui-apc-ring: rgba(255, 255, 255, 0.4);--ui-apc-timer-low: #e0a84a;--ui-apc-low-bg: rgba(255, 255, 255, 0.07);--ui-apc-low-ink: #a1a1a1;--ui-apc-med-bg: rgba(232, 183, 92, 0.12);--ui-apc-med-ink: #e8b75c;--ui-apc-high-bg: rgba(240, 138, 128, 0.12);--ui-apc-high-ink: #f08a80;--ui-apc-ok-bg: rgba(92, 201, 138, 0.13);--ui-apc-ok-ink: #5cc98a;--ui-apc-no-bg: rgba(255, 255, 255, 0.07);--ui-apc-no-ink: #a1a1a1}`;

// The demo page's own stylesheet, minus the rules for the site's preview cards and stage.
const DEMO_CSS = `.ap-demo{grid-template-columns:minmax(0,420px);place-content:center;width:100%;font-family:Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:grid}.ap-demo__chat{gap:14px;min-width:0;display:grid}.ap-demo__agent{align-items:flex-start;gap:10px;min-width:0;display:flex}.ap-demo__bot{color:#fff;background:#171717;border-radius:50%;flex:none;place-items:center;width:26px;height:26px;margin-top:3px;display:grid}.ap-demo__bot svg{fill:currentColor;width:13px;height:13px}.ap-demo__msg{color:#171717;background:#f0f0f0;border-radius:6px 18px 18px;margin:0;padding:8px 13px;font-size:14px;line-height:1.45}.ap-demo__people{align-items:center;gap:10px;min-width:0;display:flex}.ap-demo__avatars{flex:none;display:flex}.ap-demo__avatar{color:#3d3d3d;letter-spacing:0;border-radius:50%;place-items:center;width:24px;height:24px;margin-left:-6px;font-size:10.5px;font-weight:600;display:grid;box-shadow:0 0 0 2px #fafafa}.ap-demo__avatar:first-child{margin-left:0}.ap-demo__avatar[data-i="0"]{background:#e9e4f7}.ap-demo__avatar[data-i="1"]{background:#e2eef7}.ap-demo__avatar[data-i="2"]{background:#f6e9dc}.ap-demo__avatar[data-i="3"]{background:#e2f1e8}.ap-demo__to{gap:6px;min-width:0;font-size:13px;display:flex}.ap-demo__names{color:#171717;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}.ap-demo__more{color:#8a8a8a;flex:none}.ap-demo__replay{color:#8a8a8a;font:inherit;cursor:pointer;background:0 0;border:0;border-radius:8px;justify-self:center;padding:4px 10px;font-size:12.5px}.ap-demo__replay:hover{color:#171717}.ap-demo__replay:focus-visible{outline-offset:2px;outline:2px solid #1717174d}:where(.dark,[data-theme=dark]) .ap-demo__bot{color:#161618;background:#ededed}:where(.dark,[data-theme=dark]) .ap-demo__msg{color:#ededed;background:#262628}:where(.dark,[data-theme=dark]) .ap-demo__avatar{color:#ededed;box-shadow:0 0 0 2px #1f1f22}:where(.dark,[data-theme=dark]) .ap-demo__avatar[data-i="0"]{background:#3a3550}:where(.dark,[data-theme=dark]) .ap-demo__avatar[data-i="1"]{background:#2c3f4f}:where(.dark,[data-theme=dark]) .ap-demo__avatar[data-i="2"]{background:#4a3a2c}:where(.dark,[data-theme=dark]) .ap-demo__avatar[data-i="3"]{background:#2c4636}:where(.dark,[data-theme=dark]) .ap-demo__names{color:#ededed}:where(.dark,[data-theme=dark]) .ap-demo__more,:where(.dark,[data-theme=dark]) .ap-demo__replay{color:#7c7c7c}:where(.dark,[data-theme=dark]) .ap-demo__replay:hover{color:#ededed}`;

const INITIALS = ["M", "J", "S", "A"];

function DemoBody() {
  const [status, setStatus] = useState<ApprovalStatus>("pending");
  const [touched, setTouched] = useState(false);
  const [hovered, setHovered] = useState(false);
  const chatRef = useRef<HTMLDivElement>(null);

  // Autoplay: press Approve after 3s, reset 3.2s after the outcome, until the visitor interacts.
  useEffect(() => {
    if (touched) return;
    const timers: number[] = [];
    if (status === "pending") {
      if (hovered) return;
      const button = () => chatRef.current?.querySelector(".ui-apc__approve");
      timers.push(window.setTimeout(() => button()?.setAttribute("data-pressed", ""), 2800));
      timers.push(
        window.setTimeout(() => {
          button()?.removeAttribute("data-pressed");
          (button() as HTMLButtonElement | null | undefined)?.click();
        }, 3e3),
      );
    } else timers.push(window.setTimeout(() => setStatus("pending"), 3200));
    return () => {
      timers.forEach(clearTimeout);
      chatRef.current?.querySelector(".ui-apc__approve")?.removeAttribute("data-pressed");
    };
  }, [status, touched, hovered]);

  const touch = () => setTouched(true);
  return (
    <div className="ap-demo">
      <style href="ui-approval-card-clean-demo" precedence="default">{DEMO_CSS}</style>
      <div ref={chatRef} className="ap-demo__chat" onPointerDown={touch} onKeyDown={touch} onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}>
        <div className="ap-demo__agent">
          <span className="ap-demo__bot" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7-5.6-1.9L10.1 9 12 3.5Z" />
            </svg>
          </span>
          <p className="ap-demo__msg">I drafted the October newsletter. Ready to send?</p>
        </div>
        <ApprovalCard
          title="Send campaign email"
          description={"October product update \xB7 Newsletter"}
          risk="medium"
          icon={
            <svg viewBox="0 0 24 24">
              <path d="M4 6.5h16v11H4z" />
              <path d="m4.5 7 7.5 6 7.5-6" />
            </svg>
          }
          status={status}
          onApprove={() => new Promise((r) => window.setTimeout(r, 700)).then(() => setStatus("approved"))}
          onDeny={() => setStatus("denied")}
          details={[
            { label: "Subject", value: "What's new in October" },
            { label: "Send", value: "Today, 9:00 AM" },
          ]}
        >
          <div className="ap-demo__people">
            <span className="ap-demo__avatars" aria-hidden="true">
              {INITIALS.map((c, i) => (
                <span key={c} className="ap-demo__avatar" data-i={i}>
                  {c}
                </span>
              ))}
            </span>
            <span className="ap-demo__to">
              <span className="ap-demo__names">Mia, Jonas, Sara, Alex</span>
              <span className="ap-demo__more">+38 more</span>
            </span>
          </div>
        </ApprovalCard>
        {touched && status !== "pending" && (
          <button type="button" className="ap-demo__replay" onClick={() => setStatus("pending")}>
            Replay
          </button>
        )}
      </div>
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .ap-demo{align-self:start;margin-top:64px}@media (width<=760px){.stage .ap-demo{margin-top:70px}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-approval-card" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
