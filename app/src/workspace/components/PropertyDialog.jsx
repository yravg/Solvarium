// PropertyDialog: the reusable multi-page property dialog shell (UI-002, SP-17-05). F01 (activity), F17 (resource), F18 and F23 (project)
// use it. It owns only the frame: header (title, subtitle, pin, close), the page tree, the footer (Help, note, error count, Apply, Cancel, OK)
// and the keys (Esc = Cancel, Ctrl+Enter = OK, Alt+Up / Alt+Down = previous / next page). The caller owns the values, validation and commit.
//
//   <PropertyDialog
//     title="Activity properties" subtitle="A4 · Bulk excavation"
//     pages={[{ id: 'data', label: 'Data', available: true, tag: '', dirty: false }, ...]}   // available false = listed dimmed, tag 'none'
//     page="data" onPage={id => ...}
//     pinned={bool} onPin={() => ...}          // omit onPin to hide the pin (pin = follow the selection)
//     dirty={bool} errors={n} readOnly={bool}  // Apply / OK disabled when nothing changed, with errors, or read-only (viewer role)
//     readPage={bool}                          // the open page is read-only (Calculated data): the footer says so and Apply is dimmed; OK stays for edits made on other pages
//     onApply={() => ...} onOk={() => ...} onCancel={() => ...} onHelp={() => ...}
//     note="footer note" banner={node}        // banner: shown above the page (an unsaved-changes prompt, a stale notice)
//     actions={node}                          // extra footer buttons next to Help (New activity ...)
//     tools={node}                            // header controls before the pin (previous / pick / next)
//     testid="F01" t={api.t}>                 // children = the current page's body
//   </PropertyDialog>
import React, { useEffect, useRef } from 'react';
import { useC01Css } from './c01css.js';

const tt = (t, k, d) => { if (!t) return d; const s = t(k); return s === k ? d : s; };

export default function PropertyDialog(props) {
  useC01Css();
  const { title, subtitle, pages = [], page, onPage, pinned, onPin, dirty, errors = 0, readOnly, readPage, onApply, onOk, onCancel, onHelp, note, banner, actions, tools, testid = 'pd', t, children } = props;
  const ref = useRef(null);
  const visible = pages;
  const go = (step) => { const i = visible.findIndex(p => p.id === page); const next = visible[(i + step + visible.length) % visible.length]; if (next && onPage) onPage(next.id); };
  useEffect(() => {
    const el = ref.current; if (!el) return undefined;
    const key = (e) => {
      if (e.key === 'Escape' && onCancel) { e.preventDefault(); onCancel(); }
      else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && onOk && !readOnly && !errors) { e.preventDefault(); onOk(); }
      else if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); go(e.key === 'ArrowDown' ? 1 : -1); }
    };
    el.addEventListener('keydown', key);
    return () => el.removeEventListener('keydown', key);
  });
  const canApply = !readOnly && !readPage && dirty && !errors;
  return (
    <div className="c01" ref={ref} data-testid={testid + '-dialog'} role="dialog" aria-label={title}>
      <div className="c01-head">
        <b>{title}</b><span className="sub" data-testid={testid + '-subtitle'}>{subtitle}</span><span className="grow" />
        {tools}
        {onPin ? <button type="button" className={'c01-pin' + (pinned ? ' on' : '')} aria-pressed={!!pinned} data-testid={testid + '-pin'} onClick={onPin} title={tt(t, 'ws.pd.pin_tip', 'Pinned: the dialog follows the selected activity')}>{tt(t, 'ws.pd.pinned', 'Follow selection')}</button> : null}
        {onCancel ? <button type="button" className="x" aria-label={tt(t, 'ws.pd.close', 'Close')} onClick={onCancel}>×</button> : null}
      </div>
      <div className="c01-body">
        <nav className="c01-tree" aria-label={tt(t, 'ws.pd.pages', 'Pages')}>
          <div className="cap">{tt(t, 'ws.pd.pages', 'Pages')}</div>
          {pages.map((p, i) => (
            <button type="button" key={p.id} data-testid={testid + '-page-' + p.id} className={(p.id === page ? 'on' : '') + (p.available === false ? ' off' : '')}
              aria-current={p.id === page ? 'page' : undefined} onClick={() => onPage && onPage(p.id)}>
              <span>{p.label}</span>{p.dirty ? <span className="dirty" title={tt(t, 'ws.pd.unsaved', 'Unsaved changes')} /> : null}
              {p.tag || p.available === false ? <span className="tag">{p.available === false ? tt(t, 'ws.pd.none', 'none') : p.tag}</span> : null}
            </button>
          ))}
        </nav>
        <div className="c01-page" data-testid={testid + '-pagebody'}>{banner}{children}</div>
      </div>
      <div className="c01-foot">
        <span className="note">{readOnly ? tt(t, 'ws.pd.viewer', 'Viewer role: all fields read-only') : readPage ? tt(t, 'ws.pd.read_page', 'Read-only page. Nothing to apply.') : note}</span>
        {errors ? <span className="err" data-testid={testid + '-errors'}>{tt(t, 'ws.pd.errors', '{n} error(s)').replace('{n}', errors)}</span> : null}
        {actions}
        {onHelp ? <button type="button" className="btn sm ghost" onClick={onHelp}>{tt(t, 'ws.pd.help', 'Help')}</button> : null}
        {onCancel ? <button type="button" className="btn sm" data-testid={testid + '-cancel'} onClick={onCancel}>{tt(t, 'ws.pd.cancel', 'Cancel')}</button> : null}
        {onApply ? <button type="button" className="btn sm" disabled={!canApply} data-testid={testid + '-apply'} onClick={onApply}>{tt(t, 'ws.pd.apply', 'Apply')}</button> : null}
        {onOk ? <button type="button" className="btn sm primary" disabled={readOnly || !!errors || (!!readPage && !dirty)} data-testid={testid + '-ok'} onClick={onOk}>{tt(t, 'ws.pd.ok', 'OK')}</button> : null}
      </div>
    </div>
  );
}
