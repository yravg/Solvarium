// Every shell string (header buttons, window host, status bar, panels, palette, menus): ./first.js is bundled with the app,
// ./late.js loads right after start (workspace/strings.js). Feature-window strings are lazy too (./lazy.js). Node tests import this union.
import first from './first.js';
import late from './late.js';
export default { en: { ...first.en, ...late.en }, id: { ...first.id, ...late.id } };
