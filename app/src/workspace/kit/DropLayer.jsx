// Drag and drop everywhere (U07). One layer of document listeners over the native drag and drop the app already uses (NavBody, the rails): Gantt rows are
// draggable, resource chips drop on rows and bars, rows drop between rows and on phase rows, rows drop as #mentions into Notes and the Agent composer, and a
// file dropped on the window is checked before the importer sees it. The rules are logic/dnd.js; every accepted drop is ONE api.commit (one undo step, the
// toast offers Undo for 8 s); Esc cancels natively (the browser drops nothing and fires dragend). Forbidden drops keep the not-allowed cursor and say why.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import * as DN from '../logic/dnd.js';
import { mentionText } from '../logic/quickEdit.js';
import { setDrag, getDrag, clearDrag } from './dndState.js';
import { tr } from '../../i18n/index.js';

const ROW = '[data-gt-table][data-aid]';
const isText = (el) => !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(text|search)$/.test(el.type)) || el.isContentEditable);

function insertText(el, text, x, y) {
  if (el.isContentEditable) {
    el.focus();
    const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    if (r && el.contains(r.startContainer)) { const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
    document.execCommand('insertText', false, text);
    return;
  }
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, 'value').set;
  const a = el.selectionStart == null ? el.value.length : el.selectionStart, b = el.selectionEnd == null ? a : el.selectionEnd;
  set.call(el, el.value.slice(0, a) + text + el.value.slice(b));
  el.selectionStart = el.selectionEnd = a + text.length;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export default function DropLayer({ app }) {
  const [lab, setLab] = useState(null), [line, setLine] = useState(null);
  useEffect(() => {
    const api = app.wsApi();
    let hot = null;
    const mark = (el, cls) => { if (hot && hot.el === el && hot.cls === cls) return; unmark(); if (el) { el.classList.add(cls); hot = { el, cls }; } };
    const unmark = () => { if (hot) { hot.el.classList.remove(hot.cls); hot = null; } };
    const reset = () => { unmark(); setLab(null); setLine(null); clearDrag(); };
    const role = () => api.role();
    const txt = (key, vals) => tr('ws.dnd.' + key, vals);

    // ---- sources: Gantt table rows are draggable while the Gantt shows (an attribute, so the Gantt render is untouched)
    const arm = () => { if (app.state.tab !== 'gantt') return; document.querySelectorAll(ROW + ':not([data-kit-drag])').forEach(el => { if (role() !== 'viewer') { el.draggable = true; el.setAttribute('data-kit-drag', '1'); } }); };
    let raf = 0; const kick = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; arm(); }); };
    arm();
    const mo = new MutationObserver(kick); mo.observe(document.body, { childList: true, subtree: true });
    const onStart = (e) => {
      const chip = e.target.closest && e.target.closest('[data-res]');
      if (chip && chip.closest('.kit-quickbar')) { setDrag({ kind: 'res', id: chip.getAttribute('data-res') }); return; }
      const row = e.target.closest && e.target.closest(ROW);
      if (!row) return;
      const aid = row.getAttribute('data-aid'), sel = api.selection(), ids = sel.includes(aid) ? sel : [aid];
      e.dataTransfer.setData(DN.MIME.row, JSON.stringify(ids)); e.dataTransfer.setData('text/plain', mentionText(ids));
      e.dataTransfer.effectAllowed = 'copyMove';
      setDrag({ kind: 'row', ids });
    };

    // ---- targets
    const targetRow = (e) => {
      const r = e.target.closest && e.target.closest('[data-aid]'), g = e.target.closest && e.target.closest('[data-gkey]');
      if (g && !(r && g.contains(r))) return { phase: g.getAttribute('data-gkey'), el: g };
      if (r) { const b = r.getBoundingClientRect(); return { id: r.getAttribute('data-aid'), el: r, after: e.clientY > b.top + b.height / 2, rect: b }; }
      return null;
    };
    const planFor = (e, d) => {
      const p = api.project(), mods = { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey };
      if (d.kind === 'res') {
        const bar = e.target.closest && e.target.closest('[data-bar]'), t = targetRow(e);
        const aid = bar ? bar.getAttribute('data-bar') : t && t.id;
        return { res: DN.resourceDrop(p, api.cpm(), aid || null, d.id, mods, { role: role() }), el: bar || (t && t.el), isRes: true };
      }
      const t = targetRow(e);
      if (!t) return null;
      const target = t.phase != null ? { kind: 'phase', wbs: t.phase } : { kind: 'row', id: t.id, after: t.after };
      return { row: DN.rowDrop(p, d.ids, target, mods, { role: role() }), el: t.el, rect: t.rect, phase: t.phase != null };
    };
    const rowText = (r) => {
      const t = r.text;
      if (r.mode === 'copy') return txt('row_copy', { id: t.ids.join(', ') });
      return txt(t.reparented ? 'row_reparent' : 'row_reorder', { id: t.ids.join(', '), from: t.from || txt('no_phase'), to: t.to || txt('no_phase'), after: t.after || '-', before: t.before || '-' });
    };
    const onOver = (e) => {
      const types = e.dataTransfer && e.dataTransfer.types ? [...e.dataTransfer.types] : [];
      const d = getDrag();
      if (types.includes(DN.MIME.row) && isText(e.target)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; mark(e.target, 'kit-drop-ok'); setLab({ x: e.clientX, y: e.clientY, text: txt('mention_here'), tone: 'ok' }); setLine(null); return; }
      if (!d || !(types.includes(DN.MIME.row) || types.includes(DN.MIME.res))) return;
      const pl = planFor(e, d);
      if (!pl) { reset(); setDrag(d); return; }
      if (pl.isRes) {
        const r = pl.res;
        if (!r.ok) { mark(pl.el, 'kit-drop-bad'); setLine(null); setLab({ x: e.clientX, y: e.clientY, text: txt('no_resource_' + r.reason), tone: 'bad' }); e.dataTransfer.dropEffect = 'none'; return; }
        e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; mark(pl.el, 'kit-drop-ok'); setLine(null);
        setLab({ x: e.clientX, y: e.clientY, tone: 'ok', text: txt(r.text.replace ? 'res_replace' : 'res_add', { res: r.text.res, n: r.text.units, aid: r.text.aid, name: r.text.name }) + ' · ' + txt('res_peak', { res: r.text.res, a: r.text.peakBefore, b: r.text.peakAfter, cap: r.text.cap }) + ' · ' + txt('res_over', { a: r.text.overBefore, b: r.text.overAfter }) });
        return;
      }
      const r = pl.row;
      if (!r.ok) { mark(pl.el, 'kit-drop-bad'); setLine(null); setLab({ x: e.clientX, y: e.clientY, text: txt('no_row_' + r.reason), tone: 'bad' }); e.dataTransfer.dropEffect = 'none'; return; }
      e.preventDefault(); e.dataTransfer.dropEffect = r.mode === 'copy' ? 'copy' : 'move';
      if (pl.phase) { mark(pl.el, 'kit-drop-ok'); setLine(null); } else { unmark(); const b = pl.rect; setLine({ x: b.left, y: (pl.el && e.clientY > b.top + b.height / 2) ? b.bottom : b.top, w: b.width }); }
      setLab({ x: e.clientX, y: e.clientY, tone: 'ok', text: rowText(r) + (r.mode === 'move' ? ' · ' + txt('wbs_only') : '') });
    };
    const onDrop = (e) => {
      const types = e.dataTransfer && e.dataTransfer.types ? [...e.dataTransfer.types] : [];
      const d = getDrag();
      if (types.includes(DN.MIME.row) && isText(e.target)) {
        e.preventDefault();
        let ids = []; try { ids = JSON.parse(e.dataTransfer.getData(DN.MIME.row) || '[]'); } catch { ids = []; }
        const t = mentionText(ids) + ' ';
        insertText(e.target, t, e.clientX, e.clientY);
        api.toast(txt('mention_done', { text: t.trim() }), 4000);
        reset(); return;
      }
      if (!d || !(types.includes(DN.MIME.row) || types.includes(DN.MIME.res))) return;
      const pl = planFor(e, d); reset();
      if (!pl) return;
      e.preventDefault();
      const r = pl.isRes ? pl.res : pl.row;
      if (!r.ok) { api.toast(txt((pl.isRes ? 'no_resource_' : 'no_row_') + r.reason)); return; }
      const res = api.commit(r.edited, r.label);
      if (!res.ok) { api.toast(res.error || tr('ws.q.no_solve')); return; }
      api.select(pl.isRes ? [pl.res.text.aid] : (r.ids || d.ids));
    };
    const onEnd = () => reset();
    // the label goes when the pointer leaves the window (a dragleave between elements is followed by the next dragover)
    const onLeave = (e) => { if (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth - 1 || e.clientY >= window.innerHeight - 1) { unmark(); setLab(null); setLine(null); } };

    // ---- a file on the window: the type is checked before the importer sees it; Shift opens it as a new project
    const onFile = (e) => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (!files || !files.length || (e.dataTransfer.types && ![...e.dataTransfer.types].includes('Files'))) return;
      const f = files[0], chk = DN.fileCheck(f.name);
      if (!chk.ok) {
        e.preventDefault(); e.stopImmediatePropagation();
        app.setState({ dropOver: false });
        api.toast(txt('no_file_type', { name: f.name, accepted: DN.ACCEPTED.join(' ') }), 7000);
        return;
      }
      if (e.shiftKey && app.importFile) { e.preventDefault(); e.stopImmediatePropagation(); app.setState({ dropOver: false }); app.importFile(f, { preview: true, toProject: true }); api.toast(txt('detected_new', { fmt: chk.fmt }), 5000); return; }
      api.toast(txt('detected', { fmt: chk.fmt }), 5000);
    };
    document.addEventListener('dragstart', onStart, true);
    document.addEventListener('dragover', onOver);
    document.addEventListener('dragenter', onOver); // the label shows as soon as the pointer enters a target, before the first dragover
    document.addEventListener('drop', onDrop);
    document.addEventListener('dragend', onEnd, true);
    document.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onFile, true);
    return () => {
      mo.disconnect(); if (raf) cancelAnimationFrame(raf); reset();
      document.removeEventListener('dragstart', onStart, true); document.removeEventListener('dragover', onOver); document.removeEventListener('dragenter', onOver); document.removeEventListener('drop', onDrop);
      document.removeEventListener('dragend', onEnd, true); document.removeEventListener('dragleave', onLeave); window.removeEventListener('drop', onFile, true);
      document.querySelectorAll('[data-kit-drag]').forEach(el => { el.draggable = false; el.removeAttribute('data-kit-drag'); });
    };
  }, []);
  return (
    <>
      {lab ? createPortal(<div className={'kit-droplabel ' + lab.tone} role="status" data-testid="kit-droplabel" style={{ left: Math.min(lab.x + 16, window.innerWidth - 340), top: lab.y + 18 }}>{lab.text}</div>, document.body) : null}
      {line ? createPortal(<div className="kit-insline" data-testid="kit-insline" style={{ left: line.x, top: line.y - 1, width: line.w }} />, document.body) : null}
    </>
  );
}
