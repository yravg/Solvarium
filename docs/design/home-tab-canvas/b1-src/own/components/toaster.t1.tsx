// Toaster, template 1: affectUI's Toaster (clean style), ported one to one.
// A global toast() function with success, error, info, loading and promise variants, rendered by <Toaster />
// as a stack that fans out on hover or focus, pauses its timers, swipes away and jumps into focus with F8.
import {
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

export type ToastId = string | number;
export type ToastType = "default" | "success" | "error" | "info" | "loading";
export type ToastAction = { label: ReactNode; onClick: (event: MouseEvent<HTMLButtonElement>) => void };
export type ToastOptions = {
  id?: ToastId;
  description?: ReactNode;
  action?: ToastAction;
  duration?: number;
  icon?: ReactNode;
  toaster?: string;
  onDismiss?: (id: ToastId) => void;
};
export type ToastMessage = ReactNode | { title: ReactNode; description?: ReactNode };
export type ToasterPosition = "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";
export type ToasterProps = {
  position?: ToasterPosition;
  inline?: boolean;
  id?: string;
  duration?: number;
  visibleToasts?: number;
  expand?: boolean;
  offset?: number;
  gap?: number;
  hotkey?: string | null;
  hairline?: boolean;
  closeButton?: boolean;
  label?: string;
  className?: string;
};

type ToastItem = Omit<ToastOptions, "id"> & { id: ToastId; type: ToastType; title: ReactNode; version: number; removing?: boolean };
type Layout = { y: number; scale: number; height: number; z: number; behind: boolean; hidden: boolean };

// A tiny module store, so toast() works anywhere without a hook or context.
let toasts: ToastItem[] = [];
const listeners = new Set<() => void>();
const SERVER: ToastItem[] = [];
let counter = 0;
const emit = (next: ToastItem[]) => {
  toasts = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => toasts;
const serverSnapshot = () => SERVER;

/** Adds a toast, or updates the live toast with the same id in place. onlyUpdate skips adding (promise results). */
function show(type: ToastType, title: ToastMessage, options: ToastOptions = {}, onlyUpdate = false): ToastId {
  if (isMessage(title)) {
    options = { description: title.description, ...options };
    title = title.title;
  }
  const { id, ...rest } = options;
  const existing = id === undefined ? undefined : toasts.find((t) => sameId(t.id, id) && !t.removing);
  if (existing) {
    emit(toasts.map((t) => (t === existing ? { ...t, ...rest, type, title: title as ReactNode, version: t.version + 1 } : t)));
    return existing.id;
  }
  const newId = id ?? `toast-${++counter}`;
  if (!onlyUpdate) emit([...toasts.filter((t) => !sameId(t.id, newId)), { ...rest, id: newId, type, title: title as ReactNode, version: 0 }]);
  return newId;
}

const EXIT_MS = 420;
const sameId = (a: ToastId, b: ToastId) => String(a) === String(b);

function dismiss(id?: ToastId) {
  const closing = toasts.filter((t) => !t.removing && (id === undefined || sameId(t.id, id)));
  if (!closing.length) return;
  emit(toasts.map((t) => (closing.includes(t) ? { ...t, removing: true } : t)));
  closing.forEach((t) => t.onDismiss?.(t.id));
  window.setTimeout(() => emit(toasts.filter((t) => !(t.removing && closing.some((c) => c.id === t.id)))), EXIT_MS);
}

const isMessage = (m: unknown): m is { title: ReactNode; description?: ReactNode } =>
  typeof m === "object" && !!m && !isValidElement(m) && !Array.isArray(m) && "title" in m;
const asMessage = (m: ToastMessage) => (isMessage(m) ? m : { title: m, description: undefined });

function promise<T>(
  task: Promise<T> | (() => Promise<T>),
  messages: { loading: ToastMessage; success: ToastMessage | ((value: T) => ToastMessage); error: ToastMessage | ((error: unknown) => ToastMessage) },
  options: ToastOptions = {},
) {
  const p = typeof task === "function" ? task() : task;
  const loading = asMessage(messages.loading);
  const id = show("loading", loading.title, { ...options, description: loading.description });
  const settle = (type: ToastType, message: ToastMessage) => {
    const m = asMessage(message);
    show(type, m.title, { ...options, id, description: m.description }, true);
  };
  p.then(
    (value) => settle("success", typeof messages.success === "function" ? messages.success(value) : messages.success),
    (error) => settle("error", typeof messages.error === "function" ? messages.error(error) : messages.error),
  );
  return p;
}

export const toast = Object.assign((title: ToastMessage, options?: ToastOptions) => show("default", title, options), {
  success: (title: ToastMessage, options?: ToastOptions) => show("success", title, options),
  error: (title: ToastMessage, options?: ToastOptions) => show("error", title, options),
  info: (title: ToastMessage, options?: ToastOptions) => show("info", title, options),
  loading: (title: ToastMessage, options?: ToastOptions) => show("loading", title, options),
  promise,
  dismiss,
});

/** One icon for every state: a ring that spins while loading and draws a check, an x or an i. */
function StatusIcon() {
  return (
    <svg viewBox="0 0 24 24" className="ui-tsc__status" aria-hidden="true">
      <g className="ui-tsc__spin">
        <circle className="ui-tsc__ring" cx="12" cy="12" r="9.25" pathLength={1} />
      </g>
      <path className="ui-tsc__mark ui-tsc__check" d="M8.3 12.4l2.5 2.5 4.9-5.3" pathLength={1} />
      <path className="ui-tsc__mark ui-tsc__x1" d="M9.5 9.5l5 5" pathLength={1} />
      <path className="ui-tsc__mark ui-tsc__x2" d="M14.5 9.5l-5 5" pathLength={1} />
      <path className="ui-tsc__info" d="M12 11.2v4.6M12 8.2h.01" />
    </svg>
  );
}
const CloseGlyph = () => (
  <svg viewBox="0 0 24 24" className="ui-tsc__glyph" aria-hidden="true">
    <path d="M7.5 7.5l9 9M16.5 7.5l-9 9" />
  </svg>
);

const key = (t: ToastItem) => String(t.id);
const validDuration = (n: unknown) => (typeof n === "number" && (n === Infinity || (Number.isFinite(n) && n >= 0)) ? n : undefined);
const present = (v: unknown) => v != null && v !== "" && v !== false;

type Swipe = { pointer: number; x: number; y: number; axis: "x" | "y" | null; samples: { v: number; at: number }[] };

function Toast({
  t,
  layout,
  edge,
  paused,
  defaultDuration,
  hairline,
  closeButton,
  onHeight,
}: {
  t: ToastItem;
  layout: Layout;
  edge: 1 | -1;
  paused: boolean;
  defaultDuration: number;
  hairline: boolean;
  closeButton: boolean;
  onHeight: (id: string, height: number) => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [swiping, setSwiping] = useState(false);
  const [ghost, setGhost] = useState<{ title: ReactNode; description?: ReactNode; version: number } | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<HTMLDivElement>(null);
  const shown = useRef({ title: t.title, description: t.description, version: t.version });
  const ghostTimer = useRef(0);
  const timer = useRef({ version: -1, left: 0 });
  const drag = useRef<Swipe | null>(null);
  const swiped = useRef(false);
  const removing = !!t.removing;
  const [iconBroken, setIconBroken] = useState(false);

  useEffect(() => setIconBroken(false), [t.icon]);
  // Two frames, so the enter transition starts from the off-screen position.
  useEffect(() => {
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setMounted(true)));
    return () => cancelAnimationFrame(frame);
  }, []);
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const id = key(t);
    const measure = () => onHeight(id, content.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);
  // An update in place crossfades the old text out.
  useLayoutEffect(() => {
    const prev = shown.current;
    if (prev.version === t.version) return;
    shown.current = { title: t.title, description: t.description, version: t.version };
    if (prev.title !== t.title || prev.description !== t.description) {
      setGhost(prev);
      window.clearTimeout(ghostTimer.current);
      ghostTimer.current = window.setTimeout(() => setGhost(null), 320);
    }
  }, [t.version]);
  useEffect(() => () => window.clearTimeout(ghostTimer.current), []);

  const duration = validDuration(t.duration) ?? validDuration(defaultDuration) ?? 4000;
  const timed = t.type !== "loading" && Number.isFinite(duration);
  const running = timed && !paused && !swiping && !removing;
  // The timer keeps its remaining time across pauses; an update restarts it.
  useEffect(() => {
    if (timer.current.version !== t.version) timer.current = { version: t.version, left: duration };
    if (!running) return;
    const version = t.version;
    const start = Date.now();
    const handle = window.setTimeout(() => dismiss(t.id), Math.max(0, timer.current.left));
    return () => {
      window.clearTimeout(handle);
      if (timer.current.version === version) timer.current.left -= Date.now() - start;
    };
  }, [running, t.version, duration, t.id]);

  const onPointerDown = (e: PointerEvent<HTMLLIElement>) => {
    if (e.button !== 0 || removing || (e.target as HTMLElement).closest("button, a, input, textarea, select")) return;
    drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, axis: null, samples: [] };
    swiped.current = false;
  };
  const onPointerMove = (e: PointerEvent<HTMLLIElement>) => {
    const d = drag.current;
    const el = swipeRef.current;
    if (!d || d.pointer !== e.pointerId || !el) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.hypot(dx, dy) < 6) return;
      d.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      e.currentTarget.setPointerCapture(e.pointerId);
      swiped.current = true;
      setSwiping(true);
      el.style.transition = "none";
    }
    let v = d.axis === "x" ? dx : dy;
    // Sideways or toward the edge moves freely; away from the edge rubber-bands.
    const free = d.axis === "x" || v * edge > 0;
    if (!free) v = Math.sign(v) * Math.abs(v) ** 0.7 * 0.6;
    const size = d.axis === "x" ? el.offsetWidth : el.offsetHeight * 2;
    el.style.transform = d.axis === "x" ? `translateX(${v}px)` : `translateY(${v}px)`;
    el.style.opacity = free ? String(Math.max(0.25, 1 - Math.abs(v) / (size * 1.1))) : "";
    d.samples.push({ v, at: e.timeStamp });
    if (d.samples.length > 6) d.samples.shift();
  };
  const onPointerEnd = (e: PointerEvent<HTMLLIElement>) => {
    const d = drag.current;
    const el = swipeRef.current;
    if (!d || d.pointer !== e.pointerId) return;
    drag.current = null;
    if (!d.axis || !el) return;
    setSwiping(false);
    const last = d.samples[d.samples.length - 1] ?? { v: 0, at: 0 };
    const first = d.samples[0] ?? last;
    const velocity = last.at > first.at ? (last.v - first.v) / (last.at - first.at) : 0;
    const free = d.axis === "x" || last.v * edge > 0;
    const flick = Math.abs(velocity) > 0.45 && Math.sign(velocity) === Math.sign(last.v);
    if (e.type === "pointerup" && free && (Math.abs(last.v) > 64 || flick)) {
      const distance = (d.axis === "x" ? el.offsetWidth : el.offsetHeight) + 48;
      el.style.transition = "transform 300ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease";
      el.style.transform = `${d.axis === "x" ? "translateX" : "translateY"}(${Math.sign(last.v) * distance}px)`;
      el.style.opacity = "0";
      dismiss(t.id);
    } else {
      el.style.transition = "";
      el.style.transform = "";
      el.style.opacity = "";
    }
  };

  const away = -edge;
  let transform = `translateY(${away * layout.y}px) scale(${layout.scale})`;
  if (!mounted) transform = `translateY(${edge * 100}%) scale(${layout.scale})`;
  if (removing) transform = `translateY(${away * layout.y + edge * 10}px) scale(${layout.scale * 0.96})`;
  const customIcon = !iconBroken && t.icon != null && t.type !== "loading";
  const icon = customIcon ? t.icon : t.type === "default" ? null : <StatusIcon />;

  return (
    <li
      className="ui-tsc__toast"
      data-toast-id={key(t)}
      data-type={t.type}
      data-behind={layout.behind || undefined}
      data-removing={removing || undefined}
      data-swiping={swiping || undefined}
      tabIndex={0}
      inert={layout.hidden || removing}
      style={{
        transform,
        opacity: !mounted || removing || layout.hidden ? 0 : 1,
        height: layout.height ? `${layout.height}px` : undefined,
        zIndex: layout.z,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClickCapture={(e) => {
        // A swipe that ends over a button must not click it.
        if (swiped.current) {
          swiped.current = false;
          e.stopPropagation();
          e.preventDefault();
        }
      }}
    >
      <div ref={swipeRef} className="ui-tsc__swipe">
        <div className="ui-tsc__card">
          <div ref={contentRef} className="ui-tsc__content" data-action={t.action ? "" : undefined}>
            {icon && (
              <span className="ui-tsc__icon" data-type={customIcon ? "custom" : t.type} onErrorCapture={() => setIconBroken(true)}>
                {icon}
              </span>
            )}
            <div className="ui-tsc__text">
              <div key={t.version} className="ui-tsc__copy" data-changed={t.version > 0 || undefined}>
                {present(t.title) && (
                  <div className="ui-tsc__title" dir="auto">
                    {t.title}
                  </div>
                )}
                {present(t.description) && (
                  <div className="ui-tsc__desc" dir="auto">
                    {t.description}
                  </div>
                )}
              </div>
              {ghost && (
                <div key={`ghost-${ghost.version}`} className="ui-tsc__copy ui-tsc__ghost" aria-hidden="true">
                  {present(ghost.title) && (
                    <div className="ui-tsc__title" dir="auto">
                      {ghost.title}
                    </div>
                  )}
                  {present(ghost.description) && (
                    <div className="ui-tsc__desc" dir="auto">
                      {ghost.description}
                    </div>
                  )}
                </div>
              )}
            </div>
            {t.action && (
              <button
                type="button"
                className="ui-tsc__action"
                title={typeof t.action.label === "string" ? t.action.label : undefined}
                onClick={(e) => {
                  t.action!.onClick(e);
                  if (!e.defaultPrevented) dismiss(t.id);
                }}
              >
                <span className="ui-tsc__action-label" dir="auto">
                  {t.action.label}
                </span>
              </button>
            )}
          </div>
          {hairline && timed && (
            <span
              key={t.version}
              className="ui-tsc__timer"
              aria-hidden="true"
              style={{ animationDuration: `${duration}ms`, animationPlayState: running ? "running" : "paused" }}
            />
          )}
        </div>
        {closeButton && (
          <button type="button" className="ui-tsc__close" aria-label="Dismiss notification" onClick={() => dismiss(t.id)}>
            <CloseGlyph />
          </button>
        )}
      </div>
    </li>
  );
}

const POSITIONS: ToasterPosition[] = ["top-left", "top-center", "top-right", "bottom-left", "bottom-center", "bottom-right"];
const PEEK = 10; // px each stacked toast peeks out
const SHRINK = 0.05; // scale step per stacked toast
const HIDDEN: Layout = { y: 0, scale: 1, height: 0, z: 0, behind: false, hidden: true };

export function Toaster({
  position = "bottom-right",
  inline = false,
  id,
  duration = 4000,
  visibleToasts = 3,
  expand = false,
  offset,
  gap = 10,
  hotkey = "F8",
  hairline = true,
  closeButton = true,
  label = "Notifications",
  className,
}: ToasterProps) {
  const all = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tapped, setTapped] = useState(false);
  const [hiddenPage, setHiddenPage] = useState(false);
  const [politeText, setPoliteText] = useState("");
  const [alertText, setAlertText] = useState("");
  const regionRef = useRef<HTMLElement>(null);
  const lastLayouts = useRef(new Map<string, Layout>());
  const frontHeight = useRef(0);
  const returnFocus = useRef<Element | null>(null);
  const pointerType = useRef("mouse");
  const announced = useRef(new Map<string, number>());
  const [y, x] = (POSITIONS.includes(position) ? position : "bottom-right").split("-");
  const edge: 1 | -1 = y === "bottom" ? 1 : -1;
  const list = all.filter((t) => (t.toaster ?? null) === (id ?? null)).reverse();
  const live = list.filter((t) => !t.removing);
  const expanded = expand || hovered || focused || tapped;
  const paused = hovered || focused || tapped || hiddenPage;
  const limit = Number.isFinite(visibleToasts) ? Math.max(1, Math.floor(visibleToasts)) : 3;
  const spacing = Number.isFinite(gap) ? gap : 10;
  const onHeight = useCallback((tid: string, h: number) => {
    setHeights((prev) => (prev[tid] === h ? prev : { ...prev, [tid]: h }));
  }, []);
  // Collapsed toasts all take the front toast's height; keep the last known one while it leaves.
  const front = (live[0] && heights[key(live[0])]) || frontHeight.current;
  if (front) frontHeight.current = front;

  const layouts = new Map<string, Layout>();
  let stacked = 0;
  live.forEach((t, i) => {
    const h = heights[key(t)] ?? 0;
    const depth = Math.min(i, limit - 1);
    const layout: Layout = expanded
      ? { y: stacked, scale: 1, height: h, z: live.length - i, behind: false, hidden: i >= limit }
      : { y: depth * PEEK, scale: 1 - depth * SHRINK, height: i === 0 ? h : front, z: live.length - i, behind: i > 0, hidden: i >= limit };
    if (i < limit) stacked += h + spacing;
    layouts.set(key(t), layout);
    lastLayouts.current.set(key(t), layout);
  });
  const visible = Math.min(live.length, limit);
  const listHeight = live.length ? (expanded ? Math.max(0, stacked - spacing) : front + PEEK * (visible - 1)) : 0;

  useEffect(() => {
    const ids = new Set(list.map(key));
    setHeights((prev) => {
      const gone = Object.keys(prev).filter((k) => !ids.has(k));
      if (!gone.length) return prev;
      const next = { ...prev };
      gone.forEach((k) => delete next[k]);
      return next;
    });
    lastLayouts.current.forEach((_, k) => !ids.has(k) && lastLayouts.current.delete(k));
    if (!live.length) setTapped(false);
  }, [all]);

  // Announce each new or changed toast once; errors go to the alert region.
  useEffect(() => {
    const region = regionRef.current;
    if (!region) return;
    live.forEach((t) => {
      const k = key(t);
      if (announced.current.get(k) === t.version) return;
      announced.current.set(k, t.version);
      const text = Array.from(region.querySelectorAll<HTMLElement>("[data-toast-id]"))
        .find((el) => el.dataset.toastId === k)
        ?.querySelector(".ui-tsc__copy:not(.ui-tsc__ghost)")
        ?.textContent?.trim();
      // A trailing no-break space makes a repeated message count as new.
      if (text) (t.type === "error" ? setAlertText : setPoliteText)((prev) => (prev === text ? `${text} ` : text));
    });
    announced.current.forEach((_, k) => !list.some((t) => key(t) === k) && announced.current.delete(k));
  }, [all]);

  useEffect(() => {
    const update = () => setHiddenPage(document.visibilityState === "hidden");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  useEffect(() => {
    if (!tapped) return;
    const onDown = (e: globalThis.PointerEvent) => {
      if (!regionRef.current?.contains(e.target as Node)) setTapped(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [tapped]);

  const toastElements = () => Array.from(regionRef.current?.querySelectorAll<HTMLElement>("[data-toast-id]:not([data-removing])") ?? []);
  useEffect(() => {
    if (!hotkey) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== hotkey && e.code !== hotkey) return;
      const target = toastElements().find((el) => !el.inert);
      if (!target) return;
      e.preventDefault();
      if (!regionRef.current?.contains(document.activeElement)) returnFocus.current = document.activeElement;
      target.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hotkey]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Escape" || !live.length) return;
    e.preventDefault();
    e.stopPropagation();
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-toast-id]");
    const closing = live.find((t) => key(t) === el?.dataset.toastId) ?? live[0];
    const index = live.indexOf(closing);
    dismiss(closing.id);
    // Focus moves to the next toast, else back to where F8 came from.
    const next = live.filter((t) => t !== closing)[Math.min(index, live.length - 2)];
    const nextEl = next && toastElements().find((n) => n.dataset.toastId === key(next));
    if (nextEl) nextEl.focus();
    else if (returnFocus.current && (returnFocus.current as HTMLElement).isConnected) (returnFocus.current as HTMLElement).focus();
    else (document.activeElement as HTMLElement | null)?.blur();
  };
  const onFocus = (e: FocusEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).matches(":focus-visible")) setFocused(true);
  };
  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocused(false);
  };
  const style = { "--ui-tsc-offset": offset !== undefined && Number.isFinite(offset) ? `${offset}px` : undefined } as CSSProperties;

  return (
    <section
      ref={regionRef}
      className={["ui-tsc", className].filter(Boolean).join(" ")}
      data-y={y}
      data-x={x}
      data-inline={inline || undefined}
      data-expanded={expanded || undefined}
      data-empty={!live.length || undefined}
      aria-label={hotkey ? `${label} (${hotkey})` : label}
      tabIndex={-1}
      style={style}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      onPointerDownCapture={(e) => (pointerType.current = e.pointerType)}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setHovered(false)}
      onClick={() => pointerType.current !== "mouse" && live.length > 1 && setTapped(true)}
    >
      <style href="ui-toaster-clean" precedence="default">{CSS}</style>
      <ol className="ui-tsc__list" style={{ height: `${listHeight}px` }}>
        {list.map((t) => (
          <Toast
            key={key(t)}
            t={t}
            layout={layouts.get(key(t)) ?? lastLayouts.current.get(key(t)) ?? HIDDEN}
            edge={edge}
            paused={paused || (layouts.get(key(t))?.hidden ?? false)}
            defaultDuration={duration}
            hairline={hairline}
            closeButton={closeButton}
            onHeight={onHeight}
          />
        ))}
      </ol>
      <div className="ui-tsc__sr" role="status" aria-live="polite">
        {politeText}
      </div>
      <div className="ui-tsc__sr" role="alert">
        {alertText}
      </div>
    </section>
  );
}

