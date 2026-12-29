import React, { useEffect, useMemo, useState } from 'react';
import type { ChangeEvent, FocusEvent, ReactElement } from 'react';
import './forensics.css';
import { useRevisions, useOtherProject } from './useRevisions.ts';
import { defaultPair } from '../../../analysis/forensics/revisions.ts';
import { baselineOf } from '../../../workspace/logic/versions.js';
import { CATS, CAT_LABEL, CHIPS, FIELDS, MIP_DIFF, chipOf, defaultFieldSettings, diffRevisions, registerRows, registerHtml, changeListMd, changeListCsv } from '../../../analysis/forensics/diff.ts';
import { printHtml } from '../../../analysis/forensics/print.ts';
import { milestoneGrid, finishMovements, snapshotMatrix, SNAP_FIELDS, gridRows, movementRows, matrixRows, historyMd } from '../../../analysis/forensics/history.ts';
import { prep, dataDateIso, dmy, dm, dmyShort, sgn, revisionFromRead } from '../../../analysis/forensics/rev.ts';
import { COMPARE, HISTORY, MOVEMENTS } from '../../../analysis/forensics/demo.ts';
import { writeXlsx, download, rowsCsv } from '../../../analysis/forensics/xlsx.ts';
import { getLocale, tr } from '../../../i18n/index.js';
import { diffReport } from '../../../analysis/forensics/diffReport.ts';
import { DiffReportPanel } from './DiffReportPanel.tsx';
import { Field, FilterChips, Select, StatusPill, Table, Th } from '../../../design/ui';
import { appStore } from '../../../projects/appStore.ts';

export type ForensicsUnit = 'd' | 'h:mm' | 'h:mm:ss';
export const UNITS: readonly ForensicsUnit[] = ['d', 'h:mm', 'h:mm:ss'];

export function UnitSeg({ unit, set }: { unit: string; set: (u: ForensicsUnit) => void }): ReactElement {
  return <div className="seg">{UNITS.map(u => <button key={u} type="button" className={'pill' + (u === unit ? ' on' : '')} onClick={() => set(u)}>{u}</button>)}</div>;
}
// The time-unit seg sets the clock resolution of date-times (d = date only, h:mm, h:mm:ss); durations stay in d.
export const inUnit = (v: unknown, unit: string): unknown => {
  const m = /^(.*\d{2}\/\d{2}\/\d{4}) (\d{2}:\d{2})$/.exec(String(v));
  return !m ? v : unit === 'd' ? m[1] : unit === 'h:mm:ss' ? m[1] + ' ' + m[2] + ':00' : v;
};
// Closes a page menu when focus leaves it, by keyboard or by a click elsewhere.
const closeOutside = (e: FocusEvent<HTMLDetailsElement>): void => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.open = false; };
const Mip = ({ m }: { m: string }): ReactElement => <span className="tag sm ink">{m}</span>;
export const showInGantt = (ctx: Record<string, any>, ids: string[], label?: string): void => {
  if (ctx.showInGantt) ctx.showInGantt(ids, label);
  else { ctx.go('gantt'); ctx.toast(tr('forensics.gantt_changed_activities', { length: ids.length, v1: ids.slice(0, 6).join(', '), v2: ids.length > 6 ? ' …' : '' })); }
};

function Pick({ lbl, rev, revs, value, onChange }: { lbl: string; rev: { label: string; dd?: string; ddIso?: string }; revs: Array<{ label: string; dd?: string; ddIso?: string }> | null; value: number; onChange: (idx: number) => void }): ReactElement {
  return (
    <Field label={lbl}>
      <Select aria-label={lbl} disabled={!revs} value={revs ? value : 0} onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(Number(e.target.value))}>
        {(revs || [rev]).map((r, i) => <option key={i} value={i}>{r.label} · {r.ddIso ? dmy(r.ddIso) : r.dd}</option>)}
      </Select>
    </Field>
  );
}

