import React from 'react'; // F207 Pipeline: the canvas. Free canvas (pan, wheel / -+ / Fit zoom 0.3-2, drag cards, 20 px snap, stage bands) or Lanes (one column per stage); SVG wires with the selected card's chain lit and the rest dimmed; cards with kind, flag, run-state badge, reviewed tick, comment count and chart preview; floating controls, minimap, selection bar. Geometry and rules: logic/pipeline.js.
import * as P from '../logic/pipeline.js';
import { Badge, Glyph, kindName } from './F207Side.jsx';
import { ChartSvg } from './F207Chart.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';

const Ic = {
  undo: 'M5 4L2 7l3 3M2.5 7H10a3.5 3.5 0 010 7H7',
  redo: 'M11 4l3 3-3 3M13.5 7H6a3.5 3.5 0 000 7h3',
  minus: 'M3 8h10', plus: 'M3 8h10M8 3v10', fit: 'M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4', eye: 'M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z',
};
export const Icon = ({ d, dot }: any) => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />{dot ? <circle cx="8" cy="8" r="1.8" fill="currentColor" /> : null}
  </svg>
);

function Card({ n, c, at, lane }: any) {
  const { g, rs, t, sel, revd, cmt, vf, on } = c;
  const st = P.badge(g, rs, n), ch = P.chartOf(rs, n);
  const fadedChart = (n.k === 'chart' || n.ch) && ['changed', 'stale', 'todo', 'skip', 'failed'].includes(P.status(g, rs, n.id));
  const picked = sel.includes(n.id), nC = (cmt[n.id] || []).length;
  const dim = (on && !on.has(n.id)) || !P.vfOk(g, rs, n, vf);
  const cls = ['f207-card', 'k-' + n.k, picked ? 'sel' : '', dim ? 'dim' : '', fadedChart ? 'faded' : '', c.hereId === n.id ? 'here' : '', n.user ? 'user' : ''].join(' ');
  const style = lane ? { height: P.nodeH(n) } : { left: at.x, top: at.y, height: P.nodeH(n) };
  return (
    <div className={cls} style={style} data-id={n.id} data-testid={'f207-card-' + n.id} role="button" tabIndex={-1}
      aria-pressed={picked} aria-label={kindName(t, n.k) + ': ' + n.l + ' (' + t('ws.pl.rs_' + st) + ')'}
      title={n.l}
      onPointerDown={(e: any) => c.cardDown(e, n.id)} onDoubleClick={(e: any) => { e.stopPropagation(); c.quick(n.id); }}
      onContextMenu={(e: any) => { e.preventDefault(); e.stopPropagation(); c.ctxMenu(e, n.id); }}>
      <div className="f207-card-top">
        <span className="f207-kind-dot" aria-hidden="true" />
        <span className="f207-card-kind">{kindName(t, n.k)}</span>
        <span className="f207-grow" />
        {n.f ? <span className={'f207-flag f-' + n.f}>{t('ws.pl.flag_' + n.f)}</span> : null}
        <Badge st={st} t={t} small />
      </div>
      <div className="f207-card-name">{n.l}</div>
      {n.s ? <div className="f207-card-sub">{n.s}</div> : null}
      {ch || n.k === 'chart' ? (
        <div className="f207-card-chart">{ch ? <ChartSvg ch={ch} w={156} h={56} t={t} /> : <span className="f207-muted">{t('ws.pl.chart_none')}</span>}</div>
      ) : null}
      <div className="f207-card-foot">
        {revd.includes(n.id) ? <span className="f207-rev" title={t('ws.pl.rev_on')}><Glyph st="done" /></span> : null}
        {nC ? <span className="f207-cmtn" title={nC === 1 ? t('ws.pl.comment_one') : t('ws.pl.comment_n', { n: nC })}>{nC}</span> : null}
        {c.hereId === n.id ? <span className="f207-here-tag">{t('ws.pl.here')}</span> : null}
        <span className="f207-grow" />
        {picked ? (
          <button type="button" className="f207-qbtn" aria-label={t('ws.pl.quick')} title={t('ws.pl.quick_tip')} data-testid={'f207-qbtn-' + n.id}
            onPointerDown={(e: any) => e.stopPropagation()} onClick={(e: any) => { e.stopPropagation(); c.quick(n.id); }}><Icon d={Ic.eye} dot /></button>
        ) : null}
      </div>
    </div>
  );
}

