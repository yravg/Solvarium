// F25 footer calculation indicator in the status bar: idle (the last-run stamp), calculating (what, how many activities, seconds, Cancel) and edited (auto-recalc
// off: click to run the CPM). The "auto-recalc" chip is the project flag of the project properties (ext.F23.autoRecalc). State: workspace/logic/calcState.js.
import { useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { calcState, indicatorModel, incrementalOf } from '../logic/calcState.ts';
import { autoRecalcOf } from '../../state/workspace.ts';
import { openGlossaryDrawer } from '../../help/plannerGlossaryCore.js';
import { openGuideById } from '../../help/plannerGuidesMap.ts';
import TermPopover from '../../help/TermPopover.tsx';

const hms = (at) => { const d = new Date(at); const p = (n) => String(n).padStart(2, '0'); return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); };
const hm = (at) => { const d = new Date(at); const p = (n) => String(n).padStart(2, '0'); return p(d.getHours()) + ':' + p(d.getMinutes()); };
const num = (n) => (n == null ? '—' : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','));
const what = (k) => tr('ws.sb.calc_' + k);
const edit = (app, patch) => { const api = app.wsApi(), cur = (app.project && app.project.ext && app.project.ext.F23) || {}; api.setExt('F23', { ...cur, ...patch }, tr('ws.sb.calc_auto')); };

