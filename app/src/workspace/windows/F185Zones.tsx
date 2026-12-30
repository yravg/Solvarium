// F185 Zones tab (ALICE parity G26, docs/roadmap/alice-parity.md): a placeholder model when no BIM exists (levels x sections, the recipes in
// build order, quantities per level split over the sections) and re-zoning as a parameter: score 1..6 sections per level and apply one.
// Logic: analysis/alice/zones.js. G15 baseline from a BIM model: an IFC file read by the IFC reader (logic/ifcBind.js), a recipe per IFC class,
// elements with size props and supports (analysis/alice/ifcModel.js); 4D playback of the result is the IFC window's (F12).
import React, { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { tr } from '../../i18n/index.js';
import { Sec, Btn, Check } from './c04kit.tsx';
import { placeholderProject, rezone, zoneSweep } from '../../analysis/alice/zones.ts';
import { ifcElements } from '../../analysis/alice/ifcModel.ts';
import { recipeProject } from '../../analysis/alice/recipeMatrix.ts';
import { readIfc } from '../logic/ifcBind.ts';
import { sampleEvent } from '../../projects/demoFiles.ts';
import SampleChoice from './SampleChoice.tsx';

interface AliceRecipe {
  uid: string;
  name: string;
}

interface AlicePlaceholder {
  levels: number;
  sections: string | string[];
  recipes: string[];
  quantities?: Record<string, number>;
}

interface AliceProject {
  name?: string;
  alice?: {
    placeholder?: AlicePlaceholder;
    hoursPerDay?: number;
  };
}

interface IfcState {
  read: { groups: { cls: string }[] };
  classes: string[];
  name: string;
}

interface ZoneSweepRow {
  sections: number;
  ok: boolean;
  finish: number;
  cost: number;
}

export interface F185ZonesProps {
  api: unknown;
  project: AliceProject;
  draft: { recipes: AliceRecipe[] };
  commit: (project: unknown, label: string) => void;
}

const parseQty = (text: string): Record<string, number> => Object.fromEntries(
  text
    .split('\n')
    .map((l) => l.split('=').map((x) => x.trim()))
    .filter(([k, v]) => k && v !== undefined && Number.isFinite(+v))
    .map(([k, v]) => [k, +v])
);

export default function F185Zones({ api, project, draft, commit }: F185ZonesProps) {
  const ph = project.alice && project.alice.placeholder;
  const [levels, setLevels] = useState<number | string>(ph ? ph.levels : 3);
  const [sections, setSections] = useState<string>(ph ? ([] as string[]).concat(ph.sections).join(', ') : 'East, Center, West');
  const [recs, setRecs] = useState<string[]>(ph ? ph.recipes : draft.recipes.map((r) => r.name));
  const [qty, setQty] = useState<string>(ph ? Object.entries(ph.quantities || {}).map(([k, v]) => k + ' = ' + v).join('\n') : '');
  const [sweep, setSweep] = useState<ZoneSweepRow[] | null>(null);
  const [err, setErr] = useState<string>('');
  const [ifc, setIfc] = useState<IfcState | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});
  const ifcRef = useRef<HTMLInputElement | null>(null);
  const [askSample, setAskSample] = useState<boolean>(false);

  const openIfc = async (e: ChangeEvent<HTMLInputElement> | { target: { files?: File[] | FileList | null; value: string } }) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const read = readIfc(await f.text()) as { groups: { cls: string }[] };
      const classes = [...new Set(read.groups.map((g) => g.cls))].sort();
      setIfc({ read, classes, name: f.name });
      setMap(Object.fromEntries(classes.map((c) => [c, (draft.recipes.find((r) => c.toLowerCase().includes(r.name.toLowerCase())) || { name: '' }).name || ''])));
      setErr('');
    } catch (x: unknown) {
      setErr(String(x instanceof Error ? x.message : x));
    }
  };
  const buildIfc = () => {
    if (!ifc) return;
    const r = ifcElements(ifc.read, Object.fromEntries(Object.entries(map).filter(([, v]) => v))) as { elements: unknown[]; skipped: number };
    if (!r.elements.length) { setErr(tr('ws.alice.ifc_none')); return; }
    const p = (recipeProject as (d: unknown, opts: Record<string, unknown>) => { project: unknown })(draft, { elements: r.elements, hoursPerDay: (project.alice && project.alice.hoursPerDay) || 8, name: project.name }).project;
    commit(p, tr('ws.alice.ifc_built', { n: r.elements.length, skipped: r.skipped }));
  };
  const build = () => {
    const secs = /^\d+$/.test(sections.trim()) ? +sections.trim() : sections.split(',').map((s) => s.trim()).filter(Boolean);
    try {
      commit((placeholderProject(draft, { levels: +levels, sections: secs, recipes: recs, quantities: parseQty(qty) }, { hoursPerDay: (project.alice && project.alice.hoursPerDay) || 8, name: project.name }) as { project: unknown }).project, tr('ws.alice.ph_built'));
      setErr('');
      setSweep(null);
    } catch (e: unknown) {
      setErr(String(e instanceof Error ? e.message : e));
    }
  };
  return <>
    <Sec title={tr('ws.alice.ph_title')} testid="f185-zones">
      <p>{tr('ws.alice.ph_note')}</p>
      <div className="c4-row">
        <label className="c4-field">{tr('ws.alice.ph_levels')} <input type="number" min={1} value={levels} onChange={(e) => setLevels(e.target.value)} style={{ width: 60 }} data-testid="f185-ph-levels" /></label>
        <label className="c4-field">{tr('ws.alice.ph_sections')} <input value={sections} onChange={(e) => setSections(e.target.value)} size={28} data-testid="f185-ph-sections" /></label>
      </div>
      <h4>{tr('ws.alice.ph_recipes')}</h4>
      {draft.recipes.map((r) => <Check key={r.uid} checked={recs.includes(r.name)} label={r.name} testid={'f185-ph-r-' + r.uid}
        onChange={(on) => setRecs((xs) => (on ? [...xs.filter((x) => x !== r.name), r.name] : xs.filter((x) => x !== r.name)))} />)}
      <label>{tr('ws.alice.ph_qty')}<br /><textarea rows={3} cols={30} value={qty} onChange={(e) => setQty(e.target.value)} placeholder={tr('ws.alice.ph_qty_ph')} data-testid="f185-ph-qty" /></label>
      <div className="c4-row"><Btn kind="primary" data-testid="f185-ph-build" disabled={!recs.length} onClick={build}>{tr('ws.alice.ph_build')}</Btn></div>
      {err ? <p role="alert" data-testid="f185-ph-err">{err}</p> : null}
    </Sec>
    <Sec title={tr('ws.alice.ifc_title')} testid="f185-ifc">
      <p>{tr('ws.alice.ifc_note')}</p>
      <Btn data-testid="f185-ifc-open" onClick={() => ifcRef.current && ifcRef.current.click()}>{tr('ws.alice.ifc_open')}</Btn>
      <Btn data-testid="f185-ifc-sample" onClick={() => setAskSample(true)}>{tr('ws.alice.ifc_sample')}</Btn>
      {askSample ? <SampleChoice api={api as never} what="ifc" note="ws.msample.note_baseline" onHere={(f) => openIfc(sampleEvent(f))} onError={setErr} onClose={() => setAskSample(false)} /> : null}
      <input ref={ifcRef} type="file" hidden accept=".ifc" onChange={openIfc} />
      {ifc ? <>
        <table className="c4-tbl"><thead><tr><th>{tr('ws.alice.ifc_class')}</th><th>{tr('ws.alice.c_name')}</th></tr></thead>
          <tbody>{ifc.classes.map((c) => <tr key={c}><td>{c}</td><td><select aria-label={tr('ws.alice.c_name') + ' ' + c} value={map[c] || ''} onChange={(e) => setMap((m) => ({ ...m, [c]: e.target.value }))} data-testid={'f185-ifc-map-' + c}>
            <option value="">{tr('ws.alice.ifc_skip')}</option>{draft.recipes.map((r) => <option key={r.uid} value={r.name}>{r.name}</option>)}</select></td></tr>)}</tbody></table>
        <Btn kind="primary" data-testid="f185-ifc-build" disabled={!Object.values(map).some(Boolean)} onClick={buildIfc}>{tr('ws.alice.ifc_build')}</Btn>
      </> : null}
    </Sec>
    {ph ? <Sec title={tr('ws.alice.rz_title')} testid="f185-rezone">
      <Btn data-testid="f185-rz-run" onClick={() => setSweep(zoneSweep(project, [1, 2, 3, 4, 5, 6]) as ZoneSweepRow[])}>{tr('ws.alice.rz_run')}</Btn>
      {sweep ? <table className="c4-tbl"><thead><tr><th>{tr('ws.alice.rz_sections')}</th><th>{tr('ws.alice.c_days')}</th><th>{tr('ws.alice.c_cost')}</th><th /></tr></thead>
        <tbody>{sweep.map((s) => <tr key={s.sections} data-testid={'f185-rz-' + s.sections}><td>{s.sections}</td><td>{s.ok ? s.finish : '-'}</td><td>{s.ok ? Math.round(s.cost).toLocaleString('en-GB') : '-'}</td>
          <td>{s.ok ? <Btn onClick={() => commit(rezone(project, s.sections), tr('ws.alice.rz_applied', { n: s.sections }))}>{tr('ws.alice.apply')}</Btn> : null}</td></tr>)}</tbody></table> : null}
    </Sec> : null}
  </>;
}
