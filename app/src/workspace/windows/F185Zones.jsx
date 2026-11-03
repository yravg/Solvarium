// F185 Zones tab (ALICE parity G26, docs/roadmap/alice-parity.md): a placeholder model when no BIM exists (levels x sections, the recipes in
// build order, quantities per level split over the sections) and re-zoning as a parameter: score 1..6 sections per level and apply one.
// Logic: analysis/alice/zones.js.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { Sec, Btn, Check } from './c04kit.jsx';
import { placeholderProject, rezone, zoneSweep } from '../../analysis/alice/zones.js';

const parseQty = (text) => Object.fromEntries(text.split('\n').map(l => l.split('=').map(x => x.trim())).filter(([k, v]) => k && v !== undefined && Number.isFinite(+v)).map(([k, v]) => [k, +v]));

export default function F185Zones({ project, draft, commit }) {
  const ph = project.alice && project.alice.placeholder;
  const [levels, setLevels] = React.useState(ph ? ph.levels : 3), [sections, setSections] = React.useState(ph ? [].concat(ph.sections).join(', ') : 'East, Center, West');
  const [recs, setRecs] = React.useState(ph ? ph.recipes : draft.recipes.map(r => r.name)), [qty, setQty] = React.useState(ph ? Object.entries(ph.quantities || {}).map(([k, v]) => k + ' = ' + v).join('\n') : '');
  const [sweep, setSweep] = React.useState(null), [err, setErr] = React.useState('');
  const build = () => {
    const secs = /^\d+$/.test(sections.trim()) ? +sections.trim() : sections.split(',').map(s => s.trim()).filter(Boolean);
    try { commit(placeholderProject(draft, { levels: +levels, sections: secs, recipes: recs, quantities: parseQty(qty) }, { hoursPerDay: (project.alice && project.alice.hoursPerDay) || 8, name: project.name }).project, tr('ws.alice.ph_built')); setErr(''); setSweep(null); }
    catch (e) { setErr(String(e && e.message || e)); }
  };
  return <>
    <Sec title={tr('ws.alice.ph_title')} testid="f185-zones">
      <p>{tr('ws.alice.ph_note')}</p>
      <div className="c4-row">
        <label className="c4-field">{tr('ws.alice.ph_levels')} <input type="number" min={1} value={levels} onChange={e => setLevels(e.target.value)} style={{ width: 60 }} data-testid="f185-ph-levels" /></label>
        <label className="c4-field">{tr('ws.alice.ph_sections')} <input value={sections} onChange={e => setSections(e.target.value)} size={28} data-testid="f185-ph-sections" /></label>
      </div>
      <h4>{tr('ws.alice.ph_recipes')}</h4>
      {draft.recipes.map(r => <Check key={r.uid} checked={recs.includes(r.name)} label={r.name} testid={'f185-ph-r-' + r.uid}
        onChange={on => setRecs(xs => (on ? [...xs.filter(x => x !== r.name), r.name] : xs.filter(x => x !== r.name)))} />)}
      <label>{tr('ws.alice.ph_qty')}<br /><textarea rows={3} cols={30} value={qty} onChange={e => setQty(e.target.value)} placeholder={tr('ws.alice.ph_qty_ph')} data-testid="f185-ph-qty" /></label>
      <div className="c4-row"><Btn kind="primary" data-testid="f185-ph-build" disabled={!recs.length} onClick={build}>{tr('ws.alice.ph_build')}</Btn></div>
      {err ? <p role="alert" data-testid="f185-ph-err">{err}</p> : null}
    </Sec>
    {ph ? <Sec title={tr('ws.alice.rz_title')} testid="f185-rezone">
      <Btn data-testid="f185-rz-run" onClick={() => setSweep(zoneSweep(project, [1, 2, 3, 4, 5, 6]))}>{tr('ws.alice.rz_run')}</Btn>
      {sweep ? <table className="c4-tbl"><thead><tr><th>{tr('ws.alice.rz_sections')}</th><th>{tr('ws.alice.c_days')}</th><th>{tr('ws.alice.c_cost')}</th><th /></tr></thead>
        <tbody>{sweep.map(s => <tr key={s.sections} data-testid={'f185-rz-' + s.sections}><td>{s.sections}</td><td>{s.ok ? s.finish : '-'}</td><td>{s.ok ? Math.round(s.cost).toLocaleString('en-GB') : '-'}</td>
          <td>{s.ok ? <Btn onClick={() => commit(rezone(project, s.sections), tr('ws.alice.rz_applied', { n: s.sections }))}>{tr('ws.alice.apply')}</Btn> : null}</td></tr>)}</tbody></table> : null}
    </Sec> : null}
  </>;
}
