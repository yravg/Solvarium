// Permission request: an agent asks for one specific right – who, why and exactly what will happen – you allow it once, for an hour or always,
// and it folds into one grant line with the time left and Revoke.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-permission-request { width: 100%; max-width: 520px; font-family: var(--font); color: var(--ink); display: grid; gap: 12px; }
.yr-permission-request__fold { display: grid; grid-template-rows: 1fr; transition: grid-template-rows 520ms cubic-bezier(.22,1,.36,1), opacity 360ms, transform 520ms cubic-bezier(.22,1,.36,1); }
.yr-permission-request__fold[data-folded] { grid-template-rows: 0fr; opacity: 0; transform: translateY(24px) scale(.96); }
.yr-permission-request__fold > div { overflow: hidden; }
.yr-permission-request__card { background: var(--surface); border: 1px solid var(--line); border-radius: 18px; box-shadow: 0 24px 48px -32px rgba(0,0,0,.45);
  animation: yr-permission-request-in 560ms cubic-bezier(.34,1.56,.64,1); }
@keyframes yr-permission-request-in { from { opacity: 0; transform: translateY(-12px) scale(.97); } }
.yr-permission-request__top { display: flex; align-items: center; gap: 12px; padding: 16px 16px 10px; }
.yr-permission-request__av { position: relative; width: 38px; height: 38px; border-radius: 11px; display: grid; place-items: center; font-weight: 700; flex: none;
  background: color-mix(in srgb, var(--accent) 18%, var(--surface)); }
.yr-permission-request__av::after { content: ""; position: absolute; inset: -4px; border-radius: 14px; border: 1.5px solid var(--accent); opacity: 0;
  animation: yr-permission-request-ring 2s ease-out infinite; }
@keyframes yr-permission-request-ring { 0% { opacity: .7; transform: scale(.9); } 70%, 100% { opacity: 0; transform: scale(1.15); } }
.yr-permission-request__who { font-size: 12px; color: var(--ink-faint); }
.yr-permission-request__right { font-size: 15px; font-weight: 650; line-height: 1.3; }
.yr-permission-request__scope { display: inline-flex; align-items: center; gap: 6px; margin: 0 16px; padding: 5px 10px; border-radius: 9px; font: 12px var(--mono);
  background: color-mix(in srgb, var(--ink) 5%, transparent); border: 1px solid var(--line); max-width: calc(100% - 32px); box-sizing: border-box; }
