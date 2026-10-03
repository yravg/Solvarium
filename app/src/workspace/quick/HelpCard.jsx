// F1 contextual help (U12 SP-UX-12-04): a small card about the control the user pointed at: its name, the Help-centre section that
// mentions it (or the guide of the current view), a link to the feature screen when the control sits in one, and the full Help centre.
import React, { useEffect, useMemo, useRef } from 'react';
import { tr, getLocale } from '../../i18n/index.js';
import { openHelp } from '../../help/open.js';
import { loadGuides, guideForTab } from '../../help/guides.js';
import guideSources from '../../help/guideSources.js';
import { helpTarget } from '../logic/discover.js';
import { getQuick } from '../logic/quick.js';

export default function HelpCard({ ctx, app, onClose }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.focus(); }, []);
  const t = useMemo(() => helpTarget(ctx, loadGuides(guideSources, getLocale()), guideForTab(ctx.tab)), [ctx]);
  const feat = t.featureId && app.wsFeature ? app.wsFeature(t.featureId) : null;
  return (
    <div className="wq-scrim" data-testid="wq-help-scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="wq-helpcard" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={tr('ws.dc.help_title')} data-testid="wq-help" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
        <div className="wq-goto-top"><b>{tr('ws.dc.help_title')}</b><kbd>Esc</kbd></div>
        <div className="wq-help-body">
          <div className="lbl" data-testid="wq-help-label">{t.label || tr('ws.dc.help_view', { tab: ctx.tab || '' })}</div>
          {t.guideTitle ? (
            <div className="sec" data-testid="wq-help-section">
              <div className="k">{t.guideTitle}{t.sectionTitle ? ' / ' + t.sectionTitle : ''}</div>
              <p>{t.snippet}</p>
            </div>
          ) : <p className="note" data-testid="wq-help-none">{tr('ws.dc.help_none')}</p>}
          <div className="row">
            <button type="button" className="btn sm primary" data-testid="wq-help-open" onClick={() => { onClose(); openHelp('help', t.guideId ? t.guideId + (t.sectionId ? '#' + t.sectionId : '') : null); }}>{tr('ws.dc.help_open')}</button>
            {feat ? <button type="button" className="btn sm" data-testid="wq-help-screen" onClick={() => { onClose(); app.wsOpen(feat.id); }}>{tr('ws.dc.help_screen', { name: feat.name })}</button> : null}
            <button type="button" className="btn sm" data-testid="wq-help-keys" onClick={() => getQuick().open('overlay')}>{tr('ws.dc.help_keys')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
