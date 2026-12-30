// F16 Import wizard: (1) detect: format, encoding, counts, project / sheet / date order; (2) map columns of a spreadsheet and save the mapping as a template;
// (3) dry-run report per table, the validator, what is carried and what is lost; then Import (or add as a project) with Undo import. Cancel changes nothing.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { analyze, loadImport, restoreAppState, MAP_FIELDS, errorCount, fileChecks, mspReading } from '../logic/importWizard.ts';
import { saveLearned, loadLearned, exportLearned } from '../../io/xlsxAiMap.js';
import { excelGrid, setHeaderTarget } from '../logic/importMapping.ts';
import { tieOpenEnds, repairProject } from '../logic/importRepair.ts';
import F16Text from './F16Text.tsx';
import F16Msp, { MSP_DEFAULTS, mspOpts } from './F16Msp.tsx';
import F16Xer from './F16Xer.tsx';
import * as MM from '../logic/mspMatch.ts';
import * as XS from '../logic/xerSync.ts';
import { tipProps } from './c10kit.tsx';
import { useViewer } from './c03ui.tsx';
import { useT, Chip, Btn, Sec, Check, Kpi, Findings, DropZone, download } from './c07kit.tsx';
import { bestEffort } from '../../util/safe.js';
import { afterMppDecoderReady } from '../../io/mpp.ts';
import { isSlvBytes, decodeSlvDocument } from '../../io/slvFormat.js';
import { DICT_KINDS, DICT_POLICIES, defaultDictPolicies, previewImportConflicts, applyImportWithPolicy } from '../../io/slvConflictPolicy.ts';
import { saveImportRollback, hasImportRollback, undoLastImport } from '../../io/slvUndoImport.ts';
import { isUniversalXlsxWorkbook, parseUniversalXlsxWorkbook, diffUniversalXlsx, applyXlsxFieldDiffs } from '../../io/xlsxUniversal.js';
import type { WinWindowProps } from './winApi.ts';

const KIND_CHIP: any = { SLV: 'good', YRM: 'good', XER: 'good', P6XML: 'good', MSPXML: 'info', SPJ: 'warn', JSONT: 'warn', XLSX: 'info', TSV: 'warn', SM: 'na' };

