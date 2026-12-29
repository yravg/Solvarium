// F27 Glossary: the 30 Spider terms with the Classic Layout and MS Project word, SchedMate's UI label and payload field, evidence tag and status; the constraint /
// data-date / target-finish block with this project's own examples; import warnings that find their term; one SchedMate name per concept; identity note; EN / ID switch.
import React, { useMemo, useState } from 'react';
import { pressable } from '../logic/gridA11y.ts';
import { counts, filterTerms, lockedTerms, noteKey, P6_CONSTRAINTS, ONE_NAME, explainWarning, constraintExamples, glossaryMarkdown } from '../logic/glossary.js';
import { setLocale, getLocale, useLocale } from '../../i18n/index.js';
import { Chip, Btn, Sec, STATUS_KIND, winTip, onCtx, tipProps } from './c10kit.tsx';
import type { C10ContextApi } from './c10kit.tsx';

const EV_KEY: Record<string, string> = { DOC: 'ws.f27.ev_doc', INF: 'ws.f27.ev_inf', RUN: 'ws.f27.ev_run' };
const ST_KEY: Record<string, string> = { built: 'ws.f27.f_built', partial: 'ws.f27.f_partial', na: 'ws.f27.f_na' };

interface GlossaryTerm {
  id: string;
  spider: string;
  p6?: string;
  msp?: string;
  sm?: string;
  field?: string;
  ev?: string;
  status: string;
  story?: string;
}

interface ConstraintEx {
  snet?: { id: string; day: number } | null;
  fnlt?: { id: string; day: number; tf: number } | null;
  target?: { wd: number; makespan?: number | null; margin?: number | null } | null;
}

export interface F27WindowProps {
  api: C10ContextApi & {
    t: (k: string, v?: Record<string, unknown>) => string;
    project: () => unknown;
    cpm: () => unknown;
    app: { downloadText?: (name: string, text: string, type: string) => void };
  };
  props?: { term?: string };
}

