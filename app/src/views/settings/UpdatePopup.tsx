// Update available (CH14, CHS-290 / CHS-296): the desktop app's pop-up (Later, Update now, then Restart now) and the web build's quiet
// "New version ready · Reload" banner. Reload waits while edits are not saved yet. Later hides it for that version (desktop) or build (web);
// the dot on Settings › Updates & licences stays. Replaces desktop/UpdateNotice.jsx (same sidecar calls, same desk.upd.* wording).
import { useEffect } from 'react';
import type { ReactElement } from 'react';
import { addStrings, tr, useLocale } from '../../i18n/index.js';
import desk from '../../i18n/ws/desk.json' with { type: 'json' };
import strings from '../../i18n/ws/settings.json' with { type: 'json' };
import { useUpdates, start, act, later } from './updates.ts';
import { desktopPrimaryAction } from './desktopManifest.ts';
import { Ic } from './parts.tsx';
import { openSettings, bridgeSettingsOpen } from './open.js';
import './settings.css';
addStrings(desk); addStrings(strings);

export interface UpdatePopupApp {
  histInfo?: () => { unsaved?: number };
  setState?: (patch: Record<string, unknown>) => void;
  [key: string]: unknown;
}

export interface UpdatePopupProps {
  app: UpdatePopupApp;
}

export default function UpdatePopup({ app }: UpdatePopupProps): ReactElement | null {
  useLocale();
  useEffect(start, []);
  useEffect(() => bridgeSettingsOpen(app) as (() => void) | undefined, [app]); // always mounted: also opens Settings for 'solv:settings-open' (openSkillLab, Quality links)
  const { u } = useUpdates();
  if (u.kind === 'desktop' && u.popup) {
    const busy = u.state === 'downloading' || u.state === 'installing';
    const primary = desktopPrimaryAction(u);
    const texts: Record<string, string> = {
      available: tr('ws.set.upd_have', { c: u.from }),
      downloading: tr('desk.upd.downloading', { v: u.version }),
      ready: tr('desk.upd.ready', { v: u.version }),
      installing: tr('desk.upd.installing'),
      error: tr('desk.upd.error', { e: u.error || '' }),
    };
    const text = texts[u.state];
    return (
      <div
        className="s-upd s-toast"
        role="dialog"
        aria-labelledby="s-upd-h"
        data-testid="update-popup"
        data-state={u.state}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) later(u);
        }}
      >
        <h4 id="s-upd-h">{tr('ws.set.upd_title', { v: u.version })}</h4>
        <div className="s-mu" aria-live="polite">{text}</div>
        <div className="s-acts end">
          {!busy ? <button type="button" className="s-bt" data-testid="update-later" onClick={() => later(u)}>{tr('desk.upd.later')}</button> : null}
          <button type="button" className="s-bt" data-testid="update-settings" onClick={() => openSettings(app, 'updates')}>{tr('ws.set.upd_details')}</button>
          {primary && primary.kind === 'link' && primary.href ? (
            <a className="s-bt pri" data-testid="update-now" href={primary.href} target="_blank" rel="noopener noreferrer">{tr(primary.labelKey)}</a>
          ) : null}
          {primary && primary.kind === 'api' && primary.action ? (
            <button type="button" className="s-bt pri" data-testid="update-now" onClick={() => act(primary.action!)}>{tr(primary.labelKey)}</button>
          ) : null}
        </div>
      </div>
    );
  }
  if (u.kind === 'web' && u.banner) {
    const unsaved = app.histInfo ? app.histInfo().unsaved || 0 : 0;
    return (
      <div className="s-upd s-quiet" role="status" data-testid="update-banner">
        <Ic n="refresh" s={14} />
        <span>{tr('ws.set.upd_web')}</span>
        <button
          type="button"
          className="s-bt pri sm"
          data-testid="update-reload"
          disabled={unsaved > 0}
          title={unsaved > 0 ? tr('ws.set.upd_wait_save') : undefined}
          onClick={() => window.location.reload()}
        >
          {tr('ws.set.upd_reload')}
        </button>
        <button type="button" className="s-bt gh sm" data-testid="update-later" aria-label={tr('desk.upd.later')} onClick={() => later(u)}>×</button>
      </div>
    );
  }
  return null;
}
