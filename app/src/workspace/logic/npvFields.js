// F-04 (F73 "NPV cash-flow fields" dialog): the fields PROJSETNPV names, as a chooser. Pure; the dialog shows what this returns and Apply writes settings.npv.
//   FIELD_TYPES                   the types of the type argument, each with whether the engine applies it (only COST names a cash-flow component)
//   rows / picked / withPicked    the components with their tick, the COST codes in force, the settings after Apply (other types are kept, not applied)
//   commandLines / preview        the PROJSETNPV lines a script would run; NPV of the chosen fields beside all components
//   unknown                       the reason a chosen code is no component (checkSelection)
import { NPV_TYPES, applyRules, optsOf, checkSelection } from './financeCommands.js';
import { analyse } from './finance.js';

// ASSUMED: the type names beyond COMMON (the PRD list is cut off after "COMMON - general field"); financeCommands.NPV_TYPES is the one list.
export const FIELD_TYPES = NPV_TYPES.map(type => ({ type, applied: type === 'COST' }));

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
export const unknown = (components, settings) => checkSelection(components, settings);
