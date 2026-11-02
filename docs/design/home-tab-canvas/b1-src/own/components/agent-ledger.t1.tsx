// Agent Ledger, template 1: affectUI's Agent Ledger (clean style), ported one to one.
// Every change an agent made, newest first, as before → after. Undo takes back a change and what builds on it;
// pointing at Undo lights up that chain first, and changes that can't be taken back say so.
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

export type LedgerEntry = {
  id: string;
  action: string;
  target?: string;
  system: string;
  icon?: ReactNode;
  at: number;
  change?: [string, string];
  detail?: string;
  reversible?: boolean;
  dependsOn?: string[];
};

export type AgentLedgerProps = {
  entries: LedgerEntry[];
  agent?: string;
  now?: number;
  undone?: string[];
  defaultUndone?: string[];
  onUndo?: (ids: string[]) => void;
  onRedo?: (ids: string[]) => void;
  pointAt?: string | null;
  title?: string;
  className?: string;
};

const ago = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.floor(h / 24)}d ago`;
};
/** "2m ago" within 30 days, a date after that. */
const stamp = (at: number, now: number) => {
  const d = now - at;
  if (d > -60000 && d < 2592000000) return ago(d);
  const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: sameYear ? undefined : "numeric" }).format(at);
};
const initial = (name: string) => (name.match(/[\p{L}\p{N}]/u)?.[0] ?? "·").toUpperCase();
/** id -> the entries that depend on it directly. */
const dependentsOf = (entries: LedgerEntry[]) => {
  const map = new Map<string, LedgerEntry[]>();
  for (const e of entries) for (const dep of e.dependsOn ?? []) map.set(dep, [...(map.get(dep) ?? []), e]);
  return map;
};
/** Everything that builds on `id`, directly or through others, breadth first. */
const chainOf = (id: string, dependents: Map<string, LedgerEntry[]>) => {
  const out: LedgerEntry[] = [];
  const seen = new Set([id]);
  const queue = [id];
  for (let i = 0; i < queue.length; i++)
    for (const e of dependents.get(queue[i]) ?? [])
      if (!seen.has(e.id)) {
        seen.add(e.id);
        out.push(e);
        queue.push(e.id);
      }
  return out;
};

const LedgerMark = () => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2" y="1.8" width="12" height="12.4" rx="2.6" stroke="currentColor" strokeWidth="1.3" /><path d="M5 5.4h6M5 8h6M5 10.6h3.6" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>;
const UndoIcon = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7H15C18.3137 7 21 9.68629 21 13C21 16.3137 18.3137 19 15 19H8" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /><path d="M8 3L4 7L8 11" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>;
const RedoIcon = () => <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 7H9C5.68629 7 3 9.68629 3 13C3 16.3137 5.68629 19 9 19H16" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /><path d="M16 3L20 7L16 11" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>;
const LockIcon = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4.26781 18.8447C4.49269 20.515 5.87613 21.8235 7.55966 21.9009C8.97627 21.966 10.4153 22 12 22C13.5847 22 15.0237 21.966 16.4403 21.9009C18.1239 21.8235 19.5073 20.515 19.7322 18.8447C19.879 17.7547 20 16.6376 20 15.5C20 14.3624 19.879 13.2453 19.7322 12.1553C19.5073 10.485 18.1239 9.17649 16.4403 9.09909C15.0237 9.03397 13.5847 9 12 9C10.4153 9 8.97627 9.03397 7.55966 9.09909C5.87613 9.17649 4.49269 10.485 4.26781 12.1553C4.12104 13.2453 4 14.3624 4 15.5C4 16.6376 4.12104 17.7547 4.26781 18.8447Z" stroke="currentColor" strokeWidth="1.8" /><path d="M7.5 9V6.5C7.5 4.01472 9.51472 2 12 2C14.4853 2 16.5 4.01472 16.5 6.5V9" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>;

export function AgentLedger({ entries, agent, now, undone, defaultUndone = [], onUndo, onRedo, pointAt = null, title = "Ledger", className }: AgentLedgerProps) {
  const titleId = useId();
  // Entries present on mount don't animate in.
  const initialIds = useRef<Set<string> | null>(null);
  if (initialIds.current === null) initialIds.current = new Set(entries.map((e) => e.id));
  const [own, setOwn] = useState(defaultUndone);
  const undoneSet = new Set(undone ?? own);
  const [pointed, setPointed] = useState<string | null>(null);
  // Stagger order of the rows that were just undone together.
  const [order, setOrder] = useState<Record<string, number>>({});
  const lastUndone = useRef(undone ?? []);
  useEffect(() => {
    if (!undone) return;
    const added = undone.filter((id) => !lastUndone.current.includes(id));
    lastUndone.current = undone;
    if (added.length) setOrder(Object.fromEntries(added.map((id, i) => [id, i])));
  }, [undone]);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    if (now !== undefined) return;
    const timer = window.setInterval(() => setClock(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [now]);
  const t = now ?? clock;
  const rows = [...entries].sort((a, b) => b.at - a.at);
  const dependents = useMemo(() => dependentsOf(entries), [entries]);
  const liveChain = (id: string) => chainOf(id, dependents).filter((e) => !undoneSet.has(e.id));
  const focus = pointed ?? pointAt;
  const chain = focus ? liveChain(focus) : [];
  const marks = new Map(chain.map((e) => [e.id, e.reversible === false ? "kept" : "also"]));
  const undo = (entry: LedgerEntry) => {
    const ids = [entry.id, ...liveChain(entry.id).filter((e) => e.reversible !== false).map((e) => e.id)];
    setOrder(Object.fromEntries(ids.map((id, i) => [id, i])));
    setOwn((u) => [...u, ...ids.filter((id) => !u.includes(id))]);
    setPointed(null);
    onUndo?.(ids);
  };
  const redo = (entry: LedgerEntry) => {
    const ids = [entry.id, ...chainOf(entry.id, dependents).filter((e) => undoneSet.has(e.id)).map((e) => e.id)];
    setOrder({});
    setOwn((u) => u.filter((id) => !ids.includes(id)));
    onRedo?.(ids);
  };
  const total = entries.length;
  const undoneCount = entries.filter((e) => undoneSet.has(e.id)).length;

  return (
    <div className={["ui-alc", className].filter(Boolean).join(" ")}>
      <style href="ui-agent-ledger-clean" precedence="default">{CSS}</style>
      <header className="ui-alc__bar">
        <span className="ui-alc__mark">
          <LedgerMark />
        </span>
        <span className="ui-alc__title" id={titleId}>
          {title}
        </span>
        {agent && <span className="ui-alc__agent">{agent}</span>}
        <span className="ui-alc__sum">
          <span>
            <b>{total.toLocaleString("en-US")}</b> {total === 1 ? "change" : "changes"}
          </span>
          {undoneCount > 0 && (
            <span className="ui-alc__sum-undone">
              <b>{undoneCount.toLocaleString("en-US")}</b> undone
            </span>
          )}
        </span>
      </header>
      <ol className="ui-alc__panel" aria-labelledby={titleId}>
        {rows.map((e) => {
          const isUndone = undoneSet.has(e.id);
          const mark = marks.get(e.id);
          const locked = e.reversible === false;
          const builtOn = isUndone || locked ? 0 : liveChain(e.id).length;
          const change = e.change && (e.change[0].trim() || e.change[1].trim()) ? e.change : undefined;
          const label = `${e.action}${e.target ? ` ${e.target}` : ""}`;
          return (
            <li
              key={e.id}
              className="ui-alc__row"
              data-undone={isUndone ? "" : undefined}
              data-initial={initialIds.current?.has(e.id) ? "" : undefined}
              data-preview={focus === e.id ? "" : undefined}
              data-chain={mark}
              style={{ "--o": order[e.id] ?? 0 } as CSSProperties}
            >
              <span className="ui-alc__icon" aria-hidden="true">
                {e.icon ?? initial(e.system)}
              </span>
              <div className="ui-alc__main">
                <span className="ui-alc__what" title={e.target ? `${e.action} ${e.target}` : e.action}>
                  <span className="ui-alc__action" dir="auto">
                    {e.action}
                  </span>
                  {e.target && (
                    <span className="ui-alc__target" dir="auto">
                      {e.target}
                    </span>
                  )}
                  <span className="ui-alc__strike" aria-hidden="true" />
                </span>
                <span className="ui-alc__change" title={change ? `${change[0]} → ${change[1]}` : e.detail}>
                  {change ? (
                    <>
                      <span className="ui-alc__before" dir="auto">
                        {change[0]}
                      </span>
                      <span className="ui-alc__arrow" aria-label="to">
                        →
                      </span>
                      <span className="ui-alc__after" dir="auto">
                        {change[1]}
                      </span>
                    </>
                  ) : (
                    <span className="ui-alc__detail" dir="auto">
                      {e.detail}
                    </span>
                  )}
                </span>
              </div>
              <div className="ui-alc__end">
                {mark ? (
                  <span className="ui-alc__flag" data-kind={mark}>
                    {mark === "also" ? (
                      "Also undone"
                    ) : (
                      <>
                        <LockIcon />
                        Can't undo
                      </>
                    )}
                  </span>
                ) : (
                  <>
                    <span className="ui-alc__time" data-hide={isUndone || !locked ? "" : undefined}>
                      {isUndone ? (
                        "Undone"
                      ) : (
                        <>
                          {stamp(e.at, t)}
                          <span className="ui-alc__sys">
                            {" · "}
                            {e.system}
                          </span>
                        </>
                      )}
                    </span>
                    {isUndone ? (
                      <button type="button" className="ui-alc__act" onClick={() => redo(e)} aria-label={`Redo: ${label}`}>
                        <RedoIcon />
                        <span className="ui-alc__act-label">Redo</span>
                      </button>
                    ) : locked ? null : (
                      <button
                        type="button"
                        className="ui-alc__act"
                        onMouseEnter={() => setPointed(e.id)}
                        onMouseLeave={() => setPointed((p) => (p === e.id ? null : p))}
                        onFocus={() => setPointed(e.id)}
                        onBlur={() => setPointed((p) => (p === e.id ? null : p))}
                        onClick={() => undo(e)}
                        aria-label={`Undo: ${label}${builtOn ? ` – and ${builtOn} that build on it` : ""}`}
                      >
                        <UndoIcon />
                        <span className="ui-alc__act-label">Undo</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const CSS = `
