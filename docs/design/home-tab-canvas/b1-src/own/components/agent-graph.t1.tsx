// Agent Graph, template 1: affectUI's Agent Graph (clean style), ported one to one.
// A live map of a multi-agent system: the lead agent in the middle, sub-agents on an inner ring, tools and you on
// the outer ring. Every call sends a light streak along its link and the answer travels back; click a node for its
// latest calls.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useReducedMotion } from "../_shared";

export type NodeKind = "agent" | "tool" | "user";
export type NodeStatus = "idle" | "working" | "waiting" | "error" | "done";
export type CallStatus = "pending" | "ok" | "error";

export type GraphNode = {
  id: string;
  kind: NodeKind;
  name: string;
  short?: string;
  detail?: string;
  doing?: string;
  status?: NodeStatus;
  icon?: ReactNode;
  cost?: number;
  lead?: boolean;
};

export type GraphCall = { id: string; from: string; to: string; at: number; status?: CallStatus; ms?: number; label?: string };

export type AgentGraphProps = {
  nodes: GraphNode[];
  calls?: GraphCall[];
  edges?: [string, string][];
  now?: number;
  heatWindow?: number;
  onSelect?: (node: GraphNode | null) => void;
  height?: number;
  formatCost?: (amount: number) => string;
  title?: string;
  className?: string;
};

type Point = { x: number; y: number };
type Spot = Point & { ring: number };
type Route = { d: string; at: (t: number) => Point };
type Layout = {
  w: number;
  h: number;
  narrow: boolean;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  ix: number;
  iy: number;
  lead?: string;
  spots: Map<string, Spot>;
  size: Map<string, number>;
  pop: Map<string, number>;
  draw: Map<string, number>;
};
type PulseKind = "req" | "ask" | "res" | "askres" | "err";
type Pulse = { call: string; from: string; to: string; kind: PulseKind; start: number; dur: number; then?: CallStatus; el?: SVGGElement; live?: boolean };
type Ripple = { node: string; kind: PulseKind; start: number; el?: SVGRectElement };
type Flash = { el: Element; attr: string; until: number };
type Sim = {
  bodies: Map<string, Point & { vx: number; vy: number }>;
  drawn: Map<string, Spot>;
  rings: Map<string, number>;
  pulses: Pulse[];
  seq: number;
  ripples: Ripple[];
  flashes: Flash[];
  live: Map<string, number>;
  readyAt: number;
  routes: Map<string, Route>;
  routeSig: string;
};

