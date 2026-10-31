// Prompt library: saved templates whose variables are typed straight into the sentence. The finished prompt
// assembles below as you type, and it can be used once every variable has a value.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion } from "../_shared";

const CSS = `
.yr-prompt-library { width: min(720px, 100%); box-sizing: border-box; display: grid; grid-template-columns: 210px 1fr; border-radius: 18px; border: 1px solid var(--line);
  background: var(--surface); color: var(--ink); font: 14px/1.5 var(--font); overflow: hidden; min-height: 400px; }
.yr-prompt-library__side { border-right: 1px solid var(--line); padding: 12px; display: grid; gap: 8px; align-content: start; background: color-mix(in srgb, var(--ink) 2%, transparent); }
.yr-prompt-library__search { height: 34px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 0 10px; font: 13px var(--font); outline: none; }
.yr-prompt-library__search:focus-visible { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent); }
.yr-prompt-library__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.yr-prompt-library__item { width: 100%; text-align: left; padding: 8px 10px; border-radius: 10px; border: 0; background: none; color: var(--ink-dim); font: 13px var(--font); cursor: pointer;
  transition: background 150ms, color 150ms; animation: yr-prompt-library-in 360ms cubic-bezier(.22,1,.36,1) both; animation-delay: calc(var(--i) * 50ms); }
.yr-prompt-library__item:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink); }
.yr-prompt-library__item[aria-current="true"] { background: color-mix(in srgb, var(--accent) 13%, transparent); color: var(--ink); }
.yr-prompt-library__item small { display: block; color: var(--ink-faint); font-size: 11.5px; }
.yr-prompt-library__empty { font-size: 12.5px; color: var(--ink-faint); padding: 6px 10px; }
.yr-prompt-library__main { padding: 18px 20px; display: grid; gap: 16px; align-content: start; }
.yr-prompt-library__title { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.yr-prompt-library__title h3 { margin: 0; font-size: 16px; }
.yr-prompt-library__count { font-size: 12px; color: var(--ink-faint); font-variant-numeric: tabular-nums; }
.yr-prompt-library__sentence { font-size: 17px; line-height: 2.3; margin: 0; }
.yr-prompt-library__var { font: inherit; font-size: 15px; color: var(--accent); background: color-mix(in srgb, var(--accent) 9%, transparent); border: 0; border-bottom: 2px dashed var(--accent);
  border-radius: 6px 6px 0 0; padding: 2px 6px; margin: 0 2px; outline: none; min-width: 3ch; transition: background 200ms, border-color 200ms; }
.yr-prompt-library__var::placeholder { color: color-mix(in srgb, var(--accent) 55%, transparent); }
.yr-prompt-library__var:focus { background: color-mix(in srgb, var(--accent) 16%, transparent); border-bottom-style: solid; }
.yr-prompt-library__var[data-filled] { border-bottom-style: solid; color: var(--ink); }
.yr-prompt-library__meter { height: 4px; border-radius: 99px; background: var(--track); overflow: hidden; }
.yr-prompt-library__meter i { display: block; height: 100%; background: var(--accent); border-radius: inherit; transition: width 500ms cubic-bezier(.34,1.56,.64,1); }
.yr-prompt-library__label { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-faint); margin-bottom: 6px; }
.yr-prompt-library__preview { margin: 0; padding: 12px 14px; border-radius: 12px; background: color-mix(in srgb, var(--ink) 4%, transparent); font: 13px/1.7 var(--mono); color: var(--ink-dim); white-space: pre-wrap; }
.yr-prompt-library__val { color: var(--ink); background: color-mix(in srgb, var(--ok) 18%, transparent); border-radius: 4px; padding: 0 2px; animation: yr-prompt-library-flash 700ms ease both; }
.yr-prompt-library__hole { display: inline-block; padding: 0 6px; border: 1px dashed var(--line-strong); border-radius: 5px; color: var(--ink-faint); line-height: 1.4; }
.yr-prompt-library__foot { display: flex; align-items: center; gap: 12px; }
.yr-prompt-library__use { display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 16px; border-radius: 11px; border: 0; background: var(--accent); color: var(--on-accent, #fff);
  font: 600 13.5px var(--font); cursor: pointer; transition: opacity 200ms, transform 240ms cubic-bezier(.34,1.56,.64,1), background 200ms; }
.yr-prompt-library__use:hover:not(:disabled) { transform: translateY(-1px); }
.yr-prompt-library__use:active:not(:disabled) { transform: scale(.95); }
.yr-prompt-library__use:disabled { opacity: .4; cursor: not-allowed; }
.yr-prompt-library__use[data-done] { background: var(--ok); }
.yr-prompt-library__use svg { width: 16px; height: 16px; animation: yr-prompt-library-pop 360ms cubic-bezier(.34,1.56,.64,1) both; }
.yr-prompt-library__hint { font-size: 12.5px; color: var(--ink-faint); }
.yr-prompt-library button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@keyframes yr-prompt-library-in { from { opacity: 0; transform: translateX(-6px); } }
@keyframes yr-prompt-library-flash { from { background: color-mix(in srgb, var(--ok) 45%, transparent); } }
@keyframes yr-prompt-library-pop { from { transform: scale(0); } }
@media (max-width: 560px) { .yr-prompt-library { grid-template-columns: 1fr; } .yr-prompt-library__side { border-right: 0; border-bottom: 1px solid var(--line); } }
.yr-prompt-library[data-still] * { animation: none !important; transition: none !important; }
`;

