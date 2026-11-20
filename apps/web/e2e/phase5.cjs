/** Phase 5: admin creates a term; an RA fills in and submits preferences. */
const { chromium, devices } = require('playwright');
const { BASE, SHOTS, ADMIN, login, ok } = require('./helpers.cjs');
const ra = 'riley.reyes@example.test';
const NAMES = ['Aaron Adams', 'Maya Brooks', 'Jordan Chen', 'Priya Patel', 'Marcus Diaz', 'Sofia Ellis', 'Ethan Foster', 'Leah Garcia', 'Diego Hughes', 'Hannah Kim', 'Omar Lopez', 'Chloe Moore', 'Isaiah Nguyen', 'Grace Okafor', 'Mateo Quinn'];

(async () => {
  const browser = await browser_();
  async function browser_() { return chromium.launch(); }
  const admin = await (await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 })).newPage();
  await login(admin, ADMIN);
  await admin.goto(`${BASE}/admin/roster`);
  const list = [`Riley Reyes, ${ra}`, ...NAMES.map((n) => `${n}, ${n.split(' ')[0].toLowerCase()}.${n.split(' ')[1].toLowerCase()}@example.test`)].join('\n');
  await admin.fill('textarea[name=list]', list);
  await admin.click('button:has-text("Add to roster")');
  await admin.waitForSelector('text=Added');
  ok('roster:', await admin.textContent('[role=status] p'));

  await admin.goto(`${BASE}/admin/terms`);
  await admin.fill('input[name=name]', 'Fall 2026');
  await admin.fill('input[name=start]', '2026-08-24');
  await admin.fill('input[name=end]', '2026-12-13');
  await admin.click('button:has-text("Create term")');
  await admin.waitForURL(/\/settings$/);
  const termUrl = admin.url().replace(/\/settings$/, '');
  await admin.selectOption('select[name=status]', 'collecting');
  await admin.click('button:has-text("Save settings")');
  await admin.waitForSelector('text=Saved.');
  ok('term created and opened for preferences');
  // Exclude Thanksgiving night via the night editor
  await admin.locator('.hidden.md\\:grid button', { hasText: /^26$/ }).nth(3).click();
  await admin.selectOption('select >> nth=0', '0').catch(() => {});
  await admin.screenshot({ path: `${SHOTS}/admin-term-settings.png`, fullPage: true });

  const rp = await (await browser.newContext({ viewport: { width: 1200, height: 900 } })).newPage();
  await login(rp, ra);
  await rp.click('text=Enter my preferences');
  await rp.waitForURL(/preferences/);
  const tap = (d) => rp.locator(`.hidden.md\\:grid button[aria-label^="${d}"]`).click();
  const pick = async (mode, dates) => {
    await rp.click(`[role=radio]:has-text("${mode}")`);
    for (const d of dates) await tap(d);
  };
  await pick('Top pick', ['2026-08-27', '2026-08-29', '2026-09-04', '2026-08-24', '2026-08-31', '2026-09-08', '2026-09-14']);
  await pick('Backup', ['2026-09-10', '2026-09-12', '2026-09-18', '2026-09-15', '2026-09-21', '2026-09-23', '2026-09-28']);
  await pick('Blackout', Array.from({ length: 10 }, (_, i) => `2026-10-${String(i + 1).padStart(2, '0')}`));
  await rp.fill('#comment', "I prefer Wednesdays, and I'd like my shifts right after Aaron's.");
  await rp.click('button:has-text("Submit")');
  await rp.waitForSelector('text=Submitted!');
  ok('RA submitted:', await rp.textContent('[role=status] p'));
  await rp.reload();
  ok('after reload, letters T/B/X on calendar:', await rp.locator('.hidden.md\\:grid button:has-text("T")').count(), await rp.locator('.hidden.md\\:grid button:has-text("B")').count(), await rp.locator('.hidden.md\\:grid button:has-text("X")').count());

  const phone = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  await login(phone, ra);
  await phone.goto(rp.url());
  await phone.screenshot({ path: `${SHOTS}/phone-preferences.png` });
  ok('phone screenshot taken');

  await admin.goto(`${termUrl}/members`);
  ok('admin sees Riley submitted:', await admin.locator('li', { hasText: 'Riley' }).textContent().then((t) => t.includes('Submitted')));
  await admin.goto(`${termUrl}/settings`);
  await admin.selectOption('select[name=status]', 'generating');
  await admin.click('button:has-text("Save settings")');
  await admin.waitForSelector('text=Saved.');
  await rp.reload();
  ok('after admin locks the term, RA sees:', await rp.isVisible('text=Submissions are closed'), '| submit button hidden:', !(await rp.isVisible('button:has-text("Submit")')));
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
