// Prompt Library, template 1: affectUI's Prompt Library (clean style), ported one to one.
// A searchable list of prompt templates; the chosen one opens with its {variables} as inline inputs,
// a live preview, a token estimate, Copy and Use.
import { Fragment, memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useReducedMotion } from "../_shared";

export type PromptTone = "blue" | "violet" | "amber" | "green" | "red" | "gray";

export type PromptVariable = { description?: string; default?: string };

export type PromptTemplate = {
  id: string;
  title: string;
  category?: string;
  tone?: PromptTone;
  body: string;
  variables?: Record<string, PromptVariable>;
};

export type PromptLibraryProps = {
  templates: PromptTemplate[];
  value?: string;
  defaultValue?: string;
  onSelect?: (id: string) => void;
  onUse?: (prompt: string, template: PromptTemplate, values: Record<string, string>) => void;
  onCopy?: (prompt: string) => void;
  title?: string;
  useLabel?: string;
  className?: string;
};

const TONES: PromptTone[] = ["blue", "violet", "amber", "green", "red", "gray"];
const VARIABLE = /\{([A-Za-z0-9_-]+)\}/g;

type Part = { text: string } | { name: string; tail: string };

/** Splits a body into text and variables; punctuation right after a variable sticks to it so it never wraps alone. */
function parse(body: string) {
  const parts: Part[] = [];
  let at = 0;
  for (const m of body.matchAll(VARIABLE)) {
    if (m.index! > at) parts.push({ text: body.slice(at, m.index) });
    const end = m.index! + m[0].length;
    const tail = /^[.,;:!?)\]"'’…]+/.exec(body.slice(end))?.[0] ?? "";
    parts.push({ name: m[1], tail });
    at = end + tail.length;
  }
  if (at < body.length) parts.push({ text: body.slice(at) });
  return parts;
}
const variablesOf = (body: string) => [...new Set([...body.matchAll(VARIABLE)].map((m) => m[1]))];
const fill = (body: string, values: Record<string, string>) => body.replace(VARIABLE, (m, name: string) => (values[name]?.trim() ? values[name] : m));
const numbers = new Intl.NumberFormat("en");
/** Rough token estimate: about four characters per token. */
const estimateTokens = (text: string) => Math.max(1, Math.round(text.length / 4));
function defaultsOf(t: PromptTemplate) {
  const values: Record<string, string> = {};
  for (const name of variablesOf(t.body)) values[name] = t.variables?.[name]?.default ?? "";
  return values;
}
const easeOutQuart = (t: number) => 1 - (1 - t) ** 4;

/** Counts toward a target number over duration ms. */
function useTween(target: number, duration: number, reduced: boolean) {
  const [value, setValue] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    const from = current.current;
    if (reduced || from === target) {
      current.current = target;
      setValue(target);
      return;
    }
    const t0 = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      current.current = from + (target - from) * easeOutQuart(p);
      setValue(current.current);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);
  return value;
}

/** Cross-fades its content whenever id changes, keeping the old node for the out animation. */
function Swap({ id, tone, children }: { id: string; tone?: string; children: ReactNode }) {
  const last = useRef({ id, tone, node: children });
  const [shownId, setShownId] = useState(id);
  const [leaving, setLeaving] = useState<{ id: string; tone?: string; node: ReactNode } | null>(null);
  if (shownId !== id) {
    setShownId(id);
    setLeaving(last.current);
  }
  last.current = { id, tone, node: children };
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(null), 260);
    return () => window.clearTimeout(timer);
  }, [leaving]);
  return (
    <span className="ui-plic__swap">
      {leaving && (
        <span key={`out-${leaving.id}`} className="ui-plic__swap-item" data-out="" data-tone={leaving.tone} aria-hidden="true">
          {leaving.node}
        </span>
      )}
      <span key={id} className="ui-plic__swap-item" data-tone={tone}>
        {children}
      </span>
    </span>
  );
}

const STROKE = { stroke: "currentColor", strokeWidth: 1.1, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const SearchIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="7.25" cy="7.25" r="4.25" {...STROKE} />
    <path d="m10.5 10.5 3 3" {...STROKE} />
  </svg>
);
const CopyIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.75" {...STROKE} />
    <path d="M10.5 5.5V4.25A1.75 1.75 0 0 0 8.75 2.5h-4.5A1.75 1.75 0 0 0 2.5 4.25v4.5c0 .97.78 1.75 1.75 1.75H5.5" {...STROKE} />
  </svg>
);
const CheckIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="m3.5 8.25 3 3 6-6.5" {...STROKE} strokeWidth={1.4} />
  </svg>
);
const ArrowIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3.5 8h9M9 4.5 12.5 8 9 11.5" {...STROKE} strokeWidth={1.25} />
  </svg>
);

type Flash = { name: string; n: number } | null;

type PanelProps = {
  template: PromptTemplate;
  tone: string;
  values: Record<string, string>;
  flash: Flash;
  idBase: string;
  onChange?: (name: string, value: string) => void;
  onHint?: (name: string | null) => void;
  onEnter?: (name: string) => void;
  out?: boolean;
};

