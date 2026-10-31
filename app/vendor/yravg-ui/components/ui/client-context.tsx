// Client context: a workspace per client with live numbers and a shared timeline you can search, filter and add to.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-client-context { font-family: var(--font); color: var(--ink); background: var(--canvas); border: 1px solid var(--line); border-radius: 20px;
  display: grid; grid-template-columns: 240px 1fr; min-height: 640px; max-width: 1180px; overflow: hidden; }
.yr-client-context__side { border-right: 1px solid var(--line); background: var(--surface); padding: 18px 12px; display: grid; align-content: start; gap: 4px; }
.yr-client-context__label { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-faint); padding: 0 10px 8px; }
.yr-client-context__client { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 10px; padding: 9px 10px; border-radius: 12px; cursor: pointer;
  font-size: 14px; color: var(--ink-dim); transition: background 200ms ease, color 200ms ease, transform 160ms cubic-bezier(.34,1.56,.64,1); }
.yr-client-context__client:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); color: var(--ink); }
.yr-client-context__client:active { transform: scale(.98); }
.yr-client-context__client[aria-selected="true"] { background: color-mix(in srgb, var(--accent) 14%, transparent); color: var(--ink); }
.yr-client-context__client:focus-visible, .yr-client-context button:focus-visible, .yr-client-context input:focus-visible, .yr-client-context textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-client-context__mark { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; font-weight: 700; font-size: 13px; color: #fff; flex: none; }
.yr-client-context__sub { font-size: 12px; color: var(--ink-faint); }
.yr-client-context__main { padding: 22px 24px; display: grid; gap: 18px; align-content: start; min-width: 0; }
.yr-client-context__head { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.yr-client-context__title { font-size: 20px; font-weight: 650; margin: 0; }
.yr-client-context__live { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--ok); padding: 3px 9px; border-radius: 99px;
  background: color-mix(in srgb, var(--ok) 12%, transparent); }
.yr-client-context__dot { width: 6px; height: 6px; border-radius: 50%; background: var(--ok); animation: yr-client-context-pulse 1.8s ease-in-out infinite; }
@keyframes yr-client-context-pulse { 50% { opacity: .3; transform: scale(.7); } }
.yr-client-context__stats { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 12px; }
.yr-client-context__stat { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 14px 16px; animation: yr-client-context-in 520ms cubic-bezier(.22,1,.36,1) both; }
.yr-client-context__stat-label { font-size: 12px; color: var(--ink-dim); }
.yr-client-context__stat-value { font-size: 24px; font-weight: 650; font-variant-numeric: tabular-nums; margin-top: 6px; }
.yr-client-context__delta { font-size: 12px; margin-top: 2px; font-variant-numeric: tabular-nums; }
.yr-client-context__bar { height: 4px; border-radius: 99px; background: var(--track); margin-top: 10px; overflow: hidden; }
.yr-client-context__bar > i { display: block; height: 100%; background: var(--accent); border-radius: inherit; transition: width 700ms cubic-bezier(.22,1,.36,1); }
.yr-client-context__panel { background: var(--surface); border: 1px solid var(--line); border-radius: 16px; display: grid; min-width: 0; }
.yr-client-context__tools { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; padding: 14px 16px; border-bottom: 1px solid var(--line); }
.yr-client-context__search { flex: 1 1 200px; display: flex; align-items: center; gap: 8px; padding: 0 10px; height: 34px; border-radius: 10px; border: 1px solid var(--line); background: var(--canvas); color: var(--ink-faint); }
.yr-client-context__search input { all: unset; flex: 1; font-size: 13px; color: var(--ink); min-width: 0; }
.yr-client-context__chips { display: flex; gap: 6px; flex-wrap: wrap; }
.yr-client-context__chip { all: unset; cursor: pointer; font-size: 12px; padding: 6px 11px; border-radius: 99px; border: 1px solid var(--line); color: var(--ink-dim); transition: all 180ms ease; }
.yr-client-context__chip[aria-pressed="true"] { background: var(--ink); color: var(--canvas); border-color: var(--ink); }
.yr-client-context__compose { display: flex; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--line); align-items: flex-end; }
.yr-client-context__compose textarea { flex: 1; resize: none; font: inherit; font-size: 13px; color: var(--ink); background: var(--canvas); border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; min-height: 20px; }
.yr-client-context__btn { all: unset; cursor: pointer; font-size: 13px; font-weight: 550; height: 34px; padding: 0 14px; border-radius: 10px; display: inline-flex; align-items: center; gap: 6px;
  border: 1px solid var(--line); color: var(--ink); transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms ease; }
