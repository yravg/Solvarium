import { bestEffort } from '../util/safe.js';
// Import preferences (browser-local). askSheet: when a workbook has several sheets, ask which to import (default on).
export interface ImportPrefs {
  askSheet?: boolean;
  [key: string]: unknown;
}

const KEY = 'airl.import.prefs.v1';
const read = (): ImportPrefs => { try { return JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}') as ImportPrefs; } catch { return {}; } };
export const getAskSheet = (): boolean => read().askSheet !== false;
export function setAskSheet(on: boolean): void { try { globalThis.localStorage?.setItem(KEY, JSON.stringify({ ...read(), askSheet: !!on })); } catch (e) { bestEffort('save import prefs')(e); } }
