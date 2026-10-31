// Settings with tabs: workspace, members, API keys and billing (plan, usage, payment method, plan comparison, invoices).
import { useState } from "react";
import { useCss, useReducedMotion } from "../_shared";
import { AppShell, Avatar, Switch, Tabs, useShell } from "./app-shell";

const CSS = `
.yr-settings-billing { container-type: inline-size; color: var(--ink); font-family: var(--font); font-size: 14px; padding: 4px 24px 28px; }
.yr-settings-billing :is(button, input, select):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-settings-billing__tabs { margin-bottom: 18px; border-bottom: 1px solid var(--line); }
.yr-settings-billing__panel { display: grid; gap: 16px; max-width: 860px; animation: yr-settings-billing-in 420ms cubic-bezier(.22,1,.36,1) both; }
@keyframes yr-settings-billing-in { from { opacity: 0; transform: translateY(6px); } }
.yr-settings-billing__card { border: 1px solid var(--line); border-radius: 14px; background: var(--surface); padding: 18px; display: grid; gap: 14px; }
.yr-settings-billing__card h3 { margin: 0; font-size: 15px; font-weight: 600; }
.yr-settings-billing__card > p, .yr-settings-billing__hint { margin: -8px 0 0; font-size: 13px; color: var(--ink-dim); }
.yr-settings-billing__hint { margin: 0; font-size: 12px; }
.yr-settings-billing__row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.yr-settings-billing__spacer { flex: 1; }
.yr-settings-billing__field { display: grid; gap: 6px; font-size: 13px; font-weight: 500; }
.yr-settings-billing__fields { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.yr-settings-billing__input { font: inherit; font-size: 13px; font-weight: 400; color: var(--ink); background: var(--surface); border: 1px solid var(--line); border-radius: 9px; padding: 8px 10px; width: 100%; box-sizing: border-box; transition: border-color 160ms, box-shadow 160ms; }
.yr-settings-billing__input:hover { border-color: var(--line-strong); }
.yr-settings-billing__input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); outline: none; }
.yr-settings-billing__input[aria-invalid="true"] { border-color: var(--danger); }
.yr-settings-billing__prefix { display: flex; align-items: center; border: 1px solid var(--line); border-radius: 9px; overflow: hidden; }
.yr-settings-billing__prefix span { padding: 0 10px; font-size: 13px; color: var(--ink-dim); background: var(--track); align-self: stretch; display: grid; place-items: center; font-weight: 400; }
.yr-settings-billing__prefix .yr-settings-billing__input { border: 0; border-radius: 0; }
.yr-settings-billing__btn { font: inherit; font-size: 13px; font-weight: 500; border-radius: 9px; padding: 7px 12px; cursor: pointer; border: 1px solid var(--line); background: var(--surface); color: var(--ink); white-space: nowrap; transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms, opacity 160ms; }
.yr-settings-billing__btn:hover { background: color-mix(in srgb, var(--ink) 5%, var(--surface)); }
.yr-settings-billing__btn:active { transform: scale(.96); }
.yr-settings-billing__btn:disabled { opacity: .45; cursor: default; transform: none; }
.yr-settings-billing__btn--primary { background: var(--accent); border-color: var(--accent); color: white; }
.yr-settings-billing__btn--primary:hover { background: color-mix(in srgb, var(--accent) 88%, black); }
.yr-settings-billing__btn--ghost { border-color: transparent; background: none; color: var(--ink-dim); }
.yr-settings-billing__btn--danger { color: var(--danger); }
.yr-settings-billing__swatches { display: flex; gap: 8px; }
.yr-settings-billing__swatch { width: 26px; height: 26px; border-radius: 8px; border: 2px solid transparent; cursor: pointer; transition: transform 200ms cubic-bezier(.34,1.56,.64,1); }
.yr-settings-billing__swatch:hover { transform: scale(1.1); }
.yr-settings-billing__swatch[aria-checked="true"] { border-color: var(--surface); box-shadow: 0 0 0 2px var(--ink); }
.yr-settings-billing__logo { width: 52px; height: 52px; border-radius: 14px; display: grid; place-items: center; font-size: 22px; font-weight: 700; color: white; transition: background 300ms; }
.yr-settings-billing__toggle { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 10px 0; border-top: 1px solid var(--line); }
.yr-settings-billing__toggle b { font-weight: 500; font-size: 13px; display: block; }
.yr-settings-billing__toggle span { font-size: 12px; color: var(--ink-dim); }
.yr-settings-billing__list { list-style: none; margin: 0; padding: 0; }
.yr-settings-billing__list > li { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid var(--line); flex-wrap: wrap; animation: yr-settings-billing-in 380ms cubic-bezier(.22,1,.36,1) both; }
.yr-settings-billing__who { display: grid; min-width: 0; flex: 1; }
.yr-settings-billing__who b { font-weight: 500; font-size: 13px; }
.yr-settings-billing__who span { font-size: 12px; color: var(--ink-dim); overflow: hidden; text-overflow: ellipsis; }
.yr-settings-billing__tag { font-size: 11px; padding: 2px 8px; border-radius: 99px; background: var(--track); color: var(--ink-dim); }
.yr-settings-billing__mono { font-family: var(--mono); font-size: 12px; }
.yr-settings-billing__reveal { display: flex; gap: 8px; align-items: center; padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, var(--ok) 10%, var(--surface)); border: 1px solid color-mix(in srgb, var(--ok) 35%, var(--line)); flex-wrap: wrap; }
.yr-settings-billing__reveal code { font-family: var(--mono); font-size: 12px; flex: 1; word-break: break-all; }
.yr-settings-billing__plan { display: grid; grid-template-columns: 1fr auto; gap: 6px 16px; align-items: center; }
.yr-settings-billing__price { font-size: 26px; font-weight: 600; letter-spacing: -.02em; }
.yr-settings-billing__price small { font-size: 13px; font-weight: 400; color: var(--ink-dim); }
.yr-settings-billing__meters { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
.yr-settings-billing__meter { display: grid; gap: 6px; font-size: 12px; color: var(--ink-dim); }
.yr-settings-billing__meter b { font-size: 15px; color: var(--ink); font-weight: 600; font-variant-numeric: tabular-nums; }
.yr-settings-billing__bar { height: 6px; border-radius: 6px; background: var(--track); overflow: hidden; }
.yr-settings-billing__bar i { display: block; height: 100%; border-radius: inherit; background: var(--accent); transform-origin: left; animation: yr-settings-billing-grow 900ms cubic-bezier(.22,1,.36,1) both; }
.yr-settings-billing__bar i[data-high] { background: var(--warn); }
@keyframes yr-settings-billing-grow { from { transform: scaleX(0); } }
.yr-settings-billing__cardmark { width: 46px; height: 30px; border-radius: 6px; background: linear-gradient(135deg, var(--ink), color-mix(in srgb, var(--ink) 55%, var(--accent))); position: relative; }
.yr-settings-billing__cardmark::after { content: ""; position: absolute; left: 6px; top: 8px; width: 10px; height: 8px; border-radius: 2px; background: color-mix(in srgb, var(--warn) 80%, white); }
.yr-settings-billing__plans { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.yr-settings-billing__tier { border: 1px solid var(--line); border-radius: 14px; padding: 16px; display: grid; gap: 10px; align-content: start; transition: border-color 200ms, transform 240ms cubic-bezier(.34,1.56,.64,1), box-shadow 240ms; }
.yr-settings-billing__tier:hover { transform: translateY(-2px); box-shadow: 0 12px 28px -18px rgba(0,0,0,.4); }
.yr-settings-billing__tier[data-current] { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 14%, transparent); }
.yr-settings-billing__tier ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; font-size: 13px; color: var(--ink-dim); }
.yr-settings-billing__tier li::before { content: "✓"; color: var(--ok); margin-right: 8px; }
.yr-settings-billing__seg { display: inline-flex; padding: 3px; border-radius: 10px; background: var(--track); }
.yr-settings-billing__seg button { font: inherit; font-size: 12px; border: 0; border-radius: 8px; padding: 5px 12px; background: none; color: var(--ink-dim); cursor: pointer; }
.yr-settings-billing__seg button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 1px 2px rgba(0,0,0,.15); }
.yr-settings-billing__table { width: 100%; border-collapse: collapse; font-size: 13px; }
.yr-settings-billing__table th { text-align: left; font-weight: 500; font-size: 12px; color: var(--ink-dim); padding: 0 8px 8px 0; }
.yr-settings-billing__table td { padding: 9px 8px 9px 0; border-top: 1px solid var(--line); font-variant-numeric: tabular-nums; }
.yr-settings-billing__paid { color: var(--ok); font-size: 12px; font-weight: 500; }
.yr-settings-billing[data-reduced] * { animation: none !important; transition: none !important; }
@container (max-width: 700px) {
  .yr-settings-billing { padding: 4px 12px 20px; }
  .yr-settings-billing__fields, .yr-settings-billing__meters, .yr-settings-billing__plans { grid-template-columns: 1fr; }
  .yr-settings-billing__table th:nth-child(2), .yr-settings-billing__table td:nth-child(2) { display: none; }
}
`;

