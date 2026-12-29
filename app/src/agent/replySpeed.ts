// Reply speed of the chat agent: 'slow' (default) asks the connected model first and falls back to the rules; 'fast' answers from the rules at
// once when they already find an edit or a query, and asks the model only when they find nothing. Per user, localStorage airl.agent.speed.v1.
import { bestEffort } from '../util/safe.ts';

export type ReplySpeed = 'slow' | 'fast';

export interface ReplySpeedStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SPEEDS: readonly ReplySpeed[] = ['slow', 'fast'];
export const SPEED_KEY = 'airl.agent.speed.v1';

export const readReplySpeed = (storage: ReplySpeedStorage = globalThis.localStorage): ReplySpeed => { try { return storage.getItem(SPEED_KEY) === 'fast' ? 'fast' : 'slow'; } catch { return 'slow'; } };
export const writeReplySpeed = (v: unknown, storage: ReplySpeedStorage = globalThis.localStorage): void => { try { storage.setItem(SPEED_KEY, v === 'fast' ? 'fast' : 'slow'); } catch (e) { bestEffort('agent reply speed: storage blocked')(e); } };