export default function CalcIndicator({ app }) {
  const [, tick] = useState(0);
  useEffect(() => calcState.subscribe(() => tick(n => n + 1)), []);
  const busy = calcState.get().status === 'calculating';
  useEffect(() => { if (!busy) return undefined; const h = setInterval(() => tick(n => n + 1), 200); return () => clearInterval(h); }, [busy]);
  const [pop, setPop] = useState(false), box = useRef(null);
  const auto = autoRecalcOf(app.project), incr = incrementalOf(app.project), m = indicatorModel(calcState.get(), { autoRecalc: auto, incremental: incr, now: Date.now() });
  const ro = app.wsApi().role() === 'viewer';
  useEffect(() => { // the popover closes on Escape and on a click outside it
    if (!pop) return undefined;
    const key = (e) => { if (e.key === 'Escape') setPop(false); }, down = (e) => { if (box.current && !box.current.contains(e.target)) setPop(false); };
    document.addEventListener('keydown', key); document.addEventListener('mousedown', down);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('mousedown', down); };
  }, [pop]);
  const run = () => import('../windows/F10Window.tsx').then(x => x.calcCommand(app.wsApi(), 'cpm'));
  const toggle = () => edit(app, { autoRecalc: !auto });
  const L = m.last, kindText = (l) => (l.kind === 'cpm' ? tr(l.mode === 'incremental' ? 'ws.sb.calc_cpm_incr' : 'ws.sb.calc_cpm_full') : what(l.kind));
  return (
    <>
      {m.kind === 'calculating' ? (
        <span className="it" data-testid="ws-sb-calc" data-state="calculating" role="status">
          <i className="dot dirty" />{m.mode ? tr(m.touched != null ? 'ws.sb.calc_run_incr' : 'ws.sb.calc_run_mode', { what: what(m.label), mode: tr('ws.sb.incr_mode_' + (m.mode === 'incremental' ? 'incr' : 'full')), k: num(m.touched), n: num(m.n), s: m.elapsedS.toFixed(1) }) : tr('ws.sb.calc_run', { what: what(m.label), n: num(m.n), s: m.elapsedS.toFixed(1) })}
          {m.canCancel ? <button type="button" className="lnk" data-testid="ws-sb-calc-cancel" style={{ border: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer', marginInlineStart: 6, textDecoration: 'underline' }} onClick={() => calcState.cancel()}>{tr('ws.sb.calc_cancel')}</button> : null}
        </span>
      ) : m.kind === 'aborted' ? (
        <button type="button" className="it lnk" data-testid="ws-sb-calc" data-state="aborted" role="status" style={{ border: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer' }} title={m.failed.error ? tr('ws.sb.calc_aborted_why', { why: m.failed.error }) : tr('ws.sb.calc_aborted_title')} onClick={run}>
          <i className="dot bad" />{tr('ws.sb.calc_aborted', { time: hms(m.failed.at), what: what(m.failed.kind) })}
        </button>
      ) : m.kind === 'edited' ? (
        <button type="button" className="it lnk" data-testid="ws-sb-calc" data-state="edited" style={{ border: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer' }} title={tr('ws.sb.calc_edited_title')} onClick={run}>
          <i className="dot dirty" />{tr('ws.sb.calc_edited')}
        </button>
      ) : m.last ? (
        <span className="it" data-testid="ws-sb-calc" data-state="idle" title={tr('ws.sb.calc_idle_title')}>
          <i className="dot" />{m.last.finish ? tr('ws.sb.calc_idle_finish', { time: hm(m.last.at), finish: m.last.finish }) : tr('ws.sb.calc_idle', { time: hms(m.last.at), kind: kindText(m.last), ms: m.last.ms == null ? '' : ' ' + m.last.ms + ' ms', n: num(m.last.n) })}
        </span>
      ) : (
        <button type="button" className="it lnk" data-testid="ws-sb-calc" data-state="idle" style={{ border: 0, background: 'none', fontFamily: 'inherit', fontSize: 'inherit', color: 'inherit', cursor: 'pointer' }} title={tr('ws.sb.calc_none_title')} onClick={run}>
          <i className="dot" />{tr('ws.sb.calc_none')}
        </button>
      )}
      <TermPopover term="auto-recalc" app={app} testid="ws-sb-auto">
        <button type="button" className="it lnk" data-testid="ws-sb-auto" aria-pressed={auto} style={{ border: 0, background: 'none', fontFamily: 'inherit', fontSize: 'inherit', color: 'inherit', cursor: 'pointer', opacity: auto ? 1 : 0.6 }} onClick={toggle}>
          {tr('ws.sb.calc_auto')} {auto ? tr('ws.sb.calc_on') : tr('ws.sb.calc_off')}
        </button>
      </TermPopover>
      <span ref={box} style={{ display: 'inline-flex' }}>
        <TermPopover term="incremental" app={app} testid="ws-sb-incr">
          <button type="button" className={'it lnk ws-incr' + (m.incrActive ? '' : ' inactive')} data-testid="ws-sb-incr" data-state={m.incrActive ? 'on' : incr ? 'inactive' : 'off'} aria-pressed={incr} aria-haspopup="dialog" aria-expanded={pop ? 'true' : 'false'}
            title={incr && !m.incrActive ? tr('ws.sb.incr_inactive') : undefined}
            onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPop(x => (x ? false : { x: Math.max(8, Math.min(r.left, window.innerWidth - 332)), y: window.innerHeight - r.top + 6 })); }}>
            {tr('ws.sb.incr')} {incr ? tr('ws.sb.calc_on') : tr('ws.sb.calc_off')} <span className="nw">{tr('ws.bar.new')}</span>
          </button>
        </TermPopover>
        {pop ? (
          <div className="ws-act ws-incr-pop" style={{ left: pop.x, bottom: pop.y, right: 'auto' }} role="dialog" aria-label={tr('ws.sb.incr_hd')} data-testid="ws-incr-pop">
            <div className="hd"><b>{tr('ws.sb.incr_hd')}</b></div>
            <div className="sec">
              {m.failed ? <div className="err" role="alert" data-testid="ws-incr-error"><b>{tr('ws.sb.incr_aborted')}</b> {m.failed.error || ''}</div> : null}
              <label className="chk"><input type="checkbox" checked={auto} disabled={ro} data-testid="ws-incr-auto" onChange={toggle} /><span>{tr('ws.sb.incr_auto')}<small>{tr('ws.sb.incr_auto_sub')}</small></span></label>
              <label className="chk"><input type="checkbox" checked={incr} disabled={ro} data-testid="ws-incr-on" onChange={() => edit(app, { incremental: !incr })} /><span>{tr('ws.sb.incr_label')} <span className="nw">{tr('ws.bar.new')}</span><small>{ro ? tr('ws.sb.incr_viewer') : tr('ws.sb.incr_sub')}</small></span></label>
              <dl className="kv" data-testid="ws-incr-last">
                <dt>{tr('ws.sb.incr_last')}</dt><dd data-testid="ws-incr-last-v">{L ? hms(L.at) + ' · ' + (L.mode === 'incremental' ? tr('ws.sb.incr_mode_incr') : incr && L.edit ? tr('ws.sb.incr_fell_back') : tr('ws.sb.incr_mode_full')) : tr('ws.sb.calc_none')}</dd>
                <dt>{tr('ws.sb.incr_time')}</dt><dd data-testid="ws-incr-time">{L ? tr('ws.sb.incr_touched', { ms: L.ms == null ? '—' : L.ms, k: L.mode === 'incremental' ? L.touched : num(L.n), n: num(L.n) }) : '—'}</dd>
                <dt>{tr('ws.sb.incr_lastfull')}</dt><dd data-testid="ws-incr-lastfull">{m.lastFull ? hms(m.lastFull.at) + (m.lastFull.ms == null ? '' : ' · ' + m.lastFull.ms + ' ms') : '—'}</dd>
              </dl>
              <button type="button" className="btn" data-testid="ws-incr-full" onClick={() => { run(); setPop(false); }}>{tr('ws.sb.incr_full_btn')} <kbd>F9</kbd></button>
              <div style={{ display: 'flex', gap: 10, marginTop: 8, fontSize: 'var(--fs-xs)' }}>
                <button type="button" data-testid="ws-incr-guide14" onClick={() => { setPop(false); openGuideById(app, 'schedule-f9-critical-path'); }} style={{ border: 0, background: 'none', padding: 0, color: 'var(--accent-ink)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' }}>Guide 14 (F9 CPM)</button>
                <button type="button" data-testid="ws-incr-glossary" onClick={() => { setPop(false); openGlossaryDrawer('Working Days'); }} style={{ border: 0, background: 'none', padding: 0, color: 'var(--accent-ink)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'inherit', fontSize: 'inherit' }}>Working days (wd) glossary</button>
              </div>
            </div>
          </div>
        ) : null}
      </span>
    </>
  );
}
