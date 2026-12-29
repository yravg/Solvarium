// Home step 6 (docs/requirements/home-tab.prd.md HOM-022, 023, 060, 061, 080; boards HM03, HM04, HM07): what sits in the composer above
// the text box. 'fail': the error panel (role="alert", stays until dismissed). 'check': the import check from state.importPreview, with
// the same previewConfirm / cancel / project pick as the ImportPreview dialog (not shown on Home). 'reading': name, size and a progress
// line. 'drop': the drop highlight when no Dropzone shows. Every value comes from workspace/logic/homeImport.js; this view only renders.
import type { ChangeEvent, CSSProperties, ReactElement } from 'react';
import React, { useRef, useState } from 'react';
import { bestEffort } from '../util/safe.ts';
import { tr } from '../i18n/index.js';
import { G as RawG } from '../workspace/shell/glyphs.jsx';
import { Select } from '../design/ui/index.jsx';
import { ACCEPT } from '../workspace/logic/homeDrop.js';
import * as I from '../workspace/logic/homeImport.js';

const G = RawG as (props: { n: string; s?: number; style?: CSSProperties; cls?: string }) => ReactElement | null;

interface TextRef {
  key: string;
  vals?: Record<string, unknown>;
}

interface HomeImportRecord {
  phase?: string;
  name?: string;
  size?: number;
  message?: string;
  file?: File;
  opts?: Record<string, unknown>;
}

interface HomeImportApp {
  state: { homeImport?: HomeImportRecord | null };
  setState: (patch: Record<string, unknown>) => void;
  importFile: (file: File, opts: Record<string, unknown>) => void;
  wsOpen?: (screen: string, props?: Record<string, unknown>) => void;
}

interface HomeImportView {
  importPreview?: { file?: File; [k: string]: unknown } | null;
  onPreviewCancel?: () => void;
  onPreviewConfirm?: () => void;
  onPreviewPick?: (id: string) => void;
}

const say = (m: TextRef | null | undefined): string | null => (m ? tr(m.key, m.vals) : null);

function FailPanel({ app, f }: { app: HomeImportApp; f: HomeImportRecord }) {
  const pick = useRef<HTMLInputElement | null>(null);
  const [copy, setCopy] = useState<null | 'ok' | 'failed'>(null); // null | 'ok' | 'failed'
  const p = I.failPanel(f) as { title: TextRef; message: string; note: string };
  const dismiss = () => app.setState({ homeImport: null });
  const copyNow = () => {
    const t = I.copyDetails(f) as string;
    Promise.resolve().then(() => navigator.clipboard.writeText(t)).then(() => setCopy('ok'), () => setCopy('failed'));
  };
  return (
    <div className="home-imp-er" role="alert" data-testid="home-imp-fail">
      <G n="alert" s={16} />
      <div className="home-imp-erb">
        <span className="home-imp-ert" data-testid="home-imp-fail-title">{tr(p.title.key, p.title.vals)}</span>
        <p className="home-imp-erm" data-testid="home-imp-fail-msg">{p.message}</p>
        <p className="home-imp-ern">{tr(p.note)}</p>
        <div className="home-imp-era">
          <button type="button" className="home-imp-bg" data-testid="home-imp-try" onClick={() => pick.current && pick.current.click()}>{tr('ws.home.imp_try')}</button>
          <input ref={pick} type="file" hidden accept={ACCEPT.join(',')} data-testid="home-imp-file"
            onChange={e => { const file = e.target.files && e.target.files[0]; e.target.value = ''; if (file) app.importFile(file, { preview: true }); }} />
          <button type="button" className="home-imp-bg" data-testid="home-imp-retry" disabled={!f.file} onClick={() => f.file && app.importFile(f.file, f.opts || { preview: true })}>{tr('ws.home.imp_retry')}</button>
          <button type="button" className="home-imp-bg" data-testid="home-imp-copy" onClick={copyNow}>{tr(copy === 'ok' ? 'ws.home.imp_copied' : 'ws.home.imp_copy')}</button>
        </div>
        {copy === 'failed' ? <p className="home-imp-ern">{tr('ws.home.imp_copy_failed')}</p> : null}
      </div>
      <button type="button" className="home-imp-x" aria-label={tr('ws.home.imp_dismiss')} title={tr('ws.home.imp_dismiss')} data-testid="home-imp-dismiss" onClick={dismiss}><G n="x" s={14} /></button>
    </div>
  );
}

// owner 2026-11-09: the check can fold to one line (name, counts, Cancel / Import) so the chat above it stays in view; the choice is remembered
const FOLD_KEY = 'solvarium.home.impfold.v1';
const readFold = (): boolean => { try { return localStorage.getItem(FOLD_KEY) === '1'; } catch { return false; } };
const saveFold = (on: boolean): void => { try { localStorage.setItem(FOLD_KEY, on ? '1' : '0'); } catch (e) { bestEffort('no storage: the fold lasts this visit only')(e); } };

interface CheckModel {
  badge: string;
  name: string;
  size?: TextRef | null;
  activities: number;
  links: number;
  dataDate?: string;
  warnings: number;
  list?: { start: string; finish?: string; refused: number; mapping: string };
  projects: Array<{ id: string | number; shortName: string; tasks: number }>;
  projId?: string;
  lines: string[];
  more?: number;
}

