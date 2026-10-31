// App Shell with a resizable work area on the right: tools, a small browser and suggested sources next to the page.
import { useEffect, useState } from "react";
import { useCss, cx } from "../_shared";
import { AppShell, Avatar, Icon, Switch, Tabs, k, useShell, type IconName } from "./app-shell";

export { AppShell } from "./app-shell";

const CSS = `
.yr-app-shell-workspace { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.yr-app-shell-workspace__tabs { padding: 4px 12px 0; flex: none; }
.yr-app-shell-workspace__body { flex: 1; min-height: 0; overflow: auto; padding: 12px; }
.yr-app-shell-workspace__note { margin: 2px 4px 10px; font-size: 12px; color: var(--ink-faint); }
.yr-app-shell-workspace__row { display: flex; align-items: center; gap: 12px; padding: 10px; border-radius: 10px; transition: background 160ms; }
.yr-app-shell-workspace__row:hover { background: color-mix(in srgb, var(--ink) 4%, transparent); }
.yr-app-shell-workspace__ico { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 9px; background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink-dim); transition: background 220ms, color 220ms; }
.yr-app-shell-workspace__row[data-on] .yr-app-shell-workspace__ico { background: color-mix(in srgb, var(--accent) 14%, transparent); color: var(--accent); }
.yr-app-shell-workspace__txt { flex: 1; min-width: 0; }
.yr-app-shell-workspace__txt b { display: block; font-size: 13px; font-weight: 500; }
.yr-app-shell-workspace__txt small { display: block; font-size: 12px; color: var(--ink-faint); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-app-shell-workspace__bar { display: flex; align-items: center; gap: 2px; margin-bottom: 10px; }
.yr-app-shell-workspace__url { flex: 1; min-width: 0; display: flex; align-items: center; gap: 6px; height: 32px; margin-left: 4px; padding: 0 10px; border-radius: 99px; background: color-mix(in srgb, var(--ink) 5%, transparent); color: var(--ink-faint); border: 1px solid transparent; transition: border-color 160ms, background 160ms; }
.yr-app-shell-workspace__url:focus-within { border-color: var(--accent); background: var(--surface); }
.yr-app-shell-workspace__url input { flex: 1; min-width: 0; border: 0; outline: none; background: none; font: 12.5px var(--mono); color: var(--ink); }
.yr-app-shell-workspace__view { position: relative; border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
.yr-app-shell-workspace__load { position: absolute; left: 0; top: 0; height: 2px; background: var(--accent); animation: yr-app-shell-workspace-load 700ms cubic-bezier(.22,1,.36,1) forwards; }
@keyframes yr-app-shell-workspace-load { from { width: 0; } to { width: 92%; } }
.yr-app-shell-workspace__hero { height: 96px; background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 55%, var(--surface)), color-mix(in srgb, var(--ok) 35%, var(--surface))); }
.yr-app-shell-workspace__site { padding: 14px; display: grid; gap: 8px; transition: opacity 240ms; }
.yr-app-shell-workspace__view[data-loading] .yr-app-shell-workspace__site, .yr-app-shell-workspace__view[data-loading] .yr-app-shell-workspace__hero { opacity: .35; }
.yr-app-shell-workspace__site h3 { margin: 0; font-size: 15px; }
.yr-app-shell-workspace__site p { margin: 0; font-size: 12.5px; color: var(--ink-dim); }
.yr-app-shell-workspace__line { height: 7px; border-radius: 99px; background: var(--track); }
.yr-app-shell-workspace__links { display: flex; flex-wrap: wrap; gap: 6px; }
.yr-app-shell-workspace__link { border: 0; padding: 0; background: none; color: var(--accent); font-size: 12.5px; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.yr-app-shell-workspace__src { display: flex; gap: 12px; padding: 10px; border: 1px solid var(--line); border-radius: 12px; margin-bottom: 8px; animation: yr-app-shell-rise 460ms cubic-bezier(.22,1,.36,1) both; }
.yr-app-shell-workspace__src[data-added] { border-color: color-mix(in srgb, var(--ok) 45%, var(--line)); background: color-mix(in srgb, var(--ok) 6%, transparent); }
.yr-app-shell-workspace__why { margin-top: 4px; font-size: 12px; color: var(--ink-dim); }
.yr-app-shell-workspace__add[data-added] { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 40%, var(--line)); }
.yr-app-shell-workspace__empty { padding: 28px 12px; text-align: center; font-size: 13px; color: var(--ink-faint); }

.yr-app-shell-workspace__doc { max-width: 720px; margin: 0 auto; padding: 32px 32px 48px; }
@media (max-width: 760px) { .yr-app-shell-workspace__doc { padding: 22px 18px 36px; } }
.yr-app-shell-workspace__eyebrow { font-size: 12px; font-weight: 600; color: var(--accent); letter-spacing: .02em; }
.yr-app-shell-workspace__doc h2 { margin: 6px 0 10px; font-size: 26px; letter-spacing: -.015em; line-height: 1.2; }
.yr-app-shell-workspace__meta { display: flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--ink-faint); margin-bottom: 22px; }
.yr-app-shell-workspace__doc h4 { margin: 22px 0 6px; font-size: 14px; }
.yr-app-shell-workspace__doc p, .yr-app-shell-workspace__doc li { font-size: 14px; line-height: 1.65; color: var(--ink-dim); margin: 0; }
.yr-app-shell-workspace__doc ul { margin: 0; padding-left: 18px; display: grid; gap: 4px; }
.yr-app-shell-workspace__chips { display: flex; flex-wrap: wrap; gap: 6px; }
.yr-app-shell-workspace__chip { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 4px 0 10px; border: 1px solid var(--line); border-radius: 99px; font-size: 12.5px; animation: yr-app-shell-workspace-pop 360ms cubic-bezier(.34,1.56,.64,1); }
.yr-app-shell-workspace__chip button { display: grid; place-items: center; width: 20px; height: 20px; border: 0; border-radius: 50%; background: none; color: var(--ink-faint); cursor: pointer; }
.yr-app-shell-workspace__chip button:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
@keyframes yr-app-shell-workspace-pop { from { opacity: 0; transform: scale(.85); } }
`;

