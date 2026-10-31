// Data table: a spreadsheet-style grid with cell and range selection, in-place editing, copy and paste, undo and redo, and column sorting.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-data-table { width: 680px; max-width: 100%; box-sizing: border-box; border-radius: 16px; border: 1px solid var(--line); background: var(--surface);
  color: var(--ink); font-family: var(--font); font-size: 13px; overflow: hidden; }
.yr-data-table__bar { display: flex; align-items: center; gap: 4px; padding: 8px 10px; border-bottom: 1px solid var(--line); flex-wrap: wrap; }
.yr-data-table__btn { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 12px; padding: 5px 9px; border-radius: 8px; border: 1px solid transparent;
  background: transparent; color: var(--ink-dim); cursor: pointer; transition: background 160ms, color 160ms, transform 250ms cubic-bezier(.34,1.56,.64,1); }
.yr-data-table__btn:hover:not(:disabled) { background: var(--track); color: var(--ink); }
.yr-data-table__btn:active:not(:disabled) { transform: scale(.94); }
.yr-data-table__btn:disabled { opacity: .4; cursor: default; }
.yr-data-table__btn svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.yr-data-table__hint { margin-left: auto; font-size: 11px; color: var(--ink-faint); }
.yr-data-table__btn:focus-visible, .yr-data-table__th button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.yr-data-table__scroll { position: relative; overflow-x: auto; outline: none; }
.yr-data-table__scroll:focus-visible { box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--accent) 40%, transparent); }
.yr-data-table__grid { width: 100%; min-width: 600px; border-collapse: collapse; table-layout: fixed; user-select: none; }
.yr-data-table__th { padding: 0; border-bottom: 1px solid var(--line); background: color-mix(in srgb, var(--ink) 3%, transparent); }
.yr-data-table__th button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 4px; width: 100%; padding: 8px 10px; font-size: 11px; font-weight: 600;
  letter-spacing: .02em; color: var(--ink-dim); cursor: pointer; transition: color 160ms; }
.yr-data-table__th button:hover { color: var(--ink); }
.yr-data-table__th[data-num] button { justify-content: flex-end; }
.yr-data-table__arrow { width: 10px; height: 10px; opacity: 0; transition: transform 300ms cubic-bezier(.34,1.56,.64,1), opacity 160ms; fill: none; stroke: currentColor; stroke-width: 1.8; }
.yr-data-table__th[aria-sort="ascending"] .yr-data-table__arrow { opacity: 1; }
.yr-data-table__th[aria-sort="descending"] .yr-data-table__arrow { opacity: 1; transform: rotate(180deg); }
.yr-data-table__th[aria-sort] button { color: var(--ink); }
.yr-data-table__td { position: relative; padding: 0 10px; height: 34px; border-bottom: 1px solid var(--line); border-right: 1px solid color-mix(in srgb, var(--line) 60%, transparent);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: cell; transition: background 140ms; }
.yr-data-table__td[data-num] { text-align: right; font-family: var(--mono); font-size: 12px; font-variant-numeric: tabular-nums; }
.yr-data-table__td[aria-selected="true"] { background: color-mix(in srgb, var(--accent) 10%, transparent); }
.yr-data-table__td[data-flash] { animation: yr-data-table-flash 900ms ease-out; }
.yr-data-table__input { position: absolute; inset: 0; width: 100%; box-sizing: border-box; border: 0; padding: 0 9px; font: inherit; color: var(--ink);
  background: var(--surface); outline: 2px solid var(--accent); outline-offset: -2px; text-align: inherit; }
.yr-data-table__input[data-bad] { outline-color: var(--danger); animation: yr-data-table-shake 300ms; }
.yr-data-table__range { position: absolute; pointer-events: none; border: 2px solid var(--accent); border-radius: 2px; box-sizing: border-box;
  transition: top 160ms cubic-bezier(.22,1,.36,1), left 160ms cubic-bezier(.22,1,.36,1), width 160ms cubic-bezier(.22,1,.36,1), height 160ms cubic-bezier(.22,1,.36,1); }
