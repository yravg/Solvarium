// Inline Diff, template 1: affectUI's Inline Diff (clean style), ported one to one.
// An AI rewrite shown inside the text, word by word: struck-out words and added words side by side. Hover
// or focus a change for Accept and Reject (Y / N), step through with the arrows, or decide all at once.
import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { useReducedMotion } from "../_shared";

export type DiffSegment = { type: "equal"; text: string } | { type: "change"; remove: string; insert: string };
type Change = Extract<DiffSegment, { type: "change" }>;
type Decision = "accepted" | "rejected";

export type InlineDiffHandle = {
  highlight: (index: number | null) => void;
  accept: (index: number) => void;
  reject: (index: number) => void;
  acceptAll: () => void;
  rejectAll: () => void;
  undo: () => void;
  reset: () => void;
};

export type InlineDiffProps = {
  original?: string;
  suggested?: string;
  changes?: DiffSegment[];
  onChange?: (text: string) => void;
  onDone?: (text: string) => void;
  label?: string;
  ref?: Ref<InlineDiffHandle>;
  className?: string;
};

// Words, runs of spaces, emoji (with modifiers and joiners), flags, and single punctuation marks.
const TOKEN = RegExp(`\\s+|[\\p{L}\\p{M}\\p{N}_'\u2019]+|\\p{Extended_Pictographic}[\\u{1F3FB}-\\u{1F3FF}\\uFE0F\\u20E3]*(?:\\u200D\\p{Extended_Pictographic}[\\u{1F3FB}-\\u{1F3FF}\\uFE0F]*)*|\\p{Regional_Indicator}{2}|[^\\s\\p{L}\\p{N}_]\\p{M}*`, "gu");
const isSpace = (s: string) => /^\s+$/.test(s);
type Op = { t: 0 | 1 | 2; s: string }; // 0 same, 1 removed, 2 inserted

/** Myers' O(ND) diff for long texts; gives up (null) past maxD edits. */
function myers(a: string[], b: string[], maxD = 1500): Op[] | null {
  const n = a.length;
  const m = b.length;
  const offset = n + m + 1;
  const v = new Int32Array(2 * offset + 1);
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= Math.min(maxD, n + m) && found < 0; d++) {
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]) ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      for (; x < n && y < m && a[x] === b[y]; ) x++, y++;
      if (((v[offset + k] = x), x >= n && y >= m)) {
        found = d;
        break;
      }
    }
  }
  if (found < 0) return null;
  const ops: Op[] = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d--) {
    const row = trace[d];
    const at = (k: number) => row[k + d + 1];
    const k = x - y;
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
    const prevK = down ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    for (; x > prevX && y > prevY; ) ops.push({ t: 0, s: a[--x] }), y--;
    down ? ops.push({ t: 2, s: b[--y] }) : ops.push({ t: 1, s: a[--x] });
  }
  for (; x > 0 && y > 0; ) ops.push({ t: 0, s: a[--x] }), y--;
  return ops.reverse();
}

