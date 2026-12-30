// NFR-003: the strategy generator as a promise. From 2,000 activities the enumeration and its levellings run in the off-page worker (offPage.js
// job 'generate'); under it the page runs generateStrategies as before. Kept out of generate.js: that module is loaded by the worker itself.
import { generateStrategies } from './generate.ts';
import { offPage, BIG } from './offPage.ts';

export interface GenerateAsyncProject { activities: unknown[]; [key: string]: unknown }
export const generateAsync = async (project: GenerateAsyncProject, o?: Record<string, unknown>, spawn?: () => Worker | null): Promise<unknown> => (project.activities.length >= BIG
  ? offPage('generate', [project, o], () => generateStrategies(project, o), ...(spawn ? [spawn] : []))
  : generateStrategies(project, o));
