import layouts from './demoLayouts.json' with { type: 'json' };
import { enrichDemoProject } from './demoEnrich.js';
import { solveCPM } from '../engine/engine.js';

const aliases = { UF00: 'TC_START', UF01: 'TC_FINISH', UF02: 'DISC', UF04: 'RISK_CLS', Volume_do_Material: 'VolPlan', Tipo_DIR_IND: 'DISC', resp_desvcio_meta: 'BOQ_REF', moral_equip: 'TC_START', imag_empr: 'TC_FINISH' };
const modifiers = { fix: 'fixed', tim: 'perHour', prf: 'perVolume', pln: 'remaining', asp: 'actual', res: 'remaining' };
function columnsOf(layout, ext) {
  const groups = { c: ['CostComp:', ext.F32.components], s: ['CentCost:', ext.F58.centres], m: ['Material:', ext.F59.materials] };
  const columns = new Map();
  for (const [key, width] of layout.columns) {
    let field = aliases[key] || key;
    const match = /^([csm])_(\w{3})_cod_.*_(\d+)$/.exec(key);
    if (match) {
      const [, group, mod, n] = match, [prefix, rows] = groups[group];
      const item = rows[(Number(n) - 1) % rows.length];
      if (!item) continue;
      field = prefix + item.code + (modifiers[mod] ? '|' + modifiers[mod] : '');
    }
    columns.set(field, { field, width, flag: -1 });
  }
  return [...columns.values()];
}

function panesOf(layout, code, p) {
  const mats = p.ext.F59.materials, resources = p.resources || [];
  const phases = [...new Set(p.activities.filter(a => a.dur > 0 && a.status !== 'Complete' && Object.keys(a.req || {}).some(id => resources.some(r => r.id === id && r.rate > 0))).map(a => a.wbs).filter(w => w && w.length <= 64))];
  return layout.panes.map(({ form, source, measure, period, cumulative, height, count, phase }, i) => {
    const query = { source, period, cumulative };
    let title = layout.name;
    if (source === 'resource') {
      const members = resources.slice(i, i + count);
      if (!members.length) members.push(...resources.slice(0, count));
      query.ids = members.map(r => r.id);
      query.measure = measure;
      if (members.length > 1) query.split = 'member';
      title = members.map(r => r.name || r.id).join(', ') + ' · ' + measure;
    } else if (source === 'material') {
      const mat = mats[(layout.code === '110' ? Math.floor(i / 3) : layout.code === '065' ? 0 : i) % mats.length];
      query.ids = [mat.id];
      query.measure = measure || (layout.code === '110' ? ['in', 'out', 'balance'][i % 3] : 'balance');
      title = mat.name + ' · ' + query.measure;
    } else if (source === 'userfield') {
      query.measure = i ? 'TC_START' : 'TC_FINISH';
      title = query.measure;
    } else if (['550', '560', '570'].includes(layout.code)) {
      query.source = 'cash';
      query.spend = { 550: ['expense','income','balance'], 560: ['income','expense'], 570: ['balance','income','expense'] }[layout.code][i];
      title = query.spend;
    } else if (layout.code === '037' && p.spiderSource?.fileRows?.activitiesCenters?.length) {
      query.split = 'costCentre';
    }
    if (phase && !phases.length && source === 'cost') {
      query.cumulative = i === 1;
      if (i === 2) query.source = 'cash';
      title = i === 1 ? 'Cumulative cost' : 'Cash flow';
    }
    if (phase && phases.length && source === 'cost') {
      const id = phases[(i - 1) % phases.length];
      query.owner = { type: 'phase', id };
      title = id;
    }
    return { v: 1, id: code + '-' + (i + 1), title, form, query, options: { height, followFilters: true } };
  });
}

export function trainingDemo(project, kind, startDate) {
  if (!project?.activities?.length) return project;
  const existing = project.ext?.SPMODES || {}, modes = [...(existing.modes || [])];
  if (existing.trainingVersion) return project;
  const native = layouts.every(l => modes.some(m => m.code === l.code && m.name?.replaceAll('зг', 'çã') === l.name));
  const p = native || project.ext?.F59?.materials?.length && project.ext?.TLC && project.ext?.F32?.components?.length && project.ext?.F58?.centres?.length && project.ext?.F64?.tranches?.length && project.ext?.F49?.fields?.some(f => f.code === 'TC_FINISH') && project.dictionaries?.roles?.length ? project : enrichDemoProject({ ...project, activities: project.activities.map(a => ({ ...a })) }, kind);
  const ext = { ...p.ext }, tranches = ext.F64.tranches;
  if (tranches.some(t => !t.date && t.act)) {
    const cpm = solveCPM(p), base = Date.parse(startDate || p.startDate || '2024-07-15');
    ext.F64 = { ...ext.F64, tranches: tranches.map(t => t.date || !Number.isFinite(base + cpm.F?.[t.act]) ? t : { ...t, date: new Date(base + cpm.F[t.act] * 86400000).toISOString().slice(0, 10) }) };
  }
  if (native) {
    for (const [idx, mode] of modes.entries()) {
      const layout = layouts.find(l => l.code === mode.code);
      if (!layout) continue;
      modes[idx] = { ...mode, name: layout.name, panes: mode.panes.map((pane, i) => {
        const query = { ...pane.query };
        if (query.source === 'material') query.ids = query.ids.map(id => ext.F59.materials.find(m => m.code === id)?.id || id);
        if (mode.code === '035' && i) query.owner = { type: 'phase', id: p.activities.map(a => a.wbs?.split(' / ').slice(0, 2).join(' / ')).find(w => w?.endsWith(i === 1 ? ' / indireto' : ' / direto')) };
        if (query.source === 'userfield') { delete query.owner; query.measure = i ? 'TC_START' : 'TC_FINISH'; }
        return { ...pane, query };
      }) };
    }
  }
  const used = new Set(modes.map(m => m.code)), report = [...(existing.report || [])];
  for (const layout of layouts) {
    if (modes.some(m => m.name === layout.name && m.code === layout.code)) continue;
    let code = layout.code;
    while (used.has(code)) code = 'mp-' + code;
    used.add(code);
    const gantt = { columns: columnsOf(layout, ext), filters: [], sort: null, scale: { unit: layout.unit, begin: null, end: null } };
    const panes = panesOf(layout, code, p);
    modes.push({ code, name: layout.name, gantt, panes, unknownBits: [] });
    report.push({ code, becomes: panes.length ? 'Gantt + panes' : 'Gantt layout', panes: panes.length, result: 'MeuPredio training' });
  }
  ext.SPMODES = { ...existing, modes, report, trainingVersion: 1 };
  return { ...p, ext };
}
