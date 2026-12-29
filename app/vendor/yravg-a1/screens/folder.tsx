// Inside one folder: breadcrumbs, file cards with drawn previews, selection, upload by button or drop, and an empty state.
import { useRef, useState, type KeyboardEvent } from "react";
import { useCss } from "../_shared";
import { AppShell, Avatar, Icon, Menu, k, tint, useShell } from "./app-shell";

const CSS = `
.yr-folder { position: relative; min-height: 100%; padding: 18px 24px 40px; }
@media (max-width: 760px) { .yr-folder { padding: 14px 14px 32px; } }
.yr-folder__top { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
.yr-folder__crumbs { flex: 1; min-width: 200px; }
.yr-folder__crumbs ol { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; margin: 0; padding: 0; list-style: none; font-size: 14px; }
.yr-folder__crumbs li { display: flex; align-items: center; gap: 2px; color: var(--ink-faint); }
.yr-folder__crumb { border: 0; background: none; padding: 4px 6px; border-radius: 6px; color: var(--ink-dim); cursor: pointer; transition: background 160ms, color 160ms; }
.yr-folder__crumb:hover { background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink); }
.yr-folder__crumbs [aria-current] { padding: 4px 6px; color: var(--ink); font-weight: 600; }
.yr-folder__sel { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 6px 6px 12px; margin-bottom: 12px; border-radius: 10px; background: color-mix(in srgb, var(--accent) 10%, var(--surface)); font-size: 13px; animation: yr-app-shell-rise 360ms cubic-bezier(.22,1,.36,1); }
.yr-folder__sel span { flex: 1; font-weight: 500; }
.yr-folder__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(176px, 1fr)); gap: 14px; }
.yr-folder__card { position: relative; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); transition: transform 280ms cubic-bezier(.22,1,.36,1), box-shadow 280ms, border-color 160ms; animation: yr-app-shell-rise 520ms cubic-bezier(.22,1,.36,1) both; }
.yr-folder__card:hover { transform: translateY(-3px); box-shadow: 0 16px 28px -18px rgba(0,0,0,.4); }
.yr-folder__card[data-selected] { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.yr-folder__open { display: block; width: 100%; padding: 0; border: 0; background: none; text-align: left; cursor: pointer; border-radius: 12px; }
.yr-folder__open:focus-visible { outline-offset: 0; }
.yr-folder__name { display: flex; align-items: center; gap: 8px; padding: 10px 40px 2px 12px; font-size: 13px; font-weight: 500; }
.yr-folder__name span { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-folder__meta { display: flex; align-items: center; gap: 6px; padding: 0 12px 12px; font-size: 12px; color: var(--ink-faint); }
.yr-folder__check { position: absolute; left: 8px; top: 8px; z-index: 1; width: 20px; height: 20px; margin: 0; accent-color: var(--accent); opacity: 0; transition: opacity 160ms; cursor: pointer; }
.yr-folder__card:hover .yr-folder__check, .yr-folder__check:checked, .yr-folder__check:focus-visible, .yr-folder[data-selecting] .yr-folder__check { opacity: 1; }
.yr-folder__more { position: absolute; right: 6px; bottom: 26px; }
.yr-folder__badge { flex: none; padding: 1px 6px; border-radius: 5px; font: 600 10px/16px var(--mono); letter-spacing: .04em; }

.yr-folder__thumb { position: relative; height: 118px; margin: 6px 6px 0; border-radius: 8px; overflow: hidden; background: color-mix(in srgb, var(--ink) 4%, var(--canvas)); display: grid; place-items: end center; }
.yr-folder__paper { width: 64%; height: 86%; border-radius: 4px 4px 0 0; background: var(--surface); box-shadow: 0 0 0 1px var(--line), 0 6px 14px -8px rgba(0,0,0,.3); padding: 10px 10px 0; display: grid; align-content: start; gap: 5px; transition: transform 320ms cubic-bezier(.22,1,.36,1); }
.yr-folder__card:hover .yr-folder__paper { transform: translateY(-4px); }
.yr-folder__paper i { display: block; height: 4px; border-radius: 4px; background: var(--track); }
.yr-folder__paper i:first-child { height: 7px; width: 60%; background: color-mix(in srgb, var(--ink) 30%, transparent); }
.yr-folder__paper[data-kind=pdf] i:first-child { height: 14px; width: auto; margin: -10px -10px 2px; border-radius: 4px 4px 0 0; background: color-mix(in srgb, var(--danger) 70%, var(--surface)); }
.yr-folder__cells { width: 78%; height: 80%; display: grid; grid-template-columns: repeat(4, 1fr); gap: 1px; padding: 1px; align-self: center; background: var(--line); border-radius: 4px; overflow: hidden; }
.yr-folder__cells i { background: var(--surface); }
.yr-folder__cells i:nth-child(-n+4) { background: color-mix(in srgb, var(--ok) 22%, var(--surface)); }
.yr-folder__cells i:nth-child(7), .yr-folder__cells i:nth-child(14) { background: color-mix(in srgb, var(--ok) 45%, var(--surface)); }
.yr-folder__slide { align-self: center; width: 76%; aspect-ratio: 16 / 10; border-radius: 5px; background: var(--surface); box-shadow: 0 0 0 1px var(--line), 0 6px 14px -8px rgba(0,0,0,.3); padding: 10% 9%; display: grid; grid-template-columns: 1fr 34%; gap: 8%; transition: transform 320ms cubic-bezier(.22,1,.36,1); }
.yr-folder__card:hover .yr-folder__slide { transform: scale(1.05); }
.yr-folder__slide i { border-radius: 3px; background: color-mix(in srgb, var(--warn) 55%, var(--surface)); }
.yr-folder__slide i:first-child { background: linear-gradient(var(--ink-off) 0 22%, transparent 22% 40%, var(--track) 40% 52%, transparent 52% 64%, var(--track) 64% 76%, transparent 76%); }
.yr-folder__photo { position: absolute; inset: 0; background: radial-gradient(circle at 72% 30%, color-mix(in srgb, var(--warn) 70%, var(--surface)) 0 9%, transparent 10%), linear-gradient(160deg, transparent 55%, color-mix(in srgb, var(--ok) 55%, var(--surface)) 56%), linear-gradient(200deg, transparent 48%, color-mix(in srgb, var(--ok) 35%, var(--surface)) 49%), linear-gradient(180deg, color-mix(in srgb, var(--accent) 30%, var(--surface)), color-mix(in srgb, var(--accent) 10%, var(--surface))); transition: transform 600ms cubic-bezier(.22,1,.36,1); }
.yr-folder__card:hover .yr-folder__photo { transform: scale(1.06); }
.yr-folder__dir { align-self: center; color: color-mix(in srgb, var(--accent) 75%, var(--ink)); transition: transform 320ms cubic-bezier(.34,1.56,.64,1); }
.yr-folder__card:hover .yr-folder__dir { transform: translateY(-3px) rotate(-3deg); }

.yr-folder__empty { display: grid; justify-items: center; gap: 8px; padding: 56px 20px; border: 1.5px dashed var(--line-strong); border-radius: 16px; text-align: center; animation: yr-app-shell-rise 520ms cubic-bezier(.22,1,.36,1); }
.yr-folder__empty h3 { margin: 10px 0 0; font-size: 16px; }
.yr-folder__empty p { margin: 0 0 8px; font-size: 13px; color: var(--ink-dim); max-width: 320px; }
.yr-folder__empty svg .float { animation: yr-folder-float 3.2s ease-in-out infinite; }
@keyframes yr-folder-float { 50% { transform: translateY(-5px); } }
.yr-folder__drop { position: absolute; inset: 8px; z-index: 5; display: grid; place-items: center; border: 2px dashed var(--accent); border-radius: 16px; background: color-mix(in srgb, var(--accent) 8%, color-mix(in srgb, var(--surface) 85%, transparent)); color: var(--accent); font-weight: 600; pointer-events: none; animation: yr-app-shell-fade 160ms ease; }
`;

