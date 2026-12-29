// A-03 F50 "Review translations" tab: a human reviews the machine-drafted ws.* strings of one draft locale at a time (accept, edit, flag, accept the selection),
// sees the placeholder check per string, exports the decisions as JSON and marks the locale reviewed once no Draft or Flagged string is left.
// Rules: logic/transReview.js. State (decisions per locale, locales marked reviewed) is kept by F50Window in the F50 per-user pref.
import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { ChangeEvent, Dispatch, SetStateAction } from 'react';
import { TABLES, LOADERS, loadTable } from '../../i18n/index.js';
import * as R from '../logic/transReview.ts';
import { Chip, Btn, Sel, saveText } from './c12kit.tsx';

interface ReviewLocale {
  code: string;
  name: string;
  rtl?: boolean;
}

interface PlaceholderCheck {
  ok: boolean;
  missing: string[];
  extra: string[];
  empty?: boolean;
  long?: boolean;
}

interface ReviewRow {
  key: string;
  src: string;
  text: string;
  state: 'draft' | 'accepted' | 'edited' | 'flagged';
  check: PlaceholderCheck;
  dec: { was?: string; note?: string };
}

interface ReviewTally {
  done: number;
  total: number;
  left: number;
  edited: number;
  accepted: number;
  draft: number;
  flagged: number;
  [k: string]: number;
}

interface CsvReport {
  error?: string;
  applied?: number;
  skipped?: { line: number; key?: string; reason: string }[];
}

export interface F50ReviewApi {
  t: (k: string, v?: Record<string, unknown>) => string;
  app?: unknown;
}

export interface F50ReviewProps {
  api: F50ReviewApi;
  ro: boolean;
  review: Record<string, unknown> | null;
  setReview: (next: Record<string, unknown> | ((cur: Record<string, unknown>) => Record<string, unknown>)) => void;
  signed: string[] | null;
  setSigned: Dispatch<SetStateAction<string[]>>;
}

const PAGE = 120, MAX_CSV = 3e6;   // a CSV over 3 MB is not a review file
const GLYPH: Record<string, string> = { draft: '⚠ ', accepted: '✓ ', edited: '✎ ', flagged: '⚑ ', error: '✕ ' };   // mock A-03: every status chip carries its glyph
const KIND: Record<string, string> = { draft: 'warn', accepted: 'good', edited: 'good', flagged: 'bad' };