.yr-data-table__foot { display: flex; justify-content: space-between; gap: 12px; padding: 8px 12px; font-size: 11px; color: var(--ink-faint); flex-wrap: wrap; }
.yr-data-table__foot b { font-weight: 500; color: var(--ink-dim); font-family: var(--mono); }
.yr-data-table__status { color: var(--ink-dim); animation: yr-data-table-in 300ms cubic-bezier(.22,1,.36,1); }
.yr-data-table[data-reduced] * { transition: none; animation: none; }
@keyframes yr-data-table-flash { from { background: color-mix(in srgb, var(--ok) 30%, transparent); } }
@keyframes yr-data-table-shake { 25% { transform: translateX(-3px); } 75% { transform: translateX(3px); } }
@keyframes yr-data-table-in { from { opacity: 0; transform: translateY(4px); } }
`;

export type Column<R> = { key: keyof R & string; label: string; width?: number; numeric?: boolean; format?: (v: R[keyof R]) => string };
type Cell = { r: number; c: number };
type Row = { id: string };

export type DataTableProps<R extends Row> = {
  columns: Column<R>[];
  initialRows: R[];
  onChange?: (rows: R[]) => void;
  className?: string;
};

const ICON = {
  undo: "M5 7h7a4 4 0 0 1 0 8H8M5 7l3-3M5 7l3 3",
  redo: "M15 7H8a4 4 0 0 0 0 8h4M15 7l-3-3M15 7l-3 3",
  copy: "M7 7h9v9H7zM4 13V4h9",
  paste: "M7 4h6v3H7zM5 5.5H4v11h12v-11h-1",
};
const Icon = ({ d }: { d: string }) => <svg viewBox="0 0 20 20" aria-hidden="true"><path d={d} /></svg>;

/** Copy text with the async clipboard, falling back to a hidden textarea where that is blocked. */
async function writeClipboard(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const active = document.activeElement as HTMLElement | null;
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand("copy");
  ta.remove();
  active?.focus();
  return ok;
}

const parseTsv = (text: string) => text.replace(/\r/g, "").replace(/\n$/, "").split("\n").map((line) => line.split("\t"));

export function DataTable<R extends Row>({ columns, initialRows, onChange, className }: DataTableProps<R>) {
  useCss("data-table", CSS);
  const reduced = useReducedMotion();
  const uid = useId().replace(/:/g, "");
  const [rows, setRows] = useState(initialRows);
  const [hist, setHist] = useState<{ past: R[][]; future: R[][] }>({ past: [], future: [] });
  const [sort, setSort] = useState<{ c: number; dir: 1 | -1 } | null>(null);
  const [anchor, setAnchor] = useState<Cell>({ r: 0, c: 0 });
  const [focus, setFocus] = useState<Cell>({ r: 0, c: 0 });
  const [edit, setEdit] = useState<{ value: string; bad?: boolean } | null>(null);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState({ text: "", n: 0 });
  const scroller = useRef<HTMLDivElement>(null);
  const range = useRef<HTMLDivElement>(null);
  const clip = useRef(""); // last copied text, for paste when clipboard reading is not allowed
  const dragging = useRef(false);
  const open = useRef(false); // editor open; blur after Enter or Escape must not commit a second time
  const tops = useRef(new Map<string, number>());

  const view = sort
    ? [...rows].sort((a, b) => {
        const k = columns[sort.c].key, x = a[k], y = b[k];
        return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * sort.dir;
      })
    : rows;
  const nR = view.length, nC = columns.length;
  const r0 = Math.min(anchor.r, focus.r), r1 = Math.max(anchor.r, focus.r);
  const c0 = Math.min(anchor.c, focus.c), c1 = Math.max(anchor.c, focus.c);
  const say = (text: string) => setStatus((s) => ({ text, n: s.n + 1 }));

  // Changes go through here so every edit, paste and clear is one undo step.
  const apply = (cells: { id: string; key: string; raw: string }[]) => {
    let bad = 0;
    const changed = new Set<string>();
    const next = rows.map((row) => {
      const mine = cells.filter((x) => x.id === row.id);
      if (!mine.length) return row;
      const copy = { ...row } as Record<string, unknown>;
      for (const { key, raw } of mine) {
        const col = columns.find((c) => c.key === key)!;
        let v: string | number = raw.trim();
        if (col.numeric) {
          const n = v === "" ? 0 : Number(v.replace(/[$,\s]/g, ""));
          if (Number.isNaN(n)) { bad++; continue; }
          v = n;
        }
        if (copy[key] !== v) { copy[key] = v; changed.add(`${row.id}:${key}`); }
      }
      return copy as unknown as R;
    });
    if (bad) say(`${bad} value${bad > 1 ? "s were" : " was"} not a number and stayed as before`);
    if (!changed.size) return 0;
    setHist((h) => ({ past: [...h.past.slice(-49), rows], future: [] }));
    setRows(next);
    setFlash(changed);
    onChange?.(next);
    return changed.size;
  };

  const travel = (dir: "undo" | "redo") => {
    const from = dir === "undo" ? hist.past : hist.future;
    if (!from.length) return;
    const target = from[from.length - 1];
    setHist(dir === "undo" ? { past: hist.past.slice(0, -1), future: [...hist.future, rows] } : { past: [...hist.past, rows], future: hist.future.slice(0, -1) });
    setRows(target);
    setFlash(new Set(target.flatMap((row) => {
      const old = rows.find((x) => x.id === row.id);
      return columns.filter((c) => old?.[c.key] !== row[c.key]).map((c) => `${row.id}:${c.key}`);
    })));
    onChange?.(target);
    say(dir === "undo" ? "Undone" : "Redone");
  };

  const selectionText = () => view.slice(r0, r1 + 1).map((row) => columns.slice(c0, c1 + 1).map((c) => String(row[c.key])).join("\t")).join("\n");

  const paste = (text: string) => {
    const grid = parseTsv(text);
    const single = grid.length === 1 && grid[0].length === 1;
    // One value fills the whole selection; a block pastes from the top-left cell, clipped at the edges.
    const h = single ? r1 - r0 + 1 : grid.length, w = single ? c1 - c0 + 1 : grid[0].length;
    const cells = [];
    for (let i = 0; i < h && r0 + i < nR; i++)
      for (let j = 0; j < w && c0 + j < nC; j++)
        cells.push({ id: view[r0 + i].id, key: columns[c0 + j].key, raw: single ? grid[0][0] : grid[i][j] ?? "" });
    const n = apply(cells);
    if (n) {
      say(`Pasted ${n} cell${n > 1 ? "s" : ""}`);
      setAnchor({ r: r0, c: c0 });
      setFocus({ r: Math.min(nR - 1, r0 + h - 1), c: Math.min(nC - 1, c0 + w - 1) });
    }
  };

  const clear = () => {
    const cells = [];
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cells.push({ id: view[r].id, key: columns[c].key, raw: "" });
    const n = apply(cells);
    if (n) say(`Cleared ${n} cell${n > 1 ? "s" : ""}`);
  };

  const copy = async () => {
    const text = selectionText();
    clip.current = text;
    const n = (r1 - r0 + 1) * (c1 - c0 + 1);
    say((await writeClipboard(text)) ? `Copied ${n} cell${n > 1 ? "s" : ""}` : "Copied inside the table only");
  };
  const pasteFromButton = async () => {
    let text = clip.current;
    try { text = await navigator.clipboard.readText(); } catch { /* reading needs permission; use the table's own copy */ }
    if (text) paste(text);
    else say("Nothing to paste yet");
    scroller.current?.focus();
  };

  const go = (cell: Cell, extend = false) => {
    const next = { r: Math.max(0, Math.min(nR - 1, cell.r)), c: Math.max(0, Math.min(nC - 1, cell.c)) };
    setFocus(next);
    if (!extend) setAnchor(next);
  };

  const startEdit = (value: string) => { open.current = true; setAnchor(focus); setEdit({ value }); };
  const stopEdit = () => { open.current = false; setEdit(null); scroller.current?.focus(); };
  // Returns false while the typed value is not allowed, so the editor stays open.
  const commit = (move: Cell | null) => {
    if (!edit || !open.current) return true;
    const col = columns[focus.c];
    if (col.numeric && Number.isNaN(Number(edit.value.trim().replace(/[$,\s]/g, "")))) {
      setEdit({ ...edit, bad: true });
      say(`${col.label} needs a number`);
      return false;
    }
    apply([{ id: view[focus.r].id, key: col.key, raw: edit.value }]);
    stopEdit();
    if (move) go({ r: focus.r + move.r, c: focus.c + move.c });
    return true;
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (edit || e.target !== e.currentTarget) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    const moves: Record<string, Cell> = { ArrowUp: { r: -1, c: 0 }, ArrowDown: { r: 1, c: 0 }, ArrowLeft: { r: 0, c: -1 }, ArrowRight: { r: 0, c: 1 } };
    if (moves[k]) {
      e.preventDefault();
      const m = moves[k];
      go(mod ? { r: m.r ? (m.r > 0 ? nR - 1 : 0) : focus.r, c: m.c ? (m.c > 0 ? nC - 1 : 0) : focus.c } : { r: focus.r + m.r, c: focus.c + m.c }, e.shiftKey);
    } else if (k === "Tab") {
      const next = focus.c + (e.shiftKey ? -1 : 1);
      if (next < 0 || next >= nC) return; // let Tab leave the grid at the edges
      e.preventDefault();
      go({ r: focus.r, c: next });
    } else if (k === "Home" || k === "End") { e.preventDefault(); go({ r: focus.r, c: k === "Home" ? 0 : nC - 1 }, e.shiftKey); }
    else if (k === "Enter" || k === "F2") { e.preventDefault(); startEdit(String(view[focus.r][columns[focus.c].key])); }
    else if (k === "Delete" || k === "Backspace") { e.preventDefault(); clear(); }
    else if (k === "Escape") setAnchor(focus);
    else if (mod && k.toLowerCase() === "z") { e.preventDefault(); travel(e.shiftKey ? "redo" : "undo"); }
    else if (mod && k.toLowerCase() === "y") { e.preventDefault(); travel("redo"); }
    else if (mod && k.toLowerCase() === "a") { e.preventDefault(); setAnchor({ r: 0, c: 0 }); setFocus({ r: nR - 1, c: nC - 1 }); }
    else if (k.length === 1 && !mod && !e.altKey) { e.preventDefault(); startEdit(k); }
  };

  // Native clipboard events carry the data without a permission prompt, so keyboard copy and paste use them.
  const onCopy = (e: React.ClipboardEvent) => {
    if (edit) return;
    e.preventDefault();
    const text = selectionText();
    clip.current = text;
    e.clipboardData.setData("text/plain", text);
    const n = (r1 - r0 + 1) * (c1 - c0 + 1);
    say(`Copied ${n} cell${n > 1 ? "s" : ""}`);
  };
  const onCut = (e: React.ClipboardEvent) => { if (edit) return; onCopy(e); clear(); };
  const onPaste = (e: React.ClipboardEvent) => {
    if (edit) return;
    e.preventDefault();
    paste(e.clipboardData.getData("text/plain") || clip.current);
  };

  const toggleSort = (c: number) => {
    setSort((s) => (!s || s.c !== c ? { c, dir: 1 } : s.dir === 1 ? { c, dir: -1 } : null));
    open.current = false;
    setEdit(null);
  };

  useEffect(() => {
    const up = () => { dragging.current = false; };
    addEventListener("pointerup", up);
    return () => removeEventListener("pointerup", up);
  }, []);
  useEffect(() => {
    if (!flash.size) return;
    const t = setTimeout(() => setFlash(new Set()), 900);
    return () => clearTimeout(t);
  }, [flash]);

  // Selection outline glides between cells; rows slide to their new place after a sort.
  useLayoutEffect(() => {
    const box = scroller.current, out = range.current;
    if (!box || !out) return;
    const a = box.querySelector<HTMLElement>(`#${uid}-${r0}-${c0}`), b = box.querySelector<HTMLElement>(`#${uid}-${r1}-${c1}`);
    if (a && b) {
      const base = box.getBoundingClientRect(), ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      Object.assign(out.style, {
        left: `${ra.left - base.left + box.scrollLeft}px`, top: `${ra.top - base.top}px`,
        width: `${rb.right - ra.left}px`, height: `${rb.bottom - ra.top}px`,
      });
    }
    box.querySelectorAll<HTMLElement>("tr[data-id]").forEach((tr) => {
      const id = tr.dataset.id!, top = tr.offsetTop, old = tops.current.get(id);
      if (!reduced && old !== undefined && old !== top)
        tr.animate([{ transform: `translateY(${old - top}px)` }, { transform: "none" }], { duration: 480, easing: "cubic-bezier(.22,1,.36,1)" });
      tops.current.set(id, top);
    });
  });

  const nums = view.slice(r0, r1 + 1).flatMap((row) => columns.slice(c0, c1 + 1).filter((c) => c.numeric).map((c) => Number(row[c.key])));
  const ref = (r: number, c: number) => `${String.fromCharCode(65 + c)}${r + 1}`;

  return (
    <div className={cx("yr-data-table", className)} data-reduced={reduced ? "" : undefined}>
      <div className="yr-data-table__bar" role="toolbar" aria-label="Table actions">
        <button type="button" className="yr-data-table__btn" onClick={() => travel("undo")} disabled={!hist.past.length} aria-keyshortcuts="Control+Z"><Icon d={ICON.undo} />Undo</button>
        <button type="button" className="yr-data-table__btn" onClick={() => travel("redo")} disabled={!hist.future.length} aria-keyshortcuts="Control+Y"><Icon d={ICON.redo} />Redo</button>
        <button type="button" className="yr-data-table__btn" onClick={copy} aria-keyshortcuts="Control+C"><Icon d={ICON.copy} />Copy</button>
        <button type="button" className="yr-data-table__btn" onClick={pasteFromButton} aria-keyshortcuts="Control+V"><Icon d={ICON.paste} />Paste</button>
        <span className="yr-data-table__hint">Drag to select, type or double-click to edit</span>
      </div>
      <div ref={scroller} className="yr-data-table__scroll" tabIndex={0} role="grid" aria-label="Accounts" aria-rowcount={nR + 1} aria-colcount={nC}
        aria-multiselectable="true" aria-activedescendant={`${uid}-${focus.r}-${focus.c}`}
        onKeyDown={onKey} onCopy={onCopy} onCut={onCut} onPaste={onPaste}>
        <table className="yr-data-table__grid" role="presentation">
          <colgroup>{columns.map((c) => <col key={c.key} style={{ width: c.width }} />)}</colgroup>
          <thead>
            <tr role="row">
              {columns.map((c, i) => (
                <th key={c.key} role="columnheader" className="yr-data-table__th" data-num={c.numeric ? "" : undefined}
                  aria-sort={sort?.c === i ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                  <button type="button" onClick={() => toggleSort(i)} title={`Sort by ${c.label}`}>
                    {c.label}
                    <svg className="yr-data-table__arrow" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 8V2M2 5l3-3 3 3" /></svg>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((row, r) => (
              <tr key={row.id} data-id={row.id} role="row">
                {columns.map((col, c) => {
                  const inRange = r >= r0 && r <= r1 && c >= c0 && c <= c1;
                  const isFocus = r === focus.r && c === focus.c;
                  return (
                    <td key={col.key} id={`${uid}-${r}-${c}`} role="gridcell" className="yr-data-table__td" aria-selected={inRange}
                      data-num={col.numeric ? "" : undefined} data-flash={flash.has(`${row.id}:${col.key}`) ? "" : undefined}
                      onPointerDown={(e) => {
                        if (edit && (isFocus || !commit(null))) return;
                        e.preventDefault();
                        scroller.current?.focus();
                        dragging.current = true;
                        go({ r, c }, e.shiftKey);
                      }}
                      onPointerEnter={() => { if (dragging.current) setFocus({ r, c }); }}
                      onDoubleClick={() => { open.current = true; setAnchor({ r, c }); setFocus({ r, c }); setEdit({ value: String(row[col.key]) }); }}>
                      {isFocus && edit ? (
                        <input className="yr-data-table__input" autoFocus aria-label={`Edit ${col.label}, row ${r + 1}`} value={edit.value} data-bad={edit.bad ? "" : undefined}
                          inputMode={col.numeric ? "decimal" : undefined}
                          onFocus={(e) => { if (edit.value.length > 1) e.currentTarget.select(); }}
                          onChange={(e) => setEdit({ value: e.target.value })}
                          onBlur={() => commit(null)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") { e.preventDefault(); commit({ r: e.shiftKey ? -1 : 1, c: 0 }); }
                            else if (e.key === "Tab") { e.preventDefault(); commit({ r: 0, c: e.shiftKey ? -1 : 1 }); }
                            else if (e.key === "Escape") { e.preventDefault(); stopEdit(); }
                          }} />
                      ) : col.format ? col.format(row[col.key]) : row[col.key]}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div ref={range} className="yr-data-table__range" aria-hidden="true" />
      </div>
      <div className="yr-data-table__foot">
        <span>
          <b>{r0 === r1 && c0 === c1 ? ref(r0, c0) : `${ref(r0, c0)}:${ref(r1, c1)}`}</b>
          {nums.length > 1 && <> · Sum <b>{nums.reduce((a, b) => a + b, 0).toLocaleString("en-US")}</b> · Avg <b>{Math.round(nums.reduce((a, b) => a + b, 0) / nums.length).toLocaleString("en-US")}</b></>}
        </span>
        <span key={status.n} className="yr-data-table__status" role="status">{status.text}</span>
      </div>
    </div>
  );
}

type Account = { id: string; name: string; owner: string; region: string; seats: number; mrr: number };
const ACCOUNTS: Account[] = [
  { id: "a1", name: "Northwind Traders", owner: "Mara Lind", region: "EMEA", seats: 240, mrr: 18400 },
  { id: "a2", name: "Contoso Health", owner: "Ravi Iyer", region: "N. America", seats: 85, mrr: 6120 },
  { id: "a3", name: "Fabrikam Labs", owner: "Kenji Sato", region: "APAC", seats: 410, mrr: 29750 },
  { id: "a4", name: "Tailspin Air", owner: "Mara Lind", region: "EMEA", seats: 32, mrr: 2240 },
  { id: "a5", name: "Litware Media", owner: "Ana Costa", region: "LATAM", seats: 128, mrr: 9300 },
  { id: "a6", name: "Adatum Bank", owner: "Ravi Iyer", region: "N. America", seats: 560, mrr: 41200 },
  { id: "a7", name: "Atlas Freight", owner: "Kenji Sato", region: "APAC", seats: 64, mrr: 4480 },
];
const money = (v: unknown) => `$${Number(v).toLocaleString("en-US")}`;

export function Demo() {
  return (
    <DataTable<Account>
      initialRows={ACCOUNTS}
      columns={[
        { key: "name", label: "Account", width: 170 },
        { key: "owner", label: "Owner", width: 120 },
        { key: "region", label: "Region", width: 110 },
        { key: "seats", label: "Seats", numeric: true, width: 80 },
        { key: "mrr", label: "MRR", numeric: true, width: 100, format: money },
      ]} />
  );
}
