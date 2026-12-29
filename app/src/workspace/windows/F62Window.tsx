// F62 Trend and variance tables over versions: trend table (one point per version), variance table (trenddif), finish trend, series per version with
// both SPI(t) definitions labelled, probability trend from stored Monte Carlo runs, Re-create trends after a baseline or contract-date change,
// and report templates with the scripted call. Logic: workspace/logic/trendTable.js over the forensic trend and the F46 earned value.
import React, { useState, useMemo } from 'react';
import * as T from '../logic/trendTable.js';
import { baselineOf, baselineStatus } from '../logic/versions.js';
import { dayIso } from '../../analysis/forensics/rev.ts';
import * as RF from '../logic/reportFormats.js';
import { useAppRev, useRun, useVersionList, Btn, Chip, Sec, Tabs, downloadText, downloadBytes, printHtml } from './c08kit.tsx';
import { keyActivate } from '../../util/keyActivate.ts';

interface TrendPoint {
  i: number;
  version: string;
  objCode: string;
  spentObjType: string;
  spentObjCode: string;
  structCode: string;
  directive: string;
  date: string;
  probTerm?: string | null;
  method: string;
}

interface TrendGroup {
  object: { code: string; title: string; actId?: string };
  points: TrendPoint[];
}

interface VarianceRow {
  version: string;
  date: string;
  dPrev: number | null;
  dBase: number | null;
  dContract: number | null;
}

interface StoredTrend {
  table: TrendGroup[];
  variance: Array<{ object: { code: string }; rows: VarianceRow[] }>;
  trendRows: number;
  varianceRows: number;
}

interface SeriesPoint {
  i: number;
  label: string;
  [k: string]: number | string | null | undefined;
}

interface ProbEntry {
  p80?: string | null;
  probTarget?: number | null;
  iterations?: number;
}

interface RevItem {
  cid: string;
  label: string;
  byId: Map<string, unknown>;
}

interface VersionEntry {
  label: string;
  startDate: string;
  records: Record<string, Array<{ id: string }>>;
}

interface F62Ext {
  contract?: string | null;
  stored?: StoredTrend | null;
}

interface F62Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  project: () => { ext?: { F62?: F62Ext }; [k: string]: unknown };
  ext: (id: string) => F62Ext | null | undefined;
  setExt: (id: string, val: F62Ext, label: string) => void;
  on?: (ev: string, fn: () => void) => () => void;
  app: {
    projApi?: unknown;
    state: { projRows?: unknown[] };
    projActive?: () => { project: { code: string } } | null;
    [k: string]: unknown;
  };
}

interface F62Props {
  tab?: string;
  recreate?: boolean;
  tpl?: string;
}

const dmy = (iso?: string | null) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '—');
const wd = (n?: number | null) => (n == null ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n) + ' wd');
const f3 = (v?: number | string | null) => (typeof v === 'number' ? v.toFixed(3) : '—');
const COLORS: Record<string, string> = { spi: '#2F9E6B', cpi: '#C2410C', spitTrend: '#171717', spitPmr: '#C77A1A', bei: '#3E7CB1', cpli: '#8A6FB0' };

