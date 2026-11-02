// App shell: collapsible sidebar (workspace, search, menu, projects, account), a page header and an optional resizable work area.
// Nav ids: home, assistant, agents, inbox, files, companies, analytics, integrations, settings, or "project:<id>".
// Also exports the small parts the screens share: Icon, Avatar, Menu, Tabs, Switch, useShell (toast + navigate), useCountUp.
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type KeyboardEvent, type RefObject } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
& { position: relative; display: flex; height: min(100vh, 860px); min-height: 520px; overflow: hidden; background: var(--canvas); color: var(--ink); font: 14px/1.45 var(--font); --side: 248px; }
&[data-collapsed] { --side: 60px; }
&[data-flat] { background: var(--surface); }
& *, & *::before, & *::after { box-sizing: border-box; }
& button, & input, & textarea { font: inherit; color: inherit; }
& :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
&[data-reduced] *, &[data-reduced] *::before, &[data-reduced] *::after { transition-duration: 0s !important; animation: none !important; }
&__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

&__side { flex: none; position: relative; z-index: 5; width: var(--side); display: flex; flex-direction: column; gap: 8px; padding: 10px; transition: width 380ms cubic-bezier(.22,1,.36,1); }
&[data-flat] &__side { background: color-mix(in srgb, var(--ink) 4%, var(--canvas)); border-right: 1px solid var(--line); }
&__label { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: left; transition: opacity 220ms ease; }
&__hide { transition: opacity 220ms ease; }
&[data-collapsed] &__label, &[data-collapsed] &__hide { opacity: 0; pointer-events: none; }
&__wsbtn, &__acct { display: flex; align-items: center; gap: 10px; width: 100%; padding: 6px; border: 0; border-radius: 10px; background: none; cursor: pointer; transition: background 160ms; }
&__wsbtn:hover, &__acct:hover, &__wsbtn[aria-expanded=true], &__acct[aria-expanded=true] { background: color-mix(in srgb, var(--ink) 6%, transparent); }
&__wsbtn b, &__acct b { display: block; font-size: 13px; font-weight: 600; }
&__wsbtn small, &__acct small { display: block; font-size: 11.5px; color: var(--ink-faint); }
&__wsbtn > svg, &__acct > svg { flex: none; color: var(--ink-faint); }

&__field { display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 10px; border: 1px solid var(--line); border-radius: 9px; background: var(--surface); color: var(--ink-faint); transition: border-color 160ms, box-shadow 160ms; }
&__field:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); }
&__field > svg { flex: none; }
&__field input { flex: 1; min-width: 0; border: 0; outline: none; background: none; color: var(--ink); font-size: 13px; }
&__field input::placeholder { color: var(--ink-faint); }
&__field kbd { font: 11px var(--mono); padding: 1px 5px; border: 1px solid var(--line); border-radius: 5px; color: var(--ink-faint); }
&__side &__field { background: color-mix(in srgb, var(--surface) 70%, transparent); cursor: text; }

