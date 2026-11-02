// Folder overview: file templates, tabs, search, sort, grid or list view, and folders that open in place.
import { useState } from "react";
import { useCss } from "../_shared";
import { AppShell, Avatar, Icon, Menu, Tabs, k, useShell } from "./app-shell";
import { FolderView, Thumb, TypeBadge, bytes, filesRoot, gridKeys, nid, when, type Item, type Kind } from "./folder";

const CSS = `
.yr-files { padding: 20px 24px 40px; display: grid; gap: 18px; }
@media (max-width: 760px) { .yr-files { padding: 14px 14px 32px; } }
.yr-files h2 { margin: 0 0 10px; font-size: 13px; font-weight: 600; color: var(--ink-dim); }
.yr-files__tpls { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(150px, 1fr); gap: 12px; overflow-x: auto; padding: 2px 2px 6px; scrollbar-width: thin; }
.yr-files__tpl { display: grid; align-content: start; gap: 0; padding: 0 0 10px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); text-align: left; cursor: pointer; transition: transform 280ms cubic-bezier(.22,1,.36,1), box-shadow 280ms, border-color 160ms; animation: yr-app-shell-rise 520ms cubic-bezier(.22,1,.36,1) both; }
.yr-files__tpl:hover { transform: translateY(-3px); border-color: var(--line-strong); box-shadow: 0 16px 28px -18px rgba(0,0,0,.4); }
.yr-files__tpl b { padding: 8px 12px 0; font-size: 13px; font-weight: 500; }
.yr-files__tpl small { padding: 0 12px; font-size: 12px; color: var(--ink-faint); }
.yr-files__tpl .yr-folder__thumb { height: 84px; }
.yr-files__blank { align-self: center; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; border: 1.5px dashed var(--line-strong); color: var(--ink-dim); }
.yr-files__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.yr-files__bar > .yr-app-shell__tabs { flex: 1 1 320px; }
.yr-files__tools { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.yr-files__tools .yr-app-shell__field { width: 220px; }
.yr-files__seg { display: flex; padding: 2px; border-radius: 9px; background: color-mix(in srgb, var(--ink) 6%, transparent); }
.yr-files__seg .yr-app-shell__iconbtn { width: 30px; height: 28px; }
.yr-files__seg .yr-app-shell__iconbtn[aria-pressed=true] { background: var(--surface); color: var(--ink); box-shadow: 0 1px 3px color-mix(in srgb, var(--ink) 15%, transparent); }
.yr-files__dirs { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; }
.yr-files__dir { display: flex; align-items: center; gap: 12px; padding: 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); text-align: left; cursor: pointer; transition: transform 240ms cubic-bezier(.22,1,.36,1), border-color 160ms, background 160ms; animation: yr-app-shell-rise 520ms cubic-bezier(.22,1,.36,1) both; }
.yr-files__dir:hover { transform: translateY(-2px); border-color: var(--line-strong); }
.yr-files__dir > span:first-child { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent); }
.yr-files__dir b { display: block; font-size: 13px; font-weight: 500; }
.yr-files__dir small { font-size: 12px; color: var(--ink-faint); }
.yr-files__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(176px, 1fr)); gap: 14px; list-style: none; margin: 0; padding: 0; }
.yr-files__fresh { animation: yr-files-fresh 1600ms ease-out; }
@keyframes yr-files-fresh { 0%, 30% { box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 40%, transparent); } }
.yr-files__star { position: absolute; right: 6px; top: 6px; z-index: 1; background: color-mix(in srgb, var(--surface) 80%, transparent); }
.yr-files__star[aria-pressed=true], .yr-files__table .yr-app-shell__iconbtn[aria-pressed=true] { color: var(--warn); background: none; }
.yr-files__table { width: 100%; border-collapse: collapse; font-size: 13px; }
.yr-files__table th { padding: 0; text-align: left; font-weight: 500; color: var(--ink-faint); border-bottom: 1px solid var(--line); }
.yr-files__table th button { display: inline-flex; align-items: center; gap: 4px; padding: 8px 10px; border: 0; background: none; color: inherit; cursor: pointer; border-radius: 6px; }
.yr-files__table th button:hover, .yr-files__table th[aria-sort] button { color: var(--ink); }
.yr-files__table td { padding: 8px 10px; border-bottom: 1px solid var(--line); color: var(--ink-dim); white-space: nowrap; }
.yr-files__table tbody tr { transition: background 140ms; animation: yr-app-shell-rise 420ms cubic-bezier(.22,1,.36,1) both; }
.yr-files__table tbody tr:hover { background: color-mix(in srgb, var(--ink) 3%, transparent); }
.yr-files__cell { display: flex; align-items: center; gap: 8px; }
.yr-files__name { border: 0; background: none; padding: 0; color: var(--ink); font-weight: 500; cursor: pointer; text-align: left; }
.yr-files__name:hover { text-decoration: underline; text-underline-offset: 2px; }
.yr-files__wrap { overflow-x: auto; }
@media (max-width: 760px) { .yr-files__table .yr-files__hide { display: none; } }
.yr-files__none { display: grid; justify-items: center; gap: 8px; padding: 48px 16px; text-align: center; color: var(--ink-dim); font-size: 13px; animation: yr-app-shell-rise 420ms cubic-bezier(.22,1,.36,1); }
.yr-files__none b { color: var(--ink); font-size: 15px; }
`;

