import React, { useState } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import extra from '../../i18n/ws/p6bp13b.json' with { type: 'json' };
import { selectedIds } from '../shell/adapter.js';
import { UDF_CATALOGUE, UDF_GRID } from './columns4.ts';
import { f16Value, f49Value, pickedActivity, udfRows, visibleUdf } from './w4.js';
import { INDICATORS, isIndicator, moveUdf, udfChoices, visiblePicked } from './w13b.js';

addStrings(extra);

export interface UdfProps {
  app: Record<string, any>;
}

const cap = (field: string): string => tr((UDF_CATALOGUE.find(c => c.field === field) || { key: field }).key || field);
const STAR: Record<string, string> = { red: '#c0392b', yellow: '#d4a017', green: '#1e7f4f', blue: '#1d4e89' };

function Mark({ id }: { id: string }) {
  if (!id) return null;
  const color = STAR[id];
  return <span data-indicator={id} aria-hidden="true" style={{ display: 'inline-block', width: 12, height: 12, marginRight: 4, background: color || 'transparent', border: color ? 'none' : '1px solid var(--line)', clipPath: color ? 'polygon(50% 0, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)' : undefined }} />;
}

export default function Udf({ app }: UdfProps) {
  const ids = selectedIds(app);
  const a = pickedActivity(app.project, ids);
  const api = app.wsApi();
  const prefs = api && api.prefs ? api.prefs('P6BP') : { get: (_k: string, d: any) => d, set: () => {} };
  const storedHide = !!prefs.get('udfHideEmpty', false);
  const [hide, setHide] = useState(storedHide);
  if (hide !== storedHide) setHide(storedHide);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<{ side: string; name: string }>({ side: '', name: '' });
  const [popup, setPopup] = useState('');
  const storedChosen: string[] = prefs.get('udfSelected', []) || [];
  const [chosen, setChosen] = useState<string[]>(storedChosen);
  if (chosen.join('\0') !== storedChosen.join('\0')) setChosen(storedChosen.slice());
  if (!a) return <div className="p6bp-locked" data-testid="bp-no-sel" aria-disabled="true">{ids.length > 1 ? tr('ws.bp.sel_many', { n: ids.length }) : tr('ws.bp.sel_none')}</div>;
  const ro = api.role() === 'viewer';
  const all: any[] = udfRows(app.project, a.id);
  const shown: any[] = chosen.length ? visiblePicked(all, chosen) : all;
  const rows: any[] = visibleUdf(shown, hide);
  const avail: any[] = udfChoices(all, chosen, q);
  const write = (r: Record<string, any>, raw: string) => {
    if (r.source === 'f49') api.setExt('F49', f49Value(app.project, a.id, r.code, raw), 'User field');
    else api.setExt('F16', f16Value((app.project.ext || {}).F16, a.id, r.name, raw), 'User field');
  };
  const keep = (next: string[]) => { setChosen(next); prefs.set('udfSelected', next); };
  const widths: Record<string, number> = prefs.get('udfWidths', {}) || {};
  return (
    <div className="p6bp4" data-testid="p6bp4-udf">
      <table className="ws-bp-table" data-testid="p6bp4-udf-grid">
        <colgroup>{UDF_GRID.map((f, i) => <col key={f} style={widths['COL' + i] ? { width: widths['COL' + i] + 'px' } : undefined} />)}</colgroup>
        <thead><tr>{UDF_GRID.map(f => <th key={f}>{cap(f)}</th>)}</tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.key} data-testid={'p6bp4-udf-' + r.name}>
              <td>{r.name}</td>
              <td>{r.type}</td>
              <td>
                {isIndicator(r.type) ? <Mark id={String(r.raw || '')} /> : null}
                {r.editable ? <input aria-label={r.name} data-testid={'p6bp4-udf-val-' + r.name} defaultValue={r.raw} disabled={ro} onBlur={e => { if (e.target.value !== String(r.raw)) write(r, e.target.value); }} /> : r.value}
                <button type="button" aria-label={tr('ws.p6bp13b.more')} data-testid={'p6bp4-udf-more-' + r.name} disabled={ro || !r.editable} onClick={() => setPopup(popup === r.key ? '' : r.key)}>{tr('ws.p6bp13b.more')}</button>
                {popup === r.key && isIndicator(r.type) ? (
                  <div role="menu" data-testid="p6bp4-udf-ind">
                    {INDICATORS.map((ind: any) => (
                      <button type="button" key={ind.id || 'blank'} data-indicator={ind.id || 'blank'} onClick={() => { write(r, ind.id); setPopup(''); }}>
                        <Mark id={ind.id} />{tr(ind.key)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length ? <div className="p6bp4-note">{tr('ws.p6bp4.no_udf')}</div> : null}
      <div className="p6bp-actions">
        <button type="button" data-testid="p6bp4-udf-custom" onClick={() => setOpen(true)}>{tr('ws.p6bp13b.customize')}</button>
        <button type="button" data-testid="p6bp4-udf-f49" onClick={() => { if (app.wsOpen) app.wsOpen('F49'); }}>{tr('ws.p6bp4.udf_btn')}</button>
        <label><input type="checkbox" data-testid="p6bp4-udf-hide" checked={hide} onChange={e => { setHide(e.target.checked); prefs.set('udfHideEmpty', e.target.checked); }} />{tr('ws.p6bp4.hide_empty')}</label>
      </div>
      {open ? (
        <div role="dialog" aria-modal="true" aria-label={tr('ws.p6bp13b.udf_title')} data-testid="p6bp4-udf-picker">
          <div>{tr('ws.p6bp13b.udf_title')}</div>
          <label>{tr('ws.p6bp13b.search')}<input aria-label={tr('ws.p6bp13b.search')} data-testid="p6bp4-udf-search" value={q} onChange={e => setQ(e.target.value)} /></label>
          <div data-testid="p6bp4-udf-available">
            <div>{tr('ws.p6bp13b.field_name')} {tr('ws.p6bp13b.data_type')}</div>
            {avail.map(r => (
              <button type="button" key={r.name} aria-selected={pick.side === 'available' && pick.name === r.name ? 'true' : 'false'} onClick={() => setPick({ side: 'available', name: r.name })}>{r.name} {r.type}</button>
            ))}
          </div>
          <button type="button" data-testid="p6bp4-udf-add" disabled={pick.side !== 'available'} onClick={() => { keep(moveUdf(chosen, pick.name, 'add')); setPick({ side: '', name: '' }); }}>{tr('ws.p6bp13b.to_sel')}</button>
          <button type="button" data-testid="p6bp4-udf-remove" disabled={pick.side !== 'selected'} onClick={() => { keep(moveUdf(chosen, pick.name, 'remove')); setPick({ side: '', name: '' }); }}>{tr('ws.p6bp13b.to_avail')}</button>
          <div data-testid="p6bp4-udf-selected">
            <div>{tr('ws.p6bp13b.selected')}</div>
            {chosen.map(name => (
              <button type="button" key={name} aria-selected={pick.side === 'selected' && pick.name === name ? 'true' : 'false'} onClick={() => setPick({ side: 'selected', name })}>{name}</button>
            ))}
          </div>
          <button type="button" disabled={pick.side !== 'selected'} onClick={() => keep(moveUdf(chosen, pick.name, 'up'))}>{tr('ws.p6bp13b.up')}</button>
          <button type="button" disabled={pick.side !== 'selected'} onClick={() => keep(moveUdf(chosen, pick.name, 'down'))}>{tr('ws.p6bp13b.down')}</button>
          <button type="button" onClick={() => setOpen(false)}>{tr('ws.p6bp13b.ok')}</button>
          <button type="button" onClick={() => setOpen(false)}>{tr('ws.p6bp13b.cancel')}</button>
        </div>
      ) : null}
      {ro ? <div className="p6bp4-note">{tr('ws.insp.read_only')}</div> : null}
    </div>
  );
}
