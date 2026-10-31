// Voice orb: a sphere of dots that breathes when idle, wobbles with sound while listening,
// collapses into a spinning ring while thinking and ripples outward while speaking.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-voice-orb { position: relative; width: 100%; max-width: 480px; aspect-ratio: 4 / 3; overflow: hidden; border-radius: 22px;
  border: 1px solid var(--line); background: var(--canvas); font-family: var(--font); color: var(--ink);
  display: grid; grid-template-rows: 1fr auto; justify-items: center; padding: 14px 16px 16px; box-sizing: border-box; }
.yr-voice-orb__stage { position: relative; width: 236px; height: 236px; align-self: center; }
.yr-voice-orb__glow { position: absolute; inset: 14%; border-radius: 50%; filter: blur(28px);
  background: radial-gradient(circle, color-mix(in srgb, var(--accent) 55%, transparent), color-mix(in srgb, var(--accent) 22%, transparent) 55%, transparent 72%);
  transition: transform 900ms cubic-bezier(.22,1,.36,1), opacity 900ms; opacity: .55; }
.yr-voice-orb__stage[data-mode="listening"] .yr-voice-orb__glow { transform: scale(1.15); opacity: .8; }
.yr-voice-orb__stage[data-mode="thinking"] .yr-voice-orb__glow { transform: scale(.75); opacity: .45; }
.yr-voice-orb__stage[data-mode="speaking"] .yr-voice-orb__glow { opacity: .85; animation: yr-voice-orb-pulse 1.1s ease-in-out infinite; }
.yr-voice-orb__stage[data-still] .yr-voice-orb__glow { animation: none; }
@keyframes yr-voice-orb-pulse { 50% { transform: scale(1.18); } }
.yr-voice-orb__canvas { position: relative; width: 100%; height: 100%; color: var(--accent); }
.yr-voice-orb__status { position: absolute; top: 14px; left: 16px; display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--ink-dim); }
.yr-voice-orb__dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ink-faint); transition: background 300ms; }
.yr-voice-orb:not([data-mode="idle"]) .yr-voice-orb__dot { background: var(--accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 20%, transparent); }
.yr-voice-orb__modes { display: flex; gap: 2px; padding: 3px; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); }
.yr-voice-orb__mode { border: 0; background: none; color: var(--ink-dim); font: 500 12px var(--font); padding: 6px 12px; border-radius: 9px; cursor: pointer;
  transition: background 200ms, color 200ms; }
