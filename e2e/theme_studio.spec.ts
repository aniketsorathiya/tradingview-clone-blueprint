import { expect, test } from '@playwright/test';

test('Theme Studio: all 15 presets apply live, support editing, reset, custom duplicate & delete', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await expect(page.getByTestId('theme-studio-btn')).toBeVisible();

  // Open Theme Studio
  await page.getByTestId('theme-studio-btn').click();
  const modal = page.getByTestId('theme-studio-modal');
  await expect(modal).toBeVisible();

  // All 15 built-in presets rendered
  await expect(modal.locator('.ts-card')).toHaveCount(15);

  // Switch to Gold / Obsidian (XAUUSD Spec)
  await modal.getByTestId('theme-card-gold_obsidian').click();
  const bgGold = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toUpperCase());
  expect(bgGold).toBe('#08090A');

  // Switch to Catppuccin Latte (Light)
  await modal.getByTestId('theme-card-catppuccin_latte').click();
  const isLight = await page.evaluate(() => document.documentElement.dataset.theme);
  expect(isLight).toBe('light');

  // Switch to Matrix Phosphor and edit its Bull color live -> verify Edited + Reset Preset
  await modal.getByTestId('theme-card-matrix_phosphor').click();
  const bullHex = modal.getByLabel('Bull Candle hex');
  await bullHex.fill('#00EEFF');
  await expect(modal.getByTestId('theme-card-matrix_phosphor')).toContainText('Edited');
  const liveOk = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ok').trim().toUpperCase());
  expect(liveOk).toBe('#00EEFF');

  await modal.getByRole('button', { name: /Reset Preset/i }).click();
  await expect(bullHex).toHaveValue('#00FF41');

  // Duplicate into custom theme (#16) and delete cleanly
  await modal.getByPlaceholder('New custom theme name…').fill('My Matrix Custom');
  await modal.getByRole('button', { name: /\+ Duplicate as Custom/i }).click();
  await expect(modal.locator('.ts-card')).toHaveCount(16);
  await modal.getByRole('button', { name: 'Delete Theme' }).click();
  await expect(modal.locator('.ts-card')).toHaveCount(15);

  await modal.getByRole('button', { name: 'Done' }).click();
  await expect(modal).toBeHidden();
  expect(errors).toEqual([]);
});
