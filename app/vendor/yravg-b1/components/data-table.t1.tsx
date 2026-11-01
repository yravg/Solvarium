// Data Table, template 1: affectUI's Data Table (clean style), ported one to one.
// A spreadsheet-like grid: click or drag to select cells, double-click or type to edit, copy, cut and paste
// ranges, tag pickers, sorting, row checkboxes, Add row, undo and redo.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from "react";

export type TagTone = "blue" | "violet" | "pink" | "green" | "amber" | "gray";
export type DataColumn = {
  key: string;
  label: string;
  icon?: ReactNode;
  width?: number | string;
  type?: "title" | "tag" | "link" | "number" | "text";
  editable?: boolean;
  options?: string[];
};
export type DataRow = { id: string; logo?: ReactNode; [key: string]: unknown };

export type DataTableProps = {
  title: string;
  icon?: ReactNode;
  columns: DataColumn[];
  rows: DataRow[];
  tagTones?: Record<string, TagTone>;
  editable?: boolean;
  onRowsChange?: (rows: DataRow[]) => void;
  onSelectionChange?: (ids: string[]) => void;
  className?: string;
};

type Cell = { r: number; c: number };
type Range = { r1: number; r2: number; c1: number; c2: number };
type Api = {
  down: (e: PointerEvent<HTMLElement>, r: number, c: number, editing: boolean) => void;
  enter: (r: number, c: number) => void;
  edit: (r: number, c: number) => void;
  toggle: (id: string) => void;
  change: (value: string) => void;
  done: (r: number, c: number, commit: boolean, move?: "down" | "right", value?: string) => void;
  options: (column: DataColumn) => string[];
};

