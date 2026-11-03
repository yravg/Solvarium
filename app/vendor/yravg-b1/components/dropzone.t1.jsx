// Vendored from yravg UI B1: src/own/components/dropzone.t1.tsx, commit a86681b5de28c47e14abcb3d55d4caaa3d671593
// (snapshot in docs/design/home-tab-canvas/b1-src/own/components/dropzone.t1.tsx). Used by app/src/views/HomeDrop.jsx (HOM-027).
// Converted for React 18.3.1 and plain JSX; the logic, markup, classes and CSS are the source's. The only changes:
// - TypeScript types removed (UploadStatus, UploadItem, DropzoneProps, Entry, Incoming, the parameter annotations and the `!` assertions).
// - React 19 `<style href precedence>` replaced by `useCss` from ../_shared.tsx (React 18 does not hoist it), the CSS injected once.
// - One optional prop `say(key, vals)`: returns the text for a key or nothing, then the source's English shows. Every visible string
//   goes through it (t below), so the app can translate it; partOf and timeLeft take t as their last argument for the same reason.
// Original header:
// Dropzone, template 1: affectUI's Dropzone (clean style), ported one to one.
// Drop or browse files; each gets a row with a typed file icon, progress, time left, retry and remove.
// Uploads are simulated unless onUpload is given; wrong types and oversize files get an error row.
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useCss } from "../_shared.tsx";

const MB = 1048576;
const ext = (name) => (name.includes(".") ? name.split(".").pop().toLowerCase() : "");
const GB = 1024 * MB;
const count = new Intl.NumberFormat("en");
const positive = (n) => (Number.isFinite(n) && n > 0 ? n : 0);
const bytes = (n) => {
  const b = positive(n);
  return b < 1024
    ? `${Math.round(b)} B`
    : b < MB
      ? `${count.format(Math.round(b / 1024))} KB`
      : b < GB
        ? `${(b / MB).toFixed(+(b < 10 * MB))} MB`
        : `${count.format(Number((b / GB).toFixed(1)))} GB`;
};
const english = (key, en) => en;
/** "1.2 of 4.2 MB": the loaded part in the unit of the total. */
const partOf = (loaded, total, t = english) => {
  const tt = positive(total);
  const l = Math.min(positive(loaded), tt);
  const a = tt < 1024 ? `${Math.round(l)}` : tt < MB ? `${count.format(Math.round(l / 1024))}` : tt < GB ? `${(l / MB).toFixed(1)}` : `${(l / GB).toFixed(1)}`;
  return t("part", `${a} of ${bytes(tt)}`, { a, b: bytes(tt) });
};
const timeLeft = (s, t = english) =>
  Number.isFinite(s)
    ? s < 1
      ? t("almost", "almost done")
      : s < 60
        ? t("left", `${Math.ceil(s)}s left`, { t: `${Math.ceil(s)}s` })
        : s < 3600
          ? t("left", `${Math.ceil(s / 60)} min left`, { t: `${Math.ceil(s / 60)} min` })
          : s < 86400
            ? t("left", `${Math.ceil(s / 3600)} h left`, { t: `${Math.ceil(s / 3600)} h` })
            : t("left", `${Math.ceil(s / 86400)} d left`, { t: `${Math.ceil(s / 86400)} d` })
    : t("starting", "starting");
const clamp01 = (n) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
/** Long names keep their ending visible: head truncates, the last 14 characters stay (not for RTL scripts). */
const splitName = (name) => (name.length > 24 && !/[֐-ࣿ]/.test(name) ? [name.slice(0, -14), name.slice(-14)] : null);
const KINDS = [
  { exts: ["pdf"], color: "#e5484d" },
  { exts: ["xls", "xlsx", "csv", "numbers"], color: "#1a9a52" },
  { exts: ["doc", "docx", "txt", "md", "pages", "rtf"], color: "#0060e2" },
  { exts: ["png", "jpg", "jpeg", "gif", "webp", "svg", "heic", "avif"], color: "#5B5BD6" },
  { exts: ["mp4", "mov", "webm", "mp3", "wav"], color: "#e8a20c" },
  { exts: ["ppt", "pptx", "key"], color: "#e8590c" },
];
const colorOf = (name) => KINDS.find((k) => k.exts.includes(ext(name)))?.color ?? "#8f8f8f";
/** Simulated upload time: about 1.2 MB/s, between 2.6 and 9 seconds. */
const simDuration = (size) => Math.min(9000, Math.max(2600, (size / (1.2 * MB)) * 1000));
let seq = 0;
const newId = () => `f${Date.now().toString(36)}${(seq++).toString(36)}`;

