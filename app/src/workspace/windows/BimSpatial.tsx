// F187 Manage > Spatial dialogs (IFC / BIM 3D stage B2, board BM18; matrix BIM-173): Edit Spatial Structure (per building: rename,
// add, reorder lowest first, remove an empty storey), Move to Building / Storey and Move Above / Below Storey for the selection.
// The edits are project data (src/bim/spatial.js), one undo step per OK; the IFC file never changes.
import React, { useState } from 'react';
import type { CSSProperties, FormEvent, ReactElement, ReactNode } from 'react';
import { tr } from '../../i18n/index.js';
import { G as RawG } from '../shell/glyphs.jsx';
import { Dialog } from './imexKit.tsx';
import { nextStoreyGuid } from '../../bim/spatial.ts';

const G = RawG as (props: { n: string; s?: number; style?: CSSProperties; cls?: string }) => ReactElement | null;

export interface SpatialStorey {
  guid: string;
  name: string;
  ids: string[];
}

export interface SpatialBuilding {
  guid: string;
  name: string;
  storeys: SpatialStorey[];
}

interface EditableStorey {
  guid: string;
  name: string;
  n: number;
}

const Row = ({ label, children }: { label: ReactNode; children?: ReactNode }) => <label className="bim-fr"><span>{label}</span>{children}</label>;

export interface SpatialDialogProps {
  buildings: SpatialBuilding[];
  edits: { layout?: Record<string, unknown> };
  onSave: (layout: Record<string, { guid: string; name: string }[]>) => void;
  onClose: () => void;
}

/** buildings = panes.js storeysOf(effective tree, index): [{ guid, name, storeys: [{ guid, name, ids }] }] */
export function SpatialDialog({ buildings, edits, onSave, onClose }: SpatialDialogProps) {
  const [b, setB] = useState<string>(buildings[0] ? buildings[0].guid : '');
  const [lists, setLists] = useState<Record<string, EditableStorey[]>>(() => Object.fromEntries(buildings.map((x) => [x.guid, x.storeys.map((s) => ({ guid: s.guid, name: s.name, n: s.ids.length }))])));
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const list = lists[b] || [];
  const put = (next: EditableStorey[]) => { setLists((l) => ({ ...l, [b]: next })); setTouched((t) => new Set([...t, b])); };
  const swap = (i: number, j: number) => { const n = list.slice(); [n[i], n[j]] = [n[j], n[i]]; put(n); };
  const add = () => {
    const used = { layout: { ...edits.layout, ...Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v])) } };
    put([...list, { guid: nextStoreyGuid(used), name: tr('ws.bim.sp_new_name', { n: list.length + 1 }), n: 0 }]);
  };
  const bad = list.some((s) => !s.name.trim());
  const ok = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); if (!bad) onSave(Object.fromEntries([...touched].map((k) => [k, lists[k].map((s) => ({ guid: s.guid, name: s.name.trim() }))]))); };
  return (
    <Dialog title={tr('ws.bim.sp_edit_t')} onClose={onClose} width={520} testid="bim-sp-dlg">
      <form onSubmit={ok}>
        {buildings.length > 1 ? <Row label={tr('ws.bim.sp_building')}><select value={b} onChange={(e) => setB(e.target.value)} data-testid="bim-sp-building">{buildings.map((x) => <option key={x.guid} value={x.guid}>{x.name}</option>)}</select></Row> : null}
        <p className="bim-note">{tr('ws.bim.sp_order')}</p>
        <ol className="bim-sp-list" data-testid="bim-sp-list">
          {list.map((s, i) => (
            <li key={s.guid} data-testid={'bim-sp-row-' + i}>
              <input value={s.name} maxLength={120} aria-label={tr('ws.bim.sp_name_of', { n: i + 1 })} aria-invalid={!s.name.trim()} onChange={(e) => put(list.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} data-testid={'bim-sp-name-' + i} />
              <em>{tr('ws.bim.sp_count', { n: s.n })}</em>
              <button type="button" className="bim-ib" aria-label={tr('ws.bim.sp_down', { s: s.name })} title={tr('ws.bim.sp_down', { s: s.name })} aria-disabled={i === 0 ? 'true' : undefined} onClick={i === 0 ? undefined : () => swap(i, i - 1)} data-testid={'bim-sp-down-' + i}><G n="p6:move-down" s={12} /></button>
              <button type="button" className="bim-ib" aria-label={tr('ws.bim.sp_up', { s: s.name })} title={tr('ws.bim.sp_up', { s: s.name })} aria-disabled={i === list.length - 1 ? 'true' : undefined} onClick={i === list.length - 1 ? undefined : () => swap(i, i + 1)} data-testid={'bim-sp-up-' + i}><G n="p6:move-up" s={12} /></button>
              <button type="button" className="bim-ib" aria-label={tr('ws.bim.sp_del', { s: s.name })} title={s.n ? tr('ws.bim.sp_del_full', { n: s.n }) : tr('ws.bim.sp_del', { s: s.name })} aria-disabled={s.n ? 'true' : undefined} onClick={s.n ? undefined : () => put(list.filter((_, k) => k !== i))} data-testid={'bim-sp-del-' + i}><G n="p6:delete" s={12} /></button>
            </li>
          ))}
        </ol>
        <button type="button" className="bim-btn" onClick={add} data-testid="bim-sp-add"><G n="p6:add" s={12} /> {tr('ws.bim.sp_add')}</button>
        <div className="bim-acts"><button type="submit" className="bim-btn primary" aria-disabled={bad || !touched.size ? 'true' : undefined} data-testid="bim-sp-ok">OK</button><button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button></div>
      </form>
    </Dialog>
  );
}

