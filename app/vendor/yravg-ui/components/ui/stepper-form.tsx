// Stepper form: a multi-step setup flow whose steps fill as fields are completed and check off, slide between each other, morph the card height, validate inline and end in a success state.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-stepper-form { width: 100%; max-width: 480px; font-family: var(--font); color: var(--ink); border: 1px solid var(--line); border-radius: 18px; background: var(--surface);
  box-shadow: 0 24px 50px -30px rgba(0,0,0,.5); overflow: hidden; }
.yr-stepper-form__steps { display: flex; list-style: none; margin: 0; padding: 18px 22px 0; }
.yr-stepper-form__step { flex: 1; display: grid; justify-items: center; gap: 6px; position: relative; font-size: 12px; color: var(--ink-faint); transition: color 300ms ease; }
.yr-stepper-form__step[data-state="current"], .yr-stepper-form__step[data-state="done"] { color: var(--ink); }
.yr-stepper-form__step + .yr-stepper-form__step::before { content: ""; position: absolute; top: 13px; right: calc(50% + 18px); width: calc(100% - 36px); height: 2px; background: var(--track); border-radius: 2px; }
.yr-stepper-form__step + .yr-stepper-form__step::after { content: ""; position: absolute; top: 13px; right: calc(50% + 18px); width: calc(100% - 36px); height: 2px; background: var(--accent);
  border-radius: 2px; transform: scaleX(0); transform-origin: left; transition: transform 520ms cubic-bezier(.22,1,.36,1); }
.yr-stepper-form__step[data-reached]::after { transform: none; }
.yr-stepper-form__dot { position: relative; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 99px; border: 2px solid var(--line-strong); background: var(--surface);
  font-size: 12px; font-weight: 600; transition: border-color 300ms ease, background 300ms ease, color 300ms ease, box-shadow 300ms ease; }
.yr-stepper-form__step[data-state="current"] .yr-stepper-form__dot { border-color: var(--accent); color: var(--accent); box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 16%, transparent); }
.yr-stepper-form__step[data-state="done"] .yr-stepper-form__dot { border-color: var(--accent); background: var(--accent); color: var(--on-accent, #fff); }
.yr-stepper-form__ring { position: absolute; inset: -2px; width: 28px; height: 28px; transform: rotate(-90deg); pointer-events: none; }
.yr-stepper-form__ring circle { fill: none; stroke: var(--accent); stroke-width: 2; stroke-dasharray: 82; stroke-dashoffset: calc(82 * (1 - var(--p, 0))); transition: stroke-dashoffset 420ms cubic-bezier(.22,1,.36,1); }
.yr-stepper-form__dot path { stroke-dasharray: 14; stroke-dashoffset: 14; animation: yr-stepper-form-draw 420ms 120ms cubic-bezier(.22,1,.36,1) forwards; }
.yr-stepper-form__morph { transition: height 460ms cubic-bezier(.22,1,.36,1); overflow: hidden; }
.yr-stepper-form__pane { padding: 22px; }
.yr-stepper-form__pane[data-dir="1"] { animation: yr-stepper-form-next 460ms cubic-bezier(.22,1,.36,1); }
.yr-stepper-form__pane[data-dir="-1"] { animation: yr-stepper-form-prev 460ms cubic-bezier(.22,1,.36,1); }
.yr-stepper-form__h { margin: 0 0 4px; font-size: 18px; font-weight: 650; }
.yr-stepper-form__sub { margin: 0 0 18px; font-size: 13px; color: var(--ink-dim); }
.yr-stepper-form__field { display: grid; gap: 6px; margin-bottom: 14px; }
.yr-stepper-form__field label { font-size: 13px; font-weight: 600; }
.yr-stepper-form__input { width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--canvas); color: var(--ink);
  font: inherit; font-size: 14px; outline: 0; transition: border-color 160ms ease, box-shadow 200ms ease; }
.yr-stepper-form__input:focus { border-color: var(--accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 16%, transparent); }
.yr-stepper-form__input[aria-invalid="true"] { border-color: var(--danger); animation: yr-stepper-form-shake 360ms cubic-bezier(.36,.07,.19,.97); }
.yr-stepper-form__affix { display: flex; align-items: center; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--canvas); overflow: hidden; }
.yr-stepper-form__affix:focus-within { border-color: var(--accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 16%, transparent); }
.yr-stepper-form__affix span { padding: 0 0 0 12px; font-size: 14px; color: var(--ink-faint); }
.yr-stepper-form__affix .yr-stepper-form__input { border: 0; box-shadow: none; padding-left: 2px; }
.yr-stepper-form__err { font-size: 12px; color: var(--danger); animation: yr-stepper-form-drop 260ms cubic-bezier(.22,1,.36,1); }
.yr-stepper-form__ok { font-size: 12px; color: var(--ok); }
.yr-stepper-form__choices { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; border: 0; margin: 0 0 14px; padding: 0; }
.yr-stepper-form__choices legend { font-size: 13px; font-weight: 600; margin-bottom: 6px; padding: 0; }
.yr-stepper-form__choice { position: relative; display: grid; gap: 2px; padding: 12px; border: 1px solid var(--line-strong); border-radius: 12px; cursor: pointer; font-size: 14px; font-weight: 600;
  transition: border-color 160ms ease, background 160ms ease, transform 240ms cubic-bezier(.34,1.56,.64,1); }
