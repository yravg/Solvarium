import React, { useId } from 'react';
import { tr } from '../i18n/index.ts';
import './inspect.css';

export interface InspectionRow {
  name: string;
  text: string;
  color: string;
  y?: number | null;
  x?: number | null;
}

export interface InspectionPoint {
  label: string;
  rows: InspectionRow[];
}

export interface InspectionProps {
  form?: string;
  summary?: string;
  children?: React.ReactNode;
  axis?: React.ReactNode;
  w: number;
  h: number;
  cw?: number;
  L: number;
  T: number;
  B: number;
  pw: number;
  n: number;
  title: string;
  inspect: (k: number) => InspectionPoint;
  activate: (k: number, e: any) => void;
}

export default function Inspection({ form, summary, children, axis, w, h, cw = 0, L, T, B, pw, n, title, inspect, activate }: InspectionProps) {
  const [index, setIndex] = React.useState<number | null>(null), tipId = useId(), tip = React.useRef<HTMLDivElement | null>(null), target = React.useRef<SVGGElement | null>(null);
  const k = index == null || !n ? null : Math.min(index, n - 1), active = k != null;
  const cx = L + ((k ?? 0) + 0.5) * pw, point = active ? inspect(k) : null;
  React.useLayoutEffect(() => {
    const box = tip.current;
    if (box) box.toggleAttribute('data-scroll', box.scrollHeight > box.clientHeight);
  });
  React.useEffect(() => {
    if (!active) return undefined;
    const dismiss = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (e.target instanceof Node && target.current?.contains(e.target)) { e.preventDefault(); e.stopPropagation(); }
      setIndex(null);
    };
    const el = target.current;
    const wheel = (e: WheelEvent) => {
      const box = tip.current;
      if (!box || box.scrollHeight <= box.clientHeight || e.ctrlKey || !e.deltaY) return;
      const before = box.scrollTop;
      box.scrollTop += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.clientHeight : 1);
      if (box.scrollTop !== before) e.preventDefault();
    };
    el?.addEventListener('wheel', wheel, { passive: false });
    document.addEventListener('keydown', dismiss, true);
    return () => { document.removeEventListener('keydown', dismiss, true); el?.removeEventListener('wheel', wheel); };
  }, [active]);
  const clamp = (i: number) => Math.max(0, Math.min(n - 1, i));
  const at = (e: any) => {
    const r = e.currentTarget.getBoundingClientRect();
    return clamp(Math.floor(((e.clientX ?? 0) - r.left) * n / r.width));
  };
  const track = (e: any) => {
    const next = at(e);
    if (next !== k) setIndex(next);
  };
  const key = (e: React.KeyboardEvent<SVGGElement>) => {
    const delta = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key];
    if (delta) setIndex(clamp((k ?? -1) + delta));
    else if (e.key === 'Home' || e.key === 'End') setIndex(e.key === 'Home' ? 0 : n - 1);
    else if (active && (e.key === 'Enter' || e.key === ' ')) activate(k, e);
    else if (active && tip.current && (e.key === 'PageDown' || e.key === 'PageUp')) tip.current.scrollTop += (e.key === 'PageDown' ? 1 : -1) * tip.current.clientHeight * 0.8;
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  const svg = (
    <svg data-form={form} className={form ? 'dshb-ch dfs' : 'dshb-ch'} width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="group" aria-label={summary || title}>
      {children}
      {active && point ? <g className="dshb-guide" aria-hidden="true">
        <line className="hv" x1={cx} x2={cx} y1={T} y2={h - B} />
        {point.rows.map((r, i) => r.y != null ? <circle key={i} cx={r.x ?? cx} cy={r.y} style={{ fill: r.color }} /> : null)}
      </g> : null}
      <g ref={target} className="dshb-hit" tabIndex={0} role="group" aria-label={tr('ws.wc.dff_keys', { t: title })} aria-describedby={active ? tipId : undefined}
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home End Enter Shift+Enter Space Escape PageDown PageUp"
        onKeyDown={key} onFocus={() => setIndex(i => i ?? 0)} onBlur={() => setIndex(null)}>
        <rect x={L} y={T} width={Math.max(0, pw * n)} height={Math.max(0, h - T - B)} fill="transparent" onPointerEnter={track} onPointerMove={track}
          onPointerDown={track} onPointerLeave={(e: any) => { if (!tip.current?.contains(e.relatedTarget instanceof Node ? e.relatedTarget : null)) setIndex(null); }} onPointerCancel={() => setIndex(null)} onClick={e => activate(at(e), e)} />
      </g>
    </svg>);
  return <>
    {axis ? <div className="dshb-yrow">{axis}{svg}</div> : svg}
    <div className="dshb-inspection" aria-live="polite" aria-atomic="true">
      {active && point ? <div className="dshb-tip" id={tipId} ref={tip} role="tooltip" onPointerLeave={e => { if (!(e.relatedTarget instanceof Node && target.current?.contains(e.relatedTarget))) setIndex(null); }} style={{ '--anchor': (cw + cx) + 'px', '--offset': T + 'px' } as React.CSSProperties} data-side={cw + cx > (cw + w) / 2 ? 'left' : 'right'}>
        <b>{point.label}</b>
        {point.rows.map((r, i) => <span key={i}><i aria-hidden="true" style={{ background: r.color }} /><strong>{r.name}</strong> <em>{r.text}</em></span>)}
      </div> : null}
    </div>
  </>;
}
