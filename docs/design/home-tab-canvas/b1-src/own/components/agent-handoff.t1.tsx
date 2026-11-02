// Agent Handoff, template 1: affectUI's Agent Handoff (clean style), ported one to one.
// Multi-agent relay diagram showing agents, handoff lanes between them, lost context items with why + restore, and drag/double-click task forwarding.
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

export type HandoffItemKind = "file" | "source" | "fact" | "decision" | "note";

export type HandoffItem = {
  id: string;
  label: string;
  kind?: HandoffItemKind;
  lost?: boolean;
  why?: string;
};

export type Handoff = {
  id: string;
  from: string;
  to: string;
  task: string;
  items: HandoffItem[];
};

export type HandoffAgent = {
  id: string;
  name: string;
  model?: string;
  avatar?: ReactNode | false;
  description?: string;
  cost?: number;
};

export type HandoffTool = {
  id: string;
  name: string;
  logo?: ReactNode;
  detail?: string | number;
};

export type HandoffTaskStatus = "todo" | "working" | "done" | "warning";

export type HandoffTask = {
  id: string;
  title: string;
  description?: string;
  logo?: ReactNode;
  status: HandoffTaskStatus;
  agent?: string;
  note?: string;
  tools?: HandoffTool[];
};

export type AgentHandoffProps = {
  agents: HandoffAgent[];
  handoffs: Handoff[];
  tasks?: HandoffTask[];
  onAssign?: (task: HandoffTask, agent: HandoffAgent) => void;
  onRestore?: (handoff: Handoff, item: HandoffItem) => void;
  className?: string;
};

const icon12 = (children: ReactNode) => (
  <svg
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

const KIND_ICON: Record<HandoffItemKind, ReactNode> = {
  file: icon12(<path d="M7 1.5H3.5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1V4Zm0 0V4h2.5" />),
  source: icon12(
    <path d="M5 7a1.8 1.8 0 0 0 2.6 0l1.4-1.4a1.8 1.8 0 0 0-2.6-2.6l-.4.4M7 5a1.8 1.8 0 0 0-2.6 0L3 6.4A1.8 1.8 0 0 0 5.6 9l.4-.4" />,
  ),
  fact: icon12(<path d="M2.5 9.5v-3M5 9.5v-6M7.5 9.5V5M10 9.5V2.5" />),
  decision: icon12(<path d="m3 6.2 2 2L9.2 4" />),
  note: icon12(<path d="M2.5 3h7M2.5 6h7M2.5 9h4" />),
};

const LostIcon = () =>
  icon12(
    <>
      <circle cx="6" cy="6" r="4" />
      <path d="m3.2 8.8 5.6-5.6" />
    </>,
  );

const SpinIcon = () => (
  <svg viewBox="0 0 12 12" fill="none" aria-hidden="true" className="ui-ahc__spin">
    <circle cx="6" cy="6" r="4.25" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" />
    <path d="M6 1.75A4.25 4.25 0 0 1 10.25 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const STATUS_WORD: Record<"idle" | "working", string> = {
  idle: "Idle",
  working: "Working",
};

const SparkIcon = () => (
  <svg viewBox="0 0 14 14" aria-hidden="true">
    <path d="M7 1.2c.4 2.9 1.9 4.4 4.8 4.8-2.9.4-4.4 1.9-4.8 4.8C6.6 7.9 5.1 6.4 2.2 6 5.1 5.6 6.6 4.1 7 1.2Z" fill="currentColor" />
    <circle cx="11.6" cy="11.4" r="1.1" fill="currentColor" opacity="0.55" />
  </svg>
);

const TaskStateIcon = ({ status }: { status: HandoffTaskStatus }) => (
  <span className="ui-ahc__state-icon" data-status={status} aria-hidden="true">
    {status === "todo" && (
      <svg viewBox="0 0 12 12">
        <circle cx="6" cy="6" r="4.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M6 1.6a4.4 4.4 0 0 1 0 8.8Z" fill="currentColor" />
      </svg>
    )}
    {status === "working" && (
      <svg viewBox="0 0 12 12" className="ui-ahc__spin">
        <circle cx="6" cy="6" r="4.6" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.6" />
        <path d="M6 1.4a4.6 4.6 0 0 1 4.6 4.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    )}
    {status === "warning" && (
      <svg viewBox="0 0 12 12">
        <path d="M6 1.6 11 10.2H1L6 1.6Z" fill="currentColor" />
      </svg>
    )}
    {status === "done" && (
      <svg viewBox="0 0 12 12">
        <circle cx="6" cy="6" r="3.4" fill="currentColor" />
      </svg>
    )}
  </span>
);

const TASK_STATE_LABEL: Record<"todo" | "done" | "warning", string> = {
  todo: "Ready",
  done: "Done",
  warning: "Needs attention",
};

const ArrowIcon = () => icon12(<path d="M2 6h7M7 3.5 9.5 6 7 8.5" />);

function Swap({ id, className, children }: { id: string; className?: string; children: ReactNode }) {
  const prev = useRef({ id, node: children });
  const [leaving, setLeaving] = useState<{ id: string; node: ReactNode } | null>(null);
  if (prev.current.id !== id && leaving?.id !== prev.current.id) setLeaving(prev.current);
  useLayoutEffect(() => {
    prev.current = { id, node: children };
  });
  return (
    <span className={["ui-ahc__swap", className].filter(Boolean).join(" ")}>
      {leaving && (
        <span
          key={`out-${leaving.id}`}
          className="ui-ahc__swap-layer"
          data-leaving=""
          aria-hidden="true"
          onAnimationEnd={(e) => e.target === e.currentTarget && setLeaving(null)}
        >
          {leaving.node}
        </span>
      )}
      <span key={id} className="ui-ahc__swap-layer" data-coming={leaving ? "" : undefined}>
        {children}
      </span>
    </span>
  );
}

const USD_2 = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });
const USD_3 = new Intl.NumberFormat("en", { style: "currency", currency: "USD", minimumFractionDigits: 3, maximumFractionDigits: 3 });
const USD_COMPACT = new Intl.NumberFormat("en", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });

const formatCost = (v: unknown): string | null =>
  typeof v !== "number" || !Number.isFinite(v) || v < 0
    ? null
    : v > 0 && v < 0.001
      ? "<$0.001"
      : v < 0.01
        ? USD_3.format(v)
        : v >= 1e4
          ? USD_COMPACT.format(v)
          : USD_2.format(v);

const NUM = new Intl.NumberFormat("en");
const capNum = (n: number): string => (n > 999 ? "999+" : NUM.format(n));

const graphemes = (str: string): string[] =>
  typeof Intl.Segmenter === "function" ? Array.from(new Intl.Segmenter().segment(str), (x) => x.segment) : Array.from(str);

const firstInitial = (name: string): string => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (graphemes(words.find((w) => /^[\p{L}\p{N}]/u.test(w)) ?? words[0] ?? "")[0] ?? "").toUpperCase();
};

const VALID_STATUSES: HandoffTaskStatus[] = ["todo", "working", "done", "warning"];
const normTaskStatus = (s: unknown): HandoffTaskStatus => (VALID_STATUSES.includes(s as HandoffTaskStatus) ? (s as HandoffTaskStatus) : "todo");

const withKeys = <T extends { id?: unknown }>(list: T[] | undefined) => {
  const seen = new Map<string, number>();
  return (Array.isArray(list) ? list : [])
    .filter((item): item is T => !!item && typeof item === "object")
    .map((item) => {
      const id = String(item.id ?? "");
      const count = seen.get(id) ?? 0;
      seen.set(id, count + 1);
      return { ...item, id, key: count ? `${id}#${count}` : id, src: item };
    });
};

function Face({ avatar, name, className }: { avatar?: ReactNode | false; name: string; className: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={className} aria-hidden="true" onErrorCapture={() => setFailed(true)}>
      {avatar != null && avatar !== false && !failed ? avatar : firstInitial(name)}
    </span>
  );
}

const CORNER_R = 10;
const STREAK_COUNT = 16;
const STREAK_HOLD_MS = 850;
const STREAK_SHIFT = 3;

type LineGeom = {
  i: number;
  into: string;
  on: string;
  inLen: number;
  onLen: number;
  dots: Array<[number, number]>;
};