const CSS = `.ui-tsc{--ui-tsc-card: #ffffff;--ui-tsc-strong: #000000;--ui-tsc-ink: rgba(0, 0, 0, 0.88);--ui-tsc-text: rgba(0, 0, 0, 0.61);--ui-tsc-icon: rgba(0, 0, 0, 0.447);--ui-tsc-faint: rgba(0, 0, 0, 0.27);--ui-tsc-hairline: rgba(0, 0, 0, 0.1);--ui-tsc-success: #1a9a52;--ui-tsc-danger: #e5484d;--ui-tsc-accent: rgba(0, 96, 226, 0.765);--ui-tsc-focus: rgba(0, 96, 226, 0.35);--ui-tsc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-tsc-shadow-hover: 0 0 0 0.5px rgba(0, 0, 0, 0.1), 0 1px 1px -1px rgba(0, 0, 0, 0.12), 0 1px 3px 0 rgba(0, 0, 0, 0.07);--ui-tsc-shadow-float: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05), 0 10px 24px -10px rgba(0, 0, 0, 0.14);--ui-tsc-ease: cubic-bezier(0.22, 1, 0.36, 1);--ui-tsc-width: 356px;--ui-tsc-offset: 24px;position: fixed;z-index: 9999;box-sizing: border-box;container-type: inline-size;width: var(--ui-tsc-width);max-width: calc(100% - 2 * var(--ui-tsc-offset));margin: 0;padding: 0;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-tsc-text);text-align: left;-webkit-font-smoothing: antialiased;outline: none}.ui-tsc[data-inline]{position: absolute;z-index: 20;--ui-tsc-offset: 20px}.ui-tsc[data-empty]{pointer-events: none}.ui-tsc *, .ui-tsc *::before, .ui-tsc *::after{box-sizing: border-box}:where(.ui-tsc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}:where(.ui-tsc) svg{display: block;flex: none}.ui-tsc button:focus-visible{outline: 2px solid var(--ui-tsc-focus);outline-offset: 1px}.ui-tsc[data-y="bottom"]{bottom: var(--ui-tsc-offset)}.ui-tsc[data-y="top"]{top: var(--ui-tsc-offset)}.ui-tsc[data-x="right"]{right: var(--ui-tsc-offset)}.ui-tsc[data-x="left"]{left: var(--ui-tsc-offset)}.ui-tsc[data-x="center"]{left: 50%;transform: translateX(-50%)}.ui-tsc:not([data-inline])[data-y="bottom"]{bottom: max(var(--ui-tsc-offset), env(safe-area-inset-bottom))}.ui-tsc__list{position: relative;margin: 0;padding: 0;list-style: none}.ui-tsc__toast{position: absolute;left: 0;right: 0;outline: none;touch-action: none;-webkit-user-select: none;user-select: none;transition: transform 440ms var(--ui-tsc-ease), opacity 320ms ease, height 380ms var(--ui-tsc-ease)}.ui-tsc[data-y="bottom"] .ui-tsc__toast{bottom: 0;transform-origin: 50% 0}.ui-tsc[data-y="top"] .ui-tsc__toast{top: 0;transform-origin: 50% 100%}.ui-tsc__toast[data-removing]{pointer-events: none;transition: transform 380ms var(--ui-tsc-ease), opacity 260ms ease, height 380ms var(--ui-tsc-ease)}.ui-tsc__swipe{position: relative;height: 100%;transition: transform 460ms cubic-bezier(0.34, 1.3, 0.64, 1), opacity 260ms ease}.ui-tsc__toast[data-swiping]{cursor: grabbing}.ui-tsc__card{position: relative;height: 100%;overflow: hidden;border-radius: 10px;background: var(--ui-tsc-card);box-shadow: var(--ui-tsc-shadow-float)}.ui-tsc__toast:focus-visible .ui-tsc__card{outline: 2px solid var(--ui-tsc-focus);outline-offset: 2px}.ui-tsc__content{display: flex;align-items: flex-start;gap: 8px;padding: 12px 14px 12px 12px;transition: opacity 260ms ease}.ui-tsc__content[data-action]{padding-right: 12px}.ui-tsc__toast[data-behind] .ui-tsc__content, .ui-tsc__toast[data-behind] .ui-tsc__timer{opacity: 0}.ui-tsc__text{position: relative;flex: 1;min-width: 0}.ui-tsc__title{font-weight: 500;line-height: 20px;color: var(--ui-tsc-strong);overflow-wrap: anywhere}.ui-tsc__desc{font-size: 13px;line-height: 20px;color: var(--ui-tsc-text);overflow-wrap: anywhere}.ui-tsc__copy[data-changed]{animation: ui-tsc-text-in 300ms var(--ui-tsc-ease) both}.ui-tsc__ghost{position: absolute;top: 0;left: 0;right: 0;pointer-events: none;animation: ui-tsc-text-out 220ms ease both}.ui-tsc__icon{display: grid;place-items: center;flex: none;width: 16px;height: 20px;color: var(--ui-tsc-icon);transition: color 300ms ease}.ui-tsc__icon[data-type="success"]{color: var(--ui-tsc-success)}.ui-tsc__icon[data-type="error"]{color: var(--ui-tsc-danger)}.ui-tsc__icon[data-type="info"]{color: var(--ui-tsc-accent)}.ui-tsc__icon[data-type="custom"]{overflow: hidden}.ui-tsc__icon[data-type="custom"] > *{width: 16px;height: 16px;object-fit: contain}.ui-tsc__status{width: 16px;height: 16px;overflow: visible;fill: none;stroke: currentColor;stroke-width: 1.8;stroke-linecap: round;stroke-linejoin: round}.ui-tsc__icon[data-type="success"] .ui-tsc__status, .ui-tsc__icon[data-type="error"] .ui-tsc__status{animation: ui-tsc-pop 460ms cubic-bezier(0.34, 1.56, 0.64, 1) both}.ui-tsc__spin{transform-box: fill-box;transform-origin: center;animation: ui-tsc-spin 760ms linear infinite;animation-play-state: paused}.ui-tsc__icon[data-type="loading"] .ui-tsc__spin{animation-play-state: running}.ui-tsc__ring{stroke-dasharray: 1 0;stroke-opacity: 0.24;transition: stroke-dasharray 560ms var(--ui-tsc-ease), stroke-opacity 360ms ease}.ui-tsc__icon[data-type="loading"] .ui-tsc__ring{stroke-dasharray: 0.28 0.72;stroke-opacity: 1}.ui-tsc__mark{stroke-dasharray: 1;stroke-dashoffset: 1;opacity: 0}.ui-tsc__info{opacity: 0;transition: opacity 240ms ease}.ui-tsc__icon[data-type="success"] .ui-tsc__check, .ui-tsc__icon[data-type="error"] .ui-tsc__x1, .ui-tsc__icon[data-type="error"] .ui-tsc__x2{opacity: 1;stroke-dashoffset: 0;animation: ui-tsc-draw 340ms var(--ui-tsc-ease) 160ms both}.ui-tsc__icon[data-type="error"] .ui-tsc__x2{animation-delay: 260ms}.ui-tsc__icon[data-type="info"] .ui-tsc__info{opacity: 1}.ui-tsc__action{flex: none;align-self: center;height: 28px;margin: -4px 0;padding: 0 10px;border-radius: 6px;font-size: 13px;font-weight: 500;line-height: 20px;white-space: nowrap;transition: background-color 140ms ease, box-shadow 140ms ease, transform 160ms var(--ui-tsc-ease)}:where(.ui-tsc) .ui-tsc__action{background: var(--ui-tsc-card);box-shadow: var(--ui-tsc-shadow);color: var(--ui-tsc-strong)}.ui-tsc__action{flex: 0 1 auto;min-width: 0;max-width: 50%}.ui-tsc__action-label{display: block;overflow: hidden;text-overflow: ellipsis;white-space: nowrap}.ui-tsc__action:hover{box-shadow: var(--ui-tsc-shadow-hover)}.ui-tsc__action:active{transform: scale(0.97)}.ui-tsc__close{position: absolute;top: -7px;left: -7px;z-index: 1;display: grid;place-items: center;width: 20px;height: 20px;border-radius: 50%;opacity: 0;transform: scale(0.8);transition: opacity 160ms ease, transform 200ms var(--ui-tsc-ease), color 160ms ease, box-shadow 160ms ease}:where(.ui-tsc) .ui-tsc__close{background: var(--ui-tsc-card);box-shadow: var(--ui-tsc-shadow);color: var(--ui-tsc-icon)}.ui-tsc__close::before{content: "";position: absolute;inset: -6px}.ui-tsc__close:hover{color: var(--ui-tsc-ink);box-shadow: var(--ui-tsc-shadow-hover)}.ui-tsc__toast:not([data-behind]):hover .ui-tsc__close, .ui-tsc__toast:not([data-behind]):focus-within .ui-tsc__close{opacity: 1;transform: none}.ui-tsc__glyph{width: 10px;height: 10px;fill: none;stroke: currentColor;stroke-width: 2.2;stroke-linecap: round}.ui-tsc__timer{position: absolute;left: 12px;right: 12px;bottom: 0;height: 1px;background: var(--ui-tsc-hairline);transform-origin: left;animation-name: ui-tsc-timer;animation-timing-function: linear;animation-fill-mode: both;transition: opacity 260ms ease}.ui-tsc__sr{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}@keyframes ui-tsc-spin{to{transform: rotate(360deg)}}@keyframes ui-tsc-draw{from{stroke-dashoffset: 1}to{stroke-dashoffset: 0}}@keyframes ui-tsc-pop{0%{transform: scale(0.82)}55%{transform: scale(1.08)}100%{transform: scale(1)}}@keyframes ui-tsc-timer{from{transform: scaleX(1)}to{transform: scaleX(0)}}@keyframes ui-tsc-text-in{from{opacity: 0;transform: translateY(4px);filter: blur(3px)}to{opacity: 1;transform: none;filter: none}}@keyframes ui-tsc-text-out{from{opacity: 1}to{opacity: 0;transform: translateY(-4px);filter: blur(3px)}}@container (max-width: 300px){.ui-tsc__content{padding: 10px 12px 10px 10px}}@media (max-width: 600px){.ui-tsc, .ui-tsc[data-x]{left: 12px;right: 12px;width: auto;max-width: none;transform: none}.ui-tsc[data-y="bottom"]{bottom: 12px}.ui-tsc:not([data-inline])[data-y="bottom"]{bottom: max(12px, env(safe-area-inset-bottom))}.ui-tsc[data-y="top"]{top: 12px}}@media (hover: none) and (pointer: coarse){.ui-tsc__toast:not([data-behind]) .ui-tsc__close{opacity: 1;transform: none}.ui-tsc__close{width: 24px;height: 24px;top: -8px;left: -8px}.ui-tsc__close::before{inset: -8px}.ui-tsc__action{height: 36px;margin: -8px -2px -8px 0;padding: 0 14px}}@media (prefers-reduced-motion: reduce){.ui-tsc *:not(.ui-tsc__spin):not(.ui-tsc__timer), .ui-tsc *::before, .ui-tsc *::after{animation: none !important;transition: none !important}}:where([data-reduce="1"]) .ui-tsc *:not(.ui-tsc__spin):not(.ui-tsc__timer), :where([data-reduce="1"]) .ui-tsc *::before, :where([data-reduce="1"]) .ui-tsc *::after{animation: none !important;transition: none !important}:where(.dark, [data-theme="dark"]) .ui-tsc{--ui-tsc-card: #1c1c1e;--ui-tsc-strong: #ffffff;--ui-tsc-ink: rgba(255, 255, 255, 0.9);--ui-tsc-text: rgba(255, 255, 255, 0.62);--ui-tsc-icon: rgba(255, 255, 255, 0.46);--ui-tsc-faint: rgba(255, 255, 255, 0.3);--ui-tsc-hairline: rgba(255, 255, 255, 0.14);--ui-tsc-success: #3ec27a;--ui-tsc-danger: #ff6369;--ui-tsc-accent: #4d8dff;--ui-tsc-focus: rgba(77, 141, 255, 0.5);--ui-tsc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-tsc-shadow-hover: 0 0 0 0.5px rgba(255, 255, 255, 0.16), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-tsc-shadow-float: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4), 0 12px 28px -10px rgba(0, 0, 0, 0.6)}:where(.dark, [data-theme="dark"]) .ui-tsc .ui-tsc__action{background: rgba(255, 255, 255, 0.06)}:where(.dark, [data-theme="dark"]) .ui-tsc .ui-tsc__close{background: #2a2a2d}`;

