// F102 What's new tour: every recorded update grouped by release, with New / Improved / Soon chips, search, a status filter, a Play button per update, a Seen mark and Start tour
// for all of them. The registry is logic/whatsNew.js; the player (spotlight card) is onboarding/UpdatesTour.jsx and runs on the 1km road #5 demo.
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Chip, Btn } from './c07kit.tsx';
import { RELEASES, STATUSES, allEntries, findEntry, filterReleases, unseenCount } from '../logic/whatsNew.js';
import { featureTree } from '../logic/whatsNewTree.js';
import { tabLabelKey } from '../../ids.ts';
import { startTour, jumpTo, useSeen, markAllSeen } from '../../onboarding/UpdatesTour.tsx';
import { APP_VERSION, APP_COMMIT } from '../../version.js';
import { RcpspRlLiveShowcase } from '../../views/OfficialUpdatesShowcase.tsx';

interface WhatsNewPage {
  code: string;
  tab?: string;
  open?: string;
  text?: string;
}

interface WhatsNewEntry {
  id: string;
  code?: string;
  title: string;
  summary: string;
  status: string;
  gap?: string;
  windowId?: string;
  steps: { props?: unknown }[];
  pages?: WhatsNewPage[];
}

interface WhatsNewRelease {
  id: string;
  code?: string;
  title: string;
  date: string;
  entries: WhatsNewEntry[];
}

interface WhatsNewTreeRelease {
  id: string;
  code: string;
  title: string;
  date: string;
  entries: WhatsNewEntry[];
  areas: {
    id: string;
    code: string;
    entries: (WhatsNewEntry & { code: string; pages: WhatsNewPage[] })[];
  }[];
}

export interface F102Api {
  t: (k: string, v?: Record<string, unknown>) => string;
  open: (id: string, props?: unknown) => void;
  app: {
    wsFeature: (id?: string) => { name?: string } | null;
    [k: string]: unknown;
  };
}

export interface F102WindowProps {
  api: F102Api;
  props?: {
    days?: number | null;
    view?: string;
    play?: string;
  };
}

const KIND: Record<string, string> = { new: 'good', improved: 'info', soon: 'warn' };