.yr-stepper-form__choice small { font-weight: 400; font-size: 12px; color: var(--ink-faint); }
.yr-stepper-form__choice:hover { transform: translateY(-2px); }
.yr-stepper-form__choice:has(input:checked) { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 9%, transparent); }
.yr-stepper-form__choice:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-stepper-form__choice input { position: absolute; opacity: 0; pointer-events: none; }
.yr-stepper-form__review { display: grid; gap: 1px; margin: 0 0 6px; border-radius: 12px; overflow: hidden; border: 1px solid var(--line); }
.yr-stepper-form__review div { display: flex; justify-content: space-between; gap: 12px; padding: 10px 12px; font-size: 13px; background: color-mix(in srgb, var(--ink) 3%, transparent);
  animation: yr-stepper-form-drop 380ms cubic-bezier(.22,1,.36,1) both; animation-delay: calc(var(--i) * 60ms); }
.yr-stepper-form__review dt { color: var(--ink-dim); } .yr-stepper-form__review dd { margin: 0; font-weight: 600; }
.yr-stepper-form__bar { display: flex; justify-content: space-between; gap: 8px; padding: 14px 22px; border-top: 1px solid var(--line); }
.yr-stepper-form__btn { padding: 9px 16px; border-radius: 10px; border: 1px solid var(--line-strong); background: transparent; color: var(--ink); font: inherit; font-size: 14px; cursor: pointer;
  transition: transform 160ms ease, opacity 160ms ease, background 160ms ease; }
