import React, { useEffect, useMemo, useState } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import w3b from '../../i18n/ws/p6Wave3b.json' with { type: 'json' };
import {
  GC_SUBJECTS,
  GC_OPERATORS,
  GC_FIELDS,
  getActivityFieldsForProject,
  readGlobalChangeSpecs,
  saveGlobalChangeSpecs,
  evaluateGlobalChange,
  commitGlobalChange,
  exportDiffCsv,
  serializeGlobalChangeSpecs,
  parseGlobalChangeSpecs,
} from '../../analysis/globalChange/globalChange.ts';
import { listCodeTypes } from '../../analysis/codes/activityCodes.ts';
import { useAppRev } from './c08kit.tsx';
import './p6Wave3b.css';
import type { WinWindowProps } from './winApi.ts';

addStrings(w3b);

function downloadText(filename: any, text: any, mime: any) {
  try {
    const blob: any = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url: any = URL.createObjectURL(blob);
    const a: any = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch {
    const ta: any = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

export default function F211Window({ api }: WinWindowProps) {
  useAppRev(api);
  const project: any = api.project();
  const locked: any = api.role() === 'viewer';
  const savedSpecs: any = useMemo(() => readGlobalChangeSpecs(project), [project]);
  const [specs, setSpecs] = useState(savedSpecs);
  const [activeId, setActiveId] = useState(() => (savedSpecs[0] && savedSpecs[0].id) || '');
  const [mode, setMode] = useState('builder');
  const [report, setReport] = useState<any>(null);
  const [ioOpen, setIoOpen] = useState(false);
  const [ioText, setIoText] = useState('');
  const [banner, setBanner] = useState('');
  const [canUndoLast, setCanUndoLast] = useState(false);
  const projectKey: any = project ? String(project.id || project.code || project.name || '') : '';

  useEffect(() => {
    setSpecs(savedSpecs);
    if (savedSpecs.length && !savedSpecs.some((s: any) => s.id === activeId)) {
      setActiveId(savedSpecs[0].id);
    }
    setReport(null);
    setMode('builder');
    setCanUndoLast(false);
  }, [projectKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const spec: any = specs.find((s: any) => s.id === activeId) || specs[0];
  const actFields: any = useMemo(() => getActivityFieldsForProject(project), [project]);
  const fields: any = (spec && spec.subject === 'activities') ? actFields : ((GC_FIELDS as any)[(spec && spec.subject) || 'activities'] || actFields);
  const calIds: any = useMemo(() => Object.keys((project && project.calendars) || {}), [project]);
  const codeTypes: any = useMemo(() => listCodeTypes(project), [project]);

  const updateSpec: any = (patch: any) => {
    setSpecs((list: any) => list.map((s: any) => (s.id === spec.id ? { ...s, ...patch } : s)));
  };

  const evalCtx: any = () => {
    const cpm: any = api.cpm ? api.cpm() : null;
    const dd: any = api.displayData ? api.displayData() : null;
    return {
      cpm: cpm || {},
      S: (dd && dd.S) || (cpm && cpm.ES) || {},
      F: (dd && dd.F) || (cpm && cpm.EF) || {},
      dataDate: Number(project && project.dataDate) || 0,
    };
  };

  const onNewRule: any = () => {
    const id: any = 'gc-rule-' + (specs.length + 1);
    const next: any = {
      id,
      name: 'New Global Change Rule ' + (specs.length + 1),
      subject: 'activities',
      matchMode: 'all',
      ifRows: [{ field: 'status', op: 'eq', value: 'Not Started' }],
      thenRows: [{ field: 'udf:Risk Flag', op: '=', value: 'Reviewed' }],
      elseRows: [],
    };
    const nextList: any = [...specs, next];
    setSpecs(nextList);
    setActiveId(id);
    setMode('builder');
    setReport(null);
    if (!locked && project) api.commit(saveGlobalChangeSpecs(project, nextList), 'Save Global Change rule');
    setBanner(next.name);
  };

  const onPreview: any = () => {
    if (!project || !spec) return;
    const r: any = evaluateGlobalChange(project, spec, evalCtx());
    setReport(r);
    setMode('dryrun');
    setBanner(tr('ws.w3b.gc_diff_sum', { ev: r.evaluated, ok: r.okCount, warn: r.warnCount, err: r.errCount }));
  };

  const onCommit: any = () => {
    if (locked || !project || !spec) return;
    const res: any = commitGlobalChange(project, spec, evalCtx());
    const withSpecs: any = saveGlobalChangeSpecs(res.project, specs);
    const saved: any = api.commit(withSpecs, `Global Change: ${spec.name}`);
    if (saved && saved.ok === false) {
      setBanner(saved.error || 'Error');
      return;
    }
    setReport(res.report);
    setMode('builder');
    setCanUndoLast(true);
    setBanner(tr('ws.w3b.gc_commit', { n: res.applied }));
  };

  const onUndoCommit: any = () => {
    const fn: any = (api.app && api.app.undo) || api.undo;
    if (typeof fn !== 'function') return;
    fn();
    setCanUndoLast(false);
    setReport(null);
    setBanner('Undid last Global Change batch');
  };

  const onCancelDryRun: any = () => {
    setMode('builder');
    setReport(null);
    setBanner(tr('ws.w3b.gc_unsaved'));
  };

  const onSaveLog: any = () => {
    if (!report) return;
    downloadText('global-change-diff.csv', exportDiffCsv(report), 'text/csv;charset=utf-8');
    setBanner('global-change-diff.csv');
  };

  const onOpenIo: any = () => {
    setIoText(serializeGlobalChangeSpecs(specs));
    setIoOpen((v: any) => !v);
  };

  const onImportJson: any = () => {
    const r: any = parseGlobalChangeSpecs(ioText);
    if (!r.ok) {
      setBanner(r.error);
      return;
    }
    setSpecs(r.specs);
    setActiveId(r.specs[0].id);
    setIoOpen(false);
    if (!locked && project) api.commit(saveGlobalChangeSpecs(project, r.specs), 'Import Global Change rules');
    setBanner(`${r.specs.length}`);
  };

  if (!project) {
    return (
      <div className="p6w3-wrap" data-screen="F211" data-testid="f211-root">
        <div className="p6w3-panel">{tr('ws.w3b.gc_empty')}</div>
      </div>
    );
  }

  return (
    <div className="p6w3-wrap" data-screen="F211" data-feature="PXO56" data-testid="f211-root">
      <div className="p6w3-hdr">
        <div className="p6w3-ttl">
          <span className="p6w3-code">{'F211'}</span>
          <span>{mode === 'dryrun' && report ? tr('ws.w3b.gc_dry_ttl', { ok: report.okCount, warn: report.warnCount }) : tr('ws.w3b.gc_ttl', { name: spec ? spec.name : '' })}</span>
          <span className="p6w3-pill">{(GC_SUBJECTS.find((x: any) => x.id === (spec && spec.subject)) || (GC_SUBJECTS as any)[0]).label}</span>
          {mode === 'dryrun' ? <span className="p6w3-pill warn">{tr('ws.w3b.gc_unsaved')}</span> : null}
        </div>
        <div className="p6w3-acts">
          {mode === 'builder' ? (
            <>
              {canUndoLast ? <button type="button" className="btn sm" data-testid="f211-undo" onClick={onUndoCommit}>Undo Last Apply</button> : null}
              <button type="button" className="btn sm" data-testid="f211-new-rule" data-feature="PXO56" onClick={onNewRule}>{tr('ws.w3b.gc_new')}</button>
              <button type="button" className="btn sm" data-testid="f211-io" data-feature="PXO56" onClick={onOpenIo}>{tr('ws.w3b.gc_io')}</button>
              <button type="button" className="btn sm primary" data-testid="f211-preview" data-feature="PXO56" onClick={onPreview}>{tr('ws.w3b.gc_preview')}</button>
            </>
          ) : (
            <>
              <button type="button" className="btn sm" data-testid="f211-save-log" data-feature="PXO56" onClick={onSaveLog}>{tr('ws.w3b.gc_save_log')}</button>
              <button type="button" className="btn sm" data-testid="f211-cancel" data-feature="PXO56" onClick={onCancelDryRun}>{tr('ws.w3b.cancel')}</button>
              <button type="button" className="btn sm primary" disabled={locked || !report || report.okCount === 0} data-testid="f211-commit" data-feature="PXO56" onClick={onCommit}>
                {tr('ws.w3b.gc_commit', { n: report ? report.okCount : 0 })}
              </button>
            </>
          )}
        </div>
      </div>

      {banner ? <div className="p6w3-banner" data-testid="f211-banner">{banner}</div> : null}

      {ioOpen ? (
        <div className="p6w3-panel" data-testid="f211-io-panel">
          <div className="p6w3-ptitle">
            <span>{tr('ws.w3b.gc_json_ttl')}</span>
            <div className="p6w3-acts">
              <button type="button" className="btn sm" onClick={() => downloadText('global-change-rules.json', ioText, 'application/json')}>{tr('ws.w3b.gc_dl_json')}</button>
              <button type="button" className="btn sm primary" onClick={onImportJson}>{tr('ws.w3b.gc_apply_json')}</button>
              <button type="button" className="btn sm" onClick={() => setIoOpen(false)}>{tr('ws.w3b.close')}</button>
            </div>
          </div>
          <textarea aria-label={tr('ws.w3b.gc_json_ttl')} className="p6w3-input p6w3-mono" rows={6} value={ioText} onChange={(e: any) => setIoText(e.target.value)} data-testid="f211-io-text" />
        </div>
      ) : null}

      {mode === 'builder' && spec ? (
        <>
          <div className="p6w3-panel">
            <div className="p6w3-acts">
              <label>
                {tr('ws.w3b.gc_rule')}{' '}
                <select className="p6w3-select" value={spec.id} onChange={(e: any) => setActiveId(e.target.value)} data-testid="f211-rule-select">
                  {specs.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label>
                {tr('ws.w3b.gc_name')}{' '}
                <input className="p6w3-input" value={spec.name} onChange={(e: any) => updateSpec({ name: e.target.value })} data-testid="f211-rule-name" />
              </label>
              <label>
                {tr('ws.w3b.gc_subject')}{' '}
                <select className="p6w3-select" value={spec.subject} onChange={(e: any) => updateSpec({ subject: e.target.value })} data-testid="f211-subject">
                  {GC_SUBJECTS.map((sub: any) => <option key={sub.id} value={sub.id}>{sub.label}</option>)}
                </select>
              </label>
            </div>
          </div>

          <div className="p6w3-panel" data-feature="PXO56">
            <div className="p6w3-ptitle">
              <span>
                {tr('ws.w3b.gc_if_match')}{' '}
                <select aria-label={tr('ws.w3b.gc_if_match')} className="p6w3-select" value={spec.matchMode || 'all'} onChange={(e: any) => updateSpec({ matchMode: e.target.value })} data-testid="f211-match-mode">
                  <option value="all">{tr('ws.w3b.gc_all')}</option>
                  <option value="any">{tr('ws.w3b.gc_any')}</option>
                </select>
              </span>
              <button type="button" className="btn sm" data-testid="f211-add-if" onClick={() => updateSpec({ ifRows: [...(spec.ifRows || []), { field: fields[0].id, op: 'eq', value: '' }] })}>{tr('ws.w3b.gc_add_if')}</button>
            </div>
            <table className="p6w3-tbl" data-testid="f211-if-table">
              <thead>
                <tr><th>{tr('ws.w3b.gc_param')}</th><th>{tr('ws.w3b.gc_is')}</th><th>{tr('ws.w3b.gc_val_tok')}</th><th aria-label={tr('ws.au.col_actions')} /></tr>
              </thead>
              <tbody>
                {(spec.ifRows || []).map((row: any, idx: any) => (
                  <tr key={idx}>
                    <td>
                      <select aria-label={tr('ws.w3b.gc_param')} className="p6w3-select" value={row.field} onChange={(e: any) => updateSpec({ ifRows: spec.ifRows.map((r: any, i: any) => (i === idx ? { ...r, field: e.target.value } : r)) })}>
                        {fields.map((f: any) => <option key={f.id} value={f.id}>{f.label}</option>)}
                      </select>
                    </td>
                    <td>
                      <select aria-label={tr('ws.w3b.gc_is')} className="p6w3-select" value={row.op} onChange={(e: any) => updateSpec({ ifRows: spec.ifRows.map((r: any, i: any) => (i === idx ? { ...r, op: e.target.value } : r)) })}>
                        {GC_OPERATORS.map((o: any) => <option key={o.id} value={o.id}>{o.label}</option>)}
                      </select>
                    </td>
                    <td>
                      <input aria-label={tr('ws.w3b.gc_val_tok')} className="p6w3-input p6w3-mono" value={row.value} onChange={(e: any) => updateSpec({ ifRows: spec.ifRows.map((r: any, i: any) => (i === idx ? { ...r, value: e.target.value } : r)) })} />
                    </td>
                    <td>
                      <button type="button" className="btn sm ghost" onClick={() => updateSpec({ ifRows: spec.ifRows.filter((_: any, i: any) => i !== idx) })}>{tr('ws.w3b.gc_remove')}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="p6w3-grid2">
            <div className="p6w3-panel" data-feature="PXO56">
              <div className="p6w3-ptitle">
                <span>{tr('ws.w3b.gc_then_ttl')}</span>
                <button type="button" className="btn sm" data-testid="f211-add-then" onClick={() => updateSpec({ thenRows: [...(spec.thenRows || []), { field: fields[0].id, op: '=', value: '' }] })}>{tr('ws.w3b.gc_add_then')}</button>
              </div>
              <table className="p6w3-tbl" data-testid="f211-then-table">
                <thead><tr><th>{tr('ws.w3b.gc_param')}</th><th>{tr('ws.w3b.gc_op')}</th><th>{tr('ws.w3b.gc_expr')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                <tbody>
                  {(spec.thenRows || []).map((row: any, idx: any) => (
                    <tr key={idx}>
                      <td>
                        <select aria-label={tr('ws.w3b.gc_param')} className="p6w3-select" value={row.field} onChange={(e: any) => updateSpec({ thenRows: spec.thenRows.map((r: any, i: any) => (i === idx ? { ...r, field: e.target.value } : r)) })}>
                          {fields.map((f: any) => <option key={f.id} value={f.id}>{f.label}</option>)}
                        </select>
                      </td>
                      <td>
                        <select aria-label={tr('ws.w3b.gc_op')} className="p6w3-select" value={row.op || '='} onChange={(e: any) => updateSpec({ thenRows: spec.thenRows.map((r: any, i: any) => (i === idx ? { ...r, op: e.target.value } : r)) })}>
                          {['=', '+', '-', '*', '/'].map((op: any) => <option key={op} value={op}>{op}</option>)}
                        </select>
                      </td>
                      <td>
                        <input aria-label={tr('ws.w3b.gc_expr')} className="p6w3-input p6w3-mono" list={row.field === 'calendar' ? 'f211-cal-list' : row.field.startsWith('code:') ? 'f211-code-' + row.field.slice(5) : undefined} value={row.value} onChange={(e: any) => updateSpec({ thenRows: spec.thenRows.map((r: any, i: any) => (i === idx ? { ...r, value: e.target.value } : r)) })} />
                      </td>
                      <td>
                        <button type="button" className="btn sm ghost" onClick={() => updateSpec({ thenRows: spec.thenRows.filter((_: any, i: any) => i !== idx) })}>{tr('ws.w3b.gc_remove')}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p6w3-panel" data-feature="PXO56">
              <div className="p6w3-ptitle">
                <span>{tr('ws.w3b.gc_else_ttl')}</span>
                <button type="button" className="btn sm" data-testid="f211-add-else" onClick={() => updateSpec({ elseRows: [...(spec.elseRows || []), { field: fields[0].id, op: '=', value: '' }] })}>{tr('ws.w3b.gc_add_else')}</button>
              </div>
              <table className="p6w3-tbl" data-testid="f211-else-table">
                <thead><tr><th>{tr('ws.w3b.gc_param')}</th><th>{tr('ws.w3b.gc_op')}</th><th>{tr('ws.w3b.gc_expr')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
                <tbody>
                  {(spec.elseRows || []).map((row: any, idx: any) => (
                    <tr key={idx}>
                      <td>
                        <select aria-label={tr('ws.w3b.gc_param')} className="p6w3-select" value={row.field} onChange={(e: any) => updateSpec({ elseRows: spec.elseRows.map((r: any, i: any) => (i === idx ? { ...r, field: e.target.value } : r)) })}>
                          {fields.map((f: any) => <option key={f.id} value={f.id}>{f.label}</option>)}
                        </select>
                      </td>
                      <td>
                        <select aria-label={tr('ws.w3b.gc_op')} className="p6w3-select" value={row.op || '='} onChange={(e: any) => updateSpec({ elseRows: spec.elseRows.map((r: any, i: any) => (i === idx ? { ...r, op: e.target.value } : r)) })}>
                          {['=', '+', '-', '*', '/'].map((op: any) => <option key={op} value={op}>{op}</option>)}
                        </select>
                      </td>
                      <td>
                        <input aria-label={tr('ws.w3b.gc_expr')} className="p6w3-input p6w3-mono" value={row.value} onChange={(e: any) => updateSpec({ elseRows: spec.elseRows.map((r: any, i: any) => (i === idx ? { ...r, value: e.target.value } : r)) })} />
                      </td>
                      <td>
                        <button type="button" className="btn sm ghost" onClick={() => updateSpec({ elseRows: spec.elseRows.filter((_: any, i: any) => i !== idx) })}>{tr('ws.w3b.gc_remove')}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}

      {mode === 'dryrun' && report ? (
        <div className="p6w3-panel" data-feature="PXO56" data-testid="f211-diff-panel">
          <div className="p6w3-ptitle">
            <span>{tr('ws.w3b.gc_diff_ttl')}</span>
            <span className="p6w3-mono">{tr('ws.w3b.gc_diff_sum', { ev: report.evaluated, ok: report.okCount, warn: report.warnCount, err: report.errCount })}</span>
          </div>
          <table className="p6w3-tbl" data-testid="f211-diff-table">
            <thead>
              <tr><th>{tr('ws.w3b.gc_act')}</th><th>{tr('ws.w3b.gc_field')}</th><th>{tr('ws.w3b.gc_old')}</th><th>{tr('ws.w3b.gc_new_v')}</th><th>{tr('ws.w3b.gc_branch')}</th><th>{tr('ws.w3b.gc_status')}</th></tr>
            </thead>
            <tbody>
              {report.diffs.length === 0 ? (
                <tr><td colSpan={6}>{tr('ws.w3b.gc_no_diff')}</td></tr>
              ) : report.diffs.slice(0, 200).map((d: any, i: any) => (
                <tr key={i} data-status={d.status}>
                  <td className="p6w3-mono">{d.itemId}</td>
                  <td className="p6w3-mono">{d.fieldLabel}</td>
                  <td className="p6w3-mono">{String(d.oldVal === '' ? '—' : d.oldVal)}</td>
                  <td className="p6w3-mono"><b>{String(d.newVal)}</b></td>
                  <td className="p6w3-mono">{d.branch}</td>
                  <td><span className={`p6w3-pill ${d.status === 'ok' ? 'ok' : d.status === 'warning' ? 'warn' : 'bad'}`}>{tr(d.status === 'ok' ? 'ws.w3b.st_ok' : d.status === 'warning' ? 'ws.w3b.st_warn' : 'ws.w3b.st_err')}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <datalist id="f211-cal-list">
        {calIds.map((id: any) => <option key={id} value={id} />)}
      </datalist>
      {codeTypes.map((ct: any) => (
        <datalist key={ct.name} id={'f211-code-' + ct.name}>
          {ct.values.map((v: any) => <option key={v} value={v} />)}
        </datalist>
      ))}
    </div>
  );
}
