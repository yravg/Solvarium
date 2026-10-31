// Glass folder: a glassy blue folder with documents tucked behind a frosted pocket that tips open on hover or focus.
import { useEffect, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-glass-folder { position: relative; width: 100%; max-width: 480px; aspect-ratio: 4 / 3; overflow: hidden; border-radius: 22px;
  border: 1px solid var(--line); font-family: var(--font); display: grid; place-items: center;
  background: radial-gradient(60% 55% at 50% 58%, color-mix(in srgb, #4f8dff 22%, transparent), transparent 70%), var(--canvas); }
.yr-glass-folder__btn { position: relative; width: 250px; height: 190px; padding: 0; border: 0; background: none; font: inherit; cursor: pointer; border-radius: 20px;
  animation: yr-glass-folder-float 5s ease-in-out infinite; }
.yr-glass-folder__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 10px; }
@keyframes yr-glass-folder-float { 50% { translate: 0 -5px; } }
.yr-glass-folder__shadow { position: absolute; left: 12%; right: 12%; bottom: -26px; height: 22px; border-radius: 50%;
  background: radial-gradient(closest-side, rgba(20,40,110,.35), transparent); filter: blur(4px); transition: transform 600ms cubic-bezier(.22,1,.36,1); }
.yr-glass-folder__back { position: absolute; inset: 14px 0 0; border-radius: 6px 18px 18px 18px;
  background: linear-gradient(165deg, #8cc4ff, #3f7bff 60%, #2c5ee8); box-shadow: inset 0 1px 0 rgba(255,255,255,.45); }
.yr-glass-folder__back::before { content: ""; position: absolute; left: 0; top: -14px; width: 92px; height: 22px; border-radius: 10px 12px 0 0;
  background: linear-gradient(180deg, #9ccdff, #8cc4ff); clip-path: polygon(0 0, 78% 0, 100% 100%, 0 100%); }
.yr-glass-folder__doc { position: absolute; left: 50%; bottom: 22px; width: 166px; height: 132px; margin-left: -83px; box-sizing: border-box; padding: 14px;
  border-radius: 10px; background: linear-gradient(180deg, #ffffff, #eef3ff); box-shadow: 0 8px 18px -10px rgba(10,30,90,.5);
  display: grid; align-content: start; gap: 7px; transform-origin: 50% 100%;
  transition: transform 700ms cubic-bezier(.34,1.56,.64,1); }
.yr-glass-folder__doc > i { display: block; height: 6px; border-radius: 3px; background: #d9e3f7; }
.yr-glass-folder__doc > i:first-child { width: 46%; height: 8px; background: #9db8ef; }
.yr-glass-folder__bars { display: flex; align-items: flex-end; gap: 6px; height: 34px; margin-top: 2px; }
.yr-glass-folder__bars i { flex: 1; height: auto; border-radius: 3px 3px 1px 1px; background: #8fb2ff; }
.yr-glass-folder__doc--a { transform: translate(-14px, 8px) rotate(-4deg); }
.yr-glass-folder__doc--b { transform: translate(12px, 4px) rotate(3deg); }
.yr-glass-folder__doc--c { transform: translateY(10px); }
.yr-glass-folder[data-open] .yr-glass-folder__doc--a { transform: translate(-36px, -34px) rotate(-11deg); transition-delay: 60ms; }
.yr-glass-folder[data-open] .yr-glass-folder__doc--b { transform: translate(36px, -38px) rotate(9deg); transition-delay: 120ms; }
.yr-glass-folder[data-open] .yr-glass-folder__doc--c { transform: translateY(-54px); }
.yr-glass-folder__pocket { position: absolute; left: -2px; right: -2px; bottom: 0; height: 66%; border-radius: 16px 16px 20px 20px; box-sizing: border-box;
  padding: 16px 18px; display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-start; text-align: left; color: white;
  background: linear-gradient(180deg, rgba(170,210,255,.5), rgba(70,125,255,.55));
  backdrop-filter: blur(14px) saturate(150%); border: 1px solid rgba(255,255,255,.55);
  box-shadow: inset 0 1px 0 rgba(255,255,255,.75), inset 0 -18px 30px -18px rgba(20,50,160,.45), 0 18px 34px -18px rgba(20,50,160,.6);
  transform-origin: 50% 100%; transform: perspective(700px) rotateX(0deg); transition: transform 700ms cubic-bezier(.34,1.56,.64,1); }
.yr-glass-folder__pocket::before { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
  background: linear-gradient(115deg, rgba(255,255,255,.45), transparent 38%); }
.yr-glass-folder[data-open] .yr-glass-folder__pocket { transform: perspective(700px) rotateX(-32deg); }
.yr-glass-folder[data-open] .yr-glass-folder__shadow { transform: scaleX(1.1); }
.yr-glass-folder__pocket b { position: relative; font-size: 15px; font-weight: 650; letter-spacing: -.01em; text-shadow: 0 1px 2px rgba(20,40,120,.35); }
.yr-glass-folder__pocket small { position: relative; font-size: 11.5px; opacity: .9; }
.yr-glass-folder[data-still] .yr-glass-folder__btn { animation: none; }
.yr-glass-folder[data-still] * { transition-duration: 0ms !important; }
`;

export type GlassFolderProps = {
  title?: string;
  meta?: string;
  /** Open by itself every few seconds while nobody is pointing at it */
  idle?: boolean;
  className?: string;
};

export function GlassFolder({ title = "Q4 Contracts", meta = "12 files · Fabrikam", idle = true, className }: GlassFolderProps) {
  useCss("glass-folder", CSS);
  const reduced = useReducedMotion();
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [tick, setTick] = useState(false);

  useEffect(() => {
    if (!idle || reduced || hover || pinned) { setTick(false); return; }
    const id = setInterval(() => setTick((v) => !v), 2400);
    return () => clearInterval(id);
  }, [idle, reduced, hover, pinned]);

  const open = hover || pinned || tick;

  return (
    <div className={cx("yr-glass-folder", className)} data-open={open ? "" : undefined} data-still={reduced ? "" : undefined}>
      <button type="button" className="yr-glass-folder__btn" aria-pressed={pinned} aria-label={`${title}, ${meta}. Keep folder open`}
        onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}
        onFocus={() => setHover(true)} onBlur={() => setHover(false)} onClick={() => setPinned((p) => !p)}>
        <span className="yr-glass-folder__shadow" aria-hidden="true" />
        <span className="yr-glass-folder__back" aria-hidden="true" />
        <span className="yr-glass-folder__doc yr-glass-folder__doc--a" aria-hidden="true"><i /><i /><i style={{ width: "80%" }} /><i style={{ width: "62%" }} /></span>
        <span className="yr-glass-folder__doc yr-glass-folder__doc--b" aria-hidden="true"><i /><i style={{ width: "88%" }} /><i /><i style={{ width: "54%" }} /></span>
        <span className="yr-glass-folder__doc yr-glass-folder__doc--c" aria-hidden="true">
          <i />
          <span className="yr-glass-folder__bars">{[40, 70, 52, 90, 64].map((h) => <i key={h} style={{ height: `${h}%` }} />)}</span>
          <i style={{ width: "70%" }} />
        </span>
        <span className="yr-glass-folder__pocket" aria-hidden="true"><b>{title}</b><small>{meta}</small></span>
      </button>
    </div>
  );
}

export function Demo() {
  return <GlassFolder />;
}
