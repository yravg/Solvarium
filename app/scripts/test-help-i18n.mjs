// Guard for planner help i18n:
// 1. Every key in app/src/i18n/ws/plannerHelp.json exists across all 12 locales, keeps {slots}, and keeps locked GLOSSARY terms.
// 2. Every static tr('ws.ph.*') / t('ws.ph.*') reference in app/src/ resolves to a real key in all 12 locales.
// 3. Runtime helpers (explainActivity, explainLevelling, explainScheduleLogItem, getScreenHelp, roleText, stepText, tourTitle, roleNoteForStep)
//    render translated output with zero raw keys and zero unfilled {slots} across all 12 locales.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { TABLES, LOADERS, LOCALES, loadTable, setLocale } from '../src/i18n/index.ts';
import '../src/i18n/ws/register.ts';
import { lockedTokens } from '../src/i18n/glossary.ts';
import { explainActivity, explainScheduleLogItem } from '../src/analysis/explain/scheduleExplain.js';
import { explainLevelling } from '../src/analysis/explain/levellingExplain.ts';
import { getScreenHelp } from '../src/onboarding/screenHelp.ts';
import { PLANNER_ROLES, START_HERE_STEPS, roleText, stepText } from '../src/onboarding/plannerOnboarding.ts';
import { GUIDED_TOURS, tourTitle, tourSubtitle, tourStepTitle, tourStepBody, roleNoteForStep } from '../src/onboarding/guidedTours.ts';
import { lt } from '../src/learn/learnI18n.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '../src');
const plannerHelp = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/plannerHelp.json'), 'utf8'));
const learnHelp = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/learn.json'), 'utf8'));
const vbpHelp = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/vbp.json'), 'utf8'));
const p6bp4 = JSON.parse(fs.readFileSync(path.join(SRC, 'i18n/ws/p6bp4.json'), 'utf8'));
const p6bp4VbpKeys = Object.keys(p6bp4.en).filter((k) => k.startsWith('ws.p6bp4.vbp_'));
const keys = [...Object.keys(plannerHelp.en), ...Object.keys(learnHelp.en), ...Object.keys(vbpHelp.en), ...p6bp4VbpKeys];
const slots = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
const RAW_KEY_RE = /\b(?:ws\.(?:ph|dc|bench|wm|calc|insp|sb|bar|simple|vbp)|learn)\.[a-z0-9_.]+\b/i;
const UNFILLED_SLOT_RE = /\{[a-zA-Z_]\w*\}/;

let pass = 0;
let fail = 0;
const ok = (cond, msg) => {
  if (cond) {
    pass++;
  } else {
    fail++;
    console.error('FAIL  ' + msg);
  }
};

ok(LOCALES.length === 12, '12 locales registered');
ok(keys.length >= 150, `plannerHelp.json defines ${keys.length} keys (>= 150)`);

// 1. All 12 locales have every plannerHelp key, matching {slots}, and locked GLOSSARY terms.
const en = TABLES.en;
for (const { code } of LOCALES) {
  const tb = TABLES[code] || (LOADERS[code] ? await loadTable(code, LOADERS[code]) : null);
  ok(!!tb, `${code}: table loads`);
  if (!tb) continue;
  const bad = [];
  for (const k of keys) {
    const e = en[k];
    const v = tb[k];
    if (typeof e !== 'string' || !e.trim()) { bad.push(`${k} (no en)`); continue; }
    if (typeof v !== 'string' || !v.trim()) { bad.push(`${k} (missing)`); continue; }
    if (slots(v) !== slots(e)) bad.push(`${k} (slots)`);
    const need = lockedTokens(e);
    const have = lockedTokens(v);
    if (Object.keys(need).some(g => (have[g] || 0) < need[g])) bad.push(`${k} (glossary)`);
  }
  ok(bad.length === 0, `${code}: all ${keys.length} plannerHelp keys complete, slots & glossary intact` + (bad.length ? ' | ' + bad.slice(0, 6).join(', ') : ''));
}

// 2. Scan app/src for static ws.ph.* key references and verify every referenced key exists in all 12 locales.
const usedKeys = new Set();
function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === 'i18n') continue;
      walk(p);
    } else if (/\.(jsx?|mjs)$/.test(ent.name)) {
      const txt = fs.readFileSync(p, 'utf8');
      for (const m of txt.matchAll(/['"]((?:ws\.ph|ws\.vbp|learn)\.[a-z0-9_.]+)['"]/g)) {
        if (!m[1].endsWith('.') && !m[1].endsWith('_')) usedKeys.add(m[1]);
      }
    }
  }
}
walk(SRC);
ok(usedKeys.size >= 40, `found ${usedKeys.size} static ws.ph.* references in app/src`);
const missingRefs = [...usedKeys].filter(k => !en[k]);
ok(missingRefs.length === 0, 'every static ws.ph.* key in app/src exists in en table' + (missingRefs.length ? ' | ' + missingRefs.join(', ') : ''));