const P = "yr-settings-billing";
const c = (...parts: string[]) => parts.map((p) => `${P}__${p}`).join(" ");
const SWATCHES = ["var(--accent)", "var(--ok)", "var(--warn)", "var(--danger)", "var(--ink)"];
const ROLES = ["Owner", "Admin", "Member", "Viewer"];
const TIERS = [
  { id: "starter", name: "Starter", month: 0, seats: 5, runs: "1,000", perks: ["5 seats", "1,000 agent runs", "Community support"] },
  { id: "team", name: "Team", month: 24, seats: 25, runs: "10,000", perks: ["Up to 25 seats", "10,000 agent runs", "Shared agents and briefs", "Email support"] },
  { id: "business", name: "Business", month: 49, seats: 200, runs: "50,000", perks: ["Up to 200 seats", "50,000 agent runs", "SSO and audit log", "Priority support"] },
];
type Member = { name: string; email: string; role: string; pending?: boolean };
type Key = { id: string; name: string; tail: string; created: string; used: string };
const randKey = () => "nw_" + Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Workspace() {
  const { notify } = useShell();
  const saved = { name: "Northwind", slug: "northwind", zone: "Europe/Amsterdam", color: SWATCHES[0], digest: true, agents: true, guests: false };
  const [ws, setWs] = useState(saved);
  const [base, setBase] = useState(saved);
  const dirty = JSON.stringify(ws) !== JSON.stringify(base);
  const set = <K extends keyof typeof ws>(key: K, v: (typeof ws)[K]) => setWs((w) => ({ ...w, [key]: v }));
  const slugOk = /^[a-z0-9-]{3,}$/.test(ws.slug);
  return (
    <div className={c("panel")} role="tabpanel" aria-label="Workspace">
      <section className={c("card")}>
        <h3>General</h3>
        <div className={c("row")}>
          <span className={c("logo")} style={{ background: ws.color }} aria-hidden="true">{(ws.name.trim()[0] ?? "N").toUpperCase()}</span>
          <div style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 13, fontWeight: 500 }} id="yr-sb-color">Workspace colour</span>
            <div className={c("swatches")} role="radiogroup" aria-labelledby="yr-sb-color">
              {SWATCHES.map((s, i) => <button key={s} type="button" role="radio" aria-checked={ws.color === s} aria-label={["Blue", "Green", "Amber", "Red", "Ink"][i]} className={c("swatch")} style={{ background: s }} onClick={() => set("color", s)} />)}
            </div>
          </div>
        </div>
        <div className={c("fields")}>
          <label className={c("field")}>Name<input className={c("input")} value={ws.name} onChange={(e) => set("name", e.target.value)} /></label>
          <label className={c("field")}>Address
            <div className={c("prefix")}><span>app.northwind.test/</span><input className={c("input")} value={ws.slug} aria-invalid={!slugOk} onChange={(e) => set("slug", e.target.value.toLowerCase())} /></div>
            {!slugOk && <span className={c("hint")} style={{ color: "var(--danger)" }}>Use 3 or more lowercase letters, digits or dashes.</span>}
          </label>
          <label className={c("field")}>Time zone
            <select className={c("input")} value={ws.zone} onChange={(e) => set("zone", e.target.value)}>
              {["Europe/Amsterdam", "America/New_York", "America/Los_Angeles", "Asia/Singapore"].map((z) => <option key={z}>{z}</option>)}
            </select></label>
        </div>
      </section>
      <section className={c("card")}>
        <h3>Preferences</h3>
        {([["digest", "Weekly digest", "A Monday summary of runs, spend and new members"], ["agents", "Agents can draft emails", "Drafts always wait for a person before sending"], ["guests", "Allow guest access", "Guests see only the projects they are invited to"]] as const).map(([key, title, sub]) => (
          <div key={key} className={c("toggle")}><div><b>{title}</b><span>{sub}</span></div><Switch checked={ws[key]} onChange={(v) => set(key, v)} label={title} /></div>
        ))}
      </section>
      <div className={c("row")}>
        <span className={c("spacer")} />
        <button type="button" className={c("btn", "btn--ghost")} disabled={!dirty} onClick={() => setWs(base)}>Discard</button>
        <button type="button" className={c("btn", "btn--primary")} disabled={!dirty || !slugOk || !ws.name.trim()} onClick={() => { setBase(ws); notify("Workspace settings saved"); }}>Save changes</button>
      </div>
    </div>
  );
}

