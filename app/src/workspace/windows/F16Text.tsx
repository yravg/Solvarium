// I-03 Import from text: a three-step dialog of the F16 import wizard. 1 Text (paste or drop, separator, date order, header), 2 Columns (one activity field per column,
// the saved mapping), 3 Review (every row checked before anything is written; add / update / both). The write is ONE api.commit, so undo, version save and the lock / viewer refusals apply.
// Pure logic: logic/importText.js. ASSUMED: saved column mappings stay in this browser, like the import preferences.
import React, { useState, useEffect, useMemo, useDeferredValue } from 'react';
import type { DragEvent } from 'react';
import * as TX from '../logic/importText.js';
import { Chip, Btn, Check, Sec, Kpi } from './c10kit.tsx';
import { Dialog, Select, Note } from './imexKit.tsx';
import './c08.css';   // the .c8-banner look of the refused-row box and the map error (the dialog is on its own, not inside a C8 window)
import { logAudit } from '../../projects/auditLog.js';
import { bestEffort } from '../../util/safe.js';
import { trialExpired } from '../../projects/role.js';

interface SavedTextMap {
  mapping: string[];
  sep: string;
  order: string;
  header: boolean;
}

interface PlanRow {
  n: number;
  id: string;
  name: string;
  dur?: number | string;
  snet?: string;
  preds: { id: string }[];
  res: string[];
  status: string;
  errors: string[];
  note?: string;
  [k: string]: unknown;
}

interface TextPlan {
  mapError?: boolean;
  counts: { rows: number; ready: number; errors: number; new: number; update: number };
  rows: PlanRow[];
}

export interface F16TextApi {
  t: (k: string, v?: Record<string, unknown>) => string;
  role: () => string;
  project: () => { name?: string; [k: string]: unknown };
  engine: () => unknown;
  commit: (proj: unknown, label: string) => { ok: boolean; error?: string };
  toast: (msg: string) => void;
  app?: { startUTC?: () => number; [k: string]: unknown };
}

export interface F16TextProps {
  api: F16TextApi;
  onClose: () => void;
}

