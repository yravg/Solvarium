// Agent ledger: every change an agent made in your systems, before and after, each with an undo that first shows which later changes build on it, what would be undone too and what can't be taken back.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-agent-ledger { width: 100%; max-width: 640px; font-family: var(--font); color: var(--ink); background: var(--surface);
  border: 1px solid var(--line); border-radius: 18px; overflow: hidden; box-shadow: 0 24px 48px -32px rgba(0,0,0,.45); }
.yr-agent-ledger__head { display: flex; align-items: baseline; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--line); }
.yr-agent-ledger__title { font-size: 14px; font-weight: 600; flex: 1; }
.yr-agent-ledger__stat { font-size: 12px; color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-agent-ledger__list { list-style: none; margin: 0; padding: 0; max-height: 520px; overflow-y: auto; }
.yr-agent-ledger__row { position: relative; display: grid; grid-template-columns: 30px 1fr auto; gap: 12px; align-items: start; padding: 12px 16px;
  border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent); transition: background 260ms, opacity 260ms;
  animation: yr-agent-ledger-in 560ms cubic-bezier(.22,1,.36,1); }
.yr-agent-ledger__row:last-child { border-bottom: 0; }
@keyframes yr-agent-ledger-in { from { opacity: 0; transform: translateY(-12px); background: color-mix(in srgb, var(--accent) 10%, transparent); } }
.yr-agent-ledger__row::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: transparent; transition: background 260ms; }
.yr-agent-ledger__row[data-hl="self"] { background: color-mix(in srgb, var(--danger) 7%, transparent); }
.yr-agent-ledger__row[data-hl="self"]::before { background: var(--danger); }
.yr-agent-ledger__row[data-hl="dep"] { background: color-mix(in srgb, var(--warn) 9%, transparent); }
.yr-agent-ledger__row[data-hl="dep"]::before { background: var(--warn); }
.yr-agent-ledger__row[data-hl="stuck"] { background: color-mix(in srgb, var(--danger) 5%, transparent); }
.yr-agent-ledger__row[data-hl="stuck"]::before { background: repeating-linear-gradient(180deg, var(--danger) 0 4px, transparent 4px 7px); }
.yr-agent-ledger__row[data-off] { opacity: .62; }
.yr-agent-ledger__mark { width: 30px; height: 30px; border-radius: 8px; display: grid; place-items: center; font-size: 12px; font-weight: 700; color: var(--ink);
  background: color-mix(in srgb, var(--c) 22%, var(--surface)); }
