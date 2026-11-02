// Agent Queue, template 1: affectUI's Agent Queue (clean style), ported one to one.
// A live job queue: jobs wait as chips and squares, move into worker slots as growing bars, and fly into Done or
// Failed. Rate limits pause the workers in amber, a depth chart shows the backlog over time with a backpressure line.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useReducedMotion } from "../_shared";

export type QueueJobKind = "llm" | "tool" | "agent" | "human";
export type QueueJobStatus = "queued" | "running" | "done" | "failed";
export type QueueJob = {
  id: string;
  name: string;
  kind: QueueJobKind;
  status: QueueJobStatus;
  enqueuedAt: number;
  priority?: "high" | "normal" | "low";
  startedAt?: number;
  endedAt?: number;
  worker?: string;
  progress?: number;
  estimate?: number;
  attempt?: number;
  maxAttempts?: number;
  detail?: string;
  icon?: ReactNode;
  error?: string;
};
export type QueueWorker = { id: string; name: string; detail?: string; icon?: ReactNode };
export type QueueRateLimit = { from: number; until: number; label?: string };

export type AgentQueueProps = {
  jobs: QueueJob[];
  workers: QueueWorker[];
  now?: number;
  rateLimits?: QueueRateLimit[];
  paused?: boolean;
  onPausedChange?: (paused: boolean) => void;
  onConcurrencyChange?: (workers: number) => void;
  minConcurrency?: number;
  maxConcurrency?: number;
  backpressure?: number;
  window?: number;
  totals?: { done?: number; failed?: number };
  openId?: string | null;
  defaultOpenId?: string | null;
  onOpenChange?: (id: string | null, job?: QueueJob) => void;
  onPromote?: (job: QueueJob) => void;
  onCancel?: (job: QueueJob) => void;
  title?: string;
  name?: string;
  className?: string;
};

type Box = { x: number; y: number; w: number; h: number };
type Shape = "chip" | "square" | "bar" | "gone";
type Placed = { job: QueueJob; shape: Shape; box: Box; index?: number; flash: boolean; p?: number };
type Seen = { status: QueueJobStatus; attempt: number; first: number; fresh: boolean; worker?: string };
type Tween = { el: HTMLSpanElement | null; shown: number; target: number; fmt: (n: number) => string };

const KIND_LABEL: Record<QueueJobKind, string> = { llm: "LLM call", tool: "Tool call", agent: "Sub-agent", human: "Human review" };
const STATUS_LABEL: Record<QueueJobStatus, string> = { queued: "Waiting", running: "Running", done: "Done", failed: "Failed" };
const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };
const MOVE_MS = 560; // a job gliding to its next place
const GONE_MS = 1100; // a finished job stays in its bin this long
const FLASH_MS = 1500; // a retried job keeps its flash
const JUMP_MS = 520; // a new high-priority job sits at the back this long before it overtakes
const DONE_HOLD = 200; // a finished bar stays in its slot before it flies to Done
const FAIL_HOLD = 520; // a failed or retried bar stays (and shakes) in its slot
const MINUTE = 60000;
const NICE = [4, 6, 8, 10, 12, 16, 20, 24, 30, 40, 50, 60, 80, 100, 120, 160, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000];

const formatDuration = (ms: number) => {
  const t = Math.max(0, ms);
  if (t < 10000) return `${(t / 1000).toFixed(1)}s`;
  const s = Math.round(t / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ${String(m % 60).padStart(2, "0")}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
};
const formatInt = (n: number) => Math.round(n).toLocaleString("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const formatCount = (n: number) => (Math.round(n) < 100000 ? formatInt(n) : compact.format(Math.round(n)));
const percentile = (values: number[], q: number) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
};
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const initials = (name: string) => {
  const letters = name.trim().split(/\s+/).filter((w) => /^[\p{L}\p{N}]/u.test(w)).slice(0, 2).map((w) => Array.from(w)[0]);
  return (letters.length ? letters.join("") : Array.from(name.trim())[0] ?? "").toUpperCase();
};
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Monotone cubic path through the points: the depth line never overshoots between samples. */
const smoothPath = (pts: [number, number][]) => {
  const n = pts.length;
  if (n < 2) return "";
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) (dx[i] = pts[i + 1][0] - pts[i][0] || 1e-6), (slope[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]);
  const tangent = [slope[0]];
  for (let i = 1; i < n - 1; i++)
    tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / slope[i - 1] + (dx[i] + 2 * dx[i - 1]) / slope[i]);
  tangent[n - 1] = slope[n - 2];
  let d = `M${round2(pts[0][0])},${round2(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${round2(pts[i][0] + h)},${round2(pts[i][1] + tangent[i] * h)} ${round2(pts[i + 1][0] - h)},${round2(pts[i + 1][1] - tangent[i + 1] * h)} ${round2(pts[i + 1][0])},${round2(pts[i + 1][1])}`;
  }
  return d;
};

const SQUARE = 12;
const SQUARE_STEP = 16;
const CHIP_H = 28;
const SLOT_H = 40;
const SLOT_GAP = 6;
const GRID_PAD = 10;
const GUTTER = 26;

/** The square grid inside the well. */
const gridIn = (well: Box, rows: number) => {
  const cols = Math.max(2, Math.floor((well.w - 20 + SQUARE_STEP - SQUARE) / SQUARE_STEP));
  const h = rows * SQUARE_STEP - 4;
  return { x: well.x + GRID_PAD, y: well.y + (well.h - h) / 2, cols, rows, step: (well.w - 20 - SQUARE) / (cols - 1) };
};

/** Every box of the flow for a width: left to right when wide, stacked under 600px. */
const layout = (width: number, workerCount: number) => {
  const narrow = width < 600;
  const n = Math.max(1, workerCount);
  const slotsH = n * SLOT_H + (n - 1) * SLOT_GAP;
  if (!narrow) {
    const queueW = clamp(Math.round(width * 0.26), 188, 236);
    const bodyH = Math.max(slotsH, 178);
    const workersX = 16 + queueW + 24;
    const workersW = width - 32 - queueW - 92 - 48;
    const binX = width - 16 - 92;
    const chips = [0, 1, 2].map((i) => ({ x: 16, y: 40 + i * 32, w: queueW, h: CHIP_H }));
    const rows = Math.max(1, Math.floor((40 + bodyH - 138 - 20 + SQUARE_STEP - SQUARE) / SQUARE_STEP));
    const well = { x: 16, y: 138, w: queueW, h: 40 + bodyH - 138 };
    const railX = clamp(Math.round(workersW * 0.4), 112, 164);
    const binH = (bodyH - 8) / 2;
    return {
      narrow,
      height: 40 + bodyH + 18,
      pad: 16,
      heads: { queue: { x: 16, y: 14, w: queueW, h: 16 }, workers: { x: workersX, y: 14, w: workersW, h: 16 } },
      chips,
      well,
      grid: gridIn(well, rows),
      slots: Array.from({ length: workerCount }, (_, i) => ({ x: workersX, y: 40 + i * 46, w: workersW, h: SLOT_H })),
      rail: { x: railX, y: 6, w: workersW - railX - 6, h: CHIP_H },
      done: { x: binX, y: 40, w: 92, h: binH },
      failed: { x: binX, y: 40 + binH + 8, w: 92, h: binH },
    };
  }
  const w = width - 24;
  let y = 12;
  const queueHead = { x: 12, y, w, h: 16 };
  y += 24;
  const chips = [0, 1].map((i) => ({ x: 12, y: y + i * 32, w, h: CHIP_H }));
  const wellY = y + 64 + 2;
  const well = { x: 12, y: wellY, w, h: 48 };
  y = wellY + well.h;
  y += 18;
  const workersHead = { x: 12, y, w, h: 16 };
  y += 24;
  const slotsY = y;
  y += slotsH;
  y += 12;
  const binW = (w - 8) / 2;
  return {
    narrow,
    height: y + 40 + 12,
    pad: 12,
    heads: { queue: queueHead, workers: workersHead },
    chips,
    well,
    grid: gridIn(well, 2),
    slots: Array.from({ length: workerCount }, (_, i) => ({ x: 12, y: slotsY + i * 46, w, h: SLOT_H })),
    rail: { x: 40, y: 6, w: w - 40 - 6, h: CHIP_H },
    done: { x: 12, y, w: binW, h: 40 },
    failed: { x: 12 + binW + 8, y, w: binW, h: 40 },
  };
};

