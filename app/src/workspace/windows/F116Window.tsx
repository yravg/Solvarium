// F116 Reports (XLG-10..12, design board 5; add-in host XLG-232 / XLG-235, boards 21-23): pick a report type and its sections, see it as A4 pages or as
// slides, save it as Word, PDF (print) or PowerPoint. props.cmd picks the view: 'builder' | 'health' | 'dcma' | 'vessel' | 'scenario' (builder on that
// type) | 'pdf' (page preview) | 'deck' (slide preview). The numbers come from the report models (logic/xlgReport.js reportModelFor -> analysis/xlg/
// reportModel.js), which call the functions the screens call: the CPM on screen (api.cpm(), Spider / P6 profile included), the active metric set (F85),
// the vessel import meta and the F80 scenario plans. Unticking a section only drops it; the kept sections are the model's own.
import React, { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { useAppRev, Btn, downloadBytes, printHtml } from './c08kit.tsx';
import { build, toHtml } from '../logic/reportFormats.js';
import { toPptx, PPTX_MIME } from '../../io/pptxWrite.ts';
import { logExport } from '../../util/download.js';
import { TYPES, viewOfCmd, offReason, reportModelFor, withSections, pagesOf, slidesOf, reportBase } from '../logic/xlgReport.js';
import { addStrings } from '../../i18n/index.js';
import xlgrep from '../../i18n/ws/xlgrep.json' with { type: 'json' };
addStrings(xlgrep);

const VIEWS = ['builder', 'pdf', 'deck'];
const LINE = '1px solid #D4D4D4', MUTED: CSSProperties = { fontSize: 11, color: 'var(--muted)' };
const card = (on: boolean): CSSProperties => ({ textAlign: 'left', padding: '6px 8px', border: '1px solid ' + (on ? 'var(--ink)' : 'var(--line-2)'), borderRadius: 6, background: on ? 'var(--card)' : '#FFF', cursor: 'pointer', fontSize: 12 });

interface ReportModel {
  title: string;
  sections: { heading?: string }[];
  [k: string]: unknown;
}

interface ReportPage {
  n: number;
  heading: string;
  model: ReportModel;
}

export interface F116Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  cpm: () => { ok?: boolean; [k: string]: unknown } | null;
  app: {
    histProjectKey?: () => string | null;
    histVersionLabel?: () => string | null;
    [k: string]: unknown;
  };
}

/** write a report: 'docx' | 'pdf' (print dialog) | 'pptx' -> the file name; the PDF path saves nothing itself, so its audit row is written here. F159 calls it too. */
export function saveReport(api: F116Api | unknown, model: ReportModel | unknown, fmt: string, base: string): string {
  const app = ((api as F116Api | null | undefined)?.app || {}) as F116Api['app'];
  const file = base.replace(/[^\w.-]+/g, '_');
  if (fmt === 'docx') { const f = build(model, 'docx', base) as { name: string; bytes: Uint8Array; mime: string }; downloadBytes(api, f.name, f.bytes, f.mime); return f.name; }
  if (fmt === 'pptx') { downloadBytes(api, file + '.pptx', toPptx(model as Parameters<typeof toPptx>[0]), PPTX_MIME); return file + '.pptx'; }
  const html = toHtml(model) as string;
  printHtml(html); logExport(file + '.pdf', html.length, { project: app.histProjectKey ? app.histProjectKey() : null, version: app.histVersionLabel ? app.histVersionLabel() : null });
  return file + '.pdf';
}

function Frame({ html, title, testid, width }: { html: string; title: string; testid: string; width?: number | string }) {
  return <iframe title={title} srcDoc={html} data-testid={testid} className="solv-keep-colours" style={{ width: width || '100%', height: '100%', minHeight: 360, border: LINE, background: '#FFF', boxShadow: '0 1px 4px rgba(0,0,0,.12)' }} />;
}

export interface F116WindowProps {
  api: F116Api;
  props?: { cmd?: string; inHost?: boolean };
}