.yr-voice-orb__mode:hover { color: var(--ink); }
.yr-voice-orb__mode[aria-checked="true"] { background: color-mix(in srgb, var(--accent) 14%, transparent); color: var(--ink); }
.yr-voice-orb__mode:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
@media (max-width: 440px) { .yr-voice-orb { aspect-ratio: auto; min-height: 340px; padding-top: 34px; } }
`;

export type VoiceOrbMode = "idle" | "listening" | "thinking" | "speaking";

const MODES: { id: VoiceOrbMode; label: string; status: string; ms: number }[] = [
  { id: "idle", label: "Idle", status: "Ready", ms: 2600 },
  { id: "listening", label: "Listen", status: "Listening", ms: 3400 },
  { id: "thinking", label: "Think", status: "Thinking", ms: 2800 },
  { id: "speaking", label: "Speak", status: "Speaking", ms: 3600 },
];

// Evenly spread points on a unit sphere (Fibonacci lattice).
const N = 560;
const PTS = Array.from({ length: N }, (_, i) => {
  const y = 1 - (2 * i + 1) / N;
  const r = Math.sqrt(1 - y * y);
  const a = i * 2.39996;
  return [Math.cos(a) * r, y, Math.sin(a) * r] as const;
});

const SIZE = 236;

export type VoiceOrbProps = {
  mode: VoiceOrbMode;
  className?: string;
};

/** Just the animated orb, driven by `mode`. */
export function VoiceOrbCanvas({ mode }: { mode: VoiceOrbMode }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLCanvasElement>(null);
  const morph = useRef(0);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = canvas.height = SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const target = mode === "thinking" ? 1 : 0;

    const draw = (t: number) => {
      morph.current = reduced ? target : morph.current + (target - morph.current) * 0.07;
      const m = morph.current;
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = getComputedStyle(canvas).color;
      const R = SIZE * 0.34 * (mode === "idle" ? 1 + 0.035 * Math.sin(t * 1.7) : 1);
      // Fake microphone level: two beating sines give an uneven, voice-like envelope.
      const level = mode === "listening" ? 0.35 + 0.65 * Math.abs(Math.sin(t * 3.1) * Math.sin(t * 1.3 + 1)) : 0;
      const rot = t * 0.35, cos = Math.cos(rot), sin = Math.sin(rot);
      const spin = t * 2.2;

      for (let i = 0; i < N; i++) {
        const [px, py, pz] = PTS[i];
        let x = px * cos - pz * sin, y = py, z = px * sin + pz * cos;
        let k = 1;
        if (level) k += level * 0.13 * Math.sin(py * 7 + t * 9 + px * 4);
        if (mode === "speaking") k += 0.085 * Math.sin(Math.acos(Math.max(-1, Math.min(1, z))) * 8 - t * 7);
        x *= k; y *= k; z *= k;
        if (m > 0.001) {
          // Ring target: dots share an equator, tilted toward the viewer, spinning.
          const a = (i / N) * Math.PI * 2 + spin;
          const rr = 1.05 + 0.05 * Math.sin(i * 7.3);
          const rx = Math.cos(a) * rr, rz = Math.sin(a) * rr;
          x += (rx - x) * m; y += (rz * 0.34 - y) * m; z += (rz * 0.94 - z) * m;
        }
        const f = 3 / (3 - z);
        const depth = (z + 1.1) / 2.2;
        // In ring form the alpha fades along the ring, a comet tail that makes the spin readable.
        ctx.globalAlpha = (0.15 + 0.85 * depth * depth) * (1 - m * 0.85 * (1 - i / N));
        ctx.beginPath();
        ctx.arc(SIZE / 2 + x * R * f, SIZE / 2 - y * R * f, 0.6 + depth * 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    if (reduced) { draw(0); return; }
    let raf = 0;
    const loop = (now: number) => { draw(now / 1000); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode, reduced]);

  return <canvas ref={ref} className="yr-voice-orb__canvas" aria-hidden="true" />;
}

/** Orb with its glow and a status line. */
export function VoiceOrb({ mode, className }: VoiceOrbProps) {
  useCss("voice-orb", CSS);
  const reduced = useReducedMotion();
  return (
    <div className={cx("yr-voice-orb__stage", className)} data-mode={mode} data-still={reduced ? "" : undefined}>
      <div className="yr-voice-orb__glow" aria-hidden="true" />
      <VoiceOrbCanvas mode={mode} />
    </div>
  );
}

export function Demo() {
  useCss("voice-orb", CSS);
  const reduced = useReducedMotion();
  const [mode, setMode] = useState<VoiceOrbMode>("idle");
  const [auto, setAuto] = useState(true);

  // Walk through the states on its own until someone picks one.
  useEffect(() => {
    if (!auto || reduced) return;
    const i = MODES.findIndex((m) => m.id === mode);
    const id = setTimeout(() => setMode(MODES[(i + 1) % MODES.length].id), MODES[i].ms);
    return () => clearTimeout(id);
  }, [auto, reduced, mode]);

  const pick = (m: VoiceOrbMode) => { setAuto(false); setMode(m); };
  const onKey = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = MODES[(MODES.findIndex((m) => m.id === mode) + d + MODES.length) % MODES.length].id;
    pick(next);
    (e.currentTarget.querySelector(`[data-id="${next}"]`) as HTMLElement | null)?.focus();
  };
  const current = MODES.find((m) => m.id === mode) ?? MODES[0];

  return (
    <div className="yr-voice-orb" data-mode={mode} data-still={reduced ? "" : undefined}>
      <div className="yr-voice-orb__status" aria-live="polite"><span className="yr-voice-orb__dot" aria-hidden="true" />Atlas · {current.status}</div>
      <VoiceOrb mode={mode} />
      <div className="yr-voice-orb__modes" role="radiogroup" aria-label="Assistant state" onKeyDown={onKey}>
        {MODES.map((m) => (
          <button key={m.id} type="button" role="radio" data-id={m.id} aria-checked={m.id === mode} tabIndex={m.id === mode ? 0 : -1}
            className="yr-voice-orb__mode" onClick={() => pick(m.id)}>{m.label}</button>
        ))}
      </div>
    </div>
  );
}
