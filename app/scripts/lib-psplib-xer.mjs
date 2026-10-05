// The PlanLab dataset: each PSPLIB .sm has a P6 .xer twin (<name>.sm.xer). Files stay outside the repo; AIRL_PSPLIB_XER_DIR names the folder
// that holds the extracted sets (j30 xer.tgz, j60 xer.tgz, j120 xer.tgz). Unset or missing = the checks SKIP.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as X from '../src/io/xer.js';

export const PSPLIB_XER_DIR = (process.env.AIRL_PSPLIB_XER_DIR || 'C:/Users/Enrico D. Marlon/OneDrive/(88) NexPlan Solutions/P6/(0) All P6/planlabai_dataset').replace(/\\/g, '/').replace(/\/?$/, '/');
export const have = () => existsSync(PSPLIB_XER_DIR + 'j120 xer.tgz');
/** [{set, name, sm, xer}] : j12051_2 plus `per` evenly spread instances from each set. */
export function sample(per = 20) {
  const out = [];
  for (const set of ['j30', 'j60', 'j120']) {
    const d = PSPLIB_XER_DIR + set + ' xer.tgz/';
    if (!existsSync(d)) continue;
    const names = readdirSync(d).filter(f => /\.sm\.xer$/.test(f) && !f.startsWith('._')).sort();
    const step = Math.max(1, Math.floor(names.length / per));
    for (let i = 0; i < names.length && out.filter(o => o.set === set).length < per; i += step) out.push({ set, name: names[i], path: d + names[i] });
  }
  const e = PSPLIB_XER_DIR + 'j120 xer.tgz/j12051_2.sm.xer';
  if (existsSync(e) && !out.some(o => o.path === e)) out.push({ set: 'j120', name: 'j12051_2.sm.xer', path: e });
  return out.filter(o => existsSync(o.path.replace(/\.xer$/, '')));
}
export const read = (p) => X.decodeXERBytes(new Uint8Array(readFileSync(p)));
/** sm data vs imported xer: durations, demands per resource, precedence, capacities. Returns a list of mismatch strings. */
export function compareSm(o) {
  const sm = E.parseSM(readFileSync(o.path.replace(/\.xer$/, ''), 'utf8'));
  const { project, meta } = X.xerToProject(read(o.path), {});
  const bad = [];
  const byNum = {}; for (const a of project.activities) { const m = String(a.id).match(/^A1(\d{4})$/); if (m) byNum[+m[1]] = a;  }
  const jobs = Object.keys(sm.jobs).map(Number);
  const real = jobs.filter(j => sm.jobs[j][0] > 0 || (sm.jobs[j][2] || []).some(Boolean));
  // PlanLab writes job n as task_code A1<4 digits>
  const rr = project.resources.slice().sort((x, y) => +/^R (\d+)/.exec(x.name)[1] - +/^R (\d+)/.exec(y.name)[1]), rid = rr.map(r => r.id);
  for (const j of jobs) {
    const a = byNum[j]; if (!a) { if (real.includes(j)) bad.push('job ' + j + ' not imported'); continue; }
    const [dur, succ, dem] = sm.jobs[j];
    if ((a.dur | 0) !== dur) bad.push('dur ' + j + ': sm ' + dur + ' xer ' + a.dur);
    dem.forEach((q, k) => { const got = (a.req && a.req[rid[k]]) || 0; if (rid[k] && got !== q) bad.push('demand ' + j + ' R' + (k + 1) + ': sm ' + q + ' xer ' + got); });
    for (const s of succ) { const b = byNum[s]; if (b && !(b.preds || []).some(p => p.id === a.id)) bad.push('link ' + j + '->' + s + ' missing'); }
  }
  const nl = (arr) => arr.reduce((t, a) => t + (a.preds || []).length, 0);
  const smLinks = jobs.reduce((t, j) => t + sm.jobs[j][1].length, 0);
  if (nl(project.activities) !== smLinks) bad.push('links sm ' + smLinks + ' xer ' + nl(project.activities));
  const caps = rr.map(r => r.cap);
  if (JSON.stringify(caps) !== JSON.stringify(sm.caps)) bad.push('caps sm ' + sm.caps + ' xer ' + caps);
  return { bad, project, meta, sm };
}
