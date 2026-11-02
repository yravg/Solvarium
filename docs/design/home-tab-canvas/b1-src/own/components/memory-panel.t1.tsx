// Memory Panel, template 1: affectUI's Memory Panel (clean style), ported one to one.
// What the assistant remembers, grouped by category: filter chips, search, edit in place, pause, forget with Undo,
// add a memory with its category, and a Use memory switch. The foot line tells what the hovered memory does.
import { memo, useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type MutableRefObject, type ReactNode, type RefObject } from "react";
import { useReducedMotion } from "../_shared";

export type Memory = { id: string; text: string; category: string; source?: string; date?: string; paused?: boolean };

export type MemoryPanelProps = {
  memories: Memory[];
  onChange?: (memories: Memory[]) => void;
  onAdd?: (memory: Memory) => void;
  onEdit?: (id: string, text: string) => void;
  onPause?: (id: string, paused: boolean) => void;
  onForget?: (id: string) => void;
  onRestore?: (memory: Memory) => void;
  enabled?: boolean;
  defaultEnabled?: boolean;
  onEnabledChange?: (enabled: boolean) => void;
  categories?: string[];
  title?: string;
  maxHeight?: number;
  undoFor?: number;
  addedSource?: string;
  action?: { label: string; onClick: () => void };
  className?: string;
};

type Actions = {
  setHot: (id: string | null) => void;
  setDraft: (text: string) => void;
  startEdit: (m: Memory) => void;
  saveEdit: () => void;
  cancelEdit: () => void;
  togglePause: (m: Memory) => void;
  forget: (m: Memory) => void;
};

const easeOut = (t: number) => 1 - (1 - t) ** 4;
const sleep = (ms: number) => new Promise((done) => window.setTimeout(done, ms));
const today = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
const count = new Intl.NumberFormat("en");
const newId = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const autosize = (el: HTMLTextAreaElement | null) => {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
};

/** Numbers that glide to their new value. */
function useTween(values: Record<string, number>, ms: number, reduced: boolean) {
  const [shown, setShown] = useState<Record<string, number>>(values);
  const current = useRef(values);
  const key = JSON.stringify(values);
  useEffect(() => {
    const target: Record<string, number> = JSON.parse(key);
    const start = { ...current.current };
    if (reduced || Object.keys(target).every((k) => start[k] === target[k])) {
      current.current = target;
      setShown(target);
      return;
    }
    const t0 = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / ms);
      const e = easeOut(p);
      const next: Record<string, number> = {};
      for (const k in target) next[k] = (start[k] ?? target[k]) + (target[k] - (start[k] ?? target[k])) * e;
      current.current = next;
      setShown(next);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [key, ms]);
  return shown;
}

/** True while a horizontal scroller has more content to the right (for its fade). */
function useMoreRight(ref: RefObject<HTMLDivElement | null>) {
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    const mo = new MutationObserver(check);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    el.addEventListener("scroll", check, { passive: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
      el.removeEventListener("scroll", check);
    };
  }, [ref]);
  return more;
}

/** Cross-fades the old content out while the new one comes in. */
function Swap({ id, children }: { id: string; children: ReactNode }) {
  const latest = useRef({ id, node: children });
  const [shownId, setShownId] = useState(id);
  const [leaving, setLeaving] = useState<{ id: string; node: ReactNode } | null>(null);
  if (shownId !== id) {
    setShownId(id);
    setLeaving(latest.current);
  }
  latest.current = { id, node: children };
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setLeaving(null), 260);
    return () => window.clearTimeout(t);
  }, [leaving]);
  return (
    <span className="ui-mpc__swap">
      {leaving && (
        <span key={`out-${leaving.id}`} className="ui-mpc__swap-item" data-out="" aria-hidden="true">
          {leaving.node}
        </span>
      )}
      <span key={id} className="ui-mpc__swap-item">
        {children}
      </span>
    </span>
  );
}

const Glyph = ({ d, solid }: { d: string; solid?: boolean }) => (
  <svg viewBox="0 0 16 16" className="ui-mpc__glyph" data-solid={solid || undefined} aria-hidden="true">
    <path d={d} fillRule="evenodd" />
  </svg>
);
const PencilIcon = () => <Glyph d="M9.8 3.7l2.5 2.5M3 13l.6-3 6.9-6.9a1.4 1.4 0 0 1 2 0l.4.4a1.4 1.4 0 0 1 0 2L6 12.4 3 13Z" />;
const PauseIcon = () => <Glyph solid d="M4.5 3.5a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-9Zm4 0a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-9Z" />;
const PlayIcon = () => <Glyph solid d="M4.5 3.4v9.2a.9.9 0 0 0 1.37.77l7.4-4.6a.9.9 0 0 0 0-1.54l-7.4-4.6a.9.9 0 0 0-1.37.77Z" />;
const TrashIcon = () => <Glyph d="M2.5 4.5h11M6.5 4.5V3.2a.7.7 0 0 1 .7-.7h1.6a.7.7 0 0 1 .7.7v1.3M4 4.5l.6 8a1.1 1.1 0 0 0 1.1 1h4.6a1.1 1.1 0 0 0 1.1-1l.6-8M6.8 7.2v3.6M9.2 7.2v3.6" />;
const UndoIcon = () => <Glyph d="M5.5 3.5 3 6l2.5 2.5M3.2 6h6.3a3.5 3.5 0 0 1 0 7H7" />;
const PlusIcon = () => <Glyph d="M8 3.5v9M3.5 8h9" />;
const SearchIcon = () => <Glyph d="M7.2 11.9a4.7 4.7 0 1 0 0-9.4 4.7 4.7 0 0 0 0 9.4ZM10.6 10.6l2.9 2.9" />;
const CloseIcon = () => <Glyph d="m4.5 4.5 7 7m0-7-7 7" />;
const InfoIcon = () => <Glyph solid d="M8 1.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13Zm0 5.4a.6.6 0 0 0-.6.6v3.6a.6.6 0 0 0 1.2 0V7.5a.6.6 0 0 0-.6-.6Zm0-2.3a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6Z" />;
const ArrowIcon = () => <Glyph d="M3.5 8h9M9 4.5 12.5 8 9 11.5" />;

