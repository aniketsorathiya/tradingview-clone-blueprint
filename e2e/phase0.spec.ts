import { expect, test } from '@playwright/test';

test('Meridian Chart workstation auto-loads live candlesticks directly via server API key (no Fetch Data modal)', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('symbol-search-btn')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Fetch Data', exact: true })).toHaveCount(0);
  // Real candles auto-load directly from TWELVEDATA_API_KEY (or Binance fallback when unconfigured)
  await expect(page.locator('.ohlc-legend')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'CSV', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save All' })).toBeVisible();
  await expect(page.getByTestId('save-status-pill')).toContainText('Ctrl+S');
});