function Panel({ template, tone, values, flash, idBase, onChange, onHint, onEnter, out }: PanelProps) {
  const parts = parse(template.body);
  const names = variablesOf(template.body);
  const filled = names.filter((n) => values[n]?.trim()).length;
  // Alternating a/b restarts the flash animation on every keystroke.
  const flashOf = (name: string) => (flash && flash.name === name ? (flash.n % 2 ? "a" : "b") : undefined);
  return (
    <div className="ui-plic__panel" data-out={out ? "" : undefined} aria-hidden={out || undefined} inert={out}>
      <div className="ui-plic__panel-head">
        <span className="ui-plic__panel-title" dir="auto" title={template.title}>{template.title}</span>
        {template.category && <span className="ui-plic__tag" data-tone={tone} dir="auto" title={template.category}>{template.category}</span>}
        {names.length > 0 && (
          <span className="ui-plic__count">
            {names.length <= 12 && (
              <span className="ui-plic__bars" aria-hidden="true">
                {names.map((n) => <span key={n} className="ui-plic__bar" data-on={values[n]?.trim() ? "" : undefined} />)}
              </span>
            )}
            {filled}
            {" of "}
            {names.length}
            {" filled"}
          </span>
        )}
      </div>
      <p className="ui-plic__body" dir="auto">
        {parts.map((p, i) =>
          "text" in p ? (
            <Fragment key={i}>{p.text}</Fragment>
          ) : (
            <span key={i} className="ui-plic__glue">
              <span
                className="ui-plic__token"
                data-filled={values[p.name]?.trim() ? "" : undefined}
                data-flash={flashOf(p.name)}
                onPointerEnter={(e) => e.pointerType === "mouse" && onHint?.(p.name)}
                onPointerLeave={(e) => e.pointerType === "mouse" && onHint?.(null)}
              >
                <span className="ui-plic__sizer" aria-hidden="true">{values[p.name] || p.name}</span>
                <input
                  className="ui-plic__input"
                  data-var={p.name}
                  size={1}
                  value={values[p.name] ?? ""}
                  placeholder={p.name}
                  aria-label={template.variables?.[p.name]?.description ? `${p.name} – ${template.variables[p.name].description}` : p.name}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(e) => onChange?.(p.name, e.target.value)}
                  onFocus={() => onHint?.(p.name)}
                  onBlur={() => onHint?.(null)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      onEnter?.(p.name);
                    }
                  }}
                />
              </span>
              {p.tail}
            </span>
          ),
        )}
      </p>
      <div className="ui-plic__label" id={`${idBase}-preview`}>Preview</div>
      <div className="ui-plic__preview" dir="auto" aria-labelledby={`${idBase}-preview`} role="region">
        {parts.map((p, i) =>
          "text" in p ? (
            <Fragment key={i}>{p.text}</Fragment>
          ) : (
            <span key={i} className="ui-plic__glue">
              {values[p.name]?.trim() ? (
                <span className="ui-plic__fill" data-flash={flashOf(p.name)}>{values[p.name]}</span>
              ) : (
                <span className="ui-plic__hole">{`{${p.name}}`}</span>
              )}
              {p.tail}
            </span>
          ),
        )}
      </div>
    </div>
  );
}

type OptionProps = {
  id: string;
  title: string;
  category?: string;
  tone: string;
  on: boolean;
  focusable: boolean;
  pick: (id: string) => void;
  register: (id: string, el: HTMLDivElement | null) => void;
};

const Option = memo(function Option({ id, title, category, tone, on, focusable, pick, register }: OptionProps) {
  return (
    <div
      ref={(el) => register(id, el)}
      className="ui-plic__option"
      role="option"
      aria-selected={on}
      tabIndex={focusable ? 0 : -1}
      onClick={() => pick(id)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          pick(id);
        }
      }}
    >
      <span className="ui-plic__option-title" dir="auto" title={title}>{title}</span>
      {category && <span className="ui-plic__tag" data-tone={tone} dir="auto" title={category}>{category}</span>}
    </div>
  );
});

