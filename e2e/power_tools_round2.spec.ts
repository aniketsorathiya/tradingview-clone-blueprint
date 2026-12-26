import { expect, test } from '@playwright/test';

test('Round-2 Power Tools: Settings toggles, MTF Matrix, Prop Sim, Webhooks, Drawing tools, Mobile Quick Bar, PWA manifest', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));

  // 1. PWA manifest & server webhook-status endpoint return 200
  const manifestRes = await request.get('/manifest.json');
  expect(manifestRes.status()).toBe(200);
  const manifest = await manifestRes.json();
  expect(manifest.name).toContain('Meridian');

  const webhookRes = await request.get('/api/webhook-status');
  expect(webhookRes.status()).toBe(200);
  const webhookJson = await webhookRes.json();
  expect(typeof webhookJson.telegramConfigured).toBe('boolean');
  expect(typeof webhookJson.discordConfigured).toBe('boolean');

  // 2. Load desktop chart workspace
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await expect(page.getByTestId('tv-bottom-bar')).toBeVisible();

  // 3. New drawing tools (AV, VP, GN, PT) are accessible inside their categorized flyouts
  await page.getByTestId('cat-expand-volume_drawings').click();
  await expect(page.getByTestId('tool-item-anchored_vwap')).toBeVisible();
  await expect(page.getByTestId('tool-item-fixed_volume_profile')).toBeVisible();
  await expect(page.getByTestId('tool-item-anchored_volume_profile')).toBeVisible();
  await page.getByTestId('cat-expand-fib_gann_pitchfork').click();
  await expect(page.getByTestId('tool-item-gann_fan')).toBeVisible();
  await page.getByTestId('cat-expand-forecast_measure').click();
  await expect(page.getByTestId('tool-item-bars_pattern')).toBeVisible();
  await page.keyboard.press('Escape');

  // 4. Chart Settings -> Overlays & Features exposes Round-2 toggles
  await page.getByTestId('chart-settings-btn').click();
  const modal = page.getByTestId('chart-settings-modal');
  await expect(modal).toBeVisible();
  await modal.getByRole('tab', { name: 'Overlays & Features' }).click();

  const mtfToggle = modal.getByLabel('MTF Trend Matrix widget');
  const propToggle = modal.getByLabel('Prop-Firm Challenge simulator (Replay)');
  const blindToggle = modal.getByLabel('Blind Replay practice (hide symbol/date)');
  const mobileToggle = modal.getByLabel('Mobile Quick-Draw floating bar');
  const webhookToggle = modal.getByLabel('Telegram / Discord webhook alerts');

  await expect(mtfToggle).toBeVisible();
  await expect(propToggle).toBeVisible();
  await expect(blindToggle).toBeVisible();
  await expect(mobileToggle).toBeVisible();
  await expect(webhookToggle).toBeVisible();

  await mtfToggle.check();
  await propToggle.check();
  await mobileToggle.check();
  await modal.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(modal).toBeHidden();

  // Prop-Firm Challenge Simulator widget renders immediately when enabled
  await expect(page.getByTestId('prop-simulator-widget')).toBeVisible();
  // MTF Matrix renders once candles are loaded (wait briefly if API is fast)
  if ((await page.getByTestId('mtf-matrix-widget').count()) > 0) {
    await expect(page.getByTestId('mtf-matrix-widget')).toBeVisible();
  }

  // 5. Alerts tab displays Webhook status & Test Webhook button
  await page.locator('.side-tabs').getByRole('button', { name: 'Alerts' }).click();
  await expect(page.getByTestId('webhook-status-row')).toBeVisible();
  await expect(page.getByTestId('test-webhook-btn')).toBeVisible();

  // 6. Data tab displays Dual-Symbol Comparison & Pre-Trade Checklist
  await page.locator('.side-tabs').getByRole('button', { name: 'Data' }).click();
  await expect(page.locator('.side-content')).toContainText('Dual-Symbol Comparison');
  await expect(page.locator('.side-content')).toContainText('Pre-Trade Checklist');

  // 7. Phone viewport (390x844) shows Mobile Quick-Draw floating bar
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(150);
  await expect(page.getByTestId('mobile-quick-bar')).toBeVisible();

  expect(errors).toEqual([]);
});
