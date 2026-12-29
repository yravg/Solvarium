// U07 Drag and drop everywhere: the six drags as short cards (source, target, result, keyboard alternative), a file drop zone, the resource chips
// to drag onto an activity, and the switches. The drag layer itself (rows, bar edges, link handles, the drop preview) is workspace/quick/DndLayer.jsx.
import React, { useMemo, useReducer, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { getDnd } from '../logic/dndState.ts';
import { detectFormat } from '../logic/dnd.ts';
import * as O from '../logic/appOps.js';
import * as S from '../logic/selectionOps.js';
import { buildCommands } from '../logic/commands.js';
import * as K from '../logic/keys.js';
import { injectCss } from './injectCss.ts';
import css from './w3win.css?inline';

injectCss('w3win', css);

interface DragCard {
  id: string;
  alt: string[];
}

interface ResourceItem {
  id: string;
  name: string;
  cap: number;
  color?: string;
}

interface CmdItem {
  id: string;
  label: string;
  [k: string]: unknown;
}

export interface U07Api {
  app: {
    project?: { resources?: ResourceItem[] } | null;
    E?: unknown;
    setState: (fn: (s: { wsRev?: number }) => { wsRev: number }) => void;
    importFile: (f: File, opts: { preview: boolean }) => void;
    toastUndo: (msg: string) => void;
    [k: string]: unknown;
  };
  prefs: (id: string) => {
    get: <T>(k: string, def?: T) => T;
    set: (k: string, v: unknown) => void;
  };
  role: () => string;
}

export interface U07WindowProps {
  api: U07Api;
}

const CARDS: readonly DragCard[] = [
  { id: 'file', alt: ['open-file'] },
  { id: 'res', alt: [] },
  { id: 'rows', alt: ['row-up', 'row-down'] },
  { id: 'edge', alt: [] },
  { id: 'link', alt: ['link-selected'] },
  { id: 'mention', alt: [] },
];

export default function U07Window({ api }: U07WindowProps) {
  const app = api.app, prefs = api.prefs('U07'), km = K.getKeymap();
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [units, setUnits] = useState<string>('1');
  const [zone, setZone] = useState<boolean>(false);
  const [msg, setMsg] = useState<string>('');
  const set = (k: string, v: unknown) => { prefs.set(k, v); app.setState(s => ({ wsRev: (s.wsRev || 0) + 1 })); bump(); };
  const cmds = useMemo<CmdItem[]>(() => buildCommands({ app, features: [], views: [], role: api.role() }) as CmdItem[], [km.version()]);
  const byId = new Map<string, CmdItem>(cmds.map(c => [c.id, c]));
  const canEdit = O.canEditNow(app);
  const resources: ResourceItem[] = (app.project && app.project.resources) || [];
  const n = Math.max(1, Math.round(Number(units) || 1));

  const importFile = (f?: File | null) => {
    if (!f) return;
    f.slice(0, 4096).arrayBuffer().then(b => setMsg(tr('ws.dnd.reading', { name: f.name, fmt: detectFormat(f.name, new Uint8Array(b)).label })));
    app.importFile(f, { preview: true });
  };
  // a chip is also a button: Enter or a click assigns it to the selected rows (the keyboard alternative of the drag)
  const assign = (r: ResourceItem) => {
    const ids = O.selIds(app);
    if (!ids.length) { app.toastUndo(tr('ws.cmd.reason_nosel')); return; }
    const pv = S.assignPreview(app.project, app.E, ids, r.id, n);
    if (pv.ok && pv.after) setMsg(tr('ws.dnd.res_prev', { res: r.id, n, id: ids.join(', '), before: pv.before.peak, after: pv.after.peak, cap: pv.after.cap }));
    O.assignRows(app, r.id, n);
  };
  const keysOf = (ids: string[]): string[] => ids.map(id => byId.get(id)).filter((c): c is CmdItem => Boolean(c)).map(c => c.label + ' ' + K.effectiveKeys(c, km).map((k: string) => '(' + K.formatCombo(k) + ')').join(' '));

  return (
    <div className="w3" data-testid="u07">
      <div className="w3-body">
        <div className="w3-bar">
          <label className="row"><input type="checkbox" checked={prefs.get<boolean>('rows', true) !== false} onChange={e => set('rows', e.target.checked)} data-testid="u07-rows" /><span>{tr('ws.dnd.sw_rows')}</span></label>
          <label className="row"><input type="checkbox" checked={prefs.get<boolean>('bars', true) !== false} onChange={e => set('bars', e.target.checked)} data-testid="u07-bars" /><span>{tr('ws.dnd.sw_bars')}</span></label>
          <span className="sp" />
          {!canEdit ? <span className="pill" data-testid="u07-viewer">{tr('ws.dnd.no_viewer')}</span> : null}
        </div>
        {msg ? <div className="ok" role="status" data-testid="u07-msg" style={{ marginBottom: 10 }}>{msg}</div> : null}
        <div className="grid g2">
          <div className="card">
            <h3>{tr('ws.dnd.drop_file')}</h3>
            <div className={'u07-zone' + (zone ? ' on' : '') + (canEdit ? '' : ' off')} data-testid="u07-zone"
              onDragOver={e => { if ([...e.dataTransfer.types].includes('Files') && canEdit) { e.preventDefault(); e.stopPropagation(); setZone(true); } }} onDragLeave={() => setZone(false)}
              onDrop={e => { e.preventDefault(); e.stopPropagation(); setZone(false); if (canEdit) importFile(e.dataTransfer.files && e.dataTransfer.files[0]); }}>
              <b>{canEdit ? tr('ws.dnd.zone') : tr('ws.dnd.no_viewer_import')}</b>
              <span className="note">{tr('ws.dnd.formats')}</span>
              <label className="btn sm" style={{ marginTop: 8 }}>{tr('ws.dnd.choose')}<input type="file" hidden data-testid="u07-file" disabled={!canEdit} accept=".slv,.yrm,.sprj,.xer,.xml,.p6xml,.ifc,.xlsx,.xlsm,.csv,.json,.sm" onChange={e => { importFile(e.target.files && e.target.files[0]); e.target.value = ''; }} /></label>
            </div>
          </div>
          <div className="card">
            <h3>{tr('ws.dnd.chips')}</h3>
            <p className="note">{tr('ws.dnd.chips_note')}</p>
            <div className="row" style={{ marginBottom: 8 }}>
              <label className="row"><span>{tr('ws.dnd.units')}</span><input type="number" min="1" value={units} onChange={e => setUnits(e.target.value)} style={{ width: 70 }} data-testid="u07-units" /></label>
            </div>
            <div className="row" data-testid="u07-chips">
              {resources.length === 0 ? <span className="note">{tr('ws.q.mt_nores')}</span> : resources.map(r => (
                <button type="button" key={r.id} className="u07-chip" draggable={canEdit} disabled={!canEdit} data-testid={'u07-chip-' + r.id} title={r.name + ' (' + tr('ws.dnd.cap') + ' ' + r.cap + ')'}
                  onDragStart={e => { e.dataTransfer.setData('application/x-ws-res', r.id); e.dataTransfer.setData('text/plain', r.id); e.dataTransfer.effectAllowed = 'copy'; getDnd().set({ kind: 'res', resId: r.id, units: n }); }}
                  onDragEnd={() => getDnd().clear()} onClick={() => assign(r)}>
                  <i style={{ background: r.color }} />{r.id}<small>{r.cap}</small>
                </button>
              ))}
            </div>
          </div>
        </div>
        <h4>{tr('ws.dnd.six')}</h4>
        <div className="grid g3" data-testid="u07-cards">
          {CARDS.map((c, i) => (
            <div className="card u07-card" key={c.id} data-testid={'u07-card-' + c.id}>
              <div className="row"><span className="pill">{i + 1}</span><b>{tr('ws.dnd.c_' + c.id + '_t')}</b></div>
              <div className="note">{tr('ws.dnd.c_' + c.id + '_d')}</div>
              <div className="note"><b>{tr('ws.dnd.kbd')}</b> {tr('ws.dnd.c_' + c.id + '_k')}{keysOf(c.alt).length ? ' ' + keysOf(c.alt).join('; ') : ''}</div>
            </div>
          ))}
        </div>
        <p className="note" style={{ marginTop: 12 }}>{tr('ws.dnd.rules')}</p>
      </div>
    </div>
  );
}
