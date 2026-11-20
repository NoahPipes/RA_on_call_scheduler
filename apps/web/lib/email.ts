import 'server-only';
import nodemailer from 'nodemailer';

/**
 * App emails (spec 7.3) go out through plain SMTP, so the same Resend (or
 * Gmail) account used for sign-in codes works here. Configure with
 * SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM (server-only env vars).
 */
export function emailConfigured(): boolean {
  return !!(process.env.SMTP_HOST && process.env.EMAIL_FROM);
}

export type Email = { to: string; subject: string; text: string };

export async function sendEmails(emails: Email[]): Promise<{ sent: number; skipped: number; failed: string[] }> {
  if (!emailConfigured()) throw new Error('Email is not set up yet (SMTP_HOST / EMAIL_FROM). See docs/DEPLOY.md.');
  const port = Number(process.env.SMTP_PORT ?? 465);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  let sent = 0;
  let skipped = 0;
  const failed: string[] = [];
  for (const e of emails) {
    // Never email fake simulator RAs.
    if (e.to.endsWith('.invalid')) {
      skipped++;
      continue;
    }
    try {
      await transport.sendMail({ from: process.env.EMAIL_FROM, to: e.to, subject: e.subject, text: e.text });
      sent++;
    } catch (err) {
      failed.push(`${e.to}: ${err instanceof Error ? err.message : 'failed'}`);
    }
  }
  return { sent, skipped, failed };
}

export function appUrl(): string {
  return (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
}

/** Dates in emails use the hall's time zone (default: Missouri). */
export function formatDeadline(iso: string | null): string {
  if (!iso) return 'the deadline your hall director sets';
  return new Date(iso).toLocaleString('en-US', {
    timeZone: process.env.APP_TIMEZONE ?? 'America/Chicago',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}
