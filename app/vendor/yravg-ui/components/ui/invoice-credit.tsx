// Invoice and credit note stacked like paper: switch sheets, pick lines to credit, adjust amounts and issue the note.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-invoice-credit { font-family: var(--font); color: var(--ink); background: var(--canvas); border: 1px solid var(--line); border-radius: 20px;
  max-width: 1180px; padding: 24px; display: grid; grid-template-columns: minmax(0,1fr) 300px; gap: 24px; }
.yr-invoice-credit button:focus-visible, .yr-invoice-credit input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-invoice-credit__seg { display: inline-flex; padding: 3px; border-radius: 12px; background: var(--track); position: relative; margin-bottom: 18px; }
.yr-invoice-credit__seg button { all: unset; cursor: pointer; position: relative; z-index: 1; font-size: 13px; font-weight: 550; padding: 7px 14px; border-radius: 9px; color: var(--ink-dim); transition: color 200ms ease; }
.yr-invoice-credit__seg button[aria-selected="true"] { color: var(--ink); }
.yr-invoice-credit__thumb { position: absolute; top: 3px; bottom: 3px; border-radius: 9px; background: var(--surface); box-shadow: 0 1px 3px rgba(0,0,0,.15);
  transition: left 380ms cubic-bezier(.22,1,.36,1), width 380ms cubic-bezier(.22,1,.36,1); }
.yr-invoice-credit__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.yr-invoice-credit__stack { position: relative; min-height: 560px; }
.yr-invoice-credit__sheet { position: absolute; inset: 0 24px 0 0; background: var(--surface); border: 1px solid var(--line); border-radius: 6px 6px 14px 14px;
  padding: 28px 30px; box-shadow: 0 30px 60px -30px rgba(0,0,0,.45), 0 2px 0 color-mix(in srgb, var(--ink) 4%, transparent);
  transition: transform 620ms cubic-bezier(.22,1,.36,1), opacity 420ms ease, filter 420ms ease; transform-origin: 30% 100%; overflow: auto; }
.yr-invoice-credit__sheet[data-back] { transform: translate(24px, -14px) rotate(2.2deg) scale(.96); opacity: .7; filter: saturate(.6); cursor: pointer; z-index: 0; }
.yr-invoice-credit__sheet[data-back]:hover { transform: translate(28px, -22px) rotate(2.8deg) scale(.96); }
.yr-invoice-credit__sheet:not([data-back]) { z-index: 1; }
.yr-invoice-credit__sheet[data-back] > * { pointer-events: none; }
.yr-invoice-credit__doc-head { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
.yr-invoice-credit__kind { font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-faint); }
.yr-invoice-credit__no { font-size: 22px; font-weight: 650; margin-top: 4px; font-family: var(--mono); }
.yr-invoice-credit__badge { font-size: 12px; font-weight: 550; padding: 4px 10px; border-radius: 99px; }
.yr-invoice-credit__parties { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 22px 0; font-size: 13px; color: var(--ink-dim); }
.yr-invoice-credit__parties b { display: block; color: var(--ink); font-weight: 600; margin-bottom: 2px; }
.yr-invoice-credit__table { width: 100%; border-collapse: collapse; font-size: 13px; }
.yr-invoice-credit__table th { text-align: left; font-weight: 500; color: var(--ink-faint); font-size: 12px; padding: 8px 6px; border-bottom: 1px solid var(--line-strong); }
.yr-invoice-credit__table td { padding: 10px 6px; border-bottom: 1px solid var(--line); vertical-align: middle; }
.yr-invoice-credit__table .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.yr-invoice-credit__row { transition: background 200ms ease, opacity 200ms ease; }
.yr-invoice-credit__row[data-off] { opacity: .5; }
.yr-invoice-credit__row[data-on] { background: color-mix(in srgb, var(--accent) 7%, transparent); }
.yr-invoice-credit__check { appearance: none; width: 18px; height: 18px; border-radius: 6px; border: 1.5px solid var(--line-strong); margin: 0; cursor: pointer; display: grid; place-items: center;
  transition: background 160ms ease, border-color 160ms ease, transform 200ms cubic-bezier(.34,1.56,.64,1); }