export function PromptLibrary({ templates, value, defaultValue, onSelect, onUse, onCopy, title = "Prompts", useLabel = "Use prompt", className }: PromptLibraryProps) {
  const reduced = useReducedMotion();
  const uid = useId();
  const [ownValue, setOwnValue] = useState(defaultValue ?? templates[0]?.id);
  const selectedId = value ?? ownValue;
  const current = templates.find((t) => t.id === selectedId) ?? templates[0];
  const [query, setQuery] = useState("");
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  const valuesOf = (t: PromptTemplate) => ({ ...defaultsOf(t), ...edits[t.id] });
  const [flash, setFlash] = useState<Flash>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [useHover, setUseHover] = useState(false);
  const [done, setDone] = useState<{ id: number; kind: "copied" | "used" } | null>(null);
  const [announce, setAnnounce] = useState("");

  // Categories get tones in order of first appearance.
  const toneOf = (() => {
    const byCategory = new Map<string, PromptTone>();
    for (const t of templates) if (t.category && !byCategory.has(t.category)) byCategory.set(t.category, TONES[byCategory.size % TONES.length]);
    return (t: PromptTemplate) => t.tone ?? byCategory.get(t.category ?? "") ?? "gray";
  })();

  const needle = query.trim().toLowerCase();
  const matches = needle ? templates.filter((t) => [t.title, t.category ?? "", t.body].some((s) => s.toLowerCase().includes(needle))) : templates;
  const select = (id: string) => {
    if (id === selectedId) return;
    if (value === undefined) setOwnValue(id);
    onSelect?.(id);
  };

  // Switching templates keeps the old panel for a moment so it can fade out.
  const [outgoing, setOutgoing] = useState<{ id: string; key: number } | null>(null);
  const [shownId, setShownId] = useState(current?.id);
  if (current && shownId !== current.id) {
    if (shownId && !reduced) setOutgoing({ id: shownId, key: Date.now() });
    setShownId(current.id);
    setHint(null);
    setFlash(null);
  }
  useEffect(() => {
    if (!outgoing) return;
    const timer = window.setTimeout(() => setOutgoing(null), 260);
    return () => window.clearTimeout(timer);
  }, [outgoing]);
  const outTemplate = outgoing ? templates.find((t) => t.id === outgoing.id) : undefined;

  const listRef = useRef<HTMLDivElement>(null);
  const optionEls = useRef(new Map<string, HTMLDivElement>());
  const selectRef = useRef(select);
  selectRef.current = select;
  const pick = useCallback((id: string) => selectRef.current(id), []);
  const register = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) optionEls.current.set(id, el);
    else optionEls.current.delete(id);
  }, []);

  // The selection highlight glides between options; it only animates once it was already showing.
  const [glide, setGlide] = useState({ y: 0, h: 0, on: false, moved: false });
  const matchKey = matches.map((t) => t.id).join("|");
  const currentShown = matches.some((t) => t.id === current?.id);
  useLayoutEffect(() => {
    const measure = () => {
      const el = current ? optionEls.current.get(current.id) : undefined;
      setGlide((g) => (el ? { y: el.offsetTop, h: el.offsetHeight, on: true, moved: g.on } : { ...g, on: false, moved: false }));
    };
    measure();
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(list);
    return () => ro.disconnect();
  }, [current?.id, matchKey]);

  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!matches.length) return;
    const i = matches.findIndex((t) => t.id === current?.id);
    let next = -1;
    if (e.key === "ArrowDown") next = i < 0 ? 0 : Math.min(matches.length - 1, i + 1);
    else if (e.key === "ArrowUp") next = i < 0 ? matches.length - 1 : Math.max(0, i - 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = matches.length - 1;
    else return;
    e.preventDefault();
    select(matches[next].id);
    optionEls.current.get(matches[next].id)?.focus();
  };

  const values = current ? valuesOf(current) : {};
  const names = current ? variablesOf(current.body) : [];
  const missing = names.filter((n) => !values[n]?.trim());
  const ready = !!current && missing.length === 0;
  const prompt = current ? fill(current.body, values) : "";
  const tokens = useTween(estimateTokens(prompt), 420, reduced);
  const change = (name: string, next: string) => {
    if (!current) return;
    const id = current.id;
    setEdits((all) => ({ ...all, [id]: { ...valuesOf(current), ...all[id], [name]: next } }));
    setFlash((f) => ({ name, n: (f?.n ?? 0) + 1 }));
  };

  // The Use button pulses when the last variable of the same template gets filled.
  const [pulse, setPulse] = useState(0);
  const wasReady = useRef(ready);
  const lastId = useRef(current?.id);
  useEffect(() => {
    if (ready && !wasReady.current && lastId.current === current?.id) {
      setPulse((n) => n + 1);
      setAnnounce("All variables filled");
    }
    wasReady.current = ready;
    lastId.current = current?.id;
  }, [ready, current?.id]);

  const rootRef = useRef<HTMLDivElement>(null);
  /** Enter jumps to the next empty variable, and uses the prompt once none is left. */
  const nextEmpty = (name: string) => {
    const inputs = [...(rootRef.current?.querySelectorAll<HTMLInputElement>(".ui-plic__panel:not([data-out]) .ui-plic__input") ?? [])];
    const i = inputs.findIndex((el) => el.dataset.var === name);
    const empty = [...inputs.slice(i + 1), ...inputs.slice(0, i)].find((el) => !el.value.trim());
    if (empty) empty.focus();
    else if (ready) use();
  };
  const copy = async () => {
    try {
      await navigator.clipboard?.writeText(prompt);
    } catch {}
    onCopy?.(prompt);
    setDone({ id: Date.now(), kind: "copied" });
    setAnnounce("Prompt copied");
  };
  const use = () => {
    if (!ready || !current) return;
    onUse?.(prompt, current, values);
    setDone({ id: Date.now(), kind: "used" });
    setAnnounce(`${current.title} used`);
  };
  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setDone(null), 1800);
    return () => window.clearTimeout(timer);
  }, [done]);
  useEffect(() => {
    if (!announce) return;
    const timer = window.setTimeout(() => setAnnounce(""), 2e3);
    return () => window.clearTimeout(timer);
  }, [announce]);

  // The footer caption: token estimate, or a confirmation, a variable hint, or what is still missing.
  const rounded = Math.round(tokens);
  let caption: ReactNode = current ? <>~{numbers.format(rounded)} {rounded === 1 ? "token" : "tokens"}</> : null;
  let captionId = "tokens";
  let captionTone: string | undefined;
  const hinted = hint && names.includes(hint) ? hint : null;
  if (done) {
    caption = done.kind === "copied" ? "Copied to clipboard" : "Prompt sent";
    captionId = `${done.kind}-${done.id}`;
    captionTone = "ok";
  } else if (hinted) {
    const description = current?.variables?.[hinted]?.description;
    caption = (
      <>
        <b>{hinted}</b>
        {" · "}
        {description ?? (values[hinted]?.trim() ? "filled" : "fill this in")}
      </>
    );
    captionId = `hint-${hinted}`;
  } else if (useHover && !ready) {
    caption = `Fill ${missing.length} more to use`;
    captionId = "missing";
  }

  return (
    <div ref={rootRef} className={["ui-plic", className].filter(Boolean).join(" ")} role="group" aria-labelledby={`${uid}-title`}>
      <style href="ui-prompt-library-clean" precedence="default">{CSS}</style>
      <div className="ui-plic__card">
        <div className="ui-plic__cols">
          <div className="ui-plic__side">
            <div className="ui-plic__side-head">
              <span id={`${uid}-title`} className="ui-plic__title" title={title}>{title}</span>
              <span className="ui-plic__total">{numbers.format(templates.length)}</span>
            </div>
            <label className="ui-plic__search">
              <SearchIcon />
              <input
                type="search"
                value={query}
                placeholder="Search templates"
                aria-label="Search templates"
                aria-controls={`${uid}-list`}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" && matches.length) {
                    e.preventDefault();
                    const target = matches.find((t) => t.id === current?.id) ?? matches[0];
                    select(target.id);
                    optionEls.current.get(target.id)?.focus();
                  } else if (e.key === "Escape" && query) {
                    e.preventDefault();
                    setQuery("");
                  }
                }}
              />
            </label>
            <div ref={listRef} id={`${uid}-list`} className="ui-plic__list" data-scroll={matches.length > 12 ? "" : undefined} role="listbox" aria-label="Templates" onKeyDown={onListKey}>
              <span className="ui-plic__glide" aria-hidden="true" data-on={glide.on ? "" : undefined} data-moved={glide.moved ? "" : undefined} style={{ transform: `translateY(${glide.y}px)`, height: glide.h }} />
              {matches.map((t) => {
                const on = t.id === current?.id;
                // The selected option is the tab stop; when it is filtered out, the first match is.
                const focusable = on || (!currentShown && t === matches[0]);
                return <Option key={t.id} id={t.id} title={t.title} category={t.category} tone={toneOf(t)} on={on} focusable={focusable} pick={pick} register={register} />;
              })}
              {matches.length === 0 && <div className="ui-plic__empty">{templates.length ? "No templates match" : "No templates yet"}</div>}
            </div>
          </div>
          <div className="ui-plic__main">
            {outTemplate && <Panel key={`out-${outgoing!.key}`} template={outTemplate} tone={toneOf(outTemplate)} values={valuesOf(outTemplate)} flash={null} idBase={`${uid}-out`} out />}
            {current && <Panel key={current.id} template={current} tone={toneOf(current)} values={values} flash={flash} idBase={uid} onChange={change} onHint={setHint} onEnter={nextEmpty} />}
          </div>
        </div>
        <div className="ui-plic__foot">
          <span className="ui-plic__caption">
            <Swap id={captionId} tone={captionTone}>{caption}</Swap>
          </span>
          <button type="button" className="ui-plic__copy" onClick={copy} aria-label="Copy prompt" disabled={!current}>
            <span key={done?.kind === "copied" ? "done" : "copy"} className="ui-plic__copy-icon" data-done={done?.kind === "copied" ? "" : undefined}>
              {done?.kind === "copied" ? <CheckIcon /> : <CopyIcon />}
            </span>
            <span className="ui-plic__copy-text">Copy</span>
          </button>
          <button
            type="button"
            className="ui-plic__use"
            aria-disabled={!ready}
            data-pulse={pulse ? (pulse % 2 ? "a" : "b") : undefined}
            onClick={use}
            onPointerEnter={() => setUseHover(true)}
            onPointerLeave={() => setUseHover(false)}
            onFocus={() => setUseHover(true)}
            onBlur={() => setUseHover(false)}
            title={useLabel}
          >
            <span className="ui-plic__use-label">{useLabel}</span>
            <ArrowIcon />
          </button>
        </div>
      </div>
      <span className="ui-plic__sr" role="status" aria-live="polite">{announce}</span>
    </div>
  );
}

