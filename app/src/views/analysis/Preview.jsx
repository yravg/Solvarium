import React from 'react';

// Placeholder body for a screen not built yet: board title + "preview" tag.
export default function Preview({ ctx, board, file, section }) {
  const m = ctx.meta;
  return (
    <div className="panel" style={{ margin: section ? 0 : '10px 14px', overflow: 'hidden' }} data-testid="analysis-preview">
      <div className="ph">
        <span className="lbl">{file}</span>
        <span className="tag warn"><span className="dot" />preview</span>
      </div>
      <div style={{ padding: '14px 14px 16px' }}>
        <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-.3px' }}>{board}</div>
        <div className="cap" style={{ marginTop: 6 }}>
          {ctx.isDemo ? 'Demo data' : 'Open project'} · {m.name} · {m.rev} · data date {m.dataDate}
        </div>
      </div>
    </div>
  );
}
