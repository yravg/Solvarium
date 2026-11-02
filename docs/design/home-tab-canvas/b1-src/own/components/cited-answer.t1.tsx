// Cited Answer, template 1: affectUI's Cited Answer (clean style), ported one to one.
// An answer whose sentences carry numbered source markers. Pointing at a marker or chip lights what it backs;
// clicking opens a preview of the source with its quote, the matching words marked.
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";

export type CitedSource = {
  id: string;
  title: string;
  site: string;
  url?: string;
  date?: string;
  quote?: string;
  highlight?: string[];
  icon?: ReactNode;
};
export type CitedSegment = { text: string; cite?: string[]; paragraph?: boolean };
export type CitedAnswerProps = {
  segments: CitedSegment[];
  sources: CitedSource[];
  pagesRead?: number;
  defaultOpen?: string;
  onOpenSource?: (source: CitedSource) => void;
  onPreviewChange?: (id: string | null) => void;
  action?: { label: string; onClick: () => void };
  className?: string;
};

type Hot = { source: string; segment?: number };
type Marker = { id: string; n: number; label: string };
type Api = { setHot: (hot: Hot | null) => void; toggle: (id: string) => void };

const TONES = ["blue", "violet", "green", "amber", "gray"];
const toneOf = (site: string) => TONES[[...site].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7) % TONES.length];
const hostOf = (url?: string) => {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};
const count = new Intl.NumberFormat("en");
const firstLetter = (...words: string[]) => {
  for (const w of words) {
    const m = w.match(/[\p{L}\p{N}]/u);
    if (m) return m[0].toUpperCase();
  }
  return "";
};
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const COMMON = new Set(["about", "after", "again", "their", "there", "these", "those", "which", "while", "would", "could", "should", "every", "other", "being", "still", "where", "until", "since", "under", "first", "people", "thing", "things"]);

/** Marks the highlight phrases in the quote; without them, the longer words (and numbers) the answer shares with it. */
function markQuote(quote: string, highlight: string[] | undefined, answer: string) {
  let pattern: RegExp | null = null;
  if (highlight?.length) {
    const phrases = highlight.filter((h) => h.trim()).map(escapeRegExp);
    phrases.length && (pattern = RegExp(`(${phrases.join("|")})`, "gi"));
  } else {
    const words = [...new Set((answer.toLowerCase().match(/[a-z0-9%]+/g) ?? []).filter((w) => (w.length >= 5 || /\d/.test(w)) && !COMMON.has(w)))];
    words.length && (pattern = RegExp(`\\b(${words.map(escapeRegExp).join("|")})\\b`, "gi"));
  }
  return pattern ? quote.split(pattern).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part)) : quote;
}

/** Crossfades the caption: the old text blurs out while the new one blurs in. */
function Swap({ id, tone, children }: { id: string; tone?: string; children: ReactNode }) {
  const last = useRef({ id, tone, node: children });
  const [shownId, setShownId] = useState(id);
  const [leaving, setLeaving] = useState<{ id: string; tone?: string; node: ReactNode } | null>(null);
  if (shownId !== id) {
    setShownId(id);
    setLeaving(last.current);
  }
  last.current = { id, tone, node: children };
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => setLeaving(null), 260);
    return () => window.clearTimeout(t);
  }, [leaving]);
  return (
    <span className="ui-cac__swap">
      {leaving && (
        <span key={`out-${leaving.id}`} className="ui-cac__swap-item" data-out="" data-tone={leaving.tone} aria-hidden="true">
          {leaving.node}
        </span>
      )}
      <span key={id} className="ui-cac__swap-item" data-tone={tone}>
        {children}
      </span>
    </span>
  );
}

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 16 16" className="ui-cac__icon" aria-hidden="true">
    <path d={d} />
  </svg>
);
const PATHS = {
  close: "M4.75 4.75l6.5 6.5m0-6.5-6.5 6.5",
  out: "M6.5 4.5h5v5M11.25 4.75 4.5 11.5",
  copy: "M6.75 5.5h5c.69 0 1.25.56 1.25 1.25v5c0 .69-.56 1.25-1.25 1.25h-5c-.69 0-1.25-.56-1.25-1.25v-5c0-.69.56-1.25 1.25-1.25ZM10.5 3.5A1.25 1.25 0 0 0 9.25 3h-5C3.56 3 3 3.56 3 4.25v5c0 .54.34 1 .82 1.17",
  done: "M3.75 8.4 6.6 11.2 12.25 5",
  arrow: "M3.5 8h9M8.75 4.25 12.5 8l-3.75 3.75",
};

/** The source's own icon, or its first letter on a tone picked from the site name (also when the icon fails to load). */
function Glyph({ source }: { source: CitedSource }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="ui-cac__glyph" data-tone={toneOf(source.site)} aria-hidden="true" onErrorCapture={() => setBroken(true)}>
      {source.icon && !broken ? source.icon : firstLetter(source.site, source.title)}
    </span>
  );
}

type SegmentProps = {
  seg: CitedSegment;
  index: number;
  marks: Marker[];
  state?: "hl" | "dim";
  lit?: string;
  openHere: string | null;
  previewId: string;
  api: RefObject<Api>;
};

