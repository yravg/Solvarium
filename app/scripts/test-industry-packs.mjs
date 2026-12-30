// Skedy industry packs (docs/roadmap/skedy-principal-planner.md, Phase B1): every pack in
// src/agent/industry/ holds the schema, resolves its standard and contract ids, and its synthetic
// reference schedule builds clean and scores 100 on the principal-planner review.
// Loops over INDUSTRY_PACKS, so a pack added later is covered with no edit here.
// Run: node scripts/test-industry-packs.mjs
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.ts';
import { checkSpec } from '../src/agent/scheduleBuilder.js';
import { plannerReview } from '../src/agent/plannerChecks.ts';
import { INDUSTRY_PACKS, packById, detectIndustry, industryProfile } from '../src/agent/industry/index.ts';
import { CONTRACTS, CONTRACT_FAMILIES, contractById } from '../src/agent/industry/contracts.ts';
import { STANDARDS, standardById } from '../src/agent/industry/standards.ts';

const schedule = scheduleApi({ E });
let fail = 0;
const check = (name, cond, got) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${got !== undefined ? '  → ' + got : ''}`); };
const isStr = (x) => typeof x === 'string' && x.trim().length > 0;
const isRe = (x) => x instanceof RegExp;
const unique = (a) => new Set(a).size === a.length;

// ---------- libraries ----------
console.log('libraries');
check('contract ids unique', unique(CONTRACTS.map(c => c.id)), CONTRACTS.length + ' contracts');
check('every contract has all fields and a known family', CONTRACTS.every(c =>
  ['id', 'label', 'family', 'programme', 'updates', 'notices', 'eot', 'damages', 'float', 'note'].every(k => isStr(c[k])) && CONTRACT_FAMILIES.includes(c.family)));
check('contract verify lists are string arrays; NEC4, AIA and JCT carry one', CONTRACTS.every(c => c.verify === undefined || (Array.isArray(c.verify) && c.verify.length && c.verify.every(isStr)))
  && CONTRACTS.filter(c => /^(nec4|aia|jct)/.test(c.id)).every(c => c.verify && c.verify.length));
check('alliance and ipd are two entries', !!contractById('alliance') && !!contractById('ipd'));
check('standard ids unique', unique(STANDARDS.map(s => s.id)), STANDARDS.length + ' standards');
check('every standard has id, code, title, use', STANDARDS.every(s => ['id', 'code', 'title', 'use'].every(k => isStr(s[k]))));

// ---------- packs ----------
const keyRe = /^[a-z0-9]+(-[a-z0-9]+)*$/;
for (const p of INDUSTRY_PACKS) {
  console.log(`\n${p.id}`);
  const c = (name, cond, got) => check(`${p.id}: ${name}`, cond, got);
  c('id is kebab-case and findable', keyRe.test(p.id) && packById(p.id) === p);
  c('label, summary and cadence', isStr(p.label) && isStr(p.summary) && ['weekly', 'monthly'].includes(p.cadence));
  c('detect is a regex', isRe(p.detect));
  c('calendar workdays 5|6|7, hours 8|10|12|24, note', [5, 6, 7].includes(p.calendar.workdays) && [8, 10, 12, 24].includes(p.calendar.hoursPerDay) && isStr(p.calendar.note));
  c('standards resolve', p.standards.length > 0 && p.standards.every(id => standardById(id)), p.standards.filter(id => !standardById(id)).join(','));
  c('contracts resolve', p.contracts.length > 0 && p.contracts.every(id => contractById(id)), p.contracts.filter(id => !contractById(id)).join(','));
  c('scopes have id, label, wbs, milestones', p.scopes.length > 0 && p.scopes.every(s => isStr(s.id) && isStr(s.label) && s.wbs.length && s.milestones.length && [...s.wbs, ...s.milestones].every(isStr)));
  c('concepts are regexes', Object.keys(p.concepts).length > 0 && Object.values(p.concepts).every(isRe));
  const keys = Object.keys(p.concepts);
  c('sequences, milestones and critical use known concepts', [...p.sequences.flat(), ...p.milestones, ...p.reference.planner.critical].every(k => keys.includes(k)));
  c('resources have name, kind, exclusive', p.resources.length > 0 && p.resources.every(r => isStr(r.name) && isStr(r.kind) && typeof r.exclusive === 'boolean'));
  c('shorthand: regex, known concept, note', p.shorthand.length > 0 && p.shorthand.every(s => isRe(s.re) && keys.includes(s.concept) && isStr(s.note)));
  c('dcma has a note and numeric thresholds', isStr(p.dcma.note) && Object.entries(p.dcma).every(([k, v]) => k === 'note' || (Number.isFinite(v) && v > 0)));
  c('kpis', p.kpis.length > 0 && p.kpis.every(isStr));

  const ref = p.reference, spec = ref.spec, acts = spec.activities;
  c('reference brief and answers', isStr(ref.brief) && ref.answers && isStr(ref.answers.describe));
  c('reference has 20-50 activities', acts.length >= 20 && acts.length <= 50, acts.length);
  c('reference calendar equals the pack calendar', spec.workdays === p.calendar.workdays);
  c('reference starts and ends on a zero-duration milestone', acts[0].dur === 0 && acts[acts.length - 1].dur === 0 && !acts[0].preds.length);
  const built = checkSpec(schedule, spec, ref.answers, '2026-11-02');
  c('reference builds with no checkSpec problem', built.problems.length === 0, built.problems.map(x => `${x.kind} ${x.id}`).join(', ') || undefined);
  const cpm = E.solveCPM(built.project);
  c('reference makespan', cpm.ok, cpm.ok ? Math.max(...Object.values(cpm.EF)) + ' wd, finish ' + built.finish : 'no CPM');

  // each concept matches a reference activity, and never its sequence partner
  const names = acts.map(a => a.name);
  const matched = (k) => names.filter(n => p.concepts[k].test(n));
  c('every concept matches a reference activity', keys.every(k => matched(k).length), keys.filter(k => !matched(k).length).join(','));
  const clash = p.sequences.filter(([a, b]) => matched(a).some(n => matched(b).includes(n)));
  c('no concept matches its sequence partner', clash.length === 0, clash.map(x => x.join('/')).join(', '));
  const same = JSON.stringify(Object.keys(ref.planner.concepts)) === JSON.stringify(Object.keys(p.concepts)) && Object.keys(p.concepts).every(k => String(ref.planner.concepts[k]) === String(p.concepts[k])) && JSON.stringify(ref.planner.sequences) === JSON.stringify(p.sequences) && JSON.stringify(ref.planner.milestones) === JSON.stringify(p.milestones);
  c('planner block reuses the pack concepts, sequences, milestones', same);

  const rev = plannerReview(ref.planner, { spec, project: built.project, problems: built.problems, dates: built.dates }, { workdays: p.calendar.workdays });
  c('reference scores 100 on plannerReview', rev.score === 100, rev.score === 100 ? 100 : `${rev.score}: ${rev.checks.filter(x => !x.pass).map(x => x.id + ' ' + x.detail).join(' | ')}`);
  c('detectIndustry(reference brief) is the pack', detectIndustry(ref.brief) === p.id, detectIndustry(ref.brief));
  c('industryProfile returns calendar, dcma, cadence', JSON.stringify(Object.keys(industryProfile(p.id))) === '["calendar","dcma","cadence"]');
  c('reference text has no URL or e-mail', !/https?:|@\w+\./i.test(JSON.stringify({ b: ref.brief, n: names })));
}

// Real planner wording (synthetic names in the style of real schedules): each name must hit its concept and none of its sequence partners.
console.log('\nreal wording');
const WORDING = {
  'offshore-oil-gas': [
    ['Towing of jacket to field', 'jacketTow'], ['Topside transportation to field', 'topsideTow'],
    ['Jacket transit', 'jacketTow'], ['Mechanical completion - topside', 'handover'],
    ['Punch list clearance', 'handover'], ['Final acceptance', 'handover'],
    ['Ready for start-up', 'rfsu'], ['Topside installed', 'topsideInstalled'],
    ['Topside hook-up', 'hookUp'], ['Pre-commissioning', 'commissioning'],
    ['Topside prefab and integration', 'topsideFab'], ['Jacket prefabrication', 'jacketFab'],
    ['Transportation and installation engineering', 'tiEngineering'], ['Metrology and tie-in spool', 'tieIn'],
    ['MTO and procurement of line pipe', 'procurement'],
  ],
  building: [['Pav 3 slab and columns', 'frame'], ['Pavimento 12 structure', 'frame'], ['Frame level 4', 'frame']],
};
for (const p of INDUSTRY_PACKS) for (const [name, want] of WORDING[p.id] || []) {
  const hits = Object.keys(p.concepts).filter(k => p.concepts[k].test(name));
  const partners = p.sequences.flatMap(([a, b]) => a === want ? [b] : b === want ? [a] : []);
  check(`${p.id}: "${name}" -> ${want}`, hits.includes(want) && !partners.some(x => hits.includes(x)), hits.join(','));
}

console.log('\nregistry');
check('four or more packs, ids unique', INDUSTRY_PACKS.length >= 4 && unique(INDUSTRY_PACKS.map(p => p.id)), INDUSTRY_PACKS.map(p => p.id).join(', '));
check('unknown text gives null', detectIndustry('organise a birthday party for twelve guests') === null);
check('empty text gives null', detectIndustry('') === null);
check('unknown pack id gives null', packById('nope') === null && industryProfile('nope') === null);

console.log(fail ? `\n${fail} FAIL` : '\nall PASS');
process.exit(fail ? 1 : 0);
