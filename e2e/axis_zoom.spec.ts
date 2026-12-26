import { expect, test } from '@playwright/test';

test('Price axis vertical drag-zoom (up/down), AUTO reset, and Time axis horizontal drag-zoom (left/right)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await expect(page.locator('.ohlc-legend')).toBeVisible({ timeout: 20_000 });

  const canvas = page.locator('[data-testid="chart-pane-p0"] canvas.chart-canvas');
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box).not.toBeNull();

  // 1. Price axis (right ~30px inside canvas) vertical drag -> enters manual price scale & shows AUTO pill
  const priceAxisX = box!.x + box!.width - 28;
  const priceAxisY = box!.y + box!.height * 0.45;
  await page.mouse.move(priceAxisX, priceAxisY);
  await page.mouse.down();
  await page.mouse.move(priceAxisX, priceAxisY + 110, { steps: 6 }); // drag down = zoom out vertically
  await page.mouse.up();
  await expect(page.getByTestId('price-auto-reset-btn')).toBeVisible();

  // Drag up on price axis = zoom in vertically (still manual)
  await page.mouse.move(priceAxisX, priceAxisY);
  await page.mouse.down();
  await page.mouse.move(priceAxisX, priceAxisY - 80, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByTestId('price-auto-reset-btn')).toBeVisible();

  // Clicking AUTO restores auto-scale cleanly
  await page.getByTestId('price-auto-reset-btn').click();
  await expect(page.getByTestId('price-auto-reset-btn')).toBeHidden();

  // Double-clicking the price axis after zooming also restores auto-scale cleanly
  await page.mouse.move(priceAxisX, priceAxisY);
  await page.mouse.down();
  await page.mouse.move(priceAxisX, priceAxisY + 70, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByTestId('price-auto-reset-btn')).toBeVisible();
  await page.mouse.dblclick(priceAxisX, priceAxisY);
  await expect(page.getByTestId('price-auto-reset-btn')).toBeHidden();

  // 2. Time axis (bottom ~14px inside canvas) horizontal drag left & right
  const timeAxisX = box!.x + box!.width * 0.45;
  const timeAxisY = box!.y + box!.height - 12;
  await page.mouse.move(timeAxisX, timeAxisY);
  await page.mouse.down();
  await page.mouse.move(timeAxisX - 120, timeAxisY, { steps: 6 }); // drag left = zoom out horizontally
  await page.mouse.up();

  await page.mouse.move(timeAxisX, timeAxisY);
  await page.mouse.down();
  await page.mouse.move(timeAxisX + 140, timeAxisY, { steps: 6 }); // drag right = zoom in horizontally
  await page.mouse.up();

  // Double-click time axis resets bar spacing smoothly
  await page.mouse.dblclick(timeAxisX, timeAxisY);

  // 3. Central chart free 2D pan (dragging diagonally up+left unlocks vertical free-pan & shows AUTO pill)
  const centerX = box!.x + box!.width * 0.45;
  const centerY = box!.y + box!.height * 0.48;
  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(centerX - 90, centerY - 85, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId('price-auto-reset-btn')).toBeVisible();

  // 4. Switch pair (XAUUSD -> BTCUSDT -> XAUUSD) while panned off-screen:
  //    MUST auto-reset to Auto scale & display latest candle/price immediately!
  await page.locator('.wl-row', { hasText: 'BTCUSDT' }).click();
  await expect(page.locator('.ohlc-legend')).toContainText('BTCUSDT', { timeout: 15_000 });
  await expect(page.getByTestId('price-auto-reset-btn')).toBeHidden();

  // Switch back to XAUUSD after manually dragging BTCUSDT too
  await page.mouse.move(centerX, centerY);
  await page.mouse.down();
  await page.mouse.move(centerX + 180, centerY + 120, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId('price-auto-reset-btn')).toBeVisible();

  await page.locator('.wl-row', { hasText: 'XAUUSD' }).click();
  await expect(page.locator('.ohlc-legend')).toContainText('XAUUSD', { timeout: 15_000 });
  await expect(page.getByTestId('price-auto-reset-btn')).toBeHidden();

  expect(errors).toEqual([]);
});
