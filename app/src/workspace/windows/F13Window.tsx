// F13 Spider tables (TSV): import a table set (<prefix><table>.txt files or a zip) with date order and encoding handling, the per-table report
// (mapped / parked / ignored, rows, columns), the result card and what is carried, export the set back (delimiter, encoding, date order, minimal
// set), the export -> import -> export round-trip check, and the Appendix C schema registry.
import React, { useEffect, useMemo, useState } from 'react';
import { analyze, loadImport, restoreAppState } from '../logic/importWizard.ts';
import { projectToTsv, readTsvSet, diffTables, tsvZip, tsvEffective } from '../logic/spiderTsv.ts';
import { SPIDER_TABLES, MAPPED, IGNORED, MINIMAL_SET } from '../logic/spiderSchema.ts';
import F13Text from './F13Text.tsx';
import { useT, useRev, Chip, Btn, Sec, Check, Kpi, Tabs, Findings, DropZone, download } from './c07kit.tsx';
import type { C07Api, ReadFile } from './c07kit.tsx';

interface TsvTableRow {
  table: string;
  rows: number;
  columns: number;
  schemaColumns?: number;
  status: string;
  note?: string;
}

interface TsvAnalysis {
  ok: boolean;
  needsDateOrder?: boolean;
  error?: string;
  dateOrder?: string;
  encoding?: string;
  eol?: string;
  counts: { activities: number };
  carried: { text: string }[];
  findings: { code: string; text: string; count: number; items: { where: string; text?: string }[] }[];
  lost: { text: string }[];
  tsv?: {
    prefix?: string;
    summary: { activities: number; links: number; resources: number; assignments: number; tables: number };
    report?: { rows: TsvTableRow[]; counts: { parked: number; ignored: number } };
  };
}

interface TsvExportResult {
  error?: string;
  files?: { name: string; table: string; bytes: Uint8Array; rows: number }[];
  tables?: Record<string, unknown>;
  report?: {
    order: string;
    delimiter: string;
    prefix?: string;
    source: string;
    patched?: { cells: number; added: number; removed: number } | null;
    warnings: string[];
    empty: unknown[];
  };
}

interface ExportOpts {
  delimiter: string | null;
  encoding: string | null;
  dateOrder: string | null;
  minimal: boolean;
  eol: string | null;
  prefix: string;
}

export interface F13WindowProps {
  api: Omit<C07Api, 'project' | 'engine'> & {
    toast: (msg: string) => void;
    log: (kind: string, title: string, msg: string) => void;
    engine: () => { solveCPM: (p: unknown) => { makespan: number } };
    project: () => { name?: string; activities: unknown[]; ext?: { F13?: { tables: Record<string, { rows: unknown[] }> } }; [k: string]: unknown };
  };
  props?: { tab?: string };
}

