// Eager twin of areas.lazy.ts: every analysis screen in the entry chunk (the single-file build, and the pre-T-08-11 behaviour).
import type { ComponentType } from 'react';
import parity from './parity/index.ts';
import quality from './quality/index.ts';
import forensics from './forensics/index.ts';
import timecost from './timecost/index.ts';
import risk from './risk/index.ts';
import reports from './reports/index.ts';
import projects from './projects/index.ts';

export type AreaScreenTable = Record<string, ComponentType<any>>;
export type AreaKey = 'parity' | 'quality' | 'forensics' | 'timecost' | 'risk' | 'reports' | 'projects';

export const REGISTRY: Record<string, AreaScreenTable> = { parity, quality, forensics, timecost, risk, reports, projects };
export const loadArea = (area: string): Promise<AreaScreenTable | null> => Promise.resolve(REGISTRY[area] || null);
export const loadAllAreas = (): Promise<Record<string, AreaScreenTable>> => Promise.resolve(REGISTRY);