const wait = (ms: number, fail = false) => new Promise<void>((resolve, reject) => window.setTimeout(() => (fail ? reject(Error("Timeout")) : resolve()), ms));
const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);
const PATHS = {
  save: "M6 4h9.5L20 8.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 4v4.5h7V4M8 20v-6h8v6",
  trash: "M4.5 7h15M10 11v5.5M14 11v5.5M6 7l.8 11.2A2 2 0 0 0 8.8 20h6.4a2 2 0 0 0 2-1.8L18 7M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2",
  upload: "M12 15V4M7.5 8.5 12 4l4.5 4.5M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15",
  sync: "M19.5 12a7.5 7.5 0 0 1-13.3 4.8M4.5 12a7.5 7.5 0 0 1 13.3-4.8M18 3.5v4h-4M6 20.5v-4h4",
  doc: "M7 3.5h7l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5zM14 3.5V8h4.5M8.5 12.5h7M8.5 16h5",
};

// The demo page's own stylesheet (site stage and card preview rules left out).
const DEMO_CSS = `.toaster-demo{--toaster-demo-tray:#f0f0f0;--toaster-demo-card:#fff;--toaster-demo-line:#ececec;--toaster-demo-ink:#171717;--toaster-demo-muted:#8f8f8f;--toaster-demo-hover:#f5f5f5;--toaster-demo-focus:#17171738;-webkit-font-smoothing:antialiased;place-items:center;padding:24px 16px;font-family:Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:grid;position:absolute;inset:0}:where(.dark,[data-theme=dark]) .toaster-demo{--toaster-demo-tray:#111113;--toaster-demo-card:#19191b;--toaster-demo-line:#2a2a2e;--toaster-demo-ink:#ededed;--toaster-demo-muted:#8b8b92;--toaster-demo-hover:#1f1f22;--toaster-demo-focus:#ffffff4d}.toaster-demo__col{justify-items:center;gap:14px;width:min(100%,356px);display:grid}.toaster-demo__slot{width:100%;height:232px;position:relative}.toaster-demo__slot .ui-ts{--ui-ts-offset:0px;--ui-ts-width:100%}@media (width<=600px){.toaster-demo__slot .ui-ts{top:0;left:0;right:0}}.toaster-demo__panel{background:var(--toaster-demo-tray);border-radius:20px;width:100%;padding:4px}.toaster-demo__card{background:var(--toaster-demo-card);box-shadow:0 0 0 1px var(--toaster-demo-line), 0 1px 2px #0000000a;border-radius:16px;padding:14px}.toaster-demo__head{align-items:center;gap:10px;padding:0 2px 14px;display:flex}.toaster-demo__doc{background:var(--toaster-demo-tray);width:34px;height:34px;color:var(--toaster-demo-ink);border-radius:10px;place-items:center;display:grid}.toaster-demo__meta{min-width:0;display:grid}.toaster-demo__name{color:var(--toaster-demo-ink);font-size:14px;font-weight:500;line-height:20px}.toaster-demo__sub{color:var(--toaster-demo-muted);font-size:12.5px;line-height:18px}.toaster-demo svg{fill:none;stroke:currentColor;stroke-width:1.8px;stroke-linecap:round;stroke-linejoin:round;flex:none;width:16px;height:16px}.toaster-demo__grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;display:grid}.toaster-demo__btn{background:var(--toaster-demo-card);height:38px;box-shadow:0 0 0 1px var(--toaster-demo-line);font:inherit;color:var(--toaster-demo-ink);white-space:nowrap;text-overflow:ellipsis;cursor:pointer;border:0;border-radius:10px;align-items:center;gap:8px;min-width:0;margin:0;padding:0 12px;font-size:13px;font-weight:500;transition:background-color .16s,transform .16s;display:flex;overflow:hidden}.toaster-demo__btn svg{color:var(--toaster-demo-muted)}.toaster-demo__btn:hover{background:var(--toaster-demo-hover)}.toaster-demo__btn:active{transform:scale(.98)}.toaster-demo__btn:focus-visible{outline:2px solid var(--toaster-demo-focus);outline-offset:2px}.toaster-demo__foot{color:var(--toaster-demo-muted);text-align:center;margin:0;padding:10px 12px 8px;font-size:12.5px}.toaster-demo__foot kbd{background:var(--toaster-demo-card);min-width:22px;box-shadow:0 0 0 1px var(--toaster-demo-line);font:inherit;color:var(--toaster-demo-ink);border-radius:5px;padding:0 5px;font-size:11.5px;line-height:18px;display:inline-block}@media (width<=760px){.toaster-demo{place-items:start center;padding:56px 12px 16px}}@media (hover:none) and (pointer:coarse){.toaster-demo__btn{height:44px}}@media (width<=360px){.toaster-demo__card{padding:10px}.toaster-demo__btn{gap:6px;padding:0 9px;font-size:12.5px}}.toaster-demo--clean{--toaster-demo-card:#fff;--toaster-demo-strong:#000;--toaster-demo-ink:#000000e0;--toaster-demo-muted:#00000073;--toaster-demo-icon:#00000072;--toaster-demo-shadow:0 0 0 .5px #0000000f, 0 1px 1px -1px #0000001a, 0 1px 2px 0 #0000000d;--toaster-demo-shadow-hover:0 0 0 .5px #0000001a, 0 1px 1px -1px #0000001f, 0 1px 3px 0 #00000012;--toaster-demo-focus:#0060e259;font-family:Inter,InterVariable,ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif}:where(.dark,[data-theme=dark]) .toaster-demo--clean{--toaster-demo-card:#1c1c1e;--toaster-demo-strong:#fff;--toaster-demo-ink:#ffffffe6;--toaster-demo-muted:#ffffff73;--toaster-demo-icon:#ffffff75;--toaster-demo-shadow:0 0 0 .5px #ffffff1a, 0 1px 2px 0 #0006;--toaster-demo-shadow-hover:0 0 0 .5px #ffffff29, 0 1px 2px 0 #0006;--toaster-demo-focus:#4d8dff80}.toaster-demo--clean .toaster-demo__col{gap:12px}.toaster-demo--clean .toaster-demo__slot .ui-tsc{--ui-tsc-offset:0px;--ui-tsc-width:100%}@media (width<=600px){.toaster-demo--clean .toaster-demo__slot .ui-tsc{top:0;left:0;right:0}}.toaster-demo--clean .toaster-demo__panel{background:0 0;border-radius:10px;padding:0}.toaster-demo--clean .toaster-demo__card{box-shadow:var(--toaster-demo-shadow);border-radius:10px;padding:12px}.toaster-demo--clean .toaster-demo__head{gap:10px;padding:0 0 12px}.toaster-demo--clean .toaster-demo__doc{background:var(--toaster-demo-card);width:32px;height:32px;box-shadow:var(--toaster-demo-shadow);color:var(--toaster-demo-icon);border-radius:6px}.toaster-demo--clean .toaster-demo__name{color:var(--toaster-demo-strong);font-size:13px;line-height:20px}.toaster-demo--clean .toaster-demo__sub{color:var(--toaster-demo-muted);font-size:12px;line-height:16px}.toaster-demo--clean svg{stroke-width:1.6px}.toaster-demo--clean .toaster-demo__grid{gap:8px}.toaster-demo--clean .toaster-demo__btn{height:28px;box-shadow:var(--toaster-demo-shadow);color:var(--toaster-demo-strong);border-radius:6px;gap:6px;padding:0 10px 0 6px;line-height:20px;transition:box-shadow .14s,transform .16s}.toaster-demo--clean .toaster-demo__btn svg{color:var(--toaster-demo-icon)}.toaster-demo--clean .toaster-demo__btn:hover{background:var(--toaster-demo-card);box-shadow:var(--toaster-demo-shadow-hover)}.toaster-demo--clean .toaster-demo__btn:active{transform:scale(.97)}.toaster-demo--clean .toaster-demo__btn:focus-visible{outline-offset:1px}.toaster-demo--clean .toaster-demo__foot{color:var(--toaster-demo-muted);padding:10px 0 0;font-size:12px;line-height:16px}.toaster-demo--clean .toaster-demo__foot kbd{min-width:20px;box-shadow:var(--toaster-demo-shadow);color:var(--toaster-demo-ink);border-radius:4px;padding:0 5px;font-size:11px;line-height:16px}@media (hover:none) and (pointer:coarse){.toaster-demo--clean .toaster-demo__btn{height:36px}}`;

