// Home tab (docs/requirements/home-tab.prd.md HOM-001 to 009, canvas board HM15): the Home menu bar, the side menu, the greeting
// and the context line, as plain data. Pure: no React, no DOM, no storage, no clock. The view passes the hour, the seed and the rows.
//
// Contract
//   MENU                      -> [{ id, label, about, groups: [{ id, label, items: [item] }] }]   six tabs, in order
//     item: { key, label, cmd, keys?, needs?, act? }
//       label / about / group label: i18n keys under ws.home.*; the view translates them
//       cmd: a command id of workspace/logic/commands.js buildCommands (built-in, open:<feature>, tab:<key>, view:<key>), or null with act
//       act: a menu bar action of workspace/logic/menuBar.js ({ do: 'new-project' }) for the one item the palette does not carry yet
//       needs: 'schedule' when the item does nothing without an open schedule (HOM-041 reason ws.home.needs_schedule)
//       pref / tip: an on / off item names the setting it shows (pref, a key of `prefs` below) and its tooltip (tip, i18n key)
//   itemState(item, { hasProject, known, prefs })  -> { disabled: bool, reason: i18n key | '', pressed?: bool }
//       known: Set of the command ids the registry built; an id it lacks is disabled with ws.home.not_available (no dead control, HOM-007)
//       prefs: { [pref]: bool } the live settings; `pressed` is set only for an item with `pref`
//   menuTabs(width)           -> { shown: [tab id], more: [tab id] }   below 1100 px Help and Quick access fold into More (HOM-009)
//   partOfDay(hour)           -> 'morning' | 'afternoon' | 'evening' | 'night'    hour 0..23, local time; night = 22..4
//   greeting({ hour, name, seed }) -> { key, vals }  one line of the part of day, picked by seed (0 <= seed < 1, the view draws it once
//       per visit); a blank name picks the *_anon key, so no stray comma (HOM-006). No line states a fact about the schedule.
//   contextLine(project, dataDate) -> null | { name, activities, dataDate }   HOM-005; dataDate is the formatted string the status bar shows
//   openOf({ active, project, fileDataDate, dataDate }) -> null | { name, activities, dataDate }   WF-T07 / HOM-040: Projects version
//       or any loaded schedule with activities (unfiled import or built-in start plan). dataDate: file's meta.dataDate day, else status bar's
//   sideSchedules(rows, limit = 5) -> [{ id, name, count }]   rows from the Projects store: { id, name, activities, opened }, most recent
//       first, ties by name then id; count null when unknown
// Refusals: nothing throws; unknown input gives the empty or default answer.

export type PartOfDay = 'morning' | 'afternoon' | 'evening' | 'night';

export interface HomeMenuItem {
  key: string;
  label: string;
  cmd: string | null;
  keys?: string;
  needs?: string;
  act?: { do: string };
  pref?: string;
  tip?: string;
}

export interface HomeMenuGroup {
  id: string;
  label: string;
  items: HomeMenuItem[];
}

export interface HomeMenuTab {
  id: string;
  label: string;
  about: string;
  groups: HomeMenuGroup[];
}

export interface HomeItemState {
  disabled: boolean;
  reason: string;
  pressed?: boolean;
}

export interface HomeContextLine {
  name: string;
  activities: number;
  dataDate: string;
}

export interface SideScheduleItem {
  id: string;
  name: string;
  count: number | null;
}

const it = (key: string, cmd: string | null, o: Partial<HomeMenuItem> = {}): HomeMenuItem => ({ key, label: 'ws.home.m_' + key, cmd, ...o });
const grp = (id: string, items: HomeMenuItem[]): HomeMenuGroup => ({ id, label: 'ws.home.g_' + id, items });
const tab = (id: string, groups: HomeMenuGroup[]): HomeMenuTab => ({ id, label: 'ws.home.t_' + id, about: 'ws.home.about_' + id, groups });
const NEED: Partial<HomeMenuItem> = { needs: 'schedule' };

