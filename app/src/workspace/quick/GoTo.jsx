// Go to activity (U06 SP-UX-06-03, Ctrl+G): type an activity id, a name, a WBS name or a date; the best hit is previewed with its
// dates, float and criticality from the CPM the screens show; Enter jumps (selects, shows the Gantt, scrolls the row), Alt+Enter only
// selects. Recent activities from the navigation history are listed under an empty box.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { gotoSearch } from '../logic/selectionOps.js';
import { revealActivity, setSel } from '../logic/appOps.js';

export default function GoTo({ app, history, onClose }) {
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const inp = useRef(null);
  useEffect(() => { if (inp.current) inp.current.focus(); }, []);
  const p = app.project, cpm = app.cpmForView ? app.cpmForView() : app.baseline;
  const hits = useMemo(() => {
    if (!p) return [];
    if (q.trim()) return gotoSearch(p, q, cpm, app.state.startDate);
    const seen = new Set();
    return history.list().filter(e => e.kind === 'act' && e.id && !seen.has(e.id) && seen.add(e.id)).reverse().slice(0, 6).map(e => { const a = p.activities.find(x => x.id === e.id); return a ? { id: a.id, name: a.name, wbs: a.wbs || '', kind: 'recent' } : null; }).filter(Boolean);
  }, [q, p]);
  useEffect(() => setAt(0), [q]);
  const cur = hits[at] || null, act = cur && p ? p.activities.find(a => a.id === cur.id) : null;
  const unit = app.unit ? app.unit() : 'wd';
  const fd = (d) => (app.fmtDate ? app.fmtDate(d) : String(d));
  const go = (h, onlySelect) => { if (!h) return; onClose(); if (onlySelect) setSel(app, [h.id]); else revealActivity(app, h.id); };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt(a => Math.min(hits.length - 1, a + 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt(a => Math.max(0, a - 1)); } else if (e.key === 'Enter') { e.preventDefault(); go(hits[at], e.altKey); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
  };
  const tf = act && cpm && cpm.TF ? cpm.TF[act.id] : null;
  const crit = act && cpm && cpm.critical ? (cpm.critical.has ? cpm.critical.has(act.id) : !!cpm.critical[act.id]) : false;
  return (
    <div className="wq-scrim" data-testid="wq-goto-scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="wq-goto" role="dialog" aria-modal="true" aria-label={tr('ws.q.goto_title')} data-testid="wq-goto" onKeyDown={onKey}>
        <div className="wq-goto-top"><b>{tr('ws.q.goto_title')}</b><kbd>Esc</kbd></div>
        <input ref={inp} value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ws.q.goto_ph')} aria-label={tr('ws.q.goto_ph')} data-testid="wq-goto-input" />
        <div className="wq-goto-list" data-testid="wq-goto-list">
          {!hits.length ? <div className="wq-pal-empty" data-testid="wq-goto-none">{q.trim() ? tr('ws.q.goto_none', { q }) : tr('ws.q.goto_hint')}</div> : null}
          {hits.map((h, i) => (
            <div key={h.id} className={'wq-pal-row' + (i === at ? ' at' : '')} data-testid={'wq-goto-hit-' + h.id} onMouseMove={() => setAt(i)} onClick={() => go(h, false)} role="button" tabIndex={0} onKeyDown={keyActivate(() => go(h, false))}>
              <span className="id">{h.id}</span><span className="nm">{h.name}</span><span className="sp" /><span className="path">{h.wbs}</span>{i === at ? <kbd>Enter</kbd> : null}
            </div>
          ))}
        </div>
        {act ? (
          <div className="wq-goto-prev" data-testid="wq-goto-preview">
            <b>{act.id} {act.name}</b>
            <span>{tr('ws.q.prev_line', { dur: act.dur, unit, s: cpm && cpm.ES ? fd(cpm.ES[act.id]) : '', f: cpm && cpm.EF ? fd(Math.max(cpm.ES[act.id], cpm.EF[act.id] - 1)) : '' })}</span>
            <span>{tf != null ? tr('ws.q.prev_tf', { tf, state: crit ? tr('ws.q.critical') : tr('ws.q.not_critical') }) : ''}</span>
            <span>{tr('ws.q.prev_links', { n: (act.preds || []).length })}</span>
          </div>
        ) : null}
        <div className="wq-goto-foot"><span><kbd>Enter</kbd> {tr('ws.q.goto_go')}</span><span><kbd>Alt+Enter</kbd> {tr('ws.q.goto_select')}</span></div>
      </div>
    </div>
  );
}