export type PromptTemplate = { id: string; name: string; group: string; text: string };

export type PromptLibraryProps = {
  templates: PromptTemplate[];
  onUse: (prompt: string, template: PromptTemplate) => void;
  /** Demo only: values per template id, typed in on a loop (fill, use, next template) until someone interacts */
  autofill?: Record<string, Record<string, string>>;
};

// "{name}" in a template is a variable; split keeps them at odd indexes.
const parts = (text: string) => text.split(/\{(\w+)\}/);
const varsOf = (text: string) => parts(text).filter((_, i) => i % 2 === 1);

export function PromptLibrary({ templates, onUse, autofill }: PromptLibraryProps) {
  useCss("prompt-library", CSS);
  const reduced = useReducedMotion();
  const [query, setQuery] = useState("");
  const [sel, setSel] = useState(templates[0].id);
  const [values, setValues] = useState<Record<string, Record<string, string>>>({});
  const [used, setUsed] = useState(false);
  const [touched, setTouched] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const tpl = templates.find((t) => t.id === sel)!;
  const vals = values[sel] ?? {};
  const names = varsOf(tpl.text);
  const filled = names.filter((n) => vals[n]?.trim()).length;
  const ready = filled === names.length;
  const shownList = templates.filter((t) => (t.name + t.group).toLowerCase().includes(query.toLowerCase()));
  const finalText = parts(tpl.text).map((p, i) => (i % 2 ? vals[p] ?? "" : p)).join("");

  const set = (name: string, v: string) => { setUsed(false); setValues((all) => ({ ...all, [sel]: { ...all[sel], [name]: v } })); };

  // Demo: type the sample values into each template a letter at a time, use it, move on; stops once someone takes over.
  useEffect(() => {
    if (!autofill || touched) return;
    const ids = Object.keys(autofill);
    if (reduced) { setSel(ids[0]); Object.entries(autofill[ids[0]]).forEach(([k, v]) => setValues((all) => ({ ...all, [ids[0]]: { ...all[ids[0]], [k]: v } }))); return; }
    let t = 0, ti = 0, qi = 0, ci = 0;
    const step = () => {
      const id = ids[ti % ids.length], queue = Object.entries(autofill[id]);
      if (qi === 0 && ci === 0) { setSel(id); setUsed(false); setValues((all) => ({ ...all, [id]: {} })); }
      if (qi < queue.length) {
        const [k, v] = queue[qi];
        setValues((all) => ({ ...all, [id]: { ...all[id], [k]: v.slice(0, ++ci) } }));
        if (ci >= v.length) { qi++; ci = 0; }
        t = window.setTimeout(step, ci === 0 ? 260 : 60);
      } else {
        setUsed(true);
        ti++; qi = 0; ci = 0;
        t = window.setTimeout(step, 2600);
      }
    };
    t = window.setTimeout(step, 500);
    return () => clearTimeout(t);
  }, [touched, reduced]);

  const use = () => { if (!ready) return; onUse(finalText, tpl); setUsed(true); };
  const listKeys = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...list.current!.querySelectorAll<HTMLElement>("button")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return (
    <div className="yr-prompt-library" data-still={reduced ? "" : undefined} onPointerDown={() => setTouched(true)} onKeyDown={() => setTouched(true)}>
      <aside className="yr-prompt-library__side">
        <input className="yr-prompt-library__search" type="search" placeholder="Search prompts" aria-label="Search prompts" value={query} onChange={(e) => setQuery(e.target.value)} />
        <ul className="yr-prompt-library__list" ref={list} onKeyDown={listKeys} aria-label="Saved prompts">
          {shownList.map((t, i) => (
            <li key={t.id}>
              <button className="yr-prompt-library__item" style={{ "--i": i } as React.CSSProperties} aria-current={t.id === sel} onClick={() => { setSel(t.id); setUsed(false); }}>
                {t.name}<small>{t.group} · {varsOf(t.text).length} variables</small>
              </button>
            </li>
          ))}
          {!shownList.length && <li className="yr-prompt-library__empty">No prompts match "{query}"</li>}
        </ul>
      </aside>
      <section className="yr-prompt-library__main" aria-label={tpl.name}>
        <div className="yr-prompt-library__title">
          <h3>{tpl.name}</h3>
          <span className="yr-prompt-library__count" aria-live="polite">{filled} of {names.length} filled</span>
        </div>
        <div className="yr-prompt-library__meter" aria-hidden="true"><i style={{ width: `${(filled / names.length) * 100}%` }} /></div>
        <p className="yr-prompt-library__sentence" key={sel}>
          {parts(tpl.text).map((p, i) =>
            i % 2 ? (
              <input key={i} className="yr-prompt-library__var" aria-label={p} placeholder={p} value={vals[p] ?? ""} data-filled={vals[p]?.trim() ? "" : undefined}
                size={Math.max(3, (vals[p] || p).length)} onChange={(e) => set(p, e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && use()} />
            ) : <span key={i}>{p}</span>
          )}
        </p>
        <div>
          <div className="yr-prompt-library__label">Finished prompt</div>
          <p className="yr-prompt-library__preview">
            {parts(tpl.text).map((p, i) =>
              i % 2 === 0 ? <span key={i}>{p}</span>
                : vals[p]?.trim() ? <span key={i + vals[p]} className="yr-prompt-library__val">{vals[p]}</span>
                : <span key={i} className="yr-prompt-library__hole">{p}</span>
            )}
          </p>
        </div>
        <div className="yr-prompt-library__foot">
          <button className="yr-prompt-library__use" disabled={!ready} data-done={used ? "" : undefined} onClick={use}>
            {used && <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>}
            {used ? "Sent to chat" : "Use prompt"}
          </button>
          <span className="yr-prompt-library__hint" role="status">
            {used ? "Edit any value to use it again" : ready ? "Press Enter in any field to use it" : `Fill ${names.length - filled} more to use this prompt`}
          </span>
        </div>
      </section>
    </div>
  );
}

const TEMPLATES: PromptTemplate[] = [
  { id: "follow", name: "Follow-up email", group: "Sales", text: "Write a {tone} follow-up email to {recipient} about {topic}, under {words} words." },
  { id: "summary", name: "Meeting summary", group: "Team", text: "Summarise the {meeting} notes for {audience} as {count} bullet points with owners." },
  { id: "bug", name: "Bug report", group: "Engineering", text: "Turn this into a bug report for {product}: steps to reproduce {issue}, expected {expected}." },
  { id: "launch", name: "Launch tweet", group: "Marketing", text: "Draft a launch post for {feature} aimed at {audience}, in a {tone} voice." },
];

export function Demo() {
  return (
    <PromptLibrary templates={TEMPLATES} onUse={() => {}}
      autofill={{
        follow: { tone: "friendly", recipient: "the Contoso buying team", topic: "next week's pilot", words: "120" },
        summary: { meeting: "Tuesday roadmap", audience: "the Fabrikam leads", count: "five" },
        launch: { feature: "shared inboxes", audience: "small support teams", tone: "plain, warm" },
      }} />
  );
}