const TEMPLATES: { kind: Kind | "blank"; name: string; note: string }[] = [
  { kind: "blank", name: "Blank document", note: "Start from scratch" },
  { kind: "doc", name: "Meeting notes", note: "Agenda, notes, actions" },
  { kind: "doc", name: "Project brief", note: "Goal, scope, timeline" },
  { kind: "sheet", name: "Budget tracker", note: "Monthly plan vs actual" },
  { kind: "slides", name: "Pitch deck", note: "Ten slides, ready to edit" },
];
const SORTS = [{ id: "recent", label: "Last modified" }, { id: "name", label: "Name" }, { id: "size", label: "Size" }, { id: "type", label: "Type" }];
const ORDER: Kind[] = ["doc", "sheet", "slides", "pdf", "image", "folder"];
const compare = (by: string) => (a: Item, b: Item) =>
  by === "name" ? a.name.localeCompare(b.name) : by === "size" ? b.kb - a.kb : by === "type" ? ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.name.localeCompare(b.name) : a.ago - b.ago;
const flat = (it: Item): Item[] => (it.children ?? []).flatMap((c) => (c.kind === "folder" ? flat(c) : [c]));
const mapTree = (it: Item, fn: (x: Item) => Item): Item => fn({ ...it, children: it.children?.map((c) => mapTree(c, fn)) });

