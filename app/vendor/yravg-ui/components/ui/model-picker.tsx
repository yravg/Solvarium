// Model picker: the model menu of a chat. Pointing at a model fills its speed, quality and cost bars;
// the extended thinking switch unfolds an effort control with a token budget, and the tray rolls the first-token time and price.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-model-picker { position: relative; display: inline-block; color: var(--ink); font: 14px/1.45 var(--font); }
.yr-model-picker__trigger { display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 12px; border-radius: 11px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font: 500 13.5px var(--font); cursor: pointer; transition: background 160ms, transform 220ms cubic-bezier(.34,1.56,.64,1); }
.yr-model-picker__trigger:hover { background: color-mix(in srgb, var(--ink) 5%, var(--surface)); }
.yr-model-picker__trigger:active { transform: scale(.96); }
.yr-model-picker__trigger svg { width: 15px; height: 15px; color: var(--ink-faint); transition: transform 300ms cubic-bezier(.22,1,.36,1); }
.yr-model-picker__trigger[aria-expanded="true"] svg { transform: rotate(180deg); }
.yr-model-picker__tag { font-size: 11.5px; padding: 1px 7px; border-radius: 99px; color: var(--accent); background: color-mix(in srgb, var(--accent) 13%, transparent);
  animation: yr-model-picker-pop 360ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-model-picker__panel { position: absolute; top: calc(100% + 8px); left: 0; z-index: 10; width: min(480px, calc(100vw - 32px)); box-sizing: border-box; padding: 8px;
  border-radius: 16px; border: 1px solid var(--line-strong); background: var(--surface); box-shadow: 0 26px 50px -24px rgba(0,0,0,.55);
  transform-origin: top left; animation: yr-model-picker-open 280ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-model-picker__grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.yr-model-picker__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.yr-model-picker__opt { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; cursor: pointer; outline: none; transition: background 140ms; }
.yr-model-picker__opt[data-point] { background: color-mix(in srgb, var(--ink) 7%, transparent); }
.yr-model-picker__opt:focus-visible { box-shadow: inset 0 0 0 2px var(--accent); }
.yr-model-picker__opt span { flex: 1; }
.yr-model-picker__opt small { display: block; font-size: 11.5px; color: var(--ink-faint); }
.yr-model-picker__check { width: 16px; height: 16px; color: var(--accent); animation: yr-model-picker-pop 300ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-model-picker__detail { padding: 10px 12px; border-radius: 12px; background: color-mix(in srgb, var(--ink) 4%, transparent); display: grid; gap: 10px; align-content: start; }
.yr-model-picker__detail p { margin: 0; font-size: 12.5px; color: var(--ink-dim); min-height: 38px; }
.yr-model-picker__metric { display: grid; grid-template-columns: 54px 1fr; align-items: center; gap: 8px; font-size: 12px; color: var(--ink-dim); }
.yr-model-picker__track { height: 6px; border-radius: 99px; background: var(--track); overflow: hidden; }
.yr-model-picker__fill { height: 100%; border-radius: inherit; background: var(--c, var(--accent)); width: calc(var(--v) * 1%);
  transition: width 700ms cubic-bezier(.22,1,.36,1); transition-delay: calc(var(--i) * 70ms);
  animation: yr-model-picker-grow 800ms cubic-bezier(.22,1,.36,1) backwards; animation-delay: calc(120ms + var(--i) * 80ms); }
.yr-model-picker__think { margin-top: 8px; border-top: 1px solid var(--line); padding: 10px 10px 4px; }
.yr-model-picker__switch-row { display: flex; align-items: center; gap: 10px; width: 100%; border: 0; background: none; color: var(--ink); font: inherit; text-align: left; cursor: pointer; padding: 0; border-radius: 8px; }
.yr-model-picker__switch-row span { flex: 1; }
.yr-model-picker__switch-row small { display: block; font-size: 11.5px; color: var(--ink-faint); }
.yr-model-picker__switch { width: 34px; height: 20px; border-radius: 99px; background: var(--track); position: relative; flex: none; transition: background 220ms; }
.yr-model-picker__switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: white;
  box-shadow: 0 1px 3px rgba(0,0,0,.3); transition: transform 340ms cubic-bezier(.34,1.56,.64,1); }
[aria-checked="true"] > .yr-model-picker__switch { background: var(--accent); }
[aria-checked="true"] > .yr-model-picker__switch::after { transform: translateX(14px); }
.yr-model-picker__fold { display: grid; grid-template-rows: 0fr; opacity: 0; transition: grid-template-rows 420ms cubic-bezier(.22,1,.36,1), opacity 300ms; }
.yr-model-picker__fold[data-open] { grid-template-rows: 1fr; opacity: 1; }
.yr-model-picker__fold > div { overflow: hidden; }
.yr-model-picker__effort { padding-top: 12px; display: grid; gap: 8px; }
.yr-model-picker__seg { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); padding: 3px; border-radius: 10px; background: var(--track); }
.yr-model-picker__thumb { position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / 3); border-radius: 8px; background: var(--surface);
  box-shadow: 0 1px 3px rgba(0,0,0,.2); transform: translateX(calc(var(--at) * 100%)); transition: transform 380ms cubic-bezier(.34,1.56,.64,1); }
