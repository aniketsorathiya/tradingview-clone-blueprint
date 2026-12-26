import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';

const SAMPLE_CSV = resolve(process.cwd(), 'tests/fixtures/sample_journal_trades.csv');
const BENCH_CSV = resolve(process.cwd(), 'tests/fixtures/sample_benchmark_trades.csv');

test('Dark-Mode Trading Journal: CSV validation, import, calendar drill-down, views, benchmark drift, Ctrl+S persistence', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/', { waitUntil: 'networkidle' });

  // Switch from Chart & Replay into Trading Journal
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.getByTestId('trading-journal-root')).toBeVisible();
  await expect(page.getByTestId('journal-empty-state')).toBeVisible();

  // 1. Verify malformed CSV error handling
  await page.getByRole('button', { name: 'Import CSV(s)' }).click();
  await expect(page.getByTestId('journal-import-modal')).toBeVisible();
  await page.getByTestId('journal-csv-input').setInputFiles({
    name: 'broken.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('only_one_header\nnot_valid\n', 'utf8'),
  });
  await page.getByRole('button', { name: 'Validate & Import' }).click();
  await expect(page.getByTestId('journal-csv-errors')).toContainText('Malformed CSV');

  // 2. Import valid multi-source executed journal fixture
  await page.getByTestId('journal-csv-input').setInputFiles(SAMPLE_CSV);
  await page.getByRole('button', { name: 'Validate & Import' }).click();
  await expect(page.getByTestId('journal-import-modal')).toBeHidden();
  await expect(page.getByTestId('journal-calendar-grid')).toBeVisible();
  await expect(page.getByTestId('cal-cell-2026-12-10')).toContainText('RULE');
  await expect(page.getByTestId('rule-compliance-pill')).toContainText('Rule Violation');

  // Capture main overview screenshot for visual QA
  await page.screenshot({ path: '/tmp/meridian_journal_qa.png', fullPage: false });

  // 3. Open drill-down drawer on 2026-12-10 and save post-session note
  await page.getByTestId('cal-cell-2026-12-10').click();
  await expect(page.getByTestId('journal-period-drawer')).toBeVisible();
  await page.getByLabel('Post-session notes').fill('Overtraded London into NY; violated daily loss cap.');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByTestId('journal-period-drawer')).toBeHidden();

  // 4. Toggle Daily / Monthly, PnL chart, Matrix
  await page.getByRole('button', { name: 'Monthly', exact: true }).click();
  await expect(page.getByTestId('cal-cell-2026-12')).toBeVisible();
  await page.getByRole('button', { name: 'Daily', exact: true }).click();

  await page.getByRole('button', { name: 'PnL chart', exact: true }).click();
  await expect(page.getByText('Cumulative Net Equity & Underwater Drawdown')).toBeVisible();
  await page.getByRole('button', { name: 'Matrix', exact: true }).click();
  await expect(page.getByTestId('journal-matrix-table')).toBeVisible();

  // 5. Visit all 6 section tabs cleanly
  for (const tab of ['Positions', 'Activity', 'Setups', 'Analytics', 'Accounts', 'Overview']) {
    await page.getByRole('button', { name: tab, exact: true }).click();
  }

  // 6. Import Benchmark CSV and verify Executed vs. Benchmark drift strip
  await page.getByRole('button', { name: 'Import CSV(s)' }).click();
  await page.getByTestId('journal-import-modal').locator('select').first().selectOption('benchmark');
  await page.getByTestId('journal-csv-input').setInputFiles(BENCH_CSV);
  await page.getByRole('button', { name: 'Validate & Import' }).click();
  await expect(page.getByText('Matched Trades')).toBeVisible();
  await expect(page.getByText('Total Drift / Avg')).toBeVisible();

  // 7. Return to Executed & persist via Ctrl+S, then reload and verify survival
  await page.getByRole('button', { name: /Executed \(24\)/ }).click();
  await page.keyboard.press('Control+s');
  await expect(page.getByText(/Saved /)).toBeVisible();

  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.getByTestId('cal-cell-2026-12-10')).toBeVisible();
  await page.getByTestId('cal-cell-2026-12-10').click();
  await expect(page.getByLabel('Post-session notes')).toHaveValue('Overtraded London into NY; violated daily loss cap.');

  // Assert zero horizontal overflow & zero errors
  const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(hasOverflow).toBe(false);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
