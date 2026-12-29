// Shared column chooser (wave W1 shell). W3 passes each grid's catalogue; this module only moves the selection.
export interface ColumnCatalogueItem {
  field: string;
  group: string;
  key?: string;
  caption?: string;
}

export interface ColumnChooserView {
  catalogue: ColumnCatalogueItem[];
  available: string[];
  selected: string[];
}

export interface ColumnGroupBucket {
  group: string;
  items: ColumnCatalogueItem[];
}

export const PRED_CATALOGUE: ColumnCatalogueItem[] = [
  { field: 'actId', group: 'general', key: 'ws.p6bp.col_act_id' },
  { field: 'actName', group: 'general', key: 'ws.p6bp.col_act_name' },
  { field: 'wbs', group: 'general', key: 'ws.p6bp.col_wbs' },
  { field: 'relType', group: 'link', key: 'ws.p6bp.col_rel' },
  { field: 'lag', group: 'link', key: 'ws.p6bp.col_lag' },
  { field: 'status', group: 'status', key: 'ws.p6bp.col_status' },
  { field: 'primary', group: 'resource', key: 'ws.p6bp.col_primary' },
];
export const PRED_DEFAULT: string[] = ['actId', 'actName', 'relType', 'lag', 'status', 'primary'];
export const GROUP_KEY: Record<string, string> = { general: 'ws.p6bp.grp_general', link: 'ws.p6bp.grp_link', status: 'ws.p6bp.grp_status', resource: 'ws.p6bp.grp_resource' };

export function colView(catalogue: ColumnCatalogueItem[], selected: string[] | null | undefined): ColumnChooserView {
  const fields = catalogue.map(c => c.field);
  const sel: string[] = [];
  for (const f of selected || []) if (fields.includes(f) && !sel.includes(f)) sel.push(f);
  const have = new Set(sel);
  return { catalogue, available: fields.filter(f => !have.has(f)), selected: sel };
}

function put(view: ColumnChooserView, selected: string[]): ColumnChooserView {
  return colView(view.catalogue, selected);
}

export function moveCols(view: ColumnChooserView, fields: string[] | null | undefined, to: 'selected' | 'available'): ColumnChooserView {
  const from = to === 'selected' ? view.available : view.selected;
  const pick = (fields || []).filter(f => from.includes(f));
  if (!pick.length) return view;
  if (to === 'selected') return put(view, [...view.selected, ...pick]);
  const drop = new Set(pick);
  return put(view, view.selected.filter(f => !drop.has(f)));
}

export function moveAllCols(view: ColumnChooserView, to: 'selected' | 'available'): ColumnChooserView {
  return moveCols(view, to === 'selected' ? view.available : view.selected, to);
}

export function reorderCols(view: ColumnChooserView, field: string, dir: number): ColumnChooserView {
  const i = view.selected.indexOf(field), j = i + dir;
  if (i < 0 || j < 0 || j >= view.selected.length) return view;
  const selected = view.selected.slice();
  const [x] = selected.splice(i, 1);
  selected.splice(j, 0, x);
  return { ...view, selected };
}

export const applyCols = (view: ColumnChooserView): string[] => view.selected.slice();
export const defaultCols = (defaults: string[] | null | undefined): string[] => (defaults || []).slice();

export function groupsOf(catalogue: ColumnCatalogueItem[]): ColumnGroupBucket[] {
  const order: string[] = [], map = new Map<string, ColumnCatalogueItem[]>();
  for (const c of catalogue) {
    if (!map.has(c.group)) { map.set(c.group, []); order.push(c.group); }
    map.get(c.group)!.push(c);
  }
  return order.map(group => ({ group, items: map.get(group)! }));
}