.yr-stepper-form__btn:active { transform: scale(.96); }
.yr-stepper-form__btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-stepper-form__btn:disabled { opacity: 0; pointer-events: none; }
.yr-stepper-form__btn--primary { border-color: var(--accent); background: var(--accent); color: var(--on-accent, #fff); font-weight: 600; }
.yr-stepper-form__success { display: grid; justify-items: center; gap: 8px; padding: 34px 22px 30px; text-align: center; }
.yr-stepper-form__badge { display: grid; place-items: center; width: 60px; height: 60px; border-radius: 99px; background: color-mix(in srgb, var(--ok) 16%, transparent); color: var(--ok);
  animation: yr-stepper-form-pop 560ms cubic-bezier(.34,1.56,.64,1); }
.yr-stepper-form--reduced * { animation: none !important; transition: none !important; }
.yr-stepper-form--reduced .yr-stepper-form__ring { position: absolute; inset: -2px; width: 28px; height: 28px; transform: rotate(-90deg); pointer-events: none; }
.yr-stepper-form__ring circle { fill: none; stroke: var(--accent); stroke-width: 2; stroke-dasharray: 82; stroke-dashoffset: calc(82 * (1 - var(--p, 0))); transition: stroke-dashoffset 420ms cubic-bezier(.22,1,.36,1); }
.yr-stepper-form__dot path { stroke-dashoffset: 0; }
@keyframes yr-stepper-form-next { from { opacity: 0; transform: translateX(40px); } }
@keyframes yr-stepper-form-prev { from { opacity: 0; transform: translateX(-40px); } }
@keyframes yr-stepper-form-shake { 20%, 60% { transform: translateX(-4px); } 40%, 80% { transform: translateX(4px); } }
@keyframes yr-stepper-form-drop { from { opacity: 0; transform: translateY(-4px); } }
@keyframes yr-stepper-form-draw { to { stroke-dashoffset: 0; } }
@keyframes yr-stepper-form-pop { from { transform: scale(.3); opacity: 0; } }
@media (max-width: 420px) { .yr-stepper-form__choices { grid-template-columns: 1fr; } .yr-stepper-form__step span:last-child { display: none; } }
`;

export type Step = {
  title: string;
  /** Short name in the step rail */
  short: string;
  hint?: string;
  render: () => ReactNode;
  /** 0 to 1: how much of this step is filled in; drawn as a ring round the current step's dot */
  progress?: () => number;
  /** Field errors for this step; an empty object lets the user continue */
  validate?: () => Record<string, string>;
};

export type StepperFormProps = {
  steps: Step[];
  onFinish: () => void;
  /** Shown after the last step is submitted */
  done: ReactNode;
  /** Receives the current errors so fields can show them */
  onErrors: (errors: Record<string, string>) => void;
};

/** Smoothly animates its height to fit whatever it holds. */
function Morph({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [h, setH] = useState<number>();
  useLayoutEffect(() => {
    const el = inner.current!;
    const ro = new ResizeObserver(() => setH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return <div className="yr-stepper-form__morph" style={{ height: h }}><div ref={inner}>{children}</div></div>;
}

export function StepperForm({ steps, onFinish, done, onErrors }: StepperFormProps) {
  useCss("stepper-form", CSS);
  const reduced = useReducedMotion();
  const [at, setAt] = useState(0);
  const [dir, setDir] = useState(0);
  const [finished, setFinished] = useState(false);
  const pane = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const moved = useRef(false);
  // only move focus when the user is working inside the form, never steal it from the page
  const inForm = () => !!form.current?.contains(document.activeElement);

  // after a step change, move focus into the new step so keyboard users keep their place
  useEffect(() => { if (moved.current) pane.current?.querySelector<HTMLElement>("input, button")?.focus(); }, [at, finished]);

  const go = (n: number) => { moved.current = inForm(); setDir(Math.sign(n - at)); setAt(n); onErrors({}); };
  const next = () => {
    const errs = steps[at].validate?.() ?? {};
    onErrors(errs);
    if (Object.keys(errs).length) {
      if (inForm()) requestAnimationFrame(() => pane.current?.querySelector<HTMLElement>(`[aria-invalid="true"]`)?.focus());
      return;
    }
    if (at === steps.length - 1) { moved.current = inForm(); setFinished(true); onFinish(); } else go(at + 1);
  };

  return (
    <form ref={form} className={cx("yr-stepper-form", reduced && "yr-stepper-form--reduced")} noValidate onSubmit={(e) => { e.preventDefault(); next(); }}>
      <ol className="yr-stepper-form__steps">
        {steps.map((s, i) => {
          const state = finished || i < at ? "done" : i === at ? "current" : "todo";
          return (
            <li key={s.short} className="yr-stepper-form__step" data-state={state} data-reached={i <= at || finished ? "" : undefined} aria-current={state === "current" ? "step" : undefined}>
              <span className="yr-stepper-form__dot" style={{ ["--p" as string]: state === "current" ? s.progress?.() ?? 0 : 0 }}>
                {state === "current" && s.progress && <svg className="yr-stepper-form__ring" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="13" /></svg>}
                {state === "done"
                  ? <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 7.5l2.6 2.6L11 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  : i + 1}
              </span>
              <span>{s.short}<span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{state === "done" ? ", done" : ""}</span></span>
            </li>
          );
        })}
      </ol>
      <Morph>
        <div ref={pane}>
          {finished ? (
            <div className="yr-stepper-form__success" tabIndex={-1}>{done}</div>
          ) : (
            <div key={at} className="yr-stepper-form__pane" data-dir={dir || undefined}>
              <h3 className="yr-stepper-form__h">{steps[at].title}</h3>
              {steps[at].hint && <p className="yr-stepper-form__sub">{steps[at].hint}</p>}
              {steps[at].render()}
            </div>
          )}
        </div>
      </Morph>
      {!finished && (
        <div className="yr-stepper-form__bar">
          <button type="button" className="yr-stepper-form__btn" disabled={at === 0} onClick={() => go(at - 1)}>Back</button>
          <button type="submit" className="yr-stepper-form__btn yr-stepper-form__btn--primary">{at === steps.length - 1 ? "Create workspace" : "Continue"}</button>
        </div>
      )}
    </form>
  );
}

function Field({ label, error, children, ok }: { label: string; error?: string; ok?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="yr-stepper-form__field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {error ? <span className="yr-stepper-form__err" id={`${id}-e`} role="alert">{error}</span> : ok ? <span className="yr-stepper-form__ok">{ok}</span> : null}
    </div>
  );
}

const EMPTY = { name: "", email: "", workspace: "", slug: "", size: "2-10" };
type Data = typeof EMPTY;
const CHECKS: Partial<Record<keyof Data, [(d: Data) => boolean, string]>> = {
  name: [(d) => d.name.trim().length >= 2, "Enter your full name"],
  email: [(d) => /^\S+@\S+\.\S+$/.test(d.email), "Enter a valid email address"],
  workspace: [(d) => d.workspace.trim().length >= 2, "Give the workspace a name"],
  slug: [(d) => /^[a-z0-9-]{3,24}$/.test(d.slug), "Use 3 to 24 lowercase letters, digits or dashes"],
};
const check = (d: Data, keys: (keyof Data)[]) =>
  Object.fromEntries(keys.filter((k) => !CHECKS[k]![0](d)).map((k) => [k, CHECKS[k]![1]])) as Record<string, string>;

export function Demo() {
  const reduced = useReducedMotion();
  const [data, setData] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [run, setRun] = useState(0);
  const [auto, setAuto] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const update = (k: keyof Data, v: string) => {
    setData((d) => ({ ...d, [k]: v, ...(k === "workspace" && d.slug === slugify(d.workspace) ? { slug: slugify(v) } : {}) }));
    setErrors((e) => { if (!e[k]) return e; const { [k]: _, ...rest } = e; return rest; });
  };
  const input = (k: keyof Data, props: React.InputHTMLAttributes<HTMLInputElement>) => (id: string) => (
    <input id={id} className="yr-stepper-form__input" value={data[k]} onChange={(e) => update(k, e.target.value)} aria-invalid={!!errors[k]} aria-describedby={errors[k] ? `${id}-e` : undefined}
      onBlur={() => { if (data[k]) setErrors((e) => ({ ...e, ...check(data, [k]) })); }} {...props} />
  );
  const slugOk = CHECKS.slug![0](data);
  const filled = (keys: (keyof Data)[]) => keys.filter((k) => CHECKS[k]![0](data)).length / keys.length;

  // self-running walkthrough so the preview shows the flow; any pointer or key press hands control to the user
  useEffect(() => {
    if (reduced || !auto) return;
    let alive = true;
    const wait = (ms: number) => new Promise<void>((ok, stop) => setTimeout(() => (alive ? ok() : stop()), ms));
    const type = async (k: keyof Data, text: string) => {
      for (const ch of text) {
        setData((d) => { const v = d[k] + ch; return { ...d, [k]: v, ...(k === "workspace" ? { slug: slugify(v) } : {}) }; });
        setErrors((e) => (e[k] ? {} : e));
        await wait(55);
      }
    };
    const submit = () => box.current?.querySelector("form")?.requestSubmit();
    (async () => {
      for (;;) {
        await wait(900); await type("name", "Mara Lindqvist"); await wait(250);
        await type("email", "mara@northwind"); await wait(300); submit(); await wait(1300);
        await type("email", ".com"); await wait(400); submit(); await wait(1000);
        await type("workspace", "Northwind Design"); await wait(500); submit(); await wait(1000);
        setData((d) => ({ ...d, size: "11-50" })); await wait(900); submit(); await wait(1600);
        submit(); await wait(3200);
        setData(EMPTY); setErrors({}); setRun((r) => r + 1);
      }
    })().catch(() => {});
    return () => { alive = false; };
  }, [reduced, auto]);

  const steps: Step[] = [
    { short: "Profile", title: "Tell us about you", hint: "We use this for invites and receipts.",
      progress: () => filled(["name", "email"]), validate: () => check(data, ["name", "email"]),
      render: () => <>
        <Field label="Full name" error={errors.name}>{input("name", { autoComplete: "name", placeholder: "Mara Lindqvist" })}</Field>
        <Field label="Work email" error={errors.email}>{input("email", { type: "email", autoComplete: "email", placeholder: "mara@northwind.com" })}</Field>
      </> },
    { short: "Workspace", title: "Name your workspace", hint: "You can rename it later in settings.",
      progress: () => filled(["workspace", "slug"]), validate: () => check(data, ["workspace", "slug"]),
      render: () => <>
        <Field label="Workspace name" error={errors.workspace}>{input("workspace", { placeholder: "Northwind Design" })}</Field>
        <Field label="Address" error={errors.slug} ok={slugOk ? "Address is available" : undefined}>{(id) => (
          <div className="yr-stepper-form__affix"><span>app.example.com/</span>{input("slug", { placeholder: "northwind" })(id)}</div>
        )}</Field>
      </> },
    { short: "Team", title: "How big is your team", hint: "We tune defaults to fit.", progress: () => 1,
      render: () => (
        <fieldset className="yr-stepper-form__choices">
          <legend>Team size</legend>
          {[["Just me", "1"], ["Small", "2-10"], ["Growing", "11-50"]].map(([label, v]) => (
            <label key={v} className="yr-stepper-form__choice">
              <input type="radio" name="size" value={v} checked={data.size === v} onChange={() => setData((d) => ({ ...d, size: v }))} />
              {label}<small>{v === "1" ? "1 person" : `${v} people`}</small>
            </label>
          ))}
        </fieldset>
      ) },
    { short: "Review", title: "Check and create", hint: "Everything looks right? Create the workspace.", progress: () => 1,
      render: () => (
        <dl className="yr-stepper-form__review">
          {[["Name", data.name], ["Email", data.email], ["Workspace", data.workspace], ["Address", `app.example.com/${data.slug}`], ["Team", `${data.size} people`]].map(([k, v], i) => (
            <div key={k} style={{ ["--i" as string]: i }}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      ) },
  ];

  return (
    <div ref={box} style={{ width: "100%", maxWidth: 460, padding: 8, boxSizing: "border-box" }} onPointerDown={() => setAuto(false)} onKeyDown={() => setAuto(false)}>
      <StepperForm key={run} steps={steps} onErrors={setErrors} onFinish={() => {}} done={<>
        <div className="yr-stepper-form__badge"><svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><path d="M7 14.5l5 5L21 9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg></div>
        <h3 className="yr-stepper-form__h">{data.workspace || "Your workspace"} is ready</h3>
        <p className="yr-stepper-form__sub">We sent a confirmation to {data.email}.</p>
        <button type="button" className="yr-stepper-form__btn" onClick={() => { setData(EMPTY); setErrors({}); setRun((r) => r + 1); }}>Start again</button>
      </>} />
    </div>
  );
}

const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24);
