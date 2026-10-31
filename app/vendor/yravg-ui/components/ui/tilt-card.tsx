// Tilt card: leans toward the pointer in 3D, a glare follows it, and it springs back when the pointer leaves.
import { useRef, type ReactNode } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-tilt { --rx: 0deg; --ry: 0deg; --gx: 50%; --gy: 50%; --glare: 0; perspective: 900px; display: inline-block; }
.yr-tilt__card { position: relative; transform: rotateX(var(--rx)) rotateY(var(--ry)); transform-style: preserve-3d;
  transition: transform 600ms cubic-bezier(.22,1.4,.36,1); border-radius: 20px; border: 1px solid var(--line);
  background: var(--surface); box-shadow: 0 1px 0 color-mix(in srgb, var(--ink) 6%, transparent), 0 24px 48px -24px rgba(0,0,0,.45); overflow: hidden; }
.yr-tilt[data-active] .yr-tilt__card { transition: transform 80ms linear; }
.yr-tilt__glare { position: absolute; inset: 0; pointer-events: none; opacity: var(--glare); transition: opacity 400ms ease;
  background: radial-gradient(circle at var(--gx) var(--gy), color-mix(in srgb, white 35%, transparent), transparent 55%); mix-blend-mode: soft-light; }
.yr-tilt__lift { transform: translateZ(40px); }
`;

export type TiltCardProps = {
  children: ReactNode;
  /** Largest lean in degrees */
  max?: number;
  /** Show the light that follows the pointer */
  glare?: boolean;
  className?: string;
};

export function TiltCard({ children, max = 12, glare = true, className }: TiltCardProps) {
  useCss("tilt-card", CSS);
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);

  const move = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || reduced) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--ry", `${(x - 0.5) * 2 * max}deg`);
    el.style.setProperty("--rx", `${(0.5 - y) * 2 * max}deg`);
    el.style.setProperty("--gx", `${x * 100}%`);
    el.style.setProperty("--gy", `${y * 100}%`);
    el.style.setProperty("--glare", glare ? "1" : "0");
    el.dataset.active = "";
  };
  const leave = () => {
    const el = ref.current;
    if (!el) return;
    for (const p of ["--rx", "--ry"]) el.style.setProperty(p, "0deg");
    el.style.setProperty("--glare", "0");
    delete el.dataset.active;
  };

  return (
    <div ref={ref} className={cx("yr-tilt", className)} onPointerMove={move} onPointerLeave={leave}>
      <div className="yr-tilt__card">
        {children}
        <div className="yr-tilt__glare" aria-hidden="true" />
      </div>
    </div>
  );
}

export function Demo() {
  return (
    <TiltCard>
      <div style={{ width: 300, padding: 24, display: "grid", gap: 14 }}>
        <div className="yr-tilt__lift" style={{ width: 44, height: 44, borderRadius: 12, background: "linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--accent) 40%, #6b5cff))" }} />
        <div className="yr-tilt__lift">
          <div style={{ fontWeight: 600, fontSize: 17, color: "var(--ink)" }}>Quarterly review</div>
          <div style={{ fontSize: 13, color: "var(--ink-dim)", marginTop: 4 }}>Revenue up 18 percent, churn down to 2.1 percent. Move the pointer across the card.</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {["Finance", "Q3", "Shared"].map((t) => (
            <span key={t} style={{ fontSize: 12, padding: "3px 9px", borderRadius: 99, border: "1px solid var(--line)", color: "var(--ink-dim)" }}>{t}</span>
          ))}
        </div>
      </div>
    </TiltCard>
  );
}
