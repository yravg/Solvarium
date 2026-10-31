// Kanban board: drag cards with the pointer or keyboard, quick add, a detail panel, search, label filters and a compact view.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-task-board { font-family: var(--font); color: var(--ink); background: var(--canvas); border: 1px solid var(--line); border-radius: 20px; max-width: 1180px; min-height: 640px;
  position: relative; overflow: hidden; display: grid; grid-template-rows: auto 1fr; }
.yr-task-board button:focus-visible, .yr-task-board input:focus-visible, .yr-task-board textarea:focus-visible, .yr-task-board select:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-task-board__bar { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; padding: 16px 20px; border-bottom: 1px solid var(--line); }
.yr-task-board__title { font-size: 17px; font-weight: 650; margin: 0 8px 0 0; }
.yr-task-board__search { display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink-faint); flex: 0 1 220px; }
.yr-task-board__search input { all: unset; font-size: 13px; color: var(--ink); min-width: 0; flex: 1; }
.yr-task-board__chip { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; font-size: 12px; padding: 6px 10px; border-radius: 99px; border: 1px solid var(--line); color: var(--ink-dim); transition: all 180ms ease; }
.yr-task-board__chip[aria-pressed="true"] { border-color: currentColor; background: color-mix(in srgb, currentColor 12%, transparent); }
.yr-task-board__toggle { all: unset; cursor: pointer; margin-left: auto; display: inline-flex; align-items: center; gap: 8px; font-size: 13px; color: var(--ink-dim); }
.yr-task-board__sw { width: 30px; height: 18px; border-radius: 99px; background: var(--track); position: relative; transition: background 200ms ease; }
.yr-task-board__sw::after { content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--surface); box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: transform 300ms cubic-bezier(.34,1.56,.64,1); }
.yr-task-board__toggle[aria-checked="true"] .yr-task-board__sw { background: var(--accent); }
.yr-task-board__toggle[aria-checked="true"] .yr-task-board__sw::after { transform: translateX(12px); }
.yr-task-board__cols { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(240px, 1fr); gap: 14px; padding: 16px 20px 20px; overflow-x: auto; align-items: start; }
.yr-task-board__col { background: color-mix(in srgb, var(--ink) 3%, var(--canvas)); border: 1px solid var(--line); border-radius: 16px; padding: 10px; display: grid; gap: 8px; align-content: start; min-height: 200px; transition: background 200ms ease, border-color 200ms ease; }
.yr-task-board__col[data-over] { border-color: color-mix(in srgb, var(--accent) 60%, transparent); background: color-mix(in srgb, var(--accent) 6%, var(--canvas)); }
.yr-task-board__col-head { display: flex; align-items: center; gap: 8px; padding: 4px 6px; font-size: 13px; font-weight: 600; }
.yr-task-board__count { font-size: 12px; color: var(--ink-faint); font-weight: 500; font-variant-numeric: tabular-nums; }
.yr-task-board__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.yr-task-board__card { all: unset; box-sizing: border-box; width: 100%; display: grid; gap: 8px; cursor: grab; touch-action: none; user-select: none; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 12px;
  box-shadow: 0 1px 0 color-mix(in srgb, var(--ink) 5%, transparent); transition: box-shadow 200ms ease, transform 200ms cubic-bezier(.34,1.56,.64,1), border-color 200ms ease; animation: yr-task-board-in 420ms cubic-bezier(.22,1,.36,1) both; }