export default function F27Window({ api, props }: F27WindowProps) {
  useLocale();
  const t = api.t;
  const [status, setStatus] = useState<string | null>(null), [ev, setEv] = useState<string | null>(null), [q, setQ] = useState((props && props.term) || '');
  const [warn, setWarn] = useState('');
  const c = counts() as Record<string, number>, lk = lockedTerms() as { shown: string[]; more: number };
  const rows = filterTerms({ status, ev, q } as unknown as Parameters<typeof filterTerms>[0]) as GlossaryTerm[];
  const proj = api.project(), cpm = api.cpm();
  const ex = useMemo(() => constraintExamples(proj, cpm) as ConstraintEx, [proj, cpm]);
  const hit = warn.trim() ? (explainWarning(warn) as GlossaryTerm | null) : null;
  const lang = getLocale() === 'id' ? 'id' : 'en';
  const show = (term: GlossaryTerm) => { setStatus(null); setEv(null); setQ(term.spider); };
  const exMd = () => api.app.downloadText && api.app.downloadText('glossary.md', glossaryMarkdown(rows as unknown as Parameters<typeof glossaryMarkdown>[0]) as string, 'text/markdown');
  const pill = (on: boolean, label: string, onClick: () => void, testid: string) => <button key={testid} type="button" className="c10-pill" aria-pressed={on} onClick={onClick} data-testid={testid}>{label}</button>;

  return (
    <div className="c4" data-testid="f27" {...winTip('F27')} onContextMenu={onCtx(api)}>
      <div className="c4-head">
        <span className="c4-title">{t('ws.f27.title')}</span>
        <span className="c4-grow" />
        <span className="c4-muted">{t('ws.f27.lang')}</span>
        <button type="button" className="c10-pill" aria-pressed={lang === 'en'} onClick={() => setLocale('en')} data-testid="f27-lang-en" {...tipProps('ws.f27.tip_lang')}>EN</button>
        <button type="button" className="c10-pill" aria-pressed={lang === 'id'} onClick={() => setLocale('id')} data-testid="f27-lang-id" {...tipProps('ws.f27.tip_lang')}>ID</button>
        <Btn onClick={exMd} tip="ws.f27.tip_md" testid="f27-md">{t('ws.f27.md')}</Btn>
      </div>
      <div className="c4-body">
      <div className="c4-muted">{t('ws.f27.sub')}</div>

      <div className="c10-filters" data-testid="f27-filters" {...tipProps('ws.f27.tip_filters')}>
        {pill(!status && !ev, t('ws.f27.f_all') + ' ' + c.all, () => { setStatus(null); setEv(null); }, 'f27-f-all')}
        {['built', 'partial', 'na'].map(s => pill(status === s, t(ST_KEY[s]) + ' ' + c[s], () => setStatus(status === s ? null : s), 'f27-f-' + s))}
        {['DOC', 'INF', 'RUN'].map(e => pill(ev === e, e + ' ' + t(EV_KEY[e]), () => setEv(ev === e ? null : e), 'f27-e-' + e))}
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ws.f27.search')} aria-label={t('ws.f27.search')} data-testid="f27-q" />
      </div>
      <div className="c10-filters" data-testid="f27-locked">
        <span className="c4-muted" style={{ textTransform: 'uppercase', fontSize: 10.5, letterSpacing: '.05em' }}>{t('ws.f27.locked')}</span>
        {lk.shown.map(x => <span key={x} className="c10-kbd">{x}</span>)}
        <span className="c4-muted">{t('ws.f27.locked_more', { n: lk.more })}</span>
      </div>

      <div className="c10-tbl-wrap">
        <table className="c4-tbl" data-testid="f27-table">
          <thead><tr><th>{t('ws.f27.col_spider')}</th><th>{t('ws.f27.col_p6')}</th><th>{t('ws.f27.col_msp')}</th><th>{t('ws.f27.col_sm')}</th><th>{t('ws.f27.col_field')}</th><th>{t('ws.f27.col_ev')}</th><th>{t('ws.f27.col_status')}</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id} data-testid={'f27-row-' + r.id}>
                <td><b>{r.spider}</b><div className="c4-muted" style={{ fontSize: 11 }}>{t(noteKey(r.id) as string)}</div></td>
                <td>{r.p6 || '—'}</td><td>{r.msp || '—'}</td>
                <td>{r.sm || t('ws.f27.na')}</td>
                <td className="c4-mono">{r.field || '—'}</td>
                <td>{r.ev ? <Chip kind="na">{r.ev}</Chip> : '—'}</td>
                <td><Chip kind={STATUS_KIND[r.status]} testid={'f27-st-' + r.id}>{r.status === 'na' ? t('ws.f27.na') + ' ' + r.story : t(ST_KEY[r.status])}</Chip></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="c4-muted" data-testid="f27-none">{t('ws.f27.none')}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="c10-note">{t('ws.f27.reserve_note')}</div>

      <div className="c10-two">
        <Sec title={t('ws.f27.cons')} right={<span className="c4-muted">SP-AD-04</span>} testid="f27-cons">
          <ul className="c10-doc" style={{ margin: 0, paddingLeft: 18 }}>
            <li>{t('ws.f27.cons_net')}</li><li>{t('ws.f27.cons_nlt')}</li><li>{t('ws.f27.cons_dd')}</li><li>{t('ws.f27.cons_target')}</li>
          </ul>
          <h5 style={{ margin: '10px 0 4px' }}>{t('ws.f27.ex_title')}</h5>
          <div data-testid="f27-examples" style={{ fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 3 }}>
            {ex.snet && <div data-testid="f27-ex-snet">{t('ws.f27.ex_snet', { id: ex.snet.id, day: ex.snet.day })}</div>}
            {ex.fnlt && <div data-testid="f27-ex-fnlt">{t('ws.f27.ex_fnlt', { id: ex.fnlt.id, day: ex.fnlt.day, tf: ex.fnlt.tf })}</div>}
            {ex.target && <div data-testid="f27-ex-target">{t('ws.f27.ex_target', { wd: ex.target.wd, mk: ex.target.makespan == null ? '—' : ex.target.makespan, m: ex.target.margin == null ? '—' : ex.target.margin })}</div>}
            {!ex.snet && !ex.fnlt && <div className="c4-muted" data-testid="f27-ex-none">{t('ws.f27.ex_none')}</div>}
          </div>
        </Sec>
        <Sec title={t('ws.f27.p6_codes')} testid="f27-p6">
          <table className="c4-tbl">
            <thead><tr><th>{t('ws.f27.col_p6code')}</th><th>{t('ws.f27.col_sm_type')}</th><th>{t('ws.f27.col_meaning')}</th></tr></thead>
            <tbody>{(P6_CONSTRAINTS as [string, string, string][]).map(([code, sm, key]) => <tr key={code} data-testid={'f27-c-' + code}><td className="c4-mono">{code}</td><td className="c4-mono">{sm}</td><td>{t('ws.f27.c_' + key)}</td></tr>)}</tbody>
          </table>
        </Sec>
      </div>

      <div className="c10-two">
        <Sec title={t('ws.f27.warn')} right={<span className="c4-muted">SP-00-04 · {t('ws.f27.warn_sub')}</span>} testid="f27-warn">
          {['ws.f27.warn_ex1', 'ws.f27.warn_ex2', 'ws.f27.warn_ex3'].map((k, i) => (
            <div key={k} className="c10-step" style={{ cursor: 'pointer' }} {...pressable(() => setWarn(t(k)), null, 'button')} data-testid={'f27-wex-' + (i + 1)}>
              <i>▲</i><div className="c4-mono" style={{ fontSize: 12 }}>{t(k)}</div>
            </div>
          ))}
          <input className="c10-input" style={{ width: '100%', marginTop: 8 }} value={warn} onChange={(e) => setWarn(e.target.value)} placeholder={t('ws.f27.warn_try')} aria-label={t('ws.f27.warn_try')} data-testid="f27-warn-in" />
          {warn.trim() && (
            <div style={{ marginTop: 6 }} data-testid="f27-warn-out">
              {hit ? <>{t('ws.f27.warn_hit', { term: hit.spider, p6: hit.p6 || '—', sm: hit.sm || t('ws.f27.na') })} <Btn kind="link" onClick={() => show(hit)} tip="ws.f27.tip_warn_open" testid="f27-warn-open">{t('ws.f27.warn_open')}</Btn></> : <span className="c4-muted">{t('ws.f27.warn_miss')}</span>}
            </div>
          )}
        </Sec>
        <Sec title={t('ws.f27.one')} right={<span className="c4-muted">SP-AD-02 · {t('ws.f27.one_sub')}</span>} testid="f27-one">
          <table className="c4-tbl">
            <tbody>{(ONE_NAME as [string, string, string?][]).map(([a, b, k]) => <tr key={a}><th scope="row">{a}</th><td>▸</td><td><b>{b}</b></td><td className="c4-muted">{k ? t('ws.f27.' + k) : ''}</td></tr>)}</tbody>
          </table>
        </Sec>
      </div>

      <Sec title={t('ws.f27.ident')} right={<span className="c4-muted">SP-00-05 · SP-AD-01</span>} testid="f27-ident">
        <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5 }}>{t('ws.f27.ident_text')}</p>
        <div className="c10-filters" style={{ marginTop: 6 }}><Chip kind="na">SDPM Layout JSON</Chip><Chip kind="na">Spider tab-text</Chip><Chip kind="na">glossary</Chip></div>
        <div className="c4-muted" style={{ marginTop: 6 }}>{t('ws.f27.ident_lang')}</div>
      </Sec>
      </div>
    </div>
  );
}