.yr-client-context__btn:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-client-context__btn:active { transform: scale(.96); }
.yr-client-context__btn--primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.yr-client-context__btn--primary:hover { background: color-mix(in srgb, var(--accent) 88%, black); }
.yr-client-context__btn[disabled] { opacity: .45; cursor: default; }
.yr-client-context__list { list-style: none; margin: 0; padding: 8px 16px 16px; display: grid; max-height: 300px; overflow: auto; }
.yr-client-context__item { display: grid; grid-template-columns: 32px 1fr auto; gap: 12px; padding: 12px 0; position: relative; animation: yr-client-context-in 460ms cubic-bezier(.22,1,.36,1) both; }
.yr-client-context__item + .yr-client-context__item { border-top: 1px solid var(--line); }
.yr-client-context__icon { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink-dim); }
.yr-client-context__item-title { font-size: 13px; font-weight: 550; }
.yr-client-context__item-body { font-size: 13px; color: var(--ink-dim); margin-top: 2px; }
.yr-client-context__time { font-size: 12px; color: var(--ink-faint); white-space: nowrap; }
.yr-client-context__empty { padding: 28px 0; text-align: center; font-size: 13px; color: var(--ink-faint); }
@keyframes yr-client-context-in { from { opacity: 0; transform: translateY(8px); } }
.yr-client-context[data-reduced] *, .yr-client-context[data-reduced] *::before { animation: none !important; transition: none !important; }
@media (max-width: 720px) {
  .yr-client-context { grid-template-columns: 1fr; }
  .yr-client-context__side { border-right: 0; border-bottom: 1px solid var(--line); display: flex; overflow-x: auto; }
  .yr-client-context__label { display: none; }
  .yr-client-context__stats { grid-template-columns: 1fr; }
}
`;

export type Kind = "note" | "file" | "call" | "email";
export type Entry = { id: number; kind: Kind; title: string; body: string; when: string; by: string };
export type Client = { id: string; name: string; plan: string; color: string; mrr: number; tickets: number; health: number; entries: Entry[] };

const KINDS: { key: Kind | "all"; label: string }[] = [
  { key: "all", label: "All" }, { key: "note", label: "Notes" }, { key: "file", label: "Files" }, { key: "call", label: "Calls" }, { key: "email", label: "Email" },
];

function Icon({ kind }: { kind: Kind }) {
  const d = {
    note: "M5 4h10l4 4v12H5z M14 4v5h5 M8 13h8 M8 17h5",
    file: "M8 12V7a4 4 0 0 1 8 0v8a6 6 0 0 1-12 0V9",
    call: "M6 4h3l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v3a2 2 0 0 1-2 2A15 15 0 0 1 4 6a2 2 0 0 1 2-2z",
    email: "M4 6h16v12H4z M4 7l8 6 8-6",
  }[kind];
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

/** Tween a number toward its target so changes roll instead of jumping. */
function useRoll(target: number, reduced: boolean) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reduced) { from.current = target; setV(target); return; }
    const start = performance.now(), a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 700), e = 1 - Math.pow(1 - k, 3);
      const n = a + (target - a) * e;
      from.current = n; setV(n);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);
  return v;
}

function Stat({ label, value, format, delta, fill, reduced, i }: { label: string; value: number; format: (n: number) => string; delta: string; fill: number; reduced: boolean; i: number }) {
  const shown = useRoll(value, reduced);
  return (
    <div className="yr-client-context__stat" style={{ animationDelay: `${i * 70}ms` }}>
      <div className="yr-client-context__stat-label">{label}</div>
      <div className="yr-client-context__stat-value" aria-live="polite">{format(shown)}</div>
      <div className="yr-client-context__delta" style={{ color: delta.startsWith("-") ? "var(--danger)" : "var(--ok)" }}>{delta}</div>
      <div className="yr-client-context__bar"><i style={{ width: `${Math.max(4, Math.min(100, fill))}%` }} /></div>
    </div>
  );
}

export type ClientContextProps = { clients: Client[]; live?: boolean; me?: string };

export function ClientContext({ clients: initial, live = true, me = "You" }: ClientContextProps) {
  useCss("client-context", CSS);
  const reduced = useReducedMotion();
  const [clients, setClients] = useState(initial);
  const [active, setActive] = useState(initial[0]?.id);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<Kind | "all">("all");
  const [draft, setDraft] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const client = clients.find((c) => c.id === active) ?? clients[0];

  // Live numbers drift a little every few seconds, like a feed would; paused when motion is reduced.
  useEffect(() => {
    if (!live || reduced) return;
    const t = setInterval(() => setClients((cs) => cs.map((c) => ({
      ...c,
      mrr: Math.round(c.mrr + (Math.random() - 0.35) * 180),
      tickets: Math.max(0, c.tickets + (Math.random() < 0.5 ? -1 : 1)),
      health: Math.max(40, Math.min(99, c.health + Math.round((Math.random() - 0.45) * 3))),
    }))), 3200);
    return () => clearInterval(t);
  }, [live, reduced]);

  const add = (kind: Kind, title: string, body: string) => setClients((cs) => cs.map((c) => c.id !== client.id ? c : {
    ...c, entries: [{ id: Date.now(), kind, title, body, when: "Just now", by: me }, ...c.entries],
  }));
  const addNote = () => { if (!draft.trim()) return; add("note", `Note from ${me}`, draft.trim()); setDraft(""); setKind("all"); };
  const onFiles = (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) add("file", f.name, `${Math.max(1, Math.round(f.size / 1024))} KB shared with the team`);
    if (fileRef.current) fileRef.current.value = "";
    setKind("all");
  };

  const q = query.trim().toLowerCase();
  const shown = client.entries.filter((e) => (kind === "all" || e.kind === kind) && (!q || `${e.title} ${e.body} ${e.by}`.toLowerCase().includes(q)));
  const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    const dir = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const n = (i + dir + clients.length) % clients.length;
    setActive(clients[n].id); tabs.current[n]?.focus();
  };

  return (
    <section className="yr-client-context" data-reduced={reduced ? "" : undefined} aria-label="Client workspace">
      <nav className="yr-client-context__side" role="tablist" aria-orientation="vertical" aria-label="Clients">
        <div className="yr-client-context__label">Clients</div>
        {clients.map((c, i) => (
          <button key={c.id} ref={(el) => { tabs.current[i] = el; }} role="tab" aria-selected={c.id === client.id} tabIndex={c.id === client.id ? 0 : -1}
            className="yr-client-context__client" onClick={() => setActive(c.id)} onKeyDown={(e) => onTabKey(e, i)}>
            <span className="yr-client-context__mark" style={{ background: c.color }}>{c.name[0]}</span>
            <span><div>{c.name}</div><div className="yr-client-context__sub">{c.plan}</div></span>
          </button>
        ))}
      </nav>

      <div className="yr-client-context__main" role="tabpanel" aria-label={client.name}>
        <header className="yr-client-context__head">
          <span className="yr-client-context__mark" style={{ background: client.color, width: 40, height: 40, borderRadius: 12, fontSize: 17 }}>{client.name[0]}</span>
          <div style={{ flex: 1 }}>
            <h2 className="yr-client-context__title">{client.name}</h2>
            <div className="yr-client-context__sub">{client.plan} plan, {client.entries.length} shared items</div>
          </div>
          {live && <span className="yr-client-context__live"><span className="yr-client-context__dot" />Live</span>}
        </header>

        <div className="yr-client-context__stats" key={client.id}>
          <Stat i={0} reduced={reduced} label="Monthly revenue" value={client.mrr} format={money} delta="+4.2% this month" fill={client.mrr / 300} />
          <Stat i={1} reduced={reduced} label="Open tickets" value={client.tickets} format={(n) => String(Math.round(n))} delta={client.tickets > 6 ? "-2 since Monday" : "+1 since Monday"} fill={client.tickets * 8} />
          <Stat i={2} reduced={reduced} label="Health score" value={client.health} format={(n) => `${Math.round(n)} / 100`} delta={client.health >= 70 ? "+3 points" : "-5 points"} fill={client.health} />
        </div>

        <div className="yr-client-context__panel">
          <div className="yr-client-context__tools">
            <label className="yr-client-context__search">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input type="search" placeholder="Search the timeline" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the timeline" />
            </label>
            <div className="yr-client-context__chips" role="group" aria-label="Filter by type">
              {KINDS.map((k) => (
                <button key={k.key} className="yr-client-context__chip" aria-pressed={kind === k.key} onClick={() => setKind(k.key)}>{k.label}</button>
              ))}
            </div>
          </div>

          <div className="yr-client-context__compose">
            <textarea rows={1} value={draft} placeholder={`Add a note for ${client.name}`} aria-label="New note" onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addNote(); } }} />
            <input ref={fileRef} type="file" multiple hidden onChange={(e) => onFiles(e.target.files)} />
            <button className="yr-client-context__btn" onClick={() => fileRef.current?.click()} aria-label="Attach files">
              <Icon kind="file" /> File
            </button>
            <button className="yr-client-context__btn yr-client-context__btn--primary" onClick={addNote} disabled={!draft.trim()}>Add note</button>
          </div>

          <ul className="yr-client-context__list" aria-label="Shared context timeline">
            {shown.map((e, i) => (
              <li key={e.id} className="yr-client-context__item" style={{ animationDelay: `${Math.min(i, 6) * 50}ms` }}>
                <span className="yr-client-context__icon"><Icon kind={e.kind} /></span>
                <div style={{ minWidth: 0 }}>
                  <div className="yr-client-context__item-title">{e.title}</div>
                  <div className="yr-client-context__item-body">{e.body}</div>
                  <div className="yr-client-context__sub" style={{ marginTop: 4 }}>{e.by}</div>
                </div>
                <span className="yr-client-context__time">{e.when}</span>
              </li>
            ))}
            {!shown.length && <li className="yr-client-context__empty">Nothing matches this search or filter.</li>}
          </ul>
        </div>
      </div>
    </section>
  );
}

const SAMPLE: Client[] = [
  { id: "nw", name: "Northwind", plan: "Enterprise", color: "#4f6bed", mrr: 24800, tickets: 7, health: 86, entries: [
    { id: 1, kind: "call", title: "Quarterly check-in", body: "Agreed to pilot the reporting module with two regional teams.", when: "2h ago", by: "Maya Chen" },
    { id: 2, kind: "file", title: "Renewal terms v3.pdf", body: "412 KB shared with the team", when: "Yesterday", by: "Jonas Weber" },
    { id: 3, kind: "note", title: "Procurement contact changed", body: "Invoices now go to the central finance inbox.", when: "Mon", by: "Maya Chen" },
    { id: 4, kind: "email", title: "Re: SSO rollout", body: "Their IT team confirmed the test tenant is ready.", when: "Last week", by: "Priya Nair" },
  ] },
  { id: "ct", name: "Contoso", plan: "Growth", color: "#16a37f", mrr: 9200, tickets: 3, health: 72, entries: [
    { id: 5, kind: "email", title: "Onboarding schedule", body: "Training sessions booked for the 14th and 16th.", when: "4h ago", by: "Leo Martins" },
    { id: 6, kind: "note", title: "Wants usage exports", body: "Asked for a weekly CSV of seat activity.", when: "Tue", by: "Leo Martins" },
  ] },
  { id: "fb", name: "Fabrikam", plan: "Starter", color: "#d9783b", mrr: 3100, tickets: 9, health: 54, entries: [
    { id: 7, kind: "call", title: "Escalation review", body: "Latency issue traced to an old integration; fix scheduled.", when: "1h ago", by: "Sam Okafor" },
    { id: 8, kind: "file", title: "Incident timeline.xlsx", body: "88 KB shared with the team", when: "Yesterday", by: "Sam Okafor" },
    { id: 9, kind: "note", title: "Champion on leave", body: "Route questions to the deputy until the 30th.", when: "Fri", by: "Priya Nair" },
  ] },
];

export function Demo() {
  return <ClientContext clients={SAMPLE} />;
}