export default function F13Window({ api, props }: F13WindowProps) {
  const t = useT(api), app = api.app, rev = useRev(api);
  const [tab, setTab] = useState((props && props.tab) || 'import');
  useEffect(() => { if (props && props.tab) setTab(props.tab); }, [props]); // F4 / menu entries open this window again on another tab
  const [files, setFiles] = useState<ReadFile[] | null>(null);
  const [, setOrder] = useState('');
  const [A, setA] = useState<TsvAnalysis | null>(null);
  const [snap, setSnap] = useState<unknown>(null);
  const [xo, setXo] = useState<ExportOpts>({ delimiter: null, encoding: null, dateOrder: null, minimal: false, eol: null, prefix: '' }); // null = follow the carried set, else Spider's own
  const [rt, setRt] = useState<{ ok: boolean; cells?: number; text: string; rows?: unknown } | null>(null);
  const [q, setQ] = useState('');
  const project = api.project(), carry = project && project.ext && project.ext.F13;
  const te = tsvEffective(project, xo) as { delimiter: string; encoding: string; dateOrder: string; eol: string }; // the selects show what the export will use

  const run = (fs: ReadFile[], dateOrder: string) => { setFiles(fs); setSnap(null); setA(analyze({ files: fs }, { dateOrder: dateOrder || undefined }) as TsvAnalysis); };
  const onFiles = (fs: ReadFile[]) => { setOrder(''); run(fs, ''); };
  const importNow = () => { if (!A || !A.ok) return; try { setSnap(loadImport(app, A, {})); api.toast(t('f13_imported', { n: A.counts.activities })); } catch (e) { api.toast(String(e instanceof Error ? e.message : e)); } };
  const undo = () => { if (snap) { restoreAppState(app, snap); setSnap(null); api.toast(t('f13_undone')); } };

  const exp = useMemo<TsvExportResult>(() => { try { return projectToTsv(project, { ...xo, prefix: xo.prefix || undefined }) as unknown as TsvExportResult; } catch (e) { return { error: String(e instanceof Error ? e.message : e) }; } }, [rev, xo, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const doExport = () => { if (!exp.files) return; const z = tsvZip(exp.files.map(x => ({ name: x.name, bytes: x.bytes }))) as Uint8Array; download(api, (project.name || 'project').replace(/[^\w.-]+/g, '_') + '-spider-tables.zip', z as unknown as BlobPart, 'application/zip'); api.log('export', t('f13_title'), exp.files.length + ' files'); };
  const roundTrip = () => {
    if (!exp.files || !exp.report || !exp.tables) return;
    const back = readTsvSet(exp.files.map(f => ({ name: f.name, bytes: f.bytes })), { dateOrder: exp.report.order, delimiter: exp.report.delimiter }) as { ok: boolean; error?: string; project: unknown; summary: { activities: number; links: number } };
    if (!back.ok) { setRt({ ok: false, text: back.error || '' }); return; }
    const again = projectToTsv(back.project, { ...xo, prefix: xo.prefix || undefined }) as unknown as TsvExportResult;
    const d1 = diffTables(Object.fromEntries(exp.files.map(f => [f.table, exp.tables![f.table]])), Object.fromEntries((again.files || []).map(f => [f.table, again.tables?.[f.table]]))) as { cells: number; rows: unknown };
    const a = api.engine().solveCPM(project), b = api.engine().solveCPM(back.project);
    setRt({ ok: d1.cells === 0 && a.makespan === b.makespan, cells: d1.cells, text: t('f13_rt_line', { cells: d1.cells, a: a.makespan, b: b.makespan, acts: back.summary.activities, links: back.summary.links }), rows: d1.rows });
  };
  const tables = A && A.tsv && A.tsv.report ? A.tsv.report.rows : [];
  const reg = (SPIDER_TABLES as { table: string; columns: number; first: string[] }[]).filter(x => !q || x.table.includes(q.toLowerCase()));
  const carried = carry && carry.tables ? carry.tables : {};
  const srcMap: Record<string, string> = { carry: 'carry', 'spider-source': 'spider', 'day-grid': 'day' };

  return (
    <div className="c7" data-testid="f13">
      <div className="c7-head"><span className="c7-title">{t('f13_title')}</span><span className="c7-sub">{t('f13_sub')}</span><span className="c7-grow" />{carry ? <Chip kind="good" testid="f13-carry">{t('f13_carry', { n: Object.keys(carry.tables).length })}</Chip> : null}</div>
      <Tabs tabs={[['import', t('f13_tab_import')], ['text', api.t('ws.uia.a4_tab')], ['export', t('f13_tab_export')], ['schema', t('f13_tab_schema')]]} value={tab} onChange={setTab} testid="f13-tab" />
      <div className="c7-body">
        {tab === 'import' ? (
          <>
            <DropZone onFiles={onFiles} label={t('f13_drop')} accept=".txt,.tsv,.csv,.zip" testid="f13-drop" folderLabel={t('f13_pick_folder')} />
            {A && A.tsv && A.tsv.report ? <div className="c7-note" data-testid="f13-detect">{t('f13_detect', { prefix: A.tsv.prefix || '-', files: files ? files.length : 0, tables: A.tsv.report.rows.length, first: (A.tsv.report.rows[0] || { table: '-' }).table || '-', rows: (A.tsv.report.rows[0] || { rows: 0 }).rows ?? 0 })}</div> : null}
            <div className="c7-note">{t('f13_cmd_import')}</div>
            {A && A.needsDateOrder ? (
              <Sec title={t('f13_order_h')} kind="warn" testid="f13-order">
                <div>{A.error}</div>
                <div className="c7-row"><Btn onClick={() => { setOrder('MDY'); if (files) run(files, 'MDY'); }} data-testid="f13-order-mdy">M-D-Y</Btn><Btn onClick={() => { setOrder('DMY'); if (files) run(files, 'DMY'); }} data-testid="f13-order-dmy">D-M-Y</Btn></div>
              </Sec>
            ) : A && !A.ok ? <Sec title={t('f13_failed')} kind="bad" testid="f13-error"><div>{A.error}</div></Sec> : null}
            {A && A.ok && A.tsv && A.tsv.report ? (
              <>
                <Sec title={t('f13_result')} kind="good" testid="f13-result" right={<Chip kind="info">{A.dateOrder === 'DMY' ? 'D-M-Y' : 'M-D-Y'} · {A.encoding} · {A.eol}</Chip>}>
                  <div className="c7-kpis">
                    <Kpi label={t('f13_k_acts')} value={A.tsv.summary.activities} testid="f13-k-acts" /><Kpi label={t('f13_k_links')} value={A.tsv.summary.links} testid="f13-k-links" />
                    <Kpi label={t('f13_k_res')} value={A.tsv.summary.resources} testid="f13-k-res" /><Kpi label={t('f13_k_asg')} value={A.tsv.summary.assignments} testid="f13-k-asg" /><Kpi label={t('f13_k_tables')} value={A.tsv.summary.tables} testid="f13-k-tables" />
                    <Kpi label={t('f13_k_parked')} value={A.tsv.report.counts.parked} testid="f13-k-parked" /><Kpi label={t('f13_k_ignored')} value={A.tsv.report.counts.ignored} testid="f13-k-ignored" />
                  </div>
                  <div className="c7-note" style={{ marginTop: 6 }}>{A.carried.map(c => c.text).join(' ')}</div>
                  <div className="c7-row"><Btn kind="primary" onClick={importNow} disabled={!!snap} data-testid="f13-import">{t('f13_import')}</Btn>{snap ? <Btn onClick={undo} data-testid="f13-undo">{t('f13_undo')}</Btn> : null}</div>
                </Sec>
                <Findings list={A.findings.map(f => ({ code: f.code, text: f.text + ' (' + f.count + '): ' + f.items.slice(0, 3).map(i => i.where + (i.text ? ' = ' + i.text : '')).join('; ') }))} title={t('f13_warn_h')} kind="warn" testid="f13-warn" />
                <Findings list={A.lost.map(l => ({ code: 'ign', text: l.text }))} title={t('f13_ignored')} kind="warn" testid="f13-ignored" />
                <Sec title={t('f13_per_table')} testid="f13-tables">
                  <div className="c7-scroll"><table className="c7-tbl"><thead><tr><th>{t('f13_c_table')}</th><th className="n">{t('f13_c_rows')}</th><th className="n">{t('f13_c_cols')}</th><th>{t('f13_c_status')}</th><th>{t('f13_c_note')}</th></tr></thead>
                    <tbody>{tables.map(r => <tr key={r.table} data-testid={'f13-row-' + r.table}><td className="c7-mono">{r.table}</td><td className="n">{r.rows}</td><td className="n">{r.columns}{r.schemaColumns ? ' / ' + r.schemaColumns : ''}</td>
                      <td><Chip kind={r.status === 'mapped' ? 'good' : r.status === 'ignored' ? 'na' : 'info'} testid={'f13-status-' + r.table}>{r.status === 'mapped' ? t('f13_mapped') : r.status === 'ignored' ? t('f13_ignored_st') : t('f13_parked')}</Chip></td><td className="c7-note">{r.note}</td></tr>)}</tbody></table></div>
                </Sec>
              </>
            ) : null}
          </>
        ) : null}

        {tab === 'text' ? <F13Text api={api as unknown as Parameters<typeof F13Text>[0]['api']} /> : null}

        {tab === 'export' ? (
          <>
            <Sec title={t('f13_export_h')} testid="f13-export-opts">
              <div className="c7-row">
                <label className="c7-lab">{t('f13_delim')}<select value={te.delimiter} onChange={e => setXo({ ...xo, delimiter: e.target.value })} data-testid="f13-delim"><option value={'\t'}>{t('f13_tab')}</option><option value=",">,</option><option value=";">;</option></select></label>
                <label className="c7-lab">{t('f13_encoding')}<select value={te.encoding} onChange={e => setXo({ ...xo, encoding: e.target.value })} data-testid="f13-enc"><option value="utf-8">UTF-8</option><option value="cp1252">cp1252</option><option value="utf-16le">UTF-16</option></select></label>
                <label className="c7-lab">{t('f13_dateorder')}<select value={te.dateOrder} onChange={e => setXo({ ...xo, dateOrder: e.target.value })} data-testid="f13-xorder"><option value="MDY">M-D-Y</option><option value="DMY">D-M-Y</option></select></label>
                <label className="c7-lab">{t('f13_eol')}<select value={te.eol} onChange={e => setXo({ ...xo, eol: e.target.value })} data-testid="f13-eol"><option value="CRLF">CRLF</option><option value="LF">LF</option></select></label>
                <label className="c7-lab">{t('f13_prefix')}<input type="text" value={xo.prefix} placeholder={exp.report ? exp.report.prefix : ''} onChange={e => setXo({ ...xo, prefix: e.target.value })} data-testid="f13-prefix" /></label>
              </div>
              <Check checked={xo.minimal} onChange={v => setXo({ ...xo, minimal: v })} label={t('f13_minimal')} sub={(MINIMAL_SET as string[]).join(', ')} testid="f13-minimal" />
              {exp.error || !exp.report ? <div className="c7-note" data-testid="f13-xerror">{exp.error}</div> : (
                <>
                  <div className="c7-note" data-testid="f13-source">{t('f13_source_' + srcMap[exp.report.source])}</div>
                  {exp.report.patched ? <div className="c7-note" data-testid="f13-patched">{t('f13_patched', { cells: exp.report.patched.cells, added: exp.report.patched.added, removed: exp.report.patched.removed })}</div> : null}
                  {exp.report.warnings.map((w, i) => <div key={i} className="c7-note">· {w}</div>)}
                  <div className="c7-note" data-testid="f13-empty">{t('f13_empty', { n: exp.report.empty.length })}</div>
                </>
              )}
              <div className="c7-row"><Btn kind="primary" disabled={!exp.files} onClick={doExport} data-testid="f13-export">{t('f13_export', { n: exp.files ? exp.files.length : 0 })}</Btn><Btn onClick={roundTrip} disabled={!exp.files} data-testid="f13-rt-run">{t('f13_rt_run')}</Btn></div>
              <div className="c7-note">{t('f13_cmd_export')}</div>
            </Sec>
            {rt ? <Sec title={t('f13_rt_h')} kind={rt.ok ? 'good' : 'bad'} testid="f13-rt"><span data-testid="f13-rt-text">{rt.text}</span></Sec> : null}
            {exp.files ? (
              <Sec title={t('f13_files')} testid="f13-files"><div className="c7-scroll"><table className="c7-tbl"><thead><tr><th>{t('f13_c_file')}</th><th className="n">{t('f13_c_rows')}</th></tr></thead>
                <tbody>{exp.files.map(f => <tr key={f.name}><td className="c7-mono">{f.name}</td><td className="n">{f.rows}</td></tr>)}</tbody></table></div></Sec>
            ) : null}
          </>
        ) : null}

        {tab === 'schema' ? (
          <Sec title={t('f13_schema_h', { n: SPIDER_TABLES.length })} testid="f13-schema" right={<input type="search" placeholder={t('f13_filter')} value={q} onChange={e => setQ(e.target.value)} data-testid="f13-schema-q" />}>
            <div className="c7-note">{t('f13_schema_n')}</div>
            <div className="c7-scroll" style={{ maxHeight: 420 }}><table className="c7-tbl"><thead><tr><th>{t('f13_c_table')}</th><th className="n">{t('f13_c_cols')}</th><th>{t('f13_c_first')}</th><th>{t('f13_c_status')}</th><th className="n">{t('f13_c_here')}</th></tr></thead>
              <tbody>{reg.map(r => <tr key={r.table} data-testid={'f13-reg-' + r.table}><td className="c7-mono">{r.table}</td><td className="n">{r.columns}</td><td className="c7-note">{r.first.join(', ')}{r.columns > r.first.length ? ' …' : ''}</td>
                <td><Chip kind={MAPPED.has(r.table) ? 'good' : IGNORED.has(r.table) ? 'na' : 'info'} testid={'f13-regstatus-' + r.table}>{MAPPED.has(r.table) ? t('f13_mapped') : IGNORED.has(r.table) ? t('f13_ignored_st') : t('f13_parked')}</Chip></td><td className="n">{carried[r.table] ? carried[r.table].rows.length : ''}</td></tr>)}</tbody></table></div>
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
