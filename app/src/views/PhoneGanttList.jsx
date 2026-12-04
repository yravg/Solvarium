import React, { useSyncExternalStore } from 'react'; // read-only one-column Gantt for a phone (owner: read and approve only). Desktop renders nothing.
import { tr } from '../i18n/index.js';
import { ganttPhoneModel } from '../workspace/logic/phoneCards.js';

const subscribe = (cb) => {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-phone'] });
  return () => mo.disconnect();
};
const phoneNow = () => document.documentElement.dataset.phone === '1';

export default function PhoneGanttList({ rows }) {
  const phone = useSyncExternalStore(subscribe, phoneNow, () => false);
  if (!phone) return null;
  const model = ganttPhoneModel(rows);
  return (
    <div className="ph-gantt" data-testid="phone-gantt" role="list" aria-readonly="true" aria-label={tr('ws.gt.grid_label')}>
      {model.items.map((it) => (
        <article key={it.id} className="ph-gantt-card" role="listitem" data-testid={'phone-gantt-card-' + it.id} data-critical={it.critical ? '1' : '0'}>
          <h3 className="ph-gantt-name">{it.name}</h3>
          <p className="ph-gantt-dates">
            <span><b>{tr('ws.f11.col_start')}</b> {it.start}</span>
            <span><b>{tr('ws.f11.col_finish')}</b> {it.finish}</span>
            {it.critical ? <span className="ph-gantt-crit">{tr('gantttab.critical')}</span> : null}
          </p>
          <div className="ph-gantt-track" aria-hidden="true">
            {it.bar ? <i className="ph-gantt-bar" data-testid={'phone-gantt-bar-' + it.id} data-critical={it.critical ? '1' : '0'} style={{ insetInlineStart: it.bar.left + '%', width: it.bar.width + '%' }} /> : null}
          </div>
        </article>
      ))}
    </div>
  );
}