.yr-permission-request__scope b { font-family: var(--font); font-size: 11px; padding: 1px 6px; border-radius: 5px; background: var(--accent); color: var(--on-accent, #fff); }
.yr-permission-request__scope span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.yr-permission-request__k { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-faint); margin: 14px 16px 4px; }
.yr-permission-request__why { margin: 0 16px; font-size: 13.5px; line-height: 1.5; color: var(--ink-dim); min-height: 3em; }
.yr-permission-request__caret { display: inline-block; width: 2px; height: 1em; margin-left: 1px; vertical-align: -2px; background: var(--accent); animation: yr-permission-request-blink 1s steps(1) infinite; }
@keyframes yr-permission-request-blink { 50% { opacity: 0; } }
.yr-permission-request__will { list-style: none; margin: 0 16px; padding: 0; display: grid; gap: 5px; }
.yr-permission-request__will li { display: flex; gap: 8px; font-size: 13px; animation: yr-permission-request-rise 420ms cubic-bezier(.22,1,.36,1) both; }
.yr-permission-request__will li::before { content: ""; width: 6px; height: 6px; margin-top: 7px; border-radius: 50%; flex: none; background: var(--accent); }
.yr-permission-request__will li[data-not]::before { background: var(--ink-off); }
.yr-permission-request__will li[data-not] { color: var(--ink-dim); }
@keyframes yr-permission-request-rise { from { opacity: 0; transform: translateY(6px); } }
.yr-permission-request__acts { display: flex; flex-wrap: wrap; gap: 8px; padding: 16px; }
.yr-permission-request__btn { font: inherit; font-size: 13px; font-weight: 550; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--line); background: transparent;
  color: var(--ink); cursor: pointer; transition: background 160ms, border-color 160ms, transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-permission-request__btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-permission-request__btn:active { transform: scale(.95); }
.yr-permission-request__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-permission-request__btn--go { background: var(--accent); border-color: var(--accent); color: var(--on-accent, #fff); }
.yr-permission-request__btn--go:hover { background: color-mix(in srgb, var(--accent) 85%, var(--ink)); }
.yr-permission-request__btn--deny { margin-left: auto; color: var(--ink-dim); border-color: transparent; }
.yr-permission-request__btn--deny:hover { color: var(--ink); background: color-mix(in srgb, var(--danger) 10%, transparent); }
.yr-permission-request__grant { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 12px; border-radius: 12px; border: 1px solid var(--line);
  background: var(--surface); font-size: 12.5px; animation: yr-permission-request-land 560ms cubic-bezier(.34,1.56,.64,1); }
@keyframes yr-permission-request-land { from { opacity: 0; transform: translateY(-22px) scaleY(.6); } }
.yr-permission-request__grant > span:nth-child(2) { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-permission-request__state { font: 11px var(--mono); color: var(--ink-dim); white-space: nowrap; font-variant-numeric: tabular-nums; }
.yr-permission-request__icon { width: 20px; height: 20px; border-radius: 6px; display: grid; place-items: center; flex: none; color: var(--surface); background: var(--ok); }
.yr-permission-request__grant[data-k="denied"] .yr-permission-request__icon, .yr-permission-request__grant[data-k="revoked"] .yr-permission-request__icon { background: var(--ink-off); }
.yr-permission-request__grant[data-k="revoked"] > span:nth-child(2) { color: var(--ink-faint); text-decoration: line-through; }
.yr-permission-request__left { position: relative; display: inline-block; width: 28px; height: 4px; margin-right: 6px; vertical-align: 1px; border-radius: 2px; background: var(--track); overflow: hidden; }
.yr-permission-request__left i { position: absolute; inset: 0 auto 0 0; background: var(--ok); transition: width 1s linear; }
.yr-permission-request__grant[data-k="once"] .yr-permission-request__icon { background: var(--ink-faint); }
.yr-permission-request__x { font: inherit; font-size: 11.5px; padding: 3px 8px; border-radius: 7px; border: 1px solid var(--line); background: transparent; color: var(--ink-dim); cursor: pointer; }
.yr-permission-request__x:hover { color: var(--ink); border-color: var(--danger); }
.yr-permission-request__x:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-permission-request.is-reduced *, .yr-permission-request.is-reduced *::after { transition: none !important; animation: none !important; }
`;

export type PermissionAsk = {
  agent: string;
  right: string;
  verb: string;
  resource: string;
  why: string;
  /** What the agent will do with it, and what it will not */
  will: string[];
  wont: string[];
};
export type PermissionChoice = "once" | "hour" | "always" | "denied";
export type PermissionRequestProps = {
  ask: PermissionAsk;
  onDecide: (c: PermissionChoice) => void;
  onRevoke?: () => void;
  /** Length of the "for an hour" grant in seconds */
  hourSeconds?: number;
};

const LABEL: Record<PermissionChoice, string> = { once: "Once, used", hour: "", always: "Always", denied: "Denied" };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function PermissionRequest({ ask, onDecide, onRevoke, hourSeconds = 3600 }: PermissionRequestProps) {
  useCss("permission-request", CSS);
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? ask.why.length : 0);
  const [folded, setFolded] = useState(false);
  const [grant, setGrant] = useState<{ c: PermissionChoice; until: number; revoked?: boolean } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const timer = useRef<ReturnType<typeof setTimeout>>();

  // Tick the time left while a timed grant is live.
  useEffect(() => {
    if (grant?.c !== "hour" || grant.revoked) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [grant]);

  useEffect(() => {
    if (reduced) { setShown(ask.why.length); return; }
    const t = setInterval(() => setShown((n) => (n >= ask.why.length ? (clearInterval(t), n) : n + 1)), 22);
    return () => clearInterval(t);
  }, [ask, reduced]);
  useEffect(() => () => clearTimeout(timer.current), []);

  // Fold first, then report, so the grant line lands as the card closes.
  const pick = (c: PermissionChoice) => {
    if (folded) return;
    setFolded(true);
    timer.current = setTimeout(() => { setNow(Date.now()); setGrant({ c, until: Date.now() + hourSeconds * 1000 }); onDecide(c); }, reduced ? 0 : 420);
  };

  if (grant) {
    const left = Math.max(0, Math.round((grant.until - now) / 1000));
    const k = grant.revoked ? "revoked" : grant.c === "hour" && !left ? "denied" : grant.c;
    return (
      <div className={cx("yr-permission-request", reduced && "is-reduced")}>
        <div className="yr-permission-request__grant" data-k={k} role="status">
          <span className="yr-permission-request__icon" aria-hidden="true">
            {k === "denied" || k === "revoked" ? <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2.5 2.5 7.5 7.5M7.5 2.5 2.5 7.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
              : <svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 5.5 4.2 7.5 8 3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          </span>
          <span><b>{ask.agent}</b> · {ask.verb} {ask.resource}</span>
          <span className="yr-permission-request__state">
            {grant.revoked ? "Revoked" : grant.c === "hour" ? (left ? <><span className="yr-permission-request__left" aria-hidden="true"><i style={{ width: `${(left / hourSeconds) * 100}%` }} /></span>{clock(left)} left</> : "Expired") : LABEL[grant.c]}
          </span>
          {!grant.revoked && (grant.c === "always" || (grant.c === "hour" && left > 0)) && (
            <button type="button" className="yr-permission-request__x" aria-label={`Revoke ${ask.agent}'s access to ${ask.resource}`}
              onClick={() => { setGrant({ ...grant, revoked: true }); onRevoke?.(); }}>Revoke</button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={cx("yr-permission-request", reduced && "is-reduced")}>
    <div className="yr-permission-request__fold" data-folded={folded || undefined}>
      <div>
        <section className="yr-permission-request__card" aria-label={`${ask.agent} asks to ${ask.right}`}>
          <div className="yr-permission-request__top">
            <span className="yr-permission-request__av" aria-hidden="true">{ask.agent[0]}</span>
            <div>
              <div className="yr-permission-request__who">{ask.agent} asks for one permission</div>
              <div className="yr-permission-request__right">{ask.right}</div>
            </div>
          </div>
          <div className="yr-permission-request__scope"><b>{ask.verb}</b><span>{ask.resource}</span></div>
          <div className="yr-permission-request__k">Why</div>
          <p className="yr-permission-request__why" aria-label={ask.why}>
            <span aria-hidden="true">{ask.why.slice(0, shown)}{shown < ask.why.length && <span className="yr-permission-request__caret" />}</span>
          </p>
          <div className="yr-permission-request__k">Exactly what happens</div>
          <ul className="yr-permission-request__will">
            {ask.will.map((w, i) => <li key={w} style={{ animationDelay: `${300 + i * 90}ms` }}>{w}</li>)}
            {ask.wont.map((w, i) => <li key={w} data-not="" style={{ animationDelay: `${300 + (ask.will.length + i) * 90}ms` }}>{w}</li>)}
          </ul>
          <div className="yr-permission-request__acts">
            <button type="button" className="yr-permission-request__btn yr-permission-request__btn--go" onClick={() => pick("once")}>Allow once</button>
            <button type="button" className="yr-permission-request__btn" onClick={() => pick("hour")}>For an hour</button>
            <button type="button" className="yr-permission-request__btn" onClick={() => pick("always")}>Always</button>
            <button type="button" className="yr-permission-request__btn yr-permission-request__btn--deny" onClick={() => pick("denied")}>Deny</button>
          </div>
        </section>
      </div>
    </div>
    </div>
  );
}

const ASKS: PermissionAsk[] = [
  {
    agent: "Atlas", right: "Save files to the Reports folder", verb: "write", resource: "Contoso Drive / Finance / Reports",
    why: "I finished the October revenue summary and need somewhere your team can find it.",
    will: ["Create one file: October revenue.pdf", "Share it with the Finance group only"], wont: ["Will not change or delete existing files"],
  },
  {
    agent: "Relay", right: "Read the support inbox", verb: "read", resource: "support@fabrikam.example",
    why: "Twelve customers asked about delivery dates today. I want to draft answers for you to check.",
    will: ["Read messages from the last 7 days", "Save drafts, never send them"], wont: ["Will not open attachments"],
  },
  {
    agent: "Forge", right: "Restart the staging server", verb: "run", resource: "tailspin-staging-02 · restart",
    why: "The nightly tests stalled because the staging server ran out of memory.",
    will: ["Restart one server, about 40 seconds of downtime", "Post the result in the release channel"], wont: ["Will not touch production"],
  },
];
// Button order in the card is once, hour, always, deny; the demo picks hour, then once, then always.
const AUTO = [1, 0, 2];

export function Demo() {
  useCss("permission-request", CSS);
  const reduced = useReducedMotion();
  const [ids, setIds] = useState([0]);
  const [touched, setTouched] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  // The next agent asks a moment after each decision; the newest request sits on top, older ones stay as grant lines.
  const decide = () => { timer.current = setTimeout(() => setIds((l) => [l[0] + 1, ...l].slice(0, 3)), 2200); };

  // Left alone, the demo answers each request itself once the reason has typed out.
  useEffect(() => {
    if (touched || reduced) return;
    const t = setTimeout(() => {
      box.current?.querySelectorAll<HTMLButtonElement>("button")[AUTO[ids[0] % 3]]?.click();
    }, 4600);
    return () => clearTimeout(t);
  }, [ids, touched, reduced]);

  return (
    <div ref={box} className={cx("yr-permission-request", reduced && "is-reduced")} onPointerDownCapture={() => setTouched(true)} onKeyDownCapture={() => setTouched(true)}>
      {ids.map((id) => <PermissionRequest key={id} ask={ASKS[id % ASKS.length]} onDecide={decide} />)}
    </div>
  );
}
