import { useLayoutEffect, useRef } from 'react';

type GridLine = { key: string; x: number };

export default function SavedDiagramGrid({ ticks, lead, closing, top, bottom, bounds, height }: {
  ticks: GridLine[];
  lead: number;
  closing: GridLine | false | undefined;
  top: number;
  bottom: number;
  bounds?: number[];
  height: number;
}) {
  const layer = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const chart = layer.current?.ownerSVGElement;
    if (!chart || !layer.current) return;
    const shapes = Array.from(layer.current.querySelectorAll<SVGElement>('[data-grid-x]'));
    let frame = 0;
    const align = () => {
      const matrix = chart.getScreenCTM();
      if (!matrix?.a) return;
      const ratio = window.devicePixelRatio || 1;
      const pixel = 1 / (ratio * matrix.a);
      const snap = (x: number) => (Math.round((matrix.e + matrix.a * x) * ratio) / ratio - matrix.e) / matrix.a;
      for (const shape of shapes) {
        const x = snap(Number(shape.dataset.gridX));
        if (shape.tagName === 'line') {
          shape.setAttribute('x1', String(x + pixel / 2));
          shape.setAttribute('x2', String(x + pixel / 2));
          shape.setAttribute('stroke-width', String(pixel));
        } else {
          shape.setAttribute('x', String(x));
          shape.setAttribute('width', String(pixel));
        }
      }
      if (closing) {
        chart.style.setProperty('--saved-month-end', snap(closing.x - lead) + 'px');
        chart.style.setProperty('--saved-month-pixel', pixel + 'px');
      }
    };
    const refresh = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(align); };
    align();
    const observer = new ResizeObserver(refresh);
    observer.observe(chart);
    window.addEventListener('resize', refresh);
    window.addEventListener('scroll', refresh, true);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', refresh);
      window.removeEventListener('scroll', refresh, true);
      chart.style.removeProperty('--saved-month-end');
      chart.style.removeProperty('--saved-month-pixel');
    };
  }, [ticks, lead, closing, bounds]);

  return <g ref={layer} aria-hidden="true" pointerEvents="none" shapeRendering="crispEdges">
    {ticks.map(tick => <rect key={tick.key} data-grid-x={tick.x - lead}
      data-testid={tick === closing ? 'saved-month-close' : 'saved-native-grid'}
      x={tick.x - lead} y={top} width={1} height={bottom - top} fill="var(--sdpm-diagram-grid)" />)}
    {bounds?.map((x, index) => <line key={index} data-grid-x={x} data-testid="saved-panel-bound"
      x1={x + 0.5} x2={x + 0.5} y1={0} y2={height} stroke="var(--sdpm-diagram-bound)" strokeDasharray="5 4" />)}
  </g>;
}
