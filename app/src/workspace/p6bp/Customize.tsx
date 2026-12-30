// Customize Activity Details. Apply writes the display list and leaves the dialog open; Cancel keeps the last Apply.
import React, { useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { ACTIVITY, tabKey } from './tabs.ts';
import { applyTabs, defaultTabs, moveAllTabs, moveTabs, reorderTabs, viewOf } from './customize.ts';
import type { AppliedTabsState } from './customize.ts';
import { useDialog } from './dlg.ts';

export interface CustomizeProps {
  display: string[];
  active?: string;
  onApply: (next: AppliedTabsState) => void;
  onClose: () => void;
}

const IDS = ACTIVITY.map(t => t.id);

interface ListProps {
  side: 'available' | 'display';
  items: string[];
  pick: { side: 'available' | 'display'; id: string };
  setPick: (next: { side: 'available' | 'display'; id: string }) => void;
  onEnter: (id: string, side: 'available' | 'display') => void;
}

function List({ side, items, pick, setPick, onEnter }: ListProps) {
  return (
    <div className="p6bp-list" role="listbox" aria-label={tr(side === 'display' ? 'ws.p6bp.display' : 'ws.p6bp.available')} data-testid={'p6bp-list-' + side}>
      {items.map(id => (
        <button type="button" role="option" key={id} aria-selected={pick.side === side && pick.id === id ? 'true' : 'false'} data-testid={'p6bp-tab-' + id}
          onClick={() => setPick({ side, id })}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); onEnter(id, side); } }}>{tr(tabKey(id))}</button>
      ))}
    </div>
  );
}

export default function Customize({ display, active, onApply, onClose }: CustomizeProps) {
  const [view, setView] = useState(() => viewOf(IDS, display, active));
  const [pick, setPick] = useState<{ side: 'available' | 'display'; id: string }>({ side: 'available', id: '' });
  const [help, setHelp] = useState(false);
  const ref = useDialog(true, onClose);
  const chosen = (): string[] => (pick.side === 'available' ? view.available : view.display).includes(pick.id) ? [pick.id] : [];
  const enter = (id: string, side: 'available' | 'display') => setView(v => moveTabs(v, [id], side === 'available' ? 'display' : 'available'));
  return (
    <div className="p6bp-layer">
      <div className="p6bp-back" onClick={onClose} />
      <div className="p6bp-dlg" role="dialog" aria-modal="true" aria-labelledby="p6bp-tabs-title" ref={ref} data-testid="p6bp-tabs-dlg">
        <h2 id="p6bp-tabs-title">{tr('ws.p6bp.dlg_tabs')}</h2>
        <div className="p6bp-cols">
          <div><div className="p6bp-cap">{tr('ws.p6bp.available')}</div><List side="available" items={view.available} pick={pick} setPick={setPick} onEnter={enter} /></div>
          <div className="p6bp-moves">
            <button type="button" data-testid="p6bp-add" onClick={() => setView(v => moveTabs(v, chosen(), 'display'))}>{tr('ws.p6bp.to_display')}</button>
            <button type="button" data-testid="p6bp-add-all" onClick={() => setView(v => moveAllTabs(v, 'display'))}>{tr('ws.p6bp.to_display_all')}</button>
            <button type="button" data-testid="p6bp-remove" onClick={() => setView(v => moveTabs(v, chosen(), 'available'))}>{tr('ws.p6bp.to_available')}</button>
            <button type="button" data-testid="p6bp-remove-all" onClick={() => setView(v => moveAllTabs(v, 'available'))}>{tr('ws.p6bp.to_available_all')}</button>
          </div>
          <div><div className="p6bp-cap">{tr('ws.p6bp.display')}</div><List side="display" items={view.display} pick={pick} setPick={setPick} onEnter={enter} /></div>
          <div className="p6bp-moves">
            <button type="button" data-testid="p6bp-up" onClick={() => setView(v => reorderTabs(v, pick.id, -1))}>{tr('ws.p6bp.up')}</button>
            <button type="button" data-testid="p6bp-down" onClick={() => setView(v => reorderTabs(v, pick.id, 1))}>{tr('ws.p6bp.down')}</button>
          </div>
        </div>
        {help ? <p className="p6bp-help" data-testid="p6bp-tabs-help">{tr('ws.p6bp.help_tabs')}</p> : null}
        <div className="p6bp-actions">
          <button type="button" data-testid="p6bp-tabs-ok" onClick={() => { onApply(applyTabs(view)); onClose(); }}>{tr('ws.p6bp.ok')}</button>
          <button type="button" data-testid="p6bp-tabs-cancel" onClick={onClose}>{tr('ws.p6bp.cancel')}</button>
          <button type="button" data-testid="p6bp-tabs-apply" onClick={() => onApply(applyTabs(view))}>{tr('ws.p6bp.apply')}</button>
          <button type="button" data-testid="p6bp-tabs-default" onClick={() => setView(defaultTabs(IDS))}>{tr('ws.p6bp.default')}</button>
          <button type="button" data-testid="p6bp-tabs-help-btn" onClick={() => setHelp(h => !h)}>{tr('ws.p6bp.help')}</button>
        </div>
      </div>
    </div>
  );
}
