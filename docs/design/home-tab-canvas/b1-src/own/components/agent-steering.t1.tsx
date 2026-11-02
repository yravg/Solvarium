// Agent Steering, template 1: affectUI's Agent Steering (clean style), ported one to one.
// A running agent's plan with a composer: Enter queues a note for the next step, Cmd/Ctrl+Enter interrupts now.
// Queued notes glide into the step that picks them up (FLIP), with live step timers and pause / resume.
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useReducedMotion } from "../_shared";

export type SteerStatus = "pending" | "active" | "done";
export type SteerNote = { id: string; text: string; picked?: "next" | "now" };
export type SteerStep = { id: string; title: string; status?: SteerStatus; duration?: number; startedAt?: number | Date; notes?: SteerNote[] };
export type SteerRunStatus = "running" | "paused" | "done";

export type AgentSteeringProps = {
  title: string;
  agent?: string;
  steps: SteerStep[];
  queue: SteerNote[];
  status?: SteerRunStatus;
  startedAt?: number | Date;
  onQueue?: (text: string) => void;
  onInterrupt?: (text: string, id?: string) => void;
  onRemove?: (id: string) => void;
  draft?: string;
  onDraftChange?: (text: string) => void;
  onPause?: () => void;
  onResume?: () => void;
  placeholder?: string;
  className?: string;
};

