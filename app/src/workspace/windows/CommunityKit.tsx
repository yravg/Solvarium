// Shared by the Community windows F174-F177: the stylesheet (injected with the chunk), the one client (community/client.js) and its mode,
// the strings hook, icons, avatars, status chips, the mode banner and the repro pack of the open schedule (community/repro.js).
import React, { useState, useEffect, useRef, useCallback } from 'react';
import css from './community.css?inline';
import { injectCss } from './injectCss.ts';
import { getClient } from '../../community/client.js';
import { initials, avatarBg } from '../../community/model.js';
import { buildReproPack } from '../../community/repro.js';
import { APP_VERSION } from '../../version.js';
import { EMOJI, faceOf } from '../../community/reactions.js';
import { STYLES, SKINS, normalizeStyle, tokensOf, directionOf } from '../../dashboard/styles.js';
import { loadStyleFonts } from '../../dashboard/styleFonts.js';
import { bestEffort } from '../../util/safe.js';
import { engineApi } from '../../engine/engineApi.js';

injectCss('com', css);

export type CmTranslator = (k: string, v?: Record<string, unknown>) => string;

export interface CmApi {
  t: (k: string, v?: Record<string, unknown>) => string;
  app?: Record<string, unknown>;
  project: () => { activities?: unknown[] } | null;
  selection: () => string[] | null;
}

export interface CmPerson {
  initials?: string;
  name?: string;
  staff?: boolean;
}

export interface CmPackOpts {
  names?: boolean;
  cal?: boolean;
  res?: boolean;
  cost?: boolean;
  notes?: boolean;
}

export interface CmLook {
  name: string;
  skin: string;
  mode: string;
}

export const useT = (api: CmApi | unknown): CmTranslator => useCallback((k: string, v?: Record<string, unknown>) => (api as CmApi).t('ws.com.' + k, v), [api]);

let connecting: Promise<unknown> | null = null;
/** The client, its mode ('unknown' until /me answers, then server | signedout | offline), the reader and a revision that bumps on every write. */
export function useCommunity() {
  const client = getClient();
  const [rev, setRev] = useState(0);
  useEffect(() => {
    const off = client.onChange(() => setRev(r => r + 1));
    if (client.mode() === 'unknown' && !connecting) connecting = client.connect().finally(() => { connecting = null; });
    return off;
  }, [client]);
  return { client, mode: client.mode(), me: client.me(), rev };
}

/** What an error says to the reader: a write without a server names the server, anything else its message. */
export const errText = (e: unknown, t: CmTranslator): string => {
  const err = e as { code?: string; message?: string } | null | undefined;
  return err && err.code === 'OFFLINE' ? t('need_server') : String((err && err.message) || e);
};

export interface IconProps {
  d: string;
  size?: number;
  color?: string;
  fill?: string;
}

export const Icon = ({ d, size = 16, color, fill }: IconProps) => (
  <svg className="cm-icon" viewBox="0 0 24 24" width={size} height={size} fill={fill || 'none'} stroke={color || 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d={d} /></svg>
);

export function Avatar({ person, size = 28 }: { person?: CmPerson | null; size?: number }) {
  const ini = (person && person.initials) || initials(person && person.name);
  return <span className="cm-av" style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: avatarBg(ini, person && person.staff) }} aria-hidden="true">{ini}</span>;
}

export const StatusChip = ({ status, t, testid }: { status?: string | null; t: CmTranslator; testid?: string }) => (status ? <span className={'cm-chip cm-st-' + status} data-testid={testid}>{t('st_' + status)}</span> : null);

/** The line under the header when nothing can be written: offline (no server here) or signed out. */
export function ModeBanner({ mode, t }: { mode: string; t: CmTranslator }) {
  if (mode !== 'offline' && mode !== 'signedout') return null;
  return <p className="cm-banner" role="status" data-testid="cm-mode">{t(mode === 'signedout' ? 'signedout' : 'offline')}</p>;
}

/** The calc stamp a post carries: app version, engine, calc profile, stamp line, data date. */
export function calcContext(api: CmApi) {
  const app = api.app || {};
  const call = (fn: string): unknown => { try { const f = app[fn]; return typeof f === 'function' ? (f as () => unknown)() : null; } catch { return null; } };
  return { app: APP_VERSION, engine: engineApi.lastEngine || 'js', profile: (call('calcProfile') as string) || 'day', stamp: (call('calcStamp') as string) || '', dataDate: call('gtDataDateIso') };
}

const SCOPE: Record<string, string> = { path: 'driving', sel: 'selection', all: 'whole' };
/** The repro pack (community/repro.js: anonymised unless names is off, hashed) of the open schedule for a scope ('path' | 'sel' | 'all'),
 *  or null without a project or with an empty scope. It solves the pack, so the composer builds it once per change (useMemo). */
export function packOf(api: CmApi, scope: string, opts: CmPackOpts) {
  const project = api.project();
  if (!project || !(project.activities || []).length) return null;
  const ctx = calcContext(api);
  try {
    return buildReproPack(project, { scope: SCOPE[scope] || 'whole', ids: api.selection() || [], anonymise: opts.names !== false, calendars: !!opts.cal, resources: !!opts.res,
      costs: !!opts.cost, notes: !!opts.notes, stamp: ctx.stamp, profile: ctx.profile, engine: ctx.engine });
  } catch { return null; } // an empty selection: no pack
}

export interface ReactionBarProps {
  emoji?: Record<string, number>;
  mine?: string[];
  onToggle: (key: string, on: boolean) => void;
  t: CmTranslator;
  testid?: string;
}

