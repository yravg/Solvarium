import type { Page } from 'playwright';

const picker = (page: Page) => page.getByTestId('version-picker-btn');
const menu = (page: Page) => page.getByTestId('version-menu');

export async function readProjectUpdates(page: Page, expectedCount?: number): Promise<string[]> {
  await picker(page).click();
  try {
    if (expectedCount !== undefined) {
      await page.waitForFunction(
        count => document.querySelectorAll('[data-testid="version-menu"] [data-testid^="ver-pick-"]').length === count,
        expectedCount,
      );
    }
    return await menu(page).getByTestId(/^ver-pick-/).evaluateAll(rows => rows.map(row => {
      const name = row.querySelector('.cps-row-name')?.textContent;
      const date = row.querySelector('.cps-row-sub')?.textContent;
      return name + ' · ' + date;
    }));
  } finally {
    await picker(page).press('Escape');
  }
}

export async function createProjectUpdate(page: Page, expectedCount?: number): Promise<void> {
  await picker(page).click();
  await menu(page).getByTestId('picker-new-update').click();
  const dialog = page.getByTestId('new-update-dialog');
  const label = await dialog.getByTestId('new-update-label').inputValue();
  await dialog.getByTestId('new-update-submit').click();
  await dialog.waitFor({ state: 'hidden' });
  await picker(page).filter({ hasText: label }).waitFor();
  if (expectedCount !== undefined) await readProjectUpdates(page, expectedCount);
}

export async function selectProjectUpdate(page: Page, label: string): Promise<void> {
  await picker(page).click();
  await menu(page).getByRole('menuitem').filter({ has: page.getByText(label, { exact: true }) }).click();
  await picker(page).filter({ hasText: label }).waitFor();
}
