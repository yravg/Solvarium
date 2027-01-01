import type { BrowserContext, Page } from 'playwright';

export function seedReturningPlanner(target: BrowserContext | Page): Promise<void> {
  return target.addInitScript(() => {
    if (window !== window.top || !['http:', 'https:', 'file:'].includes(location.protocol)) return;
    const key = 'solv.plannerOnboarding.v1';
    try {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
        welcomeDismissed: true,
        checklistOpen: false,
      }));
    } catch {
      // Some browser policies disallow storage for local files.
    }
  });
}
