// Review center: a focused workspace for agent proposals – a queue sorted by risk, one item at a time with uncertain spans marked,
// Approve, Edit, Reject and Skip on single keys, a stamp as each one leaves and the next one rising in.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-review-center { width: 720px; max-width: 100%; height: 470px; box-sizing: border-box; display: grid; grid-template-columns: 220px 1fr; border-radius: 18px;
  border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-family: var(--font); overflow: hidden; outline: none; }
.yr-review-center__queue { border-right: 1px solid var(--line); display: flex; flex-direction: column; min-height: 0; background: color-mix(in srgb, var(--ink) 2%, transparent); }
.yr-review-center__qhead { display: flex; justify-content: space-between; align-items: baseline; padding: 14px 14px 8px; font-size: 12px; color: var(--ink-faint); }
.yr-review-center__qhead b { font-size: 13px; color: var(--ink); font-weight: 600; }
.yr-review-center__list { list-style: none; margin: 0; padding: 0 8px 8px; overflow-y: auto; display: grid; gap: 2px; align-content: start; }
.yr-review-center__item { all: unset; box-sizing: border-box; width: 100%; display: grid; grid-template-columns: auto 1fr; gap: 2px 9px; padding: 8px; border-radius: 10px; cursor: pointer;
  transition: background 200ms; animation: yr-review-center-arrive 500ms cubic-bezier(.22,1,.36,1) both; }
.yr-review-center__item:hover { background: var(--track); }
.yr-review-center__item[aria-current="true"] { background: var(--surface); box-shadow: 0 0 0 1px var(--line-strong), 0 6px 16px -10px rgba(0,0,0,.35); }
.yr-review-center__item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.yr-review-center__item[data-gone] { overflow: hidden; animation: yr-review-center-collapse 320ms cubic-bezier(.22,1,.36,1) both; pointer-events: none; }
.yr-review-center__mark { grid-row: span 2; width: 26px; height: 26px; border-radius: 8px; display: grid; place-items: center; color: var(--on-accent, #fff); font-size: 11px; font-weight: 700; }
.yr-review-center__title { font-size: 12px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-review-center__sub { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--ink-faint); }
.yr-review-center__skipped { font-size: 10px; color: var(--ink-faint); border: 1px dashed var(--line-strong); border-radius: 99px; padding: 0 5px; }
.yr-review-center__risk { white-space: nowrap; font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 99px; color: var(--c); background: color-mix(in srgb, var(--c) 15%, transparent); }
.yr-review-center__main { display: grid; grid-template-rows: 1fr auto; min-height: 0; position: relative; }
.yr-review-center__card { overflow-x: hidden; padding: 18px 20px; display: grid; gap: 12px; align-content: start; overflow-y: auto; min-height: 0; }
.yr-review-center__card[data-enter] { animation: yr-review-center-rise 520ms cubic-bezier(.22,1,.36,1) both; }
.yr-review-center__card[data-leave="approve"] { animation: yr-review-center-out-right 300ms 220ms cubic-bezier(.55,0,.75,.2) both; }
.yr-review-center__card[data-leave="reject"] { animation: yr-review-center-out-left 300ms 220ms cubic-bezier(.55,0,.75,.2) both; }
.yr-review-center__card[data-leave="skip"] { animation: yr-review-center-out-down 300ms 220ms cubic-bezier(.55,0,.75,.2) both; }
.yr-review-center__stamp { position: absolute; top: 34%; left: 50%; z-index: 4; pointer-events: none; padding: 6px 16px; border: 3px solid var(--c); border-radius: 10px; color: var(--c);
  background: color-mix(in srgb, var(--surface) 80%, transparent); font: 800 22px/1 var(--font); letter-spacing: .14em; text-transform: uppercase;
  transform: translate(-50%, -50%) rotate(-9deg); animation: yr-review-center-stamp 520ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-review-center__kicker { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--ink-dim); }
.yr-review-center__h { margin: 0; font-size: 17px; font-weight: 600; letter-spacing: -.01em; }
.yr-review-center__facts { display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px; color: var(--ink-faint); }
.yr-review-center__facts b { color: var(--ink-dim); font-weight: 500; }
.yr-review-center__body { font-size: 13px; line-height: 1.65; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--line); background: var(--canvas); white-space: pre-wrap; }
.yr-review-center__shaky { position: relative; background: color-mix(in srgb, var(--warn) 16%, transparent); color: inherit; border-radius: 3px; padding: 0 1px;
  text-decoration: underline wavy color-mix(in srgb, var(--warn) 85%, transparent); text-underline-offset: 3px; cursor: help; outline: none; transition: background 200ms; }
.yr-review-center__shaky:hover, .yr-review-center__shaky:focus-visible { background: color-mix(in srgb, var(--warn) 30%, transparent); }
.yr-review-center__shaky:focus-visible { box-shadow: 0 0 0 2px var(--accent); }
.yr-review-center__why { position: absolute; left: 0; bottom: calc(100% + 6px); z-index: 3; width: max-content; max-width: 230px; padding: 7px 9px; border-radius: 9px;
  background: var(--ink); color: var(--surface); font-size: 11px; line-height: 1.4; white-space: normal; pointer-events: none; opacity: 0; transform: translateY(4px);
  transition: opacity 160ms, transform 260ms cubic-bezier(.34,1.56,.64,1); }
.yr-review-center__shaky:hover .yr-review-center__why, .yr-review-center__shaky:focus .yr-review-center__why { opacity: 1; transform: none; }
.yr-review-center__note { font-size: 11px; color: var(--ink-faint); display: flex; align-items: center; gap: 6px; }
.yr-review-center__note i { width: 14px; height: 6px; border-bottom: 2px wavy var(--warn); display: inline-block; }
.yr-review-center__edit { width: 100%; box-sizing: border-box; min-height: 150px; resize: vertical; font: inherit; font-size: 13px; line-height: 1.6; padding: 12px 14px; border-radius: 12px;
  border: 1px solid var(--accent); background: var(--canvas); color: var(--ink); outline: none; box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent); }
