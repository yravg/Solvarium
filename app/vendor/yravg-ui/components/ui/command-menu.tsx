// Command menu: one search field to find and run tool actions (lettermark logos, Alt/Option 1-5) and everyday commands.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-command-menu { width: 100%; max-width: 560px; font-family: var(--font); color: var(--ink); border: 1px solid var(--line); border-radius: 16px;
  background: var(--surface); box-shadow: 0 30px 60px -28px rgba(0,0,0,.5); overflow: hidden; animation: yr-command-menu-in 380ms cubic-bezier(.22,1,.36,1); }
.yr-command-menu__search { display: flex; align-items: center; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--line); color: var(--ink-faint); }
.yr-command-menu__input { flex: 1; border: 0; outline: 0; background: transparent; color: var(--ink); font: inherit; font-size: 15px; }
.yr-command-menu__input::placeholder { color: var(--ink-faint); }
.yr-command-menu__kbd { font-family: var(--mono); font-size: 11px; padding: 2px 6px; border-radius: 6px; border: 1px solid var(--line);
  color: var(--ink-dim); background: color-mix(in srgb, var(--ink) 4%, transparent); white-space: nowrap; }
.yr-command-menu__list { list-style: none; margin: 0; padding: 6px; max-height: 420px; overflow: auto; }
.yr-command-menu__group { padding: 10px 10px 4px; font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--ink-faint); }
.yr-command-menu__item { position: relative; display: flex; align-items: center; gap: 12px; padding: 9px 10px; border-radius: 10px; cursor: pointer; font-size: 14px;
  animation: yr-command-menu-rise 320ms cubic-bezier(.22,1,.36,1) both; animation-delay: calc(var(--i) * 22ms); }
.yr-command-menu__item::before { content: ""; position: absolute; inset: 0; border-radius: inherit; background: color-mix(in srgb, var(--accent) 13%, transparent);
  opacity: 0; transform: scale(.97); transition: opacity 140ms ease, transform 240ms cubic-bezier(.22,1,.36,1); }
