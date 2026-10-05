// Eager twin of areas.lazy.js: every analysis screen in the entry chunk (the single-file build, and the pre-T-08-11 behaviour).
import parity from './parity/index.js';
import quality from './quality/index.js';
import forensics from './forensics/index.js';
import timecost from './timecost/index.js';
import risk from './risk/index.js';
import reports from './reports/index.js';
import projects from './projects/index.js';

export const REGISTRY = { parity, quality, forensics, timecost, risk, reports, projects };
export const loadArea = (area) => Promise.resolve(REGISTRY[area] || null);
export const loadAllAreas = () => Promise.resolve(REGISTRY);