const Segment = memo(function Segment({ seg, index, marks, state, lit, openHere, previewId, api }: SegmentProps) {
  const [, lead, body, trail] = seg.text.match(/^(\s*)([\s\S]*?)(\s*)$/) ?? ["", "", seg.text, ""];
  // The last word stays on one line with its first marker; a long last word lets the marker wrap alone.
  const lastWord = marks.length ? Math.max(0, body.search(/\S+$/)) : body.length;
  const cut = body.length - lastWord > 24 ? body.length : lastWord;
  const marker = (m: Marker) => (
    <button
      key={m.id}
      type="button"
      className="ui-cac__marker"
      data-source={m.id}
      data-lit={lit === m.id ? "" : undefined}
      aria-expanded={openHere === m.id}
      aria-controls={previewId}
      aria-label={`Source ${m.n}: ${m.label}`}
      onPointerEnter={(e) => e.pointerType === "mouse" && api.current.setHot({ source: m.id, segment: index })}
      onPointerLeave={(e) => e.pointerType === "mouse" && api.current.setHot(null)}
      onFocus={() => api.current.setHot({ source: m.id, segment: index })}
      onBlur={() => api.current.setHot(null)}
      onClick={() => api.current.toggle(m.id)}
    >
      {count.format(m.n)}
    </button>
  );
  return (
    <span>
      {lead}
      <span className="ui-cac__seg" data-hl={state === "hl" ? "" : undefined} data-dim={state === "dim" ? "" : undefined}>
        {body.slice(0, cut)}
        <span className="ui-cac__keep">
          {body.slice(cut)}
          {marks.slice(0, 1).map(marker)}
        </span>
        {marks.slice(1).map(marker)}
      </span>
      {trail}
    </span>
  );
});

const GAP = 4; // between chips