.yr-task-board__card:hover { box-shadow: 0 10px 20px -14px rgba(0,0,0,.45); border-color: var(--line-strong); }
.yr-task-board__card[aria-pressed="true"] { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 25%, transparent), 0 14px 28px -16px rgba(0,0,0,.5); transform: rotate(-1.5deg) scale(1.02); }
.yr-task-board__card-title { font-size: 13px; font-weight: 550; line-height: 1.4; }
.yr-task-board__meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px; color: var(--ink-faint); }
.yr-task-board__label { font-size: 11px; font-weight: 550; padding: 2px 7px; border-radius: 6px; background: color-mix(in srgb, currentColor 13%, transparent); }
.yr-task-board__avatar { margin-left: auto; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: 10px; font-weight: 650; color: #fff; }
.yr-task-board[data-compact] .yr-task-board__card { padding: 8px 10px; gap: 4px; }
.yr-task-board[data-compact] .yr-task-board__meta { display: none; }
.yr-task-board__slot { border: 1.5px dashed color-mix(in srgb, var(--accent) 55%, transparent); border-radius: 12px; background: color-mix(in srgb, var(--accent) 6%, transparent); animation: yr-task-board-slot 200ms ease both; }
.yr-task-board__ghost { position: fixed; z-index: 50; pointer-events: none; transform: rotate(3deg) scale(1.03); box-shadow: 0 24px 40px -16px rgba(0,0,0,.5); cursor: grabbing; }
.yr-task-board__add { all: unset; cursor: pointer; font-size: 13px; color: var(--ink-dim); padding: 7px 8px; border-radius: 9px; display: flex; align-items: center; gap: 6px; transition: background 160ms ease, color 160ms ease; }
.yr-task-board__add:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink); }
.yr-task-board__input { font: inherit; font-size: 13px; color: var(--ink); background: var(--surface); border: 1px solid var(--accent); border-radius: 10px; padding: 9px 10px; width: 100%; box-sizing: border-box; animation: yr-task-board-in 260ms cubic-bezier(.22,1,.36,1); }
.yr-task-board__panel { position: absolute; top: 0; right: 0; bottom: 0; width: min(360px, 100%); background: var(--surface); border-left: 1px solid var(--line); box-shadow: -24px 0 48px -24px rgba(0,0,0,.4);
  padding: 20px; display: grid; gap: 16px; align-content: start; overflow: auto; z-index: 5; animation: yr-task-board-panel 420ms cubic-bezier(.22,1,.36,1) both; }
