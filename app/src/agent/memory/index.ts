// Agent memory / best results: the learning store of the scheduling agent. Pure logic, no network, no DOM.
// The module functions below use one lazy default instance on localStorage (`airl.agent.memory.v1`); createMemory() makes another
// (tests, a worker). Docs and wiring notes: docs/superpowers/specs/2026-10-12-agent-memory-design.md.
import { createMemory } from './store.ts';

export { createMemory };
export { memoryLine, memoryRefs, applyRerank } from './recall.ts';

let def: any = null;
const storage = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const mem = () => def || (def = createMemory({ storage: storage() }));

/** forget the default instance (the next call reopens the storage); tests and a storage swap */
export const resetMemory = () => { def = null; };
export const recordOutcome = (entry: any) => mem().recordOutcome(entry);
export const recall = (ctx: any, message?: any, k?: any, o?: any) => mem().recall(ctx, message, k, o);
export const bestFor = (ctx: any, k?: any, o?: any) => mem().bestFor(ctx, k, o);
export const exportMemory = (o?: any) => mem().exportMemory(o);
export const importMemory = (text: any) => mem().importMemory(text);
export const memoryStats = () => mem().memoryStats();
export const migrateLessons = (list: any) => mem().migrateLessons(list);
export const forgetMemory = (ids: any) => mem().forget(ids);
export const forgetAllMemory = () => mem().forgetAll();
export const pruneMemory = (before: any) => mem().prune(before);
