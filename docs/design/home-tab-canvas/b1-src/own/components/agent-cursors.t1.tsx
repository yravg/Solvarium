// Agent Cursors, template 1: affectUI's Agent Cursors (clean style), ported one to one.
// Agents work in one document like teammates: live pointers with name flags, selections, typed suggestions
// that stay in the agent's color until accepted, comment pins that open into a window, images and tables.
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

export type Agent = { id: string; name: string; avatar?: ReactNode; color?: string; tint?: string; cost?: number };
export type DocBlock = {
  id: string;
  kind?: "title" | "heading" | "paragraph" | "item" | "code" | "image" | "table";
  text?: string;
  /** image */
  src?: string;
  alt?: string;
  loading?: boolean;
  width?: number;
  ratio?: number;
  float?: "left" | "right";
  /** table: the first row is the header; a cell with a tone renders as a pill */
  rows?: DocBlock[][];
  addRow?: boolean;
  tone?: string;
};
export type Suggestion = { id: string; agent: string; block: string; at: number; remove?: number; insert?: string; note?: string };
export type DocComment = { id: string; agent: string; block: string; at?: number; x?: number; y?: number; text: string; open?: boolean };
export type AgentCursor = {
  block: string;
  at?: number;
  select?: number;
  /** id of the suggestion the agent is typing into */
  in?: string;
  doing?: string;
  typing?: boolean;
  point?: "corner";
  press?: boolean;
};

export type AgentCursorsProps = {
  agents: Agent[];
  blocks: DocBlock[];
  suggestions?: Suggestion[];
  comments?: DocComment[];
  onResolveComment?: (comment: DocComment) => void;
  onReply?: (comment: DocComment, text: string) => void;
  cursors: Record<string, AgentCursor | null | undefined>;
  onAccept?: (suggestion: Suggestion) => void;
  onReject?: (suggestion: Suggestion) => void;
  onAcceptAll?: () => void;
  following?: string | null;
  onFollowingChange?: (id: string | null) => void;
  height?: number;
  tabs?: { id: string; label: string }[];
  tab?: string;
  onTabChange?: (id: string) => void;
  formatCost?: (cost: number) => string;
  title?: string;
  className?: string;
};

type Vars = CSSProperties & Record<`--${string}`, string | number | undefined>;
type Spot = { x: number; y: number; h: number; free?: boolean };
type Box = { x: number; y: number; w: number; h: number };

/** Applies one suggestion to the blocks and shifts the later suggestions in the same block. */
export function acceptSuggestion(blocks: DocBlock[], suggestions: Suggestion[], id: string) {
  const s = suggestions.find((x) => x.id === id);
  if (!s) return { blocks, suggestions };
  const remove = s.remove ?? 0,
    insert = s.insert ?? "",
    delta = insert.length - remove;
  return {
    blocks: blocks.map(function apply(b: DocBlock): DocBlock {
      return b.id === s.block
        ? { ...b, text: (b.text ?? "").slice(0, s.at) + insert + (b.text ?? "").slice(s.at + remove) }
        : b.rows
          ? { ...b, rows: b.rows.map((row) => row.map(apply)) }
          : b;
    }),
    suggestions: suggestions.filter((x) => x.id !== id).map((x) => (x.block === s.block && x.at >= s.at + remove ? { ...x, at: x.at + delta } : x)),
  };
}

const textNode = (el: Element | null | undefined) => {
  const first = el?.firstChild;
  return first && first.nodeType === 3 ? (first as Text) : null;
};

/** The text node and offset for a character index in a block, or inside a typed suggestion. */
function locate(block: Element, at: number, suggestion?: string): [Text, number] | null {
  if (suggestion) {
    const ins = block.querySelector(`[data-ins="${window.CSS.escape(suggestion)}"]`);
    if (ins) {
      const own = textNode(ins);
      if (own) return [own, Math.max(0, Math.min(at, own.length))];
      let prev = ins.previousElementSibling;
      prev?.tagName === "WBR" && (prev = prev.previousElementSibling);
      const before = textNode(prev);
      if (before) return [before, before.length];
      const after = textNode(ins.nextElementSibling);
      if (after) return [after, 0];
    }
  }
  let found: [Text, number] | null = null;
  for (const el of block.querySelectorAll<HTMLElement>("[data-from]")) {
    const node = textNode(el);
    if (!node) continue;
    const from = Number(el.dataset.from);
    if (at >= from && at <= from + node.length && ((found = [node, at - from]), at < from + node.length)) break;
  }
  return found;
}

/** Box of the character at an offset; at the end, a zero-width box after the last one. */
function caretRect(node: Text, at: number) {
  const range = document.createRange();
  if (!node.length) return null;
  if (at < node.length) return range.setStart(node, at), range.setEnd(node, at + 1), range.getClientRects()[0] ?? null;
  range.setStart(node, at - 1), range.setEnd(node, at);
  const rects = range.getClientRects(),
    last = rects[rects.length - 1];
  return last ? new DOMRect(last.right, last.top, 0, last.height) : null;
}

