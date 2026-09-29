import React from 'react';
import { tr } from '../../i18n/index.js';

// Placeholder body for a screen not built yet: board title + "preview" tag.
export default function Preview({ ctx, board, file, section }) {
  const m = ctx.meta;
  return (
    <div className="panel" style={{ margin: section ? 0 : '10px 14px', overflow: 'hidden' }} data-testid="analysis-preview">
      <div className="ph">
        <span className="lbl">{file}</span>
        <span className="tag warn"><span className="dot" />{tr('shell.preview')}</span>
      </div>
      <div style={{ padding: '14px 14px 16px' }}>
        <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-.3px' }}>{board}</div>
        <div className="cap" style={{ marginTop: 6 }}>
          {tr('shell.data_date', { v0: ctx.isDemo ? tr('shell.demo_data') : tr('shell.open_project'), name: m.name, rev: m.rev, dataDate: m.dataDate })}
        </div>
      </div>
    </div>
  );
}
