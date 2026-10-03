// F25 footer calculation indicator in the status bar: idle (the last-run stamp), calculating (what, how many activities, seconds, Cancel) and edited (auto-recalc
// off: click to run the CPM). The "auto-recalc" chip is the project flag of the project properties (ext.F23.autoRecalc). State: workspace/logic/calcState.js.
import { useEffect, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { calcState, indicatorModel } from '../logic/calcState.js';
import { autoRecalcOf } from '../../state/workspace.js';

const hms = (at) => { const d = new Date(at); const p = (n) => String(n).padStart(2, '0'); return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); };
const num = (n) => (n == null ? '—' : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','));
const what = (k) => tr('ws.sb.calc_' + k);

export default function CalcIndicator({ app }) {
  const [, tick] = useState(0);
  useEffect(() => calcState.subscribe(() => tick(n => n + 1)), []);
  const busy = calcState.get().status === 'calculating';
  useEffect(() => { if (!busy) return undefined; const h = setInterval(() => tick(n => n + 1), 200); return () => clearInterval(h); }, [busy]);
  const auto = autoRecalcOf(app.project), m = indicatorModel(calcState.get(), { autoRecalc: auto, now: Date.now() });
  const run = () => import('../windows/F10Window.jsx').then(x => x.calcCommand(app.wsApi(), 'cpm'));
  const toggle = () => { const api = app.wsApi(), cur = (app.project && app.project.ext && app.project.ext.F23) || {}; api.setExt('F23', { ...cur, autoRecalc: !auto }, tr('ws.sb.calc_auto')); };
  return (
    <>
      {m.kind === 'calculating' ? (
        <span className="it" data-testid="ws-sb-calc" data-state="calculating" role="status">
          <i className="dot dirty" />{tr('ws.sb.calc_run', { what: what(m.label), n: num(m.n), s: m.elapsedS.toFixed(1) })}
          {m.canCancel ? <button type="button" className="lnk" data-testid="ws-sb-calc-cancel" style={{ border: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer', marginInlineStart: 6, textDecoration: 'underline' }} onClick={() => calcState.cancel()}>{tr('ws.sb.calc_cancel')}</button> : null}
        </span>
      ) : m.kind === 'edited' ? (
        <button type="button" className="it lnk" data-testid="ws-sb-calc" data-state="edited" style={{ border: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer' }} title={tr('ws.sb.calc_edited_title')} onClick={run}>
          <i className="dot dirty" />{tr('ws.sb.calc_edited')}
        </button>
      ) : (
        <span className="it" data-testid="ws-sb-calc" data-state="idle" title={tr('ws.sb.calc_idle_title')}>
          <i className="dot" />{m.last ? tr('ws.sb.calc_idle', { time: hms(m.last.at), kind: what(m.last.kind), ms: m.last.ms == null ? '' : ' ' + m.last.ms + ' ms', n: num(m.last.n) }) : tr('ws.sb.calc_none')}
        </span>
      )}
      <button type="button" className="it lnk" data-testid="ws-sb-auto" aria-pressed={auto} title={tr('ws.sb.calc_auto_title')} style={{ border: 0, background: 'none', font: 'inherit', color: 'inherit', cursor: 'pointer', opacity: auto ? 1 : 0.6 }} onClick={toggle}>
        {tr('ws.sb.calc_auto')} {auto ? tr('ws.sb.calc_on') : tr('ws.sb.calc_off')}
      </button>
    </>
  );
}
