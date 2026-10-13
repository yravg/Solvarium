// I-03 Import from text: a three-step dialog of the F16 import wizard. 1 Text (paste or drop, separator, date order, header), 2 Columns (one activity field per column,
// the saved mapping), 3 Review (every row checked before anything is written; add / update / both). The write is ONE api.commit, so undo, version save and the lock / viewer refusals apply.
// Pure logic: logic/importText.js. ASSUMED: saved column mappings stay in this browser, like the import preferences.
import React from 'react';
import * as TX from '../logic/importText.js';
import { Chip, Btn, Check } from './c10kit.jsx';
import { Dialog, Select, Note } from './imexKit.jsx';
import { logAudit } from '../../projects/auditLog.js';
import { bestEffort } from '../../util/safe.js';

const STORE = 'airl.import.textMaps.v1', MAX_DROP = 5e6;   // a dropped file larger than this is refused (every edit re-reviews every row)
const loadMaps = () => { try { const v = JSON.parse(localStorage.getItem(STORE) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { bestEffort('import text: saved column maps unreadable')(e); return {}; } };
const saveMaps = (m) => { try { localStorage.setItem(STORE, JSON.stringify(m)); return true; } catch (e) { bestEffort('import text: storage blocked, the column map is not kept')(e); return false; } };
const SHOWN = 60;

export default function F16Text({ api, onClose }) {
  const t = api.t, app = api.app, viewer = api.role() === 'viewer';
  const [step, setStep] = React.useState(1);
  const [text, setText] = React.useState('');
  const [sep, setSep] = React.useState('auto');
  const [order, setOrder] = React.useState('DMY');
  const [header, setHeader] = React.useState(true);
  const [picked, setPicked] = React.useState(null); // the person's column map; null = the header guess
  const [mode, setMode] = React.useState('both');
  const [skipErr, setSkipErr] = React.useState(true);
  const [maps, setMaps] = React.useState(loadMaps);
  const [mapName, setMapName] = React.useState('');
  const [err, setErr] = React.useState('');
  const parsed = React.useMemo(() => TX.parseText(text, { sep, header }), [text, sep, header]);
  const guess = React.useMemo(() => TX.guessTargets(parsed.headers), [parsed.headers.join('\u0001')]); // eslint-disable-line react-hooks/exhaustive-deps
  const mapping = picked && picked.length === parsed.cols ? picked : guess;
  const project = api.project();
  const ctx = React.useMemo(() => ({ E: api.engine(), day0: app && app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15) }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const P = React.useMemo(() => (parsed.body.length ? TX.plan(project, parsed.body, mapping, { order, ctx }) : null), [parsed, mapping, order, project, ctx]);
  const n = P ? TX.eligible(P, mode).length : 0;
  const setTarget = (i, v) => setPicked(mapping.map((x, k) => (k === i ? v : x)));
  const onDrop = async (e) => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f && f.text) { if (f.size > MAX_DROP) { setErr(t('ws.imx.tx_too_big')); return; } setErr(''); setText(await f.text()); setPicked(null); } };
  const sample = (i) => (parsed.body[0] ? parsed.body[0][i] : '');
  const saveMap = () => { const name = mapName.trim(); if (!name) return; const next = { ...maps, [name]: { mapping, sep, order, header } }; if (saveMaps(next)) { setMaps(next); api.toast(t('ws.imx.tx_saved', { name })); } };
  const loadMap = (name) => { const m = maps[name]; if (!m) return; setSep(m.sep); setOrder(m.order); setHeader(m.header); setPicked(m.mapping); setMapName(name); };
  const importNow = () => {
    setErr('');
    const W = TX.apply(project, P, { mode, skipErrors: skipErr, ctx });
    if (!W.ok) { setErr(W.failed.slice(0, 3).map(f => t('ws.imx.tx_row_err', { n: f.n, msg: f.msg })).join(' · ')); return; }
    const r = api.commit(W.project, t('ws.imx.tx_label', { a: W.added.length, u: W.updated.length }));
    if (!r.ok) { setErr(String(r.error || t('ws.imx.tx_locked'))); return; }
    try { logAudit('import', { subject: t('ws.imx.tx_title'), message: t('ws.imx.tx_label', { a: W.added.length, u: W.updated.length }), kind: 'text', activities: W.added.length + W.updated.length }); } catch (e) { bestEffort('import text: audit log unavailable')(e); }
    api.toast(W.failed.length ? t('ws.imx.tx_done_part', { a: W.added.length, u: W.updated.length, f: W.failed.length }) : t('ws.imx.tx_done', { a: W.added.length, u: W.updated.length }));
    onClose();
  };
  const why = step < 3 ? '' : viewer ? t('ws.imx.tx_viewer') : !P ? t('ws.imx.tx_empty') : P.mapError ? t('ws.imx.tx_map_err') : !skipErr && P.counts.errors ? t('ws.imx.tx_has_err') : n === 0 ? t('ws.imx.tx_nothing') : '';
  const rows = P ? [...P.rows].sort((a, b) => (b.status === 'error') - (a.status === 'error') || a.n - b.n).slice(0, SHOWN) : [];
  const cell = (r, k) => (r[k] === undefined || r[k] === '' ? '' : r[k]);
  const chip = (s) => <Chip kind={s === 'error' ? 'bad' : s === 'update' ? 'warn' : s === 'same' ? 'na' : 'good'} testid={undefined}>{t('ws.imx.tx_r_' + s)}</Chip>;
  return (
    <Dialog title={t('ws.imx.tx_title')} sub={project.name} onClose={onClose} width={900} testid="f16-text"
      chip={<span role="tablist" aria-label={t('ws.a11y.sections')} className="imx-acts">{[1, 2, 3].map(k => <button key={k} type="button" role="tab" className={'c4-btn' + (step === k ? ' primary' : '')} aria-selected={step === k} onClick={() => setStep(k)} data-testid={'tx-step-' + k}>{t('ws.imx.tx_s' + k)}</button>)}</span>}>
      {step === 1 ? (
        <>
          <textarea className="c10-input imx-mono" rows={9} value={text} onChange={(e) => { setText(e.target.value); setPicked(null); }} onDrop={onDrop} onDragOver={(e) => e.preventDefault()} spellCheck={false}
            placeholder={t('ws.imx.tx_ph')} aria-label={t('ws.imx.tx_text')} data-testid="tx-text" style={{ width: '100%', resize: 'vertical' }} />
          <div className="imx-row">
            <label className="imx-lab">{t('ws.imx.tx_sep')}<Select value={sep} onChange={setSep} label={t('ws.imx.tx_sep')} testid="tx-sep" options={['auto', 'tab', ';', ',', 'fixed'].map(v => ({ v, label: t('ws.imx.tx_sep_' + (v === ';' ? 'semi' : v === ',' ? 'comma' : v)) }))} /></label>
            <label className="imx-lab">{t('ws.imx.tx_order')}<Select value={order} onChange={setOrder} label={t('ws.imx.tx_order')} testid="tx-order" options={TX.ORDERS.map(v => ({ v, label: TX.orderLabel(v) }))} /></label>
            <Check checked={header} onChange={setHeader} label={t('ws.imx.tx_header')} testid="tx-header" />
            <span className="c4-grow" />
            <Chip kind="na" testid="tx-size">{t('ws.imx.tx_size', { l: parsed.lines, c: parsed.cols })}</Chip>
          </div>
          {!text.trim() ? <Note testid="tx-empty">{t('ws.imx.tx_empty')}</Note> : null}
        </>) : null}
      {step === 2 ? (
        <>
          <div className="c4-muted">{t('ws.imx.tx_cols_note')}</div>
          <div className="c10-tbl-wrap"><table className="c4-tbl" data-testid="tx-cols">
            <thead><tr><th scope="col">{t('ws.imx.tx_col_in')}</th><th scope="col">{t('ws.imx.tx_col_sample')}</th><th scope="col">{t('ws.imx.tx_col_maps')}</th></tr></thead>
            <tbody>{parsed.headers.map((h, i) => (
              <tr key={i}><td>{h}</td><td className="imx-mono">{sample(i)}</td>
                <td><Select value={mapping[i] || 'skip'} onChange={(v) => setTarget(i, v)} label={t('ws.imx.tx_maps_for', { col: h })} testid={'tx-map-' + i} options={TX.TARGETS.map(v => ({ v, label: t('ws.imx.tx_t_' + v) }))} /></td></tr>))}</tbody>
          </table></div>
          {P && P.mapError ? <div className="c8-banner bad" role="alert" data-testid="tx-map-err"><span>{t('ws.imx.tx_map_err')}</span></div> : null}
          <div className="imx-row">
            <label className="imx-lab">{t('ws.imx.tx_map_name')}<input className="c10-input" value={mapName} onChange={(e) => setMapName(e.target.value)} data-testid="tx-map-name" aria-label={t('ws.imx.tx_map_name')} /></label>
            <Btn tip="ws.imx.tip_tx_save" onClick={saveMap} disabled={!mapName.trim()} testid="tx-map-save">{t('ws.imx.tx_map_save')}</Btn>
            {Object.keys(maps).length ? <label className="imx-lab">{t('ws.imx.tx_map_load')}<Select value="" onChange={loadMap} label={t('ws.imx.tx_map_load')} testid="tx-map-load" options={[{ v: '', label: '—' }, ...Object.keys(maps).map(v => ({ v, label: v }))]} /></label> : null}
          </div>
        </>) : null}
      {step === 3 ? (
        P ? (
          <>
            {P.mapError ? <div className="c8-banner bad" role="alert" data-testid="tx-map-err3"><span>{t('ws.imx.tx_map_err')}</span></div> : (
              <>
                <div className="imx-acts" data-testid="tx-counts">
                  <Chip kind="na" testid="tx-n-rows">{t('ws.imx.tx_c_rows', { n: P.counts.rows })}</Chip><Chip kind="good" testid="tx-n-ready">{t('ws.imx.tx_c_ready', { n: P.counts.ready })}</Chip>
                  <Chip kind={P.counts.errors ? 'bad' : 'na'} testid="tx-n-errors">{t('ws.imx.tx_c_errors', { n: P.counts.errors })}</Chip><Chip kind="na" testid="tx-n-split">{t('ws.imx.tx_c_split', { a: P.counts.new, u: P.counts.update })}</Chip>
                </div>
                <div className="c10-tbl-wrap" style={{ maxHeight: 260, overflow: 'auto' }}><table className="c4-tbl" data-testid="tx-review">
                  <thead><tr><th scope="col">#</th><th scope="col">{t('ws.imx.tx_t_id')}</th><th scope="col">{t('ws.imx.tx_t_name')}</th><th scope="col" className="n">{t('ws.imx.tx_t_dur')}</th><th scope="col">{t('ws.imx.tx_t_snet')}</th><th scope="col">{t('ws.imx.tx_t_preds')}</th><th scope="col">{t('ws.imx.tx_t_res')}</th><th scope="col">{t('ws.imx.tx_result')}</th></tr></thead>
                  <tbody>{rows.map(r => (
                    <tr key={r.n} className={r.status === 'error' ? 'imx-bad' : ''} data-testid={'tx-row-' + r.n}>
                      <td>{r.n}</td><td className="imx-mono">{r.id}</td><td>{r.name}</td><td className="n">{cell(r, 'dur')}</td><td className="imx-mono">{r.snet}</td>
                      <td className="imx-mono">{r.preds.map(l => l.id).join(', ')}</td><td>{r.res.join(', ')}</td>
                      <td>{chip(r.status)} <span className={r.status === 'error' ? 'imx-fail' : 'c4-muted'}>{r.status === 'error' ? r.errors[0] : r.note}</span></td>
                    </tr>))}</tbody>
                </table></div>
                {P.rows.length > SHOWN ? <div className="c4-muted">{t('ws.imx.tx_first', { n: SHOWN })}</div> : null}
                <div className="imx-row">
                  <label className="imx-lab">{t('ws.imx.tx_mode')}<Select value={mode} onChange={setMode} label={t('ws.imx.tx_mode')} testid="tx-mode" options={TX.MODES.map(v => ({ v, label: t('ws.imx.tx_mode_' + v) }))} /></label>
                  <Check checked={skipErr} onChange={setSkipErr} label={t('ws.imx.tx_skip_err')} testid="tx-skip" />
                </div>
              </>)}
          </>
        ) : <Note testid="tx-empty3">{t('ws.imx.tx_empty')}</Note>) : null}
      {err ? <div className="c8-banner bad" role="alert" data-testid="tx-error"><span>{err}</span></div> : null}
      <div className="imx-acts">
        {why ? <span className="c4-muted" data-testid="tx-why">{why}</span> : null}
        <span className="c4-grow" />
        {step < 3 ? <Btn tip="ws.imx.tip_tx_next" onClick={() => setStep(step + 1)} disabled={!parsed.body.length} testid="tx-next">{t('ws.imx.tx_next')}</Btn> : null}
        {step === 3 ? <Btn kind="primary" tip="ws.imx.tip_tx_import" onClick={importNow} disabled={!!why} title={why || undefined} testid="tx-go">{t('ws.imx.tx_import', { n })}</Btn> : null}
        <Btn tip="ws.imx.tip_cancel" onClick={onClose} testid="tx-cancel">{t('ws.imx.cancel')}</Btn>
      </div>
    </Dialog>
  );
}