// 3. Runtime helpers produce translated text with 0 raw keys and 0 unfilled slots in all 12 locales.
const sampleProject = {
  activities: [
    { id: 'A1', name: 'Excavation', dur: 5, req: { R1: 2 }, preds: [] },
    { id: 'A2', name: 'Foundation', dur: 4, req: { R1: 2 }, preds: [{ id: 'A1', type: 'FS', lag: 0 }] },
  ],
  resources: [{ id: 'R1', name: 'Crew A', cap: 2 }],
};
const sampleBaseline = { S: { A1: 0, A2: 0 }, F: { A1: 5, A2: 4 }, TF: { A1: 0, A2: 2 }, makespan: 5 };
const sampleLeveled = { S: { A1: 0, A2: 5 }, F: { A1: 5, A2: 9 }, makespan: 9 };

for (const { code } of LOCALES) {
  setLocale(code);
  const ex = explainActivity({ project: sampleProject, cpm: sampleBaseline, activityId: 'A1', totalFloat: 0, freeFloat: 0, critical: true });
  const lev = explainLevelling({ project: sampleProject, baseline: sampleBaseline, leveled: sampleLeveled });
  const log = explainScheduleLogItem('linkCycle', { path: 'A1 -> A2 -> A1' });
  const sh = getScreenHelp('F24', { name: 'Activity Gantt', category: 'plan' });
  const shDef = getScreenHelp('F999', { name: 'Custom Screen', category: 'plan' });
  const rt = roleText(PLANNER_ROLES[0]);
  const st = stepText(START_HERE_STEPS[0]);
  const tour = GUIDED_TOURS[0];
  const strings = [
    ex.criticality, ex.floatText, ex.freeFloatText, ex.driverText, ex.hoverSummary,
    lev.headline, lev.suggestedFix, ...(lev.topMoved || []).map(x => x.summary),
    log.title, log.plain, log.fix,
    sh.summary, shDef.summary, shDef.p6, ...shDef.actions,
    rt.label, rt.short, rt.tip,
    st.label, st.detail, st.actionLabel,
    tourTitle(tour), tourSubtitle(tour), tourStepTitle(tour.steps[0]), tourStepBody(tour.steps[0]), roleNoteForStep(tour.steps[0], 'p6'),
    lt('learn.screen_title'), lt('learn.screen_sub'), lt('learn.l1.title'), lt('learn.l8.s3.hint'), lt('learn.progress_summary', { done: 2, total: 8 }),
  ].filter(Boolean);

  const rawHits = strings.filter(s => RAW_KEY_RE.test(s));
  const slotHits = strings.filter(s => UNFILLED_SLOT_RE.test(s));
  ok(rawHits.length === 0, `${code}: 0 raw i18n keys in runtime help/explain strings` + (rawHits.length ? ' | ' + rawHits[0] : ''));
  ok(slotHits.length === 0, `${code}: 0 unfilled {slots} in runtime help/explain strings` + (slotHits.length ? ' | ' + slotHits[0] : ''));
  if (code !== 'en') {
    ok(rt.label !== 'New to scheduling', `${code}: role label translated ("${rt.label}")`);
    ok(lev.headline !== '' && !lev.headline.startsWith('Levelling moved'), `${code}: levelling headline translated`);
    ok(lt('learn.screen_title') !== 'Practice Lessons', `${code}: learn.screen_title translated ("${lt('learn.screen_title')}")`);
  }
}

// 4. UX-015: the role-card tips tell the truth about what selecting a role delivers.
//    The reviewed EN/ID copy is pinned here, and every other locale must carry its own translation
//    (no silent fallback to the English sentence, and the false "Starts with ... training schedule"
//    promise never returns to a reviewed table).
const PINNED_ROLE_TIPS = {
  en: 'A plain-English Simple workspace; the guided start-here checklist loads the clean-room MeuPredio practice schedule.',
  id: 'Ruang kerja Simple dengan istilah yang mudah dipahami; daftar Start Here memuat jadwal latihan MeuPredio.',
};
{
  const tipTables = { en };
  for (const { code } of LOCALES) {
    if (code === 'en') continue;
    const tb = TABLES[code] || (LOADERS[code] ? await loadTable(code, LOADERS[code]) : null);
    if (tb) tipTables[code] = tb;
  }
  for (const { code } of LOCALES) {
    const tip = tipTables[code] && tipTables[code]['ws.ph.onb_role_new_tip'];
    ok(typeof tip === 'string' && tip.trim() !== '', `${code}: the new-role tip is defined in its own table`);
    if (PINNED_ROLE_TIPS[code]) ok(tip === PINNED_ROLE_TIPS[code], `${code}: the new-role tip pins the truthful copy (UX-015)`);
    else ok(typeof tip === 'string' && tip !== PINNED_ROLE_TIPS.en, `${code}: the new-role tip is translated, not the English copy`);
  }
}

setLocale('en');
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
