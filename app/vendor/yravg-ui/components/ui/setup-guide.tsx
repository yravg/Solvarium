// Setup guide: an onboarding panel with a progress bar and collapsible task groups whose tasks strike through when done.
import { useEffect, useId, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-setup-guide { width: 100%; max-width: 420px; box-sizing: border-box; border: 1px solid var(--line); border-radius: 18px; background: var(--surface); color: var(--ink); font-family: var(--font);
  box-shadow: 0 24px 50px -32px rgba(0,0,0,.5); overflow: hidden; }
.yr-setup-guide__head { padding: 18px 20px 16px; border-bottom: 1px solid var(--line); }
.yr-setup-guide__title { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.yr-setup-guide__title h3 { margin: 0; font-size: 16px; font-weight: 650; }
.yr-setup-guide__pct { font-size: 13px; font-weight: 600; color: var(--ink-dim); font-variant-numeric: tabular-nums; }
.yr-setup-guide__sub { margin: 4px 0 12px; font-size: 13px; color: var(--ink-dim); }
.yr-setup-guide__track { height: 8px; border-radius: 99px; background: var(--track); overflow: hidden; }
.yr-setup-guide__fill { height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--accent), color-mix(in srgb, var(--accent) 60%, var(--ok)));
  transform-origin: left; transition: transform 700ms cubic-bezier(.22,1,.36,1); animation: yr-setup-guide-grow 900ms cubic-bezier(.22,1,.36,1); }
.yr-setup-guide[data-complete] .yr-setup-guide__fill { background: var(--ok); }
.yr-setup-guide__group { border-bottom: 1px solid var(--line); }
.yr-setup-guide__group:last-child { border-bottom: 0; }
.yr-setup-guide__toggle { display: flex; align-items: center; gap: 12px; width: 100%; padding: 14px 20px; border: 0; background: transparent; color: var(--ink); font: inherit; text-align: left; cursor: pointer;
  transition: background 140ms ease; }
.yr-setup-guide__toggle:hover { background: color-mix(in srgb, var(--ink) 3%, transparent); }
.yr-setup-guide__toggle:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.yr-setup-guide__ring { flex: none; width: 26px; height: 26px; }
.yr-setup-guide__ring circle:last-child { transition: stroke-dashoffset 600ms cubic-bezier(.22,1,.36,1), stroke 300ms ease; }
.yr-setup-guide__gname { font-size: 14px; font-weight: 600; }
.yr-setup-guide__gcount { display: block; font-size: 12px; font-weight: 400; color: var(--ink-faint); }
.yr-setup-guide__chev { margin-left: auto; color: var(--ink-faint); transition: transform 360ms cubic-bezier(.22,1,.36,1); }
.yr-setup-guide__toggle[aria-expanded="true"] .yr-setup-guide__chev { transform: rotate(180deg); }
.yr-setup-guide__panel { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 420ms cubic-bezier(.22,1,.36,1); }
.yr-setup-guide__panel[data-open] { grid-template-rows: 1fr; }
.yr-setup-guide__panel > div { overflow: hidden; }
.yr-setup-guide__tasks { list-style: none; margin: 0; padding: 0 12px 12px; }
.yr-setup-guide__task { display: flex; align-items: center; gap: 12px; padding: 8px; border-radius: 10px; transition: background 140ms ease; }
.yr-setup-guide__task:hover { background: color-mix(in srgb, var(--ink) 4%, transparent); }
.yr-setup-guide__check { position: relative; flex: none; width: 22px; height: 22px; margin: 0; appearance: none; border: 1.5px solid var(--line-strong); border-radius: 99px; cursor: pointer;
  transition: background 220ms ease, border-color 220ms ease, transform 300ms cubic-bezier(.34,1.56,.64,1); }
.yr-setup-guide__check:hover { border-color: var(--accent); }
.yr-setup-guide__check:active { transform: scale(.85); }
.yr-setup-guide__check:checked { background: var(--accent); border-color: var(--accent); }
.yr-setup-guide__check::after { content: ""; position: absolute; left: 6.5px; top: 3px; width: 5px; height: 10px; border: solid #fff; border-width: 0 2px 2px 0; transform: rotate(45deg) scale(0);
  transition: transform 320ms cubic-bezier(.34,1.56,.64,1); }
