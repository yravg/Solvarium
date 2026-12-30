import assert from 'node:assert/strict';
import type { Locator } from 'playwright';

export async function prepareRowSelection(row:Locator) {
  const identity = await row.getAttribute('data-rxrow');
  assert.ok(identity);
  if (await row.getAttribute('aria-selected') === 'true') {
    await row.click();
    await row.page().waitForFunction(key =>
      [...document.querySelectorAll('[data-rxrow]')].some(el =>
        el.getAttribute('data-rxrow') === key && el.getAttribute('aria-selected') === 'false'
      ), identity, {timeout:3000});
    console.log('Cleared the prior selection on',identity);
  }
  assert.equal(await row.getAttribute('data-rxrow'), identity);
  assert.equal(await row.getAttribute('aria-selected'),'false');
}
