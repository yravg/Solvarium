// U01 Project Window: every screen of the catalog in ten categories (built ones open as windows, the rest show Planned), search with
// highlight (Enter opens the first hit), favourites (star) and the last 8 opened, drag an entry onto the left rail to pin it,
// the project health strip and a role preview. Model: workspace/logic/projectWindow.js.
import React, { useMemo, useRef, useState } from 'react';
import { CATALOG } from '../catalog.js';
import * as P from '../logic/projectWindow.js';
import { getPins } from '../logic/pins.js';
import { ROLES } from '../registry.js';
import { unsavedEdits } from '../shell/adapter.js';
import { problemsOf } from '../shell/problemsFeed.js';
import * as PB from '../logic/problems.js';
import { Icon } from '../icons.jsx';
import css from './w1win.css?inline';
import { injectCss } from './injectCss.js';

injectCss('w1win', css);

const STATES = ['all', 'available', 'new', 'gated', 'planned'];

function Name({ text, hl }) {
  return <>{P.splitHl(text, hl).map((p, i) => (p.hl ? <mark key={i}>{p.t}</mark> : <React.Fragment key={i}>{p.t}</React.Fragment>))}</>;
}

export default function U01Window({ api, win }) {
  const app = api.app, t = api.t, prefs = api.prefs('U01');
  const [q, setQ] = useState('');
  const [show, setShow] = useState('all');
  const [preview, setPreview] = useState(null);
  const [favs, setFavs] = useState(() => prefs.get('favs', []));
  const inputRef = useRef(null);
  const role = api.role(), viewAs = preview || role;
  const features = app.wsFeatures();
  const entries = useMemo(() => P.buildEntries(CATALOG, features, viewAs), [features.length, viewAs]);
  const byId = useMemo(() => new Map(entries.map(e => [e.id, e])), [entries]);
  const hits = P.searchEntries(P.filterState(entries, show), q);
  const hitIds = new Map(hits.map(h => [h.entry.id, h]));
  const first = q ? P.firstOpenable(hits) : null;
  const counts = P.counts(entries);
  const recent = (prefs.get('recent', []) || []).filter(id => byId.has(id));
  const info = app.wsShellInfo(), edits = unsavedEdits(app), pc = PB.counts(problemsOf(app));

  const open = (e, ev) => { if (e && e.openable) api.open(e.id, undefined, P.openMode(ev)); };
  const star = (id) => { const next = P.toggleFav(favs, id); setFavs(next); prefs.set('favs', next); };
  const reason = (e) => {
    if (e.state === 'planned') return t('ws.pw.reason_planned');
    const m = /needs the (\w+) role/.exec(e.reason || '');
    return m ? t('ws.pw.needs_role', { role: t('ws.pw.role_' + m[1]) }) : e.reason;
  };
  const onKey = (ev) => {
    if (ev.key === 'Enter' && first) { ev.preventDefault(); open(first, ev); }
    else if (ev.key === 'Escape' && q) { ev.preventDefault(); ev.stopPropagation(); setQ(''); }
  };
  const dragStart = (ev, e) => {
    ev.dataTransfer.setData('application/x-ws-feature', e.id);
    ev.dataTransfer.setData('text/plain', e.id);
    ev.dataTransfer.effectAllowed = 'copy';
    getPins().setDragging(e.id);
  };
  const dragEnd = () => getPins().setDragging(null);
  const chip = (id) => {
    const e = byId.get(id);
    return (
      <button type="button" key={id} className="pw-chip" disabled={!e.openable} title={e.openable ? t('ws.pw.open_title', { name: e.name }) : reason(e)} onClick={(ev) => open(e, ev)} data-testid={'pw-chip-' + id}>
        {favs.includes(id) ? <span className="st"><Icon n="star" s={11} fill /></span> : null}{e.name}<span className="fid">{e.id}</span>
      </button>
    );
  };
  const segBtn = (k, label, on, onClick, testid) => <button type="button" key={k} className={'pill' + (on ? ' on' : '')} onClick={onClick} data-testid={testid}>{label}</button>;

  return (
    <div className="pw" data-testid="pw">
      <div className="pw-health" data-testid="pw-health">
        <span className="code">{info.code || info.name}</span>
        {info.code ? <span className="nm">{info.name}</span> : null}
        <span className="chip" data-testid="pw-version">{info.version || t('ws.pw.no_version')}</span>
        <span><span className="k">{info.dataDate ? t('ws.pw.data_date') : t('ws.pw.start')}</span><span className="v">{info.dataDate || info.start}</span></span>
        <span style={{ minWidth: 0, display: 'flex', alignItems: 'baseline' }}><span className="k">{t('ws.pw.calculated')}</span><span className="stamp" title={info.stamp} data-testid="pw-stamp">{info.stamp}</span></span>
        <span className="sp" />
        <span className={'dirty' + (info.dirty ? ' on' : '')} data-testid="pw-dirty"><i />{info.dirty ? t('ws.pw.unsaved') : t('ws.pw.saved')}{info.dirty && edits ? ' \u00b7 ' + t('ws.pw.n_edits', { n: edits }) : ''}</span>
        <span data-testid="pw-warnings" className={pc.warn + pc.error ? 'dirty on' : 'dirty'}><i />{t('ws.pw.n_warnings', { n: pc.warn + pc.error })}</span>
        <span><span className="k">{t('ws.pw.role')}</span><span className="chip" data-testid="pw-role">{t('ws.pw.role_' + role)}</span></span>
      </div>

      <div className="pw-tools">
        <label className="pw-search">
          <Icon n="search" s={15} style={{ color: 'var(--muted)', flex: 'none' }} />
          <input ref={inputRef} autoFocus={win.focused} value={q} onChange={e => setQ(e.target.value)} onKeyDown={onKey} placeholder={t('ws.pw.search_ph')} aria-label={t('ws.pw.search_ph')} data-testid="pw-search" />
          {q ? <span className="cnt" data-testid="pw-count">{t('ws.pw.matches', { n: hits.length })}{first ? ' · ' + t('ws.pw.enter_hint') : ''}</span> : null}
        </label>
        <span className="pw-lbl">{t('ws.pw.show')}</span>
        <div className="seg pw-seg">{STATES.map(s => segBtn(s, <>{t('ws.pw.' + s)} <b>{s === 'all' ? counts.total : counts[s]}</b></>, show === s, () => setShow(s), 'pw-show-' + s))}</div>
        <span className="pw-lbl">{t('ws.pw.preview_as')}</span>
        <div className="seg">{ROLES.map(r => segBtn(r, t('ws.pw.role_' + r), viewAs === r, () => setPreview(r === role ? null : r), 'pw-role-' + r))}</div>
      </div>
      {preview ? <div className="pw-preview-note" data-testid="pw-preview-note">{t('ws.pw.preview_note', { role: t('ws.pw.role_' + preview), me: t('ws.pw.role_' + role) })}</div> : null}

      <div className="pw-rows">
        <div className="pw-strip" data-testid="pw-favs"><span className="pw-lbl">{t('ws.pw.favourites')}</span>{favs.filter(id => byId.has(id)).length ? favs.filter(id => byId.has(id)).map(chip) : <span className="pw-empty">{t('ws.pw.fav_empty')}</span>}</div>
        <div className="pw-strip" data-testid="pw-recent"><span className="pw-lbl">{t('ws.pw.recent')}</span>{recent.length ? recent.map(chip) : <span className="pw-empty">{t('ws.pw.recent_empty')}</span>}</div>
      </div>

      {q && !hits.length ? <div className="pw-none" data-testid="pw-none">{t('ws.pw.none', { q })}</div> : null}
      <div className="pw-grid" data-testid="pw-grid">
        {P.groupEntries(entries).map(cat => {
          const list = cat.entries.filter(e => hitIds.has(e.id));
          if (!list.length) return null;
          if (q) list.sort((a, b) => hitIds.get(b.id).score - hitIds.get(a.id).score);
          return (
            <section className="pw-cat" key={cat.id} data-testid={'pw-cat-' + cat.id} title={cat.hint}>
              <div className="pw-cat-hd"><b>{cat.name}</b><span className="n">{list.length}</span></div>
              {list.map(e => {
                const h = hitIds.get(e.id), fav = favs.includes(e.id);
                return (
                  <div key={e.id} style={{ display: 'flex', alignItems: 'center' }}>
                    <button type="button" className={'pw-ent' + (e.openable ? '' : ' off') + (first && first.id === e.id ? ' sel' : '')} data-testid={'pw-entry-' + e.id} data-state={e.state}
                      aria-disabled={e.openable ? 'false' : 'true'} title={e.openable ? e.long + ' \u00b7 ' + t('ws.pw.open_modes') : reason(e)} onClick={(ev) => open(e, ev)}
                      onKeyDown={ev => { if (ev.key === ' ' && e.described) { ev.preventDefault(); star(e.id); } }} onKeyUp={ev => { if (ev.key === ' ') ev.preventDefault(); }}
                      draggable={e.described} onDragStart={ev => dragStart(ev, e)} onDragEnd={dragEnd}>
                      <span className={'dot ' + e.state} />
                      <span className="tx">
                        <span className="nm"><Name text={e.name} hl={h && h.hl} /></span>
                        <span className="meta">
                          <span>{e.id}</span>
                          {e.hotkey ? <span>{e.hotkey}</span> : null}
                          {e.state === 'new' ? <span className="tagnew">{t('ws.pw.tag_new')}</span> : null}
                          {e.state === 'planned' ? <span>{t('ws.pw.planned').toLowerCase()}</span> : null}
                          {e.state !== 'planned' && !e.openable ? <span className="why">{reason(e)}</span> : null}
                        </span>
                      </span>
                    </button>
                    {e.described ? (
                      <button type="button" className={'pw-star' + (fav ? ' on' : '')} aria-pressed={fav ? 'true' : 'false'} title={fav ? t('ws.pw.unstar') : t('ws.pw.star')} aria-label={(fav ? t('ws.pw.unstar') : t('ws.pw.star')) + ': ' + e.name}
                        onClick={() => star(e.id)} data-testid={'pw-star-' + e.id}><Icon n="star" s={13} fill={fav} /></button>
                    ) : <span style={{ width: 24, flex: 'none' }} />}
                  </div>
                );
              })}
            </section>
          );
        })}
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
