// Old UI / New UI switcher (CSP21).
import React from 'react';
import { tr, useLocale } from '../../i18n/index.ts';
import { setUiMode } from '../logic/uiMode.ts';
import type { UiMode } from '../logic/uiMode.ts';
import { useUiMode } from './useUiMode.js';
import './ui-mode.css';

export interface UiModeToggleProps {
  app?: any;
  inMenu?: boolean;
}

export default function UiModeToggle({ app, inMenu = false }: UiModeToggleProps) {
  useLocale();
  const mode = useUiMode();

  const pickMode = (next: UiMode): void => {
    setUiMode(next);
    if (app && app.forceUpdate) app.forceUpdate();
  };

  const control = (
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

  if (inMenu) {
    return (
      <div className="ui-sw-menu-row" data-testid="settings-ui-mode-row">
        <span className="ui-sw-menu-lbl">{tr('ws.ui.toggle_aria')}</span>
        {control}
      </div>
    );
  }

  return control;
}
