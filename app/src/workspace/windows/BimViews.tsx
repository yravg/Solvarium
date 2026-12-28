// F187 view toolbar popovers Animation Viewpoint and Animation Scene (IFC / BIM 3D stage B2, board BM07; matrix BIM-062): save the
// current camera (a viewpoint) or the whole view (a scene: camera, view tab, visibility, section, colour scheme) under a name, go to
// one, reorder, rename on double-click, delete. Viewpoints play in list order as a walkthrough. The list lives on the project
// (ext.F187.views, src/bim/views.js); without a project or for a viewer the list is read-only with the reason.
import React, { useState } from 'react';
import type { FormEvent, ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import { G as RawG } from '../shell/glyphs.jsx';

const G = RawG as unknown as (props: { n: string; s?: number; cls?: string }) => ReactElement | null;

export type BimViewKind = 'viewpoint' | 'scene';

export interface BimViewItem {
  id: string;
  kind: BimViewKind | string;
  name: string;
  [key: string]: unknown;
}

export interface BimViewsProps {
  kind: BimViewKind;
  list: BimViewItem[];
  canEdit: boolean;
  offWhy?: string;
  playing?: boolean;
  onSave: (name: string) => void;
  onGo: (view: BimViewItem) => void;
  onMove: (id: string, delta: number) => void;
  onRename: (id: string, name: string) => void;
  onRemove: (view: BimViewItem) => void;
  onPlay: () => void;
}

export default function BimViews({ kind, list, canEdit, offWhy, playing, onSave, onGo, onMove, onRename, onRemove, onPlay }: BimViewsProps) {
  const mine = list.filter((v) => v.kind === kind);
  const [name, setName] = useState('');
  const [edit, setEdit] = useState<string | null>(null);
  const ro = canEdit ? undefined : 'true';
  const why = canEdit ? undefined : offWhy;
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (canEdit) {
      onSave(name.trim());
      setName('');
    }
  };
  return (
    <div className="bim-vw" data-testid={'bim-vw-' + kind}>
      <form className="bim-vw-new" onSubmit={save}>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder={tr(kind === 'scene' ? 'ws.bim.vw_scene_ph' : 'ws.bim.vw_point_ph')} aria-label={tr('ws.bim.t_name')} disabled={!canEdit} data-testid="bim-vw-name" />
        <button type="submit" className="bim-btn primary" aria-disabled={ro} title={why} data-testid="bim-vw-save">{tr(kind === 'scene' ? 'ws.bim.vw_save_scene' : 'ws.bim.vw_save_point')}</button>
      </form>
      {kind === 'viewpoint' ? (
        <button type="button" className="bim-btn" aria-pressed={playing} aria-disabled={mine.length < 2 && !playing ? 'true' : undefined} title={mine.length < 2 ? tr('ws.bim.vw_need2') : undefined} data-testid="bim-vw-play" onClick={mine.length < 2 && !playing ? undefined : onPlay}>
          <G n={playing ? 'p6:g-pause' : 'p6:g-play'} s={14} /> {tr(playing ? 'ws.bim.vw_stop' : 'ws.bim.vw_play')}
        </button>
      ) : null}
      {!mine.length ? <p className="bim-note" data-testid="bim-vw-empty">{tr(kind === 'scene' ? 'ws.bim.vw_no_scene' : 'ws.bim.vw_no_point')}</p> : (
        <ol className="bim-vw-list">
          {mine.map((v, i) => (
            <li key={v.id} data-testid={'bim-vw-row-' + v.id}>
              {edit === v.id ? (
                <form className="bim-vw-ren" onSubmit={(e) => { e.preventDefault(); const el = e.currentTarget.elements[0]; if (el instanceof HTMLElement) el.blur(); }}>
                  {/* Enter or leaving the field keeps the name; Escape cancels */}
                  <input
                    defaultValue={v.name}
                    maxLength={120}
                    autoFocus
                    aria-label={tr('ws.bim.t_name')}
                    data-testid={'bim-vw-rename-' + v.id}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        e.currentTarget.dataset.cancel = '1';
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={(e) => {
                      const n = e.currentTarget.value;
                      if (!e.currentTarget.dataset.cancel && n.trim() && n !== v.name) onRename(v.id, n);
                      setEdit(null);
                    }}
                  />
                </form>
              ) : (
                <button type="button" className="bim-vw-go" title={tr(kind === 'scene' ? 'ws.bim.vw_apply' : 'ws.bim.vw_go')} data-testid={'bim-vw-go-' + v.id} onClick={() => onGo(v)} onDoubleClick={() => canEdit && setEdit(v.id)}>{v.name}</button>
              )}
              <button type="button" className="bim-ib" aria-label={tr('ws.bim.vw_ren', { s: v.name })} title={why || tr('ws.bim.vw_ren', { s: v.name })} aria-disabled={ro} data-testid={'bim-vw-ren-' + v.id} onClick={canEdit ? () => setEdit(v.id) : undefined}><G n="p6:g-tag" s={12} /></button>
              <button type="button" className="bim-ib" aria-label={tr('ws.bim.vw_up', { s: v.name })} title={why || tr('ws.bim.vw_up', { s: v.name })} aria-disabled={!canEdit || i === 0 ? 'true' : undefined} data-testid={'bim-vw-up-' + v.id} onClick={canEdit && i > 0 ? () => onMove(v.id, -1) : undefined}><G n="p6:move-up" s={12} /></button>
              <button type="button" className="bim-ib" aria-label={tr('ws.bim.vw_down', { s: v.name })} title={why || tr('ws.bim.vw_down', { s: v.name })} aria-disabled={!canEdit || i === mine.length - 1 ? 'true' : undefined} data-testid={'bim-vw-down-' + v.id} onClick={canEdit && i < mine.length - 1 ? () => onMove(v.id, 1) : undefined}><G n="p6:move-down" s={12} /></button>
              <button type="button" className="bim-ib" aria-label={tr('ws.bim.vw_del', { s: v.name })} title={why || tr('ws.bim.vw_del', { s: v.name })} aria-disabled={ro} data-testid={'bim-vw-del-' + v.id} onClick={canEdit ? () => onRemove(v) : undefined}><G n="p6:delete" s={12} /></button>
            </li>
          ))}
        </ol>
      )}
      <p className="bim-note">{tr(kind === 'scene' ? 'ws.bim.vw_scene_help' : 'ws.bim.vw_point_help')}</p>
    </div>
  );
}