const Icon = ({ size = 14, children }: { size?: number; children: ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    {children}
  </svg>
);
const QueueMark = () => <Icon size={16}><path d="M18 18H6C5.05719 18 4.58579 18 4.29289 17.7071C4 17.4142 4 16.9428 4 16C4 15.0572 4 14.5858 4.29289 14.2929C4.58579 14 5.05719 14 6 14H18C18.9428 14 19.4142 14 19.7071 14.2929C20 14.5858 20 15.0572 20 16C20 16.9428 20 17.4142 19.7071 17.7071C19.4142 18 18.9428 18 18 18Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /><path d="M4 10H20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /><path d="M4 6H20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></Icon>;
const PauseIcon = () => <Icon><path d="M4 7C4 5.58579 4 4.87868 4.43934 4.43934C4.87868 4 5.58579 4 7 4C8.41421 4 9.12132 4 9.56066 4.43934C10 4.87868 10 5.58579 10 7V17C10 18.4142 10 19.1213 9.56066 19.5607C9.12132 20 8.41421 20 7 20C5.58579 20 4.87868 20 4.43934 19.5607C4 19.1213 4 18.4142 4 17V7Z" stroke="currentColor" strokeWidth="1.8" /><path d="M14 7C14 5.58579 14 4.87868 14.4393 4.43934C14.8787 4 15.5858 4 17 4C18.4142 4 19.1213 4 19.5607 4.43934C20 4.87868 20 5.58579 20 7V17C20 18.4142 20 19.1213 19.5607 19.5607C19.1213 20 18.4142 20 17 20C15.5858 20 14.8787 20 14.4393 19.5607C14 19.1213 14 18.4142 14 17V7Z" stroke="currentColor" strokeWidth="1.8" /></Icon>;
const PlayIcon = () => <Icon><path d="M18.8906 12.846C18.5371 14.189 16.8667 15.138 13.5257 17.0361C10.296 18.8709 8.6812 19.7884 7.37983 19.4196C6.8418 19.2671 6.35159 18.9776 5.95624 18.5787C5 17.6139 5 15.7426 5 12C5 8.2574 5 6.3861 5.95624 5.42132C6.35159 5.02245 6.8418 4.73288 7.37983 4.58042C8.6812 4.21165 10.296 5.12907 13.5257 6.96393C16.8667 8.86197 18.5371 9.811 18.8906 11.154C19.0365 11.7084 19.0365 12.2916 18.8906 12.846Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.8" /></Icon>;
const PlusIcon = () => <Icon><path d="M12 4V20M20 12H4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></Icon>;
const MinusIcon = () => <Icon><path d="M20 12L4 12" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></Icon>;
const CheckIcon = () => <Icon size={12}><path d="M5 14L8.5 17.5L19 6.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" /></Icon>;
const CrossIcon = ({ size = 12, w = 2.4 }: { size?: number; w?: number }) => <Icon size={size}><path d="M18 6L6.00081 17.9992M17.9992 18L6 6.00085" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={w} /></Icon>;
const WarnIcon = () => <Icon size={12}><path d="M13.9248 21H10.0752C5.44476 21 3.12955 21 2.27636 19.4939C1.42317 17.9879 2.60736 15.9914 4.97574 11.9985L6.90057 8.75333C9.17559 4.91778 10.3131 3 12 3C13.6869 3 14.8244 4.91777 17.0994 8.75332L19.0243 11.9985C21.3926 15.9914 22.5768 17.9879 21.7236 19.4939C20.8704 21 18.5552 21 13.9248 21Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" /><path d="M12 9V13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" /><path d="M12 16.8V17" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.6" /></Icon>;
const RetryIcon = () => <Icon size={10}><path d="M20.4879 15C19.2524 18.4956 15.9187 21 12 21C7.02943 21 3 16.9706 3 12C3 7.02943 7.02943 3 12 3C15.7292 3 18.9286 5.26806 20.2941 8.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.6" /><path d="M15 9H18C19.4142 9 20.1213 9 20.5607 8.56066C21 8.12132 21 7.41421 21 6V3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.6" /></Icon>;
const UpIcon = () => <Icon size={10}><path d="M12 5.5V19" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.8" /><path d="M18 11C18 11 13.5811 5.00001 12 5C10.4188 4.99999 6 11 6 11" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.8" /></Icon>;
const KindIcon = ({ kind }: { kind: QueueJobKind }) =>
  kind === "llm" ? <Icon size={12}><path d="M15 2L15.5387 4.39157C15.9957 6.42015 17.5798 8.00431 19.6084 8.46127L22 9L19.6084 9.53873C17.5798 9.99569 15.9957 11.5798 15.5387 13.6084L15 16L14.4613 13.6084C14.0043 11.5798 12.4202 9.99569 10.3916 9.53873L8 9L10.3916 8.46127C12.4201 8.00431 14.0043 6.42015 14.4613 4.39158L15 2Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="2" /><path d="M7 12L7.38481 13.7083C7.71121 15.1572 8.84275 16.2888 10.2917 16.6152L12 17L10.2917 17.3848C8.84275 17.7112 7.71121 18.8427 7.38481 20.2917L7 22L6.61519 20.2917C6.28879 18.8427 5.15725 17.7112 3.70827 17.3848L2 17L3.70827 16.6152C5.15725 16.2888 6.28879 15.1573 6.61519 13.7083L7 12Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="2" /></Icon> : kind === "tool" ? <Icon size={12}><path d="M20.3584 13.3567C19.1689 14.546 16.9308 14.4998 13.4992 14.4998C11.2914 14.4998 9.50138 12.7071 9.50024 10.4993C9.50024 7.07001 9.454 4.83065 10.6435 3.64138C11.8329 2.45212 12.3583 2.50027 17.6274 2.50027C18.1366 2.49809 18.3929 3.11389 18.0329 3.47394L15.3199 6.18714C14.6313 6.87582 14.6294 7.99233 15.3181 8.68092C16.0068 9.36952 17.1234 9.36959 17.8122 8.68109L20.5259 5.96855C20.886 5.60859 21.5019 5.86483 21.4997 6.37395C21.4997 11.6422 21.5479 12.1675 20.3584 13.3567Z" stroke="currentColor" strokeWidth="2" /><path d="M13.5 14.5L7.32842 20.6716C6.22386 21.7761 4.433 21.7761 3.32843 20.6716C2.22386 19.567 2.22386 17.7761 3.32843 16.6716L9.5 10.5" stroke="currentColor" strokeLinecap="round" strokeWidth="2" /></Icon> : kind === "agent" ? <Icon size={12}><path d="M13 7H11C8.19108 7 6.78661 7 5.77772 7.67412C5.34096 7.96596 4.96596 8.34096 4.67412 8.77772C4 9.78661 4 11.1911 4 14C4 16.8089 4 18.2134 4.67412 19.2223C4.96596 19.659 5.34096 20.034 5.77772 20.3259C6.78661 21 8.19108 21 11 21H13C15.8089 21 17.2134 21 18.2223 20.3259C18.659 20.034 19.034 19.659 19.3259 19.2223C20 18.2134 20 16.8089 20 14C20 11.1911 20 9.78661 19.3259 8.77772C19.034 8.34096 18.659 7.96596 18.2223 7.67412C17.2134 7 15.8089 7 13 7Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" /><path d="M15 11V13M9 11V13M10 17H14" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" /><path d="M12 7C12 5.11438 12 4.17157 11.4142 3.58579C10.8284 3 9.88562 3 8 3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" /></Icon> : <Icon size={12}><path d="M20 21.0001C19.713 17.269 16.7289 14.3151 12.995 14.0662L12 13.9999C11.6446 14.0096 11.3134 14.0225 11.0008 14.0378C7.3 14.2192 4.28417 17.3057 4 21.0001" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" /><circle cx="12" cy="6.99988" r="4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" /></Icon>;

export function AgentQueue({
  jobs,
  workers,
  now,
  rateLimits = [],
  paused = false,
  onPausedChange,
  onConcurrencyChange,
  minConcurrency = 1,
  maxConcurrency = 8,
  backpressure,
  window: span = 2 * MINUTE,
  totals,
  openId,
  defaultOpenId = null,
  onOpenChange,
  onPromote,
  onCancel,
  title = "Queue",
  name,
  className,
}: AgentQueueProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const jobEls = useRef(new Map<string, HTMLButtonElement>());
  const gradientId = "ui-agqc-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const reduced = useReducedMotion();
  const [measured, setMeasured] = useState(0);
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    setMeasured(card.clientWidth);
    const ro = new ResizeObserver(() => setMeasured(card.clientWidth));
    ro.observe(card);
    return () => ro.disconnect();
  }, []);
  const width = measured || 812;
  const [clock, setClock] = useState(() => Date.now());
  const t = now ?? clock;
  const limit = rateLimits.find((l) => l.from <= t && t < l.until);
  const limited = !!limit;
  const waiting = jobs.filter((j) => j.status === "queued");
  const running = jobs.filter((j) => j.status === "running");
  const needClock = now === undefined && (waiting.length > 0 || running.length > 0 || limited);
  const memo = useRef({
    seen: new Map<string, Seen>(),
    gone: new Map<string, number>(),
    flash: new Map<string, number>(),
    limited: false,
    over: false,
    msg: "",
    msgAt: 0,
    mounted: false,
  });
  const tick = typeof performance !== "undefined" ? performance.now() : 0;

  // Diff the jobs against the last render: what finished, what came back for a retry, what to announce.
  {
    const m = memo.current;
    const say = (text: string) => {
      m.msg = text;
      m.msgAt = tick;
    };
    for (const job of jobs) {
      const attempt = job.attempt ?? 1;
      const seen = m.seen.get(job.id);
      if (!seen) {
        m.seen.set(job.id, { status: job.status, attempt, first: tick, fresh: m.mounted, worker: job.worker });
        continue;
      }
      if (job.status === "running" && job.worker) seen.worker = job.worker;
      if (seen.status === job.status && seen.attempt === attempt) continue;
      const wasActive = seen.status === "running" || seen.status === "queued";
      if ((job.status === "done" || job.status === "failed") && wasActive) m.gone.set(job.id, tick);
      if (job.status === "failed" && wasActive) say(`${job.name} failed${job.error ? `: ${job.error}` : ""}`);
      if (job.status === "queued" && seen.status === "running") {
        m.flash.set(job.id, tick);
        if (attempt > seen.attempt) say(`${job.name} failed – retrying, attempt ${attempt}${job.maxAttempts ? ` of ${job.maxAttempts}` : ""}`);
      }
      seen.status = job.status;
      seen.attempt = attempt;
    }
    if (limited !== m.limited) {
      if (m.mounted) say(limited ? `Rate limited – workers paused for ${Math.ceil((limit!.until - t) / 1000)} seconds` : "Rate limit lifted – workers resumed");
      m.limited = limited;
    }
    const over = backpressure !== undefined && waiting.length > backpressure;
    if (over !== m.over) {
      if (over && m.mounted) say(`${formatInt(waiting.length)} jobs waiting – above the backpressure line of ${backpressure}`);
      m.over = over;
    }
    for (const [id, at] of m.gone) if (tick - at > GONE_MS) m.gone.delete(id);
    for (const [id, at] of m.flash) if (tick - at > FLASH_MS) m.flash.delete(id);
    if (m.seen.size > jobs.length + 64) {
      const ids = new Set(jobs.map((j) => j.id));
      for (const id of m.seen.keys()) if (!ids.has(id)) m.seen.delete(id);
    }
  }
  const [announced, setAnnounced] = useState("");
  useEffect(() => {
    memo.current.mounted = true;
    if (memo.current.msg && memo.current.msg !== announced) setAnnounced(memo.current.msg);
  });

  const L = layout(width, workers.length);
  const rank = (job: QueueJob) => {
    const r = PRIORITY_RANK[job.priority ?? "normal"];
    const seen = memo.current.seen.get(job.id);
    return r === 0 && seen?.fresh && tick - seen.first < JUMP_MS ? 1 : r;
  };
  const line = [...waiting].sort((a, b) => rank(a) - rank(b) || a.enqueuedAt - b.enqueuedAt || (a.id < b.id ? -1 : 1));
  const chipCount = L.chips.length;
  const cells = L.grid.cols * L.grid.rows;
  const overflow = line.length > chipCount + cells;
  const squares = overflow ? cells - 3 : cells;
  const hidden = Math.max(0, line.length - chipCount - squares);
  const slotOf = new Map(workers.map((w, i) => [w.id, i]));
  const placed: Placed[] = [];
  const onRail = (slot: Box) => ({ x: slot.x + L.rail.x, y: slot.y + L.rail.y, w: L.rail.w, h: L.rail.h });
  // The slot a job just left, while it should still show there.
  const lingerSlot = (job: QueueJob, since: number | undefined, ms: number) => {
    if (since === undefined || tick - since >= ms) return;
    const worker = memo.current.seen.get(job.id)?.worker ?? job.worker;
    const i = worker === undefined ? undefined : slotOf.get(worker);
    return i === undefined ? undefined : L.slots[i];
  };
  let place = 0;
  line.forEach((job) => {
    const flash = memo.current.flash.has(job.id);
    const slot = lingerSlot(job, memo.current.flash.get(job.id), FAIL_HOLD);
    if (slot) {
      placed.push({ job, shape: "bar", box: onRail(slot), flash: true, p: 1 });
      return;
    }
    const i = place++;
    if (i < chipCount) placed.push({ job, shape: "chip", box: L.chips[i], index: i, flash });
    else if (i < chipCount + squares) {
      const n = i - chipCount;
      placed.push({
        job,
        shape: "square",
        box: { x: L.grid.x + (n % L.grid.cols) * L.grid.step, y: L.grid.y + Math.floor(n / L.grid.cols) * SQUARE_STEP, w: SQUARE, h: SQUARE },
        index: i,
        flash,
      });
    }
  });
  for (const job of running) {
    const i = job.worker === undefined ? undefined : slotOf.get(job.worker);
    if (i !== undefined) placed.push({ job, shape: "bar", box: onRail(L.slots[i]), flash: false });
  }
  for (const job of jobs) {
    if (!memo.current.gone.has(job.id) || (job.status !== "done" && job.status !== "failed")) continue;
    const slot = lingerSlot(job, memo.current.gone.get(job.id), job.status === "done" ? DONE_HOLD : FAIL_HOLD);
    if (slot) {
      placed.push({ job, shape: "bar", box: onRail(slot), flash: false, p: 1 });
      continue;
    }
    const bin = job.status === "done" ? L.done : L.failed;
    placed.push({ job, shape: "gone", box: { x: bin.x + 17, y: bin.y + (L.narrow ? 15 : 17), w: 10, h: 10 }, flash: false });
  }
  // A stable DOM order, so every job keeps its element and glides.
  placed.sort((a, b) => (a.job.id < b.job.id ? -1 : 1));

  const doneCount = totals?.done ?? jobs.filter((j) => j.status === "done").length;
  const failedCount = totals?.failed ?? jobs.filter((j) => j.status === "failed").length;
  const perMinute = jobs.filter((j) => j.status === "done" && j.endedAt !== undefined && j.endedAt > t - MINUTE && j.endedAt <= t).length;
  const waitP95 = percentile(
    [
      ...jobs.filter((j) => j.startedAt !== undefined && j.status !== "queued" && j.startedAt > t - MINUTE).map((j) => j.startedAt! - j.enqueuedAt),
      ...waiting.map((j) => t - j.enqueuedAt),
    ],
    0.95,
  );
  const overLine = backpressure !== undefined && waiting.length > backpressure;
  const state = limited ? "limited" : paused ? "paused" : waiting.length || running.length ? "live" : "idle";

  // Queue depth over the window, sampled 96 times from when jobs entered and left the queue.
  const from = t - span;
  const stepMs = span / 96;
  const { starts, ends } = useMemo(() => {
    const starts: number[] = [];
    const ends: number[] = [];
    for (const job of jobs) {
      const left = job.status === "queued" ? Infinity : job.startedAt ?? job.endedAt ?? Infinity;
      starts.push(job.enqueuedAt);
      ends.push(Math.max(job.enqueuedAt, left));
    }
    starts.sort((a, b) => a - b);
    ends.sort((a, b) => a - b);
    return { starts, ends };
  }, [jobs]);
  let si = 0;
  let ei = 0;
  const depthAt = (time: number) => {
    while (si < starts.length && starts[si] <= time) si++;
    while (ei < ends.length && ends[ei] <= time) ei++;
    return si - ei;
  };
  const samples: [number, number][] = [[from, depthAt(from)]];
  for (let x = Math.ceil(from / stepMs) * stepMs; x < t - stepMs * 0.25; x += stepMs) samples.push([x, depthAt(x)]);
  samples.push([t, waiting.length]);
  const peak = Math.max(0, ...samples.map((s) => s[1]));
  const want = Math.max(peak * 1.15, (backpressure ?? 0) * 1.2, 4);
  const ymax = NICE.find((n) => n >= want) ?? Math.ceil(want / 500) * 500;
  const gutter = Math.max(GUTTER, 10 + formatInt(ymax).length * 7);
  const plotW = Math.max(40, width - 2 * L.pad - gutter);
  const plotH = L.narrow ? 88 : 112;
  const xAt = (time: number) => ((time - from) / span) * plotW;
  const linePath = smoothPath(samples.map(([x, y]) => [xAt(x), y]));
  const areaPath = linePath ? `${linePath}L${round2(plotW)},0L0,0Z` : "";
  const average = samples.reduce((sum, s) => sum + s[1], 0) / samples.length;
  const bands = rateLimits.filter((l) => l.until > from && l.from < t).map((l) => ({ l, x1: xAt(Math.max(l.from, from)), x2: xAt(Math.min(l.until, t)) }));
  const minutes = span / MINUTE;
  const spanLabel =
    minutes >= 2880 ? `${+(minutes / 1440).toFixed(1)} days` : minutes >= 120 ? `${+(minutes / 60).toFixed(1)} h` : minutes >= 2 ? `${+minutes.toFixed(1)} min` : `${Math.round(span / 1000)}s`;
  const summary = `Queue depth over the last ${spanLabel}: ${waiting.length} waiting now, peak ${peak}, average ${average.toFixed(1)}${backpressure === undefined ? "" : `, backpressure line at ${backpressure}`}${bands.length ? `, rate limited ${bands.length === 1 ? "once" : `${bands.length} times`}` : ""}${failedCount ? `, ${failedCount} failed in all` : ""}.`;

  // Numbers ease to their target in the frame loop, written straight into the DOM.
  const tweens = useRef(new Map<string, Tween>());
  const num = (key: string, value: number, fmt: (n: number) => string) => {
    let tw = tweens.current.get(key);
    if (!tw) {
      tw = { el: null, shown: value, target: value, fmt };
      tweens.current.set(key, tw);
    }
    tw.target = value;
    tw.fmt = fmt;
    const tween = tw;
    return (
      <span
        className="ui-agqc__num"
        ref={(el) => {
          tween.el = el;
          if (el && !el.textContent) el.textContent = tween.fmt(tween.shown);
        }}
      />
    );
  };
  const live = useRef({ needClock, ymax, reduced });
  live.current = { needClock, ymax, reduced };
  const wake = useRef(() => {});
  // One frame loop for the tweens, the chart scale and the own clock; it sleeps when nothing moves or off-screen.
  useEffect(() => {
    let frame = 0;
    let visible = true;
    let last = performance.now();
    let lastClock = 0;
    let shownMax = live.current.ymax;
    rootRef.current?.style.setProperty("--ui-agqc-ymax", String(shownMax));
    const step = (time: number) => {
      frame = 0;
      const dt = Math.min(64, time - last);
      last = time;
      const instant = live.current.reduced;
      const k = 1 - Math.exp(-dt / 110);
      let moving = false;
      for (const tw of tweens.current.values()) {
        if (tw.shown === tw.target) continue;
        const d = tw.target - tw.shown;
        tw.shown = instant || Math.abs(d) < 0.02 * Math.max(1, Math.abs(tw.target)) * 0.05 + 0.004 ? tw.target : tw.shown + d * k;
        if (tw.el) tw.el.textContent = tw.fmt(tw.shown);
        moving = true;
      }
      const target = live.current.ymax;
      if (shownMax !== target) {
        const d = target - shownMax;
        shownMax = instant || Math.abs(d) < 0.01 ? target : shownMax + d * (1 - Math.exp(-dt / 160));
        rootRef.current?.style.setProperty("--ui-agqc-ymax", String(shownMax));
        moving = true;
      }
      if (live.current.needClock) {
        moving = true;
        if (time - lastClock > 33) {
          lastClock = time;
          setClock(Date.now());
        }
      }
      if (moving && visible && !document.hidden) frame = requestAnimationFrame(step);
    };
    const start = () => {
      if (frame || !visible || document.hidden) return;
      last = performance.now();
      frame = requestAnimationFrame(step);
    };
    wake.current = start;
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
    });
    if (rootRef.current) io.observe(rootRef.current);
    document.addEventListener("visibilitychange", start);
    start();
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      document.removeEventListener("visibilitychange", start);
    };
  }, []);
  useEffect(() => wake.current());
  useLayoutEffect(() => {
    rootRef.current?.style.setProperty("--ui-agqc-ymax", String(live.current.ymax));
  }, []);

  // Re-render while something is mid-transition (a job in a bin, a flash, a high-priority job waiting to overtake).
  const [, rerender] = useState(0);
  const settling =
    memo.current.gone.size > 0 ||
    memo.current.flash.size > 0 ||
    waiting.some((j) => j.priority === "high" && tick - (memo.current.seen.get(j.id)?.first ?? 0) < JUMP_MS);
  useEffect(() => {
    if (!settling) return;
    const timer = window.setTimeout(() => rerender((n) => n + 1), 120);
    return () => window.clearTimeout(timer);
  });

  const [ownOpen, setOwnOpen] = useState<string | null>(defaultOpenId);
  const open = openId === undefined ? ownOpen : openId;
  const setOpen = (id: string | null) => {
    setOwnOpen(id);
    onOpenChange?.(id, id ? jobs.find((j) => j.id === id) : undefined);
  };
  const [hover, setHover] = useState<string | null>(null);
  const shown = placed.filter((p) => p.shape !== "gone");
  const pinned = open ? shown.find((p) => p.job.id === open) : undefined;
  const hovered = !pinned && hover ? shown.find((p) => p.job.id === hover) : undefined;
  const popFor = pinned ?? hovered;
  useEffect(() => {
    if (open && !pinned) setOpen(null);
  });
  useEffect(() => {
    if (!pinned) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (popRef.current?.contains(target) || [...jobEls.current.values()].some((el) => el.contains(target))) return;
      setOpen(null);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  });
  const [popH, setPopH] = useState(120);
  useLayoutEffect(() => {
    const h = popRef.current?.offsetHeight;
    if (h && Math.abs(h - popH) > 1) setPopH(h);
  });

  // Roving focus: running jobs slot by slot, then the queue from the front.
  const order = [
    ...running.filter((j) => j.worker !== undefined && slotOf.has(j.worker)).sort((a, b) => slotOf.get(a.worker!)! - slotOf.get(b.worker!)!),
    ...line.slice(0, chipCount + squares),
  ];
  const [focusId, setFocusId] = useState<string | null>(null);
  const tabId = focusId && order.some((j) => j.id === focusId) ? focusId : order[0]?.id;
  const focusJob = (job?: QueueJob) => {
    if (!job) return;
    setFocusId(job.id);
    jobEls.current.get(job.id)?.focus();
  };
  const onJobKey = (e: KeyboardEvent, job: QueueJob) => {
    const i = order.findIndex((j) => j.id === job.id);
    const keys: Record<string, () => void> = {
      ArrowDown: () => focusJob(order[i + 1]),
      ArrowRight: () => focusJob(order[i + 1]),
      ArrowUp: () => focusJob(order[i - 1]),
      ArrowLeft: () => focusJob(order[i - 1]),
      Home: () => focusJob(order[0]),
      End: () => focusJob(order[order.length - 1]),
      Escape: () => open && setOpen(null),
    };
    if (keys[e.key]) {
      e.preventDefault();
      keys[e.key]();
    }
  };
  const progressOf = (job: QueueJob) =>
    job.status === "done" || job.status === "failed"
      ? 1
      : job.status === "running"
        ? clamp(job.progress ?? (job.startedAt !== undefined && job.estimate ? (t - job.startedAt) / job.estimate : 0.5), 0.015, 1)
        : 0;
  const labelOf = (p: Placed) => {
    const job = p.job;
    const parts = [job.name, KIND_LABEL[job.kind]];
    if (job.status === "queued") parts.push(`waiting ${formatDuration(t - job.enqueuedAt)}`, `position ${formatInt((p.index ?? 0) + 1)} of ${formatInt(line.length)}`);
    if (job.status === "running") parts.push(limited ? "paused by the rate limit" : `running ${formatDuration(t - (job.startedAt ?? t))}, ${Math.round(progressOf(job) * 100)}%`);
    if (job.priority === "high") parts.push("high priority");
    if (job.priority === "low") parts.push("low priority");
    if ((job.attempt ?? 1) > 1) parts.push(`attempt ${job.attempt}${job.maxAttempts ? ` of ${job.maxAttempts}` : ""}`);
    return parts.join(", ");
  };

  const renderJob = (p: Placed) => {
    const job = p.job;
    const gone = p.shape === "gone";
    const attempt = job.attempt ?? 1;
    const halted = job.status === "running" && limited;
    const meta =
      job.status === "queued"
        ? formatDuration(t - job.enqueuedAt)
        : job.status === "running"
          ? halted
            ? "Paused"
            : formatDuration(t - (job.startedAt ?? t))
          : job.status === "done"
            ? "Done"
            : "Failed";
    const seen = memo.current.seen.get(job.id);
    const delay = seen && !seen.fresh ? Math.min(420, (p.index ?? 0) * 22) : 0;
    return (
      <button
        key={job.id}
        ref={(el) => {
          if (el) jobEls.current.set(job.id, el);
          else jobEls.current.delete(job.id);
        }}
        type="button"
        className="ui-agqc__job"
        data-shape={p.shape}
        data-kind={job.kind}
        data-status={job.status}
        data-flash={p.flash ? "" : undefined}
        data-halted={halted ? "" : undefined}
        data-priority={job.priority && job.priority !== "normal" ? job.priority : undefined}
        data-open={open === job.id ? "" : undefined}
        tabIndex={!gone && tabId === job.id ? 0 : -1}
        aria-hidden={gone || undefined}
        aria-label={labelOf(p)}
        aria-haspopup="dialog"
        aria-expanded={open === job.id}
        style={{ translate: `${p.box.x}px ${p.box.y}px`, width: p.box.w, height: p.box.h, "--p": p.p ?? progressOf(job), animationDelay: `${delay}ms` } as CSSProperties}
        onPointerEnter={() => !gone && setHover(job.id)}
        onPointerLeave={() => setHover((h) => (h === job.id ? null : h))}
        onFocus={() => setFocusId(job.id)}
        onClick={() => {
          if (gone) return;
          setFocusId(job.id);
          setOpen(open === job.id ? null : job.id);
        }}
        onKeyDown={(e) => onJobKey(e, job)}
      >
        <span className="ui-agqc__fill" aria-hidden="true" />
        <span className="ui-agqc__job-in" aria-hidden="true">
          <span className="ui-agqc__job-icon" data-logo={job.icon ? "" : undefined}>
            {job.icon ?? <KindIcon kind={job.kind} />}
          </span>
          <span className="ui-agqc__job-name" dir="auto">{job.name}</span>
          {job.priority === "high" && (
            <span className="ui-agqc__badge" data-kind="high" title="High priority">
              <UpIcon />
            </span>
          )}
          {attempt > 1 && (
            <span className="ui-agqc__badge" data-kind="retry" title={`Attempt ${attempt}`}>
              <RetryIcon />
              {attempt}
            </span>
          )}
          <span className="ui-agqc__job-meta">{meta}</span>
        </span>
      </button>
    );
  };

  const renderPop = (p: Placed) => {
    const job = p.job;
    const isPinned = !!pinned;
    const attempt = job.attempt ?? 1;
    const worker = job.worker ? workers.find((w) => w.id === job.worker) : undefined;
    const stats: [string, string][] = [
      job.status === "queued" ? ["Waiting", formatDuration(t - job.enqueuedAt)] : ["Waited", formatDuration((job.startedAt ?? t) - job.enqueuedAt)],
      ...(job.status === "running" ? [["Running", formatDuration(t - (job.startedAt ?? t))] as [string, string]] : []),
      ...(job.status === "queued" ? [["Position", `${formatInt((p.index ?? 0) + 1)} of ${formatInt(line.length)}`] as [string, string]] : []),
      ...(job.status === "running" && worker ? [["Worker", worker.name] as [string, string]] : []),
      ["Priority", job.priority === "high" ? "High" : job.priority === "low" ? "Low" : "Normal"],
      ["Attempt", `${attempt}${job.maxAttempts ? ` of ${job.maxAttempts}` : ""}`],
    ];
    const popW = Math.min(L.narrow ? width - 2 * L.pad : 280, width - 16);
    const below = p.box.y + p.box.h + 6;
    const top = below + popH > L.height + 120 && p.box.y - popH - 6 > 0 ? p.box.y - popH - 6 : below;
    const left = clamp(p.box.x, 8, width - popW - 8);
    const halted = job.status === "running" && limited;
    const pill = halted ? "Paused" : STATUS_LABEL[job.status];
    const close = () => {
      setOpen(null);
      jobEls.current.get(job.id)?.focus();
    };
    return (
      <div
        key={job.id}
        ref={popRef}
        className="ui-agqc__pop"
        role={isPinned ? "dialog" : "tooltip"}
        aria-label={`${job.name} details`}
        data-pinned={isPinned ? "" : undefined}
        data-kind={job.kind}
        data-status={halted ? "halted" : job.status}
        style={{ translate: `${left}px ${top}px`, width: popW }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          close();
        }}
      >
        <div className="ui-agqc__pop-head">
          <span className="ui-agqc__pop-icon" data-logo={job.icon ? "" : undefined}>
            {job.icon ?? <KindIcon kind={job.kind} />}
          </span>
          <span className="ui-agqc__pop-who">
            <span className="ui-agqc__pop-name" dir="auto">{job.name}</span>
            <span className="ui-agqc__pop-kind" dir="auto">
              {KIND_LABEL[job.kind]}
              {job.detail ? ` · ${job.detail}` : ""}
            </span>
          </span>
          <span className="ui-agqc__pill" data-status={halted ? "halted" : job.status}>{pill}</span>
          {isPinned && (
            <button type="button" className="ui-agqc__close" aria-label="Close details" onClick={close}>
              <CrossIcon size={14} w={1.8} />
            </button>
          )}
        </div>
        <dl className="ui-agqc__pop-stats">
          {stats.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {job.error && (
          <p className="ui-agqc__pop-error">
            <WarnIcon />
            <span dir="auto">{job.error}</span>
          </p>
        )}
        {isPinned && (onPromote || onCancel) && (job.status === "queued" || job.status === "running") && (
          <div className="ui-agqc__pop-actions">
            {onPromote && job.status === "queued" && (p.index ?? 0) > 0 && (
              <button type="button" className="ui-agqc__btn" onClick={() => onPromote(job)}>
                <UpIcon />
                Move to front
              </button>
            )}
            {onCancel && (
              <button
                type="button"
                className="ui-agqc__btn"
                data-kind="danger"
                onClick={() => {
                  onCancel(job);
                  setOpen(null);
                }}
              >
                <CrossIcon size={10} />
                Cancel
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const at = (b: Box) => ({ translate: `${b.x}px ${b.y}px`, width: b.w, height: b.h });
  const busy = running.filter((j) => j.worker !== undefined && slotOf.has(j.worker)).length;
  const stats: { label: string; value: ReactNode; kind?: "warn" }[] = [
    { label: "Waiting", value: num("waiting", waiting.length, formatInt), kind: overLine ? "warn" : undefined },
    {
      label: "Running",
      value: (
        <>
          {num("running", busy, formatInt)}
          <span className="ui-agqc__of">/{workers.length}</span>
        </>
      ),
    },
    {
      label: "Throughput",
      value: (
        <>
          {num("rate", perMinute, formatInt)}
          <span className="ui-agqc__of">/min</span>
        </>
      ),
    },
    { label: "Wait p95", value: num("p95", waitP95, formatDuration) },
  ];
  const countdown = limit ? Math.max(0, Math.ceil((limit.until - t) / 1000)) : 0;
  const stateLabel = state === "paused" ? "Paused" : state === "live" ? "Live" : "Idle";
  const canLess = workers.length > minConcurrency;
  const canMore = workers.length < maxConcurrency;

  return (
    <div ref={rootRef} className={["ui-agqc", className].filter(Boolean).join(" ")} data-state={state}>
      <style href="ui-agent-queue-clean" precedence="default">{CSS}</style>
      <header className="ui-agqc__head">
        <span className="ui-agqc__mark">
          <QueueMark />
        </span>
        <span className="ui-agqc__title" title={title}>{title}</span>
        {name && <span className="ui-agqc__name">{name}</span>}
        <span className="ui-agqc__pill" data-status={state} role={state === "limited" ? "status" : undefined} title={state === "limited" ? limit?.label : undefined}>
          {(state === "live" || state === "limited") && <span className="ui-agqc__pulse" aria-hidden="true" />}
          {state === "limited" ? (
            <>
              {"Rate limited · "}
              <span className="ui-agqc__num">{countdown < 100 ? `${countdown}s` : formatDuration(countdown * 1000)}</span>
            </>
          ) : (
            stateLabel
          )}
        </span>
        <span className="ui-agqc__tools">
          {onPausedChange && (
            <button type="button" className="ui-agqc__btn" aria-pressed={paused} aria-label={paused ? "Resume the queue" : "Pause the queue"} onClick={() => onPausedChange(!paused)}>
              {paused ? <PlayIcon /> : <PauseIcon />}
              <span className="ui-agqc__btn-text">{paused ? "Resume" : "Pause"}</span>
            </button>
          )}
          {onConcurrencyChange && (
            <span className="ui-agqc__stepper" role="group" aria-label="Workers">
              <button type="button" aria-label="One worker less" disabled={!canLess} onClick={() => canLess && onConcurrencyChange(workers.length - 1)}>
                <MinusIcon />
              </button>
              <output className="ui-agqc__stepper-value" aria-live="polite" aria-label={`${workers.length} workers`}>
                {workers.length}
              </output>
              <button type="button" aria-label="One worker more" disabled={!canMore} onClick={() => canMore && onConcurrencyChange(workers.length + 1)}>
                <PlusIcon />
              </button>
            </span>
          )}
        </span>
      </header>
      <div ref={cardRef} className="ui-agqc__card">
        <dl className="ui-agqc__stats">
          {stats.map((s) => (
            <div key={s.label} className="ui-agqc__stat" data-kind={s.kind}>
              <dt>{s.label}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
        <div className="ui-agqc__flow" style={{ height: L.height }} data-narrow={L.narrow ? "" : undefined}>
          <span className="ui-agqc__col-head" style={at(L.heads.queue)}>
            <span>Queue</span>
            <b>{num("depth", waiting.length, formatInt)}</b>
            {hidden > 0 && L.narrow && <span className="ui-agqc__col-more">+{formatInt(hidden)} more</span>}
          </span>
          <span className="ui-agqc__col-head" style={at(L.heads.workers)}>
            <span>Workers</span>
            <b>
              {busy}/{workers.length}
            </b>
          </span>
          <span className="ui-agqc__well" aria-hidden="true" data-empty={line.length <= chipCount ? "" : undefined} style={at(L.well)} />
          {line.length === 0 && (
            <span className="ui-agqc__empty" style={at({ x: L.chips[0].x, y: L.chips[0].y, w: L.chips[0].w, h: L.well.y + L.well.h - L.chips[0].y })}>
              Nothing waiting
            </span>
          )}
          {overflow && (
            <span
              className="ui-agqc__more"
              aria-hidden="true"
              style={at({ x: L.grid.x + ((cells - 3) % L.grid.cols) * L.grid.step, y: L.grid.y + Math.floor((cells - 3) / L.grid.cols) * SQUARE_STEP, w: 2 * L.grid.step + SQUARE, h: SQUARE })}
            >
              +{formatCount(hidden)}
            </span>
          )}
          {workers.map((w, i) => {
            const isBusy = running.some((j) => j.worker === w.id);
            return (
              <div key={w.id} className="ui-agqc__slot" data-busy={isBusy ? "" : undefined} data-limited={limited ? "" : undefined} style={at(L.slots[i])}>
                <span className="ui-agqc__who" style={{ width: L.rail.x - 16 }}>
                  <span className="ui-agqc__logo" data-logo={w.icon ? "" : undefined}>{w.icon ?? initials(w.name)}</span>
                  <span className="ui-agqc__who-text">
                    <span className="ui-agqc__who-name">{w.name}</span>
                  </span>
                </span>
                <span className="ui-agqc__rail" style={{ left: L.rail.x, top: L.rail.y, width: L.rail.w, height: L.rail.h }}>
                  {!isBusy && <span>{limited || paused ? "Paused" : "Idle"}</span>}
                </span>
              </div>
            );
          })}
          {(["done", "failed"] as const).map((kind) => {
            const count = kind === "done" ? doneCount : failedCount;
            return (
              <div key={kind} className="ui-agqc__bin" data-kind={kind} style={at(kind === "done" ? L.done : L.failed)}>
                <span className="ui-agqc__bin-icon">{kind === "done" ? <CheckIcon /> : <CrossIcon />}</span>
                <span className="ui-agqc__bin-label">{kind === "done" ? "Done" : "Failed"}</span>
                <span className="ui-agqc__bin-count" title={formatInt(count)}>
                  {num(`bin-${kind}`, count, formatCount)}
                </span>
                {/* Keyed by the count: a new element replays the hit animation. */}
                <span key={count} className="ui-agqc__bin-hit" aria-hidden="true" />
              </div>
            );
          })}
          <div className="ui-agqc__jobs" role="group" aria-label={`Jobs: ${busy} running, ${line.length} waiting`}>
            {placed.map(renderJob)}
          </div>
          {popFor && renderPop(popFor)}
        </div>
        <div className="ui-agqc__chart" style={{ "--ui-agqc-gutter": `${gutter}px` } as CSSProperties}>
          <div className="ui-agqc__chart-head">
            <span className="ui-agqc__chart-title">Queue depth</span>
          </div>
          <div className="ui-agqc__plot" role="img" aria-label={summary} style={{ height: plotH }}>
            {[0, ymax].map((v) => (
              <span key={v} className="ui-agqc__grid" data-zero={v === 0 ? "" : undefined} style={{ "--v": v } as CSSProperties} aria-hidden="true">
                {(backpressure === undefined || Math.abs(v - backpressure) > ymax * 0.1) && <span>{formatInt(v)}</span>}
              </span>
            ))}
            <svg className="ui-agqc__svg" width={plotW} height={plotH} viewBox={`0 0 ${plotW} ${plotH}`} aria-hidden="true">
              <defs>
                <linearGradient id={gradientId} x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0" className="ui-agqc__stop" data-at="top" />
                  <stop offset="1" className="ui-agqc__stop" data-at="bottom" />
                </linearGradient>
              </defs>
              {bands.map(({ l, x1, x2 }) => (
                <g key={l.from} className="ui-agqc__band">
                  <rect x={x1} y={0} width={Math.max(1, x2 - x1)} height={plotH} />
                </g>
              ))}
              <g className="ui-agqc__scaled" style={{ "--h": plotH } as CSSProperties}>
                <path className="ui-agqc__area" d={areaPath} fill={`url(#${gradientId})`} />
                <path className="ui-agqc__line" d={linePath} />
                {backpressure !== undefined && <line className="ui-agqc__bp" x1={0} x2={plotW} y1={backpressure} y2={backpressure} />}
              </g>
            </svg>
            {backpressure !== undefined && (
              <span className="ui-agqc__bp-label" style={{ "--v": backpressure } as CSSProperties} aria-hidden="true">
                {backpressure}
              </span>
            )}
            <span className="ui-agqc__dot" style={{ "--v": waiting.length } as CSSProperties} aria-hidden="true" />
          </div>
          <div className="ui-agqc__axis" aria-hidden="true">
            <span>{spanLabel} ago</span>
            <span>now</span>
          </div>
        </div>
      </div>
      <div className="ui-agqc__sr" aria-live="polite">
        {announced}
      </div>
    </div>
  );
}

const CSS = `
@property --ui-agqc-ymax{syntax: "<number>";inherits: true;initial-value: 10}
.ui-agqc{--ui-agqc-card: #ffffff;--ui-agqc-strong: #000000;--ui-agqc-ink: rgba(0, 0, 0, 0.88);--ui-agqc-text: rgba(0, 0, 0, 0.61);--ui-agqc-muted: rgba(0, 0, 0, 0.45);--ui-agqc-faint: rgba(0, 0, 0, 0.27);--ui-agqc-line: rgba(0, 0, 0, 0.06);--ui-agqc-grid: rgba(0, 0, 0, 0.045);--ui-agqc-fill: rgba(0, 0, 0, 0.06);--ui-agqc-wash: rgba(0, 0, 0, 0.02);--ui-agqc-accent: rgba(0, 96, 226, 0.765);--ui-agqc-depth: rgba(91, 91, 214, 0.9);--ui-agqc-depth-fill: rgba(91, 91, 214, 0.14);--ui-agqc-depth-fade: rgba(91, 91, 214, 0);--ui-agqc-agent-bg: rgba(0, 0, 0, 0.045);--ui-agqc-agent-edge: rgba(0, 0, 0, 0.1);--ui-agqc-agent-ink: rgba(0, 0, 0, 0.61);--ui-agqc-agent-sq: rgba(0, 0, 0, 0.1);--ui-agqc-llm-bg: rgba(91, 91, 214, 0.1);--ui-agqc-llm-edge: rgba(91, 91, 214, 0.3);--ui-agqc-llm-ink: #4a4ac2;--ui-agqc-llm-sq: rgba(91, 91, 214, 0.22);--ui-agqc-tool-bg: rgba(0, 123, 172, 0.085);--ui-agqc-tool-edge: rgba(0, 123, 172, 0.28);--ui-agqc-tool-ink: #006a94;--ui-agqc-tool-sq: rgba(0, 123, 172, 0.2);--ui-agqc-human-bg: rgba(0, 96, 226, 0.08);--ui-agqc-human-edge: rgba(0, 96, 226, 0.26);--ui-agqc-human-ink: #0055c8;--ui-agqc-human-sq: rgba(0, 96, 226, 0.18);--ui-agqc-error-bg: #f52b0018;--ui-agqc-error-edge: rgba(215, 36, 0, 0.34);--ui-agqc-error-ink: #d72400da;--ui-agqc-ok-bg: #00a43319;--ui-agqc-ok-edge: rgba(0, 140, 50, 0.3);--ui-agqc-ok-fg: #007d2ee0;--ui-agqc-warn: #f5a524;--ui-agqc-warn-bg: #ff9c0029;--ui-agqc-warn-soft: #ff9c0012;--ui-agqc-warn-edge: rgba(230, 130, 0, 0.36);--ui-agqc-warn-fg: #cc4e00;--ui-agqc-brand-bg: #008ff519;--ui-agqc-brand-fg: #006dcbf2;--ui-agqc-focus: rgba(0, 96, 226, 0.35);--ui-agqc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-agqc-lift: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 1px 2px 0 rgba(0, 0, 0, 0.06), 0 2px 6px -3px rgba(0, 0, 0, 0.08);--ui-agqc-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.18), 0 1px 2px rgba(0, 0, 0, 0.05);--ui-agqc-ease: cubic-bezier(0.32, 0.72, 0.24, 1);position: relative;box-sizing: border-box;width: 100%;border-radius: 12px;background: var(--ui-agqc-card);box-shadow: var(--ui-agqc-shadow);container: ui-agqc / inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-agqc-text);text-align: left;-webkit-font-smoothing: antialiased}
.ui-agqc *, .ui-agqc *::before, .ui-agqc *::after{box-sizing: border-box}
:where(.ui-agqc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}
.ui-agqc button:focus-visible{outline: 2px solid var(--ui-agqc-focus);outline-offset: 1px}
.ui-agqc :is(p, dl, dd){margin: 0}
.ui-agqc svg{display: block;flex: none}
.ui-agqc__num{font-variant-numeric: tabular-nums}
.ui-agqc__head{display: flex;align-items: center;gap: 8px;min-width: 0;min-height: 52px;padding: 12px 12px 12px 16px;border-bottom: 0.5px solid var(--ui-agqc-line)}
.ui-agqc__mark{display: grid;flex: none;place-items: center;width: 16px;color: var(--ui-agqc-accent)}
.ui-agqc__title{flex: 0 1 auto;min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis;font-weight: 500;color: var(--ui-agqc-strong)}
.ui-agqc__name{flex: 0 1000 auto;min-width: 0;overflow: hidden;color: var(--ui-agqc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-agqc__pill{display: inline-flex;flex: none;align-items: center;gap: 5px;height: 20px;padding: 0 7px;border-radius: 5px;background: var(--ui-agqc-fill);font-size: 12px;font-weight: 500;line-height: 16px;color: var(--ui-agqc-text);white-space: nowrap}
.ui-agqc__pill > svg{width: 11px;height: 11px}
.ui-agqc__pill:is([data-status="live"], [data-status="running"]){background: var(--ui-agqc-brand-bg);color: var(--ui-agqc-brand-fg)}
.ui-agqc__pill[data-status="limited"]{background: var(--ui-agqc-warn-bg);color: var(--ui-agqc-warn-fg)}
.ui-agqc__pill[data-status="done"]{background: var(--ui-agqc-ok-bg);color: var(--ui-agqc-ok-fg)}
.ui-agqc__pill[data-status="failed"]{background: var(--ui-agqc-error-bg);color: var(--ui-agqc-error-ink)}
.ui-agqc__pulse{width: 6px;height: 6px;border-radius: 50%;background: currentColor;animation: ui-agqc-pulse 1400ms ease-in-out infinite}
.ui-agqc__tools{display: flex;flex: none;align-items: center;gap: 8px;margin-left: auto}
.ui-agqc__btn{display: inline-flex;align-items: center;gap: 6px;height: 28px;padding: 0 10px 0 6px;border-radius: 6px;background: var(--ui-agqc-card);box-shadow: var(--ui-agqc-shadow);font-size: 13px;font-weight: 500;color: var(--ui-agqc-strong);white-space: nowrap;transition: background-color 140ms ease}
.ui-agqc__btn > svg{width: 16px;height: 16px;color: rgba(0, 0, 0, 0.447)}
.ui-agqc__btn:hover{background: rgba(0, 0, 0, 0.02)}
.ui-agqc__btn[aria-pressed="true"]{color: var(--ui-agqc-brand-fg)}
.ui-agqc__btn[aria-pressed="true"] > svg{color: var(--ui-agqc-brand-fg)}
.ui-agqc__btn[data-kind="danger"], .ui-agqc__btn[data-kind="danger"] > svg{color: var(--ui-agqc-error-ink)}
.ui-agqc__stepper{display: inline-flex;align-items: center;height: 28px;padding: 0 2px 0 10px;border-radius: 6px;background: var(--ui-agqc-card);box-shadow: var(--ui-agqc-shadow)}
.ui-agqc__stepper button{display: grid;place-items: center;width: 24px;height: 24px;border-radius: 4px;color: rgba(0, 0, 0, 0.447);transition: background-color 140ms ease, color 140ms ease}
.ui-agqc__stepper button:hover:not(:disabled){background: var(--ui-agqc-fill);color: var(--ui-agqc-ink)}
.ui-agqc__stepper button:disabled{opacity: 0.35;cursor: default}
.ui-agqc__stepper-value{min-width: 18px;font-weight: 500;color: var(--ui-agqc-strong);text-align: center;font-variant-numeric: tabular-nums}
.ui-agqc__card{position: relative}
.ui-agqc__stats{display: grid;grid-template-columns: repeat(4, minmax(0, 1fr));padding: 12px 0;border-bottom: 0.5px solid var(--ui-agqc-line)}
.ui-agqc__stat{display: grid;gap: 2px;min-width: 0;padding: 0 16px}
.ui-agqc__stat:first-child{padding-left: 22px}
.ui-agqc__stat:last-child{padding-right: 10px}
.ui-agqc__stat + .ui-agqc__stat{border-left: 0.5px solid var(--ui-agqc-line)}
.ui-agqc__stat dt{overflow: hidden;font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-agqc-muted);white-space: nowrap;text-overflow: ellipsis}
.ui-agqc__stat dd{overflow: hidden;font-size: 15px;font-weight: 500;line-height: 24px;color: var(--ui-agqc-ink);white-space: nowrap;font-variant-numeric: tabular-nums;transition: color 240ms ease}
.ui-agqc__of{margin-left: 1px;font-size: 13px;color: var(--ui-agqc-muted)}
.ui-agqc__stat[data-kind="warn"] dd{color: var(--ui-agqc-warn-fg)}
.ui-agqc__stat[data-kind="failed"] dd{color: var(--ui-agqc-error-ink)}
.ui-agqc__flow{position: relative;border-bottom: 0.5px solid var(--ui-agqc-line);transition: height 360ms var(--ui-agqc-ease)}
.ui-agqc__flow > *, .ui-agqc__jobs > *{position: absolute;top: 0;left: 0}
.ui-agqc__col-head{display: flex;align-items: center;gap: 6px;font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-agqc-muted);white-space: nowrap}
.ui-agqc__col-head > b{font-size: 12px;font-weight: 500;letter-spacing: 0;color: var(--ui-agqc-ink);font-variant-numeric: tabular-nums}
.ui-agqc__col-head > .ui-agqc__col-more{margin-left: auto;letter-spacing: 0.3px}
.ui-agqc__well{border-radius: 6px;background: var(--ui-agqc-wash);box-shadow: inset 0 0 0 0.5px var(--ui-agqc-line)}
.ui-agqc__empty{display: grid;place-items: center;color: var(--ui-agqc-faint);animation: ui-agqc-calm 300ms var(--ui-agqc-ease) both}
.ui-agqc__well{transition: opacity 300ms var(--ui-agqc-ease)}
.ui-agqc__well[data-empty]{opacity: 0}
@keyframes ui-agqc-calm{from{opacity: 0}
}
.ui-agqc__more{display: grid;place-items: center;border-radius: 3px;background: var(--ui-agqc-fill);font-size: 10px;font-weight: 500;line-height: 12px;color: var(--ui-agqc-text);font-variant-numeric: tabular-nums}
.ui-agqc__slot{border-radius: 8px;background: var(--ui-agqc-wash);box-shadow: inset 0 0 0 0.5px var(--ui-agqc-line);transition: translate ${MOVE_MS}
ms var(--ui-agqc-ease), width ${MOVE_MS}
ms var(--ui-agqc-ease), background-color 300ms ease, box-shadow 300ms ease;animation: ui-agqc-slot 420ms var(--ui-agqc-ease) both}
.ui-agqc__who{position: absolute;top: 0;bottom: 0;left: 8px;display: flex;align-items: center;gap: 8px;min-width: 0}
.ui-agqc__logo{display: grid;flex: none;place-items: center;width: 24px;height: 24px;border-radius: 5px;background: var(--ui-agqc-card);box-shadow: var(--ui-agqc-shadow);font-size: 10px;font-weight: 500;color: var(--ui-agqc-text)}
.ui-agqc__logo > svg{width: 14px;height: 14px}
.ui-agqc__who-text{display: grid;min-width: 0}
.ui-agqc__who-name{overflow: hidden;font-weight: 500;line-height: 16px;color: var(--ui-agqc-strong);white-space: nowrap;text-overflow: ellipsis}
.ui-agqc__rail{position: absolute;display: flex;align-items: center;padding-left: 10px;border-radius: 6px;box-shadow: inset 0 0 0 0.5px var(--ui-agqc-line);background-image: repeating-linear-gradient(-45deg, transparent 0 6px, rgba(0, 0, 0, 0.022) 6px 6.5px);font-size: 12px;color: var(--ui-agqc-faint)}
.ui-agqc__bin{z-index: 1;padding: 12px;border-radius: 8px;background: var(--ui-agqc-wash);box-shadow: inset 0 0 0 0.5px var(--ui-agqc-line)}
.ui-agqc__bin-icon{position: absolute;top: 12px;left: 12px;display: grid;place-items: center;width: 20px;height: 20px;border-radius: 5px}
.ui-agqc__bin[data-kind="done"] .ui-agqc__bin-icon{background: var(--ui-agqc-ok-bg);color: var(--ui-agqc-ok-fg)}
.ui-agqc__bin[data-kind="failed"] .ui-agqc__bin-icon{background: var(--ui-agqc-error-bg);color: var(--ui-agqc-error-ink)}
.ui-agqc__bin-label{position: absolute;top: 14px;left: 40px;font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-agqc-muted)}
.ui-agqc__bin-count{position: absolute;left: 12px;bottom: 10px;font-size: 20px;font-weight: 500;line-height: 28px;letter-spacing: -0.2px;color: var(--ui-agqc-strong)}
.ui-agqc__bin[data-kind="failed"] .ui-agqc__bin-count{color: var(--ui-agqc-error-ink)}
.ui-agqc__bin-hit{position: absolute;top: 12px;left: 12px;width: 20px;height: 20px;border-radius: 5px;opacity: 0;pointer-events: none;animation: ui-agqc-hit 700ms ease-out 380ms}
.ui-agqc__bin[data-kind="done"] .ui-agqc__bin-hit{box-shadow: 0 0 0 1px var(--ui-agqc-ok-fg)}
.ui-agqc__bin[data-kind="failed"] .ui-agqc__bin-hit{box-shadow: 0 0 0 1px var(--ui-agqc-error-ink)}
.ui-agqc__flow[data-narrow] .ui-agqc__who-text{display: none}
.ui-agqc__flow[data-narrow] .ui-agqc__bin{display: flex;align-items: center;gap: 6px;padding: 0 10px}
.ui-agqc__flow[data-narrow] :is(.ui-agqc__bin-icon, .ui-agqc__bin-label, .ui-agqc__bin-count){position: static}
.ui-agqc__flow[data-narrow] .ui-agqc__bin-icon{flex: none}
.ui-agqc__flow[data-narrow] .ui-agqc__bin-count{order: 1;font-size: 15px;line-height: 24px}
.ui-agqc__flow[data-narrow] .ui-agqc__bin-label{order: 2;min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis}
.ui-agqc__flow[data-narrow] .ui-agqc__bin-hit{top: 10px}
.ui-agqc [data-kind]{--k-bg: var(--ui-agqc-agent-bg);--k-edge: var(--ui-agqc-agent-edge);--k-ink: var(--ui-agqc-agent-ink);--k-sq: var(--ui-agqc-agent-sq)}
.ui-agqc [data-kind="llm"]{--k-bg: var(--ui-agqc-llm-bg);--k-edge: var(--ui-agqc-llm-edge);--k-ink: var(--ui-agqc-llm-ink);--k-sq: var(--ui-agqc-llm-sq)}
.ui-agqc [data-kind="tool"]{--k-bg: var(--ui-agqc-tool-bg);--k-edge: var(--ui-agqc-tool-edge);--k-ink: var(--ui-agqc-tool-ink);--k-sq: var(--ui-agqc-tool-sq)}
.ui-agqc [data-kind="human"]{--k-bg: var(--ui-agqc-human-bg);--k-edge: var(--ui-agqc-human-edge);--k-ink: var(--ui-agqc-human-ink);--k-sq: var(--ui-agqc-human-sq)}
.ui-agqc .ui-agqc__job:is([data-status="failed"], [data-flash]){--k-bg: var(--ui-agqc-error-bg);--k-edge: var(--ui-agqc-error-edge);--k-ink: var(--ui-agqc-error-ink);--k-sq: var(--ui-agqc-error-edge)}
.ui-agqc .ui-agqc__job[data-status="done"]{--k-bg: var(--ui-agqc-ok-bg);--k-edge: var(--ui-agqc-ok-edge);--k-ink: var(--ui-agqc-ok-fg);--k-sq: var(--ui-agqc-ok-edge)}
.ui-agqc__jobs{position: absolute;inset: 0;pointer-events: none}
.ui-agqc__job{z-index: 1;display: block;overflow: hidden;border-radius: 6px;background: var(--ui-agqc-card);box-shadow: var(--ui-agqc-lift);pointer-events: auto;transition: translate ${MOVE_MS}
ms var(--ui-agqc-ease), width ${MOVE_MS}
ms var(--ui-agqc-ease), height ${MOVE_MS}
ms var(--ui-agqc-ease), border-radius ${MOVE_MS}
ms var(--ui-agqc-ease), background-color 320ms ease, box-shadow 320ms ease, opacity 240ms ease;animation: ui-agqc-drop 520ms var(--ui-agqc-ease) backwards}
.ui-agqc__job:hover, .ui-agqc__job[data-open]{z-index: 2;box-shadow: 0 0 0 1px var(--k-edge), 0 2px 8px -2px rgba(0, 0, 0, 0.1)}
.ui-agqc__job:focus-visible{z-index: 2;outline: 2px solid var(--ui-agqc-focus);outline-offset: 1px}
.ui-agqc__job[data-flash]{background: var(--k-bg);box-shadow: 0 0 0 0.5px var(--k-edge);animation: ui-agqc-drop 520ms var(--ui-agqc-ease) backwards, ui-agqc-shake 420ms ease}
.ui-agqc__job[data-shape="square"]{border-radius: 3px;background: var(--k-sq);box-shadow: inset 0 0 0 0.5px var(--k-edge)}
.ui-agqc__job[data-shape="square"][data-priority="high"]{box-shadow: inset 0 0 0 1.5px var(--ui-agqc-warn)}
.ui-agqc__job[data-shape="square"]:hover{box-shadow: inset 0 0 0 1px var(--k-ink)}
.ui-agqc__job[data-shape="bar"]{box-shadow: var(--ui-agqc-shadow)}
.ui-agqc__job[data-shape="gone"]{z-index: 0;border-radius: 3px;background: var(--k-sq);box-shadow: none;opacity: 0;pointer-events: none;transition: translate 480ms var(--ui-agqc-ease), width 480ms var(--ui-agqc-ease), height 480ms var(--ui-agqc-ease), border-radius 480ms ease, background-color 200ms ease, opacity 200ms ease 220ms}
.ui-agqc__job-in{position: absolute;inset: 0;display: flex;align-items: center;gap: 6px;padding: 0 8px 0 6px;white-space: nowrap;opacity: 1;transition: opacity 200ms ease 160ms}
.ui-agqc__job:is([data-shape="square"], [data-shape="gone"]) .ui-agqc__job-in{opacity: 0;transition: opacity 120ms ease}
.ui-agqc__job-icon{display: grid;flex: none;place-items: center;width: 18px;height: 18px;border-radius: 4px;background: var(--k-bg);color: var(--k-ink)}
.ui-agqc__job-icon[data-logo]{background: var(--ui-agqc-card);box-shadow: var(--ui-agqc-shadow)}
.ui-agqc__job-icon > svg{width: 11px;height: 11px}
.ui-agqc__job-name{flex: 1;min-width: 0;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-agqc-ink);text-overflow: ellipsis}
.ui-agqc__badge{display: inline-flex;flex: none;align-items: center;gap: 2px;height: 16px;padding: 0 4px;border-radius: 4px;font-size: 10px;font-weight: 500;line-height: 16px;font-variant-numeric: tabular-nums}
.ui-agqc__badge[data-kind="high"]{width: 16px;padding: 0;justify-content: center;background: var(--ui-agqc-warn-bg);color: var(--ui-agqc-warn-fg)}
.ui-agqc__badge[data-kind="retry"]{background: var(--ui-agqc-error-bg);color: var(--ui-agqc-error-ink)}
.ui-agqc__job-meta{flex: none;font-size: 12px;line-height: 16px;color: var(--ui-agqc-muted);font-variant-numeric: tabular-nums}
.ui-agqc__job[data-status="running"] .ui-agqc__job-meta{color: var(--k-ink)}
.ui-agqc__job[data-flash] :is(.ui-agqc__job-name, .ui-agqc__job-meta){color: var(--ui-agqc-error-ink)}
.ui-agqc__fill{position: absolute;inset: 0;border-radius: inherit;background: var(--k-bg);box-shadow: inset 0 0 0 0.5px var(--k-edge);clip-path: inset(0 calc((1 - var(--p)) * 100%) 0 0 round 6px);opacity: 0;transition: clip-path 260ms linear, opacity 300ms var(--ui-agqc-ease), background-color 300ms ease, box-shadow 300ms ease}
.ui-agqc__job[data-shape="bar"] .ui-agqc__fill{opacity: 1;animation: ui-agqc-grow 560ms var(--ui-agqc-ease) backwards}
.ui-agqc__job[data-shape="bar"] .ui-agqc__fill::before{transition: opacity 300ms var(--ui-agqc-ease);content: "";position: absolute;inset: 0;background: linear-gradient(90deg, transparent, var(--ui-agqc-card), transparent) -60px 0 / 60px 100% no-repeat;opacity: 0.7;animation: ui-agqc-sweep 1500ms linear infinite}
.ui-agqc__job[data-shape="bar"] .ui-agqc__fill::after{transition: opacity 300ms var(--ui-agqc-ease);content: "";position: absolute;top: 0;bottom: 0;left: calc(var(--p) * 100% - 28px);width: 28px;background: linear-gradient(90deg, transparent, var(--k-edge));animation: ui-agqc-glow 1100ms ease-in-out infinite alternate}
.ui-agqc__job[data-shape="gone"] .ui-agqc__fill{opacity: 0}
.ui-agqc__pop{z-index: 5;display: grid;grid-template-columns: minmax(0, 1fr);gap: 10px;padding: 12px;border-radius: 10px;background: var(--ui-agqc-card);box-shadow: var(--ui-agqc-pop);pointer-events: none;transition: translate ${MOVE_MS}
ms var(--ui-agqc-ease);animation: ui-agqc-open 200ms var(--ui-agqc-ease) both}
.ui-agqc__pop[data-pinned]{pointer-events: auto}
.ui-agqc__pop-head{display: flex;align-items: center;min-width: 0}
.ui-agqc__pop-icon{display: grid;flex: none;place-items: center;width: 28px;height: 28px;margin-right: 10px;border-radius: 6px;background: var(--k-bg);color: var(--k-ink)}
.ui-agqc__pop-icon[data-logo]{background: var(--ui-agqc-card);box-shadow: var(--ui-agqc-shadow)}
.ui-agqc__pop-icon > svg{width: 15px;height: 15px}
.ui-agqc__pop-who{display: grid;flex: 1;min-width: 0}
.ui-agqc__pop-name{font-weight: 500;line-height: 18px;color: var(--ui-agqc-strong);overflow-wrap: anywhere}
.ui-agqc__pop-kind{display: -webkit-box;overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-agqc-muted);overflow-wrap: anywhere;-webkit-line-clamp: 2;-webkit-box-orient: vertical}
.ui-agqc__pop-head .ui-agqc__pill{height: 18px;margin-left: 8px;padding: 0 6px;border-radius: 4px;font-size: 11px}
.ui-agqc__close{display: grid;flex: none;place-items: center;width: 28px;height: 28px;margin: -2px -4px 0 4px;border-radius: 6px;color: var(--ui-agqc-muted);transition: background-color 140ms ease, color 140ms ease}
.ui-agqc__close:hover{background: var(--ui-agqc-fill);color: var(--ui-agqc-ink)}
.ui-agqc__pop-stats{display: grid;grid-template-columns: repeat(2, minmax(0, 1fr));gap: 8px 12px;padding: 8px 10px;border-radius: 8px;background: rgba(0, 0, 0, 0.025);box-shadow: inset 0 0 0 0.5px var(--ui-agqc-line)}
.ui-agqc__pop-stats dt{font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-agqc-muted)}
.ui-agqc__pop-stats dd{overflow: hidden;font-weight: 500;line-height: 20px;color: var(--ui-agqc-ink);white-space: nowrap;text-overflow: ellipsis;font-variant-numeric: tabular-nums}
.ui-agqc__pop-error{display: flex;gap: 8px;min-width: 0;overflow-wrap: anywhere;padding: 8px 10px;border-radius: 8px;background: var(--ui-agqc-error-bg);font-size: 12px;line-height: 16px;color: var(--ui-agqc-error-ink)}
.ui-agqc__pop-error > svg{margin-top: 2px}
.ui-agqc__pop-actions{display: flex;gap: 8px}
.ui-agqc__pop-actions .ui-agqc__btn > svg{width: 12px;height: 12px}
.ui-agqc__chart{padding: 12px 16px 12px}
.ui-agqc__chart-head{display: flex;align-items: center;gap: 8px;margin-bottom: 10px;line-height: 16px;white-space: nowrap}
.ui-agqc__chart-title{font-size: 10px;font-weight: 500;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-agqc-muted)}
.ui-agqc__plot{position: relative;margin-left: var(--ui-agqc-gutter, ${GUTTER}
px)}
.ui-agqc__grid{position: absolute;left: -6px;right: 0;bottom: calc(var(--v) / var(--ui-agqc-ymax) * 100%);height: 0.5px;background: var(--ui-agqc-line)}
.ui-agqc__grid[data-zero]{background: rgba(0, 0, 0, 0.1)}
.ui-agqc__grid > span{position: absolute;right: calc(100% + 8px);top: -8px;font-size: 12px;line-height: 16px;color: var(--ui-agqc-muted);font-variant-numeric: tabular-nums}
.ui-agqc__svg{position: absolute;inset: 0;overflow: hidden}
.ui-agqc__scaled{transform: translateY(calc(var(--h) * 1px)) scaleY(calc(-1 * var(--h) / var(--ui-agqc-ymax)))}
.ui-agqc__stop[data-at="top"]{stop-color: var(--ui-agqc-depth-fade)}
.ui-agqc__stop[data-at="bottom"]{stop-color: var(--ui-agqc-depth-fill)}
.ui-agqc__line{fill: none;stroke: var(--ui-agqc-depth);stroke-width: 1.25;stroke-linejoin: round;vector-effect: non-scaling-stroke}
.ui-agqc__bp{stroke: var(--ui-agqc-faint);stroke-width: 1;stroke-dasharray: 3 3;vector-effect: non-scaling-stroke}
.ui-agqc__band rect{fill: var(--ui-agqc-warn);opacity: 0.07}
.ui-agqc__bp-label{position: absolute;right: calc(100% + 8px);bottom: calc(var(--v) / var(--ui-agqc-ymax) * 100% - 8px);font-size: 12px;line-height: 16px;color: var(--ui-agqc-muted);font-variant-numeric: tabular-nums}
.ui-agqc__dot{position: absolute;right: -3px;bottom: calc(var(--v) / var(--ui-agqc-ymax) * 100% - 3px);width: 6px;height: 6px;border-radius: 50%;background: var(--ui-agqc-depth);box-shadow: 0 0 0 3px var(--ui-agqc-card)}
.ui-agqc[data-state="live"] .ui-agqc__dot::after, .ui-agqc[data-state="limited"] .ui-agqc__dot::after{content: "";position: absolute;inset: 0;border-radius: 50%;background: var(--ui-agqc-depth);animation: ui-agqc-ping 1600ms ease-out infinite}
.ui-agqc__axis{display: flex;justify-content: space-between;margin: 6px 0 0 var(--ui-agqc-gutter, ${GUTTER}
px);font-size: 12px;line-height: 16px;color: var(--ui-agqc-muted);font-variant-numeric: tabular-nums}
.ui-agqc__sr{position: absolute;width: 1px;height: 1px;margin: -1px;padding: 0;overflow: hidden;clip: rect(0 0 0 0);white-space: nowrap;border: 0}
@container ui-agqc (max-width: 560px){.ui-agqc__head{flex-wrap: wrap;row-gap: 10px;padding: 10px 12px}
.ui-agqc__name{display: none}
.ui-agqc__stats{grid-template-columns: repeat(2, minmax(0, 1fr));row-gap: 10px;padding: 10px 0}
.ui-agqc__stat{padding: 0 12px}
.ui-agqc__stat:nth-child(odd){padding-left: 16px}
.ui-agqc__stat:nth-child(3){border-left: 0}
.ui-agqc__chart{padding: 12px 12px 10px}
}
@container ui-agqc (max-width: 440px){.ui-agqc__tools{flex-basis: 100%;justify-content: space-between;margin-left: 0}
.ui-agqc__stat dt{letter-spacing: 0.2px}
}
.ui-agqc__job[data-halted] .ui-agqc__fill{opacity: 0.55}
.ui-agqc__job[data-halted] .ui-agqc__fill::before, .ui-agqc__job[data-halted] .ui-agqc__fill::after{opacity: 0;animation-play-state: paused}
.ui-agqc__job[data-halted] .ui-agqc__job-meta{color: var(--ui-agqc-muted)}
@keyframes ui-agqc-drop{from{opacity: 0;transform: translateY(-10px) scale(0.6)}
}
@keyframes ui-agqc-slot{from{opacity: 0;transform: translateX(-8px)}
}
@keyframes ui-agqc-grow{from{clip-path: inset(0 100% 0 0 round 6px)}
}
@keyframes ui-agqc-sweep{to{background-position: calc(100% + 60px) 0}
}
@keyframes ui-agqc-glow{from{filter: opacity(0.45)}
to{filter: opacity(1)}
}
@keyframes ui-agqc-pulse{50%{opacity: 0.35}
}
@keyframes ui-agqc-pop{from{opacity: 0;transform: scale(0.9)}
}
@keyframes ui-agqc-open{from{opacity: 0;transform: translateY(-4px) scale(0.97)}
}
@keyframes ui-agqc-hit{0%{opacity: 0.45;transform: scale(1)}
100%{opacity: 0;transform: scale(1.45)}
}
@keyframes ui-agqc-ping{0%{opacity: 0.5;transform: scale(1)}
100%{opacity: 0;transform: scale(2.8)}
}
@keyframes ui-agqc-flow{0%, 100%{opacity: 0.35}
40%{opacity: 1}
}
@keyframes ui-agqc-shake{20%{transform: translateX(-3px)}
40%{transform: translateX(3px)}
60%{transform: translateX(-2px)}
80%{transform: translateX(1px)}
}
@media (prefers-reduced-motion: reduce){.ui-agqc *, .ui-agqc *::before, .ui-agqc *::after{animation: none !important;transition: none !important}
}
:where([data-reduce="1"]) .ui-agqc *, :where([data-reduce="1"]) .ui-agqc *::before, :where([data-reduce="1"]) .ui-agqc *::after{animation: none !important;transition: none !important}
:where(.dark, [data-theme="dark"]) .ui-agqc{--ui-agqc-card: #1c1c1f;--ui-agqc-strong: #ffffff;--ui-agqc-ink: rgba(255, 255, 255, 0.9);--ui-agqc-text: rgba(255, 255, 255, 0.62);--ui-agqc-muted: rgba(255, 255, 255, 0.45);--ui-agqc-faint: rgba(255, 255, 255, 0.28);--ui-agqc-line: rgba(255, 255, 255, 0.08);--ui-agqc-grid: rgba(255, 255, 255, 0.05);--ui-agqc-fill: rgba(255, 255, 255, 0.08);--ui-agqc-wash: rgba(255, 255, 255, 0.025);--ui-agqc-accent: #5b9aff;--ui-agqc-depth: rgba(150, 150, 255, 0.95);--ui-agqc-depth-fill: rgba(130, 130, 255, 0.22);--ui-agqc-depth-fade: rgba(130, 130, 255, 0);--ui-agqc-agent-bg: rgba(255, 255, 255, 0.07);--ui-agqc-agent-edge: rgba(255, 255, 255, 0.14);--ui-agqc-agent-ink: rgba(255, 255, 255, 0.7);--ui-agqc-agent-sq: rgba(255, 255, 255, 0.14);--ui-agqc-llm-bg: rgba(130, 130, 255, 0.16);--ui-agqc-llm-edge: rgba(130, 130, 255, 0.38);--ui-agqc-llm-ink: #b1a9ff;--ui-agqc-llm-sq: rgba(130, 130, 255, 0.34);--ui-agqc-tool-bg: rgba(0, 170, 220, 0.13);--ui-agqc-tool-edge: rgba(0, 170, 220, 0.34);--ui-agqc-tool-ink: #4ccce6;--ui-agqc-tool-sq: rgba(0, 170, 220, 0.3);--ui-agqc-human-bg: rgba(60, 140, 255, 0.14);--ui-agqc-human-edge: rgba(60, 140, 255, 0.36);--ui-agqc-human-ink: #70b8ff;--ui-agqc-human-sq: rgba(60, 140, 255, 0.3);--ui-agqc-error-bg: #ff35232b;--ui-agqc-error-edge: rgba(255, 90, 70, 0.4);--ui-agqc-error-ink: #ff977d;--ui-agqc-ok-bg: #00f04a1f;--ui-agqc-ok-edge: rgba(60, 214, 140, 0.36);--ui-agqc-ok-fg: #3dd68c;--ui-agqc-warn: #ffa057;--ui-agqc-warn-bg: #fb6a0025;--ui-agqc-warn-soft: #fb6a0012;--ui-agqc-warn-edge: rgba(255, 160, 87, 0.36);--ui-agqc-warn-fg: #ffa057;--ui-agqc-brand-bg: #0077ff3a;--ui-agqc-brand-fg: #70b8ff;--ui-agqc-focus: rgba(91, 154, 255, 0.45);--ui-agqc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-agqc-lift: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 1px 2px 0 rgba(0, 0, 0, 0.4), 0 2px 6px -3px rgba(0, 0, 0, 0.5);--ui-agqc-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6)}
:where(.dark, [data-theme="dark"]) .ui-agqc :is(.ui-agqc__btn, .ui-agqc__stepper button) > svg, :where(.dark, [data-theme="dark"]) .ui-agqc__stepper button{color: rgba(255, 255, 255, 0.55)}
:where(.dark, [data-theme="dark"]) .ui-agqc__btn:hover{background: rgba(255, 255, 255, 0.03)}
:where(.dark, [data-theme="dark"]) .ui-agqc__grid[data-zero]{background: rgba(255, 255, 255, 0.12)}
:where(.dark, [data-theme="dark"]) .ui-agqc__pop-stats{background: rgba(255, 255, 255, 0.03)}
:where(.dark, [data-theme="dark"]) .ui-agqc__rail{background-image: repeating-linear-gradient(-45deg, transparent 0 6px, rgba(255, 255, 255, 0.025) 6px 6.5px)}
`;

/* Demo: a simulated agent backend. A 34s cycle brings a batch, a VIP job that jumps the line, a 9s token
   rate limit, a fan-out, a flaky scrape that is retried and a refund that fails for good. */

const ClaudeLogo = () => <svg viewBox="0 0 1200 1200" aria-hidden="true"><path fill="#D97757" d="M 233.959793 800.214905 L 468.644287 668.536987 L 472.590637 657.100647 L 468.644287 650.738403 L 457.208069 650.738403 L 417.986633 648.322144 L 283.892639 644.69812 L 167.597321 639.865845 L 54.926208 633.825623 L 26.577238 627.785339 L 3.3e-05 592.751709 L 2.73832 575.27533 L 26.577238 559.248352 L 60.724873 562.228149 L 136.187973 567.382629 L 249.422867 575.194763 L 331.570496 580.026978 L 453.261841 592.671082 L 472.590637 592.671082 L 475.328857 584.859009 L 468.724915 580.026978 L 463.570557 575.194763 L 346.389313 495.785217 L 219.543671 411.865906 L 153.100723 363.543762 L 117.181267 339.060425 L 99.060455 316.107361 L 91.248367 266.01355 L 123.865784 230.093994 L 167.677887 233.073853 L 178.872513 236.053772 L 223.248367 270.201477 L 318.040283 343.570496 L 441.825592 434.738342 L 459.946411 449.798706 L 467.194672 444.64447 L 468.080597 441.020203 L 459.946411 427.409485 L 392.617493 305.718323 L 320.778564 181.932983 L 288.80542 130.630859 L 280.348999 99.865845 C 277.369171 87.221436 275.194641 76.590698 275.194641 63.624268 L 312.322174 13.20813 L 332.8591 6.604126 L 382.389313 13.20813 L 403.248352 31.328979 L 434.013519 101.71814 L 483.865753 212.537048 L 561.181274 363.221497 L 583.812134 407.919434 L 595.892639 449.315491 L 600.40271 461.959839 L 608.214783 461.959839 L 608.214783 454.711609 L 614.577271 369.825623 L 626.335632 265.61084 L 637.771851 131.516846 L 641.718201 93.745117 L 660.402832 48.483276 L 697.530334 24.000122 L 726.52356 37.852417 L 750.362549 72 L 747.060486 94.067139 L 732.886047 186.201416 L 705.100708 330.52356 L 686.979919 427.167847 L 697.530334 427.167847 L 709.61084 415.087341 L 758.496704 350.174561 L 840.644348 247.490051 L 876.885925 206.738342 L 919.167847 161.71814 L 946.308838 140.29541 L 997.61084 140.29541 L 1035.38269 196.429626 L 1018.469849 254.416199 L 965.637634 321.422852 L 921.825562 378.201538 L 859.006714 462.765259 L 819.785278 530.41626 L 823.409424 535.812073 L 832.75177 534.92627 L 974.657776 504.724915 L 1051.328979 490.872559 L 1142.818848 475.167786 L 1184.214844 494.496582 L 1188.724854 514.147644 L 1172.456421 554.335693 L 1074.604126 578.496765 L 959.838989 601.449829 L 788.939636 641.879272 L 786.845764 643.409485 L 789.261841 646.389343 L 866.255127 653.637634 L 899.194702 655.409424 L 979.812134 655.409424 L 1129.932861 666.604187 L 1169.154419 692.537109 L 1192.671265 724.268677 L 1188.724854 748.429688 L 1128.322144 779.194641 L 1046.818848 759.865845 L 856.590759 714.604126 L 791.355774 698.335754 L 782.335693 698.335754 L 782.335693 703.731567 L 836.69812 756.885986 L 936.322205 846.845581 L 1061.073975 962.81897 L 1067.436279 991.490112 L 1051.409424 1014.120911 L 1034.496704 1011.704712 L 924.885986 929.234924 L 882.604126 892.107544 L 786.845764 811.48999 L 780.483276 811.48999 L 780.483276 819.946289 L 802.550415 852.241699 L 919.087341 1027.409424 L 925.127625 1081.127686 L 916.671204 1098.604126 L 886.469849 1109.154419 L 853.288696 1103.114136 L 785.073914 1007.355835 L 714.684631 899.516785 L 657.906067 802.872498 L 650.979858 806.81897 L 617.476624 1167.704834 L 601.771851 1186.147705 L 565.530212 1200 L 535.328857 1177.046997 L 519.302124 1139.919556 L 535.328857 1066.550537 L 554.657776 970.792053 L 570.362488 894.68457 L 584.536926 800.134277 L 592.993347 768.724976 L 592.429626 766.630859 L 585.503479 767.516968 L 514.22821 865.369263 L 405.825531 1011.865906 L 320.053711 1103.677979 L 299.516815 1111.812256 L 263.919525 1093.369263 L 267.221497 1060.429688 L 287.114136 1031.114136 L 405.825531 880.107361 L 477.422913 786.52356 L 523.651062 732.483276 L 523.328918 724.671265 L 520.590698 724.671265 L 205.288605 929.395935 L 149.154434 936.644409 L 124.993355 914.01355 L 127.973183 876.885986 L 139.409409 864.80542 L 234.201385 799.570435 L 233.879227 799.8927 Z" /></svg>;
const OpenAILogo = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-agqc-strong, var(--ui-agq-ink, #000))` }}><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" /></svg>;
const GeminiLogo = () => {
  const id = `gm` + useId().replace(/[^a-zA-Z0-9_-]/g, ``);
  return <svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id={id} x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse"><stop stopColor="#1C7DFF" /><stop offset="0.52" stopColor="#1C69FF" /><stop offset="1" stopColor="#B04DFF" /></linearGradient></defs><path fill={`url(#${id})`} d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81" /></svg>;
};
const NotionLogo = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-agqc-strong, var(--ui-agq-ink, #000))` }}><path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z" /></svg>;
const GitHubLogo = () => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-agqc-strong, var(--ui-agq-ink, #181717))` }}><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" /></svg>;
const SlackLogo = () => <svg viewBox="0 0 49.883 49.877" fill="none" aria-hidden="true"><g transform="translate(0 0)"><path d="M18.3549 10.4784C15.4713 10.4784 13.1157 8.12279 13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V10.4784H18.3549Z" fill="#36C5F0" /><path d="M18.3575 13.12C21.2411 13.12 23.5967 15.4756 23.5967 18.3592C23.5967 21.2428 21.2411 23.5984 18.3575 23.5984H5.2392C2.35561 23.5984 0 21.2428 0 18.3592C0 15.4756 2.35561 13.12 5.2392 13.12H18.3575Z" fill="#36C5F0" /></g><g transform="translate(26.28 0)"><path d="M13.1244 18.3592C13.1244 15.4756 15.48 13.12 18.3636 13.12C21.2472 13.12 23.6028 15.4756 23.6028 18.3592C23.6028 21.2428 21.2472 23.5984 18.3636 23.5984H13.1244V18.3592Z" fill="#2EB67D" /><path d="M10.4785 18.3575C10.4785 21.2411 8.12286 23.5967 5.23927 23.5967C2.35568 23.5967 7.4362e-05 21.2411 7.4362e-05 18.3575V5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0C8.12286 0 10.4785 2.35561 10.4785 5.2392V18.3575Z" fill="#2EB67D" /></g><g transform="translate(0 26.28)"><path d="M10.4784 5.2392C10.4784 8.12279 8.12279 10.4784 5.2392 10.4784C2.35561 10.4784 0 8.12279 0 5.2392C0 2.35561 2.35561 0 5.2392 0H10.4784V5.2392Z" fill="#E01E5A" /><path d="M13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V18.3575C23.5941 21.2411 21.2385 23.5967 18.3549 23.5967C15.4713 23.5967 13.1157 21.2411 13.1157 18.3575V5.2392Z" fill="#E01E5A" /></g><g transform="translate(26.28 26.28)"><path d="M5.23927 13.1157C8.12286 13.1157 10.4785 15.4713 10.4785 18.3549C10.4785 21.2385 8.12286 23.5941 5.23927 23.5941C2.35568 23.5941 7.4362e-05 21.2385 7.4362e-05 18.3549V13.1157H5.23927Z" fill="#ECB22E" /><path d="M5.23927 10.4784C2.35568 10.4784 7.4362e-05 8.12279 7.4362e-05 5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0H18.3576C21.2412 0 23.5968 2.35561 23.5968 5.2392C23.5968 8.12279 21.2412 10.4784 18.3576 10.4784H5.23927Z" fill="#ECB22E" /></g></svg>;
const HubSpotLogo = () => <svg viewBox="0 0 24 24" fill="#FF7A59" aria-hidden="true"><path d="M18.164 7.93V5.084a2.198 2.198 0 001.267-1.978v-.067A2.2 2.2 0 0017.238.845h-.067a2.2 2.2 0 00-2.193 2.193v.067a2.196 2.196 0 001.252 1.973l.013.006v2.852a6.22 6.22 0 00-2.969 1.31l.012-.01-7.828-6.095A2.497 2.497 0 104.3 4.656l-.012.006 7.697 5.991a6.176 6.176 0 00-1.038 3.446c0 1.343.425 2.588 1.147 3.607l-.013-.02-2.342 2.343a1.968 1.968 0 00-.58-.095h-.002a2.033 2.033 0 102.033 2.033 1.978 1.978 0 00-.1-.595l.005.014 2.317-2.317a6.247 6.247 0 104.782-11.134l-.036-.005zm-.964 9.378a3.206 3.206 0 113.215-3.207v.002a3.206 3.206 0 01-3.207 3.207z" /></svg>;
const StripeLogo = () => <svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#635BFF" /><path fill="#fff" transform="translate(5 5) scale(0.5833)" d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z" /></svg>;
const DocsSearchIcon = () => <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ color: `#3f8f7f` }}><circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2.2" /><path d="M16 16L20 20" stroke="currentColor" strokeLinecap="round" strokeWidth="2.2" /></svg>;
const PostgresIcon = () => <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ color: `#336791` }}><ellipse cx="12" cy="6" rx="7.5" ry="3" stroke="currentColor" strokeWidth="2" /><path d="M4.5 6V18C4.5 19.66 7.86 21 12 21C16.14 21 19.5 19.66 19.5 18V6" stroke="currentColor" strokeWidth="2" /><path d="M4.5 12C4.5 13.66 7.86 15 12 15C16.14 15 19.5 13.66 19.5 12" stroke="currentColor" strokeWidth="2" /></svg>;
const GlobeIcon = () => <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ color: `#2f6bff` }}><circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" /><path d="M3.5 12H20.5M12 3.5C14.2 6 15.3 8.9 15.3 12C15.3 15.1 14.2 18 12 20.5C9.8 18 8.7 15.1 8.7 12C8.7 8.9 9.8 6 12 3.5Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="2" /></svg>;

type JobTemplate = { name: (n: number) => string; kind: QueueJobKind; detail: string; icon?: ReactNode; min: number; max: number };
const WORKERS: QueueWorker[] = [
  { id: `w1`, name: `Sonnet 5.5`, detail: `Worker 1`, icon: <ClaudeLogo /> },
  { id: `w2`, name: `GPT-6 Sol`, detail: `Worker 2`, icon: <OpenAILogo /> },
  { id: `w3`, name: `Gemini 3.8 Flash`, detail: `Worker 3`, icon: <GeminiLogo /> },
  { id: `w4`, name: `Haiku 5`, detail: `Worker 4`, icon: <ClaudeLogo /> },
  { id: `w5`, name: `GPT-6 mini`, detail: `Worker 5`, icon: <OpenAILogo /> },
  { id: `w6`, name: `Gemini 3.8 Pro`, detail: `Worker 6`, icon: <GeminiLogo /> },
];
const LLM_JOBS: JobTemplate[] = [
  { name: (n: number) => `Summarize ticket #${4821 + n}`, kind: `llm`, detail: `Zendesk`, min: 1.6, max: 3 },
  { name: (n: number) => `Draft reply \u2013 ${[`Acme`, `Globex`, `Initech`, `Umbrella`, `Hooli`][n % 5]}`, kind: `llm`, detail: `Support inbox`, min: 1.8, max: 3.2 },
  { name: () => `Classify 12 support emails`, kind: `llm`, detail: `Gmail`, min: 1.6, max: 2.6 },
  { name: () => `Translate release notes`, kind: `llm`, detail: `DE, FR, JA`, min: 2, max: 3.2 },
  { name: (n: number) => `Write PR description #${470 + n % 30}`, kind: `llm`, detail: `GitHub`, min: 1.6, max: 2.6 },
  { name: (n: number) => `Extract invoice fields #${2190 + n % 40}`, kind: `llm`, detail: `PDF`, min: 1.6, max: 2.8 },
  { name: (n: number) => `Score lead \u2013 ${[`Northwind`, `Contoso`, `Fabrikam`, `Tailspin`][n % 4]}`, kind: `llm`, detail: `HubSpot`, min: 1.6, max: 2.4 },
];
const TOOL_JOBS: JobTemplate[] = [
  { name: () => `Scrape pricing page`, kind: `tool`, detail: `acme.com/pricing`, icon: <GlobeIcon />, min: 0.8, max: 1.6 },
  { name: () => `Embed 240 docs`, kind: `tool`, detail: `pgvector`, icon: <PostgresIcon />, min: 1.2, max: 1.6 },
  { name: () => `Sync HubSpot deals`, kind: `tool`, detail: `HubSpot`, icon: <HubSpotLogo />, min: 0.7, max: 1.4 },
  { name: () => `Post digest to #support`, kind: `tool`, detail: `Slack`, icon: <SlackLogo />, min: 0.7, max: 1.1 },
  { name: (n: number) => `Open PR #${482 + n % 20}`, kind: `tool`, detail: `GitHub`, icon: <GitHubLogo />, min: 0.8, max: 1.4 },
  { name: () => `Update roadmap page`, kind: `tool`, detail: `Notion`, icon: <NotionLogo />, min: 0.7, max: 1.2 },
  { name: () => `Search docs: refunds`, kind: `tool`, detail: `Docs`, icon: <DocsSearchIcon />, min: 0.7, max: 1.1 },
];
const AGENT_JOBS: JobTemplate[] = [
  { name: () => `Run eval suite`, kind: `agent`, detail: `214 cases`, min: 3.2, max: 4.6 },
  { name: () => `Research competitor pricing`, kind: `agent`, detail: `Researcher`, min: 3.4, max: 4.8 },
  { name: () => `Triage new GitHub issues`, kind: `agent`, detail: `Triage agent`, icon: <GitHubLogo />, min: 3.2, max: 4.4 },
];

const CYCLE = 34000;
const LIMIT_AT = 7000;
const LIMIT_FOR = 9000;
const WINDOW = 96000;
const WARMUP = 106000; // simulated before the first paint, so the chart starts full
const COOLDOWN = 300; // a worker rests this long before it takes the next job

type SimJob = QueueJob & { dur: number; prog: number; flaky?: boolean; fails?: boolean };
type Sim = {
  t: number;
  jobs: SimJob[];
  workers: QueueWorker[];
  free: Map<string, number>;
  limits: QueueRateLimit[];
  paused: boolean;
  done: number;
  failed: number;
  next: number;
  seq: number;
  rng: () => number;
  fired: Set<string>;
};

/** Seeded random numbers (mulberry32), so the demo plays the same every time. */
const seeded = (seed: number) => () => {
  seed = (seed + 1831565813) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const enqueue = (sim: Sim, tpl: JobTemplate, extra: Partial<SimJob> = {}) => {
  const n = ++sim.seq;
  const dur = (tpl.min + sim.rng() * (tpl.max - tpl.min)) * 1000;
  sim.jobs.push({ id: `j${n}`, name: tpl.name(n), kind: tpl.kind, detail: tpl.detail, icon: tpl.icon, status: "queued", enqueuedAt: sim.t, estimate: dur, dur, prog: 0, attempt: 1, maxAttempts: 3, ...extra });
};

const pick = (sim: Sim) => {
  const r = sim.rng();
  const pool = r < 0.45 ? LLM_JOBS : r < 0.86 ? TOOL_JOBS : AGENT_JOBS;
  return pool[Math.floor(sim.rng() * pool.length)];
};

const rankOf = (job: QueueJob) => (job.priority === "high" ? 0 : job.priority === "low" ? 2 : 1);

const advance = (sim: Sim, dt: number) => {
  sim.t += dt;
  const phase = sim.t % CYCLE;
  const cycle = Math.floor(sim.t / CYCLE);
  const once = (key: string, at: number, fn: () => void) => {
    if (phase < at || sim.fired.has(`${cycle}:${key}`)) return;
    sim.fired.add(`${cycle}:${key}`);
    fn();
  };
  once("batch", 1000, () => {
    for (let i = 1; i <= 5; i++) enqueue(sim, { ...TOOL_JOBS[1], name: () => `Embed 240 docs · ${i}/5` });
  });
  once("vip", 3500, () => enqueue(sim, { ...LLM_JOBS[1], name: () => "Draft reply – Acme VIP", detail: "Enterprise SLA" }, { priority: "high" }));
  once("limit", LIMIT_AT, () => sim.limits.push({ from: sim.t, until: sim.t + LIMIT_FOR, label: "Token limit 2M/min" }));
  once("fanout", 10500, () => {
    for (let i = 1; i <= 6; i++) enqueue(sim, { ...LLM_JOBS[2], name: () => `Classify support emails · ${i}/6` });
  });
  once("flaky", 19000, () => enqueue(sim, TOOL_JOBS[0], { flaky: true }));
  once("refund", 25000, () =>
    enqueue(sim, { name: () => "Refund order #1193", kind: "tool", detail: "Stripe", icon: <StripeLogo />, min: 1, max: 1.3 }, { fails: true, maxAttempts: 1 }),
  );
  const rate = phase < 16000 ? 1.25 : 0.62;
  while (sim.t >= sim.next) {
    enqueue(sim, pick(sim));
    sim.next += ((0.3 + sim.rng() * 1.4) * 1000) / rate;
  }
  if (!sim.limits.some((l) => l.from <= sim.t && sim.t < l.until)) {
    for (const job of sim.jobs) {
      if (job.status !== "running") continue;
      job.prog = Math.min(1, job.prog + dt / job.dur);
      job.progress = job.prog;
      if (job.prog < 1) continue;
      const worker = job.worker!;
      if (job.flaky && job.attempt === 1) {
        Object.assign(job, { status: "queued", attempt: 2, enqueuedAt: sim.t, startedAt: undefined, worker: undefined, prog: 0, progress: 0, error: "Attempt 1: 504 Gateway Timeout from acme.com" });
        sim.free.set(worker, sim.t + 400);
      } else if (job.fails) {
        Object.assign(job, { status: "failed", endedAt: sim.t, error: "The card issuer declined the refund – payments are never retried" });
        sim.failed++;
        sim.free.set(worker, sim.t + 400);
      } else {
        Object.assign(job, { status: "done", endedAt: sim.t, error: undefined });
        sim.done++;
        sim.free.set(worker, sim.t);
      }
    }
    if (!sim.paused) {
      const queue = sim.jobs.filter((j) => j.status === "queued").sort((a, b) => rankOf(a) - rankOf(b) || a.enqueuedAt - b.enqueuedAt);
      for (const w of sim.workers) {
        if (sim.jobs.some((j) => j.status === "running" && j.worker === w.id) || sim.t - (sim.free.get(w.id) ?? 0) < COOLDOWN) continue;
        const job = queue.shift();
        if (!job) break;
        Object.assign(job, { status: "running", worker: w.id, startedAt: sim.t, prog: 0, progress: 0 });
      }
    }
  }
  if (sim.jobs.length > 40 && sim.seq % 8 == 0) sim.jobs = sim.jobs.filter((j) => j.endedAt === undefined || j.endedAt > sim.t - WINDOW - 4000);
  sim.limits = sim.limits.filter((l) => l.until > sim.t - WINDOW - 4000);
};

const createSim = () => {
  const sim: Sim = { t: 0, jobs: [], workers: WORKERS.slice(0, 4), free: new Map(), limits: [], paused: false, done: 0, failed: 0, next: 400, seq: 0, rng: seeded(7), fired: new Set() };
  for (let t = 0; t < WARMUP; t += 50) advance(sim, 50);
  return sim;
};

function DemoBody() {
  const simRef = useRef<Sim | null>(null);
  simRef.current ||= createSim();
  const rootRef = useRef<HTMLDivElement>(null);
  const [, rerender] = useState(0);
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let visible = true;
    let lastPaint = 0;
    const step = (time: number) => {
      const sim = simRef.current!;
      let left = Math.min(250, time - last);
      for (last = time; left > 0; ) {
        const d = Math.min(50, left);
        advance(sim, d);
        left -= d;
      }
      if (time - lastPaint >= 32) {
        lastPaint = time;
        rerender((n) => n + 1);
      }
      frame = requestAnimationFrame(step);
    };
    const restart = () => {
      cancelAnimationFrame(frame);
      if (visible && !document.hidden) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      restart();
    });
    if (rootRef.current) io.observe(rootRef.current);
    document.addEventListener("visibilitychange", restart);
    restart();
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      document.removeEventListener("visibilitychange", restart);
    };
  }, []);
  const sim = simRef.current;
  return (
    <div ref={rootRef} className="agq-demo" style={{ display: "grid", gridTemplateColumns: "minmax(0, 860px)", justifyContent: "center", width: "100%" }}>
      <AgentQueue
        jobs={sim.jobs.map(({ dur, prog, flaky, fails, ...job }) => job)}
        workers={sim.workers}
        now={sim.t}
        rateLimits={sim.limits}
        paused={sim.paused}
        onPausedChange={(p) => {
          sim.paused = p;
          rerender((n) => n + 1);
        }}
        onConcurrencyChange={(count) => {
          if (count > sim.workers.length) sim.workers = WORKERS.slice(0, count);
          else {
            const removed = sim.workers[sim.workers.length - 1];
            for (const job of sim.jobs)
              if (job.status === "running" && job.worker === removed.id) Object.assign(job, { status: "queued", worker: undefined, startedAt: undefined, prog: 0, progress: 0 });
            sim.workers = sim.workers.slice(0, count);
          }
          rerender((n) => n + 1);
        }}
        maxConcurrency={WORKERS.length}
        onPromote={(job) => {
          const found = sim.jobs.find((j) => j.id === job.id);
          if (found) found.priority = "high";
        }}
        onCancel={(job) => {
          const found = sim.jobs.find((j) => j.id === job.id);
          if (found?.worker) sim.free.set(found.worker, sim.t);
          sim.jobs = sim.jobs.filter((j) => j.id !== job.id);
        }}
        backpressure={12}
        window={WINDOW}
        totals={{ done: sim.done, failed: sim.failed }}
        name="agent-jobs"
      />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .agq-demo{box-sizing:border-box;align-self:start;margin-top:40px;padding-inline:24px}@media (width<=760px){.stage .agq-demo{margin-top:84px;padding-inline:0}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-agent-queue" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