export default function F16Window({ api, props, close }: WinWindowProps) {
  const t: any = useT(api), app: any = api.app;
  const [files, setFiles] = React.useState<any>(null);
  const [opts, setOpts] = React.useState<any>({});
  const [A, setA] = React.useState<any>(null);
  const [step, setStep] = React.useState(1);
  const [snap, setSnap] = React.useState<any>(null);
  const [mapping, setMapping] = React.useState<any>({});
  const [saved, setSaved] = React.useState(false);
  const [open, setOpen] = React.useState<any>({});
  const [ack, setAck] = React.useState(false);
  const [textOpen, setTextOpen] = React.useState(!!(props && props.textOpen)); // I-03: the Import from text dialog (F4 opens this window with textOpen)
  React.useEffect(() => { if (props && props.textOpen) setTextOpen(true); }, [props]);
  const [msp, setMsp] = React.useState(MSP_DEFAULTS); // I-04: match key, UID field and WBS code of an MS Project file
  const [xer, setXer] = React.useState<any>({ keep: true }); // G31: sync stays unset so the tick defaults to suggestSync; keep applies only while it is on
  const [xerDone, setXerDone] = React.useState(false);
  const viewer: any = useViewer(api), [reading, setReading] = React.useState<any>(null); // I-04: viewer lock; the Reading line while a dropped file is analysed
  const [asProject, setAsProject] = React.useState(false);
  const [showAll, setShowAll] = React.useState(false);
  const [repair, setRepair] = React.useState<any>(null); // null = offered, 'applied' | 'kept'
  const [importMode, setImportMode] = React.useState('replace_existing');
  const [dictPolicies, setDictPolicies] = React.useState(() => defaultDictPolicies());
  const [xlsxDiffs, setXlsxDiffs] = React.useState<any>(null);
  const [diffSel, setDiffSel] = React.useState<any>({});
  const [rollbackAvail, setRollbackAvail] = React.useState(() => hasImportRollback());

  const run: any = (fs: any, o: any) => {
    setOpts(o); setSnap(null); setSaved(false); setAck(false); setXerDone(false); setXer({ keep: true }); setXlsxDiffs(null);
    const f0: any = fs && fs[0];
    if (f0 && f0.bytes && isSlvBytes(f0.bytes, f0.name)) {
      try {
        const dec: any = decodeSlvDocument(f0.bytes);
        const acts: any = dec.project.activities || [];
        const links: any = acts.reduce((acc: any, a: any) => acc + ((a.preds && a.preds.length) || 0), 0);
        const a: any = {
          ok: true,
          kind: 'SLV',
          label: 'Solvarium (.slv)',
          name: f0.name,
          size: f0.bytes.length,
          encoding: 'utf-8',
          project: dec.project,
          meta: dec.meta,
          counts: { activities: acts.length, links, resources: (dec.project.resources || []).length, calendars: Object.keys(dec.project.calendars || {}).length, dataDate: dec.project.dataDate || 0 },
          projects: [],
          sheets: [],
          warnings: [],
          findings: [],
          tables: [{ table: 'SLV1', read: acts.length, created: acts.length, dropped: 0, status: 'mapped' }],
          carried: [{ text: `All ${dec.meta.domains.length} SLV1 domain modules + SourceEnvelope` }],
          lost: [],
        };
        setA(a); setFiles(fs);
        return a;
      } catch (e: any) {
        const errA: any = { ok: false, kind: 'SLV', label: 'Solvarium (.slv)', name: f0.name, size: f0.bytes.length, error: String(e.message || e), projects: [], sheets: [], warnings: [], findings: [], tables: [], carried: [], lost: [] };
        setA(errA); setFiles(fs);
        return errA;
      }
    }
    if (f0 && f0.bytes && isUniversalXlsxWorkbook(f0.bytes)) {
      const parsed: any = parseUniversalXlsxWorkbook(f0.bytes);
      if (parsed.ok) {
        const d: any = diffUniversalXlsx(api.project(), parsed.sheets);
        const initSel: any = {};
        for (const item of d.diffs || []) initSel[item.key] = !!item.checked;
        setXlsxDiffs(d);
        setDiffSel(initSel);
      }
    }
    const learned: any = (() => { try { return loadLearned(); } catch { return []; } })();
    const a: any = analyze({ files: fs }, { ...o, learned, E: api.engine() });
    setA(a); setFiles(fs);
    if (a.mapping) setMapping((m: any) => (o.mapping ? m : { ...a.mapping.guess, ...a.mapping.learned }));
    return a;
  };
  const onFiles: any = (fs: any) => {
    setStep(1); let n = null; try { n = fs[0] ? mspReading(fs[0].bytes) : null; } catch (e: any) { bestEffort('F16: the file count is only a hint, the import reads the file again')(e); }
    setReading({ name: fs[0] ? fs[0].name : '', n });
    setTimeout(() => afterMppDecoderReady(fs[0]?.name || '', () => { try { run(fs, {}); } finally { setReading(null); } }), 16); // lets the Reading line paint before a big file blocks the thread
  };
  const again: any = (patch: any) => run(files, { ...opts, ...patch });
  const xerCommit: any = () => {
    const cur: any = api.project();
    if (!cur || !XS.canSync(cur) || !A || !A.project) return false;
    const view: any = XS.preview(cur, A.project);
    if (view.state === 'empty' || view.state === 'conflicts') { api.toast(api.t(view.state === 'empty' ? 'ws.imx.xs_empty' : 'ws.imx.xs_all')); return false; }
    const project: any = XS.applySync(cur, A.project, view.plan, { keep: xer.keep !== false });
    const r: any = api.commit(project, api.t('ws.imx.xs_commit'));
    if (!r || r.ok === false) { api.toast(String((r && r.error) || api.t('ws.imx.xs_fail'))); return false; }
    setXerDone(true);
    return true;
  };
  const xerView: any = A && A.kind === 'XER' && XS.canSync(api.project()) ? XS.preview(api.project(), A.project || { activities: [] }) : null;
  const syncOn: any = !!(xerView && XS.chosenSync(xer.sync, xerView.plan));
  const conflictPreview: any = React.useMemo(() => {
    if (!A || !A.ok || !A.project || importMode !== 'merge_update') return null;
    try { return previewImportConflicts(api.project(), A.project, { mode: importMode, dictionaries: dictPolicies }); } catch { return null; }
  }, [A, importMode, dictPolicies]); // eslint-disable-line react-hooks/exhaustive-deps

  const importNow: any = (toProject: any) => {
    if (viewer) return false;
    const effectiveMode: any = toProject ? 'create_new' : importMode;
    saveImportRollback(app, { label: (A && A.name) || 'Import', format: (A && A.kind) || 'unknown', mode: effectiveMode });
    setRollbackAvail(true);
    if (!toProject && effectiveMode === 'merge_update' && A && A.project) {
      const merged: any = applyImportWithPolicy(api.project(), A.project, 'merge_update', dictPolicies);
      const r: any = api.commit(merged.project, 'Merge Import');
      if (!r || r.ok === false) { api.toast(String((r && r.error) || 'Merge failed')); return false; }
      setSnap({ kind: 'slv_rollback' });
      api.toast(t('f16_imported', { n: (merged.project.activities || []).length }));
      return true;
    }
    return XS.importRoute(!toProject && syncOn, () => {
      if (!xerCommit()) return false;
      setStep(3);
      return true;
    }, () => {
      try { setRepair(null); setAsProject(!!toProject); setSnap(loadImport(app, mspApplied(toProject), { toProject })); api.toast(t('f16_imported', { n: A.counts.activities })); return true; }
      catch (e: any) { api.toast(String(e.message || e)); return false; }
    });
  };
  const commitXlsxDiffs: any = () => {
    if (viewer || !xlsxDiffs) return;
    saveImportRollback(app, { label: (A && A.name) || 'XLSX Diff', format: 'XLSX', mode: 'merge_update' });
    setRollbackAvail(true);
    const chosen: any = Object.keys(diffSel).filter((k: any) => diffSel[k]);
    const nextProj: any = applyXlsxFieldDiffs(api.project(), xlsxDiffs.diffs || [], chosen);
    const r: any = api.commit(nextProj, 'Import XLSX Diff');
    if (r && r.ok !== false) { setSnap({ kind: 'slv_rollback' }); api.toast(`Committed ${chosen.length} XLSX field diff(s)`); }
  };
  const runUndoLastImport: any = () => {
    const r: any = undoLastImport(app);
    setRollbackAvail(hasImportRollback());
    if (r.ok) { setSnap(null); api.toast(t('f16_undone')); }
    else api.toast(r.error || 'No import to undo');
  };
  // I-04: the MSP card's choices; with the defaults (key Activity ID, nothing stored) the import is exactly the file
  const mspApplied: any = (toProject: any) => {
    if (toProject || A.kind !== 'MSPXML' || (msp.key === 'id' && msp.uid === 'off' && !msp.wbsOn)) return A;
    const cur: any = api.project();
    return MM.applyMatch(A, cur, MM.matchPlan(cur, A.project, msp.key, (A.userData && A.userData.uids) || {}), mspOpts(msp)).A;
  };
  const undo: any = () => {
    if (snap && snap.kind === 'slv_rollback') { runUndoLastImport(); return; }
    if (snap) { restoreAppState(app, snap); setSnap(null); setRollbackAvail(hasImportRollback()); api.toast(t('f16_undone')); }
  };
  const cancel: any = () => { setFiles(null); setA(null); setStep(1); setSnap(null); setXerDone(false); };
  const saveTemplate: any = () => { if (A && A.mapping && A.mapping.template) { saveLearned(A.mapping.template, { file: A.name, rows: A.counts ? A.counts.activities : 0 }); setSaved(true); } };
  const exportTemplates: any = () => download(api, 'learned-import-templates.json', new TextEncoder().encode(exportLearned()), 'application/json');
  const open_ends: any = (() => { try { return app.logicDetect ? app.logicDetect() : null; } catch { return null; } })();

  const xerBlocked: any = !!(syncOn && xerView && (xerView.state === 'empty' || xerView.state === 'conflicts'));
  const canMap: any = A && A.mapping && A.kind === 'XLSX';
  const hasGrid: any = !!(A && (canMap || A.grid));
  const plan: any = React.useMemo(() => (snap && !asProject ? tieOpenEnds(api.project()) : null), [snap, asProject]); // eslint-disable-line react-hooks/exhaustive-deps
  const applyRepair: any = () => { const r = api.commit(repairProject(api.project(), plan.links), t('f16_rep_h')); if (r.ok) { setRepair('applied'); api.toast(t('f16_rep_done', { n: plan.links.length })); } else api.toast(String(r.error || '')); };
  const learnedN: any = (() => { try { return loadLearned().length; } catch { return 0; } })();
  const items: any = (f: any) => f.items.map((i: any, k: any) => <li key={k} className="c7-mono">{i.where}{i.text ? ' = ' + i.text : ''}</li>);

  return (
    <div className="c7" data-testid="f16">
      {textOpen ? <F16Text api={api} onClose={() => setTextOpen(false)} /> : null}
      <div className="c7-head"><span className="c7-title">{t('f16_title')}</span>
        <div className="c7-steps" role="tablist" aria-label={tr('ws.a11y.sections')} data-testid="f16-steps">
          {[[1, t('f16_s1')], [2, t('f16_s2')], [3, t('f16_s3')]].map(([n, l]: any) => <button key={n} type="button" role="tab" className="c7-step" aria-selected={step === n} disabled={!files || (n === 3 && !(A && A.ok))} onClick={() => setStep(n)} data-testid={'f16-step-' + n}>{n} · {l}</button>)}
        </div>
        <span className="c7-grow" />{A && A.ok ? <Chip kind={(KIND_CHIP as any)[A.kind] || 'na'} testid="f16-kind">{A.label}</Chip> : null}
        <Btn onClick={() => setTextOpen(true)} data-testid="f16-text-open" {...tipProps('ws.imx.tip_tx_open')}>{api.t('ws.imx.tx_open')}</Btn>
        <Btn onClick={cancel} data-testid="f16-cancel">{t('f16_cancel')}</Btn></div>
      <div className="c7-body">
        <DropZone onFiles={onFiles} label={files ? t('f16_replace') : t('f16_drop')} accept=".slv,.yrm,.sprj,.xer,.xml,.p6xml,.mpp,.ifc,.json,.xlsx,.xlsm,.sm,.txt,.tsv,.zip,.exe" testid="f16-drop" />
        <Sec title="Import Mode & Conflict Policy" testid="f16-conflict-policy">
          <div className="c7-row" role="radiogroup" aria-label="Import mode">
            {[['create_new', 'Create New'], ['replace_existing', 'Replace Existing'], ['merge_update', 'Merge / Update']].map(([id, label]: any) => (
              <label key={id} className="c7-check">
                <input type="radio" name="f16-import-mode" checked={importMode === id} onChange={() => setImportMode(id)} data-testid={'f16-mode-' + id} />
                {label}
              </label>
            ))}
            {rollbackAvail ? <Btn onClick={runUndoLastImport} data-testid="f16-undo-last-import">Undo Last Import</Btn> : null}
          </div>
          {importMode === 'merge_update' ? (
            <div style={{ marginTop: 8 }} data-testid="f16-dict-policies">
              <div className="c7-row">
                {DICT_KINDS.map((dk: any) => (
                  <label key={dk} className="c7-lab">
                    {dk}
                    <select value={(dictPolicies as any)[dk] || 'keep'} onChange={(e: any) => setDictPolicies((p: any) => ({ ...p, [dk]: e.target.value }))} data-testid={'f16-policy-' + dk}>
                      {DICT_POLICIES.map((pol: any) => <option key={pol} value={pol}>{pol}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              {conflictPreview ? (
                <div className="c7-note" data-testid="f16-conflict-summary" style={{ marginTop: 6 }}>
                  Collisions: {conflictPreview.summary.totalConflicts} · +{conflictPreview.summary.addedActivities} added · {conflictPreview.summary.updatedActivities} updated
                </div>
              ) : null}
            </div>
          ) : null}
        </Sec>
        {xlsxDiffs && xlsxDiffs.diffs && xlsxDiffs.diffs.length > 0 ? (
          <Sec title={`Universal XLSX Field Diff Preview (${xlsxDiffs.diffs.length})`} testid="f16-xlsx-diff">
            <div className="c7-scroll">
              <table className="c7-tbl">
                <thead><tr><th>Apply</th><th>Sheet</th><th>Row</th><th>Field</th><th>Kind</th><th>Before</th><th>After</th></tr></thead>
                <tbody>
                  {xlsxDiffs.diffs.slice(0, 50).map((d: any) => (
                    <tr key={d.key} data-testid={'f16-diff-' + d.rowId}>
                      <td><input type="checkbox" checked={!!diffSel[d.key]} onChange={(e: any) => setDiffSel((s: any) => ({ ...s, [d.key]: e.target.checked }))} /></td>
                      <td className="c7-mono">{d.sheet}</td>
                      <td className="c7-mono">{d.rowId}</td>
                      <td className="c7-mono">{d.field}</td>
                      <td><Chip kind={d.kind === 'added' ? 'good' : d.kind === 'deleted' ? 'bad' : 'warn'}>{d.kind}</Chip></td>
                      <td className="c7-mono">{d.before == null ? '—' : String(d.before)}</td>
                      <td className="c7-mono">{d.after == null ? '—' : String(d.after)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="c7-row" style={{ marginTop: 6 }}>
              <Btn kind="primary" onClick={commitXlsxDiffs} disabled={viewer} data-testid="f16-xlsx-commit">Commit Checked Diffs</Btn>
            </div>
          </Sec>
        ) : null}

        {files && files[0] ? (() => {
          const ck: any = fileChecks(files[0].bytes, files[0].name), passed: any = ck.filter((c: any) => c.ok).length;
          return (
            <Sec title={t('f16_checks_h', { n: passed, m: ck.length })} kind={passed === ck.length ? 'good' : 'bad'} testid="f16-checks">
              <table className="c7-tbl"><tbody>{ck.map((c: any) => <tr key={c.id} data-testid={'f16-chk-' + c.id}><td>{t('f16_chk_' + c.id)}</td><td className="c7-mono">{c.value}</td><td><Chip kind={c.ok ? 'good' : 'bad'}>{c.ok ? t('f16_chk_ok') : t('f16_chk_no')}</Chip></td></tr>)}</tbody></table>
            </Sec>
          );
        })() : null}
        {A && A.guard ? <Sec title={t('f16_refused')} kind="bad" testid="f16-guard"><div>{A.guard}</div></Sec> : null}

        {reading ? (
          <div className="imx-mm-read" role="status" aria-busy="true" data-testid="f16-reading"><div className="c7-note">{api.t('ws.imx.' + (reading.n == null ? 'mm_reading0' : 'mm_reading'), { file: reading.name, n: reading.n })}</div>
            {[88, 62, 75].map((w: any, i: any) => <div key={i} className="c7-skel" style={{ width: w + '%' }} />)}</div>) : null}

        {step === 1 && A && !A.guard && !reading ? (
          <>
            <Sec title={t('f16_detect')} kind={A.ok ? 'good' : A.needsMapping || A.needsDateOrder ? 'warn' : 'bad'} testid="f16-detect">
              <div className="c7-row"><b data-testid="f16-name">{A.name}</b><Chip kind="na" testid="f16-size">{Math.max(1, Math.round(A.size / 1024))} KB</Chip>
                {A.encoding && A.encoding !== 'binary' ? <Chip kind="info" testid="f16-enc">{A.encoding}{A.eol ? ' · ' + A.eol : ''}</Chip> : null}</div>
              {A.ok ? (
                <div className="c7-kpis" style={{ marginTop: 6 }}>
                  <Kpi label={t('f16_k_acts')} value={A.counts.activities} testid="f16-k-acts" /><Kpi label={t('f16_k_links')} value={A.counts.links} testid="f16-k-links" /><Kpi label={t('f16_k_res')} value={A.counts.resources} />
                  <Kpi label={t('f16_k_cals')} value={A.counts.calendars} /><Kpi label={t('f16_k_dd')} value={A.counts.dataDate || '-'} />
                </div>
              ) : <div data-testid="f16-error" style={{ marginTop: 6 }}>{A.error}</div>}
              {A.layout ? <div className="c7-note" data-testid="f16-layout">{t('f16_layout', { l: A.layout })}</div> : null}
              {A.projects.length > 1 ? (
                <div className="c7-row"><label className="c7-lab">{t('f16_project')}<select value={String((opts.projId != null ? opts.projId : (A.projects.find((p: any) => p.current) || {}).id))} onChange={(e: any) => again({ projId: e.target.value })} data-testid="f16-project">
                  {A.projects.map((p: any) => <option key={p.id} value={p.id}>{p.name} · {p.tasks}</option>)}</select></label></div>
              ) : null}
              {A.sheets.length > 1 ? (
                <div className="c7-row"><label className="c7-lab">{t('f16_sheet')}<select value={A.mapping ? A.mapping.sheet : ''} onChange={(e: any) => again({ sheet: e.target.value, mapping: undefined })} data-testid="f16-sheet">
                  {A.sheets.map((s: any) => <option key={s.name} value={s.name}>{s.name}{s.hidden ? ' (hidden)' : ''}</option>)}</select></label></div>
              ) : null}
              {A.kind === 'TSV' || A.needsDateOrder ? (
                <div className="c7-row" data-testid="f16-order"><span className="c7-note">{t('f16_order')}</span>
                  <Btn kind={A.dateOrder === 'MDY' ? 'primary' : ''} onClick={() => again({ dateOrder: 'MDY' })} data-testid="f16-order-mdy">M-D-Y</Btn><Btn kind={A.dateOrder === 'DMY' ? 'primary' : ''} onClick={() => again({ dateOrder: 'DMY' })} data-testid="f16-order-dmy">D-M-Y</Btn>
                  {A.scan && A.scan.dmyAt ? <span className="c7-note">{t('f16_order_ev', { c: A.scan.dmyAt.table + ' row ' + A.scan.dmyAt.row + ' ' + A.scan.dmyAt.column + ' = ' + A.scan.dmyAt.value })}</span> : null}</div>
              ) : null}
              {A.ok && A.specifics ? (
                <div className="c7-note" data-testid="f16-specifics">
                  {A.kind === 'MSPXML' ? t('f16_sp_msp', { n: A.specifics.uids || 0 }) : ''}
                  {A.kind === 'XER' || A.kind === 'P6XML' || A.kind === 'MSPXML' ? ' ' + t('f16_sp_types', { t: Object.entries(A.specifics.taskTypes || {}).map(([k, v]: any) => k + ' ' + v).join(', ') || '-' }) : ''}
                </div>
              ) : null}
              {A.ok && A.kind === 'MSPXML' && !A.guard ? <F16Msp api={api} A={A} st={msp} setSt={setMsp} onImport={() => { importNow(false); setStep(3); }} onCancel={cancel} importOff={!!snap || errorCount(A) > 0} viewer={viewer} /> : null}
              {A.kind === 'XER' && !A.guard && XS.canSync(api.project()) ? <F16Xer api={api} A={A} st={xer} setSt={setXer} onImport={() => { if (importNow(false)) setStep(3); }} onCancel={cancel} importOff={!!snap || xerDone || errorCount(A) > 0} viewer={viewer} /> : null}
              {A.warnings.length ? <div className="c7-note" data-testid="f16-warnings">{t('f16_warnings', { n: A.warnings.length })}: {A.warnings.slice(0, 4).join(' · ')}</div> : null}
              <div className="c7-row">{hasGrid ? <Btn kind={A.needsMapping ? 'primary' : ''} onClick={() => setStep(2)} data-testid="f16-to-map">{t('f16_to_map')}</Btn> : null}
                {A.ok ? <Btn kind="primary" onClick={() => setStep(3)} data-testid="f16-to-dry">{t('f16_to_dry')}</Btn> : null}</div>
            </Sec>
          </>
        ) : null}

        {step === 2 && A && !A.guard ? (
          <Sec title={t('f16_map_h')} testid="f16-map">
            {canMap ? (
              <>
                <div className="c7-note">{t('f16_map_n')}</div>
                <div className="c7-scroll" style={{ margin: '8px 0' }}><table className="c7-tbl" data-testid="f16-sample"><thead><tr>{A.mapping.sample[0] ? A.mapping.sample[0].map((h: any, i: any) => <th key={i}>{h}</th>) : null}</tr></thead>
                  <tbody>{A.mapping.sample.slice(1, 7).map((r: any, i: any) => <tr key={i}>{r.map((v: any, j: any) => <td key={j}>{v}</td>)}</tr>)}</tbody></table></div>
                <div className="c7-row" data-testid="f16-grid">{MAP_FIELDS.map((f: any) => (
                  <label key={f} className="c7-lab">{t('f16_f_' + f)}<select value={mapping[f] || ''} onChange={(e: any) => setMapping((m: any) => ({ ...m, [f]: e.target.value }))} data-testid={'f16-map-' + f}><option value="">-</option>{A.mapping.headers.map((h: any) => <option key={h} value={h}>{h}</option>)}</select></label>))}</div>
                <div className="c7-row"><Btn kind="primary" onClick={() => { const a = again({ mapping, sheet: A.mapping.sheet }); if (a && a.ok) setStep(1); }} data-testid="f16-apply-map">{t('f16_apply_map')}</Btn>
                  <Btn onClick={saveTemplate} disabled={!(A.mapping && A.mapping.template)} data-testid="f16-save-tpl">{t('f16_save_tpl')}</Btn>{saved ? <Chip kind="good" testid="f16-saved">{t('f16_saved')}</Chip> : null}
                  <Btn onClick={exportTemplates} data-testid="f16-export-tpl">{t('f16_export_tpl')}</Btn></div>
                {A.error ? <div data-testid="f16-map-error" className="c7-note">{A.error}</div> : null}
              </>
            ) : null}
            {canMap ? <MapGrid grid={excelGrid({ headers: A.mapping.headers, sample: A.mapping.sample, guess: A.mapping.guess, learned: A.mapping.learned || {}, mapping })} t={t} all={showAll} setAll={setShowAll}
              onTarget={(h: any, f: any) => setMapping((m: any) => setHeaderTarget(m, h, f))} targets={MAP_FIELDS} learnedN={learnedN} learnedFields={Object.keys(A.mapping.learned || {}).length} /> : null}
            {!canMap && A.grid ? <><div className="c7-note">{t('f16_map_fixed', { f: A.label || '' })}</div><MapGrid grid={A.grid} t={t} all={showAll} setAll={setShowAll} /></> : null}
            {!canMap && !A.grid ? <div className="c7-note" data-testid="f16-nomap">{t('f16_nomap', { f: A.label || '' })}</div> : null}
          </Sec>
        ) : null}

        {step === 3 && A && A.ok ? (
          <>
            <Sec title={t('f16_dry')} testid="f16-dry">
              <table className="c7-tbl"><thead><tr><th>{t('f16_c_table')}</th><th className="n">{t('f16_c_read')}</th><th className="n">{t('f16_c_created')}</th><th className="n">{t('f16_c_dropped')}</th><th>{t('f16_c_status')}</th></tr></thead>
                <tbody>{A.tables.map((r: any) => <tr key={r.table} data-testid={'f16-row-' + r.table}><td className="c7-mono">{r.table}</td><td className="n">{r.read ?? '-'}</td><td className="n">{r.created}</td><td className="n">{r.dropped}</td>
                  <td><Chip kind={r.status === 'mapped' ? 'good' : 'info'}>{r.status === 'mapped' ? t('f16_mapped') : t('f16_carried')}</Chip></td></tr>)}</tbody></table>
            </Sec>
            <Sec title={t('f16_validator', { n: A.findings.length })} kind={errorCount(A) ? 'bad' : A.findings.length ? 'warn' : 'good'} testid="f16-validator">
              {!A.findings.length ? <div data-testid="f16-clean">{t('f16_clean')}</div> : A.findings.map((f: any, i: any) => (
                <div key={i} data-testid={'f16-finding-' + f.code}><Chip kind={f.level === 'error' ? 'bad' : 'warn'}>{f.code}</Chip> {f.text} ({f.count}) <Btn kind="link" onClick={() => setOpen((s: any) => ({ ...s, [i]: !s[i] }))}>{open[i] ? t('f16_hide') : t('f16_show')}</Btn>
                  {open[i] ? <ul className="c7-list">{items(f)}</ul> : null}</div>))}
            </Sec>
            {A.carried.length || A.lost.length ? (
              <div className="c7-row" style={{ alignItems: 'stretch' }}>
                <div style={{ flex: 1, minWidth: 240 }}><Findings list={A.carried.map((c: any) => ({ code: 'c', text: c.text }))} title={t('f16_carried_h')} kind="good" testid="f16-carried" /></div>
                <div style={{ flex: 1, minWidth: 240 }}><Findings list={A.lost.map((c: any) => ({ code: 'l', text: c.text }))} title={t('f16_lost_h')} kind="warn" testid="f16-lost" /></div>
              </div>
            ) : null}
            {plan && plan.links.length && !repair ? (
              <Sec title={t('f16_rep_h')} kind="warn" testid="f16-inline-repair">
                <div className="c7-note">{t('f16_rep_n', { n: plan.links.length, s: plan.startId, f: plan.finishId })}</div>
                <ul className="c7-list" data-testid="f16-rep-list">{plan.notes.slice(0, 8).map((n: any, i: any) => <li key={i}>{n}</li>)}{plan.notes.length > 8 ? <li>...</li> : null}</ul>
                <div className="c7-row"><Btn kind="primary" onClick={applyRepair} data-testid="f16-rep-apply">{t('f16_rep_apply', { n: plan.links.length })}</Btn><Btn onClick={() => setRepair('kept')} data-testid="f16-rep-keep">{t('f16_rep_keep')}</Btn></div>
              </Sec>
            ) : repair ? <div className="c7-note" data-testid="f16-rep-state"><Chip kind={repair === 'applied' ? 'good' : 'na'}>{repair === 'applied' ? t('f16_rep_applied') : t('f16_rep_kept')}</Chip></div> : null}
            {open_ends && open_ends.openEnds > 0 && snap ? <Sec title={t('f16_repair')} testid="f16-repair"><div className="c7-row"><span>{t('f16_repair_n', { n: open_ends.openEnds })}</span><Btn onClick={() => app.logicOpen && app.logicOpen()} data-testid="f16-repair-open">{t('f16_repair_open')}</Btn></div></Sec> : null}
            {errorCount(A) > 0 && !snap ? <Check checked={ack} onChange={setAck} label={t('f16_ack')} sub={t('f16_ack_sub')} testid="f16-ack" /> : null}
            <div className="c7-row">
              <Btn kind="primary" onClick={() => importNow(false)} disabled={viewer || !!snap || xerDone || xerBlocked || (errorCount(A) > 0 && !ack)} data-testid="f16-import">{t('f16_import')}</Btn>
              <Btn onClick={() => importNow(true)} disabled={viewer || !!snap || (errorCount(A) > 0 && !ack)} data-testid="f16-import-project">{t('f16_import_project')}</Btn>
              {snap && !asProject ? <Btn onClick={undo} data-testid="f16-undo">{t('f16_undo')}</Btn> : null}
              {snap || xerDone ? <Btn kind="primary" onClick={() => { if (app.setState) app.setState({ tab: 'gantt' }); if (close) close(); else api.close?.(); }} data-testid="f16-open-gantt">Open in Gantt</Btn> : null}
              {snap || xerDone ? <Chip kind="good" testid="f16-done">{asProject ? t('f16_done_project') : t('f16_done')}</Chip> : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

const TG: any = 8;
function MapGrid({ grid, t, all, setAll, onTarget, targets, learnedN, learnedFields }: any) {
  const rows: any = all ? grid.rows : grid.rows.slice(0, TG);
  const tagKind: any = { auto: 'good', learned: 'info', manual: 'warn', unmapped: 'na' };
  return (
    <div data-testid="f16-mapgrid" style={{ marginTop: 8 }}>
      <div className="c7-scroll"><table className="c7-tbl"><thead><tr><th>{t('f16_map_src')}</th><th>{t('f16_map_sample')}</th><th aria-label={tr('ws.au.col_actions')} /><th>{t('f16_map_target')}</th><th>{t('f16_map_tag')}</th></tr></thead>
        <tbody>{rows.map((r: any) => (
          <tr key={r.source} data-testid={'f16-mg-' + r.source}><td className="c7-mono">{r.source}</td><td className="c7-mono">{r.sample}</td><td>{'>'}</td>
            <td>{onTarget ? <select value={r.target} onChange={(e: any) => onTarget(r.source, e.target.value)} aria-label={r.source} data-testid={'f16-mgsel-' + r.source}><option value="">-</option>{targets.map((f: any) => <option key={f} value={f}>{t('f16_f_' + f)}</option>)}</select>
              : r.target ? (r.target === 'user_field' || r.target === 'activity_code' ? t('f16_tg_' + r.target) + ' ' + r.targetName : t('f16_tg_' + r.target)) : '-'}</td>
            <td><Chip kind={tagKind[r.tag]} testid={'f16-tag-' + r.source}>{t('f16_tag_' + r.tag)}</Chip></td></tr>))}</tbody></table></div>
      <div className="c7-row"><span className="c7-note" data-testid="f16-mg-count">{t('f16_map_shown', { n: rows.length, m: grid.total, u: grid.unmapped })}</span>
        {grid.total > TG ? <Btn kind="link" onClick={() => setAll(!all)} data-testid="f16-mg-all">{all ? t('f16_map_fewer') : t('f16_map_all')}</Btn> : null}</div>
      {learnedN != null ? <div className="c7-note" data-testid="f16-tpl-n">{t('f16_tpl_n', { n: learnedN, m: learnedFields || 0 })}</div> : null}
    </div>
  );
}
