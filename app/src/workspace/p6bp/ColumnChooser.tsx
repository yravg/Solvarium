// Column chooser shell. W1 opens it with the Predecessors catalogue; W3 passes each grid's own list.
import React, { useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { GROUP_KEY, applyCols, colView, defaultCols, groupsOf, moveAllCols, moveCols, reorderCols } from './columns.ts';
import type { ColumnCatalogueItem } from './columns.ts';
import { useDialog } from './dlg.ts';

export interface ColumnChooserProps {
  catalogue: ColumnCatalogueItem[];
  selected: string[];
  defaults: string[];
  onApply: (cols: string[]) => void;
  onClose: () => void;
}

function caption(catalogue: ColumnCatalogueItem[], field: string): string {
  const row = catalogue.find(c => c.field === field);
  if (!row) return field;
  if (row.caption) return row.caption;
  return row.key ? tr(row.key) : field;
}

export default function ColumnChooser({ catalogue, selected, defaults, onApply, onClose }: ColumnChooserProps) {
  const [view, setView] = useState(() => colView(catalogue, selected));
  const [pick, setPick] = useState<{ side: 'available' | 'selected'; field: string }>({ side: 'available', field: '' });
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const [help, setHelp] = useState(false);
  const ref = useDialog(true, onClose);
  const chosen = (): string[] => (pick.side === 'available' ? view.available : view.selected).includes(pick.field) ? [pick.field] : [];
  const groups = groupsOf(view.catalogue);
  return (
    <div className="p6bp-layer">
      <div className="p6bp-back" onClick={onClose} />
      <div className="p6bp-dlg" role="dialog" aria-modal="true" aria-labelledby="p6bp-cols-title" ref={ref} data-testid="p6bp-cols-dlg">
        <h2 id="p6bp-cols-title">{tr('ws.p6bp.dlg_cols')}</h2>
        <div className="p6bp-cols">
          <div>
            <div className="p6bp-cap">{tr('ws.p6bp.avail_opt')}</div>
            <div className="p6bp-list" data-testid="p6bp-col-available">
              {groups.map(g => (
                <div key={g.group}>
                  <button type="button" className="p6bp-grp" aria-expanded={shut[g.group] ? 'false' : 'true'} data-testid={'p6bp-grp-' + g.group}
                    onClick={() => setShut(s => ({ ...s, [g.group]: !s[g.group] }))}>{tr(GROUP_KEY[g.group] || g.group)}</button>
                  {shut[g.group] ? null : g.items.filter(c => view.available.includes(c.field)).map(c => (
                    <button type="button" key={c.field} aria-selected={pick.side === 'available' && pick.field === c.field ? 'true' : 'false'} data-testid={'p6bp-col-' + c.field}
                      onClick={() => setPick({ side: 'available', field: c.field })}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setView(v => moveCols(v, [c.field], 'selected')); } }}>{caption(view.catalogue, c.field)}</button>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="p6bp-moves">
            <button type="button" data-testid="p6bp-col-add" onClick={() => setView(v => moveCols(v, chosen(), 'selected'))}>{tr('ws.p6bp.to_display')}</button>
            <button type="button" data-testid="p6bp-col-add-all" onClick={() => setView(v => moveAllCols(v, 'selected'))}>{tr('ws.p6bp.to_display_all')}</button>
            <button type="button" data-testid="p6bp-col-remove" onClick={() => setView(v => moveCols(v, chosen(), 'available'))}>{tr('ws.p6bp.to_available')}</button>
            <button type="button" data-testid="p6bp-col-remove-all" onClick={() => setView(v => moveAllCols(v, 'available'))}>{tr('ws.p6bp.to_available_all')}</button>
          </div>
          <div>
            <div className="p6bp-cap">{tr('ws.p6bp.sel_opt')}</div>
            <div className="p6bp-list" data-testid="p6bp-col-selected">
              {view.selected.map(f => (
                <button type="button" key={f} aria-selected={pick.side === 'selected' && pick.field === f ? 'true' : 'false'} data-testid={'p6bp-sel-' + f}
                  onClick={() => setPick({ side: 'selected', field: f })}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setView(v => moveCols(v, [f], 'available')); } }}>{caption(view.catalogue, f)}</button>
              ))}
            </div>
          </div>
          <div className="p6bp-moves">
            <button type="button" data-testid="p6bp-col-up" onClick={() => setView(v => reorderCols(v, pick.field, -1))}>{tr('ws.p6bp.up')}</button>
            <button type="button" data-testid="p6bp-col-down" onClick={() => setView(v => reorderCols(v, pick.field, 1))}>{tr('ws.p6bp.down')}</button>
          </div>
        </div>
        {help ? <p className="p6bp-help" data-testid="p6bp-cols-help">{tr('ws.p6bp.help_cols')}</p> : null}
        <div className="p6bp-actions">
          <button type="button" data-testid="p6bp-cols-ok" onClick={() => { onApply(applyCols(view)); onClose(); }}>{tr('ws.p6bp.ok')}</button>
          <button type="button" data-testid="p6bp-cols-cancel" onClick={onClose}>{tr('ws.p6bp.cancel')}</button>
          <button type="button" data-testid="p6bp-cols-apply" onClick={() => onApply(applyCols(view))}>{tr('ws.p6bp.apply')}</button>
          <button type="button" data-testid="p6bp-cols-default" onClick={() => setView(colView(catalogue, defaultCols(defaults)))}>{tr('ws.p6bp.default')}</button>
          <button type="button" data-testid="p6bp-cols-edit" disabled>{tr('ws.p6bp.edit_col')}</button>
          <button type="button" data-testid="p6bp-cols-help-btn" onClick={() => setHelp(h => !h)}>{tr('ws.p6bp.help')}</button>
        </div>
      </div>
    </div>
  );
}