const initial = (name: string) => (name.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase();
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const defaultCost = (n: number) => (n !== 0 && Math.abs(n) < 5e-3 ? `${n < 0 ? "-" : ""}<$0.01` : usd.format(n));
const num = (n: unknown) => (typeof n == "number" && Number.isFinite(n) ? n : undefined);
const MAX_FACES = 6;
const EMPTY = "​";

export function AgentCursors({
  agents,
  blocks,
  suggestions = [],
  comments = [],
  onResolveComment,
  onReply,
  cursors,
  onAccept,
  onReject,
  onAcceptAll,
  following,
  onFollowingChange,
  height,
  tabs,
  tab,
  onTabChange,
  formatCost = defaultCost,
  title = "Untitled",
  className,
}: AgentCursorsProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [spots, setSpots] = useState<Record<string, Spot>>({});
  const [selections, setSelections] = useState<Record<string, Box[]>>({});
  const [pins, setPins] = useState<Record<string, { x: number; y: number }>>({});
  const [pinHeights, setPinHeights] = useState<Record<string, number>>({});
  const [fits, setFits] = useState<Record<string, { w: number; h: number }>>({});
  const [openComment, setOpenComment] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  const pinTimer = useRef(0);
  const [stageWidth, setStageWidth] = useState(0);
  const [sheetWidth, setSheetWidth] = useState(0);
  const [stageHeight, setStageHeight] = useState(0);
  const [room, setRoom] = useState(Infinity);
  const flagEls = useRef(new Map<string, HTMLElement>());
  const [flagWidths, setFlagWidths] = useState<Record<string, number>>({});
  const [ownFollowing, setOwnFollowing] = useState<string | null>(null);
  const followed = following === undefined ? ownFollowing : following;
  const follow = (id: string | null) => {
    following === undefined && setOwnFollowing(id), onFollowingChange?.(id);
  };
  const [pop, setPop] = useState<{ id: string; box: Box } | null>(null);
  const popTimer = useRef(0);

  // Everything positioned over the text is measured from the DOM, in the stage's unzoomed pixels.
  const measure = () => {
    const stage = stageRef.current;
    if (!stage) return;
    const box = stage.getBoundingClientRect(),
      scale = stage.offsetWidth ? box.width / stage.offsetWidth : 1,
      local = (r: DOMRect | DOMRectReadOnly): Box => ({ x: (r.left - box.left) / scale, y: (r.top - box.top) / scale, w: r.width / scale, h: r.height / scale }),
      tenth = (n: number) => Math.round(n * 10) / 10,
      nextSpots: Record<string, Spot> = {},
      nextSelections: Record<string, Box[]> = {};
    for (const agent of agents) {
      const cursor = cursors[agent.id];
      if (!cursor) continue;
      const el = stage.querySelector<HTMLElement>(`[data-block="${window.CSS.escape(cursor.block)}"]`);
      if (!el) continue;
      const img = el.dataset.kind === "image" ? el.querySelector(".ui-agcc__img") : null;
      if (img) {
        const r = local(img.getBoundingClientRect()),
          spot =
            cursor.point === "corner"
              ? { x: tenth(r.x + r.w), y: tenth(r.y + r.h), h: 0, free: true }
              : { x: tenth(r.x + r.w * 0.55), y: tenth(r.y + r.h * 0.5), h: 0, free: true };
        if (((nextSpots[agent.id] = spot), cursor.point === "corner" && cursor.select)) {
          // While the image resizes, the pointer sticks to its corner without waiting for a render.
          const pointer = stage.querySelector<HTMLElement>(`[data-agent="${window.CSS.escape(agent.id)}"]`);
          pointer && (pointer.style.transform = `translate(${spot.x}px, ${spot.y}px)`);
        }
        continue;
      }
      const at = locate(el, cursor.at ?? 0, cursor.in),
        rect = at ? caretRect(...at) : null;
      if (rect) {
        const r = local(rect);
        nextSpots[agent.id] = { x: tenth(r.x), y: tenth(r.y), h: tenth(r.h) };
      }
      if (cursor.select && !cursor.in) {
        const from = locate(el, cursor.at ?? 0),
          to = locate(el, (cursor.at ?? 0) + cursor.select);
        if (from && to) {
          const range = document.createRange();
          range.setStart(...from), range.setEnd(...to);
          const lines: Box[] = [];
          for (const rect of range.getClientRects()) {
            if (rect.width < 0.5) continue;
            const r = local(rect),
              line = lines.find((l) => Math.abs(l.y - r.y) < 3);
            if (line) {
              const right = Math.max(line.x + line.w, r.x + r.w);
              (line.x = Math.min(line.x, r.x)), (line.w = right - line.x);
            } else lines.push({ ...r });
          }
          nextSelections[agent.id] = lines.map((l) => ({ x: Math.round(l.x), y: Math.round(l.y), w: Math.round(l.w), h: Math.round(l.h) }));
        }
      }
    }
    const sheet = sheetRef.current ? local(sheetRef.current.getBoundingClientRect()) : { x: 0, w: stage.offsetWidth },
      nextPins: Record<string, { x: number; y: number }> = {};
    for (const c of comments) {
      const el = stage.querySelector(`[data-block="${window.CSS.escape(c.block)}"]`);
      if (!el) continue;
      const at = c.at === undefined ? null : locate(el, c.at),
        rect = at ? caretRect(...at) : null;
      if (rect) {
        const r = local(rect);
        nextPins[c.id] = { x: Math.round(r.x), y: Math.round(r.y + 3 + (c.y ?? 0)) };
        continue;
      }
      const r = local(el.getBoundingClientRect());
      nextPins[c.id] = { x: Math.round(sheet.x + sheet.w * Math.max(0, Math.min(1, c.x ?? 0.9))), y: Math.round(r.y + (c.y ?? 0)) };
    }
    // A floated image without a ratio takes the height of the text beside it.
    const nextFits: Record<string, { w: number; h: number }> = {};
    for (const fig of stage.querySelectorAll<HTMLElement>("figure[data-fit]")) {
      if (getComputedStyle(fig).float === "none") continue;
      const next = fig.nextElementSibling as HTMLElement | null;
      if (next) {
        const range = document.createRange();
        range.selectNodeContents(next);
        const first = range.getClientRects()[0];
        if (first && first.top >= fig.getBoundingClientRect().bottom - 1) continue;
      }
      next && fig.dataset.block && (nextFits[fig.dataset.block] = { w: Math.round(fig.offsetWidth), h: Math.max(48, Math.round(next.offsetHeight)) });
    }
    const nextPinHeights: Record<string, number> = {};
    for (const c of comments) {
      const body = stage.querySelector<HTMLElement>(`[data-comment="${window.CSS.escape(c.id)}"] .ui-agcc__pin-body`);
      body && (nextPinHeights[c.id] = body.offsetHeight);
    }
    const same = <T,>(prev: T, next: T) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next);
    setSpots((p) => same(p, nextSpots)),
      setSelections((p) => same(p, nextSelections)),
      setPins((p) => same(p, nextPins)),
      setPinHeights((p) => same(p, nextPinHeights)),
      setFits((p) => same(p, nextFits)),
      setStageWidth(stage.offsetWidth),
      setSheetWidth(sheetRef.current?.offsetWidth ?? stage.offsetWidth),
      setStageHeight(stage.offsetHeight);
    // Flags may hang past the stage up to the first ancestor that clips.
    let clip = stage.parentElement;
    for (; clip && clip !== document.body && getComputedStyle(clip).overflowX === "visible"; ) clip = clip.parentElement;
    const right = clip && clip !== document.body ? clip.getBoundingClientRect().right : window.innerWidth;
    setRoom(Math.round((right - box.left) / scale));
    const widths: Record<string, number> = {};
    for (const [id, el] of flagEls.current) widths[id] = el.offsetWidth;
    setFlagWidths((p) => (JSON.stringify(p) === JSON.stringify(widths) ? p : widths));
  };
  const measureRef = useRef(measure);
  measureRef.current = measure;

  // Table cards animate their height: set it without a transition the first time.
  useLayoutEffect(() => {
    for (const card of stageRef.current?.querySelectorAll<HTMLElement>(".ui-agcc__table-card") ?? []) {
      const table = card.firstElementChild as HTMLElement | null;
      if (!table) continue;
      const h = `${table.offsetHeight}px`;
      card.style.height !== h &&
        (card.style.height ? (card.style.height = h) : ((card.style.transition = "none"), (card.style.height = h), card.offsetHeight, (card.style.transition = "")));
    }
  });
  useLayoutEffect(() => measureRef.current());
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const ro = new ResizeObserver(() => measureRef.current());
    ro.observe(stage), document.fonts?.ready.then(() => measureRef.current());
    // Follow images and table cards frame by frame while they resize.
    let frame = 0,
      until = 0;
    const tick = () => {
        measureRef.current(), (frame = performance.now() < until ? requestAnimationFrame(tick) : 0);
      },
      onTransition = (e: TransitionEvent) => {
        const t = e.target as HTMLElement;
        (t.classList?.contains("ui-agcc__figure") || t.classList?.contains("ui-agcc__table-card")) &&
          ((until = performance.now() + 900), (frame ||= requestAnimationFrame(tick)));
      };
    return (
      stage.addEventListener("transitionrun", onTransition),
      () => {
        ro.disconnect(), cancelAnimationFrame(frame), stage.removeEventListener("transitionrun", onTransition);
      }
    );
  }, []);

  // A pointer that just appeared pops in where it lands instead of gliding there.
  const present = agents.filter((a) => cursors[a.id] && spots[a.id]).map((a) => a.id),
    seen = useRef(new Set<string>()),
    [, bump] = useState(0),
    arriving = present.filter((id) => !seen.current.has(id));
  useEffect(() => {
    if (!arriving.length) {
      for (const id of [...seen.current]) present.includes(id) || seen.current.delete(id);
      return;
    }
    const t = window.setTimeout(() => {
      arriving.forEach((id) => seen.current.add(id)), bump((n) => n + 1);
    }, 40);
    return () => window.clearTimeout(t);
  });
  // A pointer that leaves fades out where it was last seen.
  const lastSpots = useRef<Record<string, Spot>>({});
  Object.assign(lastSpots.current, spots);

  const [announcement, setAnnouncement] = useState("");
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set([...suggestions.map((s) => s.id), ...comments.map((c) => c.id)]);
    if (known.current) {
      const s = suggestions.find((x) => !known.current!.has(x.id)),
        c = comments.find((x) => !known.current!.has(x.id)),
        name = (id: string) => agents.find((a) => a.id === id)?.name;
      s && name(s.agent)
        ? setAnnouncement(`${name(s.agent)} suggests a change${s.note ? `: ${s.note}` : ""}`)
        : c && name(c.agent) && setAnnouncement(`${name(c.agent)} is writing a comment`);
    }
    known.current = ids;
  }, [suggestions, comments, agents]);

  const openPop = (id: string, el: HTMLElement) => {
    window.clearTimeout(popTimer.current);
    const stage = stageRef.current;
    if (!stage) return;
    const box = stage.getBoundingClientRect(),
      scale = stage.offsetWidth ? box.width / stage.offsetWidth : 1,
      rects = el.getClientRects(),
      last = rects[rects.length - 1] ?? el.getBoundingClientRect();
    setPop({ id, box: { x: (last.left - box.left) / scale, y: (last.top - box.top) / scale, w: last.width / scale, h: last.height / scale } });
  };
  const closePop = () => {
    window.clearTimeout(popTimer.current), (popTimer.current = window.setTimeout(() => setPop(null), 140));
  };
  const popped = pop ? suggestions.find((s) => s.id === pop.id) : undefined,
    popWidth = sheetWidth > 0 ? Math.min(260, sheetWidth) : 260;
  useEffect(() => {
    if (!pop) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPop(null);
    return document.addEventListener("keydown", onKey), () => document.removeEventListener("keydown", onKey);
  }, [pop]);
  useEffect(
    () => () => {
      window.clearTimeout(popTimer.current), window.clearTimeout(pinTimer.current);
    },
    [],
  );

  const agentOf = (id: string) => agents.find((a) => a.id === id),
    colorOf = (id: string) => agentOf(id)?.color,
    nameOf = (id: string) => agentOf(id)?.name ?? "Agent",
    mark = (a?: Agent) => a?.avatar ?? <span className="ui-agcc__face-initial">{initial(a?.name ?? "?")}</span>;

  /** A block's text split into plain runs, deletions and insertions; data-from keeps each run's offset. */
  const renderText = (block: DocBlock) => {
    const text = block.text ?? "",
      own = suggestions.filter((s) => s.block === block.id).sort((a, b) => a.at - b.at),
      out: ReactNode[] = [];
    let pos = 0;
    for (const s of own) {
      const at = Math.max(pos, Math.min(s.at, text.length));
      at > pos && out.push(<span key={`t${pos}`} data-from={pos}>{text.slice(pos, at)}</span>);
      const remove = Math.min(s.remove ?? 0, text.length - at),
        style: Vars = { "--ui-agcc-c": colorOf(s.agent) },
        handlers = {
          tabIndex: 0,
          onMouseEnter: (e: { currentTarget: HTMLElement }) => openPop(s.id, e.currentTarget),
          onMouseLeave: closePop,
          onFocus: (e: { currentTarget: HTMLElement }) => openPop(s.id, e.currentTarget),
          onBlur: closePop,
          "data-open": pop?.id === s.id ? "" : undefined,
        };
      remove &&
        out.push(
          <del key={`d${s.id}`} className="ui-agcc__del" data-from={at} data-sug={s.id} style={style} {...handlers} aria-label={`${nameOf(s.agent)} suggests removing: ${text.slice(at, at + remove)}`}>
            {text.slice(at, at + remove)}
          </del>,
        ),
        remove && s.insert !== undefined && out.push(<wbr key={`b${s.id}`} />),
        s.insert !== undefined &&
          out.push(
            <ins key={`i${s.id}`} className="ui-agcc__ins" data-ins={s.id} data-sug={s.id} style={style} {...handlers} aria-label={`${nameOf(s.agent)} suggests adding: ${s.insert}`}>
              {s.insert}
            </ins>,
          ),
        (pos = at + remove);
    }
    (pos < text.length || !out.length) && out.push(<span key={`t${pos}`} data-from={pos}>{text.slice(pos) || EMPTY}</span>);
    return out;
  };
  const holderOf = (blockId: string) => agents.find((a) => cursors[a.id]?.block === blockId && cursors[a.id]?.select);

  const renderBlock = (block: DocBlock) => {
    const kind = block.kind ?? "paragraph";
    if (kind === "image") {
      const width = Math.max(0.2, Math.min(1, num(block.width) ?? 1)),
        ratio = num(block.ratio),
        aspect = ratio && ratio > 0 ? ratio : 16 / 9,
        fit = !!block.float && !(ratio && ratio > 0),
        fitted = fit ? fits[block.id] : undefined,
        holder = holderOf(block.id);
      return (
        <figure key={block.id} className="ui-agcc__figure" data-block={block.id} data-kind="image" data-float={block.float} data-fit={fit ? "" : undefined} style={{ width: `${width * 100}%` }}>
          <div
            className="ui-agcc__img"
            data-loading={block.loading ? "" : undefined}
            data-held={holder ? "" : undefined}
            style={{ ...(fit && fitted ? { height: fitted.h } : { aspectRatio: String(aspect) }), "--ui-agcc-c": holder?.color } as Vars}
            role="img"
            aria-label={block.loading ? "Image loading" : block.alt || block.text || "Image"}
          >
            {block.loading || !block.src ? <span className="ui-agcc__shimmer" aria-hidden="true" /> : <img src={block.src} alt="" draggable={false} />}
            {holder && (
              <>
                {["tl", "tr", "bl", "br"].map((at) => (
                  <span key={at} className="ui-agcc__handle" data-at={at} aria-hidden="true" />
                ))}
                <span className="ui-agcc__size" aria-hidden="true">
                  {fitted ? `${fitted.w * 2} × ${fitted.h * 2}` : `${Math.round(1200 * width)} × ${Math.round((1200 * width) / aspect)}`}
                </span>
              </>
            )}
          </div>
          {block.text && <figcaption className="ui-agcc__caption" dir="auto">{block.text}</figcaption>}
        </figure>
      );
    }
    if (kind === "table") {
      const [head, ...body] = block.rows ?? [],
        cell = (c: DocBlock) =>
          c.tone ? (
            <span className="ui-agcc__pill" data-tone={c.tone} data-block={c.id}>{renderText(c)}</span>
          ) : (
            <span className="ui-agcc__cell" data-block={c.id}>{renderText(c)}</span>
          );
      return (
        <div key={block.id} className="ui-agcc__table-card">
          <table className="ui-agcc__table">
            {head && (
              <thead>
                <tr>
                  {head.map((c) => (
                    <th key={c.id} title={c.text || undefined}>{cell(c)}</th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {body.map((row, n) => (
                <tr key={row[0]?.id ?? n}>
                  {row.map((c) => (
                    <td key={c.id} title={c.text || undefined}>{cell(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
            {block.addRow && (
              <tfoot>
                <tr>
                  <td colSpan={head?.length ?? 1}>
                    <span
                      className="ui-agcc__add"
                      data-block={`${block.id}:add`}
                      data-hover={agents.some((a) => cursors[a.id]?.block === `${block.id}:add`) ? "" : undefined}
                      data-pressed={agents.some((a) => cursors[a.id]?.block === `${block.id}:add` && cursors[a.id]?.press) ? "" : undefined}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                      <span data-from={0}>Add row</span>
                    </span>
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      );
    }
    if (kind === "code")
      return (
        <pre key={block.id} className="ui-agcc__code" data-block={block.id}>
          <code>{renderText(block)}</code>
        </pre>
      );
    const Tag = kind === "title" ? "h2" : kind === "heading" ? "h3" : kind === "item" ? "li" : "p";
    return (
      <Tag key={block.id} className={`ui-agcc__block ui-agcc__block--${kind}`} data-block={block.id} dir="auto">
        {renderText(block)}
      </Tag>
    );
  };
  // Consecutive items share one list.
  const content: ReactNode[] = [];
  for (let i = 0; i < blocks.length; i++)
    if (blocks[i].kind === "item") {
      const items: DocBlock[] = [];
      for (; i < blocks.length && blocks[i].kind === "item"; ) items.push(blocks[i++]);
      i--, content.push(<ul key={`l${items[0].id}`} className="ui-agcc__list">{items.map(renderBlock)}</ul>);
    } else content.push(renderBlock(blocks[i]));

  const here = agents.filter((a) => cursors[a.id]),
    spent = agents.some((a) => num(a.cost) !== undefined) ? agents.reduce((sum, a) => sum + (num(a.cost) ?? 0), 0) : null,
    maxFaces = stageWidth > 0 && stageWidth < 480 ? 3 : MAX_FACES,
    first = agents.slice(0, maxFaces - 1),
    faces =
      agents.length <= maxFaces
        ? agents
        : followed && !first.some((a) => a.id === followed)
          ? [...first.slice(0, -1), ...agents.filter((a) => a.id === followed)]
          : first,
    rest = agents.filter((a) => !faces.includes(a)),
    commentIds = new Set(comments.map((c) => c.id)),
    typingCount = here.filter((a) => cursors[a.id]?.typing).length;

  return (
    <div
      className={["ui-agcc", className].filter(Boolean).join(" ")}
      data-following={followed ?? undefined}
      data-fade={height ? "" : undefined}
      style={height ? ({ "--ui-agcc-height": `${height}px` } as Vars) : undefined}
    >
      <style href="ui-agent-cursors-clean" precedence="default">{CSS}</style>
      {tabs && tabs.length > 0 && (
        <div className="ui-agcc__tabs" role="tablist" aria-label="Views">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" className="ui-agcc__tab" aria-selected={t.id === (tab ?? tabs[0].id)} onClick={() => onTabChange?.(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
      )}
      <div className="ui-agcc__stage" ref={stageRef}>
        <div className="ui-agcc__shade" aria-hidden="true">
          <span />
        </div>
        <div className="ui-agcc__sheet" ref={sheetRef}>
          <header className="ui-agcc__bar">
            <span className="ui-agcc__doc" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2.5H7.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V7z" />
                <path d="M14 2.5V7h4.5M9 12.5h6M9 16h4" />
              </svg>
            </span>
            <span className="ui-agcc__title" title={title}>{title}</span>
            <div className="ui-agcc__people" role="group" aria-label="Agents in this document">
              {faces.map((a) => {
                const cursor = cursors[a.id],
                  on = followed === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    className="ui-agcc__face"
                    data-here={cursor ? "" : undefined}
                    data-typing={cursor?.typing ? "" : undefined}
                    aria-pressed={on}
                    aria-label={`${on ? "Stop following" : "Follow"} ${a.name}${cursor?.doing ? ` – ${cursor.doing}` : cursor ? "" : " (not in the document)"}`}
                    style={{ "--ui-agcc-c": a.color, "--ui-agcc-tint": a.tint } as Vars}
                    onClick={() => follow(on ? null : a.id)}
                  >
                    <span className="ui-agcc__face-mark">{mark(a)}</span>
                    <span className="ui-agcc__face-tip" aria-hidden="true">
                      <b>{a.name}</b>
                      <span>{cursor?.doing ?? (cursor ? "In the document" : "Away")}</span>
                    </span>
                  </button>
                );
              })}
              {rest.length > 0 && (
                <span className="ui-agcc__face ui-agcc__face-more" title={rest.map((a) => a.name).join(", ")} aria-label={`${rest.length} more: ${rest.map((a) => a.name).join(", ")}`}>
                  +{rest.length.toLocaleString("en-US")}
                </span>
              )}
            </div>
            <span className="ui-agcc__sum">
              {suggestions.length > 0
                ? `${suggestions.length.toLocaleString("en-US")} suggestion${suggestions.length === 1 ? "" : "s"}`
                : typingCount
                  ? `${typingCount.toLocaleString("en-US")} typing`
                  : `${here.length.toLocaleString("en-US")} here`}
              {spent !== null && <b className="ui-agcc__spent" data-zero={spent === 0 ? "" : undefined}>{formatCost(spent)}</b>}
            </span>
            {onAcceptAll && (
              <button type="button" className="ui-agcc__all" disabled={suggestions.length === 0} onClick={onAcceptAll}>
                Accept all
              </button>
            )}
          </header>
          <div className="ui-agcc__paper" aria-hidden="true" />
          <div className="ui-agcc__marks" aria-hidden="true">
            {agents.map((a) =>
              (selections[a.id] ?? []).map((r, n) => (
                <span
                  key={`${a.id}-${n}`}
                  className="ui-agcc__mark"
                  data-dim={followed && followed !== a.id ? "" : undefined}
                  style={{ left: r.x - 1, top: r.y, width: r.w + 2, height: r.h, "--ui-agcc-c": a.color } as Vars}
                />
              )),
            )}
          </div>
          <div key={tab} className="ui-agcc__text">{content}</div>
        </div>
        <div className="ui-agcc__notes">
          {comments.map((c) => {
            const agent = agentOf(c.agent),
              at = pins[c.id];
            if (!at) return null;
            const open = !!c.open || openComment === c.id,
              width = Math.min(248, Math.max(160, stageWidth - 16)),
              shift = open ? Math.max(8 - at.x, Math.min(0, stageWidth - 8 - (at.x + width))) : 0,
              up = stageHeight > 0 && at.y + 190 > stageHeight,
              keep = () => window.clearTimeout(pinTimer.current),
              leave = () => {
                window.clearTimeout(pinTimer.current), (pinTimer.current = window.setTimeout(() => setOpenComment((o) => (o === c.id ? null : o)), 160));
              };
            return (
              <div
                key={c.id}
                className="ui-agcc__pin"
                data-comment={c.id}
                data-open={open ? "" : undefined}
                data-up={up ? "" : undefined}
                style={
                  {
                    left: at.x,
                    top: at.y,
                    "--ui-agcc-c": agent?.color,
                    "--ui-agcc-pin-h": `${pinHeights[c.id] ?? 120}px`,
                    "--ui-agcc-pin-w": `${width}px`,
                    "--ui-agcc-pin-x": `${shift}px`,
                  } as Vars
                }
                onMouseEnter={() => {
                  keep(), setOpenComment(c.id);
                }}
                onMouseLeave={leave}
                onFocus={() => {
                  keep(), setOpenComment(c.id);
                }}
                onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && leave()}
              >
                <div className="ui-agcc__pin-box">
                  <span className="ui-agcc__pin-mark">{mark(agent)}</span>
                  <button type="button" className="ui-agcc__pin-hit" aria-expanded={open} aria-label={`Comment from ${agent?.name ?? "an agent"}: ${c.text}`} tabIndex={open ? -1 : 0} />
                  <div className="ui-agcc__pin-body" role="group" aria-label={`Comment from ${agent?.name ?? "an agent"}`} aria-hidden={!open}>
                    <div className="ui-agcc__note-head">
                      <b title={agent?.name}>{agent?.name}</b>
                      <span>now</span>
                    </div>
                    <p className="ui-agcc__note-text" data-block={c.id} dir="auto">
                      <span data-from={0}>{c.text || EMPTY}</span>
                    </p>
                    {(onReply || onResolveComment) && (
                      <div className="ui-agcc__pin-actions">
                        {onReply ? (
                          <input
                            className="ui-agcc__reply"
                            value={openComment === c.id ? reply : ""}
                            placeholder="Reply"
                            aria-label={`Reply to ${agent?.name ?? "the agent"}`}
                            tabIndex={open ? 0 : -1}
                            onChange={(e) => setReply(e.target.value)}
                            onKeyDown={(e) => {
                              e.key === "Enter" && reply.trim() && (onReply(c, reply.trim()), setReply("")), e.key === "Escape" && setOpenComment(null);
                            }}
                          />
                        ) : (
                          <span className="ui-agcc__reply" aria-hidden="true" />
                        )}
                        {onResolveComment && (
                          <button
                            type="button"
                            className="ui-agcc__resolve"
                            aria-label="Resolve"
                            title="Resolve"
                            tabIndex={open ? 0 : -1}
                            onClick={() => {
                              setOpenComment(null), onResolveComment(c);
                            }}
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M5 12.5l4.5 4.5L19 7.5" />
                            </svg>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="ui-agcc__cursors" aria-hidden="true">
          {agents.map((a) => {
            const cursor = cursors[a.id],
              spot = (cursor && spots[a.id]) || lastSpots.current[a.id];
            if (!spot) return null;
            const gone = !cursor || !spots[a.id],
              cost = num(a.cost),
              tags = cost === undefined ? [] : [formatCost(cost)],
              // Keep the flag inside the visible area: never past the left edge or the clipping ancestor.
              shift = Math.max(Math.min(0, 8 - (spot.x + 16)), Math.min(0, room - 8 - (spot.x + 16 + (flagWidths[a.id] ?? 0)))),
              fade = height ? Math.max(0, Math.min(1, (height * 0.97 - spot.y) / (height * 0.47))) : 1;
            return (
              <div
                key={a.id}
                className="ui-agcc__cursor"
                data-agent={a.id}
                data-gone={gone ? "" : undefined}
                data-arrive={!gone && arriving.includes(a.id) ? "" : undefined}
                data-typing={cursor?.typing ? "" : undefined}
                data-free={spot.free ? "" : undefined}
                data-in-note={cursor && commentIds.has(cursor.block) ? "" : undefined}
                data-press={cursor?.press ? "" : undefined}
                data-drag={cursor?.point === "corner" && cursor.select ? "" : undefined}
                data-dim={followed && followed !== a.id ? "" : undefined}
                style={{ transform: `translate(${spot.x}px, ${spot.y}px)`, "--ui-agcc-c": a.color, "--ui-agcc-h": `${spot.h}px`, "--ui-agcc-shift": `${shift}px` } as Vars}
              >
                <div className="ui-agcc__cursor-in" style={fade < 1 ? { opacity: fade } : undefined}>
                  <span className="ui-agcc__caret" />
                  <svg className="ui-agcc__arrow" viewBox="-2.186 -0.256 18.514 22.277">
                    <path transform="rotate(21.37)" d="M13.92 4.07c1.69.66 3.03 1.18 3.94 1.68.46.25.87.53 1.16.86.31.35.51.79.48 1.29-.03.51-.27.92-.62 1.23-.33.3-.77.53-1.25.74-.96.4-2.36.78-4.12 1.26-.56.15-.98.27-1.26.37-.26.1-.38.18-.47.27-.09.09-.17.21-.27.47-.1.28-.22.7-.37 1.26-.48 1.76-.86 3.16-1.26 4.12-.2.49-.44.93-.74 1.25-.32.35-.72.6-1.23.62-.51.03-.94-.17-1.29-.48-.33-.29-.61-.7-.86-1.16-.5-.91-1.02-2.25-1.68-3.94L1.66 7.76C.96 5.99.41 4.59.16 3.51-.09 2.44-.12 1.39.63.63 1.39-.12 2.44-.09 3.51.16c1.08.25 2.48.8 4.25 1.5l6.16 2.41Z" />
                  </svg>
                  <span
                    className="ui-agcc__flag"
                    ref={(el) => {
                      el ? flagEls.current.set(a.id, el) : flagEls.current.delete(a.id);
                    }}
                  >
                    <span className="ui-agcc__flag-row">
                      <span className="ui-agcc__flag-name" dir="auto">{a.name}</span>
                      {tags.length > 0 && (
                        <span className="ui-agcc__flag-tags">
                          {tags.map((t, n) => (
                            <span key={n} className="ui-agcc__flag-tag">{t}</span>
                          ))}
                        </span>
                      )}
                    </span>
                    <span className="ui-agcc__flag-doing" data-on={cursor?.doing ? "" : undefined}>
                      <span>{cursor?.doing ?? ""}</span>
                    </span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
        {pop && popped && (
          <div
            className="ui-agcc__pop"
            role="dialog"
            aria-label={`Suggestion from ${nameOf(popped.agent)}`}
            style={{ left: Math.max(0, Math.min(pop.box.x, sheetWidth - popWidth)), top: pop.box.y + pop.box.h + 6, width: popWidth, "--ui-agcc-c": colorOf(popped.agent) } as Vars}
            onMouseEnter={() => window.clearTimeout(popTimer.current)}
            onMouseLeave={closePop}
            onFocus={() => window.clearTimeout(popTimer.current)}
            onBlur={closePop}
          >
            <div className="ui-agcc__pop-head">
              <span className="ui-agcc__pop-mark">{mark(agentOf(popped.agent))}</span>
              <b title={nameOf(popped.agent)}>{nameOf(popped.agent)}</b>
              <span>{popped.remove && popped.insert ? "suggests a rewrite" : popped.remove ? "suggests removing" : "suggests adding"}</span>
            </div>
            {popped.note && <p className="ui-agcc__pop-note" dir="auto">{popped.note}</p>}
            <div className="ui-agcc__pop-actions">
              {onReject && (
                <button
                  type="button"
                  className="ui-agcc__btn"
                  onClick={() => {
                    setPop(null), onReject(popped);
                  }}
                >
                  Reject
                </button>
              )}
              {onAccept && (
                <button
                  type="button"
                  className="ui-agcc__btn ui-agcc__btn--primary"
                  onClick={() => {
                    setPop(null), onAccept(popped);
                  }}
                >
                  Accept
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      <span className="ui-agcc__live" role="status" aria-live="polite">{announcement}</span>
    </div>
  );
}

const CSS = `.ui-agcc{--ui-agcc-card: #ffffff;--ui-agcc-strong: #000000;--ui-agcc-ink: rgba(0, 0, 0, 0.88);--ui-agcc-text: rgba(0, 0, 0, 0.72);--ui-agcc-muted: rgba(0, 0, 0, 0.45);--ui-agcc-faint: rgba(0, 0, 0, 0.27);--ui-agcc-line: rgba(0, 0, 0, 0.06);--ui-agcc-stroke: rgba(0, 0, 0, 0.05);--ui-agcc-grid: rgba(0, 0, 0, 0.05);--ui-agcc-gap: 16px;--ui-agcc-chip: rgba(0, 0, 0, 0.06);--ui-agcc-shimmer: rgba(0, 0, 0, 0.04);--ui-agcc-shine: rgba(0, 0, 0, 0.015);--ui-agcc-code: rgba(0, 0, 0, 0.025);--ui-agcc-ring: rgba(0, 96, 226, 0.35);--ui-agcc-solid: rgba(0, 0, 0, 0.88);--ui-agcc-on-solid: #fcfcfc;--ui-agcc-agent: #1f1f22;--ui-agcc-flag: #141416;--ui-agcc-flag-ink: #ffffff;--ui-agcc-flag-soft: rgba(255, 255, 255, 0.14);--ui-agcc-edge: linear-gradient(90deg, #ff4fa3, #8b6bff 55%, #3b8bff);--ui-agcc-c: var(--ui-agcc-agent);--ui-agcc-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.18), 0 1px 2px rgba(0, 0, 0, 0.05);--ui-agcc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-agcc-glide: 560ms;--ui-agcc-ease: cubic-bezier(0.32, 0.72, 0.24, 1);position: relative;box-sizing: border-box;width: 100%;font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;font-weight: 400;line-height: 20px;color: var(--ui-agcc-text);text-align: left;-webkit-font-smoothing: antialiased}.ui-agcc *, .ui-agcc *::before, .ui-agcc *::after{box-sizing: border-box}:where(.ui-agcc) button{margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;text-align: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}.ui-agcc button:focus-visible{outline: 2px solid var(--ui-agcc-ring);outline-offset: 2px}.ui-agcc svg{display: block;flex: none}.ui-agcc__stage{position: relative}.ui-agcc{container: agc / inline-size}.ui-agcc__tabs{display: flex;gap: 6px;margin: 0 0 6px}.ui-agcc__tab{height: 30px;padding: 0 12px;border-radius: 9px;background: rgba(0, 0, 0, 0.05);font-size: 13px;font-weight: 500;color: var(--ui-agcc-muted);transition: background-color 160ms ease, color 160ms ease, box-shadow 160ms ease}.ui-agcc__tab:hover{color: var(--ui-agcc-ink)}.ui-agcc__tab[aria-selected="true"]{background: var(--ui-agcc-card);box-shadow: inset 0 0 0 1px var(--ui-agcc-stroke), 0 1px 2px rgba(0, 0, 0, 0.05);color: var(--ui-agcc-ink)}:where(.dark, [data-theme="dark"]) .ui-agcc__tab{background: rgba(255, 255, 255, 0.06)}.ui-agcc__text{animation: ui-agcc-view 380ms var(--ui-agcc-ease) both}@keyframes ui-agcc-view{from{opacity: 0;filter: blur(2px);transform: translateY(4px)}}.ui-agcc__table-card{overflow: hidden;border-radius: 12px;box-shadow: inset 0 0 0 1px var(--ui-agcc-line), 0 1px 2px rgba(0, 0, 0, 0.04);transition: height 420ms var(--ui-agcc-ease)}.ui-agcc__table{width: 100%;border-collapse: collapse;table-layout: fixed;font-size: 13.5px;line-height: 20px}.ui-agcc__table :is(th, td){height: 40px;padding: 0 12px;border-top: 1px solid var(--ui-agcc-grid);border-left: 1px solid var(--ui-agcc-grid);text-align: left;vertical-align: middle;white-space: nowrap;overflow: hidden;text-overflow: ellipsis}.ui-agcc__table :is(th, td):first-child{border-left: 0}.ui-agcc__table th:first-child{width: 38%}.ui-agcc__table th{border-top: 0;font-size: 12.5px;font-weight: 500;color: var(--ui-agcc-muted)}.ui-agcc__table td{color: var(--ui-agcc-ink)}.ui-agcc__table tfoot td{height: 44px;padding: 0 6px}.ui-agcc__add{display: inline-flex;align-items: center;gap: 8px;height: 30px;padding: 0 10px;border-radius: 8px;font-size: 13.5px;font-weight: 500;color: var(--ui-agcc-muted);transition: background-color 140ms ease, color 140ms ease, transform 140ms ease}.ui-agcc__add[data-hover]{background: rgba(0, 0, 0, 0.04);color: var(--ui-agcc-ink)}.ui-agcc__add[data-pressed]{background: rgba(0, 0, 0, 0.08);transform: scale(0.97)}:where(.dark, [data-theme="dark"]) .ui-agcc__add[data-hover]{background: rgba(255, 255, 255, 0.06)}:where(.dark, [data-theme="dark"]) .ui-agcc__add[data-pressed]{background: rgba(255, 255, 255, 0.1)}.ui-agcc__table tbody tr{animation: ui-agcc-row 420ms var(--ui-agcc-ease) both}@keyframes ui-agcc-row{from{opacity: 0;transform: translateY(-6px)}}.ui-agcc__pill{display: inline-flex;align-items: center;height: 22px;padding: 0 8px;border-radius: 999px;background: var(--ui-agcc-pill-bg);font-size: 12px;font-weight: 500;color: var(--ui-agcc-pill-fg)}.ui-agcc__pill[data-tone="gray"]{--ui-agcc-pill-bg: rgba(0, 0, 0, 0.05);--ui-agcc-pill-fg: #6b6b6b}.ui-agcc__pill[data-tone="blue"]{--ui-agcc-pill-bg: #eaf1ff;--ui-agcc-pill-fg: #2456d6}.ui-agcc__pill[data-tone="green"]{--ui-agcc-pill-bg: #e6f6ec;--ui-agcc-pill-fg: #1a7f45}.ui-agcc__pill[data-tone="amber"]{--ui-agcc-pill-bg: #fff3e0;--ui-agcc-pill-fg: #b85c00}:where(.dark, [data-theme="dark"]) .ui-agcc__pill[data-tone="gray"]{--ui-agcc-pill-bg: rgba(255, 255, 255, 0.08);--ui-agcc-pill-fg: #a1a1a6}:where(.dark, [data-theme="dark"]) .ui-agcc__pill[data-tone="blue"]{--ui-agcc-pill-bg: #16243f;--ui-agcc-pill-fg: #8ab4ff}:where(.dark, [data-theme="dark"]) .ui-agcc__pill[data-tone="green"]{--ui-agcc-pill-bg: #12301f;--ui-agcc-pill-fg: #3dd68c}:where(.dark, [data-theme="dark"]) .ui-agcc__pill[data-tone="amber"]{--ui-agcc-pill-bg: #3a2410;--ui-agcc-pill-fg: #ffa057}.ui-agcc__sheet{position: relative;overflow: hidden;border-radius: 20px;background: var(--ui-agcc-tray)}.ui-agcc__paper{position: absolute;inset: 48px 4px 4px;z-index: 0;border-radius: 16px;background: var(--ui-agcc-card);box-shadow: 0 0 0 1px var(--ui-agcc-line), 0 1px 2px rgba(0, 0, 0, 0.04)}.ui-agcc[data-fade] .ui-agcc__sheet{height: var(--ui-agcc-height)}.ui-agcc__shade{position: absolute;inset: -40px;pointer-events: none}.ui-agcc__shade > span{position: absolute;inset: 40px;border-radius: 20px;box-shadow: 0 0 0 1px var(--ui-agcc-stroke), 0 1px 2px rgba(0, 0, 0, 0.05), 0 2px 10px rgba(0, 0, 0, 0.055)}.ui-agcc[data-fade] .ui-agcc__shade{bottom: auto;height: calc(var(--ui-agcc-height) + 80px)}.ui-agcc[data-fade] .ui-agcc__sheet{-webkit-mask: linear-gradient(#000 0, #000 calc(var(--ui-agcc-height) * 0.5), transparent calc(var(--ui-agcc-height) * 0.97));mask: linear-gradient(#000 0, #000 calc(var(--ui-agcc-height) * 0.5), transparent calc(var(--ui-agcc-height) * 0.97))}.ui-agcc[data-fade] .ui-agcc__shade{-webkit-mask: linear-gradient(#000 0, #000 calc(40px + var(--ui-agcc-height) * 0.5), transparent calc(40px + var(--ui-agcc-height) * 0.97));mask: linear-gradient(#000 0, #000 calc(40px + var(--ui-agcc-height) * 0.5), transparent calc(40px + var(--ui-agcc-height) * 0.97))}.ui-agcc__bar{position: relative;z-index: 3;display: flex;align-items: center;gap: 8px;min-width: 0;height: 48px;padding: 0 12px 0 16px}.ui-agcc__doc{display: grid;flex: none;place-items: center;color: var(--ui-agcc-muted)}.ui-agcc__title{flex: 1;min-width: 0;overflow: hidden;font-size: 13.5px;font-weight: 500;color: var(--ui-agcc-muted);white-space: nowrap;text-overflow: ellipsis}.ui-agcc__sum{flex: none;font-size: 12.5px;color: var(--ui-agcc-muted);font-variant-numeric: tabular-nums}.ui-agcc__spent{margin-left: 8px;font-weight: 600;color: var(--ui-agcc-ink);transition: opacity 200ms ease}.ui-agcc__spent[data-zero]{opacity: 0.35}.ui-agcc__all{flex: none;height: 28px;padding: 0 11px;border-radius: 9px;background: var(--ui-agcc-ink);font-size: 12.5px;font-weight: 500;color: var(--ui-agcc-card);transition: opacity 160ms ease}.ui-agcc__all:hover:not(:disabled){opacity: 0.86}.ui-agcc__all:disabled{opacity: 0.2;cursor: default}.ui-agcc__people{display: flex;flex: none;align-items: center}.ui-agcc__face:first-child{margin-left: 0}.ui-agcc__face{position: relative;display: grid;place-items: center;width: 28px;height: 28px;margin-left: 4px;border-radius: 50%;background: var(--ui-agcc-card);box-shadow: 0 0 0 2px var(--ui-agcc-tray), inset 0 0 0 1.5px var(--ui-agcc-line);transition: transform 220ms var(--ui-agcc-ease), opacity 220ms ease, box-shadow 220ms ease}.ui-agcc__face:not([data-here]){opacity: 0.4}.ui-agcc__face[data-here]::before{content: "";position: absolute;inset: 0;border-radius: 50%;background: conic-gradient(from 0deg, transparent 0deg, transparent 60deg, var(--ui-agcc-c) 360deg);-webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px));mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px));animation: ui-agcc-spin 850ms linear infinite}.ui-agcc__face:hover, .ui-agcc__face[aria-pressed="true"]{z-index: 1;transform: translateY(-1px)}.ui-agcc__face[aria-pressed="true"]{background: var(--ui-agcc-tint, color-mix(in srgb, var(--ui-agcc-c) 16%, var(--ui-agcc-card)))}.ui-agcc__face-mark, .ui-agcc__note-mark{display: grid;place-items: center;width: 14px;height: 14px}.ui-agcc__face-mark svg, .ui-agcc__note-mark svg{width: 14px;height: 14px}.ui-agcc__face-initial{font-size: 11px;font-weight: 600;line-height: 1;color: var(--ui-agcc-c)}.ui-agcc__face-tip{position: absolute;top: calc(100% + 8px);right: -6px;z-index: 4;padding: 5px 9px;border-radius: 8px;background: var(--ui-agcc-ink);font-size: 12px;line-height: 16px;color: var(--ui-agcc-card);white-space: nowrap;opacity: 0;transform: translateY(-2px);pointer-events: none;transition: opacity 140ms ease, transform 140ms ease}.ui-agcc__face-tip{display: grid;gap: 1px;text-align: left}.ui-agcc__face-tip b{font-weight: 600}.ui-agcc__face-tip > span{opacity: 0.75}.ui-agcc__face:hover .ui-agcc__face-tip, .ui-agcc__face:focus-visible .ui-agcc__face-tip{opacity: 1;transform: none}.ui-agcc__text{position: relative;z-index: 1;padding: 36px 48px 48px;font-size: 14px;line-height: 23px;color: var(--ui-agcc-text)}.ui-agcc__block{margin: 0}.ui-agcc__text > * + *{margin-top: var(--ui-agcc-gap)}.ui-agcc__block--title{font-size: 22px;font-weight: 650;line-height: 28px;letter-spacing: -0.022em;color: var(--ui-agcc-ink)}.ui-agcc__text > .ui-agcc__block--title + *{margin-top: 12px}.ui-agcc__block--heading{font-size: 15.5px;font-weight: 600;line-height: 24px;letter-spacing: -0.012em;color: var(--ui-agcc-ink)}.ui-agcc__text > .ui-agcc__block--heading:not(:first-child){margin-top: calc(var(--ui-agcc-gap) + 10px)}.ui-agcc__text > .ui-agcc__block--heading + *{margin-top: 8px}.ui-agcc__list{margin: 0;padding: 0 0 0 20px}.ui-agcc__list .ui-agcc__block + .ui-agcc__block{margin-top: 4px}.ui-agcc__block--item::marker{color: var(--ui-agcc-muted)}.ui-agcc__code{margin: 0;padding: 14px 16px;overflow: hidden;border-radius: 12px;background: var(--ui-agcc-code);box-shadow: inset 0 0 0 1px var(--ui-agcc-line);font-family: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace;font-size: 12.5px;line-height: 20px;letter-spacing: 0;color: var(--ui-agcc-ink);white-space: pre-wrap}.ui-agcc__code code{font: inherit}.ui-agcc__figure{margin: 0}.ui-agcc__text::after{content: "";display: block;clear: both}.ui-agcc__figure{max-width: 100%;transition: width 620ms var(--ui-agcc-ease)}.ui-agcc__figure[data-float="left"]{float: left;margin: var(--ui-agcc-gap) 24px 8px 0}.ui-agcc__figure[data-float="right"]{float: right;margin: var(--ui-agcc-gap) 0 8px 24px}.ui-agcc__text > .ui-agcc__figure[data-float]{margin-top: var(--ui-agcc-gap)}.ui-agcc__text > :is(.ui-agcc__block--heading, .ui-agcc__code, .ui-agcc__list){clear: both}.ui-agcc__sheet{container-type: inline-size}@container (max-width: 480px){.ui-agcc__figure[data-float]{float: none;margin: 0 0 12px}}.ui-agcc__img{position: relative;display: grid;width: 100%;border-radius: 12px;background: var(--ui-agcc-shimmer);transition: box-shadow 200ms ease}.ui-agcc__img > img{width: 100%;height: 100%;border-radius: inherit;object-fit: cover;animation: ui-agcc-fade 500ms ease both}.ui-agcc__shimmer{display: block;width: 100%;height: 100%;border-radius: inherit;background: linear-gradient(100deg, var(--ui-agcc-shimmer) 35%, var(--ui-agcc-shine) 50%, var(--ui-agcc-shimmer) 65%) 0 0 / 300% 100%;animation: ui-agcc-shimmer 1600ms linear infinite}.ui-agcc__img[data-held]{box-shadow: 0 0 0 2px var(--ui-agcc-c)}.ui-agcc__handle{position: absolute;width: 10px;height: 10px;border-radius: 3px;background: #ffffff;box-shadow: 0 0 0 1.5px var(--ui-agcc-c), 0 1px 3px rgba(0, 0, 0, 0.18);animation: ui-agcc-fade 160ms ease both}.ui-agcc__handle[data-at="tl"]{top: -5px;left: -5px}.ui-agcc__handle[data-at="tr"]{top: -5px;right: -5px}.ui-agcc__handle[data-at="bl"]{bottom: -5px;left: -5px}.ui-agcc__handle[data-at="br"]{right: -5px;bottom: -5px}.ui-agcc__size{position: absolute;bottom: 10px;left: 50%;translate: -50% 0;padding: 0 7px;border-radius: 6px;background: var(--ui-agcc-c);font-size: 11.5px;font-weight: 600;line-height: 20px;color: #ffffff;white-space: nowrap;font-variant-numeric: tabular-nums;animation: ui-agcc-fade 160ms ease both}.ui-agcc__caption{margin-top: 8px;font-size: 12.5px;line-height: 18px;color: var(--ui-agcc-muted)}.ui-agcc__ins, .ui-agcc__del{border-radius: 3px;outline: none;cursor: pointer;transition: background-color 160ms ease;-webkit-box-decoration-break: clone;box-decoration-break: clone}.ui-agcc__ins{padding: 1px 0;background: color-mix(in srgb, var(--ui-agcc-c) 12%, transparent);color: var(--ui-agcc-ink);text-decoration: underline 1.5px var(--ui-agcc-c);text-underline-offset: 4px;animation: ui-agcc-in 300ms ease both}.ui-agcc__del{color: var(--ui-agcc-muted);text-decoration: line-through 1.5px var(--ui-agcc-c)}.ui-agcc__ins:hover, .ui-agcc__ins[data-open], .ui-agcc__ins:focus-visible{background: color-mix(in srgb, var(--ui-agcc-c) 22%, transparent)}.ui-agcc__del:hover, .ui-agcc__del[data-open], .ui-agcc__del:focus-visible{background: color-mix(in srgb, var(--ui-agcc-c) 10%, transparent)}.ui-agcc__marks{position: absolute;inset: 0;z-index: 0;pointer-events: none}.ui-agcc__mark{position: absolute;border-radius: 3px;background: color-mix(in srgb, var(--ui-agcc-c) 20%, transparent);animation: ui-agcc-fade 220ms ease both;transition: opacity 220ms ease}.ui-agcc__mark[data-dim]{opacity: 0.25}.ui-agcc__notes{position: absolute;inset: 0;z-index: 4;pointer-events: none}.ui-agcc__pin{position: absolute;width: 0;height: 0;pointer-events: auto;animation: ui-agcc-fade 260ms ease both}.ui-agcc__pin{--ui-agcc-pin: 30px}.ui-agcc__pin-box{position: absolute;top: calc(var(--ui-agcc-pin) * -1);left: var(--ui-agcc-pin-x, 0px);width: var(--ui-agcc-pin);height: var(--ui-agcc-pin);overflow: hidden;border-radius: 15px 15px 15px 3px;background: var(--ui-agcc-flag);color: var(--ui-agcc-flag-ink);box-shadow: 0 0 0 1px var(--ui-agcc-flag-soft), 0 8px 20px -8px rgba(0, 0, 0, 0.45);transition: left 340ms var(--ui-agcc-ease), width 340ms var(--ui-agcc-ease), height 340ms var(--ui-agcc-ease), border-radius 340ms var(--ui-agcc-ease), box-shadow 340ms ease}.ui-agcc__pin[data-up] .ui-agcc__pin-box{top: auto;bottom: 0}.ui-agcc__pin[data-open]{z-index: 1}.ui-agcc__pin[data-open] .ui-agcc__pin-box{width: var(--ui-agcc-pin-w, 248px);height: var(--ui-agcc-pin-h);border-radius: 14px;box-shadow: 0 0 0 1px var(--ui-agcc-flag-soft), 0 16px 32px -14px rgba(0, 0, 0, 0.4)}.ui-agcc__pin-mark{--ui-agcc-ink: var(--ui-agcc-flag-ink)}.ui-agcc__pin-mark{position: absolute;z-index: 1;top: 7px;left: 7px;display: grid;place-items: center;width: 16px;height: 16px;transition: top 340ms var(--ui-agcc-ease), left 340ms var(--ui-agcc-ease), width 340ms var(--ui-agcc-ease), height 340ms var(--ui-agcc-ease);pointer-events: none}.ui-agcc__pin-mark svg{width: 100%;height: 100%}.ui-agcc__pin[data-open] .ui-agcc__pin-mark{top: 11px;left: 12px;width: 14px;height: 14px}.ui-agcc__pin-hit{position: absolute;inset: 0;z-index: 2;border-radius: inherit}.ui-agcc__pin[data-open] .ui-agcc__pin-hit{pointer-events: none}.ui-agcc__pin-body{position: absolute;top: 0;left: 0;display: grid;gap: 4px;width: var(--ui-agcc-pin-w, 248px);padding: 10px 10px 10px 12px;opacity: 0;transition: opacity 120ms ease}.ui-agcc__pin[data-up] .ui-agcc__pin-body{top: auto;bottom: 0}.ui-agcc__pin[data-open] .ui-agcc__pin-body{opacity: 1;transition: opacity 200ms ease 140ms}.ui-agcc__pin-body .ui-agcc__note-head{padding-left: 22px;color: color-mix(in srgb, var(--ui-agcc-flag-ink) 50%, transparent)}.ui-agcc__pin-body .ui-agcc__note-head b{color: var(--ui-agcc-flag-ink)}.ui-agcc__pin-body .ui-agcc__note-text{color: color-mix(in srgb, var(--ui-agcc-flag-ink) 86%, transparent)}.ui-agcc__note-head{display: flex;align-items: center;gap: 6px;font-size: 12px;line-height: 16px;color: var(--ui-agcc-muted)}.ui-agcc__note-head b{font-weight: 600;color: var(--ui-agcc-ink)}.ui-agcc__note-head > span:last-child{margin-left: auto}.ui-agcc__note-text{margin: 0;font-size: 13px;line-height: 19px;color: var(--ui-agcc-text)}.ui-agcc__pin-actions{display: flex;gap: 6px;margin-top: 6px}.ui-agcc__reply{flex: 1;min-width: 0;height: 30px;padding: 0 10px;border: 0;border-radius: 9px;background: var(--ui-agcc-flag-soft);box-shadow: inset 0 0 0 1px var(--ui-agcc-flag-soft);font: inherit;font-size: 13px;color: var(--ui-agcc-flag-ink);outline: none}.ui-agcc__reply::placeholder{color: color-mix(in srgb, var(--ui-agcc-flag-ink) 45%, transparent)}.ui-agcc__reply:focus-visible{box-shadow: 0 0 0 1px var(--ui-agcc-ring), 0 0 0 3px color-mix(in srgb, var(--ui-agcc-ring) 40%, transparent)}.ui-agcc__resolve{display: grid;flex: none;place-items: center;width: 30px;height: 30px;border-radius: 9px;background: var(--ui-agcc-flag-ink);color: var(--ui-agcc-flag);transition: opacity 160ms ease}.ui-agcc__resolve:hover{opacity: 0.86}.ui-agcc__cursors{position: absolute;inset: 0;z-index: 3;pointer-events: none}.ui-agcc__cursor-in{transition: opacity 260ms ease}.ui-agcc__cursor{position: absolute;top: 0;left: 0;transition: transform var(--ui-agcc-glide) var(--ui-agcc-ease), opacity 260ms ease;will-change: transform}.ui-agcc__cursor[data-typing]{transition: transform 110ms linear, opacity 260ms ease}.ui-agcc__cursor[data-drag]{transition: opacity 260ms ease}.ui-agcc__cursor[data-arrive]{transition: none;opacity: 0}.ui-agcc__cursor:not([data-arrive]):not([data-gone]){animation: ui-agcc-pop 300ms var(--ui-agcc-ease) both}.ui-agcc__cursor[data-gone]{opacity: 0}.ui-agcc__cursor[data-dim]{opacity: 0.22}.ui-agcc__cursor[data-gone][data-dim]{opacity: 0}.ui-agcc__caret{position: absolute;top: 0;left: -1px;width: 2px;height: var(--ui-agcc-h, 18px);border-radius: 1px;background: var(--ui-agcc-c);animation: ui-agcc-blink 1100ms steps(1, end) infinite}.ui-agcc__cursor[data-typing] .ui-agcc__caret{animation: none}.ui-agcc__cursor[data-free] .ui-agcc__caret{display: none}.ui-agcc__arrow{position: absolute;z-index: 1;top: calc(var(--ui-agcc-h, 18px) - 6px);left: 0;width: 19px;height: 23px;overflow: visible;filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.22))}.ui-agcc__cursor[data-free] .ui-agcc__arrow{top: -0.6px;left: -2.3px}.ui-agcc__arrow{transform-origin: 2px 1px;transition: transform 140ms ease}.ui-agcc__cursor[data-press] .ui-agcc__arrow{transform: scale(0.82)}.ui-agcc__arrow path{fill: var(--ui-agcc-c);stroke: #ffffff;stroke-width: 1.4;paint-order: stroke}.ui-agcc__flag{position: absolute;top: calc(var(--ui-agcc-h, 18px) + 15px);left: calc(16px + var(--ui-agcc-shift, 0px));display: grid;width: max-content;padding: 6px 10px 6px;border-bottom: 1px solid transparent;border-radius: 10px;background: linear-gradient(var(--ui-agcc-flag), var(--ui-agcc-flag)) padding-box, var(--ui-agcc-edge) border-box;box-shadow: 0 8px 18px -8px rgba(255, 79, 163, 0.5), 6px 8px 18px -8px rgba(59, 139, 255, 0.5), 0 2px 6px -2px rgba(0, 0, 0, 0.3);font-size: 12px;font-weight: 600;line-height: 16px;color: var(--ui-agcc-flag-ink);white-space: nowrap}.ui-agcc__cursor[data-in-note] .ui-agcc__flag{opacity: 0}.ui-agcc__cursor[data-free] .ui-agcc__flag{top: 21px;left: calc(14px + var(--ui-agcc-shift, 0px))}.ui-agcc__flag-row{display: flex;align-items: center;gap: 12px}.ui-agcc__flag-tags{display: flex;gap: 4px;margin-left: auto}.ui-agcc__flag-tag{padding: 0 5px;border-radius: 5px;background: var(--ui-agcc-flag-soft);font-size: 10.5px;font-weight: 600;line-height: 16px;font-variant-numeric: tabular-nums}.ui-agcc__flag-doing{display: block;max-height: 0;overflow: hidden;opacity: 0;transition: max-height 320ms var(--ui-agcc-ease), opacity 200ms ease, margin-top 320ms var(--ui-agcc-ease)}.ui-agcc__flag-doing > span{display: block;width: max-content;font-size: 11.5px;font-weight: 500;white-space: nowrap}.ui-agcc__flag-doing[data-on]{max-height: 18px;margin-top: 1px;opacity: 0.9}.ui-agcc__cursor[data-dim] .ui-agcc__flag-doing{max-height: 0;opacity: 0}.ui-agcc__pop{position: absolute;z-index: 5;display: grid;gap: 6px;width: 260px;padding: 10px;border-radius: 14px;background: var(--ui-agcc-card);box-shadow: 0 0 0 1px var(--ui-agcc-line), 0 16px 32px -12px rgba(0, 0, 0, 0.22);animation: ui-agcc-rise 180ms var(--ui-agcc-ease) both}.ui-agcc__pop-head{display: flex;align-items: center;gap: 6px;font-size: 12.5px;line-height: 18px;color: var(--ui-agcc-muted)}.ui-agcc__pop-head b{font-weight: 600;color: var(--ui-agcc-ink)}.ui-agcc__pop-mark{display: grid;flex: none;place-items: center;width: 14px;height: 14px}.ui-agcc__pop-mark svg{width: 100%;height: 100%}.ui-agcc__pop-note{margin: 0;font-size: 12.5px;line-height: 18px;color: var(--ui-agcc-text)}.ui-agcc__pop-actions{display: flex;justify-content: flex-end;gap: 6px;margin-top: 2px}.ui-agcc__btn{display: inline-flex;align-items: center;height: 30px;padding: 0 12px;border-radius: 9px;background: var(--ui-agcc-card);box-shadow: 0 0 0 1px var(--ui-agcc-line), 0 1px 2px rgba(0, 0, 0, 0.04);font-size: 13px;font-weight: 500;color: var(--ui-agcc-ink);transition: background-color 160ms ease, opacity 160ms ease}.ui-agcc__btn:hover{background: var(--ui-agcc-chip)}.ui-agcc__btn--primary{background: var(--ui-agcc-ink);box-shadow: none;color: var(--ui-agcc-card)}.ui-agcc__btn--primary:hover{background: var(--ui-agcc-ink);opacity: 0.86}.ui-agcc__live{position: absolute;width: 1px;height: 1px;overflow: hidden;clip: rect(0 0 0 0);white-space: nowrap}@keyframes ui-agcc-blink{0%, 55%{opacity: 1}56%, 100%{opacity: 0}}@keyframes ui-agcc-pop{from{opacity: 0;scale: 0.85}}@keyframes ui-agcc-fade{from{opacity: 0}}@keyframes ui-agcc-in{from{background-color: transparent}}@keyframes ui-agcc-rise{from{opacity: 0;transform: translateY(-4px) scale(0.98)}}@keyframes ui-agcc-spin{to{transform: rotate(360deg)}}@keyframes ui-agcc-shimmer{from{background-position: 100% 0}to{background-position: 0 0}}@media (max-width: 520px){.ui-agcc__text{padding: 26px 22px 36px;font-size: 14px;line-height: 23px}.ui-agcc__block--title{font-size: 20px;line-height: 26px}.ui-agcc__sum{display: none}}@container agc (max-width: 480px){.ui-agcc__bar{gap: 6px;padding: 0 8px 0 12px}.ui-agcc__title{display: none}.ui-agcc__doc{margin-right: auto}.ui-agcc__face{width: 26px;height: 26px;margin-left: 2px}.ui-agcc__all{padding: 0 9px;font-size: 12px}.ui-agcc__text{padding: 24px 20px 32px}.ui-agcc__flag{padding: 4px 8px 4px;border-radius: 8px;font-size: 11px;line-height: 14px}.ui-agcc__flag-tag{padding: 0 4px;font-size: 10px;line-height: 14px}.ui-agcc__flag-doing > span{font-size: 10.5px}.ui-agcc__flag-row{gap: 8px}.ui-agcc__table{font-size: 11.5px;line-height: 16px}.ui-agcc__table :is(th, td){height: auto;padding: 8px 5px;white-space: normal;text-overflow: clip}.ui-agcc__table :is(th, td):first-child{padding-left: 9px}.ui-agcc__table th{font-size: 11px}.ui-agcc__table th:first-child{width: 30%}.ui-agcc__pill{display: inline-block;height: auto;min-height: 18px;padding: 1px 6px;font-size: 10.5px;line-height: 16px;white-space: normal}}@container agc (max-width: 340px){.ui-agcc__text{padding-right: 12px;padding-left: 12px}.ui-agcc__table{font-size: 11px}.ui-agcc__table th:first-child{width: 28%}}@media (pointer: coarse){.ui-agcc__face{width: 32px;height: 32px}.ui-agcc__btn{height: 36px;padding: 0 14px}}@media (prefers-reduced-motion: reduce){.ui-agcc *, .ui-agcc *::before, .ui-agcc *::after{animation: none !important;transition: none !important}}:where([data-reduce="1"]) .ui-agcc *, :where([data-reduce="1"]) .ui-agcc *::before, :where([data-reduce="1"]) .ui-agcc *::after{animation: none !important;transition: none !important}:where(.dark, [data-theme="dark"]) .ui-agcc{--ui-agcc-card: #1c1c1f;--ui-agcc-strong: #ffffff;--ui-agcc-ink: rgba(255, 255, 255, 0.9);--ui-agcc-text: rgba(255, 255, 255, 0.7);--ui-agcc-muted: rgba(255, 255, 255, 0.45);--ui-agcc-faint: rgba(255, 255, 255, 0.28);--ui-agcc-line: rgba(255, 255, 255, 0.08);--ui-agcc-stroke: rgba(255, 255, 255, 0.09);--ui-agcc-grid: rgba(255, 255, 255, 0.06);--ui-agcc-chip: rgba(255, 255, 255, 0.08);--ui-agcc-shimmer: rgba(255, 255, 255, 0.05);--ui-agcc-shine: rgba(255, 255, 255, 0.1);--ui-agcc-code: rgba(255, 255, 255, 0.035);--ui-agcc-ring: rgba(91, 154, 255, 0.45);--ui-agcc-solid: rgba(255, 255, 255, 0.92);--ui-agcc-on-solid: #141416;--ui-agcc-agent: #e4e4e7;--ui-agcc-flag: #f4f4f5;--ui-agcc-flag-ink: #141416;--ui-agcc-flag-soft: rgba(0, 0, 0, 0.08);--ui-agcc-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6);--ui-agcc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4)}:where(.dark, [data-theme="dark"]) .ui-agcc__arrow path{stroke: #1c1c1f}:where(.dark, [data-theme="dark"]) .ui-agcc__handle{background: #1c1c1f}.ui-agcc button:focus-visible{outline-offset: 1px}.ui-agcc__sheet{border-radius: 12px;background: var(--ui-agcc-card)}.ui-agcc__paper{display: none}.ui-agcc__shade > span{border-radius: 12px;box-shadow: 0 0 0 1px var(--ui-agcc-stroke), 0 1px 2px rgba(0, 0, 0, 0.045), 0 2px 10px rgba(0, 0, 0, 0.05)}.ui-agcc__bar{height: 44px;padding: 0 10px 0 14px;border-bottom: 0.5px solid var(--ui-agcc-line)}.ui-agcc__doc{color: rgba(0, 0, 0, 0.447)}.ui-agcc__title{font-size: 13px;font-weight: 500}.ui-agcc__sum{font-size: 12px;line-height: 16px}.ui-agcc__spent{font-weight: 500;color: var(--ui-agcc-strong)}.ui-agcc__tab{height: 28px;padding: 0 10px;border-radius: 6px;font-size: 13px}.ui-agcc__tab[aria-selected="true"]{box-shadow: var(--ui-agcc-shadow)}.ui-agcc__table-card{border-radius: 10px;box-shadow: var(--ui-agcc-shadow)}.ui-agcc__table{font-size: 13px}.ui-agcc__table :is(th, td){border-top: 0.5px solid var(--ui-agcc-line);border-left: 0}.ui-agcc__table th{font-size: 12px;font-weight: 400}.ui-agcc__pill{height: 20px;padding: 0 7px;border-radius: 5px;font-size: 11.5px}.ui-agcc__table-card{transition: height 420ms var(--ui-agcc-ease)}.ui-agcc__table tfoot td{height: 40px}.ui-agcc__add{height: 28px;padding: 0 8px;border-radius: 6px;font-size: 13px}.ui-agcc__all{height: 28px;padding: 0 10px;border-radius: 6px;background: var(--ui-agcc-solid);font-size: 13px;color: var(--ui-agcc-on-solid)}.ui-agcc__face{width: 24px;height: 24px;margin-left: 3px;box-shadow: 0 0 0 1.5px var(--ui-agcc-card), inset 0 0 0 1px var(--ui-agcc-chip)}.ui-agcc__face[data-here]::before{-webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px));mask: radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px))}.ui-agcc__face-mark, .ui-agcc__note-mark{width: 12px;height: 12px}.ui-agcc__face-mark svg, .ui-agcc__note-mark svg{width: 12px;height: 12px}.ui-agcc__face-initial{font-size: 10px;font-weight: 500}.ui-agcc__face-tip{padding: 4px 8px;border-radius: 6px;background: var(--ui-agcc-solid);color: var(--ui-agcc-on-solid)}.ui-agcc__face-tip b{font-weight: 500}.ui-agcc__text{padding: 32px 44px 44px;font-size: 13.5px;line-height: 22px}.ui-agcc__block--title{font-size: 20px;font-weight: 500;line-height: 28px;letter-spacing: -0.01em;color: var(--ui-agcc-strong)}.ui-agcc__block--heading{font-size: 14.5px;font-weight: 500;line-height: 22px;letter-spacing: -0.01em;color: var(--ui-agcc-strong)}.ui-agcc__block--item::marker{color: var(--ui-agcc-faint)}.ui-agcc__code{padding: 12px 14px;border-radius: 8px;box-shadow: inset 0 0 0 0.5px var(--ui-agcc-line);font-size: 12px;line-height: 19px}.ui-agcc__img{border-radius: 8px}.ui-agcc__img[data-held]{box-shadow: 0 0 0 1.5px var(--ui-agcc-c)}.ui-agcc__handle{width: 8px;height: 8px;border-radius: 2px;box-shadow: 0 0 0 1px var(--ui-agcc-c), 0 1px 2px rgba(0, 0, 0, 0.16)}.ui-agcc__handle[data-at="tl"]{top: -4px;left: -4px}.ui-agcc__handle[data-at="tr"]{top: -4px;right: -4px}.ui-agcc__handle[data-at="bl"]{bottom: -4px;left: -4px}.ui-agcc__handle[data-at="br"]{right: -4px;bottom: -4px}.ui-agcc__size{border-radius: 4px;font-size: 11px;font-weight: 500;line-height: 18px}.ui-agcc__caption{font-size: 12px;line-height: 16px}.ui-agcc__ins{background: color-mix(in srgb, var(--ui-agcc-c) 10%, transparent);text-decoration-thickness: 1px}.ui-agcc__del{color: var(--ui-agcc-faint);text-decoration-thickness: 1px}.ui-agcc__mark{background: color-mix(in srgb, var(--ui-agcc-c) 16%, transparent)}.ui-agcc__pin{--ui-agcc-pin: 28px}.ui-agcc__pin-box{border-radius: 14px 14px 14px 3px}.ui-agcc__pin-mark{--ui-agcc-strong: var(--ui-agcc-flag-ink)}.ui-agcc__pin[data-open] .ui-agcc__pin-box{border-radius: 10px}.ui-agcc__pin-mark{top: 7px;left: 7px;width: 14px;height: 14px}.ui-agcc__pin[data-open] .ui-agcc__pin-mark{top: 10px;left: 11px;width: 12px;height: 12px}.ui-agcc__pin-body{gap: 2px;padding: 9px 9px 9px 11px}.ui-agcc__pin-body .ui-agcc__note-head{padding-left: 19px}.ui-agcc__pin-actions{gap: 6px;margin-top: 6px}.ui-agcc__reply{height: 28px;padding: 0 9px;border-radius: 6px;font-size: 13px}.ui-agcc__resolve{width: 28px;height: 28px;border-radius: 6px}.ui-agcc__note-head b{font-weight: 500;color: var(--ui-agcc-strong)}.ui-agcc__note-text{font-size: 13px;line-height: 20px}.ui-agcc__caret{left: -0.75px;width: 1.5px}.ui-agcc__arrow{width: 17px;height: 21px;filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.2))}.ui-agcc__cursor[data-free] .ui-agcc__arrow{top: -0.55px;left: -2.05px}.ui-agcc__flag{top: calc(var(--ui-agcc-h, 18px) + 13px);left: calc(15px + var(--ui-agcc-shift, 0px));padding: 5px 9px 5px;border-radius: 8px;font-weight: 500}.ui-agcc__cursor[data-free] .ui-agcc__flag{top: 19px;left: calc(13px + var(--ui-agcc-shift, 0px))}.ui-agcc__flag-tag{border-radius: 4px;font-weight: 500}.ui-agcc__flag-doing > span{font-weight: 400}.ui-agcc__flag-doing[data-on]{opacity: 0.88}.ui-agcc__pop{gap: 4px;border-radius: 10px;box-shadow: var(--ui-agcc-pop)}.ui-agcc__pop-head{font-size: 12px;line-height: 16px}.ui-agcc__pop-head b{font-weight: 500;color: var(--ui-agcc-strong)}.ui-agcc__pop-mark{width: 12px;height: 12px}.ui-agcc__pop-note{font-size: 13px;line-height: 20px}.ui-agcc__btn{height: 28px;padding: 0 10px;border-radius: 6px;box-shadow: var(--ui-agcc-shadow)}.ui-agcc__btn:hover{background: var(--ui-agcc-chip)}.ui-agcc__btn--primary, .ui-agcc__btn--primary:hover{background: var(--ui-agcc-solid);color: var(--ui-agcc-on-solid)}:where(.dark, [data-theme="dark"]) .ui-agcc__doc{color: rgba(255, 255, 255, 0.45)}@container agc (max-width: 480px){.ui-agcc__bar{padding: 0 8px 0 12px}.ui-agcc__face{width: 24px;height: 24px;margin-left: 2px}.ui-agcc__text{padding: 22px 18px 30px}.ui-agcc__flag{padding: 3px 7px 3px;border-radius: 7px}.ui-agcc__table{font-size: 11.5px}.ui-agcc__table :is(th, td){padding: 8px 5px}.ui-agcc__table :is(th, td):first-child{padding-left: 9px}.ui-agcc__table th{font-size: 11px}.ui-agcc__pill{display: inline-block;height: auto;min-height: 18px}}@container agc (max-width: 340px){.ui-agcc__text{padding-right: 12px;padding-left: 12px}.ui-agcc__table{font-size: 11px}}@media (max-width: 520px){.ui-agcc__text{padding: 24px 20px 32px}.ui-agcc__block--title{font-size: 19px;line-height: 26px}}.ui-agcc__text, .ui-agcc__code, .ui-agcc__note-text, .ui-agcc__pop-note{overflow-wrap: anywhere}.ui-agcc__block, .ui-agcc__caption, .ui-agcc__note-text, .ui-agcc__pop-note{text-align: start}.ui-agcc__block, .ui-agcc__note-text{white-space: pre-line}.ui-agcc__tabs{flex-wrap: wrap}.ui-agcc__tab{max-width: 100%;overflow: hidden;white-space: nowrap;text-overflow: ellipsis}.ui-agcc__face-more{flex: none;width: auto;min-width: 24px;padding: 0 5px;border-radius: 999px;font-size: 10.5px;font-weight: 600;line-height: 1;color: var(--ui-agcc-muted);font-variant-numeric: tabular-nums;cursor: default}.ui-agcc__face-tip{grid-template-columns: minmax(0, 1fr);max-width: 240px}.ui-agcc__face-tip > *{overflow: hidden;text-overflow: ellipsis}.ui-agcc__pin-body{grid-template-columns: minmax(0, 1fr)}.ui-agcc__note-head b, .ui-agcc__pop-head b{min-width: 0;overflow: hidden;white-space: nowrap;text-overflow: ellipsis}.ui-agcc__note-head > span, .ui-agcc__pop-head > span{flex: none}.ui-agcc__flag{grid-template-columns: minmax(0, 1fr);max-width: min(260px, calc(100cqw - 16px))}.ui-agcc__flag-row{min-width: 0}.ui-agcc__flag-name{min-width: 0;overflow: hidden;text-overflow: ellipsis}.ui-agcc__flag-tags{flex: none}.ui-agcc__flag-doing > span{max-width: 100%;overflow: hidden;text-overflow: ellipsis}`;

/* Demo: two scripted scenes (a doc and a task table) that four agents edit live, then loop. */

const ClaudeLogo = () => (
  <svg viewBox="0 0 1200 1200" aria-hidden="true">
    <path fill="#D97757" d="M 233.959793 800.214905 L 468.644287 668.536987 L 472.590637 657.100647 L 468.644287 650.738403 L 457.208069 650.738403 L 417.986633 648.322144 L 283.892639 644.69812 L 167.597321 639.865845 L 54.926208 633.825623 L 26.577238 627.785339 L 3.3e-05 592.751709 L 2.73832 575.27533 L 26.577238 559.248352 L 60.724873 562.228149 L 136.187973 567.382629 L 249.422867 575.194763 L 331.570496 580.026978 L 453.261841 592.671082 L 472.590637 592.671082 L 475.328857 584.859009 L 468.724915 580.026978 L 463.570557 575.194763 L 346.389313 495.785217 L 219.543671 411.865906 L 153.100723 363.543762 L 117.181267 339.060425 L 99.060455 316.107361 L 91.248367 266.01355 L 123.865784 230.093994 L 167.677887 233.073853 L 178.872513 236.053772 L 223.248367 270.201477 L 318.040283 343.570496 L 441.825592 434.738342 L 459.946411 449.798706 L 467.194672 444.64447 L 468.080597 441.020203 L 459.946411 427.409485 L 392.617493 305.718323 L 320.778564 181.932983 L 288.80542 130.630859 L 280.348999 99.865845 C 277.369171 87.221436 275.194641 76.590698 275.194641 63.624268 L 312.322174 13.20813 L 332.8591 6.604126 L 382.389313 13.20813 L 403.248352 31.328979 L 434.013519 101.71814 L 483.865753 212.537048 L 561.181274 363.221497 L 583.812134 407.919434 L 595.892639 449.315491 L 600.40271 461.959839 L 608.214783 461.959839 L 608.214783 454.711609 L 614.577271 369.825623 L 626.335632 265.61084 L 637.771851 131.516846 L 641.718201 93.745117 L 660.402832 48.483276 L 697.530334 24.000122 L 726.52356 37.852417 L 750.362549 72 L 747.060486 94.067139 L 732.886047 186.201416 L 705.100708 330.52356 L 686.979919 427.167847 L 697.530334 427.167847 L 709.61084 415.087341 L 758.496704 350.174561 L 840.644348 247.490051 L 876.885925 206.738342 L 919.167847 161.71814 L 946.308838 140.29541 L 997.61084 140.29541 L 1035.38269 196.429626 L 1018.469849 254.416199 L 965.637634 321.422852 L 921.825562 378.201538 L 859.006714 462.765259 L 819.785278 530.41626 L 823.409424 535.812073 L 832.75177 534.92627 L 974.657776 504.724915 L 1051.328979 490.872559 L 1142.818848 475.167786 L 1184.214844 494.496582 L 1188.724854 514.147644 L 1172.456421 554.335693 L 1074.604126 578.496765 L 959.838989 601.449829 L 788.939636 641.879272 L 786.845764 643.409485 L 789.261841 646.389343 L 866.255127 653.637634 L 899.194702 655.409424 L 979.812134 655.409424 L 1129.932861 666.604187 L 1169.154419 692.537109 L 1192.671265 724.268677 L 1188.724854 748.429688 L 1128.322144 779.194641 L 1046.818848 759.865845 L 856.590759 714.604126 L 791.355774 698.335754 L 782.335693 698.335754 L 782.335693 703.731567 L 836.69812 756.885986 L 936.322205 846.845581 L 1061.073975 962.81897 L 1067.436279 991.490112 L 1051.409424 1014.120911 L 1034.496704 1011.704712 L 924.885986 929.234924 L 882.604126 892.107544 L 786.845764 811.48999 L 780.483276 811.48999 L 780.483276 819.946289 L 802.550415 852.241699 L 919.087341 1027.409424 L 925.127625 1081.127686 L 916.671204 1098.604126 L 886.469849 1109.154419 L 853.288696 1103.114136 L 785.073914 1007.355835 L 714.684631 899.516785 L 657.906067 802.872498 L 650.979858 806.81897 L 617.476624 1167.704834 L 601.771851 1186.147705 L 565.530212 1200 L 535.328857 1177.046997 L 519.302124 1139.919556 L 535.328857 1066.550537 L 554.657776 970.792053 L 570.362488 894.68457 L 584.536926 800.134277 L 592.993347 768.724976 L 592.429626 766.630859 L 585.503479 767.516968 L 514.22821 865.369263 L 405.825531 1011.865906 L 320.053711 1103.677979 L 299.516815 1111.812256 L 263.919525 1093.369263 L 267.221497 1060.429688 L 287.114136 1031.114136 L 405.825531 880.107361 L 477.422913 786.52356 L 523.651062 732.483276 L 523.328918 724.671265 L 520.590698 724.671265 L 205.288605 929.395935 L 149.154434 936.644409 L 124.993355 914.01355 L 127.973183 876.885986 L 139.409409 864.80542 L 234.201385 799.570435 L 233.879227 799.8927 Z" />
  </svg>
);
const OpenAILogo = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ color: "var(--ui-agcc-strong, #000)" }}>
    <path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z" />
  </svg>
);
function GeminiLogo() {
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
}
const MistralLogo = () => (
  <svg viewBox="-2 -2 29 29" aria-hidden="true">
    {(
      [
        [[0, 4], "#FFD800"],
        [[0, 1, 3, 4], "#FFAF00"],
        [[0, 1, 2, 3, 4], "#FF8205"],
        [[0, 2, 4], "#FA500F"],
        [[0, 4], "#E10500"],
      ] as [number[], string][]
    ).flatMap(([cols, fill], row) => cols.map((col) => <rect key={`${col}-${row}`} x={col * 5} y={row * 5} width="5" height="5" fill={fill} />))}
  </svg>
);

type Scene = { blocks: DocBlock[]; suggestions: Suggestion[]; comments: DocComment[]; cursors: Record<string, AgentCursor | null> };
type Step = [number, (s: Scene) => Scene];

const DOC_AGENTS: Agent[] = [
  { id: "research", name: "Researcher", avatar: <ClaudeLogo /> },
  { id: "designer", name: "Designer", avatar: <GeminiLogo /> },
  { id: "coder", name: "Coder", avatar: <MistralLogo /> },
  { id: "writer", name: "Writer", avatar: <OpenAILogo /> },
];
const DOC_BLOCKS: DocBlock[] = [
  { id: "title", kind: "title", text: "Pulse 2.0 – launch brief" },
  { id: "why", text: "Teams lose about 40% of their week to status updates. Pulse turns that work into a short daily brief, so nobody has to write one." },
  { id: "hero", kind: "image", loading: true, width: 0.5, float: "left", alt: "Hero image, still rendering" },
  {
    id: "beside",
    text: "The hero is the brief itself: one calm screen a team lead reads on Monday morning. Short, current and written from the work, so the week starts without a status meeting.",
  },
  { id: "h-roll", kind: "heading", text: "Rollout" },
  {
    id: "code",
    kind: "code",
    text: `const rollout = {
  waitlist: "Nov 3",
  everyone: "second week of November",
};`,
  },
  { id: "ship", text: "Launch week: one short post, a demo video and an email to the waitlist." },
  { id: "h-what", kind: "heading", text: "What ships" },
  { id: "i1", kind: "item", text: "Daily briefs for every project, written from the work itself" },
  { id: "i2", kind: "item", text: "Nudges when a task has been quiet for too long" },
];
// Dollars each agent spends per half second while it is in the document.
const RATES: Record<string, number> = { research: 0.011, designer: 0.016, coder: 8e-3, writer: 6e-3, planner: 0.012, analyst: 9e-3, ops: 7e-3, reviewer: 5e-3 };
const DOC_START: Scene = {
  blocks: DOC_BLOCKS,
  suggestions: [],
  comments: [{ id: "n0", agent: "coder", block: "code", x: 0.025, y: 12, text: `Should waitlist and everyone share one date format? I'd use "Nov 3" everywhere.` }],
  cursors: {},
};
const indexIn = (block: string, text: string) => DOC_BLOCKS.find((b) => b.id === block)!.text!.indexOf(text);
const moveTo =
  (agent: string, cursor: AgentCursor | null) =>
  (s: Scene): Scene => ({ ...s, cursors: { ...s.cursors, [agent]: cursor } });
const patchBlock =
  (id: string, patch: Partial<DocBlock>) =>
  (s: Scene): Scene => ({ ...s, blocks: s.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
/** Opens an empty suggestion, then types its text letter by letter. */
const typeSuggestion = (at: number, agent: string, s: Omit<Suggestion, "agent">, text: string, doing: string, perLetter: number): Step[] => [
  [at, (d) => ({ ...d, suggestions: [...d.suggestions, { ...s, agent, insert: "" }], cursors: { ...d.cursors, [agent]: { block: s.block, at: 0, in: s.id, doing, typing: true } } })],
  ...[...text].map(
    (_c, i): Step => [
      at + 260 + i * perLetter,
      (d) =>
        d.suggestions.some((x) => x.id === s.id)
          ? {
              ...d,
              suggestions: d.suggestions.map((x) => (x.id === s.id ? { ...x, insert: text.slice(0, i + 1) } : x)),
              cursors: { ...d.cursors, [agent]: { block: s.block, at: i + 1, in: s.id, doing, typing: true } },
            }
          : d,
    ],
  ),
];
/** Opens an empty comment, then types it letter by letter. */
const typeComment = (at: number, agent: string, id: string, place: Partial<DocComment> & { block: string }, text: string, doing: string, perLetter: number): Step[] => [
  [at, (d) => ({ ...d, comments: [...d.comments, { id, agent, ...place, text: "", open: true }], cursors: { ...d.cursors, [agent]: { block: id, at: 0, doing, typing: true } } })],
  ...[...text].map(
    (_c, i): Step => [
      at + 360 + i * perLetter,
      (d) => ({ ...d, comments: d.comments.map((c) => (c.id === id ? { ...c, text: text.slice(0, i + 1) } : c)), cursors: { ...d.cursors, [agent]: { block: id, at: i + 1, doing, typing: true } } }),
    ],
  ),
];
const LATER = "second week of November";
const SOURCE = "Q3 survey of 1,240 teams: 38%, not 40%.";
const DOC_SCRIPT: Step[] = [
  [400, moveTo("research", { block: "why", at: indexIn("why", "about 40%"), doing: "Checking the numbers" })],
  [650, moveTo("designer", { block: "hero", doing: "Waiting for the render" })],
  [900, moveTo("coder", { block: "code", at: indexIn("code", LATER), doing: "Reading the config" })],
  [1150, moveTo("writer", { block: "title", at: indexIn("title", "brief"), doing: "Reading the brief" })],
  [1600, moveTo("research", { block: "why", at: indexIn("why", "about 40%"), select: 9, doing: "Checking the numbers" })],
  [2e3, moveTo("coder", { block: "code", at: indexIn("code", LATER), select: 23, doing: "Fixing the date" })],
  [2700, moveTo("designer", { block: "hero", point: "corner", doing: "Resizing the hero" })],
  [3200, moveTo("designer", { block: "hero", point: "corner", select: 1, doing: "Resizing the hero" })],
  [3550, patchBlock("hero", { width: 0.36 })],
  [4300, moveTo("designer", { block: "hero", doing: "Looks right" })],
  ...typeSuggestion(2600, "research", { id: "r1", block: "why", at: indexIn("why", "about 40%"), remove: 9, note: "Q3 survey of 1,240 teams" }, "38%", "Fixing the number", 170),
  ...typeSuggestion(3300, "coder", { id: "c1", block: "code", at: indexIn("code", LATER), remove: 23, note: "Matches the launch calendar" }, "Nov 10", "Fixing the date", 120),
  [2400, moveTo("writer", { block: "title", at: indexIn("title", "brief"), select: 5, doing: "Finding a sharper title" })],
  ...typeSuggestion(4200, "writer", { id: "w1", block: "title", at: indexIn("title", "brief"), remove: 5, note: "It's a plan with dates now, not a brief" }, "plan", "Renaming", 120),
  ...typeComment(5400, "research", "n1", { block: "why", x: 0.025, y: 12 }, SOURCE, "Adding the source", 36),
  [8064, (d) => ({ ...d, comments: d.comments.map((c) => (c.id === "n1" ? { ...c, open: false } : c)) })],
  [5600, moveTo("designer", null)],
  [6300, moveTo("coder", { block: "code", at: indexIn("code", "waitlist"), doing: "Checking the rest" })],
  [8300, moveTo("research", { block: "why", at: indexIn("why", "daily brief"), doing: "Done" })],
  [8600, moveTo("coder", null)],
  [9600, moveTo("research", null)],
  [5150, moveTo("writer", null)],
];
const ACCEPT_AT = 7600; // the demo accepts one suggestion on its own
const END_AT = 12800;
const RESTART_AFTER = 1600;

const TABLE_AGENTS: Agent[] = [
  { id: "planner", name: "Planner", avatar: <GeminiLogo /> },
  { id: "analyst", name: "Analyst", avatar: <ClaudeLogo /> },
  { id: "ops", name: "Ops", avatar: <MistralLogo /> },
  { id: "reviewer", name: "Reviewer", avatar: <OpenAILogo /> },
];
const row = (r: number, cells: (string | [string, string])[]): DocBlock[] =>
  cells.map((c, n) => (typeof c == "string" ? { id: `t-${r}-${n}`, text: c } : { id: `t-${r}-${n}`, text: c[0], tone: c[1] }));
const TABLE_BLOCKS: DocBlock[] = [
  { id: "t-title", kind: "title", text: "Pulse 2.0 – launch tasks" },
  {
    id: "tasks",
    kind: "table",
    addRow: true,
    rows: [
      row(0, ["Task", "Owner", "Due", "Status"]),
      row(1, ["Write the launch post", "Writer", "Nov 3", ["Doing", "blue"]]),
      row(2, ["Record the demo video", "Designer", "Nov 5", ["To do", "gray"]]),
      row(3, ["Email the waitlist", "Ops", "Nov 12", ["To do", "gray"]]),
      row(4, ["Live Q&A", "—", "Nov 14", ["Idea", "amber"]]),
    ],
  },
];
const addRow =
  (r: number, tones: (string | undefined)[]) =>
  (s: Scene): Scene => ({
    ...s,
    blocks: s.blocks.map((b) => (b.id === "tasks" ? { ...b, rows: [...(b.rows ?? []), tones.map((tone, n) => ({ id: `t-${r}-${n}`, text: "", tone }))] } : b)),
  });
const setCell =
  (id: string, text: string) =>
  (s: Scene): Scene => ({
    ...s,
    blocks: s.blocks.map((b) => (b.rows ? { ...b, rows: b.rows.map((cells) => cells.map((c) => (c.id === id ? { ...c, text } : c))) } : b)),
  });
/** Hovers and presses "Add row", then types each cell of the new row. */
const addTask = (start: number, agent: string, r: number, cells: string[], perLetter: number): Step[] => {
  const onAdd = (press: boolean) => moveTo(agent, { block: "tasks:add", at: 0, doing: "Adding a task", press: press || undefined }),
    steps: Step[] = [
      [start, onAdd(false)],
      [start + 650, onAdd(true)],
      [start + 800, (d) => addRow(r, [undefined, undefined, undefined, "gray"])(onAdd(false)(d))],
    ];
  let t = start + 1300;
  return (
    cells.forEach((text, n) => {
      const id = `t-${r}-${n}`;
      steps.push([t, moveTo(agent, { block: id, at: 0, doing: "Adding a task", typing: true })]),
        [...text].forEach((_c, i) =>
          steps.push([t + 120 + i * perLetter, (d) => ({ ...setCell(id, text.slice(0, i + 1))(d), cursors: { ...d.cursors, [agent]: { block: id, at: i + 1, doing: "Adding a task", typing: true } } })]),
        ),
        (t += 120 + text.length * perLetter + 260);
    }),
    steps.push([t, moveTo(agent, { block: `t-${r}-0`, at: 0, doing: "Done" })]),
    steps
  );
};
const TABLE_START: Scene = { blocks: TABLE_BLOCKS, suggestions: [], comments: [], cursors: {} };
const TABLE_SCRIPT: Step[] = [
  [400, moveTo("planner", { block: "t-3-2", at: 0, doing: "Checking the dates" })],
  [650, moveTo("analyst", { block: "t-4-1", at: 0, doing: "Finding an owner" })],
  [900, moveTo("ops", { block: "t-2-3", at: 0, doing: "Updating the status" })],
  [1150, moveTo("reviewer", { block: "t-1-0", at: 6, doing: "Reading the tasks" })],
  [1600, moveTo("planner", { block: "t-3-2", at: 0, select: 6, doing: "Fixing the date" })],
  [1900, moveTo("analyst", { block: "t-4-1", at: 0, select: 1, doing: "Finding an owner" })],
  [2200, moveTo("ops", { block: "t-2-3", at: 0, select: 5, doing: "Updating the status" })],
  ...typeSuggestion(2500, "planner", { id: "p1", block: "t-3-2", at: 0, remove: 6, note: "Matches the rollout config" }, "Nov 10", "Fixing the date", 120),
  ...typeSuggestion(3e3, "analyst", { id: "a1", block: "t-4-1", at: 0, remove: 1, note: "Maya ran the last two" }, "Maya", "Assigning", 110),
  ...typeSuggestion(3500, "ops", { id: "o1", block: "t-2-3", at: 0, remove: 5, note: "The shoot is booked for Tuesday" }, "Doing", "Updating the status", 110),
  ...typeComment(3600, "reviewer", "q1", { block: "t-1-0", at: 6 }, "Draft is in – ready for review today.", "Leaving a note", 38),
  [6304, (d) => ({ ...d, comments: d.comments.map((c) => (c.id === "q1" ? { ...c, open: false } : c)) })],
  ...addTask(4900, "analyst", 5, ["Press kit", "Designer", "Nov 8", "To do"], 55),
  [6300, moveTo("planner", { block: "t-4-2", at: 0, doing: "Checking the Q&A date" })],
  ...addTask(7200, "planner", 6, ["Partner email", "Ops", "Nov 11", "To do"], 50),
  [7e3, moveTo("ops", null)],
  [6200, moveTo("reviewer", { block: "t-2-0", at: 7, doing: "Reading on" })],
  [9e3, moveTo("reviewer", null)],
  [10200, moveTo("analyst", null)],
  [12200, moveTo("planner", null)],
];
const SCENES: Record<string, { agents: Agent[]; start: Scene; script: Step[]; accept: string }> = {
  doc: { agents: DOC_AGENTS, start: DOC_START, script: DOC_SCRIPT, accept: "r1" },
  table: { agents: TABLE_AGENTS, start: TABLE_START, script: TABLE_SCRIPT, accept: "p1" },
};
const TABS = [
  { id: "doc", label: "Doc" },
  { id: "table", label: "Table" },
];

function DemoBody() {
  const [tab, setTab] = useState("doc"),
    scene = SCENES[tab],
    [state, setState] = useState<Scene>(DOC_START),
    [loop, setLoop] = useState(0),
    touched = useRef(false),
    [costs, setCosts] = useState<Record<string, { cost: number }>>({}),
    cursorsRef = useRef(state.cursors);
  cursorsRef.current = state.cursors;
  // Agents in the document keep spending; typing costs a bit more.
  useEffect(() => {
    const t = window.setInterval(() => {
      setCosts((prev) => {
        const next = { ...prev };
        for (const a of [...DOC_AGENTS, ...TABLE_AGENTS]) {
          const cursor = cursorsRef.current[a.id];
          if (!cursor) continue;
          const was = next[a.id] ?? { cost: 0.04 + Math.random() * 0.1 };
          next[a.id] = { cost: was.cost + RATES[a.id] * (cursor.typing ? 1.8 : 1) };
        }
        return next;
      });
    }, 500);
    return () => window.clearInterval(t);
  }, []);
  // Play the script; once the user acts, the demo stops accepting and looping on its own.
  useEffect(() => {
    const { script, accept, start } = SCENES[tab],
      timers = script.map(([at, step]) => window.setTimeout(() => setState((s) => step(s)), at));
    return (
      timers.push(
        window.setTimeout(() => {
          touched.current || setState((s) => (s.suggestions.some((x) => x.id === accept) ? { ...s, ...acceptSuggestion(s.blocks, s.suggestions, accept) } : s));
        }, ACCEPT_AT),
        window.setTimeout(() => {
          touched.current ||
            (setState((s) => ({ ...s, cursors: {} })),
            timers.push(
              window.setTimeout(() => {
                setState(start), setCosts({}), setLoop((n) => n + 1);
              }, RESTART_AFTER),
            ));
        }, END_AT),
      ),
      () => timers.forEach((t) => window.clearTimeout(t))
    );
  }, [loop, tab]);
  const changeTab = (id: string) => {
    id !== tab && id in SCENES && ((touched.current = false), setState(SCENES[id].start), setCosts({}), setTab(id));
  };
  const decide = (s: Suggestion, accept: boolean) => {
    (touched.current = true),
      setState((d) => (accept ? { ...d, ...acceptSuggestion(d.blocks, d.suggestions, s.id) } : { ...d, suggestions: d.suggestions.filter((x) => x.id !== s.id) }));
  };
  return (
    <div className="agc-demo" style={{ display: "grid", gridTemplateColumns: "minmax(0, 700px)", justifyContent: "center", width: "100%" }}>
      <AgentCursors
        title="Product / Launches"
        tabs={TABS}
        tab={tab}
        onTabChange={changeTab}
        agents={scene.agents.map((a) => ({ ...a, ...costs[a.id] }))}
        blocks={state.blocks}
        suggestions={state.suggestions}
        comments={state.comments}
        cursors={state.cursors}
        height={620}
        onResolveComment={(c) => {
          (touched.current = true), setState((d) => ({ ...d, comments: d.comments.filter((x) => x.id !== c.id) }));
        }}
        onReply={() => {
          touched.current = true;
        }}
        onAccept={(s) => decide(s, true)}
        onReject={(s) => decide(s, false)}
        onAcceptAll={() => {
          (touched.current = true), setState((d) => d.suggestions.reduce((acc, s) => ({ ...acc, ...acceptSuggestion(acc.blocks, acc.suggestions, s.id) }), d));
        }}
      />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .agc-demo{align-self:start;margin-top:56px}@media (width<=760px){.stage .agc-demo{margin-top:84px}}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-agent-cursors" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