function Members() {
  const { notify } = useShell();
  const [list, setList] = useState<Member[]>([
    { name: "Dana Reyes", email: "dana@northwind.test", role: "Owner" },
    { name: "Sam Okafor", email: "sam@northwind.test", role: "Admin" },
    { name: "Lee Park", email: "lee@northwind.test", role: "Member" },
    { name: "Mia Novak", email: "mia@northwind.test", role: "Member" },
    { name: "Tom Wu", email: "tom@contoso.test", role: "Viewer", pending: true },
  ]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Member");
  const valid = EMAIL.test(email) && !list.some((m) => m.email === email.toLowerCase());
  const invite = () => {
    if (!valid) return;
    const e = email.toLowerCase();
    setList((l) => [...l, { name: e.split("@")[0].replace(/\W/g, " ").replace(/\b\w/g, (x) => x.toUpperCase()), email: e, role, pending: true }]);
    setEmail(""); notify(`Invite sent to ${e}`);
  };
  const remove = (m: Member) => { const before = list; setList((l) => l.filter((x) => x !== m)); notify(`${m.name} removed`, () => setList(before)); };
  return (
    <div className={c("panel")} role="tabpanel" aria-label="Members">
      <section className={c("card")}>
        <h3>Invite people</h3>
        <form className={c("row")} onSubmit={(e) => { e.preventDefault(); invite(); }}>
          <input className={c("input")} style={{ flex: "1 1 220px", width: "auto" }} type="email" placeholder="name@company.com" aria-label="Email address" value={email}
            aria-invalid={email !== "" && !valid} onChange={(e) => setEmail(e.target.value)} />
          <select className={c("input")} style={{ width: "auto" }} aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)}>{ROLES.slice(1).map((r) => <option key={r}>{r}</option>)}</select>
          <button className={c("btn", "btn--primary")} disabled={!valid}>Send invite</button>
        </form>
        {email !== "" && !valid && <span className={c("hint")}>{EMAIL.test(email) ? "This person is already in the workspace." : "Enter a full email address."}</span>}
      </section>
      <section className={c("card")}>
        <h3>{list.filter((m) => !m.pending).length} members · {list.filter((m) => m.pending).length} pending</h3>
        <ul className={c("list")}>
          {list.map((m) => (
            <li key={m.email}>
              <Avatar name={m.name} size={32} />
              <div className={c("who")}><b>{m.name}</b><span>{m.email}</span></div>
              {m.pending && <span className={c("tag")}>Invite pending</span>}
              <select className={c("input")} style={{ width: "auto" }} aria-label={`Role for ${m.name}`} value={m.role} disabled={m.role === "Owner"}
                onChange={(e) => { const r = e.target.value; setList((l) => l.map((x) => (x === m ? { ...x, role: r } : x))); notify(`${m.name} is now ${r.toLowerCase()}`); }}>
                {(m.role === "Owner" ? ROLES : ROLES.slice(1)).map((r) => <option key={r}>{r}</option>)}
              </select>
              <button type="button" className={c("btn", "btn--ghost")} disabled={m.role === "Owner"} aria-label={`Remove ${m.name}`} onClick={() => remove(m)}>Remove</button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Keys() {
  const { notify } = useShell();
  const [keys, setKeys] = useState<Key[]>([
    { id: "k1", name: "Production server", tail: "9f2a", created: "Aug 12, 2026", used: "2 minutes ago" },
    { id: "k2", name: "Nightly export job", tail: "51c0", created: "Sep 3, 2026", used: "Yesterday" },
  ]);
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const create = () => {
    const value = randKey();
    setKeys((k) => [{ id: value, name: name.trim() || "Untitled key", tail: value.slice(-4), created: "Oct 27, 2026", used: "Never" }, ...k]);
    setFresh(value); setName("");
  };
  const revoke = (key: Key) => { const before = keys; setKeys((k) => k.filter((x) => x !== key)); notify(`Key "${key.name}" revoked`, () => setKeys(before)); };
  const copy = (v: string) => { navigator.clipboard?.writeText(v).catch(() => {}); notify("Key copied to clipboard"); };
  return (
    <div className={c("panel")} role="tabpanel" aria-label="API keys">
      <section className={c("card")}>
        <h3>Create a key</h3>
        <p>Keys act as the workspace. Store them in your secret manager, never in code.</p>
        <form className={c("row")} onSubmit={(e) => { e.preventDefault(); create(); }}>
          <input className={c("input")} style={{ flex: "1 1 220px", width: "auto" }} placeholder="Key name, for example Staging" aria-label="Key name" value={name} onChange={(e) => setName(e.target.value)} />
          <button className={c("btn", "btn--primary")}>Create key</button>
        </form>
        {fresh && (
          <div className={c("reveal")} role="status">
            <code>{fresh}</code>
            <button type="button" className={c("btn")} onClick={() => copy(fresh)}>Copy</button>
            <button type="button" className={c("btn", "btn--ghost")} onClick={() => setFresh(null)}>Done</button>
            <span className={c("hint")} style={{ flexBasis: "100%" }}>This is the only time the full key is shown.</span>
          </div>
        )}
      </section>
      <section className={c("card")}>
        <h3>Active keys</h3>
        {!keys.length && <span className={c("hint")}>No active keys.</span>}
        <ul className={c("list")}>
          {keys.map((key) => (
            <li key={key.id}>
              <div className={c("who")}><b>{key.name}</b><span>Created {key.created} · last used {key.used}</span></div>
              <span className={c("mono")}>nw_••••••••{key.tail}</span>
              <button type="button" className={c("btn", "btn--danger")} onClick={() => revoke(key)}>Revoke</button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Billing() {
  const { notify } = useShell();
  const [plan, setPlan] = useState("team");
  const [yearly, setYearly] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [editCard, setEditCard] = useState(false);
  const [card, setCard] = useState({ tail: "4242", exp: "08/28" });
  const [num, setNum] = useState("");
  const [exp, setExp] = useState("");
  const tier = TIERS.find((t) => t.id === plan)!;
  const seats = 18;
  const price = (t: (typeof TIERS)[number]) => (yearly ? Math.round(t.month * 0.8) : t.month);
  const digits = num.replace(/\D/g, "");
  const cardOk = digits.length >= 12 && digits.length <= 19 && /^(0[1-9]|1[0-2])\/\d\d$/.test(exp);
  const invoices = [["INV-2026-10", "Oct 1, 2026", 432], ["INV-2026-09", "Sep 1, 2026", 408], ["INV-2026-08", "Aug 1, 2026", 408], ["INV-2026-07", "Jul 1, 2026", 384]] as const;
  const download = (id: string, date: string, amount: number) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`Northwind workspace\nInvoice ${id}\nDate ${date}\nTeam plan, ${seats} seats\nTotal $${amount}.00\nStatus paid\n`], { type: "text/plain" }));
    a.download = `${id}.txt`; a.click(); URL.revokeObjectURL(a.href);
  };
  const meters = [["Seats", seats, tier.seats], ["Agent runs", 7420, Number(tier.runs.replace(",", ""))], ["Storage", 38, 100]] as const;
  return (
    <div className={c("panel")} role="tabpanel" aria-label="Billing">
      <section className={c("card")}>
        <div className={c("plan")}>
          <div><h3>{tier.name} plan</h3><span className={c("hint")}>{seats} seats · renews Nov 1, 2026 · billed {yearly ? "yearly" : "monthly"}</span></div>
          <div className={c("price")}>${price(tier) * seats}<small> / month</small></div>
        </div>
        <div className={c("meters")}>
          {meters.map(([label, used, max]) => {
            const pct = Math.min(100, (used / max) * 100);
            return (
              <div key={label} className={c("meter")}>
                <span>{label}</span>
                <b>{used.toLocaleString("en-US")}{label === "Storage" ? " GB" : ""} <span style={{ fontWeight: 400, color: "var(--ink-dim)", fontSize: 12 }}>of {max.toLocaleString("en-US")}{label === "Storage" ? " GB" : ""}</span></b>
                <div className={c("bar")} role="progressbar" aria-label={`${label} used`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i data-high={pct > 70 ? "" : undefined} style={{ width: `${pct}%` }} /></div>
              </div>
            );
          })}
        </div>
      </section>

      <section className={c("card")}>
        <h3>Payment method</h3>
        {!editCard ? (
          <div className={c("row")}>
            <span className={c("cardmark")} aria-hidden="true" />
            <div className={c("who")}><b>Card ending {card.tail}</b><span>Expires {card.exp} · billing email finance@northwind.test</span></div>
            <button type="button" className={c("btn")} onClick={() => setEditCard(true)}>Replace</button>
          </div>
        ) : (
          <form className={c("fields")} onSubmit={(e) => { e.preventDefault(); if (!cardOk) return; setCard({ tail: digits.slice(-4), exp }); setEditCard(false); setNum(""); setExp(""); notify("Payment method updated"); }}>
            <label className={c("field")}>Card number<input className={c("input")} inputMode="numeric" autoComplete="off" placeholder="1234 5678 9012 3456" value={num}
              onChange={(e) => setNum(e.target.value.replace(/[^\d ]/g, "").slice(0, 23))} /></label>
            <label className={c("field")}>Expiry<input className={c("input")} placeholder="MM/YY" value={exp} aria-invalid={exp.length === 5 && !/^(0[1-9]|1[0-2])\/\d\d$/.test(exp)}
              onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(0, 4); setExp(d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d); }} /></label>
            <div className={c("row")} style={{ gridColumn: "1 / -1" }}>
              <span className={c("hint")}>Preview only: card details stay in this page.</span>
              <span className={c("spacer")} />
              <button type="button" className={c("btn", "btn--ghost")} onClick={() => setEditCard(false)}>Cancel</button>
              <button className={c("btn", "btn--primary")} disabled={!cardOk}>Save card</button>
            </div>
          </form>
        )}
      </section>

      <section className={c("card")}>
        <div className={c("row")}>
          <h3>Compare plans</h3><span className={c("spacer")} />
          <div className={c("seg")} role="group" aria-label="Billing period">
            <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>Monthly</button>
            <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>Yearly · save 20%</button>
          </div>
        </div>
        <div className={c("plans")}>
          {TIERS.map((t) => (
            <div key={t.id} className={c("tier")} data-current={plan === t.id ? "" : undefined}>
              <div className={c("row")}><b>{t.name}</b>{plan === t.id && <span className={c("tag")}>Current</span>}</div>
              <div className={c("price")}>${price(t)}<small> / seat / month</small></div>
              <ul>{t.perks.map((p) => <li key={p}>{p}</li>)}</ul>
              {plan === t.id ? <button type="button" className={c("btn")} disabled>Your plan</button>
                : confirm === t.id ? (
                  <div className={c("row")}>
                    <button type="button" className={c("btn", "btn--primary")} onClick={() => { setPlan(t.id); setConfirm(null); notify(`Moved to ${t.name}. The change shows on your next invoice.`); }}>Confirm</button>
                    <button type="button" className={c("btn", "btn--ghost")} onClick={() => setConfirm(null)}>Cancel</button>
                  </div>
                ) : <button type="button" className={c("btn", t.month > tier.month ? "btn--primary" : "btn")} onClick={() => setConfirm(t.id)}>{t.month > tier.month ? "Upgrade" : "Downgrade"}</button>}
              {confirm === t.id && t.seats < seats && <span className={c("hint")} style={{ color: "var(--danger)" }}>{t.name} allows {t.seats} seats; you use {seats}.</span>}
            </div>
          ))}
        </div>
      </section>

      <section className={c("card")}>
        <h3>Invoices</h3>
        <table className={c("table")}>
          <thead><tr><th>Invoice</th><th>Date</th><th>Amount</th><th>Status</th><th aria-label="Download" /></tr></thead>
          <tbody>{invoices.map(([id, date, amount]) => (
            <tr key={id}>
              <td className={c("mono")}>{id}</td><td>{date}</td><td>${amount.toFixed(2)}</td><td><span className={c("paid")}>Paid</span></td>
              <td style={{ textAlign: "right" }}><button type="button" className={c("btn", "btn--ghost")} aria-label={`Download ${id}`} onClick={() => download(id, date, amount)}>Download</button></td>
            </tr>
          ))}</tbody>
        </table>
      </section>
    </div>
  );
}

const TABS = [{ id: "workspace", label: "Workspace" }, { id: "members", label: "Members" }, { id: "keys", label: "API keys" }, { id: "billing", label: "Billing" }];

export function SettingsBilling({ initialTab = "billing" }: { initialTab?: string }) {
  useCss("settings-billing", CSS);
  const reduced = useReducedMotion();
  const [tab, setTab] = useState(initialTab);
  return (
    <div className={P} data-reduced={reduced ? "" : undefined}>
      <Tabs className={c("tabs")} tabs={TABS} value={tab} onChange={setTab} label="Settings sections" />
      {/* Panels stay mounted so unsaved edits survive a tab switch. */}
      <div hidden={tab !== "workspace"}><Workspace /></div>
      <div hidden={tab !== "members"}><Members /></div>
      <div hidden={tab !== "keys"}><Keys /></div>
      <div hidden={tab !== "billing"}><Billing /></div>
    </div>
  );
}

export function Demo() {
  return <AppShell active="settings" title="Settings"><SettingsBilling /></AppShell>;
}
