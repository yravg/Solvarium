// Comments panel: a document's comment feed with filters, comments you can resolve, "/edit" commands that run
// against the document, and a composer that suggests the command as you type.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-comments-panel { width: min(440px, 100%); height: 640px; box-sizing: border-box; display: grid; grid-template-rows: auto auto 1fr auto; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font: 13.5px/1.5 var(--font); overflow: hidden; }
.yr-comments-panel__head { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px 10px; }
.yr-comments-panel__head h3 { margin: 0; font-size: 15px; }
.yr-comments-panel__head span { font-size: 12px; color: var(--ink-faint); }
.yr-comments-panel__tabs { position: relative; display: flex; gap: 4px; padding: 0 16px; border-bottom: 1px solid var(--line); }
.yr-comments-panel__tab { height: 34px; padding: 0 8px; border: 0; background: none; color: var(--ink-dim); font: 500 12.5px var(--font); cursor: pointer; border-radius: 6px 6px 0 0; }
.yr-comments-panel__tab[aria-selected="true"] { color: var(--ink); }
.yr-comments-panel__tab b { font-weight: 500; margin-left: 4px; color: var(--ink-faint); font-variant-numeric: tabular-nums; }
.yr-comments-panel__ink { position: absolute; bottom: -1px; left: 0; height: 2px; border-radius: 2px; background: var(--accent);
  transition: transform 380ms cubic-bezier(.34,1.56,.64,1), width 380ms cubic-bezier(.34,1.56,.64,1); }
.yr-comments-panel__feed { overflow-y: auto; padding: 8px 12px 12px; display: flex; flex-direction: column; }
.yr-comments-panel__row { display: grid; grid-template-rows: 1fr; transition: grid-template-rows 360ms cubic-bezier(.22,1,.36,1), opacity 240ms; animation: yr-comments-panel-in 440ms cubic-bezier(.22,1,.36,1) both;
  animation-delay: calc(var(--i) * 50ms); }
.yr-comments-panel__row[data-hide] { grid-template-rows: 0fr; opacity: 0; }
.yr-comments-panel__row > div { overflow: hidden; }
.yr-comments-panel__c { display: grid; grid-template-columns: 30px 1fr; gap: 10px; padding: 10px 6px; border-radius: 12px; transition: background 160ms, opacity 240ms; }
.yr-comments-panel__c:hover { background: color-mix(in srgb, var(--ink) 4%, transparent); }
.yr-comments-panel__c[data-resolved] .yr-comments-panel__body { opacity: .55; }
.yr-comments-panel__av { width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; font-size: 11.5px; font-weight: 700; color: white; }
.yr-comments-panel__meta { display: flex; align-items: center; gap: 6px; }
.yr-comments-panel__meta strong { font-weight: 600; }
.yr-comments-panel__meta time { color: var(--ink-faint); font-size: 12px; flex: 1; }
.yr-comments-panel__quote { margin: 4px 0; padding-left: 8px; border-left: 2px solid var(--line-strong); color: var(--ink-faint); font-size: 12.5px; }
.yr-comments-panel__body p { margin: 2px 0 0; }
.yr-comments-panel__resolve { width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; border: 1.5px solid var(--line-strong); background: none; color: transparent; cursor: pointer;
  transition: background 200ms, border-color 200ms, color 200ms, transform 260ms cubic-bezier(.34,1.56,.64,1); }
.yr-comments-panel__resolve:hover { border-color: var(--ok); color: var(--ok); }
.yr-comments-panel__resolve[aria-pressed="true"] { background: var(--ok); border-color: var(--ok); color: white; transform: scale(1.08); }
.yr-comments-panel__resolve svg { width: 14px; height: 14px; }
.yr-comments-panel__cmd { margin-top: 6px; border-radius: 10px; border: 1px solid var(--line); overflow: hidden; background: color-mix(in srgb, var(--ink) 3%, transparent); }
.yr-comments-panel__cmd-row { display: flex; align-items: center; gap: 8px; padding: 6px 6px 6px 10px; }
.yr-comments-panel__cmd code { flex: 1; min-width: 0; font: 12px var(--mono); color: var(--ink); overflow-wrap: anywhere; }
.yr-comments-panel__cmd code b { color: var(--accent); font-weight: 600; }
.yr-comments-panel__run { display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 10px; border-radius: 8px; border: 0; background: var(--accent); color: white;
  font: 600 12px var(--font); cursor: pointer; flex: none; transition: transform 220ms cubic-bezier(.34,1.56,.64,1), background 200ms; }
