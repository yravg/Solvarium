// F185 Recipes (ALICE parity, docs/roadmap/alice-parity.md G2, G3, G8, G9, G19, G22, G23): the recipes of a schedule opened from an ALICE
// Recipe Matrix (project.alice.model). Recipes tab: list with status, Copy / Delete / Save to library, the operations of one recipe (precedence,
// crew, min / max crews, duration formula, continuity, calendar) with the hours they give on the elements and the recipe graph; Apply rebuilds the
// schedule through api.commit; Export writes the Recipe Matrix back; Import takes the ticked recipes of another book. Adjacency tab: groups typed
// as elements, links and starting points (ALICE draws them on the 3D model), checked and solved into work fronts. Library tab: recipes kept in
// this browser (api.prefs) for every project. All logic lives in analysis/alice/*; this file is only the screen.
import React from 'react';
import { tr, addStrings, useLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/alice.json' with { type: 'json' };
import { Sec, Btn, Chip, Check, Tabs, useAppRev } from './c04kit.tsx';
import { readSchedule } from '../../io/readSchedule.js';
import { sampleEvent } from '../../projects/demoFiles.ts';
import SampleChoice from './SampleChoice.tsx';
import { parseRecipeMatrix, recipeWorkbook, csvRows, exportRecipeMatrix, slug } from '../../analysis/alice/recipeMatrix.ts';
import { amountProblems } from '../../analysis/alice/formula.ts';
import { roundInterval } from '../../analysis/alice/roundUp.ts';
import { recipeStatus, copyRecipe, deleteRecipe, updateOp, mergeRecipes, libraryAdd, fromLibrary, recipeGraph, rebuild, setSequences } from '../../analysis/alice/recipeEdit.ts';
import { elementsOf, checkGroups, solveAdjacency } from '../../analysis/alice/adjacency.ts';
import { WORKWEEKS } from '../../analysis/alice/operations.ts';
import { autoParametrize } from '../../analysis/alice/autoParam.ts';
import { rateDurations } from '../../analysis/alice/rateDur.ts';
import { crewLike } from '../logic/generate.ts';
import { writeXlsx, download, XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import F185WhatIfRaw from './F185WhatIf.tsx';
import F185ZonesRaw from './F185Zones.tsx';
const F185WhatIf = F185WhatIfRaw as any;
const F185Zones = F185ZonesRaw as any;
import type { WinApi, WinWindowProps } from './winApi.ts';

addStrings(strings);

const fmtH = (xs: any) => {
  if (!xs.length) return '';
  if (xs.some((h: any) => !Number.isFinite(h))) return '#VALUE';
  const lo = Math.min(...xs), hi = Math.max(...xs), r = (v: any) => Math.round(v * 100) / 100;
  return lo === hi ? String(r(lo)) : r(lo) + ' - ' + r(hi);
};

async function matrixOf(file: any) {
  const buf = await file.arrayBuffer();
  if (/\.csv$/i.test(file.name)) { const rows = csvRows(buf); return rows.length ? parseRecipeMatrix(rows, []) : null; }
  const wb = recipeWorkbook(buf);
  return wb ? parseRecipeMatrix(wb.recipes, wb.pool) : null;
}

function Graph({ recipe }: any) {
  const g = recipeGraph(recipe), pos = new Map(), rows = new Map();
  for (const n of g.nodes) { const k = rows.get(n.layer) || 0; rows.set(n.layer, k + 1); pos.set(n.id, { x: 10 + n.layer * 150, y: 10 + k * 44 }); }
  const w = 10 + (Math.max(...g.nodes.map((n: any) => n.layer)) + 1) * 150, h = 20 + Math.max(...rows.values()) * 44;
  return (
    <svg width={w} height={h} role="img" aria-label={tr('ws.alice.graph')} data-testid="f185-graph" style={{ maxWidth: '100%' }}>
      {g.edges.map((e: any, i?: any) => { const a = pos.get(e.from), b = pos.get(e.to); return a && b ? <g key={i}><line x1={a.x + 130} y1={a.y + 15} x2={b.x} y2={b.y + 15} stroke="currentColor" opacity=".5" /><text x={(a.x + 130 + b.x) / 2} y={(a.y + b.y) / 2 + 11} fontSize="10">{e.label}</text></g> : null; })}
      {g.nodes.map((n: any) => { const p = pos.get(n.id); return <g key={n.id}><rect x={p.x} y={p.y} width="130" height="30" rx="4" fill="none" stroke="currentColor" /><text x={p.x + 6} y={p.y + 19} fontSize="11">{(typeof n.id === 'number' ? n.id + ' ' : '') + n.name.slice(0, 20)}</text></g>; })}
    </svg>
  );
}

export default function F185Window({ api, props }: WinWindowProps) {
  useLocale();
  useAppRev(api);
  const p = api.project(), a = (p && p.alice) || null;
  const [draft, setDraft] = React.useState(() => (a && a.model) || null), [dirty, setDirty] = React.useState(false);
  const [tab, setTab] = React.useState((props && props.tab) || 'recipes'), [sel, setSel] = React.useState<any>(null), [msg, setMsg] = React.useState('');
  const [incoming, setIncoming] = React.useState<any>(null), [pick, setPick] = React.useState<any[]>([]);
  React.useEffect(() => { if (props && props.tab) setTab(props.tab); }, [props && props.tab, props && props.token]); // deep link: openFeature('F185', { tab, token })
  const prefs = React.useMemo(() => api.prefs('F185'), [api]), [lib, setLib] = React.useState(() => prefs.get('library', []) || []);
  const [groups, setGroups] = React.useState(() => (a && a.adjacency) || []);
  const [seqText, setSeqText] = React.useState(() => ((a && a.sequences) || []).map((q: any) => q.join(' > ')).join('\n'));
  const [rates, setRates] = React.useState(() => ({ ...((p && p.ext && p.ext.ALICE_RATES) || {}) }));
  const [round, setRound] = React.useState(() => roundInterval(p && p.ext && p.ext.ALICE_ROUND));
  React.useEffect(() => { if (!dirty) setDraft((a && a.model) || null); }, [a && a.model]); // eslint-disable-line react-hooks/exhaustive-deps
  const fileRef = React.useRef<any>(null), impRef = React.useRef<any>(null), [askSample, setAskSample] = React.useState(false);

  const commit = (project: any, label?: any) => { const r = api.commit(project, label); setMsg(r && r.ok ? label : tr('ws.alice.not_applied', { e: (r && r.error) || '' })); return r && r.ok; };
  const edit = (m: any) => { setDraft(m); setDirty(true); };

  if (!a || !draft) {
    const open = async (e: any) => {
      const f = e.target.files && e.target.files[0]; e.target.value = '';
      if (!f) return;
      try { const r = readSchedule(await f.arrayBuffer(), f.name); if ((r as any).project && (r as any).project.alice) commit((r as any).project, tr('ws.alice.opened')); else setMsg(tr('ws.alice.not_matrix')); }
      catch (err) { setMsg(String(err && (err as any).message || err)); }
    };
    return (
      <div className="c4-body" data-testid="f185">
        <p data-testid="f185-empty">{tr('ws.alice.empty')}</p>
        <Btn kind="primary" data-testid="f185-open" onClick={() => fileRef.current && fileRef.current.click()}>{tr('ws.alice.open')}</Btn>
        <Btn data-testid="f185-sample" onClick={() => setAskSample(true)}>{tr('ws.alice.sample')}</Btn>
        {askSample ? <SampleChoice api={api} what="recipes" note="ws.msample.note_recipes" onHere={(f: any) => open(sampleEvent(f))} onError={setMsg} onClose={() => setAskSample(false)} /> : null}
        <input ref={fileRef} type="file" hidden accept=".csv,.xlsx,.xlsm" onChange={open} />
        {p ? <>
          <p>{tr('ws.alice.auto_note')}</p>
          <Btn data-testid="f185-autoparam" onClick={() => { const r = autoParametrize((p as any)); if (r.added) commit(r.project, tr('ws.alice.auto_done', { n: r.added })); else setMsg(tr('ws.alice.auto_none')); }}>{tr('ws.alice.auto')}</Btn>
          <Sec title={tr('ws.alice.rates_title')} testid="f185-rates">
            <p>{tr('ws.alice.rates_note')}</p>
            <div className="c4-row">{(p as any)!.resources.filter(crewLike).map((r: any) => <label key={r.id} className="c4-field">{r.name || r.id} <input type="number" min={0} step="any" value={rates[r.id] ?? ''}
              onChange={(e: any) => setRates((x: any) => ({ ...x, [r.id]: e.target.value }))} style={{ width: 80 }} data-testid={'f185-rate-' + r.id} /></label>)}</div>
            <label className="c4-field">{tr('ws.alice.round_label')} <select aria-label={tr('ws.alice.round_label')} data-testid="f185-round" disabled={!(p as any)!.resources.some((r: any) => crewLike(r) && +rates[r.id] > 0)} value={round} onChange={(e: any) => setRound((+e.target.value as any))}>{[1, 5, 10].map((n: any) => <option key={n} value={n}>{n}</option>)}</select></label>
            <Btn data-testid="f185-rates-apply" onClick={() => { const rateOn = (p as any)!.resources.some((r: any) => crewLike(r) && +rates[r.id] > 0); const r = rateDurations((p as any), rates, rateOn ? round : 1); if (r.changed.length) commit(r.project, tr('ws.alice.rates_done', { n: r.changed.length })); else setMsg(tr('ws.alice.rates_none')); }}>{tr('ws.alice.rates_apply')}</Btn>
          </Sec>
        </> : null}
        {msg ? <p role="status" data-testid="f185-msg">{msg}</p> : null}
      </div>
    );
  }

  const recipe = draft.recipes.find((r: any) => r.uid === sel) || draft.recipes[0];
  const hoursOf = (uid: any, num?: any) => p!.activities.filter((x: any) => x.alice && x.alice.recipe === uid && x.alice.num === num).map((x: any) => x.alice.hours);
  const poolRate = !!(draft.pool && Object.values(draft.pool.rates || {}).some((v: any) => +v > 0));
  const apply = () => {
    const step = poolRate ? round : roundInterval(p!.ext && p!.ext.ALICE_ROUND);
    const base = step === 1 ? p : { ...p, ext: { ...(p!.ext || {}), ALICE_ROUND: step } };
    if (commit(rebuild((base as any), draft).project, tr('ws.alice.applied'))) setDirty(false);
  };
  const exportBook = () => { const m = exportRecipeMatrix(draft); download('recipe-matrix.xlsx', writeXlsx([{ name: 'Recipes', rows: m.recipes }, { name: 'Resource pool', rows: m.pool }]), XLSX_MIME); };
  const importFile = async (e: any) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { const m = await matrixOf(f); if (!m) { setMsg(tr('ws.alice.not_matrix')); return; } setIncoming(m); setPick(m.recipes.map((r: any) => r.name)); }
    catch (err) { setMsg(String(err && (err as any).message || err)); }
  };
  const saveLib = (next: any) => { setLib(next); prefs.set('library', next); };

  const els = [...elementsOf((p as any)).keys()];
  const setG = (i: any, patch?: any) => setGroups((gs: any) => gs.map((g: any, k?: any) => (k === i ? { ...g, ...patch } : g)));
  const toggle = (xs: any, v?: any, on?: any) => (on ? [...new Set([...(xs || []), v])] : (xs || []).filter((x: any) => x !== v));
  const errors = checkGroups(groups).errors;
  const withGroups = { ...p, alice: { ...a, adjacency: groups } };
  const solve = () => {
    const r = solveAdjacency((withGroups as any), groups, { seed: 1, tries: 60 });
    if (!r.ok) { setMsg(r.errors.join('; ')); return; }
    commit(r.project, tr('ws.alice.solved', { f: r.finish, n: r.tried }));
  };

  return (
    <div className="c4-body" data-testid="f185">
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'recipes', label: tr('ws.alice.tab_recipes') }, { v: 'adjacency', label: tr('ws.alice.tab_adjacency') }, { v: 'library', label: tr('ws.alice.tab_library') }, { v: 'whatif', label: tr('ws.alice.tab_whatif') }, { v: 'zones', label: tr('ws.alice.tab_zones') }]} />
      {msg ? <p role="status" data-testid="f185-msg">{msg}</p> : null}

      {tab === 'recipes' ? <>
        <div className="c4-row">
          <Btn kind="primary" data-testid="f185-apply" disabled={!dirty} onClick={apply}>{tr('ws.alice.apply')}</Btn>
          <label className="c4-field">{tr('ws.alice.round_label')} <select aria-label={tr('ws.alice.round_label')} data-testid="f185-round" disabled={!poolRate} value={round} onChange={(e: any) => setRound((+e.target.value as any))}>{[1, 5, 10].map((n: any) => <option key={n} value={n}>{n}</option>)}</select></label>
          <Btn data-testid="f185-export" onClick={exportBook}>{tr('ws.alice.export')}</Btn>
          <Btn data-testid="f185-import" onClick={() => impRef.current && impRef.current.click()}>{tr('ws.alice.import_sel')}</Btn>
          <input ref={impRef} type="file" hidden accept=".csv,.xlsx,.xlsm" onChange={importFile} />
          {dirty ? <Chip kind="warn" testid="f185-dirty">{tr('ws.alice.dirty')}</Chip> : null}
        </div>
        {incoming ? <Sec title={tr('ws.alice.import_sel')} testid="f185-import-pick">
          <p>{tr('ws.alice.import_pick')}</p>
          {incoming.recipes.map((r: any) => <Check key={r.uid} checked={pick.includes(r.name)} onChange={(on: any) => setPick((xs: any) => toggle(xs, r.name, on))} label={r.name}
            sub={tr(draft.recipes.some((x: any) => x.name === r.name) ? 'ws.alice.existing' : 'ws.alice.new')} testid={'f185-pick-' + r.uid} />)}
          <Btn kind="primary" data-testid="f185-import-go" disabled={!pick.length} onClick={() => { edit(mergeRecipes(draft, incoming, pick)); setIncoming(null); }}>{tr('ws.alice.import_go')}</Btn>
          <Btn onClick={() => setIncoming(null)}>{tr('ws.alice.cancel')}</Btn>
        </Sec> : null}
        <Sec title={tr('ws.alice.tab_recipes')} testid="f185-list">
          <table className="c4-tbl"><thead><tr><th>{tr('ws.alice.c_name')}</th><th>{tr('ws.alice.c_type')}</th><th>{tr('ws.alice.c_ops')}</th><th>{tr('ws.alice.c_status')}</th><th /></tr></thead>
            <tbody>{draft.recipes.map((r: any) => {
              const st = recipeStatus(r);
              return (
                <tr key={r.uid} aria-selected={recipe && r.uid === recipe.uid} data-testid={'f185-recipe-' + r.uid}>
                  <td><button type="button" className="c4-link" onClick={() => setSel(r.uid)}>{r.name}</button></td><td>{r.type}</td><td>{r.ops.length}</td>
                  <td><Chip kind={st.state === 'ok' ? 'good' : st.state === 'warning' ? 'warn' : 'bad'} title={st.warnings.join('\n')}>{st.state === 'warning' ? tr('ws.alice.st_warning', { n: st.warnings.length }) : tr('ws.alice.st_' + st.state)}</Chip></td>
                  <td>
                    <Btn data-testid={'f185-copy-' + r.uid} onClick={() => edit(copyRecipe(draft, r.uid))}>{tr('ws.alice.copy')}</Btn>
                    <Btn data-testid={'f185-delete-' + r.uid} onClick={() => { const d = deleteRecipe(draft, r.uid); edit(d.model); if (d.warnings.length) setMsg(d.warnings.join('; ')); }}>{tr('ws.alice.delete')}</Btn>
                    <Btn data-testid={'f185-lib-' + r.uid} onClick={() => { saveLib(libraryAdd((lib as any), r)); setMsg(tr('ws.alice.saved_library', { name: r.name })); }}>{tr('ws.alice.to_library')}</Btn>
                  </td>
                </tr>);
            })}</tbody></table>
        </Sec>
        {recipe ? <Sec title={recipe.name} testid="f185-ops">
          {recipeStatus(recipe).warnings.length ? <ul data-testid="f185-warnings">{recipeStatus(recipe).warnings.map((w: any) => <li key={w}>{w}</li>)}</ul> : null}
          <table className="c4-tbl"><thead><tr>{['c_num', 'c_op', 'c_prec', 'c_crew', 'c_min', 'c_max', 'c_dur', 'c_hours', 'c_cont', 'c_cal'].map((k: any) => <th key={k}>{tr('ws.alice.' + k)}</th>)}</tr></thead>
            <tbody>{recipe.ops.map((o: any) => {
              const up = (patch: any) => edit(updateOp(draft, recipe.uid, o.num, patch));
              const lbl = (k: any) => tr('ws.alice.' + k) + ' ' + o.num;
              return (
                <tr key={o.num} data-testid={'f185-op-' + o.num}>
                  <td>{o.num}</td><td>{o.name}</td>
                  <td><input aria-label={lbl('c_prec')} value={o.precedence || ''} onChange={(e: any) => up({ precedence: e.target.value })} size={10} /></td>
                  <td><input aria-label={lbl('c_crew')} value={o.crew || ''} onChange={(e: any) => up({ crew: e.target.value })} size={12} />
                    {amountProblems([...(o.equipment || []), ...(o.amounts || [])], { num_crews: o.min || 0, ['res.' + slug(o.crew || '')]: o.min || 0 }).length ? <div data-testid={'f185-amt-' + o.num}>{tr('ws.alice.amount_value')}</div> : null}</td>
                  <td><input aria-label={lbl('c_min')} type="number" min={0} value={o.min ?? ''} onChange={(e: any) => up({ min: Math.max(0, +e.target.value || 0) })} style={{ width: 52 }} /></td>
                  <td><input aria-label={lbl('c_max')} type="number" min={0} value={o.max ?? ''} onChange={(e: any) => up({ max: Math.max(0, +e.target.value || 0) })} style={{ width: 52 }} /></td>
                  <td><input aria-label={lbl('c_dur')} value={o.duration || ''} onChange={(e: any) => up({ duration: e.target.value })} size={14} data-testid={'f185-dur-' + o.num} /></td>
                  <td data-testid={'f185-hours-' + o.num}>{fmtH(hoursOf(recipe.uid, o.num))}</td>
                  <td><input type="checkbox" aria-label={lbl('c_cont')} checked={!!o.continuous} onChange={(e: any) => up({ continuous: e.target.checked })} /></td>
                  <td><select aria-label={lbl('c_cal')} value={o.calendar || 'Default Calendar'} onChange={(e: any) => up({ calendar: e.target.value === 'Default Calendar' ? undefined : e.target.value })}>
                    {Object.keys(WORKWEEKS).map((c: any) => <option key={c} value={c}>{c}</option>)}</select></td>
                </tr>);
            })}</tbody></table>
          <h4>{tr('ws.alice.graph')}</h4>
          <Graph recipe={recipe} />
        </Sec> : null}
      </> : null}

      {tab === 'adjacency' ? <Sec title={tr('ws.alice.groups')} testid="f185-adjacency">
        <p>{tr('ws.alice.links_note')}</p>
        {groups.map((g: any, i?: any) => (
          <fieldset key={i} data-testid={'f185-group-' + i}>
            <legend><input aria-label={tr('ws.alice.group_name')} value={g.name} onChange={(e: any) => setG(i, { name: e.target.value })} /></legend>
            <p>{tr('ws.alice.counts', { e: (g.elements || []).length, s: (g.starts || []).length })}</p>
            <table className="c4-tbl"><thead><tr><th>{tr('ws.alice.elements')}</th><th>{tr('ws.alice.in_group')}</th><th>{tr('ws.alice.starts')}</th></tr></thead>
              <tbody>{els.map((e: any) => <tr key={e}><td>{e}</td>
                <td><input type="checkbox" aria-label={tr('ws.alice.elements') + ' ' + e} checked={(g.elements || []).includes(e)} onChange={(ev: any) => setG(i, { elements: toggle(g.elements, e, ev.target.checked), starts: ev.target.checked ? g.starts : toggle(g.starts, e, false) })} /></td>
                <td><input type="checkbox" aria-label={tr('ws.alice.starts') + ' ' + e} disabled={!(g.elements || []).includes(e)} checked={(g.starts || []).includes(e)} onChange={(ev: any) => setG(i, { starts: toggle(g.starts, e, ev.target.checked) })} /></td></tr>)}</tbody></table>
            <label>{tr('ws.alice.links')}<br />
              <textarea rows={4} cols={40} data-testid={'f185-links-' + i} defaultValue={(g.links || []).map((l: any) => l.join('-')).join('\n')}
                onChange={(e: any) => setG(i, { links: e.target.value.split('\n').map((s: any) => s.split('-').map((x: any) => x.trim())).filter((l: any) => l.length === 2 && l[0] && l[1]) })} /></label>
            <Btn onClick={() => setGroups((gs: any) => gs.filter((_: any, k?: any) => k !== i))}>{tr('ws.alice.delete')}</Btn>
          </fieldset>))}
        <div className="c4-row">
          <Btn data-testid="f185-group-new" onClick={() => setGroups((gs: any) => [...gs, { name: tr('ws.alice.group_default', { n: gs.length + 1 }), elements: [], links: [], starts: [] }])}>{tr('ws.alice.group_new')}</Btn>
          <Btn data-testid="f185-groups-save" onClick={() => commit(withGroups, tr('ws.alice.groups_saved'))}>{tr('ws.alice.save_groups')}</Btn>
          <Btn kind="primary" data-testid="f185-solve" disabled={!groups.length || errors.length > 0} onClick={solve}>{tr('ws.alice.solve')}</Btn>
        </div>
        {groups.length ? (errors.length ? <ul data-testid="f185-group-errors">{errors.map((e: any) => <li key={e}>{e}</li>)}</ul> : <Chip kind="good" testid="f185-feasible">{tr('ws.alice.feasible')}</Chip>) : null}
      </Sec> : null}

      {tab === 'zones' ? (<F185Zones api={api} project={p} draft={draft} commit={commit} /> as any) : null}
      {tab === 'whatif' ? (<F185WhatIf project={p} commit={commit} /> as any) : null}

      {tab === 'adjacency' ? <Sec title={tr('ws.alice.seq_title')} testid="f185-sequences">
        <p>{tr('ws.alice.seq_note')}</p>
        <textarea rows={3} cols={40} value={seqText} onChange={(e: any) => setSeqText(e.target.value)} placeholder={tr('ws.alice.seq_ph')} aria-label={tr('ws.alice.seq_title')} data-testid="f185-seq-text" />
        <div className="c4-row"><Btn kind="primary" data-testid="f185-seq-save" onClick={() => {
          const r = setSequences((p as any), seqText.split('\n').map((l: any) => l.split('>').map((x: any) => x.trim()).filter(Boolean)).filter((q: any) => q.length > 1));
          if (r.ok) commit(r.project, tr('ws.alice.seq_saved')); else setMsg(r.error);
        }}>{tr('ws.alice.seq_save')}</Btn></div>
      </Sec> : null}

      {tab === 'library' ? <Sec title={tr('ws.alice.tab_library')} testid="f185-library">
        {!(lib as any).length ? <p>{tr('ws.alice.lib_empty')}</p> : (
          <table className="c4-tbl"><tbody>{(lib as any).map((r: any) => (
            <tr key={r.name}><td>{r.name}</td><td>{r.type}</td><td>{r.ops.length}</td>
              <td><Btn data-testid={'f185-libadd-' + r.name} onClick={() => edit(fromLibrary(draft, (lib as any), r.name))}>{tr('ws.alice.lib_add')}</Btn>
                <Btn onClick={() => saveLib((lib as any).filter((x: any) => x.name !== r.name))}>{tr('ws.alice.lib_remove')}</Btn></td></tr>))}</tbody></table>)}
      </Sec> : null}
    </div>
  );
}
