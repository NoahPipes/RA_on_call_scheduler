/** Phase 6: comments review, generate in a Web Worker, results, compare, edit, publish. Run after phase5.cjs. */
const { chromium } = require('playwright');
const { BASE, SHOTS, ADMIN, login, ok } = require('./helpers.cjs');

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await login(page, ADMIN);
  await page.goto(`${BASE}/admin/terms`);
  await page.click('text=Fall 2026');
  await page.waitForURL(/settings$/);
  const termUrl = page.url().replace(/\/settings$/, '');

  await page.goto(`${termUrl}/submissions`);
  ok('submissions:', await page.textContent('h2'));
  await page.screenshot({ path: `${SHOTS}/admin-submissions.png`, fullPage: true });

  await page.goto(`${termUrl}/comments`);
  await page.click('button:has-text("+ Add rule")');
  await page.locator('label:has-text("Wed") input').first().check().catch(() => {});
  await page.click('button:has-text("Add rule")');
  await page.locator('section select').nth(2).selectOption('after_ra');
  await page.click('button:has-text("Approve")');
  await page.waitForSelector('text=Approved ✓');
  ok('comment rules approved:', await page.locator('section li').allTextContents());

  await page.goto(`${termUrl}/generate`);
  ok('pre-flight:', (await page.textContent('section >> nth=0')).includes('Feasible'));
  await page.fill('label:has-text("Time budget") input', '6');
  await page.click('button:has-text("Generate schedules")');
  await page.waitForSelector('[role=progressbar]', { timeout: 15000 });
  ok('progress bar showing (worker running)');
  await page.waitForURL(/\/results$/, { timeout: 60000 });
  const rows = await page.locator('tbody tr').count();
  ok('results saved, shortlisted schedules:', rows);
  await page.screenshot({ path: `${SHOTS}/admin-results.png`, fullPage: true });

  await page.locator('a:has-text("Compare with #1")').first().click();
  await page.waitForSelector('text=compared with #1');
  ok('compare view:', await page.textContent('text=/Yellow = different/'));

  await page.goto(`${termUrl}/results`);
  await page.locator('tbody tr >> nth=0 >> a').first().click();
  await page.waitForSelector('text=Schedule #1');
  await page.click('button:has-text("Edit by hand")');
  const day = page.locator('.hidden.md\\:grid button', { hasText: /^1[0-9]/ }).nth(5);
  await day.click();
  const box = page.locator('label:has(input[type=checkbox]:checked)').first();
  await box.locator('input').uncheck();
  await page.waitForSelector('text=/Breaks \\d+ hard rule/');
  ok('live rule check after removing an RA:', await page.locator('.bg-red-50 p').nth(1).textContent());
  await page.click('button:has-text("Discard")');
  await page.click('button:has-text("Publish")');
  await page.waitForSelector('text=Published! RAs can now see it.');
  ok('published');
  await page.screenshot({ path: `${SHOTS}/admin-schedule-detail.png`, fullPage: true });
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
