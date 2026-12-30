const PHONE_MAX = 599, TABLET_MAX = 1023;
export const PHONE_QUERY = `(max-width: ${PHONE_MAX}px)`;

export type FormFactor = 'phone' | 'tablet' | 'desktop';
export type PhoneTabKey = 'home' | 'projects' | 'gantt' | 'dash' | 'agent';
export type PhoneAction = 'menu' | 'sheet' | 'close' | 'navigate';

export interface PhoneTabSpec {
  readonly key: PhoneTabKey;
  readonly label: string;
  readonly icon: string;
}

export interface PhoneState {
  readonly menu: boolean;
  readonly sheet: boolean;
}

export function formFactor(width: unknown): FormFactor {
  if (typeof width !== 'number' || !Number.isFinite(width)) return 'desktop';
  if (width <= PHONE_MAX) return 'phone';
  if (width <= TABLET_MAX) return 'tablet';
  return 'desktop';
}

export const PHONE_TABS: readonly PhoneTabSpec[] = Object.freeze([
  { key: 'home', label: 'ws.phone.tab_home', icon: 'home' },
  { key: 'projects', label: 'ws.phone.tab_projects', icon: 'folder' },
  { key: 'gantt', label: 'ws.phone.tab_gantt', icon: 'gantt' },
  { key: 'dash', label: 'ws.phone.tab_dash', icon: 'bars' },
  { key: 'agent', label: 'ws.phone.tab_agent', icon: 'spark' },
]);

const FAMILY: Record<string, PhoneTabKey> = {
  home: 'home',
  projects: 'projects', data: 'projects', contract: 'projects',
  gantt: 'gantt', timecost: 'gantt', sim: 'gantt',
  dash: 'dash', reports: 'dash',
  agent: 'agent', models: 'agent',
};

export function phoneTabOf(tab: string): PhoneTabKey | '' {
  return Object.prototype.hasOwnProperty.call(FAMILY, tab) ? FAMILY[tab] : '';
}

export const PHONE_CLOSED: PhoneState = Object.freeze({ menu: false, sheet: false });

export function phoneReduce(s: PhoneState | null | undefined, action: PhoneAction | string): PhoneState {
  const cur = s || PHONE_CLOSED;
  if (action === 'menu') return cur.menu ? PHONE_CLOSED : { menu: true, sheet: false };
  if (action === 'sheet') return cur.sheet ? PHONE_CLOSED : { menu: false, sheet: true };
  if (action === 'close' || action === 'navigate') return cur.menu || cur.sheet ? PHONE_CLOSED : cur;
  return cur;
}
