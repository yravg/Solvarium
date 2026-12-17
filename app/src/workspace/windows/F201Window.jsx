// F201 Tutorials: the gallery of the real-user workflows (tutorials/README.md), grouped by cluster, searchable, filtered by rank tier.
// A card shows its stage's payoff frame; opening it plays the stage large, lists the steps and offers Try it (Home with the question)
// and, when a recording exists in public/tutorials/videos, the real walk-through. Rules: tutorials/gallery.js (pure). Also the
// #tab=tutorials page (props.page).
import React from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/tutorials.json' with { type: 'json' };
import { Input, Field, FilterChips, Section, StatusPill, EmptyState, Skeleton } from '../../design/ui/index.jsx';
import { G } from '../shell/glyphs.jsx';
import * as GL from '../../tutorials/gallery.js';
import WorkflowStage from '../../tutorials/stage/WorkflowStage.jsx';
import '../../tutorials/tutorials.css';

addStrings(strings);
const FILES = import.meta.glob('../../tutorials/workflows/*.json'); // the manifest, one file per cluster, in its own chunk
const TIER_KEY = { 'Top 5': 't5', 'Top 20': 't20', 'Top 50': 't50', '51-75': 't75', 'Last 25': 'l25' };
const TONE = { works: 'ok', partial: 'warn', missing: 'bad' };
const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function loadAll() {
  return Promise.all(Object.values(FILES).map(f => f())).then(ms => ms.flatMap(m => m.default || []));
}

function Status({ e }) {
  const st = TONE[e.status] ? e.status : 'missing';
  return <StatusPill tone={TONE[st]} title={tr('ws.tut.st_' + st + '_tip')}>{tr('ws.tut.st_' + st)}</StatusPill>;
}

function Card({ e, onOpen }) {
  return (
    <li className="tut-cell">
      <button type="button" className="tut-tile" data-testid={'tut-card-' + e.id} title={tr('ws.tut.open_tip', { title: e.title })} onClick={() => onOpen(e)}>
        <span className="tut-poster" aria-hidden="true"><WorkflowStage entry={e} compact /></span>
        <span className="tut-tile-b">
          <span className="tut-tile-m"><span className="tut-rank">{tr('ws.tut.rank', { n: e.rank })}</span><span className="tag">{tr('ws.tut.o_' + e.outcome)}</span><Status e={e} /></span>
          <span className="tut-tile-t">{e.title}</span>
          <span className="tut-tile-p">{e.persona}</span>
        </span>
      </button>
    </li>
  );
}

