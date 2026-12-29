// DSH-013: the custom-page elements of ext.DASH (workspace/logic/dashboardCompose.js) as widget descriptions and back, without loss.
// Read-only over the stored board: ext.DASH keeps its own format, so every board saved before keeps opening unchanged.
// What a description has no field for (element type, tag, text, picture) rides in query.raw.dash.
import { normalizeElement, stateOf } from '../workspace/logic/dashboardCompose.js';
import { GRID_COLS } from './describe.js';

export interface GridPosition {
  x: number;
  y: number;
}

export interface ConvertedWidgetDescription {
  v: number;
  id: string;
  title: string;
  form: string;
  query: Record<string, any>;
  options: Record<string, any>;
  layout: { x: number; y: number; w: number; h: number };
}

const FORM: Record<string, string> = { diagram: 'ranked', histogram: 'histogram', pie: 'pie', tornado: 'tornado', text: 'notes', picture: 'picture' };
const COL = GRID_COLS / 4; // the custom page flows in 4 columns, the board grid has 12

/** a normalized element -> a description (at = its grid position) */
export function toDescription(el: any, at: GridPosition = { x: 0, y: 0 }): ConvertedWidgetDescription {
  const measure = el.type === 'tornado' ? 'tornado' : el.type === 'text' || el.type === 'picture' ? el.type : el.source;
  return {
    v: 1, id: el.id, title: el.name, form: FORM[el.type],
    query: { source: el.type === 'tornado' ? 'risk' : 'activities', measure, period: 'project', cumulative: false, raw: { dash: { type: el.type, tag: el.tag, text: el.text, picture: el.picture } } },
    options: { decimals: el.decimals, colors: { main: el.color }, height: el.h, followFilters: true },
    layout: { x: at.x, y: at.y, w: el.w * COL, h: Math.max(1, Math.round(el.h / 60)) },
  };
}

/** a description made by toDescription -> the element it came from (normalizeElement keeps the custom page's own limits) */
export function fromDescription(d: any): any {
  const dash = (d.query.raw && d.query.raw.dash) || {}, type = dash.type;
  return normalizeElement({ id: d.id, type, name: d.title, tag: dash.tag, w: Math.round(((d.layout && d.layout.w) || COL) / COL), h: d.options.height, decimals: d.options.decimals,
    color: d.options.colors && d.options.colors.main, source: type === 'tornado' ? 'risk' : d.query.measure, text: dash.text, picture: dash.picture });
}

/** every stored page as { id, name, widgets }: the elements flowed left to right over the 12 columns, a new row when one does not fit */
export function boardDescriptions(project: any): Array<{ id: string; name: string; widgets: ConvertedWidgetDescription[] }> {
  return stateOf(project).pages.map((pg: any) => {
    let x = 0, y = 0, rowH = 0;
    const widgets = pg.elements.map((el: any) => {
      const d = toDescription(el);
      if (x + d.layout.w > GRID_COLS) { x = 0; y += rowH; rowH = 0; }
      d.layout = { ...d.layout, x, y }; x += d.layout.w; rowH = Math.max(rowH, d.layout.h);
      return d;
    });
    return { id: pg.id, name: pg.name, widgets };
  });
}
