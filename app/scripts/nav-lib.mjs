// Open a screen by its header name in either navigation mode: the grouped ribbon (default, Option A: click the group, then the screen's
// ribbon button) or the flat tab row (header.nav 'tabs'; Lab entries live in the Lab menu there).
import { groupOf } from '../src/workspace/logic/headerNav.js';

const KEY = { Projects: 'projects', Dashboard: 'dash', Gantt: 'gantt', Data: 'data', Agent: 'agent', Models: 'models', Assurance: 'assurance', Forensics: 'forensics', Risk: 'risk', 'Time–Cost': 'timecost', SolvaHealth: 'assurance', SolvaForensic: 'forensics', SolvaRisk: 'risk', SolvaCost: 'timecost', SolvaDrag: 'drag', Reports: 'reports', Simulate: 'sim', 'How it works': 'how', 'Drag Lab': 'drag', Validation: 'valid' };
const LAB = ['Simulate', 'How it works', 'Drag Lab', 'Validation'];

export async function openTab(pg, name) {
  const key = KEY[name] || name;
  if (await pg.locator('[data-testid="hdr-group-plan"]').count()) {
    await pg.click('[data-testid="hdr-group-' + groupOf(key) + '"]');
    await pg.click('[data-testid="' + (key === 'projects' ? 'hdr-home' : 'hdr-item-' + key) + '"]');
  } else if (LAB.includes(name)) {
    await pg.click('[data-testid="lab-toggle"]'); await pg.click('[data-testid="lab"] button:text-is("' + name + '")');
  } else await pg.click('.gt-tabs button:text-is("' + name + '")');
}

/** Name of the open screen, in either mode ('' when none is marked). */
export async function activeTab(pg) {
  const grouped = await pg.locator('[data-testid="hdr-group-plan"]').count();
  const l = pg.locator(grouped ? '[data-testid^="hdr-item-"][aria-selected="true"], [data-testid="hdr-home"][aria-selected="true"]' : '.gt-tabs button[aria-selected="true"]');
  await l.first().waitFor({ timeout: 2000 }).catch(() => {});
  return (await l.count()) ? (await l.first().innerText()).trim() : '';
}