&__scroll { position: relative; flex: 1; min-height: 0; overflow: hidden auto; scrollbar-width: thin; }
&[data-collapsed] &__scroll { scrollbar-width: none; }
&__scroll ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 1px; }
&__pill { position: absolute; left: 0; right: 0; top: 0; border-radius: 8px; background: color-mix(in srgb, var(--ink) 7%, transparent); pointer-events: none; transition: transform 420ms cubic-bezier(.22,1,.36,1), height 420ms cubic-bezier(.22,1,.36,1), opacity 200ms; }
&:not([data-flat]) &__pill { background: var(--surface); box-shadow: 0 0 0 1px var(--line), 0 1px 3px color-mix(in srgb, var(--ink) 8%, transparent); }
&__nav { position: relative; display: flex; align-items: center; gap: 10px; width: 100%; height: 34px; padding: 0 10px 0 12px; border: 0; border-radius: 8px; background: none; color: var(--ink-dim); font-size: 13.5px; cursor: pointer; transition: color 160ms, background 160ms; }
&__nav:hover { color: var(--ink); background: color-mix(in srgb, var(--ink) 4%, transparent); }
&__nav[aria-current=page] { color: var(--ink); font-weight: 500; background: none; }
&__nav[aria-current=page] > svg { color: var(--accent); }
&__nav > svg { flex: none; }
&__badge { font-size: 11px; min-width: 20px; padding: 0 6px; border-radius: 99px; background: var(--accent); color: #fff; font-weight: 600; text-align: center; transition: opacity 200ms; }
&[data-collapsed] &__badge { opacity: 0; }
&[data-collapsed] &__nav[data-badge]::after { content: ""; position: absolute; left: 27px; top: 7px; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 0 2px var(--canvas); }
&__sect { position: relative; display: flex; align-items: center; margin: 14px 0 4px; height: 26px; }
&__sect::after { content: ""; position: absolute; left: 8px; right: 8px; top: 50%; height: 1px; background: var(--line); opacity: 0; transition: opacity 220ms; }
&[data-collapsed] &__sect::after { opacity: 1; }
&__secthead { flex: 1; display: flex; align-items: center; gap: 6px; height: 26px; padding: 0 8px; border: 0; background: none; border-radius: 6px; font-size: 12px; font-weight: 600; color: var(--ink-faint); cursor: pointer; text-align: left; }
&__secthead:hover { color: var(--ink-dim); }
&__secthead > svg { transition: transform 280ms cubic-bezier(.22,1,.36,1); }
&__secthead[aria-expanded=false] > svg { transform: rotate(-90deg); }
&__fold { display: grid; grid-template-rows: 1fr; transition: grid-template-rows 360ms cubic-bezier(.22,1,.36,1), opacity 260ms; }
&__fold[data-closed] { grid-template-rows: 0fr; opacity: 0; }
&__fold > ul { min-height: 0; overflow: hidden; }
&__none { padding: 8px 12px; font-size: 12.5px; color: var(--ink-faint); white-space: nowrap; }
&__foot { border-top: 1px solid var(--line); padding-top: 8px; }

&__iconbtn { flex: none; display: inline-grid; place-items: center; width: 32px; height: 32px; border-radius: 8px; border: 0; background: none; color: var(--ink-dim); cursor: pointer; transition: background 160ms, color 160ms, transform 160ms; }
&__iconbtn:hover { background: color-mix(in srgb, var(--ink) 7%, transparent); color: var(--ink); }
&__iconbtn:active { transform: scale(.92); }
&__iconbtn:disabled { opacity: .35; cursor: default; background: none; transform: none; }
&__iconbtn[aria-pressed=true] { color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent); }
&__btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer; transition: background 160ms, border-color 160ms, transform 120ms; }
&__btn:hover { border-color: var(--line-strong); background: color-mix(in srgb, var(--ink) 3%, var(--surface)); }
&__btn:active { transform: translateY(1px); }
&__btn:disabled { opacity: .5; cursor: default; transform: none; }
&__btn[data-primary] { background: var(--accent); border-color: transparent; color: #fff; }
&__btn[data-primary]:hover { background: color-mix(in srgb, var(--accent) 86%, var(--ink)); }

&__menu { position: relative; }
&__pop { position: absolute; z-index: 30; top: calc(100% + 6px); left: 0; min-width: 210px; padding: 5px; background: var(--surface); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 18px 40px -16px rgba(0,0,0,.4), 0 2px 6px rgba(0,0,0,.06); transform-origin: top left; animation: yr-app-shell-pop 220ms cubic-bezier(.34,1.56,.64,1); }
&__pop[data-side=top] { top: auto; bottom: calc(100% + 6px); transform-origin: bottom left; }
&__pop[data-align=end] { left: auto; right: 0; transform-origin: top right; }
&__pophead { padding: 6px 9px 4px; font-size: 11.5px; font-weight: 600; color: var(--ink-faint); }
&__popsep { height: 1px; margin: 5px 4px; background: var(--line); }
&__item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 7px 9px; border: 0; border-radius: 8px; background: none; color: var(--ink); font-size: 13px; text-align: left; cursor: pointer; }
&__item:hover, &__item:focus { background: color-mix(in srgb, var(--ink) 7%, transparent); outline: none; }
&__item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
&__item[data-danger] { color: var(--danger); }
&__item > span { flex: 1; }
&__item > svg { flex: none; color: var(--ink-dim); }
&__item > svg:last-child { color: var(--accent); }
&__item kbd { font: 11px var(--mono); color: var(--ink-faint); }
@keyframes yr-app-shell-pop { from { opacity: 0; transform: scale(.95) translateY(-4px); } }

&__tabs { position: relative; display: flex; gap: 2px; border-bottom: 1px solid var(--line); overflow-x: auto; scrollbar-width: none; }
&__tab { display: inline-flex; align-items: center; gap: 6px; padding: 9px 10px 10px; border: 0; background: none; border-radius: 6px 6px 0 0; color: var(--ink-dim); font-size: 13px; font-weight: 500; white-space: nowrap; cursor: pointer; transition: color 160ms; }
&__tab:hover, &__tab[aria-selected=true] { color: var(--ink); }
&__tab:focus-visible { outline-offset: -2px; }
&__count { font-size: 11px; padding: 0 6px; border-radius: 99px; background: color-mix(in srgb, var(--ink) 7%, transparent); color: var(--ink-dim); font-variant-numeric: tabular-nums; }
&__tabbar { position: absolute; left: 0; bottom: 0; height: 2px; border-radius: 2px; background: var(--accent); transition: transform 400ms cubic-bezier(.22,1,.36,1), width 400ms cubic-bezier(.22,1,.36,1); }

&__switch { flex: none; position: relative; width: 34px; height: 20px; padding: 0; border: 0; border-radius: 99px; background: var(--track); cursor: pointer; transition: background 220ms; }
&__switch > span { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--surface); box-shadow: 0 1px 3px rgba(0,0,0,.3); transition: transform 320ms cubic-bezier(.34,1.56,.64,1); }
&__switch[aria-checked=true] { background: var(--accent); }
&__switch[aria-checked=true] > span { transform: translateX(14px); }

&__avatar { flex: none; display: inline-grid; place-items: center; border-radius: 50%; font-weight: 600; letter-spacing: .02em; line-height: 1; }
&__avatar[data-square] { border-radius: 26%; }
&__people { display: flex; }
&__people > * { box-shadow: 0 0 0 2px var(--surface); }
&__people > * + * { margin-left: -7px; }