/** Emoji reactions (zzTakeoff style): a pill per face that has a count (pressed when mine) and a smiley button that opens the six faces. */
export function ReactionBar({ emoji = {}, mine = [], onToggle, t, testid }: ReactionBarProps) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node | null)) setOpen(false); };
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, [open]);
  const pick = (k: string) => { setOpen(false); onToggle(k, !mine.includes(k)); };
  return (
    <span className="cm-emos" ref={box} data-testid={testid} onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}>
      {(EMOJI as Array<[string, ...unknown[]]>).filter(([k]) => emoji[k] > 0).map(([k]) => (
        <button key={k} type="button" className="cm-emo" aria-pressed={mine.includes(k)} aria-label={t('react_n', { name: t('emo_' + k), n: emoji[k] })} title={t('emo_' + k)} onClick={() => pick(k)} data-testid={testid + '-' + k}>
          <span aria-hidden="true">{faceOf(k)}</span>{emoji[k]}
        </button>
      ))}
      <button type="button" className="cm-emo add" aria-haspopup="true" aria-expanded={open} aria-label={t('add_reaction')} title={t('add_reaction')} onClick={() => setOpen(o => !o)} data-testid={testid + '-add'}>
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="12" r="8" /><path d="M8 14s1 1.5 3 1.5 3-1.5 3-1.5M8.5 9.5h.01M13.5 9.5h.01M19 3v4M17 5h4" /></svg>
      </button>
      {open ? (
        <span className="cm-emo-pop" role="group" aria-label={t('add_reaction')}>
          {(EMOJI as Array<[string, ...unknown[]]>).map(([k]) => (
            <button key={k} type="button" aria-pressed={mine.includes(k)} aria-label={t('emo_' + k)} title={t('emo_' + k)} onClick={() => pick(k)} data-testid={testid + '-pick-' + k}><span aria-hidden="true">{faceOf(k)}</span></button>
          ))}
        </span>
      ) : null}
    </span>
  );
}

// Community look (owner 2026-11-04): any reader picks one of the uiux styles (Classic, B1 affectUI ... B6 Poster), a skin and light / dark.
// The dashboard's style table (dashboard/styles.js tokensOf) gives the CSS custom properties; community.css maps them onto the .cm classes.
// Kept in this browser only, one short JSON string; every open Community window follows the change.
const LOOK_KEY = 'solvarium.community.look.v1';
const readLook = (): CmLook => { try { return normalizeStyle(JSON.parse(localStorage.getItem(LOOK_KEY) || 'null')) as CmLook; } catch { return normalizeStyle(null) as CmLook; } };
let look: CmLook | null = null;
const lookSubs = new Set<() => void>();
export function useCmLook(): [CmLook, (patch: Partial<CmLook>) => void] {
  const [, bump] = useState(0);
  if (!look) look = readLook();
  useEffect(() => { const f = () => bump(n => n + 1); lookSubs.add(f); return () => { lookSubs.delete(f); }; }, []);
  const set = useCallback((patch: Partial<CmLook>) => {
    look = normalizeStyle({ ...look, ...patch }) as CmLook;
    try { localStorage.setItem(LOOK_KEY, JSON.stringify(look)); } catch (e) { bestEffort('community look: blocked storage, this session only')(e); }
    loadStyleFonts(look);
    lookSubs.forEach(f => f());
  }, []);
  useEffect(() => { loadStyleFonts(look); }, []);
  return [look, set];
}
/** the root props of a Community window: Classic (Solvarium skin, light) keeps today's look and sets nothing */
export function lookProps(l: CmLook): Record<string, unknown> {
  if (l.name === 'classic' && l.skin === 'sol' && l.mode === 'light') return {};
  return { style: tokensOf(l), 'data-cstyle': l.name, 'data-cdir': directionOf(l.name) || (l.name === 'B1' ? 'affect' : 'plain'), 'data-cmode': l.mode };
}
/** the picker on the channel page header: style chips, skin and light / dark */
export function LookPicker({ t }: { t: CmTranslator }) {
  const [l, set] = useCmLook();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node | null)) setOpen(false); };
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, [open]);
  const opts = (STYLES as Array<{ id: string; name: string }>).filter(s => s.id === 'classic' || s.id[0] === 'B');
  return (
    <span className="cm-look" ref={box} onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }}>
      <button type="button" className="cm-btn" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(o => !o)} data-testid="cm-look">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.6 0-1-.8-1.4-.8-2.3 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10.5" cy="7.5" r="1" /><circle cx="15" cy="7.5" r="1" /></svg>
        {t('look')}
      </button>
      {open ? (
        <span className="cm-look-pop" role="group" aria-label={t('look')} data-testid="cm-look-pop">
          <span className="cm-lab">{t('look_style')}</span>
          <span className="cm-look-grid">
            {opts.map(s => (
              <button key={s.id} type="button" className="cm-look-opt" aria-pressed={l.name === s.id} onClick={() => set({ name: s.id })} data-testid={'cm-look-' + s.id} data-sample={s.id}>
                <b>{s.id === 'classic' ? t('look_classic') : s.id}</b><small>{s.id === 'classic' ? t('look_today') : s.name}</small>
              </button>
            ))}
          </span>
          <span className="cm-lab">{t('look_skin')}</span>
          <span className="cm-row" style={{ gap: 4 }}>
            {(SKINS as Array<[string, string]>).map(([id, name]) => <button key={id} type="button" className="cm-chip-btn" aria-pressed={l.skin === id} onClick={() => set({ skin: id })} data-testid={'cm-skin-' + id}>{name}</button>)}
          </span>
          <span className="cm-row" style={{ gap: 4 }}>
            {['light', 'dark'].map(m => <button key={m} type="button" className="cm-chip-btn" aria-pressed={l.mode === m} onClick={() => set({ mode: m })} data-testid={'cm-mode-' + m}>{t('look_' + m)}</button>)}
          </span>
        </span>
      ) : null}
    </span>
  );
}