.yr-model-picker__seg button { position: relative; height: 28px; border: 0; background: none; color: var(--ink-dim); font: 500 12.5px var(--font); cursor: pointer; border-radius: 8px; }
.yr-model-picker__seg button[aria-checked="true"] { color: var(--ink); }
.yr-model-picker__budget { font-size: 12px; color: var(--ink-faint); }
.yr-model-picker__budget b { font: 600 12px var(--mono); color: var(--ink); font-variant-numeric: tabular-nums; }
.yr-model-picker__tray { margin-top: 8px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 10px 12px; border-radius: 12px;
  background: color-mix(in srgb, var(--accent) 8%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 18%, transparent); }
.yr-model-picker__stat { display: grid; gap: 1px; font-size: 11.5px; color: var(--ink-faint); }
.yr-model-picker__stat b { font: 600 17px var(--mono); color: var(--ink); font-variant-numeric: tabular-nums; letter-spacing: -.02em; }
.yr-model-picker button:focus-visible, .yr-model-picker__trigger:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@keyframes yr-model-picker-open { from { opacity: 0; transform: scale(.94) translateY(-6px); } }
@keyframes yr-model-picker-grow { from { width: 0; } }
@keyframes yr-model-picker-pop { from { opacity: 0; transform: scale(.5); } }
@media (max-width: 520px) { .yr-model-picker__grid { grid-template-columns: 1fr; } }
.yr-model-picker[data-still] * , .yr-model-picker[data-still] *::after { animation: none !important; transition: none !important; }
`;

/** speed, quality and cost are 0 to 100; firstToken in seconds; price in dollars per million tokens */
export type ModelInfo = { id: string; name: string; note: string; blurb: string; speed: number; quality: number; cost: number; firstToken: number; price: number };
export type Effort = "low" | "medium" | "high";
export type ModelChoice = { model: string; thinking: boolean; effort: Effort };

export type ModelPickerProps = {
  models: ModelInfo[];
  value: ModelChoice;
  onChange: (v: ModelChoice) => void;
  defaultOpen?: boolean;
};

const EFFORTS: Effort[] = ["low", "medium", "high"];
const BUDGET: Record<Effort, number> = { low: 4000, medium: 16000, high: 64000 };
// Extra wait before the first visible token while the model thinks.
const THINK_S: Record<Effort, number> = { low: 1.5, medium: 4, high: 11 };
// A typical reply is about 900 tokens, plus roughly 60 percent of the thinking budget.
const replyPrice = (m: ModelInfo, v: ModelChoice) => (m.price * (900 + (v.thinking ? BUDGET[v.effort] * 0.6 : 0))) / 1e6;

// A number that rolls toward its target.
function useRolling(target: number, reduced: boolean) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reduced) { setV(target); from.current = target; return; }
    const start = from.current, t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 600), e = 1 - Math.pow(1 - k, 3);
      from.current = start + (target - start) * e;
      setV(from.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, reduced]);
  return v;
}

export function ModelPicker({ models, value, onChange, defaultOpen = false }: ModelPickerProps) {
  useCss("model-picker", CSS);
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(defaultOpen);
  const [point, setPoint] = useState(models.findIndex((m) => m.id === value.model));
  const [touched, setTouched] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const current = models.find((m) => m.id === value.model)!;
  const shown = models[point] ?? current;
  const budget = useRolling(value.thinking ? BUDGET[value.effort] : 0, reduced);
  const first = useRolling(shown.firstToken + (value.thinking ? THINK_S[value.effort] : 0), reduced);
  const price = useRolling(replyPrice(shown, value), reduced);

  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", out);
    return () => document.removeEventListener("pointerdown", out);
  }, [open]);

  // Left alone, the open menu glides through the models so the bars keep moving.
  useEffect(() => {
    if (!open || touched || reduced) return;
    const t = setInterval(() => setPoint((p) => (p + 1) % models.length), 2000);
    return () => clearInterval(t);
  }, [open, touched, reduced, models.length]);

  const close = () => { setOpen(false); trigger.current?.focus(); };
  const pick = (m: ModelInfo) => { onChange({ ...value, model: m.id }); close(); };
  const focusOpt = (i: number) => { setPoint(i); list.current?.querySelectorAll<HTMLElement>("[role=option]")[i]?.focus(); };
  const keys = (e: React.KeyboardEvent) => {
    setTouched(true);
    if (e.key === "Escape") { e.stopPropagation(); close(); }
    if (!(e.target as HTMLElement).matches("[role=option]")) return;
    if (e.key === "ArrowDown") { e.preventDefault(); focusOpt((point + 1) % models.length); }
    if (e.key === "ArrowUp") { e.preventDefault(); focusOpt((point - 1 + models.length) % models.length); }
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(models[point]); }
  };
  const openMenu = () => {
    setOpen(!open);
    const i = models.findIndex((m) => m.id === value.model);
    setPoint(i);
    if (!open) requestAnimationFrame(() => focusOpt(i));
  };

  const metrics: [string, number, string][] = [["Speed", shown.speed, "var(--ok)"], ["Quality", shown.quality, "var(--accent)"], ["Cost", shown.cost, "var(--warn)"]];

  return (
    <div ref={root} className="yr-model-picker" data-still={reduced ? "" : undefined} onKeyDown={keys} onPointerDown={() => setTouched(true)}>
      <button ref={trigger} className="yr-model-picker__trigger" aria-haspopup="dialog" aria-expanded={open} onClick={openMenu}>
        {current.name}
        {value.thinking && <span className="yr-model-picker__tag" key={value.effort}>Thinking · {value.effort}</span>}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <div className="yr-model-picker__panel" role="dialog" aria-label="Choose a model">
          <div className="yr-model-picker__grid">
            <ul ref={list} className="yr-model-picker__list" role="listbox" aria-label="Models" onPointerLeave={() => touched && setPoint(models.indexOf(current))}>
              {models.map((m, i) => (
                <li key={m.id} role="option" aria-selected={m.id === value.model} tabIndex={i === point ? 0 : -1}
                  className="yr-model-picker__opt" data-point={i === point ? "" : undefined}
                  onPointerEnter={() => { setTouched(true); setPoint(i); }} onFocus={() => setPoint(i)} onClick={() => pick(m)}>
                  <span>{m.name}<small>{m.note}</small></span>
                  {m.id === value.model && <svg className="yr-model-picker__check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>}
                </li>
              ))}
            </ul>
            <div className="yr-model-picker__detail" aria-live="polite">
              <strong>{shown.name}</strong>
              <p>{shown.blurb}</p>
              {metrics.map(([label, v, c], i) => (
                <div key={label} className="yr-model-picker__metric">
                  {label}
                  <div className="yr-model-picker__track" role="meter" aria-label={label} aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
                    <div className="yr-model-picker__fill" style={{ "--v": v, "--c": c, "--i": i } as React.CSSProperties} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="yr-model-picker__think">
            <button className="yr-model-picker__switch-row" role="switch" aria-checked={value.thinking} onClick={() => onChange({ ...value, thinking: !value.thinking })}>
              <span>Extended thinking<small>Reasons step by step before answering</small></span>
              <i className="yr-model-picker__switch" aria-hidden="true" />
            </button>
            <div className="yr-model-picker__fold" data-open={value.thinking ? "" : undefined} aria-hidden={!value.thinking}>
              <div>
                <div className="yr-model-picker__effort">
                  <div className="yr-model-picker__seg" role="radiogroup" aria-label="Thinking effort" style={{ "--at": EFFORTS.indexOf(value.effort) } as React.CSSProperties}>
                    <span className="yr-model-picker__thumb" aria-hidden="true" />
                    {EFFORTS.map((e) => (
                      <button key={e} role="radio" aria-checked={value.effort === e} tabIndex={value.thinking ? 0 : -1} onClick={() => onChange({ ...value, effort: e })}>
                        {e[0].toUpperCase() + e.slice(1)}
                      </button>
                    ))}
                  </div>
                  <div className="yr-model-picker__budget">Budget up to <b>{Math.round(budget).toLocaleString("en-US")}</b> thinking tokens</div>
                </div>
              </div>
            </div>
          </div>
          <div className="yr-model-picker__tray" role="group" aria-label={`${shown.name}: first token in about ${(shown.firstToken + (value.thinking ? THINK_S[value.effort] : 0)).toFixed(1)} seconds, about $${replyPrice(shown, value).toFixed(3)} per reply`}>
            <div className="yr-model-picker__stat" aria-hidden="true"><b>{first.toFixed(1)} s</b>first token</div>
            <div className="yr-model-picker__stat" aria-hidden="true"><b>${price < 1 ? price.toFixed(3) : price.toFixed(2)}</b>per reply · ${shown.price} / M tokens</div>
          </div>
        </div>
      )}
    </div>
  );
}

const MODELS: ModelInfo[] = [
  { id: "mini", name: "Atlas Mini", note: "Quick lookups", blurb: "Instant answers for short questions and simple rewrites.", speed: 96, quality: 52, cost: 8, firstToken: 0.3, price: 0.4 },
  { id: "swift", name: "Atlas Swift", note: "Fast everyday help", blurb: "Snappy drafting and summaries with solid accuracy.", speed: 84, quality: 70, cost: 24, firstToken: 0.5, price: 1.2 },
  { id: "core", name: "Atlas Core", note: "Balanced default", blurb: "The right pick for most work, from analysis to code review.", speed: 62, quality: 86, cost: 48, firstToken: 0.9, price: 6 },
  { id: "deep", name: "Atlas Deep", note: "Hardest problems", blurb: "Slow and careful. Best for research, proofs and long plans.", speed: 30, quality: 97, cost: 88, firstToken: 2.2, price: 30 },
];

export function Demo() {
  const reduced = useReducedMotion();
  const [v, setV] = useState<ModelChoice>({ model: "core", thinking: true, effort: "medium" });
  const [touched, setTouched] = useState(false);
  // Left alone, the demo also steps the thinking effort (off, low, medium, high) so the fold and the tray keep moving.
  useEffect(() => {
    if (touched || reduced) return;
    const t = setInterval(() => setV((c) => (!c.thinking ? { ...c, thinking: true, effort: "low" }
      : c.effort === "high" ? { ...c, thinking: false } : { ...c, effort: EFFORTS[EFFORTS.indexOf(c.effort) + 1] })), 3100);
    return () => clearInterval(t);
  }, [touched, reduced]);
  return (
    <div style={{ minHeight: 500 }} onPointerDownCapture={() => setTouched(true)} onKeyDownCapture={() => setTouched(true)}>
      <ModelPicker models={MODELS} value={v} onChange={setV} defaultOpen />
    </div>
  );
}
