/**
 * Pilot features: sign-in by access code and by link, pilot fill (few real RAs + fake),
 * live statistics vs the final Results score, feedback, and the Mizzou look.
 * Needs local Supabase + a running production build (see smoke.cjs).
 */
const { chromium, devices } = require('playwright');
const { BASE, SHOTS, ADMIN, login, ok } = require('./helpers.cjs');
const real = [['Riley Reyes', 'riley.reyes@example.test'], ['Aaron Adams', 'aaron.adams@example.test'], ['Maya Brooks', 'maya.brooks@example.test']];

(async () => {
  const browser = await chromium.launch();
  const admin = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
  admin.on('dialog', (d) => d.accept());
  admin.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await login(admin, ADMIN);
  await admin.goto(`${BASE}/admin/roster`);
  await admin.fill('textarea[name=list]', real.map(([n, e]) => `${n}, ${e}`).join('\n'));
  await admin.click('button:has-text("Add to roster")');
  await admin.waitForSelector('text=Added 3');
  await admin.screenshot({ path: `${SHOTS}/admin-roster-codes.png`, fullPage: true });

  // 1. Access code for one person, typed on the sign-in page (no email)
  const riley = admin.locator('li', { hasText: 'riley.reyes@example.test' });
  await riley.locator('button:has-text("Sign-in code")').click();
  await riley.locator('span.font-mono').waitFor();
  const code = (await riley.locator('span.font-mono').innerText()).trim();
  ok('code made for Riley:', code);
  const phone = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  await phone.goto(`${BASE}/login`);
  await phone.screenshot({ path: `${SHOTS}/phone-login-themed.png` });
  await phone.click('text=I have an access code instead');
  await phone.fill('input[name=email]', 'riley.reyes@example.test');
  await phone.fill('input[name=code]', code.toLowerCase().replace('-', ' '));
  await phone.click('button:has-text("Sign in")');
  await phone.waitForURL(`${BASE}/`);
  ok('signed in by code:', (await phone.textContent('h1')).trim());
  await phone.context().clearCookies();
  await phone.goto(`${BASE}/login`);
  await phone.click('text=I have an access code instead');
  await phone.fill('input[name=email]', 'riley.reyes@example.test');
  await phone.fill('input[name=code]', code);
  await phone.click('button:has-text("Sign in")');
  await phone.waitForSelector('[role=alert]');
  ok('same code again is refused:', (await phone.locator('p[role=alert]').innerText()).trim());

  // 2. Access link for another person; opening it only checks, the button signs in
  const maya = admin.locator('li', { hasText: 'maya.brooks@example.test' });
  await maya.locator('button:has-text("Sign-in code")').click();
  await maya.locator('button:has-text("Copy sign-in link")').waitFor();
  const link = await admin.evaluate(async () => {
    window.__copied = '';
    navigator.clipboard.writeText = async (t) => { window.__copied = t; };
  }).then(async () => { await maya.locator('button:has-text("Copy sign-in link")').click(); return admin.evaluate(() => window.__copied); });
  ok('link:', link.replace(/c=.*/, 'c=…'));
  const lp = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  await lp.goto(link);
  ok('link page greets by name, before signing in:', (await lp.locator('main p').first().innerText()).trim());
  await lp.screenshot({ path: `${SHOTS}/phone-access-link.png` });
  await lp.click('button:has-text("Sign in")');
  await lp.waitForURL(`${BASE}/`);
  ok('signed in via link:', (await lp.textContent('h1')).trim());

  // 3. Codes for everyone + printable sheet
  await admin.click('button:has-text("Make codes for everyone")');
  await admin.waitForSelector('#codes-sheet li');
  ok('codes for everyone:', await admin.locator('#codes-sheet li').count());

  // 4. Pilot term: 3 real RAs + fakes up to 16
  await admin.goto(`${BASE}/admin/terms`);
  await admin.selectOption('select[name=preset]', 'mizzou-fall-2026');
  await admin.click('button:has-text("Create term")');
  await admin.waitForURL(/\/settings$/);
  const termUrl = admin.url().replace(/\/settings$/, '');
  await admin.goto(`${termUrl}/members`);
  ok('pilot panel:', (await admin.locator('section:has-text("Pilot") p:has-text("Now:")').innerText()).trim());
  await admin.fill('section:has-text("Pilot") input[type=number] >> nth=0', '16');
  await admin.click('button:has-text("Fill with 13 fake RAs")');
  await admin.waitForSelector('section:has-text("Pilot") p[role=status]');
  ok('pilot fill:', (await admin.locator('section:has-text("Pilot") p[role=status]').innerText()).trim());
  ok('members now:', (await admin.locator('section:has-text("Pilot") p:has-text("Now:")').innerText()).trim());
  await admin.goto(`${termUrl}/settings`);
  await admin.selectOption('select[name=status]', 'collecting');
  await admin.click('button:has-text("Save settings")');
  await admin.waitForSelector('text=Saved.');

  // 5. Riley (real) sees pick counts from the TOTAL headcount of 16
  const rp = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
  await login(rp, 'riley.reyes@example.test');
  await rp.click('text=Enter my preferences');
  await rp.waitForURL(/preferences/);
  ok('Riley is asked for:', (await rp.locator('.text-sm').first().innerText()).replace(/\s+/g, ' ').slice(0, 130));

  // 6. Feedback from Riley, visible to the admin
  await rp.click('footer >> text=Send feedback');
  await rp.waitForURL(/feedback/);
  await rp.fill('textarea[name=message]', 'The F badges were easy to understand.');
  await rp.click('button:has-text("Send feedback")');
  await rp.waitForSelector('text=Thank you');
  await admin.goto(`${BASE}/admin/feedback`);
  ok('admin sees feedback:', (await admin.locator('li p.whitespace-pre-wrap').first().innerText()).trim(), 'from', (await admin.locator('li span.font-medium').first().innerText()).trim());

  // 7. Generate: live statistics vs the final score on Results
  await admin.goto(`${termUrl}/settings`);
  await admin.selectOption('select[name=status]', 'generating');
  await admin.click('button:has-text("Save settings")');
  await admin.waitForSelector('text=Saved.');
  await admin.goto(`${termUrl}/generate`);
  await admin.fill('label:has-text("Time budget") input', '8');
  await admin.click('button:has-text("Generate schedules")');
  await admin.waitForSelector('text=Best score so far', { timeout: 20000 });
  const mid = (await admin.locator('div:has(> p:text-is("Best score so far"))').first().innerText()).replace(/\s+/g, ' ');
  ok('live stats while running:', mid);
  await admin.screenshot({ path: `${SHOTS}/admin-live-stats.png`, fullPage: false });
  let last = mid;
  for (let i = 0; i < 100; i++) {
    if (/\/results$/.test(admin.url())) break;
    const t = await admin.locator('div:has(> p:text-is("Best score so far"))').first().innerText().catch(() => null);
    if (t) last = t.replace(/\s+/g, ' ');
    await admin.waitForTimeout(300);
  }
  await admin.waitForURL(/\/results$/, { timeout: 90000 });
  const liveBest = Number(/Best score so far (-?\d+)/.exec(last)?.[1]);
  await admin.locator('tbody tr >> nth=0 >> a').first().click();
  await admin.waitForSelector('text=Total score');
  const finalTotal = Number((await admin.locator('div:has(> p:text-is("Total score")) p.font-semibold').first().innerText()).trim());
  ok('last live "best score so far":', liveBest, '| Results #1 total score:', finalTotal, liveBest === finalTotal ? '(identical)' : '(DIFFERENT)');
  await admin.goto(BASE + '/');
  await admin.screenshot({ path: `${SHOTS}/admin-home-themed.png` });
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
