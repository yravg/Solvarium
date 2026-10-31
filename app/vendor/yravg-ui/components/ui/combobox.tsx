// Combobox: pick one or many from a searchable, grouped list, with chips, highlighted matches and create-on-the-fly.
import { useId, useMemo, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-combobox { position: relative; width: 100%; max-width: 420px; font-family: var(--font); color: var(--ink); }
.yr-combobox__label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
.yr-combobox__field { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 44px; padding: 6px 8px;
  border: 1px solid var(--line-strong); border-radius: 12px; background: var(--surface); cursor: text;
  transition: border-color 160ms ease, box-shadow 220ms cubic-bezier(.22,1,.36,1); }
.yr-combobox[data-open] .yr-combobox__field, .yr-combobox__field:focus-within { border-color: var(--accent);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 18%, transparent); }
.yr-combobox__chip { display: inline-flex; align-items: center; gap: 6px; padding: 3px 4px 3px 3px; border-radius: 99px; font-size: 13px;
  background: color-mix(in srgb, var(--ink) 7%, transparent); animation: yr-combobox-pop 320ms cubic-bezier(.34,1.56,.64,1); }
.yr-combobox__chip[data-armed] { background: color-mix(in srgb, var(--danger) 18%, transparent); }
.yr-combobox__x { display: grid; place-items: center; width: 18px; height: 18px; border: 0; border-radius: 99px; padding: 0;
  background: transparent; color: var(--ink-dim); cursor: pointer; }
.yr-combobox__x:hover { background: color-mix(in srgb, var(--ink) 12%, transparent); color: var(--ink); }
.yr-combobox__avatar { display: grid; place-items: center; width: 20px; height: 20px; flex: none; border-radius: 99px; font-size: 10px;
  font-weight: 700; color: #fff; }
.yr-combobox__input { flex: 1; min-width: 90px; border: 0; outline: 0; background: transparent; color: var(--ink); font: inherit; font-size: 14px; padding: 4px; }
.yr-combobox__input::placeholder { color: var(--ink-faint); }
.yr-combobox__list { position: absolute; left: 0; right: 0; top: calc(100% + 6px); z-index: 10; max-height: 280px; overflow: auto; margin: 0; padding: 6px;
  list-style: none; border: 1px solid var(--line); border-radius: 14px; background: var(--surface);
  box-shadow: 0 24px 48px -20px rgba(0,0,0,.45); transform-origin: top center; animation: yr-combobox-in 260ms cubic-bezier(.22,1,.36,1); }
.yr-combobox__group { padding: 8px 10px 4px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-faint); }
.yr-combobox__opt { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 9px; font-size: 14px; cursor: pointer;
  animation: yr-combobox-rise 300ms cubic-bezier(.22,1,.36,1) both; animation-delay: calc(var(--i) * 18ms); }
.yr-combobox__opt[data-active] { background: color-mix(in srgb, var(--accent) 14%, transparent); }
.yr-combobox__opt small { color: var(--ink-faint); font-size: 12px; margin-left: auto; }
.yr-combobox__opt mark { background: color-mix(in srgb, var(--accent) 28%, transparent); color: inherit; border-radius: 3px; }
.yr-combobox__check { width: 16px; height: 16px; flex: none; color: var(--accent); opacity: 0; transform: scale(.4);
  transition: opacity 160ms ease, transform 260ms cubic-bezier(.34,1.56,.64,1); }
