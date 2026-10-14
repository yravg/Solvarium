// Onboarding checklist (T-15-04, T-15-05): four steps, ticked by the app's own events and stored per user.
//   tickOnboarding('level') from anywhere; the panel listens for ONBOARDING_EVENT and re-reads the state.
//   A user without a schedule of their own ticks 'import' by choosing the demo project, 1km road #5 or Riverside Depot per the Demo project switch (demo: true).
//   Finished or skipped: not shown again for that user until restartOnboarding().
export const STEPS = ['import', 'level', 'optimize', 'agent'];
export const ONBOARDING_EVENT = 'schedmate:onboarding';
const KEY = (user) => 'schedmate.onboarding.' + (user || 'local');

const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
const emit = () => { if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent(ONBOARDING_EVENT)); };
const blank = () => ({ done: {}, demo: false, skipped: false, finishedAt: null });

export function readOnboarding(user, st = store()) {
  try { return { ...blank(), ...JSON.parse((st && st.getItem(KEY(user))) || 'null') }; } catch { return blank(); }
}
function write(user, s, st) { try { if (st) st.setItem(KEY(user), JSON.stringify(s)); } catch { /* private window: the panel still works for this session */ } emit(); return s; }

export function tickOnboarding(step, { user, demo = false, st = store(), now = Date.now() } = {}) {
  const s = readOnboarding(user, st);
  if (!STEPS.includes(step) || s.done[step] || s.skipped || s.finishedAt) return s;
  s.done[step] = new Date(now).toISOString();
  if (step === 'import' && demo) s.demo = true;
  if (STEPS.every(k => s.done[k])) s.finishedAt = new Date(now).toISOString();
  return write(user, s, st);
}
export const skipOnboarding = ({ user, st = store() } = {}) => write(user, { ...readOnboarding(user, st), skipped: true }, st);
export const restartOnboarding = ({ user, st = store() } = {}) => write(user, blank(), st);
// The panel shows until every step is ticked (then once more to say so) or the user skips.
export const onboardingVisible = (s) => !s.skipped && !s.finishedAt;
export const onboardingProgress = (s) => STEPS.filter(k => s.done[k]).length;
