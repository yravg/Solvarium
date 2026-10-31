// World map: stylised continents with one highlighted, a pastel band drawn along its coastline, switchable between all six.
import { useEffect, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-world-map { position: relative; width: 100%; max-width: 480px; aspect-ratio: 4 / 3; overflow: hidden; border-radius: 22px; box-sizing: border-box;
  border: 1px solid var(--line); background: var(--canvas); font-family: var(--font); color: var(--ink);
  display: grid; grid-template-rows: auto 1fr auto; gap: 6px; padding: 14px 14px 12px; }
.yr-world-map__head { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding: 0 4px; }
.yr-world-map__name { font-weight: 600; font-size: 15px; letter-spacing: -.01em; }
.yr-world-map__name, .yr-world-map__facts { animation: yr-world-map-in 500ms cubic-bezier(.22,1,.36,1); }
.yr-world-map__facts { font: 11px var(--mono); color: var(--ink-dim); white-space: nowrap; }
@keyframes yr-world-map-in { from { opacity: 0; transform: translateY(4px); } }
.yr-world-map__svg { width: 100%; height: 100%; min-height: 0; }
.yr-world-map__land { fill: color-mix(in srgb, var(--ink) 11%, transparent); stroke: color-mix(in srgb, var(--ink) 16%, transparent); stroke-width: .8;
  transition: fill 600ms cubic-bezier(.22,1,.36,1), stroke 600ms; }
.yr-world-map__land[data-on] { fill: color-mix(in srgb, var(--accent) 58%, var(--surface)); stroke: color-mix(in srgb, var(--accent) 80%, var(--ink)); }
.yr-world-map__band { fill: none; stroke: url(#yr-world-map-pastel); stroke-width: 11; stroke-linejoin: round; opacity: .8;
  stroke-dasharray: 1; animation: yr-world-map-draw 1400ms cubic-bezier(.22,1,.36,1) both; }
@keyframes yr-world-map-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
.yr-world-map__pin { fill: var(--surface); stroke: var(--accent); stroke-width: 2.4; }
.yr-world-map__ping { fill: none; stroke: var(--accent); stroke-width: 1.5; transform-box: fill-box; transform-origin: center;
  animation: yr-world-map-ping 2s cubic-bezier(.22,1,.36,1) infinite; }
@keyframes yr-world-map-ping { from { transform: scale(1); opacity: .9; } to { transform: scale(3.4); opacity: 0; } }
.yr-world-map[data-still] .yr-world-map__band, .yr-world-map[data-still] .yr-world-map__name, .yr-world-map[data-still] .yr-world-map__facts { animation: none; }
.yr-world-map[data-still] .yr-world-map__ping { display: none; }
.yr-world-map[data-still] .yr-world-map__land { transition: none; }
.yr-world-map__tabs { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px; padding: 3px; border-radius: 12px; border: 1px solid var(--line); background: var(--surface); }
.yr-world-map__tab { border: 0; background: none; color: var(--ink-dim); font: 500 11.5px var(--font); padding: 5px 9px; border-radius: 9px; cursor: pointer; transition: background 200ms, color 200ms; }
.yr-world-map__tab:hover { color: var(--ink); }
.yr-world-map__tab[aria-selected="true"] { background: color-mix(in srgb, var(--accent) 14%, transparent); color: var(--ink); }
.yr-world-map__tab:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
`;

// Hand-drawn outlines on a 480 x 250 grid, smoothed into curves at render time. Each continent may have several islands.
const CONTINENTS = [
  { id: "north-america", label: "N. America", name: "North America", facts: "23 countries · 24.7M km²", shapes: [
    "30,52 58,36 96,30 140,26 176,30 196,44 186,58 170,62 160,76 150,92 136,100 126,114 120,128 110,140 104,134 96,120 84,112 72,100 62,84 48,72",
    "184,16 214,10 232,18 226,34 206,44 192,34"] },
  { id: "south-america", label: "S. America", name: "South America", facts: "12 countries · 17.8M km²", shapes: [
    "122,150 140,144 160,150 178,164 182,178 172,196 158,214 148,232 140,240 136,222 132,200 126,180 118,164"] },
  { id: "europe", label: "Europe", name: "Europe", facts: "44 countries · 10.2M km²", shapes: [
    "226,52 238,40 252,30 266,28 276,36 288,44 284,56 272,62 264,72 250,76 240,70 230,66",
    "212,48 220,40 226,48 220,58"] },
  { id: "africa", label: "Africa", name: "Africa", facts: "54 countries · 30.4M km²", shapes: [
    "226,86 246,78 268,80 284,88 296,102 306,112 298,128 290,148 278,170 266,184 256,180 250,160 246,138 234,124 222,110 218,96",
    "306,150 312,146 314,162 308,168"] },
  { id: "asia", label: "Asia", name: "Asia", facts: "48 countries · 44.6M km²", shapes: [
    "292,40 318,26 360,20 410,24 446,34 462,48 452,60 436,66 430,82 416,96 398,104 386,116 372,108 360,118 346,112 334,100 316,98 300,94 292,82 296,66 288,54",
    "448,66 456,62 460,74 452,86 446,80",
    "372,134 390,130 404,138 396,146 378,144"] },
  { id: "oceania", label: "Oceania", name: "Oceania", facts: "14 countries · 8.5M km²", shapes: [
    "378,170 400,160 424,162 442,176 446,194 432,210 408,212 390,204 376,192 372,180",
    "456,206 462,200 466,214 458,222"] },
].map((c) => ({ ...c, pts: c.shapes.map((s) => s.split(" ").map((p) => p.split(",").map(Number))) }));

// Closed Catmull-Rom spline through the points, written as cubic Bezier segments.
function smooth(pts: number[][]) {
  const n = pts.length;
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < n; i++) {
    const [a, b, c, e] = [pts[(i - 1 + n) % n], pts[i], pts[(i + 1) % n], pts[(i + 2) % n]];
    d += `C${b[0] + (c[0] - a[0]) / 6} ${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6} ${c[1] - (e[1] - b[1]) / 6} ${c[0]} ${c[1]}`;
  }
  return d + "Z";
}

const PATHS = CONTINENTS.map((c) => c.pts.map(smooth));
const PINS = CONTINENTS.map((c) => {
  const main = c.pts[0];
  return main.reduce((s, p) => [s[0] + p[0] / main.length, s[1] + p[1] / main.length], [0, 0]);
});

export type ContinentId = (typeof CONTINENTS)[number]["id"];

export type WorldMapProps = {
  /** Highlighted continent; leave empty to let the map cycle on its own */
  value?: ContinentId;
  onChange?: (id: ContinentId) => void;
  className?: string;
};

export function WorldMap({ value, onChange, className }: WorldMapProps) {
  useCss("world-map", CSS);
  const reduced = useReducedMotion();
  const [own, setOwn] = useState(0);
  const [auto, setAuto] = useState(value === undefined);
  const active = value !== undefined ? Math.max(0, CONTINENTS.findIndex((c) => c.id === value)) : own;

  useEffect(() => {
    if (!auto || reduced) return;
    const id = setInterval(() => setOwn((i) => (i + 1) % CONTINENTS.length), 3600);
    return () => clearInterval(id);
  }, [auto, reduced]);

  const pick = (i: number) => { setAuto(false); setOwn(i); onChange?.(CONTINENTS[i].id); };
  const onKey = (e: React.KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: active + 1, ArrowLeft: active - 1, Home: 0, End: CONTINENTS.length - 1 };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const next = (keys[e.key] + CONTINENTS.length) % CONTINENTS.length;
    pick(next);
    (e.currentTarget.children[next] as HTMLElement).focus();
  };

  const c = CONTINENTS[active];
  const [px, py] = PINS[active];

  return (
    <div className={cx("yr-world-map", className)} data-still={reduced ? "" : undefined}>
      <div className="yr-world-map__head" aria-live="polite">
        <span key={c.id + "n"} className="yr-world-map__name">{c.name}</span>
        <span key={c.id + "f"} className="yr-world-map__facts">{c.facts}</span>
      </div>
      <svg className="yr-world-map__svg" viewBox="0 0 480 250" role="img" aria-label={`World map with ${c.name} highlighted`}>
        <defs>
          <linearGradient id="yr-world-map-pastel" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f9b4d8" />
            <stop offset=".5" stopColor="#b4bcff" />
            <stop offset="1" stopColor="#9eead8" />
          </linearGradient>
          <pattern id="yr-world-map-dots" width="10" height="10" patternUnits="userSpaceOnUse">
            <circle cx="5" cy="5" r=".9" fill="var(--ink-faint)" opacity=".35" />
          </pattern>
        </defs>
        <rect width="480" height="250" fill="url(#yr-world-map-dots)" />
        {/* Band sits under the land fill, so only its outer half shows along the coast. */}
        {PATHS[active].map((d, j) => <path key={`${c.id}-band-${j}`} className="yr-world-map__band" d={d} pathLength={1} />)}
        {PATHS.map((ds, i) => ds.map((d, j) => <path key={`${i}-${j}`} className="yr-world-map__land" data-on={i === active ? "" : undefined} d={d} />))}
        <circle key={c.id} className="yr-world-map__ping" cx={px} cy={py} r="4" />
        <circle className="yr-world-map__pin" cx={px} cy={py} r="4" />
      </svg>
      <div className="yr-world-map__tabs" role="tablist" aria-label="Highlighted continent" onKeyDown={onKey}>
        {CONTINENTS.map((k, i) => (
          <button key={k.id} type="button" role="tab" aria-selected={i === active} tabIndex={i === active ? 0 : -1}
            className="yr-world-map__tab" onClick={() => pick(i)}>{k.label}</button>
        ))}
      </div>
    </div>
  );
}

export function Demo() {
  return <WorldMap />;
}
