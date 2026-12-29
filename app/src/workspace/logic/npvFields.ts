// F-04 (F73 "NPV cash-flow fields" dialog): the fields PROJSETNPV names, as a chooser. Pure; the dialog shows what this returns and Apply writes settings.npv.
//   FIELD_TYPES                   the types of the type argument, each with whether the engine applies it (only COST names a cash-flow component)
//   rows / picked / withPicked    the components with their tick, the COST codes in force, the settings after Apply (other types are kept, not applied)
//   commandLines / preview        the PROJSETNPV lines a script would run; NPV of the chosen fields beside all components
//   unknown                       the reason a chosen code is no component (checkSelection)
// F-04 "Apply all field types" (settings.applyTypes, default off): fieldTypes(true) marks every type applied, candidates(components, type) lists what a type can pick (npvTypes.js builds the
//   COSTCENT / MAT / MATCENT / MATSET flows), withFields writes the chosen {code, type} list, previewFields previews it. Off, everything above is as it was.
import { NPV_TYPES, applyRules, optsOf, checkSelection } from './financeCommands.js';
import { analyse } from './finance.js';

export interface NpvFieldSpec {
  code: string;
  type: string;
}

export interface NpvFieldTypeInfo {
  type: string;
  applied: boolean;
}

export interface NpvComponent {
  code: string;
  name: string;
  rate: number | null;
  fieldType?: string;
  all?: boolean;
  [key: string]: unknown;
}

export interface NpvSettings {
  npv?: NpvFieldSpec[];
  applyTypes?: boolean;
  [key: string]: unknown;
}

export interface NpvComponentRow {
  code: string;
  name: string;
  rate: number | null;
  on: boolean;
}

export interface NpvPreviewBucket {
  n: number;
  npv: number;
}

export interface NpvPreviewResult {
  chosen: NpvPreviewBucket;
  all: NpvPreviewBucket;
  optionText: string;
}

// ASSUMED: the type names beyond COMMON (the PRD list is cut off after "COMMON - general field"); financeCommands.NPV_TYPES is the one list.
export const fieldTypes = (all?: boolean): NpvFieldTypeInfo[] => (NPV_TYPES as string[]).map(type => ({ type, applied: all === true || type === 'COST' }));
export const FIELD_TYPES: NpvFieldTypeInfo[] = fieldTypes(false);

const isCostField = (f: NpvFieldSpec | null | undefined): boolean => !!f && f.type === 'COST';
export const picked = (settings: NpvSettings): string[] => (settings.npv || []).filter(isCostField).map(f => f.code);
export const rows = (settings: NpvSettings, components: NpvComponent[] | unknown): NpvComponentRow[] => {
  const on = new Set(picked(settings));
  return ((components || []) as NpvComponent[]).map(c => ({ code: c.code, name: c.name, rate: c.rate, on: on.has(c.code) }));
};
/** Apply: the COST fields become `codes`; fields of other types stay as they are (kept, not applied). */
export const withPicked = (settings: NpvSettings, codes: string[]): NpvSettings =>
  ({ ...settings, npv: [...(settings.npv || []).filter(f => !isCostField(f)), ...codes.map(code => ({ code, type: 'COST' }))] });
/** The same syntax commandsFor writes. PROJSETNPV adds to the fields in force (ASSUMED, financeCommands), so a script starts from none. */
export const commandLines = (codes: string[]): string[] => codes.map(code => 'PROJSETNPV (' + code + ', COST);');

/** NPV of the chosen fields beside all components, at the options in force. None chosen = every component is analysed. */
export function preview(components: NpvComponent[] | unknown, settings: NpvSettings, codes: string[]): NpvPreviewResult {
  const o = optsOf(settings) as Record<string, unknown>;
  const run = (s: NpvSettings): NpvPreviewBucket => { const used = applyRules(components, s) as NpvComponent[]; return { n: used.length, npv: (analyse({ components: used, ...o }) as { npv: number }).npv }; };
  const base: NpvSettings = { ...settings, npv: [] };
  return { chosen: run(withPicked(base, codes)), all: run(base), optionText: (analyse({ components: applyRules(components, base), ...o }) as { optionText: string }).optionText };
}

/** One preview for any chosen fields: NPV of them beside all components, at the options and the applyTypes switch of `settings`. */
export function previewFields(components: NpvComponent[] | unknown, settings: NpvSettings, fields: NpvFieldSpec[]): NpvPreviewResult {
  const o = optsOf(settings) as Record<string, unknown>;
  const run = (npv: NpvFieldSpec[]): NpvPreviewBucket => { const used = applyRules(components, { ...settings, npv }) as NpvComponent[]; return { n: used.length, npv: (analyse({ components: used, ...o }) as { npv: number }).npv }; };
  return { chosen: run(fields), all: run([]), optionText: (analyse({ components: applyRules(components, { ...settings, npv: [] }), ...o }) as { optionText: string }).optionText };
}
/** What a type can pick: COST the components, COMMON '*' (every component) or a component, the other types the fields npvTypes.js built (components with `fieldType`). */
export const candidates = (components: NpvComponent[] | unknown, type: string): NpvComponent[] => {
  const list = (components || []) as NpvComponent[];
  const base = list.filter(c => !c.fieldType);
  return type === 'COST' ? base : type === 'COMMON' ? [{ code: '*', name: '', rate: null, all: true }, ...base] : list.filter(c => c.fieldType === type);
};
export const isOn = (fields: NpvFieldSpec[], type: string, code: string): boolean => fields.some(f => f.type === type && f.code === code);
export const toggleField = (fields: NpvFieldSpec[], type: string, code: string, on: boolean): NpvFieldSpec[] => {
  const rest = fields.filter(f => !(f.type === type && f.code === code));
  return on ? [...rest, { code, type }] : rest;
};
/** Apply with the switch on: the chosen list of any type and applyTypes true; off: the COST fields as before, other types kept, applyTypes cleared. */
export const withFields = (settings: NpvSettings, fields: NpvFieldSpec[], all?: boolean): NpvSettings =>
  (all ? { ...settings, npv: fields, applyTypes: true } : { ...withPicked(settings, fields.filter(isCostField).map(f => f.code)), applyTypes: undefined });
/** "Use chosen fields only" off: nothing chosen, so every component is analysed. Switch off: the COST ticks clear (other types are kept, not applied); on: every field clears. */
export const clearFields = (fields: NpvFieldSpec[], all?: boolean): NpvFieldSpec[] => (all ? [] : fields.filter(f => !isCostField(f)));
export const fieldLines = (fields: NpvFieldSpec[]): string[] => fields.map(f => 'PROJSETNPV (' + f.code + ', ' + f.type + ');');
export const unknown = (components: NpvComponent[] | unknown, settings: NpvSettings): unknown => checkSelection(components, settings);
