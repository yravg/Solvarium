// Project Card, template 1: affectUI's Project Card (clean style), ported one to one.
// A compact project row with a segmented progress ring (one segment per subtask), status and due date that
// unfolds on hover into its subtasks, a status picker and per-person filtering from the avatars.
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

export type ProjectTask = { id: string; label: string; done?: boolean; assignee?: string };
export type ProjectStatus = { id: string; label: string; tone?: "red" | "amber" | "green" | "blue" | "violet" | "gray"; icon?: ReactNode };
export type ProjectMember = { name: string; avatar?: string };
export type ProjectCardProps = {
  title: string;
  tasks: ProjectTask[];
  onTasksChange?: (tasks: ProjectTask[]) => void;
  statuses?: ProjectStatus[];
  status?: string;
  onStatusChange?: (id: string) => void;
  due?: string;
  members?: ProjectMember[];
  action?: { label: string; onClick?: () => void };
  hint?: ReactNode;
  trigger?: "hover" | "click";
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

const STATUSES: ProjectStatus[] = [
  { id: "todo", label: "To do", tone: "violet" },
  { id: "progress", label: "In progress", tone: "amber" },
  { id: "review", label: "In review", tone: "blue" },
  { id: "done", label: "Done", tone: "green" },
];
const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((w) => w.match(/[\p{L}\p{N}]/u)?.[0] ?? "")
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
const TONES = ["red", "amber", "green", "blue", "violet", "gray"];
const tone = (t?: string) => (t && TONES.includes(t) ? t : "gray");
const count = new Intl.NumberFormat("en");
const MAX_FACES = 4;
const hue = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

/** SVG arc from fraction `from` to `to` of a circle, starting at 12 o'clock. */
function arc(from: number, to: number, r: number, c: number) {
  const point = (f: number) => {
    const a = f * Math.PI * 2 - Math.PI / 2;
    return `${(c + r * Math.cos(a)).toFixed(2)} ${(c + r * Math.sin(a)).toFixed(2)}`;
  };
  return `M ${point(from)} A ${r} ${r} 0 ${+(to - from > 0.5)} 1 ${point(to)}`;
}

function StatusIcon({ tone }: { tone: string }) {
  const line = { stroke: "currentColor", strokeWidth: 1.2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      {(tone === "gray" || tone === "violet") && <circle cx="6" cy="6" r="4.25" {...line} strokeDasharray="2.2 2.25" />}
      {tone === "amber" && (
        <>
          <circle cx="6" cy="6" r="4.25" {...line} />
          <path d="M6 3.4a2.6 2.6 0 0 1 0 5.2V3.4Z" fill="currentColor" />
        </>
      )}
      {tone === "blue" && (
        <>
          <path d="M1.2 6S3 2.7 6 2.7 10.8 6 10.8 6 9 9.3 6 9.3 1.2 6 1.2 6Z" {...line} />
          <circle cx="6" cy="6" r="1.4" fill="currentColor" />
        </>
      )}
      {tone === "green" && (
        <>
          <circle cx="6" cy="6" r="4.25" {...line} />
          <path d="m4.1 6.1 1.3 1.3 2.5-2.7" {...line} />
        </>
      )}
      {tone === "red" && (
        <>
          <circle cx="6" cy="6" r="4.25" {...line} />
          <path d="M6 3.8v2.6M6 8.2v.01" {...line} />
        </>
      )}
    </svg>
  );
}
const Arrow = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
    <path d="M2.5 6h7M6.5 3l3 3-3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Check = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle className="ui-pcc__ring" cx="8" cy="8" r="6.3" />
    <circle className="ui-pcc__disc" cx="8" cy="8" r="7" />
    <path className="ui-pcc__tick" d="m5.2 8.2 1.9 1.9 3.7-4" />
  </svg>
);

function Avatar({ member }: { member: ProjectMember }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="ui-pcc__avatar" style={{ "--ui-pcc-hue": hue(member.name) } as CSSProperties}>
      {member.avatar && !broken ? <img src={member.avatar} alt="" onError={() => setBroken(true)} /> : initials(member.name)}
    </span>
  );
}

