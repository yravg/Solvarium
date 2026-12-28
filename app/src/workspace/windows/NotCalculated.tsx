// L-09 "Never calculated" state of the dated reports (F55 / F17 / F14): the message and a button that runs the CPM, shown instead of an empty table.
import React from 'react';

export interface NotCalculatedApi {
  t: (key: string, params?: Record<string, unknown>) => string;
  role: () => string;
}

export interface NotCalculatedProps {
  api: NotCalculatedApi;
}

export default function NotCalculated({ api }: NotCalculatedProps) {
  const t = api.t;
  const ro = api.role() === 'viewer';
  return (
    <div role="status" data-testid="rep-not-calc" style={{ margin: 14, padding: '10px 14px', border: '1px solid var(--line-2)', borderRadius: 8, background: 'rgba(200,138,45,.13)', fontSize: 12, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
      <span>{t('ws.rep.not_calc')}</span>
      <button
        type="button"
        className="btn"
        data-testid="rep-not-calc-run"
        disabled={ro}
        title={ro ? t('ws.bar.viewer_cant_edit') : undefined}
        onClick={() => import('./F10Window.jsx').then((m) => m.calcCommand(api, 'cpm'))}
      >
        {t('ws.rep.not_calc_run')}
      </button>
    </div>
  );
}
