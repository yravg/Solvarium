// F38 Documentation hub: evidence tags, the source register, the project schema with its Spider fields, requirement -> help page -> test coverage, the formulas (with a worked
// example read from the open project) and the scope map from Spider MVP / v1 / v2 to SchedMate S1 .. S4. Reads three README files of src/io for the tag audit.
import React, { useState, useMemo, Fragment } from 'react';
import type { ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import { printHtml } from '../../analysis/forensics/print.ts';
import { hubPrintHtml, TAGS, SOURCES, sourceCounts, SCHEMA, RESERVED, SCHEMA_VERSION, schemaStats, schemaCheck, REQUIREMENTS, reqState, coverage, FORMULAS, workedExample, SCOPE, PHASES, scopeCounts, EXIT,
  tagAudit, searchDocs, hubMarkdown, FORMAT_PAGES, ENGINE_PAGES, HUB } from '../logic/docsHub.ts';
import { EXPECT, fmtMs } from '../logic/acceptance.ts';
import { Chip, Btn, Sec, STATUS_KIND, copyText, winTip, onCtx } from './c10kit.tsx';
import { keyActivate } from '../../util/keyActivate.ts';

interface TagDef { id: string; strength: number; ex: string; }
interface SourceDef { tag: string; name: string; loc: string; outside?: boolean; }
interface SchemaField { f: string; opt?: boolean; type: string; unit?: string; def?: string; spider?: string; }
interface ReqDef { id: string; title: string; help?: string; test?: string; }
interface FormulaDef { id: string; lines: string[]; links: string[]; }
interface ScopeItem { id: string; phase: string; name: string; at: string; status: string; }
interface ScopeGroup { prio: string; moscow: string; items: ScopeItem[]; }
interface PhaseDef { id: string; }
interface HubItem { id: string; k: string; }
interface SearchHit { sec: string; id: string; }

export interface F38Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  project: () => unknown;
  cpm: () => unknown;
  app: {
    downloadText?: (name: string, text: string, mime: string) => void;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface F38WindowProps {
  api: F38Api;
  props?: { section?: string };
}

const READMES = import.meta.glob('../../io/README-*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const readmeOf = (path: string): string => { const k = Object.keys(READMES).find(x => x.endsWith('/' + path.split('/').pop())); return k ? READMES[k] : ''; };
const REQ_KIND: Record<string, string> = { ok: 'good', gap: 'warn', missing: 'bad', planned: 'na' };

export default function F38Window({ api, props }: F38WindowProps) {
  const t = api.t;
  const hubItems = HUB as HubItem[];
  const [sec, setSec] = useState<string>(props && props.section && hubItems.some(h => h.id === props.section) ? props.section : 'tags');
  const [q, setQ] = useState<string>('');
  const [missingOnly, setMissingOnly] = useState<boolean>(false);
  const [ent, setEnt] = useState<string>('Activity');
  const [copied, setCopied] = useState<boolean>(false);
  const proj = api.project(), cpm = api.cpm();
  const hits = useMemo<SearchHit[]>(() => searchDocs(q) as SearchHit[], [q]);
  const cv = coverage(), ss = schemaStats(), sc = sourceCounts();
  const chk = useMemo(() => schemaCheck(proj), [proj]);
  const ex = useMemo(() => workedExample(proj, cpm), [proj, cpm]);
  const formatPages = FORMAT_PAGES as [string, string][];
  const enginePages = ENGINE_PAGES as [string, string][];
  const audits = formatPages.map(([name, path]) => ({ name, path, a: tagAudit(readmeOf(path)) }));
  const go = (s: string) => { setSec(s); setQ(''); };
  const md = () => api.app.downloadText && api.app.downloadText('documentation-hub.md', hubMarkdown(), 'text/markdown');
  const print = () => { const html = hubPrintHtml(); if (!printHtml(html) && api.app.downloadText) api.app.downloadText('documentation-hub.html', html, 'text/html'); };
  const link = () => copyText(location.href.split('#')[0] + '#docs/' + sec).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
  const dots = (n: number): string => '●'.repeat(n) + '○'.repeat(4 - n);
  const tags = TAGS as TagDef[];
  const sources = SOURCES as SourceDef[];
  const schema = SCHEMA as Record<string, SchemaField[]>;
  const reserved = RESERVED as string[];
  const reqs = REQUIREMENTS as ReqDef[];
  const formulas = FORMULAS as FormulaDef[];
  const phases = PHASES as PhaseDef[];
  const scope = SCOPE as Record<string, ScopeGroup>;
  const exitMap = EXIT as Record<string, string | null>;
  const statusKind = STATUS_KIND as Record<string, string>;
  const hubSub: Record<string, string> = { tags: t('ws.f38.h_tags', { n: tags.length }), sources: t('ws.f38.h_sources', { n: sc.all }), schema: 'v' + SCHEMA_VERSION, coverage: t('ws.f38.h_cov', { a: cv.withHelp, b: cv.total }), formulas: t('ws.f38.h_formulas', { n: formulas.length }), scope: 'MVP · v1 · v2' };

  const Tags = () => (
    <Sec title={t('ws.f38.tags')} right={<span className="c4-muted">{t('ws.f38.tags_sub')}</span>} testid="f38-tags">
      <table className="c4-tbl"><thead><tr><th>{t('ws.f38.col_tag')}</th><th>{t('ws.f38.col_meaning')}</th><th>{t('ws.f38.col_example')}</th></tr></thead>
        <tbody>{tags.map(g => <tr key={g.id} data-testid={'f38-tag-' + g.id}><td><Chip kind={g.id === 'OURS' ? 'warn' : g.strength >= 3 ? 'good' : 'na'}>{g.id}</Chip></td><td>{t('ws.f38.tag_' + g.id.toLowerCase())} <span className="c4-muted" title={t('ws.f38.strength')}>{g.id === 'OURS' ? '' : dots(g.strength)}</span></td><td className="c4-muted">{g.ex}</td></tr>)}</tbody></table>
      <div className="c10-note" style={{ marginTop: 8 }} data-testid="f38-tag-rule">{t('ws.f38.tag_rule')}</div>
      <h5 style={{ margin: '12px 0 4px' }}>{t('ws.f38.audit')}</h5>
      <table className="c4-tbl"><tbody>{audits.map(x => (
        <tr key={x.name} data-testid={'f38-audit-' + x.name}><th scope="row" className="c4-mono">{x.name}</th><td>{['RUN', 'DOC', 'INF'].map(k => k + ' ' + (x.a.counts as Record<string, number>)[k]).join(' · ')}</td>
          <td>{x.a.ok ? <Chip kind="good">{t('ws.f38.all_tagged')}</Chip> : <Chip kind="warn" title={x.a.untagged.join(', ')}>{t('ws.f38.untagged', { n: x.a.untagged.length })}</Chip>}</td></tr>))}</tbody></table>
    </Sec>
  );

  const Sources = () => (
    <Sec title={t('ws.f38.sources')} right={<span className="c4-muted">{t('ws.f38.sources_sub', { n: sc.all })}</span>} testid="f38-sources">
      <table className="c4-tbl"><thead><tr><th>{t('ws.f38.col_tag')}</th><th>{t('ws.f38.col_source')}</th><th>{t('ws.f38.col_location')}</th></tr></thead>
        <tbody>{sources.map((s, i) => <tr key={i} data-testid={'f38-src-' + i}><td><Chip kind="na">{s.tag}</Chip></td><td>{s.name}</td><td className="c4-mono">{s.loc}{s.outside ? <> <Chip kind="warn">{t('ws.f38.outside')}</Chip></> : null}</td></tr>)}</tbody></table>
      <div className="c10-note" style={{ marginTop: 8 }} data-testid="f38-src-note">{t('ws.f38.src_note', { out: sc.outside, repo: sc.inRepo })}</div>
    </Sec>
  );

  const Schema = () => (
    <Sec title={t('ws.f38.schema')} right={<span className="c4-muted">{t('ws.f38.schema_sub', { e: ss.entities, f: ss.fields, u: ss.unmapped })}</span>} testid="f38-schema">
      <div className="c10-filters" style={{ marginBottom: 6 }}>
        {Object.keys(schema).map(e => <button key={e} type="button" className="c10-pill" aria-pressed={ent === e} onClick={() => setEnt(e)} data-testid={'f38-ent-' + e}>{e}</button>)}
        <span className="c4-muted">{t('ws.f38.reserved')}</span>{reserved.map(r => <Chip key={r} kind="na">{r}</Chip>)}
      </div>
      <table className="c4-tbl" data-testid="f38-fields"><thead><tr><th>{t('ws.f38.col_field')}</th><th>{t('ws.f38.col_type')}</th><th>{t('ws.f38.col_unit')}</th><th>{t('ws.f38.col_default')}</th><th>{t('ws.f38.col_spider')}</th></tr></thead>
        <tbody>{schema[ent].map(f => <tr key={f.f} data-testid={'f38-field-' + ent + '.' + f.f}><td className="c4-mono">{f.f}{f.opt ? '?' : ''}</td><td>{f.type}</td><td>{f.unit || '—'}</td><td>{f.def || '—'}</td><td>{f.spider || <span className="c4-muted">{t('ws.f38.unmapped')}</span>}</td></tr>)}</tbody></table>
      <div className="c10-note" style={{ marginTop: 8 }} data-testid="f38-schema-note">{t('ws.f38.schema_note', { v: SCHEMA_VERSION })}</div>
      <div style={{ marginTop: 6 }} data-testid="f38-schema-check">{chk.ok ? <Chip kind="good">{t('ws.f38.schema_ok')}</Chip> : <Chip kind="bad">{t('ws.f38.schema_bad', { f: chk.missing.concat(chk.noSample).join(', ') })}</Chip>}</div>
    </Sec>
  );

  const Coverage = () => {
    const rows = reqs.filter(r => !missingOnly || !r.help || !r.test);
    return (
      <Sec title={t('ws.f38.coverage')} right={<label className="c4-muted"><input type="checkbox" checked={missingOnly} onChange={(e) => setMissingOnly(e.target.checked)} data-testid="f38-missing-only" /> {t('ws.f38.missing_only')}</label>} testid="f38-coverage">
        <table className="c4-tbl"><thead><tr><th>{t('ws.f38.col_req')}</th><th>{t('ws.f38.col_title')}</th><th>{t('ws.f38.col_help')}</th><th>{t('ws.f38.col_test')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
          <tbody>{rows.map(r => <tr key={r.id} data-testid={'f38-req-' + r.id}><td className="c4-mono">{r.id}</td><td>{r.title}</td><td className="c4-mono">{r.help || <span style={{ color: '#a33' }}>{t('ws.f38.missing')}</span>}</td><td className="c4-mono">{r.test || <span className="c4-muted">{t('ws.f38.none_yet')}</span>}</td><td><Chip kind={REQ_KIND[reqState(r)]}>{t('ws.f38.st_' + reqState(r))}</Chip></td></tr>)}</tbody></table>
        <div style={{ marginTop: 8 }} data-testid="f38-cov-sum"><b>{cv.withHelp} / {cv.total}</b> · {cv.pct} % {t('ws.f38.cov_with')} <span className="c4-muted">{t('ws.f38.cov_rule', { n: cv.noHelp.length })}</span></div>
      </Sec>
    );
  };

  const Formulas = () => (
    <Sec title={t('ws.f38.formulas')} right={<span className="c4-muted">{t('ws.f38.formulas_sub')}</span>} testid="f38-formulas">
      <div className="c10-two">{formulas.map(f => (
        <div key={f.id} className="c10-card" data-testid={'f38-formula-' + f.id}>
          <h5>{t('ws.f38.f_' + f.id)}</h5>
          {f.lines.map(l => <div key={l} className="c4-mono">{l}</div>)}
          <div className="c10-filters">{f.links.map(l => <Btn key={l} kind="link" tip="ws.f38.tip_formula_link" onClick={() => document.querySelector('[data-testid="f38-formula-' + l + '"]')?.scrollIntoView({ block: 'nearest' })} testid={'f38-link-' + f.id + '-' + l}>{t('ws.f38.f_' + l)}</Btn>)}</div>
        </div>))}</div>
      <div style={{ marginTop: 8 }} data-testid="f38-example">
        {ex ? t('ws.f38.example', { id: ex.id, dur: ex.dur, es: ex.es == null ? '—' : ex.es, ef: ex.ef == null ? '—' : ex.ef, tf: ex.tf == null ? '—' : ex.tf, cost: ex.cost.toLocaleString('en-US') }) : <span className="c4-muted">{t('ws.f38.example_none')}</span>}
      </div>
    </Sec>
  );

  const Scope = () => (
    <Sec title={t('ws.f38.scope')} right={<span className="c4-muted">{t('ws.f38.scope_sub')}</span>} testid="f38-scope">
      <div style={{ display: 'grid', gridTemplateColumns: '92px repeat(4, minmax(120px, 1fr))', gap: 6, overflowX: 'auto' }}>
        <span />{phases.map(p => <div key={p.id} className="c10-card" data-testid={'f38-ph-' + p.id}><b>{p.id}</b><span className="c4-muted">{t('ws.f38.ph_' + p.id.toLowerCase())}</span></div>)}
        {Object.entries(scope).map(([k, s]) => (
          <Fragment key={k}>
            <div className="c10-card" data-testid={'f38-scope-' + k}><b>{k}</b><span className="c4-muted">{s.prio} {t('ws.f38.m_' + s.moscow.toLowerCase())}</span><span className="c4-muted">{t('ws.f38.items', { n: s.items.length })}</span></div>
            {phases.map(p => <div key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>{s.items.filter(i => i.phase === p.id).map(i => (
              <div key={i.id} data-testid={'f38-item-' + k + '-' + i.id} data-status={i.status} className="c10-card" style={{ padding: '4px 8px' }}><span style={{ fontSize: 12 }}><b>{i.name}</b> <span className="c4-muted">{i.at}</span></span><Chip kind={statusKind[i.status]}>{t('ws.f38.s_' + i.status)}</Chip></div>))}</div>)}
          </Fragment>))}
      </div>
      <div className="c10-two" style={{ marginTop: 10 }}>{Object.keys(scope).map(k => { const c = scopeCounts(k); return (
        <div key={k} className="c10-card" data-testid={'f38-exit-' + k}><h5>{t('ws.f38.exit', { k })}</h5>
          <p>{exitMap[k] || t('ws.f38.exit_none')}</p><div className="c10-filters"><Chip kind="good">{t('ws.f38.s_built')} {c.built}</Chip><Chip kind="warn">{t('ws.f38.s_partial')} {c.partial}</Chip><Chip kind="bad">{t('ws.f38.s_missing')} {c.missing}</Chip><span className="c4-muted">{t('ws.f38.of', { n: c.total })}</span></div></div>); })}</div>
    </Sec>
  );

  const views: Record<string, () => ReactElement> = { tags: Tags, sources: Sources, schema: Schema, coverage: Coverage, formulas: Formulas, scope: Scope };
  const main = views[sec] || Tags;
  return (
    <div className="c4" data-testid="f38" {...winTip('F38')} onContextMenu={onCtx(api as never)}>
      <div className="c4-head">
        <span className="c4-title">{t('ws.f38.title')}</span><span className="c4-sub">{t('ws.f38.sub')}</span><span className="c4-grow" />
        <Btn onClick={link} tip="ws.f38.tip_link" testid="f38-link">{copied ? t('ws.f38.copied') : t('ws.f38.copy_link')}</Btn>
        <Btn onClick={md} tip="ws.f38.tip_md" testid="f38-md">{t('ws.f38.md')}</Btn>
        <Btn onClick={print} tip="ws.f38.tip_print" testid="f38-print">{t('ws.f38.print')}</Btn>
      </div>
      <div className="c4-body">
        <div className="c10-split">
          <div className="c10-side" data-testid="f38-nav">
            <input type="search" className="c10-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ws.f38.search')} aria-label={t('ws.f38.search')} data-testid="f38-q" style={{ minWidth: 0, marginBottom: 6 }} />
            <span className="c4-muted" style={{ fontSize: 10.5, letterSpacing: '.05em' }}>{t('ws.f38.hub')}</span>
            {hubItems.map(h => <button key={h.id} type="button" aria-current={sec === h.id} onClick={() => go(h.id)} data-testid={'f38-nav-' + h.id}>{t('ws.f38.' + h.k)}<div className="c4-muted" style={{ fontSize: 11 }}>{hubSub[h.id]}</div></button>)}
            <span className="c4-muted" style={{ fontSize: 10.5, letterSpacing: '.05em', marginTop: 8 }}>{t('ws.f38.format_pages')}</span>
            {formatPages.map(([n, p]) => <span key={n} className="c4-mono" style={{ fontSize: 11.5, padding: '2px 9px' }} data-testid={'f38-page-' + n}>{n}<div className="c4-muted">{p.split('/').slice(0, -1).join('/')}</div></span>)}
            <span className="c4-muted" style={{ fontSize: 10.5, letterSpacing: '.05em', marginTop: 8 }}>{t('ws.f38.engine_pages')}</span>
            {enginePages.map(([n]) => <span key={n} className="c4-mono" style={{ fontSize: 11.5, padding: '2px 9px' }}>{n}</span>)}
            <div className="c10-card" style={{ marginTop: 8 }} data-testid="f38-entry"><h5>{t('ws.f38.entry')}</h5>
              <span className="c4-mono" style={{ fontSize: 11.5 }}>{fmtMs(EXPECT.finish)} · {EXPECT.wd} wd · R$ {(EXPECT.totalCents / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
              <span className="c4-muted">{t('ws.f38.entry_note')}</span></div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            {q.trim() && (
              <Sec title={t('ws.f38.results', { n: hits.length })} testid="f38-results">
                {hits.slice(0, 30).map(h => <div key={h.sec + h.id} className="c10-step" style={{ cursor: 'pointer' }} onClick={() => go(h.sec)} data-testid={'f38-hit-' + h.sec} role="button" tabIndex={0} onKeyDown={keyActivate(() => go(h.sec))}><i>{h.sec[0].toUpperCase()}</i><div><b>{h.id}</b> <span className="c4-muted">{t('ws.f38.' + h.sec)}</span></div></div>)}
                {!hits.length && <span className="c4-muted" data-testid="f38-no-hit">{t('ws.f38.no_hit')}</span>}
              </Sec>)}
            {main()}
          </div>
        </div>
      </div>
    </div>
  );
}
