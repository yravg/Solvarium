// Pricing section: a monthly / yearly switch rolls the prices, three plan cards, and details that fold open.
import { useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-pricing-plans { font-family: var(--font); color: var(--ink); background: var(--canvas); border: 1px solid var(--line); border-radius: 20px; max-width: 1180px; padding: 40px 28px; display: grid; gap: 28px; justify-items: center; }
.yr-pricing-plans button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-pricing-plans__intro { text-align: center; max-width: 520px; display: grid; gap: 8px; }
.yr-pricing-plans__eyebrow { font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: var(--accent); font-weight: 600; }
.yr-pricing-plans__title { margin: 0; font-size: 32px; line-height: 1.15; font-weight: 700; letter-spacing: -.02em; }
.yr-pricing-plans__lead { margin: 0; color: var(--ink-dim); font-size: 15px; }
.yr-pricing-plans__switch { display: inline-flex; align-items: center; gap: 12px; font-size: 14px; }
.yr-pricing-plans__seg { position: relative; display: inline-grid; grid-template-columns: 1fr 1fr; padding: 4px; border-radius: 99px; background: var(--track); }
.yr-pricing-plans__seg button { all: unset; cursor: pointer; position: relative; z-index: 1; padding: 8px 18px; border-radius: 99px; font-size: 14px; font-weight: 550; text-align: center; color: var(--ink-dim); transition: color 240ms ease; }
.yr-pricing-plans__seg button[aria-checked="true"] { color: var(--ink); }
.yr-pricing-plans__thumb { position: absolute; top: 4px; bottom: 4px; left: 4px; width: calc(50% - 4px); border-radius: 99px; background: var(--surface); box-shadow: 0 2px 6px rgba(0,0,0,.18);
  transition: transform 460ms cubic-bezier(.34,1.56,.64,1); }
.yr-pricing-plans__seg[data-yearly] .yr-pricing-plans__thumb { transform: translateX(100%); }
.yr-pricing-plans__save { font-size: 12px; font-weight: 600; color: var(--ok); background: color-mix(in srgb, var(--ok) 14%, transparent); padding: 4px 10px; border-radius: 99px; transition: transform 300ms cubic-bezier(.34,1.56,.64,1), opacity 300ms ease; }
.yr-pricing-plans__save[data-dim] { opacity: .5; transform: scale(.94); }
.yr-pricing-plans__cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; width: 100%; align-items: start; }
.yr-pricing-plans__card { position: relative; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; padding: 24px; display: grid; gap: 16px;
  animation: yr-pricing-plans-in 620ms cubic-bezier(.22,1,.36,1) both; transition: transform 260ms cubic-bezier(.34,1.56,.64,1), box-shadow 260ms ease, border-color 260ms ease; }
.yr-pricing-plans__card:hover { transform: translateY(-4px); box-shadow: 0 24px 40px -28px rgba(0,0,0,.5); }
.yr-pricing-plans__card[data-featured] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent), 0 30px 60px -36px color-mix(in srgb, var(--accent) 70%, transparent);
  background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 8%, var(--surface)), var(--surface) 40%); }
