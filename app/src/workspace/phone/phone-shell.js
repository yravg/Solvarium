const PHONE_MAX = 599, TABLET_MAX = 1023; // Contract (phone shell slice 1, port of Clausarium F313, owner D1-D5 04-Dec-2026). Pure rules, no DOM, no storage.
export const PHONE_QUERY = `(max-width: ${PHONE_MAX}px)`; // the media query that switches the phone shell on

export function formFactor(width) { // -> 'phone' (< 600 css px), 'tablet' (600-1023), 'desktop' (>= 1024 or unknown)
  if (typeof width !== 'number' || !Number.isFinite(width)) return 'desktop';
  if (width <= PHONE_MAX) return 'phone';
  if (width <= TABLET_MAX) return 'tablet';
  return 'desktop';
}

export const PHONE_TABS = Object.freeze([ // the five bottom tabs: key = a MAIN_TABS id (logic/headerNav.js), label = i18n key, icon = glyph name
  { key: 'home', label: 'ws.phone.tab_home', icon: 'home' },
  { key: 'projects', label: 'ws.phone.tab_projects', icon: 'folder' },
  { key: 'gantt', label: 'ws.phone.tab_gantt', icon: 'gantt' },
  { key: 'dash', label: 'ws.phone.tab_dash', icon: 'bars' },
  { key: 'agent', label: 'ws.phone.tab_agent', icon: 'spark' },
]);

const FAMILY = {
  home: 'home',
  projects: 'projects', data: 'projects', contract: 'projects',
  gantt: 'gantt', timecost: 'gantt', sim: 'gantt',
  dash: 'dash', reports: 'dash',
  agent: 'agent', models: 'agent',
};

export function phoneTabOf(tab) { // -> the PHONE_TABS key that lights up for a tab id, or '' when none does
  return Object.prototype.hasOwnProperty.call(FAMILY, tab) ? FAMILY[tab] : '';
}

export const PHONE_CLOSED = Object.freeze({ menu: false, sheet: false }); // PhoneShell state only: never written to the saved panel layout (D5)

export function phoneReduce(s, action) { // -> next { menu, sheet }: drawer and sheet never open together; close / navigate close both; same object when unchanged
  const cur = s || PHONE_CLOSED;
  if (action === 'menu') return cur.menu ? PHONE_CLOSED : { menu: true, sheet: false };
  if (action === 'sheet') return cur.sheet ? PHONE_CLOSED : { menu: false, sheet: true };
  if (action === 'close' || action === 'navigate') return cur.menu || cur.sheet ? PHONE_CLOSED : cur;
  return cur;
}
