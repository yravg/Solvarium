// Context Map, template 1: affectUI's Context Map (clean style), ported one to one.
// A treemap of what fills an agent's context window: tiles glide to their size, free space stays dashed,
// and a compaction can be compared Before | After. Hover shows a card, a click pins it.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

export type ContextKind = "system" | "tools" | "memory" | "file" | "chat" | "result" | "summary";
export type ContextItem = { label: string; icon?: ReactNode };
export type ContextBlock = { id: string; label: string; kind: ContextKind; tokens: number; detail?: string; icon?: ReactNode; items?: ContextItem[] };
export type ContextAgent = { id: string; name: string; model?: string; icon?: ReactNode; limit: number };
export type ContextCompaction = { before: ContextBlock[]; summarized?: string[]; dropped?: string[]; summary?: string };
type Fate = "kept" | "summarized" | "dropped";
type Rect = { x: number; y: number; w: number; h: number };

export type ContextMapProps = {
  blocks: ContextBlock[];
  limit: number;
  model?: string;
  modelIcon?: ReactNode;
  agents?: ContextAgent[];
  agent?: string;
  onAgentChange?: (id: string) => void;
  compaction?: ContextCompaction | null;
  view?: "before" | "after";
  onViewChange?: (view: "before" | "after") => void;
  status?: string;
  onSelect?: (block: ContextBlock | null) => void;
  title?: string;
  className?: string;
};

/** The box of the nearest ancestor that clips (or the viewport): popups stay inside it. */
const clipRect = (el: HTMLElement) => {
  let parent = el.parentElement;
  for (; parent && parent !== document.body && getComputedStyle(parent).overflow === `visible`; ) parent = parent.parentElement;
  return parent && parent !== document.body ? parent.getBoundingClientRect() : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
};

