// Stepper Form, template 1: affectUI's Stepper Form (clean style), ported one to one.
// A multi-step form in one card: a progress list that doubles as navigation, panes that slide between steps,
// per-step validation with a shake, email tags, plan choices with a sliding ring, a review and a success state.
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type InputHTMLAttributes, type MutableRefObject, type ReactNode } from "react";
import { useReducedMotion } from "../_shared";

export type StepErrors = Record<string, string | null | undefined>;
export type StepContext<V> = {
  values: V;
  setValues: (patch: Partial<V>) => void;
  errors: StepErrors;
  goTo: (id: string) => void;
  next: () => void;
};
export type Step<V> = {
  id: string;
  title: ReactNode;
  heading?: ReactNode;
  description?: ReactNode;
  render: (ctx: StepContext<V>) => ReactNode;
  validate?: (values: V) => StepErrors;
};
export type StepperFormProps<V> = {
  steps: Step<V>[];
  initialValues: V;
  onComplete?: (values: V) => void | Promise<void>;
  initialStep?: number;
  step?: number;
  onStepChange?: (index: number) => void;
  submitLabel?: string;
  submittingLabel?: string;
  success?: (values: V, reset: () => void) => ReactNode;
  className?: string;
};

const cx = (...parts: unknown[]) => parts.filter(Boolean).join(" ");
const hasErrors = (errors?: StepErrors) => !!errors && Object.values(errors).some(Boolean);
const str = (v: unknown) => (v == null ? "" : String(v));
const count = (n: number) => n.toLocaleString("en-US");
/** "Back to Workspace" reads "Back to workspace": lowercase capitalised words, keep acronyms. */
const lower = (s: string) => s.replace(/\p{Lu}\p{Ll}+/gu, (w) => w.toLowerCase());

