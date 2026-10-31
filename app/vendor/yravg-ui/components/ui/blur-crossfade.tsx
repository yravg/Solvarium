// Blur crossfade: when the content changes, the old view melts away in a soft blur while the new one sharpens in, and the box glides to the new size.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-blur-crossfade { position: relative; overflow: hidden; max-width: 100%;
  transition: width 560ms cubic-bezier(.22,1,.36,1), height 560ms cubic-bezier(.22,1,.36,1); }
.yr-blur-crossfade__layer { position: absolute; top: 0; left: 0; width: max-content; max-width: var(--max); }
.yr-blur-crossfade__layer--in { animation: yr-blur-crossfade-in 520ms cubic-bezier(.22,1,.36,1) both; }
.yr-blur-crossfade__layer--out { animation: yr-blur-crossfade-out 360ms ease both; pointer-events: none; }
.yr-blur-crossfade[data-reduced], .yr-blur-crossfade[data-reduced] .yr-blur-crossfade__layer { transition: none; animation: none; }
@keyframes yr-blur-crossfade-in { from { opacity: 0; filter: blur(10px); transform: scale(.985); } }
@keyframes yr-blur-crossfade-out { to { opacity: 0; filter: blur(10px); transform: scale(1.015); } }
`;

export type BlurCrossfadeProps = {
  /** Changes whenever the content should swap */
  contentKey: string | number;
  children: ReactNode;
  /** Widest the box may grow, any CSS length */
  maxWidth?: string;
  className?: string;
};

export function BlurCrossfade({ contentKey, children, maxWidth = "520px", className }: BlurCrossfadeProps) {
  useCss("blur-crossfade", CSS);
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLDivElement>(null);
  const last = useRef({ key: contentKey, node: children as ReactNode });
  const [prevKey, setPrevKey] = useState(contentKey);
  const [leaving, setLeaving] = useState<{ key: string | number; node: ReactNode } | null>(null);

  // Key changed: keep what was last on screen so it can fade out on top of the new view.
  if (prevKey !== contentKey) {
    setPrevKey(contentKey);
    if (!reduced) setLeaving(last.current);
  }
  useLayoutEffect(() => { last.current = { key: contentKey, node: children }; });
  // A timer rather than animationend, which never fires while the page is hidden.
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(null), 380);
    return () => clearTimeout(t);
  }, [leaving]);

  useLayoutEffect(() => {
    const el = live.current, b = box.current;
    if (!el || !b) return;
    const fit = () => { b.style.width = `${el.offsetWidth}px`; b.style.height = `${el.offsetHeight}px`; };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [contentKey]);

  return (
    <div ref={box} className={cx("yr-blur-crossfade", className)} style={{ "--max": maxWidth } as React.CSSProperties} data-reduced={reduced ? "" : undefined}>
      {leaving && (
        <div key={`out-${leaving.key}`} className="yr-blur-crossfade__layer yr-blur-crossfade__layer--out" aria-hidden="true">{leaving.node}</div>
      )}
      <div key={contentKey} ref={live} className="yr-blur-crossfade__layer yr-blur-crossfade__layer--in">{children}</div>
    </div>
  );
}

const DEMO_CSS = `
.yr-blur-crossfade-demo { display: grid; gap: 14px; justify-items: start; font-family: var(--font); color: var(--ink); }
.yr-blur-crossfade-demo__tabs { display: flex; gap: 2px; padding: 3px; border-radius: 12px; background: var(--track); }
.yr-blur-crossfade-demo__tab { font: inherit; font-size: 13px; padding: 6px 14px; border: 0; border-radius: 9px; background: transparent; color: var(--ink-dim); cursor: pointer;
  transition: background 250ms, color 250ms, box-shadow 250ms; }
.yr-blur-crossfade-demo__tab[aria-selected="true"] { background: var(--surface); color: var(--ink); box-shadow: 0 1px 3px rgba(0,0,0,.18); }
.yr-blur-crossfade-demo__tab:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-blur-crossfade-demo__card { border: 1px solid var(--line); border-radius: 16px; background: var(--surface); padding: 18px; display: grid; gap: 10px; }
.yr-blur-crossfade-demo__card h3 { margin: 0; font-size: 16px; }
.yr-blur-crossfade-demo__card p { margin: 0; font-size: 13px; color: var(--ink-dim); line-height: 1.5; }
.yr-blur-crossfade-demo__row { display: flex; justify-content: space-between; gap: 24px; font-size: 13px; padding: 7px 0; border-top: 1px solid var(--line); }
.yr-blur-crossfade-demo__row b { font-family: var(--mono); font-weight: 500; }
.yr-blur-crossfade-demo__people { display: flex; gap: 8px; }
.yr-blur-crossfade-demo__people span { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; font-size: 13px; font-weight: 600; color: white; }
`;

const VIEWS = [
  { id: "summary", label: "Summary", body: (
    <div className="yr-blur-crossfade-demo__card" style={{ width: 260 }}>
      <h3>Contoso migration</h3>
      <p>Moved to the new region in two weekends.</p>
    </div>
  ) },
  { id: "numbers", label: "Numbers", body: (
    <div className="yr-blur-crossfade-demo__card" style={{ width: 380 }}>
      <h3>Last 30 days</h3>
      {[["Requests", "48.2M"], ["p95 latency", "182 ms"], ["Error rate", "0.04%"], ["Cost", "$12,480"]].map(([k, v]) => (
        <div key={k} className="yr-blur-crossfade-demo__row"><span>{k}</span><b>{v}</b></div>
      ))}
    </div>
  ) },
  { id: "team", label: "Team", body: (
    <div className="yr-blur-crossfade-demo__card" style={{ width: 320 }}>
      <h3>Who worked on it</h3>
      <div className="yr-blur-crossfade-demo__people">
        {[["M", "#6b5cff"], ["R", "#e0679b"], ["K", "#1fa98a"], ["T", "#e38a2d"]].map(([l, c]) => <span key={l} style={{ background: c }}>{l}</span>)}
      </div>
      <p>Four people across platform and data, with Atlas drafting the runbooks.</p>
    </div>
  ) },
];

export function Demo() {
  useCss("blur-crossfade-demo", DEMO_CSS);
  const reduced = useReducedMotion();
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);

  // Cycle on its own so the preview shows the swap; any click hands control to the viewer.
  useEffect(() => {
    if (!auto || reduced) return;
    const t = setInterval(() => setI((n) => (n + 1) % VIEWS.length), 2800);
    return () => clearInterval(t);
  }, [auto, reduced]);

  const pick = (n: number) => { setAuto(false); setI(n); };
  return (
    <div className="yr-blur-crossfade-demo">
      <div className="yr-blur-crossfade-demo__tabs" role="tablist" aria-label="Project views" onKeyDown={(e) => {
        const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        const n = (i + step + VIEWS.length) % VIEWS.length;
        pick(n);
        (e.currentTarget.children[n] as HTMLElement).focus();
      }}>
        {VIEWS.map((v, n) => (
          <button key={v.id} type="button" role="tab" aria-selected={n === i} tabIndex={n === i ? 0 : -1}
            className="yr-blur-crossfade-demo__tab" onClick={() => pick(n)}>{v.label}</button>
        ))}
      </div>
      <BlurCrossfade contentKey={VIEWS[i].id}>{VIEWS[i].body}</BlurCrossfade>
    </div>
  );
}
