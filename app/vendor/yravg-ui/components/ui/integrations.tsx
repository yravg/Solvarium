// App directory: a sticky header with search, categories and a connected filter, over app cards that connect, sync and disconnect.
import { useEffect, useRef, useState } from "react";
import { useCss } from "../_shared";
import { AppShell, Avatar, Icon, Menu, Switch, Tabs, k, useShell } from "./app-shell";

const CSS = `
.yr-integrations { position: relative; padding: 0 24px 40px; }
@media (max-width: 760px) { .yr-integrations { padding: 0 14px 32px; } }
.yr-integrations__head { position: sticky; top: 0; z-index: 3; margin: 0 -24px; padding: 18px 24px 0; background: color-mix(in srgb, var(--surface) 88%, transparent); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); transition: box-shadow 240ms; }
@media (max-width: 760px) { .yr-integrations__head { margin: 0 -14px; padding: 14px 14px 0; } }
.yr-integrations__head[data-stuck] { box-shadow: 0 10px 20px -18px rgba(0,0,0,.5); }
.yr-integrations__intro { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; margin-bottom: 12px; }
.yr-integrations__intro p { flex: 1 1 260px; margin: 0; font-size: 13.5px; color: var(--ink-dim); }
.yr-integrations__intro p b { color: var(--ink); font-weight: 600; font-variant-numeric: tabular-nums; }
.yr-integrations__intro .yr-app-shell__field { width: 240px; }
.yr-integrations__only { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--ink-dim); }
.yr-integrations__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; margin: 18px 0 0; padding: 0; list-style: none; }
.yr-integrations__card { display: flex; flex-direction: column; gap: 10px; padding: 16px; border: 1px solid var(--line); border-radius: 14px; background: var(--surface); transition: transform 280ms cubic-bezier(.22,1,.36,1), box-shadow 280ms, border-color 200ms; animation: yr-app-shell-rise 500ms cubic-bezier(.22,1,.36,1) both; }
.yr-integrations__card:hover { transform: translateY(-2px); box-shadow: 0 16px 30px -20px rgba(0,0,0,.45); }
.yr-integrations__card[data-state=on] { border-color: color-mix(in srgb, var(--ok) 40%, var(--line)); }
.yr-integrations__top { display: flex; align-items: center; gap: 12px; }
.yr-integrations__top b { display: block; font-size: 14px; font-weight: 600; }
.yr-integrations__top small { font-size: 12px; color: var(--ink-faint); }
.yr-integrations__card p { flex: 1; margin: 0; font-size: 13px; line-height: 1.5; color: var(--ink-dim); }
.yr-integrations__foot { display: flex; align-items: center; gap: 8px; min-height: 32px; }
.yr-integrations__status { flex: 1; display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--ok); font-weight: 500; }
.yr-integrations__status svg { animation: yr-integrations-pop 420ms cubic-bezier(.34,1.56,.64,1); }
.yr-integrations__status small { color: var(--ink-faint); font-weight: 400; }
@keyframes yr-integrations-pop { from { transform: scale(0); } }
.yr-integrations__spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid color-mix(in srgb, currentColor 25%, transparent); border-top-color: currentColor; animation: yr-integrations-spin 700ms linear infinite; }
@keyframes yr-integrations-spin { to { transform: rotate(360deg); } }
.yr-integrations__none { display: grid; justify-items: center; gap: 8px; padding: 56px 16px; text-align: center; font-size: 13px; color: var(--ink-dim); animation: yr-app-shell-rise 420ms cubic-bezier(.22,1,.36,1); }
.yr-integrations__none b { font-size: 15px; color: var(--ink); }
`;

type App = { name: string; cat: string; text: string };
const APPS: App[] = [
  { name: "Relay Chat", cat: "communication", text: "Post updates and answer questions in team channels." },
  { name: "Fabrikam Mail", cat: "communication", text: "Read threads, draft replies and file attachments." },
  { name: "Tailspin Support", cat: "communication", text: "Turn support tickets into tasks with full history." },
  { name: "Northwind Drive", cat: "storage", text: "Search, preview and share every file in your drive." },
  { name: "Litware Vault", cat: "storage", text: "Keep contracts and records with retention rules." },
  { name: "Atlas Notes", cat: "productivity", text: "Meeting notes that become action items automatically." },
  { name: "Adatum Calendar", cat: "productivity", text: "See availability and hold time for reviews." },
  { name: "Adatum Forms", cat: "productivity", text: "Collect answers and send them to a sheet." },
  { name: "Tailspin CI", cat: "developer", text: "Build status and failed checks in your project feed." },
  { name: "Litware Code", cat: "developer", text: "Link pull requests to tasks and release notes." },
  { name: "Contoso CRM", cat: "sales", text: "Sync companies, deals and contacts both ways." },
  { name: "Contoso Ads", cat: "sales", text: "Campaign spend and results next to your pipeline." },
  { name: "Fabrikam Pay", cat: "finance", text: "Invoices, payouts and refunds in one ledger view." },
];
const CATS = [["all", "All"], ["communication", "Communication"], ["storage", "Storage"], ["productivity", "Productivity"], ["developer", "Developer"], ["sales", "Sales"], ["finance", "Finance"]];
type State = "off" | "busy" | "on";

