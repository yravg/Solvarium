// Agent memory / best results: the learning store of the scheduling agent. Pure logic, no network, no DOM.
// The module functions below use one lazy default instance on localStorage (`airl.agent.memory.v1`); createMemory() makes another
// (tests, a worker). Docs and wiring notes: docs/superpowers/specs/2026-10-12-agent-memory-design.md.
import { createMemory } from './store.js';

export { createMemory };
export { memoryLine, memoryRefs, applyRerank } from './recall.js';

let def = null;
const storage = () => { try { return globalThis.localStorage || null; } catch { return null; } };
const mem = () => def || (def = createMemory({ storage: storage() }));

/** forget the default instance (the next call reopens the storage); tests and a storage swap */
export const resetMemory = () => { def = null; };
export const recordOutcome = (entry) => mem().recordOutcome(entry);
export const recall = (ctx, message, k, o) => mem().recall(ctx, message, k, o);
export const bestFor = (ctx, k, o) => mem().bestFor(ctx, k, o);
export const exportMemory = (o) => mem().exportMemory(o);
export const importMemory = (text) => mem().importMemory(text);
export const memoryStats = () => mem().memoryStats();
export const migrateLessons = (list) => mem().migrateLessons(list);
export const forgetMemory = (ids) => mem().forget(ids);
export const forgetAllMemory = () => mem().forgetAll();
export const pruneMemory = (before) => mem().prune(before);
