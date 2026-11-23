/** Publishes the newest local schedule, then checks the RA's calendar file times and the RA calendar colours. */
const { chromium } = require('playwright');
const { BASE, SHOTS, ADMIN, login, ok } = require('./helpers.cjs');
(async () => {
  const browser = await chromium.launch();
  const admin = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  admin.on('dialog', (d) => d.accept());
  await login(admin, ADMIN);
  await admin.goto(`${BASE}/admin/terms`);
  await admin.locator('a', { hasText: 'Fall 2026' }).first().click();
  await admin.waitForURL(/settings$/);
  const termUrl = admin.url().replace(/\/settings$/, '');
  await admin.goto(`${termUrl}/results`);
  await admin.locator('tbody tr >> nth=0 >> a').first().click();
  await admin.waitForSelector('text=Total score');
  if (await admin.locator('button:has-text("Publish")').count()) { await admin.click('button:has-text("Publish")'); await admin.waitForSelector('text=Published!'); }
  ok('published');

  const rp = await (await browser.newContext({ viewport: { width: 560, height: 1000 }, deviceScaleFactor: 2 })).newPage();
  await login(rp, 'riley.reyes@example.test');
  await rp.click('text=See the schedule');
  await rp.waitForURL(/schedule$/);
  const termId = rp.url().match(/terms\/([^/]+)\//)[1];
  const res = await rp.request.get(`${BASE}/terms/${termId}/schedule/ics`);
  const ics = await res.text();
  const ev = ics.split('BEGIN:VEVENT').slice(1).map((b) => ({
    start: /DTSTART:(\S+)/.exec(b)[1], end: /DTEND:(\S+)/.exec(b)[1], summary: /SUMMARY:(.*)/.exec(b)[1].trim(), desc: (/DESCRIPTION:(.*)/.exec(b) || [,''])[1].trim(),
  }));
  ok('content-type:', res.headers()['content-type'], '| events:', ev.length, '| any all-day (VALUE=DATE)?', /VALUE=DATE/.test(ics));
  const hours = (e) => (Date.parse(e.end.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, '$1-$2-$3T$4:$5:$6Z')) - Date.parse(e.start.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, '$1-$2-$3T$4:$5:$6Z'))) / 3600000;
  for (const e of ev.slice(0, 4)) ok(`${e.start} → ${e.end}  (${hours(e)} h)  ${e.summary}`);
  const finals = ev.filter((e) => /finals/.test(e.summary));
  ok('finals-week events:', finals.length, finals.map((e) => `${e.start}→${e.end} (${hours(e)} h)`).join('; ') || '(Riley has none this run)');
  ok('usual shifts all 12 h (13 or 11 on clock-change nights):', ev.filter((e) => !/finals/.test(e.summary)).every((e) => [11, 12, 13].includes(hours(e))));
  await rp.screenshot({ path: `${SHOTS}/ra-schedule-gold.png`, fullPage: true });
  ok('legend text:', (await rp.locator('p:has-text("Your nights are")').innerText()).trim());
  const mine = await rp.locator('div.bg-gold').count();
  ok('cells coloured gold (my nights):', mine, '| cells still black:', await rp.locator('div.bg-brand').count());
  await browser.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