/** Word diff: common prefix and suffix, LCS (or Myers for big inputs) in between, then tidied into segments. */
function diffWords(original: string, suggested: string): DiffSegment[] {
  const a = original.match(TOKEN) ?? [];
  const b = suggested.match(TOKEN) ?? [];
  let head = 0;
  for (; head < a.length && head < b.length && a[head] === b[head]; ) head++;
  let tail = 0;
  for (; tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]; ) tail++;
  const midA = a.slice(head, a.length - tail);
  const midB = b.slice(head, b.length - tail);
  const n = midA.length;
  const m = midB.length;
  const ops: Op[] = a.slice(0, head).map((s) => ({ t: 0, s }));
  if (n * m > 4e6) {
    const fast = myers(midA, midB);
    fast ? ops.push(...fast) : (midA.forEach((s) => ops.push({ t: 1, s })), midB.forEach((s) => ops.push({ t: 2, s })));
  } else {
    const w = m + 1;
    const lcs = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--) lcs[i * w + j] = midA[i] === midB[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
    let i = 0;
    let j = 0;
    for (; i < n && j < m; )
      midA[i] === midB[j]
        ? (ops.push({ t: 0, s: midA[i] }), i++, j++)
        : lcs[(i + 1) * w + j] >= lcs[i * w + j + 1]
          ? ops.push({ t: 1, s: midA[i++] })
          : ops.push({ t: 2, s: midB[j++] });
    for (; i < n; ) ops.push({ t: 1, s: midA[i++] });
    for (; j < m; ) ops.push({ t: 2, s: midB[j++] });
  }
  a.slice(a.length - tail).forEach((s) => ops.push({ t: 0, s }));
  // Slide a lone run of changes past equal spaces so it doesn't start with a space.
  for (let i = 0; i < ops.length; i++) {
    if (ops[i].t === 0 || (i > 0 && ops[i - 1].t !== 0)) continue;
    const t = ops[i].t;
    let j = i;
    for (; j < ops.length && ops[j].t === t; ) j++;
    if (!(j < ops.length && ops[j].t !== 0)) {
      for (; j < ops.length && ops[j].t === 0 && ops[j].s === ops[i].s && isSpace(ops[i].s); )
        (ops[j] = { t, s: ops[j].s }), (ops[i] = { t: 0, s: ops[i].s }), i++, j++;
      i = j - 1;
    }
  }
  const merged: DiffSegment[] = [];
  for (const op of ops) {
    const last = merged[merged.length - 1];
    if (op.t === 0) last?.type === "equal" ? (last.text += op.s) : merged.push({ type: "equal", text: op.s });
    else {
      last?.type !== "change" && merged.push({ type: "change", remove: "", insert: "" });
      const change = merged[merged.length - 1] as Change;
      op.t === 1 ? (change.remove += op.s) : (change.insert += op.s);
    }
  }
  // Two changes split only by a space become one.
  const joined: DiffSegment[] = [];
  for (let i = 0; i < merged.length; i++) {
    const seg = merged[i];
    const prev = joined[joined.length - 1];
    const next = merged[i + 1];
    if (seg.type === "equal" && isSpace(seg.text) && prev?.type === "change" && next?.type === "change") {
      prev.remove += seg.text + next.remove;
      prev.insert += seg.text + next.insert;
      i++;
      continue;
    }
    joined.push({ ...seg });
  }
  // Spaces both sides share move out of the change.
  const out: DiffSegment[] = [];
  const pushEqual = (text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    last?.type === "equal" ? (last.text += text) : out.push({ type: "equal", text });
  };
  for (const seg of joined) {
    if (seg.type === "equal") {
      pushEqual(seg.text);
      continue;
    }
    let { remove, insert } = seg;
    let lead = "";
    let trail = "";
    if (remove && insert) {
      const ws = remove.match(/^\s+/)?.[0] ?? "";
      ws && insert.startsWith(ws) && ws.length < remove.length && ws.length < insert.length && ((lead = ws), (remove = remove.slice(ws.length)), (insert = insert.slice(ws.length)));
      const end = remove.match(/\s+$/)?.[0] ?? "";
      end && insert.endsWith(end) && end.length < remove.length && end.length < insert.length && ((trail = end), (remove = remove.slice(0, -end.length)), (insert = insert.slice(0, -end.length)));
    }
    pushEqual(lead);
    out.push({ type: "change", remove, insert });
    pushEqual(trail);
  }
  return out;
}

const str = (v: unknown) => (typeof v == "string" ? v : v == null ? "" : String(v));
const clean = (segments: unknown): DiffSegment[] =>
  (Array.isArray(segments) ? segments : []).flatMap((seg): DiffSegment[] => {
    if (seg?.type === "equal") return str(seg.text) ? [{ type: "equal", text: str(seg.text) }] : [];
    if (seg?.type === "change") {
      const remove = str(seg.remove);
      const insert = str(seg.insert);
      return remove || insert ? [{ type: "change", remove, insert }] : [];
    }
    return [];
  });
const num = (n: number) => n.toLocaleString("en-US");
const suggestions = (n: number) => `${n.toLocaleString("en-US")} suggestion${n === 1 ? "" : "s"}`;
const quote = (s: string) => `“${s.trim()}”`;
const describe = (c: { remove: string; insert: string }) =>
  c.remove.trim() && c.insert.trim() ? `replace ${quote(c.remove)} with ${quote(c.insert)}` : c.insert.trim() ? `add ${quote(c.insert)}` : `remove ${quote(c.remove)}`;

