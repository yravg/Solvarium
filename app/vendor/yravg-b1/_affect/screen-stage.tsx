// The site's screen stage: a 1440 x 900 canvas scaled down to the width it gets.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const CANVAS_WIDTH = 1440;
const CANVAS_HEIGHT = 900;
const STAGE_CSS = `.screen-stage{border-radius:inherit;width:100%;position:relative;overflow:hidden}.screen-stage__canvas{transform-origin:0 0;position:absolute;top:0;left:0}.screen-stage__canvas>*{height:100%}`;

export function ScreenStage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setScale(el.clientWidth / CANVAS_WIDTH);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="screen-stage" style={{ aspectRatio: `${CANVAS_WIDTH} / ${CANVAS_HEIGHT}` }}>
      <style href="affect-screen-stage" precedence="default">{STAGE_CSS}</style>
      {scale > 0 && (
        <div className="screen-stage__canvas" style={{ width: CANVAS_WIDTH, height: CANVAS_HEIGHT, transform: `scale(${scale})` }}>
          {children}
        </div>
      )}
    </div>
  );
}
