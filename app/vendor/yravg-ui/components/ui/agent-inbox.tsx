// Agent inbox: every background agent task in one calm list – live clocks, status tags, filter tabs with rolling counts, rows that unfold to the latest steps with Approve, Reject, Retry or Open, and glide to their new place.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-agent-inbox { width: 100%; max-width: 620px; font-family: var(--font); color: var(--ink); background: var(--surface);
  border: 1px solid var(--line); border-radius: 18px; overflow: hidden; box-shadow: 0 24px 48px -32px rgba(0,0,0,.45); }
.yr-agent-inbox__tabs { display: flex; gap: 4px; padding: 10px 12px; border-bottom: 1px solid var(--line); overflow-x: auto; }
.yr-agent-inbox__tab { font: inherit; font-size: 13px; display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 9px;
  border: 0; background: transparent; color: var(--ink-dim); cursor: pointer; white-space: nowrap; transition: background 180ms, color 180ms; }
.yr-agent-inbox__tab:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-agent-inbox__tab[aria-selected="true"] { color: var(--ink); background: color-mix(in srgb, var(--ink) 8%, transparent); font-weight: 600; }
.yr-agent-inbox__tab:focus-visible, .yr-agent-inbox__head:focus-visible, .yr-agent-inbox__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-agent-inbox__count { font: 11px var(--mono); padding: 1px 6px; border-radius: 99px; background: color-mix(in srgb, var(--ink) 8%, transparent); }
.yr-agent-inbox__tab[data-k="needs"] .yr-agent-inbox__count { background: color-mix(in srgb, var(--warn) 25%, transparent); color: var(--ink); }
.yr-agent-inbox__roll { display: inline-flex; height: 1.2em; line-height: 1.2em; overflow: hidden; vertical-align: bottom; }
.yr-agent-inbox__col { display: flex; flex-direction: column; transition: transform 600ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-inbox__list { list-style: none; margin: 0; padding: 4px 0; max-height: 470px; overflow-y: auto; }
.yr-agent-inbox__item { position: relative; background: var(--surface); border-bottom: 1px solid color-mix(in srgb, var(--line) 70%, transparent); animation: yr-agent-inbox-in 520ms cubic-bezier(.22,1,.36,1); }
.yr-agent-inbox__item:last-child { border-bottom: 0; }
@keyframes yr-agent-inbox-in { from { opacity: 0; transform: translateY(-10px); background: color-mix(in srgb, var(--accent) 10%, transparent); } }
.yr-agent-inbox__head { font: inherit; width: 100%; display: grid; grid-template-columns: 30px 1fr auto; gap: 12px; align-items: center; text-align: left;
  padding: 11px 16px; border: 0; background: transparent; color: inherit; cursor: pointer; transition: background 160ms; }
.yr-agent-inbox__head:hover { background: color-mix(in srgb, var(--ink) 3%, transparent); }
.yr-agent-inbox__av { width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; font-size: 12px; font-weight: 700;
  background: color-mix(in srgb, var(--accent) 16%, var(--surface)); color: var(--ink); }
.yr-agent-inbox__title { font-size: 14px; font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-agent-inbox__sub { font-size: 12px; color: var(--ink-faint); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-agent-inbox__meta { display: grid; justify-items: end; gap: 4px; }
.yr-agent-inbox__clock { font: 12px var(--mono); color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-agent-inbox__tag { --c: var(--ink-faint); display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; padding: 2px 8px;
  border-radius: 99px; color: var(--ink); background: color-mix(in srgb, var(--c) 16%, transparent); animation: yr-agent-inbox-pop 420ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-inbox__tag::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: var(--c); }
.yr-agent-inbox__tag[data-s="running"] { --c: var(--accent); }
.yr-agent-inbox__tag[data-s="running"]::before { animation: yr-agent-inbox-beat 1.2s ease-in-out infinite; }
.yr-agent-inbox__tag[data-s="needs"] { --c: var(--warn); }
.yr-agent-inbox__tag[data-s="done"] { --c: var(--ok); }
.yr-agent-inbox__tag[data-s="failed"] { --c: var(--danger); }
@keyframes yr-agent-inbox-pop { from { transform: scale(.8); opacity: 0; } }
@keyframes yr-agent-inbox-beat { 50% { transform: scale(1.7); opacity: .5; } }
.yr-agent-inbox__fold { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 420ms cubic-bezier(.22,1,.36,1); }
.yr-agent-inbox__fold[data-open] { grid-template-rows: 1fr; }
.yr-agent-inbox__fold > div { overflow: hidden; }
.yr-agent-inbox__steps { margin: 0 16px 12px 58px; padding: 0 0 0 14px; list-style: none; border-left: 1.5px solid var(--line); display: grid; gap: 6px; }
.yr-agent-inbox__step { font-size: 12.5px; color: var(--ink-dim); position: relative; animation: yr-agent-inbox-in 420ms cubic-bezier(.22,1,.36,1); }
.yr-agent-inbox__step::before { content: ""; position: absolute; left: -18.5px; top: 6px; width: 7px; height: 7px; border-radius: 50%; background: var(--line-strong); }
.yr-agent-inbox__step:last-child { color: var(--ink); }
.yr-agent-inbox__step:last-child::before { background: var(--accent); }
.yr-agent-inbox__acts { display: flex; gap: 8px; margin: 0 16px 14px 58px; }
.yr-agent-inbox__btn { font: inherit; font-size: 12px; padding: 5px 11px; border-radius: 8px; border: 1px solid var(--line); background: transparent;
  color: var(--ink); cursor: pointer; transition: background 160ms, transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-agent-inbox__btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-agent-inbox__btn:active { transform: scale(.96); }
.yr-agent-inbox__btn--go { background: var(--accent); border-color: var(--accent); color: var(--on-accent, #fff); }
.yr-agent-inbox__btn--go:hover { background: color-mix(in srgb, var(--accent) 85%, var(--ink)); }
.yr-agent-inbox__btn--no { color: var(--danger); }
.yr-agent-inbox__empty { padding: 28px 16px; text-align: center; font-size: 13px; color: var(--ink-faint); }
.yr-agent-inbox.is-reduced *, .yr-agent-inbox.is-reduced *::before { transition: none !important; animation: none !important; }
`;

export type InboxStatus = "running" | "needs" | "done" | "failed";
export type InboxTask = { id: string; title: string; agent: string; status: InboxStatus; since: number; steps: string[] };
export type InboxAction = "approve" | "reject" | "retry" | "open" | "stop" | "archive";
export type AgentInboxProps = {
  tasks: InboxTask[];
  onAction: (id: string, action: InboxAction) => void;
  /** Row unfolded on first render */
  defaultOpen?: string;
};

const FILTERS = [
  { k: "all", label: "All" },
  { k: "running", label: "Running" },
  { k: "needs", label: "Needs you" },
  { k: "finished", label: "Finished" },
] as const;
type Filter = (typeof FILTERS)[number]["k"];
const LABEL: Record<InboxStatus, string> = { running: "Running", needs: "Needs you", done: "Done", failed: "Stopped" };
// rows sort by what needs attention first, so a status change glides the row to its new place
const RANK: Record<InboxStatus, number> = { needs: 0, running: 1, failed: 2, done: 2 };
const match = (f: Filter, s: InboxStatus) => f === "all" || (f === "finished" ? s === "done" || s === "failed" : s === f);

const ACTS: Record<InboxStatus, [InboxAction, string, ("go" | "no")?][]> = {
  needs: [["approve", "Approve", "go"], ["reject", "Reject", "no"], ["open", "Open"]],
  running: [["open", "Open"], ["stop", "Stop", "no"]],
  failed: [["retry", "Retry", "go"], ["open", "Open"], ["archive", "Archive"]],
  done: [["open", "Open"], ["archive", "Archive"]],
};

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60);
  return h ? `${h}h ${String(m % 60).padStart(2, "0")}m` : m ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
};

function Roll({ n }: { n: number }) {
  const s = String(n);
  return (
    <span className="yr-agent-inbox__roll" aria-hidden="true">
      {[...s].map((d, i) => (
        <span key={s.length - i} className="yr-agent-inbox__col" style={{ transform: `translateY(${-Number(d) * 1.2}em)` }}>
          {"0123456789".split("").map((x) => <span key={x}>{x}</span>)}
        </span>
      ))}
    </span>
  );
}

export function AgentInbox({ tasks, onAction, defaultOpen }: AgentInboxProps) {
  useCss("agent-inbox", CSS);
  const reduced = useReducedMotion();
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<string | null>(defaultOpen ?? null);
  const [now, setNow] = useState(() => Date.now());
  const heads = useRef<(HTMLButtonElement | null)[]>([]);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const shown = tasks.filter((t) => match(filter, t.status)).sort((a, b) => RANK[a.status] - RANK[b.status]);

  // FLIP: when the order changes, each row starts at its old place and glides to the new one
  const rows = useRef(new Map<string, HTMLLIElement>());
  const tops = useRef(new Map<string, number>());
  const order = shown.map((t) => t.id).join();
  const lastOrder = useRef(order);
  useLayoutEffect(() => {
    const moved = order !== lastOrder.current;
    lastOrder.current = order;
    const next = new Map<string, number>();
    rows.current.forEach((el, id) => {
      next.set(id, el.offsetTop);
      const was = tops.current.get(id);
      if (moved && !reduced && was != null && was !== el.offsetTop)
        el.animate([{ transform: `translateY(${was - el.offsetTop}px)` }, { transform: "none" }], { duration: 560, easing: "cubic-bezier(.22,1,.36,1)" });
    });
    tops.current = next;
  });

  const tabKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const n = (i + d + FILTERS.length) % FILTERS.length;
    setFilter(FILTERS[n].k);
    tabs.current[n]?.focus();
  };
  const rowKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (d) { e.preventDefault(); heads.current[Math.min(Math.max(i + d, 0), shown.length - 1)]?.focus(); }
    if (e.key === "Escape") setOpen(null);
  };

  return (
    <div className={cx("yr-agent-inbox", reduced && "is-reduced")}>
      <div className="yr-agent-inbox__tabs" role="tablist" aria-label="Filter tasks">
        {FILTERS.map((f, i) => {
          const n = tasks.filter((t) => match(f.k, t.status)).length;
          return (
            <button key={f.k} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab" data-k={f.k} className="yr-agent-inbox__tab"
              aria-selected={filter === f.k} tabIndex={filter === f.k ? 0 : -1} aria-label={`${f.label}, ${n}`}
              onClick={() => setFilter(f.k)} onKeyDown={(e) => tabKey(e, i)}>
              {f.label}<span className="yr-agent-inbox__count"><Roll n={n} /></span>
            </button>
          );
        })}
      </div>
      <ul className="yr-agent-inbox__list" role="tabpanel" aria-label={`${FILTERS.find((f) => f.k === filter)!.label} tasks`}>
        {shown.length === 0 && <li className="yr-agent-inbox__empty">Nothing here right now.</li>}
        {shown.map((t, i) => {
          const isOpen = open === t.id;
          const live = t.status === "running" || t.status === "needs";
          return (
            <li key={t.id} ref={(el) => { if (el) rows.current.set(t.id, el); else rows.current.delete(t.id); }} className="yr-agent-inbox__item">
              <button type="button" ref={(el) => { heads.current[i] = el; }} className="yr-agent-inbox__head" aria-expanded={isOpen}
                aria-controls={`yr-agent-inbox-${t.id}`} onClick={() => setOpen(isOpen ? null : t.id)} onKeyDown={(e) => rowKey(e, i)}>
                <span className="yr-agent-inbox__av" aria-hidden="true">{t.agent[0]}</span>
                <span style={{ minWidth: 0 }}>
                  <div className="yr-agent-inbox__title">{t.title}</div>
                  <div className="yr-agent-inbox__sub">{t.agent} · {t.steps[t.steps.length - 1]}</div>
                </span>
                <span className="yr-agent-inbox__meta">
                  <span key={t.status} className="yr-agent-inbox__tag" data-s={t.status}>{LABEL[t.status]}</span>
                  <span className="yr-agent-inbox__clock">{live ? clock(now - t.since) : `${clock(now - t.since)} ago`}</span>
                </span>
              </button>
              <div id={`yr-agent-inbox-${t.id}`} className="yr-agent-inbox__fold" data-open={isOpen || undefined}>
                <div>
                  <ol className="yr-agent-inbox__steps" aria-label="Latest steps">
                    {t.steps.slice(-4).map((s, j) => <li key={t.steps.length - 4 + j} className="yr-agent-inbox__step">{s}</li>)}
                  </ol>
                  <div className="yr-agent-inbox__acts">
                    {ACTS[t.status].map(([a, label, kind]) => (
                      <button key={a} type="button" tabIndex={isOpen ? 0 : -1} className={cx("yr-agent-inbox__btn", kind && `yr-agent-inbox__btn--${kind}`)} onClick={() => onAction(t.id, a)}>{label}</button>
                    ))}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const ago = (s: number) => Date.now() - s * 1000;
const NEXT_STEPS = ["Read 12 new messages", "Matched invoice to order 5521", "Drafted a summary", "Checked the shared drive", "Updated the tracker", "Wrote 3 test cases", "Compared two price lists"];
const NEW_TASKS = [
  { title: "Sort the Litware support queue", agent: "Relay" },
  { title: "Summarise the Adatum contract changes", agent: "Atlas" },
  { title: "Find duplicate Fabrikam contacts", agent: "Scout" },
  { title: "Draft the Tailspin release note", agent: "Atlas" },
];
let seq = 0;

// Demo feed: running tasks log steps, sometimes finish or stop for you; new tasks arrive now and then.
function feed(ts: InboxTask[]): InboxTask[] {
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
  const running = ts.filter((t) => t.status === "running");
  const r = Math.random();
  if (r < 0.28 && running.length > 1) {
    const t = pick(running), done = Math.random() < 0.7;
    return ts.map((x) => (x === t ? { ...x, status: done ? "done" : "needs", since: Date.now(), steps: [...x.steps, done ? "Finished and filed the result" : "Waiting for your go-ahead"] } : x));
  }
  if (r < 0.45 || running.length < 2) {
    const n = NEW_TASKS[seq++ % NEW_TASKS.length];
    const last = ts.map((y) => y.status === "done" || y.status === "failed").lastIndexOf(true);
    const rest = ts.length < 7 ? ts : ts.filter((_, j) => j !== (last < 0 ? ts.length - 1 : last));
    return [{ id: `n${seq}`, ...n, status: "running", since: Date.now(), steps: ["Started"] }, ...rest];
  }
  if (!running.length) return ts;
  const t = pick(running);
  return ts.map((x) => (x === t ? { ...x, steps: [...x.steps, pick(NEXT_STEPS)] } : x));
}

const AFTER: Partial<Record<InboxAction, [InboxStatus, string]>> = {
  approve: ["running", "You approved, continuing"], reject: ["failed", "Rejected by you"], retry: ["running", "Retrying from the last good step"], stop: ["failed", "Stopped by you"],
};
const act = (ts: InboxTask[], id: string, a: InboxAction): InboxTask[] => {
  if (a === "archive") return ts.filter((t) => t.id !== id);
  const to = AFTER[a];
  return to ? ts.map((t) => (t.id === id ? { ...t, status: to[0], since: Date.now(), steps: [...t.steps, to[1]] } : t)) : ts;
};

export function Demo() {
  const [tasks, setTasks] = useState<InboxTask[]>(() => [
    { id: "a", title: "Reconcile October invoices", agent: "Atlas", status: "running", since: ago(194), steps: ["Started", "Pulled 214 invoices", "Matched 198 to orders"] },
    { id: "b", title: "Refund request from Contoso", agent: "Relay", status: "needs", since: ago(71), steps: ["Started", "Checked the order history", "Refund of 420 EUR needs your approval"] },
    { id: "c", title: "Weekly churn report", agent: "Scout", status: "running", since: ago(48), steps: ["Started", "Queried the warehouse"] },
    { id: "d", title: "Clean up stale feature flags", agent: "Atlas", status: "done", since: ago(620), steps: ["Started", "Found 9 unused flags", "Opened a pull request"] },
    { id: "e", title: "Translate the Northwind help pages", agent: "Scout", status: "failed", since: ago(1340), steps: ["Started", "Translated 14 of 20 pages", "Stopped: glossary file missing"] },
  ]);
  const reduced = useReducedMotion();
  const [opened, setOpened] = useState("");
  useEffect(() => {
    if (reduced) return;
    const t = setInterval(() => setTasks(feed), 3200);
    return () => clearInterval(t);
  }, [reduced]);
  return (
    <div style={{ width: "100%", maxWidth: 620, display: "grid", gap: 8 }}>
      <AgentInbox tasks={tasks} defaultOpen="b" onAction={(id, a) => {
        if (a === "open") setOpened(tasks.find((t) => t.id === id)?.title ?? "");
        else setTasks((ts) => act(ts, id, a));
      }} />
      <div role="status" style={{ minHeight: 18, fontSize: 12, color: "var(--ink-dim)", textAlign: "center" }}>{opened && `Opened “${opened}” in a new panel`}</div>
    </div>
  );
}
