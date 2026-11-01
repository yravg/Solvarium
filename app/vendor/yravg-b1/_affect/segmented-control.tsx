// affectUI's Segmented Control (component-uGOWYpxY.js): radio group or tabs with a sliding pill (tray) or underline,
// counts and badges, drag to switch, keyboard arrows, and soft fade edges when the options overflow.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

export type SegmentOption = {
  value: string | number;
  label?: ReactNode;
  icon?: ReactNode;
  count?: number | string;
  badge?: ReactNode;
  disabled?: boolean;
  ariaLabel?: string;
  /** id of the panel a tab controls (kind="tabs") */
  controls?: string;
};
export type SegmentedControlProps = {
  options: SegmentOption[];
  value?: SegmentOption["value"];
  defaultValue?: SegmentOption["value"];
  onChange?: (value: SegmentOption["value"]) => void;
  size?: "sm" | "md" | "lg";
  variant?: "tray" | "underline";
  fullWidth?: boolean;
  kind?: "radio" | "tabs";
  disabled?: boolean;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  className?: string;
};

export function SegmentedControl({
  options,
  value,
  defaultValue,
  onChange,
  size = `md`,
  variant = `tray`,
  fullWidth = false,
  kind = `radio`,
  disabled = false,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledby,
  className,
}: SegmentedControlProps) {
  let items = useMemo(() => {
      let t3 = new Set();
      return (Array.isArray(options) ? options : []).filter((e3) =>
        !e3 || e3.value == null || t3.has(String(e3.value)) ? false : (t3.add(String(e3.value)), true),
      );
    }, [options]),
    safeSize = size === `sm` || size === `lg` ? size : `md`,
    safeVariant = variant === `underline` ? variant : `tray`,
    [inner, setInner] = useState(() => defaultValue ?? items.find((e3) => !e3.disabled)?.value),
    current = value === undefined ? inner : value,
    rootRef = useRef(null),
    scrollerRef = useRef(null),
    trackRef = useRef(null),
    pillRef = useRef(null),
    currentRef = useRef(current);
  currentRef.current = current;
  let animatingRef = useRef(false),
    animTimer = useRef(0),
    lastValue = useRef(undefined),
    pointer = useRef(null),
    optionEls = () => Array.from(trackRef.current?.querySelectorAll(`:scope > .ui-seg__opt`) ?? []),
    activeIndex = items.findIndex((e3) => e3.value === current),
    focusIndex = activeIndex >= 0 ? activeIndex : items.findIndex((e3) => !e3.disabled),
    select = (e3) => {
      let n2 = items.find((t3) => t3.value === e3);
      !n2 ||
        n2.disabled ||
        disabled ||
        e3 === currentRef.current ||
        ((currentRef.current = e3), value === undefined && setInner(e3), onChange?.(e3));
    },
    sizeOptions = () => {
      let e3 = optionEls();
      if (!e3.length || !trackRef.current) return;
      let t3 = getComputedStyle(e3[0]),
        n2 = parseFloat(t3.paddingLeft) + parseFloat(t3.paddingRight),
        r2 = e3.map((e4) => e4.firstElementChild.offsetWidth + n2);
      fullWidth
        ? (trackRef.current.style.setProperty(`--ui-seg-min`, `${Math.max(...r2)}px`), e3.forEach((e4) => (e4.style.width = ``)))
        : e3.forEach((e4, t4) => (e4.style.width = `${r2[t4]}px`));
    },
    movePill = (e3) => {
      let t3 = trackRef.current,
        n2 = pillRef.current;
      if (!t3 || !n2) return;
      let r2 = t3.querySelector(`:scope > .ui-seg__opt[data-active]`);
      if (!r2 || !r2.offsetWidth) {
        n2.style.opacity = `0`;
        return;
      }
      let i3 = r2.offsetLeft,
        a2 = r2.offsetWidth;
      if (safeVariant === `underline`) {
        let e4 = r2.firstElementChild;
        ((i3 += e4.offsetLeft), (a2 = e4.offsetWidth));
      }
      let o2 = !n2.dataset.ready || (!e3 && !animatingRef.current),
        s2 = parseFloat(n2.style.left) || 0;
      (!o2 && i3 !== s2 && (n2.dataset.dir = i3 > s2 ? `right` : `left`),
        o2 && (n2.style.transition = `none`),
        (n2.style.opacity = `1`),
        (n2.style.left = `${i3}px`),
        (n2.style.right = `${t3.clientWidth - i3 - a2}px`),
        o2 && ((n2.dataset.ready = `1`), n2.offsetWidth, (n2.style.transition = ``)));
    },
    updateFades = () => {
      let e3 = scrollerRef.current;
      if (!e3) return;
      let t3 = e3.scrollWidth - e3.clientWidth;
      (rootRef.current?.toggleAttribute(`data-overflow`, t3 > 1),
        e3.style.setProperty(`--ui-seg-fade-l`, e3.scrollLeft > 1 ? `24px` : `0px`),
        e3.style.setProperty(`--ui-seg-fade-r`, e3.scrollLeft < t3 - 1 ? `24px` : `0px`));
    },
    scrollToActive = (e3) => {
      let t3 = scrollerRef.current,
        n2 = trackRef.current,
        r2 = n2?.querySelector(`:scope > .ui-seg__opt[data-active]`);
      if (!t3 || !n2 || !r2 || t3.scrollWidth <= t3.clientWidth + 1) return;
      let i3 = n2.offsetLeft + r2.offsetLeft - (t3.clientWidth - r2.offsetWidth) / 2;
      t3.scrollTo({ left: Math.max(0, i3), behavior: e3 ? `smooth` : `auto` });
    };
  (useLayoutEffect(() => {
    let e3 = trackRef.current,
      t3 = scrollerRef.current;
    if (!e3 || !t3) return;
    let n2 = () => {
      (sizeOptions(), movePill(false), updateFades());
    };
    n2();
    let r2 = requestAnimationFrame(() => rootRef.current?.setAttribute(`data-ready`, ``)),
      i3 = 0,
      a2 = new ResizeObserver(() => {
        (cancelAnimationFrame(i3), (i3 = requestAnimationFrame(n2)));
      });
    return (
      a2.observe(t3),
      a2.observe(e3),
      e3.querySelectorAll(`.ui-seg__opt, .ui-seg__content`).forEach((e4) => a2.observe(e4)),
      () => {
        (a2.disconnect(), cancelAnimationFrame(i3), cancelAnimationFrame(r2));
      }
    );
  }, [items.length, fullWidth, safeVariant, safeSize]),
    useLayoutEffect(() => {
      if (lastValue.current === current) return;
      let e3 = lastValue.current === undefined;
      ((lastValue.current = current),
        e3 ||
          ((animatingRef.current = true),
          clearTimeout(animTimer.current),
          (animTimer.current = window.setTimeout(() => (animatingRef.current = false), 440))),
        movePill(!e3),
        scrollToActive(!e3));
      let t3 = trackRef.current;
      !e3 && t3 && t3.contains(document.activeElement) && optionEls()[activeIndex]?.focus({ preventScroll: true });
    }, [current]),
    useEffect(() => () => clearTimeout(animTimer.current), []));
  let onKeyDown = (e3) => {
      let t3 = items.filter((e4) => !e4.disabled);
      if (!t3.length || disabled) return;
      let n2 = kind === `radio` ? [`ArrowLeft`, `ArrowUp`] : [`ArrowLeft`],
        r2 = kind === `radio` ? [`ArrowRight`, `ArrowDown`] : [`ArrowRight`],
        i3 = t3.findIndex((e4) => e4.value === currentRef.current),
        a2;
      (n2.includes(e3.key)
        ? (a2 = t3[(i3 - 1 + t3.length) % t3.length])
        : r2.includes(e3.key)
          ? (a2 = t3[(i3 + 1) % t3.length])
          : e3.key === `Home`
            ? (a2 = t3[0])
            : e3.key === `End` && (a2 = t3[t3.length - 1]),
        a2 && (e3.preventDefault(), select(a2.value), optionEls()[items.indexOf(a2)]?.focus()));
    },
    optionAt = (e3) => {
      let t3 = -1,
        n2 = 1 / 0;
      return (
        optionEls().forEach((r2, i3) => {
          let a2 = r2.getBoundingClientRect(),
            o2 = e3 < a2.left ? a2.left - e3 : e3 > a2.right ? e3 - a2.right : 0;
          o2 < n2 && ((n2 = o2), (t3 = i3));
        }),
        items[t3]
      );
    },
    endPointer = () => {
      ((pointer.current = null), rootRef.current?.removeAttribute(`data-pressed`));
    },
    onPointerDown = (e3) => {
      if (disabled || e3.button !== 0) return;
      let t3 = optionAt(e3.clientX);
      if (!t3 || t3.disabled) return;
      let n2 = e3.pointerType === `touch`,
        r2 = !n2 || t3.value === currentRef.current;
      if (
        ((pointer.current = { id: e3.pointerId, touch: n2, drag: r2, x: e3.clientX, moved: false }),
        r2 && rootRef.current?.setAttribute(`data-pressed`, ``),
        !n2)
      ) {
        select(t3.value);
        try {
          e3.currentTarget.setPointerCapture(e3.pointerId);
        } catch {}
      }
    },
    onPointerMove = (e3) => {
      let t3 = pointer.current;
      if (
        !t3 ||
        t3.id !== e3.pointerId ||
        (!t3.moved && Math.abs(e3.clientX - t3.x) < (t3.touch ? 8 : 3)) ||
        ((t3.moved = true), !t3.drag)
      )
        return;
      let n2 = optionAt(e3.clientX);
      n2 && !n2.disabled && select(n2.value);
    },
    onPointerUp = (e3) => {
      let t3 = pointer.current;
      if (t3 && t3.id === e3.pointerId) {
        if (t3.touch && !t3.moved) {
          let t4 = optionAt(e3.clientX);
          t4 && select(t4.value);
        }
        endPointer();
      }
    },
    isTabs = kind === `tabs`;
  return (
    <div
      ref={rootRef}
      className={[`ui-seg`, className].filter(Boolean).join(` `)}
      data-size={safeSize}
      data-variant={safeVariant}
      data-full={fullWidth || undefined}
      data-disabled={disabled || undefined}
    >
      <style href="ui-segmented-control" precedence="default">
        {SEGMENTED_CSS}
      </style>
      <div ref={scrollerRef} className="ui-seg__scroller" onScroll={updateFades}>
        <div
          ref={trackRef}
          className="ui-seg__track"
          role={isTabs ? `tablist` : `radiogroup`}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledby}
          aria-disabled={disabled || undefined}
          aria-orientation={isTabs ? `horizontal` : undefined}
          onKeyDown={onKeyDown}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={endPointer}
          onLostPointerCapture={endPointer}
        >
          <span ref={pillRef} className="ui-seg__pill" aria-hidden="true" />
          {items.map((e3, t3) => {
            let n2 = t3 === activeIndex,
              i3 = e3.label ?? (e3.icon ? null : String(e3.value)),
              o2 = formatCount(e3.count);
            return (
              <button
                key={String(e3.value)}
                type="button"
                className="ui-seg__opt"
                role={isTabs ? `tab` : `radio`}
                aria-checked={isTabs ? undefined : n2}
                aria-selected={isTabs ? n2 : undefined}
                aria-controls={isTabs ? e3.controls : undefined}
                aria-label={e3.ariaLabel}
                data-active={n2 || undefined}
                disabled={e3.disabled || disabled}
                tabIndex={t3 === focusIndex ? 0 : -1}
                onClick={() => select(e3.value)}
              >
                <span className="ui-seg__content">
                  {e3.icon && (
                    <span className="ui-seg__icon" onErrorCapture={(e4) => (e4.target.style.visibility = `hidden`)}>
                      {e3.icon}
                    </span>
                  )}
                  {i3 != null && (
                    <span className="ui-seg__label" dir="auto">
                      <span className="ui-seg__text">{i3}</span>
                      <span className="ui-seg__text ui-seg__text-bold" aria-hidden="true">
                        {i3}
                      </span>
                    </span>
                  )}
                  {o2 != null && o2 !== `` && (
                    <span key={String(o2)} className="ui-seg__count">
                      {o2}
                    </span>
                  )}
                  {e3.badge != null && <span className="ui-seg__badge">{e3.badge}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const formatCount = (e2) => (typeof e2 == `number` ? (Number.isFinite(e2) ? e2.toLocaleString(`en-US`) : null) : e2);

const SEGMENTED_CSS = `
/* Animatable custom properties: the equal segment width and the soft edges glide too */
@property --ui-seg-min { syntax: "<length>"; inherits: true; initial-value: 0px; }
@property --ui-seg-fade-l { syntax: "<length>"; inherits: false; initial-value: 0px; }
@property --ui-seg-fade-r { syntax: "<length>"; inherits: false; initial-value: 0px; }

.ui-seg {
  --ui-seg-tray: #f0f0f0;
  --ui-seg-pill: #ffffff;
  --ui-seg-line: #ececec;
  --ui-seg-ink: #171717;
  --ui-seg-text: #404040;
  --ui-seg-soft: #737373;
  --ui-seg-muted: #8f8f8f;
  --ui-seg-count: rgba(0, 0, 0, 0.06);
  --ui-seg-accent: #2f6bff;
  --ui-seg-accent-soft: rgba(47, 107, 255, 0.1);
  --ui-seg-pill-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.08), 0 2px 8px -2px rgba(0, 0, 0, 0.06);
  --ui-seg-focus: rgba(23, 23, 23, 0.22);
  --ui-seg-ease: cubic-bezier(0.22, 1, 0.36, 1);
  /* Size: md */
  --ui-seg-h: 30px;
  --ui-seg-px: 12px;
  --ui-seg-fs: 13.5px;
  --ui-seg-r: 11px;
  --ui-seg-pad: 3px;
  --ui-seg-icon: 15px;
  --ui-seg-gap: 20px;
  box-sizing: border-box;
  display: inline-flex;
  max-width: 100%;
  min-width: 0;
  vertical-align: middle;
  border-radius: var(--ui-seg-r);
  background: var(--ui-seg-tray);
  font-family: "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  font-size: var(--ui-seg-fs);
  line-height: 1;
  color: var(--ui-seg-soft);
  -webkit-font-smoothing: antialiased;
}
.ui-seg[data-size="sm"] { --ui-seg-h: 26px; --ui-seg-px: 10px; --ui-seg-fs: 12.5px; --ui-seg-r: 9px; --ui-seg-pad: 2px; --ui-seg-icon: 14px; --ui-seg-gap: 16px; }
.ui-seg[data-size="lg"] { --ui-seg-h: 36px; --ui-seg-px: 16px; --ui-seg-fs: 14px; --ui-seg-r: 13px; --ui-seg-pad: 4px; --ui-seg-icon: 16px; --ui-seg-gap: 24px; }
.ui-seg[data-full] { display: flex; width: 100%; }
.ui-seg[data-disabled] { opacity: 0.5; pointer-events: none; }
.ui-seg *, .ui-seg *::before, .ui-seg *::after { box-sizing: border-box; }
:where(.ui-seg) button { margin: 0; border: 0; background: none; font: inherit; color: inherit; cursor: pointer; }
:where(.ui-seg) svg { display: block; flex: none; }

/* Scrolls sideways only when it doesn't fit; the padding keeps focus rings from being cut off */
.ui-seg__scroller {
  position: relative;
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  padding: var(--ui-seg-pad);
  border-radius: inherit;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  -webkit-mask-image: linear-gradient(to right, transparent, #000 var(--ui-seg-fade-l), #000 calc(100% - var(--ui-seg-fade-r)), transparent);
  mask-image: linear-gradient(to right, transparent, #000 var(--ui-seg-fade-l), #000 calc(100% - var(--ui-seg-fade-r)), transparent);
  transition: --ui-seg-fade-l 200ms ease, --ui-seg-fade-r 200ms ease;
}
.ui-seg__scroller::-webkit-scrollbar { display: none; }

.ui-seg__track {
  position: relative;
  display: flex;
  width: max-content;
  min-width: 100%;
  /* Horizontal drags move the pill; vertical ones still scroll the page */
  touch-action: pan-y;
  -webkit-user-select: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}
/* When it scrolls, swipes scroll it instead of dragging the pill */
.ui-seg[data-overflow] .ui-seg__track { touch-action: pan-x pan-y; }
/* Equal segments, each as wide as the widest one needs */
.ui-seg[data-full] .ui-seg__track { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(var(--ui-seg-min), 1fr); }
.ui-seg[data-ready] .ui-seg__track { transition: --ui-seg-min 320ms var(--ui-seg-ease); }

/* An option */
.ui-seg__opt {
  position: relative;
  z-index: 1;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  height: var(--ui-seg-h);
  padding: 0 var(--ui-seg-px);
  overflow: clip;
  border-radius: calc(var(--ui-seg-r) - var(--ui-seg-pad));
  white-space: nowrap;
  transition: color 200ms ease;
}
.ui-seg[data-ready]:not([data-full]) .ui-seg__opt { transition: color 200ms ease, width 320ms var(--ui-seg-ease); }
.ui-seg__opt[data-active] { color: var(--ui-seg-ink); }
.ui-seg__opt:disabled { opacity: 0.4; cursor: not-allowed; }
.ui-seg__opt:focus-visible { outline: 2px solid var(--ui-seg-focus); outline-offset: 0; }
@media (hover: hover) {
  .ui-seg__opt:not([data-active]):not(:disabled):hover { color: var(--ui-seg-text); }
}

.ui-seg__content { display: inline-flex; flex: none; align-items: center; gap: 6px; }
.ui-seg__icon { display: grid; place-items: center; width: var(--ui-seg-icon); height: var(--ui-seg-icon); }
.ui-seg__icon svg, .ui-seg__icon img { width: 100%; height: 100%; }
/* Images fill the tile without leaving it, whatever their shape */
.ui-seg__icon { overflow: hidden; }
.ui-seg__icon img { display: block; object-fit: contain; }

/* Regular and semibold copies of the label crossfade */
.ui-seg__label { display: grid; justify-items: center; }
.ui-seg__text { grid-area: 1 / 1; font-weight: 500; transition: opacity 200ms ease; }
.ui-seg__text-bold { font-weight: 600; opacity: 0; }
.ui-seg__opt[data-active] .ui-seg__text { opacity: 0; }
.ui-seg__opt[data-active] .ui-seg__text-bold { opacity: 1; }

.ui-seg__count {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--ui-seg-count);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--ui-seg-text);
  animation: ui-seg-in 260ms var(--ui-seg-ease) both;
}
.ui-seg[data-size="sm"] .ui-seg__count { min-width: 16px; height: 16px; padding: 0 4px; font-size: 10.5px; }
.ui-seg__badge {
  display: inline-flex;
  align-items: center;
  height: 18px;
  padding: 0 6px;
  border-radius: 6px;
  background: var(--ui-seg-accent-soft);
  font-size: 11px;
  font-weight: 500;
  color: var(--ui-seg-accent);
}

/* The indicator: left and right edges glide separately – the one facing the target leads, so it stretches and settles */
.ui-seg__pill {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  right: 100%;
  z-index: 0;
  border-radius: calc(var(--ui-seg-r) - var(--ui-seg-pad));
  background: var(--ui-seg-pill);
  box-shadow: var(--ui-seg-pill-shadow);
  opacity: 0;
  pointer-events: none;
  transition: left 380ms var(--ui-seg-ease), right 380ms var(--ui-seg-ease), scale 200ms var(--ui-seg-ease), opacity 160ms ease;
}
.ui-seg__pill[data-dir="right"] { transition-duration: 400ms, 270ms, 200ms, 160ms; }
.ui-seg__pill[data-dir="left"] { transition-duration: 270ms, 400ms, 200ms, 160ms; }
/* Press feedback: the pill gives a little while held or dragged */
.ui-seg[data-pressed]:not([data-variant="underline"]) .ui-seg__pill { scale: 0.97; }

/* Underline variant: text tabs on a hairline */
.ui-seg[data-variant="underline"] { --ui-seg-px: 2px; border-radius: 0; background: none; box-shadow: inset 0 -1px 0 var(--ui-seg-line); }
.ui-seg[data-variant="underline"] .ui-seg__scroller { padding: 0; }
.ui-seg[data-variant="underline"]:not([data-full]) .ui-seg__track { gap: var(--ui-seg-gap); }
.ui-seg[data-variant="underline"][data-full] { --ui-seg-px: 10px; }
.ui-seg[data-variant="underline"] .ui-seg__opt { height: calc(var(--ui-seg-h) + 6px); border-radius: 6px; }
.ui-seg[data-variant="underline"] .ui-seg__opt:focus-visible { outline-offset: -2px; }
.ui-seg[data-variant="underline"] .ui-seg__pill { top: auto; height: 2px; border-radius: 2px 2px 0 0; background: var(--ui-seg-ink); box-shadow: none; }

@keyframes ui-seg-in { from { opacity: 0; transform: translateY(3px); filter: blur(2px); } to { opacity: 1; transform: none; filter: none; } }

/* Touch screens: every option at least 40px tall */
@media (hover: none) and (pointer: coarse) {
  .ui-seg[data-size] { --ui-seg-h: 40px; }
  .ui-seg[data-size="lg"] { --ui-seg-h: 44px; }
  .ui-seg[data-variant="underline"] .ui-seg__opt { height: var(--ui-seg-h); }
}
@media (prefers-reduced-motion: reduce) {
  .ui-seg *, .ui-seg *::before, .ui-seg *::after { animation: none !important; transition: none !important; }
}
:where([data-reduce="1"]) .ui-seg *, :where([data-reduce="1"]) .ui-seg *::before, :where([data-reduce="1"]) .ui-seg *::after { animation: none !important; transition: none !important; }

/* Dark mode: follows a .dark class or data-theme="dark" on any ancestor, e.g. <html> */
:where(.dark, [data-theme="dark"]) .ui-seg {
  --ui-seg-tray: #111113;
  --ui-seg-pill: #26262a;
  --ui-seg-line: #2a2a2e;
  --ui-seg-ink: #ededed;
  --ui-seg-text: #c8c8cc;
  --ui-seg-soft: #8b8b92;
  --ui-seg-muted: #8b8b92;
  --ui-seg-count: rgba(255, 255, 255, 0.08);
  --ui-seg-accent: #6d8bff;
  --ui-seg-accent-soft: rgba(109, 139, 255, 0.14);
  --ui-seg-pill-shadow: 0 0 0 1px rgba(255, 255, 255, 0.06), 0 1px 2px rgba(0, 0, 0, 0.4);
  --ui-seg-focus: rgba(255, 255, 255, 0.3);
}
`;