export default function F116Window({ api, props: given }: F116WindowProps) {
  const props = given || {};
  const t = api.t, app = api.app, rev = useAppRev(api), first = viewOfCmd(props.cmd) as { view: string; type: string };
  const [view, setView] = useState(first.view), [type, setTypeRaw] = useState(first.type), [off, setOff] = useState<Set<number>>(() => new Set());
  const [msg, setMsg] = useState(''), [page, setPage] = useState(0), [fit, setFit] = useState(true);
  useEffect(() => { const v = viewOfCmd(props.cmd) as { view: string; type: string }; setView(v.view); setTypeRaw(v.type); setOff(new Set()); setPage(0); }, [props.cmd]);
  const setType = (k: string) => { setTypeRaw(k); setOff(new Set()); setPage(0); setMsg(''); };
  const cpm = api.cpm(), solved = !!(cpm && cpm.ok);
  const full = useMemo<ReportModel | null>(() => (solved ? (reportModelFor(app, cpm, type, t('ws.xlgrep.open')) as ReportModel | null) : null), [type, rev, solved]); // eslint-disable-line react-hooks/exhaustive-deps
  const model = withSections(full, off) as ReportModel | null, html = model ? (toHtml(model) as string) : '', base = reportBase(app, type) as string;
  const save = (fmt: string) => { if (model) setMsg(t('ws.xlgrep.saved', { name: saveReport(api, model, fmt, base) })); };
  const pages = (view === 'deck' ? slidesOf(model) : pagesOf(model)) as ReportPage[], at = Math.min(page, Math.max(0, pages.length - 1)), cur = pages[at];
  const toggle = (i: number) => setOff(s => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const offText = (k: string) => { const r = offReason(app, k) as string | null; return r ? t(r) : ''; };
  const unsolved = <div role="alert" data-testid="f116-unsolved">{t('ws.xlgrep.unsolved')}</div>;
  const status = msg ? <span role="status" data-testid="f116-msg" style={{ fontSize: 11 }}>{msg}</span> : null;

  const builder = (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, minHeight: 0, flex: 1 }}>
      <div style={{ flex: '1 1 240px', maxWidth: 320, display: 'grid', gap: 8, alignContent: 'start' }}>
        <div role="radiogroup" aria-label={t('ws.xlgrep.type')} style={{ display: 'grid', gap: 6 }}>
          {(TYPES as string[]).map(k => { const why = offText(k); return (
            <button key={k} type="button" role="radio" aria-checked={type === k} disabled={!!why} title={why || t('ws.xlgrep.d_' + k)} data-testid={'f116-type-' + k}
              onClick={() => setType(k)} style={{ ...card(type === k), cursor: why ? 'not-allowed' : 'pointer', opacity: why ? 0.55 : 1 }}>
              <b style={{ display: 'block' }}>{t('ws.xlgrep.t_' + k)}</b>
              <span style={MUTED}>{why || t('ws.xlgrep.d_' + k)}</span>
            </button>); })}
        </div>
        {full ? (
          <fieldset style={{ border: LINE, borderRadius: 6, padding: '6px 8px', margin: 0 }} data-testid="f116-sections">
            <legend style={{ fontSize: 11, fontWeight: 700 }}>{t('ws.xlgrep.sections', { n: full.sections.length - off.size, m: full.sections.length })}</legend>
            {full.sections.map((s, i) => (
              <label key={i} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, opacity: off.has(i) ? 0.55 : 1 }}>
                <input type="checkbox" checked={!off.has(i)} onChange={() => toggle(i)} data-testid={'f116-sec-' + i} />{s.heading || full.title}
              </label>))}
          </fieldset>) : null}
        <Btn kind="primary" onClick={() => save('docx')} disabled={!model} data-testid="f116-docx">{t('ws.xlgrep.word')}</Btn>
        <Btn onClick={() => save('pdf')} disabled={!model} data-testid="f116-pdf">{t('ws.xlgrep.pdf')}</Btn>
        <Btn onClick={() => save('pptx')} disabled={!model} data-testid="f116-pptx">{t('ws.xlgrep.pptx')}</Btn>
        {status}
      </div>
      <div style={{ flex: '3 1 320px', display: 'grid', gridTemplateRows: 'auto 1fr', gap: 4, minHeight: 360 }}>
        <span style={MUTED}>{t('ws.xlgrep.preview')}</span>
        {!solved ? unsolved : !full ? <div role="status" data-testid="f116-off" style={MUTED}>{offText(type)}</div> : <Frame html={html} title={t('ws.xlgrep.preview')} testid="f116-preview" />}
      </div>
    </div>
  );
  const deck = view === 'deck', listLabel = deck ? t('ws.xlgrep.slides', { n: pages.length }) : t('ws.xlgrep.pages', { n: pages.length });
  const pager = (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, minHeight: 0, flex: 1 }}>
      <nav aria-label={listLabel} style={{ flex: '1 1 160px', maxWidth: 220, display: 'grid', gap: 4, alignContent: 'start' }}>
        <b style={{ fontSize: 11 }}>{listLabel}</b>
        {pages.map((p, i) => (
          <button key={p.n} type="button" aria-current={i === at ? 'page' : undefined} onClick={() => setPage(i)} data-testid={(deck ? 'f116-slide-' : 'f116-page-') + p.n} style={card(i === at)}>
            <b style={{ marginRight: 6 }}>{p.n}</b>{p.heading}
          </button>))}
        <Btn onClick={() => setView('builder')} data-testid="f116-edit">{t('ws.xlgrep.edit_sections')}</Btn>
      </nav>
      <div style={{ flex: '3 1 320px', display: 'grid', gridTemplateRows: 'auto 1fr', gap: 6, minHeight: 360 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {deck ? <>
            <Btn onClick={() => setPage(Math.max(0, at - 1))} disabled={at <= 0} aria-label={t('ws.xlgrep.prev')}>{'<'}</Btn>
            <span data-testid="f116-slide-of" style={{ fontSize: 12 }}>{t('ws.xlgrep.slide_of', { n: pages.length ? at + 1 : 0, m: pages.length })}</span>
            <Btn onClick={() => setPage(Math.min(pages.length - 1, at + 1))} disabled={at >= pages.length - 1} aria-label={t('ws.xlgrep.next')}>{'>'}</Btn>
            <Btn kind="primary" onClick={() => save('pptx')} disabled={!model} data-testid="f116-dl-pptx">{t('ws.xlgrep.dl_pptx')}</Btn>
          </> : <>
            <span data-testid="f116-page-of" style={{ fontSize: 12 }}>{t('ws.xlgrep.page_of', { n: pages.length ? at + 1 : 0, m: pages.length })}</span>
            <label style={{ fontSize: 12 }}>{t('ws.xlgrep.zoom')}{' '}
              <select value={fit ? 'fit' : '100'} onChange={(e) => setFit(e.target.value === 'fit')} data-testid="f116-zoom"><option value="100">100%</option><option value="fit">{t('ws.xlgrep.fit')}</option></select>
            </label>
            <Btn onClick={() => save('docx')} disabled={!model} data-testid="f116-dl-docx">{t('ws.xlgrep.dl_word')}</Btn>
            <Btn kind="primary" onClick={() => save('pdf')} disabled={!model} data-testid="f116-dl-pdf">{t('ws.xlgrep.dl_pdf')}</Btn>
          </>}
          {status}
        </div>
        {!solved ? unsolved : !cur ? null : deck
          ? <div style={{ width: '100%', aspectRatio: '16 / 9', alignSelf: 'start' }}><Frame html={toHtml(cur.model) as string} title={t('ws.xlgrep.slide', { n: cur.n })} testid="f116-slide" /></div>
          : <div style={{ overflow: 'auto', minHeight: 0 }}><Frame html={toHtml(cur.model) as string} title={t('ws.xlgrep.page_of', { n: at + 1, m: pages.length })} testid="f116-page" width={fit ? '100%' : 794} /></div>}
      </div>
    </div>
  );

  return (
    <div className="c4" data-testid="f116" data-help="F116" data-view={view} style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%', ...(props.inHost ? { padding: 0 } : null) }}>
      <div role="tablist" aria-label={t('ws.xlgrep.views')} style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
        {VIEWS.map(v => <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => { setView(v); setPage(0); }} data-testid={'f116-view-' + v} style={card(view === v)}>{t('ws.xlgrep.v_' + v)}</button>)}
        {view !== 'builder' ? <span style={MUTED}>{t('ws.xlgrep.t_' + type)}</span> : null}
      </div>
      {view === 'builder' ? builder : pager}
    </div>
  );
}
