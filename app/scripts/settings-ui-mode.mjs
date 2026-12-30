export async function openQuickSettings(page) {
  const quick = page.getByTestId('settings-panel');
  if (await quick.count()) return quick;

  const collapsed = page.locator('[data-testid="hdr-right-toggle"].is-collapsed');
  if (await collapsed.isVisible()) await collapsed.click();
  await page.getByTestId('settings-toggle').click();
  await quick.waitFor({ state: 'attached' });
  return quick;
}

export async function openGeneralSettings(page) {
  const quick = await openQuickSettings(page);
  const all = quick.getByTestId('settings-open-page');
  if (page.viewportSize()?.width <= 767) {
    await all.press('Enter');
  } else {
    await all.click();
  }
  const settings = page.getByTestId('settings-page');
  await settings.waitFor();
  return settings;
}

export async function setUiModeInSettings(page, mode) {
  const settings = await openGeneralSettings(page);
  await settings.getByTestId(`ui-mode-${mode}`).click();
  await page.locator(`html[data-ui-mode=${mode}]`).waitFor({ state: 'attached' });
  await settings.getByTestId('settings-back').click();
  await settings.waitFor({ state: 'hidden' });
}
