// Memory panel: what the assistant remembers about you, grouped by category. A master switch turns memory off,
// filters narrow the list, and each memory can be edited in place, paused or forgotten (with Undo on the tray).
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-memory-panel { width: min(560px, 100%); box-sizing: border-box; border-radius: 18px; border: 1px solid var(--line); background: var(--surface); color: var(--ink);
  font: 14px/1.5 var(--font); position: relative; overflow: hidden; }
.yr-memory-panel__head { display: flex; align-items: center; gap: 12px; padding: 16px 18px 12px; }
.yr-memory-panel__head div { flex: 1; }
.yr-memory-panel__head h3 { margin: 0; font-size: 16px; }
.yr-memory-panel__head p { margin: 0; font-size: 12.5px; color: var(--ink-faint); }
.yr-memory-panel__switch { width: 42px; height: 24px; border-radius: 99px; border: 0; background: var(--track); position: relative; cursor: pointer; flex: none; transition: background 240ms; }
.yr-memory-panel__switch::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: white;
  box-shadow: 0 1px 3px rgba(0,0,0,.3); transition: transform 360ms cubic-bezier(.34,1.56,.64,1); }
.yr-memory-panel__switch[aria-checked="true"] { background: var(--accent); }
.yr-memory-panel__switch[aria-checked="true"]::after { transform: translateX(18px); }
.yr-memory-panel__filters { position: relative; display: flex; gap: 2px; margin: 0 18px; padding: 3px; border-radius: 11px; background: var(--track); overflow-x: auto; }
.yr-memory-panel__pill { position: absolute; top: 3px; bottom: 3px; left: 0; border-radius: 8px; background: var(--surface); box-shadow: 0 1px 3px rgba(0,0,0,.18);
  transition: transform 380ms cubic-bezier(.34,1.56,.64,1), width 380ms cubic-bezier(.34,1.56,.64,1); }
.yr-memory-panel__filter { position: relative; flex: 1; white-space: nowrap; height: 30px; padding: 0 10px; border: 0; border-radius: 8px; background: none; color: var(--ink-dim);
  font: 500 12.5px var(--font); cursor: pointer; }
.yr-memory-panel__filter[aria-selected="true"] { color: var(--ink); }
.yr-memory-panel__filter b { font-weight: 500; color: var(--ink-faint); margin-left: 4px; font-variant-numeric: tabular-nums; }
.yr-memory-panel__body { padding: 8px 18px 18px; max-height: 470px; overflow-y: auto; transition: opacity 300ms, filter 300ms, padding 300ms cubic-bezier(.22,1,.36,1); }
.yr-memory-panel[data-off] .yr-memory-panel__body { opacity: .35; filter: grayscale(1); }
.yr-memory-panel[data-toast] .yr-memory-panel__body { padding-bottom: 60px; }
.yr-memory-panel__off { margin: 10px 18px 0; padding: 10px 12px; border-radius: 10px; font-size: 13px; color: var(--ink-dim); background: color-mix(in srgb, var(--warn) 12%, transparent);
  animation: yr-memory-panel-in 360ms cubic-bezier(.22,1,.36,1) both; }
.yr-memory-panel__group { margin-top: 10px; }
.yr-memory-panel__group h4 { margin: 6px 0 4px; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-faint); font-weight: 600; }
.yr-memory-panel__row { display: grid; grid-template-rows: 1fr; transition: grid-template-rows 320ms cubic-bezier(.22,1,.36,1), opacity 220ms;
  animation: yr-memory-panel-in 420ms cubic-bezier(.22,1,.36,1) both; animation-delay: calc(var(--i) * 45ms); }
