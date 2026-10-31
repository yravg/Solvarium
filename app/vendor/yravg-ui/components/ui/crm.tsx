// CRM: company list with a pipeline summary, saved views as tabs and a table you edit in place.
import { useMemo, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";
import { AppShell, Avatar, useShell } from "./app-shell";

const CSS = `
.yr-crm { container-type: inline-size; color: var(--ink); font-family: var(--font); font-size: 14px; display: flex; flex-direction: column; height: 100%; min-height: 0; }
.yr-crm :is(button, input, select):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-crm__top { display: flex; align-items: center; gap: 12px; padding: 16px 20px 0; flex-wrap: wrap; }
.yr-crm__count { font-size: 12px; color: var(--ink-dim); padding: 2px 8px; border-radius: 99px; background: var(--track); }
.yr-crm__spacer { flex: 1; }
.yr-crm__btn { font: inherit; font-size: 13px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; border-radius: 9px; padding: 7px 12px; cursor: pointer; border: 1px solid var(--line); background: var(--surface); color: var(--ink); transition: transform 160ms cubic-bezier(.34,1.56,.64,1), background 160ms; }
.yr-crm__btn:hover { background: color-mix(in srgb, var(--ink) 5%, var(--surface)); }
.yr-crm__btn:active { transform: scale(.96); }
.yr-crm__btn--primary { background: var(--accent); border-color: var(--accent); color: white; }
.yr-crm__btn--primary:hover { background: color-mix(in srgb, var(--accent) 88%, black); }
.yr-crm__btn--danger { color: var(--danger); }
.yr-crm__tabs { display: flex; align-items: flex-end; gap: 2px; padding: 12px 20px 0; border-bottom: 1px solid var(--line); overflow-x: auto; }
.yr-crm__tab { position: relative; display: inline-flex; align-items: center; gap: 4px; border-radius: 9px 9px 0 0; color: var(--ink-dim); white-space: nowrap; }
.yr-crm__tab > button:first-child { font: inherit; font-size: 13px; background: none; border: 0; color: inherit; padding: 8px 4px 10px 12px; cursor: pointer; }
.yr-crm__tab[data-on] { color: var(--ink); }
.yr-crm__tab[data-on]::after { content: ""; position: absolute; left: 8px; right: 8px; bottom: -1px; height: 2px; border-radius: 2px; background: var(--accent); animation: yr-crm-grow 300ms cubic-bezier(.22,1,.36,1); }
@keyframes yr-crm-grow { from { transform: scaleX(.3); opacity: 0; } }
.yr-crm__tab:hover { background: color-mix(in srgb, var(--ink) 4%, transparent); }
.yr-crm__x { font: inherit; border: 0; background: none; color: var(--ink-faint); width: 20px; height: 20px; border-radius: 6px; cursor: pointer; margin-right: 6px; display: grid; place-items: center; }
.yr-crm__x:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
.yr-crm__addtab { font: inherit; font-size: 13px; border: 0; background: none; color: var(--ink-dim); padding: 8px 10px 10px; cursor: pointer; border-radius: 9px 9px 0 0; }
.yr-crm__addtab:hover { color: var(--ink); }
.yr-crm__pipe { display: grid; grid-template-columns: repeat(5, minmax(0,1fr)); gap: 8px; padding: 14px 20px; }
.yr-crm__stage { font: inherit; text-align: left; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); padding: 10px 12px; cursor: pointer; color: var(--ink); display: grid; gap: 6px; transition: border-color 160ms, transform 200ms cubic-bezier(.34,1.56,.64,1), box-shadow 200ms; }
.yr-crm__stage:hover { transform: translateY(-1px); box-shadow: 0 6px 18px -10px rgba(0,0,0,.35); }
.yr-crm__stage[aria-pressed="true"] { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); }
.yr-crm__stage-name { font-size: 12px; color: var(--ink-dim); display: flex; justify-content: space-between; }
.yr-crm__stage-val { font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums; }
.yr-crm__stage-bar { height: 4px; border-radius: 4px; background: var(--track); overflow: hidden; }
.yr-crm__stage-bar i { display: block; height: 100%; border-radius: inherit; transition: width 700ms cubic-bezier(.22,1,.36,1); }
.yr-crm__tools { display: flex; gap: 8px; padding: 0 20px 10px; align-items: center; flex-wrap: wrap; }
.yr-crm__search { display: flex; align-items: center; gap: 6px; border: 1px solid var(--line); border-radius: 9px; padding: 0 10px; background: var(--surface); min-width: 200px; flex: 0 1 280px; }
.yr-crm__search:focus-within { border-color: var(--accent); }
.yr-crm__search input { font: inherit; font-size: 13px; border: 0; outline: 0; background: none; color: var(--ink); padding: 7px 0; width: 100%; }
.yr-crm__sel { font-size: 12px; color: var(--ink-dim); }
.yr-crm__wrap { flex: 1; min-height: 0; overflow: auto; margin: 0 20px 0; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); }
.yr-crm__table { width: 100%; border-collapse: separate; border-spacing: 0; min-width: 760px; font-size: 13px; }
.yr-crm__table th { position: sticky; top: 0; z-index: 1; background: var(--surface); text-align: left; font-weight: 500; color: var(--ink-dim); font-size: 12px; border-bottom: 1px solid var(--line); padding: 0; white-space: nowrap; }
.yr-crm__th { font: inherit; background: none; border: 0; color: inherit; padding: 9px 10px; cursor: pointer; display: inline-flex; gap: 4px; align-items: center; }
.yr-crm__th:hover { color: var(--ink); }
.yr-crm__table td { border-bottom: 1px solid var(--line); padding: 0; height: 40px; }
.yr-crm__table tr { animation: yr-crm-row 380ms cubic-bezier(.22,1,.36,1) both; }
@keyframes yr-crm-row { from { opacity: 0; transform: translateY(4px); } }
.yr-crm__table tbody tr:hover td { background: color-mix(in srgb, var(--ink) 3%, transparent); }
.yr-crm__table tbody tr[data-sel] td { background: color-mix(in srgb, var(--accent) 8%, transparent); }
.yr-crm__table tbody tr:last-child td { border-bottom: 0; }
.yr-crm__box { width: 40px; text-align: center; }
.yr-crm__box input { accent-color: var(--accent); width: 15px; height: 15px; cursor: pointer; }
.yr-crm__cell { font: inherit; width: 100%; height: 40px; text-align: left; background: none; border: 0; color: var(--ink); padding: 0 10px; cursor: text; display: flex; align-items: center; gap: 8px; white-space: nowrap; border-radius: 0; }
.yr-crm__cell:hover { box-shadow: inset 0 0 0 1px var(--line-strong); }
.yr-crm__cell--num { justify-content: flex-end; font-variant-numeric: tabular-nums; }
.yr-crm__edit { font: inherit; width: 100%; height: 40px; box-sizing: border-box; border: 0; outline: 2px solid var(--accent); outline-offset: -2px; background: var(--surface); color: var(--ink); padding: 0 10px; }
.yr-crm__badge { font-size: 12px; padding: 2px 8px; border-radius: 99px; display: inline-flex; align-items: center; gap: 6px; }
.yr-crm__badge::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.yr-crm__foot { display: flex; justify-content: space-between; gap: 12px; padding: 10px 20px 16px; font-size: 12px; color: var(--ink-dim); font-variant-numeric: tabular-nums; flex-wrap: wrap; }
.yr-crm__empty { padding: 40px; text-align: center; color: var(--ink-dim); }
.yr-crm[data-reduced] * { animation: none !important; transition: none !important; }
@container (max-width: 760px) {
  .yr-crm__pipe { grid-template-columns: repeat(5, 150px); overflow-x: auto; }
  .yr-crm__wrap { margin: 0 12px; }
  .yr-crm__top, .yr-crm__tools, .yr-crm__pipe, .yr-crm__foot { padding-left: 12px; padding-right: 12px; }
  .yr-crm__tabs { padding: 12px 12px 0; }
}
`;

const STAGES = ["Lead", "Qualified", "Proposal", "Negotiation", "Won"] as const;
type Stage = (typeof STAGES)[number];
const STAGE_TONE: Record<Stage, string> = { Lead: "var(--ink-faint)", Qualified: "color-mix(in srgb, var(--accent) 45%, var(--ok))", Proposal: "var(--accent)", Negotiation: "var(--warn)", Won: "var(--ok)" };
const OWNERS = ["Dana Reyes", "Sam Okafor", "Lee Park", "Mia Novak"];
export type Company = { id: number; name: string; industry: string; stage: Stage; owner: string; value: number; next: string; employees: number };
type View = { id: string; label: string; test: (c: Company) => boolean };
type Col = { key: keyof Company; label: string; num?: boolean; edit?: "text" | "number" | "date" | Stage[] | string[] };

const BASE_VIEWS: View[] = [
  { id: "all", label: "All companies", test: () => true },
  { id: "mine", label: "My accounts", test: (c) => c.owner === "Dana Reyes" },
  { id: "ent", label: "Enterprise", test: (c) => c.employees >= 1000 },
];
const COLS: Col[] = [
  { key: "name", label: "Company", edit: "text" },
  { key: "stage", label: "Stage", edit: [...STAGES] },
  { key: "owner", label: "Owner", edit: OWNERS },
  { key: "value", label: "Deal value", num: true, edit: "number" },
  { key: "employees", label: "Employees", num: true, edit: "number" },
  { key: "next", label: "Next step", edit: "date" },
];
const money = (n: number) => "$" + (n >= 1000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : n);

export function Crm({ companies }: { companies: Company[] }) {
  useCss("crm", CSS);
  const reduced = useReducedMotion();
  const { notify } = useShell();
  const [rows, setRows] = useState(companies);
  const [views, setViews] = useState(BASE_VIEWS);
  const [view, setView] = useState("all");
  const [stage, setStage] = useState<Stage | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: keyof Company; dir: 1 | -1 }>({ key: "value", dir: -1 });
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [editing, setEditing] = useState<{ id: number; key: keyof Company } | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  // Editing swaps the cell for an input; hand focus back to the cell after a keyboard commit or cancel.
  const refocus = (id: number, key: string) => requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>(`[data-cell="${id}-${key}"]`)?.focus());

  const active = views.find((v) => v.id === view) ?? views[0];
  const inView = rows.filter(active.test);
  const shown = useMemo(() => inView
    .filter((c) => !stage || c.stage === stage)
    .filter((c) => !q || `${c.name} ${c.industry} ${c.owner}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a[sort.key] > b[sort.key] ? 1 : a[sort.key] < b[sort.key] ? -1 : 0) * sort.dir), [inView, stage, q, sort]);
  const byStage = STAGES.map((s) => ({ s, list: inView.filter((c) => c.stage === s) }));
  const maxStage = Math.max(1, ...byStage.map((b) => b.list.reduce((t, c) => t + c.value, 0)));

  const update = (id: number, key: keyof Company, raw: string) => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [key]: typeof r[key] === "number" ? Math.max(0, Number(raw) || 0) : raw } : r)));
    setEditing(null);
  };
  const saveView = () => {
    const n = views.length - 2;
    const s = stage, text = q.toLowerCase();
    const label = s ? `${s} deals` : q ? `Search: ${q}` : `View ${n}`;
    const id = `v${Date.now()}`;
    setViews((vs) => [...vs, { id, label, test: (c) => active.test(c) && (!s || c.stage === s) && (!text || `${c.name} ${c.industry} ${c.owner}`.toLowerCase().includes(text)) }]);
    setView(id); setStage(null); setQ("");
  };
  const closeView = (id: string) => {
    const i = views.findIndex((v) => v.id === id);
    setViews((vs) => vs.filter((v) => v.id !== id));
    if (view === id) setView(views[i - 1]?.id ?? "all");
  };
  const addRow = () => {
    const id = Math.max(0, ...rows.map((r) => r.id)) + 1;
    setRows((rs) => [{ id, name: "New company", industry: "Unsorted", stage: "Lead", owner: "Dana Reyes", value: 0, next: "2026-11-03", employees: 10 }, ...rs]);
    setView("all"); setStage(null); setQ("");
    setEditing({ id, key: "name" });
  };
  const toggleAll = () => setSel(sel.size === shown.length ? new Set() : new Set(shown.map((c) => c.id)));
  const moveSel = (s: Stage) => { setRows((rs) => rs.map((r) => (sel.has(r.id) ? { ...r, stage: s } : r))); setSel(new Set()); };
  const removeSel = () => {
    const before = rows;
    setRows((rs) => rs.filter((r) => !sel.has(r.id))); setSel(new Set());
    notify(`${sel.size} ${sel.size === 1 ? "company" : "companies"} removed`, () => setRows(before));
  };

  const onTabKey = (e: React.KeyboardEvent, i: number) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    const n = (i + d + views.length) % views.length;
    setView(views[n].id); tabRefs.current[n]?.focus();
  };

  const cell = (c: Company, col: Col) => {
    const isEdit = editing?.id === c.id && editing.key === col.key;
    const v = c[col.key];
    if (isEdit) {
      const common = { autoFocus: true, className: "yr-crm__edit", "aria-label": `${col.label} for ${c.name}`, defaultValue: String(v),
        onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
          if (e.key === "Escape") { e.currentTarget.value = String(v); setEditing(null); refocus(c.id, col.key); }
          if (e.key === "Enter") { update(c.id, col.key, e.currentTarget.value); refocus(c.id, col.key); }
        },
        onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLSelectElement>) => update(c.id, col.key, e.currentTarget.value) };
      return Array.isArray(col.edit)
        ? <select {...common} onChange={(e) => update(c.id, col.key, e.target.value)}>{col.edit.map((o) => <option key={o}>{o}</option>)}</select>
        : <input {...common} type={col.edit} min={col.num ? 0 : undefined} />;
    }
    let body: React.ReactNode = String(v);
    if (col.key === "name") body = <><Avatar name={c.name} letter={c.name[0]} square size={22} /><span><b style={{ fontWeight: 600 }}>{c.name}</b> <span style={{ color: "var(--ink-dim)" }}>· {c.industry}</span></span></>;
    if (col.key === "stage") body = <span className="yr-crm__badge" style={{ color: STAGE_TONE[c.stage], background: `color-mix(in srgb, ${STAGE_TONE[c.stage]} 14%, transparent)` }}>{c.stage}</span>;
    if (col.key === "value") body = "$" + c.value.toLocaleString("en-US");
    if (col.key === "employees") body = c.employees.toLocaleString("en-US");
    if (col.key === "next") body = new Date(c.next + "T00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return <button type="button" data-cell={`${c.id}-${col.key}`} className={cx("yr-crm__cell", col.num && "yr-crm__cell--num")} aria-label={`${col.label}: ${String(v)}. Press Enter to edit`}
      onClick={() => setEditing({ id: c.id, key: col.key })}>{body}</button>;
  };

  return (
    <div className="yr-crm" ref={rootRef} data-reduced={reduced ? "" : undefined}>
      <div className="yr-crm__top">
        <span className="yr-crm__count">{rows.length} companies</span>
        <span className="yr-crm__spacer" />
        <button type="button" className="yr-crm__btn" onClick={saveView}>Save as view</button>
        <button type="button" className="yr-crm__btn yr-crm__btn--primary" onClick={addRow}>+ Add company</button>
      </div>

      <div className="yr-crm__tabs" role="tablist" aria-label="Views">
        {views.map((v, i) => (
          <div key={v.id} className="yr-crm__tab" data-on={v.id === view ? "" : undefined}>
            <button ref={(el) => { tabRefs.current[i] = el; }} type="button" role="tab" aria-selected={v.id === view} tabIndex={v.id === view ? 0 : -1}
              onClick={() => { setView(v.id); setSel(new Set()); }} onKeyDown={(e) => onTabKey(e, i)}>{v.label}</button>
            {i > 0 && <button type="button" className="yr-crm__x" aria-label={`Close ${v.label}`} onClick={() => closeView(v.id)}>×</button>}
          </div>
        ))}
        <button type="button" className="yr-crm__addtab" onClick={saveView} aria-label="New view from current filters">+ View</button>
      </div>

      <div className="yr-crm__pipe" role="group" aria-label="Pipeline by stage">
        {byStage.map(({ s, list }) => {
          const total = list.reduce((t, c) => t + c.value, 0);
          return (
            <button key={s} type="button" className="yr-crm__stage" aria-pressed={stage === s} onClick={() => setStage(stage === s ? null : s)}>
              <span className="yr-crm__stage-name"><span>{s}</span><span>{list.length}</span></span>
              <span className="yr-crm__stage-val">{money(total)}</span>
              <span className="yr-crm__stage-bar"><i style={{ width: `${(total / maxStage) * 100}%`, background: STAGE_TONE[s] }} /></span>
            </button>
          );
        })}
      </div>

      <div className="yr-crm__tools">
        <label className="yr-crm__search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" style={{ color: "var(--ink-faint)" }}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search companies, owners" aria-label="Search companies" onKeyDown={(e) => e.key === "Escape" && setQ("")} />
        </label>
        {stage && <button type="button" className="yr-crm__btn" onClick={() => setStage(null)}>Stage: {stage} ×</button>}
        <span className="yr-crm__spacer" />
        {sel.size > 0 && <>
          <span className="yr-crm__sel">{sel.size} selected</span>
          <select className="yr-crm__btn" aria-label="Move selected to stage" value="" onChange={(e) => e.target.value && moveSel(e.target.value as Stage)}>
            <option value="">Move to…</option>{STAGES.map((s) => <option key={s}>{s}</option>)}
          </select>
          <button type="button" className="yr-crm__btn yr-crm__btn--danger" onClick={removeSel}>Remove</button>
        </>}
      </div>

      <div className="yr-crm__wrap">
        <table className="yr-crm__table" aria-label={`${active.label}, ${shown.length} companies`}>
          <thead><tr>
            <th className="yr-crm__box"><input type="checkbox" aria-label="Select all" checked={shown.length > 0 && sel.size === shown.length} onChange={toggleAll} /></th>
            {COLS.map((col) => (
              <th key={col.key} aria-sort={sort.key === col.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"} style={{ textAlign: col.num ? "right" : "left" }}>
                <button type="button" className="yr-crm__th" onClick={() => setSort({ key: col.key, dir: sort.key === col.key ? (-sort.dir as 1 | -1) : 1 })}>
                  {col.label}<span aria-hidden="true" style={{ opacity: sort.key === col.key ? 1 : 0.25 }}>{sort.key === col.key && sort.dir === -1 ? "↓" : "↑"}</span>
                </button>
              </th>
            ))}
          </tr></thead>
          <tbody>
            {shown.map((c, i) => (
              <tr key={c.id} data-sel={sel.has(c.id) ? "" : undefined} style={{ animationDelay: `${Math.min(i, 10) * 25}ms` }}>
                <td className="yr-crm__box"><input type="checkbox" aria-label={`Select ${c.name}`} checked={sel.has(c.id)}
                  onChange={() => setSel((s) => { const n = new Set(s); n.has(c.id) ? n.delete(c.id) : n.add(c.id); return n; })} /></td>
                {COLS.map((col) => <td key={col.key} style={{ minWidth: col.key === "name" ? 220 : undefined }}>{cell(c, col)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <div className="yr-crm__empty">No companies match. Clear the search or pick another stage.</div>}
      </div>

      <div className="yr-crm__foot">
        <span>{shown.length} of {inView.length} in {active.label}</span>
        <span>Pipeline {money(shown.reduce((t, c) => t + c.value, 0))} · Click any cell to edit</span>
      </div>
    </div>
  );
}

const SAMPLE: Company[] = [
  ["Northwind Traders", "Wholesale", "Negotiation", "Dana Reyes", 84000, "2026-11-04", 1200],
  ["Contoso", "Software", "Proposal", "Sam Okafor", 126000, "2026-11-06", 5400],
  ["Fabrikam", "Manufacturing", "Qualified", "Lee Park", 42000, "2026-11-10", 860],
  ["Tailspin Toys", "Retail", "Lead", "Mia Novak", 18000, "2026-11-12", 140],
  ["Litware", "Software", "Won", "Dana Reyes", 64000, "2026-10-30", 320],
  ["Adatum", "Finance", "Proposal", "Lee Park", 98000, "2026-11-05", 2300],
  ["Wingtip Labs", "Biotech", "Qualified", "Sam Okafor", 37000, "2026-11-14", 210],
  ["Proseware", "Education", "Lead", "Dana Reyes", 12500, "2026-11-18", 95],
  ["Coho Vineyard", "Food", "Negotiation", "Mia Novak", 29000, "2026-11-08", 180],
  ["Alpine Ski House", "Travel", "Won", "Lee Park", 51000, "2026-10-28", 1400],
  ["Trey Research", "Consulting", "Qualified", "Dana Reyes", 46000, "2026-11-11", 640],
  ["Blue Yonder Air", "Travel", "Lead", "Sam Okafor", 22000, "2026-11-20", 3100],
].map(([name, industry, stage, owner, value, next, employees], i) => ({ id: i + 1, name, industry, stage, owner, value, next, employees }) as Company);

export function Demo() {
  return <AppShell active="companies" title="Companies"><Crm companies={SAMPLE} /></AppShell>;
}
