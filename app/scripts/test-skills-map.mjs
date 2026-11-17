// Skills map explorer: generator writes heatmap HTML + JSON; --check stays in sync.
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };

const build = spawnSync(process.execPath, [join(REPO, 'tools', 'skills-map.mjs')], { encoding: 'utf8', cwd: REPO });
ok(build.status === 0, 'skills-map.mjs writes without error');

const jsonPath = join(REPO, 'docs', 'snapshots', 'skills-map.json');
const htmlPath = join(REPO, 'docs', 'snapshots', 'skills-map.html');
ok(existsSync(jsonPath) && existsSync(htmlPath), 'skills-map.json and skills-map.html exist');

const data = JSON.parse(readFileSync(jsonPath, 'utf8'));
ok(data.skills?.length >= 10, 'at least 10 skills scanned');
ok(data.commands?.length >= 1 && data.commands.some(c => c.slash === '/solvarium'), '/solvarium command is in the map');
ok(data.mcpTools?.length >= 4 && data.mcpTools.some(t => t.name === 'solv.catalog.summary'), 'catalog MCP tools are in the map');
ok(data.heatmap?.dims?.length >= 5 && data.heatmap?.rows?.length === data.skills.length, 'heatmap has dims and one row per skill');
ok(data.skills.some(s => s.name === 'solvarium' || s.folder === 'solvarium'), 'solvarium router skill is present');
ok(data.skills.some(s => s.source === 'skedy'), 'skedy plugin skills are present');

const html = readFileSync(htmlPath, 'utf8');
ok(/Capability heatmap/.test(html) && /DATA = /.test(html), 'HTML embeds data and heatmap UI');
ok(/role="grid"/.test(html), 'heatmap table is exposed as a grid');

const check = spawnSync(process.execPath, [join(REPO, 'tools', 'skills-map.mjs'), '--check'], { encoding: 'utf8', cwd: REPO });
ok(check.status === 0 && /skills map matches/.test(check.stdout), '--check passes on freshly written files');

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
