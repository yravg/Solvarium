// U01 Project Window: every screen of the catalog in 17 foldable groups (built ones open as windows, the rest show Planned), search with
// highlight (Enter opens the first hit), favourites (star) and the last 8 opened, drag an entry onto the left rail to pin it,
// the project health strip and a role preview. Model: workspace/logic/projectWindow.js.
import React, { useMemo, useRef, useState, Fragment } from 'react';
import type { KeyboardEvent, SyntheticEvent, DragEvent, ReactElement } from 'react';
import { CATALOG } from '../catalog.js';
import * as P from '../logic/projectWindow.ts';
import { getPins } from '../logic/pins.js';
import { ROLES } from '../registry.js';
import { unsavedEdits } from '../shell/adapter.js';
import { problemsOf } from '../shell/problemsFeed.ts';
import * as PB from '../logic/problems.ts';
import { Icon as RawIcon } from '../icons.jsx';
import { TI } from '../shell/treeIcons.tsx';
import { SideNav, Segmented } from '../../design/ui';
import css from './w1win.css?inline';
import { injectCss } from './injectCss.ts';

const Icon = RawIcon as unknown as (p: { n: string; s?: number; fill?: boolean; style?: unknown }) => ReactElement | null;

injectCss('w1win', css);

interface PwEntry {
  id: string;
  name: string;
  long: string;
  state: 'available' | 'new' | 'gated' | 'planned';
  openable: boolean;
  described: boolean;
  reason?: string;
  hotkey?: string;
}

interface PwHit {
  entry: PwEntry;
  score: number;
  hl?: unknown;
}

interface PwGroup {
  id: string;
  icon: string;
  entries: PwEntry[];
}

interface ShellInfo {
  code?: string;
  name: string;
  version?: string;
  dataDate?: string;
  start?: string;
  stamp?: string;
  dirty?: boolean;
}

interface U01Prefs {
  get: <T>(k: string, fallback: T) => T;
  set: (k: string, val: unknown) => void;
}

interface U01Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  role: () => string;
  prefs: (id: string) => U01Prefs;
  open: (id: string, props?: unknown, mode?: unknown) => void;
  app: {
    wsFeatures: () => unknown[];
    wsShellInfo: () => ShellInfo;
    [k: string]: unknown;
  };
}

const STATES = ['all', 'available', 'new', 'gated', 'planned'] as const;

function Name({ text, hl }: { text: string; hl?: unknown }) {
  return <>{(P.splitHl(text, hl) as Array<{ hl?: boolean; t: string }>).map((p, i) => (p.hl ? <mark key={i}>{p.t}</mark> : <Fragment key={i}>{p.t}</Fragment>))}</>;
}