export default function F62Window({ api, props }: { api: F62Api; props?: F62Props }) {
  const t = api.t, app = api.app;
  useAppRev(api);
  const project = api.project(), rows = app.state.projRows || [], active = app.projActive ? app.projActive() : null;
  const rec: F62Ext = (project.ext && project.ext.F62) || {};
  const [tab, setTab] = useState((props && props.tab) || 'trend');
  const [obj, setObj] = useState<string | null>(null);
  const [dlg, setDlg] = useState(!!(props && props.recreate));
  const [run, err] = useRun();
  const [ok, setOk] = useState('');
  const [tpl, setTpl] = useState((props && props.tpl) || 'variance-trend');
  const [range, setRange] = useState('');
  const { versions, vers } = useVersionList(api, { records: ['risk-result'] }) as { versions: VersionEntry[] | null; vers: unknown[] };
  const risk = useMemo<Record<string, { record: { id: string }; startDate: string }>>(() => Object.fromEntries((versions || []).map(v => {
    const rr = (v.records['risk-result'] || []).find(x => x.id === 'pre') || (v.records['risk-result'] || [])[0];
    return rr ? [v.label, { record: rr, startDate: v.startDate }] as const : null;
  }).filter((x): x is readonly [string, { record: { id: string }; startDate: string }] => Boolean(x))), [versions]);
  const { revs, skipped } = useMemo<{ revs: RevItem[]; skipped: string[] }>(() => (vers.length ? T.revisions(vers) : { revs: [], skipped: [] }), [versions, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const bref = baselineOf(project), bst = baselineStatus(bref, rows, active ? active.project.code : '');
  const baseIdx = bst.ok ? Math.max(0, revs.findIndex(r => r.cid === bst.cutoff.id)) : 0;
  const baseLabel = revs[baseIdx] ? revs[baseIdx].label : '';
  const blFin: string | null = revs[baseIdx] ? (() => { const o = T.trendObjects(revs)[0]; const r = revs[baseIdx]; const a = o && r.byId.get(o.actId); return a ? T.trendTable([r], [o])[0].points[0].date : null; })() : null;
  const contractIso: string | null = rec.contract && T.validIso(rec.contract) ? rec.contract : blFin;
  const dayToIso = (d: number, s: string) => dayIso({ startDate: s }, Math.max(0, Math.round(d) - 1));
  const riskMap = useMemo<Record<string, ProbEntry>>(() => T.probTrend(Object.entries(risk).map(([label, x]) => ({ label, record: x.record, startDate: x.startDate })), (T.trendObjects(revs)[0] || {}).actId, dayToIso) as Record<string, ProbEntry>, [risk, revs]); // eslint-disable-line react-hooks/exhaustive-deps
  const refForSig = bref;
  const now = { baseline: refForSig, contractIso, labels: revs.map(r => r.label) };
  const live = useMemo<StoredTrend | null>(() => (revs.length ? T.buildStored(revs, { baselineRef: refForSig, baseIdx, contractIso, risk: riskMap }) : null), [revs, baseIdx, contractIso, riskMap]); // eslint-disable-line react-hooks/exhaustive-deps
  const stored = rec.stored || null, stale = !!stored && T.isStale(stored, now);
  const shown = stored || live;
  const series = useMemo<SeriesPoint[]>(() => (revs.length ? T.seriesTable(revs, { baseIdx, contractIso: contractIso as never }) : []), [revs, baseIdx, contractIso]);
  const curObj = (shown && shown.table.find(g => g.object.code === obj)) || (shown && shown.table[0]) || null;
  const vrows: VarianceRow[] = (shown && curObj && shown.variance.find(g => g.object.code === curObj.object.code)?.rows) || [];
  const [fmt, setFmt] = useState('md');
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());

  const setContract = (iso: string) => api.setExt('F62', { ...rec, contract: iso || null }, t('ws.trd.contract_label'));
  const recreate = () => run(async () => {
    if (!revs.length) throw new Error(t('ws.trd.no_versions'));
    const s: StoredTrend = T.buildStored(revs, { baselineRef: refForSig, baseIdx, contractIso, risk: riskMap });
    api.setExt('F62', { ...(api.ext('F62') || {}), stored: s }, t('ws.trd.recreate'));
    setDlg(false); setOk(t('ws.trd.recreated', { versions: revs.length, trend: s.trendRows, variance: s.varianceRows }));
  });
  const report = () => run(async () => {
    const r = T.runReport(tpl, { revs, stored: shown, series, versions: (range || null) as never, format: fmt });
    if (fmt === 'md') downloadText(api, tpl + '.md', r.md, 'text/markdown');
    else { const b = RF.build(r.rep, fmt, tpl); if (b.html) printHtml(b.html); else if (b.bytes) downloadBytes(api, b.name, b.bytes, b.mime); else downloadText(api, b.name, b.text || '', b.mime); }
    setOk(t('ws.trd.report_done', { name: r.name, n: r.versions }));
  });
  const csv = () => {
    if (!shown) return;
    downloadText(api, 'trend.csv', T.rowsToCsv([['Version', 'ObjCode', 'SpentObjType', 'SpentObjCode', 'StructCode', 'Directive', 'Date', 'ProbTerm', 'Method'], ...shown.table.flatMap(g => g.points.map(p => [p.version, p.objCode, p.spentObjType, p.spentObjCode, p.structCode, p.directive, p.date, p.probTerm || '', p.method]))]));
  };

  // ---- charts
  const W = 640, Hh = 200, L = 40, B = 24;
  const slipMax = Math.max(2, ...vrows.map(r => Math.abs(r.dBase || 0)));
  const bw = vrows.length ? (W - L - 10) / vrows.length : 30;
  const sy = (v: number) => (Hh - B) / 2 + (-v / slipMax) * ((Hh - B) / 2 - 14);
  const seriesDefs = T.SERIES_DEFS as Array<{ key: string; label: string; def: string }>;
  const sVals = seriesDefs.flatMap(d => series.map(s => s[d.key])).filter((v): v is number => typeof v === 'number');
  const lo = sVals.length ? Math.min(0.9, ...sVals) : 0.9, hi = sVals.length ? Math.max(1.05, ...sVals) : 1.05;
  const sx = (i: number) => L + (series.length > 1 ? (i / (series.length - 1)) * (W - L - 20) : (W - L) / 2);
  const sy2 = (v: number) => 10 + (1 - (v - lo) / (hi - lo || 1)) * (Hh - B - 18);

  return (
    <div className="c4" data-testid="f62">
      <div className="c4-head">
        <span className="c4-title">{t('ws.trd.title')}</span>
        <span className="c4-sub">{t('ws.trd.sub', { n: revs.length })}</span>
        <Chip kind={bref && bst.missing ? 'bad' : bref ? 'good' : 'warn'} testid="f62-base">{t('ws.trd.baseline')}: {bref ? (bst.ok ? bst.project.code + ' ' + bst.cutoff.label : t('ws.ver.missing')) : baseLabel ? baseLabel + ' (' + t('ws.eva.first_version') + ')' : '—'}</Chip>
        <span className="c4-grow" />
        <label className="c4-sub" htmlFor="f62-contract">{t('ws.trd.contract')}</label>
        <input id="f62-contract" type="date" value={contractIso || ''} onChange={e => setContract(e.target.value)} data-testid="f62-contract" style={{ font: 'inherit', padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 5 }} />
        <Btn kind="primary" onClick={() => setDlg(true)} data-testid="f62-recreate">{t('ws.trd.recreate')}</Btn>
        <Btn onClick={csv} disabled={!shown} data-testid="f62-csv">{t('ws.trd.csv')}</Btn>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={['trend', 'variance', 'finish', 'series', 'prob', 'reports'].map(k => ({ v: k, label: t('ws.trd.tab_' + k) }))} />
      <div className="c4-body">
        {err ? <div className="c8-banner bad" role="alert" data-testid="f62-error"><span>{err}</span></div> : null}
        {ok ? <div className="c8-banner good" data-testid="f62-ok"><span>{ok}</span><span className="c4-grow" /><Btn onClick={() => setOk('')}>{t('ws.ver.dismiss')}</Btn></div> : null}
        {skipped.length ? <div className="c4-note">{t('ws.trd.skipped', { list: skipped.join(', ') })}</div> : null}
        {stale ? <div className="c8-banner" data-testid="f62-stale"><span>{t('ws.trd.stale', { n: revs.length })}</span><span className="c4-grow" /><Btn onClick={() => setDlg(true)}>{t('ws.trd.recreate')}</Btn></div> : null}
        {dlg ? (
          <Sec title={t('ws.trd.recreate')} kind="warn" testid="f62-dialog">
            <div className="c4-note">{t('ws.trd.recreate_note', { n: revs.length, contract: dmy(contractIso), base: baseLabel })}</div>
            <div className="c8-bar" style={{ marginTop: 6 }}><Btn kind="primary" onClick={recreate} data-testid="f62-do-recreate">{t('ws.trd.recreate')}</Btn><Btn onClick={() => setDlg(false)}>{t('ws.ver.cancel')}</Btn></div>
          </Sec>
        ) : null}
        {!active ? <Sec><div className="c4-note" data-testid="f62-none">{t('ws.trd.no_versions')}</div></Sec> : null}
        {!stored && shown && active ? <div className="c4-note" data-testid="f62-live">{t('ws.trd.live')}</div> : null}

        {shown && tab === 'trend' ? (
          <div className="c8-scroll" style={{ flex: 1, minHeight: 160 }}>
            <table className="c4-tbl" data-testid="f62-table">
              <thead><tr><th>{t('ws.trd.version')}</th><th>ObjCode</th><th>SpentObj</th><th>StrCode</th><th>Directive</th><th>{t('ws.trd.date')}</th><th>ProbTerm</th><th>Method</th></tr></thead>
              <tbody>
                {shown.table.flatMap(g => {
                  const off = collapsed.has(g.object.code);
                  const toggle = () => setCollapsed(s => { const n = new Set(s); if (off) n.delete(g.object.code); else n.add(g.object.code); return n; });
                  return [<tr key={'g' + g.object.code} className="c8-click" onClick={toggle} data-testid={'f62-group-' + g.object.code} tabIndex={0} onKeyDown={keyActivate(toggle)}><td colSpan={8}><b>{off ? '▸' : '▾'} {g.object.code} {g.object.title}</b> <span className="c4-muted">{g.points.length} {t('ws.trd.points')}</span></td></tr>,
                    ...(off ? [] : g.points.map(p => <tr key={g.object.code + p.i} data-testid={'f62-point-' + g.object.code + '-' + p.i}><td><b>{p.version}</b></td><td className="c4-mono">{p.objCode}</td><td className="c4-muted">{p.spentObjType} / {p.spentObjCode}</td><td className="c4-mono">{p.structCode}</td><td>{p.directive}</td><td className="c8-nw"><b>{dmy(p.date)}</b></td><td className="c8-nw">{p.probTerm ? dmy(p.probTerm) : '—'}</td><td className="c4-muted">{p.method}</td></tr>))];
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {shown && tab === 'variance' ? (
          <>
            <div className="c8-bar"><label className="c4-sub" htmlFor="f62-obj">{t('ws.trd.object')}</label>
              <select id="f62-obj" value={curObj ? curObj.object.code : ''} onChange={e => setObj(e.target.value)} data-testid="f62-obj">{shown.table.map(g => <option key={g.object.code} value={g.object.code}>{g.object.code} {g.object.title}</option>)}</select></div>
            <div className="c8-scroll" style={{ minHeight: 120, flexShrink: 0 }}>
              <table className="c4-tbl" data-testid="f62-variance">
                <thead><tr><th>{t('ws.trd.version')}</th><th>{t('ws.trd.finish')}</th><th className="n">{'Δ'} {t('ws.trd.previous')}</th><th className="n">{'Δ'} {t('ws.trd.baseline')}</th><th className="n">{'Δ'} {t('ws.trd.contract_date')} {dmy(contractIso)}</th></tr></thead>
                <tbody>{vrows.map((r, i) => <tr key={i} data-testid={'f62-var-' + i}><td><b>{r.version}</b></td><td className="c8-nw">{dmy(r.date)}</td><td className="n c4-mono">{wd(r.dPrev)}</td><td className="n c4-mono">{wd(r.dBase)}</td><td className="n c4-mono">{wd(r.dContract)}</td></tr>)}</tbody>
              </table>
            </div>
          </>
        ) : null}

        {shown && tab === 'finish' ? (
          <Sec title={t('ws.trd.finish_trend', { name: curObj ? curObj.object.code + ' ' + curObj.object.title : '' })} testid="f62-finish">
            <svg className="c8-svg" viewBox={`0 0 ${W} ${Hh}`} style={{ width: '100%', maxWidth: 900, height: 'auto' }} role="img" aria-label={t('ws.trd.tab_finish')}>
              <line x1={L} x2={W - 6} y1={sy(0)} y2={sy(0)} stroke="#C9BFA6" />
              {vrows.map((r, i) => { const v = r.dBase || 0, x = L + i * bw + bw * 0.2, h = Math.abs(sy(v) - sy(0)); return (
                <g key={i} data-testid={'f62-bar-' + i}><rect x={x} y={v >= 0 ? sy(v) : sy(0)} width={bw * 0.6} height={Math.max(1, h)} fill={i === vrows.length - 1 && v > 0 ? '#C2410C' : '#171717'} /><text x={x + bw * 0.3} y={(v >= 0 ? sy(v) - 3 : sy(v) + 11)} textAnchor="middle">{v > 0 ? '+' + v : v}</text><text x={x + bw * 0.3} y={Hh - 8} textAnchor="middle">{String(r.version).replace('Update ', 'U')}</text></g>); })}
            </svg>
            <div className="c4-note">{t('ws.trd.finish_note', { base: baseLabel })}</div>
          </Sec>
        ) : null}

        {tab === 'series' ? (
          <Sec title={t('ws.trd.series')} testid="f62-series">
            <svg className="c8-svg" viewBox={`0 0 ${W} ${Hh}`} style={{ width: '100%', maxWidth: 900, height: 'auto' }} role="img" aria-label={t('ws.trd.series')}>
              {[lo, 1, hi].map((v, i) => <g key={i}><line x1={L} x2={W - 6} y1={sy2(v)} y2={sy2(v)} stroke={v === 1 ? '#C9BFA6' : '#EDE5D2'} /><text x={L - 4} y={sy2(v) + 3} textAnchor="end">{v.toFixed(2)}</text></g>)}
              {seriesDefs.map(d => { const pts = series.map((s, i) => (typeof s[d.key] === 'number' ? sx(i) + ',' + sy2(s[d.key] as number) : null)).filter(Boolean); return pts.length > 1 ? <polyline key={d.key} points={pts.join(' ')} fill="none" stroke={COLORS[d.key]} strokeWidth="2" strokeDasharray={d.key === 'spitPmr' ? '5 3' : undefined} data-testid={'f62-line-' + d.key} /> : null; })}
              {series.map((s, i) => <text key={i} x={sx(i)} y={Hh - 8} textAnchor="middle">{String(s.label).replace('Update ', 'U')}</text>)}
            </svg>
            <div className="c8-legend">{seriesDefs.map(d => <span key={d.key} title={d.def} data-testid={'f62-legend-' + d.key}><i style={{ background: COLORS[d.key] }} />{d.label}</span>)}</div>
            <div className="c4-note" data-testid="f62-defs">{t('ws.trd.spit_defs', { a: T.SPIT_TREND, b: T.SPIT_PMR })}</div>
            <table className="c4-tbl" data-testid="f62-series-table" style={{ marginTop: 8 }}>
              <thead><tr><th>{t('ws.trd.version')}</th>{seriesDefs.map(d => <th key={d.key} className="n">{d.label}</th>)}</tr></thead>
              <tbody>{series.map(s => <tr key={s.i} data-testid={'f62-srow-' + s.i}><td><b>{s.label}</b></td>{seriesDefs.map(d => <td key={d.key} className="n c4-mono">{f3(s[d.key])}</td>)}</tr>)}</tbody>
            </table>
          </Sec>
        ) : null}

        {tab === 'prob' ? (
          <Sec title={t('ws.trd.prob')} testid="f62-prob">
            {Object.keys(riskMap).length ? (
              <table className="c4-tbl"><thead><tr><th>{t('ws.trd.version')}</th><th>P80</th><th className="n">{t('ws.trd.p_meet')}</th><th className="n">{t('ws.trd.iterations')}</th></tr></thead>
                <tbody>{Object.entries(riskMap).map(([label, x]) => <tr key={label} data-testid={'f62-prob-' + label}><td><b>{label}</b></td><td>{dmy(x.p80)}</td><td className="n c4-mono">{x.probTarget == null ? '—' : Math.round(x.probTarget * 100) + ' %'}</td><td className="n c4-mono">{(x.iterations || 0).toLocaleString('en-GB')}</td></tr>)}</tbody></table>
            ) : <div className="c4-note" data-testid="f62-prob-none">{t('ws.trd.prob_none')}</div>}
          </Sec>
        ) : null}

        {tab === 'reports' ? (
          <Sec title={t('ws.trd.templates')} testid="f62-reports">
            <div className="c8-bar">
              <select value={tpl} onChange={e => setTpl(e.target.value)} aria-label={t('ws.trd.templates')} data-testid="f62-tpl">{(T.TEMPLATES as Array<{ id: string; name: string; outputs: string[] }>).map(x => <option key={x.id} value={x.id}>{x.name} ({x.outputs.join(' / ')})</option>)}</select>
              <input value={range} onChange={e => setRange(e.target.value)} placeholder={'1..' + revs.length} aria-label={t('ws.trd.versions')} style={{ width: 90, font: 'inherit', padding: '3px 6px', border: '1px solid var(--line-2)', borderRadius: 5 }} data-testid="f62-range" />
              <select value={fmt} onChange={e => setFmt(e.target.value)} aria-label={t('ws.trd.format')} data-testid="f62-fmt">{(T.OUTPUT_IDS as string[]).map(k => <option key={k} value={k}>{(RF.formatOf(k) || { label: k }).label}</option>)}</select>
              <Btn kind="primary" onClick={report} disabled={!shown} data-testid="f62-run">{t('ws.trd.run')}</Btn>
            </div>
            <pre className="c4-stamp" data-testid="f62-call" style={{ marginTop: 8 }}>{'report.run("' + tpl + '", { versions: "' + (range || '1..' + revs.length) + '"' + (fmt === 'md' ? '' : ', format: "' + fmt + '"') + ' })'}</pre>
            <div className="c4-note">{t('ws.trd.report_note')}</div>
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