export function InlineDiff({ original = "", suggested = "", changes, onChange, onDone, label, ref, className }: InlineDiffProps) {
  const reduced = useReducedMotion();
  const segments = useMemo(() => (changes ? clean(changes) : diffWords(String(original ?? ""), String(suggested ?? ""))), [changes, original, suggested]);
  const key = useMemo(() => JSON.stringify(segments), [segments]);
  const list = useMemo(() => {
    const out: { seg: number; remove: string; insert: string }[] = [];
    segments.forEach((seg, i) => {
      seg.type === "change" && out.push({ seg: i, remove: seg.remove, insert: seg.insert });
    });
    return out;
  }, [segments]);
  const [decisions, setDecisions] = useState<Record<number, Decision>>({});
  const [history, setHistory] = useState<number[][]>([]);
  const [hovered, setHovered] = useState<number | null>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const [announce, setAnnounce] = useState("");
  const [lastKey, setLastKey] = useState(key);
  // New text: start over (state reset during render, so nothing stale flashes).
  if (lastKey !== key) setLastKey(key), setDecisions({}), setHistory([]), setHovered(null), setFocused(null), setHighlighted(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const chgRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const leaveTimer = useRef(0);
  const focusNext = useRef<number | "undo" | null>(null);
  const cursor = useRef<number | null>(null);
  const callbacks = useRef({ onChange, onDone });
  callbacks.current = { onChange, onDone };
  const pending = list.map((_, i) => i).filter((i) => !decisions[i]);
  const done = list.length > 0 && pending.length === 0;
  const textFor = (d: Record<number, Decision>) => {
    let i = -1;
    return segments.map((seg) => (seg.type === "equal" ? seg.text : (i++, d[i] === "accepted" ? seg.insert : seg.remove))).join("");
  };
  const live = useRef({ decisions, history, list, pending });
  live.current = { decisions, history, list, pending };

  const decide = (indexes: number[], decision: Decision, moveFocus = false) => {
    const { decisions: d, list: all } = live.current;
    const picked = indexes.filter((i) => i >= 0 && i < all.length && !d[i]);
    if (!picked.length) return;
    const next = { ...d };
    picked.forEach((i) => (next[i] = decision));
    const left = all.length - Object.keys(next).length;
    setDecisions(next);
    setHistory((h) => [...h, picked]);
    setHighlighted(null);
    cursor.current = Math.max(...picked);
    const verb = decision === "accepted" ? "Accepted" : "Rejected";
    const what = picked.length === 1 ? describe(all[picked[0]]).replace(/^./, (c) => c.toUpperCase()) : `${num(picked.length)} suggestions`;
    setAnnounce(`${verb}: ${what}. ${left ? `${suggestions(left)} left.` : "All changes reviewed."}`);
    if (moveFocus) {
      const last = Math.max(...picked);
      const open = all.map((_, i) => i).filter((i) => !next[i]);
      focusNext.current = left ? open.find((i) => i > last) ?? open[0] : "undo";
    }
    const text = textFor(next);
    callbacks.current.onChange?.(text);
    left || callbacks.current.onDone?.(text);
  };
  const undo = (moveFocus = false) => {
    const { decisions: d, history: h } = live.current;
    const last = h[h.length - 1];
    if (!last) return;
    const next = { ...d };
    last.forEach((i) => delete next[i]);
    setDecisions(next);
    setHistory(h.slice(0, -1));
    setAnnounce(`Undone. ${suggestions(live.current.list.length - Object.keys(next).length)} left.`);
    if (moveFocus) focusNext.current = Math.min(...last);
    callbacks.current.onChange?.(textFor(next));
  };
  const reset = () => {
    setDecisions({});
    setHistory([]);
    setHighlighted(null);
    setHovered(null);
    setAnnounce("");
    cursor.current = null;
  };
  useImperativeHandle(ref, () => ({
    highlight: (i) => setHighlighted(i),
    accept: (i) => decide([i], "accepted"),
    reject: (i) => decide([i], "rejected"),
    acceptAll: () => decide(live.current.pending, "accepted"),
    rejectAll: () => decide(live.current.pending, "rejected"),
    undo: () => undo(),
    reset,
  }));
  useLayoutEffect(() => {
    const target = focusNext.current;
    if (target !== null) {
      focusNext.current = null;
      target === "undo" ? undoRef.current?.focus() : chgRefs.current[target]?.focus();
    }
  }, [decisions]);

  const active = [hovered, focused, highlighted].find((i) => i !== null && !decisions[i] && i < list.length) ?? null;
  useEffect(() => {
    if (active !== null) cursor.current = active;
  }, [active]);
  const step = (dir: 1 | -1) => {
    const open = live.current.pending;
    if (!open.length) return;
    const from = active ?? cursor.current ?? (dir === 1 ? -1 : Infinity);
    const to = dir === 1 ? open.find((i) => i > from) ?? open[0] : [...open].reverse().find((i) => i < from) ?? open[open.length - 1];
    window.clearTimeout(leaveTimer.current);
    setHovered(null);
    setHighlighted(to);
    cursor.current = to;
    const el = chgRefs.current[to];
    if (!el) return;
    focused !== null && el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduced ? "auto" : "smooth" });
  };
  useEffect(() => {
    if (highlighted === null) return;
    const away = (e: PointerEvent) => {
      rootRef.current?.contains(e.target as Node) || setHighlighted(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [highlighted]);

  // The Accept / Reject popover sits above the active change (below it near the top edge).
  const [pop, setPop] = useState<{ left: number; top: number; snap: boolean; below: boolean } | null>(null);
  const popShown = useRef(false);
  useLayoutEffect(() => {
    const place = () => {
      const card = cardRef.current;
      const popEl = popRef.current;
      const el = active === null ? null : chgRefs.current[active];
      if (!card || !popEl || !el) return;
      const rect = card.getBoundingClientRect();
      const scale = rect.width ? card.offsetWidth / rect.width : 1;
      const line = el.getClientRects()[0] ?? el.getBoundingClientRect();
      const w = popEl.offsetWidth;
      const h = popEl.offsetHeight;
      const center = (line.left - rect.left + line.width / 2) * scale;
      const left = Math.min(Math.max(center - w / 2, 8), Math.max(8, card.offsetWidth - w - 8));
      const above = (line.top - rect.top) * scale - h - 6;
      const below = above < 4;
      const top = below ? (line.bottom - rect.top) * scale + 6 : above;
      setPop({ left, top, snap: !popShown.current, below });
      popShown.current = true;
    };
    if (active === null) {
      popShown.current = false;
      return;
    }
    place();
    const observer = new ResizeObserver(place);
    cardRef.current && observer.observe(cardRef.current);
    return () => observer.disconnect();
  }, [active, decisions]);

  const enter = (i: number) => {
    window.clearTimeout(leaveTimer.current);
    setHovered(i);
  };
  // A short grace period lets the pointer travel from the change to the popover.
  const leave = () => {
    window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => setHovered(null), 140);
  };
  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);
  const onChangeKey = (e: KeyboardEvent<HTMLSpanElement>, i: number) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    k === "y" || k === "enter"
      ? (e.preventDefault(), decide([i], "accepted", true))
      : k === "n" || k === "backspace" || k === "delete"
        ? (e.preventDefault(), decide([i], "rejected", true))
        : k === "escape" && e.currentTarget.blur();
  };
  const total = list.length;
  let index = -1;

  return (
    <div
      ref={rootRef}
      className={["ui-dfc", className].filter(Boolean).join(" ")}
      data-done={done || undefined}
      onKeyDown={(e) => {
        e.key === "Escape" && highlighted !== null && setHighlighted(null);
      }}
    >
      <style href="ui-inline-diff-clean" precedence="default">
        {CSS}
      </style>
      <div ref={cardRef} className="ui-dfc__card">
        <div className="ui-dfc__body">
          {label && (
            <div className="ui-dfc__label">
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 1.75c.3 2.9 1.35 3.95 4.25 4.25-2.9.3-3.95 1.35-4.25 4.25C7.7 7.35 6.65 6.3 3.75 6 6.65 5.7 7.7 4.65 8 1.75Z" />
                <path d="M12.5 10.25c.15 1.25.6 1.7 1.75 1.75-1.15.15-1.6.6-1.75 1.75-.15-1.15-.6-1.6-1.75-1.75 1.15-.05 1.6-.5 1.75-1.75Z" />
              </svg>
              <span dir="auto" title={label}>
                {label}
              </span>
            </div>
          )}
          <p className="ui-dfc__text" dir="auto">
            {segments.map((seg, s) => {
              if (seg.type === "equal") return <span key={s}>{seg.text}</span>;
              index++;
              const i = index;
              const state = decisions[i] ?? "pending";
              const open = state === "pending";
              return (
                <span
                  key={s}
                  ref={(el) => {
                    chgRefs.current[i] = el;
                  }}
                  className="ui-dfc__chg"
                  data-state={state}
                  data-active={active === i || undefined}
                  tabIndex={open ? 0 : undefined}
                  role={open ? "button" : undefined}
                  aria-label={open ? `Suggestion ${num(i + 1)} of ${num(total)}: ${describe(seg)}. Press Y to accept, N to reject` : undefined}
                  onKeyDown={open ? (e) => onChangeKey(e, i) : undefined}
                  onFocus={() => setFocused(i)}
                  onBlur={() => setFocused((f) => (f === i ? null : f))}
                  onMouseEnter={() => enter(i)}
                  onMouseLeave={leave}
                >
                  {seg.remove && (
                    <del className="ui-dfc__del" aria-hidden={state === "accepted" || undefined}>
                      {seg.remove}
                    </del>
                  )}
                  {seg.insert && (
                    <ins className="ui-dfc__ins" aria-hidden={state === "rejected" || undefined}>
                      {seg.insert}
                    </ins>
                  )}
                </span>
              );
            })}
          </p>
        </div>
        <div className="ui-dfc__foot">
          <div className="ui-dfc__bar">
            <div className="ui-dfc__layer" data-show={!done || undefined} inert={done} aria-hidden={done || undefined}>
              <span className="ui-dfc__count">
                <span className="ui-dfc__num">{num(pending.length)}</span>
                <span className="ui-dfc__word">{pending.length === 1 ? "suggestion" : "suggestions"}</span>
              </span>
              <span className="ui-dfc__actions">
                <span className="ui-dfc__nav" onMouseDown={(e) => e.preventDefault()}>
                  <button type="button" className="ui-dfc__icon" onClick={() => step(-1)} disabled={!pending.length} aria-label="Previous suggestion">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M10 12.5 5.5 8 10 3.5" />
                    </svg>
                  </button>
                  <button type="button" className="ui-dfc__icon" onClick={() => step(1)} disabled={!pending.length} aria-label="Next suggestion">
                    <svg viewBox="0 0 16 16" aria-hidden="true">
                      <path d="M6 3.5 10.5 8 6 12.5" />
                    </svg>
                  </button>
                </span>
                <button type="button" className="ui-dfc__btn" onClick={() => decide(pending, "rejected")} disabled={!pending.length}>
                  Reject all
                </button>
                <button type="button" className="ui-dfc__btn ui-dfc__btn--primary" onClick={() => decide(pending, "accepted")} disabled={!pending.length}>
                  Accept all
                </button>
              </span>
            </div>
            <div className="ui-dfc__layer" data-show={done || undefined} inert={!done} aria-hidden={!done || undefined}>
              <span className="ui-dfc__count ui-dfc__count--done">
                <svg className="ui-dfc__ok" viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M3.75 8.4 6.6 11.1 12.25 5" pathLength={1} />
                </svg>
                All changes reviewed
              </span>
              <button ref={undoRef} type="button" className="ui-dfc__btn" onClick={() => undo(true)} disabled={!history.length}>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M5.5 4 2.75 6.75 5.5 9.5" />
                  <path d="M3 6.75h6.5a3.75 3.75 0 0 1 0 7.5H7.5" />
                </svg>
                Undo
              </button>
            </div>
          </div>
        </div>
        <div
          ref={popRef}
          className="ui-dfc__pop"
          data-open={active !== null || undefined}
          data-snap={pop?.snap || undefined}
          data-below={pop?.below || undefined}
          style={pop ? { left: pop.left, top: pop.top } : undefined}
          role="group"
          aria-label="Review suggestion"
          aria-hidden={active === null || undefined}
          onMouseEnter={() => active !== null && enter(active)}
          onMouseLeave={leave}
          onMouseDown={(e) => e.preventDefault()}
        >
          <button
            type="button"
            tabIndex={-1}
            className="ui-dfc__pbtn ui-dfc__pbtn--primary"
            aria-label="Accept suggestion"
            onClick={() => active !== null && decide([active], "accepted", focused === active)}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.75 8.4 6.6 11.1 12.25 5" />
            </svg>
            Accept
            <kbd>Y</kbd>
          </button>
          <button
            type="button"
            tabIndex={-1}
            className="ui-dfc__pbtn"
            aria-label="Reject suggestion"
            onClick={() => active !== null && decide([active], "rejected", focused === active)}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" />
            </svg>
            Reject
            <kbd>N</kbd>
          </button>
        </div>
      </div>
      <span className="ui-dfc__sr" role="status" aria-live="polite">
        {announce}
      </span>
    </div>
  );
}

