import React, { useEffect, useRef, useState } from 'react';
import { useSimpleKey } from '../../../workspace/shell/SimpleSwitch.jsx';
import { createEngine } from './gen/engine.js';
import './gen/simple-e.css';
import '../../../workspace/ws.css';
import './simple-e-app.css';
import { StatusBar } from '../../../workspace/ShellChrome.jsx';
import { writeXlsx, download, XLSX_MIME } from '../../../analysis/quality/xlsx.js';
import * as SM from '../../../workspace/logic/simpleMode.js';
import { tr, addStrings } from '../../../i18n/index.js';
import homeStrings from '../../../i18n/ws/home.json' with { type: 'json' };

addStrings(homeStrings);

const GanttTab = React.lazy(() => import('../../GanttTab.jsx'));
export const SAMPLE_KEY = 'solvarium.simple.sample.v1';

export interface SimpleSlotRect {
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SimpleRealHost {
  storeKey?: string;
  data: () => unknown;
  [k: string]: unknown;
}

export interface SimpleSampleApp {
  state: {
    tab?: string;
    gantt?: { view?: string; [k: string]: unknown };
    simple?: { sampleGen?: number; [k: string]: unknown };
    [k: string]: unknown;
  };
  simpleSet: (simple: boolean) => void;
  wsOpen?: (screen: string) => void;
  setState: (patch: Record<string, unknown> | ((s: SimpleSampleApp['state']) => Record<string, unknown> | null)) => void;
  simpleSampleReset: () => void;
  simpleSampleLeave: () => void;
  analysisCtx: (v: SimpleSampleView) => {
    an: { timecost?: { ganttCurve?: boolean } };
    setAn: (area: string, patch: Record<string, unknown>) => void;
  } | null;
  [k: string]: unknown;
}

export interface SimpleSampleView {
  ganttVisible?: boolean;
  kpiVisible?: boolean;
  [k: string]: unknown;
}

export interface BoardProps {
  app: SimpleSampleApp;
  onSlot: (slot: SimpleSlotRect | null) => void;
  startToast?: string;
  real?: SimpleRealHost | null;
  onApi?: ((api: unknown) => void) | null;
}

const sameSlot = (a: SimpleSlotRect | null, b: SimpleSlotRect | null): boolean =>
  (!a && !b) || (!!a && !!b && a.kind === b.kind && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.w - b.w) < 1 && Math.abs(a.h - b.h) < 1);

