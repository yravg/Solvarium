// Context Window, template 1: affectUI's Context Window (clean style), ported one to one.
// How full a model's context is: a big token count, a field of cells coloured by part, and a list of parts.
// Hover a part to light its cells, open a part to remove attached items, compact the conversation to free space.
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useReducedMotion } from "../_shared";

export type ContextItem = { id: string; label: string; tokens: number };

export type ContextPart = {
  id: string;
  label: string;
  tokens?: number;
  items?: ContextItem[];
  color?: string;
  locked?: boolean;
  compact?: boolean | number;
};

export type ContextWindowProps = {
  parts: ContextPart[];
  limit: number;
  title?: string;
  model?: string;
  modelIcon?: ReactNode;
  onRemoveItem?: (partId: string, itemId: string) => void;
  onCompact?: (partId: string) => void | Promise<void>;
  action?: { label: string; onClick: () => void };
  warnAt?: number;
  cells?: number;
  columns?: number;
  className?: string;
};

type Part = ContextPart & { tokens: number; color: string };

const COLORS = ["var(--ui-cwc-c1)", "var(--ui-cwc-c2)", "var(--ui-cwc-c3)", "var(--ui-cwc-c4)", "var(--ui-cwc-c5)", "var(--ui-cwc-c6)"];
const safe = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0);
const compactNum = (v: unknown) => {
  const n = safe(v);
  return n >= 99995e4 ? `${(n / 1e9).toFixed(1)}B` : n >= 999950 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : `${Math.round(n)}`;
};
/** Like compactNum but "200K", not "200.0K". */
const short = (v: unknown) => compactNum(v).replace(/\.0(?=[KMB]$)/, "");
const full = (v: unknown) => Math.round(safe(v)).toLocaleString("en-US");
const easeOutQuart = (t: number) => 1 - (1 - t) ** 4;
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** Numbers that count to their new value over `ms`. */
function useTween(target: Record<string, number>, ms: number) {
  const [value, setValue] = useState(target);
  const current = useRef(target);
  const key = JSON.stringify(target);
  const reduced = useReducedMotion();
  useEffect(() => {
    const to: Record<string, number> = JSON.parse(key);
    const from = { ...current.current };
    if (reduced || Object.keys(to).every((k) => from[k] === to[k])) {
      current.current = to;
      setValue(to);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const e = easeOutQuart(t);
      const next: Record<string, number> = {};
      for (const k in to) next[k] = (from[k] ?? to[k]) + (to[k] - (from[k] ?? to[k])) * e;
      current.current = next;
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [key, ms]);
  return value;
}

/** Crossfades its content whenever `id` changes. */
function Swap({ id, tone, children }: { id: string; tone?: string; children: ReactNode }) {
  const last = useRef({ id, tone, node: children });
  const [shown, setShown] = useState(id);
  const [out, setOut] = useState<{ id: string; tone?: string; node: ReactNode } | null>(null);
  if (shown !== id) {
    setShown(id);
    setOut(last.current);
  }
  last.current = { id, tone, node: children };
  useEffect(() => {
    if (!out) return;
    const t = window.setTimeout(() => setOut(null), 260);
    return () => window.clearTimeout(t);
  }, [out]);
  return (
    <span className="ui-cwc__swap">
      {out && (
        <span key={`out-${out.id}`} className="ui-cwc__swap-item" data-out="" data-tone={out.tone} aria-hidden="true">
          {out.node}
        </span>
      )}
      <span key={id} className="ui-cwc__swap-item" data-tone={tone}>
        {children}
      </span>
    </span>
  );
}

const STROKE = { stroke: "currentColor", strokeWidth: 1.1, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const Chevron = () => (
  <svg className="ui-cwc__chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="m5 6.75 3 3 3-3" {...STROKE} />
  </svg>
);
const Cross = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="m5 5 6 6m0-6-6 6" {...STROKE} />
  </svg>
);
const Check = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="m2.6 6.3 2.2 2.2 4.6-5" {...STROKE} strokeWidth={1.3} />
  </svg>
);
const CompactIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d={"M6 1.5v3m0 0L4.6 3.1M6 4.5l1.4-1.4M6 10.5v-3m0 0L4.6 8.9M6 7.5l1.4 1.4M2 6h8"} {...STROKE} />
  </svg>
);
const Arrow = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M3.5 8h9M9 4.5 12.5 8 9 11.5" {...STROKE} />
  </svg>
);

