// Gradient text: letters cut from a slowly flowing gradient; the colour sweeps in across the word the first time it scrolls into view.
import { useEffect, useRef, useState, type ElementType } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-gradient-text { position: relative; display: inline-block; white-space: nowrap; }
.yr-gradient-text__base { color: color-mix(in srgb, var(--ink) 22%, transparent); }
.yr-gradient-text__ink { position: absolute; inset: 0; color: transparent; -webkit-background-clip: text; background-clip: text;
  background-image: linear-gradient(100deg, var(--c1), var(--c2), var(--c3), var(--c1));
  background-size: 200% 100%; animation: yr-gradient-text-flow var(--speed) linear infinite;
  clip-path: inset(0 100% 0 0); transition: clip-path 1400ms cubic-bezier(.22,1,.36,1); }
.yr-gradient-text[data-seen] .yr-gradient-text__ink { clip-path: inset(0 0 0 0); }
.yr-gradient-text[data-reduced] .yr-gradient-text__ink { animation: none; transition: none; background-position: 30% 0; }
@keyframes yr-gradient-text-flow { from { background-position: 0 0; } to { background-position: -200% 0; } }
.yr-gradient-text__replay:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`;

export type GradientTextProps = {
  children: string;
  /** Three colours the gradient flows through */
  colors?: [string, string, string];
  /** Seconds for one full pass of the flow */
  speed?: number;
  as?: ElementType;
  className?: string;
};

export function GradientText({ children, colors = ["var(--accent)", "#ff6fb5", "#ffb86b"], speed = 8, as: Tag = "span", className }: GradientTextProps) {
  useCss("gradient-text", CSS);
  const reduced = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  const style = { "--c1": colors[0], "--c2": colors[1], "--c3": colors[2], "--speed": `${speed}s` } as React.CSSProperties;
  return (
    <Tag ref={ref} className={cx("yr-gradient-text", className)} style={style} data-seen={seen || reduced ? "" : undefined} data-reduced={reduced ? "" : undefined}>
      <span className="yr-gradient-text__base" aria-hidden="true">{children}</span>
      <span className="yr-gradient-text__ink">{children}</span>
    </Tag>
  );
}

export function Demo() {
  const [run, setRun] = useState(0);
  return (
    <div style={{ display: "grid", gap: 18, justifyItems: "center", textAlign: "center", padding: 24, fontFamily: "var(--font)" }}>
      <div style={{ fontSize: 13, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--ink-faint)" }}>Northwind release notes</div>
      <h2 style={{ margin: 0, fontSize: 52, lineHeight: 1.05, fontWeight: 700, letterSpacing: "-.03em", color: "var(--ink)" }}>
        Ship <GradientText key={run}>faster</GradientText> together
      </h2>
      <p style={{ margin: 0, maxWidth: 380, fontSize: 14, color: "var(--ink-dim)" }}>The colour sweeps in the first time the word is seen, then keeps flowing slowly.</p>
      <button type="button" className="yr-gradient-text__replay" onClick={() => setRun((n) => n + 1)}
        style={{ font: "inherit", fontSize: 13, padding: "7px 14px", borderRadius: 99, border: "1px solid var(--line)", background: "var(--surface)", color: "var(--ink)", cursor: "pointer" }}>
        Replay the sweep
      </button>
    </div>
  );
}
