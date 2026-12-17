import { bestEffort } from '../util/safe.js';
// Import preferences (browser-local). askSheet: when a workbook has several sheets, ask which to import (default on).
const KEY = 'airl.import.prefs.v1';
const read = () => { try { return JSON.parse(globalThis.localStorage?.getItem(KEY) || '{}'); } catch { return {}; } };
export const getAskSheet = () => read().askSheet !== false;
export function setAskSheet(on) { try { globalThis.localStorage?.setItem(KEY, JSON.stringify({ ...read(), askSheet: !!on })); } catch (e) { bestEffort('save import prefs')(e); } }
