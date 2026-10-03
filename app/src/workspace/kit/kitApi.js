// The shared kit's part of the workspace api (workspace/api.js spreads this): tooltips, context menus, the hotkey registry and the palette.
//
//   api.tip(scope, text, hot?)        attributes to spread on a control: { 'data-ctx', 'data-tip', 'data-tip-key', title }; hot = 'Ctrl+K' or { hotkey: registry id }
//   api.tip.register(scope, { text, key?, hotkey? }) -> unregister     a tip for every element whose data-ctx is that scope (no prop spreading needed)
//   api.tip.read(el)                  what the global tooltip would show for an element
//   api.tip.whatIsThis(scope)         open the help page / window helpFor(scope) names (the "What is this?" link); returns a promise of the target
//   api.contextMenu({ x, y, items?, scope?, ctx? })   open the menu; items = [{ id|key, label, run, hint?, disabled?, reason?, group? }] (the c10 form works as before);
//                                     with a scope the registered contributions of that scope are added, "What is this?" always last
//   api.contextMenu.register({ id, scope, order?, items: (ctx) => [item] }) -> unregister      contribute entries (contextMenu.js has the item shape)
//   api.contextMenu.build(scope, ctx) / .scopes()                                                the menu model and the audit list
//   api.hotkeys                       the registry (hotkeys.js): define / list / keyOf / assign / conflicts / match ...
//   api.palette.open(query?) / .items()   the command palette (Ctrl+K)
import { tipAttrs, registerTip, readTip, helpTarget } from '../logic/tips.js';
import { registerContextMenu, buildContextMenu, contextScopes } from '../logic/contextMenu.js';
import { getHotkeys } from '../logic/hotkeys.js';
import { kitEmit } from '../logic/kitBus.js';
import { openHelp } from '../../help/open.js';

export function kitApi(app) {
  const tip = (scope, text, hot) => tipAttrs(scope, text, hot);
  tip.register = registerTip;
  tip.read = (el) => readTip(el, { hotkeys: getHotkeys() });
  tip.whatIsThis = (scope) => helpTarget(scope).then((h) => {
    if (h.help) openHelp('help', h.help); else if (h.open && app.wsOpen) app.wsOpen(h.open, h.props);
    return h;
  });
  const contextMenu = (spec) => kitEmit('ctxopen', spec);
  contextMenu.register = registerContextMenu;
  contextMenu.build = buildContextMenu;
  contextMenu.scopes = contextScopes;
  return { tip, contextMenu, hotkeys: getHotkeys(), palette: { open: (q) => kitEmit('palette', { q: q || '' }) } };
}