.yr-combobox__opt[aria-selected="true"] .yr-combobox__check { opacity: 1; transform: none; }
.yr-combobox__plus { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 99px; border: 1px dashed var(--line-strong); color: var(--ink-dim); }
.yr-combobox__empty { padding: 14px 10px; font-size: 13px; color: var(--ink-faint); }
.yr-combobox--reduced * { animation: none !important; transition: none !important; }
@keyframes yr-combobox-in { from { opacity: 0; transform: translateY(-6px) scale(.97); } }
@keyframes yr-combobox-rise { from { opacity: 0; transform: translateY(4px); } }
@keyframes yr-combobox-pop { from { opacity: 0; transform: scale(.6); } }
`;

export type ComboOption = { id: string; label: string; group: string; hint?: string; color?: string };

export type ComboboxProps = {
  label: string;
  options: ComboOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  /** Allow several picks; one pick closes the list */
  multiple?: boolean;
  /** Called with the typed text when nothing matches exactly; returns the new option */
  onCreate?: (text: string) => ComboOption;
  placeholder?: string;
};

const initials = (s: string) => s.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

function Highlight({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return <>{text.slice(0, at)}<mark>{text.slice(at, at + query.length)}</mark>{text.slice(at + query.length)}</>;
}

export function Combobox({ label, options, value, onChange, multiple = true, onCreate, placeholder = "Search" }: ComboboxProps) {
  useCss("combobox", CSS);
  const reduced = useReducedMotion();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [armed, setArmed] = useState(false);

  const q = query.trim();
  const shown = useMemo(() => options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())), [options, q]);
  const canCreate = !!onCreate && q !== "" && !options.some((o) => o.label.toLowerCase() === q.toLowerCase());
  const count = shown.length + (canCreate ? 1 : 0);
  const byId = (i: string) => options.find((o) => o.id === i);

  const toggle = (o: ComboOption) => {
    const on = value.includes(o.id);
    onChange(multiple ? (on ? value.filter((v) => v !== o.id) : [...value, o.id]) : on ? [] : [o.id]);
    setQuery("");
    setActive(0);
    if (!multiple) setOpen(false);
  };
  const pick = (i: number) => {
    if (i < shown.length) toggle(shown[i]);
    else if (canCreate && onCreate) toggle(onCreate(q));
  };

  const key = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (count) setActive((a) => (a + (e.key === "ArrowDown" ? 1 : count - 1)) % count);
    } else if (e.key === "Enter" && open && count) {
      e.preventDefault();
      pick(active);
    } else if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "Backspace" && query === "" && value.length) {
      // first Backspace marks the last chip, second removes it, so a stray key never drops a pick
      if (armed) { onChange(value.slice(0, -1)); setArmed(false); } else setArmed(true);
      return;
    } else if (e.key === "Home" || e.key === "End") {
      if (open && count) { e.preventDefault(); setActive(e.key === "Home" ? 0 : count - 1); }
    }
    setArmed(false);
  };

  let row = 0;
  const groups = [...new Set(shown.map((o) => o.group))];

  return (
    <div className={cx("yr-combobox", reduced && "yr-combobox--reduced")} data-open={open || undefined}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false); }}>
      <label className="yr-combobox__label" htmlFor={`${id}-in`}>{label}</label>
      <div className="yr-combobox__field" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); input.current?.focus(); setOpen(true); } }}>
        {value.map((v, i) => {
          const o = byId(v);
          if (!o) return null;
          return (
            <span key={v} className="yr-combobox__chip" data-armed={armed && i === value.length - 1 ? "" : undefined}>
              <span className="yr-combobox__avatar" style={{ background: o.color ?? "var(--ink-faint)" }} aria-hidden="true">{initials(o.label)}</span>
              {o.label}
              <button type="button" className="yr-combobox__x" aria-label={`Remove ${o.label}`} onClick={() => toggle(o)}>
                <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              </button>
            </span>
          );
        })}
        <input ref={input} id={`${id}-in`} className="yr-combobox__input" role="combobox" aria-expanded={open} aria-controls={`${id}-list`}
          aria-autocomplete="list" aria-activedescendant={open && count ? `${id}-o${active}` : undefined}
          value={query} placeholder={value.length ? "" : placeholder}
          onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={key} />
      </div>
      {open && (
        <ul id={`${id}-list`} className="yr-combobox__list" role="listbox" aria-multiselectable={multiple} aria-label={label}
          onMouseDown={(e) => e.preventDefault()}>
          {groups.map((g) => (
            <li key={g} role="presentation">
              <div className="yr-combobox__group" aria-hidden="true">{g}</div>
              <ul role="group" aria-label={g} style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {shown.filter((o) => o.group === g).map((o) => {
                  const i = row++;
                  return (
                    <li key={o.id} id={`${id}-o${i}`} role="option" aria-selected={value.includes(o.id)} className="yr-combobox__opt"
                      data-active={i === active ? "" : undefined} style={{ ["--i" as string]: i }}
                      onMouseMove={() => setActive(i)} onClick={() => pick(i)}>
                      <span className="yr-combobox__avatar" style={{ background: o.color ?? "var(--ink-faint)" }} aria-hidden="true">{initials(o.label)}</span>
                      <span><Highlight text={o.label} query={q} /></span>
                      {o.hint && <small>{o.hint}</small>}
                      <svg className="yr-combobox__check" viewBox="0 0 16 16" aria-hidden="true" style={o.hint ? { marginLeft: 0 } : { marginLeft: "auto" }}>
                        <path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
          {canCreate && (
            <li id={`${id}-o${shown.length}`} role="option" aria-selected={false} className="yr-combobox__opt"
              data-active={active === shown.length ? "" : undefined} style={{ ["--i" as string]: shown.length }}
              onMouseMove={() => setActive(shown.length)} onClick={() => pick(shown.length)}>
              <span className="yr-combobox__plus" aria-hidden="true">+</span>
              <span>Create "{q}"</span>
            </li>
          )}
          {count === 0 && <li className="yr-combobox__empty" role="presentation">No matches</li>}
        </ul>
      )}
    </div>
  );
}

const PEOPLE: ComboOption[] = [
  { id: "p1", label: "Mara Lindqvist", group: "Design", hint: "Lead", color: "#7c5cff" },
  { id: "p2", label: "Theo Okafor", group: "Design", hint: "Product", color: "#e0679a" },
  { id: "p3", label: "Ines Duarte", group: "Engineering", hint: "Frontend", color: "#2f9e8f" },
  { id: "p4", label: "Kenji Moriyama", group: "Engineering", hint: "Platform", color: "#d98a2b" },
  { id: "p5", label: "Lena Hart", group: "Engineering", hint: "Mobile", color: "#3b82f6" },
  { id: "p6", label: "Rafael Costa", group: "Operations", hint: "Support", color: "#8b6b4a" },
  { id: "p7", label: "Amira Haddad", group: "Operations", hint: "Finance", color: "#c2410c" },
];

export function Demo() {
  const [options, setOptions] = useState(PEOPLE);
  const [value, setValue] = useState(["p1", "p3"]);
  return (
    <div style={{ width: 400, minHeight: 380, padding: 8 }}>
      <Combobox label="Reviewers" options={options} value={value} onChange={setValue} placeholder="Add people or teams"
        onCreate={(text) => {
          const o = { id: `n${Date.now()}`, label: text, group: "New", color: "#64748b" };
          setOptions((all) => [...all, o]);
          return o;
        }} />
      <p style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 10 }}>Type to filter, arrows to move, Enter to pick, Backspace twice to remove the last chip.</p>
    </div>
  );
}