export function Integrations() {
  useCss("integrations", CSS);
  const { notify } = useShell();
  const head = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  const [cat, setCat] = useState("all");
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState(false);
  const [state, setState] = useState<Record<string, State>>({ "Relay Chat": "on", "Northwind Drive": "on", "Adatum Calendar": "on", "Contoso CRM": "on" });
  const [synced, setSynced] = useState<Record<string, string>>({});

  useEffect(() => {
    // The page scrolls in the wide layout, the whole area in the narrow one.
    const scrollers = [".yr-app-shell__page", ".yr-app-shell__area"].map((sel) => head.current?.closest<HTMLElement>(sel)).filter((el): el is HTMLElement => !!el);
    const onScroll = (e: Event) => setStuck((e.currentTarget as HTMLElement).scrollTop > 4);
    scrollers.forEach((el) => el.addEventListener("scroll", onScroll, { passive: true }));
    return () => scrollers.forEach((el) => el.removeEventListener("scroll", onScroll));
  }, []);

  const s = (n: string): State => state[n] ?? "off";
  const set = (n: string, v: State) => setState((x) => ({ ...x, [n]: v }));
  const connect = (n: string) => {
    set(n, "busy");
    setTimeout(() => { set(n, "on"); setSynced((x) => ({ ...x, [n]: "just now" })); notify(`${n} connected`); }, 1200);
  };
  const act = (n: string, a: string) => {
    if (a === "sync") {
      setSynced((x) => ({ ...x, [n]: "syncing" }));
      setTimeout(() => setSynced((x) => ({ ...x, [n]: "just now" })), 1400);
    } else if (a === "settings") notify(`Settings for ${n} open in a side panel`);
    else { set(n, "off"); notify(`${n} disconnected`, () => set(n, "on")); }
  };
  const q = query.trim().toLowerCase();
  const inCat = (a: App) => (cat === "all" || a.cat === cat) && (!only || s(a.name) === "on");
  const shown = APPS.filter((a) => inCat(a) && (a.name.toLowerCase().includes(q) || a.text.toLowerCase().includes(q)));
  const count = (c: string) => APPS.filter((a) => (c === "all" || a.cat === c) && (!only || s(a.name) === "on")).length;
  const connected = APPS.filter((a) => s(a.name) === "on").length;

  return (
    <div className="yr-integrations">
      <div ref={head} className="yr-integrations__head" data-stuck={stuck || undefined}>
        <div className="yr-integrations__intro">
          <p>Connect Northwind to the tools your team already uses. <b>{connected}</b> of {APPS.length} connected.</p>
          <label className="yr-integrations__only"><Switch label="Connected only" checked={only} onChange={setOnly} />Connected only</label>
          <label className={k("field")}>
            <Icon name="search" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search apps" aria-label="Search apps" onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }} />
          </label>
        </div>
        <Tabs label="Categories" value={cat} onChange={setCat} tabs={CATS.map(([id, label]) => ({ id, label, count: count(id) }))} />
      </div>

      {shown.length ? (
        <ul key={cat + only} className="yr-integrations__grid" aria-label="Apps">
          {shown.map((a, i) => {
            const st = s(a.name);
            return (
              <li key={a.name} className="yr-integrations__card" data-state={st} style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}>
                <div className="yr-integrations__top">
                  <Avatar name={a.name} square size={40} letter={a.name[0]} />
                  <span><b>{a.name}</b><small>{CATS.find(([id]) => id === a.cat)![1]}</small></span>
                </div>
                <p>{a.text}</p>
                <div className="yr-integrations__foot" aria-live="polite">
                  {st === "on" ? (
                    <>
                      <span className="yr-integrations__status">
                        {synced[a.name] === "syncing" ? <><span className="yr-integrations__spin" />Syncing</> : <><Icon name="check" size={14} />Connected<small>· synced {synced[a.name] ?? "2h ago"}</small></>}
                      </span>
                      <Menu label={`${a.name} options`} iconOnly triggerClass={k("iconbtn")} trigger={<Icon name="more" />} align="end" onSelect={(id) => act(a.name, id)}
                        items={[{ id: "sync", label: "Sync now", icon: "reload" }, { id: "settings", label: "Settings", icon: "gear" }, { id: "-", label: "" }, { id: "off", label: "Disconnect", icon: "x", danger: true }]} />
                    </>
                  ) : (
                    <button type="button" className={k("btn")} data-primary={st === "off" || undefined} disabled={st === "busy"} onClick={() => connect(a.name)} aria-label={`Connect ${a.name}`}>
                      {st === "busy" ? <><span className="yr-integrations__spin" />Connecting</> : <><Icon name="plus" size={14} />Connect</>}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="yr-integrations__none">
          <b>No apps match{q ? ` “${query.trim()}”` : ""}</b>
          <span>{only ? "Turn off Connected only to see every app." : "Ask your admin to add the app you need."}</span>
          <button type="button" className={k("btn")} onClick={() => (only ? setOnly(false) : notify("Request sent to your workspace admin"))}>{only ? "Show all apps" : "Request an app"}</button>
        </div>
      )}
    </div>
  );
}

export function Demo() {
  return (
    <AppShell active="integrations" title="Integrations">
      <Integrations />
    </AppShell>
  );
}
