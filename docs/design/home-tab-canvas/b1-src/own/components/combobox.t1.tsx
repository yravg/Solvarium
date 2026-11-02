// Combobox, template 1: affectUI's Combobox (clean style), ported one to one.
// A search field that picks one or many values from a grouped list: chips grow in and out, extra chips fold
// into a rolling +N, Backspace twice removes the last one, and an unknown name can be created.
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from "react";
import { useReducedMotion } from "../_shared";

export type ComboboxOption = {
  value: string;
  label: string;
  hint?: string;
  avatar?: boolean | string;
  color?: string;
  icon?: ReactNode;
  group?: string;
  keywords?: string;
};
export type ComboboxProps = {
  options: ComboboxOption[];
  multiple?: boolean;
  value?: string[];
  defaultValue?: string[];
  onChange?: (value: string[], options: ComboboxOption[]) => void;
  placeholder?: string;
  creatable?: boolean;
  onCreate?: (text: string) => ComboboxOption | void;
  createLabel?: (text: string) => string;
  maxVisibleTags?: number;
  label?: string;
  defaultOpen?: boolean;
  emptyText?: string;
  className?: string;
};

type Tag = { value: string; leaving?: boolean };
type RowEvents = { hover(value: string): void; choose(option: ComboboxOption): void };

const CREATE = "\0create"; // list key of the "Create …" row
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const initials = (name: string) => {
  const letters = name
    .trim()
    .split(/\s+/)
    .map((w) => w.match(/[\p{L}\p{N}]/u)?.[0] ?? "")
    .filter(Boolean);
  return ((letters[0] ?? "") + (letters.length > 1 ? letters[letters.length - 1] : "")).toUpperCase();
};
const str = (v: unknown) => (v == null ? "" : String(v));
/** Lowercase without accents, so "elif" finds "Elif" and "jose" finds "José". */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function Highlight({ text, query }: { text: string; query: string }) {
  const hay = fold(text);
  const needle = fold(query);
  // Only mark when folding kept the length, so the indexes still line up.
  const at = needle && hay.length === text.length ? hay.indexOf(needle) : -1;
  return at < 0 ? (
    <>{text}</>
  ) : (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + needle.length)}</mark>
      {text.slice(at + needle.length)}
    </>
  );
}

const MORE_SPACE = 72; // room kept for the typing caret next to the chips

function OptionVisual({ option }: { option: ComboboxOption }) {
  const [broken, setBroken] = useState(false);
  return option.icon ? (
    <span className="ui-cbxc__icon">{option.icon}</span>
  ) : typeof option.avatar == "string" && !broken ? (
    <img className="ui-cbxc__avatar" src={option.avatar} alt="" onError={() => setBroken(true)} />
  ) : option.avatar ? (
    <span className="ui-cbxc__avatar" aria-hidden="true">{initials(option.label)}</span>
  ) : option.color ? (
    <span className="ui-cbxc__dot" style={{ background: option.color }} aria-hidden="true" />
  ) : null;
}

const Glyph = ({ d, className }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={["ui-cbxc__glyph", className].filter(Boolean).join(" ")} aria-hidden="true">
    <path d={d} />
  </svg>
);
const PATHS = { close: "M7 7l10 10M17 7 7 17", check: "M5.5 12.5l4 4L18.5 8", chevron: "M8 10l4 4 4-4", plus: "M12 6v12M6 12h12" };

function Chip({ animate, leaving, armed, plain, children }: { animate: boolean; leaving?: boolean; armed: boolean; plain: boolean; children: ReactNode }) {
  const ref = useRef<HTMLLIElement>(null);
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const li = ref.current;
    if (!animate || !li || reduced) return;
    li.animate(
      [
        { gridTemplateColumns: "0fr", marginRight: "0px" },
        { gridTemplateColumns: "1fr", marginRight: "4px" },
      ],
      { duration: 260, easing: EASE },
    );
    li.firstElementChild?.animate(
      [
        { opacity: 0, transform: "scale(0.6)" },
        { opacity: 1, transform: "scale(1.05)", offset: 0.6 },
        { opacity: 1, transform: "none" },
      ],
      { duration: 340, easing: EASE },
    );
  }, []);
  return (
    <li ref={ref} className="ui-cbxc__chip" data-leaving={leaving || undefined} data-armed={armed || undefined} data-plain={plain || undefined}>
      {children}
    </li>
  );
}

const OptionRow = memo(function OptionRow({
  option,
  id,
  on,
  active,
  query,
  events,
}: {
  option: ComboboxOption;
  id: string;
  on: boolean;
  active: boolean;
  query: string;
  events: RefObject<RowEvents>;
}) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={on}
      data-active={active || undefined}
      className="ui-cbxc__option"
      onMouseDown={(e) => e.preventDefault()}
      onMouseMove={() => events.current.hover(option.value)}
      onClick={() => events.current.choose(option)}
    >
      <OptionVisual option={option} />
      <span className="ui-cbxc__text">
        <span className="ui-cbxc__name" dir="auto" title={option.label}>
          <Highlight text={option.label} query={query} />
        </span>
        {option.hint && (
          <span className="ui-cbxc__hint" dir="auto" title={option.hint}>
            <Highlight text={option.hint} query={query} />
          </span>
        )}
      </span>
      <Glyph d={PATHS.check} className="ui-cbxc__check" />
    </div>
  );
});

