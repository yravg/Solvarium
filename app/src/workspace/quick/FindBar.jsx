// Find and replace bar (U06 SP-UX-06-03 + Spider F7 / Ctrl+F): matches are counted ("3 of 7"), marked in every row, Enter / F3 steps
// to the next one (Shift+Enter / Shift+F3 the previous) and the Gantt scrolls to it. Scope: names, ids or both. Replace changes the
// activity names (one undo step, through the one commit path).
import React, { useEffect, useRef } from 'react';
import { tr } from '../../i18n/index.js';
import { getQuick } from '../logic/quick.js';
import { replaceNames, findStart, findStepDir } from '../logic/selectionOps.js';
import { runOp, revealActivity } from '../logic/appOps.js';

const MAX_LIST = 200;

export default function FindBar({ app, matches, matchDetails = [], cursor = null, order = [], onClose }) {
  const q = getQuick(), f = q.get().find;
  const inp = useRef(null);
  useEffect(() => { if (inp.current) { inp.current.focus(); inp.current.select(); } }, []);
  // f.i counts steps from the start the Direction / From cursor options give; f.cur is the cursor row frozen when the search was (re)started
  const n = matches.length;
  const baseIdx = n ? findStart(matches, order, f.cur, f.dir, f.from) : 0;
  const i = n ? (((baseIdx + f.i) % n) + n) % n : 0;
  const curId = n ? matches[i] : null;
  const curMatch = n && matchDetails[i] ? matchDetails[i] : null;
  q.hooks.findCurrent = curId;
  const restart = (patch) => q.find({ ...patch, i: 0, cur: cursor });
  const targetTab = () => (app.state.tab === 'data' ? 'data' : 'gantt');
  const jumpTo = (idx, keepInpFocus = true) => {
    if (!n || idx < 0 || idx >= n) return;
    q.hooks.findCurrent = matches[idx];
    q.find({ i: idx - baseIdx });
    revealActivity(app, matches[idx], { tab: targetTab(), keepFocus: true });
    if (keepInpFocus && inp.current) inp.current.focus();
  };
  const step = (d) => {
    if (!n) return;
    const next = ((i + d) % n + n) % n;
    q.hooks.findCurrent = matches[next];
    q.find({ i: f.i + d });
    revealActivity(app, matches[next], { tab: targetTab(), keepFocus: true });
    if (inp.current) inp.current.focus();
  };
  // the first match is shown as soon as the query yields one
  useEffect(() => {
    if (n && f.q) {
      q.hooks.findCurrent = matches[i];
      revealActivity(app, matches[i], { tab: targetTab(), keepFocus: true });
    }
  }, [f.q, f.scope, f.restrict, f.caseSensitive, f.dir, f.from, n]);
  useEffect(() => { q.hooks.findStep = step; return () => { if (q.hooks.findStep === step) delete q.hooks.findStep; }; });
  const onKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); step(findStepDir(f.dir, e.shiftKey)); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
  };
  const replaceAll = (only) => runOp(app, tr('ws.q.replace_label'), p => replaceNames(p, f.q, f.repl, only, { restrict: f.restrict, caseSensitive: f.caseSensitive }));
  const th = (k) => tr('ws.hwd.' + k);
  const fldLabel = (fld) => tr('ws.q.fld_' + (fld || 'name'));
  const listed = f.showAll && n ? matchDetails.slice(0, MAX_LIST) : [];
  return (
    <div className="wq-find" role="search" aria-label={tr('ws.q.find')} data-testid="wq-find" onKeyDown={onKey}>
      <input ref={inp} value={f.q} onChange={e => restart({ q: e.target.value })} placeholder={tr('ws.q.find_ph')} aria-label={tr('ws.q.find_ph')} data-testid="wq-find-input" />
      <span className="cnt" data-testid="wq-find-count" aria-live="polite">{f.q ? (n ? tr('ws.q.find_n', { i: i + 1, n }) : tr('ws.q.find_zero')) : ''}</span>
      <button type="button" className="ib" data-testid="wq-find-prev" aria-label={tr('ws.q.find_prev')} title={tr('ws.q.find_prev') + ' (Shift+F3)'} disabled={!n} onClick={() => step(-1)}>&#9650;</button>
      <button type="button" className="ib" data-testid="wq-find-next" aria-label={tr('ws.q.find_next')} title={tr('ws.q.find_next') + ' (F3)'} disabled={!n} onClick={() => step(1)}>&#9660;</button>
      <select value={f.scope} onChange={e => restart({ scope: e.target.value })} aria-label={tr('ws.q.find_scope')} data-testid="wq-find-scope">
        <option value="both">{tr('ws.q.scope_both')}</option>
        <option value="all">{tr('ws.q.scope_all')}</option>
        <option value="names">{tr('ws.q.scope_names')}</option>
        <option value="ids">{tr('ws.q.scope_ids')}</option>
        <option value="wbs">{tr('ws.q.scope_wbs')}</option>
        <option value="dur">{tr('ws.q.scope_dur')}</option>
        <option value="code">{tr('ws.q.scope_code')}</option>
        <option value="cal">{tr('ws.q.scope_cal')}</option>
        <option value="notes">{tr('ws.q.scope_notes')}</option>
      </select>
      <select value={f.restrict} onChange={e => restart({ restrict: e.target.value })} aria-label={th('sr_restrict')} data-testid="wq-find-restrict">
        <option value="none">{th('sr_none')}</option><option value="begin">{th('sr_begin')}</option><option value="word">{th('sr_word')}</option>
      </select>
      <select value={f.dir} onChange={e => restart({ dir: e.target.value })} aria-label={th('sr_dir')} data-testid="wq-find-dir">
        <option value="fwd">{th('sr_fwd')}</option><option value="back">{th('sr_back')}</option>
      </select>
      <select value={f.from} onChange={e => restart({ from: e.target.value })} aria-label={th('sr_from')} data-testid="wq-find-from">
        <option value="all">{th('sr_entire')}</option><option value="cursor">{th('sr_cursor')}</option>
      </select>
      <label className="cnt"><input type="checkbox" checked={!!f.caseSensitive} onChange={e => restart({ caseSensitive: e.target.checked })} data-testid="wq-find-case" /> {th('sr_case')}</label>
      <button type="button" className={'ib txt' + (f.showAll ? ' on' : '')} data-testid="wq-find-all-toggle" aria-expanded={f.showAll ? 'true' : 'false'} disabled={!n} onClick={() => q.find({ showAll: !f.showAll })}>{tr('ws.q.find_all')}{n ? ' (' + n + ')' : ''}</button>
      <button type="button" className={'ib txt' + (f.showRepl ? ' on' : '')} data-testid="wq-find-replace-toggle" aria-expanded={f.showRepl ? 'true' : 'false'} onClick={() => q.find({ showRepl: !f.showRepl })}>{tr('ws.q.replace')}</button>
      {f.showRepl ? (
        <span className="repl">
          <input value={f.repl} onChange={e => q.find({ repl: e.target.value })} placeholder={tr('ws.q.replace_ph')} aria-label={tr('ws.q.replace_ph')} data-testid="wq-find-repl" />
          <button type="button" className="btn sm" data-testid="wq-find-replace-one" disabled={!n || f.scope === 'ids'} onClick={() => replaceAll([matches[i]])}>{tr('ws.q.replace_one')}</button>
          <button type="button" className="btn sm" data-testid="wq-find-replace-all" disabled={!n || f.scope === 'ids'} onClick={() => replaceAll(matches)}>{tr('ws.q.replace_all')}</button>
        </span>
      ) : null}
      <button type="button" className="ib" data-testid="wq-find-close" aria-label={tr('ws.q.close')} title="Esc" onClick={onClose}>&times;</button>
      {curMatch ? (
        <div className="wq-find-loc" data-testid="wq-find-loc">
          <span className="fld">{fldLabel(curMatch.field)}</span>
          <span className="wbs">{curMatch.wbs || '—'}</span>
        </div>
      ) : null}
      {f.showAll && listed.length ? (
        <div className="wq-find-list" role="listbox" aria-label={tr('ws.q.find_all')} data-testid="wq-find-results">
          {listed.map((m, idx) => (
            <button key={m.id} type="button" role="option" aria-selected={idx === i ? 'true' : 'false'} className={'wq-find-row' + (idx === i ? ' at' : '')} data-testid={'wq-find-result-' + m.id} onClick={() => jumpTo(idx, false)}>
              <span className="id">{m.id}</span>
              <span className="nm">{m.name}</span>
              <span className="wbs">{m.wbs || '—'}</span>
              <span className="fld">{fldLabel(m.field)}: {m.value}</span>
            </button>
          ))}
          {n > MAX_LIST ? <div className="wq-find-more" data-testid="wq-find-more">{tr('ws.q.find_more', { shown: MAX_LIST, n })}</div> : null}
        </div>
      ) : null}
    </div>
  );
}