.yr-command-menu__item[data-active]::before { opacity: 1; transform: none; }
.yr-command-menu__item > * { position: relative; }
.yr-command-menu__item[data-ran] { animation: yr-command-menu-ran 520ms cubic-bezier(.34,1.56,.64,1); }
.yr-command-menu__logo { display: grid; place-items: center; width: 26px; height: 26px; flex: none; border-radius: 7px; color: #fff; font-weight: 700; font-size: 13px; }
.yr-command-menu__icon { display: grid; place-items: center; width: 26px; height: 26px; flex: none; border-radius: 7px; color: var(--ink-dim);
  background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-command-menu__sub { color: var(--ink-faint); font-size: 12px; }
.yr-command-menu__item .yr-command-menu__kbd { margin-left: auto; }
.yr-command-menu__item mark { background: none; color: var(--accent); font-weight: 600; }
.yr-command-menu__empty { padding: 28px; text-align: center; font-size: 13px; color: var(--ink-faint); }
.yr-command-menu__foot { display: flex; align-items: center; gap: 14px; padding: 10px 14px; border-top: 1px solid var(--line); font-size: 12px; color: var(--ink-faint); }
.yr-command-menu__status { margin-left: auto; color: var(--ok); animation: yr-command-menu-rise 300ms cubic-bezier(.22,1,.36,1); }
.yr-command-menu--reduced, .yr-command-menu--reduced * { animation: none !important; transition: none !important; }
@keyframes yr-command-menu-in { from { opacity: 0; transform: translateY(10px) scale(.98); } }
@keyframes yr-command-menu-rise { from { opacity: 0; transform: translateY(5px); } }
@keyframes yr-command-menu-ran { 40% { transform: scale(.97); } }
`;

export type Command = {
  id: string;
  label: string;
  group: string;
  hint?: string;
  /** Lettermark tile for a tool: letter and colour */
  mark?: { letter: string; color: string };
  icon?: ReactNode;
  /** 1-5: runs with Alt (Option on Mac) plus this digit; Ctrl/Cmd digits belong to the browser's tab switching */
  digit?: number;
  run: () => void;
};

export type CommandMenuProps = { commands: Command[]; placeholder?: string; footer?: ReactNode };

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

function Match({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return <>{text.slice(0, at)}<mark>{text.slice(at, at + query.length)}</mark>{text.slice(at + query.length)}</>;
}

export function CommandMenu({ commands, placeholder = "Search tools and commands", footer }: CommandMenuProps) {
  useCss("command-menu", CSS);
  const reduced = useReducedMotion();
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [ran, setRan] = useState<string | null>(null);
  const mod = isMac() ? "⌥" : "Alt";

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => commands.filter((c) => (c.label + " " + c.group).toLowerCase().includes(q)), [commands, q]);
  const groups = [...new Set(shown.map((c) => c.group))];
  const ordered = groups.flatMap((g) => shown.filter((c) => c.group === g));

  const run = (c: Command) => {
    c.run();
    setRan(c.id);
    setTimeout(() => setRan((r) => (r === c.id ? null : r)), 600);
  };

  useEffect(() => {
    listRef.current?.querySelector("[data-active]")?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const key = (e: React.KeyboardEvent) => {
    const n = ordered.length;
    // match e.code: Option changes e.key on Mac
    const digit = /^Digit[1-5]$/.test(e.code) ? Number(e.code.slice(5)) : 0;
    if (e.altKey && !e.ctrlKey && !e.metaKey && digit) {
      const c = commands.find((x) => x.digit === digit);
      if (c) { e.preventDefault(); run(c); }
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && n) {
      e.preventDefault();
      setActive((a) => (a + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
    } else if (e.key === "Enter" && ordered[active]) {
      e.preventDefault();
      run(ordered[active]);
    } else if (e.key === "Escape" && query) {
      e.preventDefault();
      setQuery("");
      setActive(0);
    }
  };

  let row = 0;
  return (
    <div className={cx("yr-command-menu", reduced && "yr-command-menu--reduced")} onKeyDown={key}>
      <div className="yr-command-menu__search">
        <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true"><circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M14 14l4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        <input className="yr-command-menu__input" role="combobox" aria-expanded="true" aria-controls={`${id}-list`} aria-label="Command search"
          aria-activedescendant={ordered.length ? `${id}-c${active}` : undefined} placeholder={placeholder} value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(0); }} />
        <span className="yr-command-menu__kbd">Esc</span>
      </div>
      <ul ref={listRef} id={`${id}-list`} className="yr-command-menu__list" role="listbox" aria-label="Commands" key={q}>
        {groups.map((g) => (
          <li key={g} role="presentation">
            <div className="yr-command-menu__group" aria-hidden="true">{g}</div>
            <ul role="group" aria-label={g} style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {shown.filter((c) => c.group === g).map((c) => {
                const i = row++;
                return (
                  <li key={c.id} id={`${id}-c${i}`} role="option" aria-selected={i === active} className="yr-command-menu__item"
                    data-active={i === active ? "" : undefined} data-ran={ran === c.id ? "" : undefined} style={{ ["--i" as string]: i }}
                    onMouseMove={() => setActive(i)} onClick={() => run(c)}>
                    {c.mark ? <span className="yr-command-menu__logo" style={{ background: c.mark.color }} aria-hidden="true">{c.mark.letter}</span>
                      : <span className="yr-command-menu__icon" aria-hidden="true">{c.icon}</span>}
                    <span><Match text={c.label} query={q} />{c.hint && <span className="yr-command-menu__sub"> · {c.hint}</span>}</span>
                    {c.digit && <kbd className="yr-command-menu__kbd" aria-label={`${mod === "⌥" ? "Option" : "Alt"} ${c.digit}`}>{mod} {c.digit}</kbd>}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
        {!ordered.length && <li className="yr-command-menu__empty" role="presentation">Nothing found for "{query}"</li>}
      </ul>
      <div className="yr-command-menu__foot">
        <span><span className="yr-command-menu__kbd">↑↓</span> move</span>
        <span><span className="yr-command-menu__kbd">Enter</span> run</span>
        {footer}
      </div>
    </div>
  );
}

const svg = (d: string) => (
  <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);

export function Demo() {
  const [last, setLast] = useState("");
  const tool = (id: string, label: string, hint: string, letter: string, color: string, digit: number): Command =>
    ({ id, label, hint, group: "Tools", mark: { letter, color }, digit, run: () => setLast(label) });
  const cmd = (id: string, label: string, d: string): Command => ({ id, label, group: "Commands", icon: svg(d), run: () => setLast(label) });
  const commands: Command[] = [
    tool("nw", "Create Northwind ticket", "Northwind", "N", "#6d5bd0", 1),
    tool("ct", "Post to Contoso channel", "Contoso", "C", "#2f8f6f", 2),
    tool("fb", "Open Fabrikam board", "Fabrikam", "F", "#d0663a", 3),
    tool("ts", "Search Tailspin docs", "Tailspin", "T", "#2f6fd0", 4),
    tool("lw", "Start Litware call", "Litware", "L", "#b0457e", 5),
    cmd("new", "New document", "M4 2h5l3 3v9H4zM9 2v3h3"),
    cmd("inv", "Invite teammate", "M6 7a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM1.5 14c.5-3 2.4-4.5 4.5-4.5s4 1.5 4.5 4.5M12.5 5v4M10.5 7h4"),
    cmd("theme", "Switch theme", "M8 2a6 6 0 100 12A6 6 0 008 2zM8 2v12"),
    cmd("set", "Open settings", "M8 10a2 2 0 100-4 2 2 0 000 4zM8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"),
    cmd("out", "Sign out", "M6 14H3V2h3M10 11l3-3-3-3M13 8H6"),
  ];
  return (
    <div style={{ width: 520, padding: 8 }}>
      <CommandMenu commands={commands} footer={last && <span key={last} className="yr-command-menu__status" role="status">Ran {last}</span>} />
    </div>
  );
}