export default function F102Window({ api, props }: F102WindowProps) {
  const t = useCallback((k: string, v?: Record<string, unknown>) => api.t('ws.wn.' + k, v), [api]);
  const seen: Set<string> = useSeen();
  const [q, setQ] = useState<string>('');
  const [status, setStatus] = useState<string>('all');
  const [days, setDays] = useState<number | null>(null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [view, setView] = useState<string>('list');
  const shown = useMemo<WhatsNewRelease[]>(() => filterReleases(RELEASES, { q, status, days: days as never }) as WhatsNewRelease[], [q, status, days]);
  const flat = shown.flatMap(r => r.entries), unseen = unseenCount(seen);
  const play = (list: WhatsNewEntry[]) => startTour(api.app, list);
  // the New tab opens this window on a period, or on one update to play
  useEffect(() => {
    if (!props) return;
    if ('days' in props) setDays(props.days ?? null);
    if (props.view) setView(props.view);
    const x = props.play && findEntry(props.play) as WhatsNewEntry | null;
    if (x) play([x]);
  }, [props]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (id: string) => setPicked(p => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const sel = flat.filter(x => picked.has(x.id));
  const featureOf = (id?: string) => api.app.wsFeature(id);
  // home-hub HUB-010: an update that opens a window gets Try it here; on Home it opens in the work pane beside this tour
  const canTry = (x: WhatsNewEntry) => x.status !== 'soon' && /^[FU]\d/.test(x.windowId || '') && !!featureOf(x.windowId);
  const tree: WhatsNewTreeRelease[] = view === 'tree' ? featureTree(shown, featureOf) as WhatsNewTreeRelease[] : [];
  const pageName = (p: WhatsNewPage): string => (p.tab ? api.t(tabLabelKey(p.tab)) : (featureOf(p.open) || {}).name || p.open || '');
  const pick = (x: WhatsNewEntry) => <input type="checkbox" checked={picked.has(x.id)} onChange={() => toggle(x.id)} onClick={e => e.stopPropagation()} aria-label={t('pick_of', { name: x.title })} data-testid={'wn-pick-' + x.id} />;
  const topRel = (RELEASES as WhatsNewRelease[])[0] || null;
  const topPlayable = topRel ? (topRel.entries || []).filter(x => x.status !== 'soon') : [];
  const stamp = APP_COMMIT && APP_COMMIT !== 'dev' ? `v${APP_VERSION} · ${String(APP_COMMIT).slice(0, 7)}` : `v${APP_VERSION}`;
  return (
    <div className="c7" data-testid="wn">
      <div className="c7-head">
        <span className="c7-title" data-testid="wn-heading">{t('title')}</span>
        <span className="c7-grow" />
        {unseen ? <Chip kind="info" testid="wn-unseen">{t('unseen', { n: unseen })}</Chip> : null}
        {sel.length ? <Btn onClick={() => play(sel)} data-testid="wn-tour-sel">{t('tour_sel', { n: sel.length })}</Btn> : null}
        <Btn kind="primary" onClick={() => play(flat)} disabled={!flat.length} data-testid="wn-start">{t('start_n', { n: flat.length })}</Btn>
      </div>
      <div className="c7-main">
        {!q && status === 'all' && topRel ? (
          <section className="c7-sec" data-testid="wn-showcase-deck" aria-label={t('sc_badge')} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="c7-row" style={{ flexWrap: 'wrap' }}>
              <Chip kind="good" testid="wn-latest-badge">{t('sc_badge')}</Chip>
              <b>{topRel.title}</b>
              <span className="c7-note">{t('sc_wave_meta', { date: topRel.date, stamp })}</span>
              <span className="c7-grow" />
              <Btn kind="primary" onClick={() => play(topPlayable)} disabled={!topPlayable.length} data-testid="wn-tour-latest">{t('sc_walk_wave', { n: topPlayable.length })}</Btn>
            </div>
            <RcpspRlLiveShowcase app={api.app} />
          </section>
        ) : null}
        {view === 'tree' ? null : <div className="c7-note">{t('lead')}</div>}
        <div className="c7-row">
          <span className="c7-seg" role="radiogroup" aria-label={t('view')} data-testid="wn-view">
            {['tree', 'list'].map(v => (
              <label key={v}><input type="radio" name="wn-view" checked={view === v} onChange={() => setView(v)} data-testid={'wn-v-' + v} />{t('v_' + v)}</label>
            ))}
          </span>
          <span className="c7-seg" role="radiogroup" aria-label={t('c_since')} data-testid="wn-days">
            {([1, 3, 5, 7, null] as (number | null)[]).map(d => (
              <label key={d || 'all'}><input type="radio" name="wn-days" checked={days === d} onChange={() => setDays(d)} data-testid={'wn-d-' + (d || 'all')} />{d ? t(d === 1 ? 'd_1' : 'd_n', { n: d }) : t('d_all')}</label>
            ))}
          </span>
        </div>
        <div className="c7-row">
          <label className="c7-lab" htmlFor="wn-q">{t('search')}</label>
          <input id="wn-q" type="search" value={q} placeholder={t('search_ph')} onChange={e => setQ(e.target.value)} data-testid="wn-q" style={{ flex: 1, minWidth: 160 }} />
          <span className="c7-seg" role="radiogroup" aria-label={t('filter')} data-testid="wn-filter">
            {['all', ...(STATUSES as string[])].map(s => (
              <label key={s}><input type="radio" name="wn-status" checked={status === s} onChange={() => setStatus(s)} data-testid={'wn-f-' + s} />{t('f_' + s)}</label>
            ))}
          </span>
          <Btn onClick={() => markAllSeen((allEntries() as WhatsNewEntry[]).map(x => x.id))} disabled={!unseen} data-testid="wn-markall">{t('mark_all')}</Btn>
        </div>
        <div className="c7-note" role="status" data-testid="wn-count">{t('count', { n: flat.length })}</div>
        {view === 'tree' && shown.length ? (
          <div data-testid="wn-tree" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {tree.map(r => (
              <details open className="c7-sec" key={r.id} data-testid={'wn-n-' + r.id}>
                <summary><span className="c7-note">{r.code}</span> <b>{r.title}</b> <span className="c7-note">{r.date} · {t('count', { n: r.entries.length })}</span></summary>
                {r.areas.map(a => (
                  <details open key={a.id} data-testid={'wn-a-' + r.id + '-' + a.id} style={{ marginLeft: 16 }}>
                    <summary><span className="c7-note">{a.code}</span> <b>{api.t('ws.hdr.g_' + a.id)}</b> <span className="c7-note">({a.entries.length})</span></summary>
                    {a.entries.map(x => (
                      <details key={x.id} open={days != null} data-testid={'wn-t-' + x.id} style={{ marginLeft: 16 }}>
                        <summary><span className="c7-note">{x.code}</span> {x.status !== 'soon' ? pick(x) : null} <Chip kind={KIND[x.status]}>{t('c_' + x.status)}</Chip> {x.title}</summary>
                        <div className="c7-note" style={{ marginLeft: 16 }}>{x.summary}</div>
                        <ul style={{ listStyle: 'none', margin: '4px 0 4px 16px', padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                          {x.pages.map((p, i) => (
                            <li key={p.code} className="c7-row">
                              <span className="c7-note">{p.code}</span>
                              {x.status !== 'soon' ? <Btn onClick={() => jumpTo(api.app, x, p, a.id)} aria-label={t('open_of', { name: pageName(p) })} data-testid={'wn-go-' + x.id + '-' + i}>{pageName(p)}</Btn> : <b>{pageName(p)}</b>}
                              <span className="c7-note" style={{ flex: 1, minWidth: 0 }}>{p.text}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    ))}
                  </details>
                ))}
              </details>
            ))}
          </div>
        ) : shown.length ? shown.map(r => (
          <section className="c7-sec" key={r.id} data-testid={'wn-rel-' + r.id} aria-label={r.title}>
            <h4>{r.title} <span className="c7-note">{r.date}</span></h4>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {r.entries.map(x => (
                <li key={x.id} data-testid={'wn-e-' + x.id} data-seen={seen.has(x.id) ? '1' : '0'} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  {x.status !== 'soon' ? pick(x) : null}
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span className="c7-row">
                      <Chip kind={KIND[x.status]} testid={'wn-chip-' + x.id}>{t('c_' + x.status)}</Chip>
                      <b>{x.title}</b> <span className="c7-note">{x.id} · {t(x.steps.length === 1 ? 'step_1' : 'steps_n', { n: x.steps.length })}</span>
                      {x.status !== 'soon' && !seen.has(x.id) ? <span className="c7-chip info" data-testid={'wn-dot-' + x.id}>{t('dot')}</span> : null}
                    </span>
                    <span className="c7-note" style={{ display: 'block' }}>{x.summary}</span>
                    {x.gap ? <span className="c7-note" style={{ display: 'block' }}>{t('gap', { text: x.gap })}</span> : null}
                  </span>
                  {x.status !== 'soon' && !seen.has(x.id) ? <Btn onClick={() => markAllSeen([x.id])} data-testid={'wn-seen-' + x.id}>{t('mark_seen')}</Btn> : null}
                  <Btn onClick={() => play([x])} aria-label={t('play_of', { name: x.title })} data-testid={'wn-play-' + x.id}>{t('play')}</Btn>
                  {canTry(x) && x.windowId ? <Btn onClick={() => api.open(x.windowId!, x.steps[0].props)} aria-label={api.t('ws.hub.try_here_of', { name: x.title })} data-testid={'wn-try-' + x.id}>{api.t('ws.hub.try_here')}</Btn> : null}
                </li>
              ))}
            </ul>
          </section>
        )) : <div className="c7-note" role="status" data-testid="wn-none">{t('none')}</div>}
      </div>
    </div>
  );
}
