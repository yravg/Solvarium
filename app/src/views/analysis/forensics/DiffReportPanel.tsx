// @ts-nocheck
// G40 · the written difference report: Copy and Download .md. The text comes from diffReport.
import React, { useState } from 'react';
import { tr } from '../../../i18n/index.js';
import { download } from '../../../analysis/forensics/xlsx.ts';
import '../../../analysis/forensics/diffReportStrings.ts';

export function DiffReportPanel({ report, onClose, fileName = 'schedule-difference.md' }) {
  const [note, setNote] = useState('');
  const md = (report && report.markdown) || '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(md);
      setNote(tr('diffreport.copied'));
    } catch {
      setNote(tr('diffreport.copy_failed'));
    }
  };
  const save = () => download(String(fileName).replace(/[^\w.-]+/g, '_'), md, 'text/markdown');
  return (
    <section className="panel" data-testid="diff-report" aria-label={tr('diffreport.report')} style={{ margin: '8px 0', padding: 12 }}>
      <div className="ph">
        <span className="lbl">{tr('diffreport.report')}</span>
        <div style={{ flexGrow: 1 }} />
        <button className="btn ghost sm" type="button" data-testid="diff-report-copy" onClick={copy}>{tr('diffreport.copy')}</button>
        <button className="btn ghost sm" type="button" data-testid="diff-report-download" onClick={save}>{tr('diffreport.download')}</button>
        {onClose ? <button className="btn ghost sm" type="button" onClick={onClose}>{tr('diffreport.close')}</button> : null}
      </div>
      {note ? <p className="cap" role="status">{note}</p> : null}
      <pre data-testid="diff-report-md" style={{ whiteSpace: 'pre-wrap', maxHeight: 360, overflow: 'auto', margin: 0 }}>{md}</pre>
    </section>
  );
}
