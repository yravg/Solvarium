// Onboarding checklist (T-15-04, T-15-05): four steps, ticked by the app's own events and stored per user.
//   tickOnboarding('level') from anywhere; the panel listens for ONBOARDING_EVENT and re-reads the state.
//   A user without a schedule of their own ticks 'import' by choosing the demo project, 1km road #5 or Riverside Depot per the Demo project switch (demo: true).
//   Finished or skipped: not shown again for that user until restartOnboarding().
// Chat shell (CHS-012, CH06, CH08): the same record also holds the five Solvarium setup items and three milestones (tickChecklist),
// the answers of the one-question-per-screen flow (flow), Hide checklist (hidden) and the one-time "All set" line (allSetSeen).
// Records written before these fields read with their defaults, so stored progress stays compatible.
export const STEPS = ['import', 'level', 'optimize', 'agent'];
export const SETUP = ['model', 'import', 'health', 'defmodel', 'team'];
export const MILESTONES = ['ask', 'compare', 'integrate'];
const ALIAS = { agent: 'ask' }; // an old step that also fills a new item
import { readSolvKey } from '../util/storageMigrate.js';
export const ONBOARDING_EVENT = 'schedmate:onboarding';
const KEY = (user) => 'solv.onboarding.' + (user || 'local');
import { bestEffort } from '../util/safe.js';

const OLD_KEY = (user) => 'schedmate.onboarding.' + (user || 'local');

const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
const emit = () => { if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent(ONBOARDING_EVENT)); };
const blank = () => ({ done: {}, demo: false, skipped: false, finishedAt: null, flow: null, hidden: false, allSetSeen: false });

export function readOnboarding(user, st = store()) {
  try { return { ...blank(), ...JSON.parse(readSolvKey(KEY(user), OLD_KEY(user), st) || 'null') }; } catch { return blank(); }
}
function write(user, s, st) { try { if (st) st.setItem(KEY(user), JSON.stringify(s)); } catch (e) { bestEffort('onboarding storage write')(e); } emit(); return s; }

export function tickOnboarding(step, { user, demo = false, st = store(), now = Date.now() } = {}) {
  const s = readOnboarding(user, st);
  if (!STEPS.includes(step) || s.done[step] || s.skipped || s.finishedAt) return s;
  s.done[step] = new Date(now).toISOString();
  if (ALIAS[step] && !s.done[ALIAS[step]]) s.done[ALIAS[step]] = s.done[step];
  if (step === 'import' && demo) s.demo = true;
  if (STEPS.every(k => s.done[k])) s.finishedAt = new Date(now).toISOString();
  return write(user, s, st);
}
export const skipOnboarding = ({ user, st = store() } = {}) => write(user, { ...readOnboarding(user, st), skipped: true }, st);
export const restartOnboarding = ({ user, st = store() } = {}) => write(user, blank(), st);
// The panel shows until every step is ticked (then once more to say so) or the user skips.
export const onboardingVisible = (s) => !s.skipped && !s.finishedAt;
export const onboardingProgress = (s) => STEPS.filter(k => s.done[k]).length;

// ---------------------------------------------------------------- chat shell checklist (CHS-012, CH08)
/** Fills a setup item or milestone when the real action happens (a key saved, a health check run, a first reply ...). */
export function tickChecklist(item, { user, st = store(), now = Date.now() } = {}) {
  const s = readOnboarding(user, st);
  if (![...SETUP, ...MILESTONES].includes(item) || s.done[item]) return s;
  s.done[item] = new Date(now).toISOString();
  return write(user, s, st);
}
/** -> { setupDone, setupTotal, mileDone, mileTotal, next, allSet, showAllSet } for the "!" box and the Settings page. */
export function setupProgress(s) {
  const setupDone = SETUP.filter(k => s.done[k]).length, mileDone = MILESTONES.filter(k => s.done[k]).length;
  const allSet = setupDone === SETUP.length;
  return { setupDone, setupTotal: SETUP.length, mileDone, mileTotal: MILESTONES.length, next: SETUP.find(k => !s.done[k]) || MILESTONES.find(k => !s.done[k]) || null, allSet, showAllSet: allSet && !s.allSetSeen };
}
export const ackAllSet = ({ user, st = store() } = {}) => write(user, { ...readOnboarding(user, st), allSetSeen: true }, st);
export const hideSetup = ({ user, st = store() } = {}) => write(user, { ...readOnboarding(user, st), hidden: true }, st);

/** The CH06 flow: due once for a new user (no record of any kind); a returning user with stored progress never sees it. */
export const onboardingFlowDue = (s) => !s.flow && !s.skipped && !s.finishedAt && !Object.keys(s.done).length;
/** Saves the answers (or a skip) per user; the flow is then never shown again unless reopened. */
export function saveOnboardingFlow(answers, { user, st = store(), now = Date.now(), skipped = false } = {}) {
  return write(user, { ...readOnboarding(user, st), flow: { at: new Date(now).toISOString(), skipped: !!skipped, answers: answers || null } }, st);
}