const CSS = `.ui-plic{--ui-plic-card: #ffffff;--ui-plic-ink: rgba(0, 0, 0, 0.88);--ui-plic-strong: #000000;--ui-plic-text: rgba(0, 0, 0, 0.61);--ui-plic-muted: rgba(0, 0, 0, 0.45);--ui-plic-faint: rgba(0, 0, 0, 0.27);--ui-plic-icon: rgba(0, 0, 0, 0.447);--ui-plic-line: rgba(0, 0, 0, 0.06);--ui-plic-line-strong: rgba(0, 0, 0, 0.1);--ui-plic-wash: rgba(0, 0, 0, 0.03);--ui-plic-well: rgba(0, 0, 0, 0.025);--ui-plic-fill: rgba(0, 0, 0, 0.06);--ui-plic-accent: rgba(0, 96, 226, 0.765);--ui-plic-accent-bg: rgba(0, 96, 226, 0.05);--ui-plic-pulse: rgba(0, 0, 0, 0.2);--ui-plic-accent-flash: rgba(0, 96, 226, 0.16);--ui-plic-on-ink: #fcfcfc;--ui-plic-ok: #1a9a52;--ui-plic-blue: #1f5fc4;--ui-plic-blue-bg: rgba(0, 96, 226, 0.07);--ui-plic-violet: #5b45b8;--ui-plic-violet-bg: rgba(91, 91, 214, 0.08);--ui-plic-amber: #93600a;--ui-plic-amber-bg: rgba(232, 162, 12, 0.1);--ui-plic-green: #17804a;--ui-plic-green-bg: rgba(26, 154, 82, 0.08);--ui-plic-red: #c0363b;--ui-plic-red-bg: rgba(229, 72, 77, 0.08);--ui-plic-gray: rgba(0, 0, 0, 0.61);--ui-plic-gray-bg: rgba(0, 0, 0, 0.05);--ui-plic-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-plic-focus: rgba(0, 96, 226, 0.35);--ui-plic-ease: cubic-bezier(0.22, 1, 0.36, 1);box-sizing: border-box;width: 100%;max-width: 640px;min-width: 0;container-type: inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-plic-ink);text-align: left;-webkit-font-smoothing: antialiased}.ui-plic *, .ui-plic *::before, .ui-plic *::after{box-sizing: border-box}:where(.ui-plic) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}:where(.ui-plic) input{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;outline: none}.ui-plic button:focus-visible, .ui-plic__option:focus-visible{outline: 2px solid var(--ui-plic-focus);outline-offset: 1px}:where(.ui-plic) svg{display: block;flex: none}.ui-plic b{font-weight: 500;color: var(--ui-plic-ink)}.ui-plic p{margin: 0}.ui-plic__sr{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}.ui-plic__card{overflow: hidden;border-radius: 10px;background: var(--ui-plic-card);box-shadow: var(--ui-plic-shadow)}.ui-plic__cols{display: grid;grid-template-columns: 220px minmax(0, 1fr)}.ui-plic__side{min-width: 0;padding: 12px 8px 8px;border-right: 0.5px solid var(--ui-plic-line)}.ui-plic__side-head{display: flex;align-items: center;gap: 6px;height: 20px;padding: 0 8px}.ui-plic__title{overflow: hidden;font-weight: 500;color: var(--ui-plic-strong);white-space: nowrap;text-overflow: ellipsis}.ui-plic__total{font-size: 12px;line-height: 16px;color: var(--ui-plic-faint);font-variant-numeric: tabular-nums}.ui-plic__search{display: flex;align-items: center;gap: 6px;height: 28px;margin-top: 10px;padding: 0 8px 0 6px;border-radius: 6px;box-shadow: inset 0 0 0 0.5px var(--ui-plic-line-strong);color: var(--ui-plic-icon);cursor: text;transition: box-shadow 160ms ease}.ui-plic__search:hover{box-shadow: inset 0 0 0 0.5px rgba(0, 0, 0, 0.16)}.ui-plic__search:focus-within{outline: 2px solid var(--ui-plic-focus);outline-offset: 1px}.ui-plic__search input{flex: 1;min-width: 0;height: 100%;font-size: 13px;color: var(--ui-plic-ink);caret-color: var(--ui-plic-accent);-webkit-appearance: none;appearance: none}.ui-plic__search input::placeholder{color: var(--ui-plic-faint)}.ui-plic__search input::-webkit-search-cancel-button{-webkit-appearance: none}.ui-plic__list{position: relative;isolation: isolate;display: flex;flex-direction: column;gap: 2px;margin-top: 8px}.ui-plic__glide{position: absolute;top: 0;left: 0;right: 0;z-index: -1;border-radius: 6px;background: var(--ui-plic-fill);opacity: 0;pointer-events: none;transition: opacity 140ms ease}.ui-plic__glide[data-on]{opacity: 1}.ui-plic__glide[data-moved]{transition: transform 90ms ease-out, height 90ms ease-out, opacity 140ms ease}.ui-plic__option{position: relative;display: flex;align-items: center;gap: 8px;height: 32px;padding: 0 6px 0 8px;border-radius: 6px;color: var(--ui-plic-text);cursor: pointer;user-select: none;transition: color 140ms ease;-webkit-tap-highlight-color: transparent}.ui-plic__option::before{content: "";position: absolute;inset: 0;z-index: -1;border-radius: inherit;transition: background-color 140ms ease}.ui-plic__option:hover:not([aria-selected="true"])::before{background: var(--ui-plic-wash)}.ui-plic__option:hover, .ui-plic__option[aria-selected="true"]{color: var(--ui-plic-ink)}.ui-plic__option-title{text-align: start;flex: 1;min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis}.ui-plic__empty{height: 32px;padding: 0 8px;line-height: 32px;color: var(--ui-plic-muted)}.ui-plic__tag{flex: 0 1 auto;min-width: 0;max-width: 50%;overflow: hidden;text-overflow: ellipsis;height: 18px;padding: 0 6px;border-radius: 5px;font-size: 11px;font-weight: 500;line-height: 18px;white-space: nowrap;color: var(--ui-plic-gray);background: var(--ui-plic-gray-bg)}.ui-plic__tag[data-tone="blue"]{color: var(--ui-plic-blue);background: var(--ui-plic-blue-bg)}.ui-plic__tag[data-tone="violet"]{color: var(--ui-plic-violet);background: var(--ui-plic-violet-bg)}.ui-plic__tag[data-tone="amber"]{color: var(--ui-plic-amber);background: var(--ui-plic-amber-bg)}.ui-plic__tag[data-tone="green"]{color: var(--ui-plic-green);background: var(--ui-plic-green-bg)}.ui-plic__tag[data-tone="red"]{color: var(--ui-plic-red);background: var(--ui-plic-red-bg)}.ui-plic__main{display: grid;min-width: 0}.ui-plic__panel{grid-area: 1 / 1;min-width: 0;padding: 12px 16px 16px;animation: ui-plic-in 360ms var(--ui-plic-ease) both}.ui-plic__panel[data-out]{animation: ui-plic-out 240ms ease both;pointer-events: none}.ui-plic__panel-head{display: flex;flex-wrap: wrap;row-gap: 4px;align-items: center;gap: 8px;min-height: 20px}.ui-plic__panel-title{flex: 1 1 auto;min-width: 0;text-align: start;overflow: hidden;font-weight: 500;color: var(--ui-plic-strong);white-space: nowrap;text-overflow: ellipsis}.ui-plic__count{display: inline-flex;flex: none;align-items: center;gap: 8px;margin-left: auto;font-size: 12px;line-height: 16px;color: var(--ui-plic-muted);white-space: nowrap;font-variant-numeric: tabular-nums}.ui-plic__bars{display: inline-flex;gap: 2px}.ui-plic__bar{width: 6px;height: 6px;border-radius: 1.5px;background: var(--ui-plic-fill);transition: background-color 300ms ease}.ui-plic__bar[data-on]{background: var(--ui-plic-accent)}.ui-plic__body{margin-top: 10px !important;white-space: pre-line;text-align: start;font-size: 13px;line-height: 28px;color: var(--ui-plic-ink);overflow-wrap: anywhere}.ui-plic__glue{white-space: nowrap}.ui-plic__preview .ui-plic__glue{white-space: inherit}.ui-plic__token{position: relative;display: inline-grid;vertical-align: top;max-width: 100%;height: 22px;margin: 3px 0;padding: 0 6px;border-radius: 5px;background: var(--ui-plic-wash);box-shadow: inset 0 0 0 0.5px var(--ui-plic-line-strong);line-height: 22px;color: var(--ui-plic-ink);cursor: text;transition: background-color 200ms ease, box-shadow 200ms ease, color 200ms ease}.ui-plic__token:hover{background: var(--ui-plic-fill)}.ui-plic__token[data-filled]{background: var(--ui-plic-accent-bg);box-shadow: inset 0 0 0 0.5px transparent}.ui-plic__token:focus-within{outline: 2px solid var(--ui-plic-focus);outline-offset: 1px}.ui-plic__token[data-flash="a"]{animation: ui-plic-flash-a 900ms ease-out}.ui-plic__token[data-flash="b"]{animation: ui-plic-flash-b 900ms ease-out}.ui-plic__sizer, .ui-plic__input{grid-area: 1 / 1;min-width: 2ch;font-size: 13px;line-height: 22px;white-space: pre}.ui-plic__sizer{padding-right: 1px;font-weight: 500;visibility: hidden;overflow: hidden}.ui-plic__input{width: 100%;height: 22px;color: inherit;font-weight: 500;text-overflow: ellipsis;caret-color: var(--ui-plic-accent)}.ui-plic__input::placeholder{color: var(--ui-plic-muted);font-weight: 400;opacity: 1}.ui-plic__label{margin-top: 12px;font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-plic-muted)}.ui-plic__preview{max-height: 168px;overflow-y: auto;overscroll-behavior: contain;text-align: start;margin-top: 4px;padding: 8px 12px;border-radius: 8px;background: var(--ui-plic-well);box-shadow: inset 0 0 0 0.5px var(--ui-plic-line);font-size: 13px;line-height: 20px;color: var(--ui-plic-text);white-space: pre-wrap;overflow-wrap: anywhere}.ui-plic__fill{border-radius: 4px;color: var(--ui-plic-ink);font-weight: 500;box-decoration-break: clone;-webkit-box-decoration-break: clone}.ui-plic__fill[data-flash="a"]{animation: ui-plic-mark-a 1100ms ease-out}.ui-plic__fill[data-flash="b"]{animation: ui-plic-mark-b 1100ms ease-out}.ui-plic__hole{color: var(--ui-plic-faint)}.ui-plic__foot{display: flex;align-items: center;gap: 8px;height: 44px;padding: 0 8px 0 16px;border-top: 0.5px solid var(--ui-plic-line)}.ui-plic__caption{flex: 1;min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-plic-muted);white-space: nowrap;text-overflow: ellipsis;font-variant-numeric: tabular-nums}.ui-plic__swap{display: grid;min-width: 0}.ui-plic__swap-item{grid-area: 1 / 1;min-width: 0;overflow: hidden;text-overflow: ellipsis;animation: ui-plic-swap-in 320ms ease both}.ui-plic__swap-item[data-out]{animation: ui-plic-swap-out 220ms ease both}.ui-plic__swap-item[data-tone="ok"]{color: var(--ui-plic-ok)}.ui-plic__copy{display: inline-flex;flex: none;align-items: center;gap: 6px;height: 28px;padding: 0 10px 0 8px;border-radius: 6px;background: var(--ui-plic-card);box-shadow: var(--ui-plic-shadow);font-size: 13px;font-weight: 500;color: var(--ui-plic-strong);white-space: nowrap;transition: background-color 160ms ease}.ui-plic__copy:hover:not(:disabled){background: color-mix(in srgb, var(--ui-plic-card), #000 3%)}.ui-plic__copy-icon{display: grid;place-items: center;width: 16px;height: 16px;color: var(--ui-plic-icon);animation: ui-plic-swap-in 300ms ease both}.ui-plic__copy-icon[data-done]{color: var(--ui-plic-ok)}.ui-plic__use{position: relative;display: inline-flex;flex: 0 1 auto;min-width: 0;max-width: 60%;align-items: center;gap: 6px;height: 28px;padding: 0 8px 0 10px;border-radius: 6px;background: var(--ui-plic-ink);font-size: 13px;font-weight: 500;color: var(--ui-plic-on-ink);white-space: nowrap;transition: background-color 200ms ease, color 200ms ease}.ui-plic__use svg{transition: transform 220ms var(--ui-plic-ease)}.ui-plic__use:hover:not([aria-disabled="true"]){background: var(--ui-plic-strong)}.ui-plic__use:hover:not([aria-disabled="true"]) svg{transform: translateX(2px)}.ui-plic__use[aria-disabled="true"]{background: var(--ui-plic-fill);color: var(--ui-plic-muted);cursor: default}.ui-plic__use[data-pulse="a"]{animation: ui-plic-pulse-a 1400ms ease-out}.ui-plic__use[data-pulse="b"]{animation: ui-plic-pulse-b 1400ms ease-out}.ui-plic__use-label{min-width: 0;overflow: hidden;text-overflow: ellipsis}.ui-plic__list[data-scroll]{max-height: 400px;overflow-y: auto;overscroll-behavior: contain;padding: 3px;margin: 5px -3px -3px}.ui-plic__list[data-scroll] .ui-plic__glide{left: 3px;right: 3px}@keyframes ui-plic-in{from{opacity: 0;filter: blur(2px);transform: translateY(3px)}}@keyframes ui-plic-out{to{opacity: 0;filter: blur(2px)}}@keyframes ui-plic-swap-in{from{opacity: 0;filter: blur(2px)}}@keyframes ui-plic-swap-out{from{opacity: 1}to{opacity: 0;filter: blur(2px)}}@keyframes ui-plic-flash-a{from{background-color: var(--ui-plic-accent-flash)}}@keyframes ui-plic-flash-b{from{background-color: var(--ui-plic-accent-flash)}}@keyframes ui-plic-mark-a{from{background-color: var(--ui-plic-accent-flash);box-shadow: 0 0 0 2px var(--ui-plic-accent-flash)}to{background-color: transparent;box-shadow: 0 0 0 2px transparent}}@keyframes ui-plic-mark-b{from{background-color: var(--ui-plic-accent-flash);box-shadow: 0 0 0 2px var(--ui-plic-accent-flash)}to{background-color: transparent;box-shadow: 0 0 0 2px transparent}}@keyframes ui-plic-pulse-a{0%{box-shadow: 0 0 0 0 var(--ui-plic-pulse)}60%, 100%{box-shadow: 0 0 0 6px transparent}}@keyframes ui-plic-pulse-b{0%{box-shadow: 0 0 0 0 var(--ui-plic-pulse)}60%, 100%{box-shadow: 0 0 0 6px transparent}}@container (max-width: 540px){.ui-plic__cols{grid-template-columns: minmax(0, 1fr)}.ui-plic__side{border-right: 0;border-bottom: 0.5px solid var(--ui-plic-line)}}@container (max-width: 360px){.ui-plic__copy{width: 28px;padding: 0;justify-content: center}.ui-plic__copy-text{display: none}.ui-plic__count .ui-plic__bars{display: none}.ui-plic__panel{padding: 12px 12px 14px}.ui-plic__foot{padding-left: 12px}}@media (pointer: coarse){.ui-plic__option{height: 40px}.ui-plic__search{height: 36px}.ui-plic__copy, .ui-plic__use{height: 34px}.ui-plic__copy{padding-right: 12px}.ui-plic__foot{height: 50px}.ui-plic__body{line-height: 32px}.ui-plic__token, .ui-plic__input, .ui-plic__sizer{height: 26px;line-height: 26px}}@media (prefers-reduced-motion: reduce){.ui-plic *, .ui-plic *::before, .ui-plic *::after{animation: none !important;transition: none !important}}:where([data-reduce="1"]) .ui-plic *,:where([data-reduce="1"]) .ui-plic *::before,:where([data-reduce="1"]) .ui-plic *::after{animation: none !important;transition: none !important}:where(.dark, [data-theme="dark"]) .ui-plic{--ui-plic-card: #1c1c1e;--ui-plic-ink: rgba(255, 255, 255, 0.9);--ui-plic-strong: #ffffff;--ui-plic-text: rgba(255, 255, 255, 0.62);--ui-plic-muted: rgba(255, 255, 255, 0.46);--ui-plic-faint: rgba(255, 255, 255, 0.3);--ui-plic-icon: rgba(255, 255, 255, 0.5);--ui-plic-line: rgba(255, 255, 255, 0.08);--ui-plic-line-strong: rgba(255, 255, 255, 0.12);--ui-plic-wash: rgba(255, 255, 255, 0.04);--ui-plic-well: rgba(255, 255, 255, 0.03);--ui-plic-fill: rgba(255, 255, 255, 0.08);--ui-plic-accent: #4d8dff;--ui-plic-accent-bg: rgba(77, 141, 255, 0.14);--ui-plic-pulse: rgba(255, 255, 255, 0.25);--ui-plic-accent-flash: rgba(77, 141, 255, 0.3);--ui-plic-on-ink: #1c1c1e;--ui-plic-ok: #3ec27a;--ui-plic-blue: #8fb4ff;--ui-plic-blue-bg: rgba(77, 141, 255, 0.14);--ui-plic-violet: #b7a6f5;--ui-plic-violet-bg: rgba(130, 120, 240, 0.15);--ui-plic-amber: #f2c063;--ui-plic-amber-bg: rgba(232, 162, 12, 0.14);--ui-plic-green: #6fd69c;--ui-plic-green-bg: rgba(26, 154, 82, 0.16);--ui-plic-red: #ff9a9d;--ui-plic-red-bg: rgba(229, 72, 77, 0.15);--ui-plic-gray: rgba(255, 255, 255, 0.62);--ui-plic-gray-bg: rgba(255, 255, 255, 0.08);--ui-plic-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-plic-focus: rgba(77, 141, 255, 0.45)}:where(.dark, [data-theme="dark"]) .ui-plic__search:hover{box-shadow: inset 0 0 0 0.5px rgba(255, 255, 255, 0.18)}:where(.dark, [data-theme="dark"]) .ui-plic__copy:hover:not(:disabled){background: #232326}:where(.dark, [data-theme="dark"]) .ui-plic__use:hover:not([aria-disabled="true"]){background: #ffffff}`;