export default function F50Review({ api, ro, review, setReview, signed, setSigned }: F50ReviewProps) {
  const t = api.t;
  const list = useMemo<ReviewLocale[]>(() => R.reviewLocales() as ReviewLocale[], []);
  const [code, setCode] = useState<string>(() => (list[0] && list[0].code) || '');
  const [view, setView] = useState<string>('open');
  const [group, setGroup] = useState<string>('');
  const [q, setQ] = useState<string>('');
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [edit, setEdit] = useState<{ key: string; mode: 'edit' | 'flag'; text: string } | null>(null);
  const [limit, setLimit] = useState<number>(PAGE);
  const [msg, setMsg] = useState<string>('');
  const [, bump] = useState<number>(0);
  useEffect(() => { let on = true; Object.keys(LOADERS).forEach(c => loadTable(c).then(() => on && bump(n => n + 1))); return () => { on = false; }; }, []);
  const loc = list.find(l => l.code === code) || list[0];
  const decisions = ((review && review[code]) || {}) as Record<string, unknown>;
  const rows = R.reviewRows(code, TABLES, decisions) as ReviewRow[] | null;
  const n = rows ? R.tally(rows) as ReviewTally : null;
  const so = rows ? R.signOff(rows) as { ok: boolean; left: number; draft: number; flagged: number } : null;
  const isSigned = !!rows && !!so && so.ok && (signed || []).includes(code);
  const shown: ReviewRow[] = rows ? R.filterRows(rows, { view, group, q }) as ReviewRow[] : [];
  const setDec = (next: Record<string, unknown>) => setReview(cur => ({ ...(cur || {}), [code]: next }));
  const act = (row: ReviewRow, op: string, arg?: string) => { setDec(R.decide(decisions, row, op, arg)); setEdit(null); setMsg(''); };
  const pickLocale = (c: string) => { setCode(c); setSel({}); setEdit(null); setGroup(''); setLimit(PAGE); setMsg(''); };
  const setFilter = (f: (v: string) => void) => (v: string) => { f(v); setLimit(PAGE); setSel({}); };
  const chosen = shown.filter(r => sel[r.key]);
  const batch = () => { const r = R.acceptMany(decisions, chosen); setDec(r.decisions); setSel({}); setMsg(t('ws.uia.a3_accepted_n', { n: r.accepted, s: r.skipped })); };
  const toggleSigned = () => setSigned(cur => { const c = cur || []; return c.includes(code) ? c.filter(x => x !== code) : [...c, code]; });
  const why = ro ? t('ws.bar.viewer_ro') : undefined;
  const errText = (r: { check: PlaceholderCheck }): string => [...r.check.missing.map(s => t('ws.uia.a3_ph_missing', { slot: s })), ...r.check.extra.map(s => t('ws.uia.a3_ph_extra', { slot: s })), ...(r.check.empty ? [t('ws.uia.a3_empty_text')] : [])].join(' ');
  const dir = loc && loc.rtl ? 'rtl' : 'ltr';
  const csvIn = useRef<HTMLInputElement | null>(null), stIn = useRef<HTMLInputElement | null>(null);
  const [rep, setRep] = useState<CsvReport | null>(null);   // the last CSV import: { what, applied, skipped: [{ line, key, reason }] } or { error }
  // A-03 CSV: read the chosen file, hand its text to `apply` (pure, logic/transReview.js) and show what was applied and what was skipped, with the reason.
  const readCsv = async (ev: ChangeEvent<HTMLInputElement>, apply: (text: string) => CsvReport) => {
    const f = ev.target.files && ev.target.files[0]; ev.target.value = '';
    if (!f) return;
    if (f.size > MAX_CSV) { setRep({ error: t('ws.uia.a3_csv_big') }); return; }
    try { const r = apply(await f.text()); setRep(r.error ? { error: t('ws.uia.a3_csv_cols') } : r); } catch { setRep({ error: t('ws.uia.a3_csv_read') }); }
  };
  const importStrings = (ev: ChangeEvent<HTMLInputElement>) => readCsv(ev, (text) => { const r = R.applyReviewCsv(code, rows, decisions, text); if (!r.error) { setDec(r.decisions); setSel({}); setEdit(null); } return r; });
  const importStatus = (ev: ChangeEvent<HTMLInputElement>) => readCsv(ev, (text) => { const r = R.applyStatusCsv(TABLES, review, signed, text); if (!r.error && r.signed) setSigned(r.signed); return r; });

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(190px, 230px) 1fr', gap: 12, alignItems: 'start' }} data-testid="f50-review">
      <div>
        <div className="c4-note" id="f50r-locales">{t('ws.uia.a3_locales')}</div>
        <div role="group" aria-labelledby="f50r-locales" style={{ display: 'grid', gap: 4, marginTop: 4 }}>
          {list.map(l => {
            const rr = R.reviewRows(l.code, TABLES, (review && review[l.code]) || {}) as ReviewRow[] | null;
            const tt = rr ? R.tally(rr) as ReviewTally : null;
            const rev = !!rr && R.signOff(rr).ok && (signed || []).includes(l.code);
            return (
              <button key={l.code} type="button" className={'c4-btn c4-loc' + (l.code === code ? ' on' : '')} aria-pressed={l.code === code} data-testid={'f50r-loc-' + l.code} onClick={() => pickLocale(l.code)}>
                <span className="top"><b lang={l.code} dir={l.rtl ? 'rtl' : 'ltr'}>{l.name}</b><Chip kind={rev ? 'good' : 'warn'}>{(rev ? '' : '⚠ ') + (rev ? t('ws.c12.f50_reviewed') : t('ws.c12.f50_draft'))}</Chip></span>
                <div className="c4-muted c4-mono" data-testid={'f50r-prog-' + l.code}>{tt ? t('ws.uia.a3_progress', { code: l.code, done: tt.done, total: tt.total }) : l.code + ' · ' + t('ws.c12.f50_loading')}</div>
                <div className="bar" aria-hidden="true"><i style={{ width: (tt && tt.total ? Math.round(100 * tt.done / tt.total) : 0) + '%' }} /></div>
              </button>
            );
          })}
        </div>
        <div className="c4-note" style={{ marginTop: 8 }}>{t('ws.uia.a3_source_note')}</div>
        <div className="c4-row" style={{ marginTop: 8, flexWrap: 'wrap', gap: 6 }}>
          <Btn data-testid="f50r-st-export" onClick={() => saveText(api as never, 'translation-status.csv', R.statusCsv(TABLES, review, signed))}>{t('ws.uia.a3_st_csv_out')}</Btn>
          <Btn data-testid="f50r-st-import" disabled={ro} title={why} onClick={() => stIn.current && stIn.current.click()}>{t('ws.uia.a3_st_csv_in')}</Btn>
          <input ref={stIn} type="file" accept=".csv,text/csv" hidden tabIndex={-1} aria-hidden="true" onChange={importStatus} data-testid="f50r-st-file" />
        </div>
      </div>

      <div style={{ minWidth: 0 }}>
        <div role="status" aria-live="polite" data-testid="f50r-rep">
          {rep ? rep.error ? <div role="alert" style={{ color: 'var(--bad, #b3261e)' }} data-testid="f50r-rep-err">{rep.error}</div> : <div className="c4-note">
            <div data-testid="f50r-rep-n">{t('ws.uia.a3_csv_done', { n: rep.applied, s: (rep.skipped || []).length })}</div>
            {(rep.skipped || []).slice(0, 5).map((k, i) => <div key={i} className="c4-muted" dir="ltr">{t('ws.uia.a3_csv_skip', { line: k.line, key: k.key || '-', why: t('ws.uia.a3_csv_r_' + k.reason) })}</div>)}
          </div> : null}
        </div>
        {!rows || !n || !so ? <div className="c4-note" data-testid="f50r-loading" role="status">{t('ws.c12.f50_loading')}<div className="c4-skel" aria-hidden="true" /><div className="c4-skel short" aria-hidden="true" /></div> : <>
          <div className="c4-row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <label className="c4-note">{t('ws.uia.a3_show')} <Sel testid="f50r-view" value={view} onChange={setFilter(setView)} options={[
              { v: 'open', label: t('ws.uia.a3_v_open', { n: n.left }) }, { v: 'all', label: t('ws.uia.a3_v_all', { n: n.total }) }, { v: 'edited', label: t('ws.uia.a3_v_edited', { n: n.edited }) }]} /></label>
            <label className="c4-note">{t('ws.uia.a3_group')} <Sel testid="f50r-group" value={group} onChange={setFilter(setGroup)} options={[{ v: '', label: t('ws.uia.a3_all_groups') }, ...(R.groupsOf(rows) as string[]).map(g => ({ v: g, label: g }))]} /></label>
            <label className="c4-note">{t('ws.uia.a3_search')} <input type="search" data-testid="f50r-q" value={q} placeholder={t('ws.uia.a3_search_ph')} onChange={e => setFilter(setQ)(e.target.value)} style={{ width: 150, fontSize: 12, padding: '3px 6px' }} /></label>
          </div>
          <div style={{ marginTop: 8 }}><Btn data-testid="f50r-accept-sel" disabled={ro || !chosen.length} title={why} onClick={batch}>{t('ws.uia.a3_accept_sel', { n: chosen.length })}</Btn></div>
          <div role="status" aria-live="polite" className="c4-note" data-testid="f50r-msg" style={{ minHeight: 16 }}>{msg}</div>

          {!shown.length ? <div className="c4-note" data-testid="f50r-empty" style={{ margin: '10px 0' }}>{!n.left && view === 'open' ? '✓ ' + t('ws.uia.a3_all_done', { name: loc.name, done: n.done, total: n.total }) : t('ws.uia.a3_none')}</div> : (
            <table className="c4-tbl" data-testid="f50r-tbl">
              <thead><tr>
                <th style={{ width: 24 }}><input type="checkbox" aria-label={t('ws.uia.a3_pick_all')} data-testid="f50r-pick-all" disabled={ro} checked={shown.slice(0, limit).every(r => sel[r.key])}
                  onChange={e => setSel(e.target.checked ? Object.fromEntries(shown.slice(0, limit).map(r => [r.key, true])) : {})} /></th>
                <th>{t('ws.uia.a3_col_key')}</th><th>{t('ws.uia.a3_col_src')}</th><th lang={code} dir={dir}>{loc.name}</th><th>{t('ws.uia.a3_col_status')}</th><th>{t('ws.uia.a3_col_action')}</th></tr></thead>
              <tbody>
                {shown.slice(0, limit).map(r => {
                  const bad = !r.check.ok, isEd = !!edit && edit.key === r.key, open = r.state === 'draft' || r.state === 'flagged';
                  const eBad = isEd && edit.mode === 'edit' && !R.checkText(r.src, edit.text).ok, isErr = eBad || (!isEd && bad && r.state === 'draft');   // mock A-03: the Error row is the one being edited, too
                  return (
                    <tr key={r.key} className={isErr || (!isEd && bad && open) ? 'c4-rv-bad' : undefined} data-testid={'f50r-row-' + r.key}>
                      <td><input type="checkbox" aria-label={t('ws.uia.a3_pick') + ' ' + r.key} disabled={ro || r.state === 'accepted' || r.state === 'edited'} checked={!!sel[r.key]} onChange={e => setSel(s => ({ ...s, [r.key]: e.target.checked }))} /></td>
                      <td className="c4-mono" style={{ fontSize: 11 }}>{r.key}</td>
                      <td>{r.src}</td>
                      <td lang={code} dir={dir}>
                        {isEd && edit.mode === 'edit'
                          ? <textarea data-testid="f50r-edit" aria-label={t('ws.uia.a3_edit') + ' ' + r.key} autoFocus rows={2} dir={dir} lang={code} value={edit.text} onChange={e => setEdit({ ...edit, text: e.target.value })} aria-invalid={eBad || undefined} style={{ width: '100%', fontSize: 12.5, ...(eBad ? { border: '1px solid var(--bad-ink, #A83F1C)', outlineColor: 'var(--bad-ink, #A83F1C)', borderRadius: 6 } : {}) }} />
                          : <>{r.text}{r.state === 'edited' ? <div className="c4-muted" dir="ltr">{t('ws.uia.a3_was', { was: r.dec.was })}</div> : null}{r.state === 'flagged' && r.dec.note ? <div className="c4-muted" dir="ltr">{'"' + r.dec.note + '"'}</div> : null}</>}
                        {isEd && edit.mode === 'flag' ? <input type="text" data-testid="f50r-note" aria-label={t('ws.uia.a3_note_ph')} autoFocus placeholder={t('ws.uia.a3_note_ph')} value={edit.text} onChange={e => setEdit({ ...edit, text: e.target.value })} style={{ width: '100%', fontSize: 12 }} dir="ltr" /> : null}
                        {isEd && edit.mode === 'edit' ? (() => { const c = R.checkText(r.src, edit.text) as PlaceholderCheck; return !c.ok || c.long ? <div role="alert" className={c.ok ? 'c4-muted' : 'c4-phbox'} data-testid="f50r-edit-msg" dir="ltr">{c.ok ? t('ws.uia.a3_long') : '✕ ' + errText({ check: c })}</div> : null; })() : null}
                        {!isEd && bad && open ? <div role="alert" className="c4-phbox" dir="ltr" data-testid={'f50r-err-' + r.key}>{'✕ ' + errText(r)}</div> : null}
                        {!isEd && !bad && r.check.long ? <div className="c4-muted" dir="ltr">{t('ws.uia.a3_long')}</div> : null}
                      </td>
                      <td><Chip kind={isErr ? 'bad' : KIND[r.state]} testid={'f50r-st-' + r.key}>{(isErr ? GLYPH.error : GLYPH[r.state]) + (isErr ? t('ws.uia.a3_st_error') : t('ws.uia.a3_st_' + r.state))}</Chip></td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {isEd ? <>
                          <Btn kind={eBad ? 'dash' : undefined} data-testid="f50r-save" disabled={eBad} title={eBad ? t('ws.uia.a3_ph_fix') : undefined} onClick={() => act(r, edit.mode, edit.text)}>{t('ws.uia.a3_save')}</Btn>
                          <Btn kind="link" data-testid="f50r-cancel" onClick={() => setEdit(null)}>{t('ws.uia.a3_cancel')}</Btn>
                          {r.state === 'flagged' ? <Btn kind="link" data-testid={'f50r-undo-' + r.key} onClick={() => act(r, 'undo')}>{t('ws.uia.a3_undo')}</Btn> : null}
                          {eBad ? <div className="c4-muted">{t('ws.uia.a3_ph_fix')}</div> : null}</> : <>
                          {r.state === 'draft' ? <Btn kind={bad ? 'dash' : undefined} data-testid={'f50r-accept-' + r.key} disabled={ro || bad} title={ro ? why : bad ? t('ws.uia.a3_ph_fix') : undefined} onClick={() => act(r, 'accept')}>{'✓ ' + t('ws.uia.a3_accept')}</Btn> : null}
                          <Btn kind="link" data-testid={'f50r-edit-' + r.key} disabled={ro} title={ro ? why : undefined} onClick={() => setEdit({ key: r.key, mode: 'edit', text: r.text })}>{t('ws.uia.a3_edit')}</Btn>
                          {r.state === 'draft' ? <Btn kind="link" data-testid={'f50r-flag-' + r.key} disabled={ro} title={ro ? why : undefined} onClick={() => setEdit({ key: r.key, mode: 'flag', text: '' })}>{t('ws.uia.a3_flag')}</Btn> : null}
                          {r.state === 'accepted' || r.state === 'edited' ? <Btn kind="link" data-testid={'f50r-undo-' + r.key} disabled={ro} title={ro ? why : undefined} onClick={() => act(r, 'undo')}>{t('ws.uia.a3_undo')}</Btn> : null}
                        </>}
                        {bad && !isEd && !ro && r.state === 'draft' ? <div className="c4-muted">{t('ws.uia.a3_ph_fix')}</div> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {shown.length > limit ? <div className="c4-row" style={{ marginTop: 6 }}><span className="c4-note" data-testid="f50r-showing">{t('ws.uia.a3_showing', { n: limit, m: shown.length })}</span><Btn data-testid="f50r-more" onClick={() => setLimit(x => x + PAGE)}>{t('ws.uia.a3_more')}</Btn></div> : null}

          <div className="c4-row c4-rv-foot" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }} data-testid="f50r-tally">
            {['accepted', 'edited', 'draft', 'flagged'].map(s => <span key={s} className="c4-note">{t('ws.uia.a3_st_' + s)} <b data-testid={'f50r-n-' + s}>{n[s]}</b></span>)}
            <span className="c4-grow" />
            <Btn data-testid="f50r-csv-export" onClick={() => saveText(api as never, 'translation-review-' + code + '.csv', R.reviewCsv(code, rows))}>{t('ws.uia.a3_csv_out')}</Btn>
            <Btn data-testid="f50r-csv-import" disabled={ro} title={why} onClick={() => csvIn.current && csvIn.current.click()}>{t('ws.uia.a3_csv_in')}</Btn>
            <input ref={csvIn} type="file" accept=".csv,text/csv" hidden tabIndex={-1} aria-hidden="true" onChange={importStrings} data-testid="f50r-csv-file" />
            <Btn data-testid="f50r-export" onClick={() => saveText(api as never, 'translation-review-' + code + '.json', JSON.stringify(R.exportDecisions(code, rows, isSigned), null, 2), 'application/json')}>{t('ws.uia.a3_export')}</Btn>
            <Btn kind="dash" data-testid="f50r-mark" disabled={ro || (!isSigned && !so.ok)} onClick={toggleSigned} aria-describedby="f50r-reason">{isSigned ? t('ws.uia.a3_reopen', { name: loc.name }) : t('ws.uia.a3_mark', { name: loc.name })}</Btn>
          </div>
          <div id="f50r-reason" className="c4-note" data-testid="f50r-reason" style={{ marginTop: 4 }}>
            {ro ? t('ws.bar.viewer_ro') : isSigned ? t('ws.uia.a3_signed') : so.ok ? '✓ ' + t('ws.uia.a3_all_done', { name: loc.name, done: n.done, total: n.total }) : t('ws.uia.a3_cant', { n: so.left, d: so.draft, f: so.flagged })}
          </div>
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.uia.a3_merge_note')}</div>
        </>}
      </div>
    </div>
  );
}
