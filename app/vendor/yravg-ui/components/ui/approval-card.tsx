// Approval card: an agent asks before it acts – risk badge, preview, Approve and Deny with shortcuts, a countdown that pauses while you look, and a smooth morph into the outcome.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-approval-card { width: 100%; max-width: 520px; font-family: var(--font); color: var(--ink); background: var(--surface);
  border: 1px solid var(--line); border-radius: 18px; overflow: hidden; outline: none; box-shadow: 0 24px 48px -32px rgba(0,0,0,.45);
  transition: border-color 400ms, box-shadow 400ms, border-radius 500ms cubic-bezier(.22,1,.36,1); animation: yr-approval-card-in 560ms cubic-bezier(.34,1.56,.64,1); }
@keyframes yr-approval-card-in { from { opacity: 0; transform: translateY(14px) scale(.97); } }
.yr-approval-card:focus-visible { box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 35%, transparent); }
.yr-approval-card[data-done] { border-radius: 14px; }
.yr-approval-card[data-done="approved"] { border-color: color-mix(in srgb, var(--ok) 55%, var(--line)); }
.yr-approval-card[data-done="denied"], .yr-approval-card[data-done="expired"] { border-color: color-mix(in srgb, var(--ink) 25%, var(--line)); }
.yr-approval-card__top { display: flex; align-items: center; gap: 12px; padding: 14px 16px; }
.yr-approval-card__av { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; font-size: 13px; font-weight: 700; flex: none;
  background: color-mix(in srgb, var(--accent) 18%, var(--surface)); transition: background 400ms, color 400ms; }
.yr-approval-card[data-done="approved"] .yr-approval-card__av { background: var(--ok); color: var(--surface); }
.yr-approval-card[data-done="denied"] .yr-approval-card__av, .yr-approval-card[data-done="expired"] .yr-approval-card__av { background: var(--ink-off); color: var(--surface); }
.yr-approval-card__av svg { animation: yr-approval-card-pop 460ms cubic-bezier(.34,1.56,.64,1); }
@keyframes yr-approval-card-pop { from { transform: scale(0) rotate(-30deg); } }
.yr-approval-card__ask { flex: 1; min-width: 0; }
.yr-approval-card__who { font-size: 12px; color: var(--ink-faint); }
.yr-approval-card__what { font-size: 15px; font-weight: 600; line-height: 1.3; }
.yr-approval-card__risk { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 650; padding: 3px 8px; border-radius: 99px; white-space: nowrap;
  color: var(--ink); background: color-mix(in srgb, var(--c) 20%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 50%, transparent); }
