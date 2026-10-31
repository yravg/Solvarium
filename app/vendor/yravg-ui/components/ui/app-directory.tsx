// App directory: browse integrations by category, search and filter them, and connect one through a short guided flow.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-app-directory { font-family: var(--font); color: var(--ink); background: var(--canvas); border: 1px solid var(--line); border-radius: 20px; max-width: 1180px; min-height: 640px;
  display: grid; grid-template-columns: 220px 1fr; position: relative; overflow: hidden; }
.yr-app-directory button:focus-visible, .yr-app-directory input:focus-visible, .yr-app-directory select:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-app-directory__side { padding: 22px 12px; border-right: 1px solid var(--line); display: grid; align-content: start; gap: 2px; }
.yr-app-directory__heading { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-faint); padding: 0 10px 8px; }
.yr-app-directory__cat { all: unset; box-sizing: border-box; cursor: pointer; display: flex; justify-content: space-between; padding: 8px 10px; border-radius: 9px; font-size: 13px; color: var(--ink-dim); position: relative; transition: color 160ms ease, background 160ms ease; }
.yr-app-directory__cat:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-app-directory__cat[aria-selected="true"] { color: var(--ink); background: color-mix(in srgb, var(--accent) 13%, transparent); font-weight: 550; }
.yr-app-directory__cat span:last-child { font-size: 12px; color: var(--ink-faint); font-variant-numeric: tabular-nums; }
.yr-app-directory__main { padding: 22px 24px; display: grid; gap: 16px; align-content: start; min-width: 0; }
.yr-app-directory__title { margin: 0; font-size: 22px; font-weight: 650; letter-spacing: -.01em; }
.yr-app-directory__sub { font-size: 13px; color: var(--ink-dim); margin-top: 4px; }
.yr-app-directory__tools { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
.yr-app-directory__search { flex: 1 1 240px; display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px; border-radius: 11px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-faint); transition: border-color 200ms ease, box-shadow 200ms ease; }
.yr-app-directory__search:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); }
.yr-app-directory__search input { all: unset; flex: 1; min-width: 0; font-size: 14px; color: var(--ink); }
.yr-app-directory__chip { all: unset; cursor: pointer; font-size: 12px; padding: 7px 12px; border-radius: 99px; border: 1px solid var(--line); color: var(--ink-dim); transition: all 180ms ease; }
.yr-app-directory__chip[aria-pressed="true"] { background: var(--ink); color: var(--canvas); border-color: var(--ink); }
.yr-app-directory__select { font: inherit; font-size: 13px; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 10px; height: 36px; padding: 0 10px; }
.yr-app-directory__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
.yr-app-directory__card { background: var(--surface); border: 1px solid var(--line); border-radius: 16px; padding: 16px; display: grid; gap: 12px; align-content: start;
  animation: yr-app-directory-in 480ms cubic-bezier(.22,1,.36,1) both; transition: transform 220ms cubic-bezier(.34,1.56,.64,1), box-shadow 220ms ease, border-color 220ms ease; }
.yr-app-directory__card:hover { transform: translateY(-3px); box-shadow: 0 18px 32px -22px rgba(0,0,0,.5); border-color: var(--line-strong); }
.yr-app-directory__top { display: flex; align-items: center; gap: 12px; }
.yr-app-directory__mark { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; color: #fff; font-weight: 700; font-size: 17px; flex: none; box-shadow: inset 0 -2px 0 rgba(0,0,0,.15); }
.yr-app-directory__name { font-size: 14px; font-weight: 600; }
.yr-app-directory__meta { font-size: 12px; color: var(--ink-faint); }
.yr-app-directory__desc { font-size: 13px; color: var(--ink-dim); line-height: 1.5; min-height: 40px; }
.yr-app-directory__foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.yr-app-directory__status { font-size: 12px; display: inline-flex; align-items: center; gap: 6px; color: var(--ok); }
.yr-app-directory__status i { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ok) 20%, transparent); }
.yr-app-directory__btn { all: unset; box-sizing: border-box; cursor: pointer; font-size: 13px; font-weight: 600; padding: 7px 14px; border-radius: 10px; border: 1px solid var(--line-strong); color: var(--ink); text-align: center;
  transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 180ms ease; }
