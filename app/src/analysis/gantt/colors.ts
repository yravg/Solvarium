// Colour rules, bar labels and tooltips (SPG-17..21 / F50). A rule maps a field to a colour: numeric ranges or
// categorical values, separate for activities and summary rows. Presets: Criticality, WBS, Main resource,
// Criticality index (F28 supplies the field).
export const CRIT_BANDS = [
  { max: -0.0001, color: '#C2410C', label: 'TF < 0' },
  { max: 0, color: '#B4162B', label: 'TF = 0' },
  { max: 5, color: '#E0A02D', label: 'TF ≤ 5 d' },
  { max: Infinity, color: '#3E7CB1', label: 'TF > 5 d' },
];
// Float heat map (PRD US-DG02): a gradient from deep red (negative float) through amber and green to blue (plenty of float).
// Bands are configurable: pass `bands` = [{ max, color, label }] ascending by max (last max Infinity), or `edges` = the
// upper TF limits in days to keep the default colours at other cut-offs. Reached as presetRule('float'), or saved as a custom
// rule (colorRules) with floatGradientRule(opts).
export const FLOAT_GRADIENT = [
  { max: -0.0001, color: '#8E1B1B', label: 'TF < 0' },
  { max: 0, color: '#C2410C', label: 'TF = 0' },
  { max: 5, color: '#E8832B', label: 'TF ≤ 5 d' },
  { max: 10, color: '#E0B22D', label: 'TF ≤ 10 d' },
  { max: 20, color: '#8DB04A', label: 'TF ≤ 20 d' },
  { max: 44, color: '#3E9B6B', label: 'TF ≤ 44 d' },
  { max: Infinity, color: '#3E7CB1', label: 'TF > 44 d' },
];
export function floatGradientRule(opts: any = {}) {
  let bands = FLOAT_GRADIENT;
  if (Array.isArray(opts.bands) && opts.bands.length) bands = opts.bands.map((b: any = undefined) => ({ max: b.max == null ? Infinity : +b.max, color: b.color, label: b.label }));
  else if (Array.isArray(opts.edges) && opts.edges.length) {
    // edges are the upper TF limits (days) of the bands after "TF < 0"; colours are taken from the default gradient in order.
    const e = [...new Set(opts.edges.map(Number).filter((x: any = undefined) => isFinite(x) && x > 0))].sort((a: any, b: any) => a - b);
    const mid = FLOAT_GRADIENT.slice(2, -1).map((b: any = undefined) => b.color), last = FLOAT_GRADIENT[FLOAT_GRADIENT.length - 1].color;
    bands = [FLOAT_GRADIENT[0], FLOAT_GRADIENT[1], ...e.map((x: any = undefined, i: any = undefined) => ({ max: x, color: mid[Math.min(mid.length - 1, Math.round((i * (mid.length - 1)) / Math.max(1, e.length - 1)))], label: 'TF ≤ ' + x + ' d' })),
      { max: Infinity, color: last, label: 'TF > ' + (e.length ? e[e.length - 1] : 0) + ' d' }];
  }
  return { field: 'tf', kind: 'range', bands: bands.map((b: any = undefined) => ({ ...b })) };
}
const PALETTE = ['#3E7CB1', '#2F6B4F', '#C88A2D', '#7D5BA6', '#B5473F', '#2E8B8B', '#8A6D3B', '#5B5BA6', '#6F8F3A', '#A0507A'];

/** Rule = { field, kind:'range'|'value', bands:[{max,color,label}] | values:{v:color} }. */
export function presetRule(name: any = undefined, opts: any = undefined): any {
  if (name === 'criticality') return { field: 'tf', kind: 'range', bands: CRIT_BANDS };
  if (name === 'float') return floatGradientRule(opts);
  if (name === 'wbs') return { field: 'wbs', kind: 'value', values: {} };
  if (name === 'resource') return { field: 'res', kind: 'value', values: {} };
  return null;
}
/** Rule for the settings: a saved custom rule wins, then the preset, then a chosen field with default bands. */
export function ruleFor(s: any = undefined): any {
  if (s.colorRules && s.colorRules.field) return s.colorRules;
  const p = presetRule(s.colorPreset); if (p) return p;
  if (s.colorField === 'tf') return presetRule('criticality');
  if (s.colorField === 'pct') return { field: 'pct', kind: 'range', bands: [{ max: 0, color: '#A3A3A3', label: '0 %' }, { max: 50, color: '#E0A02D', label: '≤ 50 %' }, { max: 99.99, color: '#3E7CB1', label: '< 100 %' }, { max: Infinity, color: '#2F6B4F', label: '100 %' }] };
  if (['wbs', 'res', 'type', 'cal'].includes(s.colorField)) return { field: s.colorField, kind: 'value', values: {} };
  return null;
}

/** Field value of an activity for colouring. `ctx` = { tf, resource:{id:res}, pct }. */
export function fieldValue(field: any = undefined, a: any = undefined, ctx: any = undefined): any {
  switch (field) {
    case 'tf': return ctx.tf(a.id);
    case 'wbs': return (a.wbs || 'Other');
    case 'res': { const k = Object.keys(a.req || {}).sort((x: any, y: any) => (a.req[y] || 0) - (a.req[x] || 0))[0]; return k || 'none'; }
    case 'type': return a.dur === 0 ? 'Milestone' : a.kind === 'LOE' ? 'LOE' : (a.p6 && a.p6.type) || 'Task';
    case 'cal': return a.cal || 'default';
    case 'pct': return ctx.pct(a);
    default: return null;
  }
}

