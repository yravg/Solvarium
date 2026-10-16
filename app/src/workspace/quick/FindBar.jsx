// Find and replace bar (U06 SP-UX-06-03 + Spider F7 / Ctrl+F): matches are counted ("3 of 7"), marked in every row, Enter / F3 steps
// to the next one (Shift+Enter / Shift+F3 the previous) and the Gantt scrolls to it. Scope: names, ids or both. Replace changes the
// activity names (one undo step, through the one commit path).
import React, { useEffect, useRef } from 'react';
import { tr } from '../../i18n/index.js';
import { getQuick } from '../logic/quick.js';
import { replaceNames } from '../logic/selectionOps.js';
import { runOp, revealActivity } from '../logic/appOps.js';

export default function FindBar({ app, matches, onClose }) {
  const q = getQuick(), f = q.get().find;
  const inp = useRef(null);
  useEffect(() => { if (inp.current) { inp.current.focus(); inp.current.select(); } }, []);
  const n = matches.length, i = n ? ((f.i % n) + n) % n : 0;
  const step = (d) => { if (!n) return; const next = ((i + d) % n + n) % n; q.find({ i: next }); revealActivity(app, matches[next], { tab: app.state.tab === 'data' ? 'data' : 'gantt' }); };
  // the first match is shown as soon as the query yields one
  useEffect(() => { if (n && f.q) revealActivity(app, matches[i], { tab: app.state.tab === 'data' ? 'data' : 'gantt' }); }, [f.q, f.scope, f.restrict, f.caseSensitive, n]);
  useEffect(() => { q.hooks.findStep = step; return () => { if (q.hooks.findStep === step) delete q.hooks.findStep; }; });
  const onKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
  };
  const replaceAll = (only) => runOp(app, tr('ws.q.replace_label'), p => replaceNames(p, f.q, f.repl, only, { restrict: f.restrict, caseSensitive: f.caseSensitive }));
  const th = (k) => tr('ws.hwd.' + k);
  return (
    <div className="wq-find" role="search" aria-label={tr('ws.q.find')} data-testid="wq-find" onKeyDown={onKey}>
      <input ref={inp} value={f.q} onChange={e => q.find({ q: e.target.value, i: 0 })} placeholder={tr('ws.q.find_ph')} aria-label={tr('ws.q.find_ph')} data-testid="wq-find-input" />
      <span className="cnt" data-testid="wq-find-count" aria-live="polite">{f.q ? (n ? tr('ws.q.find_n', { i: i + 1, n }) : tr('ws.q.find_zero')) : ''}</span>
      <button type="button" className="ib" data-testid="wq-find-prev" aria-label={tr('ws.q.find_prev')} title={tr('ws.q.find_prev') + ' (Shift+F3)'} disabled={!n} onClick={() => step(-1)}>&#9650;</button>
      <button type="button" className="ib" data-testid="wq-find-next" aria-label={tr('ws.q.find_next')} title={tr('ws.q.find_next') + ' (F3)'} disabled={!n} onClick={() => step(1)}>&#9660;</button>
      <select value={f.scope} onChange={e => q.find({ scope: e.target.value, i: 0 })} aria-label={tr('ws.q.find_scope')} data-testid="wq-find-scope">
        <option value="both">{tr('ws.q.scope_both')}</option><option value="names">{tr('ws.q.scope_names')}</option><option value="ids">{tr('ws.q.scope_ids')}</option>
      </select>
      <select value={f.restrict} onChange={e => q.find({ restrict: e.target.value, i: 0 })} aria-label={th('sr_restrict')} data-testid="wq-find-restrict">
        <option value="none">{th('sr_none')}</option><option value="begin">{th('sr_begin')}</option><option value="word">{th('sr_word')}</option>
      </select>
      <label className="cnt"><input type="checkbox" checked={!!f.caseSensitive} onChange={e => q.find({ caseSensitive: e.target.checked, i: 0 })} data-testid="wq-find-case" /> {th('sr_case')}</label>
      <button type="button" className={'ib txt' + (f.showRepl ? ' on' : '')} data-testid="wq-find-replace-toggle" aria-expanded={f.showRepl ? 'true' : 'false'} onClick={() => q.find({ showRepl: !f.showRepl })}>{tr('ws.q.replace')}</button>
      {f.showRepl ? (
        <span className="repl">
          <input value={f.repl} onChange={e => q.find({ repl: e.target.value })} placeholder={tr('ws.q.replace_ph')} aria-label={tr('ws.q.replace_ph')} data-testid="wq-find-repl" />
          <button type="button" className="btn sm" data-testid="wq-find-replace-one" disabled={!n || f.scope === 'ids'} onClick={() => replaceAll([matches[i]])}>{tr('ws.q.replace_one')}</button>
          <button type="button" className="btn sm" data-testid="wq-find-replace-all" disabled={!n || f.scope === 'ids'} onClick={() => replaceAll(matches)}>{tr('ws.q.replace_all')}</button>
        </span>
      ) : null}
      <button type="button" className="ib" data-testid="wq-find-close" aria-label={tr('ws.q.close')} title="Esc" onClick={onClose}>&times;</button>
    </div>
  );
}
