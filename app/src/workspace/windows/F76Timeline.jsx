// F76 timeline with overlays (TLC-030..032): the Gantt's vertical timeline (views/TimelineView.jsx) drawing the Baseline, the Alert (do-nothing) or
// the selected Recommendation of one alert. The schedules and the rules are in alerts/overlay.js; this file only holds the control, the scroll box
// (never remounted, so zoom and scroll survive a switch) and the "Loading schedule" veil shown while the next overlay is placed.
import React from 'react';
import TimelineView from '../../views/TimelineView.jsx';
import * as O from '../../alerts/overlay.js';
import { Btn } from './c09kit.jsx';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/pl2o.json' with { type: 'json' };

addStrings(strings);

const DAY = 86400000;

/** the chart in its scroll box, with the veil; `layout` is the last drawn overlay, kept under the veil while the next one loads */
export function OverlayChart({ t, layout, loading, error, fmt, onSelect }) {
  return (
    <div style={{ position: 'relative' }} data-testid="f76-tl" data-loading={loading ? '1' : '0'}>
      <div style={{ height: 380, overflow: 'auto', border: '1px solid var(--line-2)', borderRadius: 6, background: '#fff' }} data-testid="f76-tl-box" tabIndex={0} role="region" aria-label={t('ws.alr.tl_title')}>
        {layout ? <TimelineView v={{ gtTl: layout, gtTlSel: null, gtTlTheme: 'planlab', gtTlSelect: onSelect, gtTlUnit: 'd', gtTlFmt: fmt, gtTlTF: {}, gtTlMakespanLabel: fmt(layout.dims.makespan) }} /> : null}
        {error ? <div className="c4-note" style={{ margin: 10 }} data-testid="f76-tl-error" role="alert">{error}</div> : null}
      </div>
      {loading ? <div role="status" data-testid="f76-tl-loading" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,.72)', borderRadius: 6, fontWeight: 700 }}>{t('ws.alr.tl_loading')}</div> : null}
    </div>
  );
}

const WAIT = { ok: false, overlay: 'baseline', error: '' }; // the baseline of a large schedule, still in the worker
export default function F76Timeline({ api, project, alert, rec, recs, day0 }) {
  const t = api.t, E = api.engine();
  const [view, step] = React.useReducer(O.viewStep, null, O.initView);
  // NFR-003: the overlays of a schedule of 2,000 activities or more are placed in a worker (alerts/overlay.js overlayAsync); the veil stays on meanwhile
  const big = project.activities.length >= O.BIG, [far, setFar] = React.useState(null);
  React.useEffect(() => {
    if (!big) return undefined;
    let dead = false;
    O.overlayAsync(E, project, alert, null, 'baseline').then(s => { if (!dead) setFar({ project, s }); }, (e) => { if (!dead) setFar({ project, s: { ok: false, overlay: 'baseline', error: e.message } }); });
    return () => { dead = true; };
  }, [project]); // eslint-disable-line react-hooks/exhaustive-deps
  const base = React.useMemo(() => (!big ? O.overlaySchedule(E, project, alert, null, 'baseline') : far && far.project === project ? far.s : WAIT), [project, far]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sched, setSched] = React.useState(base);
  const first = React.useRef(true);
  const opts = O.overlayOptions(alert, rec), shown = O.pickOverlay(view.overlay, alert, rec);
  const recKey = shown === 'recommendation' ? rec.id + ':' + rec.computedAt : '';

  // the next overlay is placed after the veil is on screen; the old blocks stay under it
  React.useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    step({ type: 'load' });
    let dead = false;
    const put = (s) => { if (!dead) { setSched(s); step({ type: 'loaded' }); } };
    const h = setTimeout(() => (!big ? put(O.overlaySchedule(E, project, alert, rec, shown))
      : (shown === 'baseline' ? Promise.resolve(base) : O.overlayAsync(E, project, alert, rec, shown)).then(put, (e) => put({ ok: false, overlay: shown, error: e.message }))), 0);
    return () => { dead = true; clearTimeout(h); };
  }, [shown, recKey, base, alert.specFp]); // eslint-disable-line react-hooks/exhaustive-deps

  const utc0 = Date.parse(day0 + 'T00:00:00Z'), dayOf = (d) => new Date(utc0 + d * DAY), fmt = (d) => dayOf(d).toISOString().slice(0, 10);
  const win = O.horizonOf(alert, recs);
  const layout = React.useMemo(() => (sched.ok ? O.overlayLayout(sched, { ppd: view.ppd, win: Math.max(win, Math.ceil(sched.makespan) + 5), dayOf, base: base.ok ? base : null }) : null), [sched, view.ppd, win, base]); // eslint-disable-line react-hooks/exhaustive-deps
  const label = { baseline: t('ws.alr.baseline'), alert: t('ws.alr.tl_alert'), recommendation: t('ws.alr.tl_rec') };
  const tip = { baseline: t('ws.alr.tl_baseline_tip'), alert: t('ws.alr.tl_alert_tip'), recommendation: rec && !opts[2].disabled ? t('ws.alr.tl_rec_tip', { n: rec.name }) : t('ws.alr.tl_rec_off') };

  return (
    <div data-testid="f76-timeline" style={{ margin: '10px 0' }}>
      <div className="c4-row">
        <b>{t('ws.alr.tl_title')}</b>
        <span role="group" aria-label={t('ws.alr.tl_overlay')} data-testid="f76-ov" style={{ display: 'inline-flex', gap: 2 }}>
          {opts.map(o => <Btn key={o.v} kind={o.v === shown ? 'primary' : undefined} aria-pressed={o.v === shown} disabled={o.disabled} onClick={() => step({ type: 'pick', overlay: o.v })} data-testid={'f76-ov-' + o.v} {...api.tip(tip[o.v])}>{label[o.v]}</Btn>)}
        </span>
        <span className="c4-grow" />
        <Btn onClick={() => step({ type: 'zoom', by: -1 })} disabled={view.ppd === O.ZOOMS[0]} data-testid="f76-tl-out" aria-label={t('ws.alr.tl_zoom_out')} {...api.tip(t('ws.alr.tl_zoom_out'))}>−</Btn>
        <Btn onClick={() => step({ type: 'zoom', by: 1 })} disabled={view.ppd === O.ZOOMS[O.ZOOMS.length - 1]} data-testid="f76-tl-in" aria-label={t('ws.alr.tl_zoom_in')} {...api.tip(t('ws.alr.tl_zoom_in'))}>+</Btn>
      </div>
      <OverlayChart t={t} layout={layout} loading={view.loading || base === WAIT} error={sched.ok ? '' : sched.error} fmt={fmt} onSelect={(id) => api.select([id])} />
      <div className="c4-muted" data-testid="f76-tl-note">{sched.ok ? t('ws.alr.tl_note', { o: label[sched.overlay], d: Math.round(sched.makespan), n: layout ? layout.ghosts.length : 0 }) : ''}</div>
    </div>
  );
}