.yr-pricing-plans__tag { position: absolute; top: -11px; left: 24px; font-size: 11px; font-weight: 600; letter-spacing: .04em; color: #fff; background: var(--accent); padding: 4px 10px; border-radius: 99px; }
.yr-pricing-plans__name { font-size: 16px; font-weight: 650; }
.yr-pricing-plans__desc { font-size: 13px; color: var(--ink-dim); margin-top: 4px; min-height: 36px; }
.yr-pricing-plans__price { display: flex; align-items: flex-end; gap: 6px; }
.yr-pricing-plans__amount { display: inline-flex; font-size: 42px; font-weight: 700; letter-spacing: -.03em; line-height: 1; font-variant-numeric: tabular-nums; }
.yr-pricing-plans__digit { display: inline-block; height: 1em; overflow: hidden; position: relative; }
.yr-pricing-plans__reel { display: flex; flex-direction: column; transition: transform 700ms cubic-bezier(.34,1.3,.64,1); }
.yr-pricing-plans__reel span { height: 1em; display: block; }
.yr-pricing-plans__per { font-size: 13px; color: var(--ink-dim); padding-bottom: 5px; }
.yr-pricing-plans__billed { font-size: 12px; color: var(--ink-faint); min-height: 16px; }
.yr-pricing-plans__cta { all: unset; box-sizing: border-box; cursor: pointer; text-align: center; padding: 11px 16px; border-radius: 12px; font-size: 14px; font-weight: 600; border: 1px solid var(--line-strong); color: var(--ink);
  transition: transform 180ms cubic-bezier(.34,1.56,.64,1), background 200ms ease; display: flex; justify-content: center; gap: 8px; align-items: center; }
.yr-pricing-plans__cta:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-pricing-plans__cta:active { transform: scale(.97); }
.yr-pricing-plans__card[data-featured] .yr-pricing-plans__cta { background: var(--accent); border-color: var(--accent); color: #fff; }
.yr-pricing-plans__card[data-featured] .yr-pricing-plans__cta:hover { background: color-mix(in srgb, var(--accent) 88%, black); }
.yr-pricing-plans__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 9px; font-size: 13px; }
.yr-pricing-plans__list li { display: flex; gap: 9px; align-items: flex-start; color: var(--ink-dim); }
.yr-pricing-plans__list svg { flex: none; margin-top: 1px; color: var(--ok); }
.yr-pricing-plans__more { all: unset; cursor: pointer; font-size: 13px; font-weight: 550; color: var(--ink); display: inline-flex; align-items: center; gap: 6px; border-radius: 6px; }
.yr-pricing-plans__more svg { transition: transform 320ms cubic-bezier(.34,1.56,.64,1); }
.yr-pricing-plans__more[aria-expanded="true"] svg { transform: rotate(180deg); }
.yr-pricing-plans__fold { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 420ms cubic-bezier(.22,1,.36,1), opacity 300ms ease; opacity: 0; }
.yr-pricing-plans__fold[data-open] { grid-template-rows: 1fr; opacity: 1; }
.yr-pricing-plans__fold > div { overflow: hidden; }
.yr-pricing-plans__group { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-faint); margin: 4px 0 8px; }
.yr-pricing-plans__foot { font-size: 13px; color: var(--ink-faint); text-align: center; }
@keyframes yr-pricing-plans-in { from { opacity: 0; transform: translateY(16px) scale(.98); } }
.yr-pricing-plans[data-reduced] * { animation: none !important; transition: none !important; }
@media (max-width: 860px) { .yr-pricing-plans__cards { grid-template-columns: 1fr; max-width: 440px; } .yr-pricing-plans { padding: 28px 16px; } .yr-pricing-plans__title { font-size: 26px; } }
`;

export type Plan = { id: string; name: string; description: string; monthly: number; yearly: number; features: string[]; details: { group: string; items: string[] }[]; featured?: boolean; cta: string };
export type PricingPlansProps = { plans: Plan[]; title?: string; lead?: string; onChoose?: (plan: Plan, cycle: "monthly" | "yearly") => void };

const Check = () => <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" /></svg>;

/** A price whose digits roll like a counter; the plain number stays readable to screen readers. */
function Rolling({ value }: { value: number }) {
  const digits = String(value).split("");
  return (
    <span className="yr-pricing-plans__amount">
      <span aria-hidden="true" style={{ display: "inline-flex" }}>
        $
        {digits.map((d, i) => (
          <span key={digits.length - i} className="yr-pricing-plans__digit">
            <span className="yr-pricing-plans__reel" style={{ transform: `translateY(-${Number(d)}em)`, transitionDelay: `${i * 60}ms` }}>
              {"0123456789".split("").map((n) => <span key={n}>{n}</span>)}
            </span>
          </span>
        ))}
      </span>
      <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>${value}</span>
    </span>
  );
}

export function PricingPlans({ plans, title = "Simple plans that grow with you", lead = "Start free for 14 days. Change plans or cancel at any time.", onChoose }: PricingPlansProps) {
  useCss("pricing-plans", CSS);
  const reduced = useReducedMotion();
  const [yearly, setYearly] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [chosen, setChosen] = useState<string | null>(null);
  const best = Math.max(...plans.map((p) => Math.round((1 - p.yearly / p.monthly) * 100)));

  return (
    <section className="yr-pricing-plans" data-reduced={reduced ? "" : undefined} aria-label="Pricing">
      <div className="yr-pricing-plans__intro">
        <div className="yr-pricing-plans__eyebrow">Pricing</div>
        <h2 className="yr-pricing-plans__title">{title}</h2>
        <p className="yr-pricing-plans__lead">{lead}</p>
      </div>

      <div className="yr-pricing-plans__switch">
        <div className="yr-pricing-plans__seg" role="radiogroup" aria-label="Billing cycle" data-yearly={yearly ? "" : undefined}
          onKeyDown={(e) => { if (e.key.startsWith("Arrow")) { e.preventDefault(); setYearly((y) => !y); (e.currentTarget.querySelectorAll("button")[yearly ? 0 : 1] as HTMLElement).focus(); } }}>
          <span className="yr-pricing-plans__thumb" aria-hidden="true" />
          <button role="radio" aria-checked={!yearly} tabIndex={yearly ? -1 : 0} onClick={() => setYearly(false)}>Monthly</button>
          <button role="radio" aria-checked={yearly} tabIndex={yearly ? 0 : -1} onClick={() => setYearly(true)}>Yearly</button>
        </div>
        <span className="yr-pricing-plans__save" data-dim={yearly ? undefined : ""}>Save up to {best}%</span>
      </div>

      <div className="yr-pricing-plans__cards">
        {plans.map((p, i) => {
          const price = yearly ? p.yearly : p.monthly;
          const isOpen = !!open[p.id];
          const foldId = `yr-pricing-plans-${p.id}`;
          return (
            <article key={p.id} className="yr-pricing-plans__card" data-featured={p.featured ? "" : undefined} style={{ animationDelay: `${i * 90}ms` }} aria-label={`${p.name} plan`}>
              {p.featured && <span className="yr-pricing-plans__tag">Most popular</span>}
              <div>
                <div className="yr-pricing-plans__name">{p.name}</div>
                <div className="yr-pricing-plans__desc">{p.description}</div>
              </div>
              <div>
                <div className="yr-pricing-plans__price"><Rolling value={price} /><span className="yr-pricing-plans__per">per seat / month</span></div>
                <div className="yr-pricing-plans__billed" aria-live="polite">{yearly ? `$${price * 12} billed yearly` : "Billed monthly"}</div>
              </div>
              <button className="yr-pricing-plans__cta" onClick={() => { setChosen(p.id); onChoose?.(p, yearly ? "yearly" : "monthly"); }} aria-pressed={chosen === p.id}>
                {chosen === p.id ? <><Check /> Selected</> : p.cta}
              </button>
              <ul className="yr-pricing-plans__list">{p.features.map((f) => <li key={f}><Check />{f}</li>)}</ul>
              <button className="yr-pricing-plans__more" aria-expanded={isOpen} aria-controls={foldId} onClick={() => setOpen((o) => ({ ...o, [p.id]: !o[p.id] }))}>
                {isOpen ? "Hide details" : "All details"}
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
              </button>
              <div id={foldId} className="yr-pricing-plans__fold" data-open={isOpen ? "" : undefined} aria-hidden={!isOpen}>
                <div>
                  {p.details.map((g) => (
                    <div key={g.group} style={{ marginBottom: 10 }}>
                      <div className="yr-pricing-plans__group">{g.group}</div>
                      <ul className="yr-pricing-plans__list">{g.items.map((it) => <li key={it}><Check />{it}</li>)}</ul>
                    </div>
                  ))}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <div className="yr-pricing-plans__foot">Prices in USD, taxes added at checkout.</div>
    </section>
  );
}

const PLANS: Plan[] = [
  { id: "starter", name: "Starter", description: "For individuals getting organised.", monthly: 9, yearly: 7, cta: "Start free",
    features: ["Up to 3 projects", "5 GB storage", "Email support"],
    details: [{ group: "Workspace", items: ["Unlimited tasks", "Basic templates"] }, { group: "Security", items: ["Two-step sign in"] }] },
  { id: "team", name: "Team", description: "For growing teams that ship together.", monthly: 24, yearly: 19, featured: true, cta: "Start free",
    features: ["Unlimited projects", "100 GB storage", "Shared dashboards", "Priority support"],
    details: [{ group: "Workspace", items: ["Custom fields", "Automations, 5,000 runs a month", "Guest access"] }, { group: "Security", items: ["Single sign-on", "Audit log, 90 days"] }] },
  { id: "scale", name: "Scale", description: "For organisations with advanced needs.", monthly: 48, yearly: 38, cta: "Talk to sales",
    features: ["Everything in Team", "1 TB storage", "Advanced permissions", "Dedicated manager"],
    details: [{ group: "Workspace", items: ["Unlimited automations", "Data residency options"] }, { group: "Security", items: ["SCIM provisioning", "Audit log, unlimited", "99.9% uptime agreement"] }] },
];

export function Demo() {
  return <PricingPlans plans={PLANS} />;
}