export type Kind = "folder" | "doc" | "sheet" | "slides" | "pdf" | "image";
export type Item = { id: string; name: string; kind: Kind; owner: string; ago: number; kb: number; starred?: boolean; shared?: boolean; children?: Item[] };

const BADGE: Record<Kind, [string, string]> = {
  folder: ["DIR", "var(--ink-dim)"], doc: ["DOC", "var(--accent)"], sheet: ["XLS", "var(--ok)"],
  slides: ["PPT", "var(--warn)"], pdf: ["PDF", "var(--danger)"], image: ["IMG", "color-mix(in srgb, var(--accent) 45%, var(--ok))"],
};
export function TypeBadge({ kind }: { kind: Kind }) {
  useCss("folder", CSS);
  return <span className="yr-folder__badge" style={tint(BADGE[kind][1])}>{BADGE[kind][0]}</span>;
}
export const when = (min: number) => (min < 60 ? `${Math.max(1, min)}m ago` : min < 1440 ? `${Math.round(min / 60)}h ago` : `${Math.round(min / 1440)}d ago`);
export const bytes = (kb: number) => (kb < 1000 ? `${kb} KB` : `${(kb / 1024).toFixed(1)} MB`);
export const kindOf = (name: string): Kind => {
  const ext = name.split(".").pop()!.toLowerCase();
  return /^(png|jpe?g|gif|webp|svg|avif)$/.test(ext) ? "image" : ext === "pdf" ? "pdf" : /^(xlsx?|csv|numbers)$/.test(ext) ? "sheet" : /^(pptx?|key)$/.test(ext) ? "slides" : "doc";
};
let uid = 0;
export const nid = () => `n${++uid}`;
const f = (name: string, kind: Kind, owner: string, ago: number, kb: number, extra: Partial<Item> = {}): Item => ({ id: nid(), name, kind, owner, ago, kb, ...extra });

