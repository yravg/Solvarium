import type { Page } from 'playwright';

export async function openDemoFromSwitcher(page: Page, code: 'DEMO-RIV' | 'SP-ROAD-5'): Promise<void> {
  await page.getByTestId('switcher').click();
  await page.getByTestId('switch-row-' + code).getByRole('menuitem').click();
  await page.getByTestId('switcher-name').filter({ hasText: code }).waitFor({ state: 'attached', timeout: 60000 });
  await page.getByTestId('demo-loading').waitFor({ state: 'hidden', timeout: 60000 });
}
