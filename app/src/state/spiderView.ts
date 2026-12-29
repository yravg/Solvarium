import { DEFAULT_SETTINGS } from '../analysis/gantt/settings.js';
import { modeSettings } from '../dashboard/panes.js';
import type { SpiderGanttConfig } from '../io/spiderModes.ts';

type Row = Record<string, any>;
const keyOf = (f: string) => f === 'Name' ? 'name' : f === 'Code' ? 'id' : 'sp_f:' + f;

export function savedFilter(source: string) {
  if (typeof source !== 'string' || !source || source.length > 2048) return null;
  const groups = source.trim().split(/\s+OR\s+/i).map(group => group.split(/\s+AND\s+/i).map(term => {
    const eq = /^(DPH|Code|Name)\s*(!=|=)\s*"([^"]*)"$/i.exec(term);
    const contains = /^Contains\s*\(\s*(Code|Name)\s*;\s*"([^"]*)"\s*\)$/i.exec(term);
    if (!eq && !contains) return null;
    const field = (eq || contains)![1].toLowerCase();
    const value = (eq ? eq[3] : contains![2]).toUpperCase();
    return (a: Row) => {
      const text = String(a[field] ?? '').toUpperCase();
      return contains ? text.includes(value) : eq![2] === '=' ? text === value : text !== value;
    };
  }));
  if (groups.some(group => group.includes(null))) return null;
  return (row: Row) => groups.some(group => group.every(test => test!(row)));
}

export function spiderView(mode: Row, project: Row) {
  const g: SpiderGanttConfig = mode.gantt;
  const phases = new Map<string, string>(), stack: { level: number; name: string }[] = [];
  for (const row of project.spiderSource?.wbsCont || []) {
    const level = Number(row.Level) || 1;
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    stack.push({ level, name: row.Name || row.Code });
    phases.set(row.Code, stack.map(x => x.name).join(' / '));
  }
  const closed = new Set(Array.isArray(g.collapsed) ? g.collapsed : []);
  const open = Array.isArray(g.expanded) ? new Set(g.expanded) : null;
  const collapsed = Object.fromEntries([...phases].filter(([code]) => open ? !open.has(code) : closed.has(code)).map(([, path]) => [path, true]));
  const patch = modeSettings({ ...mode, panes: mode.panes.map((pane: Row) => {
    const q = pane.query;
    if (q.source === 'material' && Array.isArray(q.ids)) {
      const ids = q.ids.map((id: string) => project.ext?.F59?.materials?.find((m: Row) => m.code === id)?.id || id);
      return { ...pane, query: { ...q, ids } };
    }
    if (q.owner?.type !== 'phase' || !phases.has(q.owner.id)) return pane;
    return { ...pane, query: { ...q, owner: { ...q.owner, id: phases.get(q.owner.id) } } };
  }) });
  const cols = (Array.isArray(g.columns) ? g.columns : []).filter(c => typeof c?.field === 'string' && /^\S{1,100}$/.test(c.field)).slice(0, 200);
  const widths = Object.fromEntries(cols.map(c => [keyOf(c.field), Math.min(4096, Math.max(1, Number(c.width) || 90))]));
  const filter = savedFilter(g.condition || '');
  let focus = null;
  if (filter) {
    const source = new Map<string,string>((project.spiderSource?.activities || []).map((a: Row) => [String(a.Code), a.DPH]));
    focus = { label: g.filters?.[0], ids: project.activities.filter((a: Row) => filter({ code: a.id, name: a.name, dph: source.get(String(a.id)) })).map((a: Row) => a.id) };
  }
  const unit = Number(g.scale?.unit);
  const view = g.view === 'res' || g.view === 'mat' ? g.view : 'act';
  return { ...DEFAULT_SETTINGS, ...patch, view, diagrams: !!patch.panels.length, focus, asgShow: false,
    ppd: unit > 0 && Number.isFinite(unit) ? 86400 / unit : null, paneW: Number(g.split) > 0 ? Number(g.split) : null,
    rowsPerCell: Number(g.lines) || 1, collapsed, expandLevel: !open && !g.collapsed && Number(g.detail) > 0 ? Number(g.detail) : null,
    wbs: true, colW: widths, spiderCols: [], spiderFields: cols.map(c => c.field), spiderPaths: g.paths,
    sortKey: g.sort && patch.fieldCols.includes(g.sort) ? 'f:' + g.sort : null };
}

export function savedGroup(gt: Row, structure: string, id: string) {
  const paths = gt.spiderPaths;
  const path = paths && structure === 'wbs' && Object.hasOwn(paths, id) && paths[id];
  return typeof path === 'string' && path.length <= 4096 ? path : '';
}

export function savedColumns(gt: Row, fields: Row | null, project?: Row) {
  if (!gt.layoutId?.startsWith?.('m:') || !Array.isArray(gt.spiderFields) || !gt.spiderFields.length) return null;
  const byId = new Map<string, Row>(fields?.cols.map((r: Row) => [r.id, r]));
  const source = project?.ext?.SPMODES?.values;
  return gt.spiderFields.map((field: string) => {
    const k = keyOf(field), r = byId.get(field);
    return { k, key: k, field, w: gt.colW?.[k] || 90, just: r?.field?.num ? 'flex-end' : 'flex-start',
      label: r?.name || field, title: field, sortKey: r ? 'f:' + field : undefined,
      text: (a: Row) => field === 'Code' ? a.id : field === 'Name' ? a.name : field === 'BSC' && savedGroup(gt, gt.structure, a.id) ? gt.spiderPaths[a.id] : savedValue(r && fields!.text(r, a), source?.[field]?.[a.id]) };
  });
}

export function savedObjectCells(row: Row, cols: Row[], project: Row, fmt: (day: number) => string) {
  const resource = project.spiderSource?.resources?.find((r: Row) => r.Code === row.key);
  const raw = row.raw || {};
  const values: Row = { Level: row.level ?? 1, Code: row.code ?? row.aid ?? row.key, Name: row.name, Unit: raw.unit,
    f_pln_Supply: row.cells?.supR, f_pln_Consum: row.cells?.consR, f_act_Consum: row.cells?.consA, f_act_Supply: row.cells?.supA,
    Start: raw.S == null ? '' : fmt(raw.S), Fin: raw.F == null ? '' : fmt(Math.max(raw.S, raw.F - 1)) };
  const key = row.kind ? 'mat:' + row.code : 'res:' + row.key;
  const source = project.ext?.SPMODES?.values;
  return cols.map(c => String(values[c.field] || resource?.[c.field] || source?.[c.field]?.[key] || ''));
}

export function sessionMode(app: Row, code?: string): string | null {
  const ref = app._custom?.proj;
  if (!ref || !app.project?.ext?.SPMODES?.modes?.length) return null;
  const key = 'solv.spiderView.v1.' + JSON.stringify([ref.id, ref.cutoffId, ref.code, app.project.spiderSource?.project?.Code]);
  try {
    if (code === undefined) return sessionStorage.getItem(key);
    if (code) sessionStorage.setItem(key, code);
    else sessionStorage.removeItem(key);
  } catch { return null; }
  return null;
}

function savedValue(display: unknown, original: unknown): string {
  const value = String(display ?? '');
  return original != null && ['', '—', '–', '#ERR'].includes(value.trim()) ? String(original) : value;
}
