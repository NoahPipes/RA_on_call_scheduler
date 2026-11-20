/** Phase 7: RA schedule + .ics, exports, emails, simulator (quick report + sandbox term). Run after phase6.cjs. */
const { chromium, devices } = require('playwright');
const { BASE, MAIL, SHOTS, ADMIN, login, ok } = require('./helpers.cjs');

(async () => {
  const browser = await chromium.launch();
  const phone = await (await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true })).newPage();
  await login(phone, 'riley.reyes@example.test');
  await phone.click('text=See the schedule');
  await phone.waitForURL(/schedule$/);
  ok('RA my nights:', await phone.locator('li').count(), 'nights listed');
  const [dl] = await Promise.all([phone.waitForEvent('download'), phone.click('text=Add to calendar')]);
  const ics = require('node:fs').readFileSync(await dl.path(), 'utf8');
  ok('.ics download:', dl.suggestedFilename(), (ics.match(/BEGIN:VEVENT/g) || []).length, 'events');
  await phone.screenshot({ path: `${SHOTS}/phone-my-schedule.png`, fullPage: true });

  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })).newPage();
  page.on('dialog', (d) => d.accept());
  await login(page, ADMIN);
  await page.goto(`${BASE}/admin/terms`);
  await page.click('text=Fall 2026');
  await page.waitForURL(/settings$/);
  const termUrl = page.url().replace(/\/settings$/, '');
  await page.goto(`${termUrl}/export`);
  const [csv] = await Promise.all([page.waitForEvent('download'), page.click('text=Download CSV')]);
  ok('CSV:', require('node:fs').readFileSync(await csv.path(), 'utf8').split('\n').slice(0, 2).join(' | '));
  const printUrl = await page.locator('a:has-text("Printable view")').getAttribute('href');
  const pr = await (await page.context().newPage());
  await pr.goto(BASE + printUrl);
  ok('print view rows:', await pr.locator('tbody tr').count());
  await fetch(`${MAIL}/api/v1/messages`, { method: 'DELETE' });
  await page.click('button:has-text("Announce published schedule")');
  await page.waitForSelector('text=/Sent \\d+ email/');
  ok('emails:', await page.textContent('[role=status]'));
  const m = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent('subject:"schedule is live"')}`)).json();
  ok('Mailpit received:', m.messages_count ?? m.messages.length, '| sample subject:', m.messages[0]?.Subject);

  await page.goto(`${BASE}/admin/simulator`);
  await page.click('button:has-text("Quick report")');
  await page.waitForSelector('pre', { timeout: 60000 });
  ok('simulator quick report:', (await page.textContent('pre')).split('\n').filter((l) => /Feasible|Top picks granted|Comment rules/.test(l)).map((l) => l.trim()).join(' | '));
  await page.screenshot({ path: `${SHOTS}/admin-simulator.png`, fullPage: true });
  await page.click('button:has-text("Create sandbox term")');
  await page.waitForURL(/generate$/, { timeout: 60000 });
  await page.fill('label:has-text("Time budget") input', '5');
  await page.click('button:has-text("Generate schedules")');
  await page.waitForURL(/results$/, { timeout: 60000 });
  ok('sandbox term generated:', await page.locator('tbody tr').count(), 'schedules');
  await page.goto(`${BASE}/admin/roster`);
  ok('roster hides fake RAs:', !(await page.isVisible('text=@sim.invalid')));
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
