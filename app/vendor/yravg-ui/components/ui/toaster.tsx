// Toaster: call toast() from anywhere; toasts stack, fan out on hover, morph from spinner to check for promises and swipe away.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-toaster { position: fixed; right: 20px; bottom: 20px; z-index: 50; width: min(360px, calc(100vw - 40px)); font-family: var(--font); color: var(--ink); }
.yr-toaster__list { position: relative; list-style: none; margin: 0; padding: 0; }
.yr-toaster__toast { position: absolute; right: 0; bottom: 0; left: 0; display: grid; grid-template-columns: 22px 1fr auto; gap: 10px; align-items: start; padding: 13px 12px 13px 14px;
  border: 1px solid var(--line); border-radius: 14px; background: var(--surface); box-shadow: 0 14px 34px -18px rgba(0,0,0,.5); touch-action: pan-y; user-select: none;
  transform: translate(var(--dx, 0px), var(--y)) scale(var(--s)); opacity: var(--o); transform-origin: 50% 100%;
  transition: transform 460ms cubic-bezier(.22,1,.36,1), opacity 320ms ease; animation: yr-toaster-in 520ms cubic-bezier(.22,1,.36,1); }
.yr-toaster__toast[data-drag] { transition: none; }
.yr-toaster__toast > * { transition: opacity 260ms ease; }
.yr-toaster__toast[data-behind] > * { opacity: 0; }
.yr-toaster__toast[data-leaving] { opacity: 0; transform: translate(var(--out, 0px), calc(var(--y) + 12px)) scale(var(--s)); }
.yr-toaster__icon { position: relative; width: 22px; height: 22px; margin-top: 1px; }
.yr-toaster__icon > * { position: absolute; inset: 0; transition: opacity 240ms ease, transform 420ms cubic-bezier(.34,1.56,.64,1); }
.yr-toaster__spin { border: 2px solid var(--track); border-top-color: var(--accent); border-radius: 99px; animation: yr-toaster-spin 800ms linear infinite; }
.yr-toaster__toast:not([data-kind="loading"]) .yr-toaster__spin { opacity: 0; transform: scale(.3); }
.yr-toaster__mark { opacity: 0; transform: scale(.3) rotate(-30deg); }
.yr-toaster__toast[data-kind="success"] .yr-toaster__mark--success, .yr-toaster__toast[data-kind="error"] .yr-toaster__mark--error,
.yr-toaster__toast[data-kind="default"] .yr-toaster__mark--default { opacity: 1; transform: none; }
.yr-toaster__mark--success { color: var(--ok); } .yr-toaster__mark--error { color: var(--danger); } .yr-toaster__mark--default { color: var(--accent); }
.yr-toaster__title { font-size: 14px; font-weight: 600; line-height: 1.35; }
.yr-toaster__desc { margin-top: 2px; font-size: 13px; color: var(--ink-dim); line-height: 1.4; }
.yr-toaster__x { display: grid; place-items: center; width: 24px; height: 24px; border: 0; border-radius: 7px; background: transparent; color: var(--ink-faint); cursor: pointer; opacity: 0;
  transition: opacity 160ms ease, background 140ms ease; }