function Wires({ g, boxes, on, sel, w, h }: any) { // wires from boxes { id: {x, y, w, h} }
  return (
    <svg className="f207-wires" width={w} height={h} aria-hidden="true">
      <defs>
        <marker id="f207-arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0L8,4L0,8z" className="f207-arrhead" /></marker>
      </defs>
      {g.edges.map(([a, b, , kind]: any, i?: any) => {
        const p = boxes[a], q = boxes[b];
        if (!p || !q) return null;
        const lit = sel.length && on && on.has(a) && on.has(b), dim = sel.length && !lit;
        return <path key={i} d={P.edgePath(p, q)} className={'f207-wire' + (lit ? ' lit' : '') + (dim ? ' dim' : '') + (kind === 'gap' ? ' gap' : '')} markerEnd="url(#f207-arr)" />;
      })}
    </svg>
  );
}

export default function Canvas({ c }: any) {
  const { g, rs, t, pos, view, layout, sel, vf } = c;
  const box = React.useRef<any>(null), world = React.useRef<any>(null), drag = React.useRef<any>(null);
  const [size, setSize] = React.useState({ w: 800, h: 500 });
  const [live, setLive] = React.useState<any>(null); // positions while dragging
  const [laneBoxes, setLaneBoxes] = React.useState({});
  const [legend, setLegend] = React.useState(false);
  const free = layout === 'free';
  const P0 = live || pos;

  React.useEffect(() => { // the canvas size, for Fit, the minimap and centring
    const el = box.current; if (!el) return undefined;
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    setSize({ w: el.clientWidth, h: el.clientHeight });
    if (ro) ro.observe(el);
    c.setSizeRef({ w: el.clientWidth, h: el.clientHeight });
    return () => { if (ro) ro.disconnect(); };
  }, [layout]);
  React.useEffect(() => { c.setSizeRef(size); }, [size.w, size.h]);
  React.useEffect(() => { // wheel zoom needs a non-passive listener to keep the page still
    const el = box.current; if (!el || !free) return undefined;
    const onWheel = (e: any) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      c.setView((v: any) => P.zoomAt(v, e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top), true);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [free]);
  React.useLayoutEffect(() => { // lanes: measure the cards for the wires
    if (free || !world.current) return;
    const base = world.current.getBoundingClientRect(), out = {};
    world.current.querySelectorAll('[data-id]').forEach((el: any) => { const r = el.getBoundingClientRect(); (out as any)[el.dataset.id] = { x: r.left - base.left, y: r.top - base.top + world.current.scrollTop, w: r.width, h: r.height }; });
    if (JSON.stringify(out) !== JSON.stringify(laneBoxes)) setLaneBoxes(out);
  });

  const bgDown = (e: any) => { // pointer: background pans; a card picks (Shift adds) and drags every picked card
    if (e.button !== 0 || !free) { if (e.button === 0) c.setSel([]); return; }
    drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, v: view, moved: false };
    e.currentTarget.setPointerCapture && e.currentTarget.setPointerCapture(e.pointerId);
  };
  const cardDown = (e: any, id?: any) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    let next = sel;
    if (e.shiftKey) next = sel.includes(id) ? sel.filter((x: any) => x !== id) : [...sel, id];
    else if (!sel.includes(id)) next = [id];
    c.setSel(next, id);
    if (!free || e.shiftKey || !next.includes(id)) return;
    drag.current = { kind: 'card', x: e.clientX, y: e.clientY, ids: next, start: pos, moved: false };
    box.current.setPointerCapture && box.current.setPointerCapture(e.pointerId);
  };
  const move = (e: any) => {
    const d = drag.current; if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    d.moved = true;
    if (d.kind === 'pan') c.setView({ ...d.v, x: d.v.x + dx, y: d.v.y + dy }, true);
    else {
      const out = { ...d.start };
      for (const id of d.ids) if (d.start[id]) out[id] = { x: P.snapTo(d.start[id].x + dx / view.z, c.snap), y: P.snapTo(d.start[id].y + dy / view.z, c.snap) };
      setLive(out);
    }
  };
  const up = () => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    if (d.kind === 'pan') { if (!d.moved) c.setSel([]); else c.setView((v: any) => v); return; }
    if (d.moved && live) c.commitPos(live);
    setLive(null);
  };

  const on = sel.length ? new Set(sel.flatMap((id: any) => [...P.chain(g, id)])) : null;
  const cc = { ...c, on, cardDown };
  const boxes = free ? Object.fromEntries(g.nodes.filter((n: any) => P0[n.id]).map((n: any) => [n.id, { x: P0[n.id].x, y: P0[n.id].y, w: P.CARD_W, h: P.nodeH(n) }])) : laneBoxes;
  const wb = P.worldBox(P0);
  const matches = g.nodes.filter((n: any) => P.vfOk(g, rs, n, vf)).length;
  const attBy = g.stages.map((_: any, i?: any) => g.nodes.filter((n: any) => n.st === i && P.inAtt(g, rs, n)).length);
  const mm = free ? P.mmRect(P0, view, size.w, size.h) : null, ms = P.mmScale(P0);
  const ctlTip = free ? '' : t('ws.pl.lanes_tip');

  return (
    <div className={'f207-canvas ' + (free ? 'free' : 'lanes')} ref={box} data-testid="f207-canvas" data-f207="canvas" aria-label={t('ws.pl.canvas')}
      onPointerDown={free ? bgDown : (e: any) => { if (e.target === e.currentTarget || e.target.classList.contains('f207-lane-body')) c.setSel([]); }}
      onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {free ? (
        <div className="f207-world" ref={world} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, width: wb.w, height: wb.h }}>
          {g.stages.map((s: any, i?: any) => (
            <div key={s} className="f207-band" style={{ left: P.colX(i) - 12, width: P.COL_W - 16, height: Math.max(wb.h, 400) }}>
              <div className="f207-band-h">{s}{attBy[i] ? <span className="f207-band-att" title={t('ws.pl.need_att', { n: attBy[i] })}>{attBy[i]}</span> : null}</div>
            </div>
          ))}
          <Wires g={g} boxes={boxes} on={on} sel={sel} w={wb.w} h={wb.h} />
          {(g.notes || []).map((nt: any) => P0[nt.id] ? (
            <div key={nt.id} className="f207-note" style={{ left: P0[nt.id].x, top: P0[nt.id].y }} data-testid={'f207-note-' + nt.id}><b>{nt.h}</b><div>{nt.t}</div></div>
          ) : null)}
          {g.nodes.map((n: any) => (P0[n.id] ? <Card key={n.id} n={n} c={cc} at={P0[n.id]} /> : null))}
        </div>
      ) : (
        <div className="f207-lanes" ref={world} style={{ gridTemplateColumns: `repeat(${g.stages.length}, minmax(0, 1fr))` }}>
          <Wires g={g} boxes={boxes} on={on} sel={sel} w={world.current ? world.current.scrollWidth : 0} h={world.current ? world.current.scrollHeight : 0} />
          {g.stages.map((s: any, i?: any) => {
            const ns = g.nodes.filter((n: any) => n.st === i);
            return (
              <section key={s} className="f207-lane" aria-label={s}>
                <div className="f207-lane-h">{s}<span>{ns.length}</span>{attBy[i] ? <span className="f207-band-att" title={t('ws.pl.need_att', { n: attBy[i] })}>{attBy[i]}</span> : null}</div>
                <div className="f207-lane-body">{ns.map((n: any) => <Card key={n.id} n={n} c={cc} lane />)}</div>
              </section>
            );
          })}
        </div>
      )}

      {vf !== 'all' && !matches ? (
        <div className="f207-fempty" data-testid="f207-filter-empty">{t('ws.pl.f_empty', { f: t('ws.pl.f_' + vf) })} <button type="button" className="btn sm" onClick={() => c.setVf('all')}>{t('ws.pl.show_all')}</button></div>
      ) : null}

      {sel.length > 1 ? (
        <div className="f207-selbar" role="toolbar" aria-label={t('ws.pl.sel_bar')} data-testid="f207-selbar" data-f207="multi" onPointerDown={(e: any) => e.stopPropagation()}>
          <b>{t('ws.pl.selected', { n: sel.length })}</b>
          <button type="button" className="btn sm" disabled={!free} title={ctlTip} onClick={() => c.alignSel('left')} data-testid="f207-align-left">{t('ws.pl.align_left')}</button>
          <button type="button" className="btn sm" disabled={!free} title={ctlTip} onClick={() => c.alignSel('top')} data-testid="f207-align-top">{t('ws.pl.align_top')}</button>
          <button type="button" className="btn sm" disabled={!free} title={ctlTip} onClick={() => c.alignSel('dist')} data-testid="f207-align-dist">{t('ws.pl.space')}</button>
          <button type="button" className="btn sm ghost" onClick={() => c.setSel([])} data-testid="f207-sel-clear">{t('ws.pl.clear')}</button>
        </div>
      ) : null}

      <div className="f207-ctrls" role="toolbar" aria-label={t('ws.pl.canvas')} data-f207="controls" onPointerDown={(e: any) => e.stopPropagation()}>
        <button type="button" className="f207-ib" disabled={!c.canUndo} aria-label={t('ws.pl.undo')} title={c.canUndo ? t('ws.pl.undo') : t('ws.pl.no_undo')} onClick={c.undo} data-testid="f207-undo" data-f207="undo"><Icon d={Ic.undo} /></button>
        <button type="button" className="f207-ib" disabled={!c.canRedo} aria-label={t('ws.pl.redo')} title={c.canRedo ? t('ws.pl.redo') : t('ws.pl.no_redo')} onClick={c.redo} data-testid="f207-redo"><Icon d={Ic.redo} /></button>
        <span className="f207-sep" />
        <button type="button" className="f207-ib" disabled={!free} aria-label={t('ws.pl.zoom_out')} title={free ? t('ws.pl.zoom_out') : ctlTip} onClick={() => c.zoomBy(1 / 1.2)} data-testid="f207-zoom-out"><Icon d={Ic.minus} /></button>
        <span className="f207-zoom" data-testid="f207-zoom">{free ? Math.round(view.z * 100) + '%' : '100%'}</span>
        <button type="button" className="f207-ib" disabled={!free} aria-label={t('ws.pl.zoom_in')} title={free ? t('ws.pl.zoom_in') : ctlTip} onClick={() => c.zoomBy(1.2)} data-testid="f207-zoom-in"><Icon d={Ic.plus} /></button>
        <button type="button" className="f207-ib" disabled={!free} aria-label={t('ws.pl.fit')} title={free ? t('ws.pl.fit_tip') : ctlTip} onClick={c.fit} data-testid="f207-fit"><Icon d={Ic.fit} /></button>
        <span className="f207-sep" />
        <button type="button" className={'f207-ib' + (legend ? ' on' : '')} aria-expanded={legend} aria-label={t('ws.pl.legend')} title={t('ws.pl.legend')} onClick={() => setLegend(!legend)} data-testid="f207-legend-btn" data-f207="legend">?</button>
      </div>
      {legend || c.legendOpen ? <Legend t={t} close={() => { setLegend(false); c.closeLegend(); }} /> : null}

      {free ? (
        <svg className="f207-mm" width={P.MM_W} height={P.MM_H} role="button" tabIndex={0} aria-label={t('ws.pl.minimap')} data-testid="f207-minimap" data-f207="minimap"
          onPointerDown={(e: any) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); c.setView(P.mmJump(P0, view, size.w, size.h, e.clientX - r.left, e.clientY - r.top)); }}>
          <title>{t('ws.pl.minimap')}</title>
          {g.nodes.map((n: any) => P0[n.id] ? <rect key={n.id} x={P0[n.id].x * ms} y={P0[n.id].y * ms} width={Math.max(2, P.CARD_W * ms)} height={Math.max(2, P.nodeH(n) * ms)} className={'f207-mm-card' + (sel.includes(n.id) ? ' sel' : '')} /> : null)}
          {mm ? <rect x={mm.x} y={mm.y} width={mm.w} height={mm.h} className="f207-mm-view" /> : null}
        </svg>
      ) : null}
      <div className="f207-hint">{t('ws.pl.hint')}</div>
    </div>
  );
}

