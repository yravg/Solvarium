// Export one stored project version (Projects store cutoff) to a P6 .xer (F03). Read-only: loads the version
// payload, writes TASK status, actuals, remaining work and PROJECT data date through projectToXER / writeBackXER,
// and returns the file text, its name (project code · version label · data date) and the pre-export check.
import { projectToXER } from './xer.js';
import { checkExport } from './xerCheck.js';

const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const slug = s => String(s || '').trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');

export async function exportVersionXER(E, store, cid) {
  const p = (await store.projects()).find(x => (x.cutoffs || []).some(c => c.id === cid));
  if (!p) throw new Error('Version not found');
  const c = p.cutoffs.find(x => x.id === cid);
  const { project, startDate } = await store.loadVersion(cid);
  const start = startDate || c.cutoff_date;
  const dataDate = project.dataDate != null ? addDays(start, project.dataDate) : c.cutoff_date;
  const check = checkExport(project);
  const cpm = E.solveCPM(project);
  const text = check.ok ? projectToXER(project, cpm, { cpm: cpm && cpm.ok ? cpm : null, start }) : null;
  return { name: [p.code, c.label, dataDate].map(slug).join('_') + '.xer', text, check, dataDate, label: c.label, code: p.code };
}
