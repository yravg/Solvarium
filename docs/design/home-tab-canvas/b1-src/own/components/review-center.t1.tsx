// Review Center, template 1: affectUI's Review Center (clean style), ported one to one.
// A queue of agent proposals on the left, the current one on the right: approve, edit, reject with a reason,
// skip and undo, all from the keyboard. Flagged spans carry the agent's note; decided rows fade and close up.
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { useReducedMotion } from "../_shared";

export type ReviewFlag = { text: string; note: string; source?: string };
export type ReviewText = string | (string | ReviewFlag)[];
export type ReviewFile = { path: string; added?: number; removed?: number; diff?: ReviewText; start?: number };
export type ReviewStep = { title: ReviewText; tool?: string; icon?: ReactNode; detail?: ReviewText };
export type ReviewSource = { label: string; href?: string; icon?: ReactNode };
export type ReviewRisk = "high" | "medium" | "low";
export type ReviewFilter = "all" | "high" | "unsure";
export type ReviewItem = {
  id: string;
  title: string;
  agent: string;
  model?: string;
  icon?: ReactNode;
  type: string;
  risk: ReviewRisk;
  confidence: number;
  createdAt: number | Date;
  reasoning?: string;
  fields?: { label: string; value: ReviewText }[];
  body?: ReviewText;
  bodyLabel?: string;
  format?: "text" | "code";
  files?: ReviewFile[];
  steps?: ReviewStep[];
  sources?: ReviewSource[];
};
export type ReviewResult = {
  decision: "approved" | "rejected";
  reason?: string;
  text?: string;
  fields?: Record<string, string>;
};
export type ReviewCenterHandle = {
  approve(): void;
  reject(reason?: string): void;
  edit(): void;
  setDraft(text: string, field?: string): void;
  save(): void;
  cancel(): void;
  skip(): void;
  next(): void;
  previous(): void;
  undo(): void;
  peek(index: number | null): void;
  select(id: string): void;
};
export type ReviewCenterProps = {
  items: ReviewItem[];
  onDecide?: (item: ReviewItem, result: ReviewResult) => void;
  onUndo?: (item: ReviewItem, result: ReviewResult) => void;
  onSkip?: (item: ReviewItem) => void;
  reviewed?: number;
  total?: number;
  sla?: number;
  now?: number;
  lowConfidence?: number;
  reasons?: string[];
  order?: "risk" | "oldest" | "given";
  filter?: ReviewFilter;
  defaultFilter?: ReviewFilter;
  onFilterChange?: (filter: ReviewFilter) => void;
  title?: string;
  ref?: Ref<ReviewCenterHandle>;
  className?: string;
};

type Mode = "view" | "edit" | "reject";
type Draft = Record<string, string>;
type Decided = { item: ReviewItem; result: ReviewResult; delay: number };
type Ghost = { item: ReviewItem; index: number; result?: ReviewResult; delay: number; key: number };
type Leaving = { item: ReviewItem; result: ReviewResult; draft: Draft; delay: number; key: number; dir: ReviewResult["decision"] };
type Enter = { kind: "first" | "in" | "new"; delay: number };
type Sla = "over" | "near" | undefined;

const RISK: Record<ReviewRisk, { label: string; rank: number }> = {
  high: { label: "High risk", rank: 0 },
  medium: { label: "Medium risk", rank: 1 },
  low: { label: "Low risk", rank: 2 },
};
const DEFAULT_REASONS = ["Wrong info", "Tone", "Not allowed", "Other"];
const DECIDE_MS = 180; // the check or cross shows before the row closes
const CLOSE_MS = 300;
const UNDO_MS = 6e3;

const toTime = (t: number | Date) => {
  const ms = typeof t == "number" ? t : t.getTime();
  return Number.isFinite(ms) ? ms : Infinity;
};
const formatWait = (ms: number) => {
  if (!Number.isFinite(ms)) return "";
  const min = Math.floor(Math.max(0, ms) / 6e4);
  if (min < 1) return "now";
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  return h < 24 ? (min % 60 ? `${h}h ${min % 60}m` : `${h}h`) : `${Math.floor(h / 24)}d`;
};
const segs = (v: ReviewText | undefined) => (v === undefined ? [] : typeof v == "string" ? [v] : v);
const plain = (v: ReviewText | undefined) => segs(v).map((s) => (typeof s == "string" ? s : s.text)).join("");
const flagCount = (v: ReviewText | undefined) => segs(v).filter((s) => typeof s != "string").length;
const percent = (c: number) => (Number.isFinite(c) ? `${Math.round(Math.max(0, Math.min(1, c)) * 100)}%` : "unknown");
const initial = (agent: string) => (agent.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase();
const count = new Intl.NumberFormat("en");

/** Common prefix and suffix of before and after: [prefix, the changed middle of after, suffix]. */
const diffMiddle = (before: string, after: string) => {
  let a = 0;
  for (; a < before.length && a < after.length && before[a] === after[a]; ) a++;
  let b = 0;
  for (; b < before.length - a && b < after.length - a && before[before.length - 1 - b] === after[after.length - 1 - b]; ) b++;
  return [after.slice(0, a), after.slice(a, after.length - b), after.slice(after.length - b)];
};
const splitLines = (parts: (string | ReviewFlag)[]) => {
  const lines: (string | ReviewFlag)[][] = [[]];
  for (const part of parts) {
    if (typeof part != "string") {
      lines[lines.length - 1].push(part);
      continue;
    }
    part.split("\n").forEach((text, i) => {
      if (i) lines.push([]);
      if (text) lines[lines.length - 1].push(text);
    });
  }
  return lines;
};
/** Every text of an item that can hold flags, in the order they render. */
const richParts = (item: ReviewItem) => [
  ...(item.fields ?? []).map((f) => f.value),
  item.body,
  ...(item.files ?? []).map((f) => f.diff),
  ...(item.steps ?? []).flatMap((s) => [s.title, s.detail]),
];
const TOKEN = /(\/\/.*|--\s.*|"[^"]*"|'[^']*'|`[^`]*`|\b(?:const|let|var|return|if|else|await|async|function|export|import|from|new|throw|for|of|in|try|catch|null|undefined|true|false|SELECT|FROM|WHERE|UPDATE|SET|ALTER|TABLE|ADD|DROP|COLUMN|CREATE|INDEX|ON|NOT|NULL|DEFAULT|BEGIN|COMMIT|AND|IS)\b|\b[a-z_]\w*(?=\()|\b[A-Z][A-Za-z]+\b)/;
const KEYWORD = /^(?:const|let|var|return|if|else|await|async|function|export|import|from|new|throw|for|of|in|try|catch|null|undefined|true|false|[A-Z]{2,})$/;
const highlight = (line: string) =>
  line.split(TOKEN).map((part, i) => {
    if (i % 2 == 0 || !part) return part;
    const tok = /^(\/\/|--)/.test(part) ? "com" : /^["'`]/.test(part) ? "str" : KEYWORD.test(part) ? "kw" : /^[A-Z]/.test(part) ? "type" : "fn";
    return <span key={i} data-tok={tok}>{part}</span>;
  });

const CheckIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M5 14L8.5 17.5L19 6.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
  </svg>
);
const XIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M18 6L6.00081 17.9992M17.9992 18L6 6.00085" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
  </svg>
);
const EditIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M16.4249 4.60509L17.4149 3.6151C18.2351 2.79497 19.5648 2.79497 20.3849 3.6151C21.205 4.43524 21.205 5.76493 20.3849 6.58507L19.3949 7.57506M16.4249 4.60509L9.76558 11.2644C9.25807 11.772 8.89804 12.4078 8.72397 13.1041L8 16L10.8959 15.276C11.5922 15.102 12.228 14.7419 12.7356 14.2344L19.3949 7.57506M16.4249 4.60509L19.3949 7.57506" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.6" />
    <path d="M18.9999 13.5C18.9999 16.7875 18.9999 18.4312 18.092 19.5376C17.9258 19.7401 17.7401 19.9258 17.5375 20.092C16.4312 21 14.7874 21 11.4999 21H11C7.22876 21 5.34316 21 4.17159 19.8284C3.00003 18.6569 3 16.7712 3 13V12.5C3 9.21252 3 7.56879 3.90794 6.46244C4.07417 6.2599 4.2599 6.07417 4.46244 5.90794C5.56879 5 7.21252 5 10.5 5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" />
  </svg>
);
const ChevronIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M9.00005 6C9.00005 6 15 10.4189 15 12C15 13.5812 9 18 9 18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
  </svg>
);
const AlertIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M13.9248 21H10.0752C5.44476 21 3.12955 21 2.27636 19.4939C1.42317 17.9879 2.60736 15.9914 4.97574 11.9985L6.90057 8.75333C9.17559 4.91778 10.3131 3 12 3C13.6869 3 14.8244 4.91777 17.0994 8.75332L19.0243 11.9985C21.3926 15.9914 22.5768 17.9879 21.7236 19.4939C20.8704 21 18.5552 21 13.9248 21Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    <path d="M12 9V13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
    <path d="M12 16.8V17" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" />
  </svg>
);
const UndoIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M3 12C3 16.9706 7.02944 21 12 21C16.9706 21 21 16.9706 21 12C21 7.02944 16.9706 3 12 3C8.79275 3 5.97733 4.67765 4.38341 7.20327M3.29339 3.00076L3.46556 5.05452C3.58958 6.53384 3.65159 7.27349 4.13359 7.68914C4.61559 8.10479 5.32673 8.03185 6.74899 7.88595L8.79339 7.67625" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
  </svg>
);
const LinkIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M9.14339 10.691L9.35031 10.4841C11.329 8.50532 14.5372 8.50532 16.5159 10.4841C18.4947 12.4628 18.4947 15.671 16.5159 17.6497L13.6497 20.5159C11.671 22.4947 8.46279 22.4947 6.48405 20.5159C4.50532 18.5372 4.50532 15.329 6.48405 13.3503L6.9484 12.886" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
    <path d="M17.0516 11.114L17.5159 10.6497C19.4947 8.67095 19.4947 5.46279 17.5159 3.48405C15.5372 1.50532 12.329 1.50532 10.3503 3.48405L7.48405 6.35031C5.50532 8.32904 5.50532 11.5372 7.48405 13.5159C9.46279 15.4947 12.671 15.4947 14.6497 13.5159L14.8566 13.309" stroke="currentColor" strokeLinecap="round" strokeWidth="2" />
  </svg>
);
const BadgeIcon = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M18.9905 19H19M18.9905 19C18.3678 19.6175 17.2393 19.4637 16.4479 19.4637C15.4765 19.4637 15.0087 19.6537 14.3154 20.347C13.7251 20.9374 12.9337 22 12 22C11.0663 22 10.2749 20.9374 9.68457 20.347C8.99128 19.6537 8.52349 19.4637 7.55206 19.4637C6.76068 19.4637 5.63218 19.6175 5.00949 19C4.38181 18.3776 4.53628 17.2444 4.53628 16.4479C4.53628 15.4414 4.31616 14.9786 3.59938 14.2618C2.53314 13.1956 2.00002 12.6624 2 12C2.00001 11.3375 2.53312 10.8044 3.59935 9.73817C4.2392 9.09832 4.53628 8.46428 4.53628 7.55206C4.53628 6.76065 4.38249 5.63214 5 5.00944C5.62243 4.38178 6.7556 4.53626 7.55208 4.53626C8.46427 4.53626 9.09832 4.2392 9.73815 3.59937C10.8044 2.53312 11.3375 2 12 2C12.6625 2 13.1956 2.53312 14.2618 3.59937C14.9015 4.23907 15.5355 4.53626 16.4479 4.53626C17.2393 4.53626 18.3679 4.38247 18.9906 5C19.6182 5.62243 19.4637 6.75559 19.4637 7.55206C19.4637 8.55858 19.6839 9.02137 20.4006 9.73817C21.4669 10.8044 22 11.3375 22 12C22 12.6624 21.4669 13.1956 20.4006 14.2618C19.6838 14.9786 19.4637 15.4414 19.4637 16.4479C19.4637 17.2444 19.6182 18.3776 18.9905 19Z" stroke="currentColor" strokeWidth="1.6" />
    <path d="M9 12.8929C9 12.8929 10.2 13.5447 10.8 14.5C10.8 14.5 12.6 10.75 15 9.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" />
  </svg>
);

const avatar = (item: ReviewItem) => (
  <span className="ui-rvcc__avatar" data-logo={item.icon ? "" : undefined} aria-hidden="true">
    {item.icon ?? initial(item.agent)}
  </span>
);

const QueueRow = memo(function QueueRow({
  it,
  ghost,
  current,
  focusable,
  enter,
  wait,
  sla,
  skipped,
  onPick,
  setEl,
}: {
  it: ReviewItem;
  ghost?: Ghost;
  current: boolean;
  focusable: boolean;
  enter?: Enter;
  wait: string;
  sla: Sla;
  skipped: boolean;
  onPick: (id: string) => void;
  setEl: (id: string, el: HTMLButtonElement | null) => void;
}) {
  const decision = ghost?.result?.decision;
  return (
    <li
      className="ui-rvcc__item"
      data-enter={enter?.kind}
      data-leaving={ghost ? "" : undefined}
      data-decision={decision}
      style={{ "--d": `${ghost ? ghost.delay : enter?.delay ?? 0}ms` } as CSSProperties}
    >
      <button
        ref={ghost ? undefined : (el) => setEl(it.id, el)}
        type="button"
        className="ui-rvcc__row"
        data-risk={it.risk}
        aria-current={current ? "true" : undefined}
        aria-label={`${it.title}. ${it.type}, ${RISK[it.risk].label.toLowerCase()}, ${percent(it.confidence)} confidence${wait ? (wait === "now" ? ", just in" : `, waiting ${wait}`) : ""}${skipped ? ", skipped" : ""}`}
        tabIndex={focusable ? 0 : -1}
        onClick={() => !ghost && onPick(it.id)}
      >
        {avatar(it)}
        <span className="ui-rvcc__row-main">
          <span className="ui-rvcc__row-top">
            <span className="ui-rvcc__row-title" dir="auto" title={it.title}>{it.title}</span>
            {decision ? (
              <span className="ui-rvcc__row-done" data-decision={decision} aria-hidden="true">
                {decision === "rejected" ? <XIcon /> : <CheckIcon />}
              </span>
            ) : (
              <span className="ui-rvcc__wait" data-sla={sla}>{wait}</span>
            )}
          </span>
          <span className="ui-rvcc__row-meta">
            <span className="ui-rvcc__tag" dir="auto" title={it.type}>{it.type}</span>
            {skipped && <span className="ui-rvcc__skipped">· skipped</span>}
          </span>
        </span>
      </button>
    </li>
  );
});