.yr-setup-guide__check:checked::after { transform: rotate(45deg) scale(1); }
.yr-setup-guide__check:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-setup-guide__text { flex: 1; min-width: 0; }
.yr-setup-guide__label { display: inline; font-size: 14px; cursor: pointer; background: linear-gradient(currentColor, currentColor) no-repeat 0 55% / 0 1.5px;
  transition: background-size 420ms cubic-bezier(.22,1,.36,1), color 300ms ease; }
.yr-setup-guide__task[data-done] .yr-setup-guide__label { background-size: 100% 1.5px; color: var(--ink-faint); }
.yr-setup-guide__hint { display: block; margin-top: 2px; font-size: 12px; color: var(--ink-faint); }
.yr-setup-guide__go { flex: none; padding: 5px 10px; border-radius: 8px; border: 1px solid var(--line-strong); background: transparent; color: var(--ink); font: inherit; font-size: 12px; cursor: pointer;
  transition: opacity 200ms ease, transform 160ms ease; }
.yr-setup-guide__go:active { transform: scale(.95); }
.yr-setup-guide__go:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-setup-guide__task[data-done] .yr-setup-guide__go { opacity: 0; pointer-events: none; }
.yr-setup-guide__done { display: flex; align-items: center; gap: 10px; padding: 14px 20px; font-size: 14px; color: var(--ok); font-weight: 600; animation: yr-setup-guide-in 420ms cubic-bezier(.22,1,.36,1); }
.yr-setup-guide--reduced * { animation: none !important; transition: none !important; }
@keyframes yr-setup-guide-grow { from { transform: scaleX(0); } }
@keyframes yr-setup-guide-in { from { opacity: 0; transform: translateY(-6px); } }
`;

export type Task = { id: string; label: string; hint?: string; action?: string };
export type TaskGroup = { id: string; title: string; tasks: Task[] };
export type SetupGuideProps = {
  title?: string;
  groups: TaskGroup[];
  done: string[];
  onToggle: (taskId: string, done: boolean) => void;
  /** Runs a task's action button, for example opening the invite dialog */
  onAction?: (taskId: string) => void;
};

function Ring({ value }: { value: number }) {
  const c = 2 * Math.PI * 10;
  return (
    <svg className="yr-setup-guide__ring" viewBox="0 0 26 26" aria-hidden="true">
      <circle cx="13" cy="13" r="10" fill="none" stroke="var(--track)" strokeWidth="3" />
      <circle cx="13" cy="13" r="10" fill="none" stroke={value >= 1 ? "var(--ok)" : "var(--accent)"} strokeWidth="3" strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - value)} transform="rotate(-90 13 13)" />
    </svg>
  );
}

export function SetupGuide({ title = "Set up your workspace", groups, done, onToggle, onAction }: SetupGuideProps) {
  useCss("setup-guide", CSS);
  const reduced = useReducedMotion();
  const id = useId();
  const firstOpen = groups.find((g) => g.tasks.some((t) => !done.includes(t.id)))?.id;
  const [open, setOpen] = useState<string[]>(firstOpen ? [firstOpen] : []);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const total = groups.reduce((s, g) => s + g.tasks.length, 0);
  const count = done.length;
  const pct = total ? count / total : 0;

  const complete = groups.filter((g) => g.tasks.every((t) => done.includes(t.id))).map((g) => g.id);
  const prev = useRef(complete);
  // when a group gets finished, fold it away and open the next unfinished one
  useEffect(() => {
    const newly = complete.filter((g) => !prev.current.includes(g));
    prev.current = complete;
    if (!newly.length) return;
    const next = groups.find((g) => !complete.includes(g.id));
    timer.current = setTimeout(() => setOpen((o) => [...o.filter((x) => !newly.includes(x)), ...(next && !o.includes(next.id) ? [next.id] : [])]), reduced ? 0 : 700);
  }, [complete.join()]);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <section className={cx("yr-setup-guide", reduced && "yr-setup-guide--reduced")} data-complete={count === total || undefined} aria-labelledby={`${id}-t`}>
      <div className="yr-setup-guide__head">
        <div className="yr-setup-guide__title"><h3 id={`${id}-t`}>{title}</h3><span className="yr-setup-guide__pct">{Math.round(pct * 100)}%</span></div>
        <p className="yr-setup-guide__sub" aria-live="polite">{count === total ? "Everything is in place." : `${count} of ${total} tasks done`}</p>
        <div className="yr-setup-guide__track" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={count}>
          <div className="yr-setup-guide__fill" style={{ transform: `scaleX(${pct})` }} />
        </div>
      </div>
      {groups.map((g) => {
        const n = g.tasks.filter((t) => done.includes(t.id)).length;
        const isOpen = open.includes(g.id);
        return (
          <div key={g.id} className="yr-setup-guide__group">
            <button type="button" className="yr-setup-guide__toggle" aria-expanded={isOpen} aria-controls={`${id}-${g.id}`}
              onClick={() => setOpen((o) => (isOpen ? o.filter((x) => x !== g.id) : [...o, g.id]))}>
              <Ring value={n / g.tasks.length} />
              <span className="yr-setup-guide__gname">{g.title}<span className="yr-setup-guide__gcount">{n === g.tasks.length ? "Done" : `${n} of ${g.tasks.length}`}</span></span>
              <svg className="yr-setup-guide__chev" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 5.5L7 9l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
            <div className="yr-setup-guide__panel" id={`${id}-${g.id}`} data-open={isOpen || undefined} inert={!isOpen || undefined}>
              <div>
                <ul className="yr-setup-guide__tasks">
                  {g.tasks.map((t) => {
                    const on = done.includes(t.id);
                    return (
                      <li key={t.id} className="yr-setup-guide__task" data-done={on || undefined}>
                        <input type="checkbox" id={`${id}-${t.id}`} className="yr-setup-guide__check" checked={on} onChange={(e) => onToggle(t.id, e.target.checked)} />
                        <div className="yr-setup-guide__text">
                          <label className="yr-setup-guide__label" htmlFor={`${id}-${t.id}`}>{t.label}</label>
                          {t.hint && <span className="yr-setup-guide__hint">{t.hint}</span>}
                        </div>
                        {t.action && <button type="button" className="yr-setup-guide__go" tabIndex={on ? -1 : 0} onClick={() => onAction?.(t.id)}>{t.action}</button>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          </div>
        );
      })}
      {count === total && (
        <div className="yr-setup-guide__done" role="status">
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="currentColor" opacity=".16" /><path d="M6 10.3l2.6 2.5L14 7.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Workspace ready
        </div>
      )}
    </section>
  );
}

const GROUPS: TaskGroup[] = [
  { id: "basics", title: "Get started", tasks: [
    { id: "profile", label: "Complete your profile", hint: "Name, photo and role" },
    { id: "brand", label: "Add your logo and colours", action: "Upload" },
    { id: "domain", label: "Verify your domain", hint: "Add one DNS record", action: "Verify" },
  ] },
  { id: "team", title: "Bring your team", tasks: [
    { id: "invite", label: "Invite three teammates", action: "Invite" },
    { id: "roles", label: "Choose who can edit billing" },
  ] },
  { id: "tools", title: "Connect your tools", tasks: [
    { id: "chat", label: "Connect Contoso chat", action: "Connect" },
    { id: "cal", label: "Sync Tailspin calendar", action: "Connect" },
    { id: "import", label: "Import last quarter's projects", hint: "CSV or Northwind export" },
  ] },
];

export function Demo() {
  const [done, setDone] = useState(["profile", "brand"]);
  const mark = (tid: string, on: boolean) => setDone((d) => (on ? [...new Set([...d, tid])] : d.filter((x) => x !== tid)));
  return (
    <div style={{ width: 420, padding: 8 }}>
      <SetupGuide groups={GROUPS} done={done} onToggle={mark} onAction={(tid) => mark(tid, true)} />
    </div>
  );
}
