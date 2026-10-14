// F-04 (F73 "NPV cash-flow fields" dialog): the fields PROJSETNPV names, as a chooser. Pure; the dialog shows what this returns and Apply writes settings.npv.
//   FIELD_TYPES                   the types of the type argument, each with whether the engine applies it (only COST names a cash-flow component)
//   rows / picked / withPicked    the components with their tick, the COST codes in force, the settings after Apply (other types are kept, not applied)
//   commandLines / preview        the PROJSETNPV lines a script would run; NPV of the chosen fields beside all components
//   unknown                       the reason a chosen code is no component (checkSelection)
// F-04 "Apply all field types" (settings.applyTypes, default off): fieldTypes(true) marks every type applied, candidates(components, type) lists what a type can pick (npvTypes.js builds the
//   COSTCENT / MAT / MATCENT / MATSET flows), withFields writes the chosen {code, type} list, previewFields previews it. Off, everything above is as it was.
import { NPV_TYPES, applyRules, optsOf, checkSelection } from './financeCommands.js';
import { analyse } from './finance.js';

// ASSUMED: the type names beyond COMMON (the PRD list is cut off after "COMMON - general field"); financeCommands.NPV_TYPES is the one list.
export const fieldTypes = (all) => NPV_TYPES.map(type => ({ type, applied: all === true || type === 'COST' }));
export const FIELD_TYPES = fieldTypes(false);

const isCostField = (f) => f && f.type === 'COST';
export const picked = (settings) => (settings.npv || []).filter(isCostField).map(f => f.code);
export const rows = (settings, components) => { const on = new Set(picked(settings)); return components.map(c => ({ code: c.code, name: c.name, rate: c.rate, on: on.has(c.code) })); };
/** Apply: the COST fields become `codes`; fields of other types stay as they are (kept, not applied). */
export const withPicked = (settings, codes) => ({ ...settings, npv: [...(settings.npv || []).filter(f => !isCostField(f)), ...codes.map(code => ({ code, type: 'COST' }))] });
/** The same syntax commandsFor writes. PROJSETNPV adds to the fields in force (ASSUMED, financeCommands), so a script starts from none. */
export const commandLines = (codes) => codes.map(code => 'PROJSETNPV (' + code + ', COST);');

/** NPV of the chosen fields beside all components, at the options in force. None chosen = every component is analysed. */
export function preview(components, settings, codes) {
  const o = optsOf(settings), run = (s) => { const used = applyRules(components, s); return { n: used.length, npv: analyse({ components: used, ...o }).npv }; };
  const base = { ...settings, npv: [] };
  return { chosen: run(withPicked(base, codes)), all: run(base), optionText: analyse({ components: applyRules(components, base), ...o }).optionText };
}

/** One preview for any chosen fields: NPV of them beside all components, at the options and the applyTypes switch of `settings`. */
export function previewFields(components, settings, fields) {
  const o = optsOf(settings), run = (npv) => { const used = applyRules(components, { ...settings, npv }); return { n: used.length, npv: analyse({ components: used, ...o }).npv }; };
  return { chosen: run(fields), all: run([]), optionText: analyse({ components: applyRules(components, { ...settings, npv: [] }), ...o }).optionText };
}
/** What a type can pick: COST the components, COMMON '*' (every component) or a component, the other types the fields npvTypes.js built (components with `fieldType`). */
export const candidates = (components, type) => {
  const base = components.filter(c => !c.fieldType);
  return type === 'COST' ? base : type === 'COMMON' ? [{ code: '*', name: '', rate: null, all: true }, ...base] : components.filter(c => c.fieldType === type);
};
export const isOn = (fields, type, code) => fields.some(f => f.type === type && f.code === code);
export const toggleField = (fields, type, code, on) => { const rest = fields.filter(f => !(f.type === type && f.code === code)); return on ? [...rest, { code, type }] : rest; };
/** Apply with the switch on: the chosen list of any type and applyTypes true; off: the COST fields as before, other types kept, applyTypes cleared. */
export const withFields = (settings, fields, all) => (all ? { ...settings, npv: fields, applyTypes: true } : { ...withPicked(settings, fields.filter(isCostField).map(f => f.code)), applyTypes: undefined });
/** "Use chosen fields only" off: nothing chosen, so every component is analysed. Switch off: the COST ticks clear (other types are kept, not applied); on: every field clears. */
export const clearFields = (fields, all) => (all ? [] : fields.filter(f => !isCostField(f)));
export const fieldLines = (fields) => fields.map(f => 'PROJSETNPV (' + f.code + ', ' + f.type + ');');
export const unknown = (components, settings) => checkSelection(components, settings);
