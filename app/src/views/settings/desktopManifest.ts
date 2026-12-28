export type DesktopUpdaterMode = 'off' | 'signed' | 'manifest';

export type DesktopUpdaterState =
  | 'idle'
  | 'current'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'installing'
  | 'offline'
  | 'error';

export interface DesktopUpdateLatest {
  version: string;
  tag?: string | null;
  published_at?: string | null;
  release_notes_url?: string | null;
  download_url?: string | null;
  asset_name?: string | null;
  size?: number | null;
}

export interface DesktopUpdatePayload {
  enabled: boolean;
  mode?: DesktopUpdaterMode;
  canInstall?: boolean;
  current?: string;
  platform?: string;
  state: DesktopUpdaterState | string;
  error?: string | null;
  latest?: DesktopUpdateLatest | null;
}

export interface DesktopDecisionLike {
  kind: 'desktop' | 'web' | 'none';
  state?: string;
  version?: string;
  from?: string;
  error?: string | null;
  mode?: DesktopUpdaterMode;
  canInstall?: boolean;
  downloadUrl?: string | null;
  releaseNotesUrl?: string | null;
  assetName?: string | null;
}

export interface DesktopPrimaryAction {
  kind: 'api' | 'link';
  action?: 'download' | 'install' | 'check';
  href?: string;
  labelKey: string;
}

export function safeExternalUpdateUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return parsed.toString();
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '[::1]')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isManifestMode(u: DesktopDecisionLike | null | undefined): boolean {
  if (!u || u.kind !== 'desktop') return false;
  return u.mode === 'manifest' || u.canInstall === false;
}

export function desktopPrimaryAction(u: DesktopDecisionLike | null | undefined): DesktopPrimaryAction | null {
  if (!u || u.kind !== 'desktop') return null;
  if (isManifestMode(u)) {
    if (u.state === 'available') {
      const href = safeExternalUpdateUrl(u.downloadUrl) || safeExternalUpdateUrl(u.releaseNotesUrl);
      if (href) return { kind: 'link', href, labelKey: 'ws.set.upd_download' };
      return null;
    }
    if (u.state === 'error' || u.state === 'offline') {
      return { kind: 'api', action: 'check', labelKey: 'desk.upd.retry' };
    }
    return null;
  }
  if (u.state === 'available') return { kind: 'api', action: 'download', labelKey: 'ws.set.upd_now' };
  if (u.state === 'ready') return { kind: 'api', action: 'install', labelKey: 'ws.set.upd_restart' };
  if (u.state === 'error') return { kind: 'api', action: 'check', labelKey: 'desk.upd.retry' };
  return null;
}

export function desktopUpdateStatus(
  s: { checking?: boolean; checkedAt?: number | null; desktop?: DesktopUpdatePayload | null; health?: { commit?: string } | null },
  u: DesktopDecisionLike,
  formatTime: (ms: number) => string,
): { key: string; vars?: Record<string, string> } {
  if (s.checking) return { key: 'ws.set.upd_checking' };
  if (u.kind === 'desktop') return { key: 'ws.set.upd_available', vars: { v: u.version || '' } };
  if (u.kind === 'web') return { key: 'ws.set.upd_web' };
  if (s.desktop && s.desktop.enabled && s.desktop.state === 'offline') {
    return { key: 'ws.set.upd_offline' };
  }
  if (s.desktop && s.desktop.enabled && s.desktop.state === 'error') {
    return { key: 'desk.upd.error', vars: { e: s.desktop.error || '' } };
  }
  if (!s.checkedAt) return { key: 'ws.set.upd_unknown' };
  if ((s.desktop && s.desktop.enabled) || (s.health && s.health.commit)) {
    return { key: 'ws.set.upd_latest', vars: { time: formatTime(s.checkedAt) } };
  }
  return { key: 'ws.set.upd_nosource' };
}
