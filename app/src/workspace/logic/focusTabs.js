// CPA canvas v4 CP01 (owner, 4 Nov 2026): a focus tab is a page of its own. The ribbon, the Navigator, the bottom pane and the right
// panel step aside there; the tab row and the status bar stay. Their commands stay reachable from the other tabs and the palette.
// Settings (#tab=settings, and #tab=models which opens it) is one too: a full page with Back to app (chat-shell CH07, CHS-200).
export const FOCUS_TABS = ['addins', 'settings', 'models', 'tutorials']; // tutorials: the F201 gallery, a page to read and watch
export const isFocusTab = (tab) => FOCUS_TABS.includes(tab);

// T-UI-AUDIT F05: a page screen has no activity to show, so the Activity Details dock steps aside there (`away`) and comes back on a
// schedule screen. Opening the dock on a page screen is the user's choice and is kept for that screen (`pages`).
export const PAGE_TABS = ['agent', 'contract', 'community', 'reports', 'planlab', 'benchmark', 'how', 'teamchat']; // teamchat: the Teams page has no activity to show (ADR 0010)
/** The bottom-panel patch on arriving at `tab` (null: nothing to change). b: the stored bottom state. */
export function dockOnTab(b, tab) {
  const page = PAGE_TABS.includes(tab);
  if (page && b.open && !(b.pages || []).includes(tab)) return { open: false, away: true };
  if (!page && b.away && !b.open) return { open: true, away: false };
  return null;
}
/** The patch when the dock opened (open) or closed while on `tab`; null when it was the automatic fold or not a page screen. */
export function dockChoice(b, tab, open) {
  if (!PAGE_TABS.includes(tab) || (!open && b.away)) return null;
  const pages = (b.pages || []).filter(x => x !== tab);
  return { pages: open ? [...pages, tab] : pages, away: false };
}
