import { expect, test } from '@playwright/test';

test('Chart Settings Overlays & Features toggles, Renko option, Data tab tools & 1280/Tablet/Phone responsive layouts', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  // 1. Desktop 1280x720 — top bar stays usable with Dark Mode toggle visible
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await expect(page.getByTestId('tv-bottom-bar')).toBeVisible();
  await expect(page.getByTestId('chart-settings-btn')).toBeVisible();

  // Candles dropdown exposes Renko (Derived)
  await expect(page.locator('select option[value="renko"]')).toHaveCount(1);

  // Ensure Dark Mode toggle is within 1280px viewport (not clipped off right edge)
  const themeBtn = page.getByTestId('theme-toggle-btn');
  await expect(themeBtn).toBeVisible();
  const themeBox = await themeBtn.boundingBox();
  expect(themeBox).not.toBeNull();
  expect(themeBox!.x + themeBox!.width).toBeLessThanOrEqual(1280);

  // Open Chart Settings -> Overlays & Features tab and toggle features ON/OFF
  await page.getByTestId('chart-settings-btn').click();
  const modal = page.getByTestId('chart-settings-modal');
  await expect(modal).toBeVisible();
  await modal.getByRole('tab', { name: 'Overlays & Features' }).click();
  await expect(modal).toContainText('CryptoHFTData Order Flow & Derivatives');
  await expect(modal).toContainText('Risk Auto-Sizing & Renko');

  const derToggle = modal.getByLabel('Funding / Open Interest pane');
  await derToggle.check();
  await expect(derToggle).toBeChecked();
  await derToggle.uncheck();
  await expect(derToggle).not.toBeChecked();

  const newsToggle = modal.getByLabel('Economic News event flags');
  await newsToggle.check();
  await expect(newsToggle).toBeChecked();
  await modal.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(modal).toBeHidden();

  // Right sidebar Data tab displays Offline Cache, Economic News CSV, and Derivatives loader
  await page.locator('.side-tabs').getByRole('button', { name: 'Data' }).click();
  await expect(page.locator('.side-content')).toContainText('Offline Cache (IndexedDB)');
  await expect(page.locator('.side-content')).toContainText('Economic News CSV');
  await expect(page.locator('.side-content')).toContainText('CryptoHFTData Derivatives');

  // 2. Tablet viewport (768x1024)
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(150);
  await expect(page.getByTestId('tv-bottom-bar')).toBeVisible();
  const tabletOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(tabletOverflow).toBeLessThanOrEqual(2);

  // 3. Phone viewport (390x844) — draw bar MUST be horizontal and chart stage visible (>=350px tall)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  const drawBox = await page.locator('.draw-bar').boundingBox();
  expect(drawBox).not.toBeNull();
  expect(drawBox!.height).toBeLessThanOrEqual(56);
  expect(drawBox!.width).toBeGreaterThanOrEqual(350);
  const centerBox = await page.locator('.ws-center').boundingBox();
  expect(centerBox).not.toBeNull();
  expect(centerBox!.height).toBeGreaterThanOrEqual(350);
  expect(centerBox!.y).toBeLessThan(160);

  await expect(page.getByTestId('tv-bottom-bar')).toBeVisible();
  const phoneOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(phoneOverflow).toBeLessThanOrEqual(2);

  // Trading Journal on phone viewport
  await page.getByRole('button', { name: /Journal/i }).first().click();
  await page.waitForTimeout(200);
  const journalOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(journalOverflow).toBeLessThanOrEqual(2);

  expect(errors).toEqual([]);
});