.yr-agent-ledger__what { font-size: 13.5px; font-weight: 550; }
.yr-agent-ledger__what small { font-weight: 400; color: var(--ink-faint); font-size: 12px; margin-left: 6px; }
.yr-agent-ledger__diff { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 5px; font: 12px var(--mono); }
.yr-agent-ledger__old, .yr-agent-ledger__new { padding: 2px 6px; border-radius: 5px; transition: all 360ms cubic-bezier(.22,1,.36,1); }
.yr-agent-ledger__old { color: var(--ink-dim); background: color-mix(in srgb, var(--danger) 10%, transparent); text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--danger) 60%, transparent); }
.yr-agent-ledger__new { color: var(--ink); background: color-mix(in srgb, var(--ok) 14%, transparent); }
.yr-agent-ledger__row[data-off] .yr-agent-ledger__old { text-decoration: none; color: var(--ink); background: color-mix(in srgb, var(--ok) 14%, transparent); }
.yr-agent-ledger__row[data-off] .yr-agent-ledger__new { text-decoration: line-through; color: var(--ink-faint); background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-agent-ledger__arrow { color: var(--ink-faint); }
.yr-agent-ledger__note { font-size: 12px; margin-top: 6px; color: var(--ink-dim); animation: yr-agent-ledger-fade 260ms ease; }
.yr-agent-ledger__note b { color: var(--ink); font-weight: 600; }
@keyframes yr-agent-ledger-fade { from { opacity: 0; transform: translateY(-3px); } }
.yr-agent-ledger__side { display: grid; justify-items: end; gap: 6px; }
.yr-agent-ledger__time { font: 11px var(--mono); color: var(--ink-faint); white-space: nowrap; }
.yr-agent-ledger__btn { font: inherit; font-size: 12px; padding: 4px 10px; border-radius: 8px; border: 1px solid var(--line); background: transparent;
  color: var(--ink); cursor: pointer; transition: background 160ms, border-color 160ms, transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-ledger__btn:hover { background: color-mix(in srgb, var(--danger) 10%, transparent); border-color: var(--danger); }
.yr-agent-ledger__btn[data-redo]:hover { background: color-mix(in srgb, var(--ok) 12%, transparent); border-color: var(--ok); }
.yr-agent-ledger__btn:active { transform: scale(.95); }
.yr-agent-ledger__btn:disabled { opacity: .45; cursor: not-allowed; background: transparent; border-color: var(--line); }
.yr-agent-ledger__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-agent-ledger__tag { font-size: 10.5px; font-weight: 600; padding: 1px 7px; border-radius: 99px; color: var(--ink); background: color-mix(in srgb, var(--warn) 22%, transparent); }
.yr-agent-ledger__tag--no { background: color-mix(in srgb, var(--danger) 18%, transparent); display: inline-flex; align-items: center; gap: 4px; }
.yr-agent-ledger__what .yr-agent-ledger__tag { margin-left: 8px; vertical-align: 1px; }
.yr-agent-ledger__note--no { color: var(--danger); }
.yr-agent-ledger__note--no b { color: var(--danger); }
.yr-agent-ledger.is-reduced *, .yr-agent-ledger__tag--no { background: color-mix(in srgb, var(--danger) 18%, transparent); display: inline-flex; align-items: center; gap: 4px; }
.yr-agent-ledger__what .yr-agent-ledger__tag { margin-left: 8px; vertical-align: 1px; }
.yr-agent-ledger__note--no { color: var(--danger); }
.yr-agent-ledger__note--no b { color: var(--danger); }
.yr-agent-ledger.is-reduced *::before { transition: none !important; animation: none !important; }
`;

export type LedgerChange = {
  id: string;
  system: { name: string; color: string };
  what: string;
  before: string;
  after: string;
  at: number;
  /** Ids of earlier changes this one relies on */
  buildsOn: string[];
  undone?: boolean;
  /** Cannot be reverted, such as a sent email; undo leaves it in place */
  final?: boolean;
};
export type AgentLedgerProps = {
  agent: string;
  changes: LedgerChange[];
  onUndo: (ids: string[]) => void;
  onRedo: (id: string) => void;
  /** Change whose undo preview shows without hover, for walkthroughs */
  preview?: string | null;
};

const ago = (now: number, t: number) => {
  const s = Math.max(1, Math.round((now - t) / 1000));
  return s < 60 ? `${s}s ago` : `${Math.floor(s / 60)}m ago`;
};

/** The change plus everything that builds on it, directly or through other changes. */
export function dependents(changes: LedgerChange[], id: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length; i++)
    for (const c of changes) if (!c.undone && c.buildsOn.includes(out[i]) && !out.includes(c.id)) out.push(c.id);
  return out;
}

export function AgentLedger({ agent, changes, onUndo, onRedo, preview }: AgentLedgerProps) {
  useCss("agent-ledger", CSS);
  const reduced = useReducedMotion();
  const [hover, setHover] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const focus = hover ?? preview ?? null;
  const chain = focus && changes.some((c) => c.id === focus && !c.undone && !c.final) ? dependents(changes, focus) : [];
  const isFinal = (id: string) => !!changes.find((c) => c.id === id)?.final;
  const undoable = (id: string) => dependents(changes, id).filter((x) => !isFinal(x));
  const name = (id: string) => changes.find((c) => c.id === id)?.what ?? "";
  const live = changes.filter((c) => !c.undone).length;

  return (
    <div className={cx("yr-agent-ledger", reduced && "is-reduced")}>
      <div className="yr-agent-ledger__head">
        <span className="yr-agent-ledger__title">What {agent} changed</span>
        <span className="yr-agent-ledger__stat">{live} live · {changes.length - live} undone</span>
      </div>
      <ol className="yr-agent-ledger__list" aria-label={`Changes made by ${agent}, newest first`}>
        {changes.map((c) => {
          const hl = chain[0] === c.id ? "self" : chain.includes(c.id) ? (c.final ? "stuck" : "dep") : undefined;
          const blocked = c.undone && c.buildsOn.some((p) => changes.find((x) => x.id === p)?.undone);
          const later = chain[0] === c.id ? chain.slice(1).filter((x) => !isFinal(x)) : [];
          const stuck = chain[0] === c.id ? chain.filter(isFinal) : [];
          const show = () => !c.undone && setHover(c.id);
          const n = c.undone || c.final ? 0 : undoable(c.id).length;
          return (
            <li key={c.id} className="yr-agent-ledger__row" data-hl={hl} data-off={c.undone || undefined}>
              <span className="yr-agent-ledger__mark" style={{ ["--c" as string]: c.system.color }} title={c.system.name} aria-hidden="true">{c.system.name[0]}</span>
              <div style={{ minWidth: 0 }}>
                <div className="yr-agent-ledger__what">{c.what}<small>{c.system.name}</small>
                  {c.final && <span className="yr-agent-ledger__tag yr-agent-ledger__tag--no">
                    <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><rect x="1.5" y="4.5" width="7" height="5" rx="1" fill="currentColor" /><path d="M3 4.5V3a2 2 0 014 0v1.5" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
                    Can't be undone</span>}
                </div>
                <div className="yr-agent-ledger__diff">
                  <span className="yr-agent-ledger__old" aria-label={`Before: ${c.before}`}>{c.before}</span>
                  <span className="yr-agent-ledger__arrow" aria-hidden="true">→</span>
                  <span className="yr-agent-ledger__new" aria-label={`After: ${c.after}`}>{c.after}</span>
                </div>
                {hl === "dep" && <div className="yr-agent-ledger__note"><span className="yr-agent-ledger__tag">Builds on {name(chain[0])}, undone too</span></div>}
                {hl === "stuck" && <div className="yr-agent-ledger__note"><span className="yr-agent-ledger__tag yr-agent-ledger__tag--no">Builds on {name(chain[0])}, stays as it is</span></div>}
                {(later.length > 0 || stuck.length > 0) && (
                  <div id={`yr-agent-ledger-${c.id}`}>
                    {later.length > 0 && <div className="yr-agent-ledger__note">Undo also reverts {later.length} later {later.length === 1 ? "change" : "changes"}: <b>{later.map(name).join(", ")}</b></div>}
                    {stuck.length > 0 && <div className="yr-agent-ledger__note yr-agent-ledger__note--no">Can't be taken back: <b>{stuck.map(name).join(", ")}</b></div>}
                  </div>
                )}
              </div>
              <div className="yr-agent-ledger__side">
                <span className="yr-agent-ledger__time">{ago(now, c.at)}</span>
                {c.undone ? (
                  <button type="button" className="yr-agent-ledger__btn" data-redo="" disabled={blocked}
                    title={blocked ? "Redo the change it builds on first" : undefined} onClick={() => onRedo(c.id)}>Redo</button>
                ) : c.final ? (
                  <button type="button" className="yr-agent-ledger__btn" disabled aria-label={`Undo ${c.what}: can't be undone`}>Undo</button>
                ) : (
                  <button type="button" className="yr-agent-ledger__btn" aria-describedby={later.length || stuck.length ? `yr-agent-ledger-${c.id}` : undefined}
                    aria-label={`Undo ${c.what}${n > 1 ? ` and ${n - 1} later ${n === 2 ? "change" : "changes"}` : ""}`}
                    onPointerEnter={show} onPointerLeave={() => setHover(null)} onFocus={show} onBlur={() => setHover(null)}
                    onClick={() => { onUndo(undoable(c.id)); setHover(null); }}>
                    Undo{n > 1 ? ` ${n}` : ""}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const CRM = { name: "CRM", color: "var(--accent)" };
const BILL = { name: "Billing", color: "var(--ok)" };
const DOCS = { name: "Docs", color: "var(--warn)" };
const MAIL = { name: "Mail", color: "var(--danger)" };
// Each entry may build on the entry `back` steps earlier in the feed.
const FEED: (Omit<LedgerChange, "id" | "at" | "buildsOn"> & { back?: number })[] = [
  { system: CRM, what: "Contoso deal stage", before: "Proposal", after: "Negotiation" },
  { system: BILL, what: "Contoso quote", before: "12 seats", after: "18 seats", back: 1 },
  { system: MAIL, what: "Quote sent to Contoso", before: "Draft", after: "Sent", back: 1, final: true },
  { system: DOCS, what: "Renewal tracker row 14", before: "Open", after: "In review" },
  { system: CRM, what: "Fabrikam owner", before: "Dana Ruiz", after: "Atlas queue" },
  { system: MAIL, what: "Hand-over note to Dana", before: "None", after: "Sent", back: 1, final: true },
  { system: BILL, what: "Tailspin invoice 8812", before: "Due 30 Nov", after: "Due 15 Dec" },
];

export function Demo() {
  const [state, setState] = useState(() => {
    const t = Date.now();
    const list: LedgerChange[] = [];
    FEED.slice(0, 4).forEach((f, i) => list.unshift({ ...f, id: `c${i}`, at: t - (5 - i) * 47000, buildsOn: f.back ? [`c${i - f.back}`] : [] }));
    return { list, n: 4 };
  });
  const reduced = useReducedMotion();
  const [peek, setPeek] = useState<string | null>(null);
  const listRef = useRef(state.list);
  listRef.current = state.list;
  // The agent keeps working: a new change lands every few seconds, the oldest falls off.
  useEffect(() => {
    if (reduced) return;
    const t = setInterval(() => setState(({ list, n }) => {
      const f = FEED[n % FEED.length];
      const prev = `c${n - (f.back ?? 0)}`;
      const next = { ...f, id: `c${n}`, at: Date.now(), buildsOn: f.back && list.some((c) => c.id === prev) ? [prev] : [] };
      return { list: [next, ...list].slice(0, 6), n: n + 1 };
    }), 5200);
    return () => clearInterval(t);
  }, [reduced]);
  // Walkthrough: now and then preview an undo that drags later changes with it, as if pointing at it.
  useEffect(() => {
    if (reduced) return;
    let on = false;
    const t = setInterval(() => {
      on = !on;
      const list = listRef.current;
      setPeek(on ? list.find((c) => !c.undone && !c.final && list.some((d) => d.buildsOn.includes(c.id)))?.id ?? null : null);
    }, 2600);
    return () => clearInterval(t);
  }, [reduced]);
  const mark = (ids: string[], undone: boolean) => setState((s) => ({ ...s, list: s.list.map((c) => (ids.includes(c.id) ? { ...c, undone } : c)) }));
  return <AgentLedger agent="Atlas" changes={state.list} preview={peek} onUndo={(ids) => mark(ids, true)} onRedo={(id) => mark([id], false)} />;
}
