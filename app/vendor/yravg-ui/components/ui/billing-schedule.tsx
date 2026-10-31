// Billing schedule: build one billing phase from a start date, duration, products with repeats and timing, a discount and a minimum, with live totals.
import { useEffect, useId, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-billing-schedule { width: 100%; max-width: 700px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 18px; background: var(--surface); color: var(--ink);
  font-family: var(--font); box-shadow: 0 24px 50px -32px rgba(0,0,0,.5); display: grid; grid-template-columns: 1fr 230px; overflow: hidden; }
.yr-billing-schedule__main { padding: 18px 20px; display: grid; gap: 16px; min-width: 0; }
.yr-billing-schedule__h { margin: 0; font-size: 16px; font-weight: 650; }
.yr-billing-schedule__row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.yr-billing-schedule__field { display: grid; gap: 5px; font-size: 12px; font-weight: 600; color: var(--ink-dim); min-width: 0; }
.yr-billing-schedule__ctl { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--line-strong); border-radius: 9px; background: var(--canvas); color: var(--ink);
  font: inherit; font-size: 13px; font-weight: 400; transition: border-color 160ms ease, box-shadow 200ms ease; color-scheme: light dark; }
.yr-billing-schedule__ctl:focus { outline: 0; border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); }
.yr-billing-schedule__ctl--num { text-align: right; font-variant-numeric: tabular-nums; }
.yr-billing-schedule__seg { display: inline-flex; padding: 2px; border-radius: 9px; background: var(--track); }
.yr-billing-schedule__seg button { padding: 5px 9px; border: 0; border-radius: 7px; background: transparent; color: var(--ink-dim); font: inherit; font-size: 12px; cursor: pointer;
  transition: background 200ms ease, color 200ms ease, box-shadow 200ms ease; }
.yr-billing-schedule__seg button[aria-pressed="true"] { background: var(--surface); color: var(--ink); font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,.18); }
.yr-billing-schedule__products { display: grid; gap: 8px; }
.yr-billing-schedule__label { font-size: 12px; font-weight: 600; color: var(--ink-dim); }
.yr-billing-schedule__product { display: grid; grid-template-columns: 1fr 1fr 56px 80px 28px; gap: 6px; align-items: center; padding: 8px; border: 1px solid var(--line); border-radius: 12px; animation: yr-billing-schedule-in 360ms cubic-bezier(.22,1,.36,1); }
.yr-billing-schedule__product > :first-child { grid-column: span 2; }
.yr-billing-schedule__product[data-leaving] { animation: yr-billing-schedule-out 240ms ease forwards; }
.yr-billing-schedule__icon { display: grid; place-items: center; width: 28px; height: 28px; border: 0; border-radius: 7px; background: transparent; color: var(--ink-faint); cursor: pointer; }
.yr-billing-schedule__icon:disabled { opacity: .3; cursor: default; }
.yr-billing-schedule__icon:hover:not(:disabled) { background: color-mix(in srgb, var(--danger) 12%, transparent); color: var(--danger); }
.yr-billing-schedule__add { justify-self: start; display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; border: 1px dashed var(--line-strong); border-radius: 9px;
  background: transparent; color: var(--ink-dim); font: inherit; font-size: 13px; cursor: pointer; transition: color 160ms ease, border-color 160ms ease, transform 160ms ease; }
.yr-billing-schedule__add:hover { color: var(--ink); border-color: var(--ink-faint); }
.yr-billing-schedule__add:active { transform: scale(.97); }
.yr-billing-schedule button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-billing-schedule__side { padding: 18px; border-left: 1px solid var(--line); background: color-mix(in srgb, var(--ink) 3%, var(--surface)); display: grid; align-content: start; gap: 14px; }
.yr-billing-schedule__bars { display: flex; align-items: flex-end; gap: 2px; height: 64px; padding-bottom: 4px; border-bottom: 1px solid var(--line); }
.yr-billing-schedule__bar { flex: 1; min-width: 2px; border-radius: 3px 3px 1px 1px; background: var(--accent); transform-origin: bottom; transition: height 520ms cubic-bezier(.22,1,.36,1);
  animation: yr-billing-schedule-grow 700ms cubic-bezier(.22,1,.36,1) both; animation-delay: calc(var(--i) * 20ms); }
