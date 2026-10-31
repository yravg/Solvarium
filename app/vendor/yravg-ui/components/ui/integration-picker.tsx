// Integration picker: the integrations page of a command menu, with search, a service list and the picked service's connection shown on two tiles.
import { useId, useMemo, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-integration-picker { width: 100%; max-width: 680px; display: grid; grid-template-columns: 250px 1fr; grid-template-rows: auto 1fr; border: 1px solid var(--line); border-radius: 16px;
  background: var(--surface); color: var(--ink); font-family: var(--font); box-shadow: 0 30px 60px -30px rgba(0,0,0,.5); overflow: hidden; min-height: 400px;
  animation: yr-integration-picker-in 380ms cubic-bezier(.22,1,.36,1); }
.yr-integration-picker__search { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; padding: 12px 14px; border-bottom: 1px solid var(--line); color: var(--ink-faint); }
.yr-integration-picker__crumb { padding: 3px 8px; border-radius: 7px; font-size: 12px; font-weight: 600; color: var(--ink); background: color-mix(in srgb, var(--ink) 7%, transparent); }
.yr-integration-picker__input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--ink); font: inherit; font-size: 14px; }
.yr-integration-picker__input::placeholder { color: var(--ink-faint); }
.yr-integration-picker__list { list-style: none; margin: 0; padding: 6px; border-right: 1px solid var(--line); overflow: auto; max-height: 360px; }
.yr-integration-picker__item { display: flex; align-items: center; gap: 10px; padding: 8px; border-radius: 10px; cursor: pointer; font-size: 14px; transition: background 140ms ease;
  animation: yr-integration-picker-rise 320ms cubic-bezier(.22,1,.36,1) both; animation-delay: calc(var(--i) * 26ms); }