export function FilesPage() {
  useCss("files", CSS);
  const { notify } = useShell();
  const [root, setRoot] = useState(filesRoot);
  const [tab, setTab] = useState("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("recent");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [openId, setOpenId] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);

  const kids = root.children!;
  const all = flat(root);
  const lists: Record<string, Item[]> = {
    all: kids.filter((c) => c.kind !== "folder"),
    recent: all.filter((c) => c.ago < 2880),
    shared: all.filter((c) => c.shared),
    starred: all.filter((c) => c.starred),
  };
  const q = query.trim().toLowerCase();
  const files = (q ? all : lists[tab]).filter((c) => c.name.toLowerCase().includes(q)).sort(compare(sort));
  const dirs = kids.filter((c) => c.kind === "folder" && (!q || c.name.toLowerCase().includes(q)));
  const showDirs = tab === "all" || !!q;
  const open = openId && kids.find((c) => c.id === openId);

  const star = (it: Item) => {
    setRoot((r) => mapTree(r, (x) => (x.id === it.id ? { ...x, starred: !x.starred } : x)));
    notify(it.starred ? `Removed ${it.name} from starred` : `Starred ${it.name}`);
  };
  const fromTemplate = (t: (typeof TEMPLATES)[number]) => {
    const item: Item = { id: nid(), name: t.kind === "blank" ? "Untitled document" : t.name, kind: t.kind === "blank" ? "doc" : t.kind, owner: "Maya Chen", ago: 0, kb: 6 };
    const before = root;
    setRoot((r) => ({ ...r, children: [item, ...r.children!] }));
    setTab("all"); setQuery(""); setSort("recent"); setFresh(item.id);
    notify(`Created ${item.name}`, () => setRoot(before));
  };
  const th = (id: string, label: string, cls?: string) => (
    <th className={cls} aria-sort={sort === id ? (id === "name" || id === "type" ? "ascending" : "descending") : undefined}>
      <button type="button" onClick={() => setSort(id)}>{label}{sort === id && <Icon name="chevron" size={12} />}</button>
    </th>
  );
  const starBtn = (it: Item, cls?: string) => (
    <button type="button" className={`${k("iconbtn")} ${cls ?? ""}`} aria-pressed={!!it.starred} aria-label={`Star ${it.name}`} onClick={() => star(it)}><Icon name="star" size={15} /></button>
  );

  if (open) {
    return <FolderView key={open.id} folder={open} rootLabel="Files" onRoot={() => setOpenId(null)}
      onChange={(next) => setRoot((r) => ({ ...r, children: r.children!.map((c) => (c.id === next.id ? next : c)) }))} />;
  }

  return (
    <div className={`yr-files ${k("enter")}`}>
      <section aria-label="Templates">
        <h2>Start from a template</h2>
        <div className="yr-files__tpls">
          {TEMPLATES.map((t, i) => (
            <button key={t.name} type="button" className="yr-files__tpl" style={{ animationDelay: `${i * 50}ms` }} onClick={() => fromTemplate(t)}>
              {t.kind === "blank"
                ? <div className="yr-folder__thumb" style={{ placeItems: "center" }}><span className="yr-files__blank"><Icon name="plus" size={20} /></span></div>
                : <Thumb item={{ id: t.name, name: t.name, kind: t.kind, owner: "", ago: 0, kb: 0 }} />}
              <b>{t.name}</b>
              <small>{t.note}</small>
            </button>
          ))}
        </div>
      </section>

      <div className="yr-files__bar">
        <Tabs label="File views" value={tab} onChange={(id) => { setTab(id); setQuery(""); }}
          tabs={[{ id: "all", label: "All files" }, { id: "recent", label: "Recent", count: lists.recent.length }, { id: "shared", label: "Shared", count: lists.shared.length }, { id: "starred", label: "Starred", count: lists.starred.length }]} />
        <div className="yr-files__tools">
          <label className={k("field")}>
            <Icon name="search" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all files" aria-label="Search files"
              onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }} />
            {query && <button type="button" className={k("iconbtn")} style={{ width: 22, height: 22 }} aria-label="Clear search" onClick={() => setQuery("")}><Icon name="x" size={13} /></button>}
          </label>
          <Menu label="Sort by" items={SORTS} value={sort} onSelect={setSort} align="end" trigger={<><Icon name="sort" size={14} />{SORTS.find((s) => s.id === sort)!.label}</>} />
          <div className="yr-files__seg" role="group" aria-label="View">
            <button type="button" className={k("iconbtn")} aria-pressed={view === "grid"} aria-label="Grid view" onClick={() => setView("grid")}><Icon name="grid" size={15} /></button>
            <button type="button" className={k("iconbtn")} aria-pressed={view === "list"} aria-label="List view" onClick={() => setView("list")}><Icon name="list" size={15} /></button>
          </div>
        </div>
      </div>

      {showDirs && dirs.length > 0 && (
        <section aria-label="Folders">
          <h2>Folders</h2>
          <div className="yr-files__dirs">
            {dirs.map((d, i) => (
              <button key={d.id} type="button" className="yr-files__dir" style={{ animationDelay: `${i * 40}ms` }} onClick={() => setOpenId(d.id)}>
                <span><Icon name="folder" size={18} /></span>
                <span><b>{d.name}</b><small>{flat(d).length} files · {when(d.ago)}</small></span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section aria-label="Files" aria-live="polite">
        <h2>{q ? `Results for “${query.trim()}”` : { all: "Files", recent: "Edited in the last two days", shared: "Shared with others", starred: "Starred" }[tab]}</h2>
        {!files.length ? (
          <div className="yr-files__none">
            <b>{q ? "No files match your search" : tab === "starred" ? "Nothing starred yet" : "No files here yet"}</b>
            <span>{q ? "Try another name, or look in a different tab." : "Star a file to keep it one click away."}</span>
            {q && <button type="button" className={k("btn")} onClick={() => setQuery("")}>Clear search</button>}
          </div>
        ) : view === "grid" ? (
          <ul key={tab + sort} className="yr-files__grid" onKeyDown={(e) => gridKeys(e, ".yr-folder__open")}>
            {files.map((it, i) => (
              <li key={it.id} className={`yr-folder__card${fresh === it.id ? " yr-files__fresh" : ""}`} style={{ animationDelay: `${Math.min(i, 10) * 35}ms` }}>
                {starBtn(it, "yr-files__star")}
                <button type="button" className="yr-folder__open" onClick={() => notify(`Opening ${it.name}`)}>
                  <Thumb item={it} />
                  <div className="yr-folder__name" style={{ paddingRight: 12 }}><TypeBadge kind={it.kind} /><span>{it.name}</span></div>
                  <div className="yr-folder__meta"><Avatar name={it.owner} size={16} />{when(it.ago)} · {bytes(it.kb)}</div>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="yr-files__wrap">
            <table className="yr-files__table">
              <thead>
                <tr>{th("name", "Name")}<th className="yr-files__hide"><span style={{ padding: "8px 10px", display: "inline-block" }}>Owner</span></th>{th("recent", "Modified")}{th("size", "Size", "yr-files__hide")}<th><span className={k("sr")}>Star</span></th></tr>
              </thead>
              <tbody key={tab + sort}>
                {files.map((it, i) => (
                  <tr key={it.id} className={fresh === it.id ? "yr-files__fresh" : undefined} style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}>
                    <td><span className="yr-files__cell"><TypeBadge kind={it.kind} /><button type="button" className="yr-files__name" onClick={() => notify(`Opening ${it.name}`)}>{it.name}</button></span></td>
                    <td className="yr-files__hide"><span className="yr-files__cell"><Avatar name={it.owner} size={20} />{it.owner}</span></td>
                    <td>{when(it.ago)}</td>
                    <td className="yr-files__hide">{bytes(it.kb)}</td>
                    <td style={{ width: 44 }}>{starBtn(it)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function Demo() {
  return (
    <AppShell active="files" title="Files">
      <FilesPage />
    </AppShell>
  );
}

export { CSS as FILES_CSS };