function Fields({ settings, set, close }: { settings: Record<string, { shown: boolean; compared: boolean }>; set: (s: Record<string, { shown: boolean; compared: boolean }>) => void; close: () => void }): ReactElement {
  return (
    <div className="panel fx-pop" style={{ right: 110, top: 38, width: 300, padding: '8px 12px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 56px 64px', gap: 4, alignItems: 'center', fontSize: 11.5 }}>
        <span className="lbl">{tr('forensics.field')}</span><span className="lbl">{tr('forensics.shown')}</span><span className="lbl">{tr('forensics.compared')}</span>
        {(FIELDS as Array<{ key: string; label: string; cat: string }>).map(f => (
          <React.Fragment key={f.key}>
            <span>{f.label} <span className="mut">· {(CAT_LABEL as Record<string, string>)[f.cat]}</span></span>
            <input type="checkbox" checked={settings[f.key].shown} onChange={e => set({ ...settings, [f.key]: { ...settings[f.key], shown: e.target.checked } })} />
            <input type="checkbox" checked={settings[f.key].compared} onChange={e => set({ ...settings, [f.key]: { ...settings[f.key], compared: e.target.checked } })} />
          </React.Fragment>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 6 }}><button className="btn sm" type="button" onClick={close}>{tr('forensics.done')}</button></div>
    </div>
  );
}

const pairKey = (A: { cid?: string | number | null }, B: { cid?: string | number | null }, settings: Record<string, unknown>): string => A.cid + '>' + B.cid + ':' + JSON.stringify(settings);

export default function Compare({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const bag = ctx.an.forensics || {};
  const [unit, setUnit] = useState<string>(bag.unit || 'h:mm');
  const [cat, setCat] = useState('all');
  const [wbs, setWbs] = useState('');
  const [fields, setFields] = useState(false);
  const [settings, setSettings] = useState<Record<string, { shown: boolean; compared: boolean }>>(() => bag.fieldSettings || defaultFieldSettings());
  const [msMode, setMsMode] = useState<'prev' | 'first' | 'snap'>('prev');
  const [msVs, setMsVs] = useState<number | null>(null); // FC04: any revision as the comparison for the milestone grid delta (null = follow the mode)
  const [top, setTop] = useState(6);
  const [snapField, setSnapField] = useState('critical');
  const [snapChanged, setSnapChanged] = useState(false);
  const [pid, setPid] = useState<number | null>(null); // null = the open project; another id = its saved versions, read-only
  const [chip, setChip] = useState('all'); // US-FC01 change-type chip: all | added | deleted | duration | logic | constraint | resource
  const [files, setFiles] = useState<Array<Record<string, any>> | null>(null); // two schedule files read directly: [baseRev, compareRev], replaces the saved versions
  const [fileErr, setFileErr] = useState('');
  const [report, setReport] = useState<Record<string, any> | null>(null);
  const own = useRevisions(ctx), other = useOtherProject(ctx, pid);
  const foreign = pid != null && pid !== other.open;
  const raw: any = files || (foreign ? other.revs : own.revs), loading = files ? false : foreign ? other.loading || !other.revs : own.loading;
  const [revs, unreadable] = useMemo<[Array<Record<string, any>>, string[]]>(() => {
    const bad: string[] = [...((raw && raw.unreadable) || [])];
    const ok = (raw || []).map((r: any) => { try { const p = prep(r); return { ...p, ddIso: dataDateIso(p) }; } catch { bad.push(r.label); return null; } }).filter(Boolean);
    return [ok, bad];
  }, [raw]);
  const [sel, setSel] = useState<[number, number] | null>(null); // [baseIdx, cmpIdx] applied by the Compare button
  const [draft, setDraft] = useState<[number, number] | null>(null);
  const [stored, setStored] = useState<{ key: string; diff: Record<string, any> } | null>(null); // { key, diff } from store.compareVersions for two saved versions
  const n = revs.length;
  const pair: [number, number] = sel || (defaultPair(revs as any, baselineOf(ctx.project)) as [number, number]);
  const dr: [number, number] = draft || pair;
  useEffect(() => { setReport(null); }, [pair[0], pair[1], settings, files, pid, ctx.isDemo]); // eslint-disable-line react-hooks/exhaustive-deps
  // a saved version has a cutoff id and is not the working state standing in for the open version
  const saved = (r: Record<string, any> | undefined): boolean => !!(r && r.cid != null && r.project !== ctx.project);
  const runCompare = async (): Promise<void> => {
    if (!draft) return;
    const A = revs[draft[0]], B = revs[draft[1]];
    if (saved(A) && saved(B)) {
      const r = await (appStore(ctx.E) as any).compareVersions(A.cid, B.cid, settings);
      if (r && r.diff) setStored({ key: pairKey(A, B, settings), diff: r.diff });
    }
    setSel(draft); setDraft(null);
  };
  const pickProject = (v: string): void => { setPid(v === '' ? null : Number(v)); setSel(null); setDraft(null); };
  const swap = (): void => { setSel([dr[1], dr[0]]); setDraft(null); };
  const setU = (u: ForensicsUnit): void => { setUnit(u); ctx.setAn('forensics', { unit: u }); };
  const setS = (s: Record<string, { shown: boolean; compared: boolean }>): void => { setSettings(s); ctx.setAn('forensics', { fieldSettings: s }); };

  const real = useMemo<Record<string, any> | null>(() => {
    if (ctx.isDemo || n < 1) return null;
    const A = revs[pair[0]], B = revs[pair[1]];
    const d = stored && stored.key === pairKey(A, B, settings) ? stored.diff : diffRevisions(A, B, settings);
    const hist = milestoneGrid(revs as any, null, msVs != null && msVs < n ? msVs : msMode === 'first' ? 0 : Math.max(0, n - 2));
    return { A, B, d, hist, mv: finishMovements(A as any, B as any, top), snap: msMode === 'snap' ? snapshotMatrix(revs as any, snapField as any, 0) : null };
  }, [ctx.isDemo, revs, pair[0], pair[1], settings, msMode, msVs, top, snapField, stored, n]); // eslint-disable-line react-hooks/exhaustive-deps

  const openReport = (): void => {
    const locale = getLocale() || undefined;
    try {
      if (!real || n < 2) { setReport(diffReport(n === 1 ? (revs[0] as any) : null, null, { locale })); return; }
      setReport(diffReport(real.A, real.B, { locale, settings, diff: real.d }));
    } catch (err) {
      setReport({ summary: { error: err instanceof Error ? err.message : String(err), identical: false, missing: null }, metrics: [], changes: {}, markdown: tr('diffreport.failed', { error: err instanceof Error ? err.message : String(err) }) });
    }
  };

  const demo = !!ctx.isDemo;
  const base = demo ? COMPARE.base : { label: real ? real.A.label : '—', dd: real ? (dmy(real.A.ddIso) ?? '—') : '—' };
  const cmp = demo ? COMPARE.compare : { label: real ? real.B.label : '—', dd: real ? (dmy(real.B.ddIso) ?? '—') : '—' };
  const all: Array<Record<string, any>> = demo ? (COMPARE.rows as unknown as Array<Record<string, any>>) : real ? real.d.changes : [];
  const counts: Record<string, number> = demo ? COMPARE.counts : real ? real.d.counts : {};
  const total: number = demo ? COMPARE.total : real ? real.d.total : 0;
  const red: number = demo ? COMPARE.redFlags : real ? real.d.redFlags : 0;
  const changed: string[] = demo ? COMPARE.changedIds : real ? real.d.changedIds : [];
  const wbsOf = (r: Record<string, any>): string => (real && r.acts && r.acts[0] && real.B.byId.get(r.acts[0]) ? real.B.byId.get(r.acts[0]).wbs || '' : '');
  const wbsList: string[] = real ? ([...new Set(real.B.project.activities.map((a: { wbs?: string }) => a.wbs).filter(Boolean))] as string[]) : [];
  const chipCounts: Record<string, number> = demo ? Object.fromEntries((CHIPS as Array<[string, string]>).map(([k]) => [k, all.filter(r => chipOf(r) === k).length])) : real ? real.d.chips : {};
  const rows = all.filter(r => (cat === 'all' || r.cat === cat) && (chip === 'all' || chipOf(r) === chip) && (!wbs || wbsOf(r) === wbs));
  const shownRows = rows.slice(0, 200);

  const exportXlsx = (fmt: 'xlsx' | 'csv' | 'md'): void => {
    const d = demo ? { mip: MIP_DIFF, base: base.label, compare: cmp.label, changes: all, total: all.length } : real!.d;
    const name = 'change-register-' + base.label.replace(/\s+/g, '') + '-' + cmp.label.replace(/\s+/g, '');
    if (fmt === 'csv') { download(name + '.csv', changeListCsv(d), 'text/csv'); return; }
    if (fmt === 'md') { download(name + '.md', changeListMd(d), 'text/markdown'); return; }
    download(name + '.xlsx',
      writeXlsx([{ name: 'Change register', rows: [['AACE 29R-03 ' + MIP_DIFF + ' · forensic diff · ' + base.label + ' → ' + cmp.label + (demo ? ' · demo data' : '')], ...registerRows(d)] }]),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  };

  // US-FC01 · Print / PDF of the whole change register (not only the filtered rows), labelled MIP 3.3
  const printRegister = (): void => {
    const d = demo ? { mip: MIP_DIFF, base: base.label, compare: cmp.label, changes: all, total: all.length, counts, redFlags: red } : real!.d;
    const html = registerHtml(d, { demo });
    if (!printHtml(html)) download('change-register-' + base.label.replace(/\s+/g, '') + '-' + cmp.label.replace(/\s+/g, '') + '.html', html, 'text/html');
  };
  // US-FC01 · load two schedule files (XER, P6 XML, Spider JSON, Excel) straight into the compare, without saving versions
  const loadFiles = async (list: FileList | null): Promise<void> => {
    setFileErr('');
    if (!list || list.length !== 2) { setFileErr(tr('forensics.files_pick_two')); return; }
    try {
      const { readSchedule } = await import('../../../io/readSchedule.js');
      const revs2: Array<Record<string, any>> = [];
      for (const f of Array.from(list).sort((a, b) => a.lastModified - b.lastModified)) revs2.push(prep(revisionFromRead(readSchedule(await f.arrayBuffer(), f.name), f.name, ctx.startDate)));
      setFiles(revs2); setSel(null); setDraft(null); setStored(null);
    } catch (e) { setFileErr(tr('forensics.files_read_failed', { msg: e instanceof Error ? e.message : String(e) })); }
  };

  // CSV per table and one Markdown report (grid + movements + matrix for the chosen field); real versions only
  const exportHist = (what: 'grid' | 'snap' | 'mv' | 'md'): void => {
    if (!real) return;
    const tag = real.A.label.replace(/\s+/g, '') + '-' + real.B.label.replace(/\s+/g, '');
    if (what === 'grid') { download('milestone-history.csv', rowsCsv(gridRows(real.hist)), 'text/csv'); return; }
    if (what === 'snap') { download('snapshot-' + snapField + '.csv', rowsCsv(matrixRows(real.snap)), 'text/csv'); return; }
    if (what === 'mv') { download('finish-movements-' + tag + '.csv', rowsCsv(movementRows(real.mv)), 'text/csv'); return; }
    download('milestone-history-' + tag + '.md', historyMd({ grid: real.hist, movements: real.mv, matrix: real.snap || snapshotMatrix(revs as any, snapField as any, 0), from: real.A.label, to: real.B.label }), 'text/markdown');
  };

  if (!demo && loading) return <div className="fx fx-b1"><div className="panel" style={{ padding: 14 }}><span className="cap">{tr('forensics.loading_revisions')}</span></div></div>;

  return (
    <div className="fx fx-b1 fx-page" data-testid="fx-compare">
      {!demo && unreadable.length ? <div className="fx-band" data-testid="fx-unreadable">{tr('forensics.unreadable_versions', { n: unreadable.length, labels: unreadable.join(', ') })}</div> : null}
      <div className="ph"><span className="lbl">{tr('forensics.change_register')}</span><Mip m={MIP_DIFF} /><span className="cap">{tr('forensics.changes_only_changes_shown', { label: base.label, label_: cmp.label, total })}</span>
        {real ? <span className="cap" data-testid="fx-compare-stats" title={tr('forensics.stats_title')}>{tr('forensics.stats_changed', { pct: (real.d.pctChanged * 100).toFixed(1) + '%', n: real.d.matched })} · {tr('forensics.stats_dur_shift', { v: sgn(real.d.durShiftWd) })}</span> : null}<div style={{ flexGrow: 1 }} />
        <UnitSeg unit={unit} set={setU} />
        <button className="btn sm cream-on" type="button" disabled={!changed.length || foreign || !!files} onClick={() => showInGantt(ctx, changed, base.label + ' → ' + cmp.label)} data-testid="fx-show-gantt">{tr('forensics.show_in_gantt_activities', { length: changed.length })}</button>
        <button className="btn ghost sm" type="button" onClick={() => setFields(!fields)}>{tr('forensics.fields_shown_compared')}</button>
        <details className="fx-menu" data-testid="fx-compare-export" onBlur={closeOutside} onKeyDown={e => { if (e.key === 'Escape') e.currentTarget.open = false; }}>
          <summary className="btn ghost sm">{tr('forensics.export')} ▾</summary>
          <div className="panel fx-pop" onClick={e => { const p = e.currentTarget.parentElement as HTMLDetailsElement | null; if (p) p.open = false; }}>
            <button className="btn ghost sm" type="button" onClick={() => exportXlsx('xlsx')}>{tr('forensics.export_xlsx')}</button>
            <button className="btn ghost sm" type="button" title={tr('forensics.export_csv_title')} onClick={() => exportXlsx('csv')} data-testid="fx-compare-csv">{tr('shell.ext_csv')}</button>
            <button className="btn ghost sm" type="button" title={tr('forensics.export_md_title')} onClick={() => exportXlsx('md')} data-testid="fx-compare-md">{tr('shell.ext_md')}</button>
            <button className="btn ghost sm" type="button" title={tr('forensics.print_pdf_title')} onClick={printRegister} data-testid="fx-compare-print">{tr('forensics.print_pdf')}</button>
          </div>
        </details>
        <button className="btn ghost sm" type="button" disabled={demo} onClick={openReport} data-testid="fx-diff-report">{tr('diffreport.report')}</button>
        <button className="btn ink sm" type="button" disabled={demo || !draft} onClick={runCompare} data-testid="fx-compare-run">{tr('forensics.compare')}</button>
      </div>
      {report ? <DiffReportPanel report={report} onClose={() => setReport(null)} fileName={'difference-' + base.label + '-' + cmp.label + '.md'} /> : null}
      {fields ? <Fields settings={settings} set={setS} close={() => setFields(false)} /> : null}
      <div className="fx-split">
        <aside className="fx-rail" aria-label={tr('forensics.revisions_2')} data-testid="fx-compare-rail">
          <div className="fx-rail-sec">
            {!demo && other.projects.length > 1 ? <Select aria-label={tr('forensics.project')} value={foreign ? pid ?? '' : ''} onChange={(e: ChangeEvent<HTMLSelectElement>) => pickProject(e.target.value)} data-testid="fx-compare-project">
              {other.projects.map((p: { id: number; code?: string; name: string }) => <option key={p.id} value={p.id === other.open ? '' : p.id}>{(p.code ? p.code + ' · ' : '') + p.name}{p.id === other.open ? ' · ' + tr('forensics.open') : ''}</option>)}
            </Select> : null}
            <div className="fx-rail-h"><span className="lbl">{tr('forensics.revisions_2')}</span>
              <button className="btn ghost sm" type="button" disabled={demo || n < 2} title={tr('forensics.swap_title')} onClick={swap} data-testid="fx-compare-swap">⇄ {tr('forensics.swap')}</button></div>
            <Pick lbl={tr('forensics.base')} rev={base} revs={demo || !n ? null : (revs as any)} value={dr[0]} onChange={i => setDraft([i, dr[1]])} />
            <Pick lbl={tr('forensics.compare')} rev={cmp} revs={demo || !n ? null : (revs as any)} value={dr[1]} onChange={i => setDraft([dr[0], i])} />
          </div>
          <div className="fx-rail-sec">
            <span className="lbl">{tr('forensics.change_type')}</span>
            <div className="fx-cats">
              <button type="button" className={'cat' + (cat === 'all' ? ' on' : '')} onClick={() => setCat('all')}>{tr('forensics.all_changes')}<b>{total}</b></button>
              {(CATS as Array<[string, string]>).map(([k, l]) => (
                <button type="button" key={k} className={'cat' + (cat === k ? ' on' : '')} onClick={() => setCat(k)}>{l}{k === 'general' && red ? <span className="tag sm bad">{tr('forensics.red_flag', { red, v1: red > 1 ? 's' : '' })}</span> : null}<b>{counts[k] || 0}</b></button>
              ))}
            </div>
          </div>
          <div className="fx-rail-sec">
            <Select aria-label={tr('forensics.wbs_all')} value={wbs} onChange={(e: ChangeEvent<HTMLSelectElement>) => setWbs(e.target.value)} disabled={demo}>
              <option value="">{tr('forensics.wbs_all')}</option>{wbsList.map(w => <option key={w} value={w}>{w}</option>)}
            </Select>
            {!demo ? <div className="fx-rail-sec-in" data-testid="fx-compare-files">
              <span className="cap">{tr('forensics.load_two_files')}</span>
              <input type="file" multiple accept=".xer,.xml,.p6xml,.json,.xlsx,.xlsm" aria-label={tr('forensics.load_two_files')} onChange={e => { loadFiles(e.target.files); e.target.value = ''; }} data-testid="fx-compare-files-input" />
              {files ? <button className="btn ghost sm" type="button" onClick={() => { setFiles(null); setSel(null); setDraft(null); setStored(null); setFileErr(''); }}>{tr('forensics.clear_files')}</button> : null}
              {fileErr ? <span className="cap fx-err" data-testid="fx-compare-files-err">{fileErr}</span> : null}
            </div> : null}
          </div>
        </aside>
        <div className="fx-main">
          <div className="t-reg">
            <div className="fx-chips"><FilterChips label={tr('forensics.change_type')} testid="fx-compare-chips" selected={[chip]} onToggle={setChip}
              items={[{ value: 'all', label: tr('forensics.chip_all') }, ...(CHIPS as Array<[string, string]>).map(([k]) => ({ value: k, label: tr('forensics.chip_' + k), count: chipCounts[k] || 0, testid: 'fx-chip-' + k }))]} /></div>
            <Table label={tr('forensics.change_register')}>
              <colgroup>{([96, 96, 124, null, 128, 124, 136, 180] as Array<number | null>).map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>
              <thead><tr><Th>{tr('forensics.flag')}</Th><Th>{tr('forensics.type')}</Th><Th>ID</Th><Th>{tr('forensics.activity_item')}</Th><Th>{tr('forensics.field')}</Th><Th>{base.label}</Th><Th>{cmp.label}</Th><Th>{tr('forensics.note')}</Th></tr></thead>
              <tbody>
                {shownRows.map((r, i) => {
                  const redRow = r.flag === 'red', ren = r.flag === 'renumbered', strong = redRow || ren || r.bold ? 'fx-b' : undefined;
                  return (
                    <tr key={i} className={redRow ? 'fx-red' : ren ? 'fx-ren' : undefined}>
                      <td>{redRow ? <StatusPill tone="bad">{tr('forensics.red_flag_2')}</StatusPill> : ren ? <StatusPill tone="warn">{tr('forensics.renumbered')}</StatusPill> : null}</td>
                      <td title={(CAT_LABEL as Record<string, string>)[r.cat]}>{(CAT_LABEL as Record<string, string>)[r.cat]}</td>
                      <td className={r.id === '—' ? 'mut' : undefined} title={r.id}>{r.id}</td>
                      <td className={strong} title={r.item}>{r.item}</td>
                      <td title={r.field}>{r.field}</td>
                      <td title={String(r.a)}>{String(inUnit(r.a, unit) ?? '')}</td>
                      <td className={[redRow || r.dir > 0 ? 'up' : r.dir < 0 ? 'dn' : '', redRow || r.bold ? 'fx-b' : ''].join(' ').trim() || undefined} title={String(r.b)}>{String(inUnit(r.b, unit) ?? '')}</td>
                      <td className={ren ? 'fx-note warn' : redRow || r.dir > 0 ? 'fx-note up' : 'fx-note'} title={r.note}>{r.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            {!shownRows.length ? <div className="foot">{n < 2 && !demo ? tr('forensics.save_a_second_version_of_this_project') : !total ? tr('forensics.no_differences') : tr('forensics.no_changes_in_this_filter')}</div> : null}
            <div className="foot"><span>{tr('forensics.showing_of', { length: shownRows.length, total })}</span><span>·</span><span>{tr('forensics.gantt_filters_to_the_changed_activities', { length: changed.length })}</span><div style={{ flexGrow: 1 }} /><span>{tr('forensics.activities_matched_on_code_links_on', { MIP_DIFF })}</span></div>
          </div>
          <div className="fx-low">
            <History ctx={ctx} real={real} mode={msMode} setMode={m => { setMsMode(m); setMsVs(null); }} vs={msVs} setVs={setMsVs} field={snapField} setField={setSnapField} changedOnly={snapChanged} setChangedOnly={setSnapChanged} onExport={exportHist} />
            <div className="panel fx-col">
              <div className="ph"><span className="lbl">{tr('forensics.largest_finish_movements')}</span><Mip m={MIP_DIFF} /><div style={{ flexGrow: 1 }} />
                <Select aria-label={tr('forensics.top', { k: top })} value={top} onChange={(e: ChangeEvent<HTMLSelectElement>) => setTop(Number(e.target.value))} disabled={demo}>{[6, 10, 20].map(k => <option key={k} value={k}>{tr('forensics.top', { k })}</option>)}</Select>
                <button className="btn ghost sm" type="button" disabled={!real} title={tr('forensics.export_csv_title')} onClick={() => exportHist('mv')} data-testid="fx-mv-csv">{tr('shell.ext_csv')}</button>
              </div>
              <div className="r h" style={{ gridTemplateColumns: MV }}><span>ID</span><span>{tr('forensics.activity')}</span><span>{tr('forensics.was')}</span><span>{tr('forensics.now')}</span><span>{tr('forensics.finish')}</span><span style={{ textAlign: 'right' }}>Δ TF</span></div>
              <div className="fx-scroll">
                {(demo ? MOVEMENTS : real ? real.mv.map((m: Record<string, any>) => ({ id: m.id, name: m.name, was: dmyShort(m.wasIso), now: dmyShort(m.nowIso), dF: m.dF, dTF: m.dTF, wasId: m.was })) : []).map((m: Record<string, any>) => (
                  <div key={m.id} className="r" style={{ gridTemplateColumns: MV, fontWeight: m.bold ? 600 : undefined }}>
                    <span className="num">{m.id}</span><span>{m.name}{m.wasId ? <span className="tag sm warn" style={{ marginLeft: 4 }}>{tr('forensics.was_2', { wasId: m.wasId })}</span> : null}</span>
                    <span className="num">{m.was}</span><span className="num">{m.now}</span>
                    <span className={'num ' + (m.dF > 0 ? 'up' : 'dn')} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><i className="bar" style={{ width: Math.min(70, Math.abs(m.dF) * 5), background: m.dF > 0 ? 'var(--bad)' : 'var(--ok)' }} />{sgn(m.dF)}</span>
                    <span className={'num ' + (m.dTF > 0 ? 'dn' : m.dTF < 0 ? 'up' : 'mut')} style={{ textAlign: 'right' }}>{sgn(m.dTF)}</span>
                  </div>
                ))}
              </div>
              <div className="foot"><span>{tr('forensics.working_days', { label: base.label, label_: cmp.label })} · {tr('forensics.tf_negative_float_lost', { v0: demo ? tr('forensics.cladding_left_the_longest_path_in_rev') : '' })}</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
const MV = '96px minmax(0,1fr) 72px 72px 104px 52px';

interface HistoryProps {
  ctx: Record<string, any>;
  real: Record<string, any> | null;
  mode: 'prev' | 'first' | 'snap';
  setMode: (m: 'prev' | 'first' | 'snap') => void;
  vs: number | null;
  setVs: (v: number | null) => void;
  field: string;
  setField: (f: string) => void;
  changedOnly: boolean;
  setChangedOnly: (v: boolean) => void;
  onExport: (what: 'grid' | 'snap' | 'mv' | 'md') => void;
}

function History({ ctx, real, mode, setMode, vs, setVs, field, setField, changedOnly, setChangedOnly, onExport }: HistoryProps): ReactElement {
  const demo = !!ctx.isDemo;
  const cols: string[] = demo ? HISTORY.cols : real ? real.hist.cols.map((c: { label: string }) => c.label) : [];
  const GRID = `minmax(120px,1fr) repeat(${Math.max(1, cols.length)}, 46px) 44px`;
  const vsPrev = demo ? 'rev 06' : real && real.hist.cols.length > 1 ? real.hist.cols[real.hist.cols.length - 2].label : '—';
  const vsFirst = demo ? 'rev 01' : real ? real.hist.cols[0].label : '—';
  // change filter: keep activities whose mark differs between versions
  const snapRows: Array<Record<string, any>> = real && real.snap ? real.snap.rows.filter((r: { cells: string[] }) => !changedOnly || new Set(r.cells).size > 1) : [];
  const fieldLabel = tr('forensics.snap_' + field);
  // activity code → Gantt selection, only when the activity is in the latest version (the Gantt shows that one)
  const Code = ({ id, inLatest }: { id: string; inLatest: boolean }): ReactElement => inLatest
    ? <button type="button" className="linkbtn mono" title={tr('forensics.select_in_gantt_latest', { id })} onClick={() => showInGantt(ctx, [id], id)} data-testid="fx-hist-code">{id}</button>
    : <span className="mono mut" title={tr('forensics.not_in_latest_version')}>{id}</span>;
  const cellCls = (c: { actual?: boolean; moved?: boolean }): string => 'num cell' + (c.actual ? ' a' : c.moved ? ' mv' : '');
  return (
    <div className="panel fx-col">
      <div className="ph"><span className="lbl">{mode === 'snap' ? tr('forensics.snapshot_matrix_of', { label: fieldLabel }) : tr('forensics.milestone_history')}</span><Mip m={MIP_DIFF} /><div style={{ flexGrow: 1 }} />
        {mode === 'snap' ? <>
          <Select aria-label={tr('forensics.field')} value={field} onChange={(e: ChangeEvent<HTMLSelectElement>) => setField(e.target.value)} data-testid="fx-snap-field">{Object.keys(SNAP_FIELDS).map(k => <option key={k} value={k}>{tr('forensics.snap_' + k)}</option>)}</Select>
          <label className="cap" style={{ display: 'flex', alignItems: 'center', gap: 3 }}><input type="checkbox" checked={changedOnly} onChange={e => setChangedOnly(e.target.checked)} data-testid="fx-snap-changed" />{tr('forensics.snap_changed_only')}</label>
        </> : null}
        <button className="btn ghost sm" type="button" disabled={!real} title={tr('forensics.export_csv_title')} onClick={() => onExport(mode === 'snap' ? 'snap' : 'grid')} data-testid="fx-hist-csv">{tr('shell.ext_csv')}</button>
        <button className="btn ghost sm" type="button" disabled={!real} title={tr('forensics.export_history_md_title')} onClick={() => onExport('md')} data-testid="fx-hist-md">{tr('shell.ext_md')}</button>
        {!demo && mode !== 'snap' && real && real.hist.cols.length > 1 ? <Select aria-label={tr('forensics.delta_vs_pick')} title={tr('forensics.delta_vs_pick')} value={vs ?? ''} onChange={(e: ChangeEvent<HTMLSelectElement>) => setVs(e.target.value === '' ? null : Number(e.target.value))} data-testid="fx-hist-vs">
          <option value="">{tr('forensics.delta_vs_auto')}</option>{real.hist.cols.map((c: { label: string }, i: number) => <option key={i} value={i}>{c.label}</option>)}</Select> : null}
        <div className="seg">
          <button type="button" className={'pill' + (mode === 'prev' ? ' on' : '')} onClick={() => setMode('prev')}>Δ vs {vsPrev}</button>
          <button type="button" className={'pill' + (mode === 'first' ? ' on' : '')} onClick={() => setMode('first')}>Δ vs {vsFirst}</button>
          <button type="button" className={'pill' + (mode === 'snap' ? ' on' : '')} onClick={() => setMode('snap')} disabled={demo} title={tr('forensics.activity_revision_critical_tf_0')}>{tr('forensics.snapshot')}</button>
        </div>
      </div>
      <div className="fx-scroll">
        <div className="r h" style={{ gridTemplateColumns: GRID, columnGap: 6 }}><span>{mode === 'snap' ? tr('forensics.activity') : tr('forensics.milestone')}</span>{cols.map(c => <span key={c} style={{ textAlign: 'center' }}>{c}</span>)}<span style={{ textAlign: 'right' }}>{mode === 'snap' ? '' : 'Δ wd'}</span></div>
        {mode !== 'snap' ? <div className="r" style={{ gridTemplateColumns: GRID, columnGap: 6, height: 20 }}><span className="cap">{tr('forensics.data_date')}</span>{(demo ? HISTORY.dd : real ? real.hist.cols.map((c: { dd: string }) => dm(c.dd)) : []).map((d: string, i: number) => <span key={i} className="num mut" style={{ textAlign: 'center' }}>{d}</span>)}<span /></div> : null}
        {!demo && real && real.hist.cols.length < 2 ? <div className="foot" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }} data-testid="fx-hist-one"><span>{tr('forensics.save_two_versions_history')}</span><button className="btn ghost sm" type="button" onClick={() => ctx.go('projects')}>{tr('forensics.open_projects_tab')}</button></div> : null}
        {!demo && real && mode !== 'snap' && real.hist.cols.length > 1 && !real.hist.rows.length ? <div className="foot">{tr('forensics.no_milestones_found')}</div> : null}
        {demo ? HISTORY.rows.map(([name, cells, mask, dPrev, dFirst, bold]) => (
          <div key={name} className="r" style={{ gridTemplateColumns: GRID, columnGap: 6, fontWeight: bold ? 600 : undefined }}>
            <span>{name}</span>{cells.map((c, i) => <span key={i} className={'num cell' + (c.endsWith('A') ? ' a' : mask[i] === '1' ? ' mv' : '')}>{c}</span>)}
            {(() => { const d = mode === 'first' ? dFirst : dPrev; return <span className={'num ' + (d > 0 ? 'up' : 'mut')} style={{ textAlign: 'right' }}>{sgn(d)}</span>; })()}
          </div>
        )) : null}
        {!demo && real && mode !== 'snap' && real.hist.cols.length > 1 ? real.hist.rows.map((r: { id: string; name: string; cells: Array<{ iso?: string; actual?: boolean; moved?: boolean }>; delta: number }) => (
          <div key={r.id} className="r" style={{ gridTemplateColumns: GRID, columnGap: 6 }}>
            <span><Code id={r.id} inLatest={!!r.cells[r.cells.length - 1].iso} /> {r.name}</span>{r.cells.map((c, i) => <span key={i} className={cellCls(c) + (c.iso ? '' : ' nf')} title={c.iso ? undefined : tr('forensics.not_in_this_version')}>{c.iso ? dm(c.iso) + (c.actual ? 'A' : '') : '—'}</span>)}
            <span className={'num ' + (r.delta > 0 ? 'up' : r.delta < 0 ? 'dn' : 'mut')} style={{ textAlign: 'right' }}>{sgn(r.delta)}</span>
          </div>
        )) : null}
        {!demo && real && mode === 'snap' && real.hist.cols.length > 1 ? snapRows.map((r) => (
          <div key={r.id} className="r" style={{ gridTemplateColumns: GRID, columnGap: 6 }}>
            <span><Code id={r.id} inLatest={r.cells[r.cells.length - 1] !== 'not in file'} /> {r.name}</span>{r.cells.map((c: string, i: number) => <span key={i} className={'num cell' + (c === 'present' ? ' pr' : c === 'not in file' ? ' nf' : '')} title={r.moves[i] ? tr('forensics.the_critical_path', { v0: r.moves[i] }) : c}>{c === 'present' ? (r.moves[i] === 'entered' ? '▲' : '✓') : c === 'not in file' ? '—' : r.moves[i] === 'left' ? '▽' : '·'}</span>)}<span />
          </div>
        )) : null}
        {!demo && real && mode === 'snap' && real.hist.cols.length > 1 && !snapRows.length ? <div className="foot">{tr('forensics.snap_no_match', { label: fieldLabel })}</div> : null}
        {!demo && real && mode === 'snap' && real.hist.cols.length > 1 ? <div className="r" style={{ gridTemplateColumns: GRID, columnGap: 6, borderTop: '1px solid var(--line)', fontWeight: 600 }} data-testid="fx-snap-counts"><span>{tr('forensics.snap_count')}</span>{real.snap.counts.map((k: number, i: number) => <span key={i} className="num" style={{ textAlign: 'center' }}>{k}</span>)}<span /></div> : null}
      </div>
      <div className="foot">
        {mode === 'snap'
          ? <><span>{tr('forensics.snap_legend', { label: fieldLabel })}</span></>
          : <><span>{tr('forensics.one_column_per_revision')}</span><span><span style={{ color: 'var(--ok-ink)' }}>A</span>{' '}{tr('forensics.actual')}</span><span><span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: 'var(--bad-soft)', verticalAlign: -1 }} />{' '}{tr('forensics.moved_vs_previous_revision')}</span><span>— {tr('forensics.not_in_this_version')}</span></>}
        <div style={{ flexGrow: 1 }} /><span>{demo ? tr('forensics.all_dates_2024_finishes_17_00') : tr('forensics.finishes_17_00')}</span>
      </div>
    </div>
  );
}

// Strip caption shared by the forensic sub-tabs (artboards: "7 revisions · rev 07 · DD … · CPM to the minute · seconds optional").
export const fxCaption = (ctx: Record<string, any>): ReactElement => (
  <span className="cap">
    {tr('forensics.dd_cpm_to_the_minute_seconds_optional', { v0: ctx.isDemo ? tr('forensics.revisions', { length: ctx.demo.revisions.length }) : '', rev: ctx.meta.rev, dataDate: ctx.meta.dataDate })}</span>
);
Compare.caption = fxCaption;