.yr-integration-picker__item:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-integration-picker__item[aria-selected="true"] { background: color-mix(in srgb, var(--accent) 14%, transparent); }
.yr-integration-picker__item small { display: block; font-size: 12px; color: var(--ink-faint); }
.yr-integration-picker__dot { margin-left: auto; width: 7px; height: 7px; border-radius: 99px; background: var(--ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ok) 20%, transparent); }
.yr-integration-picker__logo { display: grid; place-items: center; flex: none; width: 30px; height: 30px; border-radius: 8px; color: #fff; font-weight: 700; font-size: 14px; }
.yr-integration-picker__empty { padding: 20px 10px; font-size: 13px; color: var(--ink-faint); }
.yr-integration-picker__detail { padding: 22px; display: grid; align-content: start; gap: 18px; animation: yr-integration-picker-rise 360ms cubic-bezier(.22,1,.36,1); }
.yr-integration-picker__h { margin: 0; font-size: 17px; font-weight: 650; }
.yr-integration-picker__p { margin: 4px 0 0; font-size: 13px; color: var(--ink-dim); line-height: 1.5; }
.yr-integration-picker__tiles { display: grid; grid-template-columns: 1fr 64px 1fr; align-items: center; }
.yr-integration-picker__tile { display: grid; justify-items: center; gap: 8px; padding: 16px 10px; border: 1px solid var(--line); border-radius: 14px; text-align: center; font-size: 13px;
  background: color-mix(in srgb, var(--ink) 2%, transparent); transition: border-color 300ms ease, transform 400ms cubic-bezier(.34,1.56,.64,1); }
.yr-integration-picker__tile small { color: var(--ink-faint); font-size: 12px; }
.yr-integration-picker__tile .yr-integration-picker__logo { width: 40px; height: 40px; border-radius: 11px; font-size: 18px; }
.yr-integration-picker[data-state="connected"] .yr-integration-picker__tile { border-color: color-mix(in srgb, var(--ok) 45%, var(--line)); }
.yr-integration-picker[data-state="connecting"] .yr-integration-picker__tile:first-child { transform: translateX(4px); }
.yr-integration-picker[data-state="connecting"] .yr-integration-picker__tile:last-child { transform: translateX(-4px); }
.yr-integration-picker__wire { position: relative; height: 2px; margin: 0 -1px; background: repeating-linear-gradient(90deg, var(--line-strong) 0 5px, transparent 5px 9px); }
.yr-integration-picker[data-state="connecting"] .yr-integration-picker__wire { animation: yr-integration-picker-march 600ms linear infinite; background-size: 18px 2px;
  background-image: repeating-linear-gradient(90deg, var(--accent) 0 5px, transparent 5px 9px); }
.yr-integration-picker[data-state="connected"] .yr-integration-picker__wire { background: var(--ok); }
.yr-integration-picker__pulse { position: absolute; top: -3px; width: 8px; height: 8px; border-radius: 99px; background: var(--ok); opacity: 0; }
.yr-integration-picker[data-state="connected"] .yr-integration-picker__pulse { animation: yr-integration-picker-flow 2.2s cubic-bezier(.45,0,.55,1) infinite; }
.yr-integration-picker[data-state="connected"] .yr-integration-picker__pulse + .yr-integration-picker__pulse { animation-delay: 1.1s; }
.yr-integration-picker__status { position: absolute; left: 50%; top: -26px; transform: translateX(-50%); white-space: nowrap; font-size: 11px; font-weight: 600; color: var(--ink-faint); }
.yr-integration-picker[data-state="connected"] .yr-integration-picker__status { color: var(--ok); }
.yr-integration-picker__scopes { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; font-size: 13px; color: var(--ink-dim); }
.yr-integration-picker__scopes li { display: flex; gap: 8px; align-items: center; }
.yr-integration-picker__btn { justify-self: start; padding: 9px 16px; border-radius: 10px; border: 1px solid var(--accent); background: var(--accent); color: #fff; font: inherit; font-size: 14px;
  font-weight: 600; cursor: pointer; transition: transform 160ms ease, background 200ms ease, color 200ms ease, border-color 200ms ease; }
.yr-integration-picker__btn:active { transform: scale(.96); }
.yr-integration-picker__btn:disabled { opacity: .6; cursor: progress; }
.yr-integration-picker__btn[data-variant="quiet"] { background: transparent; border-color: var(--line-strong); color: var(--ink); }
.yr-integration-picker button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-integration-picker--reduced, .yr-integration-picker--reduced * { animation: none !important; transition: none !important; }
@keyframes yr-integration-picker-in { from { opacity: 0; transform: translateY(8px) scale(.985); } }
@keyframes yr-integration-picker-rise { from { opacity: 0; transform: translateY(6px); } }
@keyframes yr-integration-picker-march { to { background-position: 18px 0; } }
@keyframes yr-integration-picker-flow { 0% { left: 0; opacity: 0; } 15%, 85% { opacity: 1; } 100% { left: calc(100% - 8px); opacity: 0; } }
@media (max-width: 560px) { .yr-integration-picker { grid-template-columns: 1fr; } .yr-integration-picker__list { border-right: 0; border-bottom: 1px solid var(--line); max-height: 180px; } }
`;

export type Service = { id: string; name: string; category: string; letter: string; color: string; about: string; scopes: string[] };
export type IntegrationPickerProps = {
  services: Service[];
  /** The app the services connect to, shown on the left tile */
  app: { name: string; letter: string; color: string };
  connected: string[];
  /** Resolves when the connection is made */
  onConnect: (id: string) => Promise<void>;
  onDisconnect: (id: string) => void;
};

export function IntegrationPicker({ services, app, connected, onConnect, onDisconnect }: IntegrationPickerProps) {
  useCss("integration-picker", CSS);
  const reduced = useReducedMotion();
  const id = useId();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(services[0]?.id);
  const [busy, setBusy] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => services.filter((s) => (s.name + " " + s.category).toLowerCase().includes(q)), [services, q]);
  const s = services.find((x) => x.id === picked);
  const state = !s ? "none" : busy === s.id ? "connecting" : connected.includes(s.id) ? "connected" : "idle";

  const move = (d: number) => {
    if (!shown.length) return;
    const i = shown.findIndex((x) => x.id === picked);
    const n = shown[(i + d + shown.length) % shown.length];
    setPicked(n.id);
    document.getElementById(`${id}-${n.id}`)?.scrollIntoView({ block: "nearest" });
  };
  const connect = async (sv: Service) => {
    setBusy(sv.id);
    try { await onConnect(sv.id); } finally { setBusy(null); }
  };

  return (
    <div className={cx("yr-integration-picker", reduced && "yr-integration-picker--reduced")} data-state={state}>
      <div className="yr-integration-picker__search">
        <span className="yr-integration-picker__crumb">Integrations</span>
        <input className="yr-integration-picker__input" role="combobox" aria-expanded="true" aria-controls={`${id}-list`} aria-label="Search integrations"
          aria-activedescendant={picked && shown.some((x) => x.id === picked) ? `${id}-${picked}` : undefined}
          placeholder="Search services" value={query}
          onChange={(e) => { setQuery(e.target.value); const first = services.find((x) => (x.name + " " + x.category).toLowerCase().includes(e.target.value.trim().toLowerCase())); if (first) setPicked(first.id); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); move(e.key === "ArrowDown" ? 1 : -1); }
            else if (e.key === "Enter" && s && state === "idle") { e.preventDefault(); connect(s); }
            else if (e.key === "Escape" && query) { e.preventDefault(); setQuery(""); }
          }} />
        <span style={{ fontSize: 12 }}>{connected.length} connected</span>
      </div>
      <ul id={`${id}-list`} className="yr-integration-picker__list" role="listbox" aria-label="Services" key={q}>
        {shown.map((x, i) => (
          <li key={x.id} id={`${id}-${x.id}`} role="option" aria-selected={x.id === picked} className="yr-integration-picker__item" style={{ ["--i" as string]: i }}
            onClick={() => setPicked(x.id)}>
            <span className="yr-integration-picker__logo" style={{ background: x.color }} aria-hidden="true">{x.letter}</span>
            <span>{x.name}<small>{x.category}</small></span>
            {connected.includes(x.id) && <span className="yr-integration-picker__dot" aria-label="Connected" />}
          </li>
        ))}
        {!shown.length && <li className="yr-integration-picker__empty" role="presentation">No service matches "{query}"</li>}
      </ul>
      {s ? (
        <div className="yr-integration-picker__detail" key={s.id}>
          <div>
            <h3 className="yr-integration-picker__h">{s.name}</h3>
            <p className="yr-integration-picker__p">{s.about}</p>
          </div>
          <div className="yr-integration-picker__tiles">
            <div className="yr-integration-picker__tile">
              <span className="yr-integration-picker__logo" style={{ background: app.color }} aria-hidden="true">{app.letter}</span>
              <b>{app.name}</b><small>Your workspace</small>
            </div>
            <div className="yr-integration-picker__wire" aria-hidden="true">
              <span className="yr-integration-picker__status">{state === "connected" ? "Syncing" : state === "connecting" ? "Linking" : "Not linked"}</span>
              <span className="yr-integration-picker__pulse" /><span className="yr-integration-picker__pulse" />
            </div>
            <div className="yr-integration-picker__tile">
              <span className="yr-integration-picker__logo" style={{ background: s.color }} aria-hidden="true">{s.letter}</span>
              <b>{s.name}</b><small>{state === "connected" ? "Connected" : s.category}</small>
            </div>
          </div>
          <ul className="yr-integration-picker__scopes" aria-label="Access requested">
            {s.scopes.map((sc) => (
              <li key={sc}><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 7.5l2.5 2.5L11 4.5" fill="none" stroke="var(--ok)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>{sc}</li>
            ))}
          </ul>
          <div aria-live="polite" style={{ display: "contents" }}>
            {state === "connected"
              ? <button type="button" className="yr-integration-picker__btn" data-variant="quiet" onClick={() => onDisconnect(s.id)}>Disconnect {s.name}</button>
              : <button type="button" className="yr-integration-picker__btn" disabled={state === "connecting"} onClick={() => connect(s)}>{state === "connecting" ? "Connecting" : `Connect ${s.name}`}</button>}
          </div>
        </div>
      ) : <div className="yr-integration-picker__detail" />}
    </div>
  );
}

const SERVICES: Service[] = [
  { id: "nw", name: "Northwind", category: "Issue tracking", letter: "N", color: "#6d5bd0", about: "Turn conversations into tickets and keep their status in sync both ways.", scopes: ["Read and create issues", "Post status updates"] },
  { id: "ct", name: "Contoso", category: "Team chat", letter: "C", color: "#2f8f6f", about: "Send alerts to channels and reply from where your team already talks.", scopes: ["Post to chosen channels", "Read channel names"] },
  { id: "fb", name: "Fabrikam", category: "Storage", letter: "F", color: "#d0663a", about: "Attach files from shared drives and keep links up to date.", scopes: ["Read files you pick", "Create share links"] },
  { id: "ts", name: "Tailspin", category: "Calendar", letter: "T", color: "#2f6fd0", about: "Book meetings from a thread and see free time without leaving the app.", scopes: ["See free and busy times", "Create events"] },
  { id: "lw", name: "Litware", category: "CRM", letter: "L", color: "#b0457e", about: "Match people to accounts and log activity on the right record.", scopes: ["Read contacts and accounts", "Log activities"] },
  { id: "ad", name: "Adatum", category: "Payments", letter: "A", color: "#8b6b4a", about: "Show invoices and payment status next to each customer.", scopes: ["Read invoices", "Read payment status"] },
];

export function Demo() {
  const [connected, setConnected] = useState(["nw", "ct"]);
  return (
    <div style={{ width: 680, padding: 8 }}>
      <IntegrationPicker services={SERVICES} app={{ name: "Atlas", letter: "A", color: "#3b3b52" }} connected={connected}
        onConnect={(sid) => new Promise((res) => setTimeout(() => { setConnected((c) => [...c, sid]); res(); }, 1600))}
        onDisconnect={(sid) => setConnected((c) => c.filter((x) => x !== sid))} />
    </div>
  );
}