/** Sample tree used by the Folder and Files demos. */
export const filesRoot = (): Item => f("Files", "folder", "Maya Chen", 0, 0, {
  children: [
    marketing(),
    f("Design", "folder", "Sofia Ruiz", 300, 0, { children: [f("App icons.png", "image", "Sofia Ruiz", 300, 860), f("Style guide", "doc", "Sofia Ruiz", 2600, 140, { shared: true }), f("Review deck", "slides", "Omar Haddad", 5200, 4100)] }),
    f("Finance", "folder", "Omar Haddad", 1200, 0, { children: [f("Forecast 2025.xlsx", "sheet", "Omar Haddad", 1200, 520, { starred: true }), f("Invoice 1042.pdf", "pdf", "Jonas Weber", 4000, 120)] }),
    f("Legal", "folder", "Jonas Weber", 8600, 0, { children: [f("Vendor agreement.pdf", "pdf", "Jonas Weber", 8600, 640, { shared: true })] }),
    f("Team handbook", "doc", "Maya Chen", 25, 64, { starred: true, shared: true }),
    f("Roadmap Q4", "slides", "Lena Park", 140, 3800, { shared: true }),
    f("Hiring plan.xlsx", "sheet", "Maya Chen", 1900, 88),
    f("Office photo.jpg", "image", "Omar Haddad", 3600, 3100),
    f("Security review.pdf", "pdf", "Jonas Weber", 6100, 450),
  ],
});


export const marketing = (): Item => f("Marketing", "folder", "Lena Park", 40, 0, {
  shared: true,
  children: [
    f("Campaign assets", "folder", "Sofia Ruiz", 90, 0, { children: [f("Hero banner.png", "image", "Sofia Ruiz", 90, 2380), f("Social square.png", "image", "Sofia Ruiz", 200, 940), f("Story cover.jpg", "image", "Omar Haddad", 2900, 1720)] }),
    f("Archive", "folder", "Lena Park", 9000, 0, { children: [] }),
    f("Launch plan", "doc", "Lena Park", 12, 84, { starred: true }),
    f("Budget Q4.xlsx", "sheet", "Omar Haddad", 160, 212),
    f("Brand deck", "slides", "Sofia Ruiz", 1500, 6400, { shared: true }),
    f("Press release.pdf", "pdf", "Jonas Weber", 3100, 380),
    f("Hero banner final.png", "image", "Sofia Ruiz", 4300, 2510),
    f("Social calendar", "sheet", "Maya Chen", 7200, 96, { starred: true }),
  ],
});