export function Combobox({
  options,
  multiple = true,
  value,
  defaultValue,
  onChange,
  placeholder = "Search…",
  creatable = false,
  onCreate,
  createLabel = (text) => `Create “${text}”`,
  maxVisibleTags,
  label,
  defaultOpen = false,
  emptyText = "No results",
  className,
}: ComboboxProps) {
  const id = "ui-cbxc" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [ownValue, setOwnValue] = useState<string[]>(defaultValue ?? []);
  const selected = [...new Set(value ?? ownValue)];
  const selectedSet = new Set(selected);
  const tagLimit = typeof maxVisibleTags == "number" && Number.isFinite(maxVisibleTags) ? Math.max(0, maxVisibleTags) : undefined;
  const [created, setCreated] = useState<ComboboxOption[]>([]);
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState("");
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [pillOn, setPillOn] = useState(true);
  const [armed, setArmed] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listInnerRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const scrollToActive = useRef(false);

  // Clean options: string values, no duplicates, labels fall back to the value.
  const clean = useMemo(() => {
    const seen = new Set<string>();
    const out: ComboboxOption[] = [];
    for (const o of options ?? []) {
      if (!o || o.value == null) continue;
      const v = String(o.value);
      if (seen.has(v)) continue;
      seen.add(v);
      out.push({ ...o, value: v, label: str(o.label) || v, hint: o.hint == null ? undefined : str(o.hint) });
    }
    return out;
  }, [options]);
  const all = useMemo(() => {
    const known = new Set(clean.map((o) => o.value));
    return [...clean, ...created.filter((o) => !known.has(o.value))];
  }, [clean, created]);
  const search = useMemo(() => new Map(all.map((o) => [o.value, { label: fold(o.label), hay: fold(`${o.label} ${o.hint ?? ""} ${str(o.keywords)}`) }])), [all]);
  const byValue = useMemo(() => new Map(all.map((o) => [o.value, o])), [all]);
  const optionOf = (v: string): ComboboxOption => byValue.get(v) ?? { value: v, label: v };
  const text = query.trim();
  const needle = fold(text);
  const groups = useMemo(() => {
    const list: { name: string; options: ComboboxOption[] }[] = [];
    const byName = new Map<string, { name: string; options: ComboboxOption[] }>();
    for (const o of all) {
      if (needle && !search.get(o.value)!.hay.includes(needle)) continue;
      const name = str(o.group);
      let group = byName.get(name);
      if (!group) {
        group = { name, options: [] };
        byName.set(name, group);
        list.push(group);
      }
      group.options.push(o);
    }
    return list;
  }, [all, search, needle]);
  const canCreate = creatable && !!text && !all.some((o) => search.get(o.value)!.label === needle);
  const keys = [...groups.flatMap((g) => g.options.map((o) => o.value)), ...(canCreate ? [CREATE] : [])];
  const keyIndex = new Map(keys.map((k, i) => [k, i]));
  const active = activeKey !== null && keyIndex.has(activeKey) ? activeKey : keys[0];
  const optionId = (k: string) => `${id}-o${keyIndex.get(k)}`;

  // Chips stay a moment after removal so they can fold away.
  const [tags, setTags] = useState<Tag[]>(() => selected.map((v) => ({ value: v })));
  const tagsRef = useRef(tags);
  tagsRef.current = tags;
  const leaveTimers = useRef(new Map<string, number>());
  const mounted = useRef(false);
  const selectedKey = selected.join("\u0001");
  useEffect(() => {
    let changed = false;
    const next = tagsRef.current.map((t) => {
      const on = selectedSet.has(t.value);
      if (on && t.leaving) {
        changed = true;
        window.clearTimeout(leaveTimers.current.get(t.value));
        leaveTimers.current.delete(t.value);
        return { value: t.value };
      }
      if (!on && !t.leaving) {
        changed = true;
        leaveTimers.current.set(
          t.value,
          window.setTimeout(() => {
            leaveTimers.current.delete(t.value);
            setTags((list) => list.filter((x) => !(x.value === t.value && x.leaving)));
          }, 420),
        );
        return { value: t.value, leaving: true };
      }
      return t;
    });
    for (const v of selected) {
      if (!next.some((t) => t.value === v)) {
        next.push({ value: v });
        changed = true;
      }
    }
    if (changed) setTags(next);
  }, [selectedKey]);
  useEffect(() => {
    mounted.current = true;
    const timers = leaveTimers.current;
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  // How many chips fit on one line next to the input; the rest fold into +N.
  const measureRef = useRef<HTMLUListElement>(null);
  const [fit, setFit] = useState(Infinity);
  const tagKey = tags
    .filter((t) => !t.leaving)
    .map((t) => t.value)
    .join("|");
  useLayoutEffect(() => {
    const inner = innerRef.current;
    const measure = measureRef.current;
    if (!inner || !measure) return;
    const count = () => {
      const widths = [...measure.children].map((el) => (el as HTMLElement).offsetWidth + 4);
      const more = widths.pop() ?? 0;
      const cs = getComputedStyle(inner);
      const room = inner.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - MORE_SPACE;
      let used = 0;
      let n = 0;
      for (; n < widths.length; n++) {
        const tail = n + 1 < widths.length ? more : 0;
        if (used + widths[n] + tail > room) break;
        used += widths[n];
      }
      setFit(n);
    };
    count();
    const ro = new ResizeObserver(count);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [tagKey]);
  const limit = Math.min(tagLimit ?? Infinity, fit);
  let shownCount = 0;
  const visibleTags = tags.filter((t) => (t.leaving ? shownCount < limit : shownCount++ < limit));
  const hidden = Math.max(0, tags.filter((t) => !t.leaving).length - limit);
  const lastHidden = useRef(hidden);
  const hiddenDir = useRef<"up" | "down">("up");
  if (hidden !== lastHidden.current && hidden > 0) hiddenDir.current = hidden > lastHidden.current ? "up" : "down";
  if (hidden > 0) lastHidden.current = hidden;
  // While +N fades out it keeps showing its last number.
  const moreCount = hidden || lastHidden.current;
  const moreArmed = !!armed && hidden > 0 && !visibleTags.some((t) => t.value === armed);
  const lastCount = useRef(selected.length);
  const countDir = useRef<"up" | "down">("up");
  if (selected.length !== lastCount.current) {
    countDir.current = selected.length > lastCount.current ? "up" : "down";
    lastCount.current = selected.length;
  }

  const commit = (next: string[], picked?: ComboboxOption) => {
    if (value === undefined) setOwnValue(next);
    onChange?.(next, next.map((v) => (picked?.value === v ? picked : optionOf(v))));
  };
  const announce = (msg: string, n: number) => setAnnouncement(multiple ? `${msg}. ${n} selected` : msg);
  const toggle = (option: ComboboxOption) => {
    const was = selectedSet.has(option.value);
    const next = multiple ? (was ? selected.filter((v) => v !== option.value) : [...selected, option.value]) : [option.value];
    commit(next, option);
    announce(`${option.label} ${was && multiple ? "removed" : "selected"}`, next.length);
    setArmed(null);
    if (query) setQuery("");
    if (!multiple) setOpen(false);
  };
  const create = () => {
    const option = onCreate?.(text) || { value: text, label: text };
    setCreated((list) => [...list.filter((o) => o.value !== option.value), option]);
    setActiveKey(option.value);
    toggle(option);
  };
  const remove = (v: string) => {
    const next = selected.filter((x) => x !== v);
    commit(next);
    announce(`${optionOf(v).label} removed`, next.length);
    setArmed(null);
  };
  const pick = (k: string) => (k === CREATE ? create() : toggle(optionOf(k)));

  // The field glides to the height of its chips.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    const inner = innerRef.current;
    if (!field || !inner) return;
    const sync = () => (field.style.height = `${inner.offsetHeight}px`);
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(inner);
    return () => ro.disconnect();
  }, []);
  // The list glides to the height of its options, up to its max-height.
  useLayoutEffect(() => {
    const list = listRef.current;
    const inner = listInnerRef.current;
    if (!open || !list || !inner) return;
    const sync = () => {
      const cs = getComputedStyle(list);
      const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      const max = parseFloat(cs.maxHeight) || Infinity;
      list.style.height = `${Math.min(inner.offsetHeight + pad, max)}px`;
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [open]);
  // The pill slides to the active option; arrow keys also scroll it into view.
  useLayoutEffect(() => {
    const list = listRef.current;
    const pill = pillRef.current;
    if (!open || !list || !pill) return;
    const row = list.querySelector<HTMLElement>("[data-active]");
    if (!row) {
      pill.style.opacity = "0";
      return;
    }
    const first = !pill.dataset.ready;
    if (first) pill.style.transition = "none";
    pill.style.opacity = pillOn ? "1" : "0";
    pill.style.height = `${row.offsetHeight}px`;
    pill.style.transform = `translateY(${row.offsetTop}px)`;
    if (first) {
      pill.dataset.ready = "1";
      void pill.offsetWidth;
      pill.style.transition = "";
    }
    if (!scrollToActive.current) return;
    scrollToActive.current = false;
    const prev = row.previousElementSibling as HTMLElement | null;
    const label = prev?.classList.contains("ui-cbxc__group-label") ? prev.offsetHeight : 0;
    const top = row.offsetTop - 6 - label;
    const bottom = row.offsetTop + row.offsetHeight + 6;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
  });
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setArmed(null);
      }
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  const step = (by: number) => {
    if (!keys.length) return;
    scrollToActive.current = true;
    setPillOn(true);
    const at = keyIndex.get(active) ?? 0;
    setActiveKey(keys[(at + by + keys.length) % keys.length]);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Backspace") setArmed(null);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      step(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter") {
      if (!open || !active) return;
      e.preventDefault();
      pick(active);
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      } else if (query) setQuery("");
    } else if (e.key === "Tab") setOpen(false);
    else if (e.key === "Backspace" && !query && selected.length) {
      e.preventDefault();
      const last = selected[selected.length - 1];
      if (armed === last) remove(last);
      else {
        setArmed(last);
        setAnnouncement(`${optionOf(last).label} – press Backspace again to remove`);
      }
    }
  };
  const onFieldMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    if (e.target !== inputRef.current) e.preventDefault();
    inputRef.current?.focus();
    setArmed(null);
    setOpen(true);
  };
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (rootRef.current?.contains(e.relatedTarget as Node)) return;
    setOpen(false);
    setArmed(null);
  };
  const keepFocus = (e: MouseEvent) => e.preventDefault();
  // Option rows are memoised; they reach the latest handlers through this ref.
  const events = useRef<RowEvents>({ hover: () => {}, choose: () => {} });
  events.current = {
    hover: (v) => {
      setPillOn(true);
      if (active !== v) setActiveKey(v);
    },
    choose: (option) => {
      setActiveKey(option.value);
      toggle(option);
    },
  };

  return (
    <div ref={rootRef} className={["ui-cbxc", className].filter(Boolean).join(" ")} data-open={open || undefined} onBlur={onBlur}>
      <style href="ui-combobox-clean" precedence="default">{CSS}</style>
      {label && (
        <label className="ui-cbxc__label" id={`${id}-label`} htmlFor={`${id}-input`}>
          {label}
        </label>
      )}
      <div ref={fieldRef} className="ui-cbxc__field" onMouseDown={onFieldMouseDown}>
        <div ref={innerRef} className="ui-cbxc__field-inner">
          <ul ref={measureRef} className="ui-cbxc__measure" aria-hidden="true">
            {tags
              .filter((t) => !t.leaving)
              .map((t) => {
                const option = optionOf(t.value);
                const plain = !option.icon && !option.avatar && !option.color;
                return (
                  <li key={t.value} className="ui-cbxc__chip" data-plain={plain || undefined}>
                    <span className="ui-cbxc__chip-body">
                      <OptionVisual option={option} />
                      <span className="ui-cbxc__chip-label">{option.label}</span>
                      <span className="ui-cbxc__chip-x" />
                    </span>
                  </li>
                );
              })}
            <li className="ui-cbxc__chip ui-cbxc__more">
              <span className="ui-cbxc__chip-body">+99</span>
            </li>
          </ul>
          {tags.length > 0 && (
            <ul className="ui-cbxc__chips" role="list" aria-label="Selected">
              {visibleTags.map((t) => {
                const option = optionOf(t.value);
                const plain = !option.icon && !option.avatar && !option.color;
                return (
                  <Chip key={t.value} animate={mounted.current} leaving={t.leaving} armed={armed === t.value} plain={plain}>
                    <span className="ui-cbxc__chip-body">
                      <OptionVisual option={option} />
                      <span className="ui-cbxc__chip-label" dir="auto" title={option.label}>{option.label}</span>
                      <button type="button" className="ui-cbxc__chip-x" tabIndex={-1} aria-label={`Remove ${option.label}`} onMouseDown={keepFocus} onClick={() => remove(t.value)}>
                        <Glyph d={PATHS.close} />
                      </button>
                    </span>
                  </Chip>
                );
              })}
              <li className="ui-cbxc__chip ui-cbxc__more" data-hidden={!hidden || undefined} data-armed={moreArmed || undefined} aria-hidden={!hidden || undefined}>
                <span className="ui-cbxc__chip-body">
                  +
                  <span className="ui-cbxc__roll">
                    <span key={moreCount} data-dir={hiddenDir.current}>
                      {moreCount.toLocaleString("en-US")}
                    </span>
                  </span>
                </span>
              </li>
            </ul>
          )}
          <input
            ref={inputRef}
            id={`${id}-input`}
            className="ui-cbxc__input"
            dir="auto"
            value={query}
            placeholder={selected.length ? undefined : placeholder}
            autoComplete="off"
            spellCheck={false}
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={open && active ? optionId(active) : undefined}
            aria-label={label ? undefined : placeholder}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveKey(null);
              setArmed(null);
              setOpen(true);
            }}
            onKeyDown={onKeyDown}
          />
        </div>
        <button
          type="button"
          className="ui-cbxc__toggle"
          tabIndex={-1}
          aria-label={open ? "Close list" : "Open list"}
          onMouseDown={keepFocus}
          onClick={() => {
            inputRef.current?.focus();
            setOpen((o) => !o);
          }}
        >
          <Glyph d={PATHS.chevron} />
        </button>
      </div>
      {open && (
        <div className="ui-cbxc__pop" onMouseDown={keepFocus}>
          <div
            ref={listRef}
            id={`${id}-list`}
            className="ui-cbxc__list"
            role="listbox"
            aria-multiselectable={multiple || undefined}
            aria-labelledby={label ? `${id}-label` : undefined}
            aria-label={label ? undefined : "Options"}
            onMouseLeave={() => setPillOn(false)}
          >
            <span ref={pillRef} className="ui-cbxc__pill" aria-hidden="true" />
            <div ref={listInnerRef} className="ui-cbxc__list-inner">
              {groups.map((group, g) => (
                <div key={group.name || "_"} role="group" aria-labelledby={group.name ? `${id}-g${g}` : undefined} className="ui-cbxc__group">
                  {group.name && (
                    <div className="ui-cbxc__group-label" dir="auto" id={`${id}-g${g}`}>
                      {group.name}
                    </div>
                  )}
                  {group.options.map((o) => (
                    <OptionRow key={o.value} option={o} id={optionId(o.value)} on={selectedSet.has(o.value)} active={active === o.value} query={text} events={events} />
                  ))}
                </div>
              ))}
              {!groups.length && (
                <div key={text} className="ui-cbxc__empty">
                  {emptyText}
                  {text && (
                    <>
                      {" for “"}
                      {text}
                      {"”"}
                    </>
                  )}
                </div>
              )}
              {canCreate && (
                <div
                  id={optionId(CREATE)}
                  role="option"
                  aria-selected={false}
                  data-active={active === CREATE || undefined}
                  className="ui-cbxc__option ui-cbxc__create"
                  onMouseDown={keepFocus}
                  onMouseMove={() => {
                    setPillOn(true);
                    if (active !== CREATE) setActiveKey(CREATE);
                  }}
                  onClick={create}
                >
                  <span className="ui-cbxc__plus" aria-hidden="true">
                    <Glyph d={PATHS.plus} />
                  </span>
                  <span className="ui-cbxc__name" dir="auto" title={createLabel(text)}>
                    {createLabel(text)}
                  </span>
                </div>
              )}
            </div>
          </div>
          <div className="ui-cbxc__foot" aria-hidden="true">
            <span className="ui-cbxc__count">
              <span className="ui-cbxc__roll">
                <span key={selected.length} data-dir={countDir.current}>
                  {selected.length.toLocaleString("en-US")}
                </span>
              </span>
              {" selected"}
            </span>
            <span className="ui-cbxc__keys">
              <kbd>↑</kbd>
              <kbd>↓</kbd>
              <span>to move</span>
              <kbd>↵</kbd>
              <span>
                {"to "}
                {multiple ? "toggle" : "pick"}
              </span>
            </span>
          </div>
        </div>
      )}
      <span className="ui-cbxc__live" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}

