import { useState, type ChangeEvent, type ReactElement } from 'react';
import {
  applySiteProgressDiff,
  downloadSiteProgressSheet,
  parseSiteProgressSheetXlsx,
  type SiteProgressParseResult,
} from '../io/progressSheetXlsx.ts';
import './calc-profile-bar.css';

interface ProgressAppLike {
  project?: Record<string, unknown> | null;
  baseline?: Record<string, unknown> | null;
  leveled?: Record<string, unknown> | null;
  state?: { startDate?: string };
  wsCommit?: (nextProject: Record<string, unknown>, label: string) => void;
  snapUndo?: (label: string) => void;
  toast?: (msg: string) => void;
  toastUndo?: (msg: string) => void;
  forceUpdate?: () => void;
}

export interface SiteProgressSheetModalProps {
  app?: ProgressAppLike | null;
  project?: Record<string, unknown> | null;
  cpm?: Record<string, unknown> | null;
  startISO?: string;
  onCommit?: (label: string, mutator: (p: Record<string, unknown>) => void) => void;
  onToast?: (msg: string) => void;
  testidPrefix?: string;
}

export default function SiteProgressSheetModal({
  app,
  project: projectProp,
  cpm: cpmProp,
  startISO: startISOProp,
  onCommit,
  onToast,
  testidPrefix = 'ops-progress-xlsx',
}: SiteProgressSheetModalProps): ReactElement | null {
  const inputId = `${testidPrefix}-file-input`;
  const [preview, setPreview] = useState<{
    fileName: string;
    result: SiteProgressParseResult;
  } | null>(null);

  const project = projectProp ?? app?.project ?? null;
  const cpm = cpmProp ?? app?.leveled ?? app?.baseline ?? null;
  const startISO = startISOProp || app?.state?.startDate || '2026-01-05';

  if (!project) return null;

  const notify = (msg: string): void => {
    if (typeof onToast === 'function') onToast(msg);
    else if (typeof app?.toastUndo === 'function') app.toastUndo(msg);
    else if (typeof app?.toast === 'function') app.toast(msg);
  };

  const handleExport = (): void => {
    const out = downloadSiteProgressSheet(project, cpm, startISO);
    notify(`Exported ${out.filename} (${out.rowCount} activities)`);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const target = e.target as HTMLInputElement;
    const file = target.files?.[0];
    target.value = '';
    if (!file) return;
    const buf = await file.arrayBuffer();
    const result = parseSiteProgressSheetXlsx(buf, project, startISO);
    setPreview({ fileName: file.name, result });
  };

  const handleApply = (): void => {
    if (!preview || !preview.result.ok || preview.result.changes.length === 0) {
      setPreview(null);
      return;
    }
    const count = preview.result.changes.length;
    const label = `Import Site Progress (${count} activities from ${preview.fileName})`;
    const nextProject = applySiteProgressDiff(project, preview.result, startISO);
    if (typeof onCommit === 'function') {
      onCommit(label, (p) => {
        p.activities = nextProject.activities;
      });
    } else if (typeof app?.wsCommit === 'function') {
      app.wsCommit(nextProject, label);
    } else if (app) {
      if (typeof app.snapUndo === 'function') app.snapUndo(label);
      app.project = nextProject;
      if (typeof app.forceUpdate === 'function') app.forceUpdate();
    }
    setPreview(null);
    notify(`Applied site progress to ${count} activities (Undo available)`);
  };

  return (
    <span className="spx-bar" data-testid={`${testidPrefix}-bar`}>
      <button
        type="button"
        className="btn sm"
        data-testid={`${testidPrefix}-export`}
        title="Export locked-ID Site Progress Sheet (.xlsx)"
        onClick={handleExport}
      >
        Export Site Progress (.xlsx)
      </button>
      <button
        type="button"
        className="btn sm"
        data-testid={`${testidPrefix}-import`}
        title="Import filled Site Progress Sheet (.xlsx) with diff preview"
        onClick={() => {
          const el = document.getElementById(inputId) as HTMLInputElement | null;
          if (el) el.click();
        }}
      >
        Import Site Progress (.xlsx)
      </button>
      <input
        id={inputId}
        type="file"
        accept=".xlsx"
        style={{ display: 'none' }}
        data-testid={`${testidPrefix}-file`}
        aria-label="Import Site Progress Sheet (.xlsx)"
        onChange={handleFileChange}
      />

      {preview ? (
        <div
          className="spx-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Site Progress Sheet Import Preview"
          data-testid="ops-progress-diff-modal"
          onClick={() => setPreview(null)}
        >
          <div className="spx-modal" onClick={(e: { stopPropagation: () => void }) => e.stopPropagation()}>
            <div className="spx-modal-head">
              <b>Site Progress Import Preview · {preview.fileName}</b>
              <button
                type="button"
                className="btn ghost sm"
                aria-label="Close"
                onClick={() => setPreview(null)}
              >
                ×
              </button>
            </div>
            <div className="spx-modal-body">
              <div className="spx-summary" data-testid="ops-progress-diff-summary">
                <span className="cpb-pill good">
                  Changed: {preview.result.changes.length}
                </span>
                <span className="cpb-pill">
                  Unchanged: {preview.result.unchangedCount}
                </span>
                <span className="cpb-pill">
                  Matched: {preview.result.matchedCount}/{preview.result.totalRows}
                </span>
                {preview.result.unknownIds.length > 0 ? (
                  <span className="cpb-pill warn">
                    Unknown IDs: {preview.result.unknownIds.length}
                  </span>
                ) : null}
              </div>

              {preview.result.errors.length > 0 ? (
                <div className="cpb-pill warn" role="alert" data-testid="ops-progress-diff-error">
                  {preview.result.errors.join(' · ')}
                </div>
              ) : null}

              {preview.result.warnings.length > 0 ? (
                <div data-testid="ops-progress-diff-warnings">
                  {preview.result.warnings.map((w, i) => (
                    <div key={i} className="cpb-pill warn" style={{ marginRight: 6, marginBottom: 4 }}>
                      {w}
                    </div>
                  ))}
                </div>
              ) : null}

              {preview.result.changes.length === 0 ? (
                <div data-testid="ops-progress-diff-empty">
                  No activity changes detected compared with the current schedule.
                </div>
              ) : (
                <table className="spx-table" data-testid="ops-progress-diff-table">
                  <thead>
                    <tr>
                      <th>Activity ID</th>
                      <th>Activity Name</th>
                      <th>Changes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.result.changes.map((c) => (
                      <tr key={c.id} data-testid={`ops-progress-diff-row-${c.id}`}>
                        <td className="spx-mono">{c.id}</td>
                        <td>{c.name}</td>
                        <td>
                          {c.fields.map((f) => (
                            <span key={f.field} className="spx-diff-chip">
                              <b>{f.label}:</b> {f.before} → {f.after}
                            </span>
                          ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="spx-modal-foot">
              <button
                type="button"
                className="btn ghost sm"
                data-testid="ops-progress-diff-cancel"
                onClick={() => setPreview(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn primary sm"
                data-testid="ops-progress-diff-apply"
                disabled={!preview.result.ok || preview.result.changes.length === 0}
                onClick={handleApply}
              >
                Apply {preview.result.changes.length} Update(s)
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </span>
  );
}