.yr-invoice-credit__check:checked { background: var(--accent); border-color: var(--accent); transform: scale(1.06); }
.yr-invoice-credit__check:checked::after { content: ""; width: 9px; height: 5px; border: 2px solid #fff; border-top: 0; border-right: 0; transform: rotate(-45deg) translate(1px,-1px); }
.yr-invoice-credit__amount { width: 92px; font: inherit; font-variant-numeric: tabular-nums; text-align: right; padding: 5px 8px; border-radius: 8px; border: 1px solid var(--line); background: var(--canvas); color: var(--ink); }
.yr-invoice-credit__amount:disabled { opacity: .5; }
.yr-invoice-credit__totals { margin: 18px 0 0 auto; width: min(280px, 100%); display: grid; gap: 6px; font-size: 13px; }
.yr-invoice-credit__totals div { display: flex; justify-content: space-between; color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-invoice-credit__totals div:last-child { color: var(--ink); font-size: 16px; font-weight: 650; border-top: 1px solid var(--line-strong); padding-top: 8px; margin-top: 4px; }
.yr-invoice-credit__aside { display: grid; gap: 14px; align-content: start; }
.yr-invoice-credit__card { background: var(--surface); border: 1px solid var(--line); border-radius: 16px; padding: 18px; display: grid; gap: 12px; }
.yr-invoice-credit__big { font-size: 30px; font-weight: 650; font-variant-numeric: tabular-nums; }
.yr-invoice-credit__meter { height: 6px; border-radius: 99px; background: var(--track); overflow: hidden; }
.yr-invoice-credit__meter i { display: block; height: 100%; background: var(--accent); border-radius: inherit; transition: width 500ms cubic-bezier(.22,1,.36,1); }
.yr-invoice-credit__btn { all: unset; box-sizing: border-box; cursor: pointer; text-align: center; font-size: 14px; font-weight: 600; padding: 11px 16px; border-radius: 12px;
  background: var(--accent); color: #fff; transition: transform 160ms cubic-bezier(.34,1.56,.64,1), opacity 200ms ease; }
.yr-invoice-credit__btn:active { transform: scale(.97); }
.yr-invoice-credit__btn[disabled] { opacity: .4; cursor: default; }
.yr-invoice-credit__btn--ghost { background: transparent; color: var(--ink); border: 1px solid var(--line); }
.yr-invoice-credit__note { font-size: 12px; color: var(--ink-faint); line-height: 1.5; }
.yr-invoice-credit__stamp { position: absolute; right: 32px; top: 90px; font-family: var(--mono); font-weight: 700; font-size: 18px; letter-spacing: .1em; color: var(--ok);
  border: 2px solid var(--ok); padding: 4px 12px; border-radius: 8px; transform: rotate(-8deg); animation: yr-invoice-credit-stamp 520ms cubic-bezier(.34,1.56,.64,1) both; }
@keyframes yr-invoice-credit-stamp { from { opacity: 0; transform: rotate(-8deg) scale(1.8); } }
.yr-invoice-credit[data-reduced] * { transition: none !important; animation: none !important; }
@media (max-width: 860px) { .yr-invoice-credit { grid-template-columns: 1fr; padding: 16px; } .yr-invoice-credit__sheet { inset: 0 12px 0 0; padding: 20px 16px; } .yr-invoice-credit__parties { grid-template-columns: 1fr; } }
`;

export type Line = { id: string; item: string; qty: number; unit: number };
export type InvoiceCreditProps = { number: string; from: string; to: string; lines: Line[]; taxRate?: number; currency?: string; onIssue?: (credit: { lineId: string; amount: number }[]) => void };

function useRoll(target: number, reduced: boolean) {
  const [v, setV] = useState(target);
  const cur = useRef(target);
  useEffect(() => {
    if (reduced) { cur.current = target; setV(target); return; }
    const a = cur.current, t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 450), n = a + (target - a) * (1 - Math.pow(1 - k, 3));
      cur.current = n; setV(n);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);
  return v;
}

export function InvoiceCredit({ number, from, to, lines, taxRate = 0.1, currency = "USD", onIssue }: InvoiceCreditProps) {
  useCss("invoice-credit", CSS);
  const reduced = useReducedMotion();
  const [view, setView] = useState<"invoice" | "credit">("credit");
  const [picked, setPicked] = useState<Record<string, number>>(() => (lines[1] ? { [lines[1].id]: lines[1].qty * lines[1].unit } : {}));
  const [issued, setIssued] = useState(false);
  const segRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState({ left: 3, width: 0 });

  const fmt = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(n);
  const lineTotal = (l: Line) => l.qty * l.unit;
  const invSub = lines.reduce((s, l) => s + lineTotal(l), 0);
  const credSub = lines.reduce((s, l) => s + (picked[l.id] ?? 0), 0);
  const rolledSub = useRoll(credSub, reduced);
  const creditNo = number.replace(/^INV/, "CN");

  useEffect(() => {
    const el = segRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
  }, [view]);

  const toggle = (l: Line) => setPicked((p) => {
    const n = { ...p };
    if (l.id in n) delete n[l.id]; else n[l.id] = lineTotal(l);
    return n;
  });
  // Clamp at the trust boundary: a credit can never exceed what was invoiced on that line.
  const setAmount = (l: Line, raw: string) => {
    const v = Math.max(0, Math.min(lineTotal(l), Number(raw) || 0));
    setPicked((p) => ({ ...p, [l.id]: Math.round(v * 100) / 100 }));
  };
  const issue = () => {
    setIssued(true);
    onIssue?.(Object.entries(picked).map(([lineId, amount]) => ({ lineId, amount })));
  };
  const reset = () => { setIssued(false); setPicked({}); };
  const pickable = Object.keys(picked).length > 0 && credSub > 0;

  const Totals = ({ sub, label }: { sub: number; label: string }) => (
    <div className="yr-invoice-credit__totals">
      <div><span>Subtotal</span><span>{fmt(sub)}</span></div>
      <div><span>Tax {Math.round(taxRate * 100)}%</span><span>{fmt(sub * taxRate)}</span></div>
      <div><span>{label}</span><span>{fmt(sub * (1 + taxRate))}</span></div>
    </div>
  );

  const Head = ({ kind, no, badge, tone }: { kind: string; no: string; badge: string; tone: string }) => (
    <>
      <div className="yr-invoice-credit__doc-head">
        <div><div className="yr-invoice-credit__kind">{kind}</div><div className="yr-invoice-credit__no">{no}</div></div>
        <span className="yr-invoice-credit__badge" style={{ color: tone, background: `color-mix(in srgb, ${tone} 13%, transparent)` }}>{badge}</span>
      </div>
      <div className="yr-invoice-credit__parties">
        <div><b>From</b>{from}</div>
        <div><b>Billed to</b>{to}</div>
      </div>
    </>
  );

  return (
    <section className="yr-invoice-credit" data-reduced={reduced ? "" : undefined} aria-label="Invoice and credit note">
      <div style={{ minWidth: 0 }}>
        <div className="yr-invoice-credit__seg" role="tablist" ref={segRef} aria-label="Document"
          onKeyDown={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") { const v = view === "invoice" ? "credit" : "invoice"; setView(v); segRef.current?.querySelector<HTMLElement>(`#yr-ic-${v}`)?.focus(); } }}>
          <span className="yr-invoice-credit__thumb" style={thumb} aria-hidden="true" />
          <button id="yr-ic-invoice" role="tab" aria-selected={view === "invoice"} tabIndex={view === "invoice" ? 0 : -1} onClick={() => setView("invoice")}>Invoice {number}</button>
          <button id="yr-ic-credit" role="tab" aria-selected={view === "credit"} tabIndex={view === "credit" ? 0 : -1} onClick={() => setView("credit")}>Credit note</button>
        </div>

        <div className="yr-invoice-credit__stack">
          <article className="yr-invoice-credit__sheet" data-back={view !== "invoice" ? "" : undefined} aria-hidden={view !== "invoice"} onClick={() => view !== "invoice" && setView("invoice")}>
            <Head kind="Invoice" no={number} badge="Paid" tone="var(--ok)" />
            <table className="yr-invoice-credit__table">
              <thead><tr><th>Item</th><th className="num">Qty</th><th className="num">Unit</th><th className="num">Amount</th></tr></thead>
              <tbody>{lines.map((l) => (
                <tr key={l.id}><td>{l.item}</td><td className="num">{l.qty}</td><td className="num">{fmt(l.unit)}</td><td className="num">{fmt(lineTotal(l))}</td></tr>
              ))}</tbody>
            </table>
            <Totals sub={invSub} label="Total" />
          </article>

          <article className="yr-invoice-credit__sheet" data-back={view !== "credit" ? "" : undefined} aria-hidden={view !== "credit"} onClick={() => view !== "credit" && setView("credit")}>
            <Head kind="Credit note" no={creditNo} badge={issued ? "Issued" : "Draft"} tone={issued ? "var(--ok)" : "var(--warn)"} />
            {issued && <div className="yr-invoice-credit__stamp" aria-hidden="true">ISSUED</div>}
            <table className="yr-invoice-credit__table">
              <thead><tr><th style={{ width: 28 }}><span className="yr-invoice-credit__sr">Credit</span></th><th>Item</th><th className="num">Invoiced</th><th className="num">Credit</th></tr></thead>
              <tbody>{lines.map((l) => {
                const on = l.id in picked;
                return (
                  <tr key={l.id} className="yr-invoice-credit__row" data-on={on ? "" : undefined} data-off={!on ? "" : undefined}>
                    <td><input type="checkbox" className="yr-invoice-credit__check" checked={on} disabled={issued} onChange={() => toggle(l)} aria-label={`Credit ${l.item}`} /></td>
                    <td>{l.item}</td>
                    <td className="num">{fmt(lineTotal(l))}</td>
                    <td className="num">
                      <input className="yr-invoice-credit__amount" type="number" min={0} max={lineTotal(l)} step="0.01" disabled={!on || issued} aria-label={`Credit amount for ${l.item}`}
                        value={on ? picked[l.id] : ""} placeholder="0.00" onChange={(e) => setAmount(l, e.target.value)} />
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
            <Totals sub={credSub} label="Total credit" />
          </article>
        </div>
      </div>

      <aside className="yr-invoice-credit__aside">
        <div className="yr-invoice-credit__card">
          <div style={{ fontSize: 13, color: "var(--ink-dim)" }}>Credit to issue</div>
          <div className="yr-invoice-credit__big" aria-live="polite">{fmt(rolledSub * (1 + taxRate))}</div>
          <div className="yr-invoice-credit__meter" aria-hidden="true"><i style={{ width: `${(credSub / invSub) * 100}%` }} /></div>
          <div className="yr-invoice-credit__note">{Math.round((credSub / invSub) * 100)}% of invoice {number}, {Object.keys(picked).length} of {lines.length} lines picked.</div>
          {issued ? (
            <>
              <div style={{ fontSize: 13, color: "var(--ok)" }}>Credit note {creditNo} issued to {to.split(",")[0]}.</div>
              <button className="yr-invoice-credit__btn yr-invoice-credit__btn--ghost" onClick={reset}>Start a new credit</button>
            </>
          ) : (
            <button className="yr-invoice-credit__btn" disabled={!pickable} onClick={() => { setView("credit"); issue(); }}>Issue credit note</button>
          )}
        </div>
        <div className="yr-invoice-credit__card">
          <div style={{ fontSize: 13, fontWeight: 600 }}>How it works</div>
          <div className="yr-invoice-credit__note">Tick the lines to credit and lower an amount for a partial credit. Amounts stop at what was invoiced. Click the sheet behind to bring it forward.</div>
        </div>
      </aside>
    </section>
  );
}

const LINES: Line[] = [
  { id: "a", item: "Team plan, 12 seats", qty: 12, unit: 24 },
  { id: "b", item: "Onboarding workshop", qty: 1, unit: 640 },
  { id: "c", item: "Extra storage, 500 GB", qty: 2, unit: 45 },
  { id: "d", item: "Priority support", qty: 1, unit: 180 },
];

export function Demo() {
  return <InvoiceCredit number="INV-2041" from="Tailspin Studio, 18 Harbour Road" to="Fabrikam Ltd, 4 Mill Lane" lines={LINES} />;
}
