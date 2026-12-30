// A-05 Help pages (F92): the data behind the four Help menu entries Hotkeys, API description, What's new and Support. Pure.
// ASSUMED: Spider's Help menu content is not documented, so the layout is our own (one window, four tabs) and these lists are the owner's call.

export const PAGES = ['hotkeys', 'api', 'news', 'support'] as const;
export type HelpPageId = (typeof PAGES)[number];

export interface HotkeyRow {
  id: string;
  keys: string[];
  cmds: string[];
}

export interface ApiSourceRow {
  id: string;
  win: string;
  props?: Record<string, unknown>;
}

export interface ApiSourceStatus extends ApiSourceRow {
  ok: boolean;
}

export interface DiagnosticsInput {
  version: string;
  locale: string;
  project?: string | null;
  activities?: number;
  mode: string;
}

export interface DiagnosticsResult {
  proj: string;
  text: string;
  short: string;
}

export const pageOf = (p: unknown): HelpPageId => (PAGES.includes(p as HelpPageId) ? (p as HelpPageId) : 'hotkeys');

// ASSUMED: the short list is fixed, not generated, because it is short on purpose; the full sheet stays in F28.
// test-uia checks that every key here is still a default key of the command it names, so the list cannot drift from the sheet.
export const HOTKEYS: HotkeyRow[] = [
  { id: 'cpm', keys: ['F9'], cmds: ['cpm'] },
  { id: 'rsc', keys: ['Ctrl+F9'], cmds: ['level'] },
  { id: 'costs', keys: ['F8'], cmds: ['costs'] },
  { id: 'undo', keys: ['Ctrl+Z', 'Ctrl+Y'], cmds: ['undo'] }, // Ctrl+Y (redo) is handled by state/history.js, not by a registry command
  { id: 'next', keys: ['F6'], cmds: ['next-view'] },
  { id: 'palette', keys: ['Ctrl+Shift+P'], cmds: ['palette'] },
];

// The API description is not a text of its own: each row names the window that holds the real content.
export const API_SOURCES: ApiSourceRow[] = [
  { id: 'cli', win: 'F30' },
  { id: 'cmd', win: 'F70' },
  { id: 'schema', win: 'F38', props: { section: 'schema' } },
];
/** rows with `ok` false when the window is not registered in this build; `has(id)` says whether it is */
export const apiRows = (has: (winId: string) => unknown): ApiSourceStatus[] => API_SOURCES.map(r => ({ ...r, ok: !!has(r.win) }));

// ASSUMED: highlights are a short plain-language list written per release, keyed by the changelog section they belong to (the first one is "Unreleased").
// A section with no entry here shows the empty state. Texts are ws.uia.a5_wn_<id>_t / _d.
export const HIGHLIGHTS: Record<string, string[]> = { Unreleased: ['window', 'print', 'hotkeys'] };
export const highlightsFor = (section: string): string[] => HIGHLIGHTS[section] || [];

/** the section the page reads its highlights from: the first heading of the changelog */
export function topSection(changelog: unknown): string {
  const m = /^##\s+(.+?)\s*$/m.exec(String(changelog || ''));
  return m ? m[1] : '';
}

// ASSUMED: "Contact support" is off until the owner types an address in Settings > About (F29 pref SUPPORT_PREF); none is built in, nothing is ever sent from the page.
export const SUPPORT_PREF = 'support';
export const validAddress = (a: unknown): a is string => typeof a === 'string' && a.length <= 254 && /^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(a);
export const supportLink = (address: unknown, text: string): string | null =>
  (validAddress(address) ? 'mailto:' + address + '?subject=' + encodeURIComponent('Solvarium support') + '&body=' + encodeURIComponent(text) : null);

/** { version, locale, project, activities, mode } -> the lines shown and copied; no project means the line says so */
export function diagnostics(d: DiagnosticsInput): DiagnosticsResult {
  const proj = d.project ? d.project + ', ' + d.activities + ' activities' : '';
  const text = ['Solvarium ' + d.version, 'locale ' + d.locale, 'project ' + (proj || 'none open'), 'mode ' + d.mode].join('\n');
  return { proj, text, short: 'version ' + d.version + ', locale ' + d.locale + (d.project ? ', project ' + d.project : '') };
}
/** a page served from a file is the single-file build; anything else is the web build */
export const modeOf = (protocol: string): 'single' | 'web' => (protocol === 'file:' ? 'single' : 'web');