.yr-comments-panel__run:active { transform: scale(.93); }
.yr-comments-panel__run:disabled { cursor: default; background: color-mix(in srgb, var(--ink) 12%, transparent); color: var(--ink-dim); }
.yr-comments-panel__run[data-state="done"] { background: color-mix(in srgb, var(--ok) 16%, transparent); color: var(--ok); }
.yr-comments-panel__run svg { width: 12px; height: 12px; }
.yr-comments-panel__progress { height: 2px; background: var(--accent); transform-origin: left; animation: yr-comments-panel-run 1.6s cubic-bezier(.4,0,.2,1) both; }
.yr-comments-panel__result { padding: 8px 10px; border-top: 1px solid var(--line); font-size: 12.5px; color: var(--ink-dim); animation: yr-comments-panel-in 360ms cubic-bezier(.22,1,.36,1) both; }
.yr-comments-panel__result del { color: var(--danger); }
.yr-comments-panel__result ins { color: var(--ok); text-decoration: none; }
.yr-comments-panel__empty { margin: auto; text-align: center; color: var(--ink-faint); font-size: 13px; padding: 20px; }
.yr-comments-panel__composer { position: relative; border-top: 1px solid var(--line); padding: 10px 12px 12px; display: grid; gap: 8px; }
.yr-comments-panel__input { width: 100%; box-sizing: border-box; resize: none; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); color: var(--ink);
  font: inherit; padding: 9px 12px; outline: none; transition: border-color 160ms, box-shadow 200ms; }
.yr-comments-panel__input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); }
.yr-comments-panel__foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--ink-faint); }
.yr-comments-panel__post { height: 30px; padding: 0 14px; border-radius: 9px; border: 0; background: var(--accent); color: white; font: 600 12.5px var(--font); cursor: pointer;
  transition: opacity 160ms, transform 220ms cubic-bezier(.34,1.56,.64,1); }
.yr-comments-panel__post:disabled { opacity: .4; cursor: default; }
.yr-comments-panel__post:active:not(:disabled) { transform: scale(.94); }
.yr-comments-panel__menu { position: absolute; left: 12px; right: 12px; bottom: calc(100% - 6px); margin: 0; padding: 4px; list-style: none; border-radius: 12px; border: 1px solid var(--line-strong);
  background: var(--surface); box-shadow: 0 16px 34px -16px rgba(0,0,0,.5); animation: yr-comments-panel-menu 220ms cubic-bezier(.34,1.56,.64,1) both; transform-origin: bottom left; }