type Source = { id: string; title: string; where: string; kind: string; why: string };
const SUGGESTED: Source[] = [
  { id: "checklist", title: "Launch checklist template", where: "Northwind Drive", kind: "Doc", why: "Matches four headings in this brief" },
  { id: "interviews", title: "Q3 customer interviews", where: "Research notes", kind: "Notes", why: "Mentions the onboarding gaps you list" },
  { id: "pricing", title: "Pricing model v3", where: "Northwind Drive", kind: "Sheet", why: "Linked from the budget section" },
  { id: "teardown", title: "Competitor teardown", where: "contoso.test/blog", kind: "Web", why: "Cited by Lena last week" },
  { id: "voice", title: "Brand voice guide", where: "Team wiki", kind: "Doc", why: "Used in three similar briefs" },
];
const TOOLS: { id: string; name: string; desc: string; icon: IconName }[] = [
  { id: "web", name: "Web search", desc: "Look things up on the open web", icon: "globe" },
  { id: "files", name: "Workspace files", desc: "Read docs and sheets in Northwind", icon: "folder" },
  { id: "code", name: "Code runner", desc: "Run small scripts for numbers and charts", icon: "chart" },
  { id: "cal", name: "Calendar", desc: "Check dates and hold time", icon: "clock" },
  { id: "mail", name: "Mail drafts", desc: "Write replies for you to review", icon: "inbox" },
];
const PAGES: Record<string, { title: string; text: string; links: string[] }> = {
  "northwind.test/launch": { title: "Atlas launch hub", text: "Dates, owners and assets for the Atlas launch in one place.", links: ["northwind.test/pricing", "contoso.test/blog/teardown"] },
  "northwind.test/pricing": { title: "Pricing and plans", text: "Three plans, annual billing saves 18 percent, team seats from five.", links: ["northwind.test/launch"] },
  "contoso.test/blog/teardown": { title: "How launch pages convert", text: "A study of 40 launch pages: short hero copy and one clear action win.", links: ["northwind.test/launch", "northwind.test/pricing"] },
};