const Glyph = ({ d, solid, className }) => (
  <svg viewBox={solid ? "0 0 16 16" : "0 0 24 24"} className={["ui-dzc__glyph", className].filter(Boolean).join(" ")} data-solid={solid || undefined} aria-hidden="true">
    <path d={d} />
  </svg>
);
const PATHS = {
  upload: "M12 15V4M7.5 8.5 12 4l4.5 4.5M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15",
  close: "M7 7l10 10M17 7 7 17",
  retry: "M20 12a8 8 0 1 1-2.34-5.66L20 8.5M20 4v4.5h-4.5",
  checkCircle: "M1.5 8a6.5 6.5 0 1 1 13 0 6.5 6.5 0 0 1-13 0Zm8.9-1.2a.5.5 0 0 0-.8-.6L7.44 9.23 6.35 8.15a.5.5 0 1 0-.7.7l1.5 1.5a.5.5 0 0 0 .76-.06l2.5-3.5Z",
  alertCircle: "M1.5 8a6.5 6.5 0 1 1 13 0 6.5 6.5 0 0 1-13 0ZM8 4.6a.6.6 0 0 0-.6.6v3.2a.6.6 0 0 0 1.2 0V5.2a.6.6 0 0 0-.6-.6Zm0 6.9a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Z",
};

function FileIcon({ name }) {
  return (
    <svg viewBox="0 0 16 16" className="ui-dzc__file" aria-hidden="true">
      <path className="ui-dzc__file-sheet" d="M4 1.75h5l3.25 3.25v8A1.25 1.25 0 0 1 11 14.25H4A1.25 1.25 0 0 1 2.75 13V3A1.25 1.25 0 0 1 4 1.75Z" />
      <path className="ui-dzc__file-fold" d="M9 1.75V4a1 1 0 0 0 1 1h2.25" />
      <rect x="1" y="8.5" width="9" height="4.5" rx="1.25" fill={colorOf(name)} />
    </svg>
  );
}

function Badge({ name, end }) {
  const label = (ext(name) || "file").slice(0, 4).toUpperCase();
  const width = Math.max(18, label.length * 5.2 + 8);
  const x = end ? 30 - width : 0;
  return (
    <svg viewBox="0 0 30 36" className="ui-dzc__badge" aria-hidden="true">
      <path d="M5 1h14l10 10v20a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V5a4 4 0 0 1 4-4z" className="ui-dzc__badge-sheet" />
      <path d="M19 1v6a4 4 0 0 0 4 4h6" className="ui-dzc__badge-fold" />
      <rect x={x} y="19" width={width} height="11" rx="3" fill={colorOf(name)} fillOpacity="0.12" />
      <text x={x + 4} y="27.2" className="ui-dzc__badge-text" fill={colorOf(name)}>
        {label}
      </text>
    </svg>
  );
}

function Stack() {
  return (
    <span className="ui-dzc__stack" aria-hidden="true">
      <span className="ui-dzc__sheet ui-dzc__sheet-l">
        <Badge name="file.pdf" />
      </span>
      <span className="ui-dzc__sheet ui-dzc__sheet-r">
        <Badge name="file.png" end />
      </span>
      <span className="ui-dzc__sheet ui-dzc__sheet-m">
        <Glyph d={PATHS.upload} />
      </span>
    </span>
  );
}

const SAMPLE = [
  { name: "Q3-Board-Report.pdf", size: 4.2 * MB },
  { name: "Hero-Shot.png", size: 2.6 * MB },
  { name: "Budget-2027.xlsx", size: 1.3 * MB, failAt: 0.62 },
  { name: "Product-Demo.mp4", size: 48 * MB },
];