.yr-task-board__panel-head { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: var(--ink-faint); }
.yr-task-board__x { all: unset; cursor: pointer; width: 30px; height: 30px; border-radius: 8px; display: grid; place-items: center; color: var(--ink-dim); }
.yr-task-board__x:hover { background: color-mix(in srgb, var(--ink) 7%, transparent); }
.yr-task-board__field { display: grid; gap: 6px; font-size: 12px; color: var(--ink-dim); }
.yr-task-board__field input, .yr-task-board__field textarea, .yr-task-board__field select { font: inherit; font-size: 14px; color: var(--ink); background: var(--canvas); border: 1px solid var(--line); border-radius: 10px; padding: 9px 10px; }
.yr-task-board__field textarea { resize: vertical; min-height: 90px; font-size: 13px; }
.yr-task-board__danger { all: unset; cursor: pointer; font-size: 13px; color: var(--danger); padding: 8px 0; }
.yr-task-board__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
@keyframes yr-task-board-in { from { opacity: 0; transform: translateY(6px); } }
@keyframes yr-task-board-slot { from { opacity: 0; } }
@keyframes yr-task-board-panel { from { transform: translateX(40px); opacity: 0; } }
.yr-task-board[data-reduced] *, .yr-task-board__ghost[data-reduced] { animation: none !important; transition: none !important; }
`;

export type Label = { key: string; name: string; color: string };
export type Column = { key: string; name: string };
export type Task = { id: string; title: string; col: string; labels: string[]; who: string; due: string; notes?: string };
export type TaskBoardProps = { columns: Column[]; labels: Label[]; tasks: Task[]; title?: string; onChange?: (tasks: Task[]) => void };

type Drag = { id: string; x: number; y: number; ox: number; oy: number; w: number; h: number; col: string; before: string | null; moved: boolean; sx: number; sy: number };

const AVATAR = ["#4f6bed", "#16a37f", "#d9783b", "#b4489a", "#3a8fb7"];
const hue = (s: string) => AVATAR[s.charCodeAt(0) % AVATAR.length];

/** Move a task into a column, placed before another task id (or at the end of that column). */
function place(tasks: Task[], id: string, col: string, before: string | null) {
  const t = tasks.find((x) => x.id === id);
  if (!t) return tasks;
  const rest = tasks.filter((x) => x.id !== id);
  let at = before ? rest.findIndex((x) => x.id === before) : -1;
  if (at < 0) { const last = rest.map((x) => x.col).lastIndexOf(col); at = last < 0 ? rest.length : last + 1; }
  rest.splice(at, 0, { ...t, col });
  return rest;
}

export function TaskBoard({ columns, labels, tasks: initial, title = "Product sprint", onChange }: TaskBoardProps) {
  useCss("task-board", CSS);
  const reduced = useReducedMotion();
  const [tasks, setTasks] = useState(initial);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string[]>([]);
  const [compact, setCompact] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [grab, setGrab] = useState<{ id: string; snapshot: Task[] } | null>(null);
  const [say, setSay] = useState("");
  const cards = useRef(new Map<string, HTMLElement>());
  const cols = useRef(new Map<string, HTMLElement>());
  const rects = useRef(new Map<string, DOMRect>());
  const suppressClick = useRef(false);

  const first = useRef(true);
  useEffect(() => { if (first.current) first.current = false; else onChange?.(tasks); }, [tasks]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = query.trim().toLowerCase();
  const visible = (col: string) => tasks.filter((t) => t.col === col && (!q || t.title.toLowerCase().includes(q)) && (!filter.length || t.labels.some((l) => filter.includes(l))));
  const colName = (k: string) => columns.find((c) => c.key === k)?.name ?? k;

  // FLIP: cards glide from their old spot to the new one after any reorder.
  useLayoutEffect(() => {
    const prev = rects.current;
    const next = new Map<string, DOMRect>();
    cards.current.forEach((el, id) => {
      if (!el.isConnected) return;
      const r = el.getBoundingClientRect();
      next.set(id, r);
      const p = prev.get(id);
      if (reduced || !p || (p.left === r.left && p.top === r.top)) return;
      el.animate([{ transform: `translate(${p.left - r.left}px, ${p.top - r.top}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.22,1,.36,1)" });
    });
    rects.current = next;
  });

  // Pointer drag: a ref mirrors the state so window listeners always read the latest drag.
  const dragRef = useRef<Drag | null>(null);
  const putDrag = (d: Drag | null) => { dragRef.current = d; setDrag(d); };
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const moved = d.moved || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 4;
      if (!moved) return;
      let col = d.col, before: string | null = d.before;
      cols.current.forEach((el, key) => {
        const r = el.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right) return;
        col = key;
        before = null;
        for (const t of visible(key)) {
          if (t.id === d.id) continue;
          const c = cards.current.get(t.id)?.getBoundingClientRect();
          if (c && e.clientY < c.top + c.height / 2) { before = t.id; break; }
        }
      });
      putDrag({ ...d, moved, x: e.clientX, y: e.clientY, col, before });
    };
    const up = () => {
      const d = dragRef.current;
      if (d?.moved) {
        suppressClick.current = true;
        setTasks((t) => place(t, d.id, d.col, d.before));
        setSay(`Moved to ${colName(d.col)}`);
      }
      putDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, [!!drag]); // eslint-disable-line react-hooks/exhaustive-deps

  const startDrag = (e: React.PointerEvent, t: Task) => {
    if (e.button !== 0 || grab) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    putDrag({ id: t.id, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, h: r.height, col: t.col, before: null, moved: false });
  };

  // Keyboard drag: Space picks up, arrows move, Space drops, Escape puts it back.
  const onCardKey = (e: React.KeyboardEvent, t: Task) => {
    if (e.key === " ") {
      e.preventDefault();
      if (grab) { setGrab(null); setSay(`Dropped in ${colName(t.col)}`); }
      else { setGrab({ id: t.id, snapshot: tasks }); setSay(`Picked up ${t.title}. Use the arrow keys to move, Space to drop, Escape to cancel.`); }
      return;
    }
    if (!grab || grab.id !== t.id) return;
    if (e.key === "Escape") { e.preventDefault(); setTasks(grab.snapshot); setGrab(null); setSay("Move cancelled"); return; }
    const ci = columns.findIndex((c) => c.key === t.col);
    const list = visible(t.col);
    const pos = list.findIndex((x) => x.id === t.id);
    let col = t.col, before: string | null | undefined;
    if (e.key === "ArrowUp" && pos > 0) before = list[pos - 1].id;
    else if (e.key === "ArrowDown" && pos < list.length - 1) before = list[pos + 2]?.id ?? null;
    else if ((e.key === "ArrowLeft" && ci > 0) || (e.key === "ArrowRight" && ci < columns.length - 1)) {
      col = columns[ci + (e.key === "ArrowLeft" ? -1 : 1)].key;
      before = visible(col)[pos]?.id ?? null;
    }
    if (before === undefined) return;
    e.preventDefault();
    setTasks((ts) => place(ts, t.id, col, before!));
    setSay(`${t.title}, ${colName(col)}`);
  };
  // Keep focus on the card that is being moved by keyboard after it re-renders.
  useEffect(() => { if (grab) cards.current.get(grab.id)?.focus(); }, [tasks, grab]);

  useEffect(() => {
    if (!openId) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenId(null); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [openId]);

  const addTask = (col: string, title: string) => {
    if (!title.trim()) return;
    setTasks((t) => [...t, { id: `t${Date.now()}`, title: title.trim(), col, labels: filter.slice(0, 1), who: "You", due: "No date" }]);
  };
  const open = tasks.find((t) => t.id === openId);
  const patch = (p: Partial<Task>) => setTasks((ts) => ts.map((t) => (t.id === openId ? { ...t, ...p } : t)));
  const dragged = drag?.moved ? tasks.find((t) => t.id === drag.id) : undefined;

  const CardBody = ({ t }: { t: Task }) => (
    <>
      <span className="yr-task-board__card-title">{t.title}</span>
      <span className="yr-task-board__meta">
        {t.labels.map((l) => { const lb = labels.find((x) => x.key === l); return lb && <span key={l} className="yr-task-board__label" style={{ color: lb.color }}>{lb.name}</span>; })}
        <span>{t.due}</span>
        <span className="yr-task-board__avatar" style={{ background: hue(t.who) }} aria-label={t.who}>{t.who.split(" ").map((p) => p[0]).join("").slice(0, 2)}</span>
      </span>
    </>
  );

  return (
    <section className="yr-task-board" data-compact={compact ? "" : undefined} data-reduced={reduced ? "" : undefined} aria-label={title}>
      <div className="yr-task-board__bar">
        <h2 className="yr-task-board__title">{title}</h2>
        <label className="yr-task-board__search">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" placeholder="Search tasks" aria-label="Search tasks" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div role="group" aria-label="Filter by label" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {labels.map((l) => (
            <button key={l.key} className="yr-task-board__chip" style={{ color: filter.includes(l.key) ? l.color : undefined }} aria-pressed={filter.includes(l.key)}
              onClick={() => setFilter((f) => (f.includes(l.key) ? f.filter((x) => x !== l.key) : [...f, l.key]))}>
              <span style={{ width: 7, height: 7, borderRadius: 99, background: l.color }} />{l.name}
            </button>
          ))}
        </div>
        <button className="yr-task-board__toggle" role="switch" aria-checked={compact} onClick={() => setCompact((c) => !c)}>
          <span className="yr-task-board__sw" aria-hidden="true" />Compact
        </button>
      </div>

      <div className="yr-task-board__cols">
        {columns.map((c) => {
          const list = visible(c.key);
          const over = drag?.moved && drag.col === c.key;
          const slot = <li key="slot" className="yr-task-board__slot" style={{ height: drag?.h }} aria-hidden="true" />;
          return (
            <div key={c.key} className="yr-task-board__col" data-over={over ? "" : undefined} ref={(el) => { if (el) cols.current.set(c.key, el); }}>
              <div className="yr-task-board__col-head">{c.name}<span className="yr-task-board__count">{tasks.filter((t) => t.col === c.key).length}</span></div>
              <ul className="yr-task-board__list" aria-label={c.name}>
                {list.map((t) => {
                  if (drag?.moved && t.id === drag.id) return null;
                  return [
                    over && drag!.before === t.id ? slot : null,
                    <li key={t.id}>
                      <button className="yr-task-board__card" ref={(el) => { if (el) cards.current.set(t.id, el); else cards.current.delete(t.id); }}
                        aria-pressed={grab?.id === t.id} aria-roledescription="draggable task" aria-describedby="yr-task-board-help"
                        onPointerDown={(e) => startDrag(e, t)} onKeyDown={(e) => onCardKey(e, t)} onKeyUp={(e) => e.key === " " && e.preventDefault()}
                        onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } if (!grab) setOpenId(t.id); }}>
                        <CardBody t={t} />
                      </button>
                    </li>,
                  ];
                })}
                {over && drag!.before === null && slot}
              </ul>
              {adding === c.key ? (
                <input className="yr-task-board__input" autoFocus placeholder="Task name, Enter to add" aria-label={`New task in ${c.name}`}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { addTask(c.key, e.currentTarget.value); e.currentTarget.value = ""; }
                    if (e.key === "Escape") { e.currentTarget.value = ""; setAdding(null); }
                  }} onBlur={(e) => { addTask(c.key, e.currentTarget.value); setAdding(null); }} />
              ) : (
                <button className="yr-task-board__add" onClick={() => setAdding(c.key)}>
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>Add task
                </button>
              )}
            </div>
          );
        })}
      </div>

      {dragged && drag && (
        <div className="yr-task-board__card yr-task-board__ghost" data-reduced={reduced ? "" : undefined} style={{ left: drag.x - drag.ox, top: drag.y - drag.oy, width: drag.w }} aria-hidden="true">
          <CardBody t={dragged} />
        </div>
      )}

      {open && (
        <aside className="yr-task-board__panel" role="dialog" aria-label="Task details" key={open.id}>
          <div className="yr-task-board__panel-head">
            <span>{colName(open.col)}</span>
            <button className="yr-task-board__x" aria-label="Close details" onClick={() => setOpenId(null)} autoFocus>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" /></svg>
            </button>
          </div>
          <label className="yr-task-board__field">Title<input value={open.title} onChange={(e) => patch({ title: e.target.value })} /></label>
          <label className="yr-task-board__field">Status
            <select value={open.col} onChange={(e) => setTasks((ts) => place(ts, open.id, e.target.value, null))}>
              {columns.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
            </select>
          </label>
          <div className="yr-task-board__field">Labels
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {labels.map((l) => {
                const on = open.labels.includes(l.key);
                return <button key={l.key} className="yr-task-board__chip" style={{ color: on ? l.color : undefined }} aria-pressed={on}
                  onClick={() => patch({ labels: on ? open.labels.filter((x) => x !== l.key) : [...open.labels, l.key] })}>{l.name}</button>;
              })}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label className="yr-task-board__field">Assignee<input value={open.who} onChange={(e) => patch({ who: e.target.value || "You" })} /></label>
            <label className="yr-task-board__field">Due<input value={open.due} onChange={(e) => patch({ due: e.target.value })} /></label>
          </div>
          <label className="yr-task-board__field">Notes<textarea value={open.notes ?? ""} placeholder="Add context for the team" onChange={(e) => patch({ notes: e.target.value })} /></label>
          <button className="yr-task-board__danger" onClick={() => { setTasks((ts) => ts.filter((t) => t.id !== open.id)); setOpenId(null); }}>Delete task</button>
        </aside>
      )}

      <p id="yr-task-board-help" className="yr-task-board__sr">Press Space to pick up, arrow keys to move, Space to drop, Enter to open details.</p>
      <div className="yr-task-board__sr" aria-live="assertive">{say}</div>
    </section>
  );
}