.yr-comments-panel__menu li { display: flex; gap: 10px; padding: 7px 10px; border-radius: 8px; cursor: pointer; }
.yr-comments-panel__menu li[aria-selected="true"] { background: color-mix(in srgb, var(--accent) 13%, transparent); }
.yr-comments-panel__menu code { font: 600 12px var(--mono); color: var(--accent); }
.yr-comments-panel__menu span { color: var(--ink-dim); font-size: 12.5px; }
.yr-comments-panel button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@keyframes yr-comments-panel-in { from { opacity: 0; transform: translateY(8px); } }
@keyframes yr-comments-panel-run { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@keyframes yr-comments-panel-menu { from { opacity: 0; transform: translateY(6px) scale(.96); } }
.yr-comments-panel[data-still] * { animation: none !important; transition: none !important; }
`;

export type Person = { name: string; initials: string; color: string };
export type EditCommand = { instruction: string; before?: string; after?: string };
export type Comment = { id: string; author: Person; time: string; text: string; quote?: string; command?: EditCommand; resolved?: boolean };

export type CommentsPanelProps = {
  comments: Comment[];
  me: Person;
  /** Runs an /edit command; resolve when the document has changed */
  onRunEdit?: (cmd: EditCommand) => Promise<void>;
};

const FILTERS = ["All", "Open", "Resolved", "Commands"] as const;
type Filter = (typeof FILTERS)[number];
const COMMANDS = [{ cmd: "/edit", hint: "Ask Atlas to change the document" }];
const matches = (c: Comment, f: Filter) =>
  f === "All" || (f === "Open" && !c.resolved) || (f === "Resolved" && !!c.resolved) || (f === "Commands" && !!c.command);
// "/edit make it shorter" -> an edit command; anything else is plain text.
const parse = (text: string): Pick<Comment, "text" | "command"> => {
  const m = /^\/edit\s+(.+)/s.exec(text.trim());
  return m ? { text: "", command: { instruction: m[1] } } : { text: text.trim() };
};
const Check = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>;

export function CommentsPanel({ comments, me, onRunEdit }: CommentsPanelProps) {
  useCss("comments-panel", CSS);
  const reduced = useReducedMotion();
  const [list, setList] = useState(comments);
  const [filter, setFilter] = useState<Filter>("All");
  const [runs, setRuns] = useState<Record<string, "running" | "done">>({});
  const [draft, setDraft] = useState("");
  const [pick, setPick] = useState(0);
  const [ink, setInk] = useState({ x: 0, w: 0 });
  const tabs = useRef<HTMLDivElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const showMenu = /^\/\S*$/.test(draft);
  const menu = COMMANDS.filter((c) => c.cmd.startsWith(draft.split(" ")[0]));

  useLayoutEffect(() => {
    const el = tabs.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el) setInk({ x: el.offsetLeft, w: el.offsetWidth });
  }, [filter]);
  useEffect(() => { feed.current?.scrollTo({ top: feed.current.scrollHeight, behavior: reduced ? "auto" : "smooth" }); }, [list.length]);

  const run = async (c: Comment) => {
    setRuns((r) => ({ ...r, [c.id]: "running" }));
    await Promise.all([onRunEdit?.(c.command!), new Promise((r) => setTimeout(r, reduced ? 0 : 1600))]);
    setRuns((r) => ({ ...r, [c.id]: "done" }));
  };
  const post = () => {
    if (!draft.trim() || draft.trim() === "/edit") return;
    setList((l) => [...l, { id: String(Date.now()), author: me, time: "now", ...parse(draft) }]);
    setDraft("");
    if (filter === "Resolved") setFilter("All");
  };
  const keys = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showMenu && menu.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setPick((p) => (p + (e.key === "ArrowDown" ? 1 : -1) + menu.length) % menu.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); setDraft(menu[pick % menu.length].cmd + " "); return; }
      if (e.key === "Escape") { e.preventDefault(); setDraft(""); return; }
    }
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); post(); }
  };
  const tabKeys = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const next = FILTERS[(FILTERS.indexOf(filter) + (e.key === "ArrowRight" ? 1 : -1) + FILTERS.length) % FILTERS.length];
    setFilter(next);
    tabs.current?.querySelectorAll<HTMLElement>("[role=tab]")[FILTERS.indexOf(next)]?.focus();
  };
  const open = list.filter((c) => !c.resolved).length;
  const visible = list.filter((c) => matches(c, filter));

  return (
    <section className="yr-comments-panel" aria-label="Comments" data-still={reduced ? "" : undefined}>
      <div className="yr-comments-panel__head"><h3>Comments</h3><span>{open} open</span></div>
      <div className="yr-comments-panel__tabs" role="tablist" aria-label="Filter comments" ref={tabs} onKeyDown={tabKeys}>
        {FILTERS.map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} tabIndex={filter === f ? 0 : -1} className="yr-comments-panel__tab" onClick={() => setFilter(f)}>
            {f}<b>{list.filter((c) => matches(c, f)).length}</b>
          </button>
        ))}
        <span className="yr-comments-panel__ink" aria-hidden="true" style={{ width: ink.w, transform: `translateX(${ink.x}px)` }} />
      </div>
      <div className="yr-comments-panel__feed" ref={feed} role="tabpanel" aria-live="polite">
        {list.map((c, i) => {
          const state = runs[c.id];
          return (
            <div key={c.id} className="yr-comments-panel__row" data-hide={matches(c, filter) ? undefined : ""} style={{ "--i": i } as React.CSSProperties}
              aria-hidden={!matches(c, filter)} inert={!matches(c, filter)}>
              <div>
                <article className="yr-comments-panel__c" data-resolved={c.resolved ? "" : undefined}>
                  <span className="yr-comments-panel__av" style={{ background: c.author.color }} aria-hidden="true">{c.author.initials}</span>
                  <div className="yr-comments-panel__body">
                    <div className="yr-comments-panel__meta">
                      <strong>{c.author.name}</strong><time>{c.time}</time>
                      <button className="yr-comments-panel__resolve" aria-pressed={!!c.resolved} aria-label={c.resolved ? "Reopen comment" : "Resolve comment"}
                        onClick={() => setList((l) => l.map((x) => (x.id === c.id ? { ...x, resolved: !x.resolved } : x)))}><Check /></button>
                    </div>
                    {c.quote && <div className="yr-comments-panel__quote">{c.quote}</div>}
                    {c.text && <p>{c.text}</p>}
                    {c.command && (
                      <div className="yr-comments-panel__cmd">
                        <div className="yr-comments-panel__cmd-row">
                          <code><b>/edit</b> {c.command.instruction}</code>
                          <button className="yr-comments-panel__run" data-state={state} disabled={!!state} onClick={() => run(c)}>
                            {state === "done" ? <><Check />Applied</> : state === "running" ? "Running" : <><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5l12 7-12 7z" /></svg>Run</>}
                          </button>
                        </div>
                        {state === "running" && <div className="yr-comments-panel__progress" role="progressbar" aria-label="Running edit" />}
                        {state === "done" && (
                          <div className="yr-comments-panel__result" role="status">
                            {c.command.before ? <><del>{c.command.before}</del> → <ins>{c.command.after}</ins></> : `Atlas applied "${c.command.instruction}" to the document.`}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              </div>
            </div>
          );
        })}
        {!visible.length && <div className="yr-comments-panel__empty">No {filter.toLowerCase()} comments.</div>}
      </div>
      <div className="yr-comments-panel__composer">
        {showMenu && menu.length > 0 && (
          <ul className="yr-comments-panel__menu" role="listbox" aria-label="Commands">
            {menu.map((m, i) => (
              <li key={m.cmd} role="option" aria-selected={i === pick % menu.length} onPointerDown={(e) => { e.preventDefault(); setDraft(m.cmd + " "); }}>
                <code>{m.cmd}</code><span>{m.hint}</span>
              </li>
            ))}
          </ul>
        )}
        <textarea className="yr-comments-panel__input" rows={2} value={draft} aria-label="Write a comment" placeholder="Reply, or type / for commands"
          onChange={(e) => { setDraft(e.target.value); setPick(0); }} onKeyDown={keys} />
        <div className="yr-comments-panel__foot">
          <span>Enter to post · Shift Enter for a new line</span>
          <button className="yr-comments-panel__post" disabled={!draft.trim() || draft.trim() === "/edit"} onClick={post}>Post</button>
        </div>
      </div>
    </section>
  );
}

const MAYA: Person = { name: "Maya Chen", initials: "MC", color: "#2f7de1" };
const KENJI: Person = { name: "Kenji Ito", initials: "KI", color: "#1f9d6b" };
const SARA: Person = { name: "Sara Lund", initials: "SL", color: "#c2410c" };
const COMMENTS: Comment[] = [
  { id: "1", author: KENJI, time: "2h", quote: "We are excited to announce", text: "Can we open with the benefit instead of the announcement?" },
  { id: "2", author: SARA, time: "1h", text: "", command: { instruction: "shorten the second paragraph to two sentences", before: "Our sync engine, which we rebuilt from scratch over the last year…", after: "We rebuilt sync from scratch. It now takes under a second." } },
  { id: "3", author: MAYA, time: "45m", text: "Pricing table now matches the Contoso quote.", resolved: true },
  { id: "4", author: KENJI, time: "10m", quote: "available to all customers", text: "Only Team and Business plans at launch, right?" },
];

export function Demo() {
  return <CommentsPanel comments={COMMENTS} me={MAYA} />;
}