export interface MoveDialogProps {
  buildings: SpatialBuilding[];
  count: number;
  onMove: (storeyGuid: string) => void;
  onClose: () => void;
}

export function MoveDialog({ buildings, count, onMove, onClose }: MoveDialogProps) {
  const [b, setB] = useState<string>(buildings[0] ? buildings[0].guid : '');
  const bld = buildings.find((x) => x.guid === b);
  const [st, setSt] = useState<string>(bld && bld.storeys[0] ? bld.storeys[0].guid : '');
  return (
    <Dialog title={tr('ws.bim.sp_move_t')} onClose={onClose} width={420} testid="bim-spm-dlg">
      <form onSubmit={(e) => { e.preventDefault(); if (st) onMove(st); }}>
        <p className="bim-note">{tr('ws.bim.sp_move_n', { n: count })}</p>
        <Row label={tr('ws.bim.sp_building')}><select value={b} onChange={(e) => { setB(e.target.value); const n = buildings.find((x) => x.guid === e.target.value); setSt(n && n.storeys[0] ? n.storeys[0].guid : ''); }} data-testid="bim-spm-building">{buildings.map((x) => <option key={x.guid} value={x.guid}>{x.name}</option>)}</select></Row>
        <Row label={tr('ws.bim.sp_storey')}><select value={st} onChange={(e) => setSt(e.target.value)} data-testid="bim-spm-storey">{(bld ? bld.storeys : []).map((x) => <option key={x.guid} value={x.guid}>{x.name}</option>)}</select></Row>
        <div className="bim-acts"><button type="submit" className="bim-btn primary" aria-disabled={st ? undefined : 'true'} data-testid="bim-spm-ok">{tr('ws.bim.sp_move_ok')}</button><button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button></div>
      </form>
    </Dialog>
  );
}

export interface StepDialogProps {
  count: number;
  onStep: (delta: number) => void;
  onClose: () => void;
}

export function StepDialog({ count, onStep, onClose }: StepDialogProps) {
  return (
    <Dialog title={tr('ws.bim.sp_step_t')} onClose={onClose} width={400} testid="bim-sps-dlg">
      <p className="bim-note">{tr('ws.bim.sp_step_n', { n: count })}</p>
      <div className="bim-acts">
        <button type="button" className="bim-btn primary" onClick={() => onStep(1)} data-testid="bim-sps-above"><G n="p6:move-up" s={12} /> {tr('ws.bim.sp_above')}</button>
        <button type="button" className="bim-btn" onClick={() => onStep(-1)} data-testid="bim-sps-below"><G n="p6:move-down" s={12} /> {tr('ws.bim.sp_below')}</button>
        <button type="button" className="bim-btn" onClick={onClose}>{tr('ws.bim.t_cancel')}</button>
      </div>
    </Dialog>
  );
}
