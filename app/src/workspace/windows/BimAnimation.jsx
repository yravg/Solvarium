// F187 bottom dock Schedule Animation (IFC / BIM 3D step 6; boards BM06, BM19; matrix BIM-050, BIM-052, BIM-054, BIM-184): 4D playback on
// the model. It drives the app's one playback clock (ctx.an.timecost through views/GanttPlay.jsx playState), so the Gantt date line, the
// Time-Cost playback and this pane always show the same day. Element states come from bim/fourd.js (the IFC tab's stateAt). Display:
// every linked task, or the tasks of the selected elements. Keys on the pane: Space plays or pauses, the arrows step back and forward.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { G } from '../shell/glyphs.jsx';
import { isoOf } from '../logic/projectProps.js';
import { stateAt } from '../logic/ifcBind.js';
import { GANTT_SPEEDS } from '../../views/GanttPlay.jsx';
import { keyActivate } from '../../util/keyActivate.js';

const LEGEND = [['done', 'Done'], ['progress', 'In progress'], ['notstarted', 'Not started'], ['unlinked', 'Not linked']];
const STATE_LABEL = { done: 'Done', progress: 'In progress', notstarted: 'Not started' };

export default function BimAnimation({ project, cpm, start, play, byId, counts, colours, selected, onSelect, onSettings }) {
  const [display, setDisplay] = React.useState('Tasks');
  if (!project) return <p className="bim-note" data-testid="bim-an-noproj">{tr('ws.bim.se_noproj')}</p>;
  if (!play) return <p className="bim-note" data-testid="bim-an-nocpm">{tr('ws.bim.an_nocpm')}</p>;
  const linkedActs = new Set(byId ? byId.values() : []), selActs = new Set(byId ? selected.map(id => byId.get(id)).filter(Boolean) : []);
  const tasks = (project.activities || []).filter(a => (display === 'Selection' ? selActs : linkedActs).has(a.id));
  const elsOf = (act) => (byId ? [...byId].filter(([, a]) => a === act).map(([id]) => id) : []);
  const key = (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === ' ') { e.preventDefault(); play.play(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); play.back(); } else if (e.key === 'ArrowRight') { e.preventDefault(); play.fwd(); }
  };
  const sw = { done: colours.done || 'var(--text-3, #737373)', progress: colours.progress, notstarted: '#D1D5DB', unlinked: '#E5E7EB' };
  const day = (x) => (x == null ? '' : isoOf(x, start));
  return (
    <div className="bim-an" data-testid="bim-an" tabIndex={0} role="group" aria-label={tr('ws.bim.an_label')} onKeyDown={key} data-day={play.t}>
      <div className="bim-be-tools" role="toolbar" aria-label={tr('ws.bim.t_schedule_animation')}>
        <label className="bim-an-disp">{tr('ws.bim.t_display')} <select value={display} onChange={e => setDisplay(e.target.value)} data-testid="bim-an-display"><option value="Tasks">{tr('ws.bim.t_tasks')}</option><option value="Selection">{tr('ws.bim.t_selection')}</option></select></label>
        <button type="button" className="bim-ib" data-testid="bim-an-back" title={tr('ws.bim.an_back')} aria-label={tr('ws.bim.an_back')} onClick={play.back}><G n="p6:cp-back" s={16} /></button>
        <button type="button" className="bim-ib wide" data-testid="bim-an-play" aria-pressed={play.playing} onClick={play.play}><G n={play.playing ? 'p6:g-pause' : 'p6:g-play'} s={16} /><span>{play.playing ? tr('ws.bim.t_pause') : tr('ws.bim.t_play')}</span></button>
        <button type="button" className="bim-ib" data-testid="bim-an-fwd" title={tr('ws.bim.an_fwd')} aria-label={tr('ws.bim.an_fwd')} onClick={play.fwd}><G n="p6:cp-forward" s={16} /></button>
        <input type="range" min={play.t0} max={Math.max(play.t0, play.t1)} step="1" value={play.t} onChange={e => play.scrub(Number(e.target.value))} aria-label={tr('ws.bim.an_date')} aria-valuetext={play.date} data-testid="bim-an-scrub" />
        <b className="bim-an-date" data-testid="bim-an-date">{play.date}</b>
        <span className="bim-an-steps" role="group" aria-label={tr('ws.bim.an_step')}>
          {GANTT_SPEEDS.map(([n, d]) => <button type="button" key={n} aria-pressed={play.step === d} data-testid={'bim-an-step-' + n} onClick={() => play.speed(d)}>{n === 'day' ? tr('ws.bim.t_day') : n === 'week' ? tr('ws.bim.t_week') : tr('ws.bim.t_month')}</button>)}
        </span>
        <button type="button" className="bim-ib wide" data-testid="bim-an-reset" aria-disabled={play.on ? undefined : 'true'} title={tr('ws.bim.an_reset')} onClick={play.on ? play.reset : undefined}><G n="p6:undo" s={16} /><span>{tr('ws.bim.t_reset')}</span></button>
        <button type="button" className="bim-ib wide" data-testid="bim-an-settings" onClick={onSettings}><G n="p6:user-prefs" s={16} /><span>{tr('ws.bim.t_settings')}</span></button>
      </div>
      <p className="bim-an-legend" data-testid="bim-an-legend">
        {LEGEND.map(([k, l]) => <span key={k}><i className="bim-sw" style={{ background: sw[k] }} />{l} <b data-testid={'bim-an-n-' + k}>{counts ? counts[k] : 0}</b></span>)}
        {!play.on ? <em>{tr('ws.bim.an_off')}</em> : null}
      </p>
      {!linkedActs.size ? <p className="bim-note" data-testid="bim-an-none">{tr('ws.bim.an_none')}</p> : (
        <div className="bim-se-list">
          <table className="bim-se-t"><colgroup><col /><col className="w-t" /><col className="w-t" /><col className="w-t" /></colgroup>
            <thead><tr><th>{tr('ws.bim.t_task')}</th><th>{tr('ws.bim.t_start')}</th><th>{tr('ws.bim.t_finish')}</th><th>{tr('ws.bim.t_state')}</th></tr></thead>
            <tbody>{tasks.map(a => {
              const s = cpm.S ? cpm.S[a.id] : null, f = cpm.F ? cpm.F[a.id] : null, st = stateAt(a, cpm, play.t);
              return (
                <tr key={a.id} data-testid={'bim-an-row-' + a.id} tabIndex={0} className={'st-' + st} onClick={() => onSelect(elsOf(a.id))} onKeyDown={e => { if (e.key === 'Enter') onSelect(elsOf(a.id)); }}>
                  <td>{a.id} {a.name}</td><td>{day(s)}</td><td>{day(f != null && f > s ? f - 1 : f)}</td><td data-testid={'bim-an-st-' + a.id}>{STATE_LABEL[st]}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
