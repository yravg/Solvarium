// Decision Tree, template 1: affectUI's Decision Tree (clean style), ported one to one.
// An agent asks how to go on; the question branches into its options and what each one leads to. Picking a branch
// (or writing your own instruction) fades the others, draws the path on to its outcome and moves to the next decision.
import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { useReducedMotion } from "../_shared";

export type DecisionFlag = { text: string; note: string; source?: string };
/** A string, or an array of strings and flags; flags are marked and explain themselves on hover, focus or F. */
export type DecisionText = string | (string | DecisionFlag)[];
export type DecisionOption = {
  label: string;
  icon?: ReactNode;
  effects?: DecisionText[];
  apps?: ReactNode[];
  pick?: boolean;
  next?: { question: string; options: DecisionOption[] };
};
export type Decision = {
  id: string;
  question: string;
  context?: string;
  agent: string;
  model?: string;
  icon?: ReactNode;
  risk?: "high" | "medium" | "low";
  options: DecisionOption[];
};
export type DecisionChoice =
  | { index: number; option: DecisionOption; then?: { index: number; option: DecisionOption } }
  | { other: string };
export type DecisionTreeHandle = {
  hover(index: number | null): void;
  choose(index: number): void;
  setOther(text: string): void;
  send(): void;
  next(): void;
  previous(): void;
  peek(index: number | null): void;
};
export type DecisionTreeProps = {
  decisions: Decision[];
  onChoose?: (decision: Decision, choice: DecisionChoice) => string | void | Promise<string | void>;
  allowOther?: boolean;
  title?: string;
  ref?: Ref<DecisionTreeHandle>;
  className?: string;
};

type Picked = { id: string; i: number; j?: number; other?: string; answer?: string; leaving?: boolean };
type Box = { l: number; t: number; r: number; b: number; h: number };
type Link = { id: string; b: number; s?: number; kind: "branch" | "leaf" | "sub" | "out"; d: string };

const RISK = { high: "High risk", medium: "Medium risk", low: "Low risk" };
const initial = (name: string) => (name.match(/[\p{L}\p{N}]/u)?.[0] ?? "").toUpperCase() || "AI";
const count = new Intl.NumberFormat("en-US");
const PICK_MS = 1500; // a picked path stays before the tree fades
const REPLY_MS = 2600; // same, after your own instruction
const FADE_MS = 280;
const parts = (text: DecisionText | undefined) => (text === undefined ? [] : typeof text === "string" ? [text] : text);
const effectsOf = (decision: Decision) =>
  decision.options.flatMap((o) => (o.next ? o.next.options.flatMap((s) => s.effects ?? []) : o.effects ?? []));
const on = (value: unknown) => (value ? "" : undefined);

const Check = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M5 14L8.5 17.5L19 6.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
  </svg>
);
const Warning = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M13.9248 21H10.0752C5.44476 21 3.12955 21 2.27636 19.4939C1.42317 17.9879 2.60736 15.9914 4.97574 11.9985L6.90057 8.75333C9.17559 4.91778 10.3131 3 12 3C13.6869 3 14.8244 4.91777 17.0994 8.75332L19.0243 11.9985C21.3926 15.9914 22.5768 17.9879 21.7236 19.4939C20.8704 21 18.5552 21 13.9248 21Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
    <path d="M12 9V13" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
    <path d="M12 16.8V17" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4" />
  </svg>
);
const Branches = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="3.5" cy="8" r="2" stroke="currentColor" strokeWidth="1.4" />
    <circle cx="12.5" cy="3.5" r="2" stroke="currentColor" strokeWidth="1.4" />
    <circle cx="12.5" cy="12.5" r="2" stroke="currentColor" strokeWidth="1.4" />
    <path d="M5.5 8H7.5C8.3 8 8.5 7.6 8.5 6.8V5C8.5 4 9 3.5 10 3.5H10.5M8.5 8.2V11C8.5 12 9 12.5 10 12.5H10.5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.4" />
  </svg>
);
const CheckBadge = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M18.9905 19H19M18.9905 19C18.3678 19.6175 17.2393 19.4637 16.4479 19.4637C15.4765 19.4637 15.0087 19.6537 14.3154 20.347C13.7251 20.9374 12.9337 22 12 22C11.0663 22 10.2749 20.9374 9.68457 20.347C8.99128 19.6537 8.52349 19.4637 7.55206 19.4637C6.76068 19.4637 5.63218 19.6175 5.00949 19C4.38181 18.3776 4.53628 17.2444 4.53628 16.4479C4.53628 15.4414 4.31616 14.9786 3.59938 14.2618C2.53314 13.1956 2.00002 12.6624 2 12C2.00001 11.3375 2.53312 10.8044 3.59935 9.73817C4.2392 9.09832 4.53628 8.46428 4.53628 7.55206C4.53628 6.76065 4.38249 5.63214 5 5.00944C5.62243 4.38178 6.7556 4.53626 7.55208 4.53626C8.46427 4.53626 9.09832 4.2392 9.73815 3.59937C10.8044 2.53312 11.3375 2 12 2C12.6625 2 13.1956 2.53312 14.2618 3.59937C14.9015 4.23907 15.5355 4.53626 16.4479 4.53626C17.2393 4.53626 18.3679 4.38247 18.9906 5C19.6182 5.62243 19.4637 6.75559 19.4637 7.55206C19.4637 8.55858 19.6839 9.02137 20.4006 9.73817C21.4669 10.8044 22 11.3375 22 12C22 12.6624 21.4669 13.1956 20.4006 14.2618C19.6838 14.9786 19.4637 15.4414 19.4637 16.4479C19.4637 17.2444 19.6182 18.3776 18.9905 19Z" stroke="currentColor" strokeWidth="1.6" />
    <path d="M9 12.8929C9 12.8929 10.2 13.5447 10.8 14.5C10.8 14.5 12.6 10.75 15 9.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" />
  </svg>
);

