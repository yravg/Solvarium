// F22 Gantt interactions: the pointer and keyboard layer over the Gantt chart. One component, mounted inside the chart's scroll content
// (views/GanttTab.jsx); it listens on that element and draws only its own overlays (ghost bar, link line, drag tip, styled tooltip,
// context menus, messages) from its own state, so a drag never re-renders the Gantt. All edits are plans from workspace/logic/ganttEdit.js
// committed through v.gtEdit (state/ganttEdit.js -> wsCommit): one gesture = one undo step.
//
//   bar drag          pointerdown on a bar, move, release: SNET at the new start (ghost at the old place, tip "NET 29-Jul-24 (+3 wd)")
//   Alt-drag          Alt + pointerdown at the right end of a bar: duration in whole working days (productivity preview when a volume exists)
//   draw a link       drag from the round handle at a bar's end onto another bar: FS, Shift SS, Ctrl FF, Alt SF; a phase row is "forbidden"
//   double-click      on a bar or row: Properties; on empty chart: a new 1 d activity as a NET at that date in the nearest group
//   right-click       row, bar, column header, chart area; Shift+F10 / the menu key on a focused bar
//   tooltip           hover or keyboard focus on a bar: styled popover with the configured fields and the driving predecessor
import React from 'react';
import { tr } from '../i18n/index.js';

const T = (k, v) => tr('ws.f22.' + k, v);
const mono = "var(--font-mono)";
const DRAG_PX = 4;

const CSS = `
.gt-bar{outline:none}
.gt-bar:focus-visible{box-shadow:0 0 0 2px var(--text),0 0 0 4px var(--surface)!important}
.gt-stage:focus-visible{outline:2px solid var(--ink);outline-offset:1px}
.gt-bar .gt-lh{position:absolute;right:-12px;top:50%;width:10px;height:10px;margin-top:-5px;border-radius:50%;background:var(--ink);border:1.5px solid var(--line);opacity:0;cursor:crosshair;transition:opacity .12s;z-index:6}
.gt-bar:hover .gt-lh,.gt-bar:focus .gt-lh,.gt-armed .gt-lh{opacity:.9}
.gt-linkto{outline:2px solid var(--ok)!important;outline-offset:2px}
.gt-linkbad{outline:2px solid var(--bad)!important;outline-offset:2px}
body.gt-dragging,body.gt-dragging *{cursor:grabbing!important;user-select:none!important}
body.gt-linking,body.gt-linking *{cursor:crosshair!important;user-select:none!important}
body.gt-forbidden,body.gt-forbidden *{cursor:not-allowed!important}
.gt-menu{position:fixed;z-index:95;min-width:200px;background:var(--panel);border:1px solid var(--line-2);border-radius:8px;box-shadow:0 8px 28px color-mix(in srgb, var(--ink) 28%, transparent);padding:4px;font-family:var(--font-sans);font-size:12px;color:var(--text)}
.gt-menu .mi{display:flex;align-items:center;gap:14px;padding:6px 10px;border-radius:5px;cursor:pointer;white-space:nowrap;position:relative}
.gt-menu .mi:hover,.gt-menu .mi.on{background:var(--card-2)}
.gt-menu .mi.off{color:var(--dim);cursor:default}
.gt-menu .mi.danger{color:var(--bad-ink)}
.gt-menu .mi .hk{margin-inline-start:auto;font-family:${mono};font-size:10px;color:var(--muted)}
.gt-menu .sep{height:1px;background:var(--track);margin:4px 6px}
.gt-menu .sub{position:absolute;left:100%;top:-4px;display:none}
.gt-menu .mi:hover>.sub,.gt-menu .mi.on>.sub,.gt-menu .mi:focus-within>.sub{display:block}
.gt-menu .mi:focus{outline:none;background:var(--card-2);box-shadow:inset 0 0 0 1.5px var(--text)}
[role="row"] [data-gt-table] span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-sizing:border-box}
`;

const clampX = (x, w, pad = 8) => Math.max(pad, Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - w - pad));
const clampY = (y, h, pad = 8) => Math.max(pad, Math.min(y, (typeof window !== 'undefined' ? window.innerHeight : 800) - h - pad));