const FATE_TEXT: Record<Fate, string> = { kept: `\xB7 kept`, summarized: `\xB7 summarized`, dropped: `\xB7 dropped` };
const KeptIcon = () => (
  <svg viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="m2.5 6.3 2.3 2.2 4.7-5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const DroppedIcon = () => (
  <svg viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="m3.2 3.2 5.6 5.6M8.8 3.2 3.2 8.8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
  </svg>
);
const SummarizedIcon = () => (
  <svg viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M6 1.5v3.2M4.4 3.3 6 4.9l1.6-1.6M6 10.5V7.3M4.4 8.7 6 7.1l1.6 1.6M2 6h8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const FATE_ICON: Record<Fate, () => ReactNode> = { kept: KeptIcon, summarized: SummarizedIcon, dropped: DroppedIcon };
const KIND_LABEL: Record<ContextKind, string> = { system: `System prompt`, tools: `Tools`, memory: `Memory`, file: `File`, chat: `Chat`, result: `Tool result`, summary: `Summary` };
const FREE = `__free`;
const fmt = (n: number) => (n >= 1e5 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, ``)}k` : String(Math.round(n)));

/** Treemap: split the list where it reaches half its weight, along the longer side, and recurse. */
const layout = (items: { id: string; value: number }[], rect: Rect, out: Map<string, Rect>) => {
  if (!items.length) return;
  if (items.length === 1) {
    out.set(items[0].id, rect);
    return;
  }
  const total = items.reduce((s, it) => s + it.value, 0) || 1;
  let acc = 0;
  let cut = 1;
  for (let n = 0; n < items.length - 1; n++) {
    acc += items[n].value;
    cut = n + 1;
    if (acc >= total / 2) break;
  }
  const share = items.slice(0, cut).reduce((s, it) => s + it.value, 0) / total;
  if (rect.w >= rect.h) {
    const w = rect.w * share;
    layout(items.slice(0, cut), { x: rect.x, y: rect.y, w, h: rect.h }, out);
    layout(items.slice(cut), { x: rect.x + w, y: rect.y, w: rect.w - w, h: rect.h }, out);
  } else {
    const h = rect.h * share;
    layout(items.slice(0, cut), { x: rect.x, y: rect.y, w: rect.w, h }, out);
    layout(items.slice(cut), { x: rect.x, y: rect.y + h, w: rect.w, h: rect.h - h }, out);
  }
};

const Spinner = () => (
  <svg className="ui-cmc__spin" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    {Array.from({ length: 8 }, (_, n) => (
      <line key={n} x1="8" y1="1.75" x2="8" y2="4.75" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity={1 - n * 0.11} transform={`rotate(${-n * 45} 8 8)`} />
    ))}
  </svg>
);
const MapMark = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="1.8" y="1.8" width="7" height="12.4" rx="1.6" fill="currentColor" />
    <rect x="10" y="1.8" width="4.2" height="6" rx="1.4" fill="currentColor" opacity="0.6" />
    <rect x="10" y="9" width="4.2" height="5.2" rx="1.4" fill="currentColor" opacity="0.3" />
  </svg>
);

export function ContextMap({
  blocks,
  limit,
  model,
  modelIcon,
  agents,
  agent,
  onAgentChange,
  compaction,
  view,
  onViewChange,
  status,
  onSelect,
  title = `Context`,
  className,
}: ContextMapProps) {
  const titleId = useId();
  const current = agents?.find((a) => a.id === agent) ?? agents?.[0];
  const max = current?.limit ?? limit;
  const [menuOpen, setMenuOpen] = useState(false);
  const pickRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLSpanElement>(null);

  // The agent menu shifts left when it would overflow the clipping box.
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menuOpen || !menu) return;
    menu.style.left = `0px`;
    const over = menu.parentElement!.getBoundingClientRect().left + menu.offsetWidth - (clipRect(menu).right - 8);
    if (over > 0) menu.style.left = `${-over}px`;
  }, [menuOpen]);
  useEffect(() => {
    if (!menuOpen) return;
    const down = (e: PointerEvent) => !pickRef.current?.contains(e.target as Node) && setMenuOpen(false);
    const key = (e: KeyboardEvent) => e.key === `Escape` && setMenuOpen(false);
    document.addEventListener(`pointerdown`, down);
    document.addEventListener(`keydown`, key);
    return () => {
      document.removeEventListener(`pointerdown`, down);
      document.removeEventListener(`keydown`, key);
    };
  }, [menuOpen]);

  const areaRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  useEffect(() => {
    if (!pinned) return;
    const key = (e: KeyboardEvent) => e.key === `Escape` && setPinned(null);
    document.addEventListener(`keydown`, key);
    return () => document.removeEventListener(`keydown`, key);
  }, [pinned]);

  const [ownView, setOwnView] = useState<"before" | "after">(`after`);
  const side = compaction ? (view ?? ownView) : `after`;
  const pickView = (v: "before" | "after") => {
    setOwnView(v);
    onViewChange?.(v);
  };
  useEffect(() => setOwnView(`after`), [compaction]);
  const fate = (id: string): Fate => (compaction?.summarized?.includes(id) ? `summarized` : compaction?.dropped?.includes(id) ? `dropped` : `kept`);
  const shown = side === `before` && compaction ? compaction.before : blocks;
  const tipRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const area = areaRef.current;
    if (!area) return;
    const ro = new ResizeObserver(() => setSize({ w: area.clientWidth, h: area.clientHeight }));
    ro.observe(area);
    return () => ro.disconnect();
  }, []);

  const used = shown.reduce((s, b) => s + Math.max(0, b.tokens), 0);
  const free = Math.max(0, max - used);
  const fill = used / max;
  const level = fill >= 0.95 ? `full` : fill >= 0.8 ? `high` : undefined;
  // Blocks seen so far, so a tile shrinking away still knows its label.
  const known = useRef(new Map<string, ContextBlock>());
  for (const b of shown) known.current.set(b.id, b);

  // Tiles keep their order: a new block slots in right after the last block before it that is already placed.
  const order = useRef<string[]>([]);
  const ids = shown.filter((b) => b.tokens > 0).map((b) => b.id);
  {
    const next = [...order.current];
    ids.forEach((id, n) => {
      if (next.includes(id)) return;
      const prev = ids.slice(0, n).reverse().find((x) => next.includes(x));
      next.splice(prev ? next.indexOf(prev) + 1 : 0, 0, id);
    });
    order.current = next;
  }
  const target = new Map<string, number>([...order.current.map((id): [string, number] => [id, Math.max(0, shown.find((b) => b.id === id)?.tokens ?? 0)]), [FREE, free]]);
  const drawn = useRef(new Map<string, number>());
  const [, redraw] = useState(0);
  const last = useRef(0);

  // Every tile eases toward its token count; a block at zero leaves the order.
  useEffect(() => {
    let frame = 0;
    const tick = (now: number) => {
      const dt = last.current ? Math.min(64, Math.max(0, now - last.current)) : 16;
      last.current = now;
      const k = 1 - Math.exp(-dt / 110);
      let moving = false;
      for (const [id, to] of target) {
        const from = drawn.current.get(id) ?? 0;
        const v = Math.abs(to - from) < 1 ? to : from + (to - from) * k;
        if (v !== to) moving = true;
        drawn.current.set(id, v);
      }
      for (const id of [...drawn.current.keys()]) {
        if (!target.has(id)) drawn.current.delete(id);
        else if (id !== FREE && (target.get(id) ?? 0) === 0 && (drawn.current.get(id) ?? 0) === 0) order.current = order.current.filter((x) => x !== id);
      }
      redraw((n) => n + 1);
      if (moving) frame = requestAnimationFrame(tick);
      else last.current = 0;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  });

  const tiles = [...order.current, FREE].map((id) => ({ id, value: drawn.current.get(id) ?? 0 })).filter((t) => t.value > 0.5);
  const rects = new Map<string, Rect>();
  if (size.w && size.h) layout(tiles, { x: 3, y: 3, w: size.w - 6, h: size.h - 6 }, rects);
  if (pinned && !order.current.includes(pinned)) setPinned(null);
  const focus = hover && hover !== FREE ? hover : pinned;
  const tip = focus ? (known.current.get(focus) ?? null) : null;

  // The card sits above its tile, else below, else inside – always within the clipping box.
  useLayoutEffect(() => {
    const el = tipRef.current;
    const area = areaRef.current;
    const r = focus ? rects.get(focus) : undefined;
    if (!el || !area || !r) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const box = area.getBoundingClientRect();
    const clip = clipRect(area);
    const c = { l: clip.left - box.left + 8, t: clip.top - box.top + 8, r: clip.right - box.left - 8, b: clip.bottom - box.top - 8 };
    const left = Math.max(c.l, Math.min(r.x + r.w / 2 - w / 2, c.r - w));
    const above = r.y - h - 8;
    const below = r.y + r.h + 8;
    const top = above >= c.t ? above : below + h <= c.b ? below : Math.max(c.t, Math.min(r.y + 8, c.b - h));
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  });

  const inBefore = (id: string) => side === `before` && !!compaction?.before.some((b) => b.id === id);

  return (
    <div className={[`ui-cmc`, className].filter(Boolean).join(` `)}>
      <style href="ui-context-map-clean" precedence="default">{CSS}</style>
      <header className="ui-cmc__bar">
        <span className="ui-cmc__mark">
          <MapMark />
        </span>
        <span className="ui-cmc__title" id={titleId}>{title}</span>
        {current ? (
          <span className="ui-cmc__pick" ref={pickRef}>
            <button type="button" className="ui-cmc__who ui-cmc__agent" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
              {current.icon && <span className="ui-cmc__logo" aria-hidden="true">{current.icon}</span>}
              <span className="ui-cmc__model">{current.name}</span>
              <span className="ui-cmc__limit">{fmt(max)}</span>
              <svg className="ui-cmc__chev" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path d="m3.5 4.75 2.5 2.5 2.5-2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {menuOpen && (
              <span ref={menuRef} className="ui-cmc__menu" role="menu">
                {agents!.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={a.id === current.id}
                    className="ui-cmc__option"
                    onClick={() => {
                      setMenuOpen(false);
                      if (a.id !== current.id) onAgentChange?.(a.id);
                    }}
                  >
                    <span className="ui-cmc__logo" aria-hidden="true">{a.icon}</span>
                    <span className="ui-cmc__option-text">
                      <span className="ui-cmc__option-name">{a.name}</span>
                      {a.model && <span className="ui-cmc__option-model">{a.model}</span>}
                    </span>
                    <span className="ui-cmc__limit">{fmt(a.limit)}</span>
                  </button>
                ))}
              </span>
            )}
          </span>
        ) : (
          (model || modelIcon) && (
            <span className="ui-cmc__who">
              {modelIcon && <span className="ui-cmc__logo" aria-hidden="true">{modelIcon}</span>}
              {model && <span className="ui-cmc__model">{model}</span>}
              <span className="ui-cmc__limit">{fmt(max)}</span>
            </span>
          )
        )}
        {status && (
          <span key={status} className="ui-cmc__status">
            <Spinner />
            {status}
          </span>
        )}
        <span className="ui-cmc__sum">
          {compaction && (
            <span className="ui-cmc__compare" role="group" aria-label="Compaction">
              {([`before`, `after`] as const).map((v) => (
                <button key={v} type="button" aria-pressed={side === v} onClick={() => pickView(v)}>
                  {v === `before` ? `Before` : `After`}
                </button>
              ))}
            </span>
          )}
          <span>
            <b className="ui-cmc__used">{fmt(used)}</b>
            {` / `}
            {fmt(max)}
          </span>
          <span className="ui-cmc__pct" data-level={level}>
            {Math.round(fill * 100)}%
          </span>
        </span>
      </header>
      <div ref={areaRef} className="ui-cmc__area" role="list" aria-labelledby={titleId} onMouseLeave={() => setHover(null)}>
        {tiles.map((tile) => {
          const r = rects.get(tile.id);
          if (!r) return null;
          const block = known.current.get(tile.id);
          const isFree = tile.id === FREE;
          const showName = r.w >= 54 && r.h >= 28;
          const showTokens = showName && r.h >= 44;
          const showKind = showTokens && r.w >= 120;
          return (
            <div
              key={tile.id}
              role="listitem"
              className="ui-cmc__tile"
              data-kind={isFree ? `free` : block?.kind}
              data-fate={isFree || !compaction ? undefined : side === `before` ? (inBefore(tile.id) ? fate(tile.id) : undefined) : tile.id === compaction.summary ? `summary` : undefined}
              data-dim={hover && hover !== tile.id ? `` : undefined}
              style={{ "--x": `${r.x}px`, "--y": `${r.y}px`, "--w": `${r.w}px`, "--h": `${r.h}px` } as CSSProperties}
              aria-label={isFree ? `Free – ${fmt(tile.value)} tokens` : `${block?.label}, ${KIND_LABEL[block!.kind]} – ${fmt(tile.value)} tokens`}
              onMouseEnter={() => setHover(tile.id)}
              data-pinned={pinned === tile.id ? `` : undefined}
              onClick={() => {
                if (isFree) return onSelect?.(null);
                setPinned((p) => (p === tile.id ? null : tile.id));
                onSelect?.(block ?? null);
              }}
            >
              {inBefore(tile.id) && fate(tile.id) === `summarized` && r.w >= 40 && r.h >= 28 && (
                <span className="ui-cmc__badge" title="Summarized – click for more" aria-hidden="true">
                  <SummarizedIcon />
                </span>
              )}
              <span className="ui-cmc__label" aria-hidden="true">
                <span className="ui-cmc__name" data-show={showName ? `` : undefined}>
                  {block?.icon && !isFree && <span className="ui-cmc__icon">{block.icon}</span>}
                  {isFree ? `Free` : block?.label}
                </span>
                <span className="ui-cmc__tokens" data-show={showTokens ? `` : undefined}>
                  {fmt(target.get(tile.id) || tile.value)}
                  {!isFree && block && (
                    <span className="ui-cmc__kind" data-show={showKind ? `` : undefined}>
                      {` `}
                      {inBefore(tile.id) ? (
                        <Roll k={fate(tile.id)}>
                          <span data-fate={fate(tile.id)}>{FATE_TEXT[fate(tile.id)]}</span>
                        </Roll>
                      ) : (
                        <Roll k="kind">
                          {`\xB7 `}
                          {KIND_LABEL[block.kind]}
                        </Roll>
                      )}
                    </span>
                  )}
                </span>
              </span>
            </div>
          );
        })}
        {tip && (
          <div key={tip.id} ref={tipRef} className="ui-cmc__tip" role="tooltip">
            <span className="ui-cmc__tip-head">
              {tip.icon ? <span className="ui-cmc__logo" aria-hidden="true">{tip.icon}</span> : <span className="ui-cmc__swatch" data-kind={tip.kind} aria-hidden="true" />}
              <span className="ui-cmc__tip-name">{tip.label}</span>
            </span>
            <span className="ui-cmc__tip-meta">
              {KIND_LABEL[tip.kind]}
              {` \xB7 `}
              {fmt(tip.tokens)}
              {` tokens \xB7 `}
              {Math.round((tip.tokens / max) * 1e3) / 10}
              {`%`}
            </span>
            {tip.detail && <span className="ui-cmc__tip-detail">{tip.detail}</span>}
            {compaction && side === `before` && compaction.before.some((b) => b.id === tip.id) && (
              <span className="ui-cmc__tip-fate" data-fate={fate(tip.id)}>
                {(() => {
                  const Icon = FATE_ICON[fate(tip.id)];
                  return <Icon />;
                })()}
                {fate(tip.id) === `summarized` ? `Folded into the summary` : fate(tip.id) === `dropped` ? `Dropped when it compacted` : `Kept as it was`}
              </span>
            )}
            {compaction && side === `after` && tip.id === compaction.summary && (
              <span className="ui-cmc__tip-fate" data-fate="summary">
                <SummarizedIcon />
                {`From `}
                {compaction.summarized?.length ?? 0}
                {` blocks, `}
                {fmt(compaction.before.filter((b) => compaction.summarized?.includes(b.id)).reduce((s, b) => s + b.tokens, 0))}
                {` before`}
              </span>
            )}
            {tip.items && tip.items.length > 0 && (
              <ul className="ui-cmc__tip-items">
                {tip.items.map((it) => (
                  <li key={it.label}>
                    {it.icon && <span className="ui-cmc__logo" aria-hidden="true">{it.icon}</span>}
                    {it.label}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      {compaction !== undefined && <Fates compaction={compaction} after={blocks} />}
    </div>
  );
}

/** Text that changes rolls: the old node slides up and out while the new one comes in from below. */
function Roll({ k, children }: { k: string; children: ReactNode }) {
  const cur = useRef({ k, node: children });
  const [prev, setPrev] = useState<{ k: string; node: ReactNode } | null>(null);
  if (cur.current.k !== k) {
    const old = cur.current;
    cur.current = { k, node: children };
    setPrev(old);
  } else cur.current.node = children;
  useEffect(() => {
    if (!prev) return;
    const t = window.setTimeout(() => setPrev(null), 360);
    return () => clearTimeout(t);
  }, [prev]);
  return (
    <span className="ui-cmc__roll">
      {prev && (
        <span key={`out-${prev.k}`} className="ui-cmc__roll-out" aria-hidden="true">
          {prev.node}
        </span>
      )}
      <span key={k} className="ui-cmc__roll-in" data-rolling={prev ? `` : undefined}>
        {children}
      </span>
    </span>
  );
}

function Fates({ compaction, after }: { compaction: ContextCompaction | null; after: ContextBlock[] }) {
  if (!compaction)
    return (
      <div className="ui-cmc__fates-row">
        <Roll k="none">
          <p className="ui-cmc__fates ui-cmc__fates--none">Not compacted yet – once it is, compare before and after here.</p>
        </Roll>
      </div>
    );
  const sum = (list: ContextBlock[]) => list.reduce((s, b) => s + Math.max(0, b.tokens), 0);
  const by = (f: Fate) => compaction.before.filter((b) => (compaction.summarized?.includes(b.id) ? `summarized` : compaction.dropped?.includes(b.id) ? `dropped` : `kept`) === f);
  const kept = by(`kept`);
  const summarized = by(`summarized`);
  const dropped = by(`dropped`);
  const summary = after.find((b) => b.id === compaction.summary);
  return (
    <div className="ui-cmc__fates-row">
      <Roll k="done">
        <p className="ui-cmc__fates">
          <b>
            {fmt(sum(compaction.before))}
            {` → `}
            {fmt(sum(after))}
          </b>
          <span className="ui-cmc__fate" data-fate="kept">
            {kept.length}
            {` kept \xB7 `}
            {fmt(sum(kept))}
          </span>
          {summarized.length > 0 && (
            <span className="ui-cmc__fate" data-fate="summarized">
              {summarized.length}
              {` summarized \xB7 `}
              {fmt(sum(summarized))}
              {summary && (
                <>
                  {` into `}
                  {fmt(summary.tokens)}
                </>
              )}
            </span>
          )}
          {dropped.length > 0 && (
            <span className="ui-cmc__fate" data-fate="dropped">
              {dropped.length}
              {` dropped \xB7 `}
              {fmt(sum(dropped))}
            </span>
          )}
        </p>
      </Roll>
    </div>
  );
}

const CSS = `
.ui-cmc{--ui-cmc-panel: #ffffff;--ui-cmc-card: #ffffff;--ui-cmc-strong: #000000;--ui-cmc-ink: rgba(0, 0, 0, 0.88);--ui-cmc-text: rgba(0, 0, 0, 0.61);--ui-cmc-muted: rgba(0, 0, 0, 0.45);--ui-cmc-faint: rgba(0, 0, 0, 0.27);--ui-cmc-line: rgba(0, 0, 0, 0.06);--ui-cmc-accent: rgba(0, 96, 226, 0.765);--ui-cmc-shine: rgba(0, 0, 0, 0.22);--ui-cmc-hover: rgba(0, 0, 0, 0.045);--ui-cmc-high: #cc4e00;--ui-cmc-high-bg: #ff9c0024;--ui-cmc-full: #d72400da;--ui-cmc-full-bg: #f52b0018;--ui-cmc-system-bg: rgba(0, 0, 0, 0.05);--ui-cmc-system-edge: rgba(0, 0, 0, 0.11);--ui-cmc-system-ink: rgba(0, 0, 0, 0.61);--ui-cmc-tools-bg: rgba(0, 123, 172, 0.085);--ui-cmc-tools-edge: rgba(0, 123, 172, 0.28);--ui-cmc-tools-ink: #006a94;--ui-cmc-memory-bg: rgba(91, 91, 214, 0.1);--ui-cmc-memory-edge: rgba(91, 91, 214, 0.3);--ui-cmc-memory-ink: #4a4ac2;--ui-cmc-file-bg: rgba(0, 96, 226, 0.08);--ui-cmc-file-edge: rgba(0, 96, 226, 0.26);--ui-cmc-file-ink: #0058cf;--ui-cmc-chat-bg: rgba(142, 78, 198, 0.09);--ui-cmc-chat-edge: rgba(142, 78, 198, 0.28);--ui-cmc-chat-ink: #7b3fb0;--ui-cmc-result-bg: rgba(255, 156, 0, 0.13);--ui-cmc-result-edge: rgba(214, 120, 0, 0.36);--ui-cmc-result-ink: #b35400;--ui-cmc-summary-bg: rgba(0, 164, 51, 0.13);--ui-cmc-summary-edge: rgba(0, 140, 50, 0.34);--ui-cmc-summary-ink: #007d2e;--ui-cmc-free-edge: rgba(0, 0, 0, 0.14);--ui-cmc-free-hatch: rgba(0, 0, 0, 0.035);--ui-cmc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-cmc-button: var(--ui-cmc-shadow);--ui-cmc-button-hover: 0 0 0 0.5px rgba(0, 0, 0, 0.09), 0 1px 1px -1px rgba(0, 0, 0, 0.12), 0 1px 3px 0 rgba(0, 0, 0, 0.07);--ui-cmc-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.18), 0 1px 2px rgba(0, 0, 0, 0.05);--ui-cmc-height: 280px;--ui-cmc-gap: 3px;--ui-cmc-ease: cubic-bezier(0.32, 0.72, 0.24, 1);position: relative;box-sizing: border-box;width: 100%;min-width: 0;container: ui-cmc / inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-cmc-text);text-align: left;-webkit-font-smoothing: antialiased}
.ui-cmc *, .ui-cmc *::before, .ui-cmc *::after{box-sizing: border-box}
.ui-cmc__bar{display: flex;flex-wrap: wrap;align-items: center;gap: 4px 8px;min-width: 0;margin-bottom: 16px}
.ui-cmc__mark{display: grid;flex: none;place-items: center;width: 16px;color: var(--ui-cmc-accent)}
.ui-cmc__title{flex: none;font-weight: 500;color: var(--ui-cmc-strong)}
.ui-cmc__who{display: inline-flex;align-items: center;gap: 7px;min-width: 0}
.ui-cmc__logo{display: grid;flex: none;place-items: center;width: 20px;height: 20px;border-radius: 5px;background: var(--ui-cmc-card);box-shadow: var(--ui-cmc-shadow)}
.ui-cmc__logo > svg{width: 11px;height: 11px}
.ui-cmc__model{min-width: 0;overflow: hidden;color: var(--ui-cmc-text);white-space: nowrap;text-overflow: ellipsis}
.ui-cmc__pick{position: relative;display: inline-flex;min-width: 0}
.ui-cmc__agent{min-width: 0;height: 28px;margin: -4px 0;padding: 0 6px 0 8px;border: 0;border-radius: 8px;background: var(--ui-cmc-card);box-shadow: var(--ui-cmc-button);font: inherit;color: inherit;cursor: pointer;transition: box-shadow 160ms ease}
.ui-cmc__agent:hover, .ui-cmc__agent[aria-expanded="true"]{box-shadow: var(--ui-cmc-button-hover)}
.ui-cmc__agent .ui-cmc__logo{width: 14px;height: 14px;border-radius: 0;background: none;box-shadow: none}
.ui-cmc__agent .ui-cmc__logo > svg{width: 14px;height: 14px}
.ui-cmc__agent:focus-visible, .ui-cmc__option:focus-visible{outline: 2px solid var(--ui-cmc-accent);outline-offset: 1px}
.ui-cmc__chev{flex: none;width: 12px;height: 12px;margin-left: -2px;color: var(--ui-cmc-muted);transition: transform 180ms var(--ui-cmc-ease)}
.ui-cmc__agent[aria-expanded="true"] .ui-cmc__chev{transform: rotate(180deg)}
.ui-cmc__menu{position: absolute;top: calc(100% + 6px);left: 0;z-index: 6;display: grid;gap: 1px;width: 250px;padding: 4px;border-radius: 10px;background: var(--ui-cmc-card);box-shadow: var(--ui-cmc-shadow);animation: ui-cmc-tip 160ms var(--ui-cmc-ease) both}
.ui-cmc__option{display: flex;align-items: center;gap: 9px;width: 100%;padding: 6px 8px 6px 6px;border: 0;border-radius: 7px;background: none;font: inherit;text-align: left;color: inherit;cursor: pointer}
.ui-cmc__option:hover{background: var(--ui-cmc-hover)}
.ui-cmc__option[aria-checked="true"]{background: var(--ui-cmc-hover)}
.ui-cmc__option-text{display: grid;flex: 1;min-width: 0}
.ui-cmc__option-name{overflow: hidden;font-size: 13px;font-weight: 500;line-height: 17px;color: var(--ui-cmc-ink);white-space: nowrap;text-overflow: ellipsis}
.ui-cmc__option-model{font-size: 11.5px;line-height: 15px;color: var(--ui-cmc-muted)}
.ui-cmc__option .ui-cmc__logo{width: 24px;height: 24px;border-radius: 6px}
.ui-cmc__option .ui-cmc__logo > svg{width: 13px;height: 13px}
.ui-cmc__limit{flex: none;height: 18px;padding: 0 6px;border-radius: 4px;background: var(--ui-cmc-hover);font-size: 11px;font-weight: 500;line-height: 18px;color: var(--ui-cmc-text);font-variant-numeric: tabular-nums}
.ui-cmc__status{display: inline-flex;flex: none;align-items: center;gap: 5px;height: 20px;padding: 0 7px 0 6px;border-radius: 5px;background: var(--ui-cmc-summary-bg);font-size: 11.5px;font-weight: 500;color: var(--ui-cmc-summary-ink);animation: ui-cmc-fade 240ms ease both}
.ui-cmc__sum{display: flex;align-items: center;gap: 10px;margin-left: auto;font-size: 12px;line-height: 16px;color: var(--ui-cmc-muted);font-variant-numeric: tabular-nums;white-space: nowrap}
.ui-cmc__sum b{font-weight: 500;color: var(--ui-cmc-ink)}
.ui-cmc__used{background: linear-gradient(90deg, var(--ui-cmc-ink) 0%, var(--ui-cmc-ink) 38%, var(--ui-cmc-shine) 50%, var(--ui-cmc-ink) 62%, var(--ui-cmc-ink) 100%) 0 0 / 300% 100%;-webkit-background-clip: text;background-clip: text;color: transparent !important;animation: ui-cmc-shine 1100ms linear infinite}
.ui-cmc__pct{min-width: 36px;height: 20px;padding: 0 6px;border-radius: 5px;background: rgba(0, 0, 0, 0.05);font-size: 11.5px;font-weight: 500;line-height: 20px;color: var(--ui-cmc-text);text-align: center;transition: background-color 300ms ease, color 300ms ease}
.ui-cmc__pct[data-level="high"]{background: var(--ui-cmc-high-bg);color: var(--ui-cmc-high)}
.ui-cmc__pct[data-level="full"]{background: var(--ui-cmc-full-bg);color: var(--ui-cmc-full)}
.ui-cmc__compare{display: inline-flex;flex: none;gap: 1px;padding: 2px;border-radius: 7px;background: var(--ui-cmc-hover)}
.ui-cmc__compare{margin: -2px 0;animation: ui-cmc-fade 280ms ease both}
.ui-cmc__roll{display: inline-grid;vertical-align: top;overflow: hidden}
.ui-cmc__roll > *{grid-area: 1 / 1}
.ui-cmc__roll-in[data-rolling]{animation: ui-cmc-roll-in 340ms var(--ui-cmc-ease) both}
.ui-cmc__roll-out{animation: ui-cmc-roll-out 300ms var(--ui-cmc-ease) both;pointer-events: none}
.ui-cmc__fates-row{display: grid}
.ui-cmc__fates-row > .ui-cmc__roll{display: grid}
@keyframes ui-cmc-roll-in{from{opacity: 0;transform: translateY(80%)}
}
@keyframes ui-cmc-roll-out{to{opacity: 0;transform: translateY(-80%)}
}
.ui-cmc__compare button{height: 20px;padding: 0 9px;border: 0;border-radius: 5px;background: none;font: inherit;font-size: 11.5px;font-weight: 500;color: var(--ui-cmc-muted);cursor: pointer;transition: background-color 160ms ease, color 160ms ease, box-shadow 160ms ease}
.ui-cmc__compare button:hover{color: var(--ui-cmc-ink)}
.ui-cmc__compare button[aria-pressed="true"]{background: var(--ui-cmc-card);color: var(--ui-cmc-ink);box-shadow: var(--ui-cmc-shadow)}
.ui-cmc__compare button:focus-visible{outline: 2px solid var(--ui-cmc-accent);outline-offset: 1px}
.ui-cmc__area{position: relative;height: var(--ui-cmc-height);padding: 0;border-radius: 10px;background: var(--ui-cmc-panel);box-shadow: var(--ui-cmc-shadow)}
.ui-cmc__tile{position: absolute;left: 0;top: 0;width: max(0px, calc(var(--w) - var(--ui-cmc-gap)));height: max(0px, calc(var(--h) - var(--ui-cmc-gap)));border-radius: 6px;background: var(--k-bg);box-shadow: inset 0 0 0 0.5px var(--k-edge);overflow: hidden;transform: translate(calc(var(--x) + var(--ui-cmc-gap) / 2), calc(var(--y) + var(--ui-cmc-gap) / 2));transition: opacity 200ms ease, background-color 300ms ease;cursor: default}
.ui-cmc__tile[data-kind="free"]{background: repeating-linear-gradient(135deg, transparent 0 6px, var(--ui-cmc-free-hatch) 6px 7px);box-shadow: inset 0 0 0 0.5px var(--ui-cmc-free-edge);outline: 1px dashed var(--ui-cmc-free-edge);outline-offset: -3px}
.ui-cmc__tile[data-dim]{opacity: 0.55}
.ui-cmc__label{position: absolute;top: 7px;right: 0;left: 9px;display: grid;min-width: 0;pointer-events: none}
.ui-cmc__name, .ui-cmc__tokens{overflow: hidden;white-space: nowrap;-webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 22px), transparent calc(100% - 4px));mask-image: linear-gradient(90deg, #000 calc(100% - 22px), transparent calc(100% - 4px));opacity: 0;transition: opacity 220ms ease}
.ui-cmc__name{font-size: 12px;font-weight: 500;line-height: 16px;color: var(--k-ink)}
.ui-cmc__tokens{font-size: 11.5px;line-height: 15px;color: var(--k-ink);font-variant-numeric: tabular-nums}
.ui-cmc__name[data-show]{opacity: 1}
.ui-cmc__tokens[data-show]{opacity: 0.7}
.ui-cmc__kind{opacity: 0;transition: opacity 220ms ease}
.ui-cmc__kind[data-show]{opacity: 1}
.ui-cmc__tile[data-kind="free"] :is(.ui-cmc__name, .ui-cmc__tokens){color: var(--ui-cmc-muted)}
.ui-cmc [data-kind="system"]{--k-bg: var(--ui-cmc-system-bg);--k-edge: var(--ui-cmc-system-edge);--k-ink: var(--ui-cmc-system-ink)}
.ui-cmc [data-kind="tools"]{--k-bg: var(--ui-cmc-tools-bg);--k-edge: var(--ui-cmc-tools-edge);--k-ink: var(--ui-cmc-tools-ink)}
.ui-cmc [data-kind="memory"]{--k-bg: var(--ui-cmc-memory-bg);--k-edge: var(--ui-cmc-memory-edge);--k-ink: var(--ui-cmc-memory-ink)}
.ui-cmc [data-kind="file"]{--k-bg: var(--ui-cmc-file-bg);--k-edge: var(--ui-cmc-file-edge);--k-ink: var(--ui-cmc-file-ink)}
.ui-cmc [data-kind="chat"]{--k-bg: var(--ui-cmc-chat-bg);--k-edge: var(--ui-cmc-chat-edge);--k-ink: var(--ui-cmc-chat-ink)}
.ui-cmc [data-kind="result"]{--k-bg: var(--ui-cmc-result-bg);--k-edge: var(--ui-cmc-result-edge);--k-ink: var(--ui-cmc-result-ink)}
.ui-cmc [data-kind="summary"]{--k-bg: var(--ui-cmc-summary-bg);--k-edge: var(--ui-cmc-summary-edge);--k-ink: var(--ui-cmc-summary-ink)}
.ui-cmc__tip{position: absolute;top: 0;left: 0;z-index: 5;display: grid;gap: 2px;width: max-content;max-width: 300px;padding: 9px 12px 10px;border-radius: 10px;background: var(--ui-cmc-card);box-shadow: var(--ui-cmc-pop);pointer-events: none;animation: ui-cmc-tip 160ms var(--ui-cmc-ease) both}
.ui-cmc__tip-head{display: flex;align-items: center;gap: 7px;min-width: 0}
.ui-cmc__swatch{flex: none;width: 9px;height: 9px;border-radius: 2.5px;background: var(--k-bg);box-shadow: inset 0 0 0 0.5px var(--k-edge)}
.ui-cmc__tip-name{overflow: hidden;font-weight: 500;color: var(--ui-cmc-ink);white-space: nowrap;text-overflow: ellipsis}
.ui-cmc__tip-meta{font-size: 12px;line-height: 16px;color: var(--ui-cmc-muted);font-variant-numeric: tabular-nums}
.ui-cmc__tip-items{display: grid;grid-template-columns: repeat(2, max-content);gap: 6px 16px;margin: 7px 0 0;padding: 8px 0 0;border-top: 0.5px solid var(--ui-cmc-line);list-style: none}
.ui-cmc__tip-items li{display: flex;align-items: center;gap: 7px;font-size: 12px;line-height: 18px;color: var(--ui-cmc-text);white-space: nowrap}
.ui-cmc__tip-items .ui-cmc__logo, .ui-cmc__tip-head .ui-cmc__logo{width: 18px;height: 18px;color: var(--ui-cmc-ink)}
.ui-cmc__tip-items .ui-cmc__logo > svg, .ui-cmc__tip-head .ui-cmc__logo > svg{width: 10px;height: 10px}
.ui-cmc__icon{display: inline-flex;vertical-align: -2px;margin-right: 5px}
.ui-cmc__icon > svg{width: 12px;height: 12px;border-radius: 3px}
.ui-cmc__tip-detail{font-size: 12.5px;line-height: 18px;color: var(--ui-cmc-text)}
.ui-cmc__tip-fate{display: flex;align-items: center;gap: 6px;margin-top: 4px;font-size: 12px;font-weight: 500;line-height: 16px;color: var(--ui-cmc-text)}
.ui-cmc__tip-fate > svg{flex: none;width: 12px;height: 12px}
.ui-cmc__tip-fate:is([data-fate="summarized"], [data-fate="summary"]){color: var(--ui-cmc-summary-ink)}
.ui-cmc__tip-fate[data-fate="dropped"]{color: var(--ui-cmc-muted)}
.ui-cmc__tile[data-fate="summarized"]{box-shadow: none;outline: 1.5px dashed color-mix(in srgb, var(--k-ink) 55%, transparent);outline-offset: -1.5px}
.ui-cmc__tile[data-fate="dropped"]{opacity: 0.42;filter: grayscale(1)}
.ui-cmc__tile[data-fate="dropped"] .ui-cmc__name{text-decoration: line-through}
.ui-cmc__tile[data-fate="summary"]{box-shadow: inset 0 0 0 1px var(--ui-cmc-summary-edge)}
.ui-cmc__badge{position: absolute;top: 6px;right: 6px;z-index: 1;display: grid;place-items: center;width: 18px;height: 18px;border-radius: 5px;background: var(--ui-cmc-hover);color: var(--ui-cmc-muted);pointer-events: none;animation: ui-cmc-fade 240ms ease both}
.ui-cmc__badge > svg{width: 11px;height: 11px}
.ui-cmc__tile[data-pinned]{box-shadow: inset 0 0 0 1.5px var(--k-ink)}
.ui-cmc__tile[data-fate="summarized"][data-pinned]{outline-style: solid}
.ui-cmc__tile{cursor: pointer}
.ui-cmc__tile[data-kind="free"]{cursor: default}
.ui-cmc__fates{display: flex;flex-wrap: wrap;align-items: center;gap: 4px 16px;min-height: 16px;margin: 10px 0 0;font-size: 12px;line-height: 16px;color: var(--ui-cmc-muted);font-variant-numeric: tabular-nums}
.ui-cmc__fates b{font-weight: 500;color: var(--ui-cmc-ink)}
.ui-cmc__fates--none{color: var(--ui-cmc-faint)}
.ui-cmc__fate{display: inline-flex;align-items: center;gap: 6px;white-space: nowrap}
.ui-cmc__fate::before{content: "";flex: none;width: 8px;height: 8px;border-radius: 2.5px;background: var(--ui-cmc-system-bg);box-shadow: inset 0 0 0 1px var(--ui-cmc-system-edge)}
.ui-cmc__fate[data-fate="summarized"]::before{background: none;box-shadow: none;outline: 1px dashed var(--ui-cmc-muted);outline-offset: -1px}
.ui-cmc__fate[data-fate="dropped"]::before{opacity: 0.45}
@container ui-cmc (max-width: 480px){.ui-cmc__compare{order: 2;margin-left: auto}
.ui-cmc__sum{min-height: 24px}
.ui-cmc__fates{min-height: 36px;align-content: flex-start}
.ui-cmc__pct{order: 3}
.ui-cmc__sum{flex-basis: 100%;justify-content: space-between;margin-left: 0}
.ui-cmc__area{--ui-cmc-height: 240px}
}
@keyframes ui-cmc-in{from{opacity: 0}
}
@keyframes ui-cmc-fade{from{opacity: 0}
}
@keyframes ui-cmc-shine{from{background-position: 100% 0}
to{background-position: 0 0}
}
.ui-cmc__spin{flex: none;width: 12px;height: 12px;animation: ui-cmc-spin 800ms steps(8) infinite}
@keyframes ui-cmc-spin{to{transform: rotate(360deg)}
}
@keyframes ui-cmc-tip{from{opacity: 0;transform: translateY(3px) scale(0.97)}
}
@media (prefers-reduced-motion: reduce){.ui-cmc *, .ui-cmc *::before, .ui-cmc *::after{animation: none !important;transition: none !important}
}
:where([data-reduce="1"]) .ui-cmc *, :where([data-reduce="1"]) .ui-cmc *::before, :where([data-reduce="1"]) .ui-cmc *::after{animation: none !important;transition: none !important}
:where(.dark, [data-theme="dark"]) .ui-cmc{--ui-cmc-panel: #1c1c1f;--ui-cmc-card: #232326;--ui-cmc-strong: #ffffff;--ui-cmc-ink: rgba(255, 255, 255, 0.9);--ui-cmc-text: rgba(255, 255, 255, 0.62);--ui-cmc-muted: rgba(255, 255, 255, 0.45);--ui-cmc-faint: rgba(255, 255, 255, 0.28);--ui-cmc-line: rgba(255, 255, 255, 0.08);--ui-cmc-accent: #5b9aff;--ui-cmc-shine: rgba(255, 255, 255, 0.35);--ui-cmc-hover: rgba(255, 255, 255, 0.07);--ui-cmc-high: #ffb357;--ui-cmc-high-bg: rgba(255, 160, 40, 0.18);--ui-cmc-full: #ff977d;--ui-cmc-full-bg: rgba(255, 70, 50, 0.2);--ui-cmc-system-bg: rgba(255, 255, 255, 0.07);--ui-cmc-system-edge: rgba(255, 255, 255, 0.14);--ui-cmc-system-ink: rgba(255, 255, 255, 0.7);--ui-cmc-tools-bg: rgba(40, 170, 220, 0.16);--ui-cmc-tools-edge: rgba(70, 190, 235, 0.42);--ui-cmc-tools-ink: #6fd0f2;--ui-cmc-memory-bg: rgba(120, 120, 255, 0.18);--ui-cmc-memory-edge: rgba(150, 150, 255, 0.45);--ui-cmc-memory-ink: #b3b3ff;--ui-cmc-file-bg: rgba(60, 130, 255, 0.18);--ui-cmc-file-edge: rgba(112, 170, 255, 0.45);--ui-cmc-file-ink: #8ab8ff;--ui-cmc-chat-bg: rgba(180, 110, 240, 0.17);--ui-cmc-chat-edge: rgba(200, 140, 250, 0.42);--ui-cmc-chat-ink: #d4a8ff;--ui-cmc-result-bg: rgba(255, 160, 40, 0.17);--ui-cmc-result-edge: rgba(255, 180, 70, 0.45);--ui-cmc-result-ink: #ffc078;--ui-cmc-summary-bg: rgba(40, 200, 110, 0.17);--ui-cmc-summary-edge: rgba(60, 220, 130, 0.42);--ui-cmc-summary-ink: #6fe0a4;--ui-cmc-free-edge: rgba(255, 255, 255, 0.16);--ui-cmc-free-hatch: rgba(255, 255, 255, 0.04);--ui-cmc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-cmc-button: var(--ui-cmc-shadow);--ui-cmc-button-hover: 0 0 0 0.5px rgba(255, 255, 255, 0.14), 0 1px 3px 0 rgba(0, 0, 0, 0.45);--ui-cmc-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6)}
`;

/* Demo: three agents whose context fills over 25 seconds, compacts at 14.4s and shows Before for a moment. */

const strong = { color: `var(--ui-cmc-strong, #000)` };
const ClaudeLogo = () => (
  <svg viewBox="0 0 1200 1200" aria-hidden="true">
    <path
      fill="#D97757"
      d="M 233.959793 800.214905 L 468.644287 668.536987 L 472.590637 657.100647 L 468.644287 650.738403 L 457.208069 650.738403 L 417.986633 648.322144 L 283.892639 644.69812 L 167.597321 639.865845 L 54.926208 633.825623 L 26.577238 627.785339 L 3.3e-05 592.751709 L 2.73832 575.27533 L 26.577238 559.248352 L 60.724873 562.228149 L 136.187973 567.382629 L 249.422867 575.194763 L 331.570496 580.026978 L 453.261841 592.671082 L 472.590637 592.671082 L 475.328857 584.859009 L 468.724915 580.026978 L 463.570557 575.194763 L 346.389313 495.785217 L 219.543671 411.865906 L 153.100723 363.543762 L 117.181267 339.060425 L 99.060455 316.107361 L 91.248367 266.01355 L 123.865784 230.093994 L 167.677887 233.073853 L 178.872513 236.053772 L 223.248367 270.201477 L 318.040283 343.570496 L 441.825592 434.738342 L 459.946411 449.798706 L 467.194672 444.64447 L 468.080597 441.020203 L 459.946411 427.409485 L 392.617493 305.718323 L 320.778564 181.932983 L 288.80542 130.630859 L 280.348999 99.865845 C 277.369171 87.221436 275.194641 76.590698 275.194641 63.624268 L 312.322174 13.20813 L 332.8591 6.604126 L 382.389313 13.20813 L 403.248352 31.328979 L 434.013519 101.71814 L 483.865753 212.537048 L 561.181274 363.221497 L 583.812134 407.919434 L 595.892639 449.315491 L 600.40271 461.959839 L 608.214783 461.959839 L 608.214783 454.711609 L 614.577271 369.825623 L 626.335632 265.61084 L 637.771851 131.516846 L 641.718201 93.745117 L 660.402832 48.483276 L 697.530334 24.000122 L 726.52356 37.852417 L 750.362549 72 L 747.060486 94.067139 L 732.886047 186.201416 L 705.100708 330.52356 L 686.979919 427.167847 L 697.530334 427.167847 L 709.61084 415.087341 L 758.496704 350.174561 L 840.644348 247.490051 L 876.885925 206.738342 L 919.167847 161.71814 L 946.308838 140.29541 L 997.61084 140.29541 L 1035.38269 196.429626 L 1018.469849 254.416199 L 965.637634 321.422852 L 921.825562 378.201538 L 859.006714 462.765259 L 819.785278 530.41626 L 823.409424 535.812073 L 832.75177 534.92627 L 974.657776 504.724915 L 1051.328979 490.872559 L 1142.818848 475.167786 L 1184.214844 494.496582 L 1188.724854 514.147644 L 1172.456421 554.335693 L 1074.604126 578.496765 L 959.838989 601.449829 L 788.939636 641.879272 L 786.845764 643.409485 L 789.261841 646.389343 L 866.255127 653.637634 L 899.194702 655.409424 L 979.812134 655.409424 L 1129.932861 666.604187 L 1169.154419 692.537109 L 1192.671265 724.268677 L 1188.724854 748.429688 L 1128.322144 779.194641 L 1046.818848 759.865845 L 856.590759 714.604126 L 791.355774 698.335754 L 782.335693 698.335754 L 782.335693 703.731567 L 836.69812 756.885986 L 936.322205 846.845581 L 1061.073975 962.81897 L 1067.436279 991.490112 L 1051.409424 1014.120911 L 1034.496704 1011.704712 L 924.885986 929.234924 L 882.604126 892.107544 L 786.845764 811.48999 L 780.483276 811.48999 L 780.483276 819.946289 L 802.550415 852.241699 L 919.087341 1027.409424 L 925.127625 1081.127686 L 916.671204 1098.604126 L 886.469849 1109.154419 L 853.288696 1103.114136 L 785.073914 1007.355835 L 714.684631 899.516785 L 657.906067 802.872498 L 650.979858 806.81897 L 617.476624 1167.704834 L 601.771851 1186.147705 L 565.530212 1200 L 535.328857 1177.046997 L 519.302124 1139.919556 L 535.328857 1066.550537 L 554.657776 970.792053 L 570.362488 894.68457 L 584.536926 800.134277 L 592.993347 768.724976 L 592.429626 766.630859 L 585.503479 767.516968 L 514.22821 865.369263 L 405.825531 1011.865906 L 320.053711 1103.677979 L 299.516815 1111.812256 L 263.919525 1093.369263 L 267.221497 1060.429688 L 287.114136 1031.114136 L 405.825531 880.107361 L 477.422913 786.52356 L 523.651062 732.483276 L 523.328918 724.671265 L 520.590698 724.671265 L 205.288605 929.395935 L 149.154434 936.644409 L 124.993355 914.01355 L 127.973183 876.885986 L 139.409409 864.80542 L 234.201385 799.570435 L 233.879227 799.8927 Z"
    />
  </svg>
);
const GitHubLogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={strong}>
    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
  </svg>
);
const VercelLogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={strong}>
    <path d="M24 22.525H0l12-21.05 12 21.05z" />
  </svg>
);
const SlackLogo = () => (
  <svg viewBox="0 0 49.883 49.877" fill="none" aria-hidden="true">
    <g transform="translate(0 0)">
      <path d="M18.3549 10.4784C15.4713 10.4784 13.1157 8.12279 13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V10.4784H18.3549Z" fill="#36C5F0" />
      <path d="M18.3575 13.12C21.2411 13.12 23.5967 15.4756 23.5967 18.3592C23.5967 21.2428 21.2411 23.5984 18.3575 23.5984H5.2392C2.35561 23.5984 0 21.2428 0 18.3592C0 15.4756 2.35561 13.12 5.2392 13.12H18.3575Z" fill="#36C5F0" />
    </g>
    <g transform="translate(26.28 0)">
      <path d="M13.1244 18.3592C13.1244 15.4756 15.48 13.12 18.3636 13.12C21.2472 13.12 23.6028 15.4756 23.6028 18.3592C23.6028 21.2428 21.2472 23.5984 18.3636 23.5984H13.1244V18.3592Z" fill="#2EB67D" />
      <path d="M10.4785 18.3575C10.4785 21.2411 8.12286 23.5967 5.23927 23.5967C2.35568 23.5967 7.4362e-05 21.2411 7.4362e-05 18.3575V5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0C8.12286 0 10.4785 2.35561 10.4785 5.2392V18.3575Z" fill="#2EB67D" />
    </g>
    <g transform="translate(0 26.28)">
      <path d="M10.4784 5.2392C10.4784 8.12279 8.12279 10.4784 5.2392 10.4784C2.35561 10.4784 0 8.12279 0 5.2392C0 2.35561 2.35561 0 5.2392 0H10.4784V5.2392Z" fill="#E01E5A" />
      <path d="M13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V18.3575C23.5941 21.2411 21.2385 23.5967 18.3549 23.5967C15.4713 23.5967 13.1157 21.2411 13.1157 18.3575V5.2392Z" fill="#E01E5A" />
    </g>
    <g transform="translate(26.28 26.28)">
      <path d="M5.23927 13.1157C8.12286 13.1157 10.4785 15.4713 10.4785 18.3549C10.4785 21.2385 8.12286 23.5941 5.23927 23.5941C2.35568 23.5941 7.4362e-05 21.2385 7.4362e-05 18.3549V13.1157H5.23927Z" fill="#ECB22E" />
      <path d="M5.23927 10.4784C2.35568 10.4784 7.4362e-05 8.12279 7.4362e-05 5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0H18.3576C21.2412 0 23.5968 2.35561 23.5968 5.2392C23.5968 8.12279 21.2412 10.4784 18.3576 10.4784H5.23927Z" fill="#ECB22E" />
    </g>
  </svg>
);
const StripeLogo = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect width="24" height="24" rx="6" fill="#635BFF" />
    <path
      fill="#fff"
      transform="translate(5 5) scale(0.5833)"
      d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z"
    />
  </svg>
);
const SentryLogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={strong}>
    <path d="M13.91 2.505c-.873-1.448-2.972-1.448-3.844 0L6.904 7.92a15.478 15.478 0 0 1 8.53 12.811h-2.221A13.301 13.301 0 0 0 5.784 9.814l-2.926 5.06a7.65 7.65 0 0 1 4.435 5.848H2.194a.365.365 0 0 1-.298-.534l1.413-2.402a5.16 5.16 0 0 0-1.614-.913L.296 19.275a2.182 2.182 0 0 0 .812 2.999 2.24 2.24 0 0 0 1.086.288h6.983a9.322 9.322 0 0 0-3.845-8.318l1.11-1.922a11.47 11.47 0 0 1 4.95 10.24h5.915a17.242 17.242 0 0 0-7.885-15.28l2.244-3.845a.37.37 0 0 1 .504-.13c.255.14 9.75 16.708 9.928 16.9a.365.365 0 0 1-.327.543h-2.287c.029.612.029 1.223 0 1.831h2.297a2.206 2.206 0 0 0 1.922-3.31z" />
  </svg>
);
const DatadogLogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `#632CA6` }}>
    <path d="M19.57 17.04l-1.997-1.316-1.665 2.782-1.937-.567-1.706 2.604.087.82 9.274-1.71-.538-5.794zm-8.649-2.498l1.488-.204c.241.108.409.15.697.223.45.117.97.23 1.741-.16.18-.088.553-.43.704-.625l6.096-1.106.622 7.527-10.444 1.882zm11.325-2.712l-.602.115L20.488 0 .789 2.285l2.427 19.693 2.306-.334c-.184-.263-.471-.581-.96-.989-.68-.564-.44-1.522-.039-2.127.53-1.022 3.26-2.322 3.106-3.956-.056-.594-.15-1.368-.702-1.898-.02.22.017.432.017.432s-.227-.289-.34-.683c-.112-.15-.2-.199-.319-.4-.085.233-.073.503-.073.503s-.186-.437-.216-.807c-.11.166-.137.48-.137.48s-.241-.69-.186-1.062c-.11-.323-.436-.965-.343-2.424.6.421 1.924.321 2.44-.439.171-.251.288-.939-.086-2.293-.24-.868-.835-2.16-1.066-2.651l-.028.02c.122.395.374 1.223.47 1.625.293 1.218.372 1.642.234 2.204-.116.488-.397.808-1.107 1.165-.71.358-1.653-.514-1.713-.562-.69-.55-1.224-1.447-1.284-1.883-.062-.477.275-.763.445-1.153-.243.07-.514.192-.514.192s.323-.334.722-.624c.165-.109.262-.178.436-.323a9.762 9.762 0 0 0-.456.003s.42-.227.855-.392c-.318-.014-.623-.003-.623-.003s.937-.419 1.678-.727c.509-.208 1.006-.147 1.286.257.367.53.752.817 1.569.996.501-.223.653-.337 1.284-.509.554-.61.99-.688.99-.688s-.216.198-.274.51c.314-.249.66-.455.66-.455s-.134.164-.259.426l.03.043c.366-.22.797-.394.797-.394s-.123.156-.268.358c.277-.002.838.012 1.056.037 1.285.028 1.552-1.374 2.045-1.55.618-.22.894-.353 1.947.68.903.888 1.609 2.477 1.259 2.833-.294.295-.874-.115-1.516-.916a3.466 3.466 0 0 1-.716-1.562 1.533 1.533 0 0 0-.497-.85s.23.51.23.96c0 .246.03 1.165.424 1.68-.039.076-.057.374-.1.43-.458-.554-1.443-.95-1.604-1.067.544.445 1.793 1.468 2.273 2.449.453.927.186 1.777.416 1.997.065.063.976 1.197 1.15 1.767.306.994.019 2.038-.381 2.685l-1.117.174c-.163-.045-.273-.068-.42-.153.08-.143.241-.5.243-.572l-.063-.111c-.348.492-.93.97-1.414 1.245-.633.359-1.363.304-1.838.156-1.348-.415-2.623-1.327-2.93-1.566 0 0-.01.191.048.234.34.383 1.119 1.077 1.872 1.56l-1.605.177.759 5.908c-.337.048-.39.071-.757.124-.325-1.147-.946-1.895-1.624-2.332-.599-.384-1.424-.47-2.214-.314l-.05.059a2.851 2.851 0 0 1 1.863.444c.654.413 1.181 1.481 1.375 2.124.248.822.42 1.7-.248 2.632-.476.662-1.864 1.028-2.986.237.3.481.705.876 1.25.95.809.11 1.577-.03 2.106-.574.452-.464.69-1.434.628-2.456l.714-.104.258 1.834 11.827-1.424zM15.05 6.848c-.034.075-.085.125-.007.37l.004.014.013.032.032.073c.14.287.295.558.552.696.067-.011.136-.019.207-.023.242-.01.395.028.492.08.009-.048.01-.119.005-.222-.018-.364.072-.982-.626-1.308-.264-.122-.634-.084-.757.068a.302.302 0 0 1 .058.013c.186.066.06.13.027.207m1.958 3.392c-.092-.05-.52-.03-.821.005-.574.068-1.193.267-1.328.372-.247.191-.135.523.047.66.511.382.96.638 1.432.575.29-.038.546-.497.728-.914.124-.288.124-.598-.058-.698m-5.077-2.942c.162-.154-.805-.355-1.556.156-.554.378-.571 1.187-.041 1.646.053.046.096.078.137.104a4.77 4.77 0 0 1 1.396-.412c.113-.125.243-.345.21-.745-.044-.542-.455-.456-.146-.749" />
  </svg>
);
const PostHogLogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={strong}>
    <path d="M9.854 14.5 5 9.647.854 5.5A.5.5 0 0 0 0 5.854V8.44a.5.5 0 0 0 .146.353L5 13.647l.147.146L9.854 18.5l.146.147v-.049c.065.03.134.049.207.049h2.586a.5.5 0 0 0 .353-.854L9.854 14.5zm0-5-4-4a.487.487 0 0 0-.409-.144.515.515 0 0 0-.356.21.493.493 0 0 0-.089.288V8.44a.5.5 0 0 0 .147.353l9 9a.5.5 0 0 0 .853-.354v-2.585a.5.5 0 0 0-.146-.354l-5-5zm1-4a.5.5 0 0 0-.854.354V8.44a.5.5 0 0 0 .147.353l4 4a.5.5 0 0 0 .853-.354V9.854a.5.5 0 0 0-.146-.354l-4-4zm12.647 11.515a3.863 3.863 0 0 1-2.232-1.1l-4.708-4.707a.5.5 0 0 0-.854.354v6.585a.5.5 0 0 0 .5.5H23.5a.5.5 0 0 0 .5-.5v-.6c0-.276-.225-.497-.499-.532zm-5.394.032a.8.8 0 1 1 0-1.6.8.8 0 0 1 0 1.6zM.854 15.5a.5.5 0 0 0-.854.354v2.293a.5.5 0 0 0 .5.5h2.293c.222 0 .39-.135.462-.309a.493.493 0 0 0-.109-.545L.854 15.501zM5 14.647.854 10.5a.5.5 0 0 0-.854.353v2.586a.5.5 0 0 0 .146.353L4.854 18.5l.146.147h2.793a.5.5 0 0 0 .353-.854L5 14.647z" />
  </svg>
);
const OpenAILogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={strong}>
    <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" />
  </svg>
);
const GeminiLogo = () => {
  const id = `gm` + useId().replace(/[^a-zA-Z0-9_-]/g, ``);
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1C7DFF" />
          <stop offset="0.52" stopColor="#1C69FF" />
          <stop offset="1" stopColor="#B04DFF" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id})`} d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81" />
    </svg>
  );
};
const HubSpotLogo = () => (
  <svg viewBox="0 0 24 24" fill="#FF7A59" aria-hidden="true">
    <path d="M18.164 7.93V5.084a2.198 2.198 0 001.267-1.978v-.067A2.2 2.2 0 0017.238.845h-.067a2.2 2.2 0 00-2.193 2.193v.067a2.196 2.196 0 001.252 1.973l.013.006v2.852a6.22 6.22 0 00-2.969 1.31l.012-.01-7.828-6.095A2.497 2.497 0 104.3 4.656l-.012.006 7.697 5.991a6.176 6.176 0 00-1.038 3.446c0 1.343.425 2.588 1.147 3.607l-.013-.02-2.342 2.343a1.968 1.968 0 00-.58-.095h-.002a2.033 2.033 0 102.033 2.033 1.978 1.978 0 00-.1-.595l.005.014 2.317-2.317a6.247 6.247 0 104.782-11.134l-.036-.005zm-.964 9.378a3.206 3.206 0 113.215-3.207v.002a3.206 3.206 0 01-3.207 3.207z" />
  </svg>
);
const NotionLogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={strong}>
    <path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z" />
  </svg>
);

const line = { fill: `none`, stroke: `currentColor`, strokeWidth: 1.6, strokeLinecap: `round`, strokeLinejoin: `round` } as const;
const TerminalIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line}>
    <rect x="3" y="4" width="18" height="16" rx="3" />
    <path d="m7.5 9.5 2.5 2.5-2.5 2.5M12.5 15h4" />
  </svg>
);
const SearchIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </svg>
);
const ReadIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line}>
    <path d="M6 3.5h8l4.5 4.5v12a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5v-16a.5.5 0 0 1 .5-.5Z" />
    <path d="M13.5 3.5V8.5h5" />
  </svg>
);
const EditIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line}>
    <path d="M14.5 5.5 18.5 9.5M4 20l1-4.5L15.8 4.7a1.4 1.4 0 0 1 2 0l1.5 1.5a1.4 1.4 0 0 1 0 2L8.5 19 4 20Z" />
  </svg>
);
const BrowserIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...line}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5s1.1-6.1 3.4-8.5Z" />
  </svg>
);

const TOOLS: ContextItem[] = [
  { label: `GitHub`, icon: <GitHubLogo /> },
  { label: `Terminal`, icon: <TerminalIcon /> },
  { label: `Search`, icon: <SearchIcon /> },
  { label: `Read file`, icon: <ReadIcon /> },
  { label: `Edit file`, icon: <EditIcon /> },
  { label: `Browser`, icon: <BrowserIcon /> },
  { label: `Vercel`, icon: <VercelLogo /> },
  { label: `Sentry`, icon: <SentryLogo /> },
  { label: `Stripe`, icon: <StripeLogo /> },
  { label: `Slack`, icon: <SlackLogo /> },
  { label: `Datadog`, icon: <DatadogLogo /> },
  { label: `PostHog`, icon: <PostHogLogo /> },
];

/** A block of the demo script: it appears at `from` seconds, grows by `size(t)`, and squeezes away after `until`. */
type Part = Omit<ContextBlock, "tokens"> & { from: number; size: (t: number) => number; until?: number; drop?: boolean };

const COMPACT_AT = 14.4; // seconds into the loop
const SQUEEZE = 1.2; // seconds the squeezed blocks take to shrink away
const LOOP = 25;
const easeOut = (x: number) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
const grow = (from: number, to: number, over = 0.8) => (t: number) => to * easeOut((t - from) / over);

const FIXER: Part[] = [
  { id: `system`, label: `System prompt`, kind: `system`, from: 0, size: () => 6200, detail: `Coding agent instructions and repo rules` },
  { id: `tools`, label: `Tool definitions`, kind: `tools`, from: 0, size: () => 14800, items: TOOLS },
  { id: `memory`, label: `Project memory`, kind: `memory`, from: 0, size: () => 9400, detail: `Notes from earlier sessions in this repo` },
  { id: `spec`, label: `checkout.spec.ts`, kind: `file`, from: 0.8, size: grow(0.8, 8200), detail: `Read at 0:09` },
  { id: `payment`, label: `payment.ts`, kind: `file`, from: 2.2, size: grow(2.2, 17600), detail: `Read at 0:24` },
  { id: `chat`, label: `Chat`, kind: `chat`, from: 1.2, size: (t) => 2e3 + Math.max(0, t - 1.2) * 3100, until: COMPACT_AT, detail: `41 turns with you and the agent` },
  { id: `run1`, label: `Test run \xB7 20\xD7`, kind: `result`, from: 4.4, size: grow(4.4, 22400), until: COMPACT_AT, detail: `18 passed, 2 failed` },
  { id: `mock`, label: `stripe.ts (mock)`, icon: <StripeLogo />, kind: `file`, from: 5.8, size: grow(5.8, 11800), detail: `Read at 0:48` },
  { id: `search`, label: `Search results`, kind: `result`, drop: true, from: 7.2, size: grow(7.2, 15600), until: COMPACT_AT, detail: `"confirmPayment" in 14 files` },
  { id: `receipt`, label: `receipt.tsx`, kind: `file`, from: 8.8, size: grow(8.8, 23800), detail: `Read at 1:32` },
  { id: `run2`, label: `Test run \xB7 20\xD7`, kind: `result`, from: 10.6, size: grow(10.6, 21200), until: COMPACT_AT, detail: `20 passed` },
  { id: `summary`, label: `Summary`, kind: `summary`, from: COMPACT_AT, size: grow(COMPACT_AT, 8600, SQUEEZE), detail: `The chat and old tool results, squeezed` },
  { id: `chat2`, label: `Chat`, kind: `chat`, from: 16.2, size: (t) => 1200 + Math.max(0, t - COMPACT_AT - SQUEEZE - 0.6) * 1400, detail: `Since the summary` },
];
const SCOUT: Part[] = [
  { id: `system`, label: `System prompt`, kind: `system`, from: 0, size: () => 5200, detail: `Read-only explorer, map before you change` },
  { id: `tools`, label: `Tool definitions`, kind: `tools`, from: 0, size: () => 9800, items: [TOOLS[0], TOOLS[2], TOOLS[3], TOOLS[1], TOOLS[5]] },
  { id: `memory`, label: `Project memory`, kind: `memory`, from: 0, size: () => 7400, detail: `The last refactor's notes` },
  { id: `api`, label: `src/api/`, kind: `file`, from: 0.8, size: grow(0.8, 62e3, 1.2), detail: `38 files read at 0:12` },
  { id: `chat`, label: `Chat`, kind: `chat`, from: 1.2, size: (t) => 1500 + Math.max(0, t - 1.2) * 2450, until: COMPACT_AT, detail: `12 turns with you and the agent` },
  { id: `billing`, label: `src/billing/`, kind: `file`, from: 2.4, size: grow(2.4, 88e3, 1.2), detail: `51 files read at 0:40` },
  { id: `grep`, label: `Search results`, kind: `result`, drop: true, from: 3.4, size: grow(3.4, 38e3), until: COMPACT_AT, detail: `"useSession" in 212 files` },
  { id: `web`, label: `src/web/`, kind: `file`, from: 4.6, size: grow(4.6, 104e3, 1.2), detail: `73 files read at 1:18` },
  { id: `ui`, label: `packages/ui/`, kind: `file`, from: 7, size: grow(7, 71e3, 1.2), detail: `64 files read at 2:05` },
  { id: `deps`, label: `Dependency graph`, kind: `result`, from: 9.6, size: grow(9.6, 46e3), until: COMPACT_AT, detail: `1,240 imports between 9 packages` },
  { id: `cover`, label: `Test coverage`, kind: `result`, from: 11.4, size: grow(11.4, 18e3), until: COMPACT_AT, detail: `71% lines, 4 packages under 50%` },
  { id: `summary`, label: `Summary`, kind: `summary`, from: COMPACT_AT, size: grow(COMPACT_AT, 21e3, SQUEEZE), detail: `The chat and old tool results, squeezed` },
  { id: `chat2`, label: `Chat`, kind: `chat`, from: 16.2, size: (t) => 1200 + Math.max(0, t - COMPACT_AT - SQUEEZE - 0.6) * 2400, detail: `Since the summary` },
];
const TRIAGE: Part[] = [
  { id: `system`, label: `System prompt`, kind: `system`, from: 0, size: () => 4800, detail: `Support agent tone and refund rules` },
  {
    id: `tools`,
    label: `Tool definitions`,
    kind: `tools`,
    from: 0,
    size: () => 11200,
    items: [{ label: `Stripe`, icon: <StripeLogo /> }, { label: `HubSpot`, icon: <HubSpotLogo /> }, { label: `Notion`, icon: <NotionLogo /> }, TOOLS[9], TOOLS[2]],
  },
  { id: `memory`, label: `Support playbook`, kind: `memory`, from: 0, size: () => 6400, detail: `How refunds were handled before` },
  { id: `policy`, label: `Refund policy`, icon: <NotionLogo />, kind: `file`, from: 0.8, size: grow(0.8, 12400), detail: `From Notion, read at 0:06` },
  { id: `chat`, label: `Chat`, kind: `chat`, from: 1.2, size: (t) => 1500 + Math.max(0, t - 1.2) * 2080, until: COMPACT_AT, detail: `4 tickets so far` },
  { id: `t4821`, label: `Ticket #4821`, kind: `result`, from: 2.2, size: grow(2.2, 9200), until: COMPACT_AT, detail: `Charged twice for the annual plan` },
  { id: `charges`, label: `Stripe charges`, icon: <StripeLogo />, kind: `result`, from: 3.8, size: grow(3.8, 14600), until: COMPACT_AT, detail: `18 charges for 3 customers` },
  { id: `contact`, label: `HubSpot contact`, icon: <HubSpotLogo />, kind: `result`, from: 5.6, size: grow(5.6, 8800), until: COMPACT_AT, detail: `Acme Inc., 3 open deals` },
  { id: `orders`, label: `Order history`, kind: `result`, drop: true, from: 7.4, size: grow(7.4, 10600), until: COMPACT_AT, detail: `Last 24 months` },
  { id: `t4830`, label: `Ticket #4830`, kind: `result`, from: 9.4, size: grow(9.4, 16400), until: COMPACT_AT, detail: `Refund after the trial ended` },
  { id: `summary`, label: `Summary`, kind: `summary`, from: COMPACT_AT, size: grow(COMPACT_AT, 7200, SQUEEZE), detail: `Tickets handled so far, squeezed` },
  { id: `chat2`, label: `Chat`, kind: `chat`, from: 16.2, size: (t) => 1e3 + Math.max(0, t - COMPACT_AT - SQUEEZE - 0.6) * 1200, detail: `Since the summary` },
];
const AGENTS: (ContextAgent & { parts: Part[] })[] = [
  { id: `fixer`, name: `Checkout fixer`, model: `Opus 5.5`, icon: <ClaudeLogo />, limit: 2e5, parts: FIXER },
  { id: `scout`, name: `Codebase scout`, model: `Gemini Pro`, icon: <GeminiLogo />, limit: 5e5, parts: SCOUT },
  { id: `triage`, name: `Support triage`, model: `GPT-5`, icon: <OpenAILogo />, limit: 128e3, parts: TRIAGE },
];

