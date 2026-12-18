import React from 'react';
import { tr, useLocale } from '../i18n/index.js';
import { openGlossaryDrawer } from './plannerGlossaryCore.js';
import TermPopover from './TermPopover.jsx';

export default function GlossaryHint({ query, label, guideId, meaning, app = null, testid }) {
  useLocale();
  const tip = tr('ws.ph.gloss.hint_tip', { term: label || query });
  const tid = testid || `gl-hint-${String(query || label || 'term').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  return (
    <TermPopover term={query || label} title={label || query} meaning={meaning} glossary={query || label} guideId={guideId} app={app} testid={tid}>
      <button
        type="button"
        className="gl-hint"
        aria-label={tip}
        data-testid={tid}
        onClick={(e) => {
          e.stopPropagation();
          openGlossaryDrawer({ query: query || label || '' });
        }}
      >
        ?
      </button>
    </TermPopover>
  );
}
