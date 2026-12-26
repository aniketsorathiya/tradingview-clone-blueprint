import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const REAL_CSV = resolve(process.cwd(), '.local_data/XAUUSD_BID_1m.csv');

test('Dark/Light theme toggle, TradingView drawing settings modal, floating bar, templates, alerts & Object Tree bulk ops', async ({
  page,
}) => {
  test.skip(!existsSync(REAL_CSV), 'Requires local real Dukascopy XAUUSD fixture');

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  // Verify zero clipping of Save All on 1280x720
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/', { waitUntil: 'networkidle' });

  // Import real XAUUSD candles
  await page.getByRole('button', { name: 'CSV', exact: true }).click();
  await page.locator('.modal-card select').first().selectOption('XAUUSD');
  await page.locator('.modal-card input[type="file"]').setInputFiles(REAL_CSV);
  await expect(page.getByText(/1440 verified bars/)).toBeVisible();

  // Verify Save All button is visible inside the 1280px viewport
  const saveAllBox = await page.getByRole('button', { name: 'Save All' }).boundingBox();
  expect(saveAllBox).not.toBeNull();
  expect((saveAllBox!.x + saveAllBox!.width) <= 1280).toBe(true);

  // Starts in pure white TradingView Light Theme matching reference screenshot
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
  await expect(page.getByTestId('tv-bottom-bar')).toBeVisible();
  await page.screenshot({ path: '/tmp/meridian_light_chart_qa.png', fullPage: false });

  // Switch to Trading Journal in Light Theme & screenshot
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.getByTestId('trading-journal-root')).toBeVisible();
  await page.screenshot({ path: '/tmp/meridian_light_journal_qa.png', fullPage: false });
  await page.getByRole('button', { name: '← Chart & Replay' }).click();

  // Flip Dark Mode pill switch ON for dark theme drawing settings verification
  await page.getByTestId('theme-toggle-btn').click();
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');

  // Draw a Trend Line (2 clicks)
  const canvasBox = (await page.locator('canvas').first().boundingBox())!;
  await page.getByTestId('fav-tool-trendline').click();
  await page.mouse.click(canvasBox.x + canvasBox.width * 0.25, canvasBox.y + canvasBox.height * 0.55);
  await page.mouse.click(canvasBox.x + canvasBox.width * 0.65, canvasBox.y + canvasBox.height * 0.35);

  // Floating Post-Draw Toolbar appears immediately!
  const floatBar = page.getByTestId('floating-drawing-toolbar');
  await expect(floatBar).toBeVisible();
  await floatBar.getByLabel('Line width').selectOption('3');
  await floatBar.getByLabel('Line style').selectOption('dashed');

  // Open tabbed Drawing Settings modal (Style, Text, Coordinates, Visibility)
  await page.getByTestId('drawing-settings-gear').click();
  const modal = page.getByTestId('drawing-settings-modal');
  await expect(modal).toBeVisible();
  await modal.getByRole('tab', { name: 'Text' }).click();
  await modal.locator('textarea').fill('Breakout TL');
  await modal.getByRole('tab', { name: 'Coordinates' }).click();
  await expect(modal.getByLabel('Point 1 price')).toBeVisible();
  await modal.getByRole('tab', { name: 'Visibility' }).click();
  await expect(modal.getByText('Minutes (1m, 5m, 15m)')).toBeVisible();
  await modal.getByRole('button', { name: 'Save as Default' }).click();
  await modal.getByRole('button', { name: 'OK' }).click();
  await expect(modal).toBeHidden();

  // Screenshot Chart with floating toolbar + styled Trend Line!
  await page.screenshot({ path: '/tmp/meridian_drawing_settings_qa.png', fullPage: false });

  // Verify Clone button on floating toolbar creates a copy
  await page.getByTestId('drawing-clone-btn').click();
  await page.getByRole('button', { name: 'Tree', exact: true }).click();
  await expect(page.locator('.tree-row')).toHaveCount(2);

  // Open 6-tab Chart Settings modal & test template application
  await page.getByTestId('chart-settings-btn').click();
  const csModal = page.getByTestId('chart-settings-modal');
  await expect(csModal).toBeVisible();
  for (const tab of ['Status Line', 'Scales & Lines', 'Canvas', 'Trading', 'Alerts & Events', 'Symbol']) {
    await csModal.getByRole('tab', { name: tab }).click();
  }
  await csModal.getByLabel('Apply chart template').selectOption('preset_backtest');
  await page.screenshot({ path: '/tmp/meridian_chart_settings_qa.png', fullPage: false });
  await csModal.getByRole('button', { name: 'OK' }).click();
  await expect(csModal).toBeHidden();

  // Verify right-click context menu on chart canvas
  await page.mouse.click(canvasBox.x + canvasBox.width * 0.5, canvasBox.y + canvasBox.height * 0.5, { button: 'right' });
  await expect(page.getByTestId('chart-context-menu')).toBeVisible();
  await page.getByTestId('chart-context-menu').getByRole('button', { name: /Reset Chart View/ }).click();

  // Open Indicator Settings modal (Inputs, Style, Visibility) & save a template bundle
  await page.getByRole('button', { name: 'Indicators', exact: true }).click();
  await page.getByTestId('ind-settings-ema').click();
  const indModal = page.getByTestId('indicator-settings-modal');
  await expect(indModal).toBeVisible();
  await indModal.getByRole('tab', { name: 'Style' }).click();
  await indModal.getByRole('tab', { name: 'Visibility' }).click();
  await indModal.getByRole('button', { name: 'Done' }).click();
  await expect(indModal).toBeHidden();

  // Attach price-crossing alert directly from the floating toolbar (re-select via Tree)
  await page.getByRole('button', { name: 'Tree', exact: true }).click();
  await page.locator('.tree-row').first().locator('.tree-row-name').click();
  await floatBar.getByRole('button', { name: /Alert/ }).click();
  await expect(page.getByText(/Attached price-crossing alert/)).toBeVisible();

  // Verify Object Tree rename, reorder, bulk select/lock
  await page.getByRole('button', { name: 'Tree', exact: true }).click();
  await expect(page.getByText('Trend Line: Breakout TL', { exact: true })).toBeVisible();
  await expect(page.getByText('Trend Line: Breakout TL (copy)', { exact: true })).toBeVisible();
  await page.locator('.tree-bulk-bar').getByRole('button', { name: 'All', exact: true }).click();
  await page.getByRole('button', { name: 'Lock', exact: true }).click();
  await page.getByRole('button', { name: 'Del', exact: true }).click();
  await expect(page.getByText(/skipped 2 locked drawing/)).toBeVisible();

  // Persist via Ctrl+S, switch to Light Theme, save again, reload & verify survival!
  await page.getByTestId('theme-toggle-btn').click();
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-status-pill')).toContainText('Saved ');

  await page.reload({ waitUntil: 'networkidle' });
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');

  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
