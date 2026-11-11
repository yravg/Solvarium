// CPA canvas v4 CP01 (owner, 4 Nov 2026): a focus tab is a page of its own. The ribbon, the Navigator, the bottom pane and the right
// panel step aside there; the tab row and the status bar stay. Their commands stay reachable from the other tabs and the palette.
// Settings (#tab=settings, and #tab=models which opens it) is one too: a full page with Back to app (chat-shell CH07, CHS-200).
export const FOCUS_TABS = ['addins', 'settings', 'models', 'tutorials']; // tutorials: the F201 gallery, a page to read and watch
export const isFocusTab = (tab) => FOCUS_TABS.includes(tab);