const toMs = (t: number | Date) => (typeof t == `number` ? t : t.getTime());
const pad = (n: number) => String(n).padStart(2, `0`);
const fmtClock = (ms: number) => {
  const s = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1e3)) : 0;
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${pad(s % 60)}s`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ${pad(m % 60)}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
};
const fmtStep = (ms: number) => (Number.isFinite(ms) ? (ms < 6e4 ? `${(Math.max(0, ms) / 1e3).toFixed(1)}s` : fmtClock(ms)) : ``);
const count = new Intl.NumberFormat(`en`);

// One shared 100ms interval drives every live timer on the page.
const ticker = { subs: new Set<() => void>(), id: 0 };
const useNow = (live: boolean) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const tick = () => setNow(Date.now());
    tick();
    ticker.subs.add(tick);
    ticker.id ||= window.setInterval(() => ticker.subs.forEach((fn) => fn()), 100);
    return () => {
      ticker.subs.delete(tick);
      if (!ticker.subs.size) {
        window.clearInterval(ticker.id);
        ticker.id = 0;
      }
    };
  }, [live]);
  return now;
};
const Elapsed = ({ from, live, format }: { from: number; live: boolean; format: (ms: number) => string }) => {
  const now = useNow(live);
  return <>{format(now - from)}</>;
};

const isMac = () => typeof navigator < `u` && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const EASE = `cubic-bezier(0.32, 0.72, 0.24, 1)`;
const STROKE = { fill: `none`, stroke: `currentColor`, strokeWidth: 1.4, strokeLinecap: `round`, strokeLinejoin: `round` } as const;

const Spark = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d="M7 1.2c.4 2.9 1.9 4.4 4.8 4.8-2.9.4-4.4 1.9-4.8 4.8C6.6 7.9 5.1 6.4 2.2 6 5.1 5.6 6.6 4.1 7 1.2Z" fill="currentColor" />
    <circle cx="11.6" cy="11.4" r="1.1" fill="currentColor" opacity="0.55" />
  </svg>
);
const StepIcon = ({ status }: { status: SteerStatus }) => (
  <span className="ui-stc__step-icon" data-status={status} aria-hidden="true">
    {status === `done` && (
      <svg width="16" height="16" viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="6.5" fill="currentColor" />
        <path d="m5.4 8.2 1.8 1.8 3.4-3.7" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )}
    {status === `active` && (
      <svg width="16" height="16" viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="5.8" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="1.6" />
        <path d="M8 2.2a5.8 5.8 0 0 1 5.8 5.8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    )}
    {status === `pending` && (
      <svg width="16" height="16" viewBox="0 0 16 16">
        <circle cx="8" cy="8" r="5.8" fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 2.2" />
      </svg>
    )}
  </span>
);
const PauseIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="4.2" y="3.4" width="2.6" height="9.2" rx="0.9" fill="currentColor" />
    <rect x="9.2" y="3.4" width="2.6" height="9.2" rx="0.9" fill="currentColor" />
  </svg>
);
const PlayIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M5 3.6v8.8c0 .6.6.9 1.1.6l6.6-4.4a.7.7 0 0 0 0-1.2L6.1 3c-.5-.3-1.1 0-1.1.6Z" fill="currentColor" />
  </svg>
);
const BoltIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <path d="M6.9 1 2.6 6.6h3l-.5 4.4 4.3-5.6h-3L6.9 1Z" fill="currentColor" />
  </svg>
);
const CloseIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <path d="m3.4 3.4 5.2 5.2M8.6 3.4 3.4 8.6" {...STROKE} />
  </svg>
);
const SendIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M8 12.6V3.6M4.2 7.2 8 3.4l3.8 3.8" {...STROKE} strokeWidth={1.6} />
  </svg>
);
const CheckIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <path d="m2.8 6.2 2 2 4.4-4.6" {...STROKE} strokeWidth={1.5} />
  </svg>
);
const ReplyIcon = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
    <path d="M3 2.4v3.4c0 .9.7 1.6 1.6 1.6h4.6M7.6 5.6l1.8 1.8-1.8 1.8" {...STROKE} strokeWidth={1.2} />
  </svg>
);

export function AgentSteering({
  title,
  agent,
  steps,
  queue,
  status = `running`,
  startedAt,
  onQueue,
  onInterrupt,
  onRemove,
  draft,
  onDraftChange,
  onPause,
  onResume,
  placeholder = `Steer the agent…`,
  className,
}: AgentSteeringProps) {
  const reduced = useReducedMotion();
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [ownDraft, setOwnDraft] = useState(``);
  const text = draft ?? ownDraft;
  const setText = (v: string) => {
    setOwnDraft(v);
    onDraftChange?.(v);
  };
  const [live, setLive] = useState(``);
  const mod = isMac() ? `⌘` : `Ctrl`;
  const running = status === `running`;
  const mountedAt = useRef(Date.now());
  const start = startedAt === undefined ? mountedAt.current : toMs(startedAt);
  // A step without startedAt starts timing when it is first seen.
  const firstSeen = useRef(new Map<string, number>());
  const stepStart = (step: SteerStep) => {
    if (step.startedAt !== undefined) return toMs(step.startedAt);
    let t = firstSeen.current.get(step.id);
    if (t === undefined) firstSeen.current.set(step.id, (t = Date.now()));
    return t;
  };
  const doneCount = steps.filter((s) => s.status === `done`).length;
  const open = status !== `done`;

  // FLIP: every step, note, chip and box registers its node; before a layout change the old boxes are measured.
  const nodes = useRef(new Map<string, HTMLElement>());
  const track = (key: string) => (el: HTMLElement | null) => {
    if (el) nodes.current.set(key, el);
    else nodes.current.delete(key);
  };
  const before = useRef(new Map<string, DOMRect>());
  const cardHeight = useRef(0);
  const layoutKey = JSON.stringify([steps.map((s) => [s.id, s.status, s.title, (s.notes ?? []).map((n) => n.id)]), queue.map((n) => n.id)]);
  const lastKey = useRef(layoutKey);
  if (rootRef.current && layoutKey !== lastKey.current) {
    before.current = new Map([...nodes.current].map(([k, el]) => [k, el.getBoundingClientRect()]));
    cardHeight.current = cardRef.current?.offsetHeight ?? 0;
  }
  useLayoutEffect(() => {
    if (lastKey.current === layoutKey) return;
    lastKey.current = layoutKey;
    if (reduced) return;
    const card = cardRef.current;
    if (card && cardHeight.current && Math.abs(card.offsetHeight - cardHeight.current) > 1) card.animate([{ height: `${cardHeight.current}px` }, { height: `${card.offsetHeight}px` }], { duration: 480, easing: EASE });
    for (const [key, el] of nodes.current) {
      const noteId = key.slice(key.indexOf(`:`) + 1);
      // A note that was a queued chip glides from the chip's place into its step.
      const from = before.current.get(key) ?? (key.startsWith(`note:`) ? before.current.get(`queued:${noteId}`) : undefined);
      const to = el.getBoundingClientRect();
      if (!from) {
        el.animate([{ opacity: 0, transform: `translateY(6px)` }, { opacity: 1, transform: `none` }], { duration: 360, easing: EASE });
        continue;
      }
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      const landed = !before.current.has(key);
      el.animate([{ transform: `translate(${dx}px, ${dy}px)`, zIndex: 2 }, { transform: `none`, zIndex: 2 }], { duration: landed ? 620 : 480, easing: EASE });
      if (landed) el.setAttribute(`data-landed`, ``);
    }
  }, [layoutKey]);

  const pickedKey = steps.flatMap((s) => (s.notes ?? []).filter((n) => n.picked).map((n) => n.id)).join(`|`);
  const announced = useRef(new Set(pickedKey.split(`|`).filter(Boolean)));
  useEffect(() => {
    for (const s of steps)
      for (const n of s.notes ?? [])
        if (n.picked && !announced.current.has(n.id)) {
          announced.current.add(n.id);
          setLive(`${agent ?? `The agent`} picked up: ${n.text}`);
        }
  }, [pickedKey]);

  const send = (now: boolean) => {
    const t = text.trim();
    if (t && open) {
      if (now) onInterrupt?.(t);
      else onQueue?.(t);
      setLive(now ? `Interrupting: ${t}` : `Queued for the next step: ${t}`);
      setText(``);
    }
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === `Enter` && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(e.metaKey || e.ctrlKey);
    } else if (e.key === `Escape` && text) {
      e.stopPropagation();
      setText(``);
    }
  };
  // The field grows with its text, up to three lines.
  useLayoutEffect(() => {
    const field = fieldRef.current;
    if (field) {
      field.style.height = `0px`;
      field.style.height = `${Math.min(field.scrollHeight, 60)}px`;
    }
  }, [text]);

  const elapsed = <Elapsed from={start} live={running} format={fmtClock} />;
  const stateText: ReactNode =
    status === `done` ? (
      <>
        {`Done in `}
        {elapsed}
      </>
    ) : status === `paused` ? (
      `Paused`
    ) : (
      <>
        {`Running \xB7 `}
        {elapsed}
      </>
    );

  return (
    <div ref={rootRef} className={[`ui-stc`, className].filter(Boolean).join(` `)} data-status={status}>
      <style href="ui-agent-steering-clean" precedence="default">{CSS}</style>
      <div ref={cardRef} className="ui-stc__card">
        <header className="ui-stc__head">
          <span className="ui-stc__spark">
            <Spark />
          </span>
          <div className="ui-stc__heading">
            <span className="ui-stc__title" dir="auto" title={title}>
              {title}
            </span>
            <span className="ui-stc__sub">
              {agent && (
                <>
                  <span className="ui-stc__agent" title={agent}>
                    {agent}
                  </span>
                  {steps.length > 0 && (
                    <span className="ui-stc__dot" aria-hidden="true">
                      {`\xB7`}
                    </span>
                  )}
                </>
              )}
              {steps.length > 0 && (
                <span className="ui-stc__count">
                  {status === `done` ? `${count.format(steps.length)} ${steps.length === 1 ? `step` : `steps`}` : `Step ${count.format(Math.min(doneCount + 1, steps.length))} of ${count.format(steps.length)}`}
                </span>
              )}
            </span>
          </div>
          <span className="ui-stc__state" data-status={status}>
            <span className="ui-stc__pulse" aria-hidden="true" />
            {stateText}
          </span>
          {status === `running` && onPause && (
            <button type="button" className="ui-stc__icon-btn" aria-label="Pause the run" title="Pause" onClick={onPause}>
              <PauseIcon />
            </button>
          )}
          {status === `paused` && onResume && (
            <button type="button" className="ui-stc__icon-btn" aria-label="Resume the run" title="Resume" onClick={onResume}>
              <PlayIcon />
            </button>
          )}
        </header>
        {steps.length > 0 && (
          <ol className="ui-stc__plan" aria-label="Plan">
            {steps.map((step) => {
              const st = step.status ?? `pending`;
              return (
                <li key={step.id} ref={track(`step:${step.id}`)} className="ui-stc__step" data-status={st} aria-current={st === `active` ? `step` : undefined}>
                  <div className="ui-stc__step-row">
                    <StepIcon status={st} />
                    <span className="ui-stc__step-title" dir="auto" title={step.title}>
                      {step.title}
                    </span>
                    <span className="ui-stc__step-time">
                      {st === `done` && step.duration !== undefined ? fmtStep(step.duration) : st === `active` && status === `running` ? <Elapsed from={stepStart(step)} live format={fmtStep} /> : ``}
                    </span>
                  </div>
                  {(step.notes ?? []).map((note) => (
                    <div key={note.id} ref={track(`note:${note.id}`)} className="ui-stc__note" data-picked={note.picked ?? undefined}>
                      <ReplyIcon />
                      <span className="ui-stc__note-text" dir="auto">
                        {note.text}
                      </span>
                      {note.picked && (
                        <span className="ui-stc__note-tag">
                          <CheckIcon />
                          {note.picked === `now` ? `Interrupted` : `Picked up`}
                        </span>
                      )}
                    </div>
                  ))}
                </li>
              );
            })}
          </ol>
        )}
        {queue.length > 0 && (
          <div className="ui-stc__queue" ref={track(`queue:box`)}>
            <div className="ui-stc__label">
              {`Queued for the next step `}
              <span>{count.format(queue.length)}</span>
            </div>
            <ul className="ui-stc__queued">
              {queue.map((note) => (
                <li key={note.id} ref={track(`queued:${note.id}`)} className="ui-stc__chip">
                  <span className="ui-stc__chip-text" dir="auto">
                    {note.text}
                  </span>
                  {onInterrupt && open && (
                    <button type="button" className="ui-stc__chip-btn" title={`Apply now (${mod}↵)`} onClick={() => onInterrupt(note.text, note.id)}>
                      <BoltIcon />
                      {`Now`}
                    </button>
                  )}
                  {onRemove && (
                    <button type="button" className="ui-stc__chip-x" aria-label={`Remove “${note.text}”`} onClick={() => onRemove(note.id)}>
                      <CloseIcon />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="ui-stc__compose" ref={track(`compose:box`)} data-disabled={open ? undefined : ``}>
          <div className="ui-stc__field" onClick={(e) => !(e.target as Element).closest(`button`) && fieldRef.current?.focus({ preventScroll: true })}>
            <textarea
              ref={fieldRef}
              id={`${id}-field`}
              rows={1}
              value={text}
              disabled={!open}
              placeholder={open ? placeholder : `The run has finished`}
              aria-label="Steer the agent"
              dir="auto"
              aria-describedby={`${id}-hint`}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKey}
            />
            <button type="button" className="ui-stc__send" aria-label="Queue for the next step" disabled={!text.trim() || !open} onClick={() => send(false)}>
              <SendIcon />
            </button>
          </div>
          <div className="ui-stc__hint" id={`${id}-hint`}>
            {open ? (
              <>
                <span>
                  <kbd>{`↵`}</kbd>
                  {` next step`}
                </span>
                {onInterrupt && (
                  <span>
                    <kbd>{mod}</kbd>
                    <kbd>{`↵`}</kbd>
                    {` interrupt now`}
                  </span>
                )}
              </>
            ) : (
              <span>Notes still in the queue were not used</span>
            )}
          </div>
        </div>
      </div>
      <span className="ui-stc__sr" aria-live="polite">
        {live}
      </span>
    </div>
  );
}

const CSS = `
.ui-stc{--ui-stc-card: #ffffff;--ui-stc-strong: #000000;--ui-stc-ink: rgba(0, 0, 0, 0.88);--ui-stc-text: rgba(0, 0, 0, 0.61);--ui-stc-muted: rgba(0, 0, 0, 0.45);--ui-stc-faint: rgba(0, 0, 0, 0.27);--ui-stc-icon: rgba(0, 0, 0, 0.447);--ui-stc-line: rgba(0, 0, 0, 0.06);--ui-stc-rail: rgba(0, 0, 0, 0.15);--ui-stc-wash: rgba(0, 0, 0, 0.03);--ui-stc-fill: rgba(0, 0, 0, 0.06);--ui-stc-solid: rgba(0, 0, 0, 0.88);--ui-stc-on-solid: #fcfcfc;--ui-stc-accent: rgba(0, 96, 226, 0.765);--ui-stc-accent-bg: rgba(0, 96, 226, 0.06);--ui-stc-amber: #d9930d;--ui-stc-green: #1a9a52;--ui-stc-focus: rgba(0, 96, 226, 0.35);--ui-stc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-stc-ease: cubic-bezier(0.32, 0.72, 0.24, 1);position: relative;box-sizing: border-box;width: 100%;max-width: 460px;container-type: inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-stc-text);text-align: left;-webkit-font-smoothing: antialiased}
.ui-stc *, .ui-stc *::before, .ui-stc *::after{box-sizing: border-box}
:where(.ui-stc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}
.ui-stc button:focus-visible{outline: 2px solid var(--ui-stc-focus);outline-offset: 1px}
.ui-stc ol, .ui-stc ul{margin: 0;padding: 0;list-style: none}
.ui-stc svg{display: block;flex: none}
.ui-stc__sr{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}
.ui-stc__card{overflow: hidden;border-radius: 10px;background: var(--ui-stc-card);box-shadow: var(--ui-stc-shadow)}
.ui-stc__head{display: flex;align-items: center;gap: 10px;min-width: 0;padding: 12px 12px 12px 14px}
.ui-stc__spark{display: grid;flex: none;place-items: center;width: 16px;color: var(--ui-stc-accent)}
.ui-stc[data-status="paused"] .ui-stc__spark{color: var(--ui-stc-amber)}
.ui-stc[data-status="done"] .ui-stc__spark{color: var(--ui-stc-green)}
.ui-stc__heading{display: grid;flex: 1;min-width: 0}
.ui-stc__title{text-align: start;overflow: hidden;font-weight: 500;color: var(--ui-stc-strong);white-space: nowrap;text-overflow: ellipsis}
.ui-stc__sub{display: flex;min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-stc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-stc__dot{flex: none;margin: 0 6px;color: var(--ui-stc-faint)}
.ui-stc__agent{min-width: 0;overflow: hidden;text-overflow: ellipsis}
.ui-stc__count{flex: none;font-variant-numeric: tabular-nums}
.ui-stc__state{display: inline-flex;flex: none;align-items: center;gap: 7px;font-size: 12px;line-height: 16px;color: var(--ui-stc-text);white-space: nowrap;font-variant-numeric: tabular-nums}
.ui-stc__pulse{position: relative;width: 6px;height: 6px;border-radius: 50%;background: var(--ui-stc-accent)}
.ui-stc__pulse::after{content: "";position: absolute;inset: -3px;border-radius: 50%;background: var(--ui-stc-accent);opacity: 0;animation: ui-stc-pulse 1600ms ease-out infinite}
.ui-stc__state[data-status="paused"] .ui-stc__pulse{background: var(--ui-stc-amber)}
.ui-stc__state[data-status="done"] .ui-stc__pulse{background: var(--ui-stc-green)}
.ui-stc__state:not([data-status="running"]) .ui-stc__pulse::after{display: none}
.ui-stc__icon-btn{display: grid;flex: none;place-items: center;width: 28px;height: 28px;border-radius: 6px;background: var(--ui-stc-card);box-shadow: var(--ui-stc-shadow);color: var(--ui-stc-icon);transition: color 160ms ease, background-color 160ms ease}
.ui-stc__icon-btn:hover{color: var(--ui-stc-ink);background: var(--ui-stc-wash)}
.ui-stc__plan{display: grid;grid-template-columns: minmax(0, 1fr);padding: 10px 14px 12px !important;border-top: 0.5px solid var(--ui-stc-line)}
.ui-stc__step{position: relative;padding: 5px 0}
.ui-stc__step:not(:last-child)::after{content: "";position: absolute;top: 25px;bottom: -3px;left: 7.5px;width: 0.5px;background: var(--ui-stc-rail)}
.ui-stc__step-row{display: flex;align-items: center;gap: 10px;min-width: 0}
.ui-stc__step-icon{display: grid;flex: none;place-items: center;width: 16px;height: 16px;color: var(--ui-stc-faint)}
.ui-stc__step-icon[data-status="done"]{color: var(--ui-stc-accent);animation: ui-stc-pop 360ms var(--ui-stc-ease) both}
.ui-stc__step-icon[data-status="active"]{color: var(--ui-stc-accent)}
.ui-stc__step-icon[data-status="active"] svg{animation: ui-stc-spin 900ms linear infinite}
.ui-stc__step-title{flex: 1;min-width: 0;text-align: start;overflow: hidden;color: var(--ui-stc-ink);white-space: nowrap;text-overflow: ellipsis;transition: color 240ms ease}
.ui-stc__step[data-status="done"] .ui-stc__step-title{color: var(--ui-stc-text)}
.ui-stc__step[data-status="pending"] .ui-stc__step-title{color: var(--ui-stc-muted)}
.ui-stc[data-status="running"] .ui-stc__step[data-status="active"] .ui-stc__step-title{font-weight: 500;background: linear-gradient(90deg, var(--ui-stc-ink) 0%, var(--ui-stc-ink) 40%, var(--ui-stc-faint) 50%, var(--ui-stc-ink) 60%, var(--ui-stc-ink) 100%) 0 0 / 300% 100%;-webkit-background-clip: text;background-clip: text;color: transparent;animation: ui-stc-shimmer 2200ms linear infinite}
.ui-stc__step[data-status="active"] .ui-stc__step-title{font-weight: 500}
.ui-stc__step-time{flex: none;font-size: 12px;color: var(--ui-stc-faint);font-variant-numeric: tabular-nums}
.ui-stc__note{display: flex;align-items: flex-start;gap: 6px;margin: 4px 0 2px 26px;padding: 4px 8px 4px 6px;border-radius: 6px;background: var(--ui-stc-wash);box-shadow: inset 0 0 0 0.5px var(--ui-stc-line);font-size: 12px;line-height: 16px;color: var(--ui-stc-ink)}
.ui-stc__note > svg{margin-top: 2px;color: var(--ui-stc-muted)}
.ui-stc__note-text{flex: 1;min-width: 0;text-align: start;overflow-wrap: anywhere;white-space: pre-line}
.ui-stc__note-tag{display: inline-flex;flex: none;align-items: center;gap: 3px;color: var(--ui-stc-accent);font-weight: 500;white-space: nowrap}
.ui-stc__note[data-landed]{animation: ui-stc-land 1400ms ease both}
.ui-stc__queue{padding: 10px 12px 2px 14px;border-top: 0.5px solid var(--ui-stc-line)}
.ui-stc__label{display: flex;align-items: center;gap: 6px;margin-bottom: 6px;font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-stc-muted)}
.ui-stc__label span{display: grid;place-items: center;min-width: 16px;height: 16px;padding: 0 4px;border-radius: 4px;background: var(--ui-stc-fill);color: var(--ui-stc-text);letter-spacing: 0;font-variant-numeric: tabular-nums}
.ui-stc__queued{display: grid;grid-template-columns: minmax(0, 1fr);gap: 6px}
.ui-stc__chip{position: relative;display: flex;align-items: center;gap: 6px;min-height: 32px;padding: 4px 4px 4px 10px;border-radius: 8px;background: var(--ui-stc-card);box-shadow: var(--ui-stc-shadow);color: var(--ui-stc-ink)}
.ui-stc__chip::before{content: "";position: absolute;top: 8px;bottom: 8px;left: 0;width: 2px;border-radius: 0 2px 2px 0;background: var(--ui-stc-accent)}
.ui-stc__chip-text{flex: 1;min-width: 0;text-align: start;overflow-wrap: anywhere;white-space: pre-line;font-size: 12.5px;line-height: 18px}
.ui-stc__chip-btn{display: inline-flex;flex: none;align-items: center;gap: 4px;height: 24px;padding: 0 8px 0 6px;border-radius: 6px;font-size: 12px;font-weight: 500;color: var(--ui-stc-text);transition: background-color 160ms ease, color 160ms ease}
.ui-stc__chip-btn:hover{background: var(--ui-stc-accent-bg);color: var(--ui-stc-accent)}
.ui-stc__chip-x{display: grid;flex: none;place-items: center;width: 24px;height: 24px;border-radius: 6px;color: var(--ui-stc-faint);transition: background-color 160ms ease, color 160ms ease}
.ui-stc__chip-x:hover{background: var(--ui-stc-wash);color: var(--ui-stc-ink)}
.ui-stc__compose{padding: 10px 12px 10px 14px;border-top: 0.5px solid var(--ui-stc-line)}
.ui-stc__field{display: flex;align-items: flex-end;gap: 8px;min-height: 36px;padding: 4px 4px 4px 10px;border-radius: 8px;background: var(--ui-stc-wash);box-shadow: inset 0 0 0 0.5px var(--ui-stc-line);cursor: text;transition: box-shadow 160ms ease, background-color 160ms ease}
.ui-stc__field:focus-within{background: var(--ui-stc-card);box-shadow: inset 0 0 0 0.5px var(--ui-stc-rail), 0 0 0 3px var(--ui-stc-accent-bg)}
.ui-stc__field textarea{flex: 1;min-width: 0;height: 20px;margin: 4px 0;padding: 0;border: 0;outline: none;background: none;font: inherit;color: var(--ui-stc-strong);resize: none}
.ui-stc__field textarea::placeholder{color: var(--ui-stc-muted)}
.ui-stc__field textarea:focus-visible{outline: none}
.ui-stc__send{display: grid;flex: none;place-items: center;width: 28px;height: 28px;border-radius: 6px;background: var(--ui-stc-solid);color: var(--ui-stc-on-solid);transition: opacity 160ms ease, transform 160ms ease}
.ui-stc__send:disabled{opacity: 0.18;cursor: default}
.ui-stc__send:not(:disabled):active{transform: scale(0.94)}
.ui-stc__hint{display: flex;flex-wrap: wrap;align-items: center;gap: 4px 14px;margin-top: 8px;font-size: 12px;line-height: 16px;color: var(--ui-stc-muted)}
.ui-stc__hint > span{display: inline-flex;align-items: center;gap: 3px;white-space: nowrap}
.ui-stc kbd{display: inline-grid;place-items: center;min-width: 16px;height: 16px;padding: 0 3px;border-radius: 4px;background: var(--ui-stc-card);box-shadow: var(--ui-stc-shadow);font: inherit;font-size: 10px;color: var(--ui-stc-text)}
.ui-stc__compose[data-disabled] .ui-stc__field{opacity: 0.6;cursor: default}
@keyframes ui-stc-spin{to{transform: rotate(360deg)}
}
@keyframes ui-stc-pop{from{opacity: 0;transform: scale(0.6)}
}
@keyframes ui-stc-pulse{from{opacity: 0.45;transform: scale(0.6)}
to{opacity: 0;transform: scale(1.8)}
}
@keyframes ui-stc-shimmer{from{background-position: 100% 0}
to{background-position: 0 0}
}
@keyframes ui-stc-land{0%, 30%{background-color: var(--ui-stc-accent-bg);box-shadow: inset 0 0 0 0.5px var(--ui-stc-focus)}
}
@container (max-width: 380px){.ui-stc__head{display: grid;grid-template-columns: auto minmax(0, 1fr) auto;column-gap: 10px;row-gap: 8px}
.ui-stc__spark{grid-row: 1;align-self: center}
.ui-stc__heading{grid-column: 2;grid-row: 1}
.ui-stc__state{grid-column: 2;grid-row: 2;justify-self: start}
.ui-stc__head > .ui-stc__icon-btn{grid-column: 3;grid-row: 1}
.ui-stc__head{padding-left: 12px}
.ui-stc__plan, .ui-stc__queue, .ui-stc__compose{padding-left: 12px;padding-right: 12px}
}
@media (pointer: coarse){.ui-stc__icon-btn, .ui-stc__send{width: 34px;height: 34px}
.ui-stc__chip-btn, .ui-stc__chip-x{height: 30px}
.ui-stc__chip-x{width: 30px}
}
@media (prefers-reduced-motion: reduce){.ui-stc *, .ui-stc *::before, .ui-stc *::after{animation: none !important;transition: none !important}
.ui-stc[data-status="running"] .ui-stc__step[data-status="active"] .ui-stc__step-title{background: none;color: var(--ui-stc-ink)}
}
:where([data-reduce="1"]) .ui-stc *, :where([data-reduce="1"]) .ui-stc *::before, :where([data-reduce="1"]) .ui-stc *::after{animation: none !important;transition: none !important}
:where([data-reduce="1"]) .ui-stc[data-status="running"] .ui-stc__step[data-status="active"] .ui-stc__step-title{background: none;color: var(--ui-stc-ink)}
:where(.dark, [data-theme="dark"]) .ui-stc{--ui-stc-card: #1c1c1f;--ui-stc-strong: #ffffff;--ui-stc-ink: rgba(255, 255, 255, 0.9);--ui-stc-text: rgba(255, 255, 255, 0.62);--ui-stc-muted: rgba(255, 255, 255, 0.45);--ui-stc-faint: rgba(255, 255, 255, 0.28);--ui-stc-icon: rgba(255, 255, 255, 0.5);--ui-stc-line: rgba(255, 255, 255, 0.08);--ui-stc-rail: rgba(255, 255, 255, 0.16);--ui-stc-wash: rgba(255, 255, 255, 0.04);--ui-stc-fill: rgba(255, 255, 255, 0.08);--ui-stc-solid: rgba(255, 255, 255, 0.92);--ui-stc-on-solid: #141416;--ui-stc-accent: #5b9aff;--ui-stc-accent-bg: rgba(91, 154, 255, 0.12);--ui-stc-amber: #f5b638;--ui-stc-green: #3ecf8e;--ui-stc-focus: rgba(91, 154, 255, 0.45);--ui-stc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4)}
:where(.dark, [data-theme="dark"]) .ui-stc__step-icon[data-status="done"] path{stroke: #1c1c1f}
`;

/* Demo: a migration run that types two notes, queues them and applies one now – until you take over. */

const STEPS: SteerStep[] = [
  { id: `read`, title: `Read schema and 14 migrations` },
  { id: `draft`, title: `Plan the split into accounts and profiles` },
  { id: `write`, title: `Write migration 0042_split_users` },
  { id: `dry`, title: `Dry run on staging` },
  { id: `pr`, title: `Open a pull request for review` },
];
const DURATIONS: Record<string, number> = { read: 1400, draft: 4600, write: 5200, dry: 2600, pr: 1800 };
// A step retitles itself once it picks up a note.
const RETITLE: Record<string, string> = { write: `Write migration 0042 for Postgres 16` };
const NOTE_1 = `Use Postgres 16 syntax – prod isn't on 17 yet`;
const NOTE_2 = `Keep the old users view for a week`;

function DemoBody() {
  const [steps, setSteps] = useState<SteerStep[]>(STEPS);
  const [queue, setQueue] = useState<SteerNote[]>([]);
  const [status, setStatus] = useState<SteerRunStatus>(`running`);
  const [draft, setDraft] = useState(``);
  const [startedAt, setStartedAt] = useState(() => Date.now() - 12e4 - 6e3);
  const rootRef = useRef<HTMLDivElement>(null);
  const auto = useRef(true);
  const scriptTimers = useRef<number[]>([]);
  const runTimers = useRef<number[]>([]);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const stepsRef = useRef(steps);
  stepsRef.current = steps;
  const nextId = useRef(0);
  const later = (bag: { current: number[] }, fn: () => void, ms: number) => {
    bag.current.push(window.setTimeout(fn, ms));
  };
  const clear = (bag: { current: number[] }) => {
    bag.current.forEach((t) => window.clearTimeout(t));
    bag.current = [];
  };
  const click = (selector: string) => rootRef.current?.querySelector<HTMLElement>(selector)?.click();
  const runStep = (index: number) => {
    const list = stepsRef.current;
    if (index >= list.length) {
      setStatus(`done`);
      later(auto.current ? scriptTimers : runTimers, restart, auto.current ? 3800 : 4200);
      return;
    }
    const stepId = list[index].id;
    setSteps((s) => s.map((step, i) => (i === index ? { ...step, status: `active`, startedAt: Date.now() } : step)));
    later(
      runTimers,
      () => {
        const waiting = queueRef.current;
        setSteps((s) =>
          s.map((step, i) =>
            i === index
              ? { ...step, status: `done`, duration: Date.now() - toTime(step.startedAt) }
              : i === index + 1 && waiting.length
                ? { ...step, title: RETITLE[step.id] ?? step.title, notes: [...(step.notes ?? []), ...waiting.map((n) => ({ ...n, picked: `next` as const }))] }
                : step,
          ),
        );
        if (waiting.length) setQueue([]);
        runStep(index + 1);
      },
      DURATIONS[stepId] ?? 2e3,
    );
  };
  const toTime = (t?: number | Date) => (t === undefined ? Date.now() : typeof t == `number` ? t : t.getTime());
  const onQueue = (text: string) => setQueue((q) => [...q, { id: `n${++nextId.current}`, text }]);
  const onInterrupt = (text: string, id?: string) => {
    const active = stepsRef.current.findIndex((s) => s.status === `active`);
    if (active < 0) return onQueue(text);
    const note: SteerNote = { id: id ?? `n${++nextId.current}`, text, picked: `now` };
    if (id) setQueue((q) => q.filter((n) => n.id !== id));
    clear(runTimers);
    setSteps((s) => s.map((step, i) => (i === active ? { ...step, notes: [...(step.notes ?? []), note] } : step)));
    later(runTimers, () => runStep(active), 120);
  };
  const onRemove = (id: string) => setQueue((q) => q.filter((n) => n.id !== id));
  const onPause = () => {
    clear(runTimers);
    setStatus(`paused`);
  };
  const onResume = () => {
    setStatus(`running`);
    const active = stepsRef.current.findIndex((s) => s.status === `active`);
    later(runTimers, () => runStep(Math.max(0, active)), 200);
  };
  const type = (text: string, at: number, then?: () => void) => {
    [...text].forEach((_, i) => later(scriptTimers, () => setDraft(text.slice(0, i + 1)), at + i * 38));
    if (then) later(scriptTimers, then, at + text.length * 38 + 420);
  };
  const restart = () => {
    clear(runTimers);
    clear(scriptTimers);
    setSteps(STEPS.map((s, i) => (i === 0 ? { ...s, status: `done`, duration: 1400 } : s)));
    setQueue([]);
    setDraft(``);
    setStatus(`running`);
    setStartedAt(Date.now() - 12e4 - 6e3);
    later(runTimers, () => runStep(1), 200);
    if (!auto.current) return;
    type(NOTE_1, 900, () => click(`.ui-stc__send`));
    const second = 200 + DURATIONS.draft;
    type(NOTE_2, second + 900, () => click(`.ui-stc__send`));
    later(scriptTimers, () => click(`.ui-stc__chip-btn`), second + 900 + 1292 + 1400);
  };
  useEffect(() => {
    restart();
    return () => {
      clear(scriptTimers);
      clear(runTimers);
    };
  }, []);
  // A real pointer or key press stops the script; the run keeps going.
  const takeOver = (trusted: boolean) => {
    if (trusted && auto.current) {
      auto.current = false;
      clear(scriptTimers);
      setDraft(``);
    }
  };
  return (
    <div
      ref={rootRef}
      className="steer-demo"
      style={{ gridTemplateColumns: "minmax(0, 460px)", justifyContent: "center", width: "100%", display: "grid" }}
      onPointerDownCapture={(e) => takeOver(e.nativeEvent.isTrusted)}
      onKeyDownCapture={(e) => takeOver(e.nativeEvent.isTrusted)}
    >
      <AgentSteering
        title="Migrate users table"
        agent="Opus 5.5"
        steps={steps}
        queue={queue}
        status={status}
        startedAt={startedAt}
        draft={draft}
        onDraftChange={setDraft}
        onQueue={onQueue}
        onInterrupt={onInterrupt}
        onRemove={onRemove}
        onPause={onPause}
        onResume={onResume}
      />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .steer-demo{align-self:start;margin-top:64px}.stage .steer-demo .ui-stc{zoom:1.1}@media (width<=760px){.stage .steer-demo{margin-top:72px}.stage .steer-demo .ui-stc{zoom:1}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-agent-steering" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