const CSS = `.ui-dfc{--ui-dfc-card: #ffffff;--ui-dfc-ink: rgba(0, 0, 0, 0.88);--ui-dfc-strong: #000000;--ui-dfc-text: rgba(0, 0, 0, 0.61);--ui-dfc-muted: rgba(0, 0, 0, 0.45);--ui-dfc-faint: rgba(0, 0, 0, 0.27);--ui-dfc-icon: rgba(0, 0, 0, 0.447);--ui-dfc-line: rgba(0, 0, 0, 0.06);--ui-dfc-fill: rgba(0, 0, 0, 0.06);--ui-dfc-wash: rgba(0, 0, 0, 0.03);--ui-dfc-accent: rgba(0, 96, 226, 0.765);--ui-dfc-add: rgba(26, 154, 82, 0.1);--ui-dfc-add-strong: rgba(26, 154, 82, 0.16);--ui-dfc-del: rgba(229, 72, 77, 0.08);--ui-dfc-del-strong: rgba(229, 72, 77, 0.14);--ui-dfc-del-ink: rgba(0, 0, 0, 0.45);--ui-dfc-strike: rgba(229, 72, 77, 0.6);--ui-dfc-ok: #1a9a52;--ui-dfc-primary: rgba(0, 0, 0, 0.88);--ui-dfc-primary-ink: #fcfcfc;--ui-dfc-primary-kbd: rgba(255, 255, 255, 0.16);--ui-dfc-primary-kbd-ink: rgba(255, 255, 255, 0.66);--ui-dfc-secondary-hover: #fafafa;--ui-dfc-shadow: 0 0 0 0.5px rgba(0, 0, 0, 0.06), 0 1px 1px -1px rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-dfc-shadow-pop: 0 0 0 0.5px rgba(0, 0, 0, 0.08), 0 12px 28px -10px rgba(0, 0, 0, 0.16), 0 1px 2px 0 rgba(0, 0, 0, 0.05);--ui-dfc-focus: rgba(0, 96, 226, 0.35);--ui-dfc-ease: cubic-bezier(0.22, 1, 0.36, 1);position: relative;box-sizing: border-box;display: grid;width: 100%;min-width: 0;color: var(--ui-dfc-ink);font-family: "Inter", "InterVariable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;font-size: 13px;line-height: 20px;font-weight: 400;-webkit-font-smoothing: antialiased;text-align: left}.ui-dfc *, .ui-dfc *::before, .ui-dfc *::after{box-sizing: border-box}:where(.ui-dfc) button{appearance: none;margin: 0;padding: 0;border: 0;background: none;font: inherit;color: inherit;cursor: pointer;-webkit-tap-highlight-color: transparent}:where(.ui-dfc) svg{display: block;flex: none}.ui-dfc__card{position: relative;min-width: 0;border-radius: 10px;background: var(--ui-dfc-card);box-shadow: var(--ui-dfc-shadow);container: ui-dfc-card / inline-size}.ui-dfc__label{display: flex;align-items: center;gap: 6px;min-width: 0;margin: 0 0 8px;color: var(--ui-dfc-text);font-size: 12px;line-height: 16px}.ui-dfc__label span{overflow: hidden;text-overflow: ellipsis;white-space: nowrap}.ui-dfc__label svg{width: 16px;height: 16px;fill: var(--ui-dfc-accent)}.ui-dfc__body{padding: 16px 16px 18px}.ui-dfc__text{margin: 0;color: var(--ui-dfc-ink);font-size: 13px;line-height: 22px;text-align: start;white-space: pre-line;overflow-wrap: anywhere}.ui-dfc__chg{border-radius: 4px;cursor: pointer;scroll-margin: 64px 0 72px}.ui-dfc__chg:not([data-state="pending"]){cursor: auto}.ui-dfc__chg:focus{outline: none}.ui-dfc__chg:focus-visible{outline: 2px solid var(--ui-dfc-focus);outline-offset: 1px}.ui-dfc__del, .ui-dfc__ins{padding: 1px 2px;border-radius: 4px;-webkit-box-decoration-break: clone;box-decoration-break: clone;font-size: 1em;transition: background-color 360ms ease, color 360ms ease, text-decoration-color 300ms ease, font-size 460ms var(--ui-dfc-ease), padding 460ms var(--ui-dfc-ease), margin 460ms var(--ui-dfc-ease), opacity 300ms ease}.ui-dfc__del{background: var(--ui-dfc-del);color: var(--ui-dfc-del-ink);text-decoration: line-through;text-decoration-color: var(--ui-dfc-strike);text-decoration-thickness: 1px}.ui-dfc__ins{background: var(--ui-dfc-add);color: var(--ui-dfc-ink);text-decoration: none}.ui-dfc__del + .ui-dfc__ins{margin-left: 3px}.ui-dfc__chg[data-active] .ui-dfc__del{background: var(--ui-dfc-del-strong)}.ui-dfc__chg[data-active] .ui-dfc__ins{background: var(--ui-dfc-add-strong)}.ui-dfc__chg[data-state="accepted"] .ui-dfc__del, .ui-dfc__chg[data-state="rejected"] .ui-dfc__ins{font-size: 0;padding: 0;margin: 0;opacity: 0}.ui-dfc__chg[data-state="accepted"] .ui-dfc__ins, .ui-dfc__chg[data-state="rejected"] .ui-dfc__del{padding: 0;margin: 0;background: transparent;color: inherit;text-decoration-color: transparent}.ui-dfc__foot{display: grid;align-items: center;min-height: 44px;padding: 8px 8px 8px 16px;border-top: 0.5px solid var(--ui-dfc-line)}.ui-dfc__bar{display: grid}.ui-dfc__layer{grid-area: 1 / 1;display: flex;flex-wrap: wrap;align-items: center;justify-content: space-between;gap: 8px;min-width: 0;opacity: 0;visibility: hidden;transform: translateY(4px);filter: blur(2px);transition: opacity 260ms ease, transform 420ms var(--ui-dfc-ease), filter 260ms ease, visibility 0s 420ms}.ui-dfc__layer[data-show]{opacity: 1;visibility: visible;transform: none;filter: none;transition: opacity 320ms ease 80ms, transform 460ms var(--ui-dfc-ease) 80ms, filter 320ms ease 80ms, visibility 0s}@container ui-dfc-card (max-width: 400px){.ui-dfc__word{position: absolute;width: 1px;height: 1px;overflow: hidden;clip: rect(0 0 0 0);white-space: nowrap}}.ui-dfc__count{display: inline-flex;align-items: center;gap: 8px;color: var(--ui-dfc-text);font-size: 13px;line-height: 20px;white-space: nowrap}.ui-dfc__count--done{gap: 6px;color: var(--ui-dfc-ink);font-weight: 500}.ui-dfc__num{display: inline-grid;place-items: center;min-width: 20px;height: 20px;padding: 0 6px;border-radius: 5px;background: var(--ui-dfc-fill);color: var(--ui-dfc-ink);font-size: 12px;font-weight: 500;font-variant-numeric: tabular-nums}.ui-dfc__ok{width: 16px;height: 16px;fill: none;stroke: var(--ui-dfc-ok);stroke-width: 1.5;stroke-linecap: round;stroke-linejoin: round;stroke-dasharray: 1;stroke-dashoffset: 1}.ui-dfc[data-done] .ui-dfc__ok{animation: ui-dfc-draw 420ms var(--ui-dfc-ease) 220ms forwards}.ui-dfc__actions{display: inline-flex;align-items: center;gap: 8px;margin-left: auto}.ui-dfc__nav{display: inline-flex;gap: 2px}.ui-dfc__btn, .ui-dfc__icon{display: inline-flex;align-items: center;justify-content: center;gap: 6px;height: 28px;border-radius: 6px;font-size: 13px;font-weight: 500;line-height: 20px;white-space: nowrap;transition: background-color 160ms ease, color 160ms ease, opacity 160ms ease, transform 160ms var(--ui-dfc-ease)}.ui-dfc__btn{padding: 0 10px;background: var(--ui-dfc-card);box-shadow: var(--ui-dfc-shadow);color: var(--ui-dfc-strong)}.ui-dfc__btn:has(svg){padding: 0 10px 0 8px}.ui-dfc__icon{width: 28px;color: var(--ui-dfc-icon)}.ui-dfc__btn svg, .ui-dfc__icon svg, .ui-dfc__pbtn svg{width: 16px;height: 16px;fill: none;stroke: currentColor;stroke-width: 1.1;stroke-linecap: round;stroke-linejoin: round}.ui-dfc__btn svg{color: var(--ui-dfc-icon)}.ui-dfc__btn:hover:not(:disabled){background: var(--ui-dfc-secondary-hover)}.ui-dfc__icon:hover:not(:disabled){background: var(--ui-dfc-wash);color: var(--ui-dfc-ink)}.ui-dfc__btn--primary{background: var(--ui-dfc-primary);color: var(--ui-dfc-primary-ink);box-shadow: none}.ui-dfc__btn--primary:hover:not(:disabled){background: var(--ui-dfc-primary);opacity: 0.9}.ui-dfc__btn:active:not(:disabled), .ui-dfc__icon:active:not(:disabled){transform: scale(0.97)}.ui-dfc__btn:disabled, .ui-dfc__icon:disabled{opacity: 0.4;cursor: default}.ui-dfc__btn:focus-visible, .ui-dfc__icon:focus-visible{outline: 2px solid var(--ui-dfc-focus);outline-offset: 1px}.ui-dfc__pop{position: absolute;top: 0;left: 0;z-index: 2;display: flex;align-items: center;gap: 4px;padding: 4px;border-radius: 10px;background: var(--ui-dfc-card);box-shadow: var(--ui-dfc-shadow-pop);opacity: 0;visibility: hidden;transform: translateY(4px) scale(0.96);transform-origin: 50% 100%;pointer-events: none;transition: opacity 160ms ease, transform 240ms var(--ui-dfc-ease), left 90ms ease-out, top 90ms ease-out, visibility 0s 240ms}.ui-dfc__pop[data-open]{opacity: 1;visibility: visible;transform: none;pointer-events: auto;transition: opacity 160ms ease, transform 280ms var(--ui-dfc-ease), left 90ms ease-out, top 90ms ease-out, visibility 0s}.ui-dfc__pop[data-below]{transform-origin: 50% 0}.ui-dfc__pop[data-below]:not([data-open]){transform: translateY(-4px) scale(0.96)}.ui-dfc__pop[data-snap]{transition-property: opacity, transform, visibility}.ui-dfc__pbtn{display: inline-flex;align-items: center;gap: 6px;height: 28px;padding: 0 6px 0 8px;border-radius: 6px;background: var(--ui-dfc-card);box-shadow: var(--ui-dfc-shadow);color: var(--ui-dfc-strong);font-size: 13px;font-weight: 500;line-height: 20px;white-space: nowrap;transition: background-color 140ms ease, opacity 140ms ease}.ui-dfc__pbtn svg{color: var(--ui-dfc-icon)}.ui-dfc__pbtn:hover{background: var(--ui-dfc-secondary-hover)}.ui-dfc__pbtn--primary{background: var(--ui-dfc-primary);box-shadow: none;color: var(--ui-dfc-primary-ink)}.ui-dfc__pbtn--primary svg{color: currentColor}.ui-dfc__pbtn--primary:hover{background: var(--ui-dfc-primary);opacity: 0.9}.ui-dfc__pbtn kbd{display: inline-grid;place-items: center;min-width: 16px;height: 16px;padding: 0 4px;border-radius: 4px;background: var(--ui-dfc-fill);color: var(--ui-dfc-muted);font: inherit;font-size: 10px;font-weight: 500;line-height: 16px}.ui-dfc__pbtn--primary kbd{background: var(--ui-dfc-primary-kbd);color: var(--ui-dfc-primary-kbd-ink)}.ui-dfc__sr{position: absolute;width: 1px;height: 1px;margin: -1px;padding: 0;overflow: hidden;clip: rect(0 0 0 0);white-space: nowrap;border: 0}@keyframes ui-dfc-draw{to{stroke-dashoffset: 0}}@container ui-dfc-card (max-width: 360px){.ui-dfc__nav{display: none}.ui-dfc__body{padding: 14px 14px 16px}.ui-dfc__foot{padding-left: 14px}}@media (hover: none) and (pointer: coarse){.ui-dfc__pbtn kbd{display: none}.ui-dfc__pbtn{height: 34px;padding: 0 12px 0 10px}.ui-dfc__btn{height: 34px}.ui-dfc__icon{width: 34px;height: 34px}.ui-dfc__foot{min-height: 52px}}@media (prefers-reduced-motion: reduce){.ui-dfc *, .ui-dfc *::before, .ui-dfc *::after{animation-duration: 1ms !important;animation-delay: 0ms !important;transition-duration: 1ms !important;transition-delay: 0ms !important}.ui-dfc__layer{filter: none;transform: none}}:where([data-reduce="1"]) .ui-dfc *, :where([data-reduce="1"]) .ui-dfc *::before, :where([data-reduce="1"]) .ui-dfc *::after{animation-duration: 1ms !important;animation-delay: 0ms !important;transition-duration: 1ms !important;transition-delay: 0ms !important}:where([data-reduce="1"]) .ui-dfc__layer{filter: none;transform: none}:where(.dark, [data-theme="dark"]) .ui-dfc{--ui-dfc-card: #1c1c1e;--ui-dfc-ink: rgba(255, 255, 255, 0.9);--ui-dfc-strong: #ffffff;--ui-dfc-text: rgba(255, 255, 255, 0.62);--ui-dfc-muted: rgba(255, 255, 255, 0.46);--ui-dfc-faint: rgba(255, 255, 255, 0.3);--ui-dfc-icon: rgba(255, 255, 255, 0.5);--ui-dfc-line: rgba(255, 255, 255, 0.08);--ui-dfc-fill: rgba(255, 255, 255, 0.08);--ui-dfc-wash: rgba(255, 255, 255, 0.04);--ui-dfc-accent: #4d8dff;--ui-dfc-add: rgba(62, 194, 122, 0.14);--ui-dfc-add-strong: rgba(62, 194, 122, 0.22);--ui-dfc-del: rgba(240, 90, 90, 0.14);--ui-dfc-del-strong: rgba(240, 90, 90, 0.22);--ui-dfc-del-ink: rgba(255, 255, 255, 0.46);--ui-dfc-strike: rgba(255, 120, 120, 0.7);--ui-dfc-ok: #3ec27a;--ui-dfc-primary: rgba(255, 255, 255, 0.9);--ui-dfc-primary-ink: #1c1c1e;--ui-dfc-primary-kbd: rgba(0, 0, 0, 0.08);--ui-dfc-primary-kbd-ink: rgba(28, 28, 30, 0.6);--ui-dfc-secondary-hover: #232326;--ui-dfc-shadow: 0 0 0 0.5px rgba(255, 255, 255, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.4);--ui-dfc-shadow-pop: 0 0 0 0.5px rgba(255, 255, 255, 0.12), 0 12px 28px -10px rgba(0, 0, 0, 0.6);--ui-dfc-focus: rgba(77, 141, 255, 0.5)}:where(.dark, [data-theme="dark"]) .ui-dfc__pop{--ui-dfc-card: #232326;--ui-dfc-secondary-hover: #2a2a2d}`;

