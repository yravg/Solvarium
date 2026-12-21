// Old UI / New UI header switcher (CSP21); interface opinions go through the status bar's Feedback button (F204), which tags each note with the active interface version.
// Default is 'old'; preference persists per user in localStorage['solv.uiMode.v1'].
import React from 'react';
import { tr, useLocale } from '../../i18n/index.js';
import { setUiMode } from '../logic/uiMode.js';
import { useUiMode } from './useUiMode.js';
import './ui-mode.css';

export default function UiModeToggle({ app }) {
  useLocale();
  const mode = useUiMode();

  const pickMode = (next) => {
    setUiMode(next);
    if (app && app.forceUpdate) app.forceUpdate();
  };

  return (
    <span className="ui-sw" data-testid="ui-mode-toggle" data-feature="CSP21" title={tr('ws.ui.toggle_tip')}>
      <span className="ui-sw-seg" role="group" aria-label={tr('ws.ui.toggle_aria')}>
        <button
          type="button"
          className={'ui-sw-b' + (mode === 'old' ? ' on' : '')}
          data-testid="ui-mode-old"
          aria-pressed={mode === 'old' ? 'true' : 'false'}
          onClick={() => pickMode('old')}
        >
          {tr('ws.ui.old_ui')}
        </button>
        <button
          type="button"
          className={'ui-sw-b' + (mode === 'new' ? ' on' : '')}
          data-testid="ui-mode-new"
          aria-pressed={mode === 'new' ? 'true' : 'false'}
          onClick={() => pickMode('new')}
        >
          {tr('ws.ui.new_ui')}
        </button>
      </span>
    </span>
  );
}