export const MENU: HomeMenuTab[] = [
  tab('file', [
    grp('new', [it('new_project', null, { act: { do: 'new-project' } }), it('folders', 'open:F181')]),
    grp('open', [it('open_storage', 'open-storage', { keys: 'Ctrl+O' }), it('open_file', 'open-file', { keys: 'Ctrl+Shift+O' }), it('windows', 'open:U02', { keys: 'Shift+F5' })]),
    grp('import', [it('import_wizard', 'open:F16'), it('import_text', 'import-text', { keys: 'F4', ...NEED })]),
    grp('save', [it('save_version', 'save-version', { keys: 'Ctrl+S', ...NEED }), it('export', 'open:F12'), it('print', 'print-preview', { keys: 'Ctrl+P' })]),
    grp('close', [it('close_project', 'close-project', NEED)]),
  ]),
  tab('conn', [
    grp('p6', [it('p6_import', 'open:F16'), it('p6_export', 'open:F12')]),
    grp('msp', [it('msp_import', 'open:F16'), it('msp_export', 'open:F12')]),
    grp('spider', [it('spider_tables', 'open:F13'), it('script', 'open:F100')]),
    grp('excel', [it('xl_link', 'open:F147'), it('xl_sync', 'open:F114'), it('gridcraft', 'open:F182')]),
    grp('google', [it('google', 'open:F188')]),
    grp('models', [it('models', 'tab:models'), it('mcp', 'open:F173')]),
  ]),
  tab('skedy', [
    grp('ask', [it('assist', 'tab:agent'), it('team', 'open:F183'), it('first_look', 'first-look-toggle', { pref: 'firstLook', tip: 'ws.home.m_first_look_tip' })]),
    grp('checks', [it('health', 'open:F85', NEED), it('critical', 'critical-path', NEED)]),
    grp('knowledge', [it('kb', 'open:F87'), it('skills', 'open:F86')]),
    grp('model', [it('models', 'tab:models')]),
  ]),
  tab('view', [
    grp('look', [it('themes', 'open:F56'), it('colours', 'open:F40')]),
    grp('language', [it('lang_en', 'lang-en', { keys: 'Alt+Shift+E' }), it('lang_id', 'lang-id', { keys: 'Alt+Shift+I' }), it('locale', 'open:F50')]),
    grp('panels', [it('status_bar', 'view:panel:status'), it('focus', 'focus-mode', { keys: 'Ctrl+Alt+F' }), it('presets', 'open:U09')]),
  ]),
  tab('help', [
    grp('find', [it('palette', 'palette', { keys: 'Ctrl+K' }), it('hotkeys', 'hotkeys'), it('overlay', 'shortcut-overlay', { keys: '?' })]),
    grp('learn', [it('help', 'help', { keys: 'F1' }), it('tutorials', 'open:F42'), it('tour', 'updates-tour')]),
    grp('about', [it('whats_new', 'whats-new'), it('about', 'open:F29'), it('licence', 'open:F97')]),
  ]),
  tab('quick', [
    grp('go', [it('back', 'back', { keys: 'Alt+Left' }), it('forward', 'forward', { keys: 'Alt+Right' }), it('projects', 'main-window', { keys: 'F11' })]),
    grp('do', [it('save_version', 'save-version', { keys: 'Ctrl+S', ...NEED }), it('open_file', 'open-file', { keys: 'Ctrl+Shift+O' }), it('print', 'print-preview', { keys: 'Ctrl+P' })]),
    grp('find', [it('palette', 'palette', { keys: 'Ctrl+K' }), it('find', 'find', { keys: 'Ctrl+F', ...NEED })]),
    grp('fav', [it('favourites', 'open:U06')]),
  ]),
];

export function itemState(item: HomeMenuItem, { hasProject = false, known = null, prefs = {} }: { hasProject?: boolean; known?: Set<string> | null; prefs?: Record<string, any> } = {}): HomeItemState {
  const pressed = item.pref ? { pressed: !!(prefs || {})[item.pref] } : {};
  if (item.cmd && known && !known.has(item.cmd)) return { disabled: true, reason: 'ws.home.not_available', ...pressed };
  if (item.needs === 'schedule' && !hasProject) return { disabled: true, reason: 'ws.home.needs_schedule', ...pressed };
  return { disabled: false, reason: '', ...pressed };
}

// 1100 px and wider show all six; below it the last two (Help, Quick access) fold into More, File stays first
export function menuTabs(width: number): { shown: string[]; more: string[] } {
  const ids = MENU.map(t => t.id);
  return width >= 1100 ? { shown: ids, more: [] } : { shown: ids.slice(0, 4), more: ids.slice(4) };
}

export function partOfDay(hour: unknown): PartOfDay {
  const n = Math.floor(Number(hour));
  if (!Number.isFinite(n)) return 'afternoon';
  const h = ((n % 24) + 24) % 24;
  return h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 18 ? 'afternoon' : h >= 18 && h < 22 ? 'evening' : 'night';
}

// lines per part of day (keys ws.home.hi_<part>_<n> and ws.home.hi_<part>_<n>_anon); night may joke, never about the schedule
export const LINES: Record<PartOfDay, number> = { morning: 2, afternoon: 2, evening: 2, night: 3 };

export function greeting({ hour, name, seed = 0 }: { hour?: unknown; name?: unknown; seed?: unknown } = {}): { key: string; vals: Record<string, string> } {
  const part = partOfDay(hour), n = LINES[part], s = Number(seed);
  const i = Math.min(n - 1, Math.max(0, Math.floor((Number.isFinite(s) ? s : 0) * n)));
  const who = String(name || '').trim();
  return who ? { key: `ws.home.hi_${part}_${i + 1}`, vals: { name: who } } : { key: `ws.home.hi_${part}_${i + 1}_anon`, vals: {} };
}

export function openOf({ active = false, project = null, fileDataDate = '', dataDate = '' }: { active?: boolean; project?: any; fileDataDate?: string; dataDate?: string } = {}): HomeContextLine | null {
  const acts = project && Array.isArray(project.activities) ? project.activities : null;
  if (!acts || !(active || acts.length)) return null;
  const file = /^\d{4}-\d{2}-\d{2}/.test(String(fileDataDate || '')) ? String(fileDataDate).slice(0, 10) : '';
  return { name: String(project.name || ''), activities: acts.length, dataDate: file || dataDate || '' };
}

export function contextLine(project: any, dataDate?: string): HomeContextLine | null {
  if (!project || !Array.isArray(project.activities)) return null;
  return { name: String(project.name || ''), activities: project.activities.length, dataDate: dataDate || '' };
}

export function sideSchedules(rows: any[] | null | undefined, limit = 5): SideScheduleItem[] {
  const list = (Array.isArray(rows) ? rows : []).filter(r => r && r.id != null);
  const at = (r: any): number => (Number.isFinite(+r.opened) ? +r.opened : 0);
  const count = (r: any): number | null => (r.activities === null || r.activities === undefined || r.activities === '' || !Number.isFinite(+r.activities) ? null : +r.activities);
  return list.slice().sort((a, b) => at(b) - at(a) || String(a.name || '').localeCompare(String(b.name || '')) || String(a.id).localeCompare(String(b.id)))
    .slice(0, Math.max(0, limit)).map(r => ({ id: r.id, name: String(r.name || r.id), count: count(r) }));
}