// The demo's own wrapper styles (from its stylesheet; the gallery stage rules are left out).
const DEMO_CSS = `.df-demo{grid-template-columns:minmax(0,520px);place-content:center;width:100%;font-family:Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;display:grid}:where(.dark,[data-theme=dark]) .df-demo{--lightningcss-light: ;--lightningcss-dark:initial;color-scheme:dark}`;

const ORIGINAL = "Hi everyone, we are very excited to announce that the new dashboard is now available for all users. It loads a lot faster than before, and you can now export any report to CSV with just a single click. Let us know what you think!";
const SUGGESTED = "Hi everyone, the new dashboard is now live for all users. It loads twice as fast, and you can now export any report to CSV in one click. Let us know what you think!";
const SCRIPT = ["accept", "reject", "accept", "accept"];
const LOOK_MS = 1200; // highlight, then decide
const GAP_MS = 450;
const HOLD_MS = 2800; // the finished text stays before it resets

function DemoBody() {
  const diffRef = useRef<InlineDiffHandle>(null);
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    if (!auto) return;
    const timers: number[] = [];
    let t = 900;
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    const play = () => {
      SCRIPT.forEach((action, i) => {
        at(t, () => diffRef.current?.highlight(i));
        t += LOOK_MS;
        at(t, () => (action === "accept" ? diffRef.current?.accept(i) : diffRef.current?.reject(i)));
        t += GAP_MS;
      });
      t += HOLD_MS;
      at(t, () => diffRef.current?.reset());
      t += 900;
      at(t, () => {
        t = 0;
        timers.length = 0;
        play();
      });
    };
    play();
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [auto]);
  // Any interaction hands the card to the viewer.
  const stop = () => {
    auto && (setAuto(false), diffRef.current?.highlight(null));
  };
  return (
    <div
      className="df-demo"
      onPointerDown={stop}
      onKeyDown={stop}
      onFocus={stop}
      onPointerOver={(e) => {
        (e.target as Element).closest?.(".ui-dfc__chg, .ui-dfc__pop, button") && stop();
      }}
    >
      <style href="ui-inline-diff-clean-demo" precedence="default">
        {DEMO_CSS}
      </style>
      <InlineDiff ref={diffRef} label={"Suggested by AI · Make it shorter"} original={ORIGINAL} suggested={SUGGESTED} />
    </div>
  );
}

// affectUI's item-page stage rules for this demo; the preview's <html> carries class "stage" there too.
const STAGE_CSS_SITE = `.stage .df-demo{align-self:start;margin-top:96px}@media (width<=760px){.stage .df-demo{margin-top:70px}}.stage .df-demo .ui-dfc{zoom:1.15}`;

export function Demo() {
  return (
    <>
      <style href="t1-stage-inline-diff" precedence="default">{STAGE_CSS_SITE}</style>
      <DemoBody />
    </>
  );
}
