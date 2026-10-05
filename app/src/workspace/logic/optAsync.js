// NFR-003: the F80 scenario optimiser as a promise. The search and the levellings of a schedule of 2,000 activities or more run in a worker
// (offPage.js job 'optimise', no hooks there); under it the page runs optimiseScenario as before. Kept out of optRun.js: that module is
// loaded by the workers themselves, and a worker that starts its own kind does not build.
import { optimiseScenario } from './optRun.js';
import { offPage, BIG } from './offPage.js';

export const optimiseAsync = async (project, o) => (project.activities.length >= BIG ? offPage('optimise', [project, o], () => optimiseScenario(project, o)) : optimiseScenario(project, o));