export function Dropzone({ accept, maxSize = 25 * MB, onUpload, onChange, hint, autoplay = false, className, say }) {
  useCss("ui-dropzone-clean", CSS);
  const t = (key, en, vals) => (say && say(key, vals || {})) || en;
  const [items, setItems] = useState([]);
  const [dragCount, setDragCount] = useState(0);
  const [announce, setAnnounce] = useState("");
  const [, tick] = useState(0);
  const inputRef = useRef(null);
  const bodyRef = useRef(null);
  const innerRef = useRef(null);
  const dragDepth = useRef(0);
  const latest = useRef(items);
  latest.current = items;
  const id = useId();
  const exts = accept?.map((a) => a.replace(/^\./, "").toLowerCase());
  const types = exts?.length
    ? exts.length <= 3
      ? exts.map((e) => e.toUpperCase()).join(", ")
      : `${exts
          .slice(0, 3)
          .map((e) => e.toUpperCase())
          .join(", ")} and more`
    : "Any file";
  const limit = Number.isFinite(maxSize) && maxSize > 0 ? maxSize : Infinity;
  const hintText = hint ?? (limit < Infinity ? `${types} · up to ${bytes(limit)} each` : types);

  useEffect(() => {
    onChange?.(items.filter((i) => !i.removing).map(({ id, name, size, status, progress, error, file }) => ({ id, name, size, status, progress, error, file })));
  }, [items]);
  // The body animates its height to the content's.
  useLayoutEffect(() => {
    const body = bodyRef.current;
    const inner = innerRef.current;
    if (!body || !inner) return;
    const sync = () => (body.style.height = `${inner.offsetHeight}px`);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  const patch = (itemId, change) => setItems((prev) => prev.map((i) => (i.id === itemId ? { ...i, ...change } : i)));
  const add = (incoming) => {
    const itemId = newId();
    let error;
    if (exts?.length && !exts.includes(ext(incoming.name)))
      error = ext(incoming.name) ? t("unsupported", `.${ext(incoming.name)} files aren't supported`, { ext: ext(incoming.name) }) : t("unsupported_any", "This file type isn't supported");
    else if (incoming.size > limit) error = t("too_large", `Too large – max ${bytes(limit)}`, { max: bytes(limit), size: incoming.size });
    const entry = {
      id: itemId,
      name: incoming.name,
      size: positive(incoming.size),
      file: incoming.file,
      status: error ? "error" : "uploading",
      progress: 0,
      error,
      failAt: incoming.failAt,
      startedAt: performance.now(),
      duration: simDuration(positive(incoming.size)),
    };
    setItems((prev) => [...prev, entry]);
    if (error) setAnnounce(t("announce_error", `${incoming.name}: ${error}`, { name: incoming.name, error }));
    else if (onUpload && incoming.file) upload(entry);
  };
  const upload = (entry) => {
    onUpload(entry.file, (p) =>
      setItems((prev) => prev.map((i) => (i.id === entry.id && i.status === "uploading" ? { ...i, progress: Math.max(i.progress, clamp01(p)) } : i))),
    )
      .then(() => {
        patch(entry.id, { status: "done", progress: 1 });
        setAnnounce(t("announce_done", `${entry.name} uploaded`, { name: entry.name }));
      })
      .catch((err) => {
        const message = err instanceof Error && err.message ? err.message : t("failed", "Upload failed");
        patch(entry.id, { status: "error", error: message, retryable: true });
        setAnnounce(t("announce_error", `${entry.name}: ${message}`, { name: entry.name, error: message }));
      });
  };
  const addFiles = (files) => Array.from(files).forEach((file) => add({ name: file.name, size: file.size, file }));
  const simulating = items.some((i) => i.status === "uploading" && (!onUpload || !i.file));

  // Simulated uploads: progress follows the clock with a little jitter; failAt makes one fail on purpose.
  useEffect(() => {
    if (!simulating) return;
    const timer = window.setInterval(() => {
      const now = performance.now();
      setItems((prev) =>
        prev.map((i) => {
          if (i.status !== "uploading" || (onUpload && i.file)) return i;
          const tt = Math.min(1, (now - i.startedAt) / i.duration);
          const progress = Math.max(i.progress, tt < 1 ? tt * (0.92 + Math.random() * 0.08) : 1);
          if (i.failAt !== undefined && progress >= i.failAt) {
            setAnnounce(`${i.name}: upload failed`);
            return { ...i, progress: i.failAt, status: "error", error: "Connection lost", retryable: true };
          }
          if (progress >= 1) {
            setAnnounce(`${i.name} uploaded`);
            return { ...i, progress: 1, status: "done" };
          }
          return { ...i, progress };
        }),
      );
    }, 90);
    return () => clearInterval(timer);
  }, [simulating, onUpload]);
  // Re-render twice a second so "time left" counts down for real uploads too.
  useEffect(() => {
    if (!items.some((i) => i.status === "uploading")) return;
    const timer = window.setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, [items]);
  useEffect(() => {
    if (!autoplay) return;
    const timers = [
      window.setTimeout(() => setDragCount(SAMPLE.length), 700),
      window.setTimeout(() => {
        setDragCount(0);
        SAMPLE.forEach((file, i) => window.setTimeout(() => add(file), i * 140));
      }, 1900),
    ];
    return () => timers.forEach(clearTimeout);
  }, [autoplay]);

  const retry = (entry) => {
    patch(entry.id, { status: "uploading", progress: 0, error: undefined, retryable: false, failAt: undefined, startedAt: performance.now() });
    if (onUpload && entry.file) upload({ ...entry, progress: 0 });
  };
  const remove = (itemId) => {
    patch(itemId, { removing: true });
    window.setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== itemId)), 480);
  };
  const clear = () => latest.current.filter((i) => i.status !== "uploading").forEach((i) => remove(i.id));
  const hasFiles = (e) => Array.from(e.dataTransfer.types).includes("Files");
  const onDragEnter = (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragCount(Math.max(1, e.dataTransfer.items.length));
  };
  const onDragOver = (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDragLeave = () => {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (!dragDepth.current) setDragCount(0);
  };
  const onDrop = (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragCount(0);
    addFiles(e.dataTransfer.files);
  };

  const visible = items.filter((i) => !i.removing);
  const uploading = visible.filter((i) => i.status === "uploading");
  const done = visible.filter((i) => i.status === "done");
  const failed = visible.filter((i) => i.status === "error");
  const now = performance.now();
  let summary = null;
  if (visible.length) {
    if (uploading.length) {
      const total = uploading.reduce((sum, i) => sum + i.size, 0);
      const loaded = uploading.reduce((sum, i) => sum + i.size * i.progress, 0);
      const label = t("reading", `Uploading ${count.format(uploading.length)} of ${count.format(visible.length)}`, { a: uploading.length, b: visible.length });
      summary = (
        <span className="ui-dzc__summary">
          <span className="ui-dzc__shimmer" data-text={label}>
            {label}
          </span>
          <span className="ui-dzc__dot">·</span>
          {partOf(loaded, total, t)}
        </span>
      );
    } else
      summary = (
        <span className="ui-dzc__summary ui-dzc__summary-done">
          {failed.length ? <Glyph d={PATHS.alertCircle} solid className="ui-dzc__warn" /> : <Glyph d={PATHS.checkCircle} solid className="ui-dzc__ok" />}
          {failed.length
            ? t("uploaded_of", `${count.format(done.length)} of ${count.format(visible.length)} uploaded`, { a: done.length, b: visible.length })
            : t("uploaded", `${count.format(done.length)} ${done.length === 1 ? "file" : "files"} uploaded`, { n: done.length })}
        </span>
      );
  }

  return (
    <div className={["ui-dzc", className].filter(Boolean).join(" ")}>
      <div className="ui-dzc__card">
        <div ref={bodyRef} className="ui-dzc__body">
          <div ref={innerRef} className="ui-dzc__inner">
            <input
              ref={inputRef}
              id={id}
              type="file"
              multiple
              accept={accept?.join(",")}
              className="ui-dzc__input"
              tabIndex={-1}
              onChange={(e) => {
                if (e.target.files) addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="ui-dzc__area"
              data-dragging={dragCount > 0 || undefined}
              aria-describedby={`${id}-hint`}
              onClick={() => inputRef.current?.click()}
              onDragEnter={onDragEnter}
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
            >
              <Stack />
              <span key={dragCount ? "drop" : "idle"} className="ui-dzc__title">
                {dragCount ? (
                  t("release", `Release to upload ${dragCount === 1 ? "1 file" : `${count.format(dragCount)} files`}`, { n: dragCount })
                ) : (
                  <>
                    <span className="ui-dzc__for-mouse">
                      {t("drop", "Drop files here or ")}<span className="ui-dzc__browse">{t("browse", "browse")}</span>
                    </span>
                    <span className="ui-dzc__for-touch">
                      {t("tap", "Tap to ")}<span className="ui-dzc__browse">{t("choose", "choose files")}</span>
                    </span>
                  </>
                )}
              </span>
              <span className="ui-dzc__hint" id={`${id}-hint`}>
                {hintText}
              </span>
            </button>
            <ul className="ui-dzc__list" aria-label={t("list", "Uploads")}>
              {items.map((item) => {
                const secondsLeft = item.status === "uploading" ? ((1 - item.progress) * (now - item.startedAt)) / Math.max(0.05, item.progress) / 1000 : 0;
                const parts = splitName(item.name);
                return (
                  <li key={item.id} className="ui-dzc__row" data-status={item.status} data-removing={item.removing || undefined}>
                    <div className="ui-dzc__row-inner">
                      <FileIcon name={item.name} />
                      <div className="ui-dzc__info">
                        <div className="ui-dzc__line">
                          <span className="ui-dzc__name" title={item.name} dir="auto">
                            {parts ? (
                              <>
                                <span className="ui-dzc__name-head">{parts[0]}</span>
                                <span className="ui-dzc__name-tail">{parts[1]}</span>
                              </>
                            ) : (
                              item.name
                            )}
                          </span>
                          {item.status === "done" && (
                            <span className="ui-dzc__done" aria-label={t("done", "Uploaded")}>
                              <Glyph d={PATHS.checkCircle} solid />
                            </span>
                          )}
                        </div>
                        <div key={item.status} className="ui-dzc__meta">
                          {item.status === "uploading" && (
                            <>
                              {partOf(item.size * item.progress, item.size, t)}
                              <span className="ui-dzc__dot">·</span>
                              {item.progress < 0.04 ? t("starting", "starting") : timeLeft(secondsLeft, t)}
                            </>
                          )}
                          {item.status === "done" && bytes(item.size)}
                          {item.status === "error" && (
                            <span className="ui-dzc__error" dir="auto">
                              {item.error}
                            </span>
                          )}
                        </div>
                        {(item.status !== "error" || item.retryable) && (
                          <div
                            className="ui-dzc__bar"
                            data-hidden={item.status === "done" || undefined}
                            role="progressbar"
                            aria-label={t("bar", `${item.name} upload`, { name: item.name })}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(item.progress * 100)}
                          >
                            <span style={{ transform: `scaleX(${item.progress})` }} />
                          </div>
                        )}
                      </div>
                      <div className="ui-dzc__actions">
                        {item.status === "error" && item.retryable && (
                          <button type="button" className="ui-dzc__icon-btn ui-dzc__retry" aria-label={t("retry", `Retry ${item.name}`, { name: item.name })} onClick={() => retry(item)}>
                            <Glyph d={PATHS.retry} />
                          </button>
                        )}
                        <button type="button" className="ui-dzc__icon-btn" aria-label={t("remove", `Remove ${item.name}`, { name: item.name })} onClick={() => remove(item.id)}>
                          <Glyph d={PATHS.close} />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <div className="ui-dzc__foot">
          {summary ?? <span className="ui-dzc__foot-idle">{t("no_files", "No files yet")}</span>}
          {(done.length > 0 || failed.length > 0) && !uploading.length && (
            <button type="button" className="ui-dzc__clear" onClick={clear}>
              {t("clear", "Clear")}
            </button>
          )}
        </div>
      </div>
      <span className="ui-dzc__live" aria-live="polite">
        {announce}
      </span>
    </div>
  );
}

const CSS = `.ui-dzc{--ui-dzc-card: #ffffff;--ui-dzc-ink: rgba(0, 0, 0, 0.88);--ui-dzc-strong: #000000;--ui-dzc-text: rgba(0, 0, 0, 0.61);--ui-dzc-muted: rgba(0, 0, 0, 0.45);--ui-dzc-faint: rgba(0, 0, 0, 0.27);--ui-dzc-icon: rgba(0, 0, 0, 0.447);--ui-dzc-line: rgba(0, 0, 0, 0.06);--ui-dzc-dash: rgba(0, 0, 0, 0.12);--ui-dzc-dash-hover: rgba(0, 0, 0, 0.2);--ui-dzc-sheet-line: rgba(0, 0, 0, 0.14);--ui-dzc-track: rgba(0, 0, 0, 0.06);--ui-dzc-wash: rgba(0, 0, 0, 0.03);--ui-dzc-wash-big: rgba(0, 0, 0, 0.015);--ui-dzc-flash: rgba(0, 0, 0, 0.06);--ui-dzc-accent: rgba(0, 96, 226, 0.765);--ui-dzc-accent-soft: rgba(0, 96, 226, 0.035);--ui-dzc-ok: #1a9a52;--ui-dzc-warn: #e8a20c;--ui-dzc-danger: #e5484d;--ui-dzc-shine: rgba(255, 255, 255, 0.82);--ui-dzc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-dzc-focus: rgba(0, 96, 226, 0.35);--ui-dzc-ease: cubic-bezier(0.22, 1, 0.36, 1);position: relative;box-sizing: border-box;container-type: inline-size;display: grid;width: 100%;max-width: 520px;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-dzc-ink);-webkit-font-smoothing: antialiased}.ui-dzc *, .ui-dzc *::before, .ui-dzc *::after{box-sizing: border-box}:where(.ui-dzc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;cursor: pointer}:where(.ui-dzc) svg{display: block;flex: none}.ui-dzc button:focus-visible{outline: 2px solid var(--ui-dzc-focus);outline-offset: 1px}.ui-dzc__glyph{width: 16px;height: 16px;fill: none;stroke: currentColor;stroke-width: 1.65;stroke-linecap: round;stroke-linejoin: round}.ui-dzc__glyph[data-solid]{fill: currentColor;stroke: none}.ui-dzc__card{overflow: hidden;border-radius: 10px;background: var(--ui-dzc-card);box-shadow: var(--ui-dzc-shadow)}.ui-dzc__body{overflow: hidden;transition: height 360ms var(--ui-dzc-ease)}.ui-dzc__inner{display: flow-root;padding: 8px 8px 4px}.ui-dzc__input{position: absolute;width: 1px;height: 1px;opacity: 0;pointer-events: none}.ui-dzc__area{position: relative;display: grid;justify-items: center;width: 100%;margin-bottom: 4px;padding: 24px 16px 20px;border: 1px dashed var(--ui-dzc-dash);border-radius: 10px;background: var(--ui-dzc-card);text-align: center;transition: background-color 160ms ease, border-color 160ms ease}.ui-dzc__area:hover{border-color: var(--ui-dzc-dash-hover);background-color: var(--ui-dzc-wash-big)}.ui-dzc__area[data-dragging]{border-color: var(--ui-dzc-accent);background-color: var(--ui-dzc-accent-soft)}.ui-dzc__area:focus-visible{outline-offset: 2px}.ui-dzc__stack{position: relative;width: 64px;height: 44px;margin-bottom: 12px}.ui-dzc__sheet{position: absolute;left: 50%;bottom: 0;width: 30px;height: 36px;margin-left: -15px;border-radius: 6px;background: var(--ui-dzc-card);box-shadow: var(--ui-dzc-shadow);transition: transform 420ms var(--ui-dzc-ease)}.ui-dzc__sheet-l, .ui-dzc__sheet-r{background: none;box-shadow: none;filter: drop-shadow(0 1px 1.5px rgba(0, 0, 0, 0.05))}.ui-dzc__sheet .ui-dzc__badge{width: 100%;height: 100%}.ui-dzc__sheet-l{transform: translate(-12px, 2px) rotate(-10deg)}.ui-dzc__sheet-r{transform: translate(12px, 2px) rotate(10deg)}.ui-dzc__sheet-m{display: grid;place-items: center;transform: translateY(-2px)}.ui-dzc__sheet-m .ui-dzc__glyph{color: var(--ui-dzc-icon);transition: color 160ms ease}.ui-dzc__area:hover .ui-dzc__sheet-m{transform: translateY(-4px)}.ui-dzc__area:hover .ui-dzc__sheet-m .ui-dzc__glyph{color: var(--ui-dzc-ink)}.ui-dzc__area[data-dragging] .ui-dzc__sheet-l{transform: translate(-28px, 0) rotate(-16deg)}.ui-dzc__area[data-dragging] .ui-dzc__sheet-r{transform: translate(28px, 0) rotate(16deg)}.ui-dzc__area[data-dragging] .ui-dzc__sheet-m{transform: translateY(-8px) scale(1.05)}.ui-dzc__area[data-dragging] .ui-dzc__sheet-m .ui-dzc__glyph{color: var(--ui-dzc-accent);animation: ui-dzc-bob 900ms ease-in-out infinite}.ui-dzc__badge-sheet{fill: var(--ui-dzc-card);stroke: var(--ui-dzc-sheet-line);stroke-width: 0.9}.ui-dzc__badge-fold{fill: none;stroke: var(--ui-dzc-sheet-line);stroke-width: 0.9;stroke-linejoin: round}.ui-dzc__badge-text{font-family: inherit;font-size: 6.5px;font-weight: 500;letter-spacing: 0.04em}.ui-dzc__title{font-size: 13px;line-height: 20px;font-weight: 500;color: var(--ui-dzc-ink);animation: ui-dzc-in 260ms var(--ui-dzc-ease) both}.ui-dzc__browse{color: var(--ui-dzc-accent)}.ui-dzc__hint{font-size: 12px;line-height: 16px;color: var(--ui-dzc-muted);overflow-wrap: anywhere}.ui-dzc__list{display: grid;margin: 0;padding: 0;list-style: none}.ui-dzc__list{max-height: 360px;overflow-y: auto;overscroll-behavior: contain}.ui-dzc__row{display: grid;grid-template-rows: 1fr;animation: ui-dzc-grow 420ms var(--ui-dzc-ease) both;transition: grid-template-rows 260ms var(--ui-dzc-ease), opacity 200ms ease}.ui-dzc__row[data-removing]{grid-template-rows: 0fr;opacity: 0;transition: grid-template-rows 260ms var(--ui-dzc-ease) 200ms, opacity 220ms ease 180ms}.ui-dzc__row-inner{position: relative;isolation: isolate;display: flex;align-items: center;gap: 10px;min-height: 0;overflow: hidden;padding: 8px 0 8px 8px}.ui-dzc__row-inner::before{content: "";position: absolute;inset: 2px 0;border-radius: 6px;background: var(--ui-dzc-flash);opacity: 0;pointer-events: none;z-index: -1}.ui-dzc__row[data-removing] .ui-dzc__row-inner::before{animation: ui-dzc-flash 280ms ease-out both}.ui-dzc__row[data-removing]{pointer-events: none}.ui-dzc__row[data-removing] .ui-dzc__icon-btn{background: none}.ui-dzc__row + .ui-dzc__row .ui-dzc__row-inner{border-top: 0.5px solid var(--ui-dzc-line)}.ui-dzc__file{align-self: flex-start;width: 16px;height: 16px;margin-top: 2px;overflow: visible}.ui-dzc__file-sheet, .ui-dzc__file-fold{fill: none;stroke: var(--ui-dzc-icon);stroke-width: 1.1;stroke-linecap: round;stroke-linejoin: round}.ui-dzc__file-sheet{fill: var(--ui-dzc-card)}.ui-dzc__info{flex: 1;min-width: 0}.ui-dzc__line{display: flex;align-items: center;gap: 6px;min-width: 0}.ui-dzc__name{overflow: hidden;font-size: 13px;line-height: 20px;font-weight: 500;color: var(--ui-dzc-ink);white-space: nowrap;text-overflow: ellipsis}.ui-dzc__name:has(> .ui-dzc__name-head){display: flex;min-width: 0}.ui-dzc__name-head{min-width: 0;overflow: hidden;text-overflow: ellipsis}.ui-dzc__name-tail{flex: none;white-space: pre}.ui-dzc__done{display: grid;place-items: center;flex: none;color: var(--ui-dzc-ok);animation: ui-dzc-pop 420ms cubic-bezier(0.34, 1.56, 0.64, 1) both}.ui-dzc__done .ui-dzc__glyph{width: 14px;height: 14px}.ui-dzc__meta{font-size: 12px;line-height: 16px;font-variant-numeric: tabular-nums;color: var(--ui-dzc-muted);animation: ui-dzc-in 240ms var(--ui-dzc-ease) both}.ui-dzc__dot{margin: 0 5px;color: var(--ui-dzc-faint)}.ui-dzc__error{color: var(--ui-dzc-danger);overflow-wrap: anywhere}.ui-dzc__row[data-status="error"] .ui-dzc__row-inner{animation: ui-dzc-shake 380ms ease both}.ui-dzc__bar{position: relative;height: 2px;margin-top: 6px;margin-bottom: 2px;overflow: hidden;border-radius: 1px;background: var(--ui-dzc-track);transition: height 320ms var(--ui-dzc-ease) 250ms, margin 320ms var(--ui-dzc-ease) 250ms, opacity 200ms ease 200ms}.ui-dzc__bar[data-hidden]{height: 0;margin-top: 0;margin-bottom: 0;opacity: 0}.ui-dzc__bar > span{position: absolute;inset: 0;border-radius: inherit;background: var(--ui-dzc-accent);transform-origin: left;transition: transform 200ms linear, background-color 200ms ease}.ui-dzc__row[data-status="error"] .ui-dzc__bar > span{background: var(--ui-dzc-danger)}.ui-dzc__actions{display: flex;flex: none;gap: 2px}.ui-dzc__icon-btn{display: grid;place-items: center;width: 28px;height: 28px;border-radius: 6px;color: var(--ui-dzc-icon);transition: background-color 120ms ease, color 120ms ease}.ui-dzc__icon-btn:hover{background: var(--ui-dzc-wash);color: var(--ui-dzc-ink)}.ui-dzc__retry:active .ui-dzc__glyph{transform: rotate(120deg);transition: transform 300ms var(--ui-dzc-ease)}.ui-dzc__foot{display: flex;align-items: center;justify-content: space-between;gap: 12px;height: 44px;padding: 0 8px 0 16px;border-top: 0.5px solid var(--ui-dzc-line);font-size: 12px;line-height: 16px;font-variant-numeric: tabular-nums;color: var(--ui-dzc-muted)}.ui-dzc__foot > span{min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis;animation: ui-dzc-in 240ms var(--ui-dzc-ease) both}.ui-dzc__summary{color: var(--ui-dzc-text)}.ui-dzc__summary .ui-dzc__dot{color: var(--ui-dzc-faint)}.ui-dzc__summary-done{display: inline-flex;align-items: center;gap: 6px;color: var(--ui-dzc-ink)}.ui-dzc__ok{color: var(--ui-dzc-ok)}.ui-dzc__warn{color: var(--ui-dzc-warn)}.ui-dzc__summary-done .ui-dzc__glyph{width: 16px;height: 16px}.ui-dzc__clear{flex: none;height: 28px;padding: 0 10px;border-radius: 6px;background: var(--ui-dzc-card);box-shadow: var(--ui-dzc-shadow);font-size: 13px;line-height: 20px;font-weight: 500;color: var(--ui-dzc-strong);transition: background-color 120ms ease;animation: ui-dzc-in 240ms var(--ui-dzc-ease) both}.ui-dzc__clear:hover{background: #fafafa}.ui-dzc__live{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}.ui-dzc__shimmer{position: relative}.ui-dzc__shimmer::after{content: attr(data-text);content: attr(data-text) / "";position: absolute;inset: 0;white-space: nowrap;color: transparent;background: linear-gradient(90deg, transparent 38%, var(--ui-dzc-shine) 50%, transparent 62%) 100% 0 / 300% 100% no-repeat;-webkit-background-clip: text;background-clip: text;animation: ui-dzc-sweep 1.6s linear infinite;pointer-events: none}@keyframes ui-dzc-in{from{opacity: 0;transform: translateY(3px)}to{opacity: 1;transform: none}}@keyframes ui-dzc-grow{from{grid-template-rows: 0fr;opacity: 0}to{grid-template-rows: 1fr;opacity: 1}}@keyframes ui-dzc-pop{0%{transform: scale(0.4)}60%{transform: scale(1.15)}100%{transform: scale(1)}}@keyframes ui-dzc-bob{50%{transform: translateY(-3px)}}@keyframes ui-dzc-flash{0%{opacity: 0}35%{opacity: 1}100%{opacity: 0}}@keyframes ui-dzc-shake{20%, 60%{transform: translateX(-3px)}40%, 80%{transform: translateX(3px)}}@keyframes ui-dzc-sweep{from{background-position: 100% 0}to{background-position: 0% 0}}@container (max-width: 420px){.ui-dzc__area{padding: 20px 12px 16px}.ui-dzc__foot{padding-left: 12px}}.ui-dzc__for-touch{display: none}@media (hover: none) and (pointer: coarse){.ui-dzc__for-mouse{display: none}.ui-dzc__for-touch{display: inline}.ui-dzc__icon-btn{width: 36px;height: 36px}.ui-dzc__foot{height: 52px}.ui-dzc__clear{height: 34px;padding: 0 12px}}@media (prefers-reduced-motion: reduce){.ui-dzc *, .ui-dzc *::before, .ui-dzc *::after{animation: none !important;transition: none !important}}:where([data-reduce="1"]) .ui-dzc *, :where([data-reduce="1"]) .ui-dzc *::before, :where([data-reduce="1"]) .ui-dzc *::after{animation: none !important;transition: none !important}:where(.dark, [data-theme="dark"]) .ui-dzc{--ui-dzc-card: #1c1c1e;--ui-dzc-ink: rgba(255, 255, 255, 0.9);--ui-dzc-strong: #ffffff;--ui-dzc-text: rgba(255, 255, 255, 0.62);--ui-dzc-muted: rgba(255, 255, 255, 0.46);--ui-dzc-faint: rgba(255, 255, 255, 0.3);--ui-dzc-icon: rgba(255, 255, 255, 0.5);--ui-dzc-line: rgba(255, 255, 255, 0.08);--ui-dzc-dash: rgba(255, 255, 255, 0.16);--ui-dzc-dash-hover: rgba(255, 255, 255, 0.26);--ui-dzc-sheet-line: rgba(255, 255, 255, 0.2);--ui-dzc-track: rgba(255, 255, 255, 0.08);--ui-dzc-wash: rgba(255, 255, 255, 0.05);--ui-dzc-wash-big: rgba(255, 255, 255, 0.02);--ui-dzc-flash: rgba(255, 255, 255, 0.08);--ui-dzc-accent: #4d8dff;--ui-dzc-accent-soft: rgba(77, 141, 255, 0.07);--ui-dzc-ok: #3ec27a;--ui-dzc-danger: #ff6369;--ui-dzc-shine: rgba(255, 255, 255, 0.82);--ui-dzc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-dzc-focus: rgba(77, 141, 255, 0.5)}:where(.dark, [data-theme="dark"]) .ui-dzc__clear:hover{background: #232326}`;

export function Demo() {
  return (
    <div className="dropzone-demo" style={{ display: "grid", gridTemplateColumns: "minmax(0, 520px)", placeContent: "center", width: "100%" }}>
      <Dropzone accept={[".pdf", ".png", ".jpg", ".xlsx", ".docx", ".mp4"]} autoplay />
    </div>
  );
}
