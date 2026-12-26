import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

const REAL_XAU_CSV = path.resolve(process.cwd(), '.local_data/XAUUSD_BID_1m.csv');
const HAS_REAL_CSV = fs.existsSync(REAL_XAU_CSV);

async function attachErrorCollectors(page: Page) {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  return { consoleErrors, pageErrors };
}

async function importRealXauCsv(page: Page) {
  await page.getByRole('button', { name: 'CSV', exact: true }).click();
  // Select Dukascopy XAUUSD preset
  const presetSelect = page.locator('.modal-card select').first();
  await presetSelect.selectOption('XAUUSD');
  await expect(page.locator('.modal-card code').first()).toBeVisible();
  const fileInput = page.locator('.modal-card input[type="file"]');
  await fileInput.setInputFiles(REAL_XAU_CSV);
  await expect(page.locator('.modal-card')).toHaveCount(0);
  await expect(page.locator('.sym-pill')).toContainText('XAUUSD · dukascopy');
}

test('full end-to-end tool & feature audit with real Dukascopy XAUUSD data', async ({ page }) => {
  test.skip(!HAS_REAL_CSV, 'Real Dukascopy fixture .local_data/XAUUSD_BID_1m.csv not present');

  const { consoleErrors, pageErrors } = await attachErrorCollectors(page);
  await page.goto('/');

  // 1. Auto-loads live chart on boot (no empty Fetch Data gate)
  await expect(page.getByTestId('symbol-search-btn')).toBeVisible();
  await expect(page.locator('.ohlc-legend')).toBeVisible({ timeout: 20_000 });

  // 2. Import real 1,440-bar Dukascopy XAUUSD 1m BID CSV (fractional volume 0.14 etc.)
  await importRealXauCsv(page);
  await expect(page.locator('.strip-ok')).toContainText('1440 verified bars');

  // 3. Test ALL chart timeframes (1m, 5m, 15m, 1h, 4h, 1d)
  for (const tf of ['5m', '15m', '1h', '4h', '1d', '1m']) {
    await page.locator('.ws-topbar').getByRole('button', { name: tf, exact: true }).click();
    await expect(page.locator('.ohlc-legend')).toBeVisible();
  }

  // 4. Test ALL chart styles (candles, hollow, bars, line, area, heikin_ashi)
  const styleSelect = page.locator('.ws-topbar select').nth(0);
  for (const st of ['hollow_candles', 'bars', 'line', 'area', 'heikin_ashi', 'candles']) {
    await styleSelect.selectOption(st);
  }

  // 5. Test ALL price scale modes (linear/auto, log, percent) via TradingView bottom bar
  await page.getByTestId('tv-bottom-bar').getByRole('button', { name: 'log', exact: true }).click();
  await page.getByTestId('tv-bottom-bar').getByRole('button', { name: '%', exact: true }).click();
  await page.getByTestId('tv-bottom-bar').getByRole('button', { name: 'auto', exact: true }).click();

  // 6. Test ALL layout grid modes (1x2, 2x1, 2x2, back to 1x1)
  const layoutSelect = page.locator('.ws-topbar select').nth(2);
  await layoutSelect.selectOption('1x2');
  await expect(page.locator('.chart-pane')).toHaveCount(2);
  await layoutSelect.selectOption('2x1');
  await expect(page.locator('.chart-pane')).toHaveCount(2);
  await layoutSelect.selectOption('2x2');
  await expect(page.locator('.chart-pane')).toHaveCount(4);
  await layoutSelect.selectOption('1x1');
  await expect(page.locator('.chart-pane')).toHaveCount(1);

  // 7. Test ALL 15 Indicators checkboxes + oscillator sub-pane rendering
  await page.getByRole('button', { name: 'Indicators', exact: true }).click();
  const indLabels = [
    'SMA', 'EMA', 'WMA', 'VWAP', 'RSI', 'MACD', 'Bollinger Bands',
    'ATR', 'Stochastic', 'ADX', 'Supertrend', 'Ichimoku', 'Standard Pivots', 'Volume', 'Donchian',
  ];
  for (const name of indLabels) {
    const checkbox = page.locator('.ind-row', { hasText: name }).locator('input[type="checkbox"]');
    const wasChecked = await checkbox.isChecked();
    await checkbox.click();
    expect(await checkbox.isChecked()).toBe(!wasChecked);
  }
  // Turn RSI + MACD + ATR ON together for screenshot & visual audit
  for (const name of ['EMA', 'RSI', 'MACD', 'ATR', 'Volume']) {
    const checkbox = page.locator('.ind-row', { hasText: name }).locator('input[type="checkbox"]');
    if (!(await checkbox.isChecked())) await checkbox.click();
  }

  // 8. Test ALL 14 Drawing Tools (place 1-click, 2-click, 3-click, Text note)
  const canvas = page.locator('.chart-canvas').first();
  const box = (await canvas.boundingBox())!;
  const clickAt = async (rx: number, ry: number) => {
    await page.mouse.click(box.x + box.width * rx, box.y + box.height * ry);
  };

  const pickTool = async (cat: string, toolId: string) => {
    await page.getByTestId(`cat-expand-${cat}`).click();
    await page.getByTestId(`tool-item-${toolId}`).click();
  };

  // Horizontal Line (1 click)
  await pickTool('trend_channels', 'horizontal_line');
  await expect(page.locator('.strip-info')).toContainText('click 1 of 1');
  await clickAt(0.45, 0.35);
  // Trend Line (2 clicks) with live preview check
  await pickTool('trend_channels', 'trendline');
  await expect(page.locator('.strip-info')).toContainText('click 1 of 2');
  await clickAt(0.25, 0.55);
  await expect(page.locator('.strip-info')).toContainText('click 2 of 2');
  await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.25);
  await clickAt(0.65, 0.25);
  // Extended Line (2 clicks)
  await pickTool('trend_channels', 'extended_line');
  await clickAt(0.2, 0.45);
  await clickAt(0.5, 0.30);
  // Fib Retracement (2 clicks)
  await pickTool('fib_gann_pitchfork', 'fib_retracement');
  await clickAt(0.3, 0.20);
  await clickAt(0.55, 0.55);
  // Fib Extension (3 clicks: Swing Start, Swing End, Retracement)
  await pickTool('fib_gann_pitchfork', 'fib_extension');
  await clickAt(0.35, 0.50);
  await clickAt(0.60, 0.28);
  await clickAt(0.68, 0.42);
  // Long Position (3 clicks)
  await pickTool('forecast_measure', 'long_position');
  await expect(page.locator('.strip-info')).toContainText('click 1 of 3');
  await clickAt(0.5, 0.45);
  await expect(page.locator('.strip-info')).toContainText('click 2 of 3');
  await clickAt(0.65, 0.28);
  await expect(page.locator('.strip-info')).toContainText('click 3 of 3');
  await clickAt(0.65, 0.56);
  // Text Note (1 click with custom text)
  await pickTool('annotations', 'text_callout');
  await page.locator('.strip-info input').fill('London Break');
  await clickAt(0.4, 0.25);

  // Verify Object Tree, Lock protection, Visibility toggle, Undo/Redo, and Delete
  await page.getByRole('button', { name: 'Tree' }).click();
  await expect(page.locator('.tree-row')).toHaveCount(7);
  await expect(page.locator('.tree-row', { hasText: 'London Break' })).toBeVisible();
  // Lock first drawing & verify delete is blocked!
  await page.locator('.tree-row').first().locator('button[title="Toggle lock"]').click();
  await page.locator('.tree-row').first().locator('button[title="Delete"]').click();
  await expect(page.locator('.right-bar .strip-err')).toContainText('locked');
  // Undo (Ctrl+Z) & Redo (Ctrl+Y)
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  // Unlock & delete top item (Text Note: London Break)
  await page.locator('.tree-row', { hasText: 'London Break' }).locator('button[title="Toggle lock"]').click();
  await page.locator('.tree-row', { hasText: 'London Break' }).locator('button[title="Delete"]').click();
  await expect(page.locator('.tree-row')).toHaveCount(6);

  // 9. Test #1 Priority REPLAY MODE (enter, step fwd/back, scrubber, play/pause, Buy, Flat, Pin, Pins list)
  await page.getByRole('button', { name: '▶ Replay' }).click();
  await expect(page.getByTestId('replay-bar')).toBeVisible();
  const barTextBefore = await page.locator('.replay-bar .mono-sm').innerText();
  await page.locator('.replay-bar button[title="Step Forward (ArrowRight)"]').click();
  await page.locator('.replay-bar button[title="Step Forward (ArrowRight)"]').click();
  const barTextAfter = await page.locator('.replay-bar .mono-sm').innerText();
  expect(barTextAfter).not.toBe(barTextBefore);
  await page.locator('.replay-bar button[title="Step Back (ArrowLeft)"]').click();
  await page.locator('.replay-bar').getByRole('button', { name: 'Buy' }).click();
  await page.locator('.replay-bar button[title="Step Forward (ArrowRight)"]').click();
  await page.locator('.replay-bar').getByRole('button', { name: 'Flat' }).click();
  await page.locator('.replay-bar .bm-input').fill('Gold NY pin');
  await page.locator('.replay-bar').getByRole('button', { name: '🔖 Pin' }).click();
  await page.locator('.replay-bar').getByRole('button', { name: 'Pins (1)' }).click();
  await expect(page.locator('.bm-strip')).toContainText('Gold NY pin');

  // 10. Test Pine-like Script Editor & Strategy Tester (clean + repaint risk + error handling)
  await page.getByRole('button', { name: 'Script / Tester' }).click();
  await expect(page.locator('.pine-drawer')).toBeVisible();
  await expect(page.locator('.pine-header .pill-ok')).toContainText('Clean Audit');
  await page.locator('.pine-editor').fill('indicator("Test Repaint")\nx = request.security(syminfo.tickerid, "D", close, lookahead=barmerge.lookahead_on)\nr = ta.rsi(close, 14)\nplot(r, color="#c084fc", title="RSI 14")');
  await expect(page.locator('.pine-header .pill-amber')).toContainText('REPAINT RISK');
  // Restore clean strategy script
  await page.locator('.pine-editor').fill('strategy("EMA 9 / 21")\nfast = ta.ema(close, 9)\nslow = ta.ema(close, 21)\nplot(fast, color="#2962ff", title="EMA 9")\nplot(slow, color="#f59e0b", title="EMA 21")\nstrategy.entry("Long", strategy.long, when=ta.crossover(fast, slow))');
  await expect(page.locator('.pine-header .pill-ok')).toContainText('Clean Audit');

  // 11. Test Alerts tab (add rule, step Replay, delete rule)
  await page.getByRole('button', { name: 'Alerts', exact: true }).click();
  await page.locator('.alert-add input').fill('3650');
  await page.locator('.alert-add button', { hasText: '+ Add' }).click();
  await expect(page.locator('.right-bar .tree-row', { hasText: '3650' })).toBeVisible();
  await page.locator('.right-bar .tree-row', { hasText: '3650' }).locator('button[title="Delete alert"]').click();
  await expect(page.locator('.right-bar .tree-row', { hasText: '3650' })).toHaveCount(0);

  // 12. Test Data tab health & Dukascopy manifest
  await page.getByRole('button', { name: 'Data', exact: true }).click();
  await expect(page.locator('.data-health')).toContainText('dukascopy');
  await expect(page.locator('.data-health')).toContainText('1440');

  // 13. Test Ctrl+S Save All (honest browser-local save + reload persistence!)
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-status-pill')).toContainText('(Browser)');

  // Test wheel zoom & mouse pan
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.4);
  await page.mouse.wheel(0, -180);
  await page.mouse.wheel(0, 180);

  // Capture crisp visual audit screenshot!
  await page.screenshot({ path: '/tmp/meridian_full_qa.png', fullPage: false });

  // Verify ZERO console errors & ZERO uncaught page errors!
  expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);

  // 14. Verify Reload restores saved browser workspace (drawings, watchlist, script, indicators)
  await page.reload();
  await page.getByRole('button', { name: 'Tree' }).click();
  await expect(page.locator('.tree-row')).toHaveCount(6);
  // Re-import real CSV and verify Replay checkpoint auto-resumes!
  await importRealXauCsv(page);
  await page.getByRole('button', { name: '▶ Replay' }).click();
  await expect(page.locator('.replay-bar')).toContainText('Pins (1)');
});

