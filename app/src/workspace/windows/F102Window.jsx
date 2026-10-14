// F102 What's new tour: every recorded update grouped by release, with New / Improved / Soon chips, search, a status filter, a Play button per update, a Seen mark and Start tour
// for all of them. The registry is logic/whatsNew.js; the player (spotlight card) is onboarding/UpdatesTour.jsx and runs on the 1km road #5 demo.
import React from 'react';
import { Chip, Btn } from './c07kit.jsx';
import { RELEASES, STATUSES, allEntries, filterReleases, unseenCount } from '../logic/whatsNew.js';
import { startTour, useSeen, markAllSeen } from '../../onboarding/UpdatesTour.jsx';

const KIND = { new: 'good', improved: 'info', soon: 'warn' };

export default function F102Window({ api }) {
  const t = React.useCallback((k, v) => api.t('ws.wn.' + k, v), [api]);
  const seen = useSeen();
  const [q, setQ] = React.useState(''), [status, setStatus] = React.useState('all');
  const shown = React.useMemo(() => filterReleases(RELEASES, { q, status }), [q, status]);
  const flat = shown.flatMap(r => r.entries), unseen = unseenCount(seen);
  const play = (list) => startTour(api.app, list);
  return (
    <div className="c7" data-testid="wn">
      <div className="c7-head">
        <span className="c7-title" data-testid="wn-heading">{t('title')}</span>
        <span className="c7-grow" />
        {unseen ? <Chip kind="info" testid="wn-unseen">{t('unseen', { n: unseen })}</Chip> : null}
        <Btn kind="primary" onClick={() => play(flat)} disabled={!flat.length} data-testid="wn-start">{t('start_n', { n: flat.length })}</Btn>
      </div>
      <div className="c7-main">
        <div className="c7-note">{t('lead')}</div>
        <div className="c7-row">
          <label className="c7-lab" htmlFor="wn-q">{t('search')}</label>
          <input id="wn-q" type="search" value={q} placeholder={t('search_ph')} onChange={e => setQ(e.target.value)} data-testid="wn-q" style={{ flex: 1, minWidth: 160 }} />
          <span className="c7-seg" role="radiogroup" aria-label={t('filter')} data-testid="wn-filter">
            {['all', ...STATUSES].map(s => (
              <label key={s}><input type="radio" name="wn-status" checked={status === s} onChange={() => setStatus(s)} data-testid={'wn-f-' + s} />{t('f_' + s)}</label>
            ))}
          </span>
          <Btn onClick={() => markAllSeen(allEntries().map(x => x.id))} disabled={!unseen} data-testid="wn-markall">{t('mark_all')}</Btn>
        </div>
        <div className="c7-note" role="status" data-testid="wn-count">{t('count', { n: flat.length })}</div>
        {shown.length ? shown.map(r => (
          <section className="c7-sec" key={r.id} data-testid={'wn-rel-' + r.id} aria-label={r.title}>
            <h4>{r.title} <span className="c7-note">{r.date}</span></h4>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {r.entries.map(x => (
                <li key={x.id} data-testid={'wn-e-' + x.id} data-seen={seen.has(x.id) ? '1' : '0'} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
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
                </li>
              ))}
            </ul>
          </section>
        )) : <div className="c7-note" role="status" data-testid="wn-none">{t('none')}</div>}
      </div>
    </div>
  );
}
