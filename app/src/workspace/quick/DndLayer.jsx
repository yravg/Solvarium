// The drag and drop layer (U07), mounted by QuickAccess. It adds, without touching the Gantt or Data views:
//   * rows of the Gantt table are draggable: drop on another row (insertion line, before / after) to re-order, on a phase row to re-parent;
//     the dragged rows travel as the text "#A14" so dropping them in the Agent composer inserts a mention
//   * a resource chip (U07 window) dropped on a row assigns it, with the new peak shown before the drop
//   * hover a bar: a right-edge strip (drag = duration, live tooltip) and a link handle (drag to another bar = link, Shift / Alt / both =
//     SS / FF / SF, a loop is refused with the reason)
//   * a schedule file dropped anywhere is named by its format at once (the import preview follows); a viewer gets a forbidden drop and the reason
// Every drop is ONE commit (one undo step); Esc cancels a drag; each drag has a keyboard alternative (row-up / row-down, the mini toolbar, Ctrl+L).
import React, { useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import * as O from '../logic/appOps.js';
import * as S from '../logic/selectionOps.js';
import * as N from '../logic/dnd.js';
import { getDnd } from '../logic/dndState.js';
import { rowIdOf, rowEl, clampPos } from './rowDom.js';

const REASON = { viewer: 'ws.dnd.no_viewer', phase: 'ws.dnd.no_phase', milestone: 'ws.dnd.no_milestone', self: 'ws.dnd.no_self', notarget: 'ws.dnd.no_target' };
const mark = { el: null, v: null };
function setMark(el, v) {
  if (mark.el === el && mark.v === v) return;
  if (mark.el && mark.el.removeAttribute) mark.el.removeAttribute('data-ws-drop');
  mark.el = el || null; mark.v = v || null;
  if (el && v) el.setAttribute('data-ws-drop', v);
}

// the bar of a Gantt row: the chart-side element that carries the tooltip and has a width
function barOf(id) {
  const wrap = rowEl(id);
  const chart = wrap && wrap.children[1];
  if (!chart) return null;
  for (const c of chart.children) { if (c.getAttribute && (c.getAttribute('title') || c.getAttribute('data-wq-title') || c.hasAttribute('data-bar')) && c.getBoundingClientRect().width > 0) return c; }
  return null;
}
// the text field under a drag: the Agent composer (contentEditable) or a plain input
const textFieldAt = (el) => (el && el.closest ? el.closest('[contenteditable="true"], textarea, input:not([type]), input[type="text"], input[type="search"]') : null);
// a phase (group) row: which WBS name it stands for = the longest project WBS name its text contains
function wbsOfGroup(el, project) {
  const t = el.textContent || '';
  return [...new Set(project.activities.map(a => a.wbs).filter(Boolean))].filter(w => t.includes(w)).sort((a, b) => b.length - a.length)[0] || null;
}

export default function DndLayer({ app }) {
  const [ov, setOv] = useState({});
  const appRef = useRef(app); appRef.current = app;
  const prefs = app.wsApi().prefs('U07');
  const rowsOn = prefs.get('rows', true) !== false, barsOn = prefs.get('bars', true) !== false;
  const opt = useRef({}); opt.current = { rowsOn, barsOn };
  const ovRef = useRef({}); ovRef.current = ov;
  const drag = useRef(null); // a pointer drag in progress: { kind: 'bar' | 'link', ... }
  const patch = (p) => setOv(o => { const n = { ...o, ...p }; return JSON.stringify(n) === JSON.stringify(o) ? o : n; });
  const clear = () => { setMark(null); setOv({}); };

  // rows of the Gantt table are draggable
  useEffect(() => {
    const on = app.state.tab === 'gantt' && opt.current.rowsOn && O.canEditNow(app);
    for (const c of document.querySelectorAll('[data-testid^="gt-row-"]')) { if (on) { if (c.getAttribute('draggable') !== 'true') c.setAttribute('draggable', 'true'); } else if (c.hasAttribute('draggable')) c.removeAttribute('draggable'); }
  });

  useEffect(() => {
    const A = () => appRef.current;
    const dnd = getDnd();

    // where a drag is over: a row, a phase row or nothing
    const targetAt = (x, y, el) => {
      const a = A(), p = a.project;
      const id = rowIdOf(el);
      if (id) { const w = rowEl(id), act = p.activities.find(z => z.id === id); return { id, milestone: !!act && act.dur === 0, rect: w ? w.getBoundingClientRect() : null, el: w }; }
      const g = el && el.closest ? el.closest('[data-testid="gantt-group-row"]') : null;
      if (g) return { group: true, wbs: wbsOfGroup(g, p), rect: g.getBoundingClientRect(), el: g };
      return {};
    };
    const tipAt = (x, y, text, ok) => ({ x, y, text, ok });

    const onDragStart = (e) => {
      const a = A();
      if (!opt.current.rowsOn || a.state.tab !== 'gantt' || !O.canEditNow(a)) return;
      const cell = e.target && e.target.closest ? e.target.closest('[data-testid^="gt-row-"]') : null;
      if (!cell) return;
      const id = cell.getAttribute('data-testid').slice(7), sel = O.selIds(a);
      const ids = sel.length > 1 && sel.includes(id) ? sel : [id];
      e.dataTransfer.setData('application/x-ws-act', JSON.stringify(ids));
      e.dataTransfer.setData('text/plain', ids.map(i => '#' + i).join(' '));
      e.dataTransfer.effectAllowed = 'copyMove';
      dnd.set({ kind: 'rows', ids });
    };

    const onDragOver = (e) => {
      const a = A(), types = [...((e.dataTransfer && e.dataTransfer.types) || [])];
      const canEdit = O.canEditNow(a);
      if (types.includes('Files')) {
        if (!canEdit) { e.dataTransfer.dropEffect = 'none'; e.stopPropagation(); patch({ tip: tipAt(e.clientX, e.clientY, tr('ws.dnd.no_viewer_import'), false) }); }
        return;
      }
      const d = dnd.current();
      if (!d || a.state.tab !== 'gantt') return;
      const t = targetAt(e.clientX, e.clientY, e.target);
      const field = d.kind === 'rows' ? textFieldAt(e.target) : null;
      if (field) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setMark(null); patch({ line: null, tip: tipAt(e.clientX, e.clientY, tr('ws.dnd.mention', { ids: d.ids.map(i => '#' + i).join(' ') }), true) }); return; }
      if (!t.id && !t.group) { setMark(null); patch({ line: null, tip: null }); return; } // not over a row
      const rule = N.dropRule({ kind: d.kind, canEdit, target: t, sourceIds: d.ids || [] });
      if (!rule.ok) { e.dataTransfer.dropEffect = 'none'; setMark(t.el, 'no'); patch({ tip: tipAt(e.clientX, e.clientY, tr(REASON[rule.reason]), false), line: null }); return; }
      e.preventDefault();
      setMark(t.el, 'ok');
      if (d.kind === 'res') {
        e.dataTransfer.dropEffect = 'copy';
        const sel = O.selIds(a), ids = sel.length > 1 && sel.includes(t.id) ? sel : [t.id];
        const pv = S.assignPreview(a.project, a.E, ids, d.resId, d.units || 1);
        const res = (a.project.resources || []).find(r => r.id === d.resId);
        patch({ line: null, tip: tipAt(e.clientX, e.clientY, pv.ok ? tr('ws.dnd.res_prev', { res: d.resId, n: d.units || 1, id: t.id, before: pv.before.peak, after: pv.after.peak, cap: pv.after.cap }) + (pv.over ? ' ' + tr('ws.dnd.over') : '') : tr('ws.op.note_' + pv.note) + ' (' + (res ? res.name : d.resId) + ')', pv.ok) });
      } else {
        e.dataTransfer.dropEffect = 'move';
        if (t.group) patch({ line: null, tip: tipAt(e.clientX, e.clientY, tr('ws.dnd.into_phase', { wbs: t.wbs || '' }), true) });
        else {
          const where = N.halfOf(e.clientY, t.rect.top, t.rect.height);
          patch({ line: { x: t.rect.left, w: t.rect.width, y: where === 'before' ? t.rect.top : t.rect.bottom }, tip: tipAt(e.clientX, e.clientY, tr(where === 'before' ? 'ws.dnd.before' : 'ws.dnd.after', { id: t.id }), true) });
        }
      }
    };

    const onDrop = (e) => {
      const a = A(), types = [...((e.dataTransfer && e.dataTransfer.types) || [])];
      const canEdit = O.canEditNow(a);
      if (types.includes('Files')) {
        const f = e.dataTransfer.files && e.dataTransfer.files[0];
        if (!canEdit) { e.preventDefault(); e.stopPropagation(); a.toastUndo(tr('ws.dnd.no_viewer_import')); clear(); return; }
        if (f) f.slice(0, 4096).arrayBuffer().then(b => { const fm = N.detectFormat(f.name, new Uint8Array(b)); a.toastUndo(tr('ws.dnd.reading', { name: f.name, fmt: fm.label })); }).catch(() => {});
        clear(); return; // the App's own drop handler imports it and shows the preview
      }
      const d = dnd.current();
      if (!d) return;
      const t = targetAt(e.clientX, e.clientY, e.target);
      const field = d.kind === 'rows' ? textFieldAt(e.target) : null;
      if (field) { // an activity dropped into the Agent message box (or any text field) becomes its #mention
        e.preventDefault(); e.stopPropagation();
        field.focus(); document.execCommand('insertText', false, d.ids.map(i => '#' + i).join(' ') + ' ');
        dnd.clear(); clear(); return;
      }
      if (!t.id && !t.group) { dnd.clear(); clear(); return; }
      const rule = N.dropRule({ kind: d.kind, canEdit, target: t, sourceIds: d.ids || [] });
      e.preventDefault(); e.stopPropagation();
      dnd.clear(); clear();
      if (!rule.ok) { a.toastUndo(tr(REASON[rule.reason])); return; }
      if (d.kind === 'res') {
        const sel = O.selIds(a), ids = sel.length > 1 && sel.includes(t.id) ? sel : [t.id];
        O.runOp(a, tr('ws.op.assign'), p => S.assignResource(p, ids, d.resId, d.units || 1), { keep: ids });
      } else if (t.group) {
        O.runOp(a, tr('ws.dnd.move_label'), p => N.reparentRows(p, d.ids, t.wbs), { keep: d.ids });
      } else {
        const where = N.halfOf(e.clientY, t.rect.top, t.rect.height);
        O.runOp(a, tr('ws.dnd.move_label'), p => N.moveRows(p, d.ids, t.id, where), { keep: d.ids });
      }
    };
    const onDragEnd = () => { dnd.clear(); clear(); };
    const onDragLeave = (e) => { if (!e.relatedTarget) { setMark(null); patch({ line: null, tip: null }); } };

    // ----- pointer drags: the bar edge and the link handle -----
    const cancelDrag = () => { drag.current = null; clear(); window.removeEventListener('pointermove', onMove, true); window.removeEventListener('pointerup', onUp, true); };
    function onMove(e) {
      const a = A(), d = drag.current;
      if (!d) return;
      if (d.kind === 'bar') {
        const days = Math.round((e.clientX - d.x0) / d.ppd);
        const nd = N.durationFromDrag(a.project, a.E, a.baseline, d.id, days);
        d.dur2 = nd;
        let fin = '';
        if (nd != null && nd !== d.dur) {
          const r = S.setDuration(a.project, [d.id], nd), c = r.changed ? a.E.solveCPM(r.project) : null;
          if (c && c.ok) { const w = c.makespanWd - a.baseline.makespanWd; fin = tr('ws.dnd.finish_delta', { wd: (w > 0 ? '+' : '') + w, n: c.makespanWd }); }
        }
        patch({ tip: tipAt(e.clientX, e.clientY, tr('ws.dnd.bar_tip', { id: d.id, from: d.dur, to: nd == null ? d.dur : nd, fin }), true), ghost: { left: d.rect.left, top: d.rect.top, height: d.rect.height, width: Math.max(8, d.rect.width + (e.clientX - d.x0)) } });
      } else {
        const el = document.elementFromPoint(e.clientX, e.clientY), id = el && el.closest && el.closest('[data-testid="gantt-scroll"]') ? rowIdOf(el) : null;
        const type = N.linkTypeFor({ shift: e.shiftKey, alt: e.altKey });
        let tip, ok = false, t = null, pair = false;
        if (id && id !== d.id) {
          const pv = N.linkPreview(a.project, d.id, id, type);
          pair = !pv.ok && pv.reason === 'exists'; // already linked: the Links window opens on drop (Spider help: Links window)
          ok = pv.ok || pair; t = id;
          tip = pair ? tr('ws.e2.lw_drop_tip', { a: d.id, b: id }) : pv.ok ? tr('ws.dnd.link_tip', { a: d.id, b: id, type }) : tr('ws.dnd.link_no', { a: d.id, b: id, why: tr('ws.op.note_' + pv.reason) });
          setMark(rowEl(id), pv.ok ? 'ok' : 'no');
        } else { setMark(null); tip = tr('ws.dnd.link_pick', { a: d.id, type }); }
        d.target = ok ? { id: t, type, pair } : null;
        patch({ tip: tipAt(e.clientX, e.clientY, tip, ok || !id), linkLine: { x1: d.x1, y1: d.y1, x2: e.clientX, y2: e.clientY } });
      }
    }
    function onUp() {
      const a = A(), d = drag.current;
      cancelDrag();
      if (!d) return;
      if (d.kind === 'bar') {
        if (d.dur2 != null && d.dur2 !== d.dur) O.runOp(a, tr('ws.op.duration'), p => S.setDuration(p, [d.id], d.dur2), { keep: [d.id] });
        else if (d.dur2 == null && (a.state.gantt || {}).whyClick !== false && a.whyOpen) a.whyOpen(d.id, 'finish'); // a click on the edge strip still explains the finish (F53)
      } else if (d.target) {
        const tg = d.target;
        if (tg.pair) { if (a.wsOpen) a.wsOpen('F15', { pair: { pred: d.id, succ: tg.id } }); return; }
        O.runOp(a, tr('ws.op.link'), p => { const r = S.addLink(p, d.id, tg.id, tg.type, 0); return { project: r.project, changed: r.changed, note: r.reason }; }, { keep: [d.id, tg.id] });
      }
    }
    const onKey = (e) => { if (e.key === 'Escape' && drag.current) { e.preventDefault(); e.stopPropagation(); cancelDrag(); } };
    const onDown = (e) => {
      const h = e.target && e.target.closest ? e.target.closest('.wq-handle') : null;
      if (!h || e.button !== 0) return;
      const a = A(), o = ovRef.current.handles;
      if (!o) return;
      e.preventDefault(); e.stopPropagation();
      const r = o.rect;
      if (h.classList.contains('edge')) {
        const ES = a.baseline.ES[o.id], EF = a.baseline.EF[o.id], ppd = Math.max(0.5, r.width / Math.max(1, EF - ES));
        drag.current = { kind: 'bar', id: o.id, x0: e.clientX, ppd, dur: a.project.activities.find(z => z.id === o.id).dur, dur2: null, rect: r };
      } else {
        drag.current = { kind: 'link', id: o.id, x1: r.right + 8, y1: r.top + r.height / 2, target: null };
      }
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
    };

    // hovering a bar shows its two handles
    let raf = 0;
    const onHover = (e) => {
      if (drag.current) return;
      const a = A();
      if (e.target && e.target.closest && e.target.closest('.wq-handle')) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (!opt.current.barsOn || a.state.tab !== 'gantt' || !O.canEditNow(a) || !a.baseline || !a.baseline.ES) { if (ovRef.current.handles) patch({ handles: null }); return; }
        const el = e.target, sc = el && el.closest ? el.closest('[data-testid="gantt-scroll"]') : null;
        const id = sc && !el.closest('[data-gt-table]') ? rowIdOf(el) : null;
        const bar = id ? barOf(id) : null;
        if (!bar) { if (ovRef.current.handles) patch({ handles: null }); return; }
        const b = bar.getBoundingClientRect(), s = sc.getBoundingClientRect(), act = a.project.activities.find(z => z.id === id);
        if (b.right > s.right || b.right < s.left || b.top < s.top || b.bottom > s.bottom) { if (ovRef.current.handles) patch({ handles: null }); return; }
        patch({ handles: { id, ms: !act || act.dur === 0, rect: { left: b.left, right: b.right, top: b.top, height: b.height, width: b.width } } });
      });
    };

    document.addEventListener('dragstart', onDragStart, true);
    document.addEventListener('dragover', onDragOver, true);
    document.addEventListener('drop', onDrop, true);
    document.addEventListener('dragend', onDragEnd, true);
    document.addEventListener('dragleave', onDragLeave, true);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointermove', onHover, { capture: true, passive: true });
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('dragstart', onDragStart, true); document.removeEventListener('dragover', onDragOver, true); document.removeEventListener('drop', onDrop, true);
      document.removeEventListener('dragend', onDragEnd, true); document.removeEventListener('dragleave', onDragLeave, true); document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointermove', onHover, true); window.removeEventListener('keydown', onKey, true); cancelAnimationFrame(raf); setMark(null);
    };
  }, []);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200, vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const tip = ov.tip ? { ...clampPos(ov.tip.x + 14, ov.tip.y + 16, 300, 44, vw, vh), ...ov.tip } : null;
  const h = ov.handles;
  return (
    <>
      {ov.line ? <div className="wq-insline" data-testid="wq-insline" style={{ left: ov.line.x, top: ov.line.y - 1, width: ov.line.w }} /> : null}
      {tip ? <div className={'wq-dndtip' + (tip.ok ? '' : ' no')} role="status" data-testid="wq-dndtip" style={{ left: tip.x, top: tip.y }}>{tip.text}</div> : null}
      {h && !drag.current ? (
        <>
          {h.ms ? null : <div className="wq-handle edge" data-testid="wq-edge" title={tr('ws.dnd.edge_title')} style={{ left: h.rect.right - 4, top: h.rect.top, height: h.rect.height }} />}
          <div className="wq-handle link" data-testid="wq-linkhandle" title={tr('ws.dnd.link_title')} style={{ left: h.rect.right + 3, top: h.rect.top + h.rect.height / 2 - 6 }} />
        </>
      ) : null}
      {ov.ghost ? <div className="wq-barghost" data-testid="wq-barghost" style={ov.ghost} /> : null}
      {ov.linkLine ? <svg className="wq-linkline" data-testid="wq-linkline" width={vw} height={vh}><line x1={ov.linkLine.x1} y1={ov.linkLine.y1} x2={ov.linkLine.x2} y2={ov.linkLine.y2} /></svg> : null}
    </>
  );
}