export function Board({ app, onSlot, startToast, real = null, onApi = null }: BoardProps) { // real: stage 2's project host (data, storeKey, chat and run actions); none = the canvas sample
  const ref = useRef<HTMLDivElement | null>(null);
  const cb = useRef<{ app: SimpleSampleApp; onSlot: (slot: SimpleSlotRect | null) => void; real: SimpleRealHost | null }>({ app, onSlot, real });
  cb.current = { app, onSlot, real };
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const a = () => cb.current.app;
    const measure = () => {
      const s = el.querySelector<HTMLElement>('.sme-xt');
      if (!s) return cb.current.onSlot(null);
      const r = s.getBoundingClientRect(), o = el.getBoundingClientRect();
      cb.current.onSlot({ kind: s.dataset.xt || '', x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height });
    };
    let eng: { api: { redraw: () => void }; destroy: () => void } | null = null;
    const host: Record<string, unknown> = {
      window: false,
      live: true,
      startToast,
      width: () => el.getBoundingClientRect().width || window.innerWidth,
      onMode: (m: string) => a().simpleSet(m === 'simple'),
      openFull: () => { a().simpleSet(false); if (a().wsOpen) a().wsOpen?.('F207'); },
      openScreen: (k: string) => {
        if (/^F\d+$/.test(k)) { a().simpleSet(false); if (a().wsOpen) a().wsOpen?.(k); return; }
        const f = SM.fullTarget(k);
        a().simpleSet(false);
        if (f.window) { if (a().wsOpen) a().wsOpen?.(f.window); } else a().setState(s => SM.appStateFor(k, s.gantt));
      },
      reset: () => { if (eng) eng.destroy(); try { localStorage.removeItem(SAMPLE_KEY); } catch (x) { void x; } a().simpleSampleReset(); },
      leave: () => a().simpleSampleLeave(),
      xlsx: (name: string, sheet: string, rows: unknown[][]) => download(name, writeXlsx([{ name: sheet, rows }]), XLSX_MIME),
      onDraw: () => measure(),
    };
    const r0 = cb.current.real;
    if (r0) {
      host.storeKey = r0.storeKey;
      host.data = () => cb.current.real?.data();
      for (const k of ['ask', 'note', 'run', 'runPause', 'runResume', 'runStop', 'apply', 'side', 'discard', 'undo', 'runClose', 'openSample', 'leave', 'rename']) {
        host[k] = (...x: unknown[]) => {
          const fn = cb.current.real?.[k];
          return typeof fn === 'function' ? fn(...x) : undefined;
        };
      }
      delete host.reset;
    }
    eng = createEngine(el, host) as { api: { redraw: () => void }; destroy: () => void };
    let last = el.getBoundingClientRect().width;
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      const w = el.getBoundingClientRect().width;
      if (Math.abs(w - last) > 1) { last = w; eng?.api.redraw(); } else measure();
    }) : null;
    if (ro) ro.observe(el);
    measure();
    const win = window as unknown as { __solvSimpleE?: unknown };
    win.__solvSimpleE = eng.api;
    if (onApi) onApi(eng.api);
    return () => {
      if (ro) ro.disconnect();
      eng?.destroy();
      if (win.__solvSimpleE === eng?.api) delete win.__solvSimpleE;
      if (onApi) onApi(null);
    };
  }, []);
  return <div ref={ref} className="sme" data-testid="simple-e" />;
}

export interface RealViewProps {
  app: SimpleSampleApp;
  v: SimpleSampleView;
  slot: SimpleSlotRect;
}

export function RealView({ app, v, slot }: RealViewProps) {
  useEffect(() => {
    app.setState(s => (s.tab === 'gantt' && s.gantt && s.gantt.view === 'act' ? null : { tab: 'gantt', gantt: { ...(s.gantt || {}), view: 'act' } }));
  }, [app]);
  const ctx = v.ganttVisible ? app.analysisCtx(v) : null;
  const curve = !!(ctx && (ctx.an.timecost || {}).ganttCurve), want = slot.kind === 'scurve';
  useEffect(() => { if (ctx && curve !== want) ctx.setAn('timecost', { ganttCurve: want }); }, [ctx, curve, want]);
  return (
    <div className="sme-real" data-testid={'simple-e-real-' + slot.kind} style={{ left: slot.x, top: slot.y, width: slot.w, height: slot.h }}>
      <React.Suspense fallback={null}>{ctx ? <GanttTab v={v} ctx={ctx} app={app} /> : null}</React.Suspense>
    </div>
  );
}

export interface SimpleSampleProps {
  app: SimpleSampleApp;
  v: SimpleSampleView;
}

export default function SimpleSample({ app, v }: SimpleSampleProps) {
  useSimpleKey(app);
  const [slot, setSlotRaw] = useState<SimpleSlotRect | null>(null);
  const setSlot = (s: SimpleSlotRect | null) => setSlotRaw(p => (sameSlot(p, s) ? p : s));
  const gen = (app.state.simple && app.state.simple.sampleGen) || 0;
  useEffect(() => { if (!v.kpiVisible) app.setState({ tab: 'gantt' }); }, [app, v.kpiVisible]);
  return (
    <div className="sme-shell" data-testid="simple-sample">
      <div className="sme-main">
        <Board key={gen} app={app} onSlot={setSlot} startToast={gen ? tr('ws.simple.sample_reset') : ''} />
        {slot ? <RealView app={app} v={v} slot={slot} /> : null}
      </div>
      <div className="sme-status"><StatusBar app={app} v={v} /></div>
    </div>
  );
}
