// Settings › Updates & licences (CH14, CHS-291 / 292 / 295 / 296): the version of this install, Check for updates (desktop sidecar or the
// server's /health), the update state with its one action, the release notes this build carries and What's new, the Solvarium licence
// (window F97) and the third-party notices. No update channel or automatic-download switch: the desktop updater has neither yet.
import { useState } from 'react';
import type { ReactElement } from 'react';
import { tr } from '../../i18n/index.js';
import { APP_VERSION, APP_COMMIT } from '../../version.js';
import { RELEASES } from '../../help/notes.ts';
import type { ReleaseEntry } from '../../help/notes.ts';
import { latestRelease } from '../../help/releases.ts';
import orcaNotice from '../../../../NOTICE-ai-capabilities.md?raw';
import marksNotice from './marks/NOTICE.md?raw';
import { useUpdates, check, act } from './updates.ts';
import { desktopPrimaryAction, desktopUpdateStatus, safeExternalUpdateUrl } from './desktopManifest.ts';
import { Banner, Card, Row } from './parts.tsx';

export interface UpdatesPageApp {
  histInfo?: () => { unsaved?: number };
  wsOpen: (screenId: string) => void;
}

export interface UpdatesPageProps {
  app: UpdatesPageApp;
}

const hhmm = (t: number): string => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function UpdatesPage({ app }: UpdatesPageProps): ReactElement {
  const s = useUpdates();
  const u = s.u;
  const [notices, setNotices] = useState(false);
  const rel = latestRelease(RELEASES) as ReleaseEntry | null;
  const items = rel ? rel.sections.flatMap((x) => x.items).slice(0, 4).map((x) => x.replace(/\*\*/g, '')) : [];
  const statusInfo = desktopUpdateStatus(s, u, hhmm);
  const status = tr(statusInfo.key, statusInfo.vars);
  const primary = desktopPrimaryAction(u);
  const releaseNotesHref = u.kind === 'desktop' ? safeExternalUpdateUrl(u.releaseNotesUrl) : null;
  const unsaved = app.histInfo ? app.histInfo().unsaved || 0 : 0;
  return (
    <>
      {u.kind === 'desktop' && u.state === 'ready' ? (
        <Banner icon="refresh" testid="settings-upd-ready">
          <span><b>{tr('ws.set.upd_ready_b', { v: u.version })}</b> {tr('ws.set.upd_ready')}</span>
          <span className="s-sp" />
          <button type="button" className="s-bt pri sm" onClick={() => act('install')}>{tr('ws.set.upd_restart')}</button>
        </Banner>
      ) : null}
      {u.kind === 'desktop' && u.state === 'available' && primary && primary.kind === 'link' && primary.href ? (
        <Banner icon="refresh" testid="settings-upd-manifest">
          <span><b>{tr('ws.set.upd_available', { v: u.version })}</b> {tr('ws.set.upd_have', { c: u.from })}</span>
          <span className="s-sp" />
          {releaseNotesHref ? <a className="s-bt sm" href={releaseNotesHref} target="_blank" rel="noopener noreferrer">{tr('ws.set.r_up_notes')}</a> : null}
          <a className="s-bt pri sm" data-testid="settings-upd-download-link" href={primary.href} target="_blank" rel="noopener noreferrer">{tr(primary.labelKey)}</a>
        </Banner>
      ) : null}
      {u.kind === 'web' ? (
        <Banner icon="refresh" testid="settings-upd-web">
          <span><b>{tr('ws.set.upd_web')}</b> {tr('ws.set.upd_web_d')}</span>
          <span className="s-sp" />
          <button type="button" className="s-bt pri sm" disabled={unsaved > 0} title={unsaved > 0 ? tr('ws.set.upd_wait_save') : undefined} onClick={() => window.location.reload()}>{tr('ws.set.upd_reload')}</button>
        </Banner>
      ) : null}
      <Card title={tr('ws.set.c_solvarium')} testid="settings-upd">
        <Row t={tr('ws.set.r_up_version')} d={APP_VERSION + ' · ' + APP_COMMIT} srow="up_version">
          <span className="s-mu" role="status" data-testid="settings-upd-status">{status}</span>
        </Row>
        <Row t={tr('ws.set.r_up_check')} d={tr('ws.set.rd_up_check')} srow="up_check">
          {u.kind === 'desktop' && u.state === 'available' && primary && primary.kind === 'api' ? (
            <button type="button" className="s-bt pri" data-testid="settings-upd-download" onClick={() => act('download')}>{tr('ws.set.upd_now')}</button>
          ) : null}
          {u.kind === 'desktop' && u.state === 'available' && primary && primary.kind === 'link' && primary.href ? (
            <a className="s-bt pri" data-testid="settings-upd-download" href={primary.href} target="_blank" rel="noopener noreferrer">{tr(primary.labelKey)}</a>
          ) : null}
          {u.kind === 'desktop' && u.state === 'error' ? <span className="s-ind bad" role="alert">{tr('desk.upd.error', { e: u.error || '' })}</span> : null}
          <button type="button" className="s-bt" disabled={s.checking} data-testid="settings-upd-check" onClick={() => check({ user: true })}>{tr('ws.set.r_up_check')}</button>
        </Row>
        <Row t={tr('ws.set.r_up_notes')} d={tr('ws.set.rd_up_notes')} srow="up_notes">
          <button type="button" className="s-bt sm" data-testid="settings-upd-whatsnew" onClick={() => app.wsOpen('F102')}>{tr('ws.set.open_whatsnew')}</button>
        </Row>
        {items.length && rel ? (
          <div className="s-res" data-testid="settings-upd-notes">
            <small>{tr('ws.set.upd_in', { v: rel.version })}</small>
            <ul className="s-ul">{items.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        ) : null}
      </Card>
      <Card title={tr('ws.set.c_licences')} testid="settings-licences">
        <Row t={tr('ws.set.r_up_licence')} d={tr('ws.set.rd_up_licence')} srow="up_licence">
          <button type="button" className="s-bt" data-testid="settings-licence" onClick={() => app.wsOpen('F97')}>{tr('ws.set.manage')}</button>
        </Row>
        <Row t={tr('ws.set.r_up_notices')} d={tr('ws.set.rd_up_notices')} srow="up_notices">
          <button type="button" className="s-bt" aria-expanded={notices ? 'true' : 'false'} aria-controls="s-notices" data-testid="settings-notices" onClick={() => setNotices((n) => !n)}>{notices ? tr('ws.set.close') : tr('ws.set.view_notices')}</button>
        </Row>
        {notices ? (
          <div id="s-notices" className="s-res" data-testid="settings-notices-body">
            {[orcaNotice, marksNotice].map((t, i) => <pre key={i} className="s-pre">{t.trim()}</pre>)}
          </div>
        ) : null}
      </Card>
    </>
  );
}