export function Thumb({ item }: { item: Item }) {
  useCss("folder", CSS);
  const lines = (n: number) => Array.from({ length: n }, (_, i) => <i key={i} style={{ width: `${[100, 92, 84, 96, 70, 88][i % 6]}%` }} />);
  return (
    <div className="yr-folder__thumb" aria-hidden="true">
      {item.kind === "folder" ? (
        <svg className="yr-folder__dir" width="64" height="52" viewBox="0 0 64 52"><path d="M4 8a4 4 0 0 1 4-4h14l6 6h28a4 4 0 0 1 4 4v30a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="color-mix(in srgb, currentColor 22%, transparent)" stroke="currentColor" strokeWidth="2" /><text x="32" y="36" textAnchor="middle" fontSize="13" fontWeight="600" fill="currentColor">{item.children?.length ?? 0}</text></svg>
      ) : item.kind === "sheet" ? <div className="yr-folder__cells">{Array.from({ length: 20 }, (_, i) => <i key={i} />)}</div>
        : item.kind === "slides" ? <div className="yr-folder__slide"><i /><i /></div>
        : item.kind === "image" ? <div className="yr-folder__photo" />
        : <div className="yr-folder__paper" data-kind={item.kind}>{lines(item.kind === "pdf" ? 7 : 8)}</div>}
    </div>
  );
}

const update = (node: Item, trail: string[], fn: (kids: Item[]) => Item[]): Item =>
  trail.length ? { ...node, children: node.children!.map((c) => (c.id === trail[0] ? update(c, trail.slice(1), fn) : c)) } : { ...node, children: fn(node.children ?? []) };
const SORTS = [{ id: "name", label: "Name" }, { id: "recent", label: "Last modified" }, { id: "size", label: "Size" }];
const sorter = (by: string) => (a: Item, b: Item) =>
  (a.kind === "folder" ? 0 : 1) - (b.kind === "folder" ? 0 : 1) || (by === "recent" ? a.ago - b.ago : by === "size" ? b.kb - a.kb : a.name.localeCompare(b.name));
const NEW = [
  { id: "doc", label: "Document", icon: "file" as const },
  { id: "sheet", label: "Spreadsheet", icon: "grid" as const },
  { id: "slides", label: "Presentation", icon: "panel" as const },
  { id: "folder", label: "Folder", icon: "folder" as const },
];

/** Arrow keys move focus across a grid of cards (Up/Down jump a row). */
export function gridKeys(e: KeyboardEvent<HTMLElement>, sel: string) {
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>(sel)];
  const i = all.indexOf(document.activeElement as HTMLElement);
  if (i < 0) return;
  const cols = all.filter((el) => el.getBoundingClientRect().top === all[0].getBoundingClientRect().top).length || 1;
  const to = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + cols, ArrowUp: i - cols }[e.key];
  if (to === undefined || !all[to]) return;
  e.preventDefault();
  all[to].focus();
}

export type FolderViewProps = {
  folder: Item;
  /** Ids of the subfolders to open first, from the top */
  start?: string[];
  /** An extra first breadcrumb for the level above the folder, when the folder is opened from elsewhere */
  rootLabel?: string;
  onRoot?: () => void;
  /** Gets the folder tree after every change (upload, new, duplicate, delete) */
  onChange?: (folder: Item) => void;
};