export function CitedAnswer({ segments, sources, pagesRead, defaultOpen, onOpenSource, onPreviewChange, action, className }: CitedAnswerProps) {
  const uid = useId();
  const [hot, setHot] = useState<Hot | null>(null);
  const [openId, setOpenId] = useState<string | null>(defaultOpen && sources.some((s) => s.id === defaultOpen) ? defaultOpen : null);
  // The preview keeps its last source while it folds shut.
  const lastOpen = useRef(openId);
  openId && (lastOpen.current = openId);
  const [copied, setCopied] = useState<{ id: number; source: string } | null>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(sources.length);
  const [showAll, setShowAll] = useState(false);
  const indexOf = useMemo(() => new Map(sources.map((s, i) => [s.id, i])), [sources]);
  const numberOf = (id: string) => (indexOf.get(id) ?? -1) + 1;
  const sourceOf = (id: string | null | undefined) => (id != null && indexOf.has(id) ? sources[indexOf.get(id)!] : null);
  const known = (id: string) => indexOf.has(id);
  const marks = useMemo(
    () =>
      segments.map((seg) =>
        [...new Set(seg.cite ?? [])]
          .filter((id) => indexOf.has(id))
          .map((id) => {
            const s = sources[indexOf.get(id)!];
            return { id, n: indexOf.get(id)! + 1, label: `${s.site} – ${s.title}` };
          }),
      ),
    [segments, sources, indexOf],
  );

  // How many chips fit on one row next to a "+N" button, measured on a hidden ruler.
  useLayoutEffect(() => {
    const chips = chipsRef.current;
    const ruler = rulerRef.current;
    if (!chips || !ruler) return;
    const measure = () => {
      const widths = [...ruler.querySelectorAll<HTMLElement>("[data-chip]")].map((el) => el.offsetWidth);
      const more = ruler.querySelector<HTMLElement>("[data-more]")?.offsetWidth ?? 36;
      const room = chips.clientWidth;
      if (widths.reduce((a, b) => a + b, 0) + GAP * Math.max(0, widths.length - 1) <= room + 0.5) return setFit(widths.length);
      let used = 0;
      let n = 0;
      for (; n < widths.length; n++) {
        const next = used + (n ? GAP : 0) + widths[n];
        if (next + GAP + more > room) break;
        used = next;
      }
      setFit(Math.max(1, n));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(chips);
    document.fonts?.ready.then(measure).catch(() => {});
    return () => ro.disconnect();
  }, [sources]);

  const shown = showAll ? sources.length : Math.min(fit, sources.length);
  const hidden = sources.length - shown;
  const paragraphs: { seg: CitedSegment; index: number }[][] = [];
  segments.forEach((seg, index) => {
    (seg.paragraph || paragraphs.length === 0) && paragraphs.push([]);
    paragraphs[paragraphs.length - 1].push({ seg, index });
  });
  const sentences = segments.filter((s) => s.text.trim()).length;
  const backed = segments.filter((s) => s.text.trim() && s.cite?.some(known)).length;
  const citing = (id: string) => segments.filter((s) => s.cite?.includes(id));
  const toggle = (id: string) => {
    const next = openId === id ? null : id;
    setOpenId(next);
    onPreviewChange?.(next);
  };
  const api = useRef<Api>({ setHot, toggle });
  api.current = { setHot, toggle };
  const close = () => {
    if (!openId) return;
    const id = openId;
    setOpenId(null);
    onPreviewChange?.(null);
    chipsRef.current?.querySelector<HTMLElement>(`[data-source="${globalThis.CSS.escape(id)}"]`)?.focus({ preventScroll: true });
  };
  const copyQuote = (s: CitedSource) => {
    const text = `“${s.quote ?? s.title}” – ${s.title}, ${s.site}${s.url ? ` (${s.url})` : ""}`;
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied({ id: Date.now(), source: s.id });
  };
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(null), 1800);
    return () => window.clearTimeout(t);
  }, [copied]);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    e.key === "Escape" && openId && (e.stopPropagation(), close());
  };
  // Arrow keys, Home and End move along the chips.
  const onChipKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const items = [...(chipsRef.current?.querySelectorAll<HTMLElement>(".ui-cac__chip, .ui-cac__more") ?? [])];
    const at = items.indexOf(e.currentTarget);
    const last = items.length - 1;
    const to = e.key === "ArrowRight" ? Math.min(last, at + 1) : e.key === "ArrowLeft" ? Math.max(0, at - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : null;
    to === null || at < 0 || (e.preventDefault(), items[to]?.focus());
  };
  const hotSource = hot?.source ?? null;
  const stateOf = (seg: CitedSegment, index: number): "hl" | "dim" | undefined => {
    if (hot) return hot.segment === undefined ? (seg.cite?.includes(hot.source) ? "hl" : "dim") : hot.segment === index ? "hl" : undefined;
    if (openId && seg.cite?.includes(openId)) return "hl";
  };
  const hotSrc = sourceOf(hotSource);
  const openSrc = sourceOf(openId);

  let caption: ReactNode = (
    <>
      <b>{count.format(backed)}</b>
      {" of "}
      {count.format(sentences)} {sentences === 1 ? "sentence" : "sentences"} backed by a source
    </>
  );
  let captionId = "rest";
  let captionTone: string | undefined;
  if (copied) {
    caption = "Quote copied";
    captionId = `copied-${copied.id}`;
    captionTone = "ok";
  } else if (hotSrc && hot?.segment !== undefined) {
    caption = (
      <>
        <b>{hotSrc.site}</b> <span className="ui-cac__dot">{"·"}</span> {hotSrc.title}
      </>
    );
    captionId = `mark-${hot.segment}-${hotSrc.id}`;
  } else if (hotSrc) {
    const n = citing(hotSrc.id).length;
    caption = n ? (
      <>
        <b>{hotSrc.site}</b> <span className="ui-cac__dot">{"·"}</span>
        {" cited in "}
        {count.format(n)} {n === 1 ? "sentence" : "sentences"}
      </>
    ) : (
      <>
        <b>{hotSrc.site}</b> <span className="ui-cac__dot">{"·"}</span>
        {" read, not cited"}
      </>
    );
    captionId = `src-${hotSrc.id}`;
  } else if (openSrc) {
    caption = (
      <>
        {"Quote from "}
        <b>{openSrc.site}</b>
      </>
    );
    captionId = `open-${openSrc.id}`;
  }

  const preview = sourceOf(openId ?? lastOpen.current);
  const previewId = `${uid}-preview`;
  const meta = [
    `${count.format(sources.length)} ${sources.length === 1 ? "source" : "sources"}`,
    Number.isFinite(pagesRead) ? `${count.format(pagesRead!)} ${pagesRead === 1 ? "page" : "pages"} read` : null,
  ].filter(Boolean) as string[];
  const isCopied = !!preview && copied?.source === preview.id;

  return (
    <div
      className={["ui-cac", className].filter(Boolean).join(" ")}
      role="group"
      aria-label="Answer with sources"
      data-hot={hot ? (hot.segment === undefined ? "source" : "mark") : undefined}
      onKeyDown={onKeyDown}
    >
      <style href="ui-cited-answer-clean" precedence="default">
        {CSS}
      </style>
      <div className="ui-cac__body">
        <div className="ui-cac__head">
          <span className="ui-cac__stack" aria-hidden="true">
            {sources.slice(0, 3).map((s) => (
              <Glyph key={s.id} source={s} />
            ))}
          </span>
          <span className="ui-cac__meta">
            {meta.map((m, i) => (
              <span key={m}>
                {i > 0 && <span className="ui-cac__dot">{" · "}</span>}
                {m}
              </span>
            ))}
          </span>
        </div>
        <div className="ui-cac__text" onPointerLeave={() => setHot(null)}>
          {paragraphs.map((para, p) => (
            <p key={p} className="ui-cac__p" dir="auto">
              {para.map(({ seg, index }) => {
                const m = marks[index];
                const lit = hot && (hot.segment === index || (hot.segment === undefined && m.some((x) => x.id === hot.source))) ? hot.source : undefined;
                return (
                  <Segment
                    key={index}
                    seg={seg}
                    index={index}
                    marks={m}
                    state={stateOf(seg, index)}
                    lit={lit}
                    openHere={openId && m.some((x) => x.id === openId) ? openId : null}
                    previewId={previewId}
                    api={api}
                  />
                );
              })}
            </p>
          ))}
        </div>
        <div className="ui-cac__chips" data-all={showAll ? "" : undefined} ref={chipsRef} role="list" aria-label="Sources" onPointerLeave={() => setHot(null)}>
          {sources.slice(0, shown).map((s, i) => {
            const lit = hotSource === s.id;
            return (
              <span key={s.id} role="listitem" className="ui-cac__chip-item">
                <button
                  type="button"
                  className="ui-cac__chip"
                  data-source={s.id}
                  data-lit={lit ? "" : undefined}
                  data-dim={hotSource && !lit ? "" : undefined}
                  aria-expanded={openId === s.id}
                  aria-controls={previewId}
                  aria-label={`Source ${i + 1}: ${s.site} – ${s.title}`}
                  onPointerEnter={(e) => e.pointerType === "mouse" && setHot({ source: s.id })}
                  onFocus={() => setHot({ source: s.id })}
                  onBlur={() => setHot(null)}
                  onKeyDown={onChipKey}
                  onClick={() => toggle(s.id)}
                >
                  <Glyph source={s} />
                  <span className="ui-cac__chip-name" dir="auto" title={s.site}>
                    {s.site}
                  </span>
                  <span className="ui-cac__chip-num">{count.format(i + 1)}</span>
                </button>
              </span>
            );
          })}
          {hidden > 0 && (
            <span role="listitem" className="ui-cac__chip-item">
              <button type="button" className="ui-cac__more" aria-label={`Show ${hidden} more ${hidden === 1 ? "source" : "sources"}`} onKeyDown={onChipKey} onClick={() => setShowAll(true)}>
                +{hidden}
              </button>
            </span>
          )}
        </div>
        <div className="ui-cac__ruler" ref={rulerRef} aria-hidden="true">
          {sources.map((s, i) => (
            <span key={s.id} className="ui-cac__chip" data-chip="">
              <Glyph source={s} />
              <span className="ui-cac__chip-name">{s.site}</span>
              <span className="ui-cac__chip-num">{i + 1}</span>
            </span>
          ))}
          <span className="ui-cac__more" data-more="">
            +{sources.length}
          </span>
        </div>
        <div id={previewId} className="ui-cac__fold" data-open={openId ? "" : undefined} inert={!openId} role="region" aria-label={preview ? `Source ${numberOf(preview.id)}: ${preview.site}` : "Source"}>
          <div className="ui-cac__clip">
            {preview && (
              <div key={preview.id} className="ui-cac__preview">
                <div className="ui-cac__pv-head">
                  <Glyph source={preview} />
                  <span className="ui-cac__pv-meta">
                    <span className="ui-cac__pv-domain" title={preview.url || preview.site}>
                      {hostOf(preview.url) || preview.site}
                    </span>
                    {preview.date && (
                      <span className="ui-cac__pv-date">
                        <span className="ui-cac__dot">{" · "}</span>
                        {preview.date}
                      </span>
                    )}
                  </span>
                  <span className="ui-cac__pv-num">{count.format(numberOf(preview.id))}</span>
                  <button type="button" className="ui-cac__close" aria-label="Close source" onClick={close}>
                    <Icon d={PATHS.close} />
                  </button>
                </div>
                <div className="ui-cac__pv-title" dir="auto" title={preview.title}>
                  {preview.title}
                </div>
                {preview.quote && (
                  <blockquote className="ui-cac__quote" dir="auto">
                    {markQuote(
                      preview.quote,
                      preview.highlight,
                      citing(preview.id)
                        .map((s) => s.text)
                        .join(" "),
                    )}
                  </blockquote>
                )}
                <div className="ui-cac__pv-actions">
                  {preview.url ? (
                    <a
                      className="ui-cac__btn ui-cac__btn--main"
                      href={preview.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      onClick={(e) => {
                        onOpenSource && (e.preventDefault(), onOpenSource(preview));
                      }}
                    >
                      <Icon d={PATHS.out} />
                      Open source
                    </a>
                  ) : (
                    onOpenSource && (
                      <button type="button" className="ui-cac__btn ui-cac__btn--main" onClick={() => onOpenSource(preview)}>
                        <Icon d={PATHS.out} />
                        Open source
                      </button>
                    )
                  )}
                  {preview.quote && (
                    <button type="button" className="ui-cac__btn" data-done={isCopied ? "" : undefined} aria-label="Copy quote" onClick={() => copyQuote(preview)}>
                      <span key={isCopied ? "done" : "idle"} className="ui-cac__btn-icon">
                        <Icon d={isCopied ? PATHS.done : PATHS.copy} />
                      </span>
                      <span className="ui-cac__btn-text">{isCopied ? "Copied" : "Copy quote"}</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="ui-cac__foot">
        <span className="ui-cac__caption" aria-live="polite">
          <Swap id={captionId} tone={captionTone}>
            {caption}
          </Swap>
        </span>
        {action && (
          <button type="button" className="ui-cac__action" title={action.label} onClick={action.onClick}>
            <span className="ui-cac__action-label">{action.label}</span>
            <Icon d={PATHS.arrow} />
          </button>
        )}
      </div>
    </div>
  );
}

const CSS = `.ui-cac{--ui-cac-card: #ffffff;--ui-cac-ink: rgba(0, 0, 0, 0.88);--ui-cac-strong: #000000;--ui-cac-text: rgba(0, 0, 0, 0.61);--ui-cac-muted: rgba(0, 0, 0, 0.45);--ui-cac-faint: rgba(0, 0, 0, 0.27);--ui-cac-icon: rgba(0, 0, 0, 0.447);--ui-cac-line: rgba(0, 0, 0, 0.06);--ui-cac-fill: rgba(0, 0, 0, 0.06);--ui-cac-fill-strong: rgba(0, 0, 0, 0.1);--ui-cac-wash: rgba(0, 0, 0, 0.03);--ui-cac-hl: rgba(0, 96, 226, 0.07);--ui-cac-mark: rgba(0, 96, 226, 0.1);--ui-cac-ok: #1a9a52;--ui-cac-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-cac-focus: rgba(0, 96, 226, 0.35);--ui-cac-ease: cubic-bezier(0.22, 1, 0.36, 1);position: relative;box-sizing: border-box;width: 100%;max-width: 460px;min-width: 0;container-type: inline-size;border-radius: 10px;background: var(--ui-cac-card);box-shadow: var(--ui-cac-shadow);font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;color: var(--ui-cac-ink);text-align: left;-webkit-font-smoothing: antialiased}.ui-cac *, .ui-cac *::before, .ui-cac *::after{box-sizing: border-box}:where(.ui-cac) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}.ui-cac :is(button, a):focus-visible{outline: 2px solid var(--ui-cac-focus);outline-offset: 1px}.ui-cac svg{display: block;flex: none}.ui-cac b{font-weight: 500;color: var(--ui-cac-ink)}.ui-cac__dot{color: var(--ui-cac-faint)}.ui-cac__icon{width: 16px;height: 16px;fill: none;stroke: currentColor;stroke-width: 1.1;stroke-linecap: round;stroke-linejoin: round}.ui-cac [data-tone="blue"]{--ui-cac-g: #1f5fd1;--ui-cac-g-bg: rgba(0, 96, 226, 0.08)}.ui-cac [data-tone="violet"]{--ui-cac-g: #6a4fd0;--ui-cac-g-bg: rgba(110, 86, 230, 0.09)}.ui-cac [data-tone="green"]{--ui-cac-g: #1a8a4a;--ui-cac-g-bg: rgba(26, 154, 82, 0.09)}.ui-cac [data-tone="amber"]{--ui-cac-g: #a46a06;--ui-cac-g-bg: rgba(232, 162, 12, 0.12)}.ui-cac [data-tone="gray"]{--ui-cac-g: rgba(0, 0, 0, 0.55);--ui-cac-g-bg: rgba(0, 0, 0, 0.06)}.ui-cac__glyph{display: grid;flex: none;place-items: center;width: 16px;height: 16px;overflow: hidden;border-radius: 4px;background: var(--ui-cac-g-bg);font-size: 9.5px;font-weight: 500;line-height: 1;color: var(--ui-cac-g)}.ui-cac__glyph > :is(img, svg){width: 100%;height: 100%;object-fit: cover}.ui-cac__body{padding: 16px 20px 16px}.ui-cac__head{display: flex;align-items: center;gap: 8px;height: 16px}.ui-cac__stack{display: flex;flex: none}.ui-cac__stack .ui-cac__glyph{box-shadow: 0 0 0 1.5px var(--ui-cac-card)}.ui-cac__stack .ui-cac__glyph + .ui-cac__glyph{margin-left: -4px}.ui-cac__meta{min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-cac-muted);white-space: nowrap;text-overflow: ellipsis;font-variant-numeric: tabular-nums}.ui-cac__text{margin-top: 12px;color: var(--ui-cac-ink)}.ui-cac__p{margin: 0;overflow-wrap: anywhere;white-space: pre-line;text-align: start;font-size: 13px;line-height: 22px}.ui-cac__p + .ui-cac__p{margin-top: 10px}.ui-cac__seg{margin: 0 -2px;padding: 2px 2px;border-radius: 4px;-webkit-box-decoration-break: clone;box-decoration-break: clone;transition: background-color 200ms ease, color 200ms ease}.ui-cac__seg[data-hl]{background: var(--ui-cac-hl);color: var(--ui-cac-strong)}.ui-cac__seg[data-dim]{color: var(--ui-cac-faint)}.ui-cac__keep{white-space: nowrap}.ui-cac[data-hot] .ui-cac__marker:not([data-lit]):not([aria-expanded="true"]){opacity: 0.5}.ui-cac__marker{position: relative;display: inline-grid;place-items: center;min-width: 16px;height: 16px;margin-left: 3px;padding: 0 4px;border-radius: 4px;background: var(--ui-cac-fill);box-shadow: inset 0 0 0 0.5px var(--ui-cac-line);font-size: 10px;font-weight: 500;line-height: 16px;color: var(--ui-cac-text);vertical-align: 1px;font-variant-numeric: tabular-nums;transition: background-color 160ms ease, color 160ms ease, opacity 200ms ease}.ui-cac__marker + .ui-cac__marker{margin-left: 2px}.ui-cac__marker::after{content: "";position: absolute;inset: -4px -2px}.ui-cac__marker:hover, .ui-cac__marker[data-lit], .ui-cac__marker[aria-expanded="true"]{background: var(--ui-cac-fill-strong);color: var(--ui-cac-ink)}.ui-cac__chips{display: flex;gap: ${GAP}px;margin-top: 16px;min-width: 0}.ui-cac__chips[data-all]{flex-wrap: wrap}.ui-cac__chip-item{display: flex;flex: none;min-width: 0;max-width: 100%}.ui-cac__chip-item:only-child, .ui-cac__chips:not([data-all]) .ui-cac__chip-item:first-child:nth-last-child(2){flex: 0 1 auto}.ui-cac__chip{display: inline-flex;align-items: center;gap: 6px;min-width: 0;max-width: 100%;height: 28px;padding: 0 8px 0 6px;border-radius: 6px;box-shadow: inset 0 0 0 0.5px var(--ui-cac-line);font-size: 12px;font-weight: 500;line-height: 16px;color: var(--ui-cac-text);white-space: nowrap;transition: background-color 140ms ease, color 140ms ease, opacity 200ms ease}.ui-cac__chip:hover, .ui-cac__chip[data-lit]{background: var(--ui-cac-wash);color: var(--ui-cac-ink)}.ui-cac__chip[aria-expanded="true"]{background: var(--ui-cac-fill);color: var(--ui-cac-ink)}.ui-cac__chip[data-dim]:not([aria-expanded="true"]){opacity: 0.5}.ui-cac__chip-name{min-width: 0;overflow: hidden;text-overflow: ellipsis}.ui-cac__chip-num{flex: none;margin-left: -1px;font-size: 11px;font-weight: 400;color: var(--ui-cac-faint);font-variant-numeric: tabular-nums}.ui-cac__more{display: inline-grid;flex: none;place-items: center;height: 28px;padding: 0 8px;border-radius: 6px;box-shadow: inset 0 0 0 0.5px var(--ui-cac-line);font-size: 12px;font-weight: 500;line-height: 16px;color: var(--ui-cac-text);font-variant-numeric: tabular-nums;transition: background-color 140ms ease, color 140ms ease}.ui-cac__more:hover{background: var(--ui-cac-wash);color: var(--ui-cac-ink)}.ui-cac__ruler{position: absolute;top: 0;left: 0;display: flex;gap: ${GAP}px;height: 0;overflow: hidden;visibility: hidden;pointer-events: none}.ui-cac__ruler > *{flex: none}.ui-cac__fold{display: grid;grid-template-rows: 0fr;opacity: 0;transition: grid-template-rows 420ms var(--ui-cac-ease), opacity 220ms ease}.ui-cac__fold[data-open]{grid-template-rows: 1fr;opacity: 1;transition: grid-template-rows 420ms var(--ui-cac-ease), opacity 320ms ease 80ms}.ui-cac__clip{min-height: 0;overflow: hidden;margin: 0 -4px -4px;padding: 0 4px 4px}.ui-cac__preview{margin-top: 12px;padding: 10px 12px 12px;border-radius: 8px;background: var(--ui-cac-card);box-shadow: var(--ui-cac-shadow);animation: ui-cac-swap-in 320ms ease both}.ui-cac__pv-head{display: flex;align-items: center;gap: 8px;height: 24px}.ui-cac__pv-date{flex: none;white-space: pre}.ui-cac__pv-meta{display: flex;flex: 1;min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-cac-muted);white-space: nowrap;text-overflow: ellipsis}.ui-cac__pv-domain{min-width: 0;overflow: hidden;text-overflow: ellipsis;color: var(--ui-cac-text)}.ui-cac__pv-num{display: grid;flex: none;place-items: center;min-width: 16px;height: 16px;padding: 0 4px;border-radius: 4px;background: var(--ui-cac-fill);font-size: 10px;font-weight: 500;line-height: 16px;color: var(--ui-cac-text);font-variant-numeric: tabular-nums}.ui-cac__close{display: grid;flex: none;place-items: center;width: 24px;height: 24px;margin-right: -6px;border-radius: 6px;color: var(--ui-cac-icon);transition: background-color 140ms ease, color 140ms ease}.ui-cac__close:hover{background: var(--ui-cac-wash);color: var(--ui-cac-ink)}.ui-cac__pv-title{display: -webkit-box;overflow-wrap: anywhere;text-align: start;margin-top: 6px;overflow: hidden;font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-cac-strong);-webkit-line-clamp: 2;-webkit-box-orient: vertical}.ui-cac__quote{margin: 8px 0 0;max-height: 200px;overflow: auto;overscroll-behavior: contain;overflow-wrap: anywhere;white-space: pre-line;text-align: start;padding: 0 0 0 10px;border-left: 2px solid var(--ui-cac-fill);font-size: 12px;line-height: 20px;color: var(--ui-cac-text)}.ui-cac__quote mark{margin: 0 -1px;padding: 1px 1px;border-radius: 3px;background: var(--ui-cac-mark);color: var(--ui-cac-ink);-webkit-box-decoration-break: clone;box-decoration-break: clone}.ui-cac__pv-actions{display: flex;flex-wrap: wrap;align-items: center;gap: 8px;margin-top: 12px}.ui-cac__btn{display: inline-flex;align-items: center;gap: 6px;height: 28px;padding: 0 10px 0 8px;border-radius: 6px;font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-cac-text);text-decoration: none;white-space: nowrap;transition: background-color 140ms ease, color 140ms ease}.ui-cac__btn .ui-cac__icon{color: var(--ui-cac-icon);transition: color 140ms ease, transform 220ms var(--ui-cac-ease)}.ui-cac__btn:hover{background: var(--ui-cac-wash);color: var(--ui-cac-ink)}.ui-cac__btn:hover .ui-cac__icon{color: var(--ui-cac-ink)}.ui-cac__btn--main{background: var(--ui-cac-card);box-shadow: var(--ui-cac-shadow);color: var(--ui-cac-strong)}.ui-cac__btn--main:hover{background: #fafafa;color: var(--ui-cac-strong)}.ui-cac__btn--main:hover .ui-cac__icon{transform: translate(1px, -1px)}.ui-cac__btn[data-done], .ui-cac__btn[data-done] .ui-cac__icon{color: var(--ui-cac-ok)}.ui-cac__btn-icon{display: grid;place-items: center;width: 16px;height: 16px;animation: ui-cac-swap-in 280ms ease both}.ui-cac__foot{display: flex;align-items: center;gap: 12px;height: 44px;padding: 0 8px 0 20px;border-top: 0.5px solid var(--ui-cac-line)}.ui-cac__foot:not(:has(.ui-cac__action)){padding-right: 20px}.ui-cac__caption{flex: 1;min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-cac-muted);white-space: nowrap;text-overflow: ellipsis;font-variant-numeric: tabular-nums}.ui-cac__swap{display: grid;min-width: 0}.ui-cac__swap-item{grid-area: 1 / 1;min-width: 0;overflow: hidden;text-overflow: ellipsis;animation: ui-cac-swap-in 320ms ease both}.ui-cac__swap-item[data-out]{animation: ui-cac-swap-out 220ms ease both}.ui-cac__swap-item[data-tone="ok"]{color: var(--ui-cac-ok)}.ui-cac__action{display: inline-flex;flex: 0 1 auto;min-width: 0;max-width: 60%;align-items: center;gap: 6px;height: 28px;padding: 0 8px 0 10px;border-radius: 6px;background: var(--ui-cac-card);box-shadow: var(--ui-cac-shadow);font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-cac-strong);white-space: nowrap;transition: background-color 140ms ease}.ui-cac__action .ui-cac__icon{color: var(--ui-cac-icon);transition: transform 220ms var(--ui-cac-ease), color 140ms ease}.ui-cac__action-label{min-width: 0;overflow: hidden;text-overflow: ellipsis}.ui-cac__action:hover{background: #fafafa}.ui-cac__action:hover .ui-cac__icon{color: var(--ui-cac-ink);transform: translateX(2px)}@keyframes ui-cac-swap-in{from{opacity: 0;filter: blur(2px)}}@keyframes ui-cac-swap-out{from{opacity: 1}to{opacity: 0;filter: blur(2px)}}@container (max-width: 400px){.ui-cac__body{padding: 14px 16px 16px}.ui-cac__foot{padding-left: 16px}}@container (max-width: 360px){.ui-cac__pv-num{display: none}}@container (max-width: 280px){.ui-cac__btn-text{display: none}}@media (pointer: coarse){.ui-cac__marker::after{inset: -8px -5px}.ui-cac__chip, .ui-cac__more{height: 34px}.ui-cac__btn{height: 34px}.ui-cac__close{width: 32px;height: 32px;margin-right: -8px}.ui-cac__action{height: 34px}.ui-cac__foot{height: 52px}}@media (prefers-reduced-motion: reduce){.ui-cac *, .ui-cac *::before, .ui-cac *::after{animation: none !important;transition: none !important}}:where([data-reduce="1"]) .ui-cac *, :where([data-reduce="1"]) .ui-cac *::before, :where([data-reduce="1"]) .ui-cac *::after{animation: none !important;transition: none !important}:where(.dark, [data-theme="dark"]) .ui-cac{--ui-cac-card: #1c1c1e;--ui-cac-ink: rgba(255, 255, 255, 0.9);--ui-cac-strong: #ffffff;--ui-cac-text: rgba(255, 255, 255, 0.62);--ui-cac-muted: rgba(255, 255, 255, 0.46);--ui-cac-faint: rgba(255, 255, 255, 0.3);--ui-cac-icon: rgba(255, 255, 255, 0.5);--ui-cac-line: rgba(255, 255, 255, 0.08);--ui-cac-fill: rgba(255, 255, 255, 0.08);--ui-cac-fill-strong: rgba(255, 255, 255, 0.14);--ui-cac-wash: rgba(255, 255, 255, 0.04);--ui-cac-hl: rgba(77, 141, 255, 0.14);--ui-cac-mark: rgba(77, 141, 255, 0.24);--ui-cac-ok: #3ec27a;--ui-cac-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-cac-focus: rgba(77, 141, 255, 0.5)}:where(.dark, [data-theme="dark"]) .ui-cac__btn--main:hover, :where(.dark, [data-theme="dark"]) .ui-cac__action:hover{background: #232326}:where(.dark, [data-theme="dark"]) .ui-cac [data-tone="blue"]{--ui-cac-g: #9bbcff;--ui-cac-g-bg: rgba(77, 141, 255, 0.16)}:where(.dark, [data-theme="dark"]) .ui-cac [data-tone="violet"]{--ui-cac-g: #c3b4ff;--ui-cac-g-bg: rgba(124, 92, 255, 0.18)}:where(.dark, [data-theme="dark"]) .ui-cac [data-tone="green"]{--ui-cac-g: #6ee7a8;--ui-cac-g-bg: rgba(34, 160, 90, 0.16)}:where(.dark, [data-theme="dark"]) .ui-cac [data-tone="amber"]{--ui-cac-g: #f5c264;--ui-cac-g-bg: rgba(240, 160, 32, 0.16)}:where(.dark, [data-theme="dark"]) .ui-cac [data-tone="gray"]{--ui-cac-g: rgba(255, 255, 255, 0.62);--ui-cac-g-bg: rgba(255, 255, 255, 0.08)}`;

const SOURCES: CitedSource[] = [
  {
    id: "caching",
    site: "Tokenwise",
    title: "Prompt caching, explained: what gets stored and for how long",
    url: "https://tokenwise.dev/blog/prompt-caching",
    date: "Sep 18, 2026",
    quote: "A cached prefix is read instead of recomputed. On prompts over 10,000 tokens this cut time to first token by up to 80% in our tests, and cached input is billed at a fraction of the normal rate.",
    highlight: ["read instead of recomputed", "cut time to first token by up to 80%"],
  },
  {
    id: "prompts",
    site: "Latency Notes",
    title: "Designing cache-friendly prompts",
    url: "https://latencynotes.io/cache-friendly-prompts",
    date: "Aug 2, 2026",
    quote: "Keep the stable part – system prompt, tool definitions, long documents – at the very start, and put anything that changes per request after it. A single changed character early on invalidates everything behind it.",
    highlight: ["at the very start", "anything that changes per request after it", "invalidates everything behind it"],
  },
  {
    id: "semantic",
    site: "Inference Weekly",
    title: "Semantic caching for LLM apps in production",
    url: "https://inferenceweekly.com/semantic-caching",
    date: "Jul 24, 2026",
    quote: "For FAQ-style traffic, the semantic cache answered 31% of requests without calling the model at all, at a median of 40 ms. We only serve a stored answer above a similarity of 0.92.",
    highlight: ["31% of requests", "median of 40 ms"],
  },
];

const SEGMENTS: CitedSegment[] = [
  { text: "The biggest win is prompt caching: the provider reuses the processed start of your prompt, so a long system prompt isn't recomputed on every call.", cite: ["caching"] },
  { text: " On prompts over 10K tokens that can cut time to first token by up to 80%.", cite: ["caching"] },
  { text: " It only works while that start stays identical, so put the system prompt, tools and long documents first and anything that changes per request last.", cite: ["prompts", "caching"] },
  { text: "For repeated questions, add a semantic cache in front of the model: close matches get a stored answer in about 40 ms,", cite: ["semantic"], paragraph: true },
  { text: " which covered nearly a third of FAQ-style traffic in one production setup.", cite: ["semantic"] },
  { text: " Stream the rest, so people see the first words while the answer is still being written." },
];

const DEMO_CSS = `.ca-demo{grid-template-columns:min(440px,100%);place-content:start center;width:100%;height:640px;display:grid}@media (width<=760px){.ca-demo{height:auto}}`;

export function Demo() {
  const root = useRef<HTMLDivElement>(null);
  const stopped = useRef(false);
  const scripted = useRef(false); // events the script fires itself don't count as a visitor
  useEffect(() => {
    const find = (selector: string) => root.current?.querySelector<HTMLElement>(selector);
    const fire = (el: HTMLElement | null | undefined, type: string) => {
      if (!el) return;
      scripted.current = true;
      el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse", relatedTarget: type === "pointerout" ? root.current : null }));
      scripted.current = false;
    };
    const marker = (id: string) => find(`.ui-cac__marker[data-source="${id}"]`);
    // [wait ms, then do]
    const steps: [number, () => void][] = [
      [700, () => fire(marker("caching"), "pointerover")],
      [2600, () => fire(marker("caching"), "pointerout")],
      [500, () => marker("prompts")?.click()],
      [3800, () => find(".ui-cac__close")?.click()],
      [1800, () => {}],
    ];
    let step = 0;
    let timer = 0;
    const next = () => {
      stopped.current ||
        (timer = window.setTimeout(() => {
          stopped.current || (steps[step][1](), (step = (step + 1) % steps.length), next());
        }, steps[step][0]));
    };
    next();
    return () => window.clearTimeout(timer);
  }, []);
  const stop = () => {
    scripted.current || (stopped.current = true);
  };
  return (
    <div ref={root} className="ca-demo" onPointerEnter={stop} onPointerDownCapture={stop} onKeyDownCapture={stop} onFocusCapture={stop}>
      <style href="ca-demo" precedence="default">
        {DEMO_CSS}
      </style>
      <CitedAnswer segments={SEGMENTS} sources={SOURCES} pagesRead={12} onOpenSource={() => {}} action={{ label: "Follow up", onClick: () => {} }} />
    </div>
  );
}