/** Colour for a value under a rule; categorical values get a stable palette colour by first appearance. */
export function colorOf(rule: any = undefined, v: any = undefined, resColors: any = {}) {
  if (!rule || v == null) return null;
  if (rule.kind === 'range') { const n = +v; if (!isFinite(n)) return null; for (const b of rule.bands) if (b.max == null || n <= b.max) return b.color; return null; } // max null = Infinity after a JSON round trip
  const key = String(v);
  if (rule.values[key]) return rule.values[key];
  if (rule.field === 'res' && resColors[key]) return (rule.values[key] = resColors[key]);
  return (rule.values[key] = PALETTE[Object.keys(rule.values).length % PALETTE.length]);
}
/** Legend generated from the rule: bands for a range rule, the values met for a categorical one. */
export const legendOf = (rule: any = undefined) => (!rule ? [] : rule.kind === 'range' ? rule.bands.map((b: any) => ({ label: b.label, color: b.color })) : (Object.entries(rule.values) as [string, any][]).map(([k, c]: any = undefined) => ({ label: k, color: c })));

/** Collapsed-group painting: critical parts red, or child-group colours, in a set priority order (critical first). */
export function groupSegments(mode: any = undefined, acts: any = undefined, { crit, S, F, ppd, groupOf, childColor }: any = undefined) {
  if (mode === 'off') return [];
  const segs: any[] = [];
  if (mode === 'children') {
    const seen = new Map();
    for (const a of acts) { if (S[a.id] === undefined) continue; const g = groupOf(a), c = seen.get(g) || { x0: Infinity, x1: -Infinity }; c.x0 = Math.min(c.x0, S[a.id]); c.x1 = Math.max(c.x1, F[a.id]); seen.set(g, c); }
    for (const [g, c] of seen) segs.push({ x: c.x0 * ppd, w: Math.max(2, (c.x1 - c.x0) * ppd), color: childColor(g), prio: 1 });
  }
  for (const a of acts) if (crit.has(a.id) && S[a.id] !== undefined) segs.push({ x: S[a.id] * ppd, w: Math.max(2, (F[a.id] - S[a.id]) * ppd), color: '#C2410C', prio: 0 });
  return segs.sort((x: any, y: any) => y.prio - x.prio); // lower priority painted first, critical on top
}

// --- labels and tooltips ---
export const FIELD_LABEL: Record<string, any> = { name: 'Name', id: 'ID', dur: 'Dur', tf: 'TF', ff: 'FF', sd: 'Start', fd: 'Finish', pct: '%', res: 'Resource', wbs: 'WBS', code: 'Code', drv: 'Driven by', es: 'ES/EF', ls: 'LS/LF' };
/** Text of one field for an activity given pre-formatted values `v` ({name,id,dur,tf,ff,sd,fd,pct,res,wbs,es,ls}). */
export const fieldText = (f: any = undefined, v: any = undefined) => (v[f] == null || v[f] === '' ? '' : String(v[f]));
export const labelText = (fields: any = undefined, v: any = undefined) => fields.map((f: any = undefined) => fieldText(f, v)).filter(Boolean).join(' · ');
export const tooltipText = (fields: any = undefined, v: any = undefined) => fields.map((f: any = undefined) => (FIELD_LABEL[f] || f) + ': ' + fieldText(f, v)).filter((l: any = undefined) => !/: $/.test(l)).join(' · ');
/** Row height for rows-per-cell (1-3): labels above the bar need the extra rows. */
export const rowHeightFor = (base: any = undefined, rowsPerCell: any = undefined) => base + (Math.max(1, Math.min(3, rowsPerCell | 0)) - 1) * Math.round(base * 0.7);
/** Draw bar labels whenever the layout asked for any field — do not hide Name-only labels past 60 activities. */
export const showBarLabels = (gs: any = undefined) => Array.isArray(gs && gs.labelFields) && gs.labelFields.length > 0;
/** Above needs a second line; bump rows-per-cell so the Labels pill is not a no-op at 1 row. */
export const labelRowsPerCell = (gs: any = undefined) => {
  const r = Math.max(1, Math.min(3, (gs && gs.rowsPerCell) | 0));
  return (gs && gs.labelPos === 'above') ? Math.max(2, r) : r;
};
/** Keep Above/Inside; anything else is Beside. Never rewrite Above to Beside. */
export const resolvedLabelPos = (gs: any = undefined) => (gs && (gs.labelPos === 'above' || gs.labelPos === 'inside') ? gs.labelPos : 'beside');
/** Label anchor within the row: beside (right of bar), above (upper line), inside (bar). */
export function labelBox(pos: any = undefined, x: any = undefined, w: any = undefined, rowH: any = undefined, barTop: any = undefined, barH: any = undefined, fs: any = undefined): any {
  if (pos === 'above') return { left: x, top: Math.max(0, barTop - fs - 3), inside: false };
  if (pos === 'inside') return { left: x + 3, top: barTop + (barH - fs) / 2 - 1, inside: true };
  return { left: x + w + 7, top: (rowH - fs) / 2 - 1, inside: false };
}
