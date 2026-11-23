/**
 * Calendar features: academic-calendar preset, breaks, finals-week flag, double-RA nights,
 * the "What each RA got" view, and the simulator's new options.
 * Needs local Supabase + a running production build (see smoke.cjs).
 */
const { chromium } = require('playwright');
const { BASE, SHOTS, ADMIN, login, ok } = require('./helpers.cjs');
const ra = 'riley.reyes@example.test';
const NAMES = ['Aaron Adams', 'Maya Brooks', 'Jordan Chen', 'Priya Patel', 'Marcus Diaz', 'Sofia Ellis', 'Ethan Foster', 'Leah Garcia'];

(async () => {
  const browser = await chromium.launch();
  const admin = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
  admin.on('dialog', (d) => d.accept());
  admin.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await login(admin, ADMIN);

  await admin.goto(`${BASE}/admin/roster`);
  const list = [`Riley Reyes, ${ra}`, ...NAMES.map((n) => `${n}, ${n.split(' ')[0].toLowerCase()}.${n.split(' ')[1].toLowerCase()}@example.test`)].join('\n');
  await admin.fill('textarea[name=list]', list);
  await admin.click('button:has-text("Add to roster")');
  await admin.waitForSelector('text=Added');

  // 1. Create a term from the Mizzou fall calendar
  await admin.goto(`${BASE}/admin/terms`);
  await admin.selectOption('select[name=preset]', 'mizzou-fall-2026');
  ok('preset filled the form:', await admin.inputValue('input[name=name]'), await admin.inputValue('input[name=start]'), '→', await admin.inputValue('input[name=end]'));
  await admin.click('button:has-text("Create term")');
  await admin.waitForURL(/\/settings$/);
  const termUrl = admin.url().replace(/\/settings$/, '');
  const inputs = await admin.locator('section:has-text("Academic calendar") input[type=date]').evaluateAll((els) => els.map((e) => e.value));
  ok('calendar panel dates (break, then finals):', inputs.join(' '));
  ok('shift hours:', await admin.locator('section:has-text("Academic calendar") input[placeholder="8pm–8am"]').inputValue(), '/', await admin.locator('section:has-text("Academic calendar") input[placeholder="5pm–8am"]').inputValue());

  // 2. Double-RA night
  await admin.fill('section:has-text("Double-RA nights") input[type=date]', '2026-08-29');
  await admin.click('section:has-text("Double-RA nights") button:has-text("Add")');
  await admin.waitForSelector('section:has-text("Double-RA nights") li:has-text("Aug 29")');
  ok('double night added:', (await admin.locator('section:has-text("Double-RA nights") li').first().textContent()).trim());

  await admin.selectOption('select[name=status]', 'collecting');
  await admin.click('button:has-text("Save settings")');
  await admin.waitForSelector('text=Saved.');
  await admin.screenshot({ path: `${SHOTS}/admin-term-calendar.png`, fullPage: true });

  // 3. What the RA sees
  const rp = await (await browser.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 2 })).newPage();
  await login(rp, ra);
  await rp.click('text=Enter my preferences');
  await rp.waitForURL(/preferences/);
  const banner = await rp.locator('.bg-amber-50').first().innerText();
  ok('RA banner:', banner.replace(/\s+/g, ' '));
  const cal = rp.locator('.hidden.md\\:grid').first();
  ok('Break cells (Nov 21–28):', await cal.locator('div[title*="Thanksgiving recess"]').count());
  ok('Finals "F" badges:', await cal.locator('button:has(span:text-is("F"))').count(), '| ×2 badges:', await cal.locator('button:has(span:text-is("×2"))').count());
  ok('Aug 29 aria-label:', await cal.locator('button[aria-label^="2026-08-29"]').getAttribute('aria-label'));
  await rp.screenshot({ path: `${SHOTS}/ra-preferences-flags.png`, fullPage: true });

  // 4. Generate + publish a real term (9 RAs, no preferences), check print view notes
  await admin.goto(`${termUrl}/settings`);
  await admin.selectOption('select[name=status]', 'generating');
  await admin.click('button:has-text("Save settings")');
  await admin.waitForSelector('text=Saved.');
  await admin.goto(`${termUrl}/generate`);
  await admin.fill('label:has-text("Time budget") input', '5');
  await admin.click('button:has-text("Generate schedules")');
  await admin.waitForURL(/\/results$/, { timeout: 90000 });
  await admin.locator('tbody tr >> nth=0 >> a:has-text("What each RA got")').click();
  await admin.waitForSelector('h3:has-text("What each RA got")');
  const cards = await admin.locator('section:has-text("What each RA got") ul > li').count();
  ok('"What each RA got" cards:', cards);
  ok('category totals:', (await admin.locator('section:has-text("What each RA got") button[aria-pressed]').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ')).join(' | '));
  await admin.screenshot({ path: `${SHOTS}/admin-what-each-ra-got.png`, fullPage: true });
  await admin.click('button:has-text("Publish")');
  await admin.waitForSelector('text=Published!');
  const href = await admin.locator('a:has-text("Print view")').getAttribute('href');
  const pr = await admin.context().newPage();
  await pr.goto(BASE + href);
  const txt = await pr.locator('table').first().innerText();
  ok('print view mentions finals hours:', /Finals week: 5pm–8am/.test(txt), '| two-RA note:', /2 RAs/.test(txt), '| rows (no break nights):', await pr.locator('tbody tr').count() - (await pr.locator('table').nth(1).locator('tr').count()));
  ok('print view has no break nights:', !/2026-11-2[1-8]/.test(txt));

  // 5. RA published schedule + calendar file
  await rp.goto(`${BASE}/`);
  await rp.click('text=See the schedule');
  await rp.waitForURL(/schedule$/);
  ok('RA schedule page shows usual hours:', await rp.isVisible('text=Usual shift 8pm–8am'), '| full-schedule F badges:', await rp.locator('span[title^="Finals week"]').count());

  // 6. Simulator: preset + double first game, then the sandbox
  await admin.goto(`${BASE}/admin/simulator`);
  await admin.selectOption('select >> nth=0', 'mizzou-fall-2026');
  await admin.click('button:has-text("Quick report")');
  await admin.waitForSelector('pre', { timeout: 60000 });
  ok('quick report calendar line:', (await admin.locator('pre').innerText()).split('\n').find((l) => l.startsWith('Calendar:')));
  await admin.click('button:has-text("Create sandbox term")');
  await admin.waitForURL(/generate$/, { timeout: 60000 });
  await admin.fill('label:has-text("Time budget") input', '5');
  await admin.click('button:has-text("Generate schedules")');
  await admin.waitForURL(/results$/, { timeout: 90000 });
  await admin.locator('tbody tr >> nth=0 >> a:has-text("What each RA got")').click();
  await admin.waitForSelector('h3:has-text("What each RA got")');
  ok('sandbox: RA cards', await admin.locator('section:has-text("What each RA got") ul > li').count(), '| double-night chips:', await admin.locator('span:text-is("×2")').count(), '| finals chips:', await admin.locator('section:has-text("What each RA got") span:text-is("F")').count());
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
