import layouts from './demoLayouts.json' with { type: 'json' };
import { enrichDemoProject } from './demoEnrich.js';
import { solveCPM } from '../engine/engine.js';

export interface DemoLayoutPaneSpec {
  form: string;
  source: string;
  measure?: string;
  period?: string;
  cumulative?: boolean;
  height?: number;
  count?: number;
  phase?: boolean;
}

export interface DemoLayoutSpec {
  code: string;
  name: string;
  unit?: string;
  columns: Array<[string, number]>;
  panes: DemoLayoutPaneSpec[];
}

export interface TrainingColumn {
  field: string;
  width: number;
  flag: number;
}

export interface TrainingPane {
  v: number;
  id: string;
  title: string;
  form: string;
  query: Record<string, any>;
  options: { height?: number; followFilters: boolean };
}

const aliases: Record<string, string> = { UF00: 'TC_START', UF01: 'TC_FINISH', UF02: 'DISC', UF04: 'RISK_CLS', Volume_do_Material: 'VolPlan', Tipo_DIR_IND: 'DISC', resp_desvcio_meta: 'BOQ_REF', moral_equip: 'TC_START', imag_empr: 'TC_FINISH' };
const modifiers: Record<string, string> = { fix: 'fixed', tim: 'perHour', prf: 'perVolume', pln: 'remaining', asp: 'actual', res: 'remaining' };

function columnsOf(layout: DemoLayoutSpec, ext: Record<string, any>): TrainingColumn[] {
  const groups: Record<string, [string, Array<{ code: string }>]> = { c: ['CostComp:', ext.F32.components], s: ['CentCost:', ext.F58.centres], m: ['Material:', ext.F59.materials] };
  const columns = new Map<string, TrainingColumn>();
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

const CASH_SPENDS: Record<string, string[]> = { 550: ['expense', 'income', 'balance'], 560: ['income', 'expense'], 570: ['balance', 'income', 'expense'] };

function panesOf(layout: DemoLayoutSpec, code: string, p: Record<string, any>): TrainingPane[] {
  const mats: Array<{ id: string; name: string }> = p.ext.F59.materials;
  const resources: Array<{ id: string; name?: string; rate?: number }> = p.resources || [];
  const phases = [...new Set<string>(p.activities.filter((a: any) => a.dur > 0 && a.status !== 'Complete' && Object.keys(a.req || {}).some(id => resources.some(r => r.id === id && (r.rate ?? 0) > 0))).map((a: any) => a.wbs).filter((w: unknown): w is string => typeof w === 'string' && w.length > 0 && w.length <= 64))];
  return layout.panes.map(({ form, source, measure, period, cumulative, height, count = 1, phase }, i) => {
    const query: Record<string, any> = { source, period, cumulative };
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
    } else if (layout.code in CASH_SPENDS) {
      query.source = 'cash';
      query.spend = CASH_SPENDS[layout.code][i];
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

export function trainingDemo<T extends Record<string, any> | null | undefined>(project: T, kind?: string, startDate?: string): T {
  if (!project?.activities?.length) return project;
  const typedLayouts = layouts as unknown as DemoLayoutSpec[];
  const existing: Record<string, any> = project.ext?.SPMODES || {}, modes: any[] = [...(existing.modes || [])];
  if (existing.trainingVersion) return project;
  const native = typedLayouts.every(l => modes.some(m => m.code === l.code && m.name?.replaceAll('зг', 'çã') === l.name));
  if (!native && modes.some(m => m.gantt?.view)) return project;
  const p: Record<string, any> = native || project.ext?.F59?.materials?.length && project.ext?.TLC && project.ext?.F32?.components?.length && project.ext?.F58?.centres?.length && project.ext?.F64?.tranches?.length && project.ext?.F49?.fields?.some((f: any) => f.code === 'TC_FINISH') && project.dictionaries?.roles?.length
    ? project
    : enrichDemoProject({ ...project, activities: project.activities.map((a: any) => ({ ...a })) }, kind);
  const ext: Record<string, any> = { ...p.ext }, tranches: any[] = ext.F64.tranches;
  if (tranches.some(t => !t.date && t.act)) {
    const cpm = solveCPM(p), base = Date.parse(startDate || p.startDate || '2024-07-15');
    ext.F64 = { ...ext.F64, tranches: tranches.map(t => t.date || !Number.isFinite(base + cpm.F?.[t.act]) ? t : { ...t, date: new Date(base + cpm.F[t.act] * 86400000).toISOString().slice(0, 10) }) };
  }
  if (native) {
    for (const [idx, mode] of modes.entries()) {
      const layout = typedLayouts.find(l => l.code === mode.code);
      if (!layout) continue;
      modes[idx] = {
        ...mode, name: layout.name,
        panes: mode.panes.map((pane: any, i: number) => {
          const query = { ...pane.query };
          if (query.source === 'material') query.ids = query.ids.map((id: string) => ext.F59.materials.find((m: any) => m.code === id)?.id || id);
          if (mode.code === '035' && i) query.owner = { type: 'phase', id: p.activities.map((a: any) => a.wbs?.split(' / ').slice(0, 2).join(' / ')).find((w: string | undefined) => w?.endsWith(i === 1 ? ' / indireto' : ' / direto')) };
          if (query.source === 'userfield') { delete query.owner; query.measure = i ? 'TC_START' : 'TC_FINISH'; }
          return { ...pane, query };
        }),
      };
    }
  }
  const used = new Set(modes.map(m => m.code)), report = [...(existing.report || [])];
  for (const layout of typedLayouts) {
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
  return { ...p, ext } as unknown as T;
}
