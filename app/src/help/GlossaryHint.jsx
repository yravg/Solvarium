import React from 'react';
import { openGlossaryDrawer } from './plannerGlossaryCore.js';

export default function GlossaryHint({ query, label, testid }) {
  const tip = `Open glossary: ${label || query}`;
  return (
    <button
      type="button"
      className="gl-hint"
      aria-label={tip}
      title={tip}
      data-testid={testid || `gl-hint-${String(query || label || 'term').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
      onClick={(e) => {
        e.stopPropagation();
        openGlossaryDrawer({ query: query || label || '' });
      }}
    >
      ?
    </button>
  );
}
