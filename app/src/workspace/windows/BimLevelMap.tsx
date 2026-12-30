// F187 right dock Level Map (IFC / BIM 3D stage B2, board BM17; matrix BIM-166): pick a building and a storey; the plan shows the
// storey's element footprints from above and the camera as a blue dot with a line to where it looks. Drag the dot (or use the arrow
// keys on the plan, Shift for bigger steps) to move the camera, also through walls; the 3D view follows. Clashes on the plan: B3.
import React, { useMemo, useState, useEffect, useRef } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MutableRefObject, PointerEvent as ReactPointerEvent } from 'react';
import { tr } from '../../i18n/index.js';
import { storeysOf } from '../../bim/panes.ts';

const W = 220;
const PAD = 8;

export interface BimPlanFootprint {
  id: string | number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export interface BimCamera {
  pos: [number, number, number];
  target: [number, number, number];
}

export interface BimView3dHandle {
  plan: (ids: number[] | null) => BimPlanFootprint[];
  cam: () => BimCamera | null;
  setCam: (pos: [number, number, number], target: [number, number, number]) => void;
}

interface StoreyNode {
  id: number;
  name: string;
  ids: number[];
}

interface BuildingNode {
  id: number | string;
  name: string;
  storeys: StoreyNode[];
}

export interface BimLevelMapProps {
  data: {
    spatial: unknown;
    index: unknown;
  };
  view3d: MutableRefObject<BimView3dHandle | null>;
  cam?: BimCamera | null;
}

const ARROW_DIRS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export default function BimLevelMap({ data, view3d, cam: camIn }: BimLevelMapProps) {
  const blds = useMemo(() => storeysOf(data.spatial, data.index) as BuildingNode[], [data]);
  const [bId, setBId] = useState<number | string | null>(() => (blds[0] ? blds[0].id : null));
  const b = blds.find((x) => x.id === bId) || blds[0];
  const [sId, setSId] = useState<number | null>(() => (b && b.storeys[0] ? b.storeys[0].id : null));
  const st = b ? b.storeys.find((x) => x.id === sId) || b.storeys[0] : null;
  const [prints, setPrints] = useState<{ all: BimPlanFootprint[]; here: BimPlanFootprint[] }>({ all: [], here: [] });
  useEffect(() => {
    const v = view3d.current;
    if (v) setPrints({ all: v.plan(null), here: st ? v.plan(st.ids) : [] });
  }, [view3d, st, data]);
  const svg = useRef<SVGSVGElement | null>(null);
  const dragging = useRef(false);
  const cam = camIn || (view3d.current ? view3d.current.cam() : null);
  if (!blds.length) return <p className="bim-note" data-testid="bim-lm-empty">{tr('ws.bim.lm_none')}</p>;
  const ext = prints.all.reduce<[number, number, number, number]>(
    (e: [number, number, number, number], p: BimPlanFootprint) => [Math.min(e[0], p.x0), Math.min(e[1], p.z0), Math.max(e[2], p.x1), Math.max(e[3], p.z1)],
    [Infinity, Infinity, -Infinity, -Infinity],
  );
  const ok = Number.isFinite(ext[0]);
  const sx = ok ? Math.max(ext[2] - ext[0], 1e-6) : 1;
  const sz = ok ? Math.max(ext[3] - ext[1], 1e-6) : 1;
  const k = (W - 2 * PAD) / Math.max(sx, sz);
  const H = Math.round(sz * k + 2 * PAD);
  const X = (x: number) => PAD + (x - ext[0]) * k;
  const Y = (z: number) => PAD + (z - ext[1]) * k;
  // a camera outside the model sits on the plan edge, hollow
  const cl = (v: number, max: number) => Math.min(max - 5, Math.max(5, v));
  const out = !!cam && ok && (X(cam.pos[0]) < 0 || X(cam.pos[0]) > W || Y(cam.pos[2]) < 0 || Y(cam.pos[2]) > H);
  const move = (x: number, z: number) => {
    if (!cam || !view3d.current) return;
    const dx = x - cam.pos[0];
    const dz = z - cam.pos[2];
    view3d.current.setCam([x, cam.pos[1], z], [cam.target[0] + dx, cam.target[1], cam.target[2] + dz]);
  };
  const at = (e: { clientX?: number; clientY?: number }): [number, number] => {
    const el = svg.current;
    if (!el) return [ext[0], ext[1]];
    const r = el.getBoundingClientRect();
    const f = W / r.width;
    return [ext[0] + (((e.clientX ?? 0) - r.left) * f - PAD) / k, ext[1] + (((e.clientY ?? 0) - r.top) * f - PAD) / k];
  };
  const key = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    const d = ARROW_DIRS[e.key];
    if (!d || !cam) return;
    e.preventDefault();
    const step = Math.max(sx, sz) * (e.shiftKey ? 0.05 : 0.01);
    move(cam.pos[0] + d[0] * step, cam.pos[2] + d[1] * step);
  };
  return (
    <div className="bim-props bim-lm" data-testid="bim-lm">
      <div className="bim-lm-pick">
        <select
          aria-label={tr('ws.bim.t_building')}
          value={b ? b.id : ''}
          onChange={(e) => {
            const n = blds.find((x) => String(x.id) === e.target.value);
            if (!n) return;
            setBId(n.id);
            setSId(n.storeys[0] ? n.storeys[0].id : null);
          }}
          data-testid="bim-lm-building"
        >
          {blds.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
        <select aria-label={tr('ws.bim.t_storey')} value={st ? st.id : ''} onChange={(e) => setSId(Number(e.target.value))} data-testid="bim-lm-storey">
          {(b ? b.storeys : []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </div>
      <svg
        ref={svg}
        className="bim-lm-svg"
        viewBox={'0 0 ' + W + ' ' + H}
        role="application"
        tabIndex={0}
        aria-label={tr('ws.bim.lm_label', { s: st ? st.name : '' })}
        data-testid="bim-lm-svg"
        onKeyDown={key}
        onPointerDown={(e) => {
          if (!cam) return;
          dragging.current = true;
          if (e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId);
          const [mx, mz] = at(e);
          move(mx, mz);
        }}
        onPointerMove={(e: ReactPointerEvent<SVGSVGElement>) => {
          if (dragging.current) {
            const [mx, mz] = at(e);
            move(mx, mz);
          }
        }}
        onPointerUp={() => { dragging.current = false; }}
      >
        <rect x="0" y="0" width={W} height={H} className="bim-lm-bg" />
        {prints.here.map((p) => (
          <rect key={p.id} x={X(p.x0)} y={Y(p.z0)} width={Math.max(1, (p.x1 - p.x0) * k)} height={Math.max(1, (p.z1 - p.z0) * k)} className="bim-lm-el" />
        ))}
        {cam && ok ? (
          <>
            <line x1={cl(X(cam.pos[0]), W)} y1={cl(Y(cam.pos[2]), H)} x2={cl(X(cam.target[0]), W)} y2={cl(Y(cam.target[2]), H)} className="bim-lm-look" />
            <circle cx={cl(X(cam.pos[0]), W)} cy={cl(Y(cam.pos[2]), H)} r="5" className={'bim-lm-dot' + (out ? ' out' : '')} data-testid="bim-lm-dot" data-out={out ? 'true' : 'false'}>
              <title>{tr(out ? 'ws.bim.lm_out' : 'ws.bim.lm_cam')}</title>
            </circle>
          </>
        ) : null}
      </svg>
      <p className="bim-note">{tr('ws.bim.lm_help')} {tr('ws.bim.stage', { c: tr('ws.bim.t_show_clashes'), s: 'B3', r: 'BIM-166' })}</p>
      <p className="bim-note" data-testid="bim-lm-count">{tr('ws.bim.lm_count', { n: st ? st.ids.length : 0 })}</p>
    </div>
  );
}
