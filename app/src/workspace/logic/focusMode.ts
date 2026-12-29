// Focus mode (pre-mortem Step 1, docs/roadmap/wedge-triage.md): ON shows only the header groups of the wedge path. PROVISIONAL wedge: open a P6 XER, get a resource-feasible AIRL schedule shorter than P6 levelling, export it back with zero diffs. The owner edits this one list (at most 5 ids from headerNav GROUPS); a hidden screen stays reachable by the search button and the palette. Pure.
import { GROUPS } from './headerNav.js';

export interface FocusGroupLike { id: string; [key: string]: unknown }
export const FOCUS_GROUPS: readonly string[] = ['home', 'plan', 'schedule', 'analyse', 'report'];

/** The header groups to draw: all of them when focus is off, else the FOCUS_GROUPS ones in header order. */
export const focusedGroups = <T extends FocusGroupLike>(on: unknown, groups: T[] = GROUPS as unknown as T[]): T[] => (on ? groups.filter(g => FOCUS_GROUPS.includes(g.id)) : groups);
