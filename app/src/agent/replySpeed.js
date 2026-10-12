// Reply speed of the chat agent: 'slow' (default) asks the connected model first and falls back to the rules; 'fast' answers from the rules at
// once when they already find an edit or a query, and asks the model only when they find nothing. Per user, localStorage airl.agent.speed.v1.
import { bestEffort } from '../util/safe.js';
export const SPEEDS = ['slow', 'fast'];
export const SPEED_KEY = 'airl.agent.speed.v1';

export const readReplySpeed = (storage = globalThis.localStorage) => { try { return storage.getItem(SPEED_KEY) === 'fast' ? 'fast' : 'slow'; } catch { return 'slow'; } };
export const writeReplySpeed = (v, storage = globalThis.localStorage) => { try { storage.setItem(SPEED_KEY, v === 'fast' ? 'fast' : 'slow'); } catch (e) { bestEffort('agent reply speed: storage blocked')(e); } };
