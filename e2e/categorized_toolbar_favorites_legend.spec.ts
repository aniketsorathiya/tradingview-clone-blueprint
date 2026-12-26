import { expect, test } from '@playwright/test';

test('Categorized Left Drawing Toolbar, Floating Favorites Bar (star/drag/toggle/persist), Top Bar Stars & Indicator Legend Controls', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  await page.setViewportSize({ width: 1280, height: 760 });
  await page.goto('/');
  await expect(page.getByTestId('categorized-draw-bar')).toBeVisible();

  // 1. All 8 TradingView-style category slots render
  for (const cat of [
    'cursors',
    'trend_channels',
    'fib_gann_pitchfork',
    'patterns_cycles',
    'forecast_measure',
    'volume_drawings',
    'shapes',
    'annotations',
  ]) {
    await expect(page.getByTestId(`cat-btn-${cat}`)).toBeVisible();
  }

  // Expand Patterns & Cycles category, star XABCD Pattern, verify it appears in Floating Favorites Bar
  await page.getByTestId('cat-expand-patterns_cycles').click();
  await expect(page.getByTestId('cat-flyout-patterns_cycles')).toBeVisible();
  await expect(page.getByTestId('tool-item-xabcd_pattern')).toBeVisible();
  await expect(page.getByTestId('tool-item-elliott_impulse')).toBeVisible();
  await page.getByTestId('star-tool-xabcd_pattern').click();
  await expect(page.getByTestId('fav-tool-xabcd_pattern')).toBeVisible();

  // Expand Volume-Based Drawings and verify all 3 tools
  await page.getByTestId('cat-expand-volume_drawings').click();
  await expect(page.getByTestId('tool-item-anchored_vwap')).toBeVisible();
  await expect(page.getByTestId('tool-item-fixed_volume_profile')).toBeVisible();
  await expect(page.getByTestId('tool-item-anchored_volume_profile')).toBeVisible();
  await page.keyboard.press('Escape');

  // 2. Utilities: Magnet Options & Hide Menu
  await page.getByTestId('util-stay-drawing').click();
  await page.getByTestId('util-hide-btn').click();
  await expect(page.getByTestId('hide-options-menu')).toBeVisible();
  await page.keyboard.press('Escape');

  // 3. Floating Favorites Bar drag via grip handle + bottom-left toggle + reload persistence
  const favBar = page.getByTestId('floating-favorites-bar');
  await expect(favBar).toBeVisible();
  const grip = page.getByTestId('fav-bar-grip');
  const gb = await grip.boundingBox();
  expect(gb).not.toBeNull();
  await page.mouse.move(gb!.x + gb!.width / 2, gb!.y + gb!.height / 2);
  await page.mouse.down();
  await page.mouse.move(gb!.x - 80, gb!.y + 180, { steps: 4 });
  await page.mouse.up();
  const movedBox = await favBar.boundingBox();
  expect(movedBox!.y).toBeGreaterThan(gb!.y + 120);

  // Toggle hide & show with bottom-left star button (pinned tool must remain!)
  await page.getByTestId('fav-bar-toggle-btn').click();
  await expect(favBar).toBeHidden();
  await page.getByTestId('fav-bar-toggle-btn').click();
  await expect(favBar).toBeVisible();
  await expect(page.getByTestId('fav-tool-xabcd_pattern')).toBeVisible();

  // Reload persists pinned tool & position
  await page.reload();
  await expect(page.getByTestId('fav-tool-xabcd_pattern')).toBeVisible();

  // 4. Timeframe & Chart Style Star menus + Indicator Star pinning
  await page.getByTestId('tf-fav-menu-btn').click();
  await expect(page.getByTestId('tf-fav-menu')).toBeVisible();
  await page.getByTestId('star-tf-1m').click();
  await page.getByTestId('tf-fav-menu-btn').click();

  await page.getByTestId('style-fav-menu-btn').click();
  await expect(page.getByTestId('style-fav-menu')).toBeVisible();
  await page.getByTestId('star-style-heikin_ashi').click();
  await page.getByTestId('style-fav-menu-btn').click();

  await page.locator('.side-tabs').getByRole('button', { name: 'Indicators' }).click();
  await page.getByTestId('star-ind-sma').click();
  await expect(page.locator('.ind-list')).toContainText('★ Favorites');

  // 5. Indicator Legend Bar & inline action controls (wait if candles auto-load)
  const legendWrap = page.getByTestId('indicator-legend-wrap');
  await expect(legendWrap).toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId('ind-eye-EMA')).toBeVisible();
  await expect(page.getByTestId('ind-gear-EMA')).toBeVisible();
  await expect(page.getByTestId('ind-code-EMA')).toBeVisible();
  await expect(page.getByTestId('ind-trash-EMA')).toBeVisible();
  await expect(page.getByTestId('ind-more-EMA')).toBeVisible();

  // Toggle Eye (hide without removing)
  await page.getByTestId('ind-eye-EMA').click();
  await expect(page.getByTestId('ind-legend-EMA')).toContainText('HIDDEN');
  await page.getByTestId('ind-eye-EMA').click();
  await expect(page.getByTestId('ind-legend-EMA')).not.toContainText('HIDDEN');

  // Open More actions menu (Visual Order, Clone, Alert, Export CSV)
  await page.getByTestId('ind-more-EMA').click();
  const moreMenu = page.getByTestId('ind-more-menu-EMA');
  await expect(moreMenu).toBeVisible();
  await expect(moreMenu).toContainText('Visual Order: Bring to Front');
  await expect(moreMenu).toContainText('Clone / Duplicate');
  await expect(moreMenu).toContainText('Add Alert on Indicator');
  await expect(moreMenu).toContainText('Export Data (CSV)');
  await moreMenu.getByRole('button', { name: 'Clone / Duplicate' }).click();

  // Collapse & expand legend strip
  await page.getByTestId('ind-legend-collapse-btn').click();
  await expect(page.getByTestId('ind-legend-EMA')).toBeHidden();
  await page.getByTestId('ind-legend-collapse-btn').click();
  await expect(page.getByTestId('ind-legend-EMA')).toBeVisible();

  // Remove EMA via Trash icon
  await page.getByTestId('ind-trash-EMA').click();
  await expect(page.getByTestId('ind-legend-EMA')).toHaveCount(0);

  // Clean phone viewport check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  const drawBox = await page.getByTestId('categorized-draw-bar').boundingBox();
  expect(drawBox).not.toBeNull();
  expect(drawBox!.height).toBeLessThanOrEqual(56);

  expect(errors).toEqual([]);
});
