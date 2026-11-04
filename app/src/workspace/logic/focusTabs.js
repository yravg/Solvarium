// CPA canvas v4 CP01 (owner, 4 Nov 2026): a focus tab is a page of its own. The ribbon, the Navigator, the bottom pane and the right
// panel step aside there; the tab row and the status bar stay. Their commands stay reachable from the other tabs and the palette.
export const FOCUS_TABS = ['addins'];
export const isFocusTab = (tab) => FOCUS_TABS.includes(tab);
