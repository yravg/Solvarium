// WF-T04 · empty state of the forensic screens that need saved versions (TIA, Windows, Half-step, Trend, Monthly): what is missing,
// which versions are saved so far, and the two ways to add one (ctx.store.saveOpen / importNext, state/projects.js). Never on the demo.
import React from 'react';
import type { ReactElement } from 'react';
import { tr } from '../../../i18n/index.js';

export interface NeedVersionsProps {
  ctx: {
    isDemo?: boolean;
    store?: { saveOpen?: () => void; importNext?: () => void; [key: string]: unknown };
    [key: string]: unknown;
  };
  text: string;
  revs?: Array<{ cid?: string | number | null; label?: string; cutoff?: string | null }>;
}

export default function NeedVersions({ ctx, text, revs }: NeedVersionsProps): ReactElement | null {
  const st = ctx.store;
  if (ctx.isDemo) return null;
  const saved = (revs || []).filter(r => r.cid != null);
  return (
    <div className="fx-need" role="group" aria-label={text} data-testid="fx-need-versions">
      <span className="cap">{text}</span>
      <span className="cap" data-testid="fx-need-have">{saved.length ? tr('ws.wfver.have_one', { list: saved.map(r => r.label + (r.cutoff ? ' · ' + r.cutoff : '')).join(', ') }) : tr('ws.wfver.have_none')}</span>
      {st && st.saveOpen ? (
        <span className="fx-need-btns">
          <button className="btn sm" type="button" onClick={st.saveOpen} title={tr('ws.wfver.save_current_t')} data-testid="fx-need-save">{tr('ws.wfver.save_current')}</button>
          <button className="btn ghost sm" type="button" onClick={st.importNext} title={tr('ws.wfver.import_file_t')} data-testid="fx-need-import">{tr('ws.wfver.import_file')}</button>
        </span>
      ) : null}
    </div>
  );
}
