import { expect, test } from '@playwright/test';

test('TradingView hotkeys, crossline tool, command palette, screener, paper order panel, DOM ladder, Pine editor & tabs', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('tv-bottom-bar')).toBeVisible();

  // 1. Hotkeys Help Modal (?)
  await page.keyboard.press('Shift+?');
  await expect(page.getByTestId('hotkeys-help-modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('hotkeys-help-modal')).toBeHidden();

  // 2. Quick Search / Command Palette (Ctrl+K)
  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('quick-search-modal')).toBeVisible();
  await page.keyboard.press('Escape');

  // 3. Symbol Search by typing a letter
  await page.keyboard.press('x');
  await expect(page.getByTestId('symbol-search-modal')).toBeVisible();
  await page.keyboard.press('Escape');

  // 4. Interval Jump by typing a digit
  await page.keyboard.press('5');
  await expect(page.getByTestId('interval-jump-modal')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('interval-jump-modal')).toBeHidden();

  // 5. Load Layout / Template (.)
  await page.keyboard.press('.');
  await expect(page.getByTestId('load-layout-modal')).toBeVisible();
  await page.keyboard.press('Escape');

  // 6. Invert scale (Alt+I), Log (Alt+L), Percent (Alt+P), Reset (Alt+R)
  await page.keyboard.press('Alt+i');
  await expect(page.getByRole('button', { name: 'inv', exact: true })).toHaveClass(/active/);
  await page.keyboard.press('Alt+r');
  await expect(page.getByRole('button', { name: 'inv', exact: true })).not.toHaveClass(/active/);

  // 7. Crossline drawing tool (Alt+C) & Hide All Drawings (Ctrl+Alt+H)
  await page.keyboard.press('Alt+c');
  await expect(page.locator('.strip-info')).toContainText('Crossline');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Alt+h');
  await expect(page.getByRole('button', { name: 'Drawings Hidden' })).toBeVisible();
  await page.keyboard.press('Control+Alt+h');
  await expect(page.getByRole('button', { name: 'Drawings Hidden' })).toBeHidden();

  // 8. Screener (Ctrl+Shift+E)
  await page.keyboard.press('Control+Shift+e');
  await expect(page.getByTestId('screener-modal')).toBeVisible();
  await page.keyboard.press('Escape');

  // 9. Paper Order Panel (Shift+T) & DOM Ladder (Shift+D)
  await page.keyboard.press('Shift+t');
  await expect(page.getByTestId('order-panel-drawer')).toContainText('PAPER / REPLAY SIM ONLY');
  await page.keyboard.press('Shift+d');
  await expect(page.getByTestId('dom-ladder-drawer')).toContainText('PAPER LADDER');
  await page.keyboard.press('Escape'); // closes order panel
  await page.keyboard.press('Escape'); // closes DOM

  // 10. Pine Editor Console (Ctrl+`) & Find bar
  await page.keyboard.press('Control+`');
  await expect(page.getByTestId('pine-drawer')).toBeVisible();
  await expect(page.getByTestId('pine-console')).toBeVisible();
  await page.getByTestId('pine-drawer').getByRole('button', { name: 'Find' }).click();
  await expect(page.getByTestId('pine-find-bar')).toBeVisible();
  await page.getByTestId('pine-drawer').getByRole('button', { name: '✕' }).click();

  // 11. Workspace Tabs (Ctrl+T new, Ctrl+W close, Ctrl+Shift+T reopen)
  await page.keyboard.press('Control+t');
  await expect(page.getByTestId('ws-tabs-bar')).toBeVisible();
  await expect(page.locator('.ws-tab')).toHaveCount(3); // 2 tabs + '+' button
  await page.keyboard.press('Control+w');
  await expect(page.getByTestId('ws-tabs-bar')).toBeHidden();
  await page.keyboard.press('Control+Shift+t');
  await expect(page.getByTestId('ws-tabs-bar')).toBeVisible();
});
