/**
 * Browser smoke test of the phase 4 "done when" flow against LOCAL Supabase + a running app.
 *   npm run db:start && npm run create-admin -- --email noah.demo@example.test --first Noah --last Pipes
 *   npm run build -w @ra/web && npm run start -w @ra/web   (in another terminal)
 *   npx playwright install chromium   (once)
 *   node apps/web/e2e/smoke.cjs
 */
const { chromium, devices } = require('playwright');
const BASE = 'http://localhost:3000';
const MAIL = 'http://127.0.0.1:54324';
const SHOTS = require('node:path').join(__dirname, '../../../docs/screenshots');
const ADMIN = process.env.E2E_ADMIN_EMAIL || 'noah.demo@example.test';
const ra = `riley.${Date.now().toString(36)}@example.test`;

async function code(email) {
  for (let i = 0; i < 40; i++) {
    const r = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}&limit=1`)).json();
    if (r.messages?.[0]) {
      const m = await (await fetch(`${MAIL}/api/v1/message/${r.messages[0].ID}`)).json();
      const c = /\b(\d{6})\b/.exec(m.Text || m.HTML)?.[1];
      if (c) return c;
    }
    await new Promise((x) => setTimeout(x, 250));
  }
  throw new Error('no code for ' + email);
}
async function clear(email) { await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`, { method: 'DELETE' }); }
async function login(page, email, shotPrefix) {
  await clear(email);
  await page.goto(`${BASE}/`);
  await page.waitForURL(/\/login/);
  await page.fill('input[name=email]', email);
  if (shotPrefix) await page.screenshot({ path: `${SHOTS}/${shotPrefix}-1-email.png` });
  await page.click('button:has-text("Email me a code")');
  await page.waitForSelector('input[name=code]');
  const c = await code(email);
  await page.fill('input[name=code]', c);
  if (shotPrefix) await page.screenshot({ path: `${SHOTS}/${shotPrefix}-2-code.png` });
  await page.click('button:has-text("Sign in")');
  await page.waitForURL(`${BASE}/`);
}

(async () => {
  const browser = await chromium.launch();
  const log = (...a) => console.log('✓', ...a);

  // Admin on a laptop
  const adminCtx = await browser.newContext({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  const admin = await adminCtx.newPage();
  await login(admin, ADMIN);
  log('admin signed in:', await admin.textContent('h1'));
  await admin.goto(`${BASE}/admin/roster`);
  await admin.fill('textarea[name=list]', `Riley Reyes, ${ra}\nAaron Adams, aaron.adams@example.test\nMaya Brooks <maya.brooks@example.test>\nJordan\tChen\tjordan.chen@example.test\nnot an email line`);
  await admin.click('button:has-text("Add to roster")');
  await admin.waitForSelector('text=Added 4');
  log('admin added RA; parse error shown:', await admin.isVisible('text=no email address found'));
  await admin.screenshot({ path: `${SHOTS}/admin-roster.png`, fullPage: true });

  // RA on a phone
  const phoneCtx = await browser.newContext({ ...devices['iPhone 13'] });
  const phone = await phoneCtx.newPage();
  await login(phone, ra, 'phone-login');
  log('RA signed in on phone:', await phone.textContent('h1'));
  await phone.screenshot({ path: `${SHOTS}/phone-home.png` });
  const rosterStatus = (await phone.goto(`${BASE}/admin/roster`), phone.url());
  log('RA blocked from roster (redirected to):', rosterStatus);

  // Stranger gets the same message and no email
  const strangerCtx = await browser.newContext({ ...devices['iPhone 13'] });
  const s = await strangerCtx.newPage();
  await s.goto(`${BASE}/login`);
  await s.fill('input[name=email]', 'stranger@example.test');
  await s.click('button:has-text("Email me a code")');
  await s.waitForSelector('input[name=code]');
  log('stranger sees generic message:', (await s.textContent('.bg-sky-50')).trim());

  // Admin deactivates the RA
  await admin.reload();
  const row = admin.locator('li', { hasText: ra });
  await row.locator('button:has-text("Deactivate")').click();
  await admin.waitForSelector(`li:has-text("${ra}") >> text=Inactive`);
  log('admin deactivated RA');

  // RA's next page load signs them out
  await phone.goto(`${BASE}/`);
  await phone.waitForURL(/\/login/);
  log('deactivated RA bounced to:', phone.url(), '|', (await phone.textContent('main')).includes('no longer active') ? 'with "no longer active" notice' : '');
  await clear(ra);
  await phone.fill('input[name=email]', ra);
  await phone.click('button:has-text("Email me a code")');
  await phone.waitForSelector('input[name=code]');
  await new Promise((x) => setTimeout(x, 2500));
  const r = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${ra}"`)}`)).json();
  log('deactivated RA requested a code; emails received:', r.messages_count ?? r.messages?.length ?? 0);

  // Wrong code message
  await phone.fill('input[name=code]', '123456');
  await phone.click('button:has-text("Sign in")');
  await phone.waitForSelector('p[role=alert]');
  log('wrong/expired code message:', await phone.textContent('p[role=alert]'));

  // Cleanup: delete RA (accept confirm dialog)
  admin.on('dialog', (d) => d.accept());
  await admin.locator('li', { hasText: ra }).locator('button:has-text("Delete")').click();
  await admin.waitForSelector(`li:has-text("${ra}")`, { state: 'detached' });
  log('admin deleted RA');
  for (const e of ['aaron.adams@example.test','maya.brooks@example.test','jordan.chen@example.test']) { await admin.reload(); const r = admin.locator('li', { hasText: e }); if (await r.count()) { await r.locator('button:has-text("Delete")').click(); await admin.waitForSelector(`li:has-text("${e}")`, { state: 'detached' }); } }
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
