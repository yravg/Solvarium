// Shared by the Community windows F174-F177: the stylesheet (injected with the chunk), the one client (community/client.js) and its mode,
// the strings hook, icons, avatars, status chips, the mode banner and the repro pack of the open schedule (community/repro.js).
import React from 'react';
import css from './community.css?inline';
import { injectCss } from './injectCss.js';
import { getClient } from '../../community/client.js';
import { initials, avatarBg } from '../../community/model.js';
import { buildReproPack } from '../../community/repro.js';
import { APP_VERSION } from '../../version.js';
import { engineApi } from '../../engine/engineApi.js';

injectCss('com', css);

export const useT = (api) => React.useCallback((k, v) => api.t('ws.com.' + k, v), [api]);

let connecting = null;
/** The client, its mode ('unknown' until /me answers, then server | signedout | offline), the reader and a revision that bumps on every write. */
export function useCommunity() {
  const client = getClient();
  const [rev, setRev] = React.useState(0);
  React.useEffect(() => {
    const off = client.onChange(() => setRev(r => r + 1));
    if (client.mode() === 'unknown' && !connecting) connecting = client.connect().finally(() => { connecting = null; });
    return off;
  }, [client]);
  return { client, mode: client.mode(), me: client.me(), rev };
}

/** What an error says to the reader: a write without a server names the server, anything else its message. */
export const errText = (e, t) => (e && e.code === 'OFFLINE' ? t('need_server') : String((e && e.message) || e));

export const Icon = ({ d, size = 16 }) => (
  <svg className="cm-icon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={d} /></svg>
);

export function Avatar({ person, size = 28 }) {
  const ini = (person && person.initials) || initials(person && person.name);
  return <span className="cm-av" style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: avatarBg(ini, person && person.staff) }} aria-hidden="true">{ini}</span>;
}

export const StatusChip = ({ status, t, testid }) => (status ? <span className={'cm-chip cm-st-' + status} data-testid={testid}>{t('st_' + status)}</span> : null);

/** The line under the header when nothing can be written: offline (no server here) or signed out. */
export function ModeBanner({ mode, t }) {
  if (mode !== 'offline' && mode !== 'signedout') return null;
  return <p className="cm-banner" role="status" data-testid="cm-mode">{t(mode === 'signedout' ? 'signedout' : 'offline')}</p>;
}

/** The calc stamp a post carries: app version, engine, calc profile, stamp line, data date. */
export function calcContext(api) {
  const app = api.app || {};
  const call = (fn) => { try { return typeof app[fn] === 'function' ? app[fn]() : null; } catch { return null; } };
  return { app: APP_VERSION, engine: engineApi.lastEngine || 'js', profile: call('calcProfile') || 'day', stamp: call('calcStamp') || '', dataDate: call('gtDataDateIso') };
}

const SCOPE = { path: 'driving', sel: 'selection', all: 'whole' };
/** The repro pack (community/repro.js: anonymised unless names is off, hashed) of the open schedule for a scope ('path' | 'sel' | 'all'),
 *  or null without a project or with an empty scope. It solves the pack, so the composer builds it once per change (useMemo). */
export function packOf(api, scope, opts) {
  const project = api.project();
  if (!project || !(project.activities || []).length) return null;
  const ctx = calcContext(api);
  try {
    return buildReproPack(project, { scope: SCOPE[scope] || 'whole', ids: api.selection() || [], anonymise: opts.names !== false, calendars: !!opts.cal, resources: !!opts.res,
      costs: !!opts.cost, notes: !!opts.notes, stamp: ctx.stamp, profile: ctx.profile, engine: ctx.engine });
  } catch { return null; } // an empty selection: no pack
}