.yr-approval-card__risk svg { color: var(--c); }
.yr-approval-card__ring { position: relative; width: 38px; height: 38px; flex: none; }
.yr-approval-card__ring svg { transform: rotate(-90deg); }
.yr-approval-card__ring circle { fill: none; stroke-width: 3; }
.yr-approval-card__ring circle:first-child { stroke: var(--track); }
.yr-approval-card__ring circle:last-child { stroke: var(--accent); stroke-linecap: round; transition: stroke-dashoffset 120ms linear, stroke 300ms; }
.yr-approval-card__ring[data-paused] circle:last-child { stroke: var(--ink-faint); }
.yr-approval-card__ring[data-low] circle:last-child { stroke: var(--danger); }
.yr-approval-card__ring span { position: absolute; inset: 0; display: grid; place-items: center; font: 600 11px var(--mono); font-variant-numeric: tabular-nums; }
.yr-approval-card__fold { display: grid; grid-template-rows: 1fr; transition: grid-template-rows 520ms cubic-bezier(.22,1,.36,1), opacity 300ms; }
.yr-approval-card[data-done] .yr-approval-card__fold { grid-template-rows: 0fr; opacity: 0; }
.yr-approval-card__fold > div { overflow: hidden; }
.yr-approval-card__why { margin: 0 16px 10px; font-size: 13px; color: var(--ink-dim); line-height: 1.5; }
.yr-approval-card__preview { margin: 0 16px 12px; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
.yr-approval-card__ptitle { font-size: 11px; color: var(--ink-faint); text-transform: uppercase; letter-spacing: .06em; padding: 7px 12px;
  border-bottom: 1px solid var(--line); background: color-mix(in srgb, var(--ink) 3%, transparent); }
.yr-approval-card__lines { margin: 0; padding: 8px 0; font: 12px/1.6 var(--mono); color: var(--ink-dim); }
.yr-approval-card__line { padding: 0 12px; white-space: pre-wrap; }
.yr-approval-card__line[data-k="+"] { color: var(--ink); background: color-mix(in srgb, var(--ok) 12%, transparent); }
.yr-approval-card__line[data-k="-"] { color: var(--ink-dim); background: color-mix(in srgb, var(--danger) 10%, transparent); text-decoration: line-through; }
.yr-approval-card__acts { display: flex; align-items: center; gap: 8px; padding: 0 16px 14px; }
.yr-approval-card__hint { flex: 1; font-size: 11.5px; color: var(--ink-faint); }
.yr-approval-card__btn { font: inherit; font-size: 13px; font-weight: 550; display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 10px;
  border: 1px solid var(--line); background: transparent; color: var(--ink); cursor: pointer; transition: background 160ms, transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-approval-card__btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-approval-card__btn:active { transform: scale(.95); }
.yr-approval-card__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-approval-card__btn--go { background: var(--accent); border-color: var(--accent); color: var(--on-accent, #fff); }
.yr-approval-card__btn--go:hover { background: color-mix(in srgb, var(--accent) 85%, var(--ink)); }
.yr-approval-card kbd { font: 10.5px var(--mono); padding: 1px 5px; border-radius: 5px; border: 1px solid color-mix(in srgb, currentColor 35%, transparent); opacity: .8; }
.yr-approval-card__when { font: 11px var(--mono); color: var(--ink-faint); animation: yr-approval-card-fade 400ms 200ms both; }
@keyframes yr-approval-card-fade { from { opacity: 0; } }
.yr-approval-card.is-reduced, .yr-approval-card.is-reduced * { transition: none !important; animation: none !important; }
`;

export type ApprovalRequest = {
  agent: string;
  action: string;
  risk: "low" | "medium" | "high";
  why: string;
  preview: { title: string; /** Lines starting with "+ " or "- " are shown as additions and removals */ lines: string[] };
};
export type Decision = "approved" | "denied" | "expired";
export type ApprovalCardProps = { request: ApprovalRequest; /** Seconds before the request expires without acting */ seconds: number; onDecide: (d: Decision) => void };

const RISK = { low: ["Low risk", "var(--ok)"], medium: ["Medium risk", "var(--warn)"], high: ["High risk", "var(--danger)"] } as const;
const OUTCOME: Record<Decision, string> = { approved: "Approved, running now", denied: "Denied, nothing happened", expired: "Expired, nothing happened" };

export function ApprovalCard({ request: r, seconds, onDecide }: ApprovalCardProps) {
  useCss("approval-card", CSS);
  const reduced = useReducedMotion();
  const [left, setLeft] = useState(seconds * 1000);
  const [hold, setHold] = useState({ hover: false, focus: false });
  const [done, setDone] = useState<{ d: Decision; at: string } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const paused = hold.hover || hold.focus;

  const decide = (d: Decision) => {
    if (done) return;
    setDone({ d, at: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
    onDecide(d);
  };

  useEffect(() => {
    if (done || paused) return;
    let last = Date.now();
    const t = setInterval(() => {
      const n = Date.now();
      setLeft((l) => Math.max(0, l - (n - last)));
      last = n;
    }, 100);
    return () => clearInterval(t);
  }, [done, paused]);
  useEffect(() => { if (left === 0) decide("expired"); }, [left]);

  const key = (e: React.KeyboardEvent) => {
    if (done || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "a" || e.key === "A") decide("approved");
    if (e.key === "d" || e.key === "D" || e.key === "Escape") decide("denied");
  };

  const [label, color] = RISK[r.risk];
  const C = 2 * Math.PI * 16;
  return (
    <div ref={root} className={cx("yr-approval-card", reduced && "is-reduced")} data-done={done?.d} tabIndex={0} role="group"
      aria-label={`${r.agent} asks: ${r.action}. Press A to approve or D to deny.`} onKeyDown={key}
      onPointerEnter={() => setHold((h) => ({ ...h, hover: true }))} onPointerLeave={() => setHold((h) => ({ ...h, hover: false }))}
      onFocus={() => setHold((h) => ({ ...h, focus: true }))} onBlur={(e) => !root.current?.contains(e.relatedTarget) && setHold((h) => ({ ...h, focus: false }))}>
      <div className="yr-approval-card__top">
        <span className="yr-approval-card__av" aria-hidden="true">
          {done?.d === "approved" ? <svg width="16" height="16" viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            : done ? <svg width="14" height="14" viewBox="0 0 14 14"><path d="M3.5 3.5 10.5 10.5M10.5 3.5 3.5 10.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
            : r.agent[0]}
        </span>
        <div className="yr-approval-card__ask">
          <div className="yr-approval-card__who" aria-live="polite">{done ? `${OUTCOME[done.d]}` : `${r.agent} wants to`}</div>
          <div className="yr-approval-card__what">{r.action}</div>
        </div>
        {done ? <span className="yr-approval-card__when">{done.at}</span> : (
          <>
            <span className="yr-approval-card__risk" style={{ ["--c" as string]: color }}>
              <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1 11 10.5H1z" fill="currentColor" /></svg>{label}
            </span>
            <span className="yr-approval-card__ring" data-paused={paused || undefined} data-low={left < 6000 || undefined}
              role="timer" aria-label={paused ? "Countdown paused" : `Expires in ${Math.ceil(left / 1000)} seconds`}>
              <svg width="38" height="38" viewBox="0 0 38 38"><circle cx="19" cy="19" r="16" /><circle cx="19" cy="19" r="16" strokeDasharray={C} strokeDashoffset={C * (1 - left / (seconds * 1000))} /></svg>
              <span>{paused ? "II" : Math.ceil(left / 1000)}</span>
            </span>
          </>
        )}
      </div>
      <div className="yr-approval-card__fold" aria-hidden={!!done}>
        <div>
          <p className="yr-approval-card__why">{r.why}</p>
          <div className="yr-approval-card__preview">
            <div className="yr-approval-card__ptitle">{r.preview.title}</div>
            <div className="yr-approval-card__lines">
              {r.preview.lines.map((l, i) => {
                const k = l.startsWith("+ ") ? "+" : l.startsWith("- ") ? "-" : undefined;
                return <div key={i} className="yr-approval-card__line" data-k={k}>{l}</div>;
              })}
            </div>
          </div>
          <div className="yr-approval-card__acts">
            <span className="yr-approval-card__hint">{paused ? "Countdown paused while you look" : "Expires on its own if you do nothing"}</span>
            <button type="button" className="yr-approval-card__btn" tabIndex={done ? -1 : 0} onClick={() => decide("denied")}>Deny <kbd>D</kbd></button>
            <button type="button" className="yr-approval-card__btn yr-approval-card__btn--go" tabIndex={done ? -1 : 0} onClick={() => decide("approved")}>Approve <kbd>A</kbd></button>
          </div>
        </div>
      </div>
    </div>
  );
}

const REQUESTS: ApprovalRequest[] = [
  {
    agent: "Atlas", action: "Send payment reminders to 214 customers", risk: "medium",
    why: "These invoices are more than 14 days overdue. Reminders go out from billing@northwind.example and cannot be recalled.",
    preview: { title: "Email preview", lines: ["Subject: Invoice 8812 is overdue", "Hi Dana, a quick reminder that invoice 8812", "for 240 EUR was due on 30 October."] },
  },
  {
    agent: "Forge", action: "Raise the API rate limit for Contoso", risk: "high",
    why: "Contoso hit the limit 41 times in the last hour. The change applies to production right away.",
    preview: { title: "Config change", lines: ["tenant: contoso", "- requests_per_minute: 600", "+ requests_per_minute: 1200"] },
  },
  {
    agent: "Relay", action: "Archive 38 resolved support tickets", risk: "low",
    why: "All 38 were closed more than 30 days ago with no reply since. Archived tickets stay searchable.",
    preview: { title: "Tickets", lines: ["#4127 Login loop on mobile", "#4133 Export to CSV missing column", "… and 36 more"] },
  },
];

export function Demo() {
  const [i, setI] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  // After each decision the next request arrives, so the demo keeps cycling.
  return (
    <ApprovalCard key={i} request={REQUESTS[i % REQUESTS.length]} seconds={12}
      onDecide={() => { timer.current = setTimeout(() => setI((n) => n + 1), 3200); }} />
  );
}