export function ReviewCenter({
  items,
  onDecide,
  onUndo,
  onSkip,
  reviewed = 0,
  total,
  sla = 18e5,
  now,
  lowConfidence = 0.7,
  reasons = DEFAULT_REASONS,
  order = "risk",
  filter,
  defaultFilter = "all",
  onFilterChange,
  title = "Review center",
  ref,
  className,
}: ReviewCenterProps) {
  const reduced = useReducedMotion();
  const baseId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const rowEls = useRef(new Map<string, HTMLButtonElement>());
  const flagEls = useRef(new Map<number, HTMLElement>());
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    if (now !== undefined) return;
    const t = window.setInterval(() => setClock(Date.now()), 1e4);
    return () => window.clearInterval(t);
  }, [now]);
  const time = now ?? clock;
  const slaOf = (item: ReviewItem): Sla => {
    const waited = time - toTime(item.createdAt);
    return waited >= sla ? "over" : waited >= sla * 0.75 ? "near" : undefined;
  };

  const [filterState, setFilterState] = useState<ReviewFilter>(defaultFilter);
  const activeFilter = filter ?? filterState;
  const [decided, setDecided] = useState<Record<string, Decided>>({});
  const [history, setHistory] = useState<string[][]>([]);
  const [skipped, setSkipped] = useState<Record<string, boolean>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("view");
  const [draft, setDraft] = useState<Draft>({});
  const [peek, setPeek] = useState<number | null>(null);
  const [hoverFlag, setHoverFlag] = useState<number | null>(null);
  const [leaving, setLeaving] = useState<Leaving | null>(null);
  const [pressed, setPressed] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; decision: ReviewResult["decision"]; key: number } | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const waiting = (
    order === "given"
      ? items
      : [...items].sort((a, b) => (order === "risk" ? RISK[a.risk].rank - RISK[b.risk].rank : 0) || toTime(a.createdAt) - toTime(b.createdAt))
  ).filter((item) => !decided[item.id]);
  const matches = (item: ReviewItem, f: ReviewFilter) => f === "all" || (f === "high" ? item.risk === "high" : item.confidence < lowConfidence);
  const visible = waiting.filter((item) => matches(item, activeFilter));
  const visibleIds = new Set(visible.map((item) => item.id));
  const counts = { all: waiting.length, high: waiting.filter((i) => matches(i, "high")).length, unsure: waiting.filter((i) => matches(i, "unsure")).length };
  const reviewedCount = reviewed + Object.keys(decided).length;
  const totalCount = Math.max(total ?? reviewedCount + waiting.length, reviewedCount);
  const oldest = waiting.reduce<ReviewItem | undefined>((o, item) => (!o || toTime(item.createdAt) < toTime(o.createdAt) ? item : o), undefined);
  const lastIndex = useRef(0);
  const found = visible.findIndex((item) => item.id === selectedId);
  const index = found >= 0 ? found : Math.min(lastIndex.current, visible.length - 1);
  const current = index >= 0 ? visible[index] : undefined;
  const flagTotal = current ? richParts(current).reduce((n, part) => n + flagCount(part), 0) : 0;
  // How the next item comes in: "first", "down", "up", "decide" or "fade"; read once when the item changes.
  const nextEnter = useRef<string | null>("first");
  const enterRef = useRef<{ id?: string; mode: string }>({ mode: "first" });
  if (current?.id !== enterRef.current.id) {
    enterRef.current = { id: current?.id, mode: nextEnter.current ?? "down" };
    nextEnter.current = null;
  }
  useLayoutEffect(() => {
    lastIndex.current = Math.max(0, index);
    if (current && current.id !== selectedId) setSelectedId(current.id);
  });
  useLayoutEffect(() => {
    setMode("view");
    setPeek(null);
    setHoverFlag(null);
    setDraft({});
    if (stageRef.current) stageRef.current.scrollTop = 0;
  }, [current?.id]);

  // Rows that leave the visible list stay a moment as ghosts that close up.
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const prevVisible = useRef<ReviewItem[]>([]);
  useLayoutEffect(() => {
    const prev = prevVisible.current;
    prevVisible.current = visible;
    const gone = prev.map((item, i) => ({ item, i })).filter((g) => !visibleIds.has(g.item.id));
    if (!gone.length || reduced) return;
    const key = performance.now();
    const next = gone.map((g) => ({ item: g.item, index: g.i, result: decided[g.item.id]?.result, delay: decided[g.item.id]?.delay ?? 0, key }));
    setGhosts((list) => [...list.filter((g) => !next.some((n) => n.item.id === g.item.id)), ...next]);
    const longest = Math.max(...next.map((g) => g.delay + (g.result ? DECIDE_MS : 0) + CLOSE_MS));
    later(() => setGhosts((list) => list.filter((g) => g.key !== key)), longest + 80);
  });
  const rows: { item: ReviewItem; ghost?: Ghost }[] = visible.map((item) => ({ item }));
  for (const g of [...ghosts].filter((g) => !visibleIds.has(g.item.id)).sort((a, b) => a.index - b.index)) {
    rows.splice(Math.min(g.index, rows.length), 0, { item: g.item, ghost: g });
  }

  // First rows cascade in; later ones arrive as "new" (never seen) or "in" (back from a filter or undo).
  const seen = useRef(new Set<string>());
  const mounted = useRef(false);
  const enters = useRef(new Map<string, Enter>());
  let stagger = 0;
  for (const item of visible) {
    if (enters.current.has(item.id)) continue;
    const kind = mounted.current ? (seen.current.has(item.id) ? "in" : "new") : "first";
    enters.current.set(item.id, { kind, delay: Math.min(420, kind === "first" ? 80 + stagger++ * 50 : stagger++ * 30) });
  }
  useLayoutEffect(() => {
    mounted.current = true;
    for (const item of items) seen.current.add(item.id);
    for (const id of [...enters.current.keys()]) if (!visibleIds.has(id)) enters.current.delete(id);
  });

  // When the focused row or field goes away, keep the focus inside.
  const focusFrom = useRef<"row" | "root" | null>(null);
  const rememberFocus = () => {
    const active = document.activeElement;
    focusFrom.current = listRef.current?.contains(active) ? "row" : rootRef.current?.contains(active) ? "root" : null;
  };
  useLayoutEffect(() => {
    const from = focusFrom.current;
    if (!from) return;
    focusFrom.current = null;
    const root = rootRef.current;
    const active = document.activeElement;
    if (from === "row" && current) rowEls.current.get(current.id)?.focus({ preventScroll: true });
    else if (!root?.contains(active) || active === document.body) root?.focus({ preventScroll: true });
  });
  useLayoutEffect(() => {
    const list = listRef.current;
    const li = current ? rowEls.current.get(current.id)?.parentElement : undefined;
    if (!list || !li || list.scrollHeight <= list.clientHeight) return;
    const top = li.offsetTop - 6;
    const bottom = li.offsetTop + li.offsetHeight + 6;
    if (top < list.scrollTop) list.scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTo({ top: bottom - list.clientHeight, behavior: reduced ? "auto" : "smooth" });
  }, [current?.id]);

  const flash = (name: string) => {
    setPressed(name);
    later(() => setPressed((p) => (p === name ? null : p)), 220);
  };
  const announce = (text: string) => setAnnouncement(text);
  const decide = (list: ReviewItem[], result: ReviewResult) => {
    if (!list.length) return;
    rememberFocus();
    const entries: Record<string, Decided> = {};
    list.forEach((item) => (entries[item.id] = { item, result, delay: 0 }));
    setDecided((d) => ({ ...d, ...entries }));
    setHistory((h) => [...h.slice(-19), list.map((item) => item.id)]);
    if (current && entries[current.id] && !reduced) {
      const key = performance.now();
      const delay = entries[current.id].delay;
      nextEnter.current = "decide";
      setLeaving({ item: current, result, draft: { ...draft }, delay, key, dir: result.decision });
      later(() => setLeaving((l) => (l?.key === key ? null : l)), delay + DECIDE_MS + CLOSE_MS + 100);
    } else if (current && entries[current.id]) nextEnter.current = "fade";
    setMode("view");
    setPeek(null);
    const verb = result.decision === "approved" ? "Approved" : "Rejected";
    const edited = result.text !== undefined || result.fields !== undefined;
    const text = list.length > 1 ? `${list.length} approved` : `${verb}${edited ? " with edits" : result.reason ? ` · ${result.reason}` : ""}`;
    const key = performance.now();
    setToast({ text, decision: result.decision, key });
    later(() => setToast((t) => (t?.key === key ? null : t)), UNDO_MS);
    announce(`${list.length > 1 ? `${list.length} items approved` : `${verb}: ${list[0].title}${result.reason ? `, ${result.reason}` : ""}`}. ${reviewedCount + list.length} of ${totalCount} reviewed.`);
    for (const item of list) onDecide?.(item, result);
  };
  const approve = () => {
    if (!current) return;
    if (mode === "edit") return saveEdit();
    flash("approve");
    decide([current], { decision: "approved" });
  };
  const toggleReject = () => {
    if (!current) return;
    flash("reject");
    setMode(mode === "reject" ? "view" : "reject");
  };
  const rejectWith = (reason: string) => {
    if (!current) return;
    flash(`reason:${reason}`);
    decide([current], { decision: "rejected", reason });
  };
  const draftOf = (item: ReviewItem) => {
    const d: Draft = {};
    for (const field of item.fields ?? []) d[`field:${field.label}`] = plain(field.value);
    if (item.body !== undefined) d.body = plain(item.body);
    return d;
  };
  const startEdit = (focus = true) => {
    if (!current) return;
    flash("edit");
    if (mode === "edit") return;
    setDraft(draftOf(current));
    setMode("edit");
    setPeek(null);
    if (focus) requestAnimationFrame(() => (textareaRef.current ?? rootRef.current?.querySelector<HTMLElement>(".ui-rvcc__input"))?.focus({ preventScroll: true }));
  };
  const saveEdit = () => {
    if (!current || mode !== "edit") return;
    flash("save");
    const before = draftOf(current);
    const result: ReviewResult = { decision: "approved" };
    if (draft.body !== undefined && draft.body !== before.body) result.text = draft.body;
    const fields: Record<string, string> = {};
    for (const field of current.fields ?? []) {
      const key = `field:${field.label}`;
      if (draft[key] !== undefined && draft[key] !== before[key]) fields[field.label] = draft[key];
    }
    if (Object.keys(fields).length) result.fields = fields;
    decide([current], result);
  };
  const cancel = () => {
    if (mode === "view") return;
    rememberFocus();
    setMode("view");
    setDraft({});
  };
  const move = (step: number) => {
    if (visible.length < 2 || !current) return;
    rememberFocus();
    const next = (index + step + visible.length) % visible.length;
    nextEnter.current = step > 0 ? "down" : "up";
    setSelectedId(visible[next].id);
  };
  const skip = () => {
    if (!current) return;
    flash("skip");
    setSkipped((s) => ({ ...s, [current.id]: true }));
    onSkip?.(current);
    announce(`Skipped: ${current.title}`);
    move(1);
  };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    rememberFocus();
    flash("undo");
    const back = last.map((id) => decided[id]).filter(Boolean);
    setDecided((d) => {
      const next = { ...d };
      for (const id of last) delete next[id];
      return next;
    });
    setHistory((h) => h.slice(0, -1));
    setToast(null);
    if (back[0]) {
      nextEnter.current = "up";
      setSelectedId(back[0].item.id);
      if (!matches(back[0].item, activeFilter)) changeFilter("all");
    }
    announce(`Undone – ${back.length > 1 ? `${back.length} items are` : `${back[0]?.item.title} is`} back in the queue.`);
    for (const d of back) onUndo?.(d.item, d.result);
  };
  const cycleFlag = () => {
    if (flagTotal) setPeek((p) => (p === null ? 0 : p + 1 >= flagTotal ? null : p + 1));
  };
  const changeFilter = (f: ReviewFilter) => {
    nextEnter.current = "fade";
    setFilterState(f);
    onFilterChange?.(f);
  };
  const select = (id: string) => {
    const i = visible.findIndex((item) => item.id === id);
    if (i < 0 || i === index) return;
    nextEnter.current = i > index ? "down" : "up";
    setSelectedId(id);
  };
  // Memoised rows get stable callbacks.
  const selectRef = useRef(select);
  selectRef.current = select;
  const onPick = useCallback((id: string) => selectRef.current(id), []);
  const setRowEl = useCallback((id: string, el: HTMLButtonElement | null) => {
    if (el) rowEls.current.set(id, el);
    else rowEls.current.delete(id);
  }, []);
  useImperativeHandle(ref, () => ({
    approve,
    reject: (reason?: string) => (reason ? rejectWith(reason) : toggleReject()),
    edit: () => startEdit(false),
    setDraft: (text: string, field?: string) => setDraft((d) => ({ ...d, [field ? `field:${field}` : "body"]: text })),
    save: saveEdit,
    cancel,
    skip,
    next: () => move(1),
    previous: () => move(-1),
    undo,
    peek: (i: number | null) => setPeek(i),
    select,
  }));

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.nativeEvent.isComposing) return;
    const field = (e.target as HTMLElement).closest("textarea, input, select, [contenteditable='true']");
    const mod = e.metaKey || e.ctrlKey;
    const run = (fn: () => void) => {
      e.preventDefault();
      fn();
    };
    if (mode === "edit" && mod && e.key === "Enter") return run(saveEdit);
    if (e.key === "Escape") return mode === "view" ? (peek === null ? undefined : run(() => setPeek(null))) : run(cancel);
    if (field || e.altKey) return;
    if (mod) {
      if (e.key.toLowerCase() === "z" && !e.shiftKey) run(undo);
      return;
    }
    if (mode === "reject") {
      const n = Number(e.key);
      if (n >= 1 && n <= reasons.length) return run(() => rejectWith(reasons[n - 1]));
    }
    const keys: Record<string, () => void> = {
      a: approve,
      e: () => startEdit(),
      r: toggleReject,
      s: skip,
      j: () => move(1),
      arrowdown: () => move(1),
      k: () => move(-1),
      arrowup: () => move(-1),
      f: cycleFlag,
      z: undo,
      u: undo,
    };
    const action = keys[e.key.toLowerCase()];
    if (action) run(action);
  };

  const activeFlag = hoverFlag ?? peek;
  const flag =
    current && activeFlag !== null
      ? (richParts(current).flatMap((part) => segs(part)).filter((s) => typeof s != "string") as ReviewFlag[])[activeFlag]
      : undefined;
  const tipId = `${baseId}-tip`;
  // The note sits under its flag, or above it when there is no room below; --x points the arrow at it.
  useLayoutEffect(() => {
    const tip = tipRef.current;
    const stage = stageRef.current;
    const el = activeFlag === null ? undefined : flagEls.current.get(activeFlag);
    if (!tip || !stage || !el) return;
    const box = stage.getBoundingClientRect();
    const scale = stage.offsetWidth ? box.width / stage.offsetWidth : 1;
    const rects = el.getClientRects();
    const first = rects[0] ?? el.getBoundingClientRect();
    const last = rects[rects.length - 1] ?? first;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const top = (first.top - box.top) / scale + stage.scrollTop;
    const bottom = (last.bottom - box.top) / scale + stage.scrollTop;
    const x = (first.left + first.width / 2 - box.left) / scale;
    const above = !(bottom + 8 + h <= stage.scrollTop + stage.clientHeight - 4) && top - h - 8 >= stage.scrollTop + 4;
    const left = Math.max(10, Math.min(x - w / 2, stage.offsetWidth - w - 10));
    tip.style.top = `${above ? top - h - 8 : bottom + 8}px`;
    tip.style.left = `${left}px`;
    tip.style.setProperty("--x", `${x - left}px`);
    tip.dataset.side = above ? "above" : "below";
  });

  // Narrow, the stage takes the height of its item (or of the leaving one while it is still there).
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (!narrow) {
      stage.style.height = "";
      return;
    }
    const fit = () => {
      const h = detailRef.current?.offsetHeight ?? 0;
      const g = leaving && performance.now() - leaving.key < leaving.delay + DECIDE_MS ? ghostRef.current?.offsetHeight ?? 0 : 0;
      stage.style.height = `${Math.max(h, g)}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (detailRef.current) ro.observe(detailRef.current);
    const t = leaving ? window.setTimeout(fit, Math.max(0, leaving.key + leaving.delay + DECIDE_MS - performance.now()) + 10) : 0;
    return () => {
      ro.disconnect();
      window.clearTimeout(t);
    };
  });
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const ro = new ResizeObserver(() => setNarrow(root.clientWidth - 8 < 640));
    ro.observe(root);
    return () => ro.disconnect();
  }, []);

  const renderRich = (value: ReviewText | undefined, live: boolean, counter: { n: number }, format?: "code", start = 1) => {
    const parts = segs(value);
    const mark = (f: ReviewFlag, key: number) => {
      const n = counter.n++;
      const on = live && activeFlag === n;
      return (
        <mark
          key={key}
          ref={
            live
              ? (el) => {
                  if (el) flagEls.current.set(n, el);
                  else flagEls.current.delete(n);
                }
              : undefined
          }
          className="ui-rvcc__flag"
          data-on={on ? "" : undefined}
          tabIndex={live ? 0 : -1}
          aria-describedby={on ? tipId : undefined}
          aria-label={`${f.text} – the agent is unsure`}
          onMouseEnter={live ? () => setHoverFlag(n) : undefined}
          onMouseLeave={live ? () => setHoverFlag((h) => (h === n ? null : h)) : undefined}
          onFocus={live ? () => setPeek(n) : undefined}
          onBlur={live ? () => setPeek((p) => (p === n ? null : p)) : undefined}
        >
          {f.text}
        </mark>
      );
    };
    const inline = (list: (string | ReviewFlag)[], code = false) =>
      list.map((s, i) => (typeof s == "string" ? <span key={i}>{code ? highlight(s) : s}</span> : mark(s, i)));
    if (format !== "code") return inline(parts);
    let oldLine = start;
    let newLine = start;
    return splitLines(parts).map((line, i) => {
      const head = line[0];
      const text = typeof head == "string" ? head : "";
      if (text.startsWith("@@")) {
        const m = /-(\d+)(?:,\d+)? \+(\d+)/.exec(text);
        if (m) {
          oldLine = Number(m[1]);
          newLine = Number(m[2]);
        }
        return <span key={i} className="ui-rvcc__hunk">{text}</span>;
      }
      const kind = text.startsWith("+") ? "add" : text.startsWith("-") ? "del" : "ctx";
      const rest = typeof head == "string" ? [head.slice(1), ...line.slice(1)] : line;
      const n = kind === "add" ? newLine++ : kind === "del" ? oldLine++ : (oldLine++, newLine++);
      return (
        <span key={i} className="ui-rvcc__line" data-diff={kind}>
          <span className="ui-rvcc__ln">
            {kind !== "ctx" && <span className="ui-rvcc__sign">{kind === "add" ? "+" : "−"}</span>}
            {n}
          </span>
          <span className="ui-rvcc__src">{rest.length ? inline(rest, true) : "​"}</span>
        </span>
      );
    });
  };
  const showDiff = (before: string, after: string) => {
    const [head, changed, tail] = diffMiddle(before, after);
    return (
      <>
        {head}
        {changed && <ins className="ui-rvcc__ins">{changed}</ins>}
        {tail}
      </>
    );
  };
  // The item on the stage; with `ghost` the copy that leaves after a decision, showing its edits.
  const renderDetail = (item: ReviewItem, ghost?: Leaving) => {
    const live = !ghost;
    const counter = { n: 0 };
    const editing = live && mode === "edit";
    const draftThen = ghost?.draft ?? {};
    const original: Draft = ghost ? draftOf(item) : {};
    const decision = ghost?.result.decision;
    const edited = (key: string) => !!ghost && draftThen[key] !== undefined && draftThen[key] !== original[key];
    return (
      <div
        key={ghost ? `out-${ghost.key}` : item.id}
        ref={ghost ? ghostRef : detailRef}
        className="ui-rvcc__detail"
        data-ghost={ghost ? "" : undefined}
        data-decision={decision}
        data-enter={ghost ? undefined : enterRef.current.mode}
        aria-hidden={ghost ? true : undefined}
        style={{ "--d": `${ghost?.delay ?? leaving?.delay ?? 0}ms` } as CSSProperties}
      >
        <div className="ui-rvcc__who">
          {avatar(item)}
          <div className="ui-rvcc__meta">
            <span className="ui-rvcc__name">
              <span className="ui-rvcc__agent" dir="auto" title={item.agent}>{item.agent}</span>
              {item.risk !== "low" && <span className="ui-rvcc__risk" data-risk={item.risk}>{RISK[item.risk].label}</span>}
            </span>
            {item.model && <span className="ui-rvcc__model" title={item.model}>{item.model}</span>}
          </div>
        </div>
        <div className="ui-rvcc__ask">
          <h3 className="ui-rvcc__title" dir="auto">{item.title}</h3>
        </div>
        {item.reasoning && (
          <p className="ui-rvcc__why" dir="auto">
            <b>Why </b>
            {item.reasoning}
          </p>
        )}
        <section className="ui-rvcc__proposal" data-editing={editing ? "" : undefined} aria-label={`Proposal: ${item.type}`}>
          {!!item.fields?.length && (
            <dl className="ui-rvcc__fields">
              {item.fields.map((field, i) => {
                const key = `field:${field.label}`;
                return (
                  <div key={`${field.label}-${i}`}>
                    <dt>{field.label}</dt>
                    <dd dir="auto" title={editing ? undefined : plain(field.value)}>
                      {editing ? (
                        <input className="ui-rvcc__input" value={draft[key] ?? ""} aria-label={field.label} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} />
                      ) : edited(key) ? (
                        showDiff(original[key], draftThen[key])
                      ) : (
                        renderRich(field.value, live, counter)
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          )}
          {item.body !== undefined && (
            <div className="ui-rvcc__body" data-format={item.format}>
              {item.bodyLabel && <span className="ui-rvcc__body-label">{item.bodyLabel}</span>}
              {editing ? (
                <div className="ui-rvcc__editor">
                  <div className="ui-rvcc__mirror" aria-hidden="true">
                    {showDiff(plain(item.body), draft.body ?? "")}
                    {"​"}
                  </div>
                  <textarea
                    ref={textareaRef}
                    value={draft.body ?? ""}
                    aria-label={item.bodyLabel ?? "Proposal"}
                    spellCheck={false}
                    onChange={(e) => setDraft((d) => ({ ...d, body: e.target.value }))}
                  />
                </div>
              ) : item.format === "code" && !edited("body") ? (
                <div className="ui-rvcc__code">
                  <div className="ui-rvcc__diff">{renderRich(item.body, live, counter, "code")}</div>
                </div>
              ) : (
                <p className="ui-rvcc__text" dir="auto">
                  {edited("body") ? showDiff(original.body, draftThen.body) : renderRich(item.body, live, counter)}
                </p>
              )}
            </div>
          )}
          {!!item.files?.length && (
            <div className="ui-rvcc__code">
              {item.files.map((file, i) => (
                <div key={`${file.path}-${i}`} className="ui-rvcc__file">
                  <div className="ui-rvcc__file-head">
                    <span className="ui-rvcc__path" title={file.path}>
                      {file.path.includes("/") && <span className="ui-rvcc__dir">{file.path.slice(0, file.path.lastIndexOf("/") + 1)}</span>}
                      {file.path.slice(file.path.lastIndexOf("/") + 1)}
                    </span>
                    {file.added !== undefined && <span className="ui-rvcc__count-add">+{count.format(file.added)}</span>}
                    {file.removed !== undefined && <span className="ui-rvcc__count-del">−{count.format(file.removed)}</span>}
                  </div>
                  {file.diff !== undefined && <div className="ui-rvcc__diff">{renderRich(file.diff, live, counter, "code", file.start ?? 1)}</div>}
                </div>
              ))}
            </div>
          )}
          {!!item.steps?.length && (
            <ol className="ui-rvcc__steps">
              {item.steps.map((step, i) => (
                <li key={i} className="ui-rvcc__step" data-flagged={flagCount(step.title) + flagCount(step.detail) ? "" : undefined}>
                  <span className="ui-rvcc__step-n" aria-hidden="true">{i + 1}</span>
                  <span className="ui-rvcc__step-main">
                    <span className="ui-rvcc__step-title" dir="auto">{renderRich(step.title, live, counter)}</span>
                    {step.tool && (
                      <span className="ui-rvcc__step-tool" title={step.tool}>
                        {step.icon && <span className="ui-rvcc__source-icon">{step.icon}</span>}
                        <span className="ui-rvcc__source-label">{step.tool}</span>
                      </span>
                    )}
                    {step.detail !== undefined && <span className="ui-rvcc__step-detail" dir="auto">{renderRich(step.detail, live, counter)}</span>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
        {!!item.sources?.length && (
          <div className="ui-rvcc__foot">
            <ul className="ui-rvcc__sources" aria-label="Sources">
              {item.sources.map((source, i) => {
                const inner = (
                  <>
                    <span className="ui-rvcc__source-icon">{source.icon ?? <LinkIcon />}</span>
                    <span className="ui-rvcc__source-label" dir="auto">{source.label}</span>
                  </>
                );
                return (
                  <li key={`${source.label}-${i}`} title={source.label}>
                    {source.href && live ? (
                      <a className="ui-rvcc__source" href={source.href} target="_blank" rel="noreferrer">{inner}</a>
                    ) : (
                      <span className="ui-rvcc__source">{inner}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    );
  };
  const button = (
    name: string,
    label: string,
    icon: ReactNode,
    key: string,
    onClick: () => void,
    opts: { primary?: boolean; danger?: boolean; disabled?: boolean } = {},
  ) => (
    <button
      type="button"
      className="ui-rvcc__btn"
      data-primary={opts.primary ? "" : undefined}
      data-danger={opts.danger ? "" : undefined}
      data-pressed={pressed === name ? "" : undefined}
      data-tone={opts.danger ? "rejected" : opts.primary ? "approved" : undefined}
      disabled={opts.disabled}
      aria-keyshortcuts={key.length === 1 ? key.toUpperCase() : undefined}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
      <kbd className="ui-rvcc__kbd">{key}</kbd>
    </button>
  );
  const showTip = !!flag && mode !== "edit";
  const filters = (
    <div className="ui-rvcc__filters" role="group" aria-label="Filter the queue">
      {(
        [
          { id: "all", label: "All" },
          { id: "high", label: "High risk" },
          { id: "unsure", label: "Unsure" },
        ] as const
      ).map((f) => (
        <button key={f.id} type="button" className="ui-rvcc__filter" aria-pressed={activeFilter === f.id} onClick={() => changeFilter(f.id)}>
          {f.label}
          <span className="ui-rvcc__filter-count">{count.format(counts[f.id])}</span>
        </button>
      ))}
    </div>
  );
  const progress = totalCount ? reviewedCount / totalCount : 0;
  const none = !current;

  return (
    <div
      ref={rootRef}
      className={["ui-rvcc", className].filter(Boolean).join(" ")}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onMouseDown={(e) => {
        // A click on plain content keeps the shortcuts working.
        if (!(e.target as HTMLElement).closest("button, a, input, textarea, mark")) requestAnimationFrame(() => rootRef.current?.focus({ preventScroll: true }));
      }}
    >
      <style href="ui-review-center-clean" precedence="default">{CSS}</style>
      <header className="ui-rvcc__head">
        <span className="ui-rvcc__mark">
          <BadgeIcon />
        </span>
        <span className="ui-rvcc__heading" title={title}>{title}</span>
        <span className="ui-rvcc__progress">
          <span className="ui-rvcc__track" data-live={waiting.length ? "" : undefined} aria-hidden="true">
            <span className="ui-rvcc__fill" style={{ width: `${progress * 100}%` }} />
          </span>
          <span className="ui-rvcc__count">
            <b key={reviewedCount}>{count.format(reviewedCount)}</b>
            {" of "}
            {count.format(totalCount)}
            {" reviewed"}
          </span>
        </span>
        {oldest && (
          <span className="ui-rvcc__oldest">
            {"oldest "}
            <b data-sla={slaOf(oldest)}>{formatWait(time - toTime(oldest.createdAt))}</b>
          </span>
        )}
        {toast && (
          <div key={toast.key} className="ui-rvcc__undo" data-decision={toast.decision}>
            <span className="ui-rvcc__undo-text">
              {toast.decision === "rejected" ? <XIcon /> : <CheckIcon />}
              {toast.text}
            </span>
            <button type="button" className="ui-rvcc__undo-btn" data-pressed={pressed === "undo" ? "" : undefined} onClick={undo} aria-keyshortcuts="Z">
              <UndoIcon />
              Undo
              <kbd className="ui-rvcc__kbd">Z</kbd>
            </button>
          </div>
        )}
      </header>
      <div className="ui-rvcc__card" data-narrow={narrow ? "" : undefined}>
        <div className="ui-rvcc__queue">
          <div className="ui-rvcc__queue-head">{filters}</div>
          <ul ref={listRef} className="ui-rvcc__list" aria-label="Queue">
            {rows.map(({ item, ghost }) => (
              <QueueRow
                key={ghost ? `${item.id}~out` : item.id}
                it={item}
                ghost={ghost}
                current={!ghost && current?.id === item.id}
                focusable={!ghost && (current?.id === item.id || (!current && item === visible[0]))}
                enter={ghost ? undefined : enters.current.get(item.id)}
                wait={formatWait(time - toTime(item.createdAt))}
                sla={slaOf(item)}
                skipped={!!skipped[item.id]}
                onPick={onPick}
                setEl={setRowEl}
              />
            ))}
            {!rows.length && <li className="ui-rvcc__none">{waiting.length ? "Nothing matches this filter" : "Nothing waiting"}</li>}
          </ul>
        </div>
        <div className="ui-rvcc__main">
          <div ref={stageRef} className="ui-rvcc__stage">
            {leaving && renderDetail(leaving.item, leaving)}
            {current ? (
              renderDetail(current)
            ) : (
              <div ref={detailRef} className="ui-rvcc__empty" data-after={leaving ? "" : undefined} style={{ "--d": `${leaving?.delay ?? 0}ms` } as CSSProperties}>
                <span className="ui-rvcc__empty-mark">
                  <BadgeIcon size={22} />
                </span>
                <b>{waiting.length ? "Nothing matches this filter" : "All caught up"}</b>
                <span>
                  {waiting.length
                    ? `${count.format(waiting.length)} more in the queue under All`
                    : `${count.format(reviewedCount)} of ${count.format(totalCount)} reviewed – new items from your agents show up here`}
                </span>
              </div>
            )}
            {showTip && flag && (
              <div key={activeFlag} ref={tipRef} id={tipId} role="tooltip" className="ui-rvcc__tip">
                <span className="ui-rvcc__tip-head">
                  <AlertIcon />
                  Agent's note
                </span>
                <p>{flag.note}</p>
                {flag.source && <span className="ui-rvcc__tip-source">{flag.source}</span>}
              </div>
            )}
          </div>
          <div className="ui-rvcc__actions" data-mode={mode}>
            {mode === "view" && (
              <div key="view" className="ui-rvcc__btns">
                {button("approve", "Approve", <CheckIcon />, "A", approve, { primary: true, disabled: none })}
                {button("edit", "Edit", <EditIcon />, "E", () => startEdit(), { disabled: none || (!current?.body && !current?.fields?.length) })}
                {button("reject", "Reject", <XIcon />, "R", toggleReject, { disabled: none, danger: true })}
                {button("skip", "Skip", <ChevronIcon />, "S", skip, { disabled: visible.length < 2 })}
              </div>
            )}
            {mode === "reject" && (
              <div key="reject" className="ui-rvcc__btns" role="group" aria-label="Why reject it?">
                <span className="ui-rvcc__why-label">Why?</span>
                {reasons.map((reason, i) => (
                  <button
                    key={reason}
                    type="button"
                    className="ui-rvcc__reason"
                    data-pressed={pressed === `reason:${reason}` ? "" : undefined}
                    onClick={() => rejectWith(reason)}
                    aria-keyshortcuts={String(i + 1)}
                  >
                    <kbd className="ui-rvcc__kbd">{i + 1}</kbd>
                    {reason}
                  </button>
                ))}
                <button type="button" className="ui-rvcc__cancel" onClick={cancel} aria-label="Cancel">
                  Esc
                </button>
              </div>
            )}
            {mode === "edit" && (
              <div key="edit" className="ui-rvcc__btns">
                {button("save", "Approve with edits", <CheckIcon />, "⌘↵", saveEdit, { primary: true })}
                {button("cancel", "Cancel", <XIcon />, "Esc", cancel)}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="ui-rvcc__sr" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>
    </div>
  );
}

const CSS = `
.ui-rvcc{--ui-rvcc-card: #ffffff;--ui-rvcc-strong: #000000;--ui-rvcc-ink: rgba(0, 0, 0, 0.88);--ui-rvcc-text: rgba(0, 0, 0, 0.61);--ui-rvcc-muted: rgba(0, 0, 0, 0.45);--ui-rvcc-faint: rgba(0, 0, 0, 0.27);--ui-rvcc-line: rgba(0, 0, 0, 0.06);--ui-rvcc-queue-bg: rgba(0, 0, 0, 0.015);--ui-rvcc-line-strong: rgba(0, 0, 0, 0.12);--ui-rvcc-code-ink: rgba(0, 0, 0, 0.88);--ui-rvcc-code-num: rgba(0, 0, 0, 0.45);--ui-rvcc-diff-add: rgba(0, 160, 80, 0.06);--ui-rvcc-diff-del: rgba(215, 36, 0, 0.05);--ui-rvcc-diff-add-fg: #2f8a4c;--ui-rvcc-diff-del-fg: #c4472e;--ui-rvcc-tok-kw: color(display-p3 0.843 0.298 0.507);--ui-rvcc-tok-str: color(display-p3 0.38 0.647 0.378);--ui-rvcc-tok-type: color(display-p3 0.247 0.556 0.969);--ui-rvcc-tok-fn: color(display-p3 0.587 0.29 0.667);--ui-rvcc-ring-soft: rgba(0, 96, 226, 0.1);--ui-rvcc-hover: rgba(0, 0, 0, 0.025);--ui-rvcc-fill: rgba(0, 0, 0, 0.06);--ui-rvcc-wash: rgba(0, 0, 0, 0.025);--ui-rvcc-accent: rgba(0, 96, 226, 0.765);--ui-rvcc-new: rgba(0, 96, 226, 0.07);--ui-rvcc-primary: rgba(0, 0, 0, 0.88);--ui-rvcc-primary-fg: #fcfcfc;--ui-rvcc-bar-bg: rgba(0, 96, 226, 0.1);--ui-rvcc-bar-edge: rgba(0, 96, 226, 0.32);--ui-rvcc-bar-mark: rgba(0, 96, 226, 0.7);--ui-rvcc-track: rgba(0, 0, 0, 0.05);--ui-rvcc-high-bg: #f52b0018;--ui-rvcc-high-edge: rgba(215, 36, 0, 0.34);--ui-rvcc-high-fg: #d72400da;--ui-rvcc-mid-bg: #ff9c0024;--ui-rvcc-mid-edge: rgba(204, 110, 0, 0.4);--ui-rvcc-mid-fg: #cc4e00;--ui-rvcc-low-bg: #00a43319;--ui-rvcc-low-edge: rgba(0, 140, 50, 0.3);--ui-rvcc-low-fg: #007d2ee0;--ui-rvcc-flag-bg: rgba(255, 166, 0, 0.16);--ui-rvcc-flag-edge: rgba(214, 130, 0, 0.55);--ui-rvcc-flag-hot: rgba(255, 166, 0, 0.28);--ui-rvcc-flag-ink: #8a4600;--ui-rvcc-ins-bg: rgba(0, 164, 51, 0.13);--ui-rvcc-ins-ink: #006b27;--ui-rvcc-add-bg: rgba(0, 164, 51, 0.06);--ui-rvcc-del-bg: rgba(245, 43, 0, 0.05);--ui-rvcc-focus: rgba(0, 96, 226, 0.35);--ui-rvcc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-rvcc-raised: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 1px 1px -1px rgba(0, 0, 0, 0.12), 0 2px 4px 0 rgba(0, 0, 0, 0.05);--ui-rvcc-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.18), 0 1px 2px rgba(0, 0, 0, 0.05);--ui-rvcc-height: 552px;--ui-rvcc-queue: 296px;--ui-rvcc-row: 56px;--ui-rvcc-ease: cubic-bezier(0.32, 0.72, 0.24, 1);--ui-rvcc-ease-in: cubic-bezier(0.55, 0, 0.75, 0.3);position: relative;box-sizing: border-box;width: 100%;border-radius: 12px;background: var(--ui-rvcc-card);box-shadow: var(--ui-rvcc-shadow);outline: none;container: ui-rvcc / inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-rvcc-text);text-align: left;-webkit-font-smoothing: antialiased}
.ui-rvcc *, .ui-rvcc *::before, .ui-rvcc *::after{box-sizing: border-box}
:where(.ui-rvcc) :is(button, input, textarea){margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;letter-spacing: inherit;text-align: inherit;-webkit-tap-highlight-color: transparent}
:where(.ui-rvcc) button{cursor: pointer}
:where(.ui-rvcc) button:disabled{cursor: default}
.ui-rvcc :is(button, a, mark, input, textarea):focus-visible{outline: 2px solid var(--ui-rvcc-focus);outline-offset: 1px}
:where(.ui-rvcc) :is(p, dl, dd, h3, ul, ol){margin: 0;padding: 0}
.ui-rvcc svg{display: block;flex: none}
.ui-rvcc__kbd{display: inline-grid;place-items: center;min-width: 16px;height: 16px;padding: 0 4px;border-radius: 4px;background: var(--ui-rvcc-fill);font-family: inherit;font-size: 10px;font-weight: 500;line-height: 1;color: var(--ui-rvcc-muted);letter-spacing: 0}
.ui-rvcc__sr{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}
.ui-rvcc__head{position: relative;display: flex;flex-wrap: wrap;align-items: center;gap: 8px 12px;min-width: 0;min-height: 48px;padding: 10px 12px 10px 16px;border-bottom: 0.5px solid var(--ui-rvcc-line)}
.ui-rvcc__mark{display: grid;flex: none;place-items: center;width: 16px;margin-right: -4px;color: var(--ui-rvcc-accent)}
.ui-rvcc__heading{flex: none;font-weight: 500;color: var(--ui-rvcc-strong)}
.ui-rvcc__progress{display: flex;flex: none;align-items: center;gap: 8px;font-size: 12px;line-height: 16px;color: var(--ui-rvcc-muted);white-space: nowrap}
.ui-rvcc__count{font-variant-numeric: tabular-nums}
.ui-rvcc__count b{display: inline-block;font-weight: 500;color: var(--ui-rvcc-ink);animation: ui-rvcc-tick 420ms var(--ui-rvcc-ease) both}
.ui-rvcc__track{position: relative;width: 80px;height: 6px;overflow: hidden;border-radius: 3px;background: var(--ui-rvcc-track)}
.ui-rvcc__fill{position: absolute;inset: 0 auto 0 0;overflow: hidden;border-radius: 3px;background: var(--ui-rvcc-bar-bg);box-shadow: inset 0 0 0 0.5px var(--ui-rvcc-bar-edge);transition: width 700ms var(--ui-rvcc-ease)}
.ui-rvcc__track[data-live] .ui-rvcc__fill::before{content: "";position: absolute;inset: 0;background: linear-gradient(90deg, transparent, var(--ui-rvcc-card), transparent) -40px 0 / 40px 100% no-repeat;opacity: 0.7;animation: ui-rvcc-sweep 1800ms linear infinite}
.ui-rvcc__fill::after{content: "";position: absolute;top: 0;right: 0;bottom: 0;width: min(18px, 100%);background: linear-gradient(90deg, transparent, var(--ui-rvcc-bar-mark));opacity: 0.55;animation: ui-rvcc-glow 1100ms ease-in-out infinite alternate}
.ui-rvcc__oldest{flex: none;margin-left: -4px;font-size: 12px;line-height: 16px;color: var(--ui-rvcc-muted);white-space: nowrap}
.ui-rvcc__oldest::before{content: "\xB7";margin-right: 8px;color: var(--ui-rvcc-faint)}
.ui-rvcc__oldest b{font-weight: 500;color: var(--ui-rvcc-text);font-variant-numeric: tabular-nums}
.ui-rvcc__oldest b[data-sla="near"]{color: var(--ui-rvcc-mid-fg)}
.ui-rvcc__oldest b[data-sla="over"]{color: var(--ui-rvcc-high-fg)}
.ui-rvcc__filters{display: flex;flex: 1;gap: 4px;min-width: 0}
.ui-rvcc__filter{display: inline-flex;align-items: center;gap: 5px;padding: 4px 10px;border-radius: 6px;font-size: 12px;font-weight: 500;line-height: 16px;color: var(--ui-rvcc-muted);white-space: nowrap;transition: background-color 160ms ease, color 160ms ease, box-shadow 160ms ease}
.ui-rvcc__filter:hover{color: var(--ui-rvcc-ink)}
.ui-rvcc__filter[aria-pressed="true"]{background: var(--ui-rvcc-card);box-shadow: var(--ui-rvcc-shadow);color: var(--ui-rvcc-ink)}
.ui-rvcc__filter-count{font-size: 11.5px;color: var(--ui-rvcc-faint);font-variant-numeric: tabular-nums}
.ui-rvcc__filter[aria-pressed="true"] .ui-rvcc__filter-count{color: var(--ui-rvcc-muted)}
.ui-rvcc__card{position: relative;display: grid;grid-template-columns: var(--ui-rvcc-queue) minmax(0, 1fr);height: var(--ui-rvcc-height);overflow: hidden;border-radius: 0 0 12px 12px}
.ui-rvcc__queue{display: flex;flex-direction: column;min-width: 0;min-height: 0;border-right: 0.5px solid var(--ui-rvcc-line);background: var(--ui-rvcc-queue-bg)}
.ui-rvcc__queue-head{display: flex;flex: none;align-items: center;padding: 8px;background: var(--ui-rvcc-card);border-bottom: 0.5px solid var(--ui-rvcc-line)}
.ui-rvcc__list{position: relative;flex: 1;min-height: 0;padding: 8px;overflow: hidden auto;overscroll-behavior: contain;list-style: none;scrollbar-width: thin}
.ui-rvcc__item{height: calc(var(--ui-rvcc-row) + 2px);padding: 1px 0;overflow: hidden}
.ui-rvcc__item[data-enter="first"]{animation: ui-rvcc-row-in 460ms var(--ui-rvcc-ease) var(--d) backwards}
.ui-rvcc__item:is([data-enter="new"], [data-enter="in"]){animation: ui-rvcc-open 520ms var(--ui-rvcc-ease) var(--d) backwards}
.ui-rvcc__item[data-enter="new"] .ui-rvcc__row{animation: ui-rvcc-arrive 2600ms ease-out backwards}
.ui-rvcc__item[data-leaving]{pointer-events: none;animation: ui-rvcc-close ${CLOSE_MS}ms var(--ui-rvcc-ease) var(--d) forwards}
.ui-rvcc__item[data-leaving][data-decision]{animation-delay: calc(var(--d) + ${DECIDE_MS}ms)}
.ui-rvcc__row{position: relative;display: grid;grid-template-columns: 24px minmax(0, 1fr);align-items: center;column-gap: 10px;width: 100%;height: var(--ui-rvcc-row);padding: 0 10px;border-radius: 8px;transition: background-color 160ms ease, box-shadow 200ms ease}
.ui-rvcc__row:hover{background: var(--ui-rvcc-hover)}
.ui-rvcc__row[aria-current]{background: var(--ui-rvcc-card);box-shadow: var(--ui-rvcc-shadow)}
.ui-rvcc__row:focus-visible{outline-offset: -2px}
.ui-rvcc__avatar{display: grid;flex: none;place-items: center;width: 24px;height: 24px;border-radius: 6px;background: var(--ui-rvcc-card);box-shadow: var(--ui-rvcc-shadow);font-size: 11px;font-weight: 500;color: var(--ui-rvcc-text)}
.ui-rvcc__avatar > svg{width: 13px;height: 13px}
.ui-rvcc__row-main{display: grid;gap: 2px;min-width: 0;transition: opacity 200ms ease}
.ui-rvcc__row-top{display: flex;align-items: center;gap: 8px;min-width: 0}
.ui-rvcc__row-title{flex: 1;min-width: 0;overflow: hidden;font-size: 13px;font-weight: 500;line-height: 18px;color: var(--ui-rvcc-ink);white-space: nowrap;text-overflow: ellipsis}
.ui-rvcc__wait{flex: none;font-size: 12px;line-height: 16px;color: var(--ui-rvcc-faint);font-variant-numeric: tabular-nums}
.ui-rvcc__wait[data-sla="near"]{color: var(--ui-rvcc-mid-fg)}
.ui-rvcc__wait[data-sla="over"]{color: var(--ui-rvcc-high-fg)}
.ui-rvcc__row-meta{display: flex;align-items: center;gap: 5px;min-width: 0;font-size: 12px;line-height: 16px;color: var(--ui-rvcc-muted);white-space: nowrap}
.ui-rvcc__tag{min-width: 0;overflow: hidden;text-overflow: ellipsis}
.ui-rvcc [data-risk="high"]{--k-bg: var(--ui-rvcc-high-bg);--k-edge: var(--ui-rvcc-high-edge);--k-fg: var(--ui-rvcc-high-fg)}
.ui-rvcc [data-risk="medium"]{--k-bg: var(--ui-rvcc-mid-bg);--k-edge: var(--ui-rvcc-mid-edge);--k-fg: var(--ui-rvcc-mid-fg)}
.ui-rvcc [data-risk="low"]{--k-bg: var(--ui-rvcc-low-bg);--k-edge: var(--ui-rvcc-low-edge);--k-fg: var(--ui-rvcc-low-fg)}
.ui-rvcc__skipped{flex: none;color: var(--ui-rvcc-faint)}
.ui-rvcc__item[data-decision] .ui-rvcc__row-main{opacity: 0.5;transition-delay: var(--d)}
.ui-rvcc__row-done{display: grid;flex: none;place-items: center;width: 16px;height: 16px;border-radius: 4px;background: var(--k-bg);color: var(--k-fg);animation: ui-rvcc-fade 160ms ease var(--d) backwards}
.ui-rvcc__row-done > svg{width: 12px;height: 12px}
:is(.ui-rvcc__row-done, .ui-rvcc__undo, .ui-rvcc__btn)[data-decision="approved"], .ui-rvcc__btn[data-tone="approved"]{--k-bg: var(--ui-rvcc-low-bg);--k-edge: var(--ui-rvcc-low-edge);--k-fg: var(--ui-rvcc-low-fg)}
:is(.ui-rvcc__row-done, .ui-rvcc__undo, .ui-rvcc__btn)[data-decision="rejected"], .ui-rvcc__btn[data-tone="rejected"]{--k-bg: var(--ui-rvcc-high-bg);--k-edge: var(--ui-rvcc-high-edge);--k-fg: var(--ui-rvcc-high-fg)}
.ui-rvcc__none{display: grid;place-items: center;height: 120px;font-size: 12px;color: var(--ui-rvcc-faint);list-style: none;animation: ui-rvcc-fade 300ms ease 300ms backwards}
.ui-rvcc__main{position: relative;display: flex;flex-direction: column;min-width: 0;min-height: 0}
.ui-rvcc__stage{position: relative;flex: 1;min-height: 0;overflow: hidden auto;overscroll-behavior: contain;scrollbar-width: thin;transition: height 420ms var(--ui-rvcc-ease)}
.ui-rvcc__detail{position: relative;display: grid;gap: 16px;padding: 22px 24px 24px;background: var(--ui-rvcc-card)}
.ui-rvcc__detail[data-enter="first"] > *{animation: ui-rvcc-in 420ms var(--ui-rvcc-ease) calc(120ms + var(--i, 0) * 40ms) backwards}
.ui-rvcc__detail[data-enter="decide"]{animation: ui-rvcc-in 320ms var(--ui-rvcc-ease) calc(var(--d) + 90ms) backwards}
.ui-rvcc__detail[data-enter="down"]{animation: ui-rvcc-in 280ms var(--ui-rvcc-ease) backwards}
.ui-rvcc__detail[data-enter="up"]{animation: ui-rvcc-in-up 280ms var(--ui-rvcc-ease) backwards}
.ui-rvcc__detail[data-enter="fade"]{animation: ui-rvcc-fade 240ms ease backwards}
.ui-rvcc__detail[data-ghost]{position: absolute;inset: 0 0 auto;z-index: 2;min-height: 100%;pointer-events: none;animation: ui-rvcc-away 240ms var(--ui-rvcc-ease) var(--d) forwards}
.ui-rvcc__who{display: flex;align-items: center;gap: 10px;min-width: 0}
.ui-rvcc__who .ui-rvcc__avatar{width: 32px;height: 32px;border-radius: 8px}
.ui-rvcc__who .ui-rvcc__avatar > svg{width: 16px;height: 16px}
.ui-rvcc__meta{display: grid;flex: 1;gap: 0;min-width: 0}
.ui-rvcc__name{display: flex;align-items: center;gap: 8px;min-width: 0}
.ui-rvcc__agent{min-width: 0;overflow: hidden;font-size: 13px;font-weight: 500;line-height: 20px;color: var(--ui-rvcc-strong);white-space: nowrap;text-overflow: ellipsis}
.ui-rvcc__model{overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-rvcc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-rvcc__risk{display: inline-flex;flex: none;align-items: center;height: 20px;padding: 0 7px;border-radius: 5px;background: var(--k-bg);font-size: 12px;font-weight: 500;line-height: 16px;color: var(--k-fg);white-space: nowrap}
.ui-rvcc__ask{display: grid;gap: 4px}
.ui-rvcc__title{font-size: 15px;font-weight: 500;line-height: 24px;color: var(--ui-rvcc-strong);text-wrap: balance}
.ui-rvcc__why{margin-top: -6px;font-size: 13px;line-height: 20px;color: var(--ui-rvcc-muted);text-wrap: pretty}
.ui-rvcc__why b{font-weight: 500;color: var(--ui-rvcc-text)}
.ui-rvcc__proposal{display: grid;gap: 16px;min-width: 0;padding-top: 2px}
.ui-rvcc__fields{display: flex;flex-wrap: wrap;gap: 12px 36px}
.ui-rvcc__fields > div{display: grid;gap: 1px;min-width: 0;max-width: 100%}
.ui-rvcc__fields dt{font-size: 12px;line-height: 16px;color: var(--ui-rvcc-muted)}
.ui-rvcc__fields dd{min-width: 0;overflow: hidden;font-size: 13px;font-weight: 500;line-height: 22px;color: var(--ui-rvcc-ink);white-space: nowrap;text-overflow: ellipsis;font-variant-numeric: tabular-nums}
.ui-rvcc__body{display: grid;gap: 6px;min-width: 0}
.ui-rvcc__body-label{font-size: 12px;line-height: 16px;color: var(--ui-rvcc-muted)}
.ui-rvcc__text{padding-left: 14px;box-shadow: inset 0.5px 0 0 var(--ui-rvcc-line-strong);font-size: 13px;line-height: 22px;color: var(--ui-rvcc-ink);white-space: pre-wrap;overflow-wrap: anywhere;text-wrap: pretty}
.ui-rvcc__code{overflow: hidden;border-radius: 10px;background: var(--ui-rvcc-card);box-shadow: var(--ui-rvcc-shadow)}
.ui-rvcc__file + .ui-rvcc__file{border-top: 0.5px solid var(--ui-rvcc-line)}
.ui-rvcc__file-head{display: flex;align-items: center;gap: 8px;min-width: 0;height: 36px;padding: 0 12px 0 15.6px;font-size: 13px;line-height: 20px}
.ui-rvcc__path{flex: 1;min-width: 0;overflow: hidden;color: var(--ui-rvcc-ink);white-space: nowrap;text-overflow: ellipsis}
.ui-rvcc__dir{color: var(--ui-rvcc-muted)}
:is(.ui-rvcc__count-add, .ui-rvcc__count-del){flex: none;font-size: 12px;font-variant-numeric: tabular-nums}
.ui-rvcc__count-add{color: var(--ui-rvcc-diff-add-fg)}
.ui-rvcc__count-del{color: var(--ui-rvcc-diff-del-fg)}
.ui-rvcc__diff{padding: 8px 0 2px;overflow-x: auto;border-top: 0.5px solid var(--ui-rvcc-line);font-family: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;font-size: 13px;font-weight: 400;line-height: 20px;letter-spacing: normal;white-space: pre;scrollbar-width: thin}
.ui-rvcc__line{display: flex;min-width: max-content;color: var(--ui-rvcc-code-ink)}
.ui-rvcc__line[data-diff="add"]{background: var(--ui-rvcc-diff-add)}
.ui-rvcc__line[data-diff="del"]{background: var(--ui-rvcc-diff-del)}
.ui-rvcc__ln{position: relative;flex: none;min-width: calc(2ch + 23.4px);padding: 0 7.8px 0 15.6px;color: var(--ui-rvcc-code-num);text-align: right;font-variant-numeric: tabular-nums;user-select: none}
.ui-rvcc__sign{position: absolute;left: 4px;font-size: 11px}
.ui-rvcc__line[data-diff="add"] .ui-rvcc__sign{color: var(--ui-rvcc-diff-add-fg)}
.ui-rvcc__line[data-diff="del"] .ui-rvcc__sign{color: var(--ui-rvcc-diff-del-fg)}
.ui-rvcc__src{padding: 0 7.8px}
.ui-rvcc__hunk{display: block;padding: 0 7.8px 0 calc(2ch + 31.2px);color: var(--ui-rvcc-code-num)}
.ui-rvcc [data-tok="kw"]{color: var(--ui-rvcc-tok-kw)}
.ui-rvcc [data-tok="str"]{color: var(--ui-rvcc-tok-str)}
.ui-rvcc [data-tok="fn"]{color: var(--ui-rvcc-tok-fn)}
.ui-rvcc [data-tok="type"]{color: var(--ui-rvcc-tok-type)}
.ui-rvcc [data-tok="com"]{color: var(--ui-rvcc-code-num)}
.ui-rvcc__line .ui-rvcc__flag{padding: 1px 1px;margin: 0}
.ui-rvcc__line .ui-rvcc__flag [data-tok]{color: inherit}
.ui-rvcc__steps{display: grid;gap: 12px;list-style: none}
.ui-rvcc__step{display: grid;grid-template-columns: 22px minmax(0, 1fr);column-gap: 12px}
.ui-rvcc__step-n{display: grid;place-items: center;width: 22px;height: 22px;border-radius: 50%;box-shadow: inset 0 0 0 0.5px var(--ui-rvcc-line-strong);font-size: 11.5px;font-weight: 500;color: var(--ui-rvcc-muted);font-variant-numeric: tabular-nums}
.ui-rvcc__step[data-flagged] .ui-rvcc__step-n{background: var(--ui-rvcc-flag-bg);box-shadow: inset 0 0 0 0.5px var(--ui-rvcc-flag-edge);color: var(--ui-rvcc-flag-ink)}
.ui-rvcc__step-main{display: flex;flex-wrap: wrap;align-items: baseline;gap: 2px 10px;min-width: 0;padding-top: 1px}
.ui-rvcc__step-title{font-size: 13px;line-height: 20px;color: var(--ui-rvcc-ink)}
.ui-rvcc__step-tool{display: inline-flex;align-items: center;gap: 5px;font-size: 12px;line-height: 20px;color: var(--ui-rvcc-muted);white-space: nowrap}
.ui-rvcc__step-detail{width: 100%;font-size: 12.5px;line-height: 19px;color: var(--ui-rvcc-muted)}
.ui-rvcc__flag{padding: 1px 2px;margin: 0 -1px;border-radius: 3px;background: var(--ui-rvcc-flag-bg);box-shadow: inset 0 -1px 0 var(--ui-rvcc-flag-edge);color: var(--ui-rvcc-flag-ink);cursor: help;-webkit-box-decoration-break: clone;box-decoration-break: clone;transition: background-color 160ms ease, box-shadow 160ms ease}
.ui-rvcc__flag:is(:hover, [data-on]){background: var(--ui-rvcc-flag-hot);box-shadow: inset 0 0 0 0.5px var(--ui-rvcc-flag-edge)}
.ui-rvcc__ins{padding: 1px 2px;margin: 0 -1px;border-radius: 3px;background: var(--ui-rvcc-ins-bg);color: var(--ui-rvcc-ins-ink);text-decoration: none;-webkit-box-decoration-break: clone;box-decoration-break: clone}
.ui-rvcc__editor{display: grid;margin: -6px -8px;border-radius: 8px;box-shadow: inset 0 0 0 1px var(--ui-rvcc-accent), 0 0 0 3px var(--ui-rvcc-ring-soft)}
.ui-rvcc__editor > *{grid-area: 1 / 1;padding: 6px 8px;font-size: 13px;line-height: 22px;white-space: pre-wrap;overflow-wrap: anywhere}
.ui-rvcc__body[data-format="code"] .ui-rvcc__editor > *{font-family: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, monospace;font-size: 12px;line-height: 20px;letter-spacing: 0}
.ui-rvcc__mirror{color: transparent}
.ui-rvcc__mirror .ui-rvcc__ins{padding: 0;margin: 0;color: transparent;box-shadow: 0 0 0 2px var(--ui-rvcc-ins-bg)}
.ui-rvcc__editor textarea{width: 100%;height: 100%;overflow: hidden;resize: none;color: var(--ui-rvcc-ink);caret-color: var(--ui-rvcc-accent);outline: none}
.ui-rvcc__editor textarea:focus-visible{outline: none}
.ui-rvcc__input{width: 100%;min-width: 120px;height: 24px;margin: 0 -6px;padding: 0 6px;border-radius: 5px;background: var(--ui-rvcc-wash);box-shadow: inset 0 0 0 1px var(--ui-rvcc-line);font-weight: 500;color: var(--ui-rvcc-ink);outline: none}
.ui-rvcc__input:focus{box-shadow: inset 0 0 0 1px var(--ui-rvcc-accent)}
.ui-rvcc__foot{display: flex;flex-wrap: wrap;align-items: center;justify-content: space-between;gap: 10px 16px}
.ui-rvcc__sources{display: flex;flex-wrap: wrap;gap: 4px 14px;min-width: 0;list-style: none}
.ui-rvcc__source{display: inline-flex;align-items: center;gap: 6px;font-size: 12px;line-height: 20px;color: var(--ui-rvcc-muted);white-space: nowrap;text-decoration: none;transition: color 160ms ease}
a.ui-rvcc__source:hover{color: var(--ui-rvcc-ink)}
.ui-rvcc__source-icon{display: grid;place-items: center;width: 14px;height: 14px;color: var(--ui-rvcc-muted)}
.ui-rvcc__source-icon > svg{width: 12px;height: 12px}
.ui-rvcc__empty{display: grid;place-content: center;justify-items: center;gap: 2px;min-height: 100%;padding: 48px 24px;text-align: center;animation: ui-rvcc-in 360ms var(--ui-rvcc-ease) 120ms backwards}
.ui-rvcc__empty[data-after]{animation-delay: calc(var(--d) + 120ms)}
.ui-rvcc__empty-mark{display: grid;place-items: center;width: 40px;height: 40px;margin-bottom: 10px;border-radius: 10px;background: var(--ui-rvcc-card);color: var(--ui-rvcc-low-fg);box-shadow: var(--ui-rvcc-shadow), 0 0 0 4px var(--ui-rvcc-low-bg)}
.ui-rvcc__empty b{font-size: 15px;font-weight: 500;line-height: 24px;color: var(--ui-rvcc-strong)}
.ui-rvcc__empty > span:last-child{max-width: 280px;font-size: 13px;line-height: 20px;color: var(--ui-rvcc-muted);text-wrap: balance}
.ui-rvcc__tip{position: absolute;top: 0;left: 0;z-index: 6;display: grid;gap: 2px;width: min(300px, calc(100% - 20px));padding: 10px 12px;border-radius: 10px;background: var(--ui-rvcc-card);box-shadow: var(--ui-rvcc-pop);pointer-events: none;transform-origin: var(--x, 50%) bottom;animation: ui-rvcc-tip 200ms var(--ui-rvcc-ease) both}
.ui-rvcc__tip[data-side="below"]{transform-origin: var(--x, 50%) top}
.ui-rvcc__tip-head{display: inline-flex;align-items: center;gap: 6px;font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-rvcc-mid-fg)}
.ui-rvcc__tip-head > svg{width: 12px;height: 12px}
.ui-rvcc__tip p{font-size: 13px;line-height: 20px;color: var(--ui-rvcc-ink);text-wrap: pretty}
.ui-rvcc__tip-source{justify-self: start;margin-top: 4px;padding: 0 6px;border-radius: 5px;background: var(--ui-rvcc-fill);font-size: 12px;line-height: 20px;color: var(--ui-rvcc-text)}
.ui-rvcc__actions{position: relative;display: flex;flex: none;align-items: center;gap: 12px;min-height: 52px;padding: 12px 16px;border-top: 0.5px solid var(--ui-rvcc-line);background: var(--ui-rvcc-card)}
.ui-rvcc__btns{display: flex;flex-wrap: wrap;align-items: center;gap: 8px;min-width: 0;animation: ui-rvcc-swap 220ms var(--ui-rvcc-ease) both}
.ui-rvcc__btn{display: inline-flex;align-items: center;gap: 6px;height: 28px;padding: 0 6px 0 6px;border-radius: 6px;background: var(--ui-rvcc-card);box-shadow: var(--ui-rvcc-shadow);font-size: 13px;font-weight: 500;color: var(--ui-rvcc-strong);white-space: nowrap;transition: transform 140ms ease, box-shadow 200ms ease, background-color 200ms ease, color 200ms ease, opacity 200ms ease}
.ui-rvcc__btn > svg{color: rgba(0, 0, 0, 0.447)}
.ui-rvcc__btn > span{margin-right: 2px}
.ui-rvcc__btn:hover:not(:disabled){box-shadow: var(--ui-rvcc-raised)}
.ui-rvcc__btn[data-primary]{background: var(--ui-rvcc-primary);box-shadow: 0 1px 2px rgba(0, 0, 0, 0.16);color: var(--ui-rvcc-primary-fg)}
.ui-rvcc__btn[data-primary] > svg{color: inherit}
.ui-rvcc__btn[data-primary] .ui-rvcc__kbd{background: rgba(255, 255, 255, 0.16);color: rgba(255, 255, 255, 0.72)}
.ui-rvcc__btn[data-primary]:hover:not(:disabled){background: #000000}
.ui-rvcc__btn:disabled{opacity: 0.45}
:is(.ui-rvcc__btn, .ui-rvcc__reason, .ui-rvcc__undo-btn)[data-pressed]{transform: scale(0.97)}
.ui-rvcc__btn[data-pressed]{background: var(--k-bg, var(--ui-rvcc-wash));box-shadow: inset 0 0 0 0.5px var(--k-edge, var(--ui-rvcc-line));color: var(--k-fg, var(--ui-rvcc-strong))}
.ui-rvcc__btn[data-pressed] > svg{color: inherit}
.ui-rvcc__why-label{margin-right: 2px;font-size: 13px;font-weight: 500;color: var(--ui-rvcc-strong)}
.ui-rvcc__reason{display: inline-flex;align-items: center;gap: 6px;height: 28px;padding: 0 10px 0 6px;border-radius: 6px;background: var(--ui-rvcc-card);box-shadow: var(--ui-rvcc-shadow);font-size: 13px;font-weight: 500;color: var(--ui-rvcc-strong);white-space: nowrap;transition: transform 140ms ease, box-shadow 160ms ease, background-color 160ms ease, color 160ms ease}
.ui-rvcc__reason:hover{box-shadow: inset 0 0 0 0.5px var(--ui-rvcc-high-edge), 0 1px 2px rgba(0, 0, 0, 0.05)}
.ui-rvcc__reason[data-pressed]{background: var(--ui-rvcc-high-bg);box-shadow: inset 0 0 0 0.5px var(--ui-rvcc-high-edge);color: var(--ui-rvcc-high-fg)}
.ui-rvcc__cancel{height: 28px;padding: 0 8px;border-radius: 6px;font-size: 12px;color: var(--ui-rvcc-muted)}
.ui-rvcc__cancel:hover{color: var(--ui-rvcc-ink)}
.ui-rvcc__undo{display: flex;flex: 0 1 auto;align-items: center;gap: 2px;min-width: 0;height: 28px;margin-left: auto;padding: 0 0 0 4px;border-radius: 6px;background: var(--ui-rvcc-card);animation: ui-rvcc-chip-in 360ms var(--ui-rvcc-ease) both, ui-rvcc-chip-out 300ms ease 5700ms forwards}
.ui-rvcc__undo-text{display: inline-flex;align-items: center;gap: 5px;min-width: 0;overflow: hidden;font-size: 12px;color: var(--ui-rvcc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-rvcc__undo-text > svg{width: 14px;height: 14px;color: var(--k-fg)}
.ui-rvcc__undo-btn{display: inline-flex;flex: none;align-items: center;gap: 5px;height: 24px;margin-left: 4px;padding: 0 4px 0 6px;border-radius: 5px;font-size: 12px;font-weight: 500;color: var(--ui-rvcc-strong);transition: background-color 140ms ease, transform 140ms ease}
.ui-rvcc__undo-btn:hover{background: var(--ui-rvcc-card);box-shadow: var(--ui-rvcc-shadow)}
.ui-rvcc__undo-btn > svg{color: rgba(0, 0, 0, 0.447)}
.ui-rvcc__detail{grid-template-columns: minmax(0, 1fr)}
.ui-rvcc__heading{flex: 0 1 auto;min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis}
.ui-rvcc__title, .ui-rvcc__why, .ui-rvcc__row-title{text-align: start}
.ui-rvcc__title, .ui-rvcc__why, .ui-rvcc__step-title, .ui-rvcc__tip p, .ui-rvcc__tip-source{overflow-wrap: anywhere}
.ui-rvcc__step-detail{overflow-wrap: anywhere;white-space: pre-line}
.ui-rvcc__sources > li{min-width: 0;max-width: 100%}
.ui-rvcc__source{max-width: 100%}
.ui-rvcc__source-label{min-width: 0;overflow: hidden;text-overflow: ellipsis}
.ui-rvcc__source-icon{flex: none}
.ui-rvcc__step-tool{min-width: 0;max-width: 100%}
@container ui-rvcc (max-width: 820px){.ui-rvcc__card{--ui-rvcc-queue: 268px}.ui-rvcc__detail{padding: 18px 20px 20px}}
@container ui-rvcc (max-width: 740px){.ui-rvcc__btn .ui-rvcc__kbd{display: none}.ui-rvcc__btn{padding-right: 10px}.ui-rvcc__filter-count{font-size: 11.5px;color: var(--ui-rvcc-faint);font-variant-numeric: tabular-nums}}
@container ui-rvcc (max-width: 639px){.ui-rvcc__head{padding: 10px 10px 10px 14px}.ui-rvcc__oldest{margin-left: auto;padding-right: 4px}.ui-rvcc__oldest::before{content: none}.ui-rvcc__progress{order: 5;width: 100%;padding-right: 4px}.ui-rvcc__progress .ui-rvcc__track{flex: 1}.ui-rvcc__filter-count{font-size: 11.5px;color: var(--ui-rvcc-faint);font-variant-numeric: tabular-nums}.ui-rvcc__undo{position: absolute;top: auto;right: 10px;bottom: 8px;z-index: 2;max-width: calc(100% - 20px)}.ui-rvcc__card{display: flex;flex-direction: column;height: auto}.ui-rvcc__queue{border-right: 0;border-bottom: 0.5px solid var(--ui-rvcc-line)}.ui-rvcc__list{flex: none;height: calc(3 * (var(--ui-rvcc-row) + 2px) + 16px)}.ui-rvcc__stage{flex: none;overflow: hidden}.ui-rvcc__detail{gap: 14px;padding: 16px 14px 18px}.ui-rvcc__actions{flex-wrap: wrap;padding: 10px 12px 12px}.ui-rvcc__btns{flex: 1;flex-wrap: nowrap}.ui-rvcc__btns > .ui-rvcc__btn{flex: 1;justify-content: center;padding: 0 8px}.ui-rvcc__btns[role="group"]{flex-wrap: wrap}.ui-rvcc__reason{flex: 1 1 40%;justify-content: center}.ui-rvcc__why-label{width: 100%}.ui-rvcc__empty{min-height: 220px;padding: 36px 20px}}
@container ui-rvcc (max-width: 420px){.ui-rvcc__btn > svg{display: none}.ui-rvcc__filter{gap: 4px}.ui-rvcc__undo-btn .ui-rvcc__kbd{display: none}.ui-rvcc__sources{width: 100%}}
@container ui-rvcc (max-width: 360px){.ui-rvcc__filter-count{font-size: 11.5px;color: var(--ui-rvcc-faint);font-variant-numeric: tabular-nums}}
@keyframes ui-rvcc-row-in{from{opacity: 0;transform: translateY(6px)}}
@keyframes ui-rvcc-open{from{height: 0;padding: 0;opacity: 0}}
@keyframes ui-rvcc-close{from{height: calc(var(--ui-rvcc-row) + 2px)}to{height: 0;padding: 0;opacity: 0}}
@keyframes ui-rvcc-arrive{0%, 40%{background: var(--ui-rvcc-new)}}
@keyframes ui-rvcc-fade{from{opacity: 0}}
@keyframes ui-rvcc-in{from{opacity: 0;transform: translateY(8px)}}
@keyframes ui-rvcc-in-up{from{opacity: 0;transform: translateY(-8px)}}
@keyframes ui-rvcc-away{to{opacity: 0;transform: translateY(-6px)}}
@keyframes ui-rvcc-tip{from{opacity: 0;transform: translateY(4px) scale(0.96)}}
@keyframes ui-rvcc-swap{from{opacity: 0;transform: translateY(6px)}}
@keyframes ui-rvcc-chip-in{from{opacity: 0;transform: translateX(8px)}}
@keyframes ui-rvcc-chip-out{to{opacity: 0;transform: translateX(6px)}}
@keyframes ui-rvcc-tick{from{opacity: 0;transform: translateY(-6px)}}
@keyframes ui-rvcc-sweep{to{background-position: calc(100% + 40px) 0}}
@keyframes ui-rvcc-glow{from{opacity: 0.25}to{opacity: 0.7}}
@media (pointer: coarse){.ui-rvcc .ui-rvcc__kbd{display: none}.ui-rvcc__btn{padding-right: 10px}}
@media (prefers-reduced-motion: reduce){.ui-rvcc *, .ui-rvcc *::before, .ui-rvcc *::after{animation: none !important;transition: none !important}}
:where([data-reduce="1"]) .ui-rvcc *, :where([data-reduce="1"]) .ui-rvcc *::before, :where([data-reduce="1"]) .ui-rvcc *::after{animation: none !important;transition: none !important}
:where(.dark, [data-theme="dark"]) .ui-rvcc{--ui-rvcc-card: #1c1c1f;--ui-rvcc-strong: #ffffff;--ui-rvcc-ink: rgba(255, 255, 255, 0.9);--ui-rvcc-text: rgba(255, 255, 255, 0.62);--ui-rvcc-muted: rgba(255, 255, 255, 0.45);--ui-rvcc-faint: rgba(255, 255, 255, 0.28);--ui-rvcc-line: rgba(255, 255, 255, 0.08);--ui-rvcc-queue-bg: rgba(255, 255, 255, 0.015);--ui-rvcc-line-strong: rgba(255, 255, 255, 0.16);--ui-rvcc-code-ink: rgba(255, 255, 255, 0.88);--ui-rvcc-code-num: rgba(255, 255, 255, 0.42);--ui-rvcc-diff-add: rgba(60, 220, 130, 0.07);--ui-rvcc-diff-del: rgba(255, 90, 70, 0.07);--ui-rvcc-diff-add-fg: #5fd38d;--ui-rvcc-diff-del-fg: #ff8a73;--ui-rvcc-tok-kw: color(display-p3 0.98 0.52 0.68);--ui-rvcc-tok-str: color(display-p3 0.56 0.82 0.54);--ui-rvcc-tok-type: color(display-p3 0.48 0.7 1);--ui-rvcc-tok-fn: color(display-p3 0.78 0.56 0.88);--ui-rvcc-ring-soft: rgba(91, 154, 255, 0.16);--ui-rvcc-hover: rgba(255, 255, 255, 0.03);--ui-rvcc-fill: rgba(255, 255, 255, 0.08);--ui-rvcc-wash: rgba(255, 255, 255, 0.03);--ui-rvcc-accent: #5b9aff;--ui-rvcc-new: rgba(91, 154, 255, 0.1);--ui-rvcc-primary: rgba(255, 255, 255, 0.92);--ui-rvcc-primary-fg: #111113;--ui-rvcc-bar-bg: rgba(91, 154, 255, 0.16);--ui-rvcc-bar-edge: rgba(91, 154, 255, 0.42);--ui-rvcc-bar-mark: rgba(112, 170, 255, 0.85);--ui-rvcc-track: rgba(255, 255, 255, 0.07);--ui-rvcc-high-bg: #ff35232b;--ui-rvcc-high-edge: rgba(255, 90, 70, 0.4);--ui-rvcc-high-fg: #ff977d;--ui-rvcc-mid-bg: #fb6a0025;--ui-rvcc-mid-edge: rgba(255, 150, 60, 0.42);--ui-rvcc-mid-fg: #ffa057;--ui-rvcc-low-bg: #00f04a1f;--ui-rvcc-low-edge: rgba(60, 220, 130, 0.36);--ui-rvcc-low-fg: #3dd68c;--ui-rvcc-flag-bg: rgba(255, 170, 40, 0.16);--ui-rvcc-flag-edge: rgba(255, 180, 70, 0.55);--ui-rvcc-flag-hot: rgba(255, 170, 40, 0.28);--ui-rvcc-flag-ink: #ffcf8a;--ui-rvcc-ins-bg: rgba(60, 220, 130, 0.18);--ui-rvcc-ins-ink: #7deaa9;--ui-rvcc-add-bg: rgba(60, 220, 130, 0.07);--ui-rvcc-del-bg: rgba(255, 90, 70, 0.08);--ui-rvcc-focus: rgba(91, 154, 255, 0.45);--ui-rvcc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-rvcc-raised: 0 0 0 0.5px rgba(255, 255, 255, 0.16), 0 1px 3px 0 rgba(0, 0, 0, 0.5);--ui-rvcc-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6)}
:where(.dark, [data-theme="dark"]) .ui-rvcc__row[aria-current]{background: rgba(255, 255, 255, 0.06)}
:where(.dark, [data-theme="dark"]) :is(.ui-rvcc__btn, .ui-rvcc__undo-btn, :where(.dark, [data-theme="dark"]) .ui-rvcc__btn[data-primary] > svg{color: inherit}
:where(.dark, [data-theme="dark"]) .ui-rvcc__btn[data-primary] .ui-rvcc__kbd{background: rgba(0, 0, 0, 0.1);color: rgba(0, 0, 0, 0.55)}
:where(.dark, [data-theme="dark"]) .ui-rvcc__btn[data-primary]:hover:not(:disabled){background: #ffffff}
:where(.dark, [data-theme="dark"]) .ui-rvcc__btn:is(:not([data-primary])), :where(.dark, [data-theme="dark"]) :is(.ui-rvcc__reason){background: #26262a}
`;

/* Demo: a scripted reviewer works through the queue; any click or key hands it over to you for 9s. */

const ClaudeIcon = () => <svg viewBox="0 0 1200 1200" aria-hidden="true"><path fill="#D97757" d="M 233.959793 800.214905 L 468.644287 668.536987 L 472.590637 657.100647 L 468.644287 650.738403 L 457.208069 650.738403 L 417.986633 648.322144 L 283.892639 644.69812 L 167.597321 639.865845 L 54.926208 633.825623 L 26.577238 627.785339 L 3.3e-05 592.751709 L 2.73832 575.27533 L 26.577238 559.248352 L 60.724873 562.228149 L 136.187973 567.382629 L 249.422867 575.194763 L 331.570496 580.026978 L 453.261841 592.671082 L 472.590637 592.671082 L 475.328857 584.859009 L 468.724915 580.026978 L 463.570557 575.194763 L 346.389313 495.785217 L 219.543671 411.865906 L 153.100723 363.543762 L 117.181267 339.060425 L 99.060455 316.107361 L 91.248367 266.01355 L 123.865784 230.093994 L 167.677887 233.073853 L 178.872513 236.053772 L 223.248367 270.201477 L 318.040283 343.570496 L 441.825592 434.738342 L 459.946411 449.798706 L 467.194672 444.64447 L 468.080597 441.020203 L 459.946411 427.409485 L 392.617493 305.718323 L 320.778564 181.932983 L 288.80542 130.630859 L 280.348999 99.865845 C 277.369171 87.221436 275.194641 76.590698 275.194641 63.624268 L 312.322174 13.20813 L 332.8591 6.604126 L 382.389313 13.20813 L 403.248352 31.328979 L 434.013519 101.71814 L 483.865753 212.537048 L 561.181274 363.221497 L 583.812134 407.919434 L 595.892639 449.315491 L 600.40271 461.959839 L 608.214783 461.959839 L 608.214783 454.711609 L 614.577271 369.825623 L 626.335632 265.61084 L 637.771851 131.516846 L 641.718201 93.745117 L 660.402832 48.483276 L 697.530334 24.000122 L 726.52356 37.852417 L 750.362549 72 L 747.060486 94.067139 L 732.886047 186.201416 L 705.100708 330.52356 L 686.979919 427.167847 L 697.530334 427.167847 L 709.61084 415.087341 L 758.496704 350.174561 L 840.644348 247.490051 L 876.885925 206.738342 L 919.167847 161.71814 L 946.308838 140.29541 L 997.61084 140.29541 L 1035.38269 196.429626 L 1018.469849 254.416199 L 965.637634 321.422852 L 921.825562 378.201538 L 859.006714 462.765259 L 819.785278 530.41626 L 823.409424 535.812073 L 832.75177 534.92627 L 974.657776 504.724915 L 1051.328979 490.872559 L 1142.818848 475.167786 L 1184.214844 494.496582 L 1188.724854 514.147644 L 1172.456421 554.335693 L 1074.604126 578.496765 L 959.838989 601.449829 L 788.939636 641.879272 L 786.845764 643.409485 L 789.261841 646.389343 L 866.255127 653.637634 L 899.194702 655.409424 L 979.812134 655.409424 L 1129.932861 666.604187 L 1169.154419 692.537109 L 1192.671265 724.268677 L 1188.724854 748.429688 L 1128.322144 779.194641 L 1046.818848 759.865845 L 856.590759 714.604126 L 791.355774 698.335754 L 782.335693 698.335754 L 782.335693 703.731567 L 836.69812 756.885986 L 936.322205 846.845581 L 1061.073975 962.81897 L 1067.436279 991.490112 L 1051.409424 1014.120911 L 1034.496704 1011.704712 L 924.885986 929.234924 L 882.604126 892.107544 L 786.845764 811.48999 L 780.483276 811.48999 L 780.483276 819.946289 L 802.550415 852.241699 L 919.087341 1027.409424 L 925.127625 1081.127686 L 916.671204 1098.604126 L 886.469849 1109.154419 L 853.288696 1103.114136 L 785.073914 1007.355835 L 714.684631 899.516785 L 657.906067 802.872498 L 650.979858 806.81897 L 617.476624 1167.704834 L 601.771851 1186.147705 L 565.530212 1200 L 535.328857 1177.046997 L 519.302124 1139.919556 L 535.328857 1066.550537 L 554.657776 970.792053 L 570.362488 894.68457 L 584.536926 800.134277 L 592.993347 768.724976 L 592.429626 766.630859 L 585.503479 767.516968 L 514.22821 865.369263 L 405.825531 1011.865906 L 320.053711 1103.677979 L 299.516815 1111.812256 L 263.919525 1093.369263 L 267.221497 1060.429688 L 287.114136 1031.114136 L 405.825531 880.107361 L 477.422913 786.52356 L 523.651062 732.483276 L 523.328918 724.671265 L 520.590698 724.671265 L 205.288605 929.395935 L 149.154434 936.644409 L 124.993355 914.01355 L 127.973183 876.885986 L 139.409409 864.80542 L 234.201385 799.570435 L 233.879227 799.8927 Z" /></svg>;
const OpenAIIcon = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-rvcc-strong, var(--ui-rvc-ink, #000))` }}><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" /></svg>;
const GeminiIcon = () => {
  const id = `gm` + useId().replace(/[^a-zA-Z0-9_-]/g, ``);
  return <svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id={id} x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse"><stop stopColor="#1C7DFF" /><stop offset="0.52" stopColor="#1C69FF" /><stop offset="1" stopColor="#B04DFF" /></linearGradient></defs><path fill={`url(#${id})`} d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81" /></svg>;
};
const NotionIcon = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-rvcc-strong, var(--ui-rvc-ink, #000))` }}><path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z" /></svg>;
const GitHubIcon = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-rvcc-strong, var(--ui-rvc-ink, #181717))` }}><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" /></svg>;
const SlackIcon = () => <svg viewBox="0 0 49.883 49.877" fill="none" aria-hidden="true"><g transform="translate(0 0)"><path d="M18.3549 10.4784C15.4713 10.4784 13.1157 8.12279 13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V10.4784H18.3549Z" fill="#36C5F0" /><path d="M18.3575 13.12C21.2411 13.12 23.5967 15.4756 23.5967 18.3592C23.5967 21.2428 21.2411 23.5984 18.3575 23.5984H5.2392C2.35561 23.5984 0 21.2428 0 18.3592C0 15.4756 2.35561 13.12 5.2392 13.12H18.3575Z" fill="#36C5F0" /></g><g transform="translate(26.28 0)"><path d="M13.1244 18.3592C13.1244 15.4756 15.48 13.12 18.3636 13.12C21.2472 13.12 23.6028 15.4756 23.6028 18.3592C23.6028 21.2428 21.2472 23.5984 18.3636 23.5984H13.1244V18.3592Z" fill="#2EB67D" /><path d="M10.4785 18.3575C10.4785 21.2411 8.12286 23.5967 5.23927 23.5967C2.35568 23.5967 7.4362e-05 21.2411 7.4362e-05 18.3575V5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0C8.12286 0 10.4785 2.35561 10.4785 5.2392V18.3575Z" fill="#2EB67D" /></g><g transform="translate(0 26.28)"><path d="M10.4784 5.2392C10.4784 8.12279 8.12279 10.4784 5.2392 10.4784C2.35561 10.4784 0 8.12279 0 5.2392C0 2.35561 2.35561 0 5.2392 0H10.4784V5.2392Z" fill="#E01E5A" /><path d="M13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V18.3575C23.5941 21.2411 21.2385 23.5967 18.3549 23.5967C15.4713 23.5967 13.1157 21.2411 13.1157 18.3575V5.2392Z" fill="#E01E5A" /></g><g transform="translate(26.28 26.28)"><path d="M5.23927 13.1157C8.12286 13.1157 10.4785 15.4713 10.4785 18.3549C10.4785 21.2385 8.12286 23.5941 5.23927 23.5941C2.35568 23.5941 7.4362e-05 21.2385 7.4362e-05 18.3549V13.1157H5.23927Z" fill="#ECB22E" /><path d="M5.23927 10.4784C2.35568 10.4784 7.4362e-05 8.12279 7.4362e-05 5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0H18.3576C21.2412 0 23.5968 2.35561 23.5968 5.2392C23.5968 8.12279 21.2412 10.4784 18.3576 10.4784H5.23927Z" fill="#ECB22E" /></g></svg>;
const HubSpotIcon = () => <svg viewBox="0 0 24 24" fill="#FF7A59" aria-hidden="true"><path d="M18.164 7.93V5.084a2.198 2.198 0 001.267-1.978v-.067A2.2 2.2 0 0017.238.845h-.067a2.2 2.2 0 00-2.193 2.193v.067a2.196 2.196 0 001.252 1.973l.013.006v2.852a6.22 6.22 0 00-2.969 1.31l.012-.01-7.828-6.095A2.497 2.497 0 104.3 4.656l-.012.006 7.697 5.991a6.176 6.176 0 00-1.038 3.446c0 1.343.425 2.588 1.147 3.607l-.013-.02-2.342 2.343a1.968 1.968 0 00-.58-.095h-.002a2.033 2.033 0 102.033 2.033 1.978 1.978 0 00-.1-.595l.005.014 2.317-2.317a6.247 6.247 0 104.782-11.134l-.036-.005zm-.964 9.378a3.206 3.206 0 113.215-3.207v.002a3.206 3.206 0 01-3.207 3.207z" /></svg>;
const StripeIcon = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#635BFF" /><path fill="#fff" transform="translate(5 5) scale(0.5833)" d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z" /></svg>;
const MINUTE = 6e4;
const CLAUSE = `Each party's total liability under this Agreement is limited to the fees paid in the 12 months before the claim, except for breaches of confidentiality, gross negligence and indemnity obligations.`;
const makeItems = (now: number): ReviewItem[] => [{ id: `retry`, title: `Merge #511 – retries for webhook delivery`, agent: `Coder`, model: `GPT-6 Sol`, icon: <OpenAIIcon />, type: `Code change`, risk: `high`, confidence: 0.41, createdAt: now - 28 * MINUTE, reasoning: `Deliveries time out under load – I added retries with backoff. Tests pass.`, files: [{ path: `src/webhooks/deliver.ts`, added: 3, removed: 2, start: 38, diff: [`   const endpoint = await getEndpoint(event.accountId);
-  `, { text: `if (!endpoint) return;`, note: `Removed the null check – paused accounts have no endpoint, so this now throws for them.`, source: `accounts.paused · 214 rows` }, `
+  // endpoint is always set for active accounts
   const body = JSON.stringify(event.payload);
-  for (let i = 0; i < 3; i++) {
+  for (let i = 0; `, { text: `i < 10`, note: `Retries went from 3 to 10 with backoff – the last wait is over 2 minutes, longer than the worker's 60s timeout.`, source: `queue/worker.ts` }, `; i++) {
     const res = await post(endpoint.url, body);
+    await sleep(250 * 2 ** i);`] }, { path: `src/webhooks/deliver.test.ts`, added: 14, removed: 0 }, { path: `src/queue/config.ts`, added: 1, removed: 1 }], sources: [{ label: `PR #511`, icon: <GitHubIcon /> }, { label: `CI run 1204`, icon: <GitHubIcon /> }] }, { id: `clause`, title: `Redline §7.2 Limitation of liability`, agent: `Legal agent`, model: `Opus 5.5`, icon: <ClaudeIcon />, type: `Contract clause`, risk: `high`, confidence: 0.58, createdAt: now - 18 * MINUTE, reasoning: `Northwind asked for unlimited liability. The playbook caps it at 12 months of fees, so I kept the cap and added the carve-outs they usually accept.`, body: [`Each party's total liability under this Agreement is limited to the fees paid in the `, { text: `12 months`, note: `The playbook says 12 months, but Northwind's last two contracts used 24.`, source: `Playbook · Liability` }, ` before the claim, except for breaches of confidentiality, `, { text: `gross negligence`, note: `Not one of our standard carve-outs – usually needs a sign-off from Legal.`, source: `Playbook · Carve-outs` }, ` and indemnity obligations.`], sources: [{ label: `Northwind MSA v3`, icon: <NotionIcon /> }, { label: `Legal playbook`, icon: <NotionIcon /> }, { label: `Deal · $240k`, icon: <HubSpotIcon /> }] }, { id: `migration`, title: `Split customers.name into first and last name`, agent: `Data agent`, model: `Opus 5.5`, icon: <ClaudeIcon />, type: `Migration`, risk: `medium`, confidence: 0.64, createdAt: now - 14 * MINUTE, reasoning: `Billing needs first names for invoices. 48,210 rows; the split takes about 40 seconds.`, files: [{ path: `migrations/0042_split_customer_name.sql`, added: 5, removed: 0, diff: [`@@ -0,0 +1,5 @@
+ALTER TABLE customers ADD COLUMN first_name text;
+ALTER TABLE customers ADD COLUMN last_name text;
+UPDATE customers SET first_name = split_part(name, ' ', 1),
+  last_name = split_part(name, ' ', 2);
+ALTER TABLE customers `, { text: `DROP COLUMN name`, note: `Drops the original in the same step – 312 names have three or more parts and would lose them, with no way back.`, source: `SELECT count(*) … 312 rows` }, `;`] }], sources: [{ label: `Ticket BILL-88`, icon: <NotionIcon /> }] }, { id: `rotate`, title: `Rotate the Stripe API keys`, agent: `Ops agent`, model: `Sonnet 5.5`, icon: <ClaudeIcon />, type: `Plan`, risk: `medium`, confidence: 0.72, createdAt: now - 11 * MINUTE, reasoning: `The current key is 13 months old; the security policy asks for a rotation every 12.`, steps: [{ title: `Create a new restricted key`, tool: `Stripe`, icon: <StripeIcon /> }, { title: `Store it in the vault as STRIPE_KEY_NEXT`, tool: `Vault` }, { title: `Deploy api and workers with the new key`, tool: `GitHub Actions`, icon: <GitHubIcon /> }, { title: [{ text: `Revoke the old key right away`, note: `Workers still finishing a deploy hold the old key for up to 15 minutes – revoking now fails their charges.`, source: `Deploy logs · last rotation` }], tool: `Stripe`, icon: <StripeIcon /> }, { title: `Post a summary in #ops`, tool: `Slack`, icon: <SlackIcon /> }], sources: [{ label: `Security policy`, icon: <NotionIcon /> }] }, { id: `refund`, title: `Refund order #4821 for Maya Chen`, agent: `Support agent`, model: `Sonnet 5.5`, icon: <ClaudeIcon />, type: `Refund`, risk: `medium`, confidence: 0.62, createdAt: now - 9 * MINUTE, reasoning: `Her blender arrived cracked – two photos in the ticket. Damaged items are covered within 30 days.`, fields: [{ label: `Amount`, value: [{ text: `$184.00`, note: `The order was $164.00 plus $20.00 express shipping. Shipping is only refunded when we caused the delay.`, source: `Refund policy §4` }] }, { label: `Order`, value: `#4821` }, { label: `Card`, value: `Visa •••• 4242` }], body: `Hi Maya, I'm so sorry your blender arrived cracked. I've refunded the full $184.00 to your Visa – no need to send it back.
– Ava, Support`, sources: [{ label: `Charge ch_3P8x…`, icon: <StripeIcon /> }, { label: `Ticket #10293` }] }, { id: `triage`, title: `Tag 14 tickets as Billing`, agent: `Ops agent`, model: `Haiku 5`, icon: <ClaudeIcon />, type: `Triage`, risk: `low`, confidence: 0.97, createdAt: now - 6 * MINUTE, reasoning: `All 14 mention an invoice, a charge or a refund in the first message.`, fields: [{ label: `Tickets`, value: `14` }, { label: `Tag`, value: `Billing` }] }, { id: `bump`, title: `Bump @stripe/stripe-js to 4.2.1`, agent: `Coder`, model: `GPT-6 Mini`, icon: <OpenAIIcon />, type: `Code change`, risk: `low`, confidence: 0.95, createdAt: now - 4 * MINUTE, files: [{ path: `package.json`, added: 1, removed: 1, start: 24, diff: `@@ -24,4 +24,4 @@
   "dependencies": {
-    "@stripe/stripe-js": "4.1.0",
+    "@stripe/stripe-js": "4.2.1",
     "react": "19.1.0",` }], sources: [{ label: `PR #509`, icon: <GitHubIcon /> }] }, { id: `notes`, title: `Post release notes to #announcements`, agent: `Marketing agent`, model: `GPT-6 Mini`, icon: <OpenAIIcon />, type: `Slack message`, risk: `low`, confidence: 0.91, createdAt: now - 2 * MINUTE, body: `v4.12 is live – per-seat coupons, a faster pricing page and 9 fixes. Full notes in the changelog.`, sources: [{ label: `#announcements`, icon: <SlackIcon /> }] }];
const makeInvoice = (now: number): ReviewItem => ({ id: `invoice`, title: `Pay INV-2207 from Acme Logistics`, agent: `Finance agent`, model: `Gemini 3.8 Pro`, icon: <GeminiIcon />, type: `Invoice`, risk: `high`, confidence: 0.55, createdAt: now, reasoning: `Amount and line items match PO-118. The bank details differ from the last six payments to Acme.`, fields: [{ label: `Amount`, value: `$12,480.00` }, { label: `Due`, value: `Oct 24` }, { label: `IBAN`, value: [{ text: `DE89 •••• 3000`, note: `New IBAN – changed by email two days ago. Confirm it by phone before paying.`, source: `Email from billing@acme-logistics.co` }] }], sources: [{ label: `INV-2207.pdf` }, { label: `PO-118` }, { label: `Vendor email` }] });
type Step = [number, (api: ReviewCenterHandle, add: (item: ReviewItem) => void) => void];
const SCRIPT: Step[] = [
  [0.9, (api) => api.peek(0)],
  [3.2, (api) => api.peek(1)],
  [4.4, (api) => api.peek(null)],
  [4.6, (api) => api.reject()],
  [5.3, (api) => api.reject("Too risky")],
  [6.3, (api) => api.peek(0)],
  [7.6, (api) => (api.peek(null), api.edit())],
  [7.9, (_api, add) => add(makeInvoice(Date.now()))],
  // The edit types itself: 12 months becomes 24 months.
  ...[CLAUSE.replace("12 months", "1 months"), CLAUSE.replace("12 months", " months"), CLAUSE.replace("12 months", "2 months"), CLAUSE.replace("12 months", "24 months")].map(
    (text, i): Step => [8.3 + i * 0.17, (api) => api.setDraft(text)],
  ),
  [9.6, (api) => api.save()],
  [10.8, (api) => api.peek(0)],
  [12, (api) => (api.peek(null), api.reject())],
  [12.7, (api) => api.reject("Not allowed")],
  [13.9, (api) => api.peek(0)],
  [15.3, (api) => (api.peek(null), api.skip())],
  [16.4, (api) => api.peek(0)],
  [17.8, (api) => (api.peek(null), api.approve())],
  [18.9, (api) => api.approve()],
  [19.8, (api) => api.approve()],
  [20.6, (api) => api.approve()],
  [21.4, (api) => api.approve()],
  [22.3, (api) => api.approve()],
];
const REASONS = ["Incorrect", "Too risky", "Not allowed", "Other"];
const LOOP_S = 26;
const RESUME_MS = 9e3;

function DemoBody() {
  const api = useRef<ReviewCenterHandle>(null);
  const [run, setRun] = useState(0);
  const [items, setItems] = useState(() => makeItems(Date.now()));
  const [paused, setPaused] = useState(false);
  const resume = useRef(0);
  useEffect(() => {
    if (paused) return;
    const add = (item: ReviewItem) => setItems((list) => (list.some((x) => x.id === item.id) ? list : [...list, item]));
    const timers = SCRIPT.map(([at, step]) => window.setTimeout(() => api.current && step(api.current, add), at * 1e3));
    timers.push(
      window.setTimeout(() => {
        setItems(makeItems(Date.now()));
        setRun((r) => r + 1);
      }, LOOP_S * 1e3),
    );
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [run, paused]);
  useEffect(() => () => window.clearTimeout(resume.current), []);
  const interrupt = () => {
    setPaused(true);
    window.clearTimeout(resume.current);
    resume.current = window.setTimeout(() => {
      setItems(makeItems(Date.now()));
      setRun((r) => r + 1);
      setPaused(false);
    }, RESUME_MS);
  };
  return (
    <div
      className="rvc-demo"
      style={{ gridTemplateColumns: "minmax(0, 900px)", justifyContent: "center", width: "100%", display: "grid" }}
      onPointerDownCapture={interrupt}
      onKeyDownCapture={interrupt}
    >
      <ReviewCenter key={run} ref={api} items={items} reviewed={24} reasons={REASONS} onUndo={() => undefined} />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .rvc-demo{align-self:center;padding-inline:24px}@media (width<=760px){.stage .rvc-demo{margin-top:84px;padding-inline:0}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-review-center" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