&__area { flex: 1; min-width: 0; display: flex; padding: 8px 8px 8px 0; }
&[data-flat] &__area { padding: 0; }
&__card { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden; background: var(--surface); border: 1px solid var(--line); border-radius: 14px; box-shadow: 0 1px 2px color-mix(in srgb, var(--ink) 6%, transparent); }
&[data-flat] &__card { border: 0; border-radius: 0; box-shadow: none; }
&__head { flex: none; display: flex; align-items: center; gap: 8px; height: 52px; padding: 0 12px 0 10px; border-bottom: 1px solid var(--line); }
&__title { flex: 1; min-width: 0; margin: 0; font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
&__page { flex: 1; min-height: 0; overflow: auto; position: relative; }
&__sep { flex: none; position: relative; width: 8px; padding: 0; border: 0; background: none; cursor: col-resize; touch-action: none; }
&__sep::after { content: ""; position: absolute; top: 50%; left: 50%; width: 3px; height: 36px; margin: -18px 0 0 -1.5px; border-radius: 3px; background: var(--line-strong); opacity: 0; transition: opacity 160ms, height 240ms cubic-bezier(.22,1,.36,1), margin 240ms cubic-bezier(.22,1,.36,1), background 160ms; }
&__sep:hover::after, &__sep:focus-visible::after, &[data-dragging] &__sep::after { opacity: 1; height: 64px; margin-top: -32px; background: var(--accent); }
&__sep:focus-visible { outline: none; }
&[data-flat] &__sep { width: 1px; background: var(--line); }
&[data-flat] &__sep::before { content: ""; position: absolute; inset: 0 -5px; }
&[data-flat] &__sep::after { top: 0; height: 100%; margin: 0 0 0 -1px; border-radius: 0; }
&[data-flat] &__sep:hover::after, &[data-flat] &__sep:focus-visible::after, &[data-flat][data-dragging] &__sep::after { height: 100%; margin-top: 0; }
&__ws { flex: none; overflow: hidden; background: var(--surface); border: 1px solid var(--line); border-radius: 14px; transition: width 400ms cubic-bezier(.22,1,.36,1), opacity 260ms; }
&__ws[data-hidden] { opacity: 0; border-width: 0; }
&[data-flat] &__ws { border: 0; border-radius: 0; }
&[data-dragging] { cursor: col-resize; user-select: none; }
&[data-dragging] &__ws { transition: none; }
&__wsin { height: 100%; display: flex; flex-direction: column; }

&__enter > * { animation: yr-app-shell-rise 560ms cubic-bezier(.22,1,.36,1) both; }
&__enter > :nth-child(2) { animation-delay: 60ms; } &__enter > :nth-child(3) { animation-delay: 120ms; } &__enter > :nth-child(4) { animation-delay: 180ms; } &__enter > :nth-child(n+5) { animation-delay: 240ms; }
@keyframes yr-app-shell-rise { from { opacity: 0; transform: translateY(10px); } }
&__empty { display: grid; place-items: center; align-content: center; gap: 10px; min-height: 100%; padding: 40px 20px; text-align: center; color: var(--ink-dim); }
&__empty h2 { margin: 6px 0 0; font-size: 18px; color: var(--ink); }
&__empty p { margin: 0 0 6px; font-size: 13.5px; }
&__emptyicon { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 16px; background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent); }

&__toasts { position: absolute; left: 50%; bottom: 20px; z-index: 40; transform: translateX(-50%); pointer-events: none; }
&__toast { display: flex; align-items: center; gap: 14px; padding: 9px 10px 9px 14px; border-radius: 10px; background: var(--ink); color: var(--canvas); font-size: 13px; white-space: nowrap; box-shadow: 0 16px 30px -12px rgba(0,0,0,.45); pointer-events: auto; animation: yr-app-shell-toast 420ms cubic-bezier(.34,1.56,.64,1); }
&__toast button { border: 0; border-radius: 6px; padding: 3px 8px; background: color-mix(in srgb, var(--canvas) 18%, transparent); color: var(--canvas); font-weight: 600; cursor: pointer; }
@keyframes yr-app-shell-toast { from { opacity: 0; transform: translateY(14px) scale(.96); } }
&__scrim { position: absolute; inset: 0; z-index: 15; border: 0; background: color-mix(in srgb, var(--ink) 28%, transparent); animation: yr-app-shell-fade 240ms ease; }
@keyframes yr-app-shell-fade { from { opacity: 0; } }