export function Legend({ t, close }: any) {
  const keys = [['Ctrl+K /', 'key_search'], ['Ctrl+Enter', 'key_run'], ['Ctrl+Z, Ctrl+Y', 'key_undo'], [t('ws.pl.kb_shift'), 'key_shift'], [t('ws.pl.kb_arrows'), 'key_arrows'],
    ['Delete', 'key_delete'], [t('ws.pl.kb_dbl'), 'key_dbl'], [t('ws.pl.kb_ctx'), 'key_ctx'], ['Esc', 'key_esc'], ['?', 'key_help']];
  return (
    <div className="f207-pop f207-legend" role="dialog" aria-label={t('ws.pl.legend')} data-testid="f207-legend" onPointerDown={(e: any) => e.stopPropagation()}>
      <div className="f207-row"><b>{t('ws.pl.legend_h')}</b><span className="f207-grow" /><button type="button" className="f207-ib" aria-label={t('ws.pl.close')} title={t('ws.pl.close')} onClick={close}>×</button></div>
      <ul className="f207-ul">
        {P.RUN_STATES.map((s: any) => <li key={s}><Badge st={s} t={t} /> <span className="f207-muted">{t('ws.pl.st_' + s)}</span></li>)}
      </ul>
      <b>{t('ws.pl.keys_h')}</b>
      <table className="f207-keys"><tbody>{keys.map(([k, l]: any) => <tr key={l}><td><kbd>{k}</kbd></td><td>{t('ws.pl.' + l)}</td></tr>)}</tbody></table>
    </div>
  );
}
