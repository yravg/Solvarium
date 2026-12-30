import type { BrowserContext, Page } from 'playwright';

export function seedReturningPlanner(target: BrowserContext | Page): Promise<void> {
  return target.addInitScript(() => {
    if (window !== window.top || !['http:', 'https:'].includes(location.protocol)) return;
    if (localStorage.getItem('solv.plannerOnboarding.v1')) return;
    localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({
      welcomeDismissed: true,
      checklistOpen: false,
    }));
  });
}