const Items = memo(function Items({
  partId,
  items,
  leaving,
  onRemove,
}: {
  partId: string;
  items: ContextItem[];
  leaving: Record<string, boolean>;
  onRemove: (partId: string, itemId: string) => void;
}) {
  return (
    <ul className="ui-cwc__items">
      {items.length === 0 && <li className="ui-cwc__empty">Nothing attached</li>}
      {items.map((item) => (
        <li key={item.id} className="ui-cwc__fold ui-cwc__fold--item" data-open={leaving[`${partId}/${item.id}`] ? undefined : ""}>
          <div className="ui-cwc__clip">
            <div className="ui-cwc__item">
              <span className="ui-cwc__item-label" title={item.label} dir="auto">{item.label}</span>
              <span className="ui-cwc__item-value" title={`${full(item.tokens)} tokens`}>{compactNum(item.tokens)}</span>
              <button type="button" className="ui-cwc__remove" aria-label={`Remove ${item.label}`} onClick={() => onRemove(partId, item.id)}>
                <Cross />
              </button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
});

export function ContextWindow({
  parts,
  limit,
  title = "Context window",
  model,
  modelIcon,
  onRemoveItem,
  onCompact,
  action,
  warnAt = 0.8,
  cells = 216,
  columns = 36,
  className,
}: ContextWindowProps) {
  const id = useId();
  const reduced = useReducedMotion();
  const [removed, setRemoved] = useState<Record<string, boolean>>({});
  const [compacted, setCompacted] = useState<Record<string, number>>({});
  const [leaving, setLeaving] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: number; amount: number } | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Without onRemoveItem the component removes items itself.
  const visibleItems = useMemo(
    () => Object.fromEntries(parts.map((p) => [p.id, p.items?.filter((item) => onRemoveItem || !removed[`${p.id}/${item.id}`])])),
    [parts, removed, onRemoveItem],
  );
  const list: Part[] = parts.map((p, i) => {
    const items = visibleItems[p.id];
    const tokens = items ? items.reduce((s, item) => s + safe(item.tokens), 0) : safe(p.tokens);
    return { ...p, items, tokens: compacted[p.id] !== undefined && !onCompact ? Math.min(tokens, compacted[p.id]) : tokens, color: p.color ?? COLORS[i % COLORS.length] };
  });
  const used = list.reduce((s, p) => s + p.tokens, 0);
  const max = safe(limit);
  const ratio = max > 0 ? used / max : 0;
  const level = ratio >= 0.95 ? "full" : ratio >= warnAt ? "warn" : "ok";
  const hotPart = list.find((p) => p.id === hot) ?? null;
  const targets: Record<string, number> = { "#used": used, "#figure": hotPart ? hotPart.tokens : used };
  for (const p of list) targets[p.id] = p.tokens;
  const shown = useTween(targets, 640);

  // Each part fills cells in order; a part with any tokens gets at least one cell.
  const perCell = max / cells;
  const field: (number | null)[] = Array(cells).fill(null);
  let sum = 0;
  let filled = 0;
  if (max > 0)
    list.forEach((p, i) => {
      sum += p.tokens;
      const end = Math.min(cells, Math.max(p.tokens > 0 ? filled + 1 : filled, Math.round(sum / perCell)));
      for (let c = filled; c < end; c++) field[c] = i;
      filled = end;
    });

  const removeItem = async (partId: string, itemId: string) => {
    const key = `${partId}/${itemId}`;
    setLeaving((l) => ({ ...l, [key]: true }));
    if (!reduced) await wait(240);
    if (!mounted.current) return;
    setLeaving(({ [key]: _, ...rest }) => rest);
    if (onRemoveItem) onRemoveItem(partId, itemId);
    else setRemoved((r) => ({ ...r, [key]: true }));
  };
  const removeRef = useRef(removeItem);
  removeRef.current = removeItem;
  const onRemove = useCallback((partId: string, itemId: string) => removeRef.current(partId, itemId), []);

  const [doneAt, setDoneAt] = useState<Record<string, number>>({});
  const [flash, setFlash] = useState<{ id: string; leaving: boolean } | null>(null);
  const waitingFor = useRef<{ id: string; before: number } | null>(null);
  const compact = async (p: Part) => {
    if (busy) return;
    setBusy(p.id);
    const before = p.tokens;
    await Promise.all([Promise.resolve(onCompact?.(p.id)).catch(() => {}), wait(reduced ? 0 : 1300)]);
    if (!mounted.current) return;
    setBusy(null);
    setDoneAt((d) => ({ ...d, [p.id]: before }));
    setFlash({ id: p.id, leaving: false });
    // With onCompact the parent sends the smaller part; the saving is shown once it arrives.
    if (onCompact) waitingFor.current = { id: p.id, before };
    else {
      const keep = typeof p.compact === "number" ? p.compact : 0.3;
      const after = Math.round(before * keep);
      setCompacted((c) => ({ ...c, [p.id]: after }));
      setDoneAt((d) => ({ ...d, [p.id]: after }));
      setSaved({ id: Date.now(), amount: before - after });
    }
  };
  const pending = waitingFor.current ? list.find((p) => p.id === waitingFor.current?.id)?.tokens ?? 0 : 0;
  useEffect(() => {
    const w = waitingFor.current;
    if (!w || pending >= w.before) return;
    waitingFor.current = null;
    setDoneAt((d) => ({ ...d, [w.id]: pending }));
    setSaved({ id: Date.now(), amount: w.before - pending });
  }, [pending]);
  useEffect(() => {
    if (!saved) return;
    const t = window.setTimeout(() => setSaved(null), 3200);
    return () => window.clearTimeout(t);
  }, [saved]);

  const free = Math.max(0, max - used);
  let caption: ReactNode = (
    <>
      {short(free)}
      {" free"}
    </>
  );
  let captionId = "rest";
  let tone: string | undefined;
  if (busy) {
    caption = (
      <span className="ui-cwc__shimmer" data-text="Compacting…">
        Compacting…
      </span>
    );
    captionId = "busy";
  } else if (hotPart) {
    caption = (
      <span className="ui-cwc__hot">
        <b dir="auto">{hotPart.label}</b>
        <span>
          {" "}·{" "}
          {max > 0 ? ((hotPart.tokens / max) * 100).toFixed(+(hotPart.tokens / max < 0.1)) : 0}% of the window
        </span>
      </span>
    );
    captionId = `hot-${hotPart.id}`;
  } else if (saved) {
    caption = (
      <>
        {"Saved "}
        <b>{short(saved.amount)}</b>
        {" tokens"}
      </>
    );
    captionId = `saved-${saved.id}`;
    tone = "ok";
  } else if (level !== "ok") {
    caption = level === "full" ? (used > max ? `${short(used - max)} over the limit` : "Window is full") : `${short(free)} left`;
    captionId = level;
    tone = level;
  }

  const isDone = (p: Part) => doneAt[p.id] !== undefined && p.tokens <= doneAt[p.id];
  // "Compacted" stays for a moment, then the button leaves.
  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(flash.leaving ? null : { ...flash, leaving: true }), flash.leaving ? 420 : 1500);
    return () => window.clearTimeout(t);
  }, [flash]);

  const compactButton = (p: Part) => (
    <button
      type="button"
      className="ui-cwc__compact"
      aria-label={isDone(p) ? `${p.label} is compacted` : `Compact ${p.label}`}
      disabled={!!busy || p.tokens === 0 || isDone(p)}
      data-busy={busy === p.id ? "" : undefined}
      data-done={isDone(p) ? "" : undefined}
      data-leaving={flash?.id === p.id && flash.leaving ? "" : undefined}
      onClick={() => compact(p)}
      onFocus={() => setHot(p.id)}
      onBlur={() => setHot(null)}
    >
      <span key={busy === p.id ? "icon-busy" : isDone(p) ? "icon-done" : "icon-idle"} className="ui-cwc__compact-icon">
        {busy === p.id ? <span className="ui-cwc__spinner" /> : isDone(p) ? <Check /> : <CompactIcon />}
      </span>
      <span key={isDone(p) ? "text-done" : "text-idle"} className="ui-cwc__compact-text">
        {isDone(p) ? "Compacted" : "Compact"}
      </span>
    </button>
  );

  return (
    <div className={["ui-cwc", className].filter(Boolean).join(" ")} role="group" aria-labelledby={`${id}-title`} data-level={level} onPointerLeave={() => setHot(null)}>
      <style href="ui-context-window-clean" precedence="default">{CSS}</style>
      <div className="ui-cwc__card">
        <div className="ui-cwc__head">
          <span id={`${id}-title`} className="ui-cwc__title" title={title} dir="auto">{title}</span>
          {model && (
            <span className="ui-cwc__model" title={model}>
              {modelIcon && <span className="ui-cwc__model-icon">{modelIcon}</span>}
              <span>{model}</span>
            </span>
          )}
        </div>
        <div className="ui-cwc__figure">
          <span className="ui-cwc__big" aria-hidden="true">{compactNum(shown["#figure"] ?? used)}</span>
          <span className="ui-cwc__of" aria-hidden="true">
            <Swap id={hotPart ? hotPart.id : "total"}>{hotPart ? hotPart.label : `of ${short(max)} tokens`}</Swap>
          </span>
          <span className="ui-cwc__pill" aria-hidden="true">
            {max > 0 ? Math.round(((shown["#used"] ?? used) / max) * 100) : 0}%
          </span>
          <span className="ui-cwc__sr">
            {short(used)}
            {" of "}
            {short(max)}
            {" tokens used,"} {Math.round(ratio * 100)}
            {" percent"}
          </span>
        </div>
        <div
          className="ui-cwc__field"
          aria-hidden="true"
          data-hot={hotPart ? "" : undefined}
          style={{ "--ui-cwc-cols": columns, "--ui-cwc-cols-narrow": Math.max(8, Math.round((columns * 2) / 3)) } as CSSProperties}
        >
          {field.map((partIndex, i) => {
            const p = partIndex === null ? null : list[partIndex];
            return (
              <span
                key={i}
                className="ui-cwc__cell"
                data-on={p && hot === p.id ? "" : undefined}
                data-busy={p && busy === p.id ? "" : undefined}
                data-free={p ? undefined : ""}
                style={{ "--i": i, ...(p ? { "--ui-cwc-color": p.color } : {}) } as CSSProperties}
                onPointerEnter={(e) => e.pointerType === "mouse" && setHot(p ? p.id : null)}
              />
            );
          })}
        </div>
        <ul className="ui-cwc__parts">
          {list.map((p) => {
            const hasItems = !!p.items;
            const isOpen = open === p.id;
            const inner = (
              <>
                <span className="ui-cwc__swatch" style={{ background: p.color }} />
                <span className="ui-cwc__label" title={p.label}>
                  <span className="ui-cwc__label-text" dir="auto">{p.label}</span>
                  {hasItems && (
                    <span className="ui-cwc__open" data-open={isOpen ? "" : undefined}>
                      <Chevron />
                    </span>
                  )}
                </span>
                {p.compact && !p.locked && (!isDone(p) || flash?.id === p.id) && compactButton(p)}
                <span className="ui-cwc__value" title={`${full(p.tokens)} tokens`}>{compactNum(shown[p.id] ?? p.tokens)}</span>
              </>
            );
            return (
              <li
                key={p.id}
                className="ui-cwc__part"
                data-hot={hot === p.id ? "" : undefined}
                data-dim={hot && hot !== p.id ? "" : undefined}
                onPointerEnter={(e) => e.pointerType === "mouse" && setHot(p.id)}
              >
                <div className="ui-cwc__row">
                  {hasItems ? (
                    <button
                      type="button"
                      className="ui-cwc__main"
                      aria-expanded={isOpen}
                      aria-controls={`${id}-${p.id}`}
                      onClick={() => setOpen(isOpen ? null : p.id)}
                      onFocus={() => setHot(p.id)}
                      onBlur={() => setHot(null)}
                    >
                      {inner}
                    </button>
                  ) : (
                    <div className="ui-cwc__main">{inner}</div>
                  )}
                </div>
                {p.items && (
                  <div id={`${id}-${p.id}`} className="ui-cwc__fold" data-open={isOpen ? "" : undefined} inert={!isOpen}>
                    <div className="ui-cwc__clip">
                      <Items partId={p.id} items={p.items} leaving={leaving} onRemove={onRemove} />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="ui-cwc__foot">
        <span className="ui-cwc__caption" aria-live="polite">
          <Swap id={captionId} tone={tone}>
            {caption}
          </Swap>
        </span>
        {action && (
          <button type="button" className="ui-cwc__action" onClick={action.onClick} title={action.label}>
            <span className="ui-cwc__action-label">{action.label}</span>
            <Arrow />
          </button>
        )}
      </div>
    </div>
  );
}

const CSS = `.ui-cwc{--ui-cwc-card: #ffffff;--ui-cwc-strong: #000000;--ui-cwc-ink: rgba(0, 0, 0, 0.88);--ui-cwc-text: rgba(0, 0, 0, 0.61);--ui-cwc-muted: rgba(0, 0, 0, 0.45);--ui-cwc-faint: rgba(0, 0, 0, 0.27);--ui-cwc-icon: rgba(0, 0, 0, 0.447);--ui-cwc-line: rgba(0, 0, 0, 0.06);--ui-cwc-fill: rgba(0, 0, 0, 0.06);--ui-cwc-wash: rgba(0, 0, 0, 0.03);--ui-cwc-free: rgba(0, 0, 0, 0.06);--ui-cwc-c1: rgba(0, 96, 226, 0.765);--ui-cwc-c2: rgba(0, 96, 226, 0.5);--ui-cwc-c3: rgba(0, 96, 226, 0.26);--ui-cwc-c4: rgba(91, 91, 214, 0.8);--ui-cwc-c5: rgba(26, 154, 82, 0.72);--ui-cwc-c6: rgba(232, 162, 12, 0.8);--ui-cwc-accent: rgba(0, 96, 226, 0.765);--ui-cwc-warn: #b07800;--ui-cwc-warn-bg: rgba(232, 162, 12, 0.12);--ui-cwc-full: #d63f44;--ui-cwc-full-bg: rgba(229, 72, 77, 0.08);--ui-cwc-ok: #1a9a52;--ui-cwc-ok-bg: rgba(26, 154, 82, 0.08);--ui-cwc-shine: rgba(255, 255, 255, 0.82);--ui-cwc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-cwc-focus: rgba(0, 96, 226, 0.35);--ui-cwc-ease: cubic-bezier(0.22, 1, 0.36, 1);box-sizing: border-box;width: 100%;max-width: 360px;min-width: 0;container-type: inline-size;border-radius: 10px;background: var(--ui-cwc-card);box-shadow: var(--ui-cwc-shadow);font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-cwc-ink);text-align: left;-webkit-font-smoothing: antialiased}.ui-cwc *, .ui-cwc *::before, .ui-cwc *::after{box-sizing: border-box}:where(.ui-cwc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}.ui-cwc button:focus-visible{outline: 2px solid var(--ui-cwc-focus);outline-offset: 1px}:where(.ui-cwc) svg{display: block;flex: none}.ui-cwc b{font-weight: 500;color: var(--ui-cwc-ink)}.ui-cwc ul{margin: 0;padding: 0;list-style: none}.ui-cwc__sr{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}.ui-cwc__card{position: relative;padding: 14px 16px 8px}.ui-cwc__head{display: flex;align-items: center;justify-content: space-between;gap: 10px;min-height: 20px}.ui-cwc__title{overflow: hidden;font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-cwc-strong);white-space: nowrap;text-overflow: ellipsis}.ui-cwc__model{display: inline-flex;flex: none;align-items: center;gap: 5px;max-width: 62%;height: 20px;padding: 0 6px;border-radius: 5px;background: var(--ui-cwc-fill);font-size: 11px;font-weight: 500;line-height: 16px;color: var(--ui-cwc-text);white-space: nowrap}.ui-cwc__model > span:last-child{min-width: 0;overflow: hidden;text-overflow: ellipsis}.ui-cwc__model-icon{display: grid;flex: none;place-items: center;width: 12px;height: 12px}.ui-cwc__model-icon > *{width: 12px;height: 12px}.ui-cwc__figure{display: flex;align-items: center;gap: 8px;margin-top: 10px}.ui-cwc__big{font-size: 24px;font-weight: 500;line-height: 32px;letter-spacing: -0.02em;color: var(--ui-cwc-strong);font-variant-numeric: tabular-nums}.ui-cwc__of{flex: 1;min-width: 0;overflow: hidden;padding-top: 4px;font-size: 12px;line-height: 16px;color: var(--ui-cwc-muted);white-space: nowrap;text-overflow: ellipsis}.ui-cwc__pill{flex: none;height: 20px;padding: 0 6px;border-radius: 5px;background: var(--ui-cwc-fill);font-size: 12px;font-weight: 500;line-height: 20px;color: var(--ui-cwc-text);font-variant-numeric: tabular-nums;transition: color 300ms ease, background-color 300ms ease}.ui-cwc[data-level="warn"] .ui-cwc__pill{background: var(--ui-cwc-warn-bg);color: var(--ui-cwc-warn)}.ui-cwc[data-level="full"] .ui-cwc__pill{background: var(--ui-cwc-full-bg);color: var(--ui-cwc-full)}.ui-cwc__field{display: grid;grid-template-columns: repeat(var(--ui-cwc-cols), minmax(0, 1fr));gap: 2px;margin-top: 10px}.ui-cwc__cell{position: relative;aspect-ratio: 1;border-radius: 2px;background: var(--ui-cwc-color);transition: background-color 380ms ease, opacity 220ms ease, transform 300ms var(--ui-cwc-ease);transition-delay: calc(var(--i) * 2ms), 0ms, 0ms}.ui-cwc__cell[data-free]{background: var(--ui-cwc-free)}.ui-cwc__field[data-hot] .ui-cwc__cell:not([data-on], [data-free]){opacity: 0.25}.ui-cwc__cell[data-on]{transform: scale(1.1)}.ui-cwc__cell::after{content: "";position: absolute;inset: 0;border-radius: inherit;background: var(--ui-cwc-shine);opacity: 0;pointer-events: none}.ui-cwc__cell[data-busy]{animation: ui-cwc-wave 900ms ease-in-out infinite;animation-delay: calc(var(--i) * 15ms)}.ui-cwc__cell[data-busy]::after{animation: ui-cwc-shine 900ms ease-in-out infinite;animation-delay: calc(var(--i) * 15ms)}.ui-cwc__parts{margin-top: 10px !important}.ui-cwc__part{margin: 0 -8px;padding: 0 8px;border-radius: 6px;transition: background-color 120ms ease-out, opacity 220ms ease}.ui-cwc__part[data-hot]{background: var(--ui-cwc-wash)}.ui-cwc__part[data-dim]{opacity: 0.5}.ui-cwc__row{display: flex;align-items: center;gap: 8px;min-height: 32px}.ui-cwc__main{display: flex;flex: 1;align-items: center;gap: 10px;min-width: 0;height: 32px;border-radius: 6px}.ui-cwc__swatch{flex: none;width: 8px;height: 8px;border-radius: 2px}.ui-cwc__label{display: flex;flex: 1;align-items: center;gap: 2px;min-width: 0;overflow: hidden;color: var(--ui-cwc-ink);white-space: nowrap;text-overflow: ellipsis}.ui-cwc__label-text{min-width: 0;overflow: hidden;text-overflow: ellipsis}.ui-cwc__value{flex: none;min-width: 52px;text-align: right;color: var(--ui-cwc-text);font-variant-numeric: tabular-nums;transition: color 160ms ease}.ui-cwc__part[data-hot] .ui-cwc__value{color: var(--ui-cwc-ink)}.ui-cwc__open{display: grid;flex: none;place-items: center;width: 16px;height: 16px;color: var(--ui-cwc-icon)}.ui-cwc__chevron{transition: transform 300ms var(--ui-cwc-ease)}.ui-cwc__open[data-open] .ui-cwc__chevron{transform: rotate(180deg)}.ui-cwc__compact{display: inline-flex;align-items: center;gap: 4px;height: 24px;margin-right: -8px;padding: 0 8px 0 6px;border-radius: 6px;font-size: 12px;font-weight: 500;line-height: 16px;color: var(--ui-cwc-text);white-space: nowrap;transition: background-color 160ms ease, color 160ms ease, opacity 200ms ease}.ui-cwc__compact:hover:not(:disabled){background: var(--ui-cwc-fill);color: var(--ui-cwc-ink)}.ui-cwc__compact:disabled{cursor: default;opacity: 0.5}.ui-cwc__compact[data-busy]{opacity: 1;color: var(--ui-cwc-ink)}.ui-cwc__compact[data-done]{opacity: 1;background: var(--ui-cwc-ok-bg);color: var(--ui-cwc-ok)}.ui-cwc__compact[data-leaving]{animation: ui-cwc-leave 400ms var(--ui-cwc-ease) both}.ui-cwc__compact-icon{display: grid;place-items: center;width: 12px;height: 12px;animation: ui-cwc-swap-in 300ms ease both}.ui-cwc__compact-text{animation: ui-cwc-swap-in 300ms ease both}.ui-cwc__spinner{width: 11px;height: 11px;border: 1.25px solid var(--ui-cwc-fill);border-top-color: var(--ui-cwc-accent);border-radius: 50%;animation: ui-cwc-spin 700ms linear infinite}.ui-cwc__fold{display: grid;grid-template-rows: 0fr;opacity: 0;transition: grid-template-rows 420ms var(--ui-cwc-ease), opacity 240ms ease}.ui-cwc__fold[data-open]{grid-template-rows: 1fr;opacity: 1;transition: grid-template-rows 420ms var(--ui-cwc-ease), opacity 320ms ease 80ms}.ui-cwc__fold--item{transition-duration: 240ms, 180ms}.ui-cwc__clip{min-height: 0;overflow: hidden}.ui-cwc__items{padding: 0 0 6px 18px !important}.ui-cwc__item{display: flex;align-items: center;gap: 8px;height: 28px;margin-right: -4px;font-size: 12px;line-height: 16px}.ui-cwc__item-label{flex: 1;min-width: 0;overflow: hidden;color: var(--ui-cwc-text);white-space: nowrap;text-overflow: ellipsis}.ui-cwc__item-value{flex: none;color: var(--ui-cwc-muted);font-variant-numeric: tabular-nums}.ui-cwc__remove{display: grid;flex: none;place-items: center;width: 24px;height: 24px;border-radius: 6px;color: var(--ui-cwc-icon);transition: background-color 160ms ease, color 160ms ease}.ui-cwc__remove:hover{background: var(--ui-cwc-full-bg);color: var(--ui-cwc-full)}.ui-cwc__empty{height: 28px;font-size: 12px;line-height: 28px;color: var(--ui-cwc-muted)}.ui-cwc__foot{display: flex;align-items: center;gap: 8px;height: 44px;padding: 0 8px 0 16px;border-top: 0.5px solid var(--ui-cwc-line)}.ui-cwc__caption{flex: 1;min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-cwc-muted);white-space: nowrap;text-overflow: ellipsis;font-variant-numeric: tabular-nums}.ui-cwc__hot{display: flex;min-width: 0}.ui-cwc__hot > b{min-width: 32px;overflow: hidden;text-overflow: ellipsis}.ui-cwc__hot > span{flex: none;white-space: pre}.ui-cwc__action-label{min-width: 0;overflow: hidden;text-overflow: ellipsis}.ui-cwc__swap{display: grid;min-width: 0}.ui-cwc__swap-item{grid-area: 1 / 1;min-width: 0;overflow: hidden;text-overflow: ellipsis;animation: ui-cwc-swap-in 320ms ease both}.ui-cwc__swap-item[data-out]{animation: ui-cwc-swap-out 220ms ease both}.ui-cwc__swap-item[data-tone="ok"]{color: var(--ui-cwc-ok)}.ui-cwc__swap-item[data-tone="ok"] b{color: inherit}.ui-cwc__swap-item[data-tone="warn"]{color: var(--ui-cwc-warn)}.ui-cwc__swap-item[data-tone="full"]{color: var(--ui-cwc-full)}.ui-cwc__action{display: inline-flex;flex: 0 1 auto;align-items: center;min-width: 0;max-width: 50%;gap: 6px;height: 28px;padding: 0 8px 0 10px;border-radius: 6px;background: var(--ui-cwc-card);box-shadow: var(--ui-cwc-shadow);font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-cwc-strong);white-space: nowrap;transition: background-color 160ms ease}.ui-cwc__action:hover{background: #fafafa}.ui-cwc__action svg{color: var(--ui-cwc-icon);transition: transform 220ms var(--ui-cwc-ease), color 160ms ease}.ui-cwc__action:hover svg{color: var(--ui-cwc-ink);transform: translateX(2px)}.ui-cwc__shimmer{position: relative;display: inline-block}.ui-cwc__shimmer::after{content: attr(data-text);content: attr(data-text) / "";position: absolute;inset: 0;white-space: nowrap;color: transparent;background: linear-gradient(90deg, transparent 38%, var(--ui-cwc-shine) 50%, transparent 62%) 100% 0 / 300% 100% no-repeat;-webkit-background-clip: text;background-clip: text;animation: ui-cwc-sweep 1.6s linear infinite;pointer-events: none}@keyframes ui-cwc-leave{to{opacity: 0;filter: blur(3px);transform: scale(0.92)}}@keyframes ui-cwc-swap-in{from{opacity: 0;filter: blur(2px)}}@keyframes ui-cwc-swap-out{from{opacity: 1}to{opacity: 0;filter: blur(2px)}}@keyframes ui-cwc-wave{0%, 100%{transform: none}50%{transform: scale(0.82)}}@keyframes ui-cwc-shine{0%, 100%{opacity: 0}50%{opacity: 0.75}}@keyframes ui-cwc-spin{to{transform: rotate(360deg)}}@keyframes ui-cwc-sweep{from{background-position: 100% 0}to{background-position: 0% 0}}@container (max-width: 310px){.ui-cwc__card{padding: 12px 14px 6px}.ui-cwc__foot{padding: 0 8px 0 14px}.ui-cwc__model{max-width: 42%}.ui-cwc__field{grid-template-columns: repeat(var(--ui-cwc-cols-narrow), minmax(0, 1fr))}.ui-cwc__compact{padding: 0 6px}.ui-cwc__compact-text{display: none}}@media (pointer: coarse){.ui-cwc__row{min-height: 38px}.ui-cwc__main{height: 38px}.ui-cwc__compact{height: 30px;padding: 0 9px 0 7px}.ui-cwc__item{height: 34px}.ui-cwc__remove{width: 30px;height: 30px}.ui-cwc__foot{height: 52px}.ui-cwc__action{height: 34px}}@media (prefers-reduced-motion: reduce){.ui-cwc *, .ui-cwc *::before, .ui-cwc *::after{animation: none !important;transition: none !important}}:where([data-reduce="1"]) .ui-cwc *, :where([data-reduce="1"]) .ui-cwc *::before, :where([data-reduce="1"]) .ui-cwc *::after{animation: none !important;transition: none !important}:where(.dark, [data-theme="dark"]) .ui-cwc{--ui-cwc-card: #1c1c1e;--ui-cwc-strong: #ffffff;--ui-cwc-ink: rgba(255, 255, 255, 0.9);--ui-cwc-text: rgba(255, 255, 255, 0.62);--ui-cwc-muted: rgba(255, 255, 255, 0.46);--ui-cwc-faint: rgba(255, 255, 255, 0.3);--ui-cwc-icon: rgba(255, 255, 255, 0.5);--ui-cwc-line: rgba(255, 255, 255, 0.08);--ui-cwc-fill: rgba(255, 255, 255, 0.08);--ui-cwc-wash: rgba(255, 255, 255, 0.04);--ui-cwc-free: rgba(255, 255, 255, 0.08);--ui-cwc-c1: #4d8dff;--ui-cwc-c2: rgba(77, 141, 255, 0.7);--ui-cwc-c3: rgba(77, 141, 255, 0.46);--ui-cwc-c4: #7b7bec;--ui-cwc-c5: #3ec27a;--ui-cwc-c6: #f0b43a;--ui-cwc-accent: #4d8dff;--ui-cwc-warn: #f0b43a;--ui-cwc-warn-bg: rgba(232, 162, 12, 0.16);--ui-cwc-full: #ff8a8e;--ui-cwc-full-bg: rgba(229, 72, 77, 0.14);--ui-cwc-ok: #3ec27a;--ui-cwc-ok-bg: rgba(26, 154, 82, 0.14);--ui-cwc-shine: #ffffff;--ui-cwc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-cwc-focus: rgba(77, 141, 255, 0.5)}:where(.dark, [data-theme="dark"]) .ui-cwc__action:hover{background: #232326}`;

/* Demo: a session at 87 % – it opens Files, removes an attachment, compacts the conversation, closes Files, then
   starts over. Pointer or keyboard stops the script; New chat restarts it. */

const ClaudeLogo = () => <svg viewBox="0 0 1200 1200" aria-hidden="true"><path fill="#D97757" d="M 233.959793 800.214905 L 468.644287 668.536987 L 472.590637 657.100647 L 468.644287 650.738403 L 457.208069 650.738403 L 417.986633 648.322144 L 283.892639 644.69812 L 167.597321 639.865845 L 54.926208 633.825623 L 26.577238 627.785339 L 3.3e-05 592.751709 L 2.73832 575.27533 L 26.577238 559.248352 L 60.724873 562.228149 L 136.187973 567.382629 L 249.422867 575.194763 L 331.570496 580.026978 L 453.261841 592.671082 L 472.590637 592.671082 L 475.328857 584.859009 L 468.724915 580.026978 L 463.570557 575.194763 L 346.389313 495.785217 L 219.543671 411.865906 L 153.100723 363.543762 L 117.181267 339.060425 L 99.060455 316.107361 L 91.248367 266.01355 L 123.865784 230.093994 L 167.677887 233.073853 L 178.872513 236.053772 L 223.248367 270.201477 L 318.040283 343.570496 L 441.825592 434.738342 L 459.946411 449.798706 L 467.194672 444.64447 L 468.080597 441.020203 L 459.946411 427.409485 L 392.617493 305.718323 L 320.778564 181.932983 L 288.80542 130.630859 L 280.348999 99.865845 C 277.369171 87.221436 275.194641 76.590698 275.194641 63.624268 L 312.322174 13.20813 L 332.8591 6.604126 L 382.389313 13.20813 L 403.248352 31.328979 L 434.013519 101.71814 L 483.865753 212.537048 L 561.181274 363.221497 L 583.812134 407.919434 L 595.892639 449.315491 L 600.40271 461.959839 L 608.214783 461.959839 L 608.214783 454.711609 L 614.577271 369.825623 L 626.335632 265.61084 L 637.771851 131.516846 L 641.718201 93.745117 L 660.402832 48.483276 L 697.530334 24.000122 L 726.52356 37.852417 L 750.362549 72 L 747.060486 94.067139 L 732.886047 186.201416 L 705.100708 330.52356 L 686.979919 427.167847 L 697.530334 427.167847 L 709.61084 415.087341 L 758.496704 350.174561 L 840.644348 247.490051 L 876.885925 206.738342 L 919.167847 161.71814 L 946.308838 140.29541 L 997.61084 140.29541 L 1035.38269 196.429626 L 1018.469849 254.416199 L 965.637634 321.422852 L 921.825562 378.201538 L 859.006714 462.765259 L 819.785278 530.41626 L 823.409424 535.812073 L 832.75177 534.92627 L 974.657776 504.724915 L 1051.328979 490.872559 L 1142.818848 475.167786 L 1184.214844 494.496582 L 1188.724854 514.147644 L 1172.456421 554.335693 L 1074.604126 578.496765 L 959.838989 601.449829 L 788.939636 641.879272 L 786.845764 643.409485 L 789.261841 646.389343 L 866.255127 653.637634 L 899.194702 655.409424 L 979.812134 655.409424 L 1129.932861 666.604187 L 1169.154419 692.537109 L 1192.671265 724.268677 L 1188.724854 748.429688 L 1128.322144 779.194641 L 1046.818848 759.865845 L 856.590759 714.604126 L 791.355774 698.335754 L 782.335693 698.335754 L 782.335693 703.731567 L 836.69812 756.885986 L 936.322205 846.845581 L 1061.073975 962.81897 L 1067.436279 991.490112 L 1051.409424 1014.120911 L 1034.496704 1011.704712 L 924.885986 929.234924 L 882.604126 892.107544 L 786.845764 811.48999 L 780.483276 811.48999 L 780.483276 819.946289 L 802.550415 852.241699 L 919.087341 1027.409424 L 925.127625 1081.127686 L 916.671204 1098.604126 L 886.469849 1109.154419 L 853.288696 1103.114136 L 785.073914 1007.355835 L 714.684631 899.516785 L 657.906067 802.872498 L 650.979858 806.81897 L 617.476624 1167.704834 L 601.771851 1186.147705 L 565.530212 1200 L 535.328857 1177.046997 L 519.302124 1139.919556 L 535.328857 1066.550537 L 554.657776 970.792053 L 570.362488 894.68457 L 584.536926 800.134277 L 592.993347 768.724976 L 592.429626 766.630859 L 585.503479 767.516968 L 514.22821 865.369263 L 405.825531 1011.865906 L 320.053711 1103.677979 L 299.516815 1111.812256 L 263.919525 1093.369263 L 267.221497 1060.429688 L 287.114136 1031.114136 L 405.825531 880.107361 L 477.422913 786.52356 L 523.651062 732.483276 L 523.328918 724.671265 L 520.590698 724.671265 L 205.288605 929.395935 L 149.154434 936.644409 L 124.993355 914.01355 L 127.973183 876.885986 L 139.409409 864.80542 L 234.201385 799.570435 L 233.879227 799.8927 Z" /></svg>;

const PARTS: ContextPart[] = [
  { id: "system", label: "System prompt", tokens: 4200, locked: true },
  { id: "tools", label: "Tools", tokens: 12800 },
  {
    id: "files",
    label: "Files",
    items: [
      { id: "schema", label: "schema.prisma", tokens: 9400 },
      { id: "billing", label: "billing.ts", tokens: 21300 },
      { id: "notes", label: "meeting-notes.md", tokens: 15400 },
    ],
  },
  { id: "chat", label: "Conversation", tokens: 108600, compact: 0.28 },
  { id: "memory", label: "Memory", tokens: 3900 },
];

const DEMO_CSS = `.cw-demo{grid-template-columns:min(360px,100%);place-content:start center;width:100%;height:440px;display:grid}@media (width<=760px){.cw-demo{height:auto}}`;

export function Demo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(0);
  const stopped = useRef(false);
  useEffect(() => {
    const click = (selector: string) => () => rootRef.current?.querySelector<HTMLElement>(selector)?.click();
    const script: [number, () => void][] = [
      [3200, click(".ui-cwc__main[aria-expanded='false']")],
      [1300, click(".ui-cwc__remove")],
      [1500, click(".ui-cwc__compact")],
      [4200, click(".ui-cwc__main[aria-expanded='true']")],
      [1600, () => setRun((r) => r + 1)],
    ];
    let i = 0;
    let timer = 0;
    const next = () => {
      if (stopped.current || i >= script.length) return;
      timer = window.setTimeout(() => {
        if (stopped.current) return;
        script[i][1]();
        i++;
        next();
      }, script[i][0]);
    };
    next();
    return () => window.clearTimeout(timer);
  }, [run]);
  const stop = () => (stopped.current = true);
  return (
    <div
      ref={rootRef}
      className="cw-demo"
      onPointerEnter={stop}
      onPointerDownCapture={stop}
      onKeyDownCapture={stop}
    >
      <style href="ui-context-window-demo" precedence="default">{DEMO_CSS}</style>
      <ContextWindow key={run} parts={PARTS} limit={200000} model="claude-sonnet-5-5" modelIcon={<ClaudeLogo />} action={{ label: "New chat", onClick: () => setRun((r) => r + 1) }} />
    </div>
  );
}