export function ProjectCard({
  title,
  tasks,
  onTasksChange,
  statuses = STATUSES,
  status,
  onStatusChange,
  due,
  members = [],
  action,
  hint,
  trigger = "hover",
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  className,
}: ProjectCardProps) {
  const id = useId(),
    [ownOpen, setOwnOpen] = useState(defaultOpen),
    open = openProp ?? ownOpen,
    [ownDone, setOwnDone] = useState<Record<string, boolean>>({}),
    [ownStatus, setOwnStatus] = useState<string>(),
    seen: Record<string, number> = {},
    // Duplicate ids get a "#n" key so each subtask stays its own segment.
    list = tasks.map((t) => {
      const n = (seen[t.id] = (seen[t.id] ?? -1) + 1),
        key = n ? `${t.id}#${n}` : t.id;
      return { ...t, key, done: onTasksChange ? !!t.done : (ownDone[key] ?? !!t.done) };
    }),
    doneCount = list.filter((t) => t.done).length,
    current = statuses.find((s) => s.id === (onStatusChange ? status : (ownStatus ?? status))) ?? statuses[0],
    [hot, setHot] = useState<string | null>(null),
    [peek, setPeek] = useState<string | null>(null),
    [pinned, setPinned] = useState<string | null>(null),
    [statusOpen, setStatusOpen] = useState(false),
    person = peek ?? pinned,
    visible = (t: ProjectTask) => !person || t.assignee === person,
    rootRef = useRef<HTMLDivElement>(null),
    timer = useRef(0),
    setOpen = (next: boolean) => {
      window.clearTimeout(timer.current), next !== open && (next || (setStatusOpen(false), setHot(null), setPeek(null)), setOwnOpen(next), onOpenChange?.(next));
    },
    later = (next: boolean, ms: number) => {
      window.clearTimeout(timer.current), (timer.current = window.setTimeout(() => setOpen(next), ms));
    };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onHover = trigger === "hover",
    enter = (e: PointerEvent) => {
      onHover && e.pointerType === "mouse" && later(true, 90);
    },
    leave = (e: PointerEvent) => {
      onHover && e.pointerType === "mouse" && later(false, 220);
    };
  useEffect(() => {
    if (!open) return;
    const outside = (e: globalThis.PointerEvent) => {
      rootRef.current?.contains(e.target as Node) || setOpen(false);
    };
    return document.addEventListener("pointerdown", outside), () => document.removeEventListener("pointerdown", outside);
  });
  // Escape closes the status picker first, then the card, and returns focus to the toggle.
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && open) {
      if ((e.stopPropagation(), statusOpen)) return setStatusOpen(false);
      setOpen(false), rootRef.current?.querySelector<HTMLElement>(".ui-pcc__toggle")?.focus({ preventScroll: true });
    }
  };
  const toggle = (key: string) => {
    const next = list.map((t) => (t.key === key ? { ...t, done: !t.done } : t));
    setOwnDone(Object.fromEntries(next.map((t) => [t.key, !!t.done]))), onTasksChange?.(next.map(({ id, label, done, assignee }) => ({ id, label, done, assignee })));
  };
  const pickStatus = (next: string) => {
    setOwnStatus(next), onStatusChange?.(next), setStatusOpen(false);
  };
  const hotTask = list.find((t) => t.key === hot),
    left = list.length - doneCount;
  let caption: ReactNode = hint ?? (left === 0 ? "All done" : `${count.format(left)} left`),
    captionKey = "rest";
  if (hotTask)
    (caption = hotTask.assignee ? (
      <>
        {hotTask.done ? "Done by" : "Assigned to"} <b>{hotTask.assignee}</b>
      </>
    ) : hotTask.done ? (
      "Done"
    ) : (
      "Nobody on it yet"
    )),
      (captionKey = `task-${hotTask.key}`);
  else if (person) {
    const theirs = list.filter((t) => t.assignee === person);
    (caption = (
      <>
        <b>{person}</b>
        {" · "}
        {count.format(theirs.filter((t) => t.done).length)}
        {" of "}
        {count.format(theirs.length)}
        {" "}
        {"done"}
      </>
    )),
      (captionKey = `person-${person}`);
  }
  const R = 12.5,
    gap = list.length > 1 ? Math.min(0.055, (1 / list.length) * 0.35) : 0,
    slice = 1 / Math.max(list.length, 1);
  return (
    <div ref={rootRef} className={["ui-pcc", className].filter(Boolean).join(" ")} data-open={open ? "" : undefined} onPointerEnter={enter} onPointerLeave={leave} onKeyDown={onKey}>
      <style href="ui-project-card-clean" precedence="default">{CSS}</style>
      <div className="ui-pcc__card">
        <div className="ui-pcc__head">
          <button
            type="button"
            className="ui-pcc__toggle"
            aria-expanded={open}
            aria-controls={`${id}-body`}
            aria-label={`${title}: ${count.format(doneCount)} of ${count.format(list.length)} done, ${current?.label ?? ""}${due ? `, due ${due}` : ""}`}
            onClick={() => setOpen(!open)}
          />
          <span className="ui-pcc__progress" data-live={open ? "" : undefined}>
            <svg width={32} height={32} viewBox="0 0 32 32" fill="none" aria-hidden="true" onPointerLeave={() => setHot(null)}>
              {list.length === 1 ? (
                <circle
                  className="ui-pcc__seg"
                  cx={16}
                  cy={16}
                  r={R}
                  data-done={list[0].done ? "" : undefined}
                  data-hot={hot === list[0].key ? "" : undefined}
                  onPointerEnter={() => setHot(list[0].key)}
                  onClick={() => toggle(list[0].key)}
                />
              ) : (
                list.map((t, i) => (
                  <path
                    key={t.key}
                    className="ui-pcc__seg"
                    d={arc(i * slice + gap / 2, (i + 1) * slice - gap / 2, R, 16)}
                    data-done={t.done ? "" : undefined}
                    data-hot={hot === t.key ? "" : undefined}
                    data-dim={visible(t) ? undefined : ""}
                    onPointerEnter={() => setHot(t.key)}
                    onClick={() => toggle(t.key)}
                  />
                ))
              )}
            </svg>
            <span key={doneCount} className="ui-pcc__num">
              {doneCount}
            </span>
          </span>
          <span className="ui-pcc__titles">
            <span className="ui-pcc__name" dir="auto" title={title}>
              {title}
            </span>
            <span className="ui-pcc__sub">
              {current && (
                <button
                  type="button"
                  className="ui-pcc__status"
                  data-tone={tone(current.tone)}
                  title={current.label}
                  aria-expanded={statusOpen}
                  aria-controls={`${id}-status`}
                  tabIndex={open ? 0 : -1}
                  onClick={() => setStatusOpen((o) => !o)}
                >
                  {current.icon ?? <StatusIcon tone={tone(current.tone)} />}
                  <span className="ui-pcc__status-text" dir="auto">
                    {current.label}
                  </span>
                </button>
              )}
              {due && (
                <span className="ui-pcc__due" dir="auto" title={due}>
                  <span className="ui-pcc__due-word">Due </span>
                  {due}
                </span>
              )}
            </span>
          </span>
          {members.length > 0 && (
            <span className="ui-pcc__people" onPointerLeave={() => setPeek(null)}>
              {members.slice(0, MAX_FACES).map((m, i) => (
                <button
                  key={`${m.name}#${i}`}
                  title={m.name}
                  type="button"
                  className="ui-pcc__member"
                  aria-label={`Only ${m.name}'s subtasks`}
                  aria-pressed={pinned === m.name}
                  data-on={person === m.name ? "" : undefined}
                  data-off={person && person !== m.name ? "" : undefined}
                  tabIndex={open ? 0 : -1}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setPeek(m.name)}
                  onFocus={() => setPeek(m.name)}
                  onBlur={() => setPeek(null)}
                  onClick={() => setPinned((p) => (p === m.name ? null : m.name))}
                >
                  <Avatar member={m} />
                </button>
              ))}
              {members.length > MAX_FACES && (
                <span
                  className="ui-pcc__avatar ui-pcc__more"
                  title={members
                    .slice(MAX_FACES)
                    .map((m) => m.name)
                    .join(", ")}
                >
                  +{count.format(members.length - MAX_FACES)}
                </span>
              )}
            </span>
          )}
        </div>
        <div id={`${id}-body`} className="ui-pcc__fold" inert={!open}>
          <div className="ui-pcc__body">
            <div id={`${id}-status`} className="ui-pcc__fold ui-pcc__fold--status" data-open={statusOpen ? "" : undefined} inert={!statusOpen}>
              <div className="ui-pcc__clip">
                <div className="ui-pcc__options" role="radiogroup" aria-label="Status">
                  {statuses.map((s, i) => (
                    <button key={`${s.id}#${i}`} title={s.label} type="button" role="radio" aria-checked={s.id === current?.id} className="ui-pcc__option" data-tone={tone(s.tone)} onClick={() => pickStatus(s.id)}>
                      {s.icon ?? <span className="ui-pcc__dot" aria-hidden="true" />}
                      <span className="ui-pcc__option-text" dir="auto">
                        {s.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {list.length > 0 && (
              <ul className="ui-pcc__tasks" onPointerLeave={() => setHot(null)}>
                {list.map((t) => {
                  const member = members.find((m) => m.name === t.assignee);
                  return (
                    <li key={t.key}>
                      <button
                        type="button"
                        className="ui-pcc__task"
                        role="checkbox"
                        aria-checked={t.done}
                        data-hot={hot === t.key ? "" : undefined}
                        data-dim={visible(t) ? undefined : ""}
                        onPointerEnter={(e) => e.pointerType === "mouse" && setHot(t.key)}
                        onFocus={() => setHot(t.key)}
                        onBlur={() => setHot(null)}
                        onClick={() => toggle(t.key)}
                      >
                        <Check />
                        <span className="ui-pcc__label" dir="auto" title={t.label}>
                          {t.label}
                        </span>
                        {member && <Avatar member={member} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
        <div className="ui-pcc__fold" inert={!open}>
          <div className="ui-pcc__clip">
            <div className="ui-pcc__foot">
              <span className="ui-pcc__caption" aria-live="polite">
                <span key={captionKey} dir="auto">
                  {caption}
                </span>
              </span>
              {action && (
                <button type="button" className="ui-pcc__action" title={action.label} onClick={action.onClick}>
                  <span className="ui-pcc__action-text">{action.label}</span>
                  <Arrow />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const CSS = `.ui-pcc{--ui-pcc-card: #ffffff;--ui-pcc-ink: rgba(0, 0, 0, 0.88);--ui-pcc-strong: #000000;--ui-pcc-text: rgba(0, 0, 0, 0.61);--ui-pcc-muted: rgba(0, 0, 0, 0.45);--ui-pcc-faint: rgba(0, 0, 0, 0.27);--ui-pcc-icon: rgba(0, 0, 0, 0.447);--ui-pcc-line: rgba(0, 0, 0, 0.06);--ui-pcc-fill: rgba(0, 0, 0, 0.06);--ui-pcc-wash: rgba(0, 0, 0, 0.03);--ui-pcc-ring: rgba(0, 0, 0, 0.08);--ui-pcc-ring-hot: rgba(0, 0, 0, 0.2);--ui-pcc-accent: rgba(0, 96, 226, 0.765);--ui-pcc-primary: rgba(0, 0, 0, 0.88);--ui-pcc-on-primary: #fcfcfc;--ui-pcc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-pcc-focus: rgba(0, 96, 226, 0.35);--ui-pcc-ease: cubic-bezier(0.22, 1, 0.36, 1);--ui-pcc-time: 520ms;box-sizing: border-box;width: 100%;max-width: 320px;container-type: inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-pcc-ink);text-align: left;-webkit-font-smoothing: antialiased}.ui-pcc *, .ui-pcc *::before, .ui-pcc *::after{box-sizing: border-box}:where(.ui-pcc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}.ui-pcc button:focus-visible{outline: 2px solid var(--ui-pcc-focus);outline-offset: 1px}:where(.ui-pcc) svg{display: block;flex: none}.ui-pcc b{font-weight: 500;color: var(--ui-pcc-ink)}.ui-pcc [data-tone="red"]{--ui-pcc-tag: #d93d42;--ui-pcc-tag-bg: rgba(229, 72, 77, 0.08)}.ui-pcc [data-tone="amber"]{--ui-pcc-tag: #a86f00;--ui-pcc-tag-bg: rgba(232, 162, 12, 0.1)}.ui-pcc [data-tone="green"]{--ui-pcc-tag: #1a9a52;--ui-pcc-tag-bg: rgba(26, 154, 82, 0.08)}.ui-pcc [data-tone="blue"]{--ui-pcc-tag: rgba(0, 96, 226, 0.9);--ui-pcc-tag-bg: rgba(0, 96, 226, 0.06)}.ui-pcc [data-tone="violet"]{--ui-pcc-tag: #5b5bd6;--ui-pcc-tag-bg: rgba(91, 91, 214, 0.08)}.ui-pcc [data-tone="gray"]{--ui-pcc-tag: rgba(0, 0, 0, 0.61);--ui-pcc-tag-bg: rgba(0, 0, 0, 0.05)}.ui-pcc__card{border-radius: 10px;background: var(--ui-pcc-card);box-shadow: var(--ui-pcc-shadow)}.ui-pcc__fold{display: grid;grid-template-rows: 0fr;opacity: 0;transition: grid-template-rows var(--ui-pcc-time) var(--ui-pcc-ease), opacity 260ms ease}.ui-pcc__fold > *{min-height: 0;overflow: hidden}.ui-pcc[data-open] > .ui-pcc__card > .ui-pcc__fold, .ui-pcc__fold--status[data-open]{grid-template-rows: 1fr;opacity: 1;transition: grid-template-rows var(--ui-pcc-time) var(--ui-pcc-ease), opacity 380ms ease 120ms}.ui-pcc__head{position: relative;display: flex;align-items: center;gap: 10px;padding: 12px}.ui-pcc__toggle{position: absolute;inset: 0;border-radius: 10px}.ui-pcc__head > :not(.ui-pcc__toggle){position: relative;pointer-events: none}.ui-pcc[data-open] :is(.ui-pcc__status, .ui-pcc__member), .ui-pcc__progress[data-live] .ui-pcc__seg{pointer-events: auto}.ui-pcc__progress{display: grid;flex: none;place-items: center;width: 32px;height: 32px}.ui-pcc__progress > *{grid-area: 1 / 1}.ui-pcc__seg{fill: none;stroke: var(--ui-pcc-ring);stroke-width: 3;stroke-linecap: round;cursor: pointer;transition: stroke 220ms ease, stroke-width 240ms var(--ui-pcc-ease), opacity 220ms ease}.ui-pcc__seg[data-done]{stroke: var(--ui-pcc-accent)}.ui-pcc__seg[data-hot]{stroke-width: 4.25;stroke: var(--ui-pcc-ring-hot)}.ui-pcc__seg[data-done][data-hot]{stroke: var(--ui-pcc-accent)}.ui-pcc__seg[data-dim]{opacity: 0.3}.ui-pcc__num{font-size: 12px;font-weight: 500;line-height: 1;color: var(--ui-pcc-strong);font-variant-numeric: tabular-nums;pointer-events: none;animation: ui-pcc-num 320ms var(--ui-pcc-ease) both}.ui-pcc__titles{display: grid;grid-template-columns: minmax(0, 1fr);flex: 1;min-width: 0}.ui-pcc__name{overflow: hidden;text-align: start;font-size: 13px;line-height: 20px;font-weight: 500;color: var(--ui-pcc-strong);white-space: nowrap;text-overflow: ellipsis}.ui-pcc__sub{display: flex;align-items: center;gap: 6px;min-width: 0;height: 20px;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-pcc-muted);white-space: nowrap}.ui-pcc__status{display: inline-flex;flex: 0 1 auto;min-width: 0;max-width: 100%;align-items: center;gap: 5px;height: 20px;padding: 0 6px 0 5px;border-radius: 5px;background: var(--ui-pcc-tag-bg);font-size: 12px;line-height: 16px;font-weight: 500;color: var(--ui-pcc-tag);transition: box-shadow 160ms ease}.ui-pcc[data-open] .ui-pcc__status:hover, .ui-pcc__status[aria-expanded="true"]{box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--ui-pcc-tag) 35%, transparent)}.ui-pcc__status-text{min-width: 0;overflow: hidden;text-overflow: ellipsis;white-space: nowrap}.ui-pcc__due{flex: 0 1 auto;min-width: 0;overflow: hidden;text-overflow: ellipsis;font-variant-numeric: tabular-nums}.ui-pcc__people{display: flex;flex: none}.ui-pcc__member{position: relative;border-radius: 50%;transition: transform 240ms var(--ui-pcc-ease), opacity 220ms ease}.ui-pcc__member + .ui-pcc__member{margin-left: -5px}.ui-pcc__member[data-on]{z-index: 1;transform: scale(1.1)}.ui-pcc__member[data-off]{opacity: 0.4}.ui-pcc__member[aria-pressed="true"] .ui-pcc__avatar{box-shadow: 0 0 0 1.5px var(--ui-pcc-card), 0 0 0 2.5px var(--ui-pcc-accent)}.ui-pcc__avatar{display: grid;flex: none;place-items: center;width: 20px;height: 20px;overflow: hidden;border-radius: 50%;background: hsl(var(--ui-pcc-hue) 60% 92%);box-shadow: 0 0 0 1.5px var(--ui-pcc-card);font-size: 9px;font-weight: 500;line-height: 1;color: hsl(var(--ui-pcc-hue) 40% 36%);transition: box-shadow 200ms ease}.ui-pcc__avatar img{width: 100%;height: 100%;object-fit: cover}.ui-pcc__more{position: relative;margin-left: -5px;padding: 0 3px;width: auto;min-width: 20px;border-radius: 10px;background: var(--ui-pcc-fill);color: var(--ui-pcc-text);font-variant-numeric: tabular-nums}.ui-pcc[data-open] .ui-pcc__more{pointer-events: auto}.ui-pcc__body{padding: 0 12px}.ui-pcc__options{display: flex;gap: 4px;margin: -2px -12px 0;padding: 3px 12px 12px;overflow-x: auto;scrollbar-width: none}.ui-pcc__options::-webkit-scrollbar{display: none}.ui-pcc__option{display: inline-flex;flex: none;align-items: center;gap: 5px;height: 24px;padding: 2px 7px 2px 6px;border-radius: 6px;box-shadow: inset 0 0 0 0.5px var(--ui-pcc-line);font-size: 12px;line-height: 16px;font-weight: 500;color: var(--ui-pcc-text);white-space: nowrap;transition: background-color 120ms ease-out, color 120ms ease-out;max-width: 100%}.ui-pcc__option svg{color: var(--ui-pcc-tag)}.ui-pcc__dot{flex: none;width: 6px;height: 6px;border-radius: 1.5px;background: var(--ui-pcc-tag)}.ui-pcc__option-text{min-width: 0;overflow: hidden;text-overflow: ellipsis}.ui-pcc__option:hover{background: var(--ui-pcc-wash);color: var(--ui-pcc-ink)}.ui-pcc__option[aria-checked="true"]{background: var(--ui-pcc-fill);color: var(--ui-pcc-ink)}.ui-pcc__tasks{max-height: 352px;margin: 0 -6px;padding: 6px 6px;border-top: 0.5px solid transparent;overflow-y: auto;overscroll-behavior: contain;background: linear-gradient(var(--ui-pcc-line), var(--ui-pcc-line)) 6px 0 / calc(100% - 12px) 0.5px no-repeat border-box;list-style: none}.ui-pcc__task{display: flex;align-items: center;gap: 10px;width: calc(100% + 12px);height: 32px;margin: 0 -6px;padding: 0 6px;border-radius: 6px;color: var(--ui-pcc-ink);transition: background-color 90ms ease-out, color 200ms ease, opacity 220ms ease}.ui-pcc__task[data-hot]{background: var(--ui-pcc-wash)}.ui-pcc__task[data-dim]{opacity: 0.35}.ui-pcc__label{flex: 1;min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis;text-align: start}.ui-pcc__task .ui-pcc__avatar{width: 18px;height: 18px;font-size: 8px;opacity: 0;transform: translateX(4px);transition: opacity 200ms ease, transform 240ms var(--ui-pcc-ease)}.ui-pcc__task:is([data-hot], :focus-visible) .ui-pcc__avatar{opacity: 1;transform: none}.ui-pcc__ring{fill: none;stroke: var(--ui-pcc-faint);stroke-width: 1.1;transition: stroke 160ms ease}.ui-pcc__task[data-hot] .ui-pcc__ring{stroke: var(--ui-pcc-icon)}.ui-pcc__disc{fill: var(--ui-pcc-accent);transform-origin: 8px 8px;transform: scale(0);transition: transform 340ms var(--ui-pcc-ease)}.ui-pcc__tick{fill: none;stroke: #ffffff;stroke-width: 1.5;stroke-linecap: round;stroke-linejoin: round;stroke-dasharray: 9;stroke-dashoffset: 9;transition: stroke-dashoffset 280ms var(--ui-pcc-ease) 80ms}.ui-pcc__task[aria-checked="true"] .ui-pcc__disc{transform: scale(1)}.ui-pcc__task[aria-checked="true"] .ui-pcc__tick{stroke-dashoffset: 0}.ui-pcc__task[aria-checked="true"]{color: var(--ui-pcc-muted)}.ui-pcc__foot{display: flex;align-items: center;gap: 8px;height: 44px;padding: 0 8px 0 12px;border-top: 0.5px solid var(--ui-pcc-line)}.ui-pcc__caption{flex: 1;min-width: 0;overflow: hidden;text-align: start;font-size: 12px;line-height: 16px;color: var(--ui-pcc-muted);white-space: nowrap;text-overflow: ellipsis;font-variant-numeric: tabular-nums}.ui-pcc__caption > span{display: inline-block;animation: ui-pcc-in 280ms var(--ui-pcc-ease) both}.ui-pcc__action{display: inline-flex;align-items: center;gap: 4px;flex: 0 1 auto;min-width: 0;max-width: 60%;height: 28px;padding: 0 7px 0 10px;border-radius: 6px;background: var(--ui-pcc-primary);font-size: 13px;line-height: 20px;font-weight: 500;color: var(--ui-pcc-on-primary);white-space: nowrap;transition: opacity 160ms ease}.ui-pcc__action-text{min-width: 0;overflow: hidden;text-overflow: ellipsis}.ui-pcc__action:hover{opacity: 0.9}.ui-pcc__action svg{transition: transform 220ms var(--ui-pcc-ease)}.ui-pcc__action:hover svg{transform: translateX(2px)}@keyframes ui-pcc-in{from{opacity: 0;transform: translateY(3px)}}@keyframes ui-pcc-num{from{opacity: 0;transform: scale(0.8)}}@container (max-width: 290px){.ui-pcc__due-word{display: none}.ui-pcc__member + .ui-pcc__member{margin-left: -8px}.ui-pcc__head{gap: 8px;padding: 10px}.ui-pcc__body{padding: 0 10px}.ui-pcc__sub{gap: 4px}.ui-pcc__status{padding: 0 5px 0 4px}.ui-pcc__options{margin: -2px -10px 0;padding: 3px 10px 10px}.ui-pcc__option{padding: 2px 6px}.ui-pcc__dot{display: none}.ui-pcc__foot{padding: 0 8px 0 10px}}@media (pointer: coarse){.ui-pcc__task{height: 38px}.ui-pcc__task .ui-pcc__avatar{opacity: 1;transform: none}.ui-pcc__option{height: 32px;padding: 0 7px 0 6px}.ui-pcc__foot{height: 52px}.ui-pcc__action{height: 34px}}@media (prefers-reduced-motion: reduce){.ui-pcc *, .ui-pcc *::before, .ui-pcc *::after{animation: none !important;transition: none !important}}:where([data-reduce="1"]) .ui-pcc *, :where([data-reduce="1"]) .ui-pcc *::before, :where([data-reduce="1"]) .ui-pcc *::after{animation: none !important;transition: none !important}:where(.dark, [data-theme="dark"]) .ui-pcc{--ui-pcc-card: #1c1c1e;--ui-pcc-ink: rgba(255, 255, 255, 0.9);--ui-pcc-strong: #ffffff;--ui-pcc-text: rgba(255, 255, 255, 0.62);--ui-pcc-muted: rgba(255, 255, 255, 0.46);--ui-pcc-faint: rgba(255, 255, 255, 0.3);--ui-pcc-icon: rgba(255, 255, 255, 0.5);--ui-pcc-line: rgba(255, 255, 255, 0.08);--ui-pcc-fill: rgba(255, 255, 255, 0.08);--ui-pcc-wash: rgba(255, 255, 255, 0.04);--ui-pcc-ring: rgba(255, 255, 255, 0.1);--ui-pcc-ring-hot: rgba(255, 255, 255, 0.26);--ui-pcc-accent: #4d8dff;--ui-pcc-primary: rgba(255, 255, 255, 0.9);--ui-pcc-on-primary: #1c1c1e;--ui-pcc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-pcc-focus: rgba(77, 141, 255, 0.5)}:where(.dark, [data-theme="dark"]) .ui-pcc__avatar{background: hsl(var(--ui-pcc-hue) 26% 26%);color: hsl(var(--ui-pcc-hue) 60% 82%)}:where(.dark, [data-theme="dark"]) .ui-pcc [data-tone="red"]{--ui-pcc-tag: #ff8a8d;--ui-pcc-tag-bg: rgba(229, 72, 77, 0.14)}:where(.dark, [data-theme="dark"]) .ui-pcc [data-tone="amber"]{--ui-pcc-tag: #f5c264;--ui-pcc-tag-bg: rgba(232, 162, 12, 0.14)}:where(.dark, [data-theme="dark"]) .ui-pcc [data-tone="green"]{--ui-pcc-tag: #5fd394;--ui-pcc-tag-bg: rgba(26, 154, 82, 0.14)}:where(.dark, [data-theme="dark"]) .ui-pcc [data-tone="blue"]{--ui-pcc-tag: #8fb6ff;--ui-pcc-tag-bg: rgba(77, 141, 255, 0.14)}:where(.dark, [data-theme="dark"]) .ui-pcc [data-tone="violet"]{--ui-pcc-tag: #ababf5;--ui-pcc-tag-bg: rgba(91, 91, 214, 0.18)}:where(.dark, [data-theme="dark"]) .ui-pcc [data-tone="gray"]{--ui-pcc-tag: rgba(255, 255, 255, 0.62);--ui-pcc-tag-bg: rgba(255, 255, 255, 0.08)}`;

/* Demo: the card opens and closes on its own every 3.4 s until you point at it, touch it or tab into it. */

const DEMO_CSS = `.pc-demo{grid-template-columns:min(320px,100%);place-content:start center;width:100%;height:300px;display:grid}@media (width<=760px){.pc-demo{height:auto}}`;

const TASKS: ProjectTask[] = [
  { id: "welcome", label: "Welcome screen", done: true, assignee: "Mara" },
  { id: "workspace", label: "Workspace setup", done: true, assignee: "Jonas" },
  { id: "invite", label: "Invite teammates", done: true, assignee: "Mara" },
  { id: "checklist", label: "First-run checklist", assignee: "Priya" },
  { id: "emails", label: "Lifecycle emails", assignee: "Jonas" },
];
const MEMBERS: ProjectMember[] = [{ name: "Mara" }, { name: "Jonas" }, { name: "Priya" }];

export function Demo() {
  const [open, setOpen] = useState(false),
    touched = useRef(false);
  useEffect(() => {
    let interval = 0;
    const flip = () => {
        touched.current || setOpen((o) => !o);
      },
      start = window.setTimeout(() => {
        flip(), (interval = window.setInterval(flip, 3400));
      }, 700);
    return () => {
      window.clearTimeout(start), window.clearInterval(interval);
    };
  }, []);
  const touch = () => (touched.current = true);
  return (
    <div className="pc-demo" onPointerEnter={touch} onPointerDownCapture={touch} onKeyDownCapture={touch} onFocusCapture={touch}>
      <style href="ui-project-card-clean-demo" precedence="default">{DEMO_CSS}</style>
      <ProjectCard title="Onboarding flow" tasks={TASKS} status="progress" due="Oct 24" members={MEMBERS} action={{ label: "Open", onClick: () => {} }} open={open} onOpenChange={setOpen} />
    </div>
  );
}