const STATUS: Record<NodeStatus, string> = { idle: "Idle", working: "Working", waiting: "Needs you", error: "Error", done: "Done" };
const KIND: Record<NodeKind, string> = { agent: "agent", tool: "tool", user: "you" };
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const money = (amount: number) => {
  const abs = Math.abs(amount);
  const text = abs > 0 && abs < 0.005 ? "<$0.01" : `$${abs < 10 ? abs.toFixed(2) : Math.round(abs).toLocaleString("en-US")}`;
  return amount < 0 && text !== "$0.00" ? `-${text}` : text;
};
const pad2 = (n: number) => String(n).padStart(2, "0");
const duration = (ms: number) => {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  const m = Math.floor(ms / 60000);
  if (m < 60) return `${m}m ${pad2(Math.floor(ms / 1000) % 60)}s`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ${pad2(m % 60)}m` : `${Math.floor(h / 24)}d ${h % 24}h`;
};
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w.match(/[\p{L}\p{N}]/u)?.[0] ?? "")
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const TAU = Math.PI * 2;
/** Mean of positions on a circle (0..1), so 0.95 and 0.05 average to 0, not 0.5. */
const circularMean = (list: number[]) => {
  let sin = 0;
  let cos = 0;
  for (const t of list) (sin += Math.sin(t * TAU)), (cos += Math.cos(t * TAU));
  return ((Math.atan2(sin, cos) / TAU) % 1 + 1) % 1;
};
/** Point on an ellipse by arc length (0..1 from the top, clockwise), so nodes sit evenly spaced. */
const ellipse = (cx: number, cy: number, rx: number, ry: number) => {
  const lengths = [0];
  let px = cx;
  let py = cy - ry;
  for (let i = 1; i <= 240; i++) {
    const a = -Math.PI / 2 + (i / 240) * TAU;
    const x = cx + rx * Math.cos(a);
    const y = cy + ry * Math.sin(a);
    lengths.push(lengths[i - 1] + Math.hypot(x - px, y - py));
    px = x;
    py = y;
  }
  const total = lengths[240] || 1;
  return (t: number): Point => {
    const d = ((t % 1) + 1) % 1 * total;
    let i = 1;
    while (i < 240 && lengths[i] < d) i++;
    const f = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
    const a = -Math.PI / 2 + ((i - 1 + f) / 240) * TAU;
    return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) };
  };
};

const SIZES = { wide: { lead: 56, agent: 46, tool: 34, user: 34 }, narrow: { lead: 42, agent: 34, tool: 28, user: 28 } };

function layout(nodes: GraphNode[], links: [string, string][], w: number, h: number): Layout {
  const narrow = w < 520;
  const sizes = narrow ? SIZES.narrow : SIZES.wide;
  const padX = narrow ? 28 : 48;
  const half = sizes.tool / 2;
  const marginX = half + padX;
  const top = half + (narrow ? 40 : 46);
  const bottom = half + (narrow ? 40 : 46);
  const cx = w / 2;
  const rx = Math.max(40, w / 2 - marginX);
  const ry = Math.max(40, (h - top - bottom) / 2);
  const cy = top + ry;
  const ix = 0.5;
  const iy = narrow ? 0.64 : 0.5;
  const outer = ellipse(cx, cy, rx, ry);
  const inner = ellipse(cx, cy, rx * ix, ry * iy);
  const agents = nodes.filter((n) => n.kind === "agent");
  const lead = (agents.find((n) => n.lead) ?? agents[0])?.id;
  const others = agents.filter((n) => n.id !== lead);
  const outside = nodes.filter((n) => n.kind !== "agent");
  const spots = new Map<string, Spot>();
  const size = new Map<string, number>();
  const pop = new Map<string, number>();
  const draw = new Map<string, number>();
  if (lead) {
    spots.set(lead, { x: cx, y: cy, ring: 0 });
    pop.set(lead, 0);
    draw.set(lead, -1);
  }
  const angle = new Map<string, number>();
  others.forEach((n, i) => {
    const t = others.length === 1 ? 0.5 : (i + 0.5) / others.length;
    angle.set(n.id, t);
    spots.set(n.id, { ...inner(t), ring: 1 });
    draw.set(n.id, 140 + i * 90);
    pop.set(n.id, 140 + i * 90 + 260);
  });
  const near = new Map<string, string[]>();
  for (const [a, b] of links) near.set(a, [...(near.get(a) ?? []), b]), near.set(b, [...(near.get(b) ?? []), a]);
  // Tools and you sit on the outer ring near the agents that use them, in order around the ring.
  const order = outside.map((n, i) => {
    const t = (near.get(n.id) ?? []).map((id) => angle.get(id)).filter((t): t is number => t !== undefined);
    const pref = t.length ? circularMean(t) : n.kind === "user" ? 0 : (i + 0.5) / Math.max(1, outside.length);
    return { id: n.id, pref, i };
  });
  order.sort((a, b) => a.pref - b.pref || a.i - b.i);
  const count = order.length;
  if (count) {
    const offset = circularMean(order.map((o, i) => o.pref - i / count));
    order.forEach((o, i) => {
      spots.set(o.id, { ...outer(offset + i / count), ring: 2 });
    });
    [...order]
      .sort((a, b) => ((offset + order.indexOf(a) / count) % 1) - ((offset + order.indexOf(b) / count) % 1))
      .forEach((o, i) => {
        draw.set(o.id, 620 + i * 70);
        pop.set(o.id, 620 + i * 70 + 260);
      });
  }
  for (const n of nodes) size.set(n.id, n.id === lead ? sizes.lead : sizes[n.kind]);
  const snap = Math.min(96, w * 0.12);
  const gap = narrow ? { x: 64, y: 76 } : { x: 96, y: 84 };
  const free = (id: string, p: Point) =>
    [...spots].every(([other, q]) => other === id || Math.abs(q.x - p.x) > gap.x * 0.8 || Math.abs(q.y - p.y) > gap.y * 0.8);
  // Push crowded outer nodes outward until they have room.
  for (const n of outside) {
    const p = spots.get(n.id);
    if (!p || free(n.id, p)) continue;
    const dir = Math.atan2(p.y - cy, p.x - cx);
    search: for (let dist = 8; dist <= 120; dist += 8)
      for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
        const q = { x: p.x + Math.cos(dir + turn) * dist, y: p.y + Math.sin(dir + turn) * dist };
        if (!(q.x < marginX || q.x > w - marginX || q.y < top || q.y > h - bottom || !free(n.id, q))) {
          p.x = q.x;
          p.y = q.y;
          break search;
        }
      }
  }
  // Line a node up with the agent it hangs off, so its link is one straight line or a single elbow.
  for (const n of outside) {
    const p = spots.get(n.id);
    const linked = (near.get(n.id) ?? []).map((id) => spots.get(id));
    const anchor = linked.find((q) => q?.ring === 1) ?? linked.find((q) => q?.ring === 0);
    if (!p || !anchor) continue;
    const clear = (q: Point) => [...spots].every(([other, s]) => other === n.id || Math.abs(s.x - q.x) > gap.x || Math.abs(s.y - q.y) > gap.y);
    const dx = Math.abs(p.x - anchor.x);
    const dy = Math.abs(p.y - anchor.y);
    if (dx < 8 || (dx < snap && clear({ x: anchor.x, y: p.y }))) p.x = anchor.x;
    else if (dy < 8 || (dy < snap && clear({ x: p.x, y: anchor.y }))) p.y = anchor.y;
  }
  return { w, h, narrow, cx, cy, rx, ry, ix, iy, lead, spots, size, pop, draw };
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const CORNER = 8;

/** A link as a straight line or one elbow with a rounded corner, plus a point-at-length lookup for the streaks. */
function elbow(from: Point, to: Point, turn: "vh" | "hv"): Route {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const r = Math.min(CORNER, Math.abs(dx), Math.abs(dy));
  if (Math.abs(dx) < 1 || Math.abs(dy) < 1 || r < 0.5)
    return { d: `M${r1(from.x)} ${r1(from.y)}L${r1(to.x)} ${r1(to.y)}`, at: (t) => ({ x: from.x + dx * t, y: from.y + dy * t }) };
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  const corner = turn === "vh" ? { x: from.x, y: to.y } : { x: to.x, y: from.y };
  const a = turn === "vh" ? { x: corner.x, y: corner.y - sy * r } : { x: corner.x - sx * r, y: corner.y };
  const b = turn === "vh" ? { x: corner.x + sx * r, y: corner.y } : { x: corner.x, y: corner.y + sy * r };
  const d = `M${r1(from.x)} ${r1(from.y)}L${r1(a.x)} ${r1(a.y)}Q${r1(corner.x)} ${r1(corner.y)} ${r1(b.x)} ${r1(b.y)}L${r1(to.x)} ${r1(to.y)}`;
  const points = [from, a];
  for (let i = 1; i <= 6; i++) {
    const t = i / 6;
    const u = 1 - t;
    points.push({ x: u * u * a.x + 2 * u * t * corner.x + t * t * b.x, y: u * u * a.y + 2 * u * t * corner.y + t * t * b.y });
  }
  points.push(to);
  const lengths = [0];
  for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  const total = lengths[lengths.length - 1] || 1;
  return {
    d,
    at: (t) => {
      const len = clamp(t, 0, 1) * total;
      let i = 1;
      while (i < points.length - 1 && lengths[i] < len) i++;
      const f = (len - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
      return { x: points[i - 1].x + (points[i].x - points[i - 1].x) * f, y: points[i - 1].y + (points[i].y - points[i - 1].y) * f };
    },
  };
}

type Plan = { key: string; p: Spot; q: Spot; turn: "v" | "h" | "vh" | "hv"; op: number; oq: number };

/** Routes every link around the nodes; links that leave a node on the same side fan out side by side. */
function route(keys: string[], drawn: Map<string, Spot>, sizes: Map<string, number>, center: Point, spread: number) {
  const plans: Plan[] = [];
  const ports = new Map<string, { plan: Plan; end: "p" | "q"; order: number }[]>();
  const crossings = (path: Point[], skip: string[]) => {
    let n = 0;
    for (const [id, p] of drawn) {
      if (skip.includes(id)) continue;
      const pad = (sizes.get(id) ?? 34) / 2 + 6;
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1];
        const b = path[i];
        if (Math.min(a.x, b.x) - pad < p.x && p.x < Math.max(a.x, b.x) + pad && Math.min(a.y, b.y) - pad < p.y && p.y < Math.max(a.y, b.y) + pad) n++;
      }
    }
    return n;
  };
  const port = (id: string, side: string, entry: { plan: Plan; end: "p" | "q"; order: number }) => {
    const k = `${id}:${side}`;
    ports.set(k, [...(ports.get(k) ?? []), entry]);
  };
  for (const key of keys) {
    const [a, b] = key.split("|");
    const pa = drawn.get(a);
    const pb = drawn.get(b);
    if (!pa || !pb) continue;
    const forward = pa.ring < pb.ring || (pa.ring === pb.ring && a < b);
    const [fromId, toId] = forward ? [a, b] : [b, a];
    const p = forward ? pa : pb;
    const q = forward ? pb : pa;
    let turn: Plan["turn"];
    if (Math.abs(q.x - p.x) < 1) turn = "v";
    else if (Math.abs(q.y - p.y) < 1) turn = "h";
    else {
      const outward = Math.sign(q.x - p.x) === Math.sign(p.x - center.x) || Math.abs(p.x - center.x) < 1;
      const first = p.ring === 0 ? "vh" : p.ring === q.ring || outward ? "hv" : "vh";
      const other = first === "vh" ? "hv" : "vh";
      const path = (t: "vh" | "hv") => [p, t === "vh" ? { x: p.x, y: q.y } : { x: q.x, y: p.y }, q];
      turn = crossings(path(first), [fromId, toId]) > crossings(path(other), [fromId, toId]) ? other : first;
    }
    const plan: Plan = { key, p, q, turn, op: 0, oq: 0 };
    plans.push(plan);
    const leavesV = turn === "v" || turn === "vh";
    const entersV = turn === "v" || turn === "hv";
    const run = Math.abs(leavesV ? q.y - p.y : q.x - p.x);
    const back = Math.abs(leavesV ? q.x - p.x : q.y - p.y);
    const sideP = turn === "v" || turn === "h" ? 0 : Math.sign(leavesV ? q.x - p.x : q.y - p.y);
    const sideQ = turn === "v" || turn === "h" ? 0 : Math.sign(entersV ? p.x - q.x : p.y - q.y);
    port(fromId, leavesV ? (q.y > p.y ? "bottom" : "top") : q.x > p.x ? "right" : "left", { plan, end: "p", order: sideP * (1e5 - run) });
    port(toId, entersV ? (p.y > q.y ? "bottom" : "top") : p.x > q.x ? "right" : "left", { plan, end: "q", order: sideQ * (1e5 - back) });
  }
  for (const [k, list] of ports) {
    if (list.length < 2) continue;
    const size = sizes.get(k.slice(0, k.lastIndexOf(":"))) ?? 34;
    const step = Math.min(spread, (size * 0.6) / (list.length - 1));
    list.sort((a, b) => a.order - b.order);
    list.forEach((e, i) => {
      const off = (i - (list.length - 1) / 2) * step;
      if (e.end === "p") e.plan.op = off;
      else e.plan.oq = off;
    });
  }
  const routes = new Map<string, Route>();
  for (const { key, p, q, turn, op, oq } of plans) {
    if (turn === "v") {
      const x = p.x + (op || oq);
      routes.set(key, elbow({ x, y: p.y }, { x, y: q.y }, "vh"));
    } else if (turn === "h") {
      const y = p.y + (op || oq);
      routes.set(key, elbow({ x: p.x, y }, { x: q.x, y }, "hv"));
    } else if (turn === "vh") routes.set(key, elbow({ x: p.x + op, y: p.y }, { x: q.x, y: q.y + oq }, "vh"));
    else routes.set(key, elbow({ x: p.x, y: p.y + op }, { x: q.x + oq, y: q.y }, "hv"));
  }
  return routes;
}

const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

const GraphMark = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M8 8.4 3.2 4M8 8.4l5-4.2M8 8.4l4.4 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.5" />
    <circle cx="8" cy="8.4" r="2.4" fill="currentColor" />
    <circle cx="3.2" cy="4" r="1.6" fill="currentColor" />
    <circle cx="13" cy="4.2" r="1.6" fill="currentColor" />
    <circle cx="12.4" cy="12.4" r="1.6" fill="currentColor" />
  </svg>
);
const UserIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M6.57757 15.4816C5.1628 16.324 1.45336 18.0441 3.71266 20.1966C4.81631 21.248 6.04549 22 7.59087 22H16.4091C17.9545 22 19.1837 21.248 20.2873 20.1966C22.5466 18.0441 18.8372 16.324 17.4224 15.4816C14.1048 13.5061 9.89519 13.5061 6.57757 15.4816Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M16.5 6.5C16.5 8.98528 14.4853 11 12 11C9.51472 11 7.5 8.98528 7.5 6.5C7.5 4.01472 9.51472 2 12 2C14.4853 2 16.5 4.01472 16.5 6.5Z" stroke="currentColor" strokeWidth="1.8" />
  </svg>
);
const CloseIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M19 5L5 19M5 5L19 19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const ArrowOut = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M20 12L4 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M15 17C15 17 20 13.3176 20 12C20 10.6824 15 7 15 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const ArrowIn = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M4 12L20 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M9 17C9 17 4 13.3176 4 12C4 10.6824 9 7 9 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const CheckIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M5 14L8.5 17.5L19 6.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
  </svg>
);
const AlertIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 7V13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" />
    <path d="M12 17.5V17.6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.4" />
  </svg>
);
const ClockIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 6.5V12L15 14.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.8" />
  </svg>
);
const Spinner = () => (
  <svg className="ui-aggc__spin" width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
    <path d="M12 3.5A8.5 8.5 0 0 1 20.5 12" stroke="currentColor" strokeLinecap="round" strokeWidth="2.5" />
  </svg>
);

const SVG_NS = "http://www.w3.org/2000/svg";
const RIPPLE_MS = 720;
const LEAVE_MS = 420; // edge retract and node exit, used inside CSS

export function AgentGraph({
  nodes,
  calls = [],
  edges = [],
  now,
  heatWindow = 20000,
  onSelect,
  height,
  formatCost = money,
  title = "Agent graph",
  className,
}: AgentGraphProps) {
  void heatWindow; // shortcut: accepted for API parity; the original computes link heat from it but never renders it
  const stageRef = useRef<HTMLDivElement>(null);
  const pulseLayer = useRef<SVGGElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const [width, setWidth] = useState(0);
  const reduced = useReducedMotion();
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    setWidth(el.offsetWidth);
    const ro = new ResizeObserver(() => setWidth(el.offsetWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    if (now !== undefined) return;
    const t = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [now]);
  const at = now ?? clock;

  // Removed nodes stay for a moment so they can shrink away.
  const prevNodes = useRef(new Map<string, GraphNode>());
  const [ghosts, setGhosts] = useState<GraphNode[]>([]);
  const ids = new Set(nodes.map((n) => n.id));
  const leavingNodes = ghosts.filter((n) => !ids.has(n.id));
  const leaving = new Set(leavingNodes.map((n) => n.id));
  useLayoutEffect(() => {
    const gone = [...prevNodes.current.values()].filter((n) => !ids.has(n.id));
    prevNodes.current = new Map(nodes.map((n) => [n.id, n]));
    if (!gone.length) return;
    const goneIds = new Set(gone.map((n) => n.id));
    setGhosts((g) => [...g.filter((n) => !goneIds.has(n.id)), ...gone]);
    window.setTimeout(() => setGhosts((g) => g.filter((n) => !goneIds.has(n.id))), 460);
  });

  const all = [...nodes, ...leavingNodes];
  const byId = new Map(all.map((n) => [n.id, n]));
  const links = new Map<string, [string, string]>();
  const link = (a: string, b: string) => {
    if (a === b || !byId.has(a) || !byId.has(b)) return;
    const k = pairKey(a, b);
    if (!links.has(k)) links.set(k, a < b ? [a, b] : [b, a]);
  };
  edges.forEach(([a, b]) => link(a, b));
  calls.forEach((c) => Number.isFinite(c.at) && link(c.from, c.to));
  const linkList = [...links.entries()];
  const stageHeight = height ?? Math.round(width < 520 ? clamp(width * 1.7, 380, 640) : clamp(width * 0.6, 360, 520)) + 32;
  const liveLinks = linkList.filter(([, [a, b]]) => ids.has(a) && ids.has(b));
  const layoutKey = JSON.stringify([width, stageHeight, nodes.map((n) => [n.id, n.kind, +!!n.lead]), liveLinks.map(([k]) => k)]);
  const plan = useMemo(() => layout(nodes, liveLinks.map(([, p]) => p), width, stageHeight), [layoutKey]);

  let perMinute = 0;
  const valid = calls.filter((c) => c.from !== c.to && byId.has(c.from) && byId.has(c.to) && Number.isFinite(c.at));
  const recent = new Map<string, GraphCall[]>();
  const busy = new Map<string, number>();
  const traffic = new Map<string, Map<string, number>>();
  for (const c of valid) {
    if (c.at > at) continue;
    for (const end of [c.from, c.to]) {
      const list = recent.get(end) ?? [];
      list.push(c);
      if (list.length > 4) list.shift();
      recent.set(end, list);
      if (c.at > at - 60000) busy.set(end, (busy.get(end) ?? 0) + 1);
    }
    if (c.at > at - 60000) {
      const to = traffic.get(c.from) ?? new Map<string, number>();
      to.set(c.to, (to.get(c.to) ?? 0) + 1);
      traffic.set(c.from, to);
      perMinute++;
    }
  }

  const [hovered, setHovered] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const openNode = open ? byId.get(open) : undefined;
  const focus = hovered ?? (openNode ? open : null);
  const near = new Set<string>();
  if (focus) {
    near.add(focus);
    for (const [, [a, b]] of linkList) {
      if (a === focus) near.add(b);
      if (b === focus) near.add(a);
    }
  }
  const select = (next: string | null) => {
    setOpen(next);
    onSelect?.(next ? byId.get(next) ?? null : null);
  };
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const target = e.target as Element;
      if (!cardRef.current?.contains(target) && !target.closest?.("[data-agg-node]")) select(null);
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  });
  useEffect(() => {
    if (open && !byId.has(open)) setOpen(null);
  });

  // The animation runs outside React: node springs, link routes, streaks and ripples are written to the DOM per frame.
  const nodeEls = useRef(new Map<string, HTMLDivElement>());
  const edgeEls = useRef(new Map<string, SVGPathElement>());
  const sim = useRef<Sim>({ bodies: new Map(), drawn: new Map(), rings: new Map(), pulses: [], seq: 0, ripples: [], flashes: [], live: new Map(), readyAt: 0, routes: new Map(), routeSig: "" });
  const planRef = useRef(plan);
  planRef.current = plan;
  const linksRef = useRef(linkList);
  linksRef.current = linkList;
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  for (const [nodeId, spot] of plan.spots) sim.current.rings.set(nodeId, spot.ring);

  const step = (time: number, dt: number) => {
    const s = sim.current;
    const p = planRef.current;
    if (!p.w) return;
    s.readyAt ||= time;
    const still = reducedRef.current;
    for (const [nodeId, el] of nodeEls.current) {
      const spot = p.spots.get(nodeId);
      let body = s.bodies.get(nodeId);
      if (!body) {
        let start: Point | undefined = spot;
        // A node that joins later grows out of a node it is linked to.
        if (time - s.readyAt > 200 && !still)
          for (const [, [a, b]] of linksRef.current) {
            const other = a === nodeId ? b : b === nodeId ? a : null;
            const from = other ? s.drawn.get(other) : undefined;
            if (from) {
              start = from;
              break;
            }
          }
        if (!start) continue;
        body = { x: start.x, y: start.y, vx: 0, vy: 0 };
        s.bodies.set(nodeId, body);
      }
      if (spot) {
        if (still) {
          body.x = spot.x;
          body.y = spot.y;
          body.vx = body.vy = 0;
        } else if (dt > 0) {
          body.vx += (49 * (spot.x - body.x) - 14 * body.vx) * dt;
          body.vy += (49 * (spot.y - body.y) - 14 * body.vy) * dt;
          body.x += body.vx * dt;
          body.y += body.vy * dt;
        }
      }
      s.drawn.set(nodeId, { x: body.x, y: body.y, ring: s.rings.get(nodeId) ?? 2 });
      el.style.transform = `translate3d(${r1(body.x)}px, ${r1(body.y)}px, 0)`;
    }
    for (const nodeId of [...s.bodies.keys()])
      if (!nodeEls.current.has(nodeId)) {
        s.bodies.delete(nodeId);
        s.drawn.delete(nodeId);
      }
    const center = { x: p.cx, y: p.cy };
    const keys = [...edgeEls.current.keys()];
    let sig = `${p.w}:${p.h}:${keys.join(",")}`;
    for (const [nodeId, d] of s.drawn) sig += `|${nodeId}:${r1(d.x)},${r1(d.y)}`;
    if (sig !== s.routeSig) {
      s.routeSig = sig;
      s.routes = route(keys, s.drawn, p.size, center, p.narrow ? 6 : 8);
      for (const [k, el] of edgeEls.current) {
        const r = s.routes.get(k);
        if (r) el.setAttribute("d", r.d);
      }
    }
    const routes = s.routes;
    const layer = pulseLayer.current;
    const keep: Pulse[] = [];
    for (const pulse of s.pulses) {
      const from = s.drawn.get(pulse.from);
      const to = s.drawn.get(pulse.to);
      const key = pairKey(pulse.from, pulse.to);
      const edge = edgeEls.current.get(key);
      if (!from || !to || !layer || !edge) {
        pulse.el?.remove();
        if (pulse.live) unlive(key);
        continue;
      }
      pulse.dur ||= clamp((Math.hypot(to.x - from.x, to.y - from.y) * 1.15) / 0.3, 520, 1200);
      const t = (time - pulse.start) / pulse.dur;
      if (t < 0) {
        keep.push(pulse);
        continue;
      }
      if (!pulse.el) {
        const g = document.createElementNS(SVG_NS, "g");
        g.setAttribute("class", "ui-aggc__pulse");
        g.setAttribute("data-kind", pulse.kind);
        const grad = document.createElementNS(SVG_NS, "linearGradient");
        grad.id = `${id.replace(/:/g, "")}-s${++s.seq}`;
        grad.setAttribute("gradientUnits", "userSpaceOnUse");
        for (const [offset, opacity] of [["0", "0"], ["1", "1"]]) {
          const stop = document.createElementNS(SVG_NS, "stop");
          stop.setAttribute("offset", offset);
          stop.setAttribute("stop-opacity", opacity);
          stop.setAttribute("class", "ui-aggc__stop");
          grad.appendChild(stop);
        }
        const glow = document.createElementNS(SVG_NS, "path");
        glow.setAttribute("class", "ui-aggc__streak-glow");
        glow.setAttribute("stroke", `url(#${grad.id})`);
        glow.setAttribute("filter", `url(#${id}-blur)`);
        const streak = document.createElementNS(SVG_NS, "path");
        streak.setAttribute("class", "ui-aggc__streak");
        streak.setAttribute("stroke", `url(#${grad.id})`);
        g.append(grad, glow, streak);
        layer.appendChild(g);
        pulse.el = g;
        pulse.live = true;
        s.live.set(key, (s.live.get(key) ?? 0) + 1);
        edge.setAttribute("data-live", "");
      }
      if (t >= 1) {
        pulse.el.remove();
        unlive(key);
        arrive(pulse, time);
        continue;
      }
      const path = routes.get(key)!;
      const forward = from.ring < to.ring || (from.ring === to.ring && pulse.from < pulse.to);
      const eased = easeInOutSine(t);
      const tail = Math.min(0.3, 36 / (Math.hypot(to.x - from.x, to.y - from.y) * 1.15 || 1));
      const head = eased * (1 + tail);
      const lo = Math.max(0, head - tail);
      const hi = Math.min(1, head);
      const pts: Point[] = [];
      for (let i = 0; i <= 16; i++) {
        const u = lo + ((hi - lo) * i) / 16;
        pts.push(path.at(forward ? u : 1 - u));
      }
      const [grad, glow, streak] = pulse.el.children;
      const d = "M" + pts.map((q) => `${r1(q.x)} ${r1(q.y)}`).join("L");
      streak.setAttribute("d", d);
      glow.setAttribute("d", d);
      grad.setAttribute("x1", String(r1(pts[0].x)));
      grad.setAttribute("y1", String(r1(pts[0].y)));
      grad.setAttribute("x2", String(r1(pts[16].x)));
      grad.setAttribute("y2", String(r1(pts[16].y)));
      pulse.el.style.opacity = String(Math.min(1, t * 7, (1 - t) * 4));
      keep.push(pulse);
    }
    s.pulses = keep;
    const ripples: Ripple[] = [];
    for (const ripple of s.ripples) {
      const spot = s.drawn.get(ripple.node);
      const t = (time - ripple.start) / RIPPLE_MS;
      if (!spot || t >= 1 || !layer) {
        ripple.el?.remove();
        continue;
      }
      if (!ripple.el) {
        ripple.el = document.createElementNS(SVG_NS, "rect");
        ripple.el.setAttribute("class", "ui-aggc__ripple");
        ripple.el.setAttribute("data-kind", ripple.kind);
        layer.appendChild(ripple.el);
      }
      const half = (p.size.get(ripple.node) ?? 34) / 2;
      const e = easeOutCubic(t);
      ripple.el.setAttribute("cx", String(r1(spot.x)));
      ripple.el.setAttribute("cy", String(r1(spot.y)));
      const radius = half + 1 + e * (p.narrow ? 9 : 13);
      ripple.el.setAttribute("r", String(r1(radius)));
      if (ripple.el.tagName === "rect") {
        ripple.el.setAttribute("x", String(r1(spot.x - radius)));
        ripple.el.setAttribute("y", String(r1(spot.y - radius)));
        ripple.el.setAttribute("width", String(r1(radius * 2)));
        ripple.el.setAttribute("height", String(r1(radius * 2)));
        ripple.el.setAttribute("rx", String(r1(half * 0.5 + 1 + e * 4)));
      }
      ripple.el.style.opacity = String(0.55 * (1 - e));
      ripples.push(ripple);
    }
    s.ripples = ripples;
    s.flashes = s.flashes.filter((f) => time < f.until || (f.el.removeAttribute(f.attr), false));
  };
  const unlive = (key: string) => {
    const s = sim.current;
    const n = (s.live.get(key) ?? 1) - 1;
    if (n > 0) s.live.set(key, n);
    else {
      s.live.delete(key);
      edgeEls.current.get(key)?.removeAttribute("data-live");
    }
  };
  const flash = (el: Element | undefined, attr: string, until: number) => {
    if (!el) return;
    el.setAttribute(attr, "");
    sim.current.flashes.push({ el, attr, until });
  };
  const arrive = (pulse: Pulse, time: number) => {
    sim.current.ripples.push({ node: pulse.to, kind: pulse.kind, start: time });
    if (pulse.kind === "err") flash(edgeEls.current.get(pairKey(pulse.from, pulse.to)), "data-error", time + 1500);
    if ((pulse.kind === "req" || pulse.kind === "ask") && pulse.then) answer(pulse.call, pulse.to, pulse.from, pulse.then, time + 90);
  };
  const answer = (call: string, from: string, to: string, status: CallStatus, start: number) => {
    const user = nodesRef.current.get(from)?.kind === "user";
    sim.current.pulses.push({ call, from, to, kind: status === "error" ? "err" : user ? "askres" : "res", start, dur: 0 });
  };
  const nodesRef = useRef(byId);
  nodesRef.current = byId;
  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(() => {
    if (reduced) return;
    let frame = 0;
    let last = performance.now();
    let visible = true;
    const tick = (time: number) => {
      const dt = Math.min(0.05, Math.max(0, (time - last) / 1000));
      last = time;
      stepRef.current(time, dt);
      frame = visible && !document.hidden ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => {
      if (frame || !visible || document.hidden) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      wake();
    });
    if (stageRef.current) io.observe(stageRef.current);
    document.addEventListener("visibilitychange", wake);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      document.removeEventListener("visibilitychange", wake);
    };
  }, [reduced]);
  useLayoutEffect(() => {
    stepRef.current(performance.now(), 0);
  });

  // A new call sends a streak out; when it turns ok or error the answer travels back.
  const seen = useRef<Map<string, CallStatus> | null>(null);
  useLayoutEffect(() => {
    const first = seen.current === null;
    if (first) seen.current = new Map();
    const known = seen.current!;
    const time = performance.now();
    const s = sim.current;
    for (const c of valid) {
      const status = c.status ?? "ok";
      const before = known.get(c.id);
      if (status === before || (!first && c.at > at + 1)) continue;
      known.set(c.id, status);
      // Calls already there on mount, or older than 4 s when first seen, happened before: nothing travels.
      if (first || (before === undefined && c.at < at - 4000)) continue;
      const key = pairKey(c.from, c.to);
      if (reduced) {
        const edge = edgeEls.current.get(key);
        flash(edge, "data-live", time + 900);
        if (status === "error") flash(edge, "data-error", time + 1500);
        window.setTimeout(() => stepRef.current(performance.now(), 0), 1600);
        continue;
      }
      if (before === undefined) {
        const user = byId.get(c.to)?.kind === "user";
        s.pulses.push({ call: c.id, from: c.from, to: c.to, kind: user ? "ask" : "req", start: time, dur: 0, then: status === "pending" ? undefined : status });
      } else {
        const out = s.pulses.find((p) => p.call === c.id && (p.kind === "req" || p.kind === "ask"));
        if (out) out.then = status;
        else answer(c.id, c.to, c.from, status, time);
      }
    }
    if (known.size > calls.length * 2 + 100) {
      const live = new Set(calls.map((c) => c.id));
      for (const k of [...known.keys()]) if (!live.has(k)) known.delete(k);
    }
  }, [calls]);

  // The detail card sits beside its node, on the side facing the middle.
  useLayoutEffect(() => {
    const card = cardRef.current;
    const spot = open ? plan.spots.get(open) : undefined;
    if (!card || !spot || plan.narrow) return;
    const r = (plan.size.get(open!) ?? 40) / 2;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    const right = spot.x < plan.w / 2;
    card.style.left = `${clamp(right ? spot.x + r + 18 : spot.x - r - 18 - w, 8, plan.w - w - 8)}px`;
    card.style.top = `${clamp(spot.y - h / 2, 8, plan.h - h - 8)}px`;
  });

  const agents = nodes.filter((n) => n.kind === "agent");
  const tools = nodes.filter((n) => n.kind === "tool");
  const total = nodes.reduce((sum, n) => sum + (num(n.cost) ?? 0), 0);
  const waiting = nodes.filter((n) => n.status === "waiting");
  const failed = nodes.filter((n) => n.status === "error");

  // Entrance delays: the first layout builds up from the middle; anything added later appears at once.
  const delays = useRef(new Map<string, number>());
  const settled = useRef(false);
  if (width > 0) {
    for (const n of all) if (!delays.current.has(n.id)) delays.current.set(n.id, settled.current ? 0 : plan.pop.get(n.id) ?? 0);
    for (const [k, [a, b]] of linkList)
      if (!delays.current.has(k)) delays.current.set(k, settled.current ? 0 : Math.max(plan.draw.get(a) ?? 0, plan.draw.get(b) ?? 0));
    for (const k of [...delays.current.keys()]) if (!byId.has(k) && !links.has(k)) delays.current.delete(k);
  }
  useEffect(() => {
    if (width) settled.current = true;
  }, [width]);

  const latest = (nodeId: string) => [...(recent.get(nodeId) ?? [])].reverse();
  const callsOf = (nodeId: string) => busy.get(nodeId) ?? 0;

  const renderNode = (n: GraphNode) => {
    const d = plan.size.get(n.id) ?? 34;
    const gone = leaving.has(n.id);
    const isLead = n.id === plan.lead;
    const narrow = plan.narrow;
    const name = narrow ? n.short ?? n.name : n.name;
    const status = n.status ?? "idle";
    const line = n.kind !== "agent" || narrow ? undefined : status === "waiting" || status === "error" ? STATUS[status] : n.detail;
    const delay = delays.current.get(n.id) ?? 0;
    const count = callsOf(n.id);
    const spot = plan.spots.get(n.id);
    const above = !!spot && (n.kind === "agent" ? narrow && spot.ring === 1 && spot.y < plan.cy : spot.y < plan.cy - plan.ry * 0.45);
    return (
      <div
        key={n.id}
        className="ui-aggc__node"
        data-kind={n.kind}
        data-lead={isLead ? "" : undefined}
        data-status={status}
        data-leaving={gone ? "" : undefined}
        data-dim={focus && !near.has(n.id) ? "" : undefined}
        data-open={open === n.id ? "" : undefined}
        style={{ "--d": `${d}px`, zIndex: open === n.id || hovered === n.id ? 3 : isLead ? 2 : 1 } as CSSProperties}
        ref={(el) => {
          if (el) nodeEls.current.set(n.id, el);
          else nodeEls.current.delete(n.id);
        }}
      >
        <div className="ui-aggc__body" style={{ animationDelay: `${delay}ms` }}>
          <span className="ui-aggc__ring" aria-hidden="true" />
          <button
            type="button"
            className="ui-aggc__disc"
            data-agg-node=""
            data-logo={n.icon ? "" : undefined}
            title={[n.name, n.detail].filter(Boolean).join(" · ") || undefined}
            tabIndex={gone ? -1 : undefined}
            aria-label={`${n.name}, ${KIND[n.kind]}${n.status ? `, ${STATUS[status].toLowerCase()}` : ""}${n.doing ? `: ${n.doing}` : ""}. ${count} ${count === 1 ? "call" : "calls"} in the last minute`}
            aria-haspopup="dialog"
            aria-expanded={open === n.id}
            aria-controls={open === n.id ? id : undefined}
            onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(n.id)}
            onPointerLeave={() => setHovered((h) => (h === n.id ? null : h))}
            onFocus={() => setHovered(n.id)}
            onBlur={() => setHovered((h) => (h === n.id ? null : h))}
            onClick={() => select(open === n.id ? null : n.id)}
          >
            {n.icon ?? (n.kind === "user" ? <UserIcon /> : <span className="ui-aggc__initials">{initials(n.name)}</span>)}
          </button>
          <span className="ui-aggc__stroke" aria-hidden="true" />
          {(status === "waiting" || status === "error" || status === "done") && n.kind === "agent" && (
            <span className="ui-aggc__badge" data-status={status} aria-hidden="true">
              {status === "waiting" ? <ClockIcon /> : status === "error" ? <AlertIcon /> : <CheckIcon />}
            </span>
          )}
          {(name || line) && (
            <span className="ui-aggc__label" data-above={above ? "" : undefined} aria-hidden="true">
              {name && <span className="ui-aggc__name" dir="auto">{name}</span>}
              {line && (
                <span className="ui-aggc__line" dir="auto" data-status={status === "waiting" || status === "error" ? status : undefined}>
                  {line}
                </span>
              )}
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderCard = () => {
    if (!openNode) return null;
    const n = openNode;
    const status = n.status ?? "idle";
    const list = latest(n.id);
    const count = callsOf(n.id);
    const partners = linkList.filter(([, [a, b]]) => a === n.id || b === n.id).map(([, [a, b]]) => byId.get(a === n.id ? b : a)!);
    return (
      <div
        ref={cardRef}
        id={id}
        className="ui-aggc__card"
        role="dialog"
        aria-label={n.name}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          const nodeId = n.id;
          select(null);
          nodeEls.current.get(nodeId)?.querySelector("button")?.focus();
        }}
      >
        <div className="ui-aggc__card-head">
          <span className="ui-aggc__card-icon" data-kind={n.kind}>
            {n.icon ?? (n.kind === "user" ? <UserIcon /> : initials(n.name))}
          </span>
          <span className="ui-aggc__card-who">
            <span className="ui-aggc__card-name" dir="auto" title={n.name}>{n.name}</span>
            {n.detail && <span className="ui-aggc__card-detail" title={n.detail}>{n.detail}</span>}
          </span>
          {n.status && <span className="ui-aggc__pill" data-status={status}>{STATUS[status]}</span>}
          <button type="button" className="ui-aggc__close" aria-label="Close" autoFocus onClick={() => select(null)}>
            <CloseIcon />
          </button>
        </div>
        {n.doing ? (
          <p className="ui-aggc__doing" dir="auto">{n.doing}</p>
        ) : (
          partners.length > 0 && (
            <p className="ui-aggc__doing">
              {n.kind === "agent" ? "Works with " : "Used by "}
              {partners.map((p) => p.name).join(", ")}
            </p>
          )
        )}
        {list.length > 0 && (
          <ul className="ui-aggc__calls" aria-label="Latest calls">
            {list.map((c) => {
              const outgoing = c.from === n.id;
              const other = byId.get(outgoing ? c.to : c.from);
              const s = c.status ?? "ok";
              return (
                <li key={c.id} className="ui-aggc__call" data-status={s}>
                  <span className="ui-aggc__call-dir">
                    {outgoing ? <ArrowOut /> : <ArrowIn />}
                    <span className="ui-aggc__sr">{outgoing ? "To" : "From"}</span>
                  </span>
                  <span className="ui-aggc__call-icon" aria-hidden="true">
                    {other?.icon ?? (other?.kind === "user" ? <UserIcon /> : initials(other?.name ?? ""))}
                  </span>
                  <span className="ui-aggc__call-text" dir="auto" title={`${other?.name ?? ""}${c.label ? ` · ${c.label}` : ""}`}>
                    <span className="ui-aggc__call-who">{other?.name ?? (outgoing ? c.to : c.from)}</span>
                    {c.label && <span className="ui-aggc__call-label">{" · "}{c.label}</span>}
                  </span>
                  <span className="ui-aggc__call-end">
                    {s === "pending" ? <Spinner /> : s === "error" ? "Failed" : num(c.ms) === undefined ? "OK" : duration(Math.max(0, c.ms!))}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <div className="ui-aggc__card-foot">
          {num(n.cost) !== undefined && <span className="ui-aggc__card-cost">{formatCost(n.cost!)}</span>}
          <span>
            {count} {count === 1 ? "call" : "calls"} in the last minute
          </span>
        </div>
      </div>
    );
  };

  const ready = width > 0;
  const gradientId = id.replace(/:/g, "");
  return (
    <div className={["ui-aggc", className].filter(Boolean).join(" ")} data-narrow={plan.narrow ? "" : undefined} data-focus={focus ? "" : undefined}>
      <style href="ui-agent-graph-clean" precedence="default">{CSS}</style>
      <header className="ui-aggc__bar">
        <span className="ui-aggc__mark">
          <GraphMark />
        </span>
        <span className="ui-aggc__title" title={title}>{title}</span>
        {(waiting.length > 0 || failed.length > 0) && (
          <div className="ui-aggc__alerts" aria-live="polite">
            {(plan.narrow ? waiting.slice(0, 1) : waiting).map((n) => (
              <button key={n.id} type="button" className="ui-aggc__chip" data-kind="waiting" onClick={() => select(n.id)}>
                <ClockIcon />
                {plan.narrow ? (waiting.length > 1 ? `${waiting.length} need you` : "Needs you") : `${n.short ?? n.name} needs you`}
              </button>
            ))}
            {(plan.narrow ? failed.slice(0, 1) : failed).map((n) => (
              <button key={n.id} type="button" className="ui-aggc__chip" data-kind="error" onClick={() => select(n.id)}>
                <AlertIcon />
                {plan.narrow ? "Failed" : `${n.short ?? n.name} failed`}
              </button>
            ))}
          </div>
        )}
        <span className="ui-aggc__sum">
          <span>
            <b>{agents.length}</b> {agents.length === 1 ? "agent" : "agents"}
          </span>
          <span>
            <b>{tools.length}</b> {tools.length === 1 ? "tool" : "tools"}
          </span>
          <span>
            <b>{perMinute.toLocaleString("en-US")}</b> calls/min
          </span>
          <span className="ui-aggc__sum-cost">{formatCost(total)}</span>
        </span>
      </header>
      <div className="ui-aggc__panel">
        <div ref={stageRef} className="ui-aggc__stage" style={{ height: ready ? stageHeight : undefined }} role="group" aria-label={`${title}: ${agents.length} agents and ${tools.length} tools`}>
          {ready && (
            <svg className="ui-aggc__svg" width={plan.w} height={plan.h} aria-hidden="true">
              <defs>
                <radialGradient id={`${id}-glow`}>
                  <stop offset="0" style={{ stopColor: "var(--ui-aggc-glow)" }} />
                  <stop offset="1" style={{ stopColor: "var(--ui-aggc-glow)", stopOpacity: 0 }} />
                </radialGradient>
                <filter id={`${id}-blur`} x="-50%" y="-50%" width="200%" height="200%">
                  <feGaussianBlur stdDeviation="1.5" />
                </filter>
              </defs>
              <ellipse className="ui-aggc__halo" cx={plan.cx} cy={plan.cy} rx={plan.rx * plan.ix * 0.9} ry={plan.ry * plan.iy * 0.9} fill={`url(#${id}-glow)`} />
              <g>
                {linkList.map(([k, [a, b]]) => {
                  const na = byId.get(a);
                  const nb = byId.get(b);
                  const ask = (na?.status === "waiting" && nb?.kind === "user") || (nb?.status === "waiting" && na?.kind === "user");
                  const gone = leaving.has(a) || leaving.has(b);
                  const delay = delays.current.get(k) ?? 0;
                  return (
                    <path
                      key={k}
                      ref={(el) => {
                        if (el) {
                          if (!edgeEls.current.has(k)) sim.current.routeSig = "";
                          edgeEls.current.set(k, el);
                        } else edgeEls.current.delete(k);
                      }}
                      className="ui-aggc__edge"
                      pathLength={1}
                      data-ask={ask ? "" : undefined}
                      data-leaving={gone ? "" : undefined}
                      data-near={focus && near.has(a) && near.has(b) && (a === focus || b === focus) ? "" : undefined}
                      style={{ animationDelay: `${delay}ms` }}
                    />
                  );
                })}
              </g>
              <g ref={pulseLayer} />
            </svg>
          )}
          {ready && <div className="ui-aggc__nodes">{all.map(renderNode)}</div>}
          {renderCard()}
        </div>
        <div className="ui-aggc__legend" aria-hidden="true">
          {[
            ["call", "Call"],
            ["answer", "Answer"],
            ["ask", "Needs you"],
            ["error", "Failed"],
          ].map(([kind, text]) => (
            <span key={kind}>
              <svg width="20" height="8" viewBox="0 0 20 8">
                <defs>
                  <linearGradient id={`${gradientId}-lg-${kind}`} gradientUnits="userSpaceOnUse" x1="2" y1="4" x2="18" y2="4">
                    <stop offset="0" stopOpacity="0" className="ui-aggc__legend-stop" data-kind={kind} />
                    <stop offset="1" className="ui-aggc__legend-stop" data-kind={kind} />
                  </linearGradient>
                </defs>
                <path d="M2 4H18" className="ui-aggc__legend-streak" stroke={`url(#${gradientId}-lg-${kind})`} />
              </svg>
              {text}
            </span>
          ))}
        </div>
      </div>
      <ul className="ui-aggc__sr">
        {nodes.map((n) => {
          const to = new Map<string, number>();
          for (const [other, count] of traffic.get(n.id) ?? []) to.set(other, count);
          return (
            <li key={n.id}>
              {n.name}
              {" ("}
              {KIND[n.kind]}
              {n.status ? `, ${STATUS[n.status].toLowerCase()}` : ""}
              {")"}
              {n.doing ? `: ${n.doing}` : ""}
              {"."}
              {to.size > 0 && ` Calls in the last minute: ${[...to].map(([other, count]) => `${byId.get(other)?.name ?? other} ${count}`).join(", ")}.`}
              {num(n.cost) !== undefined && ` Cost ${formatCost(n.cost!)}.`}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const CSS = `@property --ui-aggc-state{syntax: "<color>";inherits: true;initial-value: transparent}@property --ui-aggc-state-bg{syntax: "<color>";inherits: true;initial-value: transparent}.ui-aggc{--ui-aggc-panel: #ffffff;--ui-aggc-card: #ffffff;--ui-aggc-strong: #000000;--ui-aggc-ink: rgba(0, 0, 0, 0.88);--ui-aggc-text: rgba(0, 0, 0, 0.61);--ui-aggc-muted: rgba(0, 0, 0, 0.45);--ui-aggc-faint: rgba(0, 0, 0, 0.27);--ui-aggc-line: rgba(0, 0, 0, 0.06);--ui-aggc-fill: rgba(0, 0, 0, 0.06);--ui-aggc-link: rgba(0, 0, 0, 0.07);--ui-aggc-pulse: rgba(0, 96, 226, 0.8);--ui-aggc-glow: rgba(130, 188, 255, 0.16);--ui-aggc-breath: rgba(0, 96, 226, 0.12);--ui-aggc-breath-out: rgba(0, 96, 226, 0.02);--ui-aggc-user-bg: rgba(0, 0, 0, 0.88);--ui-aggc-user-fg: #fcfcfc;--ui-aggc-brand-bg: #008ff519;--ui-aggc-brand-fg: #006dcbf2;--ui-aggc-ok: #30a46c;--ui-aggc-ok-bg: #00a43319;--ui-aggc-ok-fg: #007d2ee0;--ui-aggc-warn: #f5a524;--ui-aggc-warn-bg: #ff9c0029;--ui-aggc-warn-fg: #cc4e00;--ui-aggc-danger: #e5484d;--ui-aggc-danger-bg: #f52b0018;--ui-aggc-shine: rgba(255, 255, 255, 0.75);--ui-aggc-danger-fg: #d72400da;--ui-aggc-focus: rgba(0, 96, 226, 0.35);--ui-aggc-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.18), 0 1px 2px rgba(0, 0, 0, 0.05);--ui-aggc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-aggc-lift: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 1px 2px 0 rgba(0, 0, 0, 0.06), 0 4px 12px -4px rgba(0, 0, 0, 0.12);--ui-aggc-ease: cubic-bezier(0.32, 0.72, 0.24, 1);position: relative;box-sizing: border-box;width: 100%;min-width: 0;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-aggc-text);text-align: left;-webkit-font-smoothing: antialiased}.ui-aggc *, .ui-aggc *::before, .ui-aggc *::after{box-sizing: border-box}:where(.ui-aggc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}.ui-aggc button:focus-visible{outline: 2px solid var(--ui-aggc-focus);outline-offset: 1px}.ui-aggc p, .ui-aggc ul{margin: 0;padding: 0}.ui-aggc svg{display: block;flex: none;overflow: visible}.ui-aggc__bar{display: flex;flex-wrap: wrap;align-items: center;gap: 4px 8px;min-width: 0;margin-bottom: 16px}.ui-aggc__mark{display: grid;flex: none;place-items: center;width: 16px;color: var(--ui-aggc-pulse)}.ui-aggc__title{flex: 0 1 auto;min-width: 0;overflow: hidden;font-weight: 500;color: var(--ui-aggc-strong);white-space: nowrap;text-overflow: ellipsis}.ui-aggc__sum{display: flex;flex-wrap: wrap;justify-content: flex-end;align-items: center;gap: 2px 12px;margin-left: auto;font-size: 12px;line-height: 16px;color: var(--ui-aggc-muted);font-variant-numeric: tabular-nums;white-space: nowrap}.ui-aggc__sum b{font-weight: 500;color: var(--ui-aggc-ink)}.ui-aggc__sum-cost{min-width: 40px;font-weight: 500;color: var(--ui-aggc-ink);text-align: right}.ui-aggc[data-narrow] .ui-aggc__bar{row-gap: 6px}.ui-aggc[data-narrow] .ui-aggc__title{line-height: 22px}.ui-aggc[data-narrow] .ui-aggc__sum{flex-basis: 100%;justify-content: space-between;gap: 2px 8px;margin-left: 0}.ui-aggc__panel{position: relative;overflow: hidden;border-radius: 10px;background: var(--ui-aggc-panel);box-shadow: var(--ui-aggc-shadow)}.ui-aggc__stage{position: relative;width: 100%;min-height: 200px;container-type: inline-size}.ui-aggc__svg{position: absolute;inset: 0;pointer-events: none}.ui-aggc__halo{animation: ui-aggc-fade-in 1200ms ease both}.ui-aggc__edge{fill: none;stroke: var(--ui-aggc-link);stroke-width: 1.5;stroke-linecap: round;opacity: 1;stroke-dasharray: 1 1;stroke-dashoffset: 0;animation: ui-aggc-draw 560ms var(--ui-aggc-ease) backwards;transition: opacity 320ms ease, stroke 300ms ease}.ui-aggc__edge[data-ask]{stroke: var(--ui-aggc-warn);opacity: 0.9}.ui-aggc__edge[data-error]{stroke: var(--ui-aggc-danger);opacity: 1;transition-duration: 120ms, 120ms}.ui-aggc__edge[data-leaving]{stroke-dashoffset: 0;animation: ui-aggc-retract ${LEAVE_MS}ms var(--ui-aggc-ease) forwards}.ui-aggc[data-focus] .ui-aggc__edge:not([data-near]){opacity: 0.1}.ui-aggc[data-focus] .ui-aggc__edge[data-near]{opacity: 1}.ui-aggc[data-focus] .ui-aggc__pulse{opacity: 0.25}.ui-aggc__streak{fill: none;stroke-width: 2;stroke-linecap: round}.ui-aggc__streak-glow{fill: none;stroke-width: 4;stroke-linecap: round;opacity: 0.2}.ui-aggc__stop{stop-color: var(--ui-aggc-pulse)}.ui-aggc__pulse[data-kind="res"] .ui-aggc__stop{stop-color: var(--ui-aggc-ok)}.ui-aggc__pulse:is([data-kind="ask"], [data-kind="askres"]) .ui-aggc__stop{stop-color: var(--ui-aggc-warn)}.ui-aggc__pulse[data-kind="err"] .ui-aggc__stop{stop-color: var(--ui-aggc-danger)}.ui-aggc__ripple{fill: none;stroke: var(--ui-aggc-pulse);stroke-width: 1}.ui-aggc__ripple:is([data-kind="ask"], [data-kind="askres"]){stroke: var(--ui-aggc-warn)}.ui-aggc__ripple[data-kind="err"]{stroke: var(--ui-aggc-danger);stroke-width: 1.5}.ui-aggc__ripple[data-kind="res"]{stroke: var(--ui-aggc-ok)}.ui-aggc__nodes{position: absolute;inset: 0;pointer-events: none}.ui-aggc__node{position: absolute;top: 0;left: 0;width: 0;height: 0;transition: opacity 320ms ease;will-change: transform}.ui-aggc[data-focus] .ui-aggc__node[data-dim]{opacity: 0.3}.ui-aggc__body{position: absolute;top: 0;left: 0;transform-origin: 0 0;animation: ui-aggc-pop 560ms var(--ui-aggc-ease) both}.ui-aggc__node[data-leaving] .ui-aggc__body{animation: ui-aggc-out ${LEAVE_MS}ms var(--ui-aggc-ease) forwards}.ui-aggc__disc{position: absolute;top: calc(var(--d) / -2);left: calc(var(--d) / -2);display: grid;place-items: center;width: var(--d);height: var(--d);border-radius: 50%;background: var(--ui-aggc-card);box-shadow: inset 0 0 0 999px var(--ui-aggc-state-bg), var(--ui-aggc-shadow);color: var(--ui-aggc-text);pointer-events: auto;transition: width 300ms var(--ui-aggc-ease), height 300ms var(--ui-aggc-ease), top 300ms var(--ui-aggc-ease), left 300ms var(--ui-aggc-ease), box-shadow 240ms ease, transform 240ms var(--ui-aggc-ease)}.ui-aggc__disc::before{content: "";position: absolute;inset: -6px;border-radius: 50%}.ui-aggc__disc:hover, .ui-aggc__node[data-open] .ui-aggc__disc{transform: scale(1.06)}.ui-aggc__disc > svg{width: 46%;height: 46%}.ui-aggc__initials{font-size: 11px;font-weight: 500;color: var(--ui-aggc-text)}.ui-aggc__node[data-kind="agent"] .ui-aggc__disc{box-shadow: inset 0 0 0 999px var(--ui-aggc-state-bg), var(--ui-aggc-lift)}.ui-aggc__node[data-kind="agent"] .ui-aggc__disc > svg{width: 44%;height: 44%}.ui-aggc__node[data-kind="user"] .ui-aggc__disc{background: var(--ui-aggc-user-bg);color: var(--ui-aggc-user-fg);box-shadow: 0 1px 2px rgba(0, 0, 0, 0.16)}.ui-aggc__node[data-kind="user"] .ui-aggc__disc > svg{width: 42%;height: 42%}.ui-aggc__ring{position: absolute;top: calc(var(--d) / -2);left: calc(var(--d) / -2);width: var(--d);height: var(--d);border-radius: 50%;opacity: 0;transition: opacity 400ms ease}.ui-aggc__node[data-status="working"] .ui-aggc__ring{opacity: 1;animation: ui-aggc-breathe 2600ms ease-in-out infinite}.ui-aggc__node{--ui-aggc-state: transparent;--ui-aggc-state-bg: transparent;transition: opacity 320ms ease, --ui-aggc-state 480ms ease, --ui-aggc-state-bg 480ms ease}.ui-aggc__node[data-status="waiting"]{--ui-aggc-state: var(--ui-aggc-warn);--ui-aggc-state-bg: var(--ui-aggc-warn-bg)}.ui-aggc__node[data-status="error"]{--ui-aggc-state: var(--ui-aggc-danger);--ui-aggc-state-bg: var(--ui-aggc-danger-bg)}.ui-aggc__stroke{position: absolute;top: calc(var(--d) / -2);left: calc(var(--d) / -2);width: var(--d);height: var(--d);border-radius: 50%;background: conic-gradient(from 0deg, transparent 0deg, transparent 40deg, var(--ui-aggc-state) 360deg);-webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 1.25px), #000 calc(100% - 0.75px));mask: radial-gradient(farthest-side, transparent calc(100% - 1.25px), #000 calc(100% - 0.75px));pointer-events: none;animation: ui-aggc-spin 1200ms linear infinite;transition: width 300ms var(--ui-aggc-ease), height 300ms var(--ui-aggc-ease), top 300ms var(--ui-aggc-ease), left 300ms var(--ui-aggc-ease)}.ui-aggc__node:is([data-status="waiting"], [data-status="error"]) .ui-aggc__disc::after{content: "";position: absolute;inset: 0;border-radius: 50%;background: linear-gradient(110deg, transparent 30%, var(--ui-aggc-shine) 50%, transparent 70%) 130% 0 / 250% 100% no-repeat;pointer-events: none;animation: ui-aggc-shimmer 2400ms ease-in-out infinite}.ui-aggc__badge{position: absolute;top: calc(var(--d) * -0.36 - 8px);left: calc(var(--d) * 0.36 - 6px);display: grid;place-items: center;width: 14px;height: 14px;border-radius: 50%;box-shadow: 0 0 0 2px var(--ui-aggc-panel);color: #fff;pointer-events: none;animation: ui-aggc-pop 360ms var(--ui-aggc-ease) both}.ui-aggc__badge > svg{width: 10px;height: 10px}.ui-aggc__badge[data-status="waiting"]{background: var(--ui-aggc-warn)}.ui-aggc__badge[data-status="error"]{background: var(--ui-aggc-danger)}.ui-aggc__badge[data-status="done"]{background: color-mix(in srgb, var(--ui-aggc-ok) 18%, var(--ui-aggc-panel));color: var(--ui-aggc-ok)}.ui-aggc__label{position: absolute;top: calc(var(--d) / 2 + 5px);left: 0;display: grid;justify-items: center;padding: 0 5px;border-radius: 5px;background: var(--ui-aggc-panel);box-shadow: 0 0 6px 2px var(--ui-aggc-panel);transform: translateX(-50%);white-space: nowrap;pointer-events: none}.ui-aggc__label[data-above]{top: auto;bottom: calc(var(--d) / 2 + 5px)}.ui-aggc__node[data-kind="agent"] .ui-aggc__label{top: calc(var(--d) / 2 + 6px)}.ui-aggc__node[data-kind="agent"] .ui-aggc__label[data-above]{top: auto;bottom: calc(var(--d) / 2 + 6px)}.ui-aggc__name, .ui-aggc__line{width: max-content;max-width: 150px;overflow: hidden;text-overflow: ellipsis}.ui-aggc[data-narrow] :is(.ui-aggc__name, .ui-aggc__line){max-width: 72px}.ui-aggc__name{font-size: 12px;line-height: 16px;color: var(--ui-aggc-text)}.ui-aggc__node[data-kind="agent"] .ui-aggc__name{font-weight: 500;color: var(--ui-aggc-strong)}.ui-aggc__line{font-size: 11px;line-height: 14px;color: var(--ui-aggc-muted)}.ui-aggc__line[data-status="waiting"]{font-weight: 500;color: var(--ui-aggc-warn-fg)}.ui-aggc__line[data-status="error"]{font-weight: 500;color: var(--ui-aggc-danger-fg)}.ui-aggc[data-narrow] .ui-aggc__name{font-size: 11px;line-height: 14px}.ui-aggc[data-narrow] .ui-aggc__ring{--ui-aggc-b1: 4px;--ui-aggc-b2: 9px}.ui-aggc[data-narrow] .ui-aggc__label{padding: 0 4px}.ui-aggc__alerts{display: flex;flex-wrap: wrap;gap: 6px;min-width: 0}.ui-aggc__chip{display: inline-flex;align-items: center;gap: 4px;height: 22px;margin: -2px 0;padding: 0 7px 0 5px;border-radius: 5px;font-size: 12px;font-weight: 500;white-space: nowrap;animation: ui-aggc-rise 320ms var(--ui-aggc-ease) both;transition: filter 160ms ease}.ui-aggc__chip > svg{width: 13px;height: 13px}.ui-aggc__chip[data-kind="waiting"]{background: var(--ui-aggc-warn-bg);color: var(--ui-aggc-warn-fg)}.ui-aggc__chip[data-kind="error"]{background: var(--ui-aggc-danger-bg);color: var(--ui-aggc-danger-fg)}.ui-aggc__chip:hover{filter: saturate(1.3) brightness(0.97)}.ui-aggc__card{position: absolute;z-index: 5;display: grid;grid-template-columns: minmax(0, 1fr);gap: 10px;width: 260px;padding: 10px;border-radius: 10px;background: var(--ui-aggc-card);box-shadow: var(--ui-aggc-pop);animation: ui-aggc-rise 220ms var(--ui-aggc-ease) both}.ui-aggc[data-narrow] .ui-aggc__card{right: 8px;bottom: 8px;left: 8px;width: auto}.ui-aggc__card-head{display: flex;align-items: center;gap: 8px;min-width: 0}.ui-aggc__card-icon{display: grid;flex: none;place-items: center;width: 28px;height: 28px;border-radius: 50%;background: var(--ui-aggc-card);box-shadow: var(--ui-aggc-shadow);font-size: 10px;font-weight: 500;color: var(--ui-aggc-text)}.ui-aggc__card-icon > svg{width: 14px;height: 14px}.ui-aggc__card-icon[data-kind="user"]{background: var(--ui-aggc-user-bg);color: var(--ui-aggc-user-fg);box-shadow: none}.ui-aggc__card-who{display: grid;flex: 1;min-width: 0}.ui-aggc__card-name{overflow: hidden;font-weight: 500;line-height: 16px;color: var(--ui-aggc-strong);white-space: nowrap;text-overflow: ellipsis}.ui-aggc__card-detail{overflow: hidden;font-size: 11px;line-height: 14px;color: var(--ui-aggc-muted);white-space: nowrap;text-overflow: ellipsis}.ui-aggc__pill{flex: none;height: 18px;padding: 0 6px;border-radius: 4px;background: var(--ui-aggc-fill);font-size: 11px;font-weight: 500;line-height: 18px;color: var(--ui-aggc-text);white-space: nowrap}.ui-aggc__pill[data-status="working"]{background: var(--ui-aggc-brand-bg);color: var(--ui-aggc-brand-fg)}.ui-aggc__pill[data-status="waiting"]{background: var(--ui-aggc-warn-bg);color: var(--ui-aggc-warn-fg)}.ui-aggc__pill[data-status="error"]{background: var(--ui-aggc-danger-bg);color: var(--ui-aggc-danger-fg)}.ui-aggc__pill[data-status="done"]{background: var(--ui-aggc-ok-bg);color: var(--ui-aggc-ok-fg)}.ui-aggc__close{display: grid;flex: none;place-items: center;width: 24px;height: 24px;margin: -3px -3px -3px -2px;border-radius: 6px;color: var(--ui-aggc-muted);transition: background-color 160ms ease, color 160ms ease}.ui-aggc__close:hover{background: var(--ui-aggc-fill);color: var(--ui-aggc-ink)}.ui-aggc__doing{font-size: 12px;line-height: 16px;color: var(--ui-aggc-text);text-align: start;overflow-wrap: anywhere;white-space: pre-line}.ui-aggc__calls{display: grid;border-top: 0.5px solid var(--ui-aggc-line);border-bottom: 0.5px solid var(--ui-aggc-line);list-style: none}.ui-aggc__call{display: flex;align-items: center;gap: 6px;min-width: 0;height: 28px;font-size: 12px;line-height: 16px;animation: ui-aggc-rise 260ms var(--ui-aggc-ease) both}.ui-aggc__call + .ui-aggc__call{border-top: 0.5px solid var(--ui-aggc-line)}.ui-aggc__call-dir{display: grid;flex: none;place-items: center;color: var(--ui-aggc-faint)}.ui-aggc__call-icon{display: grid;flex: none;place-items: center;width: 16px;height: 16px;font-size: 7.5px;font-weight: 500;color: var(--ui-aggc-text)}.ui-aggc__call-icon > svg{width: 13px;height: 13px}.ui-aggc__call-text{flex: 1;min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis;color: var(--ui-aggc-muted)}.ui-aggc__call-who{font-weight: 500;color: var(--ui-aggc-ink)}.ui-aggc__call-end{flex: none;font-size: 11px;color: var(--ui-aggc-muted);font-variant-numeric: tabular-nums}.ui-aggc__call[data-status="pending"] .ui-aggc__call-end{color: var(--ui-aggc-brand-fg)}.ui-aggc__call[data-status="error"] .ui-aggc__call-end{font-weight: 500;color: var(--ui-aggc-danger-fg)}.ui-aggc__spin{animation: ui-aggc-spin 900ms linear infinite}.ui-aggc__card-foot{display: flex;align-items: center;gap: 8px;font-size: 12px;line-height: 16px;color: var(--ui-aggc-muted);font-variant-numeric: tabular-nums}.ui-aggc__card-cost{font-weight: 500;color: var(--ui-aggc-ink)}.ui-aggc__legend{display: flex;flex-wrap: wrap;justify-content: center;gap: 4px 14px;padding: 0 10px 10px;font-size: 11px;line-height: 16px;color: var(--ui-aggc-muted)}.ui-aggc__legend > span{display: inline-flex;align-items: center;gap: 6px}.ui-aggc__legend-streak{fill: none;stroke-width: 2;stroke-linecap: round}.ui-aggc__legend-stop{stop-color: var(--ui-aggc-pulse)}.ui-aggc__legend-stop[data-kind="answer"]{stop-color: var(--ui-aggc-ok)}.ui-aggc__legend-stop[data-kind="ask"]{stop-color: var(--ui-aggc-warn)}.ui-aggc__legend-stop[data-kind="error"]{stop-color: var(--ui-aggc-danger)}.ui-aggc__sr{position: absolute;width: 1px;height: 1px;margin: -1px;padding: 0;overflow: hidden;clip: rect(0 0 0 0);white-space: nowrap;border: 0}@property --ui-aggc-turn{syntax: "<angle>";inherits: false;initial-value: 0deg}.ui-aggc .ui-aggc__node{--ui-aggc-r: calc(var(--d) * 0.27)}.ui-aggc :is(.ui-aggc__disc, .ui-aggc__ring, .ui-aggc__disc::after){border-radius: var(--ui-aggc-r)}.ui-aggc .ui-aggc__disc::before{border-radius: calc(var(--ui-aggc-r) + 6px)}.ui-aggc .ui-aggc__badge{top: calc(var(--d) / -2 - 6px);left: calc(var(--d) / 2 - 9px)}.ui-aggc .ui-aggc__card-icon{border-radius: 8px}.ui-aggc .ui-aggc__stroke{box-sizing: border-box;padding: 1px;border-radius: var(--ui-aggc-r);background: conic-gradient(from var(--ui-aggc-turn), transparent 0deg, transparent 40deg, var(--ui-aggc-state) 360deg);-webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);-webkit-mask-composite: xor;mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);animation: ui-aggc-turn 1200ms linear infinite}@keyframes ui-aggc-turn{to{--ui-aggc-turn: 360deg}}@keyframes ui-aggc-draw{from{stroke-dashoffset: 1}}@keyframes ui-aggc-retract{from{stroke-dashoffset: 0}to{stroke-dashoffset: 1;opacity: 0}}@keyframes ui-aggc-pop{from{opacity: 0;transform: scale(0.4)}}@keyframes ui-aggc-out{to{opacity: 0;transform: scale(0.5)}}@keyframes ui-aggc-rise{from{opacity: 0;transform: translateY(4px) scale(0.98)}}@keyframes ui-aggc-fade-in{from{opacity: 0}}@keyframes ui-aggc-breathe{0%, 100%{box-shadow: 0 0 0 var(--ui-aggc-b1, 5px) var(--ui-aggc-breath)}50%{box-shadow: 0 0 0 var(--ui-aggc-b2, 11px) var(--ui-aggc-breath-out)}}@keyframes ui-aggc-shimmer{0%{background-position: 130% 0}55%, 100%{background-position: -30% 0}}@keyframes ui-aggc-spin{to{transform: rotate(360deg)}}@media (prefers-reduced-motion: reduce){.ui-aggc *, .ui-aggc *::before, .ui-aggc *::after{animation: none !important;transition: none !important}.ui-aggc__edge{stroke-dasharray: none}}:where([data-reduce="1"]) .ui-aggc *, :where([data-reduce="1"]) .ui-aggc *::before, :where([data-reduce="1"]) .ui-aggc *::after{animation: none !important;transition: none !important}:where([data-reduce="1"]) .ui-aggc__edge{stroke-dasharray: none}:where(.dark, [data-theme="dark"]) .ui-aggc{--ui-aggc-panel: #1c1c1f;--ui-aggc-card: #232326;--ui-aggc-strong: #ffffff;--ui-aggc-ink: rgba(255, 255, 255, 0.9);--ui-aggc-text: rgba(255, 255, 255, 0.62);--ui-aggc-muted: rgba(255, 255, 255, 0.45);--ui-aggc-faint: rgba(255, 255, 255, 0.28);--ui-aggc-line: rgba(255, 255, 255, 0.08);--ui-aggc-fill: rgba(255, 255, 255, 0.08);--ui-aggc-link: rgba(255, 255, 255, 0.08);--ui-aggc-pulse: #70b8ff;--ui-aggc-glow: rgba(79, 143, 219, 0.14);--ui-aggc-breath: rgba(112, 184, 255, 0.16);--ui-aggc-breath-out: rgba(112, 184, 255, 0.03);--ui-aggc-user-bg: rgba(255, 255, 255, 0.92);--ui-aggc-user-fg: #141416;--ui-aggc-brand-bg: #0077ff3a;--ui-aggc-brand-fg: #70b8ff;--ui-aggc-ok: #3dd68c;--ui-aggc-ok-bg: #00f04a1f;--ui-aggc-ok-fg: #3dd68c;--ui-aggc-warn: #ffa057;--ui-aggc-warn-bg: #fb6a0025;--ui-aggc-warn-fg: #ffa057;--ui-aggc-danger: #ff6369;--ui-aggc-danger-bg: #ff35232b;--ui-aggc-shine: rgba(255, 255, 255, 0.16);--ui-aggc-danger-fg: #ff977d;--ui-aggc-focus: rgba(91, 154, 255, 0.45);--ui-aggc-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6);--ui-aggc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-aggc-lift: 0 0 0 0.5px rgba(255, 255, 255, 0.14), 0 1px 2px 0 rgba(0, 0, 0, 0.4), 0 4px 12px -4px rgba(0, 0, 0, 0.5)}`;

/* Demo: a 14-second loop of a pricing launch – the Orchestrator splits the work, four agents call their tools,
   the Coder's checkout tests fail once and the Writer asks you before posting. Stripe joins mid-loop. */

const ClaudeLogo = () => <svg viewBox="0 0 1200 1200" aria-hidden="true"><path fill="#D97757" d="M 233.959793 800.214905 L 468.644287 668.536987 L 472.590637 657.100647 L 468.644287 650.738403 L 457.208069 650.738403 L 417.986633 648.322144 L 283.892639 644.69812 L 167.597321 639.865845 L 54.926208 633.825623 L 26.577238 627.785339 L 3.3e-05 592.751709 L 2.73832 575.27533 L 26.577238 559.248352 L 60.724873 562.228149 L 136.187973 567.382629 L 249.422867 575.194763 L 331.570496 580.026978 L 453.261841 592.671082 L 472.590637 592.671082 L 475.328857 584.859009 L 468.724915 580.026978 L 463.570557 575.194763 L 346.389313 495.785217 L 219.543671 411.865906 L 153.100723 363.543762 L 117.181267 339.060425 L 99.060455 316.107361 L 91.248367 266.01355 L 123.865784 230.093994 L 167.677887 233.073853 L 178.872513 236.053772 L 223.248367 270.201477 L 318.040283 343.570496 L 441.825592 434.738342 L 459.946411 449.798706 L 467.194672 444.64447 L 468.080597 441.020203 L 459.946411 427.409485 L 392.617493 305.718323 L 320.778564 181.932983 L 288.80542 130.630859 L 280.348999 99.865845 C 277.369171 87.221436 275.194641 76.590698 275.194641 63.624268 L 312.322174 13.20813 L 332.8591 6.604126 L 382.389313 13.20813 L 403.248352 31.328979 L 434.013519 101.71814 L 483.865753 212.537048 L 561.181274 363.221497 L 583.812134 407.919434 L 595.892639 449.315491 L 600.40271 461.959839 L 608.214783 461.959839 L 608.214783 454.711609 L 614.577271 369.825623 L 626.335632 265.61084 L 637.771851 131.516846 L 641.718201 93.745117 L 660.402832 48.483276 L 697.530334 24.000122 L 726.52356 37.852417 L 750.362549 72 L 747.060486 94.067139 L 732.886047 186.201416 L 705.100708 330.52356 L 686.979919 427.167847 L 697.530334 427.167847 L 709.61084 415.087341 L 758.496704 350.174561 L 840.644348 247.490051 L 876.885925 206.738342 L 919.167847 161.71814 L 946.308838 140.29541 L 997.61084 140.29541 L 1035.38269 196.429626 L 1018.469849 254.416199 L 965.637634 321.422852 L 921.825562 378.201538 L 859.006714 462.765259 L 819.785278 530.41626 L 823.409424 535.812073 L 832.75177 534.92627 L 974.657776 504.724915 L 1051.328979 490.872559 L 1142.818848 475.167786 L 1184.214844 494.496582 L 1188.724854 514.147644 L 1172.456421 554.335693 L 1074.604126 578.496765 L 959.838989 601.449829 L 788.939636 641.879272 L 786.845764 643.409485 L 789.261841 646.389343 L 866.255127 653.637634 L 899.194702 655.409424 L 979.812134 655.409424 L 1129.932861 666.604187 L 1169.154419 692.537109 L 1192.671265 724.268677 L 1188.724854 748.429688 L 1128.322144 779.194641 L 1046.818848 759.865845 L 856.590759 714.604126 L 791.355774 698.335754 L 782.335693 698.335754 L 782.335693 703.731567 L 836.69812 756.885986 L 936.322205 846.845581 L 1061.073975 962.81897 L 1067.436279 991.490112 L 1051.409424 1014.120911 L 1034.496704 1011.704712 L 924.885986 929.234924 L 882.604126 892.107544 L 786.845764 811.48999 L 780.483276 811.48999 L 780.483276 819.946289 L 802.550415 852.241699 L 919.087341 1027.409424 L 925.127625 1081.127686 L 916.671204 1098.604126 L 886.469849 1109.154419 L 853.288696 1103.114136 L 785.073914 1007.355835 L 714.684631 899.516785 L 657.906067 802.872498 L 650.979858 806.81897 L 617.476624 1167.704834 L 601.771851 1186.147705 L 565.530212 1200 L 535.328857 1177.046997 L 519.302124 1139.919556 L 535.328857 1066.550537 L 554.657776 970.792053 L 570.362488 894.68457 L 584.536926 800.134277 L 592.993347 768.724976 L 592.429626 766.630859 L 585.503479 767.516968 L 514.22821 865.369263 L 405.825531 1011.865906 L 320.053711 1103.677979 L 299.516815 1111.812256 L 263.919525 1093.369263 L 267.221497 1060.429688 L 287.114136 1031.114136 L 405.825531 880.107361 L 477.422913 786.52356 L 523.651062 732.483276 L 523.328918 724.671265 L 520.590698 724.671265 L 205.288605 929.395935 L 149.154434 936.644409 L 124.993355 914.01355 L 127.973183 876.885986 L 139.409409 864.80542 L 234.201385 799.570435 L 233.879227 799.8927 Z" /></svg>;

const GeminiLogo = () => {
  const gradient = "gm" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return <svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id={gradient} x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse"><stop stopColor="#1C7DFF" /><stop offset="0.52" stopColor="#1C69FF" /><stop offset="1" stopColor="#B04DFF" /></linearGradient></defs><path fill={`url(#${gradient})`} d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81" /></svg>;
};

const NODES: GraphNode[] = [{ id: `lead`, kind: `agent`, name: `Orchestrator`, short: `Lead`, detail: `Opus 5.5`, icon: <ClaudeLogo />, lead: true }, { id: `research`, kind: `agent`, name: `Researcher`, short: `Research`, detail: `Sonnet 5.5`, icon: <ClaudeLogo /> }, { id: `analyst`, kind: `agent`, name: `Analyst`, detail: `Gemini 3.8 Pro`, icon: <GeminiLogo /> }, { id: `coder`, kind: `agent`, name: `Coder`, detail: `GPT-6 Sol`, icon: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-aggc-strong, var(--ui-agg-ink, #000))` }}><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" /></svg> }, { id: `writer`, kind: `agent`, name: `Writer`, detail: `Sonnet 5.5`, icon: <ClaudeLogo /> }, { id: `web`, kind: `tool`, name: `Web search`, short: `Search`, detail: `Search API`, icon: <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ color: `#2f6bff` }}><path d="M17.5 17.5L22 22" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><path d="M20 11C20 6.02944 15.9706 2 11 2C6.02944 2 2 6.02944 2 11C2 15.9706 6.02944 20 11 20C15.9706 20 20 15.9706 20 11Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg> }, { id: `notion`, kind: `tool`, name: `Notion`, detail: `Launch workspace`, icon: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-aggc-strong, var(--ui-agg-ink, #000))` }}><path d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z" /></svg> }, { id: `hubspot`, kind: `tool`, name: `HubSpot`, detail: `CRM`, icon: <svg viewBox="0 0 24 24" fill="#FF7A59" aria-hidden="true"><path d="M18.164 7.93V5.084a2.198 2.198 0 001.267-1.978v-.067A2.2 2.2 0 0017.238.845h-.067a2.2 2.2 0 00-2.193 2.193v.067a2.196 2.196 0 001.252 1.973l.013.006v2.852a6.22 6.22 0 00-2.969 1.31l.012-.01-7.828-6.095A2.497 2.497 0 104.3 4.656l-.012.006 7.697 5.991a6.176 6.176 0 00-1.038 3.446c0 1.343.425 2.588 1.147 3.607l-.013-.02-2.342 2.343a1.968 1.968 0 00-.58-.095h-.002a2.033 2.033 0 102.033 2.033 1.978 1.978 0 00-.1-.595l.005.014 2.317-2.317a6.247 6.247 0 104.782-11.134l-.036-.005zm-.964 9.378a3.206 3.206 0 113.215-3.207v.002a3.206 3.206 0 01-3.207 3.207z" /></svg> }, { id: `db`, kind: `tool`, name: `Database`, short: `DB`, detail: `Postgres, read-only`, icon: <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{ color: `#0e9f8e` }}><ellipse cx="12" cy="5" rx="8" ry="3" stroke="currentColor" strokeWidth="2" /><path d="M20 12C20 13.6569 16.4183 15 12 15C7.58172 15 4 13.6569 4 12" stroke="currentColor" strokeWidth="2" /><path d="M20 5V19C20 20.6569 16.4183 22 12 22C7.58172 22 4 20.6569 4 19V5" stroke="currentColor" strokeWidth="2" /></svg> }, { id: `github`, kind: `tool`, name: `GitHub`, detail: `acme/web`, icon: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: `var(--ui-aggc-strong, var(--ui-agg-ink, #181717))` }}><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" /></svg> }, { id: `stripe`, kind: `tool`, name: `Stripe`, detail: `Payments, test mode`, icon: <svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#635BFF" /><path fill="#fff" transform="translate(5 5) scale(0.5833)" d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z" /></svg> }, { id: `slack`, kind: `tool`, name: `Slack`, detail: `#launch`, icon: <svg viewBox="0 0 49.883 49.877" fill="none" aria-hidden="true"><g transform="translate(0 0)"><path d="M18.3549 10.4784C15.4713 10.4784 13.1157 8.12279 13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V10.4784H18.3549Z" fill="#36C5F0" /><path d="M18.3575 13.12C21.2411 13.12 23.5967 15.4756 23.5967 18.3592C23.5967 21.2428 21.2411 23.5984 18.3575 23.5984H5.2392C2.35561 23.5984 0 21.2428 0 18.3592C0 15.4756 2.35561 13.12 5.2392 13.12H18.3575Z" fill="#36C5F0" /></g><g transform="translate(26.28 0)"><path d="M13.1244 18.3592C13.1244 15.4756 15.48 13.12 18.3636 13.12C21.2472 13.12 23.6028 15.4756 23.6028 18.3592C23.6028 21.2428 21.2472 23.5984 18.3636 23.5984H13.1244V18.3592Z" fill="#2EB67D" /><path d="M10.4785 18.3575C10.4785 21.2411 8.12286 23.5967 5.23927 23.5967C2.35568 23.5967 7.4362e-05 21.2411 7.4362e-05 18.3575V5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0C8.12286 0 10.4785 2.35561 10.4785 5.2392V18.3575Z" fill="#2EB67D" /></g><g transform="translate(0 26.28)"><path d="M10.4784 5.2392C10.4784 8.12279 8.12279 10.4784 5.2392 10.4784C2.35561 10.4784 0 8.12279 0 5.2392C0 2.35561 2.35561 0 5.2392 0H10.4784V5.2392Z" fill="#E01E5A" /><path d="M13.1157 5.2392C13.1157 2.35561 15.4713 0 18.3549 0C21.2385 0 23.5941 2.35561 23.5941 5.2392V18.3575C23.5941 21.2411 21.2385 23.5967 18.3549 23.5967C15.4713 23.5967 13.1157 21.2411 13.1157 18.3575V5.2392Z" fill="#E01E5A" /></g><g transform="translate(26.28 26.28)"><path d="M5.23927 13.1157C8.12286 13.1157 10.4785 15.4713 10.4785 18.3549C10.4785 21.2385 8.12286 23.5941 5.23927 23.5941C2.35568 23.5941 7.4362e-05 21.2385 7.4362e-05 18.3549V13.1157H5.23927Z" fill="#ECB22E" /><path d="M5.23927 10.4784C2.35568 10.4784 7.4362e-05 8.12279 7.4362e-05 5.2392C7.4362e-05 2.35561 2.35568 0 5.23927 0H18.3576C21.2412 0 23.5968 2.35561 23.5968 5.2392C23.5968 8.12279 21.2412 10.4784 18.3576 10.4784H5.23927Z" fill="#ECB22E" /></g></svg> }, { id: `you`, kind: `user`, name: `You`, icon: <svg viewBox="0 0 107 107" fill="currentColor" aria-hidden="true" style={{ width: `38%`, height: `38%` }}><path d="M106.447 67.3367C106.447 69.7104 104.523 71.6348 102.149 71.6348H75.928C73.5542 71.6348 71.6299 73.5591 71.6299 75.9329V102.16C71.6299 104.534 69.7056 106.458 67.3318 106.458H35.8198C35.8185 106.458 35.8174 106.459 35.8174 106.46C35.8174 106.462 35.8163 106.463 35.8149 106.463H4.29811C1.92433 106.463 0 104.539 0 102.165V39.1262C0 36.7525 1.92433 34.8281 4.29811 34.8281H30.5193C32.8931 34.8281 34.8174 32.9038 34.8174 30.53V4.29812C34.8174 1.92433 36.7417 0 39.1155 0H102.149C104.523 0 106.447 1.92433 106.447 4.29811V67.3367ZM35.8174 66.3425C35.8174 68.7163 37.7417 70.6406 40.1155 70.6406H66.3318C68.7056 70.6406 70.6299 68.7163 70.6299 66.3425V40.1155C70.6299 37.7417 68.7056 35.8174 66.3318 35.8174H40.1155C37.7417 35.8174 35.8174 37.7417 35.8174 40.1155V66.3425Z" /></svg>, doing: `Asked for the pricing launch` }];

const EDGES: [string, string][] = [[`you`, `lead`], [`lead`, `research`], [`lead`, `analyst`], [`lead`, `coder`], [`lead`, `writer`], [`lead`, `slack`], [`research`, `web`], [`research`, `notion`], [`analyst`, `db`], [`analyst`, `hubspot`], [`coder`, `github`], [`coder`, `stripe`], [`writer`, `notion`], [`writer`, `slack`], [`writer`, `you`]];

// [from, to, start s, duration s, label, fails]
type ScriptRow = [string, string, number, number, string, boolean?];
const SCRIPT: ScriptRow[] = [[`you`, `lead`, 0, 12.2, `Ship the new pricing page`], [`lead`, `research`, 0.5, 5.6, `Compare competitor pricing`], [`lead`, `coder`, 0.8, 10.4, `Build the page and checkout`], [`lead`, `analyst`, 1.1, 6, `Pull plan usage numbers`], [`lead`, `writer`, 1.4, 9.5, `Write and announce the copy`], [`research`, `web`, 1.2, 0.9, `pricing linear.app`], [`research`, `web`, 1.9, 0.8, `pricing notion.so`], [`research`, `web`, 2.6, 0.9, `pricing vercel.com`], [`research`, `web`, 3.3, 0.7, `G2 reviews about price`], [`research`, `web`, 4, 0.8, `pricing figma.com`], [`research`, `notion`, 4.8, 0.7, `Save the comparison`], [`research`, `notion`, 5.5, 0.6, `Add the sources`], [`analyst`, `db`, 1.7, 0.9, `Seats per plan`], [`analyst`, `hubspot`, 2.1, 0.9, `Deals lost on price`], [`analyst`, `db`, 2.6, 0.8, `Revenue per seat`], [`analyst`, `db`, 3.4, 1, `Churn by plan`], [`analyst`, `hubspot`, 4.1, 0.8, `Top objections`], [`analyst`, `db`, 4.7, 0.8, `Upgrades in 90 days`], [`analyst`, `hubspot`, 6.2, 0.7, `Tag the lost deals`], [`coder`, `github`, 1.5, 0.8, `Create branch pricing-v2`], [`coder`, `github`, 2.8, 1, `Read PricingTable.tsx`], [`coder`, `github`, 4, 0.9, `Commit the new layout`], [`coder`, `stripe`, 5.3, 0.8, `Create three prices`], [`coder`, `stripe`, 6.1, 0.7, `Create coupon LAUNCH20`], [`coder`, `stripe`, 7, 0.8, `Test a checkout session`], [`coder`, `github`, 8, 1, `Run the checkout tests`, true], [`coder`, `github`, 10.6, 0.8, `Fix the coupon, run again`], [`coder`, `github`, 11.5, 0.7, `Open PR #482`], [`writer`, `notion`, 2.4, 0.7, `Read the brief`], [`writer`, `notion`, 3.6, 0.8, `Draft the plan copy`], [`writer`, `notion`, 5, 0.8, `Draft the announcement`], [`writer`, `notion`, 6.1, 0.7, `Add the Analyst's numbers`], [`writer`, `you`, 7, 2.2, `Post the announcement to #launch?`], [`writer`, `slack`, 9.6, 0.7, `Post to #launch`], [`writer`, `slack`, 10.4, 0.6, `Ping @design for the hero`], [`lead`, `slack`, 12.3, 0.6, `Summary to #team`], [`analyst`, `db`, 12.8, 0.8, `Refresh the dashboard`], [`research`, `web`, 13.2, 0.6, `Check annual discounts`]];

// Per agent: [from s, status, doing]
const STATES: Record<string, [number, NodeStatus, string][]> = { lead: [[0, `working`, `Splitting the launch into four jobs`], [2, `working`, `Waiting on four agents`], [12.4, `done`, `Sent you the summary`]], research: [[0, `idle`, `Waiting for a job`], [1, `working`, `Reading the pricing pages of five competitors`], [4.7, `working`, `Saving the comparison to Notion`], [6.2, `done`, `The comparison is in Notion`]], analyst: [[0, `idle`, `Waiting for a job`], [1.5, `working`, `Counting seats and upgrades per plan`], [4, `working`, `Reading lost deals in HubSpot`], [7, `done`, `Sent the usage summary to the Orchestrator`]], coder: [[0, `idle`, `Waiting for a job`], [1.3, `working`, `Building the pricing page on a new branch`], [5, `working`, `Setting up prices and a coupon in Stripe`], [7.9, `working`, `Running the checkout tests`], [9, `error`, `2 of 14 checkout tests fail \u2013 the coupon isn't applied`], [10.6, `working`, `Fixing the coupon and running the tests again`], [12.2, `done`, `Opened PR #482`]], writer: [[0, `idle`, `Waiting for a job`], [1.9, `working`, `Drafting the copy for the three plans`], [7, `waiting`, `Asks you: post the announcement to #launch?`], [9.2, `working`, `Posting the announcement`], [11, `done`, `The announcement is live in #launch`]] };

const LOOP = 14;
const STRIPE_WINDOW = [4.8, 13.4];
const LEAD_IN = 1.5;
const callCost = (row: ScriptRow, i: number) => (row[0] === "you" ? 0 : row[0] === "lead" ? 0.021 : 0.004 + (((i * 37) % 7) * 0.001));
const PER_LOOP = new Map<string, number>();
SCRIPT.forEach((row, i) => PER_LOOP.set(row[0], (PER_LOOP.get(row[0]) ?? 0) + callCost(row, i)));

function scene(t: number, start: number) {
  const loop = Math.floor(t / LOOP);
  const local = t - loop * LOOP;
  const stripe = local >= STRIPE_WINDOW[0] && local < STRIPE_WINDOW[1];
  const nodes = NODES.filter((n) => n.id !== "stripe" || stripe).map((n): GraphNode => {
    const states = STATES[n.id];
    const cost = PER_LOOP.has(n.id)
      ? loop * PER_LOOP.get(n.id)! + SCRIPT.reduce((sum, row, i) => sum + (row[0] === n.id && row[2] <= local ? callCost(row, i) : 0), 0)
      : undefined;
    if (!states) return n.kind === "user" ? n : { ...n, cost };
    const [, status, doing] = [...states].reverse().find(([from]) => local >= from) ?? states[0];
    return { ...n, status, doing, cost };
  });
  const ids = new Set(nodes.map((n) => n.id));
  const calls: GraphCall[] = [];
  for (let k = Math.max(0, loop - 4); k <= loop; k++)
    SCRIPT.forEach(([from, to, at, secs, label, fails], i) => {
      const t0 = k * LOOP + at;
      if (t0 > t || !ids.has(from) || !ids.has(to)) return;
      calls.push({ id: `${k}:${i}`, from, to, label, at: start + t0 * 1000, ms: secs * 1000, status: t >= t0 + secs ? (fails ? "error" : "ok") : "pending" });
    });
  calls.sort((a, b) => a.at - b.at);
  return { nodes, calls, edges: EDGES.filter(([a, b]) => ids.has(a) && ids.has(b)) };
}

function DemoBody() {
  const [t, setT] = useState(0);
  const [start] = useState(() => Date.now());
  const began = useRef(performance.now());
  useEffect(() => {
    const i = window.setInterval(() => setT(Math.max(0, (performance.now() - began.current) / 1000 - LEAD_IN)), 100);
    return () => window.clearInterval(i);
  }, []);
  const { nodes, calls, edges } = scene(t, start);
  return (
    <div className="agg-demo" style={{ display: "grid", gridTemplateColumns: "minmax(0, 780px)", justifyContent: "center", width: "100%" }}>
      <AgentGraph nodes={nodes} calls={calls} edges={edges} now={start + t * 1000} />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .agg-demo{box-sizing:border-box;align-self:start;margin-top:48px;padding-inline:24px}@media (width<=760px){.stage .agg-demo{margin-top:84px;padding-inline:0}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-agent-graph" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