export function DecisionTree({ decisions, onChoose, allowOther = true, title = "Decisions", ref, className }: DecisionTreeProps) {
  const reduced = useReducedMotion();
  const tipId = `${useId()}-tip`;
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const growRef = useRef<HTMLDivElement>(null);
  const mirrorRef = useRef<HTMLSpanElement>(null);
  const nodes = useRef(new Map<string, HTMLElement>());
  const flagEls = useRef(new Map<number, HTMLElement>());
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);
  const nodeRef = (key: string) => (el: HTMLElement | null) => {
    el ? nodes.current.set(key, el) : nodes.current.delete(key);
  };

  const [done, setDone] = useState<Record<string, boolean>>({});
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [otherOpen, setOtherOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [peek, setPeek] = useState<number | null>(null);
  const [hoverFlag, setHoverFlag] = useState<number | null>(null);
  const [pressed, setPressed] = useState<string | null>(null);
  const [announce, setAnnounce] = useState("");
  const [narrow, setNarrow] = useState(false);

  // Repeated ids still get their own key.
  const keys = new Map<Decision, string>();
  const seen = new Map<string, number>();
  for (const d of decisions) {
    const n = seen.get(d.id) ?? 0;
    seen.set(d.id, n + 1);
    keys.set(d, n ? `${d.id}#${n}` : d.id);
  }
  const keyOf = (d: Decision) => keys.get(d) ?? d.id;
  const waiting = decisions.filter((d) => !done[keyOf(d)]);
  const lastIndex = useRef(0);
  const found = waiting.findIndex((d) => keyOf(d) === currentId);
  const index = found >= 0 ? found : Math.min(lastIndex.current, waiting.length - 1);
  const current = index >= 0 ? waiting[index] : undefined;
  const total = decisions.length;
  const decided = Object.keys(done).length;

  useLayoutEffect(() => {
    lastIndex.current = Math.max(0, index);
    current && keyOf(current) !== currentId && setCurrentId(keyOf(current));
  });
  useLayoutEffect(() => {
    setHover(null);
    setPicked(null);
    setOtherOpen(false);
    setDraft("");
    setPeek(null);
    setHoverFlag(null);
  }, [current && keyOf(current)]);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    setNarrow(root.clientWidth < 640);
    const ro = new ResizeObserver(() => setNarrow(root.clientWidth < 640));
    ro.observe(root);
    return () => ro.disconnect();
  }, []);

  const press = (name: string) => {
    setPressed(name);
    later(() => setPressed((p) => (p === name ? null : p)), 220);
  };
  const finish = (decision: Decision, delay: number) => {
    const fade = reduced ? 0 : FADE_MS;
    later(() => setPicked((p) => (p && p.id === keyOf(decision) ? { ...p, leaving: true } : p)), delay);
    later(() => {
      setDone((d) => ({ ...d, [keyOf(decision)]: true }));
      rootRef.current?.contains(document.activeElement) && requestAnimationFrame(() => rootRef.current?.focus({ preventScroll: true }));
    }, delay + fade);
  };
  const followUp =
    current && picked?.id === keyOf(current) && picked.other === undefined && picked.j === undefined ? current.options[picked.i]?.next : undefined;

  const choose = (i: number) => {
    if (!current) return;
    const decision = current;
    if (followUp && picked) {
      const sub = followUp.options[i];
      if (!sub) return;
      press(`sopt:${picked.i}:${i}`);
      setHover(null);
      setPeek(null);
      setPicked({ ...picked, j: i });
      setAnnounce(`${sub.label} – picked. ${decision.agent.trim() || "The agent"} goes ahead.`);
      onChoose?.(decision, { index: picked.i, option: decision.options[picked.i], then: { index: i, option: sub } });
      finish(decision, PICK_MS);
      return;
    }
    if (picked) return;
    if (allowOther && i === decision.options.length) {
      press("other");
      setOtherOpen(true);
      setHover(i);
      requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
      return;
    }
    const option = decision.options[i];
    if (option) {
      press(`opt:${i}`);
      setHover(null);
      setPeek(null);
      setPicked({ id: keyOf(decision), i });
      if (option.next) {
        setAnnounce(`${option.label} – picked. Next: ${option.next.question}`);
        return;
      }
      setAnnounce(`${option.label} – picked. ${decision.agent.trim() || "The agent"} goes ahead.`);
      onChoose?.(decision, { index: i, option });
      finish(decision, PICK_MS);
    }
  };
  const send = () => {
    const text = draft.trim();
    if (!current || !text || picked) return;
    const decision = current;
    press("send");
    setPicked({ id: keyOf(decision), i: decision.options.length, other: text });
    setAnnounce(`Sent to the ${(decision.agent.trim() || "Agent").toLowerCase()}: ${text}`);
    Promise.resolve(onChoose?.(decision, { other: text })).then((reply) => {
      later(() => {
        const answer = reply || "Got it – I'll take it from here.";
        setPicked((p) => (p && p.id === keyOf(decision) ? { ...p, answer } : p));
        setAnnounce(`${decision.agent.trim() || "Agent"}: ${answer}`);
      }, 700);
      finish(decision, REPLY_MS);
    });
  };
  const step = (delta: number) => {
    waiting.length < 2 || !current || picked || setCurrentId(keyOf(waiting[(index + delta + waiting.length) % waiting.length]));
  };
  const flags = current ? effectsOf(current).flatMap((e) => parts(e)).filter((p): p is DecisionFlag => typeof p !== "string") : [];
  const nextFlag = () => flags.length && setPeek((p) => (p === null ? 0 : p + 1 >= flags.length ? null : p + 1));

  useImperativeHandle(ref, () => ({
    hover: (i) => (!picked || followUp) && setHover(i),
    choose,
    setOther: (text) => {
      otherOpen || setOtherOpen(true);
      setDraft(text);
    },
    send,
    next: () => step(1),
    previous: () => step(-1),
    peek: (i) => setPeek(i),
  }));

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.nativeEvent.isComposing || !current || (e.target as HTMLElement).closest("textarea, input") || e.metaKey || e.ctrlKey || e.altKey) return;
    const run = (fn: () => void) => {
      e.preventDefault();
      fn();
    };
    const n = Number(e.key);
    const max = followUp ? followUp.options.length : current.options.length + +!!allowOther;
    if (n >= 1 && n <= max) return run(() => choose(n - 1));
    const action = ({
      arrowright: () => step(1),
      j: () => step(1),
      arrowleft: () => step(-1),
      k: () => step(-1),
      f: () => void nextFlag(),
      escape: () => (peek === null ? setOtherOpen(false) : setPeek(null)),
    } as Record<string, () => void>)[e.key.toLowerCase()];
    action && run(action);
  };

  const [links, setLinks] = useState<Link[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const tree = treeRef.current;
    if (!tree || !current) return;
    const measure = () => {
      const offset = (el: HTMLElement) => {
        let l = 0;
        let t = 0;
        for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) (l += n.offsetLeft), (t += n.offsetTop);
        return { l, t };
      };
      const origin = offset(tree);
      const box = (key: string): Box | null => {
        const el = nodes.current.get(key);
        if (!el || !el.offsetParent) return null;
        const o = offset(el);
        const l = o.l - origin.l;
        const t = o.t - origin.t;
        return { l, t, r: l + el.offsetWidth, b: t + el.offsetHeight, h: el.offsetHeight };
      };
      // Left to right: out, round corner, along, round corner, in.
      const across = (x1: number, y1: number, x2: number, y2: number) => {
        const dy = y2 - y1;
        if (Math.abs(dy) < 2) return `M${x1} ${y1}H${x2}`;
        const mid = Math.round(x1 + (x2 - x1) / 2);
        const r = Math.min(8, Math.abs(dy) / 2, (x2 - x1) / 2);
        const dir = Math.sign(dy);
        return `M${x1} ${y1}H${mid - r}Q${mid} ${y1} ${mid} ${y1 + dir * r}V${y2 - dir * r}Q${mid} ${y2} ${mid + r} ${y2}H${x2}`;
      };
      // Top to bottom: down a rail, one round corner, into the node.
      const down = (x1: number, y1: number, x2: number, y2: number) => {
        if (x2 - x1 < 2) return `M${x1} ${y1}V${y2}`;
        const r = Math.min(8, (y2 - y1) / 2, (x2 - x1) / 2);
        return `M${x1} ${y1}V${y2 - r}Q${x1} ${y2} ${x1 + r} ${y2}H${x2}`;
      };
      const root = box("root");
      if (!root) return;
      const next: Link[] = [];
      const branches = current.options.length + +!!allowOther;
      for (let i = 0; i < branches; i++) {
        const opt = box(`opt:${i}`);
        if (!opt) continue;
        const y = i === current.options.length ? opt.t + 18 : opt.t + opt.h / 2;
        next.push({ id: `b${i}`, b: i, kind: "branch", d: narrow ? down(root.l + 18, root.b, opt.l, opt.t + Math.min(18, opt.h / 2)) : across(root.r, root.t + root.h / 2, opt.l, y) });
        const end = box(`leaf:${i}`) ?? box(`subq:${i}`);
        end && next.push({ id: `l${i}`, b: i, kind: "leaf", d: narrow ? down(opt.l + 16, opt.b, end.l, end.t + Math.min(14, end.h / 2)) : across(opt.r, opt.t + opt.h / 2, end.l, end.t + end.h / 2) });
        const subq = box(`subq:${i}`);
        const subs = current.options[i]?.next?.options ?? [];
        subq &&
          subs.forEach((_, j) => {
            const s = box(`sopt:${i}:${j}`);
            s && next.push({ id: `s${i}-${j}`, b: i, s: j, kind: "sub", d: down(subq.l + 14, subq.b, s.l, s.t + Math.min(16, s.h / 2)) });
          });
      }
      const out = nodes.current.get("out");
      if (out && picked) {
        const from = (picked.j === undefined ? null : box(`sopt:${picked.i}:${picked.j}`)) ?? box(`leaf:${picked.i}`) ?? box(`opt:${picked.i}`);
        if (from && picked.other !== undefined && !narrow) {
          out.style.left = `${from.r + 24}px`;
          out.style.maxWidth = `${Math.max(120, Math.min(280, tree.clientWidth - (from.r + 24)))}px`;
          out.style.top = `${from.t}px`;
          const o = box("out")!;
          next.push({ id: "o", b: picked.i, kind: "out", d: across(from.r, from.t + 18, o.l, o.t + 18) });
        } else if (from) {
          out.style.left = `${from.l + 24}px`;
          out.style.maxWidth = `${Math.max(120, Math.min(280, tree.clientWidth - (from.l + 24)))}px`;
          out.style.top = `${from.b + 14}px`;
          const o = box("out")!;
          next.push({ id: "o", b: picked.i, kind: "out", d: down(from.l + 12, from.b, o.l, o.t + Math.min(16, o.h / 2)) });
        }
      }
      const json = JSON.stringify(next);
      setLinks((prev) => (JSON.stringify(prev) === json ? prev : next));
      setSize((prev) => (prev.w === tree.scrollWidth && prev.h === tree.scrollHeight ? prev : { w: tree.scrollWidth, h: tree.scrollHeight }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(tree);
    for (const el of nodes.current.values()) ro.observe(el);
    return () => ro.disconnect();
  });

  // "Other…" grows with its text (52 to 72px), measured on a hidden mirror.
  useLayoutEffect(() => {
    const grow = growRef.current;
    const mirror = mirrorRef.current;
    const input = inputRef.current;
    if (!grow || !mirror || !input) return;
    const height = Math.min(Math.max(mirror.offsetHeight, 52), 72);
    grow.style.height || (grow.style.height = "32px");
    requestAnimationFrame(() => {
      grow.style.height = `${height}px`;
    });
    const full = mirror.offsetHeight > 72;
    input.style.overflowY = full ? "auto" : "hidden";
    full && (input.scrollTop = input.scrollHeight);
  });

  const activeFlag = hoverFlag ?? peek;
  const canPeek = !picked || !!followUp;
  const tip = activeFlag !== null && canPeek ? flags[activeFlag] : undefined;
  useLayoutEffect(() => {
    const el = tipRef.current;
    const body = bodyRef.current;
    const flag = activeFlag === null ? undefined : flagEls.current.get(activeFlag);
    if (!el || !body || !flag) return;
    const frame = body.getBoundingClientRect();
    const scale = body.offsetWidth ? frame.width / body.offsetWidth : 1;
    const rects = flag.getClientRects();
    const first = rects[0] ?? flag.getBoundingClientRect();
    const last = rects[rects.length - 1] ?? first;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const top = (first.top - frame.top) / scale;
    const bottom = (last.bottom - frame.top) / scale;
    const x = (first.left + first.width / 2 - frame.left) / scale;
    const above = bottom + 8 + h > body.offsetHeight - 4 && top - h - 8 >= 4;
    const left = Math.max(10, Math.min(x - w / 2, body.offsetWidth - w - 10));
    el.style.top = `${above ? top - h - 8 : bottom + 8}px`;
    el.style.left = `${left}px`;
    el.style.setProperty("--x", `${x - left}px`);
    el.dataset.side = above ? "above" : "below";
  });

  const renderText = (text: DecisionText, counter: { n: number }) =>
    parts(text).map((part, k) => {
      if (typeof part === "string") return <span key={k}>{part}</span>;
      const n = counter.n++;
      const lit = activeFlag === n && canPeek;
      return (
        <mark
          key={k}
          ref={(el) => {
            el ? flagEls.current.set(n, el) : flagEls.current.delete(n);
          }}
          className="ui-dctc__flag"
          data-on={on(lit)}
          tabIndex={0}
          aria-label={`${part.text} – the agent is unsure`}
          aria-describedby={lit ? tipId : undefined}
          onMouseEnter={() => setHoverFlag(n)}
          onMouseLeave={() => setHoverFlag((f) => (f === n ? null : f))}
          onFocus={() => setPeek(n)}
          onBlur={() => setPeek((f) => (f === n ? null : f))}
        >
          {part.text}
        </mark>
      );
    });

  const renderTree = (decision: Decision) => {
    const counter = { n: 0 };
    const mine = picked?.id === keyOf(decision) ? picked : null;
    const otherIndex = decision.options.length;
    const dim = (i: number) => (mine ? mine.i !== i : hover !== null && hover !== i);
    const hot = (i: number) => (mine ? mine.i === i : hover === i);
    const live = (i: number) => !!mine && mine.i === i && mine.other === undefined;
    const soft = (i: number, j: number) => live(i) && (mine!.j === undefined ? hover !== null && hover !== j : mine!.j !== j);
    const subHot = (i: number, j: number) => live(i) && (mine!.j === undefined ? hover === j : mine!.j === j);
    const asking = !!mine && mine.other === undefined && mine.j === undefined && !!decision.options[mine.i]?.next;
    const final = !!mine && !asking;
    const apps = (list?: ReactNode[]) =>
      !!list?.length && (
        <span className="ui-dctc__apps" aria-hidden="true">
          {list.map((app, k) => (
            <span key={k} className="ui-dctc__app">
              {app}
            </span>
          ))}
        </span>
      );
    const label = (o: DecisionOption) => (
      <span className="ui-dctc__label">
        {o.icon && (
          <span className="ui-dctc__icon" aria-hidden="true">
            {o.icon}
          </span>
        )}
        <span className="ui-dctc__label-text" dir="auto">
          {o.label}
        </span>
      </span>
    );
    const row = (i: number, branch: ReactNode, after: ReactNode) => (
      <div
        key={i}
        className="ui-dctc__row"
        data-dim={on(dim(i))}
        style={{ "--i": i } as CSSProperties}
        onMouseEnter={() => !mine && setHover(i)}
        onMouseLeave={() => !mine && !otherOpen && setHover(null)}
      >
        {branch}
        {after}
      </div>
    );
    const agentName = (decision.agent.trim() || "Agent").toLowerCase();

    return (
      <div key={keyOf(decision)} ref={treeRef} className="ui-dctc__tree" data-picked={on(mine)} data-final={on(final)} data-leaving={on(mine?.leaving)}>
        <svg className="ui-dctc__links" width={size.w} height={size.h} aria-hidden="true">
          {links.map((link) => {
            const option = decision.options[link.b];
            const sub = link.s === undefined ? undefined : option?.next?.options[link.s];
            const pick = link.s === undefined ? option?.pick : option?.pick && sub?.pick;
            return (
              <path
                key={link.id}
                pathLength={1}
                d={link.d}
                className="ui-dctc__link"
                data-kind={link.kind}
                data-pick={on(pick)}
                data-hot={on(link.s === undefined ? hot(link.b) : subHot(link.b, link.s))}
                data-dim={on(dim(link.b))}
                data-soft={on(link.s !== undefined && soft(link.b, link.s))}
                data-live={on(link.s !== undefined && live(link.b))}
                style={{ "--i": link.b, "--j": link.s ?? 0 } as CSSProperties}
              />
            );
          })}
        </svg>
        <div ref={nodeRef("root")} className="ui-dctc__root">
          {(decision.risk === "high" || decision.risk === "medium") && (
            <span className="ui-dctc__risk" data-risk={decision.risk}>
              {RISK[decision.risk]}
            </span>
          )}
          <div className="ui-dctc__who">
            <span className="ui-dctc__avatar" aria-hidden="true">
              {decision.icon ?? initial(decision.agent)}
            </span>
            <span className="ui-dctc__meta">
              <span className="ui-dctc__agent" dir="auto" title={decision.agent}>
                {decision.agent}
              </span>
              {decision.model && (
                <span className="ui-dctc__model" title={decision.model}>
                  {decision.model}
                </span>
              )}
            </span>
          </div>
          <h3 className="ui-dctc__q" dir="auto">
            {decision.question}
          </h3>
          {decision.context && (
            <p className="ui-dctc__context" dir="auto">
              {decision.context}
            </p>
          )}
        </div>
        <div className="ui-dctc__branches" role="group" aria-label="How should the agent go on?">
          {decision.options.map((option, i) =>
            row(
              i,
              <button
                ref={nodeRef(`opt:${i}`)}
                type="button"
                className="ui-dctc__opt"
                data-pick={on(option.pick)}
                data-hot={on(hot(i))}
                data-pressed={on(pressed === `opt:${i}`)}
                disabled={!!mine}
                aria-keyshortcuts={i < 9 ? String(i + 1) : undefined}
                aria-label={`${option.label}${option.pick ? " – the agent's pick" : ""}`}
                onClick={() => choose(i)}
              >
                <kbd className="ui-dctc__kbd" data-off={on(i > 8)}>
                  {i + 1}
                </kbd>
                {label(option)}
                {option.pick && <span className="ui-dctc__pick">Agent's pick</span>}
              </button>,
              option.next ? (
                <div className="ui-dctc__sub" data-live={on(live(i))} data-asking={on(live(i) && asking)}>
                  <div ref={nodeRef(`subq:${i}`)} className="ui-dctc__subq" dir="auto">
                    {option.next.question}
                    <span className="ui-dctc__more">
                      {option.next.options.length} options
                    </span>
                  </div>
                  <div className="ui-dctc__subopts" role="group" aria-label={option.next.question}>
                    {option.next.options.map((sub, j) => {
                      const open = live(i) && asking;
                      return (
                        <button
                          key={j}
                          ref={nodeRef(`sopt:${i}:${j}`)}
                          type="button"
                          className="ui-dctc__sopt"
                          data-pick={on(option.pick && sub.pick)}
                          data-hot={on(subHot(i, j))}
                          data-soft={on(soft(i, j))}
                          data-pressed={on(pressed === `sopt:${i}:${j}`)}
                          style={{ "--j": j } as CSSProperties}
                          disabled={!open}
                          tabIndex={open ? undefined : -1}
                          aria-keyshortcuts={open ? String(j + 1) : undefined}
                          aria-label={`${sub.label}${option.pick && sub.pick ? " – the agent's pick" : ""}`}
                          onMouseEnter={() => open && setHover(j)}
                          onMouseLeave={() => open && setHover(null)}
                          onClick={() => choose(j)}
                        >
                          <span className="ui-dctc__sopt-top">
                            {open && <kbd className="ui-dctc__kbd">{j + 1}</kbd>}
                            {label(sub)}
                            {option.pick && sub.pick && <span className="ui-dctc__pick">Agent's pick</span>}
                          </span>
                          {(!!sub.effects?.length || !!sub.apps?.length) && (
                            <span className="ui-dctc__sopt-effects">
                              <span className="ui-dctc__lines">
                                {(sub.effects ?? []).map((effect, k) => (
                                  <span key={k} className="ui-dctc__effect" dir="auto">
                                    {renderText(effect, counter)}
                                  </span>
                                ))}
                              </span>
                              {apps(sub.apps)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                (!!option.effects?.length || !!option.apps?.length) && (
                  <div ref={nodeRef(`leaf:${i}`)} className="ui-dctc__leaf">
                    <span className="ui-dctc__lines">
                      {(option.effects ?? []).map((effect, k) => (
                        <span key={k} className="ui-dctc__effect" dir="auto">
                          {renderText(effect, counter)}
                        </span>
                      ))}
                    </span>
                    {apps(option.apps)}
                  </div>
                )
              ),
            ),
          )}
          {allowOther &&
            row(
              otherIndex,
              <div
                ref={nodeRef(`opt:${otherIndex}`)}
                className="ui-dctc__opt"
                data-other=""
                data-open={on(otherOpen || mine?.other)}
                data-hot={on(hot(otherIndex))}
              >
                {mine?.other ? (
                  <span className="ui-dctc__said" dir="auto">
                    {mine.other}
                  </span>
                ) : otherOpen ? (
                  <div ref={growRef} className="ui-dctc__grow">
                    <span ref={mirrorRef} className="ui-dctc__mirror" aria-hidden="true">
                      {draft || "Tell the agent what to do instead…"}
                      {"​"}
                    </span>
                    <textarea
                      ref={inputRef}
                      className="ui-dctc__input"
                      value={draft}
                      rows={2}
                      placeholder={"Tell the agent what to do instead…"}
                      aria-label={`Your own instruction for the ${agentName} – Enter sends, Shift+Enter for a new line`}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.stopPropagation();
                          setOtherOpen(false);
                          setHover(null);
                          rootRef.current?.focus({ preventScroll: true });
                          return;
                        }
                        e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || (e.preventDefault(), send());
                      }}
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    className="ui-dctc__other"
                    data-pressed={on(pressed === "other")}
                    disabled={!!mine}
                    aria-keyshortcuts={otherIndex < 9 ? String(otherIndex + 1) : undefined}
                    onClick={() => choose(otherIndex)}
                  >
                    <kbd className="ui-dctc__kbd" data-off={on(otherIndex > 8)}>
                      {otherIndex + 1}
                    </kbd>
                    <span className="ui-dctc__label">Other{"…"}</span>
                  </button>
                )}
              </div>,
              null,
            )}
        </div>
        {final && mine && (
          <div ref={nodeRef("out")} className="ui-dctc__out" data-kind={mine.other === undefined ? "approved" : "replied"}>
            {mine.other === undefined ? (
              <span className="ui-dctc__out-head">
                <Check />
                {"Approved "}
                <span className="ui-dctc__running">{"· running"}</span>
              </span>
            ) : (
              <>
                <span className="ui-dctc__out-head">
                  <Check />
                  {"Sent to the "}
                  {agentName}
                </span>
                {mine.answer ? (
                  <span className="ui-dctc__answer">{mine.answer}</span>
                ) : (
                  <span className="ui-dctc__typing" aria-label={`${decision.agent} is typing`}>
                    <span />
                    <span />
                    <span />
                  </span>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  const dotsFrom = Math.max(0, Math.min(index - 3, waiting.length - 8));

  return (
    <div
      ref={rootRef}
      className={["ui-dctc", className].filter(Boolean).join(" ")}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onMouseDown={(e) => {
        (e.target as HTMLElement).closest("button, a, input, textarea, mark") || requestAnimationFrame(() => rootRef.current?.focus({ preventScroll: true }));
      }}
    >
      <style href="ui-decision-tree-clean" precedence="default">
        {CSS}
      </style>
      <header className="ui-dctc__head">
        <span className="ui-dctc__mark">
          <Branches />
        </span>
        <span className="ui-dctc__heading" title={title}>
          {title}
        </span>
        <span className="ui-dctc__count">
          {waiting.length ? `${count.format(waiting.length)} waiting for you` : `${count.format(decided)} of ${count.format(total)} decided`}
        </span>
        {current && waiting.length > 1 && (
          <span className="ui-dctc__pager" aria-label={`Decision ${count.format(index + 1)} of ${count.format(waiting.length)}`}>
            <span className="ui-dctc__dots" aria-hidden="true">
              {waiting.slice(dotsFrom, dotsFrom + 8).map((d, k) => (
                <span key={keyOf(d)} data-on={on(dotsFrom + k === index)} />
              ))}
            </span>
            <span className="ui-dctc__of">
              {count.format(index + 1)} of {count.format(waiting.length)}
            </span>
          </span>
        )}
      </header>
      <div ref={bodyRef} className="ui-dctc__body" data-narrow={on(narrow)}>
        {current ? (
          renderTree(current)
        ) : (
          <div className="ui-dctc__empty">
            <span className="ui-dctc__empty-mark">
              <CheckBadge size={22} />
            </span>
            <b>All decided</b>
            <span>New decisions from your agents show up here.</span>
          </div>
        )}
        {tip && (
          <div key={activeFlag} ref={tipRef} id={tipId} role="tooltip" className="ui-dctc__tip">
            <span className="ui-dctc__tip-head">
              <Warning />
              Agent's note
            </span>
            <p>{tip.note}</p>
            {tip.source && <span className="ui-dctc__tip-source">{tip.source}</span>}
          </div>
        )}
        {current && followUp && (
          <p key="then" className="ui-dctc__hint" aria-hidden="true">
            {"Then "}
            <kbd className="ui-dctc__kbd">1</kbd>
            {"–"}
            <kbd className="ui-dctc__kbd">{Math.min(9, followUp.options.length)}</kbd>
          </p>
        )}
        {current && !picked && (
          <p className="ui-dctc__hint" aria-hidden="true">
            {"Pick a branch "}
            <kbd className="ui-dctc__kbd">1</kbd>
            {"–"}
            <kbd className="ui-dctc__kbd">{Math.min(9, current.options.length + +!!allowOther)}</kbd>
            {waiting.length > 1 && (
              <>
                <span>{"·"}</span>
                {" next "}
                <kbd className="ui-dctc__kbd">{"→"}</kbd>
              </>
            )}
          </p>
        )}
      </div>
      <div className="ui-dctc__sr" aria-live="polite" aria-atomic="true">
        {announce}
      </div>
    </div>
  );
}

const CSS = `.ui-dctc{--ui-dctc-card: #ffffff;--ui-dctc-strong: #000000;--ui-dctc-ink: rgba(0, 0, 0, 0.88);--ui-dctc-text: rgba(0, 0, 0, 0.61);--ui-dctc-muted: rgba(0, 0, 0, 0.45);--ui-dctc-faint: rgba(0, 0, 0, 0.27);--ui-dctc-line: rgba(0, 0, 0, 0.06);--ui-dctc-line-strong: rgba(0, 0, 0, 0.12);--ui-dctc-fill: rgba(0, 0, 0, 0.06);--ui-dctc-leaf-bg: rgba(0, 0, 0, 0.015);--ui-dctc-accent: rgba(0, 96, 226, 0.765);--ui-dctc-focus: rgba(0, 96, 226, 0.35);--ui-dctc-link: rgba(0, 0, 0, 0.15);--ui-dctc-link-pick: rgba(0, 96, 226, 0.42);--ui-dctc-link-hot: rgba(0, 0, 0, 0.38);--ui-dctc-link-pick-hot: rgba(0, 96, 226, 0.6);--ui-dctc-high-bg: #f52b0018;--ui-dctc-high-fg: #d72400da;--ui-dctc-mid-bg: #ff9c0024;--ui-dctc-mid-fg: #cc4e00;--ui-dctc-ok-bg: #00a43319;--ui-dctc-ok-edge: rgba(0, 140, 50, 0.3);--ui-dctc-ok-fg: #007d2ee0;--ui-dctc-flag-bg: rgba(255, 166, 0, 0.16);--ui-dctc-flag-edge: rgba(214, 130, 0, 0.55);--ui-dctc-flag-hot: rgba(255, 166, 0, 0.28);--ui-dctc-flag-ink: #8a4600;--ui-dctc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-dctc-raised: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 1px 1px -1px rgba(0, 0, 0, 0.12), 0 2px 4px 0 rgba(0, 0, 0, 0.05);--ui-dctc-lift: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 4px 12px -4px rgba(0, 0, 0, 0.14), 0 1px 2px 0 rgba(0, 0, 0, 0.06);--ui-dctc-lift-hot: 0 0 0 0.5px rgba(0, 0, 0, 0.07), 0 8px 20px -6px rgba(0, 0, 0, 0.18), 0 1px 3px 0 rgba(0, 0, 0, 0.07);--ui-dctc-pick-lift: 0 0 0 0.5px rgba(0, 96, 226, 0.24), 0 3px 8px -4px rgba(0, 96, 226, 0.14), 0 1px 2px 0 rgba(0, 60, 140, 0.05);--ui-dctc-pick-lift-hot: 0 0 0 0.5px rgba(0, 96, 226, 0.42), 0 8px 22px -6px rgba(0, 96, 226, 0.34), 0 2px 4px -1px rgba(0, 96, 226, 0.16);--ui-dctc-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.18), 0 1px 2px rgba(0, 0, 0, 0.05);--ui-dctc-height: 400px;--ui-dctc-ease: cubic-bezier(0.32, 0.72, 0.24, 1);position: relative;box-sizing: border-box;width: 100%;outline: none;container: ui-dctc / inline-size;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-dctc-text);text-align: left;-webkit-font-smoothing: antialiased}.ui-dctc *, .ui-dctc *::before, .ui-dctc *::after{box-sizing: border-box}:where(.ui-dctc) :is(button, textarea){margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;letter-spacing: inherit;text-align: inherit;-webkit-tap-highlight-color: transparent}:where(.ui-dctc) button{cursor: pointer}:where(.ui-dctc) button:disabled{cursor: default}.ui-dctc :is(button, mark):focus-visible{outline: 2px solid var(--ui-dctc-focus);outline-offset: 1px}:where(.ui-dctc) :is(p, h3){margin: 0}.ui-dctc svg{display: block;flex: none}.ui-dctc__kbd{display: inline-grid;place-items: center;min-width: 16px;height: 16px;padding: 0 4px;border-radius: 4px;background: var(--ui-dctc-fill);font-family: inherit;font-size: 10.5px;font-weight: 500;line-height: 1;color: var(--ui-dctc-muted);letter-spacing: 0}.ui-dctc__kbd[data-off]{visibility: hidden}.ui-dctc__sr{position: absolute;width: 1px;height: 1px;overflow: hidden;clip-path: inset(50%);white-space: nowrap}.ui-dctc__head{display: flex;align-items: center;gap: 8px;min-width: 0;margin-bottom: 16px}.ui-dctc__mark{display: grid;flex: none;place-items: center;width: 16px;color: var(--ui-dctc-accent)}.ui-dctc__heading{flex: 0 1 auto;min-width: 0;overflow: hidden;font-weight: 500;color: var(--ui-dctc-strong);white-space: nowrap;text-overflow: ellipsis}.ui-dctc__count{flex: 1;min-width: 0;overflow: hidden;font-size: 12px;color: var(--ui-dctc-muted);white-space: nowrap;text-overflow: ellipsis;font-variant-numeric: tabular-nums}.ui-dctc__pager{display: inline-flex;flex: none;align-items: center;gap: 10px;font-size: 12px;line-height: 16px;color: var(--ui-dctc-muted);white-space: nowrap;font-variant-numeric: tabular-nums}.ui-dctc__dots{display: flex;gap: 4px}.ui-dctc__dots > span{width: 5px;height: 5px;border-radius: 1.5px;background: var(--ui-dctc-line-strong);transition: background-color 240ms ease, transform 240ms var(--ui-dctc-ease)}.ui-dctc__dots > span[data-on]{background: var(--ui-dctc-ink);transform: scale(1.15)}.ui-dctc__body{position: relative;display: flex;align-items: center;justify-content: center;min-height: var(--ui-dctc-height);padding: 28px 0 44px}.ui-dctc__tree{position: relative;isolation: isolate;display: grid;grid-template-columns: minmax(0, 204px) minmax(0, 1fr);align-items: center;column-gap: 28px;width: 100%;max-width: 900px;transition: opacity 260ms ease}.ui-dctc__tree[data-leaving]{opacity: 0}.ui-dctc__links{position: absolute;top: 0;left: 0;z-index: -1;overflow: visible;pointer-events: none}.ui-dctc__link{fill: none;stroke: var(--ui-dctc-link);stroke-width: 0.5px;stroke-linecap: round;stroke-dasharray: 1 1;animation: ui-dctc-draw 460ms var(--ui-dctc-ease) calc(180ms + var(--i, 0) * 80ms) both;transition: stroke 220ms ease, opacity 260ms ease, stroke-width 220ms ease}.ui-dctc__link[data-kind="leaf"]{animation-delay: calc(360ms + var(--i, 0) * 80ms)}.ui-dctc__link[data-kind="out"]{animation: ui-dctc-draw 380ms var(--ui-dctc-ease) 120ms both}.ui-dctc__link[data-kind="sub"]{animation-delay: calc(520ms + var(--i, 0) * 80ms + var(--j, 0) * 60ms)}.ui-dctc__link[data-kind="sub"]:not([data-live]){opacity: 0.6}.ui-dctc__link[data-soft]{opacity: 0.25}.ui-dctc__tree[data-final] .ui-dctc__link[data-soft]{opacity: 0}.ui-dctc__link[data-pick]{stroke: var(--ui-dctc-link-pick)}.ui-dctc__link[data-hot]{stroke: var(--ui-dctc-link-hot);stroke-width: 1.25px}.ui-dctc__link[data-pick][data-hot]{stroke: var(--ui-dctc-link-pick-hot)}.ui-dctc__link[data-dim]{opacity: 0.25}.ui-dctc__tree[data-picked] .ui-dctc__link[data-dim]{opacity: 0}.ui-dctc__root{grid-template-columns: minmax(0, 1fr);position: relative;display: grid;gap: 10px;padding: 14px 16px 15px;border-radius: 8px;background: var(--ui-dctc-card);box-shadow: var(--ui-dctc-shadow);animation: ui-dctc-node 420ms var(--ui-dctc-ease) 40ms backwards}.ui-dctc__who{display: flex;align-items: center;gap: 10px;min-width: 0}.ui-dctc__avatar{display: grid;flex: none;place-items: center;width: 28px;height: 28px;border-radius: 6px;background: var(--ui-dctc-card);box-shadow: var(--ui-dctc-shadow);font-size: 12px;font-weight: 500;color: var(--ui-dctc-text)}.ui-dctc__avatar > :is(svg, img){width: 14px;height: 14px;object-fit: contain}.ui-dctc__avatar, .ui-dctc__icon, .ui-dctc__app{overflow: hidden}.ui-dctc__meta{display: grid;flex: 1;gap: 1px;min-width: 0}.ui-dctc__agent{overflow: hidden;font-size: 13px;font-weight: 500;line-height: 18px;color: var(--ui-dctc-ink);white-space: nowrap;text-overflow: ellipsis}.ui-dctc__model{overflow: hidden;font-size: 12px;line-height: 16px;color: var(--ui-dctc-muted);white-space: nowrap;text-overflow: ellipsis}.ui-dctc__risk{position: absolute;bottom: calc(100% + 6px);left: 2px;display: inline-flex;flex: none;align-items: center;height: 20px;padding: 0 7px;border-radius: 5px;background: var(--k-bg);font-size: 11.5px;font-weight: 500;line-height: 16px;color: var(--k-fg);white-space: nowrap}.ui-dctc [data-risk="high"]{--k-bg: var(--ui-dctc-high-bg);--k-fg: var(--ui-dctc-high-fg)}.ui-dctc [data-risk="medium"]{--k-bg: var(--ui-dctc-mid-bg);--k-fg: var(--ui-dctc-mid-fg)}.ui-dctc__q{font-size: 13.5px;font-weight: 500;line-height: 20px;color: var(--ui-dctc-strong);text-wrap: pretty;overflow-wrap: anywhere}.ui-dctc__context{margin-top: -4px;font-size: 12px;line-height: 17px;color: var(--ui-dctc-muted);text-wrap: pretty;overflow-wrap: anywhere;white-space: pre-line}.ui-dctc__branches{display: grid;gap: 14px}.ui-dctc__row{display: grid;grid-template-columns: minmax(0, 184px) minmax(0, 1fr);align-items: center;column-gap: 24px;transition: opacity 280ms ease;animation: ui-dctc-node 420ms var(--ui-dctc-ease) calc(140ms + var(--i, 0) * 80ms) backwards}.ui-dctc__row[data-dim]{opacity: 0.38}.ui-dctc__tree[data-picked] .ui-dctc__row[data-dim]{opacity: 0;pointer-events: none}.ui-dctc__opt{display: grid;grid-template-columns: auto minmax(0, 1fr);align-items: center;gap: 2px 8px;min-width: 0;padding: 9px 12px;border-radius: 8px;background: var(--ui-dctc-card);box-shadow: var(--ui-dctc-shadow);text-align: left;transition: box-shadow 200ms ease, transform 140ms ease}button.ui-dctc__opt:hover:not(:disabled), .ui-dctc__opt[data-hot]{box-shadow: var(--ui-dctc-lift-hot)}.ui-dctc__opt[data-pick]{box-shadow: var(--ui-dctc-pick-lift)}button.ui-dctc__opt[data-pick]:hover:not(:disabled), .ui-dctc__opt[data-pick][data-hot]{box-shadow: var(--ui-dctc-pick-lift-hot)}.ui-dctc__opt[data-pressed]{transform: scale(0.98)}.ui-dctc__label{display: inline-flex;align-items: center;gap: 7px;min-width: 0;font-size: 13px;font-weight: 500;line-height: 18px;color: var(--ui-dctc-ink)}.ui-dctc__icon{display: grid;flex: none;place-items: center;width: 18px;height: 18px;border-radius: 5px;background: var(--ui-dctc-card);box-shadow: var(--ui-dctc-shadow)}.ui-dctc__icon > :is(svg, img){width: 11px;height: 11px;object-fit: contain}.ui-dctc__lines{display: grid;gap: 1px;min-width: 0}.ui-dctc__apps{display: flex;flex: none}.ui-dctc__app{display: grid;place-items: center;width: 20px;height: 20px;border-radius: 6px;background: var(--ui-dctc-card);box-shadow: var(--ui-dctc-shadow), 0 0 0 1.5px var(--ui-dctc-card)}.ui-dctc__app + .ui-dctc__app{margin-left: -3px}.ui-dctc__app > :is(svg, img){width: 12px;height: 12px;object-fit: contain}.ui-dctc__pick{grid-column: 2;font-size: 11.5px;line-height: 14px;color: var(--ui-dctc-accent)}.ui-dctc__leaf{display: flex;align-items: center;gap: 12px;justify-self: start;min-width: 0;padding: 8px 12px;border-radius: 8px;background: var(--ui-dctc-leaf-bg);box-shadow: inset 0 0 0 0.5px var(--ui-dctc-line);animation: ui-dctc-node 420ms var(--ui-dctc-ease) calc(300ms + var(--i, 0) * 80ms) backwards}.ui-dctc__effect{font-size: 12.5px;line-height: 18px;color: var(--ui-dctc-text);overflow-wrap: anywhere;white-space: pre-line}.ui-dctc__label-text{min-width: 0;overflow-wrap: anywhere}.ui-dctc__sub{display: grid;gap: 8px;justify-items: start;min-width: 0;transition: opacity 280ms ease;animation: ui-dctc-node 420ms var(--ui-dctc-ease) calc(300ms + var(--i, 0) * 80ms) backwards}.ui-dctc__sub:not([data-live]){opacity: 0.62}.ui-dctc__subq{max-width: 100%;overflow-wrap: anywhere;padding: 6px 10px;border-radius: 8px;background: var(--ui-dctc-card);box-shadow: var(--ui-dctc-shadow);font-size: 12.5px;font-weight: 500;line-height: 17px;color: var(--ui-dctc-ink);text-wrap: pretty}.ui-dctc__subopts{display: grid;gap: 6px;justify-items: start;padding-left: 22px}.ui-dctc__sopt{display: grid;gap: 2px;min-width: 0;max-width: 100%;padding: 6px 10px 7px;border-radius: 8px;background: var(--ui-dctc-card);box-shadow: var(--ui-dctc-shadow);text-align: left;transition: box-shadow 200ms ease, opacity 280ms ease, transform 140ms ease;animation: ui-dctc-node 420ms var(--ui-dctc-ease) calc(560ms + var(--i, 0) * 80ms + var(--j, 0) * 60ms) backwards}.ui-dctc__sopt[data-pick]{box-shadow: var(--ui-dctc-pick-lift)}button.ui-dctc__sopt:hover:not(:disabled), .ui-dctc__sopt[data-hot]{box-shadow: var(--ui-dctc-lift-hot)}button.ui-dctc__sopt[data-pick]:hover:not(:disabled), .ui-dctc__sopt[data-pick][data-hot]{box-shadow: var(--ui-dctc-pick-lift-hot)}.ui-dctc__sopt[data-pressed]{transform: scale(0.98)}.ui-dctc__sopt[data-soft]{opacity: 0.38}.ui-dctc__tree[data-final] .ui-dctc__sopt[data-soft]{opacity: 0;pointer-events: none}.ui-dctc__sopt-top{display: flex;flex-wrap: wrap;align-items: center;gap: 2px 8px}.ui-dctc__sopt .ui-dctc__label{font-size: 12.5px}.ui-dctc__sopt .ui-dctc__pick{grid-column: auto}.ui-dctc__sopt-effects{display: flex;align-items: center;gap: 10px}.ui-dctc__sopt .ui-dctc__effect{font-size: 12px;line-height: 17px}.ui-dctc__more{display: none;margin-left: 6px;font-weight: 400;color: var(--ui-dctc-muted);white-space: nowrap}.ui-dctc__sub[data-asking] .ui-dctc__subq{box-shadow: var(--ui-dctc-raised)}.ui-dctc__flag{padding: 1px 2px;margin: 0 -1px;border-radius: 3px;background: var(--ui-dctc-flag-bg);box-shadow: inset 0 -1px 0 var(--ui-dctc-flag-edge);color: var(--ui-dctc-flag-ink);cursor: help;-webkit-box-decoration-break: clone;box-decoration-break: clone;transition: background-color 160ms ease, box-shadow 160ms ease}.ui-dctc__flag:is(:hover, [data-on]){background: var(--ui-dctc-flag-hot);box-shadow: inset 0 0 0 0.5px var(--ui-dctc-flag-edge)}.ui-dctc__opt[data-other]{padding: 0;background: transparent;box-shadow: inset 0 0 0 0.5px var(--ui-dctc-line-strong)}.ui-dctc__opt[data-other][data-open]{background: var(--ui-dctc-card)}.ui-dctc__opt[data-other][data-open]:focus-within{box-shadow: inset 0 0 0 0.5px var(--ui-dctc-link-hot)}.ui-dctc__other{display: flex;align-items: center;gap: 8px;width: 100%;padding: 9px 12px;border-radius: inherit;text-align: left}.ui-dctc__other .ui-dctc__label{font-weight: 400;color: var(--ui-dctc-muted)}.ui-dctc__grow{position: relative;height: 32px;overflow: hidden;transition: height 250ms var(--ui-dctc-ease)}.ui-dctc__mirror{position: absolute;top: 0;right: 0;left: 0;padding: 6px 12px;font-size: 13px;line-height: 20px;white-space: pre-wrap;overflow-wrap: anywhere;visibility: hidden;pointer-events: none}.ui-dctc__input{display: block;width: 100%;height: 100%;padding: 6px 12px;font-size: 13px;line-height: 20px;color: var(--ui-dctc-ink);resize: none;overflow-y: hidden;outline: none;scrollbar-width: thin}.ui-dctc .ui-dctc__input:focus-visible{outline: none}.ui-dctc__input::placeholder{color: var(--ui-dctc-muted)}.ui-dctc__said{padding: 6px 12px;font-size: 13px;line-height: 20px;color: var(--ui-dctc-ink);white-space: pre-wrap;overflow-wrap: anywhere}.ui-dctc__out{position: absolute;z-index: 1;display: grid;gap: 6px;max-width: 280px;padding: 9px 12px;border-radius: 8px;background: var(--ui-dctc-card);box-shadow: var(--ui-dctc-raised), 0 0 0 0.5px var(--ui-dctc-ok-edge);animation: ui-dctc-node 360ms var(--ui-dctc-ease) 320ms backwards}.ui-dctc__out[data-kind="replied"]{box-shadow: var(--ui-dctc-lift)}.ui-dctc__out-head{display: inline-flex;align-items: center;gap: 6px;min-width: 0;font-size: 13px;font-weight: 500;color: var(--ui-dctc-ink);overflow-wrap: anywhere}.ui-dctc__out-head > svg{width: 15px;height: 15px;color: var(--ui-dctc-ok-fg)}.ui-dctc__running{font-weight: 400;color: var(--ui-dctc-muted)}.ui-dctc__answer{font-size: 12.5px;line-height: 18px;color: var(--ui-dctc-text);animation: ui-dctc-fade-up 280ms var(--ui-dctc-ease) backwards;overflow-wrap: anywhere}.ui-dctc__typing{display: inline-flex;gap: 4px;justify-self: start;padding: 6px 0 4px}.ui-dctc__typing > span{width: 5px;height: 5px;border-radius: 50%;background: var(--ui-dctc-muted);animation: ui-dctc-dot 1100ms ease-in-out infinite}.ui-dctc__typing > span:nth-child(2){animation-delay: 150ms}.ui-dctc__typing > span:nth-child(3){animation-delay: 300ms}.ui-dctc__hint{position: absolute;bottom: 8px;left: 0;display: inline-flex;align-items: center;gap: 5px;font-size: 12px;color: var(--ui-dctc-muted);pointer-events: none;animation: ui-dctc-fade 300ms ease 600ms backwards}.ui-dctc__hint > span{margin: 0 3px;color: var(--ui-dctc-faint)}.ui-dctc__tip{position: absolute;top: 0;left: 0;z-index: 6;display: grid;gap: 2px;width: min(300px, calc(100% - 20px));padding: 10px 12px 11px;border-radius: 10px;background: var(--ui-dctc-card);box-shadow: var(--ui-dctc-pop);pointer-events: none;transform-origin: var(--x, 50%) top;animation: ui-dctc-tip 200ms var(--ui-dctc-ease) both}.ui-dctc__tip[data-side="above"]{transform-origin: var(--x, 50%) bottom}.ui-dctc__tip-head{display: inline-flex;align-items: center;gap: 6px;font-size: 10px;font-weight: 500;line-height: 16px;letter-spacing: 0.5px;text-transform: uppercase;color: var(--ui-dctc-mid-fg)}.ui-dctc__tip-head > svg{width: 12px;height: 12px}.ui-dctc__tip p{font-size: 12.5px;line-height: 18px;color: var(--ui-dctc-ink);text-wrap: pretty;overflow-wrap: anywhere}.ui-dctc__tip-source{justify-self: start;margin-top: 2px;padding: 1px 7px;border-radius: 4px;background: var(--ui-dctc-fill);font-size: 11.5px;line-height: 16px;color: var(--ui-dctc-text);max-width: 100%;overflow-wrap: anywhere}.ui-dctc__empty{display: grid;justify-items: center;gap: 4px;text-align: center;animation: ui-dctc-fade-up 360ms var(--ui-dctc-ease) both}.ui-dctc__empty-mark{display: grid;place-items: center;width: 44px;height: 44px;margin-bottom: 8px;border-radius: 10px;background: var(--ui-dctc-card);color: var(--ui-dctc-ok-fg);box-shadow: var(--ui-dctc-shadow), 0 0 0 4px var(--ui-dctc-ok-bg)}.ui-dctc__empty b{font-size: 15px;font-weight: 500;line-height: 22px;color: var(--ui-dctc-strong)}.ui-dctc__empty > span:last-child{font-size: 13px;color: var(--ui-dctc-muted)}@container ui-dctc (max-width: 639px){.ui-dctc__body{min-height: 0;padding: 24px 0 40px}.ui-dctc__count{display: none}.ui-dctc__tree{grid-template-columns: minmax(0, 1fr);row-gap: 18px}.ui-dctc__branches{padding-left: 34px}.ui-dctc__row{grid-template-columns: minmax(0, 1fr);row-gap: 8px}.ui-dctc__leaf, .ui-dctc__sub{margin-left: 26px}.ui-dctc__subopts{padding-left: 22px}.ui-dctc__sub:not([data-live]) .ui-dctc__subopts{display: none}.ui-dctc__sub:not([data-live]) .ui-dctc__more{display: inline}.ui-dctc__sub[data-live] .ui-dctc__sopt{animation-delay: calc(120ms + var(--j, 0) * 60ms)}.ui-dctc__link[data-kind="sub"]{animation-delay: calc(80ms + var(--j, 0) * 60ms)}.ui-dctc__hint{left: 0;bottom: 8px}.ui-dctc__hint kbd:last-of-type, .ui-dctc__hint > span{display: none}}@container ui-dctc (max-width: 380px){.ui-dctc__of{display: none}.ui-dctc__branches{padding-left: 26px}.ui-dctc__leaf, .ui-dctc__sub{margin-left: 18px}}@keyframes ui-dctc-draw{from{stroke-dashoffset: 1}to{stroke-dashoffset: 0}}@keyframes ui-dctc-node{from{opacity: 0;transform: translateX(-8px)}}@keyframes ui-dctc-fade{from{opacity: 0}}@keyframes ui-dctc-fade-up{from{opacity: 0;transform: translateY(6px)}}@keyframes ui-dctc-tip{from{opacity: 0;transform: translateY(4px) scale(0.96)}}@keyframes ui-dctc-dot{0%, 60%, 100%{opacity: 0.35}30%{opacity: 1}}@media (pointer: coarse){.ui-dctc .ui-dctc__kbd, .ui-dctc__hint{display: none}}@media (prefers-reduced-motion: reduce){.ui-dctc *, .ui-dctc *::before, .ui-dctc *::after{animation: none !important;transition: none !important}}:where([data-reduce="1"]) .ui-dctc *, :where([data-reduce="1"]) .ui-dctc *::before, :where([data-reduce="1"]) .ui-dctc *::after{animation: none !important;transition: none !important}:where(.dark, [data-theme="dark"]) .ui-dctc{--ui-dctc-card: #1c1c1f;--ui-dctc-strong: #ffffff;--ui-dctc-ink: rgba(255, 255, 255, 0.9);--ui-dctc-text: rgba(255, 255, 255, 0.62);--ui-dctc-muted: rgba(255, 255, 255, 0.45);--ui-dctc-faint: rgba(255, 255, 255, 0.28);--ui-dctc-line: rgba(255, 255, 255, 0.08);--ui-dctc-line-strong: rgba(255, 255, 255, 0.16);--ui-dctc-fill: rgba(255, 255, 255, 0.08);--ui-dctc-leaf-bg: rgba(255, 255, 255, 0.02);--ui-dctc-accent: #5b9aff;--ui-dctc-focus: rgba(91, 154, 255, 0.45);--ui-dctc-link: rgba(255, 255, 255, 0.16);--ui-dctc-link-pick: rgba(91, 154, 255, 0.5);--ui-dctc-link-hot: rgba(255, 255, 255, 0.36);--ui-dctc-link-pick-hot: rgba(112, 170, 255, 0.7);--ui-dctc-high-bg: #ff35232b;--ui-dctc-high-fg: #ff977d;--ui-dctc-mid-bg: #fb6a0025;--ui-dctc-mid-fg: #ffa057;--ui-dctc-ok-bg: #00f04a1f;--ui-dctc-ok-edge: rgba(60, 220, 130, 0.36);--ui-dctc-ok-fg: #3dd68c;--ui-dctc-flag-bg: rgba(255, 170, 40, 0.16);--ui-dctc-flag-edge: rgba(255, 180, 70, 0.55);--ui-dctc-flag-hot: rgba(255, 170, 40, 0.28);--ui-dctc-flag-ink: #ffcf8a;--ui-dctc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-dctc-raised: 0 0 0 0.5px rgba(255, 255, 255, 0.16), 0 1px 3px 0 rgba(0, 0, 0, 0.5);--ui-dctc-lift: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 6px 16px -4px rgba(0, 0, 0, 0.6), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-dctc-lift-hot: 0 0 0 0.5px rgba(255, 255, 255, 0.16), 0 10px 24px -6px rgba(0, 0, 0, 0.7), 0 1px 3px 0 rgba(0, 0, 0, 0.5);--ui-dctc-pick-lift: 0 0 0 0.5px rgba(91, 154, 255, 0.34), 0 4px 12px -4px rgba(40, 100, 220, 0.24), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-dctc-pick-lift-hot: 0 0 0 0.5px rgba(112, 170, 255, 0.55), 0 10px 26px -6px rgba(60, 130, 255, 0.5), 0 2px 5px -1px rgba(60, 130, 255, 0.25);--ui-dctc-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6)}`;

// Demo logos (the tools each branch runs with).
const Claude = () => (
  <svg viewBox="0 0 1200 1200" aria-hidden="true">
    <path fill="#D97757" d="M 233.959793 800.214905 L 468.644287 668.536987 L 472.590637 657.100647 L 468.644287 650.738403 L 457.208069 650.738403 L 417.986633 648.322144 L 283.892639 644.69812 L 167.597321 639.865845 L 54.926208 633.825623 L 26.577238 627.785339 L 3.3e-05 592.751709 L 2.73832 575.27533 L 26.577238 559.248352 L 60.724873 562.228149 L 136.187973 567.382629 L 249.422867 575.194763 L 331.570496 580.026978 L 453.261841 592.671082 L 472.590637 592.671082 L 475.328857 584.859009 L 468.724915 580.026978 L 463.570557 575.194763 L 346.389313 495.785217 L 219.543671 411.865906 L 153.100723 363.543762 L 117.181267 339.060425 L 99.060455 316.107361 L 91.248367 266.01355 L 123.865784 230.093994 L 167.677887 233.073853 L 178.872513 236.053772 L 223.248367 270.201477 L 318.040283 343.570496 L 441.825592 434.738342 L 459.946411 449.798706 L 467.194672 444.64447 L 468.080597 441.020203 L 459.946411 427.409485 L 392.617493 305.718323 L 320.778564 181.932983 L 288.80542 130.630859 L 280.348999 99.865845 C 277.369171 87.221436 275.194641 76.590698 275.194641 63.624268 L 312.322174 13.20813 L 332.8591 6.604126 L 382.389313 13.20813 L 403.248352 31.328979 L 434.013519 101.71814 L 483.865753 212.537048 L 561.181274 363.221497 L 583.812134 407.919434 L 595.892639 449.315491 L 600.40271 461.959839 L 608.214783 461.959839 L 608.214783 454.711609 L 614.577271 369.825623 L 626.335632 265.61084 L 637.771851 131.516846 L 641.718201 93.745117 L 660.402832 48.483276 L 697.530334 24.000122 L 726.52356 37.852417 L 750.362549 72 L 747.060486 94.067139 L 732.886047 186.201416 L 705.100708 330.52356 L 686.979919 427.167847 L 697.530334 427.167847 L 709.61084 415.087341 L 758.496704 350.174561 L 840.644348 247.490051 L 876.885925 206.738342 L 919.167847 161.71814 L 946.308838 140.29541 L 997.61084 140.29541 L 1035.38269 196.429626 L 1018.469849 254.416199 L 965.637634 321.422852 L 921.825562 378.201538 L 859.006714 462.765259 L 819.785278 530.41626 L 823.409424 535.812073 L 832.75177 534.92627 L 974.657776 504.724915 L 1051.328979 490.872559 L 1142.818848 475.167786 L 1184.214844 494.496582 L 1188.724854 514.147644 L 1172.456421 554.335693 L 1074.604126 578.496765 L 959.838989 601.449829 L 788.939636 641.879272 L 786.845764 643.409485 L 789.261841 646.389343 L 866.255127 653.637634 L 899.194702 655.409424 L 979.812134 655.409424 L 1129.932861 666.604187 L 1169.154419 692.537109 L 1192.671265 724.268677 L 1188.724854 748.429688 L 1128.322144 779.194641 L 1046.818848 759.865845 L 856.590759 714.604126 L 791.355774 698.335754 L 782.335693 698.335754 L 782.335693 703.731567 L 836.69812 756.885986 L 936.322205 846.845581 L 1061.073975 962.81897 L 1067.436279 991.490112 L 1051.409424 1014.120911 L 1034.496704 1011.704712 L 924.885986 929.234924 L 882.604126 892.107544 L 786.845764 811.48999 L 780.483276 811.48999 L 780.483276 819.946289 L 802.550415 852.241699 L 919.087341 1027.409424 L 925.127625 1081.127686 L 916.671204 1098.604126 L 886.469849 1109.154419 L 853.288696 1103.114136 L 785.073914 1007.355835 L 714.684631 899.516785 L 657.906067 802.872498 L 650.979858 806.81897 L 617.476624 1167.704834 L 601.771851 1186.147705 L 565.530212 1200 L 535.328857 1177.046997 L 519.302124 1139.919556 L 535.328857 1066.550537 L 554.657776 970.792053 L 570.362488 894.68457 L 584.536926 800.134277 L 592.993347 768.724976 L 592.429626 766.630859 L 585.503479 767.516968 L 514.22821 865.369263 L 405.825531 1011.865906 L 320.053711 1103.677979 L 299.516815 1111.812256 L 263.919525 1093.369263 L 267.221497 1060.429688 L 287.114136 1031.114136 L 405.825531 880.107361 L 477.422913 786.52356 L 523.651062 732.483276 L 523.328918 724.671265 L 520.590698 724.671265 L 205.288605 929.395935 L 149.154434 936.644409 L 124.993355 914.01355 L 127.973183 876.885986 L 139.409409 864.80542 L 234.201385 799.570435 L 233.879227 799.8927 Z" />
  </svg>
);
const OpenAI = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-dctc-strong, var(--ui-dct-ink, #000))" }}>
    <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" />
  </svg>
);
const Vercel = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-dctc-strong, var(--ui-dct-ink, #000))" }}>
    <path d="M24 22.525H0l12-21.05 12 21.05z" />
  </svg>
);
const GitHub = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-dctc-strong, var(--ui-dct-ink, #181717))" }}>
    <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
  </svg>
);
const Slack = () => (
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
const Stripe = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect width="24" height="24" rx="6" fill="#635BFF" />
    <path fill="#fff" transform="translate(5 5) scale(0.5833)" d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 9.667 0 7.589.654 6.104 1.872 4.56 3.147 3.757 4.992 3.757 7.218c0 4.039 2.467 5.76 6.476 7.219 2.585.92 3.445 1.574 3.445 2.583 0 .98-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C5.175 22.99 8.385 24 11.714 24c2.641 0 4.843-.624 6.328-1.813 1.664-1.305 2.525-3.236 2.525-5.732 0-4.128-2.524-5.851-6.594-7.305h.003z" />
  </svg>
);
const Gemini = () => {
  const id = "gm" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="24" x2="24" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1C7DFF" />
          <stop offset="0.52" stopColor="#1C69FF" />
          <stop offset="1" stopColor="#B04DFF" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id})`} d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81" />
    </svg>
  );
};
const Sentry = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-dctc-strong, var(--ui-dct-ink, #000))" }}>
    <path d="M13.91 2.505c-.873-1.448-2.972-1.448-3.844 0L6.904 7.92a15.478 15.478 0 0 1 8.53 12.811h-2.221A13.301 13.301 0 0 0 5.784 9.814l-2.926 5.06a7.65 7.65 0 0 1 4.435 5.848H2.194a.365.365 0 0 1-.298-.534l1.413-2.402a5.16 5.16 0 0 0-1.614-.913L.296 19.275a2.182 2.182 0 0 0 .812 2.999 2.24 2.24 0 0 0 1.086.288h6.983a9.322 9.322 0 0 0-3.845-8.318l1.11-1.922a11.47 11.47 0 0 1 4.95 10.24h5.915a17.242 17.242 0 0 0-7.885-15.28l2.244-3.845a.37.37 0 0 1 .504-.13c.255.14 9.75 16.708 9.928 16.9a.365.365 0 0 1-.327.543h-2.287c.029.612.029 1.223 0 1.831h2.297a2.206 2.206 0 0 0 1.922-3.31z" />
  </svg>
);
const Statuspage = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "#0052CC" }}>
    <path d="M12.008 9.597a5.623 5.623 0 1 1 0 11.245 5.623 5.623 0 0 1 0-11.245zM.154 8.717l3.02 3.574a.639.639 0 0 0 .913.068c4.885-4.379 10.97-4.379 15.84 0a.642.642 0 0 0 .916-.068l3.006-3.574a.646.646 0 0 0-.075-.906c-7.1-6.204-16.462-6.204-23.555 0a.65.65 0 0 0-.065.906z" />
  </svg>
);
const PostHog = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-dctc-strong, var(--ui-dct-ink, #000))" }}>
    <path d="M9.854 14.5 5 9.647.854 5.5A.5.5 0 0 0 0 5.854V8.44a.5.5 0 0 0 .146.353L5 13.647l.147.146L9.854 18.5l.146.147v-.049c.065.03.134.049.207.049h2.586a.5.5 0 0 0 .353-.854L9.854 14.5zm0-5-4-4a.487.487 0 0 0-.409-.144.515.515 0 0 0-.356.21.493.493 0 0 0-.089.288V8.44a.5.5 0 0 0 .147.353l9 9a.5.5 0 0 0 .853-.354v-2.585a.5.5 0 0 0-.146-.354l-5-5zm1-4a.5.5 0 0 0-.854.354V8.44a.5.5 0 0 0 .147.353l4 4a.5.5 0 0 0 .853-.354V9.854a.5.5 0 0 0-.146-.354l-4-4zm12.647 11.515a3.863 3.863 0 0 1-2.232-1.1l-4.708-4.707a.5.5 0 0 0-.854.354v6.585a.5.5 0 0 0 .5.5H23.5a.5.5 0 0 0 .5-.5v-.6c0-.276-.225-.497-.499-.532zm-5.394.032a.8.8 0 1 1 0-1.6.8.8 0 0 1 0 1.6zM.854 15.5a.5.5 0 0 0-.854.354v2.293a.5.5 0 0 0 .5.5h2.293c.222 0 .39-.135.462-.309a.493.493 0 0 0-.109-.545L.854 15.501zM5 14.647.854 10.5a.5.5 0 0 0-.854.353v2.586a.5.5 0 0 0 .146.353L4.854 18.5l.146.147h2.793a.5.5 0 0 0 .353-.854L5 14.647z" />
  </svg>
);
const Salesforce = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "#00A1E0" }}>
    <path d="M10.006 5.415a4.195 4.195 0 013.045-1.306c1.56 0 2.954.9 3.69 2.205.63-.3 1.35-.45 2.1-.45 2.85 0 5.159 2.34 5.159 5.22s-2.31 5.22-5.176 5.22c-.345 0-.69-.044-1.02-.104a3.75 3.75 0 01-3.3 1.95c-.6 0-1.155-.15-1.65-.375A4.314 4.314 0 018.88 20.4a4.302 4.302 0 01-4.05-2.82c-.27.062-.54.076-.825.076-2.204 0-4.005-1.8-4.005-4.05 0-1.5.811-2.805 2.01-3.51-.255-.57-.39-1.2-.39-1.846 0-2.58 2.1-4.65 4.65-4.65 1.53 0 2.85.705 3.72 1.8" />
  </svg>
);
const AWS = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-dctc-strong, var(--ui-dct-ink, #000))" }}>
    <path d="M6.763 10.036c0 .296.032.535.088.71.064.176.144.368.256.576.04.063.056.127.056.183 0 .08-.048.16-.152.24l-.503.335a.383.383 0 0 1-.208.072c-.08 0-.16-.04-.239-.112a2.47 2.47 0 0 1-.287-.375 6.18 6.18 0 0 1-.248-.471c-.622.734-1.405 1.101-2.347 1.101-.67 0-1.205-.191-1.596-.574-.391-.384-.59-.894-.59-1.533 0-.678.239-1.23.726-1.644.487-.415 1.133-.623 1.955-.623.272 0 .551.024.846.064.296.04.6.104.918.176v-.583c0-.607-.127-1.03-.375-1.277-.255-.248-.686-.367-1.3-.367-.28 0-.568.031-.863.103-.295.072-.583.16-.862.272a2.287 2.287 0 0 1-.28.104.488.488 0 0 1-.127.023c-.112 0-.168-.08-.168-.247v-.391c0-.128.016-.224.056-.28a.597.597 0 0 1 .224-.167c.279-.144.614-.264 1.005-.36a4.84 4.84 0 0 1 1.246-.151c.95 0 1.644.216 2.091.647.439.43.662 1.085.662 1.963v2.586zm-3.24 1.214c.263 0 .534-.048.822-.144.287-.096.543-.271.758-.51.128-.152.224-.32.272-.512.047-.191.08-.423.08-.694v-.335a6.66 6.66 0 0 0-.735-.136 6.02 6.02 0 0 0-.75-.048c-.535 0-.926.104-1.19.32-.263.215-.39.518-.39.917 0 .375.095.655.295.846.191.2.47.296.838.296zm6.41.862c-.144 0-.24-.024-.304-.08-.064-.048-.12-.16-.168-.311L7.586 5.55a1.398 1.398 0 0 1-.072-.32c0-.128.064-.2.191-.2h.783c.151 0 .255.025.31.08.065.048.113.16.16.312l1.342 5.284 1.245-5.284c.04-.16.088-.264.151-.312a.549.549 0 0 1 .32-.08h.638c.152 0 .256.025.32.08.063.048.12.16.151.312l1.261 5.348 1.381-5.348c.048-.16.104-.264.16-.312a.52.52 0 0 1 .311-.08h.743c.127 0 .2.065.2.2 0 .04-.009.08-.017.128a1.137 1.137 0 0 1-.056.2l-1.923 6.17c-.048.16-.104.263-.168.311a.51.51 0 0 1-.303.08h-.687c-.151 0-.255-.024-.32-.08-.063-.056-.119-.16-.15-.32l-1.238-5.148-1.23 5.14c-.04.16-.087.264-.15.32-.065.056-.177.08-.32.08zm10.256.215c-.415 0-.83-.048-1.229-.143-.399-.096-.71-.2-.918-.32-.128-.071-.215-.151-.247-.223a.563.563 0 0 1-.048-.224v-.407c0-.167.064-.247.183-.247.048 0 .096.008.144.024.048.016.12.048.2.08.271.12.566.215.878.279.319.064.63.096.95.096.502 0 .894-.088 1.165-.264a.86.86 0 0 0 .415-.758.777.777 0 0 0-.215-.559c-.144-.151-.416-.287-.807-.415l-1.157-.36c-.583-.183-1.014-.454-1.277-.813a1.902 1.902 0 0 1-.4-1.158c0-.335.073-.63.216-.886.144-.255.335-.479.575-.654.24-.184.51-.32.83-.415.32-.096.655-.136 1.006-.136.175 0 .359.008.535.032.183.024.35.056.518.088.16.04.312.08.455.127.144.048.256.096.336.144a.69.69 0 0 1 .24.2.43.43 0 0 1 .071.263v.375c0 .168-.064.256-.184.256a.83.83 0 0 1-.303-.096 3.652 3.652 0 0 0-1.532-.311c-.455 0-.815.071-1.062.223-.248.152-.375.383-.375.71 0 .224.08.416.24.567.159.152.454.304.877.44l1.134.358c.574.184.99.44 1.237.767.247.327.367.702.367 1.117 0 .343-.072.655-.207.926-.144.272-.336.511-.583.703-.248.2-.543.343-.886.447-.36.111-.734.167-1.142.167zM21.698 16.207c-2.626 1.94-6.442 2.969-9.722 2.969-4.598 0-8.74-1.7-11.87-4.526-.247-.223-.024-.527.272-.351 3.384 1.963 7.559 3.153 11.877 3.153 2.914 0 6.114-.607 9.06-1.852.439-.2.814.287.383.607zM22.792 14.961c-.336-.43-2.22-.207-3.074-.103-.255.032-.295-.192-.063-.36 1.5-1.053 3.967-.75 4.254-.399.287.36-.08 2.826-1.485 4.007-.215.184-.423.088-.327-.151.32-.79 1.03-2.57.695-2.994z" />
  </svg>
);
const Datadog = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "#632CA6" }}>
    <path d="M19.57 17.04l-1.997-1.316-1.665 2.782-1.937-.567-1.706 2.604.087.82 9.274-1.71-.538-5.794zm-8.649-2.498l1.488-.204c.241.108.409.15.697.223.45.117.97.23 1.741-.16.18-.088.553-.43.704-.625l6.096-1.106.622 7.527-10.444 1.882zm11.325-2.712l-.602.115L20.488 0 .789 2.285l2.427 19.693 2.306-.334c-.184-.263-.471-.581-.96-.989-.68-.564-.44-1.522-.039-2.127.53-1.022 3.26-2.322 3.106-3.956-.056-.594-.15-1.368-.702-1.898-.02.22.017.432.017.432s-.227-.289-.34-.683c-.112-.15-.2-.199-.319-.4-.085.233-.073.503-.073.503s-.186-.437-.216-.807c-.11.166-.137.48-.137.48s-.241-.69-.186-1.062c-.11-.323-.436-.965-.343-2.424.6.421 1.924.321 2.44-.439.171-.251.288-.939-.086-2.293-.24-.868-.835-2.16-1.066-2.651l-.028.02c.122.395.374 1.223.47 1.625.293 1.218.372 1.642.234 2.204-.116.488-.397.808-1.107 1.165-.71.358-1.653-.514-1.713-.562-.69-.55-1.224-1.447-1.284-1.883-.062-.477.275-.763.445-1.153-.243.07-.514.192-.514.192s.323-.334.722-.624c.165-.109.262-.178.436-.323a9.762 9.762 0 0 0-.456.003s.42-.227.855-.392c-.318-.014-.623-.003-.623-.003s.937-.419 1.678-.727c.509-.208 1.006-.147 1.286.257.367.53.752.817 1.569.996.501-.223.653-.337 1.284-.509.554-.61.99-.688.99-.688s-.216.198-.274.51c.314-.249.66-.455.66-.455s-.134.164-.259.426l.03.043c.366-.22.797-.394.797-.394s-.123.156-.268.358c.277-.002.838.012 1.056.037 1.285.028 1.552-1.374 2.045-1.55.618-.22.894-.353 1.947.68.903.888 1.609 2.477 1.259 2.833-.294.295-.874-.115-1.516-.916a3.466 3.466 0 0 1-.716-1.562 1.533 1.533 0 0 0-.497-.85s.23.51.23.96c0 .246.03 1.165.424 1.68-.039.076-.057.374-.1.43-.458-.554-1.443-.95-1.604-1.067.544.445 1.793 1.468 2.273 2.449.453.927.186 1.777.416 1.997.065.063.976 1.197 1.15 1.767.306.994.019 2.038-.381 2.685l-1.117.174c-.163-.045-.273-.068-.42-.153.08-.143.241-.5.243-.572l-.063-.111c-.348.492-.93.97-1.414 1.245-.633.359-1.363.304-1.838.156-1.348-.415-2.623-1.327-2.93-1.566 0 0-.01.191.048.234.34.383 1.119 1.077 1.872 1.56l-1.605.177.759 5.908c-.337.048-.39.071-.757.124-.325-1.147-.946-1.895-1.624-2.332-.599-.384-1.424-.47-2.214-.314l-.05.059a2.851 2.851 0 0 1 1.863.444c.654.413 1.181 1.481 1.375 2.124.248.822.42 1.7-.248 2.632-.476.662-1.864 1.028-2.986.237.3.481.705.876 1.25.95.809.11 1.577-.03 2.106-.574.452-.464.69-1.434.628-2.456l.714-.104.258 1.834 11.827-1.424zM15.05 6.848c-.034.075-.085.125-.007.37l.004.014.013.032.032.073c.14.287.295.558.552.696.067-.011.136-.019.207-.023.242-.01.395.028.492.08.009-.048.01-.119.005-.222-.018-.364.072-.982-.626-1.308-.264-.122-.634-.084-.757.068a.302.302 0 0 1 .058.013c.186.066.06.13.027.207m1.958 3.392c-.092-.05-.52-.03-.821.005-.574.068-1.193.267-1.328.372-.247.191-.135.523.047.66.511.382.96.638 1.432.575.29-.038.546-.497.728-.914.124-.288.124-.598-.058-.698m-5.077-2.942c.162-.154-.805-.355-1.556.156-.554.378-.571 1.187-.041 1.646.053.046.096.078.137.104a4.77 4.77 0 0 1 1.396-.412c.113-.125.243-.345.21-.745-.044-.542-.455-.456-.146-.749" />
  </svg>
);
const PagerDuty = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "#06AC38" }}>
    <path d="M16.965 1.18C15.085.164 13.769 0 10.683 0H3.73v14.55h6.926c2.743 0 4.8-.164 6.61-1.37 1.975-1.303 3.004-3.484 3.004-6.007 0-2.716-1.262-4.896-3.305-5.994zm-5.5 10.326h-4.21V3.113l3.977-.027c3.62-.028 5.43 1.234 5.43 4.128 0 3.113-2.248 4.292-5.197 4.292zM3.73 17.61h3.525V24H3.73Z" />
  </svg>
);

const DECISIONS: Decision[] = [
  {
    id: "deploy",
    question: "Checkout errors jumped to 18% after deploy #482 – what should I do?",
    context: "2,140 errors in 12 minutes · about $3.2k in orders an hour at risk.",
    agent: "Incident agent",
    model: "Opus 5.5",
    icon: <Claude />,
    risk: "high",
    options: [
      {
        label: "Roll back to #481",
        icon: <Vercel />,
        pick: true,
        next: {
          question: "Tell customers about it?",
          options: [
            { label: "Post on the status page", icon: <Statuspage />, pick: true, effects: ["Public · updates every 15 min"], apps: [<Statuspage key="s" />, <Slack key="k" />] },
            { label: "Only tell the team", icon: <Slack />, effects: ["#incidents only · nothing public"], apps: [<Slack key="k" />] },
          ],
        },
      },
      {
        label: "Ship a hotfix",
        icon: <GitHub />,
        next: {
          question: "Wait for the test run?",
          options: [
            {
              label: "Ship right away",
              effects: [[{ text: "Skips 1,284 tests", note: "The last hotfix that skipped the tests broke refunds for two hours.", source: "GitHub · PR #455" }]],
              apps: [<GitHub key="g" />, <Vercel key="v" />],
            },
            { label: "After the tests", effects: ["14 min · errors keep coming"], apps: [<GitHub key="g" />] },
          ],
        },
      },
      { label: "Turn the flag off", icon: <PostHog />, effects: ["New checkout off for 30%", "The old one takes over"], apps: [<PostHog key="p" />, <Sentry key="s" />] },
    ],
  },
  {
    id: "renewal",
    question: "Acme wants 25% off their $84k renewal or they'll switch – how should I respond?",
    context: "Renewal in 9 days · 212 seats · they asked twice on yesterday's call.",
    agent: "Sales agent",
    model: "GPT-6 Sol",
    icon: <OpenAI />,
    risk: "medium",
    options: [
      {
        label: "Offer 15% instead",
        icon: <Salesforce />,
        pick: true,
        next: {
          question: "Tie it to a longer contract?",
          options: [
            { label: "Only with 2 years", pick: true, effects: ["$71.4k a year until 2028"], apps: [<Salesforce key="s" />, <Stripe key="t" />] },
            { label: "For one year", effects: ["$71.4k · renews at full price"], apps: [<Salesforce key="s" />] },
          ],
        },
      },
      {
        label: "Ask the VP",
        icon: <Slack />,
        next: {
          question: "What should I send along?",
          options: [
            { label: "The call notes", effects: ["Summary of yesterday's call"], apps: [<Slack key="k" />, <Salesforce key="s" />] },
            {
              label: "Usage and margin",
              effects: [[{ text: "Margin drops to 41%", note: "Finance set a 45% floor for any discount above 20%.", source: "Finance · discount policy" }]],
              apps: [<Slack key="k" />, <Stripe key="t" />],
            },
          ],
        },
      },
      {
        label: "Accept 25%",
        icon: <Stripe />,
        effects: [[{ text: "$63k a year · needs sign-off", note: "Anything above 20% off needs the CRO's approval before the quote goes out.", source: "Salesforce · approval rules" }]],
        apps: [<Salesforce key="s" />, <Stripe key="t" />],
      },
    ],
  },
  {
    id: "aws",
    question: "AWS spend jumped 340% overnight – a stuck export job costs $410 an hour. What should I do?",
    context: "The job export-nightly has retried 9,800 times since 2:14 AM.",
    agent: "Infra agent",
    model: "Gemini 3.8 Pro",
    icon: <Gemini />,
    risk: "high",
    options: [
      {
        label: "Stop the job",
        icon: <AWS />,
        pick: true,
        next: {
          question: "What about the half-done export?",
          options: [
            { label: "Restart from checkpoint", pick: true, effects: ["Re-runs 3 of 8 hours · ~$40"], apps: [<AWS key="a" />, <Datadog key="d" />] },
            {
              label: "Write it off",
              effects: [[{ text: "Yesterday's report stays empty", note: "Finance pulls this report for Friday's board pack.", source: "Reporting calendar" }]],
              apps: [<AWS key="a" />],
            },
          ],
        },
      },
      {
        label: "Set a spend limit",
        icon: <AWS />,
        next: {
          question: "How tight?",
          options: [
            {
              label: "$50 an hour",
              effects: [[{ text: "Throttles 4 other services", note: "The API and the search index share this account's limit.", source: "AWS · Budgets" }]],
              apps: [<AWS key="a" />],
            },
            { label: "$200 an hour", effects: ["Only the export slows down"], apps: [<AWS key="a" />, <Datadog key="d" />] },
          ],
        },
      },
      { label: "Page the on-call", icon: <PagerDuty />, effects: ["Wakes Maya, on call this week", "Costs run until she's in"], apps: [<PagerDuty key="p" />, <Slack key="k" />] },
    ],
  },
];

const INSTRUCTION = "Stop it, keep a snapshot, restart tonight";
const REPLIES: Record<string, string> = { aws: "On it – job stopped, snapshot saved. I'll restart it at 11 PM when traffic is low." };
// Seconds into the loop, and what the "user" does.
const SCRIPT: [number, (tree: DecisionTreeHandle) => void][] = [
  [3, (t) => t.hover(0)],
  [4, (t) => t.choose(0)],
  [5.4, (t) => t.hover(0)],
  [6.2, (t) => t.choose(0)],
  [9.8, (t) => t.peek(1)],
  [11.8, (t) => t.peek(null)],
  [12.4, (t) => t.hover(2)],
  [13, (t) => t.hover(0)],
  [13.8, (t) => t.choose(0)],
  [15.2, (t) => t.hover(0)],
  [16, (t) => t.choose(0)],
  [19.4, (t) => t.choose(3)],
  ...[...INSTRUCTION].map((_, i): [number, (tree: DecisionTreeHandle) => void] => [20.2 + i * 0.045, (t) => t.setOther(INSTRUCTION.slice(0, i + 1))]),
  [22.4, (t) => t.send()],
];
const LOOP_S = 30;
const IDLE_MS = 9000; // the script resumes this long after the last touch

function DemoBody() {
  const tree = useRef<DecisionTreeHandle>(null);
  const [run, setRun] = useState(0);
  const [paused, setPaused] = useState(false);
  const resume = useRef(0);
  useEffect(() => {
    if (paused) return;
    const timers = SCRIPT.map(([at, act]) => window.setTimeout(() => tree.current && act(tree.current), at * 1000));
    timers.push(window.setTimeout(() => setRun((r) => r + 1), LOOP_S * 1000));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [run, paused]);
  useEffect(() => () => window.clearTimeout(resume.current), []);
  const touch = () => {
    setPaused(true);
    window.clearTimeout(resume.current);
    resume.current = window.setTimeout(() => {
      setRun((r) => r + 1);
      setPaused(false);
    }, IDLE_MS);
  };
  return (
    <div
      className="dct-demo"
      style={{ gridTemplateColumns: "minmax(0, 960px)", justifyContent: "center", width: "100%", display: "grid" }}
      onPointerDownCapture={touch}
      onKeyDownCapture={touch}
    >
      <DecisionTree key={run} ref={tree} decisions={DECISIONS} onChoose={(decision, choice) => ("other" in choice ? REPLIES[decision.id] : undefined)} />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .dct-demo{align-self:center;padding-inline:24px}@media (width<=760px){.stage .dct-demo{margin-top:84px;padding-inline:0}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-decision-tree" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
