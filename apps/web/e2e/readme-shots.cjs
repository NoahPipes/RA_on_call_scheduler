/**
 * Screenshots for the README, taken from the simulated demo term (npm run seed:demo), so every name is made up.
 * Writes docs/screenshots/readme/*.png. Run against a local `next start` with the demo seeded.
 */
const { chromium, devices } = require('playwright');
const { execSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const { BASE, ADMIN, login, ok } = require('./helpers.cjs');
const OUT = path.join(__dirname, '../../../docs/screenshots/readme');
fs.mkdirSync(OUT, { recursive: true });
const sql = (q) => execSync(`docker exec -i supabase_db_RA_on_call_scheduler psql -U postgres -At -F'|'`, { input: q }).toString().trim();

(async () => {
  const term = sql("select id from terms where name='Spring 2027 (demo)';");
  const [s1, s2] = sql(`select id from schedules where term_id='${term}' order by rank limit 2;`).split('\n');
  const browser = await chromium.launch();
  const shot = async (page, name, opts = {}) => {
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: opts.full ?? false });
    ok(name);
  };

  // ---------------------------------------------------------------- admin (desktop)
  const admin = await (await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 })).newPage();
  await login(admin, ADMIN);
  await admin.goto(`${BASE}/admin/terms/${term}/results`);
  await shot(admin, 'admin-results');
  await admin.goto(`${BASE}/admin/terms/${term}/schedules/${s1}`);
  await admin.waitForSelector('text=Total score');
  await shot(admin, 'admin-schedule', { full: true });
  await admin.goto(`${BASE}/admin/terms/${term}/schedules/${s1}?view=ra`);
  await admin.waitForSelector('text=Total score');
  await shot(admin, 'admin-what-each-ra-got');
  await admin.goto(`${BASE}/admin/terms/${term}/schedules/${s2}?compare=${s1}`);
  await admin.waitForSelector('text=Total score');
  await shot(admin, 'admin-compare');
  await admin.goto(`${BASE}/admin/terms/${term}/comments`);
  await shot(admin, 'admin-ai-comments');
  await admin.goto(`${BASE}/admin/terms/${term}/export`);
  await shot(admin, 'admin-export');

  // Live search progress: a short run on the Generate page (re-seed afterwards to drop it).
  await admin.goto(`${BASE}/admin/terms/${term}/generate`);
  await admin.getByLabel('Time budget (seconds)').fill('25');
  await admin.click('button:has-text("Generate schedules")');
  await admin.waitForSelector('[role=progressbar]');
  await admin.waitForTimeout(12_000);
  await shot(admin, 'admin-generate-live', { full: true });
  await admin.goto(`${BASE}/`); // leave without saving the run

  // ---------------------------------------------------------------- RA (phone)
  const phone = { ...devices['iPhone 13'] };
  const ra = await (await browser.newContext(phone)).newPage();
  await ra.goto(`${BASE}/login`);
  await shot(ra, 'phone-sign-in');
  await login(ra, 'maya.brooks@example.edu');
  await ra.goto(`${BASE}/terms/${term}/schedule`);
  await shot(ra, 'phone-my-schedule', { full: true });
  // Re-open submissions briefly so the picker is editable for the screenshot.
  sql(`update terms set status='collecting', submission_deadline='2099-01-10T23:59:00Z' where id='${term}';`);
  try {
    await ra.goto(`${BASE}/terms/${term}/preferences`);
    await ra.waitForLoadState('networkidle');
    // March has Maya's top picks, backups and a blackout block.
    for (let i = 0; i < 2; i++) await ra.getByRole('button', { name: /next month/i }).click();
    // Put the month heading just below the sticky header and marking toolbar.
    await ra.evaluate(() => {
      const h = [...document.querySelectorAll('h3')].find((e) => e.offsetParent && e.textContent.includes('March 2027'));
      window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - 235);
    });
    await ra.waitForTimeout(300);
    await shot(ra, 'phone-preferences-calendar');
  } finally {
    sql(`update terms set status='published', submission_deadline='2027-01-10T23:59:00Z' where id='${term}';`);
  }
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
