import { useEffect, useState } from 'react';
import './task-split.css';
import { getActivitySegments, type ActivitySplitLike } from './taskSplit.ts';
import {
  getHighlightedFloatPath,
  subscribeHighlightedFloatPath,
  type FloatPathHighlightState,
} from '../analysis/floatPathsEngine.ts';

export interface GanttSplitOverlayProps {
  activities: readonly ActivitySplitLike[] | undefined | null;
  rev?: number | string;
}

export default function GanttSplitOverlay({ activities, rev }: GanttSplitOverlayProps): null {
  const [highlight, setHighlight] = useState<FloatPathHighlightState>(() => getHighlightedFloatPath());

  useEffect(() => {
    return subscribeHighlightedFloatPath(() => {
      setHighlight(getHighlightedFloatPath());
    });
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const byId = new Map<string, ActivitySplitLike>();
    for (const a of activities || []) byId.set(a.id, a);
    const hlSet = new Set(highlight.activityIds);

    const paint = () => {
      const bars = document.querySelectorAll<HTMLElement>('[data-testid^="gt-bar-"]');
      bars.forEach((bar) => {
        const aid = bar.getAttribute('data-bar');
        if (!aid) return;
        const act = byId.get(aid);

        if (highlight.pathNo !== null && hlSet.has(aid)) {
          bar.setAttribute('data-float-path', String(highlight.pathNo));
        } else {
          bar.removeAttribute('data-float-path');
        }

        bar.querySelectorAll('.gt-split-gap-el').forEach((n) => n.remove());
        if (!act || !Array.isArray(act.segments) || act.segments.length < 2) {
          bar.removeAttribute('data-split-segments');
          return;
        }
        const summary = getActivitySegments(act);
        if (!summary.isSplit || summary.spanFinish <= summary.spanStart) {
          bar.removeAttribute('data-split-segments');
          return;
        }
        const totalSpan = summary.spanFinish - summary.spanStart;
        bar.setAttribute('data-split-segments', String(summary.segments.length));
        for (const gap of summary.gaps) {
          const leftPct = ((gap.from - summary.spanStart) / totalSpan) * 100;
          const widthPct = ((gap.to - gap.from) / totalSpan) * 100;
          const el = document.createElement('span');
          el.className = 'gt-split-gap-el';
          el.setAttribute('data-testid', `gt-split-gap-${aid}-${gap.index}`);
          el.setAttribute('title', `Split gap: Day ${gap.from} -> ${gap.to} (${gap.widthDays}d)`);
          el.style.left = `${leftPct.toFixed(2)}%`;
          el.style.width = `${Math.max(4, widthPct).toFixed(2)}%`;
          bar.appendChild(el);
        }
      });
    };

    paint();
    const scrollHost = document.querySelector('[data-testid="gantt-scroll"]');
    if (!scrollHost || typeof MutationObserver === 'undefined') return undefined;
    const observer = new MutationObserver((mutations) => {
      const changed = mutations.flatMap((m) => [...Array.from(m.addedNodes), ...Array.from(m.removedNodes)]);
      if (changed.some((node) => !(node instanceof HTMLElement && node.classList.contains('gt-split-gap-el')))) paint();
    });
    observer.observe(scrollHost, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [activities, rev, highlight]);

  return null;
}