const MemoryRow = memo(function MemoryRow({
  m,
  open,
  leaving,
  hot,
  editing,
  draft,
  act,
}: {
  m: Memory;
  open: boolean;
  leaving: boolean;
  hot: boolean;
  editing: boolean;
  draft: string;
  act: MutableRefObject<Actions>;
}) {
  return (
    <li className="ui-mpc__fold ui-mpc__fold--row" data-open={open ? "" : undefined} data-leaving={leaving ? "" : undefined} inert={!open}>
      <div className="ui-mpc__clip">
        <div
          className="ui-mpc__item"
          data-memory={m.id}
          data-paused={m.paused ? "" : undefined}
          data-hot={hot ? "" : undefined}
          data-editing={editing ? "" : undefined}
          onPointerEnter={(e) => e.pointerType === "mouse" && act.current.setHot(m.id)}
          onFocus={() => act.current.setHot(m.id)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) act.current.setHot(null);
          }}
        >
          {editing ? (
            <textarea
              className="ui-mpc__edit"
              value={draft}
              rows={1}
              dir="auto"
              aria-label="Edit memory"
              ref={(el) => {
                autosize(el);
                if (el && !el.dataset.focused) {
                  el.dataset.focused = "1";
                  el.focus({ preventScroll: true });
                  el.setSelectionRange(el.value.length, el.value.length);
                }
              }}
              onChange={(e) => {
                act.current.setDraft(e.target.value);
                autosize(e.target);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  act.current.saveEdit();
                } else if (e.key === "Escape") {
                  e.stopPropagation();
                  act.current.cancelEdit();
                }
              }}
            />
          ) : (
            <p className="ui-mpc__text" dir="auto">{m.text}</p>
          )}
          <div className="ui-mpc__meta">
            <span className="ui-mpc__source">
              {m.source && (
                <span className="ui-mpc__source-name" dir="auto" title={m.source}>
                  {m.source}
                </span>
              )}
              {m.source && m.date && <span className="ui-mpc__dot">{" · "}</span>}
              {m.date && <span className="ui-mpc__date">{m.date}</span>}
            </span>
            <span className="ui-mpc__tag" data-on={m.paused ? "" : undefined} aria-hidden={!m.paused}>
              Paused
            </span>
            {editing ? (
              <span className="ui-mpc__acts ui-mpc__acts--edit">
                <button type="button" className="ui-mpc__text-btn" onClick={() => act.current.cancelEdit()}>
                  Cancel
                </button>
                <button type="button" className="ui-mpc__text-btn ui-mpc__text-btn--main" onClick={() => act.current.saveEdit()}>
                  Save
                </button>
              </span>
            ) : (
              <span className="ui-mpc__acts">
                <button type="button" className="ui-mpc__icon" data-act="edit" aria-label={`Edit “${m.text}”`} title="Edit" onClick={() => act.current.startEdit(m)}>
                  <PencilIcon />
                </button>
                <button
                  type="button"
                  className="ui-mpc__icon"
                  data-act="pause"
                  aria-label={`${m.paused ? "Resume" : "Pause"} “${m.text}”`}
                  title={m.paused ? "Resume" : "Pause"}
                  onClick={() => act.current.togglePause(m)}
                >
                  <span key={m.paused ? "play" : "pause"} className="ui-mpc__icon-swap">
                    {m.paused ? <PlayIcon /> : <PauseIcon />}
                  </span>
                </button>
                <button type="button" className="ui-mpc__icon ui-mpc__icon--forget" data-act="forget" aria-label={`Forget “${m.text}”`} title="Forget" onClick={() => act.current.forget(m)}>
                  <TrashIcon />
                </button>
              </span>
            )}
          </div>
        </div>
      </div>
    </li>
  );
});