const LABELS: Label[] = [
  { key: "design", name: "Design", color: "#b4489a" },
  { key: "bug", name: "Bug", color: "#d64545" },
  { key: "feature", name: "Feature", color: "#4f6bed" },
  { key: "docs", name: "Docs", color: "#16a37f" },
];
const COLUMNS: Column[] = [{ key: "todo", name: "To do" }, { key: "doing", name: "In progress" }, { key: "review", name: "Review" }, { key: "done", name: "Done" }];
const TASKS: Task[] = [
  { id: "1", title: "Draft onboarding checklist", col: "todo", labels: ["docs"], who: "Maya Chen", due: "Oct 30" },
  { id: "2", title: "Empty state for reports", col: "todo", labels: ["design"], who: "Leo Martins", due: "Nov 2" },
  { id: "3", title: "Export fails on large files", col: "todo", labels: ["bug"], who: "Sam Okafor", due: "Oct 28" },
  { id: "4", title: "Bulk edit for tasks", col: "doing", labels: ["feature"], who: "Priya Nair", due: "Nov 4" },
  { id: "5", title: "New settings layout", col: "doing", labels: ["design", "feature"], who: "Maya Chen", due: "Nov 1" },
  { id: "6", title: "Webhook retries", col: "review", labels: ["feature"], who: "Jonas Weber", due: "Oct 29" },
  { id: "7", title: "API rate limit guide", col: "done", labels: ["docs"], who: "Leo Martins", due: "Oct 24" },
  { id: "8", title: "Date picker skips a day", col: "done", labels: ["bug"], who: "Sam Okafor", due: "Oct 22" },
];

export function Demo() {
  return <TaskBoard columns={COLUMNS} labels={LABELS} tasks={TASKS} />;
}