function shake(el: HTMLElement | null, reduced: boolean) {
  el &&
    !reduced &&
    el.animate &&
    el.animate([{ transform: "none" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(-2px)" }, { transform: "none" }], { duration: 340, easing: "ease-out" });
}

/** Moves the ring over the selected element; the first placement skips the transition. */
function placeRing(root: HTMLElement | null, ring: HTMLElement | null, selector: string) {
  if (!root || !ring) return;
  const target = root.querySelector<HTMLElement>(selector);
  if (!target || !target.offsetWidth) {
    ring.style.opacity = "0";
    return;
  }
  const first = !ring.dataset.ready;
  first && (ring.style.transition = "none"),
    (ring.style.opacity = "1"),
    (ring.style.width = `${target.offsetWidth}px`),
    (ring.style.height = `${target.offsetHeight}px`),
    (ring.style.transform = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`),
    first && ((ring.dataset.ready = "1"), ring.offsetWidth, (ring.style.transition = ""));
}

const Glyph = ({ d, className }: { d: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={cx("ui-sfc__glyph", className)} aria-hidden="true">
    <path d={d} />
  </svg>
);
const PATHS = { check: "M5.5 12.5l4 4L18.5 8", close: "M7 7l10 10M17 7 7 17", back: "M14.5 6l-6 6 6 6" };
const DrawnCheck = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={cx("ui-sfc__draw", className)} aria-hidden="true">
    <path d={PATHS.check} pathLength={1} />
  </svg>
);

const PaneContext = createContext<{ errors: StepErrors; shake: number; report: (name: string, error: string | null) => void }>({ errors: {}, shake: 0, report: () => {} });
const FieldContext = createContext<{ id: string; invalid: boolean; describedBy?: string; flag: (error: string | null) => void } | null>(null);

export function StepperForm<V extends Record<string, any>>({
  steps,
  initialValues,
  onComplete,
  initialStep = 0,
  step,
  onStepChange,
  submitLabel = "Finish",
  submittingLabel = "Creating…",
  success,
  className,
}: StepperFormProps<V>) {
  const total = steps.length,
    clamp = (i: number) => (Number.isFinite(i) ? Math.max(0, Math.min(Math.max(total - 1, 0), Math.trunc(i))) : 0),
    [ownStep, setOwnStep] = useState(initialStep),
    current = clamp(step ?? ownStep),
    [values, setValuesState] = useState(initialValues),
    valuesRef = useRef(values),
    [reachedState, setReached] = useState(current),
    reached = Math.max(reachedState, current),
    [tried, setTried] = useState<Record<number, boolean>>({}),
    [shakeCount, setShake] = useState(0),
    [returnTo, setReturnTo] = useState<number | null>(null),
    [submitting, setSubmitting] = useState(false),
    [submitError, setSubmitError] = useState(""),
    [done, setDone] = useState(false),
    [announcement, setAnnouncement] = useState(""),
    formRef = useRef<HTMLFormElement>(null),
    viewportRef = useRef<HTMLDivElement>(null),
    buttonRef = useRef<HTMLButtonElement>(null),
    buttonInnerRef = useRef<HTMLSpanElement>(null),
    focusNext = useRef(false),
    moved = useRef(false),
    reported = useRef<StepErrors>({}),
    report = useCallback((name: string, error: string | null) => {
      reported.current = { ...reported.current, [name]: error ?? undefined };
    }, []),
    id = useId(),
    shown = done ? total : current,
    [slide, setSlide] = useState<{ index: number; from: number | null; dir: 1 | -1 }>({ index: shown, from: null, dir: 1 });
  // The leaving pane stays mounted for the length of the slide.
  slide.index !== shown && setSlide({ index: shown, from: slide.index, dir: shown > slide.index ? 1 : -1 });
  useEffect(() => {
    if (slide.from === null) return;
    const t = window.setTimeout(() => setSlide((s) => ({ ...s, from: null })), 420);
    return () => clearTimeout(t);
  }, [slide.index, slide.from]);

  const setValues = useCallback((patch: Partial<V>) => {
    (valuesRef.current = { ...valuesRef.current, ...patch }), setValuesState(valuesRef.current);
  }, []);
  const go = (to: number) => {
    const i = Math.max(0, Math.min(total - 1, to));
    i !== current &&
      ((focusNext.current = true),
      (moved.current = true),
      (reported.current = {}),
      step === undefined && setOwnStep(i),
      onStepChange?.(i),
      setReached((r) => Math.max(r, i)),
      setSubmitError(""),
      setAnnouncement(`Step ${count(i + 1)} of ${count(total)}: ${str(steps[i].title)}`));
  };
  const check = () => {
    const errors = { ...reported.current, ...steps[current].validate?.(valuesRef.current) };
    return hasErrors(errors)
      ? (setTried((t) => ({ ...t, [current]: true })), setShake((n) => n + 1), setAnnouncement(Object.values(errors).find(Boolean) ?? "Check this step"), false)
      : (setTried((t) => ({ ...t, [current]: false })), true);
  };
  const submit = async (e?: FormEvent) => {
    if ((e?.preventDefault(), !(submitting || done || !check()))) {
      if (current < total - 1) {
        returnTo !== null && returnTo > current ? (setReturnTo(null), go(returnTo)) : go(current + 1);
        return;
      }
      setSubmitting(true), setSubmitError("");
      try {
        await onComplete?.(valuesRef.current), (focusNext.current = true), (moved.current = true), setDone(true), setAnnouncement("All done");
      } catch (err) {
        const message = err instanceof Error && err.message ? err.message : "Something went wrong – try again";
        setSubmitError(message), setAnnouncement(message);
      } finally {
        setSubmitting(false);
      }
    }
  };
  const back = () => {
    setReturnTo(null), go(current - 1);
  };
  // Jumping back remembers where you were, so Continue returns there; jumping ahead validates first.
  const jump = (i: number) => {
    i < 0 || i >= total || i === current || (i > current && !check()) || (setReturnTo(i < current ? current : null), go(i));
  };
  const goTo = (stepId: string) => jump(steps.findIndex((s) => s.id === stepId));
  const reset = () => {
    (valuesRef.current = initialValues),
      setValuesState(initialValues),
      setTried({}),
      setReturnTo(null),
      setReached(clamp(initialStep)),
      setDone(false),
      setSubmitError(""),
      (focusNext.current = true),
      (moved.current = true),
      (reported.current = {}),
      step === undefined && setOwnStep(clamp(initialStep)),
      onStepChange?.(clamp(initialStep));
  };

  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    const pane = viewportRef.current?.querySelector('[data-pane="current"]');
    (pane?.querySelector<HTMLElement>('input:not([type="hidden"]):not(:disabled), textarea, select') ?? pane?.querySelector<HTMLElement>(".ui-sfc__heading"))?.focus({ preventScroll: true });
  }, [shown]);
  useEffect(() => {
    shakeCount && viewportRef.current?.querySelector<HTMLElement>('[data-pane="current"] [aria-invalid="true"]')?.focus({ preventScroll: true });
  }, [shakeCount]);
  // The card glides to the height of the current pane.
  useLayoutEffect(() => {
    const viewport = viewportRef.current,
      pane = viewport?.querySelector<HTMLElement>('[data-pane="current"]');
    if (!viewport || !pane) return;
    const first = !viewport.dataset.ready,
      fit = () => (viewport.style.height = `${pane.offsetHeight}px`);
    first && (viewport.style.transition = "none"), fit(), first && ((viewport.dataset.ready = "1"), viewport.offsetWidth, (viewport.style.transition = ""));
    const ro = new ResizeObserver(fit);
    return ro.observe(pane), () => ro.disconnect();
  }, [shown]);
  // The primary button glides to the width of its label.
  useLayoutEffect(() => {
    const button = buttonRef.current,
      inner = buttonInnerRef.current;
    if (!button || !inner) return;
    const fit = () => (button.style.width = `${inner.offsetWidth}px`);
    fit();
    const ro = new ResizeObserver(fit);
    return ro.observe(inner), () => ro.disconnect();
  }, []);
  if (!total) return null;

  const currentStep = steps[current],
    errors = tried[current] ? (currentStep.validate?.(values) ?? {}) : {},
    valid = !hasErrors(currentStep.validate?.(values)),
    last = current === total - 1,
    label = submitting ? submittingLabel : last ? submitLabel : returnTo !== null && returnTo > current ? `Back to ${lower(str(steps[returnTo].title))}` : "Continue",
    ctx: StepContext<V> = { values, setValues, errors, goTo, next: () => formRef.current?.requestSubmit() },
    renderPane = (i: number) => {
      if (i >= total) return success ? success(values, reset) : <StepperSuccess title="All set" description="Everything is saved. You can change it any time." />;
      const s = steps[i],
        paneCtx = i === current ? ctx : { ...ctx, errors: {} };
      return (
        <>
          <h2 className="ui-sfc__heading" tabIndex={-1} id={`${id}-h${i}`} dir="auto">
            {s.heading ?? s.title}
          </h2>
          {s.description && <p className="ui-sfc__desc" dir="auto">{s.description}</p>}
          <div className="ui-sfc__body">{s.render(paneCtx)}</div>
        </>
      );
    },
    panes = slide.from !== null && slide.from !== slide.index ? [slide.from, slide.index] : [slide.index];

  return (
    <div className={cx("ui-sfc", className)} style={{ "--ui-sfc-n": total } as CSSProperties}>
      <style href="ui-stepper-form-clean" precedence="default">{CSS}</style>
      <div className="ui-sfc__head">
        <div className="ui-sfc__steps">
          <ol className="ui-sfc__list" aria-label="Progress">
            {steps.map((s, i) => {
              const state = done || (i < reached && i !== current) ? "done" : i === current ? "current" : "upcoming",
                clickable = !done && !submitting && i !== current && i <= reached,
                inner = (
                  <>
                    <span className="ui-sfc__bar" aria-hidden="true" />
                    <span className="ui-sfc__mark">{state === "done" ? <DrawnCheck key="check" /> : <span key="num">{i + 1}</span>}</span>
                    <span className="ui-sfc__step-label" dir="auto">{s.title}</span>
                    <span className="ui-sfc__sr">{state === "done" ? " (done)" : state === "current" ? " (current)" : ""}</span>
                  </>
                );
              return (
                <li key={`${s.id}#${i}`} className="ui-sfc__step" data-state={state} aria-current={!done && i === current ? "step" : undefined}>
                  {clickable ? (
                    <button type="button" className="ui-sfc__step-btn" title={str(s.title) || undefined} onClick={() => jump(i)}>
                      {inner}
                    </button>
                  ) : (
                    <span className="ui-sfc__step-btn" title={str(s.title) || undefined}>
                      {inner}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
        <div className="ui-sfc__compact" aria-hidden="true">
          <span key={done ? "done" : current} className="ui-sfc__compact-text">
            {done ? (
              <>
                All {count(total)} steps done
              </>
            ) : (
              <>
                Step {count(current + 1)} of {count(total)}
                <span className="ui-sfc__compact-dot">{"·"}</span>
                <span className="ui-sfc__compact-title" dir="auto">{currentStep.title}</span>
              </>
            )}
          </span>
        </div>
      </div>
      <form ref={formRef} className="ui-sfc__card" noValidate onSubmit={submit} aria-labelledby={done ? undefined : `${id}-h${current}`}>
        <div ref={viewportRef} className="ui-sfc__viewport">
          {panes.map((i) => {
            const isCurrent = i === slide.index;
            return (
              <div
                key={i}
                className="ui-sfc__pane"
                data-pane={isCurrent ? "current" : "leaving"}
                data-dir={slide.dir}
                data-first={!moved.current || undefined}
                inert={!isCurrent}
                aria-hidden={!isCurrent || undefined}
              >
                <PaneContext.Provider value={{ errors: isCurrent && i === current ? errors : {}, shake: isCurrent ? shakeCount : 0, report }}>{renderPane(i)}</PaneContext.Provider>
              </div>
            );
          })}
        </div>
        <div className="ui-sfc__foot-fold" data-hidden={done || undefined}>
          <div className="ui-sfc__foot" inert={done}>
            <button type="button" className="ui-sfc__btn ui-sfc__btn-ghost" data-hidden={current === 0 || undefined} disabled={current === 0 || submitting} onClick={back}>
              <Glyph d={PATHS.back} />
              Back
            </button>
            {submitError && (
              <span className="ui-sfc__submit-error" role="alert" dir="auto">
                {submitError}
              </span>
            )}
            <button ref={buttonRef} type="submit" className="ui-sfc__btn ui-sfc__btn-primary" aria-disabled={!valid || submitting || undefined} data-busy={submitting || undefined}>
              <span ref={buttonInnerRef} className="ui-sfc__btn-inner">
                {submitting && <span className="ui-sfc__spinner" aria-hidden="true" />}
                <span key={label} className="ui-sfc__btn-label" title={label}>
                  {label}
                </span>
              </span>
            </button>
          </div>
        </div>
      </form>
      <span className="ui-sfc__sr" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}

export function StepperField({ name, label, hint, optional, children }: { name: string; label: ReactNode; hint?: ReactNode; optional?: boolean; children: ReactNode }) {
  const { errors, shake: shakeCount, report } = useContext(PaneContext),
    [ownError, setOwnError] = useState<string | null>(null),
    [flags, setFlags] = useState(0),
    id = useId(),
    controlRef = useRef<HTMLDivElement>(null),
    error = errors[name] ?? ownError ?? "",
    lastError = useRef(error),
    reduced = useReducedMotion();
  // Keep the last message while the fold closes.
  error && (lastError.current = error);
  const invalid = !!error;
  useEffect(() => {
    shakeCount && (errors[name] || ownError) && shake(controlRef.current, reduced);
  }, [shakeCount]);
  useEffect(() => {
    flags && shake(controlRef.current, reduced);
  }, [flags]);
  const flag = useCallback(
    (e: string | null) => {
      setOwnError(e), report(name, e), e && setFlags((n) => n + 1);
    },
    [name, report],
  );
  return (
    <div className="ui-sfc__field" data-invalid={invalid || undefined}>
      <label className="ui-sfc__label" htmlFor={id} dir="auto">
        <span className="ui-sfc__label-text">{label}</span>
        {optional && <span className="ui-sfc__optional">Optional</span>}
      </label>
      <div ref={controlRef} className="ui-sfc__control">
        <FieldContext.Provider value={{ id, invalid, describedBy: invalid ? `${id}-msg` : hint ? `${id}-hint` : undefined, flag }}>{children}</FieldContext.Provider>
      </div>
      <div className="ui-sfc__fold" data-open={invalid || undefined}>
        <div>
          <p key={lastError.current} className="ui-sfc__msg" id={`${id}-msg`} dir="auto">
            {lastError.current}
          </p>
        </div>
      </div>
      {hint && (
        <div className="ui-sfc__fold" data-open={!invalid || undefined}>
          <div>
            <p className="ui-sfc__hint" id={`${id}-hint`} dir="auto">
              {hint}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export function StepperInput({ prefix, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { prefix?: string }) {
  const field = useContext(FieldContext);
  return (
    <div className={cx("ui-sfc__input", className)} data-invalid={field?.invalid || undefined}>
      {prefix && (
        <span className="ui-sfc__prefix" aria-hidden="true" title={prefix}>
          {prefix}
        </span>
      )}
      <input id={field?.id} aria-invalid={field?.invalid || undefined} aria-describedby={field?.describedBy} autoComplete="off" spellCheck={false} {...props} />
    </div>
  );
}

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;

export function StepperTags({
  value,
  onChange,
  placeholder = "name@company.com",
  validate = (entry, list) => (EMAIL.test(entry) ? (list.includes(entry) ? "Already on the list" : null) : "That doesn't look like an email address"),
  max,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  validate?: (entry: string, list: string[]) => string | null;
  max?: number;
}) {
  const field = useContext(FieldContext),
    [draft, setDraft] = useState(""),
    [leaving, setLeaving] = useState<string[]>([]),
    inputRef = useRef<HTMLInputElement>(null),
    listRef = useRef<HTMLUListElement>(null),
    valueRef = useRef(value),
    reduced = useReducedMotion();
  valueRef.current = value;
  const boxRef = useRef<HTMLDivElement>(null),
    lastCount = useRef(value.length);
  // A new chip scrolls into view.
  useLayoutEffect(() => {
    const box = boxRef.current;
    box && value.length > lastCount.current && box.scrollTo({ left: box.scrollWidth, behavior: reduced ? "auto" : "smooth" }), (lastCount.current = value.length);
  }, [value.length]);
  /** Adds every entry in the text; the ones that fail stay in the input with the first error. */
  const commit = (text: string) => {
    const entries = text
      .split(/[\s,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    if (!entries.length) return true;
    const next = [...valueRef.current],
      rejected: string[] = [];
    let error: string | null = null;
    for (const entry of entries) {
      const problem = max !== undefined && next.length >= max ? `Up to ${max}` : validate(entry, next);
      problem ? ((error ??= problem), rejected.push(entry)) : next.push(entry);
    }
    return next.length !== valueRef.current.length && ((valueRef.current = next), onChange(next)), setDraft(rejected.join(", ")), field?.flag(error), !error;
  };
  const remove = (entry: string) => {
    if (leaving.includes(entry)) return;
    setLeaving((l) => [...l, entry]);
    const chip = listRef.current?.querySelector<HTMLElement>(`[data-entry="${window.CSS.escape(entry)}"]`),
      finish = () => {
        setLeaving((l) => l.filter((x) => x !== entry)), onChange(valueRef.current.filter((x) => x !== entry));
      };
    chip && chip.animate && !reduced
      ? (chip.animate(
          [
            { width: `${chip.offsetWidth}px`, marginRight: "0px", opacity: 1, transform: "none" },
            { width: "0px", marginRight: "-6px", opacity: 0, transform: "scale(0.85)" },
          ],
          { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
        ).onfinish = finish)
      : finish();
  };
  return (
    <div ref={boxRef} className="ui-sfc__tags" data-invalid={field?.invalid || undefined} onClick={(e) => e.target === e.currentTarget && inputRef.current?.focus()}>
      {value.length > 0 && (
        <ul ref={listRef} className="ui-sfc__chips" aria-label="Added">
          {value.map((entry) => (
            <li key={entry} className="ui-sfc__chip" data-entry={entry} data-leaving={leaving.includes(entry) || undefined}>
              <span className="ui-sfc__chip-text" title={entry}>
                {entry}
              </span>
              <button type="button" className="ui-sfc__chip-x" aria-label={`Remove ${entry}`} onClick={() => remove(entry)}>
                <Glyph d={PATHS.close} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        ref={inputRef}
        id={field?.id}
        type="email"
        inputMode="email"
        autoComplete="off"
        spellCheck={false}
        className="ui-sfc__tags-input"
        placeholder={value.length ? "Add another" : placeholder}
        value={draft}
        aria-invalid={field?.invalid || undefined}
        aria-describedby={field?.describedBy}
        onChange={(e) => {
          setDraft(e.target.value), field?.flag(null);
        }}
        onKeyDown={(e) => {
          (e.key === "Enter" && draft.trim()) || e.key === "," || e.key === ";"
            ? (e.preventDefault(), commit(draft))
            : e.key === "Backspace" && !draft && value.length && (e.preventDefault(), remove(value[value.length - 1]));
        }}
        onPaste={(e) => {
          const text = e.clipboardData.getData("text");
          /[\s,;]/.test(text.trim()) && (e.preventDefault(), commit(`${draft} ${text}`));
        }}
        onBlur={() => draft.trim() && commit(draft)}
      />
    </div>
  );
}

export type StepperChoice = { value: string; title: ReactNode; aside?: ReactNode; description?: ReactNode; badge?: string };

export function StepperChoices({ value, onChange, options, label }: { value: string; onChange: (value: string) => void; options: StepperChoice[]; label?: string }) {
  const rootRef = useRef<HTMLDivElement>(null),
    ringRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    placeRing(rootRef.current, ringRef.current, '[aria-checked="true"]');
  });
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const ro = new ResizeObserver(() => placeRing(root, ringRef.current, '[aria-checked="true"]'));
    return ro.observe(root), () => ro.disconnect();
  }, []);
  const selected = options.findIndex((o) => o.value === value);
  return (
    <div
      ref={rootRef}
      className="ui-sfc__choices"
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => {
        if (!options.length) return;
        const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
        if (delta) {
          e.preventDefault();
          const i = (selected + delta + options.length) % options.length;
          onChange(options[i].value), rootRef.current?.querySelector<HTMLElement>(`[data-index="${i}"]`)?.focus();
        } else e.key === "Enter" && (e.preventDefault(), e.currentTarget.closest("form")?.requestSubmit());
      }}
    >
      <span ref={ringRef} className="ui-sfc__ring" aria-hidden="true" />
      {options.map((o, i) => {
        const on = i === selected;
        return (
          <button key={`${o.value}#${i}`} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} data-value={o.value} data-index={i} className="ui-sfc__choice" onClick={() => onChange(o.value)}>
            <span className="ui-sfc__choice-top">
              <span className="ui-sfc__choice-title" dir="auto" title={str(o.title)}>
                {o.title}
              </span>
              {o.badge && (
                <span className="ui-sfc__badge" title={o.badge}>
                  {o.badge}
                </span>
              )}
              <span className="ui-sfc__radio" aria-hidden="true" />
            </span>
            {o.aside && <span className="ui-sfc__choice-aside">{o.aside}</span>}
            {o.description && (
              <span className="ui-sfc__choice-desc" dir="auto">
                {o.description}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function StepperReview({ rows, onEdit }: { rows: { label: ReactNode; value: ReactNode; step?: string }[]; onEdit?: (step: string) => void }) {
  return (
    <dl className="ui-sfc__review">
      {rows.map((r, i) => (
        <div key={`${str(r.label)}#${i}`} className="ui-sfc__review-row">
          <dt dir="auto">{r.label}</dt>
          <dd dir="auto">{r.value}</dd>
          {r.step && onEdit && (
            <button type="button" className="ui-sfc__edit" aria-label={`Edit ${lower(str(r.label))}`} onClick={() => onEdit(r.step!)}>
              Edit
            </button>
          )}
        </div>
      ))}
    </dl>
  );
}

export function StepperSuccess({ title, description, children }: { title: ReactNode; description?: ReactNode; children?: ReactNode }) {
  return (
    <div className="ui-sfc__success">
      <span className="ui-sfc__success-check">
        <DrawnCheck />
      </span>
      <h2 className="ui-sfc__heading" tabIndex={-1}>
        {title}
      </h2>
      {description && <p className="ui-sfc__desc">{description}</p>}
      {children && <div className="ui-sfc__success-actions">{children}</div>}
    </div>
  );
}

const CSS = `.ui-sfc{--ui-sfc-card: #ffffff;--ui-sfc-ink: rgba(0, 0, 0, 0.88);--ui-sfc-strong: #000000;--ui-sfc-text: rgba(0, 0, 0, 0.61);--ui-sfc-muted: rgba(0, 0, 0, 0.45);--ui-sfc-faint: rgba(0, 0, 0, 0.27);--ui-sfc-icon: rgba(0, 0, 0, 0.447);--ui-sfc-line: rgba(0, 0, 0, 0.06);--ui-sfc-fill: rgba(0, 0, 0, 0.06);--ui-sfc-fill-strong: rgba(0, 0, 0, 0.1);--ui-sfc-wash: rgba(0, 0, 0, 0.03);--ui-sfc-wash-soft: rgba(0, 0, 0, 0.015);--ui-sfc-accent: rgba(0, 96, 226, 0.765);--ui-sfc-accent-soft: rgba(0, 96, 226, 0.08);--ui-sfc-accent-fill: rgba(0, 96, 226, 0.05);--ui-sfc-accent-line: rgba(0, 96, 226, 0.35);--ui-sfc-ok: #1a9a52;--ui-sfc-ok-soft: rgba(26, 154, 82, 0.1);--ui-sfc-danger: #e5484d;--ui-sfc-danger-soft: rgba(229, 72, 77, 0.55);--ui-sfc-chip: rgba(0, 0, 0, 0.88);--ui-sfc-chip-hover: rgba(0, 0, 0, 0.8);--ui-sfc-on-chip: #fcfcfc;--ui-sfc-white-hover: #fafafa;--ui-sfc-focus: rgba(0, 96, 226, 0.35);--ui-sfc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-sfc-shadow-hover: 0 0 0 0.5px rgba(0, 0, 0, 0.12), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-sfc-ease: cubic-bezier(0.22, 1, 0.36, 1);position: relative;box-sizing: border-box;container-type: inline-size;display: grid;grid-template-columns: minmax(0, 1fr);width: 100%;max-width: 520px;border-radius: 10px;background: var(--ui-sfc-card);box-shadow: var(--ui-sfc-shadow);font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-sfc-ink);-webkit-font-smoothing: antialiased}.ui-sfc *, .ui-sfc *::before, .ui-sfc *::after{box-sizing: border-box}:where(.ui-sfc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;cursor: pointer}:where(.ui-sfc) svg{display: block;flex: none}:where(.ui-sfc) :is(h2, p, dl, dd, ul, ol){margin: 0}.ui-sfc button:focus-visible{outline: 2px solid var(--ui-sfc-focus);outline-offset: 1px}.ui-sfc__glyph{width: 16px;height: 16px;fill: none;stroke: currentColor;stroke-width: 1.65;stroke-linecap: round;stroke-linejoin: round}.ui-sfc__sr{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}.ui-sfc__draw{width: 14px;height: 14px;fill: none;stroke: currentColor;stroke-width: 2.2;stroke-linecap: round;stroke-linejoin: round}.ui-sfc__draw path{stroke-dasharray: 1;stroke-dashoffset: 1;animation: ui-sfc-draw 360ms var(--ui-sfc-ease) 80ms forwards}.ui-sfc__head{padding: 16px 20px 0}.ui-sfc__steps{position: relative}.ui-sfc__list{display: grid;grid-template-columns: repeat(var(--ui-sfc-n), minmax(0, 1fr));gap: 8px;padding: 0;list-style: none}.ui-sfc__step{position: relative;display: grid;min-width: 0}.ui-sfc__step-btn{display: grid;grid-template-columns: auto minmax(0, 1fr);align-items: center;column-gap: 6px;row-gap: 6px;min-width: 0;margin: -4px;padding: 4px 4px 2px;border-radius: 6px;text-align: left;cursor: default;transition: background-color 100ms ease}button.ui-sfc__step-btn{cursor: pointer}button.ui-sfc__step-btn:hover{background: var(--ui-sfc-wash)}.ui-sfc__bar{position: relative;grid-column: 1 / -1;height: 2px;overflow: hidden;border-radius: 1px;background: var(--ui-sfc-line)}.ui-sfc__bar::after{content: "";position: absolute;inset: 0;border-radius: inherit;background: var(--ui-sfc-accent);transform: scaleX(0);transform-origin: left center;transition: transform 360ms var(--ui-sfc-ease)}.ui-sfc__step:not([data-state="upcoming"]) .ui-sfc__bar::after{transform: none}.ui-sfc__mark{display: inline-flex;flex: none;align-items: center;justify-content: flex-start;min-width: 12px;height: 16px;font-size: 10px;font-weight: 500;line-height: 16px;font-variant-numeric: tabular-nums;color: var(--ui-sfc-faint);transition: color 200ms ease}.ui-sfc__mark > span{animation: ui-sfc-in 260ms var(--ui-sfc-ease) both}.ui-sfc__mark .ui-sfc__draw{width: 12px;height: 12px;stroke-width: 2.4}.ui-sfc__step[data-state="current"] .ui-sfc__mark{color: var(--ui-sfc-accent)}.ui-sfc__step[data-state="done"] .ui-sfc__mark{color: var(--ui-sfc-accent)}.ui-sfc__step-label{overflow: hidden;min-width: 0;font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase;white-space: nowrap;text-overflow: ellipsis;color: var(--ui-sfc-muted);transition: color 200ms ease}.ui-sfc__step[data-state="done"] .ui-sfc__step-label{color: var(--ui-sfc-text)}.ui-sfc__step[data-state="current"] .ui-sfc__step-label{color: var(--ui-sfc-strong)}button.ui-sfc__step-btn:hover .ui-sfc__step-label{color: var(--ui-sfc-ink)}.ui-sfc__compact{display: none}.ui-sfc__compact-text{display: flex;min-width: 0;font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase;font-variant-numeric: tabular-nums;color: var(--ui-sfc-muted);white-space: nowrap;animation: ui-sfc-in 280ms var(--ui-sfc-ease) both}.ui-sfc__compact-dot{margin: 0 6px;color: var(--ui-sfc-faint)}.ui-sfc__compact-title{overflow: hidden;text-overflow: ellipsis;color: var(--ui-sfc-strong)}.ui-sfc__card{display: grid;min-width: 0}.ui-sfc__viewport{position: relative;overflow: hidden;transition: height 360ms var(--ui-sfc-ease)}.ui-sfc__pane{padding: 20px 20px 20px;animation: ui-sfc-enter 360ms var(--ui-sfc-ease) both}.ui-sfc__pane[data-dir="-1"]{animation-name: ui-sfc-enter-back}.ui-sfc__pane[data-first]{animation: none}.ui-sfc__pane[data-pane="leaving"]{position: absolute;top: 0;left: 0;right: 0;pointer-events: none;animation: ui-sfc-leave 280ms var(--ui-sfc-ease) both}.ui-sfc__pane[data-pane="leaving"][data-dir="-1"]{animation-name: ui-sfc-leave-back}.ui-sfc__heading{font-size: 15px;font-weight: 500;line-height: 24px;color: var(--ui-sfc-strong);outline: none;overflow-wrap: anywhere}.ui-sfc__desc{color: var(--ui-sfc-text);text-wrap: pretty;white-space: pre-line;overflow-wrap: anywhere}.ui-sfc__body{display: grid;gap: 16px;margin-top: 16px}.ui-sfc__field{display: grid;min-width: 0}.ui-sfc__label{display: flex;align-items: baseline;justify-content: space-between;gap: 8px;margin: 0 0 6px 2px;font-size: 12px;font-weight: 500;line-height: 16px;color: var(--ui-sfc-text)}.ui-sfc__label-text{min-width: 0;overflow-wrap: anywhere}.ui-sfc__optional{flex: none;font-weight: 400;color: var(--ui-sfc-muted)}.ui-sfc__control{min-width: 0}.ui-sfc__input, .ui-sfc__tags{display: flex;align-items: center;min-width: 0;height: 32px;border-radius: 8px;background: var(--ui-sfc-card);box-shadow: var(--ui-sfc-shadow);transition: box-shadow 120ms ease;cursor: text}.ui-sfc__input:hover, .ui-sfc__tags:hover{box-shadow: var(--ui-sfc-shadow-hover)}.ui-sfc__input:focus-within, .ui-sfc__tags:focus-within{outline: 2px solid var(--ui-sfc-focus);outline-offset: 1px}.ui-sfc__input[data-invalid], .ui-sfc__tags[data-invalid]{box-shadow: 0 0 0 0.5px var(--ui-sfc-danger), 0 1px 2px 0 rgba(229, 72, 77, 0.08)}.ui-sfc__input[data-invalid]:focus-within, .ui-sfc__tags[data-invalid]:focus-within{outline-color: rgba(229, 72, 77, 0.3)}.ui-sfc__input input, .ui-sfc__tags-input{flex: 1;min-width: 0;height: 32px;margin: 0;padding: 0 10px;border: 0;outline: none;background: none;font: inherit;color: var(--ui-sfc-ink)}.ui-sfc__input input::placeholder, .ui-sfc__tags-input::placeholder{color: var(--ui-sfc-faint)}.ui-sfc__prefix{flex: 0 1 auto;min-width: 0;max-width: 60%;overflow: hidden;padding-left: 10px;color: var(--ui-sfc-muted);white-space: nowrap;text-overflow: ellipsis;user-select: none}.ui-sfc__prefix + input{padding-left: 0}.ui-sfc__fold{display: grid;grid-template-rows: 0fr;opacity: 0;transition: grid-template-rows 260ms var(--ui-sfc-ease), opacity 200ms ease}.ui-sfc__fold[data-open]{grid-template-rows: 1fr;opacity: 1}.ui-sfc__fold > div{min-height: 0;overflow: hidden}.ui-sfc__msg, .ui-sfc__hint{padding: 6px 0 0 2px;font-size: 12px;line-height: 16px;text-wrap: pretty;overflow-wrap: anywhere}.ui-sfc__msg{color: var(--ui-sfc-danger);animation: ui-sfc-in 240ms var(--ui-sfc-ease) both}.ui-sfc__hint{color: var(--ui-sfc-muted)}.ui-sfc__tags{gap: 4px;padding: 0 4px;overflow-x: auto;overflow-y: hidden;scrollbar-width: none;overscroll-behavior-x: contain}.ui-sfc__tags::-webkit-scrollbar{display: none}.ui-sfc__chips{display: contents;padding: 0;list-style: none}.ui-sfc__chip{display: inline-flex;flex: none;align-items: center;gap: 2px;max-width: 220px;height: 24px;padding: 0 3px 0 8px;overflow: hidden;border-radius: 6px;background: var(--ui-sfc-fill);font-size: 12px;font-weight: 500;line-height: 16px;color: var(--ui-sfc-ink);white-space: nowrap;animation: ui-sfc-chip 260ms var(--ui-sfc-ease) both}.ui-sfc__chip[data-leaving]{pointer-events: none}.ui-sfc__chip-text{overflow: hidden;text-overflow: ellipsis}.ui-sfc__chip-x{display: grid;place-items: center;flex: none;width: 18px;height: 18px;border-radius: 4px;color: var(--ui-sfc-icon);transition: background-color 100ms ease, color 100ms ease}.ui-sfc__chip-x .ui-sfc__glyph{width: 12px;height: 12px;stroke-width: 1.9}.ui-sfc__chip-x:hover{background: var(--ui-sfc-fill);color: var(--ui-sfc-ink)}.ui-sfc__chip[data-leaving] .ui-sfc__chip-x{background: none}.ui-sfc__tags-input{flex: 1 0 140px;height: 24px;padding: 0 6px}.ui-sfc__tags-input:first-child{padding-left: 6px}.ui-sfc__choices{position: relative;display: grid;grid-auto-columns: minmax(0, 1fr);grid-auto-flow: column;gap: 8px}.ui-sfc__ring{position: absolute;top: 0;left: 0;z-index: 2;border-radius: 8px;box-shadow: 0 0 0 0.5px var(--ui-sfc-accent-line);opacity: 0;pointer-events: none;transition: transform 260ms var(--ui-sfc-ease), width 260ms var(--ui-sfc-ease), height 260ms var(--ui-sfc-ease), opacity 160ms ease}.ui-sfc__choice{position: relative;display: grid;align-content: start;gap: 2px;min-width: 0;padding: 10px 12px 12px;border-radius: 8px;background: var(--ui-sfc-card);box-shadow: var(--ui-sfc-shadow);text-align: left;transition: background-color 100ms ease}.ui-sfc__choice:hover{background: var(--ui-sfc-wash-soft)}.ui-sfc__choice[aria-checked="true"]{background: var(--ui-sfc-accent-fill)}.ui-sfc__choice:focus-visible{outline-offset: 3px}.ui-sfc__choice-top{display: flex;flex-wrap: wrap;align-items: center;gap: 2px 6px;min-width: 0}.ui-sfc__choice-title{min-width: min(100%, 72px);overflow: hidden;font-weight: 500;color: var(--ui-sfc-strong);white-space: nowrap;text-overflow: ellipsis}.ui-sfc__badge{flex: 0 1 auto;min-width: 0;max-width: 50%;overflow: hidden;white-space: nowrap;text-overflow: ellipsis;padding: 0 5px;border-radius: 5px;background: var(--ui-sfc-accent-soft);font-size: 11px;font-weight: 500;line-height: 16px;color: var(--ui-sfc-accent)}.ui-sfc__radio{position: relative;flex: none;width: 14px;height: 14px;margin-left: auto;border-radius: 50%;box-shadow: inset 0 0 0 1px var(--ui-sfc-fill-strong);transition: box-shadow 200ms ease}.ui-sfc__radio::after{content: "";position: absolute;inset: 3.5px;border-radius: 50%;background: var(--ui-sfc-accent);transform: scale(0);transition: transform 280ms cubic-bezier(0.34, 1.56, 0.64, 1)}.ui-sfc__choice[aria-checked="true"] .ui-sfc__radio{box-shadow: inset 0 0 0 1px var(--ui-sfc-accent)}.ui-sfc__choice[aria-checked="true"] .ui-sfc__radio::after{transform: scale(1)}.ui-sfc__choice-aside{font-variant-numeric: tabular-nums;color: var(--ui-sfc-ink)}.ui-sfc__choice-desc{margin-top: 2px;font-size: 12px;line-height: 16px;color: var(--ui-sfc-text);text-wrap: pretty;overflow-wrap: anywhere}.ui-sfc__review{display: grid;border-radius: 8px;box-shadow: var(--ui-sfc-shadow)}.ui-sfc__review-row{display: grid;grid-template-columns: 96px minmax(0, 1fr) auto;align-items: baseline;gap: 12px;padding: 10px 8px 10px 12px}.ui-sfc__review-row + .ui-sfc__review-row{border-top: 0.5px solid var(--ui-sfc-line)}.ui-sfc__review dt{min-width: 0;font-size: 12px;line-height: 20px;color: var(--ui-sfc-muted);overflow-wrap: anywhere}.ui-sfc__review dd{min-width: 0;color: var(--ui-sfc-ink);overflow-wrap: anywhere}.ui-sfc__edit{height: 24px;margin: -2px 0;padding: 0 8px;border-radius: 6px;font-size: 12px;font-weight: 500;line-height: 16px;color: var(--ui-sfc-text);transition: background-color 100ms ease, color 100ms ease}.ui-sfc__edit:hover{background: var(--ui-sfc-wash);color: var(--ui-sfc-ink)}.ui-sfc__success{display: grid;justify-items: center;padding: 16px 0 8px;text-align: center}.ui-sfc__success-check{display: grid;place-items: center;width: 36px;height: 36px;margin-bottom: 12px;border-radius: 50%;background: var(--ui-sfc-ok-soft);color: var(--ui-sfc-ok);animation: ui-sfc-pop 520ms cubic-bezier(0.34, 1.56, 0.64, 1) 120ms both}.ui-sfc__success-check .ui-sfc__draw{width: 18px;height: 18px;stroke-width: 2}.ui-sfc__success-check .ui-sfc__draw path{animation-delay: 320ms}.ui-sfc__success .ui-sfc__heading{animation: ui-sfc-in 340ms var(--ui-sfc-ease) 220ms both}.ui-sfc__success .ui-sfc__desc{max-width: 40ch;text-wrap: balance;animation: ui-sfc-in 340ms var(--ui-sfc-ease) 290ms both}.ui-sfc__success-actions{display: flex;flex-wrap: wrap;justify-content: center;gap: 8px;margin-top: 16px;animation: ui-sfc-in 340ms var(--ui-sfc-ease) 360ms both}.ui-sfc__foot-fold{position: sticky;bottom: 0;z-index: 3;display: grid;grid-template-rows: 1fr;border-radius: 0 0 10px 10px;background: var(--ui-sfc-card);transition: grid-template-rows 340ms var(--ui-sfc-ease), opacity 200ms ease}.ui-sfc__foot-fold[data-hidden]{grid-template-rows: 0fr;opacity: 0}.ui-sfc__foot{display: flex;align-items: center;gap: 12px;min-height: 0;overflow: hidden;padding: 0 12px;border-top: 0.5px solid var(--ui-sfc-line)}.ui-sfc__foot::before{content: "";flex: none;width: 0;height: 48px;margin-right: -12px}.ui-sfc__btn{display: inline-flex;align-items: center;justify-content: center;flex: none;height: 28px;border-radius: 6px;font-size: 13px;font-weight: 500;line-height: 20px;white-space: nowrap;transition: background-color 100ms ease, opacity 200ms ease, transform 120ms ease, width 300ms var(--ui-sfc-ease), visibility 200ms}.ui-sfc__btn-ghost, .ui-sfc__btn-secondary{gap: 6px;padding: 0 10px 0 8px;background: var(--ui-sfc-card);box-shadow: var(--ui-sfc-shadow);color: var(--ui-sfc-strong)}.ui-sfc__btn-secondary{padding: 0 10px}.ui-sfc__btn-ghost .ui-sfc__glyph{color: var(--ui-sfc-icon)}.ui-sfc__btn-ghost:hover, .ui-sfc__btn-secondary:hover{background: var(--ui-sfc-white-hover)}.ui-sfc__btn-ghost[data-hidden]{opacity: 0;visibility: hidden}.ui-sfc__btn-primary{margin-left: auto;overflow: hidden;background: var(--ui-sfc-chip);color: var(--ui-sfc-on-chip)}.ui-sfc__btn-primary:hover{background: var(--ui-sfc-chip-hover)}.ui-sfc__btn:active{transform: scale(0.97)}.ui-sfc__btn-primary[aria-disabled="true"]{opacity: 0.35}.ui-sfc__btn-primary[data-busy]{opacity: 0.7;cursor: progress}.ui-sfc__btn-inner{display: inline-flex;flex: none;align-items: center;gap: 6px;max-width: calc(100cqw - 112px);padding: 0 10px}.ui-sfc__btn-label{min-width: 0;overflow: hidden;text-overflow: ellipsis;animation: ui-sfc-in 240ms var(--ui-sfc-ease) both}.ui-sfc__spinner{width: 12px;height: 12px;border-radius: 50%;border: 1.5px solid currentColor;border-right-color: transparent;animation: ui-sfc-spin 700ms linear infinite}.ui-sfc__submit-error{flex: 1 1 auto;min-width: 0;overflow-wrap: anywhere;font-size: 12px;line-height: 16px;color: var(--ui-sfc-danger);animation: ui-sfc-in 240ms var(--ui-sfc-ease) both}@keyframes ui-sfc-in{from{opacity: 0;transform: translateY(3px);filter: blur(2px)}to{opacity: 1;transform: none;filter: none}}@keyframes ui-sfc-enter{from{opacity: 0;transform: translateX(24px)}to{opacity: 1;transform: none}}@keyframes ui-sfc-enter-back{from{opacity: 0;transform: translateX(-24px)}to{opacity: 1;transform: none}}@keyframes ui-sfc-leave{to{opacity: 0;transform: translateX(-24px)}}@keyframes ui-sfc-leave-back{to{opacity: 0;transform: translateX(24px)}}@keyframes ui-sfc-draw{to{stroke-dashoffset: 0}}@keyframes ui-sfc-pop{0%{opacity: 0;transform: scale(0.4)}60%{opacity: 1;transform: scale(1.08)}100%{opacity: 1;transform: scale(1)}}@keyframes ui-sfc-chip{from{opacity: 0;transform: scale(0.85)}to{opacity: 1;transform: none}}@keyframes ui-sfc-spin{to{transform: rotate(360deg)}}@container (max-width: 420px){.ui-sfc__head{padding: 14px 16px 0}.ui-sfc__compact{display: flex;margin-bottom: 8px}.ui-sfc__list{gap: min(8px, calc((100cqw - 32px) / (var(--ui-sfc-n) * 4)))}.ui-sfc__step-btn{row-gap: 0;padding-bottom: 4px}.ui-sfc__mark, .ui-sfc__step-label{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}.ui-sfc__pane{padding: 16px 16px 16px}.ui-sfc__foot{padding: 0 12px}.ui-sfc__choices{grid-template-columns: minmax(0, 1fr);grid-auto-flow: row}.ui-sfc__choice{grid-template-columns: minmax(0, 1fr) auto;column-gap: 10px;padding: 10px 12px}.ui-sfc__choice-top{grid-column: 1}.ui-sfc__choice-aside{grid-column: 2;grid-row: 1;align-self: center}.ui-sfc__choice-desc{grid-column: 1 / -1;margin-top: 0}.ui-sfc__radio{order: -1;margin-left: 0;margin-right: 2px}.ui-sfc__review-row{grid-template-columns: minmax(0, 1fr) auto;row-gap: 0}.ui-sfc__review dt{grid-column: 1}.ui-sfc__review dd{grid-column: 1;grid-row: 2}.ui-sfc__edit{grid-column: 2;grid-row: 1 / span 2;align-self: center;margin: 0}}@media (hover: none) and (pointer: coarse){.ui-sfc__input input, .ui-sfc__tags-input, .ui-sfc__prefix{font-size: 16px}.ui-sfc__input, .ui-sfc__tags, .ui-sfc__input input{height: 40px}.ui-sfc__chip{height: 30px}.ui-sfc__chip-x{width: 26px;height: 26px}.ui-sfc__tags-input{height: 30px}.ui-sfc__btn{height: 36px}.ui-sfc__foot::before{height: 56px}.ui-sfc__edit{height: 34px;padding: 0 12px}.ui-sfc__step-btn{padding-top: 10px;padding-bottom: 8px;margin: -10px -4px -8px}}@media (prefers-reduced-motion: reduce){.ui-sfc *, .ui-sfc *::before, .ui-sfc *::after{animation-duration: 1ms !important;animation-delay: 0ms !important;transition: none !important}}:where([data-reduce="1"]) .ui-sfc *, :where([data-reduce="1"]) .ui-sfc *::before, :where([data-reduce="1"]) .ui-sfc *::after{animation-duration: 1ms !important;animation-delay: 0ms !important;transition: none !important}:where(.dark, [data-theme="dark"]) .ui-sfc{--ui-sfc-card: #1c1c1e;--ui-sfc-ink: rgba(255, 255, 255, 0.9);--ui-sfc-strong: #ffffff;--ui-sfc-text: rgba(255, 255, 255, 0.62);--ui-sfc-muted: rgba(255, 255, 255, 0.46);--ui-sfc-faint: rgba(255, 255, 255, 0.3);--ui-sfc-icon: rgba(255, 255, 255, 0.5);--ui-sfc-line: rgba(255, 255, 255, 0.08);--ui-sfc-fill: rgba(255, 255, 255, 0.08);--ui-sfc-fill-strong: rgba(255, 255, 255, 0.16);--ui-sfc-wash: rgba(255, 255, 255, 0.04);--ui-sfc-wash-soft: rgba(255, 255, 255, 0.025);--ui-sfc-accent: #4d8dff;--ui-sfc-accent-soft: rgba(77, 141, 255, 0.14);--ui-sfc-accent-fill: rgba(77, 141, 255, 0.09);--ui-sfc-accent-line: rgba(77, 141, 255, 0.5);--ui-sfc-ok: #3ec27a;--ui-sfc-ok-soft: rgba(62, 194, 122, 0.14);--ui-sfc-danger: #ff6369;--ui-sfc-chip: rgba(255, 255, 255, 0.9);--ui-sfc-chip-hover: rgba(255, 255, 255, 0.8);--ui-sfc-on-chip: #111113;--ui-sfc-white-hover: #232326;--ui-sfc-focus: rgba(77, 141, 255, 0.5);--ui-sfc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-sfc-shadow-hover: 0 0 0 0.5px rgba(255, 255, 255, 0.16), 0 1px 2px 0 rgba(0, 0, 0, 0.4)}`;

/* Demo: create a workspace in four steps; the name types itself until you touch a field. */

const DEMO_CSS = `.stepper-form-demo{grid-template-columns:minmax(0,480px);place-content:center;width:100%;display:grid}.sfc-demo__muted{color:var(--ui-sfc-muted)}.sfc-demo__sub{color:var(--ui-sfc-muted);white-space:nowrap;text-overflow:ellipsis;font-size:12px;line-height:16px;display:block;overflow:hidden}`;

type Values = { name: string; slug: string; slugEdited: boolean; invites: string[]; plan: string };

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
const PLANS: StepperChoice[] = [
  { value: "free", title: "Free", aside: "$0", description: "Up to 3 members and 5 projects" },
  { value: "pro", title: "Pro", aside: "$12 / seat", description: "Unlimited projects, guests and history", badge: "Popular" },
  { value: "business", title: "Business", aside: "$24 / seat", description: "SSO, audit log and priority support" },
];
const TYPED_NAME = "Northwind Studio";

function WorkspaceStep({ ctx, autoplay }: { ctx: StepContext<Values>; autoplay: MutableRefObject<boolean> }) {
  const { values, setValues } = ctx,
    timer = useRef(0),
    stop = () => {
      clearTimeout(timer.current), (autoplay.current = false);
    },
    rename = (name: string) => setValues({ name, ...(values.slugEdited ? {} : { slug: slugify(name) }) });
  useEffect(() => {
    if (!autoplay.current) return;
    let typed = 0;
    const type = () => {
      (typed += 1),
        setValues({ name: TYPED_NAME.slice(0, typed), slug: slugify(TYPED_NAME.slice(0, typed)) }),
        typed < 16 ? (timer.current = window.setTimeout(type, 55 + Math.random() * 45)) : (autoplay.current = false);
    };
    return (timer.current = window.setTimeout(type, 650)), () => clearTimeout(timer.current);
  }, []);
  return (
    <>
      <StepperField name="name" label="Workspace name">
        <StepperInput value={values.name} placeholder="Acme Inc." maxLength={48} onFocus={stop} onChange={(e) => rename(e.target.value)} />
      </StepperField>
      <StepperField name="slug" label="Workspace URL" hint="Lowercase letters, numbers and dashes">
        <StepperInput
          prefix="affect.app/"
          value={values.slug}
          placeholder="acme"
          maxLength={32}
          onFocus={stop}
          onChange={(e) => setValues({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""), slugEdited: true })}
        />
      </StepperField>
    </>
  );
}

export function Demo() {
  const autoplay = useRef(true);
  return (
    <div className="stepper-form-demo">
      <style href="ui-stepper-form-clean-demo" precedence="default">{DEMO_CSS}</style>
      <StepperForm<Values>
        steps={[
          {
            id: "workspace",
            title: "Workspace",
            heading: "Name your workspace",
            description: "This is where your team's projects live.",
            render: (ctx) => <WorkspaceStep ctx={ctx} autoplay={autoplay} />,
            validate: (v) => ({ name: v.name.trim().length < 2 ? "Give your workspace a name" : undefined, slug: v.slug.length < 3 ? "Use at least 3 characters" : undefined }),
          },
          {
            id: "team",
            title: "Team",
            heading: "Invite your teammates",
            description: "They'll get an email with a link to join.",
            render: ({ values, setValues }) => (
              <StepperField name="invites" label="Email addresses" hint="Press Enter or comma to add" optional>
                <StepperTags value={values.invites} max={20} onChange={(invites) => setValues({ invites })} />
              </StepperField>
            ),
          },
          {
            id: "plan",
            title: "Plan",
            heading: "Pick a plan",
            description: "Every plan starts with a 14‑day trial.",
            render: ({ values, setValues }) => <StepperChoices label="Plan" value={values.plan} options={PLANS} onChange={(plan) => setValues({ plan })} />,
          },
          {
            id: "review",
            title: "Review",
            heading: "Review and create",
            description: "Everything can be changed later in settings.",
            render: ({ values, goTo }) => {
              const plan = PLANS.find((p) => p.value === values.plan)!,
                invites = values.invites.length;
              return (
                <StepperReview
                  onEdit={goTo}
                  rows={[
                    {
                      label: "Workspace",
                      value: (
                        <>
                          {values.name}
                          <span className="sfc-demo__sub">affect.app/{values.slug}</span>
                        </>
                      ),
                      step: "workspace",
                    },
                    {
                      label: "Teammates",
                      value: invites ? (
                        <>
                          {invites} {invites === 1 ? "invite" : "invites"}
                          <span className="sfc-demo__sub">{values.invites.join(", ")}</span>
                        </>
                      ) : (
                        "Just you for now"
                      ),
                      step: "team",
                    },
                    {
                      label: "Plan",
                      value: (
                        <>
                          {plan.title}
                          <span className="sfc-demo__muted">{" · "}{plan.aside}</span>
                        </>
                      ),
                      step: "plan",
                    },
                  ]}
                />
              );
            },
          },
        ]}
        initialValues={{ name: "", slug: "", slugEdited: false, invites: [], plan: "pro" }}
        submitLabel="Create workspace"
        onComplete={() => new Promise((resolve) => setTimeout(resolve, 1100))}
        success={(v, reset) => (
          <StepperSuccess
            title={`${v.name} is ready`}
            description={
              v.invites.length
                ? `${v.invites.length} ${v.invites.length === 1 ? "invite is" : "invites are"} on the way. Your trial runs for 14 days.`
                : "Your trial runs for 14 days."
            }
          >
            <button
              type="button"
              className="ui-sfc__btn ui-sfc__btn-secondary"
              onClick={() => {
                (autoplay.current = true), reset();
              }}
            >
              Start over
            </button>
          </StepperSuccess>
        )}
      />
    </div>
  );
}