export function AgentHandoff({
  agents,
  handoffs,
  tasks,
  onAssign,
  onRestore,
  className,
}: AgentHandoffProps) {
  const normAgents = withKeys(agents).map((a) => ({
    ...a,
    name: String(a.name ?? "").trim() || a.id || "Agent",
  }));

  const normHandoffs = withKeys(handoffs).map((h) => ({
    ...h,
    from: String(h.from ?? ""),
    to: String(h.to ?? ""),
    task: String(h.task ?? ""),
    items: (Array.isArray(h.items) ? h.items : []).filter((it): it is HandoffItem => !!it && typeof it === "object"),
  }));

  const normTasks = (Array.isArray(tasks) ? tasks : [])
    .filter((t): t is HandoffTask => !!t && typeof t === "object")
    .map((t) => ({
      ...t,
      status: normTaskStatus(t.status),
      title: String(t.title ?? ""),
      tools: (Array.isArray(t.tools) ? t.tools : []).filter((tl): tl is HandoffTool => !!tl && typeof tl === "object"),
    }));

  const [openLostKey, setOpenLostKey] = useState<string | null>(null);
  const [holding, setHolding] = useState<{ hand: string; task: string; after: number } | null>(null);
  const [overAgentKey, setOverAgentKey] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const agentEls = useRef(new Map<string, HTMLDivElement>());
  const colEls = useRef(new Map<number, HTMLElement>());
  const [lines, setLines] = useState<LineGeom[]>([]);

  const agentCount = normAgents.length;
  const seenKeys = useRef(new Set(normHandoffs.map((h) => h.key)));
  const [inflightKeys, setInflightKeys] = useState<string[]>([]);
  const newKeys = normHandoffs.filter((h) => !seenKeys.current.has(h.key)).map((h) => h.key);
  const transitSet = new Set([...inflightKeys, ...newKeys]);

  useLayoutEffect(() => {
    if (newKeys.length) {
      newKeys.forEach((k) => seenKeys.current.add(k));
      setInflightKeys((prev) => [...prev, ...newKeys]);
      window.setTimeout(() => setInflightKeys((prev) => prev.filter((k) => !newKeys.includes(k))), STREAK_HOLD_MS);
    }
  });

  const latestBetween = normAgents
    .slice(0, -1)
    .map((a, idx) => [...normHandoffs].reverse().find((h) => h.from === a.id && h.to === normAgents[idx + 1].id));

  const workingTaskFor = (agent: { id: string }) => normTasks.find((t) => t.status === "working" && t.agent === agent.id);
  const taskByTitle = (title: string) => normTasks.find((t) => t.title === title);

  const [openCardKey, setOpenCardKey] = useState<string | null>(null);
  const [peekAgentKey, setPeekAgentKey] = useState<string | null>(null);

  useEffect(() => {
    if (!peekAgentKey) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!agentEls.current.get(peekAgentKey)?.contains(e.target as Node)) setPeekAgentKey(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPeekAgentKey(null);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [peekAgentKey]);

  const cardEls = useRef(new Map<string, HTMLLIElement>());
  const prevTops = useRef(new Map<string, number>());
  const prevOrderSig = useRef("");

  useLayoutEffect(() => {
    const sig = normHandoffs
      .filter((h) => !transitSet.has(h.key))
      .map((h) => h.key)
      .join();
    const changed = sig !== prevOrderSig.current;
    prevOrderSig.current = sig;
    const nextTops = new Map<string, number>();
    cardEls.current.forEach((el, key) => {
      const top = el.offsetTop;
      nextTops.set(key, top);
      const oldTop = prevTops.current.get(key);
      if (changed && oldTop != null && oldTop !== top) {
        el.animate([{ transform: `translateY(${oldTop - top}px)` }, { transform: "none" }], {
          duration: 480,
          easing: "cubic-bezier(0.32, 0.72, 0.24, 1)",
        });
      }
    });
    prevTops.current = nextTops;
  });

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => {
      const rootRect = root.getBoundingClientRect();
      const scale = rootRect.width / (root.offsetWidth || 1);
      const box = (el: HTMLElement) => {
        const r = el.getBoundingClientRect();
        return {
          x: (r.left - rootRect.left) / scale,
          y: (r.top - rootRect.top) / scale,
          w: r.width / scale,
          h: r.height / scale,
        };
      };
      const next: LineGeom[] = [];
      for (let i = 0; i < agentCount - 1; i++) {
        const fromEl = agentEls.current.get(normAgents[i].key);
        const toEl = agentEls.current.get(normAgents[i + 1].key);
        const colEl = colEls.current.get(i);
        if (!fromEl || !toEl || !colEl) continue;
        const a = box(fromEl);
        const b = box(toEl);
        const c = box(colEl);
        const x1 = a.x + a.w / 2;
        const y1 = a.y + a.h;
        const x2 = b.x + b.w / 2;
        const y2 = b.y + b.h;
        const cy = c.y;
        const midY = Math.round(y1 + (cy - y1) / 2);
        const cxIn = c.x + c.w / 2 - 14;
        const cxOut = c.x + c.w / 2 + 14;

        const pathD = (sx: number, sy: number, ex: number, ey: number) => {
          const dx = ex - sx;
          if (Math.abs(dx) < 2) return `M${sx} ${sy}V${ey}`;
          const r = Math.max(0, Math.min(CORNER_R, Math.abs(dx) / 2, Math.abs(midY - sy) - 1, Math.abs(ey - midY) - 1));
          const sxDir = Math.sign(dx);
          const syDir = Math.sign(midY - sy);
          const eyDir = Math.sign(ey - midY);
          return `M${sx} ${sy}V${midY - syDir * r}Q${sx} ${midY} ${sx + sxDir * r} ${midY}H${ex - sxDir * r}Q${ex} ${midY} ${ex} ${midY + eyDir * r}V${ey}`;
        };
        const pathLen = (sx: number, sy: number, ex: number, ey: number) =>
          Math.abs(midY - sy) + Math.abs(ex - sx) + Math.abs(ey - midY);

        next.push({
          i,
          into: pathD(x1, y1, cxIn, cy),
          on: pathD(cxOut, cy, x2, y2),
          inLen: pathLen(x1, y1, cxIn, cy),
          onLen: pathLen(cxOut, cy, x2, y2),
          dots: [
            [x1, y1],
            [x2, y2],
            [cxIn, cy],
            [cxOut, cy],
          ],
        });
      }
      setLines((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    return () => ro.disconnect();
  }, [agentCount, normAgents.map((a) => a.key).join()]);

  const renderStreaks = (d: string, len: number, delayed?: boolean) =>
    Array.from({ length: STREAK_COUNT }, (_, idx) => (
      <path
        key={idx}
        className="ui-ahc__streak"
        data-on={delayed ? "" : undefined}
        d={d}
        style={
          {
            "--len": `${len}px`,
            "--shift": `${idx * STREAK_SHIFT}px`,
            "--o": Math.max(0.06, 1 - Math.abs((2 * idx) / 15 - 1)).toFixed(2),
          } as CSSProperties
        }
      />
    ));

  type DragState = {
    hand: string;
    task: string;
    after: number;
    title: string;
    logo?: ReactNode;
    sx: number;
    sy: number;
    dx: number;
    dy: number;
    w: number;
    x?: number;
    y?: number;
  };

  const [carrying, setCarrying] = useState<DragState | null>(null);
  const downInfo = useRef<DragState | null>(null);
  const dragLive = useRef<DragState | null>(null);
  const didDrag = useRef(false);

  const activeHold = carrying ?? holding;
  const canDropAt = (agentIdx: number) => !activeHold || agentIdx > activeHold.after;

  const assignTask = (taskId: string, targetAgent: (typeof normAgents)[number], afterIdx: number) => {
    const rawTask = (Array.isArray(tasks) ? tasks : []).find((t) => t && t.id === taskId);
    if (rawTask && normAgents.findIndex((a) => a.key === targetAgent.key) > afterIdx) {
      onAssign?.(rawTask, targetAgent.src);
    }
    setHolding(null);
    setOverAgentKey(null);
  };

  const onCardPointerDown = (e: ReactPointerEvent<HTMLButtonElement>, handKey: string, task: HandoffTask, colIdx: number) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    didDrag.current = false;
    const rect = e.currentTarget.getBoundingClientRect();
    downInfo.current = {
      hand: handKey,
      task: task.id,
      after: colIdx,
      title: task.title,
      logo: task.logo,
      sx: e.clientX,
      sy: e.clientY,
      dx: e.clientX - rect.left,
      dy: e.clientY - rect.top,
      w: rect.width,
    };
  };

  const agentUnderPoint = (clientX: number, clientY: number, afterIdx: number) => {
    const el = document.elementFromPoint(clientX, clientY)?.closest(".ui-ahc__agent") as HTMLElement | null;
    const idx = el && rootRef.current?.contains(el) ? Number(el.dataset.i) : -1;
    return idx > afterIdx ? normAgents[idx] : undefined;
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const start = downInfo.current;
      if (!start || (!dragLive.current && Math.hypot(e.clientX - start.sx, e.clientY - start.sy) < 5)) return;
      const cur = { ...start, x: e.clientX, y: e.clientY };
      dragLive.current = cur;
      didDrag.current = true;
      setCarrying(cur);
      setOverAgentKey(agentUnderPoint(e.clientX, e.clientY, start.after)?.key ?? null);
    };
    const onUp = (e: PointerEvent) => {
      const live = dragLive.current;
      downInfo.current = null;
      dragLive.current = null;
      if (!live) return;
      const target = agentUnderPoint(e.clientX, e.clientY, live.after);
      if (target) assignTask(live.task, target, live.after);
      setCarrying(null);
      setOverAgentKey(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        downInfo.current = null;
        dragLive.current = null;
        setCarrying(null);
        setOverAgentKey(null);
        setHolding(null);
      }
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
      document.removeEventListener("keydown", onKey);
    };
  });

  return (
    <div
      ref={rootRef}
      className={["ui-ahc", className].filter(Boolean).join(" ")}
      style={{ "--n": agentCount } as CSSProperties}
      data-holding={holding ? "" : undefined}
      data-carrying={carrying ? "" : undefined}
    >
      <style href="ui-agent-handoff-clean" precedence="default">
        {STYLE_CSS}
      </style>
      {normAgents.length === 0 && <p className="ui-ahc__none">No agents yet</p>}
      {carrying && rootRef.current && (
        <div
          className="ui-ahc__ghost"
          aria-hidden="true"
          style={{
            left: (carrying.x ?? 0) - carrying.dx - rootRef.current.getBoundingClientRect().left,
            top: (carrying.y ?? 0) - carrying.dy - rootRef.current.getBoundingClientRect().top,
            width: carrying.w,
          }}
        >
          <span className="ui-ahc__card-mark">{carrying.logo ?? <SparkIcon />}</span>
          <span className="ui-ahc__card-title">{carrying.title}</span>
        </div>
      )}

      <svg className="ui-ahc__lines" aria-hidden="true">
        {lines.map((ln) => (
          <g key={ln.i} data-passed={latestBetween[ln.i] ? "" : undefined}>
            <path className="ui-ahc__line" d={ln.into} />
            <path className="ui-ahc__line" d={ln.on} />
            {latestBetween[ln.i] && (
              <g key={latestBetween[ln.i]!.key} className="ui-ahc__light">
                {renderStreaks(ln.into, ln.inLen)}
                {renderStreaks(ln.on, ln.onLen, true)}
              </g>
            )}
          </g>
        ))}
      </svg>

      <div className="ui-ahc__flow">
        {normAgents.map((agent, idx) => {
          const curTask = workingTaskFor(agent);
          const status: "working" | "idle" = curTask ? "working" : "idle";
          const displayTask = curTask ?? (idx === 0 ? normTasks.find((t) => t.status === "todo") : undefined);
          const peeking = peekAgentKey === agent.key && !!displayTask;
          const costStr = agent.cost == null ? null : formatCost(agent.cost);
          const todoQueue = idx === 0 ? normTasks.filter((t) => t.status === "todo") : [];

          return (
            <div
              key={agent.key}
              ref={(el) => {
                if (el) agentEls.current.set(agent.key, el);
                else agentEls.current.delete(agent.key);
              }}
              className="ui-ahc__agent"
              style={{ "--c": idx * 2 + 1 } as CSSProperties}
              data-status={status}
              data-over={overAgentKey === agent.key ? "" : undefined}
              data-i={idx}
              data-blocked={activeHold && !canDropAt(idx) ? "" : undefined}
              data-peek={peeking ? "" : undefined}
              role="button"
              tabIndex={0}
              aria-label={holding ? `Give the task to ${agent.name}` : `${agent.name}${displayTask ? ` – ${displayTask.title}` : ""}`}
              aria-expanded={holding ? undefined : peeking}
              onClick={() =>
                holding
                  ? canDropAt(idx) && assignTask(holding.task, agent, holding.after)
                  : displayTask && setPeekAgentKey(peeking ? null : agent.key)
              }
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                  e.preventDefault();
                  e.currentTarget.click();
                }
              }}
            >
              <span className="ui-ahc__top">
                <Face className="ui-ahc__face" avatar={agent.avatar} name={agent.name} />
                <span className="ui-ahc__who">
                  <span className="ui-ahc__name" dir="auto" title={agent.name}>
                    {agent.name}
                  </span>
                  {agent.model && (
                    <span className="ui-ahc__model" dir="auto" title={String(agent.model)}>
                      {agent.model}
                    </span>
                  )}
                </span>
                {costStr && (
                  <span
                    className="ui-ahc__cost"
                    data-live={curTask ? "" : undefined}
                    title={`Cost so far: ${USD_2.format(agent.cost!)}`}
                  >
                    {costStr}
                  </span>
                )}
                <span className="ui-ahc__status" data-status={status}>
                  {status === "working" && <SpinIcon />}
                  <Swap id={status} className="ui-ahc__status-word">
                    {STATUS_WORD[status]}
                  </Swap>
                </span>
              </span>

              {agent.description && (
                <span className="ui-ahc__desc" dir="auto" title={String(agent.description)}>
                  {agent.description}
                </span>
              )}

              <span className="ui-ahc__now">
                <Swap id={curTask ? `now-${curTask.id}` : todoQueue.length ? `next-${todoQueue[0].id}` : "idle"}>
                  {curTask ? (
                    <>
                      {curTask.logo && <span className="ui-ahc__logo">{curTask.logo}</span>}
                      <span className="ui-ahc__now-task" dir="auto" title={curTask.title}>
                        {curTask.title}
                      </span>
                      {curTask.note && (
                        <span className="ui-ahc__now-note ui-ahc__shine" dir="auto" title={curTask.note}>
                          {curTask.note}
                        </span>
                      )}
                    </>
                  ) : todoQueue.length ? (
                    <>
                      <span className="ui-ahc__now-idle">Up next</span>
                      {todoQueue[0].logo && <span className="ui-ahc__logo">{todoQueue[0].logo}</span>}
                      <span className="ui-ahc__now-task" dir="auto" title={todoQueue[0].title}>
                        {todoQueue[0].title}
                      </span>
                      {todoQueue.length > 1 && (
                        <span className="ui-ahc__now-more" title={`${NUM.format(todoQueue.length - 1)} more`}>
                          +{capNum(todoQueue.length - 1)}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="ui-ahc__now-idle">Ready for a task</span>
                  )}
                </Swap>
              </span>

              {peeking && displayTask && (
                <div className="ui-ahc__peek" role="dialog" aria-label={displayTask.title} onClick={(e) => e.stopPropagation()}>
                  <span className="ui-ahc__peek-head">
                    {displayTask.logo && <span className="ui-ahc__logo">{displayTask.logo}</span>}
                    <span className="ui-ahc__peek-title" dir="auto" title={displayTask.title}>
                      {displayTask.title}
                    </span>
                    <button type="button" className="ui-ahc__peek-x" aria-label="Close" onClick={() => setPeekAgentKey(null)}>
                      {icon12(<path d="m3.5 3.5 5 5m0-5-5 5" />)}
                    </button>
                  </span>
                  <span className="ui-ahc__peek-state">
                    {curTask ? <span className="ui-ahc__shine">{curTask.note ?? "Working"}</span> : "Up next"}
                  </span>
                  <div className="ui-ahc__peek-body">
                    {displayTask.description && <p className="ui-ahc__peek-desc">{displayTask.description}</p>}
                    {!!displayTask.tools?.length && (
                      <>
                        <span className="ui-ahc__peek-label">Tools</span>
                        <ul className="ui-ahc__tools">
                          {displayTask.tools.map((tl, tIdx) => (
                            <li key={tIdx} className="ui-ahc__tool">
                              <span className="ui-ahc__logo">{tl.logo ?? <SparkIcon />}</span>
                              <span className="ui-ahc__tool-name" dir="auto" title={tl.name}>
                                {tl.name}
                              </span>
                              {tl.detail && (
                                <span className="ui-ahc__tool-detail" title={String(tl.detail)}>
                                  {tl.detail}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}

        {normAgents.slice(0, -1).map((fromAgent, colIdx) => {
          const toAgent = normAgents[colIdx + 1];
          const colHandoffs = normHandoffs
            .filter((h) => h.from === fromAgent.id && h.to === toAgent.id && !transitSet.has(h.key))
            .reverse();

          return (
            <section
              key={`p-${colIdx}`}
              ref={(el) => {
                if (el) colEls.current.set(colIdx, el);
                else colEls.current.delete(colIdx);
              }}
              className="ui-ahc__col"
              style={{ "--c": colIdx * 2 + 2 } as CSSProperties}
              aria-label={`Handed from ${fromAgent.name} to ${toAgent.name}`}
            >
              <span className="ui-ahc__col-head">
                <span className="ui-ahc__col-who" title={`${fromAgent.name} → ${toAgent.name}`}>
                  <Face className="ui-ahc__col-face" avatar={fromAgent.avatar} name={fromAgent.name} />
                  <span className="ui-ahc__col-name" dir="auto">
                    {fromAgent.name}
                  </span>
                  <span className="ui-ahc__col-arrow">
                    <ArrowIcon />
                  </span>
                  <Face className="ui-ahc__col-face" avatar={toAgent.avatar} name={toAgent.name} />
                  <span className="ui-ahc__col-name" dir="auto">
                    {toAgent.name}
                  </span>
                </span>
                <span className="ui-ahc__lane-n" title={colHandoffs.length > 999 ? NUM.format(colHandoffs.length) : undefined}>
                  {capNum(colHandoffs.length)}
                </span>
              </span>

              <ul className="ui-ahc__cards">
                {colHandoffs.map((h) => {
                  const taskObj = taskByTitle(h.task);
                  const keptItems = h.items.filter((it) => !it.lost);
                  const lostItems = h.items.filter((it) => it.lost);
                  const isOpen = openCardKey === h.key;
                  const status: HandoffTaskStatus = taskObj?.status ?? "done";
                  const assignedAgent = normAgents.find((a) => a.id === taskObj?.agent);

                  return (
                    <li
                      key={h.key}
                      ref={(el) => {
                        if (el) cardEls.current.set(h.key, el);
                        else cardEls.current.delete(h.key);
                      }}
                      className="ui-ahc__card"
                      data-status={status}
                      data-open={isOpen ? "" : undefined}
                      data-lost={lostItems.length ? "" : undefined}
                    >
                      <button
                        type="button"
                        className="ui-ahc__card-main"
                        data-movable={taskObj ? "" : undefined}
                        data-carried={carrying?.hand === h.key ? "" : undefined}
                        aria-expanded={isOpen}
                        aria-pressed={taskObj ? holding?.hand === h.key : undefined}
                        onPointerDown={(e) => taskObj && onCardPointerDown(e, h.key, taskObj, colIdx)}
                        onClick={() => {
                          if (didDrag.current) {
                            didDrag.current = false;
                            return;
                          }
                          setOpenCardKey(isOpen ? null : h.key);
                        }}
                        onDoubleClick={() =>
                          taskObj &&
                          setHolding(holding?.hand === h.key ? null : { hand: h.key, task: taskObj.id, after: colIdx })
                        }
                      >
                        <span className="ui-ahc__card-top">
                          <span className="ui-ahc__card-mark">{taskObj?.logo ?? <SparkIcon />}</span>
                          <span className="ui-ahc__card-title" dir="auto" title={h.task}>
                            {h.task}
                          </span>
                        </span>
                        {(keptItems.length > 0 || lostItems.length > 0) && (
                          <span
                            className="ui-ahc__card-desc"
                            dir="auto"
                            title={keptItems.length ? keptItems.map((it) => it.label).join(", ") : undefined}
                          >
                            {keptItems.length ? keptItems.map((it) => it.label).join(", ") : "All lost"}
                          </span>
                        )}
                        <span className="ui-ahc__card-foot">
                          <Swap
                            id={`${status}-${taskObj?.agent}-${holding?.hand === h.key}`}
                            className="ui-ahc__card-state"
                          >
                            <TaskStateIcon status={status} />
                            <span className="ui-ahc__card-word" dir="auto">
                              {holding?.hand === h.key
                                ? "Now tap an agent"
                                : status === "working"
                                  ? assignedAgent
                                    ? `With ${assignedAgent.name}`
                                    : "Handing on"
                                  : status === "todo"
                                    ? TASK_STATE_LABEL.todo
                                    : taskObj?.note ?? TASK_STATE_LABEL[status]}
                            </span>
                          </Swap>
                        </span>
                      </button>

                      <div className="ui-ahc__fold" data-open={isOpen ? "" : undefined} inert={!isOpen}>
                        <div className="ui-ahc__clip">
                          <ul className="ui-ahc__items">
                            {[...keptItems, ...lostItems].map((it, itIdx) => {
                              const itemKey = `${h.key}-${itIdx}`;
                              return (
                                <li key={itemKey} className="ui-ahc__item-wrap">
                                  <button
                                    type="button"
                                    className="ui-ahc__item"
                                    data-lost={it.lost ? "" : undefined}
                                    aria-expanded={it.lost ? openLostKey === itemKey : undefined}
                                    onClick={() => it.lost && setOpenLostKey(openLostKey === itemKey ? null : itemKey)}
                                  >
                                    <span className="ui-ahc__kind">
                                      {it.lost ? <LostIcon /> : (it.kind && KIND_ICON[it.kind]) ?? KIND_ICON.note}
                                    </span>
                                    <span className="ui-ahc__label" dir="auto" title={String(it.label ?? "")}>
                                      {it.label}
                                    </span>
                                  </button>
                                  {it.lost && openLostKey === itemKey && (
                                    <span className="ui-ahc__why">
                                      <span>{it.why ?? "It didn't make it to the next agent."}</span>
                                      {onRestore && (
                                        <button
                                          type="button"
                                          className="ui-ahc__restore"
                                          onClick={() => {
                                            onRestore(h.src, it);
                                            setOpenLostKey(null);
                                          }}
                                        >
                                          Add back
                                        </button>
                                      )}
                                    </span>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      </div>
                    </li>
                  );
                })}
                {colHandoffs.length === 0 && <li className="ui-ahc__lane-empty">Nothing handed over yet</li>}
              </ul>
            </section>
          );
        })}
      </div>

      <svg className="ui-ahc__lines ui-ahc__top-layer" aria-hidden="true">
        {lines.map((ln) =>
          ln.dots.map(([cx, cy], dIdx) => (
            <circle
              key={`${ln.i}-${dIdx}`}
              cx={cx}
              cy={cy}
              r={3.25}
              className="ui-ahc__dot"
              data-passed={latestBetween[ln.i] ? "" : undefined}
            />
          )),
        )}
      </svg>
    </div>
  );
}

const STYLE_CSS = `.ui-ahc{--ui-ahc-card: #ffffff;--ui-ahc-strong: #000000;--ui-ahc-ink: rgba(0, 0, 0, 0.88);--ui-ahc-text: rgba(0, 0, 0, 0.61);--ui-ahc-muted: rgba(0, 0, 0, 0.45);--ui-ahc-faint: rgba(0, 0, 0, 0.27);--ui-ahc-line: rgba(0, 0, 0, 0.08);--ui-ahc-edge: #efeeee;--ui-ahc-well: rgba(0, 0, 0, 0.025);--ui-ahc-lane: #f4f4f5;--ui-ahc-blue: #2f6bff;--ui-ahc-board-line: #e9e9ec;--ui-ahc-board-ink: #1c1c1f;--ui-ahc-board-text: #55555c;--ui-ahc-board-green: #22a05a;--ui-ahc-board-amber: #e8a20c;--ui-ahc-board-red: #e5484d;--ui-ahc-shine: rgba(0, 0, 0, 0.2);--ui-ahc-kpi-shine: rgba(0, 0, 0, 0.3);--ui-ahc-link: #82bcff;--ui-ahc-link-muted: rgba(0, 0, 0, 0.12);--ui-ahc-accent: #0060e2;--ui-ahc-accent-bg: rgba(0, 96, 226, 0.08);--ui-ahc-glow: rgba(0, 96, 226, 0.45);--ui-ahc-drop: rgba(0, 96, 226, 0.32);--ui-ahc-green: #007d2e;--ui-ahc-green-bg: rgba(0, 164, 51, 0.1);--ui-ahc-amber: #b45309;--ui-ahc-amber-bg: rgba(245, 158, 11, 0.14);--ui-ahc-red: #d72400;--ui-ahc-red-line: rgba(215, 36, 0, 0.35);--ui-ahc-red-bg: rgba(215, 36, 0, 0.05);--ui-ahc-tip: #18181b;--ui-ahc-lift: 0 10px 6px rgba(0, 0, 0, 0.02), 0 5px 5px rgba(0, 0, 0, 0.03), 0 1px 2px rgba(0, 0, 0, 0.04);--ui-ahc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-ahc-ease: cubic-bezier(0.32, 0.72, 0.24, 1);position: relative;box-sizing: border-box;width: 100%;min-width: 0;container: ui-ahc / inline-size;padding: 8px 0 0;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;color: var(--ui-ahc-text);-webkit-font-smoothing: antialiased}.ui-ahc *, .ui-ahc *::before, .ui-ahc *::after{box-sizing: border-box}.ui-ahc :is(ol, ul){margin: 0;padding: 0;list-style: none}:where(.ui-ahc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;cursor: pointer}.ui-ahc button:focus-visible, .ui-ahc__agent:focus-visible{outline: 2px solid var(--ui-ahc-accent);outline-offset: 2px}.ui-ahc__lines{position: absolute;inset: 0;z-index: 1;width: 100%;height: 100%;overflow: visible;pointer-events: none}.ui-ahc__top-layer{z-index: 3}.ui-ahc__line{fill: none;stroke: var(--ui-ahc-link-muted);stroke-width: 1.5;stroke-linecap: round;transition: stroke 300ms ease}.ui-ahc__lines [data-passed] .ui-ahc__line{stroke: var(--ui-ahc-link)}.ui-ahc__dot{fill: var(--ui-ahc-card);stroke: var(--ui-ahc-link-muted);stroke-width: 1.5;transition: stroke 300ms ease}.ui-ahc__dot[data-passed]{stroke: var(--ui-ahc-link)}.ui-ahc__flow{position: relative;z-index: 2;display: grid;grid-template-columns: repeat(calc(var(--n) * 2), minmax(0, 1fr));row-gap: 72px}.ui-ahc__agent{grid-column: var(--c) / span 2;grid-row: 1;justify-self: center;display: grid;gap: 10px;width: calc(100% - 16px);max-width: 300px;padding: 14px 14px 12px;border-radius: 14px;background: var(--ui-ahc-card);box-shadow: 0 0 0 1px var(--ui-ahc-edge), var(--ui-ahc-lift);position: relative;cursor: pointer;container: ui-ahc-agent / inline-size;transition: box-shadow 200ms ease, transform 200ms var(--ui-ahc-ease), opacity 200ms ease}.ui-ahc__agent[data-over], .ui-ahc[data-holding] .ui-ahc__agent:not([data-blocked]):hover{box-shadow: 0 0 0 1px var(--ui-ahc-drop), 0 12px 24px -12px rgba(0, 96, 226, 0.14);transform: translateY(-2px)}.ui-ahc[data-holding] .ui-ahc__agent{cursor: copy}.ui-ahc[data-carrying], .ui-ahc[data-carrying] *{cursor: grabbing !important;user-select: none}.ui-ahc__card-main[data-carried]{opacity: 0.4}.ui-ahc__ghost{position: absolute;z-index: 10;display: flex;align-items: center;gap: 8px;padding: 10px 12px 10px 10px;border-radius: 10px;background: var(--ui-ahc-card);box-shadow: 0 0 0 1px var(--ui-ahc-board-line), 0 16px 32px -12px rgba(16, 16, 24, 0.3);pointer-events: none;transform: rotate(-2deg);animation: ui-ahc-lift 160ms var(--ui-ahc-ease) both}.ui-ahc__agent[data-blocked]{opacity: 0.45;cursor: not-allowed !important}.ui-ahc__top{display: flex;align-items: center;gap: 8px;min-width: 0}.ui-ahc__face{display: grid;flex: none;place-items: center;width: 26px;height: 26px;border-radius: 7px;background: var(--ui-ahc-card);box-shadow: var(--ui-ahc-shadow);font-size: 11px;font-weight: 500;color: var(--ui-ahc-ink)}.ui-ahc__face > img, .ui-ahc__col-face > img, .ui-ahc__logo > img, .ui-ahc__card-mark > img{display: block;width: 100%;height: 100%;object-fit: cover;border-radius: inherit}.ui-ahc__face > svg{width: 14px;height: 14px}.ui-ahc__who{display: grid;flex: 1;min-width: 3em}@container ui-ahc-agent (max-width: 200px){.ui-ahc__status-word{display: none}.ui-ahc__status{width: 20px;padding: 0;justify-content: center}.ui-ahc__status[data-status="idle"]{display: none}}.ui-ahc__name{overflow: hidden;font-weight: 500;line-height: 16px;color: var(--ui-ahc-strong);white-space: nowrap;text-overflow: ellipsis}.ui-ahc__desc{display: -webkit-box;height: 36px;overflow: hidden;-webkit-line-clamp: 2;-webkit-box-orient: vertical;font-size: 12.5px;line-height: 18px;color: var(--ui-ahc-text)}.ui-ahc__model{overflow: hidden;font-size: 11px;line-height: 14px;color: var(--ui-ahc-muted);white-space: nowrap;text-overflow: ellipsis}.ui-ahc__status{display: inline-flex;flex: none;align-items: center;gap: 4px;height: 18px;padding: 0 6px;border-radius: 4px;background: var(--ui-ahc-well);font-size: 11px;font-weight: 500;color: var(--ui-ahc-muted);transition: background-color 300ms ease, color 300ms ease}.ui-ahc__status > svg{width: 10px;height: 10px}.ui-ahc__status[data-status="working"]{background: var(--ui-ahc-accent-bg);color: var(--ui-ahc-accent)}.ui-ahc__now{display: grid;align-items: center;min-width: 0;height: 32px;padding: 0 9px;overflow: hidden;border-radius: 8px;background: var(--ui-ahc-lane);font-size: 12px}.ui-ahc__now > .ui-ahc__swap > .ui-ahc__swap-layer{display: flex;align-items: center;gap: 6px}.ui-ahc__swap{display: inline-grid;grid-template-columns: minmax(0, 1fr);align-items: center;min-width: 0;overflow: hidden}.ui-ahc__swap-layer{grid-area: 1 / 1;min-width: 0}.ui-ahc__swap-layer[data-leaving]{animation: ui-ahc-swap-out 380ms var(--ui-ahc-ease) both;pointer-events: none}.ui-ahc__swap-layer[data-coming]{animation: ui-ahc-swap-in 380ms var(--ui-ahc-ease) both}.ui-ahc__now-task{flex: none;max-width: 55%;overflow: hidden;font-weight: 500;color: var(--ui-ahc-ink);white-space: nowrap;text-overflow: ellipsis}.ui-ahc__now-note{min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis}.ui-ahc__now-more{flex: none}.ui-ahc__now-idle{color: var(--ui-ahc-faint)}.ui-ahc:has(.ui-ahc__agent[data-peek]) .ui-ahc__flow{z-index: 4}.ui-ahc__agent[data-peek]{z-index: 1}.ui-ahc__peek{position: absolute;top: calc(100% + 8px);left: 0;right: 0;z-index: 2;display: grid;gap: 2px;padding: 12px;border-radius: 16px;background: var(--ui-ahc-card);box-shadow: 0 0 0 1px var(--ui-ahc-edge), 0 18px 40px -14px rgba(16, 16, 24, 0.28), 0 4px 10px -4px rgba(16, 16, 24, 0.08);cursor: default;transform-origin: 50% 0;animation: ui-ahc-peek 240ms var(--ui-ahc-ease) both}.ui-ahc__peek-head{display: flex;align-items: center;gap: 8px;min-width: 0;padding: 0 0 0 2px}.ui-ahc__peek-title{flex: 1;min-width: 0;overflow: hidden;font-size: 13px;font-weight: 500;line-height: 18px;color: var(--ui-ahc-strong);white-space: nowrap;text-overflow: ellipsis}.ui-ahc__peek-x{display: grid;flex: none;place-items: center;width: 22px;height: 22px;margin: -2px -2px -2px 0;border-radius: 6px;color: var(--ui-ahc-faint);transition: background-color 150ms ease, color 150ms ease}.ui-ahc__peek-x:hover{background: var(--ui-ahc-lane);color: var(--ui-ahc-ink)}.ui-ahc__peek-x > svg{width: 12px;height: 12px}.ui-ahc__peek-state{padding-left: 26px;font-size: 12px;line-height: 16px;color: var(--ui-ahc-muted)}.ui-ahc__peek-body{display: grid;gap: 6px;margin-top: 8px;padding: 10px;border-radius: 10px;background: var(--ui-ahc-lane)}.ui-ahc__peek-desc{margin: 0;font-size: 12.5px;line-height: 18px;color: var(--ui-ahc-text)}.ui-ahc__peek-label{margin-top: 4px;font-size: 11px;font-weight: 500;line-height: 14px;color: var(--ui-ahc-faint)}.ui-ahc__tools{display: grid;gap: 2px;margin: 0;padding: 0;list-style: none}.ui-ahc__tool{display: flex;align-items: center;gap: 8px;min-width: 0;height: 26px;font-size: 12px;color: var(--ui-ahc-ink);animation: ui-ahc-in 260ms var(--ui-ahc-ease) both}.ui-ahc__tool:nth-child(2){animation-delay: 40ms}.ui-ahc__tool:nth-child(3){animation-delay: 80ms}.ui-ahc__tool:nth-child(n + 4){animation-delay: 120ms}.ui-ahc__tool-name{flex: 1;min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis}.ui-ahc__tool-detail{flex: none;max-width: 45%;overflow: hidden;white-space: nowrap;text-overflow: ellipsis;font-variant-numeric: tabular-nums;color: var(--ui-ahc-muted)}.ui-ahc__cost{flex: none;font-size: 11px;line-height: 14px;font-variant-numeric: tabular-nums;color: var(--ui-ahc-muted)}.ui-ahc__cost[data-live]{background: linear-gradient(90deg, var(--ui-ahc-ink) 0%, var(--ui-ahc-ink) 38%, var(--ui-ahc-kpi-shine) 50%, var(--ui-ahc-ink) 62%, var(--ui-ahc-ink) 100%) 0 0 / 300% 100%;-webkit-background-clip: text;background-clip: text;color: transparent;animation: ui-ahc-shine 1500ms linear infinite}.ui-ahc__shine{background: linear-gradient(90deg, var(--ui-ahc-muted) 0%, var(--ui-ahc-muted) 38%, var(--ui-ahc-shine) 50%, var(--ui-ahc-muted) 62%, var(--ui-ahc-muted) 100%) 0 0 / 300% 100%;-webkit-background-clip: text;background-clip: text;color: transparent;animation: ui-ahc-shine 1500ms linear infinite}.ui-ahc__logo{display: grid;flex: none;place-items: center;width: 16px;height: 16px;border-radius: 4px;background: var(--ui-ahc-card);box-shadow: var(--ui-ahc-shadow);color: var(--ui-ahc-faint)}.ui-ahc__logo > svg{width: 10px;height: 10px}.ui-ahc__spin{animation: ui-ahc-spin 900ms linear infinite}.ui-ahc__light{filter: drop-shadow(0 0 1.5px var(--ui-ahc-glow))}.ui-ahc__streak{--d: 48px;fill: none;stroke: var(--ui-ahc-accent);stroke-width: 2;stroke-dasharray: 3.4px calc(var(--len) + var(--d) * 2);stroke-dashoffset: calc(var(--d) - var(--shift));opacity: 0;animation: ui-ahc-streak 1000ms cubic-bezier(0.45, 0, 0.55, 1) both}.ui-ahc__streak[data-on]{animation-delay: 850ms}.ui-ahc__col{grid-column: var(--c) / span 2;grid-row: 2;justify-self: center;width: calc(100% - 16px);max-width: 360px;height: 228px;padding: 4px;overflow: hidden;border-radius: 14px;background: var(--ui-ahc-lane);-webkit-mask-image: linear-gradient(180deg, #000 calc(100% - 64px), transparent);mask-image: linear-gradient(180deg, #000 calc(100% - 64px), transparent)}.ui-ahc__col-head{display: flex;align-items: center;justify-content: space-between;gap: 8px;height: 30px;padding: 0 6px 0 8px}.ui-ahc__col-who{display: flex;align-items: center;gap: 5px;min-width: 0;overflow: hidden;font-size: 11.5px;font-weight: 500;color: var(--ui-ahc-muted);white-space: nowrap}.ui-ahc__col-face{display: grid;flex: none;place-items: center;width: 16px;height: 16px;border-radius: 4px;background: var(--ui-ahc-card);box-shadow: var(--ui-ahc-shadow);font-size: 9px;color: var(--ui-ahc-ink)}.ui-ahc__col-name{min-width: 1.6em;max-width: 45%;overflow: hidden;text-overflow: ellipsis}.ui-ahc__col-face > svg{width: 10px;height: 10px}.ui-ahc__col-arrow{display: grid;flex: none;place-items: center;width: 12px;height: 12px;margin: 0 2px;color: var(--ui-ahc-faint)}.ui-ahc__col-arrow > svg{width: 12px;height: 12px}.ui-ahc__lane-n{display: grid;flex: none;place-items: center;min-width: 20px;height: 18px;padding: 0 5px;border-radius: 6px;background: rgba(16, 16, 24, 0.06);font-size: 11px;font-weight: 500;color: var(--ui-ahc-text);font-variant-numeric: tabular-nums}.ui-ahc__cards{display: grid;gap: 4px}.ui-ahc__lane-empty{padding: 18px 0 20px;font-size: 12px;text-align: center;color: var(--ui-ahc-faint)}.ui-ahc__none{margin: 0;padding: 24px 0;font-size: 12.5px;text-align: center;color: var(--ui-ahc-faint)}.ui-ahc__card{border-radius: 10px;background: var(--ui-ahc-card);box-shadow: 0 0 0 1px var(--ui-ahc-board-line), 0 1px 2px rgba(16, 16, 24, 0.04);animation: ui-ahc-drop 420ms var(--ui-ahc-ease) both;transition: box-shadow 200ms ease}.ui-ahc__card:hover, .ui-ahc__card[data-open]{box-shadow: 0 0 0 1px #dcdce1, 0 4px 14px -6px rgba(16, 16, 24, 0.12)}.ui-ahc__card-main{display: grid;gap: 3px;width: 100%;padding: 9px 12px 9px 10px;border-radius: 10px;text-align: left;cursor: pointer}.ui-ahc__card-main[data-movable]{cursor: grab}.ui-ahc__card-main[data-movable]:active{cursor: grabbing}.ui-ahc__card-main[aria-pressed="true"]{box-shadow: 0 0 0 1.5px var(--ui-ahc-link)}.ui-ahc__card-top{display: flex;align-items: center;gap: 8px;min-width: 0}.ui-ahc__card-mark{display: grid;flex: none;place-items: center;width: 14px;height: 18px;color: var(--ui-ahc-blue)}.ui-ahc__card-mark > svg{width: 12px;height: 12px}.ui-ahc__card-title{min-width: 0;overflow: hidden;font-size: 13px;font-weight: 500;line-height: 18px;color: var(--ui-ahc-board-ink);white-space: nowrap;text-overflow: ellipsis}.ui-ahc__card-desc{padding-left: 22px;overflow: hidden;font-size: 12px;line-height: 17px;color: var(--ui-ahc-board-text);white-space: nowrap;text-overflow: ellipsis}.ui-ahc__card-foot{display: flex;align-items: center;justify-content: space-between;gap: 10px;min-width: 0;margin-top: 3px;padding-left: 22px}.ui-ahc__card-state{font-size: 12px;color: var(--ui-ahc-board-text)}.ui-ahc__card-state > .ui-ahc__swap-layer{display: inline-flex;align-items: center;gap: 6px}.ui-ahc__card-word{min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis}.ui-ahc__state-icon{display: grid;flex: none;place-items: center;width: 11px;height: 11px;color: var(--ui-ahc-blue)}.ui-ahc__state-icon > svg{width: 11px;height: 11px}.ui-ahc__state-icon[data-status="done"]{color: var(--ui-ahc-board-green)}.ui-ahc__state-icon[data-status="warning"]{color: var(--ui-ahc-board-amber)}.ui-ahc__fold{display: grid;grid-template-rows: 0fr;transition: grid-template-rows 360ms var(--ui-ahc-ease)}.ui-ahc__fold[data-open]{grid-template-rows: 1fr}.ui-ahc__clip{min-height: 0;overflow: hidden}.ui-ahc__items{display: grid;grid-template-columns: minmax(0, 1fr);gap: 4px;margin: 0 10px 10px !important;padding-top: 8px !important;border-top: 0.5px solid var(--ui-ahc-board-line)}.ui-ahc__item-wrap{display: grid;grid-template-columns: minmax(0, 1fr);gap: 4px;min-width: 0}.ui-ahc__item{display: flex;align-items: center;gap: 6px;width: 100%;height: 24px;padding: 0 8px;border-radius: 6px;background: var(--ui-ahc-well);font-size: 12px;font-weight: 500;color: var(--ui-ahc-ink);text-align: left;white-space: nowrap;cursor: default}.ui-ahc__kind{display: grid;flex: none;place-items: center;width: 12px;height: 12px;color: var(--ui-ahc-muted)}.ui-ahc__kind > svg{width: 12px;height: 12px}.ui-ahc__label{min-width: 0;overflow: hidden;text-overflow: ellipsis}.ui-ahc__item[data-lost]{background: var(--ui-ahc-red-bg);box-shadow: inset 0 0 0 0.5px var(--ui-ahc-red-line);color: var(--ui-ahc-text);cursor: pointer}.ui-ahc__item[data-lost] .ui-ahc__kind{color: var(--ui-ahc-red)}.ui-ahc__item[data-lost] .ui-ahc__label{text-decoration: line-through;text-decoration-color: var(--ui-ahc-red)}.ui-ahc__why{display: grid;gap: 8px;padding: 9px 10px;border-radius: 8px;background: var(--ui-ahc-tip);font-size: 12px;line-height: 17px;color: #ffffff;animation: ui-ahc-fade 160ms ease both}.ui-ahc__restore{justify-self: start;height: 24px;padding: 0 9px;border-radius: 6px;background: rgba(255, 255, 255, 0.14);font-size: 12px;font-weight: 500;color: #ffffff}.ui-ahc__restore:hover{background: rgba(255, 255, 255, 0.22)}@container ui-ahc (max-width: 760px){.ui-ahc__status-word{display: none}.ui-ahc__status{width: 20px;padding: 0;justify-content: center}.ui-ahc__status[data-status="idle"]{display: none}.ui-ahc__status > svg{margin: 0}}@container ui-ahc (max-width: 620px){.ui-ahc__flow{grid-template-columns: minmax(0, 1fr);row-gap: 12px}.ui-ahc__agent, .ui-ahc__col{grid-column: 1;grid-row: auto;width: 100%;max-width: none}.ui-ahc__flow > *{order: var(--c)}.ui-ahc__lines{display: none}.ui-ahc__col{width: calc(100% - 32px);height: 220px}}@keyframes ui-ahc-streak{0%{stroke-dashoffset: calc(var(--d) - var(--shift));opacity: 0}12%{opacity: var(--o)}85%{opacity: var(--o)}100%{stroke-dashoffset: calc(var(--len) * -1 - var(--shift));opacity: 0}}@keyframes ui-ahc-drop{from{opacity: 0;transform: translateY(-6px) scale(0.97)}}@keyframes ui-ahc-strike{to{background-size: 100% 1px;opacity: 0.6}}@keyframes ui-ahc-in{from{opacity: 0;transform: translateY(3px)}}@keyframes ui-ahc-fade{from{opacity: 0}}@keyframes ui-ahc-lift{from{transform: none;box-shadow: 0 0 0 1px var(--ui-ahc-board-line)}}@keyframes ui-ahc-peek{from{opacity: 0;transform: translateY(-4px) scale(0.97)}}@keyframes ui-ahc-swap-in{from{opacity: 0;transform: translateY(70%);filter: blur(2px)}}@keyframes ui-ahc-swap-out{to{opacity: 0;transform: translateY(-70%);filter: blur(2px)}}@keyframes ui-ahc-shine{from{background-position: 100% 0}to{background-position: 0 0}}@keyframes ui-ahc-spin{to{transform: rotate(360deg)}}@media (prefers-reduced-motion: reduce){.ui-ahc *, .ui-ahc *::before, .ui-ahc *::after{animation-duration: 1ms !important}.ui-ahc__streak{display: none}}:where([data-reduce="1"]) .ui-ahc *, :where([data-reduce="1"]) .ui-ahc *::before, :where([data-reduce="1"]) .ui-ahc *::after{animation-duration: 1ms !important}:where([data-reduce="1"]) .ui-ahc__streak{display: none}:where(.dark, [data-theme="dark"]) .ui-ahc{--ui-ahc-card: #1c1c1f;--ui-ahc-strong: #ffffff;--ui-ahc-ink: rgba(255, 255, 255, 0.9);--ui-ahc-text: rgba(255, 255, 255, 0.62);--ui-ahc-muted: rgba(255, 255, 255, 0.45);--ui-ahc-faint: rgba(255, 255, 255, 0.28);--ui-ahc-line: rgba(255, 255, 255, 0.1);--ui-ahc-edge: rgba(255, 255, 255, 0.08);--ui-ahc-well: rgba(255, 255, 255, 0.04);--ui-ahc-lane: #161618;--ui-ahc-blue: #5b9aff;--ui-ahc-board-line: #2c2c31;--ui-ahc-board-ink: #ededed;--ui-ahc-board-text: #b6b6bd;--ui-ahc-board-green: #3ccf7f;--ui-ahc-board-amber: #f2b33d;--ui-ahc-board-red: #ff6369;--ui-ahc-shine: rgba(255, 255, 255, 0.85);--ui-ahc-kpi-shine: rgba(255, 255, 255, 0.4);--ui-ahc-link: #5b9aff;--ui-ahc-link-muted: rgba(255, 255, 255, 0.16);--ui-ahc-accent: #5b9aff;--ui-ahc-accent-bg: rgba(91, 154, 255, 0.16);--ui-ahc-glow: rgba(91, 154, 255, 0.5);--ui-ahc-drop: rgba(91, 154, 255, 0.4);--ui-ahc-green: #6fe0a4;--ui-ahc-green-bg: rgba(40, 200, 110, 0.16);--ui-ahc-amber: #fbbf24;--ui-ahc-amber-bg: rgba(251, 191, 36, 0.16);--ui-ahc-red: #ff6b4a;--ui-ahc-red-line: rgba(255, 107, 74, 0.4);--ui-ahc-red-bg: rgba(255, 107, 74, 0.08);--ui-ahc-tip: #fafafa;--ui-ahc-lift: 0 10px 16px -6px rgba(0, 0, 0, 0.5);--ui-ahc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4)}:where(.dark, [data-theme="dark"]) .ui-ahc__why{color: #111113}:where(.dark, [data-theme="dark"]) .ui-ahc__restore{background: rgba(0, 0, 0, 0.08);color: #111113}`;

const ClaudeLogo = () => (
  <svg viewBox="0 0 1200 1200" aria-hidden="true">
    <path
      fill="#D97757"
      d="M 233.959793 800.214905 L 468.644287 668.536987 L 472.590637 657.100647 L 468.644287 650.738403 L 457.208069 650.738403 L 417.986633 648.322144 L 283.892639 644.69812 L 167.597321 639.865845 L 54.926208 633.825623 L 26.577238 627.785339 L 3.3e-05 592.751709 L 2.73832 575.27533 L 26.577238 559.248352 L 60.724873 562.228149 L 136.187973 567.382629 L 249.422867 575.194763 L 331.570496 580.026978 L 453.261841 592.671082 L 472.590637 592.671082 L 475.328857 584.859009 L 468.724915 580.026978 L 463.570557 575.194763 L 346.389313 495.785217 L 219.543671 411.865906 L 153.100723 363.543762 L 117.181267 339.060425 L 99.060455 316.107361 L 91.248367 266.01355 L 123.865784 230.093994 L 167.677887 233.073853 L 178.872513 236.053772 L 223.248367 270.201477 L 318.040283 343.570496 L 441.825592 434.738342 L 459.946411 449.798706 L 467.194672 444.64447 L 468.080597 441.020203 L 459.946411 427.409485 L 392.617493 305.718323 L 320.778564 181.932983 L 288.80542 130.630859 L 280.348999 99.865845 C 277.369171 87.221436 275.194641 76.590698 275.194641 63.624268 L 312.322174 13.20813 L 332.8591 6.604126 L 382.389313 13.20813 L 403.248352 31.328979 L 434.013519 101.71814 L 483.865753 212.537048 L 561.181274 363.221497 L 583.812134 407.919434 L 595.892639 449.315491 L 600.40271 461.959839 L 608.214783 461.959839 L 608.214783 454.711609 L 614.577271 369.825623 L 626.335632 265.61084 L 637.771851 131.516846 L 641.718201 93.745117 L 660.402832 48.483276 L 697.530334 24.000122 L 726.52356 37.852417 L 750.362549 72 L 747.060486 94.067139 L 732.886047 186.201416 L 705.100708 330.52356 L 686.979919 427.167847 L 697.530334 427.167847 L 709.61084 415.087341 L 758.496704 350.174561 L 840.644348 247.490051 L 876.885925 206.738342 L 919.167847 161.71814 L 946.308838 140.29541 L 997.61084 140.29541 L 1035.38269 196.429626 L 1018.469849 254.416199 L 965.637634 321.422852 L 921.825562 378.201538 L 859.006714 462.765259 L 819.785278 530.41626 L 823.409424 535.812073 L 832.75177 534.92627 L 974.657776 504.724915 L 1051.328979 490.872559 L 1142.818848 475.167786 L 1184.214844 494.496582 L 1188.724854 514.147644 L 1172.456421 554.335693 L 1074.604126 578.496765 L 959.838989 601.449829 L 788.939636 641.879272 L 786.845764 643.409485 L 789.261841 646.389343 L 866.255127 653.637634 L 899.194702 655.409424 L 979.812134 655.409424 L 1129.932861 666.604187 L 1169.154419 692.537109 L 1192.671265 724.268677 L 1188.724854 748.429688 L 1128.322144 779.194641 L 1046.818848 759.865845 L 856.590759 714.604126 L 791.355774 698.335754 L 782.335693 698.335754 L 782.335693 703.731567 L 836.69812 756.885986 L 936.322205 846.845581 L 1061.073975 962.81897 L 1067.436279 991.490112 L 1051.409424 1014.120911 L 1034.496704 1011.704712 L 924.885986 929.234924 L 882.604126 892.107544 L 786.845764 811.48999 L 780.483276 811.48999 L 780.483276 819.946289 L 802.550415 852.241699 L 919.087341 1027.409424 L 925.127625 1081.127686 L 916.671204 1098.604126 L 886.469849 1109.154419 L 853.288696 1103.114136 L 785.073914 1007.355835 L 714.684631 899.516785 L 657.906067 802.872498 L 650.979858 806.81897 L 617.476624 1167.704834 L 601.771851 1186.147705 L 565.530212 1200 L 535.328857 1177.046997 L 519.302124 1139.919556 L 535.328857 1066.550537 L 554.657776 970.792053 L 570.362488 894.68457 L 584.536926 800.134277 L 592.993347 768.724976 L 592.429626 766.630859 L 585.503479 767.516968 L 514.22821 865.369263 L 405.825531 1011.865906 L 320.053711 1103.677979 L 299.516815 1111.812256 L 263.919525 1093.369263 L 267.221497 1060.429688 L 287.114136 1031.114136 L 405.825531 880.107361 L 477.422913 786.52356 L 523.651062 732.483276 L 523.328918 724.671265 L 520.590698 724.671265 L 205.288605 929.395935 L 149.154434 936.644409 L 124.993355 914.01355 L 127.973183 876.885986 L 139.409409 864.80542 L 234.201385 799.570435 L 233.879227 799.8927 Z"
    />
  </svg>
);

const OpenAILogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-ahc-strong, #000)" }}>
    <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" />
  </svg>
);

const GeminiLogo = () => {
  const id = `gm${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1C7DFF" />
          <stop offset="0.52" stopColor="#1C69FF" />
          <stop offset="1" stopColor="#B04DFF" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${id})`}
        d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81"
      />
    </svg>
  );
};

const NotionLogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-ahc-strong, #000)" }}>
    <path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z" />
  </svg>
);

const GitHubLogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-ahc-strong, #181717)" }}>
    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
  </svg>
);

const SlackLogo = () => (
  <svg viewBox="0 0 49.883 49.877" fill="none" aria-hidden="true">
    <g transform="translate(0 0)">
      <path d="M18.3549 10.4784C15.4713 10.4784 13.1157 8.12279 13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V10.4784H18.3549Z" fill="#36C5F0" />
      <path d="M18.3575 13.12C21.2411 13.12 23.5967 15.4756 23.5967 18.3592C23.5967 21.2428 21.2411 23.5984 18.3575 23.5984H5.2392C2.35561 23.5984 0 21.2428 0 18.3592C0 15.4756 2.35561 13.12 5.2392 13.12H18.3575Z" fill="#36C5F0" />
    </g>
    <g transform="translate(26.28 0)">
      <path d="M13.1244 18.3592C13.1244 15.4756 15.48 13.12 18.3636 13.12C21.2472 13.12 23.6028 15.4756 23.6028 18.3592C23.6028 21.2428 21.2472 23.5984 18.3636 23.5984H13.1244V18.3592Z" fill="#2EB67D" />
      <path d="M10.4785 18.3575C10.4785 21.2411 8.12286 23.5967 5.23927 23.5967C2.35568 23.5967 7.4362e-05 21.2411 7.4362e-05 18.3575V5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0C8.12286 0 10.4785 2.35561 10.4785 5.2392V18.3575Z" fill="#2EB67D" />
    </g>
    <g transform="translate(0 26.28)">
      <path d="M10.4784 5.2392C10.4784 8.12279 8.12279 10.4784 5.2392 10.4784C2.35561 10.4784 0 8.12279 0 5.2392C0 2.35561 2.35561 0 5.2392 0H10.4784V5.2392Z" fill="#E01E5A" />
      <path d="M13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V18.3575C23.5941 21.2411 21.2385 23.5967 18.3549 23.5967C15.4713 23.5967 13.1157 21.2411 13.1157 18.3575V5.2392Z" fill="#E01E5A" />
    </g>
    <g transform="translate(26.28 26.28)">
      <path d="M5.23927 13.1157C8.12286 13.1157 10.4785 15.4713 10.4785 18.3549C10.4785 21.2385 8.12286 23.5941 5.23927 23.5941C2.35568 23.5941 7.4362e-05 21.2385 7.4362e-05 18.3549V13.1157H5.23927Z" fill="#ECB22E" />
      <path d="M5.23927 10.4784C2.35568 10.4784 7.4362e-05 8.12279 7.4362e-05 5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0H18.3576C21.2412 0 23.5968 2.35561 23.5968 5.2392C23.5968 8.12279 21.2412 10.4784 18.3576 10.4784H5.23927Z" fill="#ECB22E" />
    </g>
  </svg>
);

const LinearLogo = () => (
  <svg viewBox="0 0 24 24" fill="#5E6AD2" aria-hidden="true">
    <path d="M2.886 4.18A11.982 11.982 0 0 1 11.99 0C18.624 0 24 5.376 24 12.009c0 3.64-1.62 6.903-4.18 9.105L2.887 4.18ZM1.817 5.626l16.556 16.556c-.524.33-1.075.62-1.65.866L.951 7.277c.247-.575.537-1.126.866-1.65ZM.322 9.163l14.515 14.515c-.71.172-1.443.282-2.195.322L0 11.358a12 12 0 0 1 .322-2.195Zm-.17 4.862 9.823 9.824a12.02 12.02 0 0 1-9.824-9.824Z" />
  </svg>
);

const DriveLogo = () => (
  <svg viewBox="0 0 24 24" fill="#1FA463" aria-hidden="true">
    <path d="M12.01 1.485c-2.082 0-3.754.02-3.743.047.01.02 1.708 3.001 3.774 6.62l3.76 6.574h3.76c2.081 0 3.753-.02 3.742-.047-.005-.02-1.708-3.001-3.775-6.62l-3.76-6.574zm-4.76 1.73a789.828 789.861 0 0 0-3.63 6.319L0 15.868l1.89 3.298 1.885 3.297 3.62-6.335 3.618-6.33-1.88-3.287C8.1 4.704 7.255 3.22 7.25 3.214zm2.259 12.653-.203.348c-.114.198-.96 1.672-1.88 3.287a423.93 423.948 0 0 1-1.698 2.97c-.01.026 3.24.042 7.222.042h7.244l1.796-3.157c.992-1.734 1.85-3.23 1.906-3.323l.104-.167h-7.249z" />
  </svg>
);

const DEMO_AGENTS: HandoffAgent[] = [
  {
    id: "research",
    name: "Researcher",
    model: "Opus 5.5",
    avatar: <ClaudeLogo />,
    description: "Finds the sources, pulls the facts and decides the angle.",
  },
  {
    id: "writer",
    name: "Writer",
    model: "GPT-5",
    avatar: <OpenAILogo />,
    description: "Turns the brief into a first draft in the team’s voice.",
  },
  {
    id: "reviewer",
    name: "Reviewer",
    model: "Gemini Pro",
    avatar: <GeminiLogo />,
    description: "Checks every claim against its source before it ships.",
  },
];

const INITIAL_TASKS: HandoffTask[] = [
  {
    id: "macro",
    title: "Support macro for refunds",
    description: "A saved reply for refund requests, in the tone of the last 50 good answers.",
    logo: <SlackLogo />,
    status: "done",
    agent: "reviewer",
    note: "Looks good",
    tools: [
      { id: "s", name: "Read refund threads in #support", logo: <SlackLogo />, detail: "50" },
      { id: "n", name: "Open the refund policy", logo: <NotionLogo /> },
    ],
  },
  {
    id: "api",
    title: "API release notes",
    description: "Notes for the three endpoints shipped this week, with one example each.",
    logo: <GitHubLogo />,
    status: "done",
    agent: "reviewer",
    note: "Looks good",
    tools: [
      { id: "g", name: "Read the merged pull requests", logo: <GitHubLogo />, detail: "3" },
      { id: "l", name: "Look up the shipped issues", logo: <LinearLogo />, detail: "5" },
      { id: "n", name: "Search the API docs", logo: <NotionLogo /> },
    ],
  },
  {
    id: "onboard",
    title: "Onboarding email",
    description: "The first email a new team gets – one step, one link, no feature tour.",
    logo: <NotionLogo />,
    status: "done",
    agent: "reviewer",
    note: "Looks good",
    tools: [
      { id: "n", name: "Read the first-run guide", logo: <NotionLogo /> },
      { id: "d", name: "Open the signup funnel sheet", logo: <DriveLogo /> },
      { id: "s", name: "Search #feedback for onboarding", logo: <SlackLogo />, detail: "14" },
    ],
  },
  {
    id: "changelog",
    title: "Changelog v2",
    description: "Everything that changed since v1, grouped for people who skim.",
    logo: <GitHubLogo />,
    status: "todo",
    tools: [
      { id: "g", name: "List the commits since v1", logo: <GitHubLogo />, detail: "124" },
      { id: "l", name: "Read the closed issues", logo: <LinearLogo />, detail: "38" },
      { id: "n", name: "Open the release template", logo: <NotionLogo /> },
    ],
  },
  {
    id: "pricing",
    title: "Pricing page copy",
    description: "New copy for the three plans – shorter, with the fallback feature up front.",
    logo: <NotionLogo />,
    status: "todo",
    tools: [
      { id: "n", name: "Read the current pricing page", logo: <NotionLogo /> },
      { id: "d", name: "Open the plan comparison sheet", logo: <DriveLogo /> },
      { id: "s", name: "Search #sales for objections", logo: <SlackLogo />, detail: "12" },
    ],
  },
  {
    id: "launch",
    title: "Launch post",
    description: "The routing API launch post – lead with fallback, back it with numbers.",
    logo: <NotionLogo />,
    status: "todo",
    tools: [
      { id: "n", name: "Read the launch brief", logo: <NotionLogo /> },
      { id: "g", name: "Read the fallback pull request", logo: <GitHubLogo /> },
      { id: "d", name: "Open the latency numbers", logo: <DriveLogo /> },
    ],
  },
  {
    id: "churn",
    title: "Reply to churned team",
    description: "Acme left after the outage in March – what happened and what changed since.",
    logo: <SlackLogo />,
    status: "todo",
    tools: [
      { id: "s", name: "Read Acme’s support thread", logo: <SlackLogo />, detail: "46" },
      { id: "l", name: "Look up the March incident", logo: <LinearLogo /> },
      { id: "n", name: "Read the postmortem", logo: <NotionLogo /> },
    ],
  },
];

const HANDOFF_TEMPLATES: Array<(title: string) => HandoffItem[]> = [
  (title) => [
    { id: "brief", label: `${title.toLowerCase().split(" ")[0]}-brief.md`, kind: "file" },
    { id: "sources", label: "12 sources", kind: "source" },
    { id: "angle", label: "Lead with fallback", kind: "decision" },
    {
      id: "quotes",
      label: "3 user quotes",
      kind: "note",
      lost: true,
      why: "Over the Writer's 32k context budget – summarized away before the handoff.",
    },
  ],
  () => [
    { id: "draft", label: "Draft v1", kind: "file" },
    { id: "tone", label: "Tone: confident", kind: "note" },
    { id: "p95", label: "p95 1.9s → 1.2s", kind: "fact" },
    {
      id: "sources2",
      label: "12 sources",
      kind: "source",
      lost: true,
      why: "Only the draft went on – the sources behind its numbers stayed with the Researcher's notes.",
    },
  ],
];

const AGENT_NOTES = ["Reading sources", "Drafting", "Checking claims"];
const WORK_MS = 3000;
const TRANSIT_MS = 1750;
const INITIAL_COSTS: Record<string, { cost: number }> = {
  research: { cost: 1.24 },
  writer: { cost: 0.57 },
  reviewer: { cost: 0.3 },
};
const COST_RATE: Record<string, number> = {
  research: 0.0031,
  writer: 0.0017,
  reviewer: 0.0011,
};

const INITIAL_HANDOFFS: Handoff[] = [
  {
    id: "onboard-0",
    from: "research",
    to: "writer",
    task: "Onboarding email",
    items: [
      { id: "steps", label: "first-run.md", kind: "file" },
      { id: "drop", label: "Where teams drop off", kind: "fact" },
      { id: "one", label: "One step only", kind: "decision" },
    ],
  },
  {
    id: "onboard-1",
    from: "writer",
    to: "reviewer",
    task: "Onboarding email",
    items: [
      { id: "d0", label: "Email draft", kind: "file" },
      { id: "t0", label: "Tone: friendly", kind: "note" },
    ],
  },
  {
    id: "api-0",
    from: "research",
    to: "writer",
    task: "API release notes",
    items: [
      { id: "spec", label: "endpoints.yaml", kind: "file" },
      { id: "ex", label: "3 examples", kind: "source" },
      { id: "aud", label: "Write for integrators", kind: "decision" },
    ],
  },
  {
    id: "macro-0",
    from: "research",
    to: "writer",
    task: "Support macro for refunds",
    items: [
      { id: "good", label: "50 good replies", kind: "source" },
      { id: "pol", label: "refund-policy.md", kind: "file" },
      { id: "edge", label: "2 edge cases", kind: "note", lost: true, why: "Cut when the replies were summarized – they were in the long tail." },
    ],
  },
  {
    id: "api-1",
    from: "writer",
    to: "reviewer",
    task: "API release notes",
    items: [
      { id: "d", label: "Draft v2", kind: "file" },
      { id: "ex2", label: "3 examples", kind: "source" },
    ],
  },
  {
    id: "macro-1",
    from: "writer",
    to: "reviewer",
    task: "Support macro for refunds",
    items: [
      { id: "d2", label: "Macro draft", kind: "file" },
      { id: "t", label: "Tone: warm", kind: "note" },
    ],
  },
];

function DemoBody() {
  const [tasks, setTasks] = useState<HandoffTask[]>(INITIAL_TASKS);
  const [handoffs, setHandoffs] = useState<Handoff[]>(INITIAL_HANDOFFS);
  const activeJobs = useRef<Array<{ task: string; at: number; since: number }>>([]);
  const tasksRef = useRef<HandoffTask[]>(INITIAL_TASKS);
  const restoredIds = useRef<string[]>([]);
  const idleTicks = useRef(0);
  const timers = useRef(new Map<string, number>());
  const [costs, setCosts] = useState(INITIAL_COSTS);

  const patchTask = (taskId: string, patch: Partial<HandoffTask>) => {
    tasksRef.current = tasksRef.current.map((t) => (t.id === taskId ? { ...t, ...patch } : t));
    setTasks(tasksRef.current);
  };

  const startAtAgent = (taskId: string, agentIdx: number) => {
    activeJobs.current.push({ task: taskId, at: agentIdx, since: performance.now() });
    patchTask(taskId, { status: "working", agent: DEMO_AGENTS[agentIdx].id, note: AGENT_NOTES[agentIdx] });
  };

  const assignTask = (task: HandoffTask, agent: HandoffAgent) => {
    activeJobs.current = activeJobs.current.filter((j) => j.task !== task.id);
    window.clearTimeout(timers.current.get(task.id));
    timers.current.delete(task.id);
    startAtAgent(
      task.id,
      DEMO_AGENTS.findIndex((a) => a.id === agent.id),
    );
    idleTicks.current = 0;
  };

  useEffect(() => {
    const interval = window.setInterval(() => {
      const now = performance.now();
      if (activeJobs.current.length) {
        setCosts((prev) => {
          const next = { ...prev };
          for (const job of activeJobs.current) {
            const agentId = DEMO_AGENTS[job.at].id;
            next[agentId] = { cost: next[agentId].cost + COST_RATE[agentId] };
          }
          return next;
        });
      }

      const finished = activeJobs.current.filter((j) => now - j.since >= WORK_MS);
      activeJobs.current = activeJobs.current.filter((j) => now - j.since < WORK_MS);

      for (const job of finished) {
        const taskObj = tasksRef.current.find((t) => t.id === job.task)!;
        if (job.at < DEMO_AGENTS.length - 1) {
          setHandoffs((prev) => [
            ...prev,
            {
              id: `${job.task}-${job.at}-${Math.round(now)}`,
              from: DEMO_AGENTS[job.at].id,
              to: DEMO_AGENTS[job.at + 1].id,
              task: taskObj.title,
              items: HANDOFF_TEMPLATES[job.at](taskObj.title).map((it) =>
                restoredIds.current.includes(it.id) ? { ...it, lost: false } : it,
              ),
            },
          ]);
          patchTask(job.task, { agent: undefined, note: undefined });
          timers.current.set(
            job.task,
            window.setTimeout(() => {
              timers.current.delete(job.task);
              startAtAgent(job.task, job.at + 1);
            }, TRANSIT_MS),
          );
        } else {
          const missingSources = !restoredIds.current.includes("sources2");
          patchTask(job.task, {
            status: missingSources ? "warning" : "done",
            note: missingSources ? "2 claims unchecked" : "Looks good",
          });
        }
      }

      const busy = activeJobs.current.length > 0 || tasksRef.current.some((t) => t.status === "working");
      if (!busy) idleTicks.current += 1;
      const nextTodo = [...tasksRef.current].reverse().find((t) => t.status === "todo");
      if (!busy && idleTicks.current === 14 && nextTodo) {
        assignTask(nextTodo, DEMO_AGENTS[0]);
      }
      if (!busy && idleTicks.current > 60 && !nextTodo) {
        idleTicks.current = 0;
        tasksRef.current = INITIAL_TASKS;
        restoredIds.current = [];
        setTasks(INITIAL_TASKS);
        setHandoffs(INITIAL_HANDOFFS);
        setCosts(INITIAL_COSTS);
      }
    }, 100);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="ahc-demo">
      <AgentHandoff
        agents={DEMO_AGENTS.map((a) => ({ ...a, ...costs[a.id] }))}
        handoffs={handoffs}
        tasks={tasks}
        onAssign={assignTask}
        onRestore={(handoff, item) => {
          restoredIds.current = [...restoredIds.current, item.id];
          setHandoffs((prev) =>
            prev.map((h) =>
              h.id === handoff.id ? { ...h, items: h.items.map((it) => (it.id === item.id ? { ...it, lost: false } : it)) } : h,
            ),
          );
        }}
      />
    </div>
  );
}

const STAGE_CSS_SITE = `.ahc-demo{grid-template-columns:minmax(0,960px);justify-content:center;width:100%;display:grid}html.stage body{min-height:700px}html.thumb .ahc-demo{zoom:.7}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-agent-handoff" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
export default Demo;