const CSS = `
.ui-cbxc{--ui-cbxc-card: #ffffff;--ui-cbxc-ink: rgba(0, 0, 0, 0.88);--ui-cbxc-strong: #000000;--ui-cbxc-text: rgba(0, 0, 0, 0.61);--ui-cbxc-muted: rgba(0, 0, 0, 0.45);--ui-cbxc-faint: rgba(0, 0, 0, 0.27);--ui-cbxc-icon: rgba(0, 0, 0, 0.447);--ui-cbxc-line: rgba(0, 0, 0, 0.06);--ui-cbxc-fill: rgba(0, 0, 0, 0.06);--ui-cbxc-fill-strong: rgba(0, 0, 0, 0.1);--ui-cbxc-wash: rgba(0, 0, 0, 0.03);--ui-cbxc-flash: rgba(0, 0, 0, 0.14);--ui-cbxc-avatar: rgba(0, 0, 0, 0.06);--ui-cbxc-mark: rgba(0, 96, 226, 0.12);--ui-cbxc-accent: rgba(0, 96, 226, 0.765);--ui-cbxc-focus: rgba(0, 96, 226, 0.35);--ui-cbxc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-cbxc-shadow-hover: 0 0 0 0.5px rgba(0, 0, 0, 0.12), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-cbxc-shadow-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.16), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-cbxc-ease: cubic-bezier(0.22, 1, 0.36, 1);--ui-cbxc-spring: cubic-bezier(0.34, 1.56, 0.64, 1);position: relative;display: block;width: 100%;max-width: 440px;container-type: inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-cbxc-ink);-webkit-font-smoothing: antialiased}
.ui-cbxc *, .ui-cbxc *::before, .ui-cbxc *::after{box-sizing: border-box}
:where(.ui-cbxc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;cursor: pointer}
:where(.ui-cbxc) svg{display: block;flex: none}
.ui-cbxc__glyph{width: 16px;height: 16px;fill: none;stroke: currentColor;stroke-width: 1.65;stroke-linecap: round;stroke-linejoin: round}
.ui-cbxc__label{display: block;margin: 0 0 6px 2px;font-size: 12px;line-height: 16px;font-weight: 500;color: var(--ui-cbxc-text)}
.ui-cbxc__field{position: relative;overflow: hidden;border-radius: 8px;background: var(--ui-cbxc-card);box-shadow: var(--ui-cbxc-shadow);cursor: text;transition: height 300ms var(--ui-cbxc-ease), box-shadow 160ms ease}
.ui-cbxc__field:hover{box-shadow: var(--ui-cbxc-shadow-hover)}
.ui-cbxc__field:focus-within{outline: 2px solid var(--ui-cbxc-focus);outline-offset: 1px}
.ui-cbxc__field-inner{position: relative;display: flex;flex-wrap: nowrap;align-items: center;min-height: 32px;padding: 4px 32px 4px 4px;overflow: hidden}
.ui-cbxc__measure{position: absolute;top: 0;left: 0;display: flex;width: max-content;margin: 0;padding: 0;list-style: none;visibility: hidden;pointer-events: none;white-space: nowrap}
.ui-cbxc__chips > .ui-cbxc__chip{flex: none}
.ui-cbxc__measure > .ui-cbxc__chip{flex: none;max-width: none}
.ui-cbxc__chips{display: contents;margin: 0;padding: 0;list-style: none}
.ui-cbxc__chip{display: grid;grid-template-columns: 1fr;min-width: 0;max-width: 100%;overflow: hidden;margin-right: 4px;transition: grid-template-columns 260ms var(--ui-cbxc-ease) 160ms, margin-right 260ms var(--ui-cbxc-ease) 160ms, opacity 200ms ease 140ms}
.ui-cbxc__chip[data-leaving]{grid-template-columns: 0fr;margin-right: 0;opacity: 0;pointer-events: none}
.ui-cbxc__chip-body{display: inline-flex;align-items: center;gap: 6px;min-width: 0;height: 24px;overflow: hidden;padding: 0 2px 0 4px;border-radius: 6px;background: var(--ui-cbxc-fill);white-space: nowrap;font-size: 12px;line-height: 16px;font-weight: 500;color: var(--ui-cbxc-ink);transition: background-color 160ms ease, box-shadow 160ms ease}
.ui-cbxc__chip[data-plain] .ui-cbxc__chip-body{padding-left: 8px}
.ui-cbxc__chip[data-armed] .ui-cbxc__chip-body{background: var(--ui-cbxc-fill-strong);box-shadow: inset 0 0 0 0.5px var(--ui-cbxc-faint)}
.ui-cbxc__chip[data-leaving] .ui-cbxc__chip-body{animation: ui-cbxc-flash 300ms ease-out both}
.ui-cbxc__chip-label{min-width: 0;max-width: 168px;overflow: hidden;text-overflow: ellipsis}
.ui-cbxc__chip-x{display: grid;place-items: center;flex: none;width: 18px;height: 18px;border-radius: 4px;color: var(--ui-cbxc-icon);transition: background-color 140ms ease, color 140ms ease}
.ui-cbxc__chip-x:hover{background: var(--ui-cbxc-fill);color: var(--ui-cbxc-ink)}
.ui-cbxc__chip-x .ui-cbxc__glyph{width: 12px;height: 12px;stroke-width: 1.9}
.ui-cbxc__chip .ui-cbxc__avatar{width: 16px;height: 16px;font-size: 7px;background: var(--ui-cbxc-card);box-shadow: 0 0 0 0.5px var(--ui-cbxc-line)}
.ui-cbxc__chip .ui-cbxc__dot{margin: 0 1px 0 2px}
.ui-cbxc__chip .ui-cbxc__icon{width: 16px;height: 16px}
.ui-cbxc__more .ui-cbxc__chip-body{padding: 0 8px;gap: 0;color: var(--ui-cbxc-text);font-variant-numeric: tabular-nums}
.ui-cbxc__more{transition-delay: 0ms}
.ui-cbxc__more[data-hidden]{grid-template-columns: 0fr;margin-right: 0;opacity: 0}
.ui-cbxc__roll{display: inline-grid;overflow: hidden}
.ui-cbxc__roll > span{animation: ui-cbxc-roll-up 300ms var(--ui-cbxc-ease) both}
.ui-cbxc__roll > span[data-dir="down"]{animation-name: ui-cbxc-roll-down}
.ui-cbxc__input{flex: 1 0 72px;min-width: 72px;height: 24px;margin: 0;padding: 0 4px 0 6px;border: 0;background: transparent;font: inherit;color: var(--ui-cbxc-ink);outline: none}
.ui-cbxc__input::placeholder{color: var(--ui-cbxc-faint)}
.ui-cbxc__toggle{position: absolute;top: 4px;right: 4px;display: grid;place-items: center;width: 24px;height: 24px;border-radius: 6px;color: var(--ui-cbxc-icon);transition: background-color 140ms ease, color 140ms ease}
.ui-cbxc__toggle:hover{background: var(--ui-cbxc-wash);color: var(--ui-cbxc-ink)}
.ui-cbxc__toggle .ui-cbxc__glyph{transition: transform 260ms var(--ui-cbxc-ease)}
.ui-cbxc[data-open] .ui-cbxc__toggle .ui-cbxc__glyph{transform: rotate(180deg)}
.ui-cbxc__avatar{display: grid;place-items: center;flex: none;width: 20px;height: 20px;border-radius: 50%;object-fit: cover;background: var(--ui-cbxc-avatar);color: var(--ui-cbxc-text);font-size: 8px;line-height: 1;font-weight: 500;letter-spacing: 0.02em}
.ui-cbxc__dot{flex: none;width: 8px;height: 8px;margin: 0 4px;border-radius: 50%}
.ui-cbxc__icon{display: grid;place-items: center;flex: none;width: 20px;height: 20px;color: var(--ui-cbxc-icon)}
.ui-cbxc__icon svg{width: 16px;height: 16px}
.ui-cbxc__icon{overflow: hidden}
.ui-cbxc__icon img{width: 16px;height: 16px;object-fit: contain}
.ui-cbxc__pop{position: absolute;z-index: 30;top: calc(100% + 6px);left: 0;right: 0;overflow: hidden;border-radius: 10px;background: var(--ui-cbxc-card);box-shadow: var(--ui-cbxc-shadow-pop);transform-origin: top center;animation: ui-cbxc-open 240ms var(--ui-cbxc-ease) both}
.ui-cbxc__list{position: relative;max-height: 300px;padding: 4px;overflow-y: auto;overscroll-behavior: contain;scrollbar-width: thin;transition: height 300ms var(--ui-cbxc-ease)}
.ui-cbxc__pill{position: absolute;top: 0;left: 4px;right: 4px;border-radius: 6px;background: var(--ui-cbxc-fill);opacity: 0;pointer-events: none;transition: transform 90ms ease-out, height 90ms ease-out, opacity 140ms ease}
.ui-cbxc__group-label{padding: 8px 8px 4px;font-size: 10px;line-height: 16px;font-weight: 500;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-cbxc-muted);overflow-wrap: anywhere}
.ui-cbxc__group:first-child .ui-cbxc__group-label{padding-top: 4px}
.ui-cbxc__option{position: relative;display: flex;align-items: center;gap: 8px;height: 32px;padding: 0 8px;border-radius: 6px;cursor: pointer;user-select: none;-webkit-tap-highlight-color: transparent}
.ui-cbxc__text{display: flex;flex: 1;align-items: baseline;gap: 8px;min-width: 0}
.ui-cbxc__name{flex: 0 0 auto;max-width: 100%;min-width: 0;overflow: hidden;color: var(--ui-cbxc-ink);white-space: nowrap;text-overflow: ellipsis}
.ui-cbxc__hint{flex: 0 100 auto;min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-cbxc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-cbxc mark{border-radius: 3px;background: var(--ui-cbxc-mark);color: inherit}
.ui-cbxc__check{width: 16px;height: 16px;margin-left: auto;color: var(--ui-cbxc-accent);stroke-width: 1.8;opacity: 0;transform: scale(0.4);transition: opacity 120ms ease, transform 160ms ease}
.ui-cbxc__option[aria-selected="true"] .ui-cbxc__check{opacity: 1;transform: none;transition: opacity 160ms ease, transform 380ms var(--ui-cbxc-spring)}
.ui-cbxc__empty{padding: 12px 8px 10px;text-align: center;color: var(--ui-cbxc-muted);animation: ui-cbxc-in 240ms var(--ui-cbxc-ease) both;overflow-wrap: anywhere}
.ui-cbxc__create{animation: ui-cbxc-in 240ms var(--ui-cbxc-ease) both}
.ui-cbxc__create .ui-cbxc__name{flex: 0 1 auto}
.ui-cbxc__plus{display: grid;place-items: center;flex: none;width: 20px;height: 20px;border-radius: 6px;color: var(--ui-cbxc-icon);box-shadow: inset 0 0 0 0.5px var(--ui-cbxc-fill-strong)}
.ui-cbxc__plus .ui-cbxc__glyph{width: 12px;height: 12px;stroke-width: 1.9}
.ui-cbxc__foot{display: flex;align-items: center;justify-content: space-between;gap: 12px;height: 32px;padding: 0 12px;border-top: 0.5px solid var(--ui-cbxc-line);font-size: 12px;line-height: 16px;color: var(--ui-cbxc-muted)}
.ui-cbxc__count{display: inline-flex;font-variant-numeric: tabular-nums}
.ui-cbxc__keys{display: inline-flex;align-items: center;gap: 2px;white-space: nowrap}
.ui-cbxc kbd{display: inline-grid;place-items: center;min-width: 16px;height: 16px;padding: 0 4px;border-radius: 4px;background: var(--ui-cbxc-card);box-shadow: var(--ui-cbxc-shadow);font-family: inherit;font-size: 10px;line-height: 16px;font-weight: 500;color: var(--ui-cbxc-text)}
.ui-cbxc__keys > span{margin: 0 6px 0 2px}
.ui-cbxc__keys > span:last-child{margin-right: 0}
.ui-cbxc__live{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}
@keyframes ui-cbxc-open{from{opacity: 0;transform: translateY(-4px) scale(0.98)}to{opacity: 1;transform: none}}
@keyframes ui-cbxc-in{from{opacity: 0;transform: translateY(3px)}to{opacity: 1;transform: none}}
@keyframes ui-cbxc-flash{0%{background-color: var(--ui-cbxc-fill)}35%{background-color: var(--ui-cbxc-flash)}100%{background-color: var(--ui-cbxc-flash);transform: scale(0.92)}}
@keyframes ui-cbxc-roll-up{from{opacity: 0;transform: translateY(70%)}to{opacity: 1;transform: none}}
@keyframes ui-cbxc-roll-down{from{opacity: 0;transform: translateY(-70%)}to{opacity: 1;transform: none}}
@container (max-width: 380px){.ui-cbxc__keys{display: none}.ui-cbxc__chip-label{max-width: 132px}.ui-cbxc__input{flex-basis: 44px;min-width: 44px}}
@media (hover: none) and (pointer: coarse){.ui-cbxc__field-inner{min-height: 40px;padding: 4px 40px 4px 4px}.ui-cbxc__chip-body{height: 32px}.ui-cbxc__chip-x{width: 26px;height: 26px}.ui-cbxc__input{height: 32px;font-size: 16px}.ui-cbxc__toggle{width: 32px;height: 32px}.ui-cbxc__option{height: 44px}.ui-cbxc__list{max-height: 340px}.ui-cbxc__keys{display: none}}
@media (prefers-reduced-motion: reduce){.ui-cbxc *, .ui-cbxc *::before, .ui-cbxc *::after{animation: none !important;transition: none !important}}
:where([data-reduce="1"]) .ui-cbxc *, :where([data-reduce="1"]) .ui-cbxc *::before, :where([data-reduce="1"]) .ui-cbxc *::after{animation: none !important;transition: none !important}
:where(.dark, [data-theme="dark"]) .ui-cbxc{--ui-cbxc-card: #1c1c1e;--ui-cbxc-ink: rgba(255, 255, 255, 0.9);--ui-cbxc-strong: #ffffff;--ui-cbxc-text: rgba(255, 255, 255, 0.62);--ui-cbxc-muted: rgba(255, 255, 255, 0.46);--ui-cbxc-faint: rgba(255, 255, 255, 0.3);--ui-cbxc-icon: rgba(255, 255, 255, 0.5);--ui-cbxc-line: rgba(255, 255, 255, 0.08);--ui-cbxc-fill: rgba(255, 255, 255, 0.08);--ui-cbxc-fill-strong: rgba(255, 255, 255, 0.13);--ui-cbxc-wash: rgba(255, 255, 255, 0.04);--ui-cbxc-flash: rgba(255, 255, 255, 0.18);--ui-cbxc-avatar: rgba(255, 255, 255, 0.08);--ui-cbxc-mark: rgba(77, 141, 255, 0.24);--ui-cbxc-accent: #4d8dff;--ui-cbxc-focus: rgba(77, 141, 255, 0.5);--ui-cbxc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-cbxc-shadow-hover: 0 0 0 0.5px rgba(255, 255, 255, 0.16), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-cbxc-shadow-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6)}
`;

