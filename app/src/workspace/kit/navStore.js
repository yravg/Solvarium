// The back / forward history of the session (U06): one instance for the QuickBar, the hotkeys and the U06 window.
import { createNavHistory } from '../logic/navigate.js';
let h = null;
export const getNavHistory = () => h || (h = createNavHistory(40));