/** The blocks at second t of the loop. */
const blocksAt = (parts: Part[], t: number): ContextBlock[] =>
  parts
    .filter((p) => t >= p.from)
    .flatMap(({ from, size, until, drop, ...block }) => {
      let tokens = size(Math.min(t, until ?? t));
      if (until !== undefined && t > until) tokens *= 1 - easeOut((t - until) / SQUEEZE);
      return tokens > 40 ? [{ ...block, tokens: Math.round(tokens) }] : [];
    });
const compactionOf = (parts: Part[]): ContextCompaction => ({
  before: blocksAt(parts, COMPACT_AT),
  summarized: parts.filter((p) => p.until !== undefined && !p.drop).map((p) => p.id),
  dropped: parts.filter((p) => p.drop).map((p) => p.id),
  summary: `summary`,
});
const COMPACTED = 15.9;
const SHOW_BEFORE = [17.3, 20.9]; // the demo flips to Before for a moment

function DemoBody() {
  const [agent, setAgent] = useState(AGENTS[0].id);
  const [view, setView] = useState<"before" | "after" | null>(null);
  const [time, setTime] = useState(0);
  const start = useRef(performance.now());
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      let t = (performance.now() - start.current) / 1e3;
      if (t > LOOP) {
        start.current = performance.now();
        t = 0;
        setView(null);
      }
      setTime(t);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  const current = AGENTS.find((a) => a.id === agent) ?? AGENTS[0];
  const compacting = time >= 13.8 && time < 16;
  const compacted = time >= COMPACTED;
  const compaction = useMemo(() => (compacted ? compactionOf(current.parts) : null), [compacted, current]);
  const shownView = view ?? (time >= SHOW_BEFORE[0] && time < SHOW_BEFORE[1] ? `before` : `after`);
  return (
    <div className="cm-demo" style={{ gridTemplateColumns: "minmax(0, 680px)", justifyContent: "center", width: "100%", display: "grid" }}>
      <ContextMap
        blocks={blocksAt(current.parts, time)}
        limit={current.limit}
        agents={AGENTS}
        agent={agent}
        onAgentChange={(id) => {
          setAgent(id);
          start.current = performance.now();
          setTime(0);
          setView(null);
        }}
        compaction={compaction}
        view={shownView}
        onViewChange={setView}
        status={compacting ? `Compacting` : undefined}
      />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .cm-demo{align-self:center;padding-inline:24px}@media (width<=760px){.stage .cm-demo{margin-top:84px;margin-bottom:36px;padding-inline:0}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-context-map" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