const text = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
const letter = (c: number) => String.fromCharCode(65 + (c % 26));
const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** Typed or pasted text as a cell value: numbers stay numbers in number columns. */
function parse(value: string, column: DataColumn) {
  const trimmed = value.trim();
  if (column.type !== "number") return trimmed;
  if (trimmed === "") return "";
  const n = Number(trimmed.replace(/[^\d.,-]/g, "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : trimmed;
}

const NO_TONES: Record<string, TagTone> = {};

export function DataTable({
  title,
  icon,
  columns,
  rows: initialRows,
  tagTones = NO_TONES,
  editable = true,
  onRowsChange,
  onSelectionChange,
  className,
}: DataTableProps) {
  const [rows, setRows] = useState(initialRows);
  const history = useRef<{ past: DataRow[][]; future: DataRow[][] }>({ past: [], future: [] });
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [active, setActiveState] = useState<Cell | null>(null);
  const [anchor, setAnchorState] = useState<Cell | null>(null);
  // Mirrors of active/anchor that key and pointer handlers read synchronously.
  const cursor = useRef<{ active: Cell | null; anchor: Cell | null }>({ active: null, anchor: null });
  const setActive = (cell: Cell | null) => {
    cursor.current.active = cell;
    setActiveState(cell);
  };
  const setAnchor = (cell: Cell | null) => {
    cursor.current.anchor = cell;
    setAnchorState(cell);
  };
  const [editing, setEditing] = useState<{ cell: Cell; value: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [, rerender] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const morphRef = useSmoothHeight(gridRef);
  const added = useRef(0);

  const view = useMemo(() => {
    if (!sort) return rows;
    const column = columns.find((c) => c.key === sort.key);
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = a[sort.key];
      const y = b[sort.key];
      // Empty cells always sink to the bottom.
      return text(x) === "" ? 1 : text(y) === "" ? -1 : column?.type === "number" ? (Number(x) - Number(y)) * dir : text(x).localeCompare(text(y), undefined, { numeric: true }) * dir;
    });
  }, [rows, sort, columns]);

  const canEdit = (c: number) => editable && columns[c]?.editable !== false;
  const commit = (next: DataRow[]) => {
    history.current.past.push(rows);
    if (history.current.past.length > 100) history.current.past.shift();
    history.current.future = [];
    setRows(next);
    onRowsChange?.(next);
  };
  const undo = () => {
    const prev = history.current.past.pop();
    if (!prev) return;
    history.current.future.push(rows);
    setRows(prev);
    onRowsChange?.(prev);
  };
  const redo = () => {
    const next = history.current.future.pop();
    if (!next) return;
    history.current.past.push(rows);
    setRows(next);
    onRowsChange?.(next);
  };

  const range = useMemo<Range | null>(() => {
    if (!active) return null;
    const from = anchor ?? active;
    return { r1: Math.min(from.r, active.r), r2: Math.max(from.r, active.r), c1: Math.min(from.c, active.c), c2: Math.max(from.c, active.c) };
  }, [active, anchor]);

  /** Write a block of text values starting at a cell, skipping read-only columns. */
  const write = (at: Cell, block: string[][]) => {
    const changes = new Map<string, Record<string, unknown>>();
    block.forEach((line, dr) =>
      line.forEach((value, dc) => {
        const row = view[at.r + dr];
        const c = at.c + dc;
        const column = columns[c];
        if (row && column && canEdit(c)) changes.set(row.id, { ...changes.get(row.id), [column.key]: parse(value, column) });
      }),
    );
    if (changes.size) commit(rows.map((row) => (changes.has(row.id) ? { ...row, ...changes.get(row.id) } : row)));
  };
  const moveTo = (cell: Cell, extend = false) => {
    const r = Math.max(0, Math.min(view.length - 1, cell.r));
    const c = Math.max(0, Math.min(columns.length - 1, cell.c));
    if (extend) {
      if (!cursor.current.anchor) setAnchor(cursor.current.active ?? { r, c });
    } else setAnchor(null);
    setActive({ r, c });
  };
  const startEdit = (cell: Cell, value?: string) => {
    if (canEdit(cell.c) && view[cell.r]) setEditing({ cell, value: value ?? text(view[cell.r][columns[cell.c].key]) });
  };
  const finishEdit = (keep: boolean, next?: Cell, value?: string) => {
    if (editing && keep) {
      const v = value ?? editing.value;
      if (v !== text(view[editing.cell.r]?.[columns[editing.cell.c].key])) write(editing.cell, [[v]]);
    }
    setEditing(null);
    if (next) moveTo(next);
    requestAnimationFrame(() => gridRef.current?.focus({ preventScroll: true }));
  };

  useEffect(() => {
    if (active) gridRef.current?.querySelector(`[data-cell="${active.r}-${active.c}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active]);
  useEffect(() => {
    if (!dragging) return;
    const stop = () => setDragging(false);
    window.addEventListener("pointerup", stop);
    return () => window.removeEventListener("pointerup", stop);
  }, [dragging]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (editing) return;
    const mod = isMac() ? e.metaKey : e.ctrlKey;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      return e.shiftKey ? redo() : undo();
    }
    if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      return redo();
    }
    if (mod && e.key.toLowerCase() === "a") {
      e.preventDefault();
      setAnchor({ r: 0, c: 0 });
      setActive({ r: view.length - 1, c: columns.length - 1 });
      return;
    }
    const cell = cursor.current.active;
    if (!cell) {
      if (e.key.startsWith("Arrow") || e.key === "Enter") {
        e.preventDefault();
        moveTo({ r: 0, c: 0 });
      }
      return;
    }
    const { r, c } = cell;
    const moves: Record<string, Cell> = {
      ArrowUp: { r: mod ? 0 : r - 1, c },
      ArrowDown: { r: mod ? view.length - 1 : r + 1, c },
      ArrowLeft: { r, c: mod ? 0 : c - 1 },
      ArrowRight: { r, c: mod ? columns.length - 1 : c + 1 },
      Home: { r: mod ? 0 : r, c: 0 },
      End: { r: mod ? view.length - 1 : r, c: columns.length - 1 },
    };
    if (moves[e.key]) {
      e.preventDefault();
      return moveTo(moves[e.key], e.shiftKey);
    }
    if (e.key === "Tab") {
      e.preventDefault();
      return moveTo({ r, c: c + (e.shiftKey ? -1 : 1) });
    }
    if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      return startEdit(cell);
    }
    if (e.key === "Escape") return setAnchor(null);
    if ((e.key === "Delete" || e.key === "Backspace") && range) {
      e.preventDefault();
      const blank = Array.from({ length: range.r2 - range.r1 + 1 }, () => Array.from({ length: range.c2 - range.c1 + 1 }, () => ""));
      return write({ r: range.r1, c: range.c1 }, blank);
    }
    // Typing a character starts editing with it (tags open their picker with Enter instead).
    if (e.key.length === 1 && !mod && !e.altKey && columns[c].type !== "tag") {
      e.preventDefault();
      startEdit(cell, e.key);
    }
  };
  const selectionText = () =>
    range
      ? view
          .slice(range.r1, range.r2 + 1)
          .map((row) =>
            columns
              .slice(range.c1, range.c2 + 1)
              .map((col) => text(row[col.key]).replace(/[\t\n]/g, " "))
              .join("\t"),
          )
          .join("\n")
      : "";
  const onCopy = (e: ClipboardEvent<HTMLDivElement>) => {
    if (editing || !range) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", selectionText());
  };
  const onCut = (e: ClipboardEvent<HTMLDivElement>) => {
    if (editing || !range) return;
    onCopy(e);
    const blank = Array.from({ length: range.r2 - range.r1 + 1 }, () => Array.from({ length: range.c2 - range.c1 + 1 }, () => ""));
    write({ r: range.r1, c: range.c1 }, blank);
  };
  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    if (editing || !active) return;
    e.preventDefault();
    const data = e.clipboardData.getData("text/plain").replace(/\r/g, "").replace(/\n$/, "");
    if (!data) return;
    const block = data.split("\n").map((line) => line.split("\t"));
    // One value pasted into a range fills the whole range.
    if (block.length === 1 && block[0].length === 1 && range) {
      const fill = Array.from({ length: range.r2 - range.r1 + 1 }, () => Array.from({ length: range.c2 - range.c1 + 1 }, () => block[0][0]));
      return write({ r: range.r1, c: range.c1 }, fill);
    }
    write(range ? { r: range.r1, c: range.c1 } : active, block);
  };
  const toggleSort = (key: string) => setSort((s) => (s?.key === key ? (s.dir === "asc" ? { key, dir: "desc" } : null) : { key, dir: "asc" }));
  const select = (ids: Set<string>) => {
    setChecked(ids);
    onSelectionChange?.(rows.filter((row) => ids.has(row.id)).map((row) => row.id));
  };
  const allChecked = view.length > 0 && checked.size === view.length;
  const someChecked = checked.size > 0 && !allChecked;
  const addRow = () => {
    added.current += 1;
    const key = columns.find((c) => c.type === "title")?.key ?? columns[0].key;
    const row: DataRow = { id: `new-${added.current}`, [key]: "" };
    commit([...rows, row]);
    setSort(null);
    const cell = { r: rows.length, c: Math.max(0, columns.findIndex((c) => c.key === key)) };
    setActive(cell);
    setAnchor(null);
    setEditing({ cell, value: "" });
  };
  const deleteChecked = () => {
    commit(rows.filter((row) => !checked.has(row.id)));
    select(new Set());
    setActive(null);
    setAnchor(null);
  };
  const optionsFor = (column: DataColumn) => column.options ?? [...new Set(rows.map((row) => text(row[column.key])).filter(Boolean))];
  const summary = (() => {
    if (!range || !active) return null;
    if ((range.r2 - range.r1 + 1) * (range.c2 - range.c1 + 1) === 1) return `${letter(active.c)}${active.r + 1}`;
    let filled = 0;
    let sum = 0;
    let numeric = false;
    for (let r = range.r1; r <= range.r2; r++)
      for (let c = range.c1; c <= range.c2; c++) {
        const value = view[r]?.[columns[c].key];
        if (text(value) !== "") filled++;
        if (columns[c].type === "number" && typeof value === "number") {
          numeric = true;
          sum += value;
        }
      }
    return `${filled.toLocaleString("en-US")} ${filled === 1 ? "value" : "values"}${numeric ? ` · Sum ${sum.toLocaleString("en-US")}` : ""}`;
  })();

  // Rows are memoized; they reach the latest handlers through this ref.
  const api = useRef<Api>(null!);
  api.current = {
    down: (e, r, c, isEditing) => {
      if (isEditing || e.button !== 0 || (e.target as HTMLElement).closest("a")) return;
      e.preventDefault();
      gridRef.current?.focus({ preventScroll: true });
      if (editing) finishEdit(true);
      moveTo({ r, c }, e.shiftKey);
      setDragging(true);
    },
    enter: (r, c) => {
      if (!dragging) return;
      if (!cursor.current.anchor) setAnchor(cursor.current.active);
      setActive({ r, c });
    },
    edit: (r, c) => startEdit({ r, c }),
    toggle: (id) => {
      const next = new Set(checked);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      select(next);
    },
    change: (value) => {
      if (editing) setEditing({ cell: editing.cell, value });
    },
    done: (r, c, keep, move, value) => finishEdit(keep, move ? { r: r + +(move === "down"), c: c + +(move === "right") } : undefined, value),
    options: optionsFor,
  };
  const modKey = isMac() ? "⌘" : "Ctrl";

  return (
    <>
      <style href="ui-data-table-clean" precedence="default">{CSS}</style>
      <section className={["ui-dtc", className].filter(Boolean).join(" ")} aria-label={title}>
        <header className="ui-dtc__head">
          {icon && <span className="ui-dtc__title-icon">{icon}</span>}
          <h3 className="ui-dtc__title" title={title}>
            {title}
          </h3>
          {editable && (
            <div className="ui-dtc__tools">
              <button
                type="button"
                className="ui-dtc__tool"
                aria-label={`Undo (${modKey} Z)`}
                title={`Undo · ${modKey} Z`}
                disabled={!history.current.past.length}
                onClick={() => {
                  undo();
                  rerender((n) => n + 1);
                }}
              >
                <UndoIcon />
              </button>
              <button
                type="button"
                className="ui-dtc__tool"
                aria-label={`Redo (${modKey} Shift Z)`}
                title={`Redo · ${modKey} ⇧ Z`}
                disabled={!history.current.future.length}
                onClick={() => {
                  redo();
                  rerender((n) => n + 1);
                }}
              >
                <RedoIcon />
              </button>
            </div>
          )}
        </header>
        <div className="ui-dtc__body">
          <div className="ui-dtc__morph" ref={morphRef}>
            <div
              ref={gridRef}
              className="ui-dtc__scroll"
              role="grid"
              aria-label={title}
              aria-rowcount={view.length + 1}
              aria-multiselectable="true"
              tabIndex={0}
              onKeyDown={onKeyDown}
              onCopy={onCopy}
              onCut={onCut}
              onPaste={onPaste}
              data-dragging={dragging || undefined}
            >
              <table className="ui-dtc__table" role="presentation">
                <colgroup>
                  <col style={{ width: 40 }} />
                  {columns.map((column) => (
                    <col key={column.key} style={column.width ? { width: column.width } : undefined} />
                  ))}
                </colgroup>
                <thead>
                  <tr role="row">
                    <th className="ui-dtc__select" role="columnheader">
                      <Check
                        checked={allChecked}
                        mixed={someChecked}
                        label="Select all rows"
                        onChange={() => select(allChecked ? new Set() : new Set(view.map((row) => row.id)))}
                      />
                    </th>
                    {columns.map((column, c) => {
                      const dir = sort?.key === column.key ? sort.dir : null;
                      return (
                        <th
                          key={column.key}
                          role="columnheader"
                          aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"}
                          data-type={column.type}
                          data-col-active={(range && c >= range.c1 && c <= range.c2) || undefined}
                        >
                          <button type="button" className="ui-dtc__th" onClick={() => toggleSort(column.key)}>
                            {column.icon && <span className="ui-dtc__col-icon">{column.icon}</span>}
                            <span className="ui-dtc__th-label" title={column.label}>
                              {column.label}
                            </span>
                            <span className="ui-dtc__sort" data-dir={dir ?? undefined} aria-hidden="true">
                              <SortIcon />
                            </span>
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {view.map((row, r) => {
                    const inRange = !!range && r >= range.r1 && r <= range.r2;
                    const editingRow = editing?.cell.r === r;
                    return (
                      <Row
                        key={row.id}
                        row={row}
                        r={r}
                        columns={columns}
                        tones={tagTones}
                        editable={editable}
                        checked={checked.has(row.id)}
                        activeC={active?.r === r ? active.c : -1}
                        c1={inRange ? range!.c1 : -1}
                        c2={inRange ? range!.c2 : -1}
                        editC={editingRow ? editing!.cell.c : -1}
                        editValue={editingRow ? editing!.value : ""}
                        api={api}
                      />
                    );
                  })}
                </tbody>
              </table>
              {view.length === 0 && <p className="ui-dtc__empty">No rows yet</p>}
            </div>
          </div>
        </div>
        <footer className="ui-dtc__foot">
          {checked.size > 0 ? (
            <div className="ui-dtc__bulk" role="status">
              <span>{checked.size.toLocaleString("en-US")} selected</span>
              {editable && (
                <button type="button" className="ui-dtc__add ui-dtc__add--danger" onClick={deleteChecked}>
                  <TrashIcon />
                  Delete
                </button>
              )}
              <button type="button" className="ui-dtc__add" onClick={() => select(new Set())}>
                Clear
              </button>
            </div>
          ) : editable ? (
            <button type="button" className="ui-dtc__add" onClick={addRow}>
              <PlusIcon />
              Add row
            </button>
          ) : (
            <span />
          )}
          <span className="ui-dtc__summary" aria-live="polite">
            {summary ?? (editable ? "Double-click a cell to edit" : "")}
          </span>
        </footer>
      </section>
    </>
  );
}

const Row = memo(function Row({
  row,
  r,
  columns,
  tones,
  editable,
  checked,
  activeC,
  c1,
  c2,
  editC,
  editValue,
  api,
}: {
  row: DataRow;
  r: number;
  columns: DataColumn[];
  tones: Record<string, TagTone>;
  editable: boolean;
  checked: boolean;
  activeC: number;
  c1: number;
  c2: number;
  editC: number;
  editValue: string;
  api: RefObject<Api>;
}) {
  const titleKey = columns.find((c) => c.type === "title")?.key ?? columns[0].key;
  return (
    <tr role="row" data-selected={checked || undefined}>
      <td className="ui-dtc__select" role="gridcell">
        <Check checked={checked} label={`Select ${text(row[titleKey]) || "row"}`} onChange={() => api.current.toggle(row.id)} />
      </td>
      {columns.map((column, c) => {
        const isActive = activeC === c;
        const isEditing = editC === c;
        const inRange = c >= c1 && c <= c2;
        return (
          <td
            key={column.key}
            role="gridcell"
            data-cell={`${r}-${c}`}
            data-type={column.type}
            data-active={isActive || undefined}
            data-in-range={(inRange && !isActive) || undefined}
            data-editing={isEditing || undefined}
            aria-selected={inRange}
            aria-readonly={!(editable && column.editable !== false) || undefined}
            onPointerDown={(e) => api.current.down(e, r, c, isEditing)}
            onPointerEnter={() => api.current.enter(r, c)}
            onDoubleClick={() => api.current.edit(r, c)}
          >
            {isEditing ? (
              <Editor
                column={column}
                value={editValue}
                options={column.type === "tag" ? api.current.options(column) : undefined}
                tones={tones}
                onChange={(value) => api.current.change(value)}
                onDone={(keep, move, value) => api.current.done(r, c, keep, move, value)}
              />
            ) : (
              <CellView column={column} row={row} tone={tones} />
            )}
          </td>
        );
      })}
    </tr>
  );
});

function CellView({ column, row, tone }: { column: DataColumn; row: DataRow; tone: Record<string, TagTone> }) {
  const value = row[column.key];
  if (column.type === "title")
    return (
      <span className="ui-dtc__name">
        {row.logo ? <span className="ui-dtc__logo">{row.logo}</span> : <span className="ui-dtc__logo ui-dtc__logo--empty" />}
        <span className="ui-dtc__name-text" data-empty={text(value) === "" || undefined} dir="auto" title={text(value) || undefined}>
          {text(value) || "Untitled"}
        </span>
      </span>
    );
  if (text(value) === "") return null;
  if (column.type === "tag")
    return (
      <span className="ui-dtc__tag" data-tone={tone[text(value)] ?? "blue"} dir="auto" title={text(value)}>
        {value as ReactNode}
      </span>
    );
  if (column.type === "link") {
    const href = /^https?:\/\//.test(text(value)) ? text(value) : `https://${text(value)}`;
    return (
      <a className="ui-dtc__link" href={href} target="_blank" rel="noreferrer" tabIndex={-1} title={href}>
        {text(value).replace(/^https?:\/\//, "")}
      </a>
    );
  }
  if (column.type === "number" && typeof value === "number") {
    const formatted = value.toLocaleString("en-US");
    return (
      <span className="ui-dtc__text" title={formatted}>
        {formatted}
      </span>
    );
  }
  return (
    <span className="ui-dtc__text" dir="auto" title={text(value) || undefined}>
      {value as ReactNode}
    </span>
  );
}

type DoneFn = (keep: boolean, move?: "down" | "right", value?: string) => void;

function Editor({
  column,
  value,
  options,
  tones = {},
  onChange,
  onDone,
}: {
  column: DataColumn;
  value: string;
  options?: string[];
  tones?: Record<string, TagTone>;
  onChange: (value: string) => void;
  onDone: DoneFn;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, []);
  if (options) return <TagPicker label={column.label} value={value} options={options} tones={tones} onChange={onChange} onDone={onDone} />;
  return (
    <input
      ref={inputRef}
      className="ui-dtc__input"
      value={value}
      inputMode={column.type === "number" ? "decimal" : undefined}
      aria-label={column.label}
      onChange={(e) => onChange(e.target.value)}
      onBlur={() => onDone(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onDone(true, "down");
        } else if (e.key === "Tab") {
          e.preventDefault();
          onDone(true, "right");
        } else if (e.key === "Escape") {
          e.preventDefault();
          onDone(false);
        }
      }}
    />
  );
}

function TagPicker({
  label,
  value,
  options,
  tones,
  onChange,
  onDone,
}: {
  label: string;
  value: string;
  options: string[];
  tones: Record<string, TagTone>;
  onChange: (value: string) => void;
  onDone: DoneFn;
}) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const originRef = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);

  // Cover the cell, flipping up when there is no room below; positions are relative to the origin span.
  useLayoutEffect(() => {
    const place = () => {
      const cell = anchorRef.current?.closest("td");
      const list = listRef.current;
      if (!cell || !list) return;
      const rect = cell.getBoundingClientRect();
      const height = list.offsetHeight;
      const top = window.innerHeight - rect.top - 4 >= height + 8 ? rect.top + 4 : Math.max(8, rect.bottom - 4 - height);
      const origin = originRef.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
      setPos({ left: rect.left + 6 - origin.left, top: top - origin.top, width: Math.max(rect.width - 12, 160) });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, []);
  useEffect(() => {
    const onDown = (e: Event) => {
      if (!listRef.current?.contains(e.target as Node)) onDone(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [onDone]);

  return (
    <span ref={anchorRef} className="ui-dtc__picker-anchor">
      <span ref={originRef} className="ui-dtc__picker-origin" aria-hidden="true" />
      <div ref={listRef} className="ui-dtc__picker" role="listbox" aria-label={label} style={pos ? { left: pos.left, top: pos.top, minWidth: pos.width } : { visibility: "hidden" }}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="option"
            aria-selected={option === value}
            className="ui-dtc__option"
            autoFocus={option === value || (!value && option === options[0])}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              onChange(option);
              onDone(true, undefined, option);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onDone(false);
              const buttons = [...(e.currentTarget.parentElement?.querySelectorAll("button") ?? [])];
              const i = buttons.indexOf(e.currentTarget);
              if (e.key === "ArrowDown") buttons[Math.min(buttons.length - 1, i + 1)]?.focus();
              if (e.key === "ArrowUp") buttons[Math.max(0, i - 1)]?.focus();
              if (e.key.startsWith("Arrow")) e.preventDefault();
            }}
          >
            <span className="ui-dtc__tag" data-tone={tones[option] ?? "blue"}>
              {option}
            </span>
            <svg viewBox="0 0 16 16" className="ui-dtc__option-check" aria-hidden="true">
              <path d="m4 8.25 2.6 2.6L12 5.25" />
            </svg>
          </button>
        ))}
      </div>
    </span>
  );
}

function Check({ checked, mixed, label, onChange }: { checked: boolean; mixed?: boolean; label: string; onChange: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={mixed ? "mixed" : checked} aria-label={label} className="ui-dtc__check" onPointerDown={(e) => e.stopPropagation()} onClick={onChange}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {mixed ? <path d="M5 8h6" /> : <path d="m4.5 8.25 2.25 2.25L11.5 5.75" />}
      </svg>
    </button>
  );
}

const line = (d: string, size = 16) => (
  <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const PlusIcon = () => line("M8 3.5v9M3.5 8h9");
const TrashIcon = () => line("M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5");
const UndoIcon = () => line("M5.5 3.5 2.5 6.5l3 3M2.5 6.5h7a3.5 3.5 0 0 1 0 7H7");
const RedoIcon = () => line("m10.5 3.5 3 3-3 3M13.5 6.5h-7a3.5 3.5 0 0 0 0 7H9");
const SortIcon = () => line("M8 3.5v9M5 9.5l3 3 3-3", 12);
const columnIcon = (d: string) => line(d, 14);
export const TextColumnIcon = () => columnIcon("M3 4h10M3 7h10M3 10h10M3 13h6");
export const TagColumnIcon = () => columnIcon("M3 3h4v4H3zM9 3h4v4H9zM3 9h4v4H3zM9 9h4v4H9z");
export const LinkColumnIcon = () => columnIcon("M6.5 9.5l3-3M7.25 4.75l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M8.75 11.25l-1 1a2.5 2.5 0 0 1-3.5-3.5l1-1");
export const DateColumnIcon = () => columnIcon("M3 4.5h10v9H3zM3 7.5h10M6 2.5v3M10 2.5v3");

/** Keeps the wrapper as tall as the grid; data-smooth (set after the first frame) turns on the height transition. */
function useSmoothHeight(inner: RefObject<HTMLElement | null>) {
  const outer = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = outer.current;
    const content = inner.current;
    if (!box || !content) return;
    const sync = () => {
      box.style.height = `${content.offsetHeight}px`;
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(content);
    const frame = requestAnimationFrame(() => box.setAttribute("data-smooth", ""));
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [inner]);
  return outer;
}

const CSS = `.ui-dtc{--ui-dtc-card: #ffffff;--ui-dtc-ink: rgba(0, 0, 0, 0.88);--ui-dtc-strong: #000000;--ui-dtc-text: rgba(0, 0, 0, 0.61);--ui-dtc-muted: rgba(0, 0, 0, 0.45);--ui-dtc-faint: rgba(0, 0, 0, 0.27);--ui-dtc-icon: rgba(0, 0, 0, 0.447);--ui-dtc-line: rgba(0, 0, 0, 0.06);--ui-dtc-fill: rgba(0, 0, 0, 0.06);--ui-dtc-wash: rgba(0, 0, 0, 0.03);--ui-dtc-row-hover: rgba(0, 0, 0, 0.015);--ui-dtc-accent: rgba(0, 96, 226, 0.765);--ui-dtc-selected: rgba(0, 96, 226, 0.05);--ui-dtc-active-blur: rgba(0, 96, 226, 0.35);--ui-dtc-check-ring: rgba(0, 0, 0, 0.22);--ui-dtc-check-ring-hover: rgba(0, 0, 0, 0.4);--ui-dtc-check-on: rgba(0, 0, 0, 0.88);--ui-dtc-check-mark: #fcfcfc;--ui-dtc-underline: rgba(0, 0, 0, 0.16);--ui-dtc-danger: #e5484d;--ui-dtc-danger-wash: rgba(229, 72, 77, 0.08);--ui-dtc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-dtc-shadow-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.16), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-dtc-focus: rgba(0, 96, 226, 0.35);--ui-dtc-ease: cubic-bezier(0.22, 1, 0.36, 1);box-sizing: border-box;width: 100%;min-width: 0;overflow: hidden;border-radius: 10px;background: var(--ui-dtc-card);box-shadow: var(--ui-dtc-shadow);font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-dtc-ink);-webkit-font-smoothing: antialiased}.ui-dtc *, .ui-dtc *::before, .ui-dtc *::after{box-sizing: border-box}:where(.ui-dtc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;cursor: pointer}:where(.ui-dtc) svg{display: block;flex: none}.ui-dtc button:focus-visible, .ui-dtc a:focus-visible{outline: 2px solid var(--ui-dtc-focus);outline-offset: 1px}.ui-dtc__head{display: flex;align-items: center;gap: 8px;min-height: 52px;padding: 12px 12px 12px 16px}.ui-dtc__title{margin: 0;overflow: hidden;font-size: 15px;font-weight: 500;line-height: 24px;white-space: nowrap;text-overflow: ellipsis;color: var(--ui-dtc-strong)}.ui-dtc__title-icon{display: grid;flex: none}.ui-dtc__title-icon svg{width: 18px;height: 18px}.ui-dtc__tools{display: flex;gap: 2px;margin-left: auto}.ui-dtc__tool{display: grid;place-items: center;width: 28px;height: 28px;border-radius: 6px;color: var(--ui-dtc-icon);transition: background-color 140ms ease, color 140ms ease, opacity 140ms ease}.ui-dtc__tool:hover:not(:disabled){background: var(--ui-dtc-wash);color: var(--ui-dtc-ink)}.ui-dtc__tool:disabled{opacity: 0.4;cursor: default}.ui-dtc__scroll{overflow-x: auto;scrollbar-width: thin;outline: none}.ui-dtc__scroll[data-dragging]{cursor: cell;user-select: none}.ui-dtc__table{width: 100%;min-width: 600px;border-collapse: collapse;table-layout: fixed;font-size: 13px;line-height: 20px}.ui-dtc__table th, .ui-dtc__table td{position: relative;height: 40px;padding: 0 12px;border-top: 0.5px solid var(--ui-dtc-line);text-align: left;vertical-align: middle;white-space: nowrap;overflow: hidden;text-overflow: ellipsis}.ui-dtc__table th{height: 36px;padding: 0 6px;font-size: 12px;font-weight: 500;line-height: 16px;color: var(--ui-dtc-text);transition: color 140ms ease}.ui-dtc__table th[data-col-active]{color: var(--ui-dtc-ink)}.ui-dtc__th{display: flex;align-items: center;gap: 6px;width: 100%;height: 28px;padding: 0 6px;border-radius: 6px;text-align: left;transition: background-color 140ms ease, color 140ms ease}.ui-dtc__th:hover{background: var(--ui-dtc-wash);color: var(--ui-dtc-ink)}.ui-dtc__th:focus-visible{outline-offset: -2px}.ui-dtc__th-label{overflow: hidden;text-overflow: ellipsis;white-space: nowrap}.ui-dtc__col-icon{display: grid;color: var(--ui-dtc-icon)}.ui-dtc__sort{display: grid;margin-left: auto;color: var(--ui-dtc-icon);opacity: 0;transition: opacity 140ms ease, transform 220ms var(--ui-dtc-ease)}.ui-dtc__th:hover .ui-dtc__sort{opacity: 1}.ui-dtc__sort[data-dir]{opacity: 1;color: var(--ui-dtc-accent)}.ui-dtc__sort[data-dir="asc"]{transform: rotate(180deg)}.ui-dtc__table .ui-dtc__select{padding: 0;text-align: center}.ui-dtc__select .ui-dtc__check{margin: 0 auto}.ui-dtc__table tbody tr{transition: background-color 120ms ease}.ui-dtc__table tbody tr:hover{background: var(--ui-dtc-row-hover)}.ui-dtc__table tbody tr[data-selected]{background: var(--ui-dtc-selected)}.ui-dtc__table td[data-cell]{cursor: cell}.ui-dtc__table td[data-in-range]{background: var(--ui-dtc-selected)}.ui-dtc__table td[data-active]::after{content: "";position: absolute;inset: 1px;border-radius: 4px;box-shadow: inset 0 0 0 1.5px var(--ui-dtc-accent);pointer-events: none}.ui-dtc__scroll:not(:focus-within) td[data-active]::after{box-shadow: inset 0 0 0 1px var(--ui-dtc-active-blur)}.ui-dtc__table td[data-editing]{padding: 0;overflow: visible;background: var(--ui-dtc-card)}.ui-dtc__input{width: 100%;height: 100%;padding: 0 12px;border: 0;outline: none;background: transparent;font: inherit;color: var(--ui-dtc-ink);caret-color: var(--ui-dtc-accent)}.ui-dtc__table td[data-type="number"] .ui-dtc__input{font-variant-numeric: tabular-nums}.ui-dtc__picker-anchor{display: block}.ui-dtc__picker-origin{position: fixed;left: 0;top: 0;width: 0;height: 0;pointer-events: none}.ui-dtc__picker{position: fixed;z-index: 50;display: grid;gap: 2px;padding: 4px;border-radius: 10px;background: var(--ui-dtc-card);box-shadow: var(--ui-dtc-shadow-pop);animation: ui-dtc-drop 180ms var(--ui-dtc-ease)}.ui-dtc__option{display: flex;align-items: center;justify-content: space-between;gap: 12px;height: 32px;padding: 0 6px;border-radius: 6px;text-align: left}.ui-dtc__option:hover, .ui-dtc__option:focus-visible{background: var(--ui-dtc-fill);outline: none}.ui-dtc__option-check{width: 16px;height: 16px;fill: none;stroke: var(--ui-dtc-accent);stroke-width: 1.5;stroke-linecap: round;stroke-linejoin: round;opacity: 0}.ui-dtc__option[aria-selected="true"] .ui-dtc__option-check{opacity: 1}.ui-dtc__name{display: flex;align-items: center;gap: 8px;min-width: 0}.ui-dtc__name-text{overflow: hidden;text-overflow: ellipsis;font-weight: 500;color: var(--ui-dtc-ink)}.ui-dtc__name-text[data-empty]{font-weight: 400;color: var(--ui-dtc-faint)}.ui-dtc__logo{display: grid;place-items: center;flex: none;width: 16px;height: 16px}.ui-dtc__logo svg{width: 100%;height: 100%}.ui-dtc__logo--empty{border-radius: 4px;background: var(--ui-dtc-fill)}.ui-dtc__check{display: grid;place-items: center;flex: none;width: 14px;height: 14px;border-radius: 4px;background: var(--ui-dtc-card);box-shadow: inset 0 0 0 0.5px var(--ui-dtc-check-ring), 0 1px 1px 0 rgba(0, 0, 0, 0.04);transition: background-color 140ms ease, box-shadow 140ms ease}.ui-dtc__check:hover{box-shadow: inset 0 0 0 0.5px var(--ui-dtc-check-ring-hover), 0 1px 1px 0 rgba(0, 0, 0, 0.04)}.ui-dtc__check:focus-visible{outline-offset: 2px}.ui-dtc__check svg{width: 12px;height: 12px;fill: none;stroke: var(--ui-dtc-check-mark);stroke-width: 1.6;stroke-linecap: round;stroke-linejoin: round;opacity: 0;transform: scale(0.6);transition: opacity 140ms ease, transform 220ms cubic-bezier(0.34, 1.56, 0.64, 1)}.ui-dtc__check[aria-checked="true"], .ui-dtc__check[aria-checked="mixed"]{background: var(--ui-dtc-check-on);box-shadow: none}.ui-dtc__check[aria-checked="true"] svg, .ui-dtc__check[aria-checked="mixed"] svg{opacity: 1;transform: none}.ui-dtc__tag{display: inline-block;max-width: 100%;height: 20px;padding: 0 6px;border-radius: 5px;overflow: hidden;font-size: 12px;font-weight: 500;line-height: 20px;white-space: nowrap;text-overflow: ellipsis;vertical-align: middle}.ui-dtc__tag[data-tone="blue"]{background: rgba(0, 96, 226, 0.08);color: #1f63d6}.ui-dtc__tag[data-tone="violet"]{background: rgba(124, 77, 255, 0.09);color: #6c45e0}.ui-dtc__tag[data-tone="pink"]{background: rgba(219, 39, 119, 0.08);color: #c22a6e}.ui-dtc__tag[data-tone="green"]{background: rgba(26, 154, 82, 0.09);color: #157a43}.ui-dtc__tag[data-tone="amber"]{background: rgba(232, 162, 12, 0.12);color: #9a6200}.ui-dtc__tag[data-tone="gray"]{background: rgba(0, 0, 0, 0.05);color: var(--ui-dtc-text)}.ui-dtc__link{color: var(--ui-dtc-text);text-decoration: underline;text-decoration-color: var(--ui-dtc-underline);text-decoration-thickness: 1px;text-underline-offset: 3px;transition: text-decoration-color 140ms ease, color 140ms ease}.ui-dtc__link:hover{color: var(--ui-dtc-ink);text-decoration-color: currentColor}.ui-dtc__text{color: var(--ui-dtc-text);font-variant-numeric: tabular-nums}.ui-dtc__empty{margin: 0;padding: 24px;border-top: 0.5px solid var(--ui-dtc-line);text-align: center;color: var(--ui-dtc-muted)}.ui-dtc__foot{display: flex;align-items: center;justify-content: space-between;gap: 12px;min-height: 44px;padding: 8px 16px 8px 8px;border-top: 0.5px solid var(--ui-dtc-line)}.ui-dtc__bulk{display: flex;align-items: center;gap: 2px;min-width: 0;padding-left: 8px}.ui-dtc__bulk > span{margin-right: 8px;font-weight: 500;white-space: nowrap;color: var(--ui-dtc-ink)}.ui-dtc__add{display: inline-flex;align-items: center;gap: 6px;height: 28px;padding: 0 10px 0 8px;border-radius: 6px;font-weight: 500;white-space: nowrap;color: var(--ui-dtc-text);transition: background-color 140ms ease, color 140ms ease}.ui-dtc__add svg{color: var(--ui-dtc-icon);transition: color 140ms ease}.ui-dtc__add:not(:has(svg)){padding: 0 10px}.ui-dtc__add:hover{background: var(--ui-dtc-wash);color: var(--ui-dtc-ink)}.ui-dtc__add:hover svg{color: var(--ui-dtc-ink)}.ui-dtc__add--danger, .ui-dtc__add--danger svg, .ui-dtc__add--danger:hover svg{color: var(--ui-dtc-danger)}.ui-dtc__add--danger:hover{background: var(--ui-dtc-danger-wash);color: var(--ui-dtc-danger)}.ui-dtc__summary{min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;font-variant-numeric: tabular-nums;white-space: nowrap;text-overflow: ellipsis;color: var(--ui-dtc-muted)}@keyframes ui-dtc-drop{from{opacity: 0;transform: translateY(-4px) scale(0.98)}}.ui-dtc__morph{overflow: hidden}.ui-dtc__morph[data-smooth]{transition: height 380ms var(--ui-dtc-ease)}@media (max-width: 480px){.ui-dtc__head{padding-left: 14px}.ui-dtc__foot{padding-right: 14px}}@media (hover: none) and (pointer: coarse){.ui-dtc__tool{width: 36px;height: 36px}.ui-dtc__add{height: 36px}.ui-dtc__table td{height: 44px}.ui-dtc__option{height: 40px}.ui-dtc__check{position: relative}.ui-dtc__check::after{content: "";position: absolute;inset: -12px}}@media (prefers-reduced-motion: reduce){.ui-dtc *, .ui-dtc *::before, .ui-dtc *::after{animation: none !important;transition: none !important}}:where([data-reduce="1"]) .ui-dtc *, :where([data-reduce="1"]) .ui-dtc *::before, :where([data-reduce="1"]) .ui-dtc *::after{animation: none !important;transition: none !important}.ui-dtc input:not([type="checkbox"]):not([type="radio"]):focus-visible, .ui-dtc textarea:focus-visible, .ui-dtc [contenteditable]:focus-visible{outline: none}:where(.dark, [data-theme="dark"]) .ui-dtc{--ui-dtc-card: #1c1c1e;--ui-dtc-ink: rgba(255, 255, 255, 0.9);--ui-dtc-strong: #ffffff;--ui-dtc-text: rgba(255, 255, 255, 0.62);--ui-dtc-muted: rgba(255, 255, 255, 0.46);--ui-dtc-faint: rgba(255, 255, 255, 0.3);--ui-dtc-icon: rgba(255, 255, 255, 0.5);--ui-dtc-line: rgba(255, 255, 255, 0.08);--ui-dtc-fill: rgba(255, 255, 255, 0.08);--ui-dtc-wash: rgba(255, 255, 255, 0.05);--ui-dtc-row-hover: rgba(255, 255, 255, 0.025);--ui-dtc-accent: #4d8dff;--ui-dtc-selected: rgba(77, 141, 255, 0.14);--ui-dtc-active-blur: rgba(77, 141, 255, 0.5);--ui-dtc-check-ring: rgba(255, 255, 255, 0.28);--ui-dtc-check-ring-hover: rgba(255, 255, 255, 0.45);--ui-dtc-check-on: rgba(255, 255, 255, 0.9);--ui-dtc-check-mark: #1c1c1e;--ui-dtc-underline: rgba(255, 255, 255, 0.22);--ui-dtc-danger: #ff6369;--ui-dtc-danger-wash: rgba(229, 72, 77, 0.14);--ui-dtc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-dtc-shadow-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6);--ui-dtc-focus: rgba(77, 141, 255, 0.5)}:where(.dark, [data-theme="dark"]) .ui-dtc__check{box-shadow: inset 0 0 0 0.5px var(--ui-dtc-check-ring)}:where(.dark, [data-theme="dark"]) .ui-dtc__check[aria-checked="true"], :where(.dark, [data-theme="dark"]) .ui-dtc__check[aria-checked="mixed"]{box-shadow: none}:where(.dark, [data-theme="dark"]) .ui-dtc__tag[data-tone="blue"]{background: rgba(77, 141, 255, 0.16);color: #8ab4ff}:where(.dark, [data-theme="dark"]) .ui-dtc__tag[data-tone="violet"]{background: rgba(124, 77, 255, 0.18);color: #b49cff}:where(.dark, [data-theme="dark"]) .ui-dtc__tag[data-tone="pink"]{background: rgba(236, 72, 153, 0.16);color: #f48cc4}:where(.dark, [data-theme="dark"]) .ui-dtc__tag[data-tone="green"]{background: rgba(62, 194, 122, 0.15);color: #6fd69b}:where(.dark, [data-theme="dark"]) .ui-dtc__tag[data-tone="amber"]{background: rgba(245, 158, 11, 0.15);color: #f5c04a}:where(.dark, [data-theme="dark"]) .ui-dtc__tag[data-tone="gray"]{background: rgba(255, 255, 255, 0.08);color: var(--ui-dtc-text)}`;

const FigmaLogo = () => (
  <svg viewBox="0 0 38 57" aria-hidden="true">
    <path d="M19 28.5a9.5 9.5 0 1 1 19 0 9.5 9.5 0 0 1-19 0Z" fill="#1ABCFE" />
    <path d="M0 47.5A9.5 9.5 0 0 1 9.5 38H19v9.5a9.5 9.5 0 1 1-19 0Z" fill="#0ACF83" />
    <path d="M19 0v19h9.5a9.5 9.5 0 1 0 0-19H19Z" fill="#FF7262" />
    <path d="M0 9.5A9.5 9.5 0 0 0 9.5 19H19V0H9.5A9.5 9.5 0 0 0 0 9.5Z" fill="#F24E1E" />
    <path d="M0 28.5A9.5 9.5 0 0 0 9.5 38H19V19H9.5A9.5 9.5 0 0 0 0 28.5Z" fill="#A259FF" />
  </svg>
);
const LinearLogo = () => (
  <svg viewBox="0 0 24 24" fill="#5E6AD2" aria-hidden="true">
    <path d="M2.886 4.18A11.982 11.982 0 0 1 11.99 0C18.624 0 24 5.376 24 12.009c0 3.64-1.62 6.903-4.18 9.105L2.887 4.18ZM1.817 5.626l16.556 16.556c-.524.33-1.075.62-1.65.866L.951 7.277c.247-.575.537-1.126.866-1.65ZM.322 9.163l14.515 14.515c-.71.172-1.443.282-2.195.322L0 11.358a12 12 0 0 1 .322-2.195Zm-.17 4.862 9.823 9.824a12.02 12.02 0 0 1-9.824-9.824Z" />
  </svg>
);
const VercelLogo = () => (
  <svg viewBox="0 0 24 24" fill="#171717" className="data-table-demo__mono" aria-hidden="true">
    <path d="M24 22.525H0l12-21.05 12 21.05z" />
  </svg>
);
const FramerLogo = () => (
  <svg viewBox="0 0 24 24" fill="#171717" className="data-table-demo__mono" aria-hidden="true">
    <path d="M4 0h16v8h-8zM4 8h8l8 8H4zM4 16h8v8z" />
  </svg>
);
const LoomLogo = () => (
  <svg viewBox="0 0 24 24" fill="#625DF5" aria-hidden="true">
    <path d="M24 10.665h-7.018l6.078-3.509-1.335-2.312-6.078 3.509 3.508-6.077L16.843.94l-3.508 6.077V0h-2.67v7.018L7.156.94 4.844 2.275l3.509 6.077-6.078-3.508L.94 7.156l6.078 3.509H0v2.67h7.017L.94 16.844l1.335 2.313 6.077-3.508-3.509 6.077 2.312 1.335 3.509-6.078V24h2.67v-7.017l3.508 6.077 2.312-1.335-3.509-6.078 6.078 3.509 1.335-2.313-6.077-3.508h7.017v-2.67H24zm-12 4.966a3.645 3.645 0 1 1 0-7.29 3.645 3.645 0 0 1 0 7.29z" />
  </svg>
);
const StackIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <rect x="2" y="2" width="16" height="16" rx="4.5" fill="#0060e2" />
    <path d="M6 7.5h8M6 10h8M6 12.5h5" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

const COLUMNS: DataColumn[] = [
  { key: "tool", label: "Tool", icon: <TextColumnIcon />, type: "title", width: "30%" },
  { key: "category", label: "Category", icon: <TagColumnIcon />, type: "tag", width: "26%" },
  { key: "website", label: "Website", icon: <LinkColumnIcon />, type: "link" },
  { key: "renews", label: "Renews", icon: <DateColumnIcon />, type: "text", width: "18%" },
];
const ROWS: DataRow[] = [
  { id: "figma", tool: "Figma", logo: <FigmaLogo />, category: "Design", website: "https://figma.com", renews: "Mar 12, 2026" },
  { id: "linear", tool: "Linear", logo: <LinearLogo />, category: "Issue tracking", website: "https://linear.app", renews: "Jan 4, 2026" },
  { id: "vercel", tool: "Vercel", logo: <VercelLogo />, category: "Hosting", website: "https://vercel.com", renews: "Aug 21, 2026" },
  { id: "framer", tool: "Framer", logo: <FramerLogo />, category: "Website", website: "https://framer.com", renews: "May 2, 2026" },
  { id: "loom", tool: "Loom", logo: <LoomLogo />, category: "Video", website: "https://loom.com", renews: "Nov 18, 2026" },
];

// From the demo stylesheet: the monochrome logos turn light in dark mode.
const DEMO_CSS = `:where(.dark,[data-theme=dark]) .data-table-demo__mono{fill:#ededed}`;

export function Demo() {
  return (
    <div className="data-table-demo" style={{ display: "grid", gridTemplateColumns: "minmax(0, 720px)", placeContent: "center", width: "100%" }}>
      <style href="ui-data-table-demo" precedence="default">{DEMO_CSS}</style>
      <DataTable
        title="Design Stack"
        icon={<StackIcon />}
        columns={COLUMNS}
        rows={ROWS}
        tagTones={{ Design: "violet", "Issue tracking": "blue", Hosting: "gray", Website: "pink", Video: "green" }}
      />
    </div>
  );
}