export default function U01Window({ api, win }: { api: U01Api; win: { focused?: boolean } }) {
  const app = api.app, t = api.t, prefs = api.prefs('U01');
  const [q, setQ] = useState('');
  const [show, setShow] = useState<string>('all');
  const [preview, setPreview] = useState<string | null>(null);
  const [favs, setFavs] = useState<string[]>(() => prefs.get<string[]>('favs', []));
  const [shut, setShut] = useState<Record<string, boolean>>(() => prefs.get<Record<string, boolean>>('shut', {}));
  const [only, setOnly] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const role = api.role(), viewAs = preview || role;
  const features = app.wsFeatures();
  const entries = useMemo<PwEntry[]>(() => P.buildEntries(CATALOG, features, viewAs), [features.length, viewAs]);
  const byId = useMemo(() => new Map(entries.map(e => [e.id, e])), [entries]);
  const hits: PwHit[] = P.searchEntries(P.filterState(entries, show), q);
  const hitIds = new Map(hits.map(h => [h.entry.id, h]));
  const groups = (P.pwGroups(entries) as PwGroup[]).map(g => ({ ...g, name: t('ws.tree.g_' + g.id), list: g.entries.filter(e => hitIds.has(e.id)) }));
  const first: PwEntry | null = q ? P.firstOpenable(hits) : null;
  const counts = P.counts(entries) as Record<string, number>;
  const recent = (prefs.get<string[]>('recent', []) || []).filter(id => byId.has(id));
  const info = app.wsShellInfo(), edits = unsavedEdits(app), pc = PB.counts(problemsOf(app as never));

  const open = (e: PwEntry | null | undefined, ev: SyntheticEvent) => { if (e && e.openable) api.open(e.id, undefined, P.openMode(ev)); };
  const fold = (id: string) => { const next = { ...shut, [id]: !shut[id] }; setShut(next); prefs.set('shut', next); };
  const star = (id: string) => { const next: string[] = P.toggleFav(favs, id); setFavs(next); prefs.set('favs', next); };
  const reason = (e: PwEntry) => {
    if (e.state === 'planned') return t('ws.pw.reason_planned');
    const m = /needs the (\w+) role/.exec(e.reason || '');
    return m ? t('ws.pw.needs_role', { role: t('ws.pw.role_' + m[1]) }) : (e.reason || '');
  };
  const onKey = (ev: KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === 'Enter' && first) { ev.preventDefault(); open(first, ev); }
    else if (ev.key === 'Escape' && q) { ev.preventDefault(); ev.stopPropagation(); setQ(''); }
  };
  const dragStart = (ev: DragEvent, e: PwEntry) => {
    ev.dataTransfer.setData('application/x-ws-feature', e.id);
    ev.dataTransfer.setData('text/plain', e.id);
    ev.dataTransfer.effectAllowed = 'copy';
    getPins().setDragging(e.id);
  };
  const dragEnd = () => getPins().setDragging(null);
  const chip = (id: string) => {
    const e = byId.get(id);
    if (!e) return null;
    return (
      <button type="button" key={id} className="pw-chip" disabled={!e.openable} title={e.openable ? t('ws.pw.open_title', { name: e.name }) : reason(e)} onClick={(ev) => open(e, ev)} data-testid={'pw-chip-' + id}>
        {favs.includes(id) ? <span className="st"><Icon n="star" s={11} fill /></span> : null}<span className="nm">{e.name}</span><span className="fid">{e.id}</span>
      </button>
    );
  };
  const favIds = favs.filter(id => byId.has(id));
  const navLabel = (name: string, n: number) => <><span className="gn">{name}</span><small>{n}</small></>;
  const navItems = [{ heading: t('ws.pw.groups') }, { value: '', label: navLabel(t('ws.pw.all_groups'), hits.length), testid: 'pw-nav-all' },
    ...groups.map(g => ({ value: g.id, label: navLabel(g.name, g.list.length), title: g.name, icon: <TI n={g.icon} s={16} />, testid: 'pw-nav-' + g.id }))];

  return (
    <div className="pw" data-testid="pw">
      <div className="pw-health" data-testid="pw-health">
        <span className="code">{info.code || info.name}</span>
        {info.code ? <span className="nm">{info.name}</span> : null}
        <span className="tag" data-testid="pw-version">{info.version || t('ws.pw.no_version')}</span>
        <span><span className="k">{info.dataDate ? t('ws.pw.data_date') : t('ws.pw.start')}</span><span className="v">{info.dataDate || info.start}</span></span>
        <span style={{ minWidth: 0, display: 'flex', alignItems: 'baseline' }}><span className="k">{t('ws.pw.calculated')}</span><span className="stamp" title={info.stamp} data-testid="pw-stamp">{info.stamp}</span></span>
        <span className="sp" />
        <span className={'dirty' + (info.dirty ? ' on' : '')} data-testid="pw-dirty"><i />{info.dirty ? t('ws.pw.unsaved') : t('ws.pw.saved')}{info.dirty && edits ? ' \u00b7 ' + t('ws.pw.n_edits', { n: edits }) : ''}</span>
        <span data-testid="pw-warnings" className={pc.warn + pc.error ? 'dirty on' : 'dirty'}><i />{t('ws.pw.n_warnings', { n: pc.warn + pc.error })}</span>
        <span><span className="k">{t('ws.pw.role')}</span><span className="tag" data-testid="pw-role">{t('ws.pw.role_' + role)}</span></span>
      </div>

      <div className="pw-tools">
        <label className="pw-search">
          <Icon n="search" s={15} style={{ color: 'var(--muted)', flex: 'none' }} />
          <input ref={inputRef} autoFocus={win.focused} value={q} onChange={e => setQ(e.target.value)} onKeyDown={onKey} placeholder={t('ws.pw.search_ph')} aria-label={t('ws.pw.search_ph')} data-testid="pw-search" />
          {q ? <span className="cnt" data-testid="pw-count">{t('ws.pw.matches', { n: hits.length })}{first ? ' · ' + t('ws.pw.enter_hint') : ''}</span> : null}
        </label>
        <span className="pw-lbl">{t('ws.pw.show')}</span>
        <Segmented label={t('ws.pw.show')} value={show} onChange={setShow} items={STATES.map(s => ({ value: s, label: <>{t('ws.pw.' + s)} <b>{s === 'all' ? counts.total : counts[s]}</b></>, testid: 'pw-show-' + s }))} />
        <span className="pw-lbl">{t('ws.pw.preview_as')}</span>
        <Segmented label={t('ws.pw.preview_as')} value={viewAs} onChange={(r: string) => setPreview(r === role ? null : r)} items={(ROLES as string[]).map(r => ({ value: r, label: t('ws.pw.role_' + r), testid: 'pw-role-' + r }))} />
      </div>
      {preview ? <div className="pw-preview-note" data-testid="pw-preview-note">{t('ws.pw.preview_note', { role: t('ws.pw.role_' + preview), me: t('ws.pw.role_' + role) })}</div> : null}

      <div className="pw-main">
        <div className="pw-nav">
          <div className="pw-strip" data-testid="pw-favs"><span className="pw-lbl">{t('ws.pw.favourites')}</span>{favIds.length ? favIds.map(chip) : <span className="pw-empty">{t('ws.pw.fav_empty')}</span>}</div>
          <div className="pw-strip" data-testid="pw-recent"><span className="pw-lbl">{t('ws.pw.recent')}</span>{recent.length ? recent.map(chip) : <span className="pw-empty">{t('ws.pw.recent_empty')}</span>}</div>
          <SideNav label={t('ws.pw.groups')} items={navItems} value={q ? '' : only} onChange={(v: string) => { setOnly(v); setQ(''); }} />
        </div>
        <div className="pw-list">
          {q && !hits.length ? <div className="pw-none" data-testid="pw-none">{t('ws.pw.none', { q })}</div> : null}
          <div className="pw-grid" data-testid="pw-grid">
            {groups.map(g => {
              // a search reaches across every group and through folds, so Enter never opens a row the user cannot see
              if (!g.list.length || (only && !q && only !== g.id)) return null;
              const list = q ? [...g.list].sort((a, b) => (hitIds.get(b.id)?.score ?? 0) - (hitIds.get(a.id)?.score ?? 0)) : g.list;
              const isOpen = !!q || !shut[g.id];
              return (
                <section className="pw-cat" key={g.id} data-testid={'pw-cat-' + g.id} aria-label={g.name}>
                  <button type="button" className="pw-gh" aria-expanded={isOpen ? 'true' : 'false'} disabled={!!q} title={g.name} onClick={() => fold(g.id)} data-testid={'pw-fold-' + g.id}>
                    <span className="sg" aria-hidden="true">{isOpen ? '\u2212' : '+'}</span><TI n={g.icon} s={16} /><span className="gn">{g.name}</span><span className="n">{list.length}</span>
                  </button>
                  {isOpen ? list.map(e => {
                    const h = hitIds.get(e.id), fav = favs.includes(e.id);
                    return (
                      <div className="pw-row" key={e.id}>
                        <button type="button" className={'pw-ent' + (e.openable ? '' : ' off') + (first && first.id === e.id ? ' sel' : '')} data-testid={'pw-entry-' + e.id} data-state={e.state}
                          aria-disabled={e.openable ? 'false' : 'true'} title={e.openable ? e.long + ' \u00b7 ' + t('ws.pw.open_modes') : reason(e)} onClick={(ev) => open(e, ev)}
                          onKeyDown={ev => { if (ev.key === ' ' && e.described) { ev.preventDefault(); star(e.id); } }} onKeyUp={ev => { if (ev.key === ' ') ev.preventDefault(); }}
                          draggable={!!e.described} onDragStart={ev => dragStart(ev, e)} onDragEnd={dragEnd}>
                          <TI n={P.pwIcon(e.id) || g.icon} s={16} />
                          <span className="nm"><Name text={e.name} hl={h && h.hl} /></span>
                          <span className={'dot ' + e.state} />
                          {e.state === 'new' ? <span className="tagnew">{t('ws.pw.tag_new')}</span> : null}
                          {e.state === 'planned' ? <span className="fid">{t('ws.pw.planned').toLowerCase()}</span> : null}
                          {e.hotkey ? <span className="ky">{e.hotkey}</span> : null}
                          <span className="fid">{e.id}</span>
                          {e.state !== 'planned' && !e.openable ? <span className="why">{reason(e)}</span> : null}
                        </button>
                        {e.described ? (
                          <button type="button" className={'pw-star' + (fav ? ' on' : '')} aria-pressed={fav ? 'true' : 'false'} title={fav ? t('ws.pw.unstar') : t('ws.pw.star')} aria-label={(fav ? t('ws.pw.unstar') : t('ws.pw.star')) + ': ' + e.name}
                            onClick={() => star(e.id)} data-testid={'pw-star-' + e.id}><Icon n="star" s={13} fill={fav} /></button>
                        ) : <span className="pw-star-gap" />}
                      </div>
                    );
                  }) : null}
                </section>
              );
            })}
          </div>
        </div>
      </div>

      <div className="pw-foot" data-testid="pw-foot">
        <b>{t('ws.pw.foot_total', { n: counts.total })}</b>
        <span className="c"><i />{t('ws.pw.foot_available', { n: counts.available })}</span>
        <span className="c"><i className="new" />{t('ws.pw.foot_new', { n: counts.new })}</span>
        <span className="c"><i className="gated" />{t('ws.pw.foot_gated', { n: counts.gated })}</span>
        <span className="c"><i className="planned" />{t('ws.pw.foot_planned', { n: counts.planned })}</span>
        <span className="sp" />
        <span>{t('ws.pw.foot_hint')}</span>
        <button type="button" className="btn sm" onClick={() => api.open('U02')} data-testid="pw-customise"><Icon n="windows" s={12} style={{ verticalAlign: '-2px', marginRight: 5 }} />{t('ws.pw.customise')}</button>
      </div>
    </div>
  );
}
