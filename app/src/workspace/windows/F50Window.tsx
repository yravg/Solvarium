// F50 Language, locale and date order. Language picker (own names, reviewed / machine draft, key coverage), runtime language hot keys (per user),
// the per-project date order with a live preview, the PT-BR and English formats side by side on the Riverside demo, and the locale-independence notice
// with the parity status. Every rule: logic/locale.js. The language itself is i18n setLocale; the date order is project.ext.F50 (undo); keys are api.prefs('F50').
import React, { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { tr, LOCALES, LOADERS, TABLES, loadTable, setLocale, useLocale } from '../../i18n/index.js';
import * as E from '../../engine/engine.js';
import * as L from '../logic/locale.js';
import { signedCodes } from '../logic/transReview.js';
import F50Review from './F50Review.jsx';
import { useAppRev, Chip, Btn, Sec, Radio, Num, Tabs, usePref, tp } from './c12kit.tsx';
import type { C12Api } from './c12kit.tsx';

const mono: CSSProperties = { fontFamily: 'var(--font-mono, monospace)', fontSize: 11.5 };
const DAY = 86400000;

interface LocaleEntry {
  code: string;
  name: string;
  rtl?: boolean;
}

interface CoverageRow {
  code: string;
  reviewed: boolean;
  pct: number;
  fallback?: boolean;
  done: number;
  total: number;
}

interface SideBySideRow {
  id: string;
  name: string;
  en: string;
  br: string;
  own?: string;
}

interface ParityGate {
  id: string;
  cmd: string;
  ok?: boolean;
}

export interface F50WindowProps {
  api: C12Api & {
    t: (k: string, v?: Record<string, unknown>) => string;
    role: () => string;
    project: () => { activities: { id: string; name: string }[]; ext?: { F50?: unknown }; [k: string]: unknown };
    setExt: (id: string, val: unknown, label?: string) => unknown;
    app: { startUTC: () => number; forceUpdate?: () => void };
  };
  close?: () => void;
}

export default function F50Window({ api, close }: F50WindowProps) {
  const t = api.t, ro = api.role() === 'viewer';
  useAppRev(api);
  const active = useLocale() as string;
  const project = api.project(), ext = project.ext || {};
  const [keys, setKeys] = usePref<Record<string, string>>(api, 'F50', 'hotkeys', {});
  const [amount, setAmount] = useState(1234.56);
  const [tab, setTab] = useState('lang');
  const [review, setReview] = usePref(api, 'F50', 'review', {} as Record<string, unknown>);
  const [signed, setSigned] = usePref<string[]>(api, 'F50', 'signed', []);   // A-03: decisions per locale, locales marked reviewed
  useEffect(() => { Object.keys(LOADERS).forEach(c => loadTable(c)); }, []);   // the machine-draft tables load so each coverage is measured, not assumed
  const cov = L.coverageRows(TABLES, signedCodes(TABLES, review, signed)) as CoverageRow[];
  const V = L.validateHotkeys(keys) as unknown as { errors: Record<string, string> };
  const order = L.orderOf(project) as string | null;
  const setOrder = (v: string) => { api.setExt('F50', L.orderPatch(ext.F50, v === 'lang' ? null : v), t('ws.c12.f50_ord_commit')); if (api.app.forceUpdate) api.app.forceUpdate(); };
  const setKey = (code: string, combo: string | null) => { setKeys(c => { const n = { ...(c || {}) }; if (combo) n[code] = combo; else delete n[code]; return n; }); L.installHotkeys(); };
  const capture = (code: string) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); setKey(code, null); return; }
    const c = L.comboOfEvent(e) as string | null;
    if (c && L.normCombo(c)) { e.preventDefault(); setKey(code, c); }
  };
  const rows = useMemo(() => {
    const c = E.solveCPM(project) as { ok: boolean; S: Record<string, number>; makespan: number };
    if (!c.ok) return [];
    const u0 = api.app.startUTC();
    return [...project.activities.slice(0, 4).map(a => ({ id: a.id, name: a.name, ms: u0 + c.S[a.id] * DAY })), { id: '', name: t('ws.c12.f50_rv_finish'), ms: u0 + (E.finishDayOf(c.makespan) as number) * DAY }];
  }, [project, api, t]);
  const sbs = L.sideBySide(rows, order) as SideBySideRow[];
  const par = L.parityStatus() as { ok: boolean; keys: number; missing: Record<string, unknown[]> }, gates = L.parityRows() as ParityGate[];
  const sum = L.localeSummary({ os: typeof navigator !== 'undefined' ? navigator.language : '', ui: active, order }) as { os: string; ui: string; order: string; sample: string };
  const resetAll = () => { setKeys({}); setOrder('lang'); L.installHotkeys(); };
  const locales = LOCALES as LocaleEntry[];
  return (
    <div className="c4" data-testid="f50">
      <div className="c4-head"><span className="c4-title">{t('ws.c12.f50_title')}</span><span className="c4-sub">{t('ws.c12.f50_sub')}</span><span className="c4-grow" />
        <Btn data-testid="f50-reset" disabled={ro || (!Object.keys(keys || {}).length && !order)} onClick={resetAll} {...tp(api, 'f50.reset')}>{t('ws.c12.f50_reset')}</Btn>
        {close ? <Btn data-testid="f50-close" onClick={close} {...tp(api, 'f50.close')}>{t('ws.c12.f50_close')}</Btn> : null}</div>
      <Tabs tabs={[{ v: 'lang', label: t('ws.uia.a3_tab_lang') }, { v: 'review', label: <>{t('ws.uia.a3_tab')} <Chip kind="na">{t('ws.uia.a3_new')}</Chip></> }, { v: 'date', label: t('ws.uia.a3_tab_date') }]} value={tab} onChange={setTab} />
      {tab === 'review' ? <div className="c4-body"><F50Review api={api} ro={ro} review={review} setReview={setReview} signed={signed} setSigned={setSigned} /></div> : tab === 'date' ? <div className="c4-body">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 12 }}>
          <Sec title={t('ws.c12.f50_ord_title')} testid="f50-order">
            <Radio testid="f50-ord" value={order || 'lang'} onChange={setOrder} options={[
              { v: 'lang', label: t('ws.c12.f50_ord_lang'), no: ro, title: t('ws.c12.tip_f50_ord_lang') },
              { v: 'DMY', label: t('ws.c12.f50_ord_dmy'), no: ro, title: t('ws.c12.tip_f50_ord_dmy') },
              { v: 'MDY', label: t('ws.c12.f50_ord_mdy'), no: ro, title: t('ws.c12.tip_f50_ord_mdy') },
              { v: 'YMD', label: t('ws.c12.f50_ord_ymd'), no: ro, title: t('ws.c12.tip_f50_ord_ymd') },
            ]} />
            <table className="c4-tbl" style={{ width: 'auto', marginTop: 8 }} data-testid="f50-ord-preview">
              <tbody>{(L.DATE_ORDERS as string[]).map(o => <tr key={o} style={o === order ? { fontWeight: 700 } : undefined}><td>{t('ws.c12.f50_ord_' + o.toLowerCase())}</td><td className="c4-mono" data-testid={'f50-ord-prev-' + o}>{L.orderPreview(o)}</td></tr>)}</tbody>
            </table>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.c12.f50_ord_note')}</div>
          </Sec>

          <Sec title={t('ws.c12.f50_br_title')} testid="f50-br">
            <label className="c4-row"><span className="c4-note">{t('ws.c12.f50_br_amount')}</span><Num value={amount} min={0} max={1e12} step={0.01} width={110} testid="f50-amount" onChange={v => { if (v != null) setAmount(v); }} /></label>
            <table className="c4-tbl" style={{ width: 'auto', marginTop: 6 }}>
              <thead><tr><th aria-label={tr('ws.au.col_actions')} /><th>English</th><th>Português (BR)</th></tr></thead>
              <tbody>
                <tr><td>{t('ws.c12.f50_br_money')}</td><td className="c4-mono" data-testid="f50-en-money">{L.enMoney(amount)}</td><td className="c4-mono" data-testid="f50-br-money">{L.brMoney(amount)}</td></tr>
                <tr><td>{t('ws.c12.f50_br_dur')}</td><td className="c4-mono" data-testid="f50-en-dur">{L.enDuration(7.5)}</td><td className="c4-mono" data-testid="f50-br-dur">{L.brDuration(7.5)}</td></tr>
                <tr><td>{t('ws.c12.f50_br_date')}</td><td className="c4-mono" data-testid="f50-en-date">{L.enDate(Date.UTC(2024, 6, 15))}</td><td className="c4-mono" data-testid="f50-br-date">{L.brDate(Date.UTC(2024, 6, 15))}</td></tr>
              </tbody>
            </table>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.c12.f50_br_note')}</div>
          </Sec>
        </div>

        <Sec title={t('ws.c12.f50_rv_title')} testid="f50-riverside">
          <table className="c4-tbl">
            <thead><tr><th>ID</th><th>{t('ws.c12.f50_rv_name')}</th><th>English</th><th>Português (BR)</th><th>{t('ws.c12.f50_rv_own')}</th></tr></thead>
            <tbody>
              {sbs.map((r, i) => <tr key={i} data-testid={'f50-rv-' + (r.id || 'finish')}><td className="c4-mono">{r.id}</td><td>{r.name}</td><td className="c4-mono" data-testid={'f50-rv-en-' + (r.id || 'finish')}>{r.en}</td><td className="c4-mono" data-testid={'f50-rv-br-' + (r.id || 'finish')}>{r.br}</td><td className="c4-mono" data-testid={'f50-rv-own-' + (r.id || 'finish')}>{r.own || '—'}</td></tr>)}
              <tr data-testid="f50-rv-cost"><td /><td>{t('ws.c12.f50_rv_cost')}</td><td className="c4-mono" data-testid="f50-rv-cost-en">{L.enMoney(55000)}</td><td className="c4-mono" data-testid="f50-rv-cost-br">{L.brMoney(55000)}</td><td /></tr>
            </tbody>
          </table>
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.c12.f50_rv_note')}</div>
        </Sec>

        <Sec title={t('ws.c12.f50_par_title')} testid="f50-parity">
          <div className="c4-note" data-testid="f50-exports-note">{t('ws.c12.f50_par_exports')}</div>
          <div style={{ marginTop: 6 }}>
            <Chip kind={par.ok ? 'good' : 'bad'} testid="f50-par-status">{par.ok ? t('ws.c12.f50_par_ok', { n: par.keys }) : Object.entries(par.missing).map(([c, m]) => t('ws.c12.f50_par_bad', { code: c, n: m.length })).join('; ')}</Chip>
          </div>
          <table className="c4-tbl" style={{ width: 'auto', marginTop: 8 }} data-testid="f50-gates"><thead><tr><th>{t('ws.c12.f50_gate')}</th><th>{t('ws.c12.f50_gate_cmd')}</th><th>{t('ws.c12.f50_gate_state')}</th></tr></thead>
            <tbody>{gates.map(g => (
              <tr key={g.id} data-testid={'f50-gate-' + g.id}><td>{t('ws.c12.f50_gate_' + g.id.replace('-', '_'))}</td><td className="c4-mono">{g.cmd}</td>
                <td><Chip kind={g.ok === true ? 'good' : g.ok === false ? 'bad' : 'na'}>{g.ok === true ? t('ws.c12.f50_gate_pass') : g.ok === false ? t('ws.c12.f50_gate_fail') : t('ws.c12.f50_gate_ci')}</Chip></td></tr>))}</tbody></table>
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.c12.f50_par_cmd')}</div>
        </Sec>
      </div> : <div className="c4-body">
        <div className="c4-note" data-testid="f50-summary" {...tp(api, 'f50.summary')}>{t('ws.c12.f50_summary', { os: sum.os, ui: (locales.find(l => l.code === sum.ui) || { name: sum.ui }).name, order: sum.order === 'lang' ? t('ws.c12.f50_ord_follow') : sum.order + ' (' + sum.sample + ')' })}</div>
        <Sec title={t('ws.c12.f50_lang_title')} testid="f50-lang" right={<>
          <Btn data-testid="f50-keys-spider" onClick={() => { const n = { ...(L.SPIDER_ANALOGUE as Record<string, string>) }; setKeys(n); L.installHotkeys(); }} {...tp(api, 'f50.keys_spider')}>{t('ws.c12.f50_keys_spider')}</Btn>
          <Btn data-testid="f50-keys-clear" disabled={!Object.keys(keys || {}).length} onClick={() => { setKeys({}); }} {...tp(api, 'f50.keys_clear')}>{t('ws.c12.f50_keys_clear')}</Btn>
        </>}>
          <table className="c4-tbl">
            <thead><tr><th>{t('ws.c12.f50_col_lang')}</th><th>{t('ws.c12.f50_col_status')}</th><th>{t('ws.c12.f50_col_cov')}</th><th>{t('ws.c12.f50_col_key')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
            <tbody>
              {locales.map(l => {
                const r = cov.find(x => x.code === l.code)!, err = V.errors[l.code];
                return (
                  <tr key={l.code} data-testid={'f50-row-' + l.code} {...tp(api, 'f50.use')}>
                    <td><b lang={l.code} dir={l.rtl ? 'rtl' : 'ltr'}>{l.name}</b> <span className="c4-muted c4-mono">{l.code}</span></td>
                    <td><Chip kind={r.reviewed ? 'good' : 'warn'} testid={'f50-status-' + l.code}>{r.reviewed ? t('ws.c12.f50_reviewed') : t('ws.c12.f50_draft')}</Chip></td>
                    <td style={{ minWidth: 190 }}>
                      <div className="c4-bar" title={r.pct + ' %'}><i style={{ width: r.pct + '%' }} /></div>
                      <span style={mono} data-testid={'f50-cov-' + l.code}>{r.fallback ? t('ws.c12.f50_loading') : t('ws.c12.f50_cov', { done: r.done, total: r.total })}</span>
                    </td>
                    <td>
                      <input readOnly data-testid={'f50-key-' + l.code} value={(keys && keys[l.code]) || ''} placeholder={t('ws.c12.f50_press')} onKeyDown={capture(l.code)} aria-label={t('ws.c12.f50_col_key') + ' ' + l.name} style={{ width: 130, fontSize: 12, padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 5, background: '#fff' }} {...tp(api, 'f50.key')} />
                      {keys && keys[l.code] ? <Btn kind="link" data-testid={'f50-key-clear-' + l.code} onClick={() => setKey(l.code, null)} {...tp(api, 'f50.key_clear')}>{t('ws.c12.f50_clear')}</Btn> : null}
                      {err ? <Chip kind="bad" testid={'f50-key-err-' + l.code}>{t('ws.c12.f50_err_' + err)}</Chip> : null}
                    </td>
                    <td>{active === l.code ? <Chip kind="good" testid={'f50-active-' + l.code}>{t('ws.c12.f50_active')}</Chip> : <Btn data-testid={'f50-use-' + l.code} onClick={() => setLocale(l.code)} {...tp(api, 'f50.use')}>{t('ws.c12.f50_use')}</Btn>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.c12.f50_keys_note')}</div>
        </Sec>
      </div>}
    </div>
  );
}
