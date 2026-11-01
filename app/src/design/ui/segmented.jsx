// Segmented and Tabs on the real B1 SegmentedControl, which brings the sliding pill, the underline glide and scrolling with soft edges. Props and test ids: index.jsx.
// A file of its own because the piece costs 5 KB gzip that the first paint does not need (segmented.lazy.js).
import React, { useLayoutEffect, useRef } from 'react';
import { SegmentedControl } from '../../../vendor/yravg-b1/_affect/segmented-control.tsx';

// Next enabled item for an arrow, Home or End key; null when the key does nothing.
export function nextItem(key, items, value, rtl) {
  const on = items.filter(i => !i.disabled), n = on.length, at = on.findIndex(i => i.value === value);
  const step = { ArrowRight: rtl ? -1 : 1, ArrowDown: 1, ArrowLeft: rtl ? 1 : -1, ArrowUp: -1 }[key];
  if (!n) return null;
  if (key === 'Home') return on[0];
  if (key === 'End') return on[n - 1];
  return step ? on[(at + step + n) % n] : null;
}

// The piece takes no test ids or titles on its options: they go on the DOM after every render, the ProjectsHome.jsx way.
export function tagOptions(wrap, items, testid) {
  const root = wrap.querySelector('.ui-seg');
  if (testid) root.setAttribute('data-testid', testid);
  root.querySelectorAll('.ui-seg__opt').forEach((b, i) => {
    for (const [k, v] of [['data-testid', items[i]?.testid], ['title', items[i]?.title]]) (v == null ? b.removeAttribute(k) : b.setAttribute(k, v));
  });
}

// The piece's arrows do not read the writing direction; ours must keep doing so.
const rtlArrows = (items, value, onChange) => (e) => {
  if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || getComputedStyle(e.currentTarget).direction !== 'rtl') return;
  const next = nextItem(e.key, items, value, true);
  if (!next) return;
  e.preventDefault();
  e.stopPropagation();
  onChange(next.value);
};

function useTags(items, testid) {
  const ref = useRef(null);
  useLayoutEffect(() => tagOptions(ref.current, items, testid));
  return ref;
}

export function SegmentedNav({ label, items, value, onChange, disabled, testid }) {
  const ref = useTags(items, testid);
  return (
    <div ref={ref} style={{ display: 'contents' }} onKeyDownCapture={rtlArrows(items, value, onChange)}>
      <SegmentedControl className="seg" aria-label={label} options={items} value={value ?? null} onChange={onChange} disabled={disabled} />
    </div>
  );
}

export function TabsNav({ label, items, value, onChange, testid }) {
  const ref = useTags(items);
  return (
    <div ref={ref} className="ui-tabs" data-testid={testid} onKeyDownCapture={rtlArrows(items, value, onChange)}>
      <SegmentedControl kind="tabs" variant="underline" aria-label={label} options={items} value={value ?? null} onChange={onChange} />
    </div>
  );
}
