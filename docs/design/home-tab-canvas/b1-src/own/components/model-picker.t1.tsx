// Model Picker, template 1: affectUI's Model Picker (clean style), ported one to one.
// A composer trigger that opens a model menu: each model with speed, quality and cost bars, extended thinking with
// an effort control, web search, and a foot line that eases to the shown model's latency and price.
import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useReducedMotion } from "../_shared";

export type PickerModel = {
  id: string;
  name: string;
  description?: string;
  icon?: ReactNode;
  speed?: number;
  quality?: number;
  cost?: number;
  latencyMs?: number;
  pricePerM?: number;
};
export type Effort = "low" | "medium" | "high";

export type ModelPickerProps = {
  models: PickerModel[];
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  thinking?: boolean;
  defaultThinking?: boolean;
  onThinkingChange?: (on: boolean) => void;
  webSearch?: boolean;
  defaultWebSearch?: boolean;
  onWebSearchChange?: (on: boolean) => void;
  effort?: Effort;
  defaultEffort?: Effort;
  onEffortChange?: (effort: Effort) => void;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: "start" | "end";
  side?: "bottom" | "top";
  className?: string;
};

const EFFORTS: { id: Effort; label: string }[] = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
];
const EFFORT_FACTOR: Record<Effort, number> = { low: 1.6, medium: 2.5, high: 4 }; // thinking delays the first token
const STRENGTHS = [
  { key: "speed", label: "Speed" },
  { key: "quality", label: "Quality" },
  { key: "cost", label: "Cost" },
] as const;
const easeOut = (t: number) => 1 - (1 - t) ** 4;
const level = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(5, Math.round(n))) : 0);
const pad2 = (n: number) => String(n).padStart(2, "0");
const formatDuration = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${pad2(Math.floor(s % 60))}s` : `${Math.floor(m / 60)}h ${pad2(m % 60)}m`;
};
/** Price in USD; `target` (the final value) decides the decimals, so the number does not jump while it eases. */
const formatPrice = (value: number, target: number) => {
  if (target > 0 && target < 0.01) return "<$0.01";
  const digits = Number.isInteger(target) ? 0 : 2;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
};
const finite = (n?: number) => (n !== undefined && Number.isFinite(n) ? n : undefined);
const initial = (name: string) => (name.match(/[\p{L}\p{N}]/u)?.[0] ?? "").toUpperCase();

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
    <span className="ui-mdpc__swap">
      {leaving && (
        <span key={`out-${leaving.id}`} className="ui-mdpc__swap-item" data-out="" aria-hidden="true">
          {leaving.node}
        </span>
      )}
      <span key={id} className="ui-mdpc__swap-item" dir="auto">
        {children}
      </span>
    </span>
  );
}

const STROKE = { stroke: "currentColor", strokeWidth: 1.2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const Chevron = () => (
  <svg className="ui-mdpc__chevron" width="14" height="14" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="m3 4.5 3 3 3-3" {...STROKE} />
  </svg>
);
const Check = () => (
  <svg className="ui-mdpc__check" width="16" height="16" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <path d="m3.4 7.3 2.4 2.4 4.8-5.2" {...STROKE} strokeWidth={1.3} />
  </svg>
);
const Bulb = () => (
  <svg width="16" height="16" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <path d="M5.3 10.6h3.4M5.8 12.3h2.4M7 1.7a3.9 3.9 0 0 0-2.3 7c.4.3.6.7.6 1.1v.1h3.4v-.1c0-.4.2-.8.6-1.1A3.9 3.9 0 0 0 7 1.7Z" {...STROKE} />
  </svg>
);
const Globe = () => (
  <svg width="16" height="16" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <circle cx="7" cy="7" r="5.3" {...STROKE} />
    <path d="M1.9 7h10.2M7 1.7c1.4 1.5 2 3.3 2 5.3s-.6 3.8-2 5.3c-1.4-1.5-2-3.3-2-5.3s.6-3.8 2-5.3Z" {...STROKE} />
  </svg>
);

function ModelMark({ model }: { model: PickerModel }) {
  return (
    <span className="ui-mdpc__glyph" aria-hidden="true">
      {model.icon ?? initial(model.name)}
    </span>
  );
}

const ModelOption = memo(function ModelOption({
  model,
  index,
  optionId,
  selected,
  active,
  lit,
  onPoint,
  onPick,
}: {
  model: PickerModel;
  index: number;
  optionId: string;
  selected: boolean;
  active: boolean;
  lit: boolean;
  onPoint: (i: number) => void;
  onPick: (i: number) => void;
}) {
  const rated = model.speed !== undefined || model.quality !== undefined || model.cost !== undefined;
  return (
    <div
      id={optionId}
      role="option"
      aria-selected={selected}
      aria-label={`${model.name}${model.description ? `, ${model.description}` : ""}${rated ? `. Speed ${level(model.speed ?? 0)}, quality ${level(model.quality ?? 0)}, cost ${level(model.cost ?? 0)} of 5` : ""}`}
      className="ui-mdpc__option"
      data-active={active ? "" : undefined}
      data-lit={lit ? "" : undefined}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") onPoint(index);
      }}
      onClick={() => onPick(index)}
    >
      <ModelMark model={model} />
      <span className="ui-mdpc__text">
        <span className="ui-mdpc__title">
          <span className="ui-mdpc__title-name" dir="auto" title={model.name}>
            {model.name}
          </span>
          {selected && <Check />}
        </span>
        {model.description && (
          <span className="ui-mdpc__desc" dir="auto" title={model.description}>
            {model.description}
          </span>
        )}
      </span>
      {rated ? (
        <span className="ui-mdpc__bars" aria-hidden="true">
          {STRENGTHS.map((s, c) => {
            const on = level(model[s.key] ?? 0);
            return (
              <span key={s.key} className="ui-mdpc__meter" style={{ "--c": c } as CSSProperties}>
                {[0, 1, 2, 3, 4].map((i) => (
                  <span key={i} className="ui-mdpc__seg" data-on={i < on ? "" : undefined} style={{ "--s": i } as CSSProperties} />
                ))}
              </span>
            );
          })}
        </span>
      ) : (
        <span className="ui-mdpc__varies" aria-hidden="true">
          Varies
        </span>
      )}
    </div>
  );
});

export function ModelPicker({
  models,
  value,
  defaultValue,
  onChange,
  thinking,
  defaultThinking = false,
  onThinkingChange,
  webSearch,
  defaultWebSearch = false,
  onWebSearchChange,
  effort,
  defaultEffort = "medium",
  onEffortChange,
  open,
  defaultOpen = false,
  onOpenChange,
  align = "start",
  side = "bottom",
  className,
}: ModelPickerProps) {
  const uid = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [ownValue, setOwnValue] = useState(defaultValue ?? models[0]?.id);
  const [ownThinking, setOwnThinking] = useState(defaultThinking);
  const [ownSearch, setOwnSearch] = useState(defaultWebSearch);
  const [ownEffort, setOwnEffort] = useState<Effort>(defaultEffort);
  const [ownOpen, setOwnOpen] = useState(defaultOpen);
  const current = value ?? ownValue;
  const think = thinking ?? ownThinking;
  const search = webSearch ?? ownSearch;
  const effortNow = effort ?? ownEffort;
  const isOpen = open ?? ownOpen;
  const selectedIndex = Math.max(0, models.findIndex((m) => m.id === current));
  const selected = models[selectedIndex];
  const [active, setActive] = useState(selectedIndex);
  const [pointing, setPointing] = useState(false);
  const [hint, setHint] = useState<"search" | null>(null);
  // The foot line follows the pointed model while the pointer is in the list.
  const shown = models[pointing ? active : selectedIndex] ?? selected;

  const setOpen = (next: boolean, focus?: "list" | "trigger") => {
    if (next !== isOpen) {
      if (next) {
        setActive(selectedIndex);
        setPointing(false);
      } else setHint(null);
      setOwnOpen(next);
      onOpenChange?.(next);
    }
    if (focus === "list") requestAnimationFrame(() => listRef.current?.focus({ preventScroll: true }));
    if (focus === "trigger") triggerRef.current?.focus({ preventScroll: true });
  };
  const wasOpen = useRef(isOpen);
  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      setActive(selectedIndex);
      setPointing(false);
    }
    wasOpen.current = isOpen;
  }, [isOpen, selectedIndex]);

  // Keep the menu 12px inside the viewport.
  const popRef = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    if (!isOpen) return;
    const fit = () => {
      const box = triggerRef.current?.getBoundingClientRect();
      const w = popRef.current?.offsetWidth ?? 0;
      if (!box || !w) return;
      const vw = document.documentElement.clientWidth;
      const left = align === "end" ? box.right - w : box.left;
      setShift(left < 12 ? 12 - left : left + w > vw - 12 ? Math.min(0, vw - 12 - (left + w)) : 0);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [isOpen, align]);
  useEffect(() => {
    if (!isOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  });

  const focusInside = () => rootRef.current?.contains(document.activeElement) ?? false;
  const pick = (i: number) => {
    const m = models[i];
    if (!m) return;
    setOwnValue(m.id);
    if (m.id !== current) onChange?.(m.id);
    setOpen(false, focusInside() ? "trigger" : undefined);
  };
  const toggleThinking = () => {
    setOwnThinking(!think);
    onThinkingChange?.(!think);
  };
  const toggleSearch = () => {
    setOwnSearch(!search);
    onWebSearchChange?.(!search);
  };
  const chooseEffort = (next: Effort) => {
    setOwnEffort(next);
    if (next !== effortNow) onEffortChange?.(next);
  };
  // Options are memoised: they get stable callbacks that call the current handlers.
  const handlers = useRef({ point: (_i: number) => {}, pick: (_i: number) => {} });
  handlers.current.point = (i) => {
    setActive(i);
    setPointing(true);
  };
  handlers.current.pick = (i) => pick(i);
  const onPoint = useCallback((i: number) => handlers.current.point(i), []);
  const onPick = useCallback((i: number) => handlers.current.pick(i), []);
  useEffect(() => {
    const box = listRef.current;
    const row = box?.children[active] as HTMLElement | undefined;
    if (!isOpen || !box || !row) return;
    if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
  }, [active, isOpen]);

  const onTriggerKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    setOpen(true, "list");
  };
  const onListKey = (e: KeyboardEvent) => {
    const n = models.length;
    if (!n) return;
    const go = (i: number) => {
      e.preventDefault();
      setActive(((i % n) + n) % n);
      setPointing(true);
    };
    if (e.key === "ArrowDown") go(active + 1);
    else if (e.key === "ArrowUp") go(active - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(n - 1);
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      pick(active);
    }
  };
  const segRef = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const btn = segRef.current?.querySelector<HTMLElement>(`[data-effort="${effortNow}"]`);
    if (btn) setThumb({ x: btn.offsetLeft, w: btn.offsetWidth });
  }, [effortNow, isOpen, think]);
  const onEffortKey = (e: KeyboardEvent) => {
    const i = EFFORTS.findIndex((x) => x.id === effortNow);
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = EFFORTS[(i + step + EFFORTS.length) % EFFORTS.length];
    chooseEffort(next.id);
    rootRef.current?.querySelector<HTMLElement>(`[data-effort="${next.id}"]`)?.focus();
  };
  const onRootKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && isOpen) {
      e.stopPropagation();
      setOpen(false, "trigger");
    }
  };

  const factor = think ? EFFORT_FACTOR[effortNow] : 1;
  const latency = finite(shown?.latencyMs);
  const price = finite(shown?.pricePerM);
  const toFirst = (latency ?? 0) * factor;
  const perM = price ?? 0;
  const tween = useTween({ latency: toFirst, price: perM }, 560, reduced);
  const hasStats = latency !== undefined || price !== undefined;
  let caption: ReactNode;
  let captionKey: string;
  let spoken: string;
  if (hint === "search") {
    caption = search ? "Looks things up on the web when it helps" : "Answers from what it already knows";
    captionKey = `search-${search}`;
    spoken = caption as string;
  } else if (!hasStats) {
    caption = shown?.description ?? shown?.name ?? "";
    captionKey = `plain-${shown?.id}`;
    spoken = `${shown?.name ?? ""}: ${caption}`;
  } else {
    const parts: ReactNode[] = [];
    const said: string[] = [];
    if (latency !== undefined) {
      parts.push(
        <span key="l">
          ~<b>{formatDuration(tween.latency ?? toFirst)}</b> first token
        </span>,
      );
      said.push(`about ${formatDuration(toFirst)} to the first token`);
    }
    if (price !== undefined) {
      parts.push(
        <span key="p">
          <b>{formatPrice(tween.price ?? perM, perM)}</b> / M tokens
        </span>,
      );
      said.push(`${formatPrice(perM, perM)} per million tokens`);
    }
    caption = parts.flatMap((part, i) =>
      i
        ? [
            <span key={`d${i}`} className="ui-mdpc__dot">
              {" · "}
            </span>,
            part,
          ]
        : [part],
    );
    captionKey = "stats";
    spoken = `${shown!.name}: ${said.join(", ")}`;
  }
  const activeId = models[active] ? `${uid}-opt-${active}` : undefined;

  return (
    <div
      ref={rootRef}
      className={["ui-mdpc", className].filter(Boolean).join(" ")}
      data-open={isOpen ? "" : undefined}
      data-align={align}
      data-side={side}
      onKeyDown={onRootKey}
      onBlur={(e) => {
        if (isOpen && e.relatedTarget && !rootRef.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <style href="ui-model-picker-clean" precedence="default">{CSS}</style>
      <button
        ref={triggerRef}
        type="button"
        className="ui-mdpc__trigger"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={`${uid}-menu`}
        aria-label={`Model: ${selected?.name ?? "none"}${think ? ", extended thinking" : ""}`}
        onClick={() => setOpen(!isOpen, isOpen ? undefined : "list")}
        onKeyDown={onTriggerKey}
      >
        {selected && <ModelMark model={selected} />}
        <span className="ui-mdpc__name" title={selected?.name}>
          <Swap id={selected?.id ?? "none"}>{selected?.name ?? "Choose a model"}</Swap>
        </span>
        <span className="ui-mdpc__flag" data-on={think ? "" : undefined} aria-hidden="true">
          <span>
            <Bulb />
          </span>
        </span>
        <Chevron />
      </button>
      <div id={`${uid}-menu`} ref={popRef} className="ui-mdpc__pop" style={shift ? { translate: `${shift}px 0` } : undefined} role="dialog" aria-label="Model settings" inert={!isOpen}>
        <div className="ui-mdpc__card">
          <div className="ui-mdpc__head" aria-hidden="true">
            <span>Model</span>
            <span className="ui-mdpc__cols">
              {STRENGTHS.map((s) => (
                <span key={s.key}>{s.label}</span>
              ))}
            </span>
          </div>
          {models.length === 0 && <div className="ui-mdpc__empty">No models available</div>}
          <div
            ref={listRef}
            className="ui-mdpc__list"
            role="listbox"
            aria-label="Model"
            tabIndex={0}
            aria-activedescendant={isOpen ? activeId : undefined}
            data-pointing={pointing ? "" : undefined}
            onKeyDown={onListKey}
            onPointerLeave={() => setPointing(false)}
          >
            {models.map((m, i) => (
              <ModelOption
                key={m.id}
                model={m}
                index={i}
                optionId={`${uid}-opt-${i}`}
                selected={i === selectedIndex}
                active={i === active}
                lit={m.id === shown?.id}
                onPoint={onPoint}
                onPick={onPick}
              />
            ))}
          </div>
          <div className="ui-mdpc__settings">
            <button type="button" role="switch" aria-checked={think} className="ui-mdpc__toggle" onClick={toggleThinking}>
              <span className="ui-mdpc__toggle-icon">
                <Bulb />
              </span>
              <span className="ui-mdpc__toggle-label">Extended thinking</span>
              <span className="ui-mdpc__switch" aria-hidden="true" />
            </button>
            <div className="ui-mdpc__fold" data-open={think ? "" : undefined} inert={!think}>
              <div className="ui-mdpc__clip">
                <div className="ui-mdpc__effort">
                  <span className="ui-mdpc__effort-label" id={`${uid}-effort`}>
                    Effort
                  </span>
                  <div
                    ref={segRef}
                    className="ui-mdpc__segmented"
                    role="radiogroup"
                    aria-labelledby={`${uid}-effort`}
                    style={thumb ? ({ "--x": `${thumb.x}px`, "--w": `${thumb.w}px` } as CSSProperties) : undefined}
                    onKeyDown={onEffortKey}
                  >
                    <span className="ui-mdpc__thumb" aria-hidden="true" />
                    {EFFORTS.map((x) => (
                      <button
                        key={x.id}
                        type="button"
                        role="radio"
                        aria-checked={x.id === effortNow}
                        tabIndex={x.id === effortNow ? 0 : -1}
                        data-effort={x.id}
                        className="ui-mdpc__seg-btn"
                        onClick={() => chooseEffort(x.id)}
                      >
                        {x.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={search}
              className="ui-mdpc__toggle"
              onClick={toggleSearch}
              onPointerEnter={(e) => e.pointerType === "mouse" && setHint("search")}
              onPointerLeave={() => setHint(null)}
              onFocus={() => setHint("search")}
              onBlur={() => setHint(null)}
            >
              <span className="ui-mdpc__toggle-icon">
                <Globe />
              </span>
              <span className="ui-mdpc__toggle-label">Web search</span>
              <span className="ui-mdpc__switch" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="ui-mdpc__foot">
          <span className="ui-mdpc__caption" aria-hidden="true">
            <Swap id={captionKey}>{caption}</Swap>
          </span>
          <span className="ui-mdpc__keys" aria-hidden="true">
            <kbd>↑↓</kbd>
            <kbd>↵</kbd>
          </span>
          <span className="ui-mdpc__sr" aria-live="polite">
            {isOpen ? spoken : ""}
          </span>
        </div>
      </div>
    </div>
  );
}

const CSS = `
.ui-mdpc{--ui-mdpc-card: #ffffff;--ui-mdpc-strong: #000000;--ui-mdpc-ink: rgba(0, 0, 0, 0.88);--ui-mdpc-text: rgba(0, 0, 0, 0.61);--ui-mdpc-muted: rgba(0, 0, 0, 0.45);--ui-mdpc-faint: rgba(0, 0, 0, 0.27);--ui-mdpc-icon: rgba(0, 0, 0, 0.447);--ui-mdpc-line: rgba(0, 0, 0, 0.06);--ui-mdpc-line-strong: rgba(0, 0, 0, 0.1);--ui-mdpc-fill: rgba(0, 0, 0, 0.06);--ui-mdpc-wash: rgba(0, 0, 0, 0.03);--ui-mdpc-bar: rgba(0, 0, 0, 0.2);--ui-mdpc-bar-off: rgba(0, 0, 0, 0.06);--ui-mdpc-switch: rgba(0, 0, 0, 0.1);--ui-mdpc-knob: #ffffff;--ui-mdpc-accent: rgba(0, 96, 226, 0.765);--ui-mdpc-focus: rgba(0, 96, 226, 0.35);--ui-mdpc-shadow-tile: 0 0 0 0.5px rgba(0, 0, 0, 0.1), 0 1px 1px -1px rgba(0, 0, 0, 0.1);--ui-mdpc-shadow-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.16), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-mdpc-ease: cubic-bezier(0.32, 0.72, 0.24, 1);position: relative;display: inline-block;max-width: 100%;min-width: 0;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-mdpc-ink);text-align: left;-webkit-font-smoothing: antialiased}
.ui-mdpc *, .ui-mdpc *::before, .ui-mdpc *::after{box-sizing: border-box}
:where(.ui-mdpc) button{appearance: none;margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}
.ui-mdpc button:focus-visible{outline: 2px solid var(--ui-mdpc-focus);outline-offset: 1px}
.ui-mdpc svg{display: block;flex: none}
.ui-mdpc b{font-weight: 500;color: var(--ui-mdpc-ink)}
.ui-mdpc__sr{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}
.ui-mdpc__trigger{display: inline-flex;align-items: center;gap: 6px;max-width: 100%;height: 28px;padding: 0 6px 0 6px;border-radius: 6px;font-weight: 500;color: var(--ui-mdpc-text);white-space: nowrap;transition: background-color 160ms ease, color 160ms ease}
.ui-mdpc__trigger:hover, .ui-mdpc[data-open] .ui-mdpc__trigger{background: var(--ui-mdpc-wash);color: var(--ui-mdpc-ink)}
.ui-mdpc__trigger .ui-mdpc__glyph{width: 18px;height: 18px;border-radius: 5px;font-size: 10px}
.ui-mdpc__trigger .ui-mdpc__glyph > svg{width: 10px;height: 10px}
.ui-mdpc__name{display: grid;min-width: 0}
.ui-mdpc__chevron{margin-left: -2px;color: var(--ui-mdpc-icon);transition: transform 300ms var(--ui-mdpc-ease)}
.ui-mdpc[data-open] .ui-mdpc__chevron{transform: rotate(180deg)}
.ui-mdpc__flag{display: grid;grid-template-columns: 0fr;margin-left: -6px;opacity: 0;color: var(--ui-mdpc-accent);transition: grid-template-columns 360ms var(--ui-mdpc-ease), margin 360ms var(--ui-mdpc-ease), opacity 220ms ease}
.ui-mdpc__flag > span{min-width: 0;overflow: hidden}
.ui-mdpc__flag[data-on]{grid-template-columns: 1fr;margin-left: -2px;opacity: 1;transition: grid-template-columns 360ms var(--ui-mdpc-ease), margin 360ms var(--ui-mdpc-ease), opacity 280ms ease 80ms}
.ui-mdpc__glyph{display: grid;flex: none;place-items: center;width: 20px;height: 20px;overflow: hidden;border-radius: 5px;background: var(--ui-mdpc-card);box-shadow: var(--ui-mdpc-shadow-tile);font-size: 10px;font-weight: 500;line-height: 1;color: var(--ui-mdpc-strong)}
.ui-mdpc__glyph > svg, .ui-mdpc__glyph > img{width: 12px;height: 12px}
.ui-mdpc__pop{position: absolute;z-index: 30;top: calc(100% + 6px);left: 0;width: min(320px, calc(100vw - 32px));container-type: inline-size;border-radius: 10px;background: var(--ui-mdpc-card);box-shadow: var(--ui-mdpc-shadow-pop);transform-origin: top left;opacity: 0;visibility: hidden;transform: translateY(-4px) scale(0.96);transition: opacity 160ms ease, transform 220ms var(--ui-mdpc-ease), visibility 0s linear 220ms}
.ui-mdpc[data-align="end"] .ui-mdpc__pop{left: auto;right: 0;transform-origin: top right}
.ui-mdpc[data-side="top"] .ui-mdpc__pop{top: auto;bottom: calc(100% + 6px);transform-origin: bottom left;transform: translateY(4px) scale(0.96)}
.ui-mdpc[data-side="top"][data-align="end"] .ui-mdpc__pop{transform-origin: bottom right}
.ui-mdpc[data-open] .ui-mdpc__pop{opacity: 1;visibility: visible;transform: none;transition: opacity 200ms ease, transform 320ms var(--ui-mdpc-ease), visibility 0s}
.ui-mdpc__card{padding: 4px}
.ui-mdpc__head{display: flex;align-items: center;justify-content: space-between;gap: 12px;height: 28px;padding: 4px 8px 0;font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-mdpc-muted)}
.ui-mdpc__cols{display: grid;grid-template-columns: repeat(3, 40px);gap: 8px}
.ui-mdpc__cols > span{display: flex;justify-content: center;white-space: nowrap}
.ui-mdpc__list{display: grid;gap: 0;border-radius: 6px;outline: none;position: relative;max-height: min(360px, 50vh);overflow-y: auto;overscroll-behavior: contain}
.ui-mdpc__empty{padding: 14px 8px;font-size: 12px;line-height: 16px;color: var(--ui-mdpc-muted);text-align: center}
.ui-mdpc__option{display: flex;align-items: center;gap: 10px;min-height: 44px;padding: 6px 8px;border-radius: 6px;cursor: pointer;transition: background-color 90ms ease-out, opacity 200ms ease}
.ui-mdpc__list[data-pointing] .ui-mdpc__option[data-active]{background: var(--ui-mdpc-fill)}
.ui-mdpc__list:focus-visible{outline: none}
.ui-mdpc__list:focus-visible .ui-mdpc__option[data-active]{background: var(--ui-mdpc-fill);box-shadow: inset 0 0 0 1px var(--ui-mdpc-focus)}
.ui-mdpc__list[data-pointing] .ui-mdpc__option:not([data-active]){opacity: 0.55}
.ui-mdpc__text{display: grid;flex: 1;min-width: 0}
.ui-mdpc__title{display: flex;align-items: center;gap: 4px;min-width: 0;font-weight: 500;color: var(--ui-mdpc-strong)}
.ui-mdpc__title-name{min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis}
.ui-mdpc__check{color: var(--ui-mdpc-accent);animation: ui-mdpc-pop 320ms var(--ui-mdpc-ease) both}
.ui-mdpc__desc{overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-mdpc-text);white-space: nowrap;text-overflow: ellipsis}
.ui-mdpc__bars{display: grid;flex: none;grid-template-columns: repeat(3, 40px);gap: 8px}
.ui-mdpc__meter{display: grid;grid-template-columns: repeat(5, 1fr);gap: 2px;height: 4px}
.ui-mdpc__seg{border-radius: 1px;background: var(--ui-mdpc-bar-off);transition: background-color 180ms ease, transform 260ms var(--ui-mdpc-ease)}
.ui-mdpc__seg[data-on]{background: var(--ui-mdpc-bar)}
.ui-mdpc__option[data-lit] .ui-mdpc__seg[data-on]{background: var(--ui-mdpc-accent);transition-delay: calc(var(--c) * 70ms + var(--s) * 45ms);animation: ui-mdpc-fill 360ms var(--ui-mdpc-ease) both;animation-delay: calc(var(--c) * 70ms + var(--s) * 45ms)}
.ui-mdpc__varies{flex: none;width: 136px;font-size: 12px;line-height: 16px;color: var(--ui-mdpc-muted);text-align: center}
.ui-mdpc__settings{margin: 4px -4px 0;padding: 4px 4px 0;border-top: 0.5px solid var(--ui-mdpc-line)}
.ui-mdpc__toggle{display: flex;align-items: center;gap: 10px;width: 100%;height: 32px;padding: 0 8px;border-radius: 6px;color: var(--ui-mdpc-ink);transition: background-color 90ms ease-out}
.ui-mdpc__toggle:hover{background: var(--ui-mdpc-fill)}
.ui-mdpc__toggle-icon{display: grid;flex: none;place-items: center;width: 20px;color: var(--ui-mdpc-icon);transition: color 200ms ease}
.ui-mdpc__toggle[aria-checked="true"] .ui-mdpc__toggle-icon{color: var(--ui-mdpc-ink)}
.ui-mdpc__toggle-label{flex: 1;min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis}
.ui-mdpc__switch{position: relative;flex: none;width: 26px;height: 16px;border-radius: 5px;background: var(--ui-mdpc-switch);transition: background-color 220ms ease}
.ui-mdpc__switch::after{content: "";position: absolute;top: 2px;left: 2px;width: 12px;height: 12px;border-radius: 3.5px;background: var(--ui-mdpc-knob);box-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 2px rgba(0, 0, 0, 0.16);transition: transform 280ms var(--ui-mdpc-ease)}
.ui-mdpc__toggle[aria-checked="true"] .ui-mdpc__switch{background: var(--ui-mdpc-accent)}
.ui-mdpc__toggle[aria-checked="true"] .ui-mdpc__switch::after{transform: translateX(10px)}
.ui-mdpc__fold{display: grid;grid-template-rows: 0fr;opacity: 0;transition: grid-template-rows 420ms var(--ui-mdpc-ease), opacity 220ms ease}
.ui-mdpc__fold[data-open]{grid-template-rows: 1fr;opacity: 1;transition: grid-template-rows 420ms var(--ui-mdpc-ease), opacity 320ms ease 100ms}
.ui-mdpc__clip{min-height: 0;overflow: hidden}
.ui-mdpc__effort{display: flex;align-items: center;gap: 10px;padding: 2px 8px 6px 38px}
.ui-mdpc__effort-label{flex: 1;min-width: 0;color: var(--ui-mdpc-text)}
.ui-mdpc__segmented{position: relative;display: flex;flex: none;gap: 4px}
.ui-mdpc__thumb{position: absolute;top: 0;bottom: 0;left: 0;width: var(--w, 0);border-radius: 5px;background: var(--ui-mdpc-fill);transform: translateX(var(--x, 0));transition: transform 220ms var(--ui-mdpc-ease), width 220ms var(--ui-mdpc-ease)}
.ui-mdpc__seg-btn{position: relative;height: 22px;padding: 0 7px;border-radius: 5px;box-shadow: inset 0 0 0 0.5px var(--ui-mdpc-line);font-size: 12px;font-weight: 500;line-height: 16px;color: var(--ui-mdpc-text);text-align: center !important;transition: color 160ms ease, background-color 160ms ease}
.ui-mdpc__seg-btn[aria-checked="true"]{color: var(--ui-mdpc-ink)}
.ui-mdpc__seg-btn[aria-checked="false"]:hover{background: var(--ui-mdpc-wash);color: var(--ui-mdpc-ink)}
.ui-mdpc__foot{display: flex;align-items: center;gap: 8px;min-height: 36px;padding: 6px 8px 6px 12px;border-top: 0.5px solid var(--ui-mdpc-line)}
.ui-mdpc__caption{flex: 1;min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-mdpc-muted);white-space: nowrap;font-variant-numeric: tabular-nums}
.ui-mdpc__dot{color: var(--ui-mdpc-faint)}
.ui-mdpc__swap{display: grid;min-width: 0}
.ui-mdpc__swap-item{grid-area: 1 / 1;min-width: 0;overflow: hidden;text-overflow: ellipsis;white-space: nowrap;animation: ui-mdpc-swap-in 320ms ease both}
.ui-mdpc__swap-item[data-out]{animation: ui-mdpc-swap-out 220ms ease both}
.ui-mdpc__caption .ui-mdpc__swap-item{display: -webkit-box;white-space: normal;text-overflow: clip;overflow-wrap: anywhere;-webkit-line-clamp: 2;-webkit-box-orient: vertical}
.ui-mdpc__keys{display: flex;flex: none;gap: 2px}
.ui-mdpc__keys kbd{display: grid;place-items: center;min-width: 20px;height: 20px;padding: 0 5px;border-radius: 5px;box-shadow: inset 0 0 0 0.5px var(--ui-mdpc-line-strong);font-family: inherit;font-size: 11px;font-weight: 500;line-height: 16px;color: var(--ui-mdpc-muted)}
@keyframes ui-mdpc-swap-in{from{opacity: 0;filter: blur(2px)}
}
@keyframes ui-mdpc-swap-out{from{opacity: 1}
to{opacity: 0;filter: blur(2px)}
}
@keyframes ui-mdpc-pop{from{opacity: 0;transform: scale(0.6)}
}
@keyframes ui-mdpc-fill{0%{transform: scaleY(1)}
45%{transform: scaleY(1.6)}
100%{transform: scaleY(1)}
}
@container (max-width: 300px){.ui-mdpc__option .ui-mdpc__glyph{display: none}
.ui-mdpc__keys{display: none}
.ui-mdpc__effort{padding-left: 8px}
}
@media (pointer: coarse){.ui-mdpc__trigger{height: 34px}
.ui-mdpc__option{min-height: 52px}
.ui-mdpc__toggle{height: 40px}
.ui-mdpc__seg-btn{height: 30px;padding: 0 10px}
.ui-mdpc__keys{display: none}
}
@media (prefers-reduced-motion: reduce){.ui-mdpc *, .ui-mdpc *::before, .ui-mdpc *::after{animation: none !important;transition: none !important}
}
:where([data-reduce="1"]) .ui-mdpc *, :where([data-reduce="1"]) .ui-mdpc *::before, :where([data-reduce="1"]) .ui-mdpc *::after{animation: none !important;transition: none !important}
:where(.dark, [data-theme="dark"]) .ui-mdpc{--ui-mdpc-card: #1c1c1e;--ui-mdpc-strong: #ffffff;--ui-mdpc-ink: rgba(255, 255, 255, 0.9);--ui-mdpc-text: rgba(255, 255, 255, 0.62);--ui-mdpc-muted: rgba(255, 255, 255, 0.46);--ui-mdpc-faint: rgba(255, 255, 255, 0.3);--ui-mdpc-icon: rgba(255, 255, 255, 0.5);--ui-mdpc-line: rgba(255, 255, 255, 0.08);--ui-mdpc-line-strong: rgba(255, 255, 255, 0.12);--ui-mdpc-fill: rgba(255, 255, 255, 0.08);--ui-mdpc-wash: rgba(255, 255, 255, 0.04);--ui-mdpc-bar: rgba(255, 255, 255, 0.24);--ui-mdpc-bar-off: rgba(255, 255, 255, 0.08);--ui-mdpc-switch: rgba(255, 255, 255, 0.14);--ui-mdpc-knob: #ffffff;--ui-mdpc-accent: #4d8dff;--ui-mdpc-focus: rgba(77, 141, 255, 0.5);--ui-mdpc-shadow-tile: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 1px 2px rgba(0, 0, 0, 0.4);--ui-mdpc-shadow-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6), 0 1px 2px 0 rgba(0, 0, 0, 0.4)}
:where(.dark, [data-theme="dark"]) .ui-mdpc__glyph{background: #2a2a2d}
`;

/* Demo: a composer with the picker. It opens, points at Opus, Haiku and Opus again, turns on extended thinking
   with high effort, picks Opus, then starts over, until you touch it. */

const Sparkle = () => (
  <svg viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M6 1.5 7.1 4.9 10.5 6 7.1 7.1 6 10.5 4.9 7.1 1.5 6 4.9 4.9Z" fill="currentColor" />
  </svg>
);

const MODELS: PickerModel[] = [
  { id: "opus", name: "Opus 5.5", description: "Hardest problems", speed: 2, quality: 5, cost: 5, latencyMs: 2100, pricePerM: 25 },
  { id: "sonnet", name: "Sonnet 5.5", description: "Everyday work", speed: 4, quality: 4, cost: 3, latencyMs: 900, pricePerM: 15 },
  { id: "haiku", name: "Haiku 5.5", description: "Quick and light", speed: 5, quality: 3, cost: 1, latencyMs: 400, pricePerM: 4 },
  { id: "auto", name: "Auto", description: "Picks per message", icon: <Sparkle /> },
];

const DEMO_CSS = `.mdp-demo{grid-template-columns:min(360px,100%);place-content:start center;width:100%;height:470px;font-family:Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:grid}
.mdp-demo__composer{background:#fff;border-radius:18px;padding:12px 10px 8px;box-shadow:0 0 0 1px #ececec,0 1px 2px #0000000a}
.mdp-demo__text{color:#8f8f8f;padding:0 6px 14px;font-size:13.5px;line-height:20px}
.mdp-demo__bar{justify-content:space-between;align-items:center;gap:8px;display:flex}
.mdp-demo__send{color:#fff;background:#171717;border-radius:50%;place-items:center;width:30px;height:30px;display:grid}
:where(.dark,[data-theme=dark]) .mdp-demo__composer{background:#19191b;box-shadow:0 0 0 1px #2a2a2e}
:where(.dark,[data-theme=dark]) .mdp-demo__send{color:#171717;background:#ededed}
.mdp-demo--clean .mdp-demo__composer{border-radius:10px;padding:14px 10px 10px;box-shadow:0 0 0 .5px #0000000f,0 1px 1px -1px #0000001a,0 1px 2px #0000000d}
.mdp-demo--clean .mdp-demo__text{color:#00000045;padding:0 4px 14px;font-size:13px}
.mdp-demo--clean .mdp-demo__send{color:#fcfcfc;background:#000000e0;border-radius:6px;width:28px;height:28px}
:where(.dark,[data-theme=dark]) .mdp-demo--clean .mdp-demo__composer{background:#1c1c1e;box-shadow:0 0 0 .5px #ffffff1a,0 1px 2px #0006}
:where(.dark,[data-theme=dark]) .mdp-demo--clean .mdp-demo__text{color:#ffffff4d}
:where(.dark,[data-theme=dark]) .mdp-demo--clean .mdp-demo__send{color:#161618;background:#ffffffeb}`;

export function Demo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  const [open, setOpen] = useState(false);
  const stopped = useRef(false);
  const scripted = useRef(false); // events the demo fires itself must not stop it
  useEffect(() => {
    const find = (selector: string) => rootRef.current?.querySelector<HTMLElement>(selector) ?? null;
    const fire = (el: Element | null, type: string, init: PointerEventInit = {}) => {
      if (!el) return;
      scripted.current = true;
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse", ...init }));
      scripted.current = false;
    };
    const option = (n: number) => find(`.ui-mdpc__option:nth-child(${n})`);
    const point = (n: number) => () => fire(option(n), "pointerover");
    const leave = () => fire(find(".ui-mdpc__option[data-active]"), "pointerout", { relatedTarget: find(".ui-mdpc__settings") });
    const steps: [number, () => void][] = [
      [700, () => setOpen(true)],
      [800, point(1)],
      [2800, point(3)],
      [1200, point(1)],
      [
        1300,
        () => {
          leave();
          find(".ui-mdpc__toggle")?.click();
        },
      ],
      [1400, () => find(`[data-effort="high"]`)?.click()],
      [1400, point(1)],
      [1100, () => option(1)?.click()],
      [3200, () => setRound((r) => r + 1)],
    ];
    let i = 0;
    let timer = 0;
    const next = () => {
      if (stopped.current || i >= steps.length) return;
      timer = window.setTimeout(() => {
        if (stopped.current) return;
        steps[i][1]();
        i++;
        next();
      }, steps[i][0]);
    };
    next();
    return () => window.clearTimeout(timer);
  }, [round]);
  const stop = () => {
    if (!scripted.current) stopped.current = true;
  };
  return (
    <div
      ref={rootRef}
      className="mdp-demo mdp-demo--clean"
      onPointerEnter={stop}
      onPointerDownCapture={stop}
      onKeyDownCapture={stop}
      onFocusCapture={stop}
      onClick={(e) => (e.target as HTMLElement).closest(".ui-mdpc__pop") && e.stopPropagation()}
    >
      <style href="mdp-demo-t1" precedence="default">{DEMO_CSS}</style>
      <div className="mdp-demo__composer">
        <div className="mdp-demo__text">Ask anything…</div>
        <div className="mdp-demo__bar">
          <ModelPicker key={round} models={MODELS} defaultValue="sonnet" open={open} onOpenChange={setOpen} />
          <span className="mdp-demo__send" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 14 14" fill="none">
              <path d="M7 11.5v-9M3.2 6.3 7 2.5l3.8 3.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
      </div>
    </div>
  );
}
