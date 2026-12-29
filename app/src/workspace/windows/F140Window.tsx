// F140 Vessel profiles (XLG-207..215; boards 71 and 72). Vessels: one library of vessel profiles across projects, every rate curve with its basis,
// unit, normalisers and source trace, versions frozen per tender (an import into a frozen version makes the next one), the activity taxonomy
// with the lines under 0.80 to confirm, and an export that carries no real names. Import: the report folder as read, one report per day,
// the checks that hold curves, the OCR queue, the close-out tables, the L3-14 daily rows with remarks and the personal fields dropped.
import React, { useState, useMemo } from 'react';
import { ROOT, PANE, GRID2, Tabs, Kpis, Kpi, Sec, Table, Btn, Basis, Err, Note, muted, useAppRev, Txt } from './F140Kit.tsx';
import { librarySummary, mapActivities, confirmKey, syntheticExport, seriesCurve, CONFIRM_BELOW } from '../../analysis/xlg/rateProfile.ts';
import { kestrelSeries, PLV_RULES, plvDprLines, P3_SOURCES, DPR_TEMPLATES, heronC2Files, L314_DAYS, IMPORT_CHECKS, shearwaterPdfs, DOC_CO_01, REMARK_DPR153, IMPORT_LOG_DROPPED, HERON } from '../../analysis/xlg/rateDemo.ts';
import { detectTemplate, onePerDay, pdfPlan, closeOutRows, checkSummary, kmFromJoints, fmtMinutes, addRemark } from '../../analysis/xlg/rateImport.ts';
import { rates140, libraryOf, demoImport } from '../logic/xlgRates.ts';
import { useHostView } from '../logic/hostView.ts';

type TranslateFn = (k: string, v?: Record<string, unknown>) => string;

interface VesselCurve {
  id: string;
  basis: string;
  learn?: number;
  [k: string]: unknown;
}

interface VesselVersion {
  v: number;
  from: string;
  made: string;
  frozenFor?: string;
  state: string;
  curves: VesselCurve[];
}

interface VesselProfile {
  id: string;
  name: string;
  spread: string;
  capability: string;
  jointM?: number;
  calendar: string;
  sources: string;
  versions: VesselVersion[];
}

interface RatesExt {
  imports: unknown[];
  confirmed: Record<string, string>;
  accepted: string[];
  remarks: { dpr: string | null; cell: string; text: string; author: string; at: string }[];
}

export interface F140Api {
  t: TranslateFn;
  setExt: (id: string, val: unknown, label: string) => { ok?: boolean; error?: string } | void;
  app: {
    downloadText: (name: string, text: string, mime: string) => void;
    [k: string]: unknown;
  };
  [k: string]: unknown;
}

export interface F140WindowProps {
  api: F140Api;
  props?: { tab?: string };
}

const TABS = ['vessels', 'import'] as const;
const TODAY = '2026-09-14'; // the data date of the demo library
const fix = (v: unknown): string | number => (v == null ? '' : v as string | number);
// the curves whose trace is the Kestrel DPR series of the demo (the others trace to a table or a file shown in their trace column)
const SERIES_TRACE: Record<string, 'all' | 'full'> = { 'R-K01': 'all', 'R-K02': 'full' };
function traceRows(id: string): Record<string, unknown>[] {
  const s = kestrelSeries() as Array<{ dpr: string; qty: number; [k: string]: unknown }>, ids = new Set(seriesCurve(s, { filter: SERIES_TRACE[id] }).trace);
  return s.filter(d => ids.has(d.dpr));
}

function save(api: F140Api, t: TranslateFn, next: RatesExt, label: string, setErr: (e: string) => void): boolean {
  const r = api.setExt('F140', next, label);
  if (r && r.ok === false) { setErr(r.error || t('ws.xlgrates.refused')); return false; }
  return true;
}