/* ---------- Demo ---------- */

const TEMPLATES: PromptTemplate[] = [
  {
    id: "meeting",
    title: "Summarize a meeting",
    category: "Notes",
    body: "Summarize the meeting below for {audience} in under {length}. Lead with the decisions, then list open questions about {topic}.",
    variables: { audience: { description: "Who reads the summary" }, length: { description: "How long it may be", default: "150 words" }, topic: { description: "What the open questions are about" } },
  },
  {
    id: "release",
    title: "Write release notes",
    category: "Product",
    body: "Write release notes for {product} {version} for {audience}. Keep the tone {tone} and group the changes into New, Improved and Fixed.",
    variables: { product: { description: "Name of the product" }, version: { description: "Version number, e.g. 2.4" }, audience: { description: "Who reads the notes" }, tone: { description: "How it should sound", default: "friendly" } },
  },
  {
    id: "error",
    title: "Explain an error",
    category: "Debug",
    body: "Explain this {language} error in plain words: {error}. Say what most likely caused it and suggest a fix that works with {framework}.",
    variables: { language: { description: "Programming language" }, error: { description: "The error message" }, framework: { description: "Framework or runtime in use" } },
  },
  {
    id: "email",
    title: "Draft a cold email",
    category: "Sales",
    body: "Draft a short cold email to {name}, {role} at {company}. Open with {hook} and ask for a 15-minute call. No more than {length}.",
    variables: { name: { description: "First name of the person" }, role: { description: "Their job title" }, company: { description: "Where they work" }, hook: { description: "Something specific about them" }, length: { description: "How long it may be", default: "120 words" } },
  },
];