.yr-toaster__toast:hover .yr-toaster__x, .yr-toaster__x:focus-visible { opacity: 1; }
.yr-toaster__x:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
.yr-toaster__x:focus-visible { outline: 2px solid var(--accent); }
.yr-toaster--reduced * { animation: none !important; transition: none !important; }
.yr-toaster--reduced .yr-toaster__spin { border-top-color: var(--track); border-color: var(--accent) var(--track) var(--track); }
@keyframes yr-toaster-in { from { opacity: 0; transform: translateY(24px) scale(.9); } }
@keyframes yr-toaster-spin { to { rotate: 1turn; } }
`;

type Kind = "default" | "success" | "error" | "loading";
export type Toast = { id: number; title: string; description?: string; kind: Kind; leaving?: boolean };

let toasts: Toast[] = [];
let seq = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const update = (id: number, p: Partial<Toast>) => { toasts = toasts.map((t) => (t.id === id ? { ...t, ...p } : t)); emit(); };

/** Show a toast from anywhere; returns its id. */
export function toast(title: string, opts: { description?: string; kind?: Kind } = {}) {
  const t: Toast = { id: ++seq, title, kind: "default", ...opts };
  toasts = [...toasts, t].slice(-6);
  emit();
  return t.id;
}
toast.dismiss = (id: number) => {
  update(id, { leaving: true });
  setTimeout(() => { toasts = toasts.filter((t) => t.id !== id); emit(); }, 320);
};
/** One toast that shows a spinner while the promise runs, then morphs into success or error. */
toast.promise = <T,>(p: Promise<T>, msg: { loading: string; success: string; error: string; description?: string }) => {
  const id = toast(msg.loading, { kind: "loading", description: msg.description });
  p.then(() => update(id, { kind: "success", title: msg.success }), () => update(id, { kind: "error", title: msg.error }));
  return p;
};

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

function Item({ t, index, offset, expanded, onHeight }: { t: Toast; index: number; offset: number; expanded: boolean; onHeight: (h: number) => void }) {
  const el = useRef<HTMLLIElement>(null);
  const drag = useRef<{ x: number; id: number } | null>(null);
  const [dx, setDx] = useState(0);
  const [out, setOut] = useState(0);
  const left = useRef(4000);

  useLayoutEffect(() => onHeight(el.current!.offsetHeight));

  // auto-dismiss, paused while the stack is open so people can read it
  useEffect(() => {
    if (t.kind === "loading" || t.leaving || expanded) return;
    const start = Date.now();
    const timer = setTimeout(() => toast.dismiss(t.id), left.current);
    return () => { clearTimeout(timer); left.current = Math.max(1200, left.current - (Date.now() - start)); };
  }, [t.kind, t.leaving, expanded, t.id]);

  const y = expanded ? -offset : -index * 12;
  const s = expanded ? 1 : 1 - index * 0.05;
  return (
    <li ref={el} className="yr-toaster__toast" data-kind={t.kind} data-leaving={t.leaving || undefined} data-behind={index > 0 && !expanded ? "" : undefined} data-drag={drag.current ? "" : undefined}
      role={t.kind === "error" ? "alert" : "status"} aria-live={t.kind === "error" ? "assertive" : "polite"}
      style={{ ["--y" as string]: `${y}px`, ["--s" as string]: s, ["--o" as string]: index > 2 && !expanded ? 0 : Math.max(0.35, 1 - Math.abs(dx) / 220),
        ["--dx" as string]: `${dx}px`, ["--out" as string]: `${out}px`, zIndex: 100 - index }}
      onPointerDown={(e) => { if ((e.target as HTMLElement).closest("button")) return; drag.current = { x: e.clientX, id: e.pointerId }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (drag.current) setDx(e.clientX - drag.current.x); }}
      onPointerUp={() => {
        drag.current = null;
        if (Math.abs(dx) > 90) { setOut(Math.sign(dx) * 420); toast.dismiss(t.id); }
        setDx(0);
      }}
      onPointerCancel={() => { drag.current = null; setDx(0); }}>
      <span className="yr-toaster__icon" aria-hidden="true">
        <span className="yr-toaster__spin" />
        <svg className="yr-toaster__mark yr-toaster__mark--success" viewBox="0 0 22 22"><circle cx="11" cy="11" r="10" fill="currentColor" opacity=".16" /><path d="M6.5 11.5l3 3 6-6.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        <svg className="yr-toaster__mark yr-toaster__mark--error" viewBox="0 0 22 22"><circle cx="11" cy="11" r="10" fill="currentColor" opacity=".16" /><path d="M11 6.5v5.5M11 15.2v.3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        <svg className="yr-toaster__mark yr-toaster__mark--default" viewBox="0 0 22 22"><circle cx="11" cy="11" r="10" fill="currentColor" opacity=".16" /><circle cx="11" cy="11" r="3.5" fill="currentColor" /></svg>
      </span>
      <div>
        <div className="yr-toaster__title">{t.title}</div>
        {t.description && <div className="yr-toaster__desc">{t.description}</div>}
      </div>
      <button type="button" className="yr-toaster__x" aria-label="Dismiss" onClick={() => toast.dismiss(t.id)}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
      </button>
    </li>
  );
}

/** Place once near the root of the app. */
export function Toaster() {
  useCss("toaster", CSS);
  const reduced = useReducedMotion();
  const list = useSyncExternalStore(subscribe, () => toasts);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [heights, setHeights] = useState<Record<number, number>>({});
  const expanded = hover || focus;
  const newest = [...list].reverse();

  let acc = 0;
  const offsets = newest.map((t) => { const o = acc; acc += (heights[t.id] ?? 64) + 10; return o; });
  const front = heights[newest[0]?.id] ?? 64;

  return (
    <section className={cx("yr-toaster", reduced && "yr-toaster--reduced")} aria-label="Notifications"
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocus(false); }}
      onKeyDown={(e) => { if (e.key === "Escape" && newest[0]) toast.dismiss(newest[0].id); }}>
      {/* the list keeps the stack's height so hovering the fanned-out stack does not collapse it */}
      <ol className="yr-toaster__list" style={{ height: newest.length ? (expanded ? acc - 10 : front + Math.min(newest.length - 1, 2) * 12) : 0, transition: "height 460ms cubic-bezier(.22,1,.36,1)" }}>
        {newest.map((t, i) => (
          <Item key={t.id} t={t} index={i} offset={offsets[i]} expanded={expanded}
            onHeight={(h) => setHeights((m) => (m[t.id] === h ? m : { ...m, [t.id]: h }))} />
        ))}
      </ol>
    </section>
  );
}

const wait = (ms: number, fail = false) => new Promise<void>((res, rej) => setTimeout(fail ? rej : res, ms));
const SAMPLES: (() => unknown)[] = [
  () => toast("Draft saved", { description: "Your changes to Q4 roadmap are safe." }),
  () => toast.promise(wait(1800), { loading: "Publishing site", success: "Site published", description: "northwind.example.com" }),
  () => toast("Invoice sent to Contoso", { kind: "success", description: "INV-2041 · $4,280.00" }),
  () => toast.promise(wait(1600, true), { loading: "Syncing Fabrikam", error: "Fabrikam did not respond", success: "", description: "We will try again in a minute." }),
];

export function Demo() {
  const reduced = useReducedMotion();
  const n = useRef(0);
  const fire = () => SAMPLES[n.current++ % SAMPLES.length]();
  useEffect(() => {
    if (reduced) return;
    fire();
    const t = setInterval(fire, 3800);
    return () => clearInterval(t);
  }, [reduced]);
  const btn = { padding: "8px 14px", borderRadius: 10, border: "1px solid var(--line-strong)", background: "var(--surface)", color: "var(--ink)", font: "inherit", fontSize: 13, cursor: "pointer" };
  return (
    // the transform makes this box the containing block for the fixed toaster, so the demo keeps it inside the preview
    <div style={{ position: "relative", width: 440, height: 380, transform: "translateZ(0)", fontFamily: "var(--font)", padding: 16, boxSizing: "border-box" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button type="button" style={btn} onClick={SAMPLES[0]}>Save draft</button>
        <button type="button" style={btn} onClick={SAMPLES[1]}>Publish</button>
        <button type="button" style={btn} onClick={SAMPLES[2]}>Send invoice</button>
        <button type="button" style={btn} onClick={SAMPLES[3]}>Sync</button>
      </div>
      <p style={{ fontSize: 12, color: "var(--ink-faint)", marginTop: 10 }}>Hover the stack to fan it out, drag a toast sideways to dismiss it.</p>
      <Toaster />
    </div>
  );
}