export function MemoryPanel({
  memories,
  onChange,
  onAdd,
  onEdit,
  onPause,
  onForget,
  onRestore,
  enabled,
  defaultEnabled = true,
  onEnabledChange,
  categories,
  title = "Memory",
  maxHeight = 360,
  undoFor = 5000,
  addedSource = "You added",
  action,
  className,
}: MemoryPanelProps) {
  const uid = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const catsRef = useRef<HTMLDivElement>(null);
  const chipsMore = useMoreRight(chipsRef);
  const catsMore = useMoreRight(catsRef);
  const reduced = useReducedMotion();
  const [own, setOwn] = useState(memories);
  const list = onChange ? memories : own;
  const latest = useRef(list);
  latest.current = list;
  const commit = (next: Memory[]) => {
    latest.current = next;
    if (!onChange) setOwn(next);
    onChange?.(next);
  };
  const [ownEnabled, setOwnEnabled] = useState(defaultEnabled);
  const on = enabled ?? ownEnabled;
  const setEnabled = (value: boolean) => {
    setOwnEnabled(value);
    onEnabledChange?.(value);
  };
  const [leaving, setLeaving] = useState<Record<string, boolean>>({});
  const [entering, setEntering] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [hot, setHot] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [newText, setNewText] = useState("");
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ memory: Memory; index: number; key: number } | null>(null);
  const reveal = useRef<string | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // A new or restored row mounts closed, then opens two frames later so it unfolds.
  useEffect(() => {
    if (!Object.keys(entering).length) return;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => setEntering({}));
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [entering]);
  useEffect(() => {
    if (Object.keys(entering).length || !reveal.current) return;
    const id = reveal.current;
    reveal.current = null;
    const t = window.setTimeout(() => {
      const box = listRef.current;
      const row = box?.querySelector<HTMLElement>(`[data-memory="${CSS.escape(id)}"]`);
      if (!box || !row) return;
      const top = row.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTo({ top: top - 8, behavior: reduced ? "auto" : "smooth" });
    }, 120);
    return () => window.clearTimeout(t);
  }, [entering]);
  useEffect(() => {
    if (!undo) return;
    const t = window.setTimeout(() => setUndo(null), undoFor);
    return () => window.clearTimeout(t);
  }, [undo, undoFor]);

  const groups = [...(categories ?? [])];
  for (const m of list) if (!groups.includes(m.category)) groups.push(m.category);
  const kept = list.filter((m) => !leaving[m.id]);
  const pausedCount = kept.filter((m) => m.paused).length;
  const q = query.trim().toLowerCase();
  const matches = (m: Memory) => (filter === null || m.category === filter) && (!q || m.text.toLowerCase().includes(q) || m.category.toLowerCase().includes(q));
  const isOpen = (m: Memory) => matches(m) && !leaving[m.id] && !entering[m.id];
  const anyShown = list.some((m) => matches(m) && !leaving[m.id]);
  const hotMemory = list.find((m) => m.id === hot) ?? null;
  const tween = useTween({ total: kept.length, paused: pausedCount }, 520, reduced);
  const total = Math.round(tween.total ?? kept.length);
  const paused = Math.round(tween.paused ?? pausedCount);

  const forget = async (m: Memory) => {
    if (leaving[m.id]) return;
    if (editing === m.id) setEditing(null);
    setHot(null);
    setLeaving((l) => ({ ...l, [m.id]: true }));
    if (!reduced) await sleep(320);
    if (!alive.current) return;
    const index = latest.current.findIndex((x) => x.id === m.id);
    commit(latest.current.filter((x) => x.id !== m.id));
    onForget?.(m.id);
    setLeaving(({ [m.id]: _gone, ...rest }) => rest);
    setUndo({ memory: m, index, key: Date.now() });
  };
  const restore = () => {
    if (!undo) return;
    const { memory, index } = undo;
    const next = [...latest.current];
    next.splice(Math.max(0, Math.min(index, next.length)), 0, memory);
    setEntering({ [memory.id]: true });
    reveal.current = memory.id;
    if (filter !== null && filter !== memory.category) setFilter(null);
    commit(next);
    onRestore?.(memory);
    setUndo(null);
  };
  const togglePause = (m: Memory) => {
    commit(latest.current.map((x) => (x.id === m.id ? { ...x, paused: !x.paused } : x)));
    onPause?.(m.id, !m.paused);
  };
  const focusEdit = (id: string) =>
    window.requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>(`[data-memory="${CSS.escape(id)}"] [data-act="edit"]`)?.focus({ preventScroll: true }));
  const startEdit = (m: Memory) => {
    setAdding(false);
    setDraft(m.text);
    setEditing(m.id);
  };
  const saveEdit = () => {
    const id = editing;
    const text = draft.trim().replace(/\s+/g, " ");
    setEditing(null);
    if (!id) return;
    const m = latest.current.find((x) => x.id === id);
    if (m && text && text !== m.text) {
      commit(latest.current.map((x) => (x.id === id ? { ...x, text } : x)));
      onEdit?.(id, text);
      focusEdit(id);
    }
  };
  const cancelEdit = () => {
    const id = editing;
    setEditing(null);
    if (id) focusEdit(id);
  };
  const pickedCategory = newCategory ?? filter ?? groups[0] ?? "General";
  const openAdd = () => {
    setEditing(null);
    setNewText("");
    setNewCategory(filter ?? groups[0] ?? "General");
    setAdding(true);
  };
  const closeAdd = () => {
    setAdding(false);
    window.requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>(".ui-mpc__add")?.focus({ preventScroll: true }));
  };
  const saveNew = () => {
    const text = newText.trim().replace(/\s+/g, " ");
    if (!text) return;
    const m: Memory = { id: newId(), text, category: pickedCategory, source: addedSource, date: today() };
    setEntering({ [m.id]: true });
    reveal.current = m.id;
    if (filter !== null && filter !== m.category) setFilter(null);
    if (q) setQuery("");
    commit([...latest.current, m]);
    onAdd?.(m);
    setNewText("");
    closeAdd();
  };
  const closeSearch = () => {
    setSearching(false);
    setQuery("");
    window.requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>(".ui-mpc__search-open")?.focus({ preventScroll: true }));
  };
  // Rows are memoised: they get one stable ref and read the current handlers through it.
  const act = useRef<Actions>(null!);
  act.current = { setHot, setDraft, startEdit, saveEdit, cancelEdit, togglePause, forget };

  const filters = [null, ...groups.filter((c) => list.some((m) => m.category === c))];
  const onFilterKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const i = filters.indexOf(filter);
    const n = e.key === "Home" ? 0 : e.key === "End" ? filters.length - 1 : (i + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1) + filters.length) % filters.length;
    setFilter(filters[n]);
    const radios = e.currentTarget.querySelectorAll<HTMLElement>("[role='radio']");
    radios[n]?.focus();
    radios[n]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  let caption: ReactNode = (
    <>
      <b>{count.format(total)}</b> {total === 1 ? "memory" : "memories"}
      {(paused > 0 || pausedCount > 0) && (
        <>
          {" · "}
          {count.format(paused)}
          {" paused"}
        </>
      )}
    </>
  );
  let captionKey = "rest";
  if (undo) {
    caption = (
      <span className="ui-mpc__forgot">
        <span className="ui-mpc__flat">Forgot “</span>
        <b className="ui-mpc__quote">{undo.memory.text}</b>
        <span className="ui-mpc__flat">”</span>
      </span>
    );
    captionKey = `forgot-${undo.key}`;
  } else if (editing) {
    caption = "Enter to save · Esc to cancel";
    captionKey = "editing";
  } else if (adding) {
    caption = "Pick a category · Enter to save";
    captionKey = "adding";
  } else if (hotMemory) {
    caption = (
      <>
        <b>{hotMemory.category || "Other"}</b>
        {" ·"} {on ? (hotMemory.paused ? "paused, not used in answers" : "used in answers") : "memory is off"}
      </>
    );
    captionKey = `hot-${hotMemory.id}-${+!!hotMemory.paused}-${+!!on}`;
  } else if (!on) {
    caption = "Memory is off";
    captionKey = "off";
  }
  const newCategories = groups.length ? groups : ["General"];

  return (
    <div
      ref={rootRef}
      className={["ui-mpc", className].filter(Boolean).join(" ")}
      role="group"
      aria-labelledby={`${uid}-title`}
      data-off={on ? undefined : ""}
      style={{ "--ui-mpc-max": `${maxHeight}px` } as CSSProperties}
    >
      <style href="ui-memory-panel-clean" precedence="default">{STYLE}</style>
      <div className="ui-mpc__card">
        <div className="ui-mpc__head">
          <span id={`${uid}-title`} className="ui-mpc__title" title={title}>
            {title}
          </span>
          <span className="ui-mpc__count" aria-hidden="true">
            {count.format(total)}
          </span>
          <button type="button" role="switch" aria-checked={on} aria-controls={`${uid}-note`} className="ui-mpc__switch" onClick={() => setEnabled(!on)}>
            <span className="ui-mpc__switch-label">Use memory</span>
            <span className="ui-mpc__track" aria-hidden="true">
              <span className="ui-mpc__knob" />
            </span>
          </button>
        </div>
        <div id={`${uid}-note`} className="ui-mpc__fold" data-open={on ? undefined : ""} inert={on}>
          <div className="ui-mpc__clip">
            <p className="ui-mpc__note">
              <InfoIcon />
              <span>The assistant won't use or save memories in new chats. Nothing here is deleted.</span>
            </p>
          </div>
        </div>
        <div className="ui-mpc__filters" data-searching={searching ? "" : undefined}>
          <div ref={chipsRef} className="ui-mpc__chips" data-more={chipsMore ? "" : undefined} role="radiogroup" aria-label="Category" inert={searching} onKeyDown={onFilterKey}>
            {filters.map((c) => {
              const n = kept.filter((m) => c === null || m.category === c).length;
              const checked = filter === c;
              return (
                <button
                  key={c ?? "#all"}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  tabIndex={checked ? 0 : -1}
                  className="ui-mpc__chip"
                  data-linked={c !== null && hotMemory?.category === c ? "" : undefined}
                  onClick={() => setFilter(c)}
                >
                  {c === null ? "All" : c || "Other"}
                  <span className="ui-mpc__chip-count">{count.format(n)}</span>
                </button>
              );
            })}
          </div>
          <div className="ui-mpc__search" inert={!searching}>
            <SearchIcon />
            <input
              className="ui-mpc__input"
              type="text"
              value={query}
              placeholder="Search memories"
              aria-label="Search memories"
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                e.stopPropagation();
                closeSearch();
              }}
              ref={(el) => {
                if (el && searching && document.activeElement !== el && !el.dataset.focused) {
                  el.dataset.focused = "1";
                  el.focus({ preventScroll: true });
                }
                if (el && !searching) delete el.dataset.focused;
              }}
            />
            <button type="button" className="ui-mpc__icon" aria-label="Close search" onClick={closeSearch}>
              <CloseIcon />
            </button>
          </div>
          <button
            type="button"
            className="ui-mpc__icon ui-mpc__search-open"
            aria-label="Search memories"
            aria-expanded={searching}
            inert={searching}
            onClick={() => {
              setFilter(null);
              setSearching(true);
            }}
          >
            <SearchIcon />
          </button>
        </div>
        <div ref={listRef} className="ui-mpc__list" onPointerLeave={() => setHot(null)}>
          {groups.map((c) => {
            const rows = list.filter((m) => m.category === c);
            if (!rows.length) return null;
            const groupOpen = rows.some((m) => matches(m) && !leaving[m.id]);
            return (
              <section key={c} className="ui-mpc__fold" data-open={groupOpen ? "" : undefined} inert={!groupOpen} aria-label={c || "Other"}>
                <div className="ui-mpc__clip">
                  <h3 className="ui-mpc__group" dir="auto">
                    {c || "Other"}
                  </h3>
                  <ul className="ui-mpc__items">
                    {rows.map((m) => (
                      <MemoryRow key={m.id} m={m} open={isOpen(m)} leaving={!!leaving[m.id]} hot={hot === m.id} editing={editing === m.id} draft={editing === m.id ? draft : ""} act={act} />
                    ))}
                  </ul>
                </div>
              </section>
            );
          })}
          <div className="ui-mpc__fold" data-open={anyShown ? undefined : ""} inert={anyShown}>
            <div className="ui-mpc__clip">
              <p className="ui-mpc__empty" dir="auto">
                {list.length === 0 ? "Nothing remembered yet" : q ? `No memory mentions “${query.trim()}”` : "No memories here"}
              </p>
            </div>
          </div>
        </div>
        <div className="ui-mpc__bottom">
          <div className="ui-mpc__fold" data-open={adding ? undefined : ""} inert={adding}>
            <div className="ui-mpc__clip">
              <button type="button" className="ui-mpc__add" aria-expanded={adding} aria-controls={`${uid}-new`} onClick={openAdd}>
                <PlusIcon />
                New memory
              </button>
            </div>
          </div>
          <div id={`${uid}-new`} className="ui-mpc__fold" data-open={adding ? "" : undefined} inert={!adding}>
            <div className="ui-mpc__clip">
              <div className="ui-mpc__new">
                <textarea
                  className="ui-mpc__edit ui-mpc__edit--new"
                  value={newText}
                  rows={1}
                  placeholder="Something the assistant should remember…"
                  dir="auto"
                  aria-label="New memory"
                  ref={(el) => {
                    autosize(el);
                    if (el && adding && !el.dataset.focused) {
                      el.dataset.focused = "1";
                      el.focus({ preventScroll: true });
                    }
                    if (el && !adding) delete el.dataset.focused;
                  }}
                  onChange={(e) => {
                    setNewText(e.target.value);
                    autosize(e.target);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      saveNew();
                    } else if (e.key === "Escape") {
                      e.stopPropagation();
                      closeAdd();
                    }
                  }}
                />
                <div className="ui-mpc__new-row">
                  <div
                    ref={catsRef}
                    className="ui-mpc__cats"
                    data-more={catsMore ? "" : undefined}
                    role="radiogroup"
                    aria-label="Category of the new memory"
                    onKeyDown={(e) => {
                      if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"].includes(e.key)) return;
                      e.preventDefault();
                      const n = (newCategories.indexOf(pickedCategory) + (e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1) + newCategories.length) % newCategories.length;
                      setNewCategory(newCategories[n]);
                      e.currentTarget.querySelectorAll<HTMLElement>("[role='radio']")[n]?.focus();
                    }}
                  >
                    {newCategories.map((c) => (
                      <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={pickedCategory === c}
                        tabIndex={pickedCategory === c ? 0 : -1}
                        className="ui-mpc__cat"
                        title={c || "Other"}
                        onClick={() => setNewCategory(c)}
                      >
                        <span className="ui-mpc__cat-label" dir="auto">
                          {c || "Other"}
                        </span>
                      </button>
                    ))}
                  </div>
                  <span className="ui-mpc__acts ui-mpc__acts--edit">
                    <button type="button" className="ui-mpc__text-btn" onClick={closeAdd}>
                      Cancel
                    </button>
                    <button type="button" className="ui-mpc__text-btn ui-mpc__text-btn--main" disabled={!newText.trim()} onClick={saveNew}>
                      Save
                    </button>
                  </span>
                </div>
              </div>
            </div>
          </div>
          <div className="ui-mpc__foot">
            <span className="ui-mpc__caption" aria-live="polite">
              <Swap id={captionKey}>{caption}</Swap>
            </span>
            {undo ? (
              <button key={`undo-${undo.key}`} type="button" className="ui-mpc__action ui-mpc__action--undo" onClick={restore}>
                <UndoIcon />
                Undo
              </button>
            ) : (
              action && (
                <button key="action" type="button" className="ui-mpc__action" title={action.label} onClick={action.onClick}>
                  <span className="ui-mpc__action-label">{action.label}</span>
                  <ArrowIcon />
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// Not named CSS: the component calls the global CSS.escape.
const STYLE = `
.ui-mpc{--ui-mpc-card: #ffffff;--ui-mpc-ink: rgba(0, 0, 0, 0.88);--ui-mpc-strong: #000000;--ui-mpc-text: rgba(0, 0, 0, 0.61);--ui-mpc-muted: rgba(0, 0, 0, 0.45);--ui-mpc-faint: rgba(0, 0, 0, 0.27);--ui-mpc-icon: rgba(0, 0, 0, 0.447);--ui-mpc-line: rgba(0, 0, 0, 0.06);--ui-mpc-wash: rgba(0, 0, 0, 0.03);--ui-mpc-fill: rgba(0, 0, 0, 0.06);--ui-mpc-fill-strong: rgba(0, 0, 0, 0.1);--ui-mpc-accent: rgba(0, 96, 226, 0.765);--ui-mpc-focus: rgba(0, 96, 226, 0.35);--ui-mpc-red: #e5484d;--ui-mpc-red-soft: rgba(229, 72, 77, 0.08);--ui-mpc-amber: #9a6a00;--ui-mpc-amber-soft: rgba(232, 162, 12, 0.12);--ui-mpc-solid: rgba(0, 0, 0, 0.88);--ui-mpc-on-solid: #fcfcfc;--ui-mpc-knob: #ffffff;--ui-mpc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-mpc-ease: cubic-bezier(0.22, 1, 0.36, 1);box-sizing: border-box;width: 100%;max-width: 400px;min-width: 0;container-type: inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-mpc-ink);text-align: left;-webkit-font-smoothing: antialiased}
.ui-mpc *, .ui-mpc *::before, .ui-mpc *::after{box-sizing: border-box}
:where(.ui-mpc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}
:where(.ui-mpc) :is(p, h3, ul){margin: 0;padding: 0;list-style: none;font: inherit}
.ui-mpc button:focus-visible{outline: 2px solid var(--ui-mpc-focus);outline-offset: 1px}
.ui-mpc :is(input, textarea):focus-visible{outline: none}
:where(.ui-mpc) svg{display: block;flex: none}
.ui-mpc b{font-weight: 500;color: var(--ui-mpc-ink)}
.ui-mpc__glyph{width: 16px;height: 16px;fill: none;stroke: currentColor;stroke-width: 1.1;stroke-linecap: round;stroke-linejoin: round}
.ui-mpc__glyph[data-solid]{fill: currentColor;stroke: none}
.ui-mpc__card{border-radius: 10px;background: var(--ui-mpc-card);box-shadow: var(--ui-mpc-shadow)}
.ui-mpc__fold{display: grid;grid-template-rows: 0fr;opacity: 0;transition: grid-template-rows 420ms var(--ui-mpc-ease), opacity 220ms ease}
.ui-mpc__fold[data-open]{grid-template-rows: 1fr;opacity: 1;transition: grid-template-rows 420ms var(--ui-mpc-ease), opacity 320ms ease 80ms}
.ui-mpc__fold--row[data-leaving]{transition: grid-template-rows 320ms var(--ui-mpc-ease), opacity 200ms ease, filter 200ms ease;filter: blur(2px)}
.ui-mpc__clip{min-height: 0;overflow: hidden}
.ui-mpc__head{display: flex;align-items: center;gap: 8px;padding: 12px 10px 0 16px}
.ui-mpc__title{min-width: 0;overflow: hidden;font-size: 15px;font-weight: 500;line-height: 24px;color: var(--ui-mpc-strong);white-space: nowrap;text-overflow: ellipsis}
.ui-mpc__count{flex: none;min-width: 20px;height: 18px;padding: 0 5px;border-radius: 5px;background: var(--ui-mpc-fill);font-size: 11px;font-weight: 500;line-height: 18px;text-align: center;color: var(--ui-mpc-text);font-variant-numeric: tabular-nums}
.ui-mpc__switch{display: inline-flex;flex: none;align-items: center;gap: 8px;height: 28px;margin-left: auto;padding: 0 6px 0 8px;border-radius: 6px;color: var(--ui-mpc-text);transition: background-color 90ms ease, color 90ms ease}
.ui-mpc__switch:hover{background: var(--ui-mpc-wash);color: var(--ui-mpc-ink)}
.ui-mpc__track{position: relative;width: 26px;height: 16px;border-radius: 5px;background: var(--ui-mpc-fill-strong);transition: background-color 220ms ease}
.ui-mpc__knob{position: absolute;top: 2px;left: 2px;width: 12px;height: 12px;border-radius: 3.5px;background: var(--ui-mpc-knob);box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 2px rgba(0, 0, 0, 0.16);transition: transform 260ms var(--ui-mpc-ease)}
.ui-mpc__switch[aria-checked="true"] .ui-mpc__track{background: var(--ui-mpc-accent)}
.ui-mpc__switch[aria-checked="true"] .ui-mpc__knob{transform: translateX(10px)}
.ui-mpc__note{display: flex;gap: 8px;margin: 10px 12px 0 16px !important;padding: 8px 10px;border-radius: 8px;background: var(--ui-mpc-wash);font-size: 12px !important;line-height: 16px !important;color: var(--ui-mpc-text)}
.ui-mpc__note .ui-mpc__glyph{color: var(--ui-mpc-icon)}
.ui-mpc__filters{position: relative;display: grid;grid-template-columns: minmax(0, 1fr) auto;align-items: center;gap: 8px;padding: 12px 10px 12px 16px;border-bottom: 0.5px solid var(--ui-mpc-line);transition: opacity 300ms ease}
.ui-mpc__chips, .ui-mpc__search{grid-area: 1 / 1;transition: opacity 220ms ease, filter 220ms ease}
.ui-mpc__chips{display: flex;gap: 4px;min-width: 0;margin: -3px;padding: 3px;overflow-x: auto;scrollbar-width: none}
.ui-mpc__chips[data-more], .ui-mpc__cats[data-more]{-webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 24px), transparent);mask-image: linear-gradient(90deg, #000 calc(100% - 24px), transparent)}
.ui-mpc__chips::-webkit-scrollbar{display: none}
.ui-mpc__chip{display: inline-flex;flex: none;align-items: center;gap: 6px;padding: 4px 10px;border-radius: 6px;box-shadow: inset 0 0 0 0.5px var(--ui-mpc-line);font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-mpc-text);white-space: nowrap;transition: background-color 90ms ease, color 90ms ease}
.ui-mpc__chip:hover{background: var(--ui-mpc-wash)}
.ui-mpc__chip[data-linked]{color: var(--ui-mpc-ink)}
.ui-mpc__chip[aria-checked="true"]{background: var(--ui-mpc-fill);color: var(--ui-mpc-ink)}
.ui-mpc__chip-count{font-size: 12px;font-weight: 400;color: var(--ui-mpc-muted);font-variant-numeric: tabular-nums}
.ui-mpc__chip[aria-checked="true"] .ui-mpc__chip-count{color: var(--ui-mpc-text)}
.ui-mpc__search{display: flex;align-items: center;gap: 6px;height: 28px;padding: 0 2px 0 8px;border-radius: 6px;box-shadow: inset 0 0 0 0.5px var(--ui-mpc-line);background: var(--ui-mpc-wash);color: var(--ui-mpc-icon);opacity: 0;visibility: hidden}
.ui-mpc__input{flex: 1;min-width: 0;height: 28px;margin: 0;padding: 0;border: 0;background: none;font: inherit;font-size: 13px;color: var(--ui-mpc-strong);caret-color: var(--ui-mpc-accent);outline: none}
.ui-mpc__input::placeholder{color: var(--ui-mpc-faint);opacity: 1}
.ui-mpc__search .ui-mpc__icon{width: 24px;height: 24px}
.ui-mpc__filters[data-searching] .ui-mpc__chips{opacity: 0;filter: blur(2px)}
.ui-mpc__filters[data-searching] .ui-mpc__search{grid-area: 1 / 1 / 2 / 3;opacity: 1;visibility: visible}
.ui-mpc__filters[data-searching] .ui-mpc__search-open{opacity: 0;visibility: hidden}
.ui-mpc__search-open{grid-area: 1 / 2;transition: opacity 200ms ease, background-color 90ms ease, color 90ms ease}
.ui-mpc__list{max-height: var(--ui-mpc-max);padding: 2px 6px 6px;overflow-y: auto;overscroll-behavior: contain;scrollbar-width: thin;scrollbar-color: var(--ui-mpc-fill-strong) transparent;transition: opacity 300ms ease}
.ui-mpc[data-off] .ui-mpc__list, .ui-mpc[data-off] .ui-mpc__filters{opacity: 0.5}
.ui-mpc[data-off] .ui-mpc__list:hover, .ui-mpc[data-off] .ui-mpc__list:focus-within{opacity: 0.85}
.ui-mpc__group{padding: 12px 10px 4px;font-size: 10px !important;font-weight: 500 !important;line-height: 16px !important;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-mpc-muted)}
.ui-mpc__item{padding: 8px 10px 7px;border-radius: 8px;transition: background-color 90ms ease-out, opacity 220ms ease}
.ui-mpc__item[data-hot], .ui-mpc__item[data-editing]{background: var(--ui-mpc-wash)}
.ui-mpc__text{color: var(--ui-mpc-ink);overflow-wrap: anywhere;transition: color 240ms ease}
.ui-mpc__item[data-paused] .ui-mpc__text{color: var(--ui-mpc-muted)}
.ui-mpc__meta{display: flex;align-items: center;gap: 6px;min-height: 20px;margin-top: 2px;font-size: 12px;line-height: 16px;color: var(--ui-mpc-muted)}
.ui-mpc__source{min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis}
.ui-mpc__dot{color: var(--ui-mpc-faint)}
.ui-mpc__tag{display: inline-flex;flex: none;align-items: center;height: 18px;padding: 0 6px;border-radius: 5px;background: var(--ui-mpc-amber-soft);font-size: 11px;font-weight: 500;line-height: 16px;color: var(--ui-mpc-amber);opacity: 0;transform: scale(0.9);transition: opacity 220ms ease, transform 280ms var(--ui-mpc-ease)}
.ui-mpc__tag:not([data-on]){position: absolute;visibility: hidden}
.ui-mpc__tag[data-on]{opacity: 1;transform: none;animation: ui-mpc-in 280ms var(--ui-mpc-ease) both}
.ui-mpc__acts{display: inline-flex;flex: none;align-items: center;gap: 2px;margin: -4px -6px -4px auto;opacity: 0;transition: opacity 120ms ease}
.ui-mpc__item:is([data-hot], :focus-within) .ui-mpc__acts, .ui-mpc__acts--edit{opacity: 1}
.ui-mpc__acts--edit{gap: 4px;margin-top: 4px;margin-right: -2px;margin-bottom: 0}
.ui-mpc__item[data-editing]{padding-bottom: 8px}
.ui-mpc__icon{display: grid;flex: none;place-items: center;width: 28px;height: 28px;border-radius: 6px;color: var(--ui-mpc-icon);transition: background-color 90ms ease, color 90ms ease, opacity 200ms ease}
.ui-mpc__icon:hover{background: var(--ui-mpc-wash);color: var(--ui-mpc-ink)}
.ui-mpc__item .ui-mpc__icon:hover{background: var(--ui-mpc-fill)}
.ui-mpc__item .ui-mpc__icon--forget:hover{background: var(--ui-mpc-red-soft);color: var(--ui-mpc-red)}
.ui-mpc__icon-swap{display: grid;animation: ui-mpc-in 260ms ease both}
.ui-mpc__text-btn{display: inline-flex;flex: none;align-items: center;height: 28px;padding: 0 10px;border-radius: 6px;font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-mpc-text);white-space: nowrap;transition: background-color 90ms ease, color 90ms ease, opacity 160ms ease}
.ui-mpc__text-btn:hover{background: var(--ui-mpc-fill);color: var(--ui-mpc-ink)}
.ui-mpc__text-btn--main, .ui-mpc__text-btn--main:hover{background: var(--ui-mpc-solid);color: var(--ui-mpc-on-solid)}
.ui-mpc__text-btn--main:hover{opacity: 0.88}
.ui-mpc__text-btn:disabled{cursor: default;opacity: 0.3}
.ui-mpc__edit{display: block;width: 100%;min-height: 20px;margin: 0;padding: 0;border: 0;background: none;font: inherit;color: var(--ui-mpc-strong);caret-color: var(--ui-mpc-accent);resize: none;overflow: hidden;outline: none}
.ui-mpc__edit::placeholder{color: var(--ui-mpc-faint);opacity: 1}
.ui-mpc__empty{padding: 20px 8px 14px;font-size: 13px;text-align: center;color: var(--ui-mpc-muted)}
.ui-mpc__bottom{padding: 6px;border-top: 0.5px solid var(--ui-mpc-line)}
.ui-mpc__add{display: flex;align-items: center;gap: 8px;width: 100%;height: 32px;padding: 0 10px;border-radius: 6px;color: var(--ui-mpc-text);transition: background-color 90ms ease, color 90ms ease}
.ui-mpc__add .ui-mpc__glyph{color: var(--ui-mpc-icon);transition: color 90ms ease}
.ui-mpc__add:hover{background: var(--ui-mpc-wash);color: var(--ui-mpc-ink)}
.ui-mpc__add:hover .ui-mpc__glyph{color: var(--ui-mpc-ink)}
.ui-mpc__new{padding: 6px 4px 2px 10px}
.ui-mpc__new-row{display: flex;align-items: center;gap: 8px;margin-top: 10px}
.ui-mpc__cats{display: flex;flex: 1 1 auto;gap: 4px;min-width: 0;margin: -3px;padding: 3px;overflow-x: auto;scrollbar-width: none}
.ui-mpc__cats::-webkit-scrollbar{display: none}
.ui-mpc__cat{display: inline-flex;flex: none;align-items: center;padding: 4px 8px;border-radius: 6px;box-shadow: inset 0 0 0 0.5px var(--ui-mpc-line);font-size: 12px;font-weight: 500;line-height: 20px;color: var(--ui-mpc-text);white-space: nowrap;transition: background-color 90ms ease, color 90ms ease}
.ui-mpc__cat:hover{background: var(--ui-mpc-wash)}
.ui-mpc__cat[aria-checked="true"]{background: var(--ui-mpc-fill);color: var(--ui-mpc-ink)}
.ui-mpc__new .ui-mpc__acts--edit{margin: 0}
.ui-mpc__foot{display: flex;align-items: center;gap: 8px;min-height: 44px;padding: 0 8px 0 16px;border-top: 0.5px solid var(--ui-mpc-line)}
.ui-mpc__caption{flex: 1;min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-mpc-muted);white-space: nowrap;font-variant-numeric: tabular-nums}
.ui-mpc__swap{display: grid;min-width: 0}
.ui-mpc__swap-item{grid-area: 1 / 1;min-width: 0;overflow: hidden;text-overflow: ellipsis;animation: ui-mpc-swap-in 320ms ease both}
.ui-mpc__swap-item[data-out]{animation: ui-mpc-swap-out 220ms ease both}
.ui-mpc__forgot{display: flex;min-width: 0}
.ui-mpc__flat{flex: none;white-space: pre}
.ui-mpc__quote{min-width: 0;overflow: hidden;text-overflow: ellipsis}
.ui-mpc__action{display: inline-flex;flex: none;align-items: center;gap: 4px;height: 28px;padding: 0 6px 0 10px;border-radius: 6px;font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-mpc-text);white-space: nowrap;animation: ui-mpc-swap-in 300ms ease both;transition: background-color 90ms ease, color 90ms ease}
.ui-mpc__action .ui-mpc__glyph{color: var(--ui-mpc-icon);transition: transform 220ms var(--ui-mpc-ease), color 90ms ease}
.ui-mpc__action:hover{background: var(--ui-mpc-wash);color: var(--ui-mpc-ink)}
.ui-mpc__action:not(.ui-mpc__action--undo):hover .ui-mpc__glyph{transform: translateX(2px);color: var(--ui-mpc-ink)}
.ui-mpc__action--undo{gap: 6px;padding: 0 10px 0 8px;background: var(--ui-mpc-card);box-shadow: var(--ui-mpc-shadow);color: var(--ui-mpc-strong)}
.ui-mpc__action--undo:hover{background: #fafafa;color: var(--ui-mpc-strong)}
.ui-mpc__source{display: flex}
.ui-mpc__source-name{min-width: 0;overflow: hidden;text-overflow: ellipsis}
.ui-mpc__dot, .ui-mpc__date{flex: none;white-space: pre}
.ui-mpc__text{white-space: pre-line;text-align: start}
.ui-mpc__group, .ui-mpc__empty{overflow-wrap: anywhere}
.ui-mpc__group{text-align: start}
.ui-mpc__action:not(.ui-mpc__action--undo){flex: 0 1 auto;min-width: 0;max-width: 60%}
.ui-mpc__action-label{min-width: 0;overflow: hidden;text-overflow: ellipsis}
.ui-mpc__cat{max-width: 100%;white-space: nowrap}
.ui-mpc__cat-label{min-width: 0;overflow: hidden;text-overflow: ellipsis}
@keyframes ui-mpc-in{from{opacity: 0;transform: scale(0.9)}
}
@keyframes ui-mpc-swap-in{from{opacity: 0;filter: blur(2px)}
}
@keyframes ui-mpc-swap-out{from{opacity: 1}
to{opacity: 0;filter: blur(2px)}
}
@container (max-width: 360px){.ui-mpc__chip-count{display: none}
.ui-mpc__head{padding-left: 14px}
.ui-mpc__filters{padding-left: 14px}
.ui-mpc__foot{padding-left: 14px}
.ui-mpc__note{margin-left: 14px !important}
}
@container (max-width: 320px){.ui-mpc__switch-label{display: none}
.ui-mpc__switch{padding: 0 6px}
.ui-mpc__chip{padding: 4px 8px}
}
@media (pointer: coarse){.ui-mpc__acts{opacity: 1}
.ui-mpc__icon{width: 34px;height: 34px}
.ui-mpc__acts{margin-top: -7px;margin-bottom: -7px}
.ui-mpc__acts--edit{margin-top: 4px;margin-bottom: 0}
.ui-mpc__chip{padding: 6px 12px}
.ui-mpc__cat{padding: 5px 10px}
.ui-mpc__text-btn, .ui-mpc__action{height: 34px}
.ui-mpc__switch, .ui-mpc__add{height: 36px}
.ui-mpc__search, .ui-mpc__input{height: 34px}
.ui-mpc__foot{min-height: 52px}
}
@media (prefers-reduced-motion: reduce){.ui-mpc *, .ui-mpc *::before, .ui-mpc *::after{animation: none !important;transition: none !important}
}
:where([data-reduce="1"]) .ui-mpc *, :where([data-reduce="1"]) .ui-mpc *::before, :where([data-reduce="1"]) .ui-mpc *::after{animation: none !important;transition: none !important}
:where(.dark, [data-theme="dark"]) .ui-mpc{--ui-mpc-card: #1c1c1e;--ui-mpc-ink: rgba(255, 255, 255, 0.9);--ui-mpc-strong: #ffffff;--ui-mpc-text: rgba(255, 255, 255, 0.62);--ui-mpc-muted: rgba(255, 255, 255, 0.46);--ui-mpc-faint: rgba(255, 255, 255, 0.3);--ui-mpc-icon: rgba(255, 255, 255, 0.5);--ui-mpc-line: rgba(255, 255, 255, 0.08);--ui-mpc-wash: rgba(255, 255, 255, 0.04);--ui-mpc-fill: rgba(255, 255, 255, 0.08);--ui-mpc-fill-strong: rgba(255, 255, 255, 0.14);--ui-mpc-accent: #4d8dff;--ui-mpc-focus: rgba(77, 141, 255, 0.5);--ui-mpc-red: #ff8589;--ui-mpc-red-soft: rgba(229, 72, 77, 0.14);--ui-mpc-amber: #f0b93a;--ui-mpc-amber-soft: rgba(232, 162, 12, 0.14);--ui-mpc-solid: rgba(255, 255, 255, 0.9);--ui-mpc-on-solid: #1c1c1e;--ui-mpc-knob: #ffffff;--ui-mpc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4)}
:where(.dark, [data-theme="dark"]) .ui-mpc__action--undo:hover{background: #232326}
:where(.dark, [data-theme="dark"]) .ui-mpc__switch[aria-checked="false"] .ui-mpc__knob{background: rgba(255, 255, 255, 0.55)}
`;

/* Demo: eight memories in three groups; it pauses one, forgets one and undoes it, filters by Projects and back
   to All, then resumes, on a loop until you touch it. */

const MEMORIES: Memory[] = [
  { id: "ts", text: "Prefers TypeScript examples over plain JavaScript", category: "Preferences", source: "From chat", date: "Oct 12" },
  { id: "short", text: "Likes short answers first, details only when asked", category: "Preferences", source: "You added", date: "Oct 2" },
  { id: "inter", text: "Designs with Inter and a 4px spacing grid", category: "Preferences", source: "From Figma", date: "Oct 7" },
  { id: "role", text: "Product designer and front-end developer at a small studio", category: "Work", source: "From chat", date: "Sep 28" },
  { id: "stack", text: "Ships with React, Vite and Tailwind; deploys on Vercel", category: "Work", source: "From chat", date: "Oct 3" },
  { id: "notes", text: "Sends release notes to clients every Friday", category: "Work", source: "From chat", date: "Oct 9" },
  { id: "fintech", text: "Redesigning the onboarding flow for a fintech client, due Oct 24", category: "Projects", source: "From chat", date: "Oct 11" },
  { id: "tokens", text: "Keeps design tokens in one tokens.json shared with the code", category: "Projects", source: "From chat", date: "Oct 5" },
];

const DEMO_CSS = `.mp-demo{grid-template-columns:min(380px,100%);place-content:start center;width:100%;height:560px;display:grid}
@media (width<=760px){.mp-demo{height:auto}.mp-demo .ui-mp{--ui-mp-max:260px!important}}
.mp-demo:has(.ui-mpc){grid-template-columns:min(400px,100%);height:590px}
@media (width<=760px){.mp-demo:has(.ui-mpc){height:auto}}`;

function DemoBody() {
  const rootRef = useRef<HTMLDivElement>(null);
  const stopped = useRef(false);
  useEffect(() => {
    const click = (selector: string) => () => rootRef.current?.querySelector<HTMLElement>(selector)?.click();
    const act = (id: string, what: string) => click(`[data-memory="${id}"] [data-act="${what}"]`);
    const chip = (n: number) => click(`.ui-mpc__chip:nth-child(${n})`);
    const steps: [number, () => void][] = [
      [700, act("short", "pause")],
      [2700, act("ts", "forget")],
      [2600, click(".ui-mpc__action--undo")],
      [2200, chip(4)],
      [2400, chip(1)],
      [1800, act("short", "pause")],
    ];
    let i = 0;
    let timer = 0;
    const next = () => {
      if (stopped.current) return;
      if (i >= steps.length) {
        i = 0;
        steps[0][0] = 1800;
      }
      timer = window.setTimeout(() => {
        if (stopped.current) return;
        steps[i][1]();
        i++;
        next();
      }, steps[i][0]);
    };
    next();
    return () => window.clearTimeout(timer);
  }, []);
  // Any touch hands the panel to the visitor.
  const stop = () => {
    stopped.current = true;
  };
  return (
    <div ref={rootRef} className="mp-demo" onPointerEnter={stop} onPointerDownCapture={stop} onKeyDownCapture={stop} onFocusCapture={stop}>
      <style href="mp-demo-t1" precedence="default">{DEMO_CSS}</style>
      <MemoryPanel memories={MEMORIES} maxHeight={330} />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .mp-demo .ui-mpc{--ui-mpc-max:300px!important}@media (width<=760px){.stage .mp-demo .ui-mpc{--ui-mpc-max:260px!important}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-memory-panel" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