/** What the demo types, round by round. */
const SCRIPT: { id: string; type: [string, string][] }[] = [
  { id: "release", type: [["product", "Relay"], ["version", "2.4"], ["audience", "existing customers"]] },
  { id: "error", type: [["language", "TypeScript"], ["error", "Cannot read properties of undefined"], ["framework", "Next.js"]] },
  { id: "meeting", type: [["audience", "the design team"], ["topic", "the onboarding flow"]] },
];

/** Types into a controlled input the way a user would, so React's onChange fires. */
function typeInto(input: HTMLInputElement, text: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

export function Demo() {
  const ref = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  const [selected, setSelected] = useState("meeting");
  // Any interaction stops the script for good.
  const stopped = useRef(false);
  useEffect(() => {
    const step = SCRIPT[round % SCRIPT.length];
    const plan: [number, () => void][] = [[round === 0 ? 700 : 900, () => setSelected(step.id)]];
    step.type.forEach(([name, text], v) => {
      for (let n = 1; n <= text.length; n++) {
        const wait = n === 1 ? (v === 0 && round === 0 ? 2500 : 520) : 55 + ((n * 37) % 40);
        plan.push([
          wait,
          () => {
            const input = ref.current?.querySelector<HTMLInputElement>(`.ui-plic__panel:not([data-out]) .ui-plic__input[data-var="${name}"]`);
            if (input) typeInto(input, text.slice(0, n));
          },
        ]);
      }
    });
    plan.push([3600, () => setRound((r) => r + 1)]);
    let i = 0;
    let timer = 0;
    const next = () => {
      if (stopped.current || i >= plan.length) return;
      timer = window.setTimeout(() => {
        if (stopped.current) return;
        plan[i][1]();
        i++;
        next();
      }, plan[i][0]);
    };
    next();
    return () => window.clearTimeout(timer);
  }, [round]);
  const stop = () => {
    stopped.current = true;
  };
  return (
    <div
      ref={ref}
      className="pli-demo"
      style={{ gridTemplateColumns: "min(620px, 100%)", placeContent: "start center", width: "100%", display: "grid" }}
      onPointerEnter={stop}
      onPointerDownCapture={stop}
      onKeyDownCapture={stop}
      onFocusCapture={stop}
    >
      <style href="pli-demo" precedence="default">{".pli-demo{height:340px}@media (width<=760px){.pli-demo{height:auto}}"}</style>
      <PromptLibrary key={round} templates={TEMPLATES} value={selected} onSelect={setSelected} onUse={() => {}} />
    </div>
  );
}