function Check({ app, v }: { app: HomeImportApp; v: HomeImportView }) {
  const [fold, setFold] = useState(readFold);
  const c = I.checkModel(v.importPreview) as CheckModel | null;
  if (!c) return null;
  const kv: Array<[string, string | number | undefined]> = c.list // WF-T09: an activity list shows its start, the engine's finish and the rows it refused
    ? [['ws.home.imp_activities', c.activities], ['ws.home.imp_links', c.links], ['ws.home.imp_start', c.list.start], ['ws.home.imp_finish', c.list.finish || '—'], ['ws.home.imp_refused', c.list.refused]]
    : [['ws.home.imp_activities', c.activities], ['ws.home.imp_links', c.links], ['ws.home.imp_dd', c.dataDate], ['ws.home.imp_warn', c.warnings || tr('ws.home.imp_warn_none')]];
  const flip = () => { setFold(!fold); saveFold(!fold); };
  const foldBtn = (
    <button type="button" className="home-imp-x" aria-expanded={!fold} aria-label={tr(fold ? 'ws.home.imp_unfold' : 'ws.home.imp_fold')} title={tr(fold ? 'ws.home.imp_unfold' : 'ws.home.imp_fold')}
      data-testid="home-imp-fold" onClick={flip}><G n={fold ? 'chevd' : 'chevu'} s={14} /></button>);
  if (fold) return (
    <section className="home-imp-fb home-imp-folded" aria-label={tr('ws.home.imp_check')} data-testid="home-imp-check" data-folded="1"
      onKeyDown={e => { if (e.key === 'Escape') v.onPreviewCancel?.(); }}>
      <div className="home-imp-fr">
        <span className="home-imp-bdg" data-testid="home-imp-kind">{tr(c.badge)}</span><b title={c.name}>{c.name}</b>
        <span className="home-imp-sz" data-testid="home-imp-sum">{tr('ws.home.imp_sum', { a: c.activities, l: c.links, w: c.warnings })}</span>
        <span className="hc-sp" />
        <button type="button" className="home-imp-bg" data-testid="home-imp-cancel" onClick={v.onPreviewCancel}>{tr('import.preview_cancel')}</button>
        <button type="button" className="home-imp-bt" data-testid="home-imp-confirm" onClick={v.onPreviewConfirm}>{tr('import.preview_confirm')}</button>
        {foldBtn}
      </div>
    </section>);
  return (
    <section className="home-imp-fb" aria-label={tr('ws.home.imp_check')} aria-live="polite" data-testid="home-imp-check"
      onKeyDown={e => { if (e.key === 'Escape') v.onPreviewCancel?.(); }}>
      <div className="home-imp-fr">
        <span className="home-imp-bdg" data-testid="home-imp-kind">{tr(c.badge)}</span><b title={c.name}>{c.name}</b>
        {c.size ? <span className="home-imp-sz">{say(c.size)}</span> : null}
        <span className="hc-sp" />{foldBtn}
      </div>
      <div className="home-imp-kv" data-testid="home-imp-counts">{kv.map(([k, n]) => <div key={k}><span>{tr(k)}</span><b>{n}</b></div>)}</div>
      {c.list ? <p className="home-imp-map" data-testid="home-imp-map">{tr('ws.home.imp_map', { m: c.list.mapping })}</p> : null}
      {c.projects.length > 1 ? (
        <label className="home-imp-pj">
          <span>{tr('import.preview_project')}</span>
          <Select data-testid="home-imp-project" value={c.projId || ''} onChange={(e: ChangeEvent<HTMLSelectElement>) => v.onPreviewPick?.(e.target.value)}
            options={c.projects.map(x => ({ value: String(x.id), label: x.shortName + ' · ' + x.tasks }))} />
        </label>) : null}
      {c.lines.length ? <ul className="home-imp-wl">{c.lines.map((w, i) => <li key={i}>{w}</li>)}{c.more ? <li>{tr('ws.home.imp_more', { n: c.more })}</li> : null}</ul> : null}
      <div className="home-imp-fa">
        <p>{tr('import.preview_keep')}</p>
        {app.wsOpen && v.importPreview && v.importPreview.file ? <button type="button" className="home-imp-bg" data-testid="home-imp-base" onClick={() => { const file = v.importPreview?.file; v.onPreviewCancel?.(); app.wsOpen?.('F190', { file }); }}>{tr('ws.home.imp_base')}</button> : null}
        <button type="button" className="home-imp-bg" data-testid="home-imp-cancel" onClick={v.onPreviewCancel}>{tr('import.preview_cancel')}</button>
        <button type="button" className="home-imp-bt" data-testid="home-imp-confirm" onClick={v.onPreviewConfirm}>{tr('import.preview_confirm')}</button>
      </div>
    </section>
  );
}

export interface HomeImportProps {
  app: HomeImportApp;
  v: HomeImportView;
  slot?: string | null;
}

export default function HomeImport({ app, v, slot }: HomeImportProps) {
  const f = app.state.homeImport;
  if (slot === 'fail' && f) return <FailPanel key={String(f.name) + String(f.message)} app={app} f={f} />;
  if (slot === 'check') return <Check app={app} v={v} />;
  if (slot === 'reading' && f) return (
    <div className="home-imp-fb" role="status" data-testid="home-imp-reading">
      <div className="home-imp-fr"><G n="doc" s={16} /><b>{f.name}</b><span className="home-imp-sz">{say(I.sizeText(f.size) as TextRef | null)}</span></div>
      <div className="home-imp-pr" aria-label={tr('ws.home.imp_reading', { name: f.name })}><i /></div>
    </div>);
  if (slot === 'drop') return (
    <div className="home-imp-drop" data-testid="home-imp-drop">
      <span className="home-imp-dt">{tr('ws.home.imp_drop')}</span>
      <div className="home-imp-fmts" aria-label={tr('ws.home.imp_formats')}>{I.FORMATS.map((x: string) => <span key={x}>{x}</span>)}</div>
      <span className="home-imp-ds">{tr('import.preview_keep')}</span>
    </div>);
  return null;
}