export default function GanttInteract({ v, host, onColumns }) {
  const vRef = React.useRef(v); vRef.current = v;
  const [st, setSt] = React.useState({ tip: null, ghost: null, dtip: null, link: null, msg: null, menu: null, net: null, cell: null, colFilter: null, armed: null, hint: null });
  // QA-16: the menu is keyboard-driven: focus lands on its first item when it opens and goes back to the opener when it closes
  const menuRef = React.useRef(null), menuOpener = React.useRef(null), menuOpen = !!st.menu;
  React.useEffect(() => {
    if (menuOpen) {
      const a = document.activeElement; menuOpener.current = a && a !== document.body && !(a.closest && a.closest('.gt-menu')) ? a : menuOpener.current;
      const m = menuRef.current, first = m && m.querySelector(':scope > [role="menuitem"]:not([aria-disabled="true"])');
      if (first) first.focus({ preventScroll: true });
      return undefined;
    }
    const back = menuOpener.current; menuOpener.current = null;
    const lost = !document.activeElement || document.activeElement === document.body || !document.activeElement.isConnected;
    if (back && back.isConnected && lost) back.focus({ preventScroll: true });
    return undefined;
  }, [menuOpen]);
  const stRef = React.useRef(st); stRef.current = st;
  const patch = (o) => setSt(s => ({ ...s, ...o }));
  const drag = React.useRef(null), tipTimer = React.useRef(0), msgTimer = React.useRef(0), raf = React.useRef(0);
  const say = (text, tone = 'bad') => { clearTimeout(msgTimer.current); patch({ msg: { text, tone } }); msgTimer.current = setTimeout(() => patch({ msg: null }), 5200); };

  React.useEffect(() => {
    const el = host.current; if (!el) return undefined;
    const rectOf = () => el.getBoundingClientRect();
    const rel = (e) => { const r = rectOf(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const edit = () => { const cv = vRef.current; return cv && cv.gtEdit && cv.gtEdit.enabled !== false ? cv.gtEdit : null; };
    const clearTip = () => { clearTimeout(tipTimer.current); if (stRef.current.tip) patch({ tip: null }); };
    const resetDrag = () => {
      const d = drag.current; drag.current = null;
      if (d && d.el) { d.el.style.transform = ''; d.el.style.width = d.w0css; d.el.style.opacity = ''; d.el.style.zIndex = d.z0; }
      document.body.classList.remove('gt-dragging', 'gt-linking', 'gt-forbidden');
      el.querySelectorAll('.gt-linkto,.gt-linkbad').forEach(n => n.classList.remove('gt-linkto', 'gt-linkbad'));
      patch({ ghost: null, dtip: null, link: null });
    };
    const reasonText = (cv, id, can) => T('no_' + can.reason, { id });

    // F53: a click (no drag) on the left or right end of a bar explains its start or finish
    const whyEnd = (id, br, x, still) => {
      const cv = vRef.current; if (!still || !cv || !cv.gtWhyClick || !cv.gtWhyOpen) return;
      const tol = Math.min(6, br.width / 3);
      if (x - br.left <= tol) cv.gtWhyOpen(id, 'start'); else if (br.right - x <= tol) cv.gtWhyOpen(id, 'finish');
    };

    // ---------------------------------------------------------------- pointer down: start a move, a resize or a link
    const onDown = (e) => {
      if (e.button !== 0) return;
      const ed = edit(); if (!ed) return;
      const handle = e.target.closest && e.target.closest('[data-link-handle]');
      const bar = e.target.closest && e.target.closest('[data-bar]');
      const armed = stRef.current.armed;
      if (armed && bar) {
        e.preventDefault(); e.stopPropagation();
        const id = bar.dataset.bar, from = armed.reverse ? id : armed.from, to = armed.reverse ? armed.from : id;
        patch({ armed: null }); document.body.classList.remove('gt-linking');
        const r = ed.commitLink(from, to, armed.type);
        if (r.committed) say(T('linked', { from, to, type: armed.type }), 'ok'); else say(r.text);
        return;
      }
      if (!bar && !handle) return;
      const id = handle ? handle.dataset.linkHandle : bar.dataset.bar;
      clearTip();
      const br = (bar || handle.parentElement).getBoundingClientRect();
      let kind = handle ? 'link' : 'move';
      if (!handle && e.altKey && e.clientX >= br.right - 10) kind = 'dur';
      const can = ed.canEdit(id, { duration: kind === 'dur' });
      if (!can.ok) {
        if (kind !== 'move' || can.reason === 'viewer') say(reasonText(vRef.current, id, can));
        if (kind === 'move') {
          ed.select(id);
          // F53: a bar that cannot be dragged (levelled plan, viewer) still explains its start or finish when its end is clicked
          const x0 = e.clientX, y0 = e.clientY, brr = br;
          const up = (ev) => { window.removeEventListener('pointerup', up); whyEnd(id, brr, ev.clientX, Math.abs(ev.clientX - x0) <= 4 && Math.abs(ev.clientY - y0) <= 4); };
          window.addEventListener('pointerup', up);
        }
        return;
      }
      const target = bar || handle.parentElement;
      drag.current = { kind, id, x0: e.clientX, y0: e.clientY, started: false, el: target, br, w0css: target.style.width, z0: target.style.zIndex, hostRect: rectOf() };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('keydown', onEsc, true);
      if (kind === 'link') e.preventDefault();
    };

    const targetAt = (e) => {
      const n = document.elementFromPoint(e.clientX, e.clientY);
      if (!n) return {};
      const bar = n.closest('[data-bar]');
      if (bar) return { bar: bar.dataset.bar, node: bar };
      const grp = n.closest('[data-gkey]');
      if (grp) return { phase: true };
      return {};
    };

    const onMove = (e) => {
      const d = drag.current; if (!d) return;
      const cv = vRef.current, ed = cv.gtEdit; if (!ed) return;
      const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      if (!d.started) {
        if (Math.abs(dx) + Math.abs(dy) < DRAG_PX) return;
        d.started = true;
        document.body.classList.add(d.kind === 'link' ? 'gt-linking' : 'gt-dragging');
        const hr = d.hostRect;
        if (d.kind !== 'link') patch({ ghost: { x: d.br.left - hr.left, y: d.br.top - hr.top, w: d.br.width, h: d.br.height } });
        if (d.kind === 'move') { d.el.style.zIndex = 9; d.el.style.opacity = '.92'; }
      }
      cancelAnimationFrame(raf.current);
      const cx = e.clientX, cy = e.clientY, mods = { shift: e.shiftKey, ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey };
      raf.current = requestAnimationFrame(() => {
        const dd = drag.current; if (!dd) return;
        if (dd.kind === 'move') {
          dd.el.style.transform = 'translateX(' + (cx - dd.x0) + 'px)';
          const pv = ed.previewMove(dd.id, Math.round((cx - dd.x0) / cv.gtPpd));
          patch({ dtip: { x: cx + 14, y: cy + 16, text: pv.text, bad: !pv.ok } });
        } else if (dd.kind === 'dur') {
          dd.el.style.width = Math.max(4, dd.br.width + (cx - dd.x0)) + 'px';
          const chartLeft = dd.hostRect.left + cv.gtTableW, endDay = (dd.br.right + (cx - dd.x0) - chartLeft) / cv.gtPpd;
          const pv = ed.previewDur(dd.id, endDay);
          patch({ dtip: { x: cx + 14, y: cy + 16, text: pv.text, bad: !pv.ok && !/\d/.test(pv.text || '') } });
        } else {
          const tg = targetAt({ clientX: cx, clientY: cy });
          const type = ed.linkTypeFor(mods), hr = dd.hostRect;
          el.querySelectorAll('.gt-linkto,.gt-linkbad').forEach(n => n.classList.remove('gt-linkto', 'gt-linkbad'));
          let text = T('link_hint', { from: dd.id }), ok = false, forbidden = false;
          document.body.classList.toggle('gt-forbidden', !!tg.phase); document.body.classList.toggle('gt-linking', !tg.phase);
          if (tg.phase) { text = T('no_phase'); forbidden = true; }
          else if (tg.bar && tg.bar !== dd.id) {
            const pv = ed.previewLink(dd.id, tg.bar, type);
            ok = pv.ok; text = pv.text; if (tg.node) tg.node.classList.add(pv.ok ? 'gt-linkto' : 'gt-linkbad');
          } else if (tg.bar === dd.id) text = T('no_self');
          patch({ link: { x1: dd.br.right - hr.left, y1: dd.br.top + dd.br.height / 2 - hr.top, x2: cx - hr.left, y2: cy - hr.top, ok, forbidden, type }, dtip: { x: cx + 14, y: cy + 16, text, bad: !ok } });
        }
      });
    };

    const swallowClick = () => { const stop = (ev) => { ev.stopPropagation(); ev.preventDefault(); }; el.addEventListener('click', stop, true); setTimeout(() => el.removeEventListener('click', stop, true), 0); };
    const onUp = (e) => {
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('keydown', onEsc, true);
      cancelAnimationFrame(raf.current);
      const d = drag.current, cv = vRef.current, ed = cv && cv.gtEdit;
      if (!d || !d.started || !ed) {
        // F53: a click (no drag) on the left or right end of a bar explains its start or finish
        if (d && !d.started && d.kind === 'move') whyEnd(d.id, d.br, e.clientX, true);
        resetDrag(); return;
      }
      swallowClick();
      const mods = { shift: e.shiftKey, ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey }, dxPx = e.clientX - d.x0;
      let res = null;
      if (d.kind === 'move') res = ed.commitMove(d.id, Math.round(dxPx / cv.gtPpd));
      else if (d.kind === 'dur') res = ed.commitDur(d.id, (d.br.right + dxPx - (d.hostRect.left + cv.gtTableW)) / cv.gtPpd);
      else {
        const tg = targetAt(e);
        if (tg.phase) res = { ok: false, text: T('no_phase') };
        else if (tg.bar && tg.bar !== d.id) res = ed.commitLink(d.id, tg.bar, ed.linkTypeFor(mods));
        else res = null;
      }
      resetDrag();
      if (res && res.committed) say(T('moved', { label: res.label, n: res.moved ? res.moved.moved : 0 }), 'ok');
      else if (res && !res.ok) say(res.text);
    };
    const onEsc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('keydown', onEsc, true); resetDrag(); } };

    // ---------------------------------------------------------------- double-click
    const onDbl = (e) => {
      const ed = edit(); if (!ed) return;
      if (e.target.closest('[role="separator"], .hv-split')) return;
      const bar = e.target.closest('[data-bar]'); if (bar) { ed.openProps(bar.dataset.bar); return; }
      const rowCell = e.target.closest('[data-testid^="gt-row-"][data-aid]'); if (rowCell) { ed.openProps(rowCell.dataset.aid); return; }
      const cv = vRef.current, r = rectOf(), x = e.clientX - r.left - cv.gtTableW;
      if (x < 0 || e.target.closest('[data-gt-table]')) return;
      const act = e.target.closest('[data-aid]'), grp = e.target.closest('[data-gkey]');
      if (!act && !grp) {
        if (x >= 0) {
          const res = ed.commitCreate(x / cv.gtPpd);
          if (res.committed) say(T('created', { id: res.id, date: ed.dateAt(res.day) }), 'ok'); else say(res.text);
        }
        return;
      }
      let wbs;
      if (grp) wbs = grp.dataset.gkey; else if (act) wbs = act.dataset.wbs || undefined;
      const res = ed.commitCreate(x / cv.gtPpd, wbs);
      if (res.committed) say(T('created', { id: res.id, date: ed.dateAt(res.day) }), 'ok'); else say(res.text);
    };

    // ---------------------------------------------------------------- tooltip
    const showTip = (bar, delay) => {
      const ed = edit(); if (!ed || drag.current || stRef.current.menu) return;
      clearTimeout(tipTimer.current);
      tipTimer.current = setTimeout(() => {
        const data = ed.tipOf(bar.dataset.bar); if (!data) return;
        const r = bar.getBoundingClientRect();
        patch({ tip: { id: data.id, x: r.left, y: r.bottom + 6, top: r.top, data } });
      }, delay);
    };
    const onOver = (e) => { const bar = e.target.closest && e.target.closest('[data-bar]'); if (bar && !bar.contains(e.relatedTarget)) showTip(bar, 260); };
    const onOut = (e) => { const bar = e.target.closest && e.target.closest('[data-bar]'); if (bar && !bar.contains(e.relatedTarget)) clearTip(); };
    const onFocus = (e) => { const bar = e.target.closest && e.target.closest('[data-bar]'); if (bar) showTip(bar, 0); };
    const onBlur = (e) => { const bar = e.target.closest && e.target.closest('[data-bar]'); if (bar) clearTip(); };

    // ---------------------------------------------------------------- context menus
    const openMenu = (o) => { clearTip(); patch({ menu: { ...o, sub: null } }); };
    const onCtx = (e) => {
      const ed = edit(); if (!ed || e.defaultPrevented) return; // a menu of the quick-access layer (several rows selected) already answered
      if (e.target.closest('[data-testid="gantt-scale"],[data-diagram-pane]')) return; // the time-scale menu keeps its own
      const base = { x: e.clientX, y: e.clientY };
      if (e.target.closest('[data-testid="gantt-over-bar"]')) return; // a red bar of the overloads pane opens its own report menu
      const bar = e.target.closest('[data-bar]');
      if (bar) { e.preventDefault(); ed.select(bar.dataset.bar); openMenu({ ...base, kind: 'bar', id: bar.dataset.bar }); return; }
      const head = e.target.closest('[data-colkey]');
      if (head) { e.preventDefault(); openMenu({ ...base, kind: 'column', col: head.dataset.colkey, hideable: head.dataset.hideable === '1' }); return; }
      const rowCell = e.target.closest('[data-testid^="gt-row-"][data-aid]');
      if (rowCell) {
        e.preventDefault(); ed.select(rowCell.dataset.aid);
        const cell = e.target.closest('[data-ckey],[data-testid^="gt-cell-"]'), col = cell ? cell.dataset.ckey || String(cell.dataset.testid).slice(8) : null;
        openMenu({ ...base, kind: 'row', id: rowCell.dataset.aid, col });
        return;
      }
      const grp = e.target.closest('[data-gkey]');
      if (grp && e.target.closest('[data-gt-table]')) { e.preventDefault(); openMenu({ ...base, kind: 'group', gkey: grp.dataset.gkey }); return; }
      const cv = vRef.current, r = rectOf(), x = e.clientX - r.left - cv.gtTableW;
      if (x >= 0 && !e.target.closest('[data-gt-table]')) {
        e.preventDefault();
        const act = e.target.closest('[data-aid]');
        openMenu({ ...base, kind: 'area', day: x / cv.gtPpd, wbs: grp ? grp.dataset.gkey : act ? act.dataset.wbs || undefined : undefined, id: act ? act.dataset.aid : undefined });
      }
    };

    // ---------------------------------------------------------------- keyboard on a focused bar
    const onKey = (e) => {
      const t = e.target; if (!t || !t.closest) return;
      const bar = t.closest('[data-bar]'); if (!bar || !el.contains(bar)) return;
      const ed = edit(); if (!ed) return;
      const id = bar.dataset.bar;
      if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') { e.preventDefault(); const r = bar.getBoundingClientRect(); ed.select(id); openMenu({ x: r.left + 8, y: r.bottom, kind: 'bar', id }); return; }
      if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); ed.openProps(id); return; }
      if (e.key === 'Delete') { e.preventDefault(); const r = ed.commitDelete(id); if (!r.ok) say(r.text); return; }
      if (e.key === 'Insert') { e.preventDefault(); const r = ed.commitNewAfter(id); if (!r.ok) say(r.text); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); ed.copyRow(id); }
      // the keys the menus show: Ctrl+X cut, Ctrl+V paste after the focused bar, Ctrl+D fill (the duration of the row above)
      else if ((e.ctrlKey || e.metaKey) && 'xvd'.includes(e.key.toLowerCase())) {
        e.preventDefault();
        const k = e.key.toLowerCase(), order = [...el.querySelectorAll('[data-testid^="gt-row-"][data-aid]')].map(n => n.dataset.aid);
        Promise.resolve(k === 'x' ? ed.commitCut(id) : k === 'v' ? ed.commitPaste(id) : ed.commitFill(id, 'dur', 'row', order)).then((r) => { if (!r.ok) say(r.text); else if (r.label) say(r.label, 'ok'); });
      }
    };

    // F53: a click on a Start or Finish cell opens the "Why?" trace of that date (gantt.whyClick)
    const onCell = (e) => {
      const cv = vRef.current; if (!cv || !cv.gtWhyClick || !cv.gtWhyOpen || e.button !== 0) return;
      const cell = e.target.closest && e.target.closest('[data-testid="gt-cell-sd"],[data-testid="gt-cell-fd"]'); if (!cell) return;
      const row = cell.closest('[data-testid^="gt-row-"][data-aid]'); if (!row) return;
      cv.gtWhyOpen(row.dataset.aid, cell.dataset.testid === 'gt-cell-fd' ? 'finish' : 'start');
    };
    const onPick = (e) => { // the cell last clicked is the target of the ribbon's Fill down
      const ed = edit(), cell = e.button === 0 && e.target.closest && e.target.closest('[data-ckey],[data-testid^="gt-cell-"]'), row = cell && cell.closest('[data-testid^="gt-row-"][data-aid]');
      if (ed && row) ed.setFillCell({ id: row.dataset.aid, col: cell.dataset.ckey || String(cell.dataset.testid).slice(8) });
    };
    el.addEventListener('click', onPick);
    el.addEventListener('click', onCell);
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('dblclick', onDbl);
    el.addEventListener('contextmenu', onCtx);
    el.addEventListener('mouseover', onOver);
    el.addEventListener('mouseout', onOut);
    el.addEventListener('focusin', onFocus);
    el.addEventListener('focusout', onBlur);
    el.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('click', onCell); el.removeEventListener('click', onPick); el.removeEventListener('pointerdown', onDown); el.removeEventListener('dblclick', onDbl); el.removeEventListener('contextmenu', onCtx);
      el.removeEventListener('mouseover', onOver); el.removeEventListener('mouseout', onOut); el.removeEventListener('focusin', onFocus);
      el.removeEventListener('focusout', onBlur); el.removeEventListener('keydown', onKey);
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('keydown', onEsc, true);
      clearTimeout(tipTimer.current); clearTimeout(msgTimer.current); cancelAnimationFrame(raf.current);
      document.body.classList.remove('gt-dragging', 'gt-linking', 'gt-forbidden');
    };
  }, [host]); // eslint-disable-line react-hooks/exhaustive-deps

  // Esc closes the menu, the tip and a pending link
  React.useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      const s = stRef.current;
      const edApi = vRef.current.gtEdit; // Esc first cancels a scan in flight: the menu is usually already closed by then
      if (edApi && edApi.scanBusy && edApi.scanBusy()) { const r = edApi.cancelScan(); if (r && r.ok) say(r.text); }
      if (s.menu || s.net || s.cell || s.colFilter || s.armed || s.tip) { patch({ menu: null, net: null, cell: null, colFilter: null, armed: null, tip: null }); document.body.classList.remove('gt-linking'); }
    };
    const onDown = (e) => {
      if (stRef.current.menu && !(e.target.closest && e.target.closest('.gt-menu'))) patch({ menu: null });
      if (stRef.current.colFilter && !(e.target.closest && e.target.closest('.gt-col-filter'))) patch({ colFilter: null });
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown, true); };
  }, []);

  const ed = v.gtEdit;
  if (!ed) return null;
  const hr = host.current ? host.current.getBoundingClientRect() : { left: 0, top: 0 };

  // ------------------------------------------------------------------ context menu: items and what each one does
  const run = (item, m) => {
    patch({ menu: null });
    const id = m.id;
    const fail = (r0) => Promise.resolve(r0).then((r) => { if (r && !r.ok) say(r.text); else if (r && (r.committed || r.label)) say(r.label, 'ok'); }); // a command may load its logic first (a promise)
    const target = id || ed.selectedId, order = () => [...(host.current ? host.current.querySelectorAll('[data-testid^="gt-row-"][data-aid]') : [])].map(n => n.dataset.aid);
    switch (item.id) {
      case 'props': if (id) ed.openProps(id); else if (m.kind === 'area' && ed.selectedId) ed.openProps(ed.selectedId); break;
      case 'newAfter': fail(ed.commitNewAfter(id)); break;
      case 'newHere': fail(ed.commitCreate(m.day, m.wbs)); break;
      case 'delete': fail(ed.commitDelete(id || ed.selectedId)); break;
      case 'copy': ed.copyRow(target); break;
      case 'cut': fail(ed.commitCut(target)); break;
      case 'paste': fail(ed.commitPaste(target)); break;
      case 'clear': fail(ed.commitClear(id, m.col)); break;
      case 'fill': fail(ed.commitFill(id, m.col, 'row', order())); break;
      case 'fillDown': if (target) fail(ed.commitFill(target, m.col, 'column', order())); else say(T('no_nosel')); break;
      case 'filterValue':
        if (m.kind === 'column' && ed.colValues) {
          say(T('filtering'));
          Promise.resolve(ed.colValues(m.col)).then((r) => {
            if (!r || !r.ok) { if (r && r.text) say(r.text); return; }
            patch({ msg: null, colFilter: { x: m.x, y: m.y, col: m.col, label: r.label, values: r.values, total: r.total, q: '' } });
          });
        } else if (target) { say(T('filtering')); fail(ed.filterValue(target, m.col)); } else say(T('no_nosel'));
        break;
      case 'editCell': if (ed.cellKey(m.col) === 'start') patch({ net: { id, x: m.x, y: m.y } }); else Promise.resolve(ed.cellText(id, m.col)).then(text => patch({ cell: { id, col: m.col, x: m.x, y: m.y, text } })); break;
      case 'newPhase': fail(ed.commitNewPhase({ id, wbs: m.wbs })); break;
      case 'exclude': fail(ed.commitExclude(target)); break;
      case 'enclose': fail(ed.commitEnclose(target)); break;
      case 'addPerf': fail(ed.commitAddPerf(target)); break;
      case 'payment': ed.openFeature('F73', {}); break;
      case 'setNet': patch({ net: { id, x: m.x, y: m.y } }); break;
      case 'removePred': case 'removeSucc': break;
      case 'autofit': ed.autofitCol(m.col); break; // the menu item fits this column; the divider's double-click fits them all
      case 'hide': ed.hideCol(m.col); break;
      case 'sortAsc': ed.sortBy(m.col, 'asc'); break;
      case 'sortDesc': ed.sortBy(m.col, 'desc'); break;
      case 'columns': if (onColumns) onColumns(m.col); break;
      case 'toggleGroup': ed.toggleGroup(m.gkey); break;
      case 'openDiagrams': ed.openFeature('F55', { id }); break;
      case 'openTrace': case 'why': { const wid = id || ed.selectedId; if (wid) ed.openWhy(wid, 'start'); break; }
      case 'openFloat': ed.openFeature('F06', {}); break;
      case 'openLoB': ed.openFeature('F72', {}); break;
      case 'colorCrit': ed.setView('colorPreset', 'criticality'); break;
      case 'colorFloat': ed.setView('colorPreset', 'float'); break;
      case 'colorWbs': ed.setView('colorPreset', 'wbs'); break;
      case 'colorRes': ed.setView('colorPreset', 'resource'); break;
      case 'colorNone': ed.setView('colorPreset', 'none'); break;
      case 'filterNone': ed.setView('openFilter', 'none'); break;
      case 'filterNoPred': ed.setView('openFilter', 'noPred'); break;
      case 'filterNoSucc': ed.setView('openFilter', 'noSucc'); break;
      default:
        if (/^linkFrom(FS|SS|FF|SF)$/.test(item.id)) { patch({ armed: { from: id, type: item.id.slice(-2), reverse: false } }); document.body.classList.add('gt-linking'); }
        else if (item.id === 'linkTo') { patch({ armed: { from: id, type: 'FS', reverse: true } }); document.body.classList.add('gt-linking'); }
        else if (item.ext) ed.openFeature(item.ext, { activity: id }); // PLG-011: an extension command opens on this activity
        else if (item.id.startsWith('rm:')) { const [f, t] = item.id.slice(3).split('>'); fail(ed.commitUnlink(f, t)); }
    }
  };

  const itemsFor = (m) => {
    const raw = ed.menuFor(m.kind, { id: m.id, columnKey: m.col, hideable: m.hideable, cellKey: m.kind === 'row' ? ed.cellKey(m.col) : undefined });
    const fix = (it) => {
      if (it.id === 'filterValue' && ed.scanBusy && ed.scanBusy()) it = { ...it, disabled: 'busy' }; // a scan in flight waits; Esc cancels
      if (it.id === 'link' && it.sub) return { ...it, sub: it.sub.map(fix) };
      if (it.id !== 'removeLinks') return it;
      const L = ed.linksOf(m.id);
      const sub = [...L.preds.map(l => ({ id: 'rm:' + l.from + '>' + l.to, label: T('rm_pred', { id: l.from, type: l.type }) })), ...L.succs.map(l => ({ id: 'rm:' + l.from + '>' + l.to, label: T('rm_succ', { id: l.to, type: l.type }) }))];
      return { ...it, sub: sub.map(s => (it.disabled ? { ...s, disabled: it.disabled } : s)) };
    };
    return raw.map(fix);
  };
  const label = (it) => it.label || T('m_' + it.id.toLowerCase());

  const renderItems = (items, m, depth = 0) => items.map((it, i) => {
    if (it.sep) return <div key={'s' + i} className="sep" />;
    const off = !!it.disabled;
    return (
      // taste-ignore U02 menu item is role=menuitem, not a button
      <div key={it.id} className={'mi' + (off ? ' off' : '') + (it.danger ? ' danger' : '')} role="menuitem" tabIndex={-1} aria-disabled={off || undefined} aria-haspopup={it.sub && it.sub.length ? 'menu' : undefined} data-testid={'gt-menu-' + it.id}
        title={off ? T('reason_' + it.disabled) : undefined}
        onClick={(e) => { e.stopPropagation(); if (off || (it.sub && it.sub.length)) return; run(it, m); }}>
        <span>{label(it)}</span>
        {it.hotkey ? <span className="hk">{it.hotkey}</span> : null}
        {it.sub && it.sub.length ? <><span className="hk">▸</span><div className="gt-menu sub" role="menu">{renderItems(it.sub, m, depth + 1)}</div></> : null}
      </div>
    );
  });

  // QA-16: Up / Down / Home / End move inside one menu level, Right or Enter opens a submenu, Left goes back up, Enter / Space run the item,
  // Esc closes (the window listener below), Tab closes too so focus never wanders behind an open menu
  const menuKey = (e) => {
    const cur = e.target.closest && e.target.closest('[role="menuitem"]'); if (!cur) return;
    const level = cur.parentElement, items = [...level.children].filter(n => n.getAttribute('role') === 'menuitem');
    const i = items.indexOf(cur), subOf = (n) => n.querySelector(':scope > .sub');
    const move = (j) => { e.preventDefault(); e.stopPropagation(); if (items.length) items[(j + items.length) % items.length].focus(); };
    switch (e.key) {
      case 'ArrowDown': move(i + 1); return;
      case 'ArrowUp': move(i - 1); return;
      case 'Home': move(0); return;
      case 'End': move(items.length - 1); return;
      case 'ArrowRight': case 'Enter': case ' ': {
        const sub = subOf(cur);
        if (sub) { e.preventDefault(); e.stopPropagation(); const f = sub.querySelector(':scope > [role="menuitem"]'); if (f) f.focus(); return; }
        if (e.key === 'ArrowRight') return;
        e.preventDefault(); e.stopPropagation(); cur.click(); return;
      }
      case 'ArrowLeft': { const up = level.classList.contains('sub') ? level.closest('[role="menuitem"]') : null; if (up) { e.preventDefault(); e.stopPropagation(); up.focus(); } return; }
      case 'Tab': e.preventDefault(); patch({ menu: null }); return;
      default:
    }
  };

  const fail2 = (r) => { if (r && !r.ok) say(r.text); else if (r && (r.committed || r.label)) say(r.label, 'ok'); };
  const tip = st.tip;
  return (
    <>
      <style>{CSS}</style>
      {st.ghost ? <div data-testid="gantt-ghost" style={{ position: 'absolute', left: st.ghost.x, top: st.ghost.y, width: st.ghost.w, height: st.ghost.h, border: '1.5px dashed var(--line-2)', borderRadius: 2, background: 'color-mix(in srgb, var(--muted) 28%, transparent)', zIndex: 8, pointerEvents: 'none', boxSizing: 'border-box' }} /> : null}
      {st.link ? (
        <svg style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', zIndex: 31, pointerEvents: 'none', overflow: 'visible' }}>
          <line data-testid="gantt-linkline" x1={st.link.x1} y1={st.link.y1} x2={st.link.x2} y2={st.link.y2} stroke={st.link.forbidden ? 'var(--bad)' : 'var(--ok)'} strokeWidth="2" strokeDasharray="5 3" />
          <circle cx={st.link.x2} cy={st.link.y2} r="4" fill={st.link.forbidden ? 'var(--bad)' : 'var(--ok)'} />
        </svg>
      ) : null}
      {st.dtip ? <div data-testid="gantt-dragtip" style={{ position: 'fixed', left: clampX(st.dtip.x, 260), top: clampY(st.dtip.y, 40), zIndex: 90, maxWidth: 300, padding: '5px 9px', borderRadius: 7, fontSize: 11.5, background: st.dtip.bad ? 'var(--bad-soft)' : 'var(--ink)', color: st.dtip.bad ? 'var(--bad-ink)' : 'var(--on-ink)', boxShadow: '0 4px 14px color-mix(in srgb, var(--ink) 25%, transparent)', pointerEvents: 'none', whiteSpace: 'normal' }}>{st.dtip.text}</div> : null}
      {tip ? (
        <div role="tooltip" data-testid="gantt-tip" style={{ position: 'fixed', left: clampX(tip.x, 280), top: tip.y + 190 > (typeof window !== 'undefined' ? window.innerHeight : 800) ? Math.max(8, tip.top - 190) : tip.y, zIndex: 85, width: 270, maxHeight: 360, overflow: 'hidden', padding: '8px 12px', borderRadius: 9, background: 'var(--surface)', border: '1px solid var(--line-2)', boxShadow: '0 8px 26px color-mix(in srgb, var(--ink) 28%, transparent)', pointerEvents: 'none', fontSize: 11.5, color: 'var(--text)' }}>
          <div style={{ fontWeight: 700, fontSize: 12.5, marginBottom: 5, color: tip.data.crit ? 'var(--bad-ink)' : 'var(--text)' }}>{tip.data.title}</div>
          {tip.data.fields.filter(f => f.k !== 'name' && f.k !== 'id').map(f => (
            <div key={f.k} style={{ display: 'flex', gap: 8, padding: '1.5px 0' }}><span style={{ width: 82, flex: 'none', fontFamily: mono, fontSize: 9, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)', paddingTop: 2 }}>{f.label}</span><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{f.value}</span></div>
          ))}
        </div>
      ) : null}
      {st.msg ? <div data-testid="gantt-msg" role="status" style={{ position: 'fixed', right: 24, top: 150, zIndex: 88, maxWidth: 360, padding: '9px 13px', borderRadius: 9, fontSize: 12, lineHeight: 1.4, background: st.msg.tone === 'ok' ? 'var(--ok-soft)' : 'var(--bad-soft)', color: st.msg.tone === 'ok' ? 'var(--ok-ink)' : 'var(--bad-ink)', border: '1px solid ' + (st.msg.tone === 'ok' ? 'var(--ok)' : 'var(--bad)'), boxShadow: '0 6px 20px color-mix(in srgb, var(--ink) 22%, transparent)' }}>{st.msg.text}</div> : null}
      {st.armed ? <div data-testid="gantt-armed" style={{ position: 'sticky', top: 50, left: v.gtTableW + 12, zIndex: 40, width: 'fit-content', margin: '4px 0 0 ' + (v.gtTableW + 12) + 'px', padding: '5px 10px', borderRadius: 7, background: 'var(--ink)', color: 'var(--on-ink)', fontSize: 11.5 }}>{T(st.armed.reverse ? 'armed_to' : 'armed', { id: st.armed.from, type: st.armed.type })}</div> : null}
      {st.menu ? (() => {
        const m = st.menu, items = itemsFor(m), viewer = ed.role === 'viewer';
        return (
          <div ref={menuRef} className="gt-menu" role="menu" data-testid={'gt-menu-' + m.kind} style={{ left: clampX(m.x, 220), top: clampY(m.y, 40 + items.length * 30) }} onContextMenu={e => e.preventDefault()} onKeyDown={menuKey}>
            {renderItems(items, m)}
            {viewer ? <div style={{ margin: '4px 8px 2px', padding: '6px 4px 2px', borderTop: '1px solid var(--line)', fontSize: 10.5, color: 'var(--muted)', maxWidth: 240, whiteSpace: 'normal' }} data-testid="gt-menu-viewer-note">{T('viewer_note')}</div> : null}
          </div>
        );
      })() : null}
      {st.cell ? (
        <form data-testid="gantt-cell-form" style={{ position: 'fixed', left: clampX(st.cell.x, 240), top: clampY(st.cell.y, 90), zIndex: 90, padding: 10, borderRadius: 9, background: 'var(--panel)', border: '1px solid var(--line-2)', boxShadow: '0 8px 26px color-mix(in srgb, var(--ink) 28%, transparent)', fontSize: 12 }}
          onSubmit={(e) => { e.preventDefault(); const r = ed.commitCell(st.cell.id, st.cell.col, e.currentTarget.elements.t.value); patch({ cell: null }); Promise.resolve(r).then(fail2); }}>
          <div style={{ marginBottom: 6, fontWeight: 600 }}>{T('cell_title', { id: st.cell.id })}</div>
          {st.cell.text == null ? <div data-testid="gantt-cell-nope" style={{ maxWidth: 220, color: 'var(--bad-ink)' }}>{T('no_cell', { why: '', id: st.cell.id })}</div> : <input name="t" data-testid="gantt-cell-input" autoFocus defaultValue={st.cell.text} style={{ font: 'inherit', padding: '4px 6px', border: '1px solid var(--line-2)', borderRadius: 5, width: 200 }} />}
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>{st.cell.text == null ? null : <button type="submit" className="btn ink" data-testid="gantt-cell-ok" style={{ padding: '4px 10px' }}>{T('net_set')}</button>}<button type="button" className="btn" style={{ padding: '4px 10px' }} onClick={() => patch({ cell: null })}>{T('cancel')}</button></div>
        </form>
      ) : null}
      {st.net ? (
        <form data-testid="gantt-net-form" style={{ position: 'fixed', left: clampX(st.net.x, 240), top: clampY(st.net.y, 90), zIndex: 90, padding: 10, borderRadius: 9, background: 'var(--panel)', border: '1px solid var(--line-2)', boxShadow: '0 8px 26px color-mix(in srgb, var(--ink) 28%, transparent)', fontSize: 12 }}
          onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget.elements.d.value; if (f) { const r = ed.commitNet(st.net.id, ed.dayOfIso(f)); patch({ net: null }); if (!r.ok) say(r.text); } }}>
          <div style={{ marginBottom: 6, fontWeight: 600 }}>{T('net_title', { id: st.net.id })}</div>
          <input name="d" type="date" data-testid="gantt-net-date" autoFocus defaultValue={ed.isoOfDay(ed.startOfDay(st.net.id))} style={{ font: 'inherit', padding: '4px 6px', border: '1px solid var(--line-2)', borderRadius: 5 }} />
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}><button type="submit" className="btn ink" data-testid="gantt-net-ok" style={{ padding: '4px 10px' }}>{T('net_set')}</button><button type="button" className="btn" style={{ padding: '4px 10px' }} onClick={() => patch({ net: null })}>{T('cancel')}</button></div>
        </form>
      ) : null}
      {st.colFilter ? (() => {
        const cf = st.colFilter;
        const ql = (cf.q || '').trim().toLowerCase();
        const filtered = ql ? cf.values.filter(v => (v.value === '' ? '(empty)' : v.value).toLowerCase().includes(ql)) : cf.values;
        const shown = filtered.slice(0, 150);
        const allIds = ql ? filtered.flatMap(v => v.ids) : [];
        const pick = (val, ids, mode = 'eq') => {
          patch({ colFilter: null });
          fail2(ed.applyFilterValue(cf.label, val, ids, mode));
        };
        return (
          <div className="gt-col-filter" data-testid="gt-col-filter" role="dialog" aria-label={T('m_filtervalue') + ': ' + cf.label}
            style={{ position: 'fixed', left: clampX(cf.x, 280), top: clampY(cf.y, 340), zIndex: 92, width: 270, maxHeight: 340, display: 'flex', flexDirection: 'column', borderRadius: 9, background: 'var(--panel)', border: '1px solid var(--line-2)', boxShadow: '0 10px 28px color-mix(in srgb, var(--ink) 28%, transparent)', fontSize: 12, color: 'var(--text)', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px 6px', borderBottom: '1px solid var(--line)', fontWeight: 600 }}>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cf.label} ({cf.values.length})</span>
              <button type="button" className="btn sm" data-testid="gt-col-filter-close" aria-label={T('cancel')} style={{ padding: '1px 6px' }} onClick={() => patch({ colFilter: null })}>×</button>
            </div>
            <div style={{ padding: '6px 8px', borderBottom: '1px solid var(--line)' }}>
              <input data-testid="gt-col-filter-search" autoFocus value={cf.q} placeholder={T('m_filtervalue') + '…'}
                onChange={e => patch({ colFilter: { ...cf, q: e.target.value } })}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (filtered.length === 1) pick(filtered[0].value, filtered[0].ids);
                    else if (ql && allIds.length) pick(cf.q.trim(), allIds, 'contains');
                    else if (filtered.length) pick(filtered[0].value, filtered[0].ids);
                  }
                }}
                style={{ width: '100%', boxSizing: 'border-box', fontFamily: 'inherit', fontSize: 12, padding: '4px 7px', border: '1px solid var(--line-2)', borderRadius: 5, background: 'var(--surface)', color: 'var(--text)' }} />
              {ql && allIds.length > 0 && filtered.length > 1 ? (
                <button type="button" className="btn sm ink" data-testid="gt-col-filter-contains" style={{ width: '100%', marginTop: 5, justifyContent: 'center' }} onClick={() => pick(cf.q.trim(), allIds, 'contains')}>
                  {cf.label} ~ “{cf.q.trim()}” ({allIds.length})
                </button>
              ) : null}
            </div>
            <div style={{ overflowY: 'auto', maxHeight: 230, padding: '4px 0' }}>
              {shown.length ? shown.map((v, idx) => (
                <button key={idx} type="button" data-testid="gt-col-filter-item" data-val={v.value}
                  onClick={() => pick(v.value, v.ids)}
                  style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '5px 10px', border: 0, background: 'transparent', color: 'var(--text)', cursor: 'pointer', textAlign: 'start', fontFamily: 'inherit', fontSize: 12 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', opacity: v.value === '' ? 0.65 : 1 }}>{v.value === '' ? '(empty)' : v.value}</span>
                  <span style={{ flex: 'none', fontFamily: mono, fontSize: 10.5, color: 'var(--muted)' }}>{v.count}</span>
                </button>
              )) : <div style={{ padding: '10px', color: 'var(--muted)', textAlign: 'center' }}>—</div>}
              {filtered.length > shown.length ? <div style={{ padding: '4px 10px', fontSize: 10.5, color: 'var(--muted)' }}>+{filtered.length - shown.length}…</div> : null}
            </div>
          </div>
        );
      })() : null}
    </>
  );
}
