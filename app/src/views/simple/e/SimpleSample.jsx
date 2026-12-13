import React, { useEffect, useRef, useState } from 'react';
import { createEngine } from './gen/engine.js';
import './gen/simple-e.css';
import '../../../workspace/ws.css';
import './simple-e-app.css';
import { StatusBar } from '../../../workspace/ShellChrome.jsx';
import { writeXlsx, download, XLSX_MIME } from '../../../analysis/quality/xlsx.js';
import * as SM from '../../../workspace/logic/simpleMode.js';
import { tr, addStrings } from '../../../i18n/index.js';
import homeStrings from '../../../i18n/ws/home.js';

addStrings(homeStrings);

const GanttTab = React.lazy(() => import('../../GanttTab.jsx'));
export const SAMPLE_KEY = 'solvarium.simple.sample.v1';
const sameSlot = (a, b) => (!a && !b) || (!!a && !!b && a.kind === b.kind && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.w - b.w) < 1 && Math.abs(a.h - b.h) < 1);

function Board({ app, onSlot, startToast }) {
  const ref = useRef(null), cb = useRef({});
  cb.current = { app, onSlot };
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const a = () => cb.current.app;
    const measure = () => {
      const s = el.querySelector('.sme-xt');
      if (!s) return cb.current.onSlot(null);
      const r = s.getBoundingClientRect(), o = el.getBoundingClientRect();
      cb.current.onSlot({ kind: s.dataset.xt, x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height });
    };
    let eng = null;
    const host = {
      window: false,
      live: true,
      startToast,
      width: () => el.getBoundingClientRect().width || window.innerWidth,
      onMode: (m) => a().simpleSet(m === 'simple'),
      openFull: () => { a().simpleSet(false); if (a().wsOpen) a().wsOpen('F207'); },
      openScreen: (k) => { const f = SM.fullTarget(k); a().simpleSet(false); if (f.window) { if (a().wsOpen) a().wsOpen(f.window); } else a().setState(s => SM.appStateFor(k, s.gantt)); },
      reset: () => { if (eng) eng.destroy(); try { localStorage.removeItem(SAMPLE_KEY); } catch (x) { void x; } a().simpleSampleReset(); },
      leave: () => a().simpleSampleLeave(),
      xlsx: (name, sheet, rows) => download(name, writeXlsx([{ name: sheet, rows }]), XLSX_MIME),
      onDraw: () => measure(),
    };
    eng = createEngine(el, host);
    let last = el.getBoundingClientRect().width;
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
      const w = el.getBoundingClientRect().width;
      if (Math.abs(w - last) > 1) { last = w; eng.api.redraw(); } else measure();
    }) : null;
    if (ro) ro.observe(el);
    measure();
    window.__solvSimpleE = eng.api;
    return () => { if (ro) ro.disconnect(); eng.destroy(); if (window.__solvSimpleE === eng.api) delete window.__solvSimpleE; };
  }, []);
  return <div ref={ref} className="sme" data-testid="simple-e" />;
}

function RealView({ app, v, slot }) {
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

export default function SimpleSample({ app, v }) {
  const [slot, setSlotRaw] = useState(null);
  const setSlot = (s) => setSlotRaw(p => (sameSlot(p, s) ? p : s));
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