/* Demo: pick reviewers from three teams, or invite someone new. */

const PEOPLE: ComboboxOption[] = [{ value: `maya`, label: `Maya Chen`, hint: `Product Designer`, avatar: true, group: `Design` }, { value: `jonas`, label: `Jonas Weber`, hint: `Design Lead`, avatar: true, group: `Design` }, { value: `priya`, label: `Priya Raman`, hint: `Brand Designer`, avatar: true, group: `Design` }, { value: `sara`, label: `Sara Okafor`, hint: `Staff Engineer`, avatar: true, group: `Engineering` }, { value: `leo`, label: `Leo Martins`, hint: `Frontend`, avatar: true, group: `Engineering` }, { value: `nina`, label: `Nina Petrova`, hint: `Backend`, avatar: true, group: `Engineering` }, { value: `tom`, label: `Tom Becker`, hint: `iOS`, avatar: true, group: `Engineering` }, { value: `elif`, label: `Elif Yilmaz`, hint: `Head of Product`, avatar: true, group: `Product` }, { value: `daniel`, label: `Daniel Kim`, hint: `Product Manager`, avatar: true, group: `Product` }, { value: `lucas`, label: `Lucas Moreau`, hint: `Product Analyst`, avatar: true, group: `Product` }];

export function Demo() {
  return (
    <div className="combobox-demo" style={{ gridTemplateColumns: "minmax(0, 420px)", placeContent: "center", width: "100%", display: "grid" }}>
      <Combobox label="Reviewers" options={PEOPLE} placeholder="Add reviewers…" creatable createLabel={(text) => `Invite “${text}”`} defaultOpen />
    </div>
  );
}