const STORE = 'airl.import.textMaps.v1', MAX_DROP = 5e6;   // a dropped file larger than this is refused (every edit re-reviews every row)
const loadMaps = (): Record<string, SavedTextMap> => { try { const v = JSON.parse(localStorage.getItem(STORE) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { bestEffort('import text: saved column maps unreadable')(e); return {}; } };
const saveMaps = (m: Record<string, SavedTextMap>): boolean => { try { localStorage.setItem(STORE, JSON.stringify(m)); return true; } catch (e) { bestEffort('import text: storage blocked, the column map is not kept')(e); return false; } };
const SHOWN = 60, LOAD_LINES = 80, HOLD_MS = 400;   // from this many lines the Reading panel (board A-04: 240 lines) stands in for the Columns and Review sections while the parse is pending

export default function F16Text({ api, onClose }: F16TextProps) {
  const t = api.t, app = api.app, viewer = api.role() === 'viewer';
  const [text, setText] = useState<string>('');
  const dtext = useDeferredValue(text);   // the parse and the review run on the deferred text, so a long paste shows the Parsing panel first
  const pending = dtext !== text;
  const bigNow = Boolean(text.trim() && text.split('\n').length >= LOAD_LINES);
  const [hold, setHold] = useState<boolean>(false);   // the Reading panel stays up a moment after a mid-size paste, so the state can be seen before the review replaces it
  useEffect(() => { if (!bigNow) { setHold(false); return undefined; } setHold(true); if (pending) return undefined; const h = setTimeout(() => setHold(false), HOLD_MS); return () => clearTimeout(h); }, [bigNow, pending, dtext]);
  const [sep, setSep] = useState<string>('auto');
  const [order, setOrder] = useState<string>('DMY');
  const [headerPick, setHeader] = useState<boolean | null>(null); // null = auto: the first line is a header when it reads as column names (A-04)
  const [picked, setPicked] = useState<string[] | null>(null); // the person's column map; null = the header guess
  const [mode, setMode] = useState<string>('both');
  const [skipErr, setSkipErr] = useState<boolean>(true);
  const [maps, setMaps] = useState<Record<string, SavedTextMap>>(loadMaps);
  const [mapName, setMapName] = useState<string>(() => t('ws.imx.tx_map_default', { name: (api.project() || {}).name || '' }));
  const [err, setErr] = useState<string>('');
  const header: boolean = headerPick === null ? TX.looksLikeHeader(dtext, sep) : headerPick;
  const parsed = useMemo(() => TX.parseText(dtext, { sep, header }) as { headers: string[]; body: string[][]; lines: number; cols: number }, [dtext, sep, header]);
  const guess = useMemo<string[]>(() => TX.guessTargets(parsed.headers, header), [parsed.headers.join('\u0001'), header]); // eslint-disable-line react-hooks/exhaustive-deps
  const mapping = picked && picked.length === parsed.cols ? picked : guess;
  const project = api.project();
  const ctx = useMemo(() => ({ E: api.engine(), day0: app && app.startUTC ? app.startUTC() : Date.UTC(2024, 6, 15) }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const P = useMemo<TextPlan | null>(() => (parsed.body.length ? (TX.plan(project, parsed.body, mapping, { order, ctx }) as unknown as TextPlan) : null), [parsed, mapping, order, project, ctx]);
  const n = P ? TX.eligible(P, mode).length : 0;
  const setTarget = (i: number, v: string) => setPicked(mapping.map((x, k) => (k === i ? v : x)));
  const onDrop = async (e: DragEvent<HTMLTextAreaElement>) => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f && f.text) { if (f.size > MAX_DROP) { setErr(t('ws.imx.tx_too_big')); return; } setErr(''); setText(await f.text()); setPicked(null); } };
  const sample = (i: number): string => (parsed.body[0] ? parsed.body[0][i] : '');
  const saveMap = () => { const name = mapName.trim(); if (!name) return; const next = { ...maps, [name]: { mapping, sep, order, header } }; if (saveMaps(next)) { setMaps(next); api.toast(t('ws.imx.tx_saved', { name })); } };
  const loadMap = (name: string) => { const m = maps[name]; if (!m) return; setSep(m.sep); setOrder(m.order); setHeader(m.header); setPicked(m.mapping); setMapName(name); };
  const importNow = () => {
    setErr('');
    const W = TX.apply(project, P, { mode, skipErrors: skipErr, ctx });
    if (!W.ok) { setErr(W.failed.slice(0, 3).map((f: { n: number; msg: string }) => t('ws.imx.tx_row_err', { n: f.n, msg: f.msg })).join(' · ')); return; }
    const r = api.commit(W.project, t('ws.imx.tx_label', { a: W.added.length, u: W.updated.length }));
    if (!r.ok) { setErr(String(r.error || t('ws.imx.tx_locked'))); return; }
    try { logAudit('import', { subject: t('ws.imx.tx_title'), message: t('ws.imx.tx_label', { a: W.added.length, u: W.updated.length }), kind: 'text', activities: W.added.length + W.updated.length }); } catch (e) { bestEffort('import text: audit log unavailable')(e); }
    api.toast(W.failed.length ? t('ws.imx.tx_done_part', { a: W.added.length, u: W.updated.length, f: W.failed.length }) : t('ws.imx.tx_done', { a: W.added.length, u: W.updated.length }));
    onClose();
  };
  const why = viewer ? (trialExpired() ? t('trial.reason_expired') : t('ws.imx.tx_viewer')) : pending ? t('ws.imx.tx_parsing') : !P ? t('ws.imx.tx_empty_why') : P.mapError ? t('ws.imx.tx_map_err') : !skipErr && P.counts.errors ? t('ws.imx.tx_has_err') : n === 0 ? t('ws.imx.tx_nothing') : '';
  const rows = P ? [...P.rows].sort((a, b) => Number(b.status === 'error') - Number(a.status === 'error') || a.n - b.n).slice(0, SHOWN) : [];
  const cell = (r: PlanRow, k: string): string => (r[k] === undefined || r[k] === '' ? '' : String(r[k]));
  const step = !parsed.body.length ? 1 : P && P.mapError ? 2 : 3;   // the page shows all three sections; the chip says which one the person is on
  const loadLines = (pending || hold) && bigNow ? text.split('\n').length : 0;
  const rowsShown = P ? Math.min(SHOWN, P.rows.length) : 0;
  return (
    <Dialog title={t('ws.imx.tx_title')} tag="F4 · F12 import" sub={(project.name || '') + ' · ' + t('ws.imx.tx_sub')} onClose={onClose} width={900} testid="f16-text"
      chip={<Chip kind="info" testid="tx-step">{'i ' + t('ws.imx.tx_stepof', { n: step, name: t('ws.imx.tx_s' + step).replace(/^\d · /, '') })}</Chip>}>
      <Sec title={t('ws.imx.tx_s1')}>
        <textarea className="c10-input imx-mono" rows={9} value={text} onChange={(e) => { setText(e.target.value); setPicked(null); }} onDrop={onDrop} onDragOver={(e: DragEvent<HTMLTextAreaElement>) => e.preventDefault()} spellCheck={false}
          placeholder={t('ws.imx.tx_ph')} aria-label={t('ws.imx.tx_text')} data-testid="tx-text" style={{ width: '100%', resize: 'vertical' }} />
        <div className="imx-row">
          <div className="imx-lab"><span id="tx-sep-l">{t('ws.imx.tx_sep')}</span>
            <div className="imx-seg" role="radiogroup" aria-labelledby="tx-sep-l" data-testid="tx-sep">
              {['auto', 'tab', ';', ',', 'fixed'].map(v => <button key={v} type="button" role="radio" aria-checked={sep === v} className={sep === v ? 'on' : ''} title={t('ws.imx.tx_sep_' + (v === ';' ? 'semi' : v === ',' ? 'comma' : v))} onClick={() => setSep(v)} data-testid={'tx-sep-' + v}>{v === 'auto' || v === 'tab' || v === 'fixed' ? t('ws.imx.tx_sepb_' + v) : v}</button>)}
            </div>
          </div>
          <label className="imx-lab">{t('ws.imx.tx_order')}<Select value={order} onChange={setOrder} label={t('ws.imx.tx_order')} testid="tx-order" options={(TX.ORDERS as string[]).map(v => ({ v, label: TX.orderLabel(v) }))} /></label>
          <Check checked={header} onChange={setHeader} label={t('ws.imx.tx_header')} testid="tx-header" />
          <span className="c4-grow" />
          <span className="c4-muted" data-testid="tx-size">{t('ws.imx.tx_size', { l: parsed.lines, c: parsed.cols })}</span>
        </div>
      </Sec>
      {!text.trim() ? <Note testid="tx-empty">{t('ws.imx.tx_empty')}</Note> : loadLines >= LOAD_LINES ? (
        <div className="imx-load" role="status" data-testid="tx-loading"><span className="c4-muted">{t('ws.imx.tx_loading', { n: loadLines.toLocaleString() })}</span><i className="imx-skel" /><i className="imx-skel" /><i className="imx-skel" />
          <div className="imx-prog" role="progressbar" aria-label={t('ws.imx.tx_loading', { n: loadLines.toLocaleString() })}><i /></div></div>
      ) : (
        <>
          <Sec title={t('ws.imx.tx_s2')}>
            <div className="imx-box">
              <div className="c4-muted imx-box-h">{t('ws.imx.tx_cols_note')}</div>
              <table className="c4-tbl" data-testid="tx-cols">
                <thead><tr><th scope="col">{t('ws.imx.tx_col_in')}</th><th scope="col">{t('ws.imx.tx_col_sample')}</th><th scope="col">{t('ws.imx.tx_col_maps')}</th></tr></thead>
                <tbody>{parsed.headers.map((h, i) => (
                  <tr key={i}><td>{h}</td><td className="imx-mono c4-muted">{sample(i)}</td>
                    <td><Select value={mapping[i] || 'skip'} onChange={(v) => setTarget(i, v)} label={t('ws.imx.tx_maps_for', { col: h })} invalid={!!(P && P.mapError) && (mapping[i] || 'skip') === 'skip'} testid={'tx-map-' + i} options={(TX.TARGETS as string[]).map(v => ({ v, label: t('ws.imx.tx_t_' + v) }))} /></td></tr>))}</tbody>
              </table>
            </div>
            {P && P.mapError ? <div className="c8-banner bad" role="alert" data-testid="tx-map-err"><span>{'✕ ' + t('ws.imx.tx_map_err')}</span></div> : null}
            <div className="imx-row">
              <Btn tip="ws.imx.tip_tx_save" onClick={saveMap} disabled={!mapName.trim()} testid="tx-map-save">{t('ws.imx.tx_map_save_as', { name: mapName.trim() })}</Btn>
              <input className="c10-input imx-w-name" value={mapName} onChange={(e) => setMapName(e.target.value)} data-testid="tx-map-name" aria-label={t('ws.imx.tx_map_name')} />
              <span className="c4-muted"><span className="imx-assumed">{t('ws.imx.assumed')}</span> {t('ws.imx.tx_map_kept')}</span>
              {Object.keys(maps).length ? <label className="imx-lab">{t('ws.imx.tx_map_load')}<Select value="" onChange={loadMap} label={t('ws.imx.tx_map_load')} testid="tx-map-load" options={[{ v: '', label: '—' }, ...Object.keys(maps).map(v => ({ v, label: v }))]} /></label> : null}
            </div>
          </Sec>
          <Sec title={t('ws.imx.tx_s3')}>
            {P ? (P.mapError ? <div className="c8-banner bad" role="alert" data-testid="tx-map-err3"><span>{'✕ ' + t('ws.imx.tx_map_err')}</span></div> : (
              <>
                <div className="imx-tiles4" data-testid="tx-counts">
                  <Kpi label={t('ws.imx.tx_k_rows')} value={P.counts.rows} testid="tx-n-rows" />
                  <Kpi label={t('ws.imx.tx_k_ready')} value={P.counts.ready} sub="✓" testid="tx-n-ready" />
                  <Kpi label={t('ws.imx.tx_k_errors')} value={P.counts.errors} sub={P.counts.errors ? t('ws.imx.tx_k_row', { n: P.rows.filter(r => r.status === 'error').map(r => r.n).slice(0, 3).join(', ') }) : null} testid="tx-n-errors" />
                  <Kpi label={t('ws.imx.tx_k_split')} value={P.counts.new + ' / ' + P.counts.update} testid="tx-n-split" />
                </div>
                <div className="imx-box">
                  <div className="c4-muted imx-box-h">{t('ws.imx.tx_firstn', { n: rowsShown })}</div>
                  <div style={{ maxHeight: 260, overflow: 'auto' }}><table className="c4-tbl" data-testid="tx-review">
                    <thead><tr><th scope="col">#</th><th scope="col">{t('ws.imx.tx_h_id')}</th><th scope="col">{t('ws.imx.tx_h_name')}</th><th scope="col" className="n">{t('ws.imx.tx_h_dur')}</th><th scope="col">{t('ws.imx.tx_h_snet')}</th><th scope="col">{t('ws.imx.tx_h_preds')}</th><th scope="col">{t('ws.imx.tx_h_res')}</th><th scope="col">{t('ws.imx.tx_result')}</th></tr></thead>
                    <tbody>{rows.map(r => (
                      <tr key={r.n} className={r.status === 'error' ? 'imx-bad' : ''} data-testid={'tx-row-' + r.n}>
                        <td>{r.n}</td><td className="imx-mono">{r.id}</td><td>{r.name}</td><td className="n">{cell(r, 'dur')}</td><td className={'imx-mono' + (r.status === 'error' && r.errors[0] && /start|snet/i.test(r.errors[0]) ? ' imx-fail' : '')}>{r.snet}</td>
                        <td className="imx-mono">{r.preds.map(l => l.id).join(', ')}</td><td>{r.res.join(', ')}</td>
                        <td>{r.status === 'error' ? <Chip kind="bad">{'✕ ' + r.errors[0]}</Chip> : r.status === 'update' ? <Chip kind="warn">{'! ' + t('ws.imx.tx_r_update') + (r.note ? ': ' + r.note : '')}</Chip> : <Chip kind={r.status === 'same' ? 'na' : 'good'}>{'✓ ' + t('ws.imx.tx_r_' + r.status)}</Chip>}</td>
                      </tr>))}</tbody>
                  </table></div>
                </div>
              </>)) : <Note testid="tx-empty3">{t('ws.imx.tx_empty')}</Note>}
          </Sec>
        </>)}
      {P && !P.mapError && P.counts.errors ? <div className="c8-banner bad" role="alert" data-testid="tx-bad"><span>{'✕ ' + (P.counts.errors === 1 ? t('ws.imx.tx_bad', { n: P.rows.find(r => r.status === 'error')?.n }) : t('ws.imx.tx_bads', { n: P.counts.errors }))}</span></div> : null}
      {err ? <div className="c8-banner bad" role="alert" data-testid="tx-error"><span>{err}</span></div> : null}
      <div className="imx-foot3">
        <div className="imx-modes" role="radiogroup" aria-label={t('ws.imx.tx_mode')} data-testid="tx-mode">
          {(TX.MODES as string[]).map(v => <label key={v} className="c4-check"><input type="radio" name="tx-mode" checked={mode === v} onChange={() => setMode(v)} data-testid={'tx-mode-' + v} /><span>{t('ws.imx.tx_mode_' + v)}</span></label>)}
        </div>
        <div className="imx-foot3-r">
          {P && !P.mapError ? <span className="c4-muted" role="status" data-testid="tx-ready-of">{t('ws.imx.tx_ready_of', { n: P.counts.ready, m: P.counts.rows })}</span> : null}
          <Check checked={skipErr} onChange={setSkipErr} label={t('ws.imx.tx_skip_err')} testid="tx-skip" />
          <div className="imx-acts">
            <Btn kind="primary" tip="ws.imx.tip_tx_import" onClick={importNow} disabled={!!why} title={why || undefined} testid="tx-go">{t(n === 0 ? 'ws.imx.tx_import_0' : n === 1 ? 'ws.imx.tx_import_1' : 'ws.imx.tx_import', { n })}{n > 0 ? <span className="imx-badge" aria-hidden="true">{n}</span> : null}</Btn>
            <Btn tip="ws.imx.tip_cancel" onClick={onClose} testid="tx-cancel">{t('ws.imx.cancel')}</Btn>
          </div>
        </div>
      </div>
      {why && (P || !text.trim()) ? <div className="c4-muted" data-testid="tx-why">{why}</div> : null}
    </Dialog>
  );
}