function Vessels({ api, t }: { api: F140Api; t: TranslateFn }) {
  const ext = rates140(api) as RatesExt, lib = useMemo(() => libraryOf(ext) as unknown as { vessels: VesselProfile[] }, [ext.imports]), sum = librarySummary(lib as never);
  const [sel, setSel] = useState<number>(0);
  const [ver, setVer] = useState<number | null>(null);
  const [curve, setCurve] = useState<number | null>(null);
  const [err, setErr] = useState<string>('');
  const [msg, setMsg] = useState<string>('');
  const v = lib.vessels[sel], vv = v.versions.find(x => x.v === ver) || v.versions[v.versions.length - 1];
  const map = useMemo(() => mapActivities(plvDprLines(), PLV_RULES, ext.confirmed) as { mapped: number; confirm: string[] }, [ext.confirmed]);
  const waiting = [...new Set(map.confirm)].slice(0, 8);
  const confirm = (text: string, type: string) => save(api, t, { ...ext, confirmed: { ...ext.confirmed, [confirmKey(text)]: type } }, t('ws.xlgrates.confirm_label'), setErr);
  const doImport = () => {
    const im = demoImport(v.id, TODAY);
    if (im && save(api, t, { ...ext, imports: [...ext.imports, im] }, t('ws.xlgrates.import_label', { name: v.name }), setErr)) {
      const latest = vv.frozenFor ? t('ws.xlgrates.import_new', { v: vv.v + 1, f: vv.frozenFor }) : t('ws.xlgrates.import_in', { v: vv.v });
      setMsg(latest); setVer(null);
    }
  };
  const canImport = !!demoImport(v.id, TODAY);
  const exportSynthetic = () => {
    const ex = syntheticExport(v as never, { index: sel + 1 });
    api.app.downloadText(ex.vessel.name + '-profile.json', JSON.stringify({ ...ex.vessel, versions: ex.vessel.versions }, null, 2), 'application/json');
    setMsg(t('ws.xlgrates.exported', { n: ex.replaced.length, name: ex.vessel.name }));
  };
  return (
    <div style={PANE} data-testid="f140-vessels">
      <Kpis testid="f140-kpis">
        <Kpi label={t('ws.xlgrates.k_vessels')} value={sum.vessels} testid="f140-k-vessels" />
        <Kpi label={t('ws.xlgrates.k_curves')} value={sum.curves} testid="f140-k-curves" />
        <Kpi label={t('ws.xlgrates.k_lines')} value={map.mapped.toLocaleString('en-GB')} sub={t('ws.xlgrates.k_lines_sub', { n: map.confirm.length, c: CONFIRM_BELOW.toFixed(2) })} testid="f140-k-lines" />
      </Kpis>
      <Table testid="f140-library" caption={t('ws.xlgrates.library')} cols={[['name', t('ws.xlgrates.vessel')], ['project', t('ws.xlgrates.project')], ['version', t('ws.xlgrates.version')], ['state', t('ws.xlgrates.state')], ['curves', t('ws.xlgrates.curves')]]}
        rows={sum.rows} onRow={(_, i) => { setSel(i); setVer(null); setCurve(null); setMsg(''); }} sel={sel} empty="" />
      <Sec title={t('ws.xlgrates.profile_of', { name: v.name })} testid="f140-profile" right={<span style={{ display: 'flex', gap: 6 }}>
        <Btn onClick={doImport} disabled={!canImport} data-testid="f140-import" title={t(canImport ? 'ws.xlgrates.import_tip' : 'ws.xlgrates.import_none')}>{t('ws.xlgrates.import')}</Btn>
        <Btn onClick={exportSynthetic} data-testid="f140-export" title={t('ws.xlgrates.export_tip')}>{t('ws.xlgrates.export')}</Btn></span>}>
        <div style={{ ...muted, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <span>{t('ws.xlgrates.spread')}: {v.spread}</span><span>{t('ws.xlgrates.capability')}: {v.capability}</span>
          <span>{t('ws.xlgrates.joint')}: {v.jointM ? v.jointM + ' m' : '-'}</span><span>{t('ws.xlgrates.calendar')}: {v.calendar}</span><span>{t('ws.xlgrates.sources')}: {v.sources}</span>
        </div>
        <div role="group" aria-label={t('ws.xlgrates.versions')} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0' }} data-testid="f140-versions">
          {v.versions.map(x => (
            <button key={x.v} type="button" aria-pressed={x.v === vv.v} onClick={() => { setVer(x.v); setCurve(null); }} data-testid={'f140-ver-' + x.v} title={x.from + ' · ' + x.made}
              style={{ fontSize: 11, padding: '2px 8px', borderRadius: 5, border: '1px solid ' + (x.v === vv.v ? '#3F76A6' : '#D4D4D4'), background: x.frozenFor ? '#EEF0F6' : '#FFF', cursor: 'pointer' }}>
              v{x.v} {x.frozenFor ? t('ws.xlgrates.frozen_for', { f: x.frozenFor }) : x.state}
            </button>))}
        </div>
        <Table testid="f140-curves" cols={[['id', t('ws.xlgrates.id')], ['activity', t('ws.xlgrates.activity')], ['basisChip', t('ws.xlgrates.basis')], ['unit', t('ws.xlgrates.unit')], ['normalisers', t('ws.xlgrates.normalisers')],
          ['n', 'n'], ['p10', 'P10'], ['p50', 'P50'], ['p90', 'P90'], ['cv', 'cv'], ['learnTxt', t('ws.xlgrates.learn')], ['trace', t('ws.xlgrates.trace')]]}
          rows={vv.curves.map(c => ({ ...c, basisChip: <Basis t={t} basis={c.basis} />, learnTxt: c.learn ? '×' + c.learn : '' }))} empty={t('ws.xlgrates.no_curves')}
          onRow={(c, i) => setCurve(SERIES_TRACE[String(c.id)] ? i : null)} sel={curve ?? undefined} />
        {curve != null && vv.curves[curve] ? (() => { const rows = traceRows(vv.curves[curve].id); return (
          <Table testid="f140-trace" caption={t('ws.xlgrates.trace_of', { id: vv.curves[curve].id, n: rows.length })} empty=""
            cols={[['dpr', 'DPR'], ['date', t('ws.xlgrates.date')], ['line', t('ws.xlgrates.line')], ['qty', t('ws.xlgrates.joints')], ['flag', t('ws.xlgrates.flag')], ['cell', t('ws.xlgrates.cell')]]} rows={rows} />); })() : null}
        <div style={muted}>{t('ws.xlgrates.basis_rule')}</div>
      </Sec>
      <Err msg={err} testid="f140-error" /><Note msg={msg} testid="f140-msg" />
      <Sec title={t('ws.xlgrates.taxonomy')} testid="f140-taxonomy">
        <div style={muted}>{t('ws.xlgrates.taxonomy_note', { n: map.mapped.toLocaleString('en-GB'), w: map.confirm.length })}</div>
        <Table testid="f140-confirm" cols={[['text', t('ws.xlgrates.line')], ['pick', t('ws.xlgrates.confirm_as')]]} empty={t('ws.xlgrates.none_waiting')}
          rows={waiting.map(text => ({ text, pick: <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>{['Anchor handling', 'Downtime · other', 'Other'].map(ty => (
            <Btn key={ty} onClick={() => confirm(text, ty)} data-testid="f140-confirm-btn" title={t('ws.xlgrates.confirm_tip')}>{ty}</Btn>))}</span> }))} />
      </Sec>
    </div>
  );
}

function Import({ api, t }: { api: F140Api; t: TranslateFn }) {
  const ext = rates140(api) as RatesExt;
  const [err, setErr] = useState<string>('');
  const [rem, setRem] = useState<{ cell: string; dpr: string; text: string; author: string }>({ cell: '', dpr: 'DPR-157', text: '', author: 'Planner P3' });
  const one = useMemo(() => onePerDay(heronC2Files()) as unknown as { days: number; skipped: { path: string; reason: string; kept: string }[] }, []);
  const pdf = useMemo(() => pdfPlan(shearwaterPdfs()) as { read: unknown[]; queued: unknown[]; native: unknown[] }, []);
  const co = useMemo(() => closeOutRows(DOC_CO_01) as { lessons: unknown[]; rates: Record<string, unknown>[]; repairs: { pct: number }[] }, []);
  const chk = checkSummary(IMPORT_CHECKS, ext.accepted), last = L314_DAYS[L314_DAYS.length - 1], jts = (L314_DAYS as { qty: number }[]).reduce((s, d) => s + d.qty, 0), km = kmFromJoints(jts, HERON.jointM, last.dprKm as never);
  const remarks = [REMARK_DPR153, ...ext.remarks];
  const accept = (id: string) => save(api, t, { ...ext, accepted: [...ext.accepted, id] }, t('ws.xlgrates.accept_label', { id }), setErr);
  const addR = () => {
    setErr('');
    try { const next = addRemark(ext.remarks, { ...rem, at: TODAY }); if (save(api, t, { ...ext, remarks: next }, t('ws.xlgrates.remark_label', { dpr: rem.dpr }), setErr)) setRem({ ...rem, cell: '', text: '' }); } catch (e) { setErr((e as Error).message); }
  };
  return (
    <div style={PANE} data-testid="f140-import-pane">
      <Table testid="f140-sources" caption={t('ws.xlgrates.sources_read')} empty=""
        cols={[['source', t('ws.xlgrates.source')], ['files', t('ws.xlgrates.files')], ['template', t('ws.xlgrates.template')], ['method', t('ws.xlgrates.method')], ['result', t('ws.xlgrates.result')]]}
        rows={(P3_SOURCES as { labels: unknown[]; [k: string]: unknown }[]).map(s => { const id = detectTemplate(s.labels, DPR_TEMPLATES); return { ...s, template: id ? id + ' · ' + (DPR_TEMPLATES as { id: string; name: string }[]).find(x => x.id === id)!.name : t('ws.xlgrates.no_template') }; })} />
      <div style={GRID2}>
        <Sec title={t('ws.xlgrates.one_per_day')} testid="f140-oneday">
          <div data-testid="f140-oneday-sum" style={{ fontSize: 12 }}>{t('ws.xlgrates.one_per_day_sum', { f: heronC2Files().length, d: one.days, o: one.skipped.filter(x => x.reason === 'old/').length, u: one.skipped.filter(x => x.reason === 'duplicate').length })}</div>
          <Table testid="f140-skipped" cols={[['path', t('ws.xlgrates.file')], ['reason', t('ws.xlgrates.reason')], ['kept', t('ws.xlgrates.kept')]]} rows={one.skipped.slice(0, 6)} empty="" />
        </Sec>
        <Sec title={t('ws.xlgrates.ocr')} testid="f140-ocr">
          <div data-testid="f140-ocr-sum" style={{ fontSize: 12 }}>{t('ws.xlgrates.ocr_sum', { r: pdf.read.length, q: pdf.queued.length, n: pdf.native.length })}</div>
          <div style={muted}>{t('ws.xlgrates.ocr_note')}</div>
          <div style={muted} data-testid="f140-dropped">{t('ws.xlgrates.dropped', { p: IMPORT_LOG_DROPPED.pob.toLocaleString('en-GB'), d: IMPORT_LOG_DROPPED.divers, s: IMPORT_LOG_DROPPED.signature, e: IMPORT_LOG_DROPPED.email })}</div>
        </Sec>
      </div>
      <Sec title={t('ws.xlgrates.checks')} testid="f140-checks">
        <div data-testid="f140-checks-sum" style={{ fontSize: 12 }}>{t('ws.xlgrates.checks_sum', { h: chk.high, m: chk.medium, l: chk.low, held: chk.held.join(', ') || '-' })}</div>
        <Table testid="f140-check-rows" cols={[['id', t('ws.xlgrates.id')], ['sev', t('ws.xlgrates.sev')], ['vessel', t('ws.xlgrates.vessel')], ['item', t('ws.xlgrates.item')], ['action', t('ws.xlgrates.action')], ['ok', '']]} empty=""
          rows={(IMPORT_CHECKS as { id: string; sev: string; [k: string]: unknown }[]).map(c => ({ ...c, ok: c.sev === 'high' ? ((chk.open as string[]).includes(c.id) ? <Btn onClick={() => accept(c.id)} data-testid={'f140-accept-' + c.id} title={t('ws.xlgrates.accept_tip')}>{t('ws.xlgrates.accept')}</Btn> : t('ws.xlgrates.accepted')) : '' }))} />
      </Sec>
      <Table testid="f140-closeout" caption={t('ws.xlgrates.closeout', { f: DOC_CO_01.file, n: co.lessons.length })} empty=""
        cols={[['line', t('ws.xlgrates.line')], ['km', 'km'], ['layDays', t('ws.xlgrates.lay_days')], ['joints', t('ws.xlgrates.joints')], ['prodH', t('ws.xlgrates.prod_h')], ['pct', t('ws.xlgrates.repair_pct')], ['trace', t('ws.xlgrates.trace')]]}
        rows={co.rates.map((r, i) => ({ ...r, pct: co.repairs[i].pct }))} />
      <Sec title={t('ws.xlgrates.daily', { line: 'L3-14' })} testid="f140-daily">
        <Table testid="f140-days" cols={[['date', t('ws.xlgrates.date')], ['dpr', 'DPR'], ['qty', t('ws.xlgrates.joints')], ['prod', t('ws.xlgrates.prod')], ['down', t('ws.xlgrates.down')], ['cause', t('ws.xlgrates.cause')], ['flag', t('ws.xlgrates.flag')], ['cell', t('ws.xlgrates.cell')]]} empty=""
          rows={(L314_DAYS as { dpr: string; prodMin: number; downMin: number; flag: string; [k: string]: unknown }[]).map(d => ({ ...d, prod: fmtMinutes(d.prodMin), down: fmtMinutes(d.downMin), flag: d.flag + (remarks.some(r => r.dpr === d.dpr) ? ' *' : '') }))} />
        <div data-testid="f140-km" style={{ fontSize: 12 }}>{t('ws.xlgrates.km_sum', { j: jts, m: HERON.jointM, km: km.km.toFixed(3), dpr: fix(km.dprKm), d: km.deltaM })}</div>
        <Table testid="f140-remarks" caption={t('ws.xlgrates.remarks')} cols={[['dpr', 'DPR'], ['cell', t('ws.xlgrates.cell')], ['text', t('ws.xlgrates.remark')], ['author', t('ws.xlgrates.author')], ['at', t('ws.xlgrates.date')]]} rows={remarks} empty="" />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 11 }}>
          <Txt value={rem.dpr} onChange={x => setRem(r => ({ ...r, dpr: x }))} width={80} testid="f140-rem-dpr" label="DPR" />
          <Txt value={rem.cell} onChange={x => setRem(r => ({ ...r, cell: x }))} width={60} testid="f140-rem-cell" label={t('ws.xlgrates.cell')} placeholder={t('ws.xlgrates.cell')} />
          <Txt value={rem.text} onChange={x => setRem(r => ({ ...r, text: x }))} width={260} testid="f140-rem-text" label={t('ws.xlgrates.remark')} placeholder={t('ws.xlgrates.remark')} />
          <Txt value={rem.author} onChange={x => setRem(r => ({ ...r, author: x }))} width={100} testid="f140-rem-author" label={t('ws.xlgrates.author')} />
          <Btn onClick={addR} data-testid="f140-rem-add" title={t('ws.xlgrates.remark_tip')}>{t('ws.xlgrates.add_remark')}</Btn>
        </div>
        <Err msg={err} testid="f140-import-error" />
      </Sec>
    </div>
  );
}

export default function F140Window({ api, props }: F140WindowProps) {
  const t = api.t; useAppRev(api);
  const [tab, setTab] = useHostView(props, TABS, props && props.tab === 'import' ? 'import' : 'vessels') as [string, (v: string) => void];
  return (
    <div className="c4" data-testid="f140" data-help="F140" style={ROOT}>
      <Tabs t={t} tabs={[...TABS]} tab={tab} setTab={setTab} id="f140" />
      {tab === 'vessels' ? <Vessels api={api} t={t} /> : <Import api={api} t={t} />}
    </div>
  );
}
