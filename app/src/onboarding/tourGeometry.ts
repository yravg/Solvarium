import { useLayoutEffect, useState } from 'react';
import type { RefObject } from 'react';

type Box = { left: number; top: number; width: number; height: number };
type Size = Pick<Box, 'width' | 'height'>;

export function tourCardPosition(target: Box | null, card: Size, viewport: Size) {
  const margin = 12;
  const right = viewport.width - card.width - margin;
  const bottom = viewport.height - card.height - margin;
  if (!target) return { left: Math.max(margin, right), top: Math.max(margin, bottom) };

  const left = Math.max(margin, Math.min(target.left, right));
  const top = Math.max(margin, Math.min(target.top, bottom));
  const after = target.left + target.width + margin;
  const before = target.left - card.width - margin;
  const below = target.top + target.height + margin;
  const above = target.top - card.height - margin;
  if (after <= right) return { left: after, top };
  if (before >= margin) return { left: before, top };
  if (below <= bottom) return { left, top: below };
  if (above >= margin) return { left, top: above };
  return { left, top: target.top > viewport.height - target.top - target.height ? margin : Math.max(margin, bottom) };
}

export function tourTarget(selector: string) {
  if (!selector) return null;
  for (const part of selector.split(',')) {
    for (const element of document.querySelectorAll(part.trim())) {
      if (!element.checkVisibility({ visibilityProperty: true })) continue;
      const rect = element.getBoundingClientRect();
      const left = Math.max(0, rect.left);
      const top = Math.max(0, rect.top);
      const right = Math.min(innerWidth, rect.right);
      const bottom = Math.min(innerHeight, rect.bottom);
      if (right <= left || bottom <= top) continue;
      const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      if (hit && (element.contains(hit) || hit.closest('.po-tour-card, .wn-tour-card, .ll-card'))) return element;
    }
  }
  return null;
}

export function tourTargetBox(element: Element | null): Box | null {
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  const left = Math.max(4, rect.left - 4);
  const top = Math.max(4, rect.top - 4);
  return {
    left,
    top,
    width: Math.max(0, Math.min(innerWidth - 4, rect.right + 4) - left),
    height: Math.max(0, Math.min(innerHeight - 4, rect.bottom + 4) - top),
  };
}

export function useTourCardPosition(ref: RefObject<HTMLElement | null>, active: boolean, target: Box | null) {
  const [size, setSize] = useState<Size | null>(null);
  const [viewport, setViewport] = useState<Size>({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const card = ref.current;
    if (!active || !card) return;
    const measure = () => {
      const { offsetWidth: width, offsetHeight: height } = card;
      setSize({ width, height });
      setViewport({ width: innerWidth, height: innerHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [active, ref]);
  return size ? tourCardPosition(target, size, viewport) : { left: 12, top: 12 };
}