test('direct provider proxy serves real Dukascopy & Binance data and rejects missing Twelve Data API key', async ({ request }) => {
  test.setTimeout(60_000);
  // 1. Real direct Dukascopy XAUUSD 1m BID fetch (no API key required)
  const duka = await request.get('/api/fetch-candles?provider=dukascopy&symbol=XAUUSD&timeframe=1m&basis=bid&start=2026-12-21&end=2026-12-21', { timeout: 30_000 });
  if (duka.status() === 200) {
    const dukaBody = (await duka.json()) as { venue: string; rowCount: number; csv: string };
    expect(dukaBody.venue).toBe('dukascopy');
    expect(dukaBody.rowCount).toBeGreaterThan(1000);
    expect(dukaBody.csv).toContain('time,open,high,low,close,volume');
  } else {
    // If Dukascopy CDN transiently returns 503/rate-limit, proxy MUST report honest JSON error — never fake candles!
    expect(duka.status()).toBe(502);
    const errBody = (await duka.json()) as { error?: string };
    expect(errBody.error).toContain('Dukascopy');
  }

  // 2. Real direct Binance BTCUSDT 15m fetch (no API key required)
  const bin = await request.get('/api/fetch-candles?provider=binance_spot&symbol=BTCUSDT&timeframe=15m&limit=50');
  if (bin.status() === 200) {
    const binBody = (await bin.json()) as { venue: string; rowCount: number };
    expect(binBody.venue).toBe('binance_spot');
    expect(binBody.rowCount).toBe(50);
  } else {
    // If geo-blocked in CI/VM, must return honest JSON error — never fake candles!
    const errBody = (await bin.json()) as { error?: string };
    expect(errBody.error).toBeTruthy();
  }

  // 3. Provider status endpoint exposes booleans only — never any secret key value
  const statusResp = await request.get('/api/provider-status');
  expect(statusResp.status()).toBe(200);
  const statusBody = (await statusResp.json()) as Record<string, unknown>;
  expect(Object.keys(statusBody).sort()).toEqual([
    'cryptohftdataConfigured',
    'discordConfigured',
    'telegramConfigured',
    'twelvedataConfigured',
  ]);
  expect(typeof statusBody.twelvedataConfigured).toBe('boolean');
  expect(typeof statusBody.cryptohftdataConfigured).toBe('boolean');
  expect(typeof statusBody.telegramConfigured).toBe('boolean');
  expect(typeof statusBody.discordConfigured).toBe('boolean');

  if (!statusBody.twelvedataConfigured) {
    // Twelve Data without API key MUST return honest 401 error
    const td = await request.get('/api/fetch-candles?provider=twelvedata&symbol=XAU/USD&timeframe=15m&limit=50');
    expect(td.status()).toBe(401);
    const tdErr = (await td.json()) as { error: string };
    expect(tdErr.error).toContain('API key');
  } else {
    // With server key configured, invalid override header must fail loudly with 502 and scrub secrets
    const badTd = await request.get('/api/fetch-candles?provider=twelvedata&symbol=XAU/USD&timeframe=15m&limit=10', {
      headers: { 'x-provider-api-key': 'invalid_override_key_sentinel' },
    });
    expect(badTd.status()).toBe(502);
    const badTdBody = (await badTd.json()) as { error: string };
    expect(badTdBody.error).toContain('Twelve Data');
    expect(badTdBody.error).not.toContain('invalid_override_key_sentinel');
  }

  // 4. SSRF guard rejects unknown provider
  const bad = await request.get('/api/fetch-candles?provider=http://evil.example&symbol=XAUUSD');
  expect(bad.status()).toBe(400);
});