function Browser({ onAdd }: { onAdd: (s: Source) => void }) {
  const [hist, setHist] = useState(["northwind.test/launch"]);
  const [at, setAt] = useState(0);
  const [input, setInput] = useState(hist[0]);
  const [loading, setLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const url = hist[at];
  const page = PAGES[url] ?? { title: url.split("/")[0], text: "This page loaded without a preview.", links: ["northwind.test/launch"] };
  useEffect(() => {
    setInput(url);
    setLoading(true);
    const t = setTimeout(() => setLoading(false), 700);
    return () => clearTimeout(t);
  }, [url, at, nonce]);
  const open = (u: string) => {
    const clean = u.trim().replace(/^https?:\/\//, "");
    if (!clean) return;
    setHist((h) => [...h.slice(0, at + 1), clean]);
    setAt(at + 1);
  };
  return (
    <>
      <form className="yr-app-shell-workspace__bar" onSubmit={(e) => { e.preventDefault(); open(input); }}>
        <button type="button" className={k("iconbtn")} aria-label="Back" disabled={at === 0} onClick={() => setAt(at - 1)}><Icon name="left" /></button>
        <button type="button" className={k("iconbtn")} aria-label="Forward" disabled={at === hist.length - 1} onClick={() => setAt(at + 1)}><Icon name="right" /></button>
        <button type="button" className={k("iconbtn")} aria-label="Reload" onClick={() => setNonce((n) => n + 1)}><Icon name="reload" /></button>
        <label className="yr-app-shell-workspace__url"><Icon name="globe" size={14} /><input value={input} onChange={(e) => setInput(e.target.value)} aria-label="Address" /></label>
      </form>
      <div className="yr-app-shell-workspace__view" data-loading={loading || undefined} aria-busy={loading}>
        {loading && <span key={`${at}-${nonce}`} className="yr-app-shell-workspace__load" />}
        <div className="yr-app-shell-workspace__hero" />
        <div className="yr-app-shell-workspace__site">
          <h3>{page.title}</h3>
          <p>{page.text}</p>
          {[92, 78, 85, 60].map((w, i) => <span key={i} className="yr-app-shell-workspace__line" style={{ width: `${w}%` }} />)}
          <div className="yr-app-shell-workspace__links">
            {page.links.map((l) => <button key={l} type="button" className="yr-app-shell-workspace__link" onClick={() => open(l)}>{l}</button>)}
          </div>
          <div><button type="button" className={k("btn")} onClick={() => onAdd({ id: url, title: page.title, where: url, kind: "Web", why: "Added from the browser" })}><Icon name="plus" size={14} />Add page as source</button></div>
        </div>
      </div>
    </>
  );
}

export function WorkPanel({ added, onToggle }: { added: Source[]; onToggle: (s: Source) => void }) {
  useCss("app-shell-workspace", CSS);
  const [tab, setTab] = useState("sources");
  const [on, setOn] = useState<Record<string, boolean>>({ web: true, files: true, mail: true });
  const isAdded = (id: string) => added.some((a) => a.id === id);
  const count = Object.values(on).filter(Boolean).length;
  return (
    <div className="yr-app-shell-workspace">
      <Tabs className="yr-app-shell-workspace__tabs" label="Work area" value={tab} onChange={setTab}
        tabs={[{ id: "tools", label: "Tools", count }, { id: "browser", label: "Browser" }, { id: "sources", label: "Sources", count: added.length }]} />
      <div className="yr-app-shell-workspace__body" role="tabpanel" aria-label={tab}>
        {tab === "tools" && (
          <div key="tools" className={k("enter")}>
            <p className="yr-app-shell-workspace__note">{count} of {TOOLS.length} tools can be used on this page.</p>
            {TOOLS.map((t) => (
              <div key={t.id} className="yr-app-shell-workspace__row" data-on={on[t.id] || undefined}>
                <span className="yr-app-shell-workspace__ico"><Icon name={t.icon} /></span>
                <span className="yr-app-shell-workspace__txt"><b>{t.name}</b><small>{t.desc}</small></span>
                <Switch label={t.name} checked={!!on[t.id]} onChange={(v) => setOn((o) => ({ ...o, [t.id]: v }))} />
              </div>
            ))}
          </div>
        )}
        {tab === "browser" && <Browser onAdd={(s) => { if (!isAdded(s.id)) onToggle(s); setTab("sources"); }} />}
        {tab === "sources" && (
          <div key="sources">
            <p className="yr-app-shell-workspace__note">Suggested from what this brief mentions.</p>
            {[...added.filter((a) => !SUGGESTED.some((s) => s.id === a.id)), ...SUGGESTED].map((s, i) => (
              <div key={s.id} className="yr-app-shell-workspace__src" data-added={isAdded(s.id) || undefined} style={{ animationDelay: `${i * 50}ms` }}>
                <Avatar name={s.where} square size={30} letter={s.kind[0]} />
                <span className="yr-app-shell-workspace__txt">
                  <b>{s.title}</b><small>{s.kind} · {s.where}</small>
                  <div className="yr-app-shell-workspace__why">{s.why}</div>
                </span>
                <button type="button" className={cx(k("btn"), "yr-app-shell-workspace__add")} data-added={isAdded(s.id) || undefined}
                  aria-pressed={isAdded(s.id)} aria-label={`${isAdded(s.id) ? "Remove" : "Add"} ${s.title}`} onClick={() => onToggle(s)}>
                  <Icon name={isAdded(s.id) ? "check" : "plus"} size={14} />{isAdded(s.id) ? "Added" : "Add"}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Brief({ added, onRemove }: { added: Source[]; onRemove: (s: Source) => void }) {
  useCss("app-shell-workspace", CSS);
  const { notify } = useShell();
  return (
    <article className={cx("yr-app-shell-workspace__doc", k("enter"))}>
      <div className="yr-app-shell-workspace__eyebrow">ATLAS LAUNCH · BRIEF</div>
      <h2>Launch brief for the Atlas assistant</h2>
      <div className="yr-app-shell-workspace__meta"><Avatar name="Lena Park" size={22} />Lena Park · edited 4 minutes ago</div>
      <section>
        <h4>Goal</h4>
        <p>Bring Atlas to every Northwind team by the end of the quarter, with a short guided start and clear limits on what it can reach.</p>
        <h4>Audience</h4>
        <p>Team leads who run weekly planning, and the people who prepare their numbers. Most already use the Files and Inbox screens daily.</p>
        <h4>Timeline</h4>
        <ul>
          <li>Week 1: pilot with the design and finance teams</li>
          <li>Week 3: open to all workspaces, onboarding emails out</li>
          <li>Week 6: review usage and the top ten requests</li>
        </ul>
      </section>
      <section>
        <h4>Sources ({added.length})</h4>
        {added.length ? (
          <div className="yr-app-shell-workspace__chips">
            {added.map((s) => (
              <span key={s.id} className="yr-app-shell-workspace__chip">
                {s.title}
                <button type="button" aria-label={`Remove ${s.title}`} onClick={() => { onRemove(s); notify(`Removed ${s.title}`, () => onRemove(s)); }}><Icon name="x" size={12} /></button>
              </span>
            ))}
          </div>
        ) : <p>No sources yet. Add some from the work area on the right.</p>}
      </section>
    </article>
  );
}

/** The App Shell Workspace demo, shared with the flat variant. */
export function WorkspaceDemo({ flat }: { flat?: boolean }) {
  const [added, setAdded] = useState<Source[]>([SUGGESTED[0]]);
  const toggle = (s: Source) => setAdded((a) => (a.some((x) => x.id === s.id) ? a.filter((x) => x.id !== s.id) : [...a, s]));
  return (
    <AppShell flat={flat} active="project:atlas-launch" title="Atlas launch brief" workspace={<WorkPanel added={added} onToggle={toggle} />}>
      <Brief added={added} onRemove={toggle} />
    </AppShell>
  );
}

export function Demo() {
  return <WorkspaceDemo />;
}
