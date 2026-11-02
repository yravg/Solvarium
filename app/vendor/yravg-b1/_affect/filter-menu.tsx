// affectUI's Filter Menu (component-CuOxVraS.js): collapsible filter groups with checkbox options, removable chips
// for every active filter and full keyboard navigation. The app shell's Filter button opens it in a popover.
import { useId, useLayoutEffect, useRef, useState, type RefObject } from "react";

export type FilterOption = { id: string; label: string };
export type FilterGroup = { id: string; label: string; options: FilterOption[]; chipPrefix?: string };
/** Picked option ids per group id */
export type FilterValue = Record<string, string[]>;
export type FilterMenuProps = {
  groups: FilterGroup[];
  value?: FilterValue;
  defaultValue?: FilterValue;
  onChange?: (value: FilterValue) => void;
  /** Group ids open at first (default: the first group) */
  defaultOpen?: string[];
  title?: string;
  /** Show the keyboard hints under the card */
  hints?: boolean;
  className?: string;
};

export function FilterMenu({
  groups,
  value,
  defaultValue = {},
  onChange,
  defaultOpen,
  title = `Filters`,
  hints = true,
  className,
}: FilterMenuProps) {
  let list = (Array.isArray(groups) ? groups : [])
      .filter((e3) => !!e3 && typeof e3 == `object`)
      .map((e3) => ({
        ...e3,
        label: String(e3.label ?? ``),
        options: (Array.isArray(e3.options) ? e3.options : [])
          .filter((e4) => !!e4 && typeof e4 == `object`)
          .map((e4) => ({ ...e4, label: String(e4.label ?? ``) })),
      })),
    id = useId(),
    [inner, setInner] = useState(defaultValue),
    selected = value ?? inner,
    [open, setOpen] = useState(() => new Set(defaultOpen ?? list.slice(0, 1).map((e3) => e3.id))),
    [focusKey, setFocusKey] = useState(null),
    groupsRef = useRef(null),
    chipsRef = useRef(null),
    chipsOuterRef = useSmoothHeight(chipsRef),
    commit = (e3) => {
      (value === undefined && setInner(e3), onChange?.(e3));
    },
    picked = (e3) => (Array.isArray(selected[e3]) ? selected[e3] : []),
    isPicked = (e3, t3) => picked(e3).includes(t3),
    toggleOption = (e3, t3) => {
      let n2 = picked(e3);
      commit({ ...selected, [e3]: n2.includes(t3) ? n2.filter((e4) => e4 !== t3) : [...n2, t3] });
    },
    toggleGroup = (e3) =>
      setOpen((t3) => {
        let n2 = new Set(t3);
        return (n2.has(e3) ? n2.delete(e3) : n2.add(e3), n2);
      }),
    seen = new Set(),
    chips = list.flatMap((e3) =>
      e3.options
        .filter((t3) => isPicked(e3.id, t3.id) && !seen.has(`${e3.id}\0${t3.id}`) && !!seen.add(`${e3.id}\0${t3.id}`))
        .map((t3) => ({ group: e3, option: t3, label: `${e3.chipPrefix ?? ``}${t3.label}` })),
    ),
    rows = list.flatMap((e3, t3) => [
      { kind: `group`, group: e3, gi: t3 },
      ...(open.has(e3.id) ? e3.options.map((n2, r2) => ({ kind: `option`, group: e3, option: n2, gi: t3, oi: r2 })) : []),
    ]),
    rowKey = (e3) => (e3.kind === `group` ? `g:${e3.gi}` : `o:${e3.gi}:${e3.oi}`),
    focusRow = (e3) => {
      (setFocusKey(e3), groupsRef.current?.querySelector(`[data-key="${CSS.escape(e3)}"]`)?.focus());
    };
  return (
    <div className={[`ui-fm`, className].filter(Boolean).join(` `)}>
      <style href="ui-filter-menu" precedence="default">
        {FILTER_MENU_CSS}
      </style>
      <div className="ui-fm__card">
        <div className="ui-fm__head">
          <span className="ui-fm__title" dir="auto" title={title}>
            {title}
          </span>
          <button type="button" className="ui-fm__clear" disabled={chips.length === 0} onClick={() => commit({})}>
            Clear all
          </button>
        </div>
        <div className="ui-fm__chips-outer" ref={chipsOuterRef}>
          <div className="ui-fm__chips" ref={chipsRef} aria-live="polite">
            {chips.map((e3, t3) => (
              <span key={t3} className="ui-fm__chip">
                <span className="ui-fm__chip-label" dir="auto" title={e3.label}>
                  {e3.label}
                </span>
                <button type="button" aria-label={`Remove ${e3.label}`} onClick={() => toggleOption(e3.group.id, e3.option.id)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
                  </svg>
                </button>
              </span>
            ))}
          </div>
        </div>
        <div
          className="ui-fm__groups"
          ref={groupsRef}
          onKeyDown={(e3) => {
            let t3 = rows.findIndex((e4) => rowKey(e4) === focusKey),
              n2 = rows[t3];
            if (e3.key === `ArrowDown` || e3.key === `ArrowUp`) {
              e3.preventDefault();
              let n3 = rows[Math.max(0, Math.min(rows.length - 1, t3 + (e3.key === `ArrowDown` ? 1 : -1)))] ?? rows[0];
              focusRow(rowKey(n3));
            } else if (e3.key === `Home` || e3.key === `End`)
              (e3.preventDefault(), focusRow(rowKey(rows[e3.key === `Home` ? 0 : rows.length - 1])));
            else if (n2 && (e3.key === `ArrowRight` || e3.key === `ArrowLeft`)) {
              e3.preventDefault();
              let t4 = n2.group.id;
              (e3.key === `ArrowRight` && !open.has(t4) && toggleGroup(t4),
                e3.key === `ArrowLeft` && (open.has(t4) && toggleGroup(t4), focusRow(`g:${n2.gi}`)));
            } else
              n2 &&
                (e3.key === `Enter` || e3.key === ` `) &&
                (e3.preventDefault(), n2.kind === `group` ? toggleGroup(n2.group.id) : toggleOption(n2.group.id, n2.option.id));
          }}
        >
          {list.map((e3, t3) => {
            let isOpen = open.has(e3.id),
              pickedCount = new Set(picked(e3.id).filter((t4) => e3.options.some((e4) => e4.id === t4))).size,
              headKey = `g:${t3}`;
            return (
              <section key={`${e3.id}#${t3}`} className="ui-fm__group" data-open={isOpen ? `` : undefined}>
                <button
                  type="button"
                  className="ui-fm__group-head"
                  data-key={headKey}
                  tabIndex={focusKey === headKey || (focusKey === null && t3 === 0) ? 0 : -1}
                  aria-expanded={isOpen}
                  aria-controls={`${id}-${t3}`}
                  onFocus={() => setFocusKey(headKey)}
                  onClick={() => toggleGroup(e3.id)}
                >
                  <svg className="ui-fm__chevron" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M6.5 9.5 12 15l5.5-5.5" />
                  </svg>
                  <span className="ui-fm__group-label" dir="auto" title={e3.label}>
                    {e3.label}
                  </span>
                  <span className="ui-fm__group-count">{e3.options.length.toLocaleString(`en-US`)}</span>
                  <span className="ui-fm__group-picked" aria-live="polite">
                    {pickedCount > 0 ? `${pickedCount} filter${pickedCount === 1 ? `` : `s`}` : ``}
                  </span>
                </button>
                <div className="ui-fm__panel" id={`${id}-${t3}`} role="group" aria-label={e3.label}>
                  <div className="ui-fm__panel-inner">
                    {e3.options.map((i4, a3) => {
                      let optionKey = `o:${t3}:${a3}`,
                        checked = isPicked(e3.id, i4.id);
                      return (
                        <button
                          key={`${i4.id}#${a3}`}
                          type="button"
                          role="checkbox"
                          aria-checked={checked}
                          className="ui-fm__option"
                          data-key={optionKey}
                          tabIndex={isOpen && focusKey === optionKey ? 0 : -1}
                          onFocus={() => setFocusKey(optionKey)}
                          onClick={() => toggleOption(e3.id, i4.id)}
                        >
                          <span className="ui-fm__box" aria-hidden="true">
                            <svg viewBox="0 0 24 24">
                              <path d="m6 12.5 4 4 8-9" />
                            </svg>
                          </span>
                          <span className="ui-fm__option-label" dir="auto" title={i4.label}>
                            {i4.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      </div>
      {hints && (
        <div className="ui-fm__hints" aria-hidden="true">
          <span className="ui-fm__hint">
            <kbd>
              <svg viewBox="0 0 24 24">
                <path d="M12 5v14m0 0-5-5m5 5 5-5" />
              </svg>
            </kbd>
            <kbd>
              <svg viewBox="0 0 24 24">
                <path d="M12 19V5m0 0-5 5m5-5 5 5" />
              </svg>
            </kbd>
            To navigate
          </span>
          <span className="ui-fm__hint">
            <kbd>
              <svg viewBox="0 0 24 24">
                <path d="M18 6v6.5a2 2 0 0 1-2 2H7m0 0 3.5-3.5M7 14.5 10.5 18" />
              </svg>
            </kbd>
            To select
          </span>
        </div>
      )}
    </div>
  );
}

function useSmoothHeight(contentRef: RefObject<HTMLElement | null>) {
  let outerRef = useRef(null);
  return (
    useLayoutEffect(() => {
      let outer = outerRef.current,
        content = contentRef.current;
      if (!outer || !content) return;
      let sync = () => {
        outer.style.height = `${content.offsetHeight}px`;
      };
      sync();
      let observer = new ResizeObserver(sync);
      observer.observe(content);
      let frame = requestAnimationFrame(() => outer.setAttribute(`data-smooth`, ``));
      return () => {
        (observer.disconnect(), cancelAnimationFrame(frame));
      };
    }, [contentRef]),
    outerRef
  );
}

const FILTER_MENU_CSS = `
.ui-fm {
  --ui-fm-tray: #f0f0f0;
  --ui-fm-card: #ffffff;
  --ui-fm-card-line: #e5e5e5;
  --ui-fm-ink: #171717;
  --ui-fm-text: #404040;
  --ui-fm-muted: #8f8f8f;
  --ui-fm-chip: #f3f3f3;
  --ui-fm-chip-hover: #ebebeb;
  --ui-fm-box: #f0f0f0;
  --ui-fm-box-line: #e3e3e3;
  --ui-fm-check: #ffffff;
  --ui-fm-row-hover: #f7f7f7;
  --ui-fm-kbd: #ffffff;
  --ui-fm-focus: #2f6bff;
  --ui-fm-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
  --ui-fm-ease: cubic-bezier(0.22, 1, 0.36, 1);
  width: 100%;
  max-width: 420px;
  padding: 6px;
  border-radius: 24px;
  background: var(--ui-fm-tray);
  font-family: "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: var(--ui-fm-ink);
  -webkit-font-smoothing: antialiased;
}
.ui-fm *, .ui-fm *::before, .ui-fm *::after { box-sizing: border-box; }
.ui-fm button { font: inherit; color: inherit; margin: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.ui-fm button:focus-visible { outline: 2px solid var(--ui-fm-focus); outline-offset: 2px; }

.ui-fm__card {
  padding: 16px 16px 10px;
  border: 1px solid var(--ui-fm-card-line);
  border-radius: 20px;
  background: var(--ui-fm-card);
  box-shadow: var(--ui-fm-shadow);
}

/* ---------- Header ---------- */

.ui-fm__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 2px; }
.ui-fm__title { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: start; font-size: 15px; font-weight: 600; letter-spacing: -0.01em; }
.ui-fm__clear {
  flex: none;
  padding: 4px 6px;
  margin-right: -6px !important;
  border: 0;
  border-radius: 8px;
  background: none;
  font-size: 13px;
  color: var(--ui-fm-muted) !important;
  transition: color 160ms ease, background-color 160ms ease, opacity 200ms ease;
}
.ui-fm__clear:hover:not(:disabled) { color: var(--ui-fm-ink) !important; background: var(--ui-fm-row-hover); }
.ui-fm__clear:disabled { opacity: 0.45; cursor: default; }

/* ---------- Chips ---------- */

.ui-fm__chips-outer { overflow: hidden; }
.ui-fm__chips-outer[data-smooth] { transition: height 320ms var(--ui-fm-ease); }
.ui-fm__chips { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 12px; }
.ui-fm__chips:empty { padding-top: 0; }
.ui-fm__chip {
  display: inline-flex;
  min-width: 0;
  max-width: 100%;
  align-items: center;
  gap: 2px;
  height: 30px;
  padding: 0 4px 0 11px;
  border-radius: 10px;
  background: var(--ui-fm-chip);
  font-size: 13px;
  color: var(--ui-fm-text);
  white-space: nowrap;
  animation: ui-fm-chip-in 260ms var(--ui-fm-ease) both;
}
.ui-fm__chip-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.ui-fm__chip button {
  display: grid;
  flex: none;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--ui-fm-muted);
  transition: background-color 160ms ease, color 160ms ease;
}
.ui-fm__chip button:hover { background: var(--ui-fm-chip-hover); color: var(--ui-fm-ink); }
.ui-fm__chip svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }

/* ---------- Groups ---------- */

.ui-fm__groups { display: grid; grid-template-columns: minmax(0, 1fr); padding-top: 6px; }
.ui-fm__group-head {
  display: flex;
  align-items: center;
  gap: 7px;
  width: calc(100% + 12px);
  height: 36px;
  margin: 2px -6px 0 !important;
  padding: 0 8px 0 6px;
  border: 0;
  border-radius: 10px;
  background: none;
  text-align: left;
  transition: background-color 160ms ease;
}
.ui-fm__group-head:hover { background: var(--ui-fm-row-hover); }
.ui-fm__chevron {
  width: 16px;
  height: 16px;
  flex: none;
  fill: none;
  stroke: var(--ui-fm-text);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  transform: rotate(-90deg);
  transition: transform 260ms var(--ui-fm-ease);
}
.ui-fm__group[data-open] .ui-fm__chevron { transform: none; }
.ui-fm__group-label { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: start; font-size: 14px; font-weight: 500; }
.ui-fm__group-count { flex: none; font-size: 12.5px; color: var(--ui-fm-muted); font-variant-numeric: tabular-nums; }
.ui-fm__group-picked { flex: none; margin-left: auto; white-space: nowrap; font-size: 12.5px; color: var(--ui-fm-muted); }

.ui-fm__panel {
  display: grid;
  grid-template-rows: 0fr;
  transition: grid-template-rows 320ms var(--ui-fm-ease);
}
.ui-fm__group[data-open] .ui-fm__panel { grid-template-rows: 1fr; }
.ui-fm__panel-inner {
  min-height: 0;
  overflow: hidden;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1px;
  padding: 0 0 0;
  opacity: 0;
  transition: opacity 220ms ease, padding 320ms var(--ui-fm-ease);
}
.ui-fm__group[data-open] .ui-fm__panel-inner { opacity: 1; padding: 2px 0 6px; }
/* A long list scrolls inside the open group, so the card keeps a sane height */
.ui-fm__group[data-open] .ui-fm__panel-inner { max-height: 340px; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; }

.ui-fm__option {
  display: flex;
  align-items: center;
  gap: 12px;
  width: calc(100% + 12px);
  height: 34px;
  margin: 0 -6px !important;
  padding: 0 6px;
  border: 0;
  border-radius: 10px;
  background: none;
  font-size: 14px;
  color: var(--ui-fm-text) !important;
  text-align: left;
  transition: background-color 160ms ease;
}
.ui-fm__option-label { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: start; }
.ui-fm__option:hover { background: var(--ui-fm-row-hover); }
.ui-fm__option:focus-visible { outline-offset: -2px; }
.ui-fm__box {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  flex: none;
  border-radius: 6px;
  background: var(--ui-fm-box);
  box-shadow: inset 0 0 0 1px var(--ui-fm-box-line);
  transition: background-color 180ms ease, box-shadow 180ms ease;
}
.ui-fm__box svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: var(--ui-fm-check);
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 20;
  stroke-dashoffset: 20;
  transition: stroke-dashoffset 260ms var(--ui-fm-ease);
}
.ui-fm__option[aria-checked="true"] .ui-fm__box { background: var(--ui-fm-ink); box-shadow: inset 0 0 0 1px var(--ui-fm-ink); }
.ui-fm__option[aria-checked="true"] .ui-fm__box svg { stroke-dashoffset: 0; }

/* ---------- Keyboard hints on the tray ---------- */

.ui-fm__hints { display: flex; justify-content: space-between; gap: 12px; padding: 10px 8px 4px; }
.ui-fm__hint { display: inline-flex; align-items: center; gap: 5px; font-size: 12.5px; color: var(--ui-fm-text); }
.ui-fm__hint kbd {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: var(--ui-fm-kbd);
  box-shadow: 0 0 0 1px var(--ui-fm-card-line), 0 1px 1px rgba(0, 0, 0, 0.04);
}
.ui-fm__hint kbd:last-of-type { margin-right: 4px; }
.ui-fm__hint svg { width: 13px; height: 13px; fill: none; stroke: var(--ui-fm-text); stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }

@keyframes ui-fm-chip-in { from { opacity: 0; transform: scale(0.9); } }

@media (prefers-reduced-motion: reduce) {
  .ui-fm__chips-outer[data-smooth], .ui-fm__panel, .ui-fm__panel-inner, .ui-fm__chevron, .ui-fm__box svg { transition: none; }
  .ui-fm__chip { animation: none; }
}
:where([data-reduce="1"]) .ui-fm__chips-outer[data-smooth], :where([data-reduce="1"]) .ui-fm__panel, :where([data-reduce="1"]) .ui-fm__panel-inner, :where([data-reduce="1"]) .ui-fm__chevron, :where([data-reduce="1"]) .ui-fm__box svg { transition: none; }
:where([data-reduce="1"]) .ui-fm__chip { animation: none; }

/* Dark mode: follows a .dark class or data-theme="dark" on any ancestor, e.g. <html> */
:where(.dark, [data-theme="dark"]) .ui-fm {
  --ui-fm-tray: #161618;
  --ui-fm-card: #232326;
  --ui-fm-card-line: rgba(255, 255, 255, 0.08);
  --ui-fm-ink: #ededed;
  --ui-fm-text: #c4c4c4;
  --ui-fm-muted: #8f8f8f;
  --ui-fm-chip: #2a2a2d;
  --ui-fm-chip-hover: #313135;
  --ui-fm-box: #2a2a2d;
  --ui-fm-box-line: rgba(255, 255, 255, 0.1);
  --ui-fm-check: #121213;
  --ui-fm-row-hover: rgba(255, 255, 255, 0.05);
  --ui-fm-kbd: #232326;
  --ui-fm-focus: #6b95ff;
  --ui-fm-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
}
`;
