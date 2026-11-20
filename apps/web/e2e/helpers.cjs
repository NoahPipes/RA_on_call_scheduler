/** Shared helpers for the browser smoke tests (local Supabase + Mailpit). */
const path = require('node:path');
const BASE = process.env.E2E_BASE || 'http://localhost:3000';
const MAIL = process.env.E2E_MAILPIT || 'http://127.0.0.1:54324';
const SHOTS = path.join(__dirname, '../../../docs/screenshots');
const ADMIN = process.env.E2E_ADMIN_EMAIL || 'noah.demo@example.test';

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
async function clear(email) {
  await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`, { method: 'DELETE' });
}
async function login(page, email) {
  await clear(email);
  await page.goto(`${BASE}/login`);
  await page.fill('input[name=email]', email);
  await page.click('button:has-text("Email me a code")');
  await page.waitForSelector('input[name=code]');
  await page.fill('input[name=code]', await code(email));
  await page.click('button:has-text("Sign in")');
  await page.waitForURL(`${BASE}/`);
}
const ok = (...a) => console.log('✓', ...a);
module.exports = { BASE, MAIL, SHOTS, ADMIN, code, clear, login, ok };
