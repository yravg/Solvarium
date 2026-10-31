// Dropzone: drag files in (documents fan out), then watch each upload with a type badge, progress, time left and retry on error.
import { useEffect, useRef, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-dropzone { width: 100%; max-width: 460px; font-family: var(--font); color: var(--ink); display: grid; gap: 12px; }
.yr-dropzone__zone { position: relative; display: grid; justify-items: center; gap: 6px; padding: 26px 20px 22px; border: 1.5px dashed var(--line-strong); border-radius: 16px;
  background: var(--surface); text-align: center; cursor: pointer; transition: border-color 200ms ease, background 200ms ease, transform 300ms cubic-bezier(.22,1,.36,1); }
.yr-dropzone__zone:hover { border-color: var(--ink-faint); }
.yr-dropzone__zone:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.yr-dropzone__zone[data-over] { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 7%, var(--surface)); transform: scale(1.015); }
.yr-dropzone__stack { position: relative; width: 120px; height: 74px; margin-bottom: 6px; }
.yr-dropzone__doc { position: absolute; left: 42px; top: 6px; width: 36px; height: 46px; border-radius: 6px; border: 1px solid var(--line-strong); background: var(--canvas);
  box-shadow: 0 8px 18px -10px rgba(0,0,0,.4); transform-origin: 50% 100%; transition: transform 460ms cubic-bezier(.34,1.56,.64,1); }
.yr-dropzone__doc::before, .yr-dropzone__doc::after { content: ""; position: absolute; left: 7px; right: 7px; height: 3px; border-radius: 2px; background: var(--track); }
.yr-dropzone__doc::before { top: 20px; } .yr-dropzone__doc::after { top: 27px; right: 13px; }
.yr-dropzone__doc span { position: absolute; left: 6px; top: 7px; width: 14px; height: 7px; border-radius: 2px; }
.yr-dropzone__doc:nth-child(1) { transform: rotate(-6deg); } .yr-dropzone__doc:nth-child(3) { transform: rotate(6deg); }
.yr-dropzone__zone:hover .yr-dropzone__doc:nth-child(1) { transform: translateX(-14px) rotate(-12deg); }
.yr-dropzone__zone:hover .yr-dropzone__doc:nth-child(3) { transform: translateX(14px) rotate(12deg); }
.yr-dropzone__zone[data-over] .yr-dropzone__doc:nth-child(1) { transform: translate(-30px, 4px) rotate(-22deg); }
.yr-dropzone__zone[data-over] .yr-dropzone__doc:nth-child(2) { transform: translateY(-10px); }
.yr-dropzone__zone[data-over] .yr-dropzone__doc:nth-child(3) { transform: translate(30px, 4px) rotate(22deg); }
.yr-dropzone__title { font-size: 15px; font-weight: 600; }
.yr-dropzone__hint { font-size: 13px; color: var(--ink-dim); }
.yr-dropzone__hint u { color: var(--accent); text-underline-offset: 3px; }
.yr-dropzone__list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.yr-dropzone__file { display: grid; grid-template-columns: 38px 1fr auto; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px;
  background: var(--surface); animation: yr-dropzone-in 420ms cubic-bezier(.22,1,.36,1) both; animation-delay: calc(var(--i) * 70ms); }
.yr-dropzone__file[data-state="error"] { border-color: color-mix(in srgb, var(--danger) 45%, var(--line)); }
.yr-dropzone__badge { display: grid; place-items: center; width: 38px; height: 44px; border-radius: 7px; color: #fff; font-size: 10px; font-weight: 700; letter-spacing: .04em;
  clip-path: polygon(0 0, 72% 0, 100% 22%, 100% 100%, 0 100%); }