&[data-narrow] { padding-left: 60px; }
&[data-narrow] &__side { position: absolute; left: 0; top: 0; bottom: 0; z-index: 20; background: var(--canvas); }
&[data-narrow][data-flat] &__side { background: color-mix(in srgb, var(--ink) 4%, var(--canvas)); }
&[data-narrow]:not([data-collapsed]) &__side { box-shadow: 0 0 48px rgba(0,0,0,.3); }
&[data-narrow] &__area { flex-direction: column; gap: 8px; overflow: auto; padding: 8px; }
&[data-narrow][data-flat] &__area { padding: 0; gap: 0; }
&[data-narrow] &__card { flex: none; min-height: 100%; overflow: visible; }
&[data-narrow] &__page { overflow: visible; }
&[data-narrow] &__sep, &[data-narrow] &__people { display: none; }
&[data-narrow] &__ws, &[data-narrow] &__wsin { width: auto !important; }
&[data-narrow] &__ws { flex: none; height: 440px; }
&[data-narrow][data-flat] &__ws { border-top: 1px solid var(--line); }
&[data-narrow] &__ws[data-hidden] { display: none; }
`;
const P = "yr-app-shell";
export const useShellCss = () => useCss("app-shell", CSS.replace(/&/g, "." + P));
/** Class names of the shell's shared parts, for screens that sit inside it: k("btn") -> "yr-app-shell__btn". */
export const k = (...parts: string[]) => parts.map((p) => `${P}__${p}`).join(" ");

const PATHS = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z",
  bot: "M6 9h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM12 5v4M9.5 13.5v1.5M14.5 13.5v1.5",
  inbox: "M4 13l2.5-7h11L20 13v6H4zM4 13h5l1 2h4l1-2h5",
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  users: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 6",
  chart: "M5 20v-9M11 20V5M17 20v-6M3 20h18",
  plug: "M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  plus: "M12 5v14M5 12h14",
  chevron: "M6 9l6 6 6-6",
  right: "M9 6l6 6-6 6",
  left: "M15 6l-6 6 6 6",
  updown: "M8 9l4-4 4 4M8 15l4 4 4-4",
  sidebar: "M4 5h16v14H4zM9 5v14",
  panel: "M4 5h16v14H4zM15 5v14",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  check: "M5 12l5 5 9-10",
  x: "M6 6l12 12M18 6L6 18",
  share: "M12 4v11M7 9l5-5 5 5M5 14v5h14v-5",
  file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  sort: "M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4",
  star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9z",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18",
  reload: "M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7",
  up: "M12 19V5M5 12l7-7 7 7",
  clip: "M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7",
  mic: "M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM5 11a7 7 0 0 0 14 0M12 18v3",
  upload: "M12 16V4M7 9l5-5 5 5M4 20h16",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01",
  out: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
  book: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
} as const;
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

const TONES = ["var(--accent)", "var(--ok)", "var(--warn)", "var(--danger)", "color-mix(in srgb, var(--accent) 45%, var(--ok))", "var(--ink-dim)"];
/** A stable token colour for a name, for avatars, lettermarks and badges. */
export const tone = (s: string) => TONES[[...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 9973, 7) % TONES.length];
export const tint = (c: string) => ({ background: `color-mix(in srgb, ${c} 20%, var(--surface))`, color: `color-mix(in srgb, ${c} 72%, var(--ink))` });

/** Initials in a tinted circle, or a lettermark in a rounded square. */
export function Avatar({ name, size = 28, square, letter, labelled }: { name: string; size?: number; square?: boolean; letter?: string; /** Announce the name (off when a visible name sits next to it) */ labelled?: boolean }) {
  useShellCss();
  const text = letter ?? name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span className={k("avatar")} data-square={square || undefined} title={name}
      {...(labelled ? { role: "img", "aria-label": name } : { "aria-hidden": true })}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4), ...tint(tone(name)) }}>
      {text}
    </span>
  );
}

/** Animates a number from 0 to n once it is shown (instant under reduced motion). */
export function useCountUp(n: number, ms = 900) {
  const reduced = useReducedMotion();
  const [v, setV] = useState(reduced ? n : 0);
  useEffect(() => {
    if (reduced) return setV(n);
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(Math.round(n * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [n, ms, reduced]);
  return v;
}

export type MenuItem = { id: string; label: string; icon?: IconName; hint?: string; danger?: boolean };
type MenuProps = {
  /** Button content */
  trigger: ReactNode;
  /** Accessible name of the menu (and of the button when it shows only an icon) */
  label: string;
  iconOnly?: boolean;
  /** Items; an id of "-" draws a divider */
  items: MenuItem[];
  /** When set, items are radio choices and the chosen one shows a check */
  value?: string;
  onSelect: (id: string) => void;
  heading?: string;
  side?: "top" | "bottom";
  align?: "start" | "end";
  triggerClass?: string;
  className?: string;
};

/** A button that opens a menu: arrow keys, Home/End, Escape and outside click all work. */
export function Menu({ trigger, label, iconOnly, items, value, onSelect, heading, side = "bottom", align = "start", triggerClass, className }: MenuProps) {
  useShellCss();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const entries = () => [...(list.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
  useEffect(() => {
    if (!open) return;
    const all = entries();
    (all.find((i) => i.getAttribute("aria-checked") === "true") ?? all[0])?.focus();
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const keys = (e: KeyboardEvent) => {
    const all = entries();
    const i = all.indexOf(document.activeElement as HTMLElement);
    const go = (n: number) => { e.preventDefault(); all[(n + all.length) % all.length]?.focus(); };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(all.length - 1);
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  };
  const pick = (id: string) => { setOpen(false); btn.current?.focus(); onSelect(id); };
  return (
    <div ref={root} className={cx(k("menu"), className)}>
      <button ref={btn} type="button" className={triggerClass ?? k("btn")} aria-haspopup="menu" aria-expanded={open} aria-label={iconOnly ? label : undefined}
        onClick={() => setOpen((o) => !o)} onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}>
        {trigger}
      </button>
      {open && (
        <div ref={list} role="menu" aria-label={label} className={k("pop")} data-side={side} data-align={align} onKeyDown={keys}>
          {heading && <div className={k("pophead")} aria-hidden="true">{heading}</div>}
          {items.map((it, i) => it.id === "-" ? <div key={i} role="separator" className={k("popsep")} /> : (
            <button key={it.id} type="button" tabIndex={-1} className={k("item")} data-danger={it.danger || undefined}
              role={value === undefined ? "menuitem" : "menuitemradio"} aria-checked={value === undefined ? undefined : value === it.id} onClick={() => pick(it.id)}>
              {it.icon && <Icon name={it.icon} />}
              <span>{it.label}</span>
              {it.hint && <kbd>{it.hint}</kbd>}
              {value === it.id && <Icon name="check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Position and size of the element matching sel inside ref, kept current on resize. */
function useSpot(ref: RefObject<HTMLElement>, sel: string, deps: unknown[]) {
  const [spot, setSpot] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = () => {
      const el = box.querySelector<HTMLElement>(sel);
      setSpot(el && !el.closest("[data-closed]") ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return spot;
}

export type Tab = { id: string; label: string; count?: number };
/** Tabs with a sliding underline; Left/Right/Home/End move between them. */
export function Tabs({ tabs, value, onChange, label, className }: { tabs: Tab[]; value: string; onChange: (id: string) => void; label: string; className?: string }) {
  useShellCss();
  const ref = useRef<HTMLDivElement>(null);
  const spot = useSpot(ref, "[aria-selected=true]", [value, tabs.map((t) => t.label + t.count).join()]);
  const keys = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === value);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const n = (to + tabs.length) % tabs.length;
    onChange(tabs[n].id);
    ref.current?.querySelectorAll<HTMLElement>("[role=tab]")[n]?.focus();
  };
  return (
    <div ref={ref} role="tablist" aria-label={label} className={cx(k("tabs"), className)} onKeyDown={keys}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" className={k("tab")} aria-selected={t.id === value} tabIndex={t.id === value ? 0 : -1} onClick={() => onChange(t.id)}>
          {t.label}
          {t.count !== undefined && <span className={k("count")}>{t.count}</span>}
        </button>
      ))}
      {spot && <span className={k("tabbar")} aria-hidden="true" style={{ width: spot.w, transform: `translateX(${spot.x}px)` }} />}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  useShellCss();
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={k("switch")} onClick={() => onChange(!checked)}>
      <span />
    </button>
  );
}

type Shell = { notify: (text: string, undo?: () => void) => void; navigate: (id: string) => void };
const ShellCtx = createContext<Shell>({ notify: () => {}, navigate: () => {} });
/** Inside AppShell: show a toast (with optional Undo) or move to another nav item. */
export const useShell = () => useContext(ShellCtx);

const NAV: { id: string; label: string; icon: IconName; badge?: number }[] = [
  { id: "home", label: "Home", icon: "home" },
  { id: "assistant", label: "Assistant", icon: "spark" },
  { id: "agents", label: "Agents", icon: "bot" },
  { id: "inbox", label: "Inbox", icon: "inbox", badge: 3 },
  { id: "files", label: "Files", icon: "folder" },
  { id: "companies", label: "Companies", icon: "users" },
  { id: "analytics", label: "Analytics", icon: "chart" },
  { id: "integrations", label: "Integrations", icon: "plug" },
  { id: "settings", label: "Settings", icon: "gear" },
];
const WORKSPACES: MenuItem[] = [
  { id: "Northwind", label: "Northwind" },
  { id: "Contoso", label: "Contoso" },
  { id: "Fabrikam", label: "Fabrikam" },
  { id: "-", label: "" },
  { id: "new", label: "Create workspace", icon: "plus" },
];
const ACCOUNT: MenuItem[] = [
  { id: "profile", label: "Profile", icon: "user" },
  { id: "settings", label: "Settings", icon: "gear" },
  { id: "keys", label: "Keyboard shortcuts", icon: "help", hint: "?" },
  { id: "-", label: "" },
  { id: "out", label: "Sign out", icon: "out", danger: true },
];
const MIN_PANE = 280, MAX_PANE = 560;

export type AppShellProps = {
  /** Gray sidebar and an edge-to-edge page split by hairlines, instead of the inset card */
  flat?: boolean;
  /** Content of the right work area; turns on the resizable split and a header toggle */
  workspace?: ReactNode;
  /** Nav id of this page (see the list at the top of the file) */
  active?: string;
  title?: string;
  /** Extra controls at the right of the page header */
  actions?: ReactNode;
  /** Called when a nav item or project is chosen; without it, other items show a placeholder page */
  onNavigate?: (id: string) => void;
  children?: ReactNode;
};

export function AppShell({ flat, workspace, active = "home", title, actions, onNavigate, children }: AppShellProps) {
  useShellCss();
  const reduced = useReducedMotion();
  const sideId = useId();
  const paneId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const drag = useRef<{ x: number; w: number } | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [current, setCurrent] = useState(active);
  const [query, setQuery] = useState("");
  const [ws, setWs] = useState("Northwind");
  const [projectsOpen, setProjectsOpen] = useState(true);
  const [projects, setProjects] = useState(["Atlas launch", "Website refresh", "Q4 planning"]);
  const [pane, setPane] = useState(true);
  const [paneW, setPaneW] = useState(360);
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: () => void; id: number } | null>(null);

  useEffect(() => setCurrent(active), [active]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);
  // Layout effects so a narrow frame paints with the rail from the first frame.
  useLayoutEffect(() => {
    const el = rootRef.current!;
    const measure = () => setNarrow(el.clientWidth < 760);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // A narrow frame starts with the rail; the full sidebar then opens over the page.
  useLayoutEffect(() => { if (narrow) setCollapsed(true); }, [narrow]);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, [contenteditable=true]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); searchRef.current?.focus(); }
      else if (e.key === "[") setCollapsed((c) => !c);
      else if (e.key === "Escape" && narrow) setCollapsed(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [narrow]);

  const notify = (text: string, undo?: () => void) => setToast({ text, undo, id: Date.now() });
  const go = (id: string) => {
    setCurrent(id);
    onNavigate?.(id);
    if (narrow) setCollapsed(true);
  };
  const q = query.trim().toLowerCase();
  const nav = NAV.filter((n) => n.label.toLowerCase().includes(q));
  const projs = projects.filter((p) => p.toLowerCase().includes(q));
  const pid = (p: string) => `project:${p.toLowerCase().replace(/\s+/g, "-")}`;
  const pill = useSpot(scrollRef, "[aria-current=page]", [current, q, projectsOpen, projects.length, collapsed]);

  const label = NAV.find((n) => n.id === current)?.label ?? projects.find((p) => pid(p) === current) ?? title ?? "Home";
  const here = current === active || !!onNavigate;
  const heading = here ? title ?? label : label;
  const maxPane = () => Math.max(MIN_PANE, Math.min(MAX_PANE, (areaRef.current?.clientWidth ?? 1000) - 380));
  const clamp = (w: number) => Math.round(Math.min(maxPane(), Math.max(MIN_PANE, w)));
  const sepKeys = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 64 : 16;
    const to = { ArrowLeft: paneW + step, ArrowRight: paneW - step, Home: MIN_PANE, End: MAX_PANE }[e.key];
    if (to !== undefined) { e.preventDefault(); setPaneW(clamp(to)); }
    else if (e.key === "Enter") setPane(false);
  };
  const arrowNav = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const all = [...scrollRef.current!.querySelectorAll<HTMLElement>(`.${P}__nav`)].filter((b) => !b.closest("[data-closed]"));
    const i = all.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length].focus();
  };
  const pickWs = (id: string) => {
    if (id === "new") return notify("New workspace draft created");
    setWs(id);
    notify(`Switched to ${id}`);
  };
  const pickAccount = (id: string) => {
    if (id === "settings") go("settings");
    else if (id === "profile") notify("Profile opens in a side panel in the full app");
    else if (id === "keys") notify("Press / to search and [ to fold the sidebar");
    else notify("Sign out is turned off in this preview");
  };
  const addProject = () => {
    const name = `New project ${projects.length - 2}`;
    setProjects((p) => [...p, name]);
    setProjectsOpen(true);
    go(pid(name));
  };
  const share = () => {
    navigator.clipboard?.writeText(location.href).catch(() => {});
    notify("Link copied to clipboard");
  };
  const rail = collapsed ? -1 : 0;

  return (
    <ShellCtx.Provider value={{ notify, navigate: go }}>
      <div ref={rootRef} className={P} data-flat={flat || undefined} data-collapsed={collapsed || undefined} data-narrow={narrow || undefined}
        data-reduced={reduced || undefined} data-dragging={dragging || undefined}>
        <aside id={sideId} className={k("side")} aria-label="Sidebar">
          <Menu label="Switch workspace" heading="Workspaces" items={WORKSPACES} value={ws} onSelect={pickWs} triggerClass={k("wsbtn")}
            trigger={<>
              <Avatar name={ws} square size={30} letter={ws[0]} />
              <span className={k("label")}><b>{ws}</b><small>Team plan · 12 members</small></span>
              <span className={k("hide")}><Icon name="updown" size={14} /></span>
            </>} />
          <label className={k("field")} onClick={() => collapsed && setCollapsed(false)}>
            <Icon name="search" />
            <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search menu and projects"
              onFocus={() => setCollapsed(false)} onKeyDown={(e) => { if (e.key === "Escape") { setQuery(""); e.currentTarget.blur(); } }} />
            <kbd className={k("hide")}>/</kbd>
          </label>
          <div ref={scrollRef} className={k("scroll")} onKeyDown={arrowNav}>
            {pill && <span className={k("pill")} aria-hidden="true" style={{ height: pill.h, transform: `translateY(${pill.y}px)` }} />}
            <nav aria-label="Main">
              <ul>
                {nav.map((n) => (
                  <li key={n.id}>
                    <button type="button" className={k("nav")} aria-current={current === n.id ? "page" : undefined} data-badge={n.badge || undefined}
                      title={collapsed ? n.label : undefined} onClick={() => go(n.id)}>
                      <Icon name={n.icon} />
                      <span className={k("label")}>{n.label}</span>
                      {n.badge && <span className={k("badge")} aria-label={`${n.badge} unread`}>{n.badge}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
            <div className={k("sect")}>
              <button type="button" className={cx(k("secthead"), k("hide"))} aria-expanded={projectsOpen} tabIndex={rail} onClick={() => setProjectsOpen((o) => !o)}>
                <Icon name="chevron" size={13} />Projects
              </button>
              <span className={k("hide")}>
                <button type="button" className={k("iconbtn")} style={{ width: 26, height: 26 }} aria-label="New project" tabIndex={rail} onClick={addProject}><Icon name="plus" size={14} /></button>
              </span>
            </div>
            <div className={k("fold")} data-closed={!projectsOpen || undefined}>
              <ul aria-label="Projects">
                {projs.map((p) => (
                  <li key={p}>
                    <button type="button" className={k("nav")} aria-current={current === pid(p) ? "page" : undefined} title={collapsed ? p : undefined} onClick={() => go(pid(p))}>
                      <Avatar name={p} square size={18} letter={p[0]} />
                      <span className={k("label")}>{p}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            {!nav.length && !projs.length && <div className={k("none")}>No matches for “{query}”</div>}
          </div>
          <div className={k("foot")}>
            <Menu label="Account" items={ACCOUNT} onSelect={pickAccount} side="top" triggerClass={k("acct")}
              trigger={<>
                <Avatar name="Maya Chen" size={30} />
                <span className={k("label")}><b>Maya Chen</b><small>maya@northwind.test</small></span>
                <span className={k("hide")}><Icon name="more" /></span>
              </>} />
          </div>
        </aside>
        {narrow && !collapsed && <button type="button" className={k("scrim")} aria-label="Close sidebar" onClick={() => setCollapsed(true)} />}

        <div ref={areaRef} className={k("area")}>
          <section className={k("card")} aria-label={heading}>
            <header className={k("head")}>
              <button type="button" className={k("iconbtn")} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}
                aria-controls={sideId} title="Toggle sidebar ( [ )" onClick={() => setCollapsed((c) => !c)}>
                <Icon name="sidebar" />
              </button>
              <h1 className={k("title")}>{heading}</h1>
              {here && actions}
              <span className={k("people")}>
                {["Lena Park", "Omar Haddad", "Sofia Ruiz"].map((n) => <Avatar key={n} name={n} size={26} labelled />)}
              </span>
              <button type="button" className={k("btn")} onClick={share}><Icon name="share" size={14} />Share</button>
              {workspace && (
                <button type="button" className={k("iconbtn")} aria-label="Show work area" aria-pressed={pane} aria-controls={paneId} onClick={() => setPane((v) => !v)}>
                  <Icon name="panel" />
                </button>
              )}
            </header>
            <div className={k("page")}>
              {here ? children : (
                <div key={current} className={cx(k("empty"), k("enter"))}>
                  <span className={k("emptyicon")}><Icon name={NAV.find((n) => n.id === current)?.icon ?? "folder"} size={24} /></span>
                  <h2>{label}</h2>
                  <p>You are all caught up here. New activity shows up as it happens.</p>
                  <button type="button" className={k("btn")} onClick={() => go(active)}><Icon name="left" size={14} />Back to {title ?? "the page"}</button>
                </div>
              )}
            </div>
          </section>
          {workspace && pane && (
            <div role="separator" tabIndex={0} className={k("sep")} aria-orientation="vertical" aria-label="Resize work area" aria-controls={paneId}
              aria-valuenow={paneW} aria-valuemin={MIN_PANE} aria-valuemax={MAX_PANE} title="Drag, or use the arrow keys. Double-click to reset."
              onKeyDown={sepKeys} onDoubleClick={() => setPaneW(360)}
              onPointerDown={(e) => { drag.current = { x: e.clientX, w: paneW }; e.currentTarget.setPointerCapture(e.pointerId); setDragging(true); }}
              onPointerMove={(e) => { if (drag.current) setPaneW(clamp(drag.current.w - (e.clientX - drag.current.x))); }}
              onPointerUp={() => { drag.current = null; setDragging(false); }}
              onPointerCancel={() => { drag.current = null; setDragging(false); }} />
          )}
          {workspace && (
            <aside id={paneId} className={k("ws")} aria-label="Work area" data-hidden={!pane || undefined} style={{ width: pane ? paneW : 0 }}>
              <div className={k("wsin")} style={{ width: paneW }}>{workspace}</div>
            </aside>
          )}
        </div>

        <div className={k("toasts")} aria-live="polite">
          {toast && (
            <div key={toast.id} className={k("toast")}>
              {toast.text}
              {toast.undo && <button type="button" onClick={() => { toast.undo!(); setToast(null); }}>Undo</button>}
            </div>
          )}
        </div>
      </div>
    </ShellCtx.Provider>
  );
}

// Sample home page used by the App Shell demos.
const HP = `
.yr-app-shell-home { max-width: 980px; margin: 0 auto; padding: 28px 28px 40px; display: grid; gap: 22px; }
.yr-app-shell-home h2 { margin: 0; font-size: 22px; letter-spacing: -.01em; }
.yr-app-shell-home__sub { margin: 4px 0 0; color: var(--ink-dim); font-size: 13.5px; }
.yr-app-shell-home__stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
.yr-app-shell-home__stat { padding: 14px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); transition: transform 260ms cubic-bezier(.22,1,.36,1), box-shadow 260ms; }
.yr-app-shell-home__stat:hover { transform: translateY(-2px); box-shadow: 0 12px 24px -16px rgba(0,0,0,.35); }
.yr-app-shell-home__stat span { font-size: 12.5px; color: var(--ink-dim); }
.yr-app-shell-home__stat b { display: block; margin-top: 4px; font-size: 26px; font-weight: 600; font-variant-numeric: tabular-nums; }
.yr-app-shell-home__stat small { color: var(--ok); font-size: 12px; }
.yr-app-shell-home__cols { display: grid; grid-template-columns: 1.4fr 1fr; gap: 16px; }
@media (max-width: 760px) { .yr-app-shell-home__cols { grid-template-columns: 1fr; } .yr-app-shell-home { padding: 20px 16px 32px; } }
.yr-app-shell-home__box { border: 1px solid var(--line); border-radius: 12px; padding: 6px 6px 8px; }
.yr-app-shell-home__box h3 { margin: 8px 10px 6px; font-size: 13px; font-weight: 600; }
.yr-app-shell-home__row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 10px; border: 0; border-radius: 8px; background: none; text-align: left; font-size: 13px; cursor: pointer; transition: background 160ms; }
.yr-app-shell-home__row:hover { background: color-mix(in srgb, var(--ink) 5%, transparent); }
.yr-app-shell-home__row p { flex: 1; min-width: 0; margin: 0; color: var(--ink-dim); }
.yr-app-shell-home__row p b { color: var(--ink); font-weight: 500; }
.yr-app-shell-home__row time { flex: none; font-size: 12px; color: var(--ink-faint); }
.yr-app-shell-home__bar { flex: 1; height: 6px; border-radius: 99px; background: var(--track); overflow: hidden; }
.yr-app-shell-home__bar i { display: block; height: 100%; border-radius: inherit; background: var(--accent); transform-origin: left; animation: yr-app-shell-grow 1100ms cubic-bezier(.22,1,.36,1) both; }
@keyframes yr-app-shell-grow { from { transform: scaleX(0); } }
`;

function Stat({ label, n, delta }: { label: string; n: number; delta: string }) {
  const v = useCountUp(n);
  return <div className="yr-app-shell-home__stat"><span>{label}</span><b>{v}</b><small>{delta}</small></div>;
}

function HomePage() {
  useCss("app-shell-home", HP);
  const { navigate, notify } = useShell();
  const hour = new Date().getHours();
  const activity = [
    ["Lena Park", "commented on", "Atlas launch brief", "4m"],
    ["Omar Haddad", "uploaded", "Pricing model v3.xlsx", "26m"],
    ["Sofia Ruiz", "completed", "Homepage hero copy", "1h"],
    ["Jonas Weber", "invited you to", "Q4 planning", "3h"],
  ];
  return (
    <div className={cx("yr-app-shell-home", k("enter"))}>
      <div>
        <h2>Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, Maya</h2>
        <p className="yr-app-shell-home__sub">Here is what moved in Northwind since yesterday.</p>
      </div>
      <div className="yr-app-shell-home__stats">
        <Stat label="Open tasks" n={24} delta="6 closed today" />
        <Stat label="Due this week" n={7} delta="2 ahead of plan" />
        <Stat label="Files shared" n={128} delta="14 new" />
      </div>
      <div className="yr-app-shell-home__cols">
        <section className="yr-app-shell-home__box" aria-label="Recent activity">
          <h3>Recent activity</h3>
          {activity.map(([who, did, what, when]) => (
            <button key={what} type="button" className="yr-app-shell-home__row" onClick={() => notify(`Opened ${what}`)}>
              <Avatar name={who} size={28} />
              <p><b>{who}</b> {did} <b>{what}</b></p>
              <time>{when}</time>
            </button>
          ))}
        </section>
        <section className="yr-app-shell-home__box" aria-label="Project progress">
          <h3>Projects</h3>
          {([["Atlas launch", 72], ["Website refresh", 45], ["Q4 planning", 18]] as const).map(([p, pct]) => (
            <button key={p} type="button" className="yr-app-shell-home__row" onClick={() => navigate(`project:${p.toLowerCase().replace(/\s+/g, "-")}`)}>
              <Avatar name={p} square size={20} letter={p[0]} />
              <span style={{ width: 110, flex: "none" }}>{p}</span>
              <span className="yr-app-shell-home__bar" role="progressbar" aria-label={`${p} progress`} aria-valuenow={pct}><i style={{ width: `${pct}%` }} /></span>
              <time>{pct}%</time>
            </button>
          ))}
        </section>
      </div>
    </div>
  );
}

/** The App Shell demo, shared with the flat variant. */
export function ShellDemo({ flat }: { flat?: boolean }) {
  return (
    <AppShell flat={flat} active="home" title="Home">
      <HomePage />
    </AppShell>
  );
}

export function Demo() {
  return <ShellDemo />;
}
