/**
 * Regression check: preferences submitted AFTER the admin opened the Generate page must be in the run.
 * Empties one RA's preferences, opens Generate, puts them back (a late submission), then clicks Generate.
 */
const { chromium } = require('playwright');
const { execSync } = require('node:child_process');
const { BASE, ADMIN, login, ok } = require('./helpers.cjs');
const sql = (q) => execSync(`docker exec -i supabase_db_RA_on_call_scheduler psql -U postgres -At -F'|'`, { input: q }).toString().trim();
(async () => {
  const term = sql("select id from terms where name='Fall 2026' and not is_sandbox order by created_at desc limit 1;");
  const ra = sql("select id from users where email='priya.diaz+rblw3@sim.invalid';"); // any RA who has top picks in this term
  const saved = sql(`select count(*) from preferences where term_id='${term}' and user_id='${ra}' and kind='top';`);
  sql(`drop table if exists public._ra_backup; create table public._ra_backup as select * from preferences where term_id='${term}' and user_id='${ra}'; delete from preferences where term_id='${term}' and user_id='${ra}';`);
  ok('RA top picks in DB before (saved aside):', saved);
  const browser = await chromium.launch();
  const admin = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  try {
    await login(admin, ADMIN);
    await admin.goto(`${BASE}/admin/terms/${term}/generate`);
    await admin.waitForSelector('text=Pre-flight check');
    ok('Generate page opened while the RA had 0 preferences');
    sql(`insert into preferences select * from public._ra_backup;`);
    ok('The RA "submits" after the page was opened; top picks now:', sql(`select count(*) from preferences where term_id='${term}' and user_id='${ra}' and kind='top';`));
    await admin.getByLabel('Time budget (seconds)').fill('2');
    const before = sql(`select count(*) from runs where term_id='${term}';`);
    await admin.click('button:has-text("Generate")');
    for (let i = 0; i < 120 && sql(`select count(*) from runs where term_id='${term}';`) === before; i++) await admin.waitForTimeout(500);
    const tops = sql(`select jsonb_array_length(ra->'top') from runs r, jsonb_array_elements(r.settings_snapshot->'input'->'ras') ra where r.term_id='${term}' and ra->>'id'='${ra}' order by r.started_at desc limit 1;`);
    ok(`RA top picks in the new run's input: ${tops} (expected ${saved}) →`, tops === saved ? 'PASS' : 'FAIL');
  } finally {
    sql(`delete from preferences where term_id='${term}' and user_id='${ra}'; insert into preferences select * from public._ra_backup; drop table public._ra_backup;`);
    await browser.close();
  }
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