.yr-app-directory__btn:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-app-directory__btn:active { transform: scale(.96); }
.yr-app-directory__btn--primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.yr-app-directory__btn--primary:hover { background: color-mix(in srgb, var(--accent) 88%, black); }
.yr-app-directory__btn[disabled] { opacity: .45; cursor: default; }
.yr-app-directory__empty { padding: 40px; text-align: center; color: var(--ink-faint); font-size: 14px; border: 1px dashed var(--line); border-radius: 16px; }
.yr-app-directory__scrim { position: absolute; inset: 0; background: color-mix(in srgb, var(--canvas) 55%, transparent); backdrop-filter: blur(4px); display: grid; place-items: center; padding: 16px; z-index: 5; animation: yr-app-directory-fade 240ms ease both; }
.yr-app-directory__dialog { width: min(420px, 100%); background: var(--surface); border: 1px solid var(--line); border-radius: 20px; padding: 22px; display: grid; gap: 16px; box-shadow: 0 40px 80px -30px rgba(0,0,0,.55);
  animation: yr-app-directory-pop 420ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-app-directory__pair { display: flex; align-items: center; justify-content: center; gap: 14px; padding: 6px 0; }
.yr-app-directory__link { width: 60px; height: 2px; background: repeating-linear-gradient(90deg, var(--line-strong) 0 6px, transparent 6px 10px); position: relative; overflow: hidden; }
.yr-app-directory__link[data-busy]::after { content: ""; position: absolute; top: -2px; width: 14px; height: 6px; border-radius: 99px; background: var(--accent); animation: yr-app-directory-travel 900ms cubic-bezier(.45,0,.55,1) infinite; }
.yr-app-directory__link[data-done] { background: var(--ok); }
.yr-app-directory__steps { display: flex; gap: 6px; }
.yr-app-directory__steps i { flex: 1; height: 4px; border-radius: 99px; background: var(--track); overflow: hidden; position: relative; }
.yr-app-directory__steps i::after { content: ""; position: absolute; inset: 0; background: var(--accent); transform: scaleX(var(--p, 0)); transform-origin: left; transition: transform 500ms cubic-bezier(.22,1,.36,1); }
.yr-app-directory__perm { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; color: var(--ink-dim); cursor: pointer; }
.yr-app-directory__perm input { accent-color: var(--accent); margin-top: 2px; }
.yr-app-directory__check { width: 54px; height: 54px; border-radius: 50%; background: color-mix(in srgb, var(--ok) 16%, transparent); color: var(--ok); display: grid; place-items: center; margin: 0 auto; animation: yr-app-directory-pop 520ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-app-directory__check path { stroke-dasharray: 30; stroke-dashoffset: 30; animation: yr-app-directory-draw 500ms 200ms ease forwards; }
@keyframes yr-app-directory-in { from { opacity: 0; transform: translateY(10px) scale(.98); } }
@keyframes yr-app-directory-fade { from { opacity: 0; } }
@keyframes yr-app-directory-pop { from { opacity: 0; transform: scale(.9) translateY(10px); } }
@keyframes yr-app-directory-travel { from { left: -14px; } to { left: 60px; } }
@keyframes yr-app-directory-draw { to { stroke-dashoffset: 0; } }
.yr-app-directory[data-reduced] * { animation: none !important; transition: none !important; }
.yr-app-directory[data-reduced] .yr-app-directory__check path { stroke-dashoffset: 0; }
@media (max-width: 760px) {
  .yr-app-directory { grid-template-columns: 1fr; }
  .yr-app-directory__side { display: flex; overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--line); padding: 12px; gap: 6px; }
  .yr-app-directory__heading { display: none; }
  .yr-app-directory__cat { white-space: nowrap; gap: 8px; }
  .yr-app-directory__main { padding: 16px; }
}
`;

export type App = { id: string; name: string; category: string; description: string; color: string; free: boolean; installs: number; scopes: string[]; connected?: boolean };
export type AppDirectoryProps = { apps: App[]; workspace?: string; onConnect?: (app: App) => void; onDisconnect?: (app: App) => void };

type Flow = { app: App; step: 0 | 1 | 2; agreed: boolean[] };

export function AppDirectory({ apps: initial, workspace = "Northwind", onConnect, onDisconnect }: AppDirectoryProps) {
  useCss("app-directory", CSS);
  const reduced = useReducedMotion();
  const [apps, setApps] = useState(initial);
  const [cat, setCat] = useState("All");
  const [query, setQuery] = useState("");
  const [show, setShow] = useState<"all" | "connected" | "free">("all");
  const [sort, setSort] = useState<"popular" | "name">("popular");
  const [flow, setFlow] = useState<Flow | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const cats = ["All", ...Array.from(new Set(initial.map((a) => a.category)))];
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const q = query.trim().toLowerCase();
  const list = apps
    .filter((a) => (cat === "All" || a.category === cat) && (show === "all" || (show === "connected" ? a.connected : a.free)) && (!q || `${a.name} ${a.description} ${a.category}`.toLowerCase().includes(q)))
    .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : b.installs - a.installs));

  const root = useRef<HTMLElement>(null);
  // Return focus to the opener, or to the same card's new button when connecting replaced it.
  const close = () => {
    const id = flow?.app.id;
    setFlow(null);
    requestAnimationFrame(() => (opener.current?.isConnected ? opener.current : root.current?.querySelector<HTMLElement>(`[data-app="${id}"] button`))?.focus());
  };
  const start = (a: App, e: React.MouseEvent<HTMLElement>) => { opener.current = e.currentTarget; setFlow({ app: a, step: 0, agreed: a.scopes.map(() => true) }); };
  const authorise = () => {
    if (!flow) return;
    setFlow({ ...flow, step: 1 });
    // Stand-in for the provider's consent round trip.
    setTimeout(() => {
      setApps((as) => as.map((a) => (a.id === flow.app.id ? { ...a, connected: true, installs: a.installs + 1 } : a)));
      setFlow((f) => (f ? { ...f, step: 2 } : f));
      onConnect?.(flow.app);
    }, reduced ? 0 : 1600);
  };
  const disconnect = (a: App) => { setApps((as) => as.map((x) => (x.id === a.id ? { ...x, connected: false } : x))); onDisconnect?.(a); };

  // Escape closes, Tab stays inside the dialog while it is open.
  useEffect(() => {
    if (!flow) return;
    dialog.current?.querySelector<HTMLElement>("button, input")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && flow.step !== 1) close();
      if (e.key !== "Tab" || !dialog.current) return;
      const f = Array.from(dialog.current.querySelectorAll<HTMLElement>("button:not([disabled]), input"));
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [flow?.step, !!flow]); // eslint-disable-line react-hooks/exhaustive-deps

  const onCatKey = (e: React.KeyboardEvent, i: number) => {
    const d = ["ArrowDown", "ArrowRight"].includes(e.key) ? 1 : ["ArrowUp", "ArrowLeft"].includes(e.key) ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + cats.length) % cats.length;
    setCat(cats[n]); tabs.current[n]?.focus();
  };

  return (
    <section ref={root} className="yr-app-directory" data-reduced={reduced ? "" : undefined} aria-label="App directory">
      <nav className="yr-app-directory__side" role="tablist" aria-orientation="vertical" aria-label="Categories">
        <div className="yr-app-directory__heading">Categories</div>
        {cats.map((c, i) => (
          <button key={c} ref={(el) => { tabs.current[i] = el; }} role="tab" aria-selected={cat === c} tabIndex={cat === c ? 0 : -1} className="yr-app-directory__cat" onClick={() => setCat(c)} onKeyDown={(e) => onCatKey(e, i)}>
            <span>{c}</span><span>{c === "All" ? apps.length : apps.filter((a) => a.category === c).length}</span>
          </button>
        ))}
      </nav>

      <div className="yr-app-directory__main" role="tabpanel" aria-label={`${cat} apps`}>
        <div>
          <h2 className="yr-app-directory__title">Integrations</h2>
          <div className="yr-app-directory__sub">Connect the tools {workspace} already uses. {apps.filter((a) => a.connected).length} connected.</div>
        </div>
        <div className="yr-app-directory__tools">
          <label className="yr-app-directory__search">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input type="search" placeholder="Search apps" aria-label="Search apps" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <div role="group" aria-label="Show" style={{ display: "flex", gap: 6 }}>
            {(["all", "connected", "free"] as const).map((s) => (
              <button key={s} className="yr-app-directory__chip" aria-pressed={show === s} onClick={() => setShow(s)}>{s === "all" ? "All" : s === "connected" ? "Connected" : "Free"}</button>
            ))}
          </div>
          <select className="yr-app-directory__select" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as "popular" | "name")}>
            <option value="popular">Most used</option>
            <option value="name">Name</option>
          </select>
        </div>

        <div className="yr-app-directory__grid" key={`${cat}-${show}-${sort}`}>
          {list.map((a, i) => (
            <article key={a.id} data-app={a.id} className="yr-app-directory__card" style={{ animationDelay: `${Math.min(i, 9) * 45}ms` }} aria-label={a.name}>
              <div className="yr-app-directory__top">
                <span className="yr-app-directory__mark" style={{ background: a.color }} aria-hidden="true">{a.name[0]}</span>
                <div>
                  <div className="yr-app-directory__name">{a.name}</div>
                  <div className="yr-app-directory__meta">{a.category} · {a.free ? "Free" : "Paid"} · {a.installs.toLocaleString("en-US")} teams</div>
                </div>
              </div>
              <div className="yr-app-directory__desc">{a.description}</div>
              <div className="yr-app-directory__foot">
                {a.connected ? (
                  <>
                    <span className="yr-app-directory__status"><i />Connected</span>
                    <button className="yr-app-directory__btn" onClick={() => disconnect(a)} aria-label={`Disconnect ${a.name}`}>Disconnect</button>
                  </>
                ) : (
                  <>
                    <span className="yr-app-directory__meta">{a.scopes.length} permissions</span>
                    <button className="yr-app-directory__btn yr-app-directory__btn--primary" onClick={(e) => start(a, e)} aria-label={`Connect ${a.name}`}>Connect</button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
        {!list.length && <div className="yr-app-directory__empty">No apps match. Try another category or clear the search.</div>}
      </div>

      {flow && (
        <div className="yr-app-directory__scrim" onPointerDown={(e) => { if (e.target === e.currentTarget && flow.step !== 1) close(); }}>
          <div className="yr-app-directory__dialog" role="dialog" aria-modal="true" aria-labelledby="yr-app-directory-dlg" ref={dialog}>
            <div className="yr-app-directory__steps" aria-hidden="true">
              {[0, 1, 2].map((s) => <i key={s} style={{ "--p": flow.step >= s ? 1 : 0 } as React.CSSProperties} />)}
            </div>
            <div className="yr-app-directory__pair" aria-hidden="true">
              <span className="yr-app-directory__mark" style={{ background: "var(--ink)", color: "var(--canvas)" }}>{workspace[0]}</span>
              <span className="yr-app-directory__link" data-busy={flow.step === 1 ? "" : undefined} data-done={flow.step === 2 ? "" : undefined} />
              <span className="yr-app-directory__mark" style={{ background: flow.app.color }}>{flow.app.name[0]}</span>
            </div>

            {flow.step === 0 && (
              <>
                <div>
                  <h3 id="yr-app-directory-dlg" style={{ margin: 0, fontSize: 17 }}>Connect {flow.app.name}</h3>
                  <div className="yr-app-directory__sub">{flow.app.name} will be able to:</div>
                </div>
                <div style={{ display: "grid", gap: 10 }}>
                  {flow.app.scopes.map((s, i) => (
                    <label key={s} className="yr-app-directory__perm">
                      <input type="checkbox" checked={flow.agreed[i]} onChange={() => setFlow({ ...flow, agreed: flow.agreed.map((v, j) => (j === i ? !v : v)) })} />{s}
                    </label>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                  <button className="yr-app-directory__btn" onClick={close}>Cancel</button>
                  <button className="yr-app-directory__btn yr-app-directory__btn--primary" disabled={!flow.agreed.every(Boolean)} onClick={authorise}>Allow and connect</button>
                </div>
              </>
            )}
            {flow.step === 1 && (
              <div style={{ textAlign: "center" }} role="status">
                <h3 id="yr-app-directory-dlg" style={{ margin: 0, fontSize: 17 }}>Connecting to {flow.app.name}</h3>
                <div className="yr-app-directory__sub">Waiting for {flow.app.name} to confirm access.</div>
              </div>
            )}
            {flow.step === 2 && (
              <>
                <div className="yr-app-directory__check" aria-hidden="true">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                </div>
                <div style={{ textAlign: "center" }} role="status">
                  <h3 id="yr-app-directory-dlg" style={{ margin: 0, fontSize: 17 }}>{flow.app.name} is connected</h3>
                  <div className="yr-app-directory__sub">Everyone in {workspace} can use it now.</div>
                </div>
                <button className="yr-app-directory__btn yr-app-directory__btn--primary" onClick={close}>Done</button>
              </>
            )}
            {flow.step === 0 && !flow.agreed.every(Boolean) && <div className="yr-app-directory__meta">All permissions are needed for this app to work.</div>}
          </div>
        </div>
      )}
    </section>
  );
}

const APPS: App[] = [
  { id: "chat", name: "Relay Chat", category: "Communication", description: "Post updates to channels and reply to threads without leaving your work.", color: "#6b5bd6", free: true, installs: 18420, scopes: ["Read channel names", "Post messages as the app"], connected: true },
  { id: "mail", name: "Postbox", category: "Communication", description: "Turn emails into tasks and send summaries to any inbox.", color: "#3a8fb7", free: true, installs: 9310, scopes: ["Read message subjects", "Send email on your behalf"] },
  { id: "drive", name: "Cloudshelf", category: "Storage", description: "Attach files from shared folders and keep versions in sync.", color: "#16a37f", free: true, installs: 15200, scopes: ["View files you pick", "Create shared links"] },
  { id: "vault", name: "Coldvault", category: "Storage", description: "Archive finished projects to long-term storage on a schedule.", color: "#5a6b7d", free: false, installs: 2140, scopes: ["Write to the archive", "Read project metadata"] },
  { id: "stats", name: "Lumen Analytics", category: "Analytics", description: "Chart usage and funnels next to the work that moves them.", color: "#d9783b", free: false, installs: 7810, scopes: ["Read event data", "Create dashboards"] },
  { id: "survey", name: "Pulsecheck", category: "Analytics", description: "Send short surveys and see answers roll in live.", color: "#b4489a", free: true, installs: 4630, scopes: ["Create surveys", "Read responses"] },
  { id: "repo", name: "Forge", category: "Developer", description: "Link commits and pull requests to tasks automatically.", color: "#2f3b4c", free: true, installs: 12890, scopes: ["Read repositories", "Post status checks"], connected: true },
  { id: "hooks", name: "Hookline", category: "Developer", description: "Send events to any endpoint with retries and signing.", color: "#4f6bed", free: true, installs: 5520, scopes: ["Send outgoing webhooks"] },
  { id: "books", name: "Ledgerly", category: "Finance", description: "Sync invoices and expenses with your accounting books.", color: "#1f8a5b", free: false, installs: 3970, scopes: ["Read invoices", "Create expense entries"] },
];

export function Demo() {
  return <AppDirectory apps={APPS} />;
}