.yr-memory-panel__row[data-leaving] { grid-template-rows: 0fr; opacity: 0; }
.yr-memory-panel__row > div { overflow: hidden; }
.yr-memory-panel__item { display: flex; align-items: flex-start; gap: 8px; padding: 8px 8px 8px 10px; border-radius: 10px; transition: background 150ms; }
.yr-memory-panel__item:hover, .yr-memory-panel__item:focus-within { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-memory-panel__text { flex: 1; min-width: 0; padding-top: 3px; transition: opacity 200ms; }
.yr-memory-panel__item[data-paused] .yr-memory-panel__text { opacity: .5; }
.yr-memory-panel__tag { display: inline-block; margin-left: 6px; font-size: 11px; padding: 0 6px; border-radius: 99px; color: var(--warn); background: color-mix(in srgb, var(--warn) 14%, transparent);
  animation: yr-memory-panel-pop 300ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-memory-panel__edit { width: 100%; box-sizing: border-box; font: inherit; color: var(--ink); background: var(--surface); border: 1px solid var(--accent); border-radius: 8px; padding: 3px 8px;
  outline: none; box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); resize: none; }
.yr-memory-panel__acts { display: flex; gap: 2px; opacity: 0; transition: opacity 160ms; }
.yr-memory-panel__item:hover .yr-memory-panel__acts, .yr-memory-panel__item:focus-within .yr-memory-panel__acts, .yr-memory-panel__item[data-editing] .yr-memory-panel__acts { opacity: 1; }
.yr-memory-panel__icon { width: 28px; height: 28px; display: grid; place-items: center; border: 0; border-radius: 8px; background: none; color: var(--ink-dim); cursor: pointer;
  transition: background 140ms, color 140ms, transform 200ms cubic-bezier(.34,1.56,.64,1); }
.yr-memory-panel__icon:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
.yr-memory-panel__icon:active { transform: scale(.88); }
.yr-memory-panel__icon--danger:hover { color: var(--danger); background: color-mix(in srgb, var(--danger) 12%, transparent); }
.yr-memory-panel__icon svg { width: 15px; height: 15px; }
.yr-memory-panel__none { text-align: center; padding: 24px 0 8px; color: var(--ink-faint); font-size: 13px; }
.yr-memory-panel__toast { position: absolute; left: 50%; bottom: 14px; display: flex; align-items: center; gap: 12px; padding: 8px 8px 8px 14px; border-radius: 12px; font-size: 13px;
  background: var(--ink); color: var(--surface); box-shadow: 0 14px 30px -12px rgba(0,0,0,.5); white-space: nowrap; animation: yr-memory-panel-toast 380ms cubic-bezier(.34,1.56,.64,1) both; transform: translateX(-50%);
  overflow: hidden; }
.yr-memory-panel__clock { position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; background: color-mix(in srgb, var(--surface) 55%, transparent); transform-origin: left;
  animation: yr-memory-panel-clock 5s linear both; }
@keyframes yr-memory-panel-clock { to { transform: scaleX(0); } }
.yr-memory-panel__toast button { border: 0; border-radius: 8px; padding: 4px 10px; font: 600 12.5px var(--font); cursor: pointer; color: var(--surface);
  background: color-mix(in srgb, var(--surface) 18%, transparent); }
.yr-memory-panel button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@keyframes yr-memory-panel-in { from { opacity: 0; transform: translateY(6px); } }
@keyframes yr-memory-panel-pop { from { opacity: 0; transform: scale(.6); } }
@keyframes yr-memory-panel-toast { from { opacity: 0; transform: translate(-50%, 16px) scale(.95); } }
.yr-memory-panel[data-still] *, .yr-memory-panel[data-still] *::after { animation: none !important; transition: none !important; }
`;

export type Memory = { id: string; category: string; text: string; paused?: boolean };

export type MemoryPanelProps = {
  memories: Memory[];
  categories: string[];
  onChange?: (memories: Memory[], enabled: boolean) => void;
  /** Play a short tour (filter, pause, forget, undo) until the first click or key press */
  autoplay?: boolean;
};

const Svg = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const PATH = {
  edit: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  pause: "M9 5v14M15 5v14",
  play: "M7 5l12 7-12 7z",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  save: "M5 12l5 5 9-10",
};

export function MemoryPanel({ memories, categories, onChange, autoplay }: MemoryPanelProps) {
  useCss("memory-panel", CSS);
  const reduced = useReducedMotion();
  const [items, setItems] = useState(memories);
  const [on, setOn] = useState(true);
  const [filter, setFilter] = useState("All");
  const [editing, setEditing] = useState<{ id: string; draft: string } | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ item: Memory; at: number } | null>(null);
  const [pill, setPill] = useState({ x: 0, w: 0 });
  const bar = useRef<HTMLDivElement>(null);
  const tabs = ["All", ...categories];
  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState(false);

  useEffect(() => { onChange?.(items, on); }, [items, on]);

  // Slide the pill under the chosen filter.
  useLayoutEffect(() => {
    const el = bar.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el) setPill({ x: el.offsetLeft, w: el.offsetWidth });
  }, [filter]);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);

  const update = (id: string, patch: Partial<Memory>) => setItems((all) => all.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const save = () => {
    if (editing?.draft.trim()) update(editing.id, { text: editing.draft.trim() });
    setEditing(null);
  };
  const forget = (m: Memory) => {
    const at = items.findIndex((x) => x.id === m.id);
    setLeaving(m.id);
    setTimeout(() => {
      setItems((all) => all.filter((x) => x.id !== m.id));
      setUndo({ item: m, at });
      setLeaving(null);
    }, reduced ? 0 : 320);
  };
  const restore = () => {
    if (!undo) return;
    setItems((all) => [...all.slice(0, undo.at), undo.item, ...all.slice(undo.at)]);
    setUndo(null);
  };

  // The tour: show one category, pause a memory, back to all, forget one, undo it, resume. Stops for good once you take over.
  useEffect(() => {
    if (!autoplay || touched || reduced || editing) return;
    const first = items.find((m) => m.category === categories[0]);
    const last = items[items.length - 1];
    const acts = [
      () => setFilter(categories[0]),
      () => first && update(first.id, { paused: !first.paused }),
      () => setFilter("All"),
      () => last && forget(last),
      () => restore(),
      () => first && update(first.id, { paused: !first.paused }),
    ];
    const t = setTimeout(() => { acts[step % acts.length](); setStep(step + 1); }, step % acts.length === 4 ? 1400 : 1900);
    return () => clearTimeout(t);
  }, [autoplay, touched, reduced, editing, step, undo]);

  const tabKeys = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const next = tabs[(tabs.indexOf(filter) + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
    setFilter(next);
    bar.current?.querySelectorAll<HTMLElement>("[role=tab]")[tabs.indexOf(next)]?.focus();
  };

  const groups = categories.filter((c) => filter === "All" || filter === c).map((c) => [c, items.filter((m) => m.category === c)] as const).filter(([, l]) => l.length);
  let n = 0;

  return (
    <section className="yr-memory-panel" aria-label="Memory" data-off={on ? undefined : ""} data-toast={undo ? "" : undefined} data-still={reduced ? "" : undefined}
      onPointerDownCapture={() => setTouched(true)} onKeyDownCapture={() => setTouched(true)}>
      <div className="yr-memory-panel__head">
        <div><h3>Memory</h3><p>{items.length} things Atlas remembers about you</p></div>
        <button className="yr-memory-panel__switch" role="switch" aria-checked={on} aria-label="Use memory" onClick={() => setOn(!on)} />
      </div>
      <div className="yr-memory-panel__filters" role="tablist" aria-label="Categories" ref={bar} onKeyDown={tabKeys}>
        <span className="yr-memory-panel__pill" aria-hidden="true" style={{ width: pill.w, transform: `translateX(${pill.x}px)` }} />
        {tabs.map((t) => (
          <button key={t} role="tab" className="yr-memory-panel__filter" aria-selected={filter === t} tabIndex={filter === t ? 0 : -1} onClick={() => setFilter(t)}>
            {t}<b>{t === "All" ? items.length : items.filter((m) => m.category === t).length}</b>
          </button>
        ))}
      </div>
      {!on && <div className="yr-memory-panel__off" role="status">Memory is off. Atlas will not save new memories or use these in chats.</div>}
      <div className="yr-memory-panel__body" role="tabpanel" inert={!on} key={filter}>
        {groups.map(([cat, list]) => (
          <div key={cat} className="yr-memory-panel__group">
            <h4>{cat}</h4>
            {list.map((m) => {
              const isEditing = editing?.id === m.id;
              return (
                <div key={m.id} className="yr-memory-panel__row" style={{ "--i": n++ } as React.CSSProperties} data-leaving={leaving === m.id ? "" : undefined}>
                  <div>
                    <div className="yr-memory-panel__item" data-paused={m.paused ? "" : undefined} data-editing={isEditing ? "" : undefined}>
                      <div className="yr-memory-panel__text">
                        {isEditing ? (
                          <textarea className="yr-memory-panel__edit" rows={2} autoFocus aria-label="Edit memory" value={editing.draft}
                            onChange={(e) => setEditing({ id: m.id, draft: e.target.value })}
                            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); save(); } if (e.key === "Escape") setEditing(null); }} />
                        ) : (
                          <span onDoubleClick={() => setEditing({ id: m.id, draft: m.text })}>{m.text}{m.paused && <span className="yr-memory-panel__tag">Paused</span>}</span>
                        )}
                      </div>
                      <div className="yr-memory-panel__acts">
                        {isEditing ? (
                          <button className="yr-memory-panel__icon" aria-label="Save memory" onClick={save}><Svg d={PATH.save} /></button>
                        ) : (
                          <>
                            <button className="yr-memory-panel__icon" aria-label="Edit memory" onClick={() => setEditing({ id: m.id, draft: m.text })}><Svg d={PATH.edit} /></button>
                            <button className="yr-memory-panel__icon" aria-label={m.paused ? "Resume memory" : "Pause memory"} aria-pressed={!!m.paused}
                              onClick={() => update(m.id, { paused: !m.paused })}><Svg d={m.paused ? PATH.play : PATH.pause} /></button>
                            <button className="yr-memory-panel__icon yr-memory-panel__icon--danger" aria-label="Forget memory" onClick={() => forget(m)}><Svg d={PATH.trash} /></button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        {!groups.length && <div className="yr-memory-panel__none">Nothing remembered here yet.</div>}
      </div>
      {undo && (
        <div className="yr-memory-panel__toast" role="status">
          Memory forgotten<button onClick={restore}>Undo</button>
          <span className="yr-memory-panel__clock" key={undo.at + undo.item.id} aria-hidden="true" />
        </div>
      )}
    </section>
  );
}

const MEMORIES: Memory[] = [
  { id: "1", category: "Work", text: "Leads the design systems team at Northwind." },
  { id: "2", category: "Work", text: "Ships releases on Tuesdays and avoids Friday deploys." },
  { id: "3", category: "Work", text: "Writes specs in plain English, no slide decks." },
  { id: "4", category: "Preferences", text: "Prefers short answers with the key point first." },
  { id: "5", category: "Preferences", text: "Uses metric units and 24-hour time.", paused: true },
  { id: "6", category: "Personal", text: "Training for a half marathon in April." },
  { id: "7", category: "Personal", text: "Vegetarian, allergic to peanuts." },
];

export function Demo() {
  return <MemoryPanel memories={MEMORIES} categories={["Work", "Preferences", "Personal"]} autoplay />;
}