.ui-alc{--ui-alc-panel: #ffffff;--ui-alc-card: #ffffff;--ui-alc-strong: #000000;--ui-alc-ink: rgba(0, 0, 0, 0.88);--ui-alc-text: rgba(0, 0, 0, 0.61);--ui-alc-muted: rgba(0, 0, 0, 0.45);--ui-alc-faint: rgba(0, 0, 0, 0.27);--ui-alc-line: rgba(0, 0, 0, 0.06);--ui-alc-fill: rgba(0, 0, 0, 0.06);--ui-alc-accent: rgba(0, 96, 226, 0.765);--ui-alc-focus: rgba(0, 96, 226, 0.35);--ui-alc-undo-bg: rgba(0, 96, 226, 0.06);--ui-alc-also-bg: rgba(0, 96, 226, 0.045);--ui-alc-also-fg: #0058cf;--ui-alc-kept-bg: #ff9c0014;--ui-alc-kept-fg: #cc4e00;--ui-alc-ok-fg: #007d2ee0;--ui-alc-strike: rgba(0, 0, 0, 0.45);--ui-alc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-alc-ease: cubic-bezier(0.32, 0.72, 0.24, 1);--ui-alc-row: 56px;position: relative;box-sizing: border-box;width: 100%;min-width: 0;container: ui-alc / inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-alc-text);text-align: left;-webkit-font-smoothing: antialiased}
.ui-alc *, .ui-alc *::before, .ui-alc *::after{box-sizing: border-box}
:where(.ui-alc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}
.ui-alc button:focus-visible{outline: 2px solid var(--ui-alc-focus);outline-offset: 1px}
.ui-alc svg{display: block;flex: none}
.ui-alc__bar{display: flex;flex-wrap: wrap;align-items: center;gap: 4px 8px;min-width: 0;margin-bottom: 16px}
.ui-alc__mark{display: grid;flex: none;place-items: center;width: 16px;color: var(--ui-alc-accent)}
.ui-alc__title{min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis;font-weight: 500;color: var(--ui-alc-strong)}
.ui-alc__agent{min-width: 0;overflow: hidden;color: var(--ui-alc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-alc__sum{display: flex;align-items: center;gap: 14px;margin-left: auto;font-size: 12px;line-height: 16px;color: var(--ui-alc-muted);font-variant-numeric: tabular-nums;white-space: nowrap}
.ui-alc__sum b{font-weight: 500;color: var(--ui-alc-ink)}
.ui-alc__sum-undone{animation: ui-alc-fade 240ms ease both}
.ui-alc__panel{display: grid;margin: 0;padding: 4px;overflow: hidden;border-radius: 10px;background: var(--ui-alc-panel);box-shadow: var(--ui-alc-shadow);list-style: none}
.ui-alc__row{position: relative;display: grid;grid-template-columns: 28px minmax(0, 1fr) auto;align-items: center;column-gap: 12px;height: var(--ui-alc-row);padding: 9px 12px 9px 10px;border-radius: 7px;transition: background-color 200ms ease;animation: ui-alc-grow 520ms var(--ui-alc-ease) backwards}
.ui-alc__row > *{animation: ui-alc-in 420ms var(--ui-alc-ease) 140ms backwards}
.ui-alc__row[data-initial], .ui-alc__row[data-initial] > *{animation: none}
.ui-alc__row + .ui-alc__row::before{content: "";position: absolute;top: -0.25px;right: 12px;left: 50px;height: 0.5px;background: var(--ui-alc-line)}
.ui-alc__row:hover{background: rgba(0, 0, 0, 0.015)}
.ui-alc__row[data-preview]{background: var(--ui-alc-undo-bg)}
.ui-alc__row[data-chain="also"]{background: var(--ui-alc-also-bg)}
.ui-alc__row[data-chain="kept"]{background: var(--ui-alc-kept-bg)}
.ui-alc__row:is([data-preview], [data-chain]) + .ui-alc__row::before, .ui-alc__row:is([data-preview], [data-chain])::before{opacity: 0}
.ui-alc__icon{display: grid;place-items: center;width: 28px;height: 28px;border-radius: 7px;background: var(--ui-alc-card);box-shadow: var(--ui-alc-shadow);font-size: 12px;font-weight: 500;color: var(--ui-alc-text);transition: opacity 300ms ease, filter 300ms ease}
.ui-alc__icon > svg{width: 14px;height: 14px}
.ui-alc__main{position: relative;display: grid;min-width: 0}
.ui-alc__what{position: relative;display: flex;align-items: baseline;gap: 6px;justify-self: start;min-width: 0;max-width: 100%;white-space: nowrap}
.ui-alc__action{flex: 0 1 auto;min-width: 0;overflow: hidden;text-overflow: ellipsis;font-weight: 500;color: var(--ui-alc-ink);transition: color 300ms ease}
.ui-alc__target{flex: 0 100 auto;min-width: 0;overflow: hidden;color: var(--ui-alc-text);text-overflow: ellipsis;transition: color 300ms ease}
.ui-alc__change{display: flex;align-items: baseline;gap: 6px;min-width: 0;overflow: hidden;font-size: 12px;line-height: 17px;color: var(--ui-alc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-alc__before{flex: 0 100 auto;min-width: 0;overflow: hidden;text-overflow: ellipsis;text-decoration: line-through;text-decoration-color: var(--ui-alc-faint)}
.ui-alc__arrow{flex: none;color: var(--ui-alc-faint)}
.ui-alc__detail{min-width: 0;overflow: hidden;text-overflow: ellipsis}
.ui-alc__after{flex: 0 1 auto;min-width: 0;overflow: hidden;color: var(--ui-alc-text);text-overflow: ellipsis}
.ui-alc__strike{position: absolute;top: 50%;left: -2px;width: calc(100% + 4px);height: 1px;border-radius: 1px;background: var(--ui-alc-strike);transform: scaleX(0);transform-origin: left;pointer-events: none;transition: transform 380ms var(--ui-alc-ease) calc(var(--o, 0) * 110ms)}
.ui-alc__row[data-undone] .ui-alc__strike{transform: scaleX(1)}
.ui-alc__row[data-undone] :is(.ui-alc__action, .ui-alc__target, .ui-alc__after){color: var(--ui-alc-muted);transition-delay: calc(var(--o, 0) * 110ms)}
.ui-alc__row[data-undone] .ui-alc__icon{opacity: 0.5;filter: grayscale(1);transition-delay: calc(var(--o, 0) * 110ms)}
.ui-alc__end{position: relative;display: grid;justify-items: end;align-items: center;min-width: 108px;height: 24px}
.ui-alc__time{grid-area: 1 / 1;pointer-events: none;font-size: 12px;line-height: 16px;color: var(--ui-alc-muted);white-space: nowrap;font-variant-numeric: tabular-nums;transition: opacity 140ms ease}
.ui-alc__row[data-undone] .ui-alc__time{color: var(--ui-alc-faint)}
.ui-alc__act{position: relative;z-index: 1;grid-area: 1 / 1;display: inline-flex;align-items: center;gap: 5px;height: 24px;margin-right: -6px;padding: 0 7px;border-radius: 6px;font-size: 12px;font-weight: 500;color: var(--ui-alc-ink);white-space: nowrap;opacity: 0;transition: opacity 140ms ease, background-color 140ms ease}
.ui-alc__row:is(:hover, :focus-within) .ui-alc__time[data-hide]{opacity: 0}
.ui-alc__row:is(:hover, :focus-within, [data-preview]) .ui-alc__act{opacity: 1}
.ui-alc__row[data-preview] .ui-alc__time[data-hide]{opacity: 0}
.ui-alc__row[data-preview] .ui-alc__act{background: rgba(0, 96, 226, 0.09);color: var(--ui-alc-also-fg)}
.ui-alc__act:hover{background: var(--ui-alc-fill)}
.ui-alc__flag{grid-area: 1 / 1;display: inline-flex;align-items: center;gap: 4px;height: 20px;padding: 0 7px;border-radius: 5px;font-size: 11.5px;font-weight: 500;line-height: 20px;white-space: nowrap;animation: ui-alc-fade 160ms ease both}
.ui-alc__flag[data-kind="also"]{background: rgba(0, 96, 226, 0.09);color: var(--ui-alc-also-fg)}
.ui-alc__flag[data-kind="kept"]{background: #ff9c0026;color: var(--ui-alc-kept-fg)}
@container ui-alc (max-width: 480px){.ui-alc__sum{flex-basis: 100%;justify-content: space-between;margin-left: 0}
.ui-alc__row{column-gap: 10px;padding: 9px 8px 9px 8px}
.ui-alc__row + .ui-alc__row::before{left: 46px;right: 8px}
.ui-alc__end{min-width: 64px}
.ui-alc__sys{display: none}
.ui-alc__act{width: 28px;justify-content: center;padding: 0}
.ui-alc__act-label{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}
}
@media (hover: none){.ui-alc__act{opacity: 1}
.ui-alc__time[data-hide]{opacity: 0}
}
@keyframes ui-alc-grow{from{height: 0;padding-top: 0;padding-bottom: 0}
}
@keyframes ui-alc-in{from{opacity: 0;transform: translateY(-4px)}
}
@keyframes ui-alc-fade{from{opacity: 0}
}
@media (prefers-reduced-motion: reduce){.ui-alc *, .ui-alc *::before, .ui-alc *::after{animation: none !important;transition: none !important}
}
:where([data-reduce="1"]) .ui-alc *, :where([data-reduce="1"]) .ui-alc *::before, :where([data-reduce="1"]) .ui-alc *::after{animation: none !important;transition: none !important}
:where(.dark, [data-theme="dark"]) .ui-alc{--ui-alc-panel: #1c1c1f;--ui-alc-card: #232326;--ui-alc-strong: #ffffff;--ui-alc-ink: rgba(255, 255, 255, 0.9);--ui-alc-text: rgba(255, 255, 255, 0.62);--ui-alc-muted: rgba(255, 255, 255, 0.45);--ui-alc-faint: rgba(255, 255, 255, 0.28);--ui-alc-line: rgba(255, 255, 255, 0.08);--ui-alc-fill: rgba(255, 255, 255, 0.08);--ui-alc-accent: #5b9aff;--ui-alc-focus: rgba(91, 154, 255, 0.45);--ui-alc-undo-bg: rgba(91, 154, 255, 0.1);--ui-alc-also-bg: rgba(91, 154, 255, 0.07);--ui-alc-also-fg: #8ab8ff;--ui-alc-kept-bg: rgba(255, 160, 40, 0.09);--ui-alc-kept-fg: #ffb357;--ui-alc-ok-fg: #3dd68c;--ui-alc-strike: rgba(255, 255, 255, 0.5);--ui-alc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4)}
`;

/* Demo: a launch agent works through eight changes, one every 1.1s (shown as 22x real time). At 10s the price
   change's Undo is pointed at, at 12.2s it is undone with the deals that build on it; the run repeats every 24s. */

const GitHubLogo = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-alc-strong, var(--ui-al-ink, #181717))` }}><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" /></svg>;
const VercelLogo = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-alc-strong, var(--ui-al-ink, #000))` }}><path d="M24 22.525H0l12-21.05 12 21.05z" /></svg>;
const SlackLogo = () => <svg viewBox="0 0 49.883 49.877" fill="none" aria-hidden="true"><g transform="translate(0 0)"><path d="M18.3549 10.4784C15.4713 10.4784 13.1157 8.12279 13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V10.4784H18.3549Z" fill="#36C5F0" /><path d="M18.3575 13.12C21.2411 13.12 23.5967 15.4756 23.5967 18.3592C23.5967 21.2428 21.2411 23.5984 18.3575 23.5984H5.2392C2.35561 23.5984 0 21.2428 0 18.3592C0 15.4756 2.35561 13.12 5.2392 13.12H18.3575Z" fill="#36C5F0" /></g><g transform="translate(26.28 0)"><path d="M13.1244 18.3592C13.1244 15.4756 15.48 13.12 18.3636 13.12C21.2472 13.12 23.6028 15.4756 23.6028 18.3592C23.6028 21.2428 21.2472 23.5984 18.3636 23.5984H13.1244V18.3592Z" fill="#2EB67D" /><path d="M10.4785 18.3575C10.4785 21.2411 8.12286 23.5967 5.23927 23.5967C2.35568 23.5967 7.4362e-05 21.2411 7.4362e-05 18.3575V5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0C8.12286 0 10.4785 2.35561 10.4785 5.2392V18.3575Z" fill="#2EB67D" /></g><g transform="translate(0 26.28)"><path d="M10.4784 5.2392C10.4784 8.12279 8.12279 10.4784 5.2392 10.4784C2.35561 10.4784 0 8.12279 0 5.2392C0 2.35561 2.35561 0 5.2392 0H10.4784V5.2392Z" fill="#E01E5A" /><path d="M13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V18.3575C23.5941 21.2411 21.2385 23.5967 18.3549 23.5967C15.4713 23.5967 13.1157 21.2411 13.1157 18.3575V5.2392Z" fill="#E01E5A" /></g><g transform="translate(26.28 26.28)"><path d="M5.23927 13.1157C8.12286 13.1157 10.4785 15.4713 10.4785 18.3549C10.4785 21.2385 8.12286 23.5941 5.23927 23.5941C2.35568 23.5941 7.4362e-05 21.2385 7.4362e-05 18.3549V13.1157H5.23927Z" fill="#ECB22E" /><path d="M5.23927 10.4784C2.35568 10.4784 7.4362e-05 8.12279 7.4362e-05 5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0H18.3576C21.2412 0 23.5968 2.35561 23.5968 5.2392C23.5968 8.12279 21.2412 10.4784 18.3576 10.4784H5.23927Z" fill="#ECB22E" /></g></svg>;
const StripeLogo = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#635BFF" /><path fill="#fff" transform="translate(5 5) scale(0.5833)" d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z" /></svg>;
const NotionLogo = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-alc-strong, var(--ui-al-ink, #000))` }}><path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z" /></svg>;
const HubSpotLogo = () => <svg viewBox="0 0 24 24" fill="#FF7A59" aria-hidden="true"><path d="M18.164 7.93V5.084a2.198 2.198 0 001.267-1.978v-.067A2.2 2.2 0 0017.238.845h-.067a2.2 2.2 0 00-2.193 2.193v.067a2.196 2.196 0 001.252 1.973l.013.006v2.852a6.22 6.22 0 00-2.969 1.31l.012-.01-7.828-6.095A2.497 2.497 0 104.3 4.656l-.012.006 7.697 5.991a6.176 6.176 0 00-1.038 3.446c0 1.343.425 2.588 1.147 3.607l-.013-.02-2.342 2.343a1.968 1.968 0 00-.58-.095h-.002a2.033 2.033 0 102.033 2.033 1.978 1.978 0 00-.1-.595l.005.014 2.317-2.317a6.247 6.247 0 104.782-11.134l-.036-.005zm-.964 9.378a3.206 3.206 0 113.215-3.207v.002a3.206 3.206 0 01-3.207 3.207z" /></svg>;

const STEPS: (Omit<LedgerEntry, "at"> & { t: number })[] = [
  { t: 0, id: `pr`, action: `Merged PR #482`, target: `Pricing page v2`, system: `GitHub`, icon: <GitHubLogo />, change: [`pricing-v2`, `main`] },
  { t: 1.5, id: `deploy`, action: `Deployed`, target: `affectui.com`, system: `Vercel`, icon: <VercelLogo />, change: [`#481`, `#483 in production`], dependsOn: [`pr`] },
  { t: 2.6, id: `price`, action: `Changed price`, target: `Pro plan`, system: `Stripe`, icon: <StripeLogo />, change: [`$29 / month`, `$34 / month`] },
  { t: 3.7, id: `coupon`, action: `Created coupon`, target: `LAUNCH20`, system: `Stripe`, icon: <StripeLogo />, detail: `20% off the first year \xB7 ends in 7 days` },
  { t: 4.8, id: `faq`, action: `Updated page`, target: `Pricing FAQ`, system: `Notion`, icon: <NotionLogo />, change: [`3 answers`, `3 answers rewritten`] },
  { t: 5.9, id: `deals`, action: `Updated 212 deals`, target: `Renewals in Q4`, system: `HubSpot`, icon: <HubSpotLogo />, change: [`$29 per seat`, `$34 per seat`], dependsOn: [`price`] },
  { t: 7, id: `post`, action: `Posted in #launch`, target: `New pricing is live`, system: `Slack`, icon: <SlackLogo />, detail: `With a link to the pricing page`, dependsOn: [`deploy`] },
  { t: 8.1, id: `email`, action: `Sent email`, target: `3,812 customers`, system: `HubSpot`, icon: <HubSpotLogo />, detail: `New price and the code LAUNCH20`, dependsOn: [`price`, `coupon`], reversible: false },
];
const POINT_AT = 10;
const AUTO_UNDO = 12.2;
const LOOP = 24;
const SCALE = 22; // demo seconds to ledger seconds, so the times read "2m ago"

function DemoBody() {
  const [time, setTime] = useState(0);
  const [round, setRound] = useState(0);
  const [undone, setUndone] = useState<string[]>([]);
  const [start] = useState(() => Date.now());
  const elapsed = useRef(0);
  const hovering = useRef(false); // the clock stops while the mouse is over the ledger
  const touched = useRef(false);
  useEffect(() => {
    let last = performance.now();
    const timer = window.setInterval(() => {
      const nowMs = performance.now();
      if (!hovering.current) elapsed.current += (nowMs - last) / 1000;
      last = nowMs;
      if (elapsed.current > LOOP) {
        elapsed.current = 0;
        touched.current = false;
        setUndone([]);
        setRound((r) => r + 1);
      } else if (!touched.current && elapsed.current >= AUTO_UNDO) setUndone((u) => (u.length ? u : ["price", "deals"]));
      setTime(elapsed.current);
    }, 100);
    return () => window.clearInterval(timer);
  }, []);
  const entries = STEPS.filter((s) => time >= s.t).map(({ t, ...entry }) => ({ ...entry, at: start + t * SCALE * 1000 }));
  return (
    <div
      className="al-demo"
      style={{ display: "grid", gridTemplateColumns: "minmax(0, 640px)", justifyContent: "center", width: "100%" }}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") hovering.current = true;
      }}
      onPointerLeave={() => {
        hovering.current = false;
      }}
    >
      <AgentLedger
        key={round}
        entries={entries}
        agent="Launch agent"
        now={start + time * SCALE * 1000}
        pointAt={!touched.current && time >= POINT_AT && time < AUTO_UNDO ? "price" : null}
        undone={undone}
        onUndo={(ids) => {
          touched.current = true;
          setUndone((u) => [...u, ...ids.filter((id) => !u.includes(id))]);
        }}
        onRedo={(ids) => {
          touched.current = true;
          setUndone((u) => u.filter((id) => !ids.includes(id)));
        }}
      />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .al-demo{align-self:start;margin-top:48px;padding-inline:24px}@media (width<=760px){.stage .al-demo{margin-top:84px;padding-inline:0}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-agent-ledger" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
