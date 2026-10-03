// Lazy start-up of the saved appearance and language keys: main.jsx imports this only when a F40 / F50 / F56 pref exists, so a user who never opened those
// windows pays nothing. Applies the saved font / theme style and installs the language hot-key listener.
import { applyAppearance } from './appearance.js';
import { installHotkeys } from './locale.js';

applyAppearance();
installHotkeys();
