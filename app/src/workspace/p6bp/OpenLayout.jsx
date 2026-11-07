// Open Layout dialog (P6BP-230, board PB22): one list grouped by the app a layout comes from (Solvarium, Spider Project, Primavera P6),
// then User and Project; Open / Cancel / Apply / Delete / Import... / Export... / Help. LayoutPresets owns applying, the save prompt
// (P6BP-305), import and export; this file only picks. Lazy: loaded when the dialog first opens.
import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { tr, addStrings } from '../../i18n/index.js';
import pack from '../../i18n/ws/p6bp230.js';
import { useDialog } from './dlg.js';
import Confirm from './Confirm.jsx';
import { layoutGroups, canDelete, openStep, visibleIds, moveSel, groupOf } from './openLayout.js';
import { modesOf } from '../../dashboard/panes.js';
import { openHelp } from '../../help/open.js';
import './openLayout.css';

addStrings(pack);

const optId = (id) => 'ol-opt-' + String(id).replace(/[^\w-]/g, '_');

export default function OpenLayout({ app, cur, custom, presets, request, onDelete, onImport, onExport, impErr, onClose }) {
  const groups = useMemo(() => layoutGroups({ presets, spider: modesOf(app && app.project), custom }), [presets, custom, app && app.project]);
  const [shut, setShut] = useState({});
  const [sel, setSel] = useState(() => (groupOf(groups, cur) ? cur : (groups.find(g => g.id === 'p6').items[0] || {}).id));
  const [asking, setAsking] = useState(false);
  const ref = useDialog(true, onClose);
  const ids = visibleIds(groups, shut);
  const group = groupOf(groups, sel);
  useEffect(() => { const el = document.getElementById(optId(sel)); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }, [sel]);

  const go = (action) => {
    if (action === 'cancel') { onClose(); return; }
    if (!sel || !group) return;
    request(sel, openStep(action, false).close ? onClose : null); // LayoutPresets runs the save prompt when the current layout is dirty
  };
  const onKey = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); go('open'); return; }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && group) { e.preventDefault(); setShut(s => ({ ...s, [group]: e.key === 'ArrowLeft' })); return; }
    const next = moveSel(ids, ids.includes(sel) ? sel : '', e.key);
    if (next !== sel || /^(Arrow|Home|End)/.test(e.key)) { e.preventDefault(); setSel(next); }
  };
  const del = (yes) => {
    setAsking(false);
    if (!yes || !canDelete(group)) return;
    const i = ids.indexOf(sel);
    onDelete(sel);
    setSel(ids[i + 1] || ids[i - 1] || '');
  };
  const gLabel = (g) => (g.id === 'user' ? tr('ws.p6bp230.g_user', { name: tr('ws.p6bp230.you') }) : tr('ws.p6bp230.g_' + g.id, { name: (app && app.project && app.project.name) || '' }));
  const btn = (id, label, onClick, extra = {}) => <button type="button" className={'btn sm' + (id === 'ol-open' ? ' primary' : '')} data-testid={id} onClick={onClick} {...extra}>{label}</button>;

  return createPortal(
    <div className="p6bp-layer" data-testid="ol-layer">
      <div className="p6bp-back" onClick={onClose} />
      <div className="ol-dlg" role="dialog" aria-modal="true" aria-labelledby="ol-title" ref={ref} data-testid="ol-dialog">
        <div className="dt"><span id="ol-title">{tr('ws.p6bp230.title')}</span><span className="sp" /><button type="button" className="x" data-testid="ol-x" aria-label={tr('ws.p6bp230.close')} title={tr('ws.p6bp230.close')} onClick={onClose}>✕</button></div>
        <div className="db">
          <div className="olist">
            <div className="olh" aria-hidden="true">{tr('ws.p6bp230.col')}</div>
            <div className="sc" role="listbox" tabIndex={0} aria-label={tr('ws.p6bp230.list')} aria-activedescendant={sel && ids.includes(sel) ? optId(sel) : undefined} data-testid="ol-list" onKeyDown={onKey}>
              {groups.map(g => (
                <div key={g.id} role="group" aria-labelledby={'ol-g-' + g.id}>
                  <div id={'ol-g-' + g.id} className={'r g' + (shut[g.id] ? ' shut' : '')} data-testid={'ol-group-' + g.id} data-open={shut[g.id] ? 'false' : 'true'}
                    onClick={() => setShut(s => ({ ...s, [g.id]: !s[g.id] }))}>{gLabel(g)}<span className="n">{g.items.length}</span></div>
                  {shut[g.id] ? null : g.items.map(i => (
                    <div key={i.id} id={optId(i.id)} role="option" aria-selected={sel === i.id ? 'true' : 'false'} className={'r' + (sel === i.id ? ' sel' : '')} data-testid={'ol-item-' + i.id}
                      onClick={() => setSel(i.id)} onDoubleClick={() => { setSel(i.id); request(i.id, onClose); }}>{i.name}</div>
                  ))}
                  {!shut[g.id] && g.id === 'spider' && !g.items.length ? <div className="r none" role="presentation" data-testid="ol-spider-none">{tr('ws.p6bp230.spider_none')}</div> : null}
                </div>
              ))}
            </div>
          </div>
          <div className="obtn">
            {btn('ol-open', tr('ws.p6bp230.open'), () => go('open'), { 'data-default': 'true', disabled: !group })}
            {btn('ol-cancel', tr('ws.p6bp230.cancel'), () => go('cancel'))}
            {btn('ol-apply', tr('ws.p6bp230.apply'), () => go('apply'), { disabled: !group })}
            {btn('ol-delete', tr('ws.p6bp230.delete'), () => setAsking(true), { disabled: !canDelete(group) })}
            {btn('ol-import', tr('ws.p6bp230.import'), onImport, { className: 'btn sm gap' })}
            {btn('ol-export', tr('ws.p6bp230.export'), onExport)}
            {btn('ol-help', tr('ws.p6bp230.help'), () => { onClose(); openHelp('help', 'layouts#open-layout'); })}
          </div>
        </div>
        {impErr ? <div className="ebanner" role="alert" data-testid="ol-import-error">{tr('ws.p6bp10.import_' + impErr)} {tr('ws.p6bp230.unchanged')}</div> : null}
      </div>
      {asking ? <Confirm action="layout.delete" onAnswer={del} /> : null}
    </div>, document.body);
}
