// F49 > 2D-Modeling tab: the Spider 2D-Modeling diagram (floors x sections from two user fields), its settings (General, Fields) and the animation.
// Logic: workspace/logic/model2d.js. Settings are saved with the version in project.ext.F49G. Not built (labelled on screen): current / baseline columns,
// deviation colour, the Activity Types page.
import React, { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent } from 'react';
import * as M from '../logic/model2d.js';

interface Model2dSettings {
  fx: string;
  fy: string;
  sortX: string;
  sortY: string;
  skipBlank: boolean;
  useDelim: boolean;
  delim: string;
  show: string;
  from: string;
  to: string;
  step: number;
  colors: Record<string, string>;
}

interface Model2dCell {
  x: string;
  y: string;
  state: string;
  ids: string[];
}

interface Model2dGrid {
  xs: Array<string | null>;
  ys: string[];
  cells: Model2dCell[];
}

export interface F49Model2dProps {
  api: { setExt: (id: string, next: unknown, label?: string) => void };
  project: {
    ext?: { F49G?: unknown };
    dataDate?: number;
    activities: Array<{ id: string }>;
  };
  table: {
    values: Map<string, Record<string, unknown>>;
    std: Map<string, Record<string, unknown>>;
  };
  cpm: {
    makespan?: number | null;
    S?: Record<string, number>;
    F?: Record<string, number>;
  } | null;
  ext: { fields: Array<{ code: string }> };
  ro?: boolean;
  T: (key: string, vars?: Record<string, unknown>) => string;
  day0: number;
}

