// @ts-nocheck
// Small app pieces around the vendored Files A1 screen (vendor/yravg-a1).
import React, { useLayoutEffect, useRef } from 'react';
import { k } from '../../vendor/yravg-a1/screens/app-shell';
export { k };

// The vendored pieces take no data-testid: tag their DOM after render, so the source stays a plain copy.
export function Tagged({ tag, children }: any) {
  const ref = useRef(null);
  useLayoutEffect(() => tag(ref.current));
  return <div ref={ref} style={{ display: 'contents' }}>{children}</div>;
}
export const attrs = (el: any, a: any) => { if (el) for (const n in a) el.setAttribute(n, a[n]); };
export const stop = (fn: any) => (e: any) => { e.stopPropagation(); fn(); };
export const Btn = ({ primary, ghost, ...p }: any) => <button type="button" className={k('btn')} data-primary={primary || undefined} data-ghost={ghost || undefined} {...p} />;