.yr-review-center__actions { display: flex; align-items: center; gap: 8px; padding: 12px 20px; border-top: 1px solid var(--line); flex-wrap: wrap; }
.yr-review-center__btn { display: inline-flex; align-items: center; gap: 8px; font: inherit; font-size: 13px; font-weight: 500; padding: 7px 12px; border-radius: 10px; cursor: pointer;
  border: 1px solid var(--line); background: var(--surface); color: var(--ink); transition: transform 250ms cubic-bezier(.34,1.56,.64,1), background 160ms, border-color 160ms; }
.yr-review-center__btn:hover { border-color: var(--line-strong); }
.yr-review-center__btn:active:not(:disabled) { transform: scale(.95); }
.yr-review-center__btn:disabled { opacity: .4; cursor: default; }
.yr-review-center__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-review-center__btn--go { background: var(--ink); color: var(--surface); border-color: var(--ink); }
.yr-review-center__btn--go:hover { border-color: var(--ink); background: color-mix(in srgb, var(--ink) 85%, var(--surface)); }
.yr-review-center__btn--no:hover { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 50%, transparent); }
.yr-review-center__btn kbd { font-family: var(--mono); font-size: 10px; padding: 1px 5px; border-radius: 5px; border: 1px solid currentColor; opacity: .55; }
.yr-review-center__log { margin-left: auto; font-size: 12px; color: var(--ink-faint); display: flex; align-items: center; gap: 8px; }
.yr-review-center__link { all: unset; color: var(--accent); cursor: pointer; font-weight: 500; }
.yr-review-center__link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 3px; }
.yr-review-center__empty { display: grid; place-content: center; justify-items: center; gap: 10px; text-align: center; padding: 24px; animation: yr-review-center-in 500ms cubic-bezier(.22,1,.36,1) both; }
.yr-review-center__empty svg { width: 44px; height: 44px; fill: none; stroke: var(--ok); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.yr-review-center__empty path { stroke-dasharray: 40; animation: yr-review-center-tick 700ms 200ms cubic-bezier(.22,1,.36,1) both; }
.yr-review-center[data-reduced] * { animation: none; transition: none; }
@keyframes yr-review-center-arrive { from { opacity: 0; transform: translateY(-8px) scale(.98); } }
@keyframes yr-review-center-collapse { from { max-height: 64px; } to { opacity: 0; transform: translateX(-12px); max-height: 0; padding-block: 0; } }
@keyframes yr-review-center-in { from { opacity: 0; transform: translateY(10px); filter: blur(3px); } }
@keyframes yr-review-center-out-right { to { opacity: 0; transform: translateX(40px) rotate(1.5deg); } }
@keyframes yr-review-center-out-left { to { opacity: 0; transform: translateX(-40px) rotate(-1.5deg); } }
@keyframes yr-review-center-rise { from { opacity: 0; transform: translateY(36px) scale(.97); filter: blur(3px); } }
@keyframes yr-review-center-out-down { to { opacity: 0; transform: translateY(30px) scale(.97); } }
@keyframes yr-review-center-stamp { 0% { opacity: 0; transform: translate(-50%, -50%) rotate(-9deg) scale(1.9); } 60% { opacity: 1; } 100% { opacity: 1; transform: translate(-50%, -50%) rotate(-9deg) scale(1); } }
@keyframes yr-review-center-tick { from { stroke-dashoffset: 40; } }
@media (max-width: 560px) { .yr-review-center { grid-template-columns: 1fr; grid-template-rows: 150px 1fr; height: 600px; } .yr-review-center__queue { border-right: 0; border-bottom: 1px solid var(--line); } }
`;

export type Span = string | { text: string; why: string };
export type Proposal = { id: string; agent: string; color: string; kind: string; title: string; target: string; risk: number; body: Span[] };
type Verdict = "approve" | "reject";
type Decision = { item: Proposal; verdict: Verdict };
const STAMP = { approve: ["Approved", "var(--ok)"], reject: ["Rejected", "var(--danger)"], skip: ["Skipped", "var(--ink-dim)"] } as const;

export type ReviewCenterProps = {
  items: Proposal[];
  onDecide?: (id: string, verdict: Verdict, body: string) => void;
  /** Demo: decide on its own every few seconds (and start over when the queue clears) until someone interacts */
  autoplay?: boolean;
  className?: string;
};

const level = (risk: number) => (risk >= 70 ? { label: "High", c: "var(--danger)" } : risk >= 40 ? { label: "Medium", c: "var(--warn)" } : { label: "Low", c: "var(--ok)" });
const plain = (body: Span[]) => body.map((s) => (typeof s === "string" ? s : s.text)).join("");

export function ReviewCenter({ items, onDecide, autoplay, className }: ReviewCenterProps) {
  useCss("review-center", CSS);
  const reduced = useReducedMotion();
  const [edits, setEdits] = useState<Record<string, Span[]>>({});
  const [done, setDone] = useState<Decision[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<Verdict | "skip" | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]); // skipped ids go to the back of the queue, in skip order
  const [auto, setAuto] = useState(!!autoplay);
  const [editing, setEditing] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const decided = new Set(done.map((d) => d.item.id));
  const queue = items.filter((i) => !decided.has(i.id)).sort((a, b) => skipped.indexOf(a.id) - skipped.indexOf(b.id) || b.risk - a.risk);
  const current = queue.find((i) => i.id === currentId) ?? queue[0];
  const body = current ? edits[current.id] ?? current.body : [];
  const shaky = body.filter((s) => typeof s !== "string").length;
  // Hold on to the item on screen, so a riskier arrival joins the queue without swapping it away.
  useEffect(() => { if (current && current.id !== currentId) setCurrentId(current.id); }, [current, currentId]);

  const decide = (verdict: Verdict | "skip") => {
    if (!current || leaving) return;
    const finish = () => {
      if (verdict === "skip") setSkipped((s) => [...s.filter((id) => id !== current.id), current.id]);
      else { setDone((d) => [...d, { item: current, verdict }]); onDecide?.(current.id, verdict, plain(body)); }
      setLeaving(null);
      setCurrentId(null);
    };
    setEditing(null);
    if (reduced) finish();
    else { setLeaving(verdict); setTimeout(finish, 540); }
  };
  // Demo autopilot: approve, skip or reject the top item every few seconds; start over once the queue is clear.
  useEffect(() => {
    if (!auto || reduced || leaving || editing !== null) return;
    const t = setTimeout(() => {
      if (!current) { setDone([]); setSkipped([]); return; }
      const pick = (["approve", "skip", "approve", "reject"] as const)[(done.length + skipped.length) % 4];
      decide(pick === "skip" && queue.length < 2 ? "approve" : pick);
    }, current ? 2800 : 2400);
    return () => clearTimeout(t);
  });
  const undo = () => {
    const last = done[done.length - 1];
    if (!last) return;
    setDone(done.slice(0, -1));
    setCurrentId(last.item.id);
  };
  const step = (dir: 1 | -1) => {
    if (!current) return;
    const i = queue.indexOf(current);
    setCurrentId(queue[(i + dir + queue.length) % queue.length].id);
  };
  const saveEdit = () => {
    if (!current || editing === null) return;
    setEdits((e) => ({ ...e, [current.id]: [editing] })); // edited text is the reviewer's own, so its marks are cleared
    setEditing(null);
    root.current?.focus();
  };

  const onKey = (e: React.KeyboardEvent) => {
    setAuto(false);
    if (editing !== null || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "a") decide("approve");
    else if (k === "r") decide("reject");
    else if (k === "s" && queue.length > 1) decide("skip");
    else if (k === "e" && current) { e.preventDefault(); setEditing(plain(body)); }
    else if (k === "j" || k === "arrowdown") { e.preventDefault(); step(1); }
    else if (k === "k" || k === "arrowup") { e.preventDefault(); step(-1); }
    else if (k === "z" || k === "u") undo();
  };

  const approved = done.filter((d) => d.verdict === "approve").length;
  return (
    <div ref={root} className={cx("yr-review-center", className)} data-reduced={reduced ? "" : undefined} tabIndex={-1} onKeyDown={onKey}
      onPointerDown={() => setAuto(false)} aria-keyshortcuts="A E R S J K U">
      <aside className="yr-review-center__queue" aria-label="Review queue">
        <div className="yr-review-center__qhead"><b>Needs review</b><span>{queue.length} waiting, riskiest first</span></div>
        <ul className="yr-review-center__list">
          {queue.map((it) => {
            const lv = level(it.risk);
            return (
              <li key={it.id}>
                <button type="button" className="yr-review-center__item" aria-current={it === current} data-gone={it === current && leaving ? "" : undefined}
                  onClick={() => setCurrentId(it.id)}>
                  <span className="yr-review-center__mark" style={{ background: it.color }} aria-hidden="true">{it.agent[0]}</span>
                  <span className="yr-review-center__title">{it.title}</span>
                  <span className="yr-review-center__sub">
                    <span className="yr-review-center__risk" style={{ "--c": lv.c } as React.CSSProperties}>{lv.label} {it.risk}</span>{it.kind}
                    {skipped.includes(it.id) && <span className="yr-review-center__skipped">later</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
      <section className="yr-review-center__main" aria-label="Current proposal">
        {leaving && <span className="yr-review-center__stamp" aria-hidden="true" style={{ "--c": STAMP[leaving][1] } as React.CSSProperties}>{STAMP[leaving][0]}</span>}
        {current ? (
          <div key={current.id} className="yr-review-center__card" data-enter="" data-leave={leaving ?? undefined} aria-live="polite">
            <div className="yr-review-center__kicker">
              <span className="yr-review-center__mark" style={{ background: current.color, width: 22, height: 22, fontSize: 10 }} aria-hidden="true">{current.agent[0]}</span>
              {current.agent} wants to {current.kind.toLowerCase()}
              <span className="yr-review-center__risk" style={{ "--c": level(current.risk).c } as React.CSSProperties}>Risk {current.risk}</span>
            </div>
            <h3 className="yr-review-center__h">{current.title}</h3>
            <div className="yr-review-center__facts"><span>Goes to <b>{current.target}</b></span><span><b>{queue.indexOf(current) + 1}</b> of {queue.length}</span></div>
            {editing !== null ? (
              <textarea className="yr-review-center__edit" autoFocus value={editing} aria-label="Edit the proposal" onChange={(e) => setEditing(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") { e.preventDefault(); setEditing(null); root.current?.focus(); }
                  else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveEdit(); }
                }} />
            ) : (
              <div className="yr-review-center__body">
                {body.map((s, i) => typeof s === "string" ? s : (
                  <mark key={i} className="yr-review-center__shaky" tabIndex={0} aria-description={s.why}>
                    {s.text}<span className="yr-review-center__why" aria-hidden="true">{s.why}</span>
                  </mark>
                ))}
              </div>
            )}
            <div className="yr-review-center__note">
              {editing !== null ? "Ctrl+Enter saves, Escape cancels" : shaky ? <><i aria-hidden="true" />{shaky} shaky span{shaky > 1 ? "s" : ""}: hover or focus one to see why</> : edits[current.id] ? "Edited by you" : "Nothing flagged"}
            </div>
          </div>
        ) : (
          <div className="yr-review-center__empty">
            <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" opacity=".3" /><path d="M13 23l6 6 12-13" /></svg>
            <b style={{ fontSize: 15 }}>Queue clear</b>
            <span style={{ fontSize: 13, color: "var(--ink-dim)" }}>{approved} approved, {done.length - approved} rejected. New proposals land here.</span>
          </div>
        )}
        <div className="yr-review-center__actions">
          {editing !== null ? (
            <>
              <button type="button" className="yr-review-center__btn yr-review-center__btn--go" onClick={saveEdit}>Save edit</button>
              <button type="button" className="yr-review-center__btn" onClick={() => { setEditing(null); root.current?.focus(); }}>Cancel</button>
            </>
          ) : (
            <>
              <button type="button" className="yr-review-center__btn yr-review-center__btn--go" disabled={!current} onClick={() => decide("approve")} aria-keyshortcuts="A">Approve <kbd>A</kbd></button>
              <button type="button" className="yr-review-center__btn" disabled={!current} onClick={() => setEditing(plain(body))} aria-keyshortcuts="E">Edit <kbd>E</kbd></button>
              <button type="button" className="yr-review-center__btn yr-review-center__btn--no" disabled={!current} onClick={() => decide("reject")} aria-keyshortcuts="R">Reject <kbd>R</kbd></button>
              <button type="button" className="yr-review-center__btn" disabled={!current || queue.length < 2} onClick={() => decide("skip")} aria-keyshortcuts="S">Skip <kbd>S</kbd></button>
            </>
          )}
          <span className="yr-review-center__log" role="status">
            {done.length > 0 && <>{done[done.length - 1].verdict === "approve" ? "Approved" : "Rejected"} “{done[done.length - 1].item.title}”
              <button type="button" className="yr-review-center__link" onClick={undo} aria-keyshortcuts="U">Undo</button></>}
          </span>
        </div>
      </section>
    </div>
  );
}

const SAMPLE: Proposal[] = [
  { id: "p1", agent: "Atlas", color: "var(--accent)", kind: "Issue a refund", title: "Refund $1,240 to Contoso Health", target: "Billing", risk: 82, body: [
    "Contoso was charged twice for the October seat expansion. Refund ", { text: "$1,240", why: "The duplicate invoice shows $1,180. The extra $60 has no source." },
    " to the card on file and add a note that ", { text: "this was approved by their account manager", why: "No approval found in the thread or the CRM." }, "." ] },
  { id: "p2", agent: "Atlas", color: "var(--accent)", kind: "Send an email", title: "Renewal reply to Fabrikam Labs", target: "kenji@fabrikam.example", risk: 64, body: [
    "Hi Kenji,\n\nThanks for the quick turnaround. We can keep your current price for the renewal ", { text: "and add 50 seats at no cost", why: "Discount above the 10 percent limit for this tier." },
    ". The new term starts ", { text: "December 1", why: "Contract end date in the CRM is November 28." }, ".\n\nBest,\nMara" ] },
  { id: "p3", agent: "Scout", color: "color-mix(in srgb, var(--accent) 45%, var(--ink-dim))", kind: "Merge a change", title: "Raise API rate limit to 900/min", target: "gateway config", risk: 47, body: [
    "Raise the per-key limit from 600 to 900 requests a minute for the Northwind tenant. ", { text: "Load tests show no added latency", why: "The linked run used 400 requests a minute, not 900." }, "." ] },
  { id: "p4", agent: "Scout", color: "color-mix(in srgb, var(--accent) 45%, var(--ink-dim))", kind: "Post an update", title: "Status note for the Atlas Freight outage", target: "status page", risk: 38, body: [
    "Between 09:12 and 09:40 UTC some shipment lookups returned errors. ", { text: "No data was lost", why: "Write queue drain is not confirmed yet." }, ". The fix is live and we are watching it." ] },
  { id: "p5", agent: "Atlas", color: "var(--accent)", kind: "Update a record", title: "Mark Litware Media as churned", target: "CRM", risk: 22, body: ["Litware cancelled all seats on October 24 and did not reply to two follow-ups. Set the stage to churned and close the open renewal."] },
];
const LATER: Proposal[] = [
  { id: "p6", agent: "Scout", color: "color-mix(in srgb, var(--accent) 45%, var(--ink-dim))", kind: "Send an email", title: "Invite Adatum Bank to the beta", target: "ops@adatum.example", risk: 55, body: [
    "Hello Adatum team, the new reporting beta is open. ", { text: "Your plan includes it for free", why: "Beta is limited to the Enterprise plan; Adatum is on Team." }, ". Reply to join." ] },
  { id: "p7", agent: "Atlas", color: "var(--accent)", kind: "Schedule a call", title: "Book a review with Tailspin Air", target: "calendar", risk: 18, body: ["Book 30 minutes on Thursday at 15:00 with the Tailspin admins to walk through the new seat report."] },
];

export function Demo() {
  const reduced = useReducedMotion();
  const [items, setItems] = useState(SAMPLE);
  // New proposals keep arriving while the demo is open.
  useEffect(() => {
    if (reduced || items.length >= SAMPLE.length + LATER.length) return;
    const t = setTimeout(() => setItems((all) => [...all, LATER[all.length - SAMPLE.length]]), 6000);
    return () => clearTimeout(t);
  }, [items, reduced]);
  return <ReviewCenter items={items} autoplay />;
}
