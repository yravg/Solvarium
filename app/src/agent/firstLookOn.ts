// Skedy's first look, the light half: the ONE on / off setting every toggle reads and writes (Home menu bar, Assist header, the dock), and the
// open-schedule check App.componentDidUpdate calls (state/didUpdate.ts). Kept apart from agent/firstLook.js so the shell never loads the agent for it:
// the heavy half is imported only when a schedule opens with the setting on.
//
//   readFirstLookOn(storage)          -> bool   true when nothing is stored, the value is unreadable or the store is blocked (default ON)
//   writeFirstLookOn(storage, on)     -> bool   false when the store refused the write (the choice then lasts this page only, through the bus)
//   firstLookOn()                     -> bool   the live value: the bus first, then the store
//   setFirstLookOn(app, on)           every toggle: store + bus; on runs the first look of the open schedule now, off clears what Home shows
//   openKey(app)                      -> '' | '<project id>|<version id>'   the open schedule of the Projects store (projActive), '' when none
//   firstLookCheck(app)               didUpdate: a new open schedule (or version) with the setting on runs the first look once
// Bus keys: ON_BUS (bool), LOOK_BUS (what Home shows, agent/firstLook.js publishes it).
import { bus } from '../workspace/logic/viewBus.js';
import { bestEffort } from '../util/safe.ts';

const PREF_KEY = 'airl.agent.insights.v1'; // the key of the dock's old Suggestions toggle: one setting, kept stable
export const ON_BUS = 'firstLookOn', LOOK_BUS = 'firstLook';
const store = () => { try { return globalThis.localStorage || null; } catch { return null; } };

export interface FirstLookStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readFirstLookOn(storage: FirstLookStorage | null | undefined) {
  try { const raw = storage && storage.getItem(PREF_KEY); return raw ? JSON.parse(raw).on !== false : true; } catch { return true; }
}
export function writeFirstLookOn(storage: FirstLookStorage | null | undefined, on: boolean) { try { storage?.setItem(PREF_KEY, JSON.stringify({ on: !!on })); return true; } catch { return false; } }

export const firstLookOn = () => bus.get(ON_BUS, readFirstLookOn(store()));

export type FirstLookApp = any;

export function openKey(app: FirstLookApp | null | undefined) {
  const a = app && app.state && app.state.ready && app.projActive ? app.projActive() : null;
  return a && a.project && a.cutoff ? a.project.id + '|' + a.cutoff.id : '';
}

const run = (app: FirstLookApp, force: boolean) => import('./firstLook.ts').then(F => F.firstLookOnOpen(app, { force })).catch(bestEffort('first look: the rule answers stay unshown this time'));

export function setFirstLookOn(app: FirstLookApp, on: boolean) {
  writeFirstLookOn(store(), on);
  bus.set(ON_BUS, !!on);
  if (!on) { bus.set(LOOK_BUS, null); return; }
  if (openKey(app)) run(app, true);
}

export function firstLookCheck(app: FirstLookApp) {
  const key = openKey(app);
  if (key === app._firstLookKey) return;
  app._firstLookKey = key;
  if (key && firstLookOn()) run(app, false);
}
