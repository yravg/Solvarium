// Gradient floor: a soft colour glow rising from the bottom edge, made of two blurred layers that drift and change shape on their own.
import { useState, type ReactNode } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
@property --c1 { syntax: "<color>"; inherits: true; initial-value: transparent; }
@property --c2 { syntax: "<color>"; inherits: true; initial-value: transparent; }
.yr-gradient-floor { position: relative; overflow: hidden; isolation: isolate; background: var(--canvas); transition: --c1 900ms ease, --c2 900ms ease; }
.yr-gradient-floor--demo { border-radius: 20px; border: 1px solid var(--line); }
.yr-gradient-floor__chip { display: inline-flex; align-items: center; gap: 7px; font: inherit; font-size: 13px; padding: 6px 12px 6px 7px; border-radius: 99px;
  border: 1px solid var(--line); background: color-mix(in srgb, var(--surface) 70%, transparent); color: var(--ink-dim); cursor: pointer;
  backdrop-filter: blur(8px); transition: transform 300ms cubic-bezier(.34,1.56,.64,1), color 200ms, border-color 200ms; }
.yr-gradient-floor__chip:hover { color: var(--ink); transform: translateY(-1px); }
.yr-gradient-floor__chip:active { transform: scale(.96); }
.yr-gradient-floor__chip[data-on] { color: var(--ink); border-color: var(--line-strong); }
.yr-gradient-floor__chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-gradient-floor__chip span { width: 14px; height: 14px; border-radius: 50%; }
.yr-gradient-floor__glow { position: absolute; inset: auto -20% -45% -20%; height: calc(var(--rise) * 1.6); z-index: -1; pointer-events: none;
  filter: blur(var(--blur)); opacity: var(--strength); transition: opacity 700ms cubic-bezier(.22,1,.36,1); }
.yr-gradient-floor__layer { position: absolute; inset: 0; border-radius: 45% 55% 40% 60% / 60% 50% 50% 40%; }
.yr-gradient-floor__layer--a { background: radial-gradient(60% 70% at 35% 70%, var(--c1), transparent 70%);
  animation: yr-gradient-floor-a 14s ease-in-out infinite alternate; }
.yr-gradient-floor__layer--b { background: radial-gradient(55% 65% at 68% 72%, var(--c2), transparent 70%); mix-blend-mode: normal; opacity: .85;
  animation: yr-gradient-floor-b 11s ease-in-out infinite alternate; }
.yr-gradient-floor[data-reduced] .yr-gradient-floor__layer { animation: none; }
.yr-gradient-floor__content { position: relative; }
@keyframes yr-gradient-floor-a {
  0% { transform: translate(-6%, 4%) scale(1, .9); border-radius: 45% 55% 40% 60% / 60% 50% 50% 40%; }
  50% { transform: translate(5%, -3%) scale(1.15, 1.05); border-radius: 60% 40% 55% 45% / 45% 60% 40% 55%; }
  100% { transform: translate(10%, 2%) scale(.95, 1.12); border-radius: 50% 50% 35% 65% / 55% 40% 60% 45%; } }
@keyframes yr-gradient-floor-b {
  0% { transform: translate(8%, 2%) scale(1.1, 1); border-radius: 55% 45% 60% 40% / 50% 55% 45% 50%; }
  50% { transform: translate(-4%, -5%) scale(.9, 1.15); border-radius: 40% 60% 45% 55% / 60% 40% 55% 45%; }
  100% { transform: translate(-10%, 3%) scale(1.05, .92); border-radius: 62% 38% 50% 50% / 45% 55% 50% 50%; } }
`;

export type GradientFloorProps = {
  children?: ReactNode;
  /** The two glow colours */
  colors?: [string, string];
  /** How high the glow reaches, any CSS length */
  rise?: string;
  /** Glow opacity, 0 to 1 */
  strength?: number;
  className?: string;
};

export function GradientFloor({ children, colors = ["var(--accent)", "#ff7ab6"], rise = "70%", strength = 0.9, className }: GradientFloorProps) {
  useCss("gradient-floor", CSS);
  const reduced = useReducedMotion();
  const style = { "--c1": colors[0], "--c2": colors[1], "--rise": rise, "--strength": strength, "--blur": "48px" } as React.CSSProperties;
  return (
    <div className={cx("yr-gradient-floor", className)} style={style} data-reduced={reduced ? "" : undefined}>
      <div className="yr-gradient-floor__glow" aria-hidden="true">
        <div className="yr-gradient-floor__layer yr-gradient-floor__layer--a" />
        <div className="yr-gradient-floor__layer yr-gradient-floor__layer--b" />
      </div>
      <div className="yr-gradient-floor__content">{children}</div>
    </div>
  );
}

const PALETTES: { name: string; colors: [string, string] }[] = [
  { name: "Dusk", colors: ["var(--accent)", "#ff7ab6"] },
  { name: "Lagoon", colors: ["#2dd4bf", "#3b82f6"] },
  { name: "Ember", colors: ["#ff8a3d", "#ffcf5c"] },
];

export function Demo() {
  const [pick, setPick] = useState(0);
  return (
    <GradientFloor colors={PALETTES[pick].colors} className="yr-gradient-floor--demo">
      <div style={{ width: 560, maxWidth: "100%", height: 340, display: "grid", placeContent: "center", justifyItems: "center", gap: 14, textAlign: "center", padding: 24, fontFamily: "var(--font)" }}>
        <div style={{ fontSize: 12, letterSpacing: ".14em", textTransform: "uppercase", color: "var(--ink-faint)" }}>Tailspin Studio</div>
        <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: "-.02em", color: "var(--ink)" }}>Light from below</div>
        <div style={{ fontSize: 14, color: "var(--ink-dim)", maxWidth: 340 }}>Two blurred layers drift and change shape, so the floor never looks the same twice.</div>
        <div role="radiogroup" aria-label="Glow colours" style={{ display: "flex", gap: 6, marginTop: 6 }} onKeyDown={(e) => {
          const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
          if (!step) return;
          e.preventDefault();
          const next = (pick + step + PALETTES.length) % PALETTES.length;
          setPick(next);
          (e.currentTarget.children[next] as HTMLElement).focus();
        }}>
          {PALETTES.map((p, i) => (
            <button key={p.name} type="button" role="radio" aria-checked={i === pick} tabIndex={i === pick ? 0 : -1} onClick={() => setPick(i)}
              className="yr-gradient-floor__chip" data-on={i === pick ? "" : undefined}>
              <span style={{ background: `linear-gradient(90deg, ${p.colors[0]}, ${p.colors[1]})` }} />{p.name}
            </button>
          ))}
        </div>
      </div>
    </GradientFloor>
  );
}