export function FolderView({ folder, start = [], rootLabel = "Files", onRoot, onChange }: FolderViewProps) {
  useCss("folder", CSS);
  const { notify } = useShell();
  const [tree, setLocal] = useState(folder);
  const [trail, setTrail] = useState<string[]>(start);
  const [sort, setSort] = useState("name");
  const [selected, setSelected] = useState<string[]>([]);
  const [drop, setDrop] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const setTree = (t: Item) => { setLocal(t); onChange?.(t); };
  const chain = trail.reduce<Item[]>((acc, id) => [...acc, acc[acc.length - 1].children!.find((c) => c.id === id)!], [tree]);
  const here = chain[chain.length - 1];
  const items = [...(here.children ?? [])].sort(sorter(sort));
  const edit = (fn: (kids: Item[]) => Item[]) => setTree(update(tree, trail, fn));
  const go = (t: string[]) => { setTrail(t); setSelected([]); };

  const add = (list: Item[], verb: string) => {
    edit((kids) => [...list, ...kids]);
    notify(`${verb} ${list.length === 1 ? list[0].name : `${list.length} files`} in ${here.name}`);
  };
  const upload = (files: FileList | null) => {
    if (!files?.length) return;
    add(Array.from(files).map((x) => f(x.name, kindOf(x.name), "Maya Chen", 0, Math.max(1, Math.round(x.size / 1024)))), "Uploaded");
  };
  const create = (kind: string) => {
    const name = { doc: "Untitled document", sheet: "Untitled spreadsheet", slides: "Untitled presentation", folder: "New folder" }[kind]!;
    add([f(name, kind as Kind, "Maya Chen", 0, kind === "folder" ? 0 : 4, kind === "folder" ? { children: [] } : {})], "Created");
  };
  const remove = (ids: string[]) => {
    const before = tree;
    edit((kids) => kids.filter((c) => !ids.includes(c.id)));
    setSelected([]);
    notify(`Deleted ${ids.length === 1 ? items.find((i) => i.id === ids[0])?.name : `${ids.length} items`}`, () => setTree(before));
  };
  const act = (it: Item, a: string) => {
    if (a === "open") open(it);
    else if (a === "copy") add([{ ...it, id: nid(), name: `${it.name} copy`, ago: 0 }], "Duplicated as");
    else if (a === "star") { edit((kids) => kids.map((c) => (c.id === it.id ? { ...c, starred: !c.starred } : c))); notify(it.starred ? `Removed ${it.name} from starred` : `Starred ${it.name}`); }
    else remove([it.id]);
  };
  const open = (it: Item) => (it.kind === "folder" ? go([...trail, it.id]) : notify(`Opening ${it.name}`));
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  return (
    <div className="yr-folder" data-selecting={selected.length || undefined}
      onKeyDown={(e: any) => { if (e.key === "Escape" && selected.length) setSelected([]); }}
      onDragOver={(e: any) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrop(true); } }}
      onDragLeave={(e: any) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrop(false); }}
      onDrop={(e: any) => { e.preventDefault(); setDrop(false); upload(e.dataTransfer.files); }}>
      <div className="yr-folder__top">
        <nav className="yr-folder__crumbs" aria-label="Breadcrumb">
          <ol>
            {onRoot && <li><button type="button" className="yr-folder__crumb" onClick={onRoot}>{rootLabel}</button><Icon name="right" size={14} /></li>}
            {chain.map((c, i) => (
              <li key={c.id}>
                {i === chain.length - 1 ? <span aria-current="page">{c.name}</span>
                  : <><button type="button" className="yr-folder__crumb" onClick={() => go(trail.slice(0, i))}>{c.name}</button><Icon name="right" size={14} /></>}
              </li>
            ))}
          </ol>
        </nav>
        <Menu label="Sort by" items={SORTS} value={sort} onSelect={setSort} align="end" trigger={<><Icon name="sort" size={14} />{SORTS.find((s) => s.id === sort)!.label}</>} />
        <Menu label="Create new" items={NEW} onSelect={create} align="end" trigger={<><Icon name="plus" size={14} />New</>} />
        <button type="button" className={k("btn")} data-primary onClick={() => fileInput.current?.click()}><Icon name="upload" size={14} />Upload</button>
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
      </div>

      {selected.length > 0 && (
        <div className="yr-folder__sel" role="region" aria-label="Selection">
          <span>{selected.length} selected</span>
          <button type="button" className={k("btn")} onClick={() => setSelected(items.map((i) => i.id))}>Select all</button>
          <button type="button" className={k("btn")} onClick={() => remove(selected)}><Icon name="trash" size={14} />Delete</button>
          <button type="button" className={k("iconbtn")} aria-label="Clear selection" onClick={() => setSelected([])}><Icon name="x" /></button>
        </div>
      )}

      {items.length ? (
        <ul key={here.id} className="yr-folder__grid" aria-label={`Contents of ${here.name}`} style={{ listStyle: "none", margin: 0, padding: 0 }} onKeyDown={(e) => gridKeys(e, ".yr-folder__open")}>
          {items.map((it, i) => (
            <li key={it.id} className="yr-folder__card" data-selected={selected.includes(it.id) || undefined} style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}>
              <input type="checkbox" className="yr-folder__check" checked={selected.includes(it.id)} onChange={() => toggle(it.id)} aria-label={`Select ${it.name}`} />
              <button type="button" className="yr-folder__open" onClick={() => open(it)} aria-label={`${it.kind === "folder" ? "Open folder" : "Open"} ${it.name}`}>
                <Thumb item={it} />
                <div className="yr-folder__name"><TypeBadge kind={it.kind} /><span>{it.name}</span>{it.starred && <span style={{ color: "var(--warn)", display: "flex" }}><Icon name="star" size={13} /></span>}</div>
                <div className="yr-folder__meta"><Avatar name={it.owner} size={16} />{when(it.ago)} · {it.kind === "folder" ? `${it.children?.length ?? 0} items` : bytes(it.kb)}</div>
              </button>
              <Menu className="yr-folder__more" label={`Actions for ${it.name}`} iconOnly triggerClass={k("iconbtn")} align="end" onSelect={(a) => act(it, a)}
                trigger={<Icon name="more" />}
                items={[{ id: "open", label: "Open", icon: "file" }, { id: "star", label: it.starred ? "Unstar" : "Star", icon: "star" }, { id: "copy", label: "Duplicate", icon: "plus" }, { id: "-", label: "" }, { id: "delete", label: "Delete", icon: "trash", danger: true }]} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="yr-folder__empty">
          <svg width="120" height="92" viewBox="0 0 120 92" aria-hidden="true" fill="none" strokeWidth="2" strokeLinejoin="round">
            <ellipse cx="60" cy="84" rx="40" ry="5" fill="var(--track)" />
            <g className="float">
              <rect x="34" y="10" width="40" height="50" rx="5" fill="var(--surface)" stroke="var(--line-strong)" transform="rotate(-8 54 35)" />
              <rect x="48" y="6" width="40" height="50" rx="5" fill="var(--surface)" stroke="var(--line-strong)" transform="rotate(7 68 31)" />
            </g>
            <path d="M18 38a5 5 0 0 1 5-5h22l7 7h45a5 5 0 0 1 5 5v31a5 5 0 0 1-5 5H23a5 5 0 0 1-5-5z" fill="color-mix(in srgb, var(--accent) 16%, var(--surface))" stroke="var(--accent)" />
          </svg>
          <h3>{here.name} is empty</h3>
          <p>Drop files anywhere on this page, or upload from your computer. New files appear here for everyone with access.</p>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className={k("btn")} data-primary onClick={() => fileInput.current?.click()}><Icon name="upload" size={14} />Upload files</button>
            <button type="button" className={k("btn")} onClick={() => create("doc")}><Icon name="file" size={14} />New document</button>
          </div>
        </div>
      )}
      {drop && <div className="yr-folder__drop">Drop to upload to {here.name}</div>}
    </div>
  );
}

export function Demo() {
  const [root] = useState(filesRoot);
  return (
    <AppShell active="files" title="Files">
      <FolderView folder={root} start={[root.children![0].id]} />
    </AppShell>
  );
}

export { CSS as FOLDER_CSS };