.yr-dropzone__name { font-size: 14px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.yr-dropzone__meta { display: flex; gap: 8px; margin-top: 3px; font-size: 12px; color: var(--ink-faint); font-variant-numeric: tabular-nums; }
.yr-dropzone__meta[data-state="error"] { color: var(--danger); }
.yr-dropzone__meta[data-state="done"] { color: var(--ok); }
.yr-dropzone__bar { height: 4px; margin-top: 7px; border-radius: 99px; background: var(--track); overflow: hidden; }
.yr-dropzone__fill { height: 100%; border-radius: inherit; background: var(--accent); transform-origin: left; transition: transform 240ms linear, background 200ms ease; }
.yr-dropzone__file[data-state="error"] .yr-dropzone__fill { background: var(--danger); }
.yr-dropzone__file[data-state="done"] .yr-dropzone__fill { background: var(--ok); }
.yr-dropzone__acts { display: flex; gap: 4px; }
.yr-dropzone__icon { display: grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 8px; background: transparent; color: var(--ink-dim); cursor: pointer;
  transition: background 140ms ease, color 140ms ease, transform 160ms ease; }
.yr-dropzone__icon:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
.yr-dropzone__icon:active { transform: scale(.9); }
.yr-dropzone__icon:focus-visible { outline: 2px solid var(--accent); }
.yr-dropzone__icon--retry { color: var(--danger); }
.yr-dropzone__done { color: var(--ok); animation: yr-dropzone-pop 420ms cubic-bezier(.34,1.56,.64,1); }
.yr-dropzone--reduced * { animation: none !important; transition: none !important; }
@keyframes yr-dropzone-in { from { opacity: 0; transform: translateY(10px) scale(.98); } }
@keyframes yr-dropzone-pop { from { transform: scale(0); } }
`;

type Source = Pick<File, "name" | "size">;
type Item = { id: number; file: Source; progress: number; state: "uploading" | "done" | "error"; started: number; error?: string };

export type DropzoneProps = {
  /** Uploads one file and reports progress 0..1; reject to show an error with retry */
  upload: (file: Source, onProgress: (p: number) => void) => Promise<void>;
  accept?: string;
  hint?: string;
  /** Files already in the queue when the dropzone mounts */
  initial?: Source[];
};

const TYPES: Record<string, string> = { pdf: "#d1453b", png: "#7c5cff", jpg: "#7c5cff", svg: "#c2410c", csv: "#2f9e6f", xlsx: "#2f9e6f", docx: "#2f6fd0", zip: "#8b6b4a", mp4: "#b0457e" };
const ext = (n: string) => n.split(".").pop()!.toLowerCase();
const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
const left = (it: Item) => {
  if (it.progress < 0.04) return "Starting";
  const s = Math.ceil(((Date.now() - it.started) / 1000) * (1 - it.progress) / it.progress);
  return s >= 60 ? `${Math.ceil(s / 60)} min left` : `${s} s left`;
};

let seq = 0;

export function Dropzone({ upload, accept, hint = "PDF, images, spreadsheets up to 50 MB", initial = [] }: DropzoneProps) {
  useCss("dropzone", CSS);
  const reduced = useReducedMotion();
  const input = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [over, setOver] = useState(false);
  const [items, setItems] = useState<Item[]>([]);

  const patch = (id: number, p: Partial<Item>) => setItems((all) => all.map((it) => (it.id === id ? { ...it, ...p } : it)));
  const start = (file: Source, id = ++seq) => {
    const item: Item = { id, file, progress: 0, state: "uploading", started: Date.now() };
    setItems((all) => (all.some((it) => it.id === id) ? all.map((it) => (it.id === id ? item : it)) : [...all, item]));
    upload(file, (progress) => patch(id, { progress }))
      .then(() => patch(id, { progress: 1, state: "done" }))
      .catch((e: unknown) => patch(id, { state: "error", error: e instanceof Error ? e.message : "Upload failed" }));
  };

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    initial.forEach((f) => start(f));
  }, []);

  return (
    <div className={cx("yr-dropzone", reduced && "yr-dropzone--reduced")}>
      <div className="yr-dropzone__zone" role="button" tabIndex={0} data-over={over || undefined} aria-label="Upload files: drop them here or press Enter to browse"
        onClick={() => input.current?.click()}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
        onDragEnter={(e) => { e.preventDefault(); depth.current++; setOver(true); }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => { if (--depth.current <= 0) { depth.current = 0; setOver(false); } }}
        onDrop={(e) => { e.preventDefault(); depth.current = 0; setOver(false); [...e.dataTransfer.files].forEach((f) => start(f)); }}>
        <div className="yr-dropzone__stack" aria-hidden="true">
          {["#2f9e6f", "#d1453b", "#2f6fd0"].map((c) => <div key={c} className="yr-dropzone__doc"><span style={{ background: c }} /></div>)}
        </div>
        <div className="yr-dropzone__title">{over ? "Release to upload" : "Drop files here"}</div>
        <div className="yr-dropzone__hint">or <u>browse your computer</u> · {hint}</div>
        <input ref={input} type="file" multiple accept={accept} hidden onChange={(e) => { [...(e.target.files ?? [])].forEach((f) => start(f)); e.target.value = ""; }} />
      </div>
      {items.length > 0 && (
        <ul className="yr-dropzone__list" aria-label="Uploads">
          {items.map((it, i) => {
            const x = ext(it.file.name);
            return (
              <li key={it.id} className="yr-dropzone__file" data-state={it.state} style={{ ["--i" as string]: i }}>
                <span className="yr-dropzone__badge" style={{ background: TYPES[x] ?? "#64748b" }} aria-hidden="true">{x.toUpperCase().slice(0, 4)}</span>
                <div style={{ minWidth: 0 }}>
                  <div className="yr-dropzone__name">{it.file.name}</div>
                  <div className="yr-dropzone__meta" data-state={it.state}>
                    {it.state === "error" ? <span role="alert">{it.error}</span>
                      : it.state === "done" ? <span>{size(it.file.size)} · Uploaded</span>
                      : <><span>{size(it.file.size * it.progress)} of {size(it.file.size)}</span><span>{left(it)}</span></>}
                  </div>
                  <div className="yr-dropzone__bar" role="progressbar" aria-label={`${it.file.name} upload`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(it.progress * 100)}>
                    <div className="yr-dropzone__fill" style={{ transform: `scaleX(${it.progress})` }} />
                  </div>
                </div>
                <div className="yr-dropzone__acts">
                  {it.state === "done" && (
                    <svg className="yr-dropzone__done" width="30" height="30" viewBox="0 0 30 30" aria-label="Uploaded"><circle cx="15" cy="15" r="9" fill="currentColor" opacity=".16" /><path d="M11 15.5l3 3 5-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  )}
                  {it.state === "error" && (
                    <button type="button" className="yr-dropzone__icon yr-dropzone__icon--retry" aria-label={`Retry ${it.file.name}`} onClick={() => start(it.file, it.id)}>
                      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13.5 8A5.5 5.5 0 113 4.8M3 1.5v3.5h3.5" /></svg>
                    </button>
                  )}
                  <button type="button" className="yr-dropzone__icon" aria-label={`Remove ${it.file.name}`} onClick={() => setItems((all) => all.filter((x2) => x2.id !== it.id))}>
                    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// Demo uploader: steady fake progress; files named "*-draft*" fail once at about 60 percent.
function fakeUpload(file: Source, onProgress: (p: number) => void, failed: Set<string>) {
  return new Promise<void>((resolve, reject) => {
    let p = 0;
    const rate = 0.02 + Math.random() * 0.03;
    const t = setInterval(() => {
      p = Math.min(1, p + rate * (0.6 + Math.random() * 0.8));
      if (file.name.includes("-draft") && !failed.has(file.name) && p > 0.6) {
        clearInterval(t);
        failed.add(file.name);
        reject(new Error("Connection lost · try again"));
      } else if (p >= 1) { clearInterval(t); resolve(); } else onProgress(p);
    }, 250);
  });
}

export function Demo() {
  const failed = useRef(new Set<string>());
  return (
    <div style={{ width: 440, minHeight: 560, padding: 8 }}>
      <Dropzone upload={(f, p) => fakeUpload(f, p, failed.current)} initial={[
        { name: "q3-board-report.pdf", size: 4_800_000 },
        { name: "pricing-draft.xlsx", size: 1_250_000 },
        { name: "hero-shot.png", size: 2_900_000 },
      ]} />
    </div>
  );
}