export default function F49Model2d({ api, project, table, cpm, ext, ro, T, day0 }: F49Model2dProps) {
  const s = useMemo<Model2dSettings>(() => M.normalize(project.ext && project.ext.F49G), [project]);
  const [play, setPlay] = useState<boolean>(false);
  const [t, setT] = useState<number>(0);
  const end = cpm && cpm.makespan != null ? cpm.makespan : Math.max(0, ...project.activities.map((a) => (cpm && cpm.F && cpm.F[a.id]) || 0));
  const save = (patch: Partial<Model2dSettings>) => { api.setExt('F49G', { ...s, ...patch }, T('m2_title')); };
  useEffect(() => {
    if (!play) return undefined;
    const id = setInterval(() => setT((v) => { if (v + s.step > end) { setPlay(false); return end; } return v + s.step; }), 1000);
    return () => clearInterval(id);
  }, [play, s.step, end]);
  const codes = [...ext.fields.map((f) => f.code), 'WBS', 'Calendar'];
  const value = (id: string, code: string) => { const v = (table.values.get(id) || {})[code]; const r = v !== undefined ? v : (table.std.get(id) || {})[code]; return r instanceof Error ? '' : r; };
  const span = (id: string): [number, number] => [cpm && cpm.S ? cpm.S[id] : 0, cpm && cpm.F ? cpm.F[id] : 0];
  const dd = play ? t : ((project.dataDate ?? 0) | 0);
  const g = useMemo<Model2dGrid>(() => M.build(project, value, span, play ? { ...s, show: 'datadate' } : s, { day0, dd, end }), [project, table, cpm, s, play, dd, day0]);
  const opts = [{ v: '', label: '—' }, ...codes.map((c) => ({ v: c, label: c }))];
  const sel = (val: string, list: Array<{ v: string; label: string }>, on: (v: string) => void, tid: string, label: string) => (
    <select value={val} disabled={ro} aria-label={label} data-testid={tid} onChange={(e: ChangeEvent<HTMLSelectElement>) => on(e.target.value)}>{list.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}</select>
  );
  const cell = (x: string, y: string) => g.cells.find((c) => c.x === x && c.y === y);
  const iso = (d: number) => new Date(day0 + d * 86400000).toISOString().slice(0, 10);
  const sorts = [{ v: 'asc', label: T('m2_asc') }, { v: 'desc', label: T('m2_desc') }];
  return (
    <div data-testid="f49-m2">
      <div className="c01-row" style={{ gap: 12, flexWrap: 'wrap' }}>
        <label>{T('m2_fx')} {sel(s.fx, opts, (v) => save({ fx: v }), 'f49-m2-fx', T('m2_fx'))}</label>
        <label>{T('m2_fy')} {sel(s.fy, opts, (v) => save({ fy: v }), 'f49-m2-fy', T('m2_fy'))}</label>
        <label>{T('m2_sortx')} {sel(s.sortX, sorts, (v) => save({ sortX: v }), 'f49-m2-sortx', T('m2_sortx'))}</label>
        <label>{T('m2_sorty')} {sel(s.sortY, sorts, (v) => save({ sortY: v }), 'f49-m2-sorty', T('m2_sorty'))}</label>
        <label className="c01-check"><input type="checkbox" checked={s.skipBlank} disabled={ro} data-testid="f49-m2-skip" onChange={(e: ChangeEvent<HTMLInputElement>) => save({ skipBlank: !!e.target.checked })} />{T('m2_skip')}</label>
        <label className="c01-check"><input type="checkbox" checked={s.useDelim} disabled={ro} data-testid="f49-m2-usedelim" onChange={(e: ChangeEvent<HTMLInputElement>) => save({ useDelim: !!e.target.checked })} />{T('m2_delim')}</label>
        {sel(s.delim, [{ v: '', label: '—' }, ...g.xs.filter((x): x is string => x != null).map((x) => ({ v: x, label: x || T('m2_blank') }))], (v) => save({ delim: v }), 'f49-m2-delim', T('m2_delim'))}
      </div>
      <div className="c01-row" style={{ gap: 12, flexWrap: 'wrap', marginTop: 6 }}>
        <label>{T('m2_show')} {sel(s.show, (M.SHOW as string[]).map((v) => ({ v, label: T('m2_show_' + v) })), (v) => save({ show: v }), 'f49-m2-show', T('m2_show'))}</label>
        <label>{T('m2_from')} <input type="date" value={s.from} disabled={ro || s.show === 'datadate'} aria-label={T('m2_from')} data-testid="f49-m2-from" onChange={(e: ChangeEvent<HTMLInputElement>) => save({ from: e.target.value })} /></label>
        <label>{T('m2_to')} <input type="date" value={s.to} disabled={ro || s.show !== 'whole'} aria-label={T('m2_to')} data-testid="f49-m2-to" onChange={(e: ChangeEvent<HTMLInputElement>) => save({ to: e.target.value })} /></label>
        <button type="button" className="btn sm" disabled={ro} data-testid="f49-m2-whole" onClick={() => save({ from: '', to: '' })}>{T('m2_whole')}</button>
        {['earlier', 'during', 'bg'].map((k) => <label key={k}>{T('m2_c_' + k)} <input type="color" value={s.colors[k]} disabled={ro} aria-label={T('m2_c_' + k)} data-testid={'f49-m2-color-' + k} onChange={(e: ChangeEvent<HTMLInputElement>) => save({ colors: { ...s.colors, [k]: e.target.value.toUpperCase() } })} /></label>)}
      </div>
      <div className="c01-row" style={{ gap: 12, marginTop: 6 }}>
        <label>{T('m2_step')} {sel(String(s.step), [1, 7, 14, 30].map((v) => ({ v: String(v), label: String(v) })), (v) => save({ step: +v }), 'f49-m2-step', T('m2_step'))}</label>
        <button type="button" className="btn sm" data-testid="f49-m2-play" onClick={() => { if (!play) setT(0); setPlay(!play); }}>{play ? T('m2_stop') : T('m2_play')}</button>
        {play ? <span className="c01-mono" data-testid="f49-m2-moment">{iso(t)}</span> : null}
        <span className="c01-chip warn" title={T('m2_open')} data-testid="f49-m2-open">{T('m2_open_short')}</span>
      </div>
      {!s.fx || !s.fy || s.fx === s.fy ? <div className="c01-muted" style={{ marginTop: 10 }} data-testid="f49-m2-none">{T('m2_need_two')}</div> : (
        <div style={{ overflowX: 'auto', marginTop: 10 }}>
          <table className="c01-tbl" data-testid="f49-m2-grid" aria-label={T('m2_title')}>
            <thead><tr><th scope="col">{s.fy + ' / ' + s.fx}</th>{g.xs.map((x, i) => <th key={i} scope="col">{x == null ? '' : x === '' ? T('m2_blank') : x}</th>)}</tr></thead>
            <tbody>{g.ys.map((y) => (
              <tr key={y}><th scope="row">{y === '' ? T('m2_blank') : y}</th>
                {g.xs.map((x, i) => { const c = x == null ? null : cell(x, y); return (
                  <td key={i} data-testid={c ? 'f49-m2-cell-' + x + '-' + y : undefined} data-state={c ? c.state : ''} title={c ? c.ids.join(', ') : ''}
                    style={{ background: c ? s.colors[c.state] : 'transparent', color: c && c.state !== 'bg' ? '#fff' : undefined, textAlign: 'center', minWidth: 54 }}>{c ? c.ids.length + ' · ' + T('m2_s_' + c.state) : ''}</td>); })}</tr>))}</tbody>
          </table>
        </div>)}
      <div className="c01-row" style={{ marginTop: 8, gap: 12 }} data-testid="f49-m2-legend">{['earlier', 'during', 'bg'].map((k) => <span key={k} className="c01-chip"><span style={{ color: s.colors[k] }}>■</span> {T('m2_c_' + k)}</span>)}</div>
    </div>
  );
}