function DemoBody() {
  const toasterId = useId();
  const sent = useRef(new Set<ToastId>());
  const scoped = (options: ToastOptions = {}) => ({ toaster: toasterId, ...options });
  const track = (tid: ToastId) => sent.current.add(tid);
  const saveDraft = (options?: ToastOptions) => track(toast.success("Draft saved", scoped({ description: "Q3 Board Report · all changes kept", ...options })));
  const deleteFile = (options?: ToastOptions) =>
    track(
      toast("File moved to trash", {
        ...scoped(options),
        description: "Budget-2027.xlsx",
        icon: <Icon d={PATHS.trash} />,
        action: { label: "Undo", onClick: () => track(toast.success("File restored", scoped({ description: "Budget-2027.xlsx is back in Reports" }))) },
      }),
    );
  const upload = (options?: ToastOptions) => {
    const tid = `${toasterId}-upload-${Date.now()}`;
    track(tid);
    toast.promise(
      wait(2400),
      {
        loading: { title: "Uploading report…", description: "Q3-Board-Report.pdf · 4.2 MB" },
        success: { title: "Report uploaded", description: "Shared with 4 people in Finance" },
        error: "Upload failed",
      },
      { ...scoped(options), id: tid },
    );
  };
  useEffect(() => {
    const timers = [
      window.setTimeout(() => saveDraft({ duration: 9000 }), 500),
      window.setTimeout(() => deleteFile({ duration: 9000 }), 1300),
      window.setTimeout(() => upload({ duration: 9000 }), 2100),
    ];
    const ids = sent.current;
    return () => {
      timers.forEach(clearTimeout);
      ids.forEach((tid) => toast.dismiss(tid));
      ids.clear();
    };
  }, []);
  return (
    <div className="toaster-demo toaster-demo--clean">
      <style href="ui-toaster-demo" precedence="default">{DEMO_CSS}</style>
      <div className="toaster-demo__col">
        <div className="toaster-demo__panel">
          <div className="toaster-demo__card">
            <div className="toaster-demo__head">
              <span className="toaster-demo__doc">
                <Icon d={PATHS.doc} />
              </span>
              <div className="toaster-demo__meta">
                <span className="toaster-demo__name">Q3 Board Report</span>
                <span className="toaster-demo__sub">Finance · edited 2 min ago</span>
              </div>
            </div>
            <div className="toaster-demo__grid">
              <button type="button" className="toaster-demo__btn" onClick={() => saveDraft()}>
                <Icon d={PATHS.save} />
                Save draft
              </button>
              <button type="button" className="toaster-demo__btn" onClick={() => deleteFile()}>
                <Icon d={PATHS.trash} />
                Delete file
              </button>
              <button type="button" className="toaster-demo__btn" onClick={() => upload()}>
                <Icon d={PATHS.upload} />
                Upload report
              </button>
              <button
                type="button"
                className="toaster-demo__btn"
                onClick={() => {
                  const tid = `${toasterId}-sync-${Date.now()}`;
                  track(tid);
                  toast.promise(
                    wait(2200, true),
                    {
                      loading: "Syncing with Google Drive…",
                      success: "Synced",
                      error: { title: "Couldn't sync", description: "Google Drive didn't respond. Try again in a minute." },
                    },
                    scoped({ id: tid }),
                  );
                }}
              >
                <Icon d={PATHS.sync} />
                Sync
              </button>
            </div>
          </div>
          <p className="toaster-demo__foot">
            Press <kbd>F8</kbd> to jump to notifications
          </p>
        </div>
        <div className="toaster-demo__slot">
          <Toaster id={toasterId} inline position="top-center" />
        </div>
      </div>
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `@media (width>=761px){.stage .toaster-demo--clean .toaster-demo__col{zoom:1.1;width:min(100%,324px)}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-toaster" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