.yr-billing-schedule__bar[data-empty] { background: var(--track); }
.yr-billing-schedule__axis { display: flex; justify-content: space-between; margin-top: 4px; font-size: 11px; color: var(--ink-faint); }
.yr-billing-schedule__lines { margin: 0; display: grid; gap: 7px; font-size: 13px; }
.yr-billing-schedule__lines div { display: flex; justify-content: space-between; gap: 8px; }
.yr-billing-schedule__lines dt { color: var(--ink-dim); } .yr-billing-schedule__lines dd { margin: 0; font-variant-numeric: tabular-nums; }
.yr-billing-schedule__neg { color: var(--ok); }
.yr-billing-schedule__topup { color: var(--warn); animation: yr-billing-schedule-in 300ms cubic-bezier(.22,1,.36,1); }
.yr-billing-schedule__total { padding-top: 10px; border-top: 1px solid var(--line); }
.yr-billing-schedule__total dt { color: var(--ink) !important; font-weight: 600; }
.yr-billing-schedule__total dd { font-size: 20px; font-weight: 700; }
.yr-billing-schedule__note { font-size: 12px; color: var(--ink-faint); line-height: 1.5; }
.yr-billing-schedule--reduced * { animation: none !important; transition: none !important; }
@keyframes yr-billing-schedule-in { from { opacity: 0; transform: translateY(-6px); } }
@keyframes yr-billing-schedule-out { to { opacity: 0; transform: translateX(16px); } }
@keyframes yr-billing-schedule-grow { from { transform: scaleY(0); } }
@media (max-width: 620px) { .yr-billing-schedule { grid-template-columns: 1fr; } .yr-billing-schedule__side { border-left: 0; border-top: 1px solid var(--line); } }
`;

export type Repeat = "monthly" | "quarterly" | "yearly" | "once";
export type Line = { id: number; product: string; qty: number; price: number; repeat: Repeat; timing: "advance" | "arrears" };
export type Phase = { start: string; months: number; lines: Line[]; discount: { kind: "percent" | "amount"; value: number }; minimum: number };
export type BillingScheduleProps = { value: Phase; onChange: (p: Phase) => void; catalog: { name: string; price: number }[] };

const EVERY: Record<Repeat, number> = { monthly: 1, quarterly: 3, yearly: 12, once: Infinity };
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** Charges per month of the phase: in advance at the start of each period, in arrears at its end. */
export function schedule(p: Phase) {
  const months = Array<number>(p.months).fill(0);
  for (const l of p.lines) {
    const every = Math.min(EVERY[l.repeat], p.months);
    for (let m = 0; m < p.months; m += every) months[l.timing === "advance" ? m : Math.min(m + every, p.months) - 1] += l.qty * l.price;
  }
  const subtotal = months.reduce((a, b) => a + b, 0);
  const discount = Math.min(subtotal, p.discount.kind === "percent" ? (subtotal * p.discount.value) / 100 : p.discount.value);
  const net = subtotal - discount;
  const topUp = Math.max(0, p.minimum - net);
  return { months, subtotal, discount, topUp, total: net + topUp };
}

function useRolling(target: number, reduced: boolean) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reduced) { from.current = target; setV(target); return; }
    const t0 = performance.now(), a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 600);
      from.current = a + (target - a) * (1 - (1 - k) ** 3);
      setV(from.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);
  return v;
}

function Money({ n, reduced }: { n: number; reduced: boolean }) {
  return <>{money(useRolling(n, reduced))}</>;
}

let seq = 100;

export function BillingSchedule({ value: p, onChange, catalog }: BillingScheduleProps) {
  useCss("billing-schedule", CSS);
  const reduced = useReducedMotion();
  const id = useId();
  const [leaving, setLeaving] = useState<number | null>(null);
  const s = schedule(p);
  const peak = Math.max(...s.months, 1);
  const end = new Date(`${p.start}T00:00`);
  end.setMonth(end.getMonth() + p.months);
  end.setDate(end.getDate() - 1);

  const set = (patch: Partial<Phase>) => onChange({ ...p, ...patch });
  const setLine = (lid: number, patch: Partial<Line>) => set({ lines: p.lines.map((l) => (l.id === lid ? { ...l, ...patch } : l)) });
  const remove = (lid: number) => {
    if (reduced) return set({ lines: p.lines.filter((l) => l.id !== lid) });
    setLeaving(lid);
    setTimeout(() => { setLeaving(null); onChange({ ...p, lines: p.lines.filter((l) => l.id !== lid) }); }, 240);
  };

  return (
    <section className={cx("yr-billing-schedule", reduced && "yr-billing-schedule--reduced")} aria-label="Billing phase">
      <div className="yr-billing-schedule__main">
        <h3 className="yr-billing-schedule__h">Phase 1</h3>
        <div className="yr-billing-schedule__row">
          <label className="yr-billing-schedule__field">Start date
            <input type="date" className="yr-billing-schedule__ctl" value={p.start} onChange={(e) => e.target.value && set({ start: e.target.value })} />
          </label>
          <label className="yr-billing-schedule__field">Duration
            <select className="yr-billing-schedule__ctl" value={p.months} onChange={(e) => set({ months: Number(e.target.value) })}>
              {[1, 3, 6, 12, 24, 36].map((m) => <option key={m} value={m}>{m} {m === 1 ? "month" : "months"}</option>)}
            </select>
          </label>
        </div>

        <div className="yr-billing-schedule__products" role="group" aria-labelledby={`${id}-pl`}>
          <span className="yr-billing-schedule__label" id={`${id}-pl`}>Products</span>
          {p.lines.map((l) => (
            <div key={l.id} className="yr-billing-schedule__product" data-leaving={leaving === l.id || undefined}>
              <select className="yr-billing-schedule__ctl" aria-label="Product" value={l.product}
                onChange={(e) => setLine(l.id, { product: e.target.value, price: catalog.find((c) => c.name === e.target.value)?.price ?? l.price })}>
                {catalog.map((c) => <option key={c.name}>{c.name}</option>)}
              </select>
              <input className="yr-billing-schedule__ctl yr-billing-schedule__ctl--num" aria-label="Quantity" type="number" min={1} value={l.qty}
                onChange={(e) => setLine(l.id, { qty: Math.max(1, Number(e.target.value) || 1) })} />
              <input className="yr-billing-schedule__ctl yr-billing-schedule__ctl--num" aria-label="Unit price in dollars" type="number" min={0} step={5} value={l.price}
                onChange={(e) => setLine(l.id, { price: Math.max(0, Number(e.target.value) || 0) })} />
              <button type="button" className="yr-billing-schedule__icon" aria-label={`Remove ${l.product}`} onClick={() => remove(l.id)} disabled={p.lines.length === 1}>
                <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              </button>
              <select className="yr-billing-schedule__ctl" aria-label="Repeats" value={l.repeat} onChange={(e) => setLine(l.id, { repeat: e.target.value as Repeat })}>
                <option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="yearly">Yearly</option><option value="once">Once</option>
              </select>
              <select className="yr-billing-schedule__ctl" aria-label="Timing" value={l.timing} onChange={(e) => setLine(l.id, { timing: e.target.value as Line["timing"] })}>
                <option value="advance">In advance</option><option value="arrears">In arrears</option>
              </select>
            </div>
          ))}
          <button type="button" className="yr-billing-schedule__add"
            onClick={() => set({ lines: [...p.lines, { id: ++seq, product: catalog[0].name, qty: 1, price: catalog[0].price, repeat: "monthly", timing: "advance" }] })}>
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.5v9M1.5 6h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>Add product
          </button>
        </div>

        <div className="yr-billing-schedule__row">
          <div className="yr-billing-schedule__field">
            <span id={`${id}-dl`}>Discount</span>
            <div style={{ display: "flex", gap: 6 }}>
              <div className="yr-billing-schedule__seg" role="group" aria-labelledby={`${id}-dl`}>
                {(["percent", "amount"] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={p.discount.kind === k} onClick={() => set({ discount: { kind: k, value: k === "percent" ? Math.min(p.discount.value, 100) : p.discount.value } })}>
                    {k === "percent" ? "%" : "$"}
                  </button>
                ))}
              </div>
              <input className="yr-billing-schedule__ctl yr-billing-schedule__ctl--num" aria-labelledby={`${id}-dl`} type="number" min={0} max={p.discount.kind === "percent" ? 100 : undefined}
                value={p.discount.value} onChange={(e) => set({ discount: { ...p.discount, value: Math.max(0, Math.min(p.discount.kind === "percent" ? 100 : Infinity, Number(e.target.value) || 0)) } })} />
            </div>
          </div>
          <label className="yr-billing-schedule__field">Minimum commitment ($)
            <input className="yr-billing-schedule__ctl yr-billing-schedule__ctl--num" type="number" min={0} step={500} value={p.minimum}
              onChange={(e) => set({ minimum: Math.max(0, Number(e.target.value) || 0) })} />
          </label>
        </div>
      </div>

      <aside className="yr-billing-schedule__side">
        <div>
          <div className="yr-billing-schedule__label" style={{ marginBottom: 8 }}>Charges by month</div>
          <div className="yr-billing-schedule__bars" aria-hidden="true" key={p.months}>
            {s.months.map((v, i) => (
              <div key={i} className="yr-billing-schedule__bar" data-empty={!v || undefined} title={`Month ${i + 1}: ${money(v)}`}
                style={{ height: `${v ? Math.max(6, (v / peak) * 100) : 4}%`, ["--i" as string]: i }} />
            ))}
          </div>
          <div className="yr-billing-schedule__axis">
            <span>{new Date(`${p.start}T00:00`).toLocaleDateString("en-US", { month: "short", year: "numeric" })}</span>
            <span>{end.toLocaleDateString("en-US", { month: "short", year: "numeric" })}</span>
          </div>
        </div>
        <dl className="yr-billing-schedule__lines">
          <div><dt>Subtotal</dt><dd><Money n={s.subtotal} reduced={reduced} /></dd></div>
          <div><dt>Discount</dt><dd className="yr-billing-schedule__neg">−<Money n={s.discount} reduced={reduced} /></dd></div>
          {s.topUp > 0 && <div className="yr-billing-schedule__topup"><dt>Minimum top-up</dt><dd><Money n={s.topUp} reduced={reduced} /></dd></div>}
          <div className="yr-billing-schedule__total"><dt>Phase total</dt><dd><Money n={s.total} reduced={reduced} /></dd></div>
        </dl>
        <p className="yr-billing-schedule__note" aria-live="polite">
          Runs {p.months} {p.months === 1 ? "month" : "months"}, ending {end.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}. About {money(s.total / p.months)} a month.
        </p>
      </aside>
    </section>
  );
}

const CATALOG = [{ name: "Platform seat", price: 40 }, { name: "Support plan", price: 900 }, { name: "Onboarding", price: 2500 }, { name: "Extra storage", price: 120 }];

export function Demo() {
  const [phase, setPhase] = useState<Phase>({
    start: "2026-11-01", months: 12, minimum: 18000, discount: { kind: "percent", value: 10 },
    lines: [
      { id: 1, product: "Platform seat", qty: 25, price: 40, repeat: "monthly", timing: "advance" },
      { id: 2, product: "Support plan", qty: 1, price: 900, repeat: "quarterly", timing: "arrears" },
      { id: 3, product: "Onboarding", qty: 1, price: 2500, repeat: "once", timing: "advance" },
    ],
  });
  return <div style={{ width: 700, padding: 8, boxSizing: "border-box" }}><BillingSchedule value={phase} onChange={setPhase} catalog={CATALOG} /></div>;
}
