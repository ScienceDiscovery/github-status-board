const { test, expect } = require('../.e2e/node_modules/@playwright/test');
const { resolve } = require('node:path');

for (const width of [1440, 900, 390]) {
  test(`local release preview shows four named Biomni metrics at ${width}px`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewportSize({ width, height: 1000 });
    // Exercise the same generated site that the user serves locally, without
    // injecting summary tables into snapshot.json in the browser.
    await page.goto('/github-status-board/#tests');
    await page.locator('#tab-tests [data-line="release"]').click();
    const section = page.locator('#tab-tests .biomni-score-summary');
    await expect(section.getByRole('heading')).toHaveText('case execution');
    await expect(section.getByRole('link', { name: 'run #1003 / attempt 1', exact: true })).toHaveAttribute('href',
      'https://github.com/ScienceDiscovery/sciencediscovery/actions/runs/1003');
    await expect(section.getByRole('link', { name: 'release-summary', exact: true })).toHaveAttribute('href',
      'https://github.com/ScienceDiscovery/sciencediscovery/actions/runs/1003/artifacts/1003');
    await expect(section.locator('.summary-source')).toContainText('releases/v0.3.0.beta');
    await expect(section.locator('.biomni-score-case')).toHaveCount(45);
    await expect(section).not.toContainText('DRB-58');
    await expect(section).not.toContainText('Rubric');
    await expect(section.locator('details[open]')).toHaveCount(0);
    const entry = section.locator('.biomni-score-case').first();
    await entry.locator('summary').click();
    await expect(entry.locator('figcaption .biomni-metric-name')).toHaveText([
      'score', 'total tokens', 'duration min', 'peak memory GB',
    ]);
    await expect(entry.locator('.biomni-metric-latest')).toHaveText(['0.84', '10K', '1.6', '2.5']);
    const charts = entry.getByRole('img');
    await expect(charts).toHaveCount(4);
    for (const [index, metric, first, latest] of [
      [0, 'score', '0.72', '0.84'], [1, 'total tokens', '8K', '10K'],
      [2, 'duration min', '1.2', '1.6'], [3, 'peak memory GB', '2.1', '2.5'],
    ]) {
      const chart = charts.nth(index);
      await expect(chart).toHaveAttribute('aria-label', `da-1-1 ${metric} 历史趋势`);
      await expect(chart.locator('circle')).toHaveCount(3);
      await expect(chart.locator('polyline')).toHaveCount(1);
      await expect(chart.locator('a').first()).toHaveAttribute('href',
        'https://github.com/ScienceDiscovery/sciencediscovery/actions/runs/1001');
      await expect(chart.locator('circle title').first()).toContainText(`${metric} ${first}`);
      await expect(chart.locator('circle title').last()).toContainText(`${metric} ${latest}`);
    }
    const boxes = await entry.locator('figure').evaluateAll(es => es.map(e => {
      const r = e.getBoundingClientRect(); return { x: r.x, y: r.y };
    }));
    if (width === 1440) {
      expect(boxes.map(b => b.y)).toEqual([boxes[0].y, boxes[0].y, boxes[0].y, boxes[0].y]);
      expect(boxes[1].x).toBeGreaterThan(boxes[0].x);
      expect(boxes[3].x).toBeGreaterThan(boxes[2].x);
    } else if (width === 900) {
      expect(boxes[1].y).toBe(boxes[0].y);
      expect(boxes[2].y).toBeGreaterThan(boxes[0].y);
    } else {
      expect(boxes[1].y).toBeGreaterThan(boxes[0].y);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const colors = await charts.locator('polyline').evaluateAll(es => es.map(e => getComputedStyle(e).stroke));
    expect(new Set(colors).size).toBe(4);
    expect(errors).toEqual([]);
    if (width === 1440) {
      // Include the next collapsed row without capturing the entire list.
      const box = await section.boundingBox();
      const next = await section.locator('.biomni-score-case').nth(1).boundingBox();
      await page.screenshot({ path: resolve(__dirname, '../.e2e/biomni-four-metrics-desktop.png'),
        clip: { x: box.x, y: box.y, width: box.width, height: next.y + next.height - box.y + 16 } });
    } else {
      await entry.screenshot({ path: resolve(__dirname, `../.e2e/biomni-four-metrics-${width}.png`) });
    }
  });
}

test('Biomni resource metrics retain zero and show missing values without fabricated points', async ({ page }) => {
  await page.goto('/github-status-board/#tests');
  await page.locator('#tab-tests [data-line="release"]').click();
  const entry = page.locator('.biomni-score-case').filter({ has: page.locator('summary', { hasText: 'da-1-2' }) });
  await entry.locator('summary').click();
  const figures = entry.locator('figure');
  await expect(figures).toHaveCount(4);
  await expect(figures.nth(1).locator('circle')).toHaveCount(1);
  await expect(figures.nth(1).locator('circle title')).toContainText('total tokens 0');
  await expect(figures.nth(2).locator('circle')).toHaveCount(1);
  await expect(figures.nth(2).locator('circle title')).toContainText('duration min 0');
  await expect(figures.nth(2).locator('.biomni-metric-latest')).toHaveText('—');
  await expect(figures.nth(3).getByRole('img')).toHaveCount(0);
  await expect(figures.nth(3)).toContainText('没有可用的 peak memory GB 数值');
});

test('Biomni tokens scale K and M correctly and exclude unrelated report history', async ({ page }) => {
  await page.route('**/github-status-board/data/snapshot.json*', async route => {
    const response = await route.fetch(), doc = await response.json();
    const data = doc.line_sections.release.tests.data;
    data.summary_tables[0].table.rows[0].all = '1.5M';
    data.summary_table_history[0].table.rows[0].all = '1.5M';
    data.summary_table_history[1].table.rows[0].all = 'invalid';
    const other = JSON.parse(JSON.stringify(data.summary_table_history[0]));
    other.artifact = 'unrelated-results';
    other.table.rows[0].all = '99B';
    data.summary_table_history.push(other);
    await route.fulfill({ response, json: doc });
  });
  await page.goto('/github-status-board/#tests');
  await page.locator('#tab-tests [data-line="release"]').click();
  const entry = page.locator('.biomni-score-case').first();
  await entry.locator('summary').click();
  const tokens = entry.getByRole('img', { name: 'da-1-1 total tokens 历史趋势', exact: true });
  await expect(tokens.locator('circle')).toHaveCount(2);
  await expect(tokens.locator('circle title').first()).toContainText('total tokens 8K');
  await expect(tokens.locator('circle title').last()).toContainText('total tokens 1.5M');
  const y = await tokens.locator('circle').evaluateAll(es => es.map(e => Number(e.getAttribute('cy'))));
  expect(y[0]).toBeGreaterThan(y[1]);
  await expect(entry.locator('figure').first().locator('circle')).toHaveCount(3);
});
