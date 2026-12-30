import { tr } from '../i18n/index.js';
import { previewProjects } from '../workspace/logic/homeImport.ts';
import { TABULAR_FIELDS } from '../io/tabularImport.ts';
import { normalizeWarnings } from '../io/importSummary.ts';

export interface ImportPreviewProps {
  p: any;
  onPick: (projId: string) => void;
  onRemap?: (mapping: Record<string, number>) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ImportPreview({ p, onPick, onRemap, onConfirm, onCancel }: ImportPreviewProps) {
  if (!p) return null;
  const { kind, name, project, meta = {}, tabular = null } = p;
  const links = project ? project.activities.reduce((n: number, a: any) => n + (a.preds ? a.preds.length : 0), 0) : 0;
  const stubIds = new Set((meta.stubProjects || []).map((x: any) => String(x?.id ?? x)));
  const projects: any[] = previewProjects(meta).filter((x: any) => !stubIds.has(String(x.id)));
  const warningItems: any[] = normalizeWarnings(meta.warnings || [], meta.diagnostics || []);
  const analysis = tabular && tabular.analysis;
  const mapping: Record<string, number> | null = (analysis && analysis.mapping) || null;
  const headers: string[] = (analysis && analysis.headers) || [];
  const sampleRows: any[][] = (analysis && analysis.sampleRows) || [];
  const fmtLabel = kind === 'CSV' ? 'CSV schedule' : tr('import.fmt_' + kind);
  const canConfirm = !!(project && p.load);

  const sampleForCol = (idx: number): string => {
    for (const r of sampleRows) {
      const v = r && r[idx] != null ? String(r[idx]).trim() : '';
      if (v) return v.length > 22 ? v.slice(0, 22) + '…' : v;
    }
    return '';
  };

  const onFieldChange = (fieldKey: string, rawVal: string) => {
    if (!onRemap || !mapping) return;
    const colIdx = Number(rawVal);
    const next: Record<string, number> = { ...mapping };
    if (colIdx >= 0) {
      for (const k of Object.keys(next)) {
        if (k !== fieldKey && next[k] === colIdx) next[k] = -1;
      }
    }
    next[fieldKey] = colIdx;
    onRemap(next);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={tr('import.preview_title')} data-testid="import-preview"
      className="imp-prev-backdrop"
      onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }}>
      <div className={tabular ? 'imp-prev-card wide' : 'imp-prev-card'}>
        <div className="imp-prev-head">
          <div className="imp-prev-kicker">{tr('import.preview_title')}</div>
          <div className="imp-prev-title-row">
            <span data-testid="import-preview-format" className={'imp-prev-badge fmt-' + String(kind || '').toLowerCase()}>{fmtLabel}</span>
            <span className="imp-prev-name" title={name}>{name}</span>
          </div>
          {analysis ? (
            <div className="imp-prev-meta-row" data-testid="import-preview-tabular-meta">
              {tabular.source && tabular.source.sheetName ? <span>Sheet: {tabular.source.sheetName}</span> : null}
              {analysis.headerRow ? <span>Header row {analysis.headerRow}</span> : null}
              {analysis.detectedDateFormat ? <span data-testid="import-preview-date-format">Dates: {analysis.detectedDateFormat}</span> : null}
            </div>
          ) : null}
        </div>

        <div className="imp-prev-body">
          {project ? (
            <div className="mono imp-prev-counts" data-testid="import-preview-counts">
              {tr('import.preview_counts', { acts: project.activities.length, links, dd: meta.dataDate || meta.day0 || '—' })}
              {analysis && analysis.skippedRows && analysis.skippedRows.length ? ` · ${analysis.skippedRows.length} skipped` : ''}
            </div>
          ) : (
            <div className="imp-prev-need-map" data-testid="import-preview-needs-mapping">
              {(analysis && analysis.error) || 'Map Activity ID or Name and Duration (or Start + Finish) to import this spreadsheet.'}
            </div>
          )}

          {projects.length > 1 ? (
            <label className="imp-prev-pick-row">
              <span>{tr('import.preview_project')}</span>
              <select data-testid="import-preview-project" value={String(meta.projId)} onChange={(e) => onPick(e.target.value)} className="imp-prev-select">
                {projects.map((x) => <option key={x.id} value={String(x.id)}>{x.shortName} · {x.tasks}</option>)}
              </select>
            </label>
          ) : null}

          {analysis && mapping && headers.length ? (
            <div className="imp-map-sec" data-testid="import-col-map">
              <div className="imp-map-head">
                <span className="imp-sec-title" style={{ margin: 0 }}>Column mapping</span>
                <span className="imp-map-hint">Auto-matched from P6 / MS Project headers — adjust if needed</span>
              </div>
              <div className="imp-map-grid">
                {TABULAR_FIELDS.map((f) => (
                  <label key={f.key} className="imp-map-row">
                    <span className="imp-map-label">{f.label}</span>
                    <select
                      className="imp-prev-select"
                      data-testid={'import-map-' + f.key}
                      aria-label={'Map ' + f.label}
                      value={String(mapping[f.key] != null ? mapping[f.key] : -1)}
                      onChange={(e) => onFieldChange(f.key, e.target.value)}
                    >
                      <option value="-1">— Not mapped —</option>
                      {headers.map((h, idx) => {
                        const s = sampleForCol(idx);
                        return <option key={idx} value={String(idx)}>{h}{s ? ` (e.g. ${s})` : ''}</option>;
                      })}
                    </select>
                  </label>
                ))}
              </div>
              {analysis.unknownColumns && analysis.unknownColumns.length ? (
                <div className="imp-map-unk" data-testid="import-map-unknown">
                  Unmapped columns ignored: {analysis.unknownColumns.slice(0, 6).join(', ')}{analysis.unknownColumns.length > 6 ? ` (+${analysis.unknownColumns.length - 6} more)` : ''}
                </div>
              ) : null}
            </div>
          ) : null}

          <div data-testid="import-preview-warnings" className="imp-prev-warn-sec">
            <div className={warningItems.length ? 'imp-sec-title warn' : 'imp-sec-title'}>
              {warningItems.length ? tr('import.preview_warnings', { n: warningItems.length }) : tr('import.preview_no_warnings')}
            </div>
            <div className="imp-prev-warn-list">
              {warningItems.slice(0, 16).map((w, i) => (
                <div key={i} className="imp-item">
                  <div>· {w.message}</div>
                  {w.fix ? <div className="imp-fix">Suggested fix: {w.fix}</div> : null}
                </div>
              ))}
              {warningItems.length > 16 ? <div className="imp-item-sub">… +{warningItems.length - 16} more</div> : null}
            </div>
          </div>

          <div className="imp-prev-keep">{tr('import.preview_keep')}</div>
        </div>

        <div className="imp-prev-foot">
          <button type="button" className="btn sm ghost" data-testid="import-preview-cancel" onClick={onCancel}>{tr('import.preview_cancel')}</button>
          <button type="button" className="btn sm" data-testid="import-preview-confirm" onClick={onConfirm} disabled={!canConfirm} autoFocus={canConfirm}>{tr('import.preview_confirm')}</button>
        </div>
      </div>
    </div>
  );
}