// The recording, when public/tutorials/videos has one: a HEAD that answers with a video (the dev server answers index.html for a miss)
function useVideo(url) {
  const [ok, setOk] = React.useState(false);
  React.useEffect(() => {
    let live = true; setOk(false);
    fetch(url, { method: 'HEAD' }).then(r => { if (live) setOk(r.ok && /^video\//.test(r.headers.get('content-type') || '')); }).catch(() => { if (live) setOk(false); }); // no video (offline, 404): the button stays hidden
    return () => { live = false; };
  }, [url]);
  return ok;
}

function Detail({ e, api, onBack }) {
  const [playing, setPlaying] = React.useState(() => !reducedMotion());
  const [watch, setWatch] = React.useState(false);
  const url = GL.videoPath(e, BASE), hasVideo = useVideo(url);
  const head = React.useRef(null);
  React.useEffect(() => { if (head.current) head.current.focus(); }, [e.id]);
  const steps = (e.steps || []).filter(s => s.caption);
  const tryIt = () => api.app.setState(() => ({ tab: 'home', menu: null, homePrefill: e.prompt })); // HomeComposer takes homePrefill into its text box (see the F201 handoff note)
  return (
    <div className="tut-detail" data-testid="tut-detail" onKeyDown={(ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); onBack(); } }}>
      <button type="button" className="btn ghost tut-back" data-testid="tut-back" onClick={onBack}><G n="chevl" s={14} />{tr('ws.tut.back')}</button>
      <div className="tut-d-grid">
        <div className="tut-d-stage">
          {watch && hasVideo
            ? <video className="tut-video" src={url} controls autoPlay aria-label={tr('ws.tut.video_label', { title: e.title })} data-testid="tut-video" />
            : <WorkflowStage entry={e} playing={playing} />}
          <div className="tut-d-ctl">
            {watch && hasVideo ? null : (
              <button type="button" className="btn" data-testid="tut-play" aria-pressed={!playing} onClick={() => setPlaying(p => !p)}>
                <G n={playing ? 'pause' : 'play'} s={14} />{tr(playing ? 'ws.tut.pause' : 'ws.tut.play')}
              </button>)}
            {hasVideo ? (
              <button type="button" className="btn" data-testid="tut-watch" title={watch ? undefined : tr('ws.tut.watch_tip')} onClick={() => setWatch(w => !w)}>
                <G n={watch ? 'chevl' : 'display'} s={14} />{tr(watch ? 'ws.tut.anim' : 'ws.tut.watch')}
              </button>) : null}
            {watch && hasVideo ? null : <span className="cap" data-testid="tut-illus">{tr('ws.tut.illus')}</span>}
          </div>
        </div>
        <div className="tut-d-info">
          <h2 className="tut-d-title" ref={head} tabIndex={-1}>{e.title}</h2>
          <div className="tut-tile-m"><span className="tut-rank">{tr('ws.tut.rank', { n: e.rank })}</span><span className="tag">{tr('ws.tut.c_' + GL.clusterOf(e).toLowerCase())}</span><span className="tag">{tr('ws.tut.o_' + e.outcome)}</span><Status e={e} /></div>
          <p className="tut-d-for">{tr('ws.tut.for', { persona: e.persona })}</p>
          {e.summary ? <p className="tut-d-sum">{e.summary}</p> : null}
          <div className="tut-d-ask"><span className="cap">{tr('ws.tut.ask')}</span><span className="tut-d-q" data-testid="tut-prompt">{e.prompt}</span></div>
          <div><button type="button" className="btn primary" data-testid="tut-try" title={tr('ws.tut.try_tip')} onClick={tryIt}>{tr('ws.tut.try')}</button></div>
          {steps.length ? (
            <Section title={tr('ws.tut.steps')} pad testid="tut-steps">
              <ol className="tut-steps">{steps.map((s, i) => <li key={i}>{s.caption}</li>)}</ol>
            </Section>) : null}
        </div>
      </div>
    </div>
  );
}

export default function F201Window({ api }) {
  const [all, setAll] = React.useState(null), [err, setErr] = React.useState(null);
  const [q, setQ] = React.useState(''), [tiers, setTiers] = React.useState([]);
  const [open, setOpen] = React.useState(null);
  const from = React.useRef(null); // the id of the card that opened the detail, to give focus back
  const load = React.useCallback(() => { setErr(null); loadAll().then(setAll, e => setErr(String((e && e.message) || e))); }, []);
  React.useEffect(load, [load]);
  React.useEffect(() => { if (!open && from.current) { const el = document.querySelector('[data-testid="tut-card-' + from.current + '"]'); from.current = null; if (el) el.focus(); } }, [open]);

  const shown = React.useMemo(() => (all ? GL.filterEntries(all, { q, tiers }) : []), [all, q, tiers]);
  const groups = GL.groupByCluster(shown);
  const entry = open && all ? all.find(x => x.id === open) : null;
  const reset = () => { setQ(''); setTiers([]); };

  return (
    <div className="tut-page" data-testid="tut-page">
      {entry ? <Detail e={entry} api={api} onBack={() => setOpen(null)} /> : (<>
        <div className="tut-top">
          <h1 className="tut-h1">{tr('ws.tut.title')}</h1>
          <p className="tut-intro">{tr('ws.tut.intro')}</p>
        </div>
        <div className="tut-bar">
          <Field label={tr('ws.tut.search')}>
            <Input type="search" value={q} placeholder={tr('ws.tut.search_ph')} data-testid="tut-search" onChange={(ev) => setQ(ev.target.value)} />
          </Field>
          <div className="tut-tiers">
            <span className="tut-lbl" id="tut-tiers-l">{tr('ws.tut.tiers')}</span>
            <FilterChips label={tr('ws.tut.tiers')} testid="tut-tiers" selected={tiers}
              items={GL.TIERS.map(t => ({ value: t, label: tr('ws.tut.tier_' + TIER_KEY[t]), testid: 'tut-tier-' + TIER_KEY[t] }))}
              onToggle={(t) => setTiers(x => (x.includes(t) ? x.filter(y => y !== t) : [...x, t]))} />
          </div>
          {all ? <span className="tut-count" role="status" data-testid="tut-count">{tr('ws.tut.count', { n: shown.length, total: all.length })}</span> : null}
        </div>
        {err ? (
          <EmptyState title={tr('ws.tut.load_failed', { error: err })} testid="tut-error"><button type="button" className="btn" onClick={load}>{tr('ws.tut.retry')}</button></EmptyState>
        ) : !all ? (
          <div className="tut-loading"><Skeleton lines={4} label={tr('ws.tut.loading')} testid="tut-loading" /></div>
        ) : !groups.length ? (
          <EmptyState title={tr('ws.tut.empty_title')} body={tr('ws.tut.empty_body')} testid="tut-empty">
            <button type="button" className="btn primary" data-testid="tut-reset" onClick={reset}>{tr('ws.tut.empty_reset')}</button>
          </EmptyState>
        ) : groups.map(g => (
          <Section key={g.cluster} title={tr('ws.tut.c_' + g.cluster.toLowerCase())} meta={String(g.items.length)} testid={'tut-group-' + g.cluster}>
            <ul className="tut-grid">{g.items.map(e => <Card key={e.id} e={e} onOpen={(x) => { from.current = x.id; setOpen(x.id); }} />)}</ul>
          </Section>
        ))}
      </>)}
    </div>
  );
}
